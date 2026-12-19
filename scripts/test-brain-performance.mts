// Offline synthetic SQL and rendering fixture; no Supabase or live service.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readBrainPerformance } from "../server/tycoons-admin/brain-performance.ts";
import { brainAction } from "../server/tycoons-admin/brain.ts";
import { PerformanceReport } from "../src/components/admin/BrainPerformanceTab.tsx";
import { isPerformanceReport } from "../src/lib/brainPerformance.ts";
Object.assign(globalThis,{React});
const db=new PGlite();
const privateText="SYNTHETIC_PRIVATE_NOT_FOR_OUTPUT";
const now=new Date("2026-12-19T00:05:00+02:00");
const calls:{sql:string;args:string[]}[]=[];
const query=async(sql:string,args:string[])=>{
  assert.match(sql,/^with window_end/);
  assert.doesNotMatch(sql,/\b(insert|update|delete|drop|alter|truncate)\b/i);
  assert.deepEqual(args,[now.toISOString()]);
  calls.push({sql,args});
  return (await db.query(sql,args)).rows as Record<string,unknown>[];
};
let cases=0;
function checked(){cases++}
function reportOf(v: Awaited<ReturnType<typeof readBrainPerformance>>){
  assert.equal(v.status,200);assert.ok(isPerformanceReport(v.data));return v.data;
}
try{
 await db.exec(`
 create schema tycoons_crm;
 create table tycoons_crm.messages(id int,conversation_id text,created_at timestamptz,sender_type text,ai_generated boolean,status text,body text);
 create table public.agent_tool_calls(created_at timestamptz,channel text,ok boolean,query text,tool text);
 create table public.orb_ai_usage(created_at timestamptz,ok boolean,cost_usd numeric,error text);
 create table public.ai_usage(created_at timestamptz,cost_usd numeric,content text);
 create table public.units(id text,availability_status text,last_updated_at timestamptz,description text);
 `);
 for(const [i,age] of [0,86400000,86401000,604800000,604801000,null,-1000].entries()){
  await db.query("insert into public.units values($1,'available',$2,$3)",["unit-fixture-"+i,age===null?null:new Date(now.getTime()-age).toISOString(),privateText]);
 }
 await db.query("insert into public.units values('sold-fixture','sold',$1,$2)",[now.toISOString(),privateText]);
 const messages=[
  [1,"a","2026-12-18T23:56:00+02:00","customer",false,"read"],
  [2,"a","2026-12-18T23:57:00+02:00","bot",true,"sent"], // 60s
  [3,"a","2026-12-18T23:58:00+02:00","bot",true,"read"], // consecutive, unsampled
  [4,"b","2026-12-18T23:50:00+02:00","customer",false,"read"],
  [5,"b","2026-12-18T23:52:00+02:00","bot",true,"delivered"], // 120s
  [6,"c","2026-12-18T23:55:00+02:00","customer",false,"read"],
  [7,"c","2026-12-18T23:56:00+02:00","bot",true,"failed"],
  [8,"d","2026-12-18T23:59:00+02:00","customer",false,"read"],
  [9,"d","2026-12-19T00:01:00+02:00","bot",true,"sent"], // Cairo midnight
  [10,"d","2026-12-19T00:06:00+02:00","bot",true,"failed"], // future ignored
  [11,"e","2026-12-12T23:59:00+02:00","customer",false,"read"],
  [12,"e","2026-12-13T00:01:00+02:00","bot",true,"sent"], // preceding day
  [13,"f","2026-12-12T23:50:00+02:00","bot",true,"failed"], // out of range
  [14,"g","2026-12-18T22:00:00+02:00","bot",false,"sent"], // not AI
 ];
 for(const row of messages) await db.query("insert into tycoons_crm.messages values($1,$2,$3,$4,$5,$6,$7)",[...row,privateText]);
 for(const [channel,ok,stamp] of [
  ["mcp",true,"2026-12-18T23:20:00+02:00"],["mcp",false,"2026-12-18T23:21:00+02:00"],
  ["webmcp",true,"2026-12-19T00:01:00+02:00"],["unlisted",false,"2026-12-19T00:01:00+02:00"],
  ["mcp",false,"2026-12-19T00:06:00+02:00"]]){
  await db.query("insert into public.agent_tool_calls values($1,$2,$3,$4,$4)",[stamp,channel,ok,privateText]);
 }
 await db.query("insert into public.orb_ai_usage values($1,true,0.05,$2),($1,false,null,$2),($1,true,0,$2)",["2026-12-18T23:41:00+02:00",privateText]);
 await db.query("insert into public.ai_usage values($1,0.07,$2),($1,null,$2)",["2026-12-18T23:42:00+02:00",privateText]);
 for(const role of ["editor","proposer","unknown","OWNER"]){
   assert.equal((await readBrainPerformance(role,query,now)).status,403);
   assert.equal((await brainAction(role,"brain_performance",{},query)).status,403);checked();
 }
 assert.equal(calls.length,0);
 assert.equal((await readBrainPerformance("owner",query,new Date(NaN))).status,400);checked();
 const report=reportOf(await readBrainPerformance("owner",query,now));
 assert.equal(calls.length,5);
 assert.deepEqual(report.days,["2026-12-19","2026-12-18","2026-12-17","2026-12-16","2026-12-15","2026-12-14","2026-12-13"]);
 assert.ok(report.current_day_partial);assert.ok(report.sources.every(x=>x.status==="ok"));checked();
 const expectedAge={status:"ok",n:7,missing:1,future:1,within_24h:2,within_7d:2,older:1,newest_record:"2026-12-18T22:05:00Z"};
 assert.deepEqual(report.inventory,expectedAge);checked();
 const row=(src:string,day:string)=>report.sources.find(s=>s.src===src)!.rows.find(r=>r.day===day)!;
 assert.deepEqual(row("crm","2026-12-18"),{day:"2026-12-18",n:4,failed:1,sample:2,p50:90,p90:114,cost:null,last_seen:"2026-12-18T21:58:00Z"});checked();
 for(const day of ["2026-12-19","2026-12-13"]){
  assert.equal(row("crm",day).n,1);assert.equal(row("crm",day).p50,120);assert.equal(row("crm",day).sample,1);checked();
 }
 assert.deepEqual(row("crm","2026-12-17"),{day:"2026-12-17",n:0,failed:0,sample:0,p50:null,p90:null,cost:null,last_seen:null});checked();
 assert.equal(row("mcp","2026-12-18").n,2);assert.equal(row("mcp","2026-12-18").failed,1);
 assert.equal(row("webmcp","2026-12-19").n,1);assert.equal(row("mcp","2026-12-19").n,0);checked();
 assert.equal(row("orb","2026-12-18").cost,.05);assert.equal(row("orb","2026-12-18").sample,2);assert.equal(row("orb","2026-12-18").n,3);assert.equal(row("orb","2026-12-18").failed,1);checked();
 assert.equal(row("usage","2026-12-18").cost,.07);assert.equal(row("usage","2026-12-18").sample,1);assert.equal(row("usage","2026-12-18").failed,null);assert.equal(row("usage","2026-12-19").cost,null);checked();
 assert.ok(!JSON.stringify(report).includes(privateText));assert.equal(report.not_measured.length,7);checked();
 const partial=reportOf(await readBrainPerformance("owner",async(sql,args)=>{
  if(sql.includes("public.orb_ai_usage"))throw Error(privateText);
  return query(sql,args);
 },now));
 assert.equal(partial.sources.find(s=>s.src==="orb")?.status,"unavailable");
 assert.equal(partial.sources.find(s=>s.src==="orb")?.rows.length,0);assert.equal(partial.sources.find(s=>s.src==="usage")?.status,"ok");
 assert.ok(!JSON.stringify(partial).includes(privateText));checked();
 const missing=reportOf(await readBrainPerformance("owner",async()=>{throw Error(privateText)},now));
 assert.ok(missing.sources.every(s=>s.status==="unavailable"&&s.rows.length===0));assert.deepEqual(missing.inventory,{status:"unavailable"});checked();
 const ageFailure=reportOf(await readBrainPerformance("owner",async(sql,args)=>{
  if(sql.includes("public.units"))throw new Error(privateText);return query(sql,args);
 },now));
 assert.deepEqual(ageFailure.inventory,{status:"unavailable"});assert.ok(ageFailure.sources.every(s=>s.status==="ok"));checked();
 await db.exec("update public.units set availability_status='archived' where availability_status='available'");
 const empty=reportOf(await readBrainPerformance("owner",query,now));
 assert.deepEqual(empty.inventory,{status:"ok",n:0,missing:0,future:0,within_24h:0,within_7d:0,older:0,newest_record:null});checked();
 await db.exec("update public.units set availability_status='available' where availability_status='archived'");
 for(const bad of [{...expectedAge,n:6},{...expectedAge,older:-1},{...expectedAge,newest_record:null},{...expectedAge,newest_record:"2026-12-18T22:05:01Z"},{...expectedAge,newest_record:"invalid"},{...expectedAge,newest_record:"2026-12-10T22:05:00Z"}]){
  const r=reportOf(await readBrainPerformance("owner",async(sql,args)=>sql.includes("public.units")?[bad]:query(sql,args),now));
  assert.deepEqual(r.inventory,{status:"unavailable"});assert.ok(r.sources.every(s=>s.status==="ok"));checked();
 }
 const clean=reportOf(await readBrainPerformance("owner",async(sql,args)=>sql.includes("public.units")?[{...expectedAge,description:privateText}]:query(sql,args),now));
 assert.deepEqual(clean.inventory,expectedAge);assert.ok(!JSON.stringify(clean).includes(privateText));checked();
 const good={...row("crm","2026-12-18"),src:"crm"};
 for(const bad of [[{...good,n:-1}],[{...good,failed:9}],[{...good,sample:9}],[{...good,p90:1}],[{...good,cost:2}],[{...good,day:"2026-12-20"}],[{...good,last_seen:"2026-12-19T00:00:00Z"}],[good,good],[{...good,src:"usage"}],[{...good,n:Infinity}]]){
   const v=reportOf(await readBrainPerformance("owner",async(sql,args)=>sql.includes("tycoons_crm.messages")?bad:query(sql,args),now));
   assert.equal(v.sources[0].status,"unavailable");assert.ok(v.sources.slice(1).every(s=>s.status==="ok"));checked();
 }
 const extras=reportOf(await readBrainPerformance("owner",async(sql,args)=>sql.includes("tycoons_crm.messages")?[{...good,body:privateText}]:query(sql,args),now));
 assert.ok(!JSON.stringify(extras).includes(privateText));checked();
 let routes=0;
 const route=await brainAction("owner","brain_performance",{action:"brain_edit_draft",proposal:privateText},async(sql,args)=>{
   assert.match(sql,/^with window_end/);assert.equal(args.length,1);routes++;return [];
 });
 assert.equal(route.status,200);assert.equal(routes,5);assert.ok(isPerformanceReport(route.data));checked();
 for(const bad of [null,{}, {...report,checked:"bad"}, {...report,sources:[]}, {...report,inventory:{...expectedAge,n:5}}, {...report,inventory:{...expectedAge,newest_record:privateText}}, {...report,sources:[...report.sources.slice(0,4),report.sources[0]]}, {...report,sources:[{...report.sources[0],rows:[]},...report.sources.slice(1)]}]){
   assert.equal(isPerformanceReport(bad),false);checked();
 }
 const html=renderToStaticMarkup(React.createElement(PerformanceReport,{report:partial}));
 for(const label of ["آخر ٧ أيام","القياس غير متاح. مش صفر.","آخر نشاط ليس دليلًا","تكلفة مسجلة","متوسط التكلفة المقاسة","نسبة الفشل المسجل","غير مقاس","2026-12-19","فروق القنوات","عمر سجلات المخزون المتاحة","تاريخ مستقبلي","مش وقت جلب نسخة القناة"])assert.ok(html.includes(label),label);
 assert.ok(!html.includes(privateText)&&!html.includes("NaN")&&!html.includes("Infinity"));checked();
 const {inventory:_old,...legacy}=report;
 assert.ok(isPerformanceReport(legacy));
 const oldHtml=renderToStaticMarkup(React.createElement(PerformanceReport,{report:legacy}));
 assert.ok(oldHtml.includes("تاريخ سجلات المخزون غير متاح. مش صفر."));checked();
 console.log(`PASS ${cases} isolated SQL, authorization, data validation and SSR cases; no live connection`);
}finally{await db.close()}
