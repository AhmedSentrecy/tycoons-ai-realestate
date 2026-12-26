// The one rule of the payment drawer (server/wa-direct/extras.ts): the newest message is right. No database, no Claude.
import assert from "node:assert/strict";
import { decide, decidePlans, entriesOf, entryLine, onSite, sameAs, sayEntry, sayNote, type Entry, type Known } from "../server/wa-direct/extras.ts";
import { toPlans } from "../server/wa-direct/payments.ts";

const raw = (more: object) => ({ project: "KIN", phase: "", unit_types: [], kind: "base", cash: false, exact: true, discount_pct: null, years: 7, extra_years: null, steps: [{ pct: 10, when: "booking", after_months: null }, { pct: null, when: "installments", after_months: null }], installments: "unknown", valid_until: "", condition_ar: "", quote: "10% DP 7 Years 15% Discount", ...more });
const places = [{ id: "p1", name: "KIN", names: ["KIN Compound"] }], today = "2026-12-26", day = "2026-12-20", site = { phases: ["Seaville Phase", "Phase 1"], types: ["Apartment", "Twin House"] };
const read = (...list: object[]) => entriesOf(toPlans({ plans: list.map(raw) }), places, day, today, () => site);
const one = (more: object): Entry => { const { entries, held } = read(more); assert.equal(entries.length, 1, held.join()); return entries[0]; };

// ---------- what it is ----------
const plan = one({}), option = one({ kind: "option", discount_pct: 15 }), offer = one({ kind: "offer", valid_until: "2026-12-31" }), open = one({ kind: "offer" }), ready = one({ condition_ar: "على وحدات الاستلام الفوري" });
assert.deepEqual([plan, option, offer, open, ready].map((entry) => entry.kind), ["plan", "option", "offer", "offer", "condition"]);
assert.deepEqual([open.open, open.until, offer.open, offer.until], [true, "2027-01-03", false, "2026-12-31"], "14 days from the message, and said as limited in time");
assert.deepEqual([one({ condition_ar: "عرض لفترة محدودة جدا" }).kind, one({ condition_ar: "عرض لفترة محدودة جدا" }).note, one({ discount_pct: 15 }).kind, one({ valid_until: "2026-12-31" }).kind], ["offer", "", "option", "offer"]);
const more = one({ kind: "offer", years: null, extra_years: 1, steps: [], valid_until: "2026-12-31", quote: "Extra 1 Year", phase: "Rai" });
assert.deepEqual([more.more, more.years], [1, 0]);
assert.deepEqual([one({ phase: "Seaville", unit_types: ["twin house"] }).phase, one({ unit_types: ["twin house"] }).types, one({ phase: "Building 01" }).phase], ["Seaville Phase", ["Twin House"], "Building 01"], "the site's own spelling when it has one");
assert.equal(onSite("Phase 2", site.phases), "Phase 2");
const moved = entriesOf(toPlans({ plans: [raw({ phase: "D2N" }), raw({ phase: "Phase 1" })] }), places, day, today, () => site, (_, phase) => (["D2N", "Phase 1"].includes(phase) ? "p-own" : "")).entries;
assert.deepEqual(moved.map((entry) => [entry.project, entry.phase]), [["p-own", ""], ["p1", "Phase 1"]], "a phase with its own page is written there only");
assert.equal(entriesOf(toPlans({ plans: [raw({ project: "The Butterfly" })] }), places, day, today, () => site, (project, name) => (!project && name === "The Butterfly" ? "p-fly" : "")).entries[0].project, "p-fly", "another project of the same developer, by its full name");
assert.deepEqual(one({ steps: [{ pct: 5, when: "booking", after_months: null }, { pct: 5, when: "yearly", after_months: 12 }] }).steps[1], { pct: 5, timing: "after_months", after_months: 12 });
// ---------- the only three things that hold a message ----------
for (const [why, bad] of Object.entries({
  "the project": { project: "Kay 90" }, "no years": { years: null }, "no down payment": { steps: [{ pct: null, when: "installments", after_months: null }] }, "discount up to": { discount_pct: 15, exact: false },
  "a number nobody wrote": { discount_pct: 20 }, "more than 100%": { steps: [{ pct: 10, when: "booking", after_months: null }, { pct: 95, when: "installments", after_months: null }] }, ended: { valid_until: "2026-12-25" }, "one listed unit": { condition_ar: "على المحل مساحة ٣١ متر في الدور الأرضي" },
})) { const found = read(bad); assert.deepEqual([found.entries.length, found.held.length], [0, 1], why); }
assert.equal(read({ kind: "option", discount_pct: 15 }, { kind: "option", discount_pct: 7, quote: "7% discount" }).entries.length, 0, "the same payments with two discounts");
assert.equal(one({ exact: false }).years, 7, "«لحد 7 سنين» is 7 years");
assert.equal(one({ installments: "backloaded" }).kind, "plan");
assert.equal(entriesOf(toPlans({ plans: [raw({ kind: "offer" })] }), places, "2026-12-01", today).entries.length, 0, "an open offer of three weeks ago has left");

// ---------- the project's own plan ----------
const known = (over: Partial<Known> = {}): Known => ({ id: 1, kind: "base", phase: "", types: [], years: 12, discount: 0, until: "", open: false, note: "", steps: [{ pct: 5, timing: "booking" }, { pct: 95, timing: "installments" }], stages: false, log: 50, at: "2026-12-01", ...over });
const at = { id: 100, at: "2026-12-26T01:00:00+00:00" }, old = { id: 40, at: "2026-11-26T01:00:00+00:00" };
assert.deepEqual(decidePlans([plan], [], at), { add: [plan], replaces: [], why: "" });
assert.deepEqual(decidePlans([plan], [known()], at), { add: [plan], replaces: [1], why: "" }, "the newest is right");
assert.equal(decidePlans([plan], [known()], old).add.length, 0, "an older message changes nothing");
assert.equal(decidePlans([plan], [known({ years: 7, steps: plan.steps })], at).why, "already written");
assert.deepEqual(decidePlans([plan], [known({ types: ["Office"] }), known({ id: 2, phase: "Rai" }), known({ id: 3, discount: 10 }), known({ id: 4, note: "ده على الاستلام الفوري" })], at).replaces, [], "other places, choices and conditions stay");
const twelve = one({ years: 12, steps: [{ pct: 5, when: "booking", after_months: null }] });
assert.deepEqual(decidePlans([plan, twelve], [known(), known({ id: 2, years: 9 })], at), { add: [plan], replaces: [2], why: "" }, "what it repeats stays, what it does not say goes");
assert.deepEqual(decidePlans([plan], [known({ log: 0, at: "2026-12-17T00:00:00+00:00" })], at).replaces, [1], "also over what was entered by hand before it");
// "10% على 15 سنة" for 5% + 5% after 3 months, and a staged plan in two words: the fuller one stays.
const full = { years: 15, steps: [{ pct: 5, timing: "booking" }, { pct: 5, timing: "after_months", after_months: 3 }, { pct: 90, timing: "installments" }] }, brief = { years: 15, steps: [{ pct: 10, timing: "booking" }, { pct: 90, timing: "installments" }] };
assert.deepEqual([sameAs(brief, full), sameAs(full, brief), sameAs({ ...brief, years: 14 }, full)], [true, false, false]);

// ---------- what stands beside it ----------
const go = (entry: Entry, list: Known[], message = at) => decide(entry, list, message, today);
for (const entry of [option, offer, open, ready]) assert.deepEqual(go(entry, []), { do: "add", years: 7, replaces: [] }, "nothing waits for the project's plan");
const running = known({ id: 7, kind: "offer", years: 7, steps: offer.steps, until: "2026-12-31" });
assert.equal(go(offer, [running]).do, "no");
assert.deepEqual(go(one({ kind: "offer", valid_until: "2027-01-31" }), [running]), { do: "until", plan: 7, before: "2026-12-31" });
assert.equal(go(one({ kind: "offer", valid_until: "2027-01-31" }), [running], old).do, "no");
assert.deepEqual(go(offer, [{ ...running, until: "2026-12-20" }]), { do: "add", years: 7, replaces: [] }, "the old one has ended");
assert.equal(go(open, [running]).do, "no", "a last day is not lost to a message without one");
assert.deepEqual(go(offer, [{ ...running, open: true }]), { do: "add", years: 7, replaces: [7] }, "now it has a last day");
assert.deepEqual(go(open, [{ ...running, open: true, until: "2026-12-28" }]), { do: "until", plan: 7, before: "2026-12-28" }, "said again: 14 days from now");
assert.deepEqual(go(option, [known(), known({ id: 8, years: 7, discount: 10, steps: option.steps })]), { do: "add", years: 7, replaces: [8] });
assert.equal(go(option, [known({ id: 8, years: 7, discount: 15, steps: option.steps })]).do, "no");
assert.deepEqual(go(ready, [known({ id: 9, note: sayNote(ready.note) })]), { do: "add", years: 7, replaces: [9] });
// Added years.
const rai = known({ phase: "Rai", years: 8 });
assert.deepEqual(go(more, [rai]), { do: "add", years: 9, replaces: [] });
for (const list of [[], [rai, { ...rai, id: 2, years: 10 }], [{ ...rai, stages: true }]]) assert.equal(go(more, list).do, "no");
assert.deepEqual(go(more, [{ ...rai, stages: true }, known({ id: 9, kind: "offer", phase: "Rai", years: 9, until: "2026-12-28" })]), { do: "until", plan: 9, before: "2026-12-28" }, "an offer in stages is made longer too");

// ---------- words ----------
assert.equal(entryLine("KIN", option), "KIN (the whole project): CHOICE: 10% booking + 90% installments over 7 years with a 15% discount");
assert.equal(entryLine("KIN", ready), "KIN (the whole project): 10% booking + 90% installments over 7 years [condition: على وحدات الاستلام الفوري]");
assert.deepEqual([plan, option, offer, open, more, ready].map(sayEntry), ["10% على 7 سنين", "10% على 7 سنين بخصم 15%", "عرض لحد 31 ديسمبر: 10% على 7 سنين", "عرض لفترة محدودة: 10% على 7 سنين", "عرض لحد 31 ديسمبر: سنة زيادة في التقسيط (Rai)", "10% على 7 سنين على وحدات الاستلام الفوري"]);
assert.deepEqual([sayNote("على الدور الأرضي"), sayNote("عقد إيجار إلزامي"), sayNote("ومعاها فرش مجاني"), sayNote("")], ["ده على الدور الأرضي", "الشرط: عقد إيجار إلزامي", "معاها فرش مجاني", ""]);
console.log("the newest message is right: ok");
