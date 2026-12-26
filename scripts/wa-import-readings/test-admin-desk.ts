// The Admin's desk end to end: questions to developers and appointments, through the real wa-direct and wa-inbox.
// TEST DATA ONLY: in-memory database, every outgoing request answered here, nothing leaves the machine.
// Run: deno run --no-lock --no-config --allow-env --import-map=scripts/wa-import-readings/import_map_reader.json scripts/wa-import-readings/test-admin-desk.ts
import { deepStrictEqual as assertEquals, match, ok as assert } from "node:assert/strict";

Deno.env.set("SUPABASE_URL", "http://fake.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fake");
Deno.env.set("ANTHROPIC_API_KEY", "test-key-not-real");
const KEY = "test-intake-key-only-in-this-fixture", OWNER = "201002006693", HOME = "g-site@g.us", MNHD = "g-mnhd@g.us", AKAM = "g-akam@g.us";
type Row = Record<string, unknown>;
// Tuesday 29 December 2026, 12:00 in Cairo. The clock is moved by hand.
let clock = Date.parse("2026-12-29T10:00:00Z");
Date.now = () => clock;
const RealDate = Date;
globalThis.Date = class extends RealDate {
  // deno-lint-ignore no-explicit-any
  constructor(...args: any[]) { if (args.length) super(...(args as [number])); else super(clock); }
} as DateConstructor;
const ago = (hours: number) => new Date(clock - hours * 3600_000).toISOString();

const setting: Record<string, Row> = {};
const tables: Record<string, Row[]> = {
  media_admin_settings: [
    { key: "wa_inbox_key", value: KEY }, { key: "wa_waha_base_url", value: "http://waha.invalid" }, { key: "wa_waha_key", value: "waha-test" },
    { key: "wa_command_owner", value: OWNER }, { key: "wa_command_mcp_key", value: "mcp-test" }, setting.ask = { key: "wa_admin_ask", value: "off" }, { key: "wa_reader_daily_cap", value: "3.5" },
  ],
  admin_users: [{ id: "user-owner", role: "owner", display_name: "owner", active: true, created_at: ago(9000) }],
  wa_groups: [{ group_id: HOME, name: "Website offers and updates", track: true }, { group_id: MNHD, name: "MNHD / Tai Tycoons", track: true }, { group_id: AKAM, name: "Akam / Tai Tycoons", track: true }],
  developers: [], wa_ignored_names: [], wa_project_drafts: [], wa_commands: [], ai_usage: [], wa_sheet_seen: [], admin_change_requests: [], website_leads: [], wa_project_aliases: [], units: [],
  projects: [{ id: "p-sarai", name: "Sarai", slug: "sarai", developer: "Madinet Masr", merged_into: null, delivery_text: "3 years" }, { id: "p-scene", name: "Scene 7", slug: "scene-7", developer: "Akam", merged_into: null, delivery_text: null }],
  wa_message_log: [{ id: 11, message_id: "old.1", group_id: MNHD, group_name: "MNHD / Tai Tycoons", created_at: ago(5), status: "stored" }],
  wa_project_updates: [{ id: 1, created_at: ago(5), message_date: ago(5), message_log_id: 11, status: "pending", source_group: "MNHD / Tai Tycoons", project_id: null, project_name: "Elan Plaza", developer: "Madinet Masr", update_type: "launch", headline_ar: "إطلاق Elan Plaza محلات من 40 متر", summary_ar: "", details: "", valid_until: null }],
  wa_unit_inbox: [1, 2, 3].map((id) => ({ id, unit_type: id === 3 ? "Duplex" : "Apartment", area_sqm: 100 + id, created_at: ago(20), status: "pending", project_id: "p-scene", project_name: "Scene 7", delivery_text: null, source_group_id: AKAM, source_group: "Akam / Tai Tycoons" })),
  wa_review_items: [], wa_admin_threads: [], wa_admin_calendar: [],
};
(globalThis as unknown as { __fakeDb: unknown }).__fakeDb = {
  nextId: 1000, unique: { wa_message_log: "message_id", media_admin_settings: "key" }, tables,
  defaults: { wa_review_items: { status: "open", get created_at() { return new Date().toISOString(); } }, wa_commands: { status: "running" }, wa_admin_threads: { get created_at() { return new Date().toISOString(); } } },
};

const sent: { to: string; text: string; reply: string }[] = [];
let wahaDown = false, noReactions = false, serial = 0;
/** Every reaction put on a message, and what "Claude" reads in the next answer about a delivery date. */
const reactions: [string, string][] = [], deliveryAsked: string[] = [];
let delivery: Row | null = null, places: Row | null = null;
/** What "Claude" reads in his next message (understand.ts), and what it was shown. */
let means: Row | null = { kind: "site_content" };
const asked: string[] = [];
globalThis.fetch = ((input: Request | URL | string, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const json = (value: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(value), { status }));
  if (url === "http://waha.invalid/api/sendText") {
    if (wahaDown) return json({}, 500);
    const body = JSON.parse(String(init!.body));
    sent.push({ to: body.chatId, text: body.text, reply: body.reply_to ?? "" });
    return json({ id: `true_${body.chatId}_OUT${++serial}_2010@c.us` });
  }
  if (url === "http://waha.invalid/api/reaction") {
    const body = JSON.parse(String(init!.body));
    assertEquals([init!.method, body.session], ["PUT", "default"]);
    if (noReactions) return json({}, 500);
    reactions.push([body.messageId, body.reaction]);
    return json({});
  }
  if (url.startsWith("https://api.anthropic.com/") && String(init?.body).includes("UNITS WAITING")) {
    deliveryAsked.push(JSON.parse(String(init!.body)).messages[0].content);
    return delivery ? json({ content: [{ type: "text", text: JSON.stringify({ parts: [], dates: [], question: "", says: "", ...delivery }) }], usage: {} }) : json({}, 529);
  }
  if (url.startsWith("https://api.anthropic.com/") && String(init?.body).includes("DEVELOPER ANSWERED")) return places ? json({ content: [{ type: "text", text: JSON.stringify({ project: "", ...places }) }], usage: {} }) : json({}, 529);
  if (url === "https://tycoons-inv.com/mcp/admin/mcp-test") return json({ result: { content: [{ text: "{}" }] } });
  if (url.endsWith("/functions/v1/wa-inbox")) return json({ track: true, stored: 0 });
  if (url.startsWith("https://api.anthropic.com/") && String(init?.body).includes("confirms_plan")) {
    asked.push(JSON.parse(String(init!.body)).messages[0].content);
    if (!means) return json({ error: { message: "busy" } }, 529);
    return json({ content: [{ type: "text", text: JSON.stringify({ kind: "actions", sure: true, confirms_plan: false, actions: [], reply: "", ...means }) }], stop_reason: "end_turn", usage: {} });
  }
  if (url.startsWith("https://api.anthropic.com/")) return json({ content: [{ type: "text", text: JSON.stringify({ updates: [], units: [], is_inventory: false, message_note: "" }) }], stop_reason: "end_turn", usage: {} });
  return json({}, 404);
}) as typeof fetch;

type Handler = (req: Request) => Response | Promise<Response>;
let last: Handler = () => new Response("no handler");
(Deno as unknown as { serve: unknown }).serve = (h: Handler) => { last = h; return {}; };
await import("../../server/wa-inbox/index.ts");
const inbox = last;
await import("../../server/wa-direct/index.ts");
const direct = last;

const wait = () => new Promise((resolve) => setTimeout(resolve, 25));
const morning = async () => (await (await inbox(new Request("http://fake.invalid/", { method: "POST", headers: { "content-type": "application/json", "x-intake-key": KEY }, body: JSON.stringify({ action: "morning_review", wait: true }) }))).json()) as Row;
let n = 0;
/** A message arrives; returns what was sent because of it. */
const arrives = async (group: string, body: string, more: Row = {}, name = "Agent", from = "201111111111") => {
  const before = sent.length;
  await direct(new Request(`http://fake.invalid/?key=${KEY}`, { method: "POST", body: JSON.stringify({ event: "message", payload: { from: group, participant: `${from}@c.us`, id: `false_${group}_IN${++n}_x@c.us`, body, fromMe: false, _data: { Info: { PushName: name } }, ...more } }) }));
  await wait();
  return sent.slice(before);
};
const ahmed = (body: string) => arrives(HOME, body, {}, "Ahmed", OWNER);
const tick = async () => { const before = sent.length; await direct(new Request(`http://fake.invalid/?key=${KEY}`, { method: "POST", body: JSON.stringify({ action: "drain" }) })); await wait(); return sent.slice(before); };
const threads = tables.wa_admin_threads, INVITE = "يشرفنا دعوتكم لحضور أورينتيشن Elan Plaza\nالخميس 31 ديسمبر الساعة 5 مساءً\nفي مقر الشركة";

// ---------- 1) Off (the start): nothing is said to a developer, nothing new is offered ----------
await morning();
assert(!/اسأل|أسأل/.test(sent.at(-1)!.text));
assertEquals(await arrives(MNHD, INVITE), []);
assertEquals([threads.length, (await ahmed("1 اسأل")).map((m) => m.to)], [0, [HOME]]);

// ---------- 2) Test mode: what a developer would get lands in Ahmed's group ----------
setting.ask.value = "test";
const trial = await arrives(MNHD, INVITE, {}, "Mary Saad");
assertEquals(trial.map((m) => m.to), [HOME, HOME]);
match(trial[0].text, /تجربة، مش متبعتة للمطور[\s\S]*هبلغ أحمد وأرد عليكي/);
for (const table of ["wa_admin_threads", "wa_review_items"]) tables[table].length = 0;
delete (tables.media_admin_settings.find((row) => row.key === "wa_morning_last_at") ?? {}).value;

// A group we do not follow, and our own team's group, never get a word.
tables.wa_groups.push({ group_id: "g-team@g.us", name: "Tycoons Sales Team", track: true }, { group_id: "g-off@g.us", name: "Old / Tai Tycoons", track: false });
setting.ask.value = "on";
for (const group of ["g-team@g.us", "g-off@g.us"]) assertEquals(await arrives(group, "ندعوكم لحضور اجتماع الفريق بكرة الساعة 5 في مقر الشركة"), []);
assertEquals(await arrives(MNHD, INVITE, {}, "Ahmed", OWNER), [], "his own words in a developer's group");

// ---------- 3) On: the morning message offers to ask ----------
setting.ask.value = "on";
await morning();
console.log(sent.at(-1)!.text, "\n");
match(sent.at(-1)!.text, /1\. مشروع Elan Plaza \(Madinet Masr\) مش على الموقع/);
match(sent.at(-1)!.text, /2\. مشروع Scene 7: 3 وحدات مستنية ميعاد الاستلام\. أسأل المطور؟/);

// ---------- 4) He talks normally: the draft is shown, changed, shown again, and only then sent ----------
/** Ahmed writes; "Claude" reads it as `reading`. */
const says = (body: string, reading: Row | null, more: Row = {}) => { means = reading; return arrives(HOME, body, more, "Ahmed", OWNER); };
const act = (n: number, what: string, value = "") => ({ kind: "actions", actions: [{ n, do: what, value }] });
const draft = await ahmed("اسأل ٢");
assertEquals(draft.map((m) => m.to), [HOME]);
match(draft[0].text, /هبعت لجروب Akam \/ Tai Tycoons:\n«مساء الخير، ممكن ميعاد استلام Scene 7؟»\n\nأبعتها كده، ولا تحب تغيّر حاجة؟/);
const changed = await says("لا خليها فرانكو", act(2, "rewrite_draft", "Masa2 el fol\nScene 7 delivery emta?"));
assertEquals(changed.map((m) => m.to), [HOME], "a change is shown, never sent");
match(changed[0].text, /«Masa2 el fol\nScene 7 delivery emta\?»/);
match(asked.at(-1)!, /#2 \[ask\][\s\S]*DRAFT he was shown: «مساء الخير/);
match(asked.at(-1)!, /Ahmed: اسأل ٢\nYou: هبعت لجروب Akam/);
// Unsure, or Claude is down: nothing happens, and he hears it.
assertEquals((await says("خلاص بقى", { kind: "actions", sure: false, reply: "أبعتها ولا أسيبها؟" })).map((m) => [m.to, m.text]), [[HOME, "أبعتها ولا أسيبها؟"]]);
match((await says("ابعتها يا ستي", null))[0].text, /حصلت عندي مشكلة ومعملتش حاجة/);
assertEquals((await says("ازيك", { kind: "chat", reply: "بخير يا أحمد، معاك." })).map((m) => m.text), ["بخير يا أحمد، معاك."]);
assertEquals(await says("عرض جديد في سراي مقدم 5% على 10 سنين", { kind: "site_content" }), [], "material for the site is read as before");
assertEquals(threads.length, 0);
const out = await says("اه ابعتها", act(2, "send_draft"), { replyTo: { id: "x", body: "هبعت لجروب Akam" } });
match(asked.at(-1)!, /HE REPLIED ON THIS MESSAGE:\nهبعت لجروب Akam/);
assertEquals([out[0].to, out[0].text, out[1].to], [AKAM, "Masa2 el fol\nScene 7 delivery emta?", HOME]);
assertEquals([threads[0].state, threads[0].message_id], ["sent", `true_${AKAM}_OUT${serial - 1}_2010@c.us`]);
assertEquals(JSON.parse(String(tables.media_admin_settings.find((row) => row.key === "wa_admin_phrases")!.value)), { delivery: "Masa2 el fol\n{project} delivery emta?" });

// ---------- 5) Listings are not the answer. After two working hours: one reply on the same question, once ----------
assertEquals(await arrives(AKAM, "Scene 7 available units: 120 sqm price 14,500,000"), []);
clock += 119 * 60_000;
assertEquals(await tick(), []);
clock += 2 * 60_000;
const reminder = await tick();
assertEquals(reminder, [{ to: AKAM, text: "❌️❌️❌️❌️", reply: String(threads[0].message_id) }]);
assertEquals(await tick(), []);

// ---------- 6) The answer comes to him, and only once ----------
assertEquals(await arrives(AKAM, "صباح الخير يا جماعة"), [], "ordinary talk is no answer");
assertEquals(threads[0].state, "nudged");
const firstQuestion = `OUT${serial - 2}`, inbox3 = tables.wa_unit_inbox, dated = () => inbox3.map((unit) => unit.delivery_text);
// "We will check": she waits. The same question still takes the real answer.
delivery = { outcome: "later", says: "بيقولوا هيراجعوا ويردوا." };
match((await arrives(AKAM, "هراجع وارد عليك", { replyTo: { id: firstQuestion } }))[0].text, /بيقولوا هيراجعوا ويردوا\. هبلغك أول ما يردوا/);
assertEquals([threads[0].state, await tick()], ["nudged", []]);
// No date in it: she proposes the next question, and sends nothing by herself.
delivery = { outcome: "unclear", question: "الاستلام بعد كام سنة؟", says: "ما قالوش ميعاد." };
const vague = await arrives(AKAM, "قريب ان شاء الله", { replyTo: { id: firstQuestion } });
assertEquals([vague.length, vague[0].to, threads[0].state], [1, HOME, "answered"]);
match(vague[0].text, /ما قالوش ميعاد\.\nأبعتلهم السؤال ده؟ \(3\)\n«الاستلام بعد كام سنة؟»/);
const more = await says("اه ابعت", act(3, "send_draft"));
match(asked.at(-1)!, /#3 \[ask\][^\n]*JUST ASKED/);
assertEquals([more[0].to, more[0].text], [AKAM, "الاستلام بعد كام سنة؟"]);
assertEquals(reactions.slice(-2).map(([, emoji]) => emoji), ["👀", "✅"]);
assertEquals(JSON.parse(String(tables.media_admin_settings.find((row) => row.key === "wa_admin_phrases")!.value)), { delivery: "Masa2 el fol\n{project} delivery emta?" }, "a follow-up teaches no standing question");
// Two dates and nothing more (Scene 7, 26 Dec 2026): written at once, the earliest one. No question to him.
const second = `OUT${serial - 1}`;
delivery = { outcome: "mixed", dates: ["2 years", "1 year"] };
inbox3[1].delivery_text = "2028"; // It got its own date meanwhile: never written over.
const answer = await arrives(AKAM, "1 year \n2 year", { replyTo: { id: second } });
assertEquals([answer.map((m) => m.to), dated()], [[HOME], ["1 year", "2028", "1 year"]]);
match(deliveryAsked.at(-1)!, /Said before:\nQuestion: Masa2[\s\S]*Project|Project: Scene 7[\s\S]*Answer: 1 year \n2 year[\s\S]*2\. Duplex, 103 sqm/);
match(answer[0].text, /الرد: 1 year، 2 year\n\nقالوا أكتر من ميعاد وما حددوش أنهي وحدات، فأخدت الأقل\.\n✅ كتبت الاستلام «سنة» على وحدتين في Scene 7\.\nلو مش مظبوط قولي الصح/);
assertEquals(reactions.filter(([id]) => id.includes(AKAM)).map(([, emoji]) => emoji), ["👍", "👍", "👍"]);
assertEquals(inbox3.map((unit) => unit.status), ["pending", "pending", "pending"], "nothing goes on the site");
// He corrects it, one date or by type; then takes it back. The unit with its own date is never touched.
const filled = () => Number(tables.wa_review_items.findLast((row) => row.kind === "filled" && row.status === "open")!.n);
assertEquals((await says("تسلمي", { kind: "chat", reply: "العفو." })).map((m) => m.text), ["العفو."]);
match((await says("لا خليها ديسمبر 2027", act(filled(), "write_delivery", "December 2027")))[0].text, /«ديسمبر 2027» على وحدتين/);
assertEquals([dated(), reactions.at(-1)![1]], [["December 2027", "2028", "December 2027"], "✅"]);
delivery = null;
match((await says("الدوبلكس سنتين والباقي سنة", act(filled(), "write_delivery", "الدوبلكس سنتين والباقي سنة")))[0].text, /مش واضحلي أنهي وحدات/);
assertEquals([dated(), reactions.at(-1)![1]], [["December 2027", "2028", "December 2027"], "👀"], "Claude down: nothing changes");
delivery = { outcome: "dates", parts: [{ delivery: "2 years", units: [2] }, { delivery: "1 year", units: [1] }] };
match((await says("الدوبلكس سنتين والباقي سنة", act(filled(), "write_delivery", "الدوبلكس سنتين والباقي سنة")))[0].text, /- استلام سنتين: وحدة واحدة \(دوبلكس 103 متر\)/);
assertEquals(dated(), ["1 year", "2028", "2 years"]);
assertEquals(tables.wa_review_items.filter((row) => row.kind === "filled" && row.status === "open").length, 1);
inbox3[2].status = "approved";
match((await says("لا رجعها", act(filled(), "drop")))[0].text, /رجعت وحدة واحدة في Scene 7/);
assertEquals(dated(), [null, "2028", "2 years"], "an approved unit stays as it is");
inbox3[2].status = "pending";
for (const unit of inbox3) unit.delivery_text = null;
// Somebody answers without a reply on the question: read, and only a clear answer counts.
threads.push({ ...threads[0], id: 940, state: "sent", answer: null, message_id: `true_${AKAM}_LOOSE_2010@c.us`, nudge_at: "2027-01-01T00:00:00Z", created_at: new Date().toISOString() });
const loose = threads.at(-1)!;
delivery = { outcome: "other" };
assertEquals([await arrives(AKAM, "حد معاه رقم مدير المبيعات؟"), loose.state, dated()], [[], "sent", [null, null, null]]);
match(deliveryAsked.at(-1)!, /NOT A REPLY/);
delivery = { outcome: "dates", parts: [{ delivery: "3 years", units: [1, 2, 3] }] };
match((await arrives(AKAM, "سين 7 استلام 3 سنين يا جماعة"))[0].text, /«3 سنين» على 3 وحدات/);
assertEquals([loose.state, dated()], ["answered", ["3 years", "3 years", "3 years"]]);
threads.splice(threads.indexOf(loose), 1);
delivery = null;
for (const unit of inbox3) unit.delivery_text = null;
for (let i = tables.wa_review_items.length; i--;) if (Number(tables.wa_review_items[i].n) > 2) tables.wa_review_items.splice(i, 1);
assertEquals(await arrives(AKAM, "تمام"), []);

// ---------- 7) A question about a name: the answer brings the same question back with a new number ----------
await says("اسألهم على كاي ده", act(1, "ask_developer"));
const question = await says("ابعت", act(1, "send_draft"));
assertEquals([question[0].to, question[0].text], [MNHD, "مساء الخير، مشروع Elan Plaza ده مشروع جديد ولا مرحلة من مشروع موجود؟"]);
// Somebody answers without replying on the question: no ❌ over his head, Ahmed looks first and may still send it.
const askedId = `OUT${serial - 1}`;
assertEquals(await arrives(MNHD, "دي مرحلة عندنا"), []);
clock += 121 * 60_000;
const look = await tick();
assertEquals(look.map((m) => m.to), [HOME]);
match(look[0].text, /اتكتب في الجروب بعده:\nدي مرحلة عندنا[\s\S]*ده الرد، ولا أفكرهم بالسؤال؟/);
const nudged = await says("لا فكرهم", act(3, "remind"));
assertEquals([nudged[0].to, nudged[0].text], [MNHD, "❌️❌️❌️❌️"]);
const reply = await arrives(MNHD, "مرحلة في سراي", { replyTo: { id: askedId } });
match(reply[0].text, /مش واضح من الرد ده جديد ولا تبع مشروع عندنا\. أسألهم تاني؟/);
match((await says("تبع سراي", act(4, "belongs_to_project", "Sarai"))).at(-1)!.text, /اتسجل على Sarai/);
// The same answer when Claude reads it: filed by itself. A name we do not have, or no name, still comes to him.
const nameThread = threads.find((row) => (row.back as Row)?.kind === "name")!, before7 = tables.wa_review_items.length;
for (const [decision, project, wanted] of [["project", "Sarai", /✅ اتسجل على Sarai/], ["project", "Nowhere", /أسألهم تاني؟ \(\d+\)$/], ["unclear", "", /أسألهم تاني؟ \(\d+\)$/]] as const) {
  nameThread.state = "sent"; places = { decision, project };
  tables.wa_project_updates[0].status = "pending";
  match((await arrives(MNHD, "مرحلة في سراي", { replyTo: { id: askedId } }))[0].text, wanted);
}
places = null; tables.wa_review_items.length = before7; nameThread.state = "answered";

// ---------- 8) An invitation: she says she will tell him; he picks; the developer is told; it is in the calendar ----------
const invite = await arrives(MNHD, INVITE, {}, "Mary Saad");
assertEquals([invite[0].to, invite[0].text, invite[0].reply], [MNHD, "هبلغ أحمد وأرد عليكي", `false_${MNHD}_IN${n}_x@c.us`]);
assertEquals(invite[1].to, HOME);
match(invite[1].text, /الميعاد: الخميس 31 ديسمبر الساعة 5 العصر[\s\S]*هتحضر، ولا يناسبك ميعاد تاني؟/);
assertEquals(await arrives(MNHD, `${INVITE}\nمستنيينكم`), [], "the same invitation again: nothing");
await ahmed("نفذ الكل");
assertEquals(tables.wa_admin_calendar.length, 0, "all never accepts an appointment");
match((await says("يوم 20 الساعة 5", act(5, "attend", "2026-12-20 17:00")))[0].text, /الميعاد ده عدّى/);
const answerDraft = await says("خليها بكرة ٣ العصر", act(5, "attend", "2026-12-30 15:00"));
assertEquals(answerDraft.map((m) => m.to), [HOME], "her answer to the developer is shown first");
match(answerDraft[0].text, /«أحمد يناسبه الأربع 30 ديسمبر الساعة 3 العصر\. مناسب ليكم؟»/);
assertEquals(tables.wa_admin_calendar.length, 0);
const other = await says("اه", act(5, "send_draft"));
assertEquals([other[0].to, other[0].text], [MNHD, "أحمد يناسبه الأربع 30 ديسمبر الساعة 3 العصر. مناسب ليكم؟"]);
assertEquals(tables.wa_admin_calendar.map((row) => [row.day, row.at_time, row.state]), [["2026-12-30", "15:00", "proposed"]]);
// The same answer handed over twice at once: the developer hears it once.
const twice = await arrives(AKAM, "ندعوكم لحضور افتتاح Scene 7 يوم 31/12 الساعة 6 مساءً");
assertEquals(twice.length, 2);
match((await ahmed("نفذ 6"))[0].text, /«أحمد هيحضر إن شاء الله، الخميس 31 ديسمبر الساعة 6 بالليل»/);
const count = sent.length;
await Promise.all([ahmed("ابعت 6"), ahmed("ابعت 6")]);
assertEquals(sent.slice(count).filter((message) => message.to === AKAM).length, 1);
assertEquals(tables.wa_review_items.find((row) => row.n === 6)!.status, "done");

// ---------- 9) WhatsApp is down: the draft stays, the same number works later ----------
tables.wa_review_items.push({ id: 900, created_at: new Date().toISOString(), batch: "x", n: 9, kind: "ask", label: "سؤال", tool: "desk", args: { _group: AKAM, _group_name: "Akam", _text: "سؤال؟", _topic: "x", _back: {} }, status: "open" });
wahaDown = true;
await ahmed("ابعت 9");
assertEquals(tables.wa_review_items.at(-1)!.status, "open");
wahaDown = false;

// ---------- 10) The next morning: the appointment, the unanswered question, and the draft with today's number ----------
threads.push({ id: 901, kind: "question", state: "nudged", group_id: AKAM, group_name: "Akam", body: "سؤال قديم؟", created_at: new Date().toISOString() });
clock = Date.parse("2026-12-30T08:13:00Z");
await morning();
const next = sent.at(-1)!.text;
console.log(next);
match(next, /\*المواعيد\*\n- النهارده الساعة 3 العصر: .*Elan Plaza \(جروب MNHD \/ Tai Tycoons\)، ولسه المطور ما أكدش/);
match(next, /\*سألت ولسه محدش رد\*\n- جروب Akam: سؤال قديم؟/);
match(next, /9\. سؤال\. أبعته؟/, "it keeps its number");
assert(next.endsWith("رد عليا عادي بكلامك."));
assert(!next.includes("مستنية ميعاد الاستلام"), "asked once");

// ---------- 10b) Anything else he asks: read tools first; the change tools only after his yes to the plan he was shown ----------
const runs: { tools: number; model: string }[] = [];
const net = globalThis.fetch;
let plan = "أقدر أعمل كذا. أعمل كده؟ [[AWAITING_CONFIRMATION]]";
globalThis.fetch = ((input: Request | URL | string, init?: RequestInit) => {
  const body = String(init?.body ?? "");
  if (!body.includes("mcp_toolset")) return net(input, init);
  const sentBody = JSON.parse(body);
  runs.push({ tools: sentBody.tools[0].default_config ? 1 : 2, model: sentBody.model });
  return Promise.resolve(new Response(JSON.stringify({ content: [{ type: "text", text: plan }], stop_reason: "end_turn", usage: {} })));
}) as typeof fetch;
match((await says("شيل عرض سراي من الموقع", { kind: "request" })).at(-1)!.text, /أعمل كده؟$/);
await says("وايه اخبار تاج سيتي؟", { kind: "request" });
assertEquals(runs.map((run) => run.tools), [1, 1], "a new question is not a yes");
await says("طيب وشيل عرض سراي", { kind: "request" });
plan = "اتشال.";
await says("اه يلا", { kind: "request", confirms_plan: true });
assertEquals(runs.map((run) => run.tools), [1, 1, 1, 2]);

const quiet = await says("هات أخبار سراي", { kind: "request" });
assertEquals([quiet.map((m) => m.text), reactions.slice(-2).map(([, emoji]) => emoji)], [["اتشال."], ["👀", "✅"]], "a reaction in place of the waiting line");
noReactions = true;
assertEquals((await says("هات أخبار سراي", { kind: "request" })).map((m) => m.text), ["ثواني بشوفلك…", "اتشال."]);
noReactions = false;

// ---------- 10c) The dry reading says what she understood and touches nothing; without the key it is refused ----------
const state = JSON.stringify([tables.wa_review_items, threads, tables.wa_commands.length]), told = sent.length;
means = act(9, "send_draft");
const dry = (key: string) => direct(new Request(`http://fake.invalid/?key=${key}`, { method: "POST", body: JSON.stringify({ action: "talk_dry", message: "ابعتها" }) }));
assertEquals((await (await dry(KEY)).json()).answers, [{ n: 9, do: "run" }]);
assert((await dry("wrong")).status >= 400);
assertEquals([JSON.stringify([tables.wa_review_items, threads, tables.wa_commands.length]), sent.length], [state, told]);

// ---------- 10d) A kept answer read again: told to Ahmed only ----------
delivery = { outcome: "unclear", question: "أنهي سنة وأنهي سنتين؟", says: "مش واضح." };
const mark = sent.length, kept = threads.find((row) => row.state === "answered" && (row.back as Row)?.kind === "missing")!;
const again = (thread: unknown) => direct(new Request(`http://fake.invalid/?key=${KEY}`, { method: "POST", body: JSON.stringify({ action: "answer_again", thread }) }));
assertEquals([(await again(kept.id)).status, (await again(99999)).status], [200, 409]);
assertEquals(sent.slice(mark).map((m) => m.to), [HOME]);

// ---------- 10e) An offer without its last day: the developer is asked, his answer writes it, "رجعها" takes it back ----------
const step = (pct: number | null, when: string) => ({ pct, when, after_months: null });
tables.projects.push({ id: "p-kin", name: "KIN", slug: "kin", developer: "Imarrae", merged_into: null, delivery_text: "3 years" });
tables.wa_message_log.push({ id: 900, message_id: "kin.1", group_id: AKAM, group_name: "Akam / Tai Tycoons", created_at: ago(3), status: "stored", kind: "text", body: "Limited offer 10% DP 7 years" });
tables.wa_project_updates.push({ id: 900, created_at: ago(3), message_date: ago(3), message_log_id: 900, status: "applied", project_id: "p-kin", project_name: "KIN", update_type: "offer" });
tables.project_payment_plans = [{ id: 1, project_id: "p-kin", kind: "base", phase: "", unit_types: [], method: "installments", status: "confirmed", years: 12, discount_pct: 0, valid_until: null, confirmed_by: "Ahmed", confirmed_at: ago(99) }];
tables.project_payment_steps = [{ plan_id: 1, position: 1, pct: 5, timing: "booking", after_months: null }, { plan_id: 1, position: 2, pct: 95, timing: "installments", after_months: null }];
tables.payment_auto_confirm_log = [];
tables.wa_payment_reads = [{ id: 70, created_at: ago(2), message_log_id: 900, state: "held", filed: [], told: 0, told_at: null, waits: "end", waiting: [{ need: "end", project: "p-kin", name: "KIN", line: "10% على 7 سنين", key: "|||7|10@booking|0" }],
  plans: { plans: [{ project: "KIN", phase: "", unit_types: [], kind: "offer", cash: false, exact: true, discount_pct: null, years: 7, extra_years: null, steps: [step(10, "booking"), step(null, "installments")], installments: "unknown", valid_until: "", condition_ar: "لفترة محدودة", quote: "Limited offer 10% DP 7 years" }] } }];
const rpcs: [string, Row][] = [];
(globalThis as unknown as { __fakeDb: { rpc: unknown } }).__fakeDb.rpc = (name: string, args: Row) => { rpcs.push([name, args]); return { data: { plan: 55 }, error: null }; };
let ending: Row = { outcome: "other" };
const line = globalThis.fetch;
globalThis.fetch = ((input: Request | URL | string, init?: RequestInit) => {
  const body = String(init?.body ?? ""), reply = (value: unknown) => Promise.resolve(new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(value) }], stop_reason: "end_turn", usage: {} })));
  if (body.includes("until when a payment offer")) return reply({ day: "", question: "", ...ending });
  if (body.includes("LINES:")) return reply({ lines: [{ n: 1, ok: true, why: "" }] });
  return line(input, init);
}) as typeof fetch;
clock += 86_400_000;
await morning();
const asks = sent.at(-1)!.text, no = Number(/(\d+)\. عرض KIN \(10% على 7 سنين\) من غير تاريخ نهاية، فمكتبتوش\. أسأل المطور؟/.exec(asks)?.[1]);
assert(no > 0, asks);
match((await says("اه اسألهم", act(no, "ask_developer")))[0].text, /بخصوص عرض KIN \(10% على 7 سنين\): ساري لحد إمتى؟/);
const wentTo = await says("ابعت", act(no, "send_draft"));
assertEquals([wentTo[0].to, rpcs.length], [AKAM, 0]);
assertEquals((await arrives(AKAM, "صورة المشروع الجديد حلوة")).length, 0, "ordinary talk is no answer");
const offerThread = threads.at(-1)!, onIt = { replyTo: { id: offerThread.message_id } };
ending = { outcome: "date", day: "2027-01-15" };
const heard = await arrives(AKAM, "لحد 15 يناير", onIt);
assertEquals(heard.map((m) => m.to), [HOME]);
match(heard[0].text, /✅ كتبت في سداد KIN: عرض لحد 15 يناير(?: 2027)?: 10% على 7 سنين\.\nهيختفي لوحده بعد اليوم ده/);
assertEquals(rpcs.map(([name, args]) => [name, args.p_kind, (args.p_plan as Row).until]), [["payment_auto_extra", "offer", "2027-01-15"]]);
assertEquals([tables.wa_payment_reads[0].waits, tables.wa_payment_reads[0].state, Boolean(tables.wa_payment_reads[0].told_at)], [null, "filed", true], "he was told, so the morning message does not say it again");
const wrote = tables.wa_review_items.filter((row) => row.kind === "filed").at(-1)!;
assertEquals((await says("رجعها", act(Number(wrote.n), "drop"))).map((m) => m.text), ["شلت عرض السداد بتاع KIN."]);
assertEquals(rpcs.at(-1), ["payment_auto_undo", { p_plans: [55] }]);
clock += 86_400_000;
await morning();
assert(!/KIN/.test(sent.at(-1)!.text), "asked and told once");

// ---------- 11) No message of the desk ever went to a person ----------
assert(sent.every((message) => message.to.endsWith("@g.us")));
console.log("\nadmin desk end to end: ok");
