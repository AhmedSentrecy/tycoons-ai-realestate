"use strict";

// Display helpers shared by the server-rendered pages (_seo-utils.cjs) and the
// build-time static pages (scripts/lib/data-pages.cjs).
//
// 1) Internal data-entry notes ("shown in source PDF", "fetched PDFs", "where shown",
//    "verify ... before official use") must never reach a visitor or a crawler.
// 2) Payment / delivery fields are stored in short English ("Up to 10 years",
//    "Delivery: June 2028"); Arabic pages show them in Arabic.
// 3) Arabic counts follow Arabic grammar ("وحدة واحدة", "وحدتين", "3 وحدات", "11 وحدة").

function text(value) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim();
}

// A clause is internal when it talks about where the data came from rather than the offer.
const INTERNAL_CLAUSE = /\b(?:source|fetched|pdfs?|in row|where shown|when shown|where applicable|verify\b[^.;]*\bbefore\b|columns? shown|schedule shown|shown in)\b/i;

function stripInternalNotes(value) {
  const source = text(value);
  if (!source || !INTERNAL_CLAUSE.test(source)) return source;
  return source
    .split(/(?<=[;.])\s+|;\s*/)
    .map((clause) => {
      // drop provenance fragments inside an otherwise useful clause
      const kept = clause
        .replace(/\s*\b(?:as\s+)?(?:shown|available|listed)?\s*in\s+(?:the\s+)?(?:source|fetched)(?:\s+(?:pdfs?|schedule|image|file|sheet))?\b\.?/gi, "")
        .replace(/\s*\b(?:where|when)\s+(?:shown|applicable)\b\.?/gi, "")
        .replace(/\s*\bnot finalized in row\b\.?/gi, "")
        .replace(/\s*\bcolumns?\b/gi, "")
        .trim();
      // a note clause with no concrete figure left ("Detailed payment schedule") says nothing
      return INTERNAL_CLAUSE.test(clause) && !/\d/.test(kept) ? "" : kept;
    })
    .filter((clause) => clause && !INTERNAL_CLAUSE.test(clause))
    .reduce((kept, clause) => (kept ? `${kept}${/[.!?؟]$/.test(kept) ? " " : "; "}${clause}` : clause), "")
    .replace(/[;,]\s*$/, "")
    .trim();
}

const MONTHS_AR = {
  jan: "يناير", feb: "فبراير", mar: "مارس", apr: "أبريل", may: "مايو", jun: "يونيو",
  jul: "يوليو", aug: "أغسطس", sep: "سبتمبر", oct: "أكتوبر", nov: "نوفمبر", dec: "ديسمبر",
};

// Arabic count: countAr(1, "وحدة", "وحدتين", "وحدات") -> "وحدة واحدة"
function countAr(n, singular, dual, plural, oneWord = "واحدة") {
  const value = Math.round(Number(n) || 0);
  if (value === 1) return `${singular} ${oneWord}`;
  if (value === 2) return dual;
  if (value >= 3 && value <= 10) return `${value} ${plural}`;
  return `${value} ${singular}`;
}
const unitsAr = (n) => countAr(n, "وحدة", "وحدتين", "وحدات");
// «متاح» agreeing with the count: وحدة واحدة متاحة، وحدتين متاحتين، مشروع واحد متاح، مشروعين متاحين.
function availableAr(n, masculine = false) {
  const value = Math.round(Number(n) || 0);
  if (value === 2) return masculine ? "متاحين" : "متاحتين";
  if (value >= 3 && value <= 10) return "متاحة";
  return masculine ? "متاح" : "متاحة";
}
// «استلام بعد سنة / سنتين / 3 سنين».
function deliveryInAr(n) {
  const value = Math.round(Number(n) || 0);
  if (value <= 0) return "";
  if (value === 1) return "استلام بعد سنة";
  if (value === 2) return "استلام بعد سنتين";
  if (value <= 10) return `استلام بعد ${value} سنين`;
  return `استلام بعد ${value} سنة`;
}
const projectsAr = (n) => countAr(n, "مشروع", "مشروعين", "مشاريع", "واحد");
function yearsAr(n) {
  const value = Number(n);
  if (value === 1.5) return "سنة ونص";
  if (value === 2.5) return "سنتين ونص";
  if (!Number.isInteger(value)) return `${n} سنوات`;
  if (value === 1) return "سنة";
  if (value === 2) return "سنتين";
  if (value >= 3 && value <= 10) return `${value} سنوات`;
  return `${value} سنة`;
}

function monthsAr(n) {
  const value = Number(n);
  if (value === 1) return "شهر";
  if (value === 2) return "شهرين";
  if (Number.isInteger(value) && value >= 3 && value <= 10) return `${value} شهور`;
  return `${n} شهر`;
}

// Arabic rendering of a stored payment / delivery / unit-type string.
// The Arabic of a stored payment, delivery, finishing or bedrooms value. The wording below is kept; when it leaves
// English words or a raw date ("Immediate", "OFF PLAN - 2.5", "Core & Shell", "2029-06-30", "12/31/2030"),
// _field-text.cjs reads the value instead (site review, 13 Dec 2026). The static and React pages call this same
// function for these fields, so the three kinds of page say the same thing.
function arabicDisplay(value) {
  const { fieldAr } = require("./_field-text.cjs");
  // A dash saved in the wrong encoding ("5â€“8 years").
  const fixed = typeof value === "string" ? value.replace(/â€[“”"]/g, "–") : value;
  const known = fieldAr(fixed);
  // A delivery date that has already passed always carries its warning.
  if (known && known.includes("عدّى")) return known;
  const out = arabicDisplayBase(fixed);
  if (out && !/[A-Za-z]{2,}/.test(out) && !/\d[/-]\d{1,2}[/-]\d|\d{1,2}[/-]20\d\d|20\d\d-\d\d/.test(out)) return out;
  return known !== null ? known : out;
}

function arabicDisplayBase(value) {
  let out = stripInternalNotes(value);
  if (!out) return "";
  out = out
    .replace(/\bon\s+delivery\b/gi, "عند الاستلام")
    .replace(/^\s*delivery\s*:\s*/i, "الاستلام: ")
    // "Delivery in 4.5 years", "Delivery within 6 months", "Within 2 years", "Delivery in 2027".
    .replace(/\b(?:delivery\s+)?(?:in|within)\s+(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*(?:years?|y)\b/gi, (_, a, b) => `الاستلام خلال ${a} لـ ${b} سنين`)
    .replace(/\b(?:delivery\s+)?(?:in|within)\s+(\d+(?:\.\d+)?)\s*(?:years?|y)\b/gi, (_, n) => `الاستلام خلال ${yearsAr(n)}`)
    .replace(/\b(?:delivery\s+)?(?:in|within)\s+(\d+)\s*months?\b/gi, (_, n) => `الاستلام خلال ${monthsAr(n)}`)
    .replace(/\bdelivery\s+in\s+(20\d\d)\b/gi, "الاستلام في $1")
    .replace(/\b(?:immediate delivery|ready to move|rtm)\b/gi, "استلام فوري")
    .replace(/\bvaries\s+by\s+phase\b/gi, "حسب المرحلة")
    .replace(/\(\s*constructed\s*\)/gi, "(مبني)")
    .replace(/\bdelivery\b\s*/gi, "استلام ")
    .replace(/\brest\s+over\s+(\d+(?:\.\d+)?)\s*(?:years?|y)\s*(?:equal\s+)?(?:installments?)?/gi, (_, n) => `والباقي على ${yearsAr(n)} أقساط متساوية`)
    .replace(/\b(?:first|1st)\s+installment\b/gi, "أول قسط")
    .replace(/\b(?:second|2nd)\s+installment\b/gi, "تاني قسط")
    .replace(/\bsecond\b/gi, "تاني")
    .replace(/\bequal\s+installments?\b/gi, "أقساط متساوية")
    .replace(/\bmaintenance\b/gi, "صيانة")
    .replace(/\binstallments?\s+over\s+/gi, "تقسيط على ")
    .replace(/\bup\s+to\s+/gi, "حتى ")
    .replace(/(\d+(?:\.\d+)?)\s*%\s*(?:down\s*payment|dp)\b/gi, "مقدم $1%")
    .replace(/\bdown\s*payment\b/gi, "مقدم")
    .replace(/\bafter\s+(\d+)\s+months?\b/gi, (_, n) => `بعد ${Number(n) >= 3 && Number(n) <= 10 ? `${n} شهور` : `${n} شهر`}`)
    .replace(/(\d+(?:\.\d+)?)\s*-\s*(\d+)\s*(?:years?|y)\b/gi, "من $1 لـ $2 سنين")
    .replace(/(\d+(?:\.\d+)?)\s*(?:years?|yrs?|y)\b/gi, (_, n) => yearsAr(n))
    .replace(/(\d+)\s*[-–]\s*(\d+)\s*months?\b/gi, "من $1 لـ $2 شهر")
    .replace(/(\d+)\s*months?\b/gi, (_, n) => monthsAr(n))
    // Left in English inside Arabic text before Nov 2026 ("5% down", "after سنة", "of about", "EGP").
    .replace(/\bafter\b/gi, "بعد")
    .replace(/(\d+(?:\.\d+)?\s*%)\s*down\b/gi, "مقدم $1")
    .replace(/\bof\s+about\b/gi, "حوالي")
    .replace(/\bEGP\b/g, "جنيه")
    .replace(/(\d+)\s+quarterly\s+installments?\b/gi, "$1 قسط ربع سنوي")
    .replace(/\binstallments?\b/gi, "تقسيط")
    .replace(/\bover\b/gi, "على")
    .replace(/\bwith\b/gi, "مع")
    .replace(/(\d+(?:\.\d+)?\s*%)\s*discount\b/gi, "خصم $1")
    .replace(/\bdiscount\b/gi, "خصم")
    .replace(/\bquarterly\b/gi, "ربع سنوي")
    .replace(/\bmonthly\b/gi, "شهري")
    .replace(/\bannual(?:ly)?\b/gi, "سنوي")
    .replace(/\bcontract\s+payments?\b/gi, "عند التعاقد")
    .replace(/\bcontract\b/gi, "عند التعاقد")
    .replace(/\bfirst\s+payments?\s+(?:starts?|from)\b/gi, "أول دفعة")
    .replace(/\bQ([1-4])\s*(20\d\d)\b/gi, (_, q, y) => `الربع ${["الأول", "التاني", "التالت", "الرابع"][Number(q) - 1]} ${y}`)
    .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s*-\s*|\s+)(20\d\d)\b/gi, (_, m, y) => `${MONTHS_AR[m.toLowerCase()]} ${y}`)
    .replace(/\bor\b/gi, "أو")
    .replace(/\band\b/gi, "و")
    .replace(/;\s*/g, "؛ ")
    .replace(/,\s+/g, "، ");
  return out.replace(/\s{2,}/g, " ").trim();
}

// Arabic prose stored with a stray English word.
function arabicProse(value) {
  // Land area in feddan only, never acres (see _page-consistency.cjs).
  return require("./_page-consistency.cjs").feddanOnly(String(value == null ? "" : value).replace(/\bavailability\b/gi, "التوفر"));
}

// Whole buildings, offices, shops and clinics: excluded from "highest price" stats on
// area pages so a 5,000 m² building does not read as a home price.
const COMMERCIAL_UNIT = /office|clinic|retail|shop|admin|commercial|building|mall|store|kiosk|warehouse|pharmacy|medical|f\s*&\s*b|restaurant|طبي|مكتب|عيادة|محل|تجاري|إداري|مبنى/i;
function isCommercialUnit(unit) {
  return COMMERCIAL_UNIT.test(String(unit?.unit_type || ""));
}

// Pages with live prices carry the year people search for. The written titles say 2026; from the first of January
// (Cairo) they say the year we are in. Left alone: a year that belongs to a date, a delivery or a report.
const LIVE_PRICE_PAGE = /^\/(?:(?:ar|en)\/?)?$|^\/(?:en\/)?projects\/|^\/(?:ar|en)\/(?:areas|developers|apartments)(?:\/|$)|^\/en\/directory(?:\/|$)/;
const MONTH = "يناير|فبراير|مارس|[أا]بريل|مايو|يوني[وه]|يولي[وه]|[أا]غسطس|سبتمبر|\\d\\s+[أا]كتوبر|نوفمبر|ديسمبر|Jan(?:uary)?|Feb(?:ruary)?|March|April|May|June|July|Aug(?:ust)?|Sept?(?:ember)?|\\d\\s+Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|October\\s+\\d{1,2},";
const DATED = new RegExp(`(?<![\\u0621-\\u064Aa-z])(?:(?:${MONTH})(?:\\s+\\d{1,2},?)?|(?:استلام|تسليم|تقرير|نتائج|جاهز|نهاية|[آا]خر|[أا]ول|منتصف|بداية|من|قبل|بعد|لحد|اتطرح|deliver\\w*|handover|report|ready|launch\\w*|end|start|by|since|until|from|before|after|Q[1-4])(?:\\s+(?:فوري|سنة|عام|في|from|in|of|by))*|سنة|عام)\\s*$`, "i");
function thisYear(text, path, now = new Date()) {
  if (!LIVE_PRICE_PAGE.test(String(path || "")) || !/20\d\d/.test(String(text || ""))) return text;
  const year = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric" }).format(now);
  return String(text).replace(/(?<![\d/–-])20(2[6-9]|[3-9]\d)(?![\d/–-])/g, (old, _, at, all) => (old < year && !DATED.test(all.slice(0, at)) ? year : old));
}
// The whole page says one year: title, description, headings, the questions, and their names in the schema.
// Running text and answers are never touched: a year there is a fact.
function pageOfThisYear({ title, description, body, schemas }, path, now) {
  const fix = (text) => thisYear(text, path, now);
  const named = (value) => (Array.isArray(value) ? value.map(named)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, typeof one === "string" ? (/^(?:name|headline|description)$/.test(key) ? fix(one) : one) : named(one)]))
      : value);
  return {
    title: fix(title),
    description: fix(description),
    body: LIVE_PRICE_PAGE.test(String(path || "")) ? String(body).replace(/<(h[1-4]|summary)\b[^>]*>[\s\S]*?<\/\1>/g, (part) => part.replace(/(^|>)([^<]+)/g, (_, open, text) => open + fix(text))) : body,
    schemas: LIVE_PRICE_PAGE.test(String(path || "")) ? named(schemas) : schemas,
  };
}

// Keep <title> within what Google shows (~60 characters) without cutting a word.
// Same as src/lib/fitTitle.ts (tested together in scripts/test-display-text.cjs).
function fitTitle(value, max = 60) {
  let title = String(value || "").replace(/\s+/g, " ").trim();
  if (title.length <= max) return title;
  title = title.replace(/\s*\|\s*Tycoons(?: Investments)?\s*$/i, "").trim();
  if (title.length <= max) return title;
  const priceStart = title.search(/\s+بـ\s+[\d.,]+\s+(?:مليون|ألف)/);
  if (priceStart > 0) title = title.slice(0, priceStart).trim();
  if (title.length <= max) return title;
  const head = title.slice(0, max + 1);
  const cut = Math.max(head.lastIndexOf(" — "), head.lastIndexOf(" | "), head.lastIndexOf(": "));
  // a separator cut that keeps most of the title reads best; otherwise cut at a word
  if (cut >= Math.round(max * 0.7)) return title.slice(0, cut).trim();
  const space = head.lastIndexOf(" ");
  let short = space >= 25 ? title.slice(0, space) : title.slice(0, max);
  // never leave an unclosed bracket or a dangling separator
  if ((short.match(/\(/g) || []).length > (short.match(/\)/g) || []).length) short = short.slice(0, short.lastIndexOf("("));
  // a half list ("Units, Payment") reads cut off: stop at the last comma near the end
  const comma = Math.max(short.lastIndexOf(", "), short.lastIndexOf("، "), short.lastIndexOf("،"));
  if (comma > 0 && short.length - comma < 20 && comma >= 25) short = short.slice(0, comma);
  return short.replace(/[\s،,:—|(-]+$/, "").trim();
}

function priceShortAr(value) {
  const price = Number(value);
  if (!Number.isFinite(price) || price <= 0) return "";
  // two decimals so near-identical units (11.87 vs 11.92 مليون) never share one title
  if (price >= 1000000) return `${(Math.round(price / 10000) / 100).toString()} مليون`;
  return `${Math.round(price / 1000)} ألف`;
}

module.exports = { thisYear, pageOfThisYear, availableAr, deliveryInAr, fitTitle, priceShortAr, stripInternalNotes, arabicDisplay, arabicProse, countAr, unitsAr, projectsAr, yearsAr, isCommercialUnit };
