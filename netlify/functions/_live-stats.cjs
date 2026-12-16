"use strict";

// Live figures for written guides (Dec 2026). Every count, price level and date in an area guide
// comes from the units listed on the site at the moment the page is built, so the text never
// disagrees with the list under it. Guides write tokens and fillLive() replaces them:
//   {{live:intro}}  "N projects from D developers and U priced units (updated <date>)"
//   {{live:asof}}   "figures computed from today's listed units (updated <date>)"
//   {{live:prices}} price levels by unit type (from, typical, typical size, price per m²)
//   {{live:date}}   the latest update date of the listed units
//   {{live:projects}} {{live:developers}} {{live:units}} {{live:min}}  single figures

const { projectsAr, unitsAr, isCommercialUnit } = require("./_display-text.cjs");

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function num(value) {
  const n = Number(String(value ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function median(values) {
  const sorted = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Cairo calendar date of an ISO time.
function cairoParts(iso) {
  const time = Date.parse(iso || "");
  if (!Number.isFinite(time)) return null;
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", day: "numeric", month: "numeric", year: "numeric" }).formatToParts(new Date(time));
  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  return { day: get("day"), month: get("month"), year: get("year") };
}

function liveDate(iso, lang) {
  const parts = cairoParts(iso);
  if (!parts) return "";
  return lang === "ar" ? `${parts.day} ${AR_MONTHS[parts.month - 1]} ${parts.year}` : `${parts.day} ${EN_MONTHS[parts.month - 1]} ${parts.year}`;
}

// Short money: 2,800,000 -> "2.8 مليون" / "EGP 2.8 million"; under a million in thousands.
function money(value, lang) {
  if (!value) return "";
  if (value >= 1e6) {
    const m = value >= 1e7 ? Math.round(value / 1e6) : Math.round(value / 1e5) / 10;
    return lang === "ar" ? `${m} مليون` : `EGP ${m} million`;
  }
  const k = Math.round(value / 1e3);
  return lang === "ar" ? `${k} ألف جنيه` : `EGP ${k.toLocaleString("en-US")} thousand`;
}

const TYPE_GROUPS = [
  { key: "apartment", test: /apartment|studio|flat|penthouse|loft|شقة|ستوديو|بنتهاوس/i, ar: "الشقق", en: "Apartments" },
  { key: "chalet", test: /chalet|cabin|شاليه/i, ar: "الشاليهات", en: "Chalets" },
  { key: "duplex", test: /duplex|دوبلكس/i, ar: "الدوبلكس", en: "Duplexes" },
  { key: "town", test: /town|twin|quattro|تاون|توين/i, ar: "التاون هاوس والتوين هاوس", en: "Townhouses and twin houses" },
  { key: "villa", test: /villa|فيلا|palace|قصر/i, ar: "الفلل", en: "Villas" },
];

function groupOf(unit) {
  const type = String(unit?.unit_type || "");
  // "G-Villa" / "iVilla" are duplex-style units, not standalone villas.
  if (/\b(g[- ]?villa|i[- ]?villa)\b/i.test(type)) return "duplex";
  const group = TYPE_GROUPS.find((item) => item.test.test(type));
  return group ? group.key : "";
}

const READY_TEXT = /^(ready|rtm\b|immediate|استلام فوري|جاهز)/i;

function computeLive(projects) {
  const list = Array.isArray(projects) ? projects : [];
  const all = list.flatMap((project) => (Array.isArray(project.units) ? project.units : []));
  const homes = all.filter((unit) => !isCommercialUnit(unit));
  const priced = (homes.length ? homes : all).filter((unit) => num(unit.starting_price));
  const developers = new Set(list.map((project) => String(project.developer || "").trim().toLowerCase()).filter(Boolean));
  const updated = all.map((unit) => String(unit.last_updated_at || "")).filter((value) => Number.isFinite(Date.parse(value))).sort().pop() || "";
  const groups = {};
  for (const unit of priced) {
    const key = groupOf(unit);
    if (!key) continue;
    (groups[key] = groups[key] || []).push(unit);
  }
  const levels = TYPE_GROUPS.map((group) => {
    const units = groups[group.key] || [];
    if (units.length < 3) return null;
    const prices = units.map((unit) => num(unit.starting_price));
    const areas = units.map((unit) => num(unit.area_sqm)).filter((a) => a >= 20 && a <= 3000);
    const perM2 = units.map((unit) => {
      const area = num(unit.area_sqm);
      return area >= 20 && area <= 3000 ? num(unit.starting_price) / area : 0;
    }).filter(Boolean);
    return {
      ...group,
      count: units.length,
      from: Math.min(...prices),
      typical: median(prices),
      typicalArea: areas.length >= 3 ? Math.round(median(areas)) : 0,
      perM2: perM2.length >= 3 ? Math.round(median(perM2) / 1000) * 1000 : 0,
    };
  }).filter(Boolean);
  // Projects with a priced home that is ready now, with the lowest price among those ready homes.
  const ready = list.map((project) => {
    const units = (project.units || []).filter((unit) => !isCommercialUnit(unit) && num(unit.starting_price) && READY_TEXT.test(String(unit.delivery_text || "").trim()));
    return units.length ? { project, from: Math.min(...units.map((unit) => num(unit.starting_price))) } : null;
  }).filter(Boolean);
  return {
    ready,
    projects: list.filter((project) => (project.units || []).length).length,
    developers: developers.size,
    units: priced.length,
    allUnits: all.length,
    min: priced.length ? Math.min(...priced.map((unit) => num(unit.starting_price))) : 0,
    updated,
    levels,
  };
}

function introText(live, label, lang) {
  const date = liveDate(live.updated, lang);
  if (lang === "ar") {
    return `في Tycoons عندنا دلوقتي ${projectsAr(live.projects)} في ${label} لـ ${live.developers} مطور، و${unitsAr(live.units)} بأسعارها${date ? ` (آخر تحديث ${date})` : ""}، والأرقام دي بتتحدّث أوتوماتيك مع كل تحديث للأسعار.`;
  }
  return `${date ? `As of ${date}, ` : ""}Tycoons lists ${live.projects} available ${live.projects === 1 ? "project" : "projects"} in ${label} from ${live.developers} ${live.developers === 1 ? "developer" : "developers"}, with ${live.units} priced ${live.units === 1 ? "unit" : "units"}; these figures update automatically with every price update.`;
}

function asofText(live, lang) {
  const date = liveDate(live.updated, lang);
  return lang === "ar"
    ? `الأرقام دي محسوبة أوتوماتيك من ${unitsAr(live.units)} متاحة عندنا دلوقتي${date ? ` (آخر تحديث ${date})` : ""}، وهي أسعار بداية بالتقسيط، مش سعر نهائي.`
    : `These figures are computed automatically from the ${live.units} units listed today${date ? ` (updated ${date})` : ""} and are starting prices on installments, not final prices.`;
}

function pricesText(live, lang) {
  if (!live.levels.length) return lang === "ar" ? "أسعار كل الوحدات المتاحة ظاهرة في القائمة تحت." : "Prices of every listed unit are in the list below.";
  const parts = live.levels.map((level) => {
    if (lang === "ar") {
      let text = `${level.ar} بتبدأ من ${money(level.from, "ar")}، وفي نص المعروض حوالي ${money(level.typical, "ar")}`;
      if (level.typicalArea) text += ` لمساحة حوالي ${level.typicalArea} متر`;
      if (level.perM2) text += `، يعني حوالي ${Math.round(level.perM2 / 1000)} ألف جنيه للمتر`;
      return `${text} (${unitsAr(level.count)})`;
    }
    let text = `${level.en} start from ${money(level.from, "en")}, with a typical price around ${money(level.typical, "en")}`;
    if (level.typicalArea) text += ` for about ${level.typicalArea} m²`;
    if (level.perM2) text += ` (about EGP ${Math.round(level.perM2 / 1000)} thousand per m²)`;
    return `${text} — ${level.count} units`;
  });
  return lang === "ar" ? `${parts.join(". ")}.` : `${parts.join(". ")}.`;
}

function readyText(live, lang) {
  const names = (live.ready || []).slice(0, 6).map(({ project }) => project.name);
  if (lang === "ar") return names.length ? `أيوه، عندنا دلوقتي وحدات جاهزة في ${names.join("، ")}. الجاهز غالبًا مقدمه أعلى وتقسيطه أقصر.` : "مفيش وحدات جاهزة مسجّلة عندنا دلوقتي، ابعتلنا ونقولك أقرب استلام.";
  return names.length ? `Yes, we currently list ready homes in ${names.join(", ")}. They usually need a higher down payment and a shorter plan.` : "No ready homes are listed with us right now; message us for the nearest delivery.";
}

// Replaces {{live:...}} tokens in one string.
function fillLive(text, live, label, lang) {
  const value = String(text ?? "");
  if (!value.includes("{{live:")) return value;
  return value
    .replace(/\{\{live:intro\}\}/g, () => introText(live, label, lang))
    .replace(/\{\{live:asof\}\}/g, () => asofText(live, lang))
    .replace(/\{\{live:prices\}\}/g, () => pricesText(live, lang))
    .replace(/\{\{live:ready\}\}/g, () => readyText(live, lang))
    .replace(/\{\{live:date\}\}/g, () => liveDate(live.updated, lang))
    .replace(/\{\{live:projects\}\}/g, () => Number(live.projects).toLocaleString("en-US"))
    .replace(/\{\{live:developers\}\}/g, () => String(live.developers))
    .replace(/\{\{live:units\}\}/g, () => Number(live.allUnits || live.units).toLocaleString("en-US"))
    .replace(/\{\{live:min\}\}/g, () => money(live.min, lang));
}

// Fills tokens through a guide's sections ([[heading, paragraphs[]]]) and FAQ ([[q, a]]).
function fillSections(sections, live, label, lang) {
  return (Array.isArray(sections) ? sections : []).map(([heading, text]) => [
    fillLive(heading, live, label, lang),
    Array.isArray(text) ? text.map((paragraph) => fillLive(paragraph, live, label, lang)) : fillLive(text, live, label, lang),
  ]);
}


// Per-area figures for written guides: {{area:<slug>:<field>}} and {{cheaper:<a>:<b>}}.
// `byArea(slug)` returns that area's projects. Fields: projects, ppm (median price per m², all home
// types), aptarea / aptprice / aptppm (apartments only). Unknown or empty -> "" so the caller can
// drop the sentence instead of printing a wrong number.
function areaFigures(projects) {
  const list = Array.isArray(projects) ? projects : [];
  const homes = list.flatMap((p) => (p.units || []).filter((u) => !isCommercialUnit(u) && num(u.starting_price)));
  const ppmOf = (units) => {
    const v = units.map((u) => { const a = num(u.area_sqm); return a >= 20 && a <= 3000 ? num(u.starting_price) / a : 0; }).filter(Boolean);
    return v.length >= 5 ? median(v) : 0;
  };
  const apts = homes.filter((u) => groupOf(u) === "apartment");
  const aptAreas = apts.map((u) => num(u.area_sqm)).filter((a) => a >= 20 && a <= 3000);
  return {
    projects: list.filter((p) => (p.units || []).length).length,
    ppm: ppmOf(homes),
    aptppm: ppmOf(apts),
    aptarea: aptAreas.length >= 5 ? Math.round(median(aptAreas)) : 0,
    aptprice: apts.length >= 5 ? median(apts.map((u) => num(u.starting_price))) : 0,
  };
}

function fillAreaTokens(text, byArea, lang) {
  const cache = {};
  const fig = (slug) => (cache[slug] = cache[slug] || areaFigures(byArea(slug)));
  const k = (v) => (v ? (lang === "ar" ? `${Math.round(v / 1000)} ألف جنيه` : `EGP ${Math.round(v / 1000)}k`) : "");
  return String(text)
    .replace(/\{\{area:([a-z-]+):([a-z]+)\}\}/g, (_, slug, field) => {
      const f = fig(slug);
      if (field === "projects") return f.projects ? String(f.projects) : "";
      if (field === "count") return f.projects ? (lang === "ar" ? projectsAr(f.projects) : `${f.projects} project${f.projects === 1 ? "" : "s"}`) : "";
      if (field === "aptarea") return f.aptarea ? String(f.aptarea) : "";
      if (field === "aptprice") return money(f.aptprice, lang);
      if (field === "ppm" || field === "aptppm") return k(f[field]);
      return "";
    })
    .replace(/\{\{cheaper:([a-z-]+):([a-z-]+)\}\}/g, (_, a, b) => {
      const x = fig(a).ppm, y = fig(b).ppm;
      return x && y && y > x ? `${Math.round((1 - x / y) * 100)}%` : "";
    });
}

module.exports = { computeLive, fillLive, fillSections, liveDate, money, groupOf, areaFigures, fillAreaTokens };
