import {contactPhones, dialDigits, type Contact} from "../lib/warRoomPhones"

export default function ContactNumbers({lead,extra=false,ar=false}:{lead:Contact,extra?:boolean,ar?:boolean}) {
  const list=contactPhones(lead).slice(extra && dialDigits(lead.phone) ? 1 : 0)
  if(!list.length)return null
  return <div className="my-1 space-y-1" onClick={e=>e.stopPropagation()}>
    {list.map(p=>{
      const d=dialDigits(p)
      const call=(d.startsWith("0") || d.length<10 ? "" : "+")+d
      return <div key={d} dir="ltr" className="flex flex-wrap items-center gap-1 text-xs">
        <bdi className="break-all font-mono text-slate-700">{p}</bdi>
        <a href={"tel:"+call} aria-label={(ar?"اتصال ":"Call ")+p} className="rounded-md border bg-white px-2 py-1.5 font-bold text-slate-800">{ar?"اتصال":"Call"}</a>
        <a href={"https://wa.me/"+d} target="_blank" rel="noreferrer" aria-label={"WhatsApp "+p} className="rounded-md bg-emerald-50 px-2 py-1.5 font-bold text-emerald-800">{ar?"واتساب":"WhatsApp"}</a>
      </div>
    })}
  </div>
}
