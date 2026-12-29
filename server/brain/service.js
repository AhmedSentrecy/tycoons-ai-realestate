import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const endpoint = process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
export async function rpc(action, payload = {}) {
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!service) throw new Error("Missing service configuration");
  const res = await fetch(endpoint + "/rest/v1/rpc/site_brain_v1", {
    method: "POST",
    headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" },
    body: JSON.stringify({ action, payload }),
  });
  if (!res.ok) throw new Error("Operation unavailable");
  return res.json();
}

export function ownerKey(key) {
  const expected = process.env.BRAIN_OWNER_MCP_KEY;
  // Never accept either existing 48-hex link keys or 64-hex site sessions.
  return /^br_[A-Za-z0-9_-]{32,120}$/.test(expected || "") &&
    typeof key === "string" && Buffer.byteLength(expected) === Buffer.byteLength(key) &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(key));
}

const channels = ["shared", "call", "whatsapp", "website", "orb", "filter"];
const channel = { type: "string", enum: channels };
const string = { type: "string" };
const statuses = ["draft", "live", "paused"];
const normalize = s => s.normalize("NFKC").replace(/[ً-ْـ]/gu, "").replace(/[أإآ]/gu, "ا").replace(/ى/g, "ي").toLowerCase();
function words(s) {
  return new Set(normalize(s).split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2));
}

export async function proposal(args) {
  const text = typeof args.text === "string" && args.text.trim();
  if (!text || text.length > 2000 || !channels.includes(args.channel)) throw new Error("Invalid draft");
  const { rules } = await rpc("rules");
  const tokens = words(text);
  // Flag possible overlaps for human review, including negated instructions.
  const conflicts = rules.filter(r => r.status !== "paused" &&
    (r.channel === args.channel || r.readers.includes(args.channel) ||
      (args.channel === "shared" && ["call","website","whatsapp"].includes(r.channel))))
    .filter(r => {
      const other = words(r.text_ar);
      const common = [...tokens].filter(w => other.has(w)).length;
      return normalize(r.text_ar).includes(normalize(text)) || common >= Math.min(3, Math.max(1, Math.ceil(tokens.size / 2)));
    }).map(r => r.code);
  return { channel: args.channel, text, proposed: "عند التعامل مع العميل، " + text, conflicts };
}

function sign(draft, ticket) {
  return createHmac("sha256", process.env.BRAIN_OWNER_MCP_KEY)
    .update(JSON.stringify([draft, ticket])).digest("hex");
}
function write(name) {
  return tool(name, "Preview a draft. Show the entire preview and wait for Ahmed’s explicit yes before repeating with yes and ticket.",
    { channel, text: { ...string, maxLength: 2000 }, yes: { type: "boolean" }, ticket: string }, ["channel","text"],
    async args => {
      const draft = { ...await proposal(args), kind: name };
      if (name === "brain_rule_propose") draft.proposed = draft.text;
      const [expires, nonce, mac, extra] = String(args.ticket || "").split(".");
      const ticket = expires + "." + nonce;
      if (args.yes === true && !extra && Number(expires) > Date.now() && mac === sign(draft, ticket)) {
        return rpc("draft", { ...draft, nonce });
      }
      const fresh = (Date.now() + 300000) + "." + randomUUID();
      return { preview: draft, saved: false, question: "أحفظ المسودة دي؟", ticket: fresh + "." + sign(draft, fresh) };
    });
}
function tool(name, description, properties, required, run) {
  return { name, description, inputSchema: { type: "object", properties, required, additionalProperties: false }, run };
}

export const brainTools = [
  tool("brain_rules_list", "List rules by source channel and status", { channel, status: { type:"string", enum: statuses } }, [], async a => {
    const { rules } = await rpc("rules");
    return { rules: rules.filter(r => (!a.channel || r.channel === a.channel) && (!a.status || a.status === r.status)) };
  }),
  tool("brain_rule_get", "Look up one rule by code or Arabic short code", { code: string }, ["code"], async a => {
    const { rules } = await rpc("rules");
    return { rule: rules.find(r => r.code === a.code || r.alias === a.code) ?? null };
  }),
  tool("brain_releases_list", "List releases and simulator results", {}, [], () => rpc("releases")),
  tool("brain_live_status", "Current versions and pull times", {}, [], () => rpc("live")),
  write("brain_lesson_add"), write("brain_rule_propose"),
];
