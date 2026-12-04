"use strict";

// Regression (4 Dec 2026): /ar/developers/modon-holding was missing from the sitemap because the
// sitemap grouped developers by a loose name key ("Modon Holding" and "Modon Developments" -> "modon")
// without loading the developers table. Each developer row must get its own canonical URL.
const assert = require("node:assert/strict");
const { handler } = require("../netlify/functions/sitemap.cjs");

const projects = [
  { id: "wadi", name: "Wadi Yemm", slug: "wadi-yemm--modon", developer: "Modon Holding", location: "North Coast" },
  { id: "gardens", name: "Gardens R8", slug: "gardens-r8--modon", developer: "Modon Developments", location: "New Capital" },
  { id: "safwa", name: "Capital Heights 1", slug: "capital-heights-1--sud", developer: "Safwa Urban Development (SUD)", location: "New Capital" },
];
const units = projects.map((p, i) => ({ id: `u${i}`, project_id: p.id, project_name: p.name, developer: p.developer, location: p.location, unit_type: "Apartment", bedrooms_text: "3", area_sqm: 150, starting_price: 5000000 + i, description: "A complete available unit description suitable for indexing and regression coverage." }));
const developers = [
  { slug: "modon-holding", name: "Modon Holding", name_ar: "مدن القابضة", aliases: ["Modon Holding"] },
  { slug: "modon", name: "Modon Developments", name_ar: "مدن للتطوير العقاري", aliases: ["Modon"] },
  { slug: "safwa-urban-development-sud", name: "Safwa Urban Development (SUD)", name_ar: "صفوة", aliases: ["SUD"] },
];
global.fetch = async (url) => ({
  ok: true,
  status: 200,
  json: async () => (String(url).includes("/developers?") ? developers
    : String(url).includes("/projects?") ? projects
      : String(url).includes("/published_editorial_articles?") || String(url).includes("/project_offers?") ? [] : units),
});

handler({}).then((response) => {
  assert.equal(response.statusCode, 200);
  for (const lang of ["ar", "en"]) {
    assert.match(response.body, new RegExp(`/${lang}/developers/modon-holding<`), `${lang} Modon Holding listed`);
    assert.match(response.body, new RegExp(`/${lang}/developers/modon<`), `${lang} Modon Developments listed under its own slug`);
    assert.match(response.body, new RegExp(`/${lang}/developers/safwa-urban-development-sud<`));
  }
  assert.doesNotMatch(response.body, /\/developers\/modon-developments</, "no slug that is not the developer's canonical page");
  console.log("Sitemap developer URL validation passed.");
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
