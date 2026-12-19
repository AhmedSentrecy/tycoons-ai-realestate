// Offline end-to-end: voice search calls the actual website MCP handler.
// All network paths are intercepted; price/terms/data are synthetic.
import assert from "node:assert/strict";
const origin="https://voice-fixture.invalid";
process.env.SUPABASE_URL=origin;
process.env.VITE_SUPABASE_URL=origin;
process.env.SUPABASE_SERVICE_ROLE_KEY="fixture-only";
process.env.AGENT_USAGE_LOGGING="off";
const first={id:"11111111-1111-4111-8111-111111111111",project_id:"sample",project_name:"Sample Gardens",
 developer:"Example",location:"New Cairo",unit_type:"Apartment",bedrooms_text:"2",area_sqm:120,
 starting_price:10550000,down_payment_text:"5%",installments_text:"8 years",delivery_text:"2029",finishing:"Finished",
 availability_status:"available",description:"SYNTHETIC_PRIVATE",images:[]};
const other={...first,id:"22222222-2222-4222-8222-222222222222",project_id:"control",project_name:"Control Gardens",starting_price:11000000};
let inventory=[first,other], mode="normal", alter=null, requests=[], reads=[], unexpected=[];
let handler;
const window={price_settled:true,phase_unknown:false,base:[],offers:[]};
globalThis.fetch=async(input,opts={})=>{
 if(input==="/mcp"){
   requests.push(JSON.parse(opts.body));
   assert.equal(opts.credentials,"omit");assert.equal(opts.cache,"no-store");
   if(mode==="network")return new Response(null,{status:503});
   const response=await handler(new Request(origin+"/mcp",{method:"POST",headers:opts.headers,body:opts.body}),{});
   if(!alter)return response;
   const data=await response.json();alter(data.result.structuredContent);return Response.json(data);
 }
 const u=new URL(input),q=u.searchParams,m=opts.method||"GET";
 if(m==="GET"&&u.pathname==="/rest/v1/units"){
   const start=Number(q.get("offset")),limit=Number(q.get("limit"))||1000,cols=q.get("select")?.split(",");
   return Response.json(inventory.slice(start,start+limit).map(row=>cols?Object.fromEntries(cols.map(c=>[c,row[c]])):row));
 }
 if(m==="GET"&&["/rest/v1/projects","/rest/v1/wa_project_updates"].includes(u.pathname))return Response.json([]);
 if(u.origin===origin&&u.pathname==="/rest/v1/rpc/unit_rough_monthly"&&m==="POST"){
   const row=inventory.find(x=>x.id===JSON.parse(opts.body).p_unit);assert(row);reads.push(row.id);
   const inputs={price:row.starting_price,down_payment:row.down_payment_text,installments:row.installments_text};
   if(mode==="repriced" || (mode==="repriced_first" && row===first))inputs.price++;
   if(mode==="withdrawn")return Response.json({reason:"unit_unavailable"});
   if(mode==="outage")return new Response(null,{status:503});
   if(mode==="invalid")return Response.json({});
   const blocked={status:"no_estimate",reason:"developer_installment",monthly_egp:null,spoken:null,inputs,price_evidence:{source_type:"developer",source_date:"2025-01-01",confirmed_at:"2025-01-02"}, payment_window:window};
   if(mode==="price_only")return Response.json(blocked);
   if(mode==="unknown")return Response.json({...blocked,reason:"unknown_reason"});
   if(mode==="phase_unknown")return Response.json({...blocked,payment_window:{...window,phase_unknown:true}});
   if(mode==="confirmed"||mode==="malformed_confirmed")return Response.json({...blocked,reason:"confirmed_payment",payment_window:{...window,base:[{
     method:"installments",years:12,down_payment_pct:5,stages:{big_payments:2,big_from:342000,big_to:342000},
     spoken:mode==="confirmed"?"المقدم 5%، و20 ألف شهري، ودفعة كل سنة 342 ألف، على 12 سنة":"20 ألف شهري"
   }]}});
   return Response.json({status:"ok",reason:null,monthly_egp:99000,spoken:"fixture 99000",inputs,price_evidence:{source_type:"developer",source_date:"2025-01-01",confirmed_at:"2025-01-02"}, payment_window:window});
 }
 unexpected.push([u.pathname,m]);throw Error("unexpected network request");
};
const {loadInventory}=await import("../src/lib/inventory.ts");
const {searchInventoryForVoice,getLastSearchVoicePayload}=await import("../src/hooks/usePropertySearch.ts");
const {voiceSearchOutput}=await import("../src/lib/voiceSearch.ts");
handler=(await import("../netlify/functions/mcp.js")).default;
let units=await loadInventory(true), cases=0;
const query="شقة في التجمع";
const test=async(q=query, list=units,signal)=>{
 const result=voiceSearchOutput(await searchInventoryForVoice(list,q,signal));
 const json=JSON.stringify(result);
 assert(!json.includes(first.id)&&!json.includes(other.id)&&!json.includes("SYNTHETIC_PRIVATE"));
 assert(!json.includes("down_payment")&&!json.includes("installments"));
 cases++;return result;
};
if(process.argv.includes("--baseline")){
 mode="repriced";const result=await test();
 assert.equal(requests.length,0);
 assert(result.options.some(x=>x.starting_price_egp===first.starting_price));
 console.log("Before: ordinary voice returned the cached price without an MCP check");
 process.exit(0);
}
for(const scenario of ["normal","price_only","confirmed","repriced","withdrawn","outage","invalid","unknown","phase_unknown","malformed_confirmed","network"]){
 mode=scenario; const start=requests.length, check=await test();
 assert.equal(requests.length,start+1);assert.equal(requests.at(-1).params.name,"search_properties");
 if(["normal","price_only","confirmed"].includes(scenario)){
   assert.equal(check.options.length,2);
   assert.equal(check.options[0].starting_price_egp,first.starting_price);
   assert.equal(check.exact_count,2);
   if(scenario==="confirmed")assert.match(check.options[0].payment.spoken,/342 ألف/);
   else assert.equal(check.options[0].payment,undefined,"no unsolicited estimate");
 }else{
   assert.equal(check.options.length,0);assert.equal(check.project_offers,undefined);assert.equal(check.project_experts,undefined);
   assert.equal(getLastSearchVoicePayload().options.length,0);
 }
}
mode="repriced_first";
const mixed=await test();assert.equal(mixed.options.length,1);assert.equal(mixed.options[0].project,other.project_name);
// A valid response without the new verification signal cannot be trusted.
mode="normal";
for(const mutation of [
 s=>s.results.forEach(x=>delete x.listing_verified),
 s=>s.results.forEach(x=>x.listing_verified=false),
 s=>s.results.forEach(x=>x.listing_verified="true"),
 s=>s.results.forEach(x=>x.starting_price_egp++),
 s=>s.results.forEach(x=>x.finishing="Changed"),
 s=>s.results.forEach(x=>x.match="unexpected"),
 s=>s.results.forEach(x=>x.payment_details.rough_monthly={status:"no_estimate",reason:"unknown_reason",monthly_egp:null,spoken:null}),
 s=>s.results.push(...s.results),
 s=>{s.query="different"},
]){alter=mutation;assert.equal((await test()).options.length,0);}
alter=null;
const stale=units.map(x=>({...x,starting_price:x.starting_price+1}));
assert.equal((await test(query,stale)).options.length,0);
const duplicates=[...units,...units.map(x=>({...x,id:x.id+"-other",delivery_text:"2031"}))];
assert.equal((await test(query,duplicates)).options.length,0);
const before=requests.length;
for(const q of ["x@example.invalid شقة","٠١٠ ٠٠٠٠ ٠٠٠٠ فيلا","012\u200b00000000","wa.me/123","iCity 38m"]){
 const result=await test(q);assert.equal(result.options.length,0);
}
assert.equal(requests.length,before);
const c=new AbortController();c.abort();await assert.rejects(searchInventoryForVoice(units,query,c.signal));cases++;
mode="normal";const newer=new AbortController();alter=()=>newer.abort();
await assert.rejects(searchInventoryForVoice(units,query,newer.signal));cases++;
assert.equal(getLastSearchVoicePayload().options.length,0);
assert.deepEqual(unexpected,[]);
console.log({cases,serverCalls:requests.length,syntheticPaymentReads:reads.length});
