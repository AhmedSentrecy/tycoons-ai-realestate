import type { BrainPerformance } from "./adminApi";

// Defensive against an older or malformed endpoint. Don't render partial or stale
// structures as an owner report.
export function isPerformanceReport(v:unknown):v is BrainPerformance {
  if(!v||typeof v!=="object")return false;
  const r=v as BrainPerformance;
  const stamp=(s:unknown)=>typeof s==="string"&&Number.isFinite(Date.parse(s));
  const metric=(n:unknown)=>n===null||(typeof n==="number"&&Number.isFinite(n)&&n>=0);
  if(!stamp(r.checked)||r.current_day_partial!==true||!Array.isArray(r.days)||r.days.length!==7||
    r.days.some(day=>typeof day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(day))||new Set(r.days).size!==7||
    !Array.isArray(r.sources)||r.sources.length!==5||!Array.isArray(r.not_measured))return false;
  const age=r.inventory;
  if(age!==undefined){
    if(!age||typeof age!=="object")return false;
    if(age.status==="ok"){
      const buckets=[age.missing,age.future,age.within_24h,age.within_7d,age.older];
      if(!Number.isSafeInteger(age.n)||age.n<0||buckets.some(n=>!Number.isSafeInteger(n)||n<0)||
        buckets.reduce((a,b)=>a+b,0)!==age.n)return false;
      const dated=age.within_24h+age.within_7d+age.older;
      if(dated?(!stamp(age.newest_record)||Date.parse(age.newest_record!)>Date.parse(r.checked)):age.newest_record!==null)return false;
    }else if(age.status!=="unavailable")return false;
  }
  const names=["crm","mcp","webmcp","orb","usage"];
  return new Set(r.sources.map(source=>source?.src)).size===5&&r.sources.every(source=>source&&names.includes(source.src)&&Array.isArray(source.rows)&&
    (source.status==="unavailable"?source.rows.length===0:source.status==="ok"&&source.rows.length===7&&source.rows.every((row,i)=>
      row&&row.day===r.days[i]&&Number.isSafeInteger(row.n)&&row.n>=0&&[row.failed,row.sample,row.p50,row.p90,row.cost].every(metric)&&
      (row.last_seen===null||stamp(row.last_seen)))));
}
