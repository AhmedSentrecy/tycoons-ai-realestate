"use strict";

// Every payment plan of one unit, ready to show (rule of 13 Dec 2026): the unit's price on the site is the
// ORIGINAL price before any discount, and each plan the developer's message gave is listed with its own
// down payment, duration, discount and price. No plan is picked for the buyer and none is borrowed from
// the project. units.payment_plans is written by server/wa-inbox (already checked there: a plan whose
// numbers do not add up never reaches the site); this file only formats it, for the server-rendered
// unit page and for the React one.

const { publicPayment } = require("./_cash-discount.cjs");

function number(value) {
  const parsed = Number(String(value == null ? "" : value).replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function money(value) {
  return new Intl.NumberFormat("en-EG", { maximumFractionDigits: 0 }).format(Math.round(number(value)));
}

function percent(value) {
  return `${Math.round(number(value) * 100) / 100}%`;
}

function durationAr(years) {
  const months = Math.round(number(years) * 12);
  if (months % 12) {
    if (months === 18) return "سنة ونص";
    if (months === 30) return "سنتين ونص";
    return months >= 3 && months <= 10 ? `${months} شهور` : `${months} شهر`;
  }
  const value = months / 12;
  if (value === 1) return "سنة";
  if (value === 2) return "سنتين";
  return value >= 3 && value <= 10 ? `${value} سنين` : `${value} سنة`;
}

function durationEn(years) {
  const months = Math.round(number(years) * 12);
  if (months % 12) return `${months} months`;
  return months === 12 ? "1 year" : `${months / 12} years`;
}

/**
 * The unit's plans as stored, cleaned for display: longest installment first (the stored order).
 * The cash plan is left out: a cash discount is for a conversation, not for the page (Ahmed, 22 Dec 2026; _cash-discount.cjs).
 * Returns [] for a unit saved before 13 Dec 2026 (it has only the two old fields) and for anything malformed.
 */
function unitPlans(unit) {
  let raw = unit ? unit.payment_plans : null;
  if (typeof raw === "string") {
    try { raw = JSON.parse(raw); } catch { raw = null; }
  }
  if (!Array.isArray(raw)) return [];
  const original = number(unit.starting_price);
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    if (item.kind === "cash") continue;
    const years = number(item.years);
    if (!(years > 0 && years <= 25)) continue;
    const discount = number(item.discount_pct);
    if (!(discount >= 0 && discount < 100)) continue;
    const down = item.down_payment_pct === null || item.down_payment_pct === undefined || item.down_payment_pct === "" || number(item.down_payment_pct) < 0
      ? null
      : number(item.down_payment_pct);
    if (down !== null && down > 100) continue;
    const price = number(item.price) || (original ? Math.round(original * (1 - discount / 100)) : 0);
    // A plan may never show a price above the unit's own price.
    if (original && price > original * 1.005) continue;
    out.push({ down, years, discount, price, later: String(item.later || "").replace(/\s+/g, " ").trim().slice(0, 300) });
  }
  return out;
}

/** "مقدم 5% وتقسيط على 8 سنين". */
function planName(plan, lang = "ar") {
  const ar = lang === "ar";
  if (plan.down === null) return ar ? `تقسيط على ${durationAr(plan.years)}` : `Installments over ${durationEn(plan.years)}`;
  if (plan.down === 0) return ar ? `من غير مقدم وتقسيط على ${durationAr(plan.years)}` : `0% down payment over ${durationEn(plan.years)}`;
  return ar ? `مقدم ${percent(plan.down)} وتقسيط على ${durationAr(plan.years)}` : `${percent(plan.down)} down payment over ${durationEn(plan.years)}`;
}

/**
 * The rows of the plans table: name, discount ("—" when none), price, and the later payments of the plan.
 * `display`: the site's own wording of a payment text for this language (the message writes it in English).
 */
function planRows(unit, lang = "ar", display = null) {
  const ar = lang === "ar";
  return unitPlans(unit).map((plan) => ({
    name: planName(plan, lang),
    discount: plan.discount ? (ar ? `خصم ${percent(plan.discount)}` : `${percent(plan.discount)} discount`) : "—",
    price: plan.price ? `${money(plan.price)} ${ar ? "جنيه" : "EGP"}` : "—",
    later: plan.later ? String((display && display(plan.later)) || plan.later) : "",
    hasDiscount: plan.discount > 0,
  }));
}

/** True when at least one plan lowers the price: the headline price is then labelled as the price before discount. */
function hasDiscountedPlan(unit) {
  return unitPlans(unit).some((plan) => plan.discount > 0);
}

/** One sentence listing every plan (the FAQ answer and the page's summary); "" when the unit has no plan list. */
function plansSentence(unit, lang = "ar") {
  const ar = lang === "ar";
  const plans = unitPlans(unit);
  if (!plans.length) return "";
  const parts = plans.map((plan) => {
    const name = planName(plan, lang);
    if (!plan.price) return name;
    const amount = `${money(plan.price)} ${ar ? "جنيه" : "EGP"}`;
    if (plan.discount) return ar ? `${name} بخصم ${percent(plan.discount)} (${amount})` : `${name} with a ${percent(plan.discount)} discount (${amount})`;
    return ar ? `${name} بالسعر الأصلي (${amount})` : `${name} at the original price (${amount})`;
  });
  if (ar) return `${plans.length === 1 ? "خطة السداد المتاحة للوحدة دي" : "خطط السداد المتاحة للوحدة دي"}: ${parts.join("، أو ")}. الخطط والخصومات بتتغير ولازم تتأكد وقت الطلب.`;
  return `${plans.length === 1 ? "Payment plan for this unit" : "Payment plans for this unit"}: ${parts.join("; or ")}. Plans and discounts change and must be confirmed when you ask.`;
}

function escape(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The plans table for the server-rendered unit page; "" when the unit has no plan list. */
function plansHtml(unit, lang = "ar", display = null) {
  const ar = lang === "ar";
  const rows = planRows(unit, lang, display);
  if (!rows.length) return "";
  const original = number(unit.starting_price);
  const note = rows.some((row) => row.hasDiscount)
    ? (ar
      ? `السعر الأصلي للوحدة ${money(original)} جنيه قبل أي خصم، وكل خطة مكتوب قدامها الخصم بتاعها والسعر بعده، زي ما المطور أعلنها.`
      : `The unit's original price is ${money(original)} EGP before any discount; each plan shows its own discount and the price after it, as the developer announced.`)
    : (ar ? "دي خطط السداد اللي المطور أعلنها للوحدة دي على السعر المكتوب." : "These are the payment plans the developer announced for this unit at the listed price.");
  return `<section id="payment-plans"><h2>${ar ? "خطط السداد المتاحة" : "Available payment plans"}</h2>
  <div class="table"><table style="min-width:480px"><thead><tr><th scope="col">${ar ? "الخطة" : "Plan"}</th><th scope="col">${ar ? "الخصم" : "Discount"}</th><th scope="col">${ar ? "السعر" : "Price"}</th></tr></thead><tbody>
  ${rows.map((row) => `<tr><td>${escape(row.name)}${row.later ? `<br><small>${escape(row.later)}</small>` : ""}</td><td>${escape(row.discount)}</td><td>${escape(row.price)}</td></tr>`).join("")}
  </tbody></table></div><p class="note">${escape(note)}</p></section>`;
}

/**
 * The project's own plan, for a unit whose message gave none: "خطة المشروع: مقدم 10% · 8 years". Always labelled as
 * the project's, never as the unit's. "" when the project has none. `display`: the site's wording of a payment text.
 */
function projectPlanText(project, lang = "ar", display = null) {
  const ar = lang === "ar";
  const clean = (value) => String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  const down = publicPayment(project && project.down_payment_text);
  const term = clean(project && project.installments_text);
  if (!down && !term) return "";
  const shown = (value) => clean((display && display(value)) || value);
  const parts = [down ? (/^\d+(?:\.\d+)?\s*%$/.test(down) ? (ar ? `مقدم ${down.replace(/\s+/g, "")}` : `${down.replace(/\s+/g, "")} down payment`) : shown(down)) : "", term ? shown(term) : ""].filter(Boolean);
  return ar
    ? `خطة المشروع: ${parts.join(" · ")}. دي الخطة المعلنة للمشروع عمومًا، والمطور ماذكرش خطة للوحدة دي بالتحديد، فلازم تتأكد وقت الطلب.`
    : `Project plan: ${parts.join(" · ")}. This is the project's announced plan; the developer gave no plan for this unit, so confirm it when you ask.`;
}

/**
 * The payment lines under «الأسعار تبدأ من» on a project page (Dec 2026). The price there is the cheapest unit's,
 * so the plan must be that unit's too: IL Mondo showed 6,120,000 next to the project's «10% / 15 years» while that
 * unit's own plan is 25% over 5 years. Falls back to the project's plan, labelled as the project's.
 * Returns { lines: string[], label: "unit" | "project" | "" }.
 */
function priceBoxPlan(units, project, display = null) {
  const shown = (value) => String((display && display(value)) || value || "").trim();
  const pct = (value) => {
    const v = String(value == null ? "" : value).replace(/\s+/g, "");
    return /^\d+(?:\.\d+)?%$/.test(v) ? `مقدم ${v}` : shown(value);
  };
  const priced = (Array.isArray(units) ? units : []).filter((unit) => number(unit && unit.starting_price) > 0);
  const cheapest = priced.sort((a, b) => number(a.starting_price) - number(b.starting_price))[0];
  if (cheapest) {
    const plans = unitPlans(cheapest);
    if (plans.length) return { lines: [planName(plans[0], "ar") + (plans.length > 1 ? ` (و${plans.length - 1} ${plans.length === 2 ? "خطة تانية" : "خطط تانية"})` : "")], label: "unit" };
    const own = [cheapest.down_payment_text ? pct(cheapest.down_payment_text) : "", cheapest.installments_text ? shown(cheapest.installments_text) : ""].filter(Boolean);
    if (own.length) return { lines: own, label: "unit" };
  }
  const projectLines = [project && publicPayment(project.down_payment_text) ? pct(publicPayment(project.down_payment_text)) : "", project && project.installments_text ? shown(project.installments_text) : ""].filter(Boolean);
  return projectLines.length ? { lines: projectLines, label: "project" } : { lines: [], label: "" };
}

module.exports = { priceBoxPlan, projectPlanText, unitPlans, planName, planRows, plansSentence, plansHtml, hasDiscountedPlan };
