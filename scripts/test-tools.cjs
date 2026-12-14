"use strict";
// /ar/tools calculators (Dec 2026): formulas, pages, and the browser script matching the server.
const assert = require("node:assert/strict");
const { bindCalculator } = require("../public/calculators.mjs");
const t = require("../netlify/functions/_tools.cjs");
let checks = 0;
const check = (ok, m) => { assert.ok(ok, m); checks += 1; };
const i = t.installment({ price: 5000000, downPct: 10, years: 8, perYear: 12 });
check(i.down === 500000 && i.count === 96 && Math.round(i.each) === 46875, "installment: 5M, 10%, 8 years monthly = 46,875");
const c = t.purchaseCosts({ price: 6000000, maintenancePct: 8, registration: 0, other: 0 });
check(c.maintenance === 480000 && c.total === 6480000, "purchase costs: 8% maintenance on 6M");
const r = t.rentalYield({ price: 5000000, rent: 30000, months: 11, costsPct: 0 });
check(r.gross === 330000 && r.grossPct.toFixed(1) === "6.6", "rental yield: 6.6% gross");
check(t.installment({ price: 7100000, downPct: 101, years: 7.5, perYear: 12 }) === null, "invalid deposit gives no installment");
check(t.rentalYield({ price: 5000000, rent: 30000, months: 13, costsPct: 0 }) === null, "invalid months give no yield");
for (const slug of Object.keys(t.TOOLS)) {
  const html = t.renderTool(slug);
  check(/<link rel="canonical" href="https:\/\/tycoons-inv\.com\/ar\/tools\//.test(html) && html.includes('data-calc="' + slug + '"') && html.includes("/calculators.js"), `${slug}: page with the form and script`);
  check(html.includes('"@type":"FAQPage"') && html.includes('"@type":"WebApplication"'), `${slug}: schema`);
  check(html.match(/<title>([^<]*)<\/title>/)[1].length <= 60, `${slug}: title fits`);
  // The browser script gives the same answer as the server for the default values.
  const answer = html.match(/data-calc-answer>([^<]*)</)[1];
  const fields = Object.fromEntries(t.TOOLS[slug].fields.map(([k, , v]) => [k, v]));
  const inputs = Object.entries(fields).map(([name, value]) => ({
    name, value, validity: {}, get valueAsNumber() { return Number(this.value); },
  }));
  const cells = Array.from({ length: 4 }, () => ({}));
  const output = {};
  let update;
  const form = {
    getAttribute: () => slug, querySelectorAll: () => inputs,
    addEventListener(event, fn) { assert.equal(event, "input"); update = fn; },
  };
  bindCalculator({ querySelector: sel => sel === "form[data-calc]" ? form : output, querySelectorAll: () => cells });
  update();
  assert.equal(output.textContent, answer);
  function edit(changes, expected) {
    for (const input of inputs) if (input.name in changes) input.value = changes[input.name];
    update();
    const result = t.TOOLS[slug].compute(Object.fromEntries(inputs.map(input => [input.name, input.value])));
    assert.equal(output.textContent, result.answer || result.error);
    assert.match(output.textContent, expected);
    assert.deepEqual(cells.map(cell => cell.textContent), result.error ? Array(4).fill("—") : result.rows.map(row => row[1]));
    checks++;
  }
  if (slug === "purchase-costs-calculator") {
    edit({ registration: 60000, other: 100000 }, /6,640,000 جنيه شامل/);
    edit({ other: "" }, /6,540,000.*غير المُدخلة: المصاريف التانية/);
    edit({ registration: -1 }, /سالبة/);
  } else if (slug === "rental-yield-calculator") {
    edit({ months: 12 }, /7.2%/);
    for (const months of [13, 12.01, -1, ""]) edit({ months }, /من 0 إلى 12/);
    edit({ months: 0 }, /0.0%.*مفيش استرداد/);
    edit({ months: 12, costsPct: 100 }, /0.0%.*مفيش استرداد/);
    assert.deepEqual(cells.slice(1).map(cell => cell.textContent), ["7.2%", "0.0%", "لا يوجد استرداد"]);
    edit({ costsPct: 101 }, /نسبة المصاريف/);
  } else {
    edit({ price: 7100000, years: 7.5, perYear: 12, downPct: 10 }, /متساوية.*مش عرض.*90 قسط.*71,000/);
    for (const downPct of [-1, 101, NaN, ""]) edit({ downPct }, /من 0 إلى 100/);
    edit({ downPct: 100 }, /حوالي 0 جنيه/);
    edit({ downPct: 0, years: 0 }, /مدة التقسيط/);
    edit({ years: 1, perYear: 0.5 }, /عدد أقساط/);
    edit({ perYear: 12, price: 0 }, /سعر الوحدة/);
  }
}
check(t.renderTool("nope") === null && t.renderToolsIndex().includes('href="/ar/tools/rental-yield-calculator"'), "index lists every calculator, unknown slug 404s");
console.log(`Calculators: all checks passed (${checks}).`);
