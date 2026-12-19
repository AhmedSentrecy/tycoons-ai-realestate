"use strict";
// /offers-and-launches: live launches and offers only, each card carries its project for the lead form.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { renderLaunches } = require("../netlify/functions/_seo-utils.cjs");

const projects = [
  { id: "p1", slug: "park-sight--il-cazar-developments", name: "Park Sight", developer: "IL Cazar Developments", location: "New Cairo", units: [{ starting_price: "5200000", location: "New Cairo" }] },
  { id: "p2", slug: "talala--madinet-masr", name: "Talala", developer: "Madinet Masr", location: "Mostakbal City", units: [] },
];
const offers = [
  { project_id: "p1", kind: "launch", title_ar: "طرح Park Sight في نص ديسمبر", body_ar: "جدية حجز 50 ألف", created_at: "2026-12-03T19:00:00Z", active: true },
  { project_id: "p2", kind: "offer", title_ar: "خصم 100 ألف", valid_until: "2026-12-31", created_at: "2026-12-03T18:00:00Z", active: true },
  { project_id: "p2", kind: "offer", title_ar: "عرض منتهي", valid_until: "2026-11-29", created_at: "2026-11-28T10:00:00Z", active: true },
  { project_id: "p1", kind: "offer", title_ar: "عرض موقوف", created_at: "2026-11-28T10:00:00Z", active: false },
  { project_id: "missing", kind: "offer", title_ar: "مشروع مش موجود", created_at: "2026-11-28T10:00:00Z", active: true },
];
const html = renderLaunches(projects, offers, "2026-12-03");
assert.equal((html.match(/class="lcard"/g) || []).length, 2, "only live offers of known projects");
assert.doesNotMatch(html, /عرض منتهي|عرض موقوف|مشروع مش موجود/);
assert.match(html, /<link rel="canonical" href="https:\/\/tycoons-inv\.com\/offers-and-launches">/);
assert.match(html, /data-wa-source="launches" data-project-slug="park-sight--il-cazar-developments" data-project-name="Park Sight"/);
assert.match(html, /href="https:\/\/wa\.me\/\d+\?text=/, "interest button is a WhatsApp link (wa-track shows the lead form)");
assert.match(html, /"@type":"ItemList"/);
assert.match(html, /ساري لحد 31 ديسمبر 2026/);
assert.doesNotMatch(html, /[٠-٩]/, "western digits only");
assert.ok(html.indexOf("أحدث الطروحات العقارية الجديدة</h2>") < html.indexOf("عروض المطورين الحالية في مصر</h2>"), "launches first");
assert.match(html, /<h1>أحدث العروض والطروحات العقارية في مصر<\/h1>/);
assert.match(html, /id="summary"/, "summary table for AI answers");
assert.doesNotMatch(html, /أوفر/, "never «أوفر» (means over-price in Egypt)");
assert.match(html, /<title>أحدث العروض والطروحات العقارية في مصر/, "the title says «عقارية» (bare «طرح جديد» brings government housing)");
assert.match(html, /"@type":"FAQPage"/);

// A launch with the developer's details: numbers card on the list, full block (table + questions) on the project page.
const details = { phase_ar: "المرحلة التانية", location_ar: "R4", land_feddan: 140, down_payment_pct: 2.5, eoi: { apartment: 50000, villa: 100000, refundable: true },
  plans: [{ years: 10, discount_pct: 0 }, { years: 6, discount_pct: 16 }], units: [{ type_ar: "شقة غرفتين", area_ar: "102–124 م²", prices: { 10: 5300000, 6: 4400000 } }],
  prices_date: "2026-12-03", source: "internal note" };
const rich = renderLaunches(projects, [{ ...offers[0], details }], "2026-12-03");
assert.match(rich, /يبدأ من<\/span><b>4\.4 مليون<\/b>/, "the card shows the lowest price and its plan");
assert.match(rich, /href="\/projects\/park-sight--il-cazar-developments#launch"/);
assert.doesNotMatch(rich, /internal note/, "the source is never shown");
const { offersSectionHtml, launchFaqItems } = require("../netlify/functions/_project-offers.cjs");
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const block = offersSectionHtml([{ ...offers[0], details }], { projectName: "Park Sight", developerName: "الكازار", escapeHtml: esc });
assert.match(block, /id="launch"/);
assert.match(block, /على 10 سنين/);
assert.match(block, /<td>5\.3 مليون<\/td>/);
assert.match(block, /المطور لسه ما أعلنش ميعاده/, "unknown delivery is said, not guessed");
assert.doesNotMatch(block, /internal note/);
const faq = launchFaqItems({ ...offers[0], details }, "Park Sight", "الكازار");
assert.ok(faq.length >= 6 && faq[0].answer.includes("4.4 مليون"), "price question answered from the developer's figures");
assert.equal(launchFaqItems(offers[1], "Talala").length, 0, "no details, no launch questions");

// A connected server response cannot independently prove a marketing row or
// its embedded price table. It must stay empty until the client/Brain verifies it.
const previousBrain = process.env.TYCOONS_BRAIN_URL;
try {
  process.env.TYCOONS_BRAIN_URL = "http://127.0.0.1:1/offline";
  const linked = renderLaunches(projects, [{ ...offers[0], details }], "2026-12-03");
  assert.match(linked, /مفيش طرح عقاري أو عرض ساري دلوقتي/);
  assert.doesNotMatch(linked, /طرح Park Sight|4\.4 مليون|5\.3 مليون|جدية حجز/);
} finally {
  if (previousBrain === undefined) delete process.env.TYCOONS_BRAIN_URL;
  else process.env.TYCOONS_BRAIN_URL = previousBrain;
}

const empty = renderLaunches(projects, []);
assert.match(empty, /مفيش طرح عقاري أو عرض ساري دلوقتي/);
assert.doesNotMatch(empty, /"@type":"ItemList"/);

const seoPage = fs.readFileSync(require.resolve("../netlify/functions/seo-page.cjs"), "utf8");
assert.match(seoPage, /type === "launches"/);
assert.match(seoPage, /"cache-control": "private, no-store"/, "do not replay a withdrawn launch");
const toml = fs.readFileSync(require.resolve("../netlify.toml"), "utf8");
assert.match(toml, /from = "\/offers-and-launches"/);
assert.match(toml, /from = "\/new-launches"\n  to = "\/offers-and-launches"\n  status = 301/, "the first URL moves to the new one");
assert.match(fs.readFileSync(require.resolve("../netlify/functions/sitemap.cjs"), "utf8"), /offers-and-launches`, newestOffer/);
const track = fs.readFileSync(require.resolve("../public/wa-track.js"), "utf8");
assert.match(track, /project_slug: projectSlug\(element\)/, "lead form takes the project from the clicked card");
console.log("launches page ok");
