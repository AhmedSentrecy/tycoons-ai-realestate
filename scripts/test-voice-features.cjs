const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const englishHome = require('./lib/english-home.cjs');
const html=englishHome(fs.readFileSync('index.html','utf8'));
assert.match(html,/<html lang="en" dir="ltr">/);
assert.match(html,/<link rel="canonical" href="https:\/\/tycoons-inv.com\/en\/"/);
assert.match(html,/Tell us what you have in mind/);
assert.doesNotMatch(html,/"@type": "FAQPage"/);
const code=ts.transpileModule(fs.readFileSync('src/lib/homeLanguage.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const context={exports:{},window:{location:{pathname:'/en/'}}};vm.runInNewContext(code,context);
assert.equal(context.exports.tr('حاسبة الأقساط'),'Payment calculator');
assert.equal(context.exports.tr('٣٢٨ م²'),'328 m²');
assert.equal(context.exports.localeHref('/ar/'),' /en/directory/'.trim());
context.window.location.pathname='/';assert.equal(context.exports.tr('حاسبة الأقساط'),'حاسبة الأقساط');
// Record both streams and finalize once without sending anything over the network.
let recording; let closeCount=0; let sourceCount=0; let completed;
class AudioContextMock {createMediaStreamDestination(){return {stream:{}};}createMediaStreamSource(){sourceCount++;return {connect(){}};}resume(){return Promise.resolve();}close(){closeCount++;return Promise.resolve();}}
class RecorderMock { static isTypeSupported(){return true;}constructor(s,options){this.mimeType=options.mimeType;recording=this;}state='inactive';start(){this.state='recording';}stop(){this.state='inactive';this.ondataavailable({data:new Blob(['synthetic test audio'])});this.onstop();}}
const recContext={exports:{},AudioContext:AudioContextMock,MediaRecorder:RecorderMock,Blob,Date,crypto:require('node:crypto').webcrypto};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/voiceRecording.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,recContext);
const session=recContext.exports.beginVoiceRecording({},draft=>{assert.equal(completed,undefined);completed=draft;});
session.addRemote({});session.append('client','Hello');session.append('client',' there');session.append('assistant','Hi');session.qualify({name:'Test',summary:'Synthetic test'});session.stop();session.stop();
assert.equal(sourceCount,2);assert.equal(closeCount,1);assert.equal(recording.state,'inactive');assert.equal(completed.transcript[0].text,'Hello there');assert.equal(completed.summary,'Synthetic test');assert.ok(completed.audio.size>0);
const hook=fs.readFileSync('src/hooks/useRealtimeVoice.ts','utf8');
assert.doesNotMatch(hook,/240_000/,'the call has no time limit');assert.match(hook,/setElapsedSeconds\(Math\.floor\(\(Date\.now\(\) - sessionStartedAtRef\.current\) \/ 1000\)\)/,'the bar counts the call time up');assert.match(hook,/visibilitychange/);assert.match(hook,/getTracks\(\).*stop/s);assert.match(hook,/await onSearchQuery\(query\)/);assert.doesNotMatch(hook,/callbackPayload \?\? getLastSearchVoicePayload/);
assert.match(hook,/handledCallsRef\.current\.has\(callKey\)/, 'repeated call_id events must be deduplicated per session');
assert.match(hook,/const isCurrent = \(\) => generation === generationRef\.current/);
assert.ok((hook.match(/if \(!isCurrent\(\)\) return false;/g)||[]).length >= 5, 'startup cancellation must be checked after each awaited stage');
assert.match(hook,/audio_playback_rejected/);assert.match(hook,/first_playback_started/);assert.match(hook,/first_transcript_received/);
assert.match(hook,/if \(!isCurrent\(\) \|\| dc !== dcRef\.current\) return;/, 'late search results must not write into a newer session');
assert.match(hook,/if \(!isCurrent\(\) \|\| pc !== pcRef\.current\) return;/, 'late peer-connection events must not tear down a newer session');
assert.match(hook,/dc\.onclose = \(\) => \{ if \(isCurrent\(\) && dc === dcRef\.current\)/, 'late data-channel close events must be ignored');
assert.match(hook,/if \(generation !== generationRef\.current\) return false;\s*cleanup\(\);/, 'an aborted old startup must not clean up its replacement');
const voiceContext=fs.readFileSync('src/contexts/VoiceSessionContext.tsx','utf8');assert.match(voiceContext,/await searchInventoryForVoice\(units, clean, controller\.signal\)/);
assert.match(voiceContext,/performance\.now\(\)/);assert.match(voiceContext,/\[voice-timing\] search/);
const propertyHook=fs.readFileSync('src/hooks/usePropertySearch.ts','utf8');assert.doesNotMatch(propertyHook,/down_payment: item\.unit|installments: item\.unit|estimated_monthly_installment_egp|estimated_down_payment_egp/);assert.match(propertyHook,/payment: verifiedPayment\(item\)/);
assert.match(propertyHook,/inventoryFreshness\(units\)/);
const inventory=fs.readFileSync('src/lib/inventory.ts','utf8');assert.match(inventory,/if \(inventoryPageIsComplete\(page\.rawCount\)\) break/);assert.doesNotMatch(inventory,/if \(page\.length < PAGE_SIZE\) break/);
let fallbackDraft; const fallback=recContext.exports.beginVoiceRecording({},d=>{fallbackDraft=d;});
fallback.append('client','اسمي أحمد ورقمي ٠١٠ ١٢٣٤ ٥٦٧٨');fallback.append('assistant','تمام');fallback.stop();
assert.equal(fallbackDraft.phone,'01012345678','phone falls back to what the client said');assert.equal(fallbackDraft.name,'أحمد','name falls back to what the client said');
let keptDraft; const kept=recContext.exports.beginVoiceRecording({},d=>{keptDraft=d;});
kept.append('client','رقمي 01012345678');kept.qualify({name:'منى',phone:'01198765432',summary:'x'});kept.stop();
assert.equal(keptDraft.phone,'01198765432','the confirmed number from the assistant wins');assert.equal(keptDraft.name,'منى');
const connect=fs.readFileSync('netlify/functions/openai-realtime-connect.js','utf8');
assert.match(connect,/project_offers/,'the assistant is told about confirmed offers');assert.match(connect,/project_experts/,'the assistant is told about expert cards');assert.match(connect,/Never volunteer the disadvantage/);assert.match(connect,/leave out question words such as rent, yield, price/,'the assistant searches with property criteria only');assert.match(connect,/never 'correct' the client with the same figure/);
assert.match(connect,/Call prepare_lead_summary as soon as the client states or corrects a first name or phone number/);
assert.doesNotMatch(propertyHook,/withVoiceOffers|voiceOfferFor/);assert.match(propertyHook,/project_slug: item\.unit\.project_slug/);
console.log('Voice recording mocks, locale and timeout configuration checks passed');

const flags = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/brainLinked.ts','utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, flags);
const guard = { exports: {}, require: (id) => {
  assert.equal(id, './brainLinked');
  return flags.exports;
} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/lib/voiceSearch.ts','utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, guard);
const { containsContact, voiceSearchOutput } = guard.exports;
const gate = hook.indexOf('if (containsContact(query))');
assert.ok(gate >= 0 && gate < hook.indexOf('await onSearchQuery(query)'));
assert.match(hook, /sendFunctionOutput\(dc, callId, voiceSearchOutput\(payload\)\)/);
assert.doesNotMatch(hook, /أنسب اختيارين/);
let calls = 0;
for (const query of ['٠١٠ ٠٠٠٠ ٠٠٠٠ فيلا', 'flat +20 (10) 0000-0000', 'x@example.invalid', '012\u200b00000000', 'wa.me/123']) {
  if (!containsContact(query)) calls++;
}
assert.equal(calls, 0, 'never invoke a search or navigation callback with contact details');
for (const query of ['شقة 150 متر بحدود 10550000 جنيه', '2 bedrooms 10,550,000', 'قسط شهري ٩٩ ألف']) assert.equal(containsContact(query), false);
const choice = { payment: { kind: 'estimate', spoken: 'approved text' }, down_payment: 'old', installments: 'old', estimated_monthly_installment_egp: 104000 };
const safe = voiceSearchOutput({ options: [choice], note: 'old' });
assert.doesNotMatch(JSON.stringify(safe), /old|104000/);
assert.match(safe.note, /اختيار واحد/);
assert.equal(safe.options[0].payment.spoken, choice.payment.spoken);
assert.equal(choice.down_payment, 'old');
const clarification = voiceSearchOutput({ options: [], instruction: 'clarify', note: 'obsolete' });
assert.equal(clarification.note, undefined);
assert.equal(clarification.instruction, 'clarify');
