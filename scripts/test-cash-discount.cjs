// Cash discount is «للكلام بس» (Ahmed, 22 Dec 2026): it never shows on a page, and the assistants get one answer for it.
const assert = require("node:assert/strict");
const { publicText, publicOffer, publicPayment, cashDiscount, cashPercents } = require("../netlify/functions/_cash-discount.cjs");
const { liveOffers, offersSectionHtml } = require("../netlify/functions/_project-offers.cjs");
const { numbersFaq } = require("../netlify/functions/_numbers-faq.cjs");
const { windowHtml, windowSentence, windowLines } = require("../netlify/functions/_payment-window.cjs");

// The sentences as they are stored, and what a page may show of them.
const cases = [
  ["خصم كاش 30% على فيلات Napoli", ""],
  ["Talala (Madinet Masr): خصم 64% لو كاش فوري، أو خصم 21% بمقدم 5.2% على 12 سنة", "Talala (Madinet Masr): خصم 21% بمقدم 5.2% على 12 سنة"],
  ["بمقدم 10% الخصم 15% على 3 سنين، 20% على سنتين، والكاش 30%", "بمقدم 10% الخصم 15% على 3 سنين، 20% على سنتين"],
  ["في Ever خصم الكاش بيوصل لـ42% على الوحدات كاملة التشطيب، و30% على النصف تشطيب.", ""],
  ["خصم 52% للكاش الفوري أو 40% على 3 سنين في Midtown Solo", "خصم 40% على 3 سنين في Midtown Solo"],
  ["خصم ٤٠٪ على ٣ سنين أو ٥٢٪ عند الدفع الفوري.", "خصم ٤٠٪ على ٣ سنين."],
  ["المتر يبدأ من ٨٥ ألف وخصم الكاش ٤٣٪.", "المتر يبدأ من ٨٥ ألف."],
  ["خصم كاش ٤٠٪ والجراج مجاني خلال فترة اللونش.", "الجراج مجاني خلال فترة اللونش."],
  ["عرض الكاش على Lake House في Rosail بيبدأ من ٨.٢ مليون جنيه بخصم ٥٠٪، مع إمكانية السداد على سنة.", ""],
  ["Roof 46 sqm; cash discount 30%", "Roof 46 sqm"],
  ["5% DP, rest over 10 years | No Price Increase | Cash Discount: 35%", "5% DP, rest over 10 years | No Price Increase"],
];
for (const [stored, shown] of cases) assert.equal(publicText(stored), shown, stored);
// Money back is not a cash discount, ready delivery is not a cash payment, and other texts are not touched.
for (const same of ["عرض الكاش باك بقيمة 100 ألف جنيه مستمر لحد 31 ديسمبر.", "استلام فوري في التجمع", "خصم 15% على 12 سنة"]) assert.equal(publicText(same), same);
assert.equal(publicPayment("Cash payment — 30% discount (lowest price)"), "");
assert.equal(publicPayment("10%"), "10%");

// Offers: one that is only a cash discount disappears from every page, one that says more keeps the rest.
assert.equal(publicOffer({ kind: "offer", title_ar: "خصم كاش 45% في Bianchi Ilios" }), null);
assert.equal(liveOffers([{ kind: "offer", title_ar: "خصم كاش 20% في FCC" }, { kind: "offer", title_ar: "100 ألف جنيه كاش باك وسنة تقسيط إضافية" }]).length, 1);
const html = offersSectionHtml([{ kind: "offer", title_ar: "عرض مكاتب جريدلاين", body_ar: "المتر يبدأ من ٨٥ ألف وخصم الكاش ٤٣٪." }], { projectName: "Gridline", escapeHtml: String });
assert.ok(html.includes("٨٥ ألف") && !html.includes("٤٣"));
const launch = publicOffer({ kind: "launch", title_ar: "خصم كاش 40%", details: { units: [{}] } });
assert.equal(launch.title_ar, "طرح جديد");

// Questions with numbers: the card's cash column and the cash facts stay out.
const card = { project: { name_ar: "مشروع", developer: "مطور" }, payment_plans: { phases: [{ phase: "الأولى", down_payment: "5%", years: 10, cash_discount: "37%" }] } };
const faq = JSON.stringify(numbersFaq({ projectName: "P", developer: "D", card, facts: [{ category: "offer", statement_ar: "خصم كاش 41%" }, { category: "offer", statement_ar: "خصم 15% على 12 سنة" }] }));
assert.ok(faq.includes("مقدم 5%") && faq.includes("15%") && !/37%|41%|كاش/.test(faq), faq);

// A confirmed cash plan: said by the assistants, not shown on the page.
const win = { base: [{ method: "installments", years: 8, discount_pct: 0, text: "المقدم 5% والباقي على 8 سنين" }, { method: "cash", years: 0, discount_pct: 44, text: "كاش بخصم 44%" }], offers: [] };
assert.ok(!/44/.test(windowHtml(win) + windowSentence(win)) && windowHtml(win).includes("8 سنين"));
assert.equal(windowLines(win).base.length, 2);
assert.equal(windowHtml({ base: [win.base[1]], offers: [] }), "");

// One answer for a unit, from the best source.
const facts = [{ statement_ar: "خصم كاش 30%", source_date: "2026-11-01" }, { statement_ar: "الخصم الكاش بيوصل لـ٣٥٪ على الشقق و٣٠٪ على iVilla.", source_date: "2026-12-01" }];
const plans = [{ kind: "cash", discount_pct: 40, price: 4098600 }];
assert.deepEqual(cashDiscount({ price: 6831000, confirmed: win.base, plans, facts }), { scope: "unit", basis: "confirmed_plan", discount_pct: 44, cash_price_egp: 3825360, spoken: "خصم الكاش 44%، يعني الوحدة كاش بـ 3,825,360 جنيه." });
assert.equal(cashDiscount({ price: 6831000, plans, facts }).cash_price_egp, 4098600);
const fromFact = cashDiscount({ price: 6831000, facts });
assert.deepEqual([fromFact.scope, fromFact.discount_pct, fromFact.up_to, fromFact.as_of], ["project", 35, true, "2026-12-01"]);
assert.equal("cash_price_egp" in fromFact, false, "a project's discount never makes a price for one unit");
assert.equal(cashDiscount({ price: 1, cardPhases: card.payment_plans.phases }).discount_pct, 37);
assert.equal(cashDiscount({ price: 5000000 }), null);
assert.deepEqual(cashPercents("كل الفيلات بسعر الكاش لو العميل دفع 50% مقدم والباقي على سنة"), [], "a down payment is not a discount");

console.log("✅ cash discount: off the pages, one answer for the assistants");
