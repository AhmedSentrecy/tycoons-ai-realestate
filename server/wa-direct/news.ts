// The news of the developers' groups sorts itself (Ahmed, 1 Jan 2027: "اخبار الجروبات ... بيفضلوا واقفين و بيعطلوا").
// Until now every offer and launch waited for his "أنزّله"; a question he did not answer closed, and its news waited for ever.
// His rules (plan/BRAIN_MAP.md section 4): what is new goes in at once, the newest wins and the old one is kept, what is not
// clear is asked, and he is told in the morning. This file does that with plain rules. No AI in these rules: the payment
// drawer (payments.ts) has already read every offer twice, and what it was not sure of is never published.
//   publish  an offer or a launch goes on the project's page (project_offers), one per subject: cashback never hides a discount.
//   fact     construction progress or a ministerial decision becomes a sales fact (the table's own trigger writes it).
//   close    what has ended, what is on the site already, and what nobody answered for three weeks.
//   prices   prices went up and no new list came: one question to that developer is drafted. It goes out only by Ahmed's yes.
//   ask      what these rules cannot settle gets a second look (look.ts): Claude reads the message, its group and his earlier
//            decisions. Only what is still not clear stays for the morning message.
// Payment plans and cash discounts belong to payments.ts. Nothing here touches a unit, its price, or a developer's group.
// Setting wa_news_auto: "on"; anything else = off. What was done is one row in wa_news_log, and "رجّعها" takes it back.
import { askAhmed, fill, type DeskDeps } from "./desk.ts";
import { checkLook, LOOK_SCHEMA, LOOK_SYSTEM, lookPrompt, phaseOf, type Candidate } from "./look.ts";

type Json = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
const oneLine = (value: unknown) => text(value).replace(/\s+/g, " ");
const latin = (value: unknown) => oneLine(value).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٪/g, "%").replace(/٫/g, ".");
const DAY = 86_400_000;
export const cairoDay = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const plus = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** News older than this changes nothing any more: units and plans came after it. */
export const OLD_DAYS = 21;
/** A raise is still worth a question this long after it was announced. */
const RAISE_DAYS = 45;
/** An offer with no last day leaves the site this long after the last message that said it; "for a limited time" sooner. Only offers this file published. */
export const SHELF_DAYS = 30, LIMITED_DAYS = 14;
const LIMITED = /محدود|\blimited\b/i;
const PER_RUN = 20;
/** Questions about prices that wait for his "ابعت" at the same time. More would only stand there. */
const PRICE_ASKS = 3;

export type NewsRow = {
  id: number; message_log_id: number; message_date: string; project_id: string; project_name: string; developer: string; update_type: string;
  headline_ar: string; summary_ar: string; details: string; valid_until: string;
};
export type Live = { id: number; project_id: string; kind: string; title_ar: string; body_ar: string; valid_until: string; at: string; manual: boolean };
/** What the payment drawer made of the same message. */
export type Read = { state: string; held: string[] };
export type Context = { now: Date; live: Live[]; reads: Map<number, Read>; /** Last time a price of the project was written, by project. */ priced: Map<string, string>; /** What he took back in the last month: never published again without him. */ undone: { project_id: string; line: string }[]; /** What the second look said, by news. */ looked: Map<number, { said: "publish" | "drop" | "ask" | "new" | "looking"; reason: string; /** When it was read. */ at: string; /** The first reader's own words, before Claude's took their place. */ was: string }> };
export type Verdict =
  | { do: "publish"; title: string; body: string; until: string; shelf: string; replaces: number[] }
  | { do: "fact" }
  | { do: "prices"; from: string }
  | { do: "close"; why: "ended" | "old" | "same" | "older" | "not_for_site"; /** The live offer that says it already, and the day it now stays until. */ offer?: number; shelf?: string }
  | { do: "wait"; why: string }
  | { do: "ask"; why: string };

// ---------- the last day ----------
const MONTHS: [RegExp, number][] = [
  [/يناير|\bjan(?:uary)?\b/i, 1], [/فبراير|\bfeb(?:ruary)?\b/i, 2], [/مارس|\bmar(?:ch)?\b/i, 3], [/[أاإ]بريل|\bapr(?:il)?\b/i, 4], [/مايو|\bmay\b/i, 5], [/يونيو|يونيه|\bjune?\b/i, 6],
  [/يوليو|يوليه|\bjuly?\b/i, 7], [/[أاإ]غسطس|\baug(?:ust)?\b/i, 8], [/سبتمبر|\bsep(?:t(?:ember)?)?\b/i, 9], [/[أاإ]كتوبر|\boct(?:ober)?\b/i, 10], [/نوفمبر|\bnov(?:ember)?\b/i, 11], [/ديسمبر|\bdec(?:ember)?\b/i, 12],
];
const NAMES = MONTHS.map(([name]) => name.source).join("|");
const lastOf = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
const monthOf = (word: string) => MONTHS.find(([name]) => name.test(word))?.[1] ?? 0;
/** The year a month without a year means: an offer of September read in December is over, not nine months ahead. */
const yearFor = (month: number, said: string) => {
  const year = Number(said.slice(0, 4)), now = Number(said.slice(5, 7)), ahead = (month - now + 12) % 12;
  return ahead <= 6 ? (month >= now ? year : year + 1) : (month <= now ? year : year - 1);
};
/** Words that say there is a last day. When they are there and no day could be read, he is asked. */
const ENDS = /لحد|لغاية|حتى|تنتهي|ينتهي|بتنتهي|بينتهي|تخلص|[أآا]خر\s+(?:يوم|أيام|ايام|فرصة)|\bends?\b|\buntil\b|\btill\b|last\s+(?:day|chance)|ساع[ةه]|أسبوع|اسبوع|النهارد[ةه]|بكر[ةه]|غد(?:اً|ا|ًا)?(?!\p{L})|\btoday\b|\btomorrow\b/iu;
const NOT_A_DAY = String.raw`(?!\s*(?:سن|%|شهر|شهور|قسط|year|month))`;
const UNTIL = String.raw`(?:لحد|لغاية|حتى|قبل|تنتهي|ينتهي|بتنتهي|بينتهي|تخلص|بتخلص|آخر\s+يوم|ends?(?:\s+on)?|until|till|before|valid\s+(?:to|until)|extended\s+until)`;

/** The last day the message itself gives for its news, or "". said = the day it was sent. */
export function endOf(row: Pick<NewsRow, "valid_until" | "headline_ar" | "summary_ar" | "details">, said: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text(row.valid_until))) return text(row.valid_until);
  // A handover has its own dates.
  const all = latin(`${row.headline_ar} . ${row.summary_ar} . ${row.details}`).replace(/(?:ال)?(?:استلام|تسليم|deliver\w*|handover)[^.،]{0,60}/gi, " ");
  const ends: string[] = [];
  for (const match of all.matchAll(new RegExp(`${UNTIL}[^\\d.]{0,30}?(\\d{1,2})\\s*[/-]\\s*(\\d{1,2})(?:\\s*[/-]\\s*(20\\d\\d))?(?![\\d%])${NOT_A_DAY}`, "gi"))) {
    const day = Number(match[1]), month = Number(match[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) ends.push(`${match[3] || yearFor(month, said)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  for (const match of all.matchAll(new RegExp(`${UNTIL}[^\\d.]{0,30}?(\\d{1,2})(?:st|nd|rd|th)?\\s*(${NAMES})(?:\\s*(20\\d\\d))?`, "gi"))) {
    const month = monthOf(match[2]);
    ends.push(`${match[3] || yearFor(month, said)}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}`);
  }
  for (const match of all.matchAll(new RegExp(`${UNTIL}[^\\d.]{0,30}?(${NAMES})\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s*(20\\d\\d))?`, "gi"))) {
    const month = monthOf(match[1]);
    ends.push(`${match[3] || yearFor(month, said)}-${String(month).padStart(2, "0")}-${match[2].padStart(2, "0")}`);
  }
  const close = new RegExp(`(?:نهاية|[أآا]خر|end\\s+of)\\s+(?:شهر\\s+)?(${NAMES})(?:\\s*(20\\d\\d))?`, "i").exec(all);
  if (close) ends.push(lastOf(Number(close[2]) || yearFor(monthOf(close[1]), said), monthOf(close[1])));
  // «عرض سبتمبر وأكتوبر», «December offer»: over with its last month.
  const named = new RegExp(`(?:عرض|عروض|خصم|خصومات)\\s+(?:شهر\\s+)?((?:${NAMES})(?:\\s*و\\s*(?:${NAMES}))?)|((?:${NAMES}))\\s+(?:special\\s+)?offers?`, "i").exec(all);
  if (named) { const words = (named[1] || named[2]).split(/\s+و\s*/), month = monthOf(words.at(-1)!); ends.push(lastOf(yearFor(month, said), month)); }
  if (/(?:نهاية|[أآا]خر)\s+الشهر|end of (?:the|this) month/i.test(all)) ends.push(lastOf(Number(said.slice(0, 4)), Number(said.slice(5, 7))));
  if (/(?:نهاية|[أآا]خر)\s+(?:السنة|السنه|العام)|end of (?:the|this) year|year[- ]end/i.test(all)) ends.push(`${said.slice(0, 4)}-12-31`);
  const days = /(?:لمدة|لفترة)\s+(\d{1,2})\s+(?:أيام|ايام|يوم)|(\d{1,2})[- ]day\b/i.exec(all);
  if (days) ends.push(plus(said, Number(days[1] || days[2])));
  // Two last days in one message: the first of them, so that nothing is said a day too long.
  // Unless it says that the day was moved: then the last of them.
  const real = ends.filter((day) => !Number.isNaN(Date.parse(day))).sort();
  return (/تمديد|اتمد|متمد|مد(?:ينا|نا)|extend/i.test(all) ? real.at(-1) : real[0]) ?? "";
}

/** The day a price rise starts, as written ("from 1 January", "ابتداءً من يناير 2027"), or "". */
export function startOf(row: Pick<NewsRow, "headline_ar" | "summary_ar" | "details">, said: string): string {
  const all = latin(`${row.headline_ar} . ${row.summary_ar} . ${row.details}`);
  const exact = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s*(${NAMES})(?:\\s*(20\\d\\d))?|(${NAMES})\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:,?\\s*(20\\d\\d))?`, "i").exec(all);
  if (exact) {
    const month = monthOf(exact[2] || exact[4]), day = exact[1] || exact[5];
    return `${exact[3] || exact[6] || yearFor(month, said)}-${String(month).padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  if (/(?:أول|اول|بداية)\s+(?:السنة|السنه|العام)|start of the (?:new )?year|new year/i.test(all)) return `${Number(said.slice(0, 4)) + (Number(said.slice(5, 7)) > 1 ? 1 : 0)}-01-01`;
  const close = new RegExp(`(?:نهاية|[أآا]خر|end\\s+of)\\s+(?:شهر\\s+)?(${NAMES})`, "i").exec(all);
  if (close) return lastOf(yearFor(monthOf(close[1]), said), monthOf(close[1]));
  const month = new RegExp(`(${NAMES})(?:\\s*(20\\d\\d))?`, "i").exec(all);
  return month ? `${month[2] || yearFor(monthOf(month[1]), said)}-${String(monthOf(month[1])).padStart(2, "0")}-01` : "";
}

// ---------- the words ----------
// A cash discount is never published (22 Dec 2026). Same words as _cash-discount.cjs; here a part that says cash simply goes.
const CASH = /كاش(?!\s*باك)|\bcash\b(?![\s-]*back)|نقد(?:ي|ً|ا)|(?:الدفع|السداد|دفع|سداد)\s+(?:ال)?(?:فوري|كامل|100)|full payment/i;
/** Never for a client: what brokers get, and somebody's number. */
const PRIVATE = /عمول|كومي?شن|commission|بروكر|\bbroker|حافز|حوافز|incentive|\bbonus|بونص|سماسر|وسيط|(?:\+?\d[\s.-]?){9,}/i;
const SOLD = /sold\s*out|نفاد|نفد|نفذت|(?:تم|اتباع|اتباعت)\s*(?:بيع)?\s*كل|كامل العدد/i;
/** A part of a sentence that limits an offer. Lost, the offer says more than the developer did. */
const CONDITION = /خطة|خطط|مقدم|تقسيط|سنين|سنة|سنوات|بشرط|شرط|لمن|عند|فقط|بس(?!\p{L})|مرحلة|على (?:ال)?(?:شقق|فيلات|فلل|تاون|توين|محلات|مكاتب|عيادات|شاليهات)/u;
/** The reader speaking about the message, not about the project. */
const ABOUT_MESSAGE = /الرسالة|الرساله|الصورة|الصوره|الإعلان|الاعلان المرفق|(?:مش|غير|لم|ومفيش|مفيش)\s*(?:مذكور|محدد|معلن|تُذكر|تذكر|تاريخ)|عند المسوق|مرفق|\[|\]|\bstated\b/i;
const ARABIC = /[\u0621-\u064a]{3,}/;
const TERMS = /\d|هدي[ةه]|مجان|كاش\s*باك|سن[ةه] (?:زيادة|إضافية)|أثاث|سبيكة/;

/** "… مع مقدم 10% ومفيش تاريخ انتهاء مذكور": the remark goes, the condition before it stays. */
const withoutRemark = (part: string) => {
  const at = part.search(/\s*[،,]?\s*(?:و(?:ال|لم|مفيش|مش|غير)?\S*\s+)?(?:(?:مفيش|لم|غير|مش)\s+)?(?:تاريخ انتهاء|(?:ال)?(?:مدة|شروط|تفاصيل))[^.]*(?:مذكور|محدد|معلن|تُذكر|تذكر|المسوق)\S*\s*\.?$/);
  const rest = at > 15 ? part.slice(0, at).replace(/[،,\s]+$/, "") : part.replace(/\s+حسب (?:الرسالة|الصورة|الإعلان)\.?$/, "");
  return rest === part ? part : `${rest}.`;
};

/** What may be shown of a text: whole sentences, without the reader's own remarks, English leftovers or a cash discount. */
export function clean(value: unknown, max: number): string {
  const kept = oneLine(text(value).replace(/[{}]/g, " ")).split(/(?<=[.؟!])\s+(?=\S)|\s*[؛|]\s*/).map(withoutRemark).filter((part) => ARABIC.test(part) && !ABOUT_MESSAGE.test(part) && !CASH.test(part) && !PRIVATE.test(latin(part)));
  const all = oneLine(kept.join(" "));
  return all.length <= max ? all : `${all.slice(0, max).replace(/\s+\S*$/, "").replace(/[،,\s]+$/, "")}…`;
}

/** A sum of money goes stale with the next price list, and a plan has its own place: neither stays in the lines under a title. */
const MONEY = /مليون|(?<!\p{L})(?:ألف|الف|آلاف)(?!\p{L})|جنيه|\d{1,3}(?:,\d{3})+|سعر المتر/u, PLAN = /مقدم|تقسيط|[أا]قساط|قسط/;
const withoutMoney = (body: string, kind: string) => body.split(/(?<=[.؟!])\s+/).filter((part) => !MONEY.test(latin(part)) && !(kind === "launch" && PLAN.test(part))).join(" ");

/** What an offer is about. News about one subject never takes the place of news about another. */
export function subjectOf(kind: string, title: string): string {
  if (kind !== "offer") return kind;
  const all = latin(title);
  if (/كاش\s*باك|cash\s*back/i.test(all)) return "cashback";
  if (CASH.test(all)) return "cash";
  if (/هدي[ةه]|مجان|أثاث|سبيكة|كلوب|جراج|باركينج/.test(all)) return "gift";
  if (/خصم|خصوم|%\s*off|discount/i.test(all)) return "discount";
  return "terms";
}
const numbersOf = (value: string) => [...new Set(latin(value).replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? [])].sort().join("_");

/** The same offer in other words: the same numbers, and most of the same words. */
function alike(a: string, b: string): boolean {
  const words = (value: string) => new Set(latin(value).replace(/^(?:عرض|طرح جديد):\s*/, "").replace(/[^\p{L}\p{N}%\s]/gu, " ").split(/\s+/).filter((word) => word.length > 2).map((word) => word.replace(/^(?:وال|بال|لل|ال|و|ب|ل)(?=\p{L}{3})/u, "")));
  const x = words(a), y = words(b), both = [...x].filter((word) => y.has(word)).length;
  return numbersOf(a) === numbersOf(b) && both / Math.max(1, Math.min(x.size, y.size)) >= 0.6;
}

/** What makes a plan more than a plan: nothing down, more years at the same price, rent. */
const GAIN = /(?:بدون|من غير|بلا) (?:أي )?(?:مقدم|زيادة|فوائد)|(?<!\d)0\s*%|نفس (?:ال)?سعر|بسعر (?:خطة )?(?:ال)?ـ?\s*\d+ سنين|[إا]يجار|عائد/;
/** One unit, or some units that are not said on the page: true for them, wrong for the project. */
const ONE_UNIT = /على (?:الوحدة|وحدة|شقة|فيلا|محل|شاليه)(?!\p{L})|(?:الوحدات?|الفيلات?) المذكور|وحدات مؤهلة|\bunit\s+[A-Z]?-?\d|بدل\s+\d[\d.,]*\s*(?:مليون|ألف)/u;
/** "Selected units", and nobody says which. */
const SOME_UNITS = /(?:وحدات|شقق|مساحات) (?:مختارة|محددة|معينة)|selected units/i;
const DOUBT = /second reading|not sure|one unit|would show|is not in the words|how much the discount/i;
const STOPPED = /(?:إنهاء|انهاء|إلغاء|الغاء|إيقاف|ايقاف|وقف)\s|متوقف|موقوف|\bon hold\b|\bends? the\b|\bcancel/i;
const OPENS = /إطلاق|اطلاق|طرح|فتح|إصدار|اصدار|بدء البيع|بدأ|launch|release/i, RAISE = /زياد|هتزيد|هيزيد|ارتفاع|increase|raise|will rise/i;
const PROGRESS = /إنشاء|انشاء|التنفيذ|تنفيذ|أعمال|قرار(?:ه)? (?:ال)?وزاري|القرار الوزاري|construction|ministerial/i;

// ---------- one piece of news ----------
export function judge(row: NewsRow, context: Context): Verdict {
  if (!Number.isFinite(Date.parse(row.message_date))) return { do: "ask", why: "no_date" };
  const today = cairoDay(context.now), said = cairoDay(new Date(row.message_date)), type = row.update_type;
  const second = context.looked.get(row.id), look = second?.said, clear = look === "publish";
  const age = (Date.parse(today) - Date.parse(said)) / DAY, until = endOf(row, said);
  const all = `${row.headline_ar} ${row.summary_ar} ${row.details}`;
  if (type === "price_change") {
    if (age > RAISE_DAYS) return { do: "close", why: "old" };
    if (!RAISE.test(all)) return age > OLD_DAYS ? { do: "close", why: "old" } : { do: "ask", why: "other" };
    // Nothing to ask before the day, and a list that came since answers it.
    const from = startOf(row, said) || (until ? plus(until, 1) : said);
    if (from > today) return { do: "wait", why: "not_yet" };
    const priced = context.priced.get(row.project_id) ?? "";
    return priced && cairoDay(new Date(priced)) >= from ? { do: "close", why: "same" } : { do: "prices", from };
  }
  if (age > OLD_DAYS) return { do: "close", why: "old" };
  // "The discount is over" matters while something like it is on the page.
  if (STOPPED.test(all) && (type !== "launch" && type !== "offer" || context.live.some((offer) => offer.project_id === row.project_id && offer.kind === "offer" && (!offer.valid_until || offer.valid_until >= today)))) return row.project_id ? { do: "ask", why: "stopped" } : { do: "ask", why: "project" };
  if (until && until < today) return { do: "close", why: "ended" };
  if (look === "drop") return { do: "close", why: "not_for_site" };
  if (!row.project_id) return { do: "ask", why: "project" };
  if (STOPPED.test(all)) return { do: "ask", why: "stopped" };
  if (type === "other") return PROGRESS.test(all) && ARABIC.test(row.headline_ar) ? { do: "fact" } : { do: "ask", why: "other" };
  if (type !== "offer" && type !== "launch") return { do: "wait", why: "not_ours" };

  const read = context.reads.get(row.message_log_id);
  if (type === "offer" && read?.held.some((why) => /^(?:plan|cash): ended/.test(why)) && !read.held.some((why) => DOUBT.test(why))) return { do: "close", why: "ended" };
  if (type === "offer" && !clear) {
    // The drawer reads inside the day's budget: its turn comes, or the news grows old.
    if (!read || read.state === "reading") return { do: "wait", why: "not_read_yet" };
    if (read.state === "error" || read.held.some((why) => DOUBT.test(why))) return { do: "ask", why: "payment_doubt" };
  }
  if (CASH.test(row.headline_ar)) return { do: "wait", why: "cash" };
  if (SOLD.test(all)) return { do: "ask", why: "sold" };
  if (PRIVATE.test(latin(row.headline_ar))) return { do: "ask", why: "words" };
  const title = clean(row.headline_ar, 200), body = withoutMoney(clean(row.summary_ar, 600), type);
  // What is new today is not new three weeks later, and a limited offer is soon over.
  const limited = LIMITED.test(latin(all)), stays = plus(said, type === "offer" && !limited ? SHELF_DAYS : type === "launch" && !MONEY.test(latin(title)) ? SHELF_DAYS : LIMITED_DAYS);
  if (type === "launch" ? age > LIMITED_DAYS : !until && stays < today) return { do: "close", why: "old" };
  if (type === "offer") {
    // Its number may be the cash number, said in the lines below.
    // After the second look the words are Claude's, so they are held to what the first reader wrote.
    const source = clear ? `${second!.was} . ${row.details}` : `${row.summary_ar} . ${row.details}`;
    if (CASH.test(source) && !/كاش\s*باك/.test(row.headline_ar)) {
      const cash = new Set(latin(source).split(/[.،,؛]\s|\s(?=و(?:خصم|مقدم))/).filter((part) => CASH.test(part)).flatMap((part) => part.match(/\d+(?:\.\d+)?(?=\s*%)/g) ?? []));
      const mine = latin(clear ? `${title} ${body}` : title).match(/\d+(?:\.\d+)?(?=\s*%)/g) ?? [];
      if (!clear && (!mine.length || !cash.size) || mine.some((number) => cash.has(number))) return { do: "ask", why: "cash_words" };
    }
    // A condition that the clean words no longer say.
    const shown = `${title} ${body}`, lost = oneLine(row.summary_ar).split(/(?<=[.؟!])\s+/).filter((part) => CONDITION.test(part) && !CASH.test(part) && !shown.includes(withoutRemark(part).slice(0, 40)));
    if (!body && (lost.length || clear && CONDITION.test(row.summary_ar) && !CONDITION.test(title))) return { do: "ask", why: "condition" };
    if (!until && !clear && ENDS.test(latin(all).replace(/(?:حتى|لحد|لغاية)\s+(?:\d+(?:\.\d+)?\s*(?:%|سن|قسط)|\d+(?:\s*-\s*\d+)?\s*(?:سن|%))/g, " ").replace(/(?:مفيش|غير|لم)[^.]{0,30}انتهاء[^.]*/g, " ").replace(/\bends?(?:ing)? (?:date|with no)[^.]*|no end date[^.]*/gi, " "))) return { do: "ask", why: "last_day" };
  }
  if (title.length < 8 || (type === "offer" && !clear && !TERMS.test(latin(title)))) return { do: "ask", why: "words" };
  if (!clear && (ONE_UNIT.test(latin(all)) || SOME_UNITS.test(all))) return { do: "ask", why: "one_unit" };
  const subject = subjectOf(type, title);
  // Only a down payment and years: that is a plan, and plans have one place.
  if (subject === "terms" && (!clear || PLAN.test(title) && !GAIN.test(title))) return { do: "wait", why: "plan" };
  // He put every launch that named its starting price on the site (13 of 13), so that is no question; an offer's sum is read again.
  if (type === "offer" && MONEY.test(latin(title).replace(/خصم\s+\d[\d.,]*\s*(?:ألف|الف|مليون)(?:\s+جنيه)?/g, " ")) && subject !== "cashback") return { do: "ask", why: "price_in_title" };
  if (type === "launch" && !clear && (!OPENS.test(title) || /مقدم\s*\d|تقسيط/.test(latin(title)) || new RegExp(NAMES, "i").test(title))) return { do: "ask", why: "words" };

  const there = context.live.filter((offer) => offer.project_id === row.project_id && offer.kind === type && (!offer.valid_until || offer.valid_until >= today));
  const same = there.find((offer) => alike(offer.title_ar, title) && subjectOf(type, offer.title_ar) === subject);
  // The same words with another last day are news: the page gets the new day.
  if (same && (until || "") === (same.valid_until || "")) return Date.parse(same.at) > Date.parse(row.message_date) || same.id > 0 ? { do: "close", why: "same", offer: same.id, shelf: stays } : { do: "wait", why: "its_newer_first" };
  const mine = there.filter((offer) => subjectOf(type, offer.title_ar) === subject);
  if (mine.some((offer) => Date.parse(offer.at) > Date.parse(row.message_date))) return mine.some((offer) => offer.id > 0 && Date.parse(offer.at) > Date.parse(row.message_date)) ? { do: "close", why: "older" } : { do: "wait", why: "its_newer_first" };
  if (context.undone.some((old) => old.project_id === row.project_id && alike(old.line, title))) return { do: "ask", why: "taken_back" };
  // What a person wrote with more care than one line (a launch with its own block) is his to change.
  if (mine.some((offer) => offer.manual)) return { do: "ask", why: "by_hand" };
  return { do: "publish", title, body: body === title ? "" : body, until, shelf: until ? "" : stays, replaces: mine.map((offer) => offer.id) };
}

// ---------- the run ----------
export type NewsDeps = {
  desk: DeskDeps; /** wa_news_auto */ mode: string;
  /** The second look: Claude with the message and its picture (the payment drawer's way of asking). Missing = he is asked as before. */
  look?: (message: Json, prompt: string, ask: { system: string; schema: unknown }) => Promise<Json>;
  /** Is there room in the day's budget? */
  room?: () => Promise<boolean>;
};
/** What a second look may settle. What is stopped, sold out, taken back or written by hand is his. */
const LOOKS = ["project", "words", "condition", "last_day", "one_unit", "cash_words", "payment_doubt", "price_in_title"];
const LOOKS_PER_RUN = 3, LOOKS_PER_DAY = 10, LOOK_DAYS = 14;
export type Done = { id: number; project: string; verdict: Verdict };
type Db = DeskDeps["db"];

async function rows(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Json[]> {
  const { data, error } = await query;
  if (error) throw new Error(`news_${error.message}`);
  return (data ?? []) as Json[];
}
const chunks = <T>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

async function pending(db: Db): Promise<NewsRow[]> {
  const out: Json[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await rows(db.from("wa_project_updates").select("id,message_log_id,message_date,project_id,project_name,developer,update_type,headline_ar,summary_ar,details,valid_until").eq("status", "pending").order("message_date", { ascending: false }).order("id", { ascending: false }).range(from, from + 999));
    out.push(...page);
    if (page.length < 1000) break;
  }
  return out.map((row) => ({ ...Object.fromEntries(Object.entries(row).map(([name, value]) => [name, text(value)])), id: Number(row.id), message_log_id: Number(row.message_log_id) }) as unknown as NewsRow);
}

/** The news that really needs him, with what is not clear about it. What waits for its second look is not asked yet. */
export function needsHim(plan: { row: NewsRow; verdict: Verdict }[], context: Context): Map<number, string> {
  const out = new Map<number, string>();
  for (const { row, verdict } of plan) {
    if (verdict.do !== "ask") continue;
    const look = context.looked.get(row.id);
    const since = (at: string) => context.now.getTime() - Date.parse(at);
    // Its second look comes in minutes. Two days without one (no budget, a pause, no credit) and he is asked all the same.
    if (!look && LOOKS.includes(verdict.why) && ["offer", "launch"].includes(row.update_type) && since(row.message_date) < 2 * DAY) continue;
    if (look?.said === "looking" && since(look.at) < 10 * 60_000) continue;
    out.set(row.id, look?.said === "ask" ? look.reason : verdict.why === "stopped" ? "المطور وقّف بيعه" : verdict.why === "sold" ? "مكتوب إنه خلص" : verdict.why === "taken_back" ? "رجّعته قبل كده" : "");
  }
  return out;
}

/** What would happen to everything that waits. Writes nothing. */
export async function planNews(db: Db, now: Date): Promise<{ plan: { row: NewsRow; verdict: Verdict }[]; names: Map<string, string>; context: Context }> {
  const list = await pending(db), ids = [...new Set(list.map((row) => row.project_id).filter(Boolean))], logs = [...new Set(list.map((row) => row.message_log_id))];
  const raised = [...new Set(list.filter((row) => row.update_type === "price_change" && row.project_id).map((row) => row.project_id))];
  const [projects, offers, reads, units, undone, looks] = await Promise.all([
    Promise.all(chunks(ids, 100).map((part) => rows(db.from("projects").select("id,name").in("id", part)))).then((all) => all.flat()),
    Promise.all(chunks(ids, 100).map((part) => rows(db.from("project_offers").select("id,project_id,kind,title_ar,body_ar,valid_until,created_at,created_by,update_id,details").eq("active", true).in("project_id", part)))).then((all) => all.flat()),
    Promise.all(chunks(logs, 100).map((part) => rows(db.from("wa_payment_reads").select("message_log_id,state,held").in("message_log_id", part)))).then((all) => all.flat()),
    Promise.all(raised.map((id) => rows(db.from("units").select("project_id,last_updated_at").eq("project_id", id).not("last_updated_at", "is", null).order("last_updated_at", { ascending: false }).limit(1)))).then((all) => all.flat()),
    rows(db.from("wa_news_log").select("project_id,line").eq("action", "published").gte("undone_at", new Date(now.getTime() - SHELF_DAYS * DAY).toISOString()).limit(500)),
    Promise.all(chunks(list.map((row) => row.id), 100).map((part) => rows(db.from("wa_news_log").select("update_id,line,reason,before,created_at").eq("action", "looked").in("update_id", part)))).then((all) => all.flat()),
  ]);
  // An offer is as new as the message it came from, not as the day it was put on the site.
  const sources = offers.map((row) => Number(row.update_id)).filter((id) => id > 0);
  const dates = new Map((await Promise.all(chunks(sources, 100).map((part) => rows(db.from("wa_project_updates").select("id,message_date").in("id", part))))).flat().map((row) => [Number(row.id), text(row.message_date)]));
  const context: Context = {
    now,
    live: offers.map((row) => ({ id: Number(row.id), project_id: text(row.project_id), kind: text(row.kind), title_ar: text(row.title_ar), body_ar: text(row.body_ar), valid_until: text(row.valid_until).slice(0, 10), at: dates.get(Number(row.update_id)) || text(row.created_at), manual: Boolean(row.details) })),
    reads: new Map(reads.map((row) => [Number(row.message_log_id), { state: text(row.state), held: ((row.held as unknown[] | null) ?? []).map(text) }])),
    priced: new Map(units.map((row) => [text(row.project_id), text(row.last_updated_at)])),
    undone: undone.map((row) => ({ project_id: text(row.project_id), line: text(row.line) })),
    looked: new Map(looks.map((row) => [Number(row.update_id), { said: text(row.line) as "publish", reason: text(row.reason), at: text(row.created_at), was: [(row.before as Json | null)?.headline_ar, (row.before as Json | null)?.summary_ar].map(text).join(" . ") }])),
  };
  const plan: { row: NewsRow; verdict: Verdict }[] = [];
  // Newest first: what an older message says about the same subject meets the newer one here already.
  for (const row of list) {
    let verdict: Verdict;
    // One odd row never stops the others.
    try { verdict = judge(row, context); } catch (error) { console.error("admin news row", row.id, text((error as Error)?.message)); verdict = { do: "ask", why: "error" }; }
    plan.push({ row, verdict });
    if (verdict.do === "publish") {
      context.live = context.live.filter((offer) => !verdict.replaces.includes(offer.id));
      context.live.push({ id: -row.id, project_id: row.project_id, kind: row.update_type, title_ar: verdict.title, body_ar: verdict.body, valid_until: verdict.until, at: row.message_date, manual: false });
    }
  }
  return { plan, names: new Map(projects.map((row) => [text(row.id), text(row.name)])), context };
}

const log = (db: Db, row: Json) => rows(db.from("wa_news_log").insert(row).select("id"));
/** The news is taken before anything is done with it, so two runs at once never do it twice. */
async function take(db: Db, id: number, status: "applied" | "ignored", now: Date, more: Json = {}): Promise<boolean> {
  return (await rows(db.from("wa_project_updates").update({ status, decided_at: now.toISOString(), ...more }).eq("id", id).eq("status", "pending").select("id"))).length > 0;
}
const release = async (db: Db, row: NewsRow) => {
  await rows(db.from("wa_project_updates").update({ status: "pending", decided_at: null, summary_ar: row.summary_ar || null, valid_until: row.valid_until || null }).eq("id", row.id).select("id"));
  // The table's trigger wrote the fact when the news was taken.
  await rows(db.from("sales_facts").update({ status: "expired" }).eq("update_id", row.id).eq("status", "active").select("id"));
};

/** What the assistants say about an offer goes and comes back with it. */
async function facts(db: Db, offers: number[], from: string, to: string, now: string) {
  if (!offers.length) return;
  const ids = (await rows(db.from("project_offers").select("id,update_id").in("id", offers))).map((row) => Number(row.update_id)).filter((id) => id > 0);
  if (ids.length) await rows(db.from("sales_facts").update({ status: to, updated_at: now }).in("update_id", ids).eq("status", from).select("id"));
}

export async function sortNews(deps: NewsDeps): Promise<Record<string, number>> {
  const done: Record<string, number> = {};
  if (deps.mode !== "on") return done;
  const { desk } = deps, { db } = desk, now = desk.now ?? new Date(), count = (name: string) => { done[name] = (done[name] ?? 0) + 1; };
  // First, and on its own: what is past its day leaves the site whatever happens to the rest.
  await retire(db, now, count).catch((error) => { console.error("admin news retire", text((error as Error)?.message)); count("error"); });
  const { plan, names, context } = await planNews(db, now);
  if (deps.look) await lookAgain(deps, plan, context, count, now).catch((error) => { console.error("admin news look", text((error as Error)?.message)); count("error"); });
  let published = 0;
  const kept = new Set<string>();
  for (const { row, verdict } of plan) {
    if (verdict.do !== "publish" && verdict.do !== "fact") continue;
    if (published >= PER_RUN) break;
    const name = names.get(row.project_id);
    if (!name) continue;
    try {
      if (!(await take(db, row.id, "applied", now, {
        // The trigger hands these words to Sara: she gets what the site gets, not the reader's remarks.
        summary_ar: verdict.do === "publish" ? [verdict.title, verdict.body].filter(Boolean).join(". ") : clean(row.summary_ar, 600) || oneLine(row.headline_ar),
        ...(verdict.do === "publish" && verdict.until ? { valid_until: verdict.until } : {}),
      }))) continue;
      published++;
      if (verdict.do === "fact") {
        // The trigger keeps one fact for a project in a day.
        const once = `${row.project_id}|${row.message_date.slice(0, 10)}`;
        if (kept.has(once)) continue;
        kept.add(once);
        await log(db, { update_id: row.id, project_id: row.project_id, action: "fact", line: oneLine(row.headline_ar).slice(0, 200) });
        count("fact");
        continue;
      }
      let offer = 0;
      try {
        const [added] = await rows(db.from("project_offers").insert({ project_id: row.project_id, kind: row.update_type, update_id: row.id, title_ar: verdict.title, body_ar: verdict.body || null, valid_until: verdict.until || null }).select("id"));
        offer = Number(added.id);
      } catch (error) {
        await release(db, row);
        throw error;
      }
      const replaced = verdict.replaces.length ? (await rows(db.from("project_offers").update({ active: false, updated_at: now.toISOString() }).in("id", verdict.replaces).eq("active", true).select("id"))).map((old) => Number(old.id)) : [];
      await facts(db, replaced, "active", "expired", now.toISOString());
      await log(db, { update_id: row.id, project_id: row.project_id, action: "published", offer_id: offer, replaced, shelf_until: verdict.shelf || null, line: `${row.update_type === "launch" ? "طرح جديد" : "عرض"}: ${verdict.title}${verdict.until ? ` (آخره ${verdict.until})` : ""}`.slice(0, 300) });
      count("published");
    } catch (error) {
      console.error("admin news", row.id, text((error as Error)?.message));
      count("error");
    }
  }
  const closing = plan.filter((item) => item.verdict.do === "close");
  for (const { verdict } of closing) {
    // Said again: the offer this file published stays longer.
    if (verdict.do === "close" && verdict.why === "same" && (verdict.offer ?? 0) > 0 && verdict.shelf) await rows(db.from("wa_news_log").update({ shelf_until: verdict.shelf }).eq("offer_id", verdict.offer).eq("action", "published").is("undone_at", null).lt("shelf_until", verdict.shelf).select("id"));
  }
  for (const part of chunks(closing.map((item) => item.row.id), 200)) {
    const closed = await rows(db.from("wa_project_updates").update({ status: "ignored", decided_at: now.toISOString() }).in("id", part).eq("status", "pending").select("id"));
    done.closed = (done.closed ?? 0) + closed.length;
  }
  await askPrices(deps, plan, names, count, now).catch((error) => { console.error("admin news prices", text((error as Error)?.message)); count("error"); });
  return done;
}

/** The projects a group speaks about: those of its own news, and all of their developers. */
async function candidatesOf(db: Db, groupId: string): Promise<Candidate[]> {
  const since = await rows(db.from("wa_message_log").select("id").eq("group_id", groupId).in("status", ["stored", "project_update"]).order("id", { ascending: false }).limit(300));
  const [news, units] = await Promise.all([
    Promise.all(chunks(since.map((row) => Number(row.id)), 100).map((part) => rows(db.from("wa_project_updates").select("project_id").in("message_log_id", part).not("project_id", "is", null)))).then((all) => all.flat()),
    rows(db.from("wa_unit_inbox").select("project_id").eq("source_group_id", groupId).eq("status", "approved").not("project_id", "is", null).order("id", { ascending: false }).limit(300)),
  ]);
  const ids = [...new Set([...news, ...units].map((row) => text(row.project_id)))].slice(0, 40);
  if (!ids.length) return [];
  const own = await rows(db.from("projects").select("id,name,developer").in("id", ids)), makers = [...new Set(own.map((row) => text(row.developer)).filter(Boolean))].slice(0, 5);
  const more = makers.length ? await rows(db.from("projects").select("id,name,developer").in("developer", makers).is("merged_into", null).limit(60)) : [];
  const all = [...new Map([...own, ...more].map((row) => [text(row.id), row])).values()].slice(0, 60);
  const phases = (await Promise.all(chunks(all.map((row) => text(row.id)), 50).map((part) => rows(db.from("units").select("project_id,phase").in("project_id", part).not("phase", "is", null).limit(1000))))).flat();
  return all.map((row) => ({ id: text(row.id), name: text(row.name), developer: text(row.developer), phases: [...new Set(phases.filter((one) => one.project_id === row.id).map((one) => text(one.phase)).filter(Boolean))] }));
}

/** What the rules could not settle is read once by Claude, with its group. The answer is used in the next run, by the same rules. */
async function lookAgain(deps: NewsDeps, plan: { row: NewsRow; verdict: Verdict }[], context: Context, count: (name: string) => void, now: Date) {
  const { db } = deps.desk, today = cairoDay(now);
  const fresh = plan.filter(({ row, verdict }) => verdict.do === "ask" && LOOKS.includes(verdict.why) && ["offer", "launch"].includes(row.update_type) && !context.looked.has(row.id) && now.getTime() - Date.parse(row.message_date) < LOOK_DAYS * DAY);
  if (!fresh.length) return;
  const used = (await rows(db.from("wa_news_log").select("id").eq("action", "looked").gte("created_at", new Date(now.getTime() - DAY).toISOString()).limit(200))).length;
  let left = Math.min(LOOKS_PER_RUN, LOOKS_PER_DAY - used);
  for (const { row, verdict } of fresh) {
    if (left <= 0) return;
    const [message] = await rows(db.from("wa_message_log").select("id,created_at,group_id,group_name,kind,body,media_url,media_temp_url,file_name").eq("id", row.message_log_id));
    const before = { project_id: row.project_id || null, headline_ar: row.headline_ar, summary_ar: row.summary_ar, valid_until: row.valid_until || null };
    const marked = async (line: string) => (await log(db, { update_id: row.id, project_id: row.project_id || null, action: "looked", line, before, told_at: now.toISOString() }).catch((error) => { if (/duplicate|unique/i.test(text((error as Error)?.message))) return []; throw error; }))[0];
    if (!message) { await marked("ask"); continue; }
    const list = await candidatesOf(db, text(message.group_id)), why = (verdict as { why: string }).why;
    // A phase we already have under one project needs no reading.
    const phase = row.project_id ? "" : phaseOf(row.project_name, row.developer, list);
    if (phase) {
      const linked = await rows(db.from("wa_project_updates").update({ project_id: phase }).eq("id", row.id).eq("status", "pending").is("project_id", null).select("id"));
      if (linked.length) { await log(db, { update_id: row.id, project_id: phase, action: "linked", line: row.project_name.slice(0, 200) }); count("linked"); }
      continue;
    }
    if (deps.room && !(await deps.room())) return;
    // The mark goes in first: a message that breaks the reading is not paid for every five minutes.
    const mark = await marked("looking");
    if (!mark) continue; // another run reads it in this moment
    left--;
    try {
      const at = Date.parse(text(message.created_at)), body = text(message.body);
      const near = (await rows(db.from("wa_message_log").select("id,created_at,sender,body,file_name").eq("group_id", message.group_id).gte("created_at", new Date(at - 2 * DAY).toISOString()).lt("created_at", new Date(at + DAY).toISOString()).order("created_at", { ascending: true }).limit(80)))
        .filter((one) => Number(one.id) !== Number(message.id) && (text(one.body) || text(one.file_name))).sort((a, b) => Math.abs(Date.parse(text(a.created_at)) - at) - Math.abs(Date.parse(text(b.created_at)) - at)).slice(0, 8)
        .map((one) => `[${Math.round((Date.parse(text(one.created_at)) - at) / 60_000)}] ${oneLine(one.body).replace(/\+?\d[\d\s-]{8,}\d/g, "[رقم]").slice(0, 400)}${text(one.file_name) ? ` (file: ${text(one.file_name)})` : ""}`);
      const raw = await deps.look!(message, lookPrompt(row, why, cairoDay(new Date(row.message_date)), today, text(message.group_name), list, near, context.reads.get(row.message_log_id)?.held ?? []), { system: LOOK_SYSTEM, schema: LOOK_SCHEMA });
      const look = checkLook(raw, row, body, list, cairoDay(new Date(row.message_date)));
      if (look.decision === "publish") {
        await rows(db.from("wa_project_updates").update({ project_id: look.project, headline_ar: look.title, summary_ar: look.summary || look.title, ...(look.until ? { valid_until: look.until } : {}) }).eq("id", row.id).eq("status", "pending").select("id"));
        await rows(db.from("wa_news_log").update({ line: "publish", reason: look.reason }).eq("id", Number(mark.id)).select("id"));
      } else await rows(db.from("wa_news_log").update({ line: look.decision, reason: look.reason }).eq("id", Number(mark.id)).select("id"));
      count(`look_${look.decision}`);
    } catch (error) {
      const said = text((error as Error)?.message);
      console.error("admin news look", row.id, said.slice(0, 200));
      // Claude was not reachable: taken up again next time.
      if (/^claude_(401|402|403|408|429|5\d\d|unreachable)|credit balance/i.test(said)) { await db.from("wa_news_log").delete().eq("id", Number(mark.id)); return; }
      await db.from("wa_news_log").update({ line: "ask" }).eq("id", Number(mark.id));
    }
  }
}

/** One question for each developer whose prices went up without a new list, and at most one a fortnight. */
async function askPrices(deps: NewsDeps, plan: { row: NewsRow; verdict: Verdict }[], names: Map<string, string>, count: (name: string) => void, now: Date) {
  const { desk } = deps, { db } = desk, byGroup = new Map<string, { group: string; rows: NewsRow[] }>();
  const raised = plan.filter((item) => item.verdict.do === "prices").map((item) => item.row);
  if (!raised.length || !["on", "test"].includes(desk.mode)) return;
  const logs = await rows(db.from("wa_message_log").select("id,group_id,group_name").in("id", [...new Set(raised.map((row) => row.message_log_id))]));
  for (const row of raised) {
    const from = logs.find((one) => Number(one.id) === row.message_log_id), id = text(from?.group_id);
    if (!/@g\.us$/.test(id)) continue;
    byGroup.set(id, { group: text(from?.group_name), rows: [...(byGroup.get(id)?.rows ?? []), row] });
  }
  const [earlier, waiting] = await Promise.all([
    rows(db.from("wa_news_log").select("line").eq("action", "asked").gte("created_at", new Date(now.getTime() - 14 * DAY).toISOString())),
    rows(db.from("wa_review_items").select("id,args").eq("kind", "ask").eq("status", "open").gte("created_at", new Date(now.getTime() - 7 * DAY).toISOString()).limit(200)),
  ]);
  const asked = new Set(earlier.map((row) => text(row.line)));
  let room = PRICE_ASKS - waiting.filter((row) => text((row.args as Json | null)?._topic) === "prices").length;
  // A developer who raised all his projects comes first, then the one with the most news about it.
  const order = [...byGroup].sort(([, a], [, b]) => Number(b.rows.some((row) => !row.project_id)) - Number(a.rows.some((row) => !row.project_id)) || b.rows.length - a.rows.length);
  for (const [id, { group, rows: list }] of order) {
    if (!asked.has(id)) {
      if (room <= 0) continue;
      const all = list.some((row) => !row.project_id), projects = all ? "" : [...new Set(list.map((row) => names.get(row.project_id) || row.project_name))].slice(0, 6).join(" و");
      const body = fill(all ? "{greeting}، ممكن قايمة الأسعار وأنظمة السداد الجديدة بعد الزيادة؟" : "{greeting}، ممكن قايمة الأسعار وأنظمة السداد الجديدة بتاعة {project} بعد الزيادة؟", { project: projects }, now);
      const [mark] = await log(db, { update_id: list[0].id, project_id: list[0].project_id || null, action: "asked", line: id, asked_on: cairoDay(now), told_at: now.toISOString() }).catch((error) => { if (/duplicate|unique/i.test(text((error as Error)?.message))) return []; throw error; });
      if (!mark) continue; // another run asks it in this moment
      try {
        await askAhmed(desk, { kind: "ask", tool: "desk", label: `رسالة لجروب ${group}: «${body}»`.slice(0, 300), args: { _group: id, _group_name: group, ...(projects ? { _project: projects } : {}), _text: body, _topic: "prices", _back: { kind: "own", args: projects ? { _project: projects } : {} } } });
      } catch (error) {
        await db.from("wa_news_log").delete().eq("id", Number(mark.id));
        throw error;
      }
      room--;
      count("asked");
    }
    await rows(db.from("wa_project_updates").update({ status: "ignored", decided_at: now.toISOString() }).in("id", list.map((row) => row.id)).eq("status", "pending").select("id"));
  }
}

/** An offer this file published, with no last day, that nobody said again. */
async function retire(db: Db, now: Date, count: (name: string) => void) {
  const old = await rows(db.from("wa_news_log").select("id,offer_id,project_id,line").eq("action", "published").is("undone_at", null).is("retired_at", null).lt("shelf_until", cairoDay(now)).limit(100));
  for (const row of old) {
    const gone = await rows(db.from("project_offers").update({ active: false, updated_at: now.toISOString() }).eq("id", Number(row.offer_id)).eq("active", true).is("valid_until", null).select("id"));
    await rows(db.from("wa_news_log").update({ retired_at: now.toISOString() }).eq("id", Number(row.id)).select("id"));
    if (gone.length) { await facts(db, [Number(row.offer_id)], "active", "expired", now.toISOString()); count("retired"); }
  }
}

/** «رجّعها»: the offer leaves the site, what it replaced stands again, and its sales fact goes too. */
export async function undoNews(db: Db, logId: number, name: string): Promise<string> {
  const now = new Date().toISOString();
  const [row] = await rows(db.from("wa_news_log").update({ undone_at: now }).eq("id", logId).is("undone_at", null).select("id,action,offer_id,replaced,update_id"));
  if (!row) return `خبر ${name} ده اترجع قبل كده.`;
  if (text(row.action) === "published") {
    const gone = await rows(db.from("project_offers").update({ active: false, updated_at: now }).eq("id", Number(row.offer_id)).eq("active", true).select("id"));
    // Something newer took its place since: what stood before it stays down.
    if (!gone.length) return `عرض ${name} ده كان اتشال أو اتغير بعدها، فمرجعتش حاجة قديمة.`;
    const before = ((row.replaced as number[] | null) ?? []).map(Number);
    if (before.length) {
      await rows(db.from("project_offers").update({ active: true, updated_at: now }).in("id", before).select("id"));
      await facts(db, before, "expired", "active", now);
    }
  }
  await rows(db.from("sales_facts").update({ status: "expired", updated_at: now }).eq("update_id", Number(row.update_id)).eq("status", "active").select("id"));
  // The news goes back to the first reader's words and project.
  const [look] = await rows(db.from("wa_news_log").select("before").eq("action", "looked").eq("line", "publish").eq("update_id", Number(row.update_id)).limit(1));
  const [link] = await rows(db.from("wa_news_log").select("id").eq("action", "linked").eq("update_id", Number(row.update_id)).limit(1));
  await rows(db.from("wa_project_updates").update({ ...((look?.before as Json | null) ?? {}), ...(link ? { project_id: null } : {}), status: "ignored", decided_at: now }).eq("id", Number(row.update_id)).select("id"));
  return `شلت خبر ${name}${((row.replaced as number[] | null) ?? []).length ? " ورجعت اللي كان قبله" : ""}.`;
}
