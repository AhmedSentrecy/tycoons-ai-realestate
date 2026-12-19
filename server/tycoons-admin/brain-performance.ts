// Aggregate-only, owner-gated read. The query adapter is injected: no write
// capability, credentials or external connections are needed by the test.
type Query = (statement: string, args: string[]) => Promise<Record<string, unknown>[]>;
type Source = "crm" | "mcp" | "webmcp" | "orb" | "usage";
const sources: Source[] = ["crm", "mcp", "webmcp", "orb", "usage"];
const cairo = (value: Date) => new Intl.DateTimeFormat("en-CA", {timeZone:"Africa/Cairo",year:"numeric",month:"2-digit",day:"2-digit"}).format(value);
const range = `with window_end as (
  select $1::timestamptz as asof, (($1::timestamptz at time zone 'Africa/Cairo')::date - 6) as first_day
)`;
const last = `to_char(max(created_at) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as last_seen`;
const crm = `${range}, turns as (
  select m.created_at,m.sender_type,m.ai_generated,m.status,
    lag(m.created_at) over w as prev,lag(m.sender_type) over w as who
  from tycoons_crm.messages m,window_end d
  where m.created_at>=((first_day-1)::timestamp at time zone 'Africa/Cairo') and m.created_at<=asof
  window w as (partition by m.conversation_id order by m.created_at,m.id)
), measured as (
 select *, (who='customer' and status in ('read','delivered','sent')) as sampled
 from turns,window_end where ai_generated is true and sender_type='bot'
 and created_at>=(first_day::timestamp at time zone 'Africa/Cairo')
)
select (created_at at time zone 'Africa/Cairo')::date::text as day,'crm' as src,
 count(*)::int as n,count(*) filter(where status='failed')::int as failed,
 count(*) filter(where sampled)::int as sample,
 round((percentile_cont(0.5) within group(order by extract(epoch from created_at-prev)) filter(where sampled))::numeric,1)::float8 as p50,
 round((percentile_cont(0.9) within group(order by extract(epoch from created_at-prev)) filter(where sampled))::numeric,1)::float8 as p90,
 null::float8 as cost,${last}
from measured group by 1`;
const tools = `${range}
select (created_at at time zone 'Africa/Cairo')::date::text as day,channel as src,
 count(*)::int as n,count(*) filter(where ok=false)::int as failed,
 null::int as sample,null::float8 as p50,null::float8 as p90,null::float8 as cost,${last}
from public.agent_tool_calls,window_end
where channel in ('mcp','webmcp') and created_at>=(first_day::timestamp at time zone 'Africa/Cairo') and created_at<=asof
group by 1,2`;
const orb = `${range}
select (created_at at time zone 'Africa/Cairo')::date::text as day,'orb' as src,
 count(*)::int as n,count(*) filter(where ok=false)::int as failed,
 count(cost_usd)::int as sample,null::float8 as p50,null::float8 as p90,sum(cost_usd)::float8 as cost,${last}
from public.orb_ai_usage,window_end where created_at>=(first_day::timestamp at time zone 'Africa/Cairo') and created_at<=asof group by 1`;
const usage = `${range}
select (created_at at time zone 'Africa/Cairo')::date::text as day,'usage' as src,
 count(*)::int as n,null::int as failed,count(cost_usd)::int as sample,
 null::float8 as p50,null::float8 as p90,sum(cost_usd)::float8 as cost,${last}
from public.ai_usage,window_end where created_at>=(first_day::timestamp at time zone 'Africa/Cairo') and created_at<=asof group by 1`;

// One scan of currently labelled available rows, not a proof of developer
// availability or the age of any cached channel snapshot. Buckets are
// diagnostic only and do not change unit status.
const inventory = `${range}, stock as (
  select last_updated_at::timestamptz as stamp from public.units where availability_status='available'
)
select count(*)::int as n, count(*) filter(where stamp is null)::int as missing,
 count(*) filter(where stamp>asof)::int as future,
 count(*) filter(where stamp<=asof and stamp>=asof-interval '24 hours')::int as within_24h,
 count(*) filter(where stamp<asof-interval '24 hours' and stamp>=asof-interval '168 hours')::int as within_7d,
 count(*) filter(where stamp<asof-interval '168 hours')::int as older,
 to_char(max(stamp) filter(where stamp<=asof) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as newest_record
from stock,window_end`;
type InventoryAge = {status:"unavailable"} | {status:"ok";n:number;missing:number;future:number;within_24h:number;within_7d:number;older:number;newest_record:string|null};
async function readInventoryAge(query:Query,now:Date):Promise<InventoryAge>{
 try{
   const raw=await query(inventory,[now.toISOString()]);
   if(!Array.isArray(raw)||raw.length!==1||!raw[0])throw Error("invalid inventory aggregate");
   const {n,missing,future,within_24h,within_7d,older,newest_record}=raw[0];
   if(![n,missing,future,within_24h,within_7d,older].every(count))throw Error("invalid inventory counts");
   const dated=(within_24h as number)+(within_7d as number)+(older as number);
   if(!Number.isSafeInteger(dated)||dated+(missing as number)+(future as number)!==n)throw Error("invalid inventory buckets");
   if(dated===0?newest_record!==null:typeof newest_record!=="string"||
       !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(newest_record)||
       !Number.isFinite(Date.parse(newest_record))||Date.parse(newest_record)>now.getTime())throw Error("invalid inventory timestamp");
   // SQL formats the timestamp to whole seconds; allow only that precision
   // loss when checking its bucket against the count distribution.
   if(dated){
     const age=now.getTime()-Date.parse(newest_record as string),day=86400000,week=7*day;
     if((within_24h as number)>0?age>day+999:(within_7d as number)>0?age<day||age>week+999:age<week)
       throw Error("inconsistent inventory timestamp");
   }
   return {status:"ok",n,missing,future,within_24h,within_7d,older,newest_record} as InventoryAge;
 }catch{return {status:"unavailable"}}
}

type Row = {day:string;n:number;failed:number|null;sample:number|null;p50:number|null;p90:number|null;cost:number|null;last_seen:string|null};
type ReportSource = {src:Source;status:"ok"|"unavailable";rows:Row[]};
const finite = (v:unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const count = (v:unknown) => finite(v)&&Number.isSafeInteger(v);
const blank = (day:string,src:Source):Row => ({
 day,n:0,failed:src==="usage"?null:0,sample:["crm","orb","usage"].includes(src)?0:null,
 p50:null,p90:null,cost:null,last_seen:null,
});
function validateRows(raw:Record<string,unknown>[],allowed:Source[],days:string[],now:Date):ReportSource[] {
 if(!Array.isArray(raw)||raw.length>days.length*allowed.length)throw Error("invalid aggregate");
 const seen=new Map<string,Row>();
 for(const r of raw){
  const src=r?.src as Source,day=r?.day;
  if(!allowed.includes(src)||typeof day!=="string"||!days.includes(day)||seen.has(src+day)||!count(r.n)||r.n===0)throw Error("invalid aggregate");
  const n=r.n as number;
  if(src==="usage"?r.failed!==null:(!count(r.failed)||(r.failed as number)>n))throw Error("invalid failures");
  const sampled=["crm","orb","usage"].includes(src);
  if(sampled?(!count(r.sample)||(r.sample as number)>n):r.sample!==null)throw Error("invalid sample");
  if(src==="crm"&&(r.sample as number)>0){
    if(!finite(r.p50)||!finite(r.p90)||(r.p90 as number)<(r.p50 as number))throw Error("invalid latency");
  }else if(r.p50!==null||r.p90!==null)throw Error("unexpected latency");
  if(["orb","usage"].includes(src)&&(r.sample as number)>0){
    if(!finite(r.cost))throw Error("invalid cost");
  }else if(r.cost!==null)throw Error("unexpected cost");
  if(typeof r.last_seen!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(r.last_seen)||
     !Number.isFinite(Date.parse(r.last_seen))||Date.parse(r.last_seen)>now.getTime()||cairo(new Date(r.last_seen))!==day)throw Error("invalid date");
  const {failed,sample,p50,p90,cost,last_seen}=r;
  // Explicit allowlist: never return query text, client, ID, audio, or raw error.
  seen.set(src+day,{day,n,failed,sample,p50,p90,cost,last_seen} as Row);
 }
 return allowed.map(src=>({src,status:"ok",rows:days.map(day=>seen.get(src+day)??blank(day,src))}));
}

export async function readBrainPerformance(role:string,query:Query,now=new Date()){
 if(role!=="owner")return {status:403,data:{error:"owner_only"}};
 if(!Number.isFinite(now.getTime()))return {status:400,data:{error:"invalid_window"}};
 const today=cairo(now);
 const days=Array.from({length:7},(_,i)=>{
   const date=new Date(today+"T00:00:00Z");date.setUTCDate(date.getUTCDate()-i);return date.toISOString().slice(0,10);
 });
 const groups: [string,Source[]][]=[[crm,["crm"]],[tools,["mcp","webmcp"]],[orb,["orb"]],[usage,["usage"]]];
 const agePromise=readInventoryAge(query,now);
 const reports=await Promise.all(groups.map(async ([sql,allowed])=>{
   try{return validateRows(await query(sql,[now.toISOString()]),allowed,days,now);}
   catch{return allowed.map(src=>({src,status:"unavailable",rows:[]} as ReportSource));}
 }));
 const all=reports.flat();
 return {status:200,data:{checked:now.toISOString(),days,current_day_partial:true,
  sources:sources.map(src=>all.find(r=>r.src===src)!),inventory:await agePromise,
  not_measured:["developer_source_freshness","channel_snapshot_age","failure_reason","voice_latency","attachment_cost","remaining_credit","cross_channel_difference"]}};
}
