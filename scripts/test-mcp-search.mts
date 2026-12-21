import assert from "node:assert/strict";
import test from "node:test";
import mcp from "../netlify/functions/mcp.js";
import windowFetch from "../netlify/functions/_payment-window-fetch.cjs";
import { loadInventory } from "../src/lib/inventory.ts";
import showcase from "../content/project-showcase.json";
import { paymentDetailsFor, applyVerifiedPlanMatch, withPaymentDetails } from "../netlify/functions/_payment-details.js";
import windowText from "../netlify/functions/_payment-window.cjs";
import { searchInventory } from "../src/lib/propertySearch.ts";
import type { InventoryUnit } from "../src/lib/inventory.ts";

test("deposit and years must belong to one confirmed plan", () => {
  const entry = { match: "exact", reasons: [], differences: [], starting_price_egp: 1000000 };
  const base = { method: "installments", years: 8, down_payment_pct: 5 };
  const offer = { method: "installments", years: 10, down_payment_pct: 10 };
  const criteria = { installmentsYearsMin: 10, downPaymentMax: 5 };
  assert.equal(applyVerifiedPlanMatch(entry, [base, offer], criteria).match, "alternative");
  assert.equal(applyVerifiedPlanMatch(entry, [], criteria).match, "alternative");
  assert.equal(applyVerifiedPlanMatch(entry, [{ ...base, years: 10 }], criteria).match, "exact");
});

test("without a confirmed window, payment filters keep the unit text match", async () => {
  const unit = {
    project_name: "Project 0", unit_type: "Apartment", starting_price: 1000000,
    installments_text: "8 years", down_payment_text: "5%",
  } as InventoryUnit;
  const result = searchInventory([unit], "Project 0 apartment مقدم 5% تقسيط 8 سنة");
  assert.equal(result.totalExact, 1);
  const entry = { unit_id: "u", match: "exact", reasons: result.exact[0].matchReasons, differences: [] };
  const [checked] = await withPaymentDetails([entry], new Map([["u", unit]]), result.criteria);
  assert.equal(checked.match, "exact");
  assert.deepEqual(checked.reasons, entry.reasons);
});

test("cancelled and expired offers disappear while the active one stays", () => {
  const plan = { method: "installments", spoken: "base", years: 8, down_payment_pct: 5 };
  const offer = { ...plan, valid_until: "2026-12-31", spoken: "active" };
  const win = windowText.publicWindow({ base: [plan], offers: [
    { ...offer, status: "cancelled" }, { ...offer, valid_until: "2026-12-19" }, offer,
  ] });
  const visible = windowText.windowLines(win, new Date("2026-12-20T10:00:00Z"));
  assert.equal(visible.offers.length, 1);
  assert.equal(visible.offers[0].text, "active");
});

test("an Aliva unit keeps its live showcase offer without a confirmed window", async () => {
  const unit = { project_slug: "mountain-view-aliva--mountain-view" } as const;
  const details = await paymentDetailsFor(unit, Date.parse("2026-12-20T12:00:00Z"));
  assert.equal(details.current_offer.kind, "confirmed_offer");
  assert.equal(details.current_offer.title, showcase.projects[unit.project_slug].offer.title);
});

test("yesterday's valid_until hides an offer even within the five-minute cache", async () => {
  const project_slug = "mountain-view-aliva--mountain-view" as const;
  const project = showcase.projects[project_slug];
  const original = project.offer;
  try {
    Object.assign(project, { offer: { ...original, valid_until: "2026-12-21" } });
    const before = await paymentDetailsFor({ project_slug }, Date.parse("2026-12-21T21:59:00Z"));
    const after = await paymentDetailsFor({ project_slug }, Date.parse("2026-12-21T22:01:00Z"));
    assert.ok(before.current_offer);
    assert.equal(after?.current_offer, undefined);
  } finally {
    project.offer = original;
  }
});

for (const [query, confirmedYears, delta] of [
  ["D2N office مقدم 5% تقسيط 16 سنة", 16, 8],
  ["D2N office مقدم 5% تقسيط 8 سنة", 6, -10],
  ["D2N office", 16, 0],
] as const) {
  test(`search_properties adjusts only returned payment labels for ${query}`, async t => {
    // More layouts than the response limit, so counting just the shortlist fails.
    const rows = Array.from({ length: 12 }, (_, i) => ({
      id: String(i), project_name: "D2N", unit_type: "Office", bedrooms_text: String(i),
      starting_price: 1000000 + i, down_payment_text: "5%", installments_text: "8 years",
    }));
    t.mock.method(globalThis, "fetch", async url => Response.json(String(url).includes("/units?") ? rows : []));
    t.mock.method(windowFetch, "fetchMonthlySnapshots", async (ids: string[]) => new Map(ids.map(id => [id, {
      inputs: { price: rows[Number(id)].starting_price },
      payment_window: { base: [{ method: "installments", down_payment_pct: 5, years: confirmedYears, spoken: "Confirmed" }] },
    }])));
    const baseline = searchInventory(await loadInventory(true), query);
    const response = await mcp(new Request("https://tycoons-inv.com/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
        params: { name: "search_properties", arguments: { query, limit: 10 } } }),
    }));
    const { result } = await response.json();
    assert.equal(result.isError, false, result.content[0].text);
    const data = result.structuredContent;
    assert.equal(data.results.length, delta === 8 ? 8 : 10);
    assert.ok(data.results.every(row => row.match === (delta < 0 ? "alternative" : "exact")));
    assert.equal(data.exact_count, baseline.totalExact + delta);
    assert.equal(data.alternative_count, baseline.totalAlternatives - delta);
    assert.equal(Boolean(data.payment_note), delta !== 0);
  });
}

test("a confirmed plan follows the current price, even within the inventory cache", async t => {
  const row = { id: "1", project_name: "D2N", unit_type: "Office", starting_price: 1000000 };
  t.mock.method(globalThis, "fetch", async url => Response.json(String(url).includes("/units?") ? [row] : []));
  let price = row.starting_price;
  const live = () => ({
    inputs: { price }, reason: "confirmed_payment",
    payment_window: { base: [{ method: "installments", spoken: "confirmed terms" }] },
  });
  t.mock.method(windowFetch, "fetchMonthlySnapshot", async () => live());
  t.mock.method(windowFetch, "fetchMonthlySnapshots", async (ids: string[]) => new Map(ids.map(id => [id, live()])));
  await loadInventory(true);
  async function call(name: string, args: object) {
    const response = await mcp(new Request("https://offline.invalid/mcp", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    }));
    const { result } = await response.json();
    assert.equal(result.isError, false);
    return result.structuredContent;
  }
  const search = () => call("search_properties", { query: "D2N office" });
  const [first] = (await search()).results;
  const { unit_id } = first;
  const details = () => call("get_property_details", { unit_id });
  assert.ok(first.payment_details.confirmed_payment);
  const before = await details();
  assert.ok(before.property.payment_details.confirmed_payment);
  price += 100000;
  const blocked = await details();
  assert.deepEqual(blocked.property, { unit_id, payment_details: { rough_monthly: {
    status: "no_estimate", reason: "inventory_changed", monthly_egp: null, spoken: null,
  } } });
  assert.match(blocked.notice, /search_properties/);
  const filtered = await search();
  assert.deepEqual(filtered.results, []);
  assert.equal(filtered.exact_count + filtered.alternative_count, 0);
  price = row.starting_price;
  assert.deepEqual(await details(), before);
});

test("one search asks the database once for all its units", async t => {
  const id = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-111111111111`;
  const ids = [id(1), id(2), id(3)];
  const before = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "offline-test";
  t.after(() => { if (before === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = before; });
  t.mock.method(console, "warn", () => {});
  const calls: string[] = [];
  const api = (many: () => Response) => async (url: string, init: { body: string }) => {
    const rpc = String(url).split("/rpc/")[1];
    calls.push(rpc);
    return rpc === "units_rough_monthly" ? many() : Response.json({ unit: JSON.parse(init.body).p_unit });
  };

  const all = () => Response.json(Object.fromEntries(ids.map(unit => [unit, { unit }])));
  const found = await windowFetch.fetchMonthlySnapshots([...ids, ids[0], "", undefined, "x' or 1=1"], api(all) as never);
  assert.deepEqual([...found], ids.map(unit => [unit, { unit }]));
  assert.deepEqual(calls, ["units_rough_monthly"]);

  // Before the function exists in the database, units are asked one by one, with the same answer.
  calls.length = 0;
  const single = await windowFetch.fetchMonthlySnapshots(ids, api(() => new Response("", { status: 404 })) as never);
  assert.deepEqual(new Map([...single].sort()), found);
  assert.deepEqual(calls.sort(), ["unit_rough_monthly", "unit_rough_monthly", "unit_rough_monthly", "units_rough_monthly"]);

  // A busy database is asked once more, never once per unit.
  calls.length = 0;
  const busy = await windowFetch.fetchMonthlySnapshots(ids, api(() => new Response("", { status: 503 })) as never);
  assert.equal(busy.size, 0);
  assert.deepEqual(calls, ["units_rough_monthly", "units_rough_monthly"]);
});
