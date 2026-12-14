"use strict";
// Netlify's function runtime cannot require() an ES module. Shared .mjs files used by the functions get a
// generated CommonJS copy under netlify/functions. Run `node scripts/build-cjs-copies.cjs` after editing a source;
// `--check` fails if a copy is out of date (part of test:seo).
const fs = require("fs");
const path = require("path");
const COPIES = [
  ["src/lib/icityGuide.mjs", "netlify/functions/_icity-guide.cjs"],
  ["public/calculators.mjs", "netlify/functions/_calculators.cjs"],
];
function toCjs(source, from) {
  const names = [];
  let body = source
    .replace(/^export\s+(?:const|let)\s+([A-Za-z_$][\w$]*)/gm, (m, n) => { names.push(n); return m.replace(/^export\s+/, ""); })
    .replace(/^export\s+function\s+([A-Za-z_$][\w$]*)/gm, (m, n) => { names.push(n); return m.replace(/^export\s+/, ""); });
  if (/^\s*(?:import|export)\b/m.test(body)) throw new Error(`${from}: unsupported import/export left`);
  return `"use strict";\n// GENERATED from ${from} by scripts/build-cjs-copies.cjs. Do not edit; edit the source and rerun.\n${body}\nmodule.exports = { ${names.join(", ")} };\n`;
}
let stale = 0;
for (const [from, to] of COPIES) {
  const out = toCjs(fs.readFileSync(from, "utf8"), from);
  if (process.argv.includes("--check")) {
    if (!fs.existsSync(to) || fs.readFileSync(to, "utf8") !== out) { console.error(`${to} is out of date: run node scripts/build-cjs-copies.cjs`); stale++; }
  } else fs.writeFileSync(path.resolve(to), out);
}
if (stale) process.exit(1);
if (process.argv.includes("--check")) console.log(`CommonJS copies up to date (${COPIES.length}).`);
