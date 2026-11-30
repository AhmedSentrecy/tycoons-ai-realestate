"use strict";
// Offline tests for the Search Console client (_gsc.cjs) and the weekly gsc-sync job.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
let checks = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks += 1; };
const ok = (v, m) => { assert.ok(v, m); checks += 1; };

(async () => {
  delete process.env.GSC_SERVICE_ACCOUNT_JSON;
  const { run } = require("../netlify/functions/gsc-sync.cjs");
  eq((await run({ fetchImpl: async () => { throw new Error("no network"); } })).reason, "not_configured", "does nothing without the service account");

  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.GSC_SERVICE_ACCOUNT_JSON = JSON.stringify({ client_email: "sync@tycoons.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) });
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  const upserts = [];
  const gscBodies = [];
  let assertion = "";
  const fetchImpl = async (url, options = {}) => {
    const target = String(url);
    const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
    if (target === "https://oauth2.googleapis.com/token") {
      assertion = new URLSearchParams(options.body).get("assertion");
      return json({ access_token: "ya29.test", expires_in: 3600 });
    }
    if (target.includes("/searchAnalytics/query")) {
      ok(target.includes(encodeURIComponent("sc-domain:tycoons-inv.com")), "default property");
      eq(options.headers.Authorization, "Bearer ya29.test", "bearer token");
      const body = JSON.parse(options.body); gscBodies.push(body);
      const q = body.dimensionFilterGroups[0].filters[0].expression;
      return json(q === "كمبوند بلوم فيلدز" ? { rows: [{ keys: ["https://tycoons-inv.com/projects/bloomfields"], clicks: 3, impressions: 100, position: 6 }, { keys: ["https://tycoons-inv.com/guides/bloomfields"], clicks: 1, impressions: 50, position: 12 }] } : {});
    }
    if (target.includes("/rest/v1/article_seo_briefs")) return json([{ keyword: "كمبوند بلوم فيلدز", language: "ar" }, { keyword: "كمبوند بلوم فيلدز", language: "ar" }, { keyword: "bloomfields", language: "en" }]);
    if (target.includes("/rest/v1/article_search_stats")) { upserts.push(...JSON.parse(options.body)); ok(options.headers.Prefer.includes("merge-duplicates"), "upsert per week"); return json(null, 201); }
    throw new Error(`unexpected ${target}`);
  };
  const result = await run({ fetchImpl, now: Date.parse("2026-12-06T03:17:00Z") });
  eq(result, { done: true, keywords: 2 }, "each keyword once");
  const [head, claim, signature] = assertion.split(".");
  const payload = JSON.parse(Buffer.from(claim, "base64url").toString());
  eq([payload.iss, payload.scope], ["sync@tycoons.iam.gserviceaccount.com", "https://www.googleapis.com/auth/webmasters.readonly"], "read-only Search Console scope");
  ok(crypto.verify("RSA-SHA256", Buffer.from(`${head}.${claim}`), publicKey, Buffer.from(signature, "base64url")), "JWT signed with the service account key");
  eq([gscBodies[0].startDate, gscBodies[0].endDate], ["2026-11-06", "2026-12-04"], "last 28 days, ending 2 days ago");
  const ar = upserts.find((row) => row.language === "ar");
  eq([ar.clicks, ar.impressions, ar.ctr, ar.position, ar.top_page], [4, 150, 0.0267, 8, "https://tycoons-inv.com/projects/bloomfields"], "clicks/impressions summed, impression-weighted position, best page");
  const en = upserts.find((row) => row.language === "en");
  eq([en.impressions, en.position], [0, null], "no data yet is stored as zero");
  console.log(`Search Console sync tests passed (${checks} checks; offline only).`);
})().catch((error) => { console.error(error); process.exit(1); });
