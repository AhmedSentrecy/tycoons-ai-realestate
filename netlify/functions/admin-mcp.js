// Admin MCP: the Tycoons admin from ChatGPT, Claude, Claude Code or Codex.
//
// URL:  https://tycoons-inv.com/mcp/admin/<key>
// The key is made in the admin («Admin MCP» → «اعمل لينك جديد»). It is an admin session token, so every tool
// runs with that admin's permissions through the same Edge Functions the admin page uses (wa-inbox,
// expert-cards, tycoons-admin). Revoking the link in the admin ends it at once.
// Works in Claude (custom connector) and ChatGPT (custom MCP server, "No authentication"), because the key
// lives in the URL itself, like the War Room MCP.
//
// Proposer links (1 Dec 2026): a link made for the «ChatGPT (اقتراحات)» user (admin_users.role = 'proposer')
// reads like any link, but never changes anything. Every change tool it calls is checked and saved as a
// proposal (table admin_mcp_proposals, written here with the service key). The owner's own link lists them (proposals_list) and approves or
// rejects each one (proposal_decide); approving runs the same tool with the owner's permissions.
//
// Reading files is done by the chat itself: for a payment plan, the chat reads the image / PDF / Excel the
// user gives it and calls payment_plan_save with the schedule. No OpenAI credit is used for that.
import { brainTools, ownerKey } from "../../server/brain/service.js";
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import { checkPlan, PlanError } from "../../server/expert-cards/plan.ts";

const SERVER_NAME = "tycoons-admin";
const SERVER_VERSION = "1.0.0";
const SUPABASE_URL = process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const PUBLISHABLE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";
const LATEST_PROTOCOL_VERSION = "2025-11-25";
const SUPPORTED_PROTOCOL_VERSIONS = new Set(["2025-03-26", "2025-06-18", LATEST_PROTOCOL_VERSION]);
const MAX_BODY_BYTES = 512 * 1024;
const ALLOWED_ORIGINS = new Set(["https://claude.ai", "https://chatgpt.com", "https://chat.openai.com"]);
const FUNCTIONS = {
  admin: `${SUPABASE_URL}/functions/v1/tycoons-admin`,
  wa: `${SUPABASE_URL}/functions/v1/wa-inbox`,
  cards: `${SUPABASE_URL}/functions/v1/expert-cards`,
};

class ToolInputError extends Error {}
const clean = (value, max = 500) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const ids = (value) => (Array.isArray(value) ? value.map(Number).filter((n) => Number.isInteger(n) && n > 0) : []);

/** Calls one admin Edge Function action with the link's key as the admin session. */
async function callAdmin(fn, action, payload, key) {
  const response = await fetch(FUNCTIONS[fn], {
    method: "POST",
    headers: { "content-type": "application/json", apikey: PUBLISHABLE_KEY, "x-admin-token": key },
    body: JSON.stringify({ action, ...payload }),
    signal: AbortSignal.timeout(25000),
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) throw new ToolInputError("The MCP link is no longer valid. Make a new one in the admin («Admin MCP»).");
  if (!response.ok) throw new ToolInputError(`${action} failed: ${data.error || response.status}${data.detail ? ` (${data.detail})` : ""}`);
  return data;
}


// ------------------------------------------------------------------ images
// Project photos go to the same place as the admin's «الصور» tab: Supabase bucket property-images, through
// tycoons-admin sign_upload + save_media (logged in the change history like any admin save).
// The chat gives a public https link (developer website, Drive "anyone with the link", an image it made), or
// in ChatGPT a file the user attached (openai/fileParams → { download_url }). This function downloads it,
// checks it really is an image, uploads it and adds it to the project's gallery. Big photos are made smaller
// the same night by the «Compress new property photos» GitHub Action (scripts/compress-storage-images.mjs).

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_GALLERY = 60;

/** The real type from the first bytes (the server's content-type header can lie). */
export function sniffImageType(bytes) {
  const b = bytes;
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP") return "image/webp";
  return null;
}

/** Private, loopback, link-local and other non-public addresses (no fetching our own network). */
export function isPrivateAddress(address) {
  const version = isIP(address);
  if (version === 4) {
    const [a, b] = address.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
  }
  if (version === 6) {
    const lower = address.toLowerCase();
    if (lower.startsWith("::ffff:")) return isPrivateAddress(lower.slice(7));
    return lower === "::" || lower === "::1" || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || lower.startsWith("ff");
  }
  return true;
}

async function checkPublicHttps(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new ToolInputError("The image link is not a valid URL.");
  }
  if (url.protocol !== "https:") throw new ToolInputError("The image link must start with https://");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new ToolInputError("That image link is not public.");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (!addresses.length) throw new ToolInputError("Could not reach the image link (unknown host).");
  if (addresses.some((row) => isPrivateAddress(row.address))) throw new ToolInputError("That image link is not public.");
  return url;
}

/** Downloads one public file (at most 3 redirects) and returns its bytes and real type. */
async function downloadFile(raw, { maxBytes, accept, sniff, label, timeoutMs }) {
  const deadline = AbortSignal.timeout(timeoutMs);
  const tooBig = `The ${label} is bigger than ${Math.round(maxBytes / 1024 / 1024)} MB. Use a smaller one.`;
  let url = await checkPublicHttps(raw);
  for (let hop = 0; hop < 4; hop++) {
    const response = await fetch(url, { redirect: "manual", signal: deadline, headers: { "user-agent": "TycoonsAdminMCP/1.0", accept } })
      .catch((error) => { throw new ToolInputError(error?.name === "TimeoutError" ? `The ${label} link took too long to download.` : `Could not download the ${label} link.`); });
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      url = await checkPublicHttps(new URL(response.headers.get("location"), url).toString());
      continue;
    }
    if (!response.ok) throw new ToolInputError(`The ${label} link answered ${response.status}. Use a direct, public link to the ${label} file.`);
    if (Number(response.headers.get("content-length") || 0) > maxBytes) throw new ToolInputError(tooBig);
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read().catch((error) => {
        throw new ToolInputError(error?.name === "TimeoutError" ? `The ${label} link took too long to download.` : `Could not download the ${label} link.`);
      });
      if (done) break;
      size += value.length;
      if (size > maxBytes) {
        reader.cancel().catch(() => {});
        throw new ToolInputError(tooBig);
      }
      chunks.push(value);
    }
    const bytes = Buffer.concat(chunks);
    const type = sniff(bytes);
    if (!type) return { bytes, type: null };
    return { bytes, type };
  }
  throw new ToolInputError(`The ${label} link redirects too many times.`);
}

/** Downloads one public image (at most 3 redirects, 10 MB, 8 seconds) and returns its bytes and real type. */
async function downloadImage(raw) {
  const { bytes, type } = await downloadFile(raw, { maxBytes: MAX_IMAGE_BYTES, accept: "image/*", sniff: sniffImageType, label: "image", timeoutMs: 8000 });
  if (!type) throw new ToolInputError("That link is not a JPG, PNG or WebP image (it may be a web page). Use the direct link to the image file.");
  return { bytes, type };
}

// ------------------------------------------------------------------ videos
// A project's video (projects.video_url, the admin's «الصور» tab). WhatsApp files are already in our own bucket
// (property-images/wa-temp/...), so those are copied inside storage (fast, no download). Other public links are
// downloaded (50 MB, 20 seconds) and uploaded through tycoons-admin sign_upload like the admin page does.

const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const OWN_PUBLIC_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/property-images/`;
const VIDEO_TYPES_BY_EXT = { mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm", mov: "video/quicktime" };

/** The real video type from the first bytes: MP4 / MOV (ftyp box) or WebM (EBML header). */
export function sniffVideoType(bytes) {
  const b = bytes;
  if (b.length > 12 && String.fromCharCode(...b.slice(4, 8)) === "ftyp") {
    return String.fromCharCode(...b.slice(8, 12)) === "qt  " ? "video/quicktime" : "video/mp4";
  }
  if (b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  return null;
}

/** A file already in our property-images bucket: its storage key, or null. */
export function ownStorageKey(link) {
  if (!String(link || "").startsWith(OWN_PUBLIC_PREFIX)) return null;
  const key = decodeURIComponent(String(link).slice(OWN_PUBLIC_PREFIX.length).split("?")[0]);
  if (!key || key.includes("..")) return null;
  return key;
}

async function storageService(path, init = {}) {
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!service) throw new ToolInputError("The server is missing its Supabase key. Check the Netlify settings.");
  return fetch(`${SUPABASE_URL}/storage/v1/${path}`, {
    ...init,
    headers: { apikey: service, Authorization: `Bearer ${service}`, ...(init.headers || {}) },
    signal: AbortSignal.timeout(20000),
  });
}

/** Puts the video in the project's folder and returns its public link. */
async function storeProjectVideo(project, link, key) {
  const own = ownStorageKey(link);
  if (own) {
    const ext = own.split(".").pop().toLowerCase();
    const type = VIDEO_TYPES_BY_EXT[ext];
    if (!type) throw new ToolInputError("That file is not an MP4, MOV or WebM video.");
    const head = await storageService(`object/info/property-images/${own.split("/").map(encodeURIComponent).join("/")}`).catch(() => null);
    const info = head && head.ok ? await head.json().catch(() => ({})) : {};
    const size = Number(info.size || info.metadata?.size || info.metadata?.contentLength || 1);
    if (size > MAX_VIDEO_BYTES) throw new ToolInputError("The video is bigger than 50 MB. Use a shorter or smaller one.");
    const signed = await callAdmin("admin", "sign_upload", { kind: "video", target: "project", id: project.id, content_type: type, size }, key);
    const copied = await storageService("object/copy", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bucketId: "property-images", sourceKey: own, destinationKey: signed.path }),
    }).catch(() => null);
    if (!copied || !copied.ok) throw new ToolInputError(`Copying the video in storage failed${copied ? ` (${copied.status})` : ""}. Try again.`);
    return { url: signed.public_url, type, size_kb: Math.round(size / 1024), copied: true };
  }
  const { bytes, type } = await downloadFile(link, { maxBytes: MAX_VIDEO_BYTES, accept: "video/*", sniff: sniffVideoType, label: "video", timeoutMs: 20000 });
  if (!type) throw new ToolInputError("That link is not an MP4, MOV or WebM video (it may be a web page). Use the direct link to the video file.");
  const signed = await callAdmin("admin", "sign_upload", { kind: "video", target: "project", id: project.id, content_type: type, size: bytes.length }, key);
  const put = await fetch(signed.upload_url, {
    method: "PUT",
    headers: { "content-type": type, apikey: PUBLISHABLE_KEY, "x-upsert": "false", "cache-control": "max-age=31536000" },
    body: bytes,
    signal: AbortSignal.timeout(25000),
  }).catch(() => null);
  if (!put || !put.ok) throw new ToolInputError(`Uploading the video to storage failed${put ? ` (${put.status})` : ""}. Try again.`);
  return { url: signed.public_url, type, size_kb: Math.round(bytes.length / 1024), copied: false };
}

const normalName = (value) => String(value || "").toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const galleryOf = (project) => String(project.gallery_urls || "").split(",").map((url) => url.trim()).filter(Boolean);

/** One project by id, slug or name. Several matches → asks the chat to pick one. */
async function findProject(query, key) {
  const wanted = clean(query, 200);
  if (!wanted) throw new ToolInputError("Send the project name, slug or id.");
  const data = await callAdmin("admin", "projects", {}, key);
  const projects = data.projects || [];
  const exact = projects.find((row) => row.id === wanted || row.slug === wanted);
  if (exact) return exact;
  const name = normalName(wanted);
  const same = projects.filter((row) => normalName(row.name) === name);
  if (same.length === 1) return same[0];
  const partial = same.length ? same : projects.filter((row) => normalName(row.name).includes(name) || normalName(row.slug).includes(name));
  if (partial.length === 1) return partial[0];
  if (!partial.length) throw new ToolInputError(`No project matches "${wanted}". Check the name in project_media_get or project_details_list.`);
  throw new ToolInputError(`Several projects match "${wanted}": ${partial.slice(0, 12).map((row) => `${row.name} (${row.developer || "?"}) slug=${row.slug}`).join("; ")}. Call again with the slug.`);
}

const mediaSummary = (project) => ({
  id: project.id,
  name: project.name,
  slug: project.slug,
  developer: project.developer,
  page: project.slug ? `https://tycoons-inv.com/projects/${project.slug}` : null,
  cover: project.image_url || null,
  gallery: galleryOf(project),
  video_url: project.video_url || null,
  brochure_url: project.brochure_url || null,
});

/** Saves cover + gallery and keeps the video and brochure as they are. */
function saveProjectMedia(project, cover, gallery, key, videoUrl = project.video_url) {
  return callAdmin("admin", "save_media", {
    target: "project",
    id: project.id,
    image_url: cover || "",
    gallery_urls: gallery,
    video_url: videoUrl || "",
    brochure_url: project.brochure_url || "",
  }, key);
}

// ------------------------------------------------------------------ tools

const summaryOfCard = (row) => ({
  slug: row.slug,
  project: row.project_name,
  developer: row.developer,
  status: row.status,
  card_version: row.card_version,
  has_rent: Boolean(row.card?.rent?.segments?.length || row.card?.rent_season?.units?.length || row.card?.office_rent),
  has_resale: Boolean(row.card?.resale?.price_per_sqm_egp),
  has_yield: Boolean(row.card?.yield_example),
  payment_schedules: (row.card?.payment_schedules || []).map((item) => `${item.phase}: ${item.status}`),
});

const TOOLS = [
  {
    name: "whatsapp_updates_list",
    description:
      "Project updates read from the WhatsApp groups (payment plans, offers, launches, prices, delivery), urgent first. status: pending (default), applied, ignored. " +
      "Filters keep the answer short: project or developer (text in the name), hot_only (launches, offers, price changes), type, limit (default 30, max 80). full=true adds the long texts.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["pending", "applied", "ignored"] },
        project: { type: "string" },
        developer: { type: "string" },
        hot_only: { type: "boolean" },
        type: { type: "string", enum: ["payment_plan", "offer", "delivery", "finishing", "price_change", "launch", "other"] },
        limit: { type: "integer" },
        full: { type: "boolean" },
      },
    },
    run: async (args, key) => {
      const data = await callAdmin("wa", "updates_list", { status: clean(args.status, 20) || "pending" }, key);
      const has = (value, wanted) => !wanted || String(value || "").toLowerCase().includes(wanted);
      const project = clean(args.project, 100).toLowerCase();
      const developer = clean(args.developer, 100).toLowerCase();
      const type = clean(args.type, 20);
      const limit = Math.min(Math.max(Number(args.limit) || 30, 1), 80);
      const items = (data.items || [])
        .filter((row) => has(row.project_name, project) && has(row.developer, developer) && (!type || row.update_type === type) && (!args.hot_only || row.hot))
        .slice(0, limit)
        .map((row) => (args.full ? row : {
          id: row.id, project_name: row.project_name, developer: row.developer, project_id: row.project_id, update_type: row.update_type, hot: row.hot,
          message_date: row.message_date, source_group: row.source_group, valid_until: row.valid_until, down_payment_text: row.down_payment_text,
          installments_text: row.installments_text, delivery_text: row.delivery_text, headline_ar: row.headline_ar,
          details: String(row.details || "").slice(0, 240),
        }));
      return { counts: data.counts, shown: items.length, items };
    },
  },
  {
    name: "whatsapp_update_apply",
    description: "Apply one WhatsApp project update to its project (values: down_payment_text, installments_text, delivery_text, finishing, valid_until, details). Optional offer publishes an offer. Ask the user before calling.",
    inputSchema: { type: "object", required: ["id"], properties: { id: { type: "integer" }, values: { type: "object" }, offer: { type: "object" } } },
    run: (args, key) => callAdmin("wa", "updates_apply", { id: Number(args.id), values: args.values || {}, ...(args.offer ? { offer: args.offer } : {}) }, key),
  },
  {
    name: "whatsapp_updates_ignore",
    description: "Ignore WhatsApp project updates by id. Ask the user before calling.",
    inputSchema: { type: "object", required: ["ids"], properties: { ids: { type: "array", items: { type: "integer" } } } },
    run: (args, key) => callAdmin("wa", "updates_ignore", { ids: ids(args.ids) }, key),
  },
  {
    name: "whatsapp_units_list",
    description: "Units read from the WhatsApp groups waiting for review, all of them (no cap). status: pending (default), approved, rejected. Optional filters: developer, project (text in the name), ids, and offset/limit to read a long list in parts.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string" },
        developer: { type: "string" },
        project: { type: "string" },
        ids: { type: "array", items: { type: "integer" } },
        offset: { type: "integer" },
        limit: { type: "integer" },
      },
    },
    run: async (args, key) => {
      const wanted = ids(args.ids);
      const data = await callAdmin("wa", "list", { status: clean(args.status, 20) || "pending", ...(wanted.length ? { ids: wanted } : {}) }, key);
      const developer = clean(args.developer, 100).toLowerCase();
      const project = clean(args.project, 100).toLowerCase();
      const all = (data.items || []).filter((item) =>
        (!developer || String(item.developer || "").toLowerCase().includes(developer))
        && (!project || String(item.project_name || "").toLowerCase().includes(project)));
      const offset = Number.isInteger(args.offset) && args.offset > 0 ? args.offset : 0;
      const limit = Number.isInteger(args.limit) && args.limit > 0 ? args.limit : all.length;
      const items = all.slice(offset, offset + limit);
      const doubts = Object.fromEntries(items.map((item) => [String(item.id), (data.doubts || {})[String(item.id)]]).filter(([, value]) => value));
      return { counts: data.counts, total: all.length, offset, returned: items.length, items, doubts };
    },
  },
  {
    name: "whatsapp_units_approve",
    description: "Approve WhatsApp units that are ready (complete) by id; incomplete ones are skipped with a reason. Ask the user before calling.",
    inputSchema: { type: "object", required: ["ids"], properties: { ids: { type: "array", items: { type: "integer" } } } },
    run: (args, key) => callAdmin("wa", "approve_ready", { ids: ids(args.ids) }, key),
  },
  {
    name: "whatsapp_units_import_readings",
    description:
      "Move units ChatGPT already read (wa_message_log status chatgpt_read, ai_units with two matching verification transcripts) into the WhatsApp units review queue, through the " +
      "same intake the automatic reader uses (project matching, phases, 7-day rule, duplicates, 100 units per message). message_ids: the " +
      "wa_message_log ids (max 50); project (optional): only that project's units. Only units with availability_status \"available\" are sent; " +
      "sold / reserved / missing ones and units older than a queued or site source are listed back. It never approves or publishes; " +
      "running it again queues nothing twice. Ask the user before calling.",
    inputSchema: {
      type: "object",
      required: ["message_ids"],
      properties: { message_ids: { type: "array", items: { type: "integer" } }, project: { type: "string" } },
    },
    run: (args, key) => callAdmin("wa", "import_readings", { message_ids: ids(args.message_ids).slice(0, 50), ...(clean(args.project, 200) ? { project: clean(args.project, 200) } : {}) }, key),
  },
  {
    name: "whatsapp_units_reject",
    description: "Reject WhatsApp units by id. Ask the user before calling.",
    inputSchema: { type: "object", required: ["ids"], properties: { ids: { type: "array", items: { type: "integer" } } } },
    run: (args, key) => callAdmin("wa", "reject", { ids: ids(args.ids) }, key),
  },
  {
    name: "offers_list",
    description: "«Offers and news»: offers, news and other selling points with their end dates. Filter by status (active, draft, archived) or category.",
    inputSchema: { type: "object", properties: { status: { type: "string" }, category: { type: "string" } } },
    run: (args, key) => callAdmin("wa", "facts_list", { status: clean(args.status, 20), category: clean(args.category, 30) }, key),
  },
  {
    name: "offer_save",
    description: "Add or edit one «Offers and news» item (fields as returned by offers_list; id to edit). Always set valid_until for an offer that ends. Ask the user before calling.",
    inputSchema: { type: "object", required: ["fact"], properties: { fact: { type: "object" } } },
    run: (args, key) => callAdmin("wa", "facts_save", { ...(args.fact || {}) }, key),
  },
  {
    name: "offers_status",
    description: "Change the status of «Offers and news» items (active, draft, archived). Ask the user before calling.",
    inputSchema: { type: "object", required: ["ids", "status"], properties: { ids: { type: "array", items: { type: "integer" } }, status: { type: "string" } } },
    run: (args, key) => callAdmin("wa", "facts_status", { ids: ids(args.ids), status: clean(args.status, 20) }, key),
  },
  {
    name: "project_details_list",
    description: "«تفاصيل المشروع»: every project's details in short (what is missing, payment plan status per phase).",
    inputSchema: { type: "object", properties: { developer: { type: "string" } } },
    run: async (args, key) => {
      const data = await callAdmin("cards", "list", {}, key);
      const developer = clean(args.developer, 80).toLowerCase();
      return { projects: (data.cards || []).filter((row) => !developer || String(row.developer || "").toLowerCase().includes(developer)).map(summaryOfCard) };
    },
  },
  {
    name: "project_details_get",
    description: "One project's full details card by slug (as saved; the website evidence is inside card.evidence).",
    inputSchema: { type: "object", required: ["slug"], properties: { slug: { type: "string" } } },
    run: async (args, key) => {
      const data = await callAdmin("cards", "list", {}, key);
      const row = (data.cards || []).find((item) => item.slug === clean(args.slug, 200));
      if (!row) throw new ToolInputError("No project details with that slug. Call project_details_list first.");
      return row;
    },
  },
  {
    name: "project_details_save",
    description: "Replace one project's details card (send the whole card from project_details_get with your changes). Sales text must not say how figures were collected; that goes in card.evidence. Ask the user before calling.",
    inputSchema: { type: "object", required: ["slug", "card"], properties: { slug: { type: "string" }, card: { type: "object" }, status: { type: "string", enum: ["active", "draft", "archived"] } } },
    run: (args, key) => callAdmin("cards", "save", { slug: clean(args.slug, 200), card: args.card, status: clean(args.status, 20) || "active" }, key),
  },
  {
    name: "developer_info_list",
    description: "«معلومات المطور»: one profile per developer (founded, chairman/CEO, 2025 sales and deliveries «حسب الشركة»).",
    inputSchema: { type: "object", properties: {} },
    run: (_args, key) => callAdmin("cards", "developers", {}, key),
  },
  {
    name: "developer_info_save",
    description: "Replace one developer's profile (developer exactly as in developer_info_list). Write «حسب الشركة» in basis for company figures. Ask the user before calling.",
    inputSchema: { type: "object", required: ["developer", "name_ar", "profile"], properties: { developer: { type: "string" }, name_ar: { type: "string" }, profile: { type: "object" }, status: { type: "string" } } },
    run: (args, key) => callAdmin("cards", "developer_save", { developer: clean(args.developer, 120), name_ar: clean(args.name_ar, 120), profile: args.profile, status: clean(args.status, 20) || "active" }, key),
  },
  {
    name: "payment_plan_list",
    description: "«خطة السداد» per phase: status (ready, not_ready, needs_review), the schedule and what it means (paid until handover %, first yearly installment after handover %). Optional slug.",
    inputSchema: { type: "object", properties: { slug: { type: "string" } } },
    run: (args, key) => callAdmin("cards", "schedules", { slug: clean(args.slug, 200) }, key),
  },
  {
    name: "payment_plan_save",
    description:
      "Save one phase's payment schedule. Read the plan the user gives you (image, PDF, Excel) yourself, then send percentages of the unit price: down_payment_pct, handover_after_years, yearly_pct (year 1, year 2, ... after the down payment; annual extra payments inside their year), handover_payment_pct (0 if none), frequency (monthly/quarterly/semiannual/annual), backloaded. They must add up to 100. Show the user the schedule and ask before calling. status ready when the user confirms it, needs_review if unsure, not_ready to mark a phase without a plan.",
    inputSchema: {
      type: "object",
      required: ["slug", "phase", "status"],
      properties: {
        slug: { type: "string" },
        phase: { type: "string" },
        status: { type: "string", enum: ["ready", "needs_review", "not_ready"] },
        plan: {
          type: "object",
          properties: {
            down_payment_pct: { type: "number" },
            handover_after_years: { type: "number" },
            yearly_pct: { type: "array", items: { type: "number" } },
            handover_payment_pct: { type: "number" },
            frequency: { type: "string" },
            backloaded: { type: "boolean" },
            cash_discount_pct: { type: "number" },
            notes: { type: "string" },
          },
        },
        note: { type: "string" },
      },
    },
    run: (args, key) => {
      if (args.status !== "not_ready") {
        try {
          checkPlan(args.plan);
        } catch (error) {
          if (error instanceof PlanError) throw new ToolInputError(`The schedule does not check out: ${error.code}${error.detail ? ` (total ${error.detail}%)` : ""}. Fix it so it adds up to 100%.`);
          throw error;
        }
      }
      return callAdmin("cards", "schedule_save", { slug: clean(args.slug, 200), phase: clean(args.phase, 120), status: args.status, plan: args.plan, note: clean(args.note, 500), extracted_by: "mcp" }, key);
    },
  },
  {
    name: "phase_links_list",
    description: "«ربط المراحل»: names that may be a phase (or a copy) of a main project, waiting for yes / no.",
    inputSchema: { type: "object", properties: {} },
    run: (_args, key) => callAdmin("cards", "link_questions", {}, key),
  },
  {
    name: "phase_link_decide",
    description: "Answer one «ربط المراحل» question: yes moves the units into the main project with the phase name and redirects the old page; no keeps it a project of its own. Ask the user before calling.",
    inputSchema: { type: "object", required: ["id", "answer"], properties: { id: { type: "integer" }, answer: { type: "string", enum: ["yes", "no"] } } },
    run: (args, key) => callAdmin("cards", "link_question_decide", { id: Number(args.id), answer: args.answer }, key),
  },
  {
    name: "project_names_list",
    description:
      "«بوابة المشاريع»: WhatsApp project names not linked to a website project yet, urgent first (launches / offers / many units). " +
      "Each name has a key, its spellings, developer, unit count, waiting updates and a suggested website project. search filters by name or developer.",
    inputSchema: { type: "object", properties: { search: { type: "string" }, urgent_only: { type: "boolean" }, limit: { type: "integer" } } },
    run: async (args, key) => {
      const data = await callAdmin("wa", "names_list", {}, key);
      const wanted = clean(args.search, 100).toLowerCase();
      let names = data.names || [];
      if (args.urgent_only) names = names.filter((row) => row.urgent);
      if (wanted) names = names.filter((row) => [row.name, row.developer, ...(row.spellings || [])].some((value) => String(value || "").toLowerCase().includes(wanted)));
      const limit = Math.min(Math.max(Number(args.limit) || 25, 1), 60);
      return { totals: data.totals, names: names.slice(0, limit).map((row) => ({ key: row.key, name: row.name, developer: row.developer, units: row.units, updates: row.updates, update_types: row.update_types, headlines: row.headlines, suggestion: row.suggestion, urgent: row.urgent })) };
    },
  },
  {
    name: "whatsapp_messages_search",
    description:
      "Search the raw WhatsApp group messages (every group we read), newest first. Use it before saying a detail (price, area, location, payment plan, launch) is missing: " +
      "updates and units hold only part of what the brokers write. search: words that must all appear (project name, developer…); days back (default 14, max 60); group: part of the group name.",
    inputSchema: { type: "object", required: ["search"], properties: { search: { type: "string" }, days: { type: "integer" }, group: { type: "string" }, limit: { type: "integer" } } },
    run: async (args) => {
      const words = clean(args.search, 120).split(/\s+/).map((word) => word.replace(/[*,()%]/g, "")).filter((word) => word.length >= 2).slice(0, 5);
      if (!words.length) throw new ToolInputError("Send search: one or more words (e.g. the project name).");
      const days = Math.min(Math.max(Number(args.days) || 14, 1), 60);
      const limit = Math.min(Math.max(Number(args.limit) || 8, 1), 20);
      const filters = [...words.map((word) => `body.ilike.*${word}*`), ...(clean(args.group, 80) ? [`group_name.ilike.*${clean(args.group, 80).replace(/[*,()%]/g, "")}*`] : [])];
      const params = new URLSearchParams({
        select: "created_at,group_name,body",
        and: `(${filters.join(",")})`,
        created_at: `gte.${new Date(Date.now() - days * 86400000).toISOString()}`,
        order: "created_at.desc",
        limit: String(limit),
      });
      const rows = (await serviceRest(`wa_message_log?${params}`)) || [];
      return {
        found: rows.length,
        messages: rows.map((row) => ({
          date: new Date(row.created_at).toLocaleString("en-GB", { timeZone: "Africa/Cairo" }),
          group: row.group_name,
          text: clean(row.body, 1800),
        })),
      };
    },
  },
  {
    name: "project_find",
    description: "Find a website project by name, slug or id, also projects with no units yet. Use it before saying a project has no page.",
    inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string" } } },
    run: async (args, key) => {
      const project = await findProject(args.query, key);
      return { id: project.id, name: project.name, slug: project.slug, developer: project.developer, location: project.location || null, page: project.slug ? `https://tycoons-inv.com/projects/${project.slug}` : null };
    },
  },
  {
    name: "project_name_decide",
    description:
      "One decision for a name in «بوابة المشاريع» (key from project_names_list): link = it is an existing website project (give project: name, slug or id; " +
      "the name is remembered and all its units and updates move there); new = a new project draft (optional name, developer, area_group); " +
      "ignore = close its units and updates and ignore the name from now on. Ask the user before calling.",
    inputSchema: {
      type: "object",
      required: ["key", "decision"],
      properties: {
        key: { type: "string" },
        decision: { type: "string", enum: ["link", "new", "ignore"] },
        project: { type: "string", description: "For link: website project name, slug or id" },
        name: { type: "string" },
        developer: { type: "string" },
        area_group: { type: "string" },
      },
    },
    run: async (args, key) => {
      const decision = clean(args.decision, 10);
      const payload = { key: clean(args.key, 300), decision };
      if (decision === "link") {
        if (!clean(args.project, 300)) throw new ToolInputError("Send project (the website project to link to).");
        payload.project_id = (await findProject(args.project, key)).id;
      }
      if (decision === "new") Object.assign(payload, { name: clean(args.name, 200), developer: clean(args.developer, 200), area_group: clean(args.area_group, 40) });
      return callAdmin("wa", "name_decide", payload, key);
    },
  },
  {
    name: "change_requests_list",
    description: "Changes waiting for the owner's approval (pending) or the history.",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["pending", "history"] } } },
    run: (args, key) => callAdmin("admin", "requests", { status: clean(args.status, 20) || "pending" }, key),
  },
  {
    name: "change_request_decide",
    description: "Approve, reject or cancel one change request. Ask the user before calling.",
    inputSchema: { type: "object", required: ["id", "decision"], properties: { id: { type: "integer" }, decision: { type: "string", enum: ["approve", "reject", "cancel"] }, note: { type: "string" } } },
    run: (args, key) => callAdmin("admin", "request_decide", { id: Number(args.id), decision: args.decision, note: clean(args.note, 500) }, key),
  },
  {
    name: "project_media_get",
    description: "A project's photos on the website: the cover and the gallery links (plus video and brochure). project = name, slug or id.",
    inputSchema: { type: "object", required: ["project"], properties: { project: { type: "string" } } },
    run: async (args, key) => mediaSummary(await findProject(args.project, key)),
  },
  {
    name: "project_image_upload",
    description:
      "Upload one photo to a project's gallery on the website. Give image_url (a direct public https link to a JPG, PNG or WebP file, at most 10 MB) or, in ChatGPT, image (a file the user attached). " +
      "Use the developer's real photos and renders; never present an AI-made picture as the real project. set_as_cover makes it the main photo. " +
      "Show the user the photo and the project and ask before calling. Then call rebuild_site (after asking) so the page shows it.",
    inputSchema: {
      type: "object",
      required: ["project"],
      properties: {
        project: { type: "string", description: "Project name, slug or id" },
        image_url: { type: "string", description: "Direct https link to the image file" },
        image: { type: "object", description: "A file attached in ChatGPT", properties: { download_url: { type: "string" }, file_id: { type: "string" } } },
        set_as_cover: { type: "boolean" },
      },
    },
    _meta: { "openai/fileParams": ["image"] },
    run: async (args, key) => {
      const link = clean(args.image?.download_url, 2000) || clean(args.image_url, 2000);
      if (!link) throw new ToolInputError("Send image_url (a direct https link to the image) or attach the image.");
      await checkPublicHttps(link);
      const project = await findProject(args.project, key);
      const gallery = galleryOf(project);
      if (gallery.length >= MAX_GALLERY) throw new ToolInputError(`The gallery already has ${MAX_GALLERY} photos. Remove some with project_image_remove first.`);
      const { bytes, type } = await downloadImage(link);
      const signed = await callAdmin("admin", "sign_upload", { kind: "image", target: "project", id: project.id, content_type: type, size: bytes.length }, key);
      const put = await fetch(signed.upload_url, {
        method: "PUT",
        headers: { "content-type": type, apikey: PUBLISHABLE_KEY, "x-upsert": "false", "cache-control": "max-age=31536000" },
        body: bytes,
        signal: AbortSignal.timeout(15000),
      }).catch(() => null);
      if (!put || !put.ok) throw new ToolInputError(`Uploading the photo to storage failed${put ? ` (${put.status})` : ""}. Try again.`);
      const cover = args.set_as_cover === true || !project.image_url ? signed.public_url : project.image_url;
      const nextGallery = [...gallery.filter((url) => url !== signed.public_url), signed.public_url];
      const saved = await saveProjectMedia(project, cover, nextGallery, key);
      return {
        uploaded: signed.public_url,
        size_kb: Math.round(bytes.length / 1024),
        type,
        is_cover: cover === signed.public_url,
        project: mediaSummary({ ...project, image_url: cover, gallery_urls: nextGallery.join(", ") }),
        applied: saved.applied ?? true,
        next: "Ask the user, then call rebuild_site so the website shows the new photo.",
      };
    },
  },
  {
    name: "project_video_upload",
    description:
      "Set a project's video on the website (one video per project; it replaces the current one). Give video_url: a direct public https link to an MP4, MOV or WebM file " +
      "(at most 50 MB), or a WhatsApp file link from our own storage (…/property-images/wa-temp/…), which is copied without downloading. " +
      "Use the developer's real construction or compound video. Ask the user before calling. Then call rebuild_site (after asking) so the page shows it.",
    inputSchema: {
      type: "object",
      required: ["project", "video_url"],
      properties: {
        project: { type: "string", description: "Project name, slug or id" },
        video_url: { type: "string", description: "Direct https link to the video file" },
      },
    },
    run: async (args, key) => {
      const link = clean(args.video_url, 2000);
      if (!link) throw new ToolInputError("Send video_url: a direct https link to the video file.");
      await checkPublicHttps(link);
      const project = await findProject(args.project, key);
      const stored = await storeProjectVideo(project, link, key);
      const saved = await saveProjectMedia(project, project.image_url, galleryOf(project), key, stored.url);
      return {
        uploaded: stored.url,
        size_kb: stored.size_kb,
        type: stored.type,
        replaced: project.video_url || null,
        project: mediaSummary({ ...project, video_url: stored.url }),
        applied: saved.applied ?? true,
        next: "Ask the user, then call rebuild_site so the website shows the new video.",
      };
    },
  },
  {
    name: "project_image_remove",
    description: "Remove one photo (by its link from project_media_get) from a project's gallery. If it was the cover, the next photo becomes the cover. Ask the user before calling.",
    inputSchema: { type: "object", required: ["project", "image_url"], properties: { project: { type: "string" }, image_url: { type: "string" } } },
    run: async (args, key) => {
      const project = await findProject(args.project, key);
      const target = clean(args.image_url, 2000);
      const gallery = galleryOf(project);
      if (!gallery.includes(target) && project.image_url !== target) throw new ToolInputError("That photo is not in this project. Copy the link from project_media_get.");
      const nextGallery = gallery.filter((url) => url !== target);
      const cover = project.image_url === target ? nextGallery[0] || "" : project.image_url;
      await saveProjectMedia(project, cover, nextGallery, key);
      return { removed: target, project: mediaSummary({ ...project, image_url: cover, gallery_urls: nextGallery.join(", ") }) };
    },
  },
  {
    name: "project_create",
    description:
      "Create a new project on the website (name, developer, area_group, sub_area; finishing and description optional). " +
      "Check project_media_get / project_details_list first that it does not exist under another spelling. Ask the user before calling.",
    inputSchema: {
      type: "object",
      required: ["name", "developer", "area_group"],
      properties: {
        name: { type: "string", description: "Project name only, without the developer" },
        developer: { type: "string", description: "Developer name exactly as on the website" },
        new_developer: { type: "boolean", description: "true only if the developer is not on the website yet" },
        area_group: { type: "string", enum: ["New Cairo", "Mostakbal City", "New Capital", "Sheikh Zayed", "October", "North Coast", "New Alamein", "Ain Sokhna", "Other"] },
        sub_area: { type: "string" },
        finishing: { type: "string" },
        description: { type: "string" },
      },
    },
    run: (args, key) => callAdmin("admin", "project_create", {
      values: {
        name: clean(args.name, 200),
        developer: clean(args.developer, 120),
        new_developer: args.new_developer === true,
        area_group: clean(args.area_group, 40),
        sub_area: clean(args.sub_area, 120),
        finishing: clean(args.finishing, 300),
        description: clean(args.description, 2000),
      },
    }, key),
  },
  {
    name: "proposals_list",
    description: "Changes ChatGPT proposed and that wait for the owner (pending, default) or were decided (history). A proposer link sees its own.",
    inputSchema: { type: "object", properties: { status: { type: "string", enum: ["pending", "history"] } } },
    run: (args, key) => listProposals(key, clean(args.status, 20)),
  },
  {
    name: "proposal_decide",
    description: "Owner only: approve (runs the proposed change now with the owner's permissions) or reject one ChatGPT proposal. Ask the user before calling.",
    inputSchema: { type: "object", required: ["id", "decision"], properties: { id: { type: "integer" }, decision: { type: "string", enum: ["approve", "reject"] }, note: { type: "string" } } },
    run: (args, key) => decideProposal(args, key),
  },
  {
    name: "rebuild_site",
    description: "«حدّث الموقع»: rebuild tycoons-inv.com so the website shows the latest data (at most once every 3 minutes). Ask the user before calling.",
    inputSchema: { type: "object", properties: {} },
    run: (_args, key) => callAdmin("admin", "rebuild", {}, key),
  },
];
const TOOL_DEFINITIONS = TOOLS.map(({ name, description, inputSchema, _meta }) => ({ name, description, inputSchema, ...(_meta ? { _meta } : {}) }));
const TOOL_BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

// ------------------------------------------------------------------ proposals (ChatGPT proposer link)

/** Tools that change data. A proposer link turns these into proposals; reads run as usual. */
export const WRITE_TOOLS = new Set([
  "whatsapp_update_apply", "whatsapp_updates_ignore", "whatsapp_units_approve", "whatsapp_units_reject", "whatsapp_units_import_readings",
  "offer_save", "offers_status", "project_details_save", "developer_info_save", "payment_plan_save",
  "phase_link_decide", "project_name_decide", "project_image_upload", "project_image_remove", "project_create", "project_video_upload",
]);
/** Tools a proposer link may not use at all (decisions and publishing stay with the owner). */
const OWNER_ONLY_TOOLS = new Set(["change_request_decide", "proposal_decide", "rebuild_site"]);

/** Checks what can be checked before saving, so the owner only sees proposals that can work. */
async function precheckProposal(tool, args, key) {
  if (tool.name === "payment_plan_save" && args.status !== "not_ready") {
    try {
      checkPlan(args.plan);
    } catch (error) {
      if (error instanceof PlanError) throw new ToolInputError(`The schedule does not check out: ${error.code}${error.detail ? ` (total ${error.detail}%)` : ""}. Fix it so it adds up to 100%.`);
      throw error;
    }
  }
  if (tool.name === "project_image_upload") {
    const link = clean(args.image_url, 2000);
    if (!link) throw new ToolInputError("Send image_url: a direct, public https link to the image file (attached files expire before the owner approves).");
    await downloadImage(link);
    const project = await findProject(args.project, key);
    return { project: project.name, slug: project.slug, photos_now: galleryOf(project).length };
  }
  if (tool.name === "project_video_upload") {
    const link = clean(args.video_url, 2000);
    if (!link) throw new ToolInputError("Send video_url: a direct public https link to the video file.");
    await checkPublicHttps(link);
    if (ownStorageKey(link)) throw new ToolInputError("WhatsApp video links are temporary; send a lasting public link (the developer's site, Drive «anyone with the link», YouTube is not a file).");
    const project = await findProject(args.project, key);
    return { project: project.name, slug: project.slug, video_now: project.video_url || null };
  }
  if (["project_image_remove", "project_create"].includes(tool.name) && args.project) {
    const project = await findProject(args.project, key);
    return { project: project.name, slug: project.slug };
  }
  return {};
}

function proposalSummary(tool, args, checked) {
  const what = clean(args.summary || args.reason, 300);
  const target = checked.project || clean(args.project || args.slug || args.name || args.developer, 120);
  return clean(`${tool.name}${target ? ` — ${target}` : ""}${what ? `: ${what}` : ""}`, 500);
}

/** Proposer link: reads run, changes become proposals, owner-only tools are refused. */
export async function proposerRun(tool, args, key) {
  if (OWNER_ONLY_TOOLS.has(tool.name)) {
    throw new ToolInputError(`${tool.name} is for the owner only. Your changes are saved as proposals; the owner approves them and updates the site.`);
  }
  if (!WRITE_TOOLS.has(tool.name)) return tool.run(args, key);
  const checked = await precheckProposal(tool, args, key);
  const saved = await submitProposal(key, tool.name, args, proposalSummary(tool, args, checked));
  return {
    proposed: true,
    proposal_id: saved?.id,
    status: "pending",
    checked,
    message: "Saved as a proposal. Nothing changed on the website; the owner approves or rejects it.",
  };
}

async function decideProposal(args, key) {
  const id = Number(args.id);
  if (!Number.isInteger(id) || id <= 0) throw new ToolInputError("Send the proposal id from proposals_list.");
  const note = clean(args.note, 500);
  const owner = await requireOwnerLink(key);
  const proposal = await getProposal(id);
  if (proposal.status !== "pending") throw new ToolInputError(`Proposal ${id} is already ${proposal.status}.`);
  if (args.decision === "reject") return { rejected: true, proposal: await markProposal(id, owner, "rejected", note, null) };
  if (args.decision !== "approve") throw new ToolInputError("decision must be approve or reject.");
  const tool = TOOL_BY_NAME.get(proposal.tool);
  if (!tool || !WRITE_TOOLS.has(tool.name)) {
    await markProposal(id, owner, "failed", "unknown tool", null);
    throw new ToolInputError(`Proposal ${id} asks for an unknown tool (${proposal.tool}); marked failed.`);
  }
  let result;
  try {
    result = await tool.run(proposal.args || {}, key);
  } catch (error) {
    const reason = error instanceof ToolInputError ? error.message : "the change failed";
    await markProposal(id, owner, "failed", clean(reason, 500), null).catch(() => {});
    throw new ToolInputError(`Proposal ${id} could not be applied: ${reason}`);
  }
  await markProposal(id, owner, "approved", note, result && typeof result === "object" ? result : { result });
  return { approved: true, proposal_id: id, tool: tool.name, result, next: "When you finish approving, ask the user, then call rebuild_site." };
}

// Proposals live in admin_mcp_proposals and are read/written here with the service key (the same key that
// checks the link), so this works without changing the admin Edge Functions.
async function serviceRest(path, init = {}) {
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!service) throw new ToolInputError("The server is missing its Supabase key. Check the Netlify settings.");
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: service, Authorization: `Bearer ${service}`, "content-type": "application/json", ...(init.headers || {}) },
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ToolInputError(`Proposal storage failed (${response.status}).`);
  return data;
}

const keyHash = (key) => createHash("sha256").update(String(key || "")).digest("hex");

/** The link's admin user: { id, role }. */
export async function linkUser(key) {
  const links = await serviceRest(`admin_mcp_links?token_hash=eq.${keyHash(key)}&revoked_at=is.null&select=user_id&limit=1`);
  const userId = Array.isArray(links) ? links[0]?.user_id : null;
  if (!userId) throw new ToolInputError("The MCP link is no longer valid.");
  const users = await serviceRest(`admin_users?id=eq.${encodeURIComponent(userId)}&active=is.true&select=id,role&limit=1`);
  const user = Array.isArray(users) ? users[0] : null;
  if (!user) throw new ToolInputError("The MCP link's user is disabled.");
  return user;
}

async function roleOf(key) {
  return (await linkUser(key)).role || "editor";
}

async function requireOwnerLink(key) {
  const user = await linkUser(key);
  if (user.role !== "owner") throw new ToolInputError("Only the owner's link can decide proposals.");
  return user;
}

async function submitProposal(key, tool, args, summary) {
  const user = await linkUser(key);
  if (JSON.stringify(args).length > 100_000) throw new ToolInputError("The change is too large to save as a proposal.");
  const rows = await serviceRest("admin_mcp_proposals", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ created_by: user.id, tool, args, summary: summary || null, status: "pending" }),
  });
  return Array.isArray(rows) ? rows[0] : rows;
}

async function listProposals(key, status) {
  const user = await linkUser(key);
  const history = status === "history";
  const filter = history ? "status=neq.pending&order=id.desc&limit=100" : "status=eq.pending&order=id.asc&limit=200";
  const mine = user.role === "owner" ? "" : `&created_by=eq.${encodeURIComponent(user.id)}`;
  const rows = await serviceRest(`admin_mcp_proposals?select=id,created_at,tool,args,summary,status,decided_at,note,result&${filter}${mine}`);
  return { proposals: Array.isArray(rows) ? rows : [] };
}

async function getProposal(id) {
  const rows = await serviceRest(`admin_mcp_proposals?id=eq.${id}&select=*&limit=1`);
  const proposal = Array.isArray(rows) ? rows[0] : null;
  if (!proposal) throw new ToolInputError(`No proposal ${id}.`);
  return proposal;
}

async function markProposal(id, owner, status, note, result) {
  const rows = await serviceRest(`admin_mcp_proposals?id=eq.${id}&status=eq.pending`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ status, decided_by: owner.id, decided_at: new Date().toISOString(), note: note || null, result: result ?? null }),
  });
  if (!Array.isArray(rows) || !rows.length) throw new ToolInputError(`Proposal ${id} was already decided.`);
  return rows[0];
}

const INSTRUCTIONS =
  "Tycoons admin. Read freely; before any tool that changes data (apply, ignore, approve, reject, save, status, decide, rebuild) show the user what will change and wait for a clear yes. " +
  "Payment plans: read the file the user gives you, show the schedule as % per year, check it adds up to 100% with the down payment and any handover payment, then payment_plan_save. " +
  "Sales text in project details never names listing websites or explains how figures were collected. Offers that end need valid_until. Dates are Cairo time. " +
  "Photos: project_image_upload takes a direct public image link or an attached file; use real developer photos, show the user the photo first, then rebuild_site. " +
  "Videos: project_video_upload sets the project's one video (MP4/MOV/WebM, 50 MB) from a direct link or a WhatsApp file in our storage. " +
  "ChatGPT proposals: proposals_list shows them; proposal_decide approves (runs the change) or rejects one.";

const PROPOSER_INSTRUCTIONS =
  "Tycoons admin — proposal link. You can read everything. You cannot change the website: every change tool (save, apply, ignore, approve, reject, status, upload, remove, create) " +
  "is checked and saved as a proposal that the owner approves or rejects, so you may call them without asking first. Each proposal must be correct and complete on its own: " +
  "never invent figures; put your sources and reasoning in the tool's evidence/notes fields or in a short summary argument. " +
  "Photos: give image_url as a direct public https link to a real developer photo (no other websites' logos, watermarks or phone numbers). " +
  "Payment plans must add up to 100%. Offers that end need valid_until. Sales text never names listing websites. Use proposals_list to see what you already proposed and do not repeat it.";

// ------------------------------------------------------------------ JSON-RPC

const jsonRpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const jsonRpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const toolResult = (data) => ({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data, isError: false });
const toolError = (error) => ({
  content: [{ type: "text", text: error instanceof ToolInputError ? error.message : "Tool failed. Try again or check the Netlify function log." }],
  isError: true,
});

function headers(protocolVersion = LATEST_PROTOCOL_VERSION, origin = null) {
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "MCP-Protocol-Version": protocolVersion,
    ...(origin
      ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, MCP-Protocol-Version, MCP-Session-Id" }
      : {}),
  };
}

export async function handleRpc(body, key, protocolHeader, run = (tool, args) => tool.run(args, key), options = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body) || body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return { status: 400, body: jsonRpcError(body?.id, -32600, "Invalid Request") };
  }
  const isNotification = body.id === undefined;
  let protocolVersion = LATEST_PROTOCOL_VERSION;
  if (body.method === "initialize") {
    const requested = clean(body.params?.protocolVersion, 32);
    protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requested) ? requested : LATEST_PROTOCOL_VERSION;
  } else if (protocolHeader) {
    if (!SUPPORTED_PROTOCOL_VERSIONS.has(protocolHeader)) return { status: 400, body: jsonRpcError(body.id, -32600, "Unsupported MCP-Protocol-Version") };
    protocolVersion = protocolHeader;
  }
  if (isNotification) return { status: 202, body: null, protocolVersion };
  if (body.method === "initialize") {
    return {
      status: 200,
      protocolVersion,
      body: jsonRpcResult(body.id, {
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: SERVER_NAME, title: "Tycoons Admin", version: SERVER_VERSION },
        instructions: options.instructions || INSTRUCTIONS,
      }),
    };
  }
  if (body.method === "ping") return { status: 200, protocolVersion, body: jsonRpcResult(body.id, {}) };
  if (body.method === "tools/list") return { status: 200, protocolVersion, body: jsonRpcResult(body.id, { tools: options.brain ? brainTools.map(({ run, ...definition }) => definition) : TOOL_DEFINITIONS }) };
  if (body.method === "tools/call") {
    const tool = options.brain ? brainTools.find(t => t.name === body.params?.name) : TOOL_BY_NAME.get(clean(body.params?.name, 100));
    if (!tool) return { status: 200, protocolVersion, body: jsonRpcResult(body.id, toolError(new ToolInputError(`Unknown tool: ${clean(body.params?.name, 100) || "missing"}`))) };
    const args = body.params?.arguments && typeof body.params.arguments === "object" ? body.params.arguments : {};
    try {
      return { status: 200, protocolVersion, body: jsonRpcResult(body.id, toolResult(await run(tool, args))) };
    } catch (error) {
      if (!(error instanceof ToolInputError)) console.error(`[Admin MCP] ${tool.name} failed`, error);
      return { status: 200, protocolVersion, body: jsonRpcResult(body.id, toolError(error)) };
    }
  }
  return { status: 200, protocolVersion, body: jsonRpcError(body.id, -32601, "Method not found") };
}

/** The key must belong to a live, not revoked Admin MCP link. Marks it used. */
async function linkIsLive(key) {
  if (!/^[a-f0-9]{48}$/.test(key || "")) return false;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!service) return false;
  const hash = createHash("sha256").update(key).digest("hex");
  const headersFor = { apikey: service, Authorization: `Bearer ${service}` };
  const rows = await fetch(`${SUPABASE_URL}/rest/v1/admin_mcp_links?token_hash=eq.${hash}&revoked_at=is.null&select=id&limit=1`, { headers: headersFor })
    .then((r) => r.json()).catch(() => []);
  if (!Array.isArray(rows) || !rows[0]) return false;
  fetch(`${SUPABASE_URL}/rest/v1/admin_mcp_links?id=eq.${rows[0].id}`, {
    method: "PATCH",
    headers: { ...headersFor, "content-type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ last_used_at: new Date().toISOString() }),
  }).catch(() => {});
  return true;
}

export default async function adminMcp(request, context) {
  const origin = request.headers.get("origin");
  const sameOrigin = origin && origin === new URL(request.url).origin;
  const originOk = !origin || sameOrigin || ALLOWED_ORIGINS.has(origin) || /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(origin);
  const corsOrigin = origin && originOk ? origin : null;
  if (!originOk) return new Response(JSON.stringify(jsonRpcError(null, -32600, "Origin not allowed")), { status: 403, headers: headers() });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(undefined, corsOrigin) });

  const key = context?.params?.key || new URL(request.url).pathname.split("/").filter(Boolean).pop();
  const header = request.headers.get("authorization");
  const bearer = /^Bearer ([^ ]+)$/i.exec(header || "")?.[1];
  const brain = key === "brain" ? ownerKey(bearer) : !header && ownerKey(key);
  if (!brain && !(await linkIsLive(key))) return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: headers(undefined, corsOrigin) });
  if (request.method !== "POST") {
    return new Response(JSON.stringify(jsonRpcError(null, -32600, "Only POST is supported")), { status: 405, headers: { ...headers(undefined, corsOrigin), Allow: "POST, OPTIONS" } });
  }
  if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
    return new Response(JSON.stringify(jsonRpcError(null, -32600, "Content-Type must be application/json")), { status: 415, headers: headers(undefined, corsOrigin) });
  }
  const raw = await request.text().catch(() => "");
  if (!raw || Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
    return new Response(JSON.stringify(jsonRpcError(null, -32700, raw ? "Request body is too large" : "Empty request body")), { status: raw ? 413 : 400, headers: headers(undefined, corsOrigin) });
  }
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(JSON.stringify(jsonRpcError(null, -32700, "Parse error")), { status: 400, headers: headers(undefined, corsOrigin) });
  }
  // The link's role decides what tools/call does (proposer → proposals) and which instructions the chat gets.
  let role = null;
  const needsRole = !brain && (body?.method === "initialize" || body?.method === "tools/call");
  if (needsRole) {
    try {
      role = await roleOf(key);
    } catch {
      role = null;
    }
  }
  if (needsRole && !role) {
    return new Response(JSON.stringify(jsonRpcError(body?.id, -32603, "Could not check the MCP link. Try again.")), { status: 503, headers: headers(undefined, corsOrigin) });
  }
  const run = role === "proposer" ? (tool, args) => proposerRun(tool, args, key) : (tool, args) => tool.run(args, key);
  const result = await handleRpc(body, key, request.headers.get("mcp-protocol-version"), run, { brain, instructions: brain ? "Show draft previews and wait for explicit user approval before saving. Never publish or roll back." : role === "proposer" ? PROPOSER_INSTRUCTIONS : INSTRUCTIONS });
  return new Response(result.body === null ? null : JSON.stringify(result.body), { status: result.status, headers: headers(result.protocolVersion, corsOrigin) });
}

export { TOOL_DEFINITIONS, TOOL_BY_NAME, PROPOSER_INSTRUCTIONS };
export const config = {
  path: "/mcp/admin/:key",
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
