"use strict";

// «توقعات أسعار العقارات في مصر 2027: أشتري ولا أستنى؟» (17 Dec 2026).
// Rules: every forecast belongs to a named person and a date; we give no forecast of our own,
// no promised return and no pressure. Media and website names stay off the page.
// Every claim re-checked 29 Dec 2026. Firms behind market figures are named only in the 2026 report
// (docs/BUILD-RULES.md), so this page links there instead of naming them.

const { page, table, h2, p, list, fmt, dateText, FORECAST_SLUG, MARKET_SLUG, DELIVERY_PATH, MARKET } = require("./_market-pages.cjs");
const { SITE_URL } = require("./_seo-utils.cjs");

const PUBLISHED = "2026-12-29";
const NEXT_MEETING = MARKET.rateNextMeeting;
const FORECASTS = [
  ["عبد الله سلام، الرئيس التنفيذي لمدينة مصر", "Abdallah Sallam, CEO of Madinet Masr", "من 15% لـ 20% في 2027", "15% to 20% in 2027", "2026-11-14"],
  ["علاء فكري، رئيس بيتا إيجيبت للتطوير العقاري", "Alaa Fekry, chairman of Beta Egypt", "من 10% لـ 20% في 2027", "10% to 20% in 2027", "2026-12-14"],
  ["علاء الشيخ، الرئيس التنفيذي للقطاع التجاري في K Developments", "Alaa El Sheikh, CEO of the commercial sector at K Developments", "من 10% لـ 15% في 2027", "10% to 15% in 2027", "2026-12-14"],
  ["عبير عصام، رئيسة عمار العقارية", "Abeer Essam, chairwoman of Ammar Real Estate", "ممكن توصل لـ 25% في 2027", "Up to 25% in 2027", "2026-12-13"],
  ["عبد الرحمن خليل، استشاري تطوير أعمال", "Abdelrahman Khalil, business development consultant", "من 5% لـ 7% في النص الأول من 2027", "5% to 7% in the first half of 2027", "2026-12-13"],
  ["أيمن سامي، رئيس مكتب مصر في شركة استشارات عقارية دولية", "Ayman Sami, Egypt head of an international property consultancy", "قريبة من مستواها الحالي، وممكن زيادات محدودة", "Close to current levels, with limited increases possible", "2026-12-14"],
  ["رامي حجازي، خبير اقتصادي", "Ramy Hegazy, economist", "السوق هيهدى وجاذبيته للاستثمار هتقل، من غير رقم", "A slower market and weaker appeal to investors, no figure given", "2026-12-09"],
];
// Worked example: installment buyer who waits a year.
const EXAMPLE = { price: 5000000, down: 0.1, years: 8, rises: [0, 5, 10, 15, 25], bank: 0.15 };
const example = (rise) => { const price = EXAMPLE.price * (1 + rise / 100); return { price, down: price * EXAMPLE.down, monthly: (price * (1 - EXAMPLE.down)) / (EXAMPLE.years * 12) }; };

function renderForecast2027(lang = "ar") {
  const ar = lang !== "en";
  const last = MARKET.rates[MARKET.rates.length - 1];
  const now = example(0);
  const ten = example(10);
  const bankYear = now.down * EXAMPLE.bank;
  const title = ar ? "توقعات أسعار العقارات في مصر 2027: أشتري ولا أستنى؟" : "Egypt Property Prices 2027 Forecast: Buy Now or Wait?";
  const description = ar
    ? `التوقعات المنشورة لأسعار العقارات 2027 بالاسم والتاريخ، وقرار الفايدة يوم ${dateText(last[0], true)}، ومثال بالأرقام: لو استنيت سنة هتدفع كام زيادة؟`
    : `Published 2027 price forecasts by name and date, the central bank decision of ${dateText(last[0], false)}, and a worked example of what waiting a year costs.`;
  const answer = ar
    ? `محدش يقدر يأكد رقم. أغلب الأرقام المنشورة بتقول إن أسعار العقارات في مصر هتزيد من 10% لـ 20% في 2027، وأعلاها 25%، وفيه خبراء متوقعين زيادة محدودة أو سوق أهدى. والبنك المركزي ثبت الفايدة يوم ${dateText(last[0], true)} عند ${last[2]}% للإيداع. لو بتشتري للسكن والقسط مريح ليك، راقب الوحدة المناسبة أكتر من السعر المتوقع. ولو بتشتري علشان تبيع بسرعة، الحسبة أصعب من السنين اللي فاتت.`
    : `Nobody can give a certain figure. Most published figures put the 2027 rise in Egyptian property prices between 10% and 20%, the highest says 25%, and some experts expect limited increases or a slower market. The central bank held rates on ${dateText(last[0], false)} at ${last[2]}% for deposits. If you are buying to live in and the installment is comfortable, the right home matters more than the predicted price. If you plan a quick resale, the numbers are harder than in past years.`;
  const forecastRows = FORECASTS.map((row) => [ar ? row[0] : row[1], `<b>${ar ? row[2] : row[3]}</b>`, dateText(row[4], ar)]);
  const exampleRows = EXAMPLE.rises.map((rise) => { const x = example(rise); return [rise ? `${rise}%` : ar ? "السعر ثبت" : "No change", fmt(x.price), `${fmt(x.monthly)}`]; });
  const sections = (ar ? [
    h2("forecasts", "مين قال إيه عن أسعار 2027؟"),
    table(["مين", "التوقع", "تاريخ التصريح"], forecastRows),
    p("خد بالك من حاجتين. أغلب أصحاب الأرقام دي شغالين في السوق، وبعضهم مطورين عندهم وحدات للبيع. والتوقع مش وعد، وممكن يتغير في أيام: سلام قال يوم 10 نوفمبر إن الزيادة مش هتعدي 15%، وبعدها بـ 4 أيام قال من 15% لـ 20%. وقال كمان إن شركته مقدرتش تزود أسعارها في 2026 غير من 5% لـ 7%."),
    h2("up", "إيه اللي ممكن يرفع الأسعار؟"),
    list([
      `<strong>تكلفة البناء:</strong> زادت ${MARKET.market.buildCost}% في سنة لحد سبتمبر 2026. الرقم بمصدره في <a href="/ar/reports/${MARKET_SLUG}">تقرير سوق 2026</a>.`,
      "<strong>السولار:</strong> سعر اللتر زاد من 20.50 لـ 22.50 جنيه يوم 10 ديسمبر 2026. ومحمد البستاني، رئيس جمعية المطورين العقاريين، قال إن أثر ده هيظهر بالتدريج في أسعار 2027، ومتوقع الأسعار تتحرك في النص التاني من السنة.",
      `<strong>الفايدة العالية:</strong> الإقراض عند ${last[3]}%، وده بيغلّي التمويل على المطور.`,
    ]),
    h2("down", "وإيه اللي بيمسك الأسعار؟"),
    list([
      `<strong>قدرة الناس على الدفع:</strong> أسعار البيع في القاهرة الجديدة و6 أكتوبر زادت ${MARKET.market.salesGrowth}% بس في سنة لحد الربع التالت من 2026. وده أقل بكتير من زيادة التكلفة.`,
      "<strong>إعادة البيع:</strong> مريم سعدني، محللة في شركة أوراق مالية، قالت في نوفمبر إن سوق إعادة البيع هيفضل صعب طول ما المطورين بينزلوا مراحل ومشاريع جديدة.",
      "<strong>البنك:</strong> اللي معاه كاش قدامه عائد من غير مخاطرة العقار. فمش مضطر يشتري بسرعة.",
      `<strong>العروض:</strong> في آخر 2026، خصم الكاش وصل ${MARKET.market.topDiscount}% في عروض مطورين كبار، والأسعار المعلنة متحركتش.`,
    ]),
    h2("rates", "قرار البنك المركزي معناه إيه ليك؟"),
    p(`البنك المركزي المصري ثبت الفايدة يوم ${dateText(last[0], true)}: ${last[2]}% للإيداع و${last[3]}% للإقراض لليلة واحدة. والتضخم في المدن كان 14.3% في نوفمبر.`),
    p("البنك متوقع إن التضخم يزيد في ديسمبر، ويبدأ ينزل من الربع الأول من 2027. وهدفه يوصل لـ 7% في المتوسط، زيادة أو نقص 2%، في الربع الأخير من 2027."),
    p(`لو ده حصل، ممكن الفايدة تنزل في السنة الجاية، بس البنك موعدش بكده. وأول اجتماع في 2027 ميعاده ${dateText(NEXT_MEETING, true)}، وممكن يتقدم يوم لو كان إجازة.`),
    h2("example", "لو استنيت سنة، هتدفع كام زيادة؟"),
    p(`تعالى نحسبها على وحدة بـ ${fmt(EXAMPLE.price)} جنيه، بمقدم 10%، والباقي أقساط متساوية على ${EXAMPLE.years} سنين. ده مثال للشرح، مش سعر مشروع معين.`),
    table(["لو السعر زاد في سنة", "السعر (جنيه)", "القسط في الشهر (جنيه)"], exampleRows),
    p(`لو السعر زاد 10%، هتدفع ${fmt(ten.price - now.price)} جنيه زيادة على مدة التقسيط، والقسط هيعلى حوالي ${fmt(ten.monthly - now.monthly)} جنيه في الشهر.`),
    p(`وفي المقابل، مقدمك وهو ${fmt(now.down)} جنيه هيفضل معاك سنة. لو جاب 15% مثلًا، يبقى كسبت ${fmt(bankYear)} جنيه. فلو السعر ثبت أو نزل عليه خصم كويس، الانتظار هيبقى كسبان. وفي ديسمبر 2026 كان فيه شهادات لسنة واحدة عائدها من 14% لـ 17.5%.`),
    p('جرب أرقامك على <a href="/ar/tools/installment-calculator">حاسبة الأقساط</a>، وحط عائد البنك بتاعك مكان الـ 15%.'),
    h2("goals", "أشتري دلوقتي ولا أستنى؟ حسب هدفك"),
    list([
      "<strong>لو بتشتري للسكن:</strong> ممكن تشتري دلوقتي لو القسط أقل من تلت دخلك، ومعاك مصاريف 6 شهور، والمطور سلّم قبل كده. لو واحدة من دول ناقصة، استنى وجهزها.",
      "<strong>لو للإيجار:</strong> الإيجارات في القاهرة الجديدة و6 أكتوبر زادت أسرع من أسعار البيع في 2026. بس الوحدة اللي استلامها بعد 4 سنين مش هتجيبلك إيجار في 2027. دوّر على استلام قريب، واحسب شهور فاضية.",
      "<strong>لو ناوي تبيع بعد فترة:</strong> متبنيش حسابك على إنك تبيع في سنة أو اتنين. إعادة البيع بطيئة دلوقتي، وهتنافس مطور بيبيع بالتقسيط. واحسبها لو السعر ثبت.",
      "<strong>لو معاك كاش:</strong> وضعك أقوى في التفاوض. اطلب سعر الكاش، وقارنه بسعر المتر حواليه.",
    ]),
    h2("checks", "قبل ما تمضي في 2027"),
    list([
      "اسأل على نفس الوحدة بالكاش وبالتقسيط، واحسب الفرق.",
      "متدفعش علشان حد قالك إن السعر هيزيد بكرة. اطلب تاريخ الزيادة ونسبتها مكتوبين.",
      "اسأل المطور سلّم إيه، وروح شوفه. الشركات الصغيرة بتتأثر أكتر لما التمويل يغلى.",
      "راجع ميعاد الاستلام وتعويض التأخير في العقد.",
      "احسبها على أسوأ الظروف: دخلك قل، أو الاستلام اتأخر سنة.",
    ]),
    h2("method", "جبنا التوقعات منين؟"),
    p("كل توقع هنا تصريح منشور لصاحبه، وقريناه بتاريخه. إحنا معندناش توقع خاص بينا، ومش بنوعد بعائد. وقرار الفايدة وتوقع التضخم من بيان لجنة السياسة النقدية في البنك المركزي المصري. ده شرح عام، مش نصيحة استثمار لحالتك."),
    h2("more", "صفحات قريبة"),
    p(`<a href="/ar/reports/${MARKET_SLUG}">سوق العقارات في مصر 2026 بالأرقام</a> · <a href="/ar${DELIVERY_PATH}">مشاريع استلام 2027</a> · <a href="/ar/price-index">مؤشر أسعار الشقق</a> · <a href="/guides/payment-plan-comparison/">إزاي تقارن خطط السداد</a>`),
  ] : [
    h2("forecasts", "Who said what about 2027 prices?"),
    table(["Who", "Forecast", "Date"], forecastRows),
    p("Keep two things in mind. Most of these people work in the market, and some are developers with homes to sell. And a forecast is not a promise, and it can change within days: on 10 November Sallam said the rise would not exceed 15%, and four days later he said 15% to 20%. He also said his company managed to raise its prices by only 5% to 7% in 2026."),
    h2("up", "What could push prices up?"),
    list([
      `<strong>Construction costs:</strong> up ${MARKET.market.buildCost}% in the year to September 2026. The source is in our <a href="/en/reports/${MARKET_SLUG}">2026 market report</a>.`,
      "<strong>Diesel:</strong> a litre went from EGP 20.50 to 22.50 on 10 December 2026. Mohamed El Bostany, head of a real estate developers’ association, said the effect will show gradually in 2027 prices, and he expects prices to move in the second half of the year.",
      `<strong>High interest rates:</strong> lending at ${last[3]}% makes finance more expensive for developers.`,
    ]),
    h2("down", "What is holding prices back?"),
    list([
      `<strong>What buyers can afford:</strong> sale prices in New Cairo and 6th of October rose just ${MARKET.market.salesGrowth}% in the year to Q3 2026, far less than costs.`,
      "<strong>Resale:</strong> Mariam Saadani, an analyst at a securities firm, said in November that the resale market will struggle as long as developers keep offering new phases and projects.",
      "<strong>The bank:</strong> cash buyers have a return without property risk, so they need not rush.",
      `<strong>Offers:</strong> in late 2026 the cash discount reached ${MARKET.market.topDiscount}% in offers by large developers, while advertised prices did not move.`,
    ]),
    h2("rates", "What the central bank decision means for you"),
    p(`The Central Bank of Egypt held rates on ${dateText(last[0], false)}: ${last[2]}% for overnight deposits and ${last[3]}% for lending. Urban inflation was 14.3% in November.`),
    p("The bank expects inflation to rise in December, then decline from the first quarter of 2027. Its target is 7% on average, plus or minus 2 points, in the last quarter of 2027."),
    p(`If that happens, rates could come down next year, but the bank has not promised it. The first 2027 meeting is due on ${dateText(NEXT_MEETING, false)}, or a day earlier if that is a public holiday.`),
    h2("example", "What would waiting a year cost you?"),
    p(`Take a home at EGP ${fmt(EXAMPLE.price)} with 10% down and the rest in equal installments over ${EXAMPLE.years} years. This is an illustration, not the price of a specific project.`),
    table(["If the price rises in a year by", "Price (EGP)", "Monthly installment (EGP)"], exampleRows),
    p(`If the price rises 10%, you pay EGP ${fmt(ten.price - now.price)} more over the plan, and the installment goes up by about EGP ${fmt(ten.monthly - now.monthly)} a month.`),
    p(`On the other side, your down payment of EGP ${fmt(now.down)} stays with you for a year. At 15%, for example, it would earn EGP ${fmt(bankYear)}. So if the price holds, or a good discount appears, waiting wins. In December 2026 there were one-year certificates paying from 14% to 17.5%.`),
    h2("goals", "Buy now or wait? It depends on your goal"),
    list([
      "<strong>Buying to live in:</strong> buying now can make sense if the installment is under a third of your income, you have six months of expenses aside, and the developer has delivered before. If one of these is missing, wait and prepare it.",
      "<strong>Buying to rent out:</strong> rents in New Cairo and 6th of October rose faster than sale prices in 2026. But a home delivered in four years earns no rent in 2027. Look for an early handover and allow for empty months.",
      "<strong>Planning to resell:</strong> do not count on selling within a year or two. Resale is slow now, and you would compete with developers selling on installments. Check the numbers if the price stays flat.",
      "<strong>Paying cash:</strong> you are in a stronger position to negotiate. Ask for the cash price and compare it with prices per m² nearby.",
    ]),
    h2("checks", "Before you sign in 2027"),
    list([
      "Ask for the same home in cash and on installments, and work out the difference.",
      "Do not pay because someone says the price goes up tomorrow. Ask for the date and size of the increase in writing.",
      "Ask what the developer has delivered, and go and see it. Smaller companies suffer more when finance is expensive.",
      "Check the delivery date and the compensation for delay in the contract.",
      "Plan for the worst case: a lower income, or a handover one year late.",
    ]),
    h2("method", "Where the forecasts come from"),
    p("Each forecast here is a published statement by the person named, read with its date. We have no forecast of our own and promise no return. The rate decision and inflation outlook come from the Central Bank of Egypt’s Monetary Policy Committee statement. This is general information, not investment advice for your situation."),
    h2("more", "Related pages"),
    p(`<a href="/en/reports/${MARKET_SLUG}">Egypt’s property market in 2026</a> · <a href="/en${DELIVERY_PATH}">Projects delivering in 2027</a> · <a href="/en/price-index">Apartment price index</a> · <a href="/en/guides/payment-plan-comparison/">How to compare payment plans</a>`),
  ]).join("\n");
  const faq = ar ? [
    ["أسعار العقارات هتزيد كام في 2027؟", "أغلب الأرقام المنشورة بين 10% و20%. عبد الله سلام، الرئيس التنفيذي لمدينة مصر، قال من 15% لـ 20%، وعلاء الشيخ قال من 10% لـ 15%، وعبير عصام قالت ممكن توصل لـ 25%. ومفيش رقم مؤكد."],
    ["أسعار العقارات هتنزل في 2027؟", "ملقيناش توقع منشور برقم محدد للنزول. بس فيه خبراء متوقعين السوق يهدى، وخصومات الكاش وإعادة البيع ممكن تنزل السعر الفعلي حتى لو السعر المعلن ثابت."],
    ["الفايدة كام بعد اجتماع ديسمبر 2026؟", `${last[2]}% للإيداع و${last[3]}% للإقراض لليلة واحدة. البنك المركزي المصري ثبتها يوم ${dateText(last[0], true)}.`],
    ["العقار أحسن ولا شهادات البنك في 2027؟", "كل واحد لهدف. الشهادة عائدها معروف وفلوسك أسهل في الرجوع. والعقار بينفع للسكن أو لمدة طويلة، بس بيعه بطيء وسعره مش مضمون. قارن بالعائد اللي بنكك بيديه فعلًا."],
    ["أشتري دلوقتي ولا أستنى 2027؟", "لو للسكن والقسط مريح والمطور سلّم قبل كده، مفيش سبب قوي إنك تستنى علشان السعر بس. ولو للبيع السريع، استنى وراقب الخصومات والفايدة."],
  ] : [
    ["How much will Egyptian property prices rise in 2027?", "Most published figures are between 10% and 20%. Madinet Masr CEO Abdallah Sallam said 15% to 20%, Alaa El Sheikh said 10% to 15%, and Abeer Essam said up to 25%. No figure is certain."],
    ["Will property prices fall in Egypt in 2027?", "We found no published forecast with a specific fall. Some experts expect a slower market, and cash discounts and resale can lower the real price even when the advertised price holds."],
    ["What is the interest rate after the December 2026 meeting?", `${last[2]}% for overnight deposits and ${last[3]}% for lending. The Central Bank of Egypt held them on ${dateText(last[0], false)}.`],
    ["Is property better than bank certificates in 2027?", "They serve different goals. A certificate has a known return and easier access to your money. Property suits living in it or a long period, but it sells slowly and its price is not guaranteed. Compare with the rate your bank actually pays."],
    ["Should I buy now or wait?", "If you are buying to live in, the installment is comfortable and the developer has delivered before, price alone is not a strong reason to wait. For a quick resale, wait and watch discounts and rates."],
  ];
  const url = `${SITE_URL}/${lang}/reports/${FORECAST_SLUG}`;
  const org = { "@id": `${SITE_URL}/#organization` };
  return page({
    ar, title, description, answer, faq, sections, path: `/reports/${FORECAST_SLUG}`,
    h1: ar ? "توقعات أسعار العقارات في مصر 2027: أشتري دلوقتي ولا أستنى؟" : "Egypt property prices in 2027: buy now or wait?",
    eyebrow: ar ? "بعد قرار البنك المركزي" : "After the central bank decision", crumb: ar ? "توقعات 2027" : "2027 forecast",
    updated: PUBLISHED, updatedLabel: ar ? "اتكتب يوم:" : "Written on:",
    schema: [{ "@context": "https://schema.org", "@type": "Article", headline: title, description, inLanguage: ar ? "ar-EG" : "en", datePublished: PUBLISHED, dateModified: PUBLISHED, author: org, publisher: org, mainEntityOfPage: { "@type": "WebPage", "@id": url } }],
  });
}

module.exports = { FORECASTS, EXAMPLE, example, renderForecast2027 };
