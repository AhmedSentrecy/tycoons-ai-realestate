"use strict";
// One Arabic wording for the short data fields every page shows: delivery, finishing, bedrooms and the
// project-level payment lines (site review of 13 Dec 2026).
// Before this file the server-rendered pages, the static pages and the React pages each translated these
// fields with their own function. They disagreed ("Ready to move" was «استلام فوري» on one and «جاهز
// للاستلام» on another), raw data reached buyers ("2029-06-30", "OFF PLAN - 2.5", "AP-FFI", "Immediate") and
// 2,800 units showed their finishing in English on the server-rendered pages.
// fieldAr(value) is called first by all three (arabicDisplay, data-pages arabicField, src/lib/arabicFields):
//   a string  = the value is one of these fields and this is its Arabic ("" = nothing a buyer should read);
//   null      = not one of these fields: the caller's own translation runs as before.
// Tested on every distinct value the site had on 13 Dec 2026: scripts/test-field-text.cjs.

// The owner review server uses this same implementation for unit disclosures.
const { MONTH, norm, hasLatin, durationAr, deliveryAr, finishingAr } = require("../lib/brain/fields.cjs");

// ---------------------------------------------------------------- bedrooms

/** "3 Bedrooms + Nanny" -> "3 غرف نوم + غرفة ناني"; "Not specified" -> ""; null when not a bedrooms text. */
function bedroomsAr(value) {
  const text = norm(value).toLowerCase();
  if (text === "not specified") return "";
  const match = text.match(/^(\d)\s*(?:bedrooms?|beds?|br|bhk)(\s*\+\s*(?:nanny|maid)(?:'?s)?(?: room)?)?$/);
  if (!match) return null;
  const count = Number(match[1]);
  return `${count === 1 ? "غرفة نوم" : count === 2 ? "غرفتين نوم" : `${count} غرف نوم`}${match[2] ? " + غرفة ناني" : ""}`;
}

// ---------------------------------------------------------------- project-level payment lines

/** A down payment or installments line written with English words ("5% + 5% after 3 months"); null when not one. */
function paymentAr(value) {
  const raw = norm(value);
  let text = raw.toLowerCase();
  if (!text || raw.length > 110 || /[؀-ۿ]/.test(text)) return null;
  if (text === "cash") return "كاش";
  if (/^(?:egp\s*)?[\d,]{5,}$/.test(text)) return `${new Intl.NumberFormat("en-US").format(Number(text.replace(/[^\d]/g, "")))} جنيه`;
  const years = (count) => durationAr(Number(count) * 12);
  const installments = text.match(/^(?:installments? )?(?:rest )?over (\d+(?:\.\d+)?) years?( equal installments)?$/);
  if (installments) return `${/^rest/.test(text) ? "الباقي على" : "تقسيط على"} ${years(installments[1])}${installments[2] ? " أقساط متساوية" : ""}`;
  const equal = text.match(/^(\d+(?:\.\d+)?) years? equal installments$/);
  if (equal) return `${years(equal[1])} أقساط متساوية`;
  const quarterly = text.match(/^quarterly over (\d+) years?$/);
  if (quarterly) return `أقساط ربع سنوية على ${years(quarterly[1])}`;
  const upTo = text.match(/^(?:installments available )?up to (\d+) years?(?: installments)?(?:;.*)?$/);
  if (upTo) return `حتى ${years(upTo[1])}`;
  const range = text.match(/^(\d+)\s*–\s*(\d+) years?$/);
  if (range) return `من ${range[1]} لـ ${years(range[2])}`;
  const extendable = text.match(/^(\d+) years?, extendable to (\d+)/);
  if (extendable) return `${years(extendable[1])} (وممكن تتمد لـ ${extendable[2]})`;
  if (!text.includes("%")) return null;
  if (/cash payment/.test(text)) {
    const discount = text.match(/(\d+(?:\.\d+)?)% discount/);
    return discount ? `كاش بخصم ${discount[1]}%` : "كاش";
  }
  if (/over \d+ years|discount|schedule|varies/.test(text)) return "";
  text = text
    .replace(new RegExp(`\\b${MONTH}[\\s\\-/]*20[2-4]\\d`, "g"), " ")
    .replace(/\bwhere shown\b|\bfirst payment\b|\bdown payment\b|\bdp\b/g, " ")
    .replace(/\breservation(?: payment)?\b/g, "حجز")
    .replace(/\bafter (\d+) months?\b/g, (_, n) => `بعد ${durationAr(Number(n))}`)
    .replace(/\bafter (\d+) years?\b/g, (_, n) => `بعد ${years(n)}`)
    .replace(/\bafter (\d+) days?\b/g, "بعد $1 يوم")
    .replace(/\bwith 1st installment\b/g, "مع أول قسط")
    .replace(/\bwith 2nd installment\b/g, "مع تاني قسط")
    .replace(/\b(?:on )?delivery\b/g, "عند الاستلام")
    .replace(/\bcontract(?: payment)?\b/g, "عند التعاقد")
    .replace(/\s+or\s+/g, " أو ")
    .replace(/(\d)\.(\d)0%/g, "$1.$2%")
    .replace(/%\s+(?=\d)/g, "% + ")
    .replace(/\s+/g, " ")
    .replace(/\s*\+\s*$/, "")
    .trim();
  return hasLatin(text) ? "" : text;
}

/**
 * A data-entry note about the source file ("12Y / 10Y / 8Y payment options shown in source PDF"): the plan lengths
 * it names, or nothing. Never the note itself.
 */
function sourceNoteAr(value) {
  const text = norm(value).toLowerCase();
  if (!/source|schedule|\bpdf\b|payment (?:options|columns)|promotion/.test(text)) return null;
  const lengths = [...text.matchAll(/(\d+(?:\.\d+)?)\s*y\b/g)].map((match) => match[1]);
  if (lengths.length) return `${lengths.join(" أو ")} سنوات`;
  const promo = text.match(/^(\d+)-year promotion/);
  return promo ? durationAr(Number(promo[1]) * 12) : "";
}

/**
 * The Arabic of one stored field value when it is a delivery, finishing, bedrooms or payment text; null otherwise.
 * A plain duration ("4 years", "10 years") is left to the caller: it reads the same for delivery and installments.
 */
function fieldAr(value, now = new Date()) {
  const raw = norm(value);
  if (!raw || /^\d+(?:\.\d+)?\s*(?:years?|months?)$/i.test(raw) || /^\d+(?:\.\d+)?%$/.test(raw)) return null;
  const span = raw.toLowerCase().match(/^(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*(years?|months?)$/);
  if (span) return /^y/.test(span[3]) ? `من ${span[1]} لـ ${durationAr(Number(span[2]) * 12)}` : `من ${durationAr(Number(span[1]))} لـ ${durationAr(Number(span[2]))}`;
  for (const read of [sourceNoteAr, bedroomsAr, finishingAr, (v) => deliveryAr(v, now), paymentAr]) {
    const result = read(raw);
    if (result !== null) return result;
  }
  return null;
}

module.exports = { sourceNoteAr, fieldAr, deliveryAr, finishingAr, bedroomsAr, paymentAr, durationAr };
