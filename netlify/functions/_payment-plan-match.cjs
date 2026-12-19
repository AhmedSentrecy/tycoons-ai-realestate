"use strict";

function finite(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function publicPlans(base, offers) {
  const tagged = [
    ...(Array.isArray(base) ? base.map(plan => ["base", plan]) : []),
    ...(Array.isArray(offers) ? offers.map(plan => ["offer", plan]) : []),
  ];
  return tagged.flatMap(([kind, plan]) => {
    if (!plan || typeof plan !== "object" || plan.method !== "installments") return [];
    const years = finite(plan.years);
    const down = finite(plan.down_payment_pct);
    if ((years === null || years <= 0 || years > 25) &&
        (down === null || down < 0 || down > 100)) return [];
    return [{ kind, method: "installments",
      ...(years !== null && years > 0 && years <= 25 ? { years } : {}),
      ...(down !== null && down >= 0 && down <= 100 ? { down_payment_pct: down } : {}) }];
  });
}

function verifiedPlanDecision(entry, criteria) {
  const yearsMin = finite(criteria?.installmentsYearsMin);
  const percentMax = finite(criteria?.downPaymentMax);
  const cashMax = finite(criteria?.downPaymentCashMax);
  const wantsYears = yearsMin !== null;
  const wantsDown = percentMax !== null || cashMax !== null;
  if (!wantsYears && !wantsDown) return null;

  const price = finite(entry?.starting_price_egp);
  const plans = Array.isArray(entry?.payment_details?.verified_plans)
    ? entry.payment_details.verified_plans : [];
  const matches = plans.some(plan => {
    if (!plan || plan.method !== "installments") return false;
    const years = finite(plan.years);
    const down = finite(plan.down_payment_pct);
    if (wantsYears && (years === null || years < yearsMin)) return false;
    if (percentMax !== null && (down === null || down > percentMax)) return false;
    if (cashMax !== null && (down === null || price === null || price <= 0 || price * down / 100 > cashMax)) return false;
    return true;
  });
  return { matches, combined: wantsYears && wantsDown };
}

function applyVerifiedPlanMatch(entry, criteria) {
  return describeDecision(entry, verifiedPlanDecision(entry, criteria));
}

// Linked search supplies the verdict from Brain. The existing unlinked
// caller continues to use the local compatibility adapter above.
function describeDecision(entry, decision) {
  if (!decision) return entry;
  const keep = line => !/مدة التقسيط|التقسيط|المقدم/u.test(String(line));
  const reasons = Array.isArray(entry.reasons) ? entry.reasons.filter(keep) : [];
  const differences = Array.isArray(entry.differences) ? entry.differences.filter(keep) : [];
  if (decision.matches) {
    reasons.push(decision.combined
      ? "المقدم ومدة التقسيط متحققين في نفس الخطة المؤكدة"
      : "شرط السداد متحقق في خطة مؤكدة");
  } else {
    differences.push(decision.combined
      ? "المقدم ومدة التقسيط مش متحققين في نفس الخطة المؤكدة"
      : "شرط السداد مش متحقق في خطة مؤكدة");
  }
  return { ...entry, match: decision.matches && differences.length === 0 ? "exact" : "alternative",
    reasons: [...new Set(reasons)], differences: [...new Set(differences)] };
}

module.exports = { publicPlans, verifiedPlanDecision, applyVerifiedPlanMatch, describeDecision };
