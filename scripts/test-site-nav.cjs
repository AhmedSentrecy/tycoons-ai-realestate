"use strict";

// One menu and footer on every page, and the /ar/areas and /ar/developers index pages (Dec 2026).
const assert = require("node:assert/strict");
// Live price titles carry the year we are in (Cairo).
const YEAR = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric" }).format(new Date());
const NAV = require("../content/site-nav.json");
const nav = require("../netlify/functions/_site-nav.cjs");
const u = require("../netlify/functions/_seo-utils.cjs");
const { renderProjectStatic, renderUnitStatic } = require("./lib/data-pages.cjs");

let checks = 0;
const check = (ok, message) => { assert.ok(ok, message); checks += 1; };

// 1. Link file: site-relative links only (no other website anywhere on the site), no duplicates.
for (const lang of ["ar", "en"]) {
  const all = [...NAV.header[lang], ...NAV.footer[lang].flatMap((group) => group.links)];
  check(all.every((link) => /^\/[^/]/.test(link.href) || link.href === "/"), `${lang}: every link is on tycoons-inv.com`);
  check(all.every((link) => String(link.label || "").trim()), `${lang}: every link has a label`);
  for (const group of NAV.footer[lang]) {
    const hrefs = group.links.map((link) => link.href);
    check(new Set(hrefs).size === hrefs.length, `${lang}: no duplicate link in footer group ${group.title}`);
  }
}
check(NAV.header.ar.some((link) => link.href === "/ar/areas") && NAV.header.ar.some((link) => link.href === "/ar/developers"), "menu links the areas and developers index pages, not homepage anchors");
check(!JSON.stringify(NAV.header).includes("#areas") && !JSON.stringify(NAV.header).includes("#developers"), "no homepage anchors in the menu");

// 2. Fixture inventory.
const P = (id, name, slug, developer, location) => ({ id, name, slug, developer, location, image_url: "https://example.com/a.jpg" });
const projects = [
  P("p1", "Mountain View Creek View", "mountain-view-creek-view--mountain-view", "Mountain View", "New Cairo"),
  P("p2", "Solay", "solay--living-yards", "Living Yards Developments", "Golden Square, New Cairo"),
  P("p3", "Crescent Walk", "crescent-walk--marakez", "Marakez", "6th settlement, New Cairo"),
  P("p4", "One Hyde Park", "one-hyde-park--hyde-park", "Hyde Park Developments", "New Cairo"),
  P("p5", "Vye", "vye--sodic", "SODIC", "Sheikh Zayed"),
  P("p6", "Mountain View iCity October", "mv-icity-october--mountain-view", "Mountain View", "6th of October"),
  P("p7", "Monark Residence", "monark--royal", "Royal Development", "Mostakbal City, New Cairo"),
];
let n = 0;
const U = (project_id, unit_type, area_sqm, starting_price) => {
  const project = projects.find((p) => p.id === project_id);
  return { id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, project_id, project_name: project.name, developer: project.developer, location: project.location, unit_type, bedrooms_text: "2 Bedrooms", area_sqm, starting_price, down_payment_text: "5%", installments_text: "8 years", delivery_text: "2029", availability_status: "available", last_updated_at: "2026-12-01T10:00:00Z", created_at: "2026-08-01T00:00:00Z" };
};
const units = [
  U("p1", "Apartment", 120, 9000000), U("p2", "Apartment", 70, 3300000), U("p3", "Apartment", 84, 9490000),
  U("p4", "Apartment", 135, 9190000), U("p5", "Apartment", 140, 11400000), U("p6", "Apartment", 130, 8100000),
  U("p7", "Apartment", 63, 4120000),
];
const grouped = u.groupProjects(units, projects);
const internalLinks = (html, part) => {
  const scope = part === "footer" ? (html.split("<footer")[1] || "") : html;
  return new Set([...scope.matchAll(/href="(\/[^"#]*)"/g)].map((m) => m[1]));
};

// 3. Server pages: shared menu + full footer.
const area = u.renderCollection(grouped, "area", "new-cairo", "ar", []);
check(area.includes('<a href="/ar/areas" aria-current="page">المناطق</a>'), "area page: menu links /ar/areas and marks it current");
check(internalLinks(area, "footer").size >= 25, `area page: footer has 25+ links (got ${internalLinks(area, "footer").size})`);
check(area.includes('href="/ar/developers/sodic"') && area.includes('href="/ar/areas/sheikh-zayed"'), "footer links the main developers and areas");
check(/<nav class="toc"[^>]*>.*?<a href="#[^"]+">/.test(area), "area page: contents bar with section links");
const tocIds = [...(area.match(/<nav class="toc"[\s\S]*?<\/nav>/) || [""])[0].matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
check(tocIds.length >= 4 && tocIds.every((id) => area.includes(`id="${id}"`)), "every contents link points to a section on the page");
check(!/<footer[\s\S]*<h2/.test(area), "footer group titles are not headings (page outline stays the page's own)");

// 4. Index pages.
const areas = u.renderAreasIndex(grouped, "ar");
check(/<link rel="canonical" href="https:\/\/tycoons-inv\.com\/ar\/areas">/.test(areas), "areas index: own canonical (not /ar/)");
check(new RegExp(`<title>[^<]*${YEAR}[^<]*</title>`).test(areas) && (areas.match(/<title>([^<]*)<\/title>/)[1].length <= 60), "areas index: title has the year and fits 60 characters");
check(areas.includes('href="/ar/areas/new-cairo"') && areas.includes('href="/ar/areas/sheikh-zayed"') && areas.includes('href="/ar/areas/mostakbal-city"'), "areas index: links every area page");
check(areas.includes('"@type":"BreadcrumbList"') && areas.includes('"@type":"ItemList"') && areas.includes('"@type":"FAQPage"'), "areas index: breadcrumb, list and FAQ schema");
check(!/\d+ وحد[ةا]/.test(areas.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "")), "areas index: counts projects, never units");
const developers = u.renderDevelopersIndex(grouped, "ar");
check(/<link rel="canonical" href="https:\/\/tycoons-inv\.com\/ar\/developers">/.test(developers), "developers index: own canonical");
check(developers.includes('href="/ar/developers/mountain-view"') && developers.includes('href="/ar/developers/sodic"'), "developers index: links developer pages");
check(developers.includes('<a href="/ar/developers" aria-current="page">المطورين</a>'), "developers index: menu marks المطورين current");
const enAreas = u.renderAreasIndex(grouped, "en");
check(/<link rel="canonical" href="https:\/\/tycoons-inv\.com\/en\/areas">/.test(enAreas) && enAreas.includes('hreflang="ar-EG" href="https://tycoons-inv.com/ar/areas"'), "English areas index with hreflang pair");

// 5. Pre-rendered project and unit pages: same menu, visible breadcrumb, contents bar, footer.
const shell = `<!doctype html><html lang="ar" dir="rtl"><head><title>x</title></head><body><div id="root"></div></body></html>`;
const sProject = { id: "p1", name: "Creek", slug: "creek--mv", developer: "Mountain View", location: "New Cairo", status: "available", image_url: "https://example.com/a.jpg", gallery_urls: "", last_updated_at: "2026-11-01T00:00:00Z" };
const sApt = { id: "11111111-1111-4111-8111-111111111111", project_id: "p1", project_name: "Creek", developer: "Mountain View", location: "New Cairo", unit_type: "Apartment", bedrooms_text: "2 Bedrooms", area_sqm: 120, starting_price: 9000000, availability_status: "available", description: "A complete unit description with enough detail for a useful standalone search result page.", installments_text: "8 years", delivery_text: "3 years", image_url: "https://example.com/u.jpg", gallery_urls: "", last_updated_at: "2026-11-01T00:00:00Z" };
const projectHtml = renderProjectStatic(shell, sProject, [sApt]);
check(projectHtml.includes('<header class="tyh">') && projectHtml.includes('href="/ar/areas">المناطق</a>'), "project page: shared menu");
check(/<nav class="tyb"[^>]*><a href="\/">الرئيسية<\/a>.*?<a href="\/ar\/areas\/new-cairo">.*?<a href="\/ar\/developers\/mountain-view">.*?<span aria-current="page">/.test(projectHtml), "project page: visible breadcrumb home › area › developer › project");
check(projectHtml.includes('<footer class="tyf">') && internalLinks(projectHtml, "footer").size >= 25, "project page: footer with 25+ links");
check(projectHtml.includes('<nav class="toc"'), "project page: contents bar");
check(projectHtml.indexOf('<nav class="toc"') < projectHtml.indexOf("<article>"), "project page: contents bar sits before the article");
const unitHtml = renderUnitStatic(shell, sApt, sProject, []);
check(unitHtml.includes('<header class="tyh">') && unitHtml.includes('<footer class="tyf">'), "unit page: shared menu and footer");
check(unitHtml.indexOf('<header class="tyh">') < unitHtml.indexOf('aria-label="Breadcrumb"'), "unit page: breadcrumb under the menu");

// 6. withToc leaves short pages alone and never duplicates ids.
check(nav.withToc("<h2>a</h2><h2>b</h2>", "ar").toc === "", "fewer than 4 sections: no contents bar");
const t = nav.withToc('<h2 id="x">a</h2><h2>b</h2><h2>c</h2><h2>d</h2>', "ar");
check((t.body.match(/id="x"/g) || []).length === 1 && t.toc.includes('href="#x"') && t.toc.includes('href="#sec-1"'), "existing ids kept, new ones added");

// 7. Related pages (Dec 2026): other areas / developers, price index, explore-more on projects.
check(/id="related"[\s\S]*?مناطق تانية تقارنها/.test(area) && area.includes('href="/ar/areas/sheikh-zayed"') && area.includes('href="/ar/price-index"'), "area page links other areas and the price index");
const devPage = u.renderCollection(grouped, "developer", "mountain-view", "ar", []);
check(/مطورين تانيين تقارنهم/.test(devPage) && devPage.includes('href="/ar/developers/sodic"') && devPage.includes('href="/ar/developers"'), "developer page links other developers");
check(projectHtml.includes(">اكتشف أكتر</h2>") && projectHtml.includes('href="/ar/price-index"') && projectHtml.includes('href="/ar/areas/new-cairo">كل مشاريع'), "project page explore-more block");
check(u.areaFor("Al Shorouk").slug === "el-shorouk" && u.areaFor("El Shorouk").slug === "el-shorouk", "one Shorouk area");

// 8. FAQ cleanup (Dec 2026).
const unitFaq = u.finishingAnswerAr("شقة في Creek", "") + u.deliveryAnswerAr("شقة في Creek", "2029") + u.planAnswerAr("شقة في Creek", "8 سنين");
check(unitFaq.split(/\s+/).length > 40 && unitFaq.includes("الاستلام 2029") && unitFaq.includes("نظام السداد في شقة في Creek: 8 سنين."), "unit FAQ answers are full sentences");
check(projectHtml.length > 0 && !/<summary[^>]*>إيه التشطيب؟<\/summary><p[^>]*>قيد التأكيد/.test(unitHtml), "no one-line finishing answer on the unit page");
const ncFaq = [...area.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]);
check(!ncFaq.some((q) => /كام سعر شقة أو وحدة/.test(q)), "area page: no second «starting price» question");
check(ncFaq.some((q) => q === "القاهرة الجديدة والتجمع ولا مستقبل سيتي: أنهي أرخص؟") || !u.priceIndexRows(grouped).some((r) => r.area.slug === "mostakbal-city"), "area page: comparison question when both areas have an index");

// 9. New Heliopolis area and the author page (Dec 2026).
check(u.areaFor("SODIC East / New Heliopolis area").slug === "new-heliopolis" && u.areaFor("SODIC East / New Heliopolis area").indexable, "New Heliopolis is its own area");
const nh = u.renderCollection(u.groupProjects([{ ...units[0], id: "99999999-0000-4000-8000-000000000001", project_id: "nh1", project_name: "SODIC East", location: "SODIC East / New Heliopolis area" }], [{ id: "nh1", name: "SODIC East", slug: "sodic-east--sodic", developer: "SODIC", location: "SODIC East / New Heliopolis area" }]), "area", "new-heliopolis", "ar", []);
check(nh && nh.includes("بجانب الشروق"), "New Heliopolis page says it is next to El Shorouk");
const author = u.renderAuthorPage(grouped);
check(/<link rel="canonical" href="https:\/\/tycoons-inv\.com\/ar\/authors\/ahmed-mahmoud">/.test(author) && author.includes("<h1>أحمد محمود</h1>") && author.includes('"@type":"ProfilePage"'), "author page");
check(!/sentrecy/i.test(author), "the author page names only أحمد محمود");

console.log(`Site nav and index pages: all checks passed (${checks}).`);
