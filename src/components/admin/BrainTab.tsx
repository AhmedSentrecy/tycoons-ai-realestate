import { useCallback, useEffect, useState } from "react";
import { useAdmin } from "./AdminContext";
import { Badge, Chip, inputClass, TabButton } from "./ui";

const labels: Record<string, string> = {
  shared: "مشترك", call: "مكالمات سارة", whatsapp: "WhatsApp", website: "الموقع", orb: "Orb", filter: "Filter",
};
type Rule = { code: string; alias: string; channel: string; status: string; text_ar: string; readers: string[] };
type Release = { id: number; version: number; channel: string; created_at: string; note: string; approved_by: string | null; passed: boolean | null };
type Live = { channel: string; release_id: number | null; version: number | null; last_pull_at: string | null; previous_id: number | null };
type Snapshot = { rules: Rule[]; releases: Release[]; live: Live[] };
type Draft = { proposed: string; conflicts: string[] };
const sections = ["القواعد", "درس جديد", "الإصدارات", "شغّال دلوقتي"];
const button = "rounded-xl bg-[#0b1b30] px-5 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40";
const card = "rounded-2xl border border-slate-200 bg-white p-5";
const date = (value: string) => new Date(value).toLocaleString("ar-EG");
const matches = (s: string) => s.toLowerCase().replace(/[ً-ْـ]/gu, "").replace(/[إأآ]/gu, "ا");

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
      if (action === "lesson") {
        setDraft(await request(action, payload));
        setText("");
      } else {
        if (action !== "dashboard") await request(action, payload);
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
    matches([r.alias,r.code,r.text_ar,r.status].join(" ")).includes(matches(query.trim()))) ?? [];
  return <section className="mx-auto max-w-6xl space-y-4 text-sm">
    <header className={card}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl font-black">العقل <span className="text-sm text-slate-500">· {data?.rules.length ?? "…"} قاعدة</span></h2>
        <button disabled={busy} className="font-bold underline" onClick={() => void load()}>تحديث</button>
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
              <Badge tone={r.status === "live" ? "ok" : "muted"}>{r.status}</Badge>
              <span className="text-xs text-slate-500">بتتقري في {r.readers.map(c => labels[c]).join("، ")}</span>
            </div>
            <p className="mt-2 whitespace-pre-line text-base leading-7">{r.text_ar}</p>
          </article>)}
        </div>;
      })}
    </>}
    {data && section === 1 && <div className={card+" space-y-4"}>
      <label>الدرس ده لمين؟<select className={inputClass} value={channel} onChange={e => setChannel(e.target.value)}>
        {Object.entries(labels).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <textarea className={inputClass} rows={5} maxLength={2000} placeholder="اكتب بطريقتك المفروض نعمل إيه المرة الجاية" value={text} onChange={e => setText(e.target.value)} />
      <button className={button} disabled={busy || !text.trim()} onClick={() => { setDraft(undefined); void load("lesson", { channel,text }); }}>احفظ كمسودة</button>
      {draft && <div role="status"><b>اتحفظ الدرس. القاعدة المقترحة</b><p>{draft.proposed}</p>
        {draft.conflicts.length ? <div className="mt-3 rounded-xl bg-amber-50 p-3">خد بالك، ممكن يكون فيه تعارض مع القواعد دي
          {data.rules.filter(r => draft.conflicts.includes(r.code)).map(r => <p key={r.code}>{r.alias} · {r.text_ar}</p>)}
        </div> : <p>مفيش تشابه واضح في الكلمات. راجع المعنى قبل الاعتماد.</p>}</div>}
    </div>}
    {data && section === 2 && <>
      {!data.releases.length && <p className={card}>لسه مفيش إصدارات. النشر هيتاح بعد نجاح الـ Simulator.</p>}
      {data.releases.map(r => {
        const live = data.live.find(l => l.channel === r.channel);
        return <div key={r.id} className={card+" space-y-2"}>
          <b>{labels[r.channel]} · إصدار {r.version} · {date(r.created_at)}</b>
          <p>{r.note || "مفيش ملخص للتغيير"}</p>
          <p>Simulator · {r.passed === null ? "لسه متجربش" : r.passed ? "نجح" : "مفيش نجاح مؤكّد"} · الاعتماد · {r.approved_by || "لسه"}</p>
          <button className={button} disabled={busy || !r.passed || !live || (live.version ?? 0) >= r.version}
            onClick={() => change("publish",r,live?.release_id ?? null)}>نشر</button>
        </div>;
      })}
    </>}
    {data && section === 3 && data.live.map(l => {
      const previous = data.releases.find(r => r.id === l.previous_id);
      return <div key={l.channel} className={card+" space-y-2"}>
        <b>{labels[l.channel]} · {l.version ? "إصدار "+l.version : "لسه مفيش إصدار شغّال"}</b>
        <p>آخر سحب · {l.last_pull_at ? date(l.last_pull_at) : "مفيش سحب متسجل"}</p>
        <button className={button} disabled={busy || !previous?.passed} onClick={() => previous && change("rollback",previous,l.release_id)}>رجوع للإصدار السابق {previous?.version}</button>
      </div>;
    })}
  </section>;
}
