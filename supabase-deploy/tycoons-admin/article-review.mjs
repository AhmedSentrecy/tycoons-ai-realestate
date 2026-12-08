// Pure shared review policy. Inputs in `sources` must be freshly loaded public rows,
// never the article's source_refs snapshots or model/client review flags.
const FIELDS = ["focus_keyword", "title", "slug", "excerpt", "meta_title", "meta_description", "key_takeaways", "body_markdown", "faq"];
// Structured SEO fields are reviewed as plain text, one line per item, with
// exactly the same numeric/commercial policy as the article body.
function fieldText(article, field) {
  const value = article?.[field];
  if (field === "key_takeaways") return Array.isArray(value) ? value.map((item) => String(item ?? "")).join("\n") : "";
  if (field === "faq") return Array.isArray(value) ? value.flatMap((item) => [String(item?.question ?? ""), String(item?.answer ?? "")]).join("\n") : "";
  return String(value ?? "");
}
const KINDS = ["price", "down_payment", "installments", "delivery", "availability"];
const clean = (value, max = 2000) => String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const key = (value) => clean(value).normalize("NFKC").toLocaleLowerCase();
const own = (row, raw, normalized) => Object.hasOwn(row, raw) ? row[raw] : row[normalized];
const positive = (value) => Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
const digits = (value) => String(value).replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit))).replace(/٫/g, ".").replace(/٪/g, "%").replace(/[٬,]/g, "");
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function unitRow(row) {
  return {
    id: clean(row.id, 80), project_id: clean(row.project_id, 80), unit_type: clean(row.unit_type, 160),
    area_sqm: positive(row.area_sqm), price: positive(own(row, "starting_price", "starting_price_egp")),
    down_payment: clean(own(row, "down_payment_text", "down_payment"), 200),
    installments: clean(own(row, "installments_text", "installments"), 200),
    delivery: clean(own(row, "delivery_text", "delivery"), 160),
    availability: clean(own(row, "availability_status", "availability"), 40),
    updated: clean(own(row, "last_updated_at", "source_last_updated_at"), 50).slice(0, 10),
  };
}

function displayFact(unit, kind) {
  if (kind === "price") return unit.price ? `${unit.price} EGP` : "";
  if (kind === "down_payment") {
    const values = [...digits(unit.down_payment).matchAll(/(?<![\d.])([+-]?\d+(?:\.\d+)?)\s*%/g)];
    return values.length && values.every(([, value]) => Number(value) >= 0 && Number(value) <= 100) ? unit.down_payment : "";
  }
  if (kind === "installments") {
    const values = [...digits(unit.installments).matchAll(/(?<![\d.])([+-]?\d+(?:\.\d+)?)\s*(?:سنوات?|سنة|years?|yrs?|y\b)/gi)];
    return values.length && values.every(([, value]) => Number(value) > 0 && Number.isFinite(Number(value))) ? unit.installments : "";
  }
  if (kind === "delivery") {
    const dates = [...digits(unit.delivery).matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)];
    return dates.length && dates.every(([date]) => validDate(date)) ? unit.delivery : "";
  }
  if (kind === "availability") return ["available", "sold", "not_confirmed", "review_only", "new_launch"].includes(unit.availability) ? unit.availability : "";
  return "";
}

function canonicalLines(unit, language) {
  if (!unit.unit_type || !validDate(unit.updated)) return [];
  const ar = language !== "en";
  const link = `[${unit.unit_type}](/units/${encodeURIComponent(unit.id)})`;
  const updated = `${ar ? "تاريخ المصدر" : "source updated"}: ${unit.updated}`;
  const lines = [];
  // The generator labels this sample as available, so a changed availability
  // status must invalidate that sample instead of silently relabeling it.
  if (unit.availability === "available") lines.push(`- ${link}${unit.area_sqm !== null ? `: ${unit.area_sqm} ${ar ? "م²" : "m²"}` : ""} — ${ar ? "الحالة في بيانات المصدر" : "source status"}: ${unit.availability} — ${updated}.`);
  const labels = ar
    ? { price: "السعر", down_payment: "الدفعة المقدمة", installments: "التقسيط", delivery: "التسليم", availability: "التوافر" }
    : { price: "Price", down_payment: "Down payment", installments: "Installments", delivery: "Delivery", availability: "Availability" };
  for (const kind of KINDS) {
    const value = displayFact(unit, kind);
    if (value) lines.push(`- ${labels[kind]}: ${value} — ${link} — ${updated} — ${ar ? "يجب التحقق منه قبل النشر" : "must be verified before publication"}.`);
  }
  return lines;
}

function stripKnownNames(value, projects) {
  let result = value;
  for (const project of projects) {
    const location = clean(project.location);
    const locationSlug = location.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    // Only current, scoped project locations establish place identities. The
    // editable area_name is never an exemption, nor is a digits-only slug.
    // The URL form of the name (Mountain View 1.1 -> mountain-view-1-1) identifies the
    // project inside an article slug, like the name does in prose.
    const nameSlug = clean(project.name).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const slugBase = clean(project.slug).split("--")[0];
    const names = [project.name, project.slug, /[a-z]/i.test(nameSlug) ? nameSlug : "", /[a-z]/i.test(slugBase) ? slugBase : "", /\p{L}/u.test(location) ? location : "", /[a-z]/i.test(locationSlug) ? locationSlug : ""];
    for (const name of names.filter(Boolean).sort((a, b) => b.length - a.length)) {
      // A digit-bearing name (5A, 97 Hills) is an entity, not a quantity. Arabic
      // writes attached prepositions/article before names (لـ5A، بـ5A، و5A، ال5A),
      // optionally with a tatweel; those prefixes keep the name an identity.
      const escaped = String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      result = result.replace(new RegExp(`(?<![\\p{L}\\p{N}])((?:وبال|وال|بال|فال|كال|لل|ال|و|ف|ب|ل|ك)?ـ*)${escaped}(?![\\p{L}\\p{N}])`, "giu"), "$1project");
    }
  }
  return result;
}

/** @returns {{code: string, field: string, severity: 'blocker'|'review', message: string}[]} */

// ---------- project guides (Nov 2026) ----------
// A guide written by "اكتب المقال" has fixed headings and becomes the project page's own guide
// (netlify/functions/_localized-project-content.cjs keeps the same markers). Guides follow the
// tycoons-project-guides rules, checked here so nothing that breaks them can be published.
const GUIDE_MARKERS = {
  ar: [/^##\s+المطور:/m, /^##\s+عيوب\s.+نقط لازم تعرفها قبل الشراء/m, /^##\s+قبل ما تحجز/m],
  en: [/^##\s+Developer:/m, /^##\s+Drawbacks of\s/m, /^##\s+Before you book/m],
};
export function isProjectGuide(article) {
  const lang = article?.language === "en" ? "en" : "ar";
  const body = String(article?.body_markdown ?? "");
  return (!article?.target_type || article.target_type === "project") && GUIDE_MARKERS[lang].every((re) => re.test(body));
}
// The only numbers a guide may carry: land area in feddan, road numbers, sourced distances or
// minutes, and the year in the title. Prices, percentages, payment terms and dates stay blocked.
const GUIDE_NUMBERS = [
  /\d[\d,.]*\s*(?:فدان|فدادين|feddans?)/giu,
  /(?:الكيلو|كيلو|Km|KM|km|kilometre|kilometer)\s*\d+/gu,
  /\d+(?:[.,]\d+)?\s*(?:كم|كيلو(?:متر)?(?:ات)?|km|kilometres?|kilometers?)(?![\p{L}])/giu,
  /\d+\s*(?:دقيقة|دقايق|دقائق|minutes?|mins?)(?![\p{L}])/giu,
  /(?:محور|طريق)\s*\d+\s*يوليو|26th of July|\d+(?:st|nd|rd|th)\s+(?:Street|Settlement|of October)/giu,
  /(?:السادس من أكتوبر|6\s*أكتوبر|6 اكتوبر)/gu,
  /(?<![\p{N}])2026(?![\p{N}])/gu,
];
const stripGuideNumbers = (value) => GUIDE_NUMBERS.reduce((text, re) => text.replace(re, " "), value);
const normAr = (value) => clean(value).normalize("NFKC").toLocaleLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");
const words = (value) => String(value ?? "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#*>`_-]/g, " ").split(/\s+/).filter((word) => /\p{L}/u.test(word)).length;
function guideIssues(article, add, names = []) {
  const lang = article?.language === "en" ? "en" : "ar";
  const body = String(article?.body_markdown ?? "");
  const keyword = normAr(article?.focus_keyword);
  const metaTitle = clean(article?.meta_title, 400);
  const metaDescription = clean(article?.meta_description, 800);
  const faq = Array.isArray(article?.faq) ? article.faq.filter((item) => clean(item?.question) && clean(item?.answer)) : [];
  const [minWords, maxWords] = lang === "en" ? [600, 1000] : [900, 1400];
  const bodyWords = words(body);
  // The Google title starts with the searched Arabic name, not the Latin one (BUILD-RULES §6: «كمبوند X المنطقة 2026 | Latin»).
  if (lang === "ar" && metaTitle && !/^[\u0600-\u06FF]/.test(metaTitle)) add("guide_title_arabic_first", "meta_title", "blocker", "Start the Google title with the Arabic name people search (e.g. كمبوند … 2026 | Latin name), not the Latin name.");
  if (metaTitle.length > 60) add("guide_meta_title_length", "meta_title", "blocker", `Google title is ${metaTitle.length} characters; keep it at 60 or less so it is never cut.`);
  if (metaDescription.length < 100 || metaDescription.length > 165) add("guide_meta_description_length", "meta_description", "blocker", `Google description is ${metaDescription.length} characters; keep it between 120 and 160.`);
  if (bodyWords < minWords) add("guide_too_short", "body_markdown", "blocker", `The guide body has ${bodyWords} words; it needs at least ${minWords}.`);
  if (bodyWords > maxWords + 150) add("guide_too_long", "body_markdown", "review", `The guide body has ${bodyWords} words; aim for ${minWords}-${maxWords}.`);
  if (faq.length < 6) add("guide_faq_count", "faq", "blocker", `The guide has ${faq.length} questions; it needs at least 6.`);
  if (keyword) {
    const opening = normAr(body.split(/\n\s*\n/).find((part) => part.trim() && !/^#/.test(part.trim())) || "");
    if (!normAr(metaDescription).includes(keyword)) add("guide_keyword_missing", "meta_description", "blocker", "The Google description must contain the focus keyword.");
    if (!opening.includes(keyword)) add("guide_keyword_missing", "body_markdown", "blocker", "The opening paragraph must contain the focus keyword.");
    if (!body.split(/\r?\n/).some((line) => /^##\s/.test(line) && normAr(line).includes(keyword))) add("guide_keyword_heading", "body_markdown", "review", "No section heading contains the focus keyword.");
    if (!faq.some((item) => normAr(item.question).includes(keyword))) add("guide_keyword_faq", "faq", "review", "No FAQ question contains the focus keyword.");
    if (!normAr(metaTitle).includes(keyword)) add("guide_keyword_title", "meta_title", "review", "The Google title does not contain the focus keyword (fine only when the keyword means another project).");
  }
  const all = FIELDS.map((field) => fieldText(article, field)).join("\n");
  if (/(?<![\p{L}])(?:[وب]?أكر|[وب]?اكر|acres?)(?![\p{L}])/iu.test(all)) add("guide_acre", "body_markdown", "blocker", "Write land area in feddan only (فدان), never acres.");
  if (/\]\(\s*(?:https?:)?\/\//i.test(body)) add("guide_external_link", "body_markdown", "blocker", "Remove external links; the guide links only to pages on our site.");
  if (/نظرة (?:سريعة|عملية|مركزة)|لمحة|دليل مبسّط|ملف مفصّل/.test(all)) add("guide_stock_phrase", "body_markdown", "blocker", "Remove stock phrases such as نظرة سريعة or لمحة.");
  // Tycoons voice (5 Nov 2026): no hype, no pressure, no promised returns.
  const hype = /(?:أقوى|أفضل|اقوى|افضل) مشروع(?:ات)? (?:في|ف) مصر|فرص[ةه] (?:متتعوضش|لا تعوض|لا تتعوض|ما تتعوضش)|(?:الحق|إلحق|الحقوا) (?:قبل|احجز)|آخر (?:الوحدات|وحدات)|لوكيشن مرعب|الحصان (?:الأسود|الاسود|الكسبان)|عائد مضمون|ربح مضمون|مضمون ١٠٠|best project in egypt|once[- ]in[- ]a[- ]lifetime|guaranteed (?:return|profit)|last (?:few )?units|hurry/iu.exec(all);
  if (hype) add("guide_hype", "body_markdown", "blocker", `Remove hype or pressure wording: “${hype[0]}”. Say what the project offers and who it suits instead.`);
  // Arabic guides read fully in Arabic (audit 5 Nov 2026, District 5: "Availability وPayment Plan",
  // "South New Cairo"). Project and developer names stay Latin; place names and sales terms never do.
  if (lang === "ar") {
    let prose = all.replace(/\]\([^)]*\)/g, "]");
    // Project and developer names stay as written, even when they hold a place name (iCity New Cairo).
    for (const name of names.map((value) => clean(value)).filter((value) => value.length > 2).sort((a, b) => b.length - a.length)) prose = prose.split(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi")).join(" ");
    // Sales terms never appear in English; a place name may be part of a longer project name, so it is a review note.
    const term = /\b(?:availability|payment plans?|down ?payments?|installments?|delivery|ready to move|typical|garden apartment|bedrooms?|compound)\b/i.exec(prose);
    if (term) add("guide_english_mix", "body_markdown", "blocker", `Write “${term[0]}” in Arabic; only project and developer names stay in Latin letters.`);
    const place = /\b(?:new cairo|fifth settlement|sheikh zayed|north coast|sahel|6th of october|october city|ain sokhna|sokhna|new capital|administrative capital|mostakbal city)\b/i.exec(prose);
    if (place) add("guide_english_place", "body_markdown", "review", `Write “${place[0]}” in Arabic unless it is part of the project's name.`);
    // English words in Arabic letters, when Arabic has the word (Ahmed, 5 Nov 2026: «صف أول» not «فيرست رو»).
    const arabized = /(?:فيرست\s*رو|تيبيكال|سي\s*فيو|فول\s*فيو|لاجون\s*فيو|بول\s*فيو|ميدل|كورنر|داون\s*بيمنت|بيمنت\s*بلان|ديليفري|أفايلابيليتي|افايلابيليتي|ريسيل|ريسيل)/.exec(prose);
    if (arabized) add("guide_arabized_english", "body_markdown", "blocker", `Write “${arabized[0]}” as an Arabic word (صف أول، دور متكرر، إطلالة على البحر، وسط، طرفي، مقدم، خطة سداد، استلام، إعادة بيع).`);
    if (/جاردن/.test(prose)) add("guide_arabized_english", "body_markdown", "review", "Write «جاردن» as «حديقة» unless it is part of a project name.");
    const heading = body.split(/\r?\n/).find((line) => /^##\s/.test(line) && !/[؀-ۿ]/.test(line));
    if (heading) add("guide_heading_latin", "body_markdown", "review", `Heading “${heading.replace(/^#+\s*/, "")}” has no Arabic; write the searched Arabic name in it.`);
  }
}

export function assessArticleReview(article, sources = {}) {
  const issues = [];
  const add = (code, field, severity, message) => {
    if (!issues.some((issue) => issue.code === code && issue.field === field)) issues.push({ code, field, severity, message });
  };
  const refs = Array.isArray(article?.source_refs) ? article.source_refs : [];
  const projects = (Array.isArray(sources.projects) ? sources.projects : []).filter((project) => {
    if (!project || !clean(project.id)) return false;
    if (article.target_type === "project") return String(project.id) === article.project_id;
    return article.target_type === "area" && key(article.area_name) && key(project.location).includes(key(article.area_name));
  });
  const projectById = new Map(projects.map((project) => [String(project.id), project]));
  const units = (Array.isArray(sources.units) ? sources.units : []).filter((row) => row && projectById.has(String(row.project_id))).map(unitRow);
  const unitById = new Map(units.map((unit) => [unit.id, unit]));
  const referencedProjects = new Set();
  const referencedUnits = new Set();
  const links = new Set();
  const seen = new Set();
  if (!refs.length || refs.length > 30) add("source_reference_invalid", "source_refs", "blocker", "Add a valid current project source for this article's target.");
  for (const ref of refs.slice(0, 30)) {
    const type = ref?.type;
    // External web sources are citations for qualitative facts only. They never
    // ground the article's target, authorize a link, or make a number acceptable.
    if (type === "web") {
      const identity = `web:${typeof ref?.url === "string" ? ref.url : ""}`;
      let valid = false;
      try { const url = new URL(String(ref?.url || "")); valid = url.protocol === "https:" && !url.username && !url.password && String(ref.url).length <= 500; } catch { valid = false; }
      if (!valid || !clean(ref?.label) || seen.has(identity)) add("source_reference_invalid", "source_refs", "blocker", "A web source must be a unique https link with a title.");
      else seen.add(identity);
      continue;
    }
    const id = typeof ref?.id === "string" ? ref.id : "";
    const row = type === "project" ? projectById.get(id) : type === "unit" ? unitById.get(id) : null;
    const url = row ? (type === "project" ? `/projects/${row.slug}` : `/units/${encodeURIComponent(row.id)}`) : "";
    const identity = `${type}:${id}`;
    if (!row || !id || !url || ref.url !== url || !clean(type === "project" ? row.slug : row.unit_type) || seen.has(identity)) {
      add("source_reference_invalid", "source_refs", "blocker", "A source is missing, duplicated, out of scope, or no longer matches a current project or unit. Refresh the sources before publishing.");
      continue;
    }
    // Only identity and current rows establish evidence. Snapshot values, source
    // timestamps, labels, and client-supplied review flags grant no authority.
    seen.add(identity);
    links.add(url);
    (type === "project" ? referencedProjects : referencedUnits).add(id);
  }
  const groundedProjects = projects.filter((project) => referencedProjects.has(String(project.id)));
  if (!groundedProjects.length) add("source_grounding_missing", "source_refs", "blocker", "The article needs a current project source within its selected project or area.");
  for (const id of referencedUnits) {
    if (!referencedProjects.has(unitById.get(id).project_id)) add("source_reference_invalid", "source_refs", "blocker", "Each unit source must belong to a referenced project in the article's target.");
  }
  const combined = FIELDS.filter((field) => field !== "slug").map((field) => fieldText(article, field)).join("\n");
  if (groundedProjects.length && !groundedProjects.some((project) => (clean(project.name) && key(combined).includes(key(project.name))) || combined.includes(`](/projects/${project.slug})`))) {
    add("source_grounding_missing", "body_markdown", "blocker", "Explain which sourced project the article describes, using its current name or project link.");
  }
  const guide = isProjectGuide(article);
  // One page per project (BUILD-RULES §6, Dec 2026): «سراي» had 9 pages and 4 impressions in 90 days.
  if (article.target_type === "project") {
    const target = projects.find((project) => String(project.id) === article.project_id);
    if (target && clean(target.merged_into)) add("project_merged_phase", "project_id", "blocker", "This project is a phase merged into a main project and has no page of its own. Write the main project's guide; the phase becomes a section inside it.");
    const others = (Array.isArray(sources.otherArticles) ? sources.otherArticles : []).map((row) => clean(row?.slug)).filter((slug) => slug && slug !== clean(article.slug));
    if (others.length && !guide) add("one_page_per_project", "body_markdown", "blocker", `This project already has a published article (${others.slice(0, 3).join(", ")}). One page per project: update that page or write the project guide (with the guide headings) instead of another page for the same searches.`);
  }
  const canonical = new Set(units.filter((unit) => referencedUnits.has(unit.id) && referencedProjects.has(unit.project_id)).flatMap((unit) => canonicalLines(unit, article.language)));
  for (const field of FIELDS) {
    const value = fieldText(article, field);
    if (/\{\{[^{}]*\}\}|\$\{[^{}]*\}|\b(?:min|max)_(?:area|price)\b|\b(?:TODO|TBD|INSERT[_ ](?:PRICE|AREA|VALUE))\b|\[(?:insert|add|ضع|أدخل)\b[^\]]*\]/i.test(value)) {
      add("unresolved_placeholder", field, "blocker", "Replace or remove the unresolved placeholder before publication.");
    }
    const prose = [];
    for (const rawLine of value.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (field === "body_markdown" && canonical.has(line)) {
        add("source_fact_review", field, "review", "The cited unit facts match current source rows. Confirm the source dates and commercial terms before publication.");
        continue;
      }
      if (field === "body_markdown" && /(?:source updated|تاريخ المصدر|source status|الحالة في بيانات المصدر)|^-\s*(?:Price|Down payment|Installments|Delivery|Availability|السعر|الدفعة المقدمة|التقسيط|التسليم|التوافر):/i.test(line)) {
        add("invalid_typed_fact", field, "blocker", "A sourced fact no longer matches its exact unit, fact type, value, or source date. Refresh or remove that statement.");
      }
      // Resolve complete reference tokens before replacing entity names: otherwise
      // a project name/slug inside a valid URL can itself be rewritten.
      const checkReference = (url) => {
        if (links.has(url)) return true;
        if (/^\/(?:projects|units)\//.test(url)) add("source_reference_invalid", field, "blocker", "An internal project or unit link has no matching scoped source reference.");
        return false;
      };
      let numericText = line.replace(/\[([^\]]*)\]\(([^)]+)\)/g, (_, label, url) => {
        return checkReference(url) ? label : `${label} ${url}`;
      });
      // Only exact current, scoped source paths are identifiers. Never exempt a
      // UUID/number generally, a partial path, or a URL carrying extra data.
      numericText = numericText.replace(/(?<![\p{L}\p{N}/.:])(و?)(\/(?:projects|units)\/[^\s<>"'\[\]()`]+)/gu, (_, conjunction, token) => {
        const path = token.replace(/[.,،؛:!?؟]+$/, "");
        return checkReference(path) ? `${conjunction}source reference` : `${conjunction}${token}`;
      });
      numericText = stripKnownNames(numericText, groundedProjects).replace(/^\s*\d+[.)]\s+/, "");
      // Guides may state sourced feddan, road numbers, distances, minutes and the year (see GUIDE_NUMBERS).
      if (guide) numericText = stripGuideNumbers(numericText);
      // Unicode numbers include fullwidth, Arabic/Persian, and other numeral
      // scripts. An alternate glyph must not bypass numeric fact validation.
      const numeric = /\p{N}/u.exec(numericText);
      if (numeric) {
        const excerpt = numericText.slice(Math.max(0, numeric.index - 45), numeric.index + 95);
        add("unsupported_numeric_claim", field, "blocker", `Numeric text requires source verification: “${excerpt}”. Remove it or use an exact sourced statement before publication.`);
      }
      prose.push(line);
    }
    if (/(?:price|payment|installment|delivery|handover|availability|available|best|lowest|guarantee|return|amenit|facilit|سعر|أسعار|سداد|مقدم(?!ة)|تقسيط|تسليم|استلام|توافر|متاح|متوفر|أفضل|أرخص|عائد|خدمات|مرافق)/i.test(prose.join("\n"))) {
      add("qualitative_claim_review", field, "review", "Check qualitative, availability, and commercial wording against the sources. Edit unsupported wording and explicitly acknowledge your review.");
    }
  }
  if (guide) guideIssues(article, add, projects.flatMap((project) => [project.name, project.project_name, project.developer]));
  add("editorial_review_required", "body_markdown", "review", "Review the complete saved article, including title, metadata, prose, and sources, before confirming publication.");
  return issues;
}
