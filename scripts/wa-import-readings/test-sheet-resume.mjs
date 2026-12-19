// Application handler regression derived from #60 and #67. Replace the
// workbook decoder, external DB, model and transport only. Do not start WAHA.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createHash } from "node:crypto";
const file = name => new URL("../../"+name,import.meta.url).href;
const linked = process.argv.includes("--brain-local");
const origin = linked ? "http://127.0.0.1:54321" : "https://offline.invalid";
const media = origin + "/storage/v1/object/public/fixture.xlsx";
const bytes = new TextEncoder().encode("isolated workbook");
globalThis.tabs = [0,1].map(i=>[
  ["Unit Code","BUA (sqm)","Total Price (EGP)","Note"],
  ...Array.from({length:101-i},(_,j)=>[i*1000+j,80+j,9000000+(i*1000+j)*1000,"x".repeat(720)]),
]);
const hash = value => createHash("sha256").update(value).digest("hex");
let wrong=false;
const adapters = new Map([
  ["npm:@supabase/supabase-js@2", "fake-supabase"],
  ["npm:xlsx@0.18.5", "fake-xlsx"],
]);
registerHooks({
  resolve(name, context, next) {
    if (name === "npm:xlsx@0.18.5")
      return {
        shortCircuit: true,
        url: new URL("./sheet-adapter.mjs", import.meta.url).href,
      };
    if (adapters.has(name))
      return {
        shortCircuit: true,
        url: file("scripts/wa-import-readings/" + adapters.get(name) + ".ts"),
      };
    if (!/^(?:node:|file:|\.{1,2}\/)/.test(name))
      throw new Error("Unsupported dependency");
    return next(name, context);
  },
});
const key = "synthetic-intake",
  token = "synthetic-editor".repeat(3);
const group = {
  group_id: "alpha@g.us",
  name: "Demo group",
  developer: "Example Builder",
  track: true,
};
const project = {
  id: "demo",
  name: "Mock Gardens",
  developer: group.developer,
  location: "Test Area",
  merged_into: null,
};
const db = {
  wa_groups: [group],
  developers: [{ name: group.developer, aliases: [] }],
  projects: [project],
  media_admin_settings: [
    { key: "wa_inbox_key", value: key },
    { key: "wa_reader_daily_cap", value: "3.5" },
  ],
  media_admin_sessions: [
    { user_id: "demo", token_hash: hash(token), expires_at: "2099-01-01" },
  ],
  admin_users: [{ id: "demo", role: "editor", active: true }],
};
globalThis.__fakeDb = {
  tables: db,
  nextId: 100,
  unique: { wa_message_log: "message_id", wa_unit_inbox: "dedupe_key" },
  defaults: {
    wa_message_log: { status: "received" },
    wa_unit_inbox: { status: "pending" },
    wa_project_updates: { status: "pending" },
  },
};
let handler,
  failIntake = false,
  blocked = 0;
globalThis.Deno = {
  env: { get: (k) => (k === "SUPABASE_URL" ? origin : linked && k==="BRAIN_LOCAL" ? "1" : "fixture") },
  serve: (config,fn) => {
    if(fn)assert.equal(config.hostname,"127.0.0.1");
    handler = fn ?? config;
  },
};
const answers = new Map(),
  calls = [];
globalThis.fetch = async (input, init) => {
  const req = new Request(input, init);
  if (req.url === media) {
    assert.equal(req.headers.get("X-Api-Key"), null);
    assert.equal(req.redirect, "error");
    return new Response(bytes);
  }
  if (req.url === origin + "/functions/v1/wa-inbox") {
    const form = new URLSearchParams(await req.clone().text());
    if (failIntake && form.get("action") === "intake_batch")
      return Response.json({ error: "test outage" }, { status: 503 });
    return inbox(req);
  }
  if (new URL(req.url).pathname === "/v1/messages") {
    const page = JSON.parse((await req.json()).messages[0].content[1].text);
    calls.push(page.tab);
    const answer = {
      uncertain: false,
      coverage: page.rows.map((r) => ({ n: r.n, count: +(r.n > 1) })),
      is_inventory: true,
      updates: [],
      units: page.rows
        .filter((r) => r.n > 1)
        .map((r) => ({
          ...unit,
          area_sqm: r.cells[1],
          phase: "Tab " + page.tab,
          starting_price: r.cells[2]+Number(wrong && r.cells[0]===1099),
          payment_plans: [],
        })),
    };
    return Response.json({
      stop_reason: "end_turn",
      usage: linked && calls.length!==2 ? {input_tokens:1100,output_tokens:300} : {},
      content: [{ type: "text", text: JSON.stringify(answer) }],
    });
  }
  blocked++;
  throw new Error("External requests disabled");
};
await import(file("server/wa-inbox/index.ts"));
const inbox = handler;
await import(file("server/wa-direct/index.ts"));
const direct = handler;
const post = async (fn, payload) => {
  const res = await fn(
    new Request(origin, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(fn === inbox
          ? { "x-admin-token": token }
          : { "x-intake-key": key }),
      },
      body: JSON.stringify(payload),
    }),
  );
  if (!res.ok) throw new Error("Local handler status " + res.status);
  return res.json();
};
const spend = (cost_usd) => {
  db.ai_usage = [
    { source: "wa_research", cost_usd, created_at: new Date().toISOString() },
  ];
};
function reset(cost) {
  db.wa_message_log = [];
  db.wa_unit_inbox = [];
  db.wa_project_updates = [];
  calls.length = 0;
  answers.clear();
  spend(cost);
}
const drain = () => post(direct, { action: "drain" });

const log = (id) => db.wa_message_log.find((row) => row.message_id === id);
const unit = {
  project_name: project.name,
  developer: project.developer,
  phase: "A",
  unit_type: "Apartment",
  bedrooms_text: "2",
  area_sqm: 100,
  starting_price: 10000000,
  payment_plans: [],
  delivery_text: "2029",
};

reset(0);
db.media_admin_settings.push(
  { key: "wa_reader_mode", value: "light" },
  { key: "wa_sheet_resume", value: "on" },
  { key: "wa_waha_key", value: "dummy" },
  { key: "wa_waha_base_url", value: "https://mock.invalid" },
);

const m = {
  id: 10,
  created_at: new Date().toISOString(),
  message_id: "sheet",
  group_id: group.group_id,
  group_name: group.name,
  kind: "sheet",
  file_name: "fixture.xlsx",
  media_temp_url: media,
  status: "waiting_budget",
  body: "test",
};
for(wrong of [true,false]) {
  reset(0);
  db.wa_message_log.push({...m});
  for (let i=0;i<14;i++){
    await drain();
    assert.equal(calls.length,i+1,log("sheet").error);
    if(i<13) {
      assert.equal(db.wa_unit_inbox.length,0);
      assert.equal(log("sheet").sheet_progress.pages.length,i+1);
    }
    // Reload persisted state. No in-memory result survives between calls.
    db.wa_message_log=JSON.parse(JSON.stringify(db.wa_message_log));
  }
  if(wrong){
    assert.equal(log("sheet").status,"error");
    assert.equal(log("sheet").error,"sheet_review_source_row");
    assert.equal(log("sheet").sheet_progress.pages.length,13);
    assert.equal(db.wa_unit_inbox.length,0);
    wrong=false;
    log("sheet").status="waiting_budget";
    await drain();
    assert.equal(calls.length,15);
  }
  const costs=db.ai_usage.filter(row=>row.source.startsWith("wa_reader_sheet"));
  assert.equal(costs.length,calls.length);
  if(linked){
    assert.equal(costs[1].ref,"log:10:unmeasured");
    assert(costs.every((row,i)=>i===1||row.ref==="log:10"&&row.cost_usd>0));
  }else assert(costs.every(row=>row.ref===null));
  assert.equal(log("sheet").status,"stored");
  assert.equal(db.wa_unit_inbox.length,201);
  assert.equal(db.wa_unit_inbox.some(r=>r.status==="approved"),false);
}
db.wa_message_log.push({...m,id:11,message_id:"unapproved",status:"waiting_budget",media_temp_url:"https://unknown.invalid/fixture.xlsx"})
await drain()
assert.equal(log("unapproved").error,"media_origin_unapproved")
assert.equal(blocked,0)
assert.equal(calls.length,14)

console.log("PASS checked 201 rows, interrupted final page, one-page resume, zero approvals and untrusted origin refused");
