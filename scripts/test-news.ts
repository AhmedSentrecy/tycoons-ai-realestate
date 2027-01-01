// The sorter of the developers' news (server/wa-direct/news.ts). Run: node --import tsx scripts/test-news.ts
import assert from "node:assert/strict";
import { clean, endOf, judge, sortNews, startOf, undoNews, type Context, type NewsRow } from "../server/wa-direct/news.ts";
import { buildMorning } from "../server/wa-inbox/morning.ts";
type Json = Record<string, any>;

const now = new Date("2027-01-02T09:00:00Z");
let id = 0;
const news = (values: Partial<NewsRow>): NewsRow => ({ id: ++id, message_log_id: id, message_date: "2026-12-30T10:00:00Z", project_id: "p1", project_name: "Kazumi", developer: "Arabia", update_type: "offer", headline_ar: "", summary_ar: "", details: "", valid_until: "", ...values });
const fine = { state: "filed", held: [] as string[] };
const context = (row: NewsRow, more: Partial<Context> = {}): Context => ({ now, live: [], reads: new Map([[row.message_log_id, fine]]), priced: new Map(), undone: [], ...more });
const verdict = (values: Partial<NewsRow>, more: Partial<Context> = {}) => { const row = news(values); return judge(row, context(row, more)) as Json; };
const why = (values: Partial<NewsRow>, more: Partial<Context> = {}) => { const v = verdict(values, more); return v.why ? `${v.do}:${v.why}` : v.do; };

// ---------- the last day, from the words ----------
const end = (words: string, said = "2026-12-20") => endOf({ valid_until: "", headline_ar: words, summary_ar: "", details: "" }, said);
assert.equal(end("العروض تنتهي في 31/12"), "2026-12-31");
assert.equal(end("عرض لحد 31 ديسمبر"), "2026-12-31");
assert.equal(end("العرض ساري حتى نهاية ديسمبر"), "2026-12-31");
assert.equal(end("سبيكة ذهب هدية لحد نهاية الشهر"), "2026-12-31");
assert.equal(end("عرض سبتمبر وأكتوبر على Zomra East", "2026-12-17"), "2026-10-31", "an offer of two months ago is over, not ten months ahead");
assert.equal(end("عرض يناير: خصم 5%", "2026-12-28"), "2027-01-31");
assert.equal(end("عرض لحد 15 يناير", "2026-12-28"), "2027-01-15");
assert.equal(end("عروض المعرض لمدة 3 أيام"), "2026-12-23");
assert.equal(end("خصم 5% على خطة 10/90"), "", "a plan is not a date");
assert.equal(end("خصم 10% والتسليم في 2028"), "");
assert.equal(end("الاستلام بعد 3 سنين وخصم 5%"), "");
const start = (words: string, said = "2026-12-28") => startOf({ headline_ar: words, summary_ar: "", details: "" }, said);
assert.equal(start("زيادة أسعار اعتبارًا من 1 يناير 2027"), "2027-01-01");
assert.equal(start("أسعار البورج هتزيد ابتداءً من يناير 2027", "2026-12-13"), "2027-01-01");
assert.equal(start("أسعار The Pylon هتزيد أول السنة"), "2027-01-01");
assert.equal(start("prices increase effective Monday December 28th"), "2026-12-28");
assert.equal(start("زيادة أسعار قريبة"), "");

// Found by the review of 1 Jan 2027.
assert.equal(end("عرض لحد 15 يناير بعد تمديد العرض اللي كان لحد 31 ديسمبر", "2026-12-28"), "2027-01-15");
assert.equal(end("عرض نوفمبر: خصم 5%", "2026-11-10"), "2026-11-30");
assert.equal(end("valid until January 10, 2027"), "2027-01-10");
assert.equal(end("عرض لحد 30 يونيو"), "2027-06-30");
for (const plan of ["تقسيط حتى 8-10 سنوات", "خصم حتى 5-10 %", "خصم 5% على وحدات استلام آخر السنة", "خصم 5% والاستلام قبل 1/7"]) assert.equal(end(plan), "", plan);

// ---------- the words a visitor may read ----------
assert.equal(clean("عرض خصم 5% على Windora. المدة غير محددة في الرسالة.", 200), "عرض خصم 5% على Windora.");
assert.equal(clean("وحدات متشطبة بالكامل.} ", 200), "وحدات متشطبة بالكامل.");
assert.equal(clean("خصم الكاش 40%. الجراج هدية.", 200), "الجراج هدية.");
assert.equal(clean("Maintenance deposit is stated separately.", 200), "");

// ---------- what goes in by itself ----------
const launch = { update_type: "launch", headline_ar: "إطلاق جديد لمشروع كازومي راس سدر", summary_ar: "المشروع على 200 فدان وشاطئ 1260 متر. الأسعار تبدأ من 3,500,000 جنيه. المقدم 10% والتقسيط على 10 سنين." };
const put = verdict(launch);
assert.equal(put.do, "publish");
assert.equal(put.body, "المشروع على 200 فدان وشاطئ 1260 متر.", "no price and no plan stays under a launch");
assert.equal(put.shelf, "2027-01-29");
assert.equal(verdict({ headline_ar: "خصم 5% لفترة محدودة على شاليهات ويندورا" }).shelf, "2027-01-13", "a limited offer with no last day is soon taken off");
assert.equal(verdict({ headline_ar: "خصم 10% لحد 15 يناير" }).until, "2027-01-15");
assert.equal(why({ update_type: "other", headline_ar: "إنشاءات إيلورا تتخطى 40%" }), "fact");

// ---------- what never does ----------
assert.equal(why({ headline_ar: "خصم 5% على كل الوحدات", project_id: "" }), "ask:project");
assert.equal(why({ headline_ar: "خصم 20% لحد 31 ديسمبر" }), "close:ended");
assert.equal(why({ headline_ar: "خصم 20%", valid_until: "2026-12-31" }), "close:ended");
assert.equal(why({ headline_ar: "خصم 20%", message_date: "2026-12-01T10:00:00Z" }), "close:old");
assert.equal(why({ headline_ar: "خصم 5% لفترة محدودة", message_date: "2026-12-14T10:00:00Z" }), "close:old");
assert.equal(why({ headline_ar: "خصم كاش 50% لفترة محدودة" }), "wait:cash", "cash is for talk only");
assert.equal(why({ headline_ar: "عرض محدود: مقدم 5% وتقسيط 8 سنين" }), "wait:plan", "plans have one place");
assert.equal(why({ headline_ar: "خصم 5% على كل الوحدات" }, { reads: new Map() }), "wait:not_read_yet", "an offer waits for the drawer's two readings");
for (const held of ["second reading: Lost condition: offer is for unit G-38 only", "plan: project not sure: C-Yard", "cash: 1% is not in the words"]) {
  const row = news({ headline_ar: "خصم 5% على كل الوحدات" });
  assert.equal((judge(row, context(row, { reads: new Map([[row.message_log_id, { state: "held", held: [held] }]]) })) as Json).why, "payment_doubt", held);
}
{ const row = news({ headline_ar: "خصم 5% على كل الوحدات" }); assert.equal((judge(row, context(row, { reads: new Map([[row.message_log_id, { state: "error", held: [] }]]) })) as Json).do, "ask"); }
assert.equal(why({ headline_ar: "خصم 7% على الوحدات المذكورة فقط" }), "ask:one_unit");
assert.equal(why({ update_type: "launch", headline_ar: "إصدار جديد في نول يبدأ من 4.031 مليون" }), "ask:price_in_title");
assert.equal(why({ update_type: "launch", headline_ar: "إطلاق فيلات One Storey بمقدم 5%" }), "ask:words");
assert.equal(why({ update_type: "launch", headline_ar: "إنهاء خصم 5% على مشروع THE PYLON" }), "ask:stopped");
assert.equal(why({ update_type: "other", headline_ar: "مشروع تلالا متوقف حالياً", details: "Talala is currently on hold." }), "ask:stopped");
assert.equal(why({ ...launch, message_date: "2026-12-15T10:00:00Z" }), "close:old", "a launch of three weeks ago is not new");

// A condition, a cash number, a broker's share, a phone or a day that could not be read: he is asked.
assert.equal(verdict({ headline_ar: "خصم يصل إلى 30% على وحدات D.O.S.E لفترة محدودة", summary_ar: "خصم يصل إلى 30% على خطة الـ5 سنين مع مقدم 10% ومفيش تاريخ انتهاء مذكور." }).body, "خصم يصل إلى 30% على خطة الـ5 سنين مع مقدم 10%.");
assert.equal(why({ headline_ar: "خصم 35% على وحدات كازومي", summary_ar: "خصم 35% لمن يدفع كاش فقط." }), "ask:cash_words");
assert.equal(why({ headline_ar: "خصومات تصل لـ45% على خطط كازومي", summary_ar: "خصم 20% على 7 سنين. الدفع كاش بخصم يصل لـ45%." }), "ask:cash_words");
assert.equal(why({ headline_ar: "خصم 35% على وحدات كازومي", summary_ar: "بشرط سداد كامل المبلغ." }), "ask:cash_words");
assert.equal(why({ headline_ar: "خصم 10% للعميل وعمولة 5% للبروكر" }), "ask:words");
assert.equal(verdict({ headline_ar: "خصم 10% على كازومي", summary_ar: "العرض على كل المراحل. للحجز كلم محمد 01001234567." }).body, "العرض على كل المراحل.");
assert.equal(why({ update_type: "launch", headline_ar: "طرح كازومي Sold Out خلال ساعتين" }), "ask:sold");
for (const day of ["وآخر يوم بكرة", "لحد يوم الخميس", "لمدة 48 ساعة", "ينتهي غداً"]) assert.equal(why({ headline_ar: `خصم 10% على كل الوحدات ${day}` }), "ask:last_day", day);
assert.equal(why({ headline_ar: "خصم 10% على كل الوحدات", message_date: "" }), "ask:no_date");

assert.equal(why({ headline_ar: "خصم 10% على الفيلات بمقدم 5%" }), "publish", "villas are not thousands");

// ---------- beside what is on the page ----------
const live = (title_ar: string, more: Json = {}) => ({ id: 9, project_id: "p1", kind: "offer", title_ar, body_ar: "", valid_until: "", at: "2026-12-10T10:00:00Z", manual: false, ...more });
assert.deepEqual(verdict({ headline_ar: "خصم 10% على كل الوحدات" }, { live: [live("خصم 5% على كل الوحدات")] }).replaces, [9], "the newest wins");
assert.deepEqual(verdict({ headline_ar: "كاش باك 100 ألف" }, { live: [live("خصم 5% على كل الوحدات")] }).replaces, [], "a cashback does not hide a discount");
assert.equal(why({ headline_ar: "خصم 5% على وحدات كازومي" }, { live: [live("خصم 5% على كل الوحدات")] }), "close:same");
assert.equal(why({ headline_ar: "خصم 10% على كل الوحدات" }, { live: [live("خصم 5%", { at: "2027-01-01T10:00:00Z" })] }), "close:older");
assert.equal(why({ headline_ar: "خصم 10% على كل الوحدات" }, { live: [live("خصم 5%", { manual: true })] }), "ask:by_hand");
assert.equal(why({ headline_ar: "خصم 10% على كل الوحدات" }, { live: [live("خصم 5%", { project_id: "p2", manual: true })] }), "publish");

assert.equal(verdict({ headline_ar: "خصم 5% على كل الوحدات لحد 20 يناير" }, { live: [live("خصم 5% على كل الوحدات لحد 20 يناير", { valid_until: "2027-01-10" })] }).until, "2027-01-20", "a new last day reaches the page");
assert.equal(why({ headline_ar: "كلوب هاوس مجاني" }, { live: [live("جراج مجاني لكل وحدة")] }), "publish", "two gifts are two offers");
assert.equal(why({ update_type: "launch", headline_ar: "إنهاء خصم 5% على كازومي", valid_until: "2026-12-28" }, { live: [live("خصم 5% على كل الوحدات")] }), "ask:stopped", "the end of an offer that is still on the page");
assert.equal(why({ headline_ar: "خصم 5% على كل الوحدات" }, { undone: [{ project_id: "p1", line: "عرض: خصم 5% على كل الوحدات" }] }), "ask:taken_back");

// ---------- prices went up ----------
const raise = { update_type: "price_change", headline_ar: "زيادة أسعار من 1 يناير 2027" };
assert.equal(why(raise), "prices");
assert.equal(why({ ...raise, project_id: "" }), "prices", "all of a developer's projects");
assert.equal(why(raise, { priced: new Map([["p1", "2027-01-02T08:00:00Z"]]) }), "close:same", "the new list came");
assert.equal(why({ ...raise, headline_ar: "زيادة أسعار من 1 فبراير 2027" }), "wait:not_yet");
assert.equal(why({ update_type: "price_change", headline_ar: "أسعار IL Mondo تبدأ من 2.8 مليون" }), "ask:other", "a price is not a raise");

// ---------- the run, on tables in memory ----------
function world(tables: Json) {
  let next = 1000;
  const from = (name: string) => {
    const list: Json[] = (tables[name] ??= []), tests: ((row: Json) => boolean)[] = [];
    const sort: [string, boolean][] = []; let act = "select", values: any, range: [number, number] | null = null, max = Infinity;
    const q: any = {
      select: () => q, update: (v: Json) => (act = "update", values = v, q), insert: (v: Json) => (act = "insert", values = v, q), delete: () => (act = "delete", q),
      eq: (k: string, v: any) => (tests.push((r) => r[k] === v), q), neq: (k: string, v: any) => (tests.push((r) => r[k] !== v), q), in: (k: string, v: any[]) => (tests.push((r) => v.includes(r[k])), q),
      is: (k: string, v: any) => (tests.push((r) => (r[k] ?? null) === v), q), not: (k: string, _: string, v: any) => (tests.push((r) => (r[k] ?? null) !== v), q),
      lt: (k: string, v: any) => (tests.push((r) => r[k] != null && r[k] < v), q), gte: (k: string, v: any) => (tests.push((r) => r[k] != null && r[k] >= v), q),
      order: (k: string, o: Json = {}) => (sort.push([k, o.ascending !== false]), q), range: (a: number, b: number) => (range = [a, b], q), limit: (n: number) => (max = n, q),
      maybeSingle: async () => { const { data } = await run(); return { data: (data as Json[])[0] ?? null, error: null }; },
      then: (ok: any, no: any) => run().then(ok, no),
    };
    const run = async () => {
      if (act === "insert") {
        const added = (Array.isArray(values) ? values : [values]).map((v) => ({ id: ++next, created_at: now.toISOString(), ...(name === "project_offers" ? { active: true } : {}), ...v }));
        if (name === "project_offers" && tables.broken) return { data: null, error: { message: "no" } };
        list.push(...added);
        return { data: structuredClone(added), error: null };
      }
      let hit = list.filter((row) => tests.every((test) => test(row)));
      if (act === "update") {
        for (const row of hit) {
          // The table's own trigger.
          if (name === "wa_project_updates" && values.status === "applied") (tables.sales_facts ??= []).push({ id: ++next, update_id: row.id, status: "active" });
          Object.assign(row, values);
        }
      }
      if (act === "delete") tables[name] = list.filter((row) => !hit.includes(row));
      for (const [k, up] of [...sort].reverse()) hit = [...hit].sort((a, b) => (a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (up ? 1 : -1));
      if (range) hit = hit.slice(range[0], range[1] + 1);
      return { data: structuredClone(hit.slice(0, max)), error: null };
    };
    return q;
  };
  return { from };
}
const waiting = (values: Partial<NewsRow>) => ({ ...news(values), status: "pending" });
{
  const tables: Json = {
    projects: [{ id: "p1", name: "Kazumi" }, { id: "p2", name: "Sarai" }, { id: "p3", name: "Aljar" }],
    wa_project_updates: [
      waiting(launch),
      waiting({ project_id: "p2", headline_ar: "خصم 10% على كل الوحدات", message_log_id: 500 }),
      waiting({ project_id: "p2", headline_ar: "خصم 8% على كل الوحدات", message_log_id: 500, message_date: "2026-12-28T10:00:00Z" }),
      waiting({ project_id: "p2", headline_ar: "خصم 20% لحد 31 ديسمبر", message_log_id: 500 }),
      waiting({ project_id: "p2", headline_ar: "خصم كاش 30%", message_log_id: 500 }),
      waiting({ ...raise, project_id: "", message_log_id: 600, project_name: "Needs project name" }),
      waiting({ ...raise, project_id: "p3", message_log_id: 601 }),
    ],
    wa_payment_reads: [{ message_log_id: 500, state: "filed", held: [] }],
    project_offers: [{ id: 9, project_id: "p2", kind: "offer", title_ar: "خصم 5% على كل الوحدات", active: true, created_at: "2026-12-10T10:00:00Z", update_id: 77, valid_until: null }],
    sales_facts: [{ id: 1, update_id: 77, status: "active" }],
    wa_message_log: [{ id: 600, group_id: "g1@g.us", group_name: "MNHD" }, { id: 601, group_id: "g2@g.us", group_name: "Aljar TAI" }],
    units: [{ project_id: "p3", last_updated_at: "2026-12-20T10:00:00Z" }], wa_review_items: [], wa_news_log: [],
  };
  const db = world(tables) as any, sent: string[] = [];
  const desk = { db, mode: "on", home: "h@g.us", now, send: async (to: string) => (sent.push(to), "x") };
  assert.deepEqual(await sortNews({ desk, mode: "off" }), {}, "off = nothing is touched");
  assert.ok(tables.wa_project_updates.every((row: Json) => row.status === "pending"));
  const did = await sortNews({ desk, mode: "on" });
  assert.deepEqual(did, { published: 2, closed: 1, asked: 2 });
  assert.deepEqual(tables.project_offers.filter((row: Json) => row.active).map((row: Json) => row.title_ar).sort(), ["إطلاق جديد لمشروع كازومي راس سدر", "خصم 10% على كل الوحدات"].sort());
  assert.equal(tables.sales_facts.find((row: Json) => row.update_id === 77).status, "expired", "Sara stops saying what was replaced");
  assert.deepEqual(tables.wa_review_items.map((row: Json) => row.kind), ["ask", "ask"]);
  assert.ok(!tables.wa_review_items[0].args._text.includes("{project}") && tables.wa_review_items[0].args._group === "g1@g.us");
  assert.ok(tables.wa_review_items[1].args._text.includes("Aljar"));
  assert.equal(sent.length, 0, "nothing goes to a developer by itself");
  assert.deepEqual(await sortNews({ desk, mode: "on" }), { closed: 1 }, "the older 8% goes only once the 10% is really there");
  assert.equal(tables.wa_project_updates.filter((row: Json) => row.status === "pending").length, 1, "only the cash discount waits, for its own drawer");
  assert.deepEqual(await sortNews({ desk, mode: "on" }), {}, "a third run does nothing");

  // The morning message tells him, and "رجّعها" takes it back.
  const mine = tables.wa_news_log.find((row: Json) => row.project_id === "p2");
  const told = buildMorning({ now, since: "2027-01-01T08:00:00Z", news: [], projects: new Map([["p2", "Sarai"]]), asked: new Set(), prices: [], leadsStuck: 0, needs: new Set(), filed: [{ read: mine.id, kind: "news", project: "p2", name: "Sarai", line: mine.line }] });
  assert.match(told.message, /كتبته لوحدي من رسايل المطورين\*\n- مشروع Sarai: عرض: خصم 10% على كل الوحدات/);
  assert.equal(told.items[0].kind, "filed");
  assert.match(await undoNews(db, mine.id, "Sarai"), /رجعت اللي كان قبله/);
  assert.equal(tables.project_offers.find((row: Json) => row.id === 9).active, true);
  assert.equal(tables.project_offers.find((row: Json) => row.id === mine.offer_id).active, false);
  assert.equal(tables.sales_facts.find((row: Json) => row.update_id === 77).status, "active");
  assert.match(await undoNews(db, mine.id, "Sarai"), /اترجع قبل كده/);

  // The developer sends the same offer again: he took it back, so he is asked.
  tables.wa_project_updates.push(waiting({ project_id: "p2", headline_ar: "خصم 10% على كل الوحدات", message_log_id: 500, message_date: "2027-01-02T08:00:00Z" }));
  assert.deepEqual(await sortNews({ desk, mode: "on" }), {});
  assert.equal(tables.wa_project_updates.at(-1).status, "pending");

  // A month later nobody said it again: the launch leaves the site.
  assert.deepEqual(await sortNews({ desk: { ...desk, now: new Date("2027-02-05T09:00:00Z") }, mode: "on" }).then((done) => ({ retired: done.retired })), { retired: 1 });
}
{
  // The site refuses the offer: the news goes back to waiting, nothing is lost.
  const tables: Json = { broken: true, projects: [{ id: "p1", name: "Kazumi" }], wa_project_updates: [waiting(launch)], wa_news_log: [], project_offers: [] };
  assert.deepEqual(await sortNews({ desk: { db: world(tables) as any, mode: "on", home: "", now, send: async () => "" }, mode: "on" }), { error: 1 });
  assert.equal(tables.wa_project_updates[0].status, "pending");
}
{
  // Never more than three questions about prices at once.
  const many = [1, 2, 3, 4, 5].map((n) => waiting({ ...raise, project_id: `q${n}`, message_log_id: 700 + n }));
  const tables: Json = { projects: many.map((row) => ({ id: row.project_id, name: `P ${row.project_id}` })), wa_project_updates: many, wa_news_log: [], wa_review_items: [], wa_message_log: many.map((row) => ({ id: row.message_log_id, group_id: `g${row.message_log_id}@g.us`, group_name: "G" })) };
  const deps = { desk: { db: world(tables) as any, mode: "on", home: "", now, send: async () => "" }, mode: "on" };
  assert.deepEqual(await sortNews(deps), { asked: 3 });
  assert.deepEqual(await sortNews(deps), {});
  assert.equal(tables.wa_project_updates.filter((row: Json) => row.status === "pending").length, 2, "the other two wait for their turn");
}
// With the sorter on, he is asked only about what it was not sure of.
{
  const row = { ...news({ headline_ar: "خصم 5% على كل الوحدات" }), id: 1 };
  const base = { now, since: "2027-01-01T08:00:00Z", news: [row], projects: new Map([["p1", "Kazumi"]]), asked: new Set<string>(), prices: [], leadsStuck: 0 };
  assert.equal(buildMorning(base).items.length, 1);
  assert.equal(buildMorning({ ...base, needs: new Set() }).items.length, 0);
  assert.equal(buildMorning({ ...base, needs: new Set([1]) }).items.length, 1);
}
console.log("news: ok");
