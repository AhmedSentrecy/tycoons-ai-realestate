import { useState } from "react";
import { adminApi, type BrainView } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import { Modal, inputClass } from "./ui";

const button = "rounded-xl bg-[#102435] px-4 py-2 text-sm font-bold text-white disabled:opacity-40";
type Conflict = {code:string;reason:string;current?:string};
type Trial = {
  id:string;
  before:string|null;
  after:string;
  releases:{channel:string;version:number;body:string;fingerprint:string}[];
};
type Props = {view:BrainView; lesson:BrainView["lessons"][number]; reload:()=>void};

export function BrainRelease({view,lesson,reload}:Props) {
  const {isOwner,token,notify}=useAdmin();
  const [open,show]=useState(false);
  const [target,select]=useState("");
  const [trial,setTrial]=useState<Trial|null>(null);
  const [conflicts,setConflicts]=useState<Conflict[]>([]);
  const [checked,confirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  if(!isOwner || lesson.reviewed || lesson.status!=="new") return null;
  const reset=()=>{confirm(false);setTrial(null);setFailed(false);setConflicts([]);};
  const submit=async()=>{
    if(busy || !target || (trial&&!checked)) return;
    setBusy(true);setFailed(false);
    const input={lessonId:lesson.id,...(target==="+"?{}:{target})};
    try {
      if(!trial) {
        const result=await adminApi.brainReview<Trial|{conflicts:Conflict[]}>(token,"trial",input);
        if("conflicts" in result) setConflicts(result.conflicts);
        else setTrial(result);
      }
      else {
        await adminApi.brainReview(token,"release",input,{id:trial.id,staticOnly:true,approved:true});
        notify("اتفعّل الإصدار في بيئة المراجعة المحلية");
        reload();
      }
    } catch { reset();setFailed(true); }
    finally {setBusy(false);}
  };
  return <div className="mt-3">
    <button className={button} onClick={()=>{reset();select("");show(true);}}>مراجعة الإصدار</button>
    {open&&<Modal title="تجربة إصدار محلي" onClose={()=>{if(!busy)show(false);}} wide>
      <label className="block">إزاي هتستخدم الدرس؟
        <select className={inputClass} disabled={busy} value={target} onChange={e=>{reset();select(e.target.value);}}>
          <option value="">اختار الإجراء</option>
          <option value="+">إضافة قاعدة جديدة</option>
          {view.rules.filter(r=>r.channel===lesson.channel).map(r=>
            <option key={r.code} value={r.code}>تعديل {r.code} · {r.text_ar.slice(0,65)}</option>)}
        </select>
      </label>
      <p className="my-3 whitespace-pre-wrap break-words">{lesson.proposed_text}</p>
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
        <p>نجحت تجربة توصيل النص للقنوات دي. مفيش ردود عملاء أو تقييم جودة في الاختبار.</p>
        {trial.releases.map(r=><details key={r.channel} className="rounded-xl border p-3">
          <summary className="cursor-pointer font-bold">{r.channel} · إصدار {r.version}</summary>
          <code dir="ltr" className="block break-all text-xs">{r.fingerprint}</code>
          <p className="max-h-56 overflow-y-auto whitespace-pre-wrap break-words p-2">{r.body}</p>
        </details>)}
        <label className="flex gap-2"><input type="checkbox" checked={checked} onChange={e=>confirm(e.target.checked)}/>
          راجعت النص والقنوات. دي تعليمات ثابتة من غير أسعار أو عروض أو بيانات عميل.</label>
      </div>}
      {failed&&<p role="alert">تعذّر تأكيد الإصدار. حدّث القائمة وراجع أي تعديل متعارض أو نص مكرر.</p>}
      <button disabled={!target||busy||conflicts.length>0||!!trial&&!checked} className={button} onClick={submit}>
        {busy?"جاري التحقق…":trial?"اعتماد وتفعيل محلي":"تجربة ومعاينة"}</button>
    </Modal>}
  </div>;
}

export function BrainRollback({batch,view,reload}:{batch:string;view:BrainView;reload:()=>void}){
  const {isOwner,token,notify}=useAdmin();
  const [open,show]=useState(false);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  if(!isOwner)return null;
  const undo=async()=>{
    if(busy)return;
    setBusy(true);
    try {
      await adminApi.brainReview(token,"rollback",{batch},{batch,approved:true});
      notify("رجع الإصدار السابق لكل القنوات المتأثرة");reload();
    } catch {setFailed(true);}
    finally {setBusy(false);}
  };
  return <>
    <button className="font-bold text-teal-800" onClick={()=>show(true)}>مراجعة الرجوع</button>
    {open&&<Modal title="الرجوع للإصدار السابق محليًا" onClose={()=>{if(!busy)show(false);}}>
      <p>هيتم الرجوع عن تعديل القاعدة في الدفعة كلها مع الاحتفاظ بسجل الإصدارات.</p>
      <p className="my-2">{view.versions.filter(v=>v.batch===batch).map(v=>v.channel+" "+v.version).join("، ")}</p>
      {failed&&<p role="alert">تعذّر الرجوع. راجع آخر إصدار لكل قناة.</p>}
      <button className={button} disabled={busy||failed} onClick={undo}>تأكيد الرجوع للدفعة كلها</button>
    </Modal>}
  </>;
}
