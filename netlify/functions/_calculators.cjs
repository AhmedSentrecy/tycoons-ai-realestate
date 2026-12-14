"use strict";
// GENERATED from public/calculators.mjs by scripts/build-cjs-copies.cjs. Do not edit; edit the source and rerun.
// Shared by the server-rendered examples and the interactive form.
const fmt = (value) => new Intl.NumberFormat("en-US").format(Math.round(value));

function installmentNumbers({ price, downPct, years, perYear }) {
  const down = price * (downPct / 100);
  const rest = price - down;
  const count = Math.round(years * perYear);
  return { down, rest, count, each: rest / count };
}

function purchaseCostsNumbers({ price, maintenancePct, registration, other }) {
  const maintenance = price * (maintenancePct / 100);
  const extra = maintenance + registration + other;
  return { maintenance, extra, total: price + extra, share: price ? (extra / price) * 100 : 0 };
}

function rentalYieldNumbers({ price, rent, months, costsPct }) {
  const gross = rent * months;
  const net = gross * (1 - costsPct / 100);
  return { gross, net, grossPct: price ? (gross / price) * 100 : 0, netPct: price ? (net / price) * 100 : 0, payback: net ? price / net : null };
}

const rules = {
  price: [v => v > 0, "اكتب سعر الوحدة أكبر من صفر."],
  downPct: [v => v >= 0 && v <= 100, "المقدم لازم يكون من 0 إلى 100%."],
  years: [v => v > 0, "مدة التقسيط لازم تكون أكبر من صفر."],
  perYear: [v => Number.isInteger(v) && v > 0, "اكتب عدد أقساط صحيح أكبر من صفر في السنة."],
  maintenancePct: [v => v >= 0 && v <= 100, "وديعة الصيانة لازم تكون من 0 إلى 100%."],
  registration: [v => v >= 0, "مصاريف التسجيل ما ينفعش تكون سالبة."],
  other: [v => v >= 0, "المصاريف التانية ما ينفعش تكون سالبة."],
  rent: [v => v >= 0, "اكتب إيجار شهري من صفر أو أكتر."],
  months: [v => v >= 0 && v <= 12, "عدد شهور الإيجار لازم يكون من 0 إلى 12."],
  costsPct: [v => v >= 0 && v <= 100, "نسبة المصاريف لازم تكون من 0 إلى 100%."],
};

const calculators = {
  "installment-calculator": {
    fields: ["price", "downPct", "years", "perYear"],
    numbers: installmentNumbers,
    format: (r) => {
      return { rows: [["المقدم", `${fmt(r.down)} جنيه`], ["الباقي على الأقساط", `${fmt(r.rest)} جنيه`], ["عدد الأقساط", fmt(r.count)], ["القسط الواحد", `${fmt(r.each)} جنيه`]],
        answer: `تقدير بأقساط متساوية حسب مدخلاتك، مش عرض من مطور. المقدم ${fmt(r.down)} جنيه، والباقي على ${fmt(r.count)} قسط، قيمة كل قسط حوالي ${fmt(r.each)} جنيه.` };
    },
  },
  "purchase-costs-calculator": {
    fields: ["price", "maintenancePct", "registration", "other"],
    numbers: purchaseCostsNumbers,
    format: (r, missing) => {
      return { rows: [["وديعة الصيانة", `${fmt(r.maintenance)} جنيه`], ["إجمالي فوق السعر", `${fmt(r.extra)} جنيه`], ["الإجمالي مع السعر", `${fmt(r.total)} جنيه`], ["الزيادة على السعر", `${r.share.toFixed(1)}%`]],
        answer: `الإجمالي ${fmt(r.total)} جنيه شامل سعر الوحدة والمصاريف المُدخلة.${missing.length ? ` لم تُحتسب البنود غير المُدخلة: ${missing.join("، ")}.` : ""}` };
    },
  },
  "rental-yield-calculator": {
    fields: ["price", "rent", "months", "costsPct"],
    numbers: rentalYieldNumbers,
    format: (r) => {
      return { rows: [["الإيجار في السنة", `${fmt(r.gross)} جنيه`], ["العائد الإجمالي", `${r.grossPct.toFixed(1)}%`], ["العائد الصافي", `${r.netPct.toFixed(1)}%`], ["سنين الاسترداد", r.payback === null ? "لا يوجد استرداد" : r.payback.toFixed(1)]],
        answer: `العائد الصافي السنوي ${r.netPct.toFixed(1)}%. ${r.payback === null ? "مفيش استرداد من الإيجار لأن الصافي صفر." : `فترة الاسترداد التقديرية ${r.payback.toFixed(1)} سنة لو الصافي ثابت.`} ده تقدير حسب افتراضاتك، مش عائد مشروع أو ضمان.` };
    },
  },
};

const optional = { maintenancePct: "الصيانة", registration: "التسجيل", other: "المصاريف التانية" };

function inputAttributes(key) {
  const max = key === "months" ? 12 : key.endsWith("Pct") ? 100 : null;
  return `min="${key === "perYear" ? 1 : 0}" step="${key === "perYear" ? 1 : "any"}"${max ? ` max="${max}"` : ""}${optional[key] ? "" : " required"}`;
}

function solve(slug, values) {
  const tool = calculators[slug];
  const missing = [];
  const v = {};
  for (const key of tool.fields) {
    const raw = values[key];
    const blank = raw == null || raw === "";
    if (blank && optional[key]) missing.push(optional[key]);
    const n = blank && optional[key] ? 0 : raw;
    const [valid, error] = rules[key];
    if (!Number.isFinite(n) || !valid(n)) return { error };
    v[key] = n;
  }
  if (slug === "installment-calculator") {
    const count = v.years * v.perYear;
    if (count < 1 || !Number.isSafeInteger(Math.round(count)) || Math.abs(count - Math.round(count)) > 1e-8)
      return { error: "اختار مدة وعدد أقساط في السنة يعطي عدد أقساط صحيح." };
  }
  const numbers = tool.numbers(v);
  if (Object.values(numbers).some(n => n !== null && !Number.isFinite(n))) return { error: "القيم كبيرة جدًا. راجع الأرقام." };
  return { numbers, missing };
}

function calculate(slug, values) {
  const result = solve(slug, values);
  return result.error ? result : calculators[slug].format(result.numbers, result.missing);
}

const installment = values => solve("installment-calculator", values).numbers ?? null;
const rentalYield = values => solve("rental-yield-calculator", values).numbers ?? null;
const purchaseCosts = values => solve("purchase-costs-calculator", values).numbers ?? null;

function bindCalculator(document) {
  const form = document.querySelector("form[data-calc]");
  if (!form) return;
  const slug = form.getAttribute("data-calc");
  form.addEventListener("input", () => {
    const values = {};
    for (const input of form.querySelectorAll("input[name]")) {
      values[input.name] = input.validity.badInput ? NaN : input.value === "" ? null : input.valueAsNumber;
    }
    const result = calculate(slug, values);
    document.querySelector("[data-calc-answer]").textContent = result.error || result.answer;
    document.querySelectorAll("[data-calc-row]").forEach((cell, i) => {
      cell.textContent = result.error ? "—" : result.rows[i][1];
    });
  });
}

if (typeof document !== "undefined") bindCalculator(document);

module.exports = { fmt, installment, rentalYield, purchaseCosts, inputAttributes, calculate, bindCalculator };
