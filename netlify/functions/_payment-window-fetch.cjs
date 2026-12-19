"use strict";

// Reads the one window for one unit, on the server only: the tables are closed to the site's public key.
// Any unverifiable read yields no terms. No cached price, plan or offer may replace it.

const { publicWindow } = require("./_payment-window.cjs");
const { publicUnit, sameListing } = require("./_inventory-facts.cjs");

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function askWindow(id, key, fetchImpl, ms, rpc) {
  const response = await fetchImpl(`${SUPABASE_URL}/rest/v1/rpc/${rpc}`, {
    method: "POST", cache: "no-store",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ p_unit: id }),
    signal: AbortSignal.timeout(ms),
  });
  if (!response.ok) throw new Error(`status ${response.status}`);
  return response.json();
}

/** The answer takes about 15 ms; the first call of a function that just started can fail, so a failed call is asked once more. */
async function readWindow(unitId, fetchImpl, rpc) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const id = String(unitId || "").trim();
  if (!key || !UUID.test(id)) return null;
  for (const ms of [1500, 2000]) {
    try {
      return await askWindow(id, key, fetchImpl, ms, rpc);
    } catch (error) {
      console.warn(`[payment-window] ${id.slice(0, 8)}: ${error?.name || "Error"}`);
    }
  }
  return null;
}

async function fetchPaymentWindow(unitId, fetchImpl = fetch) {
  if (process.env.TYCOONS_BRAIN_URL || process.env.BRAIN_KEY_WEBSITE)
    return publicWindow((await readSnapshot(unitId, fetchImpl))?.payment_window);
  return publicWindow(await readWindow(unitId, fetchImpl, "unit_payment_now"));
}

// The server RPC reuses unit_payment_now in the same snapshot. Never return
// its raw window, internal IDs or consistency fields to a public caller.
async function readSnapshot(id, fetchImpl) {
  const raw = await readWindow(id, fetchImpl, "unit_rough_monthly");
  if (!process.env.TYCOONS_BRAIN_URL && !process.env.BRAIN_KEY_WEBSITE) return raw;
  try {
    const { verifyPaymentWindow } = await import("../lib/brain/channel.mjs");
    return await verifyPaymentWindow(id, raw);
  } catch { return null; }
}

async function fetchMcpPayment(unit, fetchImpl = fetch) {
  const raw = await readSnapshot(unit?.id, fetchImpl);
  if (raw?.listing && !sameListing(unit, raw.listing))
    return { win: null, listingVerified: false, estimate: { status: "no_estimate", reason: "inventory_changed", monthly_egp: null, spoken: null } };
  const checked=checkedSnapshot(unit, raw);
  return checked && raw?.paymentReceipt ? { ...checked, paymentReceipt:raw.paymentReceipt } : checked;
}

// React detail pages already address the real UUID. Reuse the exact MCP
// snapshot check and expose only the verified listing projection.
async function readUnitPage(unitId, fetchImpl = fetch) {
  const raw = await readSnapshot(unitId, fetchImpl);
  if (!raw?.inputs) return null;
  const { price, down_payment, installments } = raw.inputs;
  const checked = checkedSnapshot({ starting_price: price, down_payment_text: down_payment, installments_text: installments }, raw);
  if (!checked?.listingVerified) return null;
  return { price, payment: checked.win, listing_verified: true, data_provenance: checked.provenance,
    ...(raw.listing ? { listing: raw.listing } : {}) };
}

// Read the evidence returned with this exact RPC snapshot. A catalog write
// timestamp (images, description, etc.) cannot stand in for a price source.
function priceProvenance(value) {
  const { source_type, source_date, confirmed_at, valid_until } = value || {};
  const day = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", dateStyle: "short" }).format(new Date());
  if (!["owner", "developer"].includes(source_type) || !day(source_date) || !day(confirmed_at) ||
      source_date > confirmed_at || confirmed_at > today ||
      (valid_until != null && (!day(valid_until) || valid_until < today))) return null;
  return { data_source: "Published inventory", source_type, source_date, confirmed_at, ...(valid_until ? { valid_until } : {}), verification_status: "price_confirmed" };
}

function checkedSnapshot(unit, raw) {
  if (!raw) return null;
  const win = publicWindow(raw.payment_window);
  if (win && raw.offerReview) win.offerReview = true;
  const blocked = (reason) => ({ status: "no_estimate", reason, monthly_egp: null, spoken: null });
  // The first payment in confirmed speech also depends on today's price.
  // A cached listing must never carry a figure computed on a different price.
  if (raw.reason === "unit_unavailable") return { win: null, estimate: blocked("unit_unavailable") };
  if ((win || raw.status === "ok" || raw.inputs) && raw.inputs?.price !== unit.starting_price) {
    return { win: null, estimate: blocked("inventory_changed") };
  }
  const provenance = priceProvenance(raw.price_evidence);
  if (!provenance) return { win: null, estimate: blocked("unverified_price"), listingVerified: false };
  // The RPC can also report a deleted term or a replacement plan without an
  // estimate. Compare visible cached fields before returning either outcome.
  // Respect inventory normalization (e.g. 8y -> 8 years) and price-only RPCs.
  if (raw.status !== "ok" && raw.inputs) {
    const terms = publicUnit({ installments_text: raw.inputs.installments });
    const changed = (key, cached, current) =>
      cached && Object.hasOwn(raw.inputs, key) && cached !== String(current ?? "").trim();
    if (changed("installments", unit.installments_text, terms.installments_text)
        || changed("down_payment", unit.down_payment_text, raw.inputs.down_payment)) {
      return { win: null, estimate: blocked("inventory_changed") };
    }
  }
  // A malformed confirmation must not fall through to a project-wide plan.
  if (!win && (raw.reason === "confirmed_payment" || (raw.status === "ok" && raw.payment_window?.base?.length))) return null;
  const source = raw.payment_window;
  const strictWindow = source?.price_settled === true && source.phase_unknown === false &&
    Array.isArray(source.base);
  const priceVerified = raw.inputs?.price === unit.starting_price &&
    Number.isFinite(unit.starting_price) && unit.starting_price > 0;
  if (win) return { win, provenance, estimate: blocked("confirmed_payment"),
    listingVerified: strictWindow && priceVerified && raw.status === "no_estimate" &&
      raw.reason === "confirmed_payment" && raw.monthly_egp === null && raw.spoken === null };
  if (raw.status !== "ok") {
    const reason = typeof raw.reason === "string" && /^[a-z_]{1,50}$/.test(raw.reason) ? raw.reason : "invalid_result";
    // These reasons withhold the estimate without contradicting a verified price.
    // Require a complete response and matching terms, including explicit empty fields.
    const sameTerm = (key, cached) => Object.hasOwn(raw.inputs ?? {}, key) &&
      (raw.inputs[key] ?? "") === (cached ?? "");
    const listingVerified = raw.status === "no_estimate" && strictWindow &&
      !source.base.length && priceVerified && raw.monthly_egp === null && raw.spoken === null &&
      ["developer_installment", "missing_years", "unsupported_down_payment"].includes(reason) &&
      sameTerm("down_payment", unit.down_payment_text) && sameTerm("installments", unit.installments_text);
    return { win: null, provenance, estimate: blocked(reason), listingVerified };
  }
  // Inventory can be cached for five minutes. Never attach a fresh figure to
  // an old price or to payment terms suppressed by the inventory reader.
  const { inputs, monthly_egp, spoken } = raw;
  if (!inputs || inputs.down_payment !== unit.down_payment_text
      || inputs.installments !== unit.installments_text) {
    return { win: null, estimate: blocked("inventory_changed") };
  }
  if (source?.price_settled !== true || source.phase_unknown !== false || !Array.isArray(source.base) || source.base.length
      || !Number.isSafeInteger(monthly_egp) || monthly_egp <= 0 || typeof spoken !== "string" || !spoken.trim()) {
    return { win: null, estimate: blocked("invalid_result") };
  }
  return { win: null, provenance, estimate: { status: "ok", reason: null, monthly_egp, spoken }, listingVerified: priceVerified && raw.reason === null };
}

/**
 * For the site build: Map unit id -> its window, asking only about units whose project has a confirmed plan.
 * The build runs every night, so an ended offer leaves the built pages the same night. Any failure = those units are left out.
 */
async function fetchPaymentWindows(units, fetchImpl = fetch, parallel = 12) {
  const windows = new Map();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return windows;
  const response = await fetchImpl(`${SUPABASE_URL}/rest/v1/project_payment_plans?select=project_id&status=eq.confirmed`, {
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`project_payment_plans ${response.status}`);
  const confirmed = new Set((await response.json()).map((row) => String(row.project_id)));
  const queue = units.filter((unit) => confirmed.has(String(unit.project_id)));
  await Promise.all(Array.from({ length: parallel }, async () => {
    for (let unit = queue.pop(); unit; unit = queue.pop()) {
      const win = await fetchPaymentWindow(unit.id, fetchImpl);
      if (win) windows.set(String(unit.id), win);
    }
  }));
  return windows;
}

module.exports = { readUnitPage, fetchMcpPayment, fetchPaymentWindow, fetchPaymentWindows, UUID };
