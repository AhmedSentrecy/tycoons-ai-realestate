import { useEffect, useState } from "react";
import { adminApi, type BrainPerformance } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import BrainQuality, {type StartLesson} from "./BrainQuality";
import { isPerformanceReport } from "../../lib/brainPerformance";
import type { MeasuredLesson } from "../../lib/brainMeasuredLesson";

const labels = {crm:"ردود واتساب",mcp:"Website MCP",webmcp:"WebMCP",orb:"مرشد الموقع",usage:"استخدام AI"};
const date = (iso:string) => new Intl.DateTimeFormat("ar-EG",{timeZone:"Africa/Cairo",dateStyle:"short",timeStyle:"short"}).format(new Date(iso));
const cell = (value:number|null, digits=0) => value==null ? "—" : new Intl.NumberFormat("ar-EG",{maximumFractionDigits:digits}).format(value);
export function PerformanceReport({report}:{report:BrainPerformance}) {
  return <section dir="rtl" className="space-y-4">
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="text-lg font-bold">أداء القنوات · آخر ٧ أيام</h3>
      <p className="text-sm text-slate-600">آخر قراءة: {date(report.checked)} بتوقيت القاهرة. اليوم الحالي غير مكتمل.</p>
      <p className="text-sm text-slate-600">آخر نشاط ليس دليلًا على حداثة البيانات. الفشل المسجل ليس تشخيصًا لسببه ولا ضمانًا لاكتمال السجل.</p>
      <p className="text-sm text-slate-600">زمن الصوت والرصيد غير مقاسين هنا. راجع نتائج الإصدارات لتقديرات تكلفة المرفقات وفحص الردود ومصدر السعر.</p>
    </div>
    <section className="rounded-2xl border border-slate-200 bg-white p-4">
      <h4 className="font-bold">عمر سجلات المخزون المتاحة</h4>
      <p className="mt-1 text-sm text-slate-600">وقت تعديل سجل الوحدة في الموقع، مش وقت جلب نسخة القناة ولا تأكيد سعر أو إتاحة من المطور. الفئات للمتابعة فقط، لا تغير حالة الوحدة.</p>
      {report.inventory?.status!=="ok"?<p role="status" className="mt-2 text-amber-800">تاريخ سجلات المخزون غير متاح. مش صفر.</p>:
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          {([[ "السجلات المتاحة",report.inventory.n],["خلال ٢٤ ساعة",report.inventory.within_24h],
            ["من ٢٤ ساعة إلى ٧ أيام",report.inventory.within_7d],["أكثر من ٧ أيام",report.inventory.older],
            ["بدون تاريخ",report.inventory.missing],["تاريخ مستقبلي",report.inventory.future]] as const).map(([label,n])=>
            <div key={label} className="rounded-xl bg-slate-50 p-3"><dt>{label}</dt><dd className="font-bold">{cell(n)}</dd></div>)}
          <div className="col-span-2 sm:col-span-3"><dt>أحدث تعديل سجل غير مستقبلي</dt><dd>{report.inventory.newest_record?date(report.inventory.newest_record):"—"}</dd></div>
        </dl>}
    </section>
    {report.sources.map(source=><section key={source.src} className="rounded-2xl border border-slate-200 bg-white p-4">
      <h4 className="font-bold">{labels[source.src]}</h4>
      {source.status==="unavailable"?<p role="status" className="mt-2 text-amber-800">القياس غير متاح. مش صفر.</p>:<div className="mt-3 overflow-x-auto">
        <table className="min-w-[900px] w-full text-center text-sm">
          <thead className="bg-slate-100"><tr>{["اليوم","الطلبات","الفشل المسجل","نسبة الفشل المسجل (%)","العينة","الوسيط (ث)","المئين ٩٠ (ث)","تكلفة مسجلة ($)","متوسط التكلفة المقاسة ($)","آخر نشاط"].map(t=><th key={t} className="p-2">{t}</th>)}</tr></thead>
          <tbody>{source.rows.map(r=><tr className="border-b border-slate-100" key={r.day}>
            <td className="p-2" dir="ltr">{r.day}</td><td>{cell(r.n)}</td><td>{cell(r.failed)}</td><td>{cell(r.failed===null||!r.n?null:100*r.failed/r.n,1)}</td>
            <td>{cell(r.sample)}</td><td>{cell(r.p50,1)}</td><td>{cell(r.p90,1)}</td>
            <td>{cell(r.cost,6)}</td><td>{cell(r.cost===null||!r.sample?null:r.cost/r.sample,6)}</td><td>{r.last_seen?date(r.last_seen):"—"}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {source.src==="crm"&&<p className="mt-2 text-sm text-slate-600">زمن الرد التلقائي التالي مباشرة لرسالة عميل؛ العينة تشمل المرسل/المُسلّم/المقروء فقط.</p>}
      {(source.src==="orb"||source.src==="usage")&&<p className="mt-2 text-sm text-slate-600">التكلفة المسجلة للمصدر وحده؛ ما تجمعهاش مع المصدر التاني لاحتمال التداخل. العينة هي عدد القيم المتاحة، والمتوسط محسوب عليها فقط.</p>}
    </section>)}
  </section>;
}
export default function BrainPerformanceTab({onLesson,onTrain}:{onTrain?:StartLesson;onLesson?:(value:MeasuredLesson)=>void}) {
  const {token,isOwner}=useAdmin();
  const [generation,setGeneration]=useState(0);
  const [showQuality,toggle]=useState(false);
  const [state,setState]=useState<{token:string;generation:number;report?:BrainPerformance;failed?:boolean}|null>(null);
  useEffect(()=>{
    if(!isOwner)return;
    let valid=true;
    void adminApi.brainPerformance(token).then(report=>{if(valid)setState(isPerformanceReport(report)?{token,generation,report}:{token,generation,failed:true});})
      .catch(()=>{if(valid)setState({token,generation,failed:true});});
    return ()=>{valid=false;};
  },[token,isOwner,generation]);
  if(!isOwner)return null;
  const current=state?.token===token&&state.generation===generation?state:null;
  return <div className="space-y-3">
    <button className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold" onClick={()=>setGeneration(v=>v+1)}>تحديث القياس</button>
    <button className="ms-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold" aria-expanded={showQuality} onClick={()=>toggle(v=>!v)}>
      {showQuality?"إخفاء نتائج الإصدارات":"نتائج الإصدارات"}</button>
    {showQuality&&<BrainQuality key={token+":"+generation} token={token} onLesson={onLesson} onTrain={onTrain}/>}
    {!current?<p role="status">جاري قراءة المؤشرات…</p>:current.failed||!current.report?
      <p role="alert" className="text-amber-800">تعذر تحميل المؤشرات. لا توجد نتيجة مؤكدة.</p>:<PerformanceReport report={current.report}/>}
  </div>;
}
