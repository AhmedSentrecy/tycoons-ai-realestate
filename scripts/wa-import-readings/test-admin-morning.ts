// «رسالة الصبح» end to end: the real wa-inbox builds, saves and sends it; the real wa-direct reads Ahmed's answers and
// carries them out. TEST DATA ONLY: the database is the in-memory fake, every outgoing request is answered here.
// Run: deno run --no-lock --no-config --allow-env --import-map=scripts/wa-import-readings/import_map_reader.json scripts/wa-import-readings/test-admin-morning.ts
import { deepStrictEqual as assertEquals, match, ok as assert } from "node:assert/strict";

Deno.env.set("SUPABASE_URL", "http://fake.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fake");
Deno.env.set("ANTHROPIC_API_KEY", "test-key-not-real");
const KEY = "test-intake-key-only-in-this-fixture", OWNER = "201002006693", GROUP = "g-site@g.us";
type Row = Record<string, unknown>;
const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
const update = (id: number, values: Row): Row => ({
  id, created_at: ago(5), message_date: ago(5), status: "pending", source_group: "Dev / Tai Tycoons", project_id: null, project_name: "", developer: "Dev",
  update_type: "offer", headline_ar: "", summary_ar: "", details: "", valid_until: null, ...values,
});
const tables: Record<string, Row[]> = {
  media_admin_settings: [
    { key: "wa_inbox_key", value: KEY }, { key: "wa_waha_base_url", value: "http://waha.invalid" }, { key: "wa_waha_key", value: "waha-test" },
    { key: "wa_command_owner", value: OWNER }, { key: "wa_command_mcp_key", value: "mcp-test" },
  ],
  admin_users: [{ id: "user-owner", role: "owner", display_name: "owner", active: true, created_at: ago(9000) }],
  wa_groups: [{ group_id: GROUP, name: "Website offers and updates", track: true }, { group_id: "g-dev@g.us", name: "Dev / Tai Tycoons", track: true }],
  developers: [], wa_ignored_names: [], wa_project_drafts: [], wa_unit_inbox: [], wa_message_log: [], wa_commands: [], ai_usage: [],
  projects: [
    { id: "p-sarai", name: "Sarai", slug: "sarai--madinet-masr", developer: "Madinet Masr", merged_into: null },
    { id: "p-solay", name: "Solay", slug: "solay--living-yards", developer: "Living Yards", merged_into: null },
  ],
  wa_project_aliases: [],
  wa_project_updates: [
    update(1, { project_id: "p-sarai", project_name: "Sarai", headline_ar: "عرض سراي: كاش باك 100 ألف وسنة إضافية", summary_ar: "كاش باك 100 ألف." }),
    update(2, { project_name: "Solay House", developer: "Living Yards", update_type: "launch", headline_ar: "إطلاق جديد: سولاي هاوس في التجمع بتسليم 3 سنين", message_date: ago(4) }),
    update(3, { project_name: "Needs project name", developer: "Madinet Masr", headline_ar: "مدينة مصر: خصم 100 ألف جنيه مع زيادة القسط السنوية" }),
    update(5, { project_id: "p-solay", project_name: "Solay", headline_ar: "خصم 50% للكاش على Solay" }),
    update(6, { project_id: "p-solay", project_name: "Solay", headline_ar: "عرض قديم 10%", created_at: ago(100), message_date: ago(100) }),
    update(7, { project_id: "p-solay", project_name: "Solay", headline_ar: "عرض مرفوض 12%", status: "ignored" }),
  ],
  admin_change_requests: [
    { id: 1, created_at: ago(3), entity: "unit", action: "update", status: "approved", summary: "واتساب تلقائي (Dev): تحديث", project_id: "p-sarai", before: { starting_price: 10_000_000 }, ops: [{ values: { starting_price: 10_500_000 } }] },
    { id: 2, created_at: ago(3), entity: "unit", action: "update", status: "approved", summary: "تعديل يدوي", project_id: "p-solay", before: { starting_price: 1 }, ops: [{ values: { starting_price: 2 } }] },
  ],
  website_leads: [{ id: "l1", created_at: ago(5), crm_status: "sent" }, { id: "l2", created_at: ago(4), crm_status: "failed" }, { id: "l3", created_at: ago(0.2), crm_status: "pending" }],
  wa_review_items: [{ id: 50, created_at: ago(24), batch: "2026-01-01", n: 60, kind: "offer", label: "سؤال قديم", tool: "whatsapp_update_apply", args: { id: 99 }, status: "open" }],
};
(globalThis as unknown as { __fakeDb: unknown }).__fakeDb = {
  nextId: 1000, unique: { wa_message_log: "message_id", media_admin_settings: "key" }, defaults: { wa_review_items: { status: "open" }, wa_commands: { status: "running" } }, tables,
};

const sent: { chatId: string; text: string }[] = [], tools: { name: string; args: Row }[] = [];
let claude = 0, wahaDown = false, toolDown = "";
/** What "Claude" reads in his next message (understand.ts), and what it was shown. */
let means: Row | null = { kind: "site_content" };
const asked: string[] = [];
globalThis.fetch = ((input: Request | URL | string, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input), body = init?.body ? String(init.body) : "";
  const json = (value: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(value), { status }));
  if (url === "http://waha.invalid/api/sendText") {
    if (wahaDown) return json({}, 500);
    sent.push(JSON.parse(body));
    return json({});
  }
  if (url === "https://tycoons-inv.com/mcp/admin/mcp-test") {
    const { name, arguments: args } = JSON.parse(body).params;
    if (toolDown === name) return json({ result: { isError: true, content: [{ text: "already_decided" }] } });
    tools.push({ name, args });
    // What the real tool does to the news of a name that is linked.
    if (name === "project_name_decide" && args.decision === "link") for (const row of tables.wa_project_updates) if (row.project_name === "Solay House") row.project_id = args.project;
    return json({ result: { content: [{ text: "{}" }] } });
  }
  if (url.startsWith("https://raw.githubusercontent.com/")) return json({ projects: { "sarai--madinet-masr": { h1: "كمبوند سراي مدينة مصر المستقبل سيتي — Sarai" } } });
  if (url.startsWith("https://api.anthropic.com/") && String(init?.body).includes("confirms_plan")) {
    asked.push(JSON.parse(String(init!.body)).messages[0].content);
    if (!means) return json({ error: { message: "busy" } }, 529);
    return json({ content: [{ type: "text", text: JSON.stringify({ kind: "actions", sure: true, confirms_plan: false, actions: [], reply: "", ...means }) }], stop_reason: "end_turn", usage: {} });
  }
  if (url.startsWith("https://api.anthropic.com/")) { claude++; return json({ content: [{ type: "text", text: JSON.stringify({ updates: [] }) }], stop_reason: "end_turn", usage: {} }); }
  return json({}, 404);
}) as typeof fetch;

type Handler = (req: Request) => Response | Promise<Response>;
let last: Handler = () => new Response("no handler");
(Deno as unknown as { serve: unknown }).serve = (h: Handler) => { last = h; return {}; };
await import("../../server/wa-inbox/index.ts");
const inbox = last;
await import("../../server/wa-direct/index.ts");
const direct = last;
assert(inbox !== direct);

const morning = async (body: Row = {}, key = KEY) => {
  const res = await inbox(new Request("http://fake.invalid/", { method: "POST", headers: { "content-type": "application/json", "x-intake-key": key }, body: JSON.stringify({ action: "morning_review", wait: true, force: true, ...body }) }));
  return { status: res.status, data: await res.json() as Row };
};
let n = 0;
const say = async (body: string, from = OWNER, group = GROUP) => {
  const before = sent.length;
  const res = await direct(new Request(`http://fake.invalid/?key=${KEY}`, { method: "POST", body: JSON.stringify({
    event: "message", payload: { from: group, participant: `${from}@c.us`, id: `fx.${++n}`, body, fromMe: false, _data: { Info: { PushName: "Ahmed" } } } }) }));
  assertEquals(res.status, 200);
  await new Promise((resolve) => setTimeout(resolve, 20));
  return sent.slice(before).map((message) => message.text);
};
const item = (at: number) => tables.wa_review_items.filter((row) => row.n === at).at(-1)!;

// ---------- 1) Without the key: refused. Dry: the text only, nothing sent, nothing saved ----------
assertEquals((await morning({}, "wrong-key-of-the-same-kind-of-length")).status, 401);
const dry = await morning({ dry: true });
assertEquals([sent.length, tables.wa_review_items.length], [0, 1]);

// ---------- 2) WhatsApp is down: nobody was asked, so the same questions come with the next message ----------
wahaDown = true;
assert((await morning()).status >= 500);
wahaDown = false;
assertEquals(tables.wa_review_items.filter((row) => row.status === "open").map((row) => row.n), [60], "what waited from before still waits");
for (const row of tables.wa_review_items.splice(1)) assertEquals([row.status, row.args], ["failed", {}]);
assertEquals(tables.media_admin_settings.some((row) => row.key === "wa_morning_last_at"), false);

// ---------- 3) The message: one, to his group only ----------
const result = await morning();
assertEquals([result.status, result.data.sent, result.data.items, sent.length, sent[0].chatId], [200, true, 3, 1, GROUP]);
const text = sent[0].text;
console.log(text, "\n");
assertEquals(text, dry.data.message);
assert(!/تقرير الصبح|صرف Claude|مراجعة الصبح|https?:/.test(text));
match(text, /⚠️ عميل من الموقع/);
match(text, /أسعار اتغيرت على الموقع: Sarai \(زيادة 5%\)/);
match(text, /مشروع Solay: خصم 50% للكاش على Solay \(للكلام بس، مش على الموقع\)/);
match(text, /1\. عرض Sarai: كاش باك 100 ألف وسنة إضافية\. أنزّله؟/);
assertEquals([item(1).kind, item(2).kind, item(3).kind], ["offer", "name", "project"]);
assertEquals(tables.wa_review_items[0].status, "expired");

// ---------- 3b) A second run on the same day sends nothing and closes nothing ----------
assertEquals((await morning({ force: false })).data.skipped, "sent_today");
assertEquals([sent.length, item(1).status], [1, "open"]);

// ---------- 4) What is not an answer from him changes nothing ----------
await say("نفذ 1", "201111111111");
await say("نفذ 1", OWNER, "g-dev@g.us");
await say("نفذ 7");
await say("2 كمان");
await say("3 دقايق وهبعتلكم");
await say("3 شقق في سراي بمقدم 5% على 8 سنين");
assertEquals([tools.length, sent.length, item(1).status], [0, 1, "open"]);

// ---------- 5) "نفذ 1": the offer goes on the site, the site is rebuilt, no AI is asked ----------
const spent = claude;
const run = await say("نفذ 1");
assertEquals(tools.map((tool) => tool.name), ["whatsapp_update_apply", "rebuild_site"]);
assertEquals(tools[0].args, { id: 1, offer: { title_ar: "عرض سراي: كاش باك 100 ألف وسنة إضافية", body_ar: "كاش باك 100 ألف." } });
assertEquals([item(1).status, claude], ["done", spent]);
match(run.at(-1)!, /✅ عرض Sarai/);

// ---------- 6) A question about a project: "نفذ" is not enough; an unknown name is asked again; the name settles it ----------
tools.length = 0;
match((await say("نفذ 3")).at(-1)!, /دي محتاجة أعرف تبع أنهي مشروع/);
match((await say("3 تبع مدينة الأحلام")).at(-1)!, /مالقتش على الموقع مشروع/);
assertEquals([tools.length, item(3).status], [0, "open"]);
match((await say("3 تبع سراي")).at(-1)!, /اتسجل على Sarai\. أنزّله على الموقع؟/);
assertEquals([tables.wa_project_updates[2].project_id, item(3).kind, item(3).status], ["p-sarai", "offer", "open"]);
await say("نفذ 3");
assertEquals([tools[0].args.id, item(3).status], [3, "done"]);

// ---------- 7) A name we have no page for: linked to a project of ours, then the same question about the site ----------
tools.length = 0;
match((await say("claude 2 Solay")).at(-1)!, /اتسجل على Solay\. أنزّله على الموقع؟/);
assertEquals(tools[0], { name: "project_name_decide", args: { key: "solayhouse", decision: "link", project: "p-solay" } });
match((await say("لا 2")).at(-1)!, /سيبتها/);
assertEquals([item(2).status, item(2).result, tools.length], ["done", "skipped", 1]);
assertEquals(claude, spent, "answers never cost an AI call");

// ---------- 7b) A number of an older question: nothing is carried out, and he is told ----------
tools.length = 0;
match((await say("نفذ 1")).at(-1)!, /رقم ده خلص أو من رسالة قديمة/);
assertEquals(tools.length, 0);

// ---------- 8) The next morning: nothing is asked twice, and only what is new is told ----------
tables.wa_project_updates.push(update(4, { project_name: "Kay 90", developer: "Kandeel", update_type: "payment_plan", headline_ar: "خطة سداد كاي 90: مقدم 10%", created_at: new Date().toISOString() }));
const next = await morning();
assertEquals(next.data.items, 1);
match(sent.at(-1)!.text, /4\. مشروع Kay 90 \(Kandeel\) مش على الموقع/);
assert(!/Sarai|Solay/.test(sent.at(-1)!.text));
tools.length = 0;
match((await say("4 جديد")).at(-1)!, /اتفتحله ملف مشروع جديد/);
assertEquals(tools[0].args, { key: "kay90", decision: "new", developer: "Kandeel" });

// ---------- 9) A tool that refuses is said in plain words ----------
tables.wa_project_updates.push(update(20, { project_id: "p-solay", project_name: "Solay", headline_ar: "خصم 15% على التقسيط", created_at: new Date().toISOString() }));
await morning();
toolDown = "whatsapp_update_apply";
match((await say("نفذ الكل")).at(-1)!, /⚠️ عرض Solay: خصم 15% على التقسيط: اتعمل قبل كده/);
toolDown = "";

// ---------- 10) A quiet day is two lines ----------
await morning();
assertEquals(sent.at(-1)!.text, "صباح الخير يا أحمد، أنا الأدمن\n\n⚠️ عميل من الموقع لسه ما وصلش الـ CRM. بص عليه في الأدمن.\n\nمفيش جديد، ومفيش حاجة محتاجاك النهارده.");
console.log("morning message end to end: ok");
