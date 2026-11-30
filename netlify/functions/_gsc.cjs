"use strict";

// Google Search Console API with a service account (read-only), no extra packages.
// Settings (Netlify environment variables):
//   GSC_SERVICE_ACCOUNT_JSON  the service account's JSON key (added as a user in Search Console)
//   GSC_SITE_URL              the property, default "sc-domain:tycoons-inv.com"
// Without the key every function here returns null, so callers fall back quietly.

const crypto = require("node:crypto");

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
let cached = { token: "", expires: 0 };

function account() {
  try {
    const raw = process.env.GSC_SERVICE_ACCOUNT_JSON;
    if (!raw) return null;
    const json = JSON.parse(raw);
    return json?.client_email && json?.private_key ? json : null;
  } catch {
    return null;
  }
}

const gscConfigured = () => Boolean(account());
const siteUrl = () => process.env.GSC_SITE_URL || "sc-domain:tycoons-inv.com";
const b64url = (value) => Buffer.from(value).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

async function accessToken(fetchImpl = fetch, now = Date.now()) {
  if (cached.token && cached.expires - 60_000 > now) return cached.token;
  const sa = account();
  if (!sa) return null;
  const iat = Math.floor(now / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }));
  const signature = crypto.createSign("RSA-SHA256").update(`${head}.${claim}`).sign(sa.private_key).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  const response = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${signature}` }).toString(),
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw Object.assign(new Error("gsc_auth_failed"), { reason: `${response.status} ${String(data.error || "").slice(0, 60)}` });
  cached = { token: data.access_token, expires: now + (Number(data.expires_in) || 3600) * 1000 };
  return cached.token;
}

/** searchAnalytics.query; returns rows or null when Search Console is not configured. */
async function gscQuery(body, fetchImpl = fetch) {
  const token = await accessToken(fetchImpl);
  if (!token) return null;
  const response = await fetchImpl(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl())}/searchAnalytics/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error("gsc_query_failed"), { reason: `${response.status} ${String(data?.error?.message || "").slice(0, 80)}` });
  return Array.isArray(data.rows) ? data.rows : [];
}

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

module.exports = { gscConfigured, gscQuery, isoDay, siteUrl };
