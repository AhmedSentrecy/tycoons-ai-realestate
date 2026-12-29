// Live offers / new launches / price changes of a project (table project_offers, published from the
// admin tab «تحديثات المشاريع»). Shared by the pre-rendered Arabic project page and the app, so the
// same words (and keywords: "عروض <project>", "طرح جديد", "خصم") appear wherever the project is shown.

const { publicOffer } = require("./_cash-discount.cjs");

const OFFER_LABELS_AR = {
  offer: "عرض",
  launch: "طرح جديد",
  price_change: "تحديث الأسعار",
  other: "تحديث",
};
const OFFER_ORDER = ["offer", "launch", "price_change", "other"];

const clean = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

/** Offers still live today (no end date, or the end date has not passed), offers first, without their cash discounts. */
function liveOffers(rows, today = new Date().toISOString().slice(0, 10)) {
  return (Array.isArray(rows) ? rows : [])
    .map(publicOffer)
    .filter((row) => row && clean(row.title_ar) && row.active !== false && (!row.valid_until || String(row.valid_until).slice(0, 10) >= today))
    .sort((a, b) => OFFER_ORDER.indexOf(a.kind) - OFFER_ORDER.indexOf(b.kind) || String(b.created_at || "").localeCompare(String(a.created_at || "")));
}

function untilAr(value) {
  const day = String(value || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** The "أحدث العروض والتحديثات في <project>" article section (empty string when there is no live offer). */
function offersSectionHtml(rows, { projectName, escapeHtml, developerName = "" }) {
  const all = liveOffers(rows);
  if (!all.length) return "";
  // A launch with the developer's details gets its own block (prices per plan, facts, questions).
  const launches = all.filter((row) => row.kind === "launch" && launchDetails(row));
  const offers = all.filter((row) => !launches.includes(row));
  const launchHtml = launches.map((row) => launchSectionHtml(row, { projectName, developerName, escapeHtml })).join("");
  if (!offers.length) return launchHtml;
  const items = offers.map((offer) => {
    const label = OFFER_LABELS_AR[offer.kind] || OFFER_LABELS_AR.other;
    const until = untilAr(offer.valid_until);
    return `<li class="mt-4 rounded-2xl border border-[#f0d9a8] bg-[#fffaf1] p-5"><p class="font-extrabold"><span class="me-2 rounded-full bg-[#b47c17] px-3 py-1 text-xs text-white">${escapeHtml(label)}</span>${escapeHtml(clean(offer.title_ar))}</p>${clean(offer.body_ar) ? `<p class="mt-3 leading-loose text-[#556070]">${escapeHtml(clean(offer.body_ar))}</p>` : ""}${until ? `<p class="mt-2 text-sm text-[#8a6a2f]">العرض ساري لحد ${escapeHtml(until)}</p>` : ""}</li>`;
  }).join("");
  return `${launchHtml}<section class="mb-12" id="offers"><h2 class="text-3xl font-extrabold">أحدث العروض والتحديثات في ${escapeHtml(projectName)}</h2><p class="mt-3 text-sm text-[#556070]">من المطور مباشرة — اسألنا عن الوحدات اللي عليها العرض قبل ما يخلص.</p><ul class="mt-2">${items}</ul></section>`;
}

/** Extra keywords for the page head when the project has live offers. */
function offerKeywords(rows, projectName) {
  const kinds = new Set(liveOffers(rows).map((row) => row.kind));
  const name = clean(projectName);
  if (!kinds.size || !name) return [];
  return [
    ...(kinds.has("offer") ? [`عروض ${name}`, `خصم ${name}`] : []),
    ...(kinds.has("launch") ? [`طرح جديد ${name}`] : []),
    ...(kinds.has("price_change") ? [`أسعار ${name} الجديدة`] : []),
  ];
}


// ---------- Launch details (Dec 2026) ----------
// project_offers.details holds the structured facts of a launch, as sent by the developer's sales team:
// { phase_ar, launch_when_ar, location_ar, land_feddan, green_feddan, building_ratio_pct, buildings_ar,
//   down_payment_pct, eoi: { apartment, villa, refundable }, plans: [{ years, discount_pct }],
//   units: [{ type_ar, area_ar, prices: { "<years>": EGP } }], delivery_ar, finishing_ar, prices_date, source }
// `source` is internal and never shown (sales text does not say how figures were collected).

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

function launchDetails(offer) {
  const d = offer && offer.details;
  return d && typeof d === "object" && Array.isArray(d.units) && d.units.length ? d : null;
}

/** 5300000 → "5.3 مليون", 850000 → "850 ألف". */
function moneyAr(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1e6) return `${(Math.round((n / 1e6) * 100) / 100).toString()} مليون`;
  return `${Math.round(n / 1000)} ألف`;
}

function dateAr(value) {
  const day = String(value || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${AR_MONTHS[m - 1]} ${y}`;
}

const yearsAr = (n) => (Number(n) === 1 ? "سنة" : Number(n) === 2 ? "سنتين" : `${n} سنين`);

function launchPlans(d) {
  const plans = Array.isArray(d.plans) && d.plans.length ? d.plans : [];
  const years = plans.length ? plans.map((plan) => Number(plan.years)) : [...new Set(d.units.flatMap((unit) => Object.keys(unit.prices || {}).map(Number)))];
  return years.filter((n) => n > 0).sort((a, b) => b - a)
    .map((n) => ({ years: n, discount: Number((plans.find((plan) => Number(plan.years) === n) || {}).discount_pct) || 0 }));
}

/** The lowest price of the launch and the plan it belongs to. */
function launchStart(d) {
  let best = null;
  for (const unit of d.units) {
    for (const [years, price] of Object.entries(unit.prices || {})) {
      const n = Number(price);
      if (n > 0 && (!best || n < best.price)) best = { price: n, years: Number(years), type: unit.type_ar };
    }
  }
  return best;
}

/** Short labelled facts of the launch (only what the developer said). */
function launchFacts(d) {
  const eoi = d.eoi || {};
  return [
    d.location_ar ? ["الموقع", d.location_ar] : null,
    d.land_feddan ? ["مساحة المشروع", `${d.land_feddan} فدان${d.green_feddan ? `، منهم ${d.green_feddan} فدان مساحات خضرا` : ""}`] : null,
    d.building_ratio_pct ? ["نسبة المباني", `${d.building_ratio_pct}% بس من الأرض`] : null,
    d.buildings_ar ? ["نوع المباني", d.buildings_ar] : null,
    d.down_payment_pct ? ["المقدم", `من ${d.down_payment_pct}%`] : null,
    launchPlans(d).length ? ["التقسيط", `لحد ${yearsAr(launchPlans(d)[0].years)}`] : null,
    eoi.apartment || eoi.villa ? ["جدية الحجز", [eoi.apartment ? `${moneyAr(eoi.apartment)} للشقق` : "", eoi.villa ? `${moneyAr(eoi.villa)} للفيلا` : ""].filter(Boolean).join(" و") + (eoi.refundable ? "، وبترجع بالكامل" : "")] : null,
    ["التسليم", d.delivery_ar || "المطور لسه ما أعلنش ميعاده"],
    ["التشطيب", d.finishing_ar || "المطور لسه ما أعلنش نوعه"],
  ].filter(Boolean);
}

/** Price table: one row per unit type, one column per payment plan. */
function launchTableHtml(d, escapeHtml) {
  const plans = launchPlans(d);
  const head = plans.map((plan) => `<th>على ${escapeHtml(yearsAr(plan.years))}${plan.discount ? `<br><small>خصم ${escapeHtml(String(plan.discount))}%</small>` : ""}</th>`).join("");
  const rows = d.units.map((unit) => `<tr><th scope="row">${escapeHtml(unit.type_ar || "")}${unit.area_ar ? `<br><small>${escapeHtml(unit.area_ar)}</small>` : ""}</th>${plans.map((plan) => {
    const price = moneyAr((unit.prices || {})[String(plan.years)]);
    return `<td>${price ? escapeHtml(price) : "—"}</td>`;
  }).join("")}</tr>`).join("");
  return `<div class="ltable"><table><thead><tr><th>الوحدة<small>الأسعار بالجنيه</small></th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

/** Questions buyers ask about a launch, answered only from the developer's figures. */
function launchFaqItems(offer, projectName, developerName = "") {
  const d = launchDetails(offer);
  if (!d) return [];
  const name = clean(projectName);
  const when = d.prices_date ? `حسب أسعار المطور بتاريخ ${dateAr(d.prices_date)}` : "حسب أسعار المطور";
  const plans = launchPlans(d);
  const start = launchStart(d);
  const eoi = d.eoi || {};
  const unitLine = (unit) => {
    const parts = plans.map((plan) => ((unit.prices || {})[String(plan.years)] ? `${moneyAr(unit.prices[String(plan.years)])} على ${yearsAr(plan.years)}` : "")).filter(Boolean);
    return `${unit.type_ar}${unit.area_ar ? ` (${unit.area_ar})` : ""}: ${parts.join("، ")}`;
  };
  const items = [];
  if (start) items.push({ question: `سعر ${name} بيبدأ من كام؟`, answer: `${when}، أقل سعر ${moneyAr(start.price)} جنيه ل${start.type} على ${yearsAr(start.years)}. الأسعار بالتفصيل: ${d.units.map(unitLine).join("؛ ")}.` });
  if (plans.length > 1) items.push({ question: `ليه نفس الوحدة في ${name} ليها أكتر من سعر؟`, answer: `السعر بيتغير حسب مدة التقسيط: ${plans.map((plan) => `${yearsAr(plan.years)}${plan.discount ? ` بخصم ${plan.discount}%` : " بالسعر الأساسي"}`).join("، و")}. كل ما المدة تقصر، السعر يقل.` });
  if (eoi.apartment || eoi.villa) items.push({ question: `جدية الحجز في ${name} كام، وبترجع؟`, answer: `جدية الحجز ${[eoi.apartment ? `${moneyAr(eoi.apartment)} جنيه للشقق` : "", eoi.villa ? `${moneyAr(eoi.villa)} جنيه للفيلا` : ""].filter(Boolean).join(" و")}${eoi.refundable ? "، والمطور بيقول إنها بترجع بالكامل" : ""}.` });
  if (d.down_payment_pct || plans.length) items.push({ question: `المقدم ونظام التقسيط في ${name} إيه؟`, answer: `${d.down_payment_pct ? `المقدم بيبدأ من ${d.down_payment_pct}%` : "المقدم حسب الوحدة"}${plans.length ? `، والتقسيط لحد ${yearsAr(plans[0].years)}` : ""}.` });
  if (d.location_ar) items.push({ question: `${name} فين بالظبط؟`, answer: `${d.location_ar}.${d.land_feddan ? ` المشروع على ${d.land_feddan} فدان${d.green_feddan ? `، منهم ${d.green_feddan} فدان مساحات خضرا` : ""}${d.building_ratio_pct ? `، والمباني ${d.building_ratio_pct}% بس من الأرض` : ""}.` : ""}` });
  items.push({ question: `إيه أنواع الوحدات والمساحات في طرح ${name}؟`, answer: `${d.units.map((unit) => `${unit.type_ar}${unit.area_ar ? ` ${unit.area_ar}` : ""}`).join("، ")}.` });
  items.push({ question: `${name} هيتسلم إمتى، والتشطيب إيه؟`, answer: `${d.delivery_ar ? `التسليم ${d.delivery_ar}` : "المطور لسه ما أعلنش ميعاد التسليم"}، و${d.finishing_ar ? `التشطيب ${d.finishing_ar}` : "لسه ما أعلنش نوع التشطيب"}. هنحدّث الصفحة أول ما يتعلنوا.` });
  if (developerName) items.push({ question: `مين مطور ${name}؟`, answer: `${name} من تطوير ${clean(developerName)}${d.phase_ar ? `، واللي بيتطرح دلوقتي هو ${d.phase_ar}` : ""}${d.launch_when_ar ? ` (${d.launch_when_ar})` : ""}.` });
  return items;
}

// Own CSS (the site's Tailwind build does not scan this file, so no utility classes here).
const LAUNCH_CSS = `<style>.lsec{margin:0 0 48px;padding:22px;border:1px solid #f0d9a8;border-radius:24px;background:#fffaf1}.lsec .ltop{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0;font-size:14px;color:#8a6a2f}.lsec .lbadge{padding:3px 12px;border-radius:999px;background:#14352a;color:#fff;font-size:12px;font-weight:800}.lsec h2{margin:14px 0 8px;font-size:28px;line-height:1.35;font-weight:800}.lsec .lbody{margin:0;line-height:1.9;color:#556070}.lfacts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 18px;margin:16px 0;padding:0;list-style:none}.lfacts li{font-size:14px;line-height:1.7}.lfacts b{color:#8a6a2f}.ltable{overflow-x:auto;margin:16px 0}.ltable table{width:100%;border-collapse:collapse;font-size:14px}.ltable th,.ltable td{padding:9px 8px;border-bottom:1px solid #eadcc0;text-align:start;vertical-align:top}.ltable thead th{background:#f6ecd8;font-weight:800}.ltable small{display:block;color:#7a6a4c;font-weight:400;font-size:12px}.lsec .ldate{margin:6px 0 0;font-size:13px;color:#8a6a2f}.lsec .lgo{display:inline-block;margin-top:16px;padding:12px 24px;border-radius:999px;background:#1faa59;color:#fff;font-weight:800;text-decoration:none}.lsec h3{margin:28px 0 6px;font-size:22px;font-weight:800}.lsec details{margin:10px 0;padding:14px 16px;border:1px solid #eadcc0;border-radius:16px;background:#fff}.lsec summary{font-weight:700;cursor:pointer}.lsec details p{margin:8px 0 0;color:#556070;line-height:1.8}@media(max-width:700px){.lfacts{grid-template-columns:1fr}.lsec h2{font-size:23px}.lsec{padding:18px}}</style>`;

/** The full launch block on the project page (id="launch"): facts, price table, questions, interest button. */
function launchSectionHtml(offer, { projectName, developerName = "", escapeHtml, whatsapp = "201110100025" }) {
  const d = launchDetails(offer);
  if (!d) return "";
  const name = clean(projectName);
  const faq = launchFaqItems(offer, name, developerName);
  const message = encodeURIComponent(`أهلاً Tycoons، مهتم بطرح ${name}${d.phase_ar ? ` (${d.phase_ar})` : ""}`);
  return `${LAUNCH_CSS}<section class="lsec" id="launch" data-wa-source="launch">
<p class="ltop"><span class="lbadge">طرح جديد</span>${d.launch_when_ar ? `<span>${escapeHtml(d.launch_when_ar)}</span>` : ""}</p>
<h2>أسعار طرح ${escapeHtml(name)}${d.phase_ar ? ` — ${escapeHtml(d.phase_ar)}` : ""}</h2>
<p class="lbody">${escapeHtml(clean(offer.body_ar))}</p>
<ul class="lfacts">${launchFacts(d).map(([label, value]) => `<li><b>${escapeHtml(label)}:</b> ${escapeHtml(value)}</li>`).join("")}</ul>
${launchTableHtml(d, escapeHtml)}
${d.prices_date ? `<p class="ldate">الأسعار من المطور بتاريخ ${escapeHtml(dateAr(d.prices_date))}، وبنأكدها معاك وقت الحجز.</p>` : ""}
<a class="lgo" href="https://wa.me/${whatsapp}?text=${message}" rel="noopener">سجّل اهتمامك بالطرح</a>
${faq.length ? `<h3>أسئلة عن طرح ${escapeHtml(name)}</h3>${faq.map((item) => `<details><summary>${escapeHtml(item.question)}</summary><p>${escapeHtml(item.answer)}</p></details>`).join("")}` : ""}
</section>`;
}

module.exports = { OFFER_LABELS_AR, liveOffers, offersSectionHtml, offerKeywords, untilAr, launchDetails, launchStart, launchPlans, launchFacts, launchTableHtml, launchFaqItems, launchSectionHtml, moneyAr, dateAr, yearsAr, LAUNCH_CSS };
