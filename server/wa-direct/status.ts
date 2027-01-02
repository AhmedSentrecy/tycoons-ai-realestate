// «إيه الوضع؟» (Ahmed, 2 January 2027: stage 1 of Sara the manager, reading only). He asks the Admin in his own private chat
// how things stand, who waits, whether Sara works, and what waits for him. Every number and word is made here from the
// database: Claude at most says which of the questions it is. Nothing in this file writes, sends or changes anything.
// Setting wa_owner_status: "on"; anything else = off. Tested by scripts/test-owner-status.ts.
import { cairoNow } from "./when.ts";

type Json = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());

export const TOPICS = ["all", "waiting", "sara", "mine", "learning", "money", "act"] as const;
export type Topic = (typeof TOPICS)[number];

const plain = (body: string) => body.replace(/^\s*claude\b[\s,،:]*/i, "").replace(/[\u064b-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/[؟?!.،,]+/g, " ").replace(/\s+/g, " ").trim();
const WHOLE: [Topic, RegExp][] = [
  ["all", /^(?:(?:ايه|اي) (?:الوضع|الاخبار|اخبار الشغل|اخبار الدنيا)|(?:الوضع|الاخبار) ايه)(?: النهارده| دلوقتي)?$/],
  ["waiting", /^(?:هو )?(?:في )?(?:مين|حد)(?: (?:العملاء )?(?:اللي )?)?\s?مستني(?:ين|ه)?(?: (?:رد|ردنا|ردي|الرد))?(?: دلوقتي)?$/],
  ["sara", /^(?:هي |هو )?سار[اه] (?:شغاله|واقفه|شغاله ولا لا|شغاله ولا واقفه|عامله ايه|اخبارها ايه)(?: دلوقتي)?$/],
  ["mine", /^(?:ايه|في ايه|ايه اللي|في حاجه)\s?(?:اللي )?(?:مستنيني|مستنياني|مطلوب مني|مستني مني|واقف عليا)(?: دلوقتي)?$/],
  ["learning", /^(?:(?:انتي |انت |هي |سار[اه] )?(?:بتتعلمي|بتتعلم)(?: ولا لا| مني)?|(?:ايه اللي )?اتعلمتي ايه|اتعلمتي ايه مني|ايه اللي اتعلمتيه)(?: النهارده| الاسبوع ده)?$/],
];
/** The question when it is the whole message and nothing else: no Claude, no cost. Anything more is left to Claude. */
export const asksStatus = (body: string): Topic | "" => WHOLE.find(([, is]) => is.test(plain(body)))?.[0] ?? "";

/** Added to what Claude reads only in his private chat, and only when the setting is on. */
export const STATUS_RULES = String.raw`One more kind is open in this chat, which is his PRIVATE chat:
- "status": he asks how his own work stands, and the system answers from the CRM. topic =
  "all": the general state of things ("إيه الوضع", "طمنيني"). "waiting": which CLIENTS wait for an answer. "sara": whether Sara, who phones clients, works, her phone, her calls. "mine": what waits for HIM (your questions to him, drafts, late tasks). "learning": whether she learns, what she learned from him.
  "money": his collections, commissions, salaries or accounts. "act": he asks for something to be DONE with Sara's calls or a client (stop or start the calls, call or write to a client, change a lead).
  A question about one project, offer, price, developer or group is never status: it is request or chat as above. An answer to an open question is never status. When he only says "اه" or "لا" it is never status.
  For "status", reply = "" and actions = []. For every other kind topic = "".`;

const MINUTE = 60_000, DAY = 86_400_000, LINES = 6;
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
/** "النهارده 9:27 مساءً" / "امبارح ..." / "يوم 31 ديسمبر". */
export function whenSaid(at: unknown, now: Date): string {
  const time = Date.parse(text(at));
  if (!Number.isFinite(time)) return "وقت مش معروف";
  const then = cairoNow(new Date(time)), today = cairoNow(now), days = Math.round((Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) - Date.UTC(then.getUTCFullYear(), then.getUTCMonth(), then.getUTCDate())) / DAY);
  const hour = then.getUTCHours(), clock = `${hour % 12 || 12}:${String(then.getUTCMinutes()).padStart(2, "0")} ${hour < 12 ? "صباحاً" : "مساءً"}`;
  return days === 0 ? `النهارده ${clock}` : days === 1 ? `امبارح ${clock}` : `يوم ${then.getUTCDate()} ${MONTHS[then.getUTCMonth()]}`;
}
const latin = (value: string) => value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
/** A phone number however it is spaced. A price (5,000,000) is none. */
const PHONE = /(?:(?:\+|\b00)\d(?:[\s().-]*\d){7,}|(?<!\d)0?1[0125](?:[\s().-]*\d){8}(?!\d)|(?<!\d)(?:20|966|971|965|974|973|968|962)(?:[\s().-]*\d){8,10}(?!\d))/g;
/** A client's own words in our line: one line, short, and never a phone number. */
const safe = (value: unknown, max: number) => {
  const all = latin(text(value)).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(PHONE, "").replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim();
  return all.length <= max ? all : `${all.slice(0, max).replace(/\s+\S*$/, "")}…`;
};
const who = (row: Json) => `${safe(row.name, 30).replace(/\d{7,}/g, "").trim() || "عميل من غير اسم"}${Number(row.number) > 0 ? ` (L-${String(row.number).padStart(5, "0")})` : ""}`;
const count = (n: number, one: string, two: string, few: string, many: string) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`);
/** Somebody who offers us his own service. Said apart and never hidden: it is only how the words look. */
const SELLS = /نتعاون|التعاون مع(?:كم| حضر)|بعرض (?:لحضرتك|عليك|عليكم)|(?:نحن|احنا|إحنا) شركة|خدماتنا|منتجاتنا|فروعنا|معاك(?:م)? من (?:منصة|شركة)|we offer|our services/i;
/** Only a real thank you ends a chat. "تمام" or "ok" may be the yes to something we offered. */
const THANKS = /^(?:(?:الف |ألف )?شكرا|شكراً|متشكر(?:ين)?|تسلم|thanks|thank you|🙏)(?: (?:جدا|جداً|جزيلا|جزيلاً|ليك|لحضرتك|يا فندم|شكرا|شكراً|so much|very much))?[\s.!🙏]*$/iu;

export type Look = {
  /** null = the CRM did not answer. */ crm: Json | null;
  /** Open questions (commands.ts openQuestions). null = not known. */ items: Json[] | null;
  now: Date;
};

function saraLines(sara: Json | null, now: Date, asked: boolean): { text: string }[] {
  if (!sara || !Date.parse(text(sara.seen_at))) return [{ text: "سارة: مش عارفة حالتها، لابتوبها مبعتش حاجة للـ CRM." }];
  if (now.getTime() - Date.parse(text(sara.seen_at)) > 5 * MINUTE) return [{ text: `سارة: مش عارفة حالتها. لابتوبها مقفول أو من غير نت، وآخر مرة رد ${whenSaid(sara.seen_at, now)}.` }];
  const out: { text: string }[] = [];
  const since = (at: unknown) => (Date.parse(text(at)) ? ` من ${whenSaid(at, now)}` : "");
  if (sara.phone === false) out.push({ text: `مكالمات سارة واقفة: الموبايل مش متوصل باللابتوب${since(sara.phone_since)}.` });
  else if (sara.phone !== true) out.push({ text: "موبايل سارة: مش عارفة متوصل ولا لأ." });
  if (sara.inbound === false) out.push({ text: text(sara.stopped_at) ? `سارة مش بترد على الوارد: اتوقفت من الـ CRM ${whenSaid(sara.stopped_at, now)}.` : `سارة مش بترد على الوارد${since(sara.inbound_since)}، ومحدش وقفها من الـ CRM.` });
  else if (sara.inbound !== true) out.push({ text: "استقبال المكالمات: مش عارفة شغال ولا لأ." });
  if (!asked) return out;
  if (!out.length) out.push({ text: "سارة شغالة: الموبايل متوصل وبترد على الوارد." });
  out.push({ text: sara.campaign === true ? (sara.paused ? "فيه حملة موقوفة مؤقتاً." : "فيه حملة شغالة دلوقتي.") : sara.campaign === false ? "مفيش حملة شغالة." : "الحملة: مش عارفة شغالة ولا لأ." });
  if (Number.isFinite(Number(sara.calls ?? NaN))) out.push({ text: `مكالمات النهارده: ${Number(sara.calls)}${Number.isFinite(Number(sara.answered ?? NaN)) ? `، اترد على ${Number(sara.answered)}` : ""}.` });
  out.push({ text: `آخر خبر من اللابتوب ${whenSaid(sara.seen_at, now)}.` });
  return out;
}

/** Clients first: a promise of ours, then the newest silence. One line for one client. */
function waitLines(crm: Json, now: Date) {
  const rows = ((crm.waits ?? []) as Json[]).filter((row) => !THANKS.test(text(row.last)));
  const sellers = rows.filter((row) => SELLS.test(text(row.said)) && text(row.lead_type) !== "Customer");
  const promises = ((crm.promises ?? []) as Json[]).slice().sort((a, b) => text(b.created_at).localeCompare(text(a.created_at)));
  const promised = new Set(promises.map((row) => text(row.chat)));
  const silent = rows.filter((row) => !sellers.includes(row) && !promised.has(text(row.chat))), quiet = new Map(rows.map((row) => [text(row.chat), row]));
  const asked = (item: unknown) => safe(/\(سأل: ([^)]*)\)?\s*$/.exec(text(item))?.[1] || text(item).replace(/^وعد للعميل:\s*/, ""), 60);
  const lines = [
    ...promises.map((row) => ({ who: who(row), line: `${who(row)}: اتوعد بحاجة ولسه${asked(row.item) ? ` («${asked(row.item)}»)` : ""}، من ${whenSaid(row.created_at, now)}${quiet.has(text(row.chat)) ? "، وكتب بعدها ومحدش رد" : ""}.` })),
    ...silent.map((row) => ({ who: who(row), line: `${who(row)}: محدش رد عليه على الواتساب من ${whenSaid(row.at, now)}.` })),
  ];
  return { lines, sellers };
}
/** As many lines as there is room for. Who has no line of his own is still named, or counted. */
function fit(lines: { who: string; line: string }[], room: number): string[] {
  if (lines.length <= room) return lines.map((one) => one.line);
  const rest = lines.slice(room - 1), extra = rest.length - 4;
  return [...lines.slice(0, room - 1).map((one) => one.line), `ومستنيين كمان: ${rest.slice(0, 4).map((one) => one.who).join("، ")}${extra > 0 ? `، و${extra} غيرهم` : ""}.`];
}
const sellersLine = (sellers: Json[]) => {
  if (!sellers.length) return [];
  const names = `${sellers.slice(0, 3).map(who).join("، ")}${sellers.length > 3 ? ` و${sellers.length - 3} غيرهم` : ""}`;
  return [sellers.length === 1 ? `وفيه واحد كتب وشكله بيعرض شغل مش عميل: ${names}.` : `وفيه ${sellers.length === 2 ? "اتنين كتبوا" : `${sellers.length} كتبوا`} وشكلهم بيعرضوا شغل مش عملاء: ${names}.`];
};

/** What waits for him, in parts: each is a line when he asks about it, and all are one line in the whole picture. */
function mineParts(look: Look): { part: string; line: string }[] {
  const out: { part: string; line: string }[] = [];
  if (!look.items) out.push({ part: "أسئلتي ليك مش عارفاها دلوقتي", line: "أسئلتي ليك: مش عارفة دلوقتي، القراية فشلت." });
  else {
    const of = (...kinds: string[]) => look.items!.filter((row) => kinds.includes(text(row.kind))).length;
    const drafts = of("ask"), lessons = of("lesson"), other = look.items.filter((row) => !["ask", "act", "lesson", "taught", "filed", "filled", "sent"].includes(text(row.kind))).length;
    const add = (part: string, verb: string) => out.push({ part, line: `${verb} ${part}.` });
    if (drafts) add(`«ابعت» على ${count(drafts, "رسالة واحدة لمطور", "رسالتين لمطورين", "رسايل لمطورين", "رسالة لمطورين")}`, "مستني منك");
    if (other) add(`ردك على ${count(other, "سؤال واحد مني", "سؤالين مني", "أسئلة مني", "سؤال مني")}`, "مستني");
    if (lessons) add(`رأيك في ${count(lessons, "درس واحد لسارة", "درسين لسارة", "دروس لسارة", "درس لسارة")}`, "مستني");
  }
  if (!look.crm) return [...out, { part: "المهام مش عارفاها، الـ CRM مردش", line: "المهام: مش عارفة دلوقتي، الـ CRM مردش." }];
  // A promise is told with its client, not twice.
  for (const [key, whose] of [["late_mine", "عليك"], ["late_team", "على الفريق"]]) {
    const late = look.crm[key] as Json | null, n = Number(late?.count) || 0;
    if (!late || !n) continue;
    const part = `${count(n, "مهمة واحدة متأخرة", "مهمتين متأخرين", "مهام متأخرة", "مهمة متأخرة")} ${whose}`;
    out.push({ part, line: `${part}، ${n > 1 ? "أقدمهم" : "ميعادها"} ${whenSaid(late.due_at, look.now)}: ${who(late)}.` });
  }
  return out;
}

/** The answer, in six lines at most, the most urgent first. What is fine is not told unless he asked about it. */
export function sayStatus(topic: Topic, look: Look): string {
  if (topic === "learning") return "مش عارفة أعدّ اللي اتعلمته دلوقتي.";
  if (topic === "money") return "الفلوس مش بتتكتب هنا. افتح Sara Accounts من الـ CRM.";
  if (topic === "act") return "لسه مقدرش أعمل ده من هنا، أنا بقول الوضع بس. المكالمات من تاب Sara في الـ CRM، والعميل من صفحته.";
  const { crm, now } = look, mine = mineParts(look);
  if (topic === "mine") return mine.map((one) => one.line).join("\n") || "مفيش حاجة مستنياك دلوقتي.";
  if (topic === "sara") return crm ? saraLines((crm.sara as Json | null) ?? null, now, true).map((line) => line.text).join("\n") : "مش عارفة حالة سارة دلوقتي: الـ CRM مردش.";
  const waits = crm ? waitLines(crm, now) : null, sellers = sellersLine(waits?.sellers ?? []);
  if (topic === "waiting") {
    if (!waits) return "مش عارفة مين مستني دلوقتي: الـ CRM مردش.";
    return [...(waits.lines.length ? fit(waits.lines, LINES - sellers.length) : ["مفيش عميل مستني رد في آخر 14 يوم."]), ...sellers].join("\n");
  }
  // At most two lines of Sara, one of his own and one of the sellers, so the clients always have two or more and nothing is cut off.
  const sara = crm ? saraLines((crm.sara as Json | null) ?? null, now, false).map((line) => line.text) : ["العملاء وسارة: مش عارفة دلوقتي، الـ CRM مردش."];
  const own = mine.length ? [`مستنيك: ${mine.map((one) => one.part).join("، و")}.`] : [], rest = [...sara, ...own, ...sellers];
  const clients = waits ? fit(waits.lines, LINES - rest.length) : [];
  return [...clients, ...rest].join("\n") || "كله ماشي: مفيش عميل مستني، وسارة شغالة، ومفيش حاجة مستنياك.";
}
