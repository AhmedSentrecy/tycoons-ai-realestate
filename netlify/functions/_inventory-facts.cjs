"use strict";

const { unitPath } = require("./_unit-url.cjs");

const regentAlias = "regents-square--al-dawlia-boutique-developments";
const regentSlug = "regent-s-square--al-dawlia-developments";
function canonicalProjectSlug(slug) {
  return slug === regentAlias ? regentSlug : slug;
}

// Keep the source row for inventory staff. A value in the wrong column cannot
// confirm a date or a payment plan, even when a second term appears on the row.
function publicUnit(row) {
  const unit = { ...row };
  if (/installments?|payment plan|down payment|مقدم|تقسيط|أقساط/i.test(unit.delivery_text || "")) {
    unit.delivery_text = "";
    // The approved inbox record for this exact offer confirms its original 8-year term.
    if (!(row.id === "409bf4aa-4c17-4a45-8303-8c3c1ba656e9" && row.installments_text === "8 years" && row.delivery_text === "Installments over 10 years")) {
      unit.installments_text = "";
      unit.down_payment_text = "";
    }
  }
  if (/^(?:within\s+)?\d+(?:\.\d+)?\s*(?:years?|months?|سنوات|سنين|شهور)$/i.test(String(unit.finishing || "").trim())) unit.finishing = "";
  // Palm Hills finishing codes (AP-FFI, CS-OF) are no longer blanked: FF = fully finished, CS = core and shell,
  // read from the developer's sheet (13 Dec 2026). _field-text.cjs words them; an unknown code shows nothing.
  const term = String(unit.installments_text || "").trim().match(/^(\d{1,2})\s*y$/i);
  if (term) unit.installments_text = term[1] + " years";
  return unit;
}

// A server-rendered collection/project response cannot prove that every price
// it fetched is still the reviewed Brain price by the time the HTML is read.
// Keep the listing identity and non-commercial fields for navigation, but let
// the connected client verify commercial terms before it paints them. A unit
// page is handled separately: seo-page verifies that one unit through Brain.
function serverPageUnits(rows, linked = typeof process !== "undefined" && !!process.env?.TYCOONS_BRAIN_URL) {
  const units = (Array.isArray(rows) ? rows : []).map(publicUnit);
  if (!linked) return units;
  return units.map((unit) => ({
    ...unit,
    starting_price: null,
    down_payment_text: "",
    installments_text: "",
  }));
}

function uniqueUnits(rows) {
  const seen = new Set();
  return rows.filter((row) => {
    if (!row.id) return true;
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

// Compare recorded installment offers on a common basis; a cash-only quote
// or a listing with no explicit payment term cannot establish that basis.
function hasInstallmentPrice(unit) {
  const term = String(unit.installments_text || "").trim();
  return Number(unit.starting_price) > 0 && !/cash|كاش|نقد/i.test(term)
    && /\d+(?:\.\d+)?\s*(?:years?|yrs?|y\b|months?|سنوات|سنين|سنة|عام|شهر)/i.test(term);
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

// An inquiry can outlive today's price and a withdrawn offer. In linked
// builds the receiving channel verifies commercial terms at reply time.
function unitInquiry(unit, slug, lang = "ar", linked = typeof process !== "undefined" && !!process.env?.TYCOONS_BRAIN_URL) {
  const en = lang === "en";
  const price = Number(unit.starting_price);
  const lines = [
    en ? "Please confirm this unit" : "عايز أتأكد من تفاصيل الوحدة دي",
    unit.project_name, unit.unit_type, unit.id,
    Number(unit.area_sqm) > 0 && (unit.area_sqm + (en ? " m²" : " م²")),
    !linked && price > 0 && (price.toLocaleString("en-US") + (en ? " EGP" : " جنيه")),
    !linked && unit.down_payment_text && ((en ? "Down payment: " : "المقدم: ") + unit.down_payment_text),
    "https://tycoons-inv.com" + unitPath({ ...unit, project_slug: slug }),
  ];
  return "https://wa.me/201110100025?text=" + encodeURIComponent(lines.filter(Boolean).join("\n"));
}

// Bind a fresh confirmation to every field the caller is about to show.
// Server and browser use the same projection. Only compare fields selected
// by this query (a sibling row intentionally has fewer than a search result).
const scopeFields = ["id", "project_id", "project_name", "project_slug", "developer", "unit_type",
  "phase", "location", "bedrooms_text", "area_sqm", "delivery_text", "finishing"];
function listingScope(row) {
  const unit = publicUnit(row);
  return Object.fromEntries(scopeFields.filter(key => Object.hasOwn(unit, key)).map(key => {
    const text = String(unit[key] ?? "").trim();
    if (key === "project_slug") return [key, canonicalProjectSlug(text)];
    if (key === "area_sqm" && (!text || text === "0")) return [key, ""];
    return [key, text];
  }));
}
function sameListing(row, verified) {
  if (!verified || !row?.id || !row.project_id || !row.unit_type) return false;
  const current = listingScope(verified);
  return Object.entries(listingScope(row)).every(([field, value]) => current[field] === value);
}

module.exports = { listingScope, sameListing, publicUnit, serverPageUnits, hasInstallmentPrice, mean, uniqueUnits, unitInquiry, canonicalProjectSlug };
