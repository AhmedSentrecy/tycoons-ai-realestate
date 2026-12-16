"use strict";

// Two outlook pages (Dec 2026):
//  - /ar|en/reports/egypt-real-estate-2026: the year in numbers. A dated, frozen snapshot
//    (content/egypt-market-2026.json), like the New Cairo price report. Homes only.
//  - /ar|en/delivery-2027: projects handing over in 2027, computed live from inventory.
// Rules: count projects, never units; median per m²; no forecast and no promised return.

const u = require("./_seo-utils.cjs");
const { deliveryYear, durationMonths } = require("./_page-consistency.cjs");
const { isCommercialUnit, projectsAr, countAr } = require("./_display-text.cjs");
const MARKET = require("../../content/egypt-market-2026.json");

const { escapeHtml, SITE_URL, WHATSAPP_NUMBER } = u;
const MARKET_SLUG = MARKET.slug;
const DELIVERY_PATH = "/delivery-2027";
const fmt = (value) => new Intl.NumberFormat("en-US").format(Math.round(value));
const num = (value) => Number(String(value ?? "").replace(/[^0-9.]/g, "")) || 0;
const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dateText = (iso, ar) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${(ar ? AR_MONTHS : EN_MONTHS)[m - 1]} ${y}`; };
const millionsText = (value, ar) => { const m = Math.round(value / 1e5) / 10; return ar ? `${m} مليون` : `${m}M`; };

const CSS = ".pi-ans{margin:22px 0 0;padding:18px 20px;border-radius:16px;background:#fffaf1;border:1px solid var(--line);color:#14352a}.dmain td small{display:block;color:var(--muted)}";
const table = (head, rows) => `<div class="table"><table><thead><tr>${head.map((cell) => `<th>${escapeHtml(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const h2 = (id, text) => `<h2 id="${id}">${escapeHtml(text)}</h2>`;
const p = (text) => `<p>${text}</p>`;
const list = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul>`;
const faqHtml = (faq) => faq.map(([q, a]) => `<section><h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p></section>`).join("");

function page({ ar, title, h1, eyebrow, description, updated, updatedLabel, path, crumb, answer, sections, faq, schema, robots }) {
  const lang = ar ? "ar" : "en";
  const crumbs = [{ name: ar ? "الرئيسية" : "Home", path: ar ? "/" : "/en/" }, { name: ar ? "مؤشر الأسعار" : "Price index", path: `/${lang}/price-index` }, { name: crumb, path: `/${lang}${path}` }];
  const body = `<style>${u.directoryStyles()}${CSS}</style>
<section class="dhero"><div class="dwrap"><p class="crumbs">${crumbs.map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" ‹ ")}</p><span class="eyebrow">${escapeHtml(eyebrow)}</span>
<h1>${escapeHtml(h1)}</h1><p class="lead">${escapeHtml(description)}</p>${updated ? `<p class="updated">${escapeHtml(updatedLabel)} <time datetime="${escapeHtml(updated.slice(0, 10))}">${escapeHtml(dateText(updated.slice(0, 10), ar))}</time></p>` : ""}</div></section>
<main class="dmain"><div class="prose"><p class="pi-ans"><strong>${escapeHtml(answer)}</strong></p>${sections}
${h2("faq", ar ? "أسئلة شائعة" : "Frequently asked questions")}${faqHtml(faq)}</div></main>
<div class="band"><div class="dwrap"><div><h2>${ar ? "عايز ترشيح على قد ميزانيتك؟" : "Want a shortlist for your budget?"}</h2><p>${ar ? "ابعتلنا المنطقة والميزانية وميعاد الاستلام اللي يناسبك." : "Send us the area, budget and delivery date that suit you."}</p></div><a class="wa" href="https://wa.me/${WHATSAPP_NUMBER}" rel="noopener"><span>${ar ? "كلمنا على واتساب" : "Chat on WhatsApp"}</span></a></div></div>`;
  return u.renderPage({
    lang, title, description, path: `/${lang}${path}`, alternatePath: `/${ar ? "en" : "ar"}${path}`, body: u.withMainToc(body, lang), ...(robots ? { robots } : {}),
    schemas: [
      u.breadcrumbSchema(crumbs), ...schema,
      { "@context": "https://schema.org", "@type": "FAQPage", inLanguage: ar ? "ar-EG" : "en", mainEntity: faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) },
    ],
  });
}

function renderMarketReport(lang = "ar") {
  const ar = lang !== "en";
  const d = MARKET;
  const name = (row) => (ar ? row[1] : row[2]);
  const steady = d.areas.filter((row) => row[7] >= 5);
  const top = steady[0];
  const low = steady[steady.length - 1];
  const cairo = d.areas.find((row) => row[0] === "new-cairo");
  const zayed = d.areas.find((row) => row[0] === "sheikh-zayed");
  const apartment = d.types[0];
  const easyDown = d.downPayment[0][2] + d.downPayment[1][2];
  const longPlans = d.years[0][2];
  const ready = d.delivery[0][2];
  const next = d.delivery[1][2];
  const last = d.rates[d.rates.length - 1];
  const pct = (value) => Math.round((value / d.homeProjects) * 100);
  const monthly = (apartment[5] * 0.95) / 120;
  const snapshot = dateText(d.snapshotDate, ar);
  const title = ar ? "سوق العقارات في مصر 2026 بالأرقام: الأسعار والتقسيط" : "Egypt Real Estate Market 2026 in Numbers: Prices & Plans";
  const description = ar
    ? `سعر متر الشقة نهاية 2026: التجمع ${fmt(cairo[3])}، الشيخ زايد ${fmt(zayed[3])}، ${low[1]} ${fmt(low[3])} جنيه. ومعاه المقدم والتقسيط والاستلام في ${projectsAr(d.homeProjects)}.`
    : `Apartment price per m² at the end of 2026: New Cairo EGP ${fmt(cairo[3])}, Sheikh Zayed ${fmt(zayed[3])}, New Capital ${fmt(low[3])}. Plus payment plans and delivery in ${d.homeProjects} projects.`;
  const answer = ar
    ? `لحد ${snapshot}، وسيط سعر متر الشقة ${fmt(cairo[3])} جنيه في القاهرة الجديدة، و${fmt(zayed[3])} في الشيخ زايد، و${fmt(low[3])} في العاصمة الإدارية. و${easyDown} مشروع من ${d.homeProjects} فيهم مقدم 5% أو أقل، و${longPlans} مشروع بيقسطوا على 10 سنين أو أكتر.`
    : `As of ${snapshot}, the median apartment price is EGP ${fmt(cairo[3])} per m² in New Cairo, ${fmt(zayed[3])} in Sheikh Zayed and ${fmt(low[3])} in the New Capital. ${easyDown} of ${d.homeProjects} projects offer a down payment of 5% or less, and ${longPlans} offer 10 years or more.`;
  const areaRows = d.areas.map((row) => [
    `<a href="/${lang}/areas/${row[0]}">${escapeHtml(name(row))}</a>${row[7] < 5 ? `<small>${ar ? "عينة صغيرة" : "small sample"}</small>` : ""}`,
    `<b>${fmt(row[3])}</b>`, `${fmt(row[4])} – ${fmt(row[5])}`, fmt(row[6]), String(row[7]),
  ]);
  const typeRows = d.types.map((row) => [escapeHtml(ar ? row[0] : row[1]), `<b>${fmt(row[3])}</b>`, `${row[4]} ${ar ? "م²" : "m²"}`, millionsText(row[5], ar), String(row[2])]);
  const share = (rows) => rows.map((row) => [escapeHtml(ar ? row[0] : row[1]), String(row[2]), `${pct(row[2])}%`]);
  const move = (value) => (value === 0 ? (ar ? "تثبيت" : "Held") : value < 0 ? (ar ? "خفض 1%" : "Cut by 1 point") : (ar ? "رفع 1%" : "Raised by 1 point"));
  const rateRows = d.rates.map((row) => [dateText(row[0], ar), move(row[1]), `${row[2]}%`, `${row[3]}%`]);

  const sections = ar ? [
    h2("limits", "قبل الأرقام: التقرير ده بيقول إيه ومبيقولش إيه"),
    p(`خلينا نبدأ بالحدود. دي صورة للسوق يوم ${snapshot}، مش مقارنة بين أول السنة وآخرها. إحنا بدأنا نسجل الأسعار دي في يونيو 2026، فمش هنقولك «الأسعار زادت كام في السنة» من غير ما يكون معانا دليل.`),
    p("كمان الأرقام من المشاريع اللي بنتعامل معاها، وبسعر المطور بالتقسيط. سعر إعادة البيع والكاش ممكن يختلف."),
    h2("areas", "سعر متر الشقة في كل منطقة نهاية 2026"),
    p(`أغلى منطقة ${top[1]}، وأرخص منطقة ${low[1]}. والفرق بينهم حوالي ${Math.round((top[3] / low[3]) * 10) / 10} مرة. الوسيط يعني الرقم اللي في النص بعد ترتيب الأسعار.`),
    table(["المنطقة", "سعر المتر (الوسيط) بالجنيه", "النطاق الشائع للمتر", "شقة غرفتين من", "المشاريع"], areaRows),
    p(`الأسعار بتتغير على طول. لو عايز رقم النهارده، افتح <a href="/ar/price-index">مؤشر أسعار الشقق المحدث</a>.`),
    h2("types", "الأسعار حسب نوع الوحدة"),
    p(`الشقة المتوسطة في الأرقام دي مساحتها ${apartment[4]} متر وسعرها حوالي ${millionsText(apartment[5], true)} جنيه. ومتر الدوبلكس أرخص من متر الشقة، بس مساحته أكبر، فالسعر الإجمالي بيعلى.`),
    table(["النوع", "سعر المتر (الوسيط) بالجنيه", "المساحة (الوسيط)", "السعر (الوسيط) بالجنيه", "المشاريع"], typeRows),
    h2("payment", "المقدم وسنين التقسيط في 2026"),
    p(`التقسيط الطويل هو العادي دلوقتي. ${pct(easyDown)}% من المشاريع فيها مقدم 5% أو أقل، و${pct(longPlans)}% فيها تقسيط 10 سنين أو أكتر. كل مشروع محسوب بأقل مقدم وأطول تقسيط فيه، وممكن الاتنين ما يبقوش في نفس الخطة.`),
    table(["أقل مقدم", "المشاريع", "النسبة"], share(d.downPayment)),
    table(["أطول تقسيط", "المشاريع", "النسبة"], share(d.years)),
    p(`تعالى نحسبها على الشقة المتوسطة: ${fmt(apartment[5])} جنيه بمقدم 5% على 10 سنين. المقدم ${fmt(apartment[5] * 0.05)} جنيه، والقسط حوالي ${fmt(monthly)} جنيه في الشهر. ده من غير وديعة الصيانة ولا أي دفعة عند الاستلام. غيّر الأرقام على <a href="/ar/tools/installment-calculator">حاسبة الأقساط</a>.`),
    p("المقدم القليل مش معناه إن الوحدة أرخص. اسأل دايمًا على سعر الكاش، وقارن الإجمالي مش القسط بس."),
    h2("delivery", "هتستلم إمتى؟"),
    p(`${ready} مشروع فيهم وحدات فوري أو قبل نهاية 2026، و${next} مشروع أقرب استلام فيهم 2027. الباقي أغلبه من 2028 لـ 2030، يعني في أغلب المشاريع هتدفع كام سنة قبل ما تستلم.`),
    table(["أقرب استلام في المشروع", "المشاريع", "النسبة"], share(d.delivery)),
    p(`شوف <a href="/ar${DELIVERY_PATH}">المشاريع اللي استلامها في 2027</a> بأسعارها.`),
    h2("rates", "سعر الفايدة في 2026: البنك المركزي عمل إيه؟"),
    p(`البنك المركزي المصري خفض الفايدة 1% في فبراير، وثبتها 5 اجتماعات ورا بعض، ورجع رفعها 1% في أكتوبر. فوصلت ${last[2]}% للإيداع و${last[3]}% للإقراض. والاجتماع الأخير في السنة يوم ${dateText(d.rateNextMeeting, true)}.`),
    table(["تاريخ الاجتماع", "القرار", "الإيداع لليلة واحدة", "الإقراض لليلة واحدة"], rateRows),
    p("لما الفايدة تعلى، الشهادات بتبقى منافس أقوى للعقار، وتكلفة التمويل بتزيد على المطور والمشتري. علشان كده قارن الشقة بالبديل اللي فلوسك فيه دلوقتي، مش بشقة تانية بس. المصدر: بيانات لجنة السياسة النقدية في البنك المركزي المصري."),
    h2("goals", "الأرقام دي تفيدك في إيه؟"),
    list([
      "<strong>لو بتشتري للسكن:</strong> ابدأ من القسط اللي تقدر عليه وميعاد الاستلام، وبعدها اختار المنطقة.",
      "<strong>لو للإيجار:</strong> الاستلام القريب أهم من القسط الصغير، لأن الوحدة مبتجيبش إيجار قبل ما تستلمها. واحسب شهور فاضية كل سنة.",
      "<strong>لو ناوي تبيع بعد فترة:</strong> اسأل عن شروط التنازل ومصاريفه قبل ما تمضي. واحسبها على أسوأ الظروف: إن البيع ياخد وقت أطول، أو بسعر أقل من اللي متوقعه.",
    ]),
    h2("method", "حسبنا الأرقام إزاي؟"),
    list([
      `الأسعار من الوحدات السكنية المتاحة عندنا يوم ${snapshot}، في ${projectsAr(d.homeProjects)}. المكاتب والمحلات والعيادات مش داخلة.`,
      "سعر المتر هو سعر البداية على المساحة. والرقم المعروض هو الوسيط، علشان وحدة غالية واحدة متشدّش الرقم.",
      "المنطقة اللي فيها أقل من 5 مشاريع عليها علامة «عينة صغيرة»، ومش داخلة في أغلى وأرخص منطقة.",
      'اقرا <a href="/methodology">منهجية البيانات كاملة</a>.',
    ]),
  ] : [
    h2("limits", "First, what this report can and cannot tell you"),
    p(`This is a picture of the market on ${snapshot}, not a January to December comparison. We began recording these prices in June 2026, so we do not claim how much prices rose over the whole year.`),
    p("The figures cover the projects we work with, at developer installment prices. Resale and cash prices can differ."),
    h2("areas", "Apartment price per m² by area at the end of 2026"),
    p(`${top[2]} is the most expensive area and the ${low[2]} is the cheapest, about ${Math.round((top[3] / low[3]) * 10) / 10} times apart. The median is the middle figure once prices are sorted.`),
    table(["Area", "Median EGP/m²", "Typical range EGP/m²", "2-bed from (EGP)", "Projects"], areaRows),
    p('Prices keep changing. For today’s figure, open the <a href="/en/price-index">live apartment price index</a>.'),
    h2("types", "Prices by home type"),
    p(`The typical apartment here is ${apartment[4]} m² at about EGP ${millionsText(apartment[5], false)}. Duplexes cost less per m² than apartments, but they are larger, so the total is higher.`),
    table(["Type", "Median EGP/m²", "Median size", "Median price (EGP)", "Projects"], typeRows),
    h2("payment", "Down payments and installments in 2026"),
    p(`Long installments are now the norm. ${pct(easyDown)}% of projects offer a down payment of 5% or less, and ${pct(longPlans)}% offer 10 years or more. Each project is counted by its lowest down payment and its longest plan, which may not be the same plan.`),
    table(["Lowest down payment", "Projects", "Share"], share(d.downPayment)),
    table(["Longest plan", "Projects", "Share"], share(d.years)),
    p(`Take the typical apartment: EGP ${fmt(apartment[5])} with 5% down over 10 years. That is EGP ${fmt(apartment[5] * 0.05)} down and about EGP ${fmt(monthly)} a month, before the maintenance deposit and any payment at handover.`),
    p("A small down payment does not make a home cheaper. Always ask for the cash price and compare the total, not only the installment."),
    h2("delivery", "When would you move in?"),
    p(`${ready} projects have homes that are ready or due by the end of 2026, and ${next} have their earliest delivery in 2027. Most of the rest fall between 2028 and 2030, so in most projects you pay for several years before you get the keys.`),
    table(["Earliest delivery in the project", "Projects", "Share"], share(d.delivery)),
    p(`See the <a href="/en${DELIVERY_PATH}">projects delivering in 2027</a> with their prices.`),
    h2("rates", "Interest rates in 2026"),
    p(`The Central Bank of Egypt cut rates by one point in February, held them for five meetings, then raised them by one point in October to ${last[2]}% for deposits and ${last[3]}% for lending. The last meeting of the year is on ${dateText(d.rateNextMeeting, false)}.`),
    table(["Meeting", "Decision", "Overnight deposit", "Overnight lending"], rateRows),
    p("Higher rates make bank certificates a stronger alternative to property, and raise financing costs for developers and buyers. Compare a home with what your money earns today, not only with another home. Source: Central Bank of Egypt Monetary Policy Committee statements."),
    h2("goals", "How to use these numbers"),
    list([
      "<strong>Buying to live in:</strong> start with the installment you can carry and the delivery date, then choose the area.",
      "<strong>Buying to rent out:</strong> early delivery matters more than a small installment, because a home earns no rent before handover. Allow for empty months each year.",
      "<strong>Planning to resell:</strong> ask about the transfer terms and fees before you sign, and plan for a slower sale or a lower price than you expect.",
    ]),
    h2("method", "How we calculated the figures"),
    list([
      `Prices come from the homes we had available on ${snapshot} in ${d.homeProjects} projects. Offices, shops and clinics are excluded.`,
      "Price per m² is the starting price divided by the area. The figure shown is the median, so one expensive home does not distort it.",
      "Areas with fewer than 5 projects are marked as a small sample and left out of the highest and cheapest areas.",
      'Read the <a href="/methodology">full data methodology</a>.',
    ]),
  ];
  const faq = ar ? [
    ["سعر متر الشقة في التجمع كام نهاية 2026؟", `الوسيط ${fmt(cairo[3])} جنيه للمتر يوم ${snapshot}، والنطاق الشائع من ${fmt(cairo[4])} لـ ${fmt(cairo[5])} جنيه، في ${projectsAr(cairo[7])}.`],
    ["إيه أرخص منطقة لشراء شقة في مصر 2026؟", `${low[1]} بوسيط ${fmt(low[3])} جنيه للمتر، وشقة غرفتين بتبدأ من ${fmt(low[6])} جنيه. السعر الأقل مش كفاية لوحده، فشوف مواعيد الاستلام والخدمات الموجودة دلوقتي.`],
    ["أسعار العقارات زادت كام في 2026؟", "معندناش رقم للسنة كلها، لأن تسجيلنا للأسعار بدأ في يونيو 2026. التقرير ده بيوريك الأسعار في نهاية السنة بس."],
    ["أقل مقدم لشقة في 2026 كام؟", `${countAr(d.downPayment[0][2], "مشروع", "مشروعين", "مشاريع", "واحد")} فيهم خطة من غير مقدم، و${d.downPayment[1][2]} مشروع المقدم فيهم لحد 5%. الخطة بتتغير حسب الوحدة، فأكدها قبل الحجز.`],
    ["سعر الفايدة في مصر كام في نهاية 2026؟", `حسب قرار البنك المركزي المصري يوم ${dateText(last[0], true)}: ${last[2]}% للإيداع و${last[3]}% للإقراض لليلة واحدة. والاجتماع اللي بعده يوم ${dateText(d.rateNextMeeting, true)}.`],
  ] : [
    ["What is the apartment price per m² in New Cairo at the end of 2026?", `The median is EGP ${fmt(cairo[3])} per m² on ${snapshot}, with a typical range of EGP ${fmt(cairo[4])} to ${fmt(cairo[5])}, across ${cairo[7]} projects.`],
    ["Which area is the cheapest for an apartment in 2026?", `The ${low[2]}, at a median of EGP ${fmt(low[3])} per m², with 2-bedroom apartments from EGP ${fmt(low[6])}. Check delivery dates and the services that exist today as well as the price.`],
    ["How much did Egyptian property prices rise in 2026?", "We do not have a full-year figure, because our price records start in June 2026. This report shows prices at the end of the year only."],
    ["What was the lowest down payment in 2026?", `${d.downPayment[0][2]} projects have a plan with no down payment, and ${d.downPayment[1][2]} start at 5% or less. Plans differ by home, so confirm before you reserve.`],
    ["What is the interest rate in Egypt at the end of 2026?", `After the Central Bank of Egypt decision of ${dateText(last[0], false)}: ${last[2]}% for overnight deposits and ${last[3]}% for lending. The next meeting is on ${dateText(d.rateNextMeeting, false)}.`],
  ];
  const url = `${SITE_URL}/${lang}/reports/${d.slug}`;
  return page({
    ar, title, description, answer, faq, sections: sections.join("\n"), path: `/reports/${d.slug}`,
    h1: ar ? "سوق العقارات في مصر 2026 بالأرقام" : "Egypt’s property market in 2026, in numbers",
    eyebrow: ar ? "تقرير السنة" : "Year in review", crumb: ar ? "سوق العقارات 2026" : "Market 2026",
    updated: d.snapshotDate, updatedLabel: ar ? "الأسعار بتاريخ:" : "Prices as of:",
    schema: [
      { "@context": "https://schema.org", "@type": "Report", headline: title, description, inLanguage: ar ? "ar-EG" : "en", datePublished: d.published, dateModified: d.published, author: { "@id": `${SITE_URL}/#organization` }, publisher: { "@id": `${SITE_URL}/#organization` }, mainEntityOfPage: { "@type": "WebPage", "@id": url } },
      { "@context": "https://schema.org", "@type": "Dataset", name: title, description, url, inLanguage: ar ? "ar-EG" : "en", creator: { "@id": `${SITE_URL}/#organization` }, temporalCoverage: d.snapshotDate, spatialCoverage: { "@type": "Place", name: "Egypt" }, isAccessibleForFree: true, license: "https://creativecommons.org/licenses/by/4.0/" },
    ],
  });
}

// ---- Delivery in 2027 (live) ----
const READY = /ready|immediate|\brtm\b|فوري|جاهز/i;
const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// { month } 1–12 when the text names one, { quarter } for "Q2 2027", else {}.
function deliveryPoint(text) {
  const value = String(text || "").toLowerCase();
  const quarter = value.match(/\bq([1-4])\b/);
  if (quarter) return { quarter: Number(quarter[1]), month: Number(quarter[1]) * 3 };
  const iso = value.match(/2027-(\d{1,2})/);
  const dmy = value.match(/(?:\d{1,2}[/-])?(\d{1,2})[/-]2027/);
  const named = MONTH_NAMES.findIndex((name) => new RegExp(`\\b${name}[a-z]*\\b`).test(value));
  const month = iso ? Number(iso[1]) : dmy ? Number(dmy[1]) : named >= 0 ? named + 1 : 0;
  return month >= 1 && month <= 12 ? { month } : {};
}

// "dated": a written 2027 date. "year": handover within 12 months of signing. "" otherwise.
function delivery2027(text) {
  const value = String(text || "").trim();
  if (!value || READY.test(value)) return "";
  const years = [...new Set(value.match(/20[2-4]\d/g) || [])];
  if (years.length) return years.length === 1 && deliveryYear(value) === "2027" ? "dated" : "";
  // A range or a choice ("1 to 4 years", "3, 6 or 12 months") is not one date.
  if (/\bor\b|\bto\b|up to|[–,]|\d\s*-\s*\d|\band\b|أو|لحد|من\s+\d/i.test(value)) return "";
  const months = durationMonths(value);
  return months && months <= 12 ? "year" : "";
}

function deliveryRows(projects) {
  const rows = { dated: [], year: [] };
  for (const project of projects || []) {
    const homes = (project.units || []).filter((unit) => !isCommercialUnit(unit) && num(unit.starting_price) > 0);
    const kinds = { dated: [], year: [] };
    for (const unit of homes) { const kind = delivery2027(unit.delivery_text); if (kind) kinds[kind].push(unit); }
    const kind = kinds.dated.length ? "dated" : kinds.year.length ? "year" : "";
    if (!kind) continue;
    const units = kinds[kind];
    const cheapest = units.reduce((best, unit) => (num(unit.starting_price) < num(best.starting_price) ? unit : best));
    const points = units.map((unit) => deliveryPoint(unit.delivery_text));
    rows[kind].push({
      project, units, from: num(cheapest.starting_price), cheapest, points,
      area: u.areaFor(u.projectLocation(project)),
      updated: units.map((unit) => String(unit.last_updated_at || "")).filter(Boolean).sort().pop() || "",
    });
  }
  for (const key of ["dated", "year"]) rows[key].sort((a, b) => a.from - b.from);
  return rows;
}

function whenText(row, ar) {
  const known = row.points.filter((point) => point.month).sort((a, b) => a.month - b.month);
  if (!known.length) return ar ? "خلال 2027" : "During 2027";
  const label = (point) => (point.quarter ? (ar ? `الربع ${["الأول", "التاني", "التالت", "الرابع"][point.quarter - 1]}` : `Q${point.quarter}`) : (ar ? AR_MONTHS : EN_MONTHS)[point.month - 1]);
  const a = label(known[0]);
  const b = label(known[known.length - 1]);
  return a === b ? `${a} 2027` : ar ? `من ${a} لـ ${b} 2027` : `${a} to ${b} 2027`;
}

function renderDelivery2027(projects, lang = "ar") {
  const ar = lang !== "en";
  const { dated, year } = deliveryRows(projects);
  const all = [...dated, ...year];
  if (dated.length < 3) return null;
  const cheapest = dated[0];
  // A location outside the named areas comes back in English; the Arabic table never shows it as is.
  const areaName = (row) => {
    if (!ar) return row.area.en || "";
    const label = u.OTHER_AREA_AR[row.area.slug] || row.area.ar || "";
    if (/[\u0600-\u06FF]/.test(label)) return label;
    return /maadi/i.test(u.projectLocation(row.project)) ? "المعادي" : "";
  };
  const projectName = (row) => (ar && u.arabicProjectName(row.project.slug)) || row.project.name;
  const updated = all.map((row) => row.updated).filter(Boolean).sort().pop() || "";
  const perArea = new Map();
  for (const row of dated) { const key = areaName(row); if (key) perArea.set(key, (perArea.get(key) || 0) + 1); }
  const areaText = [...perArea.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([label, n]) => (ar ? `${label} (${n})` : `${label} (${n})`)).join(ar ? "، " : ", ");
  const payText = (row) => {
    const down = u.percentValue(row.cheapest.down_payment_text);
    const years = u.yearsValue(row.cheapest.installments_text);
    const parts = [down === null ? "" : down === 0 ? (ar ? "من غير مقدم" : "No down payment") : ar ? `مقدم ${down}%` : `${down}% down`, years ? (ar ? `على ${countAr(years, "سنة", "سنتين", "سنين")}` : `${years} years`) : ""].filter(Boolean);
    return parts.join(ar ? " " : ", ") || "—";
  };
  const typesText = (row) => u.unitCategories({ units: row.units }).filter((key) => key !== "commercial").map((key) => u.CATEGORY_LABEL[key][ar ? 0 : 1]).join(ar ? "، " : ", ") || (ar ? "وحدات سكنية" : "Homes");
  const cells = (row, withDate) => [
    `<a href="${ar ? "" : "/en"}/projects/${escapeHtml(row.project.slug)}">${escapeHtml(projectName(row))}</a>${projectName(row) !== row.project.name ? `<small>${escapeHtml(row.project.name)}</small>` : ""}`,
    escapeHtml(areaName(row) || "—"), ...(withDate ? [escapeHtml(whenText(row, ar))] : []), escapeHtml(typesText(row)), `<b>${fmt(row.from)}</b>`, escapeHtml(payText(row)),
  ];
  const head = (withDate) => (ar ? ["المشروع", "المنطقة", ...(withDate ? ["الاستلام"] : []), "النوع", "السعر من (جنيه)", "خطة أقل سعر"] : ["Project", "Area", ...(withDate ? ["Delivery"] : []), "Type", "Price from (EGP)", "Plan at that price"]);
  const n = dated.length;
  const title = ar ? "مشاريع استلام 2027 في مصر: الأسعار وخطط التقسيط" : "Projects Delivering in 2027 in Egypt: Prices & Plans";
  const description = ar
    ? `${projectsAr(n)} ميعاد استلامهم 2027، الأسعار من ${fmt(cheapest.from)} جنيه. المنطقة وشهر الاستلام والمقدم لكل مشروع${updated ? `، تحديث ${dateText(updated.slice(0, 10), true)}` : ""}.`
    : `${n} projects with a 2027 delivery date, from EGP ${fmt(cheapest.from)}. Area, delivery month and payment plan for each${updated ? `, updated ${dateText(updated.slice(0, 10), false)}` : ""}.`;
  const yearNote = year.length ? (ar ? ` وكمان ${projectsAr(year.length)} بيستلموا خلال سنة من التعاقد.` : ` Another ${year.length} hand over within a year of signing.`) : "";
  const answer = ar
    ? `عندنا ${projectsAr(n)} ميعاد الاستلام المعلن فيهم سنة 2027، والأسعار بتبدأ من ${fmt(cheapest.from)} جنيه في ${projectName(cheapest)}.${yearNote}`
    : `We list ${n} projects with an announced 2027 delivery date, starting from EGP ${fmt(cheapest.from)} in ${cheapest.project.name}.${yearNote}`;
  const sections = (ar ? [
    h2("caution", "قبل ما تختار: الميعاد المعلن مش ضمان"),
    p("التواريخ دي اللي المطورين معلنينها، وممكن تتأخر. فاحسبها على أسوأ الظروف: لو بتدفع إيجار دلوقتي، خلي معاك فلوس 6 لـ 12 شهر زيادة."),
    p("ولما الاستلام يبقى قريب، ده بينعكس على الدفع. ممكن يبقى فيه دفعة عند الاستلام، ووديعة صيانة، وتشطيب لو الوحدة مش متشطبة."),
    h2("list", "المشاريع اللي ميعاد استلامها 2027"),
    p(`مرتبة من الأرخص.${areaText ? ` أكتر المناطق: ${escapeHtml(areaText)}.` : ""} السعر لأقل وحدة استلامها 2027 في المشروع، مش لأقل وحدة في المشروع كله.`),
    table(head(true), dated.map((row) => cells(row, true))),
    ...(year.length ? [h2("within-a-year", "مشاريع استلامها خلال سنة من التعاقد"), p("هنا المطور مكتبش تاريخ، وقال مدة بس. فاسأل: السنة بتبدأ من يوم الحجز ولا من يوم العقد؟"), table(head(false), year.map((row) => cells(row, false)))] : []),
    h2("goals", "استلام 2027 مناسب لمين؟"),
    list([
      "<strong>لو بتشتري للسكن:</strong> مناسب لو إيجارك الحالي ضاغط عليك أو ولادك داخلين مدرسة قريب. بس اتأكد إن الخدمات جوه المشروع شغالة، مش المبنى بس.",
      "<strong>لو للإيجار:</strong> الاستلام القريب بيقرب أول إيجار. قيس الطلب في المنطقة بنفسك، ومتعتمدش على رقم حد بيقولهولك.",
      "<strong>لو ناوي تبيع بعد فترة:</strong> السعر هنا غالبًا أعلى من مشروع لسه بيبدأ. راجع شروط التنازل قبل ما تمضي.",
    ]),
    p("ولو مش مستعجل ومحتاج قسط أصغر، مشروع استلامه 2029 أو 2030 ممكن يبقى أنسب ليك."),
    h2("checks", "5 حاجات تتأكد منها قبل الحجز"),
    list([
      "انزل الموقع بنفسك وشوف العمارة بتاعتك وصلت لفين، مش عمارة العينة.",
      "اطلب تاريخ الاستلام وفترة السماح مكتوبين في العقد.",
      "اسأل على تعويض التأخير: كام، وبيبدأ إمتى.",
      "اسأل المطور سلّم إيه قبل كده، وروح شوفه.",
      "احسب المبلغ اللي هتدفعه لحد الاستلام، مش المقدم بس.",
    ]),
    p('احسب القسط على <a href="/ar/tools/installment-calculator">حاسبة الأقساط</a>، والمصاريف اللي فوق السعر على <a href="/ar/tools/purchase-costs-calculator">حاسبة تكاليف الشراء</a>.'),
    h2("more", "صفحات قريبة"),
    p(`<a href="/ar/reports/${MARKET_SLUG}">سوق العقارات في 2026 بالأرقام</a> · <a href="/ar/price-index">مؤشر أسعار الشقق</a> · <a href="/guides/off-plan-buying-checklist/">قايمة المراجعة قبل الشراء تحت الإنشاء</a>`),
  ] : [
    h2("caution", "Before you choose: an announced date is not a guarantee"),
    p("These are the dates developers have announced, and they can slip. If you pay rent now, keep 6 to 12 extra months of it aside."),
    p("A close handover also changes what you pay. There may be a payment at delivery, a maintenance deposit, and finishing costs if the home is not finished."),
    h2("list", "Projects with a 2027 delivery date"),
    p(`Sorted from the cheapest.${areaText ? ` Most are in: ${escapeHtml(areaText)}.` : ""} The price is for the cheapest home delivering in 2027, not the cheapest in the whole project.`),
    table(head(true), dated.map((row) => cells(row, true))),
    ...(year.length ? [h2("within-a-year", "Projects handing over within a year of signing"), p("Here the developer gives a period, not a date. Ask whether the year starts from the reservation or from the contract."), table(head(false), year.map((row) => cells(row, false)))] : []),
    h2("goals", "Who does a 2027 delivery suit?"),
    list([
      "<strong>Buying to live in:</strong> a good fit if rent is a burden or your children start school soon. Check that the services inside the project are running, not only the building.",
      "<strong>Buying to rent out:</strong> an earlier handover brings the first rent closer. Check demand in the area yourself.",
      "<strong>Planning to resell:</strong> prices are often higher than in a project that has just launched. Read the transfer terms before you sign.",
    ]),
    p("If you are not in a hurry and need a smaller installment, a 2029 or 2030 delivery may suit you better."),
    h2("checks", "Five checks before you reserve"),
    list([
      "Visit the site and see how far your own building has got, not the show building.",
      "Ask for the delivery date and the grace period in the contract.",
      "Ask about compensation for delay: how much, and from when.",
      "Ask what the developer has already delivered, and go and see it.",
      "Add up everything you will pay until handover, not only the down payment.",
    ]),
    h2("more", "Related pages"),
    p(`<a href="/en/reports/${MARKET_SLUG}">Egypt’s property market in 2026</a> · <a href="/en/price-index">Apartment price index</a> · <a href="/en/guides/off-plan-buying-checklist/">Off-plan buying checklist</a>`),
  ]).join("\n");
  const faq = ar ? [
    ["إيه أرخص مشروع استلام 2027؟", `من المشاريع اللي عندنا: ${projectName(cheapest)}، والسعر بيبدأ من ${fmt(cheapest.from)} جنيه، والاستلام ${whenText(cheapest, true)}.`],
    ["كام مشروع استلامه 2027؟", `${projectsAr(n)} عندنا ليهم ميعاد مكتوب في 2027${year.length ? `، و${projectsAr(year.length)} كمان خلال سنة من التعاقد` : ""}. العدد بيتغير مع تحديث الأسعار.`],
    ["لو المطور اتأخر عن 2027 أعمل إيه؟", "ارجع للعقد: فيه غالبًا فترة سماح وبند تعويض. لو البند مش موجود، اطلبه قبل ما تمضي، وخلي محامي يراجع العقد."],
    ["استلام 2027 أحسن ولا استلام فوري؟", "الفوري تشوفه بعينك وتسكن على طول، بس غالبًا مقدمه أعلى أو تقسيطه أقصر. و2027 بيديك وقت تدفع، وقصاده احتمال التأخير."],
  ] : [
    ["What is the cheapest project delivering in 2027?", `Among the projects we list: ${cheapest.project.name}, from EGP ${fmt(cheapest.from)}, delivery ${whenText(cheapest, false)}.`],
    ["How many projects deliver in 2027?", `${n} of our projects have a written 2027 date${year.length ? `, and ${year.length} more hand over within a year of signing` : ""}. The number changes as prices are updated.`],
    ["What if the developer misses the 2027 date?", "Go back to the contract: there is often a grace period and a compensation clause. If there is none, ask for it before you sign, and have a lawyer review the contract."],
    ["Is a 2027 delivery better than a ready home?", "You can see a ready home and move in at once, but it often needs a higher down payment or a shorter plan. A 2027 delivery gives you time to pay, with the risk of delay."],
  ];
  return page({
    ar, title, description, answer, faq, sections, path: DELIVERY_PATH,
    h1: ar ? "مشاريع استلام 2027 في مصر" : "Projects delivering in 2027 in Egypt",
    eyebrow: ar ? "قايمة محدثة من المتاح عندنا" : "Live from our inventory", crumb: ar ? "استلام 2027" : "Delivery 2027",
    updated, updatedLabel: ar ? "آخر تحديث:" : "Last updated:",
    schema: [{ "@context": "https://schema.org", "@type": "ItemList", name: title, numberOfItems: n, itemListElement: dated.map((row, index) => ({ "@type": "ListItem", position: index + 1, name: row.project.name, url: `${SITE_URL}${ar ? "" : "/en"}/projects/${row.project.slug}` })) }],
  });
}

module.exports = { MARKET, MARKET_SLUG, DELIVERY_PATH, renderMarketReport, renderDelivery2027, deliveryRows, delivery2027, deliveryPoint };
