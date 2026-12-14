export type Lead={
  agent_id?:string;id:string;client_name:string;phone:string;crm_phones?:string[];stage:string;
  campaign?:string;notes?:string;budget?:string;updated_at:string;next_action?:string;
  next_action_date?:string;next_action_time?:string;next_action_trigger?:string;
  meeting_date?:string;meeting_time?:string;meeting_location?:string;lost_reason?:string;
  areas?:string[];interest_types?:string[];budget_min?:number;budget_max?:number
}
export type Entry={activity_type:string;created_at:string;body?:string;to_stage?:string;metadata?:{crm_feedback_author?:string}}
export type Offer={id:string;project_name:string;project_slug?:string;unit_type:string;area_sqm?:number;starting_price?:number}
export const agents:Record<string,string>={"ahmed-sentrecy":"أحمد سنتريسي","ahmed-yehia":"أحمد يحيى","mostafa-amr":"مصطفى عمرو","nour-mohamed":"نور محمد"}
export const stages:Record<string,string>={"New Lead":"عميل جديد",Contacted:"تم التواصل",Cold:"اهتمام ضعيف",Warm:"مهتم","Hot / Very Potential":"اهتمام قوي",Hold:"مؤجّل","Meeting Scheduled":"اجتماع محدد","Meeting Held":"تم الاجتماع","Negotiation / Closing":"تفاوض",Won:"تم البيع","Lost / Dead":"مغلق"}
export const areas=["New Cairo","Mostakbal City","New Capital","Sheikh Zayed","6th of October","North Coast","Ain Sokhna","Other"]
export const types=["Apartment","Duplex","Penthouse","Studio","iVilla","Townhouse","Twin House","Villa","Chalet","Commercial"]
export const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Africa/Cairo'})
export const day=(s:string)=>new Date(s).toLocaleDateString("ar-EG-u-nu-latn",{day:"numeric",month:"short",timeZone:"Africa/Cairo"})
export const money=(v:number)=>v.toLocaleString("en-US")+" ج.م"
export const active=(x:Lead)=>!["Won","Lost / Dead"].includes(x.stage)
export const due=(x:Lead)=>active(x)&&x.next_action_date&&x.next_action_date<=today()
export const initials=(s:string)=>s.trim().split(/\s+/).slice(0,2).map(t=>t[0]).join(" ").toUpperCase()
export function demo(){
 const leads:Lead[]=["مريم عادل","يوسف حازم","ليلى محمود","مالك إبراهيم","ندى طارق","أدهم ناصر","فريدة علي","كريم عمر"].map((client_name,i)=>({
   id:String(i),client_name,phone:"",updated_at:new Date(Date.now()-i*5400000).toISOString(),
   campaign:["New Cairo","Sheikh Zayed","North Coast","Mostakbal City"][i%4],
   stage:["Warm","Meeting Scheduled","New Lead","Hot / Very Potential","Negotiation / Closing","Hold","Contacted","Won"][i],
   areas:[[areas[0]],[areas[3]],[areas[5]],[areas[1]]][i%4],interest_types:[types[i]],
   next_action:["مراجعة اختيارات التجمع","تأكيد ميعاد المعاينة","","إرسال تفاصيل السداد","متابعة الحجز","","تحديد الميزانية",""][i],
   next_action_date:[0,1,3,4].includes(i)?today():undefined,next_action_time:i?"13:00":"16:30",
   budget:"لم تتحدد بعد"
 }))
 const log:Record<string,Entry[]>={}
 for(const x of leads) log[x.id]=[{activity_type:"created",created_at:x.updated_at}]
 const msg=(activity_type:string,body:string,n:number)=>({activity_type,body,created_at:new Date(Date.now()-n*60000).toISOString()})
 log["0"]=[msg("incoming","مساء الخير، عندكم شقق في التجمع قريبة من الجامعة الأمريكية؟",50),msg("outgoing","مساء النور يا فندم، تحبي كام غرفة؟ وهل عندك ميعاد محدد للاستلام؟",45),msg("incoming","٣ غرف ويفضل استلام خلال سنتين. ممكن تبعتلي الاختيارات؟",40),msg("feedback","مهتمة بشقة للعيلة. هنتكلم بعد الساعة ٤.",35)]
 return {leads,log}
}
