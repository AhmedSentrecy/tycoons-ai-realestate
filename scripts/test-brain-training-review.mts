// Pure local proposal review using synthetic text, no model or service.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { matchRecordedReview, proposalDigest, screenBrainProposal } from "../src/lib/brainTrainingReview.ts";
const make=(code:string,text_ar:string,channel="whatsapp")=>({code,text_ar,channel,status:"draft" as const,section:"fixture",stamp:"fixture"});
const proposal="احترم الاختيار الحالي بدون تكرار";
const digest=await proposalDigest("  "+proposal+"  ");
assert.equal(digest,createHash("sha256").update(proposal,"utf8").digest("hex"));
const evidence={[digest]:"synthetic recorded experiment"};
let n=1;
assert.equal(matchRecordedReview("whatsapp",digest,evidence),evidence[digest]);n++;
for(const [ch,key] of [["call",digest],["shared",digest],["website",digest],["orb",digest],["filter",digest],["whatsapp",digest.toUpperCase()],["whatsapp","0".repeat(64)],["whatsapp","__proto__"],["whatsapp",await proposalDigest(proposal+"!")]]){
 assert.equal(matchRecordedReview(ch,key,evidence),null);n++;
}
assert.equal(matchRecordedReview("whatsapp",digest,Object.create(evidence)),null);n++;
const peers=Array.from({length:8},(_,i)=>make("similar."+i,proposal+" "+i));
const dup=make("duplicate",proposal);
const screened=screenBrainProposal(proposal,"whatsapp",[...peers,dup]);
assert.equal(screened.duplicate,true);assert.equal(screened.related[0].r.code,dup.code);assert.equal(screened.related.length,4);n++;
assert.equal(screenBrainProposal(proposal,"whatsapp",[make("dup"," "+proposal+" ")]).duplicate,true);n++;
assert.equal(screenBrainProposal(proposal,"whatsapp",[dup],dup.code).duplicate,false);n++;
assert.equal(screenBrainProposal(proposal,"call",[make("shared",proposal,"shared")]).duplicate,true);n++;
assert.equal(screenBrainProposal(proposal,"shared",[make("whatsapp",proposal),make("website",proposal,"website")]).duplicate,true);n++;
for(const channel of ["filter","orb"]){
 assert.equal(screenBrainProposal(proposal,channel,[make("shared",proposal,"shared"),dup]).duplicate,false);n++;
}
assert.deepEqual(screenBrainProposal("  ","whatsapp",[dup]),{related:[],duplicate:false});n++;
assert.equal(screenBrainProposal(proposal,"whatsapp",[make("other","كلمات أخرى تمامًا")]).related.length,0);n++;
console.log(`PASS ${n} synthetic proposal hash, scope and duplicate review checks; no simulation or approval`);
