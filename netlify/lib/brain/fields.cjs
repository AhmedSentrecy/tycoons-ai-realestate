"use strict";
// TYCOONS BRAIN runtime/fields.cjs. Existing delivery and finishing
// vocabulary from the website. Keep the web import byte-identical.
// Amounts and payment terms are never derived here.
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const QUARTERS = ["الربع الأول", "الربع التاني", "الربع التالت", "الربع الرابع"];
const HOME_TYPE = /\b(apartment|villa|chalet|studio|duplex|townhouse|twin ?house|penthouse|loft|cabin)s?\b/;
const SEASONS = { summer: "صيف", winter: "شتا", spring: "ربيع", autumn: "خريف", fall: "خريف" };

function norm(value) {
  return String(value == null ? "" : value)
    .replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d))
    .replace(/â€“|â€”|—/g, "–")
    .replace(/\s+/g, " ")
    .trim();
}
const hasLatin = (value) => /[A-Za-z]{2,}/.test(value);

/** 18 -> "سنة ونص", 48 -> "4 سنوات", 9 -> "9 شهور" (the wording the pages already use for plain durations). */
function durationAr(months) {
  const m = Math.round(months);
  if (m === 12) return "سنة";
  if (m === 18) return "سنة ونص";
  if (m === 24) return "سنتين";
  if (m === 30) return "سنتين ونص";
  if (m % 12 === 0) return `${m / 12} ${m / 12 > 10 ? "سنة" : "سنوات"}`;
  if (m > 12 && m % 6 === 0) return `${m / 12} سنوات`;
  if (m > 12) return `${Math.floor(m / 12) === 1 ? "سنة" : Math.floor(m / 12) === 2 ? "سنتين" : `${Math.floor(m / 12)} سنوات`} و${m % 12 === 1 ? "شهر" : `${m % 12} شهور`}`;
  if (m === 1) return "شهر";
  if (m === 2) return "شهرين";
  return m <= 10 ? `${m} شهور` : `${m} شهر`;
}

// ---------------------------------------------------------------- delivery

const DELIVERY_EXACT = {
  "off plan": "", "next year": "", "varies by phase": "حسب المرحلة", "partial delivery": "استلام جزئي",
  "without delivery percentage": "", "pre-launch / delivery not stated": "", "ask sales for delivery details": "",
  "phase 1 handover": "", "ready / phased": "حسب المرحلة", "100% constructed": "استلام فوري", "27-sep": "",
};
const IMMEDIATE = /\b(ready|rtm|rtd|immediate|delivered|handed)\b|ready-to-deliver|فوري|جاهز/;
const DELIVERY_WORDS = /\b(deliver\w*|handover|within|after|maximum|early|off plan|contract)\b|^in \d|\(phase \w+\)|-year plans?\b|^\d+ years? and \d+ months?$/;

/** Every date the text names, in order: { year, month (0-11) or null, label }. The matched text is removed. */
function takeDates(text) {
  let rest = ` ${text} `;
  const found = [];
  const add = (index, year, month, label) => found.push({ index, year: Number(year), month, label });
  const take = (pattern, handler) => {
    rest = rest.replace(pattern, (...args) => {
      handler(args[args.length - 2], ...args.slice(1, -2));
      return " ".repeat(String(args[0]).length);
    });
  };
  const monthYear = (index, month, year) => add(index, year, month, `${MONTHS_AR[month]} ${year}`);
  take(/(20[2-4]\d)-(\d{1,2})-(\d{1,2})/g, (i, y, m) => monthYear(i, Number(m) - 1, y));
  take(new RegExp(`(?<!\\d)(\\d{1,2})[\\s\\-/]+${MONTH}[\\s\\-/,.]+(20[2-4]\\d|[2-4]\\d)(?!\\d)`, "g"), (i, _day, m, y) => monthYear(i, MONTHS[m], String(y).length === 2 ? `20${y}` : y));
  take(new RegExp(`\\b${MONTH}[\\s\\-/,.]*(20[2-4]\\d)`, "g"), (i, m, y) => monthYear(i, MONTHS[m], y));
  take(/(?<!\d)(\d{1,2})[/-](\d{1,2})[/-](20[2-4]\d)/g, (i, a, b, y) => {
    const first = Number(a), second = Number(b);
    // Sheets mix day/month and month/day: the month is named only when one reading is impossible.
    const month = first > 12 && second <= 12 ? second : second > 12 && first <= 12 ? first : first === second ? first : 0;
    if (month) monthYear(i, month - 1, y); else add(i, y, null, String(y));
  });
  take(/(?<!\d)(\d{1,2})[/-](20[2-4]\d)/g, (i, m, y) => (Number(m) >= 1 && Number(m) <= 12 ? monthYear(i, Number(m) - 1, y) : add(i, y, null, String(y))));
  take(/\bq([1-4])\s*(20[2-4]\d)/g, (i, q, y) => found.push({ index: i, year: Number(y), month: Number(q) * 3 - 1, label: `${QUARTERS[Number(q) - 1]} ${y}` }));
  take(/\b(summer|winter|spring|autumn|fall)\s+(20[2-4]\d)/g, (i, s, y) => add(i, y, null, `${SEASONS[s]} ${y}`));
  take(/\bend of\s+(20[2-4]\d)/g, (i, y) => found.push({ index: i, year: Number(y), month: 11, label: `آخر ${y}` }));
  take(/(?<![\d.])(20[2-4]\d)(?![\d.])/g, (i, y) => add(i, y, null, String(y)));
  return { dates: found.sort((a, b) => a.index - b.index), rest };
}

/** Every duration the text names, in months ("2 or 3 years" = [24, 36]); "7-year plan" is a plan, not a duration. */
function takeDurations(text) {
  const out = [];
  const cleaned = text.replace(/\d+(?:\/\d+)?-year\b/g, " ");
  const pattern = /((?:\d+(?:\.\d+)?\s*(?:,|or|and|&|–|-|to)\s*)*\d+(?:\.\d+)?)\s*(years?|yrs?|months?)\b/g;
  let match;
  while ((match = pattern.exec(cleaned))) {
    const perUnit = /^y/.test(match[2]) ? 12 : 1;
    for (const number of match[1].match(/\d+(?:\.\d+)?/g) || []) out.push(Math.round(Number(number) * perUnit));
  }
  return out;
}

/**
 * The delivery of a unit or project, or null when the text is not a delivery text this file knows.
 * `now`: a date that passed is said to have passed (the buyer must ask about the real handover).
 */
function deliveryAr(value, now = new Date()) {
  const raw = norm(value);
  const text = raw.toLowerCase();
  if (!text || text.includes("%") && text !== "100% constructed" || raw.length > 90) return null;
  if (Object.prototype.hasOwnProperty.call(DELIVERY_EXACT, text)) return DELIVERY_EXACT[text];
  // "Ready Villa" is a unit type, not a delivery line.
  if (/[؀-ۿ]/.test(text) || HOME_TYPE.test(text) || /\b(office|retail|clinic|shop)s?\b/.test(text)) return null;
  // "OFF PLAN - 2.5" (years), "READY TO MOVE - 3", "EARLY DELIVERY - 12" (months): one developer's sheet wording.
  const coded = text.match(/^(off plan|ready to move|early delivery)\s*-\s*(\d+(?:\.\d+)?)$/);
  if (coded) return `الاستلام خلال ${durationAr(Number(coded[2]) * (coded[1] === "off plan" ? 12 : 1))}`;
  if (/\b(delivered|handed)\b/.test(text)) return "استلام فوري";

  const phase = text.match(/\(phase (\d+[a-z]?)\)/);
  const phaseNote = phase ? ` (المرحلة ${phase[1].toUpperCase()})` : "";
  // "Within 4 years of November 2026 launch": the year only starts the duration.
  const launch = text.match(/(\d+(?:\.\d+)?)\s*(years?|months?)\s*(?:of|from|after)\s+(?:the\s+)?(?:[a-z]+\s+)?(20[2-4]\d)\s*(?:launch|contract)?/);
  if (launch && /launch|contract|of|from/.test(text) && !/^\D*20[2-4]\d\s*$/.test(text) && /launch/.test(text)) {
    const months = Number(launch[1]) * (/^y/.test(launch[2]) ? 12 : 1);
    return `الاستلام خلال ${durationAr(months)} من الطرح (لحد ${Number(launch[3]) + Math.ceil(months / 12)})`;
  }

  const { dates, rest } = takeDates(text);
  if (dates.length) {
    const labels = [...new Set(dates.map((date) => date.label))];
    const last = dates[dates.length - 1];
    const passed = last.month === null ? last.year < now.getUTCFullYear() : Date.UTC(last.year, last.month + 1, 1) <= now.getTime();
    const shown = labels.length > 1 ? `من ${labels[0]} لـ ${labels[labels.length - 1]}` : labels[0];
    // A date that has passed is not shown as the delivery: the developer has to confirm it (review 13 Dec 2026).
    return passed ? PASSED_DATE : `${shown}${phaseNote}`;
  }
  const immediate = IMMEDIATE.test(text);
  if (!immediate && !DELIVERY_WORDS.test(text)) return null;
  const both = text.match(/^(\d+) years? and (\d+) months?$/);
  if (both) return `الاستلام خلال ${durationAr(Number(both[1]) * 12 + Number(both[2]))}`;
  const durations = [...new Set(takeDurations(rest))].sort((a, b) => a - b);
  if (!durations.length) return immediate ? "استلام فوري" : null;
  const from = /contract/.test(text) ? " من التعاقد" : "";
  const grace = /grace/.test(text) ? " + سنة سماح" : "";
  const by = /plan/.test(text) ? "حسب الخطة" : "حسب الوحدة";
  if (immediate) return durations.length > 1 || /\bto\b/.test(text) ? `من استلام فوري لـ ${durationAr(durations[durations.length - 1])} ${by}` : `استلام فوري أو خلال ${durationAr(durations[0])}`;
  if (durations.length > 1) return `الاستلام من ${durationAr(durations[0])} لـ ${durationAr(durations[durations.length - 1])} ${by}${from}`;
  return `الاستلام خلال ${durationAr(durations[0])}${from}${grace}${phaseNote}`;
}

// ---------------------------------------------------------------- finishing

// Palm Hills and Mountain View sheet codes: FF = fully finished, CS = core and shell ("AP-FFI", "VDLC-ACS-I").
const FINISH_CODE = /^(?:PH One[ -])?(?:[A-Z]{1,5}[ -])?[A-Z]{0,4}?(FFA?|CS)I{0,4}(?:[ -][A-Z0-9]{1,5}){0,3}$/;
const FINISH_WORDS = /finish|furnish|core\s*(?:&|and)\s*shell|red brick|flex[iy]|space only|local plus|^fully serviced/;
// Sheet codes nobody could read: nothing is shown.
// Codes nobody has explained yet (ASC1, Palmet-OFII): nothing is shown. Local Plus is SODIC's fully finished spec.
const FINISH_UNKNOWN = new Set(["asc1", "palmet-ofii", "finishing not specified"]);
// Core & Shell is "بدون تشطيب": SODIC lists Core and Shell, Semi-Finished and Finished as three kinds in one
// sheet, and IL Cazar writes "Core & Shell (بدون تشطيب)" (ChatGPT review of the developers' files, 13 Dec 2026).
const FULL = "تشطيب كامل", SEMI = "نصف تشطيب", NONE = "بدون تشطيب";
const PASSED_DATE = "محتاج تأكيد من المطور (الميعاد المعلن عدّى)";

function finishLevel(part) {
  if (/not finished|unfinished|space only/.test(part)) return NONE;
  if (/red brick/.test(part)) return "طوب أحمر";
  if (/core\s*(?:&|and)\s*shell/.test(part)) return NONE;
  if (/semi[ -]?finish/.test(part)) return SEMI;
  if (/80%/.test(part)) return "تشطيب 80%";
  if (/flex[iy]/.test(part)) return "تشطيب فليكسي (3/4 تشطيب)";
  if (/basic finish/.test(part)) return "تشطيب أساسي";
  if (/medical finishing/.test(part)) return "تشطيب طبي متخصص";
  if (/finish|lux|local plus/.test(part)) return FULL;
  if (/furnish|serviced/.test(part)) return FULL;
  return "";
}

/** The finishing of a unit or project, or null when the text is not a finishing text. */
function finishingAr(value) {
  const raw = norm(value);
  const text = raw.toLowerCase();
  if (!text || raw.length > 110 || /[؀-ۿ]/.test(text)) return null;
  if (FINISH_UNKNOWN.has(text)) return "";
  const code = raw.match(FINISH_CODE);
  if (code) return code[1] === "CS" ? NONE : FULL;
  // "Fully Finished Apartment" is a unit type, not a finishing line.
  if (!FINISH_WORDS.test(text) || (HOME_TYPE.test(text) && !/apartment door/.test(text))) return null;
  if (/^fully serviced/.test(text)) return `${FULL} وخدمة فندقية`;
  if (/finishing price included/.test(text)) return "السعر شامل التشطيب";
  if (/optional finishing|finishing packages?\b/.test(text) && !/fully|semi|core/.test(text)) return "التشطيب اختياري";
  // Several levels in one text ("Greens: Core & Shell; Parkway: Fully Finished"): said plainly, never one of them.
  const parts = text.replace(/\(.*?\)/g, " ").split(/;/).map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) {
    const levels = [...new Set(parts.map(finishLevel).filter(Boolean))];
    return levels.length > 1 ? `حسب الوحدة: ${levels.join(" أو ")}` : levels[0] || "";
  }
  const level = finishLevel(text.replace(/\(.*?\)/g, " "));
  if (!level) return "";
  const without = /without/.test(text);
  const extras = [];
  if (/\bac'?s?\b|ac’s|air condition|vrf/.test(text)) extras.push("التكييفات");
  if (/kitchen/.test(text)) extras.push("المطبخ");
  if (/dressing/.test(text)) extras.push("الدريسنج");
  if (/appliances/.test(text)) extras.push("الأجهزة");
  if (!without && /(?:^|[^-])\b(?:fully )?furnished|furniture/.test(text) && !/semi[ -]?furnished|half furnished/.test(text)) extras.push("الفرش");
  const tail = /semi[ -]?furnished|half furnished/.test(text) ? " ونص فرش" : "";
  const lux = /ultra|super lux/.test(text) ? " ألترا سوبر لوكس" : "";
  if (!extras.length) return `${level}${lux}${tail}`;
  return `${level}${lux} ${without ? "من غير " : "ب"}${extras.join(" و")}${tail}`;
}

// The first quote uses only current, already rendered evidence. Don't
// turn a rough monthly figure into part of a firm announcement.
function firstPresentation(wording, confirmed) {
  return presentation(wording, confirmed, false);
}

function presentation(wording, confirmed, en) {
  if (!wording?.price || !wording?.dated || (confirmed &&
      (typeof confirmed.spoken !== "string" || !confirmed.spoken.trim()))) return null;
  const publicParts = [wording.before_price, wording.price, wording.dated].filter(Boolean);
  if (!publicParts.every(value => typeof value === "string" && (en
    ? hasLatin(value) && !/\p{Script=Arabic}/u.test(value)
    : /\p{Script=Arabic}/u.test(value) && !hasLatin(value)))) return null;
  const payment = confirmed?.spoken;
  if (payment !== undefined && (typeof payment !== "string" || payment !== payment.trim())) return null;
  const parts = [wording.before_price, wording.price, payment, wording.dated].filter(Boolean)
    .map((value) => value === payment ? value : value.trim().replace(/[.۔]+$/u, ""));
  let line = "";
  for (const part of parts) line += line ? (/[.!؟۔]$/u.test(line) ? " " : ". ") + part : part;
  if (!/[.!؟۔]$/u.test(line)) line += ".";
  return line.length <= 3000 ? line : null;
}

// The MCP owns confirmed_payment.spoken. Never translate or shorten it,
// or serve just the price when the available schedule is Arabic-only.
function pricePresentations(wording, confirmed) {
  const first_presentation = firstPresentation(wording, confirmed);
  if (!first_presentation) return { requires_review: true };
  const { en, ...original } = wording;
  const english = !confirmed || (hasLatin(confirmed.spoken) && !/[\u0621-\u064a]/u.test(confirmed.spoken));
  const ready = english && presentation(en, confirmed, true);
  return { ...original, first_presentation, ...(ready ? { first_presentation_en: ready } : {}) };
}

module.exports = { MONTH, norm, hasLatin, durationAr, deliveryAr, finishingAr, firstPresentation, pricePresentations };
