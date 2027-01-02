// The review of 2 January 2027: ✅ only when the tools say it is saved, one yes = one plan of one chat, and the newest cash discount wins.
// Run: node --import tsx scripts/test-admin-proof.ts
import assert from "node:assert/strict";
import { callsOf, proofOf, saysYes, talk, type Call, type CommandDeps } from "../server/wa-direct/commands.ts";
import { cashChange, fileCash, type PaymentDeps } from "../server/wa-direct/payments.ts";

type Json = Record<string, unknown>;
const GROUP = "g@g.us", PRIVATE = "a@lid";
function world(rows: Record<string, Json[]>) {
  const from = (table: string) => {
    const all = (rows[table] ??= []), tests: ((row: Json) => boolean)[] = []; let act = "read", values: Json = {}, sort = "", up = true, max = 1e9, single = false;
    const run = () => {
      let out = all.filter((row) => tests.every((test) => test(row)));
      if (act === "insert") { const row = { id: all.length + 100, created_at: new Date().toISOString(), ...values }; all.push(row); out = [row]; }
      if (act === "update") for (const row of out) Object.assign(row, values);
      if (sort) out = [...out].sort((a, b) => (a[sort]! > b[sort]! ? 1 : -1) * (up ? 1 : -1));
      return { data: single ? out[0] ? { ...out[0] } : null : out.slice(0, max).map((row) => ({ ...row })), error: null };
    };
    const test = (fn: (row: Json) => boolean) => (tests.push(fn), q);
    const q: Record<string, unknown> = {
      select: () => q, insert: (v: Json) => (act = "insert", values = v, q), update: (v: Json) => (act = "update", values = v, q),
      eq: (k: string, v: unknown) => test((r) => r[k] === v), is: (k: string, v: unknown) => test((r) => (r[k] ?? null) === v), in: (k: string, v: unknown[]) => test((r) => v.includes(r[k])),
      neq: (k: string, v: unknown) => test((r) => r[k] !== v), not: (k: string) => test((r) => r[k] != null), gte: (k: string, v: string) => test((r) => String(r[k]) >= v), lte: (k: string, v: string) => test((r) => String(r[k]) <= v),
      order: (k: string, o?: { ascending?: boolean }) => (sort = k, up = o?.ascending !== false, q), limit: (n: number) => (max = n, q), maybeSingle: () => (single = true, q),
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  return { from } as never;
}
/** One message of his, with a plan that waits in some chat, and what Claude does in the run. */
function scene(planChat = PRIVATE, tools: string[] = ["plan:offer_save"]) {
  const rows: Record<string, Json[]> = {
    wa_message_log: [{ id: 1, group_id: planChat }, { id: 2, group_id: PRIVATE }, { id: 3, group_id: PRIVATE }, { id: 4, group_id: GROUP }],
    wa_commands: [{ id: 10, log_id: 1, created_at: new Date(Date.now() - 60_000).toISOString(), command: "غيري العرض", reply: "هغير عرض Kazumi. أعمل كده؟", status: "awaiting", tools_used: tools }],
  };
  const out: string[] = [], runs: Json[] = [];
  const deps = { db: world(rows), settings: async () => ({ wa_command_mcp_key: "k" }), anthropicKey: async () => "k", sendToGroup: async (_: string, body: string) => { out.push(body); } } as unknown as CommandDeps;
  const say = (content: Json[], logId = 2, groupId = PRIVATE, stop = "end_turn", body = "claude نفذ") => {
    globalThis.fetch = (async (_: unknown, init: { body: string }) => { runs.push(JSON.parse(init.body)); await new Promise((next) => setTimeout(next, 5)); return new Response(JSON.stringify({ content, stop_reason: stop })); }) as unknown as typeof fetch;
    return talk(deps, { logId, groupId, sender: "Ahmed", body, mediaUrl: "", fileName: "" });
  };
  const opened = (i = 0) => Object.keys((((runs[i].tools as Json[])[0]).configs) as Json);
  const fail = () => { globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: "busy" } }), { status: 529 })) as unknown as typeof fetch; return talk(deps, { logId: 2, groupId: PRIVATE, sender: "Ahmed", body: "claude نفذ", mediaUrl: "", fileName: "" }); };
  return { rows, out, runs, say, opened, fail };
}
const called = (id: string, name: string, input: Json = {}) => ({ type: "mcp_tool_use", id, name, input }), result = (id: string, bad = false) => ({ type: "mcp_tool_result", tool_use_id: id, is_error: bad, content: [] }), words = (value: string) => ({ type: "text", text: value });

{ // Saved: ✅, and only the tools of the plan were open.
  const { rows, say, opened, out } = scene();
  assert.equal(await say([called("a", "offer_save"), result("a"), words("اتعدل.")]), "done");
  assert.equal(rows.wa_commands[1].status, "done"); assert.equal(rows.wa_commands[0].status, "done");
  assert.ok(opened().includes("offer_save") && opened().includes("rebuild_site") && opened().includes("offers_list"));
  assert.ok(!opened().includes("project_create") && !opened().includes("whatsapp_units_approve"), "nothing beyond the plan");
  assert.ok(!out.at(-1)!.includes("⚠️"));
}
{ // The tool failed, whatever she says.
  for (const text of ["تعذر التنفيذ.", "اتعدل خلاص!"]) {
    const { rows, say, out } = scene();
    assert.equal(await say([called("a", "offer_save"), result("a", true), words(text)]), "handled", "no ✅");
    assert.equal(rows.wa_commands[1].status, "error"); assert.equal(rows.wa_commands[1].error, "not_saved:offer_save"); assert.ok(out.at(-1)!.includes("لسه متعملش"));
  }
}
{ // Half of it, no answer from a tool, a stop in the middle, and nothing done at all (28 December: "مقدرش أبعت" got ✅).
  const half = scene(); assert.equal(await half.say([called("a", "offer_save", { id: 1 }), result("a"), called("b", "offer_save", { id: 2 }), result("b", true), words("خلصت")]), "handled");
  assert.ok(half.out.at(-1)!.includes("اتنفذ 1 من 2"));
  const silent = scene(); assert.equal(await silent.say([called("a", "offer_save"), words("خلصت")]), "handled"); assert.deepEqual(silent.rows.wa_commands[1].tools_used.slice(1), ["offer_save:no_result"]);
  const cut = scene(); assert.equal(await cut.say([], 2, PRIVATE, "max_tokens"), "handled"); assert.equal(cut.rows.wa_commands[1].status, "ignored"); assert.ok(cut.out.at(-1)!.includes("مفيش حاجة اتغيرت"));
  const none = scene(); assert.equal(await none.say([words("مقدرش أبعت الرسالة.")]), "handled"); assert.ok(none.out.at(-1)!.includes("مفيش حاجة اتغيرت"));
}
{ // A second try that worked is a success; on another thing it is not.
  const call = (id: number, ok?: boolean): Call => ({ name: "offer_save", input: { id }, ok });
  assert.equal(proofOf([call(1, false), call(1, true)]).open.length, 0); assert.equal(proofOf([call(1, false), call(2, true)]).open.length, 1);
  assert.deepEqual(proofOf([{ name: "offers_list", input: {}, ok: false }]), { done: [], open: [] });
}
{ // A plan of the group is not approved from his private chat.
  const { rows, say, opened } = scene(GROUP);
  await say([words("تقصد إيه؟")]);
  assert.ok(!opened().includes("offer_save")); assert.equal(rows.wa_commands[0].status, "awaiting", "it still waits in its own chat");
  assert.equal(await say([called("a", "offer_save"), result("a"), words("اتعدل.")], 4, GROUP), "done");
}
{ // Two yeses at once: one run.
  const { runs, say, out } = scene();
  const both = await Promise.all([say([called("a", "offer_save"), result("a"), words("اتعدل.")], 2), say([called("a", "offer_save"), result("a"), words("اتعدل.")], 3)]);
  assert.deepEqual(both.sort(), ["done", "handled"]);
  assert.equal(runs.filter((run) => JSON.stringify(run.tools).includes("offer_save")).length, 1, "carried out once"); void out;
}
{ // A plan is kept with its tools, and he does not see that line. A plan that names none opens none.
  const { rows, say, out } = scene(GROUP);
  await say([words("هعمل كذا. أعمل كده؟\n[[TOOLS: offer_save, drop_table, rebuild_site]]\n[[AWAITING_CONFIRMATION]]")]);
  assert.equal(rows.wa_commands[1].status, "awaiting"); assert.deepEqual((rows.wa_commands[1].tools_used as string[]).filter((name) => name.startsWith("plan:")), ["plan:offer_save", "plan:rebuild_site"]);
  assert.ok(!out.at(-1)!.includes("[["));
  const bare = scene(PRIVATE, []); await bare.say([words("الخطة تاني")]); assert.ok(!bare.opened().includes("offer_save") && !bare.opened().includes("rebuild_site"));
}

{ // Another question after a plan is a new request, not a yes: read only, and an answer is a finished answer.
  const { say, opened, out } = scene();
  assert.equal(await say([words("عندنا 3 عروض.")], 2, PRIVATE, "end_turn", "claude إيه العروض اللي عندنا؟"), "done");
  assert.ok(!opened().includes("offer_save") && !out.at(-1)!.includes("مفيش حاجة"));
  for (const yes of ["claude نفذ ١ و ٢ و ٤", "claude اه", "Claude ايوة اعمل كدة", "claude موافق"]) { const one = scene(); await one.say([called("a", "offer_save"), result("a"), words("اتعدل.")], 2, PRIVATE, "end_turn", yes); assert.ok(one.opened().includes("offer_save"), yes); }
}
{ // Found by the review of this very fix: the real shapes of the tools.
  const offer = (name: string, ok: boolean): Call => ({ name: "offer_save", input: { fact: { project_name: name, kind: "offer" } }, ok }), photo = (url: string, ok: boolean): Call => ({ name: "project_image_upload", input: { project: "Kazumi", image_url: url }, ok });
  assert.equal(proofOf([offer("Kazumi", false), offer("Sarai", true)]).open.length, 1); assert.equal(proofOf([offer("Kazumi", false), offer("Kazumi", true)]).open.length, 0);
  assert.equal(proofOf([photo("1", false), photo("2", true)]).open.length, 1); assert.equal(proofOf([{ name: "offer_save", input: {}, ok: false }, { name: "offer_save", input: {}, ok: true }]).open.length, 1);
  const zero = [...callsOf([called("a", "whatsapp_units_approve", { ids: [1, 2] }), { type: "mcp_tool_result", tool_use_id: "a", is_error: false, content: [words('{"ok":true,"approved":0,"skipped":[1,2]}')] }]).values()];
  assert.equal(proofOf(zero).open.length, 1, "ok for nothing is nothing");
  // The rebuild: too soon is no failure, and alone it is no change.
  const soon = scene(); assert.equal(await soon.say([called("a", "offer_save"), result("a"), called("b", "rebuild_site"), result("b", true), words("اتعدل.")]), "done"); assert.ok(soon.out.at(-1)!.includes("اتحفظ"));
  const only = scene(); assert.equal(await only.say([called("b", "rebuild_site"), result("b"), words("اتعدل.")]), "handled");
  for (const yes of ["نفّذ", "اعملي", "اعمل", "اوكي", "أوكي", "يلا", "كملي", "اعتمدي", "نفذ ١ و ٢"]) assert.ok(saysYes(`claude ${yes}`), yes);
  for (const no of ["مش موافق", "شوفي عروض Go Heliopolis", "لا بلاش", "استني متنفذيش", "إيه الأخبار"]) assert.ok(!saysYes(`claude ${no}`), no);
  // Nothing came of his yes: the plan still waits. After a tool ran it does not.
  const idle = scene(); await idle.say([words("ناقصني المنطقة.")]); assert.equal(idle.rows.wa_commands[0].status, "awaiting");
  const down = scene(); await down.fail(); assert.equal(down.rows.wa_commands[0].status, "awaiting"); assert.ok(down.out.at(-1)!.includes("معملتش حاجة"));
  for (const one of [idle, down]) { assert.equal(await one.say([called("a", "offer_save"), result("a"), words("اتعدل.")], 3), "done", "his next yes finds the plan"); assert.ok(one.opened(one.runs.length - 1).includes("offer_save")); }
  const failed = scene(); await failed.say([called("a", "offer_save"), result("a", true), words("لأ")]); assert.equal(failed.rows.wa_commands[0].status, "done");
}
// ---------- the newest cash discount ----------
const cash = (pct: number, until = "") => ({ project: "p", until, items: [{ pct, upto: false, scope: "", condition: "" }] });
const file = (facts: Json[], item: ReturnType<typeof cash>, log: number, at: string) => fileCash({ db: world({ sales_facts: facts }), now: new Date("2027-01-02T12:00:00Z") } as unknown as PaymentDeps, item, `Kazumi: خصم كاش ${item.items[0].pct}%.`, "Kazumi", { developer: "" }, log, at.slice(0, 10), at);
const live = (facts: Json[]) => facts.filter((row) => row.status === "active").map((row) => row.statement_ar);
const early = "2027-01-02T08:00:00Z", late = "2027-01-02T10:00:00Z";
for (const order of [[1, 0], [0, 1]]) {
  const facts: Json[] = [], messages: [ReturnType<typeof cash>, number, string][] = [[cash(20), 201, early], [cash(25), 202, late]];
  for (const i of order) await file(facts, ...messages[i]);
  assert.deepEqual(live(facts), ["Kazumi: خصم كاش 25%."], `read in the order ${order}`);
}
{ // The same number with another last day: shorter, longer, and a message that names none.
  const facts: Json[] = [];
  await file(facts, cash(20, "2027-01-15"), 201, early); await file(facts, cash(20, "2027-01-05"), 202, late);
  assert.equal(facts.length, 1); assert.equal(facts[0].valid_until, "2027-01-05"); assert.equal((facts[0].numbers as Json).log, 202);
  assert.equal(((facts[0].numbers as Json).was as Json[])[0].until, "2027-01-15", "what was there is kept");
  await file(facts, cash(20, "2027-01-30"), 203, "2027-01-03T08:00:00Z"); assert.equal(facts[0].valid_until, "2027-01-30");
  await file(facts, cash(20), 204, "2027-01-04T08:00:00Z"); assert.equal(facts[0].valid_until, "2027-01-30");
  await file(facts, cash(20, "2027-01-10"), 200, early); assert.equal(facts[0].valid_until, "2027-01-30", "an older message changes nothing");
}
{ // Lines written before this fix have no moment, only "رسالة 202".
  const old = { id: 1, statement: "Kazumi: خصم كاش 25%.", date: "2027-01-02", numbers: { scopes: "|", whole: true }, log: 202 };
  assert.equal(cashChange(cash(20).items, "2027-01-02", [old], { at: early, log: 201 }).action, "old");
  assert.equal(cashChange(cash(30).items, "2027-01-02", [old], { at: late, log: 203 }).action, "add");
}
console.log("admin proof: ok");
