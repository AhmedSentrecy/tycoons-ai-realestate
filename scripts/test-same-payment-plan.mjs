import assert from "node:assert/strict";
import paymentPlan from "../netlify/functions/_payment-plan-match.cjs";

const { publicPlans, applyVerifiedPlanMatch } = paymentPlan;
const criteria = { installmentsYearsMin: 10, downPaymentMax: 5, downPaymentCashMax: null };
const entry = plans => ({ match: "exact", starting_price_egp: 10_000_000,
  reasons: ["مدة التقسيط مناسبة", "المقدم مناسب"], differences: [],
  payment_details: { verified_plans: plans } });

const split = publicPlans([
  { method: "installments", years: 8, down_payment_pct: 5 },
  { method: "installments", years: 10, down_payment_pct: 10 },
], []);
const rejected = applyVerifiedPlanMatch(entry(split), criteria);
assert.equal(rejected.match, "alternative");
assert.deepEqual(rejected.reasons, []);
assert.match(rejected.differences[0], /نفس الخطة/);

const same = publicPlans([{ method: "installments", years: 10, down_payment_pct: 5 }], []);
const accepted = applyVerifiedPlanMatch(entry(same), criteria);
assert.equal(accepted.match, "exact");
assert.match(accepted.reasons[0], /نفس الخطة/);
assert.deepEqual(accepted.differences, []);

const splitBaseAndOffer = publicPlans(
  [{ method: "installments", years: 8, down_payment_pct: 5 }],
  [{ method: "installments", years: 10, down_payment_pct: 10 }],
);
assert.equal(applyVerifiedPlanMatch(entry(splitBaseAndOffer), criteria).match, "alternative");
const matchingOffer = publicPlans(
  [{ method: "installments", years: 8, down_payment_pct: 10 }],
  [{ method: "installments", years: 10, down_payment_pct: 5 }],
);
assert.equal(applyVerifiedPlanMatch(entry(matchingOffer), criteria).match, "exact");
assert.deepEqual(matchingOffer.map(plan => plan.kind), ["base", "offer"]);

const cash = applyVerifiedPlanMatch(entry(same), {
  installmentsYearsMin: 10, downPaymentMax: null, downPaymentCashMax: 500_000,
});
assert.equal(cash.match, "exact");
assert.equal(applyVerifiedPlanMatch(entry(same), {
  installmentsYearsMin: 10, downPaymentMax: null, downPaymentCashMax: 499_999,
}).match, "alternative");

assert.equal(applyVerifiedPlanMatch(entry([]), criteria).match, "alternative");
assert.deepEqual(publicPlans([{ method: "cash", years: 10, down_payment_pct: 5 }], []), []);
assert.deepEqual(publicPlans([{ method: "installments", years: 30, down_payment_pct: 150 }], []), []);

console.log("same-payment-plan: split base/offer rejected, one matching plan accepted, cash boundary and fail-closed passed");
