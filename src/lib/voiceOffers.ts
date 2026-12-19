// Confirmed offers and fixed payment plans for the voice assistant.
// Source: content/project-showcase.json (the same file the project pages use).
// Loaded lazily from the voice session only, so it never enters the main bundle.
import showcase from "../../content/project-showcase.json";
import { projectExpertForVoice, type ProjectExpertVoice } from "./projectExperts";

type Plan = { tag?: string; title?: string; big?: string; big_label?: string; items?: string[] };
type Offer = {
  hide_after?: string;
  valid_until?: string;
  intro?: string;
  title?: string;
  years?: number;
  down_payment_parts?: Array<[string, number]>;
  plans?: Plan[];
  note?: string;
};
type Config = { name_en?: string; name_ar?: string; offer?: Offer; plan?: { down_payment?: string; years?: number } };

const PROJECTS = ((showcase as unknown as { projects?: Record<string, Config> }).projects || {}) as Record<string, Config>;

const ARABIC_NUMBER_WORDS: Record<number, string> = {
  1: "واحد", 2: "اتنين", 3: "تلاتة", 4: "أربعة", 5: "خمسة", 6: "ستة", 7: "سبعة", 8: "تمانية",
  9: "تسعة", 10: "عشرة", 12: "اتناشر", 14: "أربعتاشر", 15: "خمستاشر", 20: "عشرين", 45: "خمسة وأربعين",
};

/** "2%" → "اتنين في المية" so the voice never reads "+2%" as a correction. */
function spokenPercent(value: number): string {
  return `${ARABIC_NUMBER_WORDS[value] || String(value)} في المية`;
}

function spokenText(text: string): string {
  return text.replace(/(\d+(?:\.\d+)?)\s*%/g, (_, n) => spokenPercent(Number(n)));
}

function offerIsLive(offer: Offer | undefined, now: number): offer is Offer {
  if (!offer || !Array.isArray(offer.plans) || !offer.plans.length) return false;
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Africa/Cairo" }).format(now);
  // A display cutoff can suppress an offer but cannot establish its developer deadline.
  return [offer.hide_after, offer.valid_until].every((date) => {
    if (date == null) return true;
    const day = Date.parse(date);
    return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === date && date >= today;
  });
}

function planLine(plan: Plan): string {
  const head = [plan.title, plan.big && plan.big_label ? `${plan.big_label} ${plan.big}` : ""].filter(Boolean).join(": ");
  // Project advertising can list a monthly amount without the associated annual instalments.
  const terms = (plan.items || []).filter((item) => !/شهري|monthly/i.test(item));
  return [head, ...terms].filter(Boolean).join("، ");
}

export type VoiceOffer = {
  kind: "confirmed_offer" | "fixed_plan";
  project: string;
  title: string;
  plans: string[];
  valid_until?: string;
  down_payment_breakdown?: string;
  spoken: string;
  note: string;
};

export function voiceOfferFor(slug: string | null | undefined, now = Date.now()): VoiceOffer | null {
  const config = PROJECTS[String(slug || "").trim()];
  if (!config) return null;
  const project = config.name_en || config.name_ar || String(slug);
  const offer = config.offer;
  if (offerIsLive(offer, now)) {
    const plans = (offer.plans || []).map(planLine);
    const parts = offer.down_payment_parts || [];
    const breakdown = parts.length > 1
      ? parts.map(([label, value]) => `${value}% ${label}`).join("، ")
      : undefined;
    return {
      kind: "confirmed_offer",
      project,
      title: `عرض ${project}`,
      plans,
      ...(offer.valid_until ? { valid_until: offer.valid_until } : {}),
      down_payment_breakdown: breakdown,
      spoken: spokenText(plans[0]),
      note: [offer.intro, "عرض عام للمشروع. اذكري نظام واحد بشروطه، وتأكدي من سداد الوحدة نفسها قبل ذكر أي قسط."].filter(Boolean).join(" "),
    };
  }
  if (config.plan?.down_payment && config.plan?.years) {
    const line = `مقدم ${config.plan.down_payment} وتقسيط على ${config.plan.years} سنين`;
    return {
      kind: "fixed_plan",
      project,
      title: `نظام السداد في ${project}`,
      plans: [line],
      spoken: spokenText(line),
      note: "نظام عام للمشروع. سداد كل وحدة من بياناتها فقط.",
    };
  }
  return null;
}

/**
 * Marks options with current_offer and lists each project's offer once in project_offers.
 * Also adds each project's expert card once in project_experts (content/project-experts).
 */
// The server repeats only approved public offer fields. The browser must not
// reconstruct a different local offer when the server suppressed or changed it.
export function sameProjectOffer(offer: VoiceOffer, proof: unknown): boolean {
  if (!proof || typeof proof !== "object" || Array.isArray(proof)) return false;
  const value = proof as Record<string, unknown>;
  return value.kind === offer.kind && value.title === offer.title &&
    value.valid_until === offer.valid_until && value.down_payment_breakdown === offer.down_payment_breakdown &&
    Array.isArray(value.plans) && value.plans.length === offer.plans.length &&
    value.plans.every((line, index) => line === offer.plans[index]);
}

export function withVoiceOffers<T extends Record<string, unknown>>(
  payload: T, now = Date.now(), allowOffer?: (slug: string, offer: VoiceOffer) => boolean,
): T {
  const options = Array.isArray(payload.options) ? (payload.options as Array<Record<string, unknown>>) : [];
  const seen = new Map<string, VoiceOffer>();
  const experts = new Map<string, ProjectExpertVoice>();
  const enriched = options.map((option) => {
    const slug = typeof option.project_slug === "string" ? option.project_slug : "";
    const candidate = voiceOfferFor(slug, now);
    const offer = candidate && (!allowOffer || allowOffer(slug, candidate)) ? candidate : null;
    // Phases of one project (Sarai, Taj City…) share one card: keep it once, keyed by the project.
    const expert = projectExpertForVoice(slug, {
      ...option,
      query: typeof payload.search_request === "string" ? payload.search_request : "",
    });
    // Keep the search ranking intact without offering its local affordability estimates as quotes.
    let next = { ...option };
    delete next.estimated_monthly_installment_egp;
    delete next.estimated_down_payment_egp;
    for (const key of ["reasons", "differences"]) {
      if (Array.isArray(next[key])) next[key] = next[key].filter((line) => !/القسط الشهري التقريبي|المقدم (?:النقدي مناسب|المطلوب أعلى)/.test(line));
    }
    if (offer) {
      seen.set(slug, offer);
      next = { ...next, current_offer: offer.kind, current_offer_project: offer.project };
    }
    if (expert) {
      // A deduplicated card must be safe for every result it accompanies.
      const prior = experts.get(expert.project);
      if (prior && !prior.yield_spoken) expert.yield_spoken = undefined;
      experts.set(expert.project, expert);
      next = { ...next, has_project_expert: true };
    }
    return next;
  });
  return {
    ...payload,
    options: enriched,
    ...(seen.size
      ? {
          project_offers: [...seen.values()],
          offer_instruction:
            "اعرضي نظام واحد من المشروع المطابق حسب السؤال. تاريخ نهاية العرض من valid_until بس. ما تجمعيش الدفعات أو تنقلي شروط مشروع لوحدة.",
        }
      : {}),
    ...(experts.size
      ? {
          project_experts: [...experts.values()],
          expert_instruction:
            "الإيجار متوسط ومعاه أقل وأعلى رقم: أسعار مطلوبة للمشروع المحدد في scope_project_slug، مش تعاقدات فعلية أو سعر مرحلة أو وحدة بعينها، ومن غير تاريخ أو عدد عينات. العائد على المدفوع لحد الاستلام من yield_spoken بس كمثال للوحدة المذكورة. لو مش موجود ما تقوليش نسبة. المعلومات المقيّدة في الكارت ما تتقالش إلا لو العميل سأل عن نفس الموضوع.",
        }
      : {}),
  };
}
