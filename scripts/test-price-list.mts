// «قايمة الأسعار»: every number is counted from the available units, a wrong-looking price waits outside, and the
// sentence follows Ahmed's limits (22 Dec 2026).
import assert from "node:assert/strict";
import { areaOf, askedArea, askedType, brokenLimits, deliveryYears, moneySpoken, priceAnswer, priceList } from "../src/lib/priceList";

const now = new Date("2026-12-24T12:00:00Z");
const unit = (project: string, location: string, type: string, size: number, price: number, extra = {}) =>
  ({ project_name: project, project_slug: project, developer: "D", location, unit_type: type, area_sqm: size, starting_price: price, delivery_text: "2 years", finishing: "Fully finished", last_updated_at: "2026-12-20", ...extra });
const units = [
  ...[17_300_000, 19_000_000, 25_000_000, 30_000_000, 40_000_000].map((price, i) => unit(`v${i}`, "New Cairo", "Villa", 300, price)),
  unit("wrong", "New Cairo", "Villa", 300, 1_730_000),                                  // a digit is missing
  unit("small", "New Cairo", "Villa", 180, 9_000_000),                                  // under 250 m2: not known to be standalone
  unit("m1", "Mostakbal City", "Standalone Villa", 300, 14_000_000, { delivery_text: "Ready to move", finishing: "Core & Shell" }),
  unit("m2", "Mostakbal City", "Standalone Villa", 320, 22_000_000, { delivery_text: "4 years" }),
  unit("s1", "New Cairo - El Shorouk", "Apartment", 100, 4_200_000),
  unit("none", "New Cairo", "Apartment", 0, 3_000_000),
];
const rows = priceList(units, now);
const cairo = rows.find((row) => row.area === "new-cairo" && row.type === "Standalone Villa")!;
assert.deepEqual([cairo.units, cairo.low.price, cairo.low.project, cairo.high.price], [5, 17_300_000, "v0", 40_000_000]);
const mostakbal = rows.find((row) => row.area === "mostakbal")!;
assert.deepEqual([mostakbal.delivery_years, mostakbal.finishing.core, mostakbal.finishing.finished], [{ from: 0, to: 4 }, 1, 1]);
assert.equal(rows.some((row) => row.area === "new-cairo" && row.type === "Apartment"), false, "El Shorouk is its own area, and a unit with no size is not counted");

const tagamo = askedArea("التجمع الخامس")!, villa = askedType("فيلا")!;
const ask = (budget: number) => priceAnswer(rows, tagamo, villa, budget);
assert.equal(ask(20e6).status, "available");
assert.equal(ask(15e6).status, "stretch", "17.3 is within 20% of 15");
// Ahmed's example: a villa for 12 million where the lowest is 17. He is told both lowest prices.
assert.equal(ask(12e6).spoken, "أقل سعر للفيلات المستقلة في التجمع دلوقتي حوالي 17.3 مليون. وفي مستقبل سيتي الفيلات المستقلة بتبدأ من حوالي 14 مليون.");
assert.equal(ask(12e6).low_project, "v0");
assert.equal(ask(0).spoken, "الفيلات المستقلة في التجمع بتبدأ من حوالي 17.3 مليون، وبتوصل لـ 40 مليون.");
assert.equal(priceAnswer(rows, askedArea("الساحل")!, villa).status, "no_units");

for (const [text, slug] of [["مستقبل سيتي", "mostakbal"], ["الشيخ زايد", "sheikh-zayed"], ["6 أكتوبر", "october"], ["العاصمة الإدارية", "new-capital"], ["العين السخنة", "sokhna"], ["راس الحكمة", "north-coast"], ["الشروق", "shorouk"]]) assert.equal(askedArea(text)?.slug, slug, text);
assert.equal(askedArea("دبي"), null);
assert.equal(areaOf("El Shorouk, New Cairo")?.slug, "shorouk");
for (const [text, type] of [["شقة 3 غرف", "Apartment"], ["تاون هاوس", "Townhouse"], ["توين", "Twin House"], ["دوبلكس بجاردن", "Garden Duplex"], ["عيادة", "Clinic"], ["iVilla", "Duplex"]]) assert.equal(askedType(text), type, text);
for (const [text, years] of [["Ready to move", 0], ["استلام فوري", 0], ["18 months", 1.5], ["3.5 years", 3.5], ["2028", 2], ["بعد 3 سنين", 3], ["", null], ["قريبا", null]] as const) assert.equal(deliveryYears(text, now), years, text);
for (const [value, said] of [[850_000, "850 ألف"], [17_300_000, "17.3 مليون"], [17_500_000, "17 مليون ونص"], [1_000_000, "مليون"], [12_000_000, "12 مليون"]] as const) assert.equal(moneySpoken(value), said);

// The limits: at the limit it may be offered, past it the limit is named.
const flat = { ...unit("a", "New Cairo", "Apartment", 165, 12_000_000), bedrooms_text: "3 Bedrooms", down_payment_text: "12%" };
const asked = { regionTerms: ["new cairo"], budgetMax: 10e6, bedrooms: 3, areaMax: 150, deliveryYearsMax: 1.5, downPaymentMax: 10, monthlyInstallmentMax: 50_000 };
assert.deepEqual(brokenLimits(flat, asked, 60_000, now), []);
assert.deepEqual(brokenLimits({ ...flat, starting_price: 12_100_000, area_sqm: 170, bedrooms_text: "2", delivery_text: "3 years", down_payment_text: "15%", location: "October" }, asked, 61_000, now),
  ["area", "price", "monthly_instalment", "down_payment", "size", "delivery", "bedrooms"]);
assert.deepEqual(brokenLimits({ ...flat, delivery_text: "", bedrooms_text: "", down_payment_text: "" }, asked, null, now), [], "a value nobody stated breaks nothing");

console.log(`✅ price list: ${rows.length} rows from ${units.length} units`);
