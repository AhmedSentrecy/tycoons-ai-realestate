"use strict";
// Netlify's function runtime crashes on require() of an ES module (Dec 14 2026 outage). Guard against it.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const assert = require("assert");
const dir = "netlify/functions";
let n = 0;
for (const f of fs.readdirSync(dir).filter((f) => /\.(c?js)$/.test(f))) {
  const src = fs.readFileSync(path.join(dir, f), "utf8");
  assert(!/require\(\s*["'][^"']*\.mjs["']\s*\)/.test(src), `${f} requires an .mjs file`);
  n++;
}
execFileSync(process.execPath, ["scripts/build-cjs-copies.cjs", "--check"], { stdio: "inherit" });
// Load the SEO function the way the runtime does: with require(esm) switched off.
execFileSync(process.execPath, ["--no-experimental-require-module", "-e", 'require("./netlify/functions/seo-page.cjs"); require("./netlify/functions/_tools.cjs");'], { stdio: "inherit" });
const { correctIcityGuide: cjs } = require("../netlify/functions/_icity-guide.cjs");
import("../src/lib/icityGuide.mjs").then(({ correctIcityGuide: esm }) => {
  const row = { language: "ar", slug: "mountain-view-icity-october-sheikh-zayed-units", title: "iCity October الشيخ زايد موجود في الشيخ زايد", faq: [{ question: "بالشيخ زايد؟", answer: "الشيخ زايد" }] };
  assert.deepStrictEqual(cjs(row), esm(row));
  console.log(`Functions without ES-module require: all checks passed (${n} files).`);
}).catch((e) => { console.error(e); process.exit(1); });
