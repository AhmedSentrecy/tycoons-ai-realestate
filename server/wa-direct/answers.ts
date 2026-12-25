// Ahmed's answers to «رسالة الصبح» (server/wa-inbox/morning.ts), read without AI: "نفذ 1 3", "نفذ الكل", "لا 2",
// "4 جديد", "5 Sarai" / "5 تبع سراي". The word claude before them is allowed, not needed. A message is an answer only
// when every line of it is one and every number is an open question; anything else in the group is left as it was.
// Pure, tested by scripts/test-admin-morning.ts.

import { isPlainWhen } from "./when.ts";

type Json = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
const latin = (value: string) => value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

export type Answer = { n: number; do: "run" | "skip" } | { n: number; do: "say"; value: string }
  /** sure = he wrote تبع / مشروع, so a name we cannot find is worth telling him. */
  | { n: number; do: "assign"; value: string; sure: boolean };

const NUMBERS = String.raw`(\d{1,2}(?:\s*(?:[,،\-و+&]|\s)\s*\d{1,2})*)`;
const YES = String.raw`(?:نفذ|نفّذ|نفد|نفّد|نزل|نزّل|موافق(?:\s+على)?|وافق(?:\s+على)?|تمام|ok|اوك|أوك|اه|آه|ايوه|أيوه|ايوة|أيوة)`;
const NO = String.raw`(?:لا|لأ|بلاش|سيب|ارفض)`;
const ALL = String.raw`(?:الكل|كله|كلهم|all)`;
const RUN = new RegExp(String.raw`^${YES}\s+(?:رقم\s+)?(?:(${ALL})|${NUMBERS})$`, "i");
const SKIP = new RegExp(String.raw`^${NO}\s+(?:رقم\s+)?(?:(${ALL})|${NUMBERS})$`, "i");
const AFTER = new RegExp(String.raw`^${NUMBERS}\s*[:.)\-]?\s*(${YES}|${NO})$`, "i");
const ASSIGN = /^(\d{1,2})\s*[:.)\-=]?\s+(?:(?:ده|دي|هو|هي)\s+)?(?:تبع\s+|في\s+)?(?:مشروع\s+)?(\S.{0,79})$/;

const NOT_A_NAME = /[%٪]|(?:^|\s)(?:ال)?(?:شقق|شقة|شقه|فيلا|فيلات|وحدة|وحده|وحدات|غرف|متر|سنين|سنة|مقدم|مليون|ألف|الف|جنيه)(?=\s|$)/;
// The Admin's draft to a developer. "ابعت 3" sends it. His own words need the number and the colon on the same line:
// "ابعت 3: ..." and all that follows goes out exactly as he typed it. Nothing else he writes can reach a developer.
const SEND = /^ابعت(?:ها|ه|هم)?(?:\s+(?:رقم\s+)?(\d{1,2}))?$/;
const SAY = /^\s*(?:claude[\s:،,]+)?ابعت(?:ها|ه|هم)?\s+(?:رقم\s+)?([\d٠-٩]{1,2})[ \t]*[:：][ \t]*([\s\S]*\S)\s*$/i;
/** "1 3", "1 و 3" and the range "1-3". */
function numbersOf(value: string): number[] {
  const out = new Set<number>();
  for (const [, from, to] of value.matchAll(/(\d+)(?:\s*-\s*(\d+))?/g)) {
    const first = Number(from), last = to ? Number(to) : first;
    if (last < first || last - first > 20) return [];
    for (let n = first; n <= last; n++) out.add(n);
  }
  return [...out];
}

// He writes it either way round: "اسأل 16" and "16 اسأل", "جديد 15" and "15 جديد", "16 ابعت" and "ابعت 16".
const NUM = String.raw`(?:(?:عن|على|ل|لـ|رقم|ال)\s*)*(\d{1,2})`;
const ASK_FIRST = new RegExp(String.raw`^([اإأ]س[أا]ل(?:ه|هم|ي)?(?:\s+(?:ال)?(?:مطور|جروب|شركة|شركه))?)\s+${NUM}$`);
const NEW_FIRST = new RegExp(String.raw`^((?:مشروع\s+)?(?:جديد|جديدة|جديده))\s+${NUM}$`);
const SEND_LAST = /^(\d{1,2})\s*[:.)\-]?\s+(ابعت(?:ها|ه|هم)?)$/;
const inOrder = (line: string) => line.replace(ASK_FIRST, "$2 $1").replace(NEW_FIRST, "$2 $1").replace(SEND_LAST, "$2 $1");

/** Could this message be an answer at all? Cheap, before the open questions are read. */
export function looksLikeAnswer(body: string): boolean {
  const value = latin(text(body)).replace(/^claude[\s:،,]+/i, "");
  if (value.length <= 60 && /\d/.test(value) && /^\D{0,30}\d{1,2}(?!\d)/.test(value)) return true;
  if (/^ابعت/.test(value)) return SAY.test(body) || SEND.test(value.split("\n")[0].trim());
  return value.length <= 300 && (new RegExp(`^(?:${YES}|${NO})\\s+(?:رقم\\s+)?(?:${ALL}|\\d)`, "i").test(value) || /^\d{1,2}\D/.test(value));
}

/** The answers in the message, or null when it is not an answer. open = the numbers still open, with their kind. */
export function parseAnswers(body: string, open: { n: number; kind: string }[]): Answer[] | null {
  const kinds = new Map(open.map((item) => [item.n, item.kind]));
  if (!kinds.size) return null;
  const drafts = open.filter((item) => item.kind === "ask").map((item) => item.n);
  const own = SAY.exec(body);
  if (own) return drafts.includes(Number(latin(own[1]))) ? [{ n: Number(latin(own[1])), do: "say", value: own[2] }] : null;
  const lines = latin(text(body)).replace(/^claude[\s:،,]+/i, "").split(/\n+/).map((line) => line.replace(/\s+/g, " ").replace(/[.!؟?]+$/, "").trim()).filter(Boolean).map(inOrder);
  if (!lines.length || lines.length > 10) return null;
  const out = new Map<number, Answer>();
  for (const line of lines) {
    const send = SEND.exec(line);
    if (send) {
      const n = send[1] ? Number(send[1]) : drafts.length === 1 ? drafts[0] : 0;
      if (!drafts.includes(n)) return null;
      out.set(n, { n, do: "run" });
      continue;
    }
    const run = RUN.exec(line), skip = run ? null : SKIP.exec(line), after = run || skip ? null : AFTER.exec(line);
    if (run || skip || after) {
      const action = run || (after && new RegExp(`^${YES}$`, "i").test(after[2])) ? "run" as const : "skip" as const;
      const all = (run ?? skip)?.[1];
      // "نفذ الكل" never speaks to a developer: a question or an appointment takes its own number.
      const numbers = all ? [...kinds].filter(([, kind]) => action === "skip" || !["ask", "meet", "missing"].includes(kind)).map(([n]) => n) : numbersOf((run ?? skip)?.[2] ?? after![1]);
      if (!numbers.length || !numbers.every((n) => kinds.has(n))) return null;
      for (const n of numbers) out.set(n, { n, do: action });
      continue;
    }
    const assign = ASSIGN.exec(line);
    // Only a question about a project takes a name, and a name is short: "3 شقق في سراي بمقدم 5%" is an ordinary message.
    if (assign && kinds.get(Number(assign[1])) === "meet" && isPlainWhen(assign[2], new Date())) {
      out.set(Number(assign[1]), { n: Number(assign[1]), do: "assign", value: assign[2].trim(), sure: /^\d+\s*[:.)\-=]?\s+(?:(?:ده|دي|هو|هي)\s+)?(?:تبع|مشروع)\s/.test(line) });
      continue;
    }
    if (!assign || assign[2].split(" ").length > 6 || NOT_A_NAME.test(assign[2]) || !(["name", "project"].includes(kinds.get(Number(assign[1])) ?? "") || (kinds.get(Number(assign[1])) === "missing" && /^[اإأ]س[أا]ل/.test(assign[2])))) return null;
    out.set(Number(assign[1]), { n: Number(assign[1]), do: "assign", value: assign[2].trim(), sure: /^\d+\s*[:.)\-=]?\s+(?:(?:ده|دي|هو|هي)\s+)?(?:تبع|مشروع)\s/.test(line) });
  }
  return [...out.values()].sort((a, b) => a.n - b.n);
}

/**
 * A few words with the number of an open question that say none of the answers ("16 ايه ده"): the question he means, so he
 * is told how to answer it instead of getting silence. "5 دقايق وهبعتلك" and "3 شقق في سراي" are not about a question.
 */
export function unclearAbout(body: string, open: { n: number; kind: string }[]): number | null {
  const line = latin(text(body)).replace(/^claude[\s:،,]+/i, "").replace(/\s+/g, " ").trim();
  const numbers = line.match(/\d+/g) ?? [];
  if (/\n/.test(text(body)) || line.split(" ").length > 4 || numbers.length !== 1 || NOT_A_NAME.test(line) || /دقايق|دقيق[ةه]|ساع[ةه]|يوم|أيام|ايام|كمان|\d\s*[:/.]\s*\d/.test(line)) return null;
  return open.some((item) => item.n === Number(numbers[0])) ? Number(numbers[0]) : null;
}

/** What he can answer to a question of this kind. */
export function howTo(n: number, kind: string): string {
  const no = `لو لأ: لا ${n}`;
  if (kind === "name") return `لو جديد: ${n} جديد\nلو تبع مشروع عندنا: ${n} تبع واسم المشروع\nلو نسأل المطور: اسأل ${n}\n${no}`;
  if (kind === "project") return `ابعت: ${n} تبع واسم المشروع\nلو نسأل المطور: اسأل ${n}\n${no}`;
  if (kind === "missing") return `لو نسأل المطور: اسأل ${n}\n${no}`;
  if (kind === "ask") return `لو أبعت السؤال: ابعت ${n}\nلو كلام تاني: ابعت ${n}: والكلام اللي عايزه\n${no}`;
  if (kind === "meet") return `لو هتحضر: نفذ ${n}\nلو ميعاد تاني: ${n} واليوم والساعة\n${no}`;
  return `لو موافق: نفذ ${n}\n${no}`;
}

/** A plain "نفذ 2" / "لا 2" / "ابعت 2" (the numbers in it), for telling him that the number is an old one. */
export function numbersAsked(body: string): number[] {
  const line = latin(text(body)).replace(/^claude[\s:،,]+/i, "").replace(/\s+/g, " ").trim();
  const found = RUN.exec(line)?.[2] ?? SKIP.exec(line)?.[2] ?? SEND.exec(line)?.[1] ?? "";
  return found ? numbersOf(found) : [];
}

export const isNew = (value: string) => /^(?:مشروع\s+)?(?:جديد|جديده|جديدة|new)(?:\s+(?:project|عندنا))?$/i.test(value.trim());
export const isGeneral = (value: string) => /^(?:كل|جميع)\s*(?:ال)?(?:مشاريع|مشروعات)|^(?:كلهم|عام|الكل)$/.test(value.trim());

// ---------- which project he means ----------

export type Project = { id: string; name: string; slug?: string | null; developer?: string | null };
const key = (value: unknown) => text(value).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f\u064B-\u0652\u0640]/g, "")
  .replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").trim();
const joined = (value: unknown) => key(value).replace(/\s+/g, "");
const COMMON = new Set(["كمبوند", "مشروع", "قريه", "مول", "compound", "project", "the", "mall"]);
const words = (value: unknown) => key(value).split(" ").filter((word) => word && !COMMON.has(word));

/**
 * The site projects his words can mean, best first: one = sure, several = ask him, none = not found.
 * arabic: slug -> the project's Arabic title (src/content/project-names-ar.json); aliases: WhatsApp spelling -> project id.
 */
export function projectsNamed(value: string, projects: Project[], aliases: { alias: string; project_id: string }[] = [], arabic: Record<string, string> = {}): Project[] {
  const wanted = joined(value), mine = words(value);
  if (wanted.length < 2 || !mine.length) return [];
  const exact = projects.filter((project) => joined(project.name) === wanted);
  if (exact.length) return exact;
  const alias = aliases.find((row) => joined(row.alias) === wanted);
  const known = alias && projects.find((project) => project.id === alias.project_id);
  if (known) return [known];
  const core = mine.join("");
  const loose = projects.filter((project) => words(project.name).join("") === core);
  if (loose.length) return loose;
  const partial = projects.filter((project) => {
    const theirs = words(`${project.name} ${text(arabic[text(project.slug)]).split("—")[0]}`);
    return mine.every((word) => theirs.includes(word));
  });
  // "تاج سيتي" is Taj City itself before a project whose title only mentions it.
  const opens = partial.filter((project) => words(arabic[text(project.slug)]).join("").startsWith(core) || words(project.name).join("").startsWith(core));
  return opens.length ? opens : partial;
}
