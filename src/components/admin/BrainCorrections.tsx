import { useEffect, useState } from "react";
import { notifyEvidenceChange } from "@/lib/evidenceRefresh";
import { adminApi, type AdminProject, type AdminUnit } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import { inputClass } from "./ui";

const options={
  correct_price:"تصحيح سعر وحدة",hold_price:"تعليق سعر للمراجعة",restore_price:"إعادة اعتماد سعر معلّق",
  approve_base:"اعتماد خطة سداد",withdraw_offer:"سحب عرض",correct_name:"تصحيح اسم أو نطق",
  add_alias:"اعتماد اسم بديل للبحث",hold_alias:"تعليق اسم بديل للبحث",
  add_fact:"إضافة معلومة من المالك",correct_fact:"تصحيح معلومة موثقة",hold_fact:"تعليق معلومة للمراجعة",resolve_fact:"حسم تعارض معلومات"
};
const aliasScopes={project_names:"مشروع",developer_names:"مطوّر",phase_names:"مرحلة",areas:"منطقة",unit_types:"نوع وحدة"};
const labels:Record<string,string>={
  code:"القائمة",...aliasScopes,
  topic:"الموضوع",phaseId:"معرّف المرحلة",decision:"القرار",retained:"يبقى معتمدًا",suspended:"يُعلّق للمراجعة",missing_proof:"يُعلّق لانقطاع الدليل",
  keeping:"عدد المصادر المؤيدة",holding:"عدد السجلات المعلّقة بالقرار",whatsapp:"رسالة مطور",
  projectId:"معرّف المشروع",held_at:"تاريخ التعليق",absent:"غير مسجّل",
  project_id:"معرّف المشروع",phase_id:"معرّف المرحلة",existing:"سجلات حالية",scope:"النطاق",company:"تايكونز",company_faq:"سؤال عام عن تايكونز على الموقع",project:"المشروع",
  coverage:"الوحدات المتأثرة",matched:"مطابقة",excluded:"مستثناة",missing:"بيانات ناقصة",unknown:"نطاق غير محدد",
  phase:"المرحلة",delivery_text:"الاستلام",source_ref:"مرجع الدليل",years:"سنوات السداد",
  valid_from:"سارية من",method:"الطريقة",down_payment_pct:"المقدم الأول ٪",installments:"أقساط",
  deposit:"مقدم",deferred:"دفعة لاحقة",pct:"النسبة ٪",due_month:"الشهر من التعاقد",
  area_sqm:"المساحة بالمتر",bedrooms_text:"الغرف",
  id:"المعرّف",project_name:"المشروع",unit_type:"النوع",price:"السعر بالجنيه",status:"الحالة",plan:"الخطة",schedule:"الدفعات",
  price_held:"السعر معلّق",hold_day:"تاريخ التعليق",price_valid_until:"السعر صالح حتى",price_source_type:"مصدر السعر",sourceType:"المصدر",price_source_date:"تاريخ المصدر",sourceDate:"تاريخ المصدر",
  name:"الاسم",alias:"الاسم البديل",spoken:"النطق",details:"التفاصيل",position:"الترتيب",source_type:"المصدر",confirmed_at:"تاريخ التأكيد",
  source_date:"تاريخ المصدر",valid_until:"صالح حتى",statement_ar:"المعلومة",reviewed_at:"آخر مراجعة",kind:"الموضوع",
  conflict:"متعارضة",visible:"صالحة للقراءة",hidden:"محجوبة",needs_confirmation:"تحتاج تأكيد",active:"نشطة",
  owner:"المالك",developer:"المطور",confirmed:"معتمدة",expired:"مسحوبة",proposed:"مقترحة"
};
type PriceRecord={decision:"hold_price"|"restore_price"|"correct_price";id:string;reviewed:string;origin:"inbox"|"owner";item:string|null;
  source:"developer"|"owner";amount:string;previous:string|null;source_date:string};
type Name={id:string;code:string;searchOnly?:boolean;name:string;alias:string;spoken?:string;project?:string};
type Plan={id:string;label:string|null;status:string};
const factStates:Record<string,string>={all:"كل الحالات",visible:"صالحة للقراءة",conflict:"متعارضة",pending:"معلّقة",expired:"منتهية",unverified:"غير موثّقة"};
type Fact={id:string;reason:string;confirmed_at:string|null;retractions:number;phase_id?:string|null;kind:string|null;project_name:string|null;developer:string|null;statement_ar:string;
  source_type:string;source_date:string|null;valid_until:string|null;status:string;visibility:string};
type Action=keyof typeof options;
type Preview={blocked?:boolean;fingerprint:string;before:Record<string,unknown>;after:Record<string,unknown>};
const button="rounded-xl bg-[#102435] px-4 py-2 text-sm font-bold text-white disabled:opacity-40";
function Values({rows}:{rows:Record<string,unknown>}) {
  return <dl className="break-words text-sm">
    {Object.entries(rows).filter(([,v])=>v!=null).map(([key,value])=>
      <div className="border-t border-slate-200 py-1.5" key={key}>
        <dt className="text-xs text-slate-600">{labels[key]||key}</dt>
        <dd>{typeof value==="object"?<Values rows={value as Record<string,unknown>}/>:
          labels[String(value)]||String(value)}</dd>
      </div>)}
  </dl>;
}

export default function BrainCorrections({reload}:{reload:()=>void}) {
  const {token,isOwner,notify}=useAdmin();
  const [action,setAction]=useState<Action>("correct_price");
  const [projects,setProjects]=useState<AdminProject[]>([]);
  const [units,setUnits]=useState<AdminUnit[]>([]);
  const [plans,setPlans]=useState<Plan[]>([]);
  const [windowState,setWindowState]=useState<{unit:string;state:string;phase:string|null;delivery:string|null;hold_day:string|null;attested:boolean;prices:PriceRecord[]}|null>(null);
  const [names,setNames]=useState<Name[]>([]);
  const [phases,setPhases]=useState<{id:string;name:string}[]>([]);
  const [facts,setFacts]=useState<Fact[]>([]);
  const [filter,setFilter]=useState("all");
  const [after,setAfter]=useState("0");
  const [next,setNext]=useState<string|null>(null);
  const [fields,setFields]=useState<Record<string,string>>({});
  const [preview,setPreview]=useState<Preview|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const {project,unitId,planId,price,sourceType,sourceDate,selected,name,spoken}=fields;
  const {factId,statement,validUntil,scope,topic,phaseId,developer}=fields;
  const adding=action==="add_fact",bound=scope==="phase"||scope==="project";
  const resolving=action==="resolve_fact";
  const factAction=resolving||action==="correct_fact"||action==="hold_fact";
  const fact=facts.find(x=>x.id===factId);
  const aliasAction=action==="add_alias"||action==="hold_alias";
  const holding=action==="hold_price",restoring=action==="restore_price";
  const naming=action==="correct_name",pricing=action==="correct_price"||restoring;
  const list=fields.list||"project_names";
  const term=aliasAction&&list!=="project_names";
  const existing=names.filter(n=>n.code===list);
  const targets=[...new Map(existing.filter(n=>!n.searchOnly).map(n=>[n.id,n])).values()];
  useEffect(()=>{
    if(!isOwner)return;
    let active=true;
    const read=async()=>{
      if(factAction){
        const page=await adminApi.brainReview<{facts:Fact[];next:string|null}>(token,"choices",{facts:true,after,filter});
        if(active){setFacts(page.facts);setNext(page.next);}
      } else if(naming||term){
        const result=await adminApi.brainReview<{names:Name[]}>(token,"choices",{});
        if(active)setNames(result.names);
      } else if(!project) {
        const result=await adminApi.projects(token);
        if(active)setProjects(result.projects);
      } else if(aliasAction) {
        if(action==="hold_alias"){
          const result=await adminApi.brainReview<{names:Name[]}>(token,"choices",{});
          if(active)setNames(result.names);
        }
      } else if(adding) {
        if(scope==="phase"){
          const data=await adminApi.brainReview<{phases:{id:string;name:string}[]}>(token,"choices",{phasesFor:project});
          if(active)setPhases(data.phases);
        }
      } else if(!unitId) {
        const result=await adminApi.units(token,project);
        if(active)setUnits(result.units);
      } else {
        const result=await adminApi.brainReview<{plans:Plan[];scope:typeof windowState}>(token,"choices",{unitId});
        if(active){setWindowState(result.scope);setPlans(result.plans);}
      }
    };
    void read().catch(()=>{if(active)setError("تعذّرت قراءة المصدر. حدّث الصفحة قبل المحاولة.");});
    return ()=>{active=false;};
  },[isOwner,token,project,unitId,naming,pricing,action,factAction,after,filter,adding,scope,aliasAction,term,list]);
  if(!isOwner)return null;
  const change=(values:Record<string,string>)=>{
    if(values.unitId!==unitId)setWindowState(null);
    setFields(values);setPreview(null);setError("");
  };
  const item=selected?names[Number(selected)]:undefined;
  const input=aliasAction?{action,...(term?{code:list,id:fields.termId}:{projectId:project}),alias:fields.alias?.trim()}:adding?{action,scope,topic:topic?.trim(),projectId:bound?project:null,phaseId:scope==="phase"?phaseId:null,
    developer:scope==="developer"?developer:null,statement:statement?.trim(),sourceDate,validUntil:validUntil||null}:(action==="hold_fact"||resolving)?{action,factId}:action==="correct_fact"?
    {action,factId,statement:statement?.trim(),sourceDate,validUntil:validUntil||null}:naming?{action,id:item?.id,alias:item?.alias,code:item?.code,name:name?.trim(),...(spoken?.trim()?{spoken:spoken.trim()}:{})}:
    holding?{action,unitId}:pricing?{action,unitId,price:Number(price),sourceType,sourceDate,validUntil:validUntil||null}:{action,unitId,planId};
  const state=unitId&&windowState?.unit===unitId?windowState:null;
  const reviewable=state&&(holding?state.attested&&!state.hold_day:
    action==="withdraw_offer"||state.state==="settled"&&(!pricing||restoring===Boolean(state.hold_day)));
  const ready=aliasAction?(term?targets.some(n=>n.id===fields.termId):project)&&fields.alias?.trim():adding?scope&&topic?.trim()&&statement?.trim()&&sourceDate&&(!bound||project)&&
    (scope!=="phase"||phaseId)&&(scope!=="developer"||developer):factAction?fact&&(resolving?fact.reason==="conflict":action==="hold_fact"?fact.status==="active":
    fact.source_type==="owner"&&statement?.trim()&&sourceDate&&(!fact.valid_until||validUntil)):naming?item&&name?.trim():unitId&&reviewable&&(holding||(pricing?Number(price)>0&&sourceType&&sourceDate:planId));
  const submit=async()=>{
    if(!ready||busy||preview?.blocked)return;
    setBusy(true);setError("");
    try {
      if(!preview)setPreview(await adminApi.brainReview<Preview>(token,"inspect",input));
      else {
        const result=await adminApi.brainReview<{run?:string;receipt?:string}>(token,"apply",input,{approved:true,fingerprint:preview.fingerprint});
        notifyEvidenceChange();
        notify("اتحفظ التغيير في المصدر المحلي"+(result.receipt?" · مراجعة السعر "+result.receipt:"")+(result.run?" · مرجع المزامنة "+result.run:""));reload();
      }
    } catch {setPreview(null);setError("تعذّر تأكيد التغيير. راجع المصدر والنطاق والتاريخ وحدّث البيانات.");}
    finally {setBusy(false);}
  };
  return <section className="rounded-2xl border border-slate-200 bg-white p-4">
    <h3 className="font-bold">تعديل المصدر في بيئة المراجعة</h3>
    <p className="mb-3 text-sm">التعديل يسري على القنوات المرتبطة عند القراءة التالية. سحب العرض أو اعتماد الخطة ممكن يأثر على أكتر من وحدة في نفس النطاق.</p>
    <fieldset disabled={busy} className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
      <label>نوع التغيير<select className={inputClass} value={action}
        onChange={e=>{setAction(e.target.value as Action);setFilter(e.target.value==="resolve_fact"?"conflict":"all");setFacts([]);setNext(null);setAfter("0");setPlans([]);setUnits([]);change({});}}>
        {Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select></label>
      {aliasAction?<div className="grid min-w-0 gap-3 sm:col-span-2 sm:grid-cols-2">
        <label>قائمة البحث<select className={inputClass} value={list}
          onChange={e=>{setNames([]);change({list:e.target.value});}}>
          {Object.entries(aliasScopes).map(([code,label])=><option key={code} value={code}>{label}</option>)}
        </select></label>
        {term?<label>السجل الأصلي<select className={inputClass} value={fields.termId||""}
          onChange={e=>change({list,termId:e.target.value})}>
          <option value="">اختار من الأسماء المعتمدة</option>
          {targets.map(n=><option key={n.id} value={n.id}>{n.name}{n.project?" · "+n.project:""} · {n.id}</option>)}
        </select></label>:<label>المشروع الأصلي<select className={inputClass} value={project||""}
          onChange={e=>{setNames([]);change({project:e.target.value});}}>
          <option value="">اختار المشروع والمطوّر</option>
          {projects.map(p=><option key={p.id} value={p.id}>{p.name} · {p.developer}</option>)}
        </select></label>}
        {action==="add_alias"?<label>طريقة الكتابة الجديدة<input className={inputClass} maxLength={80} value={fields.alias||""}
          onChange={e=>change({...fields,alias:e.target.value})}/></label>:
          <label>الاسم البديل المطلوب تعليقه<select className={inputClass} value={fields.alias||""}
            onChange={e=>change({...fields,alias:e.target.value})}>
            <option value="">اختار اسمًا معتمدًا</option>
            {existing.filter(n=>term?n.id===fields.termId&&n.searchOnly:n.id===project&&n.alias!==n.name)
              .map(n=><option key={n.alias} value={n.alias}>{n.alias}</option>)}
          </select></label>}
        <p className="sm:col-span-2 text-slate-600">{term?
          "التغيير يخص تهجئة البحث فقط. الاسم والنطق والصلاحية من السجل الأصلي. التعليق يوقف البحث بالتهجئة دي وحدها.":
          action==="add_alias"?
          "هيفضل الاسم الرسمي والمعرّف والنطق زي ما هم. تأكد من المطوّر قبل اعتماد الكتابة للبحث.":
          "التعليق يوقف البحث بالاسم البديل. باقي أسماء المشروع تفضل شغّالة. لإرجاعه، راجع إضافته من جديد."}</p>
      </div>:adding?<div className="grid min-w-0 gap-3 sm:col-span-2 sm:grid-cols-2">
        <p className="text-slate-600 sm:col-span-2">للمعلومات غير المالية اللي المالك بيؤكدها بنفسه. الأسعار والعروض والسداد ليهم إجراءات منفصلة.</p>
        <label>نطاق المعلومة<select value={scope||""} className={inputClass}
          onChange={e=>{setPhases([]);change({scope:e.target.value});}}>
          <option value="">اختار النطاق</option>
          {["company","developer","project","phase","company_faq"].map(k=><option key={k} value={k}>{labels[k]}</option>)}
        </select></label>
        {scope==="developer"&&<label>المطوّر<select className={inputClass} value={developer||""}
          onChange={e=>change({...fields,developer:e.target.value})}>
          <option value="">اختار المطوّر</option>
          {[...new Set(projects.map(p=>p.developer).filter((v):v is string=>!!v))].sort()
            .map(v=><option key={v} value={v}>{v}</option>)}
        </select></label>}
        {bound&&<label>المشروع<select className={inputClass} value={project||""}
          onChange={e=>{setPhases([]);change({scope,project:e.target.value});}}>
          <option value="">اختار المشروع</option>
          {projects.map(p=><option key={p.id} value={p.id}>{p.name} · {p.developer}</option>)}
        </select></label>}
        {scope==="phase"&&project&&<label>المرحلة<select className={inputClass} value={phaseId||""}
          onChange={e=>change({...fields,phaseId:e.target.value})}>
          <option value="">اختار المرحلة المعتمدة</option>
          {phases.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>}
        {scope==="company_faq"&&<p className="sm:col-span-2 text-amber-900">بعد الاعتماد هيظهر السؤال والإجابة على الموقع وفي معلومات القنوات. اكتب سؤال بالعربي من غير علامة استفهام. ما تكتبش بيانات شخصية أو شروط بيع هنا.</p>}
        <label>{scope==="company_faq"?"السؤال العام":"موضوع المعلومة"}<input maxLength={48} className={inputClass} value={topic||""}
          placeholder={scope==="company_faq"?"مثال · فين مكتب الاستقبال":"مثال · بوابة الدخول"} onChange={e=>change({...fields,topic:e.target.value})}/></label>
        <label className="sm:col-span-2">النص المعتمد<textarea className={inputClass} maxLength={160}
          value={statement||""} onChange={e=>change({...fields,statement:e.target.value})}/></label>
        <label>تاريخ المصدر<input type="date" className={inputClass} value={sourceDate||""}
          onChange={e=>change({...fields,sourceDate:e.target.value})}/></label>
        <label>صالح حتى<input type="date" className={inputClass} value={validUntil||""}
          onChange={e=>change({...fields,validUntil:e.target.value})}/></label>
      </div>:factAction?<div className="min-w-0 space-y-2 sm:col-span-2">
        <label className="block">حالة المعلومة<select disabled={resolving} className={inputClass} value={filter}
          onChange={e=>{setFilter(e.target.value);setAfter("0");setNext(null);setFacts([]);change({});}}>
          {Object.entries(factStates).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="block">معلومة البيع<select className={inputClass+" min-w-0 max-w-full"} value={factId||""}
          onChange={e=>{const f=facts.find(x=>x.id===e.target.value);change({factId:e.target.value,
            statement:f?.statement_ar||"",sourceDate:f?.source_date||"",validUntil:f?.valid_until||""});}}>
          <option value="">اختار سجل المعلومة</option>
          {facts.map(f=><option key={f.id} value={f.id}>
            {factStates[f.reason]||labels[f.visibility]} · {f.project_name||f.developer||f.kind}{f.phase_id?" · مرحلة "+f.phase_id:""} · {f.statement_ar.slice(0,55)} · {f.id}
          </option>)}
        </select></label>
        <div className="flex gap-3 text-teal-800">
          {after!=="0"&&<button type="button" onClick={()=>{setAfter("0");setFacts([]);change({});}}>أول صفحة</button>}
          {next&&<button type="button" onClick={()=>{setAfter(next);setFacts([]);change({});}}>الصفحة التالية</button>}
        </div>
        {fact&&<>
          <p className="break-words">{fact.statement_ar}</p>
          <p>{factStates[fact.reason]||labels[fact.visibility]} · {labels[fact.source_type]||fact.source_type} · {fact.source_date||"تاريخ غير مسجل"}</p>
          <p>آخر مراجعة {fact.confirmed_at||"غير مسجلة"} · نهاية الصلاحية {fact.valid_until||"غير محددة"}</p>
          {fact.retractions>0&&<p>مرات سحب الصياغة السابقة {fact.retractions}</p>}
          {resolving?<p>اختار الإجابة اللي دليلها سليم. راجع كل السجلات المتعارضة في نفس الموضوع حتى لو كانت على صفحات مختلفة. التأكيد هيعلّق الإجابات المختلفة من غير حذف، ومش هيجدّد تاريخ التأكيد.</p>:action==="hold_fact"?<p>التعليق يحجب المعلومة لحد المراجعة ويحافظ على أصلها. راجع باقي المعلومات المتعارضة لنفس الموضوع.</p>:
            fact.source_type!=="owner"?<p>المعلومة من مصدر خارجي. علّقها وراجع الدليل في معلومات البيع.</p>:<>
              <label className="block">النص المصحح<textarea className={inputClass} maxLength={160} value={statement||""}
                onChange={e=>change({...fields,statement:e.target.value})}/></label>
              <label className="block">تاريخ المصدر<input className={inputClass} type="date" value={sourceDate||""}
                onChange={e=>change({...fields,sourceDate:e.target.value})}/></label>
              <label className="block">صالح حتى<input className={inputClass} type="date" value={validUntil||""}
                onChange={e=>change({...fields,validUntil:e.target.value})}/></label>
              <p>استخدم تصحيح المالك للمعلومات غير المالية فقط. ارجع لسجل المصدر للمرفقات أو البيانات التفصيلية.</p>
            </>}
        </>}
      </div>:naming?<><label>البند المعتمد<select className={inputClass} value={selected||""}
        onChange={e=>{const k=e.target.value,x=k?names[Number(k)]:undefined;change({selected:k,name:x?.name||"",spoken:x?.spoken||""});}}>
        <option value="">اختار الاسم الحالي</option>
        {names.map((n,i)=><option key={i} value={i}>{n.name} · {n.alias} · {n.project||n.code}</option>)}
      </select></label>
        <label>الاسم الصحيح<input readOnly={["project_names","phase_names","developer_names"].includes(item?.code||"")} className={inputClass} maxLength={160} value={name||""} onChange={e=>change({...fields,name:e.target.value})}/></label>
        {["project_names","phase_names","developer_names"].includes(item?.code||"")&&<p className="text-slate-600 sm:col-span-2">الاسم من سجله الأصلي. تصحيح النطق يشمل كل الأسماء المعتمدة لنفس السجل.</p>}
        <label>النطق في الصوت<input className={inputClass} maxLength={160} value={spoken||""} placeholder="فاضي للاحتفاظ بالنطق الحالي" onChange={e=>change({...fields,spoken:e.target.value})}/></label>
      </>:<>
        <label>المشروع<select className={inputClass} value={project||""} onChange={e=>{setUnits([]);setPlans([]);change({project:e.target.value});}}>
          <option value="">اختار المشروع</option>
          {projects.map(p=><option key={p.id} value={p.id}>{p.name} · {p.developer}</option>)}
        </select></label>
        <label>الوحدة<select className={inputClass} value={unitId||""} onChange={e=>{setPlans([]);change({project,unitId:e.target.value});}}>
          <option value="">اختار الوحدة الحالية</option>
          {units.map(u=><option key={u.id} value={u.id}>{u.unit_type} · {u.area_sqm} م² · {u.starting_price} · {u.id.slice(0,8)}</option>)}
        </select></label>
        {unitId&&<div role="status" className="break-words rounded-xl bg-slate-50 p-3 sm:col-span-2">
          {!state?"جاري التحقق من حالة الوحدة…":<>
            <p>المرحلة · {state.phase||"غير محددة"} · الاستلام · {state.delivery||"غير محدد"}</p>
            {state.hold_day&&<p className="font-bold text-amber-900">السعر معلّق من {state.hold_day}. اختار إعادة اعتماد سعر معلّق مع دليل جديد.</p>}
            {holding&&!state.attested&&<p>مفيش سعر موثّق للتعليق.</p>}
            {restoring&&!state.hold_day&&<p>السعر غير معلّق. اختار تصحيح سعر وحدة لو فيه تحديث.</p>}
            {state.prices?.length>0&&<details className="mt-2 rounded-lg bg-white p-2">
              <summary className="cursor-pointer font-bold">آخر مراجعات السعر · {state.prices.length}</summary>
              <p>آخر ١٠ تصحيحات موثقة هنا بتوقيت القاهرة. الأرقام السابقة للمراجعة فقط. السعر الحالي يخضع للتحقق عند كل قراءة.</p>
              {state.prices.map(row=><article key={row.id} className="mt-2 border-t py-2">
                <b>مراجعة {row.id} · {row.reviewed}</b>
                {row.decision==="hold_price"?<p>تعليق السعر · المبلغ السابق {row.previous} جنيه</p>:<>
                  {row.decision==="restore_price"&&<p>إعادة اعتماد بعد التعليق</p>}
                  <p>قبل {row.previous||"غير مسجّل"} · بعد {row.amount} جنيه</p>
                </>}
                <p>المصدر {labels[row.source]} · {row.source_date}</p>
                <p>{row.origin==="inbox"?"قراءة مطوّر معتمدة · السجل "+row.item:row.decision==="hold_price"?"تعليق بقرار المالك":"اعتماد مباشر من المالك"}</p>
              </article>)}
            </details>}
            {state.state==="settled"?<p>نطاق السعر نهائي. اعتماد البيانات له مراجعة مستقلة.</p>:
              <p className="text-amber-900">{state.state==="unsettled_price"?
              "طرح قائم أو سعر غير نهائي. مبلغ حجز الطرح منفصل عن المقدم. السعر والقسط وتأكيد الخطة متوقفين.":
              state.state==="unknown_phase"?"المرحلة غير مؤكدة. راجع نطاق الوحدة قبل اعتماد السداد.":"تعذّر تأكيد بيانات الطرح والسداد."}
              {action==="withdraw_offer"?" سحب عرض مرتبط بالوحدة ما زال خاضعًا للتحقق.":""}</p>}
          </>}
        </div>}
        {holding?<p className="text-amber-900 sm:col-span-2">بعد التأكيد هيتوقف عرض السعر والقسط في المسارات المرتبطة بالعقل. المبلغ والمصدر هيفضلوا في سجل المراجعة.</p>:
          pricing?<><label>السعر بالجنيه<input className={inputClass} type="number" min={1} value={price||""} onChange={e=>change({...fields,price:e.target.value})}/></label>
          <label>مصدر السعر<select className={inputClass} value={sourceType||""} onChange={e=>change({...fields,sourceType:e.target.value})}>
            <option value="">حدد المصدر</option><option value="owner">المالك</option><option value="developer">المطور</option>
          </select></label>
          <label>تاريخ المصدر<input className={inputClass} type="date" min={restoring&&state?.hold_day||undefined} value={sourceDate||""} onChange={e=>change({...fields,sourceDate:e.target.value})}/></label>
          <label>السعر صالح حتى · لو فيه تاريخ انتهاء<input className={inputClass} type="date" value={validUntil||""} onChange={e=>change({...fields,validUntil:e.target.value})}/></label>
        </>:<label>خطة المشروع<select className={inputClass} value={planId||""} onChange={e=>change({...fields,planId:e.target.value})}>
          <option value="">اختار الخطة للمراجعة</option>
          {plans.map(p=><option key={p.id} value={p.id}>{p.id} · {p.label} · {labels[p.status]||p.status}</option>)}
        </select></label>}
      </>}
    </fieldset>
    {preview&&resolving&&<p role="status">هيراجع العقل صلاحية المصادر قبل الحفظ. لو فيه سؤال عام لتايكونز، إجابته بتظهر على الموقع بس لو ليها سجل واحد معتمد من مالك نشط.</p>}
    {preview&&!resolving&&!preview.blocked&&String(preview.before.kind||preview.after.kind||"").startsWith("company.faq.")&&
      <p className="rounded bg-amber-50 p-2 text-amber-950">{action==="hold_fact"?
        "التعليق هيشيل الإجابة من الموقع ومن قراءات القنوات.":"التأكيد هيعرض الإجابة في أسئلة الموقع العامة وفي معلومات القنوات."}</p>}
    {preview&&<div className="my-3 grid gap-3 sm:grid-cols-2">
      <section className="min-w-0 rounded-lg bg-slate-50 p-3"><b>قبل</b><Values rows={preview.before}/></section>
      <section className="min-w-0 rounded-lg bg-teal-50 p-3"><b>بعد</b><Values rows={preview.after}/></section>
    </div>}
    {preview?.blocked&&<p role="alert" className="my-2 text-amber-900">{adding?"الموضوع مسجّل بالفعل. راجع السجل الأصلي قبل إضافة معلومة تانية.":"التأكيد متوقف. راجع نطاق الخطة والوحدات الناقصة أو المتعارضة قبل المزامنة."}</p>}
    {error&&<p role="alert" className="my-2 text-red-700">{error}</p>}
    <div className="mt-4"><button type="button" className={button} disabled={!ready||busy||preview?.blocked} onClick={submit}>
      {busy?"جاري التحقق…":preview?"تأكيد التغيير محليًا":"مراجعة التغيير"}</button></div>
    <Evidence token={token}/>
  </section>;
}
type Gap={id:string;project_name:string;phase:string;delivery_text:string;unit_type:string;attachment:string|null;
  kind:string|null;has_path:boolean|null;scope_check:string;source_checked:boolean;source_day:string|null;
  attachment_day:string|null;cue:boolean|null;named:boolean|null;phase_hint:boolean|null};
function Evidence({token}:{token:string}) {
  const [data,setData]=useState<{rows:Gap[];next:string|null}|null>(null);
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const load=async(after="0")=>{
    if(busy)return;
    setBusy(true);setFailed(false);setData(null);
    try{setData(await adminApi.brainReview<{rows:Gap[];next:string|null}>(token,"gaps",{after}));}
    catch{setFailed(true);}
    finally{setBusy(false);}
  };
  return <section className="mt-5 border-t pt-4 text-sm">
    <button className="font-bold text-teal-800" type="button" disabled={busy} onClick={()=>load()}>
      مراجعة خطط السداد الناقصة في الوارد</button>
    {busy&&<p role="status">جاري فحص الرسائل…</p>}
    {failed&&<p role="alert">تعذّرت قراءة مصدر المرفقات.</p>}
    {data&&<>
      <p className="mt-2">مرفقات محتملة من نفس مجموعة المطوّر خلال ٤٥ يوم بتوقيت القاهرة. راجع أصل الملف والمرحلة والنوع والاستلام قبل اعتماد أي خطة.</p>
      {!data.rows.length&&<p>مفيش طلبات تانية في القراءة الحالية.</p>}
      {data.rows.map(r=><div key={r.id+":"+r.attachment} className="my-2 rounded-lg bg-slate-50 p-3">
        <b>{r.project_name} · {r.unit_type} · وارد {r.id}</b>
        <p>{r.phase||"المرحلة غير محددة"} · {r.delivery_text||"الاستلام غير محدد"}</p>
        {r.scope_check==="missing_scope"&&<p>بيانات النطاق ناقصة.</p>}
        {r.scope_check==="date_as_phase"&&<p>راجع اسم المرحلة. الموجود أقرب لتاريخ استلام.</p>}
        {r.scope_check==="verify_code"&&<p>اتأكد إن الكود يخص المرحلة.</p>}
        {!r.source_checked?<p className="text-amber-900">تعذّر تأكيد مصدر الوارد أو توقيته. تم حجب الترشيحات.</p>:<>
          <p>إرسال الوارد <bdi>{r.source_day}</bdi></p>
          {r.attachment?<div className="mt-2 border-t pt-2">
            <p>مرفق {r.attachment} · {r.kind} · أُرسل <bdi>{r.attachment_day}</bdi></p>
            <p>{r.has_path?"محتوى الملف محتاج مراجعة":"مسار الملف مفقود"}</p>
            <p>{r.named||r.phase_hint||r.cue
              ?"المذكور في العنوان أو التعليق يشمل "+[r.named&&"المشروع",r.phase_hint&&"المرحلة",r.cue&&"السداد"].filter(Boolean).join("، ")
              :"مفيش إشارة واضحة في العنوان أو التعليق."}</p>
          </div>:<p>مفيش مرفق قابل للترشيح في الفترة دي.</p>}
        </>}
      </div>)}
      {data.next&&<button type="button" onClick={()=>load(data.next!)} disabled={busy} className={button}>التالي</button>}
    </>}
  </section>;
}

