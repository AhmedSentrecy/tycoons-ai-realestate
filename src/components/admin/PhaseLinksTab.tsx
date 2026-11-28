import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { adminApi, type LinkQuestion } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import { Badge, EmptyState } from "./ui";

export const PHASE_LINKS_HELP =
  "أسماء مش واضحة هي تبع أنهي مشروع: «اه» تنقل الوحدات للمشروع الأساسي واسم المرحلة جنب كل وحدة، والصفحة القديمة تتحول لصفحة المشروع. «لأ» تسيبها مشروع لوحده.";

const KIND_LABEL: Record<LinkQuestion["kind"], string> = {
  phase: "مرحلة",
  same: "نفس المشروع",
  new_master: "مرحلة في مشروع جديد",
  alias: "اسم في الواتساب",
};

export function PhaseLinksTab() {
  const { token, notify, handleError } = useAdmin();
  const [questions, setQuestions] = useState<LinkQuestion[]>([]);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(() => {
    adminApi.linkQuestions(token).then((data) => setQuestions(data.questions)).catch(handleError);
  }, [token, handleError]);
  useEffect(() => { load(); }, [load]);

  async function decide(item: LinkQuestion, answer: "yes" | "no") {
    setBusy(item.id);
    try {
      await adminApi.linkQuestionDecide(token, item.id, answer);
      setQuestions((list) => list.map((row) => (row.id === item.id ? { ...row, status: answer, decided_at: new Date().toISOString() } : row)));
      notify(answer === "yes" ? "اتربط. دوس «حدّث الموقع» علشان الصفحة القديمة تتحول." : "اتساب مشروع لوحده.");
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(null);
    }
  }

  const pending = questions.filter((item) => item.status === "pending");
  const done = questions.filter((item) => item.status !== "pending");

  return (
    <section className="space-y-5" dir="rtl">
      <div className="rounded-2xl border border-[#e3e9f2] bg-white p-5">
        <h2 className="text-xl font-black text-[#0a1628]">ربط المراحل</h2>
        <p className="mt-2 text-sm leading-relaxed text-[#556070]">{PHASE_LINKS_HELP}</p>
      </div>
      <div className="flex justify-end">
        <button type="button" onClick={load} className="inline-flex items-center gap-1 rounded-full border border-[#d8e0ea] px-3 py-2 text-sm">
          <RefreshCw className="h-4 w-4" /> تحديث
        </button>
      </div>
      {!pending.length && <EmptyState title="مفيش أسئلة" text="كل الأسماء متربطة." />}
      {pending.map((item) => (
        <div key={item.id} className="space-y-2 rounded-2xl border border-[#e3e9f2] bg-white p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="pending">{KIND_LABEL[item.kind]}</Badge>
            <b className="text-[#0a1628]">{item.question}</b>
          </div>
          <p className="text-xs text-[#6b7585]">
            {item.child_name}{item.kind !== "alias" ? ` (${item.child_units} وحدة)` : ""} ← {item.master_name}{item.kind !== "new_master" ? ` (${item.master_units} وحدة)` : ""}
            {item.phase ? ` · اسم المرحلة: ${item.phase}` : ""}
          </p>
          {item.note && <p className="text-xs text-[#b54708]">{item.note}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy === item.id} onClick={() => void decide(item, "yes")} className="rounded-full bg-[#0a1628] px-5 py-2 text-sm font-black text-white disabled:opacity-60">اه</button>
            <button type="button" disabled={busy === item.id} onClick={() => void decide(item, "no")} className="rounded-full border border-[#d8e0ea] px-5 py-2 text-sm disabled:opacity-60">لأ</button>
          </div>
        </div>
      ))}
      {done.length > 0 && (
        <details className="rounded-2xl border border-[#e3e9f2] bg-white p-4">
          <summary className="cursor-pointer text-sm font-bold">اتجاوب عليهم ({done.length})</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {done.map((item) => <li key={item.id}>{item.status === "yes" ? "اه" : "لأ"}: {item.question}</li>)}
          </ul>
        </details>
      )}
    </section>
  );
}
