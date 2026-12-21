import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import adminMcp from "../netlify/functions/admin-mcp.js";
import admin from "../netlify/functions/brain-admin.js";

const key = () => randomBytes(32).toString("hex");
const owner = key(), editor = key(), link = randomBytes(24).toString("hex");
const brain = "br_" + key();
process.env.BRAIN_OWNER_MCP_KEY = brain;
process.env.SUPABASE_SERVICE_ROLE_KEY = key();
const actions = [];
global.fetch = async (url, options) => {
  if (url.includes("admin_mcp_links")) return Response.json([{ id: 1, user_id: 2 }]);
  if (url.includes("admin_users")) return Response.json([{ id: 2, role: "editor" }]);
  assert.ok(url.endsWith("/rpc/site_brain_v1"));
  const { action, payload } = JSON.parse(options.body);
  actions.push(action);
  if (action === "owner") return Response.json(payload.hash === createHash("sha256").update(owner).digest("hex"));
  if (action === "rules") return Response.json({ rules: [
    { code: "shared.20", alias: "ش20", channel: "shared", readers: ["call"], status: "draft", text_ar: "اعرض السعر النهائي" },
  ] });
  if (action === "lessons") return Response.json({ lessons: [] });
  if (action === "simulation") return Response.json({ saved:true });
  if (action === "draft") return Response.json({ saved: true });
  if (action === "live") return Response.json({ live: [] });
  if (action === "releases") return Response.json({ releases: [] });
  throw Error("Unexpected action");
};
async function api(token, action, payload={}) {
  return (await admin(new Request("https://example.org/", { method: "POST", headers: { "x-admin-token": token }, body: JSON.stringify({ action,...payload }) }))).status;
}
for (const action of ["dashboard","preview","simulation","lesson","publish","rollback","unknown"]) {
  for (const token of [editor, link, brain, ""]) assert.equal(await api(token,action),403);
}
assert.ok(actions.every(a => a === "owner"));
assert.equal(await api(owner,"dashboard"),200);
assert.equal(await api(owner,"publish"),400);
const report = { release: 1, releaseHash: key(), source:"ai-sim", link:"https://example.org/report", passed:true, messages:30 };
assert.equal(await api(owner,"simulation",report),200);
for (const invalid of [{messages:29},{source:"other"},{passed:"true"},{releaseHash:"bad"},{link:"file:///tmp"}])
  assert.equal(await api(owner,"simulation",{...report,...invalid}),400);
assert.equal(await api(owner,"preview",{text:"درس",channel:"call"}),200);
assert.equal(actions.includes("draft"),false);
assert.equal(await api(owner,"lesson",{text:"درس",channel:"call"}),409);
async function call(token, name, args = {}, authorization) {
  const req = new Request("https://example.org/mcp/admin/" + token, {
    method: "POST", headers: { "Content-Type": "application/json", ...(authorization ? {authorization} : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: name ? "tools/call" : "tools/list", params: { name, arguments: args } }),
  });
  return (await (await adminMcp(req)).json()).result;
}
const names = (await call(brain)).tools.map(t => t.name);
assert.deepEqual((await call("brain",null,{},"Bearer "+brain)).tools.map(t=>t.name),names);
assert.equal(await call("brain",null,{},"Bearer "+link),undefined);
assert.equal((await call("brain","simulation",report,"Bearer "+brain)).isError,true);
assert.deepEqual(names, ["brain_rules_list","brain_rule_get","brain_releases_list","brain_live_status","brain_lesson_add","brain_rule_propose"]);
assert.ok(!(await call(link)).tools.some(t => t.name.startsWith("brain_")));
for (const name of names) assert.equal((await call(link,name)).isError,true);
for (const name of ["brain_publish","brain_rollback","publish","rollback","proposal_decide","rebuild_site"])
  assert.equal((await call(brain,name)).isError,true);
assert.equal((await call(brain,"brain_rule_get",{ code:"ش20" })).structuredContent.rule.code,"shared.20");
assert.equal((await call(brain,"brain_rules_list",{ status:"paused" })).structuredContent.rules.length,0);
for (const name of names.slice(-2)) {
  const args = { channel:"call", text:"متعرضش السعر النهائي", yes:true };
  const preview = (await call(brain,name,args)).structuredContent;
  assert.deepEqual(preview.preview.conflicts,["shared.20"]);
  assert.equal(preview.saved,false);
  const ticket = preview.ticket;
  for (const edit of [{ text:"changed" },{ channel:"website" },{ yes:false },{ ticket:"fake" }])
    assert.equal((await call(brain,name,{ ...args,ticket,...edit })).structuredContent.saved,false);
  assert.equal((await call(brain,name,{ ...args,ticket,action:"publish" })).structuredContent.saved,true);
}
assert.equal(actions.filter(a => a === "draft").length,2);
assert.ok(!actions.includes("publish") && !actions.includes("rollback"));
delete process.env.BRAIN_OWNER_MCP_KEY;
assert.equal(await call(brain), undefined);
console.log("Brain admin and MCP permissions, preview binding and draft-only dispatch passed.");
