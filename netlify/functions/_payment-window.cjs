"use strict";

// The unit's CONFIRMED payment from the one window (Supabase unit_payment_now, 17 Dec 2026): the base plan and, beside it
// and never mixed with it, the offer that is running today with its last day. Written once in project_payment_plans and
// read by every channel. This file only formats what the window returned, for the server-rendered unit page and the React
// one; with nothing confirmed for the unit every function returns "" / [] and the page is exactly what it was.

const clean = (value, max = 600) => String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, max);
const cairoDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(now);
const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const number = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

function validDay(text) {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const n = Date.parse(text);
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === text;
}

function active(item) {
  return item && (item.status == null || item.status === "confirmed" || item.status === "active") &&
    !item.cancelled && !item.cancelled_at && !item.canceled && !item.canceled_at;
}

/** Only what a page may show: no ids, notes or sources. null when nothing is confirmed. */
function publicWindow(raw) {
  if (!raw || typeof raw !== "object" || raw.price_settled === false || raw.phase_unknown === true) return null;
  const plan = (item) => ({
    method: item.method === "cash" ? "cash" : "installments",
    years: number(item.years),
    discount_pct: number(item.discount_pct),
    down_payment_pct: item.down_payment_pct == null || item.down_payment_pct === "" ||
      !Number.isFinite(Number(item.down_payment_pct)) ? null : Number(item.down_payment_pct),
    text: clean(item.spoken),
    ...(clean(item.first_payment_spoken) ? { first_payment: clean(item.first_payment_spoken, 160) } : {}),
    ...(item.stages && item.stages.big_payments > 0 ? { yearly: [number(item.stages.big_from), number(item.stages.big_to)] } : {}),
    ...(item.valid_until ? { valid_until: String(item.valid_until).slice(0, 10) } : {}),
    // No last day was given: valid_until is only the day it leaves by itself, and is never said.
    ...(item.open_end === true ? { open: true } : {}),
    // A choice with a discount or a plan with a condition: it stands beside the project's own plan and is not it.
    ...(item.kind === "base" && item.method !== "cash" && (number(item.discount_pct) > 0 || clean(item.extras_ar)) ? { beside: true } : {}),
  });
  const list = (items) => (Array.isArray(items) ? items : []).filter((item) => active(item) && clean(item.spoken)).map(plan);
  const base = list(raw.base), running = list(raw.offers).filter((offer) => validDay(offer.valid_until));
  if (!base.length && !running.length) return null;
  const place = clean(raw.place, 160);
  return { ...(place ? { place } : {}), base, offers: running };
}

/** The window's lines that are true today: an offer disappears the day after its last day, even from a cached answer. */
function windowLines(win, now = new Date()) {
  if (!win || !Array.isArray(win.base) || !(win.base.length || (win.offers || []).length)) return { base: [], offers: [] };
  const today = cairoDay(now);
  return { ...(win.place ? { place: win.place } : {}), base: win.base, offers: (win.offers || []).filter((offer) => active(offer) && validDay(offer.valid_until) && offer.valid_until >= today) };
}

/** The same lines for a page: a cash plan is for a conversation, not for the site (Ahmed, 22 Dec 2026). */
function pageLines(win, now = new Date()) {
  const lines = windowLines(win, now);
  const listed = (plans) => plans.filter((plan) => plan.method !== "cash");
  return { ...lines, base: listed(lines.base), offers: listed(lines.offers) };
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
  const { base, offers } = pageLines(win, now);
  return [...base.map((plan) => `${plan.text}.`), ...offers.map((offer, i) => `${base.length || i ? "وفيه" : "فيه"} ${offer.text}.`)].join(" ");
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
  // A voice says the plan and three choices beside it at most.
  const beside = base.filter((plan) => plan.beside);
  const said = [...base.filter((plan) => !plan.beside).map((plan) => `${withFirstPayment(plan)}.`), ...beside.slice(0, 3).map((plan) => `وفيه اختيار تاني: ${plan.text}.`), ...(beside.length > 3 ? ["وفيه اختيارات سداد تانية بخصم."] : [])];
  return [...said, ...(offers ? [`وفيه ${offers}`] : [])].join(" ");
}

function windowHtml(win, now = new Date()) {
  const { base, offers } = pageLines(win, now);
  if (!base.length && !offers.length) return "";
  return `<section id="payment-now"><h2>نظام السداد</h2>
  ${base.map((plan) => `<p><strong>${escape(plan.text)}.</strong></p>`).join("")}
  ${offers.map((offer) => { const { title, detail } = offerParts(offer); return `<div class="payment-offer" style="border:1px solid #e0b64a;background:#fff8e6;border-radius:12px;padding:14px 16px"><strong style="color:#8a5a12">${escape(title)}</strong>${detail ? `<br>${escape(detail)}.` : ""}</div>`; }).join("")}</section>`;
}

module.exports = { publicWindow, windowLines, pageLines, withoutConfirmed, windowSentence, windowSpoken, offersSpoken, windowHtml, offerParts, cairoDay };
