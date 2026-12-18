// Offline: node --import tsx scripts/test-inventory-drift.mjs [--timing]
// --baseline records known drift before a fix. By default findings fail the test.
// Real MCP, ranking and caches. Mocked HTTP/RPC and clock; no database or live latency.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

Object.assign(process.env, {
  SUPABASE_SERVICE_ROLE_KEY: "offline-test", VITE_SUPABASE_URL: "https://database.invalid", AGENT_USAGE_LOGGING: "off",
});
const originalFetch = globalThis.fetch;
const realNow = Date.now;
let clock = Date.UTC(2026, 11, 18, 10);
Date.now = () => clock;
// The single-deposit iCity fixture and its expected 104,000 are from test-rough-mcp.mjs.
// Subsequent prices, changed terms and all additional rows are synthetic.
const unit = {
  id: "22222222-2222-4222-8222-222222222222", project_id: "city", project_name: "Mountain View iCity New Cairo",
  developer: "Mountain View", location: "New Cairo", unit_type: "Apartment", area_sqm: 120, bedrooms_text: "2 bedrooms",
  availability_status: "available", starting_price: 10542560, down_payment_text: "5%", installments_text: "8 years",
};
const rows = [unit, ...Array.from({ length: 3363 }, (_, i) => ({
  ...unit, id: "33333333-3333-4333-8333-" + String(i).padStart(12, "0"), starting_price: 11520000,
  area_sqm: 121 + i % 40, project_id: i < 40 ? "city" : "control-" + Math.floor(i / 40),
  project_name: i < 40 ? unit.project_name : "Control " + Math.floor(i / 40),
}))];
const empty = { price_settled: true, phase_unknown: false, base: [], offers: [] };
let mode = "ready";
function payment(row) {
  const inputs = { price: row.starting_price, down_payment: row.down_payment_text, installments: row.installments_text };
  const blocked = { status: "no_estimate", monthly_egp: null, spoken: null, inputs, payment_window: empty };
  if (row.availability_status === "withdrawn") return { ...blocked, reason: "unit_unavailable", payment_window: null };
  if (!row.installments_text) return { ...blocked, reason: "missing_years" };
  if (mode === "confirmed") return { ...blocked, reason: "confirmed_payment", payment_window: { ...empty,
    base: [{ method: "installments", down_payment_pct: 5, years: 10, spoken: "Fresh confirmed plan" }] } };
  if (mode === "blocked") return { ...blocked, reason: "unclear_schedule" };
  const monthly_egp = row.starting_price === 10542560 ? 104000 : row.installments_text === "10 years" ? 91000 : 114000;
  return { ...blocked, status: "ok", reason: null, monthly_egp, spoken: "Fixture " + monthly_egp };
}

const cost = { inventory: 25, media: 20, project: 20, updates: 20, payment: 15 };
let simulate = false;
let calls = {};
const unexpected = [];
globalThis.fetch = async (input, init = {}) => {
  const { pathname, searchParams } = new URL(input);
  const op = pathname === "/rest/v1/units" ? "inventory"
    : pathname === "/rest/v1/projects" ? (searchParams.has("id") ? "project" : "media")
    : pathname === "/rest/v1/wa_project_updates" ? "updates"
    : pathname === "/rest/v1/rpc/unit_rough_monthly" && init.method === "POST" ? "payment" : null;
  if (!op) {
    unexpected.push(pathname);
    throw new Error("Unexpected request in offline test");
  }
  calls[op] = (calls[op] || 0) + 1;
  // Parallel reads started in the same turn overlap. Advance only the injected clock.
  const done = clock + (simulate ? cost[op] : 0);
  await Promise.resolve();
  clock = Math.max(clock, done);
  if (op === "inventory") {
    const offset = Number(searchParams.get("offset"));
    return Response.json(rows.filter(row => row.availability_status === "available")
      .slice(offset, offset + Number(searchParams.get("limit"))));
  }
  if (op === "project") return Response.json([{ down_payment_text: "15%", installments_text: "16 years" }]);
  if (op !== "payment") return Response.json([]);
  if (mode === "outage") return new Response(null, { status: 503 });
  const { p_unit } = JSON.parse(init.body);
  return Response.json(payment(rows.find(row => row.id === p_unit)));
};

const findings = [];
const risk = (label, condition) => { if (condition) findings.push(label); };
const report = (label, data) => console.log(JSON.stringify({ label, ...data }));
async function measure(label, task) {
  calls = {};
  simulate = true;
  const start = clock, wall = performance.now();
  const result = await task();
  simulate = false;
  report(label, { calls, simulatedMs: clock - start,
    ...(process.argv.includes("--timing") ? { localWallMs: +(performance.now() - wall).toFixed(2) } : {}) });
  return result;
}

try {
  const { default: mcp } = await import("../netlify/functions/mcp.js");
  const { inventoryUnitId: key, inventoryFreshness } = await import("../src/lib/inventory.ts");
  async function tool(name, args, error = false) {
    const response = await mcp(new Request("https://site.invalid/mcp", {
      method: "POST", headers: { "Content-Type": "application/json", "MCP-Protocol-Version": "2025-11-25" },
      body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "tools/call", params: { name, arguments: args } }),
    }));
    assert.equal(response.status, 200);
    const { result } = await response.json();
    assert.equal(result.isError, error, result.content[0].text);
    if (!error) assert.deepEqual(result.structuredContent, JSON.parse(result.content[0].text));
    else assert.match(result.content[0].text, /outdated unit_id/);
    return result.structuredContent;
  }
  const search = async (suffix = "") => (await tool("search_properties", { query: unit.project_name + suffix, limit: 1 })).results;
  const detail = async row => (await tool("get_property_details", { unit_id: key(row) })).property;
  const rough = entry => entry.payment_details.rough_monthly;
  const expiry = () => Date.parse(inventoryFreshness().expires_at);
  const blocked = (entry, reason) => {
    assert.deepEqual(rough(entry), { status: "no_estimate", reason, monthly_egp: null, spoken: null });
    assert.ok(!entry.payment_details.confirmed_payment);
  };

  report("offline fixture", { rows: rows.length, mockDelayMs: cost });
  const [cold] = await measure("cold search", () => search());
  assert.equal(rough(cold).monthly_egp, 104000);
  assert.deepEqual(calls, { inventory: 4, media: 1, project: 1, updates: 1, payment: 1 });
  await measure("warm search", () => search());
  assert.deepEqual(calls, { payment: 1 });
  const [monthly] = await search(" قسط شهري 40000");
  assert.equal(rough(monthly).monthly_egp, 104000);
  assert.doesNotMatch(JSON.stringify(monthly.differences), /القسط الشهري التقريبي أعلى/);
  for (const n of [1, 10, 30]) {
    await measure("warm serial details " + n, async () => {
      for (const row of rows.slice(0, n)) {
        const entry = await detail(row);
        assert.equal(entry.unit_id, key(row));
        assert.equal(rough(entry).monthly_egp, row === unit ? 104000 : 114000);
      }
    });
    assert.deepEqual(calls, { payment: n });
  }

  // At a known snapshot age, measure suppression, the last millisecond of
  // staleness and the first request that can recover the changed price.
  const expires = expiry();
  const changed = Date.parse(inventoryFreshness().fetched_at) + 1000;
  clock = changed;
  const newer = rows[0] = { ...unit, starting_price: 11520000 };
  assert.notEqual(key(newer), key(unit));
  const stale = await detail(unit);
  blocked(stale, "inventory_changed");
  assert.equal(stale.starting_price_egp, undefined);
  assert.deepEqual(await search(), []);
  clock = expires - 1;
  assert.deepEqual(await search(), []);
  clock = expires;
  const [fresh] = await measure("refresh search", () => search());
  assert.equal(fresh.unit_id, key(newer));
  assert.equal(rough(fresh).monthly_egp, 114000);
  await tool("get_property_details", { unit_id: key(unit) }, true);
  report("price change", { snapshotAgeMs: 1000, untilExpiryMs: expires - changed, firstRequoteMs: clock - changed });

  // A plan change preserves the public ID. Both a missing term and a
  // confirmed replacement can arrive before the inventory cache expires.
  const changedPlan = { ...newer, installments_text: "10 years" };
  assert.equal(key(newer), key(changedPlan));
  rows[0] = { ...newer, installments_text: null };
  risk("cached term after missing_years", (await detail(newer)).installments === "8 years");
  rows[0] = { ...newer, down_payment_text: null };
  mode = "blocked";
  const missingDeposit = await detail(newer);
  risk("cached deposit after removal", missingDeposit.down_payment === "5%");
  rows[0] = { ...newer, installments_text: "8y" };
  blocked(await detail(newer), "unclear_schedule");
  rows[0] = changedPlan;
  mode = "confirmed";
  risk("cached term alongside replacement plan", (await detail(newer)).installments === "8 years");
  mode = "ready";
  blocked(await detail(newer), "inventory_changed");
  assert.deepEqual(await search(), []);
  const queries = [" تقسيط 10 سنين", " مقدم 3%", " قسط شهري 40000", " مقدم 7%"];
  for (const state of ["outage", "blocked"]) {
    mode = state;
    rows[0] = state === "blocked" ? newer : { ...changedPlan, availability_status: "withdrawn" };
    calls = {};
    const answer = await detail(newer);
    blocked(answer, state === "outage" ? "payment_unavailable" : "unclear_schedule");
    if (state === "outage") {
      assert.equal(calls.payment, 2);
      assert.doesNotMatch(JSON.stringify(answer), /104000|114000|8 years|15%|16 years|Fresh confirmed plan/);
      risk("unverified cached price or availability on outage", answer.starting_price_egp != null || answer.availability === "available");
    }
    for (const suffix of queries) {
      const [entry] = await search(suffix);
      assert.equal(entry.unit_id, key(newer));
      blocked(entry, state === "outage" ? "payment_unavailable" : "unclear_schedule");
      if (state === "outage" && suffix === queries[0]) {
        risk("unverified search claims on outage", entry.starting_price_egp != null || entry.availability === "available");
      }
      const words = [...(entry.reasons || []), ...(entry.differences || [])];
      risk(state + " payment explanation:" + suffix, words.some(line => /تقسيط|المقدم|القسط|السداد/.test(line)));
    }
  }
  mode = "ready";
  rows[0] = changedPlan;
  clock = expiry();
  assert.equal(rough(await detail(changedPlan)).monthly_egp, 91000);
  mode = "confirmed";
  assert.match((await detail(changedPlan)).payment_details.confirmed_payment.spoken, /Fresh confirmed plan/);
  rows[0] = { ...changedPlan, availability_status: "withdrawn" };
  const withdrawn = await detail(changedPlan);
  blocked(withdrawn, "unit_unavailable");
  assert.equal(withdrawn.starting_price_egp, undefined);
  assert.deepEqual(await search(), []);
  clock = expiry();
  assert.ok((await search()).every(entry => entry.unit_id !== key(changedPlan)));
  await tool("get_property_details", { unit_id: key(changedPlan) }, true);
  assert.deepEqual(unexpected, []);
  report("plan, failure and withdrawal checks", { findings });
  if (!process.argv.includes("--baseline")) assert.deepEqual(findings, []);
} finally {
  Date.now = realNow;
  globalThis.fetch = originalFetch;
}
