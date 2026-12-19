// Integration tests for actual war-room JSON-RPC handler, isolated fake REST only.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const origin = "https://card-fixture.invalid";
const owner = randomUUID(), agent = randomUUID(), inactive = randomUUID();
const id = randomUUID(), a = randomUUID(), b = randomUUID(), c = randomUUID();
process.env.SUPABASE_URL = origin;
process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-only";
process.env.WAR_ROOM_MCP_KEYS = JSON.stringify({[owner]:"owner",[agent]:"alpha",[inactive]:"inactive"});
const agents = [{id:a,slug:"alpha",active:true},{id:b,slug:"beta",active:true},{id:c,slug:"inactive",active:false}];
const baseline = {id,agent_id:a,client_name:"Synthetic",stage:"Contacted",next_action:"",next_action_date:null,next_action_time:null,
 updated_at:"2026-12-01T00:00:00.123456+00:00"};
let row, trace, committed, mode, failStep, unexpected=[], barrier, arrivals;
function reset(extra={}) { row={...baseline,...extra}; trace=[]; committed=[];mode="normal";failStep=null;barrier=null;arrivals=0; }
globalThis.fetch=async (input,opts={})=>{
 const u=new URL(input), method=opts.method||"GET", q=u.searchParams, table=u.pathname.split("/").at(-1);
 if(u.origin!==origin) {unexpected.push("non-fixture");throw Error("offline only");}
 if(method==="GET"){
  if(table==="sales_agents") return Response.json(agents);
  if(table==="sales_pipeline" && q.get("select")==="stage"){
   if(failStep==="snapshot_read")throw Error("fixture");
   return Response.json([{stage:row.stage}]);
  }
  if(table==="sales_pipeline" && q.get("id")==="eq."+id){
   const copy={...row};
   if(barrier){ arrivals++; if(arrivals===2)barrier.release();await barrier.promise; }
   return Response.json([copy]);
  }
  if(table==="sales_pipeline" && q.has("id"))return Response.json([]);
 }
 if(method==="PATCH"&&table==="sales_pipeline"){
  const body=JSON.parse(opts.body);trace.push("card_update");
  assert.equal(opts.headers.Prefer,"return=representation");
  for(const k of ["id","agent_id","updated_at"]) assert(q.get(k)?.startsWith("eq."));
  if(mode==="race_version") row.updated_at="2026-12-02T00:00:00Z";
  if(mode==="race_owner") row.agent_id=b;
  if(["id","agent_id","updated_at"].some(k=>q.get(k)!=="eq."+row[k]))return Response.json([]);
  if(mode==="reject_patch")return new Response("fixture error",{status:503});
  row={...row,...body};committed.push("card_update");
  if(mode==="lost_patch")throw Error("response lost");
  if(mode==="malformed_patch")return Response.json({unexpected:true});
  if(mode==="wrong_row")return Response.json([{...row,id:randomUUID()}]);
  if(mode==="same_version")return Response.json([{...row,updated_at:baseline.updated_at}]);
  if(mode==="wrong_stage")return Response.json([{...row,stage:"Contacted"}]);
  return Response.json([row]);
 }
 if(method==="POST"&&["sales_pipeline_activity","sales_pipeline_history","sales_pipeline_snapshots"].includes(table)){
  const body=JSON.parse(opts.body);
  const step=table==="sales_pipeline_activity"?body.activity_type:table==="sales_pipeline_history"?"stage_history":"snapshot";
  trace.push(step);assert.equal(body.agent_id,a===row.agent_id?a:row.agent_id);
  if(step!=="snapshot")assert.equal(body.pipeline_id,id);
  if(step==="feedback")assert(["agent","owner"].includes(body.actor_type));
  if(failStep===step&&mode==="fail_before")return new Response("fixture error",{status:503});
  committed.push(step);
  if(failStep===step&&mode==="fail_after")throw Error("response lost");
  if(step==="stage_history")return Response.json(mode==="bad_history"?[]:[{id:1}]);
  return new Response(null,{status:201});
 }
 unexpected.push(method+":"+table);throw Error("unexpected fixture call");
};
const {default:handler}=await import("../netlify/functions/war-room-mcp.js");
let cases=0;
async function run(extra={},key=agent,lead=id){
 const res=await handler(new Request(origin+"/mcp",{method:"POST",headers:{"content-type":"application/json"},
 body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"update_feedback",arguments:{lead_id:lead,...extra}}})}),{params:{key}});
 cases++;
 if(res.status!==200)return {isError:true,status:res.status};
 return (await res.json()).result;
}
const expectError=async(extra,key,lead)=>{const got=await run(extra,key,lead);assert.equal(got.isError,true);assert.deepEqual(trace,[]);assert.deepEqual(committed,[]);};
const ok=r=>{assert.equal(r.isError,false,r.content?.[0]?.text);return r.structuredContent;};
const meeting={stage:"Meeting Scheduled",meeting_date:"2028-02-29",meeting_time:"12:30",meeting_location:"Office"};
const full={...meeting,feedback:"synthetic feedback",next_action:"Review",next_action_date:"2028-03-01",next_action_time:"13:00"};
const all=["card_update","feedback","stage_history","stage_change","followup_change","snapshot"];
reset();
let result=ok(await run({...full,expected_updated_at:row.updated_at}));
assert.equal(result.outcome,"complete");assert.equal(result.stage_changed,true);assert.equal(result.feedback_added,true);
assert.equal(row.meeting_time,"12:30:00");assert.equal(row.next_action_time,"13:00:00");assert(Date.parse(row.updated_at)>Date.parse(baseline.updated_at));
assert.deepEqual(trace,all);assert.deepEqual(committed,all);
reset({agent_id:b}); await expectError({feedback:"test"},agent);
reset({agent_id:b}); result=ok(await run({feedback:"owner edit"},owner)); assert.equal(result.outcome,"complete");
reset(); await expectError({feedback:"test"},inactive);
reset(); await expectError({feedback:"test"},randomUUID());
reset(); await expectError({feedback:"test"},agent,"invalid-id");
reset(); await expectError({feedback:"test"},agent,randomUUID());
for(const extra of [
 {feedback:"test",agent_id:b},{feedback:"test",expected_updated_at:"2026-12-01"},
 {feedback:{text:"test"}},{next_action:123},{expected_updated_at:null},
 {next_action_date:"2027-02-29"},{next_action_date:"2028-02-30"},{next_action_date:"0000-01-01"},
 {next_action_date:"2028-01-01 extra"},{next_action_date:"2028-01-01",next_action_time:"10:00Z"},
 {next_action_date:"2028-01-01",next_action_time:"24:00"},{next_action_date:"2028-01-01",next_action_time:"13:00:60"},
 {next_action_time:"12:00"},{stage:"Warm"},{stage:"Lost / Dead"},{stage:"Meeting Scheduled"},{},
 {meeting_date:"2028-04-31"},{meeting_time:"12:00xxx"}
]){reset();await expectError(extra);}
reset({next_action_date:"2028-05-01",next_action_time:"13:00:00"});await expectError({next_action_date:"",next_action_time:"15:00"});
reset({next_action_date:"2028-05-01",next_action_time:"13:00:00"});result=ok(await run({next_action_date:""}));
assert.equal(result.outcome,"complete");assert.equal(row.next_action_date,null);assert.equal(row.next_action_time,null);
for(const extra of [{meeting_date:""},{meeting_time:""},{meeting_location:"unknown"}]){
 reset({...meeting});await expectError(extra);
}
reset({...meeting}); result=ok(await run({meeting_time:"14:00"}));assert.equal(result.outcome,"complete");assert.equal(row.meeting_time,"14:00:00");
reset({updated_at:null});await expectError({feedback:"test"});
for(const race of ["race_owner","race_version"]){
 reset();mode=race;const got=await run({feedback:"test"});assert.equal(got.isError,true);assert.deepEqual(trace,["card_update"]);assert.deepEqual(committed,[]);
}
for(const fault of ["reject_patch","lost_patch","malformed_patch","wrong_row","same_version","wrong_stage"]){
 reset();mode=fault;const got=ok(await run(full));assert.equal(got.outcome,"unknown");assert.equal(got.updated,null);
 assert.equal(got.uncertain_step,"card_update");assert.equal(got.retry_safe,false);assert.deepEqual(trace,["card_update"]);
 assert.equal(committed.length,fault==="reject_patch"?0:1);
}
for(const step of all.slice(1)) for(const fault of ["fail_before","fail_after"]){
 reset();mode=fault;failStep=step;const got=ok(await run(full));const n=all.indexOf(step);
 assert.equal(got.outcome,"partial");assert.equal(got.updated,true);assert.equal(got.retry_safe,false);assert.equal(got.uncertain_step,step);
 assert.deepEqual(got.completed_steps,all.slice(0,n));assert.deepEqual(trace,all.slice(0,n+1));assert.deepEqual(committed,all.slice(0,n+(fault==="fail_after"?1:0)));
 assert.equal(got.feedback_added,step==="feedback"?null:true);assert.equal(got.stage_changed,true);
}
reset();mode="bad_history";result=ok(await run(full));assert.equal(result.outcome,"partial");assert.equal(result.uncertain_step,"stage_history");
reset();failStep="snapshot_read";result=ok(await run(full));assert.equal(result.outcome,"partial");assert.equal(result.uncertain_step,"snapshot");
reset();
barrier={};barrier.promise=new Promise(resolve=>{barrier.release=resolve});
const results=await Promise.all([run({feedback:"one",expected_updated_at:baseline.updated_at}),run({feedback:"two",expected_updated_at:baseline.updated_at})]);
assert.equal(results.filter(x=>x.isError).length,1);assert.equal(results.filter(x=>!x.isError)[0].structuredContent.outcome,"complete");
assert.equal(committed.filter(x=>x==="card_update").length,1);assert.equal(committed.filter(x=>x==="feedback").length,1);
assert.deepEqual(unexpected,[]);
console.log("card-update: "+cases+" offline handler cases passed; concurrent guard and partial/unknown writes checked");
