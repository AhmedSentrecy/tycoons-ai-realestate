// Actual project enrichment and Cairo cutoff. Simulate PostgREST only.
import assert from "node:assert/strict";
import showcase from "../content/project-showcase.json";
import windows from "../netlify/functions/_payment-window.cjs";
const origin = "https://project-fixture.invalid";
process.env.SUPABASE_URL = process.env.VITE_SUPABASE_URL = origin;
process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-only";
const projects = showcase.projects as Record<string,unknown>;
const slug = "synthetic-freshness";
projects[slug] = { name_en:"Sample", offer:{valid_until:"2099-12-31",plans:[{title:"fixture offer"}]} };
const before = Date.parse("2026-12-31T23:59:59+02:00");
let reads=0, failed=false, delivery="2031";
const unexpected: string[] = [];
globalThis.fetch = async(input,opts={}) => {
  const u=new URL(String(input));
  if (u.origin!==origin || (opts.method||"GET")!=="GET" || u.pathname!=="/rest/v1/projects") {
    unexpected.push(u.pathname);
    throw Error("blocked");
  }
  reads++;
  assert.equal(opts.cache,"no-store");
  await new Promise(resolve=>setTimeout(resolve,5));
  if(failed) return new Response(null,{status:503});
  return Response.json([{delivery_text:delivery,down_payment_text:"19%",installments_text:"20 years",description:"fake"}]);
};
const {paymentDetailsFor}=await import("../netlify/functions/_payment-details.js");
const get=()=>paymentDetailsFor({project_id:"one",project_slug:slug});
try {
  const rows=await Promise.all(Array.from({length:8},get));
  assert.equal(reads,1);
  assert(rows.every(x=>x.project_plan.delivery==="2031"));
  assert.doesNotMatch(JSON.stringify(rows),/19%|20 years|fake|fixture offer|current_offer/);
  delivery="2032";
  assert.equal((await get()).project_plan.delivery,"2032");
  failed=true;
  assert.equal(await get(),null);
  failed=false;
  assert.equal((await get()).project_plan.delivery,"2032");
  const win=windows.publicWindow({price_settled:true,phase_unknown:false,base:[{spoken:"base"}],
    offers:["2026-12-31","2026-02-30","2026-12-31junk",null].map(valid_until=>({spoken:"timed",valid_until}))});
  assert.equal(windows.windowLines(win,new Date(before)).offers.length,1);
  assert.equal(windows.windowLines(win,new Date(before+1000)).offers.length,0);
  assert.deepEqual(unexpected,[]);
  console.log("Fresh project context with no advertised terms, Cairo midnight, fault and recovery passed");
} finally { delete projects[slug]; }
