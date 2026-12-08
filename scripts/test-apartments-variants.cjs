"use strict";
// Apartments page variants (Dec 2026): ?filter= points its canonical to the main page; pages 2+ are
// noindex,follow; page 1 stays indexable with its own canonical.
const assert = require("node:assert/strict");
const u = require("../netlify/functions/_seo-utils.cjs");
const units = [];
for (let i = 1; i <= 50; i += 1) units.push({ id: `u${i}`, project_id: `p${i % 5}`, project_name: `Project ${i % 5}`, developer: "Dev", location: "New Cairo", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 100 + i, starting_price: 5000000 + i * 10000, down_payment_text: "10%", installments_text: "8 years", delivery_text: i % 2 ? "Ready to move" : "2028", availability_status: "available", description: "x".repeat(60), last_updated_at: "2026-12-05T10:00:00Z" });
const projects = u.groupProjects(units, []);
const base = "https://tycoons-inv.com/ar/areas/new-cairo/apartments-for-sale";
const main = u.renderApartments(projects, "new-cairo", "ar", {});
assert.ok(main.includes(`<link rel="canonical" href="${base}">`), "page 1: own canonical");
assert.match(main, /name="robots" content="index,follow/);
const page2 = u.renderApartments(projects, "new-cairo", "ar", { page: "2" });
assert.match(page2, /name="robots" content="noindex,follow"/, "page 2: noindex,follow");
const filtered = u.renderApartments(projects, "new-cairo", "ar", { filter: "installments" });
assert.ok(filtered.includes(`<link rel="canonical" href="${base}">`), "filter: canonical to the main page");
console.log("apartments variants tests passed");
