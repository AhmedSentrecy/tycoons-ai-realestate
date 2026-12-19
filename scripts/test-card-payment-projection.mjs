// Synthetic input only. No network, database, model or real project cards.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { withConfirmedPayment } from "../netlify/functions/_payment-details.js";
import { checkUnitPayment } from "../src/lib/unitPaymentQuote.ts";
import { inventoryUnitId } from "../src/lib/inventory.ts";
globalThis.fetch = () => { throw Error("Network forbidden"); };
const unit = { id: "11111111-1111-4111-8111-111111111111", project_name: "Example",
  developer: "Fixture", location: "Test", unit_type: "Apartment", bedrooms_text: "2",
  area_sqm: 100, starting_price: 10000000, down_payment_text: "19%", installments_text: "21 years",
  delivery_text: "2030", availability_status: "available" };
const card = {
  project: "Example", card_version: "fixture",
  key_facts: ["65% green spaces", "Delivery in 4 years", "Park", "West 19% down",
    "Delivery in 4 years / 17 years on balance", "التسليم بعد ٤ سنين والباقي على ١٧ سنة",
    "٠ مقدم", "0% DP", "12-month instalments", "خطة ١٠ سنين", "سبع سنين تقسيط"],
  payment_plans: { delivery: "4 years", phases: [{ phase: "West", installments: "17 years" }] },
  rent: { segments: [{ bedrooms: 2, average_egp: 22222 }] },
  yield_example: { paid_until_handover_egp: 4000000, unit: "West" },
  evidence: { fixture: "internal-not-for-sales" }, sources: ["internal-not-for-sales"],
};
const entry = { unit_id: inventoryUnitId(unit), project: unit.project_name, developer: unit.developer,
  location: unit.location, unit_type: unit.unit_type, bedrooms: unit.bedrooms_text, area_sqm: unit.area_sqm,
  starting_price_egp: unit.starting_price, down_payment: unit.down_payment_text, installments: unit.installments_text,
  delivery: unit.delivery_text, availability: "available", project_expert: card, description: "West, 19% down" };
const project = { current_offer: { title: "Another phase's offer" }, project_plan: { delivery: "4 years", installments: "25 years" },
  latest_updates: [{ type: "launch", details: "Launch with 23 years on balance" }, { type: "delivery", details: "Delivery in 4 years" }] };
const blocked = reason => ({ status: "no_estimate", reason, monthly_egp: null, spoken: null });
const confirmed = { listingVerified: true, estimate: blocked("confirmed_payment"),
  win: { place: "East", base: [{ method: "installments", down_payment_pct: 5, years: 8, text: "مقدم 5% والباقي على 8 سنين" }], offers: [
    { text: "Expired fixture 99 years", valid_until: "2000-01-01" },
    { text: "Active fixture 9 years", valid_until: "2099-01-01" }] } };
const missing = { listingVerified: true, estimate: blocked("missing_years"), win: null };
const original = JSON.stringify(card);
const test = async current => withConfirmedPayment(entry, unit, project, Promise.resolve(current));
const a = await test(confirmed), b = await test(missing);
if (process.argv.includes("--baseline")) {
  assert.match(JSON.stringify(a.project_expert), /17 years/);
  assert.match(JSON.stringify(b.project_expert), /17 years/);
  assert.equal(a.down_payment, "19%");
  console.log("Baseline: competing card terms in both modes, raw conflicting listing fields in confirmed response");
  process.exit(0);
}
let checks = 0;
for (const result of [a, b, await test({ ...missing, estimate: { status: "ok", reason: null, monthly_egp: 100000, spoken: "fixture estimate" } })]) {
  const expert = result.project_expert;
  assert.deepEqual(expert.key_facts, ["65% green spaces", "Delivery in 4 years", "Park"]); checks++;
  assert.deepEqual(expert.payment_plans, { delivery: "4 years" }); checks++;
  assert.deepEqual(expert.rent, card.rent); checks++;
  assert.equal(expert.yield_example, undefined); checks++;
  assert.doesNotMatch(JSON.stringify(expert), /internal-not-for-sales|19%|17 years|١٧ سنة|١٠ سنين|سبع سنين/); checks++;
}
assert.equal(JSON.stringify(card), original); checks++;
assert.equal(a.down_payment, undefined); assert.equal(a.installments, undefined); checks++;
assert.equal(a.description, undefined); checks++;
assert.equal(a.payment_details.current_offer, undefined); checks++;
assert.equal(a.payment_details.project_plan.delivery, "4 years"); checks++;
assert.doesNotMatch(JSON.stringify(a), /25 years|23 years|99 years|Another phase/); checks++;
assert.equal(a.payment_details.confirmed_payment.only_for, "East · Apartment"); checks++;
assert.equal(a.payment_details.confirmed_payment.offers.length, 1); checks++;
assert.match(a.listing_terms_sha256, /^[a-f0-9]{64}$/); checks++;
assert.equal((await checkUnitPayment(unit, a)).quote.kind, "confirmed"); checks++;
assert.equal((await checkUnitPayment(unit, b)).quote, null); checks++;
assert.equal(b.down_payment, unit.down_payment_text); checks++;
for (const change of [{ listing_terms_sha256: "bad" }, { down_payment: "19%" }, { installments: "21 years" },
  { listing_verified: false }, { starting_price_egp: 10000001 }, { payment_details: b.payment_details }]) {
  assert.equal(await checkUnitPayment(unit, { ...a, ...change }), null); checks++;
}
for (const change of [{ down_payment_text: "20%" }, { installments_text: "22 years" }]) {
  assert.equal(await checkUnitPayment({ ...unit, ...change }, a), null); checks++;
}
const { listing_terms_sha256, ...prior } = a;
const legacy = { ...prior, down_payment: unit.down_payment_text, installments: unit.installments_text };
assert.equal((await checkUnitPayment(unit, legacy)).quote.kind, "confirmed"); checks++;
assert.equal(await checkUnitPayment(unit, prior), null); checks++;
const previous = process.argv.find(arg => arg.startsWith("--prior="));
if (previous) {
  const old = await import(pathToFileURL(resolve(previous.slice(8), "src/lib/unitPaymentQuote.ts")).href);
  assert.equal((await old.checkUnitPayment(unit, legacy)).quote.kind, "confirmed"); checks++;
  assert.equal(await old.checkUnitPayment(unit, a), null); checks++;
}
console.log({ checks, modes: ["confirmed", "missing_years", "rough estimate"], network: 0 });
