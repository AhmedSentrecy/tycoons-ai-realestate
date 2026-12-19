import { containsContact } from "@/lib/voiceSearch";
// Smart search on the client: asks /api/search-understand (OpenAI) for a clean query and the
// buyer's question, and builds a short answer from the project's reviewed expert card.
// Every number shown comes from the card or the inventory, never from the AI.
import { projectExpertEvidence, projectExpertForVoice, projectExpertFull, type ProjectExpertVoice } from "@/lib/projectExperts";
import { normalizeText } from "@/lib/propertySearch";

export type SearchQuestion = "rent" | "yield" | "price" | "payment" | "delivery" | "none";

export type SearchUnderstanding = {
  search_query: string;
  question: SearchQuestion;
  bedrooms: number | null;
  furnished: boolean | null;
};

const memo = new Map<string, Promise<SearchUnderstanding | null>>();

export function understandQuery(query: string, fetchImpl: typeof fetch = fetch): Promise<SearchUnderstanding | null> {
  const key = query.trim().toLowerCase();
  if (key.length < 2 || containsContact(query)) return Promise.resolve(null);
  const existing = memo.get(key);
  if (existing) return existing;
  const request = fetchImpl("/api/search-understand", {
    method: "POST", cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: query.trim() }),
    signal: AbortSignal.timeout(7000),
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => (data?.ok && typeof data.search_query === "string" ? (data as SearchUnderstanding) : null))
    .catch(() => null)
    .finally(() => { if (memo.get(key) === request) memo.delete(key); });
  memo.set(key, request);
  return request;
}

const QUESTION_WORDS: Array<[SearchQuestion, RegExp]> = [
  ["yield", /(عائد|العائد|\byield|\broi\b)/i],
  ["rent", /(ايجار|إيجار|الايجار|الإيجار|للايجار|بالايجار|\brent|\brental)/i],
  ["payment", /(السداد|التقسيط|المقدم|القسط|الأقساط|الاقساط|أول دفعة|payment plan|down payment|instal{1,2}ments?)/i],
  ["delivery", /(الاستلام|التسليم|امتى الاستلام|handover|delivery date)/i],
];

/** Works without the AI: finds the question topic from plain keywords. */
export function detectQuestion(query: string): SearchQuestion {
  for (const [question, pattern] of QUESTION_WORDS) if (pattern.test(query)) return question;
  return "none";
}

export function detectBedrooms(query: string): number | null {
  if (/غرفتين|[أا]وضتين/.test(query)) return 2;
  if (/غرفة واحدة|[أا]وضة واحدة/.test(query)) return 1;
  const match = query.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit))).match(/\b(\d)\s*-?\s*(غرف|اوض|أوض|bed|br)/i);
  const value = match ? Number(match[1]) : NaN;
  return value > 0 && value < 10 ? value : null;
}

type RentSegment = { bedrooms: number; furnished: boolean; unit_type?: "villa"; low_egp: number; average_egp: number; high_egp: number };

function verifiedRents(card: ProjectExpertVoice): RentSegment[] {
  const rent = card.rent as { segments?: RentSegment[] } | undefined;
  if (!Array.isArray(rent?.segments)) return [];
  return rent.segments.filter((s) => s && Number.isInteger(s.bedrooms) && s.bedrooms >= 0 && typeof s.furnished === "boolean" &&
    [s.low_egp, s.average_egp, s.high_egp].every((price) => Number.isFinite(price) && price > 0) &&
    s.low_egp <= s.average_egp && s.average_egp <= s.high_egp);
}

const egp = (value: number) => value.toLocaleString("en-US");

function rentLine(segment: RentSegment): string {
  return `${segment.unit_type === "villa" ? "فيلا أو تاون" : "شقة"} ${segment.bedrooms} غرف ${segment.furnished ? "مفروشة" : "مش مفروشة"}: المتوسط حوالي ${egp(segment.average_egp)} جنيه في الشهر، من ${egp(segment.low_egp)} لـ ${egp(segment.high_egp)}`;
}

export type ExpertAnswer = { project: string; title: string; lines: string[]; note: string };

type ExpertCard = NonNullable<ReturnType<typeof projectExpertFull>>;

// Area words are removed from the project names, so "اي سيتي" alone still counts as naming the project,
// while a general search such as "شقة في التجمع" does not.
// Developer names: they are stripped from a project's names but never rule a project out.
const DEVELOPER_WORDS = ["mv", "ماونتن فيو", "mountain view", "مدينه مصر", "madinet masr"];
const AREA_WORDS = [
  "التجمع الخامس", "التجمع", "نيو كايرو", "القاهره الجديده", "new cairo", "اكتوبر", "october",
  "مستقبل سيتي", "المستقبل سيتي", "mostakbal city", "الشروق", "shorouk", "هليوبوليس الجديده", "new heliopolis",
  "الشيخ زايد", "زايد", "نيو زايد", "sheikh zayed", "new zayed", "الساحل الشمالي", "الساحل", "north coast",
  "العين السخنه", "السخنه", "sokhna", "راس الحكمه", "ras el hekma", "العاصمه الاداريه", "العاصمه", "new capital",
  "اسكندريه", "alexandria", "الجونه", "el gouna",
  ...DEVELOPER_WORDS,
];

/**
 * The project's names without area and developer words. A name that is only a brand once its area word is
 * gone («لافيستا رأس الحكمة» → «لافيستا») counts only when the buyer also names that area, so «لافيستا 7»
 * does not open Ras El Hikma. Other names keep working without the area («آي سيتي» → iCity).
 */
const BRANDS = new Set(
  ["لافيستا", "la vista", "بالم هيلز", "palm hills", "palmhills", "هاسيندا", "hacienda", "سوديك", "sodic", "هايد بارك", "hyde park", "hydepark",
    "تطوير مصر", "tatweer", "الباتيو", "el patio", "باتيو", "patio", "حسن علام", "مراكز", "marakez", "اورا", "ora", "اوراسكوم", "orascom", "الاهلي صبور"].map(normalizeText),
);
function projectTerms(card: ExpertCard): { term: string; needs: string[] }[] {
  const names = [card.project.name_ar, card.project.name_en, ...(card.project.aliases ?? [])];
  const terms = names.map((name) => {
    let value = ` ${normalizeText(name)} `;
    const needs: string[] = [];
    for (const word of AREA_WORDS) {
      const area = ` ${normalizeText(word)} `;
      if (!value.includes(area)) continue;
      value = value.replace(area, " ");
      if (!DEVELOPER_WORDS.includes(word)) needs.push(normalizeText(word));
    }
    const term = value.replace(/\s+/g, " ").trim();
    return { term, needs: BRANDS.has(term) ? needs : [] };
  });
  // Short names count when they carry a digit (D2N).
  const seen = new Set<string>();
  return terms.filter(({ term, needs }) => {
    const key = `${term}|${needs.join(",")}`;
    if (seen.has(key) || !(term.length >= 4 || (term.length >= 3 && /\d/.test(term)))) return false;
    seen.add(key);
    return true;
  });
}

/** True when the buyer's text names this project (not just its area or developer). */
export function namesProject(projectSlug: string | null | undefined, query: string): boolean {
  const card = projectExpertFull(projectSlug);
  if (!card) return false;
  const text = ` ${normalizeText(query)} `;
  // "آي سيتي التجمع" must not name iCity October: an area word that is not this project's area rules it out.
  const own = ` ${normalizeText([card.project.name_ar, card.project.name_en, card.project.location ?? "", ...(card.project.aliases ?? [])].join(" ")).replace(/[،,()]/g, " ").replace(/\s+/g, " ")} `;
  const otherArea = AREA_WORDS.filter((word) => !DEVELOPER_WORDS.includes(word))
    .map(normalizeText)
    .some((word) => text.includes(` ${word} `) && !own.includes(` ${word} `));
  if (otherArea) return false;
  return projectTerms(card).some(({ term, needs }) => text.includes(` ${term} `) && needs.every((area) => text.includes(` ${area} `)));
}

/** Keep the website's evidence while using the same filtered project facts as Sara. */
function projectOverview(card: ProjectExpertVoice, slug: string, delivery?: string): ExpertAnswer | null {
  const { project } = card;
  const lines: string[] = [];
  if (delivery) lines.push(`الاستلام: ${delivery}`);
  // The best-documented segment (most listings, from the website-only evidence) is the one shown.
  const counts = projectExpertEvidence(slug)?.rent?.segments ?? [];
  const listingsOf = (seg: RentSegment) => counts.find((e) => e.bedrooms === seg.bedrooms && e.furnished === seg.furnished &&
    (e.unit_type ?? "apt") === (seg.unit_type ?? "apt"))?.listings ?? 0;
  const main = verifiedRents(card).sort((a, b) => listingsOf(b) - listingsOf(a))[0];
  if (main) lines.push(`متوسط الإيجار المطلوب لـ${main.unit_type === "villa" ? "فيلا أو تاون" : "شقة"} ${main.bedrooms} غرف ${main.furnished ? "مفروشة" : "مش مفروشة"}: حوالي ${egp(main.average_egp)} جنيه في الشهر`);
  if (card.advantage) lines.push(card.advantage);
  if (!lines.length) return null;
  return { project, title: `معلومات عن ${project}`, lines, note: main ? "الإيجار متوسط الأسعار المطلوبة في السوق. اتأكد من التفاصيل مع المستشار قبل الحجز." : "اتأكد من تفاصيل الوحدة قبل الحجز." };
}

/** Short answer for the search page from the project's expert card, or null when there is nothing reviewed to say. */
export function expertAnswer(
  projectSlug: string | null | undefined,
  question: SearchQuestion,
  bedrooms: number | null = null,
  furnished: boolean | null = null,
  query = "",
): ExpertAnswer | null {
  const slug = projectSlug?.trim();
  if (!slug) return null;
  const card = projectExpertForVoice(slug, { bedrooms, furnished, query });
  if (!card) return null;
  const { project } = card;
  const delivery = (card.payment_plans as { delivery?: string } | undefined)?.delivery;
  if (question === "none" || question === "price") return projectOverview(card, slug, delivery);

  if (question === "rent") {
    const picked = verifiedRents(card).filter(
      (segment) => (bedrooms == null || segment.bedrooms === bedrooms) && (furnished == null || segment.furnished === furnished),
    );
    if (!picked.length) return null;
    const basis = projectExpertEvidence(slug)?.rent?.basis;
    return {
      project,
      title: `الإيجار في ${project}`,
      lines: picked.map(rentLine),
      // The search page is the website, so it keeps the collection note (evidence).
      note: basis ? `${basis}.` : "متوسط أسعار الإيجار المطلوبة في السوق.",
    };
  }

  if (question === "yield") {
    const spoken = card.yield_spoken;
    return {
      project, title: `العائد في ${project}`,
      lines: [spoken || "مفيش مثال موثّق للعائد على المدفوع لحد الاستلام بالمواصفات دي."],
      note: spoken ? "النسبة تخص وحدة المثال فقط، والعائد الفعلي ممكن يختلف." : "محتاجين نراجع جدول السداد والإيجار لنفس الوحدة.",
    };
  }

  if (question === "payment") {
    // This search box has no selected unit or confirmed_payment. A card can cover several phases.
    return {
      project,
      title: `السداد في ${project}`,
      lines: ["حدّد الوحدة والمرحلة عشان نراجع جدول الأقساط الخاص بيها."],
      note: "المقدم ومدة التقسيط ممكن يختلفوا من وحدة للتانية.",
    };
  }

  if (question === "delivery" && delivery) {
    return { project, title: `الاستلام في ${project}`, lines: [delivery], note: "اتأكد من ميعاد الاستلام لكل وحدة مع المستشار." };
  }
  return null;
}
