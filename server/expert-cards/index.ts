// Supabase Edge Function: expert-cards
// Admin API for «تفاصيل المشروع» (public.project_experts) and «معلومات المطور» (public.developer_profiles). Same login sessions as tycoons-admin
// (x-admin-token -> media_admin_sessions).
//   list -> every card with its project name and status (the internal `sources` stay here, never sent)
//   save -> replaces one card (by slug) and its status; card_version becomes today's date (Cairo)
//   developers -> «معلومات المطور»: one profile per developer (public.developer_profiles)
//   developer_save -> replaces one developer's profile; every project of that developer reads it
//   schedules -> «خطة السداد» per phase (public.payment_schedules) for one project or all
//   schedule_save -> saves one phase's schedule, computes paid until handover and the yearly installment after it,
//                    and writes them into the project's details (the yield example uses the first ready schedule)
//   schedule_upload_sign -> signed upload URL for the plan's file (image / PDF / Excel) in storage bucket payment-plans
//   mcp_links / mcp_link_create / mcp_link_revoke -> «Admin MCP» links (the key is an admin session token)
//   link_questions / link_question_decide -> «ربط المراحل»: yes moves a phase (or a duplicate) into its main project
// Sara reads project_experts_public straight away; the site (search, voice assistant, MCP, project
// pages) picks the change up after «حدّث الموقع».
// Sales text must not say how a figure was collected (that goes in card.evidence, website only),
// so a save whose sales text says «إعلان / اتقفلت / مطلوبة في / listings / confidence» is refused.
// Deploy with verify_jwt = false (the admin token is checked here).
import { createClient } from "npm:@supabase/supabase-js@2";
import { checkPlan, PlanError } from "./plan.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-admin-token, apikey, authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
type Json = Record<string, unknown>;
const STATUSES = ["active", "draft", "archived"];
const COLLECTION_WORDS = ["إعلان", "اتقفلت", "مطلوبة في", "listings", "confidence"];
// The two rules that forbid those words mention «إعلان» on purpose; they are instructions, not client text.
const RULES_ALLOWED = [
  "الإيجار: قول المتوسط ومعاه سعر تحت وسعر فوق بس، من غير ما تقول اتجمع إزاي أو من كام إعلان.",
  "متذكرش للعميل أسماء مواقع الإعلانات أو أي مصدر خارجي.",
];

class HttpError extends Error {
  status: number;
  code: string;
  detail?: string;
  constructor(status: number, code: string, detail?: string) {
    super(code);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
const fail = (error: { message?: string } | null) => { if (error) throw new Error(error.message || "db_error"); };
const sha256 = async (value: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))).map((b) => b.toString(16).padStart(2, "0")).join("");
const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);

const PROPOSER_READS = new Set(["list", "developers", "schedules", "link_questions"]);

async function requireUser(req: Request) {
  const token = text(req.headers.get("x-admin-token"));
  if (token.length < 32) throw new HttpError(401, "login_required");
  // A failed lookup is a temporary server problem, not a logout (see tycoons-admin).
  const { data: session, error: sessionError } = await db.from("media_admin_sessions").select("user_id, expires_at").eq("token_hash", await sha256(token)).maybeSingle();
  if (sessionError) throw new HttpError(503, "session_check_failed");
  if (!session?.user_id || new Date(session.expires_at).getTime() < Date.now()) throw new HttpError(401, "login_required");
  const { data: user, error: userError } = await db.from("admin_users").select("id,role,active").eq("id", session.user_id).maybeSingle();
  if (userError) throw new HttpError(503, "session_check_failed");
  if (!user?.active) throw new HttpError(401, "login_required");
  return user as { id: string; role: string };
}

function cairoToday() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
}

async function list() {
  const { data, error } = await db.from("project_experts").select("slug,project_id,card,card_version,status,updated_at,reviewed_at").order("slug");
  fail(error);
  const ids = (data ?? []).map((row) => row.project_id).filter(Boolean);
  const { data: projects, error: projectError } = ids.length ? await db.from("projects").select("id,name,developer").in("id", ids) : { data: [], error: null };
  // The developer's profile (when there is one) is what the sales channels say, not the card's own copy.
  const { data: profiles, error: profileError } = await db.from("developer_profiles").select("developer,profile,status");
  fail(profileError);
  fail(projectError);
  const profileOf = new Map((profiles ?? []).filter((row) => row.status === "active").map((row) => [row.developer, row.profile]));
  const names = new Map((projects ?? []).map((row) => [row.id, row]));
  return {
    cards: (data ?? []).map((row) => ({
      slug: row.slug,
      project_id: row.project_id,
      project_name: text(names.get(row.project_id)?.name) || text((row.card as Json)?.project && ((row.card as Json).project as Json).name_en),
      developer: text(names.get(row.project_id)?.developer) || null,
      card: profileOf.has(names.get(row.project_id)?.developer)
        ? { ...(row.card as Json), developer_summary: profileOf.get(names.get(row.project_id)?.developer) }
        : row.card,
      card_version: row.card_version,
      status: row.status,
      updated_at: row.updated_at,
      reviewed_at: row.reviewed_at,
    })),
  };
}

async function developers() {
  const { data, error } = await db.from("developer_profiles").select("developer,name_ar,profile,status,updated_at,reviewed_at").order("developer");
  fail(error);
  const { data: cards, error: cardError } = await db.from("project_experts").select("project_id");
  fail(cardError);
  const ids = (cards ?? []).map((row) => row.project_id).filter(Boolean);
  const { data: projects, error: projectError } = ids.length ? await db.from("projects").select("id,developer").in("id", ids) : { data: [], error: null };
  fail(projectError);
  const count = new Map<string, number>();
  for (const row of projects ?? []) count.set(row.developer, (count.get(row.developer) ?? 0) + 1);
  return { developers: (data ?? []).map((row) => ({ ...row, projects_with_details: count.get(row.developer) ?? 0 })) };
}

async function saveDeveloper(user: { id: string }, body: Json) {
  const developer = text(body.developer);
  if (!developer) throw new HttpError(400, "developer_required");
  const profile = body.profile;
  if (!isObject(profile)) throw new HttpError(400, "profile_invalid");
  if ("sources" in profile) throw new HttpError(400, "sources_not_in_card");
  const nameAr = text(body.name_ar);
  if (!nameAr) throw new HttpError(400, "name_required");
  const status = STATUSES.includes(text(body.status)) ? text(body.status) : "active";
  const now = new Date().toISOString();
  const { data, error } = await db.from("developer_profiles")
    .update({ name_ar: nameAr, profile, status, updated_at: now, reviewed_at: now, note: `edited in admin by ${user.id}` })
    .eq("developer", developer)
    .select("developer,name_ar,profile,status,updated_at,reviewed_at")
    .maybeSingle();
  fail(error);
  if (!data) throw new HttpError(404, "developer_not_found");
  return { ok: true, developer: data };
}

// ------------------------------------------------------------------ payment schedules

/** A plan error from plan.ts becomes a 400 with its code. */
function checkedPlan(input: unknown) {
  try {
    return checkPlan(input);
  } catch (error) {
    if (error instanceof PlanError) throw new HttpError(400, error.code, error.detail);
    throw error;
  }
}
const num = (value: unknown) => {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
};

const millions = (n: number) => `${(n / 1e6).toFixed(2).replace(/\.?0+$/, "")} مليون`;

/** Writes a ready schedule into the project's details: phase status and, for the yield example, the real figures. */
async function applyScheduleToCard(slug: string) {
  const { data: row, error } = await db.from("project_experts").select("card").eq("slug", slug).maybeSingle();
  fail(error);
  if (!row) return;
  const { data: schedules, error: scheduleError } = await db.from("payment_schedules").select("phase,status,plan,summary,updated_at").eq("slug", slug).order("updated_at", { ascending: false });
  fail(scheduleError);
  const card = { ...(row.card as Json) };
  const ready = (schedules ?? []).filter((item) => item.status === "ready");
  card.payment_schedules = (schedules ?? []).map((item) => ({ phase: item.phase, status: item.status, ...(item.status === "ready" ? { plan: item.plan, summary: item.summary } : {}) }));
  const example = isObject(card.yield_example) ? { ...(card.yield_example as Json) } : null;
  const first = ready[0];
  if (example && first) {
    const price = num(example.price_egp);
    const rent = isObject(example.annual_rent_egp) ? num((example.annual_rent_egp as Json).average) : null;
    const summary = first.summary as Json;
    if (price && rent !== null) {
      const paid = Math.round((price * Number(summary.paid_until_handover_pct)) / 100 / 1000) * 1000;
      const installment = Math.round((price * Number(summary.first_year_after_handover_pct)) / 100 / 1000) * 1000;
      const net = installment - rent;
      example.after_handover = {
        phase: first.phase,
        paid_until_handover_egp: paid,
        yearly_installment_egp: installment,
        yearly_rent_average_egp: rent,
        yearly_installment_after_rent_egp: net,
        spoken: net > 0
          ? `حسب خطة السداد (${first.phase}): لحد الاستلام هتكون دافع حوالي ${millions(paid)}، وأول سنة بعد الاستلام القسط حوالي ${millions(installment)}، والإيجار حوالي ${millions(rent)}، يعني القسط بعد الإيجار حوالي ${millions(net)} في السنة.`
          : `حسب خطة السداد (${first.phase}): لحد الاستلام هتكون دافع حوالي ${millions(paid)}، وأول سنة بعد الاستلام القسط حوالي ${millions(installment)} والإيجار حوالي ${millions(rent)}، يعني الإيجار بيغطي القسط.`,
      };
      if (isObject(example.rent_vs_paid_until_handover)) {
        example.rent_vs_paid_until_handover = { ...(example.rent_vs_paid_until_handover as Json), paid_until_handover_egp: paid, paid_basis: `حسب خطة السداد (${first.phase})` };
      }
    }
    card.yield_example = example;
  } else if (example && !first && "after_handover" in example) {
    delete example.after_handover;
    card.yield_example = example;
  }
  const { error: saveError } = await db.from("project_experts").update({ card, updated_at: new Date().toISOString() }).eq("slug", slug);
  fail(saveError);
}

async function schedules(body: Json) {
  let query = db.from("payment_schedules").select("id,slug,phase,status,plan,summary,source_files,extracted_by,note,reviewed_at,updated_at").order("slug").order("phase");
  const slug = text(body.slug);
  if (slug) query = query.eq("slug", slug);
  const { data, error } = await query;
  fail(error);
  return { schedules: data ?? [] };
}

async function saveSchedule(user: { id: string }, body: Json) {
  const slug = text(body.slug);
  const phase = text(body.phase).slice(0, 120) || "كل المراحل";
  if (!slug) throw new HttpError(400, "slug_required");
  const { data: exists, error: existsError } = await db.from("project_experts").select("slug").eq("slug", slug).maybeSingle();
  fail(existsError);
  if (!exists) throw new HttpError(404, "card_not_found");
  const status = ["ready", "not_ready", "needs_review"].includes(text(body.status)) ? text(body.status) : "needs_review";
  const checked = status === "not_ready" && !isObject(body.plan) ? { plan: {}, summary: {} } : checkedPlan(body.plan);
  const files = Array.isArray(body.source_files) ? body.source_files.filter(isObject).slice(0, 10) : undefined;
  const now = new Date().toISOString();
  const { data, error } = await db.from("payment_schedules").upsert({
    slug, phase, status, plan: checked.plan, summary: checked.summary,
    ...(files ? { source_files: files } : {}),
    extracted_by: ["api", "mcp", "manual"].includes(text(body.extracted_by)) ? text(body.extracted_by) : "manual",
    note: text(body.note).slice(0, 600) || null, reviewed_by: user.id, reviewed_at: now, updated_at: now,
  }, { onConflict: "slug,phase" }).select("id,slug,phase,status,plan,summary,source_files,extracted_by,note,reviewed_at,updated_at").maybeSingle();
  fail(error);
  await applyScheduleToCard(slug);
  return { ok: true, schedule: data };
}

async function scheduleUploadSign(body: Json) {
  const slug = text(body.slug).replace(/[^a-z0-9-]/gi, "");
  const name = text(body.file_name).replace(/[^\w.\-]+/g, "_").slice(-80) || "plan";
  if (!slug) throw new HttpError(400, "slug_required");
  const path = `${slug}/${Date.now()}-${name}`;
  const { data, error } = await db.storage.from("payment-plans").createSignedUploadUrl(path);
  fail(error);
  return { path, signed_url: data?.signedUrl, token: data?.token };
}

// ------------------------------------------------------------------ Admin MCP links

const MCP_BASE = "https://tycoons-inv.com/mcp/admin/";

// Owner only: the owner makes a link for any active admin user; the link acts with that user's own permissions.
function ownerOnly(user: { role: string }) {
  if (user.role !== "owner") throw new HttpError(403, "owner_only");
}

async function mcpLinks(user: { id: string; role: string }) {
  ownerOnly(user);
  const { data, error } = await db.from("admin_mcp_links").select("id,user_id,label,created_at,revoked_at,last_used_at").order("created_at", { ascending: false });
  fail(error);
  const { data: users, error: usersError } = await db.from("admin_users").select("id,username,display_name,role,active").eq("active", true).order("display_name");
  fail(usersError);
  const names = new Map((users ?? []).map((item) => [item.id, item.display_name || item.username]));
  return { links: (data ?? []).map((link) => ({ ...link, user_name: names.get(link.user_id) ?? "مستخدم متقفل" })), users: users ?? [] };
}

async function mcpLinkCreate(user: { id: string; role: string }, body: Json) {
  ownerOnly(user);
  const forId = text(body.user_id) || user.id;
  const { data: target, error: targetError } = await db.from("admin_users").select("id,active").eq("id", forId).maybeSingle();
  fail(targetError);
  if (!target?.active) throw new HttpError(404, "user_not_found");
  const label = text(body.label).slice(0, 80) || "ChatGPT / Claude";
  const key = Array.from(crypto.getRandomValues(new Uint8Array(24))).map((b) => b.toString(16).padStart(2, "0")).join("");
  const hash = await sha256(key);
  const expires = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
  const { error: sessionError } = await db.from("media_admin_sessions").insert({ token_hash: hash, user_id: target.id, expires_at: expires });
  fail(sessionError);
  const { data, error } = await db.from("admin_mcp_links").insert({ user_id: target.id, label, token_hash: hash }).select("id,user_id,label,created_at,revoked_at,last_used_at").maybeSingle();
  fail(error);
  return { ok: true, link: data, url: `${MCP_BASE}${key}` };
}

async function mcpLinkRevoke(user: { id: string; role: string }, body: Json) {
  ownerOnly(user);
  const id = Number(body.id);
  const { data: link, error } = await db.from("admin_mcp_links").select("id,user_id,token_hash,revoked_at").eq("id", id).maybeSingle();
  fail(error);
  if (!link) throw new HttpError(404, "link_not_found");
  const { error: deleteError } = await db.from("media_admin_sessions").delete().eq("token_hash", link.token_hash);
  fail(deleteError);
  const { error: revokeError } = await db.from("admin_mcp_links").update({ revoked_at: new Date().toISOString() }).eq("id", id);
  fail(revokeError);
  return { ok: true };
}

// ------------------------------------------------------------------ «ربط المراحل» (project phases)

// Same key as the WhatsApp reader (server/wa-inbox aliasKey).
const aliasKey = (value: unknown) => text(value).split(" @ ")[0].toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\u0600-\u06ff]+/g, "");
const slugify = (value: unknown) => text(value).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

async function linkQuestions() {
  const { data, error } = await db.from("project_link_questions")
    .select("id,kind,child_id,child_name,master_id,master_name,phase,question,note,status,decided_at,created_at")
    .order("status").order("id").limit(500);
  fail(error);
  const ids = [...new Set((data ?? []).flatMap((row) => [row.child_id, row.master_id]).filter(Boolean))];
  const counts = new Map<string, number>();
  if (ids.length) {
    const { data: units, error: unitError } = await db.from("units").select("project_id").in("project_id", ids).eq("availability_status", "available").limit(20000);
    fail(unitError);
    for (const unit of units ?? []) counts.set(unit.project_id, (counts.get(unit.project_id) ?? 0) + 1);
  }
  return {
    questions: (data ?? []).map((row) => ({ ...row, child_units: counts.get(row.child_id) ?? 0, master_units: counts.get(row.master_id) ?? 0 })),
  };
}

async function decideLinkQuestion(user: { id: string }, body: Json) {
  const id = Number(body.id);
  const answer = text(body.answer);
  if (!["yes", "no"].includes(answer)) throw new HttpError(400, "answer_required");
  const { data: question, error } = await db.from("project_link_questions").select("*").eq("id", id).maybeSingle();
  fail(error);
  if (!question) throw new HttpError(404, "question_not_found");
  if (question.status !== "pending") throw new HttpError(409, "already_decided");
  if (answer === "yes") {
    let masterId = question.master_id as string | null;
    if (question.kind === "new_master") {
      // The main project is not in the projects yet (e.g. Swan Lake Residence): add it next to its phase.
      const { data: child, error: childError } = await db.from("projects").select("developer,location,area_group,sub_area").eq("id", question.child_id).maybeSingle();
      fail(childError);
      if (!child) throw new HttpError(404, "project_not_found");
      const { data: created, error: createError } = await db.from("projects").insert({
        name: question.master_name, developer: child.developer, location: child.location, area_group: child.area_group, sub_area: child.sub_area,
        status: "available", slug: `${slugify(question.master_name)}--${slugify(child.developer)}`,
      }).select("id").single();
      fail(createError);
      masterId = created.id;
    }
    if (!masterId) throw new HttpError(400, "master_missing");
    if (question.kind !== "alias") {
      const { error: mergeError } = await db.rpc("merge_project", { p_child: question.child_id, p_master: masterId, p_phase: question.kind === "same" ? null : question.phase });
      fail(mergeError);
    }
    const key = aliasKey(question.child_name);
    if (key) {
      const { error: aliasError } = await db.from("wa_project_aliases").upsert({ alias_key: key, alias: question.child_name, project_id: masterId, created_by: user.id }, { onConflict: "alias_key" });
      fail(aliasError);
    }
    await db.from("project_link_questions").update({ master_id: masterId }).eq("id", id);
  }
  const { error: saveError } = await db.from("project_link_questions").update({ status: answer, decided_by: user.id, decided_at: new Date().toISOString() }).eq("id", id);
  fail(saveError);
  return { ok: true };
}

/** Words in the sales part of the card (everything but evidence) that explain how a figure was collected. */
export function collectionWords(card: Json): string[] {
  const { evidence: _evidence, sources: _sources, ...sales } = card;
  let body = JSON.stringify(sales);
  for (const rule of RULES_ALLOWED) body = body.split(JSON.stringify(rule).slice(1, -1)).join("");
  return COLLECTION_WORDS.filter((word) => body.includes(word));
}

async function save(user: { id: string }, body: Json) {
  const slug = text(body.slug);
  if (!slug) throw new HttpError(400, "slug_required");
  const card = body.card;
  if (!isObject(card) || !isObject(card.project) || !isObject(card.summary) || !Array.isArray((card.summary as Json).key_facts)) {
    throw new HttpError(400, "card_invalid");
  }
  if (text((card.project as Json).slug) !== slug) throw new HttpError(400, "card_slug_mismatch");
  if ("sources" in card) throw new HttpError(400, "sources_not_in_card");
  const words = collectionWords(card);
  if (words.length) throw new HttpError(400, "collection_words_in_sales_text", words.join("، "));
  const status = STATUSES.includes(text(body.status)) ? text(body.status) : "active";
  const version = cairoToday();
  const now = new Date().toISOString();
  const { data, error } = await db.from("project_experts")
    .update({ card: { ...card, card_version: version }, card_version: version, status, updated_at: now, reviewed_at: now, note: `edited in admin by ${user.id}` })
    .eq("slug", slug)
    .select("slug,project_id,card,card_version,status,updated_at,reviewed_at")
    .maybeSingle();
  fail(error);
  if (!data) throw new HttpError(404, "card_not_found");
  return { ok: true, card: data };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  try {
    const body = (await req.json().catch(() => ({}))) as Json;
    const user = await requireUser(req);
    // ChatGPT's proposer link reads only; its changes go through Admin MCP proposals (tycoons-admin).
    if (user.role === "proposer" && !PROPOSER_READS.has(text(body.action))) return reply({ error: "proposer_read_only" }, 403);
    switch (text(body.action)) {
      case "list": return reply(await list());
      case "save": return reply(await save(user, body));
      case "developers": return reply(await developers());
      case "developer_save": return reply(await saveDeveloper(user, body));
      case "schedules": return reply(await schedules(body));
      case "schedule_save": return reply(await saveSchedule(user, body));
      case "schedule_upload_sign": return reply(await scheduleUploadSign(body));
      case "mcp_links": return reply(await mcpLinks(user));
      case "mcp_link_create": return reply(await mcpLinkCreate(user, body));
      case "mcp_link_revoke": return reply(await mcpLinkRevoke(user, body));
      case "link_questions": return reply(await linkQuestions());
      case "link_question_decide": return reply(await decideLinkQuestion(user, body));
      default: return reply({ error: "unknown_action" }, 400);
    }
  } catch (error) {
    if (error instanceof HttpError) return reply({ error: error.code, ...(error.detail ? { detail: error.detail } : {}) }, error.status);
    console.error(error);
    return reply({ error: "server_error" }, 500);
  }
});
