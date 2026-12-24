"use strict";
// The stored project articles (projects.article_sections) were written by an older generator that pasted the raw
// field values into Arabic sentences («المقدم المسجل: 5% + 5% after 3 شهور، ونظام السداد: ...») and sometimes opened
// a paragraph with an internal line («User confirmed delivery on 2026-07-16.», «X by Y - Apartment - from 70 sqm -
// ...»). The static and React pages run every stored paragraph through this before showing it (14 Dec 2026), so the
// values read like the rest of the page (_display-text.cjs) and internal lines never reach a buyer.
const { arabicDisplay } = require("./_display-text.cjs");
const { publicPayment } = require("./_cash-discount.cjs");

const ARABIC = /[؀-ۿ]/g;
const count = (text, re) => (String(text).match(re) || []).length;
const hasLatinWord = (text) => /[A-Za-z]{2,}/.test(String(text));

// The boilerplate sentence the generator put after an internal line.
const PAGE_NOTE = "تعرض الصفحة المعلومات المسجلة لدى Tycoons";

// Phrases the field translator does not know, seen in the stored articles.
const PHRASES = [
  [/installments available up to/gi, "installments up to"],
  [/plans start from (\d+(?:\.\d+)?%) down payment/gi, "مقدم من $1"],
  [/[;،,]?\s*staged payments per latest availability/gi, ""],
];

/** A value pasted into a sentence, in the page's Arabic; an Arabic value is kept as written. */
function valueAr(value) {
  let raw = String(value || "").trim();
  if (!raw) return raw;
  if (/^\d{4,}$/.test(raw)) return `${Number(raw).toLocaleString("en-US")} جنيه`;
  for (const [re, to] of PHRASES) raw = raw.replace(re, to).trim();
  if (!hasLatinWord(raw) && !/\d{4}-\d\d-\d\d/.test(raw)) return raw;
  const shown = String(arabicDisplay(raw) || "").trim() || raw;
  if (!hasLatinWord(shown)) return shown;
  // Still English somewhere: keep only the parts that read in Arabic.
  const parts = shown.split(/\s*[؛;]\s*/).filter((part) => part && !hasLatinWord(part));
  return parts.length ? parts.join("؛ ") : "حسب الخطة المتاحة وقت الحجز";
}

/** The delivery value of «وموعد الاستلام المسجل: …»: a doubled «الاستلام:» is dropped before reading it. */
function deliveryValueAr(value) {
  const raw = String(value || "").trim().replace(/^الاستلام\s*:\s*/, "");
  if (!hasLatinWord(raw) && !/\d{4}-\d\d-\d\d/.test(raw)) return raw;
  const shown = String(arabicDisplay(raw) || "").trim();
  return shown || "محتاج تأكيد من المطور";
}

function articleParagraphAr(paragraph) {
  let text = String(paragraph == null ? "" : paragraph);
  // 1. An internal or raw English line before the page note is dropped.
  const at = text.indexOf(PAGE_NOTE);
  if (at > 0) {
    const before = text.slice(0, at);
    // A line with hardly any Arabic («X by Y - Apartment - … - delivery 2 سنوات»), not a sentence that only opens with
    // the project's English name («Linea Commercial Patio Oro مشروع من La Vista …»).
    const arabicWords = before.replace(/سنة|سنوات|سنين|شهور|شهر/g, "");
    if (count(arabicWords, ARABIC) < 8 || /^\s*(User confirmed|Confirmed WhatsApp)/i.test(before)) text = text.slice(at);
  }
  text = text.replace(/^\s*(?:User confirmed|Confirmed WhatsApp inventory)[^.]*\.\s*/i, "");
  // 2. «المقدم المسجل: X، ونظام السداد: Y. السعر النهائي …»
  text = text.replace(/(المقدم المسجل:\s*)(.+?)(،\s*ونظام السداد:\s*)(.+?)(\.\s+السعر النهائي)/, (_, a, down, b, plan, c) => {
    // A "down payment" that is only a cash discount is not said on a page (_cash-discount.cjs): the instalments stay.
    const shown = publicPayment(down);
    return shown ? `${a}${valueAr(shown)}${b}${valueAr(plan)}${c}` : `نظام السداد: ${valueAr(plan)}${c}`;
  });
  // 3. «… وموعد الاستلام المسجل: V هي نقاط أساسية في التقييم.»
  text = text.replace(/(موعد الاستلام المسجل:\s*)(.+?)(\s+هي نقاط أساسية)/, (_, a, value, b) => `${a}${deliveryValueAr(value)}${b}`);
  return text;
}

module.exports = { articleParagraphAr };
