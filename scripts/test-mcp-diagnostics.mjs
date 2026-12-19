// Actual MCP server + WebMCP transport, entirely synthetic REST. No network.
import assert from "node:assert/strict";
const origin="https://fixture.invalid", marker="SYNTHETIC_PRIVATE_MARKER";
Object.assign(process.env,{VITE_SUPABASE_URL:origin,SUPABASE_URL:origin,SUPABASE_SERVICE_ROLE_KEY:"offline-fixture",AGENT_USAGE_LOGGING:"off"});
const a={id:"11111111-1111-4111-8111-111111111111",project_id:"p",project_name:"Demo Gardens",developer:"Fixture",
 location:"New Cairo",unit_type:"Apartment",bedrooms_text:"2",area_sqm:120,starting_price:10000000,
 availability_status:"available",phase:"A",delivery_text:"2029",down_payment_text:"5%",installments_text:"8 years"};
const b={...a,id:"22222222-2222-4222-8222-222222222222",area_sqm:130,starting_price:11000000};
const collision={...a,id:"33333333-3333-4333-8333-333333333333",phase:"B",delivery_text:"2030"};
let rows=[a,b], mode="inventory_fail", requests=[], unexpected=[];
const events=[], oldWarn=console.warn,oldError=console.error;
let rawErrors=[];
console.warn=(prefix,body,...rest)=>{
 if(prefix==="[Tycoons MCP outcome]"){
  assert.equal(rest.length,0);events.push(JSON.parse(body));
 }
};
console.error=(...args)=>rawErrors.push(args.map(String).join(" "));
globalThis.fetch=async(input,init={})=>{
 if(input==="/mcp")return mcp(new Request("https://site.invalid/mcp",init),{});
 const url=new URL(input);
 // Inventory module has a compiled URL; all fetches are intercepted, with no network fallback.
 const path=url.pathname;
 if(path==="/rest/v1/units"){
  requests.push(path);
  if(mode==="inventory_fail")throw new TypeError(marker);
  if(mode==="inventory_http")return new Response(marker,{status:403});
  const start=Number(url.searchParams.get("offset")||0);
  return Response.json(rows.slice(start,start+Number(url.searchParams.get("limit")||1000)));
 }
 if(path==="/rest/v1/projects"||path==="/rest/v1/wa_project_updates")return Response.json([]);
 if(path==="/rest/v1/rpc/unit_rough_monthly"){
  const row=rows.find(x=>x.id===JSON.parse(init.body).p_unit);
  assert.ok(row);requests.push(path);
  if(mode==="payment_fail")return new Response(marker,{status:503});
  if(mode==="withdrawn")return Response.json({reason:"unit_unavailable"});
  const base={status:"ok",reason:null,monthly_egp:99000,spoken:"synthetic estimate",
   inputs:{price:row.starting_price,down_payment:row.down_payment_text,installments:row.installments_text},
   price_evidence:{source_type:"developer",source_date:"2025-01-01",confirmed_at:"2025-01-02"}, payment_window:{price_settled:true,phase_unknown:false,base:[],offers:[]}};
  if(mode==="changed")return Response.json({...base,inputs:{...base.inputs,price:row.starting_price+1}});
  if(mode==="invalid")return Response.json({...base,monthly_egp:-10});
  if(mode==="unknown_reason")return Response.json({...base,status:"no_estimate",reason:"synthetic_private_marker",monthly_egp:null,spoken:null});
  if(mode==="valid_no_estimate")return Response.json({...base,status:"no_estimate",reason:"developer_installment",monthly_egp:null,spoken:null});
  return Response.json(base);
 }
 unexpected.push(path);throw Error("Offline only");
};
const {inventoryUnitId,loadInventory}=await import("../src/lib/inventory.ts");
const {default:mcp}=await import("../netlify/functions/mcp.js");
const {registerWebMcpTools}=await import("../src/lib/webmcp.ts");
const browser=new Map();
globalThis.document={modelContext:{provideContext({tools}){for(const tool of tools)browser.set(tool.name,tool.execute)}}};
await registerWebMcpTools();
const id=inventoryUnitId(a),idB=inventoryUnitId(b),missing="unit_eeeeeeeeeeeeeeee";
let count=0;
async function call(name,args,channel="mcp"){
 const response=await mcp(new Request("https://site.invalid/mcp",{method:"POST",headers:{
  "Content-Type":"application/json","MCP-Protocol-Version":"2025-11-25","X-Tycoons-Channel":channel,"User-Agent":marker
 },body:JSON.stringify({jsonrpc:"2.0",id:marker,method:"tools/call",params:{name,arguments:args}})}),{});
 assert.equal(response.status,200);const {result}=await response.json();return result;
}
function event(before,{channel="mcp",tool,outcome="error",reason}){
 assert.equal(events.length,before+1);
 assert.deepEqual(events.at(-1),{event:"mcp_tool_outcome_v1",channel,tool,outcome,reason});
 const raw=JSON.stringify(events.at(-1));
 for(const privateValue of [marker,marker.toLowerCase(),a.id,b.id,id,idB,missing])assert.ok(!raw.includes(privateValue));
 count++;
}
async function check(name,args,reason,channel="mcp",outcome="error",tool=name){
 const before=events.length;const result=await call(name,args,channel);
 assert.equal(result.isError,outcome==="error");
 event(before,{channel,tool,outcome,reason});return result;
}
if(process.argv.includes("--baseline")){
 try{
  const result=await call("get_property_details",{unit_id:id});
  assert.equal(result.isError,true);assert.equal(events.length,0);
  assert.ok(rawErrors.some(text=>text.includes(marker)));
  assert.ok(JSON.stringify(result).includes(marker));
  assert.deepEqual(unexpected,[]);
  console.log("BASELINE: HTTP200/isError with no classified event; raw synthetic transport text in console and response");
 }finally{console.warn=oldWarn;console.error=oldError}
}else try{
 // Failure before a cache exists: the response contains no raw transport detail.
 let result=await check("get_property_details",{unit_id:id},"inventory_read_failed");
 assert.ok(!JSON.stringify(result).includes(marker));assert.equal(requests.filter(x=>x==="/rest/v1/units").length,2);
 mode="inventory_http";
 await check("get_property_details",{unit_id:id},"inventory_read_failed");
 mode="good";await loadInventory(true);
 for(const channel of ["mcp","webmcp"]){
  await check("get_property_details",{unit_id:"bad"+marker},"invalid_arguments",channel);
  await check("get_property_details",{unit_id:missing},"unknown_or_outdated_unit_id",channel);
  await check("compare_properties",{unit_ids:[id,missing]},"unknown_or_outdated_unit_id",channel);
  for(const name of ["__proto__","constructor","toString",marker]){
   result=await check(name,{},"unknown_tool",channel,"error","unknown");
   assert.ok(!JSON.stringify(result).includes(marker));
  }
  for(const [next,reason] of [["payment_fail","payment_unavailable"],["withdrawn","unit_unavailable"],["changed","inventory_changed"],
    ["invalid","invalid_result"],["unknown_reason","listing_unverified"]]){
   mode=next;
   await check("get_property_details",{unit_id:id},reason,channel,"degraded");
   if(next==="payment_fail")await check("compare_properties",{unit_ids:[id,idB]},"listing_unverified",channel);
  }
  for(const next of ["good","valid_no_estimate"]){
   mode=next;const before=events.length;result=await call("get_property_details",{unit_id:id},channel);
   assert.equal(result.isError,false);assert.equal(result.structuredContent.property.listing_verified,true);assert.equal(events.length,before);count++;
  }
 }
 rows=[a,b,collision];await loadInventory(true);
 await check("get_property_details",{unit_id:id},"ambiguous_unit_id","mcp","degraded");
 await check("compare_properties",{unit_ids:[id,idB]},"ambiguous_unit_id");
 let before=events.length;
 // Real browser wrapper must reject HTTP200 + isError, with one server diagnostic.
 await assert.rejects(browser.get("get_property_details")({unit_id:missing}),/Could not verify/);
 event(before,{channel:"webmcp",tool:"get_property_details",reason:"unknown_or_outdated_unit_id"});
 before=events.length;
 const ambiguous=await browser.get("get_property_details")({unit_id:id});
 assert.equal(ambiguous.property.payment_details.rough_monthly.reason,"ambiguous_unit_id");
 event(before,{channel:"webmcp",tool:"get_property_details",outcome:"degraded",reason:"ambiguous_unit_id"});
 // Forced unexpected local exception (not inferred to be a network or inventory failure).
 const round=Math.round;
 try{
  Math.round=()=>{throw new Error(marker)};
  result=await check("calculate_payment_plan",{price_egp:1000000,installment_years:8},"internal_error");
  assert.ok(!JSON.stringify(result).includes(marker));
 }finally{Math.round=round}
 // Logging failure must not modify the HTTP200/isError contract.
 const warn=console.warn;
 try{console.warn=()=>{throw Error(marker)};result=await call("get_property_details",{unit_id:"bad"});assert.equal(result.isError,true);count++}
 finally{console.warn=warn}
 assert.deepEqual(rawErrors,[]);assert.deepEqual(unexpected,[]);
 assert.ok(!JSON.stringify(events).includes(marker));
 console.log(`PASS ${count} MCP/WebMCP diagnostic and privacy cases; ${events.length} classified synthetic events; no live calls`);
}finally{console.warn=oldWarn;console.error=oldError}
