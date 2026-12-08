"use strict";

// /ar/areas/sheikh-zayed/apartments-for-sale (Dec 2026) and the developer-page fixes from the same PR.
const assert = require("node:assert/strict");
const u = require("../netlify/functions/_seo-utils.cjs");
const P = (id, name, slug, developer, location) => ({ id, name, slug, developer, location, image_url: "https://example.com/a.jpg" });
const projects = [
  P("z1", "Mountain View Jirian", "mountain-view-jirian--mountain-view", "Mountain View", "New Zayed"),
  P("z2", "Badya", "badya--palm-hills", "Palm Hills Developments", "Sheikh Zayed"),
  P("z3", "The Estates", "the-estates--sodic", "SODIC", "Sheikh Zayed"),
];
let n = 0;
const U = (project_id, unit_type, bedrooms_text, area_sqm, starting_price, down, inst, delivery) => {
  const project = projects.find((p) => p.id === project_id);
  return { id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, project_id, project_name: project.name, developer: project.developer, location: project.location, unit_type, bedrooms_text, area_sqm, starting_price, down_payment_text: down, installments_text: inst, delivery_text: delivery, availability_status: "available", last_updated_at: "2026-12-07T10:00:00Z", created_at: "2026-08-01T00:00:00Z" };
};
const units = [
  U("z1", "Apartment", "2 bedrooms", 120, 8200000, "5%", "8 years", "2029"),
  U("z1", "Apartment", "3 bedrooms", 160, 11500000, "5%", "8 years", "2029"),
  U("z1", "Apartment", "1 bedrooms", 80, 6100000, "5%", "8 years", "2029"),
  U("z2", "Apartment", "1 bedrooms", 75, 5600000, "10%", "10 years", "2030"),
  U("z2", "Apartment", "3 bedrooms", 170, 12900000, "10%", "10 years", "Ready to Move"),
  U("z3", "Apartment", "2 bedrooms", 130, 13400000, "5%", "9 years", "2029"),
  U("z3", "Villa", null, 300, 40000000, "5%", "9 years", "2029"),
];
const grouped = u.groupProjects(units, projects);
let checks = 0;
const check = (ok, message) => { assert.ok(ok, message); checks += 1; };

const html = u.renderApartments(grouped, "sheikh-zayed", "ar");
check(html && /<title>شقق للبيع في الشيخ زايد 2026 — 3 مشاريع/.test(html), "title: search phrase + 2026 + project count");
check(html.includes("<h1>شقق للبيع في الشيخ زايد وزايد الجديدة</h1>"), "H1 names old and new Zayed");
check(html.includes('<link rel="canonical" href="https://tycoons-inv.com/ar/areas/sheikh-zayed/apartments-for-sale">'), "self canonical");
const text = html.replace(/<script[^]*?<\/script>|<style[^]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
check(!/التجمع الخامس الآن|شقق التجمع الخامس حسب|عايز شقة في التجمع/.test(text), "no New Cairo wording left on the Zayed page");
check(!/\d+\s*(شقة متاحة|وحدة متاحة)/.test(text), "no unit counts (projects only)");
check(text.includes("ابحث بالذكاء الاصطناعي"), "description names the AI search");
check(html.includes('href="/ar/areas/october"'), "nearby links come from the Zayed guide");
const en = u.renderApartments(grouped, "sheikh-zayed", "en");
const enMain = en.slice(en.indexOf("<main"));
check(enMain.includes("Sheikh Zayed apartments for sale") && !enMain.includes("New Cairo"), "English view names Sheikh Zayed");
check(u.APARTMENT_PAGE_AREAS.has("sheikh-zayed"), "sitemap lists the Zayed apartments page");


// Developer page: searched title wording, live description (price, m², date, AI search), no unit count.
// Directory list: links each developer page with «مشاريع X», no per-developer project text.
(async () => {
  global.fetch = async () => ({ ok: true, json: async () => [{ slug: "mountain-view", name: "Mountain View", name_ar: "ماونتن فيو", aliases: ["Mountain View"] }] });
  await u.fetchDevelopers();
  const mv = u.renderCollection(grouped.filter((p) => p.developer === "Mountain View"), "developer", "mountain-view", "ar", []);
  check(/<title>شركة ماونتن فيو للتطوير العقاري ومشاريعها 2026<\/title>/.test(mv), "developer title uses the searched wording");
  const desc = (mv.match(/<meta name="description" content="([^"]+)"/) || [])[1] || "";
  check(/بأسعار تبدأ من/.test(desc) && /متوسط متر الشقة/.test(desc) && /أسعار محدّثة/.test(desc) && /ابحث بالذكاء الاصطناعي/.test(desc), "developer description is live: price, m², date, AI search");
  check(desc.indexOf("أسعار محدّثة") < 140, "update date within the first 140 characters");
  const mvText = mv.replace(/<script[^]*?<\/script>|<style[^]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
  check(!/\d+\s*(وحدة متاحة|وحدات متاحة)/.test(mvText), "developer page shows no unit count");
  console.log(`zayed apartments + developer pages: ${checks} checks passed`);
})().catch((error) => { console.error(error); process.exit(1); });
