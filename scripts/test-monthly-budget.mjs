// Offline regression. Run with: node --import tsx scripts/test-monthly-budget.mjs
import assert from "node:assert/strict";
import { applyMonthlyChecks, parseSearchQuery, searchInventory } from "../src/lib/propertySearch.ts";

for (const request of [
  "قسط شهري تحت 100000", "قسط شهري ١٠٠ ألف", "قسط 100 ألف شهريا", "قسط 100 ألف في الشهر",
  "monthly installment under 100,000 EGP", "100k per month", "monthly 100k", "١٠٠٬٠٠٠ جنيه شهريا",
]) {
  const parsed = parseSearchQuery(request);
  assert.equal(parsed.monthlyInstallmentMax, 100000, request);
  assert.equal(parsed.budgetMax, null, request);
  assert.deepEqual(parsed.freeTokens, [], request);
}
const combined = parseSearchQuery("شقة تحت 12 مليون ومقدم 700 ألف وقسط شهري 100 ألف");
assert.equal(combined.budgetMax, 12000000);
assert.equal(combined.downPaymentCashMax, 700000);
assert.equal(combined.monthlyInstallmentMax, 100000);
assert.equal(parseSearchQuery("monthly 8 years").monthlyInstallmentMax, null);
const row = {
  project_name: "Sample Gardens", project_id: "one", developer: "Example", location: "New Cairo", unit_type: "Apartment",
  area_sqm: 120, bedrooms_text: "2", availability_status: "available", starting_price: 10550000,
  down_payment_text: "5% + 5% after 3 months", installments_text: "8 years", delivery_text: "2029", images: [],
};
const first = { ...row, id: "11111111-1111-4111-8111-111111111111" };
const second = { ...row, id: "22222222-2222-4222-8222-222222222222", project_name: "Sample Park", project_id: "two",
  starting_price: 10542560, down_payment_text: "5%" };
const annual = { ...row, id: "33333333-3333-4333-8333-333333333333", project_name: "Sample Grove", project_id: "three",
  installments_text: "8 years + annual payment", starting_price: 9500000 };
const units = [annual, second, first];
const monthly = "شقة قسط شهري 100 ألف ومقدم 700 ألف";
const alternatePlan = { ...second, project_name: first.project_name, project_id: first.project_id };
const sameProject = searchInventory([first, alternatePlan], monthly);
assert.equal(sameProject.alternatives.length, 2);
assert.deepEqual(applyMonthlyChecks(sameProject, new Map([[first, 99000], [alternatePlan, 104000]])).exact.map(x => x.unit), [first]);
const shortlist = searchInventory(units, monthly);
assert.equal(shortlist.totalExact, 0);
const verified = applyMonthlyChecks(shortlist, new Map([[first, 99000], [second, 104000]]));
assert.deepEqual(verified.exact.map(item => item.unit), [first]);
assert.equal(verified.totalAlternatives, 2);
assert.equal(applyMonthlyChecks(verified, new Map()).totalExact, 0);

// Exercise the handler in both configurations. A server without the bounded
// estimate API must never turn a cached deposit into a monthly match.
const original = globalThis.fetch;
const unexpected = [];
const logs = [];
let handler;
const window = { price_settled: true, phase_unknown: false, base: [], offers: [] };
let mode = "normal", reads = 0;
// All calls below are intercepted. Capture the would-be usage row locally.
process.env.AGENT_USAGE_LOGGING = "on";
process.env.SUPABASE_SERVICE_ROLE_KEY = "offline-test";
process.env.VITE_SUPABASE_URL = "https://database.invalid";
globalThis.fetch = async (input, init = {}) => {
  if(input === "/mcp") return handler(new Request("https://site.invalid/mcp",init), {});
  const { pathname } = new URL(input);
  if(pathname === "/rest/v1/agent_tool_calls"){
    logs.push(JSON.parse(init.body));return new Response(null,{status:201});
  }
  if (pathname === "/rest/v1/units") return Response.json(units);
  if (["/rest/v1/projects", "/rest/v1/wa_project_updates"].includes(pathname)) return Response.json([]);
  if (pathname === "/rest/v1/rpc/unit_payment_now") return Response.json(window);
  if (pathname !== "/rest/v1/rpc/unit_rough_monthly") {
    unexpected.push(pathname);
    throw Error("Unexpected offline request");
  }
  reads++;
  const item = units.find(unit => unit.id === JSON.parse(init.body).p_unit);
  const inputs = { price: item.starting_price, down_payment: item.down_payment_text, installments: item.installments_text };
  const blocked = { status: "no_estimate", spoken: null, monthly_egp: null, inputs, price_evidence:{source_type:"developer",source_date:"2025-01-01",confirmed_at:"2025-01-02"}, payment_window: window };
  if (item === annual) return Response.json({ ...blocked, reason: "unclear_schedule" });
  if (mode === "changed" && item === first) inputs.price += 10000;
  if (mode === "withdrawn" && item === first) return Response.json({ ...blocked, reason: "unit_unavailable", payment_window: null });
  const monthly_egp = item === first ? 99000 : 104000;
  return Response.json({ status: "ok", reason: null, monthly_egp, spoken: "Fixture " + monthly_egp, inputs, price_evidence:{source_type:"developer",source_date:"2025-01-01",confirmed_at:"2025-01-02"}, payment_window: window });
};
try {
  ({ default: handler } = await import("../netlify/functions/mcp.js"));
  const { inventoryUnitId } = await import("../src/lib/inventory.ts");
  async function request(query, limit) {
    const res = await handler(new Request("https://site.invalid/mcp", {
      method: "POST", headers: { "Content-Type": "application/json", "MCP-Protocol-Version": "2025-11-25" },
      body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "tools/call", params: { name: "search_properties", arguments: { query, limit } } }),
    }));
    const { result } = await res.json();
    assert.equal(result?.isError, false, result?.content?.[0]?.text);
    return result.structuredContent;
  }
  const best = await request(monthly, 1);
  if (reads) {
    assert.equal(reads, 3);
    assert.equal(best.exact_count, 1);
    assert.equal(best.returned_count, 1);
    assert.equal(best.results[0].unit_id, inventoryUnitId(first));
    assert.equal(best.results[0].payment_details.rough_monthly.monthly_egp, 99000);
    for (const state of ["changed", "withdrawn"]) {
      mode = state;
      const next = await request(monthly, 8);
      assert.equal(next.exact_count, 0);
      assert.equal(next.returned_count, 2);
      assert.ok(next.results.every(entry => entry.match === "alternative" && entry.unit_id !== inventoryUnitId(first)));
    }
    mode = "normal";
    assert.equal((await request("شقة قسط شهري 100 ألف ومقدم 500 ألف", 8)).exact_count, 0);
    assert.equal((await request("شقة قسط شهري 104 ألف", 8)).exact_count, 2);
    const browser = new Map();
    globalThis.document={modelContext:{provideContext({tools}){for(const tool of tools)browser.set(tool.name,tool.execute)}}};
    const {registerWebMcpTools}=await import("../src/lib/webmcp.ts");
    await registerWebMcpTools();
    let parity=0;
    for(const state of ["normal","changed","withdrawn"]){
      mode=state;
      const before=reads,count=logs.length;
      const direct=await request(monthly,8);
      assert.equal(reads-before,3);
      const indirect=await browser.get("search_properties")({query:monthly,limit:8});
      assert.equal(reads-before,6);
      assert.deepEqual(indirect.results.map(({unit_id,match,payment_details})=>[unit_id,match,JSON.parse(JSON.stringify(payment_details))]),
        direct.results.map(({unit_id,match,payment_details})=>[unit_id,match,JSON.parse(JSON.stringify({
          confirmed_payment:payment_details?.confirmed_payment,rough_monthly:payment_details?.rough_monthly}))]));
      assert.equal(indirect.exact_count,direct.exact_count);
      assert.ok(indirect.results.every(row=>!Object.hasOwn(row,"down_payment")&&!Object.hasOwn(row,"installments")&&!Object.hasOwn(row,"project_expert")));
      assert.equal(logs.length,count+2);
      assert.deepEqual(logs.slice(count).map(({channel,query})=>[channel,query]),[["mcp",null],["webmcp",null]]);
      parity++;
    }
    mode="normal";
    const start=reads;
    const clarification=await browser.get("search_properties")({query:"شقة 38m"});
    assert.ok(clarification.clarification);assert.deepEqual(clarification.results,[]);assert.equal(reads,start);
    const beforePrivate=logs.length;
    for(const query of [monthly+" ٠١٠١٢٣٤٥٦٧٨",monthly+" fixture@example.invalid"]){
      await assert.rejects(browser.get("search_properties")({query}),/contact details/);
    }
    assert.equal(logs.length,beforePrivate);assert.equal(reads,start);
    console.log("Monthly budget: estimates, limit after ranking, repricing, withdrawal, annual block and deposit constraints passed");
    console.log({monthlyBrowserParity:parity,redactedUsageRows:parity*2,clarificationQueries:1,privateQueriesBlocked:2});
  } else {
    assert.equal(best.exact_count, 0);
    assert.equal(best.results[0]?.match, "alternative");
    console.log("Monthly budget: parser, identity, ranking and legacy server fallback passed");
  }
  assert.deepEqual(unexpected, []);
} finally {
  globalThis.fetch = original;
}
