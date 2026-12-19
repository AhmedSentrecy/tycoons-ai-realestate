// Offline integration of the three real MCP handlers. Never use a live key.
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
const origin="https://fixture.invalid", makeKey=()=>randomBytes(24).toString("hex");
const owner=makeKey(), agent=makeKey(), inactive=makeKey(), admin=makeKey(), revoked=makeKey();
process.env.SUPABASE_URL=origin;
process.env.VITE_SUPABASE_URL=origin;
process.env.SUPABASE_SERVICE_ROLE_KEY="synthetic";
process.env.AGENT_USAGE_LOGGING="off";
process.env.WAR_ROOM_MCP_KEYS=JSON.stringify({[owner]:"owner",[agent]:"alpha",[inactive]:"inactive"});
const keyHash=key=>createHash("sha256").update(key).digest("hex");
const secret="PRIVATE_SYNTHETIC_FIELD";
const first={id:"11111111-1111-4111-8111-111111111111",project_id:"one",project_name:"Sample One",
 developer:"Example",location:"New Cairo",unit_type:"Apartment",bedrooms_text:"2",area_sqm:120,availability_status:"available",
 starting_price:10550000,down_payment_text:"5% + 5% after 3 months",installments_text:"8 years",
 delivery_text:"2029",finishing:"Finished",description:secret,agent_phone:secret,internal_notes:secret,images:[secret]};
const second={...first,id:"22222222-2222-4222-8222-222222222222",project_id:"two",project_name:"Sample Two",
 starting_price:10542560,down_payment_text:"5%",area_sqm:125};
const annual={...first,id:"33333333-3333-4333-8333-333333333333",project_id:"three",project_name:"Sample Three",
 installments_text:"12 years",area_sqm:150,starting_price:12500000};
const window={price_settled:true,phase_unknown:false,base:[],offers:[]};
const rows=[first,second,annual];
let inventory=rows,mode="normal",role="editor",disabled=false,reads=[],audit=0,unexpected=[],writes=[],inflight=0,peak=0;
globalThis.fetch=async(input,opts={})=>{
 const u=new URL(input),q=u.searchParams,m=opts.method||"GET";
 const path=u.pathname;
 if(u.origin!==origin && !(m==="GET" && ["/rest/v1/units","/rest/v1/projects"].includes(path))){unexpected.push("nonfixture");throw Error("offline")}
 if(path==="/rest/v1/admin_mcp_links"){
  if(m==="GET")return Response.json(q.get("token_hash")==="eq."+keyHash(admin)?[{id:1,user_id:2}]:[]);
  if(m==="PATCH"&&Object.keys(JSON.parse(opts.body)).join()==="last_used_at"){audit++;return Response.json([])}
 }
 if(path==="/rest/v1/admin_users"&&m==="GET")return Response.json(disabled?[]:[{id:2,role}]);
 if(path==="/rest/v1/sales_agents"&&m==="GET")return Response.json([{id:1,slug:"alpha",active:true},{id:2,slug:"inactive",active:false}]);
 if(path==="/rest/v1/units"&&m==="GET"){
  const start=Number(q.get("offset")),limit=Number(q.get("limit"))||1000;
  const cols=q.get("select")?.split(",")??[];
  return Response.json(inventory.slice(start,start+limit).map(r=>cols.length?Object.fromEntries(cols.map(c=>[c,r[c]])):r));
 }
 if(["/rest/v1/projects","/rest/v1/wa_project_updates"].includes(path)&&m==="GET")return Response.json([]);
 if(path==="/rest/v1/rpc/unit_rough_monthly"&&m==="POST"){
  const row=inventory.find(r=>r.id===JSON.parse(opts.body).p_unit);
  assert(row);reads.push(row.id);
  inflight++;peak=Math.max(peak,inflight);
  await new Promise(resolve=>setImmediate(resolve));
  inflight--;
  const inputs={price:row.starting_price,down_payment:row.down_payment_text,installments:row.installments_text};
  const blocked={status:"no_estimate",monthly_egp:null,spoken:null,inputs,price_evidence:{source_type:"developer",source_date:"2025-01-01",confirmed_at:"2025-01-02"}, payment_window:window};
  if(row===first){
   if(mode==="changed")inputs.price+=100000;
   if(mode==="withdrawn")return Response.json({reason:"unit_unavailable"});
   if(mode==="outage")return new Response(null,{status:503});
   if(mode==="malformed")return Response.json({});
   if(mode==="unknown")return Response.json({...blocked,reason:"unknown_reason"});
   if(mode==="no_estimate")return Response.json({...blocked,reason:"developer_installment"});
  }
  if(row===annual) return Response.json({...blocked,reason:"confirmed_payment",payment_window:{...window,base:[{
   method:"installments",years:12,down_payment_pct:5,stages:{big_payments:3,big_from:342000,big_to:342000},
   spoken:"المقدم 5%، و20 ألف شهري، ودفعة كل سنة 342 ألف، على 12 سنة"
  }]}});
  const monthly_egp=row===first?99000:104000;
  return Response.json({status:"ok",reason:null,monthly_egp,spoken:"fixture "+monthly_egp,inputs,price_evidence:{source_type:"developer",source_date:"2025-01-01",confirmed_at:"2025-01-02"}, payment_window:window});
 }
 if(m!=="GET")writes.push([path,m]);
 unexpected.push([path,m]);throw Error("unexpected fixture request");
};
const {inventoryUnitId,loadInventory}=await import("../src/lib/inventory.ts");
const {default:site}=await import("../netlify/functions/mcp.js");
const {default:war}=await import("../netlify/functions/war-room-mcp.js");
const {default:desk,WRITE_TOOLS}=await import("../netlify/functions/admin-mcp.js");
const id=inventoryUnitId(first),annualId=inventoryUnitId(annual);
let tests=0;
async function rpc(handler,key,name,args={},method="tools/call"){
 const res=await handler(new Request(origin+"/mcp",{method:"POST",headers:{"content-type":"application/json"},
 body:JSON.stringify({jsonrpc:"2.0",id:1,method,params:{name,arguments:args}})}),{params:{key}});
 const body=await res.json();
 assert(!JSON.stringify(body).includes(secret),"private raw fields leaked");
 for(const row of rows)assert(!JSON.stringify(body).includes(row.id),"raw unit id leaked");
 return {status:res.status,result:body.result,body};
}
const staff=[[war,owner,"owner"],[war,agent,"agent"],...[ "proposer","editor","owner"].map(r=>[desk,admin,r])];
function setRole(row){role=row[2]}
const query="شقة قسط شهري 100 ألف";
const searchArgs={query,limit:8};
try{
 for(const staffRole of staff){
  setRole(staffRole);const [handler,key]=staffRole;
  const list=await rpc(handler,key,"",{},"tools/list");assert.equal(list.status,200);
  for(const n of ["search_units","get_property_details"]){
   const def=list.result.tools.find(x=>x.name===n);
   assert.equal(def.annotations.readOnlyHint,true);
   assert(!WRITE_TOOLS.has(n));
  }
  for(const testMode of ["normal","changed","withdrawn","outage","malformed","unknown","no_estimate"]){
   mode=testMode;
   const start=reads.length;
   const search=await rpc(handler,key,"search_units",searchArgs);
   assert.equal(search.result.isError,false);
   const s=search.result.structuredContent,row=s.results.find(r=>r.unit_id===id);
   assert.equal(new Set(reads.slice(start)).size,3);
   assert.equal(reads.length-start,testMode==="outage"?4:3);
   assert.match(s.notice,/returned selection/);
   assert(!JSON.stringify(s).includes("down_payment"));
   assert(!JSON.stringify(s).includes("installments"));
   if(["changed","withdrawn"].includes(testMode)) assert.equal(row,undefined);
   else if(["outage","malformed","unknown"].includes(testMode)){
    assert.equal(row.verification,"refresh_required");assert.equal(row.starting_price_egp,undefined);
    assert.equal(row.availability,undefined);assert.equal(row.match,"unverified");
   }else{
    assert.equal(row.verification,"checked");assert.equal(row.starting_price_egp,first.starting_price);
    assert.equal(row.payment_details.rough_monthly.monthly_egp,testMode==="normal"?99000:null);
   }
   const startDetail=reads.length;
   const detail=await rpc(handler,key,"get_property_details",{unit_id:id});
   if(["normal","no_estimate"].includes(testMode)){
    assert.equal(detail.result.isError,false);
    assert.deepEqual(detail.result.structuredContent.property.payment_details,row.payment_details);
   }else assert.equal(detail.result.isError,true);
   assert.equal(reads.length-startDetail,testMode==="outage"?2:1);
   tests+=2;
  }
  mode="normal";
  const annualDetails=await rpc(handler,key,"get_property_details",{unit_id:annualId});
  assert.match(annualDetails.result.structuredContent.property.payment_details.confirmed_payment.spoken,/342 ألف/);
  assert.equal(annualDetails.result.structuredContent.property.payment_details.rough_monthly.monthly_egp,null);
  const before=reads.length;
  for(const args of [{},{unit_id:"bad"},{unit_id:[id]},{unit_id:id+" "},{unit_id:id,action:"save"},{unit_id:id,role:"owner"}]){
   assert.equal((await rpc(handler,key,"get_property_details",args)).result.isError,true);tests++;
  }
  for(const args of [{query:"fixture",role:"owner"},{query:"fixture",limit:21},{query:"fixture@example.invalid"},{query:query+" ٠١٠١٢٣٤٥٦٧٨"}]){
   assert.equal((await rpc(handler,key,"search_units",args)).result.isError,true);tests++;
  }
  const clarify=await rpc(handler,key,"search_units",{query:"شقة 38m"});
  assert.equal(clarify.result.isError,false);assert(clarify.result.structuredContent.clarification);
  assert.equal(clarify.result.structuredContent.results.length,0);
  assert.equal(reads.length,before);tests+=2;
 }
 // Unknown or inactive links cannot cause inventory payment reads.
 const start=reads.length;
 for(const [handler,key] of [[war,inactive],[war,makeKey()],[desk,revoked],[desk,makeKey()]]){
  const r=await rpc(handler,key,"get_property_details",{unit_id:id});
  assert(r.status!==200||r.result.isError);tests++;
 }
 role="unknown";
 assert.equal((await rpc(desk,admin,"get_property_details",{unit_id:id})).status,503);
 role="editor";disabled=true;
 assert.equal((await rpc(desk,admin,"get_property_details",{unit_id:id})).status,503);
 assert.equal(reads.length,start);disabled=false;tests+=2;
 // Published IDs can collide; exclude both from the search, and do not read either payment.
 inventory=[first,{...first,id:"44444444-4444-4444-8444-444444444444",delivery_text:"2031"},second,annual];
 await loadInventory(true);
 for(const [handler,key,r] of staff){
  role=r;const begin=reads.length;
  assert.equal((await rpc(handler,key,"get_property_details",{unit_id:id})).result.isError,true);
  const search=(await rpc(handler,key,"search_units",searchArgs)).result.structuredContent;
  assert(!search.results.some(x=>x.unit_id===id));
  assert(!reads.slice(begin).includes(first.id));tests+=2;
 }
 // The larger staff limit stays usable without 20 simultaneous payment reads.
 inventory=Array.from({length:25},(_,n)=>({...first,
  id:`10000000-0000-4000-8000-${String(n+1).padStart(12,"0")}`,
  project_id:"fixture-"+n,project_name:"Sample "+n,area_sqm:100+n,starting_price:10000000+n*10000
 }));
 mode="normal";await loadInventory(true);role="editor";
 let startLarge=reads.length;peak=0;
 const publicResult=(await rpc(site,null,"search_properties",{query:"شقة",limit:20})).result.structuredContent;
 assert.equal(publicResult.results.length,10);assert.equal(reads.length-startLarge,10);
 const publicPeak=peak;
 for(const [handler,key,r] of [[war,owner,"owner"],[desk,admin,"editor"]]){
  role=r;startLarge=reads.length;peak=0;
  const big=(await rpc(handler,key,"search_units",{query:"شقة",limit:20})).result.structuredContent;
  assert.equal(big.results.length,16);assert.equal(big.exact_count,16);
  assert.equal(big.candidate_exact_count,25);
  assert.equal(reads.length-startLarge,16);assert.equal(peak,4);
  assert.deepEqual(big.results.slice(0,10).map(x=>x.unit_id),publicResult.results.map(x=>x.unit_id));
  tests+=5;
 }
 assert.deepEqual(writes,[]);
 assert.deepEqual(unexpected,[]);
 console.log({cases:tests,paymentReads:reads.length,syntheticLinkAudits:audit,publicPeak,staffPeak:peak});
}catch(e){console.error("staff reader regression failed");throw e}
