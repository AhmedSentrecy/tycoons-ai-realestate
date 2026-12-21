// Offline integration: real Website MCP + local unit_rough_monthly SQL.
// Only the inventory, existing payment window and HTTP transport are fixtures.
import assert from "node:assert/strict";
import { openLocalDb } from "./test-rough-db.mjs";

const empty = { price_settled: true, phase_unknown: false, base: [], offers: [] };
const iCity = {
  id: "11111111-1111-4111-8111-111111111111", project_id: "city", project_name: "Mountain View iCity New Cairo",
  developer: "Mountain View", location: "New Cairo", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 120,
  availability_status: "available", starting_price: 10550000, down_payment_text: "5% + 5% after 3 months", installments_text: "8 years",
};
const single = { ...iCity, id: "22222222-2222-4222-8222-222222222222", bedrooms_text: "2 bedrooms", starting_price: 10542560, down_payment_text: "5%" };
const missing = { ...iCity, id: "33333333-3333-4333-8333-333333333333", bedrooms_text: "1", installments_text: null };
const illume = {
  ...iCity, id: "44444444-4444-4444-8444-444444444444", project_id: "illume", project_name: "Illume Residence",
  developer: "Test", unit_type: "Studio", bedrooms_text: "1", starting_price: 2679110, installments_text: "10 years",
};
const installment = {
  method: "installments", plan_id: 41, down_payment_pct: 5, years: 10,
  spoken: "المقدم 5%، وبعد 3 شهور 5%، والباقي أقساط متساوية على 10 سنين، والقسط حوالي 20 ألف في الشهر",
};
const inventory = [iCity, single, missing, illume];
const expected = {
  status: "ok", reason: null, monthly_egp: 99000,
  spoken: "حوالي 99 ألف في الشهر تقريباً لو الأقساط متساوية، ودي هنظبطها مع بعض بالظبط في الميتنج",
};
const blocked = (reason) => ({ status: "no_estimate", reason, monthly_egp: null, spoken: null });

const db = await openLocalDb();
const realFetch = globalThis.fetch;
const unexpected = [];
let slowId;
let timeouts = 0;
const pendingProjects = new Set();
const concurrentUnits = new Set();
try {
  for (const unit of inventory) {
    await db.query(
      `insert into public.units(id, availability_status, starting_price, down_payment_text, installments_text, win)
       values ($1, $2, $3, $4, $5, $6::jsonb)`,
      [unit.id, unit.availability_status, unit.starting_price, unit.down_payment_text, unit.installments_text,
        JSON.stringify(unit === illume ? { ...empty, base: [installment] } : empty)],
    );
  }
  process.env.AGENT_USAGE_LOGGING = "off";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "offline-test";
  process.env.VITE_SUPABASE_URL = "https://database.invalid";
  globalThis.fetch = async (input, init = {}) => {
    const { pathname } = new URL(input);
    if (pathname === "/rest/v1/units") return Response.json(inventory);
    if (pathname === "/rest/v1/projects") {
      const project = new URL(input).searchParams.get("id").slice(3);
      pendingProjects.add(project);
      await new Promise(resolve => setImmediate(resolve));
      pendingProjects.delete(project);
      return Response.json([{ down_payment_text: "15%", installments_text: "16 years" }]);
    }
    if (pathname === "/rest/v1/wa_project_updates") return Response.json([]);
    if (pathname !== "/rest/v1/rpc/unit_rough_monthly" || init.method !== "POST") {
      unexpected.push(pathname);
      throw new Error("Unexpected HTTP request in offline test");
    }
    const { p_unit } = JSON.parse(init.body);
    if (pendingProjects.has(inventory.find(row => row.id === p_unit)?.project_id)) concurrentUnits.add(p_unit);
    if (p_unit === slowId) {
      return new Promise((_, reject) => {
        init.signal.addEventListener("abort", () => {
          if (init.signal.reason.name === "TimeoutError") timeouts++;
          reject(init.signal.reason);
        }, { once: true });
      });
    }
    const { rows } = await db.query("select public.unit_rough_monthly($1::uuid) as payment", [p_unit]);
    return Response.json(rows[0].payment);
  };
  const { default: mcp } = await import("../netlify/functions/mcp.js");
  const { inventoryUnitId } = await import("../src/lib/inventory.ts");
  const { withConfirmedPayment } = await import("../netlify/functions/_payment-details.js");
  async function tool(name, args) {
    const response = await mcp(new Request("https://site.invalid/mcp", {
      method: "POST", headers: { "Content-Type": "application/json", "MCP-Protocol-Version": "2025-11-25" },
      body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "tools/call", params: { name, arguments: args } }),
    }));
    assert.equal(response.status, 200);
    const { result } = await response.json();
    assert.equal(result?.isError, false, result?.content?.[0]?.text);
    assert.doesNotMatch(result.content[0].text, /"(payment_window|inputs|plan_id)"\s*:/);
    return result.structuredContent;
  }
  async function details(unit) {
    const unit_id = inventoryUnitId(unit);
    const { property } = await tool("get_property_details", { unit_id });
    assert.equal(property.unit_id, unit_id);
    return property.payment_details;
  }

  assert.deepEqual((await details(iCity)).rough_monthly, expected);
  assert.deepEqual((await details(single)).rough_monthly, {
    status: "ok", reason: null, monthly_egp: 104000,
    spoken: "حوالي 104 ألف في الشهر تقريباً لو الأقساط متساوية، ودي هنظبطها مع بعض بالظبط في الميتنج",
  });
  assert.deepEqual((await details(missing)).rough_monthly, blocked("missing_years"));
  const confirmed = await details(illume);
  assert.deepEqual(confirmed.rough_monthly, blocked("confirmed_payment"));
  assert.equal(confirmed.confirmed_payment.spoken, installment.spoken + ".");
  console.log("get_property_details: iCity two deposits = 99000, single 5% = 104000 (both exact text), missing years blocked, Illume confirmed");

  // A changed price in the database must not back the old cached inventory entry.
  await db.query("update public.units set starting_price = starting_price + 100000 where id = $1", [iCity.id]);
  assert.deepEqual((await details(iCity)).rough_monthly, blocked("inventory_changed"));
  await db.query("update public.units set starting_price = $1 where id = $2", [iCity.starting_price, iCity.id]);

  // A confirmed plan is also price-specific. A cached listing must not reuse it.
  await db.query("update public.units set starting_price = starting_price + 100000 where id = $1", [illume.id]);
  const previousPrice = await tool("get_property_details", { unit_id: inventoryUnitId(illume) });
  assert.deepEqual(previousPrice.property.payment_details.rough_monthly, blocked("inventory_changed"));
  assert.equal(previousPrice.property.payment_details.confirmed_payment, undefined);
  assert.equal(previousPrice.property.starting_price_egp, undefined);
  assert.equal(previousPrice.property.down_payment, undefined);
  assert.match(previousPrice.notice, /search_properties/);
  const pending = await tool("search_properties", { query: "Illume Residence studio", limit: 5 });
  assert.ok(!pending.results.some(item => item.unit_id === inventoryUnitId(illume)));
  await db.query("update public.units set starting_price = $1 where id = $2", [illume.starting_price, illume.id]);
  assert.deepEqual(await details(illume), confirmed);
  await db.query("update public.units set availability_status = 'withdrawn' where id = $1", [illume.id]);
  const withdrawn = await tool("get_property_details", { unit_id: inventoryUnitId(illume) });
  assert.deepEqual(withdrawn.property.payment_details.rough_monthly, blocked("unit_unavailable"));
  assert.equal(withdrawn.property.starting_price_egp, undefined);
  assert.equal(withdrawn.property.payment_details.confirmed_payment, undefined);
  await db.query("update public.units set availability_status = 'available' where id = $1", [illume.id]);
  console.log("MCP: cached confirmed price change + withdrawal blocked, matching snapshot restored");

  // A cash option listed first must not supply the installment plan's years or deposit.
  const cash = { method: "cash", down_payment_pct: 100, spoken: "دفع كاش", first_payment_spoken: "cash deposit" };
  const deposit = "أول دفعة حوالي 134 ألف جنيه على سعر الوحدة";
  await db.query("update public.units set win = $1::jsonb where id = $2",
    [JSON.stringify({ ...empty, base: [cash, { ...installment, first_payment_spoken: deposit }] }), illume.id]);
  const mixed = await details(illume);
  assert.equal(mixed.confirmed_payment.first_payment_amount, deposit);
  assert.equal(mixed.latest_updates[0].installments, "10 years");
  assert.equal(mixed.latest_updates[0].down_payment, "5%");
  assert.deepEqual(mixed.rough_monthly, blocked("confirmed_payment"));
  const stale = { payment_details: { confirmed_payment: { spoken: "stale" }, rough_monthly: expected } };
  const replaced = await withConfirmedPayment(stale, illume);
  assert.deepEqual(replaced.payment_details.confirmed_payment, mixed.confirmed_payment);
  assert.deepEqual(replaced.payment_details.rough_monthly, blocked("confirmed_payment"));
  const unconfirmed = await withConfirmedPayment(stale, iCity);
  assert.equal(unconfirmed.payment_details.confirmed_payment, undefined);
  assert.deepEqual(unconfirmed.payment_details.rough_monthly, expected);
  console.log("MCP: price mismatch blocked, cash-first and stale payment checks passed");

  // Search must agree with details. A missing installment deposit must never
  // fall back to the cash amount, regardless of the order in the window.
  for (const expectedDeposit of [deposit, undefined]) {
    const plan = { ...installment, first_payment_spoken: expectedDeposit };
    for (const base of [[cash, plan], [plan, cash]]) {
      await db.query("update public.units set win = $1::jsonb where id = $2",
        [JSON.stringify({ ...empty, base }), illume.id]);
      const { results } = await tool("search_properties", { query: "Illume Residence studio", limit: 5 });
      const match = results.find(row => row.unit_id === inventoryUnitId(illume));
      assert.ok(match, "the mixed-plan unit must remain searchable");
      for (const payment of [match.payment_details, await details(illume)]) {
        assert.equal(payment.confirmed_payment.first_payment_amount, expectedDeposit);
        assert.equal(payment.latest_updates[0].down_payment, "5%");
        assert.equal(payment.latest_updates[0].installments, "10 years");
        assert.deepEqual(payment.rough_monthly, blocked("confirmed_payment"));
      }
    }
  }
  console.log("Search and details: both plan orders passed with and without an installment deposit");

  // Exercise the actual concurrent search, including both AbortSignal timeouts.
  slowId = single.id;
  let timer;
  try {
    const { results } = await Promise.race([
      tool("search_properties", { query: iCity.project_name, limit: 10 }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Search stalled")), 6000); }),
    ]);
    const find = (unit) => results.find((result) => result.unit_id === inventoryUnitId(unit));
    assert.equal(timeouts, 2, "the slow unit must time out on the initial request and retry");
    assert.ok(find(single), "the slow unit stays in the search results");
    assert.deepEqual(find(single).payment_details.rough_monthly, blocked("payment_unavailable"));
    assert.equal(find(single).payment_details.project_plan, undefined);
    assert.equal(find(single).down_payment, undefined);
    assert.equal(find(single).installments, undefined);
    assert.deepEqual(find(iCity).payment_details.rough_monthly, expected);
  } finally {
    clearTimeout(timer);
  }
  slowId = undefined;
  assert.equal((await details(single)).rough_monthly.monthly_egp, 104000, "next lookup must use fresh terms");
  assert.ok(concurrentUnits.has(iCity.id), "unit lookup must start before project metadata resolves");
  assert.deepEqual(unexpected, []);
  console.log("search_properties: slow unit timed out twice, independent iCity estimate = 99000");
} finally {
  globalThis.fetch = realFetch;
  await db.close();
}
