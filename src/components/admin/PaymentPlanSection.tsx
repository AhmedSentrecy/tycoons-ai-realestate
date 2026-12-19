import { useEffect, useMemo, useState } from "react";
import { FileUp, Save } from "lucide-react";
import { adminApi, type PaymentPlanFile, type PaymentPlanValues, type PaymentScheduleRow, type PaymentScheduleStatus } from "../../lib/adminApi";
import { checkPlan, PlanError } from "../../../server/expert-cards/plan";
import { useAdmin } from "./AdminContext";
import { Badge, inputClass } from "./ui";

/** «خطة السداد» per phase inside «تفاصيل المشروع»: is the plan ready, upload a file to read it, review and save.
 *  It never blocks units from publishing; it only feeds the payment numbers Sara says. */
const STATUS_LABEL: Record<PaymentScheduleStatus, string> = { ready: "جاهزة", needs_review: "محتاجة مراجعة", not_ready: "مش متاحة" };
const STATUS_TONE: Record<PaymentScheduleStatus, "ok" | "pending" | "muted"> = { ready: "ok", needs_review: "pending", not_ready: "muted" };
const ALL_PHASES = "كل المراحل";
const ACCEPT = "image/png,image/jpeg,image/webp,application/pdf,.xlsx,.csv";
type NumberField = "down_payment_pct" | "handover_after_years" | "handover_payment_pct" | "cash_discount_pct";
type PlanDraft = Partial<Omit<PaymentPlanValues, NumberField | "yearly_pct"> &
  Record<NumberField, number | string | null> & { yearly_pct: (number | string)[] }>;
const PLAN_HINT: Record<string, string> = {
  plan_down_payment: "اكتب نسبة المقدم من 0 لـ 100.",
  plan_handover: "اكتب مدة الاستلام من 0 لـ 15 سنة.",
  plan_handover_payment: "دفعة الاستلام لازم تكون من 0 لـ 100%.",
  plan_cash_discount: "خصم الكاش لازم يكون من 0 لأقل من 100%.",
  plan_yearly: "اكتب نسبة لكل سنة، حتى لو صفر، وافصل بينهم بفاصلة.",
  plan_total_not_100: "مجموع المقدم ونسب السنين ودفعة الاستلام لازم يكون 100%.",
};

const readBase64 = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});
const pct = (value: number | undefined) => value === undefined ? "—" : `${Number(value.toFixed(10))}%`;

/** Validate the unmodified draft, including blank fields. A failed check never yields a savable plan. */
function summarize(draft: PlanDraft) {
  if (!draft.frequency || !["monthly", "quarterly", "semiannual", "annual"].includes(draft.frequency)) {
    return { plan: null, total: undefined, problem: "اختار تكرار القسط من جدول المطور قبل الحفظ." };
  }
  let checked;
  try {
    checked = checkPlan(draft);
  } catch (error) {
    if (!(error instanceof PlanError)) throw error;
    const total = error.code === "plan_total_not_100" ? Number(error.detail) : undefined;
    return { plan: null, total, problem: PLAN_HINT[error.code] ?? "راجع بيانات الخطة." };
  }
  // checkPlan restricts frequency to the four values in PaymentPlanValues.
  const plan = checked.plan as PaymentPlanValues;
  // Keep the original precision for review, before the server rounds the summary to tenths.
  const full = Math.floor(plan.handover_after_years);
  const part = plan.handover_after_years - full;
  const before = plan.yearly_pct.slice(0, full).reduce((sum, value) => sum + value, 0) + (plan.yearly_pct[full] ?? 0) * part;
  const paid = plan.down_payment_pct + before + plan.handover_payment_pct;
  const next = part ? (plan.yearly_pct[full] ?? 0) * (1 - part) + (plan.yearly_pct[full + 1] ?? 0) * part : plan.yearly_pct[full] ?? 0;
  return { plan, total: checked.summary.total_pct, paid, next };
}

export function PaymentPlanSection({ slug, phases }: { slug: string; phases: string[] }) {
  const { token, handleError } = useAdmin();
  const [rows, setRows] = useState<PaymentScheduleRow[]>([]);
  const [phase, setPhase] = useState(ALL_PHASES);
  const options = useMemo(() => [...new Set([ALL_PHASES, ...phases.filter(Boolean)])], [phases]);

  useEffect(() => {
    let active = true;
    adminApi.paymentSchedules(token, slug).then((data) => { if (active) setRows(data.schedules); }).catch((error) => { if (active) handleError(error); });
    return () => { active = false; };
  }, [token, slug, handleError]);

  const current = rows.find((item) => item.phase === phase) ?? null;
  const saved = (row: PaymentScheduleRow) => setRows((value) => [...value.filter((item) => item.phase !== row.phase), row]);

  return (
    <div className="space-y-3 rounded-2xl border border-[#d8e0ea] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-black">خطة السداد لكل مرحلة</h4>
        <span className="text-xs text-[#6b7585]">مش شرط علشان الوحدات تنزل. بتتحسب بالسنة.</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {options.map((name) => {
          const row = rows.find((item) => item.phase === name);
          return (
            <button key={name} type="button" onClick={() => setPhase(name)}
              className={`rounded-full border px-3 py-1 text-sm ${name === phase ? "border-[#0a1628] bg-[#0a1628] text-white" : "border-[#d8e0ea]"}`}>
              {name} · {row ? STATUS_LABEL[row.status] : "مش متضافة"}
            </button>
          );
        })}
      </div>
      {current && <Badge tone={STATUS_TONE[current.status]}>{STATUS_LABEL[current.status]}{current.extracted_by ? ` · اتضافت ${current.extracted_by === "api" ? "من ملف" : current.extracted_by === "mcp" ? "من الشات" : "يدوي"}` : ""}</Badge>}
      <PlanForm key={`${phase}|${current?.updated_at ?? ""}`} slug={slug} phase={phase} current={current} onSaved={saved} />
    </div>
  );
}

/** The form of one phase; it starts from the saved schedule (re-mounted when the phase or the saved row changes). */
function PlanForm({ slug, phase, current, onSaved }: { slug: string; phase: string; current: PaymentScheduleRow | null; onSaved: (row: PaymentScheduleRow) => void }) {
  const { token, notify, handleError } = useAdmin();
  const [plan, setPlan] = useState<PlanDraft>(current?.plan ?? {});
  const [files, setFiles] = useState<PaymentPlanFile[]>(() => current?.source_files ?? []);
  const [note, setNote] = useState(() => current?.note ?? "");
  const [busy, setBusy] = useState<"" | "read" | "save">("");
  const [readNote, setReadNote] = useState("");

  const sum = summarize(plan);
  const set = (change: PlanDraft) => setPlan((value) => ({ ...value, ...change }));

  async function readFile(file: File) {
    if (file.size > 4 * 1024 * 1024) { handleError(new Error("file_too_large")); return; }
    setBusy("read");
    try {
      const result = await adminApi.paymentPlanExtract(token, { slug, phase, file_name: file.name, content_type: file.type || "", file_base64: await readBase64(file) });
      if (result.file) setFiles((value) => [...value, result.file as PaymentPlanFile]);
      if (!result.ok || !result.plan) { setReadNote(result.notes || "الملف ده مفيهوش خطة سداد"); return; }
      setPlan(result.plan);
      setReadNote(`اتقرت. راجع الأرقام قبل الحفظ. ${result.plan.notes || ""}`);
    } catch (error) {
      handleError(error);
    } finally {
      setBusy("");
    }
  }

  async function save(status: PaymentScheduleStatus) {
    const validPlan = status === "not_ready" ? null : sum.plan;
    if (status !== "not_ready" && !validPlan) return;
    setBusy("save");
    try {
      const result = await adminApi.paymentScheduleSave(token, {
        slug, phase, status, ...(validPlan ? { plan: validPlan } : {}), source_files: files, extracted_by: files.length ? "api" : "manual", note,
      });
      onSaved(result.schedule);
      notify(status === "ready" ? "خطة السداد اتحفظت." : "اتحفظت.");
    } catch (error) {
      handleError(error);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-3">
      <label className={`inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#0a1628] px-4 py-2 text-sm font-bold ${busy ? "opacity-60" : ""}`}>
        <FileUp className="h-4 w-4" /> {busy === "read" ? "بيقرا الملف…" : "ارفع صورة أو PDF أو Excel"}
        <input type="file" accept={ACCEPT} className="hidden" disabled={Boolean(busy)} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void readFile(file); }} />
      </label>
      {readNote && <p className="text-sm text-[#b54708]">{readNote}</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-bold">المقدم %
          <input className={inputClass} inputMode="decimal" value={plan.down_payment_pct ?? ""} onChange={(event) => set({ down_payment_pct: event.target.value })} />
        </label>
        <label className="text-sm font-bold">الاستلام بعد كام سنة
          <input className={inputClass} inputMode="decimal" value={plan.handover_after_years ?? ""} onChange={(event) => set({ handover_after_years: event.target.value })} />
        </label>
        <label className="text-sm font-bold">دفعة الاستلام %
          <input className={inputClass} inputMode="decimal" value={plan.handover_payment_pct ?? ""} onChange={(event) => set({ handover_payment_pct: event.target.value })} />
        </label>
      </div>
      <label className="block text-sm font-bold">نسبة كل سنة بعد المقدم (سنة 1، سنة 2، …) مفصولة بفاصلة
        <input className={inputClass} dir="ltr" value={Array.isArray(plan.yearly_pct) ? plan.yearly_pct.join(",") : ""}
          onChange={(event) => set({ yearly_pct: event.target.value.split(/[,،]/) })} />
      </label>
      <label className="block text-sm font-bold">تكرار القسط حسب جدول المطور
        <select className={inputClass} value={plan.frequency ?? ""}
          onChange={(event) => set({ frequency: (event.target.value || undefined) as PaymentPlanValues["frequency"] | undefined })}>
          <option value="">محتاج تأكيد</option>
          <option value="monthly">شهري</option>
          <option value="quarterly">ربع سنوي</option>
          <option value="semiannual">نصف سنوي</option>
          <option value="annual">سنوي</option>
        </select>
      </label>
      {plan.cash_discount_pct != null && <label className="block text-sm font-bold">خصم الكاش %
        <input className={inputClass} inputMode="decimal" value={plan.cash_discount_pct} onChange={(event) => set({ cash_discount_pct: event.target.value })} />
      </label>}
      <label className="inline-flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(plan.backloaded)} onChange={(event) => set({ backloaded: event.target.checked })} /> backloaded (السنين الأخيرة أكبر)
      </label>
      <label className="block text-sm font-bold">ملاحظة
        <input className={inputClass} value={note} onChange={(event) => setNote(event.target.value)} />
      </label>

      <div className="grid gap-2 rounded-xl bg-[#f5f7fa] p-3 text-sm sm:grid-cols-3">
        <span>المجموع: <b className={sum.plan ? "text-[#126a3b]" : "text-[#b42318]"}>{pct(sum.total)}</b></span>
        <span>المدفوع لحد الاستلام: <b>{pct(sum.paid)}</b></span>
        <span>أول قسط سنوي بعد الاستلام: <b>{pct(sum.next)}</b></span>
      </div>
      {sum.problem && <p className="text-sm text-[#b42318]">{sum.problem}</p>}
      {files.length > 0 && <p className="text-xs text-[#6b7585]">الملفات: {files.map((file) => file.name).join("، ")}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={Boolean(busy) || !sum.plan} onClick={() => void save("ready")} className="inline-flex items-center gap-1 rounded-full bg-[#0a1628] px-4 py-2 text-sm font-black text-white disabled:opacity-50">
          <Save className="h-4 w-4" /> احفظ كجاهزة
        </button>
        <button type="button" disabled={Boolean(busy) || !sum.plan} onClick={() => void save("needs_review")} className="rounded-full border border-[#d8e0ea] px-4 py-2 text-sm disabled:opacity-50">احفظ ومحتاجة مراجعة</button>
        <button type="button" disabled={Boolean(busy)} onClick={() => void save("not_ready")} className="rounded-full border border-[#d8e0ea] px-4 py-2 text-sm disabled:opacity-50">مش متاحة</button>
      </div>
    </div>
  );
}
