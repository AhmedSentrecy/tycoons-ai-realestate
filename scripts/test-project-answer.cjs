"use strict";
// Answer block under «في سطور» (_project-answer.cjs) and the rule that an area without a page is never linked.
const assert = require("node:assert/strict");
const { projectAnswer, projectAnswerHtml, ANSWER_PROJECTS } = require("../netlify/functions/_project-answer.cjs");
const { renderProjectStatic } = require("./lib/data-pages.cjs");

const now = new Date("2026-12-13T12:00:00Z");
const unit = (fields) => ({ id: "aaaaaaaa-0000-0000-0000-000000000000", last_updated_at: "2026-12-03T10:00:00Z", ...fields });
const d5 = "district-5--marakez";

// Only the projects on the list get a block.
assert.equal(projectAnswer({ slug: "taj-city--madinet-masr", nameAr: "تاج سيتي", units: [unit({ unit_type: "Apartment", bedrooms_text: "2", starting_price: 9000000 })], now }), null);
assert.ok(ANSWER_PROJECTS[d5] && ANSWER_PROJECTS["hydepark-new-cairo--hydepark-developments"]);

// The cheapest fresh 2-bedroom apartment is the example; an older cheaper one and an office are not.
const answer = projectAnswer({ slug: d5, nameAr: "ديستريكت 5", now, unitHref: (u) => `/units/${u.id.slice(0, 8)}`, units: [
  unit({ unit_type: "Apartment", bedrooms_text: "2", area_sqm: 126, starting_price: 14216000, down_payment_text: "5%", installments_text: "8 Years", finishing: "Semi Finished", delivery_text: "2026-07-14", last_updated_at: "2026-11-08T10:00:00Z" }),
  unit({ unit_type: "Apartment", bedrooms_text: "2", area_sqm: 127, starting_price: 17142000, down_payment_text: "5%", installments_text: "8 Years", finishing: "Semi Finished", delivery_text: "2026-07-14" }),
  unit({ unit_type: "Office", area_sqm: 40, starting_price: 3000000 }),
] });
assert.equal(answer.question, "بكام شقة غرفتين في كمبوند ديستريكت 5؟");
assert.match(answer.lines[0], /127 م² وسعرها 17,142,000 جنيه/);
assert.match(answer.lines[1], /5% يعني 857,100 جنيه/);
assert.match(answer.lines[1], /على 8 سنين/);
assert.match(answer.lines[2], /نصف تشطيب/);
// A written delivery date that has passed is never shown as ready.
assert.match(answer.lines[2], /يوليو 2026، والتاريخ ده عدّى/);
assert.match(answer.lines[3], /غير متاح/);
assert.equal(answer.unitHref, "/units/aaaaaaaa");

// Missing values say «غير متاح»; nothing older than 30 days is used.
const thin = projectAnswer({ slug: d5, nameAr: "ديستريكت 5", now, units: [unit({ unit_type: "Apartment", bedrooms_text: "2", starting_price: 9000000 })] });
assert.match(thin.lines[1], /المقدم: غير متاح، والتقسيط: غير متاح/);
assert.match(thin.lines[2], /التشطيب: غير متاح\. ميعاد الاستلام: غير متاح\./);
assert.equal(projectAnswer({ slug: d5, nameAr: "x", now, units: [unit({ unit_type: "Apartment", starting_price: 9000000, last_updated_at: "2026-10-01T00:00:00Z" })] }), null);

// Hyde Park links its new phase One Hyde Park; the HTML has no schema and no date.
const hp = projectAnswer({ slug: "hydepark-new-cairo--hydepark-developments", nameAr: "هايد بارك التجمع", now, units: [unit({ unit_type: "Apartment", bedrooms_text: "2", area_sqm: 112, starting_price: 9190000, down_payment_text: "5%", installments_text: "10 years", finishing: "Core & Shell", delivery_text: "2 years" })] });
const html = projectAnswerHtml(hp);
assert.match(html, /href="\/projects\/one-hyde-park--hyde-park"/);
assert.match(html, /التشطيب: بدون تشطيب/); // Core & Shell, same wording as the unit cards
assert.match(hp.question, /هايد بارك التجمع/);
assert.doesNotMatch(html, /application\/ld\+json|itemprop|Core/);
assert.doesNotMatch(html, /20\d\d-\d\d-\d\d/);

// An area without a page (free-text location) is not linked from a project page.
const shell = '<!doctype html><html><head><title>x</title></head><body><div id="root"></div></body></html>';
const project = { slug: "test-project--dev", name: "Test Project", developer: "Dev", location: "Mohamed Naguib Axis" };
const page = renderProjectStatic(shell, project, [unit({ project_id: "p", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 100, starting_price: 5000000, down_payment_text: "10%", installments_text: "6 years" })], [], {});
const pageHtml = typeof page === "string" ? page : page.html || JSON.stringify(page);
assert.doesNotMatch(pageHtml, /\/ar\/areas\/mohamed-naguib-axis/);
const known = renderProjectStatic(shell, { ...project, location: "New Cairo" }, [unit({ project_id: "p", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 100, starting_price: 5000000 })], [], {});
assert.match(typeof known === "string" ? known : known.html || JSON.stringify(known), /\/ar\/areas\/new-cairo"/);

console.log("project answer + area links: ok");
