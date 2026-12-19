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
const blank = (value: unknown) => value == null || value === "";
// Accept a single decimal, never concatenate digits from several deposits.
const num = (value: unknown, percent = false) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  let literal = value.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".");
  if (percent) literal = literal.replace(/[%٪]$/, "").trim();
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(literal)) return null;
  const n = Number(literal);
  return Number.isFinite(n) ? n : null;
};
const percentage = (value: unknown) => {
  const n = num(value, true);
  return n !== null && n >= 0 && n <= 100 ? n : null;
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
  const down = percentage(input.down_payment_pct);
  const handoverYears = num(input.handover_after_years);
  const yearly = Array.isArray(input.yearly_pct) ? Array.from(input.yearly_pct, percentage) : [];
  const atHandover = blank(input.handover_payment_pct) ? 0 : percentage(input.handover_payment_pct);
  const discount = percentage(input.cash_discount_pct);
  if (down === null) throw new PlanError("plan_down_payment");
  if (handoverYears === null || handoverYears < 0 || handoverYears > 15) throw new PlanError("plan_handover");
  if (atHandover === null) throw new PlanError("plan_handover_payment");
  if (!blank(input.cash_discount_pct) && (discount === null || discount >= 100)) throw new PlanError("plan_cash_discount");
  if (!yearly.length || !yearly.every((x): x is number => x !== null)) throw new PlanError("plan_yearly");
  const years = yearly;
  // Check the unrounded schedule. Only allow floating-point noise in percentage points.
  const total = down + years.reduce((a, b) => a + b, 0) + atHandover;
  if (Math.abs(total - 100) > 1e-9) throw new PlanError("plan_total_not_100", String(total));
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
      cash_discount_pct: discount,
      notes: text(input.notes).slice(0, 600),
    },
    summary: {
      total_pct: round1(total),
      paid_until_handover_pct: round1(down + beforeHandover + atHandover),
      first_year_after_handover_pct: round1(firstAfter),
      years: years.length,
    },
  };
}
