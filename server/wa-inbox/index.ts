// Supabase Edge Function: wa-inbox
// Units extracted from WhatsApp developer groups wait here until an admin approves them.
//
// Two kinds of callers:
// - Make.com (header x-waha-key or x-intake-key, see requireIntake):
//     track  -> registers the WhatsApp group and answers { track } (false = skip this group)
//     intake -> stores one extracted unit as "pending" (duplicates of the same message are ignored)
//     intake_batch -> same for every unit in Claude's answer for one message (units_json)
// - The admin page (header x-admin-token, same sessions as tycoons-admin):
//     list, save, approve, approve_ready, reject, groups, group_toggle, group_developer, auto_approve_save, photo_confirm,
//     photo_suggest, photo_suggest_approve, photo_suggest_reject, photo_recheck,
//     draft_save, draft_reject, draft_research, publish_draft,
//     names_list, name_decide («بوابة المشاريع»: one decision per unknown WhatsApp name)
// pg_cron (x-intake-key): research_run -> groups new WhatsApp names and researches new projects
// Approve writes to public.units through admin_apply_ops and logs the change in
// admin_change_requests, exactly like a manual edit in the units tab.
// Table: public.wa_unit_inbox, public.wa_groups (see migration.sql). Deploy with verify_jwt = false.
import { bestUnit, packReading, identity, matchesSaved, planKey, snapshot } from "./source.ts";
import {
  UNIT_TYPES, bedrooms as cleanBedrooms, describe, hasSalesContact, mainPlan, priceAfterFinishing, sameArea, planFromFields, plans as checkPlans, pricePerMeterOutlier, sameListing, smallGenericVilla, staleUnits, typeByPrice,
  unitKey, unitLabel, unitToReplace, unitType, withinDailyCap, type UnitType,
} from "./rules.ts";
import { settleDuplicates } from "./duplicates.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { canonicalDeveloper, cleanDeveloperName, developerKey, developersByProject, doubtsFor, findRaises, groupNameDeveloper, hotKind, HOT_UPDATE_TYPES, hasPlace, hasProjectName, isUnknownDeveloper, matchPhase, uncertainPhase, priceBand, priceDiff, projectKey, resolveDeveloper, type DeveloperRow, type Doubt, type PriceVerdict } from "./review.ts";
import {
  DRAFT_FIELDS, GROUPING_SCHEMA, candidateValue, checkedValue, developerCheckPrompt, draftDoubts, firstJson, groupingCheckPrompt, groupingPrompt, projectCheckPrompt, researchPrompt, searchedUrls, unitSummary, verifyFacts, verifyGrouping,
  type DraftField, type NameCount,
} from "./research.ts";

const localBrain=Deno.env.get("BRAIN_LOCAL")==="1";
if(localBrain && new URL(Deno.env.get("SUPABASE_URL")!).hostname!=="127.0.0.1") throw Error("local Supabase required");
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-admin-token, x-intake-key, apikey, authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
type Json = Record<string, unknown>;
interface AdminUser { id: string; role: string; display_name: string }

const TEXT_FIELDS = ["project_name", "developer", "location", "unit_type", "bedrooms_text", "down_payment_text", "installments_text", "delivery_text", "finishing", "description", "phase"] as const;
const UNIT_TEXT_FIELDS = ["location", "unit_type", "bedrooms_text", "down_payment_text", "installments_text", "delivery_text", "finishing", "description", "phase"] as const;
const APPROVE_STATUSES = ["available", "new_launch"];
/** The 9 main areas (same list Claude uses and projects.area_group holds). */
const AREA_GROUPS = ["New Cairo", "Mostakbal City", "New Capital", "Sheikh Zayed", "October", "North Coast", "New Alamein", "Ain Sokhna", "Other"];
const MAX_GALLERY = 60;
const INBOX_COLUMNS =
  "id,created_at,updated_at,status,project_id,project_name,developer,location,unit_type,bedrooms_text,area_sqm,starting_price,down_payment_text,installments_text,delivery_text,finishing,description,image_url,source_group,source_group_id,sender,message_id,match_unit_id,decided_at,result_unit_id,note,area_group,draft_id,suggested_project_id,web_filled,web_candidates,phase,original,payment_plans,unit_type_raw";
const DRAFT_COLUMNS =
  "id,created_at,updated_at,status,name,name_ar,developer,area_group,sub_area,location,description,down_payment_text,installments_text,delivery_text,finishing,wa_keys,sources,doubts,confirmed,research_error,researched_at,project_id,published_at,candidates";
const UNIT_COLUMNS =
  "id,project_id,project_name,developer,location,unit_type,bedrooms_text,area_sqm,starting_price,down_payment_text,installments_text,delivery_text,finishing,availability_status,description,last_updated_at,phase,payment_plans,unit_type_raw";

/** Runs work over a list a few at a time (answers in the list's order): the units list makes many small reads. */
async function inParallel<T, R>(items: T[], work: (item: T) => Promise<R>, limit = 6): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (!failed && next < items.length) {
      const at = next++;
      try { out[at] = await work(items[at]); } catch (error) { failed = true; throw error; }
    }
  }));
  return out;
}
const chunksOf = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, n) => items.slice(n * size, (n + 1) * size));
/** Supabase never answers one request with more rows than this, whatever .limit() asks. */
const PAGE_ROWS = 1000;
/** Every row of a query, page by page. `page` must order by a unique column, so no row is skipped or read twice. */
async function readAll(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Json[]> {
  const rows: Json[] = [];
  for (let from = 0;; from += PAGE_ROWS) {
    const { data, error } = await page(from, from + PAGE_ROWS - 1);
    fail(error);
    const part = (data ?? []) as Json[];
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
}

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
const fail = (error: { message?: string } | null) => { if (error) throw new Error(error.message || "db_error"); };
const sha256 = async (value: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))).map((b) => b.toString(16).padStart(2, "0")).join("");
/** Lower-case letters and digits only, so "Mountain View 1.1" == "mountainview11". */
const norm = (value: unknown) => text(value).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9؀-ۿ]+/g, "");

function timingSafeEqual(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** "12,500,000", "12500000 EGP", 12500000 -> 12500000. Anything else (or <= 0) -> null. */
function positiveNumber(value: unknown): number | null {
  const raw = text(value).replace(/[,\s٬]/g, "").replace(/[^\d.]/g, "");
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

// ---------- auth ----------

/**
 * Make proves itself with either key:
 * - x-intake-key: media_admin_settings.wa_inbox_key
 * - x-waha-key: the WAHA API key Make already holds. It is checked once against the WAHA server
 *   (media_admin_settings.wa_waha_base_url) and only its SHA-256 is remembered (wa_waha_key_hash),
 *   so no new secret has to be copied into Make.
 */
async function requireIntake(req: Request) {
  const { data, error } = await db.from("media_admin_settings").select("key,value").in("key", ["wa_inbox_key", "wa_waha_key_hash", "wa_waha_base_url"]);
  if (error) throw new HttpError(503, "settings_unavailable");
  const setting = (key: string) => text((data ?? []).find((row) => row.key === key)?.value);
  const intakeKey = text(req.headers.get("x-intake-key"));
  if (intakeKey && timingSafeEqual(intakeKey, setting("wa_inbox_key"))) return;
  const wahaKey = text(req.headers.get("x-waha-key"));
  if (wahaKey.length >= 16) {
    const hash = await sha256(wahaKey);
    if (timingSafeEqual(hash, setting("wa_waha_key_hash"))) return;
    const base = setting("wa_waha_base_url");
    if (/^https?:\/\/[^\s]+$/i.test(base)) {
      const check = await fetch(`${base.replace(/\/+$/, "")}/api/sessions`, { headers: { "X-Api-Key": wahaKey }, signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (check?.ok) {
        await db.from("media_admin_settings").upsert({ key: "wa_waha_key_hash", value: hash, updated_at: new Date().toISOString() });
        return;
      }
    }
  }
  throw new HttpError(401, "intake_key_invalid");
}

const PROPOSER_READS = new Set(["list", "names_list", "groups", "research_settings", "updates_list", "offers_list", "facts_list", "sara_file"]);

async function requireUser(req: Request): Promise<AdminUser> {
  const token = text(req.headers.get("x-admin-token"));
  if (token.length < 32) throw new HttpError(401, "login_required");
  // A failed lookup is a temporary server problem, not a logout (see tycoons-admin).
  const { data: session, error: sessionError } = await db.from("media_admin_sessions").select("user_id, expires_at").eq("token_hash", await sha256(token)).maybeSingle();
  if (sessionError) throw new HttpError(503, "session_check_failed");
  if (!session?.user_id || new Date(session.expires_at).getTime() < Date.now()) throw new HttpError(401, "login_required");
  const { data: user, error: userError } = await db.from("admin_users").select("id,role,display_name,active").eq("id", session.user_id).maybeSingle();
  if (userError) throw new HttpError(503, "session_check_failed");
  if (!user?.active) throw new HttpError(401, "login_required");
  return user as AdminUser;
}

// ---------- matching ----------

interface ProjectRow { id: string; name: string; developer: string | null; location: string | null; area_group?: string | null; slug?: string | null }

/**
 * 60 projects exist twice: an old row without a page (no slug, no units) and the live one with a
 * page and all the units. Matching always prefers the live row so units land where the site has them.
 */
const live = (project: ProjectRow) => Number(Boolean(text(project.slug)));

async function allProjects(): Promise<ProjectRow[]> {
  // Phases merged into their main project are not matched by name; their names are aliases of the main project.
  const { data, error } = await db.from("projects").select("id,name,developer,location,area_group,slug").is("merged_into", null).limit(5000);
  fail(error);
  return (data ?? []) as ProjectRow[];
}

async function allDevelopers(): Promise<DeveloperRow[]> {
  const { data, error } = await db.from("developers").select("name,aliases").limit(2000);
  fail(error);
  return (data ?? []) as DeveloperRow[];
}

/**
 * The usual developer of a WhatsApp group: the one the admin set (wa_groups.developer), else the
 * developer named in the group's title when the site knows it ("Concrete 🤝 Tai Tycoons" -> Concrete Developments).
 */
async function groupDevelopers(developers: DeveloperRow[]): Promise<Map<string, string>> {
  const { data, error } = await db.from("wa_groups").select("group_id,name,developer").limit(2000);
  fail(error);
  return new Map(((data ?? []) as Json[]).map((group) => [
    text(group.group_id),
    text(group.developer) || canonicalDeveloper(groupNameDeveloper(group.name), developers),
  ]));
}

/** Names that are not a project name (Claude writes them when the message names none). */
const NO_NAME_KEYS = new Set(["", "needsprojectname", "unknown", "unknownproject", "na", "none"]);
const aliasKey = (name: unknown) => norm(text(name).split(" @ ")[0]);

/** WhatsApp names the admin already confirmed: alias key -> project id. */
async function allAliases(): Promise<Map<string, string>> {
  const { data, error } = await db.from("wa_project_aliases").select("alias_key,project_id").limit(10000);
  fail(error);
  return new Map(((data ?? []) as Json[]).map((row) => [text(row.alias_key), text(row.project_id)]));
}

/** Remembers "this WhatsApp name is that project" so the next units with the same name link by themselves. */
async function rememberAlias(name: unknown, projectId: string, userId: string | null) {
  const key = aliasKey(name);
  if (NO_NAME_KEYS.has(key) || key.length < 3) return false;
  const { data: project } = await db.from("projects").select("name").eq("id", projectId).maybeSingle();
  if (!project || norm(project.name) === key) return false;
  await db.from("wa_project_aliases").upsert({ alias_key: key, alias: text(name).slice(0, 300), project_id: projectId, created_by: userId });
  return true;
}

type SuggestKind = "phase" | "master" | "similar" | "ai";
interface Suggestion { project_id: string; name: string; kind: SuggestKind }

/** Words of a name, for "similar name" suggestions. */
const words = (value: unknown) => new Set(text(value).toLowerCase().split(/[^a-z0-9\u0600-\u06ff]+/).filter((word) => word.length >= 3));

/**
 * The project an unmatched WhatsApp name most likely means (the admin confirms it):
 * phase  -> a project whose name the message name starts with, longest first ("Taj City - Origami Golf" -> "Taj City - Origami")
 * master -> the same, but the site only has the master project ("Sarai - Elan" -> "Sarai")
 * similar -> same developer and at least two words in common (most of the name)
 */
function suggestProject(all: ProjectRow[], name: string, developer: string, areaGroup = ""): Suggestion | null {
  const key = aliasKey(name);
  if (NO_NAME_KEYS.has(key) || key.length < 3) return null;
  const dev = norm(developer);
  const sameDev = (project: ProjectRow) => Boolean(dev && norm(project.developer) && (norm(project.developer).includes(dev) || dev.includes(norm(project.developer))));
  const prefix = all.filter((project) => { const pn = norm(project.name); return pn.length >= 4 && key.startsWith(pn); })
    .sort((a, b) => norm(b.name).length - norm(a.name).length || Number(sameDev(b)) - Number(sameDev(a)) || live(b) - live(a));
  if (prefix.length) {
    const best = prefix[0];
    const phase = text(best.name).includes(" - ") || norm(best.name).length >= key.length - 3;
    return { project_id: best.id, name: best.name, kind: phase ? "phase" : "master" };
  }
  const mine = words(name);
  if (!mine.size) return null;
  // A similar name in another main area is another project (Ivoire East is not Ivoire West).
  const projects = areaGroup && areaGroup !== "Other" ? all.filter((project) => !project.area_group || project.area_group === areaGroup || project.area_group === "Other") : all;
  let best: ProjectRow | null = null;
  let bestScore = 0;
  for (const project of projects) {
    if (!sameDev(project)) continue;
    const theirs = words(project.name);
    const common = [...mine].filter((word) => theirs.has(word)).length;
    const score = common / Math.max(mine.size, theirs.size, 1);
    if (common && (score > bestScore || (score === bestScore && best && live(project) > live(best)))) [best, bestScore] = [project, score];
  }
  return best && bestScore >= 0.5 && [...mine].filter((word) => words(best!.name).has(word)).length >= 2 ? { project_id: best.id, name: best.name, kind: "similar" } : null;
}

/** Same project name (ignoring spaces/case/punctuation); a developer match breaks ties. */
function matchProject(projects: ProjectRow[], name: string, developer: string): ProjectRow | null {
  const key = norm(name.split(" @ ")[0]);
  if (!key) return null;
  let candidates = projects.filter((project) => norm(project.name) === key);
  // Same name without "The" or a trailing area ("The 101" == "101", "KOR New Capital" == "KOR").
  const loose = projectKey(name);
  if (!candidates.length && loose.length >= 3) candidates = projects.filter((project) => projectKey(project.name) === loose);
  if (!candidates.length) candidates = projects.filter((project) => key.length >= 5 && norm(project.name).startsWith(key));
  if (candidates.length <= 1) return candidates[0] ?? null;
  const dev = norm(developer);
  const sameDev = (project: ProjectRow) => Number(Boolean(dev && (norm(project.developer).includes(dev) || dev.includes(norm(project.developer)))));
  // Same developer first, then the live row (with a page) over its old duplicate.
  return [...candidates].sort((a, b) => sameDev(b) - sameDev(a) || live(b) - live(a))[0];
}

/**
 * The site unit a row replaces (rules of 13 Dec 2026, rules.ts): same project, phase, type and bedrooms, exact area
 * first, else the closest area within 6 m2. Site units updated on the message's own Cairo day are its siblings
 * (the developer listed both areas together), so a near area never replaces them.
 */
function replaceTarget(units: Json[], row: Json, messageAt: number | undefined): string | null {
  const day = Number.isFinite(messageAt) ? cairoDay(messageAt!) : "";
  return unitToReplace(units, row, (unit) => Boolean(day) && cairoDay(Date.parse(text(unit.last_updated_at))) === day);
}

/** An existing unit of the same type and area in the project (the one approval would replace). */
async function matchUnit(row: Json, messageAt = Date.now()) {
  if (!unitKey(row)) return null;
  const { data, error } = await db.from("units").select("id,project_id,developer,phase,unit_type,unit_type_raw,bedrooms_text,area_sqm,starting_price,delivery_text,finishing,availability_status,last_updated_at")
    .eq("project_id", text(row.project_id)).limit(1000);
  fail(error);
  return data && data.length < 1000 ? replaceTarget(data as Json[], row, messageAt) : null;
}

// ---------- unit types (13 Dec 2026) ----------
// One fixed list of types (rules.ts). A developer product name the list does not know waits once for the admin;
// the type the admin picks is remembered here per developer, and the next units with that name follow it.

// A bare "villa"/"house" under 250 m2 is remembered per project (Sarai's 175 m2 "Villa" says nothing about Taj City's).
const typeAliasKey = (raw: unknown, developer: unknown, row: Json = {}) =>
  smallGenericVilla(raw, developer, row.area_sqm) ? `${norm(developer)}|${text(row.project_id)}|${norm(raw)}` : `${norm(developer)}|${norm(raw)}`;

async function typeAliases(): Promise<Map<string, UnitType>> {
  const { data, error } = await db.from("wa_unit_type_aliases").select("alias_key,unit_type").limit(5000);
  // The table arrives with the 13 Dec migration: until then there are simply no remembered names.
  if (error) return new Map();
  return new Map(((data ?? []) as Json[]).filter((row) => (UNIT_TYPES as readonly string[]).includes(text(row.unit_type)))
    .map((row) => [text(row.alias_key), text(row.unit_type) as UnitType]));
}

/** The fixed type of a row: the list's own answer, else the type the admin chose for this developer's wording. */
function fixedType(row: Json, aliases: Map<string, UnitType>): UnitType | null {
  const raw = text(row.unit_type_raw) || text(row.unit_type);
  return unitType(raw, row.developer, row.area_sqm) ?? unitType(row.unit_type, row.developer, row.area_sqm) ?? aliases.get(typeAliasKey(raw, row.developer, row)) ?? null;
}

// Loose type comparison is only for suggestions and price bands, never replacement.
function sameType(a: unknown, b: unknown) {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  return x === y || (Math.min(x.length, y.length) >= 4 && (x.endsWith(y) || y.endsWith(x)));
}

// ---------- filling gaps ----------

/** Unit details a WhatsApp message often leaves out. */
const FILL_FIELDS = ["delivery_text", "finishing"] as const;

type FillSource = "unit" | "project" | "units" | "web";

/** Most frequent non-empty value of one field (ties: the first seen). */
function mostCommon(units: Json[], field: string): string {
  const counts = new Map<string, number>();
  for (const unit of units) {
    const value = text(unit[field]);
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  let best = "";
  let bestCount = 0;
  for (const [value, count] of counts) if (count > bestCount) [best, bestCount] = [value, count];
  return best;
}

function validInventoryField(field: string, value: string) {
  if (field === "delivery_text" && /installments?|down payment|payment plan|تقسيط|مقدم|أقساط/i.test(value)) return "";
  if (field === "finishing" && /^(?:within\s+)?\d+(?:\.\d+)?\s*(?:years?|months?|سنوات|سنين|شهور)$|^[a-z]{2,4}-[a-z]{2,4}$/i.test(value.trim())) return "";
  return value;
}

/**
 * Fills the details the message left empty, never the ones it gave:
 * 1. the unit on the site this one updates, 2. the project's own
 * delivery, 3. the most common value among the project's units of the same type (or of all its
 * units when they all agree). Answer: field -> where the value came from.
 */
function fillGaps(row: Json, match: Json | null, project: Json | null, units: Json[]): Record<string, FillSource> {
  const filled: Record<string, FillSource> = {};
  const sameTypeUnits = units.filter((unit) => sameType(unit.unit_type, row.unit_type));
  for (const field of FILL_FIELDS) {
    if (text(row[field])) {
      row[field] = validInventoryField(field, text(row[field]));
      continue;
    }
    let value = text(match?.[field]);
    let source: FillSource = "unit";
    if (!value && project) {
      value = text(project[field]);
      source = "project";
    }
    if (!value) {
      value = mostCommon(sameTypeUnits, field);
      if (!value) {
        const all = new Set(units.map((unit) => text(unit[field])).filter(Boolean));
        if (all.size === 1) value = [...all][0];
      }
      source = "units";
    }
    value = validInventoryField(field, value);
    if (value) {
      row[field] = value;
      filled[field] = source;
    }
  }
  return filled;
}

/** Same unit and price as one already rejected: shown with a "rejected before" badge. */
const rejectKey = (row: Json) =>
  [text(row.project_id) || norm(row.project_name), norm(row.unit_type), norm(row.bedrooms_text), Math.round(Number(row.area_sqm) || 0), Math.round(Number(row.starting_price) || 0)].join("|");

// ---------- Make.com ----------

/** Group subject straight from WAHA (GOWS answers Name, WEBJS answers subject). */
async function wahaGroupName(req: Request, groupId: string): Promise<string | null> {
  const key = text(req.headers.get("x-waha-key"));
  if (!key) return null;
  const { data } = await db.from("media_admin_settings").select("value").eq("key", "wa_waha_base_url").maybeSingle();
  const base = text(data?.value).replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(base)) return null;
  const response = await fetch(`${base}/api/default/groups/${encodeURIComponent(groupId)}`, { headers: { "X-Api-Key": key }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!response?.ok) return null;
  const group = (await response.json().catch(() => ({}))) as Json;
  return text(group.subject || group.Name || group.name || (group.groupMetadata as Json | undefined)?.subject).slice(0, 300) || null;
}

async function track(req: Request, body: Json) {
  const groupId = text(body.group_id).slice(0, 200);
  if (!groupId) throw new HttpError(400, "group_id_required");
  const given = text(body.group_name).slice(0, 300);
  let name: string | null = given && given !== groupId ? given : null;
  const { data: existing, error } = await db.from("wa_groups").select("group_id,name,track,messages").eq("group_id", groupId).maybeSingle();
  fail(error);
  if (!name && !existing?.name) name = await wahaGroupName(req, groupId);
  if (!existing) {
    fail((await db.from("wa_groups").insert({ group_id: groupId, name, track: true, messages: 1 })).error);
    return { track: true, new_group: true };
  }
  await db.from("wa_groups").update({ name: name || existing.name, last_seen_at: new Date().toISOString(), messages: Number(existing.messages || 0) + 1 }).eq("group_id", groupId);
  return { track: Boolean(existing.track), new_group: false };
}

// ---------- the 7-day rule ----------
//
// After a unit type of a project (same type and bedrooms, or same area when no bedrooms) is updated on the
// site from WhatsApp, the same type is not updated again for 7 days unless the new price is lower (we keep
// the cheapest). Units stopped by the rule get status "held": never shown, never approved, and they do not
// come back when the 7 days end (only messages arriving after that are read normally).

const LOCK_DAYS = 7;

/** Same project + phase (Dec 2026) + type + bedrooms. */
const lockKey = (projectId: unknown, phase: unknown, unitType: unknown, bedrooms: unknown, area: unknown) =>
  `${text(projectId)}|${norm(phase)}|${norm(unitType)}|${norm(bedrooms) || (Number(area) > 0 ? String(Math.round(Number(area))) : "")}`;

interface UnitLock { until: string; price: number }

/** Unit types approved from WhatsApp in the last 7 days, with the price the site shows now (lowest). */
async function unitLocks(projectIds: string[]): Promise<Map<string, UnitLock>> {
  const out = new Map<string, UnitLock>();
  const ids = [...new Set(projectIds.filter(Boolean))];
  if (!ids.length) return out;
  const since = new Date(Date.now() - LOCK_DAYS * 86_400_000).toISOString();
  const rows: Json[] = [];
  for (let start = 0; start < ids.length; start += 200) {
    const { data, error } = await db.from("wa_unit_inbox").select("project_id,phase,unit_type,bedrooms_text,area_sqm,starting_price,decided_at,result_unit_id")
      .eq("status", "approved").gte("decided_at", since).in("project_id", ids.slice(start, start + 200)).limit(5000);
    fail(error);
    rows.push(...((data ?? []) as Json[]));
  }
  const unitIds = [...new Set(rows.map((row) => text(row.result_unit_id)).filter(Boolean))];
  const sitePrice = new Map<string, number>();
  for (let start = 0; start < unitIds.length; start += 200) {
    const { data, error } = await db.from("units").select("id,starting_price").in("id", unitIds.slice(start, start + 200));
    fail(error);
    for (const unit of (data ?? []) as Json[]) sitePrice.set(text(unit.id), Number(unit.starting_price) || 0);
  }
  for (const row of rows) {
    if (!unitKey(row)) continue;
    const key = lockKey(row.project_id, row.phase, row.unit_type, row.bedrooms_text, row.area_sqm);
    const until = new Date(Date.parse(text(row.decided_at)) + LOCK_DAYS * 86_400_000).toISOString();
    const price = sitePrice.get(text(row.result_unit_id)) || Number(row.starting_price) || 0;
    const current = out.get(key);
    out.set(key, {
      until: !current || until > current.until ? until : current.until,
      price: current?.price && price ? Math.min(current.price, price) : current?.price || price,
    });
  }
  return out;
}

/** The lock that stops this unit (same type updated in the last 7 days, and it is not cheaper), or null. */
function heldBy(row: Json, locks: Map<string, UnitLock>): UnitLock | null {
  if (!unitKey(row)) return null;
  const lock = locks.get(lockKey(row.project_id, row.phase, row.unit_type, row.bedrooms_text, row.area_sqm));
  if (!lock) return null;
  const price = Number(row.starting_price) || 0;
  return price > 0 && lock.price > 0 && price < lock.price ? null : lock;
}

/** Cron: waiting units the rule stops are set aside ("held"); answer: how many. */
async function holdLockedPending() {
  const { data, error } = await db.from("wa_unit_inbox").select("id,project_id,phase,unit_type,bedrooms_text,area_sqm,starting_price,message_id").eq("status", "pending").not("project_id", "is", null).limit(5000);
  fail(error);
  // Launch units are never held (no settled prices yet).
  const launches = await launchMessages(((data ?? []) as Json[]).map((row) => row.message_id));
  const rows = ((data ?? []) as Json[]).filter((row) => !launches.has(text(row.message_id)));
  const locks = await unitLocks(rows.map((row) => text(row.project_id)));
  const held = rows.map((row) => ({ row, lock: heldBy(row, locks) })).filter((item) => item.lock);
  for (const { row, lock } of held) {
    fail((await db.from("wa_unit_inbox").update({ status: "held", note: `held_7_days_until:${lock!.until}`, updated_at: new Date().toISOString() })
      .eq("id", Number(row.id)).eq("status", "pending")).error);
  }
  return { held: held.length };
}

/** For the admin: units the rule stopped today (Cairo day) and in the last 7 days. */
async function heldCounts() {
  const since = new Date(Date.now() - LOCK_DAYS * 86_400_000).toISOString();
  const { data, error } = await db.from("wa_unit_inbox").select("updated_at").eq("status", "held").gte("updated_at", since).limit(20000);
  fail(error);
  const today = new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);
  const rows = (data ?? []) as Json[];
  return { today: rows.filter((row) => new Date(Date.parse(text(row.updated_at)) + 2 * 3600_000).toISOString().slice(0, 10) === today).length, week: rows.length };
}

/** Holds whose 7 days are over: the update was dropped (rule of 7 Nov 2026), it never comes back by itself. */
async function expireOldHolds() {
  const { data, error } = await db.from("wa_unit_inbox").select("id,note").eq("status", "held").like("note", "held_7_days_until:%").limit(5000);
  fail(error);
  const now = Date.now();
  const ids = ((data ?? []) as Json[]).filter((row) => Date.parse(text(row.note).slice("held_7_days_until:".length, "held_7_days_until:".length + 24)) < now).map((row) => Number(row.id));
  const stamp = new Date().toISOString();
  for (let i = 0; i < ids.length; i += 200) {
    fail((await db.from("wa_unit_inbox").update({ status: "expired", updated_at: stamp }).in("id", ids.slice(i, i + 200)).eq("status", "held")).error);
  }
  return ids.length;
}

// ---------- launches (Dec 2026) ----------

/**
 * WhatsApp messages that announce a launch (new project / phase / EOI): their units skip the unit rules
 * (7-day lock, price bands), since a launch has no settled prices yet. Read from the message's own words. The updates
 * ChatGPT found count too (its launches were checked by hand); a Claude model's word alone ("by": "claude-…") does not:
 * one wrong "launch" would let wrong prices reach the site with no check (16 Dec 2026).
 */
async function launchMessages(messageIds: unknown[]): Promise<Set<string>> {
  const ids = [...new Set(messageIds.map(text).filter(Boolean))];
  const out = new Set<string>();
  await inParallel(chunksOf(ids, 100), async (chunk) => {
    const { data, error } = await db.from("wa_message_log").select("message_id,body,ai_updates").in("message_id", chunk);
    fail(error);
    for (const row of (data ?? []) as Json[]) {
      const read = (row.ai_updates ?? {}) as Json;
      const updates = Array.isArray(read.updates) && !text(read.by).startsWith("claude") ? (read.updates as Json[]) : [];
      if (updates.some((item) => text(item?.update_type) === "launch") || hotKind(row.body) === "launch") out.add(text(row.message_id));
    }
  });
  return out;
}

// ---------- phases (Dec 2026) ----------

/** Each project's phases: spelling -> the site's name (project_phases names and aliases, and the phases its units carry). */
async function phaseSpellings(projectIds: string[], siteUnits?: Promise<Json[]>): Promise<Map<string, Map<string, string>>> {
  const out = new Map<string, Map<string, string>>();
  const ids = [...new Set(projectIds.filter(Boolean))];
  if (!ids.length) return out;
  const add = (projectId: string, spelling: unknown, name: string) => {
    if (!text(spelling) || !name) return;
    const map = out.get(projectId) ?? new Map<string, string>();
    const old = map.get(text(spelling));
    map.set(text(spelling), old == null || old === name ? name : "");
    out.set(projectId, map);
  };
  for (let start = 0; start < ids.length; start += 200) {
    const chunk = ids.slice(start, start + 200);
    const [{ data: phases, error: phaseError }, { data: units, error: unitError }] = await Promise.all([
      db.from("project_phases").select("project_id,name,aliases").in("project_id", chunk),
      // The caller's own full read of these projects' units, when it has one.
      siteUnits
        ? siteUnits.then((all) => ({ data: all.filter((unit) => unit.phase != null && chunk.includes(text(unit.project_id))), error: null }))
        : db.from("units").select("project_id,phase").in("project_id", chunk).not("phase", "is", null).limit(10000),
    ]);
    fail(phaseError);
    fail(unitError);
    for (const row of (phases ?? []) as Json[]) {
      add(text(row.project_id), row.name, text(row.name));
      for (const alias of (Array.isArray(row.aliases) ? row.aliases : [])) add(text(row.project_id), alias, text(row.name));
    }
    for (const row of (units ?? []) as Json[]) add(text(row.project_id), row.phase, text(row.phase));
  }
  return out;
}

/** The phase of a unit, spelled the site's way: the phase Claude read, else a phase named in the WhatsApp project name. */
function resolvePhase(raw: unknown, waName: unknown, spellings: Map<string, string> | undefined): string {
  const known = spellings ? [...spellings.keys()] : [];
  const fromRaw = known.length ? matchPhase(raw, known) : "";
  if (fromRaw && spellings!.get(fromRaw)) return spellings!.get(fromRaw)!;
  if (text(raw)) return text(raw).slice(0, 120);
  const fromName = known.length ? matchPhase(waName, known) : "";
  return fromName ? spellings!.get(fromName)! : "";
}

/**
 * Options only the reading import (importReadings) passes. Direct intake keeps the first row's legacy key.
 * phaseInKey: the reader's phase joins the dedupe_key, so two units of one message that differ only by phase are two
 * rows. A unit with no phase keeps the old key unchanged, and a row already saved under the old key is respected
 * (see intake).
 */
interface IntakeOptions {
  phaseInKey?: boolean;
  /**
   * The reading import only: a unit that would wait for review (pending) is saved set aside instead
   * ("expired" + note "import_staging"), and becomes pending only after importReadings checked its source is not
   * older than the site (promoteStaged). An interrupted import leaves it set aside, never waiting unchecked.
   * held (7-day rule) and rejected (ignored name) rows are saved as before: neither ever waits for approval.
   */
  stageForCheck?: boolean;
}

/** Note on a row the reading import saved set aside until its source check (see IntakeOptions.stageForCheck). */
const IMPORT_STAGING = "import_staging";

// JSONB can reorder object keys. Preserve array order and types when checking a replay.
const stableJson = (value: unknown) => JSON.stringify(value, (_, item) =>
  item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : item);

// The direct reader may be retrying after part of a long message was committed.
// A key collision alone proves neither the unit nor its plans were saved.
async function verifyReplay(values: Json) {
  const { data: row, error } = await db.from("wa_unit_inbox").select(`${INBOX_COLUMNS},dedupe_key`)
    .eq("dedupe_key", values.dedupe_key).maybeSingle();
  fail(error);
  const extra = ["location", "description", "unit_type_raw", "area_group", "original", "payment_plans"];
  if (!row || !values.source_group_id || values.source_group_id !== row.source_group_id
      || row.dedupe_key !== values.dedupe_key || row.status !== (values.status ?? "pending")
      || !["pending", "held"].includes(row.status) || !matchesSaved(snapshot(values), row)
      || extra.some(field => stableJson(values[field] ?? null) !== stableJson(row[field] ?? null))) {
    return { stored: false, reason: "ambiguous_duplicate" };
  }
  if (row.status === "held") return { stored: false, reason: "held_7_days", id: row.id };
  return { stored: false, reason: "verified_replay", verified: true, message_id: values.message_id, id: row.id };
}

async function intake(body: Json, options: IntakeOptions = {}) {
  // Never use contaminated listing fields to infer a price or a public label.
  // A contaminated prose description can be rebuilt from clean facts.
  if (TEXT_FIELDS.some(field => field !== "description" && hasSalesContact(body[field]))
      || (Array.isArray(body.payment_plans) && body.payment_plans.some(plan => hasSalesContact(plan?.later)))) {
    return { stored: false, reason: "needs_contact_review" };
  }
  const values: Json = {};
  for (const field of TEXT_FIELDS) values[field] = text(body[field]).slice(0, 2000) || null;
  values.project_name = text(values.project_name).split(" @ ")[0].trim() || null;
  const waName = text(values.project_name);
  values.area_sqm = positiveNumber(body.area_sqm);
  values.area_group = AREA_GROUPS.includes(text(body.area_group)) ? text(body.area_group) : null;
  // The price after finishing (a reading may keep the price before finishing and note the total).
  values.starting_price = priceAfterFinishing(positiveNumber(body.starting_price), hasSalesContact(body.internal_notes) ? "" : body.internal_notes, hasSalesContact(body.description) ? "" : body.description);
  if (values.starting_price !== priceAfterFinishing(positiveNumber(body.starting_price), body.internal_notes, body.description)) {
    return { stored: false, reason: "needs_finishing_review" };
  }
  const image = text(body.image_url || body.media_url);
  values.image_url = /^https?:\/\/[^\s]+$/i.test(image) ? image.slice(0, 2000) : null;
  values.source_group = text(body.source_group).slice(0, 300) || null;
  values.source_group_id = text(body.source_group_id).slice(0, 200) || null;
  values.sender = text(body.sender).slice(0, 300) || null;
  values.message_id = text(body.message_id).slice(0, 300) || null;
  if (!values.unit_type && !values.project_name) return { stored: false, reason: "empty" };
  // What Claude read, before any matching or the admin's edits (for the reading review).
  values.original = Object.fromEntries(
    [...TEXT_FIELDS, "area_sqm", "starting_price", "area_group"].map((field) => [field, values[field] ?? null]).filter(([, value]) => value !== null),
  );
  // Groups switched off in the admin are ignored even if Make still sends them.
  if (values.source_group_id) {
    const { data: group } = await db.from("wa_groups").select("track,name").eq("group_id", values.source_group_id).maybeSingle();
    if (group && group.track === false) return { stored: false, reason: "group_off" };
    if (!values.source_group && group?.name) values.source_group = group.name;
  }
  // Developer spelled the site's way; the group's usual developer when the message names none.
  const developers = await allDevelopers();
  const groupDev = values.source_group_id ? (await groupDevelopers(developers)).get(text(values.source_group_id)) ?? "" : "";
  values.developer = resolveDeveloper(values.developer, groupDev, developers).developer || null;

  const projects = await allProjects();
  const aliased = (await allAliases()).get(aliasKey(values.project_name));
  const named = aliased ? null : matchProject(projects, text(values.project_name), text(values.developer));
  // A project found by name in another area is not linked: the unit waits in the admin (an admin alias is kept).
  const otherArea = named && !sameArea(named.area_group, values.area_group) ? named : null;
  const candidate = (aliased ? projects.find((row) => row.id === aliased) : null) ?? (otherArea ? null : named);
  const project = candidate && values.developer && norm(candidate.developer) !== norm(values.developer) ? null : candidate;
  if (otherArea && !values.note) values.note = `other_area: ${otherArea.name} is in ${otherArea.area_group}, the unit in ${values.area_group}`.slice(0, 300);
  if (project) {
    values.project_id = project.id;
    values.project_name = project.name;
    values.developer = project.developer;
    values.location = values.location || project.location;
    values.phase = resolvePhase(values.phase, waName, (await phaseSpellings([project.id])).get(project.id)) || null;
  } else if ((await ignoredNames()).has(aliasKey(values.project_name))) {
    // «تجاهل الاسم» in «بوابة المشاريع»: units with this name close by themselves (kept for the record).
    values.status = "rejected";
    values.note = "ignored_name";
    values.decided_at = new Date().toISOString();
  } else {
    // A new project already being researched (or waiting for «انشر») under another spelling.
    values.draft_id = await draftForName(text(values.project_name), text(values.developer));
  }
  // Rules of 13 Dec 2026 (rules.ts). The reader's own words stay in `original`; what is saved is the site's form.
  // 1. Nothing enters the queue without both an area and a price (the direct reader path only: the ChatGPT import
  //    accounts for every unit it sends, so it keeps its own review of those).
  if (!options.stageForCheck && !options.phaseInKey && !(values.area_sqm && values.starting_price)) return { stored: false, reason: "missing_area_or_price" };
  // 2. The fixed unit type; the developer's wording is kept beside it. Mountain View's product names (and
  //    Madinet Masr's S-Villa) stay as written. A name nobody knows keeps its wording and waits for review.
  const rawType = text(values.unit_type);
  if (rawType) {
    const label = unitLabel(rawType, values.developer, values.area_sqm);
    const remembered = label.type ? null : (await typeAliases()).get(typeAliasKey(rawType, values.developer, values)) ?? null;
    values.unit_type_raw = rawType.slice(0, 300);
    values.unit_type = remembered ?? (label.name || rawType);
  }
  values.bedrooms_text = cleanBedrooms(values.bedrooms_text) || null;
  // The reader no longer writes a description (it was most of what a reading cost): it is written from the fields.
  if (text(values.description).length < 40 || hasSalesContact(values.description)) values.description = describe(values).slice(0, 2000) || null;
  // 3. Every payment plan the message gives, checked against the original price. The two old fields follow the
  //    list's longest installment plan; a message with no plan leaves them empty (nothing is borrowed from the project).
  //    A reading that only has the two old fields (the ChatGPT import) keeps them as written and becomes a one-plan list.
  const listed = Array.isArray(body.payment_plans);
  const checked = checkPlans(listed ? body.payment_plans : planFromFields(values.down_payment_text, values.installments_text), values.starting_price);
  values.payment_plans = checked.plans;
  if (checked.errors.length) (values.original as Json).plan_errors = checked.errors;
  if (listed) {
    (values.original as Json).payment_plans = body.payment_plans;
    const main = mainPlan(checked.plans);
    values.down_payment_text = main?.down_payment_text || null;
    values.installments_text = main?.installments_text || null;
  }
  if (project) values.match_unit_id = await matchUnit(values);
  if (localBrain || options.stageForCheck) (values.original as Json).verified = snapshot(values);
  values.dedupe_key = values.message_id
    ? await sha256([values.message_id, norm(values.project_name), norm(values.unit_type), norm(values.bedrooms_text), values.area_sqm ?? "", values.starting_price ?? ""].join("|"))
    : null;
  const rawPhase = norm((values.original as Json).phase);
  if (!options.phaseInKey && values.dedupe_key && !rawPhase) {
    // A phase-less retry must not silently create another copy of a phased unit.
    const { data: siblings, error } = await db.from("wa_unit_inbox").select("project_name,unit_type,bedrooms_text,phase,original")
      .eq("message_id", values.message_id).eq("area_sqm", values.area_sqm).eq("starting_price", values.starting_price);
    fail(error);
    if (!siblings || siblings.length >= 1000 || siblings.some((row: Json) =>
      norm(row.project_name) === norm(values.project_name) && norm(row.unit_type) === norm(values.unit_type)
      && norm(row.bedrooms_text) === norm(values.bedrooms_text) && (norm((row.original as Json)?.phase) || norm(row.phase)))) {
      return { stored: false, reason: "ambiguous_duplicate" };
    }
  }
  if (values.dedupe_key && rawPhase) {
    const phasedKey = await sha256([values.message_id, norm(values.project_name), norm(values.unit_type), norm(values.bedrooms_text), values.area_sqm ?? "", values.starting_price ?? "", `phase:${rawPhase}`].join("|"));
    // Import uses phase keys on every new phased row. Direct intake preserves the legacy
    // key on the first row, then separates explicit siblings. Neither route overwrites.
    const { data: rows, error } = await db.from("wa_unit_inbox").select("id,original,phase,dedupe_key")
      .in("dedupe_key", [values.dedupe_key, phasedKey]);
    fail(error);
    const old = rows?.find((row: Json) => row.dedupe_key === values.dedupe_key);
    const phased = rows?.find((row: Json) => row.dedupe_key === phasedKey);
    const oldPhase = old && (norm(((old.original ?? {}) as Json).phase) || norm(old.phase));
    if (old && !oldPhase) return { stored: false, reason: "ambiguous_legacy_phase" };
    if (oldPhase === rawPhase) {
      if (phased) return { stored: false, reason: "ambiguous_duplicate" };
      if (options.phaseInKey) return { stored: false, reason: "duplicate", id: old.id, dedupe_key: values.dedupe_key, expected: snapshot(values) };
    } else if (old || phased || options.phaseInKey) {
      values.dedupe_key = phasedKey;
    }
  }
  // The 7-day rule: the same type was updated on the site less than 7 days ago and this is not cheaper.
  const launch = values.message_id ? (await launchMessages([values.message_id])).has(text(values.message_id)) : false;
  const lock = project && !launch ? heldBy(values, await unitLocks([text(values.project_id)])) : null;
  if (lock) {
    values.status = "held";
    values.note = `held_7_days_until:${lock.until}`;
  }
  if (options.stageForCheck && (values.status ?? "pending") === "pending") {
    values.status = "expired";
    values.note = IMPORT_STAGING;
  }

  const { data, error } = await db.from("wa_unit_inbox").upsert(values, { onConflict: "dedupe_key", ignoreDuplicates: true }).select("id");
  fail(error);
  if (!options.phaseInKey && values.dedupe_key && !data?.length) return verifyReplay(values);
  // The reading import also gets the key, to check the row really exists (unchanged answer for other callers).
  const extra = options.phaseInKey ? { dedupe_key: values.dedupe_key, expected: snapshot(values) } : {};
  if (lock) return { stored: false, reason: "held_7_days", until: lock.until, id: data?.[0]?.id ?? null, ...extra };
  return { stored: Boolean(data?.length), id: data?.[0]?.id ?? null, project_matched: Boolean(project), replaces_unit: values.match_unit_id ?? null, ...extra };
}

/**
 * One call per WhatsApp message: units_json is Claude's raw answer ({"units":[...]}), the other
 * form fields describe the message. Each unit goes through intake() on its own.
 */
async function intakeBatch(body: Json, options: IntakeOptions = {}) {
  // Make blanks form values that look like JSON, so Make sends Claude's answer base64-encoded (units_b64).
  let raw = text(body.units_json);
  if (!raw && text(body.units_b64)) {
    try {
      raw = new TextDecoder().decode(Uint8Array.from(atob(text(body.units_b64)), (char) => char.charCodeAt(0)));
    } catch {
      throw new HttpError(400, "units_b64_invalid");
    }
  }
  if (!raw) console.warn("intake_batch without units", JSON.stringify(Object.fromEntries(Object.entries(body).map(([key, value]) => [key, text(value).length]))));
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw || "{}");
  } catch {
    throw new HttpError(400, "units_json_invalid");
  }
  const list = Array.isArray(parsed) ? parsed : Array.isArray((parsed as Json)?.units) ? ((parsed as Json).units as unknown[]) : [];
  const meta = {
    source_group: body.source_group, source_group_id: body.source_group_id, sender: body.sender,
    message_id: body.message_id, image_url: body.image_url || body.media_url,
  };
  const results = [];
  for (const raw of list.slice(0, 100)) {
    if (!raw || typeof raw !== "object") continue;
    results.push(await intake({ ...(raw as Json), ...meta }, options));
  }
  return { units: list.length, stored: results.filter((result) => result.stored).length, results };
}

// ---------- readings ChatGPT already saved (Dec 2026) ----------
//
// ChatGPT (the daily 9 am task) saves its reading of a message in wa_message_log.ai_units with status "chatgpt_read".
// There was no step that moved those units into the review queue. This action does only that, for the message ids
// the admin names, through intakeBatch exactly as the Claude API path does (same matching, phases, 7-day rule,
// dedupe_key and the same 100-unit cap). It never approves or publishes anything, and calls no AI.
// Safety around the existing intake (which does not keep availability):
//   - only units whose availability_status is exactly "available" are sent; sold / reserved / missing ones are
//     listed back as skipped, never queued as available;
//   - only messages with a message_id (dedupe_key needs it): running it again queues nothing twice;
//   - an old reading never pushes out a newer source: a unit is skipped when the queue already holds the same
//     project + phase + type + bedrooms + area from a newer message. A new unit is saved set aside ("expired",
//     note import_staging) and becomes pending only after its source check: if its matched site unit was updated after
//     the message, it stays set aside (note older_than_site_unit). On every run (also a resume after an interruption)
//     all waiting / staged rows of the message are checked again; if the check cannot run, nothing waits unchecked.
//   - a message is marked "stored" only when the queue rows prove every unit sent is there (by dedupe_key) and every
//     unit left out has a final reason (stated sold / reserved / withdrawn, newer source), with no project filter;
//     otherwise it stays "chatgpt_read" and can be run again safely.
//   - the reader's phase is part of this path's dedupe_key (intake option phaseInKey), so two units of one message that
//     differ only by phase are two rows; units without a phase keep the old key.

const READING_IMPORT_MAX_MESSAGES = 50;

/** Same key the queue uses for duplicates (duplicateLists), from the reader's own project name. */
const readingKey = (row: Json) => text(row.developer) && text(row.project_name)
  ? identity(row, JSON.stringify([text(row.developer), text(row.project_name)])) : "";
const cairoDay = (at: number) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });

/** WhatsApp message ids are long (about 75 characters): 200 in one request made the URL too long and the whole list failed (15 Dec 2026). */
const MESSAGE_ID_CHUNK = 50;

async function sourceDates(rows: Json[]) {
  const messageIds = [...new Set(rows.map((row) => text(row.message_id)).filter(Boolean))];
  const dates = new Map<string, number>();
  await inParallel(chunksOf(messageIds, MESSAGE_ID_CHUNK), async (chunk) => {
    const { data, error } = await db.from("wa_message_log").select(localBrain?"message_id,source_sent_at":"message_id,created_at").in("message_id", chunk);
    fail(error);
    for (const log of (data ?? []) as Json[]) dates.set(text(log.message_id), Date.parse(text(localBrain?log.source_sent_at:log.created_at)));
  });
  for (const [id, date] of dates) if (!Number.isFinite(date)) dates.delete(id);
  return dates;
}

/** Waiting units in the queue, key -> newest message date (of the message each one came from). */
async function queuedSourceDates(): Promise<Map<string, number>> {
  const rows: Json[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("wa_unit_inbox").select("message_id,original,developer,phase,unit_type,bedrooms_text,area_sqm,project_name,status,note")
      .in("status", ["pending", "held", "expired"]).order("id").range(from, from + 999);
    fail(error);
    // Staged rows (imported, source check not finished) count as a newer reading too.
    rows.push(...((data ?? []) as Json[]).filter((row) => text(row.status) !== "expired" || text(row.note) === IMPORT_STAGING));
    if ((data ?? []).length < 1000) break;
  }
  const dates = await sourceDates(rows);
  const out = new Map<string, number>();
  for (const row of rows) {
    // The reader's own values (original), as the new reading carries them: phase "ESSE", not the site's "ESSE Residences".
    const original = (row.original ?? {}) as Json;
    const key = readingKey({ ...row, ...Object.fromEntries(["project_name", "developer", "phase", "unit_type", "bedrooms_text", "area_sqm"].filter((field) => original[field] != null).map((field) => [field, original[field]])) });
    const when = dates.get(text(row.message_id));
    if (key && Number.isFinite(when) && (!out.has(key) || when! > out.get(key)!)) out.set(key, when!);
  }
  return out;
}

async function importReadings(user: AdminUser, body: Json) {
  if (user.role !== "owner" && user.role !== "editor") throw new HttpError(403, "owner_or_editor_only");
  const ids = [...new Set((Array.isArray(body.message_ids) ? body.message_ids : []).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))];
  if (!ids.length) throw new HttpError(400, "message_ids_required");
  if (ids.length > READING_IMPORT_MAX_MESSAGES) throw new HttpError(400, `max_${READING_IMPORT_MAX_MESSAGES}_messages`);
  const projectFilter = aliasKey(body.project);
  const { data: logs, error } = await db.from("wa_message_log")
    .select("id,status,message_id,group_id,group_name,sender,kind,file_name,media_url,media_temp_url,ai_units,created_at").in("id", ids);
  fail(error);
  const byId = new Map(((logs ?? []) as Json[]).map((log) => [Number(log.id), log]));
  // Oldest message first, so inside one call a newer message is always queued after an older one.
  ids.sort((a, b) => (Date.parse(text(byId.get(a)?.created_at)) || 0) - (Date.parse(text(byId.get(b)?.created_at)) || 0) || a - b);
  const newest = await queuedSourceDates();
  const messages: Json[] = [];
  for (const id of ids) {
    const log = byId.get(id);
    if (!log) { messages.push({ id, result: "not_found" }); continue; }
    // "stored" is accepted too, so a run cut short can be repeated (dedupe_key keeps it to one row per unit).
    if (!["chatgpt_read", "stored"].includes(text(log.status))) { messages.push({ id, result: "not_a_reading", status: log.status }); continue; }
    if (!text(log.message_id)) { messages.push({ id, result: "no_message_id" }); continue; }
    const raw = (log.ai_units ?? {}) as Json;
    const packed = packReading(log, raw);
    const issue = packed.error;
    if (issue) { messages.push({ id, result: issue, review_left: 1 }); continue; }
    const all = packed.units;
    const sent: Json[] = [];
    const skipped: { index: number; reason: string; project_name?: string; availability_status?: string }[] = [];
    all.forEach((unit, index) => {
      if (!unit || typeof unit !== "object" || Array.isArray(unit)) return skipped.push({ index, reason: "not_an_object" });
      const row = unit as Json;
      if (projectFilter && aliasKey(row.project_name) !== projectFilter) return skipped.push({ index, reason: "other_project", project_name: text(row.project_name) });
      const availability = text(row.availability_status).toLowerCase();
      if (availability !== "available") {
        const reason = ["sold", "reserved", "withdrawn"].includes(availability) ? "not_available"
          : availability ? "availability_uncertain" : "availability_missing";
        return skipped.push({ index, reason, project_name: text(row.project_name), availability_status: availability || undefined });
      }
      const queuedAt = newest.get(readingKey(row));
      if (queuedAt && queuedAt > Date.parse(text(log.created_at)) && cairoDay(queuedAt) !== cairoDay(Date.parse(text(log.created_at)))) return skipped.push({ index, reason: "newer_source_in_queue", project_name: text(row.project_name) });
      sent.push(row);
    });
    if (!sent.length) { messages.push({ id, result: "nothing_to_import", units_in_reading: all.length, skipped }); continue; }
    try {
      const result = await intakeBatch({
        units_json: JSON.stringify({ units: sent }), source_group: log.group_name, source_group_id: log.group_id, sender: log.sender,
        message_id: log.message_id, image_url: text(log.media_temp_url).startsWith("https://") ? log.media_temp_url : "",
      }, { phaseInKey: true, stageForCheck: true });
      const outcomes = result.results as Json[];
      const expectedByKey = new Map(outcomes.filter(item => item.expected).map(item => [text(item.dedupe_key), item.expected as Json]));
      const capped = sent.length > 100 ? sent.length - 100 : 0;
      // 1) Source check for EVERY row of this message that waits or is staged - from this run or an earlier,
      //    interrupted one. A row whose matched site unit was updated after the message is set aside; a staged row
      //    that passes becomes pending. If the check cannot run, nothing waits unchecked: pending rows go back to staged.
      const messageAt = Date.parse(text(log.created_at));
      // With a project filter, only that project's rows (by the reader's own name) are checked or changed.
      const inScope = (row: Json) => !projectFilter || aliasKey(((row.original ?? {}) as Json).project_name ?? row.project_name) === projectFilter;
      const { data: open, error: openError } = await db.from("wa_unit_inbox").select(`${INBOX_COLUMNS},dedupe_key`)
        .eq("message_id", text(log.message_id)).in("status", ["pending", "expired"]);
      fail(openError);
      const toCheck = ((open ?? []) as Json[]).filter((row) => (text(row.status) === "pending" || text(row.note) === IMPORT_STAGING) && inScope(row));
      let checkFailed = "";
      const older: number[] = [];
      const fresh: number[] = [];
      try {
        const site = await siteUnitsOf(toCheck.map(row => text(row.project_id)));
        if (!Number.isFinite(messageAt)) throw new Error("message_date_missing");
        for (const row of toCheck) {
          const expected = expectedByKey.get(text(row.dedupe_key)) ?? (row.original as Json)?.verified as Json | undefined;
          if (expected && !matchesSaved(expected, row)) throw new Error("source_readback_mismatch");
          // Re-evaluate even on resume: old match_unit_id values may predate phase matching.
          const match = bestUnit(site, row);
          const siteAt = Date.parse(text(site.find(unit => unit.id === match)?.last_updated_at));
          const stale = Number.isFinite(siteAt) && siteAt > messageAt && cairoDay(siteAt) !== cairoDay(messageAt);
          (stale ? older : fresh).push(Number(row.id));
        }
      } catch (checkError) {
        checkFailed = text((checkError as Error)?.message || checkError).slice(0, 200);
      }
      const stamp = new Date().toISOString();
      const writeErrors: string[] = [];
      const write = async (ids: number[], values: Json, from: { status: string; note?: string }) => {
        if (!ids.length) return;
        let query = db.from("wa_unit_inbox").update({ ...values, updated_at: stamp }).in("id", ids).eq("status", from.status);
        if (from.note) query = query.eq("note", from.note);
        const { error: writeError } = await query;
        if (writeError) writeErrors.push(writeError.message);
      };
      if (checkFailed) {
        // Could not check: pending rows of this message go back to staged (never left waiting unchecked).
        await write(toCheck.filter((row) => text(row.status) === "pending").map((row) => Number(row.id)), { status: "expired", note: IMPORT_STAGING }, { status: "pending" });
      } else {
        const olderNote = `older_than_site_unit:${text(log.created_at)}`;
        await write(older.filter((id) => toCheck.find((row) => Number(row.id) === id && text(row.status) === "pending")), { status: "expired", note: olderNote }, { status: "pending" });
        await write(older.filter((id) => toCheck.find((row) => Number(row.id) === id && text(row.status) !== "pending")), { note: olderNote }, { status: "expired", note: IMPORT_STAGING });
        await write(fresh.filter((id) => toCheck.find((row) => Number(row.id) === id && text(row.status) !== "pending")), { status: "pending", note: null }, { status: "expired", note: IMPORT_STAGING });
      }
      // 2) Accounting from the rows as they are NOW (read again after the writes), found by each unit's dedupe_key.
      const keys = [...new Set(outcomes.map((item) => text(item.dedupe_key)).filter(Boolean))];
      const rowsByKey = new Map<string, Json>();
      for (let i = 0; i < keys.length; i += 200) {
        const { data: found, error: foundError } = await db.from("wa_unit_inbox").select(`${INBOX_COLUMNS},dedupe_key`).in("dedupe_key", keys.slice(i, i + 200));
        fail(foundError);
        for (const row of (found ?? []) as Json[]) rowsByKey.set(text(row.dedupe_key), row);
      }
      const accounted: { index: number; outcome: string; row_id?: number; row_status?: string; reason?: string }[] = [];
      outcomes.forEach((item, index) => {
        const row = rowsByKey.get(text(item.dedupe_key));
        if (!row) return accounted.push({ index, outcome: "not_in_queue_review", reason: text(item.reason) || "row_not_found" });
        if (item.expected && !matchesSaved(item.expected as Json, row)) {
          return accounted.push({ index, outcome: "source_readback_mismatch", row_id: Number(row.id) });
        }
        const status = text(row.status);
        const note = text(row.note);
        const outcome = status === "pending" ? "waiting_for_review"
          : status === "held" ? "held_7_days"
          : status === "rejected" ? "closed_ignored_name"
          : note.startsWith("older_than_site_unit:") ? "set_aside_older_than_site"
          : note === IMPORT_STAGING ? "staged_not_checked"
          : `other_${status}`;
        accounted.push({ index, outcome, row_id: Number(row.id), row_status: status, reason: item.stored ? "queued_now" : text(item.reason) || "already_in_queue" });
      });
      for (let index = outcomes.length; index < sent.length; index++) accounted.push({ index, outcome: "not_in_queue_review", reason: "cut_by_100_cap" });
      // Final = nothing left for a person and nothing unchecked: every unit sent has a row in a final state (waiting
      // after its check, held, closed, or set aside as older), every unit left out has a final reason (stated sold /
      // reserved / withdrawn, newer source), and no row of this message is still staged. Only then: "stored".
      const FINAL_SKIPS = new Set(["not_available", "newer_source_in_queue"]);
      const FINAL_OUTCOMES = new Set(["waiting_for_review", "held_7_days", "closed_ignored_name", "set_aside_older_than_site"]);
      const { data: stagedRows, error: stagedError } = await db.from("wa_unit_inbox").select("id,project_name,original")
        .eq("message_id", text(log.message_id)).eq("status", "expired").eq("note", IMPORT_STAGING);
      fail(stagedError);
      const stagedLeft = ((stagedRows ?? []) as Json[]).filter(inScope).length;
      const reviewLeft = accounted.filter((row) => !FINAL_OUTCOMES.has(row.outcome)).length + skipped.filter((row) => !FINAL_SKIPS.has(row.reason)).length;
      const complete = !projectFilter && !reviewLeft && !(stagedLeft ?? 0) && !checkFailed && !writeErrors.length;
      const inQueue = accounted.filter((row) => FINAL_OUTCOMES.has(row.outcome)).length;
      if (complete && text(log.status) === "chatgpt_read") {
        fail((await db.from("wa_message_log").update({ status: "stored", units_found: all.length, units_stored: inQueue, updated_at: new Date().toISOString() })
          .eq("id", id).eq("status", "chatgpt_read")).error);
      }
      const countOf = (outcome: string) => accounted.filter((row) => row.outcome === outcome).length;
      messages.push({
        id, result: "imported", units_in_reading: all.length, sent: sent.length,
        queued_now: outcomes.filter((item) => item.stored).length, waiting_for_review: countOf("waiting_for_review"), held_7_days: countOf("held_7_days"),
        set_aside_older_than_site: countOf("set_aside_older_than_site"), staged_not_checked: stagedLeft,
        rechecked_rows: toCheck.length, check_failed: checkFailed || undefined, write_errors: writeErrors.length ? writeErrors : undefined,
        review_left: reviewLeft, cut_by_100_cap: capped, units: accounted, skipped, marked_stored: complete && text(log.status) === "chatgpt_read",
      });
    } catch (importError) {
      // Units queued before the error stay (each has its dedupe_key); the message stays as it was, to run again.
      messages.push({ id, result: "error", error: text((importError as Error)?.message || importError).slice(0, 300), skipped });
    }
  }
  return {
    ok: true, project: projectFilter || null,
    totals: {
      messages: ids.length, imported: messages.filter((row) => row.result === "imported").length,
      queued_now: messages.reduce((sum, row) => sum + (Number(row.queued_now) || 0), 0),
      waiting_for_review: messages.reduce((sum, row) => sum + (Number(row.waiting_for_review) || 0), 0),
      held_7_days: messages.reduce((sum, row) => sum + (Number(row.held_7_days) || 0), 0),
      set_aside_older_than_site: messages.reduce((sum, row) => sum + (Number(row.set_aside_older_than_site) || 0), 0),
      staged_not_checked: messages.reduce((sum, row) => sum + (Number(row.staged_not_checked) || 0), 0),
      review_left: messages.reduce((sum, row) => sum + (Number(row.review_left) || 0), 0),
      skipped: messages.reduce((sum, row) => sum + ((row.skipped as unknown[] | undefined)?.length ?? 0), 0),
      errors: messages.filter((row) => row.result === "error").length,
    },
    messages,
  };
}

// ---------- admin ----------

async function list(body: Json) {
  const status = ["pending", "approved", "rejected"].includes(text(body.status)) ? text(body.status) : "pending";
  // No cap on waiting units (Dec 2026): older units used to fall off the list after the newest 1000,
  // so they could not be reviewed or approved. Read every row in pages of 1000 (the API's page size).
  // body.ids limits the list to those units (approve_ready checks only what it approves).
  const onlyIds = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0);
  const rows: Json[] = [];
  const PAGE = 1000;
  // Holds whose 7 days are over leave «held» for good (they used to stay forever).
  const ignoredRead = status === "pending" ? ignoredNames() : Promise.resolve(new Set<string>());
  const holdsDone = status === "pending" && !onlyIds.length ? expireOldHolds() : Promise.resolve(0);
  // Both are awaited below; a failure is reported there, never as an unhandled rejection.
  ignoredRead.catch(() => undefined);
  holdsDone.catch(() => undefined);
  if (onlyIds.length) {
    // In chunks of 200 ids so the request URL stays short.
    for (let start = 0; start < onlyIds.length; start += 200) {
      const { data, error } = await db.from("wa_unit_inbox").select(INBOX_COLUMNS).eq("status", status).in("id", onlyIds.slice(start, start + 200));
      fail(error);
      rows.push(...((data ?? []) as Json[]));
    }
  } else {
    // Two pages at a time.
    const readPage = async (from: number) => {
      const { data, error } = await db.from("wa_unit_inbox").select(INBOX_COLUMNS).eq("status", status)
        .order(status === "pending" ? "created_at" : "decided_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + PAGE - 1);
      fail(error);
      return (data ?? []) as Json[];
    };
    const seen = new Set<number>();
    for (let from = 0; ; from += 2 * PAGE) {
      const pages = await Promise.all([readPage(from), readPage(from + PAGE)]);
      // A unit that arrives between two reads can push a row onto the next page: keep it once.
      for (const row of pages.flat()) if (!seen.has(Number(row.id))) { seen.add(Number(row.id)); rows.push(row); }
      if (pages.some((page) => page.length < PAGE)) break;
    }
  }
  // When each waiting unit's message was posted (the replacement rule needs it: same-day listings are siblings),
  // and which messages announce a launch. Read once, side by side.
  let rowDates = new Map<string, number>();
  let launches = new Set<string>();
  if (status === "pending") {
    // Names ignored in «بوابة المشاريع» (rows ChatGPT wrote directly too) close and leave the list.
    const [ignored] = await Promise.all([ignoredRead, holdsDone]);
    const drop = rows.filter((row) => !text(row.project_id) && ignored.has(aliasKey(row.project_name)));
    if (drop.length) {
      await closeIgnored(ignored, drop, []);
      const gone = new Set(drop.map((row) => Number(row.id)));
      for (let i = rows.length - 1; i >= 0; i--) if (gone.has(Number(rows[i].id))) rows.splice(i, 1);
    }
    [rowDates, launches] = await Promise.all([sourceDates(rows), launchMessages(rows.map((row) => row.message_id))]);
    // The same unit sent more than once (same project, type, bedrooms and area): the newest message stays,
    // the older copies leave the list as "expired" (Dec 2026).
    if (!onlyIds.length) {
      const old: { id: number; keep: number }[] = [];
      const duplicates = duplicateLists(rows);
      const dates = rowDates;
      for (const list of duplicates) {
        // Nothing contradicts (16 Dec 2026, duplicates.ts): the newest takes what it is missing, then the others leave.
        const settled = settleDuplicates(list, (row) => dates.get(text(row.message_id)), cairoDay);
        if (settled) {
          const keep = list.find((row) => Number(row.id) === settled.keep)!;
          // The kept row must still be what was read: decided or edited a moment ago, the others wait for the next run.
          const values: Json = { updated_at: new Date().toISOString() };
          if (Object.keys(settled.fill).length) Object.assign(values, settled.fill, { original: { ...((keep.original ?? {}) as Json), merged_from: settled.from } });
          const { data: saved, error } = await db.from("wa_unit_inbox").update(values)
            .eq("id", settled.keep).eq("status", "pending").eq("updated_at", keep.updated_at).select("id,updated_at");
          fail(error);
          if (!saved?.length) continue;
          Object.assign(keep, values, { updated_at: saved[0].updated_at });
          old.push(...settled.close.map((id) => ({ id, keep: settled.keep })));
          continue;
        }
        // Inbox insertion order is not evidence of source order. Never auto-close competing plans.
        if (new Set(list.map(planKey)).size !== 1) continue;
        if (list.some(row => !dates.has(text(row.message_id)))) continue;
        const at = (row: Json) => dates.get(text(row.message_id))!;
        const sorted = [...list].sort((a, b) => at(b) - at(a));
        for (const row of sorted.slice(1)) {
          if (cairoDay(at(row)) !== cairoDay(at(sorted[0]))) old.push({ id: Number(row.id), keep: Number(sorted[0].id) });
        }
      }
      const stamp = new Date().toISOString();
      const gone = new Set<number>();
      const readAt = new Map(rows.map((row) => [Number(row.id), row.updated_at])); // edited since: stays for the next run
      for (const item of old) {
        const { data: closed, error } = await db.from("wa_unit_inbox").update({ status: "expired", note: `duplicate_of:${item.keep}`, updated_at: stamp })
          .eq("id", item.id).eq("status", "pending").eq("updated_at", readAt.get(item.id)).select("id");
        fail(error);
        if (closed?.length) gone.add(item.id);
      }
      for (let i = rows.length - 1; i >= 0; i--) if (gone.has(Number(rows[i].id))) rows.splice(i, 1);
    }
  }
  const autoFilled: Record<string, Record<string, FillSource>> = {};
  const previouslyRejected: Record<string, string> = {};
  const suggestions: Record<string, Suggestion> = {};
  const finishingSuggestions: Record<string, string> = {};
  const projectAreas = new Set<string>();
  /** Site projects that have at least one photo (a unit without its own photos shows the project's). */
  const projectPhotos = new Set<string>();
  /** Every site unit of the waiting units' projects, read once (matching, price rules and phases use the same read). */
  let siteUnits: Promise<Json[]> | undefined;
  const refused = new Map<number, Doubt>();
  const matched = new Map<Json, Json>();
  if (status === "pending") {
    // Unmatched units: a name the admin already confirmed links by itself (saved), otherwise the
    // most likely project is suggested for one-click confirmation.
    const unmatched = rows.filter((row) => !text(row.project_id));
    if (unmatched.length) {
      const developersRead = allDevelopers();
      const [projects, aliases, developers, groupDev] = await Promise.all([allProjects(), allAliases(), developersRead, developersRead.then(groupDevelopers)]);
      for (const row of unmatched) {
        // Units saved before the group's developer was known: fill it now (only when the message named none).
        const resolved = resolveDeveloper(row.developer, groupDev.get(text(row.source_group_id)) ?? "", developers);
        if (resolved.developer && resolved.developer !== text(row.developer)) {
          const { error: devError } = await db.from("wa_unit_inbox").update({ developer: resolved.developer, updated_at: new Date().toISOString() }).eq("id", Number(row.id)).eq("status", "pending");
          if (!devError) row.developer = resolved.developer;
        }
        const aliased = aliases.get(aliasKey(row.project_name));
        const project = aliased ? projects.find((item) => item.id === aliased) : null;
        if (project) {
          const linked = { project_id: project.id, project_name: project.name, developer: project.developer, updated_at: new Date().toISOString() };
          const { error: linkError } = await db.from("wa_unit_inbox").update(linked).eq("id", Number(row.id)).eq("status", "pending");
          if (!linkError) Object.assign(row, linked, { location: row.location || project.location });
          continue;
        }
        const suggestion = suggestProject(projects, text(row.project_name), text(row.developer), text(row.area_group));
        // Claude's grouping thought this name is a site project (research_run): one-click confirm too.
        const ai = text(row.suggested_project_id) ? projects.find((item) => item.id === text(row.suggested_project_id)) : null;
        if (suggestion) suggestions[String(row.id)] = suggestion;
        else if (ai) suggestions[String(row.id)] = { project_id: ai.id, name: ai.name, kind: "ai" };
      }
    }
    // Units saved before a match existed (or before the better type match) get one now, and the
    // details the message left out are filled from the site (shown to the admin as auto-filled).
    const projectIds = [...new Set(rows.map((row) => text(row.project_id)).filter(Boolean))];
    // Earlier rejections, read side by side with the projects and their units.
    const rejectedRead = async () => await db.from("wa_unit_inbox")
      .select("project_id,project_name,unit_type,bedrooms_text,area_sqm,starting_price,decided_at").eq("status", "rejected")
      .order("decided_at", { ascending: false }).limit(5000);
    const projectsRead = async () => projectIds.length
      ? await db.from("projects").select("id,developer,down_payment_text,installments_text,delivery_text,finishing,area_group,sub_area,location,image_url,gallery_urls").in("id", projectIds)
      : { data: [], error: null };
    siteUnits = siteUnitsOf(projectIds);
    const [units, { data: projects, error: projectsError }, { data: rejected, error: rejectedError }] = await Promise.all([siteUnits, projectsRead(), rejectedRead()]);
    fail(projectsError);
    fail(rejectedError);
    if (projectIds.length) {
      const unitsByProject = new Map<string, Json[]>();
      for (const unit of units) {
        const own = unitsByProject.get(text(unit.project_id));
        if (own) own.push(unit); else unitsByProject.set(text(unit.project_id), [unit]);
      }
      const projectById = new Map(((projects ?? []) as Json[]).map((project) => [text(project.id), project]));
      for (const project of projectById.values()) if (hasPlace(project)) projectAreas.add(text(project.id));
      for (const project of projectById.values()) if (hasPhotos(project)) projectPhotos.add(text(project.id));
      for (const row of rows) {
        if (!text(row.project_id)) continue;
        const own = unitsByProject.get(text(row.project_id)) ?? [];
        row.match_unit_id = replaceTarget(own, row, rowDates.get(text(row.message_id)));
        const match = own.find((unit) => unit.id === row.match_unit_id) ?? null;
        if (match) matched.set(row, match);
        if (text(row.developer) && norm(row.developer) !== norm(projectById.get(text(row.project_id))?.developer)) refused.set(Number(row.id), "dev_mismatch");
        const filled = fillGaps(row, match, projectById.get(text(row.project_id)) ?? null, own);
        if (Object.keys(filled).length) autoFilled[String(row.id)] = filled;
      }
      // What approve() would refuse (checkSourceOrder) is said here, not retried in silence every 15 minutes. A message
      // older than the one the site's card came from says nothing new: it leaves the queue.
      const told = await siteSources([...matched.values()]);
      const closing: Json[] = [];
      for (const [row, match] of matched) {
        const sent = rowDates.get(text(row.message_id)), source = told.get(text(match.id));
        if (!sent || !source) continue;
        if (cairoDay(sent) === cairoDay(source.at) && planKey(match) !== planKey(row)) refused.set(Number(row.id), refused.get(Number(row.id)) ?? "source_conflict");
        else if (source.at > sent) {
          // Only the very listing the newer message spoke about (same area, price within 10%); a near area is another unit.
          if (source.message && !onlyIds.length && sameListing(match, row)) closing.push(row);
          else refused.set(Number(row.id), refused.get(Number(row.id)) ?? "older_source");
        }
      }
      for (const row of closing) {
        const { data: closed, error } = await db.from("wa_unit_inbox")
          .update({ status: "expired", note: `older_than_site_unit:${text(matched.get(row)!.last_updated_at)}`, updated_at: new Date().toISOString() })
          .eq("id", Number(row.id)).eq("status", "pending").eq("updated_at", row.updated_at).select("id");
        fail(error);
        if (closed?.length) rows.splice(rows.indexOf(row), 1);
      }
      // A project with no default finishing whose units on the site all have the same one:
      // suggested as the project's default (the admin confirms it in the project header).
      for (const id of projectIds) {
        if (text(projectById.get(id)?.finishing)) continue;
        const values = (unitsByProject.get(id) ?? []).map((unit) => text(unit.finishing)).filter(Boolean);
        if (values.length >= 2 && new Set(values.map((value) => value.toLowerCase())).size === 1) finishingSuggestions[id] = values[0];
      }
    }
    const rejectedAt = new Map<string, string>();
    for (const row of (rejected ?? []) as Json[]) if (!rejectedAt.has(rejectKey(row))) rejectedAt.set(rejectKey(row), text(row.decided_at));
    for (const row of rows) {
      const when = rejectedAt.get(rejectKey(row));
      if (when) previouslyRejected[String(row.id)] = when;
    }
  }
  const ids = [...new Set(rows.map((row) => text(row.match_unit_id)).filter(Boolean))];
  // In chunks: thousands of ids in one request make the URL too long.
  const matchesRead = inParallel(chunksOf(ids, 200), async (chunk) => {
    const result = await db.from("units").select(`${UNIT_COLUMNS},image_url,gallery_urls`).in("id", chunk);
    fail(result.error);
    return (result.data ?? []) as Json[];
  });
  // New projects (drafts): their facts fill the units' gaps, and their status decides the units' readiness.
  const drafts: Record<string, Json> = {};
  const draftIds = [...new Set(rows.map((row) => text(row.draft_id)).filter(Boolean))];
  const draftsRead = async () => draftIds.length ? await db.from("wa_project_drafts").select(DRAFT_COLUMNS).in("id", draftIds) : { data: [], error: null };
  const [matchRows, { data: draftRows, error: draftError }] = await Promise.all([matchesRead, draftsRead()]);
  fail(draftError);
  const unitsWithPhotos = new Set<string>();
  const matches: Json[] = matchRows.flat().map(({ image_url, gallery_urls, ...unit }) => {
    if (hasPhotos({ image_url, gallery_urls })) unitsWithPhotos.add(text(unit.id));
    return unit;
  });
  if (draftIds.length) {
    for (const draft of (draftRows ?? []) as Json[]) drafts[text(draft.id)] = draft;
    if (status === "pending") {
      for (const row of rows) {
        const draft = drafts[text(row.draft_id)];
        if (!draft || text(row.project_id)) continue;
        // Only facts with 2 sources or confirmed by the admin (a weak fact is shown on the draft, not used).
        const trusted: Json = {};
        const sources = (draft.sources ?? {}) as Record<string, unknown>;
        const confirmed = new Set(((draft.confirmed as string[]) ?? []).map(text));
        for (const field of FILL_FIELDS) if (confirmed.has(field) || (Array.isArray(sources[field]) && (sources[field] as unknown[]).length >= 2)) trusted[field] = draft[field];
        const filled = fillGaps(row, null, trusted, []);
        if (Object.keys(filled).length) autoFilled[String(row.id)] = { ...(autoFilled[String(row.id)] ?? {}), ...filled };
      }
    }
  }
  // Details the web filled (2 sites) for a project's missing facts: shown as «من النت».
  for (const row of rows) {
    const web = (row.web_filled ?? {}) as Record<string, unknown>;
    for (const field of Object.keys(web)) {
      if (!text(row[field])) continue;
      autoFilled[String(row.id)] = { ...(autoFilled[String(row.id)] ?? {}), [field]: "web" };
    }
  }
  const duplicates = findDuplicates(rows);
  const [prices, aliases] = status === "pending"
    ? await Promise.all([priceChecks(rows, rowDates, siteUnits), typeAliases()])
    : [{ checks: {} as Record<string, PriceCheck>, raises: [] as PriceRaiseCard[] }, new Map<string, UnitType>()] as const;
  // Launch units (top priority): no price rule, shown with a red «لانش» mark.
  const launchUnits: Record<string, true> = {};
  if (status === "pending") {
    for (const row of rows) if (launches.has(text(row.message_id))) launchUnits[String(row.id)] = true;
  }
  // Ready = every detail present and nothing doubtful (one click, or all at once); the rest wait in "مراجعة" with the reasons.
  const doubts: Record<string, Doubt[]> = {};
  if (status === "pending") {
    const matchPrice = new Map(matches.map((unit) => [text(unit.id), Number(unit.starting_price) || 0]));
    const ctx = {
      hasProject: (row: Json) => Boolean(text(row.project_id)),
      draftStatus: (row: Json) => text(drafts[text(row.draft_id)]?.status),
      suggested: new Set(Object.keys(suggestions)),
      duplicates,
      rejectedBefore: previouslyRejected,
      developersByKey: developersByProject(rows),
      replacedPrice: new Map(rows.filter((row) => matchPrice.get(text(row.match_unit_id))).map((row) => [String(row.id), matchPrice.get(text(row.match_unit_id))!])),
      // Price rules (Dec 2026) replace the old 40% check.
      priceCheck: (row: Json) => (launchUnits[String(row.id)] ? "" : prices.checks[String(row.id)]?.verdict ?? ""),
      hasArea: (row: Json) =>
        text(row.project_id) ? projectAreas.has(text(row.project_id)) : (text(drafts[text(row.draft_id)]?.area_group) ? hasPlace(drafts[text(row.draft_id)]) : hasPlace(row)),
      // Rules of 13 Dec 2026: plans that do not add up, a price per m2 far from the project's, a type nobody mapped.
      planError: (row: Json) => Array.isArray(((row.original ?? {}) as Json).plan_errors) && (((row.original ?? {}) as Json).plan_errors as unknown[]).length > 0,
      pricePerMeterOff: (row: Json) => !launchUnits[String(row.id)] && prices.checks[String(row.id)]?.ppm_off === true,
      unknownType: (row: Json) => Boolean(text(row.unit_type)) && !fixedType(row, aliases),
      phaseMissing: (row: Json) => (Boolean(text(row.phase)) || !launchUnits[String(row.id)]) && prices.checks[String(row.id)]?.phase_missing === true,
    };
    for (const row of rows) {
      const why = refused.get(Number(row.id));
      doubts[String(row.id)] = [...doubtsFor(row, ctx), ...(why ? [why] : [])];
    }
  }
  // Ready units that would go on the site with no photo at all: the project has none and the site unit
  // they update has none. They are not approved automatically; the admin sees which projects need photos.
  const noPhotos: Record<string, true> = {};
  const photoGaps: { project_id: string; name: string; developer: string; waiting: number }[] = [];
  if (status === "pending") {
    const gaps = new Map<string, number>();
    for (const row of rows) {
      const projectId = text(row.project_id);
      if (!projectId || projectPhotos.has(projectId) || unitsWithPhotos.has(text(row.match_unit_id))) continue;
      noPhotos[String(row.id)] = true;
      if (!(doubts[String(row.id)] ?? []).length) gaps.set(projectId, (gaps.get(projectId) ?? 0) + 1);
    }
    const gapsRead = async () => gaps.size ? await db.from("projects").select("id,name,developer").in("id", [...gaps.keys()]) : { data: [], error: null };
    const suggestedRead = async () => await db.from("wa_photo_suggestions").select("project_id").eq("status", "pending").limit(500);
    const [{ data: gapProjects, error: gapError }, { data: suggested, error: suggestedError }] = await Promise.all([gapsRead(), suggestedRead()]);
    fail(gapError);
    fail(suggestedError);
    if (gaps.size) {
      for (const project of (gapProjects ?? []) as Json[]) {
        photoGaps.push({ project_id: text(project.id), name: text(project.name), developer: text(project.developer), waiting: gaps.get(text(project.id)) ?? 0 });
      }
      photoGaps.sort((a, b) => b.waiting - a.waiting || a.name.localeCompare(b.name));
    }
    // Projects whose suggested photos wait for the admin stay listed even with no waiting units
    // (a new project published from WhatsApp: its units went on the site with it).
    const extra = [...new Set(((suggested ?? []) as Json[]).map((row) => text(row.project_id)))].filter((id) => id && !photoGaps.some((gap) => gap.project_id === id));
    if (extra.length) {
      const { data: extraProjects, error: extraError } = await db.from("projects").select("id,name,developer,image_url,gallery_urls").in("id", extra);
      fail(extraError);
      for (const project of (extraProjects ?? []) as Json[]) {
        if (!hasPhotos(project)) photoGaps.push({ project_id: text(project.id), name: text(project.name), developer: text(project.developer), waiting: 0 });
      }
    }
  }
  const counts: Record<string, number> = {};
  const countsRead = Promise.all(["pending", "approved", "rejected"].map(async (key) => {
    const { count } = await db.from("wa_unit_inbox").select("id", { count: "exact", head: true }).eq("status", key);
    return [key, count ?? 0] as const;
  }));
  const pending = status === "pending";
  const [countRows, photoChecks, photoSuggestions, hotUpdates, autoApprove, held] = await Promise.all([
    countsRead,
    pending ? currentPhotoChecks(rows) : {},
    pending ? latestSuggestions(photoGaps.map((gap) => gap.project_id)).then((found) => Object.fromEntries(found)) : {},
    pending ? hotUpdatesCount() : undefined,
    pending ? autoApproveState() : undefined,
    pending ? heldCounts() : undefined,
  ]);
  for (const [key, count] of countRows) counts[key] = count;
  return { items: rows, matches, counts, duplicates, auto_filled: autoFilled, previously_rejected: previouslyRejected,
    suggestions, finishing_suggestions: finishingSuggestions, doubts, drafts,
    no_photos: noPhotos, photo_gaps: photoGaps, photo_checks: photoChecks,
    photo_suggestions: photoSuggestions,
    price_checks: prices.checks, price_raises: prices.raises, launch_units: launchUnits,
    hot_updates: hotUpdates, auto_approve: autoApprove, held };
}

/** A project or unit has a photo when its cover or its gallery holds at least one URL. */
function hasPhotos(row: Json) {
  return Boolean(text(row.image_url) || text(row.gallery_urls).split(",").some((url) => url.trim()));
}

/**
 * Same unit sent more than once (another group or another message) before anyone decided:
 * same linked project, phase, type, bedrooms and exact area. Answer: inbox id -> the other ids.
 */
function duplicateLists(rows: Json[]): Json[][] {
  const groups = new Map<string, Json[]>();
  for (const row of rows) {
    const key = unitKey(row);
    if (!key || !text(row.message_id)) continue;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].filter((list) => list.length >= 2 && new Set(list.map((row) => text(row.message_id) || String(row.id))).size >= 2);
}

function findDuplicates(rows: Json[]) {
  const out: Record<string, number[]> = {};
  for (const list of duplicateLists(rows)) {
    for (const row of list) out[String(row.id)] = list.filter((other) => other.id !== row.id).map((other) => Number(other.id));
  }
  return out;
}

// ---------- price rules (Dec 2026) ----------

interface PriceCheck {
  verdict: PriceVerdict; diff: number | null; ref_price: number | null; ref_unit_id: string | null;
  /** The price per m2 is under half or over 2.5 times the median of the project's units on the site. */
  ppm_off?: boolean;
  /** For a type name the fixed list does not know: the project's type this unit is priced and sized like. */
  type_suggestion?: string;
  /** The project has phases on the site and this unit names none: it waits for the admin. */
  phase_missing?: boolean;
}
interface PriceRaiseCard { group: string; project_id: string; project_name: string; phase: string; diff: number; ids: number[]; types: number; notice: boolean }

/** Every site unit of these projects (pages of 1000: the API returns at most 1000 rows per request). */
async function siteUnitsOf(projectIds: string[]): Promise<Json[]> {
  const ids = [...new Set(projectIds.filter(Boolean))];
  const parts = await inParallel(chunksOf(ids, 50), async (chunk) => {
    const out: Json[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from("units").select("id,project_id,developer,phase,unit_type,unit_type_raw,bedrooms_text,area_sqm,starting_price,down_payment_text,installments_text,last_updated_at,availability_status,delivery_text,finishing,payment_plans")
        .in("project_id", chunk).order("id").range(from, from + 999);
      fail(error);
      out.push(...((data ?? []) as Json[]));
      if ((data ?? []).length < 1000) break;
    }
    return out;
  });
  return parts.flat();
}

/**
 * The price rule for every waiting unit of a site project:
 * - measured against the site's latest price of the same project + phase + type + bedrooms (the same unit when
 *   there is one): up to 10% ok, 10-20% a look, over 20% most likely wrong;
 * - nothing to measure against: the first unit of its type goes up when its phase is known or the project has no
 *   phases on the site (one phase), else it waits;
 * - 3+ types of one phase up by about the same % (or a price change announced by the developer): one raise card.
 * Phases are filled the site's way first (also from the WhatsApp project name, e.g. "Sarai - ESSE Residences").
 */
async function priceChecks(rows: Json[], dates: Map<string, number> = new Map(), siteUnits?: Promise<Json[]>): Promise<{ checks: Record<string, PriceCheck>; raises: PriceRaiseCard[] }> {
  const linked = rows.filter((row) => text(row.project_id));
  const projectIds = [...new Set(linked.map((row) => text(row.project_id)))];
  const checks: Record<string, PriceCheck> = {};
  if (!projectIds.length) return { checks, raises: [] };
  const [units, spellings] = await Promise.all([siteUnits ?? siteUnitsOf(projectIds), phaseSpellings(projectIds, siteUnits)]);
  const byProject = new Map<string, Json[]>();
  for (const unit of units) byProject.set(text(unit.project_id), [...(byProject.get(text(unit.project_id)) ?? []), unit]);
  // Phases the site's way (saved, so later rules and ChatGPT see them too).
  const stamp = new Date().toISOString();
  for (const row of linked) {
    const original = (row.original ?? {}) as Json;
    const phase = resolvePhase(row.phase, original.project_name, spellings.get(text(row.project_id)));
    if (phase && phase !== text(row.phase)) {
      const { error } = await db.from("wa_unit_inbox").update({ phase, updated_at: stamp }).eq("id", Number(row.id)).eq("status", "pending");
      if (!error) row.phase = phase;
    }
  }
  const raiseInputs: { id: string; group: string; typeKey: string; diff: number }[] = [];
  for (const row of linked) {
    const id = String(row.id);
    const price = Number(row.starting_price) || 0;
    if (!(price > 0)) continue;
    const own = byProject.get(text(row.project_id)) ?? [];
    const phased = own.some((unit) => text(unit.phase)) || Boolean(spellings.get(text(row.project_id))?.size);
    const phase = text(row.phase);
    // The fixed type on both sides ("Twinhome" == "Twin House", "2 Bedrooms" == "2"); the old loose match as a fallback.
    const rowType = unitType(text(row.unit_type_raw) || row.unit_type, row.developer, row.area_sqm) ?? unitType(row.unit_type, row.developer, row.area_sqm);
    const sameKind = (unit: Json) => (rowType && unitType(unit.unit_type, unit.developer ?? row.developer, unit.area_sqm) === rowType) || sameType(unit.unit_type, row.unit_type);
    const same = own.filter((unit) => Number(unit.starting_price) > 0 && sameKind(unit)
      && cleanBedrooms(unit.bedrooms_text) === cleanBedrooms(row.bedrooms_text) && (!(phased && phase) || norm(unit.phase) === norm(phase)));
    const matchId = replaceTarget(own, row, dates.get(text(row.message_id)));
    const match = own.find((unit) => text(unit.id) === matchId && Number(unit.starting_price) > 0) ?? null;
    const ref = match ?? [...same].sort((a, b) => text(b.last_updated_at).localeCompare(text(a.last_updated_at)))[0] ?? null;
    // 13 Dec 2026: a price per m2 far from the project's own units waits for the admin, whatever the type rule says.
    const liveUnits = own.filter((unit) => text(unit.availability_status) === "available" && Number(unit.area_sqm) > 0);
    const extra: Pick<PriceCheck, "ppm_off" | "type_suggestion" | "phase_missing"> = {};
    if ((phased && !phase) || uncertainPhase(phase, spellings.get(text(row.project_id)))) extra.phase_missing = true;
    if (pricePerMeterOutlier(price, row.area_sqm, liveUnits.map((unit) => Number(unit.starting_price) / Number(unit.area_sqm)))) extra.ppm_off = true;
    if (!rowType) {
      const suggested = typeByPrice(row, liveUnits);
      if (suggested) extra.type_suggestion = suggested;
    }
    if (!ref) {
      // A project with no phases on the site is one phase (3 Dec 2026): its first unit of a type goes up too.
      checks[id] = { verdict: phase || !phased ? "ok" : "first_no_phase", diff: null, ref_price: null, ref_unit_id: null, ...extra };
      continue;
    }
    const diff = priceDiff(price, Number(row.area_sqm) || 0, { price: Number(ref.starting_price), area: Number(ref.area_sqm) || 0, sameUnit: Boolean(match) });
    checks[id] = { verdict: priceBand(diff), diff: Math.round(diff * 1000) / 1000, ref_price: Number(ref.starting_price), ref_unit_id: text(ref.id), ...extra };
    raiseInputs.push({ id, group: `${text(row.project_id)}|${norm(phase)}`, typeKey: `${norm(row.unit_type)}|${norm(row.bedrooms_text)}`, diff });
  }
  // A price change the developer announced in the last 14 days (project updates): one raised type is enough.
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [{ data: notices, error: noticeError }, { data: projectRows }] = await Promise.all([
    db.from("wa_project_updates").select("project_id").eq("update_type", "price_change")
      .in("status", ["pending", "applied"]).gte("message_date", since).in("project_id", projectIds.slice(0, 300)),
    db.from("projects").select("id,name").in("id", projectIds.slice(0, 300)),
  ]);
  fail(noticeError);
  const noticed = new Set(((notices ?? []) as Json[]).map((row) => text(row.project_id)));
  const groupsWithNotice = new Set(raiseInputs.map((item) => item.group).filter((group) => noticed.has(group.split("|")[0])));
  const names = new Map<string, string>();
  for (const project of (projectRows ?? []) as Json[]) names.set(text(project.id), text(project.name));
  const raises: PriceRaiseCard[] = findRaises(raiseInputs, groupsWithNotice).map((raise) => {
    for (const id of raise.ids) checks[id] = { ...checks[id], verdict: "raise" };
    const [projectId, phaseKey] = raise.group.split("|");
    const phase = text(linked.find((row) => raise.ids.includes(String(row.id)) && norm(row.phase) === phaseKey)?.phase);
    return { group: raise.group, project_id: projectId, project_name: names.get(projectId) ?? "", phase, diff: Math.round(raise.diff * 1000) / 1000, ids: raise.ids.map(Number), types: raise.types, notice: groupsWithNotice.has(raise.group) };
  });
  return { checks, raises: raises.sort((a, b) => b.ids.length - a.ids.length) };
}

async function loadInbox(id: unknown) {
  const { data, error } = await db.from("wa_unit_inbox").select(INBOX_COLUMNS).eq("id", Number(id)).maybeSingle();
  fail(error);
  if (!data) throw new HttpError(404, "inbox_item_not_found");
  return data as Json;
}

/** Fields the admin may edit before approving. */
function cleanEdits(input: Json) {
  const out: Json = {};
  const has = (key: string) => Object.prototype.hasOwnProperty.call(input, key);
  for (const field of TEXT_FIELDS) if (has(field)) out[field] = text(input[field]).slice(0, 2000) || null;
  if (has("area_sqm")) out.area_sqm = positiveNumber(input.area_sqm);
  if (has("starting_price")) out.starting_price = positiveNumber(input.starting_price);
  if (has("project_id")) {
    const id = text(input.project_id);
    if (id && !/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "project_id_invalid");
    out.project_id = id || null;
  }
  if (has("match_unit_id")) {
    const id = text(input.match_unit_id);
    if (id && !/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "unit_id_invalid");
    out.match_unit_id = id || null;
  }
  return out;
}

async function save(body: Json, user: AdminUser | null = null) {
  const item = await loadInbox(body.id);
  if (item.status !== "pending") throw new HttpError(409, "already_decided");
  const edits = cleanEdits((body.values as Json) ?? {});
  if (edits.project_id) {
    const { data: project } = await db.from("projects").select("id,name,developer").eq("id", text(edits.project_id)).maybeSingle();
    if (!project) throw new HttpError(404, "project_not_found");
    edits.project_name = project.name;
    edits.developer = project.developer;
    // The admin picked the project by hand for a name the site did not know: remember it.
    if (!text(item.project_id)) await rememberAlias(item.project_name, text(edits.project_id), user?.id ?? null).catch(() => false);
  }
  // The admin picked a fixed type for a developer product name the list did not know: the next units with that
  // name from this developer follow it (13 Dec 2026).
  const chosenType = text(edits.unit_type);
  const rawType = text(item.unit_type_raw) || text(item.unit_type);
  const developer = text(edits.developer) || text(item.developer);
  const typed = { area_sqm: edits.area_sqm ?? item.area_sqm, project_id: text(edits.project_id) || text(item.project_id) };
  if (chosenType && (UNIT_TYPES as readonly string[]).includes(chosenType) && rawType && norm(rawType) !== norm(chosenType) && !unitType(rawType, developer, typed.area_sqm)) {
    await db.from("wa_unit_type_aliases").upsert({ alias_key: typeAliasKey(rawType, developer, typed), alias: rawType.slice(0, 300), developer: developer.slice(0, 300) || null, unit_type: chosenType, created_by: user?.id ?? null })
      .then(() => undefined, () => undefined);
    if (!text(item.unit_type_raw)) edits.unit_type_raw = rawType.slice(0, 300);
  }
  edits.updated_at = new Date().toISOString();
  const { data, error } = await db.from("wa_unit_inbox").update(edits).eq("id", Number(item.id)).select(INBOX_COLUMNS).single();
  fail(error);
  return { item: data };
}

/**
 * When what a site card says was told: the date of the WhatsApp message it was last written from, not the moment it was
 * approved (a message of the 14th approved on the 16th must not hide the one of the 15th). A card edited by hand or
 * imported since keeps its own last update (message: false).
 */
async function siteSources(units: Json[]): Promise<Map<string, { at: number; message: boolean }>> {
  const out = new Map<string, { at: number; message: boolean }>();
  for (const unit of units) {
    const at = Date.parse(text(unit.last_updated_at));
    if (Number.isFinite(at)) out.set(text(unit.id), { at, message: false });
  }
  const written: Json[] = [];
  await inParallel(chunksOf([...out.keys()], 50), async (chunk) => {
    const { data, error } = await db.from("wa_unit_inbox").select("id,message_id,result_unit_id,decided_at").eq("status", "approved").in("result_unit_id", chunk).limit(1000);
    fail(error);
    written.push(...((data ?? []) as Json[]));
  });
  const latest = new Map<string, Json>();
  for (const row of written) {
    const before = latest.get(text(row.result_unit_id));
    if (!before || Date.parse(text(row.decided_at)) > Date.parse(text(before.decided_at))) latest.set(text(row.result_unit_id), row);
  }
  const dates = await sourceDates([...latest.values()]);
  for (const [id, row] of latest) {
    const sent = dates.get(text(row.message_id));
    if (sent && Math.abs(out.get(id)!.at - Date.parse(text(row.decided_at))) <= 2 * 60_000) out.set(id, { at: sent, message: true });
  }
  return out;
}

// Read the actual pending rows and message dates directly. list() has side effects.
async function checkSourceOrder(saved: Json, site?: Json) {
  const { data, error } = await db.from("wa_unit_inbox").select(INBOX_COLUMNS)
    .eq("project_id", text(saved.project_id)).in("status", ["pending", "held"]).limit(1000);
  fail(error);
  if (!data || data.length >= 1000) throw new HttpError(409, "incomplete_queue");
  const peers = (data as Json[]).filter(row => unitKey(row) === unitKey(saved));
  const actual = peers.find(row => row.id === saved.id);
  if (!actual || actual.status !== "pending" || !matchesSaved(saved, actual)) throw new HttpError(409, "source_readback_mismatch");
  const dates = await sourceDates(peers);
  const at = dates.get(text(saved.message_id));
  if (!at) throw new HttpError(409, "message_date_missing");
  const siteAt = site ? (await siteSources([site])).get(text(site.id))?.at : undefined;
  for (const other of [...peers, ...(site ? [site] : [])]) {
    const when = other === site ? siteAt : dates.get(text(other.message_id));
    if (!when) throw new HttpError(409, "source_date_missing");
    if (cairoDay(when) === cairoDay(at) && planKey(other) !== planKey(saved)) throw new HttpError(409, "same_day_conflict");
    if (when > at) throw new HttpError(409, "newer_source");
  }
}

async function approve(user: AdminUser, body: Json) {
  if(localBrain && (user.role!=="owner" || body.auto===true)) throw new HttpError(403,"individual_owner_review_required");
  const item = await loadInbox(body.id);
  const expected = (item.original as Json)?.verified as Json | undefined;
  if (localBrain && (!expected || !item.updated_at || body.reviewed_at !== item.updated_at
      || ((item.original as Json)?.plan_errors as unknown[])?.length)) {
    throw new HttpError(409, "review_fresh_source_required");
  }
  if (expected && (!matchesSaved(expected, item) || !matchesSaved(expected, { ...item, ...cleanEdits((body.values as Json) ?? {}) }))) {
    throw new HttpError(409, "source_readback_mismatch");
  }
  // Review the exact previously displayed row. A stale click, edited reading
  // or failed audit must not even save an inbox edit or create an alias.
  const saved = localBrain ? item : (await save(body, user)).item as Json;
  if (expected && !matchesSaved(expected, saved)) throw new HttpError(409, "source_readback_mismatch");
  const { data: project } = await db.from("projects").select("id,name,developer,location").eq("id", text(saved.project_id)).maybeSingle();
  if (!project) throw new HttpError(400, "project_required");
  if (!text(saved.unit_type)) throw new HttpError(400, "unit_type_required");
  if (!saved.area_sqm) throw new HttpError(400, "area_required");
  if (!saved.starting_price) throw new HttpError(400, "price_required");
  const status = APPROVE_STATUSES.includes(text(body.availability_status)) ? text(body.availability_status) : "available";

  const replaceId = text(body.replace_unit_id);
  // Same gap filling the admin saw in the list (quick approve sends no values).
  const { data: projectRows } = await db.from("projects").select("id,down_payment_text,installments_text,delivery_text,finishing").eq("id", project.id).maybeSingle();
  const { data: siteUnits, error: siteError } = await db.from("units").select(`id,project_id,developer,phase,unit_type,unit_type_raw,bedrooms_text,area_sqm,starting_price,availability_status,last_updated_at,${FILL_FIELDS.join(",")}`).eq("project_id", project.id).limit(2000);
  fail(siteError);
  const own = (siteUnits ?? []) as Json[];
  // Rules of 13 Dec 2026 (rules.ts): a project, a type and an area identify a listing; phase and bedrooms may be
  // empty. The unit replaced is the same unit within 6 m2, never a sibling the developer listed the same day.
  if (!unitKey(saved) || own.length >= 1000) throw new HttpError(409, "uncertain_identity");
  const messageAt = (await sourceDates([saved])).get(text(saved.message_id));
  if ((replaceTarget(own, saved, messageAt) ?? "") !== replaceId) throw new HttpError(409, "unit_match_changed");
  const matches = own.filter((unit) => text(unit.id) === replaceId);
  if (text(saved.developer) && norm(saved.developer) !== norm(project.developer)) throw new HttpError(409, "developer_mismatch");
  if (saved.message_id || expected || replaceId) await checkSourceOrder(saved, matches[0]);
  fillGaps(saved, own.find((unit) => unit.id === replaceId) ?? null, (projectRows ?? null) as Json | null, own);
  // Build rule (docs/BUILD-RULES.md §4): a unit goes on the site only with a delivery date (after filling the gap
  // from the project). Since 13 Dec 2026 a payment plan is no longer required and never borrowed: the unit carries
  // every plan its own message gave, or none, and the project page shows the project's plan.
  if (!text(saved.delivery_text)) throw new HttpError(400, "delivery_required");

  // Every plan of the message, checked against the price being approved. If the admin changed the price, the plans'
  // own prices are worked out again from their discounts. If the admin rewrote the two old fields by hand, they win.
  const storedPlans = Array.isArray(saved.payment_plans) ? (saved.payment_plans as Json[]) : [];
  let stored = checkPlans(storedPlans, saved.starting_price);
  if (stored.errors.length) stored = checkPlans(storedPlans.map((plan) => ({ ...plan, price: 0 })), saved.starting_price);
  const main = mainPlan(stored.plans);
  const fieldsUnchanged = main
    ? norm(main.down_payment_text) === norm(saved.down_payment_text) && norm(main.installments_text) === norm(text(saved.installments_text).split("|")[0])
    : !text(saved.down_payment_text) && !text(saved.installments_text);
  const unitPlans = stored.plans.length && fieldsUnchanged ? stored.plans : checkPlans(planFromFields(saved.down_payment_text, saved.installments_text), saved.starting_price).plans;

  // The fixed type the site shows; the developer's wording is kept beside it.
  const rawType = text(saved.unit_type_raw) || text(saved.unit_type);
  const savedLabel = unitLabel(saved.unit_type, project.developer, saved.area_sqm);
  const rawLabel = unitLabel(rawType, project.developer, saved.area_sqm);
  const shownType = savedLabel.type && text(saved.unit_type) !== rawType ? savedLabel.name
    : rawLabel.type ? rawLabel.name : (await typeAliases()).get(typeAliasKey(rawType, project.developer, { area_sqm: saved.area_sqm, project_id: project.id })) ?? text(saved.unit_type);

  const unitValues: Json = { area_sqm: Number(saved.area_sqm), starting_price: Number(saved.starting_price), availability_status: status, payment_plans: unitPlans, unit_type_raw: rawType || null };
  const PAYMENT_FIELDS = ["down_payment_text", "installments_text"];
  for (const field of UNIT_TEXT_FIELDS) {
    const value = field === "unit_type" ? shownType : field === "bedrooms_text" ? cleanBedrooms(saved[field]) : text(saved[field]);
    // An update never erases what the unit already has: an empty field keeps the old value. The payment fields are
    // the exception: they always follow this message, so a new price never sits beside an older message's plan.
    if (value || !replaceId || PAYMENT_FIELDS.includes(field)) unitValues[field] = value || null;
  }
  if (!replaceId || unitValues.location !== undefined) unitValues.location = unitValues.location || project.location || "Egypt";
  // Also protect older queued descriptions, manual edits and secondary plan terms.
  if (hasSalesContact(rawType) || UNIT_TEXT_FIELDS.some(field => hasSalesContact(unitValues[field]))
      || unitPlans.some(plan => hasSalesContact(plan.later))) throw new HttpError(409, "sales_contact_in_unit");
  // Photos the admin picked from the project's Supabase photos (cover first, same format as the media editor).
  const picked = [...new Set([body.image_url, ...(Array.isArray(body.gallery_urls) ? body.gallery_urls : [])].map(text).filter(Boolean))];
  if (picked.length > MAX_GALLERY) throw new HttpError(400, "gallery_too_long");
  if (picked.some((url) => url.length > 2000 || url.includes(",") || !/^https:\/\/[^\s]+$/i.test(url))) throw new HttpError(400, "invalid_image_url");
  if (picked.length) {
    unitValues.image_url = picked[0];
    unitValues.gallery_urls = picked.join(", ");
  }

  const label = `${unitValues.unit_type}${unitValues.area_sqm ? ` ${unitValues.area_sqm} م²` : ""} في ${project.name}`;
  let ops: Json[];
  let before: unknown = null;
  let action: "create" | "update" = "create";
  if (replaceId) {
    const { data: unit } = await db.from("units").select(UNIT_COLUMNS).eq("id", replaceId).eq("project_id", project.id).maybeSingle();
    if (!unit) throw new HttpError(404, "unit_not_found");
    if (unitToReplace([unit as Json], { ...saved, developer: project.developer }) !== replaceId || unit.last_updated_at !== matches[0]?.last_updated_at) {
      throw new HttpError(409, "unit_match_changed");
    }
    before = unit;
    action = "update";
    ops = [{ op: "update", id: replaceId, values: unitValues }];
  } else {
    ops = [{ op: "create", values: { ...unitValues, project_id: project.id, project_name: project.name, developer: project.developer } }];
  }
  if(localBrain) {
    if(!messageAt || !saved.updated_at || status!=="available")
      throw new HttpError(409,"review_source_required");
    const {data,error}=await db.rpc("wa_apply_reviewed_unit",{
      p_item:saved.id,p_stamp:saved.updated_at,p_actor:user.id,p_sent:new Date(messageAt).toISOString(),
      p_expected:matches[0]?.last_updated_at??null,p_ops:ops,
    });
    if(error||!data?.unit_id)throw new HttpError(409,"review_source_changed");
    return {ok:true,unit_id:data.unit_id,action,hidden_units:[]};
  }
  const { data: result, error } = await db.rpc("admin_apply_ops", { ops });
  if (error) throw new HttpError(409, `apply_failed:${error.message}`);
  const now = new Date().toISOString();
  await db.from("admin_change_requests").insert({
    entity: "unit", action, target_id: replaceId || null, project_id: project.id,
    summary: `واتساب${body.auto === true ? " تلقائي" : ""} (${text(saved.source_group) || "جروب"}): ${action === "update" ? "تحديث" : "وحدة جديدة"} ${label}`,
    ops, before, created_by: user.id, status: "approved", reviewed_by: user.id, reviewed_at: now, result,
  }).then(() => undefined, () => undefined);
  const unitId = replaceId || text(((result as Json)?.created_ids as unknown[] | undefined)?.[0]);
  fail((await db.from("wa_unit_inbox").update({ status: "approved", decided_by: user.id, decided_at: now, result_unit_id: unitId || null, updated_at: now }).eq("id", Number(saved.id))).error);
  const hidden = await hideStaleUnits(user, project as Json, own, { ...saved, ...unitValues, project_id: project.id, developer: project.developer }, unitId, messageAt ?? Date.now())
    .catch((error) => { console.error("hide_stale_units", error); return [] as string[]; });
  return { ok: true, unit_id: unitId, action, hidden_units: hidden };
}

/**
 * Old prices leave the site by themselves (13 Dec 2026, rules.ts staleUnits): a unit of the same project, phase, type,
 * bedrooms and finishing, not updated for 30 days, whose price per m2 the new message beats by 20% or more. It is not
 * deleted and not marked sold: it becomes «محتاجة تأكيد» (not_confirmed), off the site, one click to bring back.
 * Each one is logged in admin_change_requests like any other edit.
 */
async function hideStaleUnits(user: AdminUser, project: Json, siteUnits: Json[], incoming: Json, keepId: string, messageAt: number): Promise<string[]> {
  const candidates = siteUnits.filter((unit) => text(unit.id) !== keepId && text(unit.availability_status) === "available");
  const ids = staleUnits(candidates, incoming, new Date(messageAt));
  const hidden: string[] = [];
  for (const id of ids) {
    const before = candidates.find((unit) => text(unit.id) === id) ?? null;
    const ops = [{ op: "update", id, values: { availability_status: "not_confirmed" } }];
    const { data: result, error } = await db.rpc("admin_apply_ops", { ops });
    if (error) continue;
    hidden.push(id);
    const now = new Date().toISOString();
    await db.from("admin_change_requests").insert({
      entity: "unit", action: "update", target_id: id, project_id: text(project.id),
      summary: `واتساب تلقائي: سعر قديم اتشال من الموقع (${text(before?.unit_type)} ${Number(before?.area_sqm) || ""} م² في ${text(project.name)} بـ ${Number(before?.starting_price) || ""}) بعد سعر أحدث ${Number(incoming.starting_price)}`,
      ops, before, created_by: user.id, status: "approved", reviewed_by: user.id, reviewed_at: now, result,
    }).then(() => undefined, () => undefined);
  }
  return hidden;
}

/**
 * "وافق على الكل" in "جاهز للموافقة": approves the given units, but only the ones that are still ready
 * when the server checks again (nothing missing, nothing doubtful). Each one is approved exactly like
 * a single "وافق" (updates the matched site unit, or adds a new one). Answer: what was approved and what was skipped.
 */
async function approveReady(user: AdminUser, body: Json) {
  if(localBrain)throw new HttpError(403,"individual_owner_review_required");
  const wanted = new Set((Array.isArray(body.ids) ? body.ids : []).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0));
  if (!wanted.size) throw new HttpError(400, "id_required");
  const current = await list({ status: "pending", ids: [...wanted] });
  const allowed = new Set<string>((Array.isArray(body.allow) ? body.allow : []).map(text).filter((code) => code === "phase_raise"));
  const approved: number[] = [];
  const skipped: { id: number; reason: string }[] = [];
  for (const row of current.items) {
    const id = Number(row.id);
    if (!wanted.has(id)) continue;
    wanted.delete(id);
    // «وافق على الزيادة»: the raise card approves its units despite the phase_raise doubt (nothing else).
    const reasons = (current.doubts[String(id)] ?? []).filter((reason) => !allowed.has(reason));
    // A new project's units go on the site with the project («انشر»), not one by one.
    if (text(row.draft_id) && !text(row.project_id)) {
      skipped.push({ id, reason: "publish_draft" });
      continue;
    }
    if (reasons.length) {
      skipped.push({ id, reason: reasons.join(",") });
      continue;
    }
    try {
      await approve(user, { id, values: {}, replace_unit_id: text(row.match_unit_id), availability_status: "available" });
      approved.push(id);
    } catch (error) {
      skipped.push({ id, reason: error instanceof HttpError ? error.code : "approve_failed" });
    }
  }
  for (const id of wanted) skipped.push({ id, reason: "not_pending" });
  return { ok: true, approved: approved.length, approved_ids: approved, skipped };
}

/**
 * The admin confirmed (or picked) the project of an unmatched unit: every pending unit with the same
 * WhatsApp name is linked to it, and the name is remembered for the units that come later.
 */
async function linkProject(user: AdminUser, body: Json) {
  const item = await loadInbox(body.id);
  if (item.status !== "pending") throw new HttpError(409, "already_decided");
  const projectId = text(body.project_id);
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw new HttpError(400, "project_id_invalid");
  const { data: project } = await db.from("projects").select("id,name,developer,location").eq("id", projectId).maybeSingle();
  if (!project) throw new HttpError(404, "project_not_found");
  const key = aliasKey(item.project_name);
  const { data: pending, error } = await db.from("wa_unit_inbox").select("id,project_name,project_id").eq("status", "pending").limit(2000);
  fail(error);
  const sameName = NO_NAME_KEYS.has(key) ? [] : ((pending ?? []) as Json[]).filter((row) => !text(row.project_id) && aliasKey(row.project_name) === key);
  const ids = [...new Set([Number(item.id), ...sameName.map((row) => Number(row.id))])];
  const now = new Date().toISOString();
  fail((await db.from("wa_unit_inbox").update({ project_id: project.id, project_name: project.name, developer: project.developer, updated_at: now }).in("id", ids).eq("status", "pending")).error);
  const remembered = body.remember === false ? false : await rememberAlias(item.project_name, project.id, user.id);
  return { ok: true, linked: ids.length, remembered };
}

async function reject(user: AdminUser, body: Json) {
  const ids = (Array.isArray(body.ids) ? body.ids : [body.id]).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0).slice(0, 500);
  if (!ids.length) throw new HttpError(400, "id_required");
  const now = new Date().toISOString();
  const { data, error } = await db.from("wa_unit_inbox")
    .update({ status: "rejected", decided_by: user.id, decided_at: now, updated_at: now, note: text(body.note).slice(0, 500) || null })
    .in("id", ids).eq("status", "pending").select("id");
  fail(error);
  return { ok: true, rejected: data?.length ?? 0 };
}

// ---------- «بوابة المشاريع» (Dec 2026) ----------
// A WhatsApp name the site does not know is decided ONCE, as a name, not unit by unit:
//   link   -> every waiting unit and project update with that name goes to the site project, and the name is
//             remembered (wa_project_aliases) so later units link by themselves.
//   new    -> one new-project draft holds all the name's units (published later with «انشر»).
//   ignore -> the name's waiting units and updates close, and later ones close by themselves (wa_ignored_names).

/** A name with this many waiting units (or with a launch / offer waiting) is shown as urgent. */
const GATE_URGENT_UNITS = 20;
const GATE_COLUMNS = "id,created_at,project_name,developer,area_group,unit_type,bedrooms_text,area_sqm,starting_price,source_group,draft_id,suggested_project_id";

/** Names the admin chose to ignore (alias key). */
async function ignoredNames(): Promise<Set<string>> {
  const { data, error } = await db.from("wa_ignored_names").select("alias_key").limit(10000);
  fail(error);
  return new Set(((data ?? []) as Json[]).map((row) => text(row.alias_key)));
}

/** Every waiting unit with no site project (pages of 1000). */
async function unlinkedPending(): Promise<Json[]> {
  const rows: Json[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("wa_unit_inbox").select(GATE_COLUMNS).eq("status", "pending").is("project_id", null)
      .order("id").range(from, from + 999);
    fail(error);
    rows.push(...((data ?? []) as Json[]));
    if ((data ?? []).length < 1000) break;
  }
  return rows;
}

async function updateIds(table: string, ids: number[], values: Json, status: string) {
  for (let i = 0; i < ids.length; i += 200) {
    fail((await db.from(table).update(values).in("id", ids.slice(i, i + 200)).eq("status", status)).error);
  }
}

/** Waiting units / updates whose name was ignored close now (ChatGPT can also write rows directly). */
async function closeIgnored(ignored: Set<string>, units: Json[], updates: Json[]) {
  if (!ignored.size) return { units: 0, updates: 0 };
  const now = new Date().toISOString();
  const unitIds = units.filter((row) => ignored.has(aliasKey(row.project_name))).map((row) => Number(row.id));
  const updateIdsList = updates.filter((row) => ignored.has(aliasKey(row.project_name))).map((row) => Number(row.id));
  await updateIds("wa_unit_inbox", unitIds, { status: "rejected", note: "ignored_name", decided_at: now, updated_at: now }, "pending");
  await updateIds("wa_project_updates", updateIdsList, { status: "ignored", decided_at: now }, "pending");
  return { units: unitIds.length, updates: updateIdsList.length };
}

async function unlinkedUpdates(): Promise<Json[]> {
  const { data, error } = await db.from("wa_project_updates").select("id,project_name,developer,update_type,headline_ar,message_date")
    .eq("status", "pending").is("project_id", null).limit(5000);
  fail(error);
  return (data ?? []) as Json[];
}

const mostCommonText = (values: string[]) => {
  const counts = new Map<string, number>();
  for (const value of values.filter(Boolean)) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
};

/** «بوابة المشاريع»: one card per unknown WhatsApp name, urgent first, then the biggest. */
async function namesList() {
  const [units, updates, ignored, aliases, projects] = await Promise.all([unlinkedPending(), unlinkedUpdates(), ignoredNames(), allAliases(), allProjects()]);
  const closed = await closeIgnored(ignored, units, updates);
  // A name confirmed since the units arrived links now (same as the units list does).
  const now = new Date().toISOString();
  const byProject = new Map<string, number[]>();
  for (const row of units) {
    const projectId = aliases.get(aliasKey(row.project_name));
    if (projectId && projects.some((project) => project.id === projectId)) byProject.set(projectId, [...(byProject.get(projectId) ?? []), Number(row.id)]);
  }
  for (const [projectId, ids] of byProject) {
    const project = projects.find((item) => item.id === projectId)!;
    await updateIds("wa_unit_inbox", ids, { project_id: project.id, project_name: project.name, developer: project.developer, updated_at: now }, "pending");
  }
  const autoLinked = new Set([...byProject.values()].flat());

  const groups = new Map<string, { units: Json[]; updates: Json[] }>();
  let noName = 0;
  for (const row of units) {
    const key = aliasKey(row.project_name);
    if (ignored.has(key) || autoLinked.has(Number(row.id))) continue;
    if (NO_NAME_KEYS.has(key) || key.length < 3) { noName++; continue; }
    const group = groups.get(key) ?? { units: [], updates: [] };
    group.units.push(row);
    groups.set(key, group);
  }
  for (const row of updates) {
    const key = aliasKey(row.project_name);
    if (ignored.has(key) || NO_NAME_KEYS.has(key) || key.length < 3) continue;
    const group = groups.get(key) ?? { units: [], updates: [] };
    group.updates.push(row);
    groups.set(key, group);
  }
  const draftIds = [...new Set(units.map((row) => text(row.draft_id)).filter(Boolean))];
  const drafts = new Map<string, Json>();
  if (draftIds.length) {
    const { data, error } = await db.from("wa_project_drafts").select("id,name,status").in("id", draftIds);
    fail(error);
    for (const draft of (data ?? []) as Json[]) drafts.set(text(draft.id), draft);
  }
  const names = [...groups.entries()].map(([key, group]) => {
    const all = [...group.units, ...group.updates];
    const spellings = [...new Set(all.map((row) => text(row.project_name)).filter(Boolean))];
    const name = mostCommonText(all.map((row) => text(row.project_name)));
    const developer = mostCommonText(all.map((row) => text(row.developer)).filter((dev) => !isUnknownDeveloper(dev)));
    const areaGroup = mostCommonText(group.units.map((row) => text(row.area_group)));
    const prices = group.units.map((row) => Number(row.starting_price)).filter((price) => price > 0);
    const types = new Map<string, number>();
    for (const row of group.units) {
      const label = [text(row.unit_type), text(row.bedrooms_text)].filter(Boolean).join(" · ") || "؟";
      types.set(label, (types.get(label) ?? 0) + 1);
    }
    const suggestion = suggestProject(projects, name, developer, areaGroup);
    const aiId = mostCommonText(group.units.map((row) => text(row.suggested_project_id)));
    const ai = !suggestion && aiId ? projects.find((project) => project.id === aiId) : null;
    const draftId = mostCommonText(group.units.map((row) => text(row.draft_id)));
    const draft = draftId ? drafts.get(draftId) : null;
    const updateTypes = [...new Set(group.updates.map((row) => text(row.update_type)))];
    const hot = updateTypes.filter((type) => type === "launch" || type === "offer");
    const dates = all.map((row) => text(row.created_at || row.message_date)).filter(Boolean).sort();
    return {
      key, name, spellings, developer, area_group: areaGroup,
      units: group.units.length, updates: group.updates.length, update_types: updateTypes,
      headlines: group.updates.map((row) => text(row.headline_ar)).filter(Boolean).slice(0, 3),
      types: [...types.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, count]) => ({ label, count })),
      price_min: prices.length ? Math.min(...prices) : null, price_max: prices.length ? Math.max(...prices) : null,
      groups: [...new Set(group.units.map((row) => text(row.source_group)).filter(Boolean))].slice(0, 3),
      first_at: dates[0] ?? null, last_at: dates[dates.length - 1] ?? null,
      suggestion: suggestion ?? (ai ? { project_id: ai.id, name: ai.name, kind: "ai" as SuggestKind } : null),
      draft: draft ? { id: text(draft.id), name: text(draft.name), status: text(draft.status) } : null,
      urgent: hot.length > 0 || group.units.length >= GATE_URGENT_UNITS,
      urgent_reasons: [...hot, ...(group.units.length >= GATE_URGENT_UNITS ? ["many_units"] : [])],
    };
  });
  names.sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.units - a.units || b.updates - a.updates || a.name.localeCompare(b.name));
  return {
    names, no_name: noName, auto_linked: autoLinked.size, closed_ignored: closed,
    totals: { names: names.length, units: names.reduce((sum, row) => sum + row.units, 0), updates: names.reduce((sum, row) => sum + row.updates, 0), urgent: names.filter((row) => row.urgent).length },
  };
}

/** The admin's decision on one name (see «بوابة المشاريع» above). */
async function nameDecide(user: AdminUser, body: Json) {
  const key = text(body.key);
  const decision = text(body.decision);
  if (!key || NO_NAME_KEYS.has(key) || key.length < 3) throw new HttpError(400, "key_invalid");
  if (!["link", "new", "ignore"].includes(decision)) throw new HttpError(400, "decision_invalid");
  const now = new Date().toISOString();
  const units = (await unlinkedPending()).filter((row) => aliasKey(row.project_name) === key);
  const updates = (await unlinkedUpdates()).filter((row) => aliasKey(row.project_name) === key);
  const unitIds = units.map((row) => Number(row.id));
  const updateIdList = updates.map((row) => Number(row.id));
  const spellings = [...new Set([...units, ...updates].map((row) => text(row.project_name)).filter(Boolean))];
  if (!spellings.length) throw new HttpError(404, "name_not_waiting");

  if (decision === "ignore") {
    fail((await db.from("wa_ignored_names").upsert({ alias_key: key, alias: spellings[0].slice(0, 300), created_by: user.id })).error);
    await updateIds("wa_unit_inbox", unitIds, { status: "rejected", note: "ignored_name", decided_by: user.id, decided_at: now, updated_at: now }, "pending");
    await updateIds("wa_project_updates", updateIdList, { status: "ignored", decided_by: user.id, decided_at: now }, "pending");
    return { ok: true, decision, units: unitIds.length, updates: updateIdList.length };
  }

  if (decision === "link") {
    const projectId = text(body.project_id);
    if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw new HttpError(400, "project_id_invalid");
    const { data: project } = await db.from("projects").select("id,name,developer").eq("id", projectId).maybeSingle();
    if (!project) throw new HttpError(404, "project_not_found");
    await updateIds("wa_unit_inbox", unitIds, { project_id: project.id, project_name: project.name, developer: project.developer, updated_at: now }, "pending");
    await updateIds("wa_project_updates", updateIdList, { project_id: project.id }, "pending");
    let remembered = 0;
    for (const spelling of spellings) if (await rememberAlias(spelling, text(project.id), user.id).catch(() => false)) remembered++;
    await supersedeOld();
    return { ok: true, decision, project_id: project.id, units: unitIds.length, updates: updateIdList.length, remembered };
  }

  // new: one draft for the name (an open draft of these units is kept), confirmed name and developer.
  const name = text(body.name).slice(0, 200) || mostCommonText(spellings);
  const developer = text(body.developer).slice(0, 200) || mostCommonText(units.map((row) => text(row.developer)).filter((dev) => !isUnknownDeveloper(dev)));
  const areaGroup = AREA_GROUPS.includes(text(body.area_group)) ? text(body.area_group) : mostCommonText(units.map((row) => text(row.area_group)));
  const keys = [...new Set([...spellings, name].map(projectKey).filter(Boolean))];
  let draftId = mostCommonText(units.map((row) => text(row.draft_id))) || (await draftForName(name, developer)) || "";
  const confirmed = ["name", ...(developer ? ["developer"] : []), ...(areaGroup ? ["area_group"] : [])];
  if (draftId) {
    const draft = await loadDraft(draftId);
    const merged = { ...draft, name, developer: developer || draft.developer, area_group: areaGroup || draft.area_group, confirmed: [...new Set([...(((draft.confirmed as string[]) ?? []).map(text)), ...confirmed])] };
    const state = draftState(merged);
    fail((await db.from("wa_project_drafts").update({
      name, developer: merged.developer, area_group: merged.area_group || null, confirmed: merged.confirmed, doubts: state.doubts, status: state.status,
      wa_keys: [...new Set([...(((draft.wa_keys as string[]) ?? [])), ...keys])], decided_by: user.id, updated_at: now,
    }).eq("id", draftId)).error);
  } else {
    const fresh: Json = { name, developer: developer || null, area_group: areaGroup || null, wa_keys: keys, confirmed, doubts: [] };
    const state = draftState(fresh);
    const { data, error } = await db.from("wa_project_drafts").insert({ ...fresh, doubts: state.doubts, status: state.status, decided_by: user.id }).select("id").single();
    fail(error);
    draftId = text(data.id);
  }
  await updateIds("wa_unit_inbox", unitIds, { draft_id: draftId, updated_at: now }, "pending");
  return { ok: true, decision, draft_id: draftId, units: unitIds.length, updates: updateIdList.length };
}

async function groups() {
  const { data, error } = await db.from("wa_groups").select("group_id,name,track,developer,first_seen_at,last_seen_at,messages").order("last_seen_at", { ascending: false });
  fail(error);
  return { groups: data ?? [] };
}

/** The admin sets (or clears) a group's usual developer in "الجروبات". */
async function groupDeveloper(body: Json) {
  const groupId = text(body.group_id);
  if (!groupId) throw new HttpError(400, "group_id_required");
  const { data, error } = await db.from("wa_groups").update({ developer: text(body.developer).slice(0, 200) || null }).eq("group_id", groupId).select("group_id");
  fail(error);
  if (!data?.length) throw new HttpError(404, "group_not_found");
  return groups();
}

async function groupToggle(body: Json) {
  const groupId = text(body.group_id);
  if (!groupId) throw new HttpError(400, "group_id_required");
  const { data, error } = await db.from("wa_groups").update({ track: Boolean(body.track) }).eq("group_id", groupId).select("group_id,track");
  fail(error);
  if (!data?.length) throw new HttpError(404, "group_not_found");
  return groups();
}

// ---------- new projects (drafts) ----------
//
// Units whose project is not on the site: Claude groups the WhatsApp spellings of one project, researches
// it on the web (each fact from 2 different sites) and keeps it as a draft in wa_project_drafts. Nothing
// is on the site until the admin presses «انشر» (publish_draft).

const ACTIVE_DRAFT = ["researching", "ready", "needs_review"];
const MODEL = "claude-sonnet-5-5";
const GROUP_BUCKETS_PER_RUN = 6;
const RESEARCH_PER_RUN = 2;
/** Web checks of unsure groupings per run (new names first, then older drafts still marked unsure). */
const GROUP_CHECKS_PER_RUN = 3;
/** Web checks of unit doubts (developer, project name, a site project's missing facts) per run. */
const UNIT_CHECKS_PER_RUN = 4;

/** Developer key, "" for "Unknown" / "Needs developer name". */
const knownDevKey = (developer: unknown) => (isUnknownDeveloper(developer) ? "" : developerKey(developer));

/** The open draft this WhatsApp name belongs to (same spelling key, same or unknown developer). */
async function draftForName(name: string, developer: string): Promise<string | null> {
  const key = projectKey(name);
  if (!key) return null;
  const { data, error } = await db.from("wa_project_drafts").select("id,developer").in("status", ACTIVE_DRAFT).contains("wa_keys", [key]).limit(5);
  fail(error);
  const dev = knownDevKey(developer);
  const rows = (data ?? []) as Json[];
  const same = rows.find((row) => !dev || !knownDevKey(row.developer) || knownDevKey(row.developer) === dev);
  return same ? text(same.id) : null;
}

async function claudeKey(): Promise<string> {
  const env = Deno.env.get("ANTHROPIC_API_KEY");
  if (env) return env;
  const { data } = await db.from("media_admin_settings").select("value").eq("key", "anthropic_api_key").maybeSingle();
  const key = text(data?.value);
  if (!key) throw new Error("ANTHROPIC_API_KEY_missing");
  return key;
}

// ---------- Claude spend guard (13 Dec 2026) ----------
// In November the WhatsApp work spent the month's credit in six days and nothing here knew. Now every Claude call of
// the WhatsApp work is written to public.ai_usage (source "wa_..."), and the reader and the research both stop for the
// day once the daily cap (setting wa_reader_daily_cap, US dollars) is spent. Prices per million tokens, as in wa-direct.
const CLAUDE_PRICES: Record<string, [number, number]> = { "claude-opus-5-5": [4, 20], "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5] };
const WEB_SEARCH_USD = 0.01;

async function logClaudeUsage(source: string, model: string, usage: unknown) {
  try {
    const u = (usage ?? {}) as Json;
    const [inPrice, outPrice] = CLAUDE_PRICES[model] ?? [4, 20];
    const input = Number(u.input_tokens) || 0, output = Number(u.output_tokens) || 0;
    const cacheRead = Number(u.cache_read_input_tokens) || 0, cacheWrite = Number(u.cache_creation_input_tokens) || 0;
    const searches = Number(((u.server_tool_use ?? {}) as Json).web_search_requests) || 0;
    const cost = (input * inPrice + cacheRead * inPrice * 0.1 + cacheWrite * inPrice * 1.25 + output * outPrice) / 1_000_000 + searches * WEB_SEARCH_USD;
    await db.from("ai_usage").insert({ source, model, input_tokens: input, output_tokens: output, cache_read_tokens: cacheRead, cache_write_tokens: cacheWrite, web_searches: searches, cost_usd: Math.round(cost * 100000) / 100000 });
  } catch (error) {
    console.error("usage log failed", error);
  }
}

/** What the WhatsApp work (reader + research) spent on Claude since midnight, Cairo time. */
async function waSpentToday(): Promise<number> {
  const cairo = new Date(Date.now() + 2 * 3600_000);
  const day = new Date(Date.UTC(cairo.getUTCFullYear(), cairo.getUTCMonth(), cairo.getUTCDate()) - 2 * 3600_000).toISOString();
  const { data, error } = await db.from("ai_usage").select("cost_usd").like("source", "wa_%").gte("created_at", day).limit(20000);
  fail(error);
  return ((data ?? []) as Json[]).reduce((sum, row) => sum + (Number(row.cost_usd) || 0), 0);
}

/** One Claude call. With search: the web_search tool (paused turns are continued); answer = text + searched URLs. */
async function askClaude(prompt: string, options: { schema?: Json; search?: number; maxTokens?: number }): Promise<{ text: string; searched: Set<string> }> {
  const key = await claudeKey();
  const body: Json = {
    model: MODEL,
    max_tokens: options.maxTokens ?? 8000,
    messages: [{ role: "user", content: prompt }],
  };
  if (options.schema) body.output_config = { format: { type: "json_schema", schema: options.schema } };
  // No user_location: the search tool does not accept EG (Egypt is in the prompt instead).
  if (options.search) body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: options.search }];
  const content: Json[] = [];
  for (let turn = 0; turn < 4; turn++) {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify(turn ? { ...body, messages: [...(body.messages as Json[]), { role: "assistant", content }] } : body),
      signal: AbortSignal.timeout(150_000),
    });
    const data = (await response.json().catch(() => ({}))) as Json;
    if (!response.ok) throw new Error(`claude_${response.status}:${text((data.error as Json | undefined)?.message).slice(0, 200)}`);
    await logClaudeUsage("wa_research", MODEL, data.usage);
    content.push(...((data.content as Json[]) ?? []));
    if (data.stop_reason !== "pause_turn") break;
  }
  const textOut = content.filter((block) => block.type === "text").map((block) => text(block.text)).join("\n");
  return { text: textOut, searched: searchedUrls(content) };
}

/**
 * Claude was unsure the names are one project: each name is searched on the web. The answer is used only
 * when 2 different sites show every project (verifyGrouping); otherwise null and the admin decides.
 */
async function checkGroupingOnWeb(developer: string, waNames: string[]) {
  try {
    const reply = await askClaude(groupingCheckPrompt(developer, waNames), { search: 5, maxTokens: 6000 });
    return verifyGrouping(firstJson(reply.text), reply.searched, waNames);
  } catch (error) {
    console.error("wa grouping check failed", developer, error);
    return null;
  }
}

/** Pending units without a site project and without a draft, that have a project name. */
async function loosePending(): Promise<Json[]> {
  const { data, error } = await db.from("wa_unit_inbox").select(INBOX_COLUMNS).eq("status", "pending").is("project_id", null).is("draft_id", null).limit(3000);
  fail(error);
  return ((data ?? []) as Json[]).filter((row) => hasProjectName(row.project_name));
}

/**
 * Step 1: per developer, Claude groups the WhatsApp spellings into projects. A group that is a site
 * project becomes a suggestion (the admin confirms it); a group that is a draft joins it; the rest
 * becomes a new draft waiting for research.
 */
async function groupNewNames(): Promise<{ buckets: number; drafts_created: number; linked: number; web_checks: number }> {
  const rows = await loosePending();
  // Units saved before the group's developer was known ("Unknown"): the group's developer, else none.
  const developers = await allDevelopers();
  const groupDev = await groupDevelopers(developers);
  for (const row of rows) {
    if (!isUnknownDeveloper(row.developer)) continue;
    const resolved = groupDev.get(text(row.source_group_id)) ?? "";
    if (resolved || text(row.developer)) {
      fail((await db.from("wa_unit_inbox").update({ developer: resolved || null }).eq("id", Number(row.id)).eq("status", "pending")).error);
      row.developer = resolved || null;
    }
  }
  // Units that a draft already covers (another spelling arrived after the draft was made).
  const { data: open, error: openError } = await db.from("wa_project_drafts").select("id,developer,wa_keys").in("status", ACTIVE_DRAFT).limit(1000);
  fail(openError);
  const draftByKey = (name: unknown, developer: unknown) => {
    const key = projectKey(name);
    const dev = knownDevKey(developer);
    const hit = ((open ?? []) as Json[]).find((draft) => ((draft.wa_keys as string[]) ?? []).includes(key) && (!dev || !knownDevKey(draft.developer) || knownDevKey(draft.developer) === dev));
    return hit ? text(hit.id) : "";
  };
  let linked = 0;
  for (const row of rows) {
    const draftId = draftByKey(row.project_name, row.developer);
    if (draftId) {
      fail((await db.from("wa_unit_inbox").update({ draft_id: draftId }).eq("id", Number(row.id)).eq("status", "pending")).error);
      row.draft_id = draftId;
      linked++;
    }
  }
  const byDeveloper = new Map<string, Json[]>();
  for (const row of rows) {
    if (row.draft_id || row.suggested_project_id) continue;
    // No known developer: one bucket per WhatsApp group (never one big "unknown" bucket).
    const dev = knownDevKey(row.developer) || `group:${text(row.source_group_id)}`;
    byDeveloper.set(dev, [...(byDeveloper.get(dev) ?? []), row]);
  }
  const projects = await allProjects();
  let created = 0;
  let buckets = 0;
  let checks = 0;
  for (const list of [...byDeveloper.values()].sort((a, b) => b.length - a.length).slice(0, GROUP_BUCKETS_PER_RUN)) {
    buckets++;
    const developer = text(list.find((row) => knownDevKey(row.developer))?.developer);
    const dev = knownDevKey(developer);
    const names = new Map<string, NameCount>();
    for (const row of list) {
      const name = text(row.project_name);
      const current = names.get(name) ?? { name, count: 0, location: text(row.location).slice(0, 80) };
      current.count++;
      names.set(name, current);
    }
    const site = dev ? projects.filter((project) => text(project.slug) && developerKey(project.developer) === dev).map((project) => ({ id: project.id, name: project.name })) : [];
    const { data: draftRows } = await db.from("wa_project_drafts").select("id,name,developer").in("status", ACTIVE_DRAFT).limit(500);
    const drafts = ((draftRows ?? []) as Json[]).filter((draft) => !dev || developerKey(draft.developer) === dev).map((draft) => ({ id: text(draft.id), name: text(draft.name) }));
    let answer: Json;
    try {
      const reply = await askClaude(groupingPrompt(developer, [...names.values()], site, drafts), { schema: GROUPING_SCHEMA, maxTokens: 6000 });
      answer = JSON.parse(reply.text || "{}") as Json;
    } catch (error) {
      console.error("wa grouping failed", developer, error);
      continue;
    }
    // Unsure groups of 2+ names: the web decides (one project or several); undecided ones stay unsure.
    const groups: Json[] = [];
    for (const group of (Array.isArray(answer.projects) ? answer.projects : []) as Json[]) {
      const waNames = (Array.isArray(group.wa_names) ? group.wa_names : []).map(text).filter((name) => names.has(name));
      if (group.sure === false && waNames.length >= 2 && checks < GROUP_CHECKS_PER_RUN) {
        checks++;
        const settled = await checkGroupingOnWeb(developer, waNames);
        if (settled) {
          for (const part of settled) groups.push({ name: part.name, wa_names: part.wa_names, site_project_id: "", draft_id: "", sure: true, web_checked: true });
          continue;
        }
        group.web_checked = true;
      }
      groups.push(group);
    }
    for (const group of groups) {
      const waNames = (Array.isArray(group.wa_names) ? group.wa_names : []).map(text).filter((name) => names.has(name));
      if (!waNames.length) continue;
      const ids = list.filter((row) => waNames.includes(text(row.project_name))).map((row) => Number(row.id));
      const keys = [...new Set([...waNames, text(group.name)].map(projectKey).filter(Boolean))];
      const siteId = text(group.site_project_id);
      if (siteId && site.some((project) => project.id === siteId)) {
        fail((await db.from("wa_unit_inbox").update({ suggested_project_id: siteId }).in("id", ids).eq("status", "pending")).error);
        continue;
      }
      let draftId = text(group.draft_id);
      if (draftId && drafts.some((draft) => draft.id === draftId)) {
        const { data: draft } = await db.from("wa_project_drafts").select("wa_keys").eq("id", draftId).maybeSingle();
        const merged = [...new Set([...(((draft?.wa_keys as string[]) ?? [])), ...keys])];
        fail((await db.from("wa_project_drafts").update({ wa_keys: merged, updated_at: new Date().toISOString() }).eq("id", draftId)).error);
      } else {
        const { data: draft, error } = await db.from("wa_project_drafts").insert({
          name: text(group.name).slice(0, 200) || waNames[0], developer: developer || null, wa_keys: keys, status: "researching",
          doubts: group.sure === false ? ["grouping_unsure"] : [],
          grouping_checked_at: group.web_checked ? new Date().toISOString() : null,
        }).select("id").single();
        fail(error);
        draftId = text(draft.id);
        created++;
      }
      fail((await db.from("wa_unit_inbox").update({ draft_id: draftId }).in("id", ids).eq("status", "pending")).error);
    }
  }
  return { buckets, drafts_created: created, linked, web_checks: checks };
}

/**
 * Drafts still marked «grouping_unsure» that the web never checked (made before this check, or over the
 * run's limit): each is checked once. One project -> the doubt goes. Several -> the draft keeps the first
 * project, each other one becomes its own draft with its units, and the kept draft is researched again.
 */
async function recheckUnsureDrafts(limit: number) {
  if (limit <= 0) return 0;
  const { data, error } = await db.from("wa_project_drafts").select(DRAFT_COLUMNS).in("status", ACTIVE_DRAFT)
    .contains("doubts", ["grouping_unsure"]).is("grouping_checked_at", null).order("created_at", { ascending: true }).limit(limit);
  fail(error);
  let done = 0;
  for (const draft of (data ?? []) as Json[]) {
    const id = text(draft.id);
    const now = new Date().toISOString();
    const { data: units } = await db.from("wa_unit_inbox").select("id,project_name").eq("draft_id", id).eq("status", "pending").limit(500);
    const list = (units ?? []) as Json[];
    const waNames = [...new Set(list.map((row) => text(row.project_name)).filter(Boolean))];
    done++;
    const settled = waNames.length >= 2 ? await checkGroupingOnWeb(text(draft.developer), waNames) : null;
    if (!settled) {
      fail((await db.from("wa_project_drafts").update({ grouping_checked_at: now }).eq("id", id)).error);
      continue;
    }
    const nameKey = projectKey(draft.name);
    const keep = settled.find((part) => part.wa_names.some((name) => projectKey(name) === nameKey)) ?? settled[0];
    const doubts = ((draft.doubts as string[]) ?? []).filter((doubt) => doubt !== "grouping_unsure");
    const split = settled.length > 1;
    const keepKeys = [...new Set([...keep.wa_names, keep.name].map(projectKey).filter(Boolean))];
    // Already researched and not split: its status is worked out again without the grouping doubt.
    const after = !split && text(draft.status) !== "researching" ? draftState({ ...draft, doubts }, { groupingSure: true }) : null;
    fail((await db.from("wa_project_drafts").update({
      grouping_checked_at: now, doubts: after ? after.doubts : doubts, updated_at: now,
      ...(after ? { status: after.status } : {}),
      ...(split ? { wa_keys: keepKeys, status: "researching" } : {}),
    }).eq("id", id)).error);
    for (const part of settled) {
      if (part === keep) continue;
      const { data: created, error: createError } = await db.from("wa_project_drafts").insert({
        name: part.name, developer: draft.developer || null, status: "researching", grouping_checked_at: now,
        wa_keys: [...new Set([...part.wa_names, part.name].map(projectKey).filter(Boolean))],
      }).select("id").single();
      fail(createError);
      const ids = list.filter((row) => part.wa_names.includes(text(row.project_name))).map((row) => Number(row.id));
      if (ids.length) fail((await db.from("wa_unit_inbox").update({ draft_id: text(created.id) }).in("id", ids).eq("status", "pending")).error);
    }
  }
  return done;
}

/** Saves what the web said without 2 sites on the units (web_candidates), next to what they already have. */
async function keepCandidates(rows: Json[], add: Json) {
  for (const row of rows) {
    const current = (row.web_candidates ?? {}) as Json;
    const next = { ...current, ...add, fields: { ...((current.fields ?? {}) as Json), ...((add.fields ?? {}) as Json) } };
    if (!Object.keys(next.fields).length) delete (next as Json).fields;
    fail((await db.from("wa_unit_inbox").update({ web_candidates: next }).eq("id", Number(row.id)).eq("status", "pending")).error);
    row.web_candidates = next;
  }
}

/**
 * Unit doubts about the project or the developer, settled on the web (2 sites) before the admin sees them.
 * Each unit is checked once (web_checked_at); what the web cannot settle stays a doubt for the admin.
 * 1. developer unknown, or one project under several developers -> who develops the project
 * 2. no project name -> which of the developer's projects (the group's developer, without «Tai Tycoons»)
 * 3. a site project's unit still missing down payment / installments / delivery / finishing -> the project's facts
 */
async function resolveUnitDoubts(limit: number): Promise<{ checks: number; developers: number; projects: number; filled: number }> {
  const result = { checks: 0, developers: 0, projects: 0, filled: 0 };
  if (limit <= 0) return result;
  const { data, error } = await db.from("wa_unit_inbox").select(`${INBOX_COLUMNS},web_checked_at`).eq("status", "pending").is("web_checked_at", null).limit(3000);
  fail(error);
  const rows = (data ?? []) as Json[];
  if (!rows.length) return result;
  const developers = await allDevelopers();
  const groupDev = await groupDevelopers(developers);
  const projects = await allProjects();
  const now = new Date().toISOString();
  const markChecked = async (ids: number[]) => {
    if (ids.length) fail((await db.from("wa_unit_inbox").update({ web_checked_at: now }).in("id", ids)).error);
  };
  const loose = rows.filter((row) => !text(row.project_id) && !text(row.draft_id));
  const devHint = (row: Json) => {
    const own = isUnknownDeveloper(row.developer) ? "" : cleanDeveloperName(row.developer);
    return own || groupDev.get(text(row.source_group_id)) || cleanDeveloperName(groupNameDeveloper(row.source_group));
  };

  // 1. who develops the project (one search per project name)
  const devsByKey = developersByProject(loose);
  const needDev = new Map<string, Json[]>();
  for (const row of loose) {
    if (!hasProjectName(row.project_name)) continue;
    const key = projectKey(row.project_name);
    if (isUnknownDeveloper(row.developer) || (devsByKey.get(key)?.size ?? 0) > 1) needDev.set(key, [...(needDev.get(key) ?? []), row]);
  }
  for (const list of needDev.values()) {
    if (result.checks >= limit) break;
    result.checks++;
    const hints = [...new Set(list.map(devHint).concat(list.map((row) => text(row.location))).filter(Boolean))].slice(0, 4);
    try {
      const reply = await askClaude(developerCheckPrompt(text(list[0].project_name), hints), { search: 4, maxTokens: 4000 });
      const found = checkedValue(firstJson(reply.text), "developer", reply.searched);
      if (found) {
        const name = cleanDeveloperName(found.value);
        const known = canonicalDeveloper(name, developers) || [...groupDev.values()].find((dev) => developerKey(dev) === developerKey(name)) || name;
        fail((await db.from("wa_unit_inbox").update({ developer: known }).in("id", list.map((row) => Number(row.id))).eq("status", "pending")).error);
        result.developers += list.length;
      } else {
        // One site only: shown next to the unit as a suggestion the admin accepts with one click.
        const maybe = candidateValue(firstJson(reply.text), "developer", reply.searched);
        if (maybe) await keepCandidates(list, { developer: { ...maybe, value: cleanDeveloperName(maybe.value) } });
      }
    } catch (error) {
      console.error("wa developer check failed", list[0].project_name, error);
    }
    await markChecked(list.map((row) => Number(row.id)));
  }

  // 2. which project (one search per WhatsApp message)
  const needName = new Map<string, Json[]>();
  for (const row of loose) {
    if (hasProjectName(row.project_name)) continue;
    const key = text(row.message_id) || `id:${text(row.id)}`;
    needName.set(key, [...(needName.get(key) ?? []), row]);
  }
  for (const list of needName.values()) {
    if (result.checks >= limit) break;
    const developer = devHint(list[0]);
    if (!developer) {
      await markChecked(list.map((row) => Number(row.id))); // nothing to search with: the admin decides
      continue;
    }
    result.checks++;
    let body = "";
    if (text(list[0].message_id)) {
      const { data: log } = await db.from("wa_message_log").select("body").eq("message_id", text(list[0].message_id)).maybeSingle();
      body = text(log?.body);
    }
    try {
      const reply = await askClaude(projectCheckPrompt(developer, list.slice(0, 8).map(unitSummary), body), { search: 5, maxTokens: 5000 });
      const found = checkedValue(firstJson(reply.text), "project", reply.searched);
      if (found) {
        const site = matchProject(projects, found.value, developer);
        const values: Json = { project_name: site?.name ?? found.value };
        if (site) values.project_id = site.id;
        if (isUnknownDeveloper(list[0].developer)) values.developer = canonicalDeveloper(developer, developers) || developer;
        fail((await db.from("wa_unit_inbox").update(values).in("id", list.map((row) => Number(row.id))).eq("status", "pending")).error);
        result.projects += list.length;
      } else {
        const maybe = candidateValue(firstJson(reply.text), "project", reply.searched);
        if (maybe) {
          const site = matchProject(projects, maybe.value, developer);
          await keepCandidates(list, { project: { ...maybe, value: site?.name ?? maybe.value, project_id: site?.id ?? null } });
        }
      }
    } catch (error) {
      console.error("wa project check failed", developer, error);
    }
    await markChecked(list.map((row) => Number(row.id)));
  }

  // 3. a site project's missing facts (one search per project)
  const linked = rows.filter((row) => text(row.project_id) && FILL_FIELDS.some((field) => !text(row[field])));
  if (linked.length && result.checks < limit) {
    const ids = [...new Set(linked.map((row) => text(row.project_id)))];
    const { data: projectRows, error: projectError } = await db.from("projects").select("id,name,developer,down_payment_text,installments_text,delivery_text,finishing").in("id", ids);
    fail(projectError);
    for (const project of (projectRows ?? []) as Json[]) {
      const list = linked.filter((row) => text(row.project_id) === text(project.id));
      // What the project already has fills the units on the admin page (fillGaps): search only the rest.
      const missing = FILL_FIELDS.filter((field) => !text(project[field]) && list.some((row) => !text(row[field])));
      if (!missing.length) {
        await markChecked(list.map((row) => Number(row.id)));
        continue;
      }
      if (result.checks >= limit) break;
      result.checks++;
      try {
        const reply = await askClaude(researchPrompt(text(project.name), text(project.developer), [text(project.name)], []), { search: 5, maxTokens: 6000 });
        const checked = verifyFacts(firstJson(reply.text), reply.searched);
        const options: Record<string, unknown> = {};
        for (const field of missing) if (!checked.facts[field] && checked.candidates[field]?.length) options[field] = checked.candidates[field];
        if (Object.keys(options).length) await keepCandidates(list.filter((row) => missing.some((field) => !text(row[field]) && options[field])), { fields: options });
        for (const row of list) {
          const values: Json = {};
          const web: Record<string, string[]> = { ...((row.web_filled ?? {}) as Record<string, string[]>) };
          for (const field of missing) {
            const fact = checked.facts[field];
            if (!fact || text(row[field])) continue;
            values[field] = fact.value;
            web[field] = fact.sources;
          }
          if (Object.keys(values).length) {
            fail((await db.from("wa_unit_inbox").update({ ...values, web_filled: web }).eq("id", Number(row.id)).eq("status", "pending")).error);
            result.filled++;
          }
        }
      } catch (error) {
        console.error("wa project facts check failed", project.name, error);
      }
      await markChecked(list.map((row) => Number(row.id)));
    }
  }
  return result;
}

/**
 * Only these doubts stop a new project: its name, developer and main area, or whether it is a project at
 * all. Payment, delivery, finishing, sub-area and description doubts are shown but do not stop it: every
 * WhatsApp unit carries its own payment and delivery, and the project texts can be edited later.
 */
function blocksDraft(code: string) {
  return ["not_found", "grouping_unsure", "developer_mismatch"].includes(code) || /_(name|developer|area_group)$/.test(code);
}

/** Recomputes a draft's doubts and status from its values, sources and the admin's confirmations. */
function draftState(draft: Json, extra: { weak?: DraftField[]; conflicts?: DraftField[]; found?: boolean; groupingSure?: boolean } = {}) {
  const values: Partial<Record<DraftField, string>> = {};
  for (const field of DRAFT_FIELDS) values[field] = text(draft[field]);
  const sources = (draft.sources ?? {}) as Record<string, unknown>;
  const previous = new Set(((draft.doubts as string[]) ?? []).map(text));
  const doubts = draftDoubts({
    values,
    verified: DRAFT_FIELDS.filter((field) => Array.isArray(sources[field]) && (sources[field] as unknown[]).length >= 2),
    confirmed: ((draft.confirmed as string[]) ?? []) as DraftField[],
    weak: extra.weak ?? DRAFT_FIELDS.filter((field) => previous.has(`weak_${field}`)),
    conflicts: extra.conflicts ?? DRAFT_FIELDS.filter((field) => previous.has(`conflict_${field}`)),
    found: extra.found ?? !previous.has("not_found"),
    groupingSure: extra.groupingSure ?? !previous.has("grouping_unsure"),
    waDeveloper: text(draft.wa_developer),
  });
  // Found under another developer by the research: stays until the admin confirms the developer.
  const webDeveloper = Array.isArray(sources.developer) && (sources.developer as unknown[]).length >= 2;
  if (previous.has("developer_mismatch") && !doubts.includes("developer_mismatch") && !((draft.confirmed as string[]) ?? []).includes("developer") && !webDeveloper && !text(draft.wa_developer)) doubts.push("developer_mismatch");
  return { doubts, status: doubts.some(blocksDraft) ? "needs_review" : "ready" };
}

/** Cron: drafts researched before the blocking rule above, whose only doubts no longer stop them, become ready. */
async function promoteDrafts() {
  const { data, error } = await db.from("wa_project_drafts").select("id,doubts").eq("status", "needs_review").limit(2000);
  fail(error);
  const ids = ((data ?? []) as Json[]).filter((row) => !((row.doubts as string[]) ?? []).map(text).some(blocksDraft)).map((row) => text(row.id));
  if (ids.length) fail((await db.from("wa_project_drafts").update({ status: "ready", updated_at: new Date().toISOString() }).in("id", ids).eq("status", "needs_review")).error);
  return { ready: ids.length };
}

/** Step 2: research one draft on the web and keep only the facts 2 different sites state. */
async function researchDraft(draft: Json) {
  const { data: units } = await db.from("wa_unit_inbox").select("project_name,developer,location,description").eq("draft_id", text(draft.id)).eq("status", "pending").limit(50);
  const list = (units ?? []) as Json[];
  const waNames = [...new Set(list.map((row) => text(row.project_name)).filter(Boolean))].slice(0, 12);
  const hints = [...new Set(list.map((row) => text(row.location)).filter(Boolean))].slice(0, 3);
  const now = new Date().toISOString();
  try {
    const reply = await askClaude(researchPrompt(text(draft.name), text(draft.developer), waNames, hints), { search: 6, maxTokens: 8000 });
    const checked = verifyFacts(firstJson(reply.text), reply.searched);
    const confirmed = new Set(((draft.confirmed as string[]) ?? []).map(text));
    const values: Json = {};
    const sources: Record<string, string[]> = { ...((draft.sources ?? {}) as Record<string, string[]>) };
    for (const field of DRAFT_FIELDS) {
      if (confirmed.has(field)) continue; // the admin's value stays
      const fact = checked.facts[field];
      // name/developer: keep the WhatsApp ones unless the web confirms another spelling.
      if (fact) {
        values[field] = fact.value;
        sources[field] = fact.sources;
      } else if (field !== "name" && field !== "developer") {
        values[field] = null;
        delete sources[field];
      }
    }
    // Facts without 2 sites: every value the sites gave, kept for the admin to pick (never used by itself).
    const candidates: Record<string, unknown> = {};
    for (const field of DRAFT_FIELDS) if (!confirmed.has(field) && !checked.facts[field] && checked.candidates[field]?.length) candidates[field] = checked.candidates[field];
    values.candidates = candidates;
    const merged = { ...draft, ...values, sources, wa_developer: draft.developer };
    const state = draftState(merged, { weak: checked.weak, conflicts: checked.conflicts, found: checked.found, groupingSure: !((draft.doubts as string[]) ?? []).includes("grouping_unsure") });
    fail((await db.from("wa_project_drafts").update({ ...values, sources, doubts: state.doubts, status: state.status, research_error: null, researched_at: now, updated_at: now }).eq("id", text(draft.id))).error);
    return { id: draft.id, status: state.status };
  } catch (error) {
    console.error("wa research failed", draft.name, error);
    fail((await db.from("wa_project_drafts").update({ research_error: String((error as Error).message || error).slice(0, 300), status: "needs_review", doubts: ["not_found"], researched_at: now, updated_at: now }).eq("id", text(draft.id))).error);
    return { id: draft.id, status: "failed" };
  }
}

// ---------- spending mode ----------
//
// «مكثف»: every pg_cron run (15 min), up to 40 new projects a day, until wa_intensive_until (then «عادي» by itself).
// «عادي»: one run every 6 hours, up to 8 new projects a day. «متوقف»: nothing (units still arrive and link to known projects).
// The admin changes it in «الجروبات». Keys in media_admin_settings.

type ResearchMode = "intensive" | "normal" | "off";
const MODE_DEFAULTS: Record<ResearchMode, { cap: number; everyMs: number }> = {
  intensive: { cap: 40, everyMs: 0 },
  normal: { cap: 8, everyMs: 6 * 60 * 60 * 1000 },
  off: { cap: 0, everyMs: Infinity },
};
const MODE_KEYS = ["wa_research_mode", "wa_research_daily_cap", "wa_intensive_until", "wa_research_last_run"];

async function researchSettings() {
  const { data, error } = await db.from("media_admin_settings").select("key,value").in("key", MODE_KEYS);
  fail(error);
  const get = (key: string) => text(((data ?? []) as Json[]).find((row) => row.key === key)?.value);
  const chosen = (["intensive", "normal", "off"].includes(get("wa_research_mode")) ? get("wa_research_mode") : "normal") as ResearchMode;
  const until = get("wa_intensive_until");
  // «مكثف» ends by itself at its end date.
  const mode: ResearchMode = chosen === "intensive" && until && Date.parse(until) < Date.now() ? "normal" : chosen;
  const customCap = Number(get("wa_research_daily_cap"));
  const cap = mode === "off" ? 0 : Number.isInteger(customCap) && customCap > 0 && chosen === mode ? customCap : MODE_DEFAULTS[mode].cap;
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await db.from("wa_project_drafts").select("id", { count: "exact", head: true }).gte("researched_at", since);
  return { mode, chosen, until: until || null, cap, used_today: count ?? 0, last_run: get("wa_research_last_run") || null };
}

async function setSetting(key: string, value: string | null) {
  if (value === null) fail((await db.from("media_admin_settings").delete().eq("key", key)).error);
  else fail((await db.from("media_admin_settings").upsert({ key, value, updated_at: new Date().toISOString() })).error);
}

/** The admin's mode switch in «الجروبات». */
async function researchSettingsSave(body: Json) {
  const mode = text(body.mode);
  if (!["intensive", "normal", "off"].includes(mode)) throw new HttpError(400, "mode_invalid");
  const cap = Number(body.daily_cap);
  if (body.daily_cap !== undefined && body.daily_cap !== null && body.daily_cap !== "" && !(Number.isInteger(cap) && cap >= 1 && cap <= 200)) throw new HttpError(400, "daily_cap_invalid");
  const until = text(body.intensive_until);
  if (until && Number.isNaN(Date.parse(until))) throw new HttpError(400, "intensive_until_invalid");
  await setSetting("wa_research_mode", mode);
  await setSetting("wa_research_daily_cap", Number.isInteger(cap) && cap > 0 ? String(cap) : null);
  await setSetting("wa_intensive_until", mode === "intensive" && until ? new Date(until).toISOString() : null);
  return researchSettings();
}

// ---------- automatic approval ----------
//
// Every 15 minutes (same pg_cron as the research): units in «جاهز للموافقة» go on the site by themselves,
// exactly like «وافق» (update the matched site unit, or add a new one). Left for the admin: units of a
// new project (they go with «انشر»), units with any doubt, units that would have no photo at all, and
// units whose project photos Claude flagged (another project, or a phone number other than Tycoons' WhatsApp).

/** Most units approved in one run (the rest go in the next run). */
const AUTO_APPROVE_PER_RUN = 100;
const AUTO_KEYS = ["wa_auto_approve", "wa_auto_approve_last_run", "wa_auto_approve_last_count", "wa_photo_check", "wa_automation_paused",
  "wa_read_images", "wa_read_sheets", "wa_research_mode", "wa_reader_daily_cap", "wa_reader_mode"];
/**
 * «وقّف كل الأتمتة»: one switch for everything that runs by itself and costs Claude / Firecrawl —
 * reading WhatsApp messages (wa-direct), the 15-minute cron (7-day rule, drafts, auto-approve,
 * photo check, photo search, project research) and the photo search after a project is published.
 * Articles are not affected. Read fresh every time (no cache), so the switch works at once.
 */
const PAUSE_KEY = "wa_automation_paused";
async function automationPaused() {
  const { data, error } = await db.from("media_admin_settings").select("value").eq("key", PAUSE_KEY).maybeSingle();
  fail(error);
  return text(data?.value) === "on";
}
/** Sonnet 5.5 list price, USD per million tokens (platform.claude.com, Nov 2026): input, output. */
const PHOTO_PRICE_PER_MTOK = { input: 2, output: 10 };

function pausedSince(rows: unknown) {
  return text(((rows ?? []) as Json[]).find((row) => row.key === "wa_automation_paused_at")?.value);
}

async function autoApproveState() {
  const [{ data, error }, photoCost, waToday] = await Promise.all([
    db.from("media_admin_settings").select("key,value").in("key", [...AUTO_KEYS, "wa_automation_paused_at"]), photoUsage(), waUsageToday(),
  ]);
  fail(error);
  const get = (key: string) => text(((data ?? []) as Json[]).find((row) => row.key === key)?.value);
  return {
    on: get("wa_auto_approve") !== "off",
    last_run: get("wa_auto_approve_last_run") || null,
    last_approved: Number(get("wa_auto_approve_last_count")) || 0,
    photo_check: get("wa_photo_check") !== "off",
    paused: get(PAUSE_KEY) === "on",
    paused_since: get(PAUSE_KEY) === "on" ? (pausedSince(data) || null) : null,
    photo_usage: photoCost,
    // 13 Dec 2026: one switch per costly kind of reading, and what each cost today.
    read_images: get("wa_read_images") !== "off",
    read_sheets: get("wa_read_sheets") !== "off",
    research: get("wa_research_mode") !== "off",
    daily_cap: Number(get("wa_reader_daily_cap")) || 3.5,
    reader_mode: (["strong", "light"].includes(get("wa_reader_mode")) ? get("wa_reader_mode") : "two_step") as "two_step" | "strong" | "light",
    usage_today: waToday,
  };
}

/** What WhatsApp asked of Claude since Cairo midnight, by kind (images, sheets, PDFs, text, research, the rest). */
async function waUsageToday() {
  const midnight = new Date(Date.now() + 2 * 3600_000);
  midnight.setUTCHours(0, 0, 0, 0);
  const { data, error } = await db.from("ai_usage").select("source,cost_usd").like("source", "wa_%").gte("created_at", new Date(midnight.getTime() - 2 * 3600_000).toISOString()).limit(20000);
  if (error) return null;
  const out: Record<string, { calls: number; usd: number }> = { image: { calls: 0, usd: 0 }, sheet: { calls: 0, usd: 0 }, pdf: { calls: 0, usd: 0 }, text: { calls: 0, usd: 0 }, research: { calls: 0, usd: 0 }, other: { calls: 0, usd: 0 } };
  for (const row of (data ?? []) as Json[]) {
    const source = text(row.source);
    const kind = source.startsWith("wa_reader_") ? source.slice(10).replace(/_check$/, "") : source === "wa_research" ? "research" : "other";
    const slot = out[kind] ?? out.other;
    slot.calls += 1;
    slot.usd += Number(row.cost_usd) || 0;
  }
  for (const slot of Object.values(out)) slot.usd = Math.round(slot.usd * 100) / 100;
  return out;
}

/** What the photo checks cost: today (Cairo day) and since the start. */
async function photoUsage() {
  const { data, error } = await db.from("wa_photo_check_usage").select("created_at,status,input_tokens,output_tokens").order("created_at", { ascending: false }).limit(20000);
  fail(error);
  const today = new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);
  const sum = { checks: 0, input_tokens: 0, output_tokens: 0 };
  const day = { checks: 0, input_tokens: 0, output_tokens: 0 };
  for (const row of (data ?? []) as Json[]) {
    const input = Number(row.input_tokens) || 0;
    const output = Number(row.output_tokens) || 0;
    // «checks» = projects whose photos were checked; photo searches («suggest») count in the tokens only.
    const check = text(row.status) === "suggest" ? 0 : 1;
    sum.checks += check; sum.input_tokens += input; sum.output_tokens += output;
    if (new Date(Date.parse(text(row.created_at)) + 2 * 3600_000).toISOString().slice(0, 10) === today) {
      day.checks += check; day.input_tokens += input; day.output_tokens += output;
    }
  }
  const { data: credits, error: creditsError } = await db.from("wa_photo_suggestions").select("firecrawl_credits").limit(20000);
  fail(creditsError);
  const firecrawlCredits = ((credits ?? []) as Json[]).reduce((total, row) => total + (Number(row.firecrawl_credits) || 0), 0);
  const usd = (part: typeof sum) => Math.round(((part.input_tokens * PHOTO_PRICE_PER_MTOK.input + part.output_tokens * PHOTO_PRICE_PER_MTOK.output) / 1_000_000) * 100) / 100;
  return { today: { ...day, usd: usd(day) }, total: { ...sum, usd: usd(sum) }, firecrawl_credits: firecrawlCredits };
}

/** The admin's switches: «النزول التلقائي» (on), «تشييك الصور» (photo_check) and «وقّف كل الأتمتة» (paused). */
async function autoApproveSave(body: Json) {
  const switches = ["on", "photo_check", "paused", "read_images", "read_sheets", "research"];
  const cap = body.daily_cap === undefined ? null : Number(body.daily_cap);
  const mode = text(body.reader_mode);
  if (!switches.some((name) => typeof body[name] === "boolean") && cap === null && !mode) throw new HttpError(400, "on_required");
  if (cap !== null) {
    if (!(cap >= 0.5 && cap <= 50)) throw new HttpError(400, "daily_cap_between_0.5_and_50");
    await setSetting("wa_reader_daily_cap", String(Math.round(cap * 100) / 100));
  }
  if (mode) {
    if (!["two_step", "strong", "light"].includes(mode)) throw new HttpError(400, "reader_mode_invalid");
    await setSetting("wa_reader_mode", mode);
  }
  if (typeof body.read_images === "boolean") await setSetting("wa_read_images", body.read_images ? "on" : "off");
  if (typeof body.read_sheets === "boolean") await setSetting("wa_read_sheets", body.read_sheets ? "on" : "off");
  // «البحث على النت»: the same setting as the research mode card (off / normal).
  if (typeof body.research === "boolean") await setSetting("wa_research_mode", body.research ? "normal" : "off");
  if (typeof body.paused === "boolean") {
    await setSetting(PAUSE_KEY, body.paused ? "on" : "off");
    await setSetting("wa_automation_paused_at", body.paused ? new Date().toISOString() : null);
  }
  if (typeof body.on === "boolean") await setSetting("wa_auto_approve", body.on ? "on" : "off");
  if (typeof body.photo_check === "boolean") await setSetting("wa_photo_check", body.photo_check ? "on" : "off");
  return autoApproveState();
}

async function autoApproveRun() {
  const state = await autoApproveState();
  if (!state.on) return { skipped: "off" };
  // «تشييك الصور» stopped: nothing goes on the site by itself (only what the admin approves by hand).
  if (!state.photo_check) return { skipped: "photo_check_off" };
  // Approved in the owner's name (the approvals history shows «واتساب تلقائي»).
  const { data: owner, error: ownerError } = await db.from("admin_users").select("id,role,display_name").eq("role", "owner").eq("active", true)
    .order("created_at", { ascending: true }).limit(1).maybeSingle();
  fail(ownerError);
  if (!owner) return { skipped: "no_owner" };
  const current = await list({ status: "pending" });
  const ready = current.items.filter((row) => {
    const id = String(row.id);
    return text(row.project_id) && !(current.doubts[id] ?? []).length && !current.no_photos[id];
  });
  // Units go on the site only when their project's photos passed Claude's check (or the admin confirmed them).
  const byProject = new Map<string, Json[]>();
  for (const row of ready) byProject.set(text(row.project_id), [...(byProject.get(text(row.project_id)) ?? []), row]);
  const photos = await projectPhotos([...byProject.keys()]);
  const checks = await storedPhotoChecks([...byProject.keys()]);
  const toCheck = [...byProject.keys()].filter((id) => {
    const urls = photos.get(id) ?? [];
    const check = checks.get(id);
    // A failed check is tried again after 6 hours (not every run: a broken photo link would fail every time).
    return urls.length && (!check || text(check.photos_key) !== urls.join(",") ||
      (text(check.status) === "error" && Date.now() - Date.parse(text(check.checked_at)) > 6 * 3600_000));
  }).slice(0, PHOTO_CHECKS_PER_RUN);
  if (toCheck.length) {
    const { data: projectRows, error: projectError } = await db.from("projects").select("id,name,developer,location,area_group").in("id", toCheck);
    fail(projectError);
    const results = await Promise.all(((projectRows ?? []) as Json[]).map(async (project) => {
      const urls = photos.get(text(project.id)) ?? [];
      const result = await checkProjectPhotos(project, urls);
      const row = { project_id: text(project.id), photos_key: urls.join(","), ...result, checked_at: new Date().toISOString(), confirmed_by: null };
      fail((await db.from("wa_photo_checks").upsert(row)).error);
      return row;
    }));
    for (const row of results) checks.set(row.project_id, row as unknown as Json);
  }
  let approved = 0;
  const failed: { id: number; reason: string }[] = [];
  for (const [projectId, rows] of byProject) {
    const urls = photos.get(projectId) ?? [];
    const check = checks.get(projectId);
    // No project photos: these units keep the photos they already have on the site (no_photos is false).
    const passed = !urls.length || (check && text(check.photos_key) === urls.join(",") && ["ok", "confirmed"].includes(text(check.status)));
    if (!passed) continue;
    for (const row of rows) {
      if (approved >= AUTO_APPROVE_PER_RUN) break;
      try {
        await approve(owner as AdminUser, { id: row.id, values: {}, replace_unit_id: text(row.match_unit_id), availability_status: "available", auto: true });
        approved += 1;
      } catch (error) {
        failed.push({ id: Number(row.id), reason: error instanceof HttpError ? error.code : "approve_failed" });
      }
    }
  }
  await setSetting("wa_auto_approve_last_run", new Date().toISOString());
  await setSetting("wa_auto_approve_last_count", String(approved));
  if (failed.length) console.error("wa auto approve skipped", JSON.stringify(failed.slice(0, 20)));
  return { approved, photo_checks: toCheck.length, failed: failed.length };
}

// ---------- photo check (before the automatic approval) ----------

/** Projects whose photos Claude checks in one run (the others in the next runs). */
const PHOTO_CHECKS_PER_RUN = 6;
/** Photos sent to Claude per project (cover first). */
const PHOTOS_PER_CHECK = 8;
/** The only phone number allowed on a photo: the site's WhatsApp (src/lib/whatsapp.ts). */
const TYCOONS_WHATSAPP = "01110100025";

/** Cover + gallery of each project, in order, without repeats. */
async function projectPhotos(projectIds: string[]) {
  const out = new Map<string, string[]>();
  if (!projectIds.length) return out;
  const { data, error } = await db.from("projects").select("id,image_url,gallery_urls").in("id", projectIds);
  fail(error);
  for (const project of (data ?? []) as Json[]) {
    const urls = [text(project.image_url), ...text(project.gallery_urls).split(",").map((url) => url.trim())].filter(Boolean);
    out.set(text(project.id), [...new Set(urls)]);
  }
  return out;
}

async function storedPhotoChecks(projectIds: string[]) {
  const out = new Map<string, Json>();
  if (!projectIds.length) return out;
  const { data, error } = await db.from("wa_photo_checks").select("project_id,photos_key,status,reason,bad_urls,checked_at").in("project_id", projectIds);
  fail(error);
  for (const row of (data ?? []) as Json[]) out.set(text(row.project_id), row);
  return out;
}

/**
 * For the admin page: the last check of each pending unit's project. stale = the photos changed since
 * (a new check comes in the next run, or with «شيّك دلوقتي»); a flagged project stays listed until then.
 * bad_still_there = the flagged photos the project still has.
 */
async function currentPhotoChecks(rows: Json[]) {
  const ids = [...new Set(rows.map((row) => text(row.project_id)).filter(Boolean))];
  const [photos, checks] = await Promise.all([projectPhotos(ids), storedPhotoChecks(ids)]);
  const out: Record<string, Json> = {};
  for (const [id, check] of checks) {
    const now = photos.get(id) ?? [];
    const stale = text(check.photos_key) !== now.join(",");
    // A passed check about old photos says nothing about the new ones: only flagged checks are kept.
    if (stale && ["ok", "confirmed"].includes(text(check.status))) continue;
    const bad = ((check.bad_urls as string[]) ?? []).map(text);
    out[id] = {
      status: check.status, reason: check.reason, bad_urls: bad, checked_at: check.checked_at,
      stale, bad_still_there: bad.filter((url) => now.includes(url)),
    };
  }
  return out;
}

/** «شيّك دلوقتي»: checks the project's current photos now (after the admin changed them). */
async function photoRecheck(body: Json) {
  const projectId = text(body.project_id);
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw new HttpError(400, "project_id_invalid");
  const urls = (await projectPhotos([projectId])).get(projectId);
  if (!urls) throw new HttpError(404, "project_not_found");
  if (!urls.length) throw new HttpError(400, "project_has_no_photos");
  const { data: project, error } = await db.from("projects").select("id,name,developer,location,area_group").eq("id", projectId).maybeSingle();
  fail(error);
  const result = await checkProjectPhotos(project as Json, urls);
  const row = { project_id: projectId, photos_key: urls.join(","), ...result, checked_at: new Date().toISOString(), confirmed_by: null };
  fail((await db.from("wa_photo_checks").upsert(row)).error);
  return { check: { status: row.status, reason: row.reason, bad_urls: row.bad_urls, checked_at: row.checked_at, stale: false, bad_still_there: row.bad_urls } };
}

/**
 * Claude looks at the project's photos: another project's name or logo, a place that does not fit the
 * location, or something that is not a real-estate photo = "mismatch"; a phone number other than
 * Tycoons' WhatsApp = "phone". The photos are downloaded here first and sent to Claude as files, so a
 * broken photo link is skipped instead of failing the whole check. A failed check is "error" and is tried
 * again after 6 hours.
 */
async function checkProjectPhotos(project: Json, urls: string[]): Promise<{ status: string; reason: string | null; bad_urls: string[] }> {
  const result = await askPhotoCheck(project, urls);
  // Every call is counted, even a failed one (it may still have been billed).
  await db.from("wa_photo_check_usage").insert({
    project_id: text(project.id) || null, status: result.status, photos: result.photos,
    input_tokens: result.input_tokens, output_tokens: result.output_tokens,
  }).then(() => undefined, (error) => console.error("photo usage log failed", error));
  return { status: result.status, reason: result.reason, bad_urls: result.bad_urls };
}

/** One project photo for the check: jpeg / png / webp / gif up to 5 MB (Claude's limit), or null. */
async function downloadForCheck(url: string): Promise<{ type: string; data: string } | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) return null;
    const type = text(response.headers.get("content-type")).split(";")[0].toLowerCase();
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(type)) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 5_000_000) return null;
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { type, data: btoa(binary) };
  } catch {
    return null;
  }
}

async function askPhotoCheck(project: Json, urls: string[]): Promise<{ status: string; reason: string | null; bad_urls: string[]; input_tokens: number; output_tokens: number; photos: number }> {
  let input_tokens = 0;
  let output_tokens = 0;
  // The first photos that open (a broken link is skipped, the next photo takes its place).
  const sent: string[] = [];
  const files: { type: string; data: string }[] = [];
  for (const url of urls) {
    if (sent.length >= PHOTOS_PER_CHECK) break;
    const file = await downloadForCheck(url);
    if (!file) continue;
    sent.push(url);
    files.push(file);
  }
  if (!sent.length) return { status: "error", reason: "صور المشروع مش بتفتح (اللينكات بايظة)", bad_urls: [], input_tokens, output_tokens, photos: 0 };
  const content: Json[] = [{
    type: "text",
    text: [
      "You check the photos of a real-estate project on the Tycoons Investments website (Egypt) before its units go live automatically.",
      `Project: ${text(project.name)} | Developer: ${text(project.developer) || "unknown"} | Location: ${text(project.location) || "unknown"} | Area: ${text(project.area_group) || "unknown"}`,
      `${sent.length} photos follow, numbered from 1. Answer with one verdict:`,
      `- "phone": a photo shows any phone number, hotline (e.g. 16xxx, 19xxx) or WhatsApp number other than Tycoons' WhatsApp ${TYCOONS_WHATSAPP} (also written 01110100025, +20 111 010 0025, 201110100025).`,
      "- \"mismatch\": clear evidence a photo is not this project: a visible name or logo of another project or another developer, a setting that contradicts the location (for example an open sea beach for an inland city such as New Cairo, Mostakbal City, New Capital, Sheikh Zayed or October; lagoons and pools are fine), or not a real-estate photo at all (chat screenshot, price list only, unrelated picture).",
      "- \"match\": nothing above. Renders and generic photos are fine: never reject only because you cannot recognise the exact building.",
      "If both phone and mismatch apply, answer phone. bad_photos = the numbers of the photos that caused it (empty for match).",
      "reason = one short sentence in Egyptian Arabic for the admin, naming what you saw (empty for match).",
    ].join("\n"),
  }];
  files.forEach((file, index) => {
    content.push({ type: "text", text: `Photo ${index + 1}:` });
    content.push({ type: "image", source: { type: "base64", media_type: file.type, data: file.data } });
  });
  try {
    const key = await claudeKey();
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1500,
        output_config: { format: { type: "json_schema", schema: {
          type: "object",
          additionalProperties: false,
          required: ["verdict", "reason", "bad_photos"],
          properties: {
            verdict: { type: "string", enum: ["match", "mismatch", "phone"] },
            reason: { type: "string" },
            bad_photos: { type: "array", items: { type: "integer" } },
          },
        } } },
        messages: [{ role: "user", content }],
      }),
      signal: AbortSignal.timeout(90_000),
    });
    const data = (await response.json().catch(() => ({}))) as Json;
    const usage = (data.usage ?? {}) as Json;
    input_tokens = (Number(usage.input_tokens) || 0) + (Number(usage.cache_read_input_tokens) || 0) + (Number(usage.cache_creation_input_tokens) || 0);
    output_tokens = Number(usage.output_tokens) || 0;
    if (!response.ok) throw new Error(`claude_${response.status}:${text((data.error as Json | undefined)?.message).slice(0, 200)}`);
    const block = ((data.content as Json[]) ?? []).find((item) => item.type === "text");
    const answer = JSON.parse(text(block?.text) || "{}") as Json;
    const verdict = text(answer.verdict);
    if (!["match", "mismatch", "phone"].includes(verdict)) throw new Error("photo_check_bad_answer");
    const bad = (Array.isArray(answer.bad_photos) ? answer.bad_photos : []).map(Number).filter((n) => n >= 1 && n <= sent.length).map((n) => sent[n - 1]);
    return { status: verdict === "match" ? "ok" : verdict, reason: verdict === "match" ? null : text(answer.reason).slice(0, 300) || null, bad_urls: verdict === "match" ? [] : bad, input_tokens, output_tokens, photos: sent.length };
  } catch (error) {
    console.error("photo check failed", text(project.name), error);
    return { status: "error", reason: String((error as Error)?.message || error).slice(0, 300), bad_urls: [], input_tokens, output_tokens, photos: sent.length };
  }
}

/** «الصور صح»: the admin says the project's current photos are fine; its ready units go on the site in the next run. */
async function photoConfirm(user: AdminUser, body: Json) {
  const projectId = text(body.project_id);
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw new HttpError(400, "project_id_invalid");
  const urls = (await projectPhotos([projectId])).get(projectId);
  if (!urls) throw new HttpError(404, "project_not_found");
  if (!urls.length) throw new HttpError(400, "project_has_no_photos");
  fail((await db.from("wa_photo_checks").upsert({
    project_id: projectId, photos_key: urls.join(","), status: "confirmed", reason: null, bad_urls: [], checked_at: new Date().toISOString(), confirmed_by: user.id,
  })).error);
  return { ok: true };
}

// ---------- photo suggestions (projects with no photos) ----------
//
// For a site project with ready WhatsApp units and no photos: Firecrawl finds the project's pages on the
// developer's official website first, then on property and broker sites. Claude keeps only photos of the
// project with no phone number except Tycoons' WhatsApp and no logo, watermark, website address, QR code or
// price text of any other company, and the kept photos are copied to Storage as a suggestion.
// Nothing changes on the site until the admin adds them.

/** Projects searched in one run (the others in the next runs). */
const PHOTO_SUGGEST_PER_RUN = 1;
/** Most photos suggested for one project. */
const MAX_SUGGESTED = 10;
const FIRECRAWL_URL = "https://api.firecrawl.dev/v2";
const STORAGE_BUCKET = "property-images";
/** Social, video and reference sites: no usable project photos there. */
const NOT_USABLE = /(facebook|instagram|youtube|tiktok|linkedin|twitter|x\.com|wikipedia|google|pinterest|threads\.net)/i;
/** Broker and property-site pages scraped besides the developer's own pages. */
const OTHER_PAGES = 4;
/** Photos downloaded and shown to Claude per project (the best 10 at most are suggested). */
const PHOTOS_TO_FILTER = 24;
/** «none» results older than this were found by the first version (developer's site only): searched again. */
const PHOTO_SEARCH_SINCE = "2026-11-07T00:00:00Z";

const SUGGESTION_COLUMNS = "id,project_id,created_at,status,source_page,urls,reason,firecrawl_credits";

async function firecrawl(path: string, body: Json, timeoutMs = 60_000): Promise<{ data: Json; credits: number }> {
  const key = Deno.env.get("FIRECRAWL_API_KEY");
  if (!key) throw new Error("FIRECRAWL_API_KEY_missing");
  const response = await fetch(`${FIRECRAWL_URL}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await response.json().catch(() => ({}))) as Json;
  if (!response.ok || data.success === false) throw new Error(`firecrawl_${response.status}:${text(data.error).slice(0, 160)}`);
  return { data: (data.data ?? {}) as Json, credits: Number(data.creditsUsed) || 0 };
}

/** One Claude call (text and images) answering JSON with the schema; tokens go to wa_photo_check_usage. */
async function claudeJson(projectId: string, content: Json[], schema: Json, maxTokens = 1500): Promise<Json> {
  const key = await claudeKey();
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, output_config: { format: { type: "json_schema", schema } }, messages: [{ role: "user", content }] }),
    signal: AbortSignal.timeout(90_000),
  });
  const data = (await response.json().catch(() => ({}))) as Json;
  const usage = (data.usage ?? {}) as Json;
  await db.from("wa_photo_check_usage").insert({
    project_id: projectId, status: "suggest", photos: content.filter((block) => block.type === "image").length,
    input_tokens: (Number(usage.input_tokens) || 0) + (Number(usage.cache_read_input_tokens) || 0) + (Number(usage.cache_creation_input_tokens) || 0),
    output_tokens: Number(usage.output_tokens) || 0,
  }).then(() => undefined, (error) => console.error("photo usage log failed", error));
  if (!response.ok) throw new Error(`claude_${response.status}:${text((data.error as Json | undefined)?.message).slice(0, 160)}`);
  const block = ((data.content as Json[]) ?? []).find((item) => item.type === "text");
  return JSON.parse(text(block?.text) || "{}") as Json;
}

/** Downloads a photo for checking: real photos only (jpeg / png / webp, 40 KB to 5 MB). */
async function downloadPhoto(url: string): Promise<{ bytes: Uint8Array; type: string } | null> {
  try {
    const response = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (TycoonsBot photo check)" }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) return null;
    const type = text(response.headers.get("content-type")).split(";")[0].toLowerCase();
    if (!["image/jpeg", "image/png", "image/webp"].includes(type)) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    return bytes.length >= 40_000 && bytes.length <= 5_000_000 ? { bytes, type } : null;
  } catch {
    return null;
  }
}

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const slugPart = (value: unknown) => text(value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/** Searches, checks and stores the suggestion for one project. Answer: the new wa_photo_suggestions row. */
async function suggestPhotos(projectId: string): Promise<Json> {
  const { data: project, error } = await db.from("projects").select("id,name,slug,developer,location,area_group").eq("id", projectId).maybeSingle();
  fail(error);
  if (!project) throw new HttpError(404, "project_not_found");
  let credits = 0;
  const save = async (values: Json) => {
    const { data, error: saveError } = await db.from("wa_photo_suggestions").insert({ project_id: projectId, firecrawl_credits: credits, ...values }).select(SUGGESTION_COLUMNS).single();
    fail(saveError);
    return data as Json;
  };
  try {
    // 1. Pages about the project. The developer's official website comes first (Claude picks it).
    // Two searches (English and Arabic) so more property and broker sites come up.
    const [search, searchAr] = await Promise.all([
      firecrawl("/search", { query: `${text(project.name)} ${text(project.developer)} ${text(project.area_group) || "Egypt"}`, limit: 10, sources: ["web"] }),
      firecrawl("/search", { query: `كمبوند ${text(project.name)} ${text(project.developer)} صور`, limit: 10, sources: ["web"] }).catch(() => ({ data: {} as Json, credits: 0 })),
    ]);
    credits += search.credits + searchAr.credits;
    const results = [...((search.data.web as Json[]) ?? []), ...((searchAr.data.web as Json[]) ?? [])]
      .map((item) => ({ url: text(item.url), title: text(item.title) }))
      .filter((item, index, all) => all.findIndex((other) => other.url === item.url) === index)
      .filter((item) => /^https:\/\//i.test(item.url) && !NOT_USABLE.test(item.url) && !/\.pdf(\?|$)/i.test(item.url));
    if (!results.length) return await save({ status: "none", reason: "ما لقيناش صفحات عن المشروع في البحث" });
    const pick = await claudeJson(projectId, [{
      type: "text",
      text: [
        `Project: ${text(project.name)} | Developer: ${text(project.developer)} | Location: ${text(project.location) || text(project.area_group)} (Egypt)`,
        "Which search result is on the developer's own official website (any page of it)? Broker, listing and news sites do not count.",
        "relevant = the numbers of the other results that are clearly about THIS project (broker or property pages), best first.",
        "Answer official = the result number, or 0 when none is the developer's own website.",
        ...results.map((item, index) => `${index + 1}. ${item.url} — ${item.title}`),
      ].join("\n"),
    }], {
      type: "object", additionalProperties: false, required: ["official", "relevant"],
      properties: { official: { type: "integer" }, relevant: { type: "array", items: { type: "integer" } } },
    }, 300);
    const official = results[Number(pick.official) - 1]?.url ?? "";
    const pages: string[] = [];
    if (official) {
      const domain = new URL(official).hostname.replace(/^www\./, "");
      const onSite = await firecrawl("/search", { query: `site:${domain} ${text(project.name)}`, limit: 5, sources: ["web"] });
      credits += onSite.credits;
      pages.push(...[...new Set([...((onSite.data.web as Json[]) ?? []).map((item) => text(item.url)), official])]
        .filter((url) => /^https:\/\//i.test(url) && !/\.pdf(\?|$)/i.test(url) && new URL(url).hostname.replace(/^www\./, "") === domain)
        .slice(0, 2));
    }
    // 2. Broker and property pages about the project too (their photos go through the same strict check).
    const others = ((pick.relevant as unknown[]) ?? []).map((n) => results[Number(n) - 1]?.url).filter((url): url is string => Boolean(url) && url !== official);
    pages.push(...others.filter((url) => !pages.includes(url)).slice(0, OTHER_PAGES));
    if (!pages.length) return await save({ status: "none", reason: "ما لقيناش صفحات عن المشروع ده بالتحديد" });
    const page = pages[0];
    // All pages at once (the Supabase free plan stops a function after 150 seconds). Official pages stay first.
    const found: string[] = [];
    const scrapes = await Promise.all(pages.map((url) => firecrawl("/scrape", { url, formats: ["images"], onlyMainContent: false, waitFor: 3000 }, 45_000).catch(() => null)));
    for (const scraped of scrapes) {
      if (!scraped) continue;
      credits += scraped.credits || Number(((scraped.data.metadata ?? {}) as Json).creditsUsed) || 1;
      found.push(text(((scraped.data.metadata ?? {}) as Json).ogImage), ...((scraped.data.images as unknown[]) ?? []).map(text));
    }
    const candidates = [...new Set(found)]
      .filter((url) => /^https:\/\//i.test(url) && !/\.(svg|gif|ico)(\?|$)|logo|icon|sprite|favicon|avatar|flag|whatsapp|facebook|instagram/i.test(url))
      .slice(0, 60);
    const photos: { url: string; bytes: Uint8Array; type: string }[] = [];
    // Downloaded 12 at a time, in order, until PHOTOS_TO_FILTER real photos are in hand.
    for (let start = 0; start < candidates.length && photos.length < PHOTOS_TO_FILTER; start += 12) {
      const batch = candidates.slice(start, start + 12);
      const downloads = await Promise.all(batch.map((url) => downloadPhoto(url)));
      downloads.forEach((photo, index) => {
        if (photo && photos.length < PHOTOS_TO_FILTER) photos.push({ url: batch[index], ...photo });
      });
    }
    if (!photos.length) return await save({ status: "none", source_page: page, reason: "الصفحات اللي لقيناها مفيهاش صور ينفع نستخدمها" });

    // 3. Claude keeps only photos of this project, with no other phone number, logo or watermark.
    const content: Json[] = [{
      type: "text",
      text: [
        "These photos come from web pages about a real-estate project (the developer's website first, then property and broker sites). Pick the ones the Tycoons Investments website (Egypt) may show for this project.",
        `Project: ${text(project.name)} | Developer: ${text(project.developer)} | Location: ${text(project.location) || text(project.area_group)} | Page: ${page}`,
        "Keep a photo only when ALL of these hold:",
        "- it shows this project: buildings, renders, aerial views, amenities, interiors, landscape or the master plan;",
        `- it shows no phone number, hotline or WhatsApp number at all, except Tycoons' WhatsApp ${TYCOONS_WHATSAPP};`,
        "- it shows no logo, watermark (even faint or in a corner), website address, QR code, price or payment text of a broker or of any company other than this developer (the developer's own logo is fine);",
        "- it is not a logo, icon, banner made mostly of text, map screenshot, person portrait, or another project's photo.",
        "keep = the numbers of the photos to keep, best cover first. reason = one short Egyptian Arabic sentence for the admin about what was dropped (empty if nothing).",
      ].join("\n"),
    }];
    photos.forEach((photo, index) => {
      content.push({ type: "text", text: `Photo ${index + 1}:` });
      content.push({ type: "image", source: { type: "base64", media_type: photo.type, data: toBase64(photo.bytes) } });
    });
    const answer = await claudeJson(projectId, content, {
      type: "object", additionalProperties: false, required: ["keep", "reason"],
      properties: { keep: { type: "array", items: { type: "integer" } }, reason: { type: "string" } },
    });
    const kept = [...new Set(((answer.keep as unknown[]) ?? []).map(Number))].filter((n) => n >= 1 && n <= photos.length).slice(0, MAX_SUGGESTED).map((n) => photos[n - 1]);
    if (!kept.length) return await save({ status: "none", source_page: page, reason: text(answer.reason).slice(0, 300) || "ولا صورة عدّت التشييك" });

    // 4. Copied to our Storage, so the site never depends on the developer's website.
    const folder = `${slugPart(project.developer) || "developer"}/${slugPart(text(project.slug).split("--")[0] || project.name) || "project"}/suggested`;
    const stored: string[] = [];
    const originals: string[] = [];
    for (const [index, photo] of kept.entries()) {
      const ext = photo.type === "image/png" ? "png" : photo.type === "image/webp" ? "webp" : "jpg";
      const path = `${folder}/${Date.now().toString(36)}-${index + 1}.${ext}`;
      const { error: uploadError } = await db.storage.from(STORAGE_BUCKET).upload(path, photo.bytes, { contentType: photo.type, cacheControl: "31536000", upsert: false });
      if (uploadError) continue;
      stored.push(db.storage.from(STORAGE_BUCKET).getPublicUrl(path).data.publicUrl);
      originals.push(photo.url);
    }
    if (!stored.length) return await save({ status: "error", source_page: page, reason: "storage_upload_failed" });
    return await save({ status: "pending", source_page: page, urls: stored, original_urls: originals, reason: text(answer.reason).slice(0, 300) || null });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    console.error("photo suggest failed", text(project.name), error);
    return await save({ status: "error", reason: String((error as Error)?.message || error).slice(0, 300) });
  }
}

/** Latest suggestion of each project. */
async function latestSuggestions(projectIds: string[]) {
  const out = new Map<string, Json>();
  if (!projectIds.length) return out;
  const { data, error } = await db.from("wa_photo_suggestions").select(SUGGESTION_COLUMNS).in("project_id", projectIds).order("created_at", { ascending: false }).limit(500);
  fail(error);
  for (const row of (data ?? []) as Json[]) if (!out.has(text(row.project_id))) out.set(text(row.project_id), row);
  return out;
}

/**
 * pg_cron: projects with ready units and no photos that were never searched get a search (2 per run).
 * A failed search is tried again after a day; «none» and decided ones only with «دوّر تاني».
 */
async function photoSuggestRun(gaps: string[]) {
  if (!gaps.length || !Deno.env.get("FIRECRAWL_API_KEY")) return { searched: 0 };
  const latest = await latestSuggestions(gaps);
  const todo = gaps.filter((id) => {
    const row = latest.get(id);
    return !row || (text(row.status) === "error" && Date.now() - Date.parse(text(row.created_at)) > 86_400_000) ||
      (text(row.status) === "none" && Date.parse(text(row.created_at)) < Date.parse(PHOTO_SEARCH_SINCE));
  }).slice(0, PHOTO_SUGGEST_PER_RUN);
  for (const id of todo) await suggestPhotos(id).catch((error) => console.error("photo suggest", id, error));
  return { searched: todo.length };
}

/** Cron step: only while «النزول التلقائي» and «تشييك الصور» are on (both mean the admin accepts the cost). */
async function photoSuggestCron() {
  const state = await autoApproveState();
  if (!state.on || !state.photo_check) return { skipped: "off" };
  const current = await list({ status: "pending" });
  return photoSuggestRun(current.photo_gaps.map((gap) => gap.project_id));
}

/** «دوّر على صور»: searches now for one project (the admin's button). */
async function photoSuggest(body: Json) {
  const projectId = text(body.project_id);
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw new HttpError(400, "project_id_invalid");
  if (!Deno.env.get("FIRECRAWL_API_KEY")) throw new HttpError(503, "firecrawl_key_missing");
  return { suggestion: await suggestPhotos(projectId) };
}

/**
 * «ضيف الصور»: the picked suggested photos become the project's photos (cover first), through the same
 * admin_apply_ops "media" change as the photos tab, logged in admin_change_requests. They passed the
 * photo check, so the project's ready units go on the site in the next run.
 */
async function photoSuggestApprove(user: AdminUser, body: Json) {
  const { data: row, error } = await db.from("wa_photo_suggestions").select("id,project_id,status,urls").eq("id", Number(body.id)).maybeSingle();
  fail(error);
  if (!row) throw new HttpError(404, "suggestion_not_found");
  if (text(row.status) !== "pending") throw new HttpError(409, "already_decided");
  const offered = new Set(((row.urls as string[]) ?? []).map(text));
  const picked = [...new Set((Array.isArray(body.urls) ? body.urls : [...offered]).map(text))].filter((url) => offered.has(url));
  if (!picked.length) throw new HttpError(400, "no_photos_picked");
  const projectId = text(row.project_id);
  const { data: project, error: projectError } = await db.from("projects").select("id,name,image_url,gallery_urls").eq("id", projectId).maybeSingle();
  fail(projectError);
  if (!project) throw new HttpError(404, "project_not_found");
  // Photos the project got in the meantime stay; the suggested ones are added after them.
  const existing = [text(project.image_url), ...text(project.gallery_urls).split(",").map((url) => url.trim())].filter(Boolean);
  const all = [...new Set([...existing, ...picked])].slice(0, MAX_GALLERY);
  const values = { image_url: all[0], gallery_urls: all.join(", ") };
  const ops = [{ op: "media", entity: "project", id: projectId, values }];
  const { data: result, error: applyError } = await db.rpc("admin_apply_ops", { ops });
  if (applyError) throw new HttpError(409, `apply_failed:${applyError.message}`);
  const now = new Date().toISOString();
  await db.from("admin_change_requests").insert({
    entity: "project", action: "media", target_id: projectId, project_id: projectId,
    summary: `صور ${text(project.name)} من النت (${picked.length} صورة)`,
    ops, before: { image_url: project.image_url ?? null, gallery_urls: project.gallery_urls ?? null },
    created_by: user.id, status: "approved", reviewed_by: user.id, reviewed_at: now, result,
  }).then(() => undefined, () => undefined);
  fail((await db.from("wa_photo_suggestions").update({ status: "approved", decided_at: now, decided_by: user.id }).eq("id", Number(row.id))).error);
  fail((await db.from("wa_photo_checks").upsert({
    project_id: projectId, photos_key: all.join(","), status: "confirmed", reason: null, bad_urls: [], checked_at: now, confirmed_by: user.id,
  })).error);
  return { ok: true, added: picked.length };
}

async function photoSuggestReject(user: AdminUser, body: Json) {
  const { error } = await db.from("wa_photo_suggestions").update({ status: "rejected", decided_at: new Date().toISOString(), decided_by: user.id })
    .eq("id", Number(body.id)).eq("status", "pending");
  fail(error);
  return { ok: true };
}

/** pg_cron every 15 minutes (and «ابحث تاني»): group new names, then research a few drafts, within the mode's limits. */
// ---------- project updates (payment plan / offer / delivery / finishing from the groups) ----------

const UPDATE_TYPES = ["payment_plan", "offer", "delivery", "finishing", "price_change", "launch", "other"];
/** The project fields an update can change on the site (only what the update states). */
const UPDATE_FIELDS = ["down_payment_text", "installments_text", "delivery_text", "finishing"] as const;
const UPDATE_COLUMNS =
  "id,created_at,message_log_id,message_date,source_group,project_name,developer,project_id,update_type,down_payment_text,installments_text,delivery_text,finishing,valid_until,details,headline_ar,summary_ar,status,decided_at";
/** Update types that become a public offer line on the site (card badge + article section). */
const OFFER_KINDS = ["offer", "launch", "price_change", "other"];
const OFFER_COLUMNS = "id,created_at,updated_at,project_id,update_id,kind,title_ar,body_ar,valid_until,active";
/** Same project (linked id, else the WhatsApp name) + same type: only the newest one matters. */
const updateKey = (row: Json) => `${text(row.project_id) || aliasKey(row.project_name)}|${text(row.update_type)}`;

/** Read messages copied in one run (473 were waiting on 16 Dec 2026). */
const UPDATE_MESSAGES_PER_RUN = 300;

/**
 * Copies the updates the reader saved in wa_message_log.ai_updates into wa_project_updates (once per
 * message + project + type), linked to the site project when the name is known, then marks older
 * pending updates of the same project + type as "superseded".
 */
async function importUpdates() {
  // Both lists are read to the end: one request stops at 1,000 rows, and from 5 Dec 2026 every message after the
  // 1,000th waited here unseen. Ids first, then the text of the new messages only.
  const [logs, done] = await Promise.all([
    readAll((from, to) => db.from("wa_message_log").select("id,status,error").not("ai_updates", "is", null)
      .in("status", ["chatgpt_read", "chatgpt_project_update", "stored", "project_update", "error", ...SITE_STATUSES]).order("id").range(from, to)),
    readAll((from, to) => db.from("wa_project_updates").select("id,message_log_id").order("id").range(from, to)),
  ]);
  const seen = new Set(done.map((row) => Number(row.message_log_id)));
  // A long queue is copied over a few runs, newest messages first, so one run stays inside the server's CPU limit.
  const freshIds = logs.filter(log => log.status !== "error" || text(log.error).startsWith("reader_units_pending:"))
    .map((log) => Number(log.id)).filter((id) => !seen.has(id)).slice(-UPDATE_MESSAGES_PER_RUN);
  const fresh = (await inParallel(chunksOf(freshIds, 100), async (chunk) => {
    const { data, error } = await db.from("wa_message_log").select(localBrain?"id,source_sent_at,group_name,status,error,ai_updates":"id,created_at,group_name,status,error,ai_updates").in("id", chunk).order("id");
    fail(error);
    return (data ?? []) as Json[];
  })).flat();
  let added = 0;
  if (fresh.length) {
    const [projects, aliases] = await Promise.all([allProjects(), allAliases()]);
    const rows: Json[] = [];
    for (const log of fresh) {
      if (log.status === "error" && (!text(log.error).startsWith("reader_units_pending:")
          || (log.ai_updates as Json)?.unit_intake_failed !== true)) continue;
      const items = Array.isArray((log.ai_updates as Json)?.updates) ? ((log.ai_updates as Json).updates as Json[]) : [];
      const keys = new Set<string>();
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        if (Object.values(item).some(hasSalesContact)) continue;
        let type = UPDATE_TYPES.includes(text(item.update_type)) ? text(item.update_type) : "other";
        // An "other" update whose words say launch / offer joins the top-priority path (Dec 2026).
        if (type === "other") type = hotKind(`${text(item.headline_ar)} ${text(item.details)} ${text(item.summary_ar)}`) || "other";
        const name = text(item.project_name).split(" @ ")[0].replace(/\s+/g, " ").slice(0, 300) || "Needs project name";
        const unique = `${name}|${type}`;
        if (keys.has(unique)) continue;
        keys.add(unique);
        const aliased = aliases.get(aliasKey(name));
        const project = NO_NAME_KEYS.has(aliasKey(name)) ? null
          : (aliased ? projects.find((row) => row.id === aliased) : null) ?? matchProject(projects, name, text(item.developer));
        rows.push({
          message_log_id: Number(log.id), message_date: localBrain ? log.source_sent_at ?? null : log.created_at, source_group: text(log.group_name).slice(0, 300) || null,
          project_name: name, developer: text(item.developer).slice(0, 300) || null, project_id: project?.id ?? null, update_type: type,
          down_payment_text: text(item.down_payment_text).slice(0, 100) || null, installments_text: text(item.installments_text).slice(0, 100) || null,
          delivery_text: text(item.delivery_text).slice(0, 200) || null, finishing: text(item.finishing).slice(0, 200) || null,
          valid_until: text(item.valid_until).slice(0, 100) || null, details: text(item.details).slice(0, 2000) || null,
          headline_ar: text(item.headline_ar).slice(0, 200) || null, summary_ar: text(item.summary_ar).slice(0, 1200) || null,
        });
      }
    }
    for (let i = 0; i < rows.length; i += 500) {
      const { data: inserted, error: insertError } = await db.from("wa_project_updates")
        .upsert(rows.slice(i, i + 500), { onConflict: "message_log_id,project_name,update_type", ignoreDuplicates: true }).select("id");
      fail(insertError);
      added += inserted?.length ?? 0;
    }
  }
  const partial = new Set(logs.filter(log => log.status === "error").map(log => Number(log.id)));
  return { added, superseded: await supersedeOld(partial) };
}

/** Keep competing updates from the newest Cairo day for review, regardless of insertion order. */
async function supersedeOld(partial?: Set<number>): Promise<number> {
  // Never let an announcement from a failed intake displace a different
  // pending offer, including a later pass started outside the import.
  if (!partial) {
    const failed = await readAll((from, to) => db.from("wa_message_log").select("id")
      .eq("status", "error").not("ai_updates", "is", null).order("id").range(from, to));
    partial = new Set(failed.map(log => Number(log.id)));
  }
  const pending = await readAll((from, to) => db.from("wa_project_updates").select("id,project_id,project_name,update_type,message_date,message_log_id")
    .eq("status", "pending").order("id").range(from, to));
  // Newest message first, whatever order the rows were read or added in.
  pending.sort((a, b) => (Date.parse(text(b.message_date)) || 0) - (Date.parse(text(a.message_date)) || 0) || Number(b.id) - Number(a.id));
  const newest = new Map<string, string>();
  const old: number[] = [];
  for (const row of pending) {
    if (partial.has(Number(row.message_log_id))) continue;
    const key = updateKey(row);
    const when = Date.parse(text(row.message_date));
    if (!Number.isFinite(when)) continue;
    if (newest.has(key) && newest.get(key) !== cairoDay(when)) old.push(Number(row.id));
    else newest.set(key, cairoDay(when));
  }
  for (let i = 0; i < old.length; i += 500) {
    fail((await db.from("wa_project_updates").update({ status: "superseded" }).in("id", old.slice(i, i + 500))).error);
  }
  return old.length;
}

// Bind local news approval to the exact proposal and source shown in this
// inbox. Never promote a generic project update to an offer by default.
async function attachNewsProofs(items: Json[]) {
  const news=items.filter(row=>row.status==="pending" && row.update_type==="other");
  for(const row of news)row.news_review=null;
  const fields=["summary_ar","headline_ar","details","project_id","project_name","developer",
    "message_date","message_log_id","source_group","valid_until"];
  for(const page of chunksOf(news,200)){
    const {data,error}=await db.rpc("wa_review_news",{p_ids:page.map(row=>row.id)});
    fail(error);
    const byId=new Map(((data??[]) as Json[]).map(value=>[text(value.id),value]));
    for(const row of page){
      const proof=byId.get(text(row.id));
      if(proof && fields.every(field=>row[field]===proof[field]) &&
         /^[a-f0-9]{64}$/.test(text(proof.fingerprint)))row.news_review=proof.fingerprint;
    }
  }
}

/** «تحديثات المشاريع»: the newest pending update per project + type, with the project's current values. */
async function updatesList(body: Json) {
  const imported = await importUpdates();
  await closeIgnored(await ignoredNames(), [], await unlinkedUpdates());
  await closeSiteHandled();
  const status = ["pending", "applied", "ignored"].includes(text(body.status)) ? text(body.status) : "pending";
  const { data, error } = await db.from("wa_project_updates").select(UPDATE_COLUMNS).eq("status", status)
    .order(status === "pending" ? "message_date" : "decided_at", { ascending: false }).limit(status === "pending" ? 2000 : 300);
  fail(error);
  // Launches, offers and price changes first (top priority, Dec 2026), newest first inside each half.
  const items: Json[] = ((data ?? []) as Json[]).map((row): Json => ({ ...row, hot: HOT_UPDATE_TYPES.includes(text(row.update_type)) }))
    .sort((a, b) => Number(b.hot) - Number(a.hot));
  if(localBrain)await attachNewsProofs(items);
  const ids = [...new Set(items.map((row) => text(row.project_id)).filter(Boolean))];
  const projects: Record<string, Json> = {};
  for (let i = 0; i < ids.length; i += 200) {
    const { data: rows, error: projectError } = await db.from("projects")
      .select("id,name,developer,slug,down_payment_text,installments_text,delivery_text,finishing").in("id", ids.slice(i, i + 200));
    fail(projectError);
    for (const row of (rows ?? []) as Json[]) projects[text(row.id)] = row;
  }
  const counts: Record<string, number> = {};
  for (const name of ["pending", "applied", "ignored", "superseded"]) {
    const { count } = await db.from("wa_project_updates").select("id", { count: "exact", head: true }).eq("status", name);
    counts[name] = count ?? 0;
  }
  return { items, projects, counts, imported };
}

/** Ahmed's own «website offers and updates» group: read at once by the API (wa-direct), published by Claude's site task. */
const SITE_STATUSES = ["site_new", "claude_site_done", "claude_site_skipped"];

/** Updates from the site group that Claude's site task already published (applied) or skipped (ignored). */
async function closeSiteHandled() {
  const { data: logs, error } = await db.from("wa_message_log").select("id,status").in("status", ["claude_site_done", "claude_site_skipped"])
    .gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString()).limit(2000);
  fail(error);
  const done = ((logs ?? []) as Json[]).filter((row) => text(row.status) === "claude_site_done").map((row) => Number(row.id));
  const skipped = ((logs ?? []) as Json[]).filter((row) => text(row.status) === "claude_site_skipped").map((row) => Number(row.id));
  const now = new Date().toISOString();
  for (let i = 0; i < done.length; i += 200) {
    fail((await db.from("wa_project_updates").update({ status: "applied", decided_at: now }).in("message_log_id", done.slice(i, i + 200)).eq("status", "pending")).error);
  }
  for (let i = 0; i < skipped.length; i += 200) {
    fail((await db.from("wa_project_updates").update({ status: "ignored", decided_at: now }).in("message_log_id", skipped.slice(i, i + 200)).eq("status", "pending")).error);
  }
}

// ---------- hourly WhatsApp summary (Dec 2026) ----------
// A fixed template (no AI): new urgent items with a red mark and their details, then the counts.
// Sent from the automation number (WAHA) to «Website offers and updates» only, and only when something changed.

const SITE_GROUP_NAME = /website\s*offers\s*(and|&)\s*updates/i;
const ADMIN_URL = "https://tycoons-inv.com/admin";
const SUMMARY_SEEN_KEY = "wa_summary_seen";
const SUMMARY_LAST_KEY = "wa_summary_last";
const UPDATE_LABELS_AR: Record<string, string> = { launch: "لانش", offer: "عرض", price_change: "تغيير أسعار" };

async function setting(key: string) {
  const { data, error } = await db.from("media_admin_settings").select("value").eq("key", key).maybeSingle();
  fail(error);
  return text(data?.value);
}

async function hourlySummary(force = false) {
  const [units, names] = await Promise.all([list({ status: "pending" }), namesList()]);
  const { data: hot, error: hotError } = await db.from("wa_project_updates").select("id,project_name,update_type,headline_ar,details,project_id")
    .eq("status", "pending").in("update_type", HOT_UPDATE_TYPES).order("message_date", { ascending: false }).limit(500);
  fail(hotError);
  // Urgent items, each with a stable key so it is announced once.
  const urgent: { key: string; line: string; detail: string }[] = [];
  for (const row of (hot ?? []) as Json[]) {
    urgent.push({ key: `u${row.id}`, line: `${UPDATE_LABELS_AR[text(row.update_type)] ?? "تحديث"} — ${text(row.project_name)}`, detail: text(row.headline_ar) || text(row.details).slice(0, 160) });
  }
  for (const raise of units.price_raises) {
    urgent.push({ key: `r${raise.group}|${Math.round(raise.diff * 100)}`, line: `زيادة أسعار — ${raise.project_name}${raise.phase ? ` ${raise.phase}` : ""} حوالي ${raise.diff > 0 ? "+" : ""}${Math.round(raise.diff * 100)}%`, detail: `${raise.types} نوع · ${raise.ids.length} وحدة · «وافق على الزيادة» في وحدات واتساب` });
  }
  const suspect = units.items.filter((row) => (units.doubts[String(row.id)] ?? []).includes("price_suspect"));
  for (const row of suspect) {
    const check = units.price_checks[String(row.id)];
    urgent.push({ key: `s${row.id}`, line: `سعر غالبًا غلط — ${text(row.project_name)} ${text(row.unit_type)}`, detail: check?.diff != null ? `${Math.round(check.diff * 100)}% عن سعر الموقع` : "" });
  }
  for (const card of names.names.filter((item) => item.urgent && item.units >= GATE_URGENT_UNITS)) {
    urgent.push({ key: `n${card.key}`, line: `اسم مشروع جديد — ${card.name}`, detail: `${card.units} وحدة مستنية · «بوابة المشاريع»` });
  }
  let seen: string[] = [];
  try { seen = JSON.parse((await setting(SUMMARY_SEEN_KEY)) || "[]"); } catch { seen = []; }
  const fresh = urgent.filter((item) => !seen.includes(item.key));
  const ready = units.items.filter((row) => !(units.doubts[String(row.id)] ?? []).length).length;
  const counts = { pending: units.items.length, ready, review: units.items.length - ready, names: names.totals.names, hot: (hot ?? []).length };
  const countsKey = JSON.stringify(counts);
  if (!force && !fresh.length && countsKey === (await setting(SUMMARY_LAST_KEY))) return { sent: false, reason: "nothing_new", counts };
  const lines: string[] = [];
  for (const item of fresh.slice(0, 15)) {
    lines.push(`🔴 *عاجلة* — ${item.line}`);
    if (item.detail) lines.push(item.detail);
    lines.push("");
  }
  if (fresh.length > 15) lines.push(`🔴 و${fresh.length - 15} حاجة عاجلة تانية`, "");
  lines.push(
    "عادي:",
    `• ${counts.pending} وحدة مستنية: ${counts.ready} جاهزة · ${counts.review} محتاجة مراجعة`,
    `• ${counts.names} اسم مشروع في «بوابة المشاريع»`,
    `• ${counts.hot} لانش/عرض/تغيير أسعار مستنيين`,
    "",
    ...(await claudeSpendLines().catch(() => [] as string[])),
    ADMIN_URL,
  );
  await sendToSiteGroup(lines.join("\n"));
  // Remember what was announced (only keys still open, so the list stays short).
  const open = new Set(urgent.map((item) => item.key));
  await setSetting(SUMMARY_SEEN_KEY, JSON.stringify([...new Set([...seen.filter((key) => open.has(key)), ...fresh.map((item) => item.key)])]));
  await setSetting(SUMMARY_LAST_KEY, countsKey);
  return { sent: true, urgent: fresh.length, counts };
}

// ---------- «تقرير الصبح» (4 Dec 2026, replaces the hourly summary) ----------
// One detailed message every morning, in sections, each number with a line that says what it means and what to do.
// No AI. Sent right before «مراجعة الصبح» (same cron), to «Website offers and updates» only.

const DAY_MS = 86_400_000;
const arDay = (date: Date) => date.toLocaleDateString("ar-EG-u-nu-latn", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Cairo" });

async function countRows(table: string, build: (query: any) => any) {
  const { count, error } = await build(db.from(table).select("id", { count: "exact", head: true }));
  fail(error);
  return count ?? 0;
}

async function dailyReport() {
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const [units, names] = await Promise.all([list({ status: "pending" }), namesList()]);

  // 1) What happened in the last 24 hours.
  const { data: logs, error: logError } = await db.from("wa_message_log").select("group_name").gte("created_at", since).limit(20000);
  fail(logError);
  const messages = (logs ?? []).length;
  const groups = new Set(((logs ?? []) as Json[]).map((row) => text(row.group_name)).filter(Boolean)).size;
  const newUnits = await countRows("wa_unit_inbox", (q) => q.gte("created_at", since));
  const publishedUnits = await countRows("wa_unit_inbox", (q) => q.eq("status", "approved").gte("decided_at", since));
  const newHot = await countRows("wa_project_updates", (q) => q.in("update_type", HOT_UPDATE_TYPES).gte("created_at", since));
  const commands = await countRows("wa_commands", (q) => q.gte("created_at", since));

  // 2) Urgent: waiting launches / offers / price changes, price raises, suspicious prices.
  const { data: hot, error: hotError } = await db.from("wa_project_updates").select("project_name,update_type,headline_ar,details")
    .eq("status", "pending").in("update_type", HOT_UPDATE_TYPES).order("message_date", { ascending: false }).limit(500);
  fail(hotError);
  const hotRows = (hot ?? []) as Json[];
  const byType = (type: string) => hotRows.filter((row) => text(row.update_type) === type).length;
  const suspect = units.items.filter((row) => (units.doubts[String(row.id)] ?? []).includes("price_suspect"));

  // 3) Units waiting.
  const ready = units.items.filter((row) => !(units.doubts[String(row.id)] ?? []).length);
  const readyByProject = new Map<string, number>();
  for (const row of ready) readyByProject.set(text(row.project_name), (readyByProject.get(text(row.project_name)) ?? 0) + 1);
  const topReady = [...readyByProject.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

  // 4) Project names gate.
  const urgentNames = names.names.filter((item) => item.urgent);
  const bigNames = [...names.names].sort((a, b) => b.units - a.units).slice(0, 3).filter((item) => item.units > 0);

  // 5) Offers on the site.
  const today = new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);
  const in7 = new Date(Date.now() + 2 * 3600_000 + 7 * DAY_MS).toISOString().slice(0, 10);
  const { data: offerRows, error: offerError } = await db.from("project_offers").select("kind,title_ar,valid_until,project_id").eq("active", true).limit(500);
  fail(offerError);
  const offers = (offerRows ?? []) as Json[];
  const live = offers.filter((row) => !row.valid_until || text(row.valid_until) >= today);
  const ending = live.filter((row) => row.valid_until && text(row.valid_until) <= in7);
  const expired = offers.length - live.length;
  const projectNames = new Map<string, string>();
  const offerProjectIds = [...new Set(ending.map((row) => text(row.project_id)).filter(Boolean))];
  if (offerProjectIds.length) {
    const { data: rows } = await db.from("projects").select("id,name").in("id", offerProjectIds);
    for (const row of (rows ?? []) as Json[]) projectNames.set(text(row.id), text(row.name));
  }

  // 6) Website leads.
  const { data: leadRows, error: leadError } = await db.from("website_leads").select("project_name,placement,crm_status").gte("created_at", since).limit(2000);
  fail(leadError);
  const leads = (leadRows ?? []) as Json[];
  const leadsSent = leads.filter((row) => text(row.crm_status) === "sent").length;
  const leadsFailed = leads.filter((row) => ["failed", "pending"].includes(text(row.crm_status))).length;
  const leadProjects = new Map<string, number>();
  for (const row of leads) if (text(row.project_name)) leadProjects.set(text(row.project_name), (leadProjects.get(text(row.project_name)) ?? 0) + 1);
  const topLeads = [...leadProjects.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

  const lines: string[] = [];
  lines.push(`📋 *تقرير الصبح — ${arDay(new Date())}*`, "الأرقام عن آخر 24 ساعة، وتحت كل رقم معناه والمطلوب.", "");

  lines.push("*1) اللي حصل امبارح*");
  lines.push(`• اتقرت ${messages} رسالة من ${groups} جروب.`, "  يعني السيستم شغال وبيلقط من الجروبات.");
  lines.push(`• اتلقطت ${newUnits} وحدة جديدة، ونزل منها على الموقع ${publishedUnits}.`);
  lines.push(`• اتلقط ${newHot} عرض أو طرح أو تغيير أسعار جديد.`);
  lines.push(`• بعتّ ${commands} أمر لـ claude في الجروب.`, "");

  lines.push("*2) العاجل اللي مستني قرارك*");
  if (!hotRows.length && !units.price_raises.length && !suspect.length) lines.push("• مفيش حاجة عاجلة النهارده.");
  else {
    lines.push(`• ${byType("launch")} طرح جديد، و${byType("offer")} عرض، و${byType("price_change")} تغيير أسعار مستنيين.`, "  يعني دي معلومات من المطورين لسه ما نزلتش على الموقع.");
    for (const row of hotRows.slice(0, 5)) lines.push(`  ◦ ${UPDATE_LABELS_AR[text(row.update_type)] ?? "تحديث"} ${text(row.project_name)}: ${text(row.headline_ar) || text(row.details).slice(0, 120)}`);
    if (units.price_raises.length) lines.push(`• ${units.price_raises.length} مشروع أسعاره زادت في الجروبات عن الموقع.`, "  يعني الموقع بيعرض أسعار أقل من الحقيقة، ومحتاج «وافق على الزيادة» في وحدات واتساب.");
    if (suspect.length) lines.push(`• ${suspect.length} وحدة سعرها غالبًا مكتوب غلط.`, "  يعني الرقم بعيد جدًا عن أسعار نفس المشروع، فمش هتنزل غير لما تراجعها.");
  }
  lines.push("");

  lines.push("*3) الوحدات المستنية*");
  lines.push(`• ${units.items.length} وحدة مستنية: ${ready.length} جاهزة تنزل، و${units.items.length - ready.length} محتاجة مراجعة.`, "  الجاهزة يعني بياناتها كاملة ومشروعها معروف، والباقي ناقصه سعر أو مساحة أو مشروع.");
  if (topReady.length) lines.push(`• أكتر مشاريع فيها وحدات جاهزة: ${topReady.map(([name, n]) => `${name} (${n})`).join("، ")}.`);
  lines.push("");

  lines.push("*4) أسماء مشاريع مش مربوطة بالموقع*");
  lines.push(`• ${names.totals.names} اسم، منهم ${urgentNames.length} عاجل.`, "  يعني الجروبات بتتكلم عن مشاريع لسه مالهاش صفحة، أو مكتوبة باسم مختلف عن الموقع.");
  if (bigNames.length) lines.push(`• أكتر أسماء فيها وحدات: ${bigNames.map((item) => `${item.name} (${item.units} وحدة)`).join("، ")}.`);
  lines.push("");

  lines.push("*5) العروض على الموقع*");
  lines.push(`• ${live.length} عرض وطرح ظاهرين دلوقتي على https://tycoons-inv.com/offers-and-launches`);
  if (ending.length) lines.push(`• بيخلصوا خلال أسبوع: ${ending.map((row) => `${projectNames.get(text(row.project_id)) || "مشروع"} (${text(row.valid_until)})`).join("، ")}.`, "  يعني ده وقت تبلّغ العملاء المهتمين قبل ما العرض يقف.");
  if (expired) lines.push(`• ${expired} عرض خلص ميعاده واختفى من الموقع لوحده.`);
  lines.push("");

  lines.push("*6) العملاء من الموقع*");
  lines.push(`• ${leads.length} عميل سابوا اسمهم ورقمهم، اتبعت منهم ${leadsSent} على 8X CRM.`);
  if (leadsFailed) lines.push(`• ⚠️ ${leadsFailed} لسه ما وصلوش الـ CRM.`, "  السيستم بيحاول يبعتهم تاني كل ربع ساعة. لو الرقم ده فضل موجود بكرة، يبقى فيه مشكلة في الربط.");
  if (topLeads.length) lines.push(`• أكتر مشاريع جابت عملاء: ${topLeads.map(([name, n]) => `${name} (${n})`).join("، ")}.`);
  lines.push("");

  lines.push(...(await claudeSpendLines().catch(() => [] as string[])));

  lines.push("*المطلوب منك النهارده*");
  lines.push("• بعد الرسالة دي هتجيلك «مراجعة الصبح» بقرارات مترقّمة. رد عليها بـ claude نفذ والأرقام اللي موافق عليها.");
  if (leadsFailed) lines.push("• بص على العملاء اللي ما وصلوش الـ CRM في الأدمن.");
  lines.push("", ADMIN_URL);

  await sendToSiteGroup(lines.join("\n"));
  return { sent: true, messages, newUnits, hot: hotRows.length, leads: leads.length };
}

/** WAHA sendText from the automation number, to «Website offers and updates» only (never another group). */
async function sendToSiteGroup(message: string) {
  const { data: groups, error } = await db.from("wa_groups").select("group_id,name").limit(1000);
  fail(error);
  const site = ((groups ?? []) as Json[]).find((group) => SITE_GROUP_NAME.test(text(group.name)));
  if (!site) throw new HttpError(404, "site_group_not_found");
  const base = (await setting("wa_waha_base_url")).replace(/\/+$/, "");
  const key = await setting("wa_waha_key");
  if (!/^https?:\/\//i.test(base) || !key) throw new HttpError(500, "waha_not_configured");
  const response = await fetch(`${base}/api/sendText`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Api-Key": key },
    body: JSON.stringify({ session: "default", chatId: text(site.group_id), text: message }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new HttpError(502, `waha_send_failed:${response.status}`);
}

// ---------- «مراجعة الصبح» (Dec 2026) ----------
// Every morning the site group gets up to 10 numbered decisions ready to take (urgent offers / launches of site
// projects, names that look like a site project, projects with ready units). Ahmed answers "claude نفذ 1 3" (or
// "claude نفذ الكل"); wa-direct runs each chosen item with the Admin MCP tool stored here, with no AI. Before that,
// a name whose suggested site project is a phase of the same developer is linked by itself (listed in the message).

const REVIEW_MAX = { offers: 4, names: 3, units: 3 };

async function ownerUser(): Promise<AdminUser> {
  const { data, error } = await db.from("admin_users").select("id,role,display_name").eq("role", "owner").eq("active", true).limit(1).maybeSingle();
  fail(error);
  if (!data) throw new HttpError(500, "owner_missing");
  return data as AdminUser;
}

const sameDeveloper = (a: unknown, b: unknown) => {
  const x = norm(a), y = norm(b);
  return Boolean(x && y && (x.includes(y) || y.includes(x)));
};

async function morningReview() {
  const owner = await ownerUser();
  const projects = await allProjects();
  const byId = new Map(projects.map((project) => [project.id, project]));
  const cairo = new Date(Date.now() + 2 * 3600_000);
  const batch = cairo.toISOString().slice(0, 10);
  const today = batch;

  // 1) Safe links: the name starts with a site project's name of the same developer ("Taj City - X" -> "Taj City - X").
  let names = await namesList();
  const autoLinked: string[] = [];
  for (const row of names.names) {
    const suggestion = row.suggestion;
    const project = suggestion ? byId.get(suggestion.project_id) : undefined;
    if (!suggestion || suggestion.kind !== "phase" || !project || !sameDeveloper(row.developer, project.developer)) continue;
    try {
      await nameDecide(owner, { key: row.key, decision: "link", project_id: project.id });
      autoLinked.push(`${row.name} ← ${project.name}`);
    } catch (error) {
      console.error("morning auto link", row.key, error);
    }
    if (autoLinked.length >= 20) break;
  }
  if (autoLinked.length) names = await namesList();

  const items: { kind: string; label: string; tool: string; args: Json }[] = [];

  // 2) Urgent offers / launches of site projects, newest first, not expired.
  const { data: hot, error: hotError } = await db.from("wa_project_updates").select(UPDATE_COLUMNS).eq("status", "pending")
    .in("update_type", ["offer", "launch"]).not("project_id", "is", null).order("message_date", { ascending: false }).limit(40);
  fail(hotError);
  const seenHot = new Set<string>();
  for (const row of (hot ?? []) as Json[]) {
    const until = text(row.valid_until);
    if (/^\d{4}-\d{2}-\d{2}$/.test(until) && until < today) continue;
    const key = `${row.project_id}|${row.update_type}`;
    if (seenHot.has(key)) continue;
    seenHot.add(key);
    const project = byId.get(text(row.project_id));
    const headline = text(row.headline_ar) || text(row.details).slice(0, 120);
    if (!project || !headline) continue;
    items.push({
      kind: "offer",
      label: `${text(row.update_type) === "launch" ? "🚀 لانش" : "🏷️ عرض"} ${project.name}: ${headline}`,
      tool: "whatsapp_update_apply",
      args: { id: Number(row.id), offer: { title_ar: headline.slice(0, 200), body_ar: text(row.summary_ar).slice(0, 1200), ...( /^\d{4}-\d{2}-\d{2}$/.test(until) ? { valid_until: until } : {}) } },
    });
    if (items.filter((item) => item.kind === "offer").length >= REVIEW_MAX.offers) break;
  }

  // 3) Names that look like a site project (one link each), urgent first.
  for (const row of names.names) {
    if (!row.suggestion) continue;
    const project = byId.get(row.suggestion.project_id);
    if (!project) continue;
    items.push({
      kind: "name",
      label: `🔗 «${row.name}»${row.developer ? ` (${row.developer})` : ""}${row.units ? ` — ${row.units} وحدة` : ""} هو ${project.name}؟`,
      tool: "project_name_decide",
      args: { key: row.key, decision: "link", project: project.id },
    });
    if (items.filter((item) => item.kind === "name").length >= REVIEW_MAX.names) break;
  }

  // 4) Projects with the most ready units (complete, no doubts).
  const units = await list({ status: "pending" });
  const ready = new Map<string, { name: string; ids: number[] }>();
  for (const row of units.items as Json[]) {
    if ((units.doubts[String(row.id)] ?? []).length || !text(row.project_id)) continue;
    const entry = ready.get(text(row.project_id)) ?? { name: byId.get(text(row.project_id))?.name || text(row.project_name), ids: [] };
    entry.ids.push(Number(row.id));
    ready.set(text(row.project_id), entry);
  }
  for (const entry of [...ready.values()].sort((a, b) => b.ids.length - a.ids.length).slice(0, REVIEW_MAX.units)) {
    items.push({ kind: "units", label: `🏠 نزّل ${entry.ids.length} وحدة جاهزة في ${entry.name}`, tool: "whatsapp_units_approve", args: { ids: entry.ids.slice(0, 200) } });
  }

  // Older open items expire; today's list replaces them.
  fail((await db.from("wa_review_items").update({ status: "expired" }).eq("status", "open")).error);
  if (items.length) {
    fail((await db.from("wa_review_items").insert(items.map((item, index) => ({ batch, n: index + 1, ...item })))).error);
  }

  const lines = [`🗓️ *مراجعة الصبح* — ${items.length ? `${items.length} قرار جاهز` : "مفيش قرارات جاهزة النهارده"}`, ""];
  items.forEach((item, index) => lines.push(`${index + 1}) ${item.label}`));
  if (items.length) lines.push("", "رد بـ: *claude نفذ 1 3 4*  أو  *claude نفذ الكل*", "(اللي مش هتختاره بيفضل زي ما هو)");
  if (autoLinked.length) lines.push("", `✅ اتربطوا لوحدهم (مرحلة لنفس المطوّر): ${autoLinked.slice(0, 8).join("، ")}${autoLinked.length > 8 ? ` و${autoLinked.length - 8} تانيين` : ""}`);
  lines.push("", ADMIN_URL);
  await sendToSiteGroup(lines.join("\n"));
  return { sent: true, items: items.length, auto_linked: autoLinked.length };
}

/** Sum of Claude spend since a time, from every usage log (SQL function claude_spend). */
async function claudeSpendSince(since: string) {
  const { data, error } = await db.rpc("claude_spend", { since });
  fail(error);
  return ((data ?? []) as Json[]).reduce((sum, row) => sum + (Number(row.cost_usd) || 0), 0);
}

/**
 * «صرف Claude» lines for the hourly summary (Dec 2026): today and this month (Cairo time) from our own logs, and
 * the balance left = the balance read from the Claude Console (settings claude_balance_usd / claude_balance_as_of)
 * minus what we logged since then. Our logs are close to the bill, not the bill itself, so it says «تقريبًا».
 */
async function claudeSpendLines() {
  const cairo = new Date(Date.now() + 2 * 3600_000);
  const day = new Date(Date.UTC(cairo.getUTCFullYear(), cairo.getUTCMonth(), cairo.getUTCDate()) - 2 * 3600_000).toISOString();
  const month = new Date(Date.UTC(cairo.getUTCFullYear(), cairo.getUTCMonth(), 1) - 2 * 3600_000).toISOString();
  const [today, thisMonth] = await Promise.all([claudeSpendSince(day), claudeSpendSince(month)]);
  const balance = Number(await setting("claude_balance_usd"));
  const asOf = await setting("claude_balance_as_of");
  const left = balance > 0 && asOf ? balance - (await claudeSpendSince(asOf)) : null;
  const daysLeft = new Date(Date.UTC(cairo.getUTCFullYear(), cairo.getUTCMonth() + 1, 0)).getUTCDate() - cairo.getUTCDate() + 1;
  const usd = (value: number) => `$${value.toFixed(2)}`;
  return [
    "*7) صرف Claude*",
    `• النهارده ${usd(today)} · الشهر ده ${usd(thisMonth)}`,
    ...(left !== null ? [`• الرصيد تقريبًا ${usd(left)} · يكفّي ${usd(Math.max(left, 0) / daysLeft)} في اليوم لآخر الشهر`, "  يعني لو الصرف في اليوم عدّى الرقم ده، الرصيد مش هيكمّل لآخر الشهر."] : []),
    "",
  ];
}

/** Waiting launches / offers / price changes (for «شغلك النهارده»). */
async function hotUpdatesCount() {
  const { count, error } = await db.from("wa_project_updates").select("id", { count: "exact", head: true }).eq("status", "pending").in("update_type", HOT_UPDATE_TYPES);
  fail(error);
  return count ?? 0;
}

async function loadUpdate(id: unknown) {
  const { data, error } = await db.from("wa_project_updates").select(UPDATE_COLUMNS).eq("id", Number(id)).maybeSingle();
  fail(error);
  if (!data) throw new HttpError(404, "update_not_found");
  return data as Json;
}

/** Links an update (and every pending update with the same WhatsApp name) to a site project and remembers the name. */
async function updatesLink(user: AdminUser, body: Json) {
  const row = await loadUpdate(body.id);
  const projectId = text(body.project_id);
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw new HttpError(400, "project_id_invalid");
  const { data: project } = await db.from("projects").select("id").eq("id", projectId).maybeSingle();
  if (!project) throw new HttpError(404, "project_not_found");
  const key = aliasKey(row.project_name);
  const { data: same, error } = await db.from("wa_project_updates").select("id,project_name").eq("status", "pending").is("project_id", null).limit(5000);
  fail(error);
  const ids = NO_NAME_KEYS.has(key) ? [Number(row.id)]
    : [...new Set([Number(row.id), ...((same ?? []) as Json[]).filter((item) => aliasKey(item.project_name) === key).map((item) => Number(item.id))])];
  fail((await db.from("wa_project_updates").update({ project_id: projectId }).in("id", ids)).error);
  const remembered = NO_NAME_KEYS.has(key) ? false : await rememberAlias(row.project_name, projectId, user.id);
  await supersedeOld();
  return { ok: true, linked: ids.length, remembered };
}

/**
 * «طبّق على المشروع»: the update's stated payment / delivery / finishing (as edited by the admin) become the
 * project's, through admin_apply_ops "project_update" (logged in admin_change_requests). An update with
 * nothing to change on the page (offer, launch, price change) is just marked as seen.
 */
async function updatesApply(user: AdminUser, body: Json) {
  if(localBrain && (user.role!=="owner" || body.auto===true))throw new HttpError(403,"individual_owner_review_required");
  const row = await loadUpdate(body.id);
  if (text(row.status) !== "pending") throw new HttpError(409, "already_decided");
  if(localBrain && (row.update_type==="other" || body.news_review!==undefined)) {
    if(row.update_type!=="other" || !/^[a-f0-9]{64}$/.test(text(body.news_review)) || body.offer ||
       Object.keys(body.values??{}).length)throw new HttpError(409,"news_review_required");
    const {data,error}=await db.rpc("wa_apply_reviewed_news",{
      p_update:row.id,p_actor:user.id,p_fingerprint:body.news_review});
    if(error || !data?.fact)throw new HttpError(409,"news_source_changed");
    return {ok:true,changed:[],offer:null,reviewed_news:true};
  }
  const projectId = text(row.project_id);
  if (!projectId) throw new HttpError(400, "project_required");
  const { data: project, error } = await db.from("projects").select("id,name,down_payment_text,installments_text,delivery_text,finishing").eq("id", projectId).maybeSingle();
  fail(error);
  if (!project) throw new HttpError(404, "project_not_found");
  const edits = (body.values && typeof body.values === "object" ? body.values : {}) as Json;
  const values: Json = {};
  const temporary = text(row.valid_until) || text((body.offer as Json)?.valid_until) || row.update_type === "offer";
  if (temporary && (!body.offer || typeof body.offer !== "object" || !OFFER_KINDS.includes(text(row.update_type)))) {
    throw new HttpError(409, "offer_required");
  }
  const expiry = text((body.offer as Json)?.valid_until);
  if ((expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) || (text(row.valid_until) && text(row.valid_until) !== expiry)) {
    throw new HttpError(409, "offer_expiry_mismatch");
  }
  for (const field of UPDATE_FIELDS) {
    if (temporary) continue;
    const value = (field in edits ? text(edits[field]) : text(row[field])).slice(0, 200);
    // Only what the update states changes; an empty field keeps the project's current value.
    if (value && value !== text(project[field])) values[field] = value;
  }
  const now = new Date().toISOString();
  let result: unknown = null;
  if (Object.keys(values).length) {
    const ops = [{ op: "project_update", id: projectId, values }];
    const applied = await db.rpc("admin_apply_ops", { ops });
    if (applied.error) throw new HttpError(409, `apply_failed:${applied.error.message}`);
    result = applied.data;
    const current = project as Json;
    const before = Object.fromEntries(Object.keys(values).map((field) => [field, current[field] ?? null]));
    await db.from("admin_change_requests").insert({
      entity: "project", action: "update", target_id: projectId, project_id: projectId,
      summary: `واتساب (${text(row.source_group) || "جروب"}): تحديث ${text(project.name)} — ${Object.keys(values).join(", ")}`,
      ops, before, created_by: user.id, status: "approved", reviewed_by: user.id, reviewed_at: now, result,
    }).then(() => undefined, () => undefined);
  }
  // «انشر على الموقع»: an offer / launch / price change becomes the project's live offer of that kind.
  let offer: Json | null = null;
  if (body.offer && typeof body.offer === "object" && OFFER_KINDS.includes(text(row.update_type))) {
    offer = await publishOffer(user, projectId, text(row.update_type), body.offer as Json, Number(row.id));
  }
  fail((await db.from("wa_project_updates").update({ status: "applied", decided_by: user.id, decided_at: now }).eq("id", Number(row.id))).error);
  return { ok: true, changed: Object.keys(values), result, offer };
}


/** Cleans the admin's offer text; a valid end date (YYYY-MM-DD) is kept, anything else means "until replaced". */
function offerValues(input: Json) {
  const title = text(input.title_ar).replace(/\s+/g, " ").slice(0, 200);
  if (title.length < 3) throw new HttpError(400, "offer_title_required");
  const body = text(input.body_ar).replace(/[ \t]+/g, " ").slice(0, 1200);
  const until = text(input.valid_until);
  return { title_ar: title, body_ar: body || null, valid_until: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : null };
}

/** Publishes an offer line on the project; the previous live offer of the same kind is retired (one per kind). */
async function publishOffer(user: AdminUser, projectId: string, kind: string, input: Json, updateId: number | null) {
  const values = offerValues(input);
  fail((await db.from("project_offers").update({ active: false, updated_at: new Date().toISOString() })
    .eq("project_id", projectId).eq("kind", kind).eq("active", true)).error);
  const { data, error } = await db.from("project_offers")
    .insert({ project_id: projectId, kind, update_id: updateId, created_by: user.id, ...values }).select(OFFER_COLUMNS).single();
  fail(error);
  return data as Json;
}

/** «العروض المنشورة»: every live offer with its project's name and page. */
async function offersList() {
  const { data, error } = await db.from("project_offers").select(OFFER_COLUMNS).eq("active", true).order("created_at", { ascending: false }).limit(1000);
  fail(error);
  const offers = (data ?? []) as Json[];
  const ids = [...new Set(offers.map((row) => text(row.project_id)))];
  const projects: Record<string, Json> = {};
  for (let i = 0; i < ids.length; i += 200) {
    const { data: rows, error: projectError } = await db.from("projects").select("id,name,developer,slug").in("id", ids.slice(i, i + 200));
    fail(projectError);
    for (const row of (rows ?? []) as Json[]) projects[text(row.id)] = row;
  }
  return { offers, projects };
}

/** Edits a live offer's wording / end date by hand. */
async function offersSave(body: Json) {
  const values = offerValues(body);
  const { data, error } = await db.from("project_offers").update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", Number(body.id)).eq("active", true).select(OFFER_COLUMNS).maybeSingle();
  fail(error);
  if (!data) throw new HttpError(404, "offer_not_found");
  return { ok: true, offer: data };
}

/** Takes an offer off the site. */
async function offersRemove(body: Json) {
  const { data, error } = await db.from("project_offers").update({ active: false, updated_at: new Date().toISOString() })
    .eq("id", Number(body.id)).eq("active", true).select("id");
  fail(error);
  return { ok: true, removed: data?.length ?? 0 };
}

/** «تجاهل»: the updates stay in the history but change nothing. */
async function updatesIgnore(user: AdminUser, body: Json) {
  const ids = (Array.isArray(body.ids) ? body.ids : [body.id]).map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 500);
  if (!ids.length) throw new HttpError(400, "ids_required");
  const { data, error } = await db.from("wa_project_updates").update({ status: "ignored", decided_by: user.id, decided_at: new Date().toISOString() })
    .in("id", ids).eq("status", "pending").select("id");
  fail(error);
  return { ok: true, ignored: data?.length ?? 0 };
}

// ---------- «معلومات البيع» (sales_facts) ----------
// Every selling point Sara may say, one row each. Nothing is deleted: «خلصت» marks it expired and it
// stays for articles. Sara's file is generated by public.sales_essentials_md() from the active rows.

const FACT_CATEGORIES = ["urgency", "offer", "eoi", "track_record", "price_history", "rental", "comparison", "customer_story"];
const FACT_STATUSES = ["active", "expired", "needs_confirmation", "rejected"];
const FACT_SOURCES = ["whatsapp", "web", "inventory", "owner", "research"];
const FACT_COLUMNS = "id,category,kind,project_id,project_name,developer,area_group,statement_ar,details,numbers,source_type,source_label,source_urls,source_date,update_id,valid_until,status,note,created_at,updated_at,reviewed_at";

async function factsList(body: Json) {
  let query = db.from("sales_facts").select(FACT_COLUMNS).order("updated_at", { ascending: false }).limit(2000);
  if (FACT_STATUSES.includes(text(body.status))) query = query.eq("status", text(body.status));
  if (FACT_CATEGORIES.includes(text(body.category))) query = query.eq("category", text(body.category));
  const { data, error } = await query;
  fail(error);
  const { data: counts, error: countError } = await db.rpc("sales_facts_counts");
  fail(countError);
  return { facts: data ?? [], counts: counts ?? {} };
}

function factDate(value: unknown): string | null {
  const v = text(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

/** Adds a fact (no id) or edits one (id). The owner's own lines are 'owner' facts. */
async function factsSave(user: AdminUser, body: Json) {
  const category = text(body.category);
  if (!FACT_CATEGORIES.includes(category)) throw new HttpError(400, "category_invalid");
  const statement = text(body.statement_ar).replace(/\s+/g, " ").trim();
  if (statement.length < 3 || statement.length > 1500) throw new HttpError(400, "statement_required");
  const status = FACT_STATUSES.includes(text(body.status)) ? text(body.status) : "active";
  const sourceType = FACT_SOURCES.includes(text(body.source_type)) ? text(body.source_type) : "owner";
  const urls = (Array.isArray(body.source_urls) ? body.source_urls : text(body.source_urls).split(/\s+/))
    .map((u) => text(u)).filter((u) => /^https?:\/\/\S+$/i.test(u)).slice(0, 10);
  let projectId: string | null = text(body.project_id) || null;
  let projectName = text(body.project_name).slice(0, 200) || null;
  let areaGroup: string | null = null;
  let developer = text(body.developer).slice(0, 200) || null;
  if (projectId) {
    const { data: project, error } = await db.from("projects").select("id,name,developer,area_group").eq("id", projectId).maybeSingle();
    fail(error);
    if (!project) throw new HttpError(404, "project_not_found");
    projectName = text(project.name); areaGroup = text(project.area_group) || null; developer = developer || text(project.developer) || null;
  }
  const now = new Date().toISOString();
  const values: Json = {
    category, kind: text(body.kind).slice(0, 40) || null, project_id: projectId, project_name: projectName, developer, area_group: areaGroup,
    statement_ar: statement, details: text(body.details).slice(0, 4000) || null, source_type: sourceType,
    source_label: text(body.source_label).slice(0, 300) || null, source_urls: urls, source_date: factDate(body.source_date),
    valid_until: factDate(body.valid_until), status, note: text(body.note).slice(0, 1000) || null,
    updated_at: now, reviewed_by: user.id, reviewed_at: now,
  };
  const id = Number(body.id);
  if (id > 0) {
    const { data, error } = await db.from("sales_facts").update(values).eq("id", id).select(FACT_COLUMNS).maybeSingle();
    fail(error);
    if (!data) throw new HttpError(404, "fact_not_found");
    return { ok: true, fact: data };
  }
  const { data, error } = await db.from("sales_facts").insert({ ...values, created_by: user.id }).select(FACT_COLUMNS).single();
  fail(error);
  return { ok: true, fact: data };
}

/** «خلصت» / «شغالة» / «محتاجة تأكيد» / «مرفوضة» for one or many facts. */
async function factsStatus(user: AdminUser, body: Json) {
  const status = text(body.status);
  if (!FACT_STATUSES.includes(status)) throw new HttpError(400, "status_invalid");
  const ids = (Array.isArray(body.ids) ? body.ids : [body.id]).map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 500);
  if (!ids.length) throw new HttpError(400, "ids_required");
  const now = new Date().toISOString();
  const { data, error } = await db.from("sales_facts").update({ status, updated_at: now, reviewed_by: user.id, reviewed_at: now }).in("id", ids).select("id");
  fail(error);
  return { ok: true, changed: data?.length ?? 0 };
}

async function saraFile() {
  const { data, error } = await db.rpc("sales_essentials_md");
  fail(error);
  return text(data);
}

async function researchRun() {
  const settings = await researchSettings();
  if (settings.mode === "off") return { skipped: "off" };
  const last = settings.last_run ? Date.parse(settings.last_run) : 0;
  if (Date.now() - last < MODE_DEFAULTS[settings.mode].everyMs) return { skipped: "not_yet", mode: settings.mode };
  const left = Math.max(0, settings.cap - settings.used_today);
  if (!left) return { skipped: "daily_cap", mode: settings.mode, cap: settings.cap };
  // 13 Dec 2026: the WhatsApp work shares one daily Claude cap with the reader; past it, nothing is researched today.
  if (!withinDailyCap(await waSpentToday(), await setting("wa_reader_daily_cap"))) return { skipped: "claude_daily_cap", mode: settings.mode };
  await setSetting("wa_research_last_run", new Date().toISOString());
  // 13 Dec 2026: web research happens once per project, after the admin approved its name in «بوابة المشاريع»
  // (the draft's name is confirmed). The automatic web checks of every unit and every new name (966 searches in
  // six days of November) run only when the admin sets wa_research_scope = "all".
  const everything = (await setting("wa_research_scope")) === "all";
  // Developer and project name first, so the grouping below already sees them.
  const units = everything ? await resolveUnitDoubts(UNIT_CHECKS_PER_RUN) : { checks: 0, developers: 0, projects: 0, filled: 0 };
  const grouped = everything ? await groupNewNames() : { buckets: 0, drafts_created: 0, linked: 0, web_checks: 0 };
  const rechecked = everything ? await recheckUnsureDrafts(GROUP_CHECKS_PER_RUN - grouped.web_checks) : 0;
  const { data, error } = await db.from("wa_project_drafts").select(DRAFT_COLUMNS).eq("status", "researching").order("created_at", { ascending: true }).limit(everything ? Math.min(RESEARCH_PER_RUN, left) : 200);
  fail(error);
  const waiting = ((data ?? []) as Json[]).filter((draft) => everything || ((draft.confirmed as unknown[]) ?? []).map(text).includes("name")).slice(0, Math.min(RESEARCH_PER_RUN, left));
  const researched = [];
  for (const draft of waiting) researched.push(await researchDraft(draft));
  return { mode: settings.mode, scope: everything ? "all" : "approved_names", units, ...grouped, rechecked, researched };
}

async function loadDraft(id: unknown) {
  const { data, error } = await db.from("wa_project_drafts").select(DRAFT_COLUMNS).eq("id", text(id)).maybeSingle();
  fail(error);
  if (!data) throw new HttpError(404, "draft_not_found");
  return data as Json;
}

/** The admin edits a draft's facts: every field sent counts as confirmed (no 2 sources needed). */
async function draftSave(user: AdminUser, body: Json) {
  const draft = await loadDraft(body.id);
  if (!ACTIVE_DRAFT.includes(text(draft.status))) throw new HttpError(409, "draft_closed");
  const input = (body.values ?? {}) as Json;
  const values: Json = {};
  const confirmed = new Set(((draft.confirmed as string[]) ?? []).map(text));
  for (const field of DRAFT_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(input, field)) continue;
    const value = text(input[field]).slice(0, field === "description" ? 600 : 200);
    if (field === "area_group" && value && !AREA_GROUPS.includes(value)) throw new HttpError(400, "area_group_invalid");
    if (field === "name" && !value) throw new HttpError(400, "name_required");
    values[field] = value || null;
    confirmed.add(field);
  }
  for (const field of (Array.isArray(body.confirm) ? body.confirm : []).map(text)) if ((DRAFT_FIELDS as readonly string[]).includes(field)) confirmed.add(field);
  const merged = { ...draft, ...values, confirmed: [...confirmed] };
  const state = draftState(merged);
  const now = new Date().toISOString();
  const { data, error } = await db.from("wa_project_drafts").update({ ...values, confirmed: [...confirmed], doubts: state.doubts, status: state.status, decided_by: user.id, updated_at: now })
    .eq("id", text(draft.id)).select(DRAFT_COLUMNS).single();
  fail(error);
  // A new name means new spellings join it.
  if (values.name) await db.from("wa_project_drafts").update({ wa_keys: [...new Set([...((draft.wa_keys as string[]) ?? []), projectKey(values.name)].filter(Boolean))] }).eq("id", text(draft.id));
  return { draft: data };
}

/** Not a real project (or not ours to sell): the draft closes and its units go back to «محتاج مراجعة» without it. */
async function draftReject(user: AdminUser, body: Json) {
  const draft = await loadDraft(body.id);
  const now = new Date().toISOString();
  fail((await db.from("wa_project_drafts").update({ status: "rejected", decided_by: user.id, updated_at: now }).eq("id", text(draft.id))).error);
  fail((await db.from("wa_unit_inbox").update({ draft_id: null, updated_at: now }).eq("draft_id", text(draft.id)).eq("status", "pending")).error);
  return { ok: true };
}

/** «ابحث تاني»: the draft is researched again now (the admin's confirmed fields stay). */
async function draftResearch(body: Json) {
  const draft = await loadDraft(body.id);
  if (!ACTIVE_DRAFT.includes(text(draft.status))) throw new HttpError(409, "draft_closed");
  return { result: await researchDraft(draft), draft: await loadDraft(body.id) };
}

// ---------- «انشر»: a new project goes on the site ----------

const slugify = (value: unknown) =>
  text(value).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

async function uniqueSlug(base: string) {
  const root = base || "project";
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = attempt ? `${root}-${attempt + 1}` : root;
    const { data } = await db.from("projects").select("id").eq("slug", candidate).limit(1);
    if (!data?.length) return candidate;
  }
  return `${root}-${Date.now().toString(36)}`;
}

/** The developer's name as public.developers writes it; a developer the site does not know yet is added (same as the admin's new project form). */
async function siteDeveloper(name: string): Promise<string> {
  const developers = await allDevelopers();
  const known = canonicalDeveloper(name, developers);
  if (known) return known;
  const key = slugify(name);
  const bySlug = (await db.from("developers").select("name").eq("slug", key).maybeSingle()).data;
  if (bySlug?.name) return text(bySlug.name);
  fail((await db.from("developers").insert({ slug: key, name, aliases: [name] })).error);
  return name;
}

/**
 * «وافق على الاسم وانشر» on a ready new project: creates the project on the site (same fields and texts as the admin's
 * new-project form), links every pending unit of it, and approves the units that are ready (the others
 * stay in «محتاج مراجعة» under the project). The article is written next by the admin page with the
 * site's writing tool. If the project already exists on the site (same name and developer), the units
 * join it and nothing new is created.
 */
async function publishDraft(user: AdminUser, body: Json) {
  const draft = await loadDraft(body.id);
  if (text(draft.status) !== "ready") throw new HttpError(409, "draft_not_ready");
  const name = text(draft.name).slice(0, 200);
  const developer = await siteDeveloper(text(draft.developer));
  const areaGroup = text(draft.area_group);
  const subArea = text(draft.sub_area).slice(0, 120) || null;
  const location = text(draft.location).slice(0, 200) || (subArea ? `${subArea}, ${areaGroup}` : areaGroup);
  const now = new Date().toISOString();

  let projectId = "";
  let slug = "";
  let created = false;
  const { data: twins } = await db.from("projects").select("id,slug").ilike("name", name).ilike("developer", developer).limit(1);
  if (twins?.length) {
    projectId = text(twins[0].id);
    slug = text(twins[0].slug);
  } else {
    slug = await uniqueSlug(`${slugify(name)}--${slugify(developer)}`);
    const year = new Date().getFullYear();
    const row: Json = {
      name, developer, location, area_group: areaGroup, sub_area: subArea,
      finishing: text(draft.finishing).slice(0, 300) || null,
      slug, status: "available",
      description: text(draft.description) || `${name} من ${developer} في ${location}. تعرض الصفحة أحدث الوحدات والأسعار المسجلة لدى Tycoons مع ضرورة تأكيد التوفر وقت الطلب.`,
      hero_text: `اعرف أسعار ومساحات ${name} وخطط السداد والوحدات المتاحة في ${location}.`,
      seo_title: `${name} | الأسعار وخطط السداد ${year}`,
      seo_description: `تعرف على أسعار ${name} في ${year}، الوحدات والمساحات المتاحة، المقدم وخطط السداد والاستلام. مشروع من ${developer} في ${location}.`,
    };
    const ops: Json[] = [{ op: "project_create", values: row }];
    const { data: result, error } = await db.rpc("admin_apply_ops", { ops });
    if (error) throw new HttpError(409, `apply_failed:${error.message}`);
    projectId = text(((result as Json)?.created_ids as unknown[] | undefined)?.[0]);
    created = true;
    // Payment plan and delivery are project-level texts too (only the trusted ones).
    const sources = (draft.sources ?? {}) as Record<string, unknown>;
    const confirmed = new Set(((draft.confirmed as string[]) ?? []).map(text));
    const plan: Json = {};
    for (const field of ["down_payment_text", "installments_text", "delivery_text"]) {
      if (text(draft[field]) && (confirmed.has(field) || (Array.isArray(sources[field]) && (sources[field] as unknown[]).length >= 2))) plan[field] = text(draft[field]);
    }
    if (Object.keys(plan).length) ops.push({ op: "project_update", id: projectId, values: plan });
    if (Object.keys(plan).length) fail((await db.rpc("admin_apply_ops", { ops: [ops[1]] })).error);
    await db.from("admin_change_requests").insert({
      entity: "project", action: "create", target_id: projectId, project_id: projectId,
      summary: `مشروع جديد من واتساب: ${name} — ${developer} (${location})`,
      ops, before: null, created_by: user.id, status: "approved", reviewed_by: user.id, reviewed_at: now, result,
    }).then(() => undefined, () => undefined);
  }

  fail((await db.from("wa_project_drafts").update({ status: "published", project_id: projectId, published_at: now, decided_by: user.id, updated_at: now }).eq("id", text(draft.id))).error);
  // The WhatsApp spellings now point at the site project (later units link by themselves).
  const { data: spellings } = await db.from("wa_unit_inbox").select("project_name").eq("draft_id", text(draft.id)).limit(2000);
  for (const spelling of new Set(((spellings ?? []) as Json[]).map((row) => text(row.project_name)).filter(Boolean))) {
    await rememberAlias(spelling, projectId, user.id).catch(() => false);
  }
  const { data: units, error: unitsError } = await db.from("wa_unit_inbox")
    .update({ project_id: projectId, project_name: name, developer, updated_at: now })
    .eq("draft_id", text(draft.id)).eq("status", "pending").select("id");
  fail(unitsError);
  const ids = ((units ?? []) as Json[]).map((row) => Number(row.id));
  // Project updates (offers, payment plans, launches) waiting under the same WhatsApp names join the project.
  const draftKeys = new Set([...((spellings ?? []) as Json[]).map((row) => aliasKey(row.project_name)), aliasKey(name)].filter((key) => key && !NO_NAME_KEYS.has(key)));
  const waitingUpdates = (await unlinkedUpdates()).filter((row) => draftKeys.has(aliasKey(row.project_name))).map((row) => Number(row.id));
  await updateIds("wa_project_updates", waitingUpdates, { project_id: projectId }, "pending");
  const approval = ids.length ? await approveReady(user, { ids }) : { approved: 0, skipped: [] };
  // A new project has no photos: the photo search starts now in the background, and its photos wait in
  // «مشاريع ناقصها صور» as a suggestion for the admin.
  const photoSearch = created && Deno.env.get("FIRECRAWL_API_KEY") && !(await automationPaused());
  if (photoSearch) {
    const job = suggestPhotos(projectId).catch((error) => console.error("photo suggest after publish", projectId, error));
    // deno-lint-ignore no-explicit-any
    const runtime = (globalThis as any).EdgeRuntime;
    if (runtime?.waitUntil) runtime.waitUntil(job);
  }
  return { ok: true, project_id: projectId, slug, created, linked: ids.length, approved: approval.approved, left_for_review: approval.skipped.length, photo_search: Boolean(photoSearch) };
}

/** Make sends form fields (application/x-www-form-urlencoded); the admin page sends JSON. */
async function readBody(req: Request): Promise<Json> {
  const type = req.headers.get("content-type") || "";
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    const form = await req.formData();
    return Object.fromEntries([...form.entries()].map(([key, value]) => [key, typeof value === "string" ? value : ""]));
  }
  return ((await req.json().catch(() => ({}))) ?? {}) as Json;
}

const serveInbox=localBrain
  ? (handler:(req:Request)=>Promise<Response>)=>Deno.serve({hostname:"127.0.0.1",port:Number(Deno.env.get("BRAIN_ADMIN_PORT")||"8002")},handler)
  : Deno.serve;
serveInbox(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // Sara's file as plain text for any system that reads it before a call:
  // GET …/wa-inbox?action=sara_file&key=<wa_inbox_key>
  if (req.method === "GET") {
    const url = new URL(req.url);
    if (url.searchParams.get("action") !== "sara_file") return reply({ error: "method_not_allowed" }, 405);
    try {
      const headers = new Headers({ "x-intake-key": text(url.searchParams.get("key")) });
      await requireIntake(new Request(req.url, { headers }));
      return new Response(await saraFile(), { headers: { ...cors, "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof HttpError) return reply({ error: error.code }, error.status);
      console.error(error);
      return reply({ error: "server_error" }, 500);
    }
  }
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  try {
    const body = await readBody(req);
    const action = text(body.action);
    if (action === "research_run") {
      await requireIntake(req);
      // «وقّف كل الأتمتة»: the cron does nothing at all until the admin turns it back on.
      if (await automationPaused()) return reply({ accepted: true, paused: true });
      // Answer pg_cron now; grouping and research keep running in the background.
      // deno-lint-ignore no-explicit-any
      const runtime = (globalThis as any).EdgeRuntime;
      // Ready units first (no AI cost, runs in every mode), then the research.
      // The 7-day rule first (no AI cost), then the ready units, then the research.
      const job = holdLockedPending()
        .catch((error) => console.error("hold_7_days", error))
        .then(() => promoteDrafts())
        .catch((error) => console.error("promote_drafts", error))
        .then(() => autoApproveRun())
        .catch((error) => console.error("auto_approve", error))
        // New project news enters the review list by itself, without opening the admin page (nothing is published).
        .then(() => importUpdates())
        .catch((error) => console.error("import_updates", error))
        .then(() => photoSuggestCron())
        .catch((error) => console.error("photo_suggest", error))
        .then(() => researchRun())
        .catch((error) => console.error("research_run", error));
      if (runtime?.waitUntil) runtime.waitUntil(job);
      else await job;
      return reply({ accepted: true });
    }
    if (action === "hourly_summary") {
      // pg_cron every hour (no AI cost, runs even when «وقّف كل الأتمتة» is on).
      await requireIntake(req);
      const force = body.force === true || text(body.force) === "true";
      // Answer pg_cron now; the summary is built and sent in the background (wait=true answers with the result).
      if (body.wait === true || text(body.wait) === "true") return reply(await hourlySummary(force));
      // deno-lint-ignore no-explicit-any
      const runtime = (globalThis as any).EdgeRuntime;
      const job = hourlySummary(force).catch((error) => console.error("hourly_summary", error));
      if (runtime?.waitUntil) runtime.waitUntil(job);
      else await job;
      return reply({ accepted: true });
    }
    if (action === "morning_review" || action === "daily_report") {
      // pg_cron every morning (no AI cost): «تقرير الصبح» first, then «مراجعة الصبح» (daily_report = report only).
      await requireIntake(req);
      const run = async () => {
        if (body.report !== false) await dailyReport().catch((error) => console.error("daily_report", error));
        if (action === "morning_review") return await morningReview();
        return { report: true };
      };
      if (body.wait === true || text(body.wait) === "true") return reply(await run());
      // deno-lint-ignore no-explicit-any
      const runtime = (globalThis as any).EdgeRuntime;
      const job = run().catch((error) => console.error("morning_review", error));
      if (runtime?.waitUntil) runtime.waitUntil(job);
      else await job;
      return reply({ accepted: true });
    }
    if (action === "sara_file_key") {
      await requireIntake(req);
      return reply({ markdown: await saraFile() });
    }
    if (action === "track" || action === "intake" || action === "intake_batch") {
      await requireIntake(req);
      if (action === "track") return reply(await track(req, body));
      return reply(action === "intake" ? await intake(body) : await intakeBatch(body));
    }
    const user = await requireUser(req);
    // ChatGPT's proposer link reads only; its changes go through Admin MCP proposals (tycoons-admin).
    if (user.role === "proposer" && !PROPOSER_READS.has(action)) return reply({ error: "proposer_read_only" }, 403);
    switch (action) {
      case "list": return reply(await list(body));
      case "import_readings": return reply(await importReadings(user, body));
      case "save": return reply(await save(body, user));
      case "approve": return reply(await approve(user, body));
      case "approve_ready": return reply(await approveReady(user, body));
      case "reject": return reply(await reject(user, body));
      case "link_project": return reply(await linkProject(user, body));
      case "names_list": return reply(await namesList());
      case "name_decide": return reply(await nameDecide(user, body));
      case "groups": return reply(await groups());
      case "group_toggle": return reply(await groupToggle(body));
      case "group_developer": return reply(await groupDeveloper(body));
      case "draft_save": return reply(await draftSave(user, body));
      case "draft_reject": return reply(await draftReject(user, body));
      case "draft_research": return reply(await draftResearch(body));
      case "research_settings": return reply(await researchSettings());
      case "research_settings_save": return reply(await researchSettingsSave(body));
      case "auto_approve_save": return reply(await autoApproveSave(body));
      // The admin's status bar (every page) and the «الـ API والأتمتة» tab.
      case "automation_state": return reply(await autoApproveState());
      case "photo_confirm": return reply(await photoConfirm(user, body));
      case "photo_recheck": return reply(await photoRecheck(body));
      case "photo_suggest": return reply(await photoSuggest(body));
      case "photo_suggest_approve": return reply(await photoSuggestApprove(user, body));
      case "photo_suggest_reject": return reply(await photoSuggestReject(user, body));
      case "publish_draft": return reply(await publishDraft(user, body));
      case "updates_list": return reply(await updatesList(body));
      case "updates_link": return reply(await updatesLink(user, body));
      case "updates_apply": return reply(await updatesApply(user, body));
      case "updates_ignore": return reply(await updatesIgnore(user, body));
      case "offers_list": return reply(await offersList());
      case "offers_save": return reply(await offersSave(body));
      case "offers_remove": return reply(await offersRemove(body));
      case "facts_list": return reply(await factsList(body));
      case "facts_save": return reply(await factsSave(user, body));
      case "facts_status": return reply(await factsStatus(user, body));
      case "sara_file": return reply({ markdown: await saraFile() });
      default: return reply({ error: "unknown_action" }, 400);
    }
  } catch (error) {
    if (error instanceof HttpError) return reply({ error: error.code }, error.status);
    console.error(error);
    return reply({ error: "server_error" }, 500);
  }
});
