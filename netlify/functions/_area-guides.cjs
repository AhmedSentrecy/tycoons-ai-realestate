"use strict";

// Long-form area guides for New Cairo, the North Coast and Sheikh Zayed (29 Oct 2026).
// { ar|en: { title(), h1?, description(), map, faq: [[q, a]] } }. The written guide of each area
// (facts, tables, cards) is in _area-layout-guides.cjs. Prices, plans and ready units in answers
// are {{live:...}} tokens, never typed.

const NEW_CAIRO = {
  ar: {
    title: () => `كمبوندات التجمع الخامس وأسعارها 2026 | New Cairo`,
    h1: "مشاريع التجمع الخامس والقاهرة الجديدة 2026",
    description: ({ minFmt, plural, updated }) => `كمبوندات التجمع الخامس والقاهرة الجديدة: ${plural} متاحة بأسعار من ${minFmt}${updated ? ` (آخر تحديث ${updated})` : ""}. قارن المطورين والمناطق وسعر المتر ومواعيد الاستلام.`,
    map: { heading: "خريطة القاهرة الجديدة والتجمع الخامس", query: "New Cairo, Cairo Governorate, Egypt", locality: "New Cairo" },
    faq: [
      ["القاهرة الجديدة والتجمع الخامس هما نفس الحاجة؟", "التجمع الخامس جزء من مدينة القاهرة الجديدة، وهو الأكبر والأشهر فيها. المدينة اتعملت سنة 2000 بقرار جمع التجمع الأول والتالت والخامس، ومساحتها حوالي 343 كيلومتر مربع."],
      ["أسعار الشقق في التجمع الخامس بتبدأ من كام في 2026؟", "{{live:prices}} السعر النهائي بيتأكد وقت الطلب."],
      ["أسعار الفلل والتاون هاوس في القاهرة الجديدة كام؟", "{{live:prices}} السعر النهائي بيتأكد وقت الطلب."],
      ["فيه وحدات استلام فوري في القاهرة الجديدة؟", "{{live:ready}}"],
      ["المونوريل بيعدي على القاهرة الجديدة؟", "أيوه. المرحلة الأولى من مونوريل شرق النيل اشتغلت يوم 6 مايو 2026 بـ16 محطة، من محطة المشير طنطاوي لحد مدينة العدالة في العاصمة الإدارية، ومارة بالقاهرة الجديدة."],
      ["القاهرة الجديدة بعيدة عن المطار ووسط البلد قد إيه؟", "حوالي 20 دقيقة لمطار القاهرة، و20 لـ30 دقيقة لمدينة نصر ومصر الجديدة، و30 دقيقة للعاصمة الإدارية، ومن 40 دقيقة لساعة لوسط البلد حسب الزحمة."],
      ["إيه أحسن منطقة في التجمع للسكن؟", "الأحياء القريبة من شارع التسعين والجامعات زي النرجس واللوتس والجولدن سكوير أكمل في الخدمات وأغلى. التجمع الأول والتالت أرخص وأهدى. وامتداد التجمع السادس أرخص في المشاريع الجديدة بس لسه بيكمل خدماته. الاختيار حسب شغلك ومدارس ولادك وميزانيتك."],
      ["التجمع الخامس ولا مستقبل سيتي؟", "التجمع أكمل في الخدمات والجامعات والإيجار بس أغلى. مستقبل سيتي أرخص في المتر ومقدماتها أقل، بس محتاجة صبر لحد ما الخدمات تكمل."],
      ["الاستثمار في التجمع الخامس مناسب؟", "التجمع من أعلى مناطق شرق القاهرة في طلب الإيجار وإعادة البيع، خصوصًا للشقق المتوسطة في كمبوندات معروفة. بس العائد مش مضمون، واختيار المطور والموقع ونوع الوحدة بيفرق أكتر من المنطقة نفسها."]
    ]
  },
  en: {
    title: ({ plural }) => `New Cairo Projects 2026 — Prices & ${plural}`,
    h1: "New Cairo & Fifth Settlement Projects 2026",
    description: ({ minFmt, plural, updated }) => `New Cairo & Fifth Settlement compounds: ${plural} from ${minFmt}${updated ? ` (updated ${updated})` : ""}. Compare districts, roads, price per m² and delivery dates.`,
    map: { heading: "New Cairo map", query: "New Cairo, Cairo Governorate, Egypt", locality: "New Cairo" },
    faq: [
      ["Are New Cairo and the Fifth Settlement the same?", "The Fifth Settlement is the largest and best-known part of New Cairo. The city was created in 2000 by merging the First, Third and Fifth Settlements and covers about 343 km²."],
      ["How much does an apartment cost in New Cairo in 2026?", "{{live:prices}} Prices are confirmed at inquiry time."],
      ["Are there ready-to-move units in New Cairo?", "{{live:ready}}"],
      ["Does the monorail serve New Cairo?", "Yes. Phase one of the East Nile monorail opened on 6 May 2026 with 16 stations from El Moshir Tantawy station to Madinet El Adala in the New Capital, passing through New Cairo."],
      ["How far is New Cairo from the airport?", "About 20 minutes by car to Cairo Airport, 20–30 minutes to Nasr City and Heliopolis and about 30 minutes to the New Capital."],
      ["How can I compare New Cairo property prices fairly?", "Keep the unit type, size, finishing and delivery date consistent, then compare the total price, down payment, installment term, extra payments and maintenance. Comparing units with different delivery or finishing can be misleading."],
      ["Where can I find New Cairo projects by developer?", "This page groups New Cairo developers and projects and links each project to its available units. Use the list to compare alternatives, then reconfirm price and availability before reserving."]
    ]
  }
};

const NORTH_COAST = {
  ar: {
    title: () => `قرى الساحل الشمالي وأسعارها 2026 | North Coast`,
    description: ({ minFmt, plural, updated }) => `قرى الساحل الشمالي من العلمين لرأس الحكمة: ${plural} بأسعار من ${minFmt}${updated ? ` (آخر تحديث ${updated})` : ""}. قارن الشاليهات والفلل وأنظمة السداد والاستلام.`,
    map: { heading: "خريطة الساحل الشمالي", query: "North Coast, Matrouh Governorate, Egypt", locality: "North Coast" },
    faq: [
      ["أسعار الشاليهات في الساحل الشمالي بتبدأ من كام في 2026؟", "{{live:prices}} السعر النهائي بيتأكد وقت الطلب."],
      ["إيه أحسن منطقة في الساحل الشمالي؟", "على حسب هدفك: العلمين وسيدي عبد الرحمن أقرب ومسكونة أكتر، والضبعة لسه أسعارها أقل نسبيًا، ورأس الحكمة الأحدث وعليها أعلى طلب بسبب مشروع مدينة رأس الحكمة، بس أبعد."],
      ["إيه هو مشروع رأس الحكمة؟", "صفقة اتوقعت في فبراير 2024 مع شركة ADQ الإماراتية لتطوير مدينة على حوالي 170 مليون متر مربع، ومدن القابضة هي المطور الرئيسي. المخطط فيه سكن وفنادق ومارينا ومنطقة حرة ومطار دولي، والاستثمارات المستهدفة حوالي 110 مليار دولار بحلول 2045."],
      ["الساحل الشمالي بعيد عن القاهرة قد إيه؟", "حوالي ساعتين ونص لـ3 ساعات بالعربية للعلمين وسيدي عبد الرحمن، وحوالي 3 لـ3.5 ساعة لرأس الحكمة عن طريق الضبعة، في الأيام العادية."],
      ["القطار السريع هيوصل الساحل إمتى؟", "الخط الأول من العين السخنة للعلمين ومطروح لسه تحت التشغيل التجريبي، ووزير النقل أعلن إن المستهدف تشغيله للركاب في يوليو 2027، والزمن المتوقع من القاهرة لمطروح ساعتين لساعتين ونص."],
      ["فيه وحدات استلام فوري في الساحل؟", "{{live:ready}}"],
      ["الإيجار في الساحل الشمالي مربح؟", "الطلب بيتركز في حوالي 3 شهور في الصيف. الشاليهات الصغيرة القريبة من البحر في قرى معروفة الأسهل في الإيجار، بس احسب العائد بعد الصيانة والفرش والإدارة، والعائد مش مضمون."],
      ["وديعة الصيانة في الساحل كام؟", "بتختلف حسب المشروع، وفي الساحل غالبًا أعلى من القاهرة، وفي بعض المشاريع بتوصل 10% من سعر الوحدة. اسأل عنها قبل الحجز."]
    ]
  },
  en: {
    title: () => `North Coast Egypt Prices & Resorts 2026 | North Coast`,
    description: ({ minFmt, plural, updated }) => `North Coast Egypt properties from Alamein to Ras El Hekma: ${plural} from ${minFmt}${updated ? ` (updated ${updated})` : ""}. Compare chalets, villas and payment plans.`,
    map: { heading: "North Coast map", query: "North Coast, Matrouh Governorate, Egypt", locality: "North Coast" },
    faq: [
      ["How much does a chalet cost on the North Coast in 2026?", "{{live:prices}} Prices are confirmed at inquiry time."],
      ["Which North Coast area is best?", "Alamein and Sidi Abdel Rahman are closer and more established, El Dabaa is relatively cheaper, and Ras El Hekma is the newest and in highest demand but furthest from Cairo."],
      ["What is the Ras El Hekma project?", "A city development signed in February 2024 with Abu Dhabi's ADQ on about 170 million m², with Modon Holding as master developer, planned housing, hotels, a marina, a free zone and an international airport, targeting about USD 110 billion of investment by 2045."],
      ["How far is the North Coast from Cairo?", "About 2.5–3 hours by car to Alamein and Sidi Abdel Rahman, and 3–3.5 hours to Ras El Hekma via the Dabaa road, on a normal day."],
      ["When will the high-speed train reach the North Coast?", "The Ain Sokhna–Alamein–Matrouh line is in trial operation, and passenger service is targeted for July 2027 according to the Transport Minister."],
      ["Are there ready-to-move units on the North Coast?", "{{live:ready}}"],
      ["Is renting out a North Coast chalet profitable?", "Demand is concentrated in about three summer months. Small chalets near the sea in known villages rent best, but calculate returns after maintenance, furnishing and management; returns are not guaranteed."]
    ]
  }
};

const SHEIKH_ZAYED = {
  ar: {
    title: () => `كمبوندات الشيخ زايد وأسعارها 2026 | Sheikh Zayed`,
    description: ({ minFmt, plural, updated }) => `كمبوندات الشيخ زايد وزايد الجديدة: ${plural} متاحة بأسعار من ${minFmt}${updated ? ` (آخر تحديث ${updated})` : ""}. قارن المناطق وسعر المتر والمطورين قبل ما تشتري.`,
    map: { heading: "خريطة الشيخ زايد", query: "Sheikh Zayed City, Giza Governorate, Egypt", locality: "Sheikh Zayed City" },
    faq: [
      ["أسعار الشقق في الشيخ زايد بتبدأ من كام في 2026؟", "{{live:prices}} السعر النهائي بيتأكد وقت الطلب."],
      ["أسعار الفلل والتاون هاوس في زايد كام؟", "{{live:prices}} السعر النهائي بيتأكد وقت الطلب."],
      ["إيه الفرق بين الشيخ زايد وزايد الجديدة؟", "الشيخ زايد القديمة مسكونة وخدماتها مكتملة والمعروض فيها أغلبه إعادة بيع أو مراحل أخيرة. زايد الجديدة امتداد المدينة على حوالي 10 آلاف فدان، وفيها أغلب الإطلاقات الجديدة، وأرخص في البداية وتقسيطها أطول."],
      ["فيه وحدات استلام فوري في الشيخ زايد؟", "{{live:ready}}"],
      ["فيه مونوريل في الشيخ زايد؟", "مونوريل غرب النيل قرب يبدأ التشغيل التجريبي، ومن محطاته المعلنة محطة مدينة الشيخ زايد ووصلة دهشور، وبيربط أكتوبر وزايد بوادي النيل."],
      ["الشيخ زايد بعيدة عن وسط البلد قد إيه؟", "حوالي 28 كيلو عن ميدان التحرير و20 كيلو عن المهندسين، يعني من 25 لـ40 دقيقة للمهندسين بالعربية حسب الزحمة على محور 26 يوليو."],
      ["الشيخ زايد ولا التجمع الخامس؟", "الاتنين مكتملين والأسعار متقاربة. لو شغلك وحياتك في غرب القاهرة زايد أوفر في الوقت، ولو في شرق القاهرة التجمع أنسب. التجمع فيه اختيارات ومشاريع أكتر."],
      ["الاستثمار في الشيخ زايد مناسب؟", "الطلب السكني في زايد ثابت، والمشاريع القريبة من المحاور والخدمات بتحافظ على سيولة إعادة بيع عالية. بس العائد مش مضمون، واختيار المطور والموقع بيفرق."]
    ]
  },
  en: {
    // Search Console (Dec 2026): 146 impressions, 1 click; title and snippet lead with prices.
    title: () => `Sheikh Zayed Compounds & Prices 2026 | Tycoons`,
    description: ({ minFmt, plural, updated, index }) => index?.avgSqm
      ? `Sheikh Zayed apartment prices 2026: median EGP ${new Intl.NumberFormat("en-US").format(index.avgSqm)}/m²${index.two ? `, ${index.two.en} from EGP ${new Intl.NumberFormat("en-US").format(index.two.from)}` : ""}. ${plural} from ${minFmt}${updated ? ` (updated ${updated})` : ""}, with installment plans.`
      : `Sheikh Zayed & New Zayed compounds: ${plural} from ${minFmt}${updated ? ` (updated ${updated})` : ""}. Compare districts, price per m², developers and delivery.`,
    map: { heading: "Sheikh Zayed map", query: "Sheikh Zayed City, Giza Governorate, Egypt", locality: "Sheikh Zayed City" },
    faq: [
      ["How much does an apartment cost in Sheikh Zayed in 2026?", "{{live:prices}} Prices are confirmed at inquiry time."],
      ["What is the difference between Sheikh Zayed and New Zayed?", "Old Sheikh Zayed is established with complete services and mostly resale supply. New Zayed is the city's extension of about 10,000 feddans, with most new launches, lower entry prices and longer plans."],
      ["Are there ready-to-move units in Sheikh Zayed?", "{{live:ready}}"],
      ["Is there a monorail in Sheikh Zayed?", "The West Nile monorail is close to trial operation, with announced stations including Sheikh Zayed City and the Dahshur link."],
      ["How far is Sheikh Zayed from Downtown Cairo?", "About 28 km from Tahrir Square and 20 km from Mohandessin, roughly 25–40 minutes to Mohandessin by car depending on traffic."],
      ["Sheikh Zayed or New Cairo?", "Both are complete with similar prices. Choose Zayed if your life is in West Cairo and New Cairo if it is in East Cairo; New Cairo has more projects to choose from."]
    ]
  }
};

module.exports = { AREA_GUIDES: { "new-cairo": NEW_CAIRO, "north-coast": NORTH_COAST, "sheikh-zayed": SHEIKH_ZAYED } };
