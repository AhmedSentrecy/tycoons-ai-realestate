// Rules of the WhatsApp inbox review (server/wa-inbox/review.ts). Run: node --import tsx scripts/test-wa-review.ts
import assert from "node:assert/strict";
import {
  canonicalDeveloper, cleanDeveloperName, developersByProject, doubtsFor, findRaises, groupNameDeveloper, hasPlace, hasProjectName, isUnknownDeveloper, matchPhase,
  priceBand, priceDiff, projectKey, hotKind, resolveDeveloper, type ReviewContext, type Row,
} from "../server/wa-inbox/review.ts";

const developers = [
  { name: "Concrete Developments", aliases: [] },
  { name: "Madinet Masr", aliases: ["MNHD", "Madinet Nasr"] },
  { name: "La Vista Developments", aliases: ["Lavista", "La Vista"] },
  { name: "Arab Developers Holding (ADH)", aliases: [] },
];

// Developers: known names are spelled the site's way, unknown ones kept, empty ones from the group.
assert.equal(canonicalDeveloper("Concrete", developers), "Concrete Developments");
assert.equal(canonicalDeveloper("Concrete Development", developers), "Concrete Developments");
assert.equal(canonicalDeveloper("MNHD", developers), "Madinet Masr");
assert.equal(canonicalDeveloper("Lavista", developers), "La Vista Developments");
assert.equal(canonicalDeveloper("Unknown", developers), "");
for (const raw of ["Unknown", "Needs developer name", "Needs Developer", "TAI", "Tai", ""]) assert.ok(isUnknownDeveloper(raw), raw);
assert.ok(!isUnknownDeveloper("Biography Developments"));
assert.deepEqual(resolveDeveloper("Unknown", "Concrete Developments", developers), { developer: "Concrete Developments", from: "group" });
assert.deepEqual(resolveDeveloper("Concrete", "", developers), { developer: "Concrete Developments", from: "message" });
// A sales agency's group posts other developers: the message's developer wins.
assert.deepEqual(resolveDeveloper("PRE Group", "Roya Developments", developers), { developer: "PRE Group", from: "message" });
assert.deepEqual(resolveDeveloper("Needs developer name", "", developers), { developer: "", from: "unknown" });

// Group names -> developer part.
assert.equal(groupNameDeveloper("Concrete 🤝 Tai Tycoons"), "Concrete");
assert.equal(groupNameDeveloper("TAI Tycoons - Kleek 1683"), "Kleek");
assert.equal(groupNameDeveloper("Galleria / Tai Tycoons"), "Galleria");
assert.equal(groupNameDeveloper("Khaled Sabry ♦️ Tai Tycoons"), "Khaled Sabry");
assert.equal(groupNameDeveloper("NAJM &Tai Taycoons"), "NAJM");
assert.equal(groupNameDeveloper("Tai Tycoons  |  ENWAN 00203"), "ENWAN");

// Project names: same project whatever the spelling.
assert.equal(projectKey("The 101"), projectKey("101"));
assert.equal(projectKey("THE 101"), projectKey("101"));
assert.equal(projectKey("KOR New Capital"), projectKey("KOR"));
assert.equal(projectKey("Veln New Cairo"), projectKey("Veln"));
assert.equal(projectKey("GLEN"), projectKey("Glen"));
assert.notEqual(projectKey("Patterns West"), projectKey("Patterns East"));
assert.notEqual(projectKey("La Vista 6"), projectKey("La Vista 7"));
assert.equal(projectKey("Needs project name"), "");
assert.ok(!hasProjectName("Needs project name"));
assert.ok(hasProjectName("Jadie Residence"));

// Readiness.
const complete: Row = {
  id: 1, project_id: "p1", project_name: "X", developer: "Concrete Developments", unit_type: "Apartment", area_sqm: 120, starting_price: 8_000_000,
  down_payment_text: "10%", installments_text: "8 years", delivery_text: "2028", finishing: "Fully Finished",
};
const ctx = (over: Partial<ReviewContext> = {}): ReviewContext => ({
  hasProject: (row) => Boolean(row.project_id), suggested: new Set(), duplicates: {}, rejectedBefore: {},
  developersByKey: new Map(), replacedPrice: new Map(), hasArea: () => true, ...over,
});
assert.deepEqual(doubtsFor(complete, ctx()), []);
// Finishing never holds a unit back (docs/BUILD-RULES.md §4).
assert.deepEqual(doubtsFor({ ...complete, finishing: "" }, ctx()), []);
// 13 Dec 2026: no payment plan in the message is not a doubt (the unit shows its price; the project page shows the plan).
assert.deepEqual(doubtsFor({ ...complete, installments_text: "", down_payment_text: "" }, ctx()), []);
assert.deepEqual(doubtsFor(complete, { ...ctx(), planError: () => true }), ["plan_error"]);
assert.deepEqual(doubtsFor(complete, { ...ctx(), unknownType: () => true }), ["unknown_type"]);
assert.deepEqual(doubtsFor(complete, { ...ctx(), priceCheck: () => "ok", pricePerMeterOff: () => true }), ["price_per_meter"]);
// A project with phases and a unit with none: review, never automatic (one reason, not two, for the first of its type).
assert.deepEqual(doubtsFor(complete, { ...ctx(), priceCheck: () => "ok", phaseMissing: () => true }), ["no_phase"]);
assert.deepEqual(doubtsFor(complete, { ...ctx(), priceCheck: () => "first_no_phase", phaseMissing: () => true }), ["first_no_phase"]);
assert.deepEqual(doubtsFor(complete, ctx({ duplicates: { 1: [2] } })), ["duplicate"]);
assert.deepEqual(doubtsFor(complete, ctx({ replacedPrice: new Map([["1", 800_000]]) })), ["price_jump"]);
assert.deepEqual(doubtsFor(complete, ctx({ replacedPrice: new Map([["1", 7_500_000]]) })), []);
const loose: Row = { ...complete, project_id: null, project_name: "Sun Capital", developer: "Arabia Developments" };
const rows = [loose, { ...loose, id: 2, developer: "Landmark Sabbour" }];
assert.deepEqual(doubtsFor(loose, ctx({ developersByKey: developersByProject(rows) })), ["no_project", "dev_conflict"]);
assert.deepEqual(doubtsFor({ ...loose, project_name: "Needs project name", developer: "Unknown" }, ctx()), ["no_name", "dev_unknown"]);
assert.deepEqual(doubtsFor(loose, ctx({ suggested: new Set(["1"]) })), ["suggested_project"]);

// Our team's name is never part of a developer's name.
assert.equal(cleanDeveloperName("Tharaa & Tai"), "Tharaa");
assert.equal(cleanDeveloperName("Biography - TAI"), "Biography");
assert.equal(cleanDeveloperName("Maven / Tai"), "Maven");
assert.equal(cleanDeveloperName("Concrete Developments"), "Concrete Developments");
assert.equal(resolveDeveloper("Tharaa & Tai", "Tharaa Developments", developers).developer, "Tharaa Developments");
assert.equal(resolveDeveloper("Tai Tycoons", "", developers).from, "unknown");


// Price rules (Dec 2026): 10% ok, 10-20% a look, over 20% most likely wrong.
assert.equal(priceBand(priceDiff(5_400_000, 100, { price: 5_000_000, area: 100, sameUnit: true })), "ok");
assert.equal(priceBand(priceDiff(4_700_000, 100, { price: 5_000_000, area: 100, sameUnit: true })), "ok");
assert.equal(priceBand(priceDiff(4_200_000, 100, { price: 5_000_000, area: 100, sameUnit: true })), "review");
assert.equal(priceBand(priceDiff(3_500_000, 100, { price: 5_000_000, area: 100, sameUnit: true })), "suspect");
assert.equal(priceBand(priceDiff(500_000, 100, { price: 5_000_000, area: 100, sameUnit: true })), "suspect");
// Another area of the same type: price per m² (150 m² at 7.5M == 100 m² at 5M).
assert.equal(priceBand(priceDiff(7_500_000, 150, { price: 5_000_000, area: 100, sameUnit: false })), "ok");
// A phase raise: 3 types up by about 30% -> one card; 2 types are not enough without the developer's notice.
const up = (id: string, typeKey: string, diff: number) => ({ id, group: "sarai|esse", typeKey, diff });
assert.equal(findRaises([up("1", "apt|1", 0.29), up("2", "apt|2", 0.31), up("3", "duplex|3", 0.3)]).length, 1);
assert.deepEqual(findRaises([up("1", "apt|1", 0.29), up("2", "apt|2", 0.31)]), []);
assert.equal(findRaises([up("1", "apt|1", 0.29)], new Set(["sarai|esse"])).length, 1);
assert.deepEqual(findRaises([up("1", "apt|1", 0.05), up("2", "apt|2", 0.04), up("3", "duplex|3", 0.06)]), []);
// The price rule's answer becomes the unit's doubt.
assert.deepEqual(doubtsFor(complete, ctx({ priceCheck: () => "review" })), ["price_review"]);
assert.deepEqual(doubtsFor(complete, ctx({ priceCheck: () => "suspect" })), ["price_suspect"]);
assert.deepEqual(doubtsFor(complete, ctx({ priceCheck: () => "first_no_phase" })), ["first_no_phase"]);
assert.deepEqual(doubtsFor(complete, ctx({ priceCheck: () => "ok" })), []);
// Phases spelled the site's way.
assert.equal(matchPhase("esse", ["ESSE Residences", "S1"]), "ESSE Residences");
assert.equal(matchPhase("Sarai - Sheya", ["Sheya", "S1"]), "Sheya");
assert.equal(matchPhase("Zone 9", ["Sheya", "S1"]), "");

// Launches and offers are spotted by their words.
assert.equal(hotKind("طرح Zone 4 في Bungalows North Coast"), "launch");
assert.equal(hotKind("فتح الحجز المبدئي في AINAVA Mall من 50 ألف"), "launch");
assert.equal(hotKind("New launch: EOI 100,000 EGP"), "launch");
assert.equal(hotKind("خصم 30% على عدد محدود من الوحدات"), "offer");
assert.equal(hotKind("Apartment 3 bedrooms 165 m2 15.9M"), "");

// A project whose place nobody knows is not ready (15 Dec 2026: "Other" passed as an area, Vessel Avenue).
assert.ok(hasPlace({ area_group: "New Cairo", sub_area: null, location: null }));
for (const project of [
  { area_group: "Other", sub_area: "Sheraton", location: "Sheraton, Other" }, { area_group: "Other", sub_area: null, location: "Alexandria" },
  { area_group: "Other", sub_area: "Ras Sedr", location: "Ras Sedr, Other" },
]) assert.ok(hasPlace(project), JSON.stringify(project));
for (const project of [
  null, {}, { area_group: "Other", sub_area: null, location: "Other" }, { area_group: "Other", sub_area: "", location: "Not stated" }, { area_group: "Other", location: "Other, Egypt" },
  { area_group: null, location: "Somewhere" },
]) assert.ok(!hasPlace(project), JSON.stringify(project));

console.log("wa review rules: ok");
