// Offline: node --import tsx scripts/test-unit-payment-quote.mjs
import assert from "node:assert/strict";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import ProjectResultCard from "../src/components/ProjectResultCard.tsx";
import { groupByProject } from "../src/lib/searchDisplay.ts";
import { inventoryUnitId } from "../src/lib/inventory.ts";
import { resolveUnitPayment } from "../src/lib/unitPaymentQuote.ts";

const unit = {
  id: "11111111-1111-4111-8111-111111111111", project_id: "city", project_name: "Mountain View iCity New Cairo",
  developer: "Mountain View", location: "New Cairo", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 120,
  starting_price: 10550000, down_payment_text: "5% + 5% after 3 months", installments_text: "8 years",
  delivery_text: "2028", images: [], availability_status: "available",
};
const unit_id = inventoryUnitId(unit);
const spoken = "حوالي 99 ألف في الشهر تقريباً لو الأقساط متساوية، ودي هنظبطها مع بعض بالظبط في الميتنج";
const rough = { status: "ok", reason: null, monthly_egp: 99000, spoken };
const confirmed = { spoken: "المقدم 5%، وبعد 3 شهور 5%، والباقي على 8 سنين." };
const blocked = { status: "no_estimate", reason: "confirmed_payment", monthly_egp: null, spoken: null };
const property = {
  listing_verified: true, unit_id, project: unit.project_name, developer: unit.developer, location: unit.location,
  unit_type: unit.unit_type, bedrooms: unit.bedrooms_text, area_sqm: unit.area_sqm,
  starting_price_egp: unit.starting_price, down_payment: unit.down_payment_text, installments: unit.installments_text,
  availability: "available", delivery: unit.delivery_text, payment_details: { rough_monthly: rough },
};
const envelope = row => ({ jsonrpc: "2.0", id: 1, result: { isError: false, structuredContent: { property: row } } });
let reply = () => Response.json(envelope(property));
const requests = [];
const realFetch = globalThis.fetch;
const originalReact = globalThis.React;
globalThis.React = React; // The tsx test runner uses the classic JSX transform.
globalThis.fetch = async (url, init) => {
  requests.push({ url, init });
  return reply();
};
try {
  const [group] = groupByProject([{
    exact: false, unit, differences: ["القسط الشهري التقريبي أعلى بـ 64,327 EGP"], matchReasons: ["المقدم مناسب"],
    paymentEstimate: { monthlyInstallment: 123456, downPaymentValue: 987654, installmentYears: 8 },
  }]);
  const render = query => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(ProjectResultCard, { group, query })));
  for (const q of ["القسط كام؟", "شقة قسط شهري 40000", "مقدم 3%", "monthly payments", "تقسيط عشر سنين"]) {
    const html = render(q);
    assert.match(html, /راجع قسط الوحدة دي/);
    assert.doesNotMatch(html, /123,456|987,654|64,327|المقدم مناسب|مقدم 5%|تقسيط 8|بدون دفعات|99 ألف/);
  }
  assert.doesNotMatch(render("شقة في التجمع"), /راجع قسط الوحدة دي|64,327/);
  assert.equal(requests.length, 0, "no prefetch for result cards");
  assert.deepEqual(await resolveUnitPayment(unit), { kind: "estimate", spoken });
  const [{ url, init }] = requests;
  assert.equal(url, "/mcp");
  assert.equal(init.method, "POST");
  assert.equal(init.cache, "no-store");
  assert.equal(init.credentials, "omit");
  assert.equal(init.referrerPolicy, "no-referrer");
  assert.ok(init.signal instanceof AbortSignal);
  assert.deepEqual(JSON.parse(init.body), { jsonrpc: "2.0", id: 1, method: "tools/call",
    params: { name: "get_property_details", arguments: { unit_id } } });

  const details = async payment_details => {
    reply = () => Response.json(envelope({ ...property, payment_details }));
    return resolveUnitPayment(unit);
  };
  assert.deepEqual(await details({ confirmed_payment: confirmed, rough_monthly: blocked }),
    { kind: "confirmed", spoken: confirmed.spoken });
  for (const reason of ["inventory_changed", "payment_unavailable", "unit_unavailable", "ambiguous_unit_id", "missing_years"]) {
    assert.equal(await details({ rough_monthly: { ...blocked, reason }, confirmed_payment: confirmed,
      project_plan: { spoken }, current_offer: { spoken } }), null);
  }
  for (const patch of [{ spoken: " " }, { monthly_egp: 0 }, { monthly_egp: "99000" }, { reason: "invalid_result" }]) {
    assert.equal(await details({ rough_monthly: { ...rough, ...patch } }), null);
  }
  assert.equal(await details({ confirmed_payment: confirmed, rough_monthly: rough }), null);
  assert.equal(await details({ rough_monthly: blocked }), null);
  for (const field of ["listing_verified", "unit_id", "project", "developer", "location", "unit_type", "bedrooms", "area_sqm",
    "starting_price_egp", "down_payment", "installments", "availability", "delivery"]) {
    reply = () => Response.json(envelope({ ...property, [field]: "changed" }));
    assert.equal(await resolveUnitPayment(unit), null, field);
  }
  for (const bad of [
    () => new Response("{}", { status: 503 }), () => new Response("{"),
    () => Response.json({ ...envelope(property), id: 42 }),
    () => Response.json({ ...envelope(property), error: { code: -1 } }),
    () => Response.json({ result: { isError: true } }),
    () => { throw new Error("offline"); },
  ]) {
    reply = bad;
    assert.equal(await resolveUnitPayment(unit), null);
  }
  const controller = new AbortController();
  reply = () => { controller.abort(); return Response.json(envelope(property)); };
  assert.equal(await resolveUnitPayment(unit, controller.signal), null);
  const count = requests.length;
  assert.equal(await resolveUnitPayment(unit, controller.signal), null);
  assert.equal(await resolveUnitPayment({ ...unit, area_sqm: null }), null);
  assert.equal(await resolveUnitPayment({ ...unit, availability_status: "withdrawn" }), null);
  assert.equal(requests.length, count);
  console.log("Card: no prefetch or local installment, exact public-ID request, verified server text, stale/blocked/errors suppressed");
} finally {
  globalThis.fetch = realFetch;
  globalThis.React = originalReact;
}
