"use strict";

const assert = require("node:assert/strict");
const { renderProjectStatic, renderUnitStatic } = require("./lib/data-pages.cjs");
const { projectAliases, publishedProjectSlugs } = require("./lib/project-aliases.cjs");
const { indexableUnitIds } = require("../netlify/functions/_unit-indexing.cjs");
const prkProduction = require("../release/prk-vie-localized-content.production.json");

for (const lang of ["ar", "en"]) {
  const locale = prkProduction.localized_content[lang];
  assert.equal(locale.article_sections.length, 10);
  assert.equal(locale.faq.length, 6);
  const renderedText = locale.article_sections.flatMap((section) => section.blocks.flatMap((block) => {
    if (block.type === "paragraph") return [block.content.map((segment) => segment.text).join("")];
    if (block.type === "ordered_list") return block.items.map((item) => item.map((segment) => segment.text).join(""));
    return [block.text];
  })).join("\n").replace(/\s+/g, " ");
  assert.ok(renderedText.length > 5000, `${lang} full article text should be present`);
  assert.doesNotMatch(renderedText, /ExploreUpwyde|Tycoonsto compare|WhatsAppwith/);
}

const shell = `<!doctype html><html lang="ar" dir="rtl"><head><title>Home</title><meta name="description" content="home"><link rel="canonical" href="https://tycoons-inv.com/"><script type="application/ld+json">{"@type":"FAQPage"}</script></head><body><div id="root"><h1>قارن المشاريع والوحدات العقارية</h1></div><script type="module" src="/assets/app.js"></script></body></html>`;
const project = {
  id: "project-1",
  name: "Project Alpha",
  slug: "project-alpha",
  developer: "Developer One",
  location: "New Cairo",
  status: "available",
  seo_title: "Project Alpha SEO",
  seo_description: "Project Alpha description",
  seo_keywords: ["alpha", "new cairo"],
  article_sections: [{ heading: "About Alpha", paragraphs: ["Alpha only content"] }],
  faq: [{ question: "Alpha question?", answer: "Alpha answer" }],
  image_url: "https://example.com/alpha.jpg",
  gallery_urls: "",
  last_updated_at: "2026-08-03T00:00:00Z",
};
const unit = {
  id: "unit-1",
  project_id: "project-1",
  project_name: "Project Alpha",
  developer: "Developer One",
  location: "New Cairo",
  unit_type: "Apartment",
  bedrooms_text: "2 Bedrooms",
  area_sqm: 120,
  starting_price: 10000000,
  availability_status: "available",
  description: "A complete unit description with enough detail for a useful standalone search result page.",
  finishing: "Core & Shell",
  installments_text: "8 years",
  delivery_text: "3 years",
  image_url: "https://example.com/unit.jpg",
  gallery_urls: "",
  last_updated_at: "2026-08-03T00:00:00Z",
};

const projectHtml = renderProjectStatic(shell, project, [unit]);
assert.match(projectHtml, /<link rel="canonical" href="https:\/\/tycoons-inv\.com\/projects\/project-alpha">/);
assert.match(projectHtml, /hreflang="en" href="https:\/\/tycoons-inv\.com\/en\/projects\/project-alpha">/);
assert.match(projectHtml, /Project Alpha SEO/);
assert.match(projectHtml, /Alpha only content/);
assert.match(projectHtml, /"@type":"RealEstateListing"/);
assert.match(projectHtml, /"@type":"Article"/, "genuine visible editorial sections retain Article markup");
assert.doesNotMatch(projectHtml, /"@type":"Product"/, "property collection should not generate invalid merchant product markup");
assert.match(projectHtml, /"@type":"FAQPage"/);
assert.match(projectHtml, /"@type":"BreadcrumbList"/);
assert.match(projectHtml, /"@type":"ItemList"/);
assert.match(projectHtml, /"highPrice":10000000/);
assert.match(projectHtml, /"numberOfItems":1/);
assert.match(projectHtml, /اختار وحدتك واعرف خطة السداد/);
assert.doesNotMatch(projectHtml, /قارن المشاريع والوحدات العقارية/);
assert.match(projectHtml, /<script type="module" src="\/assets\/app\.js"><\/script>/);

// Project cards have the summary terms, not the unit's verified monthly and annual schedule.
const clinicPlan = { ...unit, starting_price: 7100000, down_payment_text: "10%", installments_text: "7.5 years" };
const clinicHtml = renderProjectStatic(shell, project, [clinicPlan]);
assert.match(clinicHtml, /مقدم 10% · 7\.5 سنوات/);
assert.doesNotMatch(clinicHtml, /71,000 جنيه|106,500 جنيه|القسط الشهري/);
for (const term of ["5–7 years", "up to 7.5 years", "cash", "7.5 years with annual bulk payments"]) {
  const unresolved = renderProjectStatic(shell, project, [{ ...clinicPlan, installments_text: term }]);
  assert.doesNotMatch(unresolved, /القسط الشهري/, term);
}
const plain = { ...unit, id: "22222222-2222-4222-8222-222222222222", starting_price: 10542560, down_payment_text: "5%" };
const facts = (html) => html.match(/<dl\b[^>]*>[\s\S]*?<\/dl>/)?.[0];
const summary = facts(renderProjectStatic(shell, project, [plain]));
assert.match(summary, /10,542,560 جنيه/);
assert.match(summary, /datetime="2026-08-03"/);
for (const [down, expected] of [["5%", "مقدم 5% · 8 سنوات"], ["5% + 5% after 3 months", "5% + 5% بعد 3 شهور · 8 سنوات"], ["", ""]]) {
  const html = renderProjectStatic(shell, project, [{ ...plain, down_payment_text: down, installments_text: down ? "8 years" : "" }]);
  assert.equal(facts(html), summary);
  const card = html.split('id="units"')[1].split("</details>")[0];
  assert.match(card, /120 م² · 10,542,560 جنيه/);
  assert.match(card, /href="\/units\/22222222-apartment-2-bedrooms-project-alpha"/);
  assert.match(card, /data-wa-source="project-unit"/);
  if (expected) assert.ok(card.includes(expected));
  else assert.doesNotMatch(card, /% ·|8 سنوات/);
  assert.doesNotMatch(card, /104,327|القسط الشهري|أقساط متساوية/);
}
const projectReact = require("node:fs").readFileSync(require.resolve("../src/pages/ProjectPage.tsx"), "utf8");
assert.doesNotMatch(projectReact, /monthlyUnitEstimate|monthlyInstallment|احسب القسط|اعرض المقدم والقسط/);
const { showcaseHtml } = require("../netlify/functions/_project-showcase.cjs");
const englishPlan = showcaseHtml({ slug: "the-ark-west--the-ark-development", units: [{ ...clinicPlan, installments_text: "٧٫٥ سنوات" }], lang: "en" });
assert.doesNotMatch(englishPlan, /data-term=|data-tsc-totalpct|data-tsc-cta/, "no plan calculators from marketing data");

const localizedHtml = renderProjectStatic(shell, {
  ...project,
  targeting: { localized_content: { ar: {
    h1: "Localized Alpha H1",
    seo_title: "Localized Alpha title",
    seo_description: "Localized Alpha description",
    article_sections: [{ key: "overview", heading: "Localized section", blocks: [
      { type: "paragraph", content: [{ text: "Read " }, { text: "New Cairo", href: "/ar/areas/new-cairo" }, { text: " and source", href: "https://example.com/source" }, { text: " unsafe", href: "javascript:alert(1)" }] },
      { type: "subheading", text: "Localized subheading" },
      { type: "ordered_list", items: [[{ text: "First check" }], [{ text: "Second check" }]] },
    ] }],
    faq: [{ question: "Localized question?", answer: "Localized answer." }],
  } } },
}, [unit]);
assert.match(localizedHtml, /Localized Alpha title/);
assert.match(localizedHtml, /Localized Alpha description/);
assert.match(localizedHtml, /Localized Alpha H1/);
assert.match(localizedHtml, /Localized section/);
assert.match(localizedHtml, /href="\/ar\/areas\/new-cairo"/);
// Standing rule: no external websites; an external source link renders as plain text.
assert.doesNotMatch(localizedHtml, /href="https:\/\/example\.com/);
assert.match(localizedHtml, /<h3>Localized subheading<\/h3>/);
assert.match(localizedHtml, /<ol><li>First check<\/li><li>Second check<\/li><\/ol>/);
assert.match(localizedHtml, /Localized question\?/);
assert.doesNotMatch(localizedHtml, /javascript:/);

const sibling = {
  id: "unit-sibling",
  project_id: "project-1",
  project_name: "Project Alpha",
  developer: "Developer One",
  location: "New Cairo",
  unit_type: "Apartment",
  bedrooms_text: "3 Bedrooms",
  area_sqm: 150,
  starting_price: 13000000,
  availability_status: "available",
  description: "Another unit in the same project.",
  finishing: "Fully Finished",
  installments_text: "8 years",
  delivery_text: "3 years",
  image_url: "",
  gallery_urls: "",
  last_updated_at: "2026-08-03T00:00:00Z",
};

const unitHtml = renderUnitStatic(shell, unit, project, [sibling]);
assert.match(unitHtml, /<link rel="canonical" href="https:\/\/tycoons-inv\.com\/units\/unit-1">/);
assert.match(unitHtml, /Project Alpha/);
assert.match(unitHtml, /href="\/projects\/project-alpha"/);
assert.match(unitHtml, /href="\/ar\/areas\/new-cairo"/);
assert.match(unitHtml, /href="\/ar\/developers\/developer-one"/);
assert.doesNotMatch(unitHtml, /قارن المشاريع والوحدات العقارية/);
assert.match(unitHtml, /شقة/);
assert.match(unitHtml, /بدون تشطيب/); // Core & Shell (13 Dec 2026)
assert.match(unitHtml, /"@type":"FAQPage"/);
assert.match(unitHtml, /"@type":"RealEstateListing"/);
assert.match(unitHtml, /"@type":"BreadcrumbList"/);
assert.match(unitHtml, /القاهرة الجديدة والتجمع/);
assert.match(unitHtml, /بدائل قريبة/);
assert.match(unitHtml, /href="\/units\/unit-sibling"/);
assert.match(unitHtml, /"position":2,"name":"[^"]+","item":"https:\/\/tycoons-inv\.com\/ar\/areas\/new-cairo"/);
// New Cairo apartment units go through the apartments-for-sale page (Nov 2026), so the developer is 4th.
assert.match(unitHtml, /"position":3,"name":"شقق للبيع في التجمع الخامس","item":"https:\/\/tycoons-inv\.com\/ar\/areas\/new-cairo\/apartments-for-sale"/);
assert.match(unitHtml, /"position":4,"name":"Developer One","item":"https:\/\/tycoons-inv\.com\/ar\/developers\/developer-one"/);
assert.doesNotMatch(
  unitHtml,
  /A complete unit description with enough detail for a useful standalone search result page\./,
);

// The confirmed plan and running offer reach the built page too (17 Dec 2026): it is what crawlers and the first paint read.
const paidUnit = () => renderUnitStatic(shell, unit, project, [sibling], { payment: {
  base: [{ method: "installments", years: 12, discount_pct: 0, down_payment_pct: 1.5, text: "المقدم 1.5%، وبعد شهر 1.5%، والباقي على 12 سنة" }],
  offers: [{ method: "installments", years: 13, discount_pct: 0, down_payment_pct: 1.5, valid_until: "2099-12-31", text: "عرض لحد 31 ديسمبر (13 سنة بدل 12 سنة): المقدم 1.5%، والباقي على 13 سنة" }],
} });
const paidHtml = paidUnit();
assert.match(paidHtml, /id="payment-now"/);
assert.match(paidHtml, /عرض لحد 31 ديسمبر \(13 سنة بدل 12 سنة\)<\/strong>/);
assert.equal((paidHtml.match(/إيه خطة السداد المتاحة؟/g) || []).length, 2, "one payment question, on the page and in its schema");
assert.match(paidHtml, /"text":"المقدم 1\.5%، وبعد شهر 1\.5%، والباقي على 12 سنة\. وفيه عرض/);
assert.doesNotMatch(unitHtml, /payment-now/);

const previousMode = process.env.TYCOONS_BRAIN_URL;
try {
  process.env.TYCOONS_BRAIN_URL = "http://127.0.0.1:1/offline";
  const linkedProject = renderProjectStatic(shell, { ...project, offers: [{ title_ar: "عرض ثابت", active:true }] }, [unit]);
  for (const linked of [paidUnit(), linkedProject]) {
    assert.match(linked, /Project Alpha/);
    assert.match(linked, /assets\/app\.js/);
    assert.doesNotMatch(linked, /عرض ثابت|عرض لحد 31 ديسمبر|1\.5%|payment-now|InStock|"price"|"offers"/);
    assert.ok(!linked.includes(String(unit.starting_price)));
  }
} finally {
  if (previousMode === undefined) delete process.env.TYCOONS_BRAIN_URL;
  else process.env.TYCOONS_BRAIN_URL = previousMode;
}

const unitHtmlNoSiblings = renderUnitStatic(shell, unit, project, []);
assert.doesNotMatch(unitHtmlNoSiblings, /بدائل قريبة/);
assert.notEqual(unitHtml.match(/<p class="mt-5 leading-loose[^>]*>([^<]*)<\/p>/)?.[1], unitHtmlNoSiblings.match(/<p class="mt-5 leading-loose[^>]*>([^<]*)<\/p>/)?.[1]);

const duplicateUnit = { ...unit, id: "unit-2" };
const weakUnit = { ...unit, id: "unit-3", area_sqm: null };
const indexable = indexableUnitIds([unit, duplicateUnit, weakUnit]);
assert.equal(indexable.size, 1);
assert.ok(indexable.has("unit-1"));
// Same type and size, only the price differs (another floor): still one indexable page.
const pricierTwin = { ...unit, id: "unit-4", starting_price: Number(unit.starting_price) + 250000 };
assert.equal(indexableUnitIds([unit, pricierTwin]).size, 1, "units that differ only in price are near-duplicates");
const biggerUnit = { ...unit, id: "unit-5", area_sqm: Number(unit.area_sqm) + 20 };
assert.equal(indexableUnitIds([unit, biggerUnit]).size, 2, "a different size is its own page");
// Shops and clinics of one mall differ only in size: one indexable commercial page per project (Dec 2026).
const shopA = { ...unit, id: "shop-a", unit_type: "Retail", bedrooms_text: "", area_sqm: 40 };
const shopB = { ...unit, id: "shop-b", unit_type: "Retail", bedrooms_text: "", area_sqm: 55 };
const clinic = { ...unit, id: "clinic-c", unit_type: "Clinic", bedrooms_text: "", area_sqm: 70 };
assert.equal(indexableUnitIds([shopA, shopB, clinic]).size, 1, "one commercial page per project");
assert.equal(indexableUnitIds([shopA, { ...shopB, project_id: "project-2" }]).size, 2, "commercial units of two projects");
// Villas / townhouses of one project: one indexable page per family (Dec 2026); G-Villa and iVilla apart.
const villaA = { ...unit, id: "villa-a", unit_type: "Villa", bedrooms_text: "4", area_sqm: 300 };
const villaB = { ...unit, id: "villa-b", unit_type: "Standalone Villa", bedrooms_text: "5", area_sqm: 420 };
const thA = { ...unit, id: "th-a", unit_type: "Townhouse Middle", bedrooms_text: "3", area_sqm: 200 };
const thB = { ...unit, id: "th-b", unit_type: "Corner Townhouse", bedrooms_text: "4", area_sqm: 240 };
const gv = { ...unit, id: "gv", unit_type: "G-Villa", bedrooms_text: "3", area_sqm: 165 };
const iv = { ...unit, id: "iv", unit_type: "iVilla Garden", bedrooms_text: "3", area_sqm: 210 };
assert.equal(indexableUnitIds([villaA, villaB, thA, thB, gv, iv]).size, 4, "villa, townhouse, G-Villa, iVilla: one each");
// A home without a delivery date or any payment plan waits in noindex until the data is complete.
assert.equal(indexableUnitIds([{ ...unit, delivery_text: "" }]).size, 0, "no delivery date: noindex");
assert.equal(indexableUnitIds([{ ...unit, installments_text: "", down_payment_text: "" }]).size, 0, "no payment plan: noindex");
assert.equal(indexableUnitIds([{ ...unit, finishing: "" }]).size, 1, "finishing is not required (G-Villa has none)");
const weakHtml = renderUnitStatic(shell, weakUnit, project, [], { indexable: false });
assert.match(weakHtml, /<meta name="robots" content="noindex,follow">/);

const unitlessProject = {
  ...project,
  slug: "project-beta",
  name: "Project Beta",
  min_price: 5500000,
  down_payment_text: "5% down payment",
  installments_text: "8 years",
  delivery_text: "Delivery in 2 years",
};
const unitlessHtml = renderProjectStatic(shell, unitlessProject, []);
assert.match(unitlessHtml, /<link rel="canonical" href="https:\/\/tycoons-inv\.com\/projects\/project-beta">/);
assert.match(unitlessHtml, /<meta name="robots" content="noindex,follow">/);
assert.doesNotMatch(unitlessHtml, /5,500,000/);
assert.doesNotMatch(unitlessHtml, /"@type":"Offer"/);
assert.doesNotMatch(unitlessHtml, /"@type":"AggregateOffer"/);
assert.match(unitlessHtml, /مفيش وحدات متاحة مؤكدة/);
assert.doesNotMatch(unitlessHtml, /"@type":"RealEstateListing"/);

const duplicateProjects = [
  { id: "with-units", name: "One - Ninety", developer: "LMD", slug: "one-ninety--lmd" },
  { id: "empty", name: "One Ninety", developer: "LMD", slug: "one-ninety--lmd-2" },
];
const aliases = projectAliases(duplicateProjects, new Map([["with-units", [unit]]]));
assert.equal(aliases.get("one-ninety--lmd"), undefined);
assert.equal(aliases.get("one-ninety--lmd-2"), "one-ninety--lmd");
const publishedSlugs = publishedProjectSlugs(duplicateProjects, [
  { ...unit, project_id: "with-units" },
]);
assert.deepEqual([...publishedSlugs], ["one-ninety--lmd"]);
const orphanedAliasSource = {
  id: "orphaned-alias-source",
  name: "Creekview",
  developer: "Mountain View",
  slug: "creekview--mountain-view",
};
assert.deepEqual(
  [...publishedProjectSlugs([orphanedAliasSource], [{ ...unit, project_id: orphanedAliasSource.id }])],
  [orphanedAliasSource.slug],
  "a fixed alias must not suppress inventory when its canonical target is absent",
);

// A project published through its own written guide but with no units (Park Sight in the Oct 30
// 2026 audit) must not link its developer page when that developer has no project with units:
// the developer page is not published, so the link would be a 404 (audit SEO-05).
const guideWords = Array.from({ length: 560 }, (_, index) => `كلمة${index}`).join(" ");
const guideOnlyProject = {
  ...project,
  id: "guide-only",
  // A made-up slug: Park Sight itself now has a repo guide, which would replace this fixture.
  slug: "guide-only-fixture--il-cazar-developments",
  name: "Park Sight",
  developer: "IL Cazar Developments",
  targeting: { localized_content: { ar: {
    h1: "Park Sight", seo_title: "Park Sight", seo_description: "Park Sight guide",
    article_sections: [{ key: "overview", heading: "عن المشروع", blocks: [{ type: "paragraph", content: [{ text: guideWords }] }] }],
    faq: [1, 2, 3, 4].map((n) => ({ question: `سؤال ${n}؟`, answer: `إجابة ${n}.` })),
  } } },
};
const noDeveloperPage = renderProjectStatic(shell, guideOnlyProject, [], [], { projectLinks: [] });
assert.doesNotMatch(noDeveloperPage, /\/ar\/developers\/il-cazar-developments/, "no link to an unpublished developer page");
assert.match(noDeveloperPage, /IL Cazar Developments/, "the developer name still shows as text");
const withDeveloperPage = renderProjectStatic(shell, guideOnlyProject, [], [], { projectLinks: [{ id: "x", name: "Other", slug: "other--il-cazar-developments", developer: "IL Cazar Developments", location: "New Cairo", minPrice: 1, image: "" }] });
assert.match(withDeveloperPage, /href="\/ar\/developers\/il-cazar-developments"/, "link kept when another project of the developer has units");

// Top projects get an Arabic H1 (Arabic name + area, English name kept) and the URL stays (SEO-07).
const arabicH1Html = renderProjectStatic(shell, { ...project, slug: "soto-residence--dolmen", name: "SOTO RESIDENCE", seo_title: "SOTO RESIDENCE | الأسعار وخطط السداد 2026" }, [unit]);
assert.match(arabicH1Html, /<h1[^>]*>سوتو ريزيدنس القاهرة الجديدة — SOTO Residence<\/h1>/);
assert.match(arabicH1Html, /<title>سوتو ريزيدنس/);
assert.match(arabicH1Html, /<link rel="canonical" href="https:\/\/tycoons-inv\.com\/projects\/soto-residence--dolmen">/);
assert.match(arabicH1Html, /<section id="units"/);
assert.equal((arabicH1Html.match(/<h1\b/g) || []).length, 1);

console.log("Data-driven page isolation and canonical validation passed.");
