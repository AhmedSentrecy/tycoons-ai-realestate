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
  // 9 Dec 2026: batch 2 articles (ar + en) merged into their project guides.
  "mountain-view-1-1-new-cairo-investment-guide": "/projects/mountain-view-1-1--mountain-view",
  "mountain-view-1-1-new-cairo-prices-guide": "/projects/mountain-view-1-1--mountain-view",
  "palm-hills-new-cairo-location-guide": "/projects/palm-hills-new-cairo--palm-hills-developments",
  "palm-hills-new-cairo-location-and-units-guide": "/projects/palm-hills-new-cairo--palm-hills-developments",
  "one-hyde-park-new-cairo-faq": "/projects/one-hyde-park--hyde-park",
  "one-hyde-park-new-cairo-buyers-questions": "/projects/one-hyde-park--hyde-park",
  "97-hills-new-cairo-units": "/projects/97-hills--palm-hills-developments",
  "97-hills-new-cairo-unit-types-guide": "/projects/97-hills--palm-hills-developments",
  "eastvale-mostakbal-city-guide": "/projects/eastvale--sodic",
  "eastvale-sodic-mostakbal-city-location-guide": "/projects/eastvale--sodic",
  "villette-new-cairo-guide": "/projects/villette--sodic",
  "villette-sodic-new-cairo-location-guide": "/projects/villette--sodic",
  // 9 Dec 2026: batch 3 articles merged into their project guides.
  "jirian-new-zayed-investment-vs-residence": "/projects/jirian--palm-hills-developments",
  "zed-east-new-cairo-amenities-guide": "/projects/zed-east--ora",
  "bloomfields-mostakbal-city-compound-guide": "/projects/bloomfields--tatweer-misr",
  // 16 Dec 2026: the second Kinda article, missed in batch 1 (still indexed, position 52.9).
  "taj-city-kinda-new-cairo-services": "/projects/taj-city--madinet-masr",
});

function mergedArticleTarget(slug) {
  const key = String(slug || "").trim().replace(/\/+$/, "");
  return Object.prototype.hasOwnProperty.call(MERGED_ARTICLES, key) ? MERGED_ARTICLES[key] : null;
}

function withoutMergedArticles(rows) {
  return Array.isArray(rows) ? rows.filter((row) => !mergedArticleTarget(row && row.slug)) : rows;
}

module.exports = { MERGED_ARTICLES, mergedArticleTarget, withoutMergedArticles };
