"use strict";

const NUM = String.raw`(?:\d+(?:\.\d+)?|\.\d+)`;
const DURATION = new RegExp(String.raw`^\s*(?:(?:install?ments?\s+(?:over|for)|(?:على|لمدة))\s+)?(${NUM})\s*(years?|yrs?|months?|mos?|سنوات|سنين|سنة|عام|أعوام|أشهر|شهور|شهر)(?:\s+(?:equal(?:\s+(?:monthly\s+)?install?ments?)?|(?:اقساط|أقساط)\s+متساوية|متساوية))?\s*$`, "iu");

function normalizeNumbers(value) {
  return String(value ?? "").normalize("NFKC")
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, ".").replace(/٪/g, "%")
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
}

/** Only a single stated duration qualifies for a calculated monthly estimate. */
function exactTermMonths(value) {
  const match = normalizeNumbers(value).match(DURATION);
  if (!match) return null;
  const stated = Number(match[1]);
  const months = /^(?:m(?:onth|o)|أشهر|شهور|شهر)/iu.test(match[2]) ? stated : stated * 12;
  const wholeMonths = Math.round(months);
  return wholeMonths >= 1 && wholeMonths <= 240 && Math.abs(months - wholeMonths) < 1e-8 ? wholeMonths : null;
}

/** Parse the plan belonging to this exact price. Never infer a duration or a cash price. */
function exactUnitPlan(downValue, termValue) {
  const months = exactTermMonths(termValue);
  const down = normalizeNumbers(downValue).trim();
  if (!months || !down) return null;
  const parts = [];
  for (const segment of down.split("+")) {
    const match = segment.trim().match(/^(?:((?:down\s*payment|dp|مقدم))\s*)?(\d+(?:\.\d+)?)\s*%\s*(.*)$/iu);
    if (!match) return null;
    const tail = match[3].replace(/^(?:down\s*payment|\bdp\b|مقدم)(?:\s+|$)/iu, "").trim();
    const after = tail.match(/^(?:after|بعد)\s+(\d+)\s*(?:months?|شهر|شهور|أشهر)$/iu);
    if (tail && !after) return null;
    const timing = after ? Number(after[1]) : 0;
    if (timing >= months) return null;
    parts.push({ percent: Number(match[2]), months: timing });
  }
  const total = parts.reduce((sum, part) => sum + part.percent, 0);
  if (!parts.length || parts.length > 3 || parts[0].percent <= 0 || parts[0].months > 0 ||
      parts.some((part) => part.percent <= 0) || !(total < 100)) return null;
  return { parts, months, years: months / 12, downPercent: total };
}

/** A stated plan can still be unsuitable for a straight-line monthly estimate. */
function monthlyUnitEstimate(priceValue, plan) {
  const price = Number(priceValue);
  if (!Number.isFinite(price) || price <= 0 || !plan ||
      !Array.isArray(plan.parts) || plan.parts.length !== 1 ||
      plan.parts[0].months !== 0 || !Number.isInteger(plan.months) || plan.months <= 0) return null;
  const down = price * plan.downPercent / 100;
  return { down: Math.round(down), monthly: Math.round((price - down) / plan.months), months: plan.months };
}

module.exports = { exactTermMonths, exactUnitPlan, monthlyUnitEstimate };
