// One listing sent more than once before anyone decided (16 Dec 2026): the newest message stays and takes what it is
// missing from the older ones, which leave the queue. A group is settled only when nothing in it contradicts; any real
// difference (price over 10%, finishing, ready or not, other payment plans) stays with the admin, whole.
import { finishing, mainPlan, planFromFields, type Plan } from "./rules.ts";
import { PRICE_OK } from "./review.ts";

type Row = Record<string, unknown>;
export interface Settled { keep: number; close: number[]; fill: Row; from: Record<string, number> }

const DAY = 86_400_000;
/** A plan is taken from an older message only while it is this fresh (the 7-day rule of the site's units). */
const PLAN_DAYS = 7;
/** Delivery and finishing describe the building and change slowly; they are taken only from the same price. */
const FACT_DAYS = 30;
const SAME_PRICE = 0.005;

const text = (value: unknown) => (value == null ? "" : String(value).trim());
const price = (row: Row) => Number(row.starting_price) || 0;
const plansOf = (row: Row) => (Array.isArray(row.payment_plans) ? (row.payment_plans as Plan[]) : []);
/** A row's plans; a row with only the two old fields is one plan. */
const planList = (row: Row): Plan[] => (plansOf(row).length ? plansOf(row) : planFromFields(row.down_payment_text, row.installments_text) as unknown as Plan[]);
/**
 * Is plan b already said by plan a? Same kind, years and discount, and the same down payment or one b does not state.
 * A cash plan's down payment says nothing: readings write 0, 100 or nothing for the same plan.
 */
const says = (a: Plan, b: Plan) => a.kind === b.kind && (a.years ?? 0) === (b.years ?? 0) && (a.discount_pct || 0) === (b.discount_pct || 0) &&
  text(a.later) === text(b.later) &&
  (a.kind === "cash" || b.down_payment_pct == null || a.down_payment_pct === b.down_payment_pct);
const covers = (a: Plan[], b: Plan[]) => b.every((plan) => a.some((mine) => says(mine, plan)));
const READY = /\brtm\b|ready|immediate|فوري|جاهز/i;
/** "Ready in 2028" is a date, not a ready unit. */
const isReady = (value: string) => READY.test(value) && !/\b20\d\d\b/.test(value);
/** The single year a delivery text names ("2027", "12/2029"), or "". */
const year = (value: unknown) => { const years = new Set(text(value).match(/\b20\d\d\b/g) ?? []); return years.size === 1 ? [...years][0] : ""; };

/** "3 years", "Within 2 yrs", "2.5 سنين" -> the number, when only one is written. */
const term = (value: unknown) => { const all = [...text(value).matchAll(/(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:years?|yrs?|سنين|سنوات|سنة|سنه)/gi)].map((m) => Number(m[1])); return all.length === 1 ? all[0] : 0; };

/** May these two messages be about one listing, told twice? */
function contradict(a: Row, b: Row, sameDay: boolean): boolean {
  const finA = finishing(a.finishing), finB = finishing(b.finishing);
  if (finA && finB && finA !== finB) return true;
  const delA = text(a.delivery_text), delB = text(b.delivery_text);
  if (delA && delB && isReady(delA) !== isReady(delB)) return true;
  if (year(delA) && year(delB) && year(delA) !== year(delB)) return true;
  if (term(delA) && term(delB) && Math.abs(term(delA) - term(delB)) > 0.5) return true;
  if (!(price(a) > 0) || !(price(b) > 0)) return true;
  return Math.abs(price(a) - price(b)) / price(b) > (sameDay ? SAME_PRICE : PRICE_OK) + 1e-9;
}

/**
 * What to do with one group of same-listing rows; null = leave it to the admin.
 * `sentAt` = when the row's WhatsApp message was posted (inbox order is no evidence); `day` = its Cairo day.
 */
export function settleDuplicates(list: Row[], sentAt: (row: Row) => number | undefined, day: (at: number) => string): Settled | null {
  if (list.length < 2 || list.some((row) => !sentAt(row))) return null;
  if (list.some((row) => ((((row.original ?? {}) as Row).plan_errors as unknown[]) ?? []).length)) return null;
  // Rows checked field by field against their reading (the import) settle only when every message says the same.
  const said = (row: Row) => JSON.stringify([price(row), planList(row), text(row.delivery_text), text(row.finishing)]);
  if (list.some((row) => ((row.original ?? {}) as Row).verified) && new Set(list.map(said)).size > 1) return null;
  const at = (row: Row) => sentAt(row)!;
  const sorted = [...list].sort((a, b) => at(b) - at(a) || Number(b.id) - Number(a.id));
  const [newest, ...older] = sorted;
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i], b = sorted[j];
      // One message that lists two such units with different prices means two units.
      if (text(a.message_id) === text(b.message_id) && price(a) !== price(b)) return null;
      if (contradict(a, b, day(at(a)) === day(at(b)))) return null;
    }
  }
  const fill: Row = {};
  const from: Record<string, number> = {};
  const near = (row: Row) => Math.abs(price(row) - price(newest)) <= price(newest) * SAME_PRICE;
  const age = (row: Row) => (at(newest) - at(row)) / DAY;
  for (const field of ["delivery_text", "finishing"]) {
    if (text(newest[field])) continue;
    const source = older.find((row) => text(row[field]) && age(row) <= FACT_DAYS && near(row));
    if (source) { fill[field] = source[field]; from[field] = Number(source.id); }
    else if (older.some((row) => text(row[field]))) return null;
  }
  // Plans: the newest message's own. An older one is used only when it says everything the newest says and more, at the
  // same price and within 7 days. Two different plans within 7 days are a contradiction; an older plan is simply over.
  let current: Row = newest;
  for (const row of older) {
    const mine = planList(current), theirs = planList(row);
    if (covers(mine, theirs)) continue;
    const fresh = age(row) <= PLAN_DAYS;
    if (covers(theirs, mine) && fresh && price(row) === price(newest) && plansOf(row).length) { current = row; continue; }
    if (fresh || !mine.length) return null;
  }
  if (current !== newest) {
    const main = mainPlan(plansOf(current));
    Object.assign(fill, { payment_plans: plansOf(current), down_payment_text: main?.down_payment_text || null, installments_text: main?.installments_text || null });
    from.payment_plans = Number(current.id);
  }
  return { keep: Number(newest.id), close: older.map((row) => Number(row.id)), fill, from };
}
