"use strict";

function text(value) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
}

function numberValue(value) {
  const parsed = Number(text(value).replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

// Same project, type, bedrooms and size = one indexable page. Units that differ only in price
// (another floor or payment plan) read as near-duplicates to Google ("Duplicate, Google chose
// different canonical", Oct 2026), so only the most recently updated one is indexed.
// Offices, shops and clinics in one mall differ only in size, and Google left them out as thin
// near-duplicates (Search Console "Crawled - currently not indexed", 189 unit pages on 4 Dec 2026,
// most of them commercial units of the same mall). One indexable commercial page per project;
// the others stay reachable with noindex,follow and the project page carries the full list.
const { isCommercialUnit } = require("./_display-text.cjs");

// Villas, townhouses and twin houses of one project read the same to Google whatever the size
// (Search Console, Dec 2026: 119 "Google chose a different canonical", e.g. 3 Sarai villas, 2 The
// Butterfly villas). One indexable page per family per project, like commercial units.
function homeFamily(unit) {
  const type = text(unit.unit_type).toLowerCase();
  if (/g[\s-]?villa/.test(type)) return ""; // G-Villa is its own product (our top page)
  if (/i[\s-]?villa/.test(type)) return "ivilla"; // Mountain View iVilla: its own product
  if (/sky\s*villa/.test(type)) return "skyvilla";
  if (/town\s*-?\s*house|townhome/.test(type)) return "townhouse";
  if (/twin/.test(type)) return "twin";
  if (/villa|stand\s*-?\s*alone|quattro|quad/.test(type)) return "villa";
  return "";
}

function unitIndexKey(unit) {
  if (isCommercialUnit(unit)) return [unit.project_id, "commercial"].map((value) => text(value).toLowerCase()).join("|");
  const family = homeFamily(unit);
  if (family) return [unit.project_id, family].map((value) => text(value).toLowerCase()).join("|");
  return [
    unit.project_id,
    unit.unit_type,
    unit.bedrooms_text,
    numberValue(unit.area_sqm),
  ]
    .map((value) => text(value).toLowerCase())
    .join("|");
}

function hasIndexableContent(unit) {
  return Boolean(
    text(unit.project_id) &&
      text(unit.project_name) &&
      text(unit.developer) &&
      text(unit.location) &&
      text(unit.unit_type) &&
      numberValue(unit.area_sqm) > 0 &&
      numberValue(unit.starting_price) > 0 &&
      text(unit.description).length >= 40 &&
      // A home page without a payment plan or a delivery date answers none of the buyer's
      // questions; it waits in noindex until the data is complete (Dec 2026).
      (isCommercialUnit(unit) || ((text(unit.down_payment_text) || text(unit.installments_text)) && text(unit.delivery_text))),
  );
}

function indexableUnitIds(units) {
  const winners = new Map();
  const sorted = [...units].sort((left, right) => {
    const dateOrder = String(right.last_updated_at || "").localeCompare(
      String(left.last_updated_at || ""),
    );
    return dateOrder || String(left.id || "").localeCompare(String(right.id || ""));
  });
  for (const unit of sorted) {
    if (!hasIndexableContent(unit)) continue;
    const key = unitIndexKey(unit);
    if (!winners.has(key)) winners.set(key, String(unit.id));
  }
  return new Set(winners.values());
}

module.exports = { hasIndexableContent, indexableUnitIds, unitIndexKey };
