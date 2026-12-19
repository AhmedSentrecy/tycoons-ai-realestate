// «أسئلة بالأرقام»: the questions buyers ask about a project, answered in one sentence each with the number
// and its date, so Google, AI answers (GEO/AEO) and the client all read the same figure.
// Built from the project's expert card (Supabase project_experts → content/project-experts/cards.json)
// and its active sales facts (Supabase sales_facts_public). Same data the search, voice assistant and Sara use.
//
// Rules kept from the expert cards:
// - The disadvantage and ask_only_if_client_asks are NEVER published here.
// - No listing-website names: rent/resale are "متوسط الأسعار المطلوبة في السوق" with their date.
// - Rent is quoted low / average / high; yield is the year's rent on the unit's full price (the card's own sentence).
// - The documentation (basis, number of listings, sample size) comes from card.evidence, which only the website
//   shows; Sara, WhatsApp, the MCP and the voice assistant get the card without it.

const AR = "\\u0600-\\u06FF";
const LISTING_SITES = new RegExp(
  "\\b(nawy|property\\s*finder|propertyfinder|aqarmap|bayut|dubizzle|olx|shary|wiserchat|on-wan|gpmegypt)\\b" +
    `|(?<![${AR}])(نوي|عقار\\s?ماب|بروبرتي\\s?فايندر|دوبيزل|بيوت)(?![${AR}])`,
  "i",
);

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
const egp = (value) => new Intl.NumberFormat("en-US").format(Math.round(Number(value) || 0));
const safe = (value) => !LISTING_SITES.test(String(value ?? ""));
// Public view columns already defined in 2026-11-27-project-experts.sql.
// Both readers must request the same scope and source metadata; no raw source URLs.
const SALES_FACTS_PUBLIC_COLUMNS = "project_id,developer,category,kind,statement_ar,source_type,source_label,source_date,valid_until";
const SOURCE_TYPES = new Set(["whatsapp", "web", "inventory", "owner", "research"]);
const cairoDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
}).format(now);

function bedroomsAr(count) {
  if (count === 0 || count === "0") return "استوديو";
  const n = Number(count);
  if (n === 1) return "غرفة واحدة";
  if (n === 2) return "غرفتين";
  if (n >= 3 && n <= 10) return `${n} غرف`;
  return "";
}

/** "X (Developer): text" → "text" when the fact already starts with the project name. */
function factText(fact, projectName) {
  const statement = clean(fact.statement_ar);
  const colon = statement.indexOf(": ");
  const head = colon > 0 ? statement.slice(0, colon) : "";
  const body = head && projectName && head.toLowerCase().includes(String(projectName).toLowerCase()) ? statement.slice(colon + 2) : statement;
  const label = clean(fact.source_label);
  return label ? `${body} (${label})` : body;
}

function rentEvidence(card) {
  const rent = card.rent || {};
  const evidence = (card.evidence && card.evidence.rent) || {};
  const counts = Array.isArray(evidence.segments) ? evidence.segments : [];
  // Older cards kept basis/listings inside rent; evidence wins when both exist.
  const listingsOf = (seg) => {
    const match = counts.find((e) => Number(e.bedrooms) === Number(seg.bedrooms) && Boolean(e.furnished) === Boolean(seg.furnished) && (e.unit_type || "apt") === (seg.unit_type || "apt"));
    return Number(match?.listings ?? seg.listings) || 0;
  };
  return { basis: clean(evidence.basis) || clean(rent.basis), listingsOf };
}

function rentAnswer(card) {
  const rent = card.rent || {};
  const { basis: evidenceBasis, listingsOf } = rentEvidence(card);
  const segments = Array.isArray(rent.segments) ? rent.segments : [];
  const lines = segments
    .filter((seg) => Number(seg.average_egp) > 0)
    .map((seg) => {
      const rooms = bedroomsAr(seg.bedrooms);
      const kind = `${seg.unit_type === "villa" ? "فيلا أو تاون" : "شقة"} ${rooms}${seg.furnished ? " مفروشة" : " مش مفروشة"}`.trim();
      const range = Number(seg.low_egp) && Number(seg.high_egp) && Number(seg.low_egp) !== Number(seg.high_egp) ? `من ${egp(seg.low_egp)} لـ ${egp(seg.high_egp)} جنيه في الشهر، والمتوسط حوالي ${egp(seg.average_egp)}` : `حوالي ${egp(seg.average_egp)} جنيه في الشهر`;
      const n = listingsOf(seg);
      const count = n === 1 ? "إعلان واحد" : n === 2 ? "إعلانين" : n >= 3 && n <= 10 ? `${n} إعلانات` : `${n} إعلان`;
      const sample = n ? ` (${count}${n < 3 ? "، عينة صغيرة" : ""})` : "";
      return `${kind}: ${range}${sample}`;
    });
  if (!lines.length) return "";
  const basis = evidenceBasis || "متوسط أسعار الإيجار المطلوبة في السوق";
  return `${lines.join(". ")}. ${basis}.`;
}

function resaleAnswer(card) {
  const resale = card.resale || {};
  const p = resale.price_per_sqm_egp || {};
  if (!Number(p.average)) return "";
  const range = Number(p.low) && Number(p.high) && Number(p.low) !== Number(p.high) ? `من ${egp(p.low)} لـ ${egp(p.high)} جنيه للمتر، والمتوسط حوالي ${egp(p.average)}` : `حوالي ${egp(p.average)} جنيه للمتر`;
  const basis = clean(card.evidence?.resale?.basis) || clean(resale.basis);
  const parts = [`سعر الريسيل ${range}`, basis].filter(Boolean);
  if (clean(resale.rent_yield_on_full_price)) parts.push(clean(resale.rent_yield_on_full_price));
  // resale.note is guidance for the assistant (how to compare), not text for the page.
  return `${parts.join(". ")}.`;
}

function plansAnswer(card) {
  const plans = card.payment_plans || {};
  const phases = Array.isArray(plans.phases) ? plans.phases : [];
  const lines = phases
    .filter((phase) => clean(phase.down_payment) && Number(phase.years))
    .map((phase) => {
      const extras = [phase.cash_discount ? `وخصم الكاش ${clean(phase.cash_discount)}` : "", clean(phase.note)].filter(Boolean).join("، ");
      return `${clean(phase.phase)}: مقدم ${clean(phase.down_payment)} والباقي على ${phase.years} سنين${extras ? `، ${extras}` : ""}`;
    });
  if (!lines.length) return "";
  const source = clean(plans.source);
  const delivery = clean(plans.delivery);
  return `${lines.join(". ")}.${delivery ? ` ${delivery}.` : ""}${source ? ` (${source})` : ""}`;
}

/** Coastal rent: per night and for the whole season (June–September plus part of April–May). */
function seasonAnswer(card) {
  const units = card?.rent_season?.units;
  if (!Array.isArray(units) || !units.length) return "";
  const million = (value) => `${(Number(value) / 1e6).toFixed(2).replace(/\.?0+$/, "")} مليون`;
  // Sokhna/Galala rent spreads over the year (winter and summer); the North Coast has one summer season.
  const whole = card.rent_season.period === "year" ? "والسنة كلها" : "والموسم كله";
  const range = (low, high, show) => (Number(low) && Number(high) && Number(low) !== Number(high) ? ` (من ${show(low)} لـ ${show(high)})` : "");
  const lines = [...units].sort((a, b) => a.bedrooms - b.bedrooms).map((unit) =>
    `شاليه ${bedroomsAr(unit.bedrooms)}: الليلة حوالي ${egp(unit.night_average_egp)} جنيه${range(unit.night_low_egp, unit.night_high_egp, egp)}، ${whole} حوالي ${million(unit.season_average_egp)}${range(unit.season_low_egp, unit.season_high_egp, million)}`);
  const season = clean(card.rent_season.season);
  return `${lines.join("؛ و")}.${season ? ` ${card.rent_season.period === "year" ? "الإشغال" : "الموسم"}: ${season}.` : ""}`;
}

/** «سعر المتر دلوقتي» from the project's details: average with a low and a high per unit kind. */
function priceNowAnswer(card) {
  const kinds = card?.price_per_sqm_now;
  if (!kinds || typeof kinds !== "object") return "";
  const lines = Object.entries(kinds)
    .filter(([, value]) => value && value.average)
    .map(([kind, value]) => `${clean(kind)}: حوالي ${egp(value.average)} جنيه للمتر${value.low && value.high && value.high - value.low > 3000 ? ` (من ${egp(value.low)} لـ ${egp(value.high)})` : ""}`);
  return lines.length ? `سعر المتر دلوقتي: ${lines.join("، و")}.` : "";
}

function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : "";
}

// Public feeds are grouped upstream. Recheck scope and expiry here for cached or mixed inputs.
function usableFact(fact, projectId, developer, today) {
  if (!fact || typeof fact.statement_ar !== "string" || !clean(fact.statement_ar) || (fact.status != null && fact.status !== "active")) return false;
  if (projectId !== undefined && (!projectId || fact.project_id !== projectId)) return false;
  if (fact.phase_slug || (fact.developer && clean(fact.developer) !== clean(developer))) return false;
  if (fact.valid_until != null && (!validDay(fact.valid_until) || fact.valid_until < today)) return false;
  if (fact.source_date != null && (!validDay(fact.source_date) || fact.source_date > today)) return false;
  if (fact.category === "track_record") {
    if (!fact.source_date || typeof fact.source_label !== "string" || !clean(fact.source_label)) return false;
    // A project-linked record also needs its developer identity. Source type is
    // useful metadata, not by itself proof that a report was official.
    if (projectId !== undefined && (typeof fact.developer !== "string" || !clean(fact.developer))) return false;
    if (fact.source_type != null && (!SOURCE_TYPES.has(fact.source_type) || fact.source_type === "inventory")) return false;
    const dates = fact.source_label.match(/\d{4}-\d{2}-\d{2}/g) || [];
    if (dates.some(date => date !== fact.source_date)) return false;
  }
  return safe(fact.statement_ar) && safe(fact.source_label);
}

function developerParts(card) {
  const dev = card?.developer_summary || {};
  const parts = [];
  if (dev.founded) parts.push(`اتأسست سنة ${dev.founded}`);
  const figure = (prefix, field) => {
    if (clean(field?.value)) parts.push(prefix + clean(field.value) + (clean(field.basis) ? ` (${clean(field.basis)})` : ""));
  };
  figure("سلّمت ", dev.delivered_units_total);
  figure("وفي 2025 سلّمت ", dev.deliveries_2025);
  return parts.join("، ");
}

function datedRecord(fact, projectName) {
  const text = factText(fact, projectName);
  return text.includes(fact.source_date) ? text : text + "، " + fact.source_date;
}

// Build the answers and their date in a single pass using a single Cairo day.
function numbersFaqReport({ projectId, projectName, developer, card, facts = [], now = new Date() }) {
  const today = cairoDay(now);
  const name = clean(card?.project?.name_ar) || clean(projectName);
  const devName = clean(card?.project?.developer) || clean(developer);
  const items = [];
  let updated = "";
  const add = (question, answer, used = [], usesCard = true) => {
    if (!clean(answer) || !safe(answer) || !safe(question)) return;
    items.push({ question: clean(question), answer: clean(answer) });
    const dates = used.map(fact => fact.source_date);
    if (usesCard) dates.push(card?.card_version);
    for (const date of dates) if (validDay(date) && date <= today && date > updated) updated = date;
  };
  const own = (Array.isArray(facts) ? facts : []).filter(fact => usableFact(fact, projectId, devName, today));
  const deals = own.filter((fact) => fact.category === "offer" || fact.category === "urgency" || fact.category === "eoi");

  if (card) {
    const rentKinds = new Set((card.rent?.segments || []).map((seg) => (seg.unit_type === "villa" ? "villa" : "apt")));
    const rentWhat = rentKinds.has("villa") ? (rentKinds.has("apt") ? "الشقق والفلل" : "الفلل والتاون") : "الشقق";
    add(`إيجار ${rentWhat} في ${name} كام؟`, rentAnswer(card));
    add(`إيجار الشاليه في ${name} ${card.rent_season?.period === "year" ? "في السنة" : "في الموسم"} كام؟`, seasonAnswer(card));
    // The card's spoken sentence says «الشقة دي», so the page names the example unit first.
    const example = clean(card.yield_example?.unit);
    const spoken = clean(card.yield_example?.spoken);
    add(`العائد من إيجار شقة في ${name} كام؟`, spoken ? `${example ? `مثال: ${example}. ` : ""}${spoken}` : "");
    add(`سعر الريسيل في ${name} كام للمتر؟`, resaleAnswer(card));
    add(`إيه أنظمة السداد في ${name}؟`, plansAnswer(card));
    add(`سعر المتر في ${name} كام دلوقتي؟`, priceNowAnswer(card));
  }
  if (deals.length) add(`إيه العروض الحالية في ${name}؟`, deals.map((fact) => factText(fact, projectName)).join(". "), deals, false);
  const rentFacts = own.filter((fact) => fact.category === "rental");
  if (!card && rentFacts.length) add(`الإيجار والعائد في ${name} كام؟`, rentFacts.map((fact) => factText(fact, projectName)).join(". "), rentFacts, false);
  if (devName && (!clean(developer) || devName === clean(developer))) {
    const profile = developerParts(card);
    const track = own.filter(fact => fact.category === "track_record");
    const text = [profile, ...track.map(fact => datedRecord(fact, projectName))].filter(Boolean).join(". ");
    if (text) add(`${devName} سلّمت إيه قبل كده؟`, (text + ".").replace(/\.\.$/, "."), track, Boolean(profile));
  }
  return { items, updated };
}

function numbersFaq(input) { return numbersFaqReport(input).items; }
function numbersFaqUpdated(input) { return numbersFaqReport(input).updated; }

function dayAr(value) {
  const day = String(value || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** The «أسئلة بالأرقام عن <project>» section (empty string when there are no items). */
function numbersFaqHtml(items, { projectName, updated, escapeHtml }) {
  if (!items.length) return "";
  const when = dayAr(updated);
  const rows = items.map((item) => `<div class="mt-4 rounded-2xl border border-[#e3e9f2] bg-white/80 p-5"><h3 class="font-extrabold">${escapeHtml(item.question)}</h3><p class="mt-3 leading-loose text-[#556070]">${escapeHtml(item.answer)}</p></div>`).join("");
  return `<section class="mb-12" id="numbers"><h2 class="text-3xl font-extrabold">أسئلة بالأرقام عن ${escapeHtml(projectName)}</h2>${when ? `<p class="mt-3 text-sm text-[#556070]">آخر تحديث: ${escapeHtml(when)}. الأرقام بتتأكد وقت الحجز.</p>` : ""}${rows}</section>`;
}

module.exports = { numbersFaqReport, numbersFaq, numbersFaqHtml, numbersFaqUpdated, LISTING_SITES, SALES_FACTS_PUBLIC_COLUMNS, cairoDay };
