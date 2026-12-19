// Smart search: the OpenAI function (mocked, no network) and the answer box built from the expert card.
import assert from "node:assert/strict";
import searchUnderstand, { cleanResult, config, preserveReviewedNames, understand } from "../netlify/functions/search-understand.js";
import { detectBedrooms, detectQuestion, expertAnswer, namesProject } from "../src/lib/searchUnderstanding.ts";
import { projectExpertFull } from "../src/lib/projectExperts.ts";
import cardsFile from "../content/project-experts/cards.json";

const ICITY = "mountain-view-icity-new-cairo--mountain-view";

// 1) The function sends the query to OpenAI with a strict schema and returns a clean result.
let sent: { url?: string; body?: Record<string, unknown> } = {};
const fakeFetch = (async (url: string, init: RequestInit) => {
  sent = { url, body: JSON.parse(String(init.body)) };
  return new Response(JSON.stringify({ output_text: JSON.stringify({ search_query: "آي سيتي التجمع", question: "rent", bedrooms: null, furnished: null }) }), { status: 200 });
}) as unknown as typeof fetch;
const result = await understand("الايجار فى اى سيتى التجمع كام", { OPENAI_API_KEY: "test", SEARCH_OPENAI_MODEL: "gpt-5-mini" }, fakeFetch);
assert.equal(sent.url, "https://api.openai.com/v1/responses");
assert.equal(sent.body?.model, "gpt-5-mini");
const systemPrompt = JSON.stringify(sent.body?.input);
assert.match(systemPrompt, /Never correct, translate, expand, guess or replace a name/);
assert.doesNotMatch(systemPrompt, /آي سيتي|ماونتن فيو|سوديك|بالم هيلز/);
assert.deepEqual(result, { search_query: "آي سيتي التجمع", question: "rent", bedrooms: null, furnished: null });

// 2) Bad AI output is cleaned: unknown question → none, empty query → original, odd bedrooms → null.
assert.deepEqual(cleanResult({ search_query: "", question: "hack", bedrooms: 40, furnished: "yes" }, "شقة في التجمع"), {
  search_query: "شقة في التجمع", question: "none", bedrooms: null, furnished: null,
});

// A mocked model cannot undo the exact name correction selected by the Brain.
const title = { kind: "project", id: "project-1", name: "Reviewed Project" };
const reviewed = { criteria: { query: "Apartment in Reviewed Project" }, selected: [title] };
const proposed = { criteria: { query: "Reviewed Project apartment" }, selected: [title] };
const unknown = { criteria: { query: "Apartment in Old Model Name" }, selected: [] };
assert.equal(preserveReviewedNames(cleanResult({ search_query: unknown.criteria.query }, reviewed.criteria.query),
  reviewed, unknown).search_query, reviewed.criteria.query);
assert.equal(preserveReviewedNames(cleanResult({ search_query: proposed.criteria.query }, reviewed.criteria.query),
  reviewed, proposed).search_query, "Reviewed Project apartment");
assert.equal(preserveReviewedNames(cleanResult({ search_query: proposed.criteria.query }, "Apartment in Withdrawn Alias"),
  { criteria: { query: "Apartment in Withdrawn Alias" }, selected: [] }, proposed).search_query, "Apartment in Withdrawn Alias");

// 3) The endpoint refuses GET and bad input, and works without a key (falls back, no error page).
assert.equal(config.path, "/api/search-understand");
assert.equal((await searchUnderstand(new Request("https://x/api/search-understand"))).status, 405);
const bad = await searchUnderstand(new Request("https://x/api/search-understand", { method: "POST", body: JSON.stringify({ query: "a" }) }));
assert.equal(bad.status, 400);
const savedKey = process.env.OPENAI_API_KEY;
delete process.env.OPENAI_API_KEY;
const noKey = await searchUnderstand(new Request("https://x/api/search-understand", { method: "POST", body: JSON.stringify({ query: "شقة في التجمع" }) }));
assert.deepEqual(await noKey.json(), { ok: false, error: "not_configured" });
if (savedKey) process.env.OPENAI_API_KEY = savedKey;

// 4) Question detection works without the AI.
assert.equal(detectQuestion("الايجار فى اى سيتى التجمع كام"), "rent");
assert.equal(detectQuestion("العائد في آي سيتي"), "yield");
assert.equal(detectQuestion("العائد الإيجاري في آي سيتي"), "yield");
assert.equal(detectQuestion("rental yield in iCity"), "yield");
assert.equal(detectQuestion("القسط الشهري كام؟"), "payment");
assert.equal(detectQuestion("down payment in iCity"), "payment");
assert.equal(detectQuestion("اسعار ايجار ماونتن فيو اى سيتى"), "rent");
assert.equal(detectQuestion("نظام السداد في آي سيتي"), "payment");
assert.equal(detectQuestion("شقة في التجمع تحت 10 مليون"), "none");
assert.equal(detectBedrooms("ايجار شقة 3 غرف في آي سيتي"), 3);
assert.equal(detectBedrooms("العائد على شقة ٢ غرف في آي سيتي"), 2);
assert.equal(detectBedrooms("العائد على شقة غرفتين في آي سيتي"), 2);
assert.equal(detectBedrooms("2-bedroom rental yield"), 2);

// 5) The answer box uses only card numbers and never the disadvantage or ask-only items.
const rent = expertAnswer(ICITY, "rent");
assert.ok(rent);
assert.match(rent.lines.join(" "), /31,900/);
assert.match(rent.lines.join(" "), /25,000 لـ 55,000/);
const rent3 = expertAnswer(ICITY, "rent", 3, false);
assert.equal(rent3?.lines.length, 1);
assert.equal(expertAnswer(ICITY, "rent", 9, false), null, "never substitute another bedroom count");
const sample = expertAnswer(ICITY, "yield", 3);
assert.equal(sample?.project, "Mountain View iCity New Cairo");
assert.match(sample?.lines[0] ?? "", /Club Park.*المدفوع لحد الاستلام 1861906 جنيه.*العائد الإيجاري السنوي التقريبي/);
assert.match(sample?.note ?? "", /تخص وحدة المثال فقط/);
assert.doesNotMatch(sample!.lines[0], /18,619,063/);
// The browser supplies the original query even before AI parsing or when it fails.
for (const raw of ["العائد على شقة ٣ غرف ١٦٠ متر في آي سيتي التجمع", "3-bedroom apartment rental yield in iCity New Cairo"]) {
  assert.match(expertAnswer(ICITY, "yield", 3, null, raw)!.lines[0], /المدفوع لحد الاستلام/);
}
for (const raw of ["شقة مفروشة 3 غرف", "شقة 120 متر", "استوديو", "شقة غرفتين", "شقة 3 غرف في North Park", "unfurnished apartment", "2-bedroom apartment"]) {
  const mismatch = expertAnswer(ICITY, "yield", null, null, `العائد على ${raw} في آي سيتي التجمع`);
  assert.doesNotMatch(JSON.stringify(mismatch), /[%٪]/, raw);
}
assert.doesNotMatch(JSON.stringify(sample), /العائد على سعر الوحدة|سعر الوحدة كامل/);
for (const unknown of [expertAnswer(ICITY, "yield", 2), expertAnswer(ICITY, "yield", 3, true),
  expertAnswer("mountain-view-aliva--mountain-view", "yield")]) {
  assert.match(unknown?.lines[0] ?? "", /مفيش مثال موثّق/);
  assert.doesNotMatch(JSON.stringify(unknown), /%|٪/);
}
const payment = expertAnswer(ICITY, "payment");
assert.match(payment?.lines.join(" ") ?? "", /حدّد الوحدة والمرحلة/);
assert.doesNotMatch(JSON.stringify(payment), /Club Park|North Park|\d+%|خصم الكاش/);
// The project overview keeps delivery and typical rent. Old phase schedules must stay out.
const overview = expertAnswer(ICITY, "none");
assert.equal(overview?.title, "معلومات عن Mountain View iCity New Cairo");
assert.match(overview?.lines.join(" ") ?? "", /الاستلام.*Ready to Move/);
assert.doesNotMatch(overview?.lines.join(" ") ?? "", /مقدم|Club Park|North Park|\d+%/);
assert.match(overview?.lines.join(" ") ?? "", /31,900/);
assert.doesNotMatch(JSON.stringify(overview), /Mivida|هايد بارك|أقل من/);

// The box shows only when the buyer names the project, not for a general area search.
assert.equal(namesProject(ICITY, "آي سيتي التجمع"), true);
assert.equal(namesProject(ICITY, "اسعار ايجار ماونتن فيو اى سيتى"), true);
assert.equal(namesProject(ICITY, "iCity New Cairo"), true);
assert.equal(namesProject(ICITY, "شقة في التجمع تحت 10 مليون"), false);
assert.equal(namesProject(ICITY, "الايجار في التجمع"), false);

// No listing-website names reach buyers, the voice assistant or the MCP.
const publicText = JSON.stringify([projectExpertFull(ICITY), ...["none", "rent", "yield", "payment", "delivery"].map((q) => expertAnswer(ICITY, q as "rent"))]);
assert.doesNotMatch(publicText, /Property Finder|Bayut|Aqarmap|Nawy|Dubizzle/i);
assert.match(expertAnswer(ICITY, "rent")?.note ?? "", /متوسط أسعار الإيجار المطلوبة في السوق \(يوليو–أغسطس 2026\)/);
assert.equal(expertAnswer("unknown-project", "rent"), null);
const everything = JSON.stringify(["rent", "yield", "payment", "delivery"].map((q) => expertAnswer(ICITY, q as "rent")));
assert.doesNotMatch(everything, /Core|تأخير|كورونا|COVID|wa_message_log/);

// iCity October card: its own boxes, and each area word picks the right iCity.
const OCTOBER = "mountain-view-icity-october--mountain-view";
assert.equal(namesProject(OCTOBER, "آي سيتي أكتوبر"), true);
assert.equal(namesProject(OCTOBER, "آي سيتي التجمع"), false);
assert.equal(namesProject(ICITY, "اي سيتي اكتوبر"), false);
assert.match(expertAnswer(OCTOBER, "rent")?.lines[0] ?? "", /27,500 جنيه في الشهر، من 22,000 لـ 35,000/);
const octoberPayment = expertAnswer(OCTOBER, "payment");
assert.equal(octoberPayment?.project, "Mountain View iCity October");
assert.match(octoberPayment?.lines[0] ?? "", /جدول الأقساط/);
assert.doesNotMatch(JSON.stringify(octoberPayment), /14 سنة|%|٪/);
// iCity October is delivered and its yield on today's price is under 4%: not said until the launch price is in (Ahmed, 28 Nov).
assert.doesNotMatch(JSON.stringify(expertAnswer(OCTOBER, "yield") ?? ""), /العائد على سعر الوحدة/);
const octoberText = JSON.stringify([projectExpertFull(OCTOBER), ...["none", "rent", "yield", "payment", "delivery"].map((q) => expertAnswer(OCTOBER, q as "rent"))]);
assert.doesNotMatch(octoberText, /Property Finder|Bayut|Aqarmap|Nawy|Dubizzle|3117|3766/i);
assert.doesNotMatch(JSON.stringify(expertAnswer(OCTOBER, "none")), /منافسة من الريسيل/);

// Check the actual local snapshot and the build-time synced shape without external calls.
let paidExamples = 0;
for (const { project } of cardsFile.cards) {
  const card = projectExpertFull(project.slug)!;
  const raw = card.yield_example as { gross_yield_on_paid?: object; rent_vs_paid_until_handover?: { share?: object } } | undefined;
  const shares = raw?.rent_vs_paid_until_handover?.share ?? raw?.gross_yield_on_paid;
  const answer = expertAnswer(project.slug, "yield")!;
  assert.equal(answer.project, project.name_en || project.name_ar);
  assert.doesNotMatch(JSON.stringify(answer), /سعر الوحدة كامل|العائد على سعر الوحدة/);
  if (shares) {
    paidExamples++;
    assert.match(answer.lines[0], /المدفوع لحد الاستلام/);
    for (const ratio of Object.values(shares)) assert.ok(answer.lines[0].includes(ratio), project.slug);
  } else {
    assert.match(answer.lines[0], /مفيش مثال موثّق/);
    assert.doesNotMatch(answer.lines[0], /%|٪/);
  }
  for (const phase of card.project.phase_slugs ?? []) {
    assert.doesNotMatch(JSON.stringify(expertAnswer(phase, "yield")), /%|٪/, "do not transfer a parent example to any phase");
  }
  assert.doesNotMatch(expertAnswer(project.slug, "payment")!.lines.join(" "), /\d|%|٪/);
  assert.doesNotMatch((expertAnswer(project.slug, "price")?.lines ?? []).join(" "), /مقدم|تقسيط|جدول الأقساط|%|٪/);
}
console.log(`Search answers: ${cardsFile.cards.length} projects, ${paidExamples} examples on paid-to-handover basis`);

// Madinet Masr: short names with a digit, phases share the main card, and Mostakbal City alone names no project.
if (namesProject("d2n--madinet-masr", "d2n")) {
  assert.equal(namesProject("d2n--madinet-masr", "مكاتب D2N"), true);
  assert.equal(namesProject("the-butterfly--madinet-masr", "بترفلاي مستقبل سيتي"), true);
  assert.equal(namesProject("mountain-view-aliva--mountain-view", "بترفلاي مستقبل سيتي"), false, "Aliva is not named by «مستقبل سيتي»");
  assert.equal(namesProject("taj-city-origami--madinet-masr", "تاج سيتي مدينة مصر"), true, "developer name never rules a project out");
  assert.doesNotMatch(JSON.stringify(expertAnswer("taj-city--madinet-masr", "yield", null, null, "العائد في كيندا")), /[%٪]/, "a parent alias can be a different phase");
}

// A name that is only a brand without its area («لافيستا رأس الحكمة») needs the area.
if (namesProject("la-vista-7--la-vista-developments", "لافيستا 7")) {
  assert.equal(namesProject("la-vista-ras-el-hikma--la-vista-developments", "لافيستا 7"), false, "«لافيستا 7» does not open Ras El Hikma");
  assert.equal(namesProject("la-vista-ras-el-hikma--la-vista-developments", "لافيستا راس الحكمة"), true);
}

console.log("Smart search understanding and expert answer checks passed");
