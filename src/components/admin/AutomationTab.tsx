import { useState } from "react";
import { adminApi, type WaAutoApprove } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";

// «الـ API والأتمتة» (13 Dec 2026): every switch of the WhatsApp automation in one tab, and a status bar on every
// admin page that says what runs and what is stopped, with today's Claude spend.

type Usage = NonNullable<WaAutoApprove["usage_today"]>;
const KINDS: { key: keyof Usage; label: string }[] = [
  { key: "image", label: "صور" },
  { key: "sheet", label: "شيتات" },
  { key: "pdf", label: "PDF" },
  { key: "text", label: "نصوص" },
  { key: "research", label: "بحث على النت" },
  { key: "other", label: "حاجات تانية" },
];

function spentToday(state: WaAutoApprove | null) {
  return state?.usage_today ? Object.values(state.usage_today).reduce((sum, slot) => sum + slot.usd, 0) : 0;
}

/** The lines of the status bar: [label, running?]. Everything except the master switch shows as stopped while it is off. */
function automationLines(state: WaAutoApprove): [string, boolean][] {
  const live = !state.paused;
  return [
    ["قراية الصور", live && state.read_images !== false],
    ["قراية الشيتات", live && state.read_sheets !== false],
    ["البحث على النت", live && state.research !== false],
    ["تشييك الصور", live && state.photo_check],
    ["النزول التلقائي", live && state.on],
  ];
}

/** On every admin page, under the tabs: what runs, what is stopped, and today's spend. A click opens the API tab. */
export function AutomationStatusBar({ state, onOpen }: { state: WaAutoApprove | null; onOpen: () => void }) {
  if (!state) return null;
  const spent = spentToday(state);
  const cap = state.daily_cap ?? 3.5;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-1.5 text-right text-xs font-bold ${state.paused ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-900"}`}
    >
      <span className="font-black">{state.paused ? "⏸ أتمتة الواتساب واقفة" : "▶ أتمتة الواتساب شغالة"}</span>
      {automationLines(state).map(([label, on]) => (
        <span key={label} className={on ? "text-emerald-700" : "text-red-600"}>
          {on ? "●" : "○"} {label}
        </span>
      ))}
      <span className="ms-auto" dir="ltr">
        Claude ${spent.toFixed(2)} / ${cap.toFixed(2)}
      </span>
    </button>
  );
}

function Row({ title, hint, on, busy, onToggle, onLabel = "شغالة", offLabel = "واقفة" }: {
  title: string; hint: string; on: boolean; busy: boolean; onToggle: () => void; onLabel?: string; offLabel?: string;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-[#e3e9f2] py-3 last:border-0">
      <div className="me-auto">
        <p className="font-black">{title}</p>
        <p className="text-xs text-[#556070]">{hint}</p>
      </div>
      <span className={`text-sm font-black ${on ? "text-emerald-700" : "text-red-600"}`}>{on ? onLabel : offLabel}</span>
      <button
        type="button"
        onClick={onToggle}
        disabled={busy}
        className={`rounded-full px-4 py-2 text-sm font-black text-white disabled:opacity-40 ${on ? "bg-red-600" : "bg-emerald-700"}`}
      >
        {on ? "وقّف" : "شغّل"}
      </button>
    </div>
  );
}

/** The «الـ API والأتمتة» tab. `state` and `onState` are shared with the status bar, so both always agree. */
export default function AutomationTab({ state, onState }: { state: WaAutoApprove | null; onState: (next: WaAutoApprove) => void }) {
  const { token, notify, handleError } = useAdmin();
  const [busy, setBusy] = useState(false);
  const [cap, setCap] = useState("");

  if (!state) return <p className="p-6 text-sm font-bold text-[#556070]">جاري التحميل…</p>;

  const save = async (values: Parameters<typeof adminApi.waAutoApproveSave>[1], done: string) => {
    setBusy(true);
    try {
      onState(await adminApi.waAutoApproveSave(token, values));
      notify(done);
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const togglePaused = () => {
    if (state.paused) {
      const typed = window.prompt("تشغيل الأتمتة بيخلّي Claude يقرا رسايل الجروبات بالـ API، في حدود السقف اليومي.\n\nلو متأكد اكتب: تشغيل");
      if ((typed || "").trim() !== "تشغيل") return;
      void save({ paused: false }, "الأتمتة اشتغلت");
    } else {
      if (!window.confirm("توقف كل الأتمتة؟ الرسايل هتتحفظ من غير ما تتقري، ومفيش صرف.")) return;
      void save({ paused: true }, "كل الأتمتة وقفت");
    }
  };
  const toggle = (name: "read_images" | "read_sheets" | "research" | "photo_check" | "on", label: string, current: boolean) => {
    if (!window.confirm(current ? `توقف ${label}؟` : `تشغّل ${label}؟`)) return;
    void save({ [name]: !current }, current ? `${label} وقفت` : `${label} اشتغلت`);
  };

  const spent = spentToday(state);
  const dailyCap = state.daily_cap ?? 3.5;
  const ratio = Math.min(1, spent / dailyCap);

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <section className={`rounded-3xl border p-5 ${state.paused ? "border-red-200 bg-red-50" : "border-emerald-200 bg-emerald-50"}`}>
        <div className="flex items-center gap-3">
          <div className="me-auto">
            <h2 className="text-xl font-black">{state.paused ? "⏸ أتمتة الواتساب واقفة" : "▶ أتمتة الواتساب شغالة"}</h2>
            <p className="text-sm text-[#556070]">
              {state.paused ? "الرسايل بتتحفظ من غير ما تتقري · مفيش صرف على Claude" : "Claude بيقرا رسايل الجروبات بالـ API في حدود السقف اليومي"}
            </p>
          </div>
          <button
            type="button"
            onClick={togglePaused}
            disabled={busy}
            className={`rounded-full px-5 py-2.5 font-black text-white disabled:opacity-40 ${state.paused ? "bg-emerald-700" : "bg-red-600"}`}
          >
            {state.paused ? "شغّل الأتمتة" : "وقّف كل الأتمتة"}
          </button>
        </div>
      </section>

      <section className="rounded-3xl border border-[#e3e9f2] bg-white p-5">
        <h3 className="text-lg font-black">صرف Claude النهارده</h3>
        <p className="mt-1 text-sm text-[#556070]">من نص الليل بتوقيت القاهرة. اللي بيعدّي السقف بيستنى لبكرة، واللانشات والعروض ليها 15% محجوزين.</p>
        <p className="mt-3 text-2xl font-black" dir="ltr">${spent.toFixed(2)} <span className="text-base text-[#556070]">/ ${dailyCap.toFixed(2)}</span></p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e3e9f2]">
          <div className={`h-full rounded-full ${ratio > 0.85 ? "bg-red-500" : "bg-emerald-600"}`} style={{ width: `${Math.max(2, ratio * 100)}%` }} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {KINDS.map(({ key, label }) => {
            const slot = state.usage_today?.[key];
            return (
              <div key={key} className="rounded-2xl bg-[#f4f6fa] p-3">
                <p className="text-xs font-bold text-[#556070]">{label}</p>
                <p className="font-black" dir="ltr">${(slot?.usd ?? 0).toFixed(2)}</p>
                <p className="text-[11px] text-[#556070]">{slot?.calls ?? 0} مرة</p>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-[#556070]">كل يوم بالتفصيل في Supabase: جدول wa_usage_daily.</p>
      </section>

      <section className="rounded-3xl border border-[#e3e9f2] bg-white px-5 py-2">
        <h3 className="pt-3 text-lg font-black">الزراير</h3>
        {state.paused && <p className="text-xs font-bold text-red-700">الأتمتة كلها واقفة دلوقتي، فالزراير دي مش هتشتغل غير لما تشغّلها من فوق.</p>}
        <Row title="قراية الصور" hint="صور الوحدات والأسعار اللي في الجروبات. وهي واقفة الصورة بتتحفظ ومش بتتقري." on={state.read_images !== false} busy={busy}
          onToggle={() => toggle("read_images", "قراية الصور", state.read_images !== false)} />
        <Row title="قراية الشيتات" hint="ملفات الإكسيل (المتاح). وهي واقفة الشيت بيتحفظ ومش بيتقري." on={state.read_sheets !== false} busy={busy}
          onToggle={() => toggle("read_sheets", "قراية الشيتات", state.read_sheets !== false)} />
        <Row title="البحث على النت" hint="البحث عن المشاريع الجديدة. نفس إعداد «وضع البحث» (واقف / عادي)." on={state.research !== false} busy={busy}
          onToggle={() => toggle("research", "البحث على النت", state.research !== false)} />
        <Row title="تشييك الصور" hint="Claude بيشيّك صور المشروع قبل ما الوحدات تنزل لوحدها." on={state.photo_check} busy={busy}
          onToggle={() => toggle("photo_check", "تشييك الصور", state.photo_check)} />
        <Row title="النزول التلقائي" hint="الوحدات الجاهزة اللي صورها عدّت بتنزل على الموقع من غير ما تدوس وافق." on={state.on} busy={busy}
          onToggle={() => toggle("on", "النزول التلقائي", state.on)} />
      </section>

      <section className="rounded-3xl border border-[#e3e9f2] bg-white p-5">
        <h3 className="text-lg font-black">الإعدادات</h3>
        <label className="mt-3 block text-sm font-bold">
          السقف اليومي بالدولار
          <div className="mt-1 flex gap-2">
            <input
              inputMode="decimal"
              dir="ltr"
              value={cap}
              onChange={(event) => setCap(event.target.value)}
              placeholder={dailyCap.toFixed(2)}
              className="w-32 rounded-xl border border-[#dde4ee] p-2"
            />
            <button
              type="button"
              disabled={busy || !(Number(cap) >= 0.5 && Number(cap) <= 50)}
              onClick={() => { void save({ daily_cap: Number(cap) }, "السقف اتغيّر"); setCap(""); }}
              className="rounded-full bg-[#0b1b30] px-4 py-2 text-sm font-black text-white disabled:opacity-40"
            >
              احفظ
            </button>
          </div>
          <span className="mt-1 block text-[11px] font-normal text-[#556070]">من 0.5 لـ 50 دولار. رصيد الشهر 100$، يعني 3.5$ في اليوم بيكفّي الشهر.</span>
        </label>
        <label className="mt-4 block text-sm font-bold">
          طريقة القراية
          <select
            value={state.reader_mode ?? "two_step"}
            disabled={busy}
            onChange={(event) => void save({ reader_mode: event.target.value as "two_step" | "strong" | "light" }, "طريقة القراية اتغيّرت")}
            className="mt-1 block rounded-xl border border-[#dde4ee] p-2"
          >
            <option value="two_step">على خطوتين: Haiku يقرا، وSonnet يراجع اللي فيه مشكلة (الأوفر)</option>
            <option value="strong">Sonnet للصور والـ PDF والشيتات: أدق وأغلى</option>
            <option value="light">Haiku بس: أرخص ومن غير مراجعة</option>
          </select>
          <span className="mt-2 block space-y-1 text-[11px] font-normal leading-relaxed text-[#556070]">
            <span className="block"><b>Claude Haiku 5.5 (الصغير):</b> سريع ورخيص، تقريبًا أرخص 20 مرة من Sonnet. بيقرا الرسايل العادية: نص فيه وحدة أو اتنين، أو صورة بسيطة.</span>
            <span className="block"><b>Claude Sonnet 5.5 (الكبير):</b> أدق في الجداول الكبيرة والصور الزحمة وخطط السداد المتلخبطة. على خطوتين بيشتغل بس لما قراية Haiku تفشل في الفحص: خطة حسابها مش راكب، سعر متر مش منطقي، جدول فيه 6 وحدات أو أكتر، أو ماطلعش وحدات خالص.</span>
            <span className="block"><b>الرسايل النص</b> بيقراها Haiku في كل الحالات، حتى في اختيار Sonnet، لأنها بسيطة وقصيرة.</span>
          </span>
        </label>
      </section>
    </div>
  );
}
