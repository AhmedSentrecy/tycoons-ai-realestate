// What stands beside a project's own payment plan (Ahmed, 26 Dec 2026: "ليه لو عرض مؤقت ميتكتبش؟" and "اه عدل طبعا"):
//   offer  -> limited in time: written with its last day, and gone the day after it (payment_plans_now reads the day).
//             Without a last day it is not written: the developer is asked when it ends (desk.ts, after Ahmed's yes).
//   option -> a standing choice with a discount for paying more or faster ("10% على 7 سنين بخصم 15%").
// Both wait until the project's own plan is confirmed, so a buyer always sees what they are beside. Pure: no database here.
// Tested by scripts/test-admin-extras.ts.
import { placeOf, sayPlan, sayYears, scopeWords, stepsOf, type Place, type Plan, type Steps } from "./payments.ts";

const key = (value: unknown) => String(value ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9؀-ۿ]+/g, "");
const latin = (value: string) => value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٪/g, "%").replace(/٫/g, ".");

export type Extra = { project: string; phase: string; types: string[]; kind: "offer" | "option"; discount: number; years: number; /** Years added to the project's plan, when that is all the offer says. */ more: number; steps: Steps; until: string; quote: string };
/** A confirmed plan of the project. auto = this drawer wrote it; log = the newest message it came from. */
export type Known = { id: number; kind: string; phase: string; types: string[]; years: number; discount: number; until: string; steps: Steps; stages: boolean; auto: boolean; log: number; at: string };
export type Decision = { do: "add"; years: number; replaces?: number } | { do: "until"; plan: number; before: string } | { do: "wait"; need: "base" | "end" } | { do: "no"; why: string };

/** Only that it is limited in time: the last day says it, so it is no condition of the plan. */
const TIMED = /(?:و)?(?:ال)?(?:عرض\s+)?(?:ساري\s+)?(?:لفترة|لمدة|لوقت)\s+(?:محدودة|محدود)(?:\s+(?:جدا|فقط|بس))?|عرض\s+(?:رأس|راس|نهاية|آخر|اخر)\s+(?:السنة|العام|السنه)/g;

export const isExtra = (plan: Plan) => !plan.cash && (plan.kind !== "base" || plan.discount > 0 || Boolean(plan.until));

export function extrasOf(plans: Plan[], places: Place[], today: string): { extras: Extra[]; held: string[] } {
  const extras: Extra[] = [], held: string[] = [];
  for (const plan of plans.filter(isExtra)) {
    const no = (why: string) => held.push(`offer: ${why} (${plan.quote.slice(0, 60)})`);
    const project = placeOf(plan.project, places);
    if (!project) { no("project not sure"); continue; }
    if (!plan.exact) { no("says up to / from"); continue; }
    const timed = plan.kind === "offer" || Boolean(plan.until) || plan.condition.search(TIMED) >= 0;
    const left = plan.condition.replace(TIMED, " ").replace(/\s+/g, " ").trim();
    if (left) { no(`condition: ${left}`); continue; }
    if (plan.discount && !(plan.discount >= 1 && plan.discount <= 75 && new RegExp(`(?<![\\d.])${String(plan.discount).replace(".", "\\.")}(?![\\d]|\\.\\d)`).test(latin(plan.quote)))) { no(`${plan.discount}% is not in the words`); continue; }
    if (plan.until && plan.until < today) { no("ended"); continue; }
    const yearsOnly = plan.more > 0 && !(plan.years > 0);
    if (yearsOnly && !(Number.isInteger(plan.more * 2) && plan.more <= 5)) { no("the added years are not clear"); continue; }
    const steps = yearsOnly ? [] : stepsOf(plan);
    if (typeof steps === "string") { no(steps); continue; }
    const extra: Extra = { project, phase: plan.phase, types: plan.types, kind: timed || yearsOnly ? "offer" : "option", discount: plan.discount, years: yearsOnly ? 0 : plan.years, more: yearsOnly ? plan.more : 0, steps, until: plan.until, quote: plan.quote };
    if (!extras.some((other) => place(other) === place(extra) && shape(other) === shape(extra) && other.discount === extra.discount && other.until === extra.until)) extras.push(extra);
  }
  // Two discounts for the very same payments: one of them was read wrong, so neither is written.
  const clash = extras.filter((extra) => extras.some((other) => other !== extra && place(other) === place(extra) && shape(other) === shape(extra) && other.kind === extra.kind));
  for (const extra of clash) held.push(`offer: two versions of the same payments (${extra.quote.slice(0, 60)})`);
  return { extras: extras.filter((extra) => !clash.includes(extra)), held };
}

const types = (list: string[]) => [...new Set(list.map(key))].sort().join("+");
const place = (at: { project?: string; phase: string; types: string[] }) => `${at.project ?? ""}|${key(at.phase)}|${types(at.types)}`;
const shape = (plan: { years: number; more?: number; steps: Steps }) => `${plan.more ? `+${plan.more}` : plan.years}|${plan.steps.filter((step) => step.timing !== "installments").map((step) => `${step.pct}@${step.timing}${step.after_months ?? ""}`).join("+")}`;
/** The same offer in two messages is one question. */
export const extraKey = (extra: Extra) => `${place({ ...extra, project: "" })}|${shape(extra)}|${extra.discount}`;

/** What happens to one of them, given everything confirmed for the project. */
export function decide(extra: Extra, known: Known[], message: { id: number; at: string }, today: string): Decision {
  const samePlace = (plan: Known) => place({ ...plan, project: "" }) === place({ ...extra, project: "" });
  const covers = (plan: Known) => (!plan.phase || key(plan.phase) === key(extra.phase))
    && (!plan.types.length || (extra.types.length > 0 && extra.types.every((type) => plan.types.some((other) => key(other) === key(type)))));
  const standing = known.filter((plan) => plan.kind === "base" && !plan.discount && (extra.kind === "option" ? samePlace(plan) : covers(plan)));
  const score = (plan: Known) => (plan.phase ? 2 : 0) + (plan.types.length ? 1 : 0), top = Math.max(...standing.map(score));
  const base = standing.filter((plan) => score(plan) === top);
  if (!base.length) return { do: "wait", need: "base" };
  if (extra.more && base.length > 1) return { do: "no", why: "years added to which of its plans?" };
  const years = extra.more ? base[0].years + extra.more : extra.years;
  const itself = !extra.more && base.some((plan) => shape(plan) === shape(extra));
  if (itself && !extra.discount) return { do: "no", why: "it is the project's own plan" };
  // A discount on exactly the project's own payments is an offer, whatever the message calls it: it needs its last day.
  if ((extra.kind === "offer" || itself) && !extra.until) return { do: "wait", need: "end" };
  const offer = extra.kind === "offer" || itself;
  const beside = known.filter((plan) => (offer ? plan.kind === "offer" && plan.until >= today : plan.kind === "base" && plan.discount > 0) && samePlace(plan)
    && plan.years === years && (extra.more > 0 || shape(plan) === shape(extra)));
  const newer = (plan: Known) => (plan.log ? message.id > plan.log : message.at > plan.at);
  const twin = beside.find((plan) => plan.discount === extra.discount);
  if (twin) {
    if (!offer || twin.until === extra.until) return { do: "no", why: "already written" };
    if (!newer(twin)) return { do: "no", why: "a newer message is written" };
    // What Ahmed entered himself is made longer by a newer message, never shorter.
    if (!twin.auto && extra.until < twin.until) return { do: "no", why: "Ahmed wrote a later day" };
    return { do: "until", plan: twin.id, before: twin.until };
  }
  const old = beside[0];
  if (old && !newer(old)) return { do: "no", why: "a newer message is written" };
  if (old && !old.auto) return { do: "no", why: "Ahmed wrote another discount" };
  if (extra.more && base[0].stages) return { do: "no", why: "the project's plan is in stages: the offer needs its own schedule" };
  return { do: "add", years, ...(old ? { replaces: old.id } : {}) };
}

/** The line the second reading checks. */
export function extraLine(name: string, extra: Extra): string {
  const where = extra.types.length || extra.phase ? ` (only ${[...extra.types, extra.phase].filter(Boolean).join(", ")})` : " (the whole project)";
  const what = extra.more ? `${extra.more} more year${extra.more === 1 ? "" : "s"} of installments on top of the project's own plan`
    : `${extra.steps.map((step) => `${step.pct}% ${step.timing === "after_months" ? `after ${step.after_months} months` : step.timing}`).join(" + ")} over ${extra.years} years`;
  return `${name}${where}: ${extra.until ? `LIMITED OFFER, last day ${extra.until}` : "STANDING CHOICE"}: ${what}${extra.discount ? ` with a ${extra.discount}% discount` : ""}`;
}

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const sayDay = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1] ?? ""}${day.slice(0, 4) === new Date().toISOString().slice(0, 4) ? "" : ` ${day.slice(0, 4)}`}`;
/** The same for Ahmed, without the project's name. */
export function sayExtra(extra: Extra): string {
  const where = scopeWords({ phase: extra.phase, types: extra.types });
  return `${extra.more ? `${sayYears(extra.more)} زيادة في التقسيط` : sayPlan({ years: extra.years, steps: extra.steps })}${extra.discount ? ` بخصم ${extra.discount}%` : ""}${where ? ` (${where})` : ""}`;
}
