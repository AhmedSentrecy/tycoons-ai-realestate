// Actual payment enrichment, mocked network, cold and warm synthetic caches.
// Baseline flag records the pre-patch eager project fanout.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
const origin="https://load-fixture.invalid";
process.env.SUPABASE_URL=origin;
process.env.VITE_SUPABASE_URL=origin;
process.env.SUPABASE_SERVICE_ROLE_KEY="fixture-only";
const baseline=process.argv.includes("--baseline");

const window={price_settled:true,phase_unknown:false,base:[],offers:[]};
let rpc,active,peak,metadataPeak,paymentPeak,reads,meta,fail,run=0,unitsByRaw,unexpected=[];
globalThis.fetch=async(input,opts={})=>{
 const u=new URL(input), method=opts.method||"GET";
 if(u.origin!==origin){unexpected.push("origin");throw Error("offline");}
 const payment=u.pathname==="/rest/v1/rpc/unit_rough_monthly"&&method==="POST";
 const metadata=["/rest/v1/projects","/rest/v1/project_experts_web"].includes(u.pathname)&&method==="GET";
 if(!payment&&!metadata){unexpected.push(u.pathname);throw Error("unexpected fixture read");}
 let row;
 if(payment){row=unitsByRaw.get(JSON.parse(opts.body).p_unit);assert(row);reads++;rpc++;paymentPeak=Math.max(paymentPeak,rpc);}
 else {reads++;meta++;metadataPeak=Math.max(metadataPeak,meta);}
 active++;peak=Math.max(peak,active);
 await new Promise(resolve=>setTimeout(resolve,5));
 active--;if(payment)rpc--;else meta--;
 if(payment){
  if(fail&&row.starting_price===10000000)return new Response(null,{status:503});
  return Response.json({status:"ok",reason:null,monthly_egp:99000,spoken:"fixture 99000",
   price_evidence:{source_type:"developer",source_date:"2025-01-01",confirmed_at:"2025-01-02"}, payment_window:window,inputs:{price:row.starting_price,down_payment:row.down_payment_text,installments:row.installments_text}});
 }
 return Response.json([]);
};
const {withPaymentDetails}=await import("../netlify/functions/_payment-details.js");
function setup(n,shared=false){
 const epoch=++run;const units=Array.from({length:n},(_,i)=>({
  id:`00000000-0000-4000-8000-${String(epoch*100+i).padStart(12,"0")}`,
  project_id:`p-${epoch}-${shared?0:i}`,project_name:"Example "+(shared?0:i),
  project_slug:"fixture",unit_type:"Apartment",availability_status:"available",
  starting_price:10000000+i*10000,down_payment_text:"5%",installments_text:"8 years"
 }));
 unitsByRaw=new Map(units.map(u=>[u.id,u]));
 return {byId:new Map(units.map((u,i)=>["sample-"+i,u])),entries:units.map((u,i)=>({
  unit_id:"sample-"+i,project:u.project_name,unit_type:u.unit_type,availability:"available",starting_price_egp:u.starting_price
 }))};
}
async function call(fixture,limit,failed=false){
 rpc=active=peak=metadataPeak=paymentPeak=reads=meta=0;fail=failed;
 const t=performance.now();
 const results=await withPaymentDetails(fixture.entries,fixture.byId,undefined,limit);
 const ms=performance.now()-t;
 assert.equal(active,0);assert.equal(rpc,0);assert.equal(meta,0);
 assert.deepEqual(results.map(x=>x.unit_id),fixture.entries.map(x=>x.unit_id));
 assert.equal(results.filter(x=>x.listing_verified===true).length,results.length-(failed?1:0));
 if(failed){assert.equal(results[0].starting_price_egp,undefined);assert.equal(results[0].payment_details.rough_monthly.reason,"payment_unavailable");}
 return {ms,peak,metadataPeak,paymentPeak,reads,results};
}
const median=a=>Number(a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)].toFixed(2));
let output=[];
const proof=createHash("sha256");
for(const n of [1,10,16,30]){
 const spans=[];
 for(let repetition=0;repetition<5;repetition++){
  const fixture=setup(n);
  const cold=await call(fixture,4);
  assert.equal(cold.reads,3*n);assert.equal(cold.paymentPeak,Math.min(4,n));
  assert.equal(cold.metadataPeak,2*(baseline?n:Math.min(4,n)));
  assert.equal(cold.peak,2*(baseline?n:Math.min(4,n))+Math.min(4,n));
  const warm=await call(fixture,4);
  // Each new request revalidates both project and payment data.
  assert.equal(warm.reads,3*n);assert.equal(warm.metadataPeak,2*Math.min(4,n));
  assert.equal(warm.peak,3*Math.min(4,n));assert.deepEqual(warm.results,cold.results);
  proof.update(JSON.stringify(cold.results));
  spans.push(cold.ms);
  if(repetition===0)output.push({n,mode:"cold",reads:cold.reads,peak:cold.peak,paymentPeak:cold.paymentPeak,metaPeak:cold.metadataPeak});
 }
 output.at(-1).medianMockMs=median(spans);
}
const oneProject=setup(16,true),cold=await call(oneProject,4);
assert.equal(cold.reads,18);assert.equal(cold.metadataPeak,2);
const failed=await call(setup(16),4,true);
assert.equal(failed.reads,49);assert.equal(failed.paymentPeak,4);
const unbounded=await call(setup(16),undefined);
assert.equal(unbounded.reads,48);assert.equal(unbounded.peak,48);
assert.deepEqual(unexpected,[]);
proof.update(JSON.stringify([cold.results,failed.results,unbounded.results]));
console.log(JSON.stringify({baseline,resultDigest:proof.digest("hex"),output,sharedProject:{reads:cold.reads,metaPeak:cold.metadataPeak},
 failed:{reads:failed.reads,peak:failed.peak,verified:15},unbounded:{reads:unbounded.reads,peak:unbounded.peak}},null,2));
