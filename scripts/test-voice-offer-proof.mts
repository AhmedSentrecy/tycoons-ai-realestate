// Offline: synthetic project configuration and checked MCP response. Ensure a
// browser from an older release cannot independently reintroduce an offer.
import assert from "node:assert/strict";
import showcase from "../content/project-showcase.json";
const baseline=process.argv.includes("--baseline");
const projects=showcase.projects as Record<string,unknown>;
const slug="synthetic-voice-offer";
const trial={valid_until:"2999-12-31",plans:[{title:"fixture offer",items:["Fixture term"]}]};
projects[slug]={name_en:"Synthetic project",offer:trial};
const first={id:"11111111-1111-4111-8111-111111111111",project_id:"fixture",project_slug:slug,project_name:"Synthetic project",
 developer:"Example",location:"New Cairo",unit_type:"Apartment",bedrooms_text:"2",area_sqm:120,finishing:"Finished",
 starting_price:10000000,down_payment_text:"5%",installments_text:"8 years",delivery_text:"2029",availability_status:"available",
 images:[],source_type:"fixture",last_updated_at:"2026-12-18"};
const second={...first,id:"22222222-2222-4222-8222-222222222222",area_sqm:125,starting_price:11000000};
const query="شقة في التجمع";
const origin="https://offer-proof.invalid";
process.env.SUPABASE_URL=origin;process.env.VITE_SUPABASE_URL=origin;process.env.SUPABASE_SERVICE_ROLE_KEY="fixture-only";
let requests=0,rows:Record<string,unknown>[]=[],updateDown=false,projectReads=0;
globalThis.fetch=async(input,opts={})=>{
 if(input!=="/mcp"){
  const u=new URL(String(input));assert.equal(u.origin,origin);
  assert(["/rest/v1/projects","/rest/v1/wa_project_updates"].includes(u.pathname));
  projectReads++;
  if(u.pathname.endsWith("wa_project_updates")&&updateDown)return new Response(null,{status:503});
  return Response.json([]);
 }
 requests++;
 const call=JSON.parse(String(opts.body));assert.equal(call.params.name,"search_properties");
 return Response.json({jsonrpc:"2.0",id:1,result:{isError:false,structuredContent:{query,results:rows}}});
};
const {inventoryUnitId}=await import("../src/lib/inventory.ts");
const {searchInventoryForVoice}=await import("../src/hooks/usePropertySearch.ts");
const {voiceOfferFor}=await import("../src/lib/voiceOffers.ts");
const {voiceSearchOutput}=await import("../src/lib/voiceSearch.ts");
const {paymentDetailsFor}=await import("../netlify/functions/_payment-details.js");
const units=[first,second] as any[];
const offer=voiceOfferFor(slug)!;
const proof={kind:offer.kind,title:offer.title,valid_until:offer.valid_until,plans:offer.plans,down_payment_breakdown:offer.down_payment_breakdown};
const quote={status:"ok",reason:null,monthly_egp:99000,spoken:"fixture approved estimate"};
const confirmed={status:"no_estimate",reason:"confirmed_payment",monthly_egp:null,spoken:null};
const entry=(item=first,offerProof?:unknown)=>({
 unit_id:inventoryUnitId(item as any),project:item.project_name,developer:item.developer,location:item.location,
 unit_type:item.unit_type,bedrooms:item.bedrooms_text,area_sqm:item.area_sqm,starting_price_egp:item.starting_price,
 finishing:item.finishing,down_payment:item.down_payment_text,installments:item.installments_text,delivery:item.delivery_text,
 listing_verified:true,availability:"available",match:"exact",
 payment_details:{rough_monthly:quote,...(offerProof===undefined?{}:{current_offer:offerProof})}
});
let cases=0;
async function test(expected:boolean,values:Record<string,unknown>[]){
 rows=values;
 const out=voiceSearchOutput(await searchInventoryForVoice(units,query));
 const options=out.options as any[];
 assert(options.length>0,"unit may remain available without a project offer");
 assert.equal(Array.isArray(out.project_offers)&&out.project_offers.length===1,expected);
 assert.equal(options.every(x=>x.current_offer==="confirmed_offer"),expected);
 assert.equal(options.every(x=>x.current_offer_project==="Synthetic project"),expected);
 if(!expected)assert.equal(out.offer_instruction,undefined);
 cases++;return out;
}
try{
 if(baseline){
  await test(true,[entry()]);console.log("Before: local offer restored without server proof");process.exit(0);
 }
 const actual=await paymentDetailsFor(first);
 assert.equal(actual?.current_offer,undefined);
 await test(false,[entry(first,actual?.current_offer)]);
 updateDown=true;
 const unavailable=await paymentDetailsFor(first);
 await test(false,[entry(first,unavailable?.current_offer)]);
 updateDown=false;
 await test(false,[entry()]);
 for(const changed of [
   {...proof,kind:"fixed_plan"},{...proof,title:"different"},{...proof,plans:["changed"]},
   {...proof,valid_until:"2999-12-30"},{...proof,down_payment_breakdown:"different"},
   {...proof,plans:[]},null,{},false,
 ])await test(false,[entry(first,changed)]);
 await test(false,[entry(first,proof),entry(second,proof)]);
 await test(false,[entry(first,proof),entry(second)]);
 await test(false,[entry(first),entry(second,proof)]);
 await test(false,[{...entry(),payment_details:{rough_monthly:confirmed,confirmed_payment:{spoken:"fixture unit plan"}}}]);
 trial.valid_until="2000-01-01";
 await test(false,[entry(first,proof)]);
 assert.equal(requests,cases);
 console.log({cases,requests,projectReads,oldOfferFallbackBlocked:true});
}finally{delete projects[slug];}
