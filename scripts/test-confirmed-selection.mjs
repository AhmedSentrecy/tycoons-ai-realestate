// Apply selection-payment.patch on a disposable website #313 checkout (97265e2).
// Node 24, no network. Test real handlers/payment code, substitute only unrelated
// project metadata, usage logging, inventory and RPC responses.
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
const baseline=process.argv.includes('--baseline');
const dir=resolve('netlify/functions');
const require=createRequire(dir+'/mcp.js');
const load=s=>import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'));
const source=name=>readFileSync(dir+'/'+name+'.js','utf8')
 .replace(/^import [^;]+;/gm,s=>s.includes('"node:')?s:'');
const origin='https://fixture.invalid';
Object.assign(process.env,{VITE_SUPABASE_URL:origin,SUPABASE_URL:origin,SUPABASE_SERVICE_ROLE_KEY:'offline'});
const rows=[1,2,3].map(n=>({id:'00000000-0000-4000-8000-00000000000'+n,external:'unit_'+String(n).repeat(16),
 project_name:'Fixture '+n,developer:'Fixture developer',unit_type:'Apartment',availability_status:'available',
 area_sqm:100+n*10,starting_price:10550000,down_payment_text:'5% + 5% after 3 months',installments_text:'8 years',images:[]}));
const special=rows[1],id=special.external,ids=rows.map(x=>x.external);
const staged='المقدم 5%، و20 ألف شهري، ودفعة كل سنة 342 ألف، على 12 سنة';
const basePlan={spoken:staged,method:'installments',years:12,down_payment_pct:5,stages:{big_payments:3,big_from:342000,big_to:342000}};
const window={price_settled:true,phase_unknown:false,base:[],offers:[]};
const payload=r=>({status:'ok',reason:null,monthly_egp:99000,spoken:'حوالي 99 ألف في الشهر تقريبًا',price_evidence:{source_type:"developer",source_date:"2025-01-01",confirmed_at:"2025-01-02"}, payment_window:window,
 inputs:{price:r.starting_price,down_payment:r.down_payment_text,installments:r.installments_text}});
let mode='confirmed',patch={},reads=[],unexpected=[],usage=[];
globalThis.fetch=async(url,opts)=>{
 const r=rows.find(x=>opts.body===JSON.stringify({p_unit:x.id}));
 if(!r||url!==origin+'/rest/v1/rpc/unit_rough_monthly'||opts.method!=='POST'){
  unexpected.push('unexpected request');throw Error('offline');
 }
 reads.push(r.external);
 if(r!==special)return Response.json(payload(r));
 if(mode==='outage')return new Response(null,{status:503});
 const good=payload(r0());
 const confirmed={...good,status:'no_estimate',reason:'confirmed_payment',monthly_egp:null,spoken:null,
  payment_window:{...window,base:[basePlan],offers:[
   {...basePlan,valid_until:'2000-01-01',spoken:'expired offer'},
   {...basePlan,valid_until:'2099-01-01',spoken:'عرض ساري: '+staged}]}};
 if(mode==='confirmed')return Response.json({...confirmed,...patch});
 if(mode==='rough')return Response.json({...good,...patch});
 if(mode==='withdrawn')return Response.json({reason:'unit_unavailable'});
 if(mode==='no_estimate')return Response.json({...good,status:'no_estimate',reason:'developer_installment',monthly_egp:null,spoken:null,...patch});
 return Response.json({});
};
function r0(){return {...special}}
globalThis.deps={windowFetch:require('./_payment-window-fetch.cjs'),windowText:require('./_payment-window.cjs'),
 inventoryUnitId:r=>r.external,loadInventory:async()=>rows,inventoryStats:r=>({total:r.length}),
 parseSearchQuery:()=>({monthlyInstallmentMax:null}),
 searchInventory:r=>({exact:r.filter(x=>x===special).map(unit=>({unit,matchReasons:[],differences:[]})),
 alternatives:[],totalExact:1,totalAlternatives:0,criteria:{installmentsYearsMin:null,downPaymentMax:null,downPaymentCashMax:null,monthlyInstallmentMax:null}}),
 loadMcpInventory:async()=>({units:rows,
  byId:new Map(rows.filter(r=>mode!=='missing'||r!==special).map(r=>[r.external,r])),ambiguous:new Map(mode==='ambiguous'?[[id,'clarify']]:[])}),
 paymentDetailsFor:()=>({}),projectExpertFor:()=>null,recordAgentToolCall:async x=>usage.push(x),agentResultCount:()=>0};
globalThis.deps.listingTermsDigest=existsSync(resolve('src/lib/listingTerms.ts')) ?
 (await import('../src/lib/listingTerms.ts')).listingTermsDigest : undefined;
globalThis.deps.withConfirmedPayment=(await load('const {windowFetch,windowText,listingTermsDigest}=globalThis.deps;\n'+source('_payment-details'))).withConfirmedPayment;
globalThis.deps.withPaymentDetails=async (entries,map)=>Promise.all(entries.map(e=>globalThis.deps.withConfirmedPayment(e,map.get(e.unit_id),{})));
const defPath=resolve('src/lib/mcpToolDefinitions.ts');
const defSource=existsSync(defPath)?readFileSync(defPath,'utf8').replaceAll('export const','const'):'';
const fn=(await load(defSource+'\nconst {windowFetch,inventoryUnitId,loadInventory,inventoryStats,parseSearchQuery,searchInventory,loadMcpInventory,paymentDetailsFor,projectExpertFor,withConfirmedPayment,withPaymentDetails,recordAgentToolCall,agentResultCount}=globalThis.deps;\nconst buildRevision="";\n'+source('mcp'))).default;
let count=0;
async function rpc(name,args){
 const res=await fn(new Request(origin+'/mcp',{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),{});
 assert.equal(res.status,200);
 const d=(await res.json()).result;
 assert(d);
 const body=d.structuredContent;
 assert(!JSON.stringify(d).includes(special.id));
 if(d.isError)return null;
 assert.deepEqual(body,JSON.parse(d.content[0].text));
 count++;
 return body;
}
const compare=()=>rpc('compare_properties',{unit_ids:ids});
const calculate=()=>rpc('calculate_payment_plan',{unit_id:id,installment_years:8,down_payment_percent:5,payments_per_year:12});
const details=()=>rpc('get_property_details',{unit_id:id});
const link=()=>rpc('create_whatsapp_inquiry',{unit_ids:ids});
let cases=0;
const warn=console.warn;
console.warn=()=>{};
try {
 const original=await details();
 assert.match(original.property.payment_details.confirmed_payment.spoken,/342 ألف/);
 const before=reads.length;
 const cmp=await compare(),calc=await calculate();
 if(baseline){
  assert.equal(reads.length,before);
  assert.equal(cmp.comparison[1].installments,'8 years');
  assert.equal(cmp.comparison[1].payment_details,undefined);
  assert.equal(calc.equal_installment_egp,104401);
  console.log('Baseline: comparison exposes stale terms; ID calculator derives a different monthly figure.');
 }else{
  assert.equal(reads.length,before+4);
  const cp=cmp.comparison[1];
  assert.equal(cp.down_payment,undefined);
  assert.equal(cp.installments,undefined);
  assert.equal(cp.payment_details.confirmed_payment.spoken,original.property.payment_details.confirmed_payment.spoken);
  assert.deepEqual(calc.payment_details,cp.payment_details);
  assert.equal(calc.equal_installment_egp,undefined);
  assert(!JSON.stringify(calc).includes('expired offer'));
  assert.match(calc.payment_details.confirmed_payment.spoken,/342 ألف/);
  assert.equal((await link()).sent,false);
  cases+=4;
  mode='rough';patch={};
  const raw=await calculate(), matches=await compare();
  assert.equal(raw.payment_details.rough_monthly.monthly_egp,99000);
  assert.deepEqual(raw.payment_details,matches.comparison[1].payment_details);
  assert.equal(raw.equal_installment_egp,undefined);
  cases+=2;
  mode='no_estimate';patch={};
  const view=await compare(), no=await calculate();
  assert.equal(view.comparison[1].starting_price_egp,special.starting_price);
  assert.equal(view.comparison[1].payment_details.rough_monthly.reason,'developer_installment');
  assert.equal(view.comparison[1].installments,undefined);
  assert.equal(no.payment_details.rough_monthly.monthly_egp,null);
  assert.equal(no.equal_installment_egp,undefined);
  assert.equal((await link()).sent,false);
  cases+=3;
  const bad=[
   ['confirmed',{payment_window:{...window,base:[{...basePlan,spoken:'20 ألف شهري'}]}}],
   ['confirmed',{payment_window:{...window,base:[basePlan],price_settled:false}}],
   ['confirmed',{payment_window:{...window,base:[basePlan],phase_unknown:true}}],
   ['confirmed',{inputs:{...payload(special).inputs,price:11000000}}],
   ['confirmed',{monthly_egp:104000}],['confirmed',{spoken:'wrong'}],
   ['rough',{reason:'unexpected'}],
   ['rough',{inputs:{...payload(special).inputs,installments:'9 years'}}],
   ['rough',{monthly_egp:0}],['no_estimate',{reason:'unsettled_price'}],
   ['no_estimate',{reason:'other'}],['no_estimate',{inputs:{price:special.starting_price}}],
   ['no_estimate',{spoken:'bad'}],['withdrawn',{}],['outage',{}],['missing',{}],['ambiguous',{}],['malformed',{}]
  ];
  for(const [m,p] of bad){
   mode=m;patch=p;
   assert.equal(await compare(),null,m);
   assert.equal(await calculate(),null,m);
   assert.equal(await link(),null,m);
   cases+=3;
  }
  mode='rough';patch={};
  const saved=special.availability_status;special.availability_status='sold';
  assert.equal(await compare(),null);assert.equal(await calculate(),null);assert.equal(await link(),null);
  special.availability_status=saved;cases+=3;
  const start=reads.length;
  const manual=await rpc('calculate_payment_plan',{price_egp:1200000,installment_years:5,payments_per_year:12});
  assert.equal(manual.equal_installment_egp,20000);
  assert.equal(manual.source_property,null);
  assert.equal((await rpc('create_whatsapp_inquiry',{request:'fixture'})).sent,false);
  assert.equal(reads.length,start);cases+=2;
  assert.equal(await rpc('calculate_payment_plan',{unit_id:id,price_egp:1000000,installment_years:5}),null);
  assert.equal(await rpc('compare_properties',{unit_ids:[id,id]}),null);cases+=2;
  for(const bad of [{unit_id:id,price_egp:0},{unit_id:id+' '},{unit_id:null},{price_egp:-1},{price_egp:'1200000'}]){
   assert.equal(await rpc('calculate_payment_plan',{installment_years:8,...bad}),null);
   cases++;
  }
  assert.deepEqual(unexpected,[]);
  console.log({cases,successfulResponses:count,mockReads:reads.length});
 }
} finally {console.warn=warn}


// Exercise the registered WebMCP tools against the same actual server handlers
// in-process. The fake fetch has no access to network, storage, models or messaging.
if(!baseline){
 const registered=new Map();
 globalThis.document={modelContext:{provideContext({tools}){
  for(const t of tools) {assert(!registered.has(t.name));registered.set(t.name,t)}
 }}};
 const webSource=readFileSync(resolve('src/lib/webmcp.ts'),'utf8').replace(/^import [^;]+;/gm,'');
 const browser=await load(defSource+'\nconst {parseSearchQuery,recordAgentToolCall,agentResultCount}=globalThis.deps;const mentionsPayment=()=>false;\n'+stripTypeScriptTypes(webSource));
 await browser.registerWebMcpTools();
 await browser.registerWebMcpTools();
 assert.equal(registered.size,6);
 const listed=await fn(new Request(origin+'/mcp',{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})}),{});
 const serverTools=(await listed.json()).result.tools;
 for(const t of serverTools){
  const b=registered.get(t.name);
  assert.equal(b.description,t.description);assert.deepEqual(b.inputSchema,t.inputSchema);
  assert.equal(b.annotations.readOnlyHint,true);
 }
 const offline=globalThis.fetch;
 let transport='server',delegations=0,failures=0,parity=0;
 globalThis.fetch=async(url,opts)=>{
  if(url!=='/mcp')return offline(url,opts);
  delegations++;
  assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
  assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(opts.cache,'no-store');
  assert.equal(opts.headers['X-Tycoons-Channel'],'webmcp');
  const call=JSON.parse(opts.body);
  assert.equal(call.method,'tools/call');assert(registered.has(call.params.name));
  if(transport==='network')throw Error('offline');
  if(transport==='503')return new Response(null,{status:503});
  if(transport==='malformed')return new Response('{');
  if(transport==='wrong_id')return Response.json({jsonrpc:'2.0',id:'wrong',result:{isError:false,structuredContent:{price:1}}});
  if(transport==='error')return Response.json({jsonrpc:'2.0',id:call.id,result:{isError:true,structuredContent:{price:1}}});
  if(transport==='no_content')return Response.json({jsonrpc:'2.0',id:call.id,result:{isError:false}});
  return fn(new Request(origin+url,{method:opts.method,headers:opts.headers,body:opts.body}),{});
 };
 const normalize=(name,result)=>{
  if(name!=='create_whatsapp_inquiry'||!result)return result;
  assert.equal(result.sent,false);
  const parsed=new URL(result.url);
  const text=parsed.searchParams.get('text').replace(/Tracking ID: wa_mcp_[a-f0-9]{10}/,'Tracking ID: fixture');
  return {...result,url:text,tracking_id:'fixture'};
 };
 const argsByTool={get_inventory_summary:{},search_properties:{query:'Fixture'},
  get_property_details:{unit_id:id},compare_properties:{unit_ids:ids},
  calculate_payment_plan:{unit_id:id},create_whatsapp_inquiry:{unit_ids:ids}};
 const warning=console.warn;console.warn=()=>{};
 try{
  for(const [m,p] of [['confirmed',{}],['rough',{}],['no_estimate',{}],
     ['rough',{inputs:{...payload(special).inputs,price:1}}],['withdrawn',{}],['outage',{}],['ambiguous',{}]]){
   mode=m;patch=p;
   for(const [name,args] of Object.entries(argsByTool)){
    const direct=await rpc(name,args);
    const count=usage.length,start=delegations;
    if(direct){
     const indirect=await registered.get(name).execute(args);
     assert.deepEqual(normalize(name,indirect),normalize(name,direct),m+'/'+name);
    } else await assert.rejects(registered.get(name).execute(args));
    assert.equal(delegations,start+1);
    assert.equal(usage.length,count+1);assert.equal(usage.at(-1).channel,'webmcp');
    assert.equal(usage.at(-1).tool,name);
    parity++;
   }
  }
  for(transport of ['network','503','malformed','wrong_id','error','no_content']){
   for(const name of Object.keys(argsByTool)){
    const count=usage.length, start=reads.length;
    await assert.rejects(registered.get(name).execute(argsByTool[name]));
    assert.equal(usage.length,count);assert.equal(reads.length,start);failures++;
   }
  }
 }finally{globalThis.fetch=offline;console.warn=warning}
 assert.deepEqual(unexpected,[]);
 console.log({browserTools:registered.size,parity,failures,delegations});
}
