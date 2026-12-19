import { useEffect, useState } from "react";
import { adminApi, type LessonOrigin } from "../../lib/adminApi";

import type { MeasuredLesson } from "../../lib/brainMeasuredLesson";

export type StartLesson=(origin:LessonOrigin,channel:"shared"|"whatsapp")=>void;
type Group={
  issues:{reason:string;held:number;failed:number;can_train:boolean}[];
  mode:"draft"|"auto_reply";version:number;sequence:string;matched:boolean;
  total:number;accepted:number;held:number;failed:number;handoff:number;
  p50:number;p90:number;measured:number;tokens:string|null;reason:string|null;reproducible:boolean;
};
const toolTitles:Record<string,string>={
  search_properties:"البحث",get_property_details:"التفاصيل",compare_properties:"المقارنة",
  calculate_payment_plan:"السداد",get_inventory_summary:"ملخص المخزون",create_whatsapp_inquiry:"تجهيز استفسار",
};
const sources:Record<string,string>={mcp:"MCP",webmcp:"WebMCP",voice:"طلب بصيغة صوتية"};
type ToolMeasurement={
  source:string;tool:string;total:number;failed:number;degraded:number;
  inventory:number;payment:number;invalid:number;p50:number;p90:number;
};
const readerKinds={image:"صور",sheet:"شيتات",pdf:"ملفات PDF"};
type ReaderCost={kind:keyof typeof readerKinds;calls:number;rechecks:number;unlinked:number;
  attachments:number;measured:number;usd:string|null;average:string|null};
type PriceDates={source:"owner"|"developer";total:number;recent_source:number;recent_confirmation:number;
  reconfirmed_older:number;latest_source:string;latest_confirmation:string;
  no_expiry:number;expires_today:number;next_expiry:string|null};
type Review={
  reader?:ReaderCost[]|null;
  checked:string;since:string;partial?:boolean;
  releases:{channel:string;version:number;sequence:string}[];
  prices:{dates:PriceDates[];total:number;owner:number;developer:number;recent:number;latest:string|null;unverified:number;
    held:number;provisional:number;phase:number;mismatch:number;unavailable:number;evidence:number}|null;
  facts:{total:number;visible:number;pending:number;conflict:number;expired:number;unverified:number};
  tools:ToolMeasurement[]|null;
  toolReleases?:{partial:boolean;rows:{web_version:number|null;web_sequence:string|null;
    filter_version:number|null;filter_sequence:string|null;calls:number;changed:number;withdrawn:number;failed:number;
    p50:number;p90:number;matched:boolean}[]}|null;
  groups:Group[]|null;
};
const labels:Record<string,string>={
  context_changed:"تغيرت حالة المحادثة",source_changed:"تعذّر تثبيت المصدر",request_mismatch:"الوحدة خارج طلب العميل",release_changed:"الإصدار اتغير",
  provider_error:"فشل التوليد",human_review:"مطلوب موظف",reviewed_incident:"تكرار رد مرفوض سبق تدريبه",
  identity:"تعريف غير صحيح بالمساعدة",internal_disclosure:"كشف تعليمات أو أداة داخلية",language:"لغة غير مناسبة للطلب",
  type_known:"سؤال متكرر عن نوع الوحدة",contact_source:"مصدر الرقم غير مثبت",contact_claim:"ادعاء تعديل التواصل",
  declined_call:"اقتراح مكالمة بعد رفضها",
  discovery_question:"سؤال مفتوح محتاج تحديد المنطقة أو النوع قبل البحث",
  clarification_required:"المساحة أو الميزانية غير محسومة",
  withdrawn_fact:"تكرار معلومة مسحوبة أو غير مؤكدة",
  unverified_fact:"وصف لموقع أو مرفق أو موعد من غير سند مطابق، أو نفي معلومة معتمدة",
  fact_scope:"المعلومة تخص مطور أو مشروع أو مرحلة مختلفة، أو الاختيار غير واضح",
  premature_purpose:"سؤال الغرض قبل العرض",premature_budget:"سؤال الميزانية قبل وقته",budget_known:"الميزانية معروفة أو اتسألت قبل كده",purpose_known:"الغرض معروف",
  multiple_questions:"أكتر من سؤال",question_limit:"الطلب وصل لحد الأسئلة",missing_price_date:"تاريخ ناقص",different_dated_quote:"مرجع السعر اتغير",
  unsupported_figure:"رقم أو شرط من غير سند",missing_current_unit:"تفاصيل الوحدة غير مؤكدة",
  wrong_unit_type:"نوع الوحدة غير موضح بدقة",missing_schedule:"خطة مؤكدة غائبة عن العرض",
  missing_delivery:"بيان الاستلام ناقص",price_date_order:"التاريخ قبل إتمام العرض",unsafe_disclosure:"وصف فروق الوحدة محتاج مراجعة",
  unverified_offer:"العرض غير مؤكد",missing_finishing:"حالة التشطيب ناقصة",promise_or_guarantee:"وعد أو ضمان",
  link_or_contact:"رابط أو وسيلة تواصل",refusal:"العميل رفض",unsafe_format:"تنسيق غير مقبول",
  empty_or_oversize:"الرد فارغ أو طويل",
};
const channels:Record<string,string>={website:"الموقع",call:"سارة",whatsapp:"واتساب",filter:"القارئ",orb:"مرشد الموقع"};
const count=(value:number)=>Number.isSafeInteger(value)&&value>=0;
const isoDay=(day:unknown)=>typeof day==="string"&&/^\d{4}-\d\d-\d\d$/.test(day);
function validIssues(g:Group){
  const rows=g.issues;
  return Array.isArray(rows)&&rows.length<=64&&rows.every(i=>i&&typeof i.reason==="string"&&
    /^[a-z_]{1,48}$/.test(i.reason)&&count(i.held)&&count(i.failed)&&i.failed+i.held>0&&
    typeof i.can_train==="boolean"&&(!i.can_train||(g.matched&&i.held>0)))&&
    new Set(rows.map(i=>i.reason)).size===rows.length&&
    rows.reduce((n,i)=>n+i.held,0)===g.held&&rows.reduce((n,i)=>n+i.failed,0)===g.failed&&
    (g.reason===null?rows.length===0:rows.some(i=>i.reason===g.reason));
}
const reasonText=(reason:string)=>Object.hasOwn(labels,reason)?labels[reason]:"غير مصنف";
function validDates(p:NonNullable<Review["prices"]>){
  if(!Array.isArray(p.dates)||p.dates.length>2||new Set(p.dates.map(d=>d?.source)).size!==p.dates.length)return false;
  for(const d of p.dates){
    if(!d||!["developer","owner"].includes(d.source)||d.total!==p[d.source]||!d.total||
      ![d.recent_source,d.recent_confirmation,d.reconfirmed_older,d.no_expiry,d.expires_today].every(count)||
      d.recent_source+d.reconfirmed_older!==d.recent_confirmation||d.recent_confirmation>d.total||
      d.no_expiry+d.expires_today>d.total||!isoDay(d.latest_source)||!isoDay(d.latest_confirmation)||
      d.latest_source>d.latest_confirmation||(d.no_expiry===d.total?d.next_expiry!==null:!isoDay(d.next_expiry)))return false;
  }
  return p.dates.reduce((n,d)=>n+d.total,0)===p.owner+p.developer;
}
function valid(r:Review) {
  if(!r||!Array.isArray(r.releases)||r.releases.some(c=>!c||!Object.hasOwn(channels,c.channel)||
    !count(c.version)||typeof c.sequence!=="string"||!/^\d{1,19}$/.test(c.sequence))||!Number.isFinite(Date.parse(r.checked)))return false;
  if(r.reader!=null&&(!Array.isArray(r.reader)||r.reader.length>3||r.reader.some(row=>
    !row||!Object.hasOwn(readerKinds,row.kind)||
    ![row.calls,row.rechecks,row.unlinked,row.attachments,row.measured].every(count)||
    row.attachments+row.unlinked>row.calls||row.rechecks>row.calls||row.measured>row.attachments||
    ![row.usd,row.average].every(n=>row.measured?typeof n==="string"&&/^\d+\.\d{6}$/.test(n):n===null))))return false;
  if(r.tools!==null&&(!Array.isArray(r.tools)||r.tools.length>18||r.tools.some(t=>
    !t||!Object.hasOwn(toolTitles,t.tool)||!Object.hasOwn(sources,t.source)||
    ![t.total,t.failed,t.degraded,t.inventory,t.payment,t.invalid,t.p50,t.p90].every(count)||
    t.total===0||t.failed+t.degraded>t.total||t.inventory+t.invalid>t.failed||
    t.payment+t.inventory+t.invalid>t.failed+t.degraded||t.p50>t.p90)))return false;
  const f=r.facts;
  if(!f||![f.total,f.visible,f.pending,f.conflict,f.expired,f.unverified].every(count)||
    f.total!==f.visible+f.pending+f.conflict+f.expired+f.unverified)return false;
  const p=r.prices;
  if(p!==null&&(!p||![p.total,p.owner,p.developer,p.recent,p.unverified,p.held,p.provisional,p.phase,p.mismatch,p.unavailable,p.evidence].every(count)
    ||p.unverified!==p.held+p.provisional+p.phase+p.mismatch+p.unavailable+p.evidence
    ||p.total!==p.developer+p.owner+p.unverified||p.recent>p.developer||!validDates(p)||
    !(p.latest===null||/^\d{4}-\d\d-\d\d$/.test(p.latest))))return false;
  return r.groups===null||(Array.isArray(r.groups)&&r.groups.length<=40&&r.groups.every(g=>g&&
    ["auto_reply","draft"].includes(g.mode)&&typeof g.matched==="boolean"&&typeof g.reproducible==="boolean"&&
    Array.isArray(g.issues)&&g.reproducible===g.issues.some(i=>i?.reason===g.reason&&i.can_train)&&
    [g.accepted,g.held,g.failed,g.handoff,g.measured,g.p50,g.p90,g.version,g.total].every(count)&&
    g.accepted+g.held+g.failed+g.handoff===g.total&&g.measured<=g.total&&g.p50<=g.p90&&
    /^[1-9]\d*$/.test(g.sequence)&&(g.measured?typeof g.tokens==="string"&&/^\d+$/.test(g.tokens):g.tokens===null)&&
    validIssues(g)));
}

export function MeasuredReason({origin}:{origin:LessonOrigin}){
  return <p className="my-2 rounded-xl bg-teal-50 p-3 font-bold text-teal-950">
    {origin.mode==="draft"?"مسودة الموظف":"الرد التلقائي"} · إصدار {origin.version} · تفعيل {origin.sequence} · {reasonText(origin.reason)}
  </p>;
}

export default function BrainQuality({token,onTrain,onLesson}:{token:string;onTrain?:StartLesson;onLesson?:(value:MeasuredLesson)=>void}) {
  const [report,setReport]=useState<Review|null>();
  useEffect(()=>{
    let active=true;
    void adminApi.brainReview<Review>(token,"quality",{}).then(r=>{
      if(active)setReport(valid(r)?r:null);
    }).catch(()=>{if(active)setReport(null);});
    return ()=>{active=false;};
  },[token]);
  if(report===undefined)return <p role="status">جاري ربط القرارات بالإصدارات…</p>;
  if(!report)return <p role="alert" className="text-amber-800">تعذرت قراءة سجل القرارات المحلي. القياس غير متاح.</p>;
  const p=report.prices,f=report.facts;
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-7">
    <h3 className="font-black">نتائج الإصدارات · آخر ٧ أيام بتوقيت القاهرة</h3>
    <p>النسخ المعتمدة حاليًا في بيئة المراجعة</p>
    <div className="flex flex-wrap gap-2">
      {report.releases.map(c=><span key={c.channel} className="rounded-lg bg-slate-100 px-2">
        {channels[c.channel]} · إصدار {c.version} · تفعيل {c.sequence}</span>)}
    </div>
    {p?<div className="rounded-xl bg-slate-50 p-3">
      <b>مصدر السعر للوحدات المتاحة</b>
      <p>المطوّر {p.developer} · المالك {p.owner} · محجوب {p.unverified}</p>
      {p.unverified>0&&<p className="text-amber-900">سعر غير نهائي {p.provisional} · مرحلة غير محددة {p.phase} · اختلاف المشروع {p.mismatch} · تعذّر التحقق من السداد {p.unavailable} · سعر أو دليل ناقص أو منتهي {p.evidence} · معلّق بقرار المالك {p.held}</p>}
      <p>ده فحص للسعر ومصدره وقت القراءة. كل عرض وخطة وطريقة نطق ليها مراجعة مستقلة.</p>
      {p.dates.length?<p>آخر ٧ أيام بتوقيت القاهرة. تأكيد سعر قديم ما يغيّرش تاريخ المصدر.</p>:<p>مفيش أسعار مؤكدة للمقارنة.</p>}
      {p.dates.map(d=>{
        const name=d.source==="owner"?"المالك":"المطوّر";
        return <section key={d.source} aria-label={"تواريخ أسعار "+name} className="mt-2 border-t pt-2">
          <b>{name} · {d.total}</b>
          <p>من المصدر {d.recent_source} · اتأكدت {d.recent_confirmation} · منها بمصدر أقدم {d.reconfirmed_older}</p>
          <p>أحدث مصدر <bdi>{d.latest_source}</bdi> · آخر تأكيد <bdi>{d.latest_confirmation}</bdi></p>
          <p>من غير تاريخ انتهاء {d.no_expiry} · تنتهي النهارده {d.expires_today}</p>
          {d.next_expiry&&<p>أقرب انتهاء <bdi>{d.next_expiry}</bdi></p>}
        </section>;
      })}
    </div>:<p>تواريخ إثبات الأسعار غير متاحة.</p>}
    <div className="rounded-xl bg-slate-50 p-3">
      <b>معلومات البيع غير المالية</b>
      <p>صالحة للقراءة {f.visible} من {f.total} سجل نشط أو معلّق</p>
      <p>متعارضة {f.conflict} · منتهية {f.expired} · معلّقة {f.pending} · غير موثّقة {f.unverified}</p>
      <p>العدّ حسب السجل. راجع السبب من «تصحيحات المصدر» ثم «حالة المعلومة».</p>
    </div>
    <section aria-label="تكلفة قراءة مرفقات المطورين" className="space-y-2">
      <h4 className="font-bold">تكلفة قراءة مرفقات المطورين</h4>
      {!report.reader?<p>سجل التكلفة أو مرجع المرفق غير متاح.</p>:!report.reader.length?
        <p>مفيش محاولات مسجّلة في الفترة دي.</p>:<>
        <div className="grid min-w-0 gap-2 lg:grid-cols-3">
          {report.reader.map(row=><article key={row.kind} className="min-w-0 rounded-xl border p-3">
            <b>{readerKinds[row.kind]}</b>
            <p>محاولات القراءة {row.calls} · منها إعادة فحص {row.rechecks}</p>
            <p>التكلفة متاحة لـ {row.measured} من {row.attachments} مرفق مرتبط</p>
            {row.measured?<p className="break-words">المجموع {row.usd} · متوسط المرفق {row.average} دولار</p>:
              <p>مفيش تكلفة كافية لحساب المتوسط.</p>}
            {row.unlinked>0&&<p className="text-amber-900">محاولات بدون مرجع مطابق {row.unlinked}</p>}
          </article>)}
        </div>
        <p className="text-xs leading-5 text-slate-600">تقديرات القارئ في الفترة دي فقط. كل مرفق بيتحسب مرة واحدة بكل صفحاته وإعادة الفحص المسجّلة، بشرط وجود قراءة أساسية وتكلفة لكل محاولة مرتبطة. التقدير جزء من سجل الاستخدام العام ومش فاتورة. أي طلب لم يُسجَّل يفضل خارج القياس.</p>
      </>}
    </section>
    <section className="space-y-2">
      <h4 className="font-bold">قراءات أدوات الموقع المتصلة بالعقل</h4>
      {report.tools===null?<p>قياس أدوات البحث غير متاح.</p>:!report.tools.length?
        <p>مفيش قياسات أدوات في الفترة دي.</p>:<>
        <p>الأرقام للطلبات المسجلة فقط. الوسيط ووقت إتمام ٩٠٪ من الطلبات يشملوا المحاولات الفاشلة. وقت الأداة منفصل عن توليد الرد وتشغيل الصوت.</p>
        <div className="grid min-w-0 gap-3 lg:grid-cols-2">
          {report.tools.map(t=><article key={t.source+t.tool} className="min-w-0 rounded-xl border p-3">
            <b>{toolTitles[t.tool]} · {sources[t.source]}</b>
            <p>كاملة {t.total-t.failed-t.degraded} · ناقصة {t.degraded} · فاشلة {t.failed}</p>
            <p>الوسيط {t.p50} · ٩٠٪ في حدود {t.p90} مللي ثانية</p>
            {(t.failed>0||t.degraded>0)&&<p className="text-amber-900">تعذّر قراءة المخزون {t.inventory} · السداد {t.payment} · طلب غير صالح {t.invalid} · أسباب أخرى {t.failed+t.degraded-t.inventory-t.payment-t.invalid}</p>}
          </article>)}
        </div>
        {report.toolReleases?.rows.length?<details>
          <summary className="cursor-pointer font-bold">مقارنة طلبات الأدوات حسب تفعيل القواعد</summary>
          <p>الطلبات اللي فيها رقم تفعيل فقط. كل طلب محسوب مرة واحدة. التوقف لتغيّر التفعيل ضمن الإخفاقات.</p>
          {report.toolReleases.rows.map(r=><article key={[r.web_sequence,r.web_version,r.filter_sequence,r.filter_version].join("-")}
            className="my-2 rounded-xl border p-3">
            {r.web_sequence&&<p>الموقع · إصدار {r.web_version} · تفعيل {r.web_sequence}</p>}
            {r.filter_sequence&&<p>الفلتر · إصدار {r.filter_version} · تفعيل {r.filter_sequence}</p>}
            {!r.matched&&<b className="text-amber-900">بيانات التفعيل غير مطابقة للسجل</b>}
            <p>الطلبات {r.calls} · الإخفاقات {r.failed} · توقف لتغيّر التفعيل {r.changed}</p>
            <p>توقف لتغيّر دليل الوحدة أو السداد {r.withdrawn}</p>
            <p>الوسيط {r.p50} · ٩٠٪ في حدود {r.p90} مللي ثانية</p>
          </article>)}
          {report.toolReleases.partial&&<p>معروض أول ٤٠ مجموعة.</p>}
        </details>:null}
        <p>تصنيف الطلب حسب الوسم اللي أرسلته الأداة. السجل يقبل إدخالات عامة ولا يثبت هوية القناة أو تكلفة الفاتورة.</p>
      </>}
    </section>
    <p>كل تفعيل بيتقاس لوحده، حتى لو رجعنا لإصدار سابق. زمن التوليد والفحص بالملي ثانية. القبول هنا موافقة الفحص فقط. التسليم وجودة الإجابة يحتاجوا أدلة مستقلة.</p>
    {report.groups===null?<p>سجل واتساب غير متاح.</p>:report.groups.length===0?
      <p>لسه مفيش ردود مرتبطة بإصدار في الفترة دي.</p>:<div className="grid min-w-0 gap-3 lg:grid-cols-2">
      {report.groups.map(g=><article className="min-w-0 break-words rounded-xl border p-3" key={g.mode+g.sequence+"-"+g.version}>
        <b>{g.mode==="draft"?"مسودة الموظف":"الرد التلقائي"} · إصدار {g.version} · تفعيل {g.sequence}</b>
        {!g.matched&&<p className="text-amber-800">مفيش إيصال تفعيل مطابق.</p>}
        <p>اجتاز {g.accepted} · اتوقف {g.held} · فشل {g.failed} · تحويل {g.handoff}</p>
        {g.reason&&<p>السبب الأكثر تكرارًا للتوقف أو الفشل · {reasonText(g.reason)}</p>}
        {g.issues.map(i=><div key={i.reason} className="my-2 space-y-2 rounded-xl bg-slate-50 p-3">
          <p>{reasonText(i.reason)} · اتوقف {i.held} · فشل {i.failed}</p>
          {onTrain&&i.can_train&&Object.hasOwn(labels,i.reason)&&<>
            <p>حوّل السبب لدرس بعد مراجعتك. هنطلب مثال تجريبي من غير أي محادثة أو بيانات شخصية.</p>
            <div className="flex flex-wrap gap-2">{(["whatsapp","shared"] as const).map(channel=>
              <button key={channel} type="button" className="rounded-lg border border-teal-700 px-3 py-2 font-bold text-teal-900"
                onClick={()=>onTrain({mode:g.mode,version:g.version,sequence:g.sequence,reason:i.reason},channel)}>
                {channel==="shared"?"درس مشترك من النتيجة":"درس لواتساب من النتيجة"}
              </button>)}</div>
            {onLesson&&<button type="button" className="font-bold text-teal-800"
              onClick={()=>onLesson({channel:"whatsapp",reason:i.reason,label:labels[i.reason]})}>
              جرّب السبب على درس واتساب موجود
            </button>}
          </>}
        </div>)}
        <p>الوسيط {g.p50} · ٩٠٪ في حدود {g.p90} مللي ثانية</p>
        <p>التوكنات {g.tokens??"غير مقاسة"} · التغطية {g.measured} من {g.total}</p>
      </article>)}
    </div>}
    {report.partial&&<p>المعروض أحدث ٤٠ مجموعة فقط.</p>}
    <p>تكلفة ردود واتساب بالدولار غير متاحة من سجل التوكنات. الأرقام المالية في باقي الشاشة تخص المصادر اللي سجّلت تكلفة.</p>
  </section>;
}
