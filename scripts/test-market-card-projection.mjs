// Synthetic cards only. No service, network, actual observations or model.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
globalThis.fetch = () => { throw Error("Network forbidden"); };
const root = pathToFileURL(resolve(process.argv.find(x => x.startsWith("--root="))?.slice(7) || ".") + "/");
const good = { bedrooms: 2, furnished: false, low_egp: 10000, average_egp: 20000, high_egp: 30000 };
const metadata = { source: "internal-fixture", listings: 17, date: "2026-08-01", confidence: "mock-only" };
const make = (slug, rent, resale, evidence) => ({
  card_version: "synthetic", project: { slug, name_ar: "نموذج", name_en: slug, phase_slugs: [slug + "-phase"] },
  summary: { key_facts: ["Park"], advantage: "Park", disadvantage: { text: "", say_only_if_client_asks: true } },
  assistant_rules: [], rent, resale, evidence, sources: ["internal-fixture"],
});
const basis = "أسعار مطلوبة";
const resaleRange = { low: 100000, average: 200000, high: 300000 };
const goodResale = { basis, price_per_sqm_egp: { ...resaleRange, ...metadata }, note: "internal-fixture", ...metadata };
const badRows = [
  { high_egp: 1 }, { low_egp: 0 }, { average_egp: "20000" }, { bedrooms: 2.5 }, { furnished: "no" },
  { unit_type: "unrecognized" }, { basis: "completed transaction" }, { phase_slug: "other" },
  { period: "year" }, { currency: "USD" }, { market: "resale" }, { transactionEvidence: "internal-fixture" },
];
const sample = make("mock-market",
  { segments: [{ ...good, ...metadata }, { ...good, unit_type: "villa", ...metadata },
    ...badRows.map(p => ({ ...good, ...p }))], ...metadata },
  goodResale,
  { rent: { basis: "متوسط أسعار مطلوبة من إعلان", date: "2026-08-01", segments: [{ ...good, listings: 17 }, { ...good, unit_type: "villa", listings: 25 }] },
    resale: { basis }, private: "internal-fixture" });
const blocked = [
  make("missing-basis", { segments: [good] }, { price_per_sqm_egp: resaleRange }),
  make("contract", { basis: "completed", segments: [good] }, { ...goodResale, basis: "completed" }),
  make("conflict", { basis, segments: [good] }, goodResale, { rent: { basis: "completed contract" }, resale: { basis: "completed contract" } }),
  make("bad-range", { basis, segments: [{ ...good, low_egp: 40000 }] }, { ...goodResale, price_per_sqm_egp: { low: 1, average: 0, high: 3 } }),
  make("wrong-scope", { basis, segments: [{ ...good, phase: "foreign" }] }, { ...goodResale, phase_slug: "foreign" }),
  make("wrong-currency", { basis, segments: [{ ...good, currency: "USD" }] }, { ...goodResale, currency: "USD" }),
  make("wrong-root-scope", { basis, phase_slug: "foreign", segments: [good] }, { ...goodResale, period: "month" }),
  make("negated", { basis: "not asking", segments: [good] }, { ...goodResale, basis: "مش أسعار مطلوبة" }),
];
const old = make("older", { basis, segments: [{ ...good, date: "2020-01-01" }] }, goodResale);
const cards = [sample, ...blocked, old];
const cardsPath = new URL("content/project-experts/cards.json", root).href;
let loaded = 0;
registerHooks({ resolve(spec, context, next) {
  if (spec.startsWith(".") && context.parentURL && new URL(spec, context.parentURL).href === cardsPath) {
    ++loaded;
    return { url: "data:text/javascript," + encodeURIComponent("export default " + JSON.stringify({ cards })), shortCircuit: true };
  }
  return next(spec, context);
} });
const api = await import(new URL("src/lib/projectExperts.ts", root));
assert.equal(loaded, 1);
if (process.argv.includes("--baseline")) {
  assert.match(JSON.stringify(api.projectExpertFull(sample.project.slug).rent), /internal-fixture|listings/);
  assert.ok(api.projectExpertForVoice("contract").rent);
  assert.ok(api.projectExpertFull("wrong-currency").resale);
  console.log("Baseline: assistant rent leaks nested evidence; completed and foreign-currency ranges survive.");
  process.exit(0);
}
const expected = { basis, scope_project_slug: "mock-market", segments: [good, { ...good, unit_type: "villa" }] };
let n = 0;
const eq = (a, b) => { assert.deepEqual(a, b); n++; };
const clean = value => { assert.doesNotMatch(JSON.stringify(value), /internal-fixture|mock-only|2026-08-01|"listings"|"confidence"|"evidence"|"sources"/); n++; };
for (const slug of ["mock-market", "mock-market-phase"]) {
  const full = api.projectExpertFull(slug), voice = api.projectExpertForVoice(slug);
  eq(full.rent, expected); eq(voice.rent, expected);
  eq(full.resale, { basis, scope_project_slug: "mock-market", price_per_sqm_egp: resaleRange });
  clean(full); clean(voice);
  eq(api.projectExpertEvidence(slug), sample.evidence);
  eq(api.projectExpertCard(slug).rent, sample.rent);
  eq(api.projectExpertCard(slug).sources, undefined);
}
for (const card of blocked) for (const slug of [card.project.slug, card.project.slug + "-phase"]) {
  eq(api.projectExpertFull(slug).rent, undefined);
  eq(api.projectExpertFull(slug).resale, undefined);
  eq(api.projectExpertForVoice(slug).rent, undefined);
}
eq(api.projectExpertForVoice("older").rent, { ...expected, scope_project_slug: "older", segments: [good] });
eq(api.projectExpertFull("unknown"), null);
eq(api.projectExpertForVoice("unknown"), null);
eq(api.projectExpertCard("mock-market").rent, sample.rent); // no mutations after projections
if (process.argv.includes("--integration")) {
  // Run with --import tsx for the web alias imports.
  const { expertAnswer } = await import(new URL("src/lib/searchUnderstanding.ts", root));
  const { withVoiceOffers } = await import(new URL("src/lib/voiceOffers.ts", root));
  const overview = expertAnswer("mock-market", "none");
  assert.match(overview.lines.join(" "), /فيلا أو تاون/); n++;
  const rent = expertAnswer("mock-market", "rent", 2, false);
  assert.match(rent.lines[0], /شقة/); n++;
  assert.match(rent.lines[1], /فيلا أو تاون/); n++;
  eq(expertAnswer("contract", "rent"), null);
  const result = withVoiceOffers({ options: [{ project_slug: "mock-market-phase" }] });
  eq(result.project_experts[0].rent, expected);
  assert.match(result.expert_instruction, /أسعار مطلوبة/); n++;
  clean(result.project_experts);
}
console.log("Market card: " + n + " synthetic assertions passed.");
