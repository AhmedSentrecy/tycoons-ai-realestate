import { checkPlan } from "../server/expert-cards/plan.ts";
import assert from "node:assert/strict";
const a = checkPlan({ down_payment_pct: 10, handover_after_years: 1, yearly_pct: [10,10,10,10,10,10,10,10,10] }).summary;
assert.equal(a.paid_until_handover_pct, 20); assert.equal(a.first_year_after_handover_pct, 10);
const b = checkPlan({ down_payment_pct: 5, handover_after_years: 2.5, yearly_pct: [5,5,10,10,15,15,15,15], handover_payment_pct: 5 }).summary;
assert.equal(b.paid_until_handover_pct, 25); assert.equal(b.first_year_after_handover_pct, 10);
assert.throws(() => checkPlan({ down_payment_pct: 10, handover_after_years: 1, yearly_pct: [10,10] }), /plan_total_not_100/);
console.log("plan ok", JSON.stringify(a), JSON.stringify(b));
