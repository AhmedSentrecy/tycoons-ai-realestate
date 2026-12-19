"use strict";

// The unit's CONFIRMED payment from the one window (Supabase unit_payment_now, 17 Dec 2026): the base plan and, beside it
// and never mixed with it, the offer that is running today with its last day. Written once in project_payment_plans and
// read by every channel. This file only formats what the window returned, for the server-rendered unit page and the React
// one; with nothing confirmed for the unit every function returns "" / [] and the page is exactly what it was.

const clean = (value, max = 600) => String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, max);
const cairoDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(now);
const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const number = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

// Do not shorten an amount by slicing the answer. In a staged schedule
// a monthly figure without its annual amount is unsafe even when the source
// marked the whole plan as confirmed. Only the source can supply that amount.
function completePlan(item) {
  if (typeof item?.spoken !== "string") return false;
  const line = item.spoken.replace(/\s+/g, " ").trim();
  if (!line || line.length > 600) return false;
  if (!(item.stages?.big_payments > 0) || !/شهر[يى]|في الشهر|monthly|per month/i.test(line)) return true;
  return /(?:كل سن[ةه]|سنوي[ةهًا]*|annual(?:ly)?|yearly|per year)[^٠-٩0-9،,.;]{0,30}[0-9٠-٩]/i.test(line);
}

function validDay(text) {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const n = Date.parse(text);
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === text;
}

/** Only what a page may show: no ids, notes or sources. null when nothing is confirmed. */
function publicWindow(raw) {
  if (!raw || typeof raw !== "object" || raw.price_settled === false || raw.phase_unknown === true) return null;
  const plan = (item) => ({
    method: item.method === "cash" ? "cash" : "installments",
    years: number(item.years),
    discount_pct: number(item.discount_pct),
    down_payment_pct: number(item.down_payment_pct),
    text: clean(item.spoken),
    ...(item.evidence ? { evidence: { source_type: item.evidence.source_type, source_date: item.evidence.source_date,
      confirmed_at: item.evidence.confirmed_at, ...(item.evidence.valid_from ? { valid_from: item.evidence.valid_from } : {}),
      ...(item.evidence.valid_until ? { valid_until: item.evidence.valid_until } : {}) } } : {}),
    ...(clean(item.first_payment_spoken) ? { first_payment: clean(item.first_payment_spoken, 160) } : {}),
    ...(item.stages && item.stages.big_payments > 0 ? { yearly: [number(item.stages.big_from), number(item.stages.big_to)] } : {}),
    ...(item.valid_until ? { valid_until: item.valid_until } : {}),
  });
  const list = (items) => (Array.isArray(items) ? items : []).filter(completePlan).map(plan);
  const base = list(raw.base);
  if (!base.length || base.length !== raw.base.length) return null;
  const place = clean(raw.place, 160);
  return { ...(place ? { place } : {}), base, offers: list(raw.offers).filter((offer) => validDay(offer.valid_until)) };
}

/** The window's lines that are true today: an offer disappears the day after its last day, even from a cached answer. */
function windowLines(win, now = new Date()) {
  if (!win || !Array.isArray(win.base) || !win.base.length) return { base: [], offers: [] };
  const today = cairoDay(now);
  return { ...(win.place ? { place: win.place } : {}), base: win.base, offers: (win.offers || []).filter((offer) => validDay(offer?.valid_until) && offer.valid_until >= today) };
}

/** The unit's own list without the plans the window already says (same years and discount), so nothing is shown twice. */
function withoutConfirmed(plans, win) {
  if (!Array.isArray(plans) || !win || !win.base) return plans;
  const said = [...win.base, ...(win.offers || [])];
  return plans.filter((item) => !(item && said.some((plan) => (plan.method === "cash") === (item.kind === "cash")
    && plan.discount_pct === number(item.discount_pct) && (plan.method === "cash" || plan.years === number(item.years)))));
}

/** The FAQ answer: base first, then the offer, each named for what it is. */
function windowSentence(win, now = new Date()) {
  const { base, offers } = windowLines(win, now);
  if (!base.length) return "";
  return [...base.map((plan) => `${plan.text}.`), ...offers.map((offer) => `وفيه ${offer.text}.`)].join(" ");
}

/** "عرض لحد 31 ديسمبر (13 سنة بدل 12 سنة): المقدم ..." -> its headline and its details. */
function offerParts(offer) {
  const text = clean(offer && offer.text);
  const at = text.indexOf(": ");
  return at > 0 ? { title: text.slice(0, at), detail: text.slice(at + 2) } : { title: text, detail: "" };
}

/** "المقدم 1.5%" -> "المقدم 1.5%، يعني حوالي 76 ألف جنيه": the amount comes from the database, so nobody works it out from a rounded price. */
function withFirstPayment(plan) {
  const amount = ((plan.first_payment || "").match(/^أول دفعة (حوالي .+?) على سعر /) || [])[1];
  return amount ? plan.text.replace(/^المقدم [\d.]+%/, (down) => `${down}، يعني ${amount}`) : plan.text;
}

/**
 * The running offers for a voice, each by what it changes: the same down payments are "نفس المقدم", and the same yearly payment
 * is "نفس الدفعة السنوية" (its two roundings sounded like two amounts: 151 and 150 thousand). The monthly instalment never
 * loses its yearly payment: one that is different is said in full.
 */
function offersSpoken(win, now = new Date()) {
  const { base, offers } = windowLines(win, now);
  const cut = base.length === 1 ? base[0].text.indexOf("والباقي ") : -1;
  const start = cut > 0 ? base[0].text.slice(0, cut) : "";
  return offers.map((offer) => {
    const { title, detail } = offerParts(offer);
    if (!start || !detail.startsWith(`${start}والباقي `)) return `${offer.text}.`;
    let rest = detail.slice(start.length);
    const yearly = rest.match(/، ومعاه دفعة كبيرة كل سنة من حوالي .+?(?=، و|، بخصم|$)/);
    const same = yearly && base[0].yearly && offer.yearly && base[0].yearly.every((egp, i) => egp > 0 && Math.abs(offer.yearly[i] / egp - 1) < 0.005);
    if (same) rest = rest.replace(yearly[0], "");
    return `${title}: نفس المقدم${same ? " ونفس الدفعة السنوية" : ""}، ${rest}.`;
  }).join(" ");
}

/** One ready answer for a voice: the base plan with its first payment in pounds, then the offer as an offer. */
function windowSpoken(win, now = new Date()) {
  const { base } = windowLines(win, now);
  if (!base.length) return "";
  const offers = offersSpoken(win, now);
  return [...base.map((plan) => `${withFirstPayment(plan)}.`), ...(offers ? [`وفيه ${offers}`] : [])].join(" ");
}

function windowHtml(win, now = new Date()) {
  const { base, offers } = windowLines(win, now);
  if (!base.length) return "";
  return `<section id="payment-now"><h2>نظام السداد</h2>
  ${base.map((plan) => `<p><strong>${escape(plan.text)}.</strong></p>`).join("")}
  ${offers.map((offer) => { const { title, detail } = offerParts(offer); return `<div class="payment-offer" style="border:1px solid #e0b64a;background:#fff8e6;border-radius:12px;padding:14px 16px"><strong style="color:#8a5a12">${escape(title)}</strong>${detail ? `<br>${escape(detail)}.` : ""}</div>`; }).join("")}</section>`;
}

module.exports = { validDay, publicWindow, windowLines, withoutConfirmed, windowSentence, windowSpoken, offersSpoken, windowHtml, offerParts, cairoDay };
