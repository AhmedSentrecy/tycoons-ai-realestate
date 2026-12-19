// Offline. Run with node --import tsx scripts/test-monthly-client.mjs.
import assert from "node:assert/strict";
process.env.AGENT_USAGE_LOGGING = "off";

const unit = {
  id: "11111111-1111-4111-8111-111111111111", project_id: "city", project_name: "Mountain View iCity New Cairo",
  developer: "Mountain View", location: "New Cairo", unit_type: "Apartment", bedrooms_text: "2", area_sqm: 120,
  starting_price: 10550000, down_payment_text: "5% + 5% after 3 months", installments_text: "8 years",
  delivery_text: "2028", availability_status: "available",
};
const other = { ...unit, id: "22222222-2222-4222-8222-222222222222", project_id: "other", project_name: "Control",
  starting_price: 10542560, down_payment_text: "5%" };
const monthly = "قسط شهري 100000";
const ordinary = "Mountain View iCity New Cairo";
const clarify = "iCity 120m قسط شهري 100000";
const spoken = "حوالي 99 ألف في الشهر تقريباً لو الأقساط متساوية، ودي هنظبطها مع بعض بالظبط في الميتنج";
const calls = [], unexpected = [];
const original = globalThis.fetch;
let reply;
globalThis.fetch = async (url, init = {}) => {
  if (url === "/mcp") {
    calls.push(init);
    return reply(init);
  }
  const path = new URL(url).pathname;
  if (path === "/rest/v1/units") return Response.json([unit, other]);
  if (path === "/rest/v1/projects") return Response.json([{ id: "city", slug: "mountain-view-icity-new-cairo--mountain-view" }]);
  unexpected.push(path);
  throw new Error("Unexpected request during offline test");
};

try {
  const { inventoryUnitId: id, loadInventory } = await import("../src/lib/inventory.ts");
  const { runSearch, searchInventoryForVoice, getLastSearchVoicePayload } = await import("../src/hooks/usePropertySearch.ts");
  const { verifyMonthlySearch, verifiedPayment } = await import("../src/lib/monthlySearch.ts");
  const units = await loadInventory();
  const candidate = runSearch(units, monthly);
  assert.equal(candidate.totalExact, 0);
  assert.equal(candidate.alternatives.length, 2);
  const row = (item, amount, text) => ({
    listing_verified: true, unit_id: id(item), project: item.project_name, developer: item.developer, location: item.location, unit_type: item.unit_type,
    bedrooms: item.bedrooms_text, area_sqm: item.area_sqm, starting_price_egp: item.starting_price, availability: "available",
    down_payment: item.down_payment_text, installments: item.installments_text, delivery: item.delivery_text,
    payment_details: { rough_monthly: { status: "ok", reason: null, monthly_egp: amount, spoken: text } },
  });
  const valid = row(unit, 99000, spoken);
  const above = row(other, 104000, "حوالي 104 ألف");
  const blocked = reason => ({ status: "no_estimate", reason, monthly_egp: null, spoken: null });
  const answer = (results, query = monthly) => Response.json({ id: 1, jsonrpc: "2.0",
    result: { isError: false, structuredContent: { query, results } } });
  reply = () => answer([above, valid]); // server order need not match local order
  assert.equal((await verifyMonthlySearch(runSearch(units, ordinary))).exact.length > 0, true);
  const question = await searchInventoryForVoice(units, clarify);
  assert.equal(question.options.length, 0);
  assert.match(question.instruction, /120 متر/);
  await verifyMonthlySearch({ ...candidate, query: monthly + " ٠١٠١٢٣٤٥٦٧٨" });
  await verifyMonthlySearch({ ...candidate, query: monthly + " name@example.invalid" });
  assert.equal(calls.length, 0);
  const [checked, voice] = await Promise.all([
    verifyMonthlySearch(candidate), searchInventoryForVoice(units, monthly),
  ]);
  assert.equal(calls.length, 1, "voice and the screen can share an active request");
  assert.deepEqual(JSON.parse(calls[0].body).params, { name: "search_properties", arguments: { query: monthly, limit: 8 } });
  assert.equal(calls[0].credentials, "omit");
  assert.equal(calls[0].referrerPolicy, "no-referrer");
  assert.equal(calls[0].cache, "no-store");
  assert.deepEqual(checked.exact.map(item => item.unit.id), [unit.id]);
  assert.deepEqual(checked.alternatives.map(item => item.unit.id), [other.id]);
  assert.equal(verifiedPayment(checked.exact[0]).spoken, spoken);
  assert.equal(voice.options[0].payment.spoken, spoken);
  assert.equal(voice.options[0].unit_id, id(unit));
  assert.ok(!JSON.stringify(voice).includes(unit.id));
  assert.doesNotMatch(JSON.stringify(voice), /estimated_|down_payment|installments|project_offers|project_experts|100000/);
  assert.equal(voice.note, undefined);
  assert.equal(getLastSearchVoicePayload().options.length, 0);
  assert.equal(runSearch(units, monthly).exact.length, 0, "no verified amount in the general search cache");
  assert.ok(candidate.alternatives.every(item => !item.paymentEstimate && !verifiedPayment(item)));

  for (const results of [
    [], [valid, valid], [{ ...valid, listing_verified: false }], [{ ...valid, listing_verified: undefined }], [{ ...valid, unit_id: id(other) }], [{ ...valid, area_sqm: 125 }], [{ ...valid, starting_price_egp: 1 }],
    [{ ...valid, installments: "15 years" }], [{ ...valid, availability: "withdrawn" }],
    [{ ...valid, payment_details: { rough_monthly: blocked("ambiguous_unit_id") } }],
  ]) {
    reply = () => answer(results);
    const result = await verifyMonthlySearch(candidate);
    assert.equal(result.totalExact + result.totalAlternatives, 0, "omit conflicting or missing rows");
  }
  reply = () => answer([{ ...valid, payment_details: { rough_monthly: blocked("confirmed_payment"),
    confirmed_payment: { spoken: "الخطة المؤكدة للوحدة" } } }]);
  const plan = await searchInventoryForVoice(units, monthly);
  assert.equal(plan.exact_count, 0);
  assert.equal(plan.options[0].payment.kind, "confirmed");
  assert.equal(plan.options[0].payment.spoken, "الخطة المؤكدة للوحدة");
  for (const respond of [() => answer([valid], "different query"), () => new Response(null, { status: 503 }),
    () => { throw new Error("offline"); }]) {
    reply = respond;
    const next = await verifyMonthlySearch(checked);
    assert.equal(next.totalExact, 0);
    assert.ok(next.alternatives.every(item => !item.paymentEstimate && !verifiedPayment(item)));
  }
  const controller = new AbortController();
  reply = () => { controller.abort(); return answer([valid]); };
  assert.equal((await verifyMonthlySearch(candidate, controller.signal)).totalExact, 0);
  assert.ok(calls.at(-1).signal.aborted);

  // An explicit request for one identified unit uses its details, never the project's fallback.
  reply = () => Response.json({ id: 1, jsonrpc: "2.0", result: { isError: false, structuredContent: { property: valid } } });
  const direct = await searchInventoryForVoice([units[0]], ordinary + " قسط");
  assert.equal(JSON.parse(calls.at(-1).body).params.name, "get_property_details");
  assert.equal(direct.options[0]?.payment?.spoken, spoken);
  assert.equal(direct.options.length, 1);
  assert.equal(getLastSearchVoicePayload().options.length, 0);
  reply = () => Response.json({ id: 1, jsonrpc: "2.0", result: { isError: false, structuredContent: { property: above } } });
  assert.equal((await searchInventoryForVoice([units[0]], ordinary + " قسط")).options.length, 0);
  const beforeClarification = calls.length;
  assert.equal((await searchInventoryForVoice(units, "شقة قسط")).options.length, 0);
  assert.equal(calls.length, beforeClarification);

  const tools = new Map();
  globalThis.document = { modelContext: { provideContext({ tools: available }) {
    for (const tool of available) tools.set(tool.name, tool.execute);
  } } };
  const { registerWebMcpTools } = await import("../src/lib/webmcp.ts");
  await registerWebMcpTools();
  // The WebMCP adapter now calls the same handler for ordinary and monthly search.
  // The real server's ranking and redaction are covered in test-monthly-budget.
  reply = init => {
    const call=JSON.parse(init.body);
    const query=call.params.arguments.query;
    const data=query===clarify?{query,results:[],exact_count:0,clarification:"تقصد 120 متر؟"}:
      {query,results:[valid],exact_count:1};
    return Response.json({id:call.id,jsonrpc:"2.0",result:{isError:false,structuredContent:data}});
  };
  const before = calls.length;
  const search = tools.get("search_properties");
  const browser = await search({ query: monthly, limit: 1 });
  assert.equal(browser.results.length, 1);
  assert.equal(browser.exact_count, 1);
  assert.equal(browser.results[0].payment_details.rough_monthly.spoken, spoken);
  assert.doesNotMatch(JSON.stringify(browser.results), /down_payment|installments|estimated_/);
  const normal = await search({ query: ordinary });
  assert.equal(normal.results[0].installments, unit.installments_text);
  assert.match((await search({ query: clarify })).clarification, /120 متر/);
  assert.equal(calls.length, before + 3);
  await assert.rejects(search({query:monthly+" fixture@example.invalid"}),/contact details/);
  assert.equal(calls.length, before + 3);
  assert.deepEqual(unexpected, []);
  console.log("Monthly client: same-origin shortlist, voice + WebMCP, stale/ambiguous rows, cancellation, cache isolation and controls passed");
} finally {
  globalThis.fetch = original;
  delete globalThis.document;
}
