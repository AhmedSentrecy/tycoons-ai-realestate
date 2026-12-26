// Offers and choices beside a project's plan (server/wa-direct/extras.ts), without a database or Claude.
import assert from "node:assert/strict";
import { decide, extraKey, extraLine, extrasOf, sayExtra, type Extra, type Known } from "../server/wa-direct/extras.ts";
import { checkEnd } from "../server/wa-direct/offer-end.ts";
import { scopesOf, toPlans } from "../server/wa-direct/payments.ts";

const raw = (more: object) => ({ project: "KIN", phase: "", unit_types: [], kind: "offer", cash: false, exact: true, discount_pct: null, years: 7, extra_years: null, steps: [{ pct: 10, when: "booking", after_months: null }, { pct: null, when: "installments", after_months: null }], installments: "unknown", valid_until: "", condition_ar: "", quote: "10% DP 7 Years 15% Discount", ...more });
const places = [{ id: "p1", name: "KIN", names: ["KIN Compound"] }], today = "2026-12-26";
const read = (...list: object[]) => extrasOf(toPlans({ plans: list.map(raw) }), places, today);
const one = (more: object): Extra => { const { extras, held } = read(more); assert.equal(extras.length, 1, held.join()); return extras[0]; };

// ---------- what is one ----------
const option = one({ kind: "option", discount_pct: 15 }), offer = one({ valid_until: "2026-12-31" });
assert.deepEqual([option.kind, offer.kind, one({ kind: "base", discount_pct: 15 }).kind, one({ kind: "option", discount_pct: 15, valid_until: "2026-12-31" }).kind], ["option", "offer", "option", "offer"]);
assert.equal(one({ kind: "option", discount_pct: 15, condition_ar: "لفترة محدودة" }).kind, "offer", "limited in time is an offer, and no condition");
assert.equal(one({ condition_ar: "عرض لفترة محدودة جدا" }).until, "");
const more = one({ years: null, extra_years: 1, steps: [], valid_until: "2026-12-31", quote: "Extra 1 Year", phase: "Rai" });
assert.deepEqual([more.more, more.years, more.kind], [1, 0, "offer"]);
for (const [why, bad] of Object.entries({
  "up to": { exact: false }, "a condition": { condition_ar: "على وحدات الدور الأرضي" }, ended: { valid_until: "2026-12-25" }, "a number nobody wrote": { discount_pct: 20 }, "no years": { years: null },
  "another project": { project: "Kay 90" }, "no down payment": { steps: [{ pct: null, when: "installments", after_months: null }] }, stages: { installments: "backloaded" },
})) { const found = read({ valid_until: "2026-12-31", ...bad }); assert.deepEqual([found.extras.length, found.held.length], [0, 1], why); }
const clash = read({ kind: "option", discount_pct: 15 }, { kind: "option", discount_pct: 7, quote: "7% discount" });
assert.equal(clash.extras.length, 0, "the same payments with two discounts");
assert.equal(read({ kind: "option", discount_pct: 15 }, { kind: "option", discount_pct: 15 }).extras.length, 1);
// An offer never becomes the project's plan, and a whole offer says nothing against the plan written beside it.
const both = toPlans({ plans: [raw({ kind: "base", years: 12, quote: "standard" }), raw({ valid_until: "2026-12-31" })] });
assert.deepEqual(scopesOf(both, places).scopes.map((scope) => scope.plans.map((plan) => plan.years)), [[12]]);

// ---------- what happens to it ----------
const known = (over: Partial<Known> = {}): Known => ({ id: 1, kind: "base", phase: "", types: [], years: 12, discount: 0, until: "", steps: [{ pct: 5, timing: "booking" }, { pct: 95, timing: "installments" }], stages: false, auto: true, log: 50, at: "2026-12-01", ...over });
const at = { id: 100, at: "2026-12-26T01:00:00Z" }, go = (extra: Extra, list: Known[], message = at) => decide(extra, list, message, today);
assert.deepEqual(go(option, []), { do: "wait", need: "base" });
assert.deepEqual(go(offer, []), { do: "wait", need: "base" }, "never shown alone");
assert.deepEqual(go(option, [known()]), { do: "add", years: 7 });
assert.deepEqual(go(offer, [known()]), { do: "add", years: 7 });
assert.deepEqual(go(one({}), [known()]), { do: "wait", need: "end" }, "an offer without a last day is asked about");
assert.deepEqual(go(one({}), []), { do: "wait", need: "base" }, "nobody is asked about an offer that could not be shown");
assert.deepEqual(go(option, [known({ types: ["Office"] })]), { do: "wait", need: "base" }, "a choice for all beside a plan for the offices only");
assert.deepEqual(go(one({ valid_until: "2026-12-31", unit_types: ["Office"] }), [known()]), { do: "add", years: 7 }, "an offer on some units of the plan");
assert.deepEqual(go(one({ valid_until: "2026-12-31", phase: "Rai" }), [known({ phase: "Elan" })]), { do: "wait", need: "base" });
// The project's own payments: no offer at all, or a discount that needs its last day.
const own = known({ years: 7, steps: option.steps });
assert.equal(go(offer, [own]).do, "no");
assert.deepEqual(go(option, [own]), { do: "wait", need: "end" });
// Added years.
const rai = known({ phase: "Rai", years: 8 });
assert.deepEqual(go(more, [rai]), { do: "add", years: 9 });
assert.equal(go(more, [rai, { ...rai, id: 2, years: 10 }]).do, "no", "added to which one?");
assert.equal(go(more, [{ ...rai, stages: true }]).do, "no");
// Written before: once, made longer by a newer message, replaced when the discount changed.
const running = known({ id: 7, kind: "offer", years: 7, steps: offer.steps, until: "2026-12-31" });
assert.equal(go(offer, [known(), running]).do, "no");
assert.deepEqual(go(one({ valid_until: "2027-01-31" }), [known(), running]), { do: "until", plan: 7, before: "2026-12-31" });
assert.equal(go(one({ valid_until: "2027-01-31" }), [known(), running], { id: 40, at: "2026-12-01" }).do, "no", "an older message changes nothing");
assert.deepEqual(go(offer, [known(), { ...running, until: "2026-12-20" }]), { do: "add", years: 7 }, "the old one has ended");
assert.deepEqual(go(more, [{ ...rai, stages: true }, known({ id: 9, kind: "offer", phase: "Rai", years: 9, until: "2026-12-28" })]), { do: "until", plan: 9, before: "2026-12-28" }, "an offer in stages is made longer too");
const his = { ...running, auto: false, log: 0, at: "2026-12-17T10:00:00Z", until: "2027-02-01" };
assert.equal(go(offer, [known(), his]).do, "no", "his own day is never made shorter");
assert.equal(go(one({ valid_until: "2027-03-01" }), [known(), his]).do, "until");
const before = known({ id: 8, years: 7, discount: 10, steps: option.steps });
assert.deepEqual(go(option, [known(), before]), { do: "add", years: 7, replaces: 8 });
assert.equal(go(option, [known(), { ...before, auto: false }]).do, "no");
assert.equal(go(option, [known(), { ...before, discount: 15 }]).do, "no");

// ---------- words ----------
assert.equal(extraLine("KIN", option), "KIN (the whole project): STANDING CHOICE: 10% booking + 90% installments over 7 years with a 15% discount");
assert.equal(extraLine("Sarai", more), "Sarai (only Rai): LIMITED OFFER, last day 2026-12-31: 1 more year of installments on top of the project's own plan");
assert.deepEqual([sayExtra(option), sayExtra(more), sayExtra(offer)], ["10% على 7 سنين بخصم 15%", "سنة زيادة في التقسيط (Rai)", "10% على 7 سنين"]);
assert.equal(extraKey(offer), extraKey(one({ project: "KIN Compound" })), "one question for the same offer in two messages");
for (const [answer, outcome] of [[{ outcome: "date", day: "2026-12-31" }, "date"], [{ outcome: "date", day: "2026-12-25" }, "unclear"], [{ outcome: "date", day: "2026-02-30" }, "unclear"], [{ outcome: "date", day: "2029-01-01" }, "unclear"], [{ outcome: "open", day: "" }, "open"], [{ outcome: "later" }, "later"], [{}, "unclear"]] as const) assert.equal(checkEnd(answer, today).outcome, outcome);
assert.ok(checkEnd({}, today).question);
console.log("offers beside the plan: ok");
