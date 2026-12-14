// Stored project articles: pasted field values read in Arabic and internal lines never reach a page (14 Dec 2026).
const assert = require("node:assert/strict");
const { articleParagraphAr } = require("../netlify/functions/_article-text.cjs");

const PAY = (down, plan) => `الأسعار الظاهرة حاليًا تبدأ من {{min_price}} جنيه. المقدم المسجل: ${down}، ونظام السداد: ${plan}. السعر النهائي يتغير حسب نوع الوحدة ومساحتها ومرحلة الطرح.`;
const DEL = (value) => `ملاءمة المشروع تعتمد على هدفك. موقع New Cairo، واسم المطور LMD، وموعد الاستلام المسجل: ${value} هي نقاط أساسية في التقييم.`;
const latin = (text) => /[A-Za-z]{2,}/.test(text.replace(/Tycoons|New Cairo|LMD|\{\{min_price\}\}/g, ""));

// Granville: the paragraph the review found on 14 Dec 2026.
const granville = articleParagraphAr(PAY("Cash payment — 30% discount (lowest price)", "Installments available up to 12 سنوات; plans start from 5% down payment"));
assert.ok(!latin(granville), granville);
assert.match(granville, /المقدم المسجل: كاش بخصم 30%، ونظام السداد: تقسيط حتى 12 سنوات؛ مقدم من 5%\./);
for (const [down, plan] of [
  ["5% + 5% after 3 شهور", "10 سنوات"], ["10% + 5% on delivery", "Quarterly over 9 سنوات"],
  ["10%", "10% down + 5% on delivery over 5 سنوات, or 10% down over 8 سنوات; 10% discount after down payment"],
  ["5% + 5% after 3 شهور", "حتى 10 سنوات OR 5 سنوات with 30% discount"], ["5% + 5% after 45 days", "حتى 10 سنوات"],
  ["5%", "5% after 6 شهور + installments up to 10 سنوات"], ["5%", "حتى 12 سنوات; staged payments per latest availability"],
  ["Cash", "Cash"], ["2847500", "10 سنوات"],
]) assert.ok(!latin(articleParagraphAr(PAY(down, plan))), `${down} | ${plan} -> ${articleParagraphAr(PAY(down, plan))}`);
assert.match(articleParagraphAr(PAY("2847500", "10 سنوات")), /المقدم المسجل: 2,847,500 جنيه،/);
// An Arabic sentence is kept word for word.
const arabic = PAY("10%", "تقسيط الباقي على 4 سنوات");
assert.equal(articleParagraphAr(arabic), arabic);

for (const [value, shown] of [["2027-02-28", "فبراير 2027"], ["الاستلام: January 2030", "يناير 2030"], ["December 2027", "ديسمبر 2027"],
  ["Ready to Move", "استلام فوري"], ["2 سنوات", "2 سنوات"], ["يختلف حسب المرحلة", "يختلف حسب المرحلة"]]) {
  assert.equal(articleParagraphAr(DEL(value)), DEL(shown), value);
}
assert.ok(articleParagraphAr(DEL("2026-05-25")).includes("محتاج تأكيد من المطور"), "a passed date is not shown as the delivery");

const NOTE = "تعرض الصفحة المعلومات المسجلة لدى Tycoons لمراجعة السعر والمساحة ونظام السداد قبل التواصل.";
for (const internal of ["User confirmed delivery on 2026-07-16; cash discount 40%.", "12-year total 14,729,000.", "Roof 46 sqm; cash discount 30%",
  "Signature by Hyde Park Developments - Apartment - 1 Bedroom - from 68 sqm - starting from 6540000 EGP - Core & Shell - Sheikh Zayed - delivery 2 سنوات"]) {
  assert.equal(articleParagraphAr(`${internal} ${NOTE}`), NOTE, internal);
}
// A sentence that only opens with the project's English name stays.
const named = `Linea Commercial Patio Oro مشروع من La Vista Developments في East Cairo, القاهرة الجديدة. ${NOTE}`;
assert.equal(articleParagraphAr(named), named);
console.log("article text: all checks passed");
