// The Admin's desk: dates, invitations, questions to developers (server/wa-direct/when.ts, desk.ts).
// Run: node --import tsx scripts/test-admin-desk.ts
import { arabicDelivery } from "../src/lib/searchDisplay.ts";
import assert from "node:assert/strict";
import { looksLikeAnswer, parseAnswers } from "../server/wa-direct/answers.ts";
import { checkUnderstood, placeValue, talkPrompt } from "../server/wa-direct/understand.ts";
import { checkReading, earliestFirst, isOneDelivery, sayDelivery } from "../server/wa-direct/delivery.ts";
import { fill, inviteIn, inviteTitle, learn, nextNumber, quotedId, wantsAsk, willTell } from "../server/wa-direct/desk.ts";
import { afterWorkMinutes, isPast, parseWhen, sayWhen } from "../server/wa-direct/when.ts";

const now = new Date("2026-12-25T20:00:00Z"); // Friday 25 December, 10 pm in Cairo
const at = (value: string, when = now) => { const found = parseWhen(value, when); return found ? `${found.date} ${found.time}`.trim() : null; };
for (const [value, want] of [
  ["الخميس 4 العصر", "2026-12-31 16:00"], ["الخميس الساعة 4", "2026-12-31 16:00"], ["بكرة 12 الضهر", "2026-12-26 12:00"], ["بعد بكره الساعة ٥:٣٠", "2026-12-27 17:30"],
  ["النهارده 11 بالليل", "2026-12-25 23:00"], ["السبت 10 الصبح", "2026-12-26 10:00"], ["الجمعة", "2026-12-25"], ["الجمعة الجاية", "2027-01-01"], ["31/12 الساعة 7", "2026-12-31 19:00"], ["3 يناير", "2027-01-03"],
  ["📅 الخميس 31 ديسمبر ⏰ بداية الاحتفال من الساعة 7:00 مساءً", "2026-12-31 19:00"], ["الثلاثاء 29 ديسمبر 2026 يبدأ الاستقبال من الساعة 12 ظهرًا", "2026-12-29 12:00"],
  ["📌 Saturday | 12:00 PM", "2026-12-26 12:00"], ["next Thursday   31/12/2026 AT 5 PM ⏰", "2026-12-31 17:00"], ["26 NOVEMBER 🕚 Starting at 11:00 AM", "2026-11-26 11:00"], ["الاتنين 9 ص", "2026-12-28 09:00"], ["الأحد 1 م", "2026-12-27 13:00"],
  ["📌 Saturday | 12:00 PM ... متواجدة بكرة في السايت", "2026-12-26 12:00"], ["مساحة 90 م يوم السبت 7 م", "2026-12-26 19:00"], ["التلاتين وحدة الأولى", null],
  ["مقدم 10% وتقسيط 8 سنين", null], ["Cash only 14.7", null], ["كل واحد وليه سعره", null], ["4-5 غرف", null], ["", null], ["24/7", null],
] as [string, string | null][]) assert.equal(at(value), want, value);
assert.equal(sayWhen({ date: "2026-12-31", time: "19:00" }), "الخميس 31 ديسمبر الساعة 7 بالليل");
assert.equal(sayWhen({ date: "2026-12-29", time: "" }), "التلات 29 ديسمبر");
assert.ok(isPast({ date: "2026-12-25", time: "12:00" }, now) && !isPast({ date: "2026-12-25", time: "" }, now) && !isPast({ date: "2026-12-26", time: "09:00" }, now));
// Two working hours: inside the day, across the evening, from the night.
const later = (value: string) => afterWorkMinutes(new Date(value), 120).toISOString();
assert.equal(later("2026-12-25T10:00:00Z"), "2026-12-25T12:00:00.000Z");
assert.equal(later("2026-12-25T17:00:00Z"), "2026-12-26T09:00:00.000Z");
assert.equal(later("2026-12-25T23:00:00Z"), "2026-12-26T10:00:00.000Z");

// ---------- invitations (the wording of real groups, Nov and Dec 2026) ----------
const day = (iso: string) => new Date(`${iso}T08:00:00Z`);
const invited = (body: string, when: string) => { const found = inviteIn(body, day(when)); return found ? `${found.date} ${found.time}`.trim() : null; };
const pylon = "تتشرف دبي مصر بدعوتكم لحضور فعاليات تسكين مشروع THE PYLON بالعاصمة الإدارية الجديدة.\n\n🗓 الثلاثاء 22 ديسمبر 2026\n📍 فندق تريومف\n🕛 يبدأ الاستقبال من الساعة 12 ظهرًا";
assert.equal(invited(pylon, "2026-12-21"), "2026-12-22 12:00");
assert.equal(invited(pylon, "2026-12-23"), null, "passed");
assert.equal(inviteTitle(pylon), "تتشرف دبي مصر بدعوتكم لحضور فعاليات تسكين مشروع THE PYLON بالعاصمة الإدارية الجديدة");
assert.equal(invited("شركاء نجاحنا ❤️\n\nحابين نحتفل معاكم بليلة رأس السنة في Rock Gold\n📅 الخميس 31 ديسمبر\n⏰ بداية الاحتفال من الساعة 7:00 مساءً\n🎟️ سجّل حضورك من خلال اللينك\nhttps://example.com/x", "2026-12-21"), "2026-12-31 19:00");
assert.equal(invited("*LASIRENA EVENT*\n🔥 EXTRA 2% DISCOUNT 🔥\n📅 26 NOVEMBER\n🤍 مستنيينكم في:\n📍 Sky Resort\n🕚 Starting at 11:00 AM", "2026-11-24"), "2026-11-26 11:00");
assert.equal(invited("مساء الخير يا شباب \nهنستناكم يوم الخميس الجاى ١٢/١١ فى مشروعنا Chillout park\nhttps://maps.app.goo.gl/x", "2026-11-10"), "2026-11-12");
assert.equal(invited("Dear partners, you are invited to our brokers event for the new project, Sunday 27 December at 5 pm", "2026-12-25"), "2026-12-27 17:00");
assert.equal(invited("عندنا اورينتيشن للمشروع الجديد يوم الاتنين الساعة 3 في المقر", "2026-12-25"), "2026-12-28 15:00");
for (const body of [
  "Hello i’m available today for any meeting,zoom,request Feel free to contact me anytime", "انا موجود في مكتب العلمين لو حد عنده meeting او site visit يكلمني النهارده",
  "مساء الخير يا شباب \n\nاحنا شغالين النهارده وبكرة عادي جدًا، ومستنيينكم في المكتب تستقبلوا عملائكم.", "The MarQ Gardens Twin House Delivery 6 months BUA 220 meter Cash only 14.7 For Site Visits call me",
  "Mega Launch Event Coming Soon! Brokers, secure your spots early", "خصم 5% لحد 31 ديسمبر على كل الوحدات بمقدم 10%", "استلام 2030-06-30 ومستنيينكم",
  // Found by the review: offers, thanks and clients are not invitations.
  "عرض الايفنت ساري لغاية 31/12 على كل وحدات المشروع بمقدم 5%", "Event prices valid till 31/12/2026 for all units", "We are launching event offer: 5% DP till Thursday",
  "شكرا لحضوركم الايفنت امبارح، التسليم 1/1/2027", "لتأكيد حضور العميل يوم السبت 5/12 ابعت بياناته", "ياريت اللي حضر الايفنت يبعتلي اسمه النهاردة", "🔥 LIVE NOW | THE PYLON LAUNCH EVENT 🔥 النهارده من قلب الحدث",
]) assert.equal(invited(body, "2026-12-01"), null, body);
assert.deepEqual(["Mary Saad", "أحمد بدر", "Sales Team", ""].map(willTell), ["هبلغ أحمد وأرد عليكي", "هبلغ أحمد وأرد عليك", "هبلغ أحمد وأرد على حضرتك", "هبلغ أحمد وأرد على حضرتك"]);

// ---------- the questions ----------
assert.equal(fill("{greeting}، ممكن ميعاد استلام {project}؟", { project: "Scene 7" }, new Date("2026-12-26T08:00:00Z")), "صباح الخير، ممكن ميعاد استلام Scene 7؟");
assert.equal(learn("Masa2 el fol, scene 7 delivery emta?", { project: "Scene 7" }), "Masa2 el fol, {project} delivery emta?");
assert.equal(learn("emta el delivery?", { project: "Scene 7" }), "");
assert.ok(wantsAsk("اسأل") && wantsAsk("اسال المطور") && !wantsAsk("Sarai"));
assert.equal(quotedId({ replyTo: { id: "3EB0AA" } }), "3EB0AA");
assert.equal(quotedId({ replyTo: { id: "true_1203@g.us_3EB0AA_2010@c.us" } }), "3EB0AA");
assert.equal(quotedId({}), "");

// ---------- his answers to them ----------
const open = [{ n: 1, kind: "offer" }, { n: 2, kind: "name" }, { n: 3, kind: "ask" }, { n: 4, kind: "meet" }, { n: 5, kind: "missing" }];
const read = (body: string, items = open) => parseAnswers(body, items);
assert.deepEqual(read("ابعت 3"), [{ n: 3, do: "run" }]);
assert.deepEqual(read("ابعت"), [{ n: 3, do: "run" }], "one draft waits: no number needed");
assert.deepEqual(read("ابعت 3\nنفذ 1"), [{ n: 1, do: "run" }, { n: 3, do: "run" }], "a second line is another answer, never words for the developer");
for (const body of ["ابعت: صور المشروع للعميل", "ابعت\nصور المشروع", "claude ابعت: صور", "ابعت صور سراي"]) assert.equal(read(body), null, body);
assert.equal(nextNumber([{ n: 4, status: "done" }, { n: 5, status: "open" }]), 6);
assert.equal(nextNumber([{ n: 61, status: "done" }, { n: 1, status: "open" }]), 2);
assert.equal(nextNumber([]), 1);
assert.equal(read("ابعت", [...open, { n: 6, kind: "ask" }]), null, "two wait: which one?");
assert.deepEqual(read("ابعت 3: Masa2 el fol ya gama3a.\nScene 7 delivery emta?  10% ولا ٥%؟"), [{ n: 3, do: "say", value: "Masa2 el fol ya gama3a.\nScene 7 delivery emta?  10% ولا ٥%؟" }], "word for word");
assert.equal(read("ابعت 1"), null);
assert.equal(read("ابعت الأسعار لجروب سراي"), null);
assert.equal(read("3 Masa2 el fol"), null, "words for a developer always start with ابعت");
assert.deepEqual(read("4 الخميس 4 العصر"), [{ n: 4, do: "assign", value: "الخميس 4 العصر", sure: false }]);
assert.deepEqual(read("4 يوم الأحد الجاي الساعة ٥:٣٠ مساءً")?.length, 1);
for (const body of ["4 وحدات في سراي", "4 مش هقدر الخميس", "4 السبت اللي فات", "4 كلمهم الخميس", "4 الساعة 5"]) assert.equal(read(body), null, body);
assert.deepEqual(read("2 اسأل المطور\n5 اسأل"), [{ n: 2, do: "assign", value: "اسأل المطور", sure: false }, { n: 5, do: "assign", value: "اسأل", sure: false }]);
assert.deepEqual(read("نفذ الكل")?.map((answer) => answer.n), [1, 2], "all never speaks to a developer");
assert.deepEqual(read("لا الكل")?.length, 5);
// Either way round (26 Dec 2026: he wrote "اسأل ١٦" and got silence).
for (const [body, n, value] of [["اسأل ٥", 5, "اسأل"], ["اسال المطور 5", 5, "اسال المطور"], ["اسأل عن 2", 2, "اسأل"], ["اسأل رقم ٥", 5, "اسأل"], ["جديد 2", 2, "جديد"]] as [string, number, string][]) {
  assert.ok(looksLikeAnswer(body), body);
  assert.deepEqual(read(body), [{ n, do: "assign", value, sure: false }], body);
}
assert.deepEqual([read("3 ابعت"), read("وافق 1")], [[{ n: 3, do: "run" }], [{ n: 1, do: "run" }]]);
assert.equal(read("اسأل 9"), null);

// ---------- what Claude read, held to the list ----------
const questions = [{ n: 11, kind: "offer", label: "طرح جديد في Wadi Yemm" }, { n: 14, kind: "project", label: "«مدينة مصر: خصم»" }, { n: 15, kind: "name", label: "Kay 90" }, { n: 16, kind: "missing", label: "Scene 7" }, { n: 17, kind: "ask", label: "رسالة", draft: "ممكن الميعاد؟" }, { n: 18, kind: "meet", label: "ميعاد" }];
const act = (actions: unknown[], more = {}) => checkUnderstood({ kind: "actions", sure: true, confirms_plan: false, reply: "", actions, ...more }, questions);
assert.deepEqual(act([{ n: 11, do: "publish", value: "" }, { n: 15, do: "drop", value: "" }]).answers, [{ n: 11, do: "run" }, { n: 15, do: "skip" }]);
assert.deepEqual(act([{ n: 16, do: "ask_developer", value: "Masa2 el kheir, el estelam emta?" }]).answers, [{ n: 16, do: "draft", value: "Masa2 el kheir, el estelam emta?" }]);
assert.deepEqual(act([{ n: 16, do: "ask_developer", value: "" }]).answers, [{ n: 16, do: "assign", value: "اسأل", sure: true }]);
assert.deepEqual(act([{ n: 17, do: "rewrite_draft", value: "كلام تاني" }]).answers, [{ n: 17, do: "draft", value: "كلام تاني" }]);
assert.deepEqual(act([{ n: 18, do: "attend", value: "2026-12-31 16:00" }]).answers, [{ n: 18, do: "assign", value: "2026-12-31 16:00", sure: true }]);
assert.equal(at("2026-12-31 16:00"), "2026-12-31 16:00");
// Nothing is done when the reading is unsure, names a question that is not open, does not fit it, or says two things about one draft.
for (const bad of [
  act([{ n: 11, do: "publish", value: "" }], { sure: false }), act([{ n: 99, do: "publish", value: "" }]), act([{ n: 16, do: "publish", value: "" }]), act([{ n: 16, do: "send_draft", value: "" }]),
  act([{ n: 17, do: "rewrite_draft", value: "كلام" }, { n: 17, do: "send_draft", value: "" }]), act([{ n: 11, do: "publish", value: "" }, { n: 12, do: "publish", value: "" }]), act([{ n: 18, do: "attend", value: "الخميس" }]),
  act([{ n: 17, do: "rewrite_draft", value: "" }]), act([]), act([{ n: 11, do: "delete_everything", value: "" }]),
]) { assert.deepEqual(bad.answers, []); assert.ok(bad.reply.length > 5); }
const waiting = [...questions, { n: 19, kind: "fill", label: "ميعاد استلام" }, { n: 20, kind: "filled", label: "اتكتب" }];
const fills = (n: number, value: string) => checkUnderstood({ kind: "actions", sure: true, actions: [{ n, do: "write_delivery", value }] }, waiting).answers;
assert.deepEqual([fills(20, "3 years"), fills(19, "2 years"), fills(16, "December 2027")], [[{ n: 20, do: "deliver", value: "3 years" }], [{ n: 19, do: "deliver", value: "2 years" }], [{ n: 16, do: "deliver", value: "December 2027" }]]);
assert.deepEqual([fills(16, ""), fills(19, ""), fills(11, "2 years")], [[], [], []], "no date without one, and never on an offer");
assert.match(talkPrompt({ now: "x", open: [{ n: 19, kind: "fill", label: "ميعاد", asked: 3 }], past: [], pendingPlan: false, quoted: "", body: "اه", attachment: "" }), /JUST ASKED, 3 min ago/);

// ---------- a developer's answer about delivery, held to the units that wait ----------
for (const good of ["2 years", "1 year", "2.5 years", "December 2027", "12/2027", "2028", "Ready to move", "Q4 2027", "2029-06-30"]) assert.ok(isOneDelivery(good), good);
for (const bad of ["1 year or 2 years", "10%", "soon", "", "الدوبلكس سنتين والباقي سنة", "10 years installments"]) assert.ok(!isOneDelivery(bad), bad);
const flats = [{ id: 70, unit_type: "Apartment", area_sqm: 124 }, { id: 71, unit_type: "Apartment", area_sqm: 149 }, { id: 72, unit_type: "Duplex", area_sqm: 303 }];
const dates = (parts: unknown[]) => checkReading({ outcome: "dates", parts, question: "", says: "" }, flats);
assert.deepEqual(dates([{ delivery: "2 years", units: [1, 2, 3] }]).parts, [{ delivery: "2 years", ids: [70, 71, 72] }]);
for (const wrong of [[{ delivery: "2 years", units: [4] }], [{ delivery: "2 years", units: [1] }, { delivery: "1 year", units: [1] }], [{ delivery: "soon", units: [1] }], [{ delivery: "2 years", units: [] }], []]) assert.equal(dates(wrong).outcome, "unread");
assert.equal(checkReading({ outcome: "unclear", question: "" }, flats).outcome, "unread");
// Two dates and not which unit: the earliest first, and both stay written (his rule, 26 Dec 2026).
const now26 = new Date("2026-12-26T10:00:00Z");
const mixed = (list: string[]) => checkReading({ outcome: "mixed", dates: list, parts: [], question: "", says: "" }, flats, now26).parts[0]?.delivery ?? "";
assert.deepEqual([mixed(["2 years", "1 year"]), mixed(["1 year", "1 year"]), mixed(["December 2028", "June 2028", "2027"]), mixed(["2 years", "Ready to move"]), mixed(["2 years", "6 months"]), mixed(["1 year", "soon"]), mixed([])],
  ["1 year or 2 years", "1 year", "2027, June 2028 or December 2028", "Ready to move or 2 years", "6 months or 2 years", "", ""]);
assert.equal(earliestFirst(["2 years", "12/2027"], now26), "12/2027 or 2 years");
assert.equal(arabicDelivery("1 year or 2 years"), "استلام خلال سنة", "the site's cards read the first one");
assert.deepEqual([sayDelivery("1 year or 2 years"), sayDelivery("December 2027"), sayDelivery("Ready to move")], ["سنة أو سنتين", "ديسمبر 2027", "فوري"]);
assert.deepEqual([placeValue({ decision: "project", project: "Sarai" }, "name"), placeValue({ decision: "new" }, "name"), placeValue({ decision: "new" }, "project"), placeValue({ decision: "general" }, "project"), placeValue({ decision: "unclear", project: "Sarai" }, "name")], ["Sarai", "جديد", "", "كل المشاريع", ""]);
assert.deepEqual(parseAnswers("لا الكل", [{ n: 20, kind: "filled" }, { n: 11, kind: "offer" }]), [{ n: 11, do: "skip" }], "what she wrote is never undone by all");

assert.throws(() => checkUnderstood({ kind: "x" }, questions));
assert.equal(checkUnderstood({ kind: "chat", reply: "أنهي واحدة؟</br>" }, questions).reply, "أنهي واحدة؟");
assert.equal(checkUnderstood({ kind: "chat", confirms_plan: true, reply: "أهلا" }, questions).confirmsPlan, false);
assert.match(talkPrompt({ now: "x", open: questions, past: [], pendingPlan: false, quoted: "", body: "ابعت", attachment: "" }), /#17 \[ask\] رسالة\n   DRAFT he was shown: «ممكن الميعاد؟»/);
console.log("admin desk: ok");
