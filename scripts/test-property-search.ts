import assert from "node:assert/strict";
import { inventoryCacheIsFresh, inventoryPageIsComplete, inventoryRequestIsCurrent, inventoryStats, loadInventory, type InventoryUnit } from "../src/lib/inventory.ts";
import {
  applyMonthlyChecks,
  parseSearchQuery,
  searchInventory,
  type RankedInventoryUnit,
  type SearchOutput,
} from "../src/lib/propertySearch.ts";
import { buildProjectWhatsAppMessage, buildUnitWhatsAppMessage } from "../src/lib/whatsapp.ts";

function fixture(overrides: Partial<InventoryUnit>): InventoryUnit {
  return {
    project_name: "Test Project",
    developer: "Test Developer",
    location: "North Coast",
    unit_type: "Chalet",
    bedrooms_text: "2 bedrooms",
    area_sqm: 110,
    starting_price: 18_000_000,
    down_payment_text: "5%",
    installments_text: "8 years",
    delivery_text: "Delivery in 2 years",
    finishing: "Fully Finished",
    availability_status: "available",
    description: "",
    image_url: "https://example.com/image.jpg",
    gallery_urls: "",
    brochure_url: "https://example.com/brochure.pdf",
    video_url: "",
    last_updated_at: "2026-07-26",
    images: ["https://example.com/image.jpg"],
    ...overrides,
  };
}

function completeMatches(output: SearchOutput): RankedInventoryUnit[] {
  return [...output.exact, ...output.alternatives.filter((item) => item.differences.length === 0)];
}

async function run() {
  const fakeNow = 1_000_000;
  assert.equal(inventoryCacheIsFresh(fakeNow + 1, fakeNow), true, "snapshot is reusable before expiry");
  assert.equal(inventoryCacheIsFresh(fakeNow, fakeNow), false, "snapshot expires exactly at its deadline");
  assert.equal(inventoryPageIsComplete(999), true);
  assert.equal(inventoryPageIsComplete(1000), false, "a full raw page must continue even if normalized rows are fewer");
  assert.equal(inventoryRequestIsCurrent(1, 2), false, "an older refresh cannot overwrite a newer snapshot");
  assert.equal(inventoryRequestIsCurrent(2, 2), true, "only the newest refresh may install its snapshot");
  const parsed = parseSearchQuery("عايز آي فيلا في التجمع 3 غرف تحت 20 مليون وتقسيط 8 سنين");
  assert.equal(parsed.unitType, "iVilla");
  assert.equal(parsed.bedrooms, 3);
  assert.equal(parsed.budgetMax, 20_000_000);
  assert.equal(parsed.installmentsYearsMin, 8);
  assert.ok(parsed.regionTerms.length > 0);

  // A project name plus a layout must not be turned into a budget.
  const glee = fixture({ project_name: "Glee", unit_type: "Hotel Apartment", bedrooms_text: "Studio", area_sqm: 38, starting_price: 3_311_700 });
  const smaller = { ...glee, area_sqm: 29, starting_price: 2_885_198 };
  const other = { ...glee, project_name: "Another Resort", description: "Opposite Glee", starting_price: 3_500_000 };
  const larger = { ...glee, area_sqm: 100, starting_price: 38_000_000 };
  const listings = [smaller, other, glee, larger, fixture({ project_name: "Elsewhere", starting_price: 38_000_000 })];
  for (const size of ["38m²", "38 m²", "38 m2", "38sqm", "38 sq m", "٣٨م٢", "٣٨ م²", "38 متر", "٣٨متر", "38 متر مربع"]) {
    const area = parseSearchQuery("Glee " + size);
    assert.deepEqual([area.areaMin, area.areaMax, area.areaTarget, area.budgetMax], [28, 48, 38, null], size);
    const matches = searchInventory(listings, "Glee hotel apartment " + size + " under 3.5m");
    assert.equal(matches.criteria.budgetMax, 3_500_000);
    assert.deepEqual(matches.exact.map(item => item.unit), [glee]);
    assert.equal(matches.projectScoped, true);
    assert.ok(matches.alternatives.every(item => item.unit.project_name === "Glee"));
  }
  assert.equal(searchInventory(listings, "Glee").exact[0].unit, smaller);
  assert.equal(searchInventory(listings, "Glee 38m²").exact[0].unit, glee);
  for (const text of ["Glee 38m", "Glee 38 m", "Glee ٣٨M"]) {
    const pending = searchInventory(listings, text);
    assert.equal(pending.totalExact + pending.totalAlternatives, 0);
    assert.equal(pending.criteria.budgetMax, null);
    const choice = pending.criteria.clarification!;
    assert.equal(choice.question, "تقصد مساحة 38 متر ولا ميزانية 38 مليون؟");
    assert.equal(parseSearchQuery(choice.areaQuery).areaTarget, 38);
    assert.equal(parseSearchQuery(choice.budgetQuery).budgetMax, 38_000_000);
    const byBudget = searchInventory(listings, choice.budgetQuery);
    assert.equal(byBudget.projectScoped, true);
    assert.equal(byBudget.exact[0].unit, larger);
    assert.ok(byBudget.alternatives.every(row => row.unit.project_name === "Glee"));
    assert.ok(byBudget.exact.every(row => row.unit.project_name === "Glee"));
  }
  for (const text of ["budget 38m", "38m EGP", "under 38M", "38 مليون", "38 million"]) {
    const money = parseSearchQuery(text);
    assert.deepEqual([money.budgetMax, money.areaMin, money.clarification], [38_000_000, null, undefined]);
  }
  assert.equal(parseSearchQuery("Glee 38m² budget 3,500,000 EGP").budgetMax, 3_500_000);
  assert.equal(parseSearchQuery("Glee 38m² تحت ٣٫٥ مليون").budgetMax, 3_500_000);
  assert.equal(parseSearchQuery("Glee 38m² مقدم 1m").budgetMax, null);
  assert.equal(parseSearchQuery("Glee 38m² مقدم 1m").downPaymentCashMax, 1_000_000);
  assert.equal(parseSearchQuery("Glee under 38m²").areaMax, 38);
  assert.equal(parseSearchQuery("Glee 38-42m²").areaMin, 38);
  assert.equal(parseSearchQuery("Glee 38-42m²").areaMax, 42);
  assert.equal(parseSearchQuery("Glee 38m under 3.5m").areaTarget, 38);

  const controlled = searchInventory(
    [
      fixture({ starting_price: 9_000_000, delivery_text: "Immediate delivery" }),
      fixture({ project_name: "Over Budget", starting_price: 18_000_000 }),
    ],
    "chalet north coast under 10 million",
  );
  assert.equal(controlled.totalExact, 1);
  assert.equal(controlled.exact[0]?.unit.starting_price, 9_000_000);
  assert.ok(
    controlled.alternatives.some((result) =>
      result.differences.some((item) => item.includes("أعلى من الميزانية")),
    ),
  );

  const message = buildUnitWhatsAppMessage(
    fixture({ project_name: "Mountain View Aliva" }),
    "آي فيلا في التجمع",
    "https://tycoons-inv.com/",
  );
  assert.match(message, /Source: unit_card/);
  assert.match(message, /Tracking ID: wa_/);
  assert.match(message, /Search request: آي فيلا في التجمع/);
  assert.match(message, /Brochure:/);

  const projectMessage = buildProjectWhatsAppMessage(
    {
      id: "aliva",
      image: "/images/project-villa.webp",
      badge: "متاح",
      type: "فيلا",
      developer: "Mountain View",
      title: "Mountain View Aliva",
      location: "Mostakbal City",
      regionSlug: "new-cairo",
      price: "57,746,382 EGP",
      priceM: 57.746382,
      beds: "3",
      area: "285 m²",
      delivery: "3 years",
    },
    "https://tycoons-inv.com/",
  );
  assert.match(projectMessage, /Source: project_card/);
  assert.match(projectMessage, /Project: Mountain View Aliva/);
  assert.match(projectMessage, /Tracking ID: wa_/);

  // Verify both sides of the budget boundary on two different unit snapshots.
  // The offered cash limit must not silently replace either listed deposit.
  const staged = fixture({ project_name: "Harbour", starting_price: 10_550_000, down_payment_text: "5% + 5% after 3 months" });
  const single = fixture({ project_name: "Island", starting_price: 10_542_560, down_payment_text: "5%" });
  const annual = fixture({ project_name: "Other", installments_text: "8 years + annual payment" });
  const shortlist = searchInventory([single, annual, staged], "شاليه قسط شهري 100 ألف ومقدم 700 ألف");
  assert.equal(shortlist.exact.length, 0);
  assert.equal(shortlist.alternatives.length, 3);
  const checked = applyMonthlyChecks(shortlist, new Map([[single, 104000], [staged, 99000]]));
  assert.deepEqual(checked.exact.map(row => row.unit), [staged]);
  assert.equal(checked.exact[0].paymentEstimate?.monthlyInstallment, 99000);
  assert.equal(checked.alternatives.find(item => item.unit === annual)?.paymentEstimate, null);
  assert.equal(shortlist.totalExact, 0, "do not mutate the cached shortlist");
  for (const invalid of [0, -10000, NaN, Infinity, 1000.2, 100001]) {
    assert.equal(applyMonthlyChecks(shortlist, new Map([[staged, invalid]])).totalExact, 0);
  }
  assert.equal(applyMonthlyChecks(shortlist, new Map([[{ ...staged }, 99000]])).totalExact, 0);
  assert.equal(applyMonthlyChecks(shortlist, new Map([[staged, 100000]])).totalExact, 1);
  assert.equal(applyMonthlyChecks(shortlist, new Map([[staged, 99000]]), new Set([staged])).totalExact, 0);
  const lowCash = searchInventory([staged], "شاليه قسط شهري 100 ألف ومقدم 500 ألف");
  assert.equal(applyMonthlyChecks(lowCash, new Map([[staged, 99000]])).totalExact, 0);
  assert.equal(searchInventory([staged], "قسط شهري 100 ألف").alternatives.length, 1);

  const units = await loadInventory(true);
  const stats = inventoryStats(units);
  assert.ok(stats.units > 100, `Expected live inventory, received ${stats.units}`);
  assert.ok(stats.projects > 50, `Expected live projects, received ${stats.projects}`);

  const aliva = searchInventory(units, "Mountain View Aliva");
  assert.ok(aliva.totalExact > 0, "Mountain View Aliva should return exact live results");
  assert.ok(aliva.exact.some((result) => /aliva/i.test(result.unit.project_name)));

  const todayArabicQueries = [
    ["رملا", "Ramla"],
    ["كريسنت ووك", "Crescent Walk"],
    ["كامبس ديستريكت 5", "Campus District 5"],
    ["ديستريكت 5", "DISTRICT 5"],
    ["سيزن", "Seazen"],
  ] as const;
  for (const [query, projectName] of todayArabicQueries) {
    const result = searchInventory(units, query);
    assert.ok(
      result.exact.some((item) => item.unit.project_name.toLowerCase() === projectName.toLowerCase()),
      `${query} should find ${projectName} as an exact result`,
    );
  }

  const crossScriptNames = [
    ["سيتي ايدج", "City Edge"],
    ["سيتي إيدج", "City Edge"],
    ["رملا", "Ramla"],
    ["كريسنت ووك", "Crescent Walk"],
    ["كامبس ديستريكت", "Campus District"],
    ["سيزن", "Seazen"],
    ["سيتي هايتس", "City Heights"],
  ] as const;
  for (const [query, name] of crossScriptNames) {
    const result = searchInventory(
      [fixture({ project_name: name, developer: "Another Company" })],
      query,
    );
    assert.equal(result.exact[0]?.unit.project_name, name, `${query} should match ${name} automatically`);
  }

  const developerSearch = searchInventory(
    [
      fixture({ project_name: "North Phase", developer: "City Edge" }),
      fixture({ project_name: "South Phase", developer: "Other Developments" }),
    ],
    "سيتي ايدج",
  );
  assert.deepEqual(developerSearch.exact.map((item) => item.unit.developer), ["City Edge"]);

  const unrelatedNames = searchInventory(
    [
      fixture({ project_name: "City Heights", developer: "Other Developments" }),
      fixture({ project_name: "Edge Residence", developer: "Other Developments" }),
    ],
    "سيتي ايدج",
  );
  assert.equal(unrelatedNames.totalExact, 0, "Partial words must not be treated as a company match");

  const residenceName = searchInventory(
    [
      fixture({ project_name: "Plato Residence" }),
      fixture({ project_name: "Chapters Residence R8" }),
    ],
    "Plato Residence",
  );
  assert.deepEqual(
    residenceName.exact.map((item) => item.unit.project_name),
    ["Plato Residence"],
    "A shared generic word such as Residence must not mark unrelated projects as exact",
  );

  const arabicResidenceName = searchInventory(
    [
      fixture({ project_name: "Plato Residence" }),
      fixture({ project_name: "Chapters Residence R8" }),
    ],
    "بلاتو ريزيدنس",
  );
  assert.deepEqual(arabicResidenceName.exact.map((item) => item.unit.project_name), ["Plato Residence"]);

  const overlappingProjectNames = searchInventory(
    [
      fixture({ project_name: "Campus District 5" }),
      fixture({ project_name: "DISTRICT 5" }),
    ],
    "كامبس ديستريكت 5",
  );
  assert.deepEqual(
    overlappingProjectNames.exact.map((item) => item.unit.project_name),
    ["Campus District 5"],
    "A longer project name must not promote its shorter suffix as an exact match",
  );

  const ivilla = completeMatches(searchInventory(units, "آي فيلا في التجمع 3 غرف"));
  assert.ok(ivilla.length > 0, "iVilla Arabic query should return complete structured matches");
  // Developers label iVillas as "iVilla", "I-Villa" or a product name (e.g. Mountain
  // View "Millennial" described as "iVilla Park-Millennial"), so check type + description.
  assert.ok(ivilla.every((result) => /i-?\s?villa/i.test(`${result.unit.unit_type} ${result.unit.description}`)), "iVilla matches must be iVilla units");

  const budget = completeMatches(searchInventory(units, "شقة تحت 7 مليون"));
  assert.ok(budget.every((result) => result.unit.starting_price <= 7_000_000));

  const naturalArabic = searchInventory(units, "شقة في التجمع تحت 10 مليون");
  assert.ok(naturalArabic.totalExact > 0, "Structured Arabic terms should not lower exact-match coverage");
  assert.ok(naturalArabic.exact.every((result) => result.unit.starting_price <= 10_000_000));

  const targetBudget = searchInventory(units, "chalet 8 million");
  assert.equal(targetBudget.criteria.budgetMode, "target");
  assert.ok(targetBudget.exact.length > 0, "A target-budget chalet query should return close chalets");
  assert.match(targetBudget.exact[0].unit.unit_type, /chalet/i);
  assert.ok(
    Math.abs(targetBudget.exact[0].unit.starting_price - 8_000_000) <=
      Math.abs(targetBudget.exact[targetBudget.exact.length - 1].unit.starting_price - 8_000_000),
    "Exact results should be ordered by distance from the requested budget",
  );
  assert.match(targetBudget.alternatives[0]?.unit.unit_type || "", /chalet/i);

  const monthly = searchInventory(units, "شاليه قسط شهري 100 ألف ومقدم 500 ألف");
  assert.equal(monthly.criteria.monthlyInstallmentMax, 100_000);
  assert.equal(monthly.criteria.downPaymentCashMax, 500_000);
  assert.equal(monthly.criteria.budgetMax, null, "Cash down must not be parsed as the total property budget");
  assert.equal(monthly.totalExact, 0, "Unverified results cannot be exact");
  assert.ok(monthly.alternatives.length > 0, "The live inventory should supply candidates for verification");
  const verified = applyMonthlyChecks(monthly, new Map(monthly.alternatives.map(({ unit }) => [unit, 100_000])));
  assert.ok(verified.exact.length > 0, "A verified amount at the limit must pass when all other criteria match");
  assert.ok(verified.exact.every((result) => (result.paymentEstimate?.monthlyInstallment ?? Infinity) <= 100_000));

  console.log(
    `Property search tests passed: ${stats.units} units, ${stats.projects} projects, ${stats.developers} developers`,
  );
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
