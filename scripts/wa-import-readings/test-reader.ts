// End-to-end test of the WhatsApp reader (server/wa-direct/index.ts) after the cost rules of 13 Dec 2026. TEST DATA ONLY.
// The real function runs in Deno. Nothing leaves the machine: the database is the in-memory fake, and every outgoing
// request (Claude, wa-inbox, the WAHA file download) is answered here and recorded, so the test can say exactly which
// model was asked, how often, and with what.
// Run: deno run --no-lock --no-config --allow-env=SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,ANTHROPIC_API_KEY \
//        --import-map=scripts/wa-import-readings/import_map_reader.json scripts/wa-import-readings/test-reader.ts
import { deepStrictEqual as assertEquals, ok as assert } from "node:assert/strict";

Deno.env.set("SUPABASE_URL", "http://fake.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fake");
Deno.env.set("ANTHROPIC_API_KEY", "test-key-not-real");
const KEY = "test-intake-key-only-in-this-fixture";
type Row = Record<string, unknown>;

(globalThis as unknown as { __fakeDb: unknown }).__fakeDb = {
  nextId: 1,
  unique: { wa_message_log: "message_id" },
  tables: {
    media_admin_settings: [{ key: "wa_inbox_key", value: KEY }, { key: "wa_reader_daily_cap", value: "3.5" }],
    wa_groups: [
      { group_id: "g-mar@g.us", name: "Marakez / Tai Tycoons", track: true, developer: "Marakez" },
      { group_id: "g-brokers@g.us", name: "New Cairo deals", track: true, developer: null },
      { group_id: "g-con@g.us", name: "Concrete 🤝 Tai Tycoons", track: true, developer: null },
    ],
    developers: [{ name: "Marakez", aliases: [] }, { name: "Concrete Development", aliases: ["Concrete"] }],
    projects: [
      { name: "DISTRICT 5", developer: "Marakez", location: "South New Cairo", merged_into: null },
      { name: "Jiwar Residence", developer: "Concrete Development", location: "6th Settlement, New Cairo", merged_into: null },
    ],
    wa_message_log: [] as Row[], ai_usage: [] as Row[], wa_sheet_seen: [],
  },
};
const { fakeDb } = await import("./fake-supabase.ts");
const db = fakeDb();
const logs = () => db.tables.wa_message_log;
const logOf = (id: string) => logs().find((row) => row.message_id === id)!;

// ---------- everything the function sends out is answered here ----------
const claude: { model: string; system: number; text: string; image: boolean }[] = [];
const intake: Row[] = [];
/** What "Claude" answers, by model: the test sets it before each message. */
let answers: Record<string, Row> = {};
/** When set, the answer depends on the text that was sent. */
let answerTo: ((text: string, model: string) => Row) | null = null;
/** When set, Claude answers with this error status (the API is busy or the request is refused). */
let apiDown = 0;
/** Claude takes longer than we wait. */
let apiSlow = false;
/** wa-inbox does not answer in time. */
let intakeDown = false;
const files: Record<string, Uint8Array> = {};
globalThis.fetch = ((input: Request | URL | string, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("https://api.anthropic.com/")) {
    const body = JSON.parse(String(init?.body));
    const content = body.messages[0].content as Row[];
    claude.push({ model: body.model, system: String(body.system[0].text).length, text: String(content[0].text), image: content.some((part) => part.type === "image") });
    if (apiSlow) return Promise.reject(new DOMException("Signal timed out.", "TimeoutError"));
    if (apiDown) return Promise.resolve(new Response(JSON.stringify({ error: { message: "fixture error" } }), { status: apiDown }));
    const answer = answerTo?.(String(content[0].text), body.model) ?? answers[body.model] ?? { is_inventory: false, message_note: "not inventory", units: [] };
    if (answer.busy) return Promise.resolve(new Response(JSON.stringify({ error: { message: "busy" } }), { status: 529 }));
    return Promise.resolve(new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(answer) }], stop_reason: "end_turn", usage: { input_tokens: 3000, output_tokens: 500 } }), { status: 200 }));
  }
  if (url.endsWith("/functions/v1/wa-inbox")) {
    const form = Object.fromEntries(new URLSearchParams(String(init?.body)));
    if (form.action === "track") return Promise.resolve(new Response(JSON.stringify({ track: true }), { status: 200 }));
    if (intakeDown) return Promise.reject(new Error("The operation was aborted due to timeout"));
    const units = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(form.units_b64), (c) => c.charCodeAt(0)))).units as Row[];
    intake.push({ message_id: form.message_id, units });
    return Promise.resolve(new Response(JSON.stringify({ stored: units.length }), { status: 200 }));
  }
  if (files[url]) return Promise.resolve(new Response(files[url], { status: 200 }));
  return Promise.resolve(new Response("not found", { status: 404 }));
}) as typeof fetch;

let handler: (req: Request) => Response | Promise<Response> = () => new Response("no handler");
(Deno as unknown as { serve: unknown }).serve = (h: typeof handler) => { handler = h; return {}; };
await import("../../server/wa-direct/index.ts");

let n = 0;
const send = async (group: string, body: string, media?: { url: string; mimetype: string; filename?: string }, sender = "Agent") => {
  const id = `fixture.wa.${++n}`;
  const res = await handler(new Request(`http://fake.invalid/?key=${KEY}`, { method: "POST", body: JSON.stringify({
    event: "message", payload: { from: group, id, body, fromMe: false, ...(media ? { media } : {}), _data: { Info: { PushName: sender } } } }) }));
  assertEquals(res.status, 200);
  return id;
};
const unit = (o: Row = {}): Row => ({ project_name: "DISTRICT 5", developer: "Marakez", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 126, starting_price: 14_216_000,
  payment_plans: [{ kind: "installment", down_payment_pct: 5, years: 8, discount_pct: 0, price: 0, later: "" }], ...o });
const reading = (units: Row[], updates: Row[] = []) => ({ is_inventory: true, message_note: "", units, updates });
const HAIKU = "claude-haiku-5-5", SONNET = "claude-sonnet-5-5";
const TEXT = "DISTRICT 5 by Marakez: apartment 2 bedrooms 126 sqm, total price 14,216,000 EGP, 5% down payment over 8 years. Call 01000000001";

// ---------- 1) A text message: the small model, a short prompt, only the group's developer's projects ----------
answers = { [HAIKU]: reading([unit()]) };
const m1 = await send("g-mar@g.us", TEXT);
assertEquals(claude.length, 1);
assertEquals(claude[0].model, HAIKU);
assert(claude[0].system < 12_000, "the fixed prompt no longer carries the whole site");
assert(claude[0].text.includes("KNOWN PROJECTS (developer of this group: Marakez): DISTRICT 5 = South New Cairo"));
assert(!claude[0].text.includes("Jiwar Residence"), "another developer's projects do not ride along");
assertEquals([logOf(m1).status, logOf(m1).units_stored], ["stored", 1]);
assertEquals(intake.length, 1);
assertEquals(db.tables.ai_usage.map((row) => [row.source, row.model]), [["wa_reader_text", HAIKU]]);

// ---------- 2) The same announcement in another group, signed by another agent: not read again ----------
const m2 = await send("g-brokers@g.us", TEXT.replace("01000000001", "01222222222"), undefined, "Other agent");
assertEquals([claude.length, logOf(m2).status], [1, "duplicate_content"]);
assert(String(logOf(m2).error).includes("same text as message"));

// ---------- 3) A group with no developer set: named in its title; no developer at all: every project name ----------
answers = {};
await send("g-con@g.us", "Jiwar Residence new units available now, prices start 6,831,000 EGP for 138 sqm");
assert(claude[1].text.includes("KNOWN PROJECTS (developer of this group: Concrete Development): Jiwar Residence = 6th Settlement, New Cairo"));
await send("g-brokers@g.us", "Looking for units: any 3 bedroom apartment under 9,000,000 in New Cairo please");
assert(claude[2].text.includes('KNOWN PROJECTS (all developers, written "projects @ developer"): DISTRICT 5 @ Marakez | Jiwar Residence @ Concrete Development'));
assertEquals(logs().at(-1)!.status, "not_inventory");

// ---------- 4) A photo of a price table: the small model reads, and the dense table goes to the strong model ----------
files["http://waha.invalid/files/table.jpg"] = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const table = Array.from({ length: 6 }, (_, i) => unit({ area_sqm: 100 + i * 10, starting_price: 11_000_000 + i * 1_000_000 }));
answers = { [HAIKU]: reading(table.map((row) => ({ ...row, starting_price: 1 }))), [SONNET]: reading(table) };
const before = claude.length;
const m4 = await send("g-mar@g.us", "Updated availability", { url: "http://waha.invalid/files/table.jpg", mimetype: "image/jpeg", filename: "table.jpg" });
assertEquals(claude.slice(before).map((call) => [call.model, call.image]), [[HAIKU, true], [SONNET, true]]);
assertEquals([logOf(m4).status, logOf(m4).units_found, logOf(m4).error], ["stored", 6, "read twice: price_per_meter"]);
assertEquals((intake.at(-1)!.units as Row[])[0].starting_price, 11_000_000, "the strong model's reading is the one kept");
assertEquals(db.tables.ai_usage.at(-1)!.source, "wa_reader_image_check");

// ---------- 5) The very same photo forwarded to another group: not read again. Same caption, other photo: read ----------
const m5 = await send("g-brokers@g.us", "Updated availability", { url: "http://waha.invalid/files/table.jpg", mimetype: "image/jpeg", filename: "IMG-1.jpg" });
assertEquals([claude.length, logOf(m5).status], [before + 2, "duplicate_content"]);
files["http://waha.invalid/files/other.jpg"] = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9, 9]);
answers = { [HAIKU]: reading([unit({ area_sqm: 164, bedrooms_text: "3", starting_price: 21_158_000 })]) };
const m5b = await send("g-mar@g.us", "Updated availability", { url: "http://waha.invalid/files/other.jpg", mimetype: "image/jpeg", filename: "table.jpg" });
assertEquals([logOf(m5b).status, claude.at(-1)!.model, claude.length], ["stored", HAIKU, before + 3], "one clean unit: the small model is enough");

// ---------- 6) A plan that does not add up in a text message: the strong model re-reads it ----------
answers = {
  [HAIKU]: reading([unit({ project_name: "Jiwar Residence", developer: "Concrete Development", area_sqm: 138, starting_price: 6_831_000,
    payment_plans: [{ kind: "installment", down_payment_pct: 10, years: 10, discount_pct: 10, price: 4_781_700, later: "" }] })]),
  [SONNET]: reading([unit({ project_name: "Jiwar Residence", developer: "Concrete Development", area_sqm: 138, starting_price: 6_831_000,
    payment_plans: [{ kind: "installment", down_payment_pct: 10, years: 10, discount_pct: 10, price: 6_147_900, later: "" }, { kind: "installment", down_payment_pct: 15, years: 8, discount_pct: 30, price: 4_781_700, later: "" }] })]),
};
const m6 = await send("g-con@g.us", "JIWAR Residence 138 sqm 6,831,000. 10% over 10 years with 10% discount = 6,147,900. 15% over 8 years with 30% discount = 4,781,700");
assertEquals(logOf(m6).error, "read twice: plan_error");
assertEquals(((intake.at(-1)!.units as Row[])[0].payment_plans as Row[]).length, 2);

// ---------- 7) The day's cap: ordinary messages wait, a launch is still read, nothing is lost ----------
const spentSoFar = (db.tables.ai_usage as Row[]).reduce((sum, row) => sum + Number(row.cost_usd), 0);
assert(spentSoFar > 0 && spentSoFar < 0.2, `a day of this test costs cents: ${spentSoFar}`);
db.tables.ai_usage.push({ source: "wa_research", model: SONNET, cost_usd: 3.0, created_at: new Date().toISOString() });
const calls = claude.length;
answers = { [HAIKU]: reading([unit({ area_sqm: 90, bedrooms_text: "1", starting_price: 9_021_000 })]) };
const m7 = await send("g-mar@g.us", "Crescent Walk apartment 1 bedroom 90 sqm total 9,021,000 EGP over 10 years");
assertEquals([logOf(m7).status, claude.length], ["waiting_budget", calls], "85% of the cap is spent: it waits, and costs nothing");
const m7b = await send("g-mar@g.us", "NEW LAUNCH District 5 phase 2: EOI 100,000 EGP, prices from 9,021,000 for 90 sqm");
assertEquals([logOf(m7b).status, claude.length], ["stored", calls + 1], "a launch may use the reserved 15%");
db.tables.ai_usage.push({ source: "wa_reader", model: SONNET, cost_usd: 0.6, created_at: new Date().toISOString() });
const m7c = await send("g-mar@g.us", "NEW LAUNCH Ramla: EOI 200,000 EGP, chalets from 22,176,000 for 131 sqm");
assertEquals(logOf(m7c).status, "waiting_budget", "the whole cap is spent: even a launch waits");

// ---------- 8) The next day (yesterday's spend no longer counts): the drain reads what waited, the launch first ----------
for (const row of db.tables.ai_usage as Row[]) row.created_at = new Date(Date.now() - 2 * 86_400_000).toISOString();
const order: string[] = [];
const seenBefore = intake.length;
const drain = await handler(new Request("http://fake.invalid/", { method: "POST", headers: { "x-intake-key": KEY }, body: JSON.stringify({ action: "drain" }) }));
assertEquals(await drain.json(), { waiting: 2, read: 2, given_up: 0, backlog: 0, payments: { read: 0, filed: 0 } });
for (const item of intake.slice(seenBefore)) order.push(String(item.message_id));
assertEquals(order, [m7c, m7], "the launch is read before the ordinary message");
assertEquals([logOf(m7).status, logOf(m7c).status], ["stored", "stored"]);
assertEquals((await handler(new Request("http://fake.invalid/?key=wrong", { method: "POST", body: JSON.stringify({ action: "drain" }) }))).status, 401);

// ---------- 8b) The credit ran out (30 Dec 2026 to 1 Jan 2027): nothing is lost, and it is read once the API answers again ----------
answers = { [HAIKU]: reading([unit({ area_sqm: 77, bedrooms_text: "1", starting_price: 8_100_000 })]) };
apiDown = 403;
const m8 = await send("g-mar@g.us", "Crescent Walk studio 77 sqm total 8,100,000 EGP over 9 years");
const m8b = await send("g-mar@g.us", "Crescent Walk garden 79 sqm total 8,300,000 EGP over 9 years");
assertEquals([logOf(m8).status, logOf(m8b).status], ["waiting_budget", "waiting_budget"], "the API refused us: both wait");
const callsDown = claude.length;
const downDrain = await (await handler(new Request("http://fake.invalid/", { method: "POST", headers: { "x-intake-key": KEY }, body: JSON.stringify({ action: "drain" }) }))).json();
assertEquals([downDrain.read, claude.length - callsDown], [0, 2], "still refused: two tries, then it stops");
assertEquals([logOf(m8).status, logOf(m8b).status], ["waiting_budget", "waiting_budget"]);
apiDown = 0;
const upDrain = await (await handler(new Request("http://fake.invalid/", { method: "POST", headers: { "x-intake-key": KEY }, body: JSON.stringify({ action: "drain" }) }))).json();
assertEquals(upDrain.read, 2);
assertEquals([logOf(m8).status, logOf(m8b).status], ["stored", "stored"], "read after the credit came back");

// One message refused by itself: it is an error once, and the ones behind it are read.
apiDown = 403;
const m8c = await send("g-mar@g.us", "Crescent Walk loft 81 sqm total 8,500,000 EGP over 9 years");
const m8d = await send("g-mar@g.us", "Crescent Walk NEW LAUNCH bad one 83 sqm total 8,700,000 EGP over 9 years");
apiDown = 0;
const keep = globalThis.fetch;
globalThis.fetch = ((input: Request | URL | string, init?: RequestInit) => String(init?.body ?? "").includes("bad one")
  ? Promise.resolve(new Response(JSON.stringify({ error: { message: "refused" } }), { status: 403 })) : keep(input, init)) as typeof fetch;
await handler(new Request("http://fake.invalid/", { method: "POST", headers: { "x-intake-key": KEY }, body: JSON.stringify({ action: "drain" }) }));
globalThis.fetch = keep;
assertEquals([logOf(m8d).status, logOf(m8c).status], ["error", "stored"]);

// ---------- 9) A message that waited more than 3 days is given up, not read ----------
logs().push({ id: 9001, message_id: "fixture.old", group_id: "g-mar@g.us", group_name: "Marakez / Tai Tycoons", kind: "text", body: TEXT + " again", status: "waiting_budget", created_at: new Date(Date.now() - 4 * 86_400_000).toISOString() });
const late = await handler(new Request("http://fake.invalid/", { method: "POST", headers: { "x-intake-key": KEY }, body: JSON.stringify({ action: "drain" }) }));
assertEquals((await late.json()).read, 0);
assertEquals(logOf("fixture.old").status, "budget_expired");

// ---------- 10) «وقّف كل الأتمتة»: nothing is read, nothing is drained ----------
db.tables.media_admin_settings.push({ key: "wa_automation_paused", value: "on" });
const total = claude.length;
const m10 = await send("g-mar@g.us", "DISTRICT 5 duplex 3 bedrooms 218 sqm total 24,051,000 EGP over 8 years");
assertEquals([logOf(m10).status, claude.length], ["paused", total]);
assertEquals(await (await handler(new Request("http://fake.invalid/", { method: "POST", headers: { "x-intake-key": KEY }, body: JSON.stringify({ action: "drain" }) }))).json(), { paused: true });

// ---------- 11) «قراية الصور» off: a photo is kept, not read, and costs nothing; text is still read ----------
db.tables.media_admin_settings.splice(db.tables.media_admin_settings.findIndex((row: Row) => row.key === "wa_automation_paused"), 1);
db.tables.media_admin_settings.push({ key: "wa_read_images", value: "off" });
files["http://waha.invalid/files/third.jpg"] = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 7, 7, 7, 7]);
const before11 = claude.length;
const m11 = await send("g-mar@g.us", "Availability", { url: "http://waha.invalid/files/third.jpg", mimetype: "image/jpeg", filename: "third.jpg" });
assertEquals([logOf(m11).status, claude.length], ["kind_off", before11]);
answers = { [HAIKU]: reading([unit({ area_sqm: 140, bedrooms_text: "3", starting_price: 18_000_000 })]) };
const m11b = await send("g-mar@g.us", "DISTRICT 5 apartment 3 bedrooms 140 sqm total 18,000,000 EGP 5% over 8 years, ready to move soon");
assertEquals([logOf(m11b).status, claude.length], ["stored", before11 + 1]);

// ---------- 12) Project news (16 Dec 2026): read in the same call as the units, kept for the admin's review ----------
const news = (o: Row = {}): Row => ({ project_name: "DISTRICT 5", developer: "Marakez", project_match: "Existing", update_type: "offer", down_payment_text: "", installments_text: "",
  delivery_text: "", finishing: "", valid_until: "2026-12-31", details: "10% cashback until 31 December.", headline_ar: "كاش باك 10% لحد 31 ديسمبر", summary_ar: "", ...o });
const updatesOf = (id: string) => ((logOf(id).ai_updates as { updates?: Row[] } | null)?.updates ?? []).map((row) => [row.project_name, row.update_type]);
let calls12 = claude.length;
answers = { [HAIKU]: { is_inventory: false, message_note: "offer only", units: [], updates: [news()] } };
const m12 = await send("g-mar@g.us", "District 5: 10% cashback on all units until 31 December 2026");
assertEquals([logOf(m12).status, updatesOf(m12), claude.length - calls12], ["project_update", [["DISTRICT 5", "offer"]], 1], "an offer with no units is kept, with one call");
assert(logOf(m12).updates_checked_at);
// With units: the offer stays; the plan and delivery of the same project are already on its units; broker-only lines go.
answers = { [HAIKU]: reading([unit({ area_sqm: 101 })], [news(), news({ update_type: "payment_plan", details: "5% over 8 years" }), news({ update_type: "delivery", details: "2029" }),
  news({ project_name: "Ramla", update_type: "payment_plan", details: "5% over 10 years" }), news({ project_name: "Aeon", details: "Commission 5% for brokers", headline_ar: "عمولة 5%" })]) };
const m12b = await send("g-mar@g.us", "District 5 two bedrooms 101 sqm 14,216,000 EGP, 10% cashback until 31 December. Ramla 5% over 10 years");
assertEquals([logOf(m12b).status, updatesOf(m12b)], ["stored", [["DISTRICT 5", "offer"], ["Ramla", "payment_plan"]]]);
// The strong model read again: its news is the one kept.
answers = { [HAIKU]: reading([unit({ starting_price: 1000, area_sqm: 102 })], [news({ update_type: "other" })]), [SONNET]: reading([unit({ area_sqm: 102 })], [news({ update_type: "launch" })]) };
assertEquals(updatesOf(await send("g-mar@g.us", "District 5 launch, two bedrooms 102 sqm 14,216,000 EGP")), [["DISTRICT 5", "launch"]]);
// Nothing new: nothing stored, but the message counts as checked.
answers = { [HAIKU]: reading([unit({ area_sqm: 103 })]) };
const m12c = await send("g-mar@g.us", "District 5 two bedrooms 103 sqm 14,216,000 EGP");
assertEquals([logOf(m12c).ai_updates, Boolean(logOf(m12c).updates_checked_at)], [null, true]);

// ---------- 13) The backlog: off by default; then each old message once, its news only, inside the cap ----------
const old = (id: string, o: Row) => logs().push({ id: 9100 + logs().length, message_id: id, group_id: "g-mar@g.us", group_name: "Marakez / Tai Tycoons", kind: "text", updates_checked_at: null, created_at: new Date(Date.now() - 5 * 86_400_000).toISOString(), ...o });
old("old.offer", { status: "not_inventory", body: "Old offer District 5 cashback 12" });
old("old.units", { status: "stored", body: "Old units District 5 104 sqm" });
old("old.paused", { status: "paused", body: "Paused District 5 two bedrooms 105 sqm 14,216,000 EGP" });
old("old.gone", { status: "stored", kind: "pdf", body: "", media_url: "http://waha.invalid/files/gone.pdf" });
old("old.before", { status: "stored", body: "Before the date", created_at: new Date(Date.now() - 40 * 86_400_000).toISOString() });
db.tables.wa_unit_inbox = [{ id: 1, message_id: "old.units", project_name: "DISTRICT 5" }];
logOf(m10).updates_checked_at = new Date().toISOString(); // paused earlier in this file: not part of this check
const drainNow = async () => (await handler(new Request("http://fake.invalid/", { method: "POST", headers: { "x-intake-key": KEY }, body: JSON.stringify({ action: "drain" }) }))).json();
answers = { [HAIKU]: { ...reading([unit({ area_sqm: 105 })], [news(), news({ update_type: "payment_plan" })]) } };
calls12 = claude.length;
assertEquals([(await drainNow()).backlog, claude.length], [0, calls12], "no date set: the backlog costs nothing");
db.tables.media_admin_settings.push({ key: "wa_updates_backlog_since", value: new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10) });
const intakes = intake.length;
assertEquals((await drainNow()).backlog, 4);
assertEquals(claude.length - calls12, 3, "the PDF that is gone, with no caption, is not asked about");
assertEquals([logOf("old.offer").status, updatesOf("old.offer").length], ["project_update", 2]);
assertEquals([logOf("old.units").status, updatesOf("old.units")], ["stored", [["DISTRICT 5", "offer"]]], "its units already say the plan");
assertEquals([logOf("old.paused").status, updatesOf("old.paused").length], ["stored", 1]);
assertEquals(intake.slice(intakes).map((row) => row.message_id), ["old.paused"], "only the paused message brings units: nothing enters twice");
assertEquals(logOf("old.before").updates_checked_at, null);
assertEquals([(await drainNow()).backlog, claude.length - calls12], [0, 3], "every message once");
old("old.late", { status: "stored", body: "Another old one" });
db.tables.ai_usage.push({ source: "wa_reader", model: SONNET, cost_usd: 3.2, created_at: new Date().toISOString() });
assertEquals((await drainNow()).backlog, 0, "the day's cap holds for the backlog too");
db.tables.ai_usage.pop();
// The API is busy: nothing is lost, the run stops at once, and the messages are read when it is back.
for (let i = 0; i < 10; i++) old(`old.busy.${i}`, { status: i ? "stored" : "paused", body: `Busy District 5 offer ${i}` });
const isWaiting = () => logs().filter((row) => /^old\.(busy|late)/.test(String(row.message_id)) && !row.updates_checked_at).length;
for (const status of [429, 529, 401]) {
  apiDown = status;
  calls12 = claude.length;
  assertEquals((await drainNow()).backlog, 0);
  assert(claude.length - calls12 <= 3, "one try per worker, then the run stops");
  assertEquals([isWaiting(), logOf("old.busy.0").status], [11, "paused"], `API ${status}: every message still waits`);
}
// The cause is not Claude (the file host is down): the message is not handed back, so it cannot block the rest or be paid twice.
apiDown = 0;
intakeDown = true;
calls12 = claude.length;
await drainNow();
assertEquals([logOf("old.busy.0").status, Boolean(logOf("old.busy.0").updates_checked_at)], ["error", true]);
intakeDown = false;
for (let i = 1; i < 10; i++) Object.assign(logOf(`old.busy.${i}`), { updates_checked_at: null, status: "stored" });
// A message the API refuses (400) is not tried for ever and does not block the rest.
apiDown = 400;
await drainNow();
assertEquals(isWaiting(), 0);
apiDown = 0;

// An answer that takes too long is not tried again and again.
old("old.slow", { status: "stored", body: "Slow District 5" });
apiSlow = true;
calls12 = claude.length;
await drainNow(); await drainNow();
assertEquals([claude.length - calls12, Boolean(logOf("old.slow").updates_checked_at)], [1, true]);
apiSlow = false;
// An old paused message that must wait for room in the cap is not thrown away for its age; an ordinary one still is.
old("old.waits", { status: "waiting_budget", body: "Old one taken up today", updates_checked_at: new Date().toISOString() });
old("old.expires", { status: "waiting_budget", body: "Old one never taken up" });
db.tables.ai_usage.push({ source: "wa_reader", model: SONNET, cost_usd: 3.4, created_at: new Date().toISOString() });
await drainNow();
assertEquals([logOf("old.waits").status, logOf("old.expires").status], ["waiting_budget", "budget_expired"]);
db.tables.ai_usage.pop();

// ---------- 14) Broker-only lines never enter the list, however they are written ----------
const { projectUpdates } = await import("../../server/wa-direct/updates.ts");
for (const line of ["عمولات 6%", "عمولة 5%", "كوميشن 5%", "انسنتف 1%", "إنسنتيف 1%", "بونص 50 ألف", "commissions 5%", "Incentive 1%", "حوافز البيع"]) {
  assertEquals(projectUpdates([news({ headline_ar: line })]), [], line);
  assertEquals(projectUpdates([news({ installments_text: line })]), [], line);
}
for (const line of ["5% للسيلز", "com 5%", "comm 4%", "Sales team gets 2%", "الكوميشن 5%"]) assertEquals(projectUpdates([news({ headline_ar: line })]), [], line);
// A broker line inside real news: the news stays, the line goes. Words that only look alike stay.
const mixed = projectUpdates([news({ update_type: "launch", headline_ar: "إطلاق مرحلة جديدة", details: "New phase from EGP 5.5M, 10% down. Commission 4%.", summary_ar: "مرحلة جديدة بمقدم 10%، عمولة 4%" })])[0];
assertEquals([mixed.details, mixed.summary_ar], ["New phase from EGP 5.5M 10% down.", "مرحلة جديدة بمقدم 10%"]);
for (const line of ["بدون عمولة إدارية للعميل", "الخطة المعمولة للمرحلة", "No commission for the buyer", "خصم 10% للمبيعات الكاش"]) assertEquals(projectUpdates([news({ headline_ar: line })]).length, 1, line);
assertEquals(projectUpdates([news()]).length, 1);

// ---------- 15) A very long price list is read in parts, each with the whole text (17 Dec 2026) ----------
const { listParts, partText, pricedLine } = await import("../../server/wa-direct/parts.ts");
for (const line of ["• 2BR from 9,540,000", "* Standalone 175m: 25.5M", "• Clinics: Starting 7.5M", "apartments 1 bedrooms st 9 Million", "السعر 6.3 مليون", "Price 14216000"]) assert(pricedLine(line), line);
for (const line of ["• 5% Down Payment", "Delivery: 3 Years", "Installments: 1.5% - 12 Years | Delivery: 2.5 Years", "Area: 120m", "* 120 m²", "Project 0 - Apartment 100m", "", "01115207578 call"]) assert(!pricedLine(line), line);
const section = (name: string, n: number) => [`*${name}*`, "5% down over 8 years", ...Array.from({ length: n }, (_, i) => `• Type ${name}${i} ${100 + i}m: ${(5 + i / 10).toFixed(1)}M`), ""];
const longList = ["Developer X all projects", "Delivery 3 years for all", "", ...section("A", 15), ...section("B", 15), ...section("C", 15), ...section("D", 11), "Call me"].join("\n");
assertEquals(listParts(section("A", 30).join("\n")), [], "an ordinary list is read in one call, as before");
const ranges = listParts(longList), lines = longList.split("\n");
assertEquals([ranges[0][0], ranges.at(-1)![1]], [0, lines.length]);
ranges.forEach((range, i) => { if (i) assertEquals(range[0], ranges[i - 1][1], "no line is lost and none is read twice"); });
assert(ranges.every(([from, to]) => lines.slice(from, to).filter(pricedLine).length <= 20));
assert(partText(longList, ranges[1], 1, ranges.length).includes("Delivery 3 years for all"), "each part sees the whole text");
// Claude answers for the marked lines only.
const readPart = (asked: string) => {
  const part = asked.includes("<<<PART>>>") ? asked.split("\n<<<PART>>>\n")[1].split("\n<<<END PART>>>")[0] : asked;
  const units = part.split("\n").filter(pricedLine).map((line) => { const m = line.match(/Type (\w+) (\d+)m: ([\d.]+)M/)!; return unit({ project_name: `P${m[1][0]}`, unit_type: "Apartment", area_sqm: Number(m[2]), starting_price: Math.round(Number(m[3]) * 1e6) }); });
  return reading(units, part.includes("*C*") ? [news({ project_name: "PC" })] : []);
};
answerTo = readPart;
let before15 = claude.length;
const m15 = await send("g-mar@g.us", longList);
assertEquals(claude.length - before15, ranges.length, "one call per part, and no second reading");
assertEquals([logOf(m15).status, logOf(m15).units_found, updatesOf(m15).length], ["stored", 56, 1]);
assertEquals(intake.slice(-2).map((one) => one.units.length), [50, 6], "every unit once, 50 at a time");
assert(String(logOf(m15).error).startsWith(`read in ${ranges.length} parts`));
// A price under its unit's name, with no blank lines: the name is never cut from its price.
const blocks = Array.from({ length: 40 }, (_, i) => `Villa ${i}\nArea 250m\nPrice ${5_000_000 + i}`).join("\n"), blockLines = blocks.split("\n");
assert(listParts(blocks).length > 1 && listParts(blocks).every(([from]) => blockLines[from].startsWith("Villa")));
// One part is refused for a moment: asked once more, and the list enters whole.
let busy = 1;
answerTo = (asked) => asked.includes("this is part 2.") && busy-- > 0 ? { busy: true } : readPart(asked);
const m15c = await send("g-mar@g.us", longList.replace("Call me", "Call him"));
assertEquals([logOf(m15c).status, logOf(m15c).units_found], ["stored", 56]);
// One part fails for good: nothing half-read enters, the message shows the error.
answerTo = (asked) => asked.includes("this is part 2.") ? (() => { throw new Error("fixture part failure"); })() : readPart(asked);
const intakes15 = intake.length;
const m15b = await send("g-mar@g.us", longList.replace("Call me", "Call us"));
assertEquals([logOf(m15b).status, intake.length], ["error", intakes15]);
answerTo = null;

// ---------- 15) A client answers Sara on her phone: through the CRM and back from the same number (private.ts) ----------
const setting = (key: string, value: string) => {
  const rows = db.tables.media_admin_settings as Row[];
  const row = rows.find((r) => r.key === key);
  if (row) row.value = value; else rows.push({ key, value });
};
const { answerPrivate, isPrivate, senderPhone, wordsOf } = await import("../../server/wa-direct/private.ts");
const dm = (over: Row = {}, name = "message") => ({ event: name, payload: { id: "false_1@c.us_A", from: "201002006693@c.us", fromMe: false, body: "المقدم كام؟", timestamp: Math.floor(Date.now() / 1000), ...over } });
assertEquals([dm(), dm({ from: "99@lid" }), dm({ from: "g@g.us" }), dm({ from: "status@broadcast" }), dm({ from: "1@newsletter" }), dm({ fromMe: true }), dm({}, "message.ack")].map((e) => isPrivate(e as Row)), [true, true, false, false, false, false, false]);

const sent: { url: string; body: Row; headers: Record<string, string> }[] = [];
let crm: Row = { reply: "المقدم 1.5%", id: "sara-phone:out:A" }, crmStatus = 200, waha = 201;
const net = ((url: string, init?: RequestInit) => {
  sent.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {}, headers: init?.headers as Record<string, string> });
  if (url.includes("/lids/")) return Promise.resolve(new Response(JSON.stringify({ lid: "99@lid", pn: "201002006693@c.us" })));
  if (url.includes("/api/sendText")) return Promise.resolve(new Response("{}", { status: waha }));
  return Promise.resolve(new Response(JSON.stringify(crm), { status: crmStatus }));
}) as typeof fetch;
const deps = { mode: "test", owner: "201002006693", wahaUrl: "http://waha.invalid:3000/", wahaKey: "wk", crmKey: "ck", fetch: net };
const run = async (event: Row, more: Row = {}) => { sent.length = 0; return await answerPrivate(event, { ...deps, ...more } as typeof deps); };

assertEquals(await run(dm()), "answered");
assertEquals(sent.map((s) => [s.url, s.body]), [
  ["https://crm.tycoons-inv.com/api/tycoons/sara-chat", { phone: "201002006693", text: "المقدم كام؟", id: "false_1@c.us_A" }],
  ["http://waha.invalid:3000/api/sendText", { session: "default", chatId: "201002006693@c.us", text: "المقدم 1.5%" }],
]);
// Each side gets its own key only.
assertEquals([sent[0].headers["x-intake-key"], sent[0].headers["X-Api-Key"], sent[1].headers["X-Api-Key"], sent[1].headers["x-intake-key"]], ["ck", undefined, "wk", undefined]);
// Off, or in test for anyone but Ahmed: nothing leaves, not even to the CRM.
assertEquals([await run(dm(), { mode: "" }), sent.length], ["off", 0]);
assertEquals([await run(dm({ from: "201111111111@c.us" })), sent.length], ["not_test_number", 0]);
assertEquals(await run(dm({ from: "201111111111@c.us" }), { mode: "on" }), "answered");
// A developer's salesperson or an unknown number: the CRM says no, and nothing is sent.
crm = { skipped: "not_a_client" };
assertEquals([await run(dm()), sent.length], ["skipped_not_a_client", 1]);
crmStatus = 502;
assertEquals([await run(dm()), sent.length], ["crm_502", 1]);
crmStatus = 200; crm = { reply: "المقدم 1.5%", id: "sara-phone:out:A" }; waha = 500;
assertEquals([await run(dm()), sent.at(-1)!.body], ["not_sent_waha_500", { failed: "sara-phone:out:A" }]);
waha = 201;
// A hidden id: the number beside it, or asked from WAHA; the reply goes to the chat it came from.
assertEquals(await senderPhone({ from: "99@lid", _data: { key: { remoteJidAlt: "201002006693@s.whatsapp.net" } } }, deps), "201002006693");
assertEquals(await senderPhone({ from: "99@lid", _data: { Info: { Chat: "99@lid", SenderAlt: "201002006693:12@s.whatsapp.net" } } }, deps), "201002006693");
assertEquals([await run(dm({ from: "99@lid" })), sent.length, sent.at(-1)!.body.chatId], ["answered", 3, "99@lid"]);
assertEquals([await run(dm({ timestamp: Date.now() / 1000 - 7 * 3600 })), await run(dm({ body: "" }))], ["old", "empty"]);
assertEquals(wordsOf({ hasMedia: true, media: { mimetype: "audio/ogg; codecs=opus" } }).includes("صوتية"), true);

// Through the function itself: a private message never enters the group reader or its log.
const untouched = [logs().length, claude.length];
setting("wa_sara_chat", "test");
assertEquals(await (await handler(new Request(`http://x/?key=${KEY}`, { method: "POST", body: JSON.stringify(dm({ body: "Marakez apartment price 5 million 120m" })) }))).json(), { accepted: true, kind: "private_message" });
await new Promise((resolve) => setTimeout(resolve, 50));
assertEquals([logs().length, claude.length], untouched);
assertEquals((await handler(new Request("http://x/?key=wrong", { method: "POST", body: JSON.stringify(dm()) }))).status, 401);

console.log(`WhatsApp reader, cost rules of 13 Dec 2026 (test data only): all checks passed — ${claude.length} Claude calls for ${n} messages`);
Deno.exit(0);
