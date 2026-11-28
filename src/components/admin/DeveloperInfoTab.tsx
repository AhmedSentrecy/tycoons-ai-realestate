import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Save } from "lucide-react";
import { adminApi, type DeveloperFigure, type DeveloperProfile, type DeveloperProfileRow, type ExpertCardStatus } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import { Badge, EmptyState, inputClass } from "./ui";

const STATUS_LABELS: Record<ExpertCardStatus, string> = {
  active: "شغال (سارة والموقع بيستخدموه)",
  draft: "مسودة (محدش بيشوفه)",
  archived: "متقفل",
};
const day = (value: string | null) => (value ? new Date(value).toLocaleDateString("ar-EG", { day: "numeric", month: "short", year: "numeric" }) : "");
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Short explanation shown at the top of the tab. */
export const DEVELOPER_INFO_HELP =
  "معلومات الشركة نفسها: سنة التأسيس، والإدارة، والمبيعات، والتسليمات. بتتكتب مرة واحدة لكل مطور، وكل «تفاصيل المشروع» بتاعته بتاخد منها.";

const FIGURES: { key: "sales_2025" | "units_sold_2025" | "deliveries_2025" | "delivered_units_total"; label: string }[] = [
  { key: "sales_2025", label: "مبيعات 2025" },
  { key: "units_sold_2025", label: "الوحدات المباعة 2025" },
  { key: "deliveries_2025", label: "الوحدات المتسلمة 2025" },
  { key: "delivered_units_total", label: "إجمالي المتسلم من البداية" },
];

/** «معلومات المطور»: one profile per developer (Supabase developer_profiles), read by every project of that developer. */
export default function DeveloperInfoTab() {
  const { token, notify, handleError } = useAdmin();
  const [rows, setRows] = useState<DeveloperProfileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [developer, setDeveloper] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [profile, setProfile] = useState<DeveloperProfile | null>(null);
  const [status, setStatus] = useState<ExpertCardStatus>("active");
  const [saving, setSaving] = useState(false);

  function pick(row: DeveloperProfileRow) {
    setDeveloper(row.developer);
    setNameAr(row.name_ar);
    setProfile(clone(row.profile ?? {}));
    setStatus(row.status);
  }

  async function load() {
    setLoading(true);
    try {
      const data = await adminApi.developerProfiles(token);
      setRows(data.developers);
    } catch (error) {
      handleError(error);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    let active = true;
    adminApi.developerProfiles(token)
      .then((data) => {
        if (!active) return;
        setRows(data.developers);
        const first = data.developers[0];
        if (first) { setDeveloper(first.developer); setNameAr(first.name_ar); setProfile(clone(first.profile ?? {})); setStatus(first.status); }
      })
      .catch((error) => { if (active) handleError(error); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, handleError]);

  const row = useMemo(() => rows.find((item) => item.developer === developer) ?? null, [rows, developer]);
  const update = (change: (draft: DeveloperProfile) => void) => setProfile((current) => {
    const next = clone(current ?? {});
    change(next);
    return next;
  });
  const setFigure = (key: (typeof FIGURES)[number]["key"], patch: Partial<DeveloperFigure>) => update((draft) => {
    const next = { value: "", ...(draft[key] ?? {}), ...patch };
    if (!next.value.trim()) delete draft[key];
    else draft[key] = { value: next.value, ...(next.basis ? { basis: next.basis } : {}) };
  });

  async function save() {
    if (!profile || !developer) return;
    if (!nameAr.trim()) { handleError(new Error("اكتب اسم المطور بالعربي")); return; }
    setSaving(true);
    try {
      const result = await adminApi.developerProfileSave(token, developer, nameAr, profile, status);
      setRows((current) => current.map((item) => (item.developer === developer ? { ...item, ...result.developer } : item)));
      notify("اتحفظ. سارة بتشوف التعديل على طول في كل مشاريع المطور، والموقع بعد ما تدوس «حدّث الموقع».");
    } catch (error) {
      handleError(error);
    } finally {
      setSaving(false);
    }
  }

  const missing = (item: DeveloperProfileRow) => FIGURES.filter((figure) => !item.profile?.[figure.key]).length;

  return (
    <section className="space-y-5" dir="rtl">
      <div className="rounded-2xl border border-[#e3e9f2] bg-white p-5">
        <h2 className="text-xl font-black text-[#0a1628]">معلومات المطور</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#556070]">{DEVELOPER_INFO_HELP}</p>
        <p className="mt-1 text-sm leading-relaxed text-[#556070]">
          أي رقم الشركة قالته اكتب جنبه «حسب الشركة». أرقام المشاريع مكانها «تفاصيل المشروع»، والعروض مكانها «Offers and news».
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {rows.map((item) => (
          <button
            key={item.developer}
            type="button"
            onClick={() => pick(item)}
            className={`rounded-full border px-4 py-2 text-sm font-bold ${item.developer === developer ? "border-[#0a1628] bg-[#0a1628] text-white" : "border-[#d8e0ea] bg-white text-[#0a1628]"}`}
          >
            {item.name_ar}
            {missing(item) > 0 && <span className="ms-1 text-xs font-normal opacity-70">(ناقص {missing(item)})</span>}
          </button>
        ))}
        <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1 rounded-full border border-[#d8e0ea] px-3 py-2 text-sm">
          <RefreshCw className="h-4 w-4" /> تحديث
        </button>
      </div>

      {!loading && !rows.length && <EmptyState title="مفيش مطورين لسه" text="معلومات المطور بتتضاف بعد مراجعة أرقام الشركة." />}

      {profile && row && (
        <div className="space-y-5 rounded-2xl border border-[#e3e9f2] bg-white p-5">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-lg font-black">{nameAr || row.developer}</h3>
            <Badge tone={row.status === "active" ? "ok" : row.status === "draft" ? "pending" : "muted"}>{STATUS_LABELS[row.status]}</Badge>
            <span className="text-xs text-[#6b7585]">
              {row.projects_with_details} مشروع ليه تفاصيل · آخر تعديل: {day(row.updated_at)}
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <label className="block text-sm font-bold">
              الاسم بالعربي
              <input className={inputClass} value={nameAr} onChange={(event) => setNameAr(event.target.value)} />
            </label>
            <label className="block text-sm font-bold">
              سنة التأسيس
              <input className={inputClass} value={profile.founded ? String(profile.founded) : ""} onChange={(event) => update((draft) => {
                const year = Number(event.target.value.replace(/[^\d]/g, ""));
                if (year) draft.founded = year; else delete draft.founded;
              })} />
            </label>
            <label className="block text-sm font-bold">
              الحالة
              <select className={inputClass} value={status} onChange={(event) => setStatus(event.target.value as ExpertCardStatus)}>
                {(Object.keys(STATUS_LABELS) as ExpertCardStatus[]).map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}
              </select>
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-bold">
              رئيس مجلس الإدارة
              <input className={inputClass} value={profile.chairman ?? ""} onChange={(event) => update((draft) => { if (event.target.value) draft.chairman = event.target.value; else delete draft.chairman; })} />
            </label>
            <label className="block text-sm font-bold">
              الرئيس التنفيذي (CEO)
              <input className={inputClass} value={profile.ceo ?? ""} onChange={(event) => update((draft) => { if (event.target.value) draft.ceo = event.target.value; else delete draft.ceo; })} />
            </label>
          </div>

          <div className="space-y-2">
            <h4 className="font-black">أرقام الشركة</h4>
            {FIGURES.map((figure) => (
              <div key={figure.key} className="grid items-center gap-2 rounded-xl border border-[#eef2f7] p-3 md:grid-cols-[1fr_2fr_auto]">
                <span className="text-sm font-bold">{figure.label}</span>
                <input className={inputClass} placeholder="مثال: 52.1 مليار جنيه" value={profile[figure.key]?.value ?? ""} onChange={(event) => setFigure(figure.key, { value: event.target.value })} />
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={profile[figure.key]?.basis === "حسب الشركة"} disabled={!profile[figure.key]?.value}
                    onChange={(event) => setFigure(figure.key, { basis: event.target.checked ? "حسب الشركة" : undefined })} /> حسب الشركة
                </label>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={saving} onClick={() => void save()} className="inline-flex items-center gap-2 rounded-full bg-[#0a1628] px-5 py-2 font-black text-white disabled:opacity-60">
              <Save className="h-4 w-4" /> {saving ? "بيتحفظ…" : "احفظ معلومات المطور"}
            </button>
            <span className="text-xs text-[#6b7585]">التعديل بيوصل لكل مشاريع المطور مرة واحدة.</span>
          </div>
        </div>
      )}
    </section>
  );
}
