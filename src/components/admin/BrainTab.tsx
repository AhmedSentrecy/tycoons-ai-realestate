import { useCallback, useEffect, useState } from "react";
import { useAdmin } from "./AdminContext";
import { Badge, Chip, inputClass, TabButton } from "./ui";

const labels: Record<string, string> = {
  shared: "مشترك", call: "مكالمات سارة", whatsapp: "WhatsApp", website: "الموقع", orb: "Orb", filter: "Filter",
};
type Rule = { code: string; alias: string; channel: string; status: string; text_ar: string; readers: string[] };
type Release = { hash: string; source: string | null; tested_at: string | null; id: number; version: number; channel: string; created_at: string; note: string; approved_by: string | null; passed: boolean | null };
type Live = { channel: string; release_id: number | null; version: number | null; last_pull_at: string | null; previous_id: number | null };
type Lesson = { id: number; said: string; channel: string; status: string; created_at: string };
type Snapshot = { lessons: Lesson[]; rules: Rule[]; releases: Release[]; live: Live[] };
type Draft = { text: string; channel: string; proposed: string; conflicts: string[] };
const sections = ["القواعد", "درس جديد", "الإصدارات", "شغّال دلوقتي"];
const button = "rounded-xl bg-[#0b1b30] px-5 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40";
const card = "rounded-2xl border border-slate-200 bg-white p-5";
const date = (value: string) => new Date(value).toLocaleString("ar-EG");
const matches = (s: string) => s.toLowerCase().replace(/[ً-ْـ]/gu, "").replace(/[إأآ]/gu, "ا");

const statuses: Record<string,string> = {
  draft: "مسودة", live: "شغالة", paused: "متوقفة", new: "جديد", proposed: "مقترح",
  testing: "تحت الاختبار", approved: "معتمد", rejected: "مرفوض",
};

function Action({ reason, label, run }: { reason: string; label: string; run: () => void }) {
  return <div>
    <button className={button} disabled={!!reason} onClick={run}>{label}</button>
    {reason && <p className="mt-1 text-xs text-slate-600">{reason}</p>}
  </div>;
}

function Simulation({ release, busy, save }: {
  release: Release; busy: boolean; save: (action: string, payload: object) => void;
}) {
  const [link,setLink] = useState("");
  const [hash,setHash] = useState("");
  const [outcome,setOutcome] = useState("");
  const [count,setCount] = useState("");
  const whatsapp = release.source === "ai-sim";
  const reason = busy ? "جاري الحفظ" : hash !== release.hash ? "بصمة التقرير لازم تطابق الإصدار" :
    whatsapp && count !== "30" ? "لازم التجربة تكون ٣٠ رسالة" :
    !/^https:\/\/[^\s]+$/.test(link) ? "حط لينك التقرير الآمن" : !outcome ? "اختار النتيجة" : "";
  return <details className="rounded-xl bg-slate-50 p-3">
    <summary className="cursor-pointer font-bold">سجل نتيجة المحاكي</summary>
    <div className="mt-3 grid max-w-xl gap-3">
      <p>راجع تقرير {release.source} بنفسك. انسخ بصمة الإصدار من التقرير عشان نتأكد إن التجربة لنفس النسخة.</p>
      <label>بصمة الإصدار في التقرير<input dir="ltr" className={inputClass} value={hash} onChange={e => setHash(e.target.value.trim().toLowerCase())} /></label>
      {whatsapp && <label>عدد رسائل التجربة<input type="number" className={inputClass} value={count} onChange={e => setCount(e.target.value)} /></label>}
      <label>لينك التقرير<input type="url" dir="ltr" className={inputClass} value={link} onChange={e => setLink(e.target.value.trim())} /></label>
      <label>نتيجة التجربة<select value={outcome} className={inputClass} onChange={e => setOutcome(e.target.value)}>
        <option value="">اختار النتيجة</option><option value="pass">نجحت</option><option value="fail">فشلت</option>
      </select></label>
      <Action label="حفظ النتيجة" reason={reason} run={() => save("simulation", {
        release: release.id, source: release.source, passed: outcome === "pass", releaseHash: hash, link,
        messages: whatsapp ? Number(count) : undefined,
      })} />
    </div>
  </details>;
}

export default function BrainTab() {
  const { token } = useAdmin();
  const [data, setData] = useState<Snapshot>();
  const [section, setSection] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [text, setText] = useState("");
  const [channel, setChannel] = useState("shared");
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useCallback(async (action: string, payload = {}) => {
    const res = await fetch("/.netlify/functions/brain-admin", {
      method: "POST", headers: { "Content-Type": "application/json", "x-admin-token": token },
      body: JSON.stringify({ action, ...payload }),
    });
    if (!res.ok) throw new Error();
    return res.json();
  }, [token]);
  const load = useCallback(async (action = "dashboard", payload = {}) => {
    setError("");
    setBusy(true);
    try {
      if (action === "preview") {
        setDraft(await request(action, payload));
      } else {
        if (action !== "dashboard") await request(action, payload);
        if (action === "lesson") { setDraft(undefined); setText(""); }
        setData(await request("dashboard"));
      }
    } catch {
      setError("مش قادرين نأكد النتيجة. حدّث البيانات وراجعها قبل ما تحاول تاني.");
    } finally { setBusy(false); }
  }, [request]);
  useEffect(() => { void load(); }, [load]);
  function change(action: "publish" | "rollback", release: Release, current: number | null) {
    const verb = action === "publish" ? "تنشر" : "ترجع لـ";
    if (window.confirm(`متأكد إنك عايز ${verb} الإصدار ${release.version} على ${labels[release.channel]}؟`))
      void load(action, { release: release.id, current, confirm: true });
  }
  const visible = data?.rules.filter(r => (!filter || filter === r.channel) &&
    matches([r.alias,r.code,r.text_ar,r.status,statuses[r.status]].join(" ")).includes(matches(query.trim()))) ?? [];
  return <section className="mx-auto max-w-6xl space-y-4 text-sm">
    <header className={card}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl font-black">العقل <span className="text-sm text-slate-500">· {data?.rules.length ?? "…"} قاعدة</span></h2>
        <button disabled={busy} className="font-bold underline" onClick={() => void load()}>{busy ? "جاري التحديث" : "تحديث"}</button>
      </div>
      <div className="flex flex-wrap border-b">{sections.map((name,i) =>
        <TabButton key={name} active={section === i} onClick={() => setSection(i)}>{name}</TabButton>)}</div>
    </header>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {busy && <p role="status">ثواني…</p>}
    {data && section === 0 && <>
      <input className={inputClass} placeholder="دوّر بالكود زي ش20 أو بكلمة من القاعدة" value={query} onChange={e => setQuery(e.target.value)} />
      <div className="flex flex-wrap gap-2">{["",...Object.keys(labels)].map(k =>
        <Chip key={k} active={filter === k} onClick={() => setFilter(k)}>{labels[k] || "الكل"} · {data.rules.filter(r => !k || k === r.channel).length}</Chip>)}</div>
      {!visible.length && <p>مفيش قواعد مطابقة.</p>}
      {Object.keys(labels).map(k => {
        const rows = visible.filter(r => r.channel === k);
        return rows.length > 0 && <div key={k} className={card}>
          <h3 className="mb-3 text-lg font-black">{labels[k]} · {rows.length}</h3>
          {rows.map(r => <article key={r.code} className="border-t py-4">
            <div className="flex flex-wrap items-center gap-3"><b>{r.alias}</b>
              <Badge tone={r.status === "live" ? "ok" : "muted"}>{statuses[r.status]}</Badge>
              <span className="text-xs text-slate-500">بتتقري في {r.readers.map(c => labels[c]).join("، ")}</span>
            </div>
            <p className="mt-2 whitespace-pre-line text-base leading-7">{r.text_ar}</p>
          </article>)}
        </div>;
      })}
    </>}
    {data && section === 1 && <div className={card+" space-y-4"}>
      <label>الدرس ده لمين؟<select className={inputClass} disabled={busy} value={channel} onChange={e => { setDraft(undefined); setChannel(e.target.value); }}>
        {Object.entries(labels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <textarea className={inputClass} rows={5} maxLength={2000} placeholder="اكتب بطريقتك المفروض نعمل إيه المرة الجاية" disabled={busy} value={text} onChange={e => { setDraft(undefined); setText(e.target.value); }} />
      {!draft && <Action label="احفظ كمسودة" reason={busy ? "جاري تجهيز المعاينة" : text.trim() ? "" : "اكتب الدرس الأول"}
        run={() => void load("preview", { channel,text })} />}
      {draft && <div role="status"><b>معاينة قبل الحفظ · {labels[draft.channel]}</b><p>{draft.proposed}</p>
        {draft.conflicts.length ? <div className="mt-3 rounded-xl bg-amber-50 p-3">خد بالك، ممكن يكون فيه تعارض مع القواعد دي
          {data.rules.filter(r => draft.conflicts.includes(r.code)).map(r => <p key={r.code}>{r.alias} · {r.text_ar}</p>)}
        </div> : <p>مفيش تشابه واضح في الكلمات. راجع المعنى قبل الاعتماد.</p>}
        <Action label="أكد حفظ المسودة" reason={busy ? "جاري الحفظ" : ""} run={() => void load("lesson", { ...draft, confirm:true })} />
      </div>}
      <h3 className="font-black">الدروس المحفوظة</h3>
      {!data.lessons.length && <p>لسه مفيش دروس.</p>}
      {data.lessons.map(l => <div key={l.id} className="border-t pt-3">
        <Badge tone="muted">{statuses[l.status] ?? "قيد المراجعة"}</Badge> {labels[l.channel] ?? "عام"} · {date(l.created_at)}
        <p className="mt-2">{l.said}</p>
      </div>)}
    </div>}
    {data && section === 2 && <>
      {!data.releases.length && <p className={card}>لسه مفيش إصدارات. النشر هيتاح بعد نجاح الـ Simulator.</p>}
      {data.releases.map(r => {
        const live = data.live.find(l => l.channel === r.channel);
        return <div key={r.id} className={card+" space-y-2"}>
          <b>{labels[r.channel]} · إصدار {r.version} · {date(r.created_at)}</b>
          <p>{r.note || "مفيش ملخص للتغيير"}</p>
          <p>Simulator · {r.passed === null ? "لسه متجربش" : r.passed ? "نجح" : "مفيش نجاح مؤكّد"} · الاعتماد · {r.approved_by || "لسه"}</p>
          {r.tested_at && <p>آخر تسجيل · {date(r.tested_at)}</p>}
          {r.source && !r.approved_by && <Simulation key={r.tested_at} release={r} busy={busy} save={load} />}
          <Action label="نشر" reason={busy ? "جاري التحديث" : !live ? "القناة مش متاحة" :
            (live.version ?? 0) >= r.version ? "الإصدار ده شغّال أو أقدم" : !r.source ? "مفيش محاكي معتمد للقناة دي" :
            !r.passed ? "سجّل نجاح المحاكي لنفس الإصدار الأول" : ""}
            run={() => change("publish",r,live?.release_id ?? null)} />
        </div>;
      })}
    </>}
    {data && section === 3 && data.live.map(l => {
      const previous = data.releases.find(r => r.id === l.previous_id);
      return <div key={l.channel} className={card+" space-y-2"}>
        <b>{labels[l.channel]} · {l.version ? "إصدار "+l.version : "لسه مفيش إصدار شغّال"}</b>
        <p>آخر سحب · {l.last_pull_at ? date(l.last_pull_at) : "مفيش سحب متسجل"}</p>
        <Action label={("رجوع للإصدار السابق " + (previous?.version ?? "")).trim()}
          reason={busy ? "جاري التحديث" : !previous ? "مفيش إصدار سابق" : !previous.passed ? "الإصدار السابق مالوش تجربة ناجحة مؤكدة" : ""}
          run={() => previous && change("rollback",previous,l.release_id)} />
      </div>;
    })}
  </section>;
}
