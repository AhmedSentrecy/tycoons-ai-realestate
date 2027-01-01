"use strict";

// /ar/price-index and the apartments pages of more areas (Dec 2026), on fixture inventory.
const assert = require("node:assert/strict");
// Live price titles carry the year we are in (Cairo).
const YEAR = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric" }).format(new Date());
const u = require("../netlify/functions/_seo-utils.cjs");

let checks = 0;
const check = (ok, message) => { assert.ok(ok, message); checks += 1; };

const P = (id, slug, developer, location) => ({ id, name: slug, slug, developer, location, image_url: "https://example.com/a.jpg" });
const projects = [
  P("a1", "nc-one", "Mountain View", "New Cairo"), P("a2", "nc-two", "SODIC", "Fifth Settlement, New Cairo"), P("a3", "nc-three", "Marakez", "New Cairo"),
  P("b1", "sz-one", "SODIC", "Sheikh Zayed"), P("b2", "sz-two", "Ora Developers", "Sheikh Zayed"), P("b3", "sz-three", "Palm Hills Developments", "Sheikh Zayed"),
  P("c1", "mc-one", "Mountain View", "Mostakbal City, New Cairo"), P("c2", "mc-two", "Madinet Masr", "Mostakbal City"),
];
let n = 0;
const U = (project_id, unit_type, beds, area_sqm, starting_price) => {
  const project = projects.find((p) => p.id === project_id);
  return { id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, project_id, project_name: project.name, developer: project.developer, location: project.location, unit_type, bedrooms_text: `${beds} Bedrooms`, area_sqm, starting_price, down_payment_text: "5%", installments_text: "8 years", delivery_text: "2029", availability_status: "available", last_updated_at: "2026-12-10T10:00:00Z", created_at: "2026-08-01T00:00:00Z" };
};
const units = [
  U("a1", "Apartment", 2, 120, 12000000), U("a1", "Apartment", 3, 160, 16800000), U("a2", "Apartment", 2, 110, 10450000), U("a2", "Apartment", 1, 70, 7000000), U("a3", "Apartment", 2, 130, 11700000),
  U("b1", "Apartment", 2, 120, 14400000), U("b1", "Apartment", 3, 170, 20400000), U("b2", "Apartment", 2, 125, 15000000), U("b3", "Apartment", 2, 118, 13000000), U("b3", "Apartment", 3, 150, 18000000),
  U("c1", "Apartment", 2, 120, 8400000), U("c1", "Apartment", 3, 150, 10500000), U("c2", "Apartment", 2, 110, 7150000), U("c2", "Apartment", 1, 75, 5000000), U("c2", "Townhouse", 3, 220, 20000000),
];
const grouped = u.groupProjects(units, projects);
const strays = [P("x1", "x-one", "Dev X", "Somewhere Unknown"), P("x2", "x-two", "Dev Y", "Somewhere Unknown"), P("x3", "x-three", "Dev Z", "Somewhere Unknown")];
const strayUnits = strays.flatMap((p, i) => [0, 1].map((k) => ({ ...units[0], id: `10000000-0000-4000-8000-00000000000${i}${k}`, project_id: p.id, project_name: p.name, location: p.location })));

// 1. Rows: median price per m², areas sorted highest first, only areas with 3+ projects.
const rows = u.priceIndexRows(grouped);
check(rows.length === 2, `two areas have 3+ projects with apartments (got ${rows.map((r) => r.area.slug).join(",")})`);
check(rows[0].area.slug === "sheikh-zayed" && rows[1].area.slug === "new-cairo", "sorted from the highest price per m²");
check(rows[0].median === 120000 && rows[1].median === 100000, `median per m² (got ${rows[0].median}, ${rows[1].median})`);
check(rows.every((row) => row.low <= row.median && row.median <= row.high), "typical range brackets the median");
check(!rows.some((row) => row.area.slug === "mostakbal-city"), "an area with 2 projects is left out");
check(!u.priceIndexRows(u.groupProjects([...units, ...strayUnits], [...projects, ...strays])).some((row) => !row.area.indexable), "unmapped locations never show as an «Other» row");

// 2. Page.
const html = u.renderPriceIndex(grouped, "ar");
check(/<link rel="canonical" href="https:\/\/tycoons-inv\.com\/ar\/price-index">/.test(html), "own canonical");
const title = html.match(/<title>([^<]*)<\/title>/)[1];
check(title.length <= 60 && /مؤشر أسعار الشقق في مصر/.test(title), `title fits and carries the search phrase (${title})`);
check(/أغلى منطقة في سعر متر الشقة دلوقتي الشيخ زايد \(120,000 جنيه للمتر\)/.test(html), "answer sentence leads with the live numbers");
check(html.includes('"@type":"Dataset"') && html.includes('"license":"https://creativecommons.org/licenses/by/4.0/"'), "Dataset schema with the reuse licence");
check(html.includes('"@type":"FAQPage"') && html.includes("سعر متر الشقة في القاهرة الجديدة والتجمع 2026 كام؟"), "FAQ answers the price per m² question per area");
check(html.includes('href="/ar/areas/sheikh-zayed"') && html.includes('href="/ar/areas/new-cairo"'), "links every area page");
check(!/\d+ وحد[ةا]/.test(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "")), "counts projects and apartments, never units");
check(html.includes('href="/ar/price-index"'), "footer links the price index");
check(u.renderPriceIndex(u.groupProjects(units.slice(0, 5), projects), "ar") === null, "fewer than 2 areas: no page");
check(/<link rel="canonical" href="https:\/\/tycoons-inv\.com\/en\/price-index">/.test(u.renderPriceIndex(grouped, "en")), "English page");

// 2b. What buyers type (Search Console, Dec 2026): the price of an apartment, not of a metre.
check(html.includes("كم سعر الشقة في مصر 2026؟"), "buyer question is on the page");
const twoBeds = units.filter((x) => x.unit_type === "Apartment" && x.bedrooms_text.startsWith("2") && ["a", "b"].includes(x.project_id[0])).map((x) => x.starting_price).sort((x, y) => x - y);
const typicalTwo = (twoBeds[Math.floor((twoBeds.length - 1) / 2)] + twoBeds[Math.ceil((twoBeds.length - 1) / 2)]) / 2;
check(html.includes(`شقة غرفتين سعرها الشائع حوالي ${new Intl.NumberFormat("en-US").format(Math.round(typicalTwo / 10000) * 10000)} جنيه وبتبدأ من ${new Intl.NumberFormat("en-US").format(twoBeds[0])}`), "2-bedroom typical and starting price come from the listed apartments");
check(html.includes("مش الإسكان الاجتماعي"), "the answer says which apartments it covers");
check(html.includes("كم سعر شقة 100 متر؟") && html.includes("ده تقدير"), "the 100 m² answer is labelled an estimate");
check(html.includes("مش بسعر مليون جنيه كامل: أقل سعر شقة عندنا 7,000,000 جنيه"), "honest answer to «شقق بمليون جنيه»");
check(html.includes("أسعار الشقق في مصر حسب عدد الغرف") && html.includes('href="/ar/reports/egypt-property-prices-2027"'), "bedrooms table and the 2027 link");

// 3. Apartments pages of more areas, linked only when live.
const zayed = u.renderApartments(grouped, "sheikh-zayed", "ar");
check(zayed && zayed.includes(`<title>شقق للبيع في الشيخ زايد ${YEAR}`), "Sheikh Zayed apartments page renders with its own title");
check(zayed.includes("<h1>شقق للبيع في الشيخ زايد</h1>") && !zayed.replace(/<footer[\s\S]*<\/footer>/, "").includes("التجمع الخامس الآن"), "no New Cairo wording on the Zayed page");
check(u.renderApartments(grouped, "mostakbal-city", "ar") === null, "an area with fewer than 5 apartments has no page");
check(u.apartmentsPageLinkAr("sheikh-zayed") === "", "before the inventory is loaded only New Cairo is linked");
const live = u.setLiveApartmentAreas(grouped);
check(live.has("sheikh-zayed") && live.has("new-cairo") && !live.has("mostakbal-city"), "live areas follow the 5-apartment rule");
check(u.apartmentsPageLinkAr("sheikh-zayed").includes("/ar/areas/sheikh-zayed/apartments-for-sale"), "a live area is linked");
const area = u.renderCollection(grouped, "area", "sheikh-zayed", "ar", []);
check(area.includes('href="/ar/areas/sheikh-zayed/apartments-for-sale"'), "the Zayed area page links its apartments page");
const nc = u.renderApartments(grouped, "new-cairo", "ar");
check(nc.includes("شقق متاحة للبيع في التجمع الخامس الآن") && nc.includes('href="/ar/areas/sheikh-zayed/apartments-for-sale"'), "New Cairo keeps its wording and links the other apartments pages");
u.setLiveApartmentAreas([]);

// 4. Small samples (Dec 2026): an area with fewer than 5 projects is marked and kept out of the
// "highest / cheapest area" answers, so 3 projects in a new area can't headline the index.
const big = (prefix, location, count, sqmPrice) => {
  const ps = Array.from({ length: count }, (_, i) => P(`${prefix}${i}`, `${prefix}-${i}`, `Dev ${prefix}${i}`, location));
  const us = ps.flatMap((p, i) => [0, 1].map((k) => ({ ...units[0], id: `20000000-0000-4000-8000-${prefix.charCodeAt(0)}${String(i).padStart(4, "0")}${k}`.slice(0, 36), project_id: p.id, project_name: p.name, developer: p.developer, location, area_sqm: 100, starting_price: sqmPrice * 100 + k * 1000 })));
  return { ps, us };
};
const nc5 = big("n", "New Cairo", 5, 80000);
const sz5 = big("z", "Sheikh Zayed", 5, 95000);
const nh3 = big("h", "New Heliopolis", 3, 150000);
const mixed = u.groupProjects([...nc5.us, ...sz5.us, ...nh3.us], [...nc5.ps, ...sz5.ps, ...nh3.ps]);
const mixedRows = u.priceIndexRows(mixed);
check(mixedRows[0].area.slug === "new-heliopolis" && mixedRows[0].small && !mixedRows[1].small, "the small area stays in the table, flagged");
const mixedHtml = u.renderPriceIndex(mixed, "ar");
check(/أغلى منطقة في سعر متر الشقة دلوقتي الشيخ زايد/.test(mixedHtml), "the headline uses areas with 5+ projects");
check(/هليوبوليس الجديدة<\/a> <small[^>]*>\(عينة صغيرة\)<\/small>/.test(mixedHtml), "the small area carries the «عينة صغيرة» mark");
check(/عينة صغيرة» ومش بتدخل في أغلى وأرخص منطقة/.test(mixedHtml), "the method explains the mark");
check(/أغلى منطقة في سعر متر الشقة دلوقتي الشيخ زايد \(120,000 جنيه للمتر\)/.test(html), "when every area is small, the table order still answers");

// Owner decision (16 Dec 2026): «متوسط» in Arabic, and the page says how it is calculated.
for (const [name, page] of [["price index", html], ["apartments", zayed], ["area", u.renderCollection(grouped, "area", "sheikh-zayed", "ar", [])], ["November report", u.renderPriceReport("new-cairo-prices-2026", "ar")]]) {
  check(!/الوسيط|وسيط سعر/.test(page), `${name}: the word «وسيط» is not used for prices`);
  check(/مش المتوسط الحسابي/.test(page), `${name}: says the average is the middle price, not the arithmetic mean`);
}

console.log(`Price index and area apartments pages: all checks passed (${checks}).`);
