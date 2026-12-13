"use strict";
// Answer block under «في سطور» (Dec 2026 organic plan, template test on two projects).
// One short answer to the buyer question "بكام شقة غرفتين في X؟", built only from one live unit row:
// price, size, down payment, years, finishing and the delivery written in the offer. Nothing is
// typed by hand, so the block never disagrees with the facts box or the units table.
// Rules (docs/BUILD-RULES.md + the reviewed plan):
// - Only units updated in the last 30 days; otherwise no block (no stale example).
// - Homes only: offices, shops, clinics and the like are never the example.
// - A missing value says «غير متاح»; the first-year total is not shown (no per-unit schedule).
// - No date in the block: the update date lives on the project («في سطور»).
// - Not added to FAQPage or any other schema.
const text = (value) => String(value ?? "").trim();
const num = (value) => { const n = Number(text(value).replace(/,/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };
const egp = (value) => new Intl.NumberFormat("en-US").format(Math.round(value));
const COMMERCIAL = /office|clinic|retail|shop|commercial|pharmacy|admin|f&b|kiosk|مكتب|عيادة|محل|تجاري|إداري|صيدلية/i;
const NON_APARTMENT = /villa|town|twin|duplex|chalet|family house|standalone|cabin|فيلا|تاون|توين|دوبلكس|شاليه/i;
const MAX_AGE_DAYS = 30;

// Projects that show the block. Add a project here only after its numbers were checked by hand.
const ANSWER_PROJECTS = {
  // nameAr: the Arabic name people search, used in the question (the page's own name can be Latin).
  "district-5--marakez": { nameAr: "كمبوند ديستريكت 5" },
  "hydepark-new-cairo--hydepark-developments": {
    nameAr: "هايد بارك التجمع",
    // Ahmed, 10 Dec 2026: One Hyde Park is a new phase of this project with its own page.
    phase: { name: "وان هايد بارك", href: "/projects/one-hyde-park--hyde-park" },
  },
};

function isHome(unit) { return !COMMERCIAL.test(text(unit?.unit_type)); }
function isApartment(unit) {
  const type = text(unit?.unit_type);
  if (!type || !isHome(unit)) return false;
  if (/penthouse|بنتهاوس/i.test(type)) return true;
  return !NON_APARTMENT.test(type);
}
function bedrooms(unit) {
  const value = `${text(unit?.bedrooms_text)} ${text(unit?.unit_type)}`;
  if (/studio|استوديو/i.test(value)) return 0;
  const match = value.match(/(\d+)(?:\.0)?\s*(?:b\b|br\b|bed|غرف|غرفة)/i) || text(unit?.bedrooms_text).match(/^(\d)(?:\.0)?$/);
  return match ? Number(match[1]) : null;
}
function percent(value) { const m = text(value).match(/(\d+(?:\.\d+)?)\s*%/); return m ? Number(m[1]) : null; }
function years(value) { const m = text(value).match(/(\d+(?:\.\d+)?)\s*(?:years?|yrs?|سنين|سنوات|سنة|عام)/i); return m ? Number(m[1]) : null; }
function finishingAr(value) {
  const v = text(value).toLowerCase();
  if (!v) return "";
  // Same wording as the unit cards (_field-text.cjs), codes included.
  const shared = require("./_field-text.cjs").finishingAr(text(value));
  if (shared !== null) return shared;
  if (/core|shell|بدون|طوب/.test(v)) return "بدون تشطيب";
  if (/semi|نص|نصف/.test(v)) return "نصف تشطيب";
  if (/fully|full|كامل|متشطب/.test(v)) return "تشطيب كامل";
  return /[؀-ۿ]/.test(v) ? text(value) : "";
}
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
// The delivery written in the offer, and whether that written date has already passed.
function deliveryAr(value, now) {
  const v = text(value);
  if (!v) return { text: "", passed: false };
  if (/ready|immediate|فوري|جاهز/i.test(v)) return { text: "الوحدة مكتوب عليها استلام فوري", passed: false };
  const iso = v.match(/(20[2-4]\d)-(\d{2})(?:-(\d{2}))?/);
  const named = v.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(20[2-4]\d)/i);
  if (iso || named) {
    const year = Number(iso ? iso[1] : named[2]);
    const month = iso ? Number(iso[2]) - 1 : MONTHS[named[1].toLowerCase()];
    const end = new Date(Date.UTC(year, month + 1, 0));
    return { text: `ميعاد الاستلام المكتوب في العرض ${MONTHS_AR[month]} ${year}`, passed: end.getTime() < now.getTime() };
  }
  const year = require("./_page-consistency.cjs").deliveryYear(v);
  if (year) return { text: `ميعاد الاستلام المكتوب في العرض ${year}`, passed: Number(year) < now.getUTCFullYear() };
  const count = v.match(/(\d+(?:\.\d)?)\s*(?:years?|سن)/i);
  if (count) return { text: `الاستلام المكتوب في العرض بعد ${Number(count[1]) === 1 ? "سنة" : Number(count[1]) === 2 ? "سنتين" : `${count[1]} سنين`} (من غير تاريخ بداية)`, passed: false };
  return { text: "", passed: false };
}

/**
 * @param {{slug: string, nameAr: string, units?: object[], unitHref?: (unit: object) => string, now?: Date}} input
 * @returns {null | {question: string, lines: string[], unitHref: string, phase: null | {name: string, href: string}}}
 */
function projectAnswer(input) {
  const config = ANSWER_PROJECTS[text(input?.slug)];
  if (!config) return null;
  const now = input.now instanceof Date ? input.now : new Date();
  const fresh = (Array.isArray(input.units) ? input.units : []).filter((unit) => {
    const time = Date.parse(text(unit?.last_updated_at));
    return num(unit?.starting_price) && Number.isFinite(time) && now.getTime() - time <= MAX_AGE_DAYS * 864e5;
  });
  const apartments = fresh.filter(isApartment);
  const twoBed = apartments.filter((unit) => bedrooms(unit) === 2);
  const pool = twoBed.length ? twoBed : apartments.length ? apartments : fresh.filter(isHome);
  if (!pool.length) return null;
  const unit = [...pool].sort((a, b) => num(a.starting_price) - num(b.starting_price))[0];
  const name = text(config.nameAr) || text(input.nameAr);
  const what = twoBed.length ? "شقة غرفتين" : apartments.length ? "شقة" : "وحدة سكنية";
  const price = num(unit.starting_price);
  const size = num(unit.area_sqm);
  const down = percent(unit.down_payment_text);
  const term = years(unit.installments_text);
  const finishing = finishingAr(unit.finishing);
  const delivery = deliveryAr(unit.delivery_text, now);
  const lines = [
    `أقل ${what} اتحدث سعرها عندنا في آخر ${MAX_AGE_DAYS} يوم في ${name}${size ? ` مساحتها ${egp(size)} م²` : ""} وسعرها ${egp(price)} جنيه.`,
    `المقدم: ${down !== null ? `${down}%${down > 0 ? ` يعني ${egp(price * down / 100)} جنيه` : ""}` : "غير متاح"}، والتقسيط: ${term ? `على ${term === 1 ? "سنة" : `${term} سنين`}` : "غير متاح"}.`,
    `التشطيب: ${finishing || "غير متاح"}. ${delivery.text ? `${delivery.text}${delivery.passed ? "، والتاريخ ده عدّى، فاسأل عن حالة الاستلام الفعلية قبل ما تعتبرها جاهزة" : ""}.` : "ميعاد الاستلام: غير متاح."}`,
    "إجمالي اللي هتدفعه في أول سنة: غير متاح، لأن جدول الدفعات بعد المقدم مش عندنا للوحدة دي.",
  ];
  return {
    question: `بكام ${what} في ${name}؟`,
    lines,
    unitHref: typeof input.unitHref === "function" ? text(input.unitHref(unit)) : "",
    phase: config.phase || null,
  };
}

function escapeHtml(value) {
  return text(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
// Tailwind classes shared with src/components/ProjectAnswer.tsx (Tailwind only scans src/).
const ANSWER_CLASSES = {
  section: "mt-4 max-w-4xl rounded-2xl border border-[#d9b87c]/40 bg-white/5 p-5",
  title: "text-base font-bold text-[#ecd9ae]",
  line: "mt-2 leading-7 text-white/85",
  link: "font-bold text-[#f0bd4f] underline underline-offset-4 hover:text-white",
  links: "mt-3 flex flex-wrap gap-4 text-sm",
};
function projectAnswerHtml(answer) {
  if (!answer) return "";
  const c = ANSWER_CLASSES;
  const links = [
    answer.unitHref ? `<a class="${c.link}" href="${escapeHtml(answer.unitHref)}">شوف الوحدة دي وتفاصيلها ←</a>` : "",
    answer.phase ? `<a class="${c.link}" href="${escapeHtml(answer.phase.href)}">${escapeHtml(`أسعار مرحلة ${answer.phase.name} الجديدة ←`)}</a>` : "",
  ].filter(Boolean).join("");
  return `<section class="${c.section}" aria-label="${escapeHtml(answer.question)}"><h2 class="${c.title}">${escapeHtml(answer.question)}</h2>${answer.lines.map((line) => `<p class="${c.line}">${escapeHtml(line)}</p>`).join("")}${links ? `<p class="${c.links}">${links}</p>` : ""}</section>`;
}

module.exports = { projectAnswer, projectAnswerHtml, ANSWER_PROJECTS, ANSWER_CLASSES };
