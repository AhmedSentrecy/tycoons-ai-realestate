// The payment drawer end to end (server/wa-direct/payments.ts) on the in-memory database: what is written, held, told and undone.
// TEST DATA ONLY: "Claude" and the database functions are answered here, nothing leaves the machine.
// Run: deno run --no-lock --no-config --allow-env --import-map=scripts/wa-import-readings/import_map_reader.json scripts/wa-import-readings/test-payments.ts
import { deepStrictEqual as assertEquals, match, ok as assert } from "node:assert/strict";
import { createClient } from "npm:@supabase/supabase-js@2";
import { fileMessage, filePayments, undoFiled, type Filed, type PaymentDeps } from "../../server/wa-direct/payments.ts";

type Row = Record<string, unknown>;
const day = "2026-12-20", at = `${day}T10:00:00+00:00`;
const message = (id: number, body: string, kind = "text"): Row => ({ id, created_at: at, group_name: "KSH / Tai Tycoons", kind, body, media_url: null, media_temp_url: null, file_name: null });
const update = (id: number, log: number, project: string | null, name: string, type = "offer"): Row => ({ id, message_log_id: log, project_id: project, project_name: name, update_type: type, status: "pending", created_at: at });
const unit = (id: string, project: string, down: string, years: string): Row => ({ id, project_id: project, phase: null, unit_type: "Apartment", availability_status: "available", down_payment_text: down, installments_text: years, payment_plans: null });
const fact = (id: number, project: string, statement: string, date: string): Row => ({ id, project_id: project, category: "offer", status: "active", statement_ar: statement, source_date: date, numbers: {} });
const settings: Record<string, string> = { wa_payment_auto: "off", wa_payment_since: "2026-12-18" };
const tables: Record<string, Row[]> = {
  projects: [{ id: "p1", name: "Rosail", developer: "KSH" }, { id: "p2", name: "Ri8", developer: "Erg" }, { id: "p3", name: "Sarai", developer: "Madinet Masr" }],
  wa_message_log: [message(1, "35% cash discount"), message(2, "10% DP over 14 years"), message(3, "10% DP over 9 years"), message(4, "50% cash"), message(5, "old", "text"), message(6, "35% cash"), message(7, "20% cash")],
  wa_project_updates: [update(1, 1, "p1", "Rosail"), update(2, 2, "p2", "Ri8", "payment_plan"), update(3, 3, "p3", "Sarai", "payment_plan"), update(4, 4, null, "Kay 90"),
    { ...update(5, 5, "p1", "Rosail"), created_at: "2026-12-01T10:00:00+00:00" }, update(8, 7, "p2", "Ri8"), { ...update(9, 7, "p2", "Ri8", "launch") }],
  units: [unit("u1", "p2", "10%", "14 years"), unit("u2", "p2", "", ""), unit("u3", "p3", "10%", "12 years")],
  sales_facts: [fact(1, "p1", "Rosail (KSH): خصم كاش 50%.", "2026-12-05"), fact(2, "p1", "Rosail (KSH): مقدم 10% على 8 سنين، وخصم الكاش 50%.", "2026-12-04")],
  project_payment_plans: [], project_payment_steps: [], payment_auto_confirm_log: [], wa_payment_reads: [],
};
const calls: [string, Row][] = [];
let refuse = "";
/** What the database functions write, so that the next decision sees it. */
function table(name: string, args: Row): Row {
  const gone = (args.p_replaces as number[] | undefined) ?? [], ids: number[] = [];
  for (const row of tables.project_payment_plans) {
    if (gone.includes(Number(row.id)) || (name === "payment_auto_undo" && (args.p_plans as number[]).includes(Number(row.id)))) row.status = "retired";
    if (name === "payment_auto_until" && row.id === args.p_plan) row.valid_until = args.p_until;
  }
  const list = name === "payment_auto_newest" ? (args.p_plans as Row[]) : name === "payment_auto_beside" ? [args.p_plan as Row] : [];
  for (const wrote of list) {
    const id = 901 + tables.project_payment_plans.length;
    ids.push(id);
    tables.project_payment_plans.push({ id, project_id: args.p_project, kind: args.p_kind === "offer" ? "offer" : "base", phase: args.p_phase, unit_types: args.p_types, method: "installments", status: "confirmed", years: wrote.years, discount_pct: wrote.discount ?? 0, valid_until: wrote.until ?? null, open_end: wrote.open ?? false, extras_ar: wrote.note ?? "", confirmed_at: at });
    tables.project_payment_steps.push(...(wrote.steps as Row[]).map((step, i) => ({ plan_id: id, position: i + 1, pct: step.pct, timing: step.timing, after_months: step.after_months ?? null })));
    tables.payment_auto_confirm_log.push({ plan_id: id, source_log: args.p_log, undone_at: null });
  }
  return name === "payment_auto_newest" ? { plans: ids, was: gone.length ? ["المقدم 10%، والباقي على 9 سنين", "10% على 12 years"] : ["10% على 12 years"], units: 1 } : { plan: ids[0] };
}
(globalThis as unknown as { __fakeDb: unknown }).__fakeDb = {
  nextId: 100, unique: { wa_payment_reads: "message_log_id" }, tables, defaults: { wa_payment_reads: { get created_at() { return new Date().toISOString(); }, filed: [], held: [] } },
  rpc: (name: string, args: Row) => { calls.push([name, args]); return refuse ? { data: null, error: { message: refuse } } : { data: table(name, args), error: null }; },
};
const plan = (more: Row): Row => ({ project: "", phase: "", unit_types: [], kind: "base", cash: false, exact: true, discount_pct: null, years: null, steps: [], installments: "unknown", valid_until: "", condition_ar: "", quote: "", ...more });
const dp = (pct: number) => [{ pct, when: "booking", after_months: null }, { pct: null, when: "installments", after_months: null }];
const answers: Record<number, Row[]> = {
  1: [plan({ project: "Rosail", cash: true, discount_pct: 35, quote: "35% cash discount" })], 2: [plan({ project: "Ri8", years: 14, steps: dp(10), quote: "10% DP over 14 years" })],
  3: [plan({ project: "Sarai", years: 9, steps: dp(10) })], 7: [plan({ project: "Ri8", cash: true, discount_pct: 20, quote: "20% cash" })],
};
const seen: number[] = [], checked: string[] = [];
let sure = true, down = false;
const db = createClient("http://fake.invalid", "fake");
const deps: PaymentDeps = {
  db, setting: (key) => Promise.resolve(settings[key] ?? ""), room: () => Promise.resolve(true), left: () => 1, now: new Date("2026-12-26T10:00:00Z"),
  ask: (row, extra, _ask, strong) => {
    if (down) return Promise.reject(new Error("claude_529:busy"));
    if (!strong) { seen.push(Number(row.id)); return Promise.resolve({ plans: answers[Number(row.id)] ?? [] }); }
    checked.push(extra);
    return Promise.resolve({ lines: extra.split("\n").filter((line) => /^\d+\. /.test(line)).map((_, i) => ({ n: i + 1, ok: sure, why: sure ? "" : "only on the lake villas" })) });
  },
};
const read = (id: number) => tables.wa_payment_reads.find((row) => row.message_log_id === id);
const active = () => tables.sales_facts.filter((row) => row.status === "active").map((row) => row.statement_ar);

assertEquals([await filePayments(deps), seen], [{ read: 0, filed: 0 }, []], "off until the setting says on");
// Reading only: it says what it would write, and nothing is written.
const dry = await fileMessage(deps, 1, true);
assertEquals([dry.filed.map((item) => item.line), active().length, tables.wa_payment_reads.length], [["Rosail (KSH): خصم الكاش 35%."], 2, 0]);
seen.length = 0; checked.length = 0;
settings.wa_payment_auto = "on";
down = true;
await filePayments(deps);
assertEquals(tables.wa_payment_reads, [], "Claude down: the message waits for the next run");
down = false;
assertEquals(await filePayments(deps), { read: 4, filed: 4 });
assertEquals(seen, [7, 3, 2, 1], "newest first; not the one with no project, nor the old one");
// Cash: the newest wins, the one it replaces is kept as expired, a line that says more is left alone.
assert(active().includes("Rosail (KSH): خصم الكاش 35%."));
assertEquals(tables.sales_facts.filter((row) => Number(row.id) <= 2).map((row) => row.status), ["expired", "active"]);
assertEquals((read(1)!.filed as Filed[])[0].line, "خصم الكاش 35% (كان 50%)");
// The newest message is right: written at once, also when the units say something else.
const ten = (years: number) => [{ years, steps: [{ pct: 10, timing: "booking" }, { pct: 90, timing: "installments" }] }];
assertEquals(calls.map(([name, args]) => [name, args.p_project, args.p_plans, args.p_replaces, args.p_log, args.p_at]), [["payment_auto_newest", "p3", ten(9), [], 3, at], ["payment_auto_newest", "p2", ten(14), [], 2, at]]);
assertEquals([read(3)!.state, (read(3)!.filed as Filed[])[0].line], ["filed", "10% على 9 سنين (كان مكتوب 10% على 12 سنة)"]);
match(checked.find((text) => text.includes("14 years"))!, /1\. Ri8 \(the whole project\): 10% booking \+ 90% installments over 14 years/);
assertEquals(await filePayments(deps), { read: 0, filed: 0 }, "each message once");
// The second reading says no, or the table refuses: nothing is written and the reason is kept.
sure = false;
tables.wa_project_updates.push(update(20, 6, "p1", "Rosail")); answers[6] = [plan({ project: "Rosail", cash: true, discount_pct: 40, quote: "40% cash" })];
const before = active();
await filePayments(deps);
assertEquals([active(), read(6)!.state, (read(6)!.held as string[])[0].startsWith("second reading: only on the lake villas")], [before, "held", true]);
sure = true; refuse = "3 units have another plan";
tables.wa_message_log.push(message(8, "10% DP over 14 years")); tables.wa_project_updates.push(update(21, 8, "p2", "Ri8", "payment_plan")); answers[8] = [plan({ project: "Ri8", years: 11, steps: dp(10) })];
await filePayments(deps);
assertEquals([read(8)!.state, read(8)!.filed], ["held", []]);
// The same number again only moves its date.
refuse = "";
tables.wa_message_log.push({ ...message(9, "35% cash"), created_at: "2026-12-24T10:00:00+00:00" }); tables.wa_project_updates.push(update(22, 9, "p1", "Rosail")); answers[9] = answers[1];
await filePayments(deps);
assertEquals([read(9)!.state, active().length, tables.sales_facts.find((row) => String(row.statement_ar).includes("35%"))!.source_date], ["nothing", before.length, "2026-12-24"]);
// "رجعها".
assertEquals(await undoFiled(db, (read(1)!.filed as Filed[])[0]), "شلت خصم الكاش بتاع Rosail ورجعت اللي كان قبله.");
assertEquals([active().includes("Rosail (KSH): خصم كاش 50%."), active().includes("Rosail (KSH): خصم الكاش 35%.")], [true, false]);
match(await undoFiled(db, (read(1)!.filed as Filed[])[0]), /فملمستهوش/);
// A newer message with everything in it: its plan takes the place of the old one, and the rest stands beside it, in one line.
calls.length = 0;
tables.wa_message_log.push({ ...message(12, "all"), created_at: "2026-12-25T10:00:00+00:00" }); tables.wa_project_updates.push(update(25, 12, "p3", "Sarai"));
answers[12] = [plan({ project: "Sarai", years: 10, steps: dp(5), quote: "5% up to 10 years" }), plan({ project: "Sarai", kind: "option", years: 7, steps: dp(10), discount_pct: 15, quote: "7 years 15% discount" }), plan({ project: "Sarai", kind: "offer", years: 8, steps: dp(1), quote: "limited 1% 8 years" }), plan({ project: "Sarai", kind: "offer", extra_years: 1, valid_until: "2026-12-31", quote: "Extra 1 Year" }), plan({ project: "Sarai", years: 6, steps: dp(20), condition_ar: "على وحدات الاستلام الفوري" })];
await filePayments(deps);
const nine = Number((read(3)!.filed as Filed[])[0].plans![0]);
assertEquals(calls.map(([name, args]) => [name, args.p_kind ?? "", args.p_replaces]), [["payment_auto_newest", "", [nine]], ["payment_auto_beside", "option", []], ["payment_auto_beside", "offer", []], ["payment_auto_beside", "offer", []], ["payment_auto_beside", "condition", []]]);
assertEquals(calls.slice(2).map(([, args]) => { const { years, until, open, note, more } = args.p_plan as Row; return [years, until, open, note, more]; }), [[8, "2027-01-08", true, "", 0], [11, "2026-12-31", false, "", 1], [6, null, false, "ده على وحدات الاستلام الفوري", 0]]);
const whole = (read(12)!.filed as Filed[]);
assertEquals([whole.length, whole[0].plans!.length, whole[0].line], [1, 5, "5% على 10 سنين (كان مكتوب 10% على 9 سنين، 10% على 12 سنة)، و10% على 7 سنين بخصم 15%، وعرض لفترة محدودة: 1% على 8 سنين، وعرض لحد 31 ديسمبر: سنة زيادة في التقسيط، و1 غيرهم"]);
// The same things again: nothing is written, only the open offer gets its 14 days from now, and nothing is paid for a second reading.
calls.length = 0; checked.length = 0;
tables.wa_message_log.push({ ...message(13, "again"), created_at: "2026-12-26T08:00:00+00:00" }); tables.wa_project_updates.push(update(26, 13, "p3", "Sarai"));
answers[13] = [answers[12][0], answers[12][1]];
await filePayments(deps);
assertEquals([calls.length, checked.length, read(13)!.state], [0, 0, "held"]);
// An older message read late changes nothing.
tables.wa_message_log.push(message(4.5, "late")); tables.wa_project_updates.push(update(27, 4.5, "p3", "Sarai")); answers[4.5] = [plan({ project: "Sarai", years: 3, steps: dp(50) })];
await filePayments(deps);
assertEquals([calls.length, (read(4.5)!.held as string[])[0]], [0, "plan: a newer message is written (Sarai)"]);

// A phase that is a project of its own is written on its own page.
tables.projects.push({ id: "p-d2n", name: "D2N", developer: "Madinet Masr", merged_into: null }); tables.projects.find((row) => row.id === "p3")!.merged_into = null;
tables.wa_message_log.push({ ...message(14, "d2n"), created_at: "2026-12-26T09:00:00+00:00" }); tables.wa_project_updates.push(update(28, 14, "p3", "Sarai")); answers[14] = [plan({ project: "Sarai", phase: "D2N", years: 15, steps: dp(10) })];
await filePayments(deps);
assertEquals([calls.at(-1)![1].p_project, calls.at(-1)![1].p_phase, (read(14)!.filed as Filed[])[0].name], ["p-d2n", "", "D2N"]);
calls.length = 0;

await undoFiled(db, whole[0]);
assertEquals(calls.at(-1), ["payment_auto_undo", { p_plans: whole[0].plans }]);
await undoFiled(db, { kind: "plan", project: "p3", name: "Sarai", line: "x", plans: [], days: [{ plan: 7, before: "2026-12-31" }] });
assertEquals(calls.at(-1), ["payment_auto_until", { p_plan: 7, p_until: "2026-12-31", p_log: null }]);
console.log("payment drawer end to end: ok");
