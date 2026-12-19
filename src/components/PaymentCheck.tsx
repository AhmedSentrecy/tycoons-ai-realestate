import { useEffect, useRef, useState } from "react";
import { watchEvidence } from "@/lib/evidenceRefresh";
import type { InventoryUnit } from "@/lib/inventory";
import { resolveUnitPayment, type UnitPaymentQuote } from "@/lib/unitPaymentQuote";

export default function PaymentCheck({ unit }: { unit: InventoryUnit }) {
  const [state, setState] = useState<"idle" | "checking" | "failed" | UnitPaymentQuote>("idle");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => {
    const hide = () => {
      pending.current?.abort();
      pending.current = null;
      setState("idle");
    };
    const unwatch = watchEvidence(hide);
    window.addEventListener("offline", hide);
    document.addEventListener("visibilitychange", hide);
    return () => {
      pending.current?.abort();
      unwatch();
      window.removeEventListener("offline", hide);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
  useEffect(() => {
    if (typeof state === "string") return;
    const reset = () => setState("idle");
    const timer = setTimeout(reset, 60_000);
    window.addEventListener("blur", reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("blur", reset);
    };
  }, [state]);

  async function check() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setState("checking");
    const answer = await resolveUnitPayment(unit, controller.signal);
    if (!controller.signal.aborted) setState(answer ?? "failed");
    if (pending.current === controller) pending.current = null;
  }

  return (
    <div className="mt-2.5 rounded-xl border border-[#cfe6d8] bg-[#edf8f1] px-3 py-2 text-xs leading-5 text-[#24583d]">
      <div role="status">
        {typeof state !== "string" && (
          <p><b>{state.kind === "confirmed" ? "خطة السداد المؤكدة" : "القسط الشهري التقريبي"}</b><br />{state.spoken}</p>
        )}
        {state === "failed" && <p>مش متاح نأكد قسط الوحدة دي دلوقتي. جرّب تاني أو حدّث البحث.</p>}
      </div>
      <button type="button" onClick={check} disabled={state === "checking"} className="w-full py-1 font-extrabold underline underline-offset-4 disabled:no-underline">
        {state === "checking" ? "بنراجع خطة السداد…" : state === "idle" ? "راجع قسط الوحدة دي" : "راجع خطة السداد تاني"}
      </button>
    </div>
  );
}
