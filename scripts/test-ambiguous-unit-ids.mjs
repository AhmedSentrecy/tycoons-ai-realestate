// Offline regression for public IDs shared by distinct inventory rows.
// Run with node --import tsx scripts/test-ambiguous-unit-ids.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const owner = randomUUID();
process.env.WAR_ROOM_MCP_KEYS = JSON.stringify({ [owner]: "owner" });
process.env.SUPABASE_SERVICE_ROLE_KEY = "offline-test";
process.env.AGENT_USAGE_LOGGING = "off";
const a = {
  id: randomUUID(), project_id: "demo", project_name: "Demo", developer: "Fixture",
  location: "New Cairo", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 120,
  starting_price: 10000000, availability_status: "available", phase: "Alpha",
  delivery_text: "2028", down_payment_text: "5%", installments_text: "8 years",
};
const b = {
  ...a, id: randomUUID(), phase: "Beta", delivery_text: "2031",
  down_payment_text: "10%", installments_text: "6 years",
};
const safe = { ...a, id: randomUUID(), area_sqm: 130, starting_price: 11000000 };
let rows = [];
const requests = [];
const unexpected = [];
globalThis.fetch = async (input, init = {}) => {
  const { pathname, searchParams } = new URL(input);
  if (pathname === "/rest/v1/units") {
    const start = Number(searchParams.get("offset"));
    const columns = searchParams.get("select").split(",");
    return Response.json(rows.slice(start, start + Number(searchParams.get("limit")))
      .map(row => Object.fromEntries(columns.map(c => [c, row[c]]))));
  }
  if (pathname === "/rest/v1/projects" || pathname === "/rest/v1/wa_project_updates") return Response.json([]);
  if (/^\/rest\/v1\/rpc\/(unit_payment_now|units?_rough_monthly)$/.test(pathname)) {
    const { p_unit, p_units } = JSON.parse(init.body);
    requests.push(...(p_units ?? [p_unit]));
    const snapshotOf = id => ({
      status: "no_estimate", reason: "confirmed_payment", inputs: { price: rows.find(r => r.id === id).starting_price },
      payment_window: {
        price_settled: true, phase_unknown: false, offers: [],
        base: [{ method: "installments", spoken: rows.find(r => r.id === id).phase + " only", years: 8, down_payment_pct: 5 }],
      },
    });
    if (p_units) return Response.json(Object.fromEntries(p_units.map(id => [id, snapshotOf(id)])));
    const snapshot = snapshotOf(p_unit);
    return Response.json(pathname.endsWith("unit_payment_now") ? snapshot.payment_window : snapshot);
  }
  unexpected.push(pathname);
  throw new Error("Unexpected request in offline test");
};

const { inventoryUnitId: key, loadInventory, inventoryFreshness, loadMcpInventory } = await import("../src/lib/inventory.ts");
const { default: mcp } = await import("../netlify/functions/mcp.js");
const { default: warRoom } = await import("../netlify/functions/war-room-mcp.js");
const { registerWebMcpTools } = await import("../src/lib/webmcp.ts");
const browser = new Map();
globalThis.document = { modelContext: { provideContext({ tools }) {
  for (const tool of tools) browser.set(tool.name, tool.execute);
} } };
await registerWebMcpTools();

async function rpc(name, args, handler = mcp) {
  const response = await handler(new Request("https://site.invalid/mcp", {
    method: "POST", headers: { "Content-Type": "application/json", "MCP-Protocol-Version": "2025-11-25" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  }), { params: { key: owner } });
  assert.equal(response.status, 200);
  const { result } = await response.json();
  for (const row of rows) if (row.id) assert.ok(!JSON.stringify(result).includes(row.id));
  if (!result.isError) assert.deepEqual(result.structuredContent, JSON.parse(result.content[0].text));
  return result;
}
async function refresh(next) {
  rows = next;
  requests.length = 0;
  await loadInventory(true);
}

const id = key(a);
assert.equal(id, key(b));
const details = (unit_id = id) => rpc("get_property_details", { unit_id });
const search = { query: "Demo apartment", limit: 1 };
for (const candidates of [[a, b], [b, a], [a, b, { ...a, id: randomUUID() }], [a, a, b, a]]) {
  await refresh([...candidates, safe]);
  const index = await loadMcpInventory();
  assert.equal(inventoryFreshness(index.units).freshness, "fresh");
  assert.equal(index.byId.has(id), false);
  assert.equal(index.ambiguous.size, 1);

  const blocked = (await details()).structuredContent;
  assert.deepEqual(blocked.property, {
    unit_id: id,
    payment_details: { rough_monthly: {
      status: "no_estimate", reason: "ambiguous_unit_id", monthly_egp: null, spoken: null,
    } },
  });
  assert.match(blocked.notice, /search_properties/);
  for (const [name, args] of [
    ["compare_properties", { unit_ids: [key(safe), id] }],
    ["calculate_payment_plan", { unit_id: id, installment_years: 8 }],
    ["create_whatsapp_inquiry", { unit_ids: [id, key(safe)] }],
  ]) {
    const result = await rpc(name, args);
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /Ambiguous unit_id/);
    assert.doesNotMatch(result.content[0].text, /wa\.me|5%|10%|2028|2031/);
    if (name !== "create_whatsapp_inquiry") await assert.rejects(browser.get(name)(args), /Ambiguous unit_id/);
  }
  await assert.rejects(browser.get("get_property_details")({ unit_id: id }), /Ambiguous unit_id/);
  assert.deepEqual(requests, []);
  // Filtering after the cheapest-per-type selection would also hide the safe row.
  for (const result of [
    (await rpc("search_properties", search)).structuredContent,
    (await rpc("search_units", search, warRoom)).structuredContent,
    await browser.get("search_properties")(search),
  ]) {
    assert.deepEqual(result.results.map(row => row.unit_id), [key(safe)]);
    assert.equal(result.exact_count + result.alternative_count, 1);
  }
  assert.deepEqual(requests, [safe.id]);
}

// The last member can be past the previous five-page cutoff.
await refresh([a, ...Array.from({ length: 4999 }, (_, i) => ({
  ...safe, id: randomUUID(), area_sqm: i + 200, starting_price: a.starting_price,
})), b]);
assert.match((await details()).structuredContent.notice, /delivery date/);
await refresh([a, { ...b, delivery_text: a.delivery_text }]);
assert.match((await details()).structuredContent.notice, /project phase/);
await refresh([a, { ...a, id: b.id }]);
assert.doesNotMatch((await details()).structuredContent.notice, /Ask once/);
assert.deepEqual((await rpc("search_properties", { query: "Demo apartment قسط شهري 40000" })).structuredContent.results, []);
await refresh([{ ...a, id: "" }, b]);
assert.equal((await details()).structuredContent.property.payment_details.rough_monthly.reason, "ambiguous_unit_id");

await refresh([a, a]);
assert.match((await details()).structuredContent.property.payment_details.confirmed_payment.spoken, /Alpha only/);
assert.deepEqual(requests, [a.id]);
const moved = { ...b, starting_price: 10100000 };
await refresh([a, moved]);
assert.notEqual(key(moved), id);
assert.match((await details(key(moved))).structuredContent.property.payment_details.confirmed_payment.spoken, /Beta only/);
await refresh([a, b]);
assert.equal((await details(key(moved))).isError, true);
assert.equal((await details()).structuredContent.property.payment_details.rough_monthly.reason, "ambiguous_unit_id");
const priceOnly = await rpc("calculate_payment_plan", { price_egp: 1200000, installment_years: 10 });
assert.equal(priceOnly.structuredContent.average_monthly_commitment_egp, 10000);
assert.deepEqual(requests, []);
assert.deepEqual(unexpected, []);
console.log("MCP, WebMCP and War Room: collisions withheld before ranking and RPC, unique alternatives retained");
console.log("Reversed, three-way, cross-page, same row, missing ID, repricing, clarification and price-only checks passed");
