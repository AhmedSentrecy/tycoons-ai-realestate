// «خطة السداد»: checks one phase's payment schedule and works out what is paid until handover
// and the first yearly installment after it. Percentages are of the unit price; the down payment,
// the yearly percentages and any payment on handover add up to 100%.
// Shared by the expert-cards Edge Function, the payment-plan-extract and admin MCP Netlify functions.

export class PlanError extends Error {
  code: string;
  detail?: string;
  constructor(code: string, detail?: string) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
const num = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
};
const round1 = (n: number) => Math.round(n * 10) / 10;
export const FREQUENCIES = ["monthly", "quarterly", "semiannual", "annual"];

export interface PaymentPlan {
  down_payment_pct: number;
  handover_after_years: number;
  yearly_pct: number[];
  handover_payment_pct: number;
  frequency: string;
  backloaded: boolean;
  cash_discount_pct: number | null;
  notes: string;
}
export interface PlanSummary {
  total_pct: number;
  paid_until_handover_pct: number;
  first_year_after_handover_pct: number;
  years: number;
}

export function checkPlan(input: unknown): { plan: PaymentPlan; summary: PlanSummary } {
  if (!isObject(input)) throw new PlanError("plan_invalid");
  const down = num(input.down_payment_pct);
  const handoverYears = num(input.handover_after_years);
  const yearly = Array.isArray(input.yearly_pct) ? input.yearly_pct.map(num) : [];
  const atHandover = num(input.handover_payment_pct) ?? 0;
  if (down === null || down < 0 || down > 100) throw new PlanError("plan_down_payment");
  if (handoverYears === null || handoverYears < 0 || handoverYears > 15) throw new PlanError("plan_handover");
  if (!yearly.length || yearly.some((x) => x === null || x < 0 || x > 100)) throw new PlanError("plan_yearly");
  const years = yearly as number[];
  const total = round1(down + years.reduce((a, b) => a + b, 0) + atHandover);
  if (Math.abs(total - 100) > 1.5) throw new PlanError("plan_total_not_100", String(total));
  // Years before handover are paid in full; a part year counts in proportion.
  const whole = Math.floor(handoverYears);
  const part = handoverYears - whole;
  const beforeHandover = years.slice(0, whole).reduce((a, b) => a + b, 0) + (part ? (years[whole] ?? 0) * part : 0);
  const firstAfter = part ? (years[whole] ?? 0) * (1 - part) + (years[whole + 1] ?? 0) * part : (years[whole] ?? 0);
  return {
    plan: {
      down_payment_pct: down,
      handover_after_years: handoverYears,
      yearly_pct: years,
      handover_payment_pct: atHandover,
      frequency: FREQUENCIES.includes(text(input.frequency)) ? text(input.frequency) : "quarterly",
      backloaded: Boolean(input.backloaded),
      cash_discount_pct: num(input.cash_discount_pct),
      notes: text(input.notes).slice(0, 600),
    },
    summary: {
      total_pct: total,
      paid_until_handover_pct: round1(down + beforeHandover + atHandover),
      first_year_after_handover_pct: round1(firstAfter),
      years: years.length,
    },
  };
}
