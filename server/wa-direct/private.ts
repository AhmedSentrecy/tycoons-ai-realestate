// A client answers Sara on her own phone (24 Dec 2026): the message goes to the CRM, where the same Sara who answers
// WhatsApp writes the reply and keeps the chat in the client's file, and the reply goes back from this number.
// The CRM answers only a number that already got a message from Sara after a call; anyone else (a developer's
// salesperson, an unknown number) comes back as skipped, is not stored anywhere, and gets no answer.
// Setting wa_sara_chat: "test" = only the test number (wa_sara_test_number, else Ahmed's own), "on" = every client, anything
// else = off. With wa_owner_chat = "on" what Ahmed writes here himself goes to the Admin instead (index.ts), so testing Sara
// as a client then needs another number.
type Json = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim());

export const CRM_CHAT_URL = "https://crm.tycoons-inv.com/api/tycoons/sara-chat";
/** After a disconnection WAHA hands over old messages too: a question this old is left to a person. */
const MAX_AGE_S = 6 * 3600;

export type Deps = {
  mode: string;
  owner: string;
  wahaUrl: string;
  wahaKey: string;
  crmKey: string;
  fetch?: typeof fetch;
  now?: number;
};

/** A one-to-one message from someone else (not a group, a status, a channel or our own message). */
export function isPrivate(event: Json): boolean {
  const payload = (event.payload ?? {}) as Json;
  return text(event.event) === "message" && payload.fromMe !== true && /@(c\.us|s\.whatsapp\.net|lid)$/.test(text(payload.from));
}

const digits = (jid: string) => (/@(c\.us|s\.whatsapp\.net)$/.test(jid) ? jid.split("@")[0].split(":")[0].replace(/\D/g, "") : "");

/** The sender's phone number. WhatsApp may give a hidden id (…@lid) in its place: the number is then beside it, or WAHA knows it. */
export async function senderPhone(payload: Json, deps: Deps): Promise<string> {
  const data = (payload._data ?? {}) as Json;
  const key = (data.key ?? {}) as Json;
  const info = (data.Info ?? {}) as Json;
  for (const jid of [payload.from, key.remoteJid, key.remoteJidAlt, key.senderPn, info.Chat, info.Sender, info.SenderAlt]) {
    const phone = digits(text(jid));
    if (phone.length >= 9) return phone;
  }
  const lid = text(payload.from);
  if (!lid.endsWith("@lid")) return "";
  const response = await (deps.fetch ?? fetch)(`${deps.wahaUrl.replace(/\/+$/, "")}/api/default/lids/${encodeURIComponent(lid)}`, {
    headers: { "X-Api-Key": deps.wahaKey }, signal: AbortSignal.timeout(15_000),
  });
  return response.ok ? digits(text(((await response.json().catch(() => ({}))) as Json).pn)) : "";
}

/** What he wrote; a voice note or a file without words is named, so Sara asks him to write instead of staying silent. */
export function wordsOf(payload: Json): string {
  const body = text(payload.body);
  if (body) return body;
  if (payload.hasMedia !== true && !payload.media) return "";
  const mime = text(((payload.media ?? {}) as Json).mimetype).toLowerCase();
  if (mime.startsWith("audio/")) return "[العميل بعت رسالة صوتية، ومش مسموعة هنا]";
  if (mime.startsWith("image/")) return "[العميل بعت صورة، ومش ظاهرة هنا]";
  if (mime.startsWith("video/")) return "[العميل بعت فيديو، ومش ظاهر هنا]";
  return "[العميل بعت ملف، ومش ظاهر هنا]";
}

/** Returns what happened, for the function's log: no number and no words in it. */
export async function answerPrivate(event: Json, deps: Deps): Promise<string> {
  const call = deps.fetch ?? fetch;
  const payload = (event.payload ?? {}) as Json;
  if (deps.mode !== "on" && deps.mode !== "test") return "off";
  const sent = Number(payload.timestamp) || 0;
  if (sent && (deps.now ?? Date.now()) / 1000 - sent > MAX_AGE_S) return "old";
  const words = wordsOf(payload);
  const id = text(payload.id);
  if (!words || !id) return "empty";
  const phone = await senderPhone(payload, deps);
  if (!phone) return "no_phone";
  if (deps.mode === "test" && phone.slice(-10) !== deps.owner.replace(/\D/g, "").slice(-10)) return "not_test_number";

  const crm = (body: Json, ms: number) => call(CRM_CHAT_URL, {
    method: "POST", headers: { "Content-Type": "application/json", "x-intake-key": deps.crmKey },
    body: JSON.stringify(body), signal: AbortSignal.timeout(ms),
  });
  const response = await crm({ phone, text: words, id }, 65_000);
  if (!response.ok) return `crm_${response.status}`;
  const answer = (await response.json()) as Json;
  if (!text(answer.reply)) return `skipped_${text(answer.skipped) || "unknown"}`;
  try {
    const out = await call(`${deps.wahaUrl.replace(/\/+$/, "")}/api/sendText`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Api-Key": deps.wahaKey },
      body: JSON.stringify({ session: "default", chatId: text(payload.from), text: text(answer.reply) }), signal: AbortSignal.timeout(20_000),
    });
    if (!out.ok) throw new Error(`waha_${out.status}`);
    return "answered";
  } catch (error) {
    // The client's file must not say that he got it.
    await crm({ failed: text(answer.id) }, 15_000).catch(() => undefined);
    return `not_sent_${text((error as Error)?.message).slice(0, 40)}`;
  }
}
