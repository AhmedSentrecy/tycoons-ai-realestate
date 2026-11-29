// Admin MCP: protocol, tool list and the payment plan check (no network: tools are not run).
import assert from "node:assert/strict";
import { handleRpc, TOOL_DEFINITIONS, isPrivateAddress, sniffImageType } from "../netlify/functions/admin-mcp.js";

const init = await handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, "k");
assert.equal(init.status, 200);
assert.equal(init.body.result.protocolVersion, "2025-06-18");
assert.match(init.body.result.instructions, /wait for a clear yes/);

const names = TOOL_DEFINITIONS.map((tool) => tool.name);
for (const name of ["whatsapp_updates_list", "whatsapp_update_apply", "offers_list", "offer_save", "project_details_list", "project_details_save",
  "developer_info_list", "developer_info_save", "payment_plan_list", "payment_plan_save", "change_requests_list", "rebuild_site",
  "project_media_get", "project_image_upload", "project_image_remove"]) {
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

// Photos: real type from the bytes, no private addresses, no http links (checked before any call).
assert.equal(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])), "image/jpeg");
assert.equal(sniffImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), "image/png");
assert.equal(sniffImageType(Buffer.from("RIFF\0\0\0\0WEBPVP8 ")), "image/webp");
assert.equal(sniffImageType(Buffer.from("<!doctype html><html>")), null);
for (const address of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.16.0.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1"]) assert.equal(isPrivateAddress(address), true, address);
for (const address of ["8.8.8.8", "104.16.0.1", "2606:4700::1111"]) assert.equal(isPrivateAddress(address), false, address);
const upload = TOOL_DEFINITIONS.find((tool) => tool.name === "project_image_upload");
assert.deepEqual(upload._meta, { "openai/fileParams": ["image"] });
assert.match(upload.description, /never present an AI-made picture/);
for (const image_url of ["http://example.com/a.jpg", "https://localhost/a.jpg", "https://127.0.0.1/a.jpg"]) {
  const res = await handleRpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "project_image_upload", arguments: { project: "x", image_url } } }, "k", null, realRun);
  assert.equal(res.body.result.isError, true, image_url);
  assert.match(res.body.result.content[0].text, /https|not public/, image_url);
}
const none = await handleRpc({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "project_image_upload", arguments: { project: "x" } } }, "k", null, realRun);
assert.match(none.body.result.content[0].text, /Send image_url/);

console.log(`Admin MCP: ${names.length} tools, protocol and payment plan check passed`);
