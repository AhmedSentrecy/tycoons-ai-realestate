// One authoritative unit window. Project descriptions, dated marketing
// files, applied group posts and expert cards never establish a unit offer.
import { reviewedWindow } from "../lib/brain/channel.mjs";
import { salesCard } from "../../src/lib/projectExperts.ts";
import { listingTermsDigest } from "../../src/lib/listingTerms.ts";
import windowFetch from "./_payment-window-fetch.cjs";
import windowText from "./_payment-window.cjs";
import paymentPlan from "./_payment-plan-match.cjs";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const PUBLISHABLE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";
const pendingProject = new Map();

function clean(value, max = 600) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

async function rest(path, key) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    cache: "no-store", signal: AbortSignal.timeout(2000),
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`supabase ${response.status}`);
  return response.json();
}

// Only non-commercial project context may accompany the unit response.
export function paymentDetailsFor(unit) {
  if (process.env.TYCOONS_BRAIN_URL) return Promise.resolve(null);
  const id = unit?.project_id;
  if (!id) return Promise.resolve(null);
  if (pendingProject.has(id)) return pendingProject.get(id);
  const pending = rest(
    `projects?id=eq.${encodeURIComponent(id)}&select=delivery_text,finishing&limit=1`, PUBLISHABLE_KEY,
  ).then(rows => {
    if (!Array.isArray(rows) || rows.length !== 1) return null;
    const plan = nonPaymentFacts({ delivery: clean(rows[0].delivery_text, 200), finishing: clean(rows[0].finishing, 200) });
    return Object.values(plan).some(Boolean) ? { project_plan: plan } : null;
  }).catch(() => null).finally(() => pendingProject.delete(id));
  pendingProject.set(id, pending);
  return pending;
}

function confirmedPaymentFor(unit, paymentWindow) {
  const win = windowText.windowLines(paymentWindow);
  if (!win.base.length) return null;
  const base = win.base.find((item) => item.method === "installments") || win.base[0];
  const verified_plans = process.env.TYCOONS_BRAIN_URL ? undefined : paymentPlan.publicPlans(win.base, win.offers);
  return {
    base,
    verified_plans,
    said: {
      // A caller may keep one payment text for a whole project, and phases have different plans: the text says whose it is,
      // from the unit's own phase: the name a unit is shown with can be another phase's.
      only_for: [win.place || unit.project_name, unit.unit_type].map((value) => clean(value, 120)).filter(Boolean).join(" · "),
      spoken: windowText.windowSpoken(win),
      // "Are there offers?" after the plan was already said: only this.
      ...(win.offers.length ? { offer_spoken: windowText.offersSpoken(win) } : {}),
      base: win.base.map((plan) => plan.text),
      ...(base.evidence ? { evidence: win.base.map((plan) => plan.evidence) } : {}),
      // Money ready to say, with the price it was worked out from: another unit has another amount.
      ...(base.first_payment ? { first_payment_amount: base.first_payment } : {}),
      offers: win.offers.map((offer) => ({ text: offer.text, valid_until: offer.valid_until,
        ...(offer.evidence ? { evidence: offer.evidence } : {}) })),
      ...(paymentWindow.offerReview ? { offer_review: true } : {}),
      ...(win.offers.length || paymentWindow.offerReview ? {} : { no_offer: "No offer that changes this plan is running on this phase and unit type: an extra instalment year or other years belong to other phases." }),
      notice: "Confirmed by Tycoons, for the phase and unit type in only_for: other units of the project have their own plan. A question about the payment plan or the down payment is answered with spoken, whole and as written; a question about offers only, after the plan was said, with offer_spoken. The base plan and the offer are two separate things: give every payment on its own and never add the down payments together. first_payment_amount belongs only to the price written in it. Do not work out any amount or monthly instalment that is not written here.",
    },
  };
}

// Shared project cards often span several phases and contain historical
// payment examples. They cannot establish terms for a selected unit, even
// if the selected unit has no confirmed plan. Project the non-payment facts
// without modifying the source object or treating the remainder as verified.
const planField = /^(?:payment(?:_|$).*|plans?|offers?|current_offer|down_payment.*|instal{1,2}ments?.*|deposit.*|discount.*|years|months|tenor|finance.*|financing.*|yield_example|paid_until.*|rent_vs_paid.*|gross_yield_on_paid|price|prices?|starting_price.*|rules|assistant_rules|evidence|sources)$/i;
const planWords = /سعر|أسعار|جنيه|مليون|EGP|\bprice\b|مقدم|سداد|دفع[ةها]|قسط|قساط|تقسيط|خصم|كاش ?باك|عرض |عروض|الباق[يى] على|خطة|تمويل|\b(?:deposits?|payments?|instal{1,2}ments?|offers?|discounts?|down|dp|balance|tenor|finance|financing|cashback|cash back|repayment)\b/iu;
function nonPaymentFacts(value, key = "") {
  if (key === "payment_plans" && typeof value?.delivery === "string") {
    const delivery = nonPaymentFacts(value.delivery, "delivery");
    return delivery === undefined ? undefined : { delivery };
  }
  if (planField.test(key)) return undefined;
  // Keep the market qualifier attached to a reviewed range. Without it
  // asking figures could be mistaken for completed sales.
  if (key === "basis" && value === "أسعار مطلوبة") return value;
  if (typeof value === "string") {
    const words = value.normalize("NFKC").replace(/[\u064b-\u065f\u0640]/gu, "");
    if (planWords.test(words)) return undefined;
    const ratios = words.match(/[%٪]/gu) || [];
    if (ratios.length > 1 || (ratios.length && !/green|landscap|built.up|خضرا|مساحات|مباني|yield|عائد/i.test(words + " " + key))) return undefined;
    const periods = words.match(/\b(?:years?|yrs?|months?)\b|سنين|سنوات|سن[ةه]|شهور|شهر/giu) || [];
    if (periods.length > 1 || (periods.length && !/delivery|handover|استلام|تسليم/i.test(key + " " + words))) return undefined;
  }
  if (Array.isArray(value)) return value.map(item => nonPaymentFacts(item, key)).filter(item => item !== undefined);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).flatMap(([field, item]) => {
    const fact = nonPaymentFacts(item, field);
    return fact === undefined ? [] : [[field, fact]];
  }));
}

// Verify the selected unit before sending any commercial field to a caller.
export async function withConfirmedPayment(entry, unit, projectDetails = entry.payment_details, unitRead, onCheck) {
  // Start the fresh unit check without waiting for any project's metadata.
  const [current, project, expert] = await Promise.all([
    unitRead ?? (unit ? windowFetch.fetchMcpPayment(unit) : null), projectDetails, entry.project_expert,
  ]);
  onCheck?.(entry.unit_id, current);
  // Browser consumers must distinguish a checked listing from a cached
  // selection, even if a payment estimate is withheld for a valid reason.
  const listing_verified = unit?.availability_status === "available" && current?.listingVerified === true;
  const details = {};
  if (project?.project_plan) {
    const { delivery, finishing } = project.project_plan;
    details.project_plan = nonPaymentFacts({ delivery, finishing });
  }
  const { project_expert, description, ...listing } = entry;
  const safeEntry = {
    ...listing,
    ...(expert ? { project_expert: {
      ...nonPaymentFacts(expert),
      notice: "General project facts, not unit payment terms. For payment use only the unit response. Quote rent as low, average and high only; never volunteer the disadvantage or ask_only_if_client_asks unless asked.",
    } } : {}),
    ...(description != null && !process.env.TYCOONS_BRAIN_URL ? { description: nonPaymentFacts(description) } : {}),
  };
  if (!listing_verified) {
    const rough_monthly = current?.estimate?.status === "no_estimate" ? current.estimate :
      { status: "no_estimate", reason: "payment_unavailable", monthly_egp: null, spoken: null };
    const notice = "Listing unverified. Refresh the inventory. Do not quote a price, availability or payment.";
    // A failed check must not expose a competing plan from an offer, expert
    // card, free text or cached unit terms. Keep the unit visible in search.
    // The failed RPC could also be hiding a repricing or withdrawal. Preserve
    // the unit's identity, without asserting the cached price or availability.
    const { unit_id, project, developer, location, unit_type, bedrooms, area_sqm, match } = entry;
    return { unit_id, project, developer, location, unit_type, bedrooms, area_sqm, match, listing_verified: false,
      payment_details: { rough_monthly, notice } };
  }
  if (current.paymentReceipt) safeEntry[reviewedWindow] = current.paymentReceipt;
  safeEntry.data_provenance = current.provenance;
  const rough_monthly = current.estimate;
  const payment = confirmedPaymentFor(unit, current.win);
  const { down_payment: _down, installments: _years, ...confirmedListing } = safeEntry;
  if (!payment) {
    // A reviewed price alone never confirms the old text fields. Retain the
    // browser consistency proof and the actual SQL decision only.
    const visible = current.paymentReceipt ? {
      ...confirmedListing, listing_terms_sha256: await listingTermsDigest(unit.down_payment_text, unit.installments_text),
    } : safeEntry;
    return { ...visible, listing_verified, payment_details: { ...details, rough_monthly } };
  }
  const { base, said, verified_plans } = payment;
  return {
    ...confirmedListing,
    listing_terms_sha256: await listingTermsDigest(unit.down_payment_text, unit.installments_text),
    listing_verified,
    payment_details: {
      ...details,
      confirmed_payment: said,
      ...(verified_plans ? { verified_plans } : {}),
      rough_monthly,
      // A compatibility view of the same window. No inferred source date.
      latest_updates: [{ type: "payment_plan", details: base.text,
        ...(base.years ? { installments: `${base.years} years` } : {}),
        ...(base.down_payment_pct ? { down_payment: `${base.down_payment_pct}%` } : {}) }],
    },
  };
}

// Read the active Supabase view on this request, including the developer
// profile join. No fallback to build-time cards on failure or withdrawal.
export async function projectExpertFor(unit, full = false) {
  // On a linked server the scoped Brain read in get_property_details
  // supplies the reviewed card. Never leak the legacy JSON on search.
  if (process.env.TYCOONS_BRAIN_URL) return null;
  if (!unit?.project_id || !unit.project_slug) return null;
  try {
    const rows = await rest(
      `project_experts_web?project_id=eq.${encodeURIComponent(unit.project_id)}&select=project_id,slug,card_version,card&limit=2`,
      PUBLISHABLE_KEY,
    );
    if (!Array.isArray(rows) || rows.length !== 1) return null;
    const { project_id, slug, card, card_version } = rows[0];
    if (String(project_id) !== unit.project_id || slug !== unit.project_slug || !card?.summary ||
        card.project?.slug !== slug || card.card_version !== card_version) return null;
    const { project, summary, developer_summary, rent, resale } = salesCard(card);
    const result = { project: project.name_ar, card_version, key_facts: summary.key_facts, advantage: summary.advantage };
    if (full) {
      // No notes, examples, rules, hidden disadvantage, sources or raw profile.
      const { founded, chairman, ceo } = developer_summary || {};
      if (developer_summary) result.developer_summary = { founded, chairman, ceo };
      if (rent) result.rent = rent;
      if (resale) result.resale = resale;
    }
    return result;
  } catch { return null; }
}

/** Adds payment_details and the short project_expert card to a list of public units (one lookup per project). */
export async function withPaymentDetails(entries, unitsById, onCheck, maxParallel) {
  const byProject = new Map();
  const enrich = (entry) => {
    const unit = unitsById.get(entry.unit_id);
    // Start project metadata in the same worker as its unit check. Starting
    // every project's two reads before the pool defeats the staff limit on
    // cold caches. Keep a shared in-flight promise for each project.
    const key = unit && (unit.project_id || unit.project_slug || unit.project_name);
    if (unit && !byProject.has(key)) byProject.set(key, {
      details: paymentDetailsFor(unit), expert: projectExpertFor(unit),
    });
    const { details, expert } = byProject.get(key) || {};
    return withConfirmedPayment({
      ...entry,
      ...(expert ? { project_expert: expert } : {}),
    }, unit, details, undefined, onCheck);
  };
  if (!maxParallel) return Promise.all(entries.map(enrich));
  // Bound per-unit payment reads for the larger staff selections and keep order.
  const results = new Array(entries.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(entries.length, maxParallel) }, async () => {
    for (let index = next++; index < entries.length; index = next++) {
      results[index] = await enrich(entries[index]);
    }
  }));
  return results;
}
