// Live prices inside written project guides (Dec 2026): the browser twin of netlify/functions/_price-tokens.cjs
// (same tokens, same wording), so the live page and the static page read the same.
//   {{min_price}}, {{min_price:Type}}, {{min_price:Type|Beds}}, {{price_m2}}, {{price_date}},
//   {{live_prices}}, {{live_price_m2}}
// A paragraph or answer with a price token and no date gets "(حسب أسعار المطوّر بتاريخ …)".

export interface PriceTokenUnit {
  unit_type?: string | null;
  bedrooms_text?: string | null;
  area_sqm?: number | null;
  starting_price?: number | null;
  availability_status?: string | null;
  last_updated_at?: string | null;
}

import { unitTypeAr } from "../../netlify/functions/_unit-labels.cjs";

type Lang = "ar" | "en";
const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const PRICE_TOKEN = /\{\{(min_price(?::[^}]*)?|price_m2|live_prices|live_price_m2)\}\}/;
const norm = (value: unknown) => String(value ?? "").toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, "");
const num = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const priced = (units: PriceTokenUnit[]) => units.filter((unit) => num(unit.starting_price) > 0 && unit.availability_status !== "sold");

function newestDate(units: PriceTokenUnit[]) {
  const times = units.map((unit) => Date.parse(unit.last_updated_at || "")).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)) : null;
}

export function priceDateLabel(units: PriceTokenUnit[], lang: Lang = "ar") {
  const date = newestDate(units);
  if (!date) return "";
  const cairo = new Date(date.getTime() + 2 * 3600_000);
  const month = (lang === "en" ? EN_MONTHS : AR_MONTHS)[cairo.getUTCMonth()];
  return `${cairo.getUTCDate()} ${month} ${cairo.getUTCFullYear()}`;
}

function fullPrice(value: number, lang: Lang) {
  if (!value) return lang === "en" ? "price on request" : "السعر عند الطلب";
  return new Intl.NumberFormat("en-US").format(Math.round(value));
}

function shortPrice(value: number, lang: Lang) {
  if (value >= 1e6) {
    const m = String(Math.round(value / 1e5) / 10);
    return lang === "en" ? `EGP ${m}M` : `${m} مليون`;
  }
  const k = Math.round(value / 1000);
  return lang === "en" ? `EGP ${k}K` : `${k} ألف جنيه`;
}

const sameType = (unit: PriceTokenUnit, type: string) => {
  const a = norm(unit.unit_type);
  const b = norm(type);
  return Boolean(a && b) && (a === b || a.includes(b) || b.includes(a));
};

function minPriceOf(units: PriceTokenUnit[], spec = "") {
  const [type = "", beds = ""] = spec.split("|").map((part) => part.trim());
  const list = priced(units).filter((unit) => (!type || sameType(unit, type)) && (!beds || norm(unit.bedrooms_text) === norm(beds)));
  return list.length ? Math.min(...list.map((unit) => num(unit.starting_price))) : 0;
}

function middlePriceM2(units: PriceTokenUnit[]) {
  const values = priced(units).filter((unit) => num(unit.area_sqm) > 0).map((unit) => num(unit.starting_price) / num(unit.area_sqm)).sort((a, b) => a - b);
  return values.length ? values[Math.floor(values.length / 2)] : 0;
}

function dateNote(units: PriceTokenUnit[], lang: Lang) {
  const label = priceDateLabel(units, lang);
  if (!label) return "";
  return lang === "en" ? ` (developer prices as of ${label})` : ` (حسب أسعار المطوّر بتاريخ ${label})`;
}

function livePrices(units: PriceTokenUnit[], lang: Lang) {
  const byType = new Map<string, PriceTokenUnit>();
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
      ? `${unit.unit_type || "Unit"}${area ? ` from about ${Math.round(area)} m²` : ""} at about ${shortPrice(num(unit.starting_price), lang)}`
      : `${unitTypeAr(unit.unit_type) || "وحدة"}${area ? ` من حوالي ${Math.round(area)} متر` : ""} بحوالي ${shortPrice(num(unit.starting_price), lang)}`;
  });
  return lang === "en"
    ? `Current prices of the units we have available, in installments: ${parts.join("; ")}${dateNote(units, lang)}.`
    : `الأسعار الحالية من الوحدات المتاحة عندنا، بالتقسيط: ${parts.join("، و")}${dateNote(units, lang)}.`;
}

function livePriceM2(units: PriceTokenUnit[], lang: Lang) {
  const value = middlePriceM2(units);
  if (!value) return "";
  return lang === "en"
    ? `Across the units we have available, the middle price per m² is about EGP ${fullPrice(value, lang)}${dateNote(units, lang)}.`
    : `في نص الوحدات المتاحة عندنا سعر المتر حوالي ${fullPrice(value, lang)} جنيه${dateNote(units, lang)}.`;
}

export function fillPriceTokens(value: string, units: PriceTokenUnit[], { lang = "ar", dated = false }: { lang?: Lang; dated?: boolean } = {}) {
  const textValue = String(value ?? "");
  if (!textValue.includes("{{")) return textValue;
  const hasPrice = PRICE_TOKEN.test(textValue) && !/\{\{live_/.test(textValue);
  let out = textValue
    .replace(/\{\{live_prices\}\}/g, () => livePrices(units, lang))
    .replace(/\{\{live_price_m2\}\}/g, () => livePriceM2(units, lang))
    .replace(/\{\{min_price(?::([^}]*))?\}\}/g, (_match, spec?: string) => fullPrice(minPriceOf(units, spec ?? ""), lang))
    .replace(/\{\{price_m2\}\}/g, () => fullPrice(middlePriceM2(units), lang))
    .replace(/\{\{price_date\}\}/g, () => priceDateLabel(units, lang));
  if (dated && hasPrice && !textValue.includes("{{price_date}}")) {
    const note = dateNote(units, lang);
    if (note) out = /[.!؟?]\s*$/.test(out) ? out.replace(/\s*([.!؟?])\s*$/, `${note}$1`) : `${out}${note}`;
  }
  return out;
}
