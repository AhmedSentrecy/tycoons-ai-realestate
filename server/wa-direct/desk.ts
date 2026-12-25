// The Admin's desk (Ahmed, 22 to 25 Dec 2026, plan/BRAIN_MAP.md section 4). Three jobs:
//   questions: something is missing -> the Admin drafts a question, Ahmed sends it ("ابعت 3"), rewrites it ("ابعت 3: ...",
//     sent word for word) or drops it. Two working hours with no answer: one reply of ❌️❌️❌️❌️ on the same question, once.
//   appointments: a developer invites him -> "هبلغ أحمد وأرد عليك", Ahmed picks the time, the Admin tells the developer
//     and writes it in her own calendar (wa_admin_calendar).
//   delivery dates: the answer to a question about them is read against the units that wait (delivery.ts), and she comes with
//     a proposal: write it on those units, or the next question to the developer. Each needs his yes.
// She speaks to developers and Ahmed only, never to a client: every message here goes to a known group, never a person.
// Setting wa_admin_ask: "test" = what developers would get goes to Ahmed's group instead; "on" = their groups; else off.
import { checkReading, deliveryPrompt, isOneDelivery, proposal, sayDelivery, sayUnits, type Part, type Reading } from "./delivery.ts";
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
  /** Is this message from Ahmed's own number? His words in a developer's group are no answer and no invitation. */
  isOwner?: (payload: Json) => boolean;
  /** Sends to a group, as a reply when replyTo is given, and returns WhatsApp's id of the message. */
  send: (groupId: string, message: string, replyTo?: string) => Promise<string>;
  /** A reaction on a message, never a word. */
  react?: (messageId: string, emoji: string) => Promise<boolean>;
  /** Claude reads a developer's answer about a delivery date (delivery.ts) and returns its JSON. */
  read?: (prompt: string) => Promise<Json>;
  now?: Date;
}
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
  return shown(group, body);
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
  return shown(group.name, question);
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
  const { data } = await deps.db.from("wa_admin_threads").select("id,group_id,group_name,message_id,body,answer").eq("kind", "question").eq("state", "sent").lte("nudge_at", now.toISOString()).limit(20);
  let sent = 0;
  for (const row of (data ?? []) as Json[]) {
    // Claimed first, so two runs at once can never send it twice.
    const { data: mine } = await deps.db.from("wa_admin_threads").update({ state: "nudged" }).eq("id", row.id).eq("state", "sent").select("id");
    if (!mine?.length || !text(row.message_id)) continue;
    try {
      if (text(row.answer)) {
        const n = await askAhmed(deps, { kind: "remind", tool: "desk", label: `أفكر جروب ${text(row.group_name)} بالسؤال: «${cut(row.body, 90)}»`, args: { _thread: row.id } });
        await deps.send(deps.home, `سألت جروب ${text(row.group_name)}: «${cut(row.body, 160)}»\nمحدش رد على السؤال نفسه، بس اتكتب في الجروب بعده:\n${cut(row.answer, 500)}\n\nده الرد، ولا أفكرهم بالسؤال؟ (${n})`);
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

/** Looks at one message of a developer's group before anything else does. Reads only; the message goes on as usual. */
export async function fromDeveloper(deps: DeskDeps, event: Json): Promise<"answer" | "invite" | ""> {
  const payload = (event.payload ?? {}) as Json, groupId = text(payload.from), body = text(payload.body), now = deps.now ?? new Date();
  if (!on(deps) || text(event.event) !== "message" || payload.fromMe === true || !/@g\.us$/.test(groupId) || groupId === deps.home || !body || deps.isOwner?.(payload)) return "";
  const sender = text(((payload._data as Json | undefined)?.Info as Json | undefined)?.PushName) || text(payload.notifyName);

  // ---------- an answer to a question of ours ----------
  const since = new Date(now.getTime() - 3 * 86_400_000).toISOString();
  const { data: open } = await deps.db.from("wa_admin_threads").select("id,message_id,topic,body,group_name,back,answer").eq("group_id", groupId).eq("kind", "question").in("state", ["sent", "nudged"]).gte("created_at", since).order("id", { ascending: false }).limit(10);
  const threads = (open ?? []) as Json[];
  const quoted = quotedId(payload);
  // Only a reply on the question itself is its answer. Other talk in the group is kept beside it, so that the reminder
  // is not sent over somebody who did answer: Ahmed looks first (see nudge).
  const thread = quoted ? threads.find((row) => tail(text(row.message_id)) === quoted) : undefined;
  if (!thread && !quoted && threads.length && body.length <= 300 && !LISTING.test(body) && !GREETING.test(body) && !AVAILABLE.test(body)) {
    for (const row of threads) await deps.db.from("wa_admin_threads").update({ answer: cut(`${text(row.answer) ? `${text(row.answer)} / ` : ""}${body}`, 600) }).eq("id", row.id).in("state", ["sent", "nudged"]);
  }
  if (thread) {
    const { data: mine } = await deps.db.from("wa_admin_threads").update({ state: "answered", answer: body.slice(0, 2000), answered_at: now.toISOString() }).eq("id", thread.id).in("state", ["sent", "nudged"]).select("id");
    if (!mine?.length) return "";
    // A thank you without a word. Only on the reply to her own question.
    if (deps.mode === "on") await deps.react?.(text(payload.id), "👍");
    const back = (thread.back ?? {}) as Json, head = answerHead(thread, body);
    if (deliveryProject((back.args as Json | null) ?? {})) await onDelivery(deps, thread, body, head);
    else if (["name", "project"].includes(text(back.kind))) {
      const n = await askAhmed(deps, { kind: text(back.kind), label: text(back.label), tool: text(back.tool), args: (back.args as Json) ?? {} });
      await deps.send(deps.home, `${head}\n\n${text(back.kind) === "name" ? "كده ده مشروع جديد، ولا تبع مشروع عندنا؟" : "أسجله على أنهي مشروع؟"} (${n})`);
    } else await deps.send(deps.home, head);
    return "answer";
  }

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

/** Reads an answer (the developer's, or Ahmed's own words) against the waiting units. */
async function readDelivery(deps: DeskDeps, args: Json, question: string, answer: string, units: Json[]): Promise<Reading> {
  try {
    if (!deps.read) throw new Error("no_reader");
    return checkReading(await deps.read(deliveryPrompt({ project: text(args._project), question, before: (args._before as string[] | undefined) ?? [], answer, units })), units);
  } catch (error) {
    console.error("admin delivery", text((error as Error)?.message));
    return { outcome: "unread", parts: [], question: "", says: "" };
  }
}

/** The developer answered: she tells Ahmed what it means and what she proposes. */
export async function onDelivery(deps: DeskDeps, thread: Json, body: string, head: string): Promise<void> {
  const args = ((thread.back as Json | null)?.args as Json | null) ?? {}, project = text(args._project);
  const units = await waitingUnits(deps, deliveryProject(args));
  if (!units.length) return void await deps.send(deps.home, `${head}\n\nمفيش وحدات مستنية الميعاد ده دلوقتي، فمش محتاجة منك حاجة.`);
  const read = await readDelivery(deps, args, text(thread.body), body.slice(0, 1500), units);
  if (read.outcome === "later") {
    // They will come back: the question stays open for the next reply, without a ❌.
    await deps.db.from("wa_admin_threads").update({ state: "nudged" }).eq("id", thread.id);
    return void await deps.send(deps.home, `${head}\n\n${read.says || "هيشوفوا ويردوا."} هبلغك أول ما يردوا.`);
  }
  const keep = carried(args, [...((args._before as string[] | undefined) ?? []), `Question: ${cut(thread.body, 300)}`, `Answer: ${cut(body, 600)}`]);
  if (read.outcome === "unclear") {
    const group = text(args._group_name) || text(thread.group_name);
    const n = await askAhmed(deps, {
      kind: "ask", tool: "desk", label: `رسالة لجروب ${group}: «${cut(read.question, 160)}»`,
      args: { ...keep, _text: read.question, _back: { kind: "fill", tool: "desk", label: `ميعاد استلام ${project}`, args: keep } },
    });
    return void await deps.send(deps.home, `${head}\n\n${read.says}\nأبعتلهم السؤال ده؟ (${n})\n«${read.question}»`);
  }
  const what = read.outcome === "dates" ? proposal(project, read.parts, units) : `مش قادرة أحدد منه الاستلام. تقولي أكتب إيه، ولا أسألهم تاني؟`;
  const n = await askAhmed(deps, { kind: "fill", tool: "desk", label: fillLabel(project, read.parts, units.length), args: { ...keep, ...(read.parts.length ? { _parts: read.parts } : {}) } });
  await deps.send(deps.home, `${head}\n\n${what} (${n})`);
}

const fillLabel = (project: string, parts: Part[], waiting: number) => (parts.length
  ? `كتابة ميعاد الاستلام في ${project}: ${parts.map((part) => `${sayDelivery(part.delivery)} على ${sayUnits(part.ids.length)}`).join("، ")}`
  : `ميعاد استلام ${project}: ${sayUnits(waiting)} من غير ميعاد`);

/**
 * His answer about a delivery date. value "" = yes to what she proposed; one date = write it on every unit that waits;
 * anything longer ("الدوبلكس سنتين والباقي سنة") is read like a developer's answer and shown to him first.
 * done = it is written, and the question is finished.
 */
export async function fillDelivery(deps: DeskDeps, row: Json, value = ""): Promise<{ said: string; done: boolean; ids: number[] }> {
  const args = (row.args as Json | null) ?? {}, projectId = deliveryProject(args), project = text(args._project);
  const not = (said: string) => ({ said, done: false, ids: [] as number[] });
  if (!projectId) return not("دي مش عن ميعاد استلام. قولي أكتب إيه وعلى أنهي مشروع؟");
  const units = await waitingUnits(deps, projectId);
  if (!units.length) return { said: `مفيش وحدات في ${project} مستنية ميعاد دلوقتي.`, done: true, ids: [] };
  let parts = value ? [] : ((args._parts as Part[] | undefined) ?? []);
  if (!value && !parts.length) return not("أكتب الاستلام إمتى؟");
  if (value && isOneDelivery(value)) parts = [{ delivery: value, ids: units.map((unit) => Number(unit.id)) }];
  else if (value) {
    const read = await readDelivery(deps, args, "What is the delivery date? (Ahmed himself answers)", value, units);
    if (read.outcome !== "dates") return not("مش واضحلي أنهي وحدات وأنهي ميعاد. قولهالي بشكل تاني؟");
    const { data, error } = await deps.db.from("wa_review_items").update({ kind: "fill", tool: "desk", label: fillLabel(project, read.parts, units.length), args: { ...carried(args, (args._before as string[] | undefined) ?? []), _parts: read.parts } }).eq("id", row.id).eq("status", "open").select("id");
    if (error || !data?.length) throw new Error(error?.message || "taken_already");
    return not(proposal(project, read.parts, units));
  }
  const written: number[] = [];
  for (const part of parts) {
    // Only units that still wait: one that got its own date since, or was decided, is left alone.
    const { data, error } = await deps.db.from("wa_unit_inbox").update({ delivery_text: part.delivery, updated_at: (deps.now ?? new Date()).toISOString() }).in("id", part.ids).eq("project_id", projectId).eq("status", "pending").is("delivery_text", null).select("id");
    if (error) throw new Error(error.message);
    written.push(...((data ?? []) as Json[]).map((unit) => Number(unit.id)));
  }
  if (!written.length) return { said: `الوحدات دي في ${project} اتكتبلها ميعاد قبل كده.`, done: true, ids: [] };
  const how = parts.length === 1 ? `«${sayDelivery(parts[0].delivery)}» ` : "";
  return { said: `✅ كتبت الاستلام ${how}على ${sayUnits(written.length)} في ${project}. ${written.length === 1 ? "هي" : "هما"} في الأدمن دلوقتي، ومش هينزلوا على الموقع غير بموافقتك.`, done: true, ids: written };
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
