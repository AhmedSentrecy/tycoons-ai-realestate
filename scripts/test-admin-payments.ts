// The payment drawer's rules (server/wa-direct/payments.ts), without a database or Claude.
import assert from "node:assert/strict";
import { publicText } from "../server/wa-inbox/morning.ts";
import { against, cashChange, cashLine, cashOf, placeOf, sayPlan, scopesOf, stepsOf, toPlans, unitsAgree, type Plan, type Unit } from "../server/wa-direct/payments.ts";

const raw = (more: object) => ({ project: "Rosail", phase: "", unit_types: [], kind: "base", cash: false, exact: true, discount_pct: null, years: null, steps: [], installments: "unknown", valid_until: "", condition_ar: "", quote: "", ...more });
const plans = (...list: object[]) => toPlans({ plans: list.map(raw) });
const places = [{ id: "p1", name: "Rosail", names: ["Rosail by KSH"] }];

// ---------- which project ----------
assert.equal(placeOf("rosail", places), "p1");
assert.equal(placeOf("", places), "p1", "the only project of the message");
assert.equal(placeOf("Other Town", places), "", "a name we do not have is never put on the neighbour");
const two = [...places, { id: "p2", name: "Rosail West", names: [] }];
assert.equal(placeOf("Rosail", two), "p1"); assert.equal(placeOf("", two), "");
assert.equal(placeOf("", [...places, { id: "", name: "Needs project name", names: [] }]), "", "part of the message has no project: nothing is guessed");
assert.equal(placeOf("Kay 90", [...places, { id: "", name: "Kay 90", names: [] }]), "");

// ---------- cash discount ----------
const cash = (more: object) => ({ cash: true, kind: "offer", discount_pct: 35, quote: "35% cash discount", ...more });
const one = cashOf(plans(cash({})), places).cash;
assert.deepEqual(one, [{ project: "p1", items: [{ pct: 35, upto: false, scope: "", condition: "" }], until: "" }]);
assert.equal(cashLine("Rosail", "KSH", one[0].items), "Rosail (KSH): خصم الكاش 35%.");
const villas = cashOf(plans(cash({ unit_types: ["Townhouse", "Twin House"] }), cash({ unit_types: ["Standalone Villa"], discount_pct: 31.5, quote: "31.5% Standalone" })), places).cash[0];
const line = cashLine("La Vista City", "La Vista", villas.items);
assert.equal(line, "La Vista City (La Vista): خصم الكاش 35% على التاون هاوس والتوين هاوس، وخصم الكاش 31.5% على الفيلات المستقلة.");
const ready = cashOf(plans(cash({ discount_pct: 50, exact: false, condition_ar: "على وحدات الاستلام الفوري، والسداد على سنتين", quote: "up to 50% cash on RTM" })), places).cash[0];
for (const said of [line, cashLine("Rosail", "KSH", one[0].items), cashLine("The Loft", "Living Yards", ready.items)]) assert.equal(publicText(said), "", `never on the website: ${said}`);
assert.match(cashLine("The Loft", "", ready.items), /بيوصل لـ 50% على وحدات الاستلام الفوري والسداد على سنتين\.$/);
assert.equal(cashOf(plans(cash({ quote: "big cash discount" })), places).cash.length, 0, "a number that is not in the words");
assert.equal(cashOf(plans(cash({ quote: "135% cash" })), places).cash.length, 0);
assert.equal(cashOf(plans(cash({ quote: "خصم كاش ٣٥٪" })), places).cash.length, 1);
assert.equal(cashOf(plans(cash({}), cash({ discount_pct: 40, quote: "40% cash" })), places).cash.length, 0, "two numbers for the same units");
assert.equal(cashOf(plans(cash({ condition_ar: "لو دفع خلال 7 أيام" })), places).cash.length, 0, "a condition's number that nobody wrote");

const fact = (id: number, statement: string, date = "2026-12-01", numbers = {}) => ({ id, statement, date, numbers });
const all35 = one[0].items;
assert.deepEqual(cashChange(all35, "2026-12-20", []), { action: "add", replace: [], before: [] });
assert.deepEqual(cashChange(all35, "2026-12-20", [fact(1, "Rosail (KSH): خصم 50٪ عند الدفع كاش.")]), { action: "add", replace: [1], before: [50] });
assert.equal(cashChange(all35, "2026-12-20", [fact(1, "Rosail (KSH): خصم كاش 35%.")]).keep, 1);
assert.equal(cashChange(all35, "2026-11-20", [fact(1, "Rosail (KSH): خصم كاش 50%.")]).action, "old", "an older message never replaces a newer one");
// Lines that say more than the cash discount, or speak of some units only, are left alone.
for (const kept of ["Rosail (KSH): المقدم يساوي الخصم من ٥٪ لحد ٢٠٪ على ١٠ سنين، وخصم الكاش ٥٠٪.", "Rosail (KSH): خصم كاش 50% على فيلات Lake House", "Rosail (KSH): كاش باك 100 ألف."]) assert.deepEqual(cashChange(all35, "2026-12-20", [fact(9, kept)]).replace, [], kept);
assert.equal(cashChange(ready.items, "2026-12-20", [fact(3, "The Loft: خصم الكاش بيوصل لـ 50%.", "2026-12-20")]).action, "old", "the same discount in two messages is written once");
assert.equal(cashOf(plans(cash({ condition_ar: "خصم الكاش مع تقسيط على 5 سنين", quote: "35% cash over 5 years" })), places).cash[0].items[0].condition, "مع تقسيط على 5 سنين");
assert.deepEqual(cashChange(villas.items, "2026-12-20", [fact(2, "La Vista City: خصم كاش 30%.")]).replace, [], "a discount on some units does not close the project's");

// ---------- payment plans ----------
const dp = (pct: number) => ({ pct, when: "booking", after_months: null }), after = (pct: number | null, months: number) => ({ pct, when: "after_months", after_months: months }), rest = (pct: number | null = null) => ({ pct, when: "installments", after_months: null });
const base = (years: number, steps: object[], more: object = {}) => ({ years, steps, quote: "plan", ...more });
const steps = (more: object) => stepsOf(plans(more)[0] as Plan);
assert.deepEqual(steps(base(10, [dp(5), after(5, 3), rest()])), [{ pct: 5, timing: "booking" }, { pct: 5, timing: "after_months", after_months: 3 }, { pct: 90, timing: "installments" }]);
assert.deepEqual(steps(base(8, [dp(10), rest(90)], { installments: "equal" })), [{ pct: 10, timing: "booking" }, { pct: 90, timing: "installments", equal_installments: true }]);
for (const wrong of [base(10, [dp(5), rest(90)]), base(10, [dp(5), after(null, 3), rest()]), base(10, [rest()]), base(0, [dp(5)]), base(10, [dp(5)], { installments: "backloaded" }), base(10, [dp(5), { pct: 5, when: "yearly", after_months: null }]), base(10, [dp(5), dp(5)]), base(10, [dp(5), after(5, 0)])]) assert.equal(typeof steps(wrong), "string", JSON.stringify(wrong));
const scopes = (...list: object[]) => scopesOf(plans(...list), places);
assert.equal(scopes(base(10, [dp(5)])).scopes.length, 1);
assert.equal(scopes(base(10, [dp(5)]), base(8, [dp(10)])).scopes[0].plans.length, 2, "two plans of one place stay together");
for (const [name, list] of Object.entries({
  "up to": [base(10, [dp(5)], { exact: false })], condition: [base(10, [dp(5)], { condition_ar: "للدور التالت بس" })],
  "one of two is not whole": [base(10, [dp(5)]), base(8, [dp(10), after(null, 6)])], "project beside its shops": [base(10, [dp(5)]), base(6, [dp(20)], { unit_types: ["Retail"] })].slice(0, 2),
})) {
  const found = scopes(...list);
  assert.ok(found.held.length, name);
  assert.ok(!found.scopes.some((scope) => !scope.types.length), name);
}

// Offers and discounts are never the project's plan: extras.ts has its own rules for them.
for (const more of [{ kind: "offer" }, { discount_pct: 20 }, { valid_until: "2026-12-31" }, { kind: "option", discount_pct: 20 }]) assert.equal(scopes(base(10, [dp(5)], more)).scopes.length, 0, JSON.stringify(more));

const yearMore = base(0, [], { kind: "offer", extra_years: 1, quote: "Extra 1 Year until 31 December" });
assert.equal(scopes(base(12, [dp(5)], { phase: "Elan" }), yearMore).scopes.length, 0, "12 years may be 11 and the extra one");
assert.equal(scopes(base(12, [dp(5)]), base(9, [dp(10)], { kind: "offer", discount_pct: 7.5 })).scopes.length, 1, "a discount for paying faster says nothing against the standard plan");

const unit = (down: string, years: string, own: object[] = [], more = {}): Unit => ({ phase: "", unit_type: "Apartment", down, years, plans: own as never, ...more });
const scope = scopes(base(10, [dp(5), after(5, 3)])).scopes[0];
assert.equal(unitsAgree(scope, [unit("5%", "10 years"), unit("10%", "10 years"), unit("5% + 5% after 3 months", "10 years"), unit("", "")]), "", "5%, or 10% written as one sum");
assert.equal(unitsAgree(scope, [unit("", "", [{ kind: "installment", years: 10, down_payment_pct: 5, discount_pct: 0 }, { kind: "cash", discount_pct: 40 }])]), "");
for (const [why, units] of Object.entries({ "other years": [unit("5%", "10 years"), unit("5%", "8 years")], "other down": [unit("20%", "10 years")], "nothing to compare": [unit("", "")], "no units": [], "years not clear": [unit("5%", "8 | 10 years")] })) assert.ok(unitsAgree(scope, units), why);
const simple = scopes(base(10, [dp(5)])).scopes[0];
assert.ok(unitsAgree(simple, [unit("5% + 5% after 3 months", "10 years")]), "a payment the message does not mention");
assert.ok(unitsAgree(simple, [unit("5%", "10 years", [{ kind: "installment", years: 10, down_payment_pct: 5, later: "5% after 3 months" }])]));

const confirmed = { phase: "", types: [], years: 10, steps: [{ pct: 5, timing: "booking" }, { pct: 95, timing: "installments", equal_installments: true }] };
assert.deepEqual([against(simple, []), against(simple, [confirmed]), against(scope, [confirmed]), against(simple, [{ ...confirmed, types: ["Clinic"] }])], ["", "same", "other", "same"]);
assert.equal(against({ ...simple, types: ["Office"] }, [{ ...confirmed, types: ["Clinic"] }]), "");
assert.equal(sayPlan(scope.plans[0]), "5% و5% بعد 3 شهور على 10 سنين");
console.log("payment drawer rules: ok");
