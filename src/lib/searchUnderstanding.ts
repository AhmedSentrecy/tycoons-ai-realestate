// Smart search on the client: asks /api/search-understand (OpenAI) for a clean query and the
// buyer's question, and builds a short answer from the project's reviewed expert card.
// Every number shown comes from the card or the inventory, never from the AI.
import { projectExpertEvidence, projectExpertFull } from "@/lib/projectExperts";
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
  if (key.length < 2) return Promise.resolve(null);
  const existing = memo.get(key);
  if (existing) return existing;
  const request = fetchImpl("/api/search-understand", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: query.trim() }),
    signal: AbortSignal.timeout(7000),
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => (data?.ok && typeof data.search_query === "string" ? (data as SearchUnderstanding) : null))
    .catch(() => null);
  memo.set(key, request);
  return request;
}

const QUESTION_WORDS: Array<[SearchQuestion, RegExp]> = [
  ["rent", /(ايجار|إيجار|الايجار|الإيجار|للايجار|بالايجار|\brent|\brental)/i],
  ["yield", /(عائد|العائد|\byield|\broi\b)/i],
  ["payment", /(نظام السداد|انظمة السداد|أنظمة السداد|التقسيط|المقدم|payment plan|installments?)/i],
  ["delivery", /(الاستلام|التسليم|امتى الاستلام|handover|delivery date)/i],
];

/** Works without the AI: finds the question topic from plain keywords. */
export function detectQuestion(query: string): SearchQuestion {
  for (const [question, pattern] of QUESTION_WORDS) if (pattern.test(query)) return question;
  return "none";
}

export function detectBedrooms(query: string): number | null {
  const match = query.match(/(\d)\s*(غرف|غرفة|اوض|أوض|bed|br)/i);
  const value = match ? Number(match[1]) : NaN;
  return value > 0 && value < 10 ? value : null;
}

type RentSegment = { bedrooms: number; furnished: boolean; low_egp: number; average_egp: number; high_egp: number };
type Phase = { phase: string; down_payment: string; years: number; cash_discount?: string };

const egp = (value: number) => value.toLocaleString("en-US");

function rentLine(segment: RentSegment): string {
  return `${segment.bedrooms} غرف ${segment.furnished ? "مفروشة" : "مش مفروشة"}: المتوسط حوالي ${egp(segment.average_egp)} جنيه في الشهر، من ${egp(segment.low_egp)} لـ ${egp(segment.high_egp)}`;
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

/** "على 8 سنين" / "على 14 سنة". */
const yearsAr = (years: number) => `${years} ${years > 10 ? "سنة" : "سنين"}`;

/** Box shown when the buyer only names the project: payment plans, delivery, typical rent and the advantage. Never the disadvantage. */
function projectOverview(card: ExpertCard): ExpertAnswer | null {
  const project = card.project.name_ar;
  const lines: string[] = [];
  const plans = card.payment_plans as { phases?: Phase[]; delivery?: string } | undefined;
  for (const phase of (plans?.phases ?? []).slice(0, 3)) {
    lines.push(`${phase.phase}: مقدم ${phase.down_payment} على ${yearsAr(phase.years)}`);
  }
  if (plans?.delivery) lines.push(`الاستلام: ${plans.delivery}`);
  const rent = card.rent as { segments?: RentSegment[] } | undefined;
  // The best-documented segment (most listings, from the website-only evidence) is the one shown.
  const counts = projectExpertEvidence(card.project.slug)?.rent?.segments ?? [];
  const listingsOf = (seg: RentSegment) => counts.find((e) => e.bedrooms === seg.bedrooms && e.furnished === seg.furnished)?.listings ?? 0;
  const main = [...(rent?.segments ?? [])].sort((a, b) => listingsOf(b) - listingsOf(a))[0];
  if (main) lines.push(`متوسط الإيجار المطلوب لشقة ${main.bedrooms} غرف ${main.furnished ? "مفروشة" : "مش مفروشة"}: حوالي ${egp(main.average_egp)} جنيه في الشهر`);
  if (card.summary.advantage) lines.push(card.summary.advantage);
  if (!lines.length) return null;
  return { project, title: `معلومات عن ${project}`, lines, note: "الإيجار متوسط الأسعار المطلوبة في السوق. اتأكد من التفاصيل مع المستشار قبل الحجز." };
}

/** Short answer for the search page from the project's expert card, or null when there is nothing reviewed to say. */
export function expertAnswer(
  projectSlug: string | null | undefined,
  question: SearchQuestion,
  bedrooms: number | null = null,
  furnished: boolean | null = null,
): ExpertAnswer | null {
  const card = projectExpertFull(projectSlug);
  if (!card) return null;
  const project = card.project.name_ar;
  if (question === "none" || question === "price") return projectOverview(card);

  if (question === "rent") {
    const rent = card.rent as { basis?: string; segments?: RentSegment[] } | undefined;
    const segments = rent?.segments ?? [];
    if (!segments.length) return null;
    const picked = segments.filter(
      (segment) => (bedrooms == null || segment.bedrooms === bedrooms) && (furnished == null || segment.furnished === furnished),
    );
    return {
      project,
      title: `الإيجار في ${project}`,
      lines: (picked.length ? picked : segments).map(rentLine),
      // The search page is the website, so it keeps the collection note (evidence).
      note: projectExpertEvidence(card.project.slug)?.rent?.basis ? `${projectExpertEvidence(card.project.slug)?.rent?.basis}.` : "متوسط أسعار الإيجار المطلوبة في السوق.",
    };
  }

  if (question === "yield") {
    const spoken = (card.yield_example as { spoken?: string } | undefined)?.spoken;
    if (!spoken) return null;
    return { project, title: `العائد في ${project}`, lines: [spoken], note: "العائد محسوب على المدفوع لحد الاستلام، وبالإيجارات المطلوبة في الإعلانات. مش وعد بعائد." };
  }

  const plans = card.payment_plans as { phases?: Phase[]; delivery?: string; source?: string } | undefined;
  if (question === "payment") {
    const phases = plans?.phases ?? [];
    if (!phases.length) return null;
    return {
      project,
      title: `أنظمة السداد في ${project}`,
      lines: phases.map((phase) => `${phase.phase}: مقدم ${phase.down_payment} على ${yearsAr(phase.years)}${phase.cash_discount ? `، وخصم الكاش ${phase.cash_discount}` : ""}`),
      note: plans?.source ? `المصدر: ${plans.source}. اتأكد من المستشار قبل الحجز.` : "اتأكد من المستشار قبل الحجز.",
    };
  }

  if (question === "delivery" && plans?.delivery) {
    return { project, title: `الاستلام في ${project}`, lines: [plans.delivery], note: "اتأكد من ميعاد الاستلام لكل وحدة مع المستشار." };
  }
  return null;
}
