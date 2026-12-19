import type { BrainRule } from "./adminApi";
const shared=new Set(["call","website","whatsapp"]);
const terms=(text:string)=>new Set(text.replace(/[أإآ]/g,"ا").replace(/[ً-ْ]/g,"").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(t=>t.length>=3));
// Only lexical screening, not semantic conflict detection or a model result.
export function screenBrainProposal(proposal:string,channel:string,rules:BrainRule[],currentCode?:string){
 const text=proposal.trim(),words=terms(text);
 if(!text)return {related:[],duplicate:false};
 const matches=rules.filter(r=>r.code!==currentCode&&(r.channel===channel||
    channel==="shared"&&shared.has(r.channel)||r.channel==="shared"&&shared.has(channel)))
  .map(r=>({r,n:[...terms(r.text_ar)].filter(t=>words.has(t)).length,exact:r.text_ar.trim()===text}))
  .filter(pair=>pair.exact||pair.n>=2);
 return {duplicate:matches.some(x=>x.exact),related:matches.sort((a,b)=>Number(b.exact)-Number(a.exact)||b.n-a.n).slice(0,4)};
}
export async function proposalDigest(proposal:string):Promise<string>{
 const bytes=new TextEncoder().encode(proposal.trim());
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
// Only evidence for the precise channel and persisted (trimmed) text may appear.
// This historical fixture is not approval, and is not a new simulation.
export function matchRecordedReview(channel:string,digest:string,evaluations:Readonly<Record<string,string>>){
 if(channel!=="whatsapp"||!/^[a-f0-9]{64}$/.test(digest)||!Object.hasOwn(evaluations,digest))return null;
 const text=evaluations[digest];
 return typeof text==="string"&&text.trim()?text:null;
}
