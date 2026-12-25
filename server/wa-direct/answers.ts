// Ahmed's answers to «رسالة الصبح» (server/wa-inbox/morning.ts), read without AI: "نفذ 1 3", "نفذ الكل", "لا 2",
// "4 جديد", "5 Sarai" / "5 تبع سراي". The word claude before them is allowed, not needed. A message is an answer only
// when every line of it is one and every number is an open question; anything else in the group is left as it was.
// Pure, tested by scripts/test-admin-morning.ts.

import { isPlainWhen } from "./when.ts";

type Json = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
const latin = (value: string) => value.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

export type Answer = { n: number; do: "run" | "skip" } | { n: number; do: "assign" | "say"; value: string };

const NUMBERS = String.raw`(\d{1,2}(?:\s*(?:[,،\-و+&]|\s)\s*\d{1,2})*)`;
const YES = String.raw`(?:نفذ|نفّذ|نفد|نفّد|نزل|نزّل|موافق(?:\s+على)?|اه|آه|ايوه|أيوه|ايوة|أيوة)`;
const NO = String.raw`(?:لا|لأ|بلاش|سيب|ارفض)`;
const ALL = String.raw`(?:الكل|كله|كلهم|all)`;
const RUN = new RegExp(String.raw`^${YES}\s+(?:رقم\s+)?(?:(${ALL})|${NUMBERS})$`, "i");
const SKIP = new RegExp(String.raw`^${NO}\s+(?:رقم\s+)?(?:(${ALL})|${NUMBERS})$`, "i");
const AFTER = new RegExp(String.raw`^${NUMBERS}\s*[:.)\-]?\s*(${YES}|${NO})$`, "i");
const ASSIGN = /^(\d{1,2})\s*[:.)\-=]?\s+(?:(?:ده|دي|هو|هي)\s+)?(?:تبع\s+|في\s+)?(?:مشروع\s+)?(\S.{0,79})$/;

const NOT_A_NAME = /[%٪]|(?:^|\s)(?:ال)?(?:شقق|شقة|شقه|فيلا|فيلات|وحدة|وحده|وحدات|غرف|متر|سنين|سنة|مقدم|مليون|ألف|الف|جنيه)(?=\s|$)/;
// The Admin's draft to a developer: "ابعت 3" sends it, "ابعت 3: ..." sends his own words exactly as he typed them.
const SEND = /^\s*(?:claude[\s:،,]+)?ابعت(?:ها|ه|هم)?(?:\s+(?:رقم\s+)?([\d٠-٩]{1,2}))?\s*(?:(?:[:：]\s*|\n\s*)([\s\S]*\S))?\s*$/i;
const numbersOf = (value: string) => [...new Set((value.match(/\d+/g) ?? []).map(Number))];

/** Could this message be an answer at all? Cheap, before the open questions are read. */
export function looksLikeAnswer(body: string): boolean {
  const value = latin(text(body)).replace(/^claude[\s:،,]+/i, "");
  if (/^ابعت/.test(value)) return SEND.test(body);
  return value.length <= 300 && (new RegExp(`^(?:${YES}|${NO})\\s+(?:رقم\\s+)?(?:${ALL}|\\d)`, "i").test(value) || /^\d{1,2}\D/.test(value));
}

/** The answers in the message, or null when it is not an answer. open = the numbers still open, with their kind. */
export function parseAnswers(body: string, open: { n: number; kind: string }[]): Answer[] | null {
  const kinds = new Map(open.map((item) => [item.n, item.kind]));
  if (!kinds.size) return null;
  const send = SEND.exec(body);
  if (send) {
    const drafts = open.filter((item) => item.kind === "ask").map((item) => item.n);
    const n = send[1] ? Number(latin(send[1])) : drafts.length === 1 ? drafts[0] : 0;
    if (!drafts.includes(n)) return null;
    return [send[2] ? { n, do: "say", value: send[2] } : { n, do: "run" }];
  }
  const lines = latin(text(body)).replace(/^claude[\s:،,]+/i, "").split(/\n+/).map((line) => line.replace(/\s+/g, " ").replace(/[.!؟?]+$/, "").trim()).filter(Boolean);
  if (!lines.length || lines.length > 10) return null;
  const out = new Map<number, Answer>();
  for (const line of lines) {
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
      out.set(Number(assign[1]), { n: Number(assign[1]), do: "assign", value: assign[2].trim() });
      continue;
    }
    if (!assign || assign[2].split(" ").length > 6 || NOT_A_NAME.test(assign[2]) || !(["name", "project"].includes(kinds.get(Number(assign[1])) ?? "") || (kinds.get(Number(assign[1])) === "missing" && /^[اإأ]س[أا]ل/.test(assign[2])))) return null;
    out.set(Number(assign[1]), { n: Number(assign[1]), do: "assign", value: assign[2].trim() });
  }
  return [...out.values()].sort((a, b) => a.n - b.n);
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
