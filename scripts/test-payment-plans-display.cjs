// The plans table of a unit page (netlify/functions/_payment-plans.cjs): every plan the developer announced, each with
// its own discount and price; the unit's price is the original price. Real cases from the WhatsApp review of 13 Dec 2026.
const assert = require("node:assert/strict");
const { unitPlans, planRows, plansSentence, plansHtml, hasDiscountedPlan } = require("../netlify/functions/_payment-plans.cjs");
const { renderUnit, groupProjects } = require("../netlify/functions/_seo-utils.cjs");

// Jiwar Residence, 138 m2: 6,831,000 original; 10% over 10 years at 10% off; 15% over 8 years at 30% off; cash at 40% off.
// The cash plan is stored and never shown (Ahmed, 22 Dec 2026: «للكلام بس», _cash-discount.cjs).
const jiwar = {
  starting_price: 6831000,
  payment_plans: [
    { kind: "installment", down_payment_pct: 10, years: 10, discount_pct: 10, price: 6147900, later: "" },
    { kind: "installment", down_payment_pct: 15, years: 8, discount_pct: 30, price: 4781700, later: "5% after 3 months" },
    { kind: "cash", down_payment_pct: null, years: null, discount_pct: 40, price: 4098600, later: "" },
  ],
};
assert.deepEqual(planRows(jiwar, "ar").map((row) => [row.name, row.discount, row.price]), [
  ["مقدم 10% وتقسيط على 10 سنين", "خصم 10%", "6,147,900 جنيه"],
  ["مقدم 15% وتقسيط على 8 سنين", "خصم 30%", "4,781,700 جنيه"],
]);
assert.equal(planRows(jiwar, "ar", (text) => `«${text}»`)[1].later, "«5% after 3 months»", "the later payments go through the site's own wording");
assert.equal(hasDiscountedPlan(jiwar), true);
assert.equal(plansSentence(jiwar, "ar"),
  "خطط السداد المتاحة للوحدة دي: مقدم 10% وتقسيط على 10 سنين بخصم 10% (6,147,900 جنيه)، أو مقدم 15% وتقسيط على 8 سنين بخصم 30% (4,781,700 جنيه). الخطط والخصومات بتتغير ولازم تتأكد وقت الطلب.");
assert.deepEqual(planRows(jiwar, "en").map((row) => row.name), ["10% down payment over 10 years", "15% down payment over 8 years"]);

// One plan, no discount (Marakez District 5): the price shown for the plan is the unit's own price.
const marakez = { starting_price: 14216000, payment_plans: [{ kind: "installment", down_payment_pct: 5, years: 8, discount_pct: 0, price: 14216000, later: "" }] };
assert.deepEqual(planRows(marakez, "ar").map((row) => [row.name, row.discount, row.price]), [["مقدم 5% وتقسيط على 8 سنين", "—", "14,216,000 جنيه"]]);
assert.equal(hasDiscountedPlan(marakez), false);
assert.ok(plansSentence(marakez, "ar").startsWith("خطة السداد المتاحة للوحدة دي: مقدم 5% وتقسيط على 8 سنين بالسعر الأصلي (14,216,000 جنيه)."));

// Wording of the term: a year and a half, months, 2 years, 11+ years; a down payment the message did not state; 0% down.
const terms = (years, down = 10) => planRows({ starting_price: 1000000, payment_plans: [{ kind: "installment", down_payment_pct: down, years, discount_pct: 0, price: 0, later: "" }] }, "ar")[0].name;
assert.equal(terms(1.5), "مقدم 10% وتقسيط على سنة ونص");
assert.equal(terms(0.5), "مقدم 10% وتقسيط على 6 شهور");
assert.equal(terms(2), "مقدم 10% وتقسيط على سنتين");
assert.equal(terms(12), "مقدم 10% وتقسيط على 12 سنة");
assert.equal(terms(7, null), "تقسيط على 7 سنين");
assert.equal(terms(7, -1), "تقسيط على 7 سنين");
assert.equal(terms(7, 0), "من غير مقدم وتقسيط على 7 سنين");
assert.equal(terms(2.5, 2.5), "مقدم 2.5% وتقسيط على سنتين ونص");

// Nothing is invented: no list = no table and no sentence (the page keeps its two old fields); broken items are dropped.
for (const empty of [{}, { starting_price: 5, payment_plans: null }, { payment_plans: "not json" }, { payment_plans: {} }, null]) {
  assert.deepEqual(unitPlans(empty), []);
  assert.equal(plansHtml(empty, "ar"), "");
  assert.equal(plansSentence(empty, "ar"), "");
}
assert.equal(unitPlans({ starting_price: 14216000, payment_plans: JSON.stringify(marakez.payment_plans) }).length, 1, "a list stored as text is read");
assert.deepEqual(unitPlans({ starting_price: 1000000, payment_plans: [
  { kind: "installment", down_payment_pct: 10, years: 0, discount_pct: 0, price: 0 },       // no term
  { kind: "installment", down_payment_pct: 10, years: 40, discount_pct: 0, price: 0 },      // 40 years
  { kind: "installment", down_payment_pct: 150, years: 5, discount_pct: 0, price: 0 },      // 150% down
  { kind: "cash", discount_pct: 120, price: 0 },                                            // 120% off
  { kind: "installment", down_payment_pct: 10, years: 5, discount_pct: 0, price: 2000000 }, // dearer than the unit
  "junk", null,
] }), []);
// A plan saved without its price gets it from its discount.
assert.equal(unitPlans({ starting_price: 1000000, payment_plans: [{ kind: "installment", years: 5, discount_pct: 25, price: 0 }] })[0].price, 750000);

// HTML: escaped, one row per plan, and the note states the original price.
const html = plansHtml({ ...jiwar, payment_plans: [{ ...jiwar.payment_plans[1], later: "<b>5%</b> after 3 months" }, jiwar.payment_plans[2]] }, "ar");
assert.equal((html.match(/<tr><td>/g) || []).length, 1, "the cash plan has no row");
assert.ok(html.includes("&lt;b&gt;5%&lt;/b&gt; after 3 months") && !html.includes("<b>5%"));
assert.ok(html.includes("السعر الأصلي للوحدة 6,831,000 جنيه قبل أي خصم"));
assert.ok(plansHtml(marakez, "ar").includes("دي خطط السداد اللي المطور أعلنها للوحدة دي على السعر المكتوب."));

// The server-rendered unit page: with the unit's plans it shows the table, the "before discount" label and the FAQ
// answer with every plan; without them it is exactly the page it was.
const row = (id, extra = {}) => ({
  id, project_id: "p1", project_name: "Jiwar Residence", developer: "Concrete Development", location: "6th Settlement, New Cairo",
  unit_type: "Apartment", bedrooms_text: "3", area_sqm: 138, starting_price: 6831000, down_payment_text: "10%", installments_text: "10 years",
  delivery_text: "2029", finishing: "Fully Finished", availability_status: "available",
  description: "Apartment of 138 sqm with 3 bedrooms in Jiwar Residence, fully finished, delivery in 2029.", last_updated_at: "2026-12-10T10:00:00Z", created_at: "2026-12-01T10:00:00Z", ...extra,
});
const projects = groupProjects([row("11111111-1111-4111-8111-111111111111"), row("22222222-2222-4222-8222-222222222222", { area_sqm: 164, starting_price: 8118000 })]);
const plain = renderUnit(projects, "11111111-1111-4111-8111-111111111111", "ar");
const withPlans = renderUnit(projects, "11111111-1111-4111-8111-111111111111", "ar", jiwar.payment_plans);
assert.ok(plain && withPlans);
assert.ok(!plain.includes('id="payment-plans"') && plain.includes("السعر يبدأ من") && !plain.includes("السعر قبل الخصم"));
assert.equal(renderUnit(projects, "11111111-1111-4111-8111-111111111111", "ar", []), plain, "an empty list changes nothing");
assert.ok(withPlans.includes('id="payment-plans"') && withPlans.includes("خطط السداد المتاحة"));
assert.ok(withPlans.includes("<small>السعر قبل الخصم</small><strong>6,831,000 جنيه</strong>"), "the headline is the original price, labelled as such");
assert.ok(withPlans.includes("مقدم 15% وتقسيط على 8 سنين") && withPlans.includes("4,781,700 جنيه"));
assert.ok(!withPlans.includes("4,098,600") && !withPlans.includes("خصم 40%"), "the cash discount is not on the page");
assert.ok(withPlans.includes("خطط السداد المتاحة للوحدة دي: مقدم 10% وتقسيط على 10 سنين بخصم 10% (6,147,900 جنيه)"), "the FAQ answer lists every plan");

console.log("payment plans display: all checks passed");

// ---- «خطة المشروع»: a unit whose message gave no plan shows the project's, labelled as the project's, and stays indexable ----
{
  const { projectPlanText } = require("../netlify/functions/_payment-plans.cjs");
  const { indexableUnitIds, projectPlanIds } = require("../netlify/functions/_unit-indexing.cjs");
  assert.equal(projectPlanText({ down_payment_text: "5%", installments_text: "8 years" }, "ar", (v) => (v === "8 years" ? "8 سنين" : v)),
    "خطة المشروع: مقدم 5% · 8 سنين. دي الخطة المعلنة للمشروع عمومًا، والمطور ماذكرش خطة للوحدة دي بالتحديد، فلازم تتأكد وقت الطلب.");
  assert.equal(projectPlanText({}, "ar"), "");
  const bare = { ...row("33333333-3333-4333-8333-333333333333"), down_payment_text: "", installments_text: "" };
  assert.equal(indexableUnitIds([bare]).size, 0, "no plan anywhere: noindex, as before");
  assert.equal(indexableUnitIds([bare], projectPlanIds([{ id: "p1", installments_text: "8 years" }])).size, 1, "the project's plan keeps the page in Google");
  assert.equal(indexableUnitIds([bare], projectPlanIds([{ id: "p2", installments_text: "8 years" }])).size, 0, "another project's plan does not count");
  const meta = [{ id: "p1", name: "Jiwar Residence", slug: "jiwar", developer: "Concrete Development", location: "New Cairo", down_payment_text: "10%", installments_text: "10 years" }];
  const page = renderUnit(groupProjects([bare], meta), bare.id, "ar");
  assert.ok(page.includes("خطة المشروع: مقدم 10%") && !page.includes('content="noindex'), "shown, labelled, indexable");
  const own = renderUnit(groupProjects([{ ...bare, installments_text: "8 years" }], meta), bare.id, "ar");
  assert.ok(!own.includes("خطة المشروع:"), "a unit with its own plan never shows the project's");
  console.log("project plan fallback: all checks passed");
}

// ---- the two page errors found on 13 Dec 2026 ----
{
  const { priceBoxPlan } = require("../netlify/functions/_payment-plans.cjs");
  const { deliveryYear } = require("../netlify/functions/_page-consistency.cjs");
  // IL Mondo: the cheapest unit (6,120,000) is 25% over 5 years; the project says 10% over 15 years.
  const ilMondo = [
    { starting_price: 6120000, down_payment_text: "25%", installments_text: "5 years" },
    { starting_price: 8362000, down_payment_text: "25%", installments_text: "10 years" },
  ];
  assert.deepEqual(priceBoxPlan(ilMondo, { down_payment_text: "10%", installments_text: "15 years" }), { lines: ["مقدم 25%", "5 years"], label: "unit" });
  assert.deepEqual(priceBoxPlan([{ starting_price: 6120000 }], { down_payment_text: "10%", installments_text: "15 years" }), { lines: ["مقدم 10%", "15 years"], label: "project" }, "no plan on the unit: the project's, labelled");
  assert.deepEqual(priceBoxPlan([{ starting_price: 6831000, payment_plans: [{ kind: "installment", down_payment_pct: 10, years: 10, discount_pct: 10, price: 6147900 }, { kind: "cash", discount_pct: 40, price: 4098600 }] }], {}),
    { lines: ["مقدم 10% وتقسيط على 10 سنين"], label: "unit" });
  assert.deepEqual(priceBoxPlan([], {}), { lines: [], label: "" });
  // Gridline Mall: "Within 4 years of November 2026 launch" is delivered by 2030, not in 2026.
  assert.equal(deliveryYear("Within 4 years of November 2026 launch"), "2030");
  assert.equal(deliveryYear("2028"), "2028");
  assert.equal(deliveryYear("Delivery Q2 2027"), "2027");
  assert.equal(deliveryYear("18 months from contract, launched March 2026"), "2028");
  assert.equal(deliveryYear("Ready to deliver"), "");
  assert.equal(deliveryYear("Delivery within 2 years"), "");
  console.log("price box plan and delivery year: all checks passed");
}
