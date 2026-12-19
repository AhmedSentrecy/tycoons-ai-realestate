import { useState } from "react";
import { adminApi, type BrainView } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import { Modal, inputClass } from "./ui";
import { measuredExample, type MeasuredLesson } from "../../lib/brainMeasuredLesson";

const button = "rounded-xl bg-[#102435] px-4 py-2 text-sm font-bold text-white disabled:opacity-40";
type Conflict = {code:string;reason:string;current?:string};
type Check = {passed:boolean;code:string};
type Result = {rejected:Check;corrected:Check};
const sampleFields={asked:"اعتراض تجريبي",rejected:"الرد الغلط",corrected:"الرد المصحح"};
const adapters={
  website:"صوت الموقع والبحث الخلفي",filter:"فلتر البحث",orb:"المرشد بالعربي والإنجليزي",
  call:"جلسة سارة والرد الخلفي",whatsapp:"واتساب",
};
type Trial = {
  siteReview?:{channel:"website"|"filter"|"orb";baseVersion:number;version:number};
  simulator?:{channel:string;baseVersion:number;version:number;before:string;after:string};
  voiceSimulator?:{channel:string;baseVersion:number;version:number;before:string;after:string};
  replays?:Record<string,{before:Result;after:Result;reversesLesson?:string;greetings?:{prefix:string;blockedBefore:boolean}[]}>;
  id:string;
  before:string|null;
  after:string;
  releases:{channel:string;version:number;body:string;fingerprint:string}[];
};
type Props = {view:BrainView; lesson:BrainView["lessons"][number]; reload:()=>void;
  measured?:MeasuredLesson|null;onMeasuredUsed?:()=>void};

export function BrainRelease({view,lesson,reload,measured=null,onMeasuredUsed}:Props) {
  const {isOwner,token,notify}=useAdmin();
  const [open,show]=useState(false);
  const [selected,select]=useState("");
  const target=lesson.amendment?.target??selected;
  const [withGreetings,setGreetings]=useState(false);
  const [reverse,setReverse]=useState(false);
  const [sample,setSample]=useState({asked:"",rejected:"",corrected:""});
  const enabled=["shared","whatsapp","call","website"].includes(lesson.channel??"");
  const fromQuality=!!lesson.origin||lesson.needs_example===true;
  const measuredSelection=enabled&&!fromQuality?measured:null;
  const prepared=measuredExample(sample,measuredSelection);
  const example=prepared.example?{...prepared.example,...(withGreetings?{withGreetings:true}:{}),...(reverse?{reverse:true}:{})}:undefined;
  const incomplete=prepared.incomplete||(fromQuality||withGreetings||reverse)&&Object.values(sample).some(s=>s.trim().length<4);
  const [trial,setTrial]=useState<Trial|null>(null);
  const [conflicts,setConflicts]=useState<Conflict[]>([]);
  const [checked,confirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  if(!isOwner || lesson.reviewed || lesson.status!=="new" || lesson.needs_target ||
    (lesson.amendment&&(lesson.amendment.stale||!lesson.amendment.target))) return null;
  const reset=()=>{confirm(false);setTrial(null);setFailed(false);setConflicts([]);};
  const submit=async()=>{
    if(busy || !target || incomplete || (trial&&!checked)) return;
    setBusy(true);setFailed(false);
    const input={lessonId:lesson.id,example,...(target==="+"?{}:{target})};
    try {
      if(!trial) {
        const result=await adminApi.brainReview<Trial|{conflicts:Conflict[]}>(token,"trial",input);
        if("conflicts" in result) setConflicts(result.conflicts);
        else setTrial(result);
      }
      else {
        await adminApi.brainReview(token,"release",input,{id:trial.id,staticOnly:true,approved:true});
        notify("اتفعّل الإصدار في بيئة المراجعة المحلية");
        onMeasuredUsed?.();reload();
      }
    } catch { reset();setFailed(true); }
    finally {setBusy(false);}
  };
  return <div className="mt-3">
    <button className={button} onClick={()=>{reset();setReverse(false);setGreetings(false);setSample({asked:"",rejected:"",corrected:""});select("");show(true);}}>مراجعة الإصدار</button>
    {open&&<Modal title="تجربة إصدار محلي" onClose={()=>{if(!busy)show(false);}} wide>
      {lesson.amendment?<p className="mb-2 font-bold">تعديل القاعدة المختارة <bdi>{lesson.amendment.target}</bdi></p>:
      <label className="block">إزاي هتستخدم الدرس؟
        <select className={inputClass} disabled={busy} value={target} onChange={e=>{reset();setReverse(false);select(e.target.value);}}>
          <option value="">اختار الإجراء</option>
          <option value="+">إضافة قاعدة جديدة</option>
          {view.rules.filter(r=>r.channel===lesson.channel).map(r=>
            <option key={r.code} value={r.code}>تعديل {r.code} · {r.text_ar.slice(0,65)}</option>)}
        </select>
      </label>}
      <p className="my-3 whitespace-pre-wrap break-words">{lesson.proposed_text}</p>
      {enabled&&<fieldset className="mb-3 space-y-2 rounded-xl border p-3">
        <legend className="px-1 font-bold">اختبار اعتراض تجريبي · {fromQuality||measuredSelection?"مطلوب":"اختياري"}</legend>
        <p>اكتب مثال من خيالك من غير أسماء أو أرقام أو روابط. العقل بيفحص الردين في إصدار كل قناة معنيّة، وبيحفظ بصمات المثال فقط.</p>
        {fromQuality&&<p className="font-bold text-teal-900">القياس مرتبط بالدرس ده. الرد الغلط لازم يكرّر نفس سبب الرفض المسجّل، والتصحيح لازم يعدّي الفحص.</p>}
        {measuredSelection&&<p className="rounded-lg bg-teal-50 p-2 font-bold">
          السبب المختار من القياس · {measuredSelection.label}. لازم المثال المرفوض يعيد نفس السبب قبل الاعتماد.
        </p>}
        {(Object.keys(sampleFields) as (keyof typeof sampleFields)[]).map(field=>
          <label key={field} className="block">{sampleFields[field]}
            <textarea value={sample[field]} disabled={busy} maxLength={200} rows={2} className={inputClass}
              onChange={e=>{reset();setSample({...sample,[field]:e.target.value});}}/>
          </label>)}
        <label className="flex gap-2">
          <input type="checkbox" checked={withGreetings} disabled={busy} onChange={e=>{reset();setGreetings(e.target.checked);}}/>
          اختبر نفس الرد بعد تحية قصيرة واعرض المقدمات قبل الاعتماد
        </label>
        {withGreetings&&<p>اكتب الردين من غير تحية. سؤال العميل لازم يفضل زي المثال. كل مقدمة بتتجرّب لوحدها.</p>}
        {!fromQuality&&!measuredSelection&&target&&target!=="+"&&<label className="flex gap-2">
          <input type="checkbox" checked={reverse} disabled={busy} onChange={e=>{reset();setReverse(e.target.checked);}}/>
          تصحيح حكم سابق على نفس الردين
        </label>}
        {reverse&&<p className="rounded-lg bg-amber-50 p-2 text-amber-950">
          اكتب نفس الاعتراض، وحط الرد المقبول قبل كده في خانة الغلط والمرفوض في خانة التصحيح. اختار نفس إعداد التحية.
          هنراجع آخر تعديل لنفس القاعدة في كل قناة. لو اتعمد التصحيح، حكم المثال هيتعكس وباقي الدروس هتفضل زي ما هي.
        </p>}
        {incomplete&&<p role="status">كمّل الأمثلة الثلاثة عشان تجرب الدرس.</p>}
      </fieldset>}
      {conflicts.length>0&&<div role="alert" className="my-3 space-y-3 rounded-xl bg-amber-50 p-3 text-amber-950">
        <b>الإصدار متوقف للمراجعة</b>
        {conflicts.map(c=><div key={c.code}>
          <code dir="ltr">{c.code}</code> · {c.reason}
          {c.current&&<p className="mt-1 break-words">{c.current}</p>}
        </div>)}
      </div>}
      {trial&&<div className="my-3 space-y-3">
        {trial.before&&<div className="rounded-xl bg-slate-100 p-3"><b>قبل التعديل</b><p>{trial.before}</p></div>}
        <div className="rounded-xl bg-teal-50 p-3"><b>بعد التعديل</b><p>{trial.after}</p></div>
        <p>نجحت تجربة توصيل النص للقنوات دي. مفيش موديل شغّال أو رسائل اتبعتت.</p>
        {trial.simulator&&<section className="rounded-xl bg-slate-50 p-3">
          <b>محاكي واتساب</b>
          <p>مدخلات الرد اتغيرت من إصدار {trial.simulator.baseVersion} لمعاينة إصدار {trial.simulator.version}.</p>
          <p>دي مقارنة للتعليمات، مفيش رد متولّد من موديل.</p>
        </section>}
        {trial.voiceSimulator&&<section className="rounded-xl bg-slate-50 p-3">
          <b>محاكي سارة</b>
          <p>اتغيّرت تعليمات جلسة الصوت والرد الخلفي من إصدار {trial.voiceSimulator.baseVersion} لمعاينة إصدار {trial.voiceSimulator.version}.</p>
          <p>التجربة من غير صوت. النطق المسموع وسرعة الرد محتاجين تقييم منفصل.</p>
        </section>}
        {trial.siteReview&&<section className="rounded-xl bg-slate-50 p-3">
          <b>تجربة تعليمات الموقع</b>
          <p>اتغيّرت تعليمات {adapters[trial.siteReview.channel]} من إصدار {trial.siteReview.baseVersion} لمعاينة إصدار {trial.siteReview.version}.</p>
          <p>استخدمنا نفس الكود اللي بيجهّز تعليمات التطبيق من غير فتح جلسة.</p>
        </section>}
        {Object.entries(trial.replays||{}).map(([channel,replay])=>
          <section key={channel} aria-label={"نتيجة اختبار الاعتراض · "+channel} className="rounded-xl border p-3">
            <b>نتيجة فحص الردين · {channel==="call"?"المكالمات":channel==="website"?"الموقع":"واتساب"}</b>
            {replay.reversesLesson&&<p className="font-bold text-amber-900">التصحيح هيعكس حكم المثال في الدرس رقم {replay.reversesLesson} على القاعدة {target}. الرد المرفوض سابقًا هيبقى مقبول في التجربة دي.</p>}
            <p>قبل الدرس · الرد الغلط {replay.before.rejected.passed?"مرّ":"اتحجب"}</p>
            <p>بعد الدرس · الرد الغلط {replay.after.rejected.passed?"مرّ":"اتحجب"} والرد المصحح {replay.after.corrected.passed?"مرّ":"اتحجب"}</p>
            {replay.greetings?.length ? <div className="my-2 rounded-lg bg-white p-2">
              <p>قبل الدرس اتمنع {replay.greetings.filter(v=>v.blockedBefore).length} من {replay.greetings.length} ردود بمقدمة.</p>
              <p>بعد الدرس اتحجب الرد الغلط ومرّ التصحيح مع كل مقدمة من دول</p>
              <p className="break-words">{replay.greetings.map(v=>v.prefix).join(" · ")}</p>
            </div>:null}
            <p>{channel==="whatsapp"?"الفحص متصل بمساري الرد التلقائي والمسودة المحليين.":channel==="call"?
              "الفحص متصل بمساعد سارة النصّي في المراجعة المحلية.":"ده اختبار الإصدار داخل العقل. الصوت المباشر على الموقع لسه من غير فحص قبل النطق."}</p>
            <p>الاختبار بيقارن صيغة الاعتراض والرد. اختلاف المعنى أو الصياغة محتاج مراجعة بشرية.</p>
          </section>)}
        {trial.releases.map(r=><details key={r.channel} className="rounded-xl border p-3">
          <summary className="cursor-pointer font-bold">{r.channel} · إصدار {r.version}</summary>
          <code dir="ltr" className="block break-all text-xs">{r.fingerprint}</code>
          <p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words p-2">{r.body}</p>
        </details>)}
        <label className="flex gap-2"><input type="checkbox" checked={checked} onChange={e=>confirm(e.target.checked)}/>
          راجعت النص والقنوات. دي تعليمات ثابتة من غير أسعار أو عروض أو بيانات عميل.</label>
      </div>}
      {failed&&<p role="alert">تعذّر تأكيد الإصدار. راجع الأمثلة والتعارضات وحدّث القائمة لو النص اتغيّر.</p>}
      <button disabled={!target||busy||incomplete||conflicts.length>0||!!trial&&!checked} className={button} onClick={submit}>
        {busy?"جاري التحقق…":trial?"اعتماد وتفعيل محلي":"تجربة ومعاينة"}</button>
    </Modal>}
  </div>;
}

type Recovery = {
  id:string;batch:string;rule:string;before:string;after:string|null;
  impact:{channel:string;from:number;to:number;sequence:number;approvedBy:string;approvedAt:string}[];
};
type Receipt={
  readback:true;
  replay:null|{blockedBefore:boolean;blockedAfter:true;correctedAfter:true;reversesLesson?:string;greetings?:{tested:number;blockedBefore:number}};
  application:null|{channel:keyof typeof adapters;baseVersion:number;version:number;before:string;after:string;
    backendBefore?:string;backendAfter?:string};
};

function LocalChecks({checks}:{checks:Receipt|null}) {
  if(!checks)return <p className="text-slate-600">تفاصيل تجربة النسخة غير مسجّلة</p>;
  const {application:app,replay}=checks;
  const labels=app?.channel==="orb"?["العربي قبل","العربي بعد","الإنجليزي قبل","الإنجليزي بعد"]:["قبل","بعد","الخلفية قبل","الخلفية بعد"];
  return <div className="mt-2 space-y-1 rounded-xl bg-slate-50 p-3">
    <b>نتيجة التجربة عند اعتماد النسخة</b>
    <p>اتحققنا من قراءة نص الإصدار من قاعدة المراجعة.</p>
    {replay?<p>{replay.blockedBefore?"الخطأ كان محجوب قبل التجربة":"الخطأ مرّ قبل التجربة"}، وبعدها اتحجب ومرّ التصحيح.</p>
      :<p>مفيش مثال تصحيح جديد اتجرّب مع الإصدار ده.</p>}
    {replay?.reversesLesson&&<p>الإصدار عكس حكم المثال في الدرس رقم {replay.reversesLesson}.</p>}
    {replay?.greetings&&<p>ردود بمقدّمة قصيرة · اتحجب {replay.greetings.blockedBefore} قبل التجربة و{replay.greetings.tested} بعدها. التصحيح مرّ في كل الحالات.</p>}
    {app?<div>
      <p>اتقارنت مدخلات {adapters[app.channel]} بين إصدار {app.baseVersion} وإصدار {app.version}.</p>
      <details className="text-xs text-slate-700">
        <summary className="cursor-pointer py-2 font-bold">بصمات المدخلات قبل وبعد</summary>
        {[app.before,app.after,app.backendBefore,app.backendAfter]
          .map((value,i)=>value?<p key={labels[i]}>{labels[i]}<bdi className="block break-all font-mono" dir="ltr">{value}</bdi></p>:null)}
      </details>
    </div>:<p>مفيش مقارنة مسجّلة لمدخلات التطبيق.</p>}
    <p className="text-xs text-slate-600">التجربة محلية. جودة الرد الفعلي ووصوله للعميل ما اتقاسوش هنا.</p>
  </div>;
}

type EventItem={
  checks:Receipt|null;
  sequence:string;previous:number|null;version:number;rule:string|null;actor:string|null;
  approvedAt:string|null;approvedBy:string|null;changedAt:string|null;fingerprint:string|null;
  kind:"activate"|"rollback"|"first"|"switch";current:boolean;cases:number|null;
};
type EventPage={channel:string;entries:EventItem[];after:string|null};
const kinds={activate:"تفعيل",rollback:"رجوع",first:"أول تفعيل",switch:"تغيير الإصدار"};
function stamp(value:string) {
  const date=new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString("ar-EG",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Cairo"}) : "تاريخ غير متاح";
}

type AuditEvidence={approved:boolean;staticOnly:boolean;passed:boolean;readback:boolean;regressionCases:number|null};
type AuditItem={sequence:string;channel:keyof typeof adapters;version:number;fromVersion?:number|null;
  kind?:keyof typeof kinds;current:boolean;changedAt:string|null;approvedAt:string|null;
  fingerprint:string|null;evidence:AuditEvidence};
const reportReasons:Record<string,string>={
  duplicate:"سجل مكرر",missing:"التفعيل الحالي",not_current:"تأكيد التفعيل",fingerprint:"بصمة النسخة",
  approved:"الاعتماد",staticOnly:"مراجعة المحتوى الثابت",passed:"نجاح الاختبار",readback:"دليل قراءة النسخة",
};
type AuditMeasurement={channel:keyof typeof adapters;version:number;sequence:string;available:boolean;
  reason:null|"not_instrumented"|"schema_unavailable"|"account_unavailable"|"no_observations";
  delivery:false;totals?:{total:number;failed:number;p50:number|null;p90:number|null;changed?:number;
    sourceChanged?:number;accepted?:number;held?:number;handoff?:number;measured?:number;tokens?:string|null}};
type AuditReport={generatedAt:string;scope:"local_review";complete:boolean;
  missing:{channel:keyof typeof adapters;reasons:string[]}[];current:AuditItem[];events:AuditItem[];partial:boolean;
  measurements:{window:{since:string;through:string};observedOnly:true;delivery:false;channels:AuditMeasurement[]}|null};

function downloadAudit(file:BatchFile|AuditReport,name:string){
  const href=URL.createObjectURL(new Blob([JSON.stringify(file,null,2)],{type:"application/json"}));
  try{
    const a=document.createElement("a");
    a.href=href;a.download="tycoons-brain-"+name+".json";
    a.click();
  }finally{setTimeout(()=>URL.revokeObjectURL(href),3000);}
}

type BatchFile={
  digest:string;
  event:{format:number;environment:string;channels:{sequence:string;channel:string}[]};
};
function ActivationFile({channel,sequence}:{channel:string;sequence:string}){
  const {token}=useAdmin();
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const save=async()=>{
    if(busy)return;
    setBusy(true);setFailed(false);
    try{
      const result=await adminApi.brainReview<BatchFile>(token,"release_report",{channel,sequence});
      if(result.event.environment!=="local"||result.event.format!==1||!/^[0-9a-f]{64}$/.test(result.digest)||
         !result.event.channels.some(r=>r.sequence===sequence&&r.channel===channel))throw Error();
      downloadAudit(result,channel+"-"+sequence);
    }catch{setFailed(true);}
    finally{setBusy(false);}
  };
  return <div className="space-y-1 py-2">
    <p className="text-xs leading-5 text-slate-600">ملف JSON محلي لكل قنوات الدفعة. فيه أرقام النسخ وبصماتها ونتائج الفحوص المسجّلة، من غير أسماء أو نصوص الدروس.</p>
    <button type="button" className={button} disabled={busy} onClick={save}>{busy?"جاري تجهيز الملف…":"تنزيل دليل الدفعة"}</button>
    {failed&&<p role="alert">تعذّر استخراج دليل كامل للدفعة. راجع سجل التفعيل.</p>}
  </div>;
}

export function BrainAuditReport() {
  const {token,isOwner}=useAdmin();
  const [report,setReport]=useState<AuditReport|null>(null);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  if(!isOwner)return null;
  const read=async()=>{
    if(busy)return;
    setBusy(true);setFailed(false);
    try {
      const result=await adminApi.brainReview<AuditReport>(token,"release_report",{});
      if(result.scope!=="local_review"||typeof result.complete!=="boolean"||!Array.isArray(result.missing)||
        !Array.isArray(result.current)||!Array.isArray(result.events))throw Error();
      if(!result.measurements){
        if(result.complete||!result.missing.length)throw Error();
      }else if(result.measurements.delivery!==false||result.measurements.observedOnly!==true||
        !Array.isArray(result.measurements.channels))throw Error();
      setReport(result);
    } catch {setReport(null);setFailed(true);}
    finally {setBusy(false);}
  };
  const download=()=>{if(report?.complete&&!busy)downloadAudit(report,"release-report");};
  return <section aria-label="تقرير اعتماد الإصدارات والرجوع" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><b>تقرير اعتماد الإصدارات والرجوع</b><p className="text-xs text-slate-600">أرقام وبصمات وإيصالات فقط؛ من غير نصوص عملاء أو تدريب أو قواعد.</p></div>
      <button className={button} disabled={busy} onClick={read}>{busy?"جاري إعداد التقرير…":report?"تحديث التقرير":"إعداد التقرير"}</button>
    </div>
    {failed&&<p role="alert">تعذّر إعداد التقرير من سجل التفعيل الحالي.</p>}
    {report&&<>
      <p>وقت التقرير بتوقيت القاهرة · {stamp(report.generatedAt)}</p>
      <p className={report.complete?"font-bold text-emerald-800":"font-bold text-amber-900"}>
        {report.complete?"التقرير كامل للخمس قنوات الحالية":"التقرير ناقص ومش متاح للتنزيل كدليل اعتماد"}
      </p>
      {!report.complete&&report.missing.map(row=><p key={row.channel} className="text-sm text-amber-900">
        {adapters[row.channel]} · ينقصه {row.reasons.map(r=>reportReasons[r]||"دليل غير متاح").join("، ")}
      </p>)}
      <div className="grid min-w-0 gap-3 lg:grid-cols-2">{report.current.map(r=>{
        const measurement=report.measurements?.channels.find(row=>row.channel===r.channel&&row.version===r.version&&row.sequence===r.sequence);
        return <article key={r.channel} className="min-w-0 rounded-xl border p-3">
          <b>{adapters[r.channel]} · إصدار {r.version} · تفعيل {r.sequence}</b>
          <p>{r.evidence.approved&&r.evidence.staticOnly&&r.evidence.passed?"إيصال الاعتماد موجود":"إيصال الاعتماد ناقص"} · {r.evidence.readback?"قراءة النسخة مثبتة":"قراءة النسخة غير مسجلة"}</p>
          <p>{r.approvedAt?"اعتماد "+stamp(r.approvedAt):"وقت الاعتماد غير متاح"}</p>
          {r.fingerprint?<bdi dir="ltr" className="block break-all font-mono text-xs">{r.fingerprint}</bdi>:<p className="text-amber-900">بصمة غير متاحة</p>}
          <div className="mt-2 rounded-lg bg-slate-50 p-2 text-sm">
            <b>قياس نفس الإصدار والتفعيل</b>
            {measurement?.available&&measurement.totals?<>
              <p>طلبات مرصودة {measurement.totals.total} · فشل {measurement.totals.failed}</p>
              <p>زمن 50% {measurement.totals.p50??"غير متاح"} ms · 90% {measurement.totals.p90??"غير متاح"} ms</p>
            </>:<p className="text-slate-600">غير متاح</p>}
            <p className="text-xs text-slate-600">نجاح الطلب لا يثبت وصول رد للعميل.</p>
          </div>
        </article>})}</div>
      <details><summary className="cursor-pointer font-bold">أحدث التفعيلات وعمليات الرجوع · {report.events.length}</summary>
        {report.events.map(r=><article key={r.channel+"-"+r.sequence} className="my-2 border-t pt-2 text-sm">
          <b>{adapters[r.channel]} · {r.kind?kinds[r.kind]:"تغيير"} {r.fromVersion!=null?"من "+r.fromVersion+" إلى ":"لإصدار "}{r.version}</b>
          <p>تفعيل {r.sequence}{r.current?" · الحالي":""}{r.changedAt?" · "+stamp(r.changedAt):""}</p>
          <p>اعتماد ثابت {r.evidence.staticOnly?"موجود":"غير مسجل"} · اختبار {r.evidence.passed?"ناجح":"غير مثبت"} · حالات منع التكرار {r.evidence.regressionCases??"غير مسجلة"}</p>
        </article>)}
        {report.partial&&<p>معروض أحدث ١٠٠ تفعيل فقط.</p>}
      </details>
      <button className={button} disabled={busy||!report.complete} onClick={download}>تنزيل JSON للمراجعة</button>
      <p className="text-xs text-slate-600">{report.measurements?<span>القياس من {stamp(report.measurements.window.since)} إلى {stamp(report.measurements.window.through)}.</span>:
        <span>المقارنة غير متاحة لحد ما نتحقق من تفعيل كل قناة.</span>} التقرير من بيئة المراجعة المحلية، ومش إثبات نشر أو وصول رد لعميل.</p>
    </>}
  </section>;
}

export function BrainHistory({channel}:{channel:string}) {
  const {token,isOwner}=useAdmin();
  const [page,show]=useState<EventPage|null>(null);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  if(!isOwner||channel==="shared")return null;
  const read=async(after:string|null)=>{
    if(busy)return;
    setBusy(true);setFailed(false);
    try {
      const result=await adminApi.brainReview<EventPage>(token,"release_history",{channel,after});
      if(result.channel!==channel||!Array.isArray(result.entries))throw Error();
      show({...result,entries:after&&page?[...page.entries,...result.entries]:result.entries});
    }catch{show(null);setFailed(true);}
    finally{setBusy(false);}
  };
  return <section aria-label="سجل التفعيل المحلي" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <button disabled={busy} className="font-bold text-teal-800" onClick={()=>read(null)}>
        {busy?"جاري قراءة السجل…":page?"تحديث السجل":"سجل التفعيل والرجوع"}</button>
      {page&&<button disabled={busy} onClick={()=>show(null)}>إخفاء</button>}
    </div>
    {failed&&<p role="alert">تعذّرت قراءة سجل التفعيل. حاول تاني.</p>}
    {page&&<>
      <p className="text-xs text-slate-600">السجل محلي. توقيت القاهرة. اعتماد النسخة ممكن يسبق آخر تفعيل ليها.</p>
      {!page.entries.length&&<p>لا توجد تفعيلات للقناة.</p>}
      {page.entries.map(e=><article key={e.sequence} className="break-words border-t border-slate-100 pt-3 text-sm leading-7">
        <b>{kinds[e.kind]} {e.previous!==null?"من "+e.previous+" إلى ":"لإصدار "}{e.version}</b>
        {e.current&&<span className="mx-2 rounded bg-emerald-50 px-2 text-emerald-800">الحالي</span>}
        <p>تسلسل {e.sequence}{e.rule&&<> · القاعدة <bdi>{e.rule}</bdi></>}</p>
        <details><summary className="cursor-pointer font-bold text-teal-800">دليل التفعيل</summary>
          <p className="break-all">نفّذ التغيير <bdi>{e.actor||"غير مسجل"}</bdi>{e.changedAt?" · "+stamp(e.changedAt):" · وقت التغيير غير مسجّل"}</p>
          <p className="break-all">اعتمد النسخة <bdi>{e.approvedBy||"غير مسجل"}</bdi>{e.approvedAt&&" · "+stamp(e.approvedAt)}</p>
          {e.cases!==null&&<p>أمثلة منع التكرار في النسخة · {e.cases}</p>}
          <LocalChecks checks={e.checks}/>
          <ActivationFile channel={page.channel} sequence={e.sequence}/>
          {e.fingerprint?<p>بصمة النسخة <bdi className="block break-all font-mono text-xs">{e.fingerprint}</bdi></p>:<p>بصمة غير متاحة</p>}
        </details>
      </article>)}
      {page.after&&<button className={button} disabled={busy} onClick={()=>read(page.after)}>عرض تفعيلات أقدم</button>}
    </>}
  </section>;
}

export function BrainRollback({batch,names,reload}:{batch:string;names:Record<string,string>;reload:()=>void}){
  const {isOwner,token,notify}=useAdmin();
  const [open,show]=useState(false);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const [plan,setPlan]=useState<Recovery|null>(null);
  if(!isOwner)return null;
  const inspect=async()=>{
    if(busy)return;
    setBusy(true);setPlan(null);setFailed(false);show(true);
    try{
      const result=await adminApi.brainReview<Recovery>(token,"rollback_trial",{batch});
      if(result.batch!==batch||!result.id||!result.impact.length)throw Error();
      setPlan(result);
    } catch {setFailed(true);}
    finally {setBusy(false);}
  };
  const undo=async()=>{
    if(busy||!plan||failed)return;
    setBusy(true);
    try {
      await adminApi.brainReview(token,"rollback",{batch},{batch,id:plan.id,approved:true});
      notify("رجع الإصدار السابق لكل القنوات المتأثرة");reload();
    } catch {setFailed(true);setPlan(null);}
    finally {setBusy(false);}
  };
  return <>
    <button className="font-bold text-teal-800" disabled={busy} onClick={inspect}>مراجعة الرجوع</button>
    {open&&<Modal title="الرجوع للإصدار السابق محليًا" onClose={()=>{if(!busy)show(false);}}>
      {busy&&<p role="status">جاري التحقق من كل القنوات…</p>}
      {failed&&<p role="alert">تعذّر تأكيد الرجوع لكل القنوات. حدّث سجل التفعيل وراجع أحدث إصدار قبل المحاولة.</p>}
      {plan&&<div className="space-y-3 break-words">
        <p>تمت تجربة الرجوع محليًا من غير حفظ. هيتغيّر إصدار القاعدة <bdi>{plan.rule}</bdi> في القنوات دي سوا.</p>
        <div className="rounded-xl bg-slate-50 p-3"><b>حاليًا</b><p>{plan.before}</p></div>
        <div className="rounded-xl bg-teal-50 p-3"><b>بعد الرجوع</b><p>{plan.after??"القاعدة هترجع مسودة ومش هتدخل في الردود."}</p></div>
        <ul>{plan.impact.map(i=><li key={i.channel} className="py-1">
          {names[i.channel]} · من {i.from} إلى {i.to} · تسلسل {i.sequence}
        </li>)}</ul>
        <p className="text-sm text-slate-600">تصحيحات الأسعار والعروض والحقائق مش هتتغيّر برجوع القاعدة.</p>
        <button className={button} disabled={busy||failed} onClick={undo}>تأكيد الرجوع للدفعة كلها</button>
      </div>}
    </Modal>}
  </>;
}
