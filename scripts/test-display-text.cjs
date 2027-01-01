"use strict";

const assert = require("node:assert/strict");
const { stripInternalNotes, arabicDisplay, arabicProse, unitsAr, projectsAr, isCommercialUnit, thisYear, pageOfThisYear } = require("../netlify/functions/_display-text.cjs");

let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks += 1; };

// Internal data-entry notes never reach a page.
const badya = "Badya Value By Years option: 10Y / 8Y / 6Y columns shown in source PDF; first payments start Mar-2026 in fetched PDFs.";
check(!/source|fetched|pdf|columns/i.test(stripInternalNotes(badya)), "source/PDF notes removed");
check(arabicDisplay("10% + 5% contract payment as shown in source") === "10% + 5% عند التعاقد", "down payment kept, provenance dropped");
check(stripInternalNotes("Detailed payment schedule available in source PDF") === "", "a note-only value becomes empty");
check(stripInternalNotes("5% DP") === "5% DP", "normal values untouched");

// Arabic payment / delivery labels.
check(arabicDisplay("Up to 10 years") === "حتى 10 سنوات", "up to N years");
check(arabicDisplay("Installments over 12 years") === "تقسيط على 12 سنة", "12 years uses singular");
check(arabicDisplay("Delivery: June 2028") === "الاستلام: يونيو 2028", "delivery with month");
// Delivery formats stored in the inventory (Nov 2026): no English left on Arabic pages.
for (const [stored, shown] of [
  ["Delivery in 4.5 years", "الاستلام خلال 4.5 سنوات"],
  ["Delivery within 3 months", "الاستلام خلال 3 شهور"],
  ["Within 2 years", "الاستلام خلال سنتين"],
  ["Delivery in 3-4 years", "الاستلام خلال 3 لـ 4 سنين"],
  ["Delivery in 2027", "الاستلام في 2027"],
  ["Varies by phase", "حسب المرحلة"],
  ["9 Months", "9 شهور"],
  ["3–12 Months", "من 3 لـ 12 شهر"],
  ["1.5 years", "سنة ونص"],
  ["2.5 Years", "سنتين ونص"],
  ["Delivery in 1 year (constructed)", "الاستلام خلال سنة (مبني)"],
  ["10% over 8 years (10% discount)", "10% على 8 سنوات (خصم 10%)"],
  ["up to 10 Years with 15% Down Payment", "حتى 10 سنوات مع مقدم 15%"],
  ["Ready To Move", "استلام فوري"],
]) check(arabicDisplay(stored) === shown, `${stored} → ${shown} (got ${arabicDisplay(stored)})`);
check(arabicDisplay("5% Down Payment") === "مقدم 5%", "down payment");
check(arabicDisplay("8 or 10 Years") === "8 أو 10 سنوات", "or");
check(arabicDisplay("10% + 5% with 1st installment + 5% with 2nd installment") === "10% + 5% مع أول قسط + 5% مع تاني قسط", "1st/2nd installment");
check(arabicDisplay("3 years, 12 quarterly installments of about 5.83%, with 35% discount") === "3 سنوات، 12 قسط ربع سنوي حوالي 5.83%، مع خصم 35%", "quarterly, of about, Arabic comma");
check(arabicProse("نؤكد آخر Availability") === "نؤكد آخر التوفر", "Availability in prose");

// Arabic counts.
check(unitsAr(1) === "وحدة واحدة" && unitsAr(2) === "وحدتين" && unitsAr(3) === "3 وحدات" && unitsAr(16) === "16 وحدة", "unit counts");
check(projectsAr(1) === "مشروع واحد" && projectsAr(2) === "مشروعين" && projectsAr(4) === "4 مشاريع" && projectsAr(27) === "27 مشروع", "project counts");

// Commercial units are kept out of home price ranges.
check(isCommercialUnit({ unit_type: "Vast Building" }) && isCommercialUnit({ unit_type: "Admin Office" }) && !isCommercialUnit({ unit_type: "Villa" }), "commercial detection");

// The year in a live price title follows the Cairo calendar; a dated year does not.
const y27 = new Date("2026-12-31T22:30:00Z"), y26 = new Date("2026-12-31T21:30:00Z");
check(thisYear("كمبوند ديستريكت 5 مراكز 2026 | District 5", "/projects/x", y27) === "كمبوند ديستريكت 5 مراكز 2027 | District 5", "new year in Cairo");
check(thisYear("كمبوند س 2026", "/projects/x", y26) === "كمبوند س 2026", "still the old year half an hour before midnight");
check(thisYear("Mountain View iCity October 2026: Prices", "/en/projects/x", y27) === "Mountain View iCity October 2027: Prices", "October the city");
for (const [text, path] of [["مشاريع استلام 2026", "/ar/areas/x"], ["Prices since December 2026", "/en/projects/x"], ["سوق العقارات 2026", "/ar/reports/x"], ["Plan 2026-2030", "/en/projects/x"], ["استلام 2030", "/projects/x"], ["استلام فوري 2026", "/projects/x"], ["استلام في 2026", "/projects/x"], ["نهاية 2026", "/projects/x"], ["delivery from 2026", "/en/projects/x"], ["Launched in 2026", "/en/projects/x"], ["Updated December 29, 2026", "/en/projects/x"], ["Updated 29 October 2026", "/en/projects/x"], ["آخر تحديث 29 أكتوبر 2026", "/projects/x"]])
  check(thisYear(text, path, y27) === text, `${text} keeps its year`);

check(thisYear("أسعار زيزينيا المستقبل 2026", "/projects/x", y27).endsWith("2027") && thisYear("كريك تاون التجمع الأول 2026", "/projects/x", y27).endsWith("2027"), "a place name that ends like a date word");
const whole = pageOfThisYear({ title: "س 2026", description: "أسعار س 2026، آخر تحديث 29 ديسمبر 2026", body: '<h2 id="p-2026">أسعار س 2026</h2><details><summary>س بكام في 2026؟</summary><p>اتطرح في 2026</p></details>', schemas: [{ "@type": "FAQPage", mainEntity: [{ name: "س بكام في 2026؟", acceptedAnswer: { text: "اتطرح في 2026" } }], dateModified: "2026-12-29" }] }, "/projects/x", y27);
check(whole.title === "س 2027" && whole.description === "أسعار س 2027، آخر تحديث 29 ديسمبر 2026", "title and description");
check(whole.body === '<h2 id="p-2026">أسعار س 2027</h2><details><summary>س بكام في 2027؟</summary><p>اتطرح في 2026</p></details>', "headings and questions, never ids or answers");
check(whole.schemas[0].mainEntity[0].name === "س بكام في 2027؟" && whole.schemas[0].mainEntity[0].acceptedAnswer.text === "اتطرح في 2026" && whole.schemas[0].dateModified === "2026-12-29", "the schema says the same");

console.log(`Display text tests passed (${checks} checks).`);
