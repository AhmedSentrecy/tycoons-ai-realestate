// Live prices inside written project guides (Dec 2026). A guide never keeps a price as fixed text: it writes a
// token, and the page fills it from the project's units at build time (static pages) and in the browser
// (src/lib/priceTokens.ts, same rules), next to the date the developer's price came in:
//   {{min_price}}                 lowest starting price of the project ("5,845,000")
//   {{min_price:Apartment}}       lowest price of that unit type; {{min_price:Apartment|3}} with 3 bedrooms
//   {{price_m2}}                  middle price per m² of the project's units
//   {{price_date}}                date of the newest unit price ("3 ديسمبر 2026")
//   {{live_prices}}               a full sentence: each unit type from its smallest area and price, with the date
//   {{live_price_m2}}             a full sentence with the middle price per m², with the date
// A paragraph with a price token and no date gets "(حسب أسعار المطوّر بتاريخ …)" so readers, Google and AI
// assistants see how fresh the number is. Tokens with no matching unit read "السعر عند الطلب".
const { unitTypeAr } = require("./_unit-labels.cjs");
const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const PRICE_TOKEN = /\{\{(min_price(?::[^}]*)?|price_m2|live_prices|live_price_m2)\}\}/;
const norm = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, "");
const num = (value) => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : 0; };

function priced(units) { return (Array.isArray(units) ? units : []).filter((unit) => num(unit.starting_price) > 0 && unit.availability_status !== "sold"); }

function newestDate(units) {
  const times = (Array.isArray(units) ? units : []).map((unit) => Date.parse(unit.last_updated_at || "")).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : null;
}

function dateLabel(date, lang) {
  if (!date) return "";
  const cairo = new Date(date.getTime() + 2 * 3600_000);
  return lang === "en"
    ? `${cairo.getUTCDate()} ${EN_MONTHS[cairo.getUTCMonth()]} ${cairo.getUTCFullYear()}`
    : `${cairo.getUTCDate()} ${AR_MONTHS[cairo.getUTCMonth()]} ${cairo.getUTCFullYear()}`;
}

function fullPrice(value, lang) {
  const amount = num(value);
  if (!amount) return lang === "en" ? "price on request" : "السعر عند الطلب";
  return new Intl.NumberFormat("en-US").format(Math.round(amount));
}

function shortPrice(value, lang) {
  const amount = num(value);
  if (amount >= 1e6) { const m = String(Math.round(amount / 1e5) / 10); return lang === "en" ? `EGP ${m}M` : `${m} مليون`; }
  const k = Math.round(amount / 1000);
  return lang === "en" ? `EGP ${k}K` : `${k} ألف جنيه`;
}

function sameType(unit, type) { const a = norm(unit.unit_type); const b = norm(type); return Boolean(a && b) && (a === b || a.includes(b) || b.includes(a)); }

function minPriceOf(units, spec) {
  const [type = "", beds = ""] = String(spec || "").split("|").map((part) => part.trim());
  const list = priced(units).filter((unit) => (!type || sameType(unit, type)) && (!beds || norm(unit.bedrooms_text) === norm(beds)));
  return list.length ? Math.min(...list.map((unit) => num(unit.starting_price))) : 0;
}

function middlePriceM2(units) {
  const values = priced(units).filter((unit) => num(unit.area_sqm) > 0).map((unit) => num(unit.starting_price) / num(unit.area_sqm)).sort((a, b) => a - b);
  return values.length ? values[Math.floor(values.length / 2)] : 0;
}

function dateNote(units, lang) {
  const label = dateLabel(newestDate(units), lang);
  if (!label) return "";
  return lang === "en" ? ` (developer prices as of ${label})` : ` (حسب أسعار المطوّر بتاريخ ${label})`;
}

function livePrices(units, lang) {
  const byType = new Map();
  for (const unit of priced(units)) {
    const key = norm(unit.unit_type) || "unit";
    const current = byType.get(key);
    if (!current || num(unit.starting_price) < num(current.starting_price)) byType.set(key, unit);
  }
  const rows = [...byType.values()].sort((a, b) => num(a.starting_price) - num(b.starting_price)).slice(0, 8);
  if (!rows.length) return lang === "en" ? "Ask the Tycoons team for the current prices." : "اسأل فريق Tycoons عن الأسعار الحالية.";
  const parts = rows.map((unit) => {
    const area = num(unit.area_sqm);
    return lang === "en"
      ? `${unit.unit_type || "Unit"}${area ? ` from about ${Math.round(area)} m²` : ""} at about ${shortPrice(unit.starting_price, lang)}`
      : `${unitTypeAr(unit.unit_type) || "وحدة"}${area ? ` من حوالي ${Math.round(area)} متر` : ""} بحوالي ${shortPrice(unit.starting_price, lang)}`;
  });
  return lang === "en"
    ? `Current prices of the units we have available, in installments: ${parts.join("; ")}${dateNote(units, lang)}.`
    : `الأسعار الحالية من الوحدات المتاحة عندنا، بالتقسيط: ${parts.join("، و")}${dateNote(units, lang)}.`;
}

function livePriceM2(units, lang) {
  const value = middlePriceM2(units);
  if (!value) return "";
  return lang === "en"
    ? `Across the units we have available, the middle price per m² is about EGP ${fullPrice(value, lang)}${dateNote(units, lang)}.`
    : `في نص الوحدات المتاحة عندنا سعر المتر حوالي ${fullPrice(value, lang)} جنيه${dateNote(units, lang)}.`;
}

/**
 * Fills every price token of one text from the project's units. dated=true (paragraphs, FAQ answers) adds the
 * developer-price date once when the text has a price token and no date of its own.
 */
function fillPriceTokens(value, units, { lang = "ar", dated = false } = {}) {
  const textValue = String(value ?? "");
  if (!textValue.includes("{{")) return textValue;
  const hasPrice = PRICE_TOKEN.test(textValue) && !/\{\{live_/.test(textValue);
  let out = textValue
    .replace(/\{\{live_prices\}\}/g, () => livePrices(units, lang))
    .replace(/\{\{live_price_m2\}\}/g, () => livePriceM2(units, lang))
    .replace(/\{\{min_price(?::([^}]*))?\}\}/g, (_, spec) => fullPrice(minPriceOf(units, spec), lang))
    .replace(/\{\{price_m2\}\}/g, () => fullPrice(middlePriceM2(units), lang))
    .replace(/\{\{price_date\}\}/g, () => dateLabel(newestDate(units), lang));
  if (dated && hasPrice && !textValue.includes("{{price_date}}")) {
    const note = dateNote(units, lang);
    if (note) out = /[.!؟?]\s*$/.test(out) ? out.replace(/\s*([.!؟?])\s*$/, `${note}$1`) : `${out}${note}`;
  }
  return out;
}

module.exports = { fillPriceTokens, livePrices, livePriceM2, minPriceOf, middlePriceM2, newestDate, dateLabel };
