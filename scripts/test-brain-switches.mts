// The cash discount and the price list reach Sara and WhatsApp only after they pass the simulator: with the switches off
// (the default) the MCP answers exactly as before; with them on, each adds one field or one tool.
import assert from "node:assert/strict";

const PROJECT = "11111111-1111-4111-8111-111111111111", UNIT = "22222222-2222-4222-8222-222222222222";
const row = (id: string, price: number, name = "Test Villas", project = PROJECT) => ({
  id, project_id: project, project_name: name, developer: "D", location: "New Cairo", unit_type: "Villa", bedrooms_text: "4", area_sqm: 300,
  starting_price: price, down_payment_text: "10%", installments_text: "8 years", delivery_text: "2 years", finishing: "Core & Shell", availability_status: "available",
  description: "", image_url: "", gallery_urls: "", brochure_url: "", video_url: "", last_updated_at: "2026-12-20T00:00:00Z",
  projects: { slug: name.toLowerCase().replace(" ", "-"), name, merged_into: null },
});
const asked: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input);
  asked.push(url);
  const answer = url.includes("payment_plans") && url.includes("id=in.") ? [{ id: UNIT, payment_plans: [{ kind: "cash", discount_pct: 35, price: 11_245_000 }] }]
    : url.includes("sales_facts_public") ? []
      : /\/units\?/.test(url) ? (/offset=[1-9]/.test(url) ? [] : [row(UNIT, 17_300_000), row("33333333-3333-4333-8333-333333333333", 40_000_000, "Other Villas", "44444444-4444-4444-8444-444444444444")])
        : [];
  return new Response(JSON.stringify(answer), { headers: { "content-type": "application/json", "content-range": "0-1/2" } });
}) as typeof fetch;
process.env.AGENT_USAGE_LOGGING = "off";
delete process.env.BRAIN_CASH_DISCOUNT;
delete process.env.BRAIN_PRICE_LIST;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const { default: mcp } = await import("../netlify/functions/mcp.js");
const rpc = async (method: string, params: unknown = {}) => {
  const response = await mcp(new Request("https://tycoons-inv.com/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }));
  return (await response.json()).result;
};
const call = (name: string, args: unknown) => rpc("tools/call", { name, arguments: args });
const tools = async () => (await rpc("tools/list")).tools.map((tool: { name: string }) => tool.name) as string[];

const before = (await call("search_properties", { query: "فيلا في التجمع" })).structuredContent;
assert.equal(before.results.length, 2, JSON.stringify(before).slice(0, 300));
assert.ok(!JSON.stringify(before).includes("cash_discount") && !JSON.stringify(before).includes("offer_limits"));
assert.ok(!(await tools()).includes("get_area_prices"));
assert.equal((await call("get_area_prices", { area: "التجمع", unit_type: "فيلا" })).isError, true, "off = no such tool");
assert.ok(!asked.some((url) => url.includes("sales_facts_public")), "off = not one extra request");

process.env.BRAIN_CASH_DISCOUNT = "on";
process.env.BRAIN_PRICE_LIST = "on";
const after = (await call("search_properties", { query: "فيلا في التجمع" })).structuredContent;
const unit = after.results.find((item: { starting_price_egp: number }) => item.starting_price_egp === 17_300_000);
assert.equal(unit.payment_details.cash_discount.spoken, "خصم الكاش 35%، يعني الوحدة كاش بـ 11,245,000 جنيه.");
assert.deepEqual(unit.offer_limits, { may_offer: true, broken: [] });
assert.equal(after.results.find((item: { starting_price_egp: number }) => item.starting_price_egp === 40_000_000).payment_details?.cash_discount, undefined, "a unit nobody gave a cash discount has none");
// Everything else in the answer is what it was.
const strip = (value: typeof after) => JSON.stringify(value.results.map(({ offer_limits: _limits, payment_details: pay, ...rest }: Record<string, unknown>) => { const { cash_discount: _cash, ...others } = (pay ?? {}) as Record<string, unknown>; return { ...rest, payment_details: others }; }));
assert.equal(strip(after), strip(before));

assert.ok((await tools()).includes("get_area_prices"));
const price = (await call("get_area_prices", { area: "التجمع", unit_type: "فيلا", budget_egp: 12_000_000 })).structuredContent;
assert.equal(price.status, "over");
assert.equal(price.low_egp, 17_300_000);
assert.ok(price.spoken.includes("17.3 مليون"));
assert.equal((await call("get_area_prices", { area: "دبي", unit_type: "فيلا" })).isError, true);

console.log("✅ brain switches: off changes nothing, on adds the cash discount, the limits and the price list");
