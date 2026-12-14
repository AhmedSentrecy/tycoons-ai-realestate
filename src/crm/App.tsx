import {useEffect,useRef,useState,type FormEvent} from "react"
import {createRoot} from "react-dom/client"
import {MessagesSquare,Columns3,CalendarDays,ArrowUpLeft,Plus,Search,RefreshCw,LogOut,Phone,MessageCircle,ChevronRight,UserRound,CalendarClock,StickyNote,Building2,SlidersHorizontal,ArrowLeft,CheckCheck,X,NotebookPen,Clock3,ClipboardList,ExternalLink,BriefcaseBusiness,PanelLeft,Check,LockKeyhole,Send,ChevronDown} from "lucide-react"
import {salesWarRoomApi as api} from "../lib/salesWarRoomApi"
import {matchesPhone,contactPhones,dialDigits} from "../lib/warRoomPhones"
import {agents,stages,areas,types,today,day,money,active,due,initials,demo,type Entry,type Lead,type Offer} from "./model"
import {ownerDirectory,displayName,scoped,targetAgent,delegatedToken,type Directory} from "./owner"
import "./theme.css"

type Session={slug:string;token:string;sample:boolean;ownerData?:Directory}
const sessionKey=(slug:string)=>"warRoomAgentToken:"+slug
const brand=<span className="brand" dir="ltr"><span className="mark">T</span> Tycoons <em>CRM</em></span>
function App(){
 const [slug,setSlug]=useState(()=>Object.keys(agents).find(k=>localStorage.getItem(sessionKey(k)))||"ahmed-sentrecy")
 const [session,setSession]=useState<Session|null>(()=>new URLSearchParams(location.search).get("demo")==="1"?{slug,token:"",sample:true}:null)
 const [error,setError]=useState(""),[busy,setBusy]=useState(false)
 const [owner,asOwner]=useState(()=>!!localStorage.getItem("warRoomAdminToken"))
 const saved=localStorage.getItem(owner?"warRoomAdminToken":sessionKey(slug))
 async function login(e:FormEvent<HTMLFormElement>){
   e.preventDefault();const pass=String(new FormData(e.currentTarget).get("pass")||"")
   setBusy(true);setError("")
   try{
     if(owner){
       const token=pass?(await api.adminLogin(pass)).token:saved
       const ownerData=await ownerDirectory(token)
       setSession({slug:"",token,sample:false,ownerData})
     }else{
       const token=pass?(await api.agentLogin(slug,pass)).token:saved
       if(!token)throw Error()
       setSession({slug,token,sample:false})
     }
   }catch{setError("تعذر الدخول. راجع حسابك وكلمة مرور Sales War Room.")}finally{setBusy(false)}
 }
 if(session)return <Workspace {...session} exit={(expired=false)=>{
   const key=session.ownerData?"warRoomAdminToken":sessionKey(slug)
   if(!session.sample&&localStorage.getItem(key)===session.token)localStorage.removeItem(key)
   if(session.sample)history.replaceState(null,"",location.pathname);setSession(null);setError(expired?"انتهت الجلسة. سجّل دخولك من جديد.":"")
 }}/>
 return <main className="welcome">
  <section className="gate">{brand}<form onSubmit={login}>
   <small>مساحة فريق المبيعات</small><h1>أهلًا بيك في تايكونز</h1>
   <p>ادخل بحساب Sales War Room لمتابعة عملائك وتجهيز عروضهم.</p>
   <div className="roles" role="group" aria-label="نوع الحساب">
    <button type="button" aria-pressed={owner} disabled={busy} onClick={()=>{asOwner(true);setError("")}}><LockKeyhole/>Super Admin</button>
    <button type="button" aria-pressed={!owner} disabled={busy} onClick={()=>{asOwner(false);setError("")}}><UserRound/>حساب سيلز</button>
   </div>
   {!owner&&<label>حساب المبيعات<select disabled={busy} value={slug} onChange={e=>{setSlug(e.target.value);setError("")}}>{Object.entries(agents).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
   <label>{owner?"كلمة مرور الـ Owner في Sales War Room":"كلمة المرور"}<input key={owner?"owner":slug} disabled={busy} name="pass" autoComplete="current-password" type="password" required={!saved} placeholder={saved?"استخدام الجلسة الحالية":"كلمة مرور Sales War Room"}/></label>
   {error&&<p className="err" role="alert">{error}</p>}
   <button className="primary" disabled={busy}>{busy?"جاري الدخول…":"دخول إلى مساحة العمل"}<ArrowLeft/></button>
   <button type="button" disabled={busy} className="outline" onClick={()=>setSession({slug,token:"",sample:true})}>جرّب ببيانات افتراضية</button>
  </form><footer><LockKeyhole/> استخدام داخلي لفريق Tycoons Investments</footer></section>
  <aside className="cover"><div><span>TYCOONS INVESTMENTS</span><h2>من أول تواصل<br/>لحد التعاقد.</h2><p>بيانات العميل، مواعيدك، وعروض العقارات في مكان واحد.</p></div></aside>
 </main>
}

function Avatar({lead:x}:{lead:Lead}){return <span className={"avatar tone"+((x.client_name.charCodeAt(0)||0)%5)}>{initials(x.client_name)}</span>}
function Stage({value}:{value:string}){return <span className={"stage s"+Object.keys(stages).indexOf(value)}>{stages[value]||value}</span>}
function Workspace({slug,token,sample,exit,ownerData}:Session&{exit:(expired?:boolean)=>void}){
 const [seed]=useState(()=>sample?demo():{leads:[],log:{} as Record<string,Entry[]>})
 const owner=!!ownerData
 const [team,setTeam]=useState(ownerData?.team||[])
 const [scope,setScope]=useState("")
 const [allRows,setLeads]=useState<Lead[]>(ownerData?.pipeline||seed.leads)
 const leads=scoped(allRows,scope)
 const [id,select]=useState(ownerData?.pipeline[0]?.id||(sample?"0":""))
 const agentFor=(x:Lead)=>team.find(a=>a.id===x.agent_id)
 const agentLabel=(x:Lead)=>{const a=agentFor(x);return a?displayName(a):"غير محدد"}
 const badge=(x:Lead)=>owner?<small className="agentName">{agentLabel(x)}</small>:null
 const [log,setLog]=useState<Record<string,Entry[]>>(seed.log)
 const [view,setView]=useState(0),[filter,setFilter]=useState("الكل"),[q,search]=useState("")
 const [mobile,setMobile]=useState("list"),[modal,open]=useState(""),[stage,setStage]=useState("")
 const [loading,setLoading]=useState(!sample&&!owner),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,tell]=useState("")
 const [historyError,setHistoryError]=useState(""),[revision,refresh]=useState(0)
 const [drafts,setDrafts]=useState<Record<string,string>>({}),[number,setNumber]=useState("")
 const [offers,setOffers]=useState<Offer[]|null>(null)
 const [compose,setCompose]=useState("WhatsApp")
 const bottom=useRef<HTMLDivElement>(null)
 const lead=leads.find(x=>x.id===id),entries=log[id],phones=lead?contactPhones(lead):[]
 const canNote=!owner||!!lead&&agentFor(lead)?.slug==="ahmed-sentrecy"
 function switchAgent(next:string){
   const list=scoped(allRows,next)
   setScope(next);select(list[0]?.id||"");search("");setFilter("الكل")
   setMobile("list");setNumber("");setCompose("WhatsApp");setHistoryError("");setError("");open("")
 }
 const phone=phones.includes(number)?number:phones[0]||"",digits=dialDigits(phone)
 const draftKey=id+"|"+compose+"|"+(compose==="WhatsApp"?digits:"")
 const draft=drafts[draftKey]||""
 function write(s:string,key=draftKey){setDrafts(prev=>({...prev,[key]:s}))}
 function fail(e:unknown){
  const reason=e instanceof Error?e.message:""
  if(reason==="unauthorized"||reason==="owner_only"||reason.includes("401"))return exit(true)
  if(reason==="inactive_agent")return setError("اختار حساب سيلز نشط لإجراء التعديل.")
  setError(reason==="warm_requires_next_action"?"حدد موعد متابعة وخطوة قادمة للعميل المهتم.":"تعذر إتمام الطلب. راجع الاتصال والبيانات وحاول تاني.")
 }
 useEffect(()=>{
   if(sample||(owner&&revision===0))return
   let live=true
   setLoading(true);setError("")
   const request=owner?ownerDirectory(token):api.getAgent(slug,token)
   request.then(r=>{
    if(!live)return
    if(!Array.isArray(r.pipeline))throw Error("pipeline")
    if(owner)setTeam(r.team)
    const list=scoped(r.pipeline,scope)
    setLeads(r.pipeline);select(prev=>list.some(x=>x.id===prev)?prev:list[0]?.id||"")
   }).catch(e=>{if(live)fail(e)}).finally(()=>{if(live)setLoading(false)})
   return ()=>{live=false}
 },[revision])
 useEffect(()=>{
   if(sample||!id)return
   let live=true;setHistoryError("")
   const request=owner?api.getControlLeadActivity("owner",token,id):api.getLeadActivity(token,id)
   request.then(r=>{
    if(live)setLog(prev=>({...prev,[id]:[...(r.activities||[])].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at))}))
   }).catch(e=>{if(!live)return;if(["unauthorized","owner_only"].includes(e.message))exit(true);else setHistoryError("تعذر تحميل السجل. اضغط تحديث لإعادة المحاولة.")})
   return ()=>{live=false}
 },[id,revision])
 useEffect(()=>{bottom.current?.scrollIntoView({block:"end"})},[entries,id,view,mobile])
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>tell(""),3200);return ()=>clearTimeout(t)},[notice])
 function choose(x:Lead){setHistoryError("");select(x.id);setNumber("");setView(0);setMobile("thread");setError("");setCompose("WhatsApp")}
 function show(kind:string){setStage(lead?.stage||"New Lead");open(kind);setError("")}
 async function recommend(){
   show("offers");setOffers(null)
   if(sample){setOffers([]);return}
   try{const r=await api.getRecommendations(token,id,owner);setOffers(r.recommendations||[])}catch(e){fail(e)}
 }
 const append=(at:string,item:Entry)=>setLog(prev=>({...prev,[at]:[...(prev[at]||[]),item]}))
 async function note(body:string,kind="feedback"){
   if(!body.trim()||saving||!canNote)return
   setSaving(true);setError("")
   try{
    if(owner)await api.addControlLeadFeedback("owner",token,id,body.trim())
    else if(!sample)await api.addLeadFeedback(token,id,body.trim())
    if(sample)append(id,{body:body.trim(),activity_type:kind,created_at:new Date().toISOString()})
    else refresh(n=>n+1)
    write("");tell(kind==="feedback"?"اتحفظت الملاحظة على الكارت":"رسالة تجريبية فقط")
   }catch(e){fail(e)}finally{setSaving(false)}
 }
 async function save(e:FormEvent<HTMLFormElement>){
   e.preventDefault();if(saving)return
   const f=new FormData(e.currentTarget),get=(k:string)=>String(f.get(k)||"").trim()
   const data:Partial<Lead>={}
   if(modal==="add"){
    if(!get("name")||!/^\d{9,15}$/.test(dialDigits(get("phone")))){setError("اكتب اسم ورقم صحيح بكود الدولة.");return}
    const existing=scoped(allRows,owner?get("agent"):"").find(x=>contactPhones(x).some(p=>dialDigits(p)===dialDigits(get("phone"))))
    if(existing){open("");setFilter("الكل");search("");choose(existing);tell("الرقم مسجل بالفعل. فتحنا الكارت الموجود.");return}
    Object.assign(data,{client_name:get("name"),phone:get("phone"),stage:"New Lead"})
   }
   if(modal==="stage"){
    data.stage=stage
    if(stage==="Lost / Dead")data.lost_reason=get("lost")
    if(stage==="Meeting Scheduled")Object.assign(data,{meeting_date:get("date"),meeting_time:get("time"),meeting_location:get("place")})
   }
   if(modal==="follow"||modal==="stage"&&stage==="Warm"){
    if(!get("next")){setError("اكتب الخطوة القادمة");return}
    Object.assign(data,{next_action:get("next"),next_action_date:get("date"),next_action_time:get("time"),next_action_trigger:""})
   }
   if(modal==="needs"){
    const low=get("low")?Number(get("low")):null,high=get("high")?Number(get("high")):null
    if(low!=null&&high!=null&&low>high){setError("الحد الأدنى أكبر من الحد الأقصى.");return}
    Object.assign(data,{areas:f.getAll("area"),interest_types:f.getAll("type"),budget_min:low,budget_max:high})
   }
   setSaving(true);setError("")
   try{
    const now=new Date().toISOString()
    if(modal==="add"){
      const target=owner?targetAgent(team,get("agent")):null
      const access=target?await delegatedToken(token,target):token
      const x=sample?{...data,id:crypto.randomUUID(),updated_at:now} as Lead:(await api.addLead(access,{...data,slug:target?.slug||slug,rules:"v3"})).lead
      setLeads(prev=>[x,...prev.filter(y=>y.id!==x.id)]);choose(x);search("");setFilter("الكل")
      if(sample)append(x.id,{activity_type:"created",created_at:now})
    }else{
      if(!sample){
        const access=owner?await delegatedToken(token,targetAgent(team,lead?.agent_id)):token
        await api.updateLead(access,{id,...data,rules:"v3"})
      }
      setLeads(prev=>prev.map(x=>x.id===id?{...x,...data,updated_at:now}:x))
      if(sample)append(id,{activity_type:modal==="stage"?"stage_change":modal==="follow"?"followup_change":"edit",to_stage:data.stage,body:data.next_action,created_at:now})
    }
    if(!sample)refresh(n=>n+1)
    open("");tell(sample?"تم التعديل في التجربة فقط":"اتحفظ في Sales War Room")
   }catch(e){fail(e)}finally{setSaving(false)}
 }
 const matches=leads.filter(x=>!q.trim()||matchesPhone(x,q)||[x.client_name,x.campaign,...x.areas||[]].join(" ").toLowerCase().includes(q.toLowerCase().trim()))
 const visible=matches.filter(x=>filter==="الكل"||(filter==="متابعة"?due(x):filter==="نشط"?active(x):x.stage==="Hot / Very Potential"))
 const scheduled=matches.filter(x=>active(x)&&(x.next_action_date||x.meeting_date&&x.stage==="Meeting Scheduled")).flatMap(x=>[
   ...(x.next_action_date?[{x,when:x.next_action_date+" "+(x.next_action_time||"").slice(0,5),text:x.next_action}]:[]),
   ...(x.meeting_date&&x.stage==="Meeting Scheduled"?[{x,when:x.meeting_date+" "+(x.meeting_time||"").slice(0,5),text:"اجتماع · "+x.meeting_location}]:[])
 ]).sort((a,b)=>a.when.localeCompare(b.when))
 const labels:Record<string,string>={stage:"مرحلة البيع",needs:"طلب العميل",follow:"جدولة متابعة",add:"إضافة عميل",offers:"ترشيحات من مخزون تايكونز",templates:"ردود جاهزة"}
 const followFields=<><label>الخطوة القادمة<input required name="next" defaultValue={lead?.next_action} placeholder="مثلاً تأكيد ميعاد المعاينة"/></label><div className="split"><label>التاريخ<input type="date" required name="date" defaultValue={lead?.next_action_date||today()}/></label><label>الساعة بتوقيت القاهرة<input type="time" required name="time" defaultValue={lead?.next_action_time?.slice(0,5)||"10:00"}/></label></div></>
 function toDraft(text:string){setCompose("WhatsApp");write(text,id+"|WhatsApp|"+digits);open("");setMobile("thread")}
 const searchBox=<div className="search"><Search/><input type="search" placeholder="اسم، رقم، حملة أو منطقة" value={q} onChange={e=>{search(e.target.value);if(e.target.value.trim())setFilter("الكل")}}/></div>
 const actions=lead&&<>
   <button onClick={()=>show("stage")}><Columns3/>تغيير المرحلة<ChevronDown/></button>
   <button onClick={()=>show("follow")}><CalendarClock/>جدولة متابعة</button>
   {canNote&&<button onClick={()=>{setCompose("ملاحظة");setMobile("thread");document.getElementById("message")?.focus()}}><StickyNote/>ملاحظة سريعة</button>}
   <button onClick={()=>show("needs")}><SlidersHorizontal/>طلب العميل</button>
   <button onClick={recommend}><Building2/>ترشيح عقار</button>
 </>
 return <main className={"crm "+mobile}>
  <nav>{brand}<div className="links">{[MessagesSquare,Columns3,CalendarDays].map((Icon,i)=><button key={i} className={view===i?"on":""} onClick={()=>{setView(i);setMobile("list");setError("")}}><Icon/>{["العملاء","مراحل البيع","المواعيد"][i]}</button>)}</div>
   <div className="account">{sample?<b>تجربة افتراضية</b>:<><a href="https://tycoons.vilartech.com/dashboard/whatsapp" target="_blank" rel="noreferrer">Vilartech <ExternalLink/></a><span>{owner?"Super Admin":agents[slug]}</span></>}
   <button title="خروج" aria-label="خروج" onClick={()=>exit()}><LogOut/></button></div>
  </nav>
  {owner&&<div className="ownerBar">
    <label><UserRound/>عرض عملاء
    <select aria-label="اختيار السيلز" disabled={saving||loading} value={scope} onChange={e=>switchAgent(e.target.value)}>
     <option value="">كل السيلز ({allRows.length})</option>
     {team.filter(a=>a.active||allRows.some(x=>x.agent_id===a.id)).map(a=><option key={a.id} value={a.id}>{displayName(a)} ({scoped(allRows,a.id).length}){a.active?"":" · غير نشط"}</option>)}
    </select></label>
    <small>{leads.length} كارت</small>
  </div>}
  {notice&&<div className="toast" role="status"><Check/>{notice}</div>}
  {error&&!modal&&<div className="banner" role="alert">{error}<button onClick={()=>setError("")}><X/></button></div>}
  {view!==0?<section className="overview">
   <header><h2>{view===1?"مراحل البيع":"المتابعات والاجتماعات"}</h2>{searchBox}<button aria-label="تحديث" onClick={()=>refresh(n=>n+1)}><RefreshCw/></button></header>
   {view===1?<div className="board">{Object.entries(stages).map(([k])=>{
    const group=matches.filter(x=>x.stage===k)
    return <section key={k}><header><Stage value={k}/><b>{group.length}</b></header>{group.map(x=><button key={x.id} onClick={()=>choose(x)}><b dir="auto">{x.client_name}</b>{badge(x)}<small>{x.campaign}</small><p>{x.next_action}</p>{x.next_action_date&&<time>{day(x.next_action_date)}</time>}</button>)}</section>
   })}</div>:<div className="agenda">{!scheduled.length&&<p>مفيش مواعيد مطابقة.</p>}{scheduled.map(({x,when,text},i)=><button key={i} onClick={()=>choose(x)}><CalendarDays/><time className={when.slice(0,10)<today()?"late":""} dir="ltr">{when}</time><b dir="auto">{x.client_name}</b>{badge(x)}<span>{text}</span><Stage value={x.stage}/></button>)}</div>}
  </section>:<div className="workspace">
   <aside className="people">
    <header><h2>العملاء <small>{visible.length}</small></h2><button aria-label="تحديث" title="تحديث" disabled={loading} onClick={()=>refresh(n=>n+1)}><RefreshCw/></button><button aria-label="إضافة عميل" title="إضافة عميل" className="primary" onClick={()=>show("add")}><Plus/></button></header>
    {searchBox}
    <div className="filters">{["الكل","نشط","متابعة","ساخن"].map(f=><button key={f} className={filter===f?"on":""} onClick={()=>setFilter(f)}>{f}{f==="متابعة"?" "+leads.filter(due).length:""}</button>)}</div>
    <div className="scroll">{!visible.length&&<p className="empty">{loading?"جاري التحميل…":"مفيش عملاء مطابقين"}</p>}
    {visible.map(x=><button className={"person "+(x.id===id?"chosen":"")} key={x.id} onClick={()=>choose(x)}>
      <Avatar lead={x}/><span className="lines"><b dir="auto">{x.client_name}</b>{badge(x)}<small dir="auto">{x.next_action||x.campaign||x.phone||"عميل جديد"}</small><Stage value={x.stage}/></span>
      <time>{day(x.updated_at)}{due(x)&&<Clock3/>}</time>
    </button>)}</div>
   </aside>
   {!lead?<div className="empty">اختار عميل لعرض التفاصيل</div>:<>
   <section className="conversation" key={id}>
    <header><button className="back" aria-label="رجوع" onClick={()=>setMobile("list")}><ChevronRight/></button><Avatar lead={lead}/><span className="lines"><b dir="auto">{lead.client_name}</b>{badge(lead)}<small>{sample?"محادثة تجريبية":"سجل المتابعة · Sales War Room"}</small></span>
      {!sample&&digits&&<a aria-label="اتصال" href={"tel:+"+digits}><Phone/></a>}
      <button className="details" aria-label="ملف العميل" onClick={()=>setMobile("detailPage")}><PanelLeft/></button>
    </header>
    <div className="timeline">
     <div className="tag"><LockKeyhole/>{sample?"بيانات افتراضية · مفيش إرسال فعلي":"سجل داخلي للفريق · رسائل واتساب في Vilartech"}</div>
     {historyError?<p className="err">{historyError}</p>:!entries?<p className="empty">جاري تحميل السجل…</p>:!entries.length?<p className="empty">لسه مفيش أنشطة مسجلة</p>:entries.map((a,i)=>{
      const kind=a.activity_type
      const title=kind==="stage_change"?"تغيير المرحلة · "+(stages[a.to_stage||""]||a.to_stage||""):kind==="followup_change"?"متابعة":kind==="created"?"إضافة العميل":kind==="edit"?"تحديث بيانات العميل":kind==="legacy_note"?"ملاحظة سابقة":kind==="feedback"?a.metadata?.crm_feedback_author||"فيدباك":""
      return <div key={i} className={"event "+kind}>
       {(i===0||day(a.created_at)!==day(entries[i-1].created_at))&&<time className="date">{day(a.created_at)}</time>}
       <article>{title&&<b><NotebookPen/>{title}</b>}{a.body&&<div dir="auto">{a.body}</div>}<time>{new Date(a.created_at).toLocaleTimeString("ar-EG-u-nu-latn",{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Cairo"})}{kind==="outgoing"&&<CheckCheck/>}</time></article>
      </div>
     })}
     <div ref={bottom}/>
    </div>
    <section className="compose">
      <div className="tabs">{(canNote?["WhatsApp","ملاحظة"]:["WhatsApp"]).map((k,i)=><button key={k} className={k===compose?"on":""} onClick={()=>setCompose(k)}>{i?<StickyNote/>:<MessageCircle/>}{k}</button>)}
      {compose==="WhatsApp"&&<button onClick={()=>show("templates")}><ClipboardList/>ردود جاهزة</button>}</div>
      {compose==="WhatsApp"&&phones.length>0&&<select aria-label="رقم واتساب" dir="ltr" value={phone} onChange={e=>setNumber(e.target.value)}>{phones.map(p=><option key={p}>{p}</option>)}</select>}
      <div className="editor"><textarea id="message" dir="auto" rows={2} maxLength={compose==="WhatsApp"?1800:5000} value={draft} onChange={e=>write(e.target.value)} placeholder={compose==="WhatsApp"?"جهّز رسالة للعميل…":"اكتب ملاحظة داخلية على الكارت…"}/>
       {compose==="ملاحظة"?<button className="primary" disabled={saving||!draft.trim()} onClick={()=>note(draft)}>حفظ</button>:sample?<button className="primary" disabled={!draft.trim()} onClick={()=>note(draft,"outgoing")}><Send/>تجربة</button>:digits?<a className="primary" href={"https://wa.me/"+digits+"?text="+encodeURIComponent(draft)} target="_blank" rel="noreferrer">فتح واتساب<ArrowUpLeft/></a>:<small>لا يوجد رقم</small>}
      </div>
      {!sample&&<small>{compose==="WhatsApp"?"راجع الرقم والمسودة وأكّد الإرسال في واتساب.":"تتحفظ في Sales War Room فقط."}</small>}
    </section>
   </section>
   <aside className="profile">
    <header><button className="back" aria-label="عودة للسجل" onClick={()=>setMobile("thread")}><ChevronRight/></button><UserRound/>ملف العميل</header>
    <section><h3 dir="auto">{lead.client_name}</h3>{badge(lead)}<Stage value={lead.stage}/>
    {phones.map(p=><div className="phone" key={p}><span dir="ltr">{p}</span>{!sample&&<><a href={"tel:+"+dialDigits(p)} aria-label="اتصال بالرقم"><Phone/></a><button title="تجهيز رسالة للرقم" onClick={()=>{setNumber(p);setMobile("thread");setCompose("WhatsApp")}}><MessageCircle/></button></>}</div>)}</section>
    <section><h4>إجراءات سريعة</h4><div className="actions">{actions}</div></section>
    <section><h4><CalendarClock/>المتابعة القادمة</h4><b>{lead.next_action||"غير محددة"}</b><p>{lead.next_action_date&&day(lead.next_action_date)} <bdi>{lead.next_action_time?.slice(0,5)}</bdi> {lead.next_action_trigger}</p>
    {lead.stage==="Meeting Scheduled"&&lead.meeting_date&&<p>اجتماع · {day(lead.meeting_date)} {lead.meeting_time?.slice(0,5)} · {lead.meeting_location}</p>}</section>
    <section><h4><BriefcaseBusiness/>تفاصيل الطلب</h4>
    {Object.entries({"الحملة":lead.campaign,"المنطقة":lead.areas?.join("، "),"الوحدة":lead.interest_types?.join("، "),"الميزانية":lead.budget,"من":lead.budget_min&&money(lead.budget_min),"إلى":lead.budget_max&&money(lead.budget_max)}).map(([key,v])=>v?<p className="fact" key={key}><span>{key}</span><b dir="auto">{v}</b></p>:null)}
    {!sample&&!owner&&<a className="outline" target="_blank" rel="noreferrer" href={"/sales-war-room/a/"+slug+"/lead/"+id}>فتح الكارت الكامل <ExternalLink/></a>}</section>
   </aside></>}
  </div>}
  {modal&&<div className="veil"><form className="modal" role="dialog" aria-modal="true" aria-label={labels[modal]} onSubmit={save}>
   <header><h3>{labels[modal]}</h3><button type="button" disabled={saving} aria-label="إغلاق" onClick={()=>{open("");setError("")}}><X/></button></header>
   {modal==="add"&&<>{owner&&<label>السيلز المسؤول<select name="agent" defaultValue={scope} required><option value="">اختار السيلز</option>{team.filter(a=>a.active&&(!scope||a.id===scope)).map(a=><option value={a.id} key={a.id}>{displayName(a)}</option>)}</select></label>}<label>اسم العميل<input name="name" required maxLength={100}/></label><label>رقم الموبايل<input dir="ltr" type="tel" name="phone" required maxLength={30}/></label></>}
   {modal==="stage"&&<><label>المرحلة<select value={stage} onChange={e=>setStage(e.target.value)}>{Object.entries(stages).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    {stage==="Lost / Dead"&&<label>سبب الإغلاق<select name="lost" defaultValue={lead?.lost_reason||""} required><option value="">اختر السبب</option>{["Price","Location","Delivery date","Payment plan","Bought elsewhere","Not reachable","Not serious","Other"].map(x=><option key={x}>{x}</option>)}</select></label>}
    {stage==="Meeting Scheduled"&&<><label>تاريخ الاجتماع<input type="date" name="date" required defaultValue={lead?.meeting_date||today()}/></label><label>الساعة بتوقيت القاهرة<input type="time" name="time" defaultValue={lead?.meeting_time?.slice(0,5)} required/></label><label>المكان<select name="place" defaultValue={lead?.meeting_location||"Office"}>{["Office","Site","Online","Developer office"].map(x=><option key={x}>{x}</option>)}</select></label></>}
    {stage==="Warm"&&followFields}</>}
   {modal==="follow"&&followFields}
   {modal==="needs"&&<>
    <h4>المنطقة</h4><div className="checks">{areas.map(x=><label key={x}><input type="checkbox" name="area" value={x} defaultChecked={lead?.areas?.includes(x)}/>{x}</label>)}</div>
    <h4>نوع الوحدة</h4><div className="checks">{types.map(x=><label key={x}><input type="checkbox" name="type" value={x} defaultChecked={lead?.interest_types?.includes(x)}/>{x}</label>)}</div>
    <div className="split"><label>من (جنيه)<input type="number" min="0" name="low" defaultValue={lead?.budget_min??""}/></label><label>إلى (جنيه)<input type="number" min="0" name="high" defaultValue={lead?.budget_max??""}/></label></div></>}
   {modal==="templates"&&["أهلًا بحضرتك، معاك "+(sample?"فريق تايكونز":owner?agents["ahmed-sentrecy"]:agents[slug])+" من تايكونز. أنهي منطقة مهتم بيها؟","ممكن أعرف المساحة المطلوبة والميزانية التقريبية عشان أبعتلك أنسب الاختيارات؟","حبيت أتابع مع حضرتك بخصوص العرض، أنسب وقت نتكلم فيه إمتى؟"].map(t=><button className="option" type="button" key={t} onClick={()=>toDraft(t)}>{t}</button>)}
   {modal==="offers"&&(sample?<p>الترشيحات بتحتاج كارت عميل حقيقي. افتح حساب المبيعات لعرض الوحدات المتاحة.</p>:!offers&&!error?<p>جاري تحميل الاختيارات…</p>:offers?.length?offers.map(x=>{
     const text=[x.project_name,x.unit_type,x.area_sqm?x.area_sqm+" م²":"",x.starting_price?"السعر يبدأ من "+money(x.starting_price):"",x.project_slug?"https://tycoons-inv.com/projects/"+encodeURIComponent(x.project_slug):""].filter(Boolean).join("\n")
     return <button type="button" className="option" key={x.id} onClick={()=>toDraft(text)}>{text}<small>إضافة للمسودة</small></button>
   }):!error&&<p>مفيش ترشيحات متاحة للطلب ده.</p>)}
   {error&&<p className="err" role="alert">{error}</p>}
   {!["templates","offers"].includes(modal)&&<button type="submit" className="primary" disabled={saving}>{saving?"جاري الحفظ…":sample?"حفظ تجريبي":"حفظ في Sales War Room"}</button>}
  </form></div>}
 </main>
}
createRoot(document.getElementById("root")!).render(<App/>)
