// Run: node --import tsx scripts/test-wa-rules.ts
// Cases are real messages and site units from December 2026.
import assert from "node:assert/strict";
import {
  bedrooms, contentKey, describe, firstModel, isHotMessage, mainPlan, mayReadNow, priceAfterFinishing, sameArea, needsSecondRead, planFromFields, plans, pricePerMeterOutlier,
  sameUnit, staleUnits, typeByPrice, unitKey, unitLabel, unitToReplace, unitType, withinDailyCap, smallGenericVilla, type UnitType,
} from "../server/wa-inbox/rules.ts";

// ---- unit types: 465 spellings on the site become one fixed list ----
const types: Record<string, string | null> = {
  "Twin House": "Twin House", "Twinhome": "Twin House", "Twinhouse": "Twin House",
  "Town House": "Townhouse", "Townhouse Corner": "Townhouse", "Middle Townhouse": "Townhouse", "TH Middle": "Townhouse", "Townhome": "Townhouse",
  "Stand Alone": "Standalone Villa", "Standalone": "Standalone Villa", "Villa": "Standalone Villa", "Standalone Villa Type A": "Standalone Villa",
  "Typical APT": "Apartment", "Typical Apartment": "Apartment", "Apartment - York": "Apartment",
  "Garden APT": "Garden Apartment", "Apartment with Garden": "Garden Apartment", "Ground Floor Apartment With Garden": "Garden Apartment",
  "Garden DP": "Garden Duplex", "Duplex Garden": "Garden Duplex", "Typical Duplex": "Duplex",
  "I-Villa": "Duplex", "Ivilla": "Duplex", "I-Villa Roof": "Duplex", "I Villa garden": "Duplex", "Sky Villa": "Duplex",
  "Millennial": "Apartment", "Garden Millennial": "Garden Apartment",
  "Administrative": "Office", "Adminstrative": "Office", "Admin Office": "Office", "Offices": "Office",
  "Shop": "Retail", "Commercial": "Retail", "Retail Shop": "Retail", "Ground Floor Retail": "Retail",
  "Medical": "Clinic", "Admin / Clinic": "Clinic", "F&B": "F&B", "Food Court": "F&B", "Pharmacy": "Pharmacy",
  "Hotel Apartment": "Serviced Apartment", "Service Apartment": "Serviced Apartment", "Branded Apartment": "Serviced Apartment",
  "Penthouse Chalet": "Chalet", "Ground Chalet Sea View": "Chalet", "Cabins": "Cabin",
  "Studio": "Studio", "Garden Studio": "Studio", "Loft": "Loft", "Penthouse": "Penthouse",
  "Villa Type B": "Standalone Villa", "Palace": "Standalone Villa", "Mansion": "Standalone Villa", "Prime Villa": "Standalone Villa",
  "Yard Villa 4 - Middle": "Standalone Villa", "One Story SV-A": "Standalone Villa", "Grand-V": "Standalone Villa", "Millennial-V": "Standalone Villa",
  "Town Villa": "Townhouse", "Town Casa": "Townhouse", "THS Corner": "Townhouse", "Quadro": "Townhouse", "Quatro": "Townhouse", "Quad Villa": "Townhouse", "U-Villa": "Townhouse",
  "Twin Villa": "Twin House", "Twin Casa": "Twin House", "TW": "Twin House",
  "Sky Garden": "Garden Duplex", "Sky Panorama": "Penthouse", "Family House Ground": "Duplex", "Triplex": "Duplex",
  "Coconut Condos": "Chalet", "Gym": "Retail", "Showroom": "Retail", "Lab": "Clinic", "OB-GYN": "Clinic",
  "3 Bedrooms": "Apartment", "2 BR": "Apartment", "3 Bedrooms+Nanny": "Apartment", "1BD + Garden": "Garden Apartment", "3 Bedrooms Ground +N": "Garden Apartment",
  // Palm Hills building names: by price they are apartments (Badya: Quad A 2B is 99-106k per m2, apartments 107k, townhouses 119k at 191 m2).
  "Quad A 2B Typical": "Apartment", "Corner C 2B Ground": "Garden Apartment", "Trio D 3B Penthouse": "Penthouse", "Park View 2B": "Apartment", "CLEO 3B Garden": "Garden Apartment",
  "Nile Horizon 3B + N Typical": "Apartment", "Nile Rise 3B + N Duplex": "Duplex",
  "nan": null, "Type N": null, "Unit": null, "Ground Floor": null, "Roof": null, "S Building": null, "Lake House": null, "Lake Sky": null, "": null,
};
for (const [raw, expected] of Object.entries(types)) assert.equal(unitType(raw), expected, `type: ${raw}`);

// ---- Mountain View keeps its own product names; everyone else shows the fixed type ----
assert.deepEqual(unitLabel("I-Villa Garden", "Mountain View"), { type: "Duplex", name: "I-Villa Garden" });
assert.deepEqual(unitLabel("Sky Villa", "Mountain View"), { type: "Duplex", name: "Sky Villa" });
assert.deepEqual(unitLabel("Lake House", "Mountain View"), { type: "Standalone Villa", name: "Lake House" });
assert.deepEqual(unitLabel("Sky Loft", "MV"), { type: "Loft", name: "Sky Loft" });
assert.deepEqual(unitLabel("Millennial", "Mountain View"), { type: "Apartment", name: "Apartment" });
assert.deepEqual(unitLabel("Garden Millennial", "Mountain View"), { type: "Garden Apartment", name: "Garden Apartment" });
assert.deepEqual(unitLabel("Townhouse Corner", "Marakez"), { type: "Townhouse", name: "Townhouse" });
assert.deepEqual(unitLabel("Typical APT", "Madinet Masr"), { type: "Apartment", name: "Apartment" });
assert.deepEqual(unitLabel("Twinhome", "Marakez"), { type: "Twin House", name: "Twin House" });
assert.deepEqual(unitLabel("Type N", "Palm Hills Developments"), { type: null, name: "Type N" }, "no type in the name: shown as written until it is mapped");
// Madinet Masr's S-Villa keeps its name and counts as a townhouse; elsewhere "S Villa" is just a villa.
assert.deepEqual(unitLabel("S Villa A", "Madinet Masr"), { type: "Townhouse", name: "S Villa A" });
assert.deepEqual(unitLabel("S-Villa - Corner", "Madinet Nasr"), { type: "Townhouse", name: "S-Villa - Corner" });
assert.equal(unitType("S-Villa", "Other Developer"), "Standalone Villa");
assert.deepEqual(unitLabel("Typical APT", "Madinet Masr").name, "Apartment");
// Lake House is a standalone at Mountain View; at other developers the name alone does not say.
assert.equal(unitType("Lake House", "Mountain View"), "Standalone Villa");
assert.equal(unitType("Lake House", "Khaled Sabry Holding"), null, "the bare name: left for review");
assert.equal(unitType("Lake House Garden", "Khaled Sabry Holding"), "Garden Duplex");
assert.equal(unitType("Lake House Garden Units", "Khaled Sabry Holding"), "Garden Duplex");
assert.equal(unitType("Lake House Sky", "Khaled Sabry Holding"), "Duplex");
assert.equal(unitType("Lake Sky", "Khaled Sabry Holding"), "Duplex");
assert.equal(unitType("Lake House", "N Developments"), null);
assert.deepEqual(unitLabel("I-Villa Garden", "Concrete Development"), { type: "Duplex", name: "Duplex" });

// ---- an unknown name is placed by price against the same project's known types (Badya, Palm Hills) ----
const badya = [
  ...[[93, 9.2], [114, 12.2], [126, 13.4], [135, 14.8]].map(([area, m]) => ({ unit_type: "Apartment", area_sqm: area, starting_price: m * 1e6 })),
  ...[[191, 21.6], [194, 24.1], [192, 22.9]].map(([area, m]) => ({ unit_type: "Town House", area_sqm: area, starting_price: m * 1e6 })),
  ...[[180, 24.8], [364, 44], [466, 56.8]].map(([area, m]) => ({ unit_type: "Villa", area_sqm: area, starting_price: m * 1e6 })),
];
assert.equal(typeByPrice({ area_sqm: 126, starting_price: 12.5e6 }, badya), "Apartment", "Quad A 2B: priced and sized like the apartments");
assert.equal(typeByPrice({ area_sqm: 364, starting_price: 40.3e6 }, badya), "Standalone Villa", "Type X");
assert.equal(typeByPrice({ area_sqm: 190, starting_price: 22.5e6 }, badya), "Townhouse");
assert.equal(typeByPrice({ area_sqm: 126, starting_price: 40e6 }, badya), null, "nothing close: left for Ahmed");
assert.equal(typeByPrice({ area_sqm: 0, starting_price: 5e6 }, badya), null);

// ---- bedrooms ----
assert.equal(bedrooms("2.0"), "2");
assert.equal(bedrooms("2 Bedrooms"), "2");
assert.equal(bedrooms("1 Bedroom"), "1");
assert.equal(bedrooms("٣"), "3");
assert.equal(bedrooms("3 Bedrooms+Nanny"), "3 + Nanny");
assert.equal(bedrooms("3 Bedrooms + Nanny"), "3 + Nanny");
assert.equal(bedrooms("Studio"), "Studio");
assert.equal(bedrooms("66-609 m2"), "66-609 m2");

// ---- same unit within 6 m2: Marakez District 5, the 8.2M unit that stayed beside the 14.2M one ----
const oldD5 = { id: "954fb762", project_id: "d5", phase: null, unit_type: "Apartment", bedrooms_text: "2 Bedrooms", area_sqm: 125, starting_price: 8209000, last_updated_at: "2026-08-20T00:00:00Z" };
const newD5 = { project_id: "d5", phase: "", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 126, starting_price: 14216000 };
assert.equal(sameUnit(oldD5, newD5), true);
assert.equal(unitToReplace([oldD5], newD5), "954fb762");
assert.equal(sameUnit(oldD5, { ...newD5, area_sqm: 131 }), true, "6 m2 apart is the same unit");
assert.equal(sameUnit(oldD5, { ...newD5, area_sqm: 132 }), false, "7 m2 apart is another unit");
assert.equal(sameUnit(oldD5, { ...newD5, bedrooms_text: "3" }), false);
assert.equal(sameUnit(oldD5, { ...newD5, phase: "Phase 2" }), false);
assert.equal(sameUnit(oldD5, { ...newD5, project_id: "other" }), false);
assert.equal(sameUnit({ ...oldD5, area_sqm: 0 }, newD5), false, "no area, no match");
// Ramla: "Twin House" and "Twinhome" with the same area and price are one unit.
assert.equal(sameUnit({ project_id: "r", unit_type: "Twin House", bedrooms_text: "3", area_sqm: 152 }, { project_id: "r", unit_type: "Twinhome", bedrooms_text: "3.0", area_sqm: 152 }), true);
// An exact area wins over a nearer-looking neighbour, and a unit listed the same day is a sibling, not the same unit.
assert.equal(unitToReplace([{ ...oldD5, id: "a", area_sqm: 126 }, { ...oldD5, id: "b", area_sqm: 127 }], newD5), "a");
assert.equal(unitToReplace([{ ...oldD5, id: "today", area_sqm: 122 }], newD5, (unit) => unit.id === "today"), null, "68 m2 and 74 m2 posted together stay two units");
assert.equal(unitToReplace([{ ...oldD5, id: "today", area_sqm: 126 }], newD5, () => true), "today", "the very same area is the same unit even on the same day");
// The queue's duplicate key: same listing only with the exact area; phase and bedrooms may be empty.
assert.equal(unitKey(oldD5), unitKey({ ...newD5, area_sqm: 125 }));
assert.notEqual(unitKey(oldD5), unitKey(newD5));
assert.ok(unitKey({ project_id: "v", unit_type: "Standalone Villa", area_sqm: 320 }), "a villa with no bedrooms and no phase still has a key");
assert.equal(unitKey({ project_id: "v", unit_type: "", area_sqm: 320 }), "");
assert.equal(unitKey({ project_id: "v", unit_type: "Villa", area_sqm: 0 }), "");
// Two site units in range: the closer area wins; an exact tie replaces nothing.
assert.equal(unitToReplace([{ ...oldD5, id: "a", area_sqm: 122 }, { ...oldD5, id: "b", area_sqm: 127 }], newD5), "b");
assert.equal(unitToReplace([{ ...oldD5, id: "a", area_sqm: 124 }, { ...oldD5, id: "b", area_sqm: 128 }], newD5), null);

// ---- one listing told with more or less detail (16 Dec 2026): Kazumi's studio was two cards, with and without its phase ----
const card = { id: "card", project_id: "k", phase: "Phase 1", unit_type: "Studio", bedrooms_text: "Studio", area_sqm: 32, starting_price: 1700000, delivery_text: "4 years", finishing: "Fully finished", availability_status: "available", last_updated_at: "2026-12-15T00:00:00Z" };
const told = { project_id: "k", phase: null, unit_type: "Studio", bedrooms_text: "Studio", area_sqm: 32, starting_price: 1700000 };
assert.equal(unitToReplace([card], told), "card", "no phase in the message: the same card");
assert.equal(unitToReplace([card], { ...told, starting_price: 1760000 }), null, "no phase and another price: not sure, so a new card");
assert.equal(unitToReplace([card], { ...told, phase: "Phase 2" }), null, "two phases are two units");
assert.equal(unitToReplace([{ ...card, phase: null, bedrooms_text: "Not specified", unit_type: "Duplex" }], { ...told, unit_type: "Duplex", bedrooms_text: "3", starting_price: 1840000 }), "card", "bedrooms missing on one side: up to 10%");
assert.equal(unitToReplace([{ ...card, phase: null, bedrooms_text: null, unit_type: "Duplex" }], { ...told, unit_type: "Duplex", bedrooms_text: "3", starting_price: 1900000 }), null);
assert.equal(unitToReplace([{ ...card, finishing: "Core & Shell" }], { ...told, finishing: "Fully finished" }), null);
assert.equal(unitToReplace([{ ...card, delivery_text: "Ready to move" }], { ...told, delivery_text: "3 years" }), null);
assert.equal(unitToReplace([{ ...card, unit_type: "Townhouse", unit_type_raw: "Townhouse Corner" }], { ...told, unit_type: "Townhouse", unit_type_raw: "Middle Townhouse" }), null, "corner is not middle");
assert.equal(unitToReplace([{ ...card, starting_price: 1710000 }], told, () => true), null, "listed the same day with another price: two units");
// Two cards fit: the one at the same price, the newest; a card off the site never competes with one on it.
const twin = { ...card, phase: null, id: "twin", last_updated_at: "2026-12-16T00:00:00Z" };
assert.equal(unitToReplace([{ ...twin, id: "old", last_updated_at: "2026-12-01T00:00:00Z" }, twin], told), "twin");
assert.equal(unitToReplace([{ ...twin, starting_price: 1500000 }, { ...twin, id: "x", starting_price: 1400000 }], told), null);
assert.equal(unitToReplace([card, { ...twin, availability_status: "not_confirmed" }], told), "card", "the hidden copy is not brought back");
assert.equal(unitToReplace([{ ...twin, availability_status: "not_confirmed" }], told), "twin", "alone, it is");
// The exact area off the site wins over a near one on it (two units); the same price wins over a lone card at another price.
assert.equal(unitToReplace([{ ...twin, id: "near", unit_type: "Duplex", bedrooms_text: "3", area_sqm: 153 }, { ...twin, id: "off", unit_type: "Duplex", bedrooms_text: "3", area_sqm: 150, availability_status: "not_confirmed" }],
  { ...told, unit_type: "Duplex", bedrooms_text: "3", area_sqm: 150 }), "off");
assert.equal(unitToReplace([{ ...twin, id: "other", starting_price: 1450000 }, { ...card, id: "same" }], told), "same");

// ---- old unit hidden: new price per m2 is 20%+ above a unit not updated for 30+ days ----
assert.deepEqual(staleUnits([oldD5], newD5, new Date("2026-11-08T00:00:00Z")), ["954fb762"]);
assert.deepEqual(staleUnits([{ ...oldD5, last_updated_at: "2026-11-01T00:00:00Z" }], newD5, new Date("2026-11-08T00:00:00Z")), [], "updated a week ago stays");
assert.deepEqual(staleUnits([{ ...oldD5, starting_price: 12500000 }], newD5, new Date("2026-11-08T00:00:00Z")), [], "13% apart stays");
// A small cheap unit is not hidden by a big expensive one of the same type: per m2 they agree.
assert.deepEqual(staleUnits([{ ...oldD5, area_sqm: 60, starting_price: 6600000 }], { ...newD5, area_sqm: 126, starting_price: 14216000 }, new Date("2026-11-08T00:00:00Z")), []);

// Finishing: a core & shell unit is cheaper by nature, so it is never hidden by a finished price (or the reverse).
const when = new Date("2026-11-08T00:00:00Z");
assert.deepEqual(staleUnits([{ ...oldD5, finishing: "Core & Shell" }], { ...newD5, finishing: "Fully Finished" }, when), []);
assert.deepEqual(staleUnits([{ ...oldD5, finishing: "Semi Finished" }], { ...newD5, finishing: "Fully finished with ACs" }, when), []);
assert.deepEqual(staleUnits([{ ...oldD5, finishing: "" }], { ...newD5, finishing: "Fully Finished" }, when), [], "one side unstated: not compared");
assert.deepEqual(staleUnits([{ ...oldD5, finishing: "متشطبة بالكامل" }], { ...newD5, finishing: "Fully Finished" }, when), ["954fb762"]);
assert.deepEqual(staleUnits([{ ...oldD5, finishing: "طوب احمر" }], { ...newD5, finishing: "Core and shell" }, when), ["954fb762"]);

// ---- every plan kept, price = original price: Jiwar I-Villa 202 m2 (message 4196) ----
const jiwar = plans([{ down_payment_pct: 10, years: 10, discount_pct: 10 }, { down_payment_pct: 15, years: 8, discount_pct: 30 }], 12487200);
assert.deepEqual(jiwar.errors, []);
assert.deepEqual(jiwar.plans.map((plan) => [plan.down_payment_pct, plan.years, plan.discount_pct, plan.price]), [[10, 10, 10, 11238480], [15, 8, 30, 8741040]]);
// Message 10371 read the 8-year price (4,781,700) on the 10-year plan of a 6,831,000 unit: refused.
assert.deepEqual(plans([{ down_payment_pct: 10, years: 10, discount_pct: 10, price: 4781700 }], 6831000).errors, ["plan_math"]);
// The right reading of the same message passes, and a stated price without a stated discount gets its discount.
assert.deepEqual(plans([{ down_payment_pct: 10, years: 10, discount_pct: 10, price: 6147900 }, { down_payment_pct: 15, years: 8, price: 4781700 }], 6831000).plans.map((plan) => plan.discount_pct), [10, 30]);
// Capital Heights (5980): original 8,718,278; the 15% over 10 years plan carries 3% off.
assert.equal(plans([{ down_payment_pct: 15, years: 10, discount_pct: 3 }], 8718278).plans[0].price, 8456730);
// Cash is a row in the list, shown last, never the unit price.
const withCash = plans([{ kind: "cash", discount_pct: 40 }, { down_payment_pct: 5, years: 8 }], 10000000);
assert.deepEqual(withCash.plans.map((plan) => [plan.kind, plan.price]), [["installment", 10000000], ["cash", 6000000]]);
// Later payments stay with their plan.
assert.equal(plans([{ down_payment_pct: 5, years: 10, later: "5% after 3 months" }], 10570950).plans[0].later, "5% after 3 months");
assert.deepEqual(plans([{ down_payment_pct: 5, years: 0 }], 1000000).errors, ["plan_years"]);
assert.deepEqual(plans([{ down_payment_pct: 5, years: 8, price: 12000000 }], 10000000).errors, ["plan_above_original"]);
assert.deepEqual(plans([{ down_payment_pct: 5, years: 8 }], 0).errors, ["no_original_price"]);
assert.deepEqual(plans([], 5000000), { plans: [], errors: [] }, "a message with no plans is fine: the unit shows its price only");
// The two old fields follow the longest installment plan of the list, never a mix.
assert.deepEqual(mainPlan(jiwar.plans), { down_payment_text: "10%", installments_text: "10 years" });
assert.deepEqual(mainPlan(plans([{ down_payment_pct: 2.5, years: 1.5 }], 5e6).plans), { down_payment_text: "2.5%", installments_text: "18 months" });
assert.equal(mainPlan(plans([{ kind: "cash", discount_pct: 40 }], 5e6).plans), null, "cash alone is not an installment plan");
assert.equal(mainPlan([]), null);
// A reading that only has the old fields becomes one plan.
assert.deepEqual(plans(planFromFields("5%", "8 years"), 5e6).plans.map((plan) => [plan.down_payment_pct, plan.years, plan.price]), [[5, 8, 5e6]]);
assert.deepEqual(plans(planFromFields("", "١٠ سنين"), 5e6).plans.map((plan) => [plan.down_payment_pct, plan.years]), [[null, 10]]);
assert.deepEqual(planFromFields("5%", ""), []);
assert.deepEqual(plans(planFromFields("5%", "3 years | 5% after 6 months"), 5e6).plans.map((plan) => [plan.years, plan.later]), [[3, "5% after 6 months"]]);
// The same plan written twice is one row.
assert.equal(plans([{ down_payment_pct: 5, years: 8 }, { down_payment_pct: 5, years: 8 }], 5000000).plans.length, 1);

// ---- price per m2 far from the project ----
const crescent = [98419, 117156, 112105, 113036, 100022, 100024, 115178];
assert.equal(pricePerMeterOutlier(8209000, 125, [112825, 137622, 129012, 110326, 124425]), false, "65,672 vs median 124,425 is above half");
assert.equal(pricePerMeterOutlier(4000000, 125, crescent), true, "32,000 per m2 in a 112,000 project");
assert.equal(pricePerMeterOutlier(40000000, 125, crescent), true);
assert.equal(pricePerMeterOutlier(13903000, 139, crescent), false);
assert.equal(pricePerMeterOutlier(4000000, 125, [100000, 110000]), false, "too few units to judge");

// ---- repeats across groups read once (text only) ----
const a = contentKey("*بقسط شهري 39,000 امتلك شقة 3 غرف  138 متر في*\n*JIWAR Residence*\n*سعر الشقة 6,831,000*\n*Yasmin Salah / 01112833290");
const b = contentKey("بقسط شهري 39,000 امتلك شقة 3 غرف 138 متر في JIWAR Residence سعر الشقة 6,831,000 Yasmin Salah 01040034745");
assert.ok(a && a === b, "same announcement, another sender's number");
assert.notEqual(a, contentKey("*بقسط شهري 54,000 امتلك شقة 4 غرف  171 متر في*\n*JIWAR Residence*\n*سعر الشقة 9,490,500*"));
assert.equal(contentKey("For more details contact me"), "", "a short caption has no key: ten units can share it");
assert.equal(contentKey(""), "");

// ---- daily cap: ordinary messages stop at 85%, launches and offers may use the rest ----
assert.equal(withinDailyCap(3.49), true);
assert.equal(withinDailyCap(3.5), false);
assert.equal(withinDailyCap(4, "6"), true);
assert.equal(withinDailyCap(1, "abc"), true);
assert.equal(mayReadNow(2.9, 3.5, false), true);
assert.equal(mayReadNow(3.0, 3.5, false), false, "85% of 3.5 is 2.975");
assert.equal(mayReadNow(3.0, 3.5, true), true, "a launch still gets read");
assert.equal(mayReadNow(3.5, 3.5, true), false);
assert.equal(isHotMessage("🚨 NEW GARDEN cluster 65 released🚨 new launch"), true);
assert.equal(isHotMessage("عرض خاص لفترة محدودة"), true);
assert.equal(isHotMessage("شقة 3 غرف 138 متر استلام فوري"), false);

// ---- which model reads, and when the strong one re-reads ----
assert.equal(firstModel("text", "two_step"), "claude-haiku-5-5");
assert.equal(firstModel("image", "two_step"), "claude-haiku-5-5");
assert.equal(firstModel("image", "strong"), "claude-sonnet-5-5");
assert.equal(firstModel("text", "strong"), "claude-haiku-5-5");
assert.equal(firstModel("pdf", "light"), "claude-haiku-5-5");
const good = { area_sqm: 138, starting_price: 6_831_000, payment_plans: [{ kind: "installment", down_payment_pct: 10, years: 10, discount_pct: 10, price: 6_147_900, later: "" }] };
assert.equal(needsSecondRead([good], "image"), "");
assert.equal(needsSecondRead([{ ...good, payment_plans: [{ kind: "installment", down_payment_pct: 10, years: 10, discount_pct: 10, price: 4_781_700, later: "" }] }], "image"), "plan_error");
assert.equal(needsSecondRead([{ area_sqm: 138, starting_price: 683_100, payment_plans: [] }], "text"), "price_per_meter", "a digit dropped: 4,950 per m2");
assert.equal(needsSecondRead([{ area_sqm: 0, starting_price: 0, payment_plans: [] }], "image"), "nothing_read");
assert.equal(needsSecondRead([{ area_sqm: 0, starting_price: 2_944_100, payment_plans: [] }], "text"), "", "a starting-price list with no areas is what the message says");
assert.equal(needsSecondRead(Array(6).fill(good), "image"), "dense_table");
assert.equal(needsSecondRead(Array(6).fill(good), "sheet"), "", "a sheet arrives as text: no digits to misread");
assert.equal(needsSecondRead([], "image"), "");

// ---- description written from the unit's own fields ----
assert.equal(describe({ unit_type: "Apartment", bedrooms_text: "2 Bedrooms", area_sqm: 126, project_name: "DISTRICT 5", location: "South New Cairo", delivery_text: "2028", finishing: "Fully Finished" }),
  "Apartment of 126 sqm with 2 bedrooms in DISTRICT 5, South New Cairo. Finishing: Fully Finished. Delivery: 2028.");
assert.equal(describe({ unit_type: "Standalone Villa", area_sqm: 320, project_name: "Badya" }), "Standalone Villa of 320 sqm in Badya.");
assert.equal(describe({ unit_type: "Apartment", bedrooms_text: "1", area_sqm: 70, project_name: "X" }), "Apartment of 70 sqm with 1 bedroom in X.");
assert.equal(describe({ unit_type: "Apartment", bedrooms_text: "3 + Nanny", area_sqm: 160, project_name: "X" }), "Apartment of 160 sqm with 3 bedrooms + Nanny in X.");
assert.ok(describe({ unit_type: "Office", bedrooms_text: "66-609 m2", area_sqm: 66, project_name: "Campus District 5", location: "South New Cairo" }).length >= 40);

// ---- the reader's own shape: -1 for an unstated down payment, 0 years for cash ----
import { UNITS_SCHEMA } from "../server/wa-direct/prompt.ts";
const shaped = plans([{ kind: "cash", down_payment_pct: -1, years: 0, discount_pct: 35, price: 0, later: "" }, { kind: "installment", down_payment_pct: -1, years: 12, discount_pct: 0, price: 0, later: "" }], 11960000);
assert.deepEqual(shaped.errors, []);
assert.deepEqual(shaped.plans.map((plan) => [plan.kind, plan.down_payment_pct, plan.years, plan.price]), [["installment", null, 12, 11960000], ["cash", null, null, 7774000]]);
const unit = (UNITS_SCHEMA.properties.units.items as { required: string[]; properties: Record<string, unknown> });
assert.ok(unit.required.includes("payment_plans") && unit.properties.payment_plans, "the reader must return every plan");
// ---- second look on 21 days of real readings (39,743 units, 13 Dec 2026) ----
// G-Villa is the site's own product page: one spelling, never renamed to a villa.
for (const written of ["G.Villa", "g villa", "G-Villa", "G. Villa", "G Villa / Duplex"]) assert.deepEqual(unitLabel(written, "Modon Developments", 190), { type: "Duplex", name: "G-Villa" }, written);
assert.equal(unitType("Big Villa", "", 400), "Standalone Villa", "only the letter G alone is a G-Villa");
// A bare "villa"/"house" says a standalone villa only from 250 m2. Smaller, it waits once (per project):
// Sarai's 175 m2 "Villa" is an S-Villa, One Hyde Park's 205 m2 "Garden Villa" a stacked duplex, Azha's "Terrace Villa" 90 m2.
for (const [name, developer, area] of [["Villa", "Madinet Masr", 175], ["Garden Villa", "Hyde Park Developments", 205], ["Terrace Villa", "Madaar Development", 90],
  ["Loft Villa", "Code Developments", 111], ["Eden Villa", "EGYGAB Developments", 215], ["Den House", "Madinet Masr", 173], ["First-Row Villa", "IL Cazar Developments", 220]] as const) {
  assert.equal(unitType(name, developer, area), null, `${name} ${area} m2`);
  assert.equal(smallGenericVilla(name, developer, area), true, name);
}
assert.equal(unitType("Villa", "Madinet Masr", 392), "Standalone Villa", "Taj City Kinda, 392 m2");
assert.equal(unitType("Villa", "City Edge", 417), "Standalone Villa");
assert.equal(unitType("Villa", "Madinet Masr"), "Standalone Villa", "no size known: the word's usual meaning");
// Said outright, the size does not matter.
for (const name of ["Standalone Villa", "Stand Alone", "Standalone", "Palace", "Mansion", "One Storey Villa"]) assert.equal(unitType(name, "Madinet Masr", 180), "Standalone Villa", name);
assert.equal(unitType("Yard Villa", "Nations of Sky", 210), "Standalone Villa", "Ahmed: Yard Villa is a standalone");
assert.equal(unitType("The Yard Villa 4 - Middle", "Nations of Sky", 230), "Standalone Villa");
assert.equal(smallGenericVilla("Townhouse", "Madinet Masr", 175), false);
assert.equal(smallGenericVilla("Type A", "Madinet Masr", 175), false, "an unknown name is remembered per developer, as before");
// Mountain View's names are shown as written, so the size rule does not apply to it.
assert.deepEqual(unitLabel("Park Villa", "Mountain View", 230), { type: "Standalone Villa", name: "Park Villa" });
assert.deepEqual(unitLabel("IV Beach House", "Mountain View", 170), { type: "Duplex", name: "IV Beach House" });
// ...but a plain type word is not a product name, whoever writes it.
assert.deepEqual(unitLabel("townhouse", "Mountain View", 240), { type: "Townhouse", name: "Townhouse" });
assert.deepEqual(unitLabel("Twin house", "Mountain View", 300), { type: "Twin House", name: "Twin House" });
assert.deepEqual(unitLabel("VILLA", "Mountain View", 280), { type: "Standalone Villa", name: "Standalone Villa" });
assert.deepEqual(unitLabel("Garden Apartment", "Mountain View", 150), { type: "Garden Apartment", name: "Garden Apartment" });
// Rosail: "Garden Villa" is the Lake House Garden (the same 200 m2 at the same 16.0M in the sheets); "Sky Villa" its Lake House Sky.
assert.equal(unitType("Garden Villa", "Khaled Sabry Holding", 200), "Garden Duplex");
assert.equal(unitType("Garden Villa Corner", "Khaled Sabry Holding", 200), "Garden Duplex");
assert.equal(unitType("Lake House – Garden Villa", "Khaled Sabry Holding", 200), "Garden Duplex");
assert.equal(unitType("Sky Villa", "Khaled Sabry Holding", 287), "Duplex");
assert.equal(unitType("Villa", "Khaled Sabry Holding", 386), "Standalone Villa");
// Names the first list missed.
const more: Record<string, UnitType | null> = {
  "2BHK": "Apartment", "1bhk": "Apartment", "Court/Middle - Ground 2BHK": "Garden Apartment", "Town": "Townhouse", "Town Corner": "Townhouse", "TH M": "Townhouse",
  "Twin": "Twin House", "Patio Twin": "Twin House", "Twin Apartment": "Apartment", "Quattro": "Townhouse", "Quattro Villa": "Townhouse", "S-Suites": "Serviced Apartment",
  "Administration": "Office", "Kiosk": "Retail", "Hypermarket": "Retail", "Banking Complex": "Retail", "Administrative Building": "Office", "Standalone Office Building": "Office",
  "Standalone Building": null, "Whole Building": null, "Villa Twin House": "Twin House", "Townhouse Villa": "Townhouse", "Office Villa": "Office",
};
for (const [name, expected] of Object.entries(more)) assert.equal(unitType(name, "Some Developer", 180), expected, name);
// The same listing: a small bare "Villa" already on the site is updated by the townhouse (or twin, or villa) that
// replaces it, never doubled; but an apartment is not a villa, and an old price is hidden only by its very own type.
const oldVilla = { id: "old", project_id: "sarai", developer: "Madinet Masr", phase: "", unit_type: "Villa", bedrooms_text: "3", area_sqm: 175, starting_price: 20_000_000, last_updated_at: "2026-09-01T00:00:00Z" };
const newTown = { project_id: "sarai", developer: "Madinet Masr", phase: "", unit_type: "Townhouse", bedrooms_text: "3", area_sqm: 178, starting_price: 26_000_000 };
assert.equal(sameUnit(oldVilla, newTown), true);
assert.equal(unitToReplace([oldVilla], newTown), "old");
assert.equal(sameUnit(oldVilla, { ...newTown, unit_type: "Apartment" }), false);
assert.equal(sameUnit({ ...oldVilla, area_sqm: 392 }, { ...newTown, area_sqm: 392 }), false, "392 m2 is a standalone villa: not a townhouse");
assert.deepEqual(staleUnits([oldVilla], newTown, new Date("2026-12-13T10:00:00Z")), [], "a townhouse's price does not hide a bare villa");
assert.deepEqual(staleUnits([{ ...oldVilla, unit_type: "Townhouse" }], newTown, new Date("2026-12-13T10:00:00Z")), ["old"]);

// ---- the reader carries its own copy of the rules (each Edge Function is deployed from its own folder) ----
import { readFileSync } from "node:fs";
assert.equal(readFileSync("server/wa-direct/rules.ts", "utf8"), readFileSync("server/wa-inbox/rules.ts", "utf8"),
  "server/wa-direct/rules.ts must be an exact copy of server/wa-inbox/rules.ts: copy the file after every change");

// ---- the projects that ride along with a message: the group's developer only ----
import { SYSTEM_PROMPT, knownProjectsText } from "../server/wa-direct/prompt.ts";
const siteProjects = [
  { name: "DISTRICT 5", developer: "Marakez", location: "South New Cairo" }, { name: "Ramla", developer: "Marakez", location: "North Coast" },
  { name: "Jiwar Residence", developer: "Concrete Development", location: "6th Settlement, New Cairo" }, { name: "", developer: "Marakez", location: "" },
];
assert.equal(knownProjectsText(siteProjects, "Marakez"), "KNOWN PROJECTS (developer of this group: Marakez): DISTRICT 5 = South New Cairo | Ramla = North Coast");
assert.ok(knownProjectsText(siteProjects, "Concrete").includes("Jiwar Residence = 6th Settlement, New Cairo"), "a shorter spelling of the developer still finds its projects");
assert.ok(!knownProjectsText(siteProjects, "Concrete").includes("DISTRICT 5"));
assert.equal(knownProjectsText(siteProjects, ""), 'KNOWN PROJECTS (all developers, written "projects @ developer"): DISTRICT 5, Ramla @ Marakez | Jiwar Residence @ Concrete Development');
assert.ok(knownProjectsText(siteProjects, "Brand New Developer").startsWith("KNOWN PROJECTS (none on the site for Brand New Developer;"));
assert.ok(SYSTEM_PROMPT.length < 12_000, "the site's project list must not creep back into the fixed prompt");
assert.ok(!SYSTEM_PROMPT.includes("LONGEST duration") && SYSTEM_PROMPT.includes("payment_plans = EVERY payment plan"));

// ---- the price is the price after finishing (Ahmed, 13 Dec 2026) ----
// ChatGPT's reading of the Palm Hills sheet of 3 Dec (message 8467) kept the price before finishing.
assert.equal(priceAfterFinishing(7448000, "D6DC-01-0312-M, Badya-Park Views H2-2 Bed-Typical. Total with finishing EGP 9932900."), 9932900);
assert.equal(priceAfterFinishing("11162000", "Unit Total with Finishing Price: 14,353,214"), 14353214);
assert.equal(priceAfterFinishing(9173000, "Core & shell, over 10 years"), 9173000, "no total: the price stays");
assert.equal(priceAfterFinishing(23320000, "Total with finishing EGP 23320000"), 23320000, "no finishing cost: same total");
assert.equal(priceAfterFinishing(5000000, "Total with finishing EGP 500000"), 5000000, "a total below the price is not this unit's");
assert.equal(priceAfterFinishing(null, "Total with finishing EGP 9932900"), 9932900);
assert.equal(priceAfterFinishing(8000000, "السعر شامل التشطيب 9,500,000"), 9500000);
assert.ok(SYSTEM_PROMPT.includes("The price is the price AFTER finishing"));

// ---- a project found by name is linked only in the same area (Azha Ras El Hekma vs Azha Ain Sokhna) ----
assert.equal(sameArea("Ain Sokhna", "North Coast"), false);
assert.equal(sameArea("Ain Sokhna", "Ain Sokhna"), true);
assert.equal(sameArea("North Coast", "New Alamein"), true);
assert.equal(sameArea("Ain Sokhna", ""), true, "the reader gave no area");
assert.equal(sameArea("Other", "New Cairo"), true);
assert.equal(sameArea("New Capital", "New Cairo"), true, "same side of Cairo: a reading often mixes them");
assert.equal(sameArea("October", "Mostakbal City"), false, "Nyoum October vs Nyoum Mostakbal");

console.log("wa rules: all checks passed");
