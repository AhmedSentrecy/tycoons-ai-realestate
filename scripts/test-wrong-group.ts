// The evening of 28 Dec 2026, played again: a question about Gardens R8 went to Modon's Ras El Hekma group, "you sent it to
// the wrong group" found no open question, and she said that nothing had been sent (server/wa-direct/groups.ts, desk.ts).
// Run: node --import tsx scripts/test-wrong-group.ts
import assert from "node:assert/strict";
import { talk, type CommandDeps } from "../server/wa-direct/commands.ts";
import { fromDeveloper, nudge, sentQuestions, type DeskDeps } from "../server/wa-direct/desk.ts";
import { clearSeller, groupsFor, pickGroup } from "../server/wa-direct/groups.ts";
import { checkUnderstood } from "../server/wa-direct/understand.ts";

type Json = Record<string, unknown>;
const RAS = "111@g.us", CAPITAL = "222@g.us", now = () => new Date().toISOString();
const words = "مساء الخير، ممكن تبعتلي master plan وlayouts لـ Gardens R8؟";

function world() {
  const rows: Record<string, Json[]> = {
    wa_groups: [
      { group_id: RAS, name: "modon / Tai Tycoons", developer: "Modon", track: true }, { group_id: CAPITAL, name: "Modon / Tai Tycoons", developer: null, track: true },
      { group_id: "333@g.us", name: "Sodic / Tai Tycoons", developer: "SODIC", track: true }, { group_id: "444@g.us", name: "Sales Modon", developer: null, track: true },
    ],
    wa_unit_inbox: [...Array(9)].map((_, i) => ({ id: i + 1, project_name: "Gardens R8", source_group_id: CAPITAL })),
    wa_message_log: [{ id: 1, group_id: CAPITAL, sender: "Salma Youssef" }, { id: 2, group_id: RAS, sender: "Mayar Mahmoud" }, { id: 3, group_id: RAS, sender: "Ahmed SenTRecY" }],
    wa_review_items: [], wa_commands: [], media_admin_settings: [], projects: [], wa_project_aliases: [],
    wa_admin_threads: [{ id: 12, kind: "question", state: "sent", created_at: now(), nudge_at: "2020-01-01T00:00:00Z", group_id: RAS, group_name: "modon / Tai Tycoons", topic: "client", body: words, message_id: "m1", answer: null, back: { kind: "client", args: { _client: "محمد جبر", _project: "Gardens R8", _conversation: "c1" } } }],
  };
  const from = (table: string) => {
    const all = rows[table]; assert.ok(all, table);
    const tests: ((row: Json) => boolean)[] = []; let act = "read", values: Json = {}, sort = "", up = true, max = 1e9, single = false;
    const run = () => {
      let out = all.filter((row) => tests.every((test) => test(row)));
      if (act === "insert") { const row = { id: all.length + 100, created_at: now(), ...values }; all.push(row); out = [row]; }
      if (act === "update") for (const row of out) Object.assign(row, values);
      if (sort) out = [...out].sort((a, b) => (a[sort]! > b[sort]! ? 1 : -1) * (up ? 1 : -1));
      return { data: single ? out[0] ?? null : out.slice(0, max), error: null };
    };
    const test = (fn: (row: Json) => boolean) => (tests.push(fn), q);
    const q: Record<string, unknown> = {
      select: () => q, insert: (v: Json) => (act = "insert", values = v, q), update: (v: Json) => (act = "update", values = v, q), upsert: () => q,
      eq: (k: string, v: unknown) => test((r) => r[k] === v), is: (k: string, v: unknown) => test((r) => (r[k] ?? null) === v), in: (k: string, v: unknown[]) => test((r) => v.includes(r[k])),
      neq: (k: string, v: unknown) => test((r) => r[k] !== v), not: (k: string) => test((r) => r[k] != null), gte: (k: string, v: string) => test((r) => String(r[k]) >= v), lte: (k: string, v: string) => test((r) => String(r[k]) <= v),
      order: (k: string, o?: { ascending?: boolean }) => (sort = k, up = o?.ascending !== false, q), limit: (n: number) => (max = n, q), maybeSingle: () => (single = true, q),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  const out: { to: string; body: string }[] = [], db = { from };
  const send = (to: string, body: string) => { out.push({ to, body }); return Promise.resolve(`id${out.length}`); };
  const desk = { db, mode: "on", home: "home@g.us", boss: "boss@c.us", send } as DeskDeps;
  const deps: CommandDeps = { db, settings: () => Promise.resolve({ wa_command_mcp_key: "k" }), anthropicKey: () => Promise.resolve("k"), sendToGroup: async (to, body) => { await send(to, body); }, desk: () => Promise.resolve(desk) };
  const say = (body: string) => talk(deps, { logId: 1, groupId: "boss@c.us", sender: "Ahmed", body, mediaUrl: "", fileName: "" });
  return { rows, out, db, desk, say };
}
/** What Claude would answer, and what it was shown. */
let shownToClaude = "";
const claude = (answer: Json | string) => { globalThis.fetch = ((_: unknown, init: { body: string }) => { shownToClaude = init.body; return Promise.resolve(new Response(JSON.stringify({ content: [{ type: "text", text: typeof answer === "string" ? answer : JSON.stringify(answer) }], stop_reason: "end_turn" }))); }) as unknown as typeof fetch; };
const act = (n: number, value: string, what = "other_group") => ({ kind: "actions", sure: true, confirms_plan: false, reply: "", actions: [{ n, do: what, value }] });

// ---------- the evening, played again ----------
for (const value of ["", "Modon / Tai Tycoons"]) {
  const { rows, out, desk, say } = world();
  claude(act(100_012, value));
  await say("لا طبعا انت بعت على جروب غلط اصلا");
  assert.ok(shownToClaude.includes("ALREADY SENT") && shownToClaude.includes("Salma Youssef writes there") && shownToClaude.includes("sells Gardens R8"));
  assert.equal(out.length, 1, "nothing to a developer before he sees it");
  assert.ok(out[0].to === "boss@c.us" && out[0].body.includes("هبعت لجروب Modon / Tai Tycoons (آخر حد كتب فيه: Salma Youssef)") && out[0].body.includes(words), out[0].body);
  assert.equal(rows.wa_admin_threads[0].state, "closed", "no reminder to the wrong group");
  assert.equal(await nudge({ ...desk, now: new Date("2026-12-29T10:30:00Z") }), 0);
  const draft = rows.wa_review_items[0];
  claude(act(Number(draft.n), "", "send_draft"));
  await say("اه ابعتها");
  assert.deepEqual(out.filter((one) => one.to.endsWith("@g.us")), [{ to: CAPITAL, body: words }], "once, to the right group");
  assert.equal((rows.wa_admin_threads[1].back as Json).kind, "client", "the client is still told about the answer");
  // The same correction handed over again makes no second draft.
  claude(act(100_012, value));
  await say("بعت على جروب غلط");
  assert.equal(rows.wa_review_items.length, 1);
}
// ---------- the draft itself is on the wrong group: moved before it goes ----------
{
  const { rows, out, say } = world();
  rows.wa_admin_threads.length = 0;
  rows.wa_review_items.push({ id: 1, n: 5, kind: "ask", status: "open", tool: "desk", label: "x", created_at: now(), args: { _group: RAS, _group_name: "modon / Tai Tycoons", _project: "Gardens R8", _text: words, _topic: "client", _back: { kind: "client", args: {} } } });
  claude(act(5, "Modon / Tai Tycoons"));
  await say("لا لجروب مدن العاصمة");
  assert.equal((rows.wa_review_items[0].args as Json)._group, CAPITAL);
  assert.ok(out.length === 1 && out[0].body.includes("Salma Youssef"));
}
// ---------- not sure: he is asked, and nothing changes ----------
{
  const { rows, out, say } = world();
  rows.wa_unit_inbox.push({ id: 50, project_name: "Gardens R8", source_group_id: "333@g.us" });
  claude(act(100_012, ""));
  await say("ده جروب غلط");
  assert.ok(out[0].body.startsWith("تقصد أنهي جروب؟") && out[0].body.includes("Salma Youssef") && out[0].body.includes("Sodic"), out[0].body);
  assert.equal(rows.wa_admin_threads[0].state, "sent"); assert.equal(rows.wa_review_items.length, 0);
  claude(act(100_012, "مدن المنصورة"));
  await say("جروب مدن المنصورة");
  assert.ok(out[1].body.startsWith("ملقتش جروب اسمه مدن المنصورة"));
}
// ---------- any other request: she knows what went out, and does not promise to send ----------
{
  const { say } = world();
  let calls = 0;
  globalThis.fetch = ((_: unknown, init: { body: string }) => { shownToClaude = init.body; return Promise.resolve(new Response(JSON.stringify({ content: [{ type: "text", text: calls++ ? "الرد" : JSON.stringify({ kind: "request", sure: true, confirms_plan: false, reply: "", actions: [] }) }], stop_reason: "end_turn" }))); }) as unknown as typeof fetch;
  await say("أسعار جاردنز كام؟");
  assert.equal(calls, 2);
  assert.ok(shownToClaude.includes("THE RECORD") && shownToClaude.includes("to group modon / Tai Tycoons") && shownToClaude.includes("NO tool that writes to a WhatsApp group"));
}
// ---------- the pure parts ----------
{
  const { rows, db } = world();
  const current = { id: RAS, name: "modon / Tai Tycoons" };
  assert.deepEqual((await groupsFor(db, "Gardens R8", current)).map((group) => group.id), [CAPITAL, RAS]);
  assert.equal((await pickGroup(db, "sodic", "Gardens R8", current)).one?.id, "333@g.us", "any group of ours, by name");
  assert.equal((await pickGroup(db, "sales", "Gardens R8", current)).one, undefined, "never our own team's group");
  assert.equal(clearSeller(new Map([[CAPITAL, 43]]), rows.wa_groups), CAPITAL);
  assert.equal(clearSeller(new Map([[CAPITAL, 5], [RAS, 4]]), rows.wa_groups), "", "two that sell it: none is clear");
  assert.equal(clearSeller(new Map([["444@g.us", 9]]), rows.wa_groups), "");
  const [sent] = await sentQuestions(db);
  for (const bad of ["send_draft", "drop", "rewrite_draft"]) assert.equal(checkUnderstood(act(Number(sent.n), "x", bad), [{ n: Number(sent.n), kind: "sent", label: "" }]).answers.length, 0, bad);
}
// ---------- a new message, from nothing: a draft first, sent once by his yes, and the answer comes back to him ----------
const ask = (group: string, message: string, project = "") => ({ kind: "message", sure: true, confirms_plan: false, actions: [], reply: "", group, project, message });
{
  const { rows, out, desk, say } = world();
  rows.wa_admin_threads.length = 0;
  claude(ask("Sodic / Tai Tycoons", "مساء الخير، ممكن آخر أسعار June؟", "June"));
  await say("ابعتي لجروب سوديك اسأليهم على أسعار جون");
  assert.ok(shownToClaude.includes("- Sodic / Tai Tycoons (developer: SODIC)") && !shownToClaude.includes("Sales Modon"), "she sees the developers' groups, never our own");
  assert.deepEqual(out.map((one) => one.to), ["boss@c.us"], "a draft only");
  assert.ok(out[0].body.startsWith("هبعت لجروب Sodic / Tai Tycoons:") && out[0].body.includes("آخر أسعار June"));
  claude(act(Number(rows.wa_review_items[0].n), "", "send_draft"));
  await say("ابعتي");
  await say("ابعتي");
  assert.deepEqual(out.filter((one) => one.to.endsWith("@g.us")), [{ to: "333@g.us", body: "مساء الخير، ممكن آخر أسعار June؟" }], "once");
  assert.equal(await fromDeveloper(desk, { event: "message", payload: { from: "333@g.us", id: "false_333@g.us_X", body: "الأسعار في الملف", replyTo: { id: "id" + 2 } } }), "answer");
  assert.ok(out.at(-1)!.to === "home@g.us" && out.at(-1)!.body.includes("الأسعار في الملف"));
}
for (const [group, message, want] of [["", "نص", "لأنهي جروب"], ["Sodic / Tai Tycoons", "", "أكتب لجروب"], ["MODON", "نص", "أكتر من جروب"], ["مجهول", "نص", "ملقتش جروب"]]) {
  const { rows, out, say } = world();
  rows.wa_admin_threads.length = 0;
  claude(ask(group, message));
  await say("ابعتي رسالة");
  assert.ok(out.length === 1 && out[0].to === "boss@c.us" && out[0].body.includes(want), out[0].body);
  assert.equal(rows.wa_review_items.length, 0, "nothing that a yes could send");
}
console.log("wrong group: ok");
