// «رسالة الصبح» (Ahmed, 25 Dec 2026): one short message from «الأدمن» every morning in his own group. It takes the
// place of the long «تقرير الصبح» and of «مراجعة الصبح». Two parts only: what changed, and what needs his answer.
// System numbers (messages read, units waiting, Claude spend) stay in the admin. Everything here is pure: no
// database, no network, no AI. index.ts reads the rows, calls buildMorning, saves the numbered items and sends the text.
// Tested by scripts/test-admin-morning.ts.

type Json = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
const oneLine = (value: unknown) => text(value).replace(/\s+/g, " ");

export type News = {
  id: number; message_date: string; project_id: string | null; project_name: string; developer: string; update_type: string;
  headline_ar: string; summary_ar: string; details: string; valid_until: string;
  /** When it reached us: a message read late still counts as new. */
  arrived?: string;
};
export type PriceChange = { project: string; before: number; after: number };
export type Item = { kind: string; label: string; tool: string; args: Json };
/** An item with the number he answers with. */
export type Numbered = Item & { n: number };
export type MorningInput = {
  now: Date;
  /** Updates still waiting, of the last few days (asks) and since the last message (what changed). */
  news: News[];
  since: string;
  /** Site names by project id. */
  projects: Map<string, string>;
  /** Refs (see refOf) of what he was already asked about: every question is asked once. */
  asked: Set<string>;
  /** Prices of units on the site that a developer's message changed since the last message. */
  prices: PriceChange[];
  /** Clients who left their number on the site and have not reached the CRM for over an hour. */
  leadsStuck: number;
  /** What the payment drawer wrote by itself since the last message (wa-direct/payments.ts). */
  filed?: { read: number; kind: string; project: string; name: string; line: string }[];
  /** The number of the first new question (desk.ts nextNumber); numbers still in use are jumped over. */
  from?: number;
  taken?: number[];
  /** The Admin's desk (wa-direct/desk.ts). Questions to developers are offered only when it is open. */
  desk?: {
    /** Questions and appointments still waiting for him from before: they come again with the number they have. */
    carry: Numbered[];
    /** His appointments today and tomorrow. */
    meetings: { when: string; title: string; group: string; proposed: boolean }[];
    /** Questions no developer has answered. */
    waiting: { group: string; body: string }[];
    /** Projects whose units cannot go on the site because no message ever gave this. */
    missing: { project_id: string; project: string; units: number; group_id: string; group: string }[];
    /** Payment offers no message gave a last day for (wa-direct/extras.ts). */
    ends?: { read: number; project_id: string; project: string; line: string; key: string; group_id: string; group: string }[];
  };
};

export const MAX_CHANGES = 7;
export const MAX_ASKS = 5;
export const MAX_FILED = 6;
const MAX_LINE = 110;
const NO_NAME = /^(needs? project name|unknown( project)?|n\/?a|none|)$/i;
const RANK: Record<string, number> = { price_change: 0, launch: 1, offer: 2, delivery: 3, payment_plan: 4, finishing: 5, other: 6 };
/** News about all of a developer's projects: nothing is unclear about it, there is just no single project. */
const ALL_PROJECTS = /(كل|جميع)\s*(ال)?(مشروعات|مشاريع)|(مشروعات|مشاريع)\s*(ال)?\S+|\ball\b[^.]{0,40}\bprojects\b/i;

export const nameKey = (value: unknown) => text(value).split(" @ ")[0].toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9؀-ۿ]+/g, "");
const day = (value: unknown) => (/^\d{4}-\d{2}-\d{2}/.exec(text(value)) ?? [""])[0];
const cairoDay = (date: Date) => date.toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const cut = (value: string, max = MAX_LINE) => {
  const clean = oneLine(value).replace(/[.،\s]+$/, "");
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max).replace(/\s+\S*$/, "").replace(/[،\s]+$/, "")}…`;
};

// ---------- cash discount: «للكلام بس» ----------
// The website never publishes it, so he is never asked to put it there. The same words and the same cuts as
// netlify/functions/_cash-discount.cjs (publicText); the test compares the two so they cannot drift apart.
const CASH = /كاش(?!\s*باك)|\bcash\b(?![\s-]*back)|نقد[يًا]|(?:الدفع|السداد|دفع|سداد)\s+(?:ال)?فوري/i;
const NUMBER_FIRST = /^و?\s*[\d٠-٩]+(?:[.,٫][\d٠-٩]+)?\s*[%٪]/;
const TERM = /سنين|سنة|سنتين|شهر|شهور|year|month/i;

export function publicText(value: unknown): string {
  const all = oneLine(value);
  if (!all || !CASH.test(all)) return all;
  const head = (all.match(/^[^:،.]{2,80}:\s+(?=\S)/) || [""])[0];
  const keptHead = CASH.test(head) ? "" : head;
  const parts = all.slice(keptHead.length)
    .split(/(\s*[،؛|]\s*|\s*\.(?![\d٠-٩])\s*|\s*[,;](?!\d)\s*|\s+أو\s+|\s+(?=و(?:خصم|(?:ال)?كاش))|(?<=[%٪])\s+(?=وال))/);
  let out = "", dropped = false;
  for (let i = 0; i < parts.length; i += 2) {
    let clause = parts[i];
    if (!clause) continue;
    const goes = CASH.test(clause) || (dropped && ((NUMBER_FIRST.test(clause) && !TERM.test(clause)) || /^مع\s/.test(clause)));
    if (goes) { dropped = true; continue; }
    if (dropped && NUMBER_FIRST.test(clause)) clause = `خصم ${clause.replace(/^و\s*/, "")}`;
    if (!out || dropped) clause = clause.replace(/^(?:أو\s+|و(?=(?:ال|خطة|خصم|فيه|مقدم|تقسيط)))/, "");
    const before = parts[i - 1] || "";
    out += out ? (dropped && !before.trim() ? "، " : before || " ") + clause : clause;
    dropped = false;
  }
  out = oneLine(out).replace(/[،؛|,\s]+$/, "");
  if (!/[\d٠-٩]/.test(out) && out.split(" ").length < 3) return "";
  return `${keptHead}${out}${/\.$/.test(all) && out && !/\.$/.test(out) ? "." : ""}`;
}

// ---------- one question, once ----------
/** The same news about the same project, whatever the wording: its project, its type and the numbers it gives. */
export function refOf(row: News): string {
  const numbers = [...new Set((oneLine(row.headline_ar) || oneLine(row.details)).match(/\d+(?:[.,]\d+)?/g) ?? [])].sort().join("_");
  return `${row.project_id || nameKey(row.project_name)}|${row.update_type}|${numbers}`;
}

/** The project's name is already said before the headline: "عرض سراي: كاش باك" -> "كاش باك", "إطلاق جديد: كين" -> "كين". */
function short(headline: unknown, type = ""): string {
  const all = oneLine(headline);
  if (type === "launch") {
    const rest = all.replace(/^(?:إطلاق|طرح)\s+جديد\s*:\s*/, "");
    if (rest.length >= 8) return rest;
  }
  const head = /^([^:،.\d]{2,40}):\s+(?=\S)/.exec(all);
  if (!head || /^(?:إطلاق|طرح)/.test(head[1]) || all.length - head[0].length < 12) return all;
  return all.slice(head[0].length);
}

const newest = (a: News, b: News) => Date.parse(b.message_date) - Date.parse(a.message_date) || b.id - a.id;
const label = (row: News) => oneLine(row.headline_ar) || cut(row.details);
const hasName = (row: News) => !NO_NAME.test(oneLine(row.project_name)) && nameKey(row.project_name).length >= 3;

/** The question about putting an offer or a launch on the site, or null when nothing of it may go there. */
export function offerItem(row: News, site: string): Item | null {
  if (!["offer", "launch"].includes(row.update_type)) return null;
  const title = cut(publicText(row.headline_ar), 200), until = day(row.valid_until);
  if (title.length < 3) return null;
  return {
    kind: "offer", tool: "whatsapp_update_apply",
    label: `${row.update_type === "launch" ? "طرح جديد في" : "عرض"} ${site}: ${cut(short(title, row.update_type))}`,
    args: { id: row.id, offer: { title_ar: title, body_ar: publicText(row.summary_ar).slice(0, 1200), ...(until ? { valid_until: until } : {}) }, _ref: refOf(row) },
  };
}

export function buildMorning(input: MorningInput): { message: string; items: Numbered[]; quiet: boolean } {
  const today = cairoDay(input.now);
  const rows = input.news
    .filter((row) => label(row) && !(day(row.valid_until) && day(row.valid_until) < today))
    .sort(newest);
  const siteName = (row: News) => (row.project_id ? input.projects.get(row.project_id) || "" : "");
  const about = (row: News) => siteName(row) || (hasName(row) ? oneLine(row.project_name) : "");

  // ---------- what needs his answer ----------
  const publish: { row: News; item: Item }[] = [], unclear: { row: News; item: Item }[] = [];
  const seen = new Set<string>(), askedIds = new Set<number>();
  for (const row of rows) {
    const site = siteName(row);
    if (site) {
      if (!["offer", "launch"].includes(row.update_type)) continue;
      const item = offerItem(row, site);
      if (!item) continue; // only a cash discount: never on the site
      const key = `${row.project_id}|${row.update_type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!input.asked.has(refOf(row))) publish.push({ row, item });
      continue;
    }
    if (hasName(row)) {
      // A project we have no page for: one question per name, whatever came about it.
      const key = `name|${nameKey(row.project_name)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const ref = `name|${nameKey(row.project_name)}`;
      if (input.asked.has(ref) || !["offer", "launch", "price_change", "payment_plan"].includes(row.update_type)) continue;
      const dev = NO_NAME.test(oneLine(row.developer)) ? "" : oneLine(row.developer);
      unclear.push({ row, item: {
        kind: "name", tool: "project_name_decide", label: `مشروع ${oneLine(row.project_name)}${dev ? ` (${dev})` : ""} مش على الموقع`,
        args: { key: nameKey(row.project_name), _ref: ref, _id: row.id, _dev: dev },
      } });
    } else if (["offer", "launch", "payment_plan"].includes(row.update_type) && !ALL_PROJECTS.test(`${row.headline_ar} ${row.details}`)) {
      const key = `dev|${nameKey(row.developer)}|${row.update_type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (input.asked.has(refOf(row))) continue;
      unclear.push({ row, item: {
        kind: "project", tool: "whatsapp_update_apply", label: `«${cut(label(row))}»`,
        args: { id: row.id, _ref: refOf(row) },
      } });
    }
  }
  // Both kinds get their turn: what is left waits for the next morning.
  const half = Math.ceil(MAX_ASKS / 2);
  const firstPublish = publish.slice(0, Math.max(half, MAX_ASKS - unclear.length));
  const chosen = [...firstPublish, ...unclear.slice(0, MAX_ASKS - firstPublish.length)];
  for (const { row } of chosen) askedIds.add(row.id);
  const askedAbout = new Set(chosen.map(({ row }) => `${row.project_id || nameKey(row.project_name) || nameKey(row.developer)}|${row.update_type}`));

  const missing = (input.desk?.missing ?? []).filter((row) => !input.asked.has(`missing|${row.project_id}|delivery`)).slice(0, 1).map((row): Item => ({
    kind: "missing", tool: "desk", label: `مشروع ${row.project}: ${row.units === 1 ? "وحدة مستنية" : row.units === 2 ? "وحدتين مستنيين" : row.units <= 10 ? `${row.units} وحدات مستنية` : `${row.units} وحدة مستنية`} ميعاد الاستلام`,
    args: { _ref: `missing|${row.project_id}|delivery`, _topic: "delivery", _project: row.project, _group: row.group_id, _group_name: row.group },
  }));

  // An offer without its last day is not written: the developer is asked when it ends. Two in one message at most.
  const ends = (input.desk?.ends ?? []).filter((row, i, all) => !input.asked.has(`offer_end|${row.project_id}|${row.key}`) && all.findIndex((other) => other.project_id === row.project_id) === i).slice(0, 2).map((row): Item => ({
    kind: "missing", tool: "desk", label: `عرض ${row.project} (${cut(row.line, 90)}) من غير تاريخ نهاية، فمكتبتوش`,
    args: { _ref: `offer_end|${row.project_id}|${row.key}`, _topic: "offer_end", _read: row.read, _offer: cut(row.line, 120), _project: row.project, _group: row.group_id, _group_name: row.group },
  }));

  // ---------- what changed: one line per project, the most important news of the newest messages ----------
  const since = Date.parse(input.since);
  const filed = (input.filed ?? []).slice(0, MAX_FILED), told = new Set((input.filed ?? []).map((row) => row.project));
  const best = new Map<string, News>();
  for (const row of rows) {
    if (!(Date.parse(text(row.arrived) || row.message_date) > since)) continue;
    const subject = row.project_id || nameKey(hasName(row) ? row.project_name : row.developer);
    // Its payment or cash discount is written already, and said under its own heading.
    if (told.has(row.project_id ?? "") && (row.update_type === "payment_plan" || (row.update_type === "offer" && !publicText(row.headline_ar)))) continue;
    if (askedIds.has(row.id) || askedAbout.has(`${subject}|${row.update_type}`)) continue;
    const kept = best.get(subject);
    if (!kept || (RANK[row.update_type] ?? 6) < (RANK[kept.update_type] ?? 6)) best.set(subject, row);
  }
  const lines: { rank: number; at: number; line: string }[] = [...best.values()].map((row) => {
    const name = about(row);
    const cash = row.update_type === "offer" && row.project_id && !publicText(row.headline_ar);
    return {
      rank: RANK[row.update_type] ?? 6, at: Date.parse(row.message_date),
      // A line that starts in English is shown jumbled on WhatsApp, so the project's name never opens it.
      line: `${name ? `مشروع ${name}: ${cut(short(label(row)))}` : cut(label(row))}${cash ? " (للكلام بس، مش على الموقع)" : ""}`,
    };
  });
  const byProject = new Map<string, PriceChange[]>();
  for (const change of input.prices) {
    if (change.before > 0 && change.after > 0 && change.before !== change.after) byProject.set(change.project, [...(byProject.get(change.project) ?? []), change]);
  }
  // One line for all of them: they are on the site already, and must not push the news out of the message.
  if (byProject.size) lines.push({ rank: 1.5, at: 0, line: pricesLine([...byProject]) });
  lines.sort((a, b) => a.rank - b.rank || b.at - a.at);

  // ---------- the message ----------
  const carry = input.desk?.carry ?? [], used = new Set([...carry.map((item) => item.n), ...(input.taken ?? [])]);
  let number = (input.from ?? 1) - 1;
  const give = (item: Item): Numbered => {
    do number++; while (used.has(number));
    return { ...item, n: number };
  };
  const items = [...chosen.map(({ item }) => item), ...missing, ...ends].map(give);
  // Each has a number only so that "رجع بتاع Rosail" finds it; nothing is asked about them.
  const written = filed.map((row) => give({ kind: "filed", tool: "payments", label: `${row.name}: ${cut(row.line, 160)}`, args: { read: row.read, filed: row } }));
  const listed = [...items, ...carry];
  const meetings = input.desk?.meetings ?? [], waiting = input.desk?.waiting ?? [];
  const out = ["صباح الخير يا أحمد، أنا الأدمن"];
  if (input.leadsStuck) out.push("", `⚠️ ${clients(input.leadsStuck)} من الموقع لسه ${input.leadsStuck === 1 ? "ما وصلش الـ CRM. بص عليه" : "ما وصلوش الـ CRM. بص عليهم"} في الأدمن.`);
  if (meetings.length) out.push("", "*المواعيد*", ...meetings.map((row) => `- ${row.when}: ${row.title} (جروب ${row.group})${row.proposed ? "، ولسه المطور ما أكدش" : ""}`));
  if (lines.length) {
    out.push("", "*اللي اتغير*", ...lines.slice(0, MAX_CHANGES).map(({ line }) => `- ${line}`));
    if (lines.length > MAX_CHANGES) out.push(`- وكمان ${newsWord(lines.length - MAX_CHANGES)} في الأدمن`);
  }
  if (written.length) {
    out.push("", "*كتبته لوحدي من رسايل المطورين*", ...written.map((item) => `- مشروع ${item.label}`));
    out.push("لو حاجة منهم مش مظبوطة قولي أرجعها.");
  }
  if (waiting.length) out.push("", "*سألت ولسه محدش رد*", ...waiting.slice(0, 3).map((row) => `- جروب ${row.group}: ${cut(row.body, 90)}`));
  if (listed.length) {
    out.push("", "*محتاج ردك*", ...listed.map((item) => `${item.n}. ${item.label}${item.kind === "fill" ? ". أكتب إيه؟" : (input.desk ? ASK_DEVELOPER[item.kind] : "") || ASK[item.kind] || ""}`));
    out.push("", "رد عليا عادي بكلامك.");
  } else out.push("", lines.length || meetings.length || waiting.length || written.length ? "مفيش حاجة محتاجة ردك النهارده." : "مفيش جديد، ومفيش حاجة محتاجاك النهارده.");
  return { message: out.join("\n"), items: [...items, ...written], quiet: !listed.length && !written.length && !lines.length && !meetings.length && !waiting.length && !input.leadsStuck };
}

/** He is not asked which project a name belongs to ("مش حافظ كل المشاريع"): the developer is, once he says yes. */
const ASK_DEVELOPER: Record<string, string> = { name: ". أسأل المطور ده جديد ولا تبع مشروع؟", project: " من غير اسم المشروع. أسأل المطور؟" };
const ASK: Record<string, string> = {
  offer: ". أنزّله؟",
  name: ". ده جديد، ولا تبع مشروع عندنا؟",
  project: " ده تبع أنهي مشروع؟",
  missing: ". أسأل المطور؟",
  ask: ". أبعته؟",
  meet: ". هتحضر؟",
  remind: "؟",
};

const newsWord = (n: number) => (n === 1 ? "خبر" : n === 2 ? "خبرين" : n <= 10 ? `${n} أخبار` : `${n} خبر`);
const clients = (n: number) => (n === 1 ? "عميل" : n === 2 ? "عميلين" : n <= 10 ? `${n} عملاء` : `${n} عميل`);
const MAX_PRICE_PROJECTS = 5;

/** "أسعار اتغيرت على الموقع: Hove (نزول 4.1%)، The Hillage (زيادة من 5% لـ 8%)". */
function pricesLine(projects: [string, PriceChange[]][]): string {
  const range = (values: number[]) => {
    const abs = values.map((v) => Math.max(Math.abs(v), 0.1)), low = Math.min(...abs), high = Math.max(...abs);
    return low === high ? `${high}%` : `من ${low}% لـ ${high}%`;
  };
  const parts = projects.map(([project, changes]) => {
    const pct = changes.map((c) => Math.round((c.after / c.before - 1) * 1000) / 10);
    const up = pct.filter((v) => v >= 0), down = pct.filter((v) => v < 0);
    const how = up.length && down.length ? `${up.length} زادوا و${down.length} نزلوا` : up.length ? `زيادة ${range(up)}` : `نزول ${range(down)}`;
    return { text: `${project} (${how})`, size: Math.max(...pct.map(Math.abs)) };
  }).sort((a, b) => b.size - a.size);
  const more = parts.length - MAX_PRICE_PROJECTS;
  return `أسعار اتغيرت على الموقع: ${parts.slice(0, MAX_PRICE_PROJECTS).map((part) => part.text).join("، ")}${more > 0 ? `، و${more} غيرهم` : ""}`;
}
