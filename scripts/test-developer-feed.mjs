// Synthetic source feed and mocked asynchronous reads. Never contacts a service.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
globalThis.fetch = () => { throw Error("No network"); };
const root = resolve(process.argv.find(x => x.startsWith("--root="))?.slice(7) || ".");
const req = createRequire(import.meta.url);
const api = req(resolve(root, "netlify/functions/_numbers-faq.cjs"));
const before = new Date("2026-12-17T21:59:59Z");
const after = new Date("2026-12-17T22:00:00Z");
const base = { projectId: "mock-project", projectName: "Mock", developer: "Mock Dev", card: null, now: before };
const row = { project_id: base.projectId, developer: base.developer, category: "track_record", kind: "construction",
  statement_ar: "خبر بناء تجريبي", source_type: "whatsapp", source_label: "بيان المطور التجريبي", source_date: "2026-12-16",
  valid_until: "2026-12-17" };
const report = (rows, patch = {}) => api.numbersFaqReport({ ...base, ...patch, facts: rows });
const missingDeveloper = { ...row, developer: null };
const inventory = { ...row, source_type: "inventory" };
if (process.argv.includes("--baseline")) {
  assert.ok(report([missingDeveloper]).items.length);
  assert.ok(report([inventory]).items.length);
  const client = readFileSync(resolve(root, "src/lib/projectNumbers.ts"), "utf8");
  assert.match(client, /select: "project_id,category/);
  assert.match(client, /allFacts \?\?=/);
  console.log("Baseline: scope/source metadata not requested; developer-less and inventory record accepted; cache is permanent.");
  process.exit(0);
}
const { createSalesFactsLoader } = await import(pathToFileURL(resolve(root, "src/lib/salesFactsSnapshot.ts")));
let checks = 0;
const eq = (a, b) => { assert.deepEqual(a,b); checks++; };
const empty = { items: [], updated: "" };
const safe = report([row]);
eq(safe.updated, "2026-12-16");
assert.match(safe.items[0].answer, /بيان المطور التجريبي.*2026-12-16/); checks++;
for (const patch of [{ developer: null }, { developer: "Other" }, { developer: 4 }, { source_type: "inventory" },
    { source_type: "unknown" }, { source_type: "" }, { project_id: "other" }, { phase_slug: "other" }]) {
  eq(report([{ ...row, ...patch }]), empty);
}
for (const source_type of ["whatsapp", "owner", "web", "research"]) eq(report([{ ...row, source_type }]), safe);
eq(report([row], { now: after }), empty);
eq(report([row], { now: before }), safe);
eq(api.cairoDay(before), "2026-12-17"); eq(api.cairoDay(after), "2026-12-18");
const fields = api.SALES_FACTS_PUBLIC_COLUMNS.split(",");
for (const field of ["project_id","developer","source_type","source_label","source_date","valid_until"]) {
  assert.ok(fields.includes(field)); checks++;
}
for (const forbidden of ["source_urls","details","note","reviewed_by","created_by"]) {
  assert.ok(!fields.includes(forbidden)); checks++;
}
const sql = readFileSync(resolve(root, "server/wa-inbox/sql/2026-11-27-project-experts.sql"), "utf8");
const view = sql.split("create or replace view public.sales_facts_public as")[1].split("from public.sales_facts")[0];
for (const field of fields) { assert.ok(view.includes("f." + field)); checks++; }
for (const file of ["src/lib/projectNumbers.ts", "scripts/generate-data-pages.cjs"]) {
  const code = readFileSync(resolve(root, file),"utf8");
  assert.match(code, /(?:select: |"sales_facts_public", )SALES_FACTS_PUBLIC_COLUMNS/); checks++;
}
let calls = 0;
const load = createSalesFactsLoader(async () => { calls++; return [row, null, {}, { ...row, project_id: "other" }]; });
const first = load(api.cairoDay(before)), peer = load(api.cairoDay(before));
eq(first, peer);
const firstMap = await first;
eq(calls,1); eq(firstMap.size,2); eq(firstMap.get("mock-project"),[row]);
eq(await load(api.cairoDay(before)), firstMap); eq(calls,2);
const refreshed = await load(api.cairoDay(after));
eq(calls,3); eq(report(refreshed.get("mock-project"), { now: after }),empty);
let retries = 0;
const unstable = createSalesFactsLoader(async () => { retries++; if (retries === 1) throw Error("mock offline"); if (retries === 2) return {}; return [row]; });
eq((await unstable("day")).size,0); eq((await unstable("day")).size,0);
eq((await unstable("day")).get("mock-project"),[row]); eq(retries,3);
let rejectOld, resolveNew;
const delayed = createSalesFactsLoader(() => new Promise((resolve, reject) => {
  if (!rejectOld) rejectOld = reject; else resolveNew = resolve;
}));
const oldPromise = delayed("old");
await Promise.resolve();
const newPromise = delayed("new");
await Promise.resolve();
rejectOld(Error("old read failed"));
eq((await oldPromise).size,0);
eq(delayed("new"),newPromise);
resolveNew([row]);
eq((await newPromise).get("mock-project"),[row]);
assert.notEqual(delayed("new"),newPromise);
// Source details are not public output.
assert.doesNotMatch(JSON.stringify(report([{...row,source_urls:["mock-internal"],details:"mock-internal"}])), /mock-internal/); checks++;
console.log("Developer feed: " + checks + " synthetic checks passed.");
