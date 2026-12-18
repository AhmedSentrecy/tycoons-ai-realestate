// Offline. Run with node --import tsx scripts/test-mcp-revision.mjs.
import assert from "node:assert/strict";
import buildRevision from "../netlify/site-revision.cjs";

process.env.AGENT_USAGE_LOGGING = "off";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
const unit = {
  id: "11111111-1111-4111-8111-111111111111", project_name: "Demo", unit_type: "Apartment",
  developer: "Fixture", starting_price: 1234567, availability_status: "available",
};
const unexpected = [];
globalThis.fetch = async input => {
  const { pathname } = new URL(input);
  if (pathname === "/rest/v1/units") return Response.json([unit]);
  if (pathname === "/rest/v1/projects") return Response.json([]);
  unexpected.push(pathname);
  throw new Error("Unexpected offline request");
};
const { default: mcp } = await import("../netlify/functions/mcp.js");
const { inventoryUnitId } = await import("../src/lib/inventory.ts");
const header = "X-Tycoons-Site-Revision";
const sha = "1234567890abcdef1234567890abcdef12345678";
const spoof = "b".repeat(40);
async function call(name, args, expected, error = false) {
  const response = await mcp(new Request("https://site.invalid/mcp", {
    method: "POST", headers: { "content-type": "application/json", [header]: spoof },
    body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "tools/call",
      params: { name, arguments: args, _meta: { revision: spoof } } }),
  }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get(header), expected);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  const { result } = await response.json();
  assert.equal(result.isError, error);
  for (const value of [spoof, sha, buildRevision].filter(Boolean)) {
    assert.ok(!JSON.stringify(result).includes(value));
  }
  return result;
}

const search = { query: "Demo apartment" };
const details = { unit_id: inventoryUnitId(unit) };
process.env.COMMIT_REF = sha;
const valid = buildRevision || sha;
const original = await call("search_properties", search, valid);
assert.equal(original.structuredContent.results[0].unit_id, details.unit_id);
await call("get_property_details", details, valid);
await call("get_property_details", {}, valid, true);
await call("get_inventory_summary", {}, null);
for (const ref of [undefined, "", "0".repeat(40), sha.toUpperCase(), sha.slice(0, 7), "g".repeat(40), sha + "\n", " " + sha]) {
  if (ref === undefined) delete process.env.COMMIT_REF;
  else process.env.COMMIT_REF = ref;
  assert.deepEqual(await call("search_properties", search, buildRevision || null), original);
  await call("get_property_details", details, buildRevision || null);
}
assert.deepEqual(unexpected, []);
console.log("MCP revision header: search, details, tool errors, missing/invalid SHA, spoofing and payload checks passed");
