// Payment details for the MCP (search_properties + get_property_details).
// The units table only carries a short down payment / installments text. The full picture lives in:
//   1. the project's live offer in content/project-showcase.json (same source as the voice assistant),
//   2. the project row (projects.down_payment_text / installments_text / delivery_text / finishing / description),
//   3. WhatsApp project updates the admin APPLIED (wa_project_updates.details, valid_until).
// Pending (not yet reviewed) WhatsApp updates are never published.
// It also attaches the project's expert card (Supabase project_experts, via src/lib/projectExperts.ts) as project_expert:
// short in search results, full in get_property_details.
import { voiceOfferFor } from "../../src/lib/voiceOffers.ts";
import { projectExpertFull, projectExpertSummary } from "../../src/lib/projectExperts.ts";
import windowFetch from "./_payment-window-fetch.cjs";
import windowText from "./_payment-window.cjs";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const PUBLISHABLE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";
const CACHE_TTL_MS = 5 * 60 * 1000;
const UPDATE_TYPES = ["payment_plan", "offer", "price_change", "launch", "delivery"];

const cache = new Map(); // project_id -> { expiresAt, value }

function clean(value, max = 600) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

async function rest(path, key) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    signal: AbortSignal.timeout(2000),
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`supabase ${response.status}`);
  return response.json();
}

async function projectPlan(projectId) {
  const rows = await rest(
    `projects?id=eq.${encodeURIComponent(projectId)}&select=down_payment_text,installments_text,delivery_text,finishing,description&limit=1`,
    PUBLISHABLE_KEY,
  );
  const row = rows?.[0];
  if (!row) return null;
  const plan = {
    down_payment: clean(row.down_payment_text, 200),
    installments: clean(row.installments_text, 200),
    delivery: clean(row.delivery_text, 200),
    finishing: clean(row.finishing, 200),
    description: clean(row.description, 900),
  };
  return Object.values(plan).some(Boolean) ? Object.fromEntries(Object.entries(plan).filter(([, v]) => v)) : null;
}

async function appliedUpdates(projectId) {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) return [];
  const rows = await rest(
    `wa_project_updates?project_id=eq.${encodeURIComponent(projectId)}&status=eq.applied` +
      `&update_type=in.(${UPDATE_TYPES.join(",")})&order=message_date.desc&limit=3` +
      "&select=update_type,message_date,down_payment_text,installments_text,delivery_text,finishing,valid_until,details",
    serviceKey,
  );
  return (rows || [])
    .map((row) => {
      const update = {
        type: row.update_type,
        date: row.message_date ? String(row.message_date).slice(0, 10) : "",
        down_payment: clean(row.down_payment_text, 200),
        installments: clean(row.installments_text, 200),
        delivery: clean(row.delivery_text, 200),
        finishing: clean(row.finishing, 200),
        valid_until: clean(row.valid_until, 60),
        details: clean(row.details, 900),
      };
      return Object.fromEntries(Object.entries(update).filter(([, v]) => v));
    })
    .filter((update) => update.details || update.down_payment || update.installments);
}

/** Payment details for one unit's project (cached per project for 5 minutes). Never throws. */
export async function paymentDetailsFor(unit, now = Date.now()) {
  const projectId = unit?.project_id || "";
  const key = projectId || `slug:${unit?.project_slug || unit?.project_name || ""}`;
  const hit = cache.get(key);
  if (hit && now < hit.expiresAt) return hit.value;

  const offer = voiceOfferFor(unit?.project_slug, now);
  const [plan, updates] = await Promise.all([
    projectId ? projectPlan(projectId).catch(() => null) : null,
    projectId ? appliedUpdates(projectId).catch(() => []) : [],
  ]);

  const details = {};
  if (offer) {
    details.current_offer = {
      kind: offer.kind,
      title: offer.title,
      plans: offer.plans,
      ...(offer.down_payment_breakdown ? { down_payment_breakdown: offer.down_payment_breakdown } : {}),
    };
  }
  if (plan) details.project_plan = plan;
  if (updates.length) details.latest_updates = updates;
  const value = Object.keys(details).length
    ? {
        ...details,
        notice:
          "Official payment information for this project (developer offer, project plan, reviewed updates). Quote it as written; do not convert it into equal installments.",
      }
    : null;
  cache.set(key, { expiresAt: now + CACHE_TTL_MS, value });
  return value;
}

/**
 * The unit's confirmed payment from the one window, ready to say: the base plan, and the running offer named as an offer.
 * null when nothing is confirmed: the caller then keeps the older fields.
 */
function confirmedPaymentFor(unit, paymentWindow) {
  const win = windowText.windowLines(paymentWindow);
  if (!win.base.length) return null;
  const base = win.base.find((item) => item.method === "installments") || win.base[0];
  return {
    base,
    said: {
      // A caller may keep one payment text for a whole project, and phases have different plans: the text says whose it is,
      // from the unit's own phase: the name a unit is shown with can be another phase's.
      only_for: [win.place || unit.project_name, unit.unit_type].map((value) => clean(value, 120)).filter(Boolean).join(" · "),
      spoken: windowText.windowSpoken(win),
      // "Are there offers?" after the plan was already said: only this.
      ...(win.offers.length ? { offer_spoken: windowText.offersSpoken(win) } : {}),
      base: win.base.map((plan) => plan.text),
      // Money ready to say, with the price it was worked out from: another unit has another amount.
      ...(base.first_payment ? { first_payment_amount: base.first_payment } : {}),
      offers: win.offers.map((offer) => ({ text: offer.text, valid_until: offer.valid_until })),
      ...(win.offers.length ? {} : { no_offer: "No offer that changes this plan is running on this phase and unit type: an extra instalment year or other years belong to other phases." }),
      notice: "Confirmed by Tycoons, for the phase and unit type in only_for: other units of the project have their own plan. A question about the payment plan or the down payment is answered with spoken, whole and as written; a question about offers only, after the plan was said, with offer_spoken. The base plan and the offer are two separate things: give every payment on its own and never add the down payments together. first_payment_amount belongs only to the price written in it. Do not work out any amount or monthly instalment that is not written here.",
    },
  };
}

/**
 * One result with its confirmed payment inside payment_details (the field every reader already takes). A confirmed place has one
 * voice: the project's older payment texts, its other offers and applied offer updates are left out, because they speak about the
 * whole project or another phase (Royal Residence was given the extra year of its neighbours, 17 Dec 2026). The plan also stands
 * as the newest payment_plan update: Sara's instalment check compares with that list, so she never works out an instalment this
 * plan does not support.
 */
export async function withConfirmedPayment(entry, unit, projectDetails = entry.payment_details) {
  // Start the fresh unit check without waiting for any project's metadata.
  const [current, project] = await Promise.all([unit ? windowFetch.fetchMcpPayment(unit) : null, projectDetails]);
  const { confirmed_payment: _previous, rough_monthly: _oldEstimate, ...details } = project || {};
  if (!current) {
    const rough_monthly = { status: "no_estimate", reason: "payment_unavailable", monthly_egp: null, spoken: null };
    const notice = "Unit payment unavailable. Do not quote or calculate a payment from project terms or previous results. Retry get_property_details.";
    if (unit && !process.env.SUPABASE_SERVICE_ROLE_KEY && !_previous && !_oldEstimate) {
      // Public-only installations still show general project information.
      return { ...entry, payment_details: { ...details, rough_monthly, notice: notice + " Any project offer is general information only. Please do not convert it into equal installments." } };
    }
    // A failed check must not expose a competing plan from an offer, expert
    // card, free text or cached unit terms. Keep the unit visible in search.
    // The failed RPC could also be hiding a repricing or withdrawal. Preserve
    // the unit's identity, without asserting the cached price or availability.
    const { unit_id, project, developer, location, unit_type, bedrooms, area_sqm, match } = entry;
    return { unit_id, project, developer, location, unit_type, bedrooms, area_sqm, match,
      payment_details: { rough_monthly, notice } };
  }
  const rough_monthly = current.estimate;
  const payment = confirmedPaymentFor(unit, current.win);
  if (!payment) return { ...entry, payment_details: { ...details, rough_monthly } };
  const { base, said } = payment;
  const { project_plan: plan, latest_updates: updates, current_offer: _offer, ...kept } = details;
  const place = plan ? Object.fromEntries(Object.entries(plan).filter(([key]) => !["down_payment", "installments", "description"].includes(key))) : {};
  const older = (updates || []).filter((update) => update.type !== "payment_plan" && update.type !== "offer")
    .map(({ down_payment: _down, installments: _years, ...update }) => update);
  return {
    ...entry,
    payment_details: {
      ...kept,
      confirmed_payment: said,
      rough_monthly,
      ...(Object.keys(place).length ? { project_plan: place } : {}),
      latest_updates: [
        { type: "payment_plan", date: windowText.cairoDay(), down_payment: `${base.down_payment_pct}%`, ...(base.years ? { installments: `${base.years} years` } : {}), details: base.text.includes("أقساط متساوية") ? base.text : `${base.text} (not stated as equal payments: no further monthly figure)` },
        ...older,
      ],
    },
  };
}

/** Full expert card for one unit's project, or null when the project has no reviewed card. */
export function projectExpertFor(unit) {
  return projectExpertFull(unit?.project_slug);
}

/** Adds payment_details and the short project_expert card to a list of public units (one lookup per project). */
export async function withPaymentDetails(entries, unitsById) {
  const byProject = new Map();
  for (const entry of entries) {
    const unit = unitsById.get(entry.unit_id);
    if (!unit) continue;
    const key = unit.project_id || unit.project_slug || unit.project_name;
    if (!byProject.has(key)) byProject.set(key, paymentDetailsFor(unit));
  }
  return Promise.all(entries.map((entry) => {
    const unit = unitsById.get(entry.unit_id);
    const details = unit ? byProject.get(unit.project_id || unit.project_slug || unit.project_name) : null;
    const expert = unit ? projectExpertSummary(unit.project_slug) : null;
    return withConfirmedPayment({
      ...entry,
      ...(expert ? { project_expert: expert } : {}),
    }, unit, details);
  }));
}
