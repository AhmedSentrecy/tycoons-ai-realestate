// Reads a date and an hour the way developers and Ahmed write them ("الخميس 4 العصر", "بكرة الساعة 12", "31 ديسمبر 7 مساءً",
// "Saturday | 12:00 PM", "10/12/2026 AT 5 PM"), in Cairo time. Pure; tested by scripts/test-admin-desk.ts.

const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));
const latin = (value: string) => value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

export type When = {
  /** YYYY-MM-DD, Cairo. */ date: string;
  /** HH:MM, 24 hours, or "" when no hour was given. */ time: string;
};

const MONTHS: [RegExp, number][] = [
  [/يناير|\bjan(uary)?\b/i, 1], [/فبراير|\bfeb(ruary)?\b/i, 2], [/مارس|\bmar(ch)?\b/i, 3], [/[إا]بريل|\bapr(il)?\b/i, 4], [/مايو|\bmay\b/i, 5], [/يونيو|يونيه|\bjune?\b/i, 6],
  [/يوليو|يوليه|\bjuly?\b/i, 7], [/[أا]غسطس|\baug(ust)?\b/i, 8], [/سبتمبر|\bsep(t|tember)?\b/i, 9], [/[أا]كتوبر|\boct(ober)?\b/i, 10], [/نوفمبر|\bnov(ember)?\b/i, 11], [/ديسمبر|\bdec(ember)?\b/i, 12],
];
const DAYS: [RegExp, number][] = [
  [/(?:^|[^\u0621-\u064a])ال[أا]حد(?![\u0621-\u064a])|\bsunday\b/i, 0], [/ال[إا]?ا?تنين|ال[إا]ثنين|\bmonday\b/i, 1], [/التلات(?![\u0621-\u064a])|الثلاثاء|\btuesday\b/i, 2], [/ال[أا]ربع(?:اء)?(?![\u0621-\u064a])|\bwednesday\b/i, 3],
  [/الخميس|\bthursday\b/i, 4], [/الجمع[ةه]|\bfriday\b/i, 5], [/السبت|\bsaturday\b/i, 6],
];
const DAY_NAMES = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
const MONTH_NAMES = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const pad = (n: number) => String(n).padStart(2, "0");
const DAY_MS = 86_400_000;

/** Cairo's own clock as a UTC date, so its parts can be read and moved without the server's time zone. */
export function cairoNow(now: Date): Date {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(now).map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute)));
}
const iso = (date: Date) => date.toISOString().slice(0, 10);
const real = (y: number, m: number, d: number) => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return m >= 1 && m <= 12 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date : null;
};

function dateOf(all: string, today: Date): Date | null {
  const midnight = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  // A date without its year is the next one to come (a few days back still means this one: it has passed).
  const near = (m: number, d: number) => {
    const here = real(today.getUTCFullYear(), m, d);
    return here && midnight - here.getTime() > 60 * DAY_MS ? real(today.getUTCFullYear() + 1, m, d) : here;
  };
  for (const match of all.matchAll(/(?<![\d/.-])(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(20\d\d|\d\d))?(?![\d/%٪]|\s*(?:م|متر|m)\b)/g)) {
    // "14.7" and "4-5" are prices and ranges; a date uses a slash, or carries its year.
    if ((!match[0].includes("/") && !match[3]) || match[0].replace(/\s/g, "") === "24/7") continue;
    const year = match[3] ? Number(match[3].length === 2 ? `20${match[3]}` : match[3]) : 0;
    const date = year ? real(year, Number(match[2]), Number(match[1])) : near(Number(match[2]), Number(match[1]));
    if (date) return date;
  }
  for (const [name, month] of MONTHS) {
    const found = new RegExp(String.raw`(\d{1,2})(?:st|nd|rd|th)?\s*(?:of\s+|من\s+)?(?:${name.source})(?:\s*,?\s*(20\d\d))?|(?:${name.source})\s+(\d{1,2})(?:st|nd|rd|th)?(?!\d)(?:\s*,?\s*(20\d\d))?`, "i").exec(all);
    if (!found) continue;
    const numbers = found.slice(1).filter((value) => value && /^\d+$/.test(value)).map(Number);
    const day = numbers.find((n) => n <= 31), year = numbers.find((n) => n > 2000);
    const date = day ? (year ? real(year, month, day) : near(month, day)) : null;
    if (date) return date;
  }
  // Words for a day: the first one in the message is the one it is about ("Saturday 12 PM ... I am there tomorrow").
  const said: { at: number; days: number }[] = [];
  const word = (name: RegExp, days: number) => { const at = all.search(name); if (at >= 0) said.push({ at, days }); };
  word(/بعد\s*بكر[ةه]|after tomorrow/i, 2);
  word(/(?<!بعد\s*)بكر[ةه]|(?<!after )\btomorrow\b/i, 1);
  word(/النهارد[ةه]|انهارد[ةه]|\btoday\b/i, 0);
  for (const [name, day] of DAYS) {
    const ahead = (day - today.getUTCDay() + 7) % 7;
    // "الخميس الجاي" said on a Thursday is the next one.
    word(name, ahead === 0 && /الجا[يى]|القادم|\bnext\b/i.test(all) ? 7 : ahead);
  }
  if (said.length) return new Date(midnight + said.sort((x, y) => x.at - y.at)[0].days * DAY_MS);
  return null;
}

function timeOf(all: string): string {
  const PART = String.raw`(ص(?:باح[اً]*)?(?![\u0621-\u064a])|الصبح|مساء[ًا]*|م(?![\u0621-\u064a])|بالليل|بليل|العصر|المغرب|العشا|الضهر|الظهر|ظهر[ًا]*|a\.?m\b\.?|p\.?m\b\.?)`;
  // "مساحة 90 م الساعة 7 م": the first number that can be an hour.
  const found = [...all.matchAll(new RegExp(String.raw`(?<![\d:.,/])(\d{1,2})(?::(\d{2}))?\s*(?:ون[صُ]*\s*)?${PART}`, "gi"))].find((match) => Number(match[1]) <= 23)
    ?? /(?:الساع[ةه]|\bat\b|@)\s*(\d{1,2})(?::(\d{2}))?(?!\d)/i.exec(all);
  if (!found) return /(?:الضهر|الظهر)/.test(all) ? "12:00" : "";
  let hour = Number(found[1]);
  const minute = Number(found[2] ?? 0), part = found[3] ?? "";
  if (hour > 23 || minute > 59) return "";
  if (/^(ص|الصبح|a)/i.test(part)) hour = hour === 12 ? 0 : hour;
  else if (/^(مساء|م|بالليل|بليل|العصر|المغرب|العشا|p)/i.test(part)) hour = hour < 12 ? hour + 12 : hour;
  else if (/ظهر|ضهر/i.test(part)) hour = hour < 6 ? hour + 12 : hour;
  else if (hour >= 1 && hour <= 8) hour += 12; // "الساعة 4" with no part of the day: nobody meets at 4 in the morning
  return `${pad(hour)}:${pad(minute)}`;
}

/** The date (and hour) in the words, or null when there is no date. */
export function parseWhen(value: string, now: Date): When | null {
  const all = latin(text(value)).replace(/[\u064B-\u0652]/g, "").replace(/\s+/g, " ").trim();
  const exact = /^(20\d\d)-(\d\d)-(\d\d)(?: ([01]\d|2[0-3]):([0-5]\d))?$/.exec(all);
  if (exact) return real(Number(exact[1]), Number(exact[2]), Number(exact[3])) ? { date: all.slice(0, 10), time: exact[4] ? all.slice(11) : "" } : null;
  const date = dateOf(all, cairoNow(now));
  return date ? { date: iso(date), time: timeOf(all) } : null;
}

/** Only a date and an hour, nothing else: "مش هقدر الخميس" has a day in it and is not a time he chose. */
export function isPlainWhen(value: string, now: Date): boolean {
  if (!parseWhen(value, now)) return false;
  let rest = latin(text(value)).replace(/[\u064B-\u0652]/g, "");
  for (const [name] of [...MONTHS, ...DAYS]) rest = rest.replace(new RegExp(name.source, "gi"), " ");
  rest = rest.replace(/بعد\s*بكر[ةه]|بكر[ةه]|(?:ال|ا)نهارد[ةه]|الجا[يى][ةه]?|القادم|يوم|الساع[ةه]|على|ون[صُ]+|الصبح|صباحا|صباح|مساء[ا]?|بالليل|بليل|العصر|المغرب|العشا|الضهر|الظهر|ظهرا|\b(?:next|at|am|pm|a\.m\.?|p\.m\.?|tomorrow|today)\b|\d+/gi, " ");
  return !rest.replace(/[\s:/.,،\-]|(?<![\u0621-\u064a])[صم](?![\u0621-\u064a])/g, "");
}

export const isPast = (when: When, now: Date) => {
  const here = cairoNow(now);
  return when.date < iso(here) || (when.date === iso(here) && Boolean(when.time) && when.time < here.toISOString().slice(11, 16));
};

/** "الخميس 31 ديسمبر الساعة 7 بالليل". */
export function sayWhen(when: When): string {
  const date = new Date(`${when.date}T00:00:00Z`);
  const day = `${DAY_NAMES[date.getUTCDay()]} ${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]}`;
  return when.time ? `${day} الساعة ${sayTime(when.time)}` : day;
}
export function sayTime(time: string): string {
  const hour = Number(time.slice(0, 2)), minute = time.slice(3);
  const part = hour < 12 ? "الصبح" : hour < 15 ? "الضهر" : hour < 18 ? "العصر" : "بالليل";
  return `${hour % 12 || 12}${minute === "00" ? "" : `:${minute}`} ${part}`;
}

/** Developers' working hours (Cairo). A question's two hours count only inside them. */
export const WORK = { from: 10, to: 20 };
/** The moment `minutes` working minutes after `from`. */
export function afterWorkMinutes(from: Date, minutes: number): Date {
  const shift = cairoNow(from).getTime() - Math.floor(from.getTime() / 60_000) * 60_000;
  let at = cairoNow(from), left = minutes;
  for (let guard = 0; guard < 10; guard++) {
    const open = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), WORK.from), close = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), WORK.to);
    if (at.getTime() < open) at = new Date(open);
    const room = Math.max(0, (close - at.getTime()) / 60_000);
    if (left <= room) return new Date(at.getTime() + left * 60_000 - shift);
    left -= room;
    at = new Date(open + DAY_MS);
  }
  return new Date(at.getTime() - shift);
}
export const inWorkHours = (now: Date) => { const hour = cairoNow(now).getUTCHours(); return hour >= WORK.from && hour < WORK.to; };
