// One Arabic wording for delivery, finishing, bedrooms and payment lines on every page (site review, 13 Dec 2026).
// The fixture is every distinct value the available units and their projects held that day, with how many rows had
// it: f|count|value, f = u/p (unit/project) + d/i/w/f (delivery/installments/down payment/finishing).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { arabicField as clientField } from "../src/lib/arabicFields.ts";

const require = createRequire(import.meta.url);
const { arabicDisplay } = require("../netlify/functions/_display-text.cjs");
const { arabicField: staticField } = require("./lib/data-pages.cjs");
const { fieldAr, deliveryAr, finishingAr, bedroomsAr } = require("../netlify/functions/_field-text.cjs");

const NOW = new Date("2026-12-13T12:00:00Z");
const rows = readFileSync(new URL("./fixtures/field-values-2026-12-13.txt", import.meta.url), "utf8").split("\n").filter(Boolean)
  .map((line) => { const [field, count, ...value] = line.split("|"); return { field, count: Number(count), value: value.join("|") }; });
assert.ok(rows.length > 700);

// Phase names are proper nouns and stay as written ("Elan: سنة ونص؛ Club Views: 3 سنوات").
const NAMES = /\b(Elan|Club Views|Esse|Shaya)\b/g;
const latin = (value: string) => /[A-Za-z]{2,}/.test(value.replace(NAMES, ""));
let unitRows = 0;
for (const row of rows) {
  const server = String(arabicDisplay(row.value)), built = String(staticField(row.value)), client = String(clientField(row.value));
  // 1. The three kinds of page say the same thing.
  assert.equal(built, server, `static and server pages differ for "${row.value}"`);
  assert.equal(client, server, `React and server pages differ for "${row.value}"`);
  // 2. No English and no raw data reaches a buyer.
  assert.ok(!latin(server), `English left in "${row.value}" -> "${server}"`);
  assert.ok(!/\d{4}-\d{2}-\d{2}/.test(server), `raw date left in "${row.value}" -> "${server}"`);
  if (row.field.startsWith("u")) unitRows += row.count;
}
assert.ok(unitRows > 10_000, "the fixture covers the unit rows of the day");

// 3. The wording, on the cases found in the review. The site's older wording is kept wherever it was already Arabic.
const shown = (value: string) => arabicDisplay(value);
assert.equal(shown("Immediate"), "استلام فوري");                          // IL Mondo showed «الاستلام: Immediate»
assert.equal(shown("Ready to move"), "استلام فوري");                      // was «جاهز للاستلام» on two kinds of page
assert.equal(shown("RTM"), "استلام فوري");
assert.equal(shown("Delivered June 2025"), "استلام فوري");
assert.equal(shown("2029-06-30"), "يونيو 2029");                          // the server pages showed 2029-06-30
assert.equal(shown("12/31/2030"), "ديسمبر 2030");
assert.equal(shown("30/09/2030"), "سبتمبر 2030");
assert.equal(shown("1/12/2029"), "2029", "1 December or 12 January: only the year is sure");
assert.equal(shown("12/2028 (Phase 3)"), "ديسمبر 2028 (المرحلة 3)");
assert.equal(shown("OFF PLAN - 2.5"), "الاستلام خلال سنتين ونص");
assert.equal(shown("Within 4 years of contract signing"), "الاستلام خلال 4 سنوات من التعاقد");
assert.equal(shown("Within 4 years of November 2026 launch"), "الاستلام خلال 4 سنوات من الطرح (لحد 2030)"); // Gridline Mall
assert.equal(shown("RTD & 1 year delivery across all Tatweer projects"), "استلام فوري أو خلال سنة");
assert.equal(shown("Delivery: June 2028"), "الاستلام: يونيو 2028", "older wording kept");
assert.equal(shown("Off plan"), "", "not a date: nothing is shown");
// A delivery date that has passed carries a warning, whatever the format. This month has not passed.
const PASSED = "محتاج تأكيد من المطور (الميعاد المعلن عدّى)";
assert.equal(deliveryAr("2026-05-25", NOW), PASSED);
assert.equal(deliveryAr("Delivery: September 2026", NOW), PASSED);
assert.equal(deliveryAr("30/11/2026", NOW), PASSED);
assert.equal(deliveryAr("2026-12-31", NOW), "ديسمبر 2026");
assert.equal(deliveryAr("2029-06-30", NOW), "يونيو 2029");
// A plain duration reads the same for delivery and for installments: left to the pages' own wording.
for (const plain of ["4 years", "10 Years", "18 months", "5%"]) assert.equal(fieldAr(plain, NOW), null, plain);
// Unit types and names are not delivery or finishing lines.
for (const other of ["Apartment", "Villa", "Ready Villa", "Fully Finished Apartment", "OFFICE", "Serviced Apartment", "Twin House", "47 m2", "3"]) assert.equal(fieldAr(other, NOW), null, other);

assert.equal(shown("Fully Finished"), "تشطيب كامل");                      // English on the server pages for 2,800 units
assert.equal(shown("Core & Shell"), "بدون تشطيب"); // SODIC: Core and Shell, Semi-Finished, Finished
assert.equal(shown("Core and shell"), "بدون تشطيب");
assert.equal(shown("Local Plus"), "تشطيب كامل"); // SODIC sheet, 1 Oct 2026
assert.equal(shown("Semi Finished"), "نصف تشطيب");                        // was English on the React pages
assert.equal(shown("Not Finished"), "بدون تشطيب");
assert.equal(shown("Red Brick"), "طوب أحمر");
assert.equal(shown("Flexi Finishing"), "تشطيب فليكسي (3/4 تشطيب)");
assert.equal(shown("Fully Finished with ACs and Kitchen Cabinets"), "تشطيب كامل بالتكييفات والمطبخ");
assert.equal(shown("Fully Finished without ACs & kitchen"), "تشطيب كامل من غير التكييفات والمطبخ");
assert.equal(shown("Greens: Core & Shell; Parkway: Fully Finished"), "حسب الوحدة: بدون تشطيب أو تشطيب كامل");
// Sheet codes: FF = fully finished, CS = core and shell. A code nobody can read shows nothing.
for (const code of ["AP-FFI", "FFAI-BD-D2A7", "PNC-FFA-I", "TINFF-I", "FFA I"]) assert.equal(finishingAr(code), "تشطيب كامل", code);
for (const code of ["ACSI-A-AX", "VDLC-ACS-I", "PH One-TINCS-I", "VCSIIII", "CS-OF"]) assert.equal(finishingAr(code), "بدون تشطيب", code);
assert.equal(finishingAr("ASC1"), "");
assert.equal(finishingAr("Palmet-OFII"), "", "not explained by the developer yet");
// Short Palm Hills codes are no longer blanked before display.
const { publicUnit } = require("../netlify/functions/_inventory-facts.cjs");
assert.equal(publicUnit({ finishing: "AP-FFI" }).finishing, "AP-FFI");
assert.equal(shown(publicUnit({ finishing: "CS-OF" }).finishing), "بدون تشطيب");
assert.equal(publicUnit({ finishing: "4 years" }).finishing, "", "a duration in the finishing column is still dropped");
assert.equal(finishingAr("OFFICE"), null, "OFFICE holds the letters FF but is not a finishing code");

assert.equal(bedroomsAr("3 Bedrooms"), "3 غرف نوم");
assert.equal(bedroomsAr("1 Bedrooms"), "غرفة نوم");
assert.equal(bedroomsAr("2BR"), "غرفتين نوم");
assert.equal(bedroomsAr("3 Bedrooms + Nanny"), "3 غرف نوم + غرفة ناني");
assert.equal(bedroomsAr("Not specified"), "");

// Project payment lines: data-entry notes about the source file never reach a page.
assert.equal(shown("12Y / 10Y / 8Y payment options shown in source PDF"), "12 أو 10 أو 8 سنوات");
assert.equal(clientField("Detailed payment schedule available in source PDF", "x"), "x");
assert.equal(shown("10% + 5% contract payment as shown in source"), "10% + 5% عند التعاقد");
assert.equal(shown("5â€“8 years"), shown("5–8 years"), "a dash saved in the wrong encoding");
assert.ok(!/â|€/.test(shown("5â€“8 years")));

console.log(`field text: all checks passed (${rows.length} distinct values, ${unitRows} unit rows)`);
