"use strict";

const { fillPriceTokens } = require("../../netlify/functions/_price-tokens.cjs");
const { localizedProjectContent, renderSections: renderLocalizedSections, hasIndexableContent } = require("../../netlify/functions/_localized-project-content.cjs");
const { showcaseHtml } = require("../../netlify/functions/_project-showcase.cjs");
// Buyer FAQ computed from the live units (shared with the React project page; needs `node --import tsx`).
const { buildProjectFaq, isCuratedFaq, cleanPublicFaq } = require("../../src/lib/projectFaq.ts");
const { stripInternalNotes, arabicDisplay, arabicProse, unitsAr, countAr, priceShortAr } = require("../../netlify/functions/_display-text.cjs");

const { pageShell } = require("./page-shell.cjs");
const { shellHeaderHtml, shellFooterHtml, breadcrumbHtml, withToc, SHELL_CSS } = require("../../netlify/functions/_site-nav.cjs");
const { imgSrcAttrs, heroSrcAttrs } = require("../../netlify/functions/_images.cjs");
const { developerArabic } = require("../../netlify/functions/_developer-names.cjs");
const { buildProjectSchemas } = require("../../netlify/functions/_project-schema.cjs");
const { projectFacts, projectFactsHtml, lastPriceUpdate } = require("../../netlify/functions/_project-facts.cjs");
const { projectAnswer, projectAnswerHtml } = require("../../netlify/functions/_project-answer.cjs");
const { unitPath } = require("../../netlify/functions/_unit-url.cjs");
const { windowHtml, windowSentence } = require("../../netlify/functions/_payment-window.cjs");
const { offersSectionHtml, offerKeywords, launchFaqItems, liveOffers } = require("../../netlify/functions/_project-offers.cjs");
const { numbersFaqReport, numbersFaqHtml } = require("../../netlify/functions/_numbers-faq.cjs");
const { unitTypeAr, bedroomsAr, arabicHeroLine, defaultHeroLine, hasLatinWords, arabicKeywords } = require("../../netlify/functions/_unit-labels.cjs");
const { renderSafeMarkdown, priceDateNoteHtml } = require("../../netlify/functions/_article-render.cjs");
const { topicOf, dropCoveredSections, unlinkSelf, deliveryYear, durationMonths, durationAr, pageNumberConflicts, feddanOnly } = require("../../netlify/functions/_page-consistency.cjs");
const { publicEditorialMarkdown, developerInfo, arabicProjectName, isApartmentUnit, APARTMENT_PAGE_ANCHORS, apartmentPageLive, areaFor, planAnswerAr, finishingAnswerAr, deliveryAnswerAr } = require("../../netlify/functions/_seo-utils.cjs");
// Arabic headings use the searched Arabic name ("كمبوند بلوم فيلدز المستقبل سيتي"), never the Latin name alone.
const headingName = (project) => arabicProjectName(project.slug) || project.name;
// Short project name for section headings (Dec 2026): the H1 keeps the full search name, the h2s say
// "سوديك ايست" instead of repeating "كمبوند سوديك ايست هليوبوليس الجديدة من سوديك — SODIC East".
function shortHeadingName(project, areaAr = "") {
  const full = headingName(project);
  // Reviewed search names (src/content/project-names-ar.json) are already chosen for headings: keep them.
  if (arabicProjectName(project.slug)) return full;
  const escapeRe = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let name = String(full).split(/\s+—\s+/)[0].trim()
    .replace(/\s+من\s+[^]+$/, "")
    .replace(/\s+في\s+[^]+$/, "");
  if (areaAr) name = name.replace(new RegExp(`\\s+${escapeRe(areaAr)}$`), "");
  name = name.replace(/^(?:كمبوند|قرية|منتجع|مشروع)\s+/, "").trim();
  return /[\u0600-\u06ff]/.test(name) && name.split(/\s+/).length >= 1 && name.length >= 4 ? name : full;
}

// Arabic H1/title for the top projects (audit SEO-07); same file as the server and React pages.
const PROJECT_NAMES_AR = require("../../src/content/project-names-ar.json").projects;

const SITE_URL = "https://tycoons-inv.com";

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function text(value) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function numberValue(value) {
  const parsed = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function arrayValue(value) {
  return Array.isArray(value) ? value : [];
}

function urls(...values) {
  return [...new Set(values.flatMap((value) => text(value).split(",")).map((url) => url.trim()).filter(Boolean))];
}

function formatPrice(value) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(numberValue(value));
}

// One delivery line for the project sidebar that agrees with the units and the FAQ:
// several delivery years across the units -> "الاستلام من 2028 لـ 2030 حسب الوحدة".
function deliverySummary(units, projectDelivery) {
  const texts = (units || []).map((unit) => text(unit.delivery_text)).filter(Boolean);
  if (texts.some((value) => /ready|immediate|فوري|جاهز/i.test(value)) && texts.every((value) => /ready|immediate|فوري|جاهز/i.test(value))) return "استلام فوري";
  const years = [...new Set(texts.map(deliveryYear).filter(Boolean))].sort();
  if (years.length > 1) return `الاستلام من ${years[0]} لـ ${years[years.length - 1]} حسب الوحدة`;
  // Durations instead of years ("within 3 months", "in 4.5 years"): the sidebar must agree with
  // the unit cards, never quote the project's single line when the units differ (audit Nov 2026:
  // sidebar "الاستلام خلال سنة" next to a duplex delivered within 3 months).
  if (!years.length) {
    const months = [...new Set(texts.map(durationMonths).filter((value) => value !== null))].sort((a, b) => a - b);
    if (months.length > 1) return months[0] === 0
      ? `فيه وحدات استلام فوري، والباقي خلال ${durationAr(months[months.length - 1])}`
      : `الاستلام من ${durationAr(months[0])} لـ ${durationAr(months[months.length - 1])} حسب الوحدة`;
    if (months.length === 1) return months[0] === 0 ? "استلام فوري" : `الاستلام خلال ${durationAr(months[0])}`;
  }
  const projectLine = arabicField(projectDelivery);
  if (projectLine) return /استلام/.test(projectLine) ? projectLine : `الاستلام: ${projectLine}`;
  return years.length ? `الاستلام ${years[0]}` : "";
}

// The plan under «الأسعار تبدأ من»: the cheapest unit's own plan, or the project's labelled «خطة المشروع».
function priceBoxHtml(units, project) {
  const box = require("../../netlify/functions/_payment-plans.cjs").priceBoxPlan(units, project, (value) => arabicField(value));
  if (!box.lines.length) return "";
  const title = box.label === "project" ? "خطة المشروع" : "خطة الوحدة دي";
  return `<p class="mt-3 text-xs text-white/50">${title}</p>${box.lines.map((line) => `<p class="mt-1 text-sm text-white/70">${escapeHtml(line)}</p>`).join("")}`;
}

function replaceTokens(value, minPrice, minArea, maxArea, dated = false, units = []) {
  // Arabic project pages: stray English words in stored copy ("Availability") read in Arabic.
  const base = arabicProse(text(value))
    .replaceAll("{{min_area}}", String(minArea))
    .replaceAll("{{max_area}}", String(maxArea));
  // Live price tokens and the developer-price date (Dec 2026, _price-tokens.cjs), same as the live page.
  if (!units.length) return base.replaceAll("{{min_price}}", formatPrice(minPrice)).replace(/\{\{(?:live_prices|live_price_m2|price_m2|price_date|min_price:[^}]*)\}\}/g, "").trim();
  return fillPriceTokens(base, units, { dated });
}

function arabicField(value, fallback = "") {
  // Internal data-entry notes ("shown in source PDF" …) never reach the page.
  // Delivery, finishing, bedrooms and payment lines: the same wording as every other page (_display-text.cjs).
  if (require("../../netlify/functions/_field-text.cjs").fieldAr(value) !== null) return require("../../netlify/functions/_display-text.cjs").arabicDisplay(value) || fallback;
  const source = stripInternalNotes(text(value).replace(/\s+/g, " "));
  if (!source) return fallback;
  const exact = {
    apartment: "شقة", studio: "ستوديو", duplex: "دوبلكس", penthouse: "بنتهاوس",
    chalet: "شاليه", villa: "فيلا", "standalone villa": "فيلا مستقلة", "twin house": "توين هاوس",
    twinhouse: "توين هاوس", "twin villa": "توين فيلا",
    townhouse: "تاون هاوس", "town house": "تاون هاوس", office: "مكتب إداري",
    clinic: "عيادة", "commercial unit": "وحدة تجارية", retail: "محل تجاري",
    "core & shell": "بدون تشطيب", "core and shell": "بدون تشطيب",
    "fully finished": "تشطيب كامل", finished: "متشطب", "semi finished": "نصف تشطيب",
    "immediate delivery": "استلام فوري", "ready to move": "جاهز للاستلام",
  }[source.toLowerCase()];
  if (exact) return exact;
  return arabicDisplay(source
    .replace(/(\d+)\s+bedrooms?/gi, (_, n) => (Number(n) === 1 ? "غرفة نوم واحدة" : Number(n) === 2 ? "غرفتين نوم" : Number(n) <= 10 ? `${n} غرف نوم` : `${n} غرفة نوم`))
    .replace(/\bstandalone villa\b/gi, "فيلا مستقلة")
    .replace(/\btwin\s*house\b/gi, "توين هاوس")
    .replace(/\btown\s*house\b/gi, "تاون هاوس")
    .replace(/\bapartment\b/gi, "شقة")
    .replace(/\bpenthouse\b/gi, "بنتهاوس")
    .replace(/\bduplex\b/gi, "دوبلكس")
    .replace(/\bchalet\b/gi, "شاليه")
    .replace(/\bvilla\b/gi, "فيلا")
    .replace(/\bcore\s*(?:&|and)\s*shell\b/gi, "بدون تشطيب")
    .replace(/\bfully finished\b/gi, "تشطيب كامل"));
}

function slugify(value) {
  return text(value)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function areaSlug(location) {
  const value = text(location).toLowerCase();
  if (/new heliopolis|هليوبوليس الجديد/.test(value)) return "new-heliopolis";
  if (/mostakbal/.test(value)) return "mostakbal-city";
  if (/new cairo|fifth settlement/.test(value)) return "new-cairo";
  if (/north coast|sahel|ras el/.test(value)) return "north-coast";
  if (/sokhna|galala/.test(value)) return "ain-sokhna";
  if (/zayed/.test(value)) return "sheikh-zayed";
  if (/new capital|administrative capital/.test(value)) return "new-capital";
  if (/october/.test(value)) return "october";
  if (/alamein/.test(value)) return "new-alamein";
  return slugify(location);
}

const AREA_NAMES = {
  "new-heliopolis": "هليوبوليس الجديدة",
  "mostakbal-city": "المستقبل سيتي",
  "new-alamein": "العلمين الجديدة",
  "new-cairo": "القاهرة الجديدة والتجمع",
  "north-coast": "الساحل الشمالي",
  "ain-sokhna": "العين السخنة",
  "sheikh-zayed": "الشيخ زايد",
  "new-capital": "العاصمة الإدارية الجديدة",
  october: "السادس من أكتوبر",
};

const AREA_FACTS = {
  "new-heliopolis": {
    context: "هليوبوليس الجديدة مدينة في شرق القاهرة بجانب الشروق، بين طريق السويس وطريق الإسماعيلية، وكمبونداتها قريبة من مدينتي والشروق.",
    buyerNote: "قارن مكان كل مشروع بين الطريقين وبُعده عن خدمات الشروق الشغالة، لأن المشوار اليومي بيفرق أكتر من سعر المتر.",
  },
  "mostakbal-city": {
    context: "مستقبل سيتي منطقة سكنية ناشئة على امتداد طريق السويس، قريبة من مدينتي والقاهرة الجديدة، وبقت من أكتر المناطق اللي المطورين بيطلقوا فيها مشاريع جديدة في السنين الأخيرة.",
    buyerNote: "غالبية المشاريع هنا لسه تحت الإنشاء بخطط سداد طويلة، فمراجعة سجل تسليم المطور مهمة قبل الحجز.",
  },
  "new-alamein": {
    context: "العلمين الجديدة مدينة ساحلية جديدة غرب الساحل الشمالي بدعم حكومي، وفيها مشاريع سكنية دائمة مش موسمية بس زي باقي الساحل.",
    buyerNote: "فرّق وانت بتقارن بين وحدات للسكن الدائم في العلمين الجديدة ووحدات موسمية في باقي الساحل الشمالي، لأن نمط الاستخدام والعائد المتوقع مختلف.",
  },
  "new-cairo": {
    context: "القاهرة الجديدة والتجمع الخامس من أكتر مناطق شرق القاهرة اكتمالاً من ناحية الخدمات — فيها الجامعة الأمريكية بالقاهرة (AUC)، مولات زي كايرو فيستيفال سيتي، ومدارس وجامعات دولية.",
    buyerNote: "المنطقة عليها طلب إيجاري وإعادة بيع من الأعلى في القاهرة الجديدة، خصوصاً في المشاريع المُسلَّمة أو القريبة من التسليم.",
  },
  "north-coast": {
    context: "الساحل الشمالي شريط القرى السياحية على طريق الإسكندرية-مطروح، ومعظم الوحدات فيه شاليهات وفيلات موسمية بتتباع بنظام الحجز المبكر قبل الصيف.",
    buyerNote: "افرق بين الاستخدام الشخصي والتأجير الموسمي وانت بتقارن الموقع جوه القرية والمسافة من الشاطئ، لأنها بتأثر على السعر أكتر من مساحة الوحدة نفسها.",
  },
  "ain-sokhna": {
    context: "العين السخنة أقرب شاطئ للقاهرة على خليج السويس، وده بيخليها خيار شائع لشاليه ويك إند بدل رحلة الساحل الشمالي الأطول.",
    buyerNote: "راجع مسافة القرية عن طريق السخنة السريع وجودة الخدمة الشتوية، لأن كتير من القرى بتقلل خدماتها بره موسم الصيف.",
  },
  "sheikh-zayed": {
    context: "الشيخ زايد امتداد غرب القاهرة بمحاذاة أكتوبر، وفيها خليط من الكمبوندات المُسلَّمة والمشاريع الجديدة، وقريبة من مولات زي مول العرب وهايبر وان.",
    buyerNote: "المنطقة عليها طلب سكني مستقر، فالمشاريع القريبة من المحاور الرئيسية عادة بتحافظ على سيولة إعادة بيع أعلى.",
  },
  "new-capital": {
    context: "العاصمة الإدارية الجديدة مدينة قيد الإنشاء شرق القاهرة، فيها الحي الحكومي والبرج الأيقوني، ومعظم مشاريعها السكنية لسه في مراحل تسليم مبكرة أو متوسطة.",
    buyerNote: "لأن كتير من الخدمات لسه بتتبني، قارن توقيت التسليم الفعلي للمشروع بجدول تسليم المرافق المحيطة قبل ما تعتمد على جدول المطور وحده.",
  },
  october: {
    context: "السادس من أكتوبر مدينة راسخة غرب القاهرة فيها جامعات وصناعات ومناطق سكنية جاهزة، وأسعارها عادة أقل من زايد على نفس المسافة من القاهرة.",
    buyerNote: "المشاريع الجاهزة أو القريبة من التسليم في أكتوبر عادة بتوفر بديل أرخص لمن يريد سكن غرب القاهرة بميزانية أقل من زايد.",
  },
};

const GENERIC_AREA_FACTS = {
  context: "المنطقة دي من مناطق العرض الحالية في قاعدة بيانات Tycoons، وبتُحدَّث بيانات المشاريع فيها باستمرار.",
  buyerNote: "راجع قرب المشروع من الطرق الرئيسية والخدمات القائمة فعليًا قبل المقارنة بمناطق تانية.",
};

function areaInfo(location) {
  const slug = areaSlug(location);
  return {
    slug,
    ar: AREA_NAMES[slug] || text(location) || "مصر",
    facts: AREA_FACTS[slug] || GENERIC_AREA_FACTS,
  };
}

function hashPick(seed, length) {
  let hash = 0;
  const value = String(seed || "");
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return length > 0 ? hash % length : 0;
}

function pick(bank, seed, salt = "") {
  return bank[hashPick(`${seed}:${salt}`, bank.length)];
}

function unitStats(unit, siblings) {
  const price = numberValue(unit.starting_price);
  const area = numberValue(unit.area_sqm);
  const siblingPrices = siblings.map((item) => numberValue(item.starting_price)).filter(Boolean);
  const siblingAreas = siblings.map((item) => numberValue(item.area_sqm)).filter(Boolean);
  const minPrice = siblingPrices.length ? Math.min(...siblingPrices) : price;
  const maxPrice = siblingPrices.length ? Math.max(...siblingPrices) : price;
  const minArea = siblingAreas.length ? Math.min(...siblingAreas) : area;
  const maxArea = siblingAreas.length ? Math.max(...siblingAreas) : area;
  const priceRank =
    siblingPrices.length < 2 ? "only" : price <= minPrice * 1.02 ? "cheapest" : price >= maxPrice * 0.98 ? "priciest" : "mid";
  const sizeRank =
    siblingAreas.length < 2 ? "only" : area >= maxArea * 0.98 ? "largest" : area <= minArea * 1.02 ? "smallest" : "mid";
  return { price, area, priceRank, sizeRank, siblingCount: siblings.length };
}

function rankClause(stats) {
  const parts = [];
  if (stats.siblingCount > 0) {
    if (stats.priceRank === "cheapest") parts.push("من أرخص الخيارات المتاحة حاليًا في المشروع");
    else if (stats.priceRank === "priciest") parts.push("من أعلى الوحدات سعرًا في المشروع، غالبًا لمساحة أو موقع مميز");
    if (stats.sizeRank === "largest") parts.push("أكبر مساحة متاحة من نفس المشروع");
    else if (stats.sizeRank === "smallest") parts.push("أصغر مساحة متاحة، خيار مناسب لميزانية أقل");
  }
  if (!parts.length) {
    parts.push(
      stats.siblingCount > 0
        ? `واحدة من ${stats.siblingCount + 1} خيارات متاحة حاليًا في المشروع`
        : "الخيار الوحيد الظاهر حاليًا من هذا المشروع في قاعدة بياناتنا",
    );
  }
  return parts.join(" و");
}

const UNIT_INTRO_BANK = [
  (u) => `${u.unitType} بمساحة ${u.area} م² جوه ${u.projectName} من ${u.developer}، في ${u.areaAr}. ${u.rank}. السعر يبدأ من ${u.price}، والاستلام ${u.delivery}.`,
  (u) => `لو بتدوّر على ${u.unitType} في ${u.projectName} (${u.developer}) بمنطقة ${u.areaAr}، الوحدة دي مساحتها ${u.area} م² وسعرها يبدأ من ${u.price}. ${u.rank}.`,
  (u) => `وحدة ${u.unitType} داخل ${u.projectName} — مشروع ${u.developer} في ${u.areaAr} — بمساحة ${u.area} م². ${u.rank}. خطة السداد: ${u.installments}.`,
  (u) => `${u.projectName} من ${u.developer} بيقدّم ${u.unitType} بمساحة ${u.area} م² في ${u.areaAr}، سعرها يبدأ من ${u.price}. ${u.rank}.`,
  (u) => `دي ${u.unitType} بمساحة ${u.area} م² في مشروع ${u.projectName} (${u.developer})، منطقة ${u.areaAr}. ${u.rank}. السعر يبدأ من ${u.price} والتسليم ${u.delivery}.`,
  (u) => `وحدة من نوع ${u.unitType} في ${u.projectName}، ${u.developer}، ${u.areaAr}، بمساحة ${u.area} م² وسعر يبدأ من ${u.price}. ${u.rank}.`,
];


function uniqueUnits(units) {
  return [...new Map(units.map((unit) => [
    [unit.unit_type, unit.bedrooms_text, unit.area_sqm, unit.starting_price].join("|"),
    unit,
  ])).values()];
}

function isVillaLike(unit) {
  return /villa|townhouse|town house|twinhouse|twin house|standalone|فيلا|تاون\s*هاوس|توين\s*هاوس/i
    .test(`${text(unit.unit_type)} ${text(unit.bedrooms_text)}`);
}

function projectPriceRanges(project) {
  const targeting = project.targeting && typeof project.targeting === "object" && !Array.isArray(project.targeting)
    ? project.targeting
    : {};
  return arrayValue(targeting.price_ranges).flatMap((range) => {
    const unitType = text(range?.unit_type);
    const areaSqm = numberValue(range?.area_sqm);
    const minPrice = numberValue(range?.min_price);
    const maxPrice = numberValue(range?.max_price);
    return unitType && areaSqm > 0 && minPrice > 0 && maxPrice >= minPrice
      ? [{ unit_type: unitType, area_sqm: areaSqm, min_price: minPrice, max_price: maxPrice }]
      : [];
  });
}

// Unit dates: when it was added and last updated, and a «جديد» tag for the last 7 days.
const NEW_UNIT_DAYS = 7;
function arDate(value) {
  const time = Date.parse(text(value));
  return Number.isFinite(time) ? new Intl.DateTimeFormat("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Cairo" }).format(new Date(time)) : "";
}
function isNewUnit(unit, now = Date.now()) {
  const time = Date.parse(text(unit.created_at));
  return Number.isFinite(time) && now - time <= NEW_UNIT_DAYS * 86400000;
}
const NEW_TAG = '<span class="ms-2 inline-block rounded-full bg-[#1faa59] px-2.5 py-0.5 align-middle text-xs font-bold text-white">جديد</span>';

const { unitInquiry } = require("../../netlify/functions/_inventory-facts.cjs");

function staticUnitCard(unit, projectSlug = "") {
  // A deposit and term can also describe a plan with annual payments. Leave the full schedule to the unit page.
  const plan = [text(unit.down_payment_text).replace(/^(\d+(?:\.\d+)?\s*%)$/, "$1 مقدم"), text(unit.installments_text)].filter(Boolean).map(arabicField).join(" · ").replace(/(\d+(?:\.\d+)?\s*%) مقدم/, "مقدم $1");
  return `<details class="overflow-hidden rounded-3xl border border-[#dde4ee] bg-white p-6"><summary class="cursor-pointer list-none"><h3 class="text-xl font-extrabold">${escapeHtml([unitTypeAr(unit.unit_type) || arabicField(unit.unit_type), bedroomsAr(unit.bedrooms_text)].filter(Boolean).join(" · "))}${isNewUnit(unit) ? NEW_TAG : ""}</h3>${arDate(unit.created_at) ? `<p class="mt-1 text-xs text-[#556070]">اتضافت ${escapeHtml(arDate(unit.created_at))}</p>` : ""}<p class="mt-3">${escapeHtml(unit.area_sqm)} م² · ${formatPrice(unit.starting_price)} جنيه${Number(unit.starting_price) > 0 && Number(unit.area_sqm) >= 20 ? ` · سعر المتر ${new Intl.NumberFormat("en-EG").format(Math.round(Number(unit.starting_price) / Number(unit.area_sqm)))} جنيه` : ""}</p><span class="mt-4 inline-block font-bold text-[#9a640f]">اعرض المقدم وخطة التقسيط</span></summary>${plan ? `<p class="mt-5 border-t border-[#ecf0f6] pt-5 text-[#556070]">${escapeHtml(plan)}</p>` : ""}${unit.id ? `<a href="${escapeHtml(unitPath({ ...unit, project_slug: projectSlug }))}" class="mt-4 inline-block font-bold text-[#9a640f]">كل تفاصيل الوحدة</a> · <a data-wa-source="project-unit" data-unit-path="${escapeHtml(unitPath({ ...unit, project_slug: projectSlug }))}" href="${escapeHtml(unitInquiry(unit, projectSlug))}">اسأل عن الوحدة دي</a>` : ""}</details>`;
}

// Turn other projects' names inside already-escaped text into links to their pages
// (first mention of each, whole names only, never the page's own project).
function linkProjectNames(html, projectLinks, currentSlug) {
  const targets = (projectLinks || [])
    .filter((item) => item.slug !== currentSlug && item.name.length >= 3)
    .sort((a, b) => b.name.length - a.name.length);
  let out = html;
  const used = new Set();
  for (const item of targets) {
    if (used.has(item.slug)) continue;
    const escaped = escapeHtml(item.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // not inside a tag or an existing link, and not part of a longer Latin word
    // not inside a heading either: links belong in the reading text
    const pattern = new RegExp(`(^|[^A-Za-z0-9>])(${escaped})(?![A-Za-z0-9])(?![^<]*</a>)(?![^<]*</h[1-6]>)`);
    if (!pattern.test(out)) continue;
    out = out.replace(pattern, (_, before, name) => `${before}<a href="/projects/${escapeHtml(item.slug)}" class="font-bold text-[#9a640f] underline">${name}</a>`);
    used.add(item.slug);
  }
  return out;
}

// Up to 6 projects in the same area, closest in starting price first.
function nearbyProjects(project, projectLinks, startPrice) {
  const area = areaSlug(project.location);
  const base = Number(startPrice) > 0 ? Number(startPrice) : 0;
  const distance = (item) => (base && item.minPrice ? Math.abs(Math.log(item.minPrice / base)) : Infinity);
  const sameArea = (projectLinks || [])
    .filter((item) => item.slug !== project.slug && areaSlug(item.location) === area)
    .sort((a, b) => distance(a) - distance(b) || a.name.localeCompare(b.name));
  // Similar budget first (within about 3x of this project's starting price); others only to fill.
  const similar = sameArea.filter((item) => distance(item) <= Math.log(3));
  return (similar.length >= 3 ? similar : sameArea).slice(0, 6);
}

// «اكتشف أكتر» (Dec 2026): the area, its apartments page, the developer and the price index, so the
// project page passes visitors on like the competitor pages ChatGPT cites.
function exploreMoreHtml({ areaName, areaPath, apartmentsPath, apartmentsLabel, developerName, developerPath }) {
  const links = [
    areaPath ? [areaPath, `كل مشاريع ${areaName} وأسعارها`] : null,
    apartmentsPath ? [apartmentsPath, apartmentsLabel] : null,
    developerPath ? [developerPath, `كل مشاريع ${developerName}`] : null,
    ["/ar/price-index", "سعر متر الشقة في كل منطقة"],
    ["/ar/tools/installment-calculator", "احسب المقدم والقسط"],
    ["/ar/areas", "كل المناطق"],
    ["/ar/developers", "كل المطورين"],
  ].filter(Boolean);
  return `<section class="mt-12"><h2 class="text-2xl font-extrabold">اكتشف أكتر</h2><ul class="mt-4 flex flex-wrap gap-3">${links.map(([href, label]) => `<li><a class="inline-block rounded-full border border-[#e3e9f2] bg-white px-4 py-2 text-sm font-bold" href="${escapeHtml(href)}">${escapeHtml(label)}</a></li>`).join("")}</ul></section>`;
}

function nearbyProjectsHtml(project, items) {
  if (!items.length) return "";
  const areaName = areaInfo(project.location).ar;
  return `<section class="mt-12"><h2 class="text-2xl font-extrabold">مشاريع قريبة من ${escapeHtml(shortHeadingName(project, areaName).replace(/\s+(?:ال)?مستقبل سيتي$/, ""))} في ${escapeHtml(areaName)}</h2><p class="mt-3 text-[#556070]">مشاريع تانية في نفس المنطقة وقريبة في السعر، عشان تقارن قبل ما تقرر.</p><div class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">${items.map((item) => `<a href="/projects/${escapeHtml(item.slug)}" class="block overflow-hidden rounded-2xl border border-[#e3e9f2] bg-white hover:border-[#9a640f]">${item.image ? `<img ${imgSrcAttrs(item.image, 480)} alt="${escapeHtml(`${arabicProjectName(item.slug) || item.name} في ${areaName}`)}" width="640" height="360" loading="lazy" decoding="async" class="aspect-[16/9] w-full object-cover">` : ""}<span class="block p-5"><span class="block text-lg font-extrabold">${escapeHtml(arabicProjectName(item.slug) || item.name)}</span><span class="mt-1 block text-sm text-[#556070]">${escapeHtml(developerInfo(item.developer)?.name_ar || developerArabic(item.developer) || item.developer)}</span>${item.minPrice ? `<span class="mt-3 block font-bold text-[#9a640f]">يبدأ من ${formatPrice(item.minPrice)} جنيه</span>` : ""}</span></a>`).join("")}</div></section>`;
}

// Photo gallery: the project's own photos (the first one is already the hero image).
function galleryHtml(project, imageList) {
  const photos = imageList.slice(1, 13);
  if (!photos.length) return "";
  const where = areaInfo(project.location).ar;
  return `<section class="mt-12"><h2 class="text-2xl font-extrabold">صور ${escapeHtml(shortHeadingName(project, areaInfo(project.location).ar))}</h2><div class="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3">${photos.map((src, index) => `<img ${imgSrcAttrs(src, 480)} alt="${escapeHtml(`${project.name} في ${where} — صورة ${index + 2} من ${photos.length + 1}`)}" width="640" height="420" loading="lazy" decoding="async" class="aspect-[16/11] w-full rounded-2xl object-cover">`).join("")}</div></section>`;
}

// Contents bar for the pre-rendered project page: the h2 sections of the article column and the
// units list, inserted right before the article column.
const ARTICLE_START = '<section class="mx-auto max-w-7xl px-5 py-16"><div class="grid gap-12';
function withProjectToc(html) {
  const start = html.indexOf(ARTICLE_START);
  const end = html.lastIndexOf("</main>");
  if (start < 0 || end < start) return html;
  const { body, toc } = withToc(html.slice(start, end), "ar");
  if (!toc) return html;
  return `${html.slice(0, start)}<div class="mx-auto max-w-7xl px-5">${toc}</div>${body}${html.slice(end)}`;
}

// A stored HTML document cannot prove current availability. Preserve the
// canonical route, public identity and index policy, but let React check the
// selected units before rendering amounts, promotions or structured offers.
function linkedIdentity(shell, canonical, title, developer, indexable) {
  const description = [title, developer, "بنتأكد من الأسعار والتوافر وقت عرض الصفحة."].filter(Boolean).join(" · ");
  return pageShell(shell, { title, canonical, description, keywords: [], image: "",
    body: `<main dir="rtl" class="mx-auto max-w-4xl p-8"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></main>`,
    robots: indexable ? "index,follow" : "noindex,follow",
    schemas: [{ "@type": "WebPage", name: title, description, inLanguage: "ar-EG", url: canonical }] });
}

function renderProjectStatic(shell, project, projectUnits, guides = [], faqContext = {}) {
  if (require("./linked-shell.cjs").linked()) return linkedIdentity(shell, `${SITE_URL}/projects/${project.slug}`,
    project.name, project.developer, projectUnits.length > 0 || hasIndexableContent(project, "ar"));
  const units = uniqueUnits(projectUnits);
  // No units but a full written guide: render the normal page (indexable) instead of the thin notice.
  if (!units.length && !hasIndexableContent(project, "ar")) {
    const canonical = `${SITE_URL}/projects/${project.slug}`;
    const title = `${project.name} | Tycoons Investments`;
    const description = `تفاصيل مشروع ${project.name} من ${project.developer}. تواصل معنا لتأكيد آخر الوحدات المتاحة.`;
    const body = `<main dir="rtl" class="min-h-screen bg-[#f4f6fa] text-[#0f1724]"><header class="bg-[#060f1c] px-5 py-5 text-white"><nav class="mx-auto max-w-4xl"><a href="/ar/">دليل المشاريع</a></nav></header><section class="mx-auto max-w-4xl px-5 py-20"><h1 class="text-4xl font-extrabold">${escapeHtml(project.name)}</h1><p class="mt-3">${escapeHtml(project.developer)} · ${escapeHtml(project.location)}</p><p class="mt-8 rounded-2xl bg-white p-6">معلومات المشروع موجودة، لكن مفيش وحدات متاحة مؤكدة نقدر نعرضها حاليًا. تواصل معنا عشان نراجع أحدث التوافر والأسعار مع المطور.</p><a href="https://wa.me/201110100025" class="mt-8 inline-block rounded-full bg-[#1faa59] px-6 py-3 font-bold text-white">اسأل عن آخر المتاح</a></section></main>`;
    return pageShell(shell, {
      title, description, canonical, body, robots: "noindex,follow", image: "", keywords: [],
      schemas: [{ "@type": "WebPage", name: title, description, inLanguage: "ar-EG", url: canonical }],
    });
  }
  const priceRanges = projectPriceRanges(project);
  const villaUnits = units.filter(isVillaLike);
  const otherUnits = units.filter((unit) => !isVillaLike(unit));
  const canonical = `${SITE_URL}/projects/${project.slug}`;
  const prices = [
    ...units.map((unit) => numberValue(unit.starting_price)),
    ...priceRanges.flatMap((range) => [range.min_price, range.max_price]),
  ].filter(Boolean);
  const areas = units.map((unit) => numberValue(unit.area_sqm)).filter(Boolean);
  const minPrice = prices.length ? Math.min(...prices) : numberValue(project.min_price);
  const highPrice = prices.length ? Math.max(...prices) : minPrice;
  const totalOptionCount = units.length + priceRanges.length;
  const minArea = areas.length ? Math.min(...areas) : 0;
  const maxArea = areas.length ? Math.max(...areas) : 0;
  const imageList = urls(project.image_url, project.gallery_urls, ...units.map((unit) => unit.image_url));
  const showcase = showcaseHtml({ slug: project.slug, images: imageList, units });
  // The iCity October template only fills gaps: a written seo_title / article from the admin wins.
  const isIcityOctober = project.slug === "mountain-view-icity-october--mountain-view";
  const hasWrittenTitle = Boolean(text(project.seo_title));
  const hasWrittenArticle = arrayValue(project.article_sections).length > 0;
  const localized = localizedProjectContent(project, "ar");
  const arabicName = PROJECT_NAMES_AR[project.slug] || null;
  const legacyTitle = isIcityOctober && !hasWrittenTitle
    ? `${project.name} — الأسعار والموقع والوحدات | Tycoons`
    : text(project.seo_title) || `${project.name} | الأسعار والوحدات المتاحة`;
  const legacyDescription = isIcityOctober && !hasWrittenTitle && prices.length
    ? `${project.name} من ${project.developer} في أكتوبر: أسعار من ${formatPrice(minPrice)} إلى ${formatPrice(highPrice)} جنيه في ${totalOptionCount} خيار، والموقع والـmaster plan.`
    : text(project.seo_description) || text(project.description) ||
      `اعرف أسعار ومساحات ${project.name} وخطط السداد والوحدات المتاحة.`;
  // Land area in feddan only on every published text (meta included), never acres.
  const title = feddanOnly(localized?.seo_title || arabicName?.title || legacyTitle);
  const description = feddanOnly(localized?.seo_description || legacyDescription);
  const storedFaq = localized?.faq?.length ? localized.faq : arrayValue(project.faq);
  // Hand-written questions stay as they are; template ones are replaced by questions computed from the live units.
  const computedFaq = isCuratedFaq(storedFaq) ? [] : buildProjectFaq({ name: project.name, developer: text(project.developer), location: text(project.location) }, units, { ...faqContext, research: project.targeting?.research_faq });
  const baseFaq = computedFaq.length ? computedFaq : storedFaq.length ? storedFaq : [
    {
      question: `ما أقل سعر ظاهر حاليًا في ${project.name}؟`,
      answer: `أقل سعر ظاهر حاليًا يبدأ من {{min_price}} جنيه، ويجب تأكيد السعر والتوفر وقت الطلب.`,
    },
    ...(units.length ? [{
      question: `ما أنواع الوحدات المتاحة في ${project.name}؟`,
      answer: `الوحدات الظاهرة حاليًا تشمل ${[...new Set(units.map((unit) => text(unit.unit_type)).filter(Boolean))].join("، ")}.`,
    }] : []),
  ];
  const faq = cleanPublicFaq(isIcityOctober
    ? [...baseFaq, {
        question: `فين ألاقي master plan ${project.name}؟`,
        answer: `استخدم النسخة الرسمية من ${project.developer} لتأكيد المراحل والمداخل. الصفحة تعرض الوحدات والأسعار للمقارنة ولا تستبدل المخطط المساحي الرسمي.`,
      }]
    : baseFaq);
  // «أسئلة بالأرقام»: rent, yield, resale, plans, live offers and the developer's record, one sentence each.
  const { items: numbersItems, updated: numbersUpdated } = numbersFaqReport({
    projectId: project.id || null, projectName: project.name, developer: text(project.developer), card: project.expert, facts: project.salesFacts,
  });
  // Stored paragraphs read like the rest of the page (_article-text.cjs, 14 Dec 2026).
  const { articleParagraphAr } = require("../../netlify/functions/_article-text.cjs");
  const storedArticle = arrayValue(project.article_sections).map((section) => section && typeof section === "object" && Array.isArray(section.paragraphs)
    ? { ...section, paragraphs: section.paragraphs.map((paragraph) => typeof paragraph === "string" ? articleParagraphAr(paragraph) : paragraph) }
    : section);
  let article = isIcityOctober && !hasWrittenArticle
    ? [...storedArticle, {
        heading: `موقع ${project.name} والـmaster plan`,
        paragraphs: [`سجل Tycoons بيصنّف المشروع في ${project.location}. لتحديد المرحلة والقطعة وأقرب مدخل بدقة، راجع الـmaster plan الرسمي الصادر من ${project.developer} قبل الحجز؛ الصفحة دي للمقارنة بين الوحدات وليست خريطة مساحية.`],
      }]
    : storedArticle;
  const localizedArticle = localized?.article_sections?.length
    ? renderLocalizedSections(localized.article_sections, { escapeHtml, replaceTokens: (value) => replaceTokens(value, minPrice, minArea, maxArea, false, units), replaceText: (value) => replaceTokens(value, minPrice, minArea, maxArea, true, units) })
    : "";
  if (localizedArticle) article = { length: 1, map: () => ({ join: () => localizedArticle }) };
  const schemaProjectName = project.name;
  const ownGuide = hasIndexableContent(project, "ar");
  const sourceName = project.name;
  // The short name («Park Sight») for the launch block and its questions, before the guide H1 replaces it.
  const shortName = project.name;
  if (localized?.h1) project = { ...project, name: localized.h1 };
  // A written guide that has no FAQ section of its own shows its FAQ under it (the FAQPage
  // schema must match questions the visitor can see).
  const localizedHasFaq = (localized?.article_sections || []).some((section) => /أسئلة شائعة|frequently asked|\bfaq\b/i.test(String(section.heading || "")));
  const visibleFaq = localizedArticle && localizedHasFaq ? [] : faq;
  const developerPath = `/ar/developers/${slugify(project.developer)}`;
  // The developer page is only published when one of its projects has units. A project shown
  // through its written guide alone must not link a developer page that 404s (audit SEO-05:
  // Park Sight -> IL Cazar). Show the name as plain text instead.
  const developerHasPage = units.length > 0 || (faqContext.projectLinks || []).some((item) => slugify(item.developer) === slugify(project.developer));
  const developerAr = developerInfo(project.developer)?.name_ar || developerArabic(project.developer) || project.developer;
  // Hero line in Arabic (same rule as the browser page): English names swapped, else the plain sentence.
  const heroSwapped = arabicHeroLine(arabicProse(text(project.hero_text) || description), { name: project.name, nameAr: headingName(project), location: text(project.location), areaAr: areaInfo(project.location).ar, developer: project.developer, developerAr });
  const heroLine = heroSwapped && !hasLatinWords(heroSwapped) ? heroSwapped : defaultHeroLine(headingName(project), areaInfo(project.location).ar);
  const areaPath = `/ar/areas/${areaSlug(project.location)}`;
  // Link the area only when its page exists: a free-text location ("Mohamed Naguib Axis") has no area
  // page, and linking it sent Google to 62 404s (Search Console, 13 Dec 2026).
  const areaLinkPath = areaFor(project.location).indexable ? `/ar/areas/${areaFor(project.location).slug}` : "";
  // Projects with apartments in an area that has an /apartments-for-sale page link to it under the units heading.
  const apartmentsAnchor = apartmentPageLive(areaSlug(project.location)) ? APARTMENT_PAGE_ANCHORS[areaSlug(project.location)] : "";
  const projectApartmentsLink = apartmentsAnchor && projectUnits.some((unit) => isApartmentUnit(unit))
    ? `<p class="mt-2"><a class="font-bold text-[#060f1c] underline" href="${areaPath}/apartments-for-sale">قارن بكل ${escapeHtml(apartmentsAnchor)} وسعر المتر لكل مشروع ←</a></p>`
    : "";
  // Topics the page already answers above the embedded guide: its own sections, the FAQ and
  // the live unit table. The guide's sections on the same topics are left out (one answer per fact).
  const ownHeadings = localized?.article_sections?.length
    ? localized.article_sections.map((section) => section.heading || section.title || "")
    : arrayValue(storedArticle).map((section) => section.heading);
  const coveredTopics = new Set(ownHeadings.map(topicOf).filter(Boolean));
  if (totalOptionCount) { coveredTopics.add("units"); coveredTopics.add("payment"); }
  const projectPath = `/projects/${project.slug}`;
  // «في سطور» under the H1 (same builder as the browser): short labelled facts AI answers can quote.
  const factsHtml = projectFactsHtml(projectFacts({
    developer: developerInfo(project.developer)?.name_ar || project.developer, developerHref: developerHasPage ? developerPath : "",
    area: areaInfo(project.location).ar, areaHref: areaLinkPath, units,
  }), `${shortHeadingName(project, areaInfo(project.location).ar)} في سطور`);
  // Answer block under «في سطور» (template test: District 5 and Hyde Park New Cairo only).
  const answerHtml = projectAnswerHtml(projectAnswer({ slug: project.slug, nameAr: headingName(project), units, unitHref: (unit) => unitPath({ ...unit, project_slug: project.slug }) }));
  const embedded = ownGuide ? "" : unlinkSelf(embeddedArticleHtml(guides[0], faqContext.liveUnitIds, totalOptionCount > 0, coveredTopics, faqContext.unitPaths), [projectPath, `/ar${projectPath}`]);
  // Same menu, breadcrumb and footer as every other page (content/site-nav.json, Dec 2026).
  const crumbsHtml = breadcrumbHtml([
    { name: "الرئيسية", path: "/" },
    areaLinkPath ? { name: areaInfo(project.location).ar, path: areaLinkPath } : null,
    developerHasPage ? { name: developerAr, path: developerPath } : null,
    { name: headingName(project) },
  ]);
  const rawBody = `<style>${SHELL_CSS}</style><main dir="rtl" class="min-h-screen bg-[#f4f6fa] text-[#0f1724]">
  ${shellHeaderHtml("ar", { otherHref: `/en/projects/${project.slug}` })}${crumbsHtml}
  <section class="bg-[#060f1c] px-5 pb-12 pt-16 text-white"><div class="mx-auto max-w-7xl">${project.logo?.src ? `<span style="display:inline-flex;align-items:center;height:56px;padding:8px 14px;margin-bottom:18px;border-radius:14px;${project.logo.dark ? "border:1px solid rgba(255,255,255,.18)" : "background:#fff"}"><img src="${escapeHtml(project.logo.src)}" alt="${escapeHtml(project.logo.alt)}" height="40" style="height:40px;width:auto;max-width:220px;object-fit:contain" decoding="async"></span>` : ""}<p class="text-sm text-[#f0bd4f]">${escapeHtml(developerAr)} · ${escapeHtml(areaInfo(project.location).ar)}</p><h1 class="mt-5 max-w-4xl text-4xl font-extrabold leading-tight sm:text-5xl">${escapeHtml(localized?.h1 ? project.name : (arabicName?.h1 || project.name))}</h1><p class="mt-5 max-w-4xl text-lg text-white/70">${escapeHtml(heroLine)}</p>${arabicName?.name_note ? `<p class="mt-3 max-w-3xl text-sm leading-7 text-white/70">${escapeHtml(arabicName.name_note)}</p>` : ""}${factsHtml}${answerHtml}</div></section>
  ${imageList[0] ? `<section class="bg-[#060f1c] px-5 pb-12"><img ${heroSrcAttrs(imageList[0], 1280)} alt="${escapeHtml(project.name)}" width="1280" height="720" fetchpriority="high" class="mx-auto aspect-[16/8] w-full max-w-7xl rounded-3xl object-contain"></section>` : ""}
  ${showcase}${showcase ? '<script src="/showcase.js" defer></script>' : ""}
  <section class="mx-auto max-w-7xl px-5 py-16"><div class="grid gap-12 lg:grid-cols-[1.6fr_0.8fr]"><article>
  ${offersSectionHtml(project.offers, { projectName: shortName, developerName: developerAr, escapeHtml })}
  ${numbersFaqHtml(numbersItems, { projectName: shortHeadingName(project, areaInfo(project.location).ar), updated: numbersUpdated, escapeHtml })}
  ${article.length ? linkProjectNames(article.map((section) => `<section class="mb-12"><h2 class="text-3xl font-extrabold">${escapeHtml(replaceTokens(section.heading, minPrice, minArea, maxArea, false, units))}</h2>${arrayValue(section.paragraphs).map((paragraph) => `<p class="mt-5 font-light leading-loose text-[#556070]">${escapeHtml(replaceTokens(paragraph, minPrice, minArea, maxArea, true, units))}</p>`).join("")}</section>`).join(""), faqContext.projectLinks, project.slug) : `<h2 class="text-3xl font-extrabold">عن ${escapeHtml(project.name)}</h2><p class="mt-5">${escapeHtml(description)}</p>`}
  ${visibleFaq.length ? `<section><h2 class="text-2xl font-extrabold">أسئلة شائعة عن ${escapeHtml(shortHeadingName(project, areaInfo(project.location).ar))}</h2>${visibleFaq.map((item) => `<details class="mt-4 rounded-2xl border border-[#e3e9f2] bg-white/70 p-5"><summary class="font-bold">${escapeHtml(replaceTokens(item.question, minPrice, minArea, maxArea, false, units))}</summary><p class="mt-3 text-[#556070]">${linkProjectNames(escapeHtml(replaceTokens(item.answer, minPrice, minArea, maxArea, true, units)), faqContext.projectLinks, project.slug)}</p></details>`).join("")}</section>` : ""}
  ${galleryHtml(project, imageList)}
  ${nearbyProjectsHtml(project, nearbyProjects(project, faqContext.projectLinks, minPrice))}
  ${exploreMoreHtml({ areaName: areaInfo(project.location).ar, areaPath: areaLinkPath, apartmentsPath: apartmentsAnchor && projectUnits.some((unit) => isApartmentUnit(unit)) ? `${areaPath}/apartments-for-sale` : "", apartmentsLabel: apartmentsAnchor, developerName: developerAr, developerPath: developerHasPage ? developerPath : "" })}
  ${embedded}
  ${developerHasPage ? (ownGuide || coveredTopics.has("developer") ? developerLinkHtml(project) : developerAboutHtml(project)) : ""}
  ${buyerQuestionsHtml({ ...project, name: schemaProjectName }, ownGuide ? guides : guides.slice(1))}
  </article><aside class="rounded-3xl bg-[#060f1c] p-7 text-white">${minPrice ? `<p class="text-sm text-white/55">الأسعار تبدأ من</p><p class="mt-2 text-3xl font-extrabold text-[#ffe3a3]">${formatPrice(minPrice)} جنيه</p>` : `<p class="text-sm text-white/55">السعر حسب آخر طرح</p><p class="mt-2 text-xl font-extrabold text-[#ffe3a3]">اسأل عن أحدث الأسعار</p>`}${priceBoxHtml(units, project)}${deliverySummary(units, project.delivery_text) ? `<p class="mt-1 text-sm text-white/70">${escapeHtml(deliverySummary(units, project.delivery_text))}</p>` : ""}<a href="https://wa.me/201110100025" class="mt-6 inline-block rounded-full bg-[#1faa59] px-6 py-3 font-bold">اسأل عن المشروع</a></aside></div></section>
  ${totalOptionCount ? `<section id="units" class="border-y border-[#e3e9f2] bg-[#ecf0f6] px-5 py-16"><div class="mx-auto max-w-7xl"><h2 class="text-3xl font-extrabold">اختار وحدتك واعرف خطة السداد</h2><p class="mt-3 text-[#556070]">${totalOptionCount >= 3 && totalOptionCount <= 10 ? `${totalOptionCount} اختيارات متاحة` : countAr(totalOptionCount, "اختيار", "اختيارين متاحين", "اختيارات", "واحد متاح") + (totalOptionCount > 10 ? " متاح" : "")} من البيانات الحالية للصفحة.</p>${projectApartmentsLink}${priceRanges.length || villaUnits.length ? `<section class="mt-9 rounded-3xl bg-[#060f1c] p-6 text-white"><h3 class="text-2xl font-extrabold">فلل وتاون هاوس</h3><div class="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">${priceRanges.map((range) => `<details class="overflow-hidden rounded-3xl bg-white p-6 text-[#0f1724]"><summary class="cursor-pointer list-none"><h4 class="text-xl font-extrabold">${escapeHtml(unitTypeAr(range.unit_type) || arabicField(range.unit_type))}</h4><p class="mt-3">${range.area_sqm} م² · ${formatPrice(range.min_price)}–${formatPrice(range.max_price)} جنيه</p><span class="mt-4 inline-block font-bold text-[#9a640f]">اعرض المقدم وخطة التقسيط</span></summary><p class="mt-5 border-t border-[#ecf0f6] pt-5 text-[#556070]">${escapeHtml([text(project.down_payment_text), text(project.installments_text)].filter(Boolean).map(arabicField).join(" · "))}</p></details>`).join("")}${villaUnits.map((row) => staticUnitCard(row, project.slug)).join("")}</div></section>` : ""}${otherUnits.length ? `<section class="mt-10"><h3 class="text-2xl font-extrabold">${villaUnits.length || priceRanges.length ? "شقق ووحدات أخرى" : "الوحدات المتاحة"}</h3><div class="mt-6 grid gap-5 md:grid-cols-2">${otherUnits.map((row) => staticUnitCard(row, project.slug)).join("")}</div></section>` : ""}</div></section>` : ownGuide ? "" : `<section class="border-y border-[#e3e9f2] bg-[#ecf0f6] px-5 py-16"><div class="mx-auto max-w-7xl"><h2 class="text-3xl font-extrabold">الوحدات في ${escapeHtml(shortHeadingName(project, areaInfo(project.location).ar))}</h2><p class="mt-5 max-w-3xl leading-loose text-[#556070]">لا توجد وحدات منشورة بأسعار تفصيلية لهذا المشروع حالياً. تواصل معنا على واتساب وسنرسل لك أحدث قائمة أسعار وخطط سداد متاحة من المطور.</p><a href="https://wa.me/201110100025" class="mt-6 inline-block rounded-full bg-[#1faa59] px-6 py-3 font-bold text-white">اطلب أحدث الأسعار</a></div></section>`}
  </main>${shellFooterHtml("ar")}`;
  // Contents bar from the page's own sections, placed before the main article column.
  const body = withProjectToc(rawBody);

  const schemas = [
    ...buildProjectSchemas({ url: canonical, name: schemaProjectName, projectSlug: project.slug, location: project.location, title, description,
      // The newest price update, the same date the facts box shows.
      images: imageList, modified: lastPriceUpdate(units, project.last_updated_at), units, ranges: priceRanges,
      articleSections: localized?.article_sections?.length ? localized.article_sections : storedArticle,
    }),
    {
      "@type": "FAQPage",
      "@id": `${canonical}#faq`,
      mainEntity: [...faq.map((item) => ({
        "@type": "Question",
        name: replaceTokens(item.question, minPrice, minArea, maxArea, false, units),
        acceptedAnswer: { "@type": "Answer", text: replaceTokens(item.answer, minPrice, minArea, maxArea, true, units) },
      })), ...numbersItems.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })), ...liveOffers(project.offers).filter((row) => row.kind === "launch").flatMap((row) => launchFaqItems(row, shortName, developerAr)).map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      }))],
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
        ...[
          ...(areaLinkPath ? [{ "@type": "ListItem", name: project.location, item: `${SITE_URL}${areaLinkPath}` }] : []),
          ...(developerHasPage ? [{ "@type": "ListItem", name: project.developer, item: `${SITE_URL}${developerPath}` }] : []),
          { "@type": "ListItem", name: project.name, item: canonical },
        ].map((item, index) => ({ ...item, position: index + 2 })),
      ],
    },
  ];
  // One page, one value per fact: the land area stated two ways, or a "starts from" price that
  // is not the live inventory minimum, is reported on every build so it gets fixed at the source.
  const conflicts = pageNumberConflicts({
    // Only the project's own copy: the nearby-project cards and developer blurb quote other projects.
    texts: [
      title, description, text(project.hero_text),
      ...arrayValue(storedArticle).flatMap((section) => [section.heading, ...arrayValue(section.paragraphs)]),
      localizedArticle.replace(/<[^>]+>/g, " "),
      ...faq.flatMap((item) => [item.question, item.answer]),
      ownGuide || !guides[0] ? "" : dropCoveredSections(publicEditorialMarkdown(guides[0].body_markdown || "", true), coveredTopics),
    // Stored copy as written (before display fixes), so data that still says acres is reported.
    ].map((value) => text(value).replaceAll("{{min_price}}", formatPrice(minPrice))),
    minPrice: units.length ? Math.min(...units.map((unit) => numberValue(unit.starting_price)).filter(Boolean)) : 0,
  });
  if (conflicts.length && faqContext.reportConflict) faqContext.reportConflict(project.slug, conflicts);
  return pageShell(shell, {
    title,
    description,
    canonical,
    image: imageList[0] || "",
    keywords: arabicKeywords([...offerKeywords(project.offers, sourceName), ...arrayValue(project.seo_keywords).map(text).filter(Boolean)], { areaAr: areaInfo(project.location).ar, developer: project.developer, developerAr: developerInfo(project.developer)?.name_ar || "", name: sourceName }),
    schemas,
    body,
    alternates: [{ hreflang: "en", href: `${SITE_URL}/en/projects/${project.slug}` }],
  });
}

const UNIT_FAQ_PRICE_BANK = [
  (u) => ({ q: `كام سعر ${u.unitType} في ${u.projectName}؟`, a: `السعر يبدأ من ${u.price} جنيه لـ${u.unitType} بمساحة ${u.area} م². السعر النهائي بيتحدد حسب الدور والموقع داخل المشروع، فمن الأفضل تأكيد آخر سعر قبل الحجز.` }),
  (u) => ({ q: `هل سعر ${u.unitType} دي شامل التشطيب؟`, a: `السعر المعروض ${u.price} جنيه حسب بيانات ${u.developer}، والتشطيب ${u.finishing}. أكّد تفاصيل التشطيب والسعر النهائي مع فريق المبيعات قبل الحجز.` }),
];

const UNIT_FAQ_PLAN_BANK = [
  (u) => ({ q: `إيه خطة السداد المتاحة؟`, a: `خطة السداد الحالية: ${u.installments}. الاستلام ${u.delivery}. الأرقام دي بتتغير من وقت للتاني حسب عروض ${u.developer}.` }),
  (u) => ({ q: `هل ممكن أقسّط الوحدة؟`, a: `نعم، ${u.projectName} بيوفر خطة سداد (${u.installments}) مع استلام ${u.delivery}. للتفاصيل الدقيقة تواصل معنا لتأكيد آخر عرض من ${u.developer}.` }),
];

const UNIT_FAQ_AREA_BANK = [
  (u) => ({ q: `هل ${u.areaAr} منطقة مناسبة للسكن أو الاستثمار؟`, a: u.buyerNote }),
  (u) => ({ q: `ليه أشتري في ${u.areaAr}؟`, a: u.buyerNote }),
];

function renderUnitFaq(vars, seed) {
  const items = [pick(UNIT_FAQ_PRICE_BANK, seed, "faq-price")(vars), pick(UNIT_FAQ_PLAN_BANK, seed, "faq-plan")(vars)];
  if (vars.areaAr) items.push(pick(UNIT_FAQ_AREA_BANK, seed, "faq-area")(vars));
  if (vars.siblingCount > 0) {
    items.push({
      q: `هل فيه وحدات تانية بديلة في ${vars.projectName}؟`,
      a: `نعم، فيه ${unitsAr(vars.siblingCount)} تانية متاحة حاليًا في نفس المشروع بمساحات وأسعار مختلفة — تقدر تشوفهم في قسم "بدائل قريبة" تحت.`,
    });
  }
  return items;
}

// Same title as the app (src/lib/unitTitle.ts) so Google sees one title before and after
// JavaScript runs. Bedrooms appear only when the field is really a bedroom count.
function bedroomsLabel(raw) {
  const match = String(raw || "").match(/(\d+)\s*(?:bed|br\b|bedroom|غرف|غرفة)/i) || String(raw || "").trim().match(/^(\d+)(?:\.0+)?$/);
  const count = match ? Number(match[1]) : 0;
  if (!count || count > 12) return "";
  if (count === 1) return "غرفة نوم";
  if (count === 2) return "غرفتين نوم";
  return count <= 10 ? `${count} غرف نوم` : `${count} غرفة نوم`;
}

function unitTitle(unitType, bedroomsRaw, areaSqm, projectName, price) {
  // Skip when the type already says it ("1 Bedroom", "4BD", "CLEO 3B") or is a studio.
  const beds = /ستوديو|studio|غرف|غرفة|\d\s*(?:b|bd|br|bed|bedrooms?)\b/i.test(unitType) ? "" : bedroomsLabel(bedroomsRaw);
  const area = Number(areaSqm) > 0 ? ` ${Number(areaSqm)} م²` : "";
  // The price tells apart units of the same type and size (and earns the click).
  const priceLabel = priceShortAr(price);
  return `${unitType}${beds ? ` ${beds}` : ""}${area} في ${projectName}${priceLabel ? ` بـ ${priceLabel} جنيه` : ""} | Tycoons`;
}

function renderUnitStatic(shell, unit, project, siblings = [], { indexable = true, payment = null } = {}) {
  const canonical = `${SITE_URL}${unitPath({ ...unit, project_slug: project.slug })}`;
  if (require("./linked-shell.cjs").linked()) return linkedIdentity(shell, canonical,
    [arabicField(unit.unit_type), unit.project_name].filter(Boolean).join(" · "), project.developer, indexable);
  const projectUrl = `${SITE_URL}/projects/${project.slug}`;
  const unitType = arabicField(unit.unit_type);
  const bedrooms = /office|admin|clinic|retail|shop|مكتب|عيادة|محل/i.test(unit.unit_type) ? "" : arabicField(unit.bedrooms_text);
  const title = unitTitle(unitType, unit.bedrooms_text, unit.area_sqm, text(unit.project_name), unit.starting_price);
  const area = areaInfo(unit.location || project.location);
  const areaPath = `/ar/areas/${area.slug}`;
  // Same rule as the project page: no link to an area that has no page.
  const areaLinked = areaFor(unit.location || project.location).indexable;
  const developerPath = `/ar/developers/${slugify(project.developer)}`;
  // Apartment units in an area with an /apartments-for-sale page get that page as an extra crumb.
  const apartmentsCrumb = isApartmentUnit(unit) && APARTMENT_PAGE_ANCHORS[area.slug] && apartmentPageLive(area.slug)
    ? { name: APARTMENT_PAGE_ANCHORS[area.slug], path: `${areaPath}/apartments-for-sale` } : null;
  const entityNavigation = `<nav aria-label="Breadcrumb" class="mx-auto flex max-w-7xl flex-wrap gap-3 px-5 py-3"><a href="/">الرئيسية</a>${areaLinked ? `<a href="${areaPath}">${escapeHtml(area.ar)}</a>` : ""}${apartmentsCrumb ? `<a href="${apartmentsCrumb.path}">${escapeHtml(apartmentsCrumb.name)}</a>` : ""}<a href="${developerPath}">${escapeHtml(project.developer)}</a><a href="/projects/${escapeHtml(project.slug)}">${escapeHtml(unit.project_name)}</a></nav>`;
  const stats = unitStats(unit, siblings);
  const rank = rankClause(stats);
  const introVars = {
    unitType,
    area: numberValue(unit.area_sqm),
    projectName: text(unit.project_name),
    developer: text(unit.developer),
    areaAr: area.ar,
    price: formatPrice(unit.starting_price),
    delivery: arabicField(unit.delivery_text) || "حسب جدول المطور",
    installments: arabicField(unit.installments_text) || "حسب عرض المطور",
    finishing: arabicField(unit.finishing) || "حسب المطور",
    rank,
    buyerNote: area.facts.buyerNote,
    siblingCount: stats.siblingCount,
  };
  const description = `${unitType} في ${text(unit.project_name)} بسعر يبدأ من ${formatPrice(unit.starting_price)} جنيه. اعرف المساحة وخطة السداد والتشطيب.`;
  const intro = pick(UNIT_INTRO_BANK, unit.id, "intro")(introVars);
  const ownImages = urls(unit.image_url, unit.gallery_urls);
  // Media is uploaded per project; a unit without its own photos shows its project's gallery.
  const imageList = ownImages.length ? ownImages : urls(project.image_url, project.gallery_urls);
  const faqItems = renderUnitFaq(introVars, unit.id);
  // No plan in the unit's own message: the project's plan, labelled as the project's (Dec 2026).
  const projectPlan = text(unit.installments_text) || text(unit.down_payment_text) ? "" : require("../../netlify/functions/_payment-plans.cjs").projectPlanText(project, "ar", (value) => arabicField(value));
  const faqName = `${unitType} في ${text(unit.project_name)}`;
  if (!text(unit.installments_text)) faqItems[1] = { q: "إيه خطة السداد المتاحة؟", a: planAnswerAr(faqName, projectPlan || "مدة التقسيط لسه بتتأكد مع المطور") };
  faqItems.push({ q: "امتى الاستلام؟", a: deliveryAnswerAr(faqName, text(unit.delivery_text) ? arabicField(unit.delivery_text, "") : "") },
    { q: "إيه التشطيب؟", a: finishingAnswerAr(faqName, text(unit.finishing) ? arabicField(unit.finishing, "") : "") });
  // The confirmed plan and running offer (the one window) answer the payment question when there is one.
  const confirmedText = windowSentence(payment);
  if (confirmedText) faqItems[1] = { q: "إيه خطة السداد المتاحة؟", a: confirmedText };
  const alternates = siblings
    .slice()
    .sort((a, b) => Math.abs(numberValue(a.starting_price) - numberValue(unit.starting_price)) - Math.abs(numberValue(b.starting_price) - numberValue(unit.starting_price)))
    .slice(0, 4);
  const body = `<style>${SHELL_CSS}</style><main dir="rtl" class="min-h-screen bg-[#f4f6fa] text-[#0f1724]">${shellHeaderHtml("ar")}<section class="bg-[#060f1c] px-5 pb-12 pt-16 text-white"><div class="mx-auto max-w-7xl"><p class="text-[#f0bd4f]">${escapeHtml(unit.developer)} · ${escapeHtml(unit.location)}</p><h1 class="mt-5 text-4xl font-extrabold sm:text-5xl">${escapeHtml(unitType)} ${escapeHtml(unit.area_sqm)} م² في ${escapeHtml(unit.project_name)}${isNewUnit(unit) ? NEW_TAG : ""}</h1>${arDate(unit.created_at) || arDate(unit.last_updated_at) ? `<p class="mt-4 text-sm text-[#c9d3e1]">${[arDate(unit.created_at) ? `اتضافت على الموقع ${escapeHtml(arDate(unit.created_at))}` : "", arDate(unit.last_updated_at) ? `آخر تحديث للسعر ${escapeHtml(arDate(unit.last_updated_at))}` : ""].filter(Boolean).join(" · ")}</p>` : ""}</div></section>${imageList[0] ? `<section class="bg-[#060f1c] px-5 pb-12"><img ${heroSrcAttrs(imageList[0], 1280)} alt="${escapeHtml(title)}" width="1280" height="720" fetchpriority="high" class="mx-auto aspect-[16/8] w-full max-w-7xl rounded-3xl object-contain"></section>` : ""}<section class="mx-auto max-w-7xl px-5 py-16"><div class="grid gap-8 lg:grid-cols-[1fr_0.75fr]"><article><h2 class="text-3xl font-extrabold">تفاصيل الوحدة</h2><p class="mt-5 leading-loose text-[#556070]">${escapeHtml(intro)}</p><dl class="mt-8 grid gap-4 sm:grid-cols-2"><div class="rounded-2xl border bg-white p-5"><dt>المساحة</dt><dd class="font-bold">${escapeHtml(unit.area_sqm)} م²</dd></div><div class="rounded-2xl border bg-white p-5"><dt>التشطيب</dt><dd class="font-bold">${escapeHtml(unit.finishing ? arabicField(unit.finishing) : "قيد التأكيد")}</dd></div><div class="rounded-2xl border bg-white p-5"><dt>السداد</dt><dd class="font-bold">${escapeHtml(unit.installments_text ? arabicField(unit.installments_text) : projectPlan ? "خطة المشروع (تحت)" : "قيد التأكيد")}</dd></div><div class="rounded-2xl border bg-white p-5"><dt>الاستلام</dt><dd class="font-bold">${escapeHtml(unit.delivery_text ? arabicField(unit.delivery_text) : "قيد التأكيد")}</dd></div></dl>
  ${confirmedText ? `<div class="mt-12 leading-loose">${windowHtml(payment).replace("<h2>", '<h2 class="mb-4 text-2xl font-extrabold">').replace('class="payment-offer" style="', 'class="payment-offer" style="margin-top:16px;')}</div>` : ""}
  <section class="mt-12"><h2 class="text-2xl font-extrabold">عن ${escapeHtml(area.ar)}</h2><p class="mt-4 leading-loose text-[#556070]">${escapeHtml(area.facts.context)}</p><p class="mt-3 leading-loose text-[#556070]">${escapeHtml(area.facts.buyerNote)}</p></section>
  ${alternates.length ? `<section class="mt-12"><h2 class="text-2xl font-extrabold">بدائل قريبة داخل ${escapeHtml(unit.project_name)}</h2><div class="mt-5 overflow-x-auto"><table class="w-full min-w-[420px] border-collapse text-sm"><thead><tr class="border-b border-[#dde4ee] text-right"><th class="py-2">النوع</th><th class="py-2">المساحة</th><th class="py-2">السعر</th><th class="py-2"></th></tr></thead><tbody>${alternates.map((sibling) => `<tr class="border-b border-[#ecf0f6]"><td class="py-2">${escapeHtml(arabicField(sibling.unit_type))} ${escapeHtml(arabicField(sibling.bedrooms_text))}</td><td class="py-2">${escapeHtml(sibling.area_sqm)} م²</td><td class="py-2">${formatPrice(sibling.starting_price)} جنيه</td><td class="py-2"><a href="${escapeHtml(unitPath({ ...sibling, project_slug: project.slug }))}" class="font-bold text-[#9a640f]">التفاصيل</a></td></tr>`).join("")}</tbody></table></div></section>` : ""}
  <section class="mt-12"><h2 class="text-2xl font-extrabold">أسئلة شائعة</h2>${faqItems.map((item) => `<details class="mt-4 rounded-2xl border border-[#e3e9f2] bg-white/70 p-5"><summary class="font-bold">${escapeHtml(item.q)}</summary><p class="mt-3 text-[#556070]">${escapeHtml(item.a)}</p></details>`).join("")}</section>
  </article><aside class="rounded-3xl bg-[#060f1c] p-7 text-white"><p>السعر يبدأ من</p><p class="mt-2 text-3xl font-extrabold text-[#ffe3a3]">${formatPrice(unit.starting_price)} جنيه</p><a href="${escapeHtml(unitInquiry(unit, project.slug))}" class="mt-6 inline-block rounded-full bg-[#1faa59] px-6 py-3 font-bold">تأكيد السعر والمتاح</a><br><a href="/projects/${escapeHtml(project.slug)}" class="mt-6 inline-block text-[#f0bd4f]">شوف المشروع بالكامل</a></aside></div></section></main>${shellFooterHtml("ar")}`;
  const schemas = [
    {
      "@type": "RealEstateListing",
      "@id": `${canonical}#listing`,
      url: canonical,
      name: `${unitType} في ${unit.project_name}`,
      description,
      image: imageList,
      ...(unit.created_at ? { datePosted: unit.created_at } : {}),
      dateModified: unit.last_updated_at,
      offers: { "@type": "Offer", price: numberValue(unit.starting_price), priceCurrency: "EGP", availability: "https://schema.org/InStock" },
      about: { "@type": "Accommodation", floorSize: { "@type": "QuantitativeValue", value: numberValue(unit.area_sqm), unitCode: "MTK" } },
    },
    {
      "@type": "FAQPage",
      "@id": `${canonical}#faq`,
      mainEntity: faqItems.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { name: "الرئيسية", item: SITE_URL },
        ...(areaLinked ? [{ name: area.ar, item: `${SITE_URL}${areaPath}` }] : []),
        ...(apartmentsCrumb ? [{ name: apartmentsCrumb.name, item: `${SITE_URL}${apartmentsCrumb.path}` }] : []),
        { name: project.developer, item: `${SITE_URL}${developerPath}` },
        { name: unit.project_name, item: projectUrl },
        { name: unitType, item: canonical },
      ].map((crumb, index) => ({ "@type": "ListItem", position: index + 1, ...crumb })),
    },
  ];
  return pageShell(shell, {
    title,
    description,
    canonical,
    image: imageList[0] || "",
    keywords: [],
    schemas,
    body: body.replace("</header>", `</header>${entityNavigation}`),
    robots: indexable
      ? "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1"
      : "noindex,follow",
  });
}

// The newest article written in the admin for this project, in full on the project page
// (its /guides/ URL points its canonical here).
function embeddedArticleHtml(guide, liveUnitIds, hasUnitList, coveredTopics = new Set(), unitPaths = null) {
  if (!guide || !guide.body_markdown || !guide.title) return "";
  const takeaways = (Array.isArray(guide.key_takeaways) ? guide.key_takeaways : []).map((item) => String(item || "").trim()).filter(Boolean).slice(0, 6);
  const reviewed = guide.reviewed_at ? new Intl.DateTimeFormat("ar-EG-u-nu-latn", { year: "numeric", month: "long", day: "numeric" }).format(new Date(guide.reviewed_at)) : "";
  return `<section class="mt-14" id="article"><p class="text-sm font-bold text-[#b47c17]">دليل Tycoons — تمت مراجعته قبل النشر</p>${hasUnitList ? '<a href="#units">شوف الوحدات وخطط السداد</a>' : ""}<h2 class="mt-2 text-3xl font-extrabold">${escapeHtml(guide.title)}</h2>${guide.excerpt ? `<p class="mt-4 text-lg leading-loose text-[#556070]">${escapeHtml(guide.excerpt)}</p>` : ""}${takeaways.length ? `<div class="mt-6 rounded-2xl border border-[#e3e9f2] bg-[#f7f9fc] p-5"><h3 class="text-xl font-extrabold">الخلاصة</h3><ul class="mt-3 list-disc ps-6 leading-loose">${takeaways.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></div>` : ""}${priceDateNoteHtml({ markdown: guide.body_markdown, reviewedAt: guide.reviewed_at, ar: true, unitsHref: hasUnitList ? "#units" : "" }).replace('class="price-date-note"', 'class="price-date-note mt-6 rounded-2xl border border-[#e3e9f2] bg-[#f7f9fc] p-4 text-[#556070]"')}<div class="guide-body">${renderSafeMarkdown(dropCoveredSections(publicEditorialMarkdown(guide.body_markdown, true), coveredTopics), { liveUnitIds, unitPaths })}</div>${reviewed ? `<p class="mt-6 text-sm text-[#556070]">آخر مراجعة: ${escapeHtml(reviewed)}${guide.reviewed_by_name ? ` — ${escapeHtml(guide.reviewed_by_name)}` : ""}</p>` : ""}</section>`;
}

// Short developer introduction (Supabase developers.about_ar) with a link to all its projects.
function developerAboutHtml(project) {
  const info = developerInfo(project.developer);
  if (!info || !info.about_ar) return "";
  return `<section class="mt-14"><h2 class="text-2xl font-extrabold">عن المطور: ${escapeHtml(info.name_ar || info.name)}</h2><p class="mt-4 leading-loose text-[#556070]">${escapeHtml(info.about_ar)}</p><a class="mt-3 inline-block font-bold text-[#b47c17] underline" href="/ar/developers/${escapeHtml(info.slug)}">كل مشاريع ${escapeHtml(info.name_ar || info.name)}</a></section>`;
}

// When the project page has its own written guide (which covers the developer), keep only
// the link to the developer's other projects instead of repeating the bio.
function developerLinkHtml(project) {
  const info = developerInfo(project.developer);
  if (!info) return "";
  return `<p class="mt-10"><a class="font-bold text-[#b47c17] underline" href="/ar/developers/${escapeHtml(info.slug || slugify(project.developer))}">كل مشاريع ${escapeHtml(info.name_ar || info.name)}</a></p>`;
}

// Published buyer-question guides about the project, linked right under its FAQ.
function buyerQuestionsHtml(project, guides) {
  const list = (Array.isArray(guides) ? guides : []).filter((guide) => guide && guide.slug && guide.title).slice(0, 12);
  if (!list.length) return "";
  return `<section class="mt-10"><h2 class="text-2xl font-extrabold">عايز تفاصيل أكتر؟ أسئلة المشترين عن ${escapeHtml(shortHeadingName(project, areaInfo(project.location).ar))}</h2><ul class="mt-6 space-y-3">${list.map((guide) => `<li><a class="block rounded-2xl border border-[#dde4ee] bg-white p-5 font-extrabold" href="${guide.language === "en" ? `/en/guides/${escapeHtml(guide.slug)}/` : `/guides/${escapeHtml(guide.slug)}/`}">${escapeHtml(guide.title)}</a>${guide.excerpt ? `<p class="mt-1 text-sm text-[#556070]">${escapeHtml(guide.excerpt)}</p>` : ""}</li>`).join("")}</ul></section>`;
}

module.exports = {
  arabicField, unitTitle, unitPath, renderProjectStatic, renderUnitStatic, escapeHtml, pageShell, shortHeadingName, nearbyProjectsHtml };
