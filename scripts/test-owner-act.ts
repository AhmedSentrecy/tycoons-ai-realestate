// What Ahmed has done from his private chat (server/wa-direct/act.ts): a plan first, his yes, once, and "done" only with proof.
// Run: node --import tsx scripts/test-owner-act.ts
import assert from "node:assert/strict";
import { checkWanted, planAct, runAct, FRESH } from "../server/wa-direct/act.ts";
import { talk, type CommandDeps } from "../server/wa-direct/commands.ts";
import { parseAnswers } from "../server/wa-direct/answers.ts";

type Json = Record<string, unknown>;
const URL_ = "https://x.supabase.co/storage/v1/object/public/property-images/wa-archive/9.pdf";
const client = { lead: "l1", number: 102, name: "Client Three", chat: "c1", last_in: "2027-01-02T10:00:00.123456+00:00", open: true, promise: true };
function scene(over: { found?: Json[]; see?: Json[]; begin?: Json | Error; act?: boolean } = {}) {
  const rows: Record<string, Json[]> = { wa_review_items: [], wa_commands: [], wa_message_log: [
    { id: 1, created_at: new Date().toISOString(), group_id: "1@g.us", group_name: "Icon / Tai", file_name: "145+38m b9.pdf", kind: "pdf", media_temp_url: URL_ },
    { id: 2, created_at: new Date().toISOString(), group_id: "1@g.us", group_name: "Icon / Tai", file_name: "", kind: "image", media_temp_url: URL_ },
    { id: 3, created_at: new Date().toISOString(), group_id: "2@g.us", group_name: "Other", file_name: "Icon.pdf", kind: "pdf", media_temp_url: "missing:x" },
    { id: 4, created_at: new Date().toISOString(), group_id: "home@g.us", status: "claude_site_command", group_name: "site", file_name: "Icon mine.pdf", kind: "pdf", media_temp_url: URL_ }] };
  const from = (table: string) => {
    const all = (rows[table] ??= []), tests: ((row: Json) => boolean)[] = []; let act = "read", values: Json = {}, single = false, down = false;
    const run = () => {
      let out = all.filter((row) => tests.every((test) => test(row)));
      if (act === "insert") { const row = { id: all.length + 50, created_at: new Date().toISOString(), ...values }; all.push(row); out = [row]; }
      if (act === "update") for (const row of out) Object.assign(row, values);
      if (down) out = [...out].reverse();
      return { data: single ? out[0] ?? null : out.map((row) => ({ ...row })), error: null };
    };
    const test = (fn: (row: Json) => boolean) => (tests.push(fn), q);
    const q: Record<string, unknown> = { select: () => q, insert: (v: Json) => (act = "insert", values = v, q), update: (v: Json) => (act = "update", values = v, q), eq: (k: string, v: unknown) => test((r) => r[k] === v), in: (k: string, v: unknown[]) => test((r) => v.includes(r[k])), neq: () => q, not: () => q, is: (k: string, v: unknown) => test((r) => (r[k] ?? null) === v), gte: () => q, lte: () => q, order: () => (down = true, q), limit: () => q, maybeSingle: () => (single = true, q), then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no) };
    return q;
  };
  const calls: Json[] = [], see = [...(over.see ?? [{ status: "sent" }])], out: string[] = []; let answer: Json = {};
  const call = async (p: Json) => { calls.push(p); if (p.op === "find") return over.found ?? [client]; if (p.op === "see") return see.length > 1 ? see.shift() : see[0]; if (over.begin instanceof Error) throw over.begin; return over.begin ?? { ok: true }; };
  const door = { db: { from } as never, call, wait: async () => undefined };
  globalThis.fetch = (async () => new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ sure: true, confirms_plan: false, actions: [], reply: "", topic: "", ...answer }) }] }))) as unknown as typeof fetch;
  const deps = { db: { from }, settings: async () => ({}), anthropicKey: async () => "k", sendToGroup: async (_: string, body: string) => { out.push(body); }, status: async () => ({}), ...(over.act === false ? {} : { act: call }) } as unknown as CommandDeps;
  const say = (body: string, read: Json = {}) => { answer = read; return talk(deps, { logId: 1, groupId: "a@lid", sender: "Ahmed", body, mediaUrl: "", fileName: "", mine: true }); };
  return { rows, calls, door, out, say };
}
const want = (over: Json) => checkWanted({ do: "reply", who: ["زياد", "Client"], text: "أهلاً", when: "", file: "", ...over })!;
const did = (calls: Json[]) => calls.filter((call) => !["find", "see"].includes(String(call.op)));

{ // The plan shows the client and the exact words, and nothing is done.
  const { door, calls, rows } = scene();
  const plan = await planAct(door, want({ text: "أهلاً بحضرتك،\nهبعتلك المخطط بكرة" }));
  assert.match(plan, /Client Three \(L-00102\)/); assert.ok(plan.includes("أهلاً بحضرتك،\nهبعتلك المخطط بكرة")); assert.match(plan, /\(\d+\)$/);
  assert.equal(did(calls).length, 0);
  const done = await runAct(door, rows.wa_review_items[0]); assert.ok(done.ok); assert.match(done.said, /^✅ اتبعتت/);
  assert.deepEqual(did(calls)[0], { op: "reply", ref: 50, lead: "l1", chat: "c1", last_in: client.last_in, text: "أهلاً بحضرتك،\nهبعتلك المخطط بكرة" });
}
{ // A developer's file: the PDF before a picture, never one that we do not have.
  const { door, calls, rows } = scene();
  const plan = await planAct(door, want({ text: "", file: "Icon" })); assert.match(plan, /ملف: 145\+38m b9\.pdf \(من جروب Icon/);
  await runAct(door, rows.wa_review_items[0]); assert.equal(did(calls)[0].file_url, URL_); assert.equal(did(calls)[0].file_kind, "document");
  assert.match(await planAct(door, want({ file: "Sarai" })), /ملقتش ملف/);
}
{ // Not clear, or not possible: he is told, and no plan is kept.
  for (const [over, wanted, says] of [
    [{ found: [] }, {}, /ملقتش عميل/], [{ found: [client, { ...client, number: 7 }] }, {}, /تقصد أنهي/], [{ found: [{ ...client, open: false }] }, {}, /عدّى 24 ساعة/], [{ found: [{ ...client, chat: null }] }, {}, /محادثة واتساب/],
    [{}, { text: "" }, /أكتب لـ/], [{}, { who: [] }, /أنهي عميل/], [{}, { do: "followup", when: "" }, /يوم إيه/], [{}, { do: "followup", when: "2020-01-01 10:00" }, /فات/], [{ found: [{ ...client, promise: false }] }, { do: "promise" }, /مفيش وعد/],
  ] as [Parameters<typeof scene>[0], Json, RegExp][]) { const { door, rows } = scene(over); assert.match(await planAct(door, want(wanted)), says); assert.equal(rows.wa_review_items.length, 0); }
  assert.equal(checkWanted({ do: "start", who: [] }), null); assert.equal(checkWanted({ do: "" }), null);
}
{ // "Done" only when it shows. Sara's laptop saying ok is not enough (stop_inbound answers ok without looking).
  const sara = async (name: string, see: Json[], begin?: Json | Error) => { const { door, rows } = scene({ see, begin }); await planAct(door, want({ do: name, who: [] })); return runAct(door, rows.wa_review_items[0]); };
  assert.ok((await sara("stop_inbound", [{ status: "sent" }, { status: "done", fresh: false, inbound: false }, { status: "done", fresh: true, inbound: false }])).ok);
  const lie = await sara("stop_inbound", [{ status: "done", fresh: true, inbound: true }]); assert.ok(!lie.ok); assert.match(lie.said, /لسه باينة بترد/);
  assert.match((await sara("stop", [{ status: "failed", why: "مفيش حملة شغالة" }])).said, /مفيش حملة شغالة/); assert.match((await sara("stop", [{ status: "expired" }])).said, /محصلش حاجة/);
  assert.match((await sara("stop", [{ status: "sent" }])).said, /لسه مردش/); assert.match((await sara("stop", [], { ok: false, why: "laptop_off" })).said, /لابتوب سارة/); assert.match((await sara("stop", [], new Error("x"))).said, /مش متأكدة/);
  assert.ok(!(await sara("start_all", [{ status: "done", fresh: true, inbound: true, phone: false }])).ok);
}
{ // In the chat: plan, then his yes, once. The same yes again does nothing.
  const { say, out, calls, rows } = scene();
  await say("ردي على زياد قوليله أهلاً", { kind: "act", act: { do: "reply", who: ["زياد"], text: "أهلاً", when: "", file: "" } });
  assert.match(out.at(-1)!, /أبعتها كده/); assert.equal(did(calls).length, 0);
  const n = Number(rows.wa_review_items[0].n);
  await say("خليها أهلاً يا زياد", { kind: "actions", actions: [{ n, do: "rewrite_draft", value: "أهلاً يا زياد" }] }); assert.match(out.at(-1)!, /«أهلاً يا زياد»/); assert.equal(did(calls).length, 0);
  assert.equal(await say("اه", { kind: "actions", actions: [{ n, do: "send_draft", value: "" }] }), "done"); assert.equal(did(calls).length, 1); assert.equal(did(calls)[0].text, "أهلاً يا زياد");
  await say(`نفذ ${n}`); assert.equal(did(calls).length, 1);
}
{ // "لا، لخالد": only the newest plan can be approved. A change that came in between is what is sent. The log holds no client.
  const { door, rows, say, calls } = scene(); await planAct(door, want({})); await planAct(door, want({ text: "تاني" }));
  assert.deepEqual(rows.wa_review_items.map((row) => row.status), ["expired", "open"]);
  const row = rows.wa_review_items[1]; await say("اه", { kind: "actions", actions: [{ n: row.n, do: "send_draft", value: "" }] });
  assert.equal(did(calls).length, 1); assert.equal(did(calls)[0].text, "تاني"); assert.ok(!JSON.stringify(rows.wa_commands).includes("Client Three"));
  const odd = scene({ see: [{ status: "sent", why: "save" }] }); await planAct(odd.door, want({})); const end = await runAct(odd.door, odd.rows.wa_review_items[0]); assert.ok(!end.ok); assert.match(end.said, /متبعتهاش تاني/);
}
{ // "نفذ الكل" never reaches a client; an old plan is not done; with the setting off, or in the group, there is no such thing.
  assert.deepEqual(parseAnswers("نفذ الكل", [{ n: 1, kind: "offer" }, { n: 2, kind: "act" }]), [{ n: 1, do: "run" }]);
  const { door, rows, calls } = scene(); await planAct(door, want({})); rows.wa_review_items[0].created_at = new Date(Date.now() - FRESH - 1000).toISOString();
  assert.match((await runAct(door, rows.wa_review_items[0])).said, /قديم/); assert.equal(did(calls).length, 0);
  const off = scene({ act: false }); off.rows.wa_review_items.push({ id: 1, n: 5, kind: "act", status: "open", created_at: new Date().toISOString(), label: "x", args: { _act: { op: "reply" } } });
  await off.say("نفذ 5"); assert.equal(off.calls.length, 0); assert.match(off.out.at(-1)!, /معملتش حاجة/);
  await off.say("وقفي الحملة", { kind: "act", act: { do: "stop" } }); assert.equal(off.calls.length, 0);
}
console.log("owner act: ok");
