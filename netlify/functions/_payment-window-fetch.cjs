"use strict";

// Reads the one window for one unit, on the server only: the tables are closed to the site's public key.
// Never fails a page: no key, a timeout or any error = null, and the page shows its old payment fields.

const { publicWindow } = require("./_payment-window.cjs");

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function fetchPaymentWindow(unitId, fetchImpl = fetch) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const id = String(unitId || "").trim();
  if (!key || !UUID.test(id)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetchImpl(`${SUPABASE_URL}/rest/v1/rpc/unit_payment_now`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ p_unit: id }),
      signal: controller.signal,
    });
    return response.ok ? publicWindow(await response.json()) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { fetchPaymentWindow, UUID };
