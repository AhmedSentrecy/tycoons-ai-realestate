"use strict";

// GET /api/unit-payment?id=<unit uuid>: the unit's confirmed base plan and running offer, for the React unit page.
// Public and read-only: it answers only what the page shows (see publicWindow).

const { fetchPaymentWindow, UUID } = require("./_payment-window-fetch.cjs");

exports.handler = async (event) => {
  const headers = { "content-type": "application/json; charset=utf-8", "x-robots-tag": "noindex" };
  if (event.httpMethod && event.httpMethod !== "GET") return { statusCode: 405, headers: { ...headers, allow: "GET" }, body: JSON.stringify({ error: "method_not_allowed" }) };
  const id = String((event.queryStringParameters || {}).id || "");
  if (!UUID.test(id)) return { statusCode: 400, headers, body: JSON.stringify({ error: "bad_id" }) };
  const payment = await fetchPaymentWindow(id);
  return { statusCode: 200, headers: { ...headers, "cache-control": payment ? "public, max-age=60, s-maxage=300" : "public, max-age=0, s-maxage=30" }, body: JSON.stringify({ payment }) };
};
