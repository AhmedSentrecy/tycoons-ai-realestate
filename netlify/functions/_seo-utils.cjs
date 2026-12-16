"use strict";
const { fillPriceTokens } = require("./_price-tokens.cjs");
const { unitPlan } = require("./_project-showcase.cjs");
const { publicUnit, hasInstallmentPrice, mean, uniqueUnits, unitInquiry, canonicalProjectSlug } = require("./_inventory-facts.cjs");
const { plansHtml, plansSentence, hasDiscountedPlan, projectPlanText } = require("./_payment-plans.cjs");
const { deliveryYear } = require("./_page-consistency.cjs");
const averageReport = require("../../content/new-cairo-prices-2026-11-23.json");
const { PRICE_REPORTS } = require("./_price-reports.cjs");

const { computeLive, fillLive, fillSections, fillAreaTokens, liveDate } = require("./_live-stats.cjs");
const { stripInternalNotes, arabicDisplay, arabicProse, unitsAr, projectsAr, countAr, isCommercialUnit, fitTitle, priceShortAr, yearsAr, availableAr, deliveryInAr } = require("./_display-text.cjs");
const { imgSrcAttrs, heroSrcAttrs } = require("./_images.cjs");
const { localizedProjectContent, renderSections: renderLocalizedSections, hasIndexableContent, hasOwnWrittenGuide, isProjectGuideArticle } = require("./_localized-project-content.cjs");
const { showcaseHtml } = require("./_project-showcase.cjs");
const { retheme, SKY_CSS } = require("./_site-theme.cjs");
const { headerLinks, footerLinksHtml, FOOTER_CSS, TOC_CSS, withToc } = require("./_site-nav.cjs");
// Arabic H1/title for the top projects (audit SEO-07); shared with the static and React pages.
const PROJECT_NAMES_AR = require("../../src/content/project-names-ar.json").projects;
const { developerContent } = require("./_developer-content.cjs");

const { renderSafeMarkdown, priceDateNoteHtml } = require("./_article-render.cjs");
const { buildProjectSchemas } = require("./_project-schema.cjs");
const { unitPath, findUnitByParam } = require("./_unit-url.cjs");
const { developerRank } = require("./_developer-rank.cjs");
const { devGroupKey, developerArabic, devInitials } = require("./_developer-names.cjs");

const SITE_URL = "https://tycoons-inv.com";
const WHATSAPP_NUMBER = "201110100025";

// The person behind the guides (E-E-A-T): shown as a byline on every guide and on /about,
// and named as the Article author in structured data. Details as Ahmed gave them (29 Oct 2026).
// Dec 2026: the author has his own page (/ar/authors/ahmed-mahmoud); bylines link there.
const AUTHOR_PATH = "/ar/authors/ahmed-mahmoud";
const GUIDE_AUTHOR = {
  id: `${SITE_URL}${AUTHOR_PATH}#person`,
  ar: { name: "أحمد محمود", role: "مؤسس Tycoons Investments", years: "خبرة 11 سنة في السوق العقاري المصري" },
  en: { name: "Ahmed Mahmoud", role: "Founder of Tycoons Investments", years: "11 years in the Egyptian property market" },
};

function guideAuthorSchema() {
  return {
    "@type": "Person",
    "@id": GUIDE_AUTHOR.id,
    name: GUIDE_AUTHOR.en.name,
    alternateName: GUIDE_AUTHOR.ar.name,
    jobTitle: "Founder",
    url: `${SITE_URL}${AUTHOR_PATH}`,
    worksFor: { "@id": `${SITE_URL}/#organization` },
    knowsAbout: ["New Cairo real estate", "North Coast real estate", "Sheikh Zayed real estate", "Off-plan property payment plans"],
  };
}

function guideBylineHtml(ar) {
  const a = ar ? GUIDE_AUTHOR.ar : GUIDE_AUTHOR.en;
  return `<p class="updated byline">${ar ? "كتبه وراجعه" : "Written and reviewed by"}: <a href="${AUTHOR_PATH}" rel="author">${a.name}</a> — ${a.role}${ar ? "، " : ", "}${a.years}</p>`;
}
const SUPABASE_URL =
  process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";

// Google Analytics 4 (public/ga4.js). A same-origin file, so the CSP below allows it.
// `defer`: analytics must not block the first paint (PageSpeed: 640 ms render-blocking, Nov 2026).
const GA4_TAG = '<script src="/ga4.js" defer></script>';

const CACHE_HEADERS = {
  "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
  // Netlify durable cache: one cached copy shared by every edge region, served stale while
  // it refreshes in the background. Cold misses (2–3 s server renders) then happen about once
  // per page per hour globally instead of per region, so Googlebot gets ~150 ms pages.
  // Each re-render loads the whole inventory from Supabase (~1.4 MB), so a longer window
  // keeps Supabase egress and Netlify function use down. A deploy (admin "rebuild") still purges it.
  "netlify-cdn-cache-control": "public, durable, s-maxage=3600, stale-while-revalidate=604800",
  "content-security-policy":
    "default-src 'self'; script-src 'self' https://www.googletagmanager.com; img-src 'self' https: data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self' https://coqnjymekrkoausiiytm.supabase.co https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com; frame-src https://www.google.com; frame-ancestors 'none'; base-uri 'self'",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
};

const AREAS = [
  // New Heliopolis (هليوبوليس الجديدة) is its own area next to El Shorouk (owner's decision, 14 Dec 2026).
  // Listed first so «SODIC East / New Heliopolis area» and similar locations land here.
  { slug: "new-heliopolis", ar: "هليوبوليس الجديدة", en: "New Heliopolis", match: /new heliopolis|هليوبوليس الجديد[ةه]/i },
  // «Al Shorouk» and «El Shorouk» are the same city: one page (Dec 2026); /ar/areas/al-shorouk 301s here.
  { slug: "el-shorouk", ar: "الشروق", en: "El Shorouk", match: /^(?:el|al) shorouk$/i },
  { slug: "alexandria", ar: "الإسكندرية", en: "Alexandria", match: /^alexandria$/i },
  { slug: "downtown-cairo", ar: "وسط القاهرة", en: "Downtown Cairo", match: /^downtown cairo$/i },
  { slug: "el-gouna", ar: "الجونة", en: "El Gouna", match: /^el gouna$/i },
  {
    slug: "mostakbal-city",
    ar: "مستقبل سيتي",
    en: "Mostakbal City",
    match: /mostakbal(?: city)?|مستقبل(?: سيتي)?/i,
  },
  {
    slug: "new-alamein",
    ar: "العلمين الجديدة",
    en: "New Alamein",
    match: /new alamein|العلمين الجديده|العلمين الجديدة/i,
  },
  {
    slug: "new-cairo",
    ar: "القاهرة الجديدة والتجمع",
    en: "New Cairo",
    match: /new cairo|fifth settlement|القاهره الجديده|القاهرة الجديدة|التجمع/i,
  },
  {
    slug: "north-coast",
    ar: "الساحل الشمالي",
    en: "North Coast",
    match: /north coast|sahel|الساحل|ras el|راس الحكمه|رأس الحكمة|sidi abdel|(?<!الجديده |الجديدة )العلمين/i,
  },
  {
    slug: "ain-sokhna",
    ar: "العين السخنة",
    en: "Ain Sokhna",
    match: /sokhna|السخنه|السخنة|galala|الجلاله|الجلالة/i,
  },
  {
    slug: "sheikh-zayed",
    ar: "الشيخ زايد",
    en: "Sheikh Zayed",
    match: /sheikh zayed|el sheikh zayed|new zayed|sodic west|الشيخ زايد|زايد الجديدة|زايد الجديده/i,
  },
  {
    slug: "new-capital",
    ar: "العاصمة الإدارية الجديدة",
    en: "New Capital",
    match: /new capital|administrative capital|العاصمه|العاصمة/i,
  },
  {
    slug: "october",
    ar: "السادس من أكتوبر",
    en: "6th of October",
    match: /6th of october|october|اكتوبر|أكتوبر/i,
  },
];

const AREA_FACTS = {
  "new-heliopolis": {
    contextEn: "New Heliopolis is a city in East Cairo next to El Shorouk, between the Cairo–Suez Road and the Cairo–Ismailia Road. Its compounds sit close to Madinaty and El Shorouk.",
    buyerNoteEn: "Compare where each project sits between the two roads and how far it is from El Shorouk's working services, because the daily drive matters more than the price per m².",
    context: "هليوبوليس الجديدة مدينة في شرق القاهرة بجانب الشروق، بين طريق السويس وطريق الإسماعيلية، وكمبونداتها قريبة من مدينتي والشروق.",
    buyerNote: "قارن مكان كل مشروع بين الطريقين وبُعده عن خدمات الشروق الشغالة، لأن المشوار اليومي بيفرق أكتر من سعر المتر.",
    // Direct answer to "هل … مناسبة للسكن أو الاستثمار؟" (Dec 2026): a verdict first, then the check.
    suitability: "مناسبة للسكن لو شغلك أو أهلك في شرق القاهرة وعايز كمبوند جديد جنب خدمات الشروق ومدينتي. ومناسبة للاستثمار على المدى الطويل أكتر من القصير، لأن المنطقة لسه بتتبني ومعظم الوحدات تسليمها على سنين. مش الاختيار الأنسب لو محتاج تسكن أو تأجّر على طول، فقارن تاريخ التسليم في كل مشروع قبل ما تقرر.",
    suitabilityEn: "It suits living if your work or family is in East Cairo and you want a new compound near the services of El Shorouk and Madinaty. As an investment it suits the long term more than the short term, because the area is still being built and most units deliver over several years. It is not the best choice if you need to move in or rent out right away, so compare each project's delivery date before you decide.",
  },
  "mostakbal-city": {
    contextEn: "Mostakbal City is a new city in East Cairo on the Cairo–Suez Road, covering about 5,200 feddans, with MIDAR as its master developer. It hosts more than 30 developers and 52 projects: some are delivered and lived in, others are still under construction with long payment plans.",
    buyerNoteEn: "The city is large and its phases are very different: some areas already have residents and working services, others are still construction sites. Where a project sits inside the city and the developer's delivery record matter more than the starting price.",
    context:
      "مستقبل سيتي مدينة جديدة في شرق القاهرة على طريق القاهرة–السويس، مساحتها حوالي 5,200 فدان، والمطور الرئيسي ليها شركة مدار (MIDAR). جواها أكتر من 30 مطور و52 مشروع، منهم مشاريع اتسلمت وفيها سكان، ومشاريع لسه بتتبني بخطط سداد طويلة.",
    buyerNote:
      "المدينة كبيرة والمراحل فيها مختلفة جدًا: فيه مناطق سكانها عايشين وخدماتها شغالة، ومناطق لسه أرض بتتبني. موقع المشروع جوه المدينة وسجل تسليم المطور أهم من سعر البداية.",
  },
  "new-alamein": {
    contextEn: "New Alamein is a new government-backed coastal city on the western North Coast, with year-round residential projects rather than only seasonal ones.",
    buyerNoteEn: "When comparing, separate year-round homes in New Alamein from seasonal units elsewhere on the North Coast, because usage and expected returns differ.",
    context:
      "العلمين الجديدة مدينة ساحلية جديدة غرب الساحل الشمالي بدعم حكومي، وفيها مشاريع سكنية دائمة مش موسمية بس زي باقي الساحل.",
    buyerNote:
      "فرّق وانت بتقارن بين وحدات للسكن الدائم في العلمين الجديدة ووحدات موسمية في باقي الساحل الشمالي، لأن نمط الاستخدام والعائد المتوقع مختلف.",
  },
  "new-cairo": {
    contextEn: "New Cairo and the Fifth Settlement are among the most complete areas of East Cairo for services, with the American University in Cairo (AUC), malls such as Cairo Festival City, and international schools and universities.",
    buyerNoteEn: "The area has some of the strongest rental and resale demand in East Cairo, especially for delivered or near-delivery projects.",
    context:
      "القاهرة الجديدة والتجمع الخامس من أكتر مناطق شرق القاهرة اكتمالاً من ناحية الخدمات — فيها الجامعة الأمريكية بالقاهرة (AUC)، مولات زي كايرو فيستيفال سيتي، ومدارس وجامعات دولية.",
    buyerNote:
      "المنطقة عليها طلب إيجاري وإعادة بيع من الأعلى في القاهرة الجديدة، خصوصاً في المشاريع المُسلَّمة أو القريبة من التسليم.",
  },
  "north-coast": {
    contextEn: "The North Coast is the strip of holiday villages along the Alexandria–Matrouh road, where most units are seasonal chalets and villas sold in early-booking phases before summer.",
    buyerNoteEn: "Separate personal use from seasonal rental and compare the unit's position inside the village and its distance from the beach, because these move the price more than the unit size.",
    context:
      "الساحل الشمالي شريط القرى السياحية على طريق الإسكندرية-مطروح، ومعظم الوحدات فيه شاليهات وفيلات موسمية بتتباع بنظام الحجز المبكر قبل الصيف.",
    buyerNote:
      "افرق بين الاستخدام الشخصي والتأجير الموسمي وانت بتقارن الموقع جوه القرية والمسافة من الشاطئ، لأنها بتأثر على السعر أكتر من مساحة الوحدة نفسها.",
  },
  "ain-sokhna": {
    contextEn: "Ain Sokhna is the closest beach to Cairo on the Gulf of Suez, which makes it a common choice for a weekend chalet instead of the longer trip to the North Coast.",
    buyerNoteEn: "Check the village's distance from the Sokhna highway and its winter services, because many villages reduce services outside summer.",
    context:
      "العين السخنة أقرب شاطئ للقاهرة على خليج السويس، وده بيخليها خيار شائع لشاليه ويك إند بدل رحلة الساحل الشمالي الأطول.",
    buyerNote:
      "راجع مسافة القرية عن طريق السخنة السريع وجودة الخدمة الشتوية، لأن كتير من القرى بتقلل خدماتها بره موسم الصيف.",
  },
  "sheikh-zayed": {
    contextEn: "Sheikh Zayed is West Cairo's extension next to 6th of October, with a mix of delivered compounds and new launches, close to malls such as Mall of Arabia and Hyper One.",
    buyerNoteEn: "The area has steady residential demand, so projects close to the main roads usually keep higher resale liquidity.",
    context:
      "الشيخ زايد امتداد غرب القاهرة بمحاذاة أكتوبر، وفيها خليط من الكمبوندات المُسلَّمة والمشاريع الجديدة، وقريبة من مولات زي مول العرب وهايبر وان.",
    buyerNote:
      "المنطقة عليها طلب سكني مستقر، فالمشاريع القريبة من المحاور الرئيسية عادة بتحافظ على سيولة إعادة بيع أعلى.",
  },
  "new-capital": {
    contextEn: "The New Administrative Capital is a city under construction east of Cairo, home to the Government District and the Iconic Tower, with most residential projects still in early or mid delivery stages.",
    buyerNoteEn: "Because many services are still being built, compare the project's real delivery date with the delivery of surrounding facilities before relying on the developer's schedule alone.",
    context:
      "العاصمة الإدارية الجديدة مدينة قيد الإنشاء شرق القاهرة، فيها الحي الحكومي والبرج الأيقوني، ومعظم مشاريعها السكنية لسه في مراحل تسليم مبكرة أو متوسطة.",
    buyerNote:
      "لأن كتير من الخدمات لسه بتتبني، قارن توقيت التسليم الفعلي للمشروع بجدول تسليم المرافق المحيطة قبل ما تعتمد على جدول المطور وحده.",
  },
  october: {
    contextEn: "6th of October is an established city west of Cairo with universities, industry and ready residential areas, and prices are usually lower than Sheikh Zayed at a similar distance from Cairo.",
    buyerNoteEn: "Ready or near-delivery projects in October are usually a cheaper option for buyers who want West Cairo on a lower budget than Zayed.",
    context:
      "السادس من أكتوبر مدينة راسخة غرب القاهرة فيها جامعات وصناعات ومناطق سكنية جاهزة، وأسعارها عادة أقل من زايد على نفس المسافة من القاهرة.",
    buyerNote:
      "المشاريع الجاهزة أو القريبة من التسليم في أكتوبر عادة بتوفر بديل أرخص لمن يريد سكن غرب القاهرة بميزانية أقل من زايد.",
  },
};

const GENERIC_AREA_FACTS = {
  contextEn: "This area is part of Tycoons' current inventory, and its project data is updated continuously.",
  buyerNoteEn: "Check how close each project is to the main roads and to services that already operate before comparing it with other areas.",
  context: "المنطقة دي من مناطق العرض الحالية في قاعدة بيانات Tycoons، وبتُحدَّث بيانات المشاريع فيها باستمرار.",
  buyerNote: "راجع قرب المشروع من الطرق الرئيسية والخدمات القائمة فعليًا قبل المقارنة بمناطق تانية.",
};

// Search Console-backed intent copy. Keep this limited to areas where real query
// data shows a clear need; generic area pages should not inherit keyword-heavy copy.
const AREA_SEARCH_CONTENT = {
  "mostakbal-city": {
    ar: {
      title: () => `كمبوندات المستقبل سيتي 2026: الخريطة والأسعار | Mostakbal`,
      // Search Console (Dec 2026): 367 impressions and a 0.8% CTR; the snippet now leads with the
      // numbers buyers search for (price per m², 2-bedroom start) from the live price index.
      description: ({ minFmt, plural, updated, index }) => index?.avgSqm
        ? `أسعار الشقق في المستقبل سيتي 2026: متوسط سعر المتر ${new Intl.NumberFormat("en-US").format(index.avgSqm)} جنيه${index.two ? ` وشقة ${index.two.ar} من ${new Intl.NumberFormat("en-US").format(index.two.from)} جنيه` : ""}. ${plural} بالخريطة وأنظمة السداد${updated ? ` (آخر تحديث ${updated})` : ""}.`
        : `كمبوندات المستقبل سيتي: ${plural} متاحة بأسعار من ${minFmt}${updated ? ` (آخر تحديث ${updated})` : ""}. الخريطة والطرق والمراحل وأنظمة السداد في صفحة واحدة.`,
      map: { heading: "خريطة مستقبل سيتي", query: "Mostakbal City, New Cairo, Egypt", locality: "Mostakbal City, New Cairo" },
      // Researched 29 Oct 2026 (master developer, press releases, Tycoons inventory). No external site names in the text.
      sections: [
        [
          "مستقبل سيتي في سطور",
          [
            "مستقبل سيتي (وناس كتير بتكتبها المستقبل سيتي أو مدينة المستقبل) مدينة من مدن الجيل الرابع في شرق القاهرة، والمطور الرئيسي ليها (Master Developer) شركة مدار للاستثمار والتنمية العمرانية. مدار مسؤولة عن المخطط العام والطرق والمرافق والخدمات الكبيرة، وبتبيع أراضي لمطورين تانيين يبنوا عليها كمبوندات كاملة. علشان كده هتلاقي في نفس المدينة أسماء زي Hassan Allam وMountain View وTatweer Misr وMadinet Masr وSODIC وPalm Hills.",
            "المساحة الكلية حوالي 5,200 فدان (حوالي 5,408 أكر)، وحسب مدار فيها أكتر من 30 شركة تطوير و52 مشروع. ده بيخليها من أكبر تجمعات المشاريع الجديدة في شرق القاهرة، وبيخلي المقارنة جواها مهمة: الفرق بين مشروع ومشروع في نفس المدينة ممكن يكون في الموقع والتسليم والسعر أكبر من الفرق بين مدينتين.",
            "الصفحة دي بتجمع اللي محتاج تعرفه قبل ما تختار: الموقع والطرق، المراحل، الخدمات اللي اتعملت واللي بتتبني، المطورين والمشاريع، أسعار البداية عندنا في Tycoons (بتتحدّث أوتوماتيك، آخر تحديث {{live:date}})، أنظمة السداد مع مثال لحساب القسط، والتسليم، ومين تناسبه المدينة. وتحت الصفحة كل المشاريع المتاحة عندنا بأسعارها ووحداتها."
          ]
        ],
        [
          "موقع مستقبل سيتي فين؟",
          [
            "مستقبل سيتي في شرق القاهرة على طريق القاهرة–السويس، تقريبًا بين الكيلو 46 والكيلو 51. جيرانها المباشرين مدينتي والشروق والعاصمة الإدارية الجديدة، وبتتحسب ضمن نطاق القاهرة الجديدة.",
            "المدينة محاطة بأربع محاور رئيسية: طريق السويس، والطريق الدائري الأوسطي، والطريق الدائري الإقليمي، ومحور الأمل. وفيه وصول لمحور محمد بن زايد وطريق الروبيكي، وده بيربطها بالتجمع الخامس والعاصمة والعين السخنة.",
            "المسافات التقريبية بالعربية في الأيام العادية: حوالي 10 دقايق للتجمع الخامس، وحوالي 15 دقيقة للعاصمة الإدارية، وحوالي 20 دقيقة لمطار القاهرة، وحوالي 45 دقيقة للعين السخنة. الأوقات دي بتختلف حسب مكان المشروع جوه المدينة، لأن المسافة من أول المدينة لآخرها مش صغيرة.",
            "مفيش محطة مونوريل أو قطار خفيف جوه المدينة نفسها لحد دلوقتي. أقرب محطات المونوريل والقطار الكهربائي على ناحية العاصمة الإدارية، فالعربية لسه هي الوسيلة الأساسية للتنقل."
          ]
        ],
        [
          "الماستر بلان ومراحل مستقبل سيتي",
          [
            "المدينة متقسمة لمراحل كبيرة. حسب مدار، المرحلة الأولى حوالي 1,490 أكر (حوالي 1,435 فدان)، وهي النواة السكنية الأقدم وقريبة من المنشآت التعليمية. المرحلة التالتة حوالي 1,607 أكر (حوالي 1,548 فدان) مناطق سكنية، وفيها منطقة ميركاتو التجارية. المرحلة الرابعة حوالي 1,875 أكر (حوالي 1,806 فدان) مناطق سكنية جديدة.",
            "عمليًا ده معناه إن المرحلة اللي المشروع فيها بتحدد حاجات كتير: هل فيه جيران وخدمات شغالة حواليك ولا لسه، والمسافة لطريق السويس والدائري الإقليمي، وسرعة ارتفاع الأسعار. المشاريع في المراحل الأقدم غالبًا أقرب للتسليم، والمشاريع في المراحل الجديدة أرخص في البداية وأطول في التقسيط.",
            "قبل ما تحجز، اطلب مكان المشروع بالظبط على الماستر بلان الحالي، وأقرب مدخل ليه، والمسافة لأقرب خدمة شغالة فعلًا، مش المخطط لها."
          ]
        ],
        [
          "الخدمات في مستقبل سيتي: اللي اتعمل واللي بيتبني",
          [
            "منطقة ميركاتو في المرحلة التالتة مول مفتوح وخدمات على حوالي 22 فدان، وفيها نقطة شرطة. وفي المرحلة الأولى مشروع ڤايبز على حوالي 17.5 فدان، وفيه صالة بادل مغطاة ومكيفة على حوالي فدان.",
            "في فبراير 2026 مدار بدأت تنفيذ 3 مشاريع خدمية كبيرة: مسجد كبير على حوالي 7 فدان يسع حوالي 5,000 مصلي، وحديقة أورانج بارك على حوالي 36 فدان فيها مسرح مفتوح لحوالي 2,000–2,500 شخص ومسارات مشي ومطاعم، ونادي اجتماعي رياضي على حوالي 42–45 فدان.",
            "النادي بيتعمل بالشراكة مع شركة تابعة لنادي سبورتنج الإسكندرية، باستثمارات أكتر من 3 مليار جنيه، والمرحلة الأولى منه مخطط تفتح في النص الأول من 2027، والعضويات بتفتح نهاية 2026.",
            "كمان فيه مدارس دولية جوه المدينة، وكمبوندات كبيرة فيها خدماتها الخاصة، زي المنطقة التجارية والإدارية في HAPTown بتاع Hassan Allam، والمنطقة التعليمية جوه Bloomfields بتاع Tatweer Misr. المستشفيات الكبيرة والجامعات الأقرب لسه برة المدينة في التجمع الخامس والشروق."
          ]
        ],
        [
          "خريطة مشاريع المستقبل سيتي والمطورين",
          [
            "من أكبر المشاريع في المدينة: Mountain View Aliva على حوالي 640 أكر، وBloomfields من Tatweer Misr على حوالي 415 أكر، وIl Bosco City من Misr Italia على حوالي 268 أكر، وHAPTown من Hassan Allam على حوالي 250 أكر، وThe Butterfly من Madinet Masr على حوالي 238 أكر.",
            "Hassan Allam عنده في المدينة أكتر من مشروع، زي The Great Lawn وPark Central Terraces وThe Valleys، وTatweer Misr عنده SCENES كمان، وSODIC عنده Eastvale، وPalm Hills عنده Capital Gardens، وMadinet Masr عنده Sarai على طريق السويس. وفيه مطورين تانيين زي Al Ahly Sabbour وWadi Degla وCornerstone وThe Land Developers.",
            "الدليل اللي تحت بيرتب المشاريع المتاحة عندنا حسب المطور، وكل مشروع ليه صفحة فيها الوحدات المتاحة وأسعارها ونظام السداد. ده دليل للمشاريع مش خريطة مساحية، فحدود كل مشروع ومرحلته بتتأكد من الماستر بلان الرسمي للمطور.",
          ]
        ],
        [
          "خريطة المستقبل سيتي بالمشاريع PDF",
          [
            "خريطة المستقبل سيتي بالمشاريع موجودة في البروشور الرسمي لشركة مدار (طبعة 2026)، وفيها 24 قطعة مرقّمة موزعة على المرحلة الأولى والتالتة والرابعة. ابعتلنا على واتساب ونبعتلك الخريطة PDF، ومعاها مكان المشروع اللي بتفكر فيه وأقرب مدخل ليه والمسافة لطريق السويس.",
            "مفتاح الأرقام على خريطة مدار (1 لـ 8): 1 ذا 101 (The 101) من Biography Developments بالشراكة مع المقاولون العرب، 2 جرين سكوير من الأهلي صبور، 3 زيزينيا من أرديك، 4 لافينير (L'Avenir) من الأهلي صبور، 5 نيوبوليس من وادي دجلة، 6 أريا من الأهلي صبور، 7 لا ميرادا من جراند بلازا، 8 تالدا من التعمير والإسكان للاستثمار العقاري.",
            "من 9 لـ 16: 9 بلوم فيلدز من تطوير مصر، 10 أوديسيا (The City of Odyssia) من الأهلي صبور، 11 كوميونيتيز 190 (Communities 190)، 12 هاب تاون من حسن علام، 13 إل بوسكو سيتي من مصر إيطاليا، 14 نيوم من المطورون العرب القابضة، 15 بيتا جرينز من بيتا إيجيبت، 16 ماونتن فيو أليفا.",
            "من 17 لـ 24: 17 ريد (Red) من كورنرستون، 18 آت إيست (At East) من الأهلي صبور، 19 أرض لسه من غير اسم مشروع تبع TAW، 20 بارك سنترال من حسن علام، 21 كوكون من ذا لاند ديفلوبرز، 22 ذا باترفلاي من مدينة مصر، 23 سمو بوليفارد من أدير وباراجون، 24 سيتيزن من القمزي.",
            "المشروع الواحد ممكن يظهر رقمه في أكتر من قطعة على الخريطة، زي أليفا (16) وأوديسيا (10). وبعض المشاريع المعروفة زي سراي وإيست فيل وكابيتال جاردنز مش ضمن الـ 24 قطعة دول، فاسأل عن مكانها بالاسم."
          ]
        ],
        [
          "كمبوندات ومولات المستقبل سيتي بأساميها",
          [
            "ناس كتير بتدور على المشروع باسمه العربي، فدي أشهر الكمبوندات والمولات في المستقبل سيتي ومين المطور بتاع كل واحد. المعلومات دي حسب المطورين وقت كتابة الصفحة، وأي مشروع موجود عندنا ليه صفحة فيها الوحدات المتاحة وأسعارها.",
            "كمبوند مونارك ريزيدنس (Monark Residence) من رويال للتطوير العقاري، على حوالي 40 أكر (حوالي 38 فدان)، وأغلب مساحته خضرا ومسطحات مياه، والعماير أرضي و6 أدوار. قريب من فيلات مدينتي ومن كمبوند أوديسيا. كمبوند سراي (Sarai) وذا باترفلاي (The Butterfly) من مدينة مصر، وبلوم فيلدز (Bloomfields) وسينز (SCENES) من تطوير مصر، وماونتن فيو أليفا (Aliva) من ماونتن فيو، وإيست فيل (Eastvale) من سوديك، وكابيتال جاردنز (Capital Gardens) من بالم هيلز.",
            "حسن علام عنده هاب تاون (HAPTown) وذا جريت لون (The Great Lawn) وبارك سنترال تيراسيز (Park Central Terraces) وذا فاليز (The Valleys). وفيه كمان سيتيزن (cityzen) من القمزي، ونيوم مستقبل سيتي (Nyoum) من المطورون العرب القابضة، وروزيل (Rosail) من خالد صبري القابضة، وزيزينيا المستقبل (Zizinia) من أرديك، وإل بوسكو سيتي (Il Bosco City) من مصر إيطاليا، وأوديسيا (Odyssia) من الأهلي صبور، ولا ميرادا (La Mirada) من جراند بلازا، وميفيدا جاردنز (Mivida Gardens) من إعمار مصر.",
            "كمبوند كوكون المستقبل سيتي (KUKŪN) من ذا لاند ديفلوبرز (The Land Developers)، على حوالي 6 كيلو من طريق السويس، وقريب من بلوم فيلدز وتالدا. فيه شقق وتاون هاوس، والتسليم المعلن حوالي 2030.",
            "المولات والمشاريع التجارية: مونت نابليوني (Montenapoleone / Via Montenapoleone) من ريبورتاج، فيه مول تجاري وإداري وطبي ووحدات سكنية على المحور الرئيسي للمدينة. ومول كوفلو (Coflow)، وناس كتير بتكتبه كوفولو، من تطوير مصر جوه بلوم فيلدز، وفيه مكاتب مخدومة وعيادات ومحلات. ومول ميوز (Muse) من المطورون العرب القابضة، وبالس مول (Pulse) من ميلي للتطوير، والتسليم المعلن 2027. وده غير ميركاتو التجاري بتاع مدار في المرحلة التالتة.",
            "لو المشروع اللي بتدور عليه مش ظاهر في القايمة تحت، ده معناه إن مفيش عندنا وحدات متاحة مؤكدة فيه دلوقتي. ابعتلنا اسمه على واتساب ونشوفلك آخر المتاح فيه أو في مشروع شبهه في نفس المرحلة."
          ]
        ],
        [
          "أهم الأماكن القريبة من مستقبل سيتي",
          [
            "مستقبل سيتي في نص شرق القاهرة، فقريبة من أماكن كتير الناس بتسأل عنها. الأوقات دي بالعربية في الأيام العادية وتقريبية، وبتختلف حسب مكان المشروع جوه المدينة.",
            "مدينتي: جنب المدينة على طول، وفيه مشاريع في مستقبل سيتي بتطل على فيلات مدينتي. فندق فور سيزونز مدينتي حوالي 10 دقايق. الرحاب والشروق: دقايق بالعربية، ونادي هليوبوليس في الشروق حوالي 20 دقيقة.",
            "التجمع الخامس والجامعة الأمريكية (AUC): التجمع حوالي 10 دقايق، والجامعة الأمريكية حوالي 10 لـ 15 دقيقة من المرحلة الأولى. كايرو فستيفال سيتي والتسعين الشمالي والجنوبي حوالي 20 لـ 30 دقيقة.",
            "العاصمة الإدارية الجديدة: حوالي 10 لـ 15 دقيقة لحي المال والأعمال ومحور محمد بن زايد، ومسجد الفتاح العليم ومطار العاصمة حوالي 15 دقيقة.",
            "المطارات والطرق: مطار القاهرة الدولي حوالي 20 دقيقة. مدينة بدر حوالي 25 لـ 30 دقيقة، والعين السخنة حوالي 45 لـ 60 دقيقة عن طريق السويس أو الجلالة.",
            "التعليم والصحة: فيه مدارس دولية جوه المدينة، والجامعات والمستشفيات الكبيرة الأقرب في التجمع الخامس والشروق ومدينتي. لو عندك أطفال، اسأل عن أقرب مدرسة شغالة فعلًا للمشروع اللي بتفكر فيه."
          ]
        ],
        [
          "أسعار مشاريع مستقبل سيتي 2026",
          [
            "{{live:asof}}",
            "{{live:prices}} الفرق بين مشروعين في نفس النوع والمساحة غالبًا بيرجع لاسم المطور، وقرب المشروع من الخدمات الشغالة، وميعاد التسليم، ومستوى التشطيب.",
            "دي أسعار تقسيط، وبتتغير مع كل طرح جديد. أسعار كل الوحدات المتاحة دلوقتي ظاهرة في صفحة كل مشروع تحت، وبنأكد السعر النهائي مع المطور قبل أي دفع."
          ]
        ],
        [
          "أنظمة السداد في مستقبل سيتي ومثال للقسط",
          [
            "مستقبل سيتي من أكتر المناطق اللي فيها مقدمات قليلة وتقسيط طويل، علشان أغلب المشاريع لسه تحت الإنشاء. عندنا دلوقتي أنظمة بمقدم 1.5% وتقسيط لحد 12 سنة في مشاريع زي The Butterfly وSarai وCapital Gardens، وأنظمة بمقدم 3% وتقسيط 12 سنة في Mountain View Aliva، وأنظمة بمقدم 5% وتقسيط 10 سنين في مشاريع Hassan Allam وEastvale وBloomfields.",
            "مثال: شقة بـ 8.3 مليون بمقدم 5%. المقدم حوالي 415 ألف جنيه، والباقي حوالي 7.9 مليون على 10 سنين، يعني حوالي 790 ألف في السنة، أو حوالي 197 ألف كل 3 شهور، أو حوالي 66 ألف في الشهر لو الأقساط متساوية. الجدول الحقيقي ممكن يكون فيه دفعة استلام أو دفعات سنوية أكبر.",
            "قبل ما تقارن نظامين، اسأل: هل السعر ده سعر تقسيط ولا كاش؟ هل فيه دفعة عند الاستلام؟ وكام وديعة الصيانة؟ لأن المقدم القليل ساعات بيتعوض بسعر أعلى أو دفعات أكبر بعدين."
          ]
        ],
        [
          "التسليم في مستقبل سيتي",
          [
            "المدينة فيها مشاريع اتسلمت وسكانها عايشين، ومشاريع لسه بتتبني. مثلًا Hassan Allam قال في مايو 2026 إن HAPTown فيه حوالي 3,000 وحدة، أغلبها اتباع، وجزء كبير منها اتسلم لأصحابه. وفي مشاريع تانية التسليم مقسم على مراحل بين 2026 و2030.",
            "لو محتاج تسكن قريب، دور على الوحدات الجاهزة أو اللي استلامها خلال سنة أو سنتين، وزور المرحلة المسكونة في نفس المشروع. ولو مش مستعجل، المراحل الجديدة بتديك سعر أقل وتقسيط أطول، بس بتستنى أكتر."
          ]
        ],
        [
          "مستقبل سيتي مناسبة لمين؟",
          [
            "للسكن: مناسبة للعائلات اللي عايزة كمبوند كبير بمساحات خضرا وسعر أقل من التجمع الخامس، ومش مانعين يستخدموا العربية يوميًا. مهم تختار مشروع قريب من الخدمات اللي اشتغلت فعلًا.",
            "للاستثمار: المدينة لسه بتكبر، وكل ما الخدمات تشتغل والسكان يزيدوا، الأسعار بتتحرك. الشقق الصغيرة والمتوسطة عند المطورين المعروفين هي الأسهل في إعادة البيع. بس العائد مش مضمون، والإيجار في المراحل الجديدة لسه محدود لحد ما المنطقة تتملي.",
            "العيوب اللي لازم تحسبها: مساحات كبيرة لسه بتتبني، والمواصلات العامة محدودة، ومستوى الخدمات بيختلف جدًا من مرحلة لمرحلة، وعدد المشاريع الكبير معناه منافسة كبيرة في إعادة البيع."
          ]
        ],
        [
          "أنواع الوحدات في مستقبل سيتي",
          [
            "المدينة فيها تقريبًا كل أنواع السكن: ستوديوهات وشقق صغيرة من حوالي 40 لـ 70 م² في مشاريع زي The Butterfly وSarai، وشقق غرفتين وتلاتة من حوالي 90 لـ 160 م²، ودوبلكس وبنتهاوس، وآي فيلا (شقق بجنينة أو روف في عمارة صغيرة)، وتاون هاوس وتوين هاوس من حوالي 150 لـ 280 م²، وفلل مستقلة بتوصل لأكتر من 300 م².",
            "الشقق الصغيرة هي الأرخص كنقطة دخول والأسهل في التأجير لما المنطقة تتملي. التاون هاوس هو أقرب طريقة لبيت بجنينة من غير سعر الفيلا المستقلة. والآي فيلا اختيار وسط بين الشقة والتاون هاوس.",
            "أغلب الوحدات بتتسلم نص تشطيب أو Core & Shell، وفيه مشاريع بتسلم متشطب بالكامل، زي مشاريع Hassan Allam اللي بيقول إنها Fully Finished. سعر التشطيب لازم يدخل في المقارنة."
          ]
        ],
        [
          "مستقبل سيتي ولا التجمع الخامس ولا العاصمة الإدارية؟",
          [
            "التجمع الخامس: أكمل منطقة في الخدمات والجامعات والمولات والمستشفيات، وأعلى طلب على الإيجار وإعادة البيع، بس سعر المتر فيه أعلى بوضوح، والمقدمات غالبًا أكبر.",
            "مستقبل سيتي: في النص بين التجمع والعاصمة. سعرها أقل من التجمع، والمطورين فيها كبار ومعروفين، وأنظمة السداد فيها من أطول الأنظمة في السوق. محتاجة صبر لحد ما الخدمات كلها تشتغل.",
            "العاصمة الإدارية: مشاريع كتير ومساحات واسعة، وقريبة من الحي الحكومي وحي المال والأعمال والمونوريل، بس السكن الفعلي فيها لسه بيبدأ. لو شغلك في العاصمة، مستقبل سيتي بتديك موقع قريب منها ومن التجمع في نفس الوقت."
          ]
        ],
        [
          "إزاي تختار مشروعك في مستقبل سيتي",
          [
            "1) حدد الميزانية الكاملة: المقدم والقسط وتكلفة التشطيب لو الوحدة مش متشطبة. 2) حدد هتسكن إمتى، لأن ده بيحدد المشروع والمرحلة. 3) اختار 3 مشاريع وقارن نفس نوع الوحدة ونفس المساحة تقريبًا بالسعر الكلي ونظام السداد وميعاد التسليم. 4) اسأل عن مكان المشروع في المدينة والمسافة لطريق السويس والخدمات الشغالة. 5) راجع سجل تسليم المطور في مشاريعه القديمة. 6) زور الموقع قبل ما تمضي.",
            "فريق Tycoons بيساعدك تقارن مشاريع مستقبل سيتي ببعض ومع التجمع والعاصمة، ويأكدلك آخر سعر وتوفر من المطور، ويرتبلك المعاينة. ابعتلنا الميزانية ونوع الوحدة على واتساب ونرجعلك بأنسب الاختيارات."
          ]
        ]
      ],
      faq: [
        [
          "موقع مستقبل سيتي فين؟",
          "في شرق القاهرة على طريق القاهرة–السويس، بين مدينتي والشروق والعاصمة الإدارية، ومحاطة بطريق السويس والدائري الأوسطي والدائري الإقليمي ومحور الأمل. على حوالي 10 دقايق من التجمع الخامس و15 دقيقة من العاصمة الإدارية بالعربية."
        ],
        [
          "مساحة مستقبل سيتي كام؟",
          "حوالي 5,200 فدان (حوالي 5,408 أكر) حسب مدار، المطور الرئيسي للمدينة، ومتقسمة لمراحل سكنية وتجارية."
        ],
        [
          "مين المطور الرئيسي لمستقبل سيتي؟",
          "شركة مدار للاستثمار والتنمية العمرانية هي الـ Master Developer، ومسؤولة عن المخطط والطرق والمرافق والخدمات الكبيرة. وجوه المدينة أكتر من 30 مطور تاني بيبنوا كمبوندات، منهم Hassan Allam وMountain View وTatweer Misr وMadinet Masr وSODIC وPalm Hills."
        ],
        [
          "أسعار مستقبل سيتي بتبدأ من كام في 2026؟",
          "أقل سعر عندنا دلوقتي في مستقبل سيتي {{live:min}}. {{live:prices}} الأسعار دي بتتحدّث أوتوماتيك (آخر تحديث {{live:date}}) وبتتأكد مع المطور وقت الطلب."
        ],
        [
          "أقل مقدم في مستقبل سيتي كام؟",
          "فيه مشاريع بمقدم 1.5% وتقسيط لحد 12 سنة، زي The Butterfly وSarai وCapital Gardens، وMountain View Aliva بمقدم 3% وتقسيط 12 سنة، وأغلب مشاريع Hassan Allam وSODIC بمقدم 5% وتقسيط 10 سنين."
        ],
        [
          "فيه وحدات استلام فوري في مستقبل سيتي؟",
          "أيوه، فيه مشاريع اتسلمت ومسكونة، زي أجزاء كبيرة من HAPTown، وبيتعرض فيها وحدات جاهزة أو إعادة بيع، بس غالبًا بمقدم أعلى من الوحدات تحت الإنشاء. ابعتلنا ونقولك المتاح دلوقتي."
        ],
        [
          "إيه الخدمات الموجودة في مستقبل سيتي؟",
          "فيه منطقة ميركاتو التجارية على حوالي 22 فدان، وصالة بادل مغطاة في ڤايبز، ومدارس دولية، وخدمات جوه الكمبوندات الكبيرة. وبيتبني مسجد كبير يسع حوالي 5,000 مصلي، وحديقة أورانج بارك على حوالي 36 فدان، ونادي رياضي اجتماعي مرحلته الأولى مخطط تفتح في 2027."
        ],
        [
          "هل فيه مونوريل أو مترو في مستقبل سيتي؟",
          "لحد دلوقتي مفيش محطة جوه المدينة نفسها. أقرب محطات المونوريل والقطار الكهربائي على ناحية العاصمة الإدارية، فالتنقل الأساسي بالعربية عن طريق السويس والدائري الأوسطي والإقليمي."
        ],
        [
          "مستقبل سيتي ولا التجمع الخامس؟",
          "التجمع الخامس أكمل في الخدمات والجامعات والإيجار، بس أغلى. مستقبل سيتي أرخص في سعر المتر، ومقدماتها أقل وتقسيطها أطول، بس محتاجة صبر لحد ما الخدمات تكمل. لو هتسكن قريب والميزانية تسمح، التجمع أسهل. ولو بتدور على سعر أقل ونظام سداد أطول، مستقبل سيتي أنسب."
        ],
        [
          "هل الاستثمار العقاري في مستقبل سيتي مناسب؟",
          "ممكن يناسب اللي يقبل فترة تطوير وتسليم ويستثمر على المدى المتوسط أو الطويل، بس العائد مش مضمون. اختار مطور معروف بسجل تسليم كويس، ومشروع قريب من الخدمات الشغالة، ونوع وحدة سهل في إعادة البيع زي الشقق المتوسطة."
        ],
        [
          "كمبوند كوكون المستقبل سيتي تبع مين؟",
          "كوكون (KUKŪN) من شركة ذا لاند ديفلوبرز (The Land Developers)، على حوالي 6 كيلو من طريق السويس وقريب من بلوم فيلدز وتالدا، وفيه شقق وتاون هاوس."
        ],
        [
          "مول كوفلو (كوفولو) في المستقبل سيتي فين؟",
          "مول كوفلو (Coflow) من تطوير مصر جوه مشروع بلوم فيلدز في المستقبل سيتي، وفيه مكاتب مخدومة وعيادات ومحلات."
        ],
        [
          "كمبوند مونارك ريزيدنس المستقبل سيتي تبع مين؟",
          "مونارك ريزيدنس من رويال للتطوير العقاري، على حوالي 40 أكر (حوالي 38 فدان) في المستقبل سيتي، قريب من فيلات مدينتي وكمبوند أوديسيا. الوحدات المتاحة عندنا وأسعارها في صفحة المشروع."
        ],
        [
          "إيه أقرب الأماكن لمستقبل سيتي؟",
          "مدينتي جنبها على طول، والرحاب والشروق دقايق، والتجمع الخامس حوالي 10 دقايق، والجامعة الأمريكية حوالي 10 لـ 15 دقيقة، والعاصمة الإدارية حوالي 15 دقيقة، ومطار القاهرة حوالي 20 دقيقة."
        ],
        [
          "فين ألاقي خريطة المستقبل سيتي بالمشاريع PDF؟",
          "الخريطة الرسمية في بروشور مدار، وفيها 24 قطعة مرقّمة: بلوم فيلدز رقم 9، وهاب تاون 12، وأليفا 16، وبارك سنترال 20، وذا باترفلاي 22. المفتاح كامل في الصفحة دي، وبنبعتلك الخريطة PDF على واتساب مع مكان مشروعك وأقرب مدخل ليه."
        ]
      ],
    },
    en: {
      title: () => `Mostakbal City Prices 2026: Map & Compounds | Tycoons`,
      description: ({ minFmt, plural, updated, index }) => index?.avgSqm
        ? `Mostakbal City apartment prices 2026: median EGP ${new Intl.NumberFormat("en-US").format(index.avgSqm)}/m²${index.two ? `, ${index.two.en} from EGP ${new Intl.NumberFormat("en-US").format(index.two.from)}` : ""}. ${plural} with map and payment plans${updated ? ` (updated ${updated})` : ""}.`
        : `Mostakbal City map and compounds: ${plural} from ${minFmt}${updated ? ` (updated ${updated})` : ""}. Location, roads, phases and payment plans in one place.`,
      map: { heading: "Mostakbal City map", query: "Mostakbal City, New Cairo, Egypt", locality: "Mostakbal City, New Cairo" },
      sections: [
        [
          "Mostakbal City at a glance",
          [
            "Mostakbal City is a fourth-generation city in East Cairo. Its master developer, MIDAR for Investment and Urban Development, is responsible for the master plan, roads, utilities and the large public services, and sells land to other developers who build full compounds on it. That is why the same city includes names such as Hassan Allam, Mountain View, Tatweer Misr, Madinet Masr, SODIC and Palm Hills.",
            "The city covers about 5,200 feddans (about 5,408 acres) and, according to MIDAR, more than 30 developers and 52 projects. This makes it one of the largest clusters of new projects in East Cairo, so comparing within the city matters: two projects in Mostakbal City can differ more in location, delivery and price than two different cities.",
            "This page covers what you need before choosing: location and roads, phases, services that are open and those being built, developers and projects, our starting prices at Tycoons (updated automatically, last update {{live:date}}), payment plans with an installment example, delivery, and who the city suits. All projects available with us are listed below with their units and prices."
          ]
        ],
        [
          "Where is Mostakbal City?",
          [
            "Mostakbal City is in East Cairo on the Cairo–Suez Road, roughly between kilometre 46 and 51. Its direct neighbours are Madinaty, El Shorouk and the New Administrative Capital, and it is counted as part of greater New Cairo.",
            "The city is framed by four main roads: the Suez Road, the Middle Ring Road, the Regional Ring Road and the Al-Amal Axis, with access to the Mohamed Bin Zayed Axis and El Robiky Road towards the Fifth Settlement, the New Capital and Ain Sokhna.",
            "Approximate driving times on a normal day: about 10 minutes to the Fifth Settlement, 15 minutes to the New Capital, 20 minutes to Cairo International Airport and 45 minutes to Ain Sokhna. Times vary with the project's position, because the city itself is large.",
            "There is no monorail or LRT station inside the city yet. The nearest monorail and LRT stations are on the New Capital side, so a car remains the main way to get around."
          ]
        ],
        [
          "Mostakbal City master plan and phases",
          [
            "According to MIDAR, phase one covers about 1,490 acres and is the oldest residential core near the education facilities; phase three covers about 1,607 acres of residential districts and includes the Mercato commercial area; phase four covers about 1,875 acres of new residential districts.",
            "In practice, the phase decides a lot: whether neighbours and services already exist around you, the distance to the Suez Road and the Regional Ring Road, and how fast prices move. Projects in older phases are usually closer to delivery; projects in newer phases start cheaper with longer plans.",
            "Before reserving, ask for the project's exact position on the current master plan, its nearest entrance and the distance to the nearest service that is actually open, not only planned."
          ]
        ],
        [
          "Services in Mostakbal City: open and under construction",
          [
            "Mercato in phase three is an open-air mall and services area of about 22 acres, including a police station. In phase one, Vibes covers about 17.5 feddans and includes an indoor, air-conditioned padel hall.",
            "In February 2026 MIDAR broke ground on three large projects: a grand mosque on about 7 feddans for about 5,000 worshippers; Orange Park on about 36 feddans with an open-air theatre for about 2,000–2,500 people, walking trails and restaurants; and a social and sports club on about 42–45 feddans.",
            "The club is being developed with a company owned by Alexandria Sporting Club, with an investment of more than EGP 3 billion. Its first phase is planned to open in the first half of 2027, with memberships opening at the end of 2026.",
            "The city also has international schools, and the large compounds bring their own services, such as the commercial and office district in Hassan Allam's HAPTown and the education zone inside Tatweer Misr's Bloomfields. The main hospitals and universities are still outside the city, in the Fifth Settlement and El Shorouk."
          ]
        ],
        [
          "Mostakbal City projects and developers map",
          [
            "Among the largest projects: Mountain View Aliva on about 640 acres, Bloomfields by Tatweer Misr on about 415 acres, Il Bosco City by Misr Italia on about 268 acres, HAPTown by Hassan Allam on about 250 acres and The Butterfly by Madinet Masr on about 238 acres.",
            "Hassan Allam has several projects in the city, including The Great Lawn, Park Central Terraces and The Valleys; Tatweer Misr also has SCENES; SODIC has Eastvale; Palm Hills has Capital Gardens; and Madinet Masr has Sarai on the Suez Road. Other developers include Al Ahly Sabbour, Wadi Degla, Cornerstone and The Land Developers.",
            "The directory below groups the projects available with us by developer; each project page lists its available units, prices and payment plans. It is a project directory, not a surveyed plan: confirm each project's boundaries and phase on the developer's official master plan."
          ]
        ],
        [
          "Mostakbal City map with projects",
          [
            "MIDAR's official 2026 brochure map numbers 24 development plots across phases one, three and four of Mostakbal City. Use the key below to find a compound on that map, or message us on WhatsApp for the map as a PDF with your project's position and nearest gate.",
            "Plots 1 to 8: 1 The 101 by Biography Developments in partnership with Arab Contractors, 2 Green Square by Al Ahly Sabbour, 3 Zizinia by ARDIC, 4 L'Avenir by Al Ahly Sabbour, 5 Neopolis by Wadi Degla, 6 Aria by Al Ahly Sabbour, 7 La Mirada by Grand Plaza and 8 Talda by Al Taameer Wal Iskan Real Estate Investment.",
            "Plots 9 to 16: 9 Bloomfields by Tatweer Misr, 10 The City of Odyssia by Al Ahly Sabbour, 11 Communities 190, 12 HAPTown by Hassan Allam, 13 Il Bosco City by Misr Italia, 14 Nyoum by Arab Developers Holding, 15 Beta Greens by Beta Egypt and 16 Aliva by Mountain View.",
            "Plots 17 to 24: 17 Red by Cornerstone, 18 At East by Al Ahly Sabbour, 19 an unnamed TAW plot, 20 Park Central by Hassan Allam, 21 KUKŪN by The Land Developers, 22 The Butterfly by Madinet Masr, 23 Sumou Boulevard by Adeer and Paragon and 24 Cityzen by Al Qamzi.",
            "One project can cover several plots on the map, as Aliva (16) and Odyssia (10) do. Some well-known projects, such as Sarai, Eastvale and Capital Gardens, are not among these 24 numbered plots, so ask for their position by name."
          ]
        ],
        [
          "Mostakbal City compounds and malls by name",
          [
            "Many buyers search for a project by name, so here are the best-known compounds and malls in Mostakbal City and the developer behind each one. The details are as stated by the developers at the time of writing; every project available with us has its own page with live units and prices.",
            "Monark Residence by Royal Development covers about 40 acres, most of it green space and water features, with ground-plus-six buildings, close to the Madinaty villas and Odyssia. Sarai and The Butterfly are by Madinet Masr, Bloomfields and SCENES by Tatweer Misr, Aliva by Mountain View, Eastvale by SODIC and Capital Gardens by Palm Hills.",
            "Hassan Allam has HAPTown, The Great Lawn, Park Central Terraces and The Valleys. The city also has cityzen by Al Qamzi, Nyoum Mostakbal City by Arab Developers Holding, Rosail by Khaled Sabry Holding, Zizinia by ARDIC, Il Bosco City by Misr Italia, Odyssia by Al Ahly Sabbour, La Mirada by Grand Plaza and Mivida Gardens by Emaar Misr.",
            "KUKŪN Mostakbal City is by The Land Developers, about 6 km from the Suez Road near Bloomfields and Talda, with apartments and townhouses and an announced delivery around 2030.",
            "Malls and commercial projects: Montenapoleone (Via Montenapoleone) by Reportage combines a retail, office and medical mall with homes on the city's main axis; Coflow by Tatweer Misr sits inside Bloomfields with serviced offices, clinics and shops; Muse Mall is by Arab Developers Holding; and Pulse Mall by Melee Developments has an announced 2027 delivery. MIDAR's own Mercato is in phase three.",
            "If the project you want is not in the list below, we have no confirmed available units in it right now. Send us its name on WhatsApp and we will check the latest availability there or in a similar project in the same phase."
          ]
        ],
        [
          "What is near Mostakbal City",
          [
            "Mostakbal City sits in the middle of East Cairo, close to many places buyers ask about. Driving times below are approximate on a normal day and depend on where the project sits inside the city.",
            "Madinaty is right next door, and some Mostakbal City projects overlook the Madinaty villas; the Four Seasons Madinaty is about 10 minutes away. Rehab and El Shorouk are minutes away, and the Heliopolis Club in El Shorouk is about 20 minutes away.",
            "The Fifth Settlement is about 10 minutes away and the American University in Cairo (AUC) about 10–15 minutes from phase one. Cairo Festival City and the North and South 90th Street are about 20–30 minutes away.",
            "The New Administrative Capital's business district and the Mohamed Bin Zayed Axis are about 10–15 minutes away, and the Al-Fattah Al-Aleem Mosque and the Capital International Airport about 15 minutes.",
            "Cairo International Airport is about 20 minutes away, Badr City about 25–30 minutes, and Ain Sokhna about 45–60 minutes via the Suez Road or the Galala road.",
            "There are international schools inside the city, while the nearest large universities and hospitals are in the Fifth Settlement, El Shorouk and Madinaty. If you have children, ask for the nearest school that is actually open for the project you are considering."
          ]
        ],
        [
          "Mostakbal City prices 2026",
          [
            "{{live:asof}}",
            "{{live:prices}} Differences between similar units usually come from the developer, proximity to open services, the delivery date and the finishing.",
            "These are installment prices and they change with every new launch. Current prices for every available unit are on each project page below, and we reconfirm the final price with the developer before any payment."
          ]
        ],
        [
          "Payment plans in Mostakbal City, with an example",
          [
            "Mostakbal City has some of the lowest down payments and longest plans in the market, because most projects are still under construction. We currently have plans from 1.5% down over up to 12 years (The Butterfly, Sarai, Capital Gardens), 3% down over 12 years (Mountain View Aliva) and 5% down over 10 years (Hassan Allam's projects, Eastvale, Bloomfields).",
            "Example: an EGP 8.3 million apartment with 5% down. The down payment is about EGP 415,000 and the remaining 7.9 million over 10 years is about 790,000 a year, about 197,000 a quarter or about 66,000 a month with equal installments. The actual schedule may include a delivery payment or larger annual payments.",
            "Before comparing two plans, ask whether the price is an installment or cash price, whether there is a payment on delivery, and how much the maintenance deposit is: a low down payment is sometimes balanced by a higher price or larger later payments."
          ]
        ],
        [
          "Delivery in Mostakbal City",
          [
            "The city has delivered, lived-in projects as well as projects under construction. In May 2026, for example, Hassan Allam said HAPTown has about 3,000 units, most of them sold and a large part already handed over. Other projects deliver in phases between 2026 and 2030.",
            "If you need to move in soon, look for ready or near-delivery units and visit the inhabited phase of the same project. If you are not in a hurry, newer phases give a lower price and a longer plan, with a longer wait."
          ]
        ],
        [
          "Who is Mostakbal City for?",
          [
            "To live in: families who want a large compound with green space at a lower price than the Fifth Settlement and do not mind driving daily. Choose a project close to services that are already open.",
            "To invest: the city is still growing, and prices tend to move as services open and residents arrive. Small and mid-size apartments from well-known developers are the easiest to resell. Returns are not guaranteed, and rental demand in new phases stays limited until the area fills up.",
            "Drawbacks to weigh: large areas are still being built, public transport is limited, service levels differ a lot between phases, and the number of projects means strong competition on resale."
          ]
        ],
        [
          "Unit types in Mostakbal City",
          [
            "The city offers almost every home type: studios and small apartments of about 40–70 m² in projects such as The Butterfly and Sarai, two- and three-bedroom apartments of about 90–160 m², duplexes and penthouses, i-villas (garden or roof units in low-rise buildings), townhouses and twin houses of about 150–280 m², and standalone villas above 300 m².",
            "Small apartments are the cheapest entry point and the easiest to rent once the area fills up; townhouses are the closest thing to a house with a garden without the price of a standalone villa; i-villas sit between an apartment and a townhouse.",
            "Most units are delivered semi-finished or core and shell, while some projects deliver fully finished homes, such as Hassan Allam's. Finishing costs belong in any comparison."
          ]
        ],
        [
          "Mostakbal City, the Fifth Settlement or the New Capital?",
          [
            "The Fifth Settlement is the most complete area for services, universities, malls and hospitals, with the strongest rental and resale demand, but its price per square metre is clearly higher and down payments are usually larger.",
            "Mostakbal City sits between the Fifth Settlement and the New Capital. It is cheaper than the Fifth Settlement, its developers are large and well known, and its payment plans are among the longest on the market; it needs patience until all services open.",
            "The New Capital has many projects and wide spaces close to the government district, the business district and the monorail, but actual living there is only starting. If you work in the New Capital, Mostakbal City puts you close to both it and the Fifth Settlement."
          ]
        ],
        [
          "How to choose your Mostakbal City project",
          [
            "1) Set your full budget: down payment, installments and finishing costs if the unit is not finished. 2) Decide when you will move in, because that decides the project and phase. 3) Shortlist three projects and compare the same unit type and similar size by total price, payment plan and delivery date. 4) Ask where the project sits in the city, its distance to the Suez Road and the services that are open. 5) Check the developer's delivery record on past projects. 6) Visit the site before signing.",
            "The Tycoons team helps you compare Mostakbal City projects with each other and with New Cairo and the New Capital, reconfirms the latest price and availability with the developer and arranges site visits. Send us your budget and unit type on WhatsApp and we will come back with the best options."
          ]
        ]
      ],
      faq: [
        [
          "Where is Mostakbal City located?",
          "In East Cairo on the Cairo–Suez Road, between Madinaty, El Shorouk and the New Administrative Capital, framed by the Suez Road, the Middle Ring Road, the Regional Ring Road and the Al-Amal Axis. It is about 10 minutes from the Fifth Settlement and 15 minutes from the New Capital by car."
        ],
        [
          "How big is Mostakbal City?",
          "About 5,200 feddans (about 5,408 acres) according to MIDAR, the city's master developer, divided into residential and commercial phases."
        ],
        [
          "Who is the master developer of Mostakbal City?",
          "MIDAR for Investment and Urban Development is the master developer, responsible for the plan, roads, utilities and the main services. More than 30 other developers build compounds inside the city, including Hassan Allam, Mountain View, Tatweer Misr, Madinet Masr, SODIC and Palm Hills."
        ],
        [
          "What are Mostakbal City prices in 2026?",
          "Our lowest price in Mostakbal City today is {{live:min}}. {{live:prices}} These prices update automatically (last update {{live:date}}) and are reconfirmed with the developer at the time of request."
        ],
        [
          "What is the lowest down payment in Mostakbal City?",
          "Some projects start at 1.5% down with up to 12 years, such as The Butterfly, Sarai and Capital Gardens; Mountain View Aliva offers 3% down over 12 years, and most Hassan Allam and SODIC projects 5% down over 10 years."
        ],
        [
          "Are there ready-to-move units in Mostakbal City?",
          "Yes. Some projects are delivered and lived in, such as large parts of HAPTown, where ready and resale units come up, usually with a higher down payment than off-plan units. Message us for what is available now."
        ],
        [
          "What services are in Mostakbal City?",
          "The Mercato commercial area of about 22 acres, an indoor padel hall at Vibes, international schools and services inside the large compounds. Under construction: a grand mosque for about 5,000 worshippers, Orange Park on about 36 feddans and a social and sports club whose first phase is planned for 2027."
        ],
        [
          "Is there a monorail or metro in Mostakbal City?",
          "Not inside the city yet. The nearest monorail and LRT stations are on the New Capital side, so getting around is mainly by car via the Suez Road and the Middle and Regional Ring Roads."
        ],
        [
          "Mostakbal City or the Fifth Settlement?",
          "The Fifth Settlement is more complete for services, universities and rentals, but more expensive. Mostakbal City is cheaper per square metre, with lower down payments and longer plans, but needs patience until services are complete. If you will move in soon and the budget allows, the Fifth Settlement is easier; for a lower price and a longer plan, Mostakbal City fits better."
        ],
        [
          "Is Mostakbal City good for property investment?",
          "It can suit buyers who accept a development and delivery period and invest over the medium or long term, but returns are not guaranteed. Choose a developer with a good delivery record, a project close to open services and a unit type that is easy to resell, such as a mid-size apartment."
        ],
        [
          "Who is the developer of KUKŪN Mostakbal City?",
          "KUKŪN is by The Land Developers, about 6 km from the Suez Road near Bloomfields and Talda, with apartments and townhouses."
        ],
        [
          "Where is Coflow Mall in Mostakbal City?",
          "Coflow is by Tatweer Misr inside the Bloomfields project in Mostakbal City, with serviced offices, clinics and shops."
        ],
        [
          "What is near Mostakbal City?",
          "Madinaty is next door, Rehab and El Shorouk are minutes away, the Fifth Settlement about 10 minutes, AUC about 10–15 minutes, the New Capital about 15 minutes and Cairo International Airport about 20 minutes."
        ],
        [
          "Where can I get a Mostakbal City map with projects (PDF)?",
          "MIDAR's official brochure map numbers 24 plots; for example Bloomfields is 9, HAPTown 12, Aliva 16, Park Central 20 and The Butterfly 22. The full key is on this page, and we send the map as a PDF on WhatsApp with your project's position and nearest gate."
        ]
      ],
    },
  },
};
// New Cairo, North Coast and Sheikh Zayed long-form guides live in their own file.
Object.assign(AREA_SEARCH_CONTENT, require("./_area-guides.cjs").AREA_GUIDES);

// Project-specific answers are only enabled where Search Console shows a
// distinct intent that the live inventory can answer safely. Values such as
// prices and option counts are always derived from the current data load.
const PROJECT_SEARCH_CONTENT = {
  "mountain-view-icity-october--mountain-view": {
    ar: {
      title: ({ project }) => `${project.name} — الأسعار والموقع والوحدات | Tycoons`,
      description: ({ project, location, priceSummary, unitCount }) => `${project.name} من ${project.developer} في ${location}. ${priceSummary} ${unitCount ? `قارن ${unitCount} خيار متاح وخطط السداد والتسليم` : "اطلب أحدث الأسعار وخطط السداد"}، مع توضيح طريقة التأكد من الموقع والـmaster plan.`,
      sections: ({ project, location, priceSummary }) => [
        [`أسعار ${project.name}`, `${priceSummary} الأرقام مبنية على الوحدات الظاهرة حاليًا في قاعدة بيانات Tycoons، وبتتأكد مع المطور وقت الطلب لأن الأسعار والتوفر بيتغيروا.`],
        [`موقع ${project.name} والـmaster plan`, `سجل Tycoons بيصنّف المشروع في ${location}. لتحديد المرحلة والقطعة وأقرب مدخل بدقة، راجع الـmaster plan الرسمي الصادر من ${project.developer} قبل الحجز؛ الصفحة دي للمقارنة بين الوحدات وليست خريطة مساحية.`],
      ],
      faq: ({ project, location, priceSummary }) => [
        [`ما هي أسعار ${project.name}؟`, `${priceSummary} السعر النهائي والتوفر بيتأكدوا مع المطور وقت الطلب.`],
        [`أين يقع ${project.name}؟`, `المشروع مسجل عندنا في ${location}. موقع المرحلة والمدخل يختلف، لذلك راجع المخطط الرسمي للمطور قبل الحجز.`],
        [`فين ألاقي master plan ${project.name}؟`, `استخدم النسخة الرسمية من ${project.developer} لتأكيد المراحل والمداخل. الصفحة تعرض الوحدات والأسعار للمقارنة ولا تستبدل المخطط المساحي الرسمي.`],
      ],
    },
    en: {
      title: ({ project }) => `${project.name} — prices, location and units | Tycoons`,
      description: ({ project, location, priceSummary, unitCount }) => `${project.name} by ${project.developer} in ${location}. ${priceSummary} ${unitCount ? `Compare ${unitCount} available options, payment plans and delivery` : "Request current prices and payment plans"}, with guidance on confirming the location and master plan.`,
      sections: ({ project, location, priceSummary }) => [
        [`${project.name} prices`, `${priceSummary} These figures come from units currently listed in the Tycoons database and are reconfirmed with the developer because prices and availability change.`],
        [`${project.name} location and master plan`, `The Tycoons record places the project in ${location}. Confirm the exact phase, plot and nearest entrance on the official ${project.developer} master plan before reserving; this page compares inventory and is not a surveyed map.`],
      ],
      faq: ({ project, location, priceSummary }) => [
        [`What are the prices at ${project.name}?`, `${priceSummary} The final price and availability are reconfirmed with the developer on request.`],
        [`Where is ${project.name} located?`, `Our record places the project in ${location}. The phase and entrance can vary, so check the developer's official plan before reserving.`],
        [`Where can I find the ${project.name} master plan?`, `Use the official version from ${project.developer} to confirm phases and entrances. This page compares units and prices and does not replace the official surveyed plan.`],
      ],
    },
  },
};

// Fixed buyer guides (/guides/<slug>/ and /en/guides/<slug>/) live in their own file.
const { GUIDES, ENGLISH_GUIDES } = require("./_buying-guides.cjs");
const { ABOUT, FAQ } = require("./_trust-pages.cjs");

// Phrases in guide and trust-page text that name another page: link the first mention of each
// (never the page itself). Applied to escaped text, so phrases are plain words only.
const TEXT_LINKS = {
  ar: [
    ["إزاي تقارن خطط سداد العقارات", "/guides/payment-plan-comparison/"],
    ["مقارنة أنظمة السداد", "/guides/payment-plan-comparison/"],
    ["شراء وحدة تحت الإنشاء", "/guides/off-plan-buying-checklist/"],
    ["أساسيات الاستثمار العقاري في مصر", "/guides/real-estate-investment-egypt/"],
    ["العاصمة الإدارية ولا القاهرة الجديدة", "/guides/new-capital-vs-new-cairo/"],
    ["سياسة التصحيح", "/corrections"],
    ["مستقبل سيتي", "/ar/areas/mostakbal-city"],
    ["الشيخ زايد", "/ar/areas/sheikh-zayed"],
    ["الساحل الشمالي", "/ar/areas/north-coast"],
    ["القاهرة الجديدة", "/ar/areas/new-cairo"],
  ],
  en: [
    ["Mostakbal City", "/en/areas/mostakbal-city"],
    ["New Cairo", "/en/areas/new-cairo"],
    ["Sheikh Zayed", "/en/areas/sheikh-zayed"],
    ["North Coast", "/en/areas/north-coast"],
  ],
};

function linkTextMentions(html, lang, selfPath = "") {
  let out = String(html);
  const used = new Set();
  for (const [phrase, href] of TEXT_LINKS[lang === "en" ? "en" : "ar"]) {
    if (href === selfPath || used.has(href)) continue;
    const index = out.indexOf(phrase);
    if (index < 0) continue;
    // Skip a mention that already sits inside a tag or an existing link.
    const before = out.slice(0, index);
    if (before.lastIndexOf("<a ") > before.lastIndexOf("</a>") || before.lastIndexOf("<") > before.lastIndexOf(">")) continue;
    out = `${before}<a href="${href}">${phrase}</a>${out.slice(index + phrase.length)}`;
    used.add(href);
  }
  return out;
}

let cache = { units: null, fetchedAt: 0 };
let projectsCache = { projects: null, fetchedAt: 0 };

function normalize(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase()
    .trim();
}

function slugify(value) {
  return (
    normalize(value)
      .replace(/&/g, " and ")
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .replace(/-{2,}/g, "-") || "property"
  );
}

function projectSlug(name, developer) {
  return `${slugify(name)}--${slugify(developer)}`;
}

function areaFor(location) {
  const value = normalize(location);
  const matched = AREAS.find((area) => area.match.test(value));
  if (matched) return { ...matched, indexable: true };
  return {
    slug: slugify(location),
    ar: String(location || "مصر"),
    en: String(location || "Egypt"),
    indexable: false,
  };
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function numberValue(value) {
  const parsed = Number(String(value == null ? "" : value).replace(/,/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function clean(value, fallback = "—") {
  // Internal data-entry notes ("shown in source PDF" …) never reach a page.
  return stripInternalNotes(String(value || "").replace(/\s+/g, " ").trim()) || fallback;
}

// Payment / delivery field shown in the page language.
function payText(value, lang, fallback = "—") {
  const cleaned = clean(value, "");
  if (!cleaned) return fallback;
  return lang === "ar" ? arabicDisplay(cleaned) || fallback : cleaned;
}

function formatPrice(value, lang) {
  const amount = numberValue(value);
  if (!amount) return lang === "ar" ? "السعر عند الطلب" : "Price on request";
  // Western digits in both languages: Egyptian buyers search "3,000,000" not "٣٬٠٠٠٬٠٠٠",
  // and titles/snippets should match the query.
  const formatted = new Intl.NumberFormat("en-EG", {
    maximumFractionDigits: 0,
  }).format(amount);
  return `${formatted} ${lang === "ar" ? "جنيه" : "EGP"}`;
}

function formatDate(value, lang) {
  const date = new Date(value || "");
  if (Number.isNaN(date.getTime())) return lang === "ar" ? "غير محدد" : "Not specified";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

async function fetchUnits() {
  if (cache.units && Date.now() - cache.fetchedAt < 60 * 60 * 1000) return cache.units;
  const columns = [
    "id",
    "project_id",
    "project_name",
    "developer",
    "location",
    "unit_type",
    "bedrooms_text",
    "area_sqm",
    "starting_price",
    "down_payment_text",
    "installments_text",
    "delivery_text",
    "finishing",
    "availability_status",
    "description",
    "image_url",
    "gallery_urls",
    "brochure_url",
    "created_at",
    "last_updated_at",
  ].join(",");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8500);
  try {
    // Supabase returns at most 1,000 rows per request, so page through the inventory;
    // a single request silently dropped the most expensive units once stock passed 1,000.
    const rows = [];
    for (let offset = 0; offset < 10000; offset += 1000) {
      const params = new URLSearchParams({
        select: columns,
        availability_status: "eq.available",
        order: "starting_price.asc,id.asc",
        limit: "1000",
        offset: String(offset),
      });
      const response = await fetch(`${SUPABASE_URL}/rest/v1/units?${params}`, {
        headers: { apikey: SUPABASE_KEY, Accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`inventory ${response.status}`);
      const page = await response.json();
      if (!Array.isArray(page)) throw new Error("inventory invalid");
      rows.push(...page.map(publicUnit));
      if (page.length < 1000) break;
    }
    if (!rows.length) throw new Error("inventory empty");
    cache = { units: rows, fetchedAt: Date.now() };
    return rows;
  } catch (error) {
    if (cache.units) return cache.units;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// Every payment plan of ONE unit (units.payment_plans, Dec 2026), for its own page only: the inventory above is
// loaded by every page and stays as light as it is. A page never fails because of this request: on a timeout,
// an error or a database without the column yet, the unit page shows its two old payment fields as before.
async function fetchUnitPlans(unitId) {
  const id = String(unitId || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const params = new URLSearchParams({ select: "payment_plans", id: `eq.${id}`, limit: "1" });
    const response = await fetch(`${SUPABASE_URL}/rest/v1/units?${params}`, {
      headers: { apikey: SUPABASE_KEY, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const rows = await response.json();
    const plans = Array.isArray(rows) && rows[0] ? rows[0].payment_plans : null;
    return Array.isArray(plans) ? plans : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// Canonical developer brands (Supabase `developers`): Arabic name, aliases, logo,
// website and a short verified intro. Cached like projects; pages work without it.
let developersCache = { rows: null, fetchedAt: 0 };
// Public URL slug when it differs from the Supabase key. "People & Places" is stored as
// `people-places`, but its pages, links and sitemap use `people-and-places` (the name's slug), and
// netlify.toml 301s the short form there. Without this the final page pointed its canonical back
// at the URL that redirects to it (audit SEO-04, Oct 2026).
const DEVELOPER_PUBLIC_SLUGS = { "people-places": "people-and-places" };
async function fetchDevelopers() {
  if (developersCache.rows && Date.now() - developersCache.fetchedAt < 60 * 60 * 1000) return developersCache.rows;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    // `website` and logo source URLs stay in Supabase only: the site never shows another website.
    const base = "slug,name,name_ar,aliases,parent_slug,logo_path,logo_on_dark,about_ar,about_en";
    const get = (select) => fetch(`${SUPABASE_URL}/rest/v1/developers?${new URLSearchParams({ select, limit: "500" })}`, {
      headers: { apikey: SUPABASE_KEY, Accept: "application/json" },
      signal: controller.signal,
    });
    // The Google title / description edited in the admin (falls back if those columns are not there yet).
    let response = await get(`${base},seo_title_ar,seo_description_ar,seo_title_en,seo_description_en`);
    if (!response.ok) response = await get(base);
    if (!response.ok) throw new Error(`developers ${response.status}`);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error("developers invalid");
    const publicRows = rows.map((row) => (DEVELOPER_PUBLIC_SLUGS[row.slug] ? { ...row, slug: DEVELOPER_PUBLIC_SLUGS[row.slug] } : row));
    developersCache = { rows: publicRows, fetchedAt: Date.now() };
    return publicRows;
  } catch {
    return developersCache.rows || [];
  } finally {
    clearTimeout(timer);
  }
}

function developerInfo(nameOrSlug) {
  const rows = developersCache.rows || [];
  const key = String(nameOrSlug || "").trim().toLowerCase();
  if (!key) return null;
  return rows.find((row) => row.slug === key || slugify(row.name) === slugify(key)
    || (Array.isArray(row.aliases) && row.aliases.some((alias) => String(alias).trim().toLowerCase() === key || slugify(alias) === slugify(key)))) || null;
}

function brandLogoUrl(path) {
  return path ? `${SUPABASE_URL}/storage/v1/object/public/brand-logos/${String(path).split("/").map(encodeURIComponent).join("/")}` : "";
}

// The developer's logo is the brand shown on every one of its projects (Ahmed's rule:
// one company logo, never a different logo per project). Project-level logos stay in
// Supabase (projects.logo_path) for other uses but are not rendered.
function projectLogo(project) {
  const developer = developerInfo(project?.developer);
  if (developer?.logo_path) return { src: brandLogoUrl(developer.logo_path), dark: Boolean(developer.logo_on_dark), alt: `${developer.name} logo` };
  return null;
}

function logoBadge(logo, height = 28) {
  if (!logo) return "";
  return `<span class="brand-logo${logo.dark ? " on-dark" : ""}"><img src="${escapeHtml(logo.src)}" alt="${escapeHtml(logo.alt)}" height="${height}" loading="lazy" decoding="async"></span>`;
}

async function fetchProjectsMeta({ strict = false } = {}) {
  if (projectsCache.projects && Date.now() - projectsCache.fetchedAt < 60 * 60 * 1000) return projectsCache.projects;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8500);
  try {
    const params = new URLSearchParams({ select: "id,name,slug,developer,location,image_url,gallery_urls,targeting,logo_path,logo_on_dark,down_payment_text,installments_text", limit: "1000" });
    const response = await fetch(`${SUPABASE_URL}/rest/v1/projects?${params}`, {
      headers: { apikey: SUPABASE_KEY, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`projects ${response.status}`);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error("projects invalid");
    projectsCache = { projects: rows, fetchedAt: Date.now() };
    return rows;
  } catch (error) {
    if (projectsCache.projects) return projectsCache.projects;
    if (strict) throw error;
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// `units.project_name`/`units.developer` are free-text copies that can drift from the
// canonical `projects` table (renames, merges). When project metadata is available we key
// groups by the real `projects.slug` (via `unit.project_id`) so every project — including
// ones with zero currently-available units — gets a stable page instead of a slug computed
// from possibly-stale text, which silently 404s pages like /en/projects/<slug>.
function groupProjects(units, projectsMeta = []) {
  const grouped = new Map();
  const metaById = new Map();
  const canonicalMeta = new Map(projectsMeta.map((p) => [p.slug, p]));
  for (const source of projectsMeta) {
    const meta = canonicalMeta.get(canonicalProjectSlug(source.slug)) || source;
    const slug = clean(meta.slug, "");
    if (!slug || !meta.id) continue;
    metaById.set(source.id, { ...meta, slug });
    if (!grouped.has(slug)) {
      grouped.set(slug, {
        id: meta.id,
        slug,
        name: clean(meta.name, ""),
        developer: clean(meta.developer, "Tycoons verified developer"),
        location: clean(meta.location, ""),
        image_url: clean(meta.image_url, ""),
        gallery_urls: clean(meta.gallery_urls, ""),
        targeting: meta.targeting && typeof meta.targeting === "object" && !Array.isArray(meta.targeting) ? meta.targeting : {},
        logo_path: clean(meta.logo_path, ""),
        logo_on_dark: meta.logo_on_dark === true,
        down_payment_text: clean(meta.down_payment_text, ""),
        installments_text: clean(meta.installments_text, ""),
        units: [],
      });
    }
  }
  for (const unit of uniqueUnits(units)) {
    const meta = unit.project_id ? metaById.get(unit.project_id) : null;
    if (meta) {
      grouped.get(meta.slug).units.push(unit);
      continue;
    }
    // Fallback for units without a resolvable project_id (or when project metadata failed
    // to load): keep the legacy text-derived grouping so nothing silently disappears.
    const name = clean(unit.project_name, "");
    const developer = clean(unit.developer, "Tycoons verified developer");
    if (!name || numberValue(unit.starting_price) <= 0) continue;
    const slug = projectSlug(name, developer);
    if (!grouped.has(slug)) grouped.set(slug, { slug, name, developer, location: "", units: [] });
    grouped.get(slug).units.push(unit);
  }
  return [...grouped.values()];
}

function projectLocation(project) {
  return clean(project.location, "") || clean(project.units.find((unit) => unit.location)?.location, "Egypt");
}

function projectImage(project) {
  const galleryImage = clean(project.gallery_urls, "")
    .split(",")
    .map((value) => value.trim())
    .find(Boolean);
  const verifiedImage = clean(project.image_url, "") || galleryImage || clean(project.units.find((unit) => unit.image_url)?.image_url, "");
  if (verifiedImage) return verifiedImage;

  const location = projectLocation(project).toLowerCase();
  if (/north coast|sahel|ras el|sokhna|alamein/.test(location)) return "/images/project-chalet.webp";
  if (/new cairo|mostakbal/.test(location)) return "/images/region-newcairo.webp";
  if (/zayed|october/.test(location)) return "/images/region-zayed.webp";
  if (/capital/.test(location)) return "/images/region-capital.webp";
  return "/images/project-apartment.webp";
}

function projectMinPrice(project) {
  const prices = project.units.map((unit) => numberValue(unit.starting_price)).filter(Boolean);
  return prices.length ? Math.min(...prices) : 0;
}

function projectMaxPrice(project) {
  const prices = project.units.map((unit) => numberValue(unit.starting_price)).filter(Boolean);
  return prices.length ? Math.max(...prices) : 0;
}

function hasAvailableUnits(project) {
  return project.units.length > 0;
}

function projectLastUpdated(project) {
  const values = project.units
    .map((unit) => new Date(unit.last_updated_at || "").getTime())
    .filter(Number.isFinite);
  return values.length ? new Date(Math.max(...values)).toISOString() : null;
}

function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": ["Organization", "RealEstateAgent"],
    "@id": `${SITE_URL}/#organization`,
    name: "Tycoons Investments",
    url: SITE_URL,
    logo: {
      "@type": "ImageObject",
      url: `${SITE_URL}/images/logo.png`,
      width: 512,
      height: 512,
    },
    image: `${SITE_URL}/images/hero.webp`,
    telephone: `+${WHATSAPP_NUMBER}`,
    // NAP: this address string must stay byte-identical to the Google Business
    // Profile listing. Changing it here without changing it there weakens the
    // local signal.
    address: {
      "@type": "PostalAddress",
      streetAddress: "Hyde Park Business District, Office 14, Fifth Settlement",
      addressLocality: "New Cairo",
      addressRegion: "Cairo",
      postalCode: "11835",
      addressCountry: "EG",
    },
    sameAs: [
      "https://www.facebook.com/tycoonsinvestments/",
      "https://www.instagram.com/tycoonsinvestment/",
      // Only listings that are published and verified (Brownbook, 17 Nov 2026).
      // Add the other directories here once each one is live.
      "https://www.brownbook.net/business/56122776/tycoons-investments",
      // Egypt Directory confirmation email, 18 Nov 2026.
      "https://infoeg.com/cairo/page/894606",
    ],
    areaServed: { "@type": "Country", name: "Egypt" },
    knowsLanguage: ["ar-EG", "en"],
    contactPoint: {
      "@type": "ContactPoint",
      telephone: `+${WHATSAPP_NUMBER}`,
      contactType: "sales",
      areaServed: "EG",
      availableLanguage: ["Arabic", "English"],
    },
  };
}

function breadcrumbSchema(items) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  };
}

function styles() {
  return `
  :root{--green:#0d1f18;--gold:#c49b5f;--ink:#1b2420;--muted:#667168;--line:#e7ddc8;--warm:#f7f2ea}
  *{box-sizing:border-box}body{margin:0;background:var(--warm);color:var(--ink);font-family:Alexandria,Arial,"Noto Sans Arabic",sans-serif;line-height:1.75}a{color:inherit}
  header.site{position:sticky;top:0;z-index:50;background:rgba(255,255,255,.9);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);box-shadow:0 8px 40px -12px rgba(20,30,25,.25)}.hd{display:flex;align-items:center;justify-content:space-between;gap:18px;height:66px;width:min(1180px,calc(100% - 32px));margin:auto}header.site a{text-decoration:none}.logo{display:flex;align-items:center;gap:11px;color:#182420}.badge{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:#14352a}.badge img{width:24px;height:24px}.logo b{display:block;font-size:16px;letter-spacing:.18em;line-height:1.2}.logo small{display:block;font-size:9.5px;letter-spacing:.42em;color:#8a7a58;line-height:1.3}.nav{display:flex;align-items:center;gap:26px}.nav a{font-size:14px;font-weight:600;color:#3d4a43}.nav a:hover{color:var(--gold)}.nav a[aria-current="page"]{color:#14352a;box-shadow:inset 0 -2px 0 var(--gold);padding-bottom:3px}.acts{display:flex;align-items:center;gap:9px}.lang{display:flex;padding:3px;border-radius:999px;background:#ece3d0;font-size:11px;font-weight:700}.lang a{padding:4px 9px;border-radius:999px;color:#5c4f33}.lang a[aria-current="page"]{background:#fff}.wa{display:inline-flex;align-items:center;gap:7px;padding:9px 18px;border-radius:999px;background:#1faa59;color:#fff!important;font-size:14px;font-weight:700;box-shadow:0 10px 30px -8px rgba(31,170,89,.6)}.wa svg{width:16px;height:16px}.menu{display:none;position:relative}.menu summary{list-style:none;cursor:pointer;display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:#ece3d0;color:#14352a;font-size:20px}.menu summary::-webkit-details-marker{display:none}.menu div{position:absolute;top:48px;inset-inline-end:0;min-width:200px;padding:8px;border-radius:16px;background:#fff;box-shadow:0 20px 50px -20px rgba(0,0,0,.35);display:grid}.menu div a{padding:10px 14px;border-radius:10px;font-weight:600;color:#3d4a43}.menu div a[aria-current="page"]{background:#f6f1e7;color:#14352a}
  @media(max-width:980px){.nav{display:none}.menu{display:block}}@media(max-width:430px){.wa span{display:none}.wa{padding:10px}.logo small{display:none}}
  main{width:min(1120px,calc(100% - 32px));margin:auto;padding:34px 0 70px}.hero,.panel,.card,.table,.answer{background:#fff;border:1px solid var(--line);border-radius:24px}
  .hero{padding:clamp(24px,5vw,52px)}h1{margin:8px 0 18px;font-size:clamp(32px,5vw,54px);line-height:1.2;color:var(--green)}h2{margin:40px 0 16px;color:var(--green)}.lead{font-size:18px;color:var(--muted)}.eyebrow{color:#8a6630;font-weight:800}
  .price-date-note{padding:14px 16px;margin:18px 0;border:1px solid var(--line);border-radius:14px;background:#fffaf1;color:var(--muted)}.answer{padding:22px 24px;margin:24px 0;background:#fffaf1}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.card{padding:18px;text-decoration:none}.card img{width:100%;height:180px;object-fit:cover;border-radius:16px}.card p{color:var(--muted)}.brand-logo{display:inline-flex;align-items:center;height:44px;padding:6px 12px;margin:12px 0 2px;border:1px solid var(--line);border-radius:12px;background:#fff}.brand-logo.on-dark{background:#0d1f18;border-color:#0d1f18}.brand-logo img,.card .brand-logo img{width:auto;height:28px;max-width:160px;object-fit:contain;border-radius:0}.hero .brand-logo{height:56px}.hero .brand-logo img{height:40px;max-width:220px}
  .facts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-top:24px}.fact{padding:14px;border:1px solid var(--line);border-radius:15px}.fact small{display:block;color:var(--muted)}.cta{display:inline-block;margin-top:18px;padding:11px 18px;border-radius:999px;background:#1faa59;color:#fff;text-decoration:none;font-weight:800}
  .table{overflow:auto}.table table{width:100%;min-width:760px;border-collapse:collapse}.table th,.table td{padding:13px 15px;text-align:start;border-bottom:1px solid var(--line)}.table th{background:#efe7d8}.updated,.note,.crumbs{font-size:13px;color:var(--muted)}
  .guide section{padding:22px 0;border-bottom:1px solid var(--line)}footer{padding:36px max(20px,calc((100% - 1180px)/2));background:var(--green);color:#fff}footer a{margin-inline-end:14px}${FOOTER_CSS}${TOC_CSS}
  @media(max-width:800px){.grid{grid-template-columns:1fr}.facts{grid-template-columns:1fr 1fr}main{width:min(100% - 24px,1120px);padding:24px 0 54px}.hero{padding:24px 20px;border-radius:20px}h1{font-size:clamp(30px,9vw,40px)}h2{margin-top:32px;font-size:28px}.lead{font-size:16px}.card{padding:16px}}
  `;
}


const WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3a.4.4 0 0 0 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 2.9 2.9 0 0 0-.9 2.2 5 5 0 0 0 1 2.7 11.5 11.5 0 0 0 4.4 3.9c1.6.7 2.3.8 3.1.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3z"/></svg>';

// One header for every server-rendered page: same look, links and order as the homepage navbar.
function siteHeader(lang, path = "/", arHref = "", enHref = "") {
  const ar = lang === "ar";
  // Menu links come from content/site-nav.json (same list in the footer and React pages).
  const links = headerLinks(lang);
  const p = String(path || "/");
  const active = /^\/offers-and-launches/.test(p) ? "launches" : /\/areas(\/|$)/.test(p) ? "areas" : /\/developers(\/|$)/.test(p) ? "developers" : /\/guides\b/.test(p) ? "guides"
    : /^\/(about|contact|methodology|corrections|privacy|faq)\b/.test(p) ? "about" : /^\/(ar\/|en\/directory|projects\/|en\/projects\/|units\/)/.test(p) ? "projects" : "";
  const nav = links.map(([label, href, key]) => `<a href="${href}"${key === active ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  const arLink = arHref || "/";
  const enLink = enHref || "/en/";
  return `<header class="site"><div class="hd">
<a class="logo" href="${ar ? "/" : "/en/"}" aria-label="Tycoons Investments"><span class="badge"><img src="/images/logo-badge-gold.png" alt="" width="24" height="24"></span><span><b>TYCOONS</b><small>INVESTMENTS</small></span></a>
<nav class="nav" aria-label="${ar ? "القائمة الرئيسية" : "Main menu"}">${nav}</nav>
<div class="acts"><span class="lang" aria-label="${ar ? "اختيار اللغة" : "Choose language"}"><a href="${escapeHtml(arLink)}" lang="ar"${ar ? ' aria-current="page"' : ""}>عربي</a><a href="${escapeHtml(enLink)}" lang="en"${ar ? "" : ' aria-current="page"'}>EN</a></span>
<a class="wa" href="https://wa.me/${WHATSAPP_NUMBER}" rel="noopener" aria-label="${ar ? "تواصل على واتساب" : "Chat on WhatsApp"}">${WA_ICON}<span>${ar ? "واتساب" : "WhatsApp"}</span></a>
<details class="menu"><summary aria-label="${ar ? "القائمة" : "Menu"}">☰</summary><div>${nav}</div></details></div>
</div></header>`;
}

function renderPage({
  lang = "ar",
  title,
  description,
  path,
  alternatePath,
  body,
  image = "",
  schemas = [],
  robots = "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1",
  canonicalPath = "",
}) {
  title = fitTitle(title); // Google shows about 60 characters of a title
  const ar = lang === "ar";
  const canonical = `${SITE_URL}${canonicalPath || path}`;
  const alternate = alternatePath ? `${SITE_URL}${alternatePath}` : "";
  return retheme(`<!doctype html>
<html lang="${lang}" dir="${ar ? "rtl" : "ltr"}" data-sky="on"><head>${GA4_TAG}
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" type="image/png" href="/images/logo.png">
<link rel="preconnect" href="${SUPABASE_URL}" crossorigin>
<title>${escapeHtml(title)}</title>
<meta name="description" content="${escapeHtml(description)}"><meta name="robots" content="${robots}">
<link rel="canonical" href="${escapeHtml(canonical)}">
${alternate ? `<link rel="alternate" hreflang="ar-EG" href="${escapeHtml(ar ? canonical : alternate)}">
<link rel="alternate" hreflang="en" href="${escapeHtml(ar ? alternate : canonical)}">
<link rel="alternate" hreflang="x-default" href="${escapeHtml(ar ? canonical : alternate)}">` : `<link rel="alternate" hreflang="${ar ? "ar-EG" : "en"}" href="${escapeHtml(canonical)}">
<link rel="alternate" hreflang="x-default" href="${escapeHtml(canonical)}">`}
<meta property="og:type" content="website"><meta property="og:site_name" content="Tycoons Investments">
<meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:url" content="${escapeHtml(canonical)}"><meta property="og:locale" content="${ar ? "ar_EG" : "en_US"}">
${image ? `<meta property="og:image" content="${escapeHtml(image)}">` : ""}
<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">
${[organizationSchema(), ...schemas]
  .map((schema) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...schema }).replace(/</g, "\\u003c")}</script>`)
  .join("")}
${String(body).includes('class="dhero"') ? '<link rel="preload" as="image" href="/images/hero-bg.webp" fetchpriority="high">' : ""}<link rel="preload" href="/fonts/alexandria-arabic-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<style>@font-face{font-family:'Alexandria';font-style:normal;font-display:swap;font-weight:100 900;src:url(/fonts/alexandria-arabic-wght-normal.woff2) format('woff2');unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0897-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}@font-face{font-family:'Alexandria';font-style:normal;font-display:swap;font-weight:100 900;src:url(/fonts/alexandria-latin-wght-normal.woff2) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}@font-face{font-family:'Alexandria';font-style:normal;font-display:swap;font-weight:100 900;src:url(/fonts/alexandria-latin-ext-wght-normal.woff2) format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}</style>
<style>${styles()}${SKY_CSS}</style></head><body>
${siteHeader(lang, path, ar ? canonical : alternate, ar ? alternate : canonical)}${body}
<footer><strong>Tycoons Investments</strong><p>${ar ? "بيانات الأسعار والتوفر استرشادية ويتم تأكيدها وقت الطلب. العوائد تقديرية وليست ضمانًا." : "Prices and availability are indicative and reconfirmed on request. Returns are estimates, not guarantees."}</p>
${footerLinksHtml(lang)}</footer>${String(body).includes("data-tycoons-search") ? '<script type="module" src="/widget/search-widget.js"></script>' : ""}<script src="/wa-track.js" defer></script><script src="/voice-cta.js" defer></script><script src="/site-sky.js" defer></script><script src="/guide-orb.js" defer></script><script src="/img-fallback.js" defer></script></body></html>`);
}

function cards(projects, lang) {
  const ar = lang === "ar";
  return `<div class="grid">${projects
    .map((project) => {
      const image = projectImage(project);
      const projectPath = ar ? `/projects/${project.slug}` : `/en/projects/${project.slug}`;
      return `<a class="card" href="${projectPath}">
      ${image ? `<img ${imgSrcAttrs(image, 640)} alt="${escapeHtml(project.name)}" loading="lazy" decoding="async" width="640" height="360">` : ""}
      ${logoBadge(projectLogo(project))}
      <h3>${escapeHtml(project.name)}</h3><p>${escapeHtml(project.developer)} · ${escapeHtml(projectLocation(project))}</p>
      <strong>${ar ? "يبدأ من" : "Starting from"} ${escapeHtml(formatPrice(projectMinPrice(project), lang))}</strong></a>`;
    })
    .join("")}</div>`;
}

// Buyer-comparison numbers computed from the listed units (no invented data).
function pricePerSqm(unit) {
  const price = numberValue(unit.starting_price);
  const area = numberValue(unit.area_sqm);
  return price > 0 && area > 0 ? price / area : 0;
}
function percentValue(text) {
  const match = String(text || "").match(/(\d+(?:\.\d+)?)\s*%/);
  return match ? Number(match[1]) : null;
}
function yearsValue(text) {
  const match = String(text || "").match(/(\d+(?:\.\d+)?)\s*(?:years?|yrs?|سنين|سنوات|سنة|عام)/i);
  return match ? Number(match[1]) : null;
}
function projectBuyerStats(units) {
  const perSqm = units.filter(hasInstallmentPrice).map(pricePerSqm).filter(Boolean).sort((a, b) => a - b);
  const downs = units.map((unit) => percentValue(unit.down_payment_text)).filter((v) => v !== null && v >= 0 && v <= 100);
  const years = units.map((unit) => yearsValue(unit.installments_text)).filter((v) => v && v <= 20);
  const average = Math.round(mean(perSqm));
  return { minSqm: perSqm[0] || 0, averageSqm: average, minDown: downs.length ? Math.min(...downs) : null, maxYears: years.length ? Math.max(...years) : null, sqmCount: perSqm.length };
}
function millions(value) {
  const m = numberValue(value) / 1e6;
  return m >= 1 ? (Math.round(m * 10) / 10).toString() : "";
}

// Areas that also have an /ar/areas/<slug>/apartments-for-sale page (see renderApartments).
// Dec 2026: every area with its own apartments guide (_apartments-guide.cjs). A page with fewer than
// 5 apartments returns 404 and stays out of the sitemap, so an area is safe to list here.
const APARTMENT_PAGE_AREAS = new Set(["new-cairo", "sheikh-zayed", "mostakbal-city", "new-capital", "october", "el-shorouk", "new-heliopolis"]);
// Link text for the apartments page: the exact search it targets (Nov 2026 internal-links PR).
const APARTMENT_PAGE_ANCHORS = {
  "new-cairo": "شقق للبيع في التجمع الخامس",
  "sheikh-zayed": "شقق للبيع في الشيخ زايد",
  "mostakbal-city": "شقق للبيع في مستقبل سيتي",
  "new-capital": "شقق للبيع في العاصمة الإدارية",
  october: "شقق للبيع في 6 أكتوبر",
  "el-shorouk": "شقق للبيع في الشروق",
  "new-heliopolis": "شقق للبيع في هليوبوليس الجديدة",
};
// Which areas' apartments pages are live (5+ apartments, the same rule as renderApartments and the
// sitemap). Set from the inventory by the page function and the build; until then only New Cairo,
// so no page ever links an apartments page that would 404.
let LIVE_APARTMENT_AREAS = null;
function liveApartmentAreas(projects) {
  const counts = new Map();
  for (const project of projects || []) {
    if (!hasAvailableUnits(project)) continue;
    const slug = areaFor(projectLocation(project)).slug;
    if (!APARTMENT_PAGE_AREAS.has(slug)) continue;
    const n = (project.units || []).filter((unit) => isApartmentUnit(unit) && numberValue(unit.starting_price) > 0).length;
    counts.set(slug, (counts.get(slug) || 0) + n);
  }
  return new Set([...counts.entries()].filter(([, n]) => n >= 5).map(([slug]) => slug));
}
function setLiveApartmentAreas(projects) { LIVE_APARTMENT_AREAS = liveApartmentAreas(projects); return LIVE_APARTMENT_AREAS; }
function apartmentPageLive(areaSlug) {
  return LIVE_APARTMENT_AREAS ? LIVE_APARTMENT_AREAS.has(areaSlug) : areaSlug === "new-cairo";
}
function apartmentsPageLinkAr(areaSlug, before = "", after = "") {
  if (!APARTMENT_PAGE_AREAS.has(areaSlug) || !APARTMENT_PAGE_ANCHORS[areaSlug] || !apartmentPageLive(areaSlug)) return "";
  return `${before}<a href="/ar/areas/${areaSlug}/apartments-for-sale">${escapeHtml(APARTMENT_PAGE_ANCHORS[areaSlug])}</a>${after}`;
}
const FOCUS_DEVELOPERS = ["mountain-view", "sodic", "palm-hills-developments", "la-vista-developments", "hyde-park-developments", "ora-developers", "madinet-masr"];
// Area pairs buyers compare (one «X ولا Y؟» question on each area page).
const AREA_PAIRS = { "new-heliopolis": "el-shorouk", "new-cairo": "mostakbal-city", "mostakbal-city": "new-cairo", "sheikh-zayed": "october", october: "sheikh-zayed", "new-capital": "mostakbal-city", "el-shorouk": "new-heliopolis", "north-coast": "ain-sokhna", "ain-sokhna": "north-coast" };
const OTHER_AREA_AR = { "el-shorouk": "الشروق", "al-shorouk": "الشروق", alexandria: "الإسكندرية", "el-gouna": "الجونة", "downtown-cairo": "وسط القاهرة", "central-cairo": "وسط القاهرة", "suez-road": "طريق السويس" };

function unitCategories(project) {
  const found = new Set();
  for (const unit of project.units) {
    const t = String(unit.unit_type || "").toLowerCase();
    if (/chalet|شاليه/.test(t)) found.add("chalet");
    else if (/villa|فيلا|standalone/.test(t) && !/ivilla|i-villa/.test(t)) found.add("villa");
    else if (/town|twin|ths|تاون|توين/.test(t)) found.add("townhouse");
    else if (/duplex|ivilla|i-villa|دوبلكس/.test(t)) found.add("duplex");
    else if (/office|clinic|retail|shop|admin|commercial|مكتب|عيادة|محل|تجاري|إداري/.test(t)) found.add("commercial");
    else if (/apartment|millennial|penthouse|loft|studio|\bb\b|\d\s*b\b|شقة|بنتهاوس|استوديو/.test(t)) found.add("apartment");
  }
  return [...found];
}
const CATEGORY_LABEL = { apartment: ["شقق", "Apartments"], villa: ["فيلات", "Villas"], townhouse: ["تاون هاوس", "Townhouses"], duplex: ["دوبلكس", "Duplexes"], chalet: ["شاليهات", "Chalets"], commercial: ["تجاري وإداري", "Commercial"] };

function deliveryTag(project, ar) {
  const texts = project.units.map((unit) => String(unit.delivery_text || "")).filter(Boolean);
  if (!texts.length) return "";
  if (texts.some((t) => /ready|immediate|فوري|جاهز/i.test(t))) return ar ? "استلام فوري" : "Ready to move";
  const years = texts.map(deliveryYear).filter(Boolean).sort();
  if (years.length) return ar ? `استلام ${years[0]}` : `Delivery ${years[0]}`;
  const inYears = texts.map((t) => Number((t.match(/(\d+)\s*years?/i) || [])[1])).filter(Boolean).sort((x, y) => x - y)[0];
  if (inYears) return ar ? deliveryInAr(inYears) : inYears === 1 ? "Delivery in 1 year" : `Delivery in ${inYears} years`;
  return "";
}

// One key per company, whatever spelling the inventory uses ("City Edge" = "City Edge Developments").
function developerKey(name) {
  const info = developerInfo(name);
  return info ? `@${info.slug}` : devGroupKey(name) || slugify(name);
}

function devDisplayName(name, lang) {
  const info = developerInfo(name);
  return lang === "ar" ? (info?.name_ar || developerArabic(name) || info?.name || name) : (info?.name || name);
}

// Every listed developer, deduplicated, best-known first: { key, name, slug, count, projects }.
function developerGroups(projects) {
  const groups = new Map();
  for (const project of projects) {
    const key = developerKey(project.developer);
    const entry = groups.get(key) || { key, names: new Map(), count: 0, projects: [] };
    entry.count += 1;
    entry.projects.push(project);
    entry.names.set(project.developer, (entry.names.get(project.developer) || 0) + 1);
    groups.set(key, entry);
  }
  return [...groups.values()].map((entry) => {
    const name = [...entry.names.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0];
    const info = developerInfo(name);
    return { key: entry.key, name, slug: info?.slug || slugify(name), count: entry.count, projects: entry.projects };
  }).sort((a, b) => developerRank(a.name) - developerRank(b.name) || b.count - a.count || a.name.localeCompare(b.name));
}

// Mix developers in a project list: the best project of each developer (in fame order), then the
// second of each, and so on, so the first cards are never all from one company.
function interleaveByDeveloper(projects) {
  const queues = developerGroups(projects).map((group) => [...group.projects].sort((a, b) => b.units.length - a.units.length));
  const out = [];
  for (let round = 0; out.length < projects.length; round += 1) {
    for (const queue of queues) if (queue[round]) out.push(queue[round]);
  }
  return out;
}

// Developer tile: the logo, or the company initials when there is no logo file yet.
function developerTile(group, lang) {
  const ar = lang === "ar";
  const info = developerInfo(group.name);
  const label = devDisplayName(group.name, lang);
  const logo = info?.logo_path
    ? `<img src="${escapeHtml(brandLogoUrl(info.logo_path))}" alt="${escapeHtml(`${info.name} logo`)}" loading="lazy">`
    : `<i aria-hidden="true">${escapeHtml(devInitials(group.name))}</i>`;
  return `<a class="dev" href="/${lang}/developers/${escapeHtml(group.slug)}"><span class="lg${info?.logo_on_dark || !info?.logo_path ? " dark" : ""}">${logo}</span><b>${escapeHtml(label)}</b><span>${ar ? projectsAr(group.count) : `${group.count} ${group.count === 1 ? "project" : "projects"}`}</span></a>`;
}

// One project card (photo, delivery tag, developer logo, price, unit types, CTAs) shared by
// the directory, area and developer pages. data-* attributes feed the CSS-only filters.
function projectCardHtml(project, lang) {
  const ar = lang === "ar";
  const href = ar ? `/projects/${project.slug}` : `/en/projects/${project.slug}`;
  const area = areaFor(projectLocation(project));
  const cats = unitCategories(project);
  const tag = deliveryTag(project, ar);
  const min = projectMinPrice(project);
  const ready = /استلام فوري|Ready/.test(tag);
  const message = encodeURIComponent(`${ar ? "أهلاً Tycoons، مهتم بمشروع" : "Hello Tycoons, I am interested in"} ${project.name}\n${SITE_URL}${href}`);
  return `<article class="pcard" data-area="${escapeHtml(area.slug)}" data-types="${cats.join(" ")}"${ready ? " data-ready" : ""}${min && min < 10000000 ? " data-u10" : ""}>
<div class="pimg"><a href="${href}" tabindex="-1" aria-hidden="true"><img ${imgSrcAttrs(projectImage(project), 400)} alt="${escapeHtml(`${project.name} — ${ar ? area.ar : area.en}`)}" loading="lazy" decoding="async" width="400" height="190"></a>${tag ? `<span class="tag">${escapeHtml(tag)}</span>` : ""}${logoBadge(projectLogo(project), 28)}</div>
<div class="pbody"><h3><a href="${href}">${escapeHtml((ar && arabicProjectName(project.slug)) || project.name)}</a></h3><p class="ploc">${escapeHtml(area.indexable ? (ar ? area.ar : area.en) : projectLocation(project))} · ${escapeHtml(devDisplayName(project.developer, lang))}</p>
<p class="pprice">${min ? `${ar ? "يبدأ من" : "From"} <b>${escapeHtml(new Intl.NumberFormat("en-EG").format(min))}</b> ${ar ? "ج.م" : "EGP"}` : (ar ? "السعر عند الطلب" : "Price on request")}</p>
<div class="pmeta">${cats.slice(0, 3).map((cat) => `<span>${CATEGORY_LABEL[cat][ar ? 0 : 1]}</span>`).join("")}<span>${ar ? `${unitsAr(project.units.length)} ${availableAr(project.units.length)}` : `${project.units.length} ${project.units.length === 1 ? "unit" : "units"} available`}</span></div>
<div class="pcta"><a class="go" href="${href}">${ar ? "الوحدات والأسعار" : "Units & prices"}</a><a class="w" href="https://wa.me/${WHATSAPP_NUMBER}?text=${message}" rel="noopener">${ar ? "واتساب" : "WhatsApp"}</a></div></div></article>`;
}

// Server-rendered search box (works without JavaScript). /widget/search-widget.js
// upgrades it in place to the homepage's AI search bar with the voice agent.
function searchMount(lang, placeholder = "") {
  const ar = lang === "ar";
  const hint = placeholder || (ar ? "مثال: شقة في التجمع تحت 10 مليون ومقدم 5%" : "e.g. apartment in New Cairo under 10M");
  return `<div class="tsearch" data-tycoons-search data-lang="${ar ? "ar" : "en"}" data-placeholder="${escapeHtml(hint)}"><form class="dsearch" action="/search" method="get" role="search"><input name="q" type="search" aria-label="${ar ? "ابحث عن عقار" : "Search properties"}" placeholder="${escapeHtml(hint)}"><button type="submit">${ar ? "اعرض النتائج" : "Search"}</button></form></div>`;
}

// Voice search callout at the top of /ar/: tells visitors arriving from Google that the
// site's core is asking by voice. The button is handled by /voice-cta.js ([data-voice-start]).
function voiceBox() {
  const mic = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>';
  return `<div class="vbox"><span class="vmic">${mic}</span><div class="vtxt"><p class="vh">عقارك بصوتك: اسأل، اسمع، قارن</p><p class="vs">اسأل عن أي منطقة أو مطوّر أو ميزانية، واسمع الإجابة وقارن على طول.</p></div><a class="vgo" href="/?voice=1" data-voice-start>ابدأ بصوتك</a></div>`;
}

function directoryStyles() {
  return `.dhero{background:linear-gradient(rgba(20,53,42,.86),rgba(20,53,42,.94)),url(/images/hero-bg.webp) center/cover;color:#fff;padding:52px 0 58px}.dwrap{width:min(1180px,calc(100% - 32px));margin:auto}.dhero .crumbs,.dhero .crumbs a{color:#d8c9a8}.dhero h1{color:#fff;font-size:clamp(30px,4.6vw,46px);margin:10px 0 8px;font-weight:800}.dhero .lead{color:#dfe6e1;max-width:760px}.dhero .updated{margin:6px 0 0;color:#d8c9a8;font-size:14px}.dhero .updated a{color:#fff;font-weight:700}
.dsearch{display:flex;gap:8px;margin-top:24px;max-width:860px;padding:8px;border-radius:18px;background:#fff;box-shadow:0 20px 50px -20px rgba(0,0,0,.5)}.dsearch input{flex:1;min-width:0;border:0;outline:0;padding:12px 14px;font:inherit;font-size:15px;color:var(--ink);background:transparent}.dsearch button{border:0;border-radius:12px;padding:0 26px;background:var(--gold);color:#fff;font:inherit;font-weight:700;cursor:pointer}
.stats{display:flex;flex-wrap:wrap;gap:16px 44px;margin-top:28px}.stats b{display:block;font-size:30px;font-weight:800;color:var(--gold);line-height:1.3}.stats span{font-size:13px;color:#cfd8d2}
.dmain{width:min(1180px,calc(100% - 32px));margin:auto;padding:12px 0 40px}.sh{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin:46px 0 18px}.sh h2{margin:0;font-size:28px}.sh p{margin:4px 0 0;color:var(--muted);font-size:14px}.more{flex:none;padding:8px 16px;border:1px solid var(--line);border-radius:999px;background:#fff;color:#14352a;font-weight:700;font-size:14px;text-decoration:none}
.areas{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}.area{position:relative;display:block;height:190px;border-radius:18px;overflow:hidden;color:#fff;text-decoration:none;background:#14352a}.area img{width:100%;height:100%;object-fit:cover}.area:after{content:"";position:absolute;inset:0;background:linear-gradient(transparent 25%,rgba(10,25,20,.9))}.area div{position:absolute;inset:auto 16px 14px;z-index:1}.area h3{margin:0;font-size:19px;line-height:1.4}.area span{font-size:13px;color:#e8dcc2}
.chips{display:flex;flex-wrap:wrap;gap:9px;margin-top:14px}.chip{padding:7px 15px;border:1px solid var(--line);border-radius:999px;background:#fff;color:var(--muted);font-size:13px;text-decoration:none}
.devs{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:12px}.dev{display:block;padding:16px 10px;border:1px solid var(--line);border-radius:16px;background:#fff;text-align:center;text-decoration:none}.dev .lg{display:grid;place-items:center;height:56px;border-radius:10px;padding:6px}.dev .lg.dark{background:#14352a}.dev .lg img{max-width:100%;max-height:44px;object-fit:contain}.dev .lg em{font-style:normal;font-weight:800;color:#14352a;font-size:14px}.dev b{display:block;margin-top:8px;font-size:14px}.dev span{font-size:12px;color:var(--muted)}
.dev .lg i{font-style:normal;font-weight:800;font-size:18px;letter-spacing:1px;color:#d9b87c}.dev b{min-height:2.6em;line-height:1.3}.devs.lim .dev:nth-child(n+15){display:none}#all-devs:checked~.devs .dev{display:block}#all-devs:checked~.showall{display:none}
.fbar{display:flex;flex-wrap:wrap;gap:9px;margin-bottom:18px}.fbar input{position:absolute;opacity:0;pointer-events:none}.fbar label{padding:8px 16px;border:1px solid var(--line);border-radius:999px;background:#fff;color:#3d4a43;font-size:13px;font-weight:700;cursor:pointer}.fbar input:checked+label{background:#14352a;border-color:#14352a;color:#fff}.fbar input:focus-visible+label{outline:2px solid var(--gold)}
.pgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}.pcard{overflow:hidden;border:1px solid var(--line);border-radius:20px;background:#fff;box-shadow:0 14px 34px -24px rgba(20,30,25,.5)}.pimg{position:relative;height:190px;background:#e9e1d0}.pimg>a>img{width:100%;height:190px;object-fit:cover;display:block}.tag{position:absolute;top:12px;inset-inline-start:12px;padding:4px 11px;border-radius:999px;background:rgba(20,53,42,.92);color:#fff;font-size:12px}.pimg .brand-logo{position:absolute;bottom:-22px;inset-inline-end:14px;margin:0;height:44px;box-shadow:0 6px 16px -6px rgba(0,0,0,.3)}.pbody{padding:24px 18px 18px}.pbody h3{margin:0;font-size:18px;line-height:1.5}.pbody h3 a{text-decoration:none}.ploc{margin:2px 0 0;font-size:13px;color:var(--muted)}.pprice{margin:12px 0 0;font-size:13px;color:var(--muted)}.pprice b{font-size:21px;color:#14352a}.pmeta{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.pmeta span{padding:4px 9px;border-radius:8px;background:var(--warm);font-size:12px;color:#3d4a43}.pcta{display:flex;gap:8px;margin-top:14px}.pcta a{flex:1;padding:10px;border-radius:12px;text-align:center;font-weight:700;font-size:13px;text-decoration:none}.pcta .go{background:#14352a;color:#fff}.pcta .w{background:#e9f7ef;color:#137a3f}
.pgrid.lim .pcard:nth-child(n+13){display:none}#show-all:checked~.pgrid .pcard{display:block}.showall{text-align:center;margin-top:22px}.showall label{display:inline-block;cursor:pointer}#show-all:checked~.showall{display:none}
.guides3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.g3{display:block;padding:20px;border:1px solid var(--line);border-radius:16px;background:#fff;text-decoration:none}.g3 small{color:var(--gold);font-weight:700}.g3 h3{margin:6px 0 0;font-size:16px;line-height:1.7}
.vbox{display:flex;align-items:center;gap:16px;margin-top:22px;max-width:860px;padding:16px 18px;border:2px solid var(--gold);border-radius:18px;background:#fffaf1;color:var(--ink)}.vmic{display:grid;place-items:center;flex:none;width:54px;height:54px;border-radius:50%;background:var(--gold)}.vmic svg{width:26px;height:26px}.vtxt{flex:1;min-width:0}.vh{margin:0;font-size:20px;font-weight:800;color:#14352a;line-height:1.5}.vs{margin:2px 0 0;font-size:14px;color:#5c6a62}.vgo{flex:none;padding:11px 20px;border-radius:12px;background:#14352a;color:#fff!important;font-weight:700;text-decoration:none}.vgo:hover{background:#0d1f18}@media(max-width:620px){.vbox{flex-wrap:wrap;gap:12px;padding:14px}.vmic{width:44px;height:44px}.vmic svg{width:22px;height:22px}.vtxt{flex-basis:calc(100% - 60px)}.vh{font-size:17px}.vs{font-size:13px}.vgo{flex-basis:100%;text-align:center}}
.tsearch{margin-top:24px;max-width:860px}.tsearch .dsearch{margin-top:0}.dhero .brand-logo{display:flex;width:max-content;margin:0 0 12px}.dhero .eyebrow{color:#d9b87c}.dchips{display:flex;flex-wrap:wrap;gap:10px}.dchip{display:inline-flex;align-items:center;gap:10px;padding:8px 14px;border:1px solid var(--line);border-radius:14px;background:#fff;text-decoration:none;font-weight:700;color:#14352a}.dchip img{height:26px;width:auto;max-width:110px;object-fit:contain}.dchip .dk{background:#14352a;border-radius:8px;padding:3px 6px}.dchip span{font-weight:400;color:var(--muted);font-size:13px}.dgroup{margin-top:26px}.dgroup h3{margin:0 0 14px;font-size:20px}.dgroup h3 a{text-decoration:none;color:#14352a}.dgroup h3 span{font-size:14px;color:var(--muted);font-weight:400}.prose{max-width:900px}.prose iframe{max-width:100%}
.band{margin-top:56px;background:#14352a;color:#fff;padding:36px 0}.band .dwrap{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:18px}.band h2{margin:0;color:#fff}.band p{margin:4px 0 0;color:#cfd8d2}
@media(max-width:980px){.areas{grid-template-columns:repeat(2,minmax(0,1fr))}.devs{grid-template-columns:repeat(4,minmax(0,1fr))}.pgrid,.guides3{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:620px){.areas{grid-template-columns:1fr 1fr;gap:10px}.area{height:150px}.area h3{font-size:16px}.devs{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.dev{padding:10px 6px}.dev .lg{height:44px}.dev .lg img{max-height:34px}.dev b{font-size:12px}.dev span{font-size:11px}.devs.lim .dev:nth-child(n+13){display:none}.pgrid,.guides3{grid-template-columns:1fr}.dsearch{padding:7px}.dsearch input{padding:12px 10px}.dsearch button{padding:0 18px}.stats{display:grid;grid-template-columns:1fr 1fr;gap:14px 16px}.stats b{font-size:20px;white-space:nowrap}.sh{flex-direction:column;align-items:flex-start}}`;
}

// Written guidance on how to read the directory: gives the page its own text instead of
// only project cards (Moz flagged /en/directory/ as near-duplicate of the New Cairo area page).
// Text guide to the best-known developers on the directory: Arabic and English company names,
// how many projects each has with us, the areas, and links to the developer and top projects.
// Built from live inventory so the counts never go stale (Search Console shows /ar/ gets
// developer-name searches, Nov 2026).
function directoryDevelopersGuide(devList, lang) {
  const ar = lang === "ar";
  const top = devList.filter((group) => group.count >= 2).slice(0, 12);
  if (top.length < 3) return "";
  const items = top.map((group) => {
    const arName = devDisplayName(group.name, "ar");
    const enName = devDisplayName(group.name, "en");
    const label = ar ? (arName && arName !== enName ? `${arName} (${enName})` : enName) : enName;
    const areas = [...new Set(group.projects.map((project) => {
      const area = areaFor(projectLocation(project));
      return ar ? area.ar : area.en;
    }).filter(Boolean))].slice(0, 4);
    const best = [...group.projects].sort((a, b) => b.units.length - a.units.length).slice(0, 3);
    const projectLinks = best.map((project) => {
      const name = ar ? (PROJECT_NAMES_AR[project.slug]?.h1 || "").split(" — ")[0] || project.name : project.name;
      return `<a href="${ar ? "" : "/en"}/projects/${escapeHtml(project.slug)}">${escapeHtml(name)}</a>`;
    }).join(ar ? "، " : ", ");
    const count = ar ? projectsAr(group.count) : `${group.count} projects`;
    const where = areas.length ? (ar ? ` في ${areas.join(" و")}` : ` in ${areas.join(", ")}`) : "";
    return `<li><a href="/${lang}/developers/${escapeHtml(group.slug)}"><b>${escapeHtml(label)}</b></a>: ${escapeHtml(count)}${escapeHtml(where)}${ar ? "، زي " : ", such as "}${projectLinks}.</li>`;
  }).join("");
  const intro = ar
    ? "دي أشهر شركات التطوير العقاري اللي عندنا وحدات متاحة في مشاريعها دلوقتي، وعدد مشاريع كل شركة والمناطق اللي بتبني فيها. اضغط على اسم الشركة تشوف كل كمبوندات الشركة وأسعارها وأنظمة السداد."
    : "These are the best-known developers with available units in their projects right now, with how many projects each has with us and where they build. Open a developer to see all its compounds, prices and payment plans.";
  return `<section class="prose" style="margin-top:48px"><h2>${ar ? "أشهر شركات التطوير العقاري في مصر ومشاريعها" : "Egypt's leading real estate developers and their projects"}</h2><p>${escapeHtml(intro)}</p><ul>${items}</ul></section>`;
}

function directoryAbout(ar, projectCount, unitCount, developerCount) {
  const units = new Intl.NumberFormat("en-EG").format(unitCount);
  const paragraphs = ar
    ? [
        `الدليل ده بيجمع ${projectCount} مشروع و${units} وحدة متاحة من ${developerCount} مطور في مكان واحد. كل سعر ظاهر هنا جاي من مخزون المطور نفسه، وبيتحدث أول بأول، وجنبه تاريخ آخر تحديث عشان تعرف السعر ده جديد ولا قديم.`,
        "ابدأ بالمنطقة اللي تناسبك، وبعدها قارن المشاريع بسعر البداية ونظام السداد وميعاد الاستلام، مش بالسعر لوحده. مشروع أرخص في السعر ممكن يكون أغلى في الحقيقة لو مقدمه أعلى أو استلامه أبعد أو محتاج تشطيب كامل.",
        "لو محتار بين مشروعين، افتح صفحة كل مشروع وقارن الوحدات المتاحة بالمساحة وسعر المتر، أو ابعتلنا الميزانية والمنطقة على واتساب ونرشحلك أنسب الاختيارات.",
      ]
    : [
        `This directory brings together ${projectCount} projects and ${units} available units from ${developerCount} developers in Egypt. Every price comes from the developer's own inventory and carries the date it was last updated, so you can tell a fresh price from an old one.`,
        "Start with the area that suits you, then compare projects by starting price, payment plan and delivery date rather than price alone. A cheaper project can cost more in practice if it needs a larger down payment, delivers later or comes without finishing.",
        "Torn between two projects? Open each project page and compare the available units by size and price per square metre, or send us your budget and preferred area on WhatsApp for a shortlist.",
      ];
  return `<section class="prose" style="margin-top:48px"><h2>${ar ? "إزاي تستخدم دليل المشاريع" : "How to use this project directory"}</h2>${paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`).join("")}</section>`;
}

// Area guides name projects in their text: link the first mention of each project that is
// listed on the page (whole names only, never inside a heading or an existing link).
function linkAreaProjects(html, projects, ar) {
  let out = html;
  const seen = new Set();
  const targets = (projects || [])
    .filter((project) => project?.slug && String(project.name || "").trim().length >= 4)
    .sort((a, b) => String(b.name).length - String(a.name).length);
  for (const project of targets) {
    const name = escapeHtml(String(project.name).trim());
    if (seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const pattern = new RegExp(`(^|[^A-Za-z0-9>])(${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?![A-Za-z0-9])(?![^<]*</a>)(?![^<]*</h[1-6]>)`, "i");
    if (!pattern.test(out)) continue;
    const href = ar ? `/projects/${project.slug}` : `/en/projects/${project.slug}`;
    out = out.replace(pattern, (_, before, label) => `${before}<a href="${escapeHtml(href)}">${label}</a>`);
  }
  return out;
}

// Buyer guide on /ar/ (GEO, Nov 2026): a quotable answer paragraph, key takeaways, the
// questions AI engines fan a "buy from the developer" query out into (each H2 opens with
// the answer), an area table built from live inventory, and a visible FAQ mirrored in
// FAQPage schema. Every number comes from the listed units, so nothing goes stale. No
// external website and no brand-name targeting (Ahmed's rules).
function robustMin(values, minCount = 5) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  const ok = [...counts.entries()].filter(([, n]) => n >= minCount).map(([v]) => v).sort((a, b) => a - b);
  return ok.length ? ok[0] : null;
}
function robustMax(values, minCount = 5) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  const ok = [...counts.entries()].filter(([, n]) => n >= minCount).map(([v]) => v).sort((a, b) => b - a);
  return ok.length ? ok[0] : null;
}
function modeOf(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
}
function fmtNum(value) {
  return new Intl.NumberFormat("en-EG").format(value);
}
function inventoryFacts(projects) {
  const units = projects.flatMap((project) => project.units).filter((unit) => !isCommercialUnit(unit));
  const downs = units.map((unit) => percentValue(unit.down_payment_text)).filter((v) => v !== null && v > 0 && v <= 100);
  const years = units.map((unit) => yearsValue(unit.installments_text)).filter((v) => v && v <= 20);
  const ready = projects.filter((project) => /استلام فوري/.test(deliveryTag(project, true)));
  return {
    minDown: robustMin(downs),
    usualDown: modeOf(downs),
    maxYears: robustMax(years),
    usualYears: modeOf(years),
    ready,
  };
}
function areaRows(areaList) {
  return areaList.map((entry) => {
    const units = entry.projects.flatMap((project) => project.units).filter((unit) => !isCommercialUnit(unit));
    const prices = units.map((unit) => numberValue(unit.starting_price)).filter((v) => v > 0).sort((a, b) => a - b);
    const sqm = units.filter(hasInstallmentPrice).map(pricePerSqm).filter(Boolean).sort((a, b) => a - b);
    const downs = units.map((unit) => percentValue(unit.down_payment_text)).filter((v) => v !== null && v > 0 && v <= 100);
    const years = units.map((unit) => yearsValue(unit.installments_text)).filter((v) => v && v <= 20);
    return {
      area: entry.area,
      projects: entry.projects.length,
      units: units.length,
      minPrice: prices[0] || 0,
      averageSqm: sqm.length >= 10 ? Math.round(mean(sqm)) : 0,
      minDown: robustMin(downs, 3),
      maxYears: robustMax(years, 3),
    };
  }).filter((row) => row.units >= 10);
}
function homeFaq(facts) {
  const down = facts.minDown !== null ? `${facts.minDown}%` : "5%";
  const years = facts.maxYears ? yearsAr(facts.maxYears) : "10 سنين";
  return [
    ["بتاخدوا عمولة من المشتري؟", "لا. إحنا مش بنضيف عمولة على سعر المطور، والعقد بيتمضي مع المطور مباشرة بالسعر المؤكد وقت الحجز."],
    ["الأسعار اللي على الموقع نهائية؟", "دي أحدث أسعار مسجلة من قوايم المطورين، والموقع بيتحدث كل يوم وجنب كل سعر تاريخ آخر تحديث. السعر النهائي بيتأكد مع المطور وقت الاستفسار لأنه ممكن يتغير في أي وقت."],
    ["أقل مقدم ممكن كام؟", `أقل مقدم في الوحدات المتاحة دلوقتي ${down}، والتقسيط بيوصل لـ ${years}. خد بالك من الدفعة التانية بعد المقدم ومن المبلغ اللي هتحتاجه أول سنتين، لأنهم ممكن يبقوا أكبر من المقدم نفسه.`],
    ["الوحدات ريسيل ولا من المطور؟", "الوحدات المعروضة من قوايم المطورين مباشرة، ومنها مشاريع جديدة ومشاريع استلام فوري. نوع الاستلام ونظام السداد مكتوبين في صفحة كل مشروع."],
    ["وديعة الصيانة كام وبتتدفع إمتى؟", "في أغلب المشاريع بين 8% و10% من سعر الوحدة، وبتتدفع قبل الاستلام أو معاه، وفي الساحل ممكن تبقى أعلى. اطلبها مكتوبة قبل التعاقد."],
    ["أقدر أبيع الوحدة قبل الاستلام؟", "في أغلب المشاريع أيوه، بشرط تكون دافع نسبة معينة من الأقساط، وغالبًا فيه رسوم تنازل عند المطور. وعند البيع فيه ضريبة تصرفات عقارية 2.5%."],
    ["العائد من الإيجار أو إعادة البيع مضمون؟", "لا. أي عائد متوقع تقدير مبني على افتراضات بتتغير، وسعر الإعلان مش دليل على سعر بيع فعلي."],
  ];
}
function homeAnswer(projectCount, unitCount, developerCount, facts) {
  const down = facts.minDown !== null ? `${facts.minDown}%` : "5%";
  const years = facts.maxYears ? yearsAr(facts.maxYears) : "10 سنين";
  return `تقدر تشتري شقة أو فيلا أو شاليه من المطور مباشرة في مصر بمقدم يبدأ من ${down} وتقسيط لحد ${years}. الدليل ده بيقارن ${projectCount} مشروع و${fmtNum(unitCount)} وحدة من ${developerCount} مطور في التجمع الخامس والشيخ زايد والساحل الشمالي ومستقبل سيتي، بالسعر وسعر المتر والمقدم وميعاد الاستلام، وكل الأسعار متحدثة من قوايم المطورين.`;
}
function homeTakeaways(projectCount, unitCount, facts, rows) {
  const cheapest = [...rows].filter((row) => row.minPrice).sort((a, b) => a.minPrice - b.minPrice)[0];
  const items = [
    `${projectCount} مشروع و${fmtNum(unitCount)} وحدة متاحة بأسعارها، من قوايم المطورين مباشرة.`,
    facts.minDown !== null && facts.maxYears ? `أقل مقدم ${facts.minDown}% وأطول تقسيط ${yearsAr(facts.maxYears)}، والأشهر مقدم ${facts.usualDown}% وتقسيط ${yearsAr(facts.usualYears)}.` : "",
    cheapest ? `أرخص سعر بداية لوحدة سكني في ${cheapest.area.ar}: ${formatPrice(cheapest.minPrice, "ar")}.` : "",
    facts.ready.length ? `${projectsAr(facts.ready.length)} فيها وحدات استلام فوري.` : "",
    "السعر المعلن مش التكلفة كلها: وديعة الصيانة غالبًا من 8% لـ 10% من سعر الوحدة.",
    "مفيش عمولة مضافة على المشتري، والعقد بيتمضي مع المطور مباشرة.",
  ].filter(Boolean);
  return `<section class="keys" aria-labelledby="keys-h"><h2 id="keys-h">أهم النقاط</h2><ul>${items.map((text) => `<li>${escapeHtml(text)}</li>`).join("")}</ul></section>`;
}
function homeBuyerGuide(facts, rows) {
  const down = facts.minDown !== null ? `${facts.minDown}%` : "5%";
  const years = facts.maxYears ? yearsAr(facts.maxYears) : "10 سنين";
  const tableRows = rows.map((row) => `<tr><th scope="row"><a href="/ar/areas/${escapeHtml(row.area.slug)}">${escapeHtml(row.area.ar)}</a>${apartmentsPageLinkAr(row.area.slug, "<br><small>", "</small>")}</th><td>${row.projects}</td><td>${row.minPrice ? escapeHtml(priceShortAr(row.minPrice)) : "—"}</td><td>${row.averageSqm ? `${fmtNum(row.averageSqm)} جنيه` : "—"}</td><td>${row.minDown !== null ? `${row.minDown}%` : "—"}</td><td>${row.maxYears ? escapeHtml(yearsAr(row.maxYears)) : "—"}</td></tr>`).join("");
  const readyLinks = [...facts.ready].sort((a, b) => b.units.length - a.units.length).slice(0, 5)
    .map((project) => `<a href="/projects/${escapeHtml(project.slug)}">${escapeHtml(project.name)}</a>`).join("، ");
  const block = (id, h2, answer, rest = "") => `<section class="qa" id="${id}"><h2>${h2}</h2><p class="ans">${answer}</p>${rest}</section>`;
  return `<div class="bguide">
${block("what", "يعني إيه تشتري من المطور مباشرة؟", "يعني تحجز الوحدة من الشركة اللي بتبني المشروع وبسعر قايمتها الرسمية، غالبًا وهي لسه تحت الإنشاء، وبخطة التقسيط بتاعة المطور. العقد بيبقى بينك وبين المطور، ودورنا إننا نقارنلك البدائل ونتأكد من السعر والتوفر قبل الحجز.")}
${block("vs-resale", "أشتري من المطور ولا ريسيل؟", "من المطور لو عايز مقدم قليل وتقسيط طويل. ريسيل لو محتاج تستلم بسرعة في مشروع جاهز وعندك كاش أكتر.", `<div class="table"><table><thead><tr><th scope="col">المعيار</th><th scope="col">من المطور</th><th scope="col">ريسيل</th></tr></thead><tbody>
<tr><th scope="row">المقدم</th><td>من ${escapeHtml(down)}، والأشهر ${facts.usualDown ?? 5}%</td><td>غالبًا أعلى، وجزء كبير منه كاش</td></tr>
<tr><th scope="row">التقسيط</th><td>لحد ${escapeHtml(years)}</td><td>الباقي من أقساط المالك الأصلي، أو كاش</td></tr>
<tr><th scope="row">الاستلام</th><td>من سنتين لـ 5 سنين، أو فوري في مشاريع جاهزة</td><td>غالبًا أقرب أو فوري</td></tr>
<tr><th scope="row">السعر</th><td>سعر القايمة الرسمية</td><td>بالتفاوض، وممكن يزيد أو يقل عن السوق</td></tr>
<tr><th scope="row">رسوم إضافية</th><td>وديعة صيانة</td><td>رسوم تنازل عند المطور + ضريبة تصرفات 2.5%</td></tr>
<tr><th scope="row">أكبر خطر</th><td>تأخير التسليم</td><td>حالة الوحدة والمديونيات اللي عليها</td></tr>
</tbody></table></div>`)}
${rows.length ? block("by-area", "الأسعار بتبدأ من كام في كل منطقة؟", "أسعار البداية للوحدات السكني بتختلف حسب المنطقة. الجدول ده محسوب من الوحدات المتاحة دلوقتي، وسعر المتر هو الوسيط (السعر ÷ المساحة) مش المتوسط، علشان الوحدات الشاذة ما تأثرش عليه.", `<div class="table"><table><thead><tr><th scope="col">المنطقة</th><th scope="col">المشاريع</th><th scope="col">يبدأ من</th><th scope="col">وسيط سعر المتر</th><th scope="col">أقل مقدم</th><th scope="col">أطول تقسيط</th></tr></thead><tbody>${tableRows}</tbody></table></div>`) : ""}
${block("down-payment", "أقل مقدم ممكن كام؟", `أقل مقدم في الوحدات المتاحة دلوقتي ${escapeHtml(down)}، وأطول تقسيط ${escapeHtml(years)}. الأشهر في السوق مقدم ${facts.usualDown ?? 5}% وتقسيط ${escapeHtml(yearsAr(facts.usualYears || 8))}، بس بص على الدفعة التانية والمبلغ اللي هتحتاجه أول سنتين قبل ما تقارن بالمقدم لوحده.`)}
${block("hidden-costs", "إيه المصاريف اللي مش في السعر المعلن؟", "أهمها وديعة الصيانة، وغالبًا من 8% لـ 10% من سعر الوحدة وبتتدفع قبل الاستلام أو معاه. كمان اسأل عن الجراج والنادي ورسوم التنازل لو هتبيع قبل الاستلام، وعند البيع فيه ضريبة تصرفات عقارية 2.5%.")}
${block("steps", "خطوات حجز وحدة من المطور إيه؟", "بتختار الوحدة، وبعدين تدفع جدية حجز (غالبًا بترجعلك لو ماكملتش)، وبعدين تدفع المقدم وتمضي العقد مع المطور.", "<ol><li>حدد الميزانية الكلية والمقدم المتاح.</li><li>قارن 3 لـ 5 وحدات بنفس النوع والمساحة والتشطيب وميعاد الاستلام.</li><li>اتأكد من السعر والتوفر مع المطور.</li><li>ادفع جدية الحجز.</li><li>اقرا العقد، ويُفضل مع محامي مستقل، قبل ما تدفع المقدم كامل.</li></ol>")}
${block("delay", "لو المطور اتأخر في التسليم أعمل إيه؟", "ارجع للعقد: هتلاقي ميعاد الاستلام وفترة السماح (غالبًا من 6 شهور لسنة) والتعويض بعدها. لو بند التعويض مش مكتوب، اطلب إضافته قبل ما تمضي، وشوف سجل المطور في مشاريعه اللي اتسلمت قبل كده.")}
${facts.ready.length ? block("ready", "فين ألاقي استلام فوري؟", `فيه ${escapeHtml(projectsAr(facts.ready.length))} فيها وحدات استلام فوري دلوقتي، زي ${readyLinks}. الجاهز غالبًا مقدمه أعلى وتقسيطه أقصر من الأوف بلان.`) : ""}
</div>`;
}
function homeFaqHtml(faq) {
  return `<section class="hfaq" aria-labelledby="hfaq-h"><h2 id="hfaq-h">أسئلة شائعة عن الشراء من المطور</h2>${faq.map(([q, a]) => `<div class="fq"><h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p></div>`).join("")}<p class="note"><a href="/faq">كل الأسئلة الشائعة ←</a></p></section>`;
}
function homeGuideStyles() {
  return `.dhero .byline{margin:10px 0 0;color:#d8c9a8;font-size:13px}.dhero .byline a{color:#fff}
.keys{margin-top:34px;padding:22px 24px;border:1px solid var(--line);border-inline-start:4px solid var(--gold);border-radius:16px;background:#fff}.keys h2{margin:0 0 10px;font-size:22px}.keys ul{margin:0;padding-inline-start:20px;display:grid;grid-template-columns:1fr 1fr;gap:6px 28px}.keys li{line-height:1.8}
.bguide{margin-top:56px;max-width:900px}.qa{margin-top:34px}.qa h2{margin:0 0 8px;font-size:24px}.qa .ans{font-size:16.5px;color:#26332d;margin:0 0 12px}.qa ol{padding-inline-start:22px;line-height:2}.bguide .table table{min-width:560px;background:#fff;border:1px solid var(--line);border-radius:12px}.bguide th[scope=row]{font-weight:700;color:#14352a;background:#fbf7f0}
.hfaq{margin-top:56px;max-width:900px}.hfaq h2{font-size:26px}.fq{padding:14px 0;border-bottom:1px solid var(--line)}.fq h3{margin:0 0 4px;font-size:17px;color:#14352a}.fq p{margin:0;color:#3d4a43}
@media(max-width:620px){.keys ul{grid-template-columns:1fr}.qa h2{font-size:20px}.hfaq h2{font-size:22px}}`;
}

function renderDirectory(allProjects, lang, articles = []) {
  const ar = lang === "ar";
  const path = ar ? "/ar/" : "/en/directory/";
  const alternatePath = ar ? "/en/directory/" : "/ar/";
  const listedProjects = allProjects.filter(hasAvailableUnits);
  const unitCount = listedProjects.reduce((sum, project) => sum + project.units.length, 0);
  const lastUpdated = listedProjects.map(projectLastUpdated).filter(Boolean).sort().pop();
  const projectsPath = (project) => (ar ? `/projects/${project.slug}` : `/en/projects/${project.slug}`);

  // Areas: the main indexable areas as photo cards, ordered by how many projects they have.
  const areaStats = new Map();
  const otherAreas = new Map();
  for (const project of listedProjects) {
    const area = areaFor(projectLocation(project));
    if (!area.indexable) {
      if (OTHER_AREA_AR[area.slug] || !ar) otherAreas.set(area.slug, ar ? OTHER_AREA_AR[area.slug] : area.en);
      continue;
    }
    const entry = areaStats.get(area.slug) || { area, projects: [], min: 0 };
    entry.projects.push(project);
    const min = projectMinPrice(project);
    if (min && (!entry.min || min < entry.min)) entry.min = min;
    areaStats.set(area.slug, entry);
  }
  const areaList = [...areaStats.values()].sort((a, b) => b.projects.length - a.projects.length);
  const areaImage = (entry) => {
    const top = [...entry.projects].sort((a, b) => b.units.length - a.units.length).find((project) => clean(project.image_url, ""));
    return top ? projectImage(top) : projectImage(entry.projects[0]);
  };
  const areaCards = areaList.map((entry) => `<a class="area" href="/${lang}/areas/${entry.area.slug}"><img ${imgSrcAttrs(areaImage(entry), 400)} alt="${escapeHtml(ar ? entry.area.ar : entry.area.en)}" loading="lazy" decoding="async" width="400" height="190"><div><h3>${escapeHtml(ar ? entry.area.ar : entry.area.en)}</h3><span>${ar ? projectsAr(entry.projects.length) : `${entry.projects.length} projects`}${entry.min ? ` · ${ar ? "من" : "from"} ${escapeHtml(formatPrice(entry.min, lang))}` : ""}</span></div></a>`).join("");
  const otherAreaChips = [...new Set(otherAreas.values())].filter(Boolean).slice(0, 10);

  // Developers: every company once (name variants merged), best-known first, logo or initials.
  const devList = developerGroups(listedProjects);
  const devCards = devList.map((group) => developerTile(group, lang)).join("");

  // Arabic buyer guide (answer paragraph, takeaways, Q&A sections, area table, FAQ).
  const facts = ar ? inventoryFacts(listedProjects) : null;
  const rows = ar ? areaRows(areaList) : [];
  const faq = ar ? homeFaq(facts) : [];

  // Projects: every listed project is in the HTML (crawlable); CSS-only filters and "show all".
  const sorted = interleaveByDeveloper(listedProjects);
  const topAreas = areaList.slice(0, 3).map((entry) => entry.area);
  const filters = [
    ["all", ar ? "الكل" : "All", ""],
    ...topAreas.map((area) => [`a-${area.slug}`, ar ? area.ar : area.en, `.pcard:not([data-area="${area.slug}"])`]),
    ["ready", ar ? "استلام فوري" : "Ready to move", ".pcard:not([data-ready])"],
    ["apartment", ar ? "شقق" : "Apartments", '.pcard:not([data-types~="apartment"])'],
    ["villa", ar ? "فيلات" : "Villas", '.pcard:not([data-types~="villa"])'],
    ["chalet", ar ? "شاليهات" : "Chalets", '.pcard:not([data-types~="chalet"])'],
    ["u10", ar ? "أقل من 10 مليون" : "Under 10M EGP", ".pcard:not([data-u10])"],
  ];
  const filterCss = filters.filter(([, , rule]) => rule).map(([id, , rule]) => `.dproj:has(#f-${id}:checked) .pcard{display:block}.dproj:has(#f-${id}:checked) ${rule}{display:none}`).join("")
    + ".dproj:has(.fbar input:checked:not(#f-all)) .showall{display:none}";
  const filterBar = `<div class="fbar" role="radiogroup" aria-label="${ar ? "فلترة المشاريع" : "Filter projects"}">${filters.map(([id, label], index) => `<input type="radio" name="pf" id="f-${id}"${index === 0 ? " checked" : ""}><label for="f-${id}">${escapeHtml(label)}</label>`).join("")}</div>`;
  const projectCards = sorted.map((project) => projectCardHtml(project, lang)).join("");

  const guideList = (articles || []).filter((article) => (article.language || "ar") === lang && article.slug && article.title).slice(0, 3);
  const embedded = embeddedGuidePaths(articles, allProjects.map((project) => ({ ...project, id: project.id || project.project_id })), new Set(allProjects.filter((project) => (project.units || []).length).map((project) => String(project.id || project.project_id))));
  const guideCards = guideList.length
    ? guideList.map((article) => `<a class="g3" href="${escapeHtml((ar && embedded.get(article.slug)) || `${lang === "en" ? "/en" : ""}/guides/${article.slug}/`)}"><small>${ar ? "دليل" : "Guide"}</small><h3>${escapeHtml(article.title)}</h3></a>`).join("")
    : Object.entries(ar ? GUIDES : ENGLISH_GUIDES).slice(0, 3).map(([slug, guide]) => `<a class="g3" href="${ar ? "" : "/en"}/guides/${slug}/"><small>${ar ? "دليل" : "Guide"}</small><h3>${escapeHtml(guide.title || guide.h1 || slug)}</h3></a>`).join("");

  // /ar/ (Search Console, Dec 2026): 268 impressions, 1 click. Shorter title that fits Google's
  // width and a snippet with the payment-plan numbers buyers compare. Counts are projects, not
  // units (the inventory keeps one unit per type per project).
  const title = ar
    ? `أسعار الكمبوندات في مصر 2026 — ${projectsAr(listedProjects.length)} بالتقسيط | Tycoons`
    : `Egypt Property Projects 2026 — ${listedProjects.length} Projects with Prices | Tycoons`;
  const homePlan = ar && facts && facts.minDown !== null && facts.maxYears ? `: مقدم من ${facts.minDown}% وتقسيط لحد ${yearsAr(facts.maxYears)}` : "";
  const description = ar
    ? `أسعار ${listedProjects.length} كمبوند ومشروع عقاري 2026 من ${developerGroups(listedProjects).length} مطور في التجمع الخامس والشيخ زايد والساحل الشمالي ومستقبل سيتي${homePlan}. قارن السعر وسعر المتر والاستلام.`
    : `Compare ${listedProjects.length} projects and ${unitCount} units in New Cairo, North Coast, Sheikh Zayed and Mostakbal City: prices, payment plans and delivery.`;
  const body = `<style>${directoryStyles()}${ar ? homeGuideStyles() : ""}${filterCss}</style>
<section class="dhero"><div class="dwrap"><p class="crumbs"><a href="${ar ? "/" : "/en/"}">${ar ? "الرئيسية" : "Home"}</a> ‹ ${ar ? "دليل المشاريع" : "Project directory"}</p>
<h1>${ar ? "دليل الكمبوندات والمشاريع العقارية في مصر 2026" : "Egypt property project directory 2026"}</h1>
<p class="lead">${ar ? escapeHtml(homeAnswer(listedProjects.length, unitCount, devList.length, facts)) : `Compare ${listedProjects.length} projects from Egypt's leading developers by updated price, size, payment plan and delivery — straight from developer inventory.`}</p>
${ar ? `<p class="byline">كتبه وراجعه: <a href="${AUTHOR_PATH}" rel="author">أحمد محمود</a> — خبرة 11 سنة في السوق العقاري المصري${lastUpdated ? ` · آخر تحديث: ${escapeHtml(formatDate(lastUpdated, "ar"))}` : ""}</p>` : ""}
${ar ? voiceBox() : ""}${searchMount(lang)}
<div class="stats"><div><b>${listedProjects.length}</b><span>${ar ? "مشروع متاح" : "projects"}</span></div><div><b>${new Intl.NumberFormat("en-EG").format(unitCount)}</b><span>${ar ? "وحدة محدّثة" : "units"}</span></div><div><b>${devList.length}</b><span>${ar ? "مطور عقاري" : "developers"}</span></div>${lastUpdated ? `<div><b>${escapeHtml(formatDate(lastUpdated, lang))}</b><span>${ar ? "آخر تحديث للأسعار" : "last price update"}</span></div>` : ""}</div>
</div></section>
<main class="dmain">
${ar ? homeTakeaways(listedProjects.length, unitCount, facts, rows) : ""}
<div class="sh" id="areas"><div><h2>${ar ? "استكشف حسب المنطقة" : "Explore by area"}</h2><p>${ar ? "أسعار البداية من الوحدات المتاحة حاليًا" : "Starting prices from currently available units"}</p></div></div>
<div class="areas">${areaCards}</div>
${otherAreaChips.length ? `<div class="chips"><span class="chip">${ar ? "مناطق تانية:" : "Other areas:"}</span>${[...otherAreas.entries()].filter(([, name]) => name).filter(([, name], i, list) => list.findIndex(([, n]) => n === name) === i).slice(0, 10).map(([slug, name]) => `<a class="chip" href="/${lang}/areas/${escapeHtml(slug)}">${escapeHtml(name)}</a>`).join("")}</div>` : ""}
<div class="sh" id="developers"><div><h2>${ar ? "المطورين العقاريين" : "Developers"}</h2><p>${ar ? "مرتبين من الأشهر للأقل شهرة — اضغط على أي شركة تشوف كل مشاريعها" : "Best-known first — open any developer to see all its projects"}</p></div></div>
<input type="checkbox" id="all-devs" hidden><div class="devs${devList.length > 14 ? " lim" : ""}">${devCards}</div>
${devList.length > 14 ? `<div class="showall"><label class="more" for="all-devs">${ar ? `اعرض كل المطورين (${devList.length})` : `Show all developers (${devList.length})`}</label></div>` : ""}
<section class="dproj" aria-labelledby="projects-h"><div class="sh"><div><h2 id="projects-h">${ar ? "المشاريع المتاحة" : "Available projects"}</h2><p>${ar ? "اختار فلتر عشان تضيّق النتايج" : "Pick a filter to narrow the list"}</p></div></div>
${filterBar}<input type="checkbox" id="show-all" hidden><div class="pgrid lim">${projectCards}</div>
<div class="showall"><label class="more" for="show-all">${ar ? `اعرض كل المشاريع (${listedProjects.length})` : `Show all projects (${listedProjects.length})`}</label></div></section>
${ar ? homeBuyerGuide(facts, rows) : ""}
${ar ? homeFaqHtml(faq) : ""}
${directoryDevelopersGuide(devList, lang)}
${directoryAbout(ar, listedProjects.length, unitCount, devList.length)}
<div class="sh"><div><h2>${ar ? "أدلة تساعدك تقرر" : "Guides to help you decide"}</h2></div><a class="more" href="${ar ? "/guides/" : "/en/guides/"}">${ar ? "كل الأدلة ←" : "All guides →"}</a></div>
<div class="guides3">${guideCards}</div>
</main>
<div class="band"><div class="dwrap"><div><h2>${ar ? "محتار بين مشروعين؟" : "Torn between two projects?"}</h2><p>${ar ? "ابعتلنا الميزانية والمنطقة ونرشحلك أنسب 3 مشاريع." : "Send us your budget and preferred area and we'll shortlist the best 3 projects."}</p></div><a class="wa" href="https://wa.me/${WHATSAPP_NUMBER}" rel="noopener">${WA_ICON}<span>${ar ? "كلمنا على واتساب" : "Chat on WhatsApp"}</span></a></div></div>`;
  return renderPage({
    lang,
    title,
    description,
    path,
    alternatePath,
    body,
    schemas: [
      { "@context": "https://schema.org", "@type": "CollectionPage", name: title, url: `${SITE_URL}${path}`, description, inLanguage: ar ? "ar-EG" : "en", ...(lastUpdated ? { dateModified: lastUpdated } : {}) },
      ...(faq.length ? [{ "@context": "https://schema.org", "@type": "FAQPage", inLanguage: "ar-EG", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }] : []),
      { "@context": "https://schema.org", "@type": "ItemList", name: ar ? "المشاريع المتاحة" : "Available projects", numberOfItems: sorted.length, itemListElement: sorted.slice(0, 50).map((project, index) => ({ "@type": "ListItem", position: index + 1, name: project.name, url: `${SITE_URL}${projectsPath(project)}` })) },
    ],
  });
}

// Ids of the units that still have a page; null when none loaded, so a failed units fetch never
// strips every unit link from a guide (see unlinkMissingUnits in _article-render.cjs).
function liveUnitIdsOf(projects) {
  const ids = new Set(projects.flatMap((item) => (item.units || []).map((unit) => String(unit.id))));
  return ids.size ? ids : null;
}

function renderProject(projects, slug, lang, article = null) {
  const project = projects.find((item) => item.slug === slug);
  if (!project) return null;
  const ar = lang === "ar";
  const path = ar ? `/projects/${slug}` : `/en/projects/${slug}`;
  const alternatePath = ar ? `/en/projects/${slug}` : `/projects/${slug}`;
  const location = projectLocation(project);
  const area = areaFor(location);
  const image = projectImage(project);
  const updated = projectLastUpdated(project);
  const units = [...new Map(project.units.map((unit) => [
    [unit.unit_type, unit.bedrooms_text, unit.area_sqm, unit.starting_price].join("|"),
    unit,
  ])).values()].slice(0, 60);
  const minPrice = projectMinPrice(project);
  const maxPrice = projectMaxPrice(project);
  const hasUnits = units.length > 0;
  const buyer = projectBuyerStats(units);
  const priceSummary = hasUnits
    ? (ar
      ? `الأسعار الظاهرة بتبدأ من ${formatPrice(minPrice, lang)} وبتوصل إلى ${formatPrice(maxPrice, lang)} عبر ${units.length} خيار.`
      : `Currently listed prices range from ${formatPrice(minPrice, lang)} to ${formatPrice(maxPrice, lang)} across ${units.length} options.`)
    : (ar ? "لا توجد أسعار تفصيلية منشورة حاليًا." : "No detailed prices are currently published.");
  const localizedContent = localizedProjectContent(project,lang);
  // Written guides say the starting price with a token, filled from the live units here as on the
  // static pages ("{{min_price}}" -> "5,845,000"), so the copy never goes stale.
  // Dec 2026: more tokens (per unit type, price per m², live price sentences) and the developer-price date
  // next to prices in paragraphs and answers (_price-tokens.cjs). Titles and meta keep no date.
  const fillTokens = (value) => fillPriceTokens(value, project.units, { lang });
  const fillDated = (value) => fillPriceTokens(value, project.units, { lang, dated: true });
  // The project carries its own full written guide: don't repeat an older embedded guide,
  // the developer bio, or a "no units" notice under it.
  const ownGuide = hasIndexableContent(project, lang);
  // Leaders' title pattern: project + intent words + year + "from" price, Western digits.
  const minM = millions(minPrice);
  const defaultTitle = ar
    ? `${project.name}: الأسعار وأنظمة السداد 2026${minM ? ` — من ${minM} مليون` : ""} | Tycoons`
    : `${project.name} Prices & Payment Plans 2026${minM ? ` — from EGP ${minM}M` : ""} | Tycoons`;
  const searchContent = PROJECT_SEARCH_CONTENT[slug]?.[lang];
  const contentVars = { project, location, priceSummary, unitCount: units.length };
  const description = fillTokens(localizedContent?.seo_description) || searchContent?.description?.(contentVars) || (ar
    ? `${project.name} من ${project.developer} في ${location}. قارن الوحدات المتاحة والأسعار وخطط السداد والاستلام.`
    : `${project.name} by ${project.developer} in ${location}. Compare available units, prices, payment plans and delivery.`);
  // The developer page is only published when one of its projects has units; a project shown
  // through its written guide alone must not link a developer page that 404s (audit SEO-05).
  const developerHasPage = hasUnits || projects.some((item) => developerKey(item.developer) === developerKey(project.developer) && (item.units || []).length > 0);
  const crumbs = [
    { name: ar ? "الرئيسية" : "Home", path: "/" },
    { name: ar ? area.ar : area.en, path: `/${lang}/areas/${area.slug}` },
    ...(developerHasPage ? [{ name: project.developer, path: `/${lang}/developers/${slugify(project.developer)}` }] : []),
    { name: project.name, path },
  ];
  const message = encodeURIComponent(
    `Hello Tycoons Investments,\nI am interested in this project:\n\nProject: ${project.name}\nDeveloper: ${project.developer}\nLocation: ${location}\nStarting price: ${formatPrice(projectMinPrice(project), "en")}\nStatus: Available\n\nURL: ${SITE_URL}${path}\n\nPlease send me available options and details.\n\nSource: project_page\nPage: ${SITE_URL}${path}`,
  );
  const extraSections = localizedContent?.article_sections?.length
    ? renderLocalizedSections(localizedContent.article_sections,{escapeHtml,replaceTokens:fillTokens,replaceText:fillDated})
    : (searchContent?.sections?.(contentVars) || [])
    .map(([heading, text]) => `<section><h2>${escapeHtml(heading)}</h2><p>${escapeHtml(text)}</p></section>`)
    .join("");
  const projectFaq = localizedContent?.faq?.length?localizedContent.faq.map((item)=>[fillTokens(item.question),fillDated(item.answer)]):(searchContent?.faq?.(contentVars) || []);
  const visibleProjectFaq = localizedContent?.article_sections?.some((section) => /أسئلة شائعة|frequently asked|\bfaq\b/i.test(String(section.heading || ""))) ? [] : projectFaq;
  // English only: the Arabic project page is the pre-rendered one (scripts/lib/data-pages.cjs), which adds this block itself.
  const showcase = ar ? "" : showcaseHtml({
    slug: project.slug, lang, units,
    images: [...new Set([project.image_url, ...clean(project.gallery_urls, "").split(","), ...project.units.map((unit) => unit.image_url)].map((url) => clean(url, "").trim()).filter(Boolean))],
  });
  const body = `<main><p class="crumbs">${crumbs.map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" / ")}</p>
  <section class="hero">${logoBadge(projectLogo(project), 40)}<span class="eyebrow">${escapeHtml(project.developer)} · ${escapeHtml(location)}</span><h1>${escapeHtml(localizedContent?.h1 || (ar && PROJECT_NAMES_AR[project.slug]?.h1) || project.name)}</h1><p class="lead">${escapeHtml(description)}</p>
  ${image ? `<img ${heroSrcAttrs(image, 960)} alt="${escapeHtml(`${project.name} — ${location}`)}" width="960" height="540" style="width:100%;max-height:460px;object-fit:contain;background:#0d1f18;border-radius:20px" fetchpriority="high">` : ""}
  <div class="facts">${hasUnits ? `<div class="fact"><small>${ar ? "يبدأ من" : "Starting from"}</small><strong>${escapeHtml(formatPrice(minPrice, lang))}</strong></div>
  <div class="fact"><small>${ar ? "أعلى سعر ظاهر" : "Highest listed price"}</small><strong>${escapeHtml(formatPrice(projectMaxPrice(project), lang))}</strong></div>
  <div class="fact"><small>${ar ? "الخيارات" : "Options"}</small><strong>${units.length}</strong></div>${buyer.averageSqm ? `<div class="fact"><small>${ar ? "متوسط سعر المتر" : "Average price per m²"}</small><strong>${escapeHtml(formatPrice(buyer.averageSqm, lang))}</strong></div>` : ""}${buyer.minDown !== null ? `<div class="fact"><small>${ar ? "أقل مقدم" : "Lowest down payment"}</small><strong>${buyer.minDown}%</strong></div>` : ""}${buyer.maxYears ? `<div class="fact"><small>${ar ? "أطول فترة تقسيط" : "Longest instalment plan"}</small><strong>${buyer.maxYears} ${ar ? (buyer.maxYears > 2 && buyer.maxYears < 11 ? "سنين" : "سنة") : "years"}</strong></div>` : ""}` : `<div class="fact"><small>${ar ? "الأسعار" : "Pricing"}</small><strong>${ar ? "تواصل معنا لأحدث سعر" : "Contact us for the latest price"}</strong></div>`}
  <div class="fact"><small>${ar ? "آخر تحديث" : "Last updated"}</small><strong>${escapeHtml(formatDate(updated, lang))}</strong></div></div>
  <a class="cta" href="https://wa.me/${WHATSAPP_NUMBER}?text=${message}">${ar ? "اسأل عن المشروع" : "Ask about the project"}</a></section>${showcase ? `<div style="margin:28px 0 8px;border-radius:24px;overflow:clip">${showcase}</div><script src="/showcase.js" defer></script>` : ""}${extraSections}
  ${ownGuide && article && article.slug ? `<p><a href="${lang === "en" ? "/en" : ""}/guides/${escapeHtml(article.slug)}/">${escapeHtml(article.title)}</a></p>` : ""}${!ownGuide && article && article.body_markdown ? `<section id="article"><span class="eyebrow">${ar ? "دليل Tycoons — تمت مراجعته قبل النشر" : "Tycoons guide — reviewed before publication"}</span><h2>${escapeHtml(article.title)}</h2>${article.excerpt ? `<p class="lead">${escapeHtml(article.excerpt)}</p>` : ""}${priceDateNoteHtml({ markdown: article.body_markdown, reviewedAt: article.reviewed_at, ar, unitsHref: hasUnits ? "#units" : "" })}${renderSafeMarkdown(publicEditorialMarkdown(article.body_markdown, ar), { liveUnitIds: liveUnitIdsOf(projects) })}</section>` : ""}
  ${(() => { const info = developerHasPage ? developerInfo(project.developer) : null; const about = info && (ar ? info.about_ar : info.about_en); if (ownGuide) return info ? `<p><a href="/${lang}/developers/${escapeHtml(info.slug)}">${ar ? `كل مشاريع ${escapeHtml(info.name_ar || info.name)}` : `All projects by ${escapeHtml(info.name)}`}</a></p>` : ""; return about ? `<section><h2>${ar ? `عن المطور: ${escapeHtml(info.name_ar || info.name)}` : `About the developer: ${escapeHtml(info.name)}`}</h2><p>${escapeHtml(about)}</p><p><a href="/${lang}/developers/${escapeHtml(info.slug)}">${ar ? "كل مشاريع المطور" : "All projects by this developer"}</a></p></section>` : ""; })()}
  ${!hasUnits && ownGuide ? "" : `<h2 id="units">${ar ? "الوحدات المتاحة" : "Available units"}</h2>`}${
    hasUnits
      ? `<div class="table"><table><thead><tr><th>${ar ? "النوع" : "Type"}</th><th>${ar ? "الغرف / المساحة" : "Beds / area"}</th><th>${ar ? "السعر" : "Price"}</th><th>${ar ? "سعر المتر" : "Per m²"}</th><th>${ar ? "المقدم" : "Down payment"}</th><th>${ar ? "التقسيط" : "Installments"}</th><th>${ar ? "الاستلام" : "Delivery"}</th></tr></thead><tbody>
  ${units.map((unit) => `<tr><td><a href="${escapeHtml(unitInquiry(unit, project.slug, lang))}">${escapeHtml(clean(unit.unit_type))} · ${ar ? "اسأل عن الوحدة دي" : "Ask about this unit"}</a></td><td>${isCommercialUnit(unit) ? "" : escapeHtml(clean(unit.bedrooms_text, ""))}${unit.area_sqm ? ` · ${escapeHtml(unit.area_sqm)} m²` : ""}</td><td>${escapeHtml(formatPrice(unit.starting_price, lang))}</td><td>${pricePerSqm(unit) ? escapeHtml(new Intl.NumberFormat("en-EG").format(Math.round(pricePerSqm(unit)))) : "—"}</td><td>${escapeHtml(payText(unit.down_payment_text, lang))}</td><td>${escapeHtml(payText(unit.installments_text, lang))}</td><td>${escapeHtml(payText(unit.delivery_text, lang))}</td></tr>`).join("")}
  </tbody></table></div>`
      : ownGuide ? "" : `<p class="note">${ar ? `لا توجد وحدات منشورة بأسعار تفصيلية لـ${project.name} حاليًا. تواصل معنا على واتساب وسنرسل لك أحدث قائمة أسعار وخطط سداد متاحة من ${project.developer}.` : `No units with detailed pricing are published for ${project.name} right now. Message us on WhatsApp and we'll send the latest price list and payment plans from ${project.developer}.`}</p>`
  }<p class="note">${ar ? "الأسعار والتوفر يتغيران؛ يتم التأكيد مع المطور وقت الطلب." : "Prices and availability change and are reconfirmed with the developer on request."}</p>
  ${visibleProjectFaq.map(([question, answer]) => `<section><h2>${escapeHtml(question)}</h2><p>${escapeHtml(answer)}</p></section>`).join("")}</main>`;
  const unitNavigation = hasUnits
    ? `<section aria-labelledby="unit-links"><h2 id="unit-links">${ar ? "روابط الوحدات المتاحة" : "Available unit links"}</h2><div class="grid">${units.map((unit) => `<article class="card"><h3><a href="${escapeHtml(unitPath({ ...unit, project_slug: project.slug }))}">${escapeHtml(clean(unit.unit_type))}${unit.area_sqm ? ` - ${escapeHtml(unit.area_sqm)} m²` : ""}</a>${unit.created_at && Date.now() - Date.parse(unit.created_at) <= 7 * 86400000 ? ` <small style="color:#137a3f;font-weight:700">${ar ? "جديد" : "New"}</small>` : ""}</h3><p>${escapeHtml(clean(unit.bedrooms_text))} · ${escapeHtml(formatPrice(unit.starting_price, lang))}</p><p>${escapeHtml(clean(unit.delivery_text))}</p></article>`).join("")}</div></section>`
    : "";

  return renderPage({
    lang,
    title: localizedContent?.seo_title || (ar && PROJECT_NAMES_AR[project.slug]?.title) || searchContent?.title?.(contentVars) || defaultTitle,
    description,
    path,
    alternatePath,
    body: body.replace("</main>", `${unitNavigation}</main>`),
    image,
    robots: hasUnits || hasIndexableContent(project, lang)
      ? "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1"
      : "noindex,follow",
    schemas: [
      breadcrumbSchema(crumbs),
      ...buildProjectSchemas({ url: `${SITE_URL}${path}`, name: project.name, projectSlug: project.slug, location, description,
        title: localizedContent?.seo_title || (ar && PROJECT_NAMES_AR[project.slug]?.title) || searchContent?.title?.(contentVars) || defaultTitle,
        language: lang, images: image ? [image] : [], modified: updated, units,
        articleSections: localizedContent?.article_sections?.length ? localizedContent.article_sections :
          (searchContent?.sections?.(contentVars) || []).map(([heading, paragraph]) => ({ heading, paragraphs: [paragraph] })),
      }),
      ...(projectFaq.length
        ? [{
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: projectFaq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
          }]
        : []),
    ],
  });
}

function hashPick(seed, length) {
  let hash = 0;
  const value = String(seed || "");
  for (let i = 0; i < value.length; i += 1) hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  return length > 0 ? hash % length : 0;
}

function pick(bank, seed, salt = "") {
  return bank[hashPick(`${seed}:${salt}`, bank.length)];
}

function unitStats(unit, siblings) {
  const price = numberValue(unit.starting_price);
  const area = numberValue(unit.area_sqm);
  const pricePerSqm = area > 0 ? Math.round(price / area) : 0;
  const siblingPrices = siblings.map((item) => numberValue(item.starting_price)).filter(Boolean);
  const siblingAreas = siblings.map((item) => numberValue(item.area_sqm)).filter(Boolean);
  const minPrice = siblingPrices.length ? Math.min(...siblingPrices) : price;
  const maxPrice = siblingPrices.length ? Math.max(...siblingPrices) : price;
  const minArea = siblingAreas.length ? Math.min(...siblingAreas) : area;
  const maxArea = siblingAreas.length ? Math.max(...siblingAreas) : area;
  const priceRank =
    siblingPrices.length < 2 ? "only" : price <= minPrice * 1.02 ? "cheapest" : price >= maxPrice * 0.98 ? "priciest" : "mid";
  const sizeRank =
    siblingAreas.length < 2 ? "only" : area >= maxArea * 0.98 ? "largest" : area <= minArea * 1.02 ? "smallest" : "mid";
  return { price, area, pricePerSqm, minPrice, maxPrice, minArea, maxArea, priceRank, sizeRank, siblingCount: siblings.length };
}

function rankClause(stats) {
  const parts = [];
  if (stats.siblingCount > 0) {
    if (stats.priceRank === "cheapest") parts.push("من أرخص الخيارات المتاحة حاليًا في المشروع");
    else if (stats.priceRank === "priciest") parts.push("من أعلى الوحدات سعرًا في المشروع، غالبًا لمساحة أو موقع مميز");
    if (stats.sizeRank === "largest") parts.push("أكبر مساحة متاحة من نفس المشروع");
    else if (stats.sizeRank === "smallest") parts.push("أصغر مساحة متاحة، خيار مناسب لميزانية أقل");
  }
  if (!parts.length) {
    parts.push(
      stats.siblingCount > 0
        ? `واحدة من ${stats.siblingCount + 1} خيارات متاحة حاليًا في المشروع`
        : "الخيار الوحيد الظاهر حاليًا من هذا المشروع في قاعدة بياناتنا",
    );
  }
  return parts.join(" و");
}

const UNIT_INTRO_BANK = [
  (u) => `${u.unitType} بمساحة ${u.area} م² جوه ${u.projectName} من ${u.developer}، في ${u.areaAr}. ${u.rank}. السعر يبدأ من ${u.price}، والاستلام ${u.delivery}.`,
  (u) => `لو بتدوّر على ${u.unitType} في ${u.projectName} (${u.developer}) بمنطقة ${u.areaAr}، الوحدة دي مساحتها ${u.area} م² وسعرها يبدأ من ${u.price}. ${u.rank}.`,
  (u) => `وحدة ${u.unitType} داخل ${u.projectName} — مشروع ${u.developer} في ${u.areaAr} — بمساحة ${u.area} م². ${u.rank}. خطة السداد: ${u.installments}.`,
  (u) => `${u.projectName} من ${u.developer} بيقدّم ${u.unitType} بمساحة ${u.area} م² في ${u.areaAr}، سعرها يبدأ من ${u.price}. ${u.rank}.`,
  (u) => `دي ${u.unitType} بمساحة ${u.area} م² في مشروع ${u.projectName} (${u.developer})، منطقة ${u.areaAr}. ${u.rank}. السعر يبدأ من ${u.price} والتسليم ${u.delivery}.`,
  (u) => `وحدة من نوع ${u.unitType} في ${u.projectName}، ${u.developer}، ${u.areaAr}، بمساحة ${u.area} م² وسعر يبدأ من ${u.price}. ${u.rank}.`,
];

const UNIT_FAQ_PRICE_BANK = [
  (u) => `السعر يبدأ من ${u.price} لمساحة ${u.area} م²، حسب آخر تحديث بتاريخ ${u.updated}. السعر والتوفر يحتاجان تأكيد وقت الطلب.`,
  (u) => `أحدث سعر مسجّل عندنا لـ${u.unitType} في ${u.projectName} يبدأ من ${u.price} (${u.area} م²)، وآخر تحديث كان ${u.updated}. راجع التوفر مع فريقنا قبل الحجز.`,
];

const UNIT_FAQ_AREA_BANK = [
  (u) => u.buyerNote,
  (u) => `${u.buyerNote} ده جزء من تقييمنا العام لمنطقة ${u.areaAr}، مش توصية استثمارية مضمونة.`,
];

// Unit FAQ answers as full sentences (Dec 2026): «إيه التشطيب؟» was answered with one word, which
// neither Google nor AI answers quote. Same wording on the server, pre-rendered and React pages.
function planAnswerAr(name, plan) {
  const value = String(plan || "").trim();
  return value.length < 40 ? `نظام السداد في ${name}: ${value.replace(/[.،]\s*$/, "")}. اطلب جدول السداد كامل مكتوب قبل الحجز.` : value;
}
function finishingAnswerAr(name, finishing) {
  const value = String(finishing || "").trim().replace(/[.،]\s*$/, "");
  return value
    ? `${name}: التشطيب ${value}. التشطيب بيفرق في السعر النهائي وميعاد السكن، فقارنه بالوحدات التانية قبل ما تحجز.`
    : `${name}: التشطيب لسه بيتأكد مع المطور. اسأل عليه قبل الحجز، لأنه بيفرق في السعر النهائي وميعاد السكن.`;
}
function deliveryAnswerAr(name, delivery) {
  const value = String(delivery || "").trim().replace(/[.،]\s*$/, "");
  return value
    ? `${name}: الاستلام ${value}. اطلب ميعاد الاستلام مكتوب في العقد، ومعاه غرامة التأخير لو موجودة.`
    : `${name}: ميعاد الاستلام لسه بيتأكد مع المطور. اطلبه مكتوب في العقد قبل أي دفع.`;
}

function renderUnitFaq(unit, project, stats, area, unitTypeAr, priceFmt, updatedText, plansText = "") {
  const seed = unit.id || `${unit.project_name}-${unit.unit_type}-${unit.area_sqm}`;
  const faq = [
    [
      `كام سعر ${unitTypeAr} في ${project.name}؟`,
      pick(UNIT_FAQ_PRICE_BANK, seed, "price")({
        price: priceFmt,
        area: clean(unit.area_sqm, "—"),
        unitType: unitTypeAr,
        projectName: project.name,
        updated: updatedText,
      }),
    ],
    [
      "إيه خطة السداد المتاحة؟",
      // Every plan the developer announced for this unit, when the unit has its list; else the two old fields.
      planAnswerAr(`${unitTypeAr} في ${project.name}`, plansText || `${payText(unit.down_payment_text, "ar", "المقدم يُحدَّد حسب المشروع.")} ${payText(unit.installments_text, "ar", "الأقساط تُحدَّد حسب المشروع وموعد الاستلام.")}`),
    ],
    ["إيه التشطيب؟", finishingAnswerAr(`${unitTypeAr} في ${project.name}`, clean(unit.finishing, "") ? payText(unit.finishing, "ar", "") : "")],
    ["امتى الاستلام؟", deliveryAnswerAr(`${unitTypeAr} في ${project.name}`, clean(unit.delivery_text, "") ? payText(unit.delivery_text, "ar", "") : "")],
    [
      `هل ${area.ar} مكان مناسب للسكن أو الاستثمار؟`,
      pick(UNIT_FAQ_AREA_BANK, seed, "area")({ buyerNote: area.buyerNote, areaAr: area.ar }),
    ],
  ];
  if (stats.siblingCount > 0) {
    faq.push([
      `فيه بدائل تانية في ${project.name}؟`,
      `أيوه، عندنا ${unitsAr(stats.siblingCount)} تانية متاحة حاليًا في نفس المشروع بمساحات وأسعار مختلفة — شوف الجدول أسفل أو صفحة المشروع الكاملة.`,
    ]);
  }
  return faq;
}

// «يعني إيه جي فيلا؟»: a short definition and a comparison table on G-Villa unit pages, written to be
// quoted as-is by Google's AI answers (people search «يعني ايه g villa»). Qualitative only: no sizes or
// prices here, those come from the unit itself.
function gVillaExplainer(unit, project) {
  if (!/\bg[\s-]?villa\b|جي\s?فيلا/i.test(`${clean(unit.unit_type, "")} ${clean(unit.name, "")}`)) return { html: "", faq: null };
  const here = /gardens-r8/.test(String(project.slug || ""))
    ? " في جاردنز R8 من مدن للتطوير العقاري هي واحدة من أربع أنواع وحدات، ومكانها في المنطقة الوسطانية من الكمبوند."
    : ` وفي ${project.name} اسأل عن النموذج بالتحديد قبل ما تقارن.`;
  const definition = `جي فيلا (G-Villa) وحدة سكنية على دورين جوه الكمبوند، بتديك إحساس الفيلا بمساحة أصغر من التاون هاوس وأكبر من الشقة، وبسعر أقرب للشقة الكبيرة منه للتاون هاوس.${here}`;
  const rows = [
    ["الأدوار", "دور واحد", "دورين", "دورين أو أكتر"],
    ["المساحة", "الأصغر", "في النص", "الأكبر"],
    ["الخصوصية", "جوه عمارة", "أقرب للبيت المستقل", "أقرب للبيت المستقل"],
    ["السعر", "الأقل عادة", "في النص", "الأعلى عادة"],
  ];
  const html = `<section id="what-is-g-villa"><h2>يعني إيه جي فيلا (G-Villa)؟</h2><p>${escapeHtml(definition)}</p>
  <div class="table"><table><thead><tr><th>المقارنة</th><th>شقة</th><th>جي فيلا (G-Villa)</th><th>تاون هاوس</th></tr></thead><tbody>${rows.map((row) => `<tr>${row.map((cell, i) => (i ? `<td>${escapeHtml(cell)}</td>` : `<th scope="row">${escapeHtml(cell)}</th>`)).join("")}</tr>`).join("")}</tbody></table></div>
  <p class="note">قبل ما تحجز اسأل عن نموذج الجي فيلا بالتحديد: ليها جنينة خاصة ولا روف، ومدخلها مستقل ولا مشترك.</p></section>`;
  return { html, faq: ["يعني إيه جي فيلا (G-Villa)؟", definition] };
}

/** `plans`: the unit's payment_plans from fetchUnitPlans (the inventory rows do not carry them); omitted = none. */
function renderUnit(projects, unitId, lang = "ar", plans = null) {
  // unitId is the URL parameter: a readable slug (8-hex prefix + words) or a legacy UUID.
  const unit = findUnitByParam(projects.flatMap((item) => item.units), unitId);
  const project = unit ? projects.find((item) => item.units.includes(unit)) : null;
  if (!unit || !project) return null;
  unitId = clean(unit.id, "");

  const ar = lang === "ar";
  const path = unitPath({ ...unit, project_slug: project.slug });
  const location = clean(unit.location, projectLocation(project));
  const area = areaFor(location);
  const areaFacts = AREA_FACTS[area.slug] || GENERIC_AREA_FACTS;
  const unitTypeAr = clean(unit.unit_type);
  const siblings = project.units.filter((row) => clean(row.id, "") !== unitId);
  const stats = unitStats(unit, siblings);
  const priceFmt = formatPrice(unit.starting_price, lang);
  // The unit's price is the original price; every plan the developer announced is listed with its own discount.
  const priced = { starting_price: unit.starting_price, payment_plans: Array.isArray(plans) ? plans : unit.payment_plans };
  const plansBlock = plansHtml(priced, lang, (value) => payText(value, lang, ""));
  const discounted = hasDiscountedPlan(priced);
  // No plan in the unit's own message: the project's plan, labelled as the project's.
  const ownPlan = plansBlock || clean(unit.down_payment_text, "") || clean(unit.installments_text, "");
  const projectPlan = ownPlan ? "" : projectPlanText(project, lang, (value) => payText(value, lang, ""));
  const updated = clean(unit.last_updated_at, "");
  const updatedText = formatDate(updated, lang);
  const added = clean(unit.created_at, "");
  const addedText = added ? formatDate(added, lang) : "";
  const isNew = added && Date.now() - Date.parse(added) <= 7 * 86400000;
  const seed = unit.id || `${unit.project_name}-${unit.unit_type}-${unit.area_sqm}`;

  const introVars = {
    unitType: unitTypeAr,
    area: clean(unit.area_sqm, "—"),
    projectName: project.name,
    developer: project.developer,
    areaAr: area.ar,
    rank: rankClause(stats),
    price: priceFmt,
    delivery: payText(unit.delivery_text, "ar", "يتأكد مع المطور"),
    installments: payText(unit.installments_text, "ar", "تُحدَّد حسب المشروع"),
  };
  const intro = pick(UNIT_INTRO_BANK, seed, "intro")(introVars);

  const title = `${unitTypeAr} ${clean(unit.area_sqm, "")} م² في ${project.name}${priceShortAr(unit.starting_price) ? ` بـ ${priceShortAr(unit.starting_price)} جنيه` : ""} | Tycoons`;
  const description = `${unitTypeAr} في ${project.name} بسعر يبدأ من ${priceFmt}. اعرف المساحة وخطة السداد والتشطيب والبدائل القريبة.`;

  const crumbs = [
    { name: ar ? "الرئيسية" : "Home", path: "/" },
    { name: ar ? area.ar : area.en, path: `/${lang}/areas/${area.slug}` },
    { name: project.developer, path: `/${lang}/developers/${slugify(project.developer)}` },
    { name: project.name, path: ar ? `/projects/${project.slug}` : `/en/projects/${project.slug}` },
    { name: unitTypeAr, path },
  ];

  const alternates = [...siblings]
    .sort((a, b) => Math.abs(numberValue(a.starting_price) - stats.price) - Math.abs(numberValue(b.starting_price) - stats.price))
    .slice(0, 4);

  const gVilla = gVillaExplainer(unit, project);
  const faq = [...(gVilla.faq ? [gVilla.faq] : []), ...renderUnitFaq(unit, project, stats, area, unitTypeAr, priceFmt, updatedText, plansSentence(priced, "ar") || projectPlan)];

  const inquiry = unitInquiry(unit, project.slug, lang);


  const body = `<main><p class="crumbs">${crumbs.map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" / ")}</p>
  <section class="hero"><span class="eyebrow">${escapeHtml(project.developer)} · ${escapeHtml(area.ar)}</span><h1>${escapeHtml(`${unitTypeAr} ${clean(unit.area_sqm, "")} م² في ${project.name}`)}${isNew ? ` <span class="tag" style="position:static;background:#1faa59;vertical-align:middle">${ar ? "جديد" : "New"}</span>` : ""}</h1>
  <p class="lead">${escapeHtml(intro)}</p>
  <div class="facts"><div class="fact"><small>${discounted ? (ar ? "السعر قبل الخصم" : "Price before discount") : (ar ? "السعر يبدأ من" : "Starting from")}</small><strong>${escapeHtml(priceFmt)}</strong></div>
  <div class="fact"><small>${ar ? "المساحة" : "Area"}</small><strong>${escapeHtml(clean(unit.area_sqm, "—"))} م²</strong></div>
  ${isCommercialUnit(unit) ? "" : `<div class="fact"><small>${ar ? "الغرف" : "Bedrooms"}</small><strong>${escapeHtml(payText(unit.bedrooms_text, lang, ar ? "غير محدد" : "Not specified"))}</strong></div>`}
  ${addedText ? `<div class="fact"><small>${ar ? "اتضافت على الموقع" : "Listed on"}</small><strong>${escapeHtml(addedText)}</strong></div>` : ""}
  <div class="fact"><small>${ar ? "آخر تحديث" : "Last updated"}</small><strong>${escapeHtml(updatedText)}</strong></div></div>
  <a class="cta" href="${escapeHtml(inquiry)}">${ar ? "تأكيد السعر والمتاح" : "Confirm price and availability"}</a></section>
  ${plansBlock}${projectPlan ? `<section id="payment-plans"><h2>${ar ? "خطة السداد" : "Payment plan"}</h2><p>${escapeHtml(projectPlan)}</p></section>` : ""}
  ${gVilla.html}
  <h2>عن المنطقة — ${escapeHtml(area.ar)}</h2><p>${escapeHtml(areaFacts.context)}</p><p class="note">${escapeHtml(areaFacts.buyerNote)}</p>

  ${alternates.length ? `<h2>بدائل قريبة داخل ${escapeHtml(project.name)}</h2><div class="table"><table><thead><tr><th>النوع</th><th>الغرف / المساحة</th><th>السعر</th></tr></thead><tbody>
  ${alternates.map((row) => `<tr><td>${escapeHtml(clean(row.unit_type))}</td><td>${escapeHtml(payText(row.bedrooms_text, lang, ""))}${row.area_sqm ? ` · ${escapeHtml(row.area_sqm)} م²` : ""}</td><td>${escapeHtml(formatPrice(row.starting_price, lang))}</td></tr>`).join("")}
  </tbody></table></div><p class="note"><a href="/projects/${escapeHtml(project.slug)}">شوف كل وحدات ${escapeHtml(project.name)}</a></p>` : `<p class="note"><a href="/projects/${escapeHtml(project.slug)}">شوف كل وحدات ${escapeHtml(project.name)}</a></p>`}

  <h2>أسئلة شائعة</h2>${faq.map(([q, a]) => `<section><h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p></section>`).join("")}
  <p class="note">الأسعار والتوفر وخطط السداد تتغير ويتم تأكيدها مع المطور وقت الطلب.</p></main>`;

  const entityNavigation = `<nav class="crumbs" aria-label="Entity navigation"><a href="/${lang}/areas/${area.slug}">${escapeHtml(ar ? area.ar : area.en)}</a> / <a href="/${lang}/developers/${slugify(project.developer)}">${escapeHtml(project.developer)}</a> / <a href="${ar ? `/projects/${project.slug}` : `/en/projects/${project.slug}`}">${escapeHtml(project.name)}</a>${alternates.map((row) => ` / <a href="${escapeHtml(unitPath({ ...row, project_slug: project.slug }))}">${escapeHtml(clean(row.unit_type))}</a>`).join("")}</nav>`;

  return renderPage({
    lang,
    title,
    description,
    path,
    robots: require("./_unit-indexing.cjs").indexableUnitIds(project.units, require("./_unit-indexing.cjs").projectPlanIds([{ ...project, id: unit.project_id }])).has(String(unit.id)) ? undefined : "noindex,follow",
    body: `${entityNavigation}${body}`,
    image: clean(unit.image_url, "") || clean(project.image_url, ""),
    schemas: [
      breadcrumbSchema(crumbs),
      {
        "@context": "https://schema.org",
        "@type": "RealEstateListing",
        "@id": `${SITE_URL}${path}#listing`,
        url: `${SITE_URL}${path}`,
        name: `${unitTypeAr} في ${project.name}`,
        description: intro,
        dateModified: updated || undefined,
        offers: { "@type": "Offer", price: stats.price, priceCurrency: "EGP", availability: "https://schema.org/InStock" },
        about: {
          "@type": "Accommodation",
          floorSize: unit.area_sqm ? { "@type": "QuantitativeValue", value: numberValue(unit.area_sqm), unitCode: "MTK" } : undefined,
          numberOfRooms: numberValue(unit.bedrooms_text) || undefined,
        },
      },
      {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
      },
    ],
  });
}

// Area / developer pages: a box with the live launches there (links to the launch block and to /offers-and-launches).
function collectionLaunchesHtml(projects, kind, slug, label, launchOffers) {
  const today = new Date().toISOString().slice(0, 10);
  const wantedDeveloper = kind === "developer" ? (developerInfo(slug) ? `@${developerInfo(slug).slug}` : slug) : "";
  const items = (Array.isArray(launchOffers) ? launchOffers : [])
    .filter((row) => row && row.kind === "launch" && row.active !== false && (!row.valid_until || String(row.valid_until).slice(0, 10) >= today))
    .map((row) => ({ row, project: projects.find((project) => String(project.id) === String(row.project_id)) }))
    .filter(({ project }) => project && (kind === "area" ? areaFor(projectLocation(project)).slug === slug : developerKey(project.developer) === wantedDeveloper || slugify(project.developer) === slug));
  if (!items.length) return "";
  return `<section class="lbox" style="margin:28px 0;padding:20px 22px;border:1px solid #f0d9a8;border-radius:20px;background:#fffaf1"><h2 style="margin:0 0 8px">طروحات عقارية جديدة ${kind === "area" ? "في" : "من"} ${escapeHtml(label)}</h2><ul style="margin:0;padding-inline-start:18px">${items.map(({ row, project }) => {
    const start = launchDetails(row) ? launchStart(launchDetails(row)) : null;
    return `<li style="margin:6px 0"><a href="/projects/${escapeHtml(project.slug)}${launchDetails(row) ? "#launch" : ""}"><b>${escapeHtml(arabicProjectName(project.slug) || project.name)}</b></a>: ${escapeHtml(clean(row.title_ar, ""))}${start ? ` — يبدأ من ${escapeHtml(moneyAr(start.price))}` : ""}</li>`;
  }).join("")}</ul><p style="margin:10px 0 0"><a href="/offers-and-launches" style="font-weight:700">أحدث العروض والطروحات العقارية في مصر ←</a></p></section>`;
}

// Area price index (Dec 2026). Gemini and ChatGPT answered "أسعار الشقق في <منطقة> 2026",
// "سعر متر الشقة" and "مشاريع <منطقة> بالتقسيط" from pages that show three things at the top:
// apartment prices by bedrooms, the price per m², and a project table of down payment and years.
// Built from the units listed now; our inventory keeps one unit per type per project, so every
// count here is a count of projects, never of units. Offices, shops and clinics are left out.
function areaPriceIndex(matches, lang, label, { minProjects = 3, minRowProjects = 2 } = {}) {
  const ar = lang === "ar";
  // On a developer page the label is already «مشاريع X» / «X projects»: don't say «مشاريع مشاريع X».
  const plansAr = /^مشاريع /.test(label) ? label : `مشاريع ${label}`;
  const plansEn = / projects$/.test(label) ? label : `${label} projects`;
  const mid = (values) => {
    const sorted = values.filter((value) => value > 0).sort((a, b) => a - b);
    if (!sorted.length) return 0;
    const half = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
  };
  const round = (value, step) => Math.round(value / step) * step;
  const fmt = (value) => new Intl.NumberFormat("en-US").format(value);
  const apartments = [];
  for (const project of matches) {
    for (const unit of project.units || []) {
      if (isApartmentUnit(unit) && numberValue(unit.starting_price) > 0) apartments.push({ unit, project });
    }
  }
  const apartmentProjects = new Set(apartments.map(({ project }) => project.slug));
  if (apartmentProjects.size < minProjects) return null;
  const sqm = apartments.map(({ unit }) => pricePerSqm(unit)).filter((value) => value > 3000 && value < 1000000);
  const avgSqm = sqm.length >= 3 ? round(mid(sqm), 100) : 0;
  const buckets = [
    { key: 1, ar: "استوديو / غرفة", en: "Studio / 1 bedroom", test: (beds) => beds === 0 || beds === 1 },
    { key: 2, ar: "غرفتين", en: "2 bedrooms", test: (beds) => beds === 2 },
    { key: 3, ar: "3 غرف", en: "3 bedrooms", test: (beds) => beds === 3 },
    { key: 4, ar: "4 غرف أو أكتر", en: "4+ bedrooms", test: (beds) => beds !== null && beds >= 4 },
  ];
  const rows = buckets.map((bucket) => {
    const list = apartments.filter(({ unit }) => bucket.test(bedroomsOf(unit)));
    const projectsIn = new Set(list.map(({ project }) => project.slug));
    if (projectsIn.size < minRowProjects) return null;
    const prices = list.map(({ unit }) => numberValue(unit.starting_price));
    return {
      ...bucket,
      projects: projectsIn.size,
      from: Math.min(...prices),
      typical: round(mid(prices), 50000),
      size: Math.round(mid(list.map(({ unit }) => numberValue(unit.area_sqm)))),
    };
  }).filter(Boolean);
  if (!rows.length && !avgSqm) return null;
  // Easiest payment plans: lowest down payment, then the longest plan, then the lower price.
  const plans = matches.map((project) => {
    const homes = (project.units || []).filter((unit) => !isCommercialUnit(unit) && numberValue(unit.starting_price) > 0);
    const downs = homes.map((unit) => percentValue(unit.down_payment_text)).filter((value) => value !== null && value >= 0 && value <= 60);
    const years = homes.map((unit) => yearsValue(unit.installments_text)).filter((value) => value && value <= 20);
    if (!homes.length || !downs.length || !years.length) return null;
    return { project, down: Math.min(...downs), years: Math.max(...years), from: Math.min(...homes.map((unit) => numberValue(unit.starting_price))) };
  }).filter(Boolean).sort((a, b) => a.down - b.down || b.years - a.years || a.from - b.from).slice(0, 8);
  const updated = liveDate(computeLive(matches).updated, ar ? "ar" : "en");
  const two = rows.find((row) => row.key === 2) || rows[0];
  const projectHref = (project) => (ar ? `/projects/${project.slug}` : `/en/projects/${project.slug}`);
  const answer = ar
    ? `${avgSqm ? `متوسط سعر متر الشقة في ${label} 2026 حوالي ${fmt(avgSqm)} جنيه` : `أسعار الشقق في ${label} 2026`}${two ? `، وشقة ${two.ar} بتبدأ من ${fmt(two.from)} جنيه وسعرها الشائع ${fmt(two.typical)} جنيه` : ""}. محسوب من ${projectsAr(apartmentProjects.size)} فيها شقق متاحة عندنا${updated ? ` (آخر تحديث ${updated})` : ""}.`
    : `${avgSqm ? `The median apartment price per m² in ${label} in 2026 is about EGP ${fmt(avgSqm)}` : `Apartment prices in ${label} in 2026`}${two ? `; a ${two.en.replace(/s$/, "")} apartment starts from EGP ${fmt(two.from)}, typically EGP ${fmt(two.typical)}` : ""}. Based on ${apartmentProjects.size} projects with apartments listed with us${updated ? ` (updated ${updated})` : ""}.`;
  const roomsTable = rows.length
    ? `<h3>${ar ? `أسعار الشقق في ${escapeHtml(label)} 2026 حسب عدد الغرف` : `${escapeHtml(label)} apartment prices 2026 by bedrooms`}</h3><div class="table"><table><thead><tr><th scope="col">${ar ? "عدد الغرف" : "Bedrooms"}</th><th scope="col">${ar ? "يبدأ من" : "From"}</th><th scope="col">${ar ? "السعر الشائع" : "Typical price"}</th><th scope="col">${ar ? "المساحة الشائعة" : "Typical size"}</th><th scope="col">${ar ? "عدد المشاريع" : "Projects"}</th></tr></thead><tbody>${rows.map((row) => `<tr><th scope="row">${escapeHtml(ar ? row.ar : row.en)}</th><td>${escapeHtml(formatPrice(row.from, lang))}</td><td>${escapeHtml(formatPrice(row.typical, lang))}</td><td>${row.size ? `${row.size} ${ar ? "م²" : "m²"}` : "—"}</td><td>${row.projects}</td></tr>`).join("")}</tbody></table></div>`
    : "";
  const plansTable = plans.length
    ? `<h3>${ar ? `${escapeHtml(plansAr)} بالتقسيط: أقل مقدم وأطول مدة` : `${escapeHtml(plansEn)} with installments: lowest down payment, longest plan`}</h3><div class="table"><table><thead><tr><th scope="col">${ar ? "المشروع" : "Project"}</th><th scope="col">${ar ? "أقل مقدم" : "Lowest down payment"}</th><th scope="col">${ar ? "تقسيط لحد" : "Up to"}</th><th scope="col">${ar ? "يبدأ من" : "From"}</th></tr></thead><tbody>${plans.map((plan) => `<tr><th scope="row"><a href="${escapeHtml(projectHref(plan.project))}">${escapeHtml(plan.project.name)}</a></th><td>${plan.down}%</td><td>${ar ? yearsAr(plan.years) : `${plan.years} years`}</td><td>${escapeHtml(formatPrice(plan.from, lang))}</td></tr>`).join("")}</tbody></table></div>`
    : "";
  const html = `<section class="prose pindex" id="price-index"><h2>${ar ? `مؤشر أسعار ${escapeHtml(label)} 2026` : `${escapeHtml(label)} price index 2026`}</h2><p class="answer"><strong>${escapeHtml(answer)}</strong></p>${roomsTable}${plansTable}<p class="note">${ar ? "الأرقام بتتحسب أوتوماتيك من المشاريع المتاحة عندنا وقت فتح الصفحة: سعر المتر هو الوسيط (السعر ÷ المساحة)، والعدّ بالمشروع مش بالوحدة. السعر النهائي ونظام السداد بيتأكدوا مع المطور وقت الطلب." : "Figures are computed automatically from the projects listed with us when the page loads: price per m² is the median (price ÷ size), and counts are projects, not units. Final price and payment plan are confirmed with the developer on request."}</p></section>`;
  const faq = [];
  if (avgSqm) faq.push(ar
    ? [`متوسط سعر متر الشقة في ${label} 2026 كام؟`, `حوالي ${fmt(avgSqm)} جنيه للمتر (الوسيط) حسب الشقق المتاحة عندنا في ${projectsAr(apartmentProjects.size)}${updated ? `، آخر تحديث ${updated}` : ""}. السعر بيختلف حسب الكمبوند والمرحلة والتشطيب.`]
    : [`What is the average apartment price per m² in ${label} in 2026?`, `About EGP ${fmt(avgSqm)} per m² (median) across ${apartmentProjects.size} projects with apartments listed with us${updated ? `, updated ${updated}` : ""}. It varies by compound, phase and finishing.`]);
  if (rows.length) faq.push(ar
    ? [`أسعار الشقق في ${label} 2026 بتبدأ من كام؟`, rows.map((row) => `${row.ar}: من ${fmt(row.from)} جنيه (الشائع ${fmt(row.typical)})`).join("، ") + "."]
    : [`How much are apartments in ${label} in 2026?`, rows.map((row) => `${row.en}: from EGP ${fmt(row.from)} (typical EGP ${fmt(row.typical)})`).join("; ") + "."]);
  if (plans.length) faq.push(ar
    ? [`إيه أقل مقدم وأطول تقسيط في ${plansAr}؟`, `أقل مقدم متاح عندنا ${plans[0].down}% وأطول تقسيط ${yearsAr(Math.max(...plans.map((plan) => plan.years)))}. أسهل الأنظمة: ${plans.slice(0, 3).map((plan) => `${plan.project.name} (${plan.down}% على ${yearsAr(plan.years)})`).join("، ")}.`]
    : [`What is the lowest down payment and longest plan in ${label}?`, `The lowest down payment listed with us is ${plans[0].down}% and the longest plan is ${Math.max(...plans.map((plan) => plan.years))} years. Easiest plans: ${plans.slice(0, 3).map((plan) => `${plan.project.name} (${plan.down}% over ${plan.years} years)`).join(", ")}.`]);
  return { html, faq, avgSqm, two, plans, projects: apartmentProjects.size };
}

// Adds a contents bar at the start of <main class="dmain"> listing that main's own h2 sections.
function withMainToc(body, lang) {
  const html = String(body);
  const start = html.indexOf('<main class="dmain">');
  const end = start >= 0 ? html.indexOf("</main>", start) : -1;
  if (start < 0 || end < 0) return html;
  const open = '<main class="dmain">';
  const { body: inner, toc } = withToc(html.slice(start + open.length, end), lang);
  return `${html.slice(0, start)}${open}${toc}${inner}${html.slice(end)}`;
}

// /ar/areas and /ar/developers (Dec 2026 competitor comparison): real index pages instead of the
// homepage under those URLs (it was served there with its canonical on /ar/). Every number is
// live from inventory; counts are projects, never units.
function indexAreaList(projects) {
  const stats = new Map();
  const others = new Map();
  for (const project of projects.filter(hasAvailableUnits)) {
    const area = areaFor(projectLocation(project));
    if (!area.indexable) { if (area.slug) others.set(area.slug, area); continue; }
    const entry = stats.get(area.slug) || { area, projects: [], min: 0 };
    entry.projects.push(project);
    const min = projectMinPrice(project);
    if (min && (!entry.min || min < entry.min)) entry.min = min;
    stats.set(area.slug, entry);
  }
  return { list: [...stats.values()].sort((a, b) => b.projects.length - a.projects.length), others: [...others.values()] };
}

function indexPage({ lang, kind, title, description, h1, lead, html, faq, items, lastUpdated }) {
  const ar = lang === "ar";
  const path = `/${lang}/${kind}`;
  const alternatePath = `/${ar ? "en" : "ar"}/${kind}`;
  const label = kind === "areas" ? (ar ? "المناطق" : "Areas") : (ar ? "المطورين" : "Developers");
  const crumbs = [{ name: ar ? "الرئيسية" : "Home", path: ar ? "/" : "/en/" }, { name: label, path }];
  const faqHtml = faq.length ? `<h2>${ar ? "أسئلة شائعة" : "Frequently asked questions"}</h2>${faq.map(([q, a]) => `<section><h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p></section>`).join("")}` : "";
  const body = `<style>${directoryStyles()}.ix td,.ix th{white-space:nowrap}</style>
<section class="dhero"><div class="dwrap"><p class="crumbs">${crumbs.map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" ‹ ")}</p>
<h1>${escapeHtml(h1)}</h1><p class="lead">${escapeHtml(lead)}</p>${lastUpdated ? `<p class="updated">${ar ? "آخر تحديث للأسعار:" : "Prices last updated:"} <time datetime="${escapeHtml(lastUpdated.slice(0, 10))}">${escapeHtml(formatDate(lastUpdated, lang))}</time></p>` : ""}
${searchMount(lang)}</div></section>
<main class="dmain">${html}<div class="prose">${faqHtml}<p class="note">${ar ? "الأسعار أسعار بداية من الوحدات المتاحة عندنا، وبتتأكد مع المطور وقت الطلب." : "Prices are starting prices of the units we list and are reconfirmed with the developer on request."} <a href="/methodology">${ar ? "منهجية البيانات" : "Methodology"}</a></p></div></main>
<div class="band"><div class="dwrap"><div><h2>${ar ? "محتار تختار منين؟" : "Not sure where to start?"}</h2><p>${ar ? "ابعتلنا الميزانية والمنطقة ونرشحلك أنسب 3 مشاريع." : "Send us your budget and area and we'll shortlist the best 3 projects."}</p></div><a class="wa" href="https://wa.me/${WHATSAPP_NUMBER}" rel="noopener">${WA_ICON}<span>${ar ? "كلمنا على واتساب" : "Chat on WhatsApp"}</span></a></div></div>`;
  return renderPage({
    lang, title, description, path, alternatePath, body: withMainToc(body, lang),
    schemas: [
      breadcrumbSchema(crumbs),
      { "@type": "CollectionPage", name: title, url: `${SITE_URL}${path}`, description, inLanguage: ar ? "ar-EG" : "en", ...(lastUpdated ? { dateModified: lastUpdated } : {}) },
      { "@type": "ItemList", name: h1, numberOfItems: items.length, itemListElement: items.slice(0, 100).map(([name, href], index) => ({ "@type": "ListItem", position: index + 1, name, url: `${SITE_URL}${href}` })) },
      ...(faq.length ? [{ "@type": "FAQPage", inLanguage: ar ? "ar-EG" : "en", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }] : []),
    ],
  });
}

// /ar/price-index (Dec 2026): one page with the apartment price per m² of every area, built live
// from inventory. This is the page shape Gemini and ChatGPT cite for «سعر متر الشقة في …» questions
// (live test, 7 Dec 2026). Median per m², project counts, areas with fewer than 3 projects left out.
function priceIndexRows(projects) {
  const quantile = (sorted, q) => {
    if (!sorted.length) return 0;
    const pos = (sorted.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  };
  const byArea = new Map();
  for (const project of (projects || []).filter(hasAvailableUnits)) {
    const area = areaFor(projectLocation(project));
    // Only named areas: the catch-all bucket of unmapped locations is not a place buyers search.
    if (!area.slug || !(area.indexable || OTHER_AREA_AR[area.slug])) continue;
    const entry = byArea.get(area.slug) || { area, apartments: [], projects: new Set(), updated: "" };
    for (const unit of project.units || []) {
      if (!isApartmentUnit(unit) || numberValue(unit.starting_price) <= 0) continue;
      entry.apartments.push(unit);
      entry.projects.add(project.slug);
      if (unit.last_updated_at && unit.last_updated_at > entry.updated) entry.updated = unit.last_updated_at;
    }
    byArea.set(area.slug, entry);
  }
  const round = (value, step) => Math.round(value / step) * step;
  return [...byArea.values()].map((entry) => {
    const sqm = entry.apartments.map(pricePerSqm).filter((value) => value > 3000 && value < 1000000).sort((a, b) => a - b);
    if (entry.projects.size < 3 || sqm.length < 5) return null;
    const twoBed = entry.apartments.filter((unit) => bedroomsOf(unit) === 2).map((unit) => numberValue(unit.starting_price));
    return {
      area: entry.area,
      median: round(quantile(sqm, 0.5), 100),
      low: round(quantile(sqm, 0.25), 100),
      high: round(quantile(sqm, 0.75), 100),
      sample: sqm.length,
      projects: entry.projects.size,
      // Fewer than 5 projects (Dec 2026, New Heliopolis with 3): listed, marked, and kept out of
      // the "highest / cheapest area" answers, because one new project can move the figure a lot.
      small: entry.projects.size < 5,
      from: Math.min(...entry.apartments.map((unit) => numberValue(unit.starting_price))),
      twoBedFrom: twoBed.length ? Math.min(...twoBed) : 0,
      updated: entry.updated,
    };
  }).filter(Boolean).sort((a, b) => b.median - a.median);
}

function renderPriceIndex(projects, lang = "ar") {
  const ar = lang === "ar";
  const rows = priceIndexRows(projects);
  if (rows.length < 2) return null;
  const path = `/${lang}/price-index`;
  const alternatePath = `/${ar ? "en" : "ar"}/price-index`;
  const name = (row) => (ar ? row.area.ar || OTHER_AREA_AR[row.area.slug] : row.area.en);
  const fmt = (value) => new Intl.NumberFormat("en-US").format(Math.round(value));
  const lastUpdated = rows.map((row) => row.updated).filter(Boolean).sort().pop() || "";
  const monthAr = lastUpdated ? new Intl.DateTimeFormat("ar-EG-u-nu-latn", { month: "long", year: "numeric" }).format(new Date(lastUpdated)) : "2026";
  const monthEn = lastUpdated ? new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(new Date(lastUpdated)) : "2026";
  const steady = rows.filter((row) => !row.small);
  const ranked = steady.length >= 2 ? steady : rows;
  const top = ranked[0];
  const low = ranked[ranked.length - 1];
  const smallNote = ar ? "عينة صغيرة" : "small sample";
  const ratio = low.median ? Math.round((top.median / low.median) * 10) / 10 : 0;
  const totalProjects = rows.reduce((sum, row) => sum + row.projects, 0);
  const totalSample = rows.reduce((sum, row) => sum + row.sample, 0);
  const crumbs = [{ name: ar ? "الرئيسية" : "Home", path: ar ? "/" : "/en/" }, { name: ar ? "مؤشر أسعار الشقق" : "Apartment price index", path }];
  const answer = ar
    ? `أغلى منطقة في سعر متر الشقة دلوقتي ${name(top)} (${fmt(top.median)} جنيه للمتر)، وأرخص منطقة ${name(low)} (${fmt(low.median)} جنيه)${ratio ? `، يعني الفرق حوالي ${ratio} مرة` : ""}. الأرقام وسيط سعر المتر في الشقق المتاحة عندنا في ${projectsAr(totalProjects)} في ${countAr(rows.length, "منطقة", "منطقتين", "مناطق")}${lastUpdated ? `، آخر تحديث ${formatDate(lastUpdated, "ar")}` : ""}.`
    : `The most expensive area per m² right now is ${name(top)} (EGP ${fmt(top.median)}/m²) and the cheapest is ${name(low)} (EGP ${fmt(low.median)}/m²)${ratio ? `, about ${ratio}x apart` : ""}. Figures are the median apartment price per m² across ${totalProjects} projects in ${rows.length} areas${lastUpdated ? `, updated ${formatDate(lastUpdated, "en")}` : ""}.`;
  const tableRows = rows.map((row, index) => {
    const apartments = ar && APARTMENT_PAGE_AREAS.has(row.area.slug) && apartmentPageLive(row.area.slug)
      ? ` · <a href="/ar/areas/${row.area.slug}/apartments-for-sale">${escapeHtml(APARTMENT_PAGE_ANCHORS[row.area.slug])}</a>` : "";
    const areaLink = row.area.indexable ? `<a href="/${lang}/areas/${row.area.slug}">${escapeHtml(name(row))}</a>` : escapeHtml(name(row));
    const small = row.small ? ` <small title="${ar ? `محسوب من ${projectsAr(row.projects)} بس، فالرقم ممكن يتغير كتير مع أي مشروع جديد` : `Based on only ${row.projects} projects, so the figure can move a lot`}">(${smallNote})</small>` : "";
    return `<tr><td>${index + 1}</td><td>${areaLink}${small}${apartments}</td><td><b>${fmt(row.median)}</b></td><td>${fmt(row.low)} – ${fmt(row.high)}</td><td>${row.twoBedFrom ? fmt(row.twoBedFrom) : "—"}</td><td>${row.projects}</td></tr>`;
  }).join("");
  const table = `<div class="table"><table><thead><tr><th>#</th><th>${ar ? "المنطقة" : "Area"}</th><th>${ar ? "سعر المتر (الوسيط) بالجنيه" : "Median EGP/m²"}</th><th>${ar ? "النطاق الشائع للمتر" : "Typical range EGP/m²"}</th><th>${ar ? "شقة غرفتين من" : "2-bed from (EGP)"}</th><th>${ar ? "المشاريع" : "Projects"}</th></tr></thead><tbody>${tableRows}</tbody></table></div>`;
  const faq = ar ? [
    ["أغلى منطقة في سعر متر الشقة في مصر 2026؟", `${name(top)}: الوسيط ${fmt(top.median)} جنيه للمتر، والنطاق الشائع من ${fmt(top.low)} لـ ${fmt(top.high)} جنيه، في ${projectsAr(top.projects)}.`],
    ["أرخص منطقة في سعر متر الشقة؟", `${name(low)}: الوسيط ${fmt(low.median)} جنيه للمتر${low.twoBedFrom ? `، وشقة غرفتين بتبدأ من ${fmt(low.twoBedFrom)} جنيه` : ""}.`],
    ...rows.filter((row) => ["new-cairo", "mostakbal-city", "sheikh-zayed", "new-capital"].includes(row.area.slug)).map((row) => [
      `سعر متر الشقة في ${row.area.ar} 2026 كام؟`,
      `حوالي ${fmt(row.median)} جنيه للمتر (الوسيط)، والنطاق الشائع من ${fmt(row.low)} لـ ${fmt(row.high)} جنيه، حسب ${countAr(row.sample, "شقة", "شقتين", "شقق")} متاحة في ${projectsAr(row.projects)}${row.updated ? `، آخر تحديث ${formatDate(row.updated, "ar")}` : ""}.`,
    ]),
    ["الأرقام دي جاية منين؟", "من الشقق المتاحة للبيع عندنا من المطورين، بسعر البداية بالتقسيط. سعر المتر = السعر ÷ المساحة، والرقم المعروض هو الوسيط (النص بالظبط بعد ترتيب الأسعار)، مش المتوسط، علشان شقة غالية واحدة متشدّش الرقم لفوق."],
  ] : [
    ["Which area has the highest apartment price per m² in Egypt in 2026?", `${name(top)}: median EGP ${fmt(top.median)}/m², typical range EGP ${fmt(top.low)}–${fmt(top.high)}, across ${top.projects} projects.`],
    ["Which area is the cheapest per m²?", `${name(low)}: median EGP ${fmt(low.median)}/m².`],
  ];
  const method = ar
    ? "كل شقة متاحة للبيع عندنا من المطورين ومسعّرة بالجنيه. سعر المتر = سعر البداية ÷ المساحة. الرقم الأساسي هو الوسيط، والنطاق الشائع من الربع الأدنى للربع الأعلى. بنشيل أي سعر متر أقل من 3 آلاف أو أكتر من مليون جنيه لأنه غالبًا غلط إدخال، والمنطقة متظهرش غير لو فيها 3 مشاريع و5 شقق على الأقل، واللي فيها أقل من 5 مشاريع بتظهر بعلامة «عينة صغيرة» ومش بتدخل في أغلى وأرخص منطقة. المكاتب والمحلات والعيادات مش داخلة. الصفحة بتتحدث لوحدها مع كل تحديث في الأسعار."
    : "Every apartment we list for sale from developers, priced in EGP. Price per m² = starting price ÷ area. The headline figure is the median; the typical range is the lower to upper quartile. Values under EGP 3,000 or over EGP 1M per m² are dropped as entry errors; an area needs 3 projects and 5 apartments to appear, and an area with fewer than 5 projects is marked «small sample» and left out of the highest and cheapest area answers. Offices, shops and clinics are excluded. The page updates with every price update.";
  const license = ar
    ? `الأرقام دي متاحة لإعادة الاستخدام بترخيص <a href="https://creativecommons.org/licenses/by/4.0/deed.ar" rel="license">CC BY 4.0</a> بشرط ذكر المصدر «Tycoons Investments» مع لينك للصفحة دي.`
    : `These figures may be reused under <a href="https://creativecommons.org/licenses/by/4.0/" rel="license">CC BY 4.0</a> with credit to «Tycoons Investments» and a link to this page.`;
  const title = ar ? `مؤشر أسعار الشقق في مصر ${monthAr}: سعر المتر لكل منطقة` : `Egypt Apartment Price Index ${monthEn}: Price per m² by Area`;
  const description = ar
    ? `سعر متر الشقة في ${countAr(rows.length, "منطقة", "منطقتين", "مناطق")}: ${ranked.slice(0, 3).map((row) => `${row.area.ar} ${fmt(row.median)}`).join("، ")} جنيه. الوسيط والنطاق وشقة غرفتين من كام${lastUpdated ? ` — تحديث ${formatDate(lastUpdated, "ar")}` : ""}.`
    : `Apartment price per m² in ${rows.length} areas: ${ranked.slice(0, 3).map((row) => `${row.area.en} EGP ${fmt(row.median)}`).join(", ")}. Median, range and 2-bed prices${lastUpdated ? `, updated ${formatDate(lastUpdated, "en")}` : ""}.`;
  const body = `<style>${directoryStyles()}.pi-ans{margin:22px 0 0;padding:18px 20px;border-radius:16px;background:#fffaf1;border:1px solid var(--line);color:#14352a}</style>
<section class="dhero"><div class="dwrap"><p class="crumbs">${crumbs.map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" ‹ ")}</p><span class="eyebrow">${ar ? "مؤشر أسعار" : "Price index"}</span>
<h1>${escapeHtml(ar ? `سعر متر الشقة في كل منطقة في مصر (${monthAr})` : `Apartment price per m² by area in Egypt (${monthEn})`)}</h1><p class="lead">${escapeHtml(ar ? `${countAr(totalSample, "شقة", "شقتين", "شقق")} متاحة عندنا في ${projectsAr(totalProjects)}، مش تقديرات.` : `${totalSample} apartments listed with us in ${totalProjects} projects, not estimates.`)}</p>
${lastUpdated ? `<p class="updated">${ar ? "آخر تحديث:" : "Last updated:"} <time datetime="${escapeHtml(lastUpdated.slice(0, 10))}">${escapeHtml(formatDate(lastUpdated, lang))}</time></p>` : ""}</div></section>
<main class="dmain"><div class="prose"><p class="pi-ans"><strong>${escapeHtml(answer)}</strong></p></div>
<div class="sh" id="ladder"><div><h2>${ar ? "سعر متر الشقة لكل منطقة، من الأغلى للأرخص" : "Price per m² by area, highest first"}</h2><p>${ar ? "الوسيط والنطاق الشائع وأقل سعر لشقة غرفتين" : "Median, typical range and the lowest 2-bedroom price"}</p></div></div>${table}
<p class="note">${license}</p>
<div class="prose"><h2 id="method">${ar ? "الأرقام دي جاية منين؟" : "Where the numbers come from"}</h2><p>${escapeHtml(method)}</p><p><a href="/methodology">${ar ? "منهجية البيانات كاملة" : "Full methodology"}</a></p>
<h2 id="faq">${ar ? "أسئلة شائعة عن أسعار الشقق" : "Frequently asked questions"}</h2>${faq.map(([q, a]) => `<section><h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p></section>`).join("")}</div></main>
<div class="band"><div class="dwrap"><div><h2>${ar ? "عايز سعر النهارده لوحدة معينة؟" : "Want today's price for a specific unit?"}</h2><p>${ar ? "ابعتلنا المنطقة والمساحة والميزانية، ونبعتلك أحدث الأسعار." : "Send us the area, size and budget and we'll send the latest prices."}</p></div><a class="wa" href="https://wa.me/${WHATSAPP_NUMBER}" rel="noopener">${WA_ICON}<span>${ar ? "كلمنا على واتساب" : "Chat on WhatsApp"}</span></a></div></div>`;
  return renderPage({
    lang, title, description, path, alternatePath, body: withMainToc(body, lang),
    schemas: [
      breadcrumbSchema(crumbs),
      {
        "@type": "Dataset",
        name: title,
        description,
        url: `${SITE_URL}${path}`,
        inLanguage: ar ? "ar-EG" : "en",
        license: "https://creativecommons.org/licenses/by/4.0/",
        isAccessibleForFree: true,
        creator: { "@type": "Organization", name: "Tycoons Investments", url: SITE_URL },
        spatialCoverage: { "@type": "Place", name: "Egypt" },
        ...(lastUpdated ? { dateModified: lastUpdated } : {}),
        variableMeasured: ar ? "وسيط سعر متر الشقة بالجنيه المصري" : "Median apartment price per square metre (EGP)",
      },
      { "@type": "FAQPage", inLanguage: ar ? "ar-EG" : "en", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
    ],
  });
}

// Author page (Dec 2026, comparison item 9): who writes and reviews the guides, from the owner's own
// details (name «أحمد محمود», founder, 11 years). No other name is linked to him anywhere on the site.
function renderAuthorPage(projects) {
  const a = GUIDE_AUTHOR.ar;
  const listed = (projects || []).filter(hasAvailableUnits);
  const areas = indexAreaList(listed).list.slice(0, 8);
  const crumbs = [{ name: "الرئيسية", path: "/" }, { name: "من نحن", path: "/about" }, { name: a.name, path: AUTHOR_PATH }];
  const title = `${a.name}: كاتب ومراجع أدلة العقارات في Tycoons`;
  const description = `${a.name}، ${a.role}، ${a.years}. بيكتب ويراجع أدلة المناطق والمشاريع ومؤشر أسعار الشقق على الموقع.`;
  const body = `<main><p class="crumbs">${crumbs.map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" ‹ ")}</p>
<h1>${escapeHtml(a.name)}</h1><p class="lead">${escapeHtml(`${a.role} · ${a.years}`)}</p>
<div class="answer">${escapeHtml(`${a.name} بيكتب ويراجع الأدلة والمقارنات ومؤشر الأسعار على Tycoons Investments. كل دليل بيتراجع على بيانات الوحدات المسجلة عندنا قبل النشر، وأي سعر أو خطة سداد بتتأكد مع المطور وقت الطلب.`)}</div>
<h2>بيكتب عن إيه؟</h2><ul><li>أسعار الشقق وسعر المتر في كل منطقة، من الوحدات المتاحة فعلًا.</li><li>أنظمة سداد المطورين: المقدم والتقسيط والدفعات اللي بعد المقدم.</li><li>مقارنة المشاريع بنفس الشروط: النوع والمساحة والتشطيب والاستلام.</li></ul>
<h2>المناطق اللي بيغطيها</h2><p>${areas.map((entry) => `<a href="/ar/areas/${entry.area.slug}">${escapeHtml(entry.area.ar)}</a>`).join(" · ")}</p>
<h2>طريقة الكتابة</h2><p>بالعامية المصرية علشان تبقى سهلة، وبالأرقام علشان تقدر تقارن بنفسك. مفيش عائد مضمون أو وعود، لأن العقار استثمار فيه مخاطرة.</p>
<h2>اقرا له</h2><p><a href="/guides/">كل الأدلة</a> · <a href="/ar/price-index">مؤشر أسعار الشقق في مصر</a> · <a href="/ar/areas">دليل المناطق</a> · <a href="/ar/developers">دليل المطورين</a> · <a href="/methodology">منهجية البيانات</a></p></main>`;
  return renderPage({
    lang: "ar", title, description, path: AUTHOR_PATH, body,
    schemas: [breadcrumbSchema(crumbs), { "@type": "ProfilePage", url: `${SITE_URL}${AUTHOR_PATH}`, inLanguage: "ar-EG", mainEntity: guideAuthorSchema() }],
  });
}

function renderAreasIndex(projects, lang = "ar") {
  const ar = lang === "ar";
  const { list, others } = indexAreaList(projects);
  if (!list.length) return null;
  const listed = projects.filter(hasAvailableUnits);
  const lastUpdated = listed.map(projectLastUpdated).filter(Boolean).sort().pop() || "";
  const rows = new Map(areaRows(list).map((row) => [row.area.slug, row]));
  const name = (area) => (ar ? area.ar : area.en);
  const href = (area) => `/${lang}/areas/${area.slug}`;
  const projectCount = list.reduce((sum, entry) => sum + entry.projects.length, 0);
  const cheapest = [...list].filter((entry) => entry.min).sort((a, b) => a.min - b.min)[0];
  const biggest = list[0];
  const image = (entry) => {
    const top = [...entry.projects].sort((a, b) => b.units.length - a.units.length).find((project) => clean(project.image_url, ""));
    return projectImage(top || entry.projects[0]);
  };
  const cards = list.map((entry) => `<a class="area" href="${href(entry.area)}"><img ${imgSrcAttrs(image(entry), 400)} alt="${escapeHtml(name(entry.area))}" loading="lazy" decoding="async" width="400" height="190"><div><h3>${escapeHtml(name(entry.area))}</h3><span>${ar ? projectsAr(entry.projects.length) : `${entry.projects.length} projects`}${entry.min ? ` · ${ar ? "من" : "from"} ${escapeHtml(formatPrice(entry.min, lang))}` : ""}</span></div></a>`).join("");
  const table = `<div class="table ix"><table><thead><tr><th>${ar ? "المنطقة" : "Area"}</th><th>${ar ? "المشاريع" : "Projects"}</th><th>${ar ? "يبدأ من" : "From"}</th><th>${ar ? "أقل مقدم" : "Lowest down payment"}</th><th>${ar ? "أطول تقسيط" : "Longest plan"}</th></tr></thead><tbody>${list.map((entry) => {
    const row = rows.get(entry.area.slug);
    return `<tr><td><a href="${href(entry.area)}">${escapeHtml(name(entry.area))}</a></td><td>${entry.projects.length}</td><td>${entry.min ? escapeHtml(formatPrice(entry.min, lang)) : "—"}</td><td>${row && row.minDown !== null ? `${row.minDown}%` : "—"}</td><td>${row && row.maxYears ? escapeHtml(ar ? yearsAr(row.maxYears) : `${row.maxYears} years`) : "—"}</td></tr>`;
  }).join("")}</tbody></table></div>`;
  const apartments = ar ? [...APARTMENT_PAGE_AREAS].map((slug) => apartmentsPageLinkAr(slug)).filter(Boolean).join(" · ") : "";
  const otherChips = others.filter((area) => (ar ? OTHER_AREA_AR[area.slug] : area.en)).filter((area, i, all) => all.findIndex((a) => (ar ? OTHER_AREA_AR[a.slug] : a.en) === (ar ? OTHER_AREA_AR[area.slug] : area.en)) === i);
  const html = `<div class="sh" id="all-areas"><div><h2>${ar ? "كل المناطق" : "All areas"}</h2><p>${ar ? "مرتبة من الأكتر مشاريع للأقل، وسعر البداية من الوحدات المتاحة" : "Most projects first, with starting prices from available units"}</p></div></div>
<div class="areas">${cards}</div>
${otherChips.length ? `<div class="chips"><span class="chip">${ar ? "مناطق تانية:" : "Other areas:"}</span>${otherChips.map((area) => `<a class="chip" href="${href(area)}">${escapeHtml(ar ? OTHER_AREA_AR[area.slug] : area.en)}</a>`).join("")}</div>` : ""}
<div class="sh" id="compare-areas"><div><h2>${ar ? "مقارنة المناطق: السعر والمقدم والتقسيط" : "Areas compared: price, down payment and plan"}</h2></div></div>${table}
${apartments ? `<p class="updated">${apartments}</p>` : ""}`;
  const faq = ar ? [
    ["أكتر منطقة فيها مشاريع متاحة؟", `${name(biggest.area)}: فيها ${projectsAr(biggest.projects.length)} متاحة دلوقتي من أصل ${projectsAr(projectCount)} في ${countAr(list.length, "منطقة", "منطقتين", "مناطق")} رئيسية.`],
    ...(cheapest ? [["أرخص منطقة أبدأ فيها؟", `أقل سعر بداية دلوقتي في ${name(cheapest.area)}: من ${formatPrice(cheapest.min, lang)}. قارن كمان المقدم وسنين التقسيط في الجدول، لأن أقل سعر مش دايمًا أسهل نظام سداد.`]] : []),
    ["أختار المنطقة إزاي؟", "ابدأ بمكان شغلك ومدارس الأولاد، وبعدها الميزانية ونظام السداد اللي يناسبك، وبعدها ميعاد الاستلام. افتح صفحة المنطقة تلاقي مؤشر الأسعار والمشاريع والمطورين فيها."],
  ] : [];
  const title = ar ? `مناطق الكمبوندات في مصر 2026 وأسعار كل منطقة | Tycoons` : `Egypt Property Areas 2026: Projects & Prices | Tycoons`;
  const description = ar
    ? `${projectsAr(projectCount)} في ${countAr(list.length, "منطقة", "منطقتين", "مناطق")}: ${list.slice(0, 4).map((entry) => name(entry.area)).join("، ")}. قارن سعر البداية والمقدم والتقسيط في كل منطقة${lastUpdated ? ` — تحديث ${formatDate(lastUpdated, "ar")}` : ""}.`
    : `${projectCount} projects in ${list.length} areas: ${list.slice(0, 4).map((entry) => name(entry.area)).join(", ")}. Compare starting prices, down payments and plans${lastUpdated ? ` — updated ${formatDate(lastUpdated, "en")}` : ""}.`;
  return indexPage({
    lang, kind: "areas", title, description, faq, lastUpdated,
    h1: ar ? "مناطق الكمبوندات والمشاريع العقارية في مصر 2026" : "Property areas in Egypt 2026",
    lead: ar ? `${projectsAr(projectCount)} متاحة في ${countAr(list.length, "منطقة", "منطقتين", "مناطق")}. اختار المنطقة تشوف مؤشر أسعارها ومشاريعها ومطوريها.` : `${projectCount} projects available in ${list.length} areas. Open an area for its price index, projects and developers.`,
    html,
    items: list.map((entry) => [name(entry.area), href(entry.area)]),
  });
}

function renderDevelopersIndex(projects, lang = "ar") {
  const ar = lang === "ar";
  const devsAr = (count) => countAr(count, "مطور", "مطورين", "مطورين", "واحد");
  const listed = projects.filter(hasAvailableUnits);
  const groups = developerGroups(listed);
  if (!groups.length) return null;
  const lastUpdated = listed.map(projectLastUpdated).filter(Boolean).sort().pop() || "";
  const href = (group) => `/${lang}/developers/${group.slug}`;
  const areasOf = (group) => [...new Set(group.projects.map((project) => areaFor(projectLocation(project))).filter((area) => area.indexable).map((area) => (ar ? area.ar : area.en)))];
  const minOf = (group) => group.projects.map(projectMinPrice).filter(Boolean).sort((a, b) => a - b)[0] || 0;
  const top = groups.slice(0, 25);
  const table = `<div class="table ix"><table><thead><tr><th>${ar ? "المطور" : "Developer"}</th><th>${ar ? "المشاريع" : "Projects"}</th><th>${ar ? "المناطق" : "Areas"}</th><th>${ar ? "يبدأ من" : "From"}</th></tr></thead><tbody>${top.map((group) => `<tr><td><a href="${href(group)}">${escapeHtml(devDisplayName(group.name, lang))}</a></td><td>${group.count}</td><td>${escapeHtml(areasOf(group).slice(0, 3).join(ar ? "، " : ", ") || "—")}</td><td>${minOf(group) ? escapeHtml(formatPrice(minOf(group), lang)) : "—"}</td></tr>`).join("")}</tbody></table></div>`;
  const html = `<div class="sh" id="top-developers"><div><h2>${ar ? `أشهر ${devsAr(top.length)}: المشاريع والمناطق وسعر البداية` : `Top ${top.length} developers: projects, areas and starting price`}</h2></div></div>${table}
<div class="sh" id="all-developers"><div><h2>${ar ? `كل شركات التطوير العقاري (${groups.length})` : `All developers (${groups.length})`}</h2><p>${ar ? "مرتبين من الأشهر للأقل شهرة — اضغط على أي شركة تشوف كل مشاريعها" : "Best-known first — open any developer to see all its projects"}</p></div></div>
<div class="devs">${groups.map((group) => developerTile(group, lang)).join("")}</div>`;
  const projectCount = listed.length;
  const faq = ar ? [
    ["كام شركة تطوير عقاري عندكم؟", `${devsAr(groups.length)} عندهم ${projectsAr(projectCount)} فيها وحدات متاحة دلوقتي، وكل مطور ليه صفحة فيها مشاريعه وأسعارها وأنظمة السداد.`],
    ["مين أشهر شركات التطوير العقاري في مصر؟", `على حسب الترتيب عندنا: ${top.slice(0, 6).map((group) => devDisplayName(group.name, "ar")).join("، ")}. الشهرة مش كفاية، فقارن ميعاد التسليم وجودة التنفيذ في مشاريعهم اللي اتسلمت.`],
    ["أتأكد من المطور إزاي قبل ما أحجز؟", "شوف مشاريعه اللي اتسلمت فعلًا وزورها، واسأل عن نسبة التنفيذ في المرحلة اللي هتحجز فيها، واطلب العقد وراجعه مع محامي قبل أي دفع."],
  ] : [];
  const title = ar ? `شركات التطوير العقاري في مصر 2026 ومشاريعها | Tycoons` : `Real Estate Developers in Egypt 2026 & Projects | Tycoons`;
  const description = ar
    ? `${countAr(groups.length, "شركة تطوير عقاري", "شركتين تطوير عقاري", "شركات تطوير عقاري")} و${projectsAr(projectCount)} متاحة: ${top.slice(0, 4).map((group) => devDisplayName(group.name, "ar")).join("، ")}. قارن المشاريع والمناطق وسعر البداية${lastUpdated ? ` — تحديث ${formatDate(lastUpdated, "ar")}` : ""}.`
    : `${groups.length} developers and ${projectCount} available projects: ${top.slice(0, 4).map((group) => devDisplayName(group.name, "en")).join(", ")}. Compare projects, areas and starting prices${lastUpdated ? ` — updated ${formatDate(lastUpdated, "en")}` : ""}.`;
  return indexPage({
    lang, kind: "developers", title, description, faq, lastUpdated,
    h1: ar ? "شركات التطوير العقاري في مصر ومشاريعها 2026" : "Real estate developers in Egypt 2026",
    lead: ar ? `${devsAr(groups.length)} و${projectsAr(projectCount)} فيها وحدات متاحة دلوقتي.` : `${groups.length} developers and ${projectCount} projects with units available now.`,
    html,
    items: groups.map((group) => [devDisplayName(group.name, lang), href(group)]),
  });
}

function renderCollection(projects, kind, slug, lang, guides = [], launchOffers = []) {
  const ar = lang === "ar";
  const matches =
    kind === "area"
      ? projects.filter((project) => hasAvailableUnits(project) && areaFor(projectLocation(project)).slug === slug)
      : (() => {
          const exact = projects.find((project) => slugify(project.developer) === slug);
          const wanted = developerKey(exact ? exact.developer : developerInfo(slug)?.name || slug.replace(/-/g, " "));
          return projects.filter((project) => hasAvailableUnits(project) && developerKey(project.developer) === wanted);
        })();
  if (!matches.length) return null;
  // Best-known developers first (see _developer-rank.cjs), then the cheaper project.
  matches.sort((a, b) => developerRank(a.developer) - developerRank(b.developer) || (projectMinPrice(a) || Infinity) - (projectMinPrice(b) || Infinity));
  const area = kind === "area" ? areaFor(projectLocation(matches[0])) : null;
  const rawAreaFacts = kind === "area" ? AREA_FACTS[area.slug] || GENERIC_AREA_FACTS : null;
  const areaFacts = rawAreaFacts && !ar
    ? { context: rawAreaFacts.contextEn || rawAreaFacts.context, buyerNote: rawAreaFacts.buyerNoteEn || rawAreaFacts.buyerNote, suitabilityEn: rawAreaFacts.suitabilityEn }
    : rawAreaFacts;
  const devInfo = kind === "developer" ? developerInfo(slug) || developerInfo(matches[0].developer) : null;
  const label = kind === "area" ? (ar ? area.ar : area.en) : (ar ? devInfo?.name_ar || devInfo?.name : devInfo?.name) || matches[0].developer;
  const plural = ar ? projectsAr(matches.length) : matches.length === 1 ? "1 project" : `${matches.length} projects`;
  const path = `/${lang}/${kind === "area" ? "areas" : "developers"}/${slug}`;
  const alternatePath = `/${ar ? "en" : "ar"}/${kind === "area" ? "areas" : "developers"}/${slug}`;
  // Price range of homes: whole buildings, offices and shops are left out of the range when
  // the page also has homes, so "أعلى سعر" never reads as a 5,000 m² building.
  const allUnits = matches.flatMap((project) => project.units);
  const homeUnits = allUnits.filter((unit) => !isCommercialUnit(unit));
  const numericPrices = (homeUnits.length ? homeUnits : allUnits).map((unit) => numberValue(unit.starting_price)).filter(Boolean);
  const min = numericPrices.length ? Math.min(...numericPrices) : 0;
  const max = numericPrices.length ? Math.max(...numericPrices) : 0;
  // Offices and shops left out of the range: say so, so a commercial card below the range
  // ("5A يبدأ من 364 مليون") doesn't read as a contradiction.
  const homesOnly = homeUnits.length > 0 && homeUnits.length < allUnits.length;
  const priceScopeAr = homesOnly ? "للسكني" : "ظاهر";
  const priceScopeEn = homesOnly ? "residential" : "listed";
  const minFmt = formatPrice(min, lang);
  const searchContent = kind === "area" ? AREA_SEARCH_CONTENT[area.slug]?.[lang] : null;
  // Counts, price levels and dates in the written area guide come from the units listed now (Dec 2026).
  const liveArea = kind === "area" ? computeLive(matches) : null;
  // Build rule (docs/BUILD-RULES.md): every page that groups projects (area or developer) opens
  // with the live price index, so a new area or developer gets it with no extra work.
  const priceIndex = kind === "area"
    ? areaPriceIndex(matches, lang, label)
    // A developer's figures describe its own projects, so one project with apartments is enough
    // (Search Console, Dec 2026: Artal, Safwa, Al Dawlia rank 13–19 with no number on the page).
    : kind === "developer" ? areaPriceIndex(matches, lang, lang === "ar" ? `مشاريع ${label}` : `${label} projects`, { minProjects: 1, minRowProjects: 1 }) : null;
  const liveSections = searchContent ? fillSections(searchContent.sections, liveArea, label, lang) : [];
  const liveFaq = (searchContent?.faq || []).map(([question, answer]) => [fillLive(question, liveArea, label, lang), fillLive(answer, liveArea, label, lang)]);
  const editorial = kind === "developer" ? developerContent(slug, lang) : null;
  // The written developer article already has its own "عن …" and FAQ sections: keep one of each.
  const editorialSections = Array.isArray(editorial?.sections) ? editorial.sections : [];
  const isFaqHeading = (heading) => /أسئلة شائعة|frequently asked|\bfaq\b/i.test(String(heading || ""));
  // «عن …» / «من هي …؟» in the written text replaces the short profile, so it isn't said twice.
  const editorialHasAbout = editorialSections.some((section) => /^(?:عن|about|من هي|من هو|who is)\s/i.test(String(section.heading || "").trim()));
  const editorialHasByArea = editorialSections.some((section) => /حسب المنطقة|by area/i.test(String(section.heading || "")));
  const blockText = (block) => (Array.isArray(block?.content) ? block.content.map((part) => part?.text || "").join("") : String(block?.text || "")).trim();
  const editorialFaq = editorialSections.filter((section) => isFaqHeading(section.heading)).flatMap((section) => {
    const pairs = [];
    for (const block of section.blocks || []) {
      if (block.type === "subheading" && block.text) pairs.push([String(block.text).trim(), ""]);
      else if (block.type === "paragraph" && pairs.length) {
        const last = pairs[pairs.length - 1];
        last[1] = `${last[1]} ${blockText(block)}`.trim();
      }
    }
    return pairs.filter(([question, answer]) => question && answer);
  });
  const editorialBodySections = editorialFaq.length ? editorialSections.filter((section) => !isFaqHeading(section.heading)) : editorialSections;
  // Latest price update of the listed projects, shown in developer and area descriptions.
  const devUpdated = liveDate(computeLive(matches).updated, ar ? "ar" : "en");
  const devAreas = kind === "developer"
    ? [...new Set(matches.map((project) => { const a = areaFor(projectLocation(project)); return a.indexable ? (ar ? a.ar : a.en) : ""; }).filter(Boolean))].slice(0, 4)
    : [];
  // Developer titles follow the searched form: «<Arabic name> للتطوير العقاري ومشاريعها 2026 | <English name>»
  // (the suffix is skipped when the Arabic name already says what the company is). Descriptions carry
  // the live project count, starting price and the date of the latest price update.
  const devAr = clean(devInfo?.name_ar, "") || devInfo?.name || "";
  const devArFull = /للتطوير|للاستثمار|العقاري|القابضة|هولدينج|هولدنج|جروب|مجموعة|للإسكان|ديفيلوبمنتس/.test(devAr) || !/[\u0600-\u06FF]/.test(devAr) ? devAr : `${devAr} للتطوير العقاري`;
  const devTitleOptions = devInfo ? (ar
    ? [`${devArFull} ومشاريعها 2026 | ${devInfo.name}`, `${devArFull} 2026 | ${devInfo.name}`, `${devAr} ومشاريعها 2026 | ${devInfo.name}`, `مشاريع ${devAr} 2026`]
    : [`${devInfo.name} Projects & Prices 2026 | Tycoons`, `${devInfo.name} Projects & Prices 2026`, `${devInfo.name} Projects 2026`]) : [];
  const devTitle = devTitleOptions.find((option) => option.length <= 60) || devTitleOptions[devTitleOptions.length - 1];
  const devDescription = devInfo && (ar
    ? `${devArFull}: ${plural}${devAreas.length ? ` في ${devAreas.join(" و")}` : ""} بأسعار تبدأ من ${minFmt}${devUpdated ? ` (آخر تحديث ${devUpdated})` : ""}. قارن الكمبوندات والوحدات وأنظمة السداد والاستلام.`
    : `${devInfo.name}: ${plural}${devAreas.length ? ` in ${devAreas.join(", ")}` : ""} from ${minFmt}${devUpdated ? ` (updated ${devUpdated})` : ""}. Compare compounds, units, payment plans and delivery.`);
  const legacyTitle = devTitle || searchContent?.title?.({ minFmt, plural, index: priceIndex }) || (ar
    ? `مشاريع ${label} 2026 — أسعار من ${minFmt} (${plural}) | Tycoons`
    : `${label} projects 2026 — prices from ${minFmt} (${plural}) | Tycoons`);
  const legacyDescription = devDescription || searchContent?.description?.({ minFmt, plural, updated: devUpdated, index: priceIndex }) || (ar
    ? `${plural} في ${label} بأسعار تبدأ من ${minFmt}. قارن السعر والمساحة وخطة السداد والاستلام لكل مشروع في مكان واحد.`
    : `${plural} in ${label} starting from ${minFmt}. Compare price, size, payment plan and delivery for each project in one place.`);
  const adminSeo = kind === "developer" && devInfo ? { title: clean(ar ? devInfo.seo_title_ar : devInfo.seo_title_en, ""), description: clean(ar ? devInfo.seo_description_ar : devInfo.seo_description_en, "") } : {};
  const title = adminSeo.title || editorial?.seo_title || legacyTitle;
  const description = adminSeo.description || editorial?.seo_description || legacyDescription;
  const crumbs = [
    { name: ar ? "الرئيسية" : "Home", path: "/" },
    { name: label, path },
  ];
  const contextSection =
    kind === "area"
      ? `<h2>${ar ? `عن ${escapeHtml(label)}` : `About ${escapeHtml(label)}`}</h2><p>${escapeHtml(areaFacts.context)}</p><p class="note">${escapeHtml(areaFacts.buyerNote)}</p>${searchContent?.map ? `<section><h2>${escapeHtml(searchContent.map.heading)}</h2><iframe title="${escapeHtml(searchContent.map.heading)}" src="https://www.google.com/maps?q=${encodeURIComponent(searchContent.map.query)}&amp;hl=${ar ? "ar" : "en"}&amp;output=embed" width="100%" height="360" style="border:0;border-radius:16px" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe><p><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(searchContent.map.query)}" target="_blank" rel="noopener">${ar ? "افتح الخريطة على Google Maps" : "Open in Google Maps"}</a></p></section>` : ""}${linkAreaProjects(liveSections.map(([heading, text]) => `<section><h2>${escapeHtml(heading)}</h2>${(Array.isArray(text) ? text : [text]).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}</section>`).join(""), matches, ar)}`
      : devInfo && !editorialHasAbout && (ar ? devInfo.about_ar : devInfo.about_en)
        ? `<h2>${ar ? `عن ${escapeHtml(devInfo.name_ar || devInfo.name)}` : `About ${escapeHtml(devInfo.name)}`}</h2><p>${escapeHtml(ar ? devInfo.about_ar : devInfo.about_en)}</p>`
        : "";
  const editorialSection = editorialBodySections.length ? renderLocalizedSections(editorialBodySections, { escapeHtml, replaceTokens: (value) => value }) : "";
  // Buyer-question guides about this area's projects (or the area itself), linked under the FAQ.
  const matchIds = new Set(matches.map((project) => String(project.id || "")).filter(Boolean));
  const areaGuides = (Array.isArray(guides) ? guides : []).filter((guide) => guide && guide.slug && guide.title
    && ((guide.project_id && matchIds.has(String(guide.project_id))) || (kind === "area" && guide.target_type === "area" && areaFor(guide.area_name || "").slug === slug))).slice(0, 12);
  // The newest Arabic guide of a project is shown in full on the project page and its
  // /guides/ URL 301s there, so link the project page directly instead of the redirect.
  const embeddedGuides = ar
    ? embeddedGuidePaths(guides, projects, new Set(projects.filter((project) => (project.units || []).length && project.id).map((project) => String(project.id))))
    : new Map();
  // Articles written in the admin for these projects, as cards right under the projects.
  const areaGuidesHtml = areaGuides.length
    ? `<div class="sh" id="guides"><div><h2>${ar ? `مقالات عن ${kind === "developer" ? "مشاريع " : ""}${escapeHtml(label)}` : `Guides about ${escapeHtml(label)}${kind === "developer" ? " projects" : ""}`}</h2><p>${ar ? "أسعار وأنظمة سداد وتفاصيل كل مشروع — مراجَعة قبل النشر" : "Prices, payment plans and project details — reviewed before publishing"}</p></div></div><div class="guides3">${areaGuides.map((guide) => `<a class="g3" href="${escapeHtml(embeddedGuides.get(guide.slug) || editorialGuidePath(guide))}"><small>${ar ? "دليل" : "Guide"}</small><h3>${escapeHtml(guide.title)}</h3></a>`).join("")}</div>`
    : "";
  const projectUnitCount = matches.reduce((total, project) => total + project.units.length, 0);
  const branches = kind === "area"
    ? developerGroups(matches).map((group) => ({ slug: group.slug, label: group.name, projects: group.projects }))
    : [...new Map(matches.map((project) => {
        const projectArea = areaFor(projectLocation(project));
        return [projectArea.slug, {
          slug: projectArea.slug,
          label: ar ? projectArea.ar : projectArea.en,
          projects: matches.filter((item) => areaFor(projectLocation(item)).slug === projectArea.slug),
        }];
      })).values()];
  const branchHeading = kind === "area"
    ? (ar ? `المطورون ومشاريعهم في ${label}` : `Developers and their projects in ${label}`)
    : editorialHasByArea
      ? (ar ? `كل مشاريع ${label} المتاحة عندنا` : `All ${label} projects we list`)
      : (ar ? `مشاريع ${label} حسب المنطقة` : `${label} projects by area`);
  // Area pages: the developers active here, with their logos. Developer pages: the projects
  // grouped by area, each as a photo card that opens the project page with all its units.
  const branchHtml = kind === "area"
    ? `<div class="sh" id="developers"><div><h2>${escapeHtml(branchHeading)}</h2></div></div><div class="dchips">${branches.map((branch) => {
        const info = developerInfo(branch.label);
        const logo = info?.logo_path ? `<img class="${info.logo_on_dark ? "dk" : ""}" src="${escapeHtml(brandLogoUrl(info.logo_path))}" alt="${escapeHtml(`${ar ? "شعار" : "Logo of"} ${devDisplayName(branch.label, lang)}`)}" loading="lazy">` : "";
        return `<a class="dchip" href="/${lang}/developers/${branch.slug}">${logo}${escapeHtml(devDisplayName(branch.label, lang))} <span>${ar ? projectsAr(branch.projects.length) : `${branch.projects.length} ${branch.projects.length === 1 ? "project" : "projects"}`}</span></a>`;
      }).join("")}</div>`
    : `<div class="sh" id="projects"><div><h2>${escapeHtml(branchHeading)}</h2><p>${ar ? "اضغط على أي مشروع تشوف كل وحداته وأسعارها وأنظمة السداد" : "Open any project to see all its units, prices and payment plans"}</p></div></div>${branches.map((branch) => `<section class="dgroup"><h3><a href="/${lang}/areas/${branch.slug}">${escapeHtml(branch.label)}</a> <span>· ${ar ? projectsAr(branch.projects.length) : `${branch.projects.length} ${branch.projects.length === 1 ? "project" : "projects"}`}</span></h3><div class="pgrid">${branch.projects.map((project) => projectCardHtml(project, lang)).join("")}</div></section>`).join("")}`;
  const faq =
    kind === "area"
      ? [
          [
            ar ? `كام سعر شقة أو وحدة في ${label}؟` : `How much does a unit cost in ${label}?`,
            ar
              ? `الأسعار الظاهرة حاليًا في ${label} بتتراوح من ${minFmt} لحد ${escapeHtml(formatPrice(max, lang))} حسب المشروع والمساحة ونوع الوحدة، وده بناءً على ${plural} مسجّلة عندنا. السعر النهائي يتأكد مع المطور وقت الطلب.`
              : `Listed prices in ${label} currently range from ${minFmt} to ${escapeHtml(formatPrice(max, lang))} depending on the project, size and unit type, based on ${plural} in our inventory. Confirm the final price with the developer at inquiry time.`,
          ],
          [
            ar ? `هل ${label} منطقة مناسبة للسكن أو الاستثمار؟` : `Is ${label} a good area to live in or invest?`,
            (ar ? areaFacts.suitability : areaFacts.suitabilityEn) || areaFacts.buyerNote,
          ],
          [
            ar ? `كام مشروع متاح حاليًا في ${label}؟` : `How many projects are currently available in ${label}?`,
            ar
              ? `عندنا ${plural} مسجّلة حاليًا في ${label} في قاعدة بياناتنا، وبيتم تحديثها باستمرار — شوف القائمة كاملة تحت.`
              : `We currently have ${plural} listed in ${label} in our database, updated continuously — see the full list below.`,
          ],
          ...liveFaq,
        ]
      : devInfo
        ? [
            [
              ar ? `أسعار مشاريع ${label} بتبدأ من كام؟` : `What is the starting price of ${label} projects?`,
              ar
                ? `أقل سعر ${priceScopeAr} حاليًا في مشاريع ${label} عندنا ${minFmt}، وأعلى سعر ${escapeHtml(formatPrice(max, lang))}${homesOnly ? "، من غير المكاتب والمحلات" : ""}، حسب المشروع ونوع الوحدة. السعر النهائي يتأكد مع المطور وقت الطلب.`
                : `The lowest price currently listed for ${label} projects is ${minFmt} and the highest is ${escapeHtml(formatPrice(max, lang))}, depending on the project and unit type. Confirm the final price with the developer at inquiry time.`,
            ],
            [
              ar ? `كام مشروع لـ ${label} متاح حاليًا؟` : `How many ${label} projects are available now?`,
              ar
                ? `عندنا ${plural} لـ ${label} فيها وحدات متاحة دلوقتي${devAreas.length ? `، في ${devAreas.join(" و")}` : ""}. القائمة كاملة تحت.`
                : `We have ${plural} by ${label} with units available now${devAreas.length ? `, in ${devAreas.join(", ")}` : ""}. The full list is below.`,
            ],
            [
              ar ? `إزاي أحجز وحدة في مشاريع ${label}؟` : `How do I reserve a unit in a ${label} project?`,
              ar
                ? `اختار المشروع والوحدة من القائمة، وكلّم فريق Tycoons على واتساب يأكدلك السعر ونظام السداد والتوافر وقت طلبك قبل أي دفع.`
                : `Pick the project and unit from the list, then message the Tycoons team on WhatsApp to confirm the price, payment plan and availability before any payment.`,
            ],
          ]
        : [];
  if (priceIndex?.faq?.length) {
    // The written guide may already ask the same thing ("أسعار الشقق … بتبدأ من كام", "أقل مقدم"):
    // keep one question per intent, the live one first.
    // Dec 2026: «كام سعر شقة أو وحدة في X؟», «أسعار مشاريع X بتبدأ من كام؟» and «فين أشوف أسعار X؟» are
    // the same intent as the live «أسعار الشقق … بتبدأ من كام؟», so they go too.
    const intents = [/سعر متر|price per m²/i, /أسعار الشقق|أسعار مشاريع|كام سعر شقة|فين أشوف أسعار|بتبدأ من كام|apartment(?:s)? (?:cost|prices?)|how much (?:are|does an) apartment/i, /أقل مقدم|أطول تقسيط|lowest down payment/i];
    const intentOf = (question) => intents.findIndex((pattern) => pattern.test(question));
    const live = new Set(priceIndex.faq.map(([question]) => intentOf(question)).filter((index) => index >= 0));
    const kept = faq.filter(([question]) => !live.has(intentOf(question)));
    faq.splice(0, faq.length, ...priceIndex.faq, ...kept);
    // Written developer/area copy asks the same thing too («فين أشوف أسعار سوديك؟»): drop it there as well.
    editorialFaq.splice(0, editorialFaq.length, ...editorialFaq.filter(([question]) => !live.has(intentOf(question))));
  }
  // «X ولا Y؟» (Dec 2026): the comparison buyers ask AI assistants, answered with both areas' live
  // median price per m² from the price index.
  if (kind === "area" && ar && AREA_PAIRS[slug]) {
    const rows = priceIndexRows(projects);
    const mine = rows.find((row) => row.area.slug === slug);
    const other = rows.find((row) => row.area.slug === AREA_PAIRS[slug]);
    // A written «التجمع الخامس ولا مستقبل سيتي؟» already covers it: one question per intent.
    const asked = faq.some(([question]) => /ولا/.test(question) && question.includes(other?.area.ar || "\u0000"));
    if (mine && other && !asked) {
      const cheaper = mine.median <= other.median ? mine : other;
      const pricier = cheaper === mine ? other : mine;
      const gap = Math.round(((pricier.median - cheaper.median) / pricier.median) * 100);
      const fmt = (value) => new Intl.NumberFormat("en-US").format(value);
      faq.push([`${mine.area.ar} ولا ${other.area.ar}: أنهي أرخص؟`, `${cheaper.area.ar} أرخص في سعر متر الشقة دلوقتي: حوالي ${fmt(cheaper.median)} جنيه للمتر مقابل ${fmt(pricier.median)} جنيه في ${pricier.area.ar}${gap > 0 ? `، يعني أقل بحوالي ${gap}%` : ""}. الأرقام وسيط الشقق المتاحة عندنا، وقارن كمان ميعاد الاستلام والخدمات الشغالة قبل ما تقرر.`]);
    }
  }
  if (editorialFaq.length) {
    const asked = new Set(editorialFaq.map(([question]) => question));
    faq.splice(0, faq.length, ...editorialFaq, ...faq.filter(([question]) => !asked.has(question)));
  }
  const heroLogo = devInfo?.logo_path ? logoBadge({ src: brandLogoUrl(devInfo.logo_path), dark: Boolean(devInfo.logo_on_dark), alt: `${devInfo.name} logo` }, 40) : "";
  const placeholder = kind === "area"
    ? (ar ? `مثال: شقة في ${label} تحت 10 مليون ومقدم 5%` : `e.g. apartment in ${label} under 10M`)
    : (ar ? `مثال: فيلا من ${label} في التجمع تحت 20 مليون` : `e.g. ${label} villa in New Cairo under 20M`);
  const stat = (value, labelText) => `<div><b>${escapeHtml(value)}</b><span>${escapeHtml(labelText)}</span></div>`;
  // Newest unit price update among the listed projects, shown in the hero and as dateModified.
  const lastUpdated = matches.map(projectLastUpdated).filter(Boolean).sort().pop() || "";
  // Area pages that have a separate "apartments for sale" page link to it (Arabic only for now).
  const apartmentsLink = kind === "area" && ar && APARTMENT_PAGE_AREAS.has(slug) && apartmentPageLive(slug)
    ? `<p class="updated"><a href="/ar/areas/${slug}/apartments-for-sale">${escapeHtml(`شوف الشقق المتاحة للبيع في ${slug === "new-cairo" ? "التجمع الخامس" : label} وسعر المتر لكل كمبوند ←`)}</a></p>`
    : "";
  const areaProjects = kind === "area"
    ? `<div class="sh" id="projects"><div><h2>${ar ? `المشاريع المتاحة في ${escapeHtml(label)}` : `Available projects in ${escapeHtml(label)}`}</h2><p>${ar ? "اضغط على أي مشروع تشوف كل وحداته وأسعارها وأنظمة السداد" : "Open any project to see all its units, prices and payment plans"}</p></div>${kind === "area" && ar && APARTMENT_PAGE_AREAS.has(slug) && apartmentPageLive(slug) ? `<a class="more" href="/ar/areas/${slug}/apartments-for-sale">${escapeHtml(APARTMENT_PAGE_ANCHORS[slug] || "شقق للبيع")} ←</a>` : ""}</div><input type="checkbox" id="show-all" hidden><div class="pgrid lim">${matches.map((project) => projectCardHtml(project, lang)).join("")}</div>${matches.length > 12 ? `<div class="showall"><label class="more" for="show-all">${ar ? `اعرض كل المشاريع (${matches.length})` : `Show all projects (${matches.length})`}</label></div>` : ""}`
    : "";
  // Related pages under the projects (Dec 2026): other areas or other developers, the price index
  // and the apartments page, so every page passes visitors (and crawlers) on to its neighbours.
  const relatedHtml = (() => {
    const listed = projects.filter(hasAvailableUnits);
    const chips = [];
    if (kind === "area") {
      const others = indexAreaList(projects).list.filter((entry) => entry.area.slug !== slug).slice(0, 8);
      chips.push(...others.map((entry) => [`/${lang}/areas/${entry.area.slug}`, ar ? entry.area.ar : entry.area.en, ar ? projectsAr(entry.projects.length) : `${entry.projects.length} projects`]));
      chips.push([`/${lang}/areas`, ar ? "كل المناطق" : "All areas", ""]);
    } else {
      const self = developerKey(matches[0].developer);
      const others = developerGroups(listed).filter((group) => group.key !== self).slice(0, 12);
      chips.push(...others.map((group) => [`/${lang}/developers/${group.slug}`, devDisplayName(group.name, lang), ar ? projectsAr(group.count) : `${group.count} projects`]));
      chips.push([`/${lang}/developers`, ar ? "كل المطورين" : "All developers", ""]);
    }
    const extra = [[`/${lang}/price-index`, ar ? "مؤشر أسعار الشقق في مصر" : "Egypt apartment price index"]];
    if (ar) for (const areaSlug of APARTMENT_PAGE_AREAS) if (apartmentPageLive(areaSlug) && (kind !== "area" || areaSlug !== slug)) extra.push([`/ar/areas/${areaSlug}/apartments-for-sale`, APARTMENT_PAGE_ANCHORS[areaSlug]]);
    if (!chips.length) return "";
    const heading = kind === "area" ? (ar ? `مناطق تانية تقارنها بـ${label}` : `Other areas to compare with ${label}`) : (ar ? `مطورين تانيين تقارنهم بـ${label}` : `Other developers to compare with ${label}`);
    return `<div class="sh" id="related"><div><h2>${escapeHtml(heading)}</h2></div></div><div class="chips">${chips.map(([href, name, note]) => `<a class="chip" href="${escapeHtml(href)}">${escapeHtml(name)}${note ? ` <small>${escapeHtml(note)}</small>` : ""}</a>`).join("")}</div><div class="chips">${extra.map(([href, name]) => `<a class="chip" href="${escapeHtml(href)}">${escapeHtml(name)}</a>`).join("")}</div>`;
  })();
  const rawBody = `<style>${directoryStyles()}</style>
<section class="dhero"><div class="dwrap"><p class="crumbs">${crumbs.map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" ‹ ")}</p>${heroLogo}<span class="eyebrow">${kind === "area" ? (ar ? "دليل منطقة" : "Area guide") : (ar ? "دليل مطور" : "Developer guide")}</span>
<h1>${escapeHtml(editorial?.h1 || searchContent?.h1 || label)}</h1><p class="lead">${escapeHtml(description)}</p>${lastUpdated ? `<p class="updated">${ar ? "آخر تحديث للأسعار:" : "Prices last updated:"} <time datetime="${escapeHtml(lastUpdated.slice(0, 10))}">${escapeHtml(formatDate(lastUpdated, lang))}</time></p>` : ""}${apartmentsLink}
${searchMount(lang, placeholder)}
<div class="stats">${stat(plural, ar ? `${availableAr(matches.length, true)} دلوقتي` : "available now")}${stat(new Intl.NumberFormat("en-EG").format(projectUnitCount), ar ? (projectUnitCount >= 3 && projectUnitCount <= 10 ? "وحدات متاحة" : "وحدة متاحة") : "available units")}${min ? stat(minFmt, ar ? `أقل سعر ${priceScopeAr}` : `lowest ${priceScopeEn}`) : ""}${max ? stat(formatPrice(max, lang), ar ? `أعلى سعر ${priceScopeAr}` : `highest ${priceScopeEn}`) : ""}</div></div></section>
<main class="dmain">
  ${priceIndex ? priceIndex.html : ""}
  ${ar ? collectionLaunchesHtml(projects, kind, slug, label, launchOffers) : ""}
  ${kind === "area" && contextSection ? `<div class="prose">${contextSection}</div>` : ""}
  ${areaProjects}
  ${branchHtml}
  ${areaGuidesHtml}
  ${relatedHtml}
  <div class="prose">
  ${kind === "area" ? "" : contextSection}
  ${editorialSection}
  ${faq.length ? `<h2>${ar ? `أسئلة شائعة عن ${escapeHtml(label)}` : `Frequently asked questions about ${escapeHtml(label)}`}</h2>${faq.map(([q, a]) => `<section><h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p></section>`).join("")}` : ""}
  <p class="note">${ar ? "النطاق مبني على الوحدات الظاهرة وليس تقييمًا للسوق بالكامل." : "The range is based on listed units and is not a valuation of the whole market."}</p></div></main>
<div class="band"><div class="dwrap"><div><h2>${ar ? `محتار بين مشاريع ${escapeHtml(label)}؟` : `Not sure which ${escapeHtml(label)} project fits?`}</h2><p>${ar ? "ابعتلنا الميزانية ونرشحلك أنسب 3 مشاريع." : "Send us your budget and we'll shortlist the best 3 projects."}</p></div><a class="wa" href="https://wa.me/${WHATSAPP_NUMBER}" rel="noopener">${WA_ICON}<span>${ar ? "كلمنا على واتساب" : "Chat on WhatsApp"}</span></a></div></div>`;
  // Table of contents from the page's own sections, at the top of the main column (Dec 2026).
  const body = withMainToc(rawBody, lang);
  return renderPage({
    lang,
    title,
    description,
    path,
    alternatePath,
    canonicalPath: kind === "developer" && developerGroups(matches)[0].slug !== slug ? `/${lang}/developers/${developerGroups(matches)[0].slug}` : "",
    body,
    image: projectImage(matches[0]),
    schemas: [
      breadcrumbSchema(crumbs),
      ...(devInfo ? [{
        "@context": "https://schema.org",
        "@type": "Organization",
        name: devInfo.name,
        alternateName: [...new Set([devInfo.name_ar, ...(Array.isArray(devInfo.aliases) ? devInfo.aliases : [])].filter((value) => value && value !== devInfo.name))],
        ...(devInfo.logo_path ? { logo: brandLogoUrl(devInfo.logo_path) } : {}),
        ...(devInfo.about_en || devInfo.about_ar ? { description: ar ? devInfo.about_ar : devInfo.about_en } : {}),
      }] : []),
      ...(searchContent?.map ? [{
        "@context": "https://schema.org",
        "@type": "Place",
        name: label,
        address: { "@type": "PostalAddress", addressLocality: searchContent.map.locality, addressCountry: "EG" },
        hasMap: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchContent.map.query)}`,
        url: `${SITE_URL}${path}`,
      }] : []),
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: title,
        url: `${SITE_URL}${path}`,
        ...(lastUpdated ? { dateModified: lastUpdated } : {}),
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: matches.length,
          itemListElement: matches.map((project, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: project.name,
            url: `${SITE_URL}${ar ? `/projects/${project.slug}` : `/en/projects/${project.slug}`}`,
          })),
        },
      },
      {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: branchHeading,
        numberOfItems: branches.length,
        itemListElement: branches.map((branch, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: branch.label,
          url: `${SITE_URL}/${lang}/${kind === "area" ? "developers" : "areas"}/${branch.slug}`,
        })),
      },
      ...(faq.length
        ? [
            {
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
            },
          ]
        : []),
    ],
  });
}

// ---------------------------------------------------------------------------------------------
// /ar/areas/<area>/apartments-for-sale (Nov 2026): one page per buyer search "شقق للبيع في …".
// Same shape as the big listing portals (real units first, counts in the title, filter links,
// internal links) plus what they lack: price per m² per project from our own inventory, a
// written guide, FAQPage schema, the voice box and a visible "last updated" date. It lives next
// to the area page (projects) without replacing it; each targets different searches.
const APARTMENT_GUIDES = require("./_apartments-guide.cjs").APARTMENT_GUIDES;
const NON_APARTMENT_TYPE = /villa|town|twin|duplex|chalet|family house|standalone|cabin|فيلا|تاون|توين|دوبلكس|شاليه/i;
const APARTMENT_TYPE = /apartment|apt|millennial|loft|studio|typical|flat|penthouse|bed|\bbr\b|\d\s*b\b|garden|roof|شقة|شقه|استوديو|بنتهاوس|غرف/i;
function isApartmentUnit(unit) {
  const type = String(unit?.unit_type || "");
  if (!type || isCommercialUnit(unit)) return false;
  if (/penthouse|بنتهاوس/i.test(type)) return true;
  if (NON_APARTMENT_TYPE.test(type)) return false;
  return APARTMENT_TYPE.test(`${type} ${unit.bedrooms_text || ""}`);
}
function bedroomsOf(unit) {
  const text = `${unit.bedrooms_text || ""} ${unit.unit_type || ""}`;
  if (/studio|استوديو/i.test(text)) return 0;
  const match = text.match(/(\d+)(?:\.0)?\s*(?:b\b|br\b|bed|غرف|غرفة)/i) || String(unit.bedrooms_text || "").match(/^\s*(\d)(?:\.0)?\s*$/);
  const value = match ? Number(match[1]) : null;
  return value !== null && value >= 0 && value <= 6 ? value : null;
}
function apartmentLabelAr(unit) {
  const beds = bedroomsOf(unit);
  const type = String(unit.unit_type || "");
  const base = beds === 0 ? "استوديو" : /penthouse|بنتهاوس/i.test(type) ? "بنتهاوس" : /garden|جاردن/i.test(type) ? "شقة بجاردن" : /roof|روف/i.test(type) ? "شقة بروف" : "شقة";
  const bedText = beds === 1 ? "غرفة نوم" : beds === 2 ? "غرفتين" : beds >= 3 ? `${beds} غرف` : "";
  return [base, bedText].filter(Boolean).join(" ");
}
function unitDeliveryAr(unit) {
  const text = String(unit.delivery_text || "");
  if (/ready|immediate|فوري|جاهز/i.test(text)) return "استلام فوري";
  const year = deliveryYear(text);
  if (year) return /launch|contract|from|of|من/i.test(text) ? `استلام لحد ${year}` : `استلام ${year}`;
  const years = text.match(/(\d+(?:\.\d)?)\s*(?:years?|سن)/i);
  if (years) return `استلام بعد ${Number(years[1]) === 1 ? "سنة" : `${years[1]} سنين`}`;
  const months = text.match(/(\d+)\s*(?:months?|شهور|شهر)/i);
  return months ? `استلام بعد ${months[1]} شهور` : "";
}
function renderApartments(projects, areaSlug, lang = "ar", params = {}) {
  const guide = APARTMENT_GUIDES[areaSlug];
  if (!guide) return null;
  const en = lang === "en";
  const areaProjects = projects.filter((project) => hasAvailableUnits(project) && areaFor(projectLocation(project)).slug === areaSlug);
  const rows = areaProjects.flatMap((project) => project.units
    .filter((unit) => isApartmentUnit(unit) && numberValue(unit.starting_price) > 0)
    .map((unit) => ({ unit, project, price: numberValue(unit.starting_price), area: numberValue(unit.area_sqm), sqm: pricePerSqm(unit) })));
  if (rows.length < 5) return null;
  const area = areaFor(projectLocation(rows[0].project));
  const basePath = `/${lang}/areas/${areaSlug}/apartments-for-sale`;
  const prices = rows.map((row) => row.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const comparable = rows.filter(({ unit }) => hasInstallmentPrice(unit));
  const withArea = comparable.filter((row) => row.area > 0);
  const averagePrice = mean(comparable.map((row) => row.price));
  const downs = rows.map((row) => percentValue(row.unit.down_payment_text)).filter((value) => value !== null && value > 0 && value <= 50);
  const years = rows.map((row) => yearsValue(row.unit.installments_text)).filter((value) => value && value <= 20);
  const lastUpdated = rows.map((row) => row.unit.last_updated_at).filter((value) => value && !Number.isNaN(Date.parse(value))).sort().pop() || "";
  const projectIds = new Set(rows.map((row) => row.project.slug));
  const count = (test) => rows.filter(test).length;
  const apartmentsAr = (value) => countAr(value, "شقة", "شقتين", "شقق");
  const readyNumber = count((row) => unitDeliveryAr(row.unit) === "استلام فوري");
  // Counted nouns ("167 شقة", "8 شقق", "شقتين") so the Arabic reads right for any number.
  const s = {
    count: apartmentsAr(rows.length),
    projects: projectsAr(projectIds.size),
    minFmt: formatPrice(min, "ar"),
    maxFmt: formatPrice(max, "ar"),
    minShort: priceShortAr(min),
    medSqmFmt: withArea.length ? fmtNum(Math.round(mean(withArea.map((row) => row.sqm)))) : "البيانات غير كافية",
    sqmCount: withArea.length,
    medArea: fmtNum(Math.round(mean(withArea.map((row) => row.area)))),
    priceCount: comparable.length,
    medPriceFmt: comparable.length ? formatPrice(Math.round(averagePrice), "ar") : "البيانات غير كافية",
    readyCount: apartmentsAr(readyNumber),
    under5: apartmentsAr(count((row) => row.price < 5e6)),
    from5to10: apartmentsAr(count((row) => row.price >= 5e6 && row.price < 10e6)),
    from10to15: apartmentsAr(count((row) => row.price >= 10e6 && row.price < 15e6)),
    over15: apartmentsAr(count((row) => row.price >= 15e6)),
    small: apartmentsAr(withArea.filter((row) => row.area < 100).length),
    mid: apartmentsAr(withArea.filter((row) => row.area >= 100 && row.area <= 150).length),
    large: apartmentsAr(withArea.filter((row) => row.area > 150).length),
    minDown: downs.length ? `${Math.min(...downs)}%` : "قيد التأكيد",
    maxYears: years.length ? yearsAr(Math.max(...years)) : "قيد التأكيد",
    dateText: lastUpdated ? formatDate(lastUpdated, "ar") : "مع آخر تحديث للمخزون",
  };
  const title = guide.title(s);
  const description = guide.description(s);
  const crumbs = [
    { name: "الرئيسية", path: "/" },
    { name: area.ar, path: `/ar/areas/${areaSlug}` },
    { name: "شقق للبيع", path: basePath },
  ];

  // Units: the cheapest apartment of each project first, then the next one, so the first
  // screen shows many projects instead of 12 units from the same compound.
  const byProject = new Map();
  for (const row of [...rows].sort((a, b) => a.price - b.price)) {
    const list = byProject.get(row.project.slug) || [];
    list.push(row);
    byProject.set(row.project.slug, list);
  }
  const filter = params.filter || "";
  if (!["", "ready", "installments"].includes(filter)) return null;
  const resultRows = rows.filter(({ unit }) => {
    if (filter === "ready") return unitDeliveryAr(unit) === "استلام فوري";
    if (filter === "installments") return Boolean(unitPlan(unit));
    return true;
  }).sort((a, b) => a.price - b.price || String(a.unit.id).localeCompare(String(b.unit.id)));
  const page = Number(params.page || 1);
  const pages = Math.max(1, Math.ceil(resultRows.length / 36));
  if (!Number.isSafeInteger(page) || page < 1 || page > pages) return null;
  function listPath(p, f) {
    const query = new URLSearchParams();
    if (f) query.set("filter", f);
    if (p > 1) query.set("page", String(p));
    return basePath + (query.size ? "?" + query.toString() : "");
  }
  const path = listPath(page, filter);
  const alternatePath = path.replace("/" + lang + "/", en ? "/ar/" : "/en/");
  // Search Console (Dec 2026): ?page=10, ?filter=ready… showed up in Google as pages of their own and
  // split the main page's strength for «شقق للبيع في التجمع». A filtered view points to the main page
  // (same list, narrowed); pages 2+ stay crawlable for their unit links but out of the index.
  const variant = filter
    ? { canonicalPath: basePath }
    : page > 1 ? { robots: "noindex,follow" } : {};
  const ordered = resultRows.slice((page - 1) * 36, page * 36);
  const nav = `<p>${en ? "Showing" : "تم عرض"} ${ordered.length ? (page - 1) * 36 + 1 : 0}–${Math.min(page * 36, resultRows.length)} ${en ? "of" : "من"} ${resultRows.length}</p><nav aria-label="${en ? "Pages" : "الصفحات"}">${Array.from({ length: pages }, (_, i) => `<a href="${escapeHtml(listPath(i + 1, filter))}#units"${i + 1 === page ? ' aria-current="page"' : ''}>${i + 1}</a>`).join(" · ")}</nav>`;
  const unitCard = ({ unit, project, area: sqmArea }) => {
    const href = unitPath({ ...unit, project_slug: project.slug });
    const label = `${apartmentLabelAr(unit)}${sqmArea ? ` ${fmtNum(sqmArea)} م²` : ""} في ${project.name}`;
    const delivery = unitDeliveryAr(unit);
    const down = percentValue(unit.down_payment_text);
    const yrs = yearsValue(unit.installments_text);
    const image = String(unit.image_url || "").split(",")[0].trim() || projectImage(project);
    const inquiry = unitInquiry(unit, project.slug);
    return `<article class="pcard"${delivery === "استلام فوري" ? " data-ready" : ""}>
<div class="pimg"><a href="${escapeHtml(href)}" tabindex="-1" aria-hidden="true"><img ${imgSrcAttrs(image, 400)} alt="${escapeHtml(`${label} — ${area.ar}`)}" loading="lazy" decoding="async" width="400" height="190"></a>${delivery ? `<span class="tag">${escapeHtml(delivery)}</span>` : ""}${logoBadge(projectLogo(project), 28)}</div>
<div class="pbody"><h3><a href="${escapeHtml(href)}">${escapeHtml(label)}</a></h3><p class="ploc">${escapeHtml(area.ar)} · ${escapeHtml(devDisplayName(project.developer, "ar"))}</p>
<p class="pprice">يبدأ من <b>${escapeHtml(fmtNum(unit.starting_price))}</b> ج.م${pricePerSqm(unit) ? ` · ${escapeHtml(fmtNum(Math.round(pricePerSqm(unit))))} ج.م/م²` : ""}</p>
<div class="pmeta">${down !== null && down > 0 ? `<span>مقدم ${escapeHtml(String(down))}%</span>` : ""}${yrs ? `<span>تقسيط ${escapeHtml(yearsAr(yrs))}</span>` : ""}<span><a href="/projects/${escapeHtml(project.slug)}">${escapeHtml(project.name)}</a></span></div>
<div class="pcta"><a class="go" href="${escapeHtml(href)}">التفاصيل والسعر</a><a class="w" href="${escapeHtml(inquiry)}" rel="noopener">واتساب</a></div></div></article>`;
  };

  // Price per m² per project, from the listed apartments only.
  if (en) {
    const metric = withArea.length ? fmtNum(Math.round(mean(withArea.map((r) => r.sqm)))) + " EGP/m²" : "insufficient data";
    const answer = `Average price per m² is ${metric}, based on ${withArea.length} priced apartments with a known area. Average apartment price is ${comparable.length ? "EGP " + fmtNum(Math.round(averagePrice)) : "unavailable"} across ${comparable.length} installment listings in Tycoons inventory. Latest inventory update: ${lastUpdated.slice(0, 10) || "unavailable"}.`;
    const question = `What is the average apartment price in ${area.en}?`;
    const title = `${area.en} apartments for sale and average prices`;
    const cards = ordered.map(({ unit, project, price, area }) => `<article class="pcard"><h2><a href="${escapeHtml(unitPath({ ...unit, project_slug: project.slug }))}">${escapeHtml(project.name)} · ${escapeHtml(unit.unit_type)}</a></h2><p>${area ? fmtNum(area) + " m² · " : ""}EGP ${fmtNum(price)}</p><p>Down payment: ${escapeHtml(unit.down_payment_text || "awaiting confirmation")} · Term: ${escapeHtml(unit.installments_text || "awaiting confirmation")}</p><a href="${escapeHtml(unitInquiry(unit, project.slug, lang))}">Ask about this unit</a></article>`).join("");
    return renderPage({ lang, path, alternatePath, ...variant, title, description: answer, body: `<main><h1>${title}</h1><h2>${question}</h2><p>${escapeHtml(answer)}</p>${areaSlug === "new-cairo" ? `<p><a href="/en/reports/${averageReport.slug}">Dated averages and methodology</a></p>` : `<p><a href="/methodology">Methodology</a></p>`}<nav><a href="${basePath}#units">All apartments</a> · <a href="${basePath}?filter=ready#units">Ready to move</a> · <a href="${basePath}?filter=installments#units">Installment plans</a></nav><section id="units">${cards}</section>${nav}</main>`, schemas: [{ "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } }] }] });
  }
  const projectRows = [...byProject.entries()].map(([slugValue, list]) => {
    const sqmValues = list.filter(({ unit }) => hasInstallmentPrice(unit)).map((row) => row.sqm).filter(Boolean);
    const projectDowns = list.map((row) => percentValue(row.unit.down_payment_text)).filter((value) => value !== null && value > 0);
    return {
      slug: slugValue, project: list[0].project, count: list.length, from: Math.min(...list.map((row) => row.price)),
      sqm: mean(sqmValues), down: projectDowns.length ? Math.min(...projectDowns) : null,
      ready: list.some((row) => unitDeliveryAr(row.unit) === "استلام فوري"),
    };
  }).filter((row) => row.sqm).sort((a, b) => a.sqm - b.sqm);
  const priceTable = `<div class="table"><table><thead><tr><th>المشروع</th><th>المطور</th><th>شقق متاحة</th><th>يبدأ من</th><th>متوسط سعر المتر</th><th>أقل مقدم</th></tr></thead><tbody>${projectRows.map((row) => `<tr><td><a href="/projects/${escapeHtml(row.slug)}">${escapeHtml(row.project.name)}</a>${row.ready ? " <small>(فيه استلام فوري)</small>" : ""}</td><td>${escapeHtml(devDisplayName(row.project.developer, "ar"))}</td><td>${escapeHtml(fmtNum(row.count))}</td><td>${escapeHtml(formatPrice(row.from, "ar"))}</td><td>${escapeHtml(fmtNum(Math.round(row.sqm)))} جنيه</td><td>${row.down !== null ? `${escapeHtml(String(row.down))}%` : "—"}</td></tr>`).join("")}</tbody></table></div><p class="note">سعر المتر = سعر البداية ÷ المساحة لكل شقة متاحة، والرقم في الجدول هو الوسيط لكل مشروع. أسعار بداية بالتقسيط وبتتأكد مع المطور وقت الطلب.</p>`;

  // Filter links (crawlable, no JavaScript): developers with apartments here, and jumps inside the page.
  const devCounts = new Map();
  for (const row of rows) {
    const key = developerKey(row.project.developer);
    const entry = devCounts.get(key) || { name: row.project.developer, count: 0 };
    entry.count += 1;
    devCounts.set(key, entry);
  }
  const devGroups = new Map(developerGroups(areaProjects).map((group) => [group.key, group.slug]));
  const devChips = [...devCounts.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 16)
    .map(([key, entry]) => `<a class="dchip" href="/ar/developers/${escapeHtml(devGroups.get(key) || slugify(entry.name))}">${escapeHtml(devDisplayName(entry.name, "ar"))} <span>${escapeHtml(apartmentsAr(entry.count))}</span></a>`).join("");
  const jumpChips = [
    [basePath + "#units", `الشقق المتاحة (${fmtNum(rows.length)})`], ["#price-per-sqm", "سعر المتر لكل مشروع"], ["#budget", "حسب الميزانية"],
    [listPath(1, "ready") + "#units", `استلام فوري (${fmtNum(readyNumber)})`], [listPath(1, "installments") + "#units", "شقق بالتقسيط"], ["#faq", "أسئلة شائعة"],
  ].map(([href, text]) => `<a class="dchip" href="${href}">${escapeHtml(text)}</a>`).join("");

  const sectionIds = { "أسعار الشقق حسب الميزانية": "budget", "استلام فوري ولا تحت الإنشاء؟": "ready", "أنظمة السداد والتقسيط": "installments" };
  const sections = guide.sections(s).map(([heading, paragraphs]) => `<section${sectionIds[heading] ? ` id="${sectionIds[heading]}"` : ""}><h2>${escapeHtml(heading)}</h2>${paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}</section>`);
  const faq = guide.faq(s);
  const stat = (value, labelText) => `<div><b>${escapeHtml(value)}</b><span>${escapeHtml(labelText)}</span></div>`;
  const place = guide.place || area.ar;
  // Links to the other areas' apartments pages (Dec 2026: one page per area with enough apartments).
  const otherApartmentLinks = [...APARTMENT_PAGE_AREAS].filter((slug) => slug !== areaSlug).map((slug) => apartmentsPageLinkAr(slug, "", " · ")).join("");
  const body = `<style>${directoryStyles()}.answer-box{margin:22px 0 0;padding:18px 20px;border-radius:16px;background:#fffaf1;border:1px solid var(--line);color:#14352a}.dhero .updated{margin:6px 0 0;color:#d8c9a8;font-size:14px}.dhero .updated a{color:#fff;font-weight:700}.jump{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0 6px}</style>
<section class="dhero"><div class="dwrap"><p class="crumbs">${crumbs.map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" ‹ ")}</p><span class="eyebrow">شقق للبيع</span>
<h1>${escapeHtml(guide.h1)}</h1><p class="lead">${escapeHtml(description)}</p>
${lastUpdated ? `<p class="updated">آخر تحديث للأسعار: <time datetime="${escapeHtml(lastUpdated.slice(0, 10))}">${escapeHtml(formatDate(lastUpdated, "ar"))}</time></p>` : ""}
${searchMount("ar", `مثال: شقة غرفتين في ${place} تحت 8 مليون ومقدم 5%`)}
<div class="stats">${stat(fmtNum(rows.length), "شقة متاحة")}${stat(fmtNum(projectIds.size), "مشروع")}${stat(s.minFmt, "أقل سعر ظاهر")}${stat(`${s.medSqmFmt} ج`, "متوسط سعر المتر")}</div></div></section>
<main class="dmain">
  <div class="prose"><p class="answer-box"><strong>الإجابة السريعة:</strong> ${escapeHtml(guide.answer(s))}</p></div>
  ${voiceBox()}
  <p><a href="/methodology">منهجية حساب متوسط سعر الشقة ومتوسط سعر المتر</a></p>
  <nav class="jump" aria-label="اختصارات الصفحة">${jumpChips}</nav>
  <div class="sh" id="units"><div><h2>شقق متاحة للبيع في ${escapeHtml(place)} الآن</h2><p>مرتبة من الأرخص للأغلى — اضغط على أي شقة تشوف تفاصيلها وخطة السداد</p></div></div>
  <div class="pgrid">${ordered.map(unitCard).join("")}</div>${nav}
  <div class="sh" id="price-per-sqm"><div><h2>سعر متر الشقق في كل مشروع في ${escapeHtml(place)}</h2><p>${escapeHtml(`${projectsAr(projectRows.length)} مرتبة من أقل سعر متر لأعلى سعر متر`)}</p></div></div>
  ${priceTable}
  <div class="sh" id="by-developer"><div><h2>شقق ${escapeHtml(place)} حسب المطور</h2></div></div><div class="dchips">${devChips}</div>
  <div class="prose">
  ${sections.join("\n  ")}
  <h2 id="faq">أسئلة شائعة عن شقق للبيع في ${escapeHtml(place)}</h2>${faq.map(([q, a]) => `<section><h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p></section>`).join("")}
  <h2>صفحات قريبة</h2><p>${areaSlug === "new-cairo" ? '<a href="/ar/reports/new-cairo-average-prices-2026-11-23">تقرير متوسط سعر الشقة والمتر</a> · <a href="/ar/reports/new-cairo-prices-2026">دليل أسعار الشقق في التجمع الخامس 2026 (سعر المتر لكل مشروع)</a> · ' : ""}<a href="/ar/areas/${escapeHtml(areaSlug)}">دليل مشاريع ${escapeHtml(area.ar)}</a> · ${otherApartmentLinks}<a href="/ar/price-index">مؤشر أسعار الشقق في مصر</a> · <a href="/guides/">كل الأدلة والمقالات</a></p>
  <p class="note">الأرقام مبنية على الشقق الظاهرة عندنا وليست تقييمًا للسوق بالكامل. السعر النهائي والتوافر بيتأكدوا مع المطور وقت الطلب.</p></div></main>
<div class="band"><div class="dwrap"><div><h2>عايز شقة في ${escapeHtml(place)} في حدود ميزانيتك؟</h2><p>ابعتلنا المساحة والميزانية والمنطقة، ونرشحلك أنسب 3 شقق بسعر المتر لكل واحدة.</p></div><a class="wa" href="https://wa.me/${WHATSAPP_NUMBER}" rel="noopener">${WA_ICON}<span>كلمنا على واتساب</span></a></div></div>`;
  return renderPage({
    ...variant,
    lang: "ar",
    title,
    description,
    path,
    alternatePath,
    body,
    image: projectImage(rows[0].project),
    schemas: [
      breadcrumbSchema(crumbs),
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: title,
        url: `${SITE_URL}${path}`,
        ...(lastUpdated ? { dateModified: lastUpdated } : {}),
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: ordered.length,
          itemListElement: ordered.map((row, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: `${apartmentLabelAr(row.unit)} في ${row.project.name}`,
            url: `${SITE_URL}${unitPath({ ...row.unit, project_slug: row.project.slug })}`,
          })),
        },
      },
      {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
      },
    ],
  });
}

// /ar/reports/<slug> (Nov 2026): dated price reports, frozen snapshots from _price-reports.cjs.
// The figures never change after publishing; a new month is a new report.
function renderAverageReport(lang) {
  const en = lang === "en";
  const r = averageReport;
  const path = `/${lang}/reports/${r.slug}`;
  const title = en ? "New Cairo average apartment prices, 23 November 2026" : "متوسط سعر الشقة والمتر في التجمع الخامس، ٢٣ نوفمبر ٢٠٢٦";
  const answer = en
    ? `Average price per m² was EGP ${fmtNum(r.sqm)} across ${r.sqmCount} apartments with a recorded area. Average apartment price was EGP ${fmtNum(r.average)} across ${r.count} listings. Both figures describe installment listings in Tycoons inventory on ${r.date}.`
    : `متوسط سعر المتر ${fmtNum(r.sqm)} جنيه على عينة من ${r.sqmCount} شقة بمساحة مسجلة. ومتوسط سعر الشقة ${fmtNum(r.average)} جنيه على عينة من ${r.count} عرض تقسيط في مخزون Tycoons بالتجمع الخامس والقاهرة الجديدة بتاريخ ${r.date}.`;
  const method = en ? "Each available apartment listing with a positive asking price and a recorded installment term counts once. Divide each price by its own area, then average those results. Listings with missing areas count toward the total-price average only. Quoted prices exclude unrecorded fees." : "الحساب بيشمل كل عرض شقة متاح بسعر موجب ومدة تقسيط مسجلة مرة واحدة. بنقسم سعر كل شقة على مساحتها، وبعدين نحسب المتوسط الحسابي للنواتج. الشقة اللي مساحتها ناقصة بتدخل في متوسط سعر الشقة فقط. الأرقام حسب السعر المسجل قبل أي رسوم إضافية غير مدرجة.";
  const pdf = `/reports/${r.slug}-${lang}.pdf`;
  const question = en ? "What was the average apartment price per m² in New Cairo?" : "كام متوسط سعر متر الشقق في التجمع الخامس؟";
  const table = r.projects.map(p => `<tr><th><a href="${en ? "/en" : ""}/projects/${escapeHtml(p.slug)}">${escapeHtml(p.name)}</a></th><td>${p.count}</td><td>${fmtNum(p.average)}</td><td>${p.sqmCount}</td><td>${p.sqm ? fmtNum(p.sqm) : "—"}</td></tr>`).join("");
  const body = `<main><h1>${title}</h1><time datetime="${r.date}">${r.date}</time><h2>${question}</h2><p>${answer}</p><h2>${en ? "Methodology" : "طريقة الحساب"}</h2><p>${method}</p><p><a href="${pdf}" download>${en ? "Download the dated report (PDF)" : "تنزيل التقرير المؤرخ PDF"}</a></p><div class="table"><table><thead><tr>${(en ? ["Project","Price sample","Average apartment price (EGP)","Area sample","Average price per m² (EGP)"] : ["المشروع","عينة السعر","متوسط سعر الشقة بالجنيه","عينة المساحة","متوسط سعر المتر بالجنيه"]).map(label => `<th>${label}</th>`).join("")}</tr></thead><tbody>${table}</tbody></table></div><p><a href="/${lang}/areas/new-cairo/apartments-for-sale">${en ? "View current apartments and prices" : "شوف الشقق المتاحة والأسعار الحالية"}</a> · <a href="/${lang}/reports/new-cairo-prices-2026">${en ? "Historical median report, 17 November" : "التقرير التاريخي بالوسيط، ١٧ نوفمبر"}</a></p></main>`;
  return renderPage({ lang, title, description: answer, path, alternatePath: `/${en ? "ar" : "en"}/reports/${r.slug}`, body, schemas: [
    { "@type": "Report", headline: title, description: answer, datePublished: r.date, inLanguage: lang, publisher: { "@id": SITE_URL + "/#organization" } },
    { "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } }] },
  ] });
}

function renderPriceReport(slug, lang = "ar") {
  if (slug === averageReport.slug) return renderAverageReport(lang);
  const report = PRICE_REPORTS[slug];
  if (!report) return null;
  if (lang === "en") {
    const title = "Historical New Cairo apartment prices, November 2026";
    const answer = `In the Tycoons snapshot of ${report.snapshotDate}, the median price per m² was EGP ${fmtNum(report.apartments.ppm)}. The middle 80% ranged from EGP ${fmtNum(report.apartments.p10)} to ${fmtNum(report.apartments.p90)} per m². This publication used medians.`;
    const rows = report.projects.map(([name, slug, , count, sqm]) => `<tr><th><a href="/en/projects/${escapeHtml(slug)}">${escapeHtml(name)}</a></th><td>${count}</td><td>${fmtNum(sqm)}</td></tr>`).join("");
    return renderPage({ lang, title, description: answer, path: "/en/reports/" + slug, alternatePath: "/ar/reports/" + slug, body: `<main><h1>${title}</h1><p>${answer}</p><p><a href="/en/reports/${averageReport.slug}">Average prices on 23 November 2026</a> · <a href="${report.pdf}">Original Arabic report (PDF)</a></p><div class="table"><table><thead><tr><th>Project</th><th>Listings</th><th>Median EGP/m²</th></tr></thead><tbody>${rows}</tbody></table></div></main>`, schemas: [{ "@type": "Report", headline: title, datePublished: report.published, inLanguage: "en" }] });
  }
  const path = `/ar/reports/${report.slug}`;
  const crumbs = [
    { name: "الرئيسية", path: "/" },
    { name: "القاهرة الجديدة والتجمع", path: "/ar/areas/new-cairo" },
    { name: "دليل أسعار التجمع 2026", path },
  ];
  const a = report.apartments;
  const num = (value) => escapeHtml(fmtNum(value));
  const million = (value) => `${escapeHtml(String(value))} مليون`;
  const thousand = (value) => `${escapeHtml(String(Math.round(value / 1000)))} ألف`;
  const bars = (rows, max, highlight, sub) => `<div class="rbars">${rows.map((row) => `<div class="rbar"><div class="rl">${escapeHtml(row[0])}${sub ? `<small>${sub(row)}</small>` : ""}</div><div class="rt"><i${row[0] === highlight ? ' class="hl"' : ""} style="width:${Math.max(1.5, (row[1] / max) * 100).toFixed(1)}%"></i></div><b>${num(row[1])}</b></div>`).join("")}</div>`;
  const typeRows = report.types.map(([label, listings, projects, ppm, area, price]) => [label, ppm, listings, projects, area, price]);
  const areaRows = report.areas.map(([label, areaSlugValue, projects, listings, ppm, low, high]) => [label, ppm, areaSlugValue, projects, listings, low, high]);
  const projectTable = (rows, withNote) => `<div class="table"><table><thead><tr><th>المشروع</th><th>المطور</th><th>سعر متر الشقة</th><th>يبدأ من</th><th>أصغر مساحة</th><th>نماذج</th></tr></thead><tbody>${rows.map(([name, projectSlug, developer, listings, ppm, from, minArea]) => `<tr><td><a href="/projects/${escapeHtml(projectSlug)}">${escapeHtml(name)}</a>${withNote && listings === 1 ? " *" : ""}</td><td>${escapeHtml(developer)}</td><td>${num(ppm)} جنيه</td><td>${million(from)} جنيه</td><td>${escapeHtml(String(minArea))} م²</td><td>${num(listings)}</td></tr>`).join("")}</tbody></table></div>`;
  const stat = (value, labelText) => `<div><b>${escapeHtml(value)}</b><span>${escapeHtml(labelText)}</span></div>`;
  const published = report.published;
  const body = `<style>${directoryStyles()}.answer-box{margin:22px 0 0;padding:18px 20px;border-radius:16px;background:#fffaf1;border:1px solid var(--line);color:#14352a}.dhero .updated{margin:6px 0 0;color:#d8c9a8;font-size:14px}.dl-pdf{display:inline-flex;gap:8px;align-items:center;margin-top:16px;padding:12px 22px;border-radius:999px;background:#c49b5f;color:#14352a;font-weight:800}.rbars{margin:18px 0 8px}.rbar{display:grid;grid-template-columns:minmax(150px,230px) 1fr 90px;gap:12px;align-items:center;margin-bottom:10px}.rbar .rl{font-weight:700;line-height:1.4}.rbar small{display:block;font-weight:400;color:var(--muted);font-size:12.5px}.rbar .rt{height:22px;background:#f1ece1;border-radius:6px;overflow:hidden}.rbar i{display:block;height:100%;background:#9fb3a8;border-radius:6px}.rbar i.hl{background:#14352a}.rbar b{color:#14352a;text-align:end}.rgrid{display:grid;grid-template-columns:1fr 1fr;gap:28px}@media(max-width:720px){.rgrid{grid-template-columns:1fr}.rbar{grid-template-columns:120px 1fr 60px}}.hl-list li{margin-bottom:8px}</style>
<section class="dhero"><div class="dwrap"><p class="crumbs">${crumbs.map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" ‹ ")}</p><span class="eyebrow">تقرير أسعار · نوفمبر 2026</span>
<h1>${escapeHtml(report.h1)}</h1><p class="lead">${escapeHtml(report.description)}</p>
<p class="updated">الأسعار بتاريخ: <time datetime="${escapeHtml(report.snapshotDate)}">${escapeHtml(arabicDate(report.snapshotDate))}</time> · ${escapeHtml(`${fmtNum(report.totals.listings)} نموذج وحدة سكنية في ${fmtNum(report.totals.projects)} مشروع`)}</p>
<a class="dl-pdf" href="${escapeHtml(report.pdf)}" download>نزّل الدليل PDF (8 صفحات)</a>
<div class="stats">${stat(`${fmtNum(a.ppm)} ج`, "سعر متر الشقة في النص")}${stat(`${Math.round(a.p10 / 1000)} لـ ${Math.round(a.p90 / 1000)} ألف`, "سعر المتر لـ 80% من الشقق")}${stat(`${a.medPrice} مليون`, `الشقة المتوسطة (${a.medArea} م²)`)}${stat(`${a.minPrice} مليون`, "أرخص شقة متاحة")}</div></div></section>
<main class="dmain"><div class="prose">
  <p><a href="/ar/reports/${averageReport.slug}">تقرير ٢٣ نوفمبر بمتوسط سعر الشقة ومتوسط سعر المتر</a></p>
  <p class="answer-box"><strong>الإجابة السريعة:</strong> ${escapeHtml(report.answer)}</p>
  <h2>أهم 5 حاجات تعرفها قبل ما تشتري</h2>
  <ul class="hl-list">${report.highlights.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
  <h2 id="by-type">سعر المتر في التجمع لكل نوع وحدة</h2>
  <p>وسيط سعر المتر بالجنيه. تحت كل نوع عدد النماذج والمشاريع ووسيط المساحة والسعر.</p>
  ${bars(typeRows, 160000, "شقة", (row) => escapeHtml(`${row[2]} نموذج في ${row[3]} مشروع · ${row[4]} م² · ${row[5]} مليون`))}
  <h2 id="payment">أنظمة السداد في مشاريع التجمع</h2>
  <p>عدد المشاريع (${num(report.totals.projects)} مشروع)، وكل مشروع محسوب مرة واحدة بأقل مقدم وأطول تقسيط متاحين فيه.</p>
  <div class="rgrid"><div><h3>المقدم</h3>${bars(report.downPayment, 70, "لحد 5%")}</div><div><h3>سنين التقسيط</h3>${bars(report.years, 70, "10 سنين أو أكتر")}</div></div>
  <p><strong>يعني إيه الكلام ده للمشتري؟</strong> شقة متوسطة في التجمع بـ ${escapeHtml(String(a.medPrice))} مليون جنيه بمقدم 5% مقدمها حوالي 475 ألف جنيه، والباقي على 10 سنين بقسط سنوي حوالي 900 ألف جنيه، من غير فوايد أو دفعات استلام.</p>
  <h2 id="delivery">مواعيد التسليم</h2>
  <p>عدد المشاريع حسب أقرب ميعاد تسليم معلن فيها، محسوب من نوفمبر 2026.</p>
  ${bars(report.delivery, 45, "خلال سنتين")}
  <h2 id="areas">سعر متر الشقة في التجمع قدام المناطق التانية</h2>
  <div class="table"><table><thead><tr><th>المنطقة</th><th>سعر متر الشقة (الوسيط)</th><th>ربع المشاريع الأرخص لحد</th><th>ربع المشاريع الأغلى من</th><th>مشاريع</th><th>نماذج شقق</th></tr></thead><tbody>${areaRows.map(([label, ppm, areaSlugValue, projects, listings, low, high]) => `<tr><td><a href="/ar/areas/${escapeHtml(areaSlugValue)}">${escapeHtml(label)}</a></td><td>${num(ppm)} جنيه</td><td>${thousand(low)}</td><td>${thousand(high)}</td><td>${num(projects)}</td><td>${num(listings)}</td></tr>`).join("")}</tbody></table></div>
  <p class="note"><strong>ملاحظة مهمة:</strong> الأرقام دي محسوبة من المشاريع المتاحة عندنا في كل منطقة، وأغلبها لمطورين كبار. يعني بتعبّر عن المشاريع اللي بنتعامل معاها، مش عن كل السوق. في غرب القاهرة مثلًا فيه مشاريع أرخص لمطورين أصغر مش داخلة في الحسبة.</p>
</div>
  <div class="sh" id="projects"><div><h2>سعر متر الشقة في كل مشروع في التجمع الخامس</h2><p>${escapeHtml(`${fmtNum(report.projects.length)} مشروع مرتبة من الأرخص للأغلى. اضغط على اسم المشروع تشوف كل وحداته وأسعارها.`)}</p></div></div>
  ${projectTable(report.projects, true)}
  <p class="note">* المشروع ده محسوب من نموذج شقة واحد بس، فرقمه استرشادي.</p>
<div class="prose">
  <h2 id="branded">شقق فندقية بعلامة تجارية (Branded Residences)</h2>
  <p>الشقق دي بتتباع بخدمات فندقية وإدارة، فسعرها مش بيتقارن بالشقق العادية، وعشان كده مش داخلة في أي رقم فوق.</p>
</div>
  ${projectTable(report.branded, false)}
<div class="prose">
  <h2 id="methodology">المنهجية</h2>
  <ul>
    <li><strong>المصدر:</strong> قاعدة بيانات Tycoons Investments لأسعار المطورين، يوم ${escapeHtml(arabicDate(report.snapshotDate))}.</li>
    <li><strong>اللي داخل:</strong> الوحدات السكنية المتاحة للبيع في التجمع الخامس والقاهرة الجديدة، اللي ليها سعر ومساحة معلنين.</li>
    <li><strong>اللي برا:</strong> الوحدات التجاري والإداري والطبي، والوحدات المتباعة، ومشاريع الشروق وهليوبوليس الجديدة اللي جنبها (${escapeHtml(report.excludedShorouk.join("، "))})، والشقق الفندقية.</li>
    <li><strong>النماذج:</strong> لكل مشروع بنسجّل نموذج واحد لكل نوع ومساحة معروضة، فالأعداد هنا عدد نماذج أو مشاريع، مش عدد الوحدات اللي هتتبني.</li>
    <li><strong>الحسبة:</strong> سعر المتر = سعر البداية ÷ المساحة، والرقم المعروض هو الوسيط، يعني الرقم اللي في النص بعد ما نرتب الأسعار.</li>
    <li>الأسعار دي أسعار بداية من المطورين وبتتغير بسرعة، فراجع السعر الحالي قبل أي قرار. <a href="/methodology">اقرأ منهجية البيانات الكاملة</a>.</li>
  </ul>
  <h2 id="faq">أسئلة شائعة عن أسعار الشقق في التجمع الخامس</h2>${report.faq.map(([q, answer]) => `<section><h3>${escapeHtml(q)}</h3><p>${escapeHtml(answer)}</p></section>`).join("")}
  <h2>صفحات قريبة</h2><p><a href="/ar/areas/new-cairo/apartments-for-sale">شقق للبيع في التجمع الخامس بأسعار النهارده</a> · <a href="/ar/areas/new-cairo">دليل مشاريع القاهرة الجديدة والتجمع</a> · <a href="/guides/">كل الأدلة والمقالات</a></p>
</div></main>
<div class="band"><div class="dwrap"><div><h2>عايز سعر النهارده لوحدة معينة في التجمع؟</h2><p>فريق Tycoons Investments في التجمع الخامس بيقارنلك بين المشاريع وأنظمة السداد.</p></div><a class="wa" href="https://wa.me/${WHATSAPP_NUMBER}" rel="noopener">${WA_ICON}<span>كلمنا على واتساب</span></a></div></div>`;
  const pageUrl = `${SITE_URL}${path}`;
  return renderPage({
    lang: "ar",
    title: report.title,
    description: report.description,
    path,
    alternatePath: "/en/reports/" + slug,
    body,
    image: `${SITE_URL}/images/logo.png`,
    schemas: [
      breadcrumbSchema(crumbs),
      {
        "@context": "https://schema.org",
        "@type": "Report",
        headline: report.h1,
        description: report.description,
        inLanguage: "ar-EG",
        datePublished: published,
        dateModified: published,
        author: { "@id": `${SITE_URL}/#organization` },
        publisher: { "@id": `${SITE_URL}/#organization` },
        mainEntityOfPage: { "@type": "WebPage", "@id": pageUrl },
        about: { "@type": "Place", name: "القاهرة الجديدة والتجمع الخامس", address: { "@type": "PostalAddress", addressLocality: "New Cairo", addressRegion: "Cairo", addressCountry: "EG" } },
      },
      {
        "@context": "https://schema.org",
        "@type": "Dataset",
        name: "أسعار الشقق في التجمع الخامس والقاهرة الجديدة: نوفمبر 2026",
        description: `سعر المتر لكل مشروع ونوع وحدة، وأنظمة السداد ومواعيد التسليم، من ${report.totals.listings} نموذج وحدة سكنية في ${report.totals.projects} مشروع في التجمع الخامس والقاهرة الجديدة.`,
        url: pageUrl,
        creator: { "@id": `${SITE_URL}/#organization` },
        temporalCoverage: report.snapshotDate,
        spatialCoverage: { "@type": "Place", name: "New Cairo, Egypt" },
        isAccessibleForFree: true,
        distribution: [{ "@type": "DataDownload", encodingFormat: "application/pdf", contentUrl: `${SITE_URL}${report.pdf}` }],
      },
      {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: report.faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
      },
    ],
  });
}

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
function arabicDate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return y && m && d ? `${d} ${AR_MONTHS[m - 1]} ${y}` : String(iso);
}

function guideUsesLive(slug, lang = "ar") {
  const guide = lang !== "en" ? GUIDES[slug] : ENGLISH_GUIDES[slug];
  return Boolean(guide && JSON.stringify([guide.sections, guide.faq]).includes("{{"));
}

function renderGuide(slug, lang = "ar", liveProjects = null) {
  const ar = lang !== "en";
  const rawGuide = ar ? GUIDES[slug] : ENGLISH_GUIDES[slug];
  if (!rawGuide) return null;
  // Area figures in a guide ({{area:..}}, {{cheaper:..}}, {{live:date}}) come from the live inventory.
  // A sentence whose figure can't be computed (or when the inventory is unavailable) is dropped,
  // never printed with a stale or empty number.
  const guideLang = ar ? "ar" : "en";
  const haveLive = Array.isArray(liveProjects) && liveProjects.length > 0;
  const liveUpdated = haveLive ? computeLive(liveProjects).updated : "";
  const byArea = (areaSlug) => (haveLive ? liveProjects.filter((project) => hasAvailableUnits(project) && areaFor(projectLocation(project)).slug === areaSlug) : []);
  const fillGuide = (text) => {
    const raw = String(text);
    if (!raw.includes("{{")) return raw;
    if (!haveLive) return null;
    const dated = raw.replace(/\{\{live:date\}\}/g, liveDate(liveUpdated, guideLang) || "");
    const tokens = dated.match(/\{\{(?:area|cheaper):[^}]+\}\}/g) || [];
    if (tokens.some((token) => !fillAreaTokens(token, byArea, guideLang))) return null;
    const out = fillAreaTokens(dated, byArea, guideLang);
    return /\{\{|\(\s*آخر تحديث\s*\)/.test(out) ? null : out;
  };
  const guide = {
    ...rawGuide,
    sections: rawGuide.sections.map(([title, text]) => [title, (Array.isArray(text) ? text : [text]).map(fillGuide).filter((item) => item !== null)]),
    faq: (Array.isArray(rawGuide.faq) ? rawGuide.faq : []).map(([q, a]) => [q, fillGuide(a)]).filter(([, a]) => a !== null),
  };
  const path = ar ? `/guides/${slug}/` : `/en/guides/${slug}/`;
  const alternatePath = ar && ENGLISH_GUIDES[slug]
    ? `/en/guides/${slug}/`
    : (!ar && GUIDES[slug] ? `/guides/${slug}/` : undefined);
  const guideIndex = ar ? "/guides/" : "/en/guides/";
  const modified = guide.modified || "2026-07-26";
  const paragraphs = (text) => (Array.isArray(text) ? text : [text]).map((item) => `<p>${escapeHtml(item)}</p>`).join("");
  const faq = Array.isArray(guide.faq) ? guide.faq : [];
  const body = `<main class="guide"><p class="crumbs"><a href="/">${ar ? "الرئيسية" : "Home"}</a> / <a href="${guideIndex}">${ar ? "الأدلة" : "Guides"}</a> / ${escapeHtml(guide.title)}</p>
  <section class="hero"><span class="eyebrow">${ar ? "دليل قرار عقاري · راجعه فريق Tycoons" : "Property decision guide · reviewed by Tycoons"}</span><h1>${escapeHtml(guide.title)}</h1><p class="lead">${escapeHtml(guide.description)}</p><div class="answer">${escapeHtml(guide.summary)}</div><p class="updated">${ar ? `آخر مراجعة: ${arabicDate(modified)}` : `Last reviewed: ${modified}`}</p>${guideBylineHtml(ar)}</section>
  ${linkTextMentions(guide.sections.map(([title, text]) => `<section><h2>${escapeHtml(title)}</h2>${paragraphs(text)}</section>`).join(""), lang, path)}
  ${faq.length ? `<section><h2>${ar ? "أسئلة شائعة" : "Frequently asked questions"}</h2>${faq.map(([q, a]) => `<h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p>`).join("")}</section>` : ""}
  ${(() => { const others = Object.entries(ar ? GUIDES : ENGLISH_GUIDES).filter(([other]) => other !== slug); return others.length ? `<section><h2>${ar ? "أدلة تانية تفيدك" : "More buyer guides"}</h2><ul>${others.map(([other, item]) => `<li><a href="${ar ? "" : "/en"}/guides/${other}/">${escapeHtml(item.title)}</a></li>`).join("")}</ul></section>` : ""; })()}
  <section><h2>${ar ? "ملاحظة مهمة" : "Important note"}</h2><p>${ar ? "المحتوى تعليمي وليس استشارة قانونية أو مالية. الأسعار والتوفر والعوائد تتغير، ويفضل مراجعة العقد مع محامٍ مستقل وإعادة تأكيد البيانات وقت القرار." : "This content is educational, not legal or financial advice. Prices, availability and returns change; reconfirm the data and have an independent lawyer review the contract before deciding."}</p><p><a href="/methodology">${ar ? "اقرأ منهجية البيانات والحسابات" : "Read our data and calculation methodology"}</a></p></section></main>`;
  return renderPage({
    lang,
    title: guide.seo_title || `${guide.title} | Tycoons Investments`,
    description: guide.description,
    path,
    alternatePath,
    body,
    schemas: [
      breadcrumbSchema([
        { name: ar ? "الرئيسية" : "Home", path: "/" },
        { name: ar ? "الأدلة" : "Guides", path: guideIndex },
        { name: guide.title, path },
      ]),
      {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: guide.title,
        description: guide.description,
        datePublished: ar ? "2026-07-26" : "2026-10-30",
        dateModified: modified,
        inLanguage: ar ? "ar-EG" : "en",
        image: `${SITE_URL}/images/hero.webp`,
        author: guideAuthorSchema(),
        publisher: {
          "@type": "Organization",
          "@id": `${SITE_URL}/#organization`,
          name: "Tycoons Investments",
          url: SITE_URL,
          logo: { "@type": "ImageObject", url: `${SITE_URL}/images/logo.png`, width: 512, height: 512 },
        },
        // reviewedBy belongs to WebPage, not Article (Rich Results / schema.org validator flag it on Article).
        mainEntityOfPage: { "@type": "WebPage", "@id": `${SITE_URL}${path}`, reviewedBy: { "@id": `${SITE_URL}/#organization` } },
      },
      ...(faq.length ? [{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
      }] : []),
    ],
  });
}

// The stored body keeps the exact reviewed fact lines (the review contract binds
// unit, value and source date). Visitors get the same facts without internal
// review wording, with readable prices.
function publicEditorialMarkdown(markdown, ar) {
  const money = (value) => String(value).replace(/(\d{4,})\s*EGP/g, (_, digits) => `${Number(digits).toLocaleString("en-US")} ${ar ? "جنيه" : "EGP"}`);
  return String(markdown || "").split("\n").map((line) => {
    let next = line;
    if (/^##\s+حقائق تجارية موثقة للمراجعة\s*$/.test(next)) return "## الأسعار وخطط السداد (تُؤكَّد وقت الطلب)";
    if (/^##\s+Sourced commercial facts for review\s*$/i.test(next)) return "## Prices and payment terms (reconfirmed on request)";
    next = next
      .replace(/\s—\s(?:الحالة في بيانات المصدر|source status):\s*available\s(?=—)/, " ")
      .replace(/\s—\s(?:يجب التحقق منه قبل النشر|must be verified before publication)\.?\s*$/, "")
      .replace(/(?:تاريخ المصدر):\s*(\d{4}-\d{2}-\d{2})\.?/, "آخر تحديث: $1")
      .replace(/(?:source updated):\s*(\d{4}-\d{2}-\d{2})\.?/, "last updated: $1");
    return /^-\s/.test(next) ? money(next) : next;
  }).join("\n");
}

// The newest Arabic guide of a project with units is shown in full on the project page, and its
// /guides/ URL 301s there (scripts/generate-data-pages.cjs). Links to it go to the project page
// directly instead of through the redirect. projectIdsWithUnits: Set of project ids with units.
function embeddedGuidePaths(articles, projects, projectIdsWithUnits, lang = "ar") {
  const paths = new Map();
  const byId = new Map((Array.isArray(projects) ? projects : []).filter((project) => project && project.id).map((project) => [String(project.id), project]));
  const newest = new Map();
  for (const article of Array.isArray(articles) ? articles : []) {
    if (!article || !article.project_id || !article.slug || (article.language || "ar") !== lang) continue;
    const key = String(article.project_id);
    const owner = byId.get(key);
    if (owner?.slug && isProjectGuideArticle(article)) paths.set(article.slug, `${lang === "en" ? "/en" : ""}/projects/${owner.slug}`);
    const current = newest.get(key);
    if (!current || String(article.published_at || "") > String(current.published_at || "")) newest.set(key, article);
  }
  for (const [projectId, article] of newest) {
    const project = byId.get(projectId);
    const slug = String(project?.slug || "").trim();
    if (!slug) continue;
    // A writing-tool guide is the project page itself, with or without units.
    if (isProjectGuideArticle(article)) { paths.set(article.slug, `${lang === "en" ? "/en" : ""}/projects/${slug}`); continue; }
    if (hasOwnWrittenGuide(project, lang)) continue;
    if (projectIdsWithUnits && !projectIdsWithUnits.has(projectId)) continue;
    paths.set(article.slug, `${lang === "en" ? "/en" : ""}/projects/${slug}`);
  }
  return paths;
}

// Arabic search name of a project for headings and link text ("كمبوند بلوم فيلدز المستقبل سيتي"),
// from the reviewed names in src/content/project-names-ar.json; "" when none is written.
function arabicProjectName(slug) {
  const entry = PROJECT_NAMES_AR[String(slug || "")];
  if (!entry) return "";
  const { tidyArabicName } = require("./_unit-labels.cjs");
  const fromTitle = String(entry.title || "").split(/\s+20\d\d|\s+—\s+/)[0].trim();
  if (fromTitle) return tidyArabicName(fromTitle);
  return tidyArabicName(String(entry.h1 || "").split(/\s+—\s+/)[0].trim());
}

function editorialGuidePath(article) {
  return article.language === "en" ? `/en/guides/${article.slug}/` : `/guides/${article.slug}/`;
}

// /guides/ and /en/guides/: one hub linking every buyer guide and published article,
// so guides are no longer orphans and crawlers have a single entry point.
function renderGuidesIndex(lang = "ar", articles = [], projects = [], projectIdsWithUnits = null) {
  const ar = lang !== "en";
  const path = ar ? "/guides/" : "/en/guides/";
  const alternatePath = ar ? "/en/guides/" : "/guides/";
  const staticGuides = Object.entries(ar ? GUIDES : ENGLISH_GUIDES).map(([slug, guide]) => ({
    title: guide.title, description: guide.description, href: ar ? `/guides/${slug}/` : `/en/guides/${slug}/`,
  }));
  const guidePaths = embeddedGuidePaths(articles, projects, projectIdsWithUnits, lang);
  const published = (Array.isArray(articles) ? articles : [])
    .filter((article) => article && article.slug && article.title && (ar ? article.language !== "en" : article.language === "en"))
    .map((article) => ({ title: article.title, description: article.excerpt || "", href: (projectIdsWithUnits && guidePaths.get(article.slug)) || editorialGuidePath(article), projectId: article.project_id || null }));
  const items = [...staticGuides, ...published];
  // Project guides grouped by the project's area, so the page has real sections (H2s) and
  // readers (and crawlers) see which guides belong to which market.
  const projectLocation = new Map((Array.isArray(projects) ? projects : []).map((project) => [String(project.id), project.location]));
  const groups = new Map();
  for (const item of published) {
    const location = item.projectId ? projectLocation.get(String(item.projectId)) : null;
    const area = location ? areaFor(location) : null;
    const key = area ? (ar ? `أدلة مشاريع ${area.ar}` : `${area.en} project guides`) : (ar ? "أدلة تانية" : "More guides");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const sortedGroups = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  const title = ar ? `أدلة شراء العقارات في مصر 2026 — ${items.length} دليل | Tycoons` : `Egypt Property Buying Guides 2026 — ${items.length} guides | Tycoons`;
  const description = ar
    ? "كل أدلة Tycoons لشراء عقار في مصر: الأسعار، خطط السداد، الشراء تحت الإنشاء، ودليل لكل مشروع عن موقعه ووحداته ولمين يناسب."
    : "All Tycoons guides to buying property in Egypt: prices, payment plans, off-plan buying, and project guides on location, units and who each project suits.";
  const crumbs = [
    { name: ar ? "الرئيسية" : "Home", path: "/" },
    { name: ar ? "الأدلة" : "Guides", path },
  ];
  const listItems = (list) => list.map((item) => `<li style="margin:0 0 14px"><a href="${escapeHtml(item.href)}"><strong>${escapeHtml(item.title)}</strong></a>${item.description ? `<br><span class="note">${escapeHtml(item.description)}</span>` : ""}</li>`).join("");
  const section = (heading, list) => list.length ? `<section><h2>${escapeHtml(heading)}</h2><ul style="list-style:none;padding:0;margin-top:16px">${listItems(list)}</ul></section>` : "";
  const list = [
    section(ar ? "أدلة عامة قبل الشراء" : "Before you buy", staticGuides),
    ...sortedGroups.map(([heading, guides]) => section(heading, guides)),
  ].join("");
  const body = `<main><p class="crumbs">${crumbs.map((item) => `<a href="${item.path}">${escapeHtml(item.name)}</a>`).join(" / ")}</p><section class="hero"><span class="eyebrow">Tycoons Investments</span><h1>${ar ? "أدلة شراء العقارات في مصر" : "Egypt property buying guides"}</h1><p class="lead">${escapeHtml(description)}</p></section>${list}</main>`;
  return renderPage({
    lang,
    title,
    description,
    path,
    alternatePath,
    body,
    schemas: [
      breadcrumbSchema(crumbs),
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: title,
        url: `${SITE_URL}${path}`,
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: items.length,
          itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.title, url: `${SITE_URL}${item.href}` })),
        },
      },
    ],
  });
}

// `translation` is the published counterpart in the other language (same
// translation_key), or null. Only then are hreflang alternates emitted.
// `extras.project` is the article's public project row ({name, slug, developer,
// location, image_url}); `extras.related` other published guides about it.
// Live prices of our available units for the guide's project, rendered at request time from
// the inventory (never from the article text), so a guide's prices are always current.
function guideUnitsTableHtml(units, project, lang) {
  const ar = lang !== "en";
  const rows = (Array.isArray(units) ? units : [])
    .filter((unit) => project && String(unit.project_id) === String(project.id) && numberValue(unit.starting_price) > 0)
    .sort((a, b) => numberValue(a.starting_price) - numberValue(b.starting_price))
    .slice(0, 20);
  if (!rows.length) return "";
  const updated = rows.map((unit) => String(unit.last_updated_at || "")).filter(Boolean).sort().pop();
  const projectPath = ar ? `/projects/${project.slug}` : `/en/projects/${project.slug}`;
  return `<section aria-labelledby="guide-prices"><h2 id="guide-prices">${ar ? `أسعار ${escapeHtml(project.name)} المتاحة دلوقتي` : `${escapeHtml(project.name)} prices available now`}</h2><div class="table"><table><thead><tr><th>${ar ? "النوع" : "Type"}</th><th>${ar ? "الغرف / المساحة" : "Beds / area"}</th><th>${ar ? "السعر" : "Price"}</th><th>${ar ? "سعر المتر" : "Per m²"}</th><th>${ar ? "المقدم" : "Down payment"}</th><th>${ar ? "التقسيط" : "Installments"}</th><th>${ar ? "الاستلام" : "Delivery"}</th></tr></thead><tbody>
  ${rows.map((unit) => `<tr><td><a href="${escapeHtml(unitPath({ ...unit, project_slug: project.slug }))}">${escapeHtml(clean(unit.unit_type))}</a></td><td>${isCommercialUnit(unit) ? "" : escapeHtml(clean(unit.bedrooms_text, ""))}${unit.area_sqm ? ` · ${escapeHtml(unit.area_sqm)} m²` : ""}</td><td>${escapeHtml(formatPrice(unit.starting_price, lang))}</td><td>${pricePerSqm(unit) ? escapeHtml(new Intl.NumberFormat("en-EG").format(Math.round(pricePerSqm(unit)))) : "—"}</td><td>${escapeHtml(payText(unit.down_payment_text, lang))}</td><td>${escapeHtml(payText(unit.installments_text, lang))}</td><td>${escapeHtml(payText(unit.delivery_text, lang))}</td></tr>`).join("")}
  </tbody></table></div><p class="note">${ar ? `الأسعار من وحدات Tycoons المتاحة${updated ? `، آخر تحديث ${escapeHtml(formatDate(updated, lang))}` : ""}، وبتتأكد مع المطور وقت الطلب.` : `Prices from Tycoons' available units${updated ? `, last updated ${escapeHtml(formatDate(updated, lang))}` : ""}; reconfirmed with the developer on request.`} <a href="${escapeHtml(projectPath)}#units">${ar ? "كل الوحدات" : "All units"}</a></p></section>`;
}

function editorialArticleView(article, translation = null, extras = {}) {
  if (!article || article.status !== "published" || !article.published_at || !article.reviewed_at) return null;
  const project = extras.project && extras.project.slug && extras.project.name ? extras.project : null;
  const related = (Array.isArray(extras.related) ? extras.related : []).filter((item) => item && item.slug && item.title && item.slug !== article.slug).slice(0, 8);
  const lang = article.language === "en" ? "en" : "ar";
  const ar = lang === "ar";
  const path = editorialGuidePath(article);
  const pair = translation && translation.status === "published" && translation.slug && translation.language !== article.language
    && article.translation_key && translation.translation_key === article.translation_key ? translation : null;
  const reviewedDate = new Date(article.reviewed_at).toISOString().slice(0, 10);
  const takeaways = (Array.isArray(article.key_takeaways) ? article.key_takeaways : []).map((item) => String(item || "").trim()).filter(Boolean).slice(0, 6);
  const faq = (Array.isArray(article.faq) ? article.faq : [])
    .map((item) => [String(item?.question || "").trim(), String(item?.answer || "").trim()])
    .filter(([question, answer]) => question && answer).slice(0, 10);
  // Only a real image file may become og:image / Article.image (never a page URL).
  const image = /^https:\/\/[^\s"'<>?#]+\.(?:jpe?g|png|webp|avif|gif)(?:\?[^\s"'<>]*)?$/i.test(String(article.hero_image_url || "")) ? String(article.hero_image_url) : "";
  const takeawaysHtml = takeaways.length
    ? `<div class="answer" id="key-takeaways"><h2>${ar ? "الخلاصة" : "Key takeaways"}</h2><ul>${takeaways.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></div>`
    : "";
  const webSources = (Array.isArray(article.source_refs) ? article.source_refs : [])
    .filter((ref) => ref?.type === "web" && /^https:\/\/[^\s"'<>]+$/.test(String(ref.url || "")) && String(ref.label || "").trim())
    .slice(0, 12);
  const webSourcesHtml = webSources.length
    ? `<section aria-labelledby="guide-sources"><h2 id="guide-sources">${ar ? "المصادر" : "Sources"}</h2><ul>${webSources.map((ref) => `<li>${escapeHtml(String(ref.label).slice(0, 160))}</li>`).join("")}</ul></section>`
    : "";
  const faqHtml = faq.length
    ? `<section aria-labelledby="guide-faq"><h2 id="guide-faq">${ar ? "أسئلة شائعة" : "Frequently asked questions"}</h2>${faq.map(([question, answer]) => `<h3>${escapeHtml(question)}</h3><p>${escapeHtml(answer)}</p>`).join("")}</section>`
    : "";
  const area = areaFor(project?.location || article.area_name || "");
  const projectPath = project ? (ar ? `/projects/${project.slug}` : `/en/projects/${project.slug}`) : "";
  const crumbs = [
    { name: ar ? "الرئيسية" : "Home", path: "/" },
    ...(area.indexable ? [{ name: ar ? area.ar : area.en, path: `/${lang}/areas/${area.slug}` }] : []),
    ...(project ? [{ name: project.name, path: projectPath }] : []),
    { name: article.title, path },
  ];
  const message = encodeURIComponent(`${ar ? "السلام عليكم Tycoons، قريت مقال" : "Hello Tycoons, I read"}: ${article.title}\n${SITE_URL}${path}`);
  const projectCard = project
    ? `<section class="answer" aria-label="${ar ? "المشروع" : "Project"}"><p><strong>${ar ? "المقال ده عن" : "This guide is about"}:</strong> <a href="${escapeHtml(projectPath)}">${escapeHtml(project.name)}</a> — ${escapeHtml(project.developer || "")}${area.indexable ? ` · ${escapeHtml(ar ? area.ar : area.en)}` : ""}</p><p><a class="cta" href="${escapeHtml(projectPath)}">${ar ? "شوف الوحدات المتاحة" : "See available units"}</a> <a class="cta" href="https://wa.me/${WHATSAPP_NUMBER}?text=${message}">${ar ? "اسأل على واتساب" : "Ask on WhatsApp"}</a></p></section>`
    : "";
  const relatedHtml = related.length && project
    ? `<section aria-labelledby="guide-related"><h2 id="guide-related">${ar ? `أسئلة تانية عن ${escapeHtml(project.name)}` : `More questions about ${escapeHtml(project.name)}`}</h2><ul>${related.map((item) => `<li><a href="${escapeHtml(editorialGuidePath(item))}">${escapeHtml(item.title)}</a></li>`).join("")}</ul></section>`
    : "";
  const floating = `<a href="https://wa.me/${WHATSAPP_NUMBER}?text=${message}" aria-label="${ar ? "تواصل على واتساب" : "WhatsApp"}" style="position:fixed;bottom:20px;left:20px;z-index:40;background:#1faa59;color:#fff;border-radius:999px;padding:14px 20px;font-weight:700;box-shadow:0 8px 24px rgba(0,0,0,.2)">${ar ? "واتساب" : "WhatsApp"}</a>`;
  const body = `<main class="guide"><p class="crumbs">${crumbs.slice(0, -1).map((item) => `<a href="${escapeHtml(item.path)}">${escapeHtml(item.name)}</a>`).join(" / ")} / ${escapeHtml(article.title)}</p>
  <section class="hero"><span class="eyebrow">${ar ? "دليل مستقل تمت مراجعته قبل النشر" : "Independent guide reviewed before publication"}</span><h1>${escapeHtml(article.title)}</h1><p class="lead">${escapeHtml(article.excerpt)}</p>${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(article.title)}" width="1200" height="630" loading="eager" style="width:100%;height:auto;border-radius:16px;margin-top:12px">` : ""}<p class="updated">${ar ? "تاريخ المراجعة" : "Reviewed"}: ${escapeHtml(reviewedDate)}</p>${guideBylineHtml(ar)}</section>
  ${projectCard}
  ${takeawaysHtml}
  ${priceDateNoteHtml({ markdown: article.body_markdown, reviewedAt: article.reviewed_at, ar, unitsHref: project ? `${projectPath}#units` : "" })}
  <article>${renderSafeMarkdown(publicEditorialMarkdown(article.body_markdown, ar), { liveUnitIds: extras.liveUnitIds, unitPaths: extras.unitPaths })}</article>
  ${guideUnitsTableHtml(extras.units, project, lang)}
  ${ar && project ? apartmentsPageLinkAr(areaFor(projectLocation(project)).slug, '<p class="related-apartments">قارن كمان بكل ', ' وسعر المتر لكل مشروع.</p>') : ""}
  ${faqHtml}
  ${relatedHtml}
  ${webSourcesHtml}
  <section><h2>${ar ? "ملاحظة مهمة" : "Important note"}</h2><p>${ar ? "المعلومات تعليمية وتتغير بمرور الوقت. أعد تأكيد أي تفاصيل تجارية قبل اتخاذ قرار." : "This is educational content. Reconfirm time-sensitive commercial details before deciding."}</p></section></main>${floating}`;
  const keyword = String(article.focus_keyword || "").trim();
  // The newest guide about a project is shown in full on the project page, which is
  // then its canonical URL (one strong page instead of two copies of the same text).
  const newest = Array.isArray(extras.related) ? extras.related[0] : null;
  // Only when the caller knows the project page really embeds this guide (extras.projectEmbedsGuide):
  // the guide page loads a short project row, so it cannot tell on its own, and every guide keeps
  // its own URL as canonical (the behaviour live until now).
  // A writing-tool project guide is shown as the project page itself, so that page is its canonical.
  const embeddedInProject = Boolean(project && isProjectGuideArticle(article)) || Boolean(extras.projectEmbedsGuide && project && newest && newest.slug === article.slug && !hasOwnWrittenGuide(project, lang));
  return {
    lang,
    title: article.meta_title || `${article.title} | Tycoons Investments`,
    description: article.meta_description || article.excerpt,
    path,
    canonicalPath: embeddedInProject ? projectPath : "",
    alternatePath: embeddedInProject ? undefined : (pair ? editorialGuidePath(pair) : undefined),
    image,
    body,
    schemas: [
      breadcrumbSchema(crumbs),
      {
        "@context": "https://schema.org", "@type": "Article", headline: article.title,
        description: article.meta_description || article.excerpt,
        datePublished: article.published_at, dateModified: article.updated_at || article.reviewed_at,
        inLanguage: ar ? "ar-EG" : "en",
        mainEntityOfPage: { "@type": "WebPage", "@id": `${SITE_URL}${path}`, ...(article.reviewed_by_name ? { reviewedBy: { "@type": "Person", name: article.reviewed_by_name } } : {}) },
        ...(keyword ? { keywords: keyword } : {}),
        ...(image ? { image: [image] } : {}),
        ...(takeaways.length ? { abstract: takeaways.join(" ") } : {}),
        ...(webSources.length ? { citation: webSources.map((ref) => ({ "@type": "CreativeWork", name: String(ref.label).slice(0, 160) })) } : {}),
        author: guideAuthorSchema(),
        publisher: { "@type": "Organization", "@id": `${SITE_URL}/#organization`, name: "Tycoons Investments", url: SITE_URL },
      },
      ...(faq.length
        ? [{
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
          }]
        : []),
    ],
  };
}

function renderEditorialArticle(article, translation = null, extras = {}) {
  const view = editorialArticleView(article, translation, extras);
  return view ? renderPage(view) : null;
}

// /offers-and-launches «أحدث العروض والطروحات العقارية في مصر» (Dec 2026, after two keyword research rounds):
// bare «طرح جديد» / «مشاريع جديدة» / «لانش» bring government housing, small-business ideas and car tools in Google
// Egypt, so every heading says «عقارية». Launches first (a numbers card each: start price per payment plan, down
// payment, booking deposit, area, with a link to the full block on the project page), then «عروض المطورين».
// The interest button is a WhatsApp link that wa-track.js turns into the name + mobile form (lead → 8X CRM with
// the card's project, data-project-name / data-project-slug).
const { launchDetails, launchStart, launchPlans, moneyAr, dateAr: offerDateAr, yearsAr: offerYearsAr } = require("./_project-offers.cjs");
const LAUNCH_LABELS = { launch: "طرح جديد", offer: "عرض", price_change: "تحديث أسعار", other: "تحديث" };

function launchCardHtml(offer, project) {
  const name = (project && (arabicProjectName(project.slug) || project.name)) || "";
  const href = project ? `/projects/${project.slug}` : "";
  const area = project ? areaFor(projectLocation(project)) : null;
  const d = launchDetails(offer);
  const min = project ? projectMinPrice(project) : 0;
  const until = String(offer.valid_until || "").slice(0, 10);
  const untilText = /^\d{4}-\d{2}-\d{2}$/.test(until) ? offerDateAr(until) : "";
  const message = encodeURIComponent(`أهلاً Tycoons، مهتم بـ${offer.kind === "launch" ? "طرح" : "عرض"} ${name}\n${clean(offer.title_ar, "")}\n${SITE_URL}${href || "/offers-and-launches"}`);
  const start = d ? launchStart(d) : null;
  const plans = d ? launchPlans(d) : [];
  const numbers = d ? `<ul class="lnums">${start ? `<li><span>يبدأ من</span><b>${escapeHtml(moneyAr(start.price))}</b><small>${escapeHtml(start.type)} على ${escapeHtml(offerYearsAr(start.years))}</small></li>` : ""}${d.down_payment_pct ? `<li><span>المقدم</span><b>${escapeHtml(String(d.down_payment_pct))}%</b></li>` : ""}${plans.length ? `<li><span>التقسيط</span><b>لحد ${escapeHtml(offerYearsAr(plans[0].years))}</b></li>` : ""}${d.eoi?.apartment ? `<li><span>جدية الحجز</span><b>${escapeHtml(moneyAr(d.eoi.apartment))}</b>${d.eoi.refundable ? "<small>بترجع بالكامل</small>" : ""}</li>` : ""}${d.land_feddan ? `<li><span>المساحة</span><b>${escapeHtml(String(d.land_feddan))} فدان</b></li>` : ""}</ul>` : "";
  const target = `${href}${d ? "#launch" : ""}`;
  return `<article class="lcard" data-wa-source="launches" data-project-slug="${escapeHtml(project?.slug || "")}" data-project-name="${escapeHtml(name)}">
${project ? `<a class="limg" href="${target}" tabindex="-1" aria-hidden="true"><img ${imgSrcAttrs(projectImage(project), 400)} alt="${escapeHtml(name)}" loading="lazy" decoding="async" width="400" height="200"></a>` : ""}
<div class="lbody"><span class="lbadge${offer.kind === "launch" ? " new" : ""}">${escapeHtml(LAUNCH_LABELS[offer.kind] || LAUNCH_LABELS.other)}</span>
<h3>${href ? `<a href="${target}">${escapeHtml(name)}</a>` : escapeHtml(name)}</h3>
${project ? `<p class="lmeta">${escapeHtml(devDisplayName(project.developer, "ar"))}${area ? ` · ${escapeHtml(area.indexable ? area.ar : projectLocation(project))}` : ""}</p>` : ""}
<p class="ltitle">${escapeHtml(clean(offer.title_ar, ""))}</p>
${numbers}
${clean(offer.body_ar, "") && !d ? `<p class="ltext">${escapeHtml(clean(offer.body_ar, ""))}</p>` : ""}
${untilText ? `<p class="luntil">ساري لحد ${escapeHtml(untilText)}</p>` : ""}
${d?.prices_date ? `<p class="luntil">الأسعار من المطور بتاريخ ${escapeHtml(offerDateAr(d.prices_date))}</p>` : ""}
${!d && min ? `<p class="lprice">الوحدات المتاحة على الموقع تبدأ من <b>${escapeHtml(formatPrice(min, "ar"))}</b></p>` : ""}
<div class="lcta"><a class="w" href="https://wa.me/${WHATSAPP_NUMBER}?text=${message}" rel="noopener">${offer.kind === "launch" ? "سجّل اهتمامك بالطرح" : "احجز على العرض"}</a>${href ? `<a class="go" href="${target}">${d ? "كل الأسعار والتفاصيل" : "تفاصيل المشروع"}</a>` : ""}</div></div></article>`;
}

// Questions about launches in general (FAQPage on this page); answers never promise returns.
const LAUNCHES_FAQ = [
  ["إيه الفرق بين الطرح الجديد وعرض المطور؟", "الطرح الجديد هو مشروع أو مرحلة بتفتح للحجز لأول مرة، والعرض خصم أو كاش باك أو نظام سداد مؤقت على مشروع موجود. الاتنين بنكتب جنبهم الأرقام وتاريخها من المطور."],
  ["يعني إيه طرح عقاري جديد؟", "الطرح هو أول مرة المطور يفتح فيها مشروع أو مرحلة جديدة للحجز. غالبًا بيبقى فيه أقل سعر وأطول تقسيط، وأول اختيار للوحدات قبل ما الأسعار تزيد في المراحل اللي بعدها."],
  ["جدية الحجز (EOI) يعني إيه؟ وبترجع؟", "مبلغ بتدفعه قبل التعاقد علشان يبقالك دور في اختيار الوحدة يوم الطرح. شروط رجوعه بتختلف من مطور للتاني، وبنقولك شرط كل مطور قبل ما تدفع."],
  ["ليه سعر نفس الوحدة بيختلف من موقع للتاني؟", "لأن السعر بيتغير حسب مدة التقسيط (6 أو 8 أو 10 سنين مثلًا)، وكمان بيزيد مع كل مرحلة. علشان كده بنكتب جنب كل سعر مدة التقسيط وتاريخه من المطور."],
  ["الصفحة دي بتتحدّث كل قد إيه؟", "أول ما مطور يعلن طرح أو عرض جديد بيتضاف هنا في نفس اليوم، والعروض اللي ميعادها خلص بتختفي لوحدها."],
];

function renderLaunches(projects, offerRows = [], today = new Date().toISOString().slice(0, 10)) {
  const byId = new Map(projects.map((project) => [String(project.id || ""), project]));
  const live = (Array.isArray(offerRows) ? offerRows : [])
    .filter((row) => row && clean(row.title_ar, "") && row.active !== false && (!row.valid_until || String(row.valid_until).slice(0, 10) >= today))
    .map((row) => ({ row, project: byId.get(String(row.project_id || "")) || null }))
    .filter((item) => item.project)
    .sort((a, b) => Number(Boolean(launchDetails(b.row))) - Number(Boolean(launchDetails(a.row))) || String(b.row.created_at || "").localeCompare(String(a.row.created_at || "")));
  const launches = live.filter((item) => item.row.kind === "launch");
  const offers = live.filter((item) => item.row.kind !== "launch");
  const newest = live.reduce((max, item) => (String(item.row.updated_at || item.row.created_at || "") > max ? String(item.row.updated_at || item.row.created_at) : max), "");
  const stamp = new Date(newest || Date.now());
  const monthYear = stamp.toLocaleDateString("ar-EG-u-nu-latn", { month: "long", year: "numeric", timeZone: "Africa/Cairo" });
  const updatedText = stamp.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Cairo" });
  const countAr = (n, one, two, many) => (n === 1 ? one : n === 2 ? two : `${n} ${many}`);
  const counts = [launches.length ? countAr(launches.length, "طرح عقاري جديد", "طرحين عقاريين جداد", "طروحات عقارية جديدة") : "", offers.length ? countAr(offers.length, "عرض واحد من المطورين", "عرضين من المطورين", "عروض من المطورين") : ""].filter(Boolean).join(" و");
  // «أوفر» means over-price (resale premium) to Egyptian buyers, so the page always says «عروض».
  const section = (title, note, items, id) => items.length
    ? `<section id="${id}"><h2>${escapeHtml(title)}</h2><p class="note">${escapeHtml(note)}</p><div class="lgrid">${items.map((item) => launchCardHtml(item.row, item.project)).join("")}</div></section>`
    : "";
  const h1 = "أحدث العروض والطروحات العقارية في مصر";
  // Summary table first: the simplest structure for AI answers to quote (project, developer, area, kind, numbers, until).
  const summaryRows = live.map(({ row, project }) => {
    const d = launchDetails(row);
    const start = d ? launchStart(d) : null;
    const plans = d ? launchPlans(d) : [];
    const area = areaFor(projectLocation(project));
    const name = arabicProjectName(project.slug) || project.name;
    const numbers = d
      ? [start ? `من ${moneyAr(start.price)} (${offerYearsAr(start.years)})` : "", d.down_payment_pct ? `مقدم ${d.down_payment_pct}%` : "", plans.length ? `لحد ${offerYearsAr(plans[0].years)}` : ""].filter(Boolean).join("، ")
      : clean(row.title_ar, "");
    const until = String(row.valid_until || "").slice(0, 10);
    return `<tr><th scope="row"><a href="/projects/${escapeHtml(project.slug)}${d ? "#launch" : ""}">${escapeHtml(name)}</a></th><td>${escapeHtml(devDisplayName(project.developer, "ar"))}</td><td>${escapeHtml(area.indexable ? area.ar : projectLocation(project))}</td><td>${escapeHtml(LAUNCH_LABELS[row.kind] || LAUNCH_LABELS.other)}</td><td>${escapeHtml(numbers)}</td><td>${/^\d{4}-\d{2}-\d{2}$/.test(until) ? escapeHtml(offerDateAr(until)) : row.kind === "launch" ? "الحجز مفتوح" : "لحد ما يتعلن انتهاؤه"}</td></tr>`;
  }).join("");
  const summary = live.length ? `<section id="summary"><h2>ملخص أحدث الطروحات وعروض المطورين الشهر ده</h2><div class="ltbl"><table><thead><tr><th>المشروع</th><th>المطور</th><th>المنطقة</th><th>النوع</th><th>الأرقام</th><th>لحد إمتى</th></tr></thead><tbody>${summaryRows}</tbody></table></div></section>` : "";
  const body = `<main><section class="hero"><p class="crumbs"><a href="/">الرئيسية</a> › عروض وطروحات</p>
<h1>${escapeHtml(h1)}</h1>
<div class="answer">${counts ? `دلوقتي فيه ${escapeHtml(counts)}، بننزّلهم هنا في نفس يوم الإعلان بأسعار المطور وتاريخها: السعر على كل مدة تقسيط، والمقدم، وجدية الحجز. اضغط «سجّل اهتمامك» واحنا نكلمك قبل ما الوحدات تخلص.` : "مفيش طرح عقاري أو عرض ساري دلوقتي. أول ما مطور يعلن طرح جديد هتلاقيه هنا في نفس اليوم."}</div>
<p class="updated">آخر تحديث: ${escapeHtml(updatedText)}</p></section>
${summary}
${section("أحدث الطروحات العقارية الجديدة", "مشاريع ومراحل بتتطرح دلوقتي: الحجز بدري بيفرق في اختيار الوحدة والسعر.", launches, "launches")}
${section("عروض المطورين الحالية في مصر", "خصومات وكاش باك وأنظمة سداد مؤقتة من المطور، وممكن العرض يقف قبل ميعاده لو الوحدات خلصت.", offers, "offers")}
${live.length ? "" : `<p><a class="cta" href="/ar/">شوف كل المشاريع المتاحة</a></p>`}
<section id="faq"><h2>الأسئلة الشائعة عن العروض والطروحات العقارية في مصر</h2>${LAUNCHES_FAQ.map(([q, a]) => `<details class="lfaq"><summary>${escapeHtml(q)}</summary><p>${escapeHtml(a)}</p></details>`).join("")}</section>
<p class="note">الأسعار والعروض من المطور مباشرة وبتاريخها، وبنأكدها معاك وقت الحجز.</p></main>`;
  const css = `<style>.lgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.lcard{display:flex;flex-direction:column;background:#fff;border:1px solid var(--line);border-radius:20px;overflow:hidden}.limg img{display:block;width:100%;height:190px;object-fit:cover}.lbody{display:flex;flex-direction:column;flex:1;padding:16px 18px 18px}.lbadge{align-self:flex-start;padding:3px 12px;border-radius:999px;background:#b47c17;color:#fff;font-size:12px;font-weight:800}.lbadge.new{background:#14352a}.lcard h3{margin:10px 0 2px;font-size:20px}.lcard h3 a{text-decoration:none;color:var(--green)}.lmeta{margin:0;color:var(--muted);font-size:13px}.ltitle{margin:12px 0 4px;font-weight:800}.ltext{margin:0;color:#556070;font-size:14px}.lnums{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0 0;padding:0;list-style:none}.lnums li{padding:8px 10px;border-radius:12px;background:#f7f2ea}.lnums span{display:block;font-size:12px;color:var(--muted)}.lnums b{font-size:16px;color:var(--green)}.lnums small{display:block;font-size:11px;color:#8a6a2f}.luntil{margin:8px 0 0;color:#8a6a2f;font-size:13px}.lprice{margin:8px 0 0;font-size:14px}.lcta{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto;padding-top:14px}.lcta a{padding:9px 16px;border-radius:999px;font-weight:800;font-size:14px;text-decoration:none}.lcta .w{background:#1faa59;color:#fff}.lcta .go{border:1px solid var(--line);color:#14352a}.ltbl{overflow-x:auto;margin:8px 0 0}.ltbl table{width:100%;min-width:640px;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:16px;font-size:14px}.ltbl th,.ltbl td{padding:10px 12px;border-bottom:1px solid var(--line);text-align:start;vertical-align:top}.ltbl thead th{background:#f7f2ea;font-weight:800}.ltbl tbody th a{color:var(--green);font-weight:800}.lfaq{margin:10px 0;padding:14px 16px;background:#fff;border:1px solid var(--line);border-radius:16px}.lfaq summary{font-weight:700;cursor:pointer}.lfaq p{margin:8px 0 0;color:var(--muted)}@media(max-width:800px){.lgrid{grid-template-columns:1fr}}</style>`;
  const itemList = live.map((item, index) => ({ "@type": "ListItem", position: index + 1, url: `${SITE_URL}/projects/${item.project.slug}${launchDetails(item.row) ? "#launch" : ""}`, name: clean(item.row.title_ar, "") }));
  return renderPage({
    title: `أحدث العروض والطروحات العقارية في مصر ${monthYear} | Tycoons`,
    description: counts
      ? `أحدث العروض والطروحات العقارية في مصر، محدّثة ${updatedText}: ${counts} بأسعار المطور على كل مدة تقسيط، والمقدم، وجدية الحجز.`
      : "أحدث العروض والطروحات العقارية من المطورين في مصر، بتنزل هنا في نفس يوم الإعلان بأسعار المطور: خصومات وكاش باك وأنظمة سداد.",
    path: "/offers-and-launches",
    body: css + body,
    image: live[0] ? projectImage(live[0].project) : "",
    schemas: [
      breadcrumbSchema([{ name: "الرئيسية", path: "/" }, { name: "عروض وطروحات", path: "/offers-and-launches" }]),
      { "@context": "https://schema.org", "@type": "CollectionPage", name: h1, url: `${SITE_URL}/offers-and-launches`, dateModified: stamp.toISOString(), inLanguage: "ar-EG", publisher: { "@id": `${SITE_URL}/#organization` } },
      ...(itemList.length ? [{ "@context": "https://schema.org", "@type": "ItemList", name: h1, itemListElement: itemList }] : []),
      { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: LAUNCHES_FAQ.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) },
    ],
  });
}

function renderStaticPage(type, liveProjects = null) {
  const liveSite = Array.isArray(liveProjects) && liveProjects.length ? computeLive(liveProjects) : null;
  const liveAbout = (text) => (!String(text).includes("{{live:") ? String(text)
    : liveSite ? fillLive(text, liveSite, "الموقع", "ar")
      : "على مستوى الموقع كله عندنا مشاريع ووحدات متاحة بأسعارها وخطط سدادها بتتحدّث أوتوماتيك، وأدلة مكتوبة لكل منطقة.");
  const pages = {
    about: {
      title: ABOUT.title,
      description: ABOUT.description,
      body: `<h1>من نحن</h1><div class="answer">${escapeHtml(ABOUT.lead)}</div>${linkTextMentions(ABOUT.sections.map(([heading, paragraphs]) => `<h2${heading === "مين بيكتب الأدلة؟" ? ' id="ahmed-mahmoud"' : ""}>${escapeHtml(heading)}</h2>${paragraphs.map((text) => `<p>${escapeHtml(liveAbout(text))}</p>`).join("")}`).join(""), "ar", "/about")}<p><a href="https://wa.me/${WHATSAPP_NUMBER}">ابعتلنا على واتساب</a> · <a href="/methodology">منهجية البيانات</a> · <a href="/faq">الأسئلة الشائعة</a></p>`,
      schemas: [{
        "@context": "https://schema.org",
        "@type": "AboutPage",
        name: "عن Tycoons Investments",
        url: `${SITE_URL}/about`,
        mainEntity: { "@id": `${SITE_URL}/#organization`, employee: { "@id": GUIDE_AUTHOR.id }, areaServed: ["New Cairo", "Mostakbal City", "New Administrative Capital", "Sheikh Zayed", "6th of October", "North Coast", "Ain Sokhna"] },
      }, { "@context": "https://schema.org", ...guideAuthorSchema() }],
    },
    faq: {
      title: FAQ.title,
      description: FAQ.description,
      body: `<h1>الأسئلة الشائعة</h1><div class="answer">${escapeHtml(FAQ.lead)}</div>${linkTextMentions(FAQ.groups.map(([group, items]) => `<h2>${escapeHtml(group)}</h2>${items.map(([q, a]) => `<h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p>`).join("")}`).join(""), "ar", "/faq")}<p><a href="https://wa.me/${WHATSAPP_NUMBER}">عندك سؤال تاني؟ ابعتلنا على واتساب</a></p>`,
      schemas: [{
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: FAQ.groups.flatMap(([, items]) => items).map(([name, text]) => ({
          "@type": "Question",
          name,
          acceptedAnswer: { "@type": "Answer", text },
        })),
      }],
    },
    methodology: {
      title: "منهجية بيانات Tycoons Investments",
      description: "كيف نجمع ونراجع ونعرض الأسعار والوحدات وخطط السداد وحسابات المقارنة.",
      body: `<h1>منهجية البيانات والحسابات</h1><div class="answer">نعرض الوحدات المتاحة من مخزون Tycoons. «يبدأ من» هو أقل سعر متاح. متوسط سعر الشقة هو مجموع أسعار عروض التقسيط المؤهلة مقسومًا على عددها. متوسط سعر المتر هو المتوسط الحسابي لسعر كل وحدة مقسومًا على مساحتها، مع استبعاد المساحة الناقصة أو غير الموجبة. لكل وحدة وزن واحد ويظهر حجم عينة كل مؤشر في التقرير المؤرخ. كل سعر أو توفر يحتاج إعادة تأكيد وقت الطلب.</div><h2>مصادر البيانات</h2><p>ملفات التوفر (Availability) وقوائم الأسعار والبروشورات ورسائل فرق المطورين، مع حفظ مرجع المصدر وتاريخ آخر تحديث داخل قاعدة البيانات عند توفرهما.</p><h2>المقارنات</h2><p>السكني يُقارن حسب المشروع ونوع الوحدة وعدد الغرف. الإداري والتجاري يُقارن حسب نوع الوحدة ونطاق المساحة. لا نخلط بين تشطيب أو تسليم مختلفين في استنتاج واحد بدون تنبيه.</p><h2>العائد</h2><p>أي ROI أو عائد إيجاري تقديري يعتمد على افتراضات معلنة: سعر الشراء الكامل، الإيجار، الإشغال، الصيانة، والتكاليف. النتائج ليست ضمانًا.</p><h2>التحديث</h2><p>تاريخ آخر تحديث يظهر على صفحات المشاريع. البيانات القديمة أو غير المؤكدة لا تُعامل كعرض نهائي.</p>`,
    },
    corrections: {
      title: "سياسة التصحيح والتحديث | Tycoons Investments",
      description: "طريقة الإبلاغ عن معلومة عقارية غير دقيقة وكيفية مراجعتها وتصحيحها.",
      body: `<h1>سياسة التصحيح والتحديث</h1><div class="answer">لو اكتشفنا سعرًا أو مساحة أو خطة سداد غير دقيقة، نراجع المصدر الأصلي ونصححها ونحدّث تاريخ المراجعة. لا نخفي التصحيح عندما يؤثر على قرار المستخدم.</div><h2>الإبلاغ عن خطأ</h2><p>أرسل رابط الصفحة ووصف الخطأ والمصدر الأحدث على واتساب <a href="https://wa.me/${WHATSAPP_NUMBER}">+20 111 010 0025</a>.</p><h2>الأولوية</h2><p>الأخطاء المتعلقة بالسعر والتوفر والتسليم وخطة السداد تُراجع أولًا لأنها الأكثر تأثيرًا على القرار.</p>`,
    },
    privacy: {
      title: "سياسة الخصوصية | Tycoons Investments",
      description: "إيه البيانات اللي Tycoons Investments بتجمعها لما تتواصل معانا أو تستخدم المساعد الصوتي، وبنستخدمها في إيه، وإزاي تطلب تصحيحها أو حذفها.",
      body: `<h1>سياسة الخصوصية</h1><div class="answer">بنجمع بس البيانات اللي إنت بتختار تبعتها لنا، زي الاسم ورقم التواصل وتفاصيل طلبك، وبنستخدمها لمتابعة طلبك العقاري. مشاركة الاسم والرقم اختيارية، ولا تعني الموافقة على رسائل تسويقية.</div><h2>البيانات اللي بنجمعها</h2><p>لما تطلب بروشور أو تبعت استفسار: الاسم ورقم الواتساب والمشروع أو الوحدة اللي بتسأل عنها. لما تستخدم البحث على الموقع: نص البحث بدون بيانات شخصية، عشان نحسّن النتائج.</p><h2>المساعد الصوتي</h2><p>المساعد الصوتي يعمل بالذكاء الاصطناعي، ويُستخدم صوتك لمعالجة طلبك والرد عليك. أثناء المحادثة يُجهّز تسجيل ونص مؤقتان على جهازك، وبعد إنهائها تقدر تراجع بيانات التواصل ونص الطلب وتأكد إرسالهم للفريق، وإرفاق الصوت اختياري. إغلاق النموذج من غير إرسال لا يرفع البيانات.</p><h2>بنستخدم البيانات في إيه؟</h2><p>متابعة طلبك وتوصيلك بالعرض المناسب، ومراجعة جودة الخدمة. لا نبيع بياناتك لأي جهة.</p><h2>فين بتتحفظ ومين يشوفها؟</h2><p>البيانات بتتحفظ في مساحة خاصة على Supabase، والوصول ليها مقصور على صاحب الحساب والموظف المسؤول عن طلبك.</p><h2>حقوقك</h2><p>تقدر تطلب توضيح بشأن بياناتك أو تصحيحها أو حذفها في أي وقت عن طريق <a href="https://wa.me/${WHATSAPP_NUMBER}">واتساب</a>. لا تشارك بيانات بطاقات الدفع أو كلمات المرور معانا في أي محادثة.</p>`,
      schemas: [{
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: "سياسة الخصوصية",
        url: `${SITE_URL}/privacy`,
        publisher: { "@id": `${SITE_URL}/#organization` },
      }],
    },
    contact: {
      title: "تواصل مع Tycoons Investments",
      description: "تواصل مع فريق Tycoons Investments للاستفسار عن أحدث الأسعار والتوفر وخطط السداد.",
      body: `<h1>تواصل مع Tycoons Investments</h1><div class="answer">لأحدث الأسعار والتوفر وخطط السداد، تواصل مباشرة على واتساب. نخدم العملاء بالعربي والإنجليزي داخل مصر.</div><p><a class="cta" href="https://wa.me/${WHATSAPP_NUMBER}">واتساب +20 111 010 0025</a></p><h2>بيانات النشر</h2><p>الاسم المستخدم على الموقع والسوشيال: Tycoons Investments / تايكونز للاستثمار العقاري.</p><h2>العنوان</h2><p>المكتب: Hyde Park Business District، مكتب 14، التجمع الخامس، القاهرة الجديدة.</p><p>للزيارة، نسّق معانا على واتساب الأول علشان نجهزلك المشاريع اللي تهمك.</p>`,
    },
  };
  const page = pages[type];
  if (!page) return null;
  return renderPage({
    title: page.title,
    description: page.description,
    path: `/${type}`,
    body: `<main><section class="hero">${page.body}<p class="updated">آخر مراجعة: 20 نوفمبر 2026</p></section></main>`,
    schemas: [
      breadcrumbSchema([
        { name: "الرئيسية", path: "/" },
        { name: page.title, path: `/${type}` },
      ]),
      ...(page.schemas || []),
    ],
  });
}

function notFound(lang = "ar") {
  const ar = lang === "ar";
  return renderPage({
    lang,
    title: ar ? "الصفحة غير موجودة | Tycoons Investments" : "Page not found | Tycoons Investments",
    description: ar ? "الصفحة المطلوبة غير موجودة." : "The requested page does not exist.",
    path: "/404",
    alternatePath: "/404",
    robots: "noindex,follow",
    body: `<main><section class="hero"><h1>${ar ? "الصفحة غير موجودة" : "Page not found"}</h1><p>${ar ? "ارجع للرئيسية أو استخدم دليل المشاريع." : "Return home or use the project directory."}</p><a class="cta" href="/">${ar ? "العودة للرئيسية" : "Back home"}</a></section></main>`,
  });
}

module.exports = {
  renderLaunches,
  renderApartments,
  renderPriceReport,
  guideUsesLive,
  apartmentsPageLinkAr,
  APARTMENT_PAGE_ANCHORS,
  isApartmentUnit,
  APARTMENT_PAGE_AREAS,
  apartmentPageLive,
  setLiveApartmentAreas,
  liveApartmentAreas,
  GA4_TAG,
  developerGroups,
  developerKey,
  publicEditorialMarkdown,
  unitPath,
  findUnitByParam,
  renderGuidesIndex,
  fetchDevelopers,
  developerInfo,
  projectLogo,
  brandLogoUrl,
  SITE_URL,
  CACHE_HEADERS,
  AREAS,
  GUIDES,
  ENGLISH_GUIDES,
  slugify,
  areaFor,
  fetchUnits,
  fetchProjectsMeta,
  groupProjects,
  projectLocation,
  projectLastUpdated,
  renderDirectory,
  renderPage,
  breadcrumbSchema,
  withMainToc,
  WHATSAPP_NUMBER,
  planAnswerAr,
  finishingAnswerAr,
  deliveryAnswerAr,
  renderAreasIndex,
  renderAuthorPage,
  AUTHOR_PATH,
  renderPriceIndex,
  priceIndexRows,
  renderDevelopersIndex,
  embeddedGuidePaths,
  arabicProjectName,
  renderProject,
  renderUnit,
  fetchUnitPlans,
  renderCollection,
  renderGuide,
  renderEditorialArticle,
  editorialArticleView,
  editorialGuidePath,
  renderStaticPage,
  notFound,
  escapeHtml,
};
