// Ahmed tells the Admin in his private chat to DO something (2 January 2027: "جهزها انها تنفذ برضه"): answer a client on
// WhatsApp with his words or a developer's file, stop or start Sara's calls, set a follow-up of his own, close a promise.
// Claude only fills a form. The plan he is shown is built here, kept as one numbered question (wa_review_items, kind "act")
// and done after his yes, once, exactly as it was shown (public.owner_act, tycoons-owner-acts.sql in the CRM). "Done" is said
// only when the CRM or the laptop's own state shows it. Setting wa_owner_act: "on"; anything else = nothing of this exists.
import { askAhmed, type DeskDeps } from "./desk.ts";
import { parseWhen, sayWhen } from "./when.ts";

type Json = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());
const cut = (value: unknown, max: number) => { const all = text(value).replace(/\s+/g, " "); return all.length <= max ? all : `${all.slice(0, max).replace(/\s+\S*$/, "")}…`; };

export const ACTS = ["reply", "followup", "promise", "stop", "pause", "resume", "stop_inbound", "start_all"] as const;
export type ActName = (typeof ACTS)[number];
export type Wanted = { do: ActName; who: string[]; text: string; when: string; file: string };
/** A plan older than this is asked again: things have moved since he saw it. */
export const FRESH = 30 * 60_000;

export const ACT_SCHEMA = {
  type: "object", additionalProperties: false, required: ["do", "who", "text", "when", "file"],
  properties: { do: { type: "string", enum: ["", ...ACTS] }, who: { type: "array", items: { type: "string" } }, text: { type: "string" }, when: { type: "string" }, file: { type: "string" } },
};
export const ACT_RULES = String.raw`He can also have things DONE from this chat. Then kind = "act" and "act" is filled; nothing is done now, the system shows him the plan and waits for his yes. (Topic "act" of "status" is then only for a thing that is not in this list, such as moving a lead, starting a new campaign or calling a client.)
act.do =
- "reply": write to one CLIENT on WhatsApp ("ردي على Zeyad قوليله ...", "ابعتي لخالد الملف اللي جه من Icon"). text = the full message to the client. Words he dictates are kept exactly. When he only says what to tell him, write just that, short and polite, in the client's language as he indicates (Egyptian Arabic when he does not), in the name of Tycoons. NEVER add a fact, a price, a date, an availability or a promise that he did not say. "" when he did not say what to write. file = words of the file's name or of the developer's group it came from, when he wants a file sent ("الملف بتاع Icon" → "Icon"), else "".
- "followup": remind HIM to follow up with a client. text = what for (short). when = the day and hour as YYYY-MM-DD HH:MM, or "" when he did not say.
- "promise": he says that what Sara promised a client has been dealt with ("خلصت مع محمد جبر", "اقفلي وعد خالد").
- "stop" / "pause" / "resume": Sara's calling campaign that runs now. "stop_inbound": Sara stops answering incoming calls. "start_all": start Sara again (phone, incoming calls). "وقفي سارة" alone is not clear: sure = false, and ask whether he means the campaign or the incoming calls.
who = the client: the name as he wrote it AND the same name in the other script (["زياد", "Zeyad", "Ziad"]), or only ["L-13006"] when he gives a number. Empty for Sara's calls.
An open question of kind "act" is such a plan that waits for his yes: his yes = send_draft, no = drop, another wording of a reply = rewrite_draft with the full new text. Anything else about it (another client, another file, another day) = a new "act".
A message to a DEVELOPER's group is never act: it is "message". For every kind but "act", act = {"do":"","who":[],"text":"","when":"","file":""}.`;

const SARA: Record<string, { plan: string; done: string; left: string; is: (seen: Json) => boolean }> = {
  stop: { plan: "هوقف حملة المكالمات الشغالة. المكالمة اللي على الخط هتخلص الأول.", done: "الحملة وقفت.", left: "الحملة لسه باينة شغالة", is: (seen) => seen.campaign === false },
  pause: { plan: "هوقف حملة المكالمات مؤقتاً، وتقدر تكملها بعدين من نفس المكان.", done: "الحملة وقفت مؤقتاً.", left: "الحملة لسه باينة شغالة", is: (seen) => seen.campaign === false && Boolean(seen.paused) },
  resume: { plan: "هكمل حملة المكالمات اللي موقوفة مؤقتاً. سارة هتبدأ تكلم عملاء.", done: "الحملة كملت.", left: "الحملة لسه مش باينة شغالة", is: (seen) => seen.campaign === true },
  stop_inbound: { plan: "هخلي سارة تبطل ترد على المكالمات الواردة، لحد ما تشغلها تاني.", done: "سارة بطلت ترد على الوارد.", left: "سارة لسه باينة بترد على الوارد", is: (seen) => seen.inbound === false },
  start_all: { plan: "هشغل سارة تاني: الموبايل والرد على الوارد.", done: "سارة اشتغلت: الموبايل متوصل وبترد على الوارد.", left: "لسه مش كله شغال", is: (seen) => seen.inbound === true && seen.phone === true },
};
const WHY: Record<string, string> = {
  again: "ده اتعمل قبل كده.", laptop_off: "لابتوب سارة مش بيرد على الـ CRM دلوقتي. افتحه وجرب تاني.", lead_gone: "العميل ده مبقاش موجود في الـ CRM.", no_chat: "العميل ده معندوش محادثة واتساب عندنا.",
  window: "عدّى 24 ساعة على آخر رسالة منه، فالواتساب مش هيقبل رد عادي. كلمه تليفون من صفحته في الـ CRM.", new_message: "العميل كتب حاجة جديدة بعد ما عرضت عليك الرد. بص عليها الأول في الـ CRM، وقولي أكتبله إيه.",
  date: "الميعاد ده فات أو مش واضح.", no_promise: "مفيش وعد مفتوح للعميل ده.",
};

export interface ActDeps {
  db: DeskDeps["db"];
  /** public.owner_act. */
  call: (p: Json) => Promise<unknown>;
  wait?: (ms: number) => Promise<void>;
  now?: Date;
}
const who = (row: Json) => `${cut(row.name, 40).replace(/\d{7,}/g, "") || "عميل من غير اسم"} (L-${String(row.number).padStart(5, "0")})`;

/** The form, held to the list. null = not clear enough to plan anything. */
export function checkWanted(raw: unknown): Wanted | null {
  const form = (raw ?? {}) as Json, name = ACTS.find((one) => one === text(form.do));
  if (!name) return null;
  return { do: name, who: (Array.isArray(form.who) ? form.who : []).map((one) => text(one).slice(0, 60)).filter(Boolean).slice(0, 6), text: text(form.text).slice(0, 1500), when: text(form.when), file: text(form.file).slice(0, 100) };
}

type File = { url: string; name: string; kind: "document" | "image"; group: string; at: string };
/** The newest file of the last seven days whose name or group he named. */
async function findFile(db: ActDeps["db"], said: string, now: Date): Promise<File | null> {
  const { data, error } = await db.from("wa_message_log").select("id,created_at,group_id,group_name,status,file_name,kind,media_temp_url").in("kind", ["pdf", "image"]).gte("created_at", new Date(now.getTime() - 7 * 86_400_000).toISOString()).order("id", { ascending: false }).limit(1000);
  if (error) throw new Error(text(error.message));
  const plain = (value: unknown) => text(value).toLowerCase().replace(/[أإآ]/g, "ا").replace(/[^a-z0-9\u0621-\u064a]+/g, " ").trim(), words = plain(said).split(" ").filter((word) => word.length >= 2);
  if (!words.length) return null;
  const rows = ((data ?? []) as Json[]).filter((row) => /^https:\/\/[^/]+\/storage\/v1\/object\/public\/property-images\//.test(text(row.media_temp_url)) && /@g\.us$/.test(text(row.group_id)) && !/^(?:claude_)?site_/.test(text(row.status)));
  const fits = (value: unknown) => { const all = ` ${plain(value)} `; return words.every((word) => all.includes(word)); };
  const row = rows.find((one) => fits(one.file_name)) ?? rows.find((one) => text(one.kind) === "pdf" && fits(one.group_name)) ?? rows.find((one) => fits(one.group_name)) ?? rows.find((one) => fits(`${text(one.file_name)} ${text(one.group_name)}`));
  return row ? { url: text(row.media_temp_url), name: text(row.file_name) || (text(row.kind) === "pdf" ? "file.pdf" : ""), kind: text(row.kind) === "pdf" ? "document" : "image", group: text(row.group_name), at: text(row.created_at) } : null;
}
const clock = (at: string) => new Date(at).toLocaleString("en-GB", { timeZone: "Africa/Cairo", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
const shownReply = (client: string, body: string, file?: Json | null) => `هبعت لـ ${client} على الواتساب:${file ? `\nملف: ${text(file.name) || "صورة"} (من جروب ${text(file.group)}، ${clock(text(file.at))})` : ""}${body ? `\n«${body}»` : ""}`;

/** The plan, shown to him with its number. Nothing is done here. */
export async function planAct(deps: ActDeps, wanted: Wanted): Promise<string> {
  const now = deps.now ?? new Date();
  const keep = async (label: string, act: Json) => {
    // One plan waits at a time: after "لا، لخالد" a yes can never reach the client of the plan before.
    const { error } = await deps.db.from("wa_review_items").update({ status: "expired", result: "replaced", decided_at: now.toISOString() }).eq("kind", "act").eq("status", "open");
    if (error) throw new Error(text(error.message));
    return askAhmed({ db: deps.db, now } as DeskDeps, { kind: "act", tool: "owner", label: cut(label, 300), args: { _act: act } });
  };
  if (SARA[wanted.do]) {
    const plan = SARA[wanted.do].plan;
    return `${plan}\n\nأعمل كده؟ (${await keep(plan, { op: "sara", name: wanted.do })})`;
  }
  if (!wanted.who.length) return "أنهي عميل؟ قولي اسمه أو رقم الـ L بتاعه.";
  const found = (await deps.call({ op: "find", who: wanted.who })) as Json[];
  if (!found.length) return `ملقتش عميل باسم ${wanted.who[0]} كتبلنا على الواتساب أو ليه متابعة مفتوحة. تعرف رقم الـ L بتاعه؟`;
  if (found.length > 1) return `فيه أكتر من واحد بالاسم ده. تقصد أنهي؟\n${found.map((row) => `- ${who(row)}`).join("\n")}`;
  const client = found[0], name = who(client), lead = { lead: client.lead, number: client.number };
  if (wanted.do === "promise") {
    if (client.promise !== true) return `مفيش وعد مفتوح لـ ${name}.`;
    const plan = `هقفل الوعد اللي سارة وعدته لـ ${name}، على إنه خلص.`;
    return `${plan}\n\nأعمل كده؟ (${await keep(plan, { op: "promise", ...lead })})`;
  }
  if (wanted.do === "followup") {
    const when = parseWhen(wanted.when, now), due = when?.time ? cairo(when.date, when.time) : null;
    if (!due) return `أفكرك بـ ${name} يوم إيه والساعة كام؟`;
    if (due <= now) return WHY.date;
    const what = wanted.text.slice(0, 300) || "متابعة", plan = `هسجل متابعة ليك مع ${name}: ${what}، ${sayWhen(when!)}.`;
    return `${plan}\n\nأعمل كده؟ (${await keep(plan, { op: "followup", ...lead, text: what, due: due.toISOString() })})`;
  }
  if (!client.chat) return `${name}: ${WHY.no_chat}`;
  if (client.open !== true) return `${name}: ${WHY.window}`;
  let file: File | null = null;
  if (wanted.file) {
    file = await findFile(deps.db, wanted.file, now);
    if (!file) return `ملقتش ملف «${wanted.file}» في جروبات المطورين آخر 7 أيام. اسم الملف أو الجروب إيه؟`;
  }
  if (!wanted.text && !file) return `أكتب لـ ${name} إيه؟`;
  if (file && wanted.text.length > 1024) return "الكلام طويل على إنه يتبعت مع ملف. اختصره، أو ابعت الملف لوحده.";
  const plan = shownReply(name, wanted.text, file);
  return `${plan}\n\nأبعتها كده، ولا تحب تغيّر حاجة؟ (${await keep(plan, { op: "reply", ...lead, name, chat: client.chat, last_in: client.last_in, text: wanted.text, file })})`;
}
/** A Cairo day and hour as a real moment, whatever the clocks do that day. */
function cairo(date: string, time: string): Date | null {
  for (const hours of [2, 3]) {
    const at = new Date(`${date}T${time}:00Z`); at.setUTCHours(at.getUTCHours() - hours);
    if (Number.isFinite(at.getTime()) && at.toLocaleString("sv-SE", { timeZone: "Africa/Cairo" }).slice(0, 16) === `${date} ${time}`) return at;
  }
  return null;
}

/** Another wording of a reply that waits. It is shown again. */
export async function rewordAct(deps: ActDeps, row: Json, said: string): Promise<string> {
  const args = (row.args as Json | null) ?? {}, act = (args._act as Json | null) ?? {};
  if (text(act.op) !== "reply") return "قولي اللي عايزه من الأول، وأعرضه عليك تاني.";
  if (act.file && said.length > 1024) return "الكلام طويل على إنه يتبعت مع ملف. اختصره؟";
  const plan = shownReply(text(act.name), said.trim(), act.file as Json | null);
  const { data, error } = await deps.db.from("wa_review_items").update({ label: cut(plan, 300), args: { ...args, _act: { ...act, text: said.trim() } } }).eq("id", row.id).eq("status", "open").select("id");
  if (error || !data?.length) throw new Error(text(error?.message) || "taken_already");
  return `${plan}\n\nأبعتها كده؟ (${Number(row.n)})`;
}

/** Done after his yes. ok = it is proven done; the words say exactly what is known. */
export async function runAct(deps: ActDeps, row: Json): Promise<{ ok: boolean; said: string }> {
  const act = (((row.args as Json | null) ?? {})._act as Json | null) ?? {}, op = text(act.op), ref = Number(row.id), now = deps.now ?? new Date();
  if (now.getTime() - Date.parse(text(row.created_at)) > FRESH) return { ok: false, said: "العرض ده قديم، والوضع ممكن يكون اتغير. قولهالي تاني وأعرضه عليك من جديد." };
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((next) => setTimeout(next, ms))), file = act.file as Json | null;
  const begun = (await Promise.resolve(deps.call(op === "reply" ? { op, ref, lead: act.lead, chat: act.chat, last_in: act.last_in, text: act.text, ...(file ? { file_url: file.url, file_name: file.name, file_kind: file.kind } : {}) }
    : op === "sara" ? { op, ref, name: act.name } : { op, ref, lead: act.lead, text: act.text, due: act.due })).catch((error) => { console.error("owner act", ref, text((error as Error)?.message).slice(0, 200)); return null; })) as Json | null;
  // No answer from the CRM is not a no: it may have begun.
  if (!begun) return { ok: false, said: "الـ CRM مردش عليا، ومش متأكدة اتنفذ ولا لأ. بص في الـ CRM قبل ما تعيده." };
  if (begun.ok !== true) return { ok: false, said: WHY[text(begun.why)] ?? "ما اتنفذش." };
  if (op === "promise") return { ok: true, said: "✅ الوعد اتقفل." };
  if (op === "followup") return { ok: true, said: "✅ المتابعة اتسجلت في الـ CRM." };
  // The state is asked until it is known. A question that fails is asked again: the order itself went out once.
  let seen: Json = {};
  const look = async () => { seen = ((await deps.call({ op: "see", ref }).catch(() => null)) as Json | null) ?? seen; };
  if (op === "reply") {
    for (let i = 0; i < 20; i++) {
      await wait(2000); await look();
      if (text(seen.status) === "sent") return text(seen.why) ? { ok: false, said: `الواتساب استلمها لـ ${text(act.name)} في الغالب، بس الـ CRM مسجلهاش صح. بص على المحادثة ومتبعتهاش تاني قبل ما تتأكد.` } : { ok: true, said: `✅ اتبعتت لـ ${text(act.name)}.` };
      if (text(seen.status) === "failed") return { ok: false, said: `الواتساب مبعتهاش لـ ${text(act.name)}. جرب من الـ CRM.` };
    }
    return { ok: false, said: `مش متأكدة إنها اتبعتت لـ ${text(act.name)}. بص على المحادثة في الـ CRM قبل ما تبعتها تاني.` };
  }
  const sara = SARA[text(act.name)];
  for (let i = 0; i < 24; i++) {
    await wait(4000); await look();
    if (text(seen.status) === "failed") return { ok: false, said: `لابتوب سارة رفض: ${cut(seen.why, 200) || "من غير سبب"}.` };
    if (text(seen.status) === "expired") return { ok: false, said: "لابتوب سارة مستلمش الأمر في وقته، فمحصلش حاجة. جرب تاني." };
    if (text(seen.status) === "done" && seen.fresh === true && sara.is(seen)) return { ok: true, said: `✅ ${sara.done}` };
  }
  return { ok: false, said: text(seen.status) === "done" ? `اللابتوب استلم الأمر، بس ${sara.left}${seen.in_call === true ? " لأن فيه مكالمة على الخط" : ""}. اسألني «سارة شغالة؟» كمان شوية.` : "الأمر راح للابتوب ولسه مردش. اسألني «سارة شغالة؟» كمان شوية قبل ما تعيده." };
}
