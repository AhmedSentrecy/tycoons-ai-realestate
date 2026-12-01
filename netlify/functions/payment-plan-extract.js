// «خطة السداد» file reader: the admin uploads a payment plan (image, PDF, Excel or CSV) for one phase.
// The file is stored in Supabase storage (bucket payment-plans) and read by OpenAI into a schedule:
// down payment %, years until handover, the % paid each year, any payment on handover, backloaded or not.
// The admin reviews the schedule and saves it (expert-cards schedule_save). Nothing is published here.
//
// POST /api/payment-plan-extract  header x-admin-token, body { slug, phase, file_name, content_type, file_base64 }
// Netlify env: OPENAI_API_KEY, SUPABASE_SERVICE_ROLE_KEY (both already used by other functions).
import { createHash } from "node:crypto";
import readXlsxFile from "read-excel-file/node";

import { checkPlan, PlanError } from "../../server/expert-cards/plan.ts";

const SUPABASE_URL = process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const EXCEL_TYPES = ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const text = (value) => (typeof value === "string" ? value.trim() : "");

export const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["found", "down_payment_pct", "handover_after_years", "yearly_pct", "handover_payment_pct", "frequency", "backloaded", "cash_discount_pct", "notes"],
  properties: {
    found: { type: "boolean", description: "true only if the file shows a payment schedule" },
    down_payment_pct: { type: "number", description: "down payment, % of the unit price (sum of all down-payment parts)" },
    handover_after_years: { type: "number", description: "years from contract to handover (e.g. 3, 2.5)" },
    yearly_pct: {
      type: "array",
      items: { type: "number" },
      description: "% of the unit price paid in each year after the down payment: year 1, year 2, ... until the last year. Include annual or semi-annual extra payments in their year. Exclude the down payment and the handover payment.",
    },
    handover_payment_pct: { type: "number", description: "% paid on handover as a separate payment, 0 if none" },
    frequency: { type: "string", enum: ["monthly", "quarterly", "semiannual", "annual"] },
    backloaded: { type: "boolean", description: "true when the later years carry clearly bigger percentages than the early years" },
    cash_discount_pct: { type: ["number", "null"] },
    notes: { type: "string", description: "short Arabic note on anything unclear (which phase, unit type, assumptions); empty if none" },
  },
};

const SYSTEM =
  "You read Egyptian real-estate payment plans (images, PDFs, spreadsheets). Return the schedule as percentages of the unit price. " +
  "down payment + every yearly percentage + any handover payment must add up to 100. If the plan lists amounts in EGP, convert them to % of the total price. " +
  "If the plan only says equal installments over N years, spread the rest evenly over N years. Never invent a number you cannot see; if the file is not a payment plan, set found=false. " +
  "If the file has several plans, read the one for the phase or unit the admin names, and say which one in notes.";

async function rest(path, init = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const response = await fetch(`${SUPABASE_URL}${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, ...(init.headers || {}) },
  });
  return response;
}

/** Same check as the admin Edge Functions: a live session of an active admin user. */
export async function adminUser(token) {
  if (!token || token.length < 32) return null;
  const hash = createHash("sha256").update(token).digest("hex");
  const sessions = await (await rest(`/rest/v1/media_admin_sessions?token_hash=eq.${hash}&select=user_id,expires_at&limit=1`)).json().catch(() => []);
  const session = Array.isArray(sessions) ? sessions[0] : null;
  if (!session?.user_id || new Date(session.expires_at).getTime() < Date.now()) return null;
  const users = await (await rest(`/rest/v1/admin_users?id=eq.${session.user_id}&select=id,role,active&limit=1`)).json().catch(() => []);
  const user = Array.isArray(users) ? users[0] : null;
  // ChatGPT's proposer link reads only; this endpoint spends OpenAI credit, so it is not allowed.
  return user?.active && user.role !== "proposer" ? user : null;
}

async function spreadsheetText(buffer, contentType, name) {
  if (EXCEL_TYPES.includes(contentType) || /\.xlsx$/i.test(name)) {
    const rows = await readXlsxFile(buffer);
    return rows.slice(0, 200).map((row) => row.map((cell) => (cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell ?? ""))).join(" | ")).join("\n");
  }
  return buffer.toString("utf8").slice(0, 40000);
}

export async function readPlan({ buffer, contentType, name, phase, project }, env = process.env, fetchImpl = fetch) {
  const ask = `المشروع: ${project}. المرحلة: ${phase || "مش محددة"}. اقرا خطة السداد.`;
  let content;
  if (IMAGE_TYPES.includes(contentType)) {
    content = [{ type: "input_text", text: ask }, { type: "input_image", image_url: `data:${contentType};base64,${buffer.toString("base64")}` }];
  } else if (contentType === "application/pdf" || /\.pdf$/i.test(name)) {
    content = [{ type: "input_text", text: ask }, { type: "input_file", filename: name || "plan.pdf", file_data: `data:application/pdf;base64,${buffer.toString("base64")}` }];
  } else {
    content = [{ type: "input_text", text: `${ask}\n\n${await spreadsheetText(buffer, contentType, name)}` }];
  }
  const response = await fetchImpl("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      model: env.PAYMENT_PLAN_OPENAI_MODEL || "gpt-5-mini",
      input: [{ role: "system", content: SYSTEM }, { role: "user", content }],
      text: { format: { type: "json_schema", name: "payment_plan", strict: true, schema: SCHEMA } },
      reasoning: { effort: "low" },
      max_output_tokens: 2000,
    }),
    signal: AbortSignal.timeout(25000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(String(data?.error?.message || `openai_${response.status}`).slice(0, 200));
  const out = data.output_text || (data.output || []).flatMap((item) => item.content || []).find((item) => item.type === "output_text")?.text;
  return JSON.parse(out || "{}");
}

export default async function paymentPlanExtract(request) {
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });
  if (!process.env.OPENAI_API_KEY || !process.env.SUPABASE_SERVICE_ROLE_KEY) return json(503, { error: "not_configured" });
  const user = await adminUser(text(request.headers.get("x-admin-token")));
  if (!user) return json(401, { error: "login_required" });
  const body = await request.json().catch(() => ({}));
  const slug = text(body.slug).replace(/[^a-z0-9-]/gi, "");
  const phase = text(body.phase).slice(0, 120);
  const name = text(body.file_name).replace(/[^\w.\-]+/g, "_").slice(-80) || "plan";
  const contentType = text(body.content_type).toLowerCase();
  if (!slug) return json(400, { error: "slug_required" });
  const buffer = Buffer.from(text(body.file_base64), "base64");
  if (!buffer.length) return json(400, { error: "file_required" });
  if (buffer.length > MAX_FILE_BYTES) return json(413, { error: "file_too_large" });

  // Keep the original file next to the schedule.
  const path = `${slug}/${Date.now()}-${name}`;
  const stored = await rest(`/storage/v1/object/payment-plans/${path}`, {
    method: "POST",
    headers: { "content-type": contentType || "application/octet-stream", "x-upsert": "false" },
    body: buffer,
  });
  const file = stored.ok ? { path, name, type: contentType, uploaded_at: new Date().toISOString() } : null;

  let read;
  try {
    read = await readPlan({ buffer, contentType, name, phase, project: slug });
  } catch (error) {
    console.error("[payment-plan-extract] read failed", error);
    return json(502, { error: "read_failed", file });
  }
  if (!read.found) return json(200, { ok: false, error: "no_plan_in_file", notes: text(read.notes), file });
  let checked = null;
  let problem = null;
  try {
    checked = checkPlan(read);
  } catch (error) {
    problem = error instanceof PlanError ? { code: error.code, detail: error.detail || null } : { code: "plan_invalid" };
  }
  // A plan that does not add up to 100% is still returned so the admin can fix it before saving.
  return json(200, { ok: true, plan: checked?.plan || read, summary: checked?.summary || null, problem, file });
}

export const config = {
  path: "/api/payment-plan-extract",
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
