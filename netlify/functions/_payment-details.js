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
import cash from "./_cash-discount.cjs";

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
  const today = windowText.cairoDay(new Date(now));
  const hit = cache.get(key);
  if (hit?.today === today && now < hit.expiresAt) return hit.value;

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
  const visible = updates.filter(update => update.type !== "offer" || !update.valid_until || update.valid_until.slice(0, 10) >= today);
  if (visible.length) details.latest_updates = visible;
  const value = Object.keys(details).length
    ? {
        ...details,
        notice:
          "Official payment information for this project (developer offer, project plan, reviewed updates). Quote it as written; do not convert it into equal installments.",
      }
    : null;
  cache.set(key, { today, expiresAt: now + CACHE_TTL_MS, value });
  return value;
}

/**
 * The unit's confirmed payment from the one window, ready to say: the base plan, and the running offer named as an offer.
 * null when nothing is confirmed: the caller then keeps the older fields.
 */
async function confirmedPaymentFor(unit, snapshot) {
  const win = await windowOf(unit, snapshot);
  // Only the project's own plan is a confirmed payment: a choice or an offer alone never takes the place of the older texts.
  if (!win.base.some((plan) => !plan.beside)) return null;
  return {
    win,
    said: {
      // A caller may keep one payment text for a whole project, and phases have different plans: the text says whose it is,
      // from the unit's own phase: the name a unit is shown with can be another phase's.
      only_for: [win.place || unit.project_name, unit.unit_type].map((value) => clean(value, 120)).filter(Boolean).join(" · "),
      spoken: windowText.windowSpoken(win),
      // "Are there offers?" after the plan was already said: only this.
      ...(win.offers.length ? { offer_spoken: windowText.offersSpoken(win) } : {}),
      base: win.base.map((plan) => plan.text),
      // Money ready to say, with the price it was worked out from: another unit has another amount.
      ...(win.base[0].first_payment ? { first_payment_amount: win.base[0].first_payment } : {}),
      offers: win.offers.map((offer) => ({ text: offer.text, ...(offer.open ? { limited_time: true } : { valid_until: offer.valid_until }) })),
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
export async function withConfirmedPayment(entry, unit, snapshot) {
  const payment = unit ? await confirmedPaymentFor(unit, snapshot) : null;
  if (!payment) return unit ? withOffers(entry, await windowOf(unit, snapshot)) : entry;
  return attachPayment(entry, payment);
}

const windowOf = async (unit, snapshot) => windowText.windowLines(snapshot !== undefined
  ? windowText.publicWindow(snapshot?.payment_window)
  : await windowFetch.fetchPaymentWindow(unit?.id));

/** Without a confirmed plan: what developers' messages offer now stands among the updates, each named for what it is. */
function withOffers(entry, win) {
  const lines = [...win.offers, ...win.base.filter((plan) => plan.beside).slice(0, 3)];
  if (!lines.length) return entry;
  const news = lines.map((line) => ({ type: "offer", date: windowText.cairoDay(), details: line.text, ...(line.valid_until && !line.open ? { valid_until: line.valid_until } : {}) }));
  return { ...entry, payment_details: { ...entry.payment_details, latest_updates: [...(entry.payment_details?.latest_updates || []), ...news] } };
}

function attachPayment(entry, payment) {
  const { win, said } = payment;
  const { project_plan: plan, latest_updates: updates, current_offer: _offer, ...kept } = entry.payment_details || {};
  const place = plan ? Object.fromEntries(Object.entries(plan).filter(([key]) => !["down_payment", "installments", "description"].includes(key))) : {};
  const older = (updates || []).filter((update) => update.type !== "payment_plan" && update.type !== "offer")
    .map(({ down_payment: _down, installments: _years, ...update }) => update);
  const base = win.base.find((item) => item.method === "installments" && !item.beside) || win.base[0];
  return {
    ...entry,
    payment_details: {
      confirmed_payment: said,
      ...kept,
      ...(Object.keys(place).length ? { project_plan: place } : {}),
      latest_updates: [
        { type: "payment_plan", date: windowText.cairoDay(), ...(base.down_payment_pct != null ? { down_payment: `${base.down_payment_pct}%` } : {}), ...(base.years ? { installments: `${base.years} years` } : {}), details: base.text.includes("أقساط متساوية") ? base.text : `${base.text} (not stated as equal payments: no further monthly figure)` },
        ...older,
      ],
    },
  };
}

// Keep the estimate and confirmed terms on the same live snapshot.
// Never expose the raw payment window, plan IDs or internal inputs.
const blocked = (reason) => ({ status: "no_estimate", reason, monthly_egp: null, spoken: null });

function roughMonthly(unit, raw, confirmed) {
  if (confirmed || raw?.reason === "confirmed_payment" || raw?.payment_window?.base?.length) {
    return blocked("confirmed_payment");
  }
  if (!raw) return blocked("payment_unavailable");
  const { status, reason, monthly_egp, spoken, inputs, payment_window: win } = raw;
  if (status === "no_estimate" && typeof reason === "string" && /^[a-z_]{1,50}$/.test(reason)) {
    return blocked(reason);
  }
  if (status !== "ok" || reason !== null || !Number.isSafeInteger(monthly_egp) || monthly_egp <= 0 ||
      typeof spoken !== "string" || !spoken.trim() || win?.price_settled !== true ||
      win.phase_unknown !== false || !Array.isArray(win.base)) return blocked("invalid_result");
  if (inputs.installments !== unit.installments_text ||
      (inputs.down_payment ?? "") !== unit.down_payment_text) return blocked("inventory_changed");
  return { status, reason, monthly_egp, spoken };
}

// A confirmed plan can contain amounts computed from the live price.
// Check the same snapshot before attaching any cached listing or plan.
function staleReason(unit, snapshot) {
  if (snapshot?.reason === "unit_unavailable") return "unit_unavailable";
  if (snapshot && (snapshot.reason === "inventory_changed" ||
      snapshot.inputs?.price !== unit.starting_price)) return "inventory_changed";
  return null;
}

export async function withMonthlyDetails(entry, unit) {
  const snapshot = await windowFetch.fetchMonthlySnapshot(unit.id);
  const reason = staleReason(unit, snapshot);
  if (reason) return { unit_id: entry.unit_id, payment_details: { rough_monthly: blocked(reason) } };
  const result = await withConfirmedPayment(entry, unit, snapshot);
  const rough_monthly = roughMonthly(unit, snapshot, result.payment_details?.confirmed_payment);
  const [said] = await withCashDiscount([{ ...result, payment_details: { ...result.payment_details, rough_monthly } }], () => unit, () => snapshot);
  return said;
}

// ---------- cash discount, for Sara and WhatsApp only ----------
// Off until it passes the simulator: BRAIN_CASH_DISCOUNT=on in Netlify turns it on, anything else keeps the answer as it was.

export const cashDiscountOn = () => process.env.BRAIN_CASH_DISCOUNT === "on";

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const inList = (values) => `in.(${[...new Set(values.filter((value) => ID.test(String(value || ""))))].join(",")})`;

/** Adds payment_details.cash_discount to each entry whose unit or project has one. A failed read adds nothing. */
export async function withCashDiscount(entries, unitFor, snapshotFor = () => null) {
  if (!cashDiscountOn() || !entries.length) return entries;
  const units = entries.map((entry) => unitFor(entry)).filter(Boolean);
  const unitIds = inList(units.map((unit) => unit.id)), projectIds = inList(units.map((unit) => unit.project_id));
  const [plans, facts] = await Promise.all([
    unitIds === "in.()" ? [] : rest(`units?id=${unitIds}&select=id,payment_plans`, PUBLISHABLE_KEY).catch(() => []),
    projectIds === "in.()" ? [] : rest(`sales_facts_public?project_id=${projectIds}&select=project_id,statement_ar,source_date`, PUBLISHABLE_KEY).catch(() => []),
  ]);
  const plansOf = new Map(plans.map((row) => [row.id, row.payment_plans]));
  return entries.map((entry) => {
    const unit = unitFor(entry);
    if (!unit) return entry;
    const window = windowText.windowLines(windowText.publicWindow(snapshotFor(unit)?.payment_window));
    const found = cash.cashDiscount({
      price: unit.starting_price,
      phase: unit.phase,
      confirmed: [...window.base, ...window.offers],
      plans: plansOf.get(unit.id),
      cardPhases: projectExpertFull(unit.project_slug)?.payment_plans?.phases,
      facts: facts.filter((fact) => fact.project_id === unit.project_id),
    });
    if (!found) return entry;
    return {
      ...entry,
      payment_details: {
        ...entry.payment_details,
        cash_discount: { ...found, notice: "For a client who asks about paying cash. Say spoken as written; it does not change the instalment plan, and it is confirmed at booking. Never add it to another discount." },
      },
    };
  });
}

/** Full expert card for one unit's project, or null when the project has no reviewed card. */
export function projectExpertFor(unit) {
  return projectExpertFull(unit?.project_slug);
}

/** Adds payment_details and the short project_expert card to a list of public units (one lookup per project). */
export async function withPaymentDetails(entries, unitsById, criteria) {
  const byProject = new Map();
  for (const entry of entries) {
    const unit = unitsById.get(entry.unit_id);
    if (!unit) continue;
    const key = unit.project_id || unit.project_slug || unit.project_name;
    if (!byProject.has(key)) byProject.set(key, paymentDetailsFor(unit));
  }
  const resolved = new Map();
  const [snapshots] = await Promise.all([
    windowFetch.fetchMonthlySnapshots(entries.map((entry) => unitsById.get(entry.unit_id)?.id)),
    ...[...byProject.entries()].map(async ([key, promise]) => resolved.set(key, await promise)),
  ]);
  const results = await Promise.all(entries.map(async (entry) => {
    const unit = unitsById.get(entry.unit_id);
    const details = unit ? resolved.get(unit.project_id || unit.project_slug || unit.project_name) : null;
    const expert = unit ? projectExpertSummary(unit.project_slug) : null;
    const enriched = {
      ...entry,
      ...(details ? { payment_details: details } : {}),
      ...(expert ? { project_expert: expert } : {}),
    };
    if (!unit) return enriched;
    const snapshot = snapshots.get(String(unit.id).trim()) ?? null;
    if (staleReason(unit, snapshot)) return null;
    const payment = await confirmedPaymentFor(unit, snapshot);
    if (!payment) return withOffers(enriched, await windowOf(unit, snapshot));
    const { base, offers } = payment.win;
    return applyVerifiedPlanMatch(attachPayment(enriched, payment), [...base, ...offers], criteria);
  }));
  return withCashDiscount(results.filter(Boolean), (entry) => unitsById.get(entry.unit_id), (unit) => snapshots.get(String(unit.id).trim()) ?? null);
}

// Check each confirmed plan independently. Never pair a base deposit with an offer term.
export function applyVerifiedPlanMatch(entry, plans, criteria) {
  const { installmentsYearsMin: years, downPaymentMax: pct, downPaymentCashMax: cash } = criteria || {};
  if (years == null && pct == null && cash == null) return entry;
  const price = entry.starting_price_egp;
  const matches = plans.some(plan => {
    const down = plan.down_payment_pct;
    if (plan.method !== "installments" || !(plan.years > 0) || plan.years > 25) return false;
    if (years != null && plan.years < years) return false;
    if (pct == null && cash == null) return true;
    if (!Number.isFinite(down) || down < 0 || down > 100) return false;
    if (pct != null && down > pct) return false;
    return cash == null || (price > 0 && price * down / 100 <= cash);
  });
  const keep = line => !/التقسيط|المقدم/u.test(line);
  const reasons = entry.reasons.filter(keep);
  const differences = entry.differences.filter(keep);
  const paymentDifference = differences.length < entry.differences.length;
  if (matches) reasons.push("شروط السداد متحققة في نفس الخطة المؤكدة");
  else differences.push("شروط السداد مش متحققة في نفس الخطة المؤكدة");
  const exact = matches && !differences.length && (entry.match === "exact" || paymentDifference);
  return { ...entry, reasons, differences, match: exact ? "exact" : "alternative" };
}
