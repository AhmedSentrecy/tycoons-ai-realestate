// Admin MCP: protocol, tool list and the payment plan check (no network: tools are not run).
import assert from "node:assert/strict";
import { handleRpc, TOOL_DEFINITIONS, TOOL_BY_NAME, WRITE_TOOLS, PROPOSER_INSTRUCTIONS, proposerRun, isPrivateAddress, sniffImageType, sniffVideoType, ownStorageKey } from "../netlify/functions/admin-mcp.js";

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

// Videos: real type from the bytes; our own WhatsApp files are recognised for an in-storage copy.
assert.equal(sniffVideoType(Buffer.from([0, 0, 0, 0x20, ...Buffer.from("ftypisom"), 0, 0])), "video/mp4");
assert.equal(sniffVideoType(Buffer.from([0, 0, 0, 0x14, ...Buffer.from("ftypqt  "), 0, 0])), "video/quicktime");
assert.equal(sniffVideoType(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0])), "video/webm");
assert.equal(sniffVideoType(Buffer.from("<!doctype html><html>")), null);
assert.equal(ownStorageKey("https://coqnjymekrkoausiiytm.supabase.co/storage/v1/object/public/property-images/wa-temp/7001.mp4"), "wa-temp/7001.mp4");
assert.equal(ownStorageKey("https://example.com/a.mp4"), null);
assert.equal(ownStorageKey("https://coqnjymekrkoausiiytm.supabase.co/storage/v1/object/public/property-images/../x.mp4"), null);
assert.ok(TOOL_DEFINITIONS.some((tool) => tool.name === "project_video_upload"));
for (const video_url of ["http://example.com/a.mp4", "https://127.0.0.1/a.mp4"]) {
  const res = await handleRpc({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "project_video_upload", arguments: { project: "x", video_url } } }, "k", null, realRun);
  assert.equal(res.body.result.isError, true, video_url);
}

// ChatGPT proposer link: changes become proposals, owner-only tools are refused, reads still run.
{
  const calls = [];
  const realFetch = globalThis.fetch;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service";
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const body = JSON.parse(init?.body || "{}");
    let data;
    if (u.includes("/rest/v1/admin_mcp_links")) data = [{ user_id: "u-chatgpt" }];
    else if (u.includes("/rest/v1/admin_users")) data = [{ id: "u-chatgpt", role: "proposer" }];
    else if (u.includes("/rest/v1/admin_mcp_proposals")) { calls.push({ url: u, action: "proposal_insert", body }); data = [{ id: 41, status: "pending" }]; }
    else { calls.push({ url: u, action: body.action, body }); data = { items: [], counts: {} }; }
    return new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    for (const name of ["whatsapp_units_approve", "offer_save", "project_details_save", "project_create", "project_video_upload"]) assert.ok(WRITE_TOOLS.has(name), name);
    const approve = await proposerRun(TOOL_BY_NAME.get("whatsapp_units_approve"), { ids: [1, 2] }, "k");
    assert.equal(approve.proposed, true);
    assert.equal(approve.proposal_id, 41);
    assert.deepEqual(calls.map((c) => c.action), ["proposal_insert"], "approve never reaches wa-inbox");
    assert.equal(calls[0].body.tool, "whatsapp_units_approve");
    assert.equal(calls[0].body.created_by, "u-chatgpt");
    assert.deepEqual(calls[0].body.args, { ids: [1, 2] });

    calls.length = 0;
    for (const name of ["rebuild_site", "change_request_decide", "proposal_decide"]) {
      await assert.rejects(() => proposerRun(TOOL_BY_NAME.get(name), { id: 1, decision: "approve" }, "k"), /owner only/, name);
    }
    await assert.rejects(() => proposerRun(TOOL_BY_NAME.get("payment_plan_save"), { slug: "x", phase: "y", status: "ready", plan: { down_payment_pct: 10, handover_after_years: 1, yearly_pct: [10, 10] } }, "k"), /plan_total_not_100/);
    await assert.rejects(() => proposerRun(TOOL_BY_NAME.get("project_image_upload"), { project: "x" }, "k"), /image_url/);
    assert.equal(calls.length, 0, "refused calls send nothing");

    const read = await proposerRun(TOOL_BY_NAME.get("offers_list"), {}, "k");
    assert.ok(read);
    assert.deepEqual(calls.map((c) => c.action), ["facts_list"], "reads still run");
  } finally {
    globalThis.fetch = realFetch;
  }
  const proposerInit = await handleRpc({ jsonrpc: "2.0", id: 9, method: "initialize", params: {} }, "k", null, undefined, { instructions: PROPOSER_INSTRUCTIONS });
  assert.match(proposerInit.body.result.instructions, /saved as a proposal/);
}

console.log(`Admin MCP: ${names.length} tools, protocol and payment plan check passed`);
