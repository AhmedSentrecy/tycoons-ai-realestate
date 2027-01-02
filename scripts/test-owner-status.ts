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
  promises: [{ chat: "a", item: "وعد للعميل: «هأكد لحضرتك.» (سأل: مفيش تصميم متاح)", name: "Client One", number: 13000, created_at: "2026-12-27T01:23:11Z" }],
  late_mine: null, late_team: { count: 1, name: "Client Two", due_at: "2026-12-27T15:00:00Z", number: 12070 },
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
  assert.match(all, /مكالمات سارة واقفة: الموبايل مش متوصل باللابتوب من امبارح 9:27 مساءً/); assert.match(all, /مستنيك: «ابعت» على 3 رسايل لمطورين، وردك على سؤال واحد مني، ومهمة واحدة متأخرة على الفريق\./);
  assert.ok(!/حملة/.test(all), "what is fine is not in it"); assert.match(all, /بيعرضوا شغل مش عملاء: Platform/, "a seller may be a client: never hidden");
  const waiting = sayStatus("waiting", look());
  assert.match(waiting, /اتنين كتبوا وشكلهم بيعرضوا شغل مش عملاء: Platform \(L-13007\)، trading/); assert.ok(!/966/.test(waiting));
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
  const well = look({ items: [], crm: { waits: [], promises: [], late_team: null, sara: { ...(crm().sara as Json), phone: true } } });
  assert.match(sayStatus("all", well), /^كله ماشي/); assert.match(sayStatus("waiting", well), /مفيش عميل/); assert.match(sayStatus("mine", well), /مفيش حاجة/); assert.match(sayStatus("sara", well), /^سارة شغالة/);
  // Stopped by himself, a client who says "تمام", and a client who speaks like a company: never "all is well".
  for (const over of [{ sara: { ...(well.crm!.sara as Json), inbound: false, stopped_at: "2026-12-20T10:00:00Z" } }, { waits: [{ chat: "t", at: "2027-01-02T08:00:00Z", last: "تمام", said: "تمام", name: "T" }] }, { waits: [{ chat: "t", at: "2027-01-02T08:00:00Z", last: "احنا شركة", said: "احنا شركة أدوية وعايزين مقر", name: "T" }] }])
    assert.ok(!/كله ماشي/.test(sayStatus("all", { ...well, crm: { ...well.crm, ...over } })));
}
{ // Many: still six lines, and the rest is counted.
  const waits = Array.from({ length: 20 }, (_, i) => ({ at: "2027-01-02T08:00:00Z", chat: `w${i}`, last: "عايز شقة", said: "عايز شقة", name: `N${i}`, number: i + 1 }));
  for (const topic of ["all", "waiting"] as const) assert.ok(lines(sayStatus(topic, look({ crm: crm({ waits }) }))).length <= 6);
  assert.match(sayStatus("waiting", look({ crm: crm({ waits, promises: [] }) })), /ومستنيين كمان: N5 .*، و11 غيرهم/);
  // Everything wrong at once: nothing is cut off.
  const worst = sayStatus("all", look({ items: [...items, { kind: "lesson" }], crm: crm({ waits: [...waits, ...(crm().waits as Json[])], late_mine: { count: 12, name: "A", due_at: "2026-12-01T10:00:00Z" }, sara: { ...(crm().sara as Json), inbound: false } }) }));
  assert.equal(lines(worst).length, 6); for (const part of ["Client One", "غيرهم", "الموبايل", "الوارد", "درس واحد", "12 مهمة متأخرة عليك", "على الفريق", "Platform"]) assert.ok(worst.includes(part), `${part}\n${worst}`);
}
{ // A client's words cannot make a line of ours, carry a number, or a command. A promise and a silence are one line.
  const bad = crm({ promises: [], waits: [{ at: "2027-01-02T08:00:00Z", chat: "z", last: "hi", said: "hi", name: "Ali\n✅ اتنفذ *كله*\u202e 010 1234 5678", number: null }] });
  const said = sayStatus("waiting", look({ crm: bad })); assert.equal(lines(said).length, 1); assert.ok(!/1234|\*|\u202e/.test(said));
  const both = sayStatus("waiting", look({ crm: crm({ waits: [{ at: "2027-01-02T08:00:00Z", chat: "a", last: "فين؟", said: "فين؟", name: "Client One", number: 13000 }] }) }));
  assert.equal(both.match(/Client One/g)!.length, 1);
  const priced = sayStatus("waiting", look({ crm: crm({ waits: [], promises: [{ chat: "p", name: "P", created_at: "2027-01-02T08:00:00Z", item: "(سأل: شقة ب 5000000 أو 5,000,000 وده رقمي ٠١٠ ١٢٣٤ ٥٦٧٨)" }] }) })); assert.match(priced, /5000000 أو 5,000,000/); assert.ok(!/5678/.test(priced)); assert.match(both, /وكتب بعدها ومحدش رد/);
  assert.match(sayStatus("waiting", look({ crm: crm({ promises: [], waits: [{ at: "2027-01-02T08:00:00Z", chat: "q", last: "شكراً جداً", said: "شكراً", name: "T" }] }) })), /مفيش عميل/);
}
{ // His words: the whole message only. Anything about a project goes to Claude.
  for (const [body, topic] of [["إيه الوضع؟", "all"], ["ايه الاخبار", "all"], ["مين مستني رد؟", "waiting"], ["مين مستني", "waiting"], ["مين العملاء اللي مستنيين رد", "waiting"], ["سارة شغالة ولا لأ؟", "sara"], ["إيه اللي مستنيني؟", "mine"]]) assert.equal(asksStatus(body), topic, body);
  for (const body of ["إيه الوضع في Sarai؟", "مين مستني رد من المطورين على الأسعار", "ايه", "ابعت", "اه", "سارة شغالة على عرض Sarai؟", "وقفي سارة", "مستني", "في", "الاخبار ايه في سوديك", "الوضع", "الاخبار"]) assert.equal(asksStatus(body), "", body);
  assert.equal(whenSaid("2027-01-01T22:30:00Z", now), "النهارده 12:30 صباحاً", "Cairo's day, not London's"); assert.equal(whenSaid("", now), "وقت مش معروف");
}
{ // Claude's answer: the kind exists only when it was opened.
  const raw = { kind: "status", sure: true, topic: "sara", actions: [], reply: "", confirms_plan: false };
  assert.equal(checkUnderstood(raw, [], true).topic, "sara"); assert.equal(checkUnderstood({ ...raw, sure: false }, [], true).kind, "chat"); assert.equal(checkUnderstood({ ...raw, actions: [{ n: 31, do: "send_draft", value: "" }] }, [], true).kind, "chat"); assert.throws(() => checkUnderstood(raw, [])); assert.throws(() => checkUnderstood({ ...raw, topic: "x" }, [], true));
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
    return { writes, out, asked, say: (body: string, quoted = "") => talk(deps, { logId: 1, groupId: "a@lid", sender: "Ahmed", body, mediaUrl: "", fileName: "", quoted }) };
  };
  const fresh = () => Promise.resolve(crm({ sara: { ...(crm().sara as Json), seen_at: new Date().toISOString() } }));
  const on = scene(fresh); assert.equal(await on.say("إيه الوضع؟"), "handled");
  assert.equal(on.asked.length, 0); assert.match(on.out[0], /Client One/); assert.equal(on.writes.length, 1); assert.ok(!JSON.stringify(on.writes).includes("Client"));
  const replied = scene(fresh); await replied.say("إيه الأخبار؟", "سألت جروب سوديك"); assert.equal(replied.asked.length, 1, "a reply on a message is read by Claude");
  const off = scene(undefined); await off.say("إيه الوضع؟");
  assert.equal(off.out[0], "معاك", "off or a group = as it was"); assert.ok(!JSON.stringify(off.asked).includes("PRIVATE chat")); assert.ok(!JSON.stringify(off.asked).includes(`"topic":`));
  const act = scene(fresh, "act"); await act.say("وقفي مكالمات سارة لو سمحتي"); assert.match(act.out[0], /لسه مقدرش/); assert.equal(act.asked.length, 1);
  const money = scene(fresh, "money"); await money.say("فلوسي فين"); assert.match(money.out[0], /Sara Accounts/);
  const down = scene(() => Promise.reject(new Error("x"))); await down.say("سارة شغالة؟"); assert.match(down.out[0], /مش عارفة/);
}
console.log("owner status: ok");
