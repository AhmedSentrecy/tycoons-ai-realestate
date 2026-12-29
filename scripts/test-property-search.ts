import assert from "node:assert/strict";
import { inventoryCacheIsFresh, inventoryPageIsComplete, inventoryRequestIsCurrent, inventoryStats, loadInventory, type InventoryUnit } from "../src/lib/inventory.ts";
import {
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

  // "Sarai Villa" holds "i villa" across two words: it is a villa, not an iVilla (22 Dec 2026).
  for (const query of ["Sarai Villa", "villa in Sarai", "سراي فيلا", "فيلا في سراي", "Aldau Marassi Villa"]) {
    assert.equal(parseSearchQuery(query).unitType, "Villa", query);
  }
  for (const query of ["Sarai I-Villa", "Sarai i villa", "Sarai ivilla", "سراي آي فيلا", "عايز الآي فيلا في سراي", "بآي فيلا", "ivillas"]) {
    assert.equal(parseSearchQuery(query).unitType, "iVilla", query);
  }
  const saraiUnits = [
    fixture({ project_name: "Jadie Residence", unit_type: "I-Villa Garden", starting_price: 9_000_000 }),
    fixture({ project_name: "Sarai", unit_type: "Standalone Villa", starting_price: 25_000_000 }),
    fixture({ project_name: "Sarai", unit_type: "I-Villa", starting_price: 12_000_000 }),
  ];
  const saraiVilla = searchInventory(saraiUnits, "Sarai Villa");
  assert.equal(saraiVilla.exact[0].unit.unit_type, "Standalone Villa", "a villa in Sarai comes first");
  assert.ok(saraiVilla.exact.every((result) => result.unit.project_name === "Sarai"));
  const saraiIVilla = searchInventory(saraiUnits, "Sarai I-Villa");
  assert.deepEqual(saraiIVilla.exact.map((result) => result.unit.unit_type), ["I-Villa"], "a Sarai villa is not an iVilla");

  // "Kitchen cabinets" in the finishing holds "cabin": the apartment is not a chalet (23 Dec 2026).
  const cabinets = searchInventory(
    [
      fixture({ project_name: "Atika", unit_type: "Apartment", starting_price: 8_000_000, description: "Finishing: Fully finished + branded kitchen cabinets." }),
      fixture({ project_name: "Salt", unit_type: "Chalet", starting_price: 8_100_000 }),
      fixture({ project_name: "Hacienda", unit_type: "Cabin", starting_price: 8_200_000 }),
    ],
    "chalet 8 million",
  );
  assert.deepEqual(cabinets.exact.map((result) => result.unit.unit_type).sort(), ["Cabin", "Chalet"]);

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
  assert.ok(monthly.exact.length > 0, "Monthly-installment search should return affordable exact results");
  assert.ok(monthly.exact.every((result) => (result.paymentEstimate?.monthlyInstallment ?? Infinity) <= 100_000));

  console.log(
    `Property search tests passed: ${stats.units} units, ${stats.projects} projects, ${stats.developers} developers`,
  );
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
