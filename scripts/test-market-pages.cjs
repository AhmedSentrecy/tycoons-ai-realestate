"use strict";

// The 2026 market report and the live «مشاريع استلام 2027» page (Dec 2026).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const u = require("../netlify/functions/_seo-utils.cjs");
const m = require("../netlify/functions/_market-pages.cjs");
const f27 = require("../netlify/functions/_forecast-2027.cjs");

let checks = 0;
const check = (ok, message) => { assert.ok(ok, message); checks += 1; };
const visible = (html) => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
const titleOf = (html) => html.match(/<title>([^<]*)<\/title>/)[1].replace(/&amp;/g, "&");
const descOf = (html) => html.match(/<meta name="description" content="([^"]*)"/)[1];

// 1. Report data adds up.
const d = m.MARKET;
const sum = (rows) => rows.reduce((total, row) => total + row[2], 0);
for (const key of ["downPayment", "years", "delivery"]) check(sum(d[key]) === d.homeProjects, `${key} rows add up to all projects`);
check(d.areas.every((row) => row[4] <= row[3] && row[3] <= row[5]), "typical range brackets the median");
check(d.areas.every((row, i) => i === 0 || row[3] <= d.areas[i - 1][3]), "areas go from the highest to the cheapest");
d.rates.slice(1).forEach((row, i) => check(row[2] - d.rates[i][2] === row[1] && row[3] - d.rates[i][3] === row[1], `rate move on ${row[0]} matches the level`));

// 2. Delivery text reader.
for (const [text, want] of [["2027", "dated"], ["December 2027", "dated"], ["2027-09-30", "dated"], ["30/6/2027", "dated"], ["Q2 2027", "dated"], ["1 year", "year"], ["Delivery in 1 year", "year"], ["6 months", "year"], ["18 months", ""], ["2 years", ""], ["2028", ""], ["2027-2028", ""], ["Ready to move", ""], ["Ready to move, delivery 30/03/2027", ""], ["1 year, 2 years, 3 years or 4 years", ""], ["Starts from 3 months up to 4 years", ""], ["3–12 Months", ""], ["Within 4 years of November 2026 launch", ""], ["", ""]]) check(m.delivery2027(text) === want, `«${text}» → «${want}» (got «${m.delivery2027(text)}»)`);
for (const [text, month] of [["2027-09-30", 9], ["30/6/2027", 6], ["12-2027", 12], ["June 2027", 6], ["Q2 2027", 6], ["2027", undefined], ["31 December 2027", 12]]) check(m.deliveryPoint(text).month === month, `month of «${text}»`);

// 3. Pages on fixture inventory.
const P = (id, name, location) => ({ id, name, slug: `${name.toLowerCase()}--dev`, developer: "SODIC", location });
const projects = [P("a", "Alpha", "New Cairo"), P("b", "Beta", "Sheikh Zayed"), P("c", "Gamma", "New Cairo"), P("e", "Delta", "North Coast"), P("f", "Office", "New Cairo")];
let n = 0;
const U = (project_id, unit_type, starting_price, delivery_text) => { const x = projects.find((item) => item.id === project_id); return { id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, project_id, project_name: x.name, developer: x.developer, location: x.location, unit_type, bedrooms_text: "2 Bedrooms", area_sqm: 120, starting_price, down_payment_text: "5%", installments_text: "8 years", delivery_text, last_updated_at: "2026-12-10T10:00:00Z", created_at: "2026-08-01T00:00:00Z" }; };
const grouped = u.groupProjects([U("a", "Apartment", 4000000, "2030"), U("a", "Apartment", 6000000, "June 2027"), U("a", "Apartment", 7000000, "December 2027"), U("b", "Apartment", 5000000, "2027"), U("c", "Townhouse", 9000000, "Q3 2027"), U("e", "Chalet", 8000000, "1 year"), U("f", "Office", 1000000, "2027")], projects);
const rows = m.deliveryRows(grouped);
check(rows.dated.map((row) => row.project.name).join() === "Beta,Alpha,Gamma", "dated projects, cheapest first, no offices");
check(rows.dated[1].from === 6000000, "price is of the home delivering in 2027, not the project's cheapest");
check(rows.year.map((row) => row.project.name).join() === "Delta", "a one-year period is listed apart from written dates");
const ar = m.renderDelivery2027(grouped, "ar");
check(visible(ar).includes("من يونيو لـ ديسمبر 2027") && visible(ar).includes("الربع التالت 2027"), "delivery months in Arabic");
const maadi = [...projects, P("z", "Zeta", "Zahraa El Maadi, Cairo")];
projects.push(maadi[maadi.length - 1]);
const maadiHtml = visible(m.renderDelivery2027(u.groupProjects([U("a", "Apartment", 6000000, "2027"), U("b", "Apartment", 5000000, "2027"), { ...U("z", "Apartment", 4000000, "2027"), down_payment_text: "0%" }], projects), "ar"));
check(maadiHtml.includes("المعادي") && !maadiHtml.includes("Zahraa"), "areas are written in Arabic on the Arabic page");
check(maadiHtml.includes("من غير مقدم") && !/مقدم 0%/.test(maadiHtml), "0% is written as no down payment");
check(m.renderDelivery2027(u.groupProjects([U("a", "Apartment", 4000000, "2027")], projects), "ar") === null, "fewer than 3 projects: no page");

for (const [name, html, url] of [
  ["delivery ar", ar, "/ar/delivery-2027"], ["delivery en", m.renderDelivery2027(grouped, "en"), "/en/delivery-2027"],
  ["report ar", m.renderMarketReport("ar"), "/ar/reports/egypt-real-estate-2026"], ["report en", m.renderMarketReport("en"), "/en/reports/egypt-real-estate-2026"],
  ["forecast ar", f27.renderForecast2027("ar"), "/ar/reports/egypt-property-prices-2027"], ["forecast en", f27.renderForecast2027("en"), "/en/reports/egypt-property-prices-2027"],
]) {
  check(html.includes(`<link rel="canonical" href="https://tycoons-inv.com${url}">`), `${name}: canonical`);
  check(titleOf(html).length <= 60 && /202[67]/.test(titleOf(html)), `${name}: title fits (${titleOf(html)})`);
  check(descOf(html).length >= 100 && descOf(html).length <= 170, `${name}: description length ${descOf(html).length}`);
  check((html.match(/<h1/g) || []).length === 1 && (html.match(/"@type":"FAQPage"/g) || []).length === 1, `${name}: one H1 and one FAQPage`);
  check(/class="wa"[^>]*><svg/.test(html), `${name}: WhatsApp button has its icon`);
  check(!/undefined|NaN|\{\{/.test(visible(html)), `${name}: no broken value`);
  const links = [...html.matchAll(/<a [^>]*href="(https?:[^"]+)"/g)].map((match) => match[1]);
  check(links.every((link) => link.startsWith("https://tycoons-inv.com") || link.startsWith("https://wa.me/")), `${name}: no outside link`);
}
const text = visible(m.renderMarketReport("ar"));
check(text.includes("81,500") && text.includes("66,422") && /إعلانات السوق/.test(text) && !/عقار ?ماب|Aqarmap/i.test(m.renderMarketReport("ar") + m.renderMarketReport("en")) && /JLL/.test(text), "report shows the market figure, our figure and the sources");
check(text.includes("السعر اللي في النص بعد ترتيب الأسعار، مش المتوسط الحسابي") && !/وسيط/.test(text), "our «متوسط» says how it is calculated");
check(d.areas.every((row) => d.listings.areas[row[0]]?.[0] > 0), "every area has a market figure");
check(!/Varnda|KW Egypt|Keller|كولدويل|Nawy/i.test(text + visible(m.renderMarketReport("en"))), "no other brokerage is named");
check(!/عائد مضمون|فرصة متتعوضش|الأسعار هتزيد/.test(text + visible(ar)), "no hype and no forecast");

check(!/\d,\d{4,}/.test(m.renderMarketReport("ar").replace(/<[^>]+>/g, "")), "figures in one cell never run together for a crawler");

// The 2027 forecast: attributed, dated, no promise; the year report carries the last decision.
const forecast = visible(f27.renderForecast2027("ar"));
check(f27.FORECASTS.every((row) => forecast.includes(row[0]) && /^2026-1[12]-\d\d$/.test(row[4])), "every forecast has a name and a date");
check(forecast.includes("مش بنوعد بعائد") && !/عائد مضمون|هتكسب|الحق/.test(forecast), "no promised return and no pressure");
check(!/JLL|HC |The Board|عقارماب|Aqarmap/.test(forecast + visible(f27.renderForecast2027("en"))), "only the 2026 report names outside sources");
check(!/"@type":"Dataset"/.test(m.renderMarketReport("ar")), "outside figures are not offered as our licensed dataset");
check(Math.round(f27.example(10).price) === 5500000 && Math.round(f27.example(0).monthly) === 46875, "worked example adds up");
check(text.includes("17 ديسمبر 2026") && text.includes("28 يناير 2027") && !/اللي بعده يوم 17 ديسمبر/.test(text), "year report carries the December decision");

// A removed unit whose old URL has no project words, picked by Google as its project's canonical.
const { projectForRemovedUnit } = require("../netlify/functions/_unit-url.cjs");
const icity = { slug: "mountain-view-icity-new-cairo--mountain-view" };
check(projectForRemovedUnit([icity], "75f38058-118e-4298-bced-53ad6f76516c") === icity, "removed iCity unit goes to its project");
check(projectForRemovedUnit([icity], "00000000-0000-4000-8000-000000000001") === null && projectForRemovedUnit([], "75f38058-118e-4298-bced-53ad6f76516c") === null, "any other removed unit stays 410");

// 4. Routing and sitemap.
const toml = fs.readFileSync(path.join(__dirname, "..", "netlify.toml"), "utf8");
const sitemap = fs.readFileSync(path.join(__dirname, "..", "netlify", "functions", "sitemap.cjs"), "utf8");
for (const lang of ["ar", "en"]) check(toml.includes(`from = "/${lang}/delivery-2027"`) && sitemap.includes(`/${lang}/delivery-2027`), `${lang}: route and sitemap`);

console.log(`market pages: ${checks} checks passed`);
