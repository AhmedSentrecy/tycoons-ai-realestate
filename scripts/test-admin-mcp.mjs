// Admin MCP: protocol, tool list and the payment plan check (no network: tools are not run).
import assert from "node:assert/strict";
import { handleRpc, TOOL_DEFINITIONS } from "../netlify/functions/admin-mcp.js";

const init = await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, "k");
assert.equal(init.status, 200);
assert.equal(init.body.result.protocolVersion, "2025-06-18");
assert.match(init.body.result.instructions, /wait for a clear yes/);

const names = TOOL_DEFINITIONS.map((tool) => tool.name);
for (const name of ["whatsapp_updates_list", "whatsapp_update_apply", "offers_list", "offer_save", "project_details_list", "project_details_save",
  "developer_info_list", "developer_info_save", "payment_plan_list", "payment_plan_save", "change_requests_list", "rebuild_site"]) {
  assert.ok(names.includes(name), `tool ${name}`);
}
for (const tool of TOOL_DEFINITIONS) {
  assert.ok(tool.description.length > 20, `${tool.name} has a description`);
  if (/save|apply|ignore|approve|reject|status|decide|rebuild/.test(tool.name)) assert.match(tool.description, /Ask the user|ask before/i, `${tool.name} asks first`);
}

// payment_plan_save checks the schedule before any call: 10% + 2 × 10% is not 100%.
const realRun = (tool, args) => tool.run(args, "k");
const bad = await handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "payment_plan_save", arguments: { slug: "x", phase: "y", status: "ready", plan: { down_payment_pct: 10, handover_after_years: 1, yearly_pct: [10, 10] } } } }, "k", null, realRun);
assert.equal(bad.body.result.isError, true);
assert.match(bad.body.result.content[0].text, /plan_total_not_100/);

const unknown = await handleRpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "nope", arguments: {} } }, "k");
assert.equal(unknown.body.result.isError, true);

console.log(`Admin MCP: ${names.length} tools, protocol and payment plan check passed`);
