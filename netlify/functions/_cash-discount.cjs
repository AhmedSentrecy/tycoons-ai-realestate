"use strict";

// Cash discount (Ahmed, 22 Dec 2026): «للكلام بس». Sara and the WhatsApp assistant say it to a client who asks; the
// website does not publish it. This file is the one place for both halves of that decision:
//   publicText / publicOffer: what is left of a sentence or an offer once the cash discount is taken out of it;
//   cashDiscount: the one answer the assistants get for a unit, from the best source there is.
// «كاش باك» is money back on an instalment deal, not a cash discount, and stays on the site.

const clean = (value) => String(value == null ? "" : value).replace(/\s+/g, " ").trim();
const CASH = /كاش(?!\s*باك)|\bcash\b(?![\s-]*back)|نقد[يًا]|(?:الدفع|السداد|دفع|سداد)\s+(?:ال)?فوري/i;
const NUMBER_FIRST = /^و?\s*[\d٠-٩]+(?:[.,٫][\d٠-٩]+)?\s*[%٪]/;
const TERM = /سنين|سنة|سنتين|شهر|شهور|year|month/i;

const mentionsCash = (text) => CASH.test(clean(text));

/** A text without its cash discount: the clause that says it goes, the rest stays as written. "" when nothing is left. */
function publicText(value) {
  const text = clean(value);
  if (!text || !CASH.test(text)) return text;
  const head = (text.match(/^[^:،.]{2,80}:\s+(?=\S)/) || [""])[0];
  const keptHead = CASH.test(head) ? "" : head;
  const parts = text.slice(keptHead.length)
    .split(/(\s*[،؛|]\s*|\s*\.(?![\d٠-٩])\s*|\s*[,;](?!\d)\s*|\s+أو\s+|\s+(?=و(?:خصم|(?:ال)?كاش))|(?<=[%٪])\s+(?=وال))/);
  let out = "", dropped = false;
  for (let i = 0; i < parts.length; i += 2) {
    let clause = parts[i];
    if (!clause) continue;
    // "42% on finished units، و30% on semi-finished": the second number belongs to the cash clause before it.
    const goes = CASH.test(clause) || (dropped && ((NUMBER_FIRST.test(clause) && !TERM.test(clause)) || /^مع\s/.test(clause)));
    if (goes) { dropped = true; continue; }
    if (dropped && NUMBER_FIRST.test(clause)) clause = `خصم ${clause.replace(/^و\s*/, "")}`;
    // The clause that now opens the sentence, or follows the place it speaks about, loses the "and" / "or" of the one before it.
    if (!out || dropped) clause = clause.replace(/^(?:أو\s+|و(?=(?:ال|خطة|خصم|فيه|مقدم|تقسيط)))/, "");
    const before = parts[i - 1] || "";
    out += out ? (dropped && !before.trim() ? "، " : before || " ") + clause : clause;
    dropped = false;
  }
  out = clean(out).replace(/[،؛|,\s]+$/, "");
  // Only a place name or a few letters: nothing was said besides the cash.
  if (!/[\d٠-٩]/.test(out) && out.split(" ").length < 3) return "";
  return `${keptHead}${out}${/\.$/.test(text) && out && !/\.$/.test(out) ? "." : ""}`;
}

/** An offer as the website may show it, or null when the cash discount was all of it. */
function publicOffer(row) {
  if (!row || !(mentionsCash(row.title_ar) || mentionsCash(row.body_ar))) return row;
  const title = publicText(row.title_ar), body = publicText(row.body_ar);
  const launch = row.kind === "launch" ? "طرح جديد" : "";
  if (!title && !body && !(launch && row.details)) return null;
  return { ...row, title_ar: title || body || launch, body_ar: title ? body : "" };
}

const pct = (value) => {
  const parsed = Number(String(value == null ? "" : value).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[%٪\s]/g, ""));
  return Number.isFinite(parsed) && parsed > 0 && parsed < 80 ? Math.round(parsed * 100) / 100 : 0;
};
const money = (value) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Math.round(value));

/** The percentages a sentence gives for paying cash: only those in the clause that says cash. */
function cashPercents(text) {
  return clean(text).split(/[،؛|]|\.(?![\d٠-٩])|\s+أو\s+/).filter((clause) => CASH.test(clause) && !/مقدم|down/i.test(clause))
    .flatMap((clause) => [...clause.matchAll(/([\d٠-٩]+(?:[.٫][\d٠-٩]+)?)\s*[%٪]/g)].map((match) => pct(match[1].replace("٫", "."))))
    .filter(Boolean);
}

/**
 * The cash discount of one unit. Best source first, and a weaker one never corrects a stronger one:
 *   confirmed: the confirmed plan of the unit's own phase and type;  unit: the plan the developer's message gave this unit;
 *   card: the project's expert card;  facts: the project's sales facts. The last two speak about the project, not the unit.
 * null = nobody said there is one (which is not the same as "there is none").
 */
function cashDiscount({ price = 0, phase = "", confirmed = [], plans = [], cardPhases = [], facts = [] } = {}) {
  const original = Number(price) || 0;
  const exact = (discount, basis, given = 0) => {
    const total = given || (original ? Math.round(original * (1 - discount / 100)) : 0);
    return {
      scope: "unit", basis, discount_pct: discount, ...(total ? { cash_price_egp: total } : {}),
      spoken: `خصم الكاش ${discount}%${total ? `، يعني الوحدة كاش بـ ${money(total)} جنيه` : ""}.`,
    };
  };
  const own = confirmed.find((plan) => plan && plan.method === "cash" && pct(plan.discount_pct));
  if (own) return exact(pct(own.discount_pct), "confirmed_plan");
  const listed = (Array.isArray(plans) ? plans : []).filter((plan) => plan && plan.kind === "cash" && pct(plan.discount_pct));
  if (listed.length) {
    const best = listed.reduce((a, b) => (pct(b.discount_pct) > pct(a.discount_pct) ? b : a));
    const given = Number(best.price) || 0;
    return exact(pct(best.discount_pct), "developer_message", given && (!original || given <= original * 1.005) ? given : 0);
  }
  const project = (values, basis, asOf = "") => {
    const list = [...new Set(values.filter(Boolean))].sort((a, b) => a - b);
    if (!list.length) return null;
    const top = list[list.length - 1];
    return {
      scope: "project", basis, discount_pct: top, up_to: list.length > 1, ...(asOf ? { as_of: asOf } : {}),
      spoken: `خصم الكاش في المشروع ${list.length > 1 ? "بيوصل لـ " : "حوالي "}${top}%، وبيتأكد على الوحدة نفسها وقت الحجز.`,
    };
  };
  const phases = (Array.isArray(cardPhases) ? cardPhases : []).filter((item) => item && pct(item.cash_discount));
  const mine = clean(phase).toLowerCase();
  const matching = mine ? phases.filter((item) => clean(item.phase).toLowerCase().includes(mine)) : [];
  const fromCard = project((matching.length ? matching : phases).map((item) => pct(item.cash_discount)), "project_card");
  if (fromCard) return fromCard;
  const said = (Array.isArray(facts) ? facts : []).filter((fact) => mentionsCash(fact && fact.statement_ar))
    .sort((a, b) => String(b.source_date || "").localeCompare(String(a.source_date || "")));
  const newest = said.find((fact) => cashPercents(fact.statement_ar).length);
  return newest ? project(cashPercents(newest.statement_ar), "sales_fact", String(newest.source_date || "").slice(0, 10)) : null;
}

/** A payment field ("Cash payment — 30% discount"): one that is only a cash discount says nothing here. */
const publicPayment = (value) => (mentionsCash(value) && /[%٪]/.test(String(value)) ? publicText(value) : clean(value));

module.exports = { mentionsCash, publicPayment, publicText, publicOffer, cashDiscount, cashPercents };
