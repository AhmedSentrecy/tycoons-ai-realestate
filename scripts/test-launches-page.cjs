"use strict";
// /new-launches: live launches and offers only, each card carries its project for the lead form.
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
assert.match(html, /<link rel="canonical" href="https:\/\/tycoons-inv\.com\/new-launches">/);
assert.match(html, /data-wa-source="launches" data-project-slug="park-sight--il-cazar-developments" data-project-name="Park Sight"/);
assert.match(html, /href="https:\/\/wa\.me\/\d+\?text=/, "interest button is a WhatsApp link (wa-track shows the lead form)");
assert.match(html, /"@type":"ItemList"/);
assert.match(html, /ساري لحد 31 ديسمبر 2026/);
assert.doesNotMatch(html, /[٠-٩]/, "western digits only");
assert.ok(html.indexOf("طروحات جديدة</h2>") < html.indexOf("عروض سارية</h2>"), "launches first");

const empty = renderLaunches(projects, []);
assert.match(empty, /مفيش طرح أو عرض ساري دلوقتي/);
assert.doesNotMatch(empty, /"@type":"ItemList"/);

const seoPage = fs.readFileSync(require.resolve("../netlify/functions/seo-page.cjs"), "utf8");
assert.match(seoPage, /type === "launches"/);
assert.match(seoPage, /s-maxage=600/, "launches page is cached 10 minutes only");
assert.match(fs.readFileSync(require.resolve("../netlify.toml"), "utf8"), /from = "\/new-launches"/);
assert.match(fs.readFileSync(require.resolve("../netlify/functions/sitemap.cjs"), "utf8"), /new-launches`, newestOffer/);
const track = fs.readFileSync(require.resolve("../public/wa-track.js"), "utf8");
assert.match(track, /project_slug: projectSlug\(element\)/, "lead form takes the project from the clicked card");
console.log("launches page ok");
