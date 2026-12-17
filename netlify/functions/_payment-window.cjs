"use strict";

// The unit's CONFIRMED payment from the one window (Supabase unit_payment_now, 17 Dec 2026): the base plan and, beside it
// and never mixed with it, the offer that is running today with its last day. Written once in project_payment_plans and
// read by every channel. This file only formats what the window returned, for the server-rendered unit page and the React
// one; with nothing confirmed for the unit every function returns "" / [] and the page is exactly what it was.

const clean = (value, max = 600) => String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, max);
const cairoDay = (now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(now);
const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const number = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

/** Only what a page may show: no ids, notes or sources. null when nothing is confirmed. */
function publicWindow(raw) {
  if (!raw || typeof raw !== "object" || raw.price_settled === false || raw.phase_unknown === true) return null;
  const plan = (item) => ({
    method: item.method === "cash" ? "cash" : "installments",
    years: number(item.years),
    discount_pct: number(item.discount_pct),
    down_payment_pct: number(item.down_payment_pct),
    text: clean(item.spoken),
    ...(clean(item.first_payment_spoken) ? { first_payment: clean(item.first_payment_spoken, 160) } : {}),
    ...(item.valid_until ? { valid_until: String(item.valid_until).slice(0, 10) } : {}),
  });
  const list = (items) => (Array.isArray(items) ? items : []).filter((item) => item && clean(item.spoken)).map(plan);
  const base = list(raw.base);
  if (!base.length) return null;
  const place = clean(raw.place, 160);
  return { ...(place ? { place } : {}), base, offers: list(raw.offers).filter((offer) => /^\d{4}-\d{2}-\d{2}$/.test(offer.valid_until || "")) };
}

/** The window's lines that are true today: an offer disappears the day after its last day, even from a cached answer. */
function windowLines(win, now = new Date()) {
  if (!win || !Array.isArray(win.base) || !win.base.length) return { base: [], offers: [] };
  const today = cairoDay(now);
  return { ...(win.place ? { place: win.place } : {}), base: win.base, offers: (win.offers || []).filter((offer) => offer.valid_until >= today) };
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

/**
 * One ready answer for a voice: the base plan, then the offer as an offer. An offer that starts with the same down payments
 * says only what it changes, so it is short enough to be said whole; otherwise it is said in full.
 */
function windowSpoken(win, now = new Date()) {
  const { base, offers } = windowLines(win, now);
  if (!base.length) return "";
  const cut = base[0].text.indexOf("والباقي ");
  const start = cut > 0 ? base[0].text.slice(0, cut) : "";
  return [...base.map((plan) => `${plan.text}.`), ...offers.map((offer) => {
    const { title, detail } = offerParts(offer);
    return base.length === 1 && start && detail.startsWith(`${start}والباقي `) ? `وفيه ${title}: نفس المقدم، ${detail.slice(start.length)}.` : `وفيه ${offer.text}.`;
  })].join(" ");
}

function windowHtml(win, now = new Date()) {
  const { base, offers } = windowLines(win, now);
  if (!base.length) return "";
  return `<section id="payment-now"><h2>نظام السداد</h2>
  ${base.map((plan) => `<p><strong>${escape(plan.text)}.</strong></p>`).join("")}
  ${offers.map((offer) => { const { title, detail } = offerParts(offer); return `<div class="payment-offer" style="border:1px solid #e0b64a;background:#fff8e6;border-radius:12px;padding:14px 16px"><strong style="color:#8a5a12">${escape(title)}</strong>${detail ? `<br>${escape(detail)}.` : ""}</div>`; }).join("")}</section>`;
}

module.exports = { publicWindow, windowLines, withoutConfirmed, windowSentence, windowSpoken, windowHtml, offerParts, cairoDay };
