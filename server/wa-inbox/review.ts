// Pure rules for the WhatsApp inbox (no database): which developer a unit belongs to, which units are
// the same project under different spellings, and whether a unit is "ready" (every detail present and
// nothing doubtful) or needs a human look, with the reasons. Used by index.ts and
// scripts/test-wa-review.ts.

export type Row = Record<string, unknown>;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
/** Lower-case letters and digits only (Arabic letters kept). */
export const norm = (value: unknown) =>
  text(value).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9؀-ۿ]+/g, "");

// ---------- developers ----------

/** What Claude writes when the message does not name the developer (or names our own team). */
const NO_DEVELOPER = new Set(["", "unknown", "needsdeveloper", "needsdevelopername", "na", "none", "tai", "taitycoons", "tycoons"]);
export const isUnknownDeveloper = (value: unknown) => NO_DEVELOPER.has(norm(value)) || /^needs/i.test(text(value));

/** Words that do not tell developers apart ("Concrete Developments" == "Concrete"). */
const DEV_FILLER = /\b(developments?|developers?|development|dev|holding|group|properties|property|real\s*estate|realestate|company|co|egypt|eg|for|and|&)\b/gi;
export const developerKey = (value: unknown) => norm(text(value).replace(DEV_FILLER, " "));

export interface DeveloperRow { name: string; aliases?: unknown }

/** Known developer for a free-text name, by name or alias (same key), else "". */
export function canonicalDeveloper(raw: unknown, developers: DeveloperRow[]): string {
  const key = developerKey(raw);
  if (!key || isUnknownDeveloper(raw)) return "";
  for (const dev of developers) {
    const aliases = Array.isArray(dev.aliases) ? dev.aliases : typeof dev.aliases === "string" ? dev.aliases.split(/[,|]/) : [];
    if ([dev.name, ...aliases].some((name) => developerKey(name) === key)) return dev.name;
  }
  return "";
}

/** "Concrete 🤝 Tai Tycoons" -> "Concrete"; "TAI Tycoons - Kleek 1683" -> "Kleek". */
export function groupNameDeveloper(groupName: unknown): string {
  const parts = text(groupName).split(/\s*(?:\/|&|\||🤝|♦️|:|\s-\s|•)\s*/u).map((part) => part.replace(/[^\p{L}\p{N}\s.'()-]/gu, " ").replace(/\b\d{3,}\b/g, "").trim());
  return parts.find((part) => part && !/\b(tai|tycoons?|taycoons?|tyccons)\b/i.test(part) && !/^tai\b/i.test(part)) ?? "";
}

/** Our own team's name added to a developer ("Tharaa & Tai" -> "Tharaa", "Biography - TAI" -> "Biography"). */
export function cleanDeveloperName(raw: unknown): string {
  const value = text(raw);
  return /\b(tai|tycoons?|taycoons?|tyccons)\b/i.test(value) ? groupNameDeveloper(value) : value;
}

/**
 * The developer a unit is saved with:
 * 1. the developer Claude read, when it is a known developer (spelled the site's way)
 * 2. the group's developer, when the message named none ("Unknown", "Needs developer name")
 * 3. what Claude read, as written (a developer the site does not know yet)
 * Groups are not always one developer (a sales agency posts several), so the group never overrides a
 * developer the message names.
 */
export function resolveDeveloper(raw: unknown, groupDeveloper: string, developers: DeveloperRow[]): { developer: string; from: "message" | "group" | "unknown" } {
  const cleaned = cleanDeveloperName(raw);
  if (!isUnknownDeveloper(cleaned)) {
    // The group's developer as the admin spelled it ("Tharaa" -> "Tharaa Developments").
    if (groupDeveloper && developerKey(groupDeveloper) === developerKey(cleaned)) return { developer: groupDeveloper, from: "message" };
    return { developer: canonicalDeveloper(cleaned, developers) || cleaned, from: "message" };
  }
  if (groupDeveloper) return { developer: groupDeveloper, from: "group" };
  return { developer: "", from: "unknown" };
}

// ---------- project names ----------

/** Names that are not a project name (Claude writes them when the message names none). */
export const NO_NAME_KEYS = new Set(["", "needsprojectname", "needsname", "unknown", "unknownproject", "na", "none", "newproject", "newlaunch"]);
/** Area words people add after a project name ("KOR New Capital" == "KOR"). */
const AREA_SUFFIXES = [
  "newcapital", "newadministrativecapital", "newcairo", "fifthsettlement", "5thsettlement", "mostakbalcity", "mostakbal",
  "sheikhzayed", "elsheikhzayed", "newzayed", "zayed", "october", "6thofoctober", "northcoast", "sahel", "ainsokhna", "sokhna", "newalamein", "alamein",
];

/** Same project whatever the spelling: no "The", no punctuation/case, no trailing area. */
export function projectKey(name: unknown): string {
  let key = norm(text(name).split(" @ ")[0].replace(/^\s*the\s+/i, ""));
  if (NO_NAME_KEYS.has(key)) return "";
  for (const suffix of AREA_SUFFIXES) {
    if (key.length > suffix.length + 2 && key.endsWith(suffix)) {
      key = key.slice(0, -suffix.length);
      break;
    }
  }
  return key;
}
export const hasProjectName = (name: unknown) => Boolean(projectKey(name)) && !/^needs/i.test(text(name));

// ---------- readiness ----------

/** Why a unit needs a human look (Arabic labels live in the admin page). */
export type Doubt =
  | "no_project" | "no_name" | "dev_unknown" | "dev_conflict" | "suggested_project" | "missing_type" | "missing_area" | "missing_price"
  | "missing_payment" | "missing_delivery" | "missing_finishing" | "no_area" | "duplicate" | "rejected_before" | "price_jump"
  | "draft_review" | "draft_researching"
  // Price rules (Dec 2026): 10-20% from the site's price = a look; over 20% = most likely wrong; a raise of the
  // whole phase waits as one card; the first unit of its type with no phase shown waits for the admin.
  | "price_review" | "price_suspect" | "phase_raise" | "first_no_phase"
  // What the approval itself refuses (16 Dec 2026): another developer than the project's, another plan the same day as
  // the one on the site, or a card updated by hand after this message.
  | "dev_mismatch" | "source_conflict" | "older_source"
  // Rules of 13 Dec 2026: a payment plan whose numbers do not add up, a price per m2 far from the rest of the
  // project, and a developer product name that is not in the fixed type list yet.
  | "plan_error" | "price_per_meter" | "unknown_type"
  // The project has phases on the site and the message names none: the admin picks the phase (or approves as is).
  | "no_phase";

export interface ReviewContext {
  /** The unit is linked to a project on the site. */
  hasProject: (row: Row) => boolean;
  /** Status of the unit's new-project draft (not on the site yet), or "" when it has none. */
  draftStatus?: (row: Row) => string;
  /** Inbox id -> a project was only suggested (the admin has not confirmed it). */
  suggested: Set<string>;
  duplicates: Record<string, number[]>;
  rejectedBefore: Record<string, string>;
  /** Project key -> developers seen for it among the open units (more than one = doubt). */
  developersByKey: Map<string, Set<string>>;
  /** Price of the site unit this one would replace (by inbox id). Old rule (price_jump), kept for callers that still pass it. */
  replacedPrice?: Map<string, number>;
  /** The price rule's answer for the unit (see priceBand / findRaises). */
  priceCheck?: (row: Row) => PriceVerdict | "";
  /** The project has a main area (site project or draft). */
  hasArea: (row: Row) => boolean;
  /** The unit's payment plans failed their check (price after discount, duration, down payment). */
  planError?: (row: Row) => boolean;
  /** The unit's price per m2 is far from its project's (under half or over 2.5 times the median). */
  pricePerMeterOff?: (row: Row) => boolean;
  /** The unit's type wording is not in the fixed list (a developer product name nobody mapped yet). */
  unknownType?: (row: Row) => boolean;
  /** The unit's project has phases on the site and the unit has none. */
  phaseMissing?: (row: Row) => boolean;
}

/** Collects the developers seen per project key (dev_conflict). */
export function developersByProject(rows: Row[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const row of rows) {
    if (text(row.project_id)) continue;
    const key = projectKey(row.project_name);
    const dev = developerKey(row.developer);
    if (!key || !dev) continue;
    out.set(key, (out.get(key) ?? new Set()).add(dev));
  }
  return out;
}

const NO_PLACE = /^(other|others|egypt|not stated|not specified|unknown|unspecified|n\/?a|none|-+)$/i;
/**
 * A project says where it is (15 Dec 2026): one of the main areas, or, when its area is "Other", a real place in its
 * sub-area or location ("Sheraton, Other", "Alexandria"). "Other" alone or "Not stated" is no place.
 */
export function hasPlace(project: { area_group?: unknown; sub_area?: unknown; location?: unknown } | null | undefined): boolean {
  if (!project) return false;
  const area = text(project.area_group);
  if (area && !NO_PLACE.test(area)) return true;
  if (!area) return false;
  return [project.sub_area, project.location].some((value) => text(value).split(",").some((part) => part.trim() && !NO_PLACE.test(part.trim())));
}

/** Every reason this unit cannot be approved without a look. Empty = ready. */
export function doubtsFor(row: Row, ctx: ReviewContext): Doubt[] {
  const id = String(row.id);
  const out: Doubt[] = [];
  const linked = ctx.hasProject(row);
  const draft = linked ? "" : ctx.draftStatus?.(row) ?? "";
  if (draft) {
    // A new project: its units are ready once the project's own facts are (published together).
    if (draft === "researching") out.push("draft_researching");
    else if (draft !== "ready") out.push("draft_review");
  } else if (!linked) {
    if (!hasProjectName(row.project_name)) out.push("no_name");
    else if (ctx.suggested.has(id)) out.push("suggested_project");
    else out.push("no_project");
    if (isUnknownDeveloper(row.developer)) out.push("dev_unknown");
    const devs = ctx.developersByKey.get(projectKey(row.project_name));
    if (devs && devs.size > 1) out.push("dev_conflict");
  }
  if (!text(row.unit_type)) out.push("missing_type");
  if (!(Number(row.area_sqm) > 0)) out.push("missing_area");
  if (!(Number(row.starting_price) > 0)) out.push("missing_price");
  // 13 Dec 2026: a unit never borrows its project's payment plan, so a message with no plan is not a doubt:
  // the unit shows its price and the project page shows the project's plan.
  if (ctx.planError?.(row)) out.push("plan_error");
  if (ctx.unknownType?.(row)) out.push("unknown_type");
  if (!text(row.delivery_text)) out.push("missing_delivery");
  // Build rule (docs/BUILD-RULES.md §4): finishing is saved when known but never holds a unit back
  // (the site's top page, the G-Villa unit, has none). Payment plan and delivery do.
  if (!ctx.hasArea(row)) out.push("no_area");
  if (ctx.duplicates[id]?.length) out.push("duplicate");
  if (ctx.rejectedBefore[id]) out.push("rejected_before");
  if (ctx.priceCheck) {
    const verdict = ctx.priceCheck(row);
    if (verdict === "review") out.push("price_review");
    else if (verdict === "suspect") out.push("price_suspect");
    else if (verdict === "raise") out.push("phase_raise");
    else if (verdict === "first_no_phase") out.push("first_no_phase");
    if (ctx.pricePerMeterOff?.(row)) out.push("price_per_meter");
    if (ctx.phaseMissing?.(row) && verdict !== "first_no_phase") out.push("no_phase");
  } else {
    const old = ctx.replacedPrice?.get(id);
    const price = Number(row.starting_price);
    // Same unit, price more than 40% away from the site's: a typo (one zero too many) or another unit.
    if (old && price > 0 && Math.abs(price - old) / old > 0.4) out.push("price_jump");
  }
  return out;
}

// ---------- price rules (Dec 2026) ----------

/** "ok" (up to 10% from the site's price), "review" (10-20%), "suspect" (over 20%: most likely wrong). */
export type PriceBand = "ok" | "review" | "suspect";
export type PriceVerdict = PriceBand | "raise" | "first_no_phase";
export const PRICE_OK = 0.1;
export const PRICE_SUSPECT = 0.2;

/** The site price a WhatsApp unit is measured against. */
export interface PriceRef { price: number; area: number; sameUnit: boolean }

/**
 * Difference = (new price − site price) ÷ site price. Against the same site unit (same type and area) the total
 * price is compared; against another unit of the same type (another area) the price per m² is compared, so a
 * bigger unit is not taken for a price jump.
 */
export function priceDiff(price: number, area: number, ref: PriceRef): number {
  if (!(price > 0) || !(ref.price > 0)) return 0;
  if (!ref.sameUnit && area > 0 && ref.area > 0) {
    const mine = price / area;
    const theirs = ref.price / ref.area;
    return (mine - theirs) / theirs;
  }
  return (price - ref.price) / ref.price;
}

export function priceBand(diff: number): PriceBand {
  const size = Math.abs(diff);
  if (size <= PRICE_OK + 1e-9) return "ok";
  if (size <= PRICE_SUSPECT + 1e-9) return "review";
  return "suspect";
}

export interface RaiseInput { id: string; group: string; typeKey: string; diff: number }
export interface Raise { group: string; diff: number; ids: string[]; types: number }

/**
 * A price raise of a whole phase (same project + phase): 3 or more different unit types went up by more than
 * 10% by about the same percentage (within 5 points of the middle one), or the developer announced a price
 * change for the project (groupsWithNotice: then one type is enough). Answer: one raise per phase.
 */
export function findRaises(items: RaiseInput[], groupsWithNotice: Set<string> = new Set()): Raise[] {
  const byGroup = new Map<string, RaiseInput[]>();
  for (const item of items) if (item.diff > PRICE_OK) byGroup.set(item.group, [...(byGroup.get(item.group) ?? []), item]);
  const out: Raise[] = [];
  for (const [group, list] of byGroup) {
    const sorted = [...list].sort((a, b) => a.diff - b.diff);
    const middle = sorted[Math.floor(sorted.length / 2)].diff;
    const close = sorted.filter((item) => Math.abs(item.diff - middle) <= 0.05);
    const types = new Set(close.map((item) => item.typeKey)).size;
    const noticed = groupsWithNotice.has(group);
    if (types >= 3 || (noticed && close.length)) {
      const used = noticed ? sorted : close;
      out.push({ group, diff: middle, ids: used.map((item) => item.id), types: new Set(used.map((item) => item.typeKey)).size });
    }
  }
  return out;
}

/** The phase a unit belongs to, spelled the site's way (project phases or the phases its units carry). */
export function matchPhase(raw: unknown, phases: string[]): string {
  const key = norm(raw);
  if (!key) return "";
  const names = [...new Set(phases)];
  const exact = names.filter((name) => norm(name) === key);
  if (exact.length) return exact.length === 1 ? exact[0] : "";
  if (key.length < 3) return "";
  // A partial spelling must identify one phase, irrespective of input order.
  // Compare whole words so "Phase 1" cannot select "Phase 10".
  const words = (value: unknown) => " " + text(value).toLowerCase().normalize("NFKD")
    .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  const needle = words(raw);
  const matches = names.filter((phase) => {
    const name = words(phase);
    return norm(phase).length >= 3 && (needle.includes(name) || name.includes(needle));
  });
  return matches.length === 1 ? matches[0] : "";
}

// Keep the raw name for the reviewer. An unmatched name in a project
// with a known phase list must not become an implicit exact match.
export function uncertainPhase(raw: unknown, spellings?: ReadonlyMap<string, string>): boolean {
  if (!text(raw) || !spellings?.size) return false;
  const matched = matchPhase(raw, [...spellings.keys()]);
  return !matched || !spellings.get(matched);
}

// ---------- launches and offers (Dec 2026): top priority, not the unit rules ----------

/** A new launch / phase / EOI in the message (Arabic or English). */
const LAUNCH_WORDS = /(لانش|طرح|إطلاق|اطلاق|حجز\s*(?:ال)?مبدئي|أولوية\s*(?:ال)?حجز|اولوية\s*(?:ال)?حجز|أسعار\s*الطرح|اسعار\s*الطرح|مرحلة\s*جديدة|\blaunch(?:ing|ed)?\b|\beoi\b|expression\s+of\s+interest|new\s+phase|pre-?launch|soft\s+launch)/i;
/** A discount / cash offer / promotion. */
const OFFER_WORDS = /(خصم|كاش|عرض\s|عروض|\bdiscount\b|\boffer\b|\bpromo(?:tion)?\b|\bcash\b)/i;

/** "launch", "offer" or "" from a message's words (launch wins: a launch message often names an offer too). */
export function hotKind(value: unknown): "launch" | "offer" | "" {
  const words = text(value);
  if (!words) return "";
  if (LAUNCH_WORDS.test(words)) return "launch";
  if (OFFER_WORDS.test(words)) return "offer";
  return "";
}

/** Update types that go first (launch, offer, price change). */
export const HOT_UPDATE_TYPES = ["launch", "offer", "price_change"];
