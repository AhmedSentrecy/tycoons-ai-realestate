"use strict";

// Reads the one window for one unit, on the server only: the tables are closed to the site's public key.
// Never fails a page: no key, a timeout or any error = null, and the page shows its old payment fields.

const { publicWindow } = require("./_payment-window.cjs");

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function askWindow(body, key, fetchImpl, ms, rpc) {
  const response = await fetchImpl(`${SUPABASE_URL}/rest/v1/rpc/${rpc}`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(ms),
  });
  if (!response.ok) throw Object.assign(new Error(`status ${response.status}`), { status: response.status });
  return response.json();
}

/** The answer takes about 15 ms; the first call of a function that just started can fail, so a failed call is asked once more. */
async function readWindow(unitId, fetchImpl, rpc) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const id = String(unitId || "").trim();
  if (!key || !UUID.test(id)) return null;
  for (const ms of [1500, 2000]) {
    try {
      return await askWindow({ p_unit: id }, key, fetchImpl, ms, rpc);
    } catch (error) {
      console.warn(`[payment-window] ${id.slice(0, 8)}: ${error.name === "Error" ? error.message : error.name}`);
    }
  }
  return null;
}

async function fetchPaymentWindow(unitId, fetchImpl = fetch) {
  return publicWindow(await readWindow(unitId, fetchImpl, "unit_payment_now"));
}

async function fetchMonthlySnapshot(unitId, fetchImpl = fetch) {
  return readWindow(unitId, fetchImpl, "unit_rough_monthly");
}

/**
 * The same snapshots for all the units of one search, in one request instead of one per unit: Sara's searches come many at a
 * time, and ten requests each kept the database busy (21 Dec 2026). Always live, never cached: the price check needs it.
 * Returns Map id -> snapshot; a unit without an answer is left out, as a failed single call gives null.
 */
async function fetchMonthlySnapshots(unitIds, fetchImpl = fetch) {
  const found = new Map();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ids = [...new Set(unitIds.map((id) => String(id || "").trim()))].filter((id) => UUID.test(id));
  if (!key || !ids.length) return found;
  for (const ms of [1500, 2000]) {
    try {
      const rows = await askWindow({ p_units: ids }, key, fetchImpl, ms, "units_rough_monthly");
      for (const id of ids) if (rows?.[id.toLowerCase()]) found.set(id, rows[id.toLowerCase()]);
      return found;
    } catch (error) {
      console.warn(`[payment-window] ${ids.length} units: ${error.name === "Error" ? error.message : error.name}`);
      // The database does not have the function yet: ask one by one, as before.
      if (error.status === 404) {
        await Promise.all(ids.map(async (id) => {
          const snapshot = await fetchMonthlySnapshot(id, fetchImpl);
          if (snapshot) found.set(id, snapshot);
        }));
        return found;
      }
    }
  }
  return found;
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

module.exports = { fetchMonthlySnapshot, fetchMonthlySnapshots, fetchPaymentWindow, fetchPaymentWindows, UUID };
