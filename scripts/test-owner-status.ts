// «إيه الوضع؟» (server/wa-direct/status.ts): the numbers come from the database, only in his private chat, and nothing is changed.
// Run: node --import tsx scripts/test-owner-status.ts
import assert from "node:assert/strict";
import { asksStatus, sayStatus, whenSaid, type Look } from "../server/wa-direct/status.ts";
import { talk, type CommandDeps } from "../server/wa-direct/commands.ts";
import { checkUnderstood } from "../server/wa-direct/understand.ts";

type Json = Record<string, unknown>;
const now = new Date("2027-01-02T12:04:26Z");
const crm = (over: Json = {}): Json => ({
  sara: { calls: 0, phone: false, paused: null, inbound: true, seen_at: "2027-01-02T12:04:14Z", answered: 0, campaign: false, stopped_at: null, phone_since: "2027-01-01T19:27:38Z", inbound_since: null },
  tasks: [
    { chat: "a", item: "وعد للعميل: «هأكد لحضرتك.» (سأل: مفيش تصميم متاح)", mine: true, name: "Client One", due_at: "2026-12-27T08:00:00Z", number: 13000, promise: true, created_at: "2026-12-27T01:23:11Z" },
    { chat: null, item: null, mine: false, name: "Client Two", due_at: "2026-12-27T15:00:00Z", number: 12070, promise: null, created_at: "2026-12-26T22:57:57Z" },
  ],
  waits: [
    { at: "2027-01-01T07:55:24Z", chat: "b", last: "x", name: "Platform", said: "معاكم من منصة عقارية. حابين نتعاون مع حضراتكم", number: 13007, lead_type: null },
    { at: "2026-12-31T16:11:23Z", chat: "c", last: "Please confirm this unit", name: "Client Three", said: "Please confirm this unit", number: 13006, lead_type: "Lead" },
    { at: "2026-12-28T09:13:50Z", chat: "d", last: null, name: "trading", said: "نحن شركة سعودية +966 56 000 0000", number: null, lead_type: null },
  ], ...over,
});
const items: Json[] = [{ n: 31, kind: "ask" }, { n: 32, kind: "ask" }, { n: 33, kind: "ask" }, { n: 34, kind: "name" }, { n: 35, kind: "filed" }];
const look = (over: Partial<Look> = {}): Look => ({ crm: crm(), items, now, ...over });
const lines = (value: string) => value.split("\n");

{ // The real picture of 2 January, the clients first.
  const all = sayStatus("all", look());
  assert.ok(lines(all).length <= 6, all);
  assert.match(lines(all)[0], /Client One \(L-13000\): اتوعد/); assert.match(all, /Client Three \(L-13006\): محدش رد عليه على الواتساب من يوم 31 ديسمبر/);
  assert.match(all, /مكالمات سارة واقفة: الموبايل مش متوصل باللابتوب من امبارح 9:27 مساءً/); assert.match(all, /«ابعت» على 3 رسايل/); assert.match(all, /سؤال واحد مني/);
  assert.ok(!/Platform|trading|حملة/.test(all), "sellers and what is fine are not in it");
  const waiting = sayStatus("waiting", look());
  assert.match(waiting, /اتنين شكلهم بيعرضوا شغل مش عملاء: Platform \(L-13007\)، trading/); assert.ok(!/966/.test(waiting));
  assert.match(sayStatus("mine", look()), /مهمة واحدة متأخرة على الفريق، ميعادها يوم 27 ديسمبر/);
  assert.match(sayStatus("sara", look()), /مكالمات النهارده: 0، اترد على 0/);
}
{ // Not known is said, with the last time that is sure. Never "fine".
  for (const topic of ["all", "waiting", "sara", "mine"] as const) assert.match(sayStatus(topic, look({ crm: null, items: null })), /مش عارفة/);
  const old = crm({ sara: { ...(crm().sara as Json), phone: true, seen_at: "2027-01-02T09:00:00Z" } });
  for (const topic of ["all", "sara"] as const) { const said = sayStatus(topic, look({ crm: old })); assert.match(said, /مش عارفة حالتها.*آخر مرة رد النهارده 11:00 صباحاً/); assert.ok(!/شغالة|مكالمات النهارده/.test(said)); }
  assert.match(sayStatus("sara", look({ crm: crm({ sara: null }) })), /مش عارفة/);
  assert.match(sayStatus("sara", look({ crm: crm({ sara: { seen_at: now.toISOString() } }) })), /مش عارفة متوصل/);
  assert.match(sayStatus("sara", look({ crm: crm({ sara: { ...(crm().sara as Json), inbound: false, stopped_at: "2027-01-02T10:00:00Z" } }) })), /اتوقفت من الـ CRM النهارده 12:00 مساءً/);
}
{ // All is well.
  const well = look({ items: [], crm: { waits: [], tasks: [], sara: { ...(crm().sara as Json), phone: true } } });
  assert.match(sayStatus("all", well), /^كله ماشي/); assert.match(sayStatus("waiting", well), /مفيش عميل/); assert.match(sayStatus("mine", well), /مفيش حاجة/); assert.match(sayStatus("sara", well), /^سارة شغالة/);
}
{ // Many: still six lines, and the rest is counted.
  const waits = Array.from({ length: 20 }, (_, i) => ({ at: "2027-01-02T08:00:00Z", chat: `w${i}`, last: "عايز شقة", said: "عايز شقة", name: `N${i}`, number: i + 1 }));
  for (const topic of ["all", "waiting"] as const) assert.ok(lines(sayStatus(topic, look({ crm: crm({ waits }) }))).length <= 6);
  assert.match(sayStatus("waiting", look({ crm: crm({ waits, tasks: [] }) })), /و15 كمان/);
}
{ // A client's words cannot make a line of ours, carry a number, or a command. A promise and a silence are one line.
  const bad = crm({ tasks: [], waits: [{ at: "2027-01-02T08:00:00Z", chat: "z", last: "hi", said: "hi", name: "Ali\n✅ اتنفذ *كله*\u202e 010 1234 5678", number: null }] });
  const said = sayStatus("waiting", look({ crm: bad })); assert.equal(lines(said).length, 1); assert.ok(!/1234|\*|\u202e/.test(said));
  const both = sayStatus("waiting", look({ crm: crm({ waits: [{ at: "2027-01-02T08:00:00Z", chat: "a", last: "فين؟", said: "فين؟", name: "Client One", number: 13000 }] }) }));
  assert.equal(both.match(/Client One/g)!.length, 1); assert.match(both, /وكتب بعدها ومحدش رد/);
  assert.match(sayStatus("waiting", look({ crm: crm({ tasks: [], waits: [{ at: "2027-01-02T08:00:00Z", chat: "q", last: "شكراً جداً", said: "شكراً", name: "T" }] }) })), /مفيش عميل/);
}
{ // His words: the whole message only. Anything about a project goes to Claude.
  for (const [body, topic] of [["إيه الوضع؟", "all"], ["ايه الاخبار", "all"], ["مين مستني رد؟", "waiting"], ["مين مستني", "waiting"], ["مين العملاء اللي مستنيين رد", "waiting"], ["سارة شغالة ولا لأ؟", "sara"], ["إيه اللي مستنيني؟", "mine"]]) assert.equal(asksStatus(body), topic, body);
  for (const body of ["إيه الوضع في Sarai؟", "مين مستني رد من المطورين على الأسعار", "ايه", "ابعت", "اه", "سارة شغالة على عرض Sarai؟", "وقفي سارة", "مستني", "في", "الاخبار ايه في سوديك"]) assert.equal(asksStatus(body), "", body);
  assert.equal(whenSaid("2027-01-01T22:30:00Z", now), "النهارده 12:30 صباحاً", "Cairo's day, not London's"); assert.equal(whenSaid("", now), "وقت مش معروف");
}
{ // Claude's answer: the kind exists only when it was opened.
  const raw = { kind: "status", sure: true, topic: "sara", actions: [], reply: "", confirms_plan: false };
  assert.equal(checkUnderstood(raw, [], true).topic, "sara"); assert.throws(() => checkUnderstood(raw, [])); assert.throws(() => checkUnderstood({ ...raw, topic: "x" }, [], true));
}
{ // The chat: no Claude for the plain question, nothing but the log is written, and the clients' names are not in it.
  const scene = (status: CommandDeps["status"], topic = "") => {
    const writes: { table: string; row: Json }[] = [], out: string[] = [], asked: Json[] = [];
    const from = (table: string) => {
      const q: Record<string, unknown> = new Proxy({}, { get: (_, key) => key === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve({ data: table === "wa_review_items" ? items.map((row, i) => ({ ...row, id: i, created_at: new Date().toISOString() })) : [], error: null }).then(ok)
        : key === "insert" ? (row: Json) => (writes.push({ table, row }), q) : ["update", "delete", "upsert"].includes(String(key)) ? () => { throw new Error(`${table}.${String(key)}`); } : () => q });
      return q;
    };
    globalThis.fetch = (async (_: unknown, init: { body: string }) => { asked.push(JSON.parse(init.body)); return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ kind: topic ? "status" : "chat", topic, sure: true, actions: [], reply: "معاك", confirms_plan: false }) }] })); }) as unknown as typeof fetch;
    const deps = { db: { from }, settings: async () => ({}), anthropicKey: async () => "k", sendToGroup: async (_: string, body: string) => { out.push(body); }, status } as unknown as CommandDeps;
    return { writes, out, asked, say: (body: string) => talk(deps, { logId: 1, groupId: "a@lid", sender: "Ahmed", body, mediaUrl: "", fileName: "" }) };
  };
  const fresh = () => Promise.resolve(crm({ sara: { ...(crm().sara as Json), seen_at: new Date().toISOString() } }));
  const on = scene(fresh); assert.equal(await on.say("إيه الوضع؟"), "handled");
  assert.equal(on.asked.length, 0); assert.match(on.out[0], /Client One/); assert.equal(on.writes.length, 1); assert.ok(!JSON.stringify(on.writes).includes("Client"));
  const off = scene(undefined); await off.say("إيه الوضع؟");
  assert.equal(off.out[0], "معاك", "off or a group = as it was"); assert.ok(!JSON.stringify(off.asked).includes("PRIVATE chat")); assert.ok(!JSON.stringify(off.asked).includes(`"topic":`));
  const act = scene(fresh, "act"); await act.say("وقفي مكالمات سارة لو سمحتي"); assert.match(act.out[0], /لسه مقدرش/); assert.equal(act.asked.length, 1);
  const money = scene(fresh, "money"); await money.say("فلوسي فين"); assert.match(money.out[0], /Sara Accounts/);
  const down = scene(() => Promise.reject(new Error("x"))); await down.say("سارة شغالة؟"); assert.match(down.out[0], /مش عارفة/);
}
console.log("owner status: ok");
