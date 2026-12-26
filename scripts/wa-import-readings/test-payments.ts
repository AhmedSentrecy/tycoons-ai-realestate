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
  project_payment_plans: [], project_payment_steps: [], wa_payment_reads: [],
};
const calls: [string, Row][] = [];
let refuse = "";
(globalThis as unknown as { __fakeDb: unknown }).__fakeDb = {
  nextId: 100, unique: { wa_payment_reads: "message_log_id" }, tables, defaults: { wa_payment_reads: { get created_at() { return new Date().toISOString(); }, filed: [], held: [] } },
  rpc: (name: string, args: Row) => { calls.push([name, args]); return refuse ? { data: null, error: { message: refuse } } : { data: { plans: [901] }, error: null }; },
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
    return Promise.resolve({ lines: [{ n: 1, ok: sure, why: sure ? "" : "only on the lake villas" }] });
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
assertEquals(await filePayments(deps), { read: 4, filed: 3 });
assertEquals(seen, [7, 3, 2, 1], "newest first; not the one with no project, nor the old one");
// Cash: the newest wins, the one it replaces is kept as expired, a line that says more is left alone.
assert(active().includes("Rosail (KSH): خصم الكاش 35%."));
assertEquals(tables.sales_facts.filter((row) => Number(row.id) <= 2).map((row) => row.status), ["expired", "active"]);
assertEquals((read(1)!.filed as Filed[])[0].line, "خصم الكاش 35% (كان 50%)");
// A plan is confirmed only when the units agree.
assertEquals(calls.map(([name, args]) => [name, args.p_project, args.p_plans, args.p_log]), [["payment_auto_apply", "p2", [{ years: 14, steps: [{ pct: 10, timing: "booking" }, { pct: 90, timing: "installments" }] }], 2]]);
assertEquals([read(3)!.state, read(3)!.held], ["held", ["plan: a unit has another plan (Sarai)"]]);
match(checked.find((text) => text.includes("14 years"))!, /1\. Ri8 \(the whole project\): 10% booking \+ 90% installments over 14 years/);
assertEquals(await filePayments(deps), { read: 0, filed: 0 }, "each message once");
// The second reading says no, or the table refuses: nothing is written and the reason is kept.
sure = false;
tables.wa_project_updates.push(update(20, 6, "p1", "Rosail")); answers[6] = [plan({ project: "Rosail", cash: true, discount_pct: 40, quote: "40% cash" })];
const before = active();
await filePayments(deps);
assertEquals([active(), read(6)!.state, (read(6)!.held as string[])[0].startsWith("second reading: only on the lake villas")], [before, "held", true]);
sure = true; refuse = "3 units have another plan";
tables.wa_message_log.push(message(8, "10% DP over 14 years")); tables.wa_project_updates.push(update(21, 8, "p2", "Ri8", "payment_plan")); answers[8] = answers[2];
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
await undoFiled(db, (read(2)!.filed as Filed[])[0]);
assertEquals(calls.at(-1), ["payment_auto_undo", { p_plans: [901] }]);
console.log("payment drawer end to end: ok");
