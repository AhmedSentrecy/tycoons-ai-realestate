// A client waits: Ahmed is told once, in his private chat, with the developer's question ready (server/wa-direct/waits.ts).
// Run: node --import tsx scripts/test-client-waits.ts
import assert from "node:assert/strict";
import { asked, checkWait, groupOf, sayWait, tellWaits, windowClosed } from "../server/wa-direct/waits.ts";
import { fileFits, fromDeveloper, nudge, sendQuestion, type DeskDeps } from "../server/wa-direct/desk.ts";

type Json = Record<string, unknown>;
const now = new Date("2026-12-28T13:50:00Z");

// ---------- the pure parts ----------
assert.equal(asked("وعد للعميل: «البروشور هأكده لحضرتك وأبلغك.» (سأل: ممكن البروشور)"), "ممكن البروشور");
assert.ok(windowClosed("2026-12-27T01:37:31Z", now) && !windowClosed("2026-12-28T10:00:00Z", now) && windowClosed("", now));
const who = { name: "محمد جبر", phone: "201001112233" };
const raw = { about: "client", missing: ["layouts", "layouts", "البروشور"], from_ahmed: ["عنوان الشركة"], have: "فيه شقق 63 و105 متر", project: "Gardens R8", question: "ممكن الـ layouts والبروشور بتوع Gardens R8؟" };
assert.deepEqual(checkWait(raw, who).missing, ["layouts", "البروشور"]);
assert.equal(checkWait(raw, who).question, raw.question);
for (const question of ["محمد عايز البروشور", "فيه عميل عايز البروشور", "ابعتوه على 0100 111 2233", "a client asks for the brochure", "ممكن البروشور لمحمد؟"]) assert.equal(checkWait({ ...raw, question }, who).question, "", question);
assert.equal(checkWait({ ...raw, missing: [] }, who).question, "", "nothing missing, nothing asked");
const groups = [
  { group_id: "1@g.us", name: "Modon / Tai Tycoons", developer: null, track: true, last_seen_at: "2026-12-17T11:46:13Z" },
  { group_id: "2@g.us", name: "modon / Tai Tycoons", developer: "Modon", track: true, last_seen_at: "2026-12-24T19:10:31Z" },
  { group_id: "3@g.us", name: "Sales team Modon", developer: "Modon", track: true, last_seen_at: "2026-12-28T00:00:00Z" },
  { group_id: "4@g.us", name: "Rock/ElBatal / Tai Tycoons", developer: null, track: true, last_seen_at: "2026-12-20T00:00:00Z" },
  { group_id: "5@g.us", name: "Sodic / Tai", developer: "SODIC", track: false, last_seen_at: "2026-12-20T00:00:00Z" },
];
assert.equal(groupOf("Modon", groups)?.id, "2@g.us");
assert.equal(groupOf("Rock Developments", groups), null, "not sure = no group");
assert.equal(groupOf("SODIC", groups), null, "a group that is switched off gets nothing");
assert.ok(fileFits({ _project: "Gardens R8" }, "", "Gardens R8 (final).pdf") && fileFits({ _project: "Gardens R8" }, "", "Brochure.pdf") && !fileFits({ _project: "Gardens R8" }, "", "canyon 8 120sqm.pdf") && !fileFits({ _project: "Gardens R8" }, "Waterfront 132m", "brochure.pdf"));

// ---------- a small database ----------
function world() {
  const rows: Record<string, Json[]> = {
    "crm.lead_tasks": [{ id: "t1", ai_ref: "promise:c1", lead_id: "l1", done_at: null, updated_at: "2026-12-27T01:37:45Z", ai_data: { items: ["وعد للعميل: «البروشور هأكده» (سأل: ممكن البروشور)", "وعد للعميل: «عنوان المقر هأكده» (سأل: مقر الشركه فين)"] } }],
    "crm.conversations": [
      { id: "c1", contact_id: "k1", last_inbound_at: "2026-12-27T01:37:31Z", last_reply_at: "2026-12-27T01:37:44Z", ai_autoreply_disabled: false, ai_handoff_summary: null },
      { id: "c2", contact_id: "k2", last_inbound_at: "2026-12-28T09:13:50Z", ai_autoreply_disabled: true, ai_handoff_summary: "AI agent handed off without replying" },
    ],
    "crm.contacts": [{ id: "k1", name: "محمد جبر", phone: "201001112233" }, { id: "k2", name: "trading", phone: "201009998877" }],
    "crm.leads": [{ id: "l1", name: "محمد جبر", phone: "201001112233", project_interest: "Gardens R8" }],
    "crm.messages": [{ conversation_id: "c1", sender_type: "customer", content_type: "text", content_text: "ممكن البروشور", created_at: "2026-12-27T01:36:40Z" }, { conversation_id: "c2", sender_type: "customer", content_type: "text", content_text: "بعرض لحضرتك منتج", created_at: "2026-12-28T09:13:33Z" }],
    projects: [{ id: "p1", name: "Gardens R8", slug: "gardens-r8--modon", developer: "Modon", merged_into: null }], wa_project_aliases: [], wa_groups: groups,
    units: [{ project_id: "p1", unit_type: "Apartment", area_sqm: 63, bedrooms_text: "1", availability_status: "available" }],
    wa_client_alerts: [], wa_review_items: [], wa_admin_threads: [], media_admin_settings: [],
  };
  const like = (value: unknown, pattern: string) => new RegExp(`^${pattern.replace(/%/g, ".*")}$`, "i").test(String(value ?? ""));
  const at = (row: Json, key: string) => { const [column, inner] = key.split("->>"); const value = inner ? (row[column] as Json | null)?.[inner] : row[column]; return inner && value != null ? String(value) : value; };
  const from = (prefix: string) => (table: string) => {
    const all = rows[prefix + table]; assert.ok(all, `table ${prefix}${table}`);
    const tests: ((row: Json) => boolean)[] = []; let act: Json = { do: "read" }, sort: [string, boolean] | null = null, max = 1e9, single = false;
    const run = () => {
      let error: Json | null = null, out = all.filter((row) => tests.every((test) => test(row)));
      if (act.do === "insert") { const row = { id: all.length + 1, created_at: now.toISOString(), ...(act.values as Json) }; all.push(row); out = [row]; }
      if (act.do === "upsert") { out = []; for (const value of act.values as Json[]) if (!all.some((row) => row.ref === value.ref && row.item === value.item)) { all.push({ ...value }); out.push(value); } }
      if (act.do === "update") for (const row of out) Object.assign(row, act.values);
      if (act.do === "delete") rows[prefix + table] = all.filter((row) => !out.includes(row)), all.splice(0, all.length, ...rows[prefix + table]);
      if (sort) { const [by, up] = sort; out = [...out].sort((a, b) => (a[by]! > b[by]! ? 1 : -1) * (up ? 1 : -1)); }
      out = out.slice(0, max);
      return { data: single ? out[0] ?? null : out, error };
    };
    const q: Record<string, unknown> = {
      select: () => q, insert: (values: Json) => (act = { do: "insert", values }, q), upsert: (values: Json[]) => (act = { do: "upsert", values }, q), update: (values: Json) => (act = { do: "update", values }, q), delete: () => (act = { do: "delete" }, q),
      eq: (k: string, v: unknown) => (tests.push((r) => at(r, k) === v), q), is: (k: string, v: unknown) => (tests.push((r) => (at(r, k) ?? null) === v), q), in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      gte: (k: string, v: string) => (tests.push((r) => Date.parse(String(r[k])) >= Date.parse(v)), q), lte: (k: string, v: string) => (tests.push((r) => Date.parse(String(r[k])) <= Date.parse(v)), q),
      like: (k: string, v: string) => (tests.push((r) => like(r[k], v)), q), ilike: (k: string, v: string) => (tests.push((r) => like(r[k], v)), q),
      order: (k: string, o?: { ascending?: boolean }) => (sort = [k, o?.ascending !== false], q), limit: (n: number) => (max = n, q), maybeSingle: () => (single = true, q),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  const sent: { to: string; body: string; replyTo?: string }[] = [];
  const desk = { db: { from: from(""), schema: () => ({ from: from("crm.") }) }, mode: "on", home: "home@g.us", boss: "201002006693@c.us", now, react: () => Promise.resolve(true), send: (to: string, body: string, replyTo?: string) => { sent.push({ to, body, replyTo }); return Promise.resolve(`true_${to}_OUT${sent.length}`); } } as unknown as DeskDeps;
  return { rows, sent, desk };
}
const read = (prompt: string) => Promise.resolve(prompt.includes("بعرض لحضرتك منتج") ? { ...raw, about: "not_client" } : raw);

// ---------- one message, once, and nothing to the developer ----------
{
  const { rows, sent, desk } = world();
  assert.equal(await tellWaits({ desk, read }), 1);
  assert.equal(sent.length, 1, "somebody who sells a product is not a client");
  assert.equal(sent[0].to, "201002006693@c.us");
  for (const part of ["محمد جبر مستني", "البروشور", "محتاج منك إنت: عنوان الشركة", "عندنا فعلاً", "كلمه تليفون: 201001112233", "هسأل جروب modon", "ممكن الـ layouts"]) assert.ok(sent[0].body.includes(part), part);
  assert.equal(await tellWaits({ desk, read }), 0, "never twice");
  // His yes sends exactly the draft he saw, to the right group.
  const item = rows.wa_review_items[0];
  assert.equal(item.kind, "ask");
  await sendQuestion(desk, item);
  assert.equal(sent[1].to, "2@g.us");
  assert.ok(sent[0].body.includes(sent[1].body) && !/محمد|جبر|عميل/.test(sent[1].body));
  // The brochure comes by itself: he is told in private, and the question is closed.
  rows.wa_admin_threads[0].created_at = now.toISOString();
  const event = (payload: Json) => ({ event: "message", payload: { from: "2@g.us", id: "false_2@g.us_IN1", notifyName: "Mayar", ...payload } });
  assert.equal(await fromDeveloper(desk, event({ body: "", hasMedia: true, media: { mimetype: "image/jpeg" } })), "", "a picture closes nothing");
  assert.ok(sent.at(-1)!.to === "201002006693@c.us" && sent.at(-1)!.body.includes("بص عليه"), "he is told to look");
  assert.equal(rows.wa_admin_threads[0].state, "sent");
  assert.equal(await fromDeveloper(desk, event({ body: "", hasMedia: true, media: { mimetype: "application/pdf", filename: "Waterfront.pdf" } })), "", "another project's file");
  assert.equal(await fromDeveloper(desk, event({ body: "", hasMedia: true, media: { mimetype: "application/pdf", filename: "Gardens R8 Brochure.pdf" } })), "answer");
  assert.equal(sent.at(-1)!.to, "201002006693@c.us");
  assert.ok(sent.at(-1)!.body.includes("Gardens R8 Brochure.pdf") && sent.at(-1)!.body.includes("محمد جبر"));
  assert.equal(rows.wa_admin_threads[0].state, "answered");
  // A new promise in the same chat is told, alone.
  (rows["crm.lead_tasks"][0].ai_data as { items: string[] }).items.push("وعد للعميل: «هأكد» (سأل: فيه نادي؟)");
  rows.wa_admin_threads[0].state = "sent";
  const drafts = rows.wa_review_items.filter((row) => row.kind === "ask").length;
  assert.equal(await tellWaits({ desk, read }), 1);
  assert.equal(rows.wa_review_items.filter((row) => row.kind === "ask").length, drafts, "no second question while the first is with the developer");
  assert.ok(sent.at(-1)!.body.includes("من قبل كده"));
}
// ---------- nobody answered him: the AI had no credit (31 Dec 2026) ----------
{
  const { rows, sent, desk } = world();
  rows["crm.lead_tasks"] = []; rows["crm.conversations"].length = 0;
  rows["crm.conversations"].push(
    { id: "c5", contact_id: "k1", last_inbound_at: "2026-12-28T13:30:00Z", last_reply_at: null, ai_autoreply_disabled: false, ai_handoff_summary: null },
    { id: "c6", contact_id: "k2", last_inbound_at: "2026-12-28T13:30:00Z", last_reply_at: "2026-12-28T13:30:20Z", ai_autoreply_disabled: false, ai_handoff_summary: null },
    { id: "c7", contact_id: "k2", last_inbound_at: "2026-12-28T13:45:00Z", last_reply_at: null, ai_autoreply_disabled: false, ai_handoff_summary: null },
    { id: "c8", contact_id: "k2", last_inbound_at: "2026-12-28T13:00:00Z", last_reply_at: null, ai_autoreply_disabled: null, ai_handoff_summary: null },
    { id: "c9", contact_id: "k2", last_inbound_at: "2026-12-27T10:00:00Z", last_reply_at: null, ai_autoreply_disabled: false, ai_handoff_summary: null },
    { id: "c10", contact_id: "k2", last_inbound_at: "2026-12-28T13:00:00Z", last_reply_at: null, ai_autoreply_disabled: true, ai_handoff_summary: null },
  );
  const say = (conversation_id: string, sender_type: string, created_at: string) => rows["crm.messages"].push({ conversation_id, sender_type, content_type: "text", content_text: "ممكن تفاصيل", created_at });
  for (const id of ["c5", "c7", "c8", "c9", "c10"]) say(id, "customer", "2026-12-28T12:59:00Z");
  say("c8", "agent", "2026-12-28T13:05:00Z"); // answered from the phone: last_reply_at never knew
  const down = () => Promise.reject(new Error("claude_400:credit balance"));
  assert.equal(await tellWaits({ desk, read: down }), 1, "told even when Claude is down; an answered chat and a five-minute-old one are not");
  assert.ok(sent[0].body.includes("محمد جبر") && sent[0].body.includes("مفيش رد على آخر رسالة منه") && !sent[0].body.includes("unanswered"));
  assert.equal(await tellWaits({ desk, read: down }), 0, "once a day for one chat");
  // Somebody answers a promise-free chat: settled, and nothing more the next day.
  rows["crm.conversations"][0].last_reply_at = "2026-12-28T13:52:00Z";
  rows["crm.conversations"][2].last_reply_at = "2026-12-28T13:52:00Z";
  assert.equal(await tellWaits({ desk: { ...desk, now: new Date("2026-12-29T11:00:00Z") }, read: down }), 0);
}
// ---------- the group that sells the project comes before the one with its developer's name ----------
{
  const { rows, sent, desk } = world();
  rows.wa_unit_inbox = [1, 2, 3].map((id) => ({ id, project_name: "Gardens R8", source_group_id: "1@g.us" }));
  rows.wa_message_log = [{ id: 1, group_id: "1@g.us", sender: "Salma Youssef" }, { id: 2, group_id: "2@g.us", sender: "Mayar Mahmoud" }];
  assert.equal(await tellWaits({ desk, read }), 1);
  assert.ok(sent[0].body.includes("هسأل جروب Modon / Tai Tycoons (آخر حد كتب فيه: Salma Youssef)"), sent[0].body);
  assert.equal((rows.wa_review_items[0].args as Json)._group, "1@g.us");
}
// ---------- Claude is down, WhatsApp is down, the switch is off, the chat still goes on ----------
{
  const { sent, desk } = world();
  assert.equal(await tellWaits({ desk, read: () => Promise.reject(new Error("claude_529")) }), 2);
  assert.ok(sent.some((one) => one.body.includes("ممكن البروشور")) && sent.every((one) => one.to === "201002006693@c.us"));
}
{
  const { rows, desk } = world();
  desk.send = () => Promise.reject(new Error("waha_send_failed:500"));
  assert.equal(await tellWaits({ desk, read }), 0);
  assert.ok(!rows.wa_client_alerts.some((row) => row.ref === "wait:c1"), "not told = told later");
}
{
  const { sent, desk } = world();
  assert.equal(await tellWaits({ desk: { ...desk, boss: "" }, read }), 0);
  assert.equal(await tellWaits({ desk: { ...desk, mode: "" }, read }), 0);
  assert.equal(sent.length, 0);
}
{
  const { rows, desk } = world();
  rows["crm.lead_tasks"][0].updated_at = "2026-12-28T13:48:00Z";
  rows["crm.conversations"] = rows["crm.conversations"].slice(0, 1);
  assert.equal(await tellWaits({ desk, read }), 0, "they still talk");
}
// ---------- found by the review: never twice, never lost ----------
{
  const { rows, sent, desk } = world();
  Object.assign(rows["crm.conversations"][0], { ai_autoreply_disabled: true, ai_handoff_summary: "AI agent handed off", last_reply_at: null });
  (rows["crm.lead_tasks"][0].ai_data as { items: string[] }).items.push("وعد للعميل: «البروشور هأكده» (سأل: ممكن البروشور)");
  assert.equal(await tellWaits({ desk, read }), 1, "a promise and a hand-over in one chat, and the same promise twice, are one message");
  assert.equal(sent.length, 1); assert.equal(rows.wa_review_items.length, 1);
  rows["crm.conversations"][0].last_inbound_at = "2026-12-28T12:00:00Z";
  assert.equal(await tellWaits({ desk, read }), 0, "he writes again: not told again the same day");
}
{
  const { rows, desk } = world();
  rows["crm.lead_tasks"].length = 0; rows["crm.conversations"][1].last_reply_at = "2026-12-28T10:00:00Z";
  assert.equal(await tellWaits({ desk, read: () => Promise.resolve(raw) }), 0, "a person answered already");
}
{
  const { rows, desk } = world();
  desk.send = () => Promise.reject(new Error("waha_send_failed:500"));
  await tellWaits({ desk, read });
  assert.ok(rows.wa_review_items.length && rows.wa_review_items.every((row) => row.status === "failed"), "a draft he never saw is closed");
}
{
  const { rows, sent, desk } = world();
  await tellWaits({ desk, read }); await sendQuestion(desk, rows.wa_review_items[0]);
  rows.wa_admin_threads[0].created_at = now.toISOString(); sent.length = 0;
  const say = (body: string) => fromDeveloper(desk, { event: "message", payload: { from: "2@g.us", id: "false_2@g.us_IN5", body } });
  await say("البروشور لسه منزلش يا جماعة"); await say("هينزل الاسبوع الجاي");
  assert.equal(sent.length, 1, "told at once, once"); assert.equal(sent[0].to, "201002006693@c.us");
  assert.notEqual(rows.wa_admin_threads[0].state, "answered");
}
// ---------- he asked in private: the answer, and the file a minute later, come to him there (2 January 2027) ----------
{
  const { rows, sent, desk } = world(), me = "201002006693@c.us", ask = (args: Json) => ({ id: 7, kind: "question", state: "sent", group_id: "2@g.us", group_name: "modon", message_id: "true_2@g.us_Q7", body: "ممكن layout، واللوكيشن، ونظام السداد؟", answer: null, created_at: now.toISOString(), back: { kind: "own", args } });
  const say = (payload: Json, at = now) => fromDeveloper({ ...desk, now: at }, { event: "message", payload: { from: "2@g.us", id: "false_2@g.us_IN7", body: "", participant: "seif", ...payload } });
  const pdf = { hasMedia: true, media: { mimetype: "application/pdf", filename: "145+38m.pdf" } };
  rows.wa_admin_threads.push(ask({ _project: "Icon Garden", _private: true }));
  assert.equal(await say({ body: "قفل الجنينه ممكن", replyTo: { id: "Q7" } }), "answer");
  assert.equal(sent.at(-1)!.to, me); assert.match(sent.at(-1)!.body, /لو لسه ناقص حاجة/);
  sent.length = 0;
  assert.equal(await say(pdf), "answer"); assert.equal(sent.length, 1); assert.equal(sent[0].to, me); assert.match(sent[0].body, /بعت كمان.*\nملف: 145\+38m\.pdf/);
  assert.equal(await say(pdf, new Date(now.getTime() + 5000)), "", "the rest of an album");
  await say({ body: "حد عنده مفتاح المكتب", participant: "someone" }); assert.equal(sent.length, 1, "another broker in the group");
  await say({ body: "اللوكيشن جنب الجامعة" }); assert.equal(sent.length, 2);
  await say({ body: "ندعوكم لحضور event المشروع الجديد يوم الأحد 3 يناير الساعة 5 مساء" }).catch(() => ""); assert.ok(!/بعت كمان/.test(sent.at(-1)!.body) || sent.length === 2, "an invitation stays an invitation");
  await say({ ...pdf, body: "ندعوكم لحضور event المشروع الجديد يوم الأحد 3 يناير الساعة 5 مساء" }).catch(() => ""); assert.ok(sent.filter((one) => /بعت كمان/.test(one.body)).length === 2, "a poster with an invitation too");
  for (const minutes of [5, 10, 15]) await say(pdf, new Date(now.getTime() + minutes * 60_000)); assert.equal(rows.wa_admin_threads.find((row) => row.id === 7)!.back!["after" as never], 3, "three times at most");
  const later = world(); later.rows.wa_admin_threads.push({ ...ask({}), state: "answered", answer: "x", answered_at: now.toISOString() });
  const late = (ms: number, payload: Json) => fromDeveloper({ ...later.desk, now: new Date(now.getTime() + ms) }, { event: "message", payload: { from: "2@g.us", id: "i", body: "", ...payload } });
  assert.equal(await late(40 * 60_000, { body: "حد عنده عميل النهارده" }), ""); assert.equal(await late(4 * 3600_000, pdf), ""); assert.equal(later.sent.length, 0);
  assert.equal(await late(40 * 60_000, pdf), "answer"); assert.equal(later.sent[0].to, "home@g.us", "asked in the group, told in the group");
  // The file first, before a word.
  const first = world(); first.rows.wa_admin_threads.push(ask({ _private: true }));
  await fromDeveloper(first.desk, { event: "message", payload: { from: "2@g.us", id: "i", body: "", ...pdf } }); assert.match(first.sent[0].body, /بص عليه/); assert.equal(first.sent[0].to, me);
}
// ---------- an old question for the group still goes to the group ----------
{
  const { rows, sent, desk } = world();
  rows.wa_admin_threads.push({ id: 9, kind: "question", state: "sent", group_id: "2@g.us", group_name: "modon", message_id: "true_2@g.us_Q9", body: "سؤال", answer: "طيب هشوف", nudge_at: "2026-12-28T10:00:00Z", created_at: now.toISOString(), back: { kind: "missing" } });
  await nudge(desk);
  assert.equal(sent[0]?.to, "home@g.us");
  sent.length = 0;
  assert.equal(await fromDeveloper(desk, { event: "message", payload: { from: "2@g.us", id: "false_2@g.us_IN2", body: "", hasMedia: true, media: { mimetype: "application/pdf", filename: "x.pdf" }, replyTo: { id: "Q9" } } }), "", "a bare file answers a client's question only");
}
assert.ok(!sayWait({ ref: "", items: ["x"], name: "", phone: "", conversation: "", project: "", lastInbound: now.toISOString() }, null, now).includes("تليفون"));
console.log("client waits: ok");
