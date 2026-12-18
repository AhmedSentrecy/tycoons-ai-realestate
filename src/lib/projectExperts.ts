// "Expert per project" cards: reviewed facts per project (payment plans, units, rent, yield, resale, developer).
// Source: Supabase table project_experts (the single source). scripts/sync-project-experts.cjs pulls the
// active cards into content/project-experts/cards.json before every test run and build — edit the cards
// in Supabase, not in that file. The internal source list never leaves Supabase.
// Used by the site search, the voice assistant and the MCP (netlify/functions/mcp.js).
//
// Two kinds of text live in a card:
// - sales text (numbers, plans, facts): what Sara, WhatsApp, the MCP and the voice assistant say;
// - `evidence` (how a number was collected: basis, listings, confidence, source notes): website only.
// Everything that leaves for an assistant goes through salesCard(), which drops `evidence` and `sources`.
import cardsFile from "../../content/project-experts/cards.json";

type Card = {
  card_version: string;
  project: { slug: string; name_en: string; name_ar: string; location?: string; aliases?: string[]; not_to_confuse_with?: string[]; phase_slugs?: string[] };
  summary: {
    key_facts: string[];
    advantage: string;
    disadvantage: { text: string; say_only_if_client_asks: boolean };
  };
  assistant_rules: string[];
  rent?: { basis?: string; segments?: Array<Record<string, unknown>> };
  evidence?: CardEvidence;
  [key: string]: unknown;
};

export type CardEvidence = {
  rent?: { basis?: string; missing?: string; segments?: Array<{ bedrooms?: number; furnished?: boolean; listings?: number; confidence?: string }> };
  resale?: { basis?: string; listings?: number; confidence?: string };
  key_facts_sources?: string[];
  [key: string]: unknown;
};

const CARDS: Card[] = (cardsFile as unknown as { cards: Card[] }).cards;
// One card per main project (Sarai, Taj City…): its phases' pages (project.phase_slugs) use the same card.
const BY_SLUG = new Map(CARDS.flatMap((card) => [card.project.slug, ...(card.project.phase_slugs ?? [])].map((slug) => [slug, card] as const)));

export const PROJECT_EXPERT_NOTICE =
  "Reviewed Tycoons expert card for this project. Quote rent as low, average and high only, without explaining how the figures were collected. " +
  "Yield is the year's rent divided by the unit's full price. Rent against the amount paid until handover is not a yield and is said only if the client asks. Never volunteer the disadvantage or ask_only_if_client_asks items unless the client asks about that topic.";

export type ProjectExpertSummary = {
  project: string;
  card_version: string;
  key_facts: string[];
  advantage: string;
  disadvantage: { text: string; say_only_if_client_asks: boolean };
  rules: string[];
  full_card: string;
  notice: string;
};

/** The card as assistants may say it: no `evidence` (collection notes) and no internal `sources`. */
function salesCard(card: Card): Card {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sources, evidence, ...rest } = card as Card & { sources?: unknown };
  return rest as Card;
}

/** Website only: how the card's numbers were collected (for «أسئلة بالأرقام» and the search boxes). */
export function projectExpertEvidence(slug: string | null | undefined): CardEvidence | null {
  return BY_SLUG.get(String(slug || "").trim())?.evidence ?? null;
}

/** The whole reviewed card for the project page's «أسئلة بالأرقام» (website): with `evidence`, without internal sources. */
export function projectExpertCard(slug: string | null | undefined): Card | null {
  const card = BY_SLUG.get(String(slug || "").trim());
  if (!card) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { sources, ...publicCard } = card;
  return publicCard as Card;
}

export function hasProjectExpert(slug: string | null | undefined): boolean {
  return BY_SLUG.has(String(slug || "").trim());
}

/** Short card for search results: key facts, advantage, disadvantage (ask-only). */
export function projectExpertSummary(slug: string | null | undefined): ProjectExpertSummary | null {
  const card = BY_SLUG.get(String(slug || "").trim());
  if (!card) return null;
  return {
    project: card.project.name_ar,
    card_version: card.card_version,
    key_facts: card.summary.key_facts,
    advantage: card.summary.advantage,
    disadvantage: card.summary.disadvantage,
    rules: card.assistant_rules,
    full_card: "Call get_property_details with a unit_id from this project for the full expert card.",
    notice: PROJECT_EXPERT_NOTICE,
  };
}

/** Full card for get_property_details. The internal source list (listing websites) stays in Supabase only. */
export function projectExpertFull(slug: string | null | undefined): (Card & { notice: string }) | null {
  const card = BY_SLUG.get(String(slug || "").trim());
  if (!card) return null;
  return { ...salesCard(card), notice: PROJECT_EXPERT_NOTICE };
}

export type ProjectExpertVoice = {
  project: string;
  card_version: string;
  key_facts: string[];
  advantage: string;
  disadvantage: { text: string; say_only_if_client_asks: boolean };
  payment_plans?: unknown;
  rent?: unknown;
  yield_spoken?: string;
  ask_only_if_client_asks?: unknown;
  rules: string[];
};

type Range<T> = { low: T; average: T; high: T };
type PaidExample = {
  unit?: string;
  price_egp?: number;
  annual_rent_egp?: Range<number>;
  paid_until_handover_egp?: number;
  gross_yield_on_paid?: Range<string>;
  rent_vs_paid_until_handover?: { paid_until_handover_egp?: number; share?: Range<string> };
};

type ExampleRequest = {
  query?: string;
  bedrooms?: unknown;
  furnished?: unknown;
  area_sqm?: unknown;
  unit_type?: unknown;
  starting_price_egp?: unknown;
};

// Snapshot unit labels often end with a historical asking price. It is not a live quote.
const samplePrice = /\s+بـ?\s*([0-9,]+)\s*$/;
const otherFinance = /[%٪]|عائد|yield|\bROI\b|تقسيط|قسط|أقساط|مقدم|سداد|عرض |العروض|دفعات|خصم|سعر|سعار|مليون|جنيه|ألف|\b(?:EGP|prices?|million)\b|\d[,٬]\d{3}|\d{5}/i;

function normalizedWords(text: string): string {
  return text.toLowerCase().replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))
    .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/²/g, "2")
    .replace(/[^\p{L}\d]+/gu, " ").trim();
}

// A sample is not the requested unit. Keep only project questions and qualifiers
// supported by the sample. Unknown phases, furnishings and other specifics fail closed.
function matchesExample(card: Card, example: PaidExample, request: ExampleRequest): boolean {
  if (!example.unit || request.furnished != null) return false;
  const unit = normalizedWords(example.unit.replace(samplePrice, ""));
  const rooms = unit.match(/(\d+)\s*غرف/)?.[1];
  const area = unit.match(/(\d+)\s*م2/)?.[1];
  const price = example.price_egp ?? Number(example.unit.match(samplePrice)?.[1].replaceAll(",", ""));
  if (request.starting_price_egp != null && request.starting_price_egp !== price) return false;
  if (request.area_sqm != null && (!area || request.area_sqm !== Number(area))) return false;
  if (request.bedrooms != null) {
    const count = normalizedWords(String(request.bedrooms)).match(/^(\d+)(?:\s*(?:bedrooms?|beds?|br|غرفه?|اوض))?$/)?.[1];
    if (!count || count !== rooms) return false;
  }
  // Some shared cards list other phases as project aliases (e.g. Kinda and Origami).
  const aliases = card.project.phase_slugs?.length ? [] : card.project.aliases ?? [];
  const projectNames = [card.project.name_ar, card.project.name_en, ...aliases]
    .filter(Boolean).map(normalizedWords).sort((a, b) => b.length - a.length);
  let query = ` ${normalizedWords(request.query ?? "")} `;
  for (const name of projectNames) query = query.replace(` ${name} `, " ");
  const apartment = /شقه|\bapartment\b/.test(unit);
  const chalet = /شاليه|\bchalet\b/.test(unit);
  if (request.unit_type != null) {
    const type = normalizedWords(String(request.unit_type));
    const equivalent = (apartment && /^(?:شقه|apartment|flat)$/.test(type)) || (chalet && /^(?:شاليه|chalet)$/.test(type));
    if (!type || (!equivalent && !` ${unit} `.includes(` ${type} `))) return false;
  }
  if (apartment) query = query.replace(/ (?:شقه|شقق|apartments?|flat)(?= )/g, " ");
  if (chalet) query = query.replace(/ (?:شاليه|chalets?)(?= )/g, " ");
  if (rooms) query = query.replace(/ (\d+)\s*(?:غرفه?|اوض|bedrooms?|beds?|br)(?= )/g, (word, n) => n === rooms ? " " : word);
  if (area) query = query.replace(/ (\d+)\s*(?:متر|م2?|sqm|m2?)(?= )/g, (word, n) => n === area ? " " : word);
  return query.trim().split(/\s+/).every((word) => /^(?:|العائد|عائد|الايجاري|السنوي|الاستثمار|علي|في|من|كام|نسبه|كم|ايه|ايجار|roi|yield|rental|annual|return|on|investment|in|for|a|the|what|is)$/.test(word));
}

// Snapshot cards and synced cards store the paid basis in different places.
// Validate the supplied figures against their denominator. Never speak a calculated substitute.
export function voicePaidExample(example?: PaidExample): string | undefined {
  if (!example || typeof example.unit !== "string" || !example.unit.trim()) return;
  const label = example.unit.replace(samplePrice, "").replace(/[،, ]+$/, "");
  if (!label || otherFinance.test(label)) return;
  const nested = example.rent_vs_paid_until_handover;
  const paid = nested ? nested.paid_until_handover_egp : example.paid_until_handover_egp;
  const range = nested ? nested.share : example.gross_yield_on_paid;
  if (typeof paid !== "number" || !Number.isFinite(paid) || paid <= 0 || !range) return;
  let previous = 0;
  for (const key of ["low", "average", "high"] as const) {
    const text = range[key];
    const rent = example.annual_rent_egp?.[key];
    if (typeof text !== "string" || !/^\d+(?:\.\d+)?%$/.test(text) || typeof rent !== "number" || !Number.isFinite(rent) || rent <= 0) return;
    const value = parseFloat(text);
    const digits = text.slice(0, -1).split(".")[1]?.length ?? 0;
    if (value < previous || Math.abs(100 * rent / paid - value) > 0.5 * 10 ** -digits + 1e-8) return;
    previous = value;
  }
  return `مثال من المشروع على ${label}. المدفوع لحد الاستلام ${paid} جنيه. العائد الإيجاري السنوي التقريبي على المدفوع من ${range.low} لـ ${range.high} والمتوسط ${range.average}.`;
}

/** Only the voice projection changes. Keep public evidence and other channels' cards intact. */
export function projectExpertForVoice(slug: string | null | undefined, request: ExampleRequest = {}): ProjectExpertVoice | null {
  const found = BY_SLUG.get(String(slug || "").trim());
  if (!found) return null;
  const card = salesCard(found);
  const plans = card.payment_plans as { delivery?: string } | undefined;
  const { advantage, disadvantage } = card.summary;
  const example = card.yield_example as PaidExample | undefined;
  const spoken = voicePaidExample(example);
  return {
    project: card.project.name_en || card.project.name_ar,
    card_version: card.card_version,
    key_facts: card.summary.key_facts.filter((line) => !otherFinance.test(line)),
    advantage: otherFinance.test(advantage) ? "" : advantage,
    disadvantage: otherFinance.test(disadvantage.text) ? { ...disadvantage, text: "" } : disadvantage,
    payment_plans: plans?.delivery && !otherFinance.test(plans.delivery) ? { delivery: plans.delivery } : undefined,
    rent: card.rent,
    yield_spoken: spoken && example && card.project.slug === slug?.trim() && matchesExample(card, example, request) ? spoken : undefined,
    ask_only_if_client_asks: Array.isArray(card.ask_only_if_client_asks)
      ? card.ask_only_if_client_asks.filter((entry) => !otherFinance.test(JSON.stringify(entry))) : undefined,
    rules: card.assistant_rules.filter((line) => !otherFinance.test(line)),
  };
}
