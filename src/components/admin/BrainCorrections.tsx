import { useEffect, useState } from "react";
import { adminApi, type AdminProject, type AdminUnit } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import { inputClass } from "./ui";

const options={
  correct_price:"تصحيح سعر وحدة",approve_base:"اعتماد خطة سداد",withdraw_offer:"سحب عرض",correct_name:"تصحيح اسم أو نطق"
};
const labels:Record<string,string>={
  id:"المعرّف",project_name:"المشروع",unit_type:"النوع",price:"السعر بالجنيه",status:"الحالة",plan:"الخطة",schedule:"الدفعات",
  price_source_type:"مصدر السعر",sourceType:"المصدر",price_source_date:"تاريخ المصدر",sourceDate:"تاريخ المصدر",
  name:"الاسم",alias:"الاسم البديل",spoken:"النطق",details:"التفاصيل",position:"الترتيب",source_type:"المصدر",confirmed_at:"تاريخ التأكيد",
  owner:"المالك",developer:"المطور",confirmed:"معتمدة",expired:"مسحوبة",proposed:"مقترحة"
};
type Name={id:string;code:string;name:string;alias:string;spoken?:string};
type Plan={id:string;label:string|null;status:string};
type Action=keyof typeof options;
type Preview={fingerprint:string;before:Record<string,unknown>;after:Record<string,unknown>};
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
  const [names,setNames]=useState<Name[]>([]);
  const [fields,setFields]=useState<Record<string,string>>({});
  const [preview,setPreview]=useState<Preview|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const {project,unitId,planId,price,sourceType,sourceDate,selected,name,spoken}=fields;
  const naming=action==="correct_name",pricing=action==="correct_price";
  useEffect(()=>{
    if(!isOwner)return;
    let active=true;
    const read=async()=>{
      if(naming){
        const result=await adminApi.brainReview<{names:Name[]}>(token,"choices",{});
        if(active)setNames(result.names);
      } else if(!project) {
        const result=await adminApi.projects(token);
        if(active)setProjects(result.projects);
      } else if(!unitId) {
        const result=await adminApi.units(token,project);
        if(active)setUnits(result.units);
      } else if(!pricing) {
        const result=await adminApi.brainReview<{plans:Plan[]}>(token,"choices",{unitId});
        if(active)setPlans(result.plans);
      }
    };
    void read().catch(()=>{if(active)setError("تعذّرت قراءة المصدر. حدّث الصفحة قبل المحاولة.");});
    return ()=>{active=false;};
  },[isOwner,token,project,unitId,naming,pricing]);
  if(!isOwner)return null;
  const change=(values:Record<string,string>)=>{
    setFields(values);setPreview(null);setError("");
  };
  const item=selected?names[Number(selected)]:undefined;
  const input=naming?{action,alias:item?.alias,code:item?.code,name:name?.trim(),...(spoken?.trim()?{spoken:spoken.trim()}:{})}:
    pricing?{action,unitId,price:Number(price),sourceType,sourceDate}:{action,unitId,planId};
  const ready=naming?item&&name?.trim():unitId&&(pricing?Number(price)>0&&sourceType&&sourceDate:planId);
  const submit=async()=>{
    if(!ready||busy)return;
    setBusy(true);setError("");
    try {
      if(!preview)setPreview(await adminApi.brainReview<Preview>(token,"inspect",input));
      else {
        await adminApi.brainReview(token,"apply",input,{approved:true,fingerprint:preview.fingerprint});
        notify("اتحفظ التغيير في المصدر المحلي");reload();
      }
    } catch {setPreview(null);setError("تعذّر تأكيد التغيير. راجع المصدر والوحدة والتاريخ وحدّث البيانات.");}
    finally {setBusy(false);}
  };
  return <section className="rounded-2xl border border-slate-200 bg-white p-4">
    <h3 className="font-bold">تعديل المصدر في بيئة المراجعة</h3>
    <p className="mb-3 text-sm">التعديل يسري على القنوات المرتبطة عند القراءة التالية. سحب العرض أو اعتماد الخطة ممكن يأثر على أكتر من وحدة في نفس النطاق.</p>
    <fieldset disabled={busy} className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
      <label>نوع التغيير<select className={inputClass} value={action}
        onChange={e=>{setAction(e.target.value as Action);setPlans([]);setUnits([]);change({});}}>
        {Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </select></label>
      {naming?<><label>البند المعتمد<select className={inputClass} value={selected||""}
        onChange={e=>{const k=e.target.value,x=k?names[Number(k)]:undefined;change({selected:k,name:x?.name||"",spoken:x?.spoken||""});}}>
        <option value="">اختار الاسم الحالي</option>
        {names.map((n,i)=><option key={i} value={i}>{n.name} · {n.alias} · {n.code}</option>)}
      </select></label>
        <label>الاسم الصحيح<input className={inputClass} maxLength={160} value={name||""} onChange={e=>change({...fields,name:e.target.value})}/></label>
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
        {pricing?<><label>السعر بالجنيه<input className={inputClass} type="number" min={1} value={price||""} onChange={e=>change({...fields,price:e.target.value})}/></label>
          <label>مصدر السعر<select className={inputClass} value={sourceType||""} onChange={e=>change({...fields,sourceType:e.target.value})}>
            <option value="">حدد المصدر</option><option value="owner">المالك</option><option value="developer">المطور</option>
          </select></label>
          <label>تاريخ المصدر<input className={inputClass} type="date" value={sourceDate||""} onChange={e=>change({...fields,sourceDate:e.target.value})}/></label>
        </>:<label>خطة المشروع<select className={inputClass} value={planId||""} onChange={e=>change({...fields,planId:e.target.value})}>
          <option value="">اختار الخطة للمراجعة</option>
          {plans.map(p=><option key={p.id} value={p.id}>{p.id} · {p.label} · {labels[p.status]||p.status}</option>)}
        </select></label>}
      </>}
    </fieldset>
    {preview&&<div className="my-3 grid gap-3 sm:grid-cols-2">
      <section className="min-w-0 rounded-lg bg-slate-50 p-3"><b>قبل</b><Values rows={preview.before}/></section>
      <section className="min-w-0 rounded-lg bg-teal-50 p-3"><b>بعد</b><Values rows={preview.after}/></section>
    </div>}
    {error&&<p role="alert" className="my-2 text-red-700">{error}</p>}
    <div className="mt-4"><button type="button" className={button} disabled={!ready||busy} onClick={submit}>
      {busy?"جاري التحقق…":preview?"تأكيد التغيير محليًا":"مراجعة التغيير"}</button></div>
    <Evidence token={token}/>
  </section>;
}
type Gap={id:string;project_name:string;phase:string;delivery_text:string;unit_type:string;attachment:string|null;
  kind:string|null;has_path:boolean|null;scope_check:string};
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
      <p className="mt-2">مرفقات محتملة من نفس مجموعة المطوّر خلال ٤٥ يوم. محتاجة مراجعة الأصل والنطاق قبل استخدام أي خطة.</p>
      {!data.rows.length&&<p>مفيش طلبات تانية في القراءة الحالية.</p>}
      {data.rows.map(r=><div key={r.id+":"+r.attachment} className="my-2 rounded-lg bg-slate-50 p-3">
        <b>{r.project_name} · {r.unit_type} · وارد {r.id}</b>
        <p>{r.phase||"المرحلة غير محددة"} · {r.delivery_text||"الاستلام غير محدد"}</p>
        {r.attachment?<p>مرفق {r.attachment} · {r.kind} · {r.has_path?"راجع المستند مع المطوّر":"مسار الملف مفقود"}</p>:<p>لم نجد مرفقًا مطابقًا في المجموعة.</p>}
      </div>)}
      {data.next&&<button type="button" onClick={()=>load(data.next!)} disabled={busy} className={button}>التالي</button>}
    </>}
  </section>;
}
