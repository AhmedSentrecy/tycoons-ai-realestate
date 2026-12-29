// Payment plans from developers' messages, one rule (Ahmed, 26 Dec 2026: "كدة انت مضيق الدنيا اوي ... مفيش حاجة هتنزل
// اوتوماتيك", then "اه اعمل كدة"): the developer's newest message is right, and it is written at once.
//   plan      -> the project's own plan. It takes the place of the one written before for the same place, and of what older
//                messages wrote on its units.
//   offer     -> limited in time, beside it, gone after its last day. Without a last day it is said as «لفترة محدودة» and
//                leaves 14 days after the last message that repeats it.
//   option    -> a standing choice with a discount ("10% على 7 سنين بخصم 15%").
//   condition -> a plan for some cases only ("على وحدات الاستلام الفوري"), always said with its condition.
// Only three things hold a message back: the project is not known, a number that everything rests on is missing (the down
// payment, the years, how much the discount is), or the message contradicts itself.
// Pure: no database here. Tested by scripts/test-admin-extras.ts.
import { placeOf, sayPlan, sayYears, scopeWords, stepsOf, type Place, type Plan, type Steps } from "./payments.ts";

const key = (value: unknown) => String(value ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9؀-ۿ]+/g, "");
const latin = (value: string) => value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٪/g, "%").replace(/٫/g, ".");
export const OPEN_DAYS = 14;

export type Kind = "plan" | "offer" | "option" | "condition";
export type Entry = {
  project: string; phase: string; types: string[]; kind: Kind; discount: number; years: number;
  /** Years added to the project's plan, when that is all the offer says. */ more: number;
  steps: Steps; until: string; /** No last day was given: until is only the day it leaves. */ open: boolean; note: string; quote: string;
};
/** A confirmed plan of the project. log = the newest message it came from, 0 when it was entered by hand. */
export type Known = { id: number; kind: string; phase: string; types: string[]; years: number; discount: number; until: string; open: boolean; note: string; steps: Steps; stages: boolean; log: number; at: string };
export type Decision = { do: "add"; years: number; replaces: number[] } | { do: "until"; plan: number; before: string } | { do: "no"; why: string };
/** The phases and unit types the project has on the site. */
export type Site = { phases: string[]; types: string[] };

/** Only that it is limited in time: said by the kind, so it is no condition. */
const TIMED = /(?:و)?(?:ال)?(?:عرض\s+)?(?:ساري\s+)?(?:لفترة|لمدة|لوقت)\s+(?:محدودة|محدود)(?:\s+(?:جدا|فقط|بس))?|عرض\s+(?:رأس|راس|نهاية|آخر|اخر)\s+(?:السنة|العام|السنه)/g;
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

const short = (value: string) => key(value.replace(/\b(?:phase|project|compound|zone|residences?|the)\b|مرحلة|كمبوند/gi, " "));
/** The site's own spelling of a phase or a type ("Seaville" -> "Seaville Phase"); as written when it has no such one. */
export function onSite(value: string, list: string[]): string {
  if (!value) return "";
  const same = list.find((item) => key(item) === key(value));
  if (same) return same;
  const wanted = short(value), close = wanted.length < 3 ? [] : [...new Set(list.filter((item) => short(item) === wanted))];
  return close.length === 1 ? close[0] : value;
}

export function entriesOf(plans: Plan[], places: Place[], day: string, today: string, siteOf: (project: string) => Site = () => ({ phases: [], types: [] }), own: (project: string, phase: string) => string = () => ""): { entries: Entry[]; held: string[] } {
  const entries: Entry[] = [], held: string[] = [];
  for (const plan of plans.filter((item) => !item.cash)) {
    const no = (why: string) => held.push(`plan: ${why} (${plan.quote.slice(0, 60)})`);
    // Not among the projects the message was linked to, but it is one of the same developer's on the site, by its full name.
    const project = placeOf(plan.project, places) || (plan.project ? own("", plan.project) : "");
    if (!project) { no(`project not sure: ${plan.project}`); continue; }
    if (plan.discount && !plan.exact) { no("how much the discount is, is not said"); continue; }
    if (plan.discount && !(plan.discount >= 1 && plan.discount <= 75 && new RegExp(`(?<![\\d.])${String(plan.discount).replace(".", "\\.")}(?![\\d]|\\.\\d)`).test(latin(plan.quote)))) { no(`${plan.discount}% is not in the words`); continue; }
    const more = plan.more > 0 && !(plan.years > 0) ? plan.more : 0;
    if (more && !(Number.isInteger(more * 2) && more <= 5)) { no("the added years are not clear"); continue; }
    const steps = more ? [] : stepsOf(plan);
    if (typeof steps === "string") { no(steps); continue; }
    const note = plan.condition.replace(TIMED, " ").replace(/\s+/g, " ").trim();
    // The payment of one listed unit is on that unit already: the project's other units do not say it.
    if (/\d\s*(?:متر|م²|م2|sqm|m²)|مساحة\s*\d|(?:وحدة|محل|شقة)\s+رقم/i.test(latin(note))) { no(`one unit's own payment: ${note}`); continue; }
    const kind: Kind = plan.kind === "offer" || plan.until || more || plan.condition.search(TIMED) >= 0 ? "offer" : plan.discount ? "option" : note ? "condition" : "plan";
    const open = kind === "offer" && !plan.until, until = kind !== "offer" ? "" : plan.until || addDays(day, OPEN_DAYS);
    if (until && until < today) { no("ended"); continue; }
    // A phase that has a page of its own (D2N in a message about Sarai) is written there and nowhere else.
    const site = siteOf(project), named = onSite(plan.phase, site.phases), moved = named && !site.phases.includes(named) ? own(project, named) : "";
    const entry: Entry = { project: moved || project, phase: moved ? "" : named, types: [...new Set(plan.types.map((type) => onSite(type, site.types)))].sort(), kind, discount: plan.discount, years: more ? 0 : plan.years, more, steps, until, open, note, quote: plan.quote };
    if (!entries.some((other) => place(other) === place(entry) && shape(other) === shape(entry) && other.discount === entry.discount && other.kind === entry.kind && other.note === entry.note)) entries.push(entry);
  }
  // Two discounts for the very same payments: the message contradicts itself, so neither is written.
  const clash = entries.filter((entry) => entries.some((other) => other !== entry && place(other) === place(entry) && shape(other) === shape(entry) && other.kind === entry.kind && other.note === entry.note));
  for (const entry of clash) held.push(`plan: two versions of the same payments (${entry.quote.slice(0, 60)})`);
  return { entries: entries.filter((entry) => !clash.includes(entry)), held };
}

const types = (list: string[]) => [...new Set(list.map(key))].sort().join("+");
export const place = (at: { project?: string; phase: string; types: string[] }) => `${at.project ?? ""}|${key(at.phase)}|${types(at.types)}`;
const here = (at: { phase: string; types: string[] }) => place({ phase: at.phase, types: at.types });
const shape = (plan: { years: number; more?: number; steps: Steps }) => `${plan.more ? `+${plan.more}` : plan.years}|${plan.steps.filter((step) => step.timing !== "installments").map((step) => `${step.pct}@${step.timing}${step.after_months ?? ""}`).join("+")}`;
const round = (value: number) => Math.round(value * 1000) / 1000;
const booking = (steps: Steps) => steps.find((step) => step.timing === "booking")?.pct ?? 0;
const early = (steps: Steps) => steps.filter((step) => step.timing === "booking" || (step.timing === "after_months" && step.after_months! <= 6)).reduce((sum, step) => round(sum + step.pct), 0);

/** The message says the plan we have, in the same words or in fewer ("10% على 15 سنة" for 5% + 5% after 3 months): the fuller one stays. */
export const sameAs = (said: { years: number; steps: Steps }, kept: { years: number; steps: Steps }) =>
  said.years === kept.years && said.steps.length <= kept.steps.length && [booking(kept.steps), early(kept.steps)].includes(booking(said.steps));

const isNewer = (message: { id: number; at: string }, plan: Known) => (plan.log ? message.id > plan.log : Date.parse(message.at) > Date.parse(plan.at));

/** The project's own plans of one place, all that the message gives together: which are new, and which they take the place of. */
export function decidePlans(list: Entry[], known: Known[], message: { id: number; at: string }): { add: Entry[]; replaces: number[]; why: string } {
  const own = known.filter((plan) => plan.kind === "base" && !plan.discount && !plan.note && here(plan) === here(list[0]));
  const add = list.filter((entry) => !own.some((plan) => sameAs(entry, plan)));
  if (!add.length) return { add, replaces: [], why: "already written" };
  if (own.some((plan) => !isNewer(message, plan))) return { add: [], replaces: [], why: "a newer message is written" };
  return { add, replaces: own.filter((plan) => !list.some((entry) => sameAs(entry, plan))).map((plan) => plan.id), why: "" };
}

/** An offer, a choice or a plan with a condition, given everything confirmed for the project. */
export function decide(entry: Entry, known: Known[], message: { id: number; at: string }, today: string): Decision {
  let years = entry.years;
  if (entry.more) {
    const covers = (plan: Known) => (!plan.phase || key(plan.phase) === key(entry.phase))
      && (!plan.types.length || (entry.types.length > 0 && entry.types.every((type) => plan.types.some((other) => key(other) === key(type)))));
    const own = known.filter((plan) => plan.kind === "base" && !plan.discount && !plan.note && covers(plan));
    const score = (plan: Known) => (plan.phase ? 2 : 0) + (plan.types.length ? 1 : 0), top = Math.max(...own.map(score)), base = own.filter((plan) => score(plan) === top);
    if (base.length !== 1) return { do: "no", why: base.length ? "years added to which of its plans?" : "years added to a plan that is not known" };
    years = base[0].years + entry.more;
    if (base[0].stages && !known.some((plan) => plan.kind === "offer" && plan.until >= today && here(plan) === here(entry) && plan.years === years)) return { do: "no", why: "the project's plan is in stages: the offer needs its own schedule" };
  }
  const beside = known.filter((plan) => here(plan) === here(entry) && (entry.kind === "offer" ? plan.kind === "offer" && plan.until >= today
    : plan.kind === "base" && (entry.kind === "option" ? plan.discount > 0 : !plan.discount && Boolean(plan.note)))
    && (entry.kind === "condition" ? key(plan.note) === key(sayNote(entry.note)) : plan.years === years && (entry.more > 0 || shape(plan) === shape(entry))));
  if (!beside.length) return { do: "add", years, replaces: [] };
  if (entry.kind === "condition") {
    if (beside.some((plan) => sameAs(entry, plan))) return { do: "no", why: "already written" };
  } else {
    const twin = beside.find((plan) => plan.discount === entry.discount);
    if (twin) {
      // A last day that was given is never lost to a message that gives none.
      if (entry.kind !== "offer" || (twin.until === entry.until && twin.open === entry.open) || (entry.open && !twin.open)) return { do: "no", why: "already written" };
      if (!isNewer(message, twin)) return { do: "no", why: "a newer message is written" };
      return twin.open === entry.open ? { do: "until", plan: twin.id, before: twin.until } : { do: "add", years, replaces: [twin.id] };
    }
  }
  if (beside.some((plan) => !isNewer(message, plan))) return { do: "no", why: "a newer message is written" };
  return { do: "add", years, replaces: beside.map((plan) => plan.id) };
}

/** The line the second reading checks. */
export function entryLine(name: string, entry: Entry): string {
  const where = entry.types.length || entry.phase ? ` (only ${[...entry.types, entry.phase].filter(Boolean).join(", ")})` : " (the whole project)";
  const what = entry.more ? `${entry.more} more year${entry.more === 1 ? "" : "s"} of installments on top of the project's own plan`
    : `${entry.steps.map((step) => `${step.pct}% ${step.timing === "after_months" ? `after ${step.after_months} months` : step.timing}`).join(" + ")} over ${entry.years} years`;
  const kind = entry.kind === "offer" ? (entry.open ? "OFFER, limited in time: " : `OFFER, last day ${entry.until}: `) : entry.kind === "option" ? "CHOICE: " : "";
  return `${name}${where}: ${kind}${what}${entry.discount ? ` with a ${entry.discount}% discount` : ""}${entry.note ? ` [condition: ${entry.note}]` : ""}`;
}

/** The condition as the plan says it: "، وده على وحدات الاستلام الفوري". */
export function sayNote(value: string): string {
  const note = value.replace(/^و\s*(?=مع|على|ل|في|شامل)/, "");
  return !note ? "" : /^(?:معا|شامل)/.test(note) ? note : /^(?:على|لل|ل|في|مع|عند|من|لو)/.test(note) ? `ده ${note}` : `الشرط: ${note}`;
}

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const sayDay = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1] ?? ""}`;
/** The same for Ahmed, without the project's name. */
export function sayEntry(entry: Entry): string {
  const where = scopeWords({ phase: entry.phase, types: entry.types });
  const head = entry.kind === "offer" ? (entry.open ? "عرض لفترة محدودة: " : `عرض لحد ${sayDay(entry.until)}: `) : "";
  return `${head}${entry.more ? `${sayYears(entry.more)} زيادة في التقسيط` : sayPlan({ years: entry.years, steps: entry.steps })}${entry.discount ? ` بخصم ${entry.discount}%` : ""}${entry.note ? ` ${entry.note}` : ""}${where ? ` (${where})` : ""}`;
}
