"use strict";
// /ar/tools calculators (Dec 2026): formulas, pages, and the browser script matching the server.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const t = require("../netlify/functions/_tools.cjs");
let checks = 0;
const check = (ok, m) => { assert.ok(ok, m); checks += 1; };
const i = t.installment({ price: 5000000, downPct: 10, years: 8, perYear: 12 });
check(i.down === 500000 && i.count === 96 && Math.round(i.each) === 46875, "installment: 5M, 10%, 8 years monthly = 46,875");
const c = t.purchaseCosts({ price: 6000000, maintenancePct: 8, registration: 0, other: 0 });
check(c.maintenance === 480000 && c.total === 6480000, "purchase costs: 8% maintenance on 6M");
const r = t.rentalYield({ price: 5000000, rent: 30000, months: 11, costsPct: 0 });
check(r.gross === 330000 && r.grossPct.toFixed(1) === "6.6", "rental yield: 6.6% gross");
for (const slug of Object.keys(t.TOOLS)) {
  const html = t.renderTool(slug);
  check(/<link rel="canonical" href="https:\/\/tycoons-inv\.com\/ar\/tools\//.test(html) && html.includes('data-calc="' + slug + '"') && html.includes("/calculators.js"), `${slug}: page with the form and script`);
  check(html.includes('"@type":"FAQPage"') && html.includes('"@type":"WebApplication"'), `${slug}: schema`);
  check(html.match(/<title>([^<]*)<\/title>/)[1].length <= 60, `${slug}: title fits`);
  // The browser script gives the same answer as the server for the default values.
  const answer = html.match(/data-calc-answer>([^<]*)</)[1];
  const fields = Object.fromEntries(t.TOOLS[slug].fields.map(([k, , v]) => [k, v]));
  const inputs = Object.entries(fields).map(([name, value]) => ({ name, value: String(value) }));
  const nodes = {};
  const document = {
    querySelector: (sel) => {
      if (sel === "form[data-calc]") return { getAttribute: () => slug, querySelectorAll: () => inputs, addEventListener: (e, fn) => { nodes.update = fn; } };
      nodes[sel] = nodes[sel] || { textContent: "" };
      return nodes[sel];
    },
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../public/calculators.js"), "utf8"), { document, Intl, isFinite, parseFloat, String, Math, Array });
  nodes.update();
  check(nodes["[data-calc-answer]"].textContent === answer.replace(/&quot;/g, '"'), `${slug}: browser answer matches the server`);
}
check(t.renderTool("nope") === null && t.renderToolsIndex().includes('href="/ar/tools/rental-yield-calculator"'), "index lists every calculator, unknown slug 404s");
console.log(`Calculators: all checks passed (${checks}).`);
