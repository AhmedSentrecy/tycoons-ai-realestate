"use strict";

// GET /api/unit-payment?id=<unit uuid>: the unit's confirmed base plan and running offer, for the React unit page.
// Public and read-only: it answers only what the page shows (see publicWindow).

const { readUnitPage, UUID } = require("./_payment-window-fetch.cjs");

exports.handler = async (event) => {
  const headers = { "content-type": "application/json; charset=utf-8", "x-robots-tag": "noindex" };
  if (event.httpMethod && event.httpMethod !== "GET") return { statusCode: 405, headers: { ...headers, allow: "GET" }, body: JSON.stringify({ error: "method_not_allowed" }) };
  const id = String((event.queryStringParameters || {}).id || "");
  if (!UUID.test(id)) return { statusCode: 400, headers, body: JSON.stringify({ error: "bad_id" }) };
  let data = null;
  try {
    const { commercialRead, reviewedPage } = await import("../lib/brain/channel.mjs");
    data = await reviewedPage(async () => {
      await commercialRead();
      const result = await readUnitPage(id);
      const pages = require("../lib/brain/server-pages.cjs");
      if (result && pages.linked() && event.queryStringParameters?.view === "detail") {
        result.reviewed_facts = await pages.unitFacts(result.listing);
      }
      return result;
    });
  } catch { /* Keep the public response empty until verification succeeds. */ }
  return { statusCode: 200, headers: { ...headers, "cache-control": "private, no-store" },
    body: JSON.stringify(data ?? { payment: null, listing_verified: false }) };
};
