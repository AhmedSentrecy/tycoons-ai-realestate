import type { MeasuredLesson } from "../../lib/brainMeasuredLesson";
import { useCallback, useEffect, useState } from "react";
import { adminApi, AdminApiError, type BrainRule, type BrainView, type LessonOrigin } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import { BrainAuditReport, BrainRelease, BrainRollback, BrainHistory } from "./BrainRelease";
import BrainCorrections from "./BrainCorrections";
import BrainPerformanceTab from "./BrainPerformanceTab";
import { MeasuredReason } from "./BrainQuality";
import { matchRecordedReview, proposalDigest, screenBrainProposal } from "../../lib/brainTrainingReview";
import { Badge, Chip, EmptyState, Modal, inputClass } from "./ui";

const names: Record<string,string> = { shared:"مشترك", call:"المكالمات", whatsapp:"واتساب", website:"الموقع", orb:"المرشد", filter:"الفلتر" };
// Historical evidence belongs to the authenticated reviewer. Do not bundle
// private transcripts or their identifiers into public assets.
const modes = ["القواعد","التدريب","الإصدارات","الأداء","تصحيحات المصدر"];
const button = "rounded-xl bg-[#102435] px-4 py-2 text-sm font-bold text-white disabled:opacity-40";
const card = "rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-7";
function Review({rule, channel, rules, close, reload, evaluations,origin}:{origin?:LessonOrigin;evaluations:Record<string,string>;rule:BrainRule|null;channel:string;rules:BrainRule[];close:()=>void;reload:()=>void}) {
  const { token, notify, handleError }=useAdmin();
  const [note,setNote]=useState("");
  const [proposal,setProposal]=useState(rule?.text_ar??"");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [key,setKey]=useState(()=>crypto.randomUUID());
  const edit=rule?.status==="draft";
  const text=proposal.trim();
  const {related,duplicate}=screenBrainProposal(text,channel,rules,rule?.code);
  const [preview,setPreview]=useState<{text:string;channel:string;digest:string|null}|null>(null);
  useEffect(()=>{
    if(!text)return;
    let valid=true;
    void proposalDigest(text).then(digest=>{if(valid)setPreview({text,channel,digest});})
      .catch(()=>{if(valid)setPreview({text,channel,digest:null});});
    return ()=>{valid=false;};
  },[text,channel]);
  const current=preview?.text===text&&preview.channel===channel?preview:null;
  const historical=current?.digest?matchRecordedReview(channel,current.digest,evaluations):null;
  const canSave=!!text&&!busy&&!duplicate&&text!==rule?.text_ar.trim()&&(edit||!!origin||!!note.trim());
  const save=async()=>{
    if (!canSave) return;
    setBusy(true);setError("");
    try {
      if (edit && rule) {
        await adminApi.brainEdit(token,rule,text);
        notify("اتحفظت المسودة من غير نشر");
      } else {
        const result:{lesson_id:string;added:boolean;reviewed?:boolean}=origin?
          await adminApi.brainReview<{lesson_id:string;added:boolean}>(token,"quality_lesson",{channel,proposal:text,origin}):
          rule?
          await adminApi.brainReview<{lesson_id:string;added:boolean}>(token,"amend_rule",{
            code:rule.code,stamp:rule.stamp,channel,said:note.trim(),proposal:text
          }):await adminApi.brainPropose(token,channel,note.trim(),text,key);
        notify(result.reviewed?"الدرس رقم "+result.lesson_id+" اتراجع قبل كده. راجع سجل الإصدارات.":
          result.added?"اتسجل الدرس رقم "+result.lesson_id+" للمراجعة":"الدرس رقم "+result.lesson_id+" اتسجل قبل كده.");
      }
      close();reload();
    } catch(err) {
      if(err instanceof AdminApiError && err.status===409) setError(origin?"تعذّر تأكيد السبب والإصدار في سجل الأداء. حدّث القياس وراجع النتيجة.":"القاعدة اتغيرت من وقت ما فتحتها. انسخ اقتراحك وحدّث القائمة قبل التعديل.");
      else {setError("تعذر التأكد من الحفظ. جرّب بنفس النص أو راجع القائمة.");handleError(err);}
    } finally {setBusy(false);}
  };
  return <Modal title={(edit?"تعديل مسودة":rule?"اقتراح تعديل":"درس جديد")+" · "+names[channel]} onClose={()=>{if(!busy) close();}} wide>
    {rule&&<div className="mb-3 rounded-lg bg-slate-100 p-3"><b>الحالي · {rule.code}</b><p>{rule.text_ar}</p></div>}
    {rule&&!edit&&<p className="my-2">الاقتراح هيتربط بالنسخة الحالية للقاعدة. راجعه في التدريب تحت «بانتظار المراجعة».</p>}
    {origin&&<>
      <MeasuredReason origin={origin}/>
      <p>اكتب اقتراحك من غير اسم أو رقم أو كلام عميل. ده درس للمراجعة فقط. هتحتاج مثال يكرّر نفس سبب الرفض في التجربة.</p>
    </>}
    {!edit&&!origin&&<label className="block">الموقف من غير بيانات شخصية
      <textarea className={inputClass} rows={3} maxLength={3000} disabled={busy} value={note} onChange={e=>{setNote(e.target.value);setKey(crypto.randomUUID());}}/>
      <button type="button" disabled={busy||!note.trim()||!!proposal} className="mb-2 text-sm font-bold text-teal-800 disabled:opacity-40" onClick={()=>setProposal(note.trim())}>استخدم كلامي كمسودة</button>
    </label>}
    <label className="block">الصياغة المقترحة
      <textarea className={inputClass} rows={5} maxLength={3000} disabled={busy} value={proposal} onChange={e=>{setProposal(e.target.value);setKey(crypto.randomUUID());}}/>
    </label>
    {related.length>0&&<div className="my-3 rounded-xl bg-amber-50 p-3 text-sm"><b>راجع التشابه في الكلمات قبل الحفظ (مش تعارض مؤكد)</b>
      {related.map(({r,exact})=><p key={r.code}>{r.code} · {exact?"نص مطابق · ":""}{r.text_ar}</p>)}</div>}
    {duplicate&&<p role="status" className="text-amber-800">النص مطابق لقاعدة موجودة في نفس النطاق؛ عدّل الاقتراح قبل الحفظ.</p>}
    {text&&<section className="my-3 rounded-xl border border-slate-200 p-3 text-sm" aria-label="نتيجة المحاكي السابقة">
      <b>نتيجة المحاكي المطابقة للنص والقناة</b>
      {!current?<p role="status">جاري مطابقة بصمة النص…</p>:historical?<><p>تجربة مسجلة سابقًا</p><p>{historical}</p><p>مش محاكاة جديدة ولا اعتماد.</p></>:
        <p>{current.digest?"لا توجد نتيجة محاكي مسجلة لنفس النص والقناة.":"تعذر مطابقة بصمة النص؛ لا توجد نتيجة مؤكدة."} الحفظ للمراجعة فقط.</p>}
    </section>}
    {error&&<p role="alert" className="text-red-700">{error}</p>}
    <button className={button} disabled={!canSave} onClick={save}>
      {busy?"جاري الحفظ…":edit?"حفظ المسودة":"إضافة للمراجعة"}
    </button>
  </Modal>;
}
type Lesson = BrainView["lessons"][number] & {conflicts?:{code:string;reason:string}[]};
type Inbox = {total:number;lessons:Lesson[];after:string|null};

function Training({token,view,channel,reload,measured,clearMeasured}:{token:string;view:BrainView;channel:string;reload:()=>void;
  measured:MeasuredLesson|null;clearMeasured:()=>void}) {
  const [pending,showPending]=useState(false);
  const [pages,go]=useState<(string|null)[]>([null]);
  const [data,load]=useState<Inbox|null>(null);
  const [failed,fail]=useState(false);
  const recent=view.lessons.filter(l=>l.channel===channel);
  const evaluations=view.evaluations??{};
  useEffect(()=>{
    if(!pending)return;
    let active=true;
    adminApi.brainReview<Inbox>(token,"lesson_inbox",{channel,after:pages[pages.length-1]}).then(result=>{
      if(active)load(result);
    }).catch(()=>{if(active)fail(true);});
    return ()=>{active=false;};
  },[pending,pages,channel,token]);
  const move=(next:(string|null)[])=>{load(null);fail(false);go(next);};
  const lessons:Lesson[]=pending?data?.lessons??[]:recent;
  return <>
    {measured&&<div className="rounded-xl bg-teal-50 p-3 text-sm">
      <b>سبب مختار من القياس · {measured.label}</b>
      <p>اختار الدرس المناسب واكتب مثالًا خياليًا يعيد السبب قبل الاعتماد. مفيش نص عميل اتنقل.</p>
      <button className="font-bold text-teal-800" onClick={clearMeasured}>إلغاء الاختيار</button>
    </div>}
    <div className="flex flex-wrap gap-2">
      <Chip active={!pending} onClick={()=>showPending(false)}>أحدث الدروس</Chip>
      <Chip active={pending} onClick={()=>{move([null]);showPending(true);}}>بانتظار المراجعة</Chip>
    </div>
    {!pending?<p className="text-sm">من آخر ٥٠ درس في كل القنوات</p>:
      failed?<div role="alert" className={card}>تعذّر تحميل الدروس المنتظرة.
        <button className="mr-2 font-bold" onClick={()=>move([...pages])}>إعادة المحاولة</button></div>:
      data?<div role="status" className="space-y-1 text-sm">
        <p className="font-bold">بانتظار المراجعة في {names[channel]} · {data.total}</p>
        <p>الفحص المبدئي يقارن اقتراح الإضافة بالقواعد النشطة. عند التعديل هتتراجع القاعدة المختارة مجددًا قبل الاعتماد.</p>
      </div>:<p role="status">جاري فحص الدروس…</p>}
    {!lessons.length&&(!pending||data)&&<EmptyState title="مفيش دروس ظاهرة للقناة" text="تقدر تضيف موقف من غير اسم أو رقم عميل."/>}
    {lessons.map(l=><article key={l.id} className={card+" break-words"}>
      <b>درس {l.id} · {pending?"بانتظار المراجعة":l.status}</b><p>{l.proposed_text}</p>
      {l.conflicts?.length?<div className="mt-2 space-y-1 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
        <b>راجع التعارض قبل التجربة</b>
        {l.conflicts.map(c=><p key={c.code}><bdi>{c.code}</bdi> · {c.reason}</p>)}
      </div>:null}
      <p className="mt-2 rounded-lg bg-slate-50 p-2">{l.channel && l.digest && matchRecordedReview(l.channel,l.digest,evaluations)
        ? "تجربة واتساب سابقة · "+matchRecordedReview(l.channel,l.digest,evaluations)
        : "لا توجد نتيجة محاكي مسجلة لنفس النص والقناة"}</p>
      {l.conflicts_with&&<p>تعارض محتمل مع {l.conflicts_with}</p>}
      {l.origin?<MeasuredReason origin={l.origin}/>:l.needs_example&&<p>درس من سجل الأداء. راجع السبب في قائمة «بانتظار المراجعة».</p>}
      {l.amendment?.target&&<p>تعديل القاعدة <bdi>{l.amendment.target}</bdi></p>}
      {l.reviewed?<p>سبق اعتماده ضمن إصدار</p>:l.needs_target?
        <button className="font-bold text-teal-800" onClick={()=>{move([null]);showPending(true);}}>راجع نسخة القاعدة في بانتظار المراجعة</button>:
        l.amendment?.stale?<p role="alert" className="text-amber-900">القاعدة اتغيّرت بعد الاقتراح. افتح النسخة الحالية من القواعد وقدّم التعديل من جديد.</p>:
        <BrainRelease view={view} lesson={l} reload={reload} measured={measured} onMeasuredUsed={clearMeasured}/>}
    </article>)}
    {pending&&data&&<div className="flex flex-wrap gap-2">
      {data.after&&<button className={button} onClick={()=>move([...pages,data.after])}>دروس أقدم</button>}
      {pages.length>1&&<button className={button} onClick={()=>move(pages.slice(0,-1))}>دروس أحدث</button>}
    </div>}
  </>;
}

export default function BrainTab(){
  const {token,isOwner}=useAdmin();
  const [loaded,setLoaded]=useState<{token:string;data:BrainView}|null>(null);
  const view=loaded?.token===token?loaded.data:null;
  const [channel,select]=useState("whatsapp");
  const [mode,show]=useState(0);
  const [measured,setMeasured]=useState<MeasuredLesson|null>(null);
  const [filter,search]=useState("");
  const [dialogState,setDialogState]=useState<{token:string;rule:BrainRule|null;origin?:LessonOrigin}|undefined>();
  const dialog=dialogState?.token===token?dialogState.rule:undefined;
  const setDialog=(rule:BrainRule|null|undefined)=>setDialogState(rule===undefined?undefined:{token,rule});
  const [failedToken,setFailedToken]=useState<string|null>(null);
  const failed=failedToken===token;
  const [n,refresh]=useState(0);
  const reload=useCallback(()=>{setFailedToken(null);setLoaded(null);refresh(x=>x+1);},[]);
  useEffect(()=>{
    let valid=true;
    if(isOwner) adminApi.brainRead(token).then(v=>{if(valid)setLoaded({token,data:v});}).catch(()=>{if(valid)setFailedToken(token);});
    return ()=>{valid=false;};
  },[token,isOwner,n]);
  if(!isOwner)return null;
  if(mode===3)return <section dir="rtl" className="space-y-4">
    <h2 className="text-xl font-black">العقل</h2>
    <div className="flex flex-wrap items-center gap-2">{modes.map((v,i)=><Chip key={v} active={mode===i} onClick={()=>{setDialog(undefined);show(i);}}>{v}</Chip>)}</div>
    <BrainPerformanceTab onTrain={(origin,scope)=>{
      setMeasured(null);select(scope);search("");show(1);setDialogState({token,rule:null,origin});
    }} onLesson={value=>{setMeasured(value);select(value.channel);show(1);}}/>
  </section>;
  if(failed)return <div className={card}>تعذر تحميل العقل. <button onClick={reload}>إعادة المحاولة</button> · <button onClick={()=>show(3)}>الأداء</button></div>;
  if(!view)return <p role="status">جاري تحميل القواعد… <button onClick={()=>show(3)}>الأداء</button></p>;
  const evaluations=view.evaluations??{};
  const rules=view.rules.filter(r=>r.channel===channel && (r.code+" "+r.text_ar+" "+r.section).toLowerCase().includes(filter.trim().toLowerCase()));
  const versions=view.versions.filter(v=>v.channel===channel);
  return <section dir="rtl" className="space-y-4">
    <div className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-black">العقل</h2>
        <button className={button} onClick={()=>setDialog(null)}>درس جديد</button></div>
      <p className="mb-3 text-slate-600">بيئة محلية معزولة. حفظ الدرس يضيفه للمراجعة. التفعيل محتاج اعتماد منفصل.</p>
      <div className="flex flex-wrap gap-2">{Object.entries(names).map(([k,v])=><Chip key={k} active={channel===k} onClick={()=>{select(k);search("");if(k!=="whatsapp")setMeasured(null);}}>{v}</Chip>)}</div>
    </div>
    <div className="flex flex-wrap items-center gap-2">{modes.map((v,i)=><Chip key={v} active={mode===i} onClick={()=>{setDialog(undefined);show(i);}}>{v}</Chip>)}<button onClick={reload} className="mr-auto text-sm">تحديث</button></div>
    {mode===0&&<><input className={inputClass} value={filter} onChange={e=>search(e.target.value)} placeholder="ابحث بالكود أو بكلمة من القاعدة"/>
      {!rules.length&&<EmptyState title="مفيش قواعد مطابقة" text="جرّب قناة أو كلمة تانية."/>}
      {rules.map(r=><div key={r.code} className={card}><div className="flex items-center gap-2"><b>{r.code} · {r.section}</b>
        <Badge tone={r.status==="draft"?"pending":"ok"}>{r.status==="draft"?"مسودة":"نشطة في المصدر"}</Badge>
        <button className="mr-auto font-bold text-teal-800" onClick={()=>setDialog(r)}>{r.status==="draft"?"مراجعة وتعديل":"اقتراح تعديل"}</button></div><p>{r.text_ar}</p></div>)}</>}
    {mode===1&&<Training key={token+":"+channel} token={token} view={view} channel={channel} reload={reload} measured={channel==="whatsapp"?measured:null} clearMeasured={()=>setMeasured(null)}/>}
    {mode===2&&<><BrainAuditReport/><BrainHistory key={token+channel} channel={channel}/>
      {!versions.length&&<EmptyState title="لا توجد إصدارات ظاهرة" text="القواعد المشتركة بتظهر ضمن إصدار القناة عند تجهيزه."/>}
      {versions.map(v=><div key={v.version} className={card}><b>الإصدار {v.version} · {v.rules_count} قاعدة</b>
        <p>{v.live?"شغّال":v.approved?"معتمد":"قيد المراجعة"} · {v.passed===true?"اختبار التوصيل ناجح":v.passed===false?"الاختبار فشل":"مفيش نتيجة اختبار مؤكدة"}</p>
        {v.live&&v.batch&&<BrainRollback key={token+v.batch} batch={v.batch} names={names} reload={reload}/>}</div>)}</>}
    {mode===4&&<BrainCorrections key={token} reload={reload}/>}
    {dialog!==undefined&&<Review evaluations={evaluations} origin={dialogState?.origin} rule={dialog} channel={channel} rules={view.rules} close={()=>setDialog(undefined)} reload={reload}/>}
  </section>
}
