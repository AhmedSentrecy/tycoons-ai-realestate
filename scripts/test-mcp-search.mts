import assert from "node:assert/strict";
import test from "node:test";
import showcase from "../content/project-showcase.json";
import { paymentDetailsFor, applyVerifiedPlanMatch, withPaymentDetails } from "../netlify/functions/_payment-details.js";
import windowText from "../netlify/functions/_payment-window.cjs";
import { searchInventory } from "../src/lib/propertySearch.ts";
import type { InventoryUnit } from "../src/lib/inventory.ts";

test("deposit and years must belong to one confirmed plan", () => {
  const entry = { match: "exact", reasons: [], differences: [], starting_price_egp: 1000000 };
  const base = { method: "installments", years: 8, down_payment_pct: 5 };
  const offer = { method: "installments", years: 10, down_payment_pct: 10 };
  const criteria = { installmentsYearsMin: 10, downPaymentMax: 5 };
  assert.equal(applyVerifiedPlanMatch(entry, [base, offer], criteria).match, "alternative");
  assert.equal(applyVerifiedPlanMatch(entry, [], criteria).match, "alternative");
  assert.equal(applyVerifiedPlanMatch(entry, [{ ...base, years: 10 }], criteria).match, "exact");
});

test("cheapest stays in the named project and phase before grouping", () => {
  const unit = (project: string, phase: string, price: number) => ({
    project_id: project, project_name: project, phase, starting_price: price,
    bedrooms_text: "2", unit_type: "Apartment", installments_text: "", down_payment_text: "",
  } as InventoryUnit);
  const rows = [unit("Other", "Club Views", 1), unit("Sarai", "Sheya", 2),
    unit("Sarai", "Club Views", 4), unit("Sarai", "Club Views", 3)];
  const result = searchInventory(rows, "cheapest Sarai Club Views");
  assert.deepEqual(result.exact.map(item => item.unit.starting_price), [3]);
  assert.equal(result.totalAlternatives, 0);
  const shared = searchInventory(rows, "apartment Club Views");
  assert.equal(shared.totalAlternatives, 2);
  assert.equal(searchInventory(rows, "Sheya").exact[0].unit.project_name, "Sarai");
});

// Fixed inventory keeps the main counts independent of live availability.
const inventory = Array.from({ length: 20 }, (_, i) => ({
  project_id: String(i), project_name: `Project ${i}`, location: "New Cairo",
  unit_type: i < 11 ? "Apartment" : "Townhouses", delivery_text: "Ready to Move",
  description: i < 7 ? "First phase" : "", starting_price: 1000000,
  phase: ["Ready to Move", "Ready to Move", "Phase 1", "Phase 1", "Townhouses"][i],
  bedrooms_text: "2", installments_text: "8 years", down_payment_text: "5%",
} as InventoryUnit));

for (const [query, expected] of [
  ["ready to move apartment new cairo", 11],
  ["apartment phase 1", 7],
  ["townhouses in new cairo", 9],
] as const) {
  test(`generic phase keeps main results for ${query}`, () => {
    assert.equal(searchInventory(inventory, query).totalExact, expected);
  });
}

test("without a confirmed window, payment filters keep the unit text match", async () => {
  const unit = { ...inventory[0], project_id: "" };
  const result = searchInventory([unit], "Project 0 apartment مقدم 5% تقسيط 8 سنة");
  assert.equal(result.totalExact, 1);
  const entry = { unit_id: "u", match: "exact", reasons: result.exact[0].matchReasons, differences: [] };
  const [checked] = await withPaymentDetails([entry], new Map([["u", unit]]), result.criteria);
  assert.equal(checked.match, "exact");
  assert.deepEqual(checked.reasons, entry.reasons);
});

test("cancelled and expired offers disappear while the active one stays", () => {
  const plan = { method: "installments", spoken: "base", years: 8, down_payment_pct: 5 };
  const offer = { ...plan, valid_until: "2026-12-31", spoken: "active" };
  const win = windowText.publicWindow({ base: [plan], offers: [
    { ...offer, status: "cancelled" }, { ...offer, valid_until: "2026-12-19" }, offer,
  ] });
  const visible = windowText.windowLines(win, new Date("2026-12-20T10:00:00Z"));
  assert.equal(visible.offers.length, 1);
  assert.equal(visible.offers[0].text, "active");
});

test("an Aliva unit keeps its live showcase offer without a confirmed window", async () => {
  const unit = { project_slug: "mountain-view-aliva--mountain-view" } as const;
  const details = await paymentDetailsFor(unit, Date.parse("2026-12-20T12:00:00Z"));
  assert.equal(details.current_offer.kind, "confirmed_offer");
  assert.equal(details.current_offer.title, showcase.projects[unit.project_slug].offer.title);
});

test("yesterday's valid_until hides an offer even within the five-minute cache", async () => {
  const project_slug = "mountain-view-aliva--mountain-view" as const;
  const project = showcase.projects[project_slug];
  const original = project.offer;
  try {
    Object.assign(project, { offer: { ...original, valid_until: "2026-12-21" } });
    const before = await paymentDetailsFor({ project_slug }, Date.parse("2026-12-21T21:59:00Z"));
    const after = await paymentDetailsFor({ project_slug }, Date.parse("2026-12-21T22:01:00Z"));
    assert.ok(before.current_offer);
    assert.equal(after?.current_offer, undefined);
  } finally {
    project.offer = original;
  }
});
