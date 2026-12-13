"use strict";

// /ar/tools: buyer calculators (Dec 2026, competitor comparison item 10). Each page is server-rendered
// with a worked example so crawlers and AI answers see real numbers; /calculators.js recalculates in
// the browser. Only plain arithmetic on what the visitor types: no fee is assumed that the site has not
// already stated (maintenance deposit 8–10% is on the homepage FAQ). Fees the owner has not confirmed
// (registration, commission) start at 0 and the visitor fills them in.

const { renderPage, breadcrumbSchema, escapeHtml, WHATSAPP_NUMBER } = require("./_seo-utils.cjs");

const fmt = (value) => new Intl.NumberFormat("en-US").format(Math.round(value));

function installment({ price, downPct, years, perYear }) {
  const down = price * (downPct / 100);
  const rest = price - down;
  const count = Math.max(1, Math.round(years * perYear));
  return { down, rest, count, each: rest / count };
}

function purchaseCosts({ price, maintenancePct, registration, other }) {
  const maintenance = price * (maintenancePct / 100);
  const extra = maintenance + registration + other;
  return { maintenance, extra, total: price + extra, share: price ? (extra / price) * 100 : 0 };
}

function rentalYield({ price, rent, months, costsPct }) {
  const gross = rent * months;
  const net = gross * (1 - costsPct / 100);
  return { gross, net, grossPct: price ? (gross / price) * 100 : 0, netPct: price ? (net / price) * 100 : 0, payback: net ? price / net : 0 };
}

const TOOLS = {
  "installment-calculator": {
    title: "حاسبة أقساط الشقة 2026: المقدم والقسط الشهري والربع سنوي",
    h1: "حاسبة أقساط الشقة",
    nav: "حاسبة الأقساط",
    lead: "اكتب سعر الوحدة ونسبة المقدم وسنين التقسيط، وتعرف المقدم كام والقسط كام شهري أو كل 3 شهور.",
    fields: [["price", "سعر الوحدة (جنيه)", 5000000], ["downPct", "المقدم %", 5], ["years", "سنين التقسيط", 8], ["perYear", "عدد الأقساط في السنة (12 شهري، 4 ربع سنوي)", 4]],
    compute: (v) => {
      const r = installment(v);
      return { rows: [["المقدم", `${fmt(r.down)} جنيه`], ["الباقي على الأقساط", `${fmt(r.rest)} جنيه`], ["عدد الأقساط", fmt(r.count)], ["القسط الواحد", `${fmt(r.each)} جنيه`]],
        answer: `شقة بـ ${fmt(v.price)} جنيه بمقدم ${v.downPct}% وتقسيط ${v.years} سنين على ${v.perYear === 12 ? "أقساط شهرية" : v.perYear === 4 ? "أقساط ربع سنوية" : `${v.perYear} أقساط في السنة`}: المقدم ${fmt(r.down)} جنيه، والقسط ${fmt(r.each)} جنيه.` };
    },
    notes: ["الحساب على أقساط متساوية من غير فوايد، زي أغلب أنظمة سداد المطورين.", "كتير من المشاريع فيها دفعة تانية بعد المقدم أو دفعة عند الاستلام، فاطلب جدول السداد كامل مكتوب.", "وديعة الصيانة مش داخلة هنا، احسبها في حاسبة تكاليف الشراء."],
    faq: [["القسط الشهري لشقة 5 مليون بمقدم 5% على 8 سنين كام؟", (() => { const r = installment({ price: 5000000, downPct: 5, years: 8, perYear: 12 }); return `المقدم ${fmt(r.down)} جنيه، والباقي ${fmt(r.rest)} جنيه على 96 قسط شهري، يعني حوالي ${fmt(r.each)} جنيه في الشهر، لو الأقساط متساوية ومن غير دفعات تانية.`; })()],
      ["القسط الربع سنوي أحسن ولا الشهري؟", "الإجمالي واحد لو مفيش فوايد. الربع سنوي بيبقى مبلغ أكبر كل 3 شهور، والشهري أسهل لو دخلك شهري. اختار اللي يناسب دخلك."]],
  },
  "purchase-costs-calculator": {
    title: "حاسبة تكاليف شراء الشقة: وديعة الصيانة والمصاريف فوق السعر",
    h1: "حاسبة تكاليف شراء الشقة",
    nav: "حاسبة تكاليف الشراء",
    lead: "سعر الوحدة مش كل اللي هتدفعه. احسب وديعة الصيانة وأي مصاريف تانية فوق السعر.",
    fields: [["price", "سعر الوحدة (جنيه)", 6000000], ["maintenancePct", "وديعة الصيانة %", 8], ["registration", "مصاريف التسجيل والتوثيق (جنيه)", 0], ["other", "مصاريف تانية: جراج، نادي، تشطيب (جنيه)", 0]],
    compute: (v) => {
      const r = purchaseCosts(v);
      return { rows: [["وديعة الصيانة", `${fmt(r.maintenance)} جنيه`], ["إجمالي فوق السعر", `${fmt(r.extra)} جنيه`], ["الإجمالي مع السعر", `${fmt(r.total)} جنيه`], ["الزيادة على السعر", `${r.share.toFixed(1)}%`]],
        answer: `شقة بـ ${fmt(v.price)} جنيه بوديعة صيانة ${v.maintenancePct}%: الوديعة ${fmt(r.maintenance)} جنيه، والإجمالي ${fmt(r.total)} جنيه قبل التسجيل وأي مصاريف تانية.` };
    },
    notes: ["وديعة الصيانة في أغلب المشاريع بين 8% و10% من سعر الوحدة، وبتتدفع قبل الاستلام أو معاه.", "مصاريف التسجيل والجراج والنادي بتختلف من مشروع للتاني، فاكتبها من عرض المطور.", "اطلب كل المصاريف مكتوبة قبل ما تدفع أي عربون."],
    faq: [["وديعة الصيانة كام؟", "في أغلب المشاريع بين 8% و10% من سعر الوحدة، وفي الساحل ممكن تبقى أعلى. بتتدفع قبل الاستلام أو معاه، فاحسبها في ميزانيتك من الأول."],
      ["إيه المصاريف اللي مش في السعر المعلن؟", "وديعة الصيانة، ومكان الجراج لو مش داخل في السعر، واشتراك النادي في بعض المشاريع، والتشطيب لو الوحدة نص تشطيب، ومصاريف التسجيل."]],
  },
  "rental-yield-calculator": {
    title: "حاسبة عائد الإيجار: العائد الإجمالي والصافي وسنين الاسترداد",
    h1: "حاسبة عائد إيجار الشقة",
    nav: "حاسبة عائد الإيجار",
    lead: "اكتب سعر الوحدة والإيجار الشهري المتوقع، وتعرف العائد في السنة وهتسترد تمنها في كام سنة.",
    fields: [["price", "سعر الوحدة (جنيه)", 5000000], ["rent", "الإيجار الشهري (جنيه)", 30000], ["months", "عدد الشهور المؤجرة في السنة", 11], ["costsPct", "مصاريف من الإيجار (صيانة، إدارة) %", 0]],
    compute: (v) => {
      const r = rentalYield(v);
      return { rows: [["الإيجار في السنة", `${fmt(r.gross)} جنيه`], ["العائد الإجمالي", `${r.grossPct.toFixed(1)}%`], ["العائد الصافي", `${r.netPct.toFixed(1)}%`], ["سنين الاسترداد", r.payback ? r.payback.toFixed(1) : "—"]],
        answer: `شقة بـ ${fmt(v.price)} جنيه بإيجار ${fmt(v.rent)} جنيه في الشهر لمدة ${v.months} شهر في السنة: العائد ${r.netPct.toFixed(1)}% في السنة، وبتسترد تمنها في حوالي ${r.payback.toFixed(1)} سنة.` };
    },
    notes: ["العائد تقديري ومش مضمون. الإيجار بيتغير حسب المنطقة والتشطيب والفرش.", "خلي في حسابك شهر أو اتنين فاضيين في السنة بين مستأجر والتاني.", "الحساب على سعر الشراء الكامل، مش على المقدم بس."],
    faq: [["عائد إيجار شقة 5 مليون بإيجار 30 ألف كام؟", (() => { const r = rentalYield({ price: 5000000, rent: 30000, months: 11, costsPct: 0 }); return `لو اتأجرت 11 شهر في السنة: الإيجار ${fmt(r.gross)} جنيه في السنة، يعني عائد ${r.grossPct.toFixed(1)}% قبل المصاريف، وتسترد تمنها في حوالي ${r.payback.toFixed(1)} سنة.`; })()],
      ["العائد الإجمالي والصافي الفرق بينهم إيه؟", "الإجمالي هو الإيجار السنوي على سعر الشقة. الصافي بعد ما تشيل الصيانة والإدارة وأي مصاريف، وده الرقم اللي يتقارن بعائد البنك."]],
  },
};

const crumbsFor = (slug) => [{ name: "الرئيسية", path: "/" }, { name: "الحاسبات", path: "/ar/tools" }, ...(slug ? [{ name: TOOLS[slug].h1, path: `/ar/tools/${slug}` }] : [])];

const TOOL_CSS = ".calc{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin:18px 0}.calc label{display:grid;gap:6px;font-weight:700;font-size:14px}.calc input{padding:11px 13px;border:1px solid var(--line);border-radius:12px;font:inherit;font-size:16px}.calc-out{padding:18px 20px;border-radius:18px;background:#fffaf1;border:1px solid var(--line)}.calc-out dl{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0}.calc-out dt{color:var(--muted);font-size:13px}.calc-out dd{margin:0;font-size:20px;font-weight:800;color:#14352a}.tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}@media(max-width:800px){.calc,.tools,.calc-out dl{grid-template-columns:1fr}}";

function renderTool(slug) {
  const tool = TOOLS[slug];
  if (!tool) return null;
  const values = Object.fromEntries(tool.fields.map(([key, , value]) => [key, value]));
  const result = tool.compute(values);
  const path = `/ar/tools/${slug}`;
  const others = Object.entries(TOOLS).filter(([key]) => key !== slug);
  const body = `<style>${TOOL_CSS}</style><main><p class="crumbs">${crumbsFor(slug).map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" ‹ ")}</p>
<h1>${escapeHtml(tool.h1)}</h1><p class="lead">${escapeHtml(tool.lead)}</p>
<form class="calc" data-calc="${escapeHtml(slug)}" onsubmit="return false">${tool.fields.map(([key, label, value]) => `<label>${escapeHtml(label)}<input name="${key}" type="number" inputmode="decimal" min="0" step="any" value="${value}"></label>`).join("")}</form>
<div class="calc-out" aria-live="polite"><p><strong data-calc-answer>${escapeHtml(result.answer)}</strong></p><dl>${result.rows.map(([label, value], index) => `<div><dt>${escapeHtml(label)}</dt><dd data-calc-row="${index}">${escapeHtml(value)}</dd></div>`).join("")}</dl></div>
<h2>خد بالك</h2><ul>${tool.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join("")}</ul>
<h2>أسئلة شائعة</h2>${tool.faq.map(([q, a]) => `<section><h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p></section>`).join("")}
<h2>حاسبات تانية</h2><p>${others.map(([key, other]) => `<a href="/ar/tools/${key}">${escapeHtml(other.h1)}</a>`).join(" · ")} · <a href="/ar/price-index">سعر متر الشقة في كل منطقة</a> · <a href="/ar/">كل المشاريع وأنظمة السداد</a></p>
<p class="note">الأرقام تقديرية للمساعدة في المقارنة. السعر ونظام السداد والمصاريف بيتأكدوا مع المطور وقت الطلب. <a href="https://wa.me/${WHATSAPP_NUMBER}">اسأل على واتساب عن جدول سداد وحدة معينة</a></p></main>
<script src="/calculators.js" defer></script>`;
  return renderPage({
    lang: "ar", title: tool.title, description: `${tool.lead} مثال: ${result.answer}`.slice(0, 300), path, body,
    schemas: [
      breadcrumbSchema(crumbsFor(slug)),
      { "@type": "WebApplication", name: tool.h1, url: `https://tycoons-inv.com${path}`, applicationCategory: "FinanceApplication", operatingSystem: "Any", inLanguage: "ar-EG", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "EGP" } },
      { "@type": "FAQPage", inLanguage: "ar-EG", mainEntity: tool.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
    ],
  });
}

function renderToolsIndex() {
  const path = "/ar/tools";
  const cards = Object.entries(TOOLS).map(([slug, tool]) => {
    const values = Object.fromEntries(tool.fields.map(([key, , value]) => [key, value]));
    return `<a class="card" href="/ar/tools/${slug}"><h2>${escapeHtml(tool.h1)}</h2><p>${escapeHtml(tool.lead)}</p><strong>${escapeHtml(tool.compute(values).answer)}</strong></a>`;
  }).join("");
  const body = `<style>${TOOL_CSS}</style><main><p class="crumbs">${crumbsFor("").map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" ‹ ")}</p>
<h1>حاسبات عقارية: الأقساط وتكاليف الشراء وعائد الإيجار</h1><p class="lead">قبل ما تحجز، احسب بنفسك: هتدفع كام مقدم وكام كل شهر، وإيه المصاريف فوق السعر، وهتكسب كام لو أجّرت. الحساب كله على جهازك، ومش بنحفظ أي حاجة.</p>
<div class="tools">${cards}</div><p class="note"><a href="/ar/price-index">سعر متر الشقة في كل منطقة</a> · <a href="/ar/">كل المشاريع وأنظمة السداد</a></p></main>`;
  return renderPage({
    lang: "ar", title: "حاسبات عقارية مجانية: الأقساط وتكاليف الشراء وعائد الإيجار", description: "احسب المقدم والقسط الشهري لأي شقة، ووديعة الصيانة والمصاريف فوق السعر، وعائد الإيجار وسنين الاسترداد.", path, body,
    schemas: [breadcrumbSchema(crumbsFor("")), { "@type": "ItemList", name: "حاسبات عقارية", itemListElement: Object.entries(TOOLS).map(([slug, tool], index) => ({ "@type": "ListItem", position: index + 1, name: tool.h1, url: `https://tycoons-inv.com/ar/tools/${slug}` })) }],
  });
}

module.exports = { TOOLS, renderTool, renderToolsIndex, installment, purchaseCosts, rentalYield };
