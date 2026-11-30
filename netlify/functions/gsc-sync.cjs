"use strict";

// Weekly, Sunday 03:17 UTC (netlify.toml [functions."gsc-sync"]): how each guide's focus keyword does on Google, from Search Console.
// For every keyword in article_seo_briefs, the last 28 days of clicks, impressions, CTR and
// average position on our site go into article_search_stats; article_keyword_source_report then
// compares the free keyword sources with DataForSEO. Needs GSC_SERVICE_ACCOUNT_JSON and
// SUPABASE_SERVICE_ROLE_KEY; without them it does nothing. Read-only on Google, costs nothing.

const { gscConfigured, gscQuery, isoDay } = require("./_gsc.cjs");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";

async function rest(path, { method = "GET", body, prefer } = {}, fetchImpl = fetch) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const response = await fetchImpl(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "content-type": "application/json", ...(prefer ? { Prefer: prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`gsc_sync_db_${response.status}`);
  return data;
}

async function run({ fetchImpl = fetch, now = Date.now() } = {}) {
  if (!gscConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { done: false, reason: "not_configured" };
  const briefs = await rest("article_seo_briefs?select=keyword,language&order=created_at.desc&limit=2000", {}, fetchImpl);
  const pairs = [...new Map((briefs || []).map((row) => [`${row.language}|${row.keyword}`, row])).values()];
  const start = isoDay(now - 30 * 86400000);
  const end = isoDay(now - 2 * 86400000);
  const rows = [];
  for (const { keyword, language } of pairs) {
    const byPage = await gscQuery({
      startDate: start, endDate: end, dimensions: ["page"], rowLimit: 5,
      dimensionFilterGroups: [{ filters: [{ dimension: "query", operator: "equals", expression: keyword.toLowerCase() }] }],
    }, fetchImpl);
    const list = byPage || [];
    const clicks = list.reduce((sum, row) => sum + (Number(row.clicks) || 0), 0);
    const impressions = list.reduce((sum, row) => sum + (Number(row.impressions) || 0), 0);
    // Impression-weighted position across our pages; the best page is the one Google shows most.
    const position = impressions ? list.reduce((sum, row) => sum + (Number(row.position) || 0) * (Number(row.impressions) || 0), 0) / impressions : null;
    const top = [...list].sort((a, b) => (Number(b.impressions) || 0) - (Number(a.impressions) || 0))[0];
    rows.push({
      keyword, language, period_start: start, period_end: end, clicks, impressions,
      ctr: impressions ? Math.round((clicks / impressions) * 10000) / 10000 : 0,
      position: position === null ? null : Math.round(position * 100) / 100,
      top_page: top?.keys?.[0] ? String(top.keys[0]).slice(0, 300) : null,
    });
  }
  for (let i = 0; i < rows.length; i += 200) {
    await rest("article_search_stats?on_conflict=keyword,language,period_end", { method: "POST", body: rows.slice(i, i + 200), prefer: "resolution=merge-duplicates,return=minimal" }, fetchImpl);
  }
  return { done: true, keywords: rows.length };
}

exports.handler = async () => {
  const result = await run().catch((error) => ({ done: false, reason: String(error?.message || error).slice(0, 120) }));
  console.log(`gsc-sync ${JSON.stringify(result)}`);
  return { statusCode: 200, body: "" };
};
exports.run = run;
