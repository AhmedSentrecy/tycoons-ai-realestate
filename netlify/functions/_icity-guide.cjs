"use strict";
// GENERATED from src/lib/icityGuide.mjs by scripts/build-cjs-copies.cjs. Do not edit; edit the source and rerun.
// Public display correction for the legacy Arabic article and its card projections.
// Keep its slug, links to the article, and all project/inventory data intact.
function correctIcityGuide(row) {
  if (row?.language !== "ar" || row.slug !== "mountain-view-icity-october-sheikh-zayed-units") return row;
  const correct = text => typeof text !== "string" ? text : text
    .replaceAll("iCity October الشيخ زايد موجود في الشيخ زايد", "iCity October موجود في مدينة السادس من أكتوبر")
    .replaceAll("بالشيخ زايد", "بمدينة السادس من أكتوبر")
    .replaceAll("داخل الشيخ زايد", "في مدينة السادس من أكتوبر")
    .replaceAll("الشيخ زايد", "السادس من أكتوبر")
    .replaceAll("/ar/areas/sheikh-zayed", "/ar/areas/october");

  const guide = { ...row };
  for (const key of ["title", "excerpt", "meta_title", "meta_description", "body_markdown", "focus_keyword", "area_name"]) {
    if (key in guide) guide[key] = correct(guide[key]);
  }
  if (Array.isArray(row.key_takeaways)) guide.key_takeaways = row.key_takeaways.map(correct);
  if (Array.isArray(row.faq)) guide.faq = row.faq.map(item => ({
    ...item, question: correct(item?.question), answer: correct(item?.answer),
  }));
  return guide;
}

module.exports = { correctIcityGuide };
