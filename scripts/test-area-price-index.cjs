"use strict";
// Area price index (Dec 2026): apartment prices by bedrooms, median price per m², easiest
// payment plans, counted by project; offices and shops left out; FAQ keeps one question per intent.
const assert = require("node:assert/strict");
// Live price titles carry the year we are in (Cairo).
const YEAR = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric" }).format(new Date());
const u = require("../netlify/functions/_seo-utils.cjs");

const unit = (project, type, beds, area, price, down, years) => ({
  id: `${project}-${type}-${beds}-${area}`, project_id: project, project_name: `Project ${project}`, developer: `Developer ${project}`,
  location: "Sheikh Zayed", unit_type: type, bedrooms_text: beds, area_sqm: area, starting_price: price,
  down_payment_text: down, installments_text: years, delivery_text: "2029", finishing: "Core & Shell",
  availability_status: "available", description: "x".repeat(60), last_updated_at: "2026-12-05T10:00:00Z",
});
const units = [];
for (let i = 1; i <= 4; i += 1) {
  units.push(unit(`p${i}`, "Apartment", "2 Bedrooms", 120, 5000000 + i * 1000000, `${i * 5}%`, `${6 + i} years`));
  units.push(unit(`p${i}`, "Apartment", "3 Bedrooms", 160, 9000000 + i * 1000000, "10%", "8 years"));
  units.push(unit(`p${i}`, "Retail", "", 30, 900000, "1%", "15 years"));
}
const projects = u.groupProjects(units, []);
for (const lang of ["ar", "en"]) {
  const html = u.renderCollection(projects, "area", "sheikh-zayed", lang, []);
  assert.match(html, /id="price-index"/, `${lang}: price index section`);
  const index = html.slice(html.indexOf('id="price-index"'), html.indexOf("</section>", html.indexOf('id="price-index"')));
  // 2-bedroom from 6,000,000; per m² median of 50k,58.3k,66.7k,75k,62.5k,68.75k,75k,81.25k
  assert.match(index, /6,000,000/, `${lang}: 2-bedroom starting price`);
  assert.doesNotMatch(index, /900,000/, `${lang}: shops are not in the apartment index`);
  assert.doesNotMatch(index, />1%</, `${lang}: shop payment plans are not listed`);
  assert.match(index, />5%</, `${lang}: lowest home down payment first`);
  const faq = JSON.parse(html.match(/<script type="application\/ld\+json">(\{[^<]*"FAQPage"[^<]*\})<\/script>/)[1]);
  const names = faq.mainEntity.map((q) => q.name);
  const priceQs = names.filter((q) => /أسعار الشقق|How much (?:are|does an) apartment/i.test(q));
  assert.equal(priceQs.length, 1, `${lang}: one apartment-price question (live one kept)`);
  assert.ok(/سعر متر|price per m²/i.test(names[0]), `${lang}: price-per-m² question first`);
}
const en = u.renderCollection(projects, "area", "sheikh-zayed", "en", []);
assert.match(en, new RegExp(`<title>Sheikh Zayed Compounds &amp; Prices ${YEAR} \\| Tycoons</title>`));
assert.match(en, new RegExp(`name="description" content="Sheikh Zayed apartment prices ${YEAR}: median EGP [\\d,]+/m²`));
// Too few projects with apartments: no index rather than a misleading one.
assert.equal(u.renderCollection(u.groupProjects(units.filter((x) => x.project_id === "p1"), []), "area", "sheikh-zayed", "ar", []).includes('id="price-index"'), false);
console.log("area price index tests passed");

// Developer pages get the same index (build rule: every page that groups projects).
const devProjects = u.groupProjects(units.map((x) => ({ ...x, developer: "Same Developer" })), []);
const dev = u.renderCollection(devProjects, "developer", "same-developer", "ar", []);
assert.match(dev, /id="price-index"/, "developer page: price index section");
assert.match(dev, /مؤشر أسعار مشاريع /, "developer page: index titled with the developer's projects");
// One project is enough on a developer page (its own figures), never on an area page.
const oneDev = u.groupProjects(units.filter((x) => x.project_id === "p1").map((x) => ({ ...x, developer: "Small Developer" })), []);
assert.match(u.renderCollection(oneDev, "developer", "small-developer", "ar", []), /id="price-index"/, "developer with one project: index shown");
console.log("developer price index tests passed");
assert.doesNotMatch(dev, /مشاريع مشاريع/, "developer page: no «مشاريع مشاريع»");
console.log("developer wording ok");
