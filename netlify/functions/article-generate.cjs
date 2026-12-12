"use strict";

const crypto = require("node:crypto");
const { AsyncLocalStorage } = require("node:async_hooks");
const { claudeResponses } = require("./_anthropic-provider.cjs");
const { seoBrief } = require("./_seo-brief.cjs");
const { GUIDE_WORDS, bodyWords, buildExpandRequest, normalizeDraftDigits, buildTranslateRequest, englishLinks, RESEARCH_FALLBACK_MODEL, IDEMPOTENCY_RE, jsonResponse, parseRequest, safeProject, safeUnit, sourceRefs, webSourceRefs, buildOpenAiRequest, buildResearchRequest, buildRewriteRequest, buildProjectFaqRequest, parseOpenAiOutput, groundInputForFacts, sanitizeResearchFacts } = require("./_article-generation.cjs");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";
const PROVIDER_CREDIT_CODES = new Set(["credit_balance_exhausted"]);
const PROVIDER_SPEND_CODES = new Set(["organization_spend_limit_exceeded", "project_spend_limit_exceeded", "billing_hard_limit_reached"]);
const PROVIDER_USAGE_CODES = new Set(["organization_usage_limit_exceeded"]);
const PROVIDER_RATE_CODES = new Set(["rate_limit_exceeded", "slow_down"]);
const SAFE_PROVIDER_CODES = new Set([
  ...PROVIDER_CREDIT_CODES, ...PROVIDER_SPEND_CODES, ...PROVIDER_USAGE_CODES, ...PROVIDER_RATE_CODES,
  "insufficient_quota", "invalid_api_key", "model_not_found", "server_is_overloaded",
]);
const SAFE_PROVIDER_TYPES = new Set(["insufficient_quota", "rate_limit_error", "invalid_request_error", "permission_error", "service_unavailable_error"]);

function safeProviderParam(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > 80 || /(?:sk-|key|token|secret|bearer|authorization)/i.test(text)) return undefined;
  return /^[a-zA-Z][a-zA-Z0-9_.\[\]-]*$/.test(text) ? text : undefined;
}

function safeProviderRequestId(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return /^req[-_][a-zA-Z0-9_-]{1,150}$/.test(text) ? text : undefined;
}

function providerFailure(response, data) {
  const providerError = data?.error && typeof data.error === "object" && !Array.isArray(data.error) ? data.error : {};
  const rawCode = typeof providerError.code === "string" ? providerError.code : "";
  const rawType = typeof providerError.type === "string" ? providerError.type : "";
  const code = SAFE_PROVIDER_CODES.has(rawCode) ? rawCode : undefined;
  const type = SAFE_PROVIDER_TYPES.has(rawType) ? rawType : undefined;
  const param = safeProviderParam(providerError.param);
  const requestId = safeProviderRequestId(response.headers?.get?.("x-request-id"));
  const retryAfter = Number(response.headers?.get?.("retry-after"));
  const retryAfterSeconds = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.ceil(retryAfter) : null;
  let message = "generation_provider_failed";
  let status = 502;

  if (PROVIDER_CREDIT_CODES.has(code)) message = "generation_provider_credit_exhausted";
  else if (PROVIDER_SPEND_CODES.has(code)) message = "generation_provider_spend_limit_exceeded";
  else if (PROVIDER_USAGE_CODES.has(code)) message = "generation_provider_usage_limit_exceeded";
  else if (code === "insufficient_quota") message = "generation_provider_quota_exceeded";
  else if (response.status === 401) { message = "generation_provider_authentication_failed"; status = 503; }
  else if (code === "model_not_found") { message = "generation_provider_model_access_failed"; status = 503; }
  else if (response.status === 403) { message = "generation_provider_permission_denied"; status = 503; }
  else if (response.status === 429 && (PROVIDER_RATE_CODES.has(code) || type === "rate_limit_error")) {
    message = "generation_provider_rate_limited";
    status = 429;
  } else if (response.status === 429) {
    message = "generation_provider_limit_unknown";
    status = 503;
  } else if (response.status >= 500) {
    message = "generation_provider_unavailable";
    status = 503;
  } else if (response.status === 400) {
    message = "generation_provider_request_invalid";
  }

  const diagnostics = {
    stage: "provider_response",
    provider_status: response.status,
    ...(code ? { provider_error_code: code } : {}),
    ...(type ? { provider_error_type: type } : {}),
    ...(param ? { provider_error_param: param } : {}),
    ...(requestId ? { provider_request_id: requestId } : {}),
  };
  return Object.assign(new Error(message), {
    status,
    diagnostics,
    ...(message === "generation_provider_rate_limited" && retryAfterSeconds ? { retryAfterSeconds } : {}),
  });
}

async function fetchJson(url, options, timeoutMs = 20000, classifyProviderErrors = false) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    if (!classifyProviderErrors) throw error;
    throw Object.assign(new Error("generation_provider_unavailable"), {
      status: 503,
      diagnostics: { stage: "provider_transport", ...(["AbortError", "TimeoutError", "TypeError"].includes(error?.name) ? { provider_error_type: error.name } : {}) },
    });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok && classifyProviderErrors) throw providerFailure(response, data);
  if (!response.ok) throw Object.assign(new Error(data.error || `upstream_${response.status}`), { status: [400, 401, 404, 409, 429].includes(response.status) ? response.status : 502 });
  return data;
}

async function adminCall(token, action, payload = {}) {
  if (token.length < 32) throw Object.assign(new Error("login_required"), { status: 401 });
  return fetchJson(`${SUPABASE_URL}/functions/v1/tycoons-admin`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: SUPABASE_KEY, "x-admin-token": token },
    body: JSON.stringify({ action, ...payload }),
  });
}

// Which AI writes the articles: ARTICLE_PROVIDER=anthropic|openai. Without it, Claude is used
// once ANTHROPIC_API_KEY is set, otherwise OpenAI as before.
function articleProvider() {
  const chosen = String(process.env.ARTICLE_PROVIDER || "").toLowerCase();
  if (chosen === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (chosen === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";
  return process.env.ANTHROPIC_API_KEY ? "anthropic" : process.env.OPENAI_API_KEY ? "openai" : "";
}

// Account-level Claude failures (key, credit, model access, outage) fall back to OpenAI once,
// only when ARTICLE_OPENAI_FALLBACK=on (Ahmed, 2 Dec 2026: off by default, so a failed Claude
// article waits instead of spending OpenAI credit). Content or validation problems never switch provider.
const openAiFallbackOn = () => String(process.env.ARTICLE_OPENAI_FALLBACK || "").toLowerCase() === "on";
const CLAUDE_FALLBACK_ERRORS = new Set([
  "generation_provider_authentication_failed", "generation_provider_permission_denied", "generation_provider_model_access_failed",
  "generation_provider_credit_exhausted", "generation_provider_spend_limit_exceeded", "generation_provider_unavailable",
]);

const CLAUDE_TIMEOUT_MS = 9 * 60 * 1000;

function openAiCall(request, timeoutMs, safetyId) {
  return fetchJson("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "content-type": "application/json",
      "OpenAI-Safety-Identifier": `tycoons-admin-${safetyId}`,
    },
    // claude_model is only for the Claude path; OpenAI rejects unknown fields.
    body: JSON.stringify({ ...request, claude_model: undefined, claude_effort: undefined }),
  }, timeoutMs, true);
}

// Every paid AI call of an article is logged in article_ai_usage (Dec 2026: 6$ in a day with no
// record of where). USD per million tokens [input, output]; web search 10$ per 1000.
const USAGE_PRICES = {
  "gpt-6.3-astra": [8, 40],
  "claude-opus-5-5": [4, 20], "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5],
  "gpt-6.1-sol": [2, 10], "gpt-6.1-terra": [1, 5], "gpt-6-luna": [0.1, 0.5], "gpt-5-mini": [0.25, 2],
};
const usageContext = new AsyncLocalStorage();
const stage = (name, fn) => usageContext.run({ ...(usageContext.getStore() || {}), stage: name }, fn);

function callCost(model, usage = {}) {
  const key = Object.keys(USAGE_PRICES).find((name) => String(model || "").startsWith(name));
  const [inPrice, outPrice] = USAGE_PRICES[key] || [4, 20];
  if (key === "gpt-6.3-astra") {
    const total = Number(usage.input_tokens) || 0;
    const cached = Number(usage.input_tokens_details?.cached_tokens ?? usage.cache_read_input_tokens) || 0;
    const written = Number(usage.input_tokens_details?.cache_write_tokens ?? usage.cache_creation_input_tokens) || 0;
    const long = total > 272000;
    return (Math.max(0, total - cached - written) * (long ? 16 : inPrice)
      + cached * (long ? 0.8 : 0.4) + written * (long ? 20 : 10)
      + (Number(usage.output_tokens) || 0) * (long ? 60 : outPrice)) / 1e6
      + (Number(usage.web_searches) || 0) * 0.01;
  }
  const cacheRead = Number(usage.cache_read_input_tokens) || 0;
  const cacheWrite = Number(usage.cache_creation_input_tokens) || 0;
  // input_tokens from the Claude provider already includes the cached tokens (allInputTokens).
  const input = Math.max(0, (Number(usage.input_tokens) || 0) - cacheRead - cacheWrite);
  // Dec 2026: Claude prices cache reads at 10% and cache writes at 125% of the input price (the log used to miss
  // the writes, so it showed about a third of the real article bill).
  return (input * inPrice + cacheRead * inPrice * 0.1 + cacheWrite * inPrice * 1.25 + (Number(usage.output_tokens) || 0) * outPrice) / 1e6 + (Number(usage.web_searches) || 0) * 0.01;
}

async function recordUsage(request, response, error) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ctx = usageContext.getStore();
  if (!key || !ctx) return;
  const usage = response?.usage || {};
  const model = String(response?.model || request?.claude_model || request?.model || "");
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/article_ai_usage`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        run_id: ctx.runId, project_id: ctx.projectId || null, language: ctx.language || null, action: ctx.action || null,
        stage: ctx.stage || request?.text?.format?.name || "call", provider: response?.provider || (/^claude-/.test(model) ? "anthropic" : "openai"), model,
        input_tokens: Number(usage.input_tokens) || 0, output_tokens: Number(usage.output_tokens) || 0,
        cache_read_tokens: (Number(usage.input_tokens_details?.cached_tokens ?? usage.cache_read_input_tokens) || 0) + (Number(usage.cache_creation_input_tokens) || 0), web_searches: Number(usage.web_searches) || 0,
        cost_usd: Number(callCost(model, usage).toFixed(5)), ok: !error, error: error ? String(error.message || error).slice(0, 200) : null,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch { /* logging never blocks an article */ }
}

/**
 * Sends one request to the configured provider. `openAiRetry` is the optional OpenAI-only
 * second request (the web-search fallback model) used when the first OpenAI request is rejected.
 */
async function providerCall(request, timeoutMs, safetyId, openAiRetry = null) {
  try {
    const response = await rawProviderCall(request, timeoutMs, safetyId, openAiRetry);
    await recordUsage(request, response, null);
    return response;
  } catch (error) {
    await recordUsage(request, null, error);
    throw error;
  }
}

async function rawProviderCall(request, timeoutMs, safetyId, openAiRetry = null) {
  if (articleProvider() === "anthropic") {
    try {
      // Claude always runs in the background function (up to 15 minutes), so it gets up to 9.
      return await claudeResponses(request, Math.max(timeoutMs, CLAUDE_TIMEOUT_MS));
    } catch (error) {
      // A timeout may still be writing on Claude's side, so it never triggers a second paid draft.
      if (!openAiFallbackOn() || !process.env.OPENAI_API_KEY || !CLAUDE_FALLBACK_ERRORS.has(error?.message) || error?.diagnostics?.stage !== "provider_response") throw error;
      console.error("[article-generate]", JSON.stringify({ fallback: "openai", error: error.message, ...(error.diagnostics || {}) }));
    }
  }
  try {
    return await openAiCall(request, timeoutMs, safetyId);
  } catch (error) {
    // A model that rejects web search fails fast with a request/model error;
    // retry once on the documented web-search model. Timeouts are not retried.
    if (!openAiRetry || !["generation_provider_request_invalid", "generation_provider_model_access_failed"].includes(error?.message)) throw error;
    return openAiCall(openAiRetry.request, openAiRetry.timeoutMs, safetyId);
  }
}

async function loadPublicFacts(input) {
  const select = "id,name,slug,developer,location,sub_area,description,hero_text,highlights,faq,merged_into";
  let url;
  if (input.targetType === "project") {
    if (!input.projectId) throw Object.assign(new Error("project_required"), { status: 400 });
    url = `${SUPABASE_URL}/rest/v1/projects?select=${select}&id=eq.${encodeURIComponent(input.projectId)}&limit=1`;
  } else {
    if (!input.areaName) throw Object.assign(new Error("area_required"), { status: 400 });
    url = `${SUPABASE_URL}/rest/v1/projects?select=${select}&location=ilike.*${encodeURIComponent(input.areaName)}*&order=name&limit=12`;
  }
  const rows = await fetchJson(url, { headers: { apikey: SUPABASE_KEY, Accept: "application/json" } });
  if (!Array.isArray(rows) || !rows.length) throw Object.assign(new Error("public_facts_not_found"), { status: 404 });
  // One page per project (docs/BUILD-RULES.md §6): a phase merged into a main project is a section
  // of that project's guide, never an article of its own.
  if (input.targetType === "project" && rows[0]?.merged_into) throw Object.assign(new Error("project_merged_phase"), { status: 409 });
  const projects = rows.map(safeProject);
  const projectIds = projects.map((project) => project.id).filter(Boolean).slice(0, 12);
  const unitSelect = "id,project_id,unit_type,bedrooms_text,area_sqm,starting_price,down_payment_text,installments_text,delivery_text,availability_status,last_updated_at";
  const unitUrl = `${SUPABASE_URL}/rest/v1/units?select=${unitSelect}&project_id=in.(${projectIds.map(encodeURIComponent).join(',')})&availability_status=eq.available&order=last_updated_at.desc&limit=${input.targetType === "project" ? 24 : 18}`;
  const unitRows = input.action === "draft" && projectIds.length ? await fetchJson(unitUrl, { headers: { apikey: SUPABASE_KEY, Accept: "application/json" } }) : [];
  const units = Array.isArray(unitRows) ? unitRows.map(safeUnit) : [];
  return { projects, units };
}

async function research(input, safetyId) {
  const { projects } = await loadPublicFacts(input);
  const response = await providerCall(buildResearchRequest(input, projects), 50000, safetyId, { request: buildResearchRequest(input, projects, RESEARCH_FALLBACK_MODEL), timeoutMs: 45000 });
  return parseOpenAiOutput(response, "research", { input, projects });
}

async function projectFaq(input, safetyId) {
  const { projects } = await loadPublicFacts(input);
  const response = await providerCall(buildProjectFaqRequest(projects), 50000, safetyId, { request: buildProjectFaqRequest(projects, RESEARCH_FALLBACK_MODEL), timeoutMs: 45000 });
  return parseOpenAiOutput(response, "project_faq", { input, projects });
}

async function rewrite(input, safetyId) {
  const { projects } = await loadPublicFacts(input);
  const response = await providerCall(buildRewriteRequest(input, projects), 45000, safetyId);
  return parseOpenAiOutput(response, "rewrite", { input, projects });
}

// "اكتب المقال": one claim for the whole article. Google data (keyword + what ranks) →
// web research on that keyword → draft in the ranking pages' order. Saved as a draft only.
const SOFT_RESEARCH_ERRORS = new Set(["generation_shape_invalid", "generation_invalid", "generation_empty", "generation_refused", "generation_incomplete", "generation_incomplete_max_output_tokens"]);

// Every guide's SEO brief is kept (article_seo_briefs) with where its keyword came from, so the
// free sources can later be compared with DataForSEO on Search Console results. Never blocks.
async function recordBrief(input, brief, extra = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !brief?.keyword) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/article_seo_briefs`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({
        project_id: input.projectId || null, language: input.language === "en" ? "en" : "ar", keyword: brief.keyword,
        source: extra.source || brief.source || "ai", question_source: brief.question_source || null,
        brief: { volumes: brief.volumes, variants: brief.variants, questions: brief.questions, gsc_queries: brief.gsc_queries, suggestions: brief.suggestions, notes: brief.notes, keyword_source: brief.source, ...(extra.translation_of ? { translation_of: extra.translation_of } : {}) },
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch { /* the article still gets written */ }
}

async function siteProjects(brief, project) {
  // The same developer's other projects on our site: each has its own page, so the guide never
  // targets their names (no two pages competing for one search).
  try {
    const developer = String(project?.developer || "").trim();
    const rows = developer ? await fetchJson(`${SUPABASE_URL}/rest/v1/projects?select=id,name,merged_into&developer=eq.${encodeURIComponent(developer)}&limit=60`, { headers: { apikey: SUPABASE_KEY, Accept: "application/json" } }) : [];
    const list = Array.isArray(rows) ? rows : [];
    const own = String(project?.id || "");
    // Phases merged into this project are sections of this guide (one page per project); the
    // developer's other projects keep their own pages, so the guide never targets their names.
    brief.phases = list.filter((row) => own && String(row?.merged_into || "") === own).map((row) => String(row?.name || "").trim())
      .map((name) => name.replace(new RegExp(`^${String(project?.name || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[-–—:]\\s*`, "i"), "").trim()).filter(Boolean).slice(0, 20);
    brief.site_projects = list.filter((row) => !row?.merged_into).map((row) => String(row?.name || "").trim()).filter((name) => name && name !== project?.name).slice(0, 20);
  } catch {
    brief.site_projects = [];
    brief.phases = [];
  }
}

/** The published Arabic guide of a project, or null. */
async function publishedArabic(projectId) {
  if (!projectId) return null;
  try {
    const rows = await fetchJson(`${SUPABASE_URL}/rest/v1/published_editorial_articles?select=id,title,excerpt,body_markdown,key_takeaways,faq,source_refs&project_id=eq.${encodeURIComponent(projectId)}&language=eq.ar&target_type=eq.project&order=published_at.desc&limit=1`, { headers: { apikey: SUPABASE_KEY, Accept: "application/json" } });
    const row = Array.isArray(rows) ? rows[0] : null;
    return row?.body_markdown ? row : null;
  } catch {
    return null;
  }
}

// The newest Arabic draft guide of the project (drafts are private: service role only).
async function arabicDraft(projectId) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!projectId || !key) return null;
  try {
    const rows = await fetchJson(`${SUPABASE_URL}/rest/v1/editorial_articles?select=id,title,excerpt,body_markdown,key_takeaways,faq,source_refs&project_id=eq.${encodeURIComponent(projectId)}&language=eq.ar&target_type=eq.project&order=updated_at.desc&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" } });
    const row = Array.isArray(rows) ? rows[0] : null;
    return row?.body_markdown ? row : null;
  } catch {
    return null;
  }
}

// Research that contradicts our location data becomes a pending change request in «الموافقات»
// (Dec 2026): the owner approves it with one click; nothing is changed on its own.
const CONFLICT_LABELS = { location: "الموقع", sub_area: "المنطقة الفرعية" };
async function proposeDataFixes(project, conflicts) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || !project?.id || !Array.isArray(conflicts) || !conflicts.length) return [];
  const headers = { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", Accept: "application/json" };
  const made = [];
  try {
    const users = await fetchJson(`${SUPABASE_URL}/rest/v1/admin_users?select=id&username=eq.article-research&limit=1`, { headers });
    const userId = Array.isArray(users) ? users[0]?.id : null;
    if (!userId) return [];
    const pending = await fetchJson(`${SUPABASE_URL}/rest/v1/admin_change_requests?select=ops&status=eq.pending&project_id=eq.${encodeURIComponent(project.id)}`, { headers });
    const waiting = new Set((Array.isArray(pending) ? pending : []).flatMap((row) => (row.ops || []).flatMap((op) => Object.keys(op?.values || {}))));
    for (const item of conflicts) {
      if (waiting.has(item.field) || String(project[item.field] || "").trim().toLowerCase() === item.found.toLowerCase()) continue;
      const hosts = [...new Set(item.sources.map((source) => { try { return new URL(source.url).hostname.replace(/^www\./, ""); } catch { return ""; } }).filter(Boolean))].join("، ");
      const response = await fetch(`${SUPABASE_URL}/rest/v1/admin_change_requests`, {
        method: "POST", headers: { ...headers, Prefer: "return=minimal" },
        body: JSON.stringify({
          created_by: userId, entity: "project", action: "update", target_id: project.id, project_id: project.id,
          summary: `بحث المقال — ${CONFLICT_LABELS[item.field]} في ${project.name}: عندنا «${project[item.field] || "فاضي"}» والمصادر بتقول «${item.found}» (${item.confidence === "official" ? "موقع المطور" : "مصدرين مستقلين"}: ${hosts})`.slice(0, 500),
          ops: [{ op: "project_update", id: project.id, values: { [item.field]: item.found } }],
          before: null, status: "pending",
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) { made.push(item.field); waiting.add(item.field); }
    }
  } catch { /* a proposal never blocks the article */ }
  return made;
}

// What our own data already says about the project: the research only fills the gaps (Dec 2026).
function knownFacts(project = {}, units = []) {
  const lines = [];
  if (project.name) lines.push(`${project.name} by ${project.developer || "?"} in ${project.location || "?"}`);
  lines.push(`OUR location: ${project.location || "?"}`, `OUR sub_area: ${project.sub_area || "?"}`);
  if (project.hero_text) lines.push(project.hero_text);
  if (project.description) lines.push(project.description.slice(0, 1200));
  for (const item of (project.highlights || []).slice(0, 8)) lines.push(`- ${item}`);
  for (const item of (project.faq || []).slice(0, 6)) {
    const q = item?.question || item?.q; const a = item?.answer || item?.a;
    if (q && a) lines.push(`Q: ${String(q).slice(0, 160)} A: ${String(a).slice(0, 300)}`);
  }
  const types = [...new Set(units.map((unit) => unit.unit_type).filter(Boolean))].slice(0, 8);
  const areas = units.map((unit) => Number(unit.area_sqm)).filter((value) => value > 0);
  if (types.length) lines.push(`Unit types we sell now: ${types.join(", ")}${areas.length ? ` (${Math.min(...areas)} to ${Math.max(...areas)} m²)` : ""}.`);
  return lines.join("\n").slice(0, 3500);
}

// What buyers search for, from the free keyword sources and our own Search Console data.
function searchIntent(brief = {}) {
  const parts = [];
  if (brief.variants?.length) parts.push(`Search phrases: ${brief.variants.slice(0, 8).join(" | ")}`);
  if (brief.questions?.length) parts.push(`Buyer questions: ${brief.questions.slice(0, 8).join(" | ")}`);
  const gsc = (brief.gsc_queries || []).map((row) => row?.query).filter(Boolean).slice(0, 10);
  if (gsc.length) parts.push(`Queries that already show our site on Google: ${gsc.join(" | ")}`);
  return parts.join("\n").slice(0, 1500);
}

const { unitPath } = require("./_unit-url.cjs");

/** /units/<uuid> links → the readable /units/<8hex>-<type>-<bedrooms>-<project> form the site uses. */
function readableUnitLinks(markdown, units = [], projects = []) {
  const slugOf = new Map(projects.map((project) => [String(project.id), project.slug]));
  const byId = new Map(units.map((unit) => [String(unit.id).toLowerCase(), unit]));
  return String(markdown || "").replace(/\]\(\/units\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/gi, (match, id) => {
    const unit = byId.get(id.toLowerCase());
    return unit ? `](${unitPath({ id: unit.id, unit_type: unit.unit_type, bedrooms_text: unit.bedrooms, project_slug: slugOf.get(String(unit.project_id)) })})` : match;
  });
}

/**
 * Slugs are unique across all articles (both languages). A new guide whose slug is already taken by
 * another article (e.g. the English draft of the same project) gets a language suffix, then a
 * number, so saving never fails on the slug. Needs the service role; without it the slug is kept.
 */
async function uniqueSlug(slug, language) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const base = String(slug || "").trim();
  if (!key || !base) return base;
  const taken = async (value) => {
    const rows = await fetchJson(`${SUPABASE_URL}/rest/v1/editorial_articles?select=id&slug=eq.${encodeURIComponent(value)}&limit=1`, { headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" } });
    return Array.isArray(rows) && rows.length > 0;
  };
  try {
    if (!(await taken(base))) return base;
    const suffix = language === "en" ? "en" : "ar";
    for (const candidate of [`${base}-${suffix}`, ...[2, 3, 4, 5].map((n) => `${base}-${suffix}-${n}`)]) if (!(await taken(candidate))) return candidate;
  } catch { /* keep the slug; the save reports a clash */ }
  return base;
}

const SAMPLE_SECTIONS = /\n+##\s+(?:عينة حديثة من الوحدات المتاحة|Recent sample of available units|حقائق تجارية موثقة للمراجعة|Sourced commercial facts for review)\n(?:-[^\n]*\n?)*/g;

// English guide of a project that already has a published Arabic guide: translated (Sonnet), no
// new web research, so the numbers can never differ between the two languages.
async function translate(input, arabic, safetyId) {
  const { projects, units } = await loadPublicFacts({ ...input, action: "draft" });
  const brief = await stage("keyword_variants", () => seoBrief(projects[0], "en", (request) => providerCall(request, 60000, safetyId)));
  await siteProjects(brief, projects[0]);
  const draftInput = { ...input, language: "en", action: "draft", topic: brief.keyword, seoBrief: brief };
  const groundedInput = groundInputForFacts(draftInput, projects);
  const response = await stage("translate", () => providerCall(buildTranslateRequest(groundedInput, projects, units, arabic), 60000, safetyId));
  const parsed = parseOpenAiOutput(response, "draft", { input: groundedInput, projects, units });
  Object.assign(parsed, normalizeDraftDigits(parsed));
  parsed.body_markdown = readableUnitLinks(englishLinks(parsed.body_markdown).replace(SAMPLE_SECTIONS, "\n").trim(), units, projects);
  parsed.slug = await uniqueSlug(parsed.slug, "en");
  const webRefs = (Array.isArray(arabic.source_refs) ? arabic.source_refs : []).filter((ref) => ref?.type === "web");
  const result = { ...parsed, source_refs: [...sourceRefs(projects, units), ...webRefs], generated_as: "draft" };
  const { assessArticleReview } = await import("../../server/tycoons-admin/article-review.mjs");
  result.review_issues = [...(parsed.review_issues || []), ...assessArticleReview({ ...result, language: "en", target_type: input.targetType, project_id: input.projectId, area_name: input.areaName }, { projects, units })];
  await recordBrief(draftInput, brief, { translation_of: arabic.id });
  return { ...result, research: { facts: [], excluded: [], notes: "translated_from_arabic" }, seo_brief: brief, translation_of: arabic.id, generated_as: "draft" };
}

async function write(input, safetyId) {
  if (input.language === "en") {
    // Published Arabic first, else the newest Arabic draft: a translation costs about a quarter of
    // a new article and keeps the two languages' numbers identical (Dec 2026).
    const arabic = (await publishedArabic(input.projectId)) || (await arabicDraft(input.projectId));
    if (arabic) return translate(input, arabic, safetyId);
  }
  const { projects, units } = await loadPublicFacts({ ...input, action: "draft" });
  const brief = await stage("keyword_variants", () => seoBrief(projects[0], input.language, (request) => providerCall(request, 60000, safetyId)));
  await siteProjects(brief, projects[0]);
  const hints = [...new Set((brief.competitors || []).flatMap((page) => (page.headings || []).map((heading) => heading.text)))].slice(0, 12).join("، ");
  const researchInput = { ...input, action: "research", topic: `${brief.keyword}${hints ? ` — ${input.language === "en" ? "also cover" : "غطّي كمان"}: ${hints}` : ""}`.slice(0, 600), knownFacts: knownFacts(projects[0], units), searchIntent: searchIntent(brief) };
  let researched = { facts: [], excluded: [], notes: "" };
  try {
    const response = await stage("web_research", () => providerCall(buildResearchRequest(researchInput, projects), 50000, safetyId, { request: buildResearchRequest(researchInput, projects, RESEARCH_FALLBACK_MODEL), timeoutMs: 45000 }));
    researched = parseOpenAiOutput(response, "research", { input: researchInput, projects });
  } catch (error) {
    // A research answer that does not validate still lets the article be written from our own data.
    if (!SOFT_RESEARCH_ERRORS.has(error?.message)) throw error;
  }
  await proposeDataFixes(projects[0], researched.data_conflicts);
  const draftInput = { ...input, action: "draft", topic: brief.keyword, researchFacts: sanitizeResearchFacts(researched.facts), seoBrief: brief };
  const draft = await draftFrom(draftInput, projects, units, safetyId);
  // The live price table on the guide page replaces the frozen "sample" lists for this flow.
  draft.body_markdown = readableUnitLinks(String(draft.body_markdown || "").replace(SAMPLE_SECTIONS, "\n").trim(), units, projects);
  draft.slug = await uniqueSlug(draft.slug, input.language);
  await recordBrief(input, brief);
  return { ...draft, research: { facts: researched.facts, excluded: researched.excluded || [], notes: researched.notes || "" }, seo_brief: brief, generated_as: "draft" };
}

async function generate(input, safetyId) {
  if (input.action === "research") return research(input, safetyId);
  if (input.action === "rewrite") return rewrite(input, safetyId);
  if (input.action === "project_faq") return projectFaq(input, safetyId);
  if (input.action === "write") return write(input, safetyId);
  const { projects, units } = await loadPublicFacts(input);
  return draftFrom(input, projects, units, safetyId);
}

async function draftFrom(input, projects, units, safetyId) {
  const groundedInput = groundInputForFacts(input, projects);
  // Do not buy a draft for a unit-area comparison when the source has no usable sample.
  if (input.action === "draft" && /مساح|متر|\barea|\bsize/i.test(input.topic)) {
    const requiredUnits = /مقارن|compar/i.test(input.topic) ? 2 : 1;
    if (units.filter(unit => Number.isFinite(unit.area_sqm)).length < requiredUnits) throw Object.assign(new Error("generation_source_insufficient"), { status: 422 });
  }
  const request = buildOpenAiRequest(groundedInput, projects, units);
  const response = await stage("draft", () => providerCall(request, 60000, safetyId));
  let parsed = parseOpenAiOutput(response, groundedInput.action, { input: groundedInput, projects, units });
  if (input.action === "draft") parsed = normalizeDraftDigits(parsed);
  // A project guide that comes back short gets one expand pass (same facts, deeper sections).
  if (input.action === "draft" && input.seoBrief) {
    const [minWords, maxWords] = input.language === "en" ? GUIDE_WORDS.en : GUIDE_WORDS.ar;
    if (bodyWords(parsed.body_markdown) < minWords * 0.92) {
      try {
        const longer = normalizeDraftDigits(parseOpenAiOutput(await stage("expand", () => providerCall(buildExpandRequest(request, parsed, minWords, maxWords), 60000, safetyId)), "draft", { input: groundedInput, projects, units }));
        if (bodyWords(longer.body_markdown) > bodyWords(parsed.body_markdown)) parsed = { ...longer, expanded_from_words: bodyWords(parsed.body_markdown) };
      } catch { /* keep the first draft */ }
    }
  }
  const result = { ...parsed, source_refs: [...sourceRefs(projects, units), ...(input.action === "draft" ? webSourceRefs(input.researchFacts) : [])], generated_as: "draft" };
  if (input.action === "draft") {
    const { assessArticleReview } = await import("../../server/tycoons-admin/article-review.mjs");
    result.review_issues = [...(parsed.review_issues || []), ...assessArticleReview({ ...result, language: input.language, target_type: input.targetType, project_id: input.projectId, area_name: input.areaName }, { projects, units })];
  }
  return result;
}

// Claude takes longer than a normal Netlify function may run (about a minute), so with Claude
// the work runs in article-generate-background (up to 15 minutes) and the admin keeps polling
// the same idempotency key until the stored result is replayed.
async function finishGeneration(token, key, fingerprint, lockToken, input) {
  try {
    const safetyId = crypto.createHash("sha256").update(`${token}:${key}`).digest("hex").slice(0, 24);
    const data = await usageContext.run({ runId: key, projectId: input.projectId, language: input.language, action: input.action }, () => generate(input, safetyId));
    await adminCall(token, "article_generation_finish", { idempotency_key: key, payload_fingerprint: fingerprint, lock_token: lockToken, response: data });
    return { data };
  } catch (error) {
    await adminCall(token, "article_generation_finish", { idempotency_key: key, payload_fingerprint: fingerprint, lock_token: lockToken, error: String(error?.message || "generation_failed") }).catch(() => undefined);
    console.error("[article-generate]", JSON.stringify({ error: error?.message || "generation_failed", ...(error?.diagnostics || {}) }));
    return { error };
  }
}

function errorResponse(error) {
  return jsonResponse(Number(error?.status) || 500, { error: error?.message || "generation_failed", ...(error?.generationFailure ? { generation_failure: error.generationFailure } : {}), ...(error?.retryAfterSeconds ? { retry_after_seconds: error.retryAfterSeconds } : {}), ...(error?.providerDetail ? { provider_detail: error.providerDetail } : {}) }, error?.retryAfterSeconds ? { "retry-after": String(error.retryAfterSeconds) } : {});
}

function siteOrigin(event) {
  const host = String(event.headers?.host || event.headers?.Host || "").trim();
  if (/^[a-z0-9.-]+(?::\d+)?$/i.test(host)) return `${/^(?:localhost|127\.)/.test(host) ? "http" : "https"}://${host}`;
  return process.env.DEPLOY_PRIME_URL || process.env.URL || "";
}

async function startBackground(event, payload) {
  const origin = siteOrigin(event);
  if (!origin) throw Object.assign(new Error("generation_background_unavailable"), { status: 503 });
  const response = await fetch(`${origin}/.netlify/functions/article-generate-background`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-admin-token": payload.token },
    body: JSON.stringify({ key: payload.key, fingerprint: payload.fingerprint, lock_token: payload.lockToken, input: payload.input }),
    signal: AbortSignal.timeout(10000),
  });
  if (response.status !== 202 && !response.ok) throw Object.assign(new Error("generation_background_unavailable"), { status: 503, diagnostics: { stage: "background_start", status: response.status } });
}

/**
 * Daily article limit (Dec 2026), to keep the Claude balance for the whole month: at most ARTICLE_DAILY_LIMIT
 * (default 4) new articles a day, Cairo time. Counted from article_ai_usage (one run = one article attempt).
 */
const ARTICLE_DAILY_LIMIT = () => Math.max(0, Number(process.env.ARTICLE_DAILY_LIMIT || 4));
async function articlesStartedToday() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return 0;
  const cairo = new Date(Date.now() + 2 * 3600_000);
  const since = new Date(Date.UTC(cairo.getUTCFullYear(), cairo.getUTCMonth(), cairo.getUTCDate()) - 2 * 3600_000).toISOString();
  try {
    const rows = await fetch(`${SUPABASE_URL}/rest/v1/article_ai_usage?select=run_id&action=in.(write,draft)&created_at=gte.${encodeURIComponent(since)}&limit=5000`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000),
    }).then((response) => (response.ok ? response.json() : []));
    return new Set((Array.isArray(rows) ? rows : []).map((row) => row.run_id).filter(Boolean)).size;
  } catch {
    return 0;
  }
}

exports.handler = async function handler(event) {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,x-admin-token,x-idempotency-key", "access-control-allow-methods": "POST,OPTIONS" }, body: "" };
  if (event.httpMethod !== "POST") return jsonResponse(405, { error: "method_not_allowed" });
  if (!articleProvider()) return jsonResponse(503, { error: "generation_not_configured" });
  const token = String(event.headers?.["x-admin-token"] || event.headers?.["X-Admin-Token"] || "");
  const key = String(event.headers?.["x-idempotency-key"] || event.headers?.["X-Idempotency-Key"] || "");
  if (!IDEMPOTENCY_RE.test(key)) return jsonResponse(400, { error: "idempotency_key_required" });
  let input;
  try { input = parseRequest(event); } catch (error) { return jsonResponse(Number(error?.status) || 400, { error: error?.message || "invalid_request" }); }
  const fingerprint = crypto.createHash("sha256").update(JSON.stringify(input)).digest("hex");
  let lockToken = "";
  try {
    const claim = await adminCall(token, "article_generation_claim", { idempotency_key: key, payload_fingerprint: fingerprint });
    if (claim.state === "replay") return jsonResponse(200, claim.response, { "x-idempotent-replay": "true" });
    if (claim.state === "conflict") return jsonResponse(409, { error: "idempotency_conflict" });
    if (claim.state === "busy") return jsonResponse(409, { error: "generation_in_progress", retry_after_seconds: claim.retry_after_seconds }, { "retry-after": String(claim.retry_after_seconds || 1) });
    if (claim.state === "rate_limited") {
      const retryAfterSeconds = Math.max(1, Number(claim.retry_after_seconds) || 600);
      return jsonResponse(429, { error: "generation_rate_limited", retry_after_seconds: retryAfterSeconds }, { "retry-after": String(retryAfterSeconds) });
    }
    if (claim.state === "exhausted") return jsonResponse(429, { error: "generation_attempts_exhausted" });
    if (claim.state !== "claimed" || !claim.lock_token) throw Object.assign(new Error("generation_claim_invalid"), { status: 502 });
    lockToken = String(claim.lock_token);
    const isPoll = String(event.headers?.["x-generation-poll"] || event.headers?.["X-Generation-Poll"] || "") === "1";
    if (!isPoll && Number(claim.attempt || 1) <= 1 && ["write", "draft"].includes(input.action) && (await articlesStartedToday()) >= ARTICLE_DAILY_LIMIT()) {
      await adminCall(token, "article_generation_finish", { idempotency_key: key, payload_fingerprint: fingerprint, lock_token: lockToken, error: "generation_daily_limit" }).catch(() => undefined);
      return jsonResponse(429, { error: "generation_daily_limit", limit: ARTICLE_DAILY_LIMIT() });
    }
    // Claude, and the full "write" flow (Google data + research + draft), run in the background.
    if (articleProvider() === "anthropic" || input.action === "write") {
      // A poll that finds the key free again means the background run ended with an error.
      // Never buy a new attempt from a poll: release the key and report the failure.
      const polling = String(event.headers?.["x-generation-poll"] || event.headers?.["X-Generation-Poll"] || "") === "1";
      if (polling && Number(claim.attempt) > 1) {
        await adminCall(token, "article_generation_finish", { idempotency_key: key, payload_fingerprint: fingerprint, lock_token: lockToken, error: "generation_background_failed" }).catch(() => undefined);
        return jsonResponse(502, { error: "generation_background_failed" });
      }
      await startBackground(event, { token, key, fingerprint, lockToken, input });
      // The admin polls this same key: "busy" while Claude writes, then the stored result.
      return jsonResponse(409, { error: "generation_in_progress", retry_after_seconds: 5 }, { "retry-after": "5" });
    }
    const { data, error } = await finishGeneration(token, key, fingerprint, lockToken, input);
    return error ? errorResponse(error) : jsonResponse(200, data);
  } catch (error) {
    if (lockToken) {
      await adminCall(token, "article_generation_finish", { idempotency_key: key, payload_fingerprint: fingerprint, lock_token: lockToken, error: String(error?.message || "generation_failed") }).catch(() => undefined);
    }
    console.error("[article-generate]", JSON.stringify({ error: error?.message || "generation_failed", ...(error?.diagnostics || {}) }));
    return errorResponse(error);
  }
};

// Offline tests only.
exports.__test = { providerCall, articleProvider, callCost, knownFacts, searchIntent, usageContext, proposeDataFixes };
exports.finishGeneration = finishGeneration;
exports.parseRequest = parseRequest;
