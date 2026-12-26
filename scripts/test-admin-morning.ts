// «رسالة الصبح» (server/wa-inbox/morning.ts) and Ahmed's answers to it (server/wa-direct/answers.ts).
// Run: node --import tsx scripts/test-admin-morning.ts
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { buildMorning, MAX_ASKS, MAX_CHANGES, publicText, refOf, type News } from "../server/wa-inbox/morning.ts";
import { isGeneral, isNew, looksLikeAnswer, numbersAsked, parseAnswers, projectsNamed } from "../server/wa-direct/answers.ts";

const cash = createRequire(import.meta.url)("../netlify/functions/_cash-discount.cjs") as { publicText: (value: unknown) => string };
let id = 0;
const news = (values: Partial<News>): News => ({
  id: ++id, message_date: "2026-12-25T06:00:00Z", project_id: null, project_name: "", developer: "", update_type: "offer",
  headline_ar: "", summary_ar: "", details: "", valid_until: "", ...values,
});
const build = (rows: News[], more: Partial<Parameters<typeof buildMorning>[0]> = {}) => buildMorning({
  now: new Date("2026-12-25T08:13:00Z"), since: "2026-12-24T08:13:00Z", news: rows, asked: new Set(), prices: [], leadsStuck: 0,
  projects: new Map([["p1", "Sarai"], ["p2", "The Pylon"], ["p3", "KIN"]]), ...more,
});

// Nothing new: two lines, nothing to answer.
const empty = build([]);
assert.equal(empty.message, "صباح الخير يا أحمد، أنا الأدمن\n\nمفيش جديد، ومفيش حاجة محتاجاك النهارده.");
assert.ok(empty.quiet);

// An offer of a site project is a question; it is not repeated under "what changed".
const offer = build([news({ project_id: "p1", project_name: "Sarai", headline_ar: "عرض سراي: كاش باك 100 ألف وسنة إضافية", summary_ar: "كاش باك 100 ألف." })]);
assert.match(offer.message, /1\. عرض Sarai: كاش باك 100 ألف وسنة إضافية\. أنزّله؟/);
assert.ok(!offer.message.includes("اللي اتغير"));
assert.equal(offer.items[0].tool, "whatsapp_update_apply");
assert.equal((offer.items[0].args.offer as { title_ar: string }).title_ar, "عرض سراي: كاش باك 100 ألف وسنة إضافية");
assert.match(offer.message, /رد عليا عادي بكلامك\.$/);
assert.ok(!/ترد إزاي|نفذ/.test(offer.message), "no commands to learn");

// A cash discount is told, never offered to the site; in a mixed offer only the rest is.
const only = build([news({ project_id: "p3", headline_ar: "خصم 35% للدفع كاش على KIN" })]);
assert.equal(only.items.length, 0);
assert.match(only.message, /مشروع KIN: خصم 35% للدفع كاش على KIN \(للكلام بس، مش على الموقع\)/);
const mixed = build([news({ project_id: "p3", headline_ar: "خصم يصل لـ20% على 10 سنين وخصم كاش 35%" })]);
assert.equal((mixed.items[0].args.offer as { title_ar: string }).title_ar, "خصم يصل لـ20% على 10 سنين");
assert.ok(!mixed.message.includes("كاش"));

// The cash rule is one rule: the same cuts as the website's own file.
for (const line of [
  "خصم 50% للكاش على West Wood Villas", "خصم يصل لـ20% على 10 سنين وخصم كاش 35%", "كاش باك 100 ألف وسنة إضافية", "سيرانو: خصم 40% للكاش لفترة محدودة",
  "خصم كاش حتى 35% وعروض كويين فالي حتى نهاية ديسمبر", "ذا لوفت: خصم كاش 50% وسعر الكاش على سنتين لوحدات الاستلام الفوري", "مقدم 5% وتقسيط 8 سنين.", "",
  "خصم 42% كاش على الوحدات الجاهزة، و30% على نص التشطيب، وتقسيط 6 سنين", "Up to 35% cash discount, or 10% down over 8 years", "خصم 10% أو خصم 35% كاش",
]) assert.equal(publicText(line), cash.publicText(line), line);

// Every question is asked once. New numbers about the same project are a new question.
const first = news({ project_id: "p2", update_type: "launch", headline_ar: "إطلاق مكاتب من 40 متر بداية من 4.5 مليون" });
const again = { ...first, id: 900, headline_ar: "إطلاق The Pylon مكاتب من 40 متر من 4.5 مليون جنيه" };
assert.equal(refOf(first), refOf(again));
assert.equal(build([again], { asked: new Set([refOf(first)]) }).items.length, 0);
assert.equal(build([{ ...again, headline_ar: "إطلاق مكاتب من 40 متر بداية من 5 مليون" }], { asked: new Set([refOf(first)]) }).items.length, 1);

// News about all of a developer's projects is not unclear; news without any project is.
const all = build([
  news({ project_name: "Needs project name", developer: "Madinet Masr", update_type: "price_change", headline_ar: "زيادة أسعار كل مشروعات مدينة مصر ابتداءً من 1 يناير 2027" }),
  news({ project_name: "Needs project name", developer: "Madinet Masr", update_type: "price_change", headline_ar: "أسعار مشاريع مدينة مصر هترتفع في 1 يناير 2027" }),
  news({ project_name: "Needs project name", developer: "Madinet Masr", headline_ar: "مدينة مصر: خصم 100 ألف جنيه مع زيادة القسط السنوية" }),
]);
assert.equal(all.message.match(/يناير/g)?.length, 1, "the same news of one developer is one line");
assert.equal(all.items.length, 1);
assert.equal(all.items[0].kind, "project");
assert.match(all.message, /1\. «مدينة مصر: خصم 100 ألف جنيه مع زيادة القسط السنوية» ده تبع أنهي مشروع؟/);

// A name we have no page for: one question for the name, whatever came about it.
const unknown = build([
  news({ project_name: "Solay House", developer: "Living Yards", update_type: "launch", headline_ar: "إطلاق جديد: سولاي هاوس في التجمع" }),
  news({ project_name: "Solay House", developer: "Living Yards", headline_ar: "عرض: مقدم 5% على 8 سنين" }),
]);
assert.equal(unknown.items.length, 1);
assert.deepEqual([unknown.items[0].kind, unknown.items[0].args.key], ["name", "solayhouse"]);

// Finished offers are dropped; a message read late still counts as new; old news is not told twice.
assert.ok(build([news({ project_id: "p1", headline_ar: "عرض لحد امبارح", valid_until: "2026-12-24" })]).quiet);
assert.equal(build([news({ project_id: "p1", headline_ar: "عرض لحد النهارده", valid_until: "2026-12-25" })]).items.length, 1);
const old = { project_id: "p1", update_type: "delivery", headline_ar: "الاستلام خلال 3 سنين", message_date: "2026-12-23T06:00:00Z" };
assert.ok(build([news(old)]).quiet);
assert.match(build([news({ ...old, arrived: "2026-12-25T05:00:00Z" })]).message, /الاستلام خلال 3 سنين/);

// Numbers go on from the last message and jump over those still in use.
assert.deepEqual(build([...Array(3)].map((_, n) => news({ project_id: `p${n + 1}`, headline_ar: `عرض ${n + 5}% على التقسيط` })), { from: 7, taken: [8] }).items.map((item) => item.n), [7, 9, 10]);

// It stays one screen: limits, the rest counted, both kinds of questions get a turn, no line opens in English.
const many = Array.from({ length: 30 }, (_, n) => news({ project_id: `m${n}`, update_type: n % 2 ? "offer" : "delivery", headline_ar: `خبر رقم ${n} عن المشروع` }));
const names = Array.from({ length: 6 }, (_, n) => news({ project_name: `New Name ${n}`, update_type: "launch", headline_ar: `إطلاق ${n} جديد` }));
const big = build([...many, ...names], { projects: new Map(many.map((row, n) => [row.project_id!, `Project ${n}`])), leadsStuck: 2,
  prices: [{ project: "The Hillage", before: 20e6, after: 21e6 }, { project: "The Hillage", before: 40e6, after: 43.2e6 }, { project: "Hove", before: 7e6, after: 6.3e6 }, { project: "Same", before: 5, after: 5 }] });
assert.equal(big.items.length, MAX_ASKS);
assert.ok(big.items.some((item) => item.kind === "name") && big.items.some((item) => item.kind === "offer"));
assert.equal(big.message.split("\n").filter((line) => line.startsWith("- ") && !/^- (وكمان|لل)/.test(line)).length, MAX_CHANGES);
assert.match(big.message, /- وكمان \d+ خبر في الأدمن/);
assert.match(big.message, /- أسعار اتغيرت على الموقع: Hove \(نزول 10%\)، The Hillage \(زيادة من 5% لـ 8%\)\n/);
assert.ok(!big.message.includes("Same"));
assert.match(big.message, /⚠️ عميلين من الموقع لسه ما وصلوش الـ CRM/);
assert.ok(big.message.length < 2000, String(big.message.length));
for (const line of big.message.split("\n")) assert.ok(!/^(?:[-•\d.]+\s*)?[A-Za-z]/.test(line), line);

// ---------- his answers ----------
const open = [{ n: 1, kind: "offer" }, { n: 2, kind: "offer" }, { n: 3, kind: "units" }, { n: 4, kind: "name" }, { n: 5, kind: "project" }];
const read = (body: string) => parseAnswers(body, open);
for (const body of ["نفذ 1 3", "claude نفذ 1 3", "Claude نفّذ ١ و ٣", "نفذ 1,3", "نزل 1 و 3", "موافق على 1 و3", "1 و 3 نفذ"]) {
  assert.deepEqual(read(body), [{ n: 1, do: "run" }, { n: 3, do: "run" }], body);
}
assert.equal(read("نفذ الكل")?.length, 5);
assert.deepEqual(read("نفذ 1-3")?.map((answer) => answer.n), [1, 2, 3], "a range is every number in it");
assert.equal(read("نفذ 2-9"), null);
assert.deepEqual([numbersAsked("نفذ 7"), numbersAsked("لا 2"), numbersAsked("claude نفذ"), numbersAsked("7 شقق")], [[7], [2], [], []]);
assert.deepEqual(read("لا 2"), [{ n: 2, do: "skip" }]);
assert.deepEqual(read("2 لا"), [{ n: 2, do: "skip" }]);
assert.deepEqual(read("نفذ 1\nلا 2\n4 جديد\n5 تبع سراي"), [{ n: 1, do: "run" }, { n: 2, do: "skip" }, { n: 4, do: "assign", value: "جديد", sure: false }, { n: 5, do: "assign", value: "سراي", sure: true }]);
assert.deepEqual(read("5: ده تبع مشروع Taj City"), [{ n: 5, do: "assign", value: "Taj City", sure: true }]);
// Not answers: ordinary messages, a number that is not open, a name for a question that did not ask for one, AI commands.
for (const body of ["نفذ 9", "1 Sarai", "5 شقق في سراي بمقدم 5%", "4 فيلات للبيع", "claude نفذ", "claude ايه اخبار سراي", "3 شقق في سراي بمقدم 5%", "10% مقدم على 8 سنين", "نفذ 1 وبعدين ابعتلي الأسعار", "صباح الخير", "", "لا", "4", "عرض سراي 5% مقدم"]) {
  assert.equal(read(body), null, body);
}
assert.equal(parseAnswers("نفذ 1", []), null);
assert.ok(!looksLikeAnswer("claude نفذ"));
assert.ok(isNew("جديد") && isNew("مشروع جديد") && !isNew("New Giza") && isGeneral("كل المشاريع") && !isGeneral("كل يوم"));

const site = [
  { id: "a", name: "Sarai", slug: "sarai--madinet-masr" }, { id: "b", name: "Taj City", slug: "taj-city--madinet-masr" }, { id: "c", name: "Solay", slug: "solay" },
  { id: "d", name: "Mountain View iCity New Cairo", slug: "x" }, { id: "e", name: "Mountain View iCity October", slug: "y" }, { id: "f", name: "The 101", slug: "z" },
];
const arabic = { "sarai--madinet-masr": "كمبوند سراي مدينة مصر المستقبل سيتي — Sarai", "taj-city--madinet-masr": "كمبوند تاج سيتي مدينة مصر — Taj City" };
const named = (value: string) => projectsNamed(value, site, [{ alias: "MV October", project_id: "e" }], arabic).map((row) => row.id).join("");
assert.deepEqual(["sarai", "سراي", "كمبوند سراي", "تاج سيتي", "taj city", "101", "mv october", "icity october", "icity", "مدينة نصر", "s"].map(named), ["a", "a", "a", "b", "b", "f", "e", "e", "de", "", ""]);

// ---------- what the payment drawer wrote by itself ----------
{
  const filed = [{ read: 7, kind: "cash", project: "pp", name: "Rosail", line: "خصم الكاش 35% (كان 50%)" }, { read: 8, kind: "plan", project: "pq", name: "Ri8", line: "10% على 14 سنة" }];
  const row = (more: object) => ({ id: 1, message_date: new Date().toISOString(), project_id: "pp", project_name: "Rosail", developer: "KSH", update_type: "offer", headline_ar: "خصم كاش 35%", summary_ar: "", details: "x", valid_until: "", ...more });
  const out = buildMorning({ now: new Date(), since: new Date(Date.now() - 86_400_000).toISOString(), news: [row({}), row({ id: 2, project_id: "pq", project_name: "Ri8", update_type: "payment_plan", headline_ar: "نظام سداد جديد 10%" })], projects: new Map([["pp", "Rosail"], ["pq", "Ri8"]]), asked: new Set(), prices: [], leadsStuck: 0, filed, from: 30 } as never);
  assert.match(out.message, /\*كتبته لوحدي من رسايل المطورين\*\n- مشروع Rosail: خصم الكاش 35% \(كان 50%\)\n- مشروع Ri8: 10% على 14 سنة\nلو حاجة منهم مش مظبوطة قولي أرجعها\./);
  assert.ok(!/اللي اتغير|محتاج ردك/.test(out.message), "said once, and nothing is asked about it");
  assert.deepEqual(out.items.map((item) => [item.n, item.kind]), [[30, "filed"], [31, "filed"]]);
  const names = buildMorning({ now: new Date(), since: new Date(0).toISOString(), news: [row({ project_id: null, project_name: "Kay 90" }), row({ id: 3, project_id: null, project_name: "Needs project name", headline_ar: "خصم 100 ألف" })], projects: new Map(), asked: new Set(), prices: [], leadsStuck: 0, desk: { carry: [], meetings: [], waiting: [], missing: [] } } as never).message;
  assert.match(names, /Kay 90 \(KSH\) مش على الموقع\. أسأل المطور ده جديد ولا تبع مشروع؟/);
  assert.match(names, /«خصم 100 ألف» من غير اسم المشروع\. أسأل المطور؟/);
}
console.log("admin morning message and answers: ok");
