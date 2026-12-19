// The one payment window on the unit page and in the website MCP (17 Dec 2026): the confirmed base plan and the running offer are
// shown side by side, named for what they are; the offer leaves by itself after its last day; without a confirmed plan nothing changes.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { publicWindow, windowLines, withoutConfirmed, windowSentence, windowSpoken, offersSpoken, windowHtml } = require("../netlify/functions/_payment-window.cjs");
const { fetchPaymentWindow, fetchPaymentWindows } = require("../netlify/functions/_payment-window-fetch.cjs");
const { groupProjects, renderUnit } = require("../netlify/functions/_seo-utils.cjs");

// What the database returned for a real Elm Tree Park apartment on 17 Dec 2026 (shortened).
const raw = {
  on: "2026-12-17", price_settled: true, phase_unknown: false, launches: [],
  base: [{ plan_id: 7, kind: "base", method: "installments", years: 12, discount_pct: 0, down_payment_pct: 1.5, first_payment_spoken: "أول دفعة حوالي 76 ألف جنيه على سعر 5 مليون و50", spoken: "المقدم 1.5%، وبعد شهر 1.5%، والباقي على 12 سنة" }],
  offers: [{ plan_id: 8, kind: "offer", method: "installments", years: 13, discount_pct: 0, down_payment_pct: 1.5, valid_until: "2026-12-31", spoken: "عرض لحد 31 ديسمبر (13 سنة بدل 12 سنة): المقدم 1.5%، وبعد شهر 1.5%، والباقي على 13 سنة، وكاش باك 100 ألف" }],
};
const win = publicWindow(raw);
const during = new Date("2026-12-31T21:00:00Z"); // 23:00 in Cairo, still the last day
const after = new Date("2026-12-31T22:30:00Z"); // 00:30 in Cairo, 1 January
assert.ok(!JSON.stringify(win).includes("plan_id"), "no internal ids reach a page");
assert.equal(windowLines(win, during).offers.length, 1);
assert.equal(windowLines(win, after).offers.length, 0, "the offer is gone on 1 January, Cairo time");
assert.equal(windowLines(win, after).base.length, 1, "the base plan stays");
assert.ok(windowHtml(win, during).includes("عرض لحد 31 ديسمبر (13 سنة بدل 12 سنة)</strong>") && windowHtml(win, during).includes("13 سنة بدل 12 سنة"));
assert.ok(!windowHtml(win, after).includes("13 سنة"));
assert.equal(windowSentence(win, after), "المقدم 1.5%، وبعد شهر 1.5%، والباقي على 12 سنة.");
for (const none of [null, undefined, {}, { base: [] }, { ...raw, price_settled: false }, { ...raw, phase_unknown: true }]) {
  assert.equal(publicWindow(none), null);
  assert.equal(windowHtml(publicWindow(none)), "");
}
assert.ok(publicWindow({ ...raw, offers: [{ ...raw.offers[0], valid_until: null }] })!.offers.length === 0, "an offer without a last day is not shown");
assert.ok(windowHtml(publicWindow({ ...raw, base: [{ ...raw.base[0], spoken: "<script>x</script>" }] })).includes("&lt;script&gt;"));
const own = [{ kind: "installment", years: 12, discount_pct: 0, down_payment_pct: 1.5 }, { kind: "installment", years: 13, discount_pct: 0 }, { kind: "installment", years: 8, discount_pct: 30, down_payment_pct: 10 }, { kind: "cash", discount_pct: 54 }];
assert.deepEqual(withoutConfirmed(own, win).map((p: { kind: string; years?: number }) => p.years ?? p.kind), [8, "cash"], "nothing is said twice, other plans stay");
assert.equal(withoutConfirmed(own, null), own);

// the unit page
const unit = {
  id: "11111111-1111-4111-8111-111111111111", project_id: "p1", project_name: "Sarai", developer: "Madinet Masr", location: "Sarai, New Cairo", unit_type: "Apartment", bedrooms_text: "3", area_sqm: 125,
  starting_price: 9258088, down_payment_text: "1.5% + 1.5% after 1 month", installments_text: "12 years", delivery_text: "4 years", finishing: "Core & Shell", availability_status: "available",
  description: "Apartment of 125 sqm in Sarai.", last_updated_at: "2026-12-03T10:00:00Z", created_at: "2026-12-01T10:00:00Z",
};
const projects = groupProjects([unit]);
const before = renderUnit(projects, unit.id, "ar", []);
assert.equal(renderUnit(projects, unit.id, "ar", [], null), before, "no confirmed plan: exactly the page as it was");
const page = renderUnit(projects, unit.id, "ar", own, { ...win, offers: [{ ...win.offers[0], valid_until: "2099-12-31" }] });
assert.ok(page.includes('id="payment-now"') && page.includes("13 سنة بدل 12 سنة") && page.includes('id="payment-plans"'));
assert.ok(page.indexOf('id="payment-now"') < page.indexOf('id="payment-plans"'), "the confirmed plan comes first");

// the reader: server key only, never throws
const env = { ...process.env };
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.equal(await fetchPaymentWindow(unit.id, async () => { throw new Error("must not be called"); }), null);
process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
assert.equal(await fetchPaymentWindow("x' or 1=1", async () => { throw new Error("must not be called"); }), null);
assert.equal(await fetchPaymentWindow(unit.id, async () => { throw new Error("down"); }), null);
assert.equal((await fetchPaymentWindow(unit.id, async () => new Response(JSON.stringify(raw))))!.offers.length, 1);

// the MCP: the confirmed payment replaces the older texts that say something else
const realFetch = globalThis.fetch;
const mcpWindow = (payment_window: unknown) => JSON.stringify({ price_evidence:{source_type:"developer",source_date:"2025-01-01",confirmed_at:"2025-01-02"}, payment_window, inputs: { price: unit.starting_price }, status: "no_estimate", reason: "confirmed_payment", monthly_egp: null, spoken: null });
globalThis.fetch = (async () => new Response(mcpWindow({ ...raw, offers: [{ ...raw.offers[0], valid_until: "2099-12-31" }] }))) as typeof fetch;
const { withConfirmedPayment, withPaymentDetails } = await import("../netlify/functions/_payment-details.js");
const entry = { unit_id: "unit_1", payment_details: { project_plan: { down_payment: "10%", installments: "16 years", delivery: "4 years", description: "x" }, latest_updates: [{ type: "payment_plan", details: "10% / 16 years" }, { type: "delivery", details: "d" }], notice: "n" } };
const said = await withConfirmedPayment(entry, unit);
const details = said.payment_details;
assert.deepEqual(details.confirmed_payment.base, [raw.base[0].spoken]);
assert.equal(details.confirmed_payment.first_payment_amount, raw.base[0].first_payment_spoken);
assert.equal(details.confirmed_payment.offers[0].valid_until, "2099-12-31");
globalThis.fetch = (async () => new Response(mcpWindow({ ...raw, place: "Sarai - Royal Residence" }))) as typeof fetch;
assert.equal((await withConfirmedPayment(entry, { ...unit, project_name: "Sarai - Elm Tree Park" })).payment_details.confirmed_payment.only_for, "Sarai - Royal Residence · Apartment");
assert.equal(details.confirmed_payment.only_for, "Sarai · Apartment", "the plan says whose it is: phases differ");
assert.ok(!JSON.stringify(details).includes("16 years") && details.project_plan.delivery === "4 years");
// what Sara's plan_conflict() reads: the newest payment_plan update is the confirmed plan, with every payment in its text
assert.deepEqual(details.latest_updates.map((u: { type: string }) => u.type), ["payment_plan"]);
assert.equal(details.latest_updates[0].installments, "12 years");
assert.equal(details.latest_updates[0].down_payment, "1.5%");
assert.equal(details.latest_updates[0].date, undefined, "no inferred publication date");
assert.ok(details.latest_updates[0].details.includes("بعد شهر"));
assert.equal(details.latest_updates[0].details, raw.base[0].spoken, "only the complete approved text");
// one voice: a confirmed phase without an offer is not given the project's or another phase's offer
globalThis.fetch = (async () => new Response(mcpWindow({ ...raw, offers: [] }))) as typeof fetch;
const noOffer = await withConfirmedPayment({ ...entry, payment_details: { current_offer: { title: "Rai Valleys 9 years" }, latest_updates: [{ type: "offer", installments: "9 years", details: "extra year" }, { type: "launch", installments: "13 years", details: "new units" }] } }, unit);
assert.deepEqual(noOffer.payment_details.latest_updates.map((u: { type: string }) => u.type), ["payment_plan"]);
assert.ok(!JSON.stringify(noOffer).includes("9 years") && !JSON.stringify(noOffer).includes("13 years") && !noOffer.payment_details.current_offer);
assert.deepEqual(noOffer.payment_details.confirmed_payment.offers, []);
assert.match(noOffer.payment_details.confirmed_payment.no_offer, /belong to other phases/);
assert.equal(noOffer.payment_details.confirmed_payment.spoken, "المقدم 1.5%، يعني حوالي 76 ألف جنيه، وبعد شهر 1.5%، والباقي على 12 سنة.");
assert.equal("offer_spoken" in noOffer.payment_details.confirmed_payment, false);
assert.match(details.confirmed_payment.offer_spoken, /^عرض لحد 31 ديسمبر .*نفس المقدم/);
assert.equal(windowSpoken(win, during), "المقدم 1.5%، يعني حوالي 76 ألف جنيه، وبعد شهر 1.5%، والباقي على 12 سنة. وفيه عرض لحد 31 ديسمبر (13 سنة بدل 12 سنة): نفس المقدم، والباقي على 13 سنة، وكاش باك 100 ألف.");
assert.equal(windowSpoken({ ...win, offers: [{ ...win.offers[0], text: "عرض لحد 31 ديسمبر: المقدم 5%، والباقي على 13 سنة" }] }, during).endsWith("وفيه عرض لحد 31 ديسمبر: المقدم 5%، والباقي على 13 سنة."), true, "another down payment is said in full");
// a plan in stages, as the database returned it for a Club Views flat (5,034,081): the instalments in full, then only what the offer changes
const stages = "والقسط الشهري من حوالي 7300 جنيه لـ 16 ألف، ومعاه دفعة كبيرة كل سنة من حوالي 210 ألف لـ 342 ألف";
const staged = (offerBig: number[], offerText = "210 ألف لـ 342 ألف") => publicWindow({ ...raw,
  base: [{ ...raw.base[0], spoken: `${raw.base[0].spoken}، ${stages}`, stages: { big_payments: 12, big_from: 210455, big_to: 342368 } }],
  offers: [{ ...raw.offers[0], stages: { big_payments: 13, big_from: offerBig[0], big_to: offerBig[1] }, spoken: `عرض لحد 31 ديسمبر (13 سنة بدل 12 سنة): المقدم 1.5%، وبعد شهر 1.5%، والباقي على 13 سنة، والقسط الشهري من حوالي 7200 جنيه لـ 12 ألف، ومعاه دفعة كبيرة كل سنة من حوالي ${offerText}، وكاش باك 100 ألف` }] });
assert.equal(windowSpoken(staged([210425, 342318]), during), `المقدم 1.5%، يعني حوالي 76 ألف جنيه، وبعد شهر 1.5%، والباقي على 12 سنة، ${stages}. وفيه عرض لحد 31 ديسمبر (13 سنة بدل 12 سنة): نفس المقدم ونفس الدفعة السنوية، والباقي على 13 سنة، والقسط الشهري من حوالي 7200 جنيه لـ 12 ألف، وكاش باك 100 ألف.`);
assert.ok(offersSpoken(staged([180000, 300000], "180 ألف لـ 300 ألف"), during).includes("ومعاه دفعة كبيرة كل سنة من حوالي 180 ألف لـ 300 ألف"), "another yearly payment is said in full");
assert.equal(offersSpoken(staged([210425, 342318]), after), "");
const garage = staged([210425, 342318]);
garage!.offers[0].text = garage!.offers[0].text.replace("وكاش باك 100 ألف", "وجراج مجاني");
assert.ok(offersSpoken(garage, during).endsWith("لـ 12 ألف، وجراج مجاني."), "any extra of the offer stays");
assert.ok(windowHtml(staged([210425, 342318]), during).split("دفعة كبيرة كل سنة").length === 3, "the page still writes both in full");
// A clipped annual amount is not a valid standalone monthly quote.
const incomplete = { ...raw.base[0], stages: { big_payments: 8, big_from: 210455, big_to: 342368 },
  spoken: "المقدم 5%، والباقي على 8 سنين، والقسط الشهري حوالي 7300 جنيه" };
for (const spoken of [incomplete.spoken, incomplete.spoken + "، ومعاه دفعة كبيرة كل سنة",
  incomplete.spoken + " ".repeat(2) + "x".repeat(601) + " كل سنة 210 ألف", "monthly 7300", "٧٣٠٠ في الشهر"]) {
  const source = { ...raw, base: [{ ...incomplete, spoken }] };
  assert.equal(publicWindow(source), null);
  globalThis.fetch = async () => new Response(mcpWindow(source));
  const guarded = await withConfirmedPayment({ ...entry, down_payment: "5%", installments: "8 years" }, unit);
  assert.equal(guarded.payment_details.rough_monthly.reason, "payment_unavailable");
  assert.doesNotMatch(JSON.stringify(guarded), /7300|٧٣٠٠|confirmed_payment|project_plan/);
}
assert.ok(publicWindow({ ...raw, base: [{ ...incomplete, spoken: "Monthly 7300, annual payment 210000" }] }));
assert.equal(publicWindow({ ...raw, offers: [{ ...incomplete, valid_until: "2099-12-31" }] })!.offers.length, 0);
assert.equal(publicWindow({ ...raw, offers: [{ ...raw.offers[0], valid_until: "2099-02-30" }] })!.offers.length, 0);
globalThis.fetch = (async () => new Response("{}", { status: 500 })) as typeof fetch;
const failedPayment = await withConfirmedPayment({
  ...entry, description: "15% for 10 years", project_expert: { payment_plans: ["15%"] },
  down_payment: "5%", installments: "8 years",
  payment_details: { ...entry.payment_details, confirmed_payment: details.confirmed_payment,
    rough_monthly: { status: "ok", monthly_egp: 99000 }, current_offer: { title: "15%" } },
}, unit);
assert.deepEqual(failedPayment.payment_details.rough_monthly,
  { status: "no_estimate", reason: "payment_unavailable", monthly_egp: null, spoken: null });
assert.equal(failedPayment.unit_id, entry.unit_id);
assert.doesNotMatch(JSON.stringify(failedPayment), /%|years|99000|confirmed_payment|project_expert|current_offer|latest_updates/);
globalThis.fetch = (async () => new Response(mcpWindow({ ...raw, offers: [] }))) as typeof fetch;
assert.equal((await withConfirmedPayment(failedPayment, unit)).payment_details.confirmed_payment.spoken, noOffer.payment_details.confirmed_payment.spoken);
// A cold search starts both unit checks before the shared project request finishes.
let projectCalls = 0;
let earlyChecks = 0;
let projectReady = false;
globalThis.fetch = (async (url: string) => {
  if (url.includes("/projects?")) {
    projectCalls++;
    await new Promise(resolve => setImmediate(resolve));
    projectReady = true;
    return Response.json([{ down_payment_text: "15%" }]);
  }
  if (url.includes("/rpc/unit_rough_monthly")) {
    if (!projectReady) earlyChecks++;
    return new Response(mcpWindow({ ...raw, offers: [] }));
  }
  return Response.json([]);
}) as typeof fetch;
const second = { ...unit, id: "33333333-3333-4333-8333-333333333333" };
const search = await withPaymentDetails([entry, { unit_id: "unit_2" }],
  new Map([[entry.unit_id, unit], ["unit_2", second]]));
assert.equal(projectCalls, 1);
assert.equal(earlyChecks, 2);
assert.equal(search[1].payment_details.confirmed_payment.spoken, noOffer.payment_details.confirmed_payment.spoken);
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
const publicOnly = await withConfirmedPayment(said, unit);
assert.equal(publicOnly.payment_details.rough_monthly.reason, "payment_unavailable");
assert.equal(publicOnly.payment_details.confirmed_payment, undefined);
assert.doesNotMatch(publicOnly.payment_details.notice, /Quote it as written/);
process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
// one failed call is asked again; two = null
let calls = 0;
const flaky = (async () => { calls += 1; if (calls === 1) throw new DOMException("slow", "TimeoutError"); return new Response(JSON.stringify(raw)); }) as typeof fetch;
assert.equal((await fetchPaymentWindow(unit.id, flaky))?.base.length, 1);
assert.equal(calls, 2);
// the site build asks only about units whose project has a confirmed plan
const asked: string[] = [];
const buildFetch = (async (url: string, init?: RequestInit) => {
  if (url.includes("project_payment_plans")) return new Response(JSON.stringify([{ project_id: "p1" }]));
  asked.push(JSON.parse(String(init?.body)).p_unit);
  return new Response(JSON.stringify(raw));
}) as typeof fetch;
const other = "22222222-2222-4222-8222-222222222222";
const windows = await fetchPaymentWindows([{ id: unit.id, project_id: "p1" }, { id: other, project_id: "p2" }], buildFetch);
assert.deepEqual([[...windows.keys()], asked], [[unit.id], [unit.id]]);
globalThis.fetch = realFetch;
process.env = env;
console.log("payment window: all checks passed");
