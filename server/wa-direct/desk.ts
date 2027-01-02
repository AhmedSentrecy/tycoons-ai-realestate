// The Admin's desk (Ahmed, 22 to 25 Dec 2026, plan/BRAIN_MAP.md section 4). Three jobs:
//   questions: something is missing -> the Admin drafts a question, Ahmed sends it ("ابعت 3"), rewrites it ("ابعت 3: ...",
//     sent word for word) or drops it. Two working hours with no answer: one reply of ❌️❌️❌️❌️ on the same question, once.
//   appointments: a developer invites him -> "هبلغ أحمد وأرد عليك", Ahmed picks the time, the Admin tells the developer
//     and writes it in her own calendar (wa_admin_calendar).
//   delivery dates: the answer to a question about them is read against the units that wait (delivery.ts) and written on them
//     at once; Ahmed is told and can correct it or take it back. An answer about a project's name is filed the same way.
//     Nothing of this goes on the site or to a developer by itself.
// She speaks to developers and Ahmed only, never to a client: every message here goes to a known group, or to Ahmed's own
// private chat (boss, 28 Dec 2026: what a waiting client needs, see waits.ts).
// Setting wa_admin_ask: "test" = what developers would get goes to Ahmed's group instead; "on" = their groups; else off.
import { checkReading, deliveryPrompt, isOneDelivery, partLines, sayDelivery, sayUnits, type Part, type Reading } from "./delivery.ts";
import { groupLabel, groupsFor, pickGroup, tellApart } from "./groups.ts";
import { afterWorkMinutes, cairoNow, inWorkHours, isPast, parseWhen, sayWhen, type When } from "./when.ts";

type Json = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
const oneLine = (value: unknown) => text(value).replace(/\s+/g, " ");
const cut = (value: unknown, max: number) => { const all = oneLine(value); return all.length <= max ? all : `${all.slice(0, max).replace(/\s+\S*$/, "")}…`; };

export const NUDGE = "❌️❌️❌️❌️";
const NUDGE_MINUTES = 120;

export interface DeskDeps {
  // deno-lint-ignore no-explicit-any
  db: { from: (table: string) => any };
  /** "test", "on" or anything else = off. */
  mode: string;
  /** Ahmed's own group. */
  home: string;
  /** Ahmed's own private chat, for what a waiting client needs. "" or missing = everything goes to his group. */
  boss?: string;
  /** Is this message from Ahmed's own number? His words in a developer's group are no answer and no invitation. */
  isOwner?: (payload: Json) => boolean;
  /** Sends to a group, as a reply when replyTo is given, and returns WhatsApp's id of the message. */
  send: (groupId: string, message: string, replyTo?: string) => Promise<string>;
  /** A reaction on a message, never a word. */
  react?: (messageId: string, emoji: string) => Promise<boolean>;
  /** Claude reads a developer's answer about a delivery date (delivery.ts) and returns its JSON. */
  read?: (prompt: string) => Promise<Json>;
  /** Files a "which project is this?" question from a developer's answer (commands.ts). "" = the answer does not say. */
  place?: (n: number, question: string, answer: string) => Promise<string>;
  now?: Date;
}
/** Where he is told about this question: his private chat when a client waits for the answer or when he asked it there, else his group. */
const toldAt = (deps: DeskDeps, thread: Json) => (deps.boss && (text((thread.back as Json | null)?.kind) === "client" || argsOf(thread)._private === true) ? deps.boss : deps.home);
const on = (deps: DeskDeps) => deps.mode === "on" || deps.mode === "test";

/** The one door to a developer's group. In test mode it opens on Ahmed's group instead. */
async function toDeveloper(deps: DeskDeps, group: { id: string; name: string }, message: string, replyTo = ""): Promise<string> {
  if (!on(deps)) throw new Error("desk_off");
  if (!/@g\.us$/.test(group.id)) throw new Error("not_a_group");
  if (deps.mode === "test") return await deps.send(deps.home, `(تجربة، مش متبعتة للمطور. كانت هتروح جروب ${group.name})\n${message}`);
  return await deps.send(group.id, message, replyTo || undefined);
}

// ---------- the questions, in his words ----------

/** The first draft of each question. Once he rewrites one, his own wording is used for that kind (setting wa_admin_phrases). */
export const DRAFTS: Record<string, string> = {
  name: "{greeting}، مشروع {project} ده مشروع جديد ولا مرحلة من مشروع موجود؟",
  project: "{greeting}، بخصوص «{news}»: ده على أنهي مشروع؟",
  delivery: "{greeting}، ممكن ميعاد استلام {project}؟",
};
const PHRASES_KEY = "wa_admin_phrases";
type Filling = { project?: string; news?: string };

export function fill(template: string, values: Filling, now: Date): string {
  const greeting = cairoNow(now).getUTCHours() < 12 ? "صباح الخير" : "مساء الخير";
  return template.replaceAll("{greeting}", greeting).replaceAll("{project}", values.project ?? "").replaceAll("{news}", values.news ?? "");
}

/** His own text as a template for the next question of its kind, or "" when it cannot be used for another project. */
export function learn(said: string, values: Filling): string {
  const project = text(values.project);
  if (!project || !said.toLowerCase().includes(project.toLowerCase()) || said.length > 300) return "";
  const at = said.toLowerCase().indexOf(project.toLowerCase());
  return `${said.slice(0, at)}{project}${said.slice(at + project.length)}`;
}

async function phrases(deps: DeskDeps): Promise<Record<string, string>> {
  const { data } = await deps.db.from("media_admin_settings").select("value").eq("key", PHRASES_KEY).maybeSingle();
  try { return JSON.parse(text(data?.value) || "{}") as Record<string, string>; } catch { return {}; }
}

export const wantsAsk = (value: string) => /^(?:ا|إ|أ)س[أا]ل(?:ه|هم|ي)?(?:\s+(?:ال)?(?:مطور|جروب|شركة|شركه))?$/.test(value.trim());

/** What he sees before anything goes to a developer. */
const shown = (group: string, body: string) => `هبعت لجروب ${group}:\n«${body}»\n\nأبعتها كده، ولا تحب تغيّر حاجة؟`;

/** He wants the draft in other words: the new draft is kept and shown. It is sent only when he says so after seeing it. */
export async function redraft(deps: DeskDeps, row: Json, said: string): Promise<string> {
  const args = (row.args as Json | null) ?? {}, group = text(args._group_name), body = said.trim();
  const { data, error } = await deps.db.from("wa_review_items").update({ label: `رسالة لجروب ${group}: «${cut(body, 160)}»`, args: { ...args, _text: body, _said: true } }).eq("id", row.id).eq("status", "open").select("id");
  if (error || !data?.length) throw new Error(error?.message || "taken_already");
  return shown(await nameOf(deps, args), body);
}

/** The draft's group, told apart from one that is called nearly the same. */
async function nameOf(deps: DeskDeps, args: Json): Promise<string> {
  const group = { id: text(args._group), name: text(args._group_name) }, near = await groupsFor(deps.db, text(args._project), group).catch(() => []);
  return tellApart(near.find((one) => one.id === group.id), near, group.name);
}

/** Questions of the last two days that did go out, from the record itself. They are no open questions: a number never reaches them. */
export async function sentQuestions(db: DeskDeps["db"], now = new Date()): Promise<Json[]> {
  const { data } = await db.from("wa_admin_threads").select("id,created_at,group_id,group_name,topic,body,back,state,answer").eq("kind", "question").in("state", ["sent", "nudged", "answered", "closed"])
    .gte("created_at", new Date(now.getTime() - 2 * 86_400_000).toISOString()).order("id", { ascending: false }).limit(6);
  return ((data ?? []) as Json[]).map((row) => ({
    n: 100_000 + Number(row.id), kind: "sent", created_at: row.created_at,
    label: `ALREADY SENT ${new Date(text(row.created_at)).toLocaleString("en-GB", { timeZone: "Africa/Cairo", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} to group ${text(row.group_name)}: «${cut(row.body, 300)}». ${text(row.answer) ? `The group wrote back: «${cut(row.answer, 200)}»` : "No answer yet"}${text(row.state) === "closed" ? ". Closed: it was the wrong group" : ""}`,
    args: { _thread: row.id, _group: row.group_id, _group_name: row.group_name, _project: argsOf(row)._project, _text: row.body, _topic: row.topic, _back: row.back },
  }));
}

/** A new message he asked for: a draft with its group, shown to him. It goes out only by his yes to it (sendQuestion). */
export async function compose(deps: DeskDeps, message: { group: string; project: string; text: string }, inPrivate = false): Promise<string> {
  if (!on(deps)) return "الكلام مع المطورين مقفول دلوقتي.";
  if (!message.text) return message.group ? `أكتب لجروب ${message.group} إيه؟` : "أكتب إيه، ولأنهي جروب؟";
  if (!message.group) return `هكتب:\n«${message.text}»\n\nأبعتها لأنهي جروب؟`;
  const { one, options, known } = await pickGroup(deps.db, message.group, "", { id: "", name: "" });
  if (!one) return `${known ? "عندي أكتر من جروب بالاسم ده. تقصد أنهي؟" : `ملقتش جروب اسمه ${message.group} في اللي بتابعهم. اسمه إيه على الواتساب؟`}${known ? `\n${options.map((group) => `- ${groupLabel(group)}`).join("\n")}` : ""}`;
  await askAhmed(deps, { kind: "ask", tool: "desk", label: `رسالة لجروب ${one.name}: «${cut(message.text, 160)}»`, args: { _group: one.id, _group_name: one.name, ...(message.project ? { _project: message.project } : {}), _text: message.text, _topic: "own", _back: { kind: "own", args: { ...(message.project ? { _project: message.project } : {}), ...(inPrivate ? { _private: true } : {}) } } } });
  return shown(groupLabel(one), message.text);
}

/** "ده الجروب الغلط": the same words for another group, as a draft he is shown. Nothing goes out here, and what was sent stays sent. */
export async function regroup(deps: DeskDeps, row: Json, said: string): Promise<string> {
  const args = (row.args as Json | null) ?? {}, current = { id: text(args._group), name: text(args._group_name) }, body = text(args._text);
  if (!on(deps)) throw new Error("desk_off");
  if (args._meet) return "ده رد على دعوة، فبيروح لنفس الجروب اللي بعتها.";
  const { one, options, known } = await pickGroup(deps.db, said, text(args._project), current);
  if (!one) {
    const list = options.length ? `\n${options.map((group) => `- ${groupLabel(group)}`).join("\n")}` : "";
    return `${said && !known ? `ملقتش جروب اسمه ${said} في اللي بتابعهم. ` : ""}تقصد أنهي جروب؟${list}`;
  }
  const next: Json = { ...args, _group: one.id, _group_name: one.name }, label = `رسالة لجروب ${one.name}: «${cut(body, 160)}»`;
  const name = tellApart(one, [one, ...options, { ...current, units: 0, who: "" }], one.name);
  if (text(row.kind) !== "sent") {
    const { data, error } = await deps.db.from("wa_review_items").update({ label, args: next }).eq("id", row.id).eq("status", "open").select("id");
    if (error || !data?.length) throw new Error(error?.message || "taken_already");
    return shown(name, body);
  }
  // Closed first: the wrong group gets no reminder, and the same correction handed over twice makes one draft.
  const { data, error } = await deps.db.from("wa_admin_threads").update({ state: "closed" }).eq("id", args._thread).in("state", ["sent", "nudged", "answered"]).select("id");
  if (error || !data?.length) throw new Error(error?.message || "taken_already");
  delete next._thread;
  await askAhmed(deps, { kind: "ask", tool: "desk", label, args: next });
  return `اللي راحت لجروب ${current.name} مقدرش أسحبها، ومش هفكرهم بيها.\n\n${shown(name, body)}`;
}

/** "3 اسأل": the question becomes a draft for him to send, in his words when he gave them. Returns what he is told. */
export async function propose(deps: DeskDeps, row: Json, said = ""): Promise<string> {
  const n = Number(row.n), args = (row.args as Json | null) ?? {}, kind = text(row.kind);
  if (!on(deps)) return `سؤال المطورين لسه مقفول.`;
  let group = { id: text(args._group), name: text(args._group_name) };
  let filling: Filling = { project: text(args._project) };
  if (!group.id) {
    const { data: news } = await deps.db.from("wa_project_updates").select("message_log_id,project_name,headline_ar,source_group").eq("id", Number(kind === "name" ? args._id : args.id)).maybeSingle();
    const { data: log } = news ? await deps.db.from("wa_message_log").select("group_id,group_name").eq("id", Number(news.message_log_id)).maybeSingle() : { data: null };
    group = { id: text(log?.group_id), name: text(log?.group_name) || text(news?.source_group) };
    filling = kind === "name" ? { project: text(news?.project_name) } : { news: cut(news?.headline_ar, 120) };
  }
  if (!/@g\.us$/.test(group.id)) return `مش عارفة الخبر ده جه من أنهي جروب، فمش هقدر أسأل.`;
  const topic = text(args._topic) || kind;
  const template = (await phrases(deps))[topic] || DRAFTS[topic];
  if (!template && !said) return `قولي أسألهم إيه عن ده؟`;
  const question = said.trim() || fill(template, filling, deps.now ?? new Date());
  const { error } = await deps.db.from("wa_review_items").update({
    kind: "ask", tool: "desk", label: `رسالة لجروب ${group.name}: «${cut(question, 160)}»`,
    args: { ...(text(args._ref) ? { _ref: args._ref } : {}), ...(text(args._project) ? { _project: args._project } : {}), _group: group.id, _group_name: group.name, _text: question, _said: Boolean(said), _topic: topic, _fill: filling, _back: { kind, label: row.label, tool: row.tool, args } },
  }).eq("id", row.id);
  if (error) throw new Error(error.message);
  return shown(await nameOf(deps, { _group: group.id, _group_name: group.name, _project: args._project }), question);
}

/** "ابعت 3" sends the draft; "ابعت 3: ..." sends his words exactly as he wrote them. */
export async function sendQuestion(deps: DeskDeps, row: Json, said = ""): Promise<string> {
  const args = (row.args as Json | null) ?? {}, now = deps.now ?? new Date();
  const group = { id: text(args._group), name: text(args._group_name) }, body = said || text(args._text), his = said || (args._said ? body : "");
  if (args._meet) return await setMeeting(deps, args, body);
  const messageId = await toDeveloper(deps, group, body);
  const { error } = await deps.db.from("wa_admin_threads").insert({
    kind: "question", state: deps.mode === "test" ? "test" : "sent", group_id: group.id, group_name: group.name, topic: text(args._topic), body, message_id: messageId || null,
    nudge_at: afterWorkMinutes(now, NUDGE_MINUTES).toISOString(), back: (args._back as Json | null) ?? {},
  });
  if (error) console.error("admin thread not saved", error.message);
  // Only the ready questions learn his wording: a follow-up fits its own answer, not the next project.
  const template = his && DRAFTS[text(args._topic)] ? learn(his, (args._fill as Filling | null) ?? {}) : "";
  if (template) {
    const value = JSON.stringify({ ...(await phrases(deps)), [text(args._topic)]: template });
    await deps.db.from("media_admin_settings").upsert({ key: PHRASES_KEY, value, updated_at: now.toISOString() });
  }
  return deps.mode === "test" ? "دي تجربة: الرسالة نزلت هنا بس، ومراحتش للمطور." : `اتبعتت لجروب ${group.name}. هبلغك أول ما يردوا.`;
}

/** Every 5 minutes: the one reminder of each question that got no answer, in working hours only. */
export async function nudge(deps: DeskDeps): Promise<number> {
  const now = deps.now ?? new Date();
  if (deps.mode !== "on" || !inWorkHours(now)) return 0;
  const { data } = await deps.db.from("wa_admin_threads").select("id,group_id,group_name,message_id,body,answer,back").eq("kind", "question").eq("state", "sent").lte("nudge_at", now.toISOString()).limit(20);
  let sent = 0;
  for (const row of (data ?? []) as Json[]) {
    // Claimed first, so two runs at once can never send it twice.
    const { data: mine } = await deps.db.from("wa_admin_threads").update({ state: "nudged" }).eq("id", row.id).eq("state", "sent").select("id");
    if (!mine?.length || !text(row.message_id)) continue;
    try {
      if (text(row.answer)) {
        const n = await askAhmed(deps, { kind: "remind", tool: "desk", label: `أفكر جروب ${text(row.group_name)} بالسؤال: «${cut(row.body, 90)}»`, args: { _thread: row.id } });
        await deps.send(toldAt(deps, row), `سألت جروب ${text(row.group_name)}: «${cut(row.body, 160)}»\nمحدش رد على السؤال نفسه، بس اتكتب في الجروب بعده:\n${cut(row.answer, 500)}\n\nده الرد، ولا أفكرهم بالسؤال؟ (${n})`);
        continue;
      }
      await toDeveloper(deps, { id: text(row.group_id), name: text(row.group_name) }, NUDGE, text(row.message_id));
      sent++;
    } catch (error) {
      console.error("admin nudge", row.id, text((error as Error)?.message));
    }
  }
  return sent;
}

/** He said the talk in the group was no answer: the same one reminder, now. */
export async function remind(deps: DeskDeps, row: Json): Promise<string> {
  const { data: thread } = await deps.db.from("wa_admin_threads").select("group_id,group_name,message_id,state").eq("id", Number((row.args as Json | null)?._thread)).maybeSingle();
  if (!thread || text(thread.state) !== "nudged" || !text(thread.message_id)) return `السؤال ده اتقفل خلاص.`;
  await toDeveloper(deps, { id: text(thread.group_id), name: text(thread.group_name) }, NUDGE, text(thread.message_id));
  return `فكرت جروب ${text(thread.group_name)}.`;
}

// ---------- what comes from a developer's group ----------

/** Words that invite by themselves. */
const STRONG = /(?:ب|ل)?دعوت(?:كم|ك)(?![\u0621-\u064a])|(?:ن|ت|بت|بن)دعو(?:كم|ا|ك)?(?![\u0621-\u064a])|سج(?:ل|لوا)\s*حضور|لت[أا]كيد حضوركم|\b(?:orientation|broker'?s?\s+event|join us|rsvp|you(?:'re| are) invited|invitation|invites? you)\b|[أاإ]ورينتيشن|[أاإ]وريانتيشن|[أاإ]ورينتشن/i;
/** Words that invite only with an hour or a place beside them. */
const WEAK = /مستني+ن?كم|مستنينكم|هنستن[اي]*كم|\bevent\b|[إاأ]ي?ف[ي]?نت/i;
const PLACE = /📍|اللوكيشن|\blocation\b|maps\.app|مقر|فندق|قاع[ةه]/i;
/** "I am at the office today, call me for a meeting", a thank you, a client's visit, a live video: not an invitation. */
const NOT_INVITE = /شكرا?\s*(?:جدا\s*)?ل|اللي حضر|امبارح|حضور العميل|\blive now\b|شغالين\s+(?:النهارد|انهارد)|\bavailable today\b/i;
const AVAILABLE = /(?:متواجد|موجود|متاح)[ةه]?(?:ين)?|\bavailable\b/i;
const OFFER = /[%٪]|خصم|عرض|عروض|مقدم|قسط|تقسيط|\b(?:offer|discount|price|prices|installments?|dp)\b/i;

/** An invitation to something with a date that has not passed, or null. */
export function inviteIn(body: string, now: Date): When | null {
  const all = text(body).replace(/[\u064B-\u0652]/g, "");
  if (all.length < 25 || NOT_INVITE.test(all)) return null;
  const strong = STRONG.test(all);
  if (!strong && (!WEAK.test(all) || AVAILABLE.test(all))) return null;
  const when = parseWhen(all, now);
  // "مستنيينكم" and "event" are in every offer too: without an invitation in words it needs a place, and an hour when it sells something.
  if (!strong && when && (!PLACE.test(all) || (OFFER.test(all) && !when.time))) return null;
  // Months ahead is an instalment or a delivery date, not an invitation.
  if (!when || isPast(when, now) || Date.parse(when.date) - now.getTime() > 60 * 86_400_000) return null;
  return when;
}

/** The line of the message that says what it is about. */
export function inviteTitle(body: string): string {
  const lines = text(body).split(/\n+/).map((line) => oneLine(line.replace(/https?:\/\/\S+/g, "").replace(/[*_~📅🗓📍⏰🕛🕕🕚🔥✨🚨🛑❤️🤍🎉🎪📌💥]+/gu, " "))).filter((line) => line.length >= 12);
  const told = lines.filter((line) => !/^(?:صباح|مساء|شركاء|السادة|hello|good|dear)|اللينك|\blink\b|contact me|^(?:مستني|هنستن)\S*(?:\s+(?:في|تنورونا|انهارده|و|بكره))*$/i.test(line));
  const best = told.find((line) => STRONG.test(line) && line.length >= 20) ?? told[0] ?? lines[0] ?? "";
  return cut(best.replace(/[،,.:؛!\s]+$/, ""), 110);
}

const WOMEN = /^(?:sara|sarah|mary|maryam|mariam|nada|noha|heba|hala|huda|hoda|dina|aya|esraa|israa|fatma|yasmin|yasmine|nour|nourhan|rana|reem|salma|shimaa|asmaa|amira|jaydaa|zahraa|ashrakt|ashraqat|nayraa|menna|mai|may|سارة|ساره|مريم|ماري|ندى|نهى|هبة|هاله|هالة|هدى|دينا|آية|ايه|إسراء|اسراء|فاطمة|ياسمين|نورهان|رنا|ريم|سلمى|شيماء|أسماء|اسماء|أميرة|اميرة|جيداء|زهراء|إشراقات|منة)$/i;
const MEN = /^(?:ahmed|ahmad|mohamed|mohammed|mahmoud|mostafa|mustafa|omar|amr|ali|hassan|hussein|khaled|karim|kareem|youssef|yousef|ibrahim|hatem|tarek|hany|shady|sherif|kirolos|kerolos|mina|abdelrahman|abdelrhman|hossam|islam|sefien|أحمد|احمد|محمد|محمود|مصطفى|عمر|عمرو|علي|حسن|حسين|خالد|كريم|يوسف|إبراهيم|ابراهيم|حاتم|طارق|هاني|شادي|شريف|كيرلس|مينا|عبدالرحمن|حسام|إسلام|اسلام)$/i;
/** "هبلغ أحمد وأرد عليك" / "عليكي", and "على حضرتك" when the name does not say. */
export function willTell(sender: string): string {
  const first = text(sender).split(/[\s_.|-]+/).find((word) => word.length > 1) ?? "";
  return `هبلغ أحمد وأرد ${WOMEN.test(first) ? "عليكي" : MEN.test(first) ? "عليك" : "على حضرتك"}`;
}

/** The message's own part of an id: "true_1203…@g.us_3EB0AA_2010…@c.us" and "3EB0AA" are the same message. */
const tail = (id: string) => { const parts = text(id).split("_"); return parts.length >= 3 ? parts[2] : parts.at(-1)!.split("@")[0]; };
/** The id of the message this one replies to. */
export function quotedId(payload: Json): string {
  const reply = (payload.replyTo ?? {}) as Json, info = ((payload._data ?? {}) as Json);
  return tail(text(reply.id) || text(info.quotedStanzaID) || text(((info.quotedMsg ?? {}) as Json).id));
}
const GREETING = /^[^\u0621-\u064aa-z]*(?:صباح|مساء|السلام عليكم|جمعة مباركة|good (?:morning|evening|afternoon)|hello|hi)(?![\u0621-\u064aa-z])[^\n]{0,40}$/i;
const LISTING = /\d[\d,.]{5,}|[%٪]|متر|\bsqm\b|\bbua\b|https?:/i;

/**
 * Numbers go on from one message to the next (after 60 they start again at 1), so "نفذ 2" written under an old message
 * can never carry out a different question of today. rows = the newest questions first.
 */
export function nextNumber(rows: Json[]): number {
  const last = Number(rows[0]?.n) || 0, taken = new Set(rows.filter((row) => text(row.status) === "open").map((row) => Number(row.n)));
  let n = last >= 60 ? 1 : last + 1;
  while (taken.has(n)) n++;
  return n;
}
const DEVELOPER_GROUP = /tai|t[ay]+c?oons?/i;
const OUR_GROUP = /sales|consultant|فريق|سيلز|admin|website/i;

/** A question to Ahmed that came up during the day: it takes the next number of the open list. */
export async function askAhmed(deps: DeskDeps, item: { kind: string; label: string; tool: string; args: Json }): Promise<number> {
  const batch = cairoNow(deps.now ?? new Date()).toISOString().slice(0, 10);
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data } = await deps.db.from("wa_review_items").select("n,status").order("id", { ascending: false }).limit(200);
    const n = nextNumber((data ?? []) as Json[]) + attempt;
    const { error } = await deps.db.from("wa_review_items").insert({ batch, n, status: "open", ...item });
    if (!error) return n;
    // Another question took the number in the same moment.
    if (text(error.code) !== "23505") throw new Error(error.message);
  }
  throw new Error("no_free_number");
}

/** A file sent without a reply: it names the project, or names nothing at all ("brochure.pdf" with no words). */
export function fileFits(args: Json, words: string, fileName: string): boolean {
  const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9\u0621-\u064a]+/g, "");
  const project = plain(text(args._project));
  if (project.length >= 3 && plain(`${words} ${fileName}`).includes(project)) return true;
  return !words && /brochure|layout|master\s*plan|floor\s*plan|بروشور|مخطط/i.test(fileName);
}

/** A client waits for it, or Ahmed wrote it himself: a file may be the answer. */
const wantsFile = (row: Json) => ["client", "own"].includes(text((row.back as Json | null)?.kind));

/** Two commas or more: the question asks for several things, and one answer may be only a part. */
const severalThings = (question: string) => (question.match(/[،,]/g)?.length ?? 0) >= 2;

/**
 * They answer in pieces (2 January 2027: "قفل الجنينه ممكن", and a minute later the file with the layout, which nobody told
 * him about). For three hours after the answer a file, a second reply on the question, or within half an hour a short
 * message, is told too. Three times at most, and an album of pictures is told once.
 */
async function afterAnswer(deps: DeskDeps, groupId: string, said: { body: string; words: string; file: Json | null; quoted: string; from: string }, now: Date): Promise<boolean> {
  if ((said.file && /audio|sticker/i.test(text(said.file.mimetype))) || (said.words && inviteIn(said.words, now))) return false;
  const { data } = await deps.db.from("wa_admin_threads").select("id,message_id,body,group_name,back,answer,answered_at").eq("group_id", groupId).eq("kind", "question").eq("state", "answered")
    .gte("answered_at", new Date(now.getTime() - 3 * 3600_000).toISOString()).order("id", { ascending: false }).limit(5);
  const rows = ((data ?? []) as Json[]).filter(wantsFile);
  const talk = said.words.length > 0 && said.words.length <= 300 && !LISTING.test(said.words) && !GREETING.test(said.words) && !AVAILABLE.test(said.words);
  const thread = said.quoted ? rows.find((row) => tail(text(row.message_id)) === said.quoted) : rows.find((row) => said.file || (talk && said.from && text((row.back as Json | null)?.by) === said.from && now.getTime() - Date.parse(text(row.answered_at)) <= 30 * 60_000));
  const back = (thread?.back ?? {}) as Json, told = Number(back.after) || 0;
  // The other pictures of an album come within the same minute.
  if (!thread || told >= 3 || (said.file && now.getTime() - Date.parse(text(back.after_at)) < 60_000)) return false;
  // Whoever writes the count first tells it.
  const { data: mine } = await deps.db.from("wa_admin_threads").update({ answer: `${text(thread.answer)} / ${said.body}`.slice(0, 2000), back: { ...back, after: told + 1, after_at: now.toISOString() } }).eq("id", thread.id)[told ? "eq" : "is"]("back->>after", told ? String(told) : null).select("id");
  if (!mine?.length) return false;
  const client = text(back.kind) === "client" ? `\nده عشان ${text(argsOf(thread)._client) || "العميل"} اللي مستني.` : "";
  await deps.send(toldAt(deps, thread), `*جروب ${text(thread.group_name)} بعت كمان* بعد ردهم على سؤالك\n${said.file ? `ملف${text(said.file.filename) ? `: ${cut(said.file.filename, 100)}` : " أو صورة"}${said.words ? `\n${cut(said.words, 300)}` : ""}\nهتلاقيه في الجروب نفسه.` : cut(said.words, 300)}${client}`);
  return true;
}

/** Looks at one message of a developer's group before anything else does. Reads only; the message goes on as usual. */
export async function fromDeveloper(deps: DeskDeps, event: Json): Promise<"answer" | "invite" | ""> {
  const payload = (event.payload ?? {}) as Json, groupId = text(payload.from), now = deps.now ?? new Date();
  // A file without a word is an answer too when it was asked for (a brochure, the layouts).
  const file = payload.hasMedia === true || payload.media ? (payload.media ?? {}) as Json : null, isPdf = /pdf/i.test(text(file?.mimetype)) || /\.pdf$/i.test(text(file?.filename));
  const words = text(payload.body), body = words || (file ? `[ملف${text(file.filename) ? `: ${text(file.filename)}` : ""}]` : "");
  if (!on(deps) || text(event.event) !== "message" || payload.fromMe === true || !/@g\.us$/.test(groupId) || groupId === deps.home || !body || deps.isOwner?.(payload)) return "";
  const sender = text(((payload._data as Json | undefined)?.Info as Json | undefined)?.PushName) || text(payload.notifyName), from = text(payload.participant) || sender;

  // ---------- an answer to a question of ours ----------
  const since = new Date(now.getTime() - 3 * 86_400_000).toISOString();
  const { data: open } = await deps.db.from("wa_admin_threads").select("id,message_id,topic,body,group_name,back,answer").eq("group_id", groupId).eq("kind", "question").in("state", ["sent", "nudged"]).gte("created_at", since).order("id", { ascending: false }).limit(10);
  const threads = (open ?? []) as Json[];
  const quoted = quotedId(payload);
  // A reply on the question itself is its answer. Other talk in the group counts only when it clearly answers a question
  // about a delivery date (read by Claude); otherwise it is kept beside the question, so that the reminder is not sent
  // over somebody who did answer: Ahmed looks first (see nudge).
  let thread = quoted ? threads.find((row) => tail(text(row.message_id)) === quoted) : undefined, read: Heard | undefined;
  // Only a client's question, or one he wrote himself, can be answered by a bare file; a delivery date or a project's name needs words.
  if (thread && !words && !wantsFile(thread)) thread = undefined;
  // The brochure he was asked for usually comes by itself, not as a reply on the question.
  if (!thread && !quoted && isPdf) thread = threads.find((row) => wantsFile(row) && fileFits(argsOf(row), words, text(file?.filename)));
  // Pictures and other files after a client's question may be the layouts: he is told once, and no reminder goes over them.
  if (!thread && !quoted && !words && file && !/audio|sticker/i.test(text(file.mimetype))) {
    for (const row of threads.filter((one) => wantsFile(one) && !text(one.answer))) {
      await deps.db.from("wa_admin_threads").update({ answer: body }).eq("id", row.id).in("state", ["sent", "nudged"]);
      await deps.send(toldAt(deps, row), `*جروب ${text(row.group_name)}* بعت ملف أو صورة بعد سؤالك${text((row.back as Json | null)?.kind) === "client" ? ` عشان ${text(argsOf(row)._client) || "العميل"}` : ""}. بص عليه، ممكن يكون المطلوب.`).catch(() => "");
    }
  }
  if (!thread && !quoted && words && threads.length && body.length <= 300 && !LISTING.test(body) && !GREETING.test(body) && !AVAILABLE.test(body)) {
    const about = threads.find((row) => deliveryProject(argsOf(row)));
    if (about) read = await hear(deps, about, body, true);
    if (read && ["dates", "mixed", "later"].includes(read.outcome)) thread = about;
    else for (const row of threads) {
      // A client waits for this one: what they write next in the group is told at once, once. The question stays open.
      if (text((row.back as Json | null)?.kind) === "client" && !text(row.answer)) await deps.send(toldAt(deps, row), `*كلام في جروب ${text(row.group_name)}* بعد سؤالك عشان ${text(argsOf(row)._client) || "العميل"}:\n${cut(body, 500)}\n\nلو ده الرد كلم العميل، ولو لأ هفكرهم بالسؤال.`).catch(() => "");
      await deps.db.from("wa_admin_threads").update({ answer: cut(`${text(row.answer) ? `${text(row.answer)} / ` : ""}${body}`, 600) }).eq("id", row.id).in("state", ["sent", "nudged"]);
    }
  }
  if (thread) {
    const { data: mine } = await deps.db.from("wa_admin_threads").update({ state: "answered", answer: body.slice(0, 2000), answered_at: now.toISOString(), back: { ...((thread.back as Json | null) ?? {}), by: from } }).eq("id", thread.id).in("state", ["sent", "nudged"]).select("id");
    if (!mine?.length) return "";
    // A thank you without a word.
    if (deps.mode === "on") await deps.react?.(text(payload.id), "👍");
    const back = (thread.back ?? {}) as Json, head = answerHead(thread, body);
    if (deliveryProject(argsOf(thread))) await onDelivery(deps, thread, body, head, read);
    else if (["name", "project"].includes(text(back.kind))) {
      const n = await askAhmed(deps, { kind: text(back.kind), label: text(back.label), tool: text(back.tool), args: (back.args as Json) ?? {} });
      const placed = await deps.place?.(n, text(thread.body), body.slice(0, 1500)).catch((error) => { console.error("admin place", text((error as Error)?.message)); return ""; });
      await deps.send(deps.home, `${head}\n\n${placed || (text(back.kind) === "name" ? "مش واضح من الرد ده جديد ولا تبع مشروع عندنا. أسألهم تاني؟" : "مش واضح من الرد تبع أنهي مشروع. أسألهم تاني؟")}${placed && !placed.endsWith("؟") ? "" : ` (${n})`}`);
    } else await deps.send(toldAt(deps, thread), text(back.kind) === "client" ? `${head}\n\nده عشان ${text(argsOf(thread)._client) || "العميل"} اللي مستني.${file ? " الملف في جروب المطور." : ""}` : `${head}${file ? "\n\nالملف في جروب المطور." : severalThings(text(thread.body)) ? "\n\nكنا سألنا عن أكتر من حاجة. لو لسه ناقص حاجة ومبعتوهاش، قولي أفكرهم." : ""}`);
    return "answer";
  }
  if (await afterAnswer(deps, groupId, { body, words, file, quoted, from }, now)) return "answer";

  if (!words) return "";

  // ---------- an invitation ----------
  const when = inviteIn(body, now);
  if (!when) return "";
  const { data: group } = await deps.db.from("wa_groups").select("name,track").eq("group_id", groupId).maybeSingle();
  // Only the developers' groups we follow: our own team's group, or one that was switched off, never gets a word.
  if (group?.track !== true || !DEVELOPER_GROUP.test(text(group.name)) || OUR_GROUP.test(text(group.name))) return "";
  const name = text(group.name);
  // The same invitation comes again and again, in one group or in two of the same developer: one appointment for the day.
  const topic = `${deps.mode === "test" ? "test:" : ""}${when.date}`;
  const { data: known } = await deps.db.from("wa_admin_threads").select("id,group_name").eq("kind", "invite").eq("topic", topic).limit(50);
  if (((known ?? []) as Json[]).some((row) => oneLine(row.group_name) === oneLine(name))) return "";
  const title = inviteTitle(body);
  const { data: saved, error } = await deps.db.from("wa_admin_threads").insert({
    kind: "invite", state: deps.mode === "test" ? "test" : "sent", group_id: groupId, group_name: name, topic, body: body.slice(0, 2000), message_id: text(payload.id) || null,
  }).select("id").maybeSingle();
  // The table keeps one invitation per group and day: the same message handed over twice stops here.
  if (text(error?.code) === "23505") return "";
  if (error) throw new Error(error.message);
  await toDeveloper(deps, { id: groupId, name }, willTell(sender), text(payload.id)).catch((err) => console.error("admin invite reply", text((err as Error)?.message)));
  const n = await askAhmed(deps, {
    kind: "meet", tool: "desk", label: `ميعاد من جروب ${name}: ${title}، ${sayWhen(when)}`,
    args: { _thread: saved?.id ?? null, _group: groupId, _group_name: name, _title: title, _day: when.date, _time: when.time, _message: text(payload.id) },
  });
  await deps.send(deps.home, `*ميعاد من جروب ${name}*\n${title}\nالميعاد: ${sayWhen(when)}\n\nهتحضر، ولا يناسبك ميعاد تاني؟ (${n})`);
  return "invite";
}

// ---------- delivery dates ----------

export const answerHead = (thread: Json, body: string) => `*رد من جروب ${text(thread.group_name)}*\nالسؤال: ${cut(thread.body, 160)}\nالرد: ${cut(text(body).split(/\s*\n\s*/).join("، "), 600)}`;

/** The project whose units wait for a delivery date, from the question's reference ("missing|<project>|delivery"). */
const deliveryProject = (args: Json) => /^missing\|([^|]+)\|delivery$/.exec(text(args._ref))?.[1] ?? "";

async function waitingUnits(deps: DeskDeps, projectId: string): Promise<Json[]> {
  const { data, error } = await deps.db.from("wa_unit_inbox").select("id,unit_type,phase,area_sqm,bedrooms_text,starting_price").eq("project_id", projectId).eq("status", "pending").is("delivery_text", null).order("id").limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as Json[];
}

/** What to keep of the question for whatever comes next about it. before = what was said, oldest first. */
const carried = (args: Json, before: string[]) => ({ _ref: args._ref, _project: args._project, _group: args._group, _group_name: args._group_name, _topic: "delivery_more", _before: before.slice(-6) });

const argsOf = (thread: Json) => ((thread.back as Json | null)?.args as Json | null) ?? {};
type Heard = Reading & { units: Json[] };

/** Reads an answer (the developer's, or Ahmed's own words) against the units. loose = it was not a reply on the question. */
async function readDelivery(deps: DeskDeps, args: Json, question: string, answer: string, units: Json[], loose = false): Promise<Reading> {
  try {
    if (!deps.read) throw new Error("no_reader");
    return checkReading(await deps.read(deliveryPrompt({ project: text(args._project), question, before: (args._before as string[] | undefined) ?? [], answer, units, loose })), units, deps.now ?? new Date());
  } catch (error) {
    console.error("admin delivery", text((error as Error)?.message));
    return { outcome: "unread", parts: [], question: "", says: "" };
  }
}

async function hear(deps: DeskDeps, thread: Json, body: string, loose = false): Promise<Heard> {
  const args = argsOf(thread), units = await waitingUnits(deps, deliveryProject(args));
  if (!units.length) return { outcome: "unread", parts: [], question: "", says: "", units };
  return { ...(await readDelivery(deps, args, text(thread.body), body.slice(0, 1500), units, loose)), units };
}

/** The developer answered: she writes what is clear by herself and tells Ahmed; only what has no date in it comes back as a question. */
export async function onDelivery(deps: DeskDeps, thread: Json, body: string, head: string, heard?: Heard): Promise<void> {
  const args = argsOf(thread), project = text(args._project), { units, ...read } = heard ?? await hear(deps, thread, body);
  if (!units.length) return void await deps.send(deps.home, `${head}\n\nمفيش وحدات مستنية الميعاد ده دلوقتي، فمش محتاجة منك حاجة.`);
  if (read.outcome === "later") {
    // They will come back: the question stays open for the next reply, without a ❌.
    await deps.db.from("wa_admin_threads").update({ state: "nudged" }).eq("id", thread.id);
    return void await deps.send(deps.home, `${head}\n\n${read.says || "هيشوفوا ويردوا."} هبلغك أول ما يردوا.`);
  }
  const keep = carried(args, [...((args._before as string[] | undefined) ?? []), `Question: ${cut(thread.body, 300)}`, `Answer: ${cut(body, 600)}`]);
  if (read.outcome === "dates" || read.outcome === "mixed") {
    const ids = await writeDelivery(deps, deliveryProject(args), read.parts);
    const why = read.outcome === "mixed" ? "قالوا أكتر من ميعاد وما حددوش أنهي وحدات، فأخدت الأقل.\n" : "";
    await keepWritten(deps, keep, read.parts, ids);
    return void await deps.send(deps.home, `${head}\n\n${why}${wrote(project, read.parts, ids, units)}`);
  }
  if (read.outcome === "unclear") {
    const group = text(args._group_name) || text(thread.group_name);
    const n = await askAhmed(deps, {
      kind: "ask", tool: "desk", label: `رسالة لجروب ${group}: «${cut(read.question, 160)}»`,
      args: { ...keep, _text: read.question, _back: { kind: "fill", tool: "desk", label: `ميعاد استلام ${project}`, args: keep } },
    });
    return void await deps.send(deps.home, `${head}\n\n${read.says}\nأبعتلهم السؤال ده؟ (${n})\n«${read.question}»`);
  }
  const n = await askAhmed(deps, { kind: "fill", tool: "desk", label: `ميعاد استلام ${project}: ${sayUnits(units.length)} من غير ميعاد`, args: keep });
  await deps.send(deps.home, `${head}\n\nمش قادرة أحدد منه الاستلام. تقولي أكتب إيه، ولا أسألهم تاني؟ (${n})`);
}

/** Only units that still wait: one that got its own date since, or was decided, is left alone. Returns the units written. */
async function writeDelivery(deps: DeskDeps, projectId: string, parts: Part[]): Promise<number[]> {
  const written: number[] = [];
  for (const part of parts) {
    const { data, error } = await deps.db.from("wa_unit_inbox").update({ delivery_text: part.delivery, updated_at: (deps.now ?? new Date()).toISOString() }).in("id", part.ids).eq("project_id", projectId).eq("status", "pending").is("delivery_text", null).select("id");
    if (error) throw new Error(error.message);
    written.push(...((data ?? []) as Json[]).map((unit) => Number(unit.id)));
  }
  return written;
}

const forUnits = (parts: Part[], ids: number[]) => parts.map((part) => ({ ...part, ids: part.ids.filter((id) => ids.includes(id)) })).filter((part) => part.ids.length);

/** What she wrote stays at hand for a few days, so "لا خليها سنتين" and "رجعها" work on exactly those units. */
async function keepWritten(deps: DeskDeps, keep: Json, parts: Part[], ids: number[]) {
  const done = forUnits(parts, ids);
  // What was still open about the same date (a follow-up he did not send yet) is answered now.
  const { data } = await deps.db.from("wa_review_items").select("id,args").eq("status", "open").in("kind", ["ask", "fill", "filled"]).limit(100);
  const old = ((data ?? []) as Json[]).filter((row) => text((row.args as Json | null)?._ref) === text(keep._ref)).map((row) => row.id);
  if (done.length && old.length) await deps.db.from("wa_review_items").update({ status: "done", result: "answered", decided_at: (deps.now ?? new Date()).toISOString() }).in("id", old).eq("status", "open");
  if (done.length) await askAhmed(deps, { kind: "filled", tool: "desk", label: `اتكتب استلام ${text(keep._project)}: ${done.map((part) => `${sayDelivery(part.delivery)} على ${sayUnits(part.ids.length)}`).join("، ")}`, args: { ...keep, _parts: done } });
}

function wrote(project: string, parts: Part[], ids: number[], units: Json[]): string {
  const done = forUnits(parts, ids), left = units.length - ids.length;
  if (!done.length) return `الوحدات دي في ${project} اتكتبلها ميعاد قبل كده.`;
  const what = done.length === 1 ? `✅ كتبت الاستلام «${sayDelivery(done[0].delivery)}» على ${sayUnits(ids.length)} في ${project}.` : `✅ كتبت الاستلام في ${project}:\n${partLines(done, units).join("\n")}`;
  return `${what}${left > 0 ? `\nويفضل ${sayUnits(left)} من غير ميعاد.` : ""}\nلو مش مظبوط قولي الصح. ومش هينزلوا على الموقع غير بموافقتك.`;
}

/**
 * Ahmed gives a delivery date himself: one date = every unit that waits; "الدوبلكس سنتين والباقي سنة" is read like a
 * developer's answer. On what she already wrote (kind "filled") it corrects exactly those units.
 */
export async function fillDelivery(deps: DeskDeps, row: Json, value = ""): Promise<{ said: string; done: boolean; ids: number[] }> {
  const args = (row.args as Json | null) ?? {}, projectId = deliveryProject(args), project = text(args._project), again = text(row.kind) === "filled";
  const not = (said: string) => ({ said, done: false, ids: [] as number[] });
  if (!projectId) return not("دي مش عن ميعاد استلام. قولي أكتب إيه وعلى أنهي مشروع؟");
  if (!value) return not(again ? "ده مكتوب خلاص. تحب أغيّره لإيه؟" : "أكتب الاستلام إمتى؟");
  const units = again ? await writtenUnits(deps, projectId, args) : await waitingUnits(deps, projectId);
  if (!units.length) return { said: again ? `وحدات ${project} دي اتغيرت أو اتوافق عليها بعدها، فملمستهاش.` : `مفيش وحدات في ${project} مستنية ميعاد دلوقتي.`, done: true, ids: [] };
  let parts: Part[] = [{ delivery: value, ids: units.map((unit) => Number(unit.id)) }];
  if (!isOneDelivery(value)) {
    const read = await readDelivery(deps, args, "What is the delivery date? (Ahmed himself answers)", value, units);
    if (read.outcome !== "dates" && read.outcome !== "mixed") return not("مش واضحلي أنهي وحدات وأنهي ميعاد. قولهالي بشكل تاني؟");
    parts = read.parts;
  }
  // A correction empties only what the new words cover, then writes like the first time.
  if (again) await emptyDelivery(deps, projectId, units.filter((unit) => parts.some((part) => part.ids.includes(Number(unit.id)))));
  const ids = await writeDelivery(deps, projectId, parts);
  await keepWritten(deps, carried(args, (args._before as string[] | undefined) ?? []), parts, ids);
  return { said: wrote(project, parts, ids, units), done: true, ids };
}

/** The units she wrote, as long as they still say what she wrote and nobody decided them. */
async function writtenUnits(deps: DeskDeps, projectId: string, args: Json): Promise<Json[]> {
  const out: Json[] = [];
  for (const part of (args._parts as Part[] | undefined) ?? []) {
    const { data, error } = await deps.db.from("wa_unit_inbox").select("id,unit_type,phase,area_sqm,bedrooms_text,starting_price,delivery_text").in("id", part.ids).eq("project_id", projectId).eq("status", "pending").eq("delivery_text", part.delivery);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as Json[]));
  }
  return out;
}

async function emptyDelivery(deps: DeskDeps, projectId: string, units: Json[]) {
  for (const delivery of new Set(units.map((unit) => text(unit.delivery_text)))) {
    const ids = units.filter((unit) => text(unit.delivery_text) === delivery).map((unit) => Number(unit.id));
    const { error } = await deps.db.from("wa_unit_inbox").update({ delivery_text: null, updated_at: (deps.now ?? new Date()).toISOString() }).in("id", ids).eq("project_id", projectId).eq("status", "pending").eq("delivery_text", delivery);
    if (error) throw new Error(error.message);
  }
}

/** "رجعها": the units she wrote are without a date again. */
export async function undoDelivery(deps: DeskDeps, row: Json): Promise<string> {
  const args = (row.args as Json | null) ?? {}, projectId = deliveryProject(args), units = await writtenUnits(deps, projectId, args);
  if (!units.length) return `وحدات ${text(args._project)} دي اتغيرت أو اتوافق عليها بعدها، فملمستهاش.`;
  await emptyDelivery(deps, projectId, units);
  return `رجعت ${sayUnits(units.length)} في ${text(args._project)} من غير ميعاد استلام.`;
}

/** He accepted their time or picked another: her answer to the developer is written and shown to him first. */
export async function draftMeeting(deps: DeskDeps, row: Json, value = ""): Promise<string> {
  const args = (row.args as Json | null) ?? {}, now = deps.now ?? new Date();
  const theirs: When = { date: text(args._day), time: text(args._time) };
  const his = value ? parseWhen(value, now) : theirs;
  if (!his) return "مش واضحلي الميعاد. قولي اليوم والساعة؟";
  if (isPast(his, now)) return "الميعاد ده عدّى. قولي يوم وساعة تانيين؟";
  const same = his.date === theirs.date && (!his.time || his.time === theirs.time), when = same ? theirs : his;
  const body = same ? `أحمد هيحضر إن شاء الله، ${sayWhen(when)}` : `أحمد يناسبه ${sayWhen(when)}. مناسب ليكم؟`, group = text(args._group_name);
  const { data, error } = await deps.db.from("wa_review_items").update({
    kind: "ask", label: `رد على دعوة جروب ${group} (${text(args._title)}): «${body}»`,
    args: { _group: args._group, _group_name: group, _text: body, _meet: { ...args, _day: when.date, _time: when.time, _same: same } },
  }).eq("id", row.id).eq("status", "open").select("id");
  if (error || !data?.length) throw new Error(error?.message || "taken_already");
  return shown(group, body);
}

/** He approved the answer: the developer is told, and the appointment goes in the Admin's calendar. */
async function setMeeting(deps: DeskDeps, args: Json, body: string): Promise<string> {
  const meet = args._meet as Json, when: When = { date: text(meet._day), time: text(meet._time) };
  const group = { id: text(args._group), name: text(args._group_name) };
  await toDeveloper(deps, group, body, text(meet._message));
  const { error } = await deps.db.from("wa_admin_calendar").insert({
    day: when.date, at_time: when.time, title: text(meet._title), group_id: group.id, group_name: group.name, thread_id: Number(meet._thread) || null, state: meet._same ? "confirmed" : "proposed",
  });
  if (Number(meet._thread)) await deps.db.from("wa_admin_threads").update({ state: "closed" }).eq("id", Number(meet._thread));
  if (error) console.error("admin calendar not saved", error.message);
  return `${deps.mode === "test" ? "دي تجربة: الرد نزل هنا بس" : `بلغت جروب ${group.name}`}${error ? "، بس الميعاد ما اتسجلش عندي" : "، وسجلت الميعاد"}: ${sayWhen(when)}.`;
}
