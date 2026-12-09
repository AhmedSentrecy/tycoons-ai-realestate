"use strict";

// Published writing-tool articles that were merged into one strong page (Dec 2026).
// Many thin articles about the same compound split Google's signals: «سراي» had 9 URLs on the
// site and 4 impressions in 90 days. Each slug here 301s to the page that now covers it
// (netlify.toml has the same redirects), and no list, sitemap or project page shows it again.
// Hiding them here means the database rows can stay published until Ahmed archives them.
const MERGED_ARTICLES = Object.freeze({
  "sarai-mostakbal-city-units-guide": "/projects/sarai--madinet-masr",
  "sarai-club-views-new-cairo-access-guide": "/projects/sarai--madinet-masr",
  "sarai-elm-tree-park-new-cairo-units-guide": "/projects/sarai--madinet-masr",
  "sarai-esse-residences-new-cairo-location": "/projects/sarai--madinet-masr",
  "sarai-rai-valleys-new-cairo-location-services": "/projects/sarai--madinet-masr",
  "sarai-royal-residence-new-cairo-family-guide": "/projects/sarai--madinet-masr",
  "sarai-s1-new-cairo-investment": "/projects/sarai--madinet-masr",
  "sarai-sheya-new-cairo-buyers-guide": "/projects/sarai--madinet-masr",
  // 8 Dec 2026: Hyde Park New Cairo's Latin-titled article, merged into the project guide.
  "hyde-park-new-cairo-new-launch-guide": "/projects/hydepark-new-cairo--hydepark-developments",
  // 9 Dec 2026: batch 1 articles merged into their project guides.
  "taj-city-kinda-commercial-new-cairo": "/projects/taj-city--madinet-masr",
  "taj-city-suez-road-payment-guide": "/projects/taj-city--madinet-masr",
  "sodic-east-new-heliopolis-amenities": "/projects/sodic-east--sodic",
  "badya-sixth-of-october-location-services": "/projects/badya--palm-hills-developments",
  "d2n-new-cairo-units-guide": "/projects/d2n--madinet-masr",
  "talala-al-shorouk-unit-types": "/projects/talala--madinet-masr",
  "the-butterfly-mostakbal-city-units": "/projects/the-butterfly--madinet-masr",
});

function mergedArticleTarget(slug) {
  const key = String(slug || "").trim().replace(/\/+$/, "");
  return Object.prototype.hasOwnProperty.call(MERGED_ARTICLES, key) ? MERGED_ARTICLES[key] : null;
}

function withoutMergedArticles(rows) {
  return Array.isArray(rows) ? rows.filter((row) => !mergedArticleTarget(row && row.slug)) : rows;
}

module.exports = { MERGED_ARTICLES, mergedArticleTarget, withoutMergedArticles };
