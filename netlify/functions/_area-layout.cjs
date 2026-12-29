"use strict";

// Structured area guide (16 Dec 2026, owner: "the template is not organised, it is all running
// text"). An area with a layout here shows its guide as fact tiles, tables and short cards instead
// of paragraphs, after the projects. Prices are never typed here: the map key and the compounds
// table read the live "from" price of each project we list.
// Block types: facts, table, cards, steps, list, p, h3, note; live ones: prices, ready (title),
// groups ([title, text, project slugs]), unnumbered. Texts may carry {{live:...}} tokens.

const PLOTS = [
  // number on MIDAR's 2026 brochure map, Arabic name, English name, developer ar, developer en, our slug
  [1, "ذا 101", "The 101", "بيوجرافي (شراكة مع المقاولون العرب)", "Biography (with Arab Contractors)", "the-101--biography-developments"],
  [2, "جرين سكوير", "Green Square", "الأهلي صبور", "Al Ahly Sabbour"],
  [3, "زيزينيا", "Zizinia", "أرديك", "ARDIC", "zizina-mostakbal--ardic"],
  [4, "لافينير", "L'Avenir", "الأهلي صبور", "Al Ahly Sabbour"],
  [5, "نيوبوليس", "Neopolis", "وادي دجلة", "Wadi Degla"],
  [6, "أريا", "Aria", "الأهلي صبور", "Al Ahly Sabbour"],
  [7, "لا ميرادا", "La Mirada", "جراند بلازا", "Grand Plaza"],
  [8, "تالدا", "Talda", "التعمير والإسكان للاستثمار العقاري", "Al Taameer Wal Iskan"],
  [9, "بلوم فيلدز", "Bloomfields", "تطوير مصر", "Tatweer Misr", "bloomfields--tatweer-misr"],
  [10, "أوديسيا", "The City of Odyssia", "الأهلي صبور", "Al Ahly Sabbour"],
  [11, "كوميونيتيز 190", "Communities 190", "", ""],
  [12, "هاب تاون", "HAPTown", "حسن علام", "Hassan Allam"],
  [13, "إل بوسكو سيتي", "Il Bosco City", "مصر إيطاليا", "Misr Italia"],
  [14, "نيوم مستقبل سيتي", "Nyoum", "المطورون العرب القابضة", "Arab Developers Holding", "nyoum-mostaqbal-city--arab-developers-holding"],
  [15, "بيتا جرينز", "Beta Greens", "بيتا إيجيبت", "Beta Egypt"],
  [16, "ماونتن فيو أليفا", "Mountain View Aliva", "ماونتن فيو", "Mountain View", "mountain-view-aliva--mountain-view"],
  [17, "ريد", "Red", "كورنرستون", "Cornerstone", "red--cornerstone-development"],
  [18, "آت إيست", "At East", "الأهلي صبور", "Al Ahly Sabbour", "at-east--al-ahly-sabbour"],
  [19, "أرض من غير اسم مشروع معلن", "Unnamed plot", "TAW", "TAW"],
  [20, "بارك سنترال", "Park Central", "حسن علام", "Hassan Allam", "park-central-terraces--hassan-allam"],
  [21, "كوكون", "KUKŪN", "ذا لاند ديفلوبرز", "The Land Developers"],
  [22, "ذا بترفلاي", "The Butterfly", "مدينة مصر", "Madinet Masr", "the-butterfly--madinet-masr"],
  [23, "سمو بوليفارد", "Sumou Boulevard", "أدير وباراجون", "Adeer and Paragon"],
  [24, "سيتيزن", "cityzen", "القمزي", "Al Qamzi", "cityzen--al-qamzi-developments"],
];

// Well-known projects that carry no number on that map.
const UNNUMBERED = [
  ["سراي", "Sarai", "مدينة مصر", "Madinet Masr", "sarai--madinet-masr"],
  ["إيست فيل", "Eastvale", "سوديك", "SODIC", "eastvale--sodic"],
  ["كابيتال جاردنز", "Capital Gardens", "بالم هيلز", "Palm Hills", "capital-gardens--palm-hills"],
  ["سينز", "SCENES", "تطوير مصر", "Tatweer Misr", "scenes--tatweer-misr"],
  ["ذا جريت لون", "The Great Lawn", "حسن علام", "Hassan Allam", "the-great-lawn--hassan-allam"],
  ["ذا فاليز", "The Valleys", "حسن علام", "Hassan Allam", "the-valleys--hassan-allam"],
  ["روزيل", "Rosail", "خالد صبري القابضة", "Khaled Sabry Holding", "rosail--khaled-sabry-holding"],
  ["مونارك ريزيدنس", "Monark Residence", "رويال للتطوير العقاري", "Royal Development", "monark-residence--royal-development"],
  ["مونتي نابوليوني", "Montenapoleone", "ريبورتاج", "Reportage", "montenapoleone--reportage-properties"],
  ["ميفيدا جاردنز", "Mivida Gardens", "إعمار مصر", "Emaar Misr"],
];

const { AREA_LAYOUT_GUIDES } = require("./_area-layout-guides.cjs");

const AREA_LAYOUTS = {
  ...AREA_LAYOUT_GUIDES,
  "mostakbal-city": {
    plots: PLOTS,
    unnumbered: UNNUMBERED,
    ar: {
      map: {
        heading: "خريطة المستقبل سيتي بالمشاريع PDF",
        lead: "خريطة مدار الرسمية (طبعة 2026) فيها 24 قطعة مرقّمة في المرحلة الأولى والتالتة والرابعة. ده مفتاح الأرقام، ومعاه سعر البداية للمشاريع المتاحة عندنا.",
        keyHeading: "خريطة مشاريع المستقبل سيتي والمطورين",
        keyNote: "المشروع الواحد ممكن ياخد أكتر من قطعة، زي أليفا وأوديسيا. حدود كل مشروع بتتأكد من الماستر بلان الرسمي للمطور.",
        file: "/reports/mostakbal-city-map-2026-ar.pdf",
        fileLabel: "حمّل دليل الخريطة PDF",
        fileNote: "دليل من صفحتين فيه الـ24 قطعة بأسامي المشاريع والمطورين، والطرق اللي حوالين المدينة. وصورة الماستر بلان الرسمية بنبعتهالك على واتساب.",
        pdf: "ابعتلي الخريطة الرسمية على واتساب",
        pdfMessage: "عايز خريطة مستقبل سيتي بالمشاريع PDF",
        unnumberedHeading: "مشاريع معروفة مالهاش رقم على الخريطة",
      },
      sections: [
        { heading: "مستقبل سيتي في سطور", blocks: [
          { facts: [["المساحة", "حوالي 5,200 فدان"], ["المطور الرئيسي", "مدار"], ["المطورين", "أكتر من 30 شركة"], ["المشاريع", "52 مشروع"], ["المكان", "طريق السويس، بين الكيلو 46 و51"], ["جيرانها", "مدينتي والشروق والعاصمة الإدارية"]] },
          { p: "مدار مسؤولة عن المخطط العام والطرق والمرافق، وبتبيع الأراضي لمطورين بيبنوا عليها كمبوندات كاملة. علشان كده الفرق بين مشروع ومشروع جوه نفس المدينة كبير في الموقع والتسليم والسعر." },
        ] },
        { heading: "موقع مستقبل سيتي فين؟", blocks: [
          { p: "في شرق القاهرة على طريق القاهرة–السويس، ومحاطة بأربع محاور: طريق السويس، والدائري الأوسطي، والدائري الإقليمي، ومحور الأمل." },
          { h3: "أهم الأماكن القريبة من مستقبل سيتي" },
          { table: { head: ["المكان", "الوقت التقريبي بالعربية"], rows: [["مدينتي", "جنبها على طول"], ["الرحاب والشروق", "دقايق"], ["التجمع الخامس", "حوالي 10 دقايق"], ["الجامعة الأمريكية", "10 لـ 15 دقيقة"], ["العاصمة الإدارية", "10 لـ 15 دقيقة"], ["مطار القاهرة", "حوالي 20 دقيقة"], ["شارع التسعين وكايرو فستيفال", "20 لـ 30 دقيقة"], ["مدينة بدر", "25 لـ 30 دقيقة"], ["العين السخنة", "45 لـ 60 دقيقة"]] } },
          { note: "الأوقات في الأيام العادية، وبتختلف حسب مكان المشروع جوه المدينة. مفيش محطة مونوريل أو قطار خفيف جوه المدينة لحد دلوقتي، وأقرب المحطات ناحية العاصمة." },
        ] },
        { heading: "الماستر بلان ومراحل مستقبل سيتي", blocks: [
          { table: { head: ["المرحلة", "المساحة", "فيها إيه"], rows: [["الأولى", "1,435 فدان", "الأقدم، وقريبة من المدارس، وفيها ڤايبز"], ["التالتة", "1,548 فدان", "سكني ومنطقة ميركاتو التجارية"], ["الرابعة", "1,806 فدان", "مناطق سكنية جديدة"]] } },
          { cards: [["المراحل الأقدم", ["أقرب للتسليم غالبًا", "فيها جيران وخدمات شغالة"]], ["المراحل الجديدة", ["أرخص في البداية وتقسيطها أطول", "الخدمات حواليها لسه بتتبني"]]] },
          { note: "قبل ما تحجز، اطلب مكان المشروع على الماستر بلان الحالي، وأقرب مدخل ليه، والمسافة لأقرب خدمة شغالة فعلًا." },
        ] },
        { heading: "الخدمات في مستقبل سيتي: اللي اتعمل واللي بيتبني", blocks: [
          { cards: [
            ["شغال دلوقتي", ["ميركاتو: مول مفتوح وخدمات على حوالي 22 فدان، وفيه نقطة شرطة", "ڤايبز: حوالي 17.5 فدان وفيه صالة بادل مغطاة", "مدارس دولية جوه المدينة", "خدمات خاصة جوه الكمبوندات الكبيرة"]],
            ["بيتبني", ["مسجد كبير على حوالي 7 فدان يسع 5,000 مصلي", "أورانج بارك: حديقة على حوالي 36 فدان فيها مسرح مفتوح", "نادي رياضي على 42 لـ 45 فدان مع شركة تابعة لسبورتنج، ومرحلته الأولى مخطط تفتح في النص الأول من 2027"]],
            ["لسه برة المدينة", ["المستشفيات الكبيرة والجامعات: الأقرب في التجمع الخامس والشروق ومدينتي"]],
          ] },
        ] },
        { heading: "كمبوندات ومولات المستقبل سيتي بأساميها", blocks: [
          { unnumbered: true },
          { h3: "المولات والمشاريع التجارية" },
          { table: { head: ["المول", "المطور", "تفاصيل"], rows: [["ميركاتو (Mercato)", "مدار", "مول مفتوح في المرحلة التالتة"], ["كوفلو أو كوفولو (Coflow)", "تطوير مصر", "جوه بلوم فيلدز: مكاتب وعيادات ومحلات"], ["مونتي نابوليوني (Via Montenapoleone)", "ريبورتاج", "تجاري وإداري وطبي ومعاه سكني"], ["ميوز (Muse)", "المطورون العرب القابضة", "مول تجاري"], ["بالس (Pulse)", "ميلي للتطوير", "التسليم المعلن 2027"]] } },
          { note: "كوكون من ذا لاند ديفلوبرز على حوالي 6 كيلو من طريق السويس، قريب من بلوم فيلدز وتالدا، والتسليم المعلن حوالي 2030. ولو مشروعك مش في القايمة، ابعتلنا اسمه على واتساب." },
        ] },
        { heading: "أسعار مشاريع مستقبل سيتي 2026", blocks: [
          { p: "{{live:asof}}" },
          { prices: true },
          { note: "الفرق بين مشروعين في نفس النوع والمساحة غالبًا بيرجع للمطور، والقرب من الخدمات، وميعاد التسليم، والتشطيب." },
        ] },
        { heading: "أنظمة السداد في مستقبل سيتي ومثال للقسط", blocks: [
          { p: "جدول أقل مقدم وأطول تقسيط لكل مشروع موجود فوق في مؤشر الأسعار. وده مثال لشقة بـ 8.3 مليون بمقدم 5% على 10 سنين:" },
          { facts: [["المقدم", "حوالي 415 ألف جنيه"], ["الباقي", "حوالي 7.9 مليون"], ["كل 3 شهور", "حوالي 197 ألف"], ["في الشهر", "حوالي 66 ألف"]] },
          { h3: "اسأل قبل ما تقارن نظامين" },
          { list: ["السعر ده تقسيط ولا كاش؟", "فيه دفعة عند الاستلام أو دفعات سنوية أكبر؟", "وديعة الصيانة كام؟"] },
        ] },
        { heading: "التسليم في مستقبل سيتي", blocks: [
          { cards: [["محتاج تسكن قريب", ["دوّر على وحدة جاهزة أو استلامها خلال سنة أو سنتين", "زور المرحلة المسكونة في نفس المشروع", "هاب تاون من المشاريع اللي جزء كبير منها اتسلم"]], ["مش مستعجل", ["المراحل الجديدة سعرها أقل وتقسيطها أطول", "التسليم في أغلبها مقسم بين 2026 و2030"]]] },
          { ready: "وحدات جاهزة للاستلام في مستقبل سيتي" },
        ] },
        { heading: "مستقبل سيتي مناسبة لمين؟", blocks: [
          { cards: [["للسكن", ["عيلة عايزة كمبوند كبير بمساحات خضرا وسعر أقل من التجمع", "مش مانع تستخدم العربية كل يوم"]], ["للاستثمار", ["الشقق الصغيرة والمتوسطة عند مطور معروف أسهل في إعادة البيع", "العائد مش مضمون، والإيجار محدود في المراحل الجديدة"]], ["عيوب لازم تحسبها", ["مساحات كبيرة لسه بتتبني", "المواصلات العامة محدودة", "مستوى الخدمات بيختلف من مرحلة لمرحلة", "منافسة كبيرة في إعادة البيع"]]] },
        ] },
        { heading: "أنواع الوحدات في مستقبل سيتي", blocks: [
          { table: { head: ["النوع", "المساحة التقريبية", "مناسب لـ"], rows: [["ستوديو وشقة صغيرة", "40 لـ 70 م²", "أرخص نقطة دخول"], ["شقة غرفتين أو تلاتة", "90 لـ 160 م²", "سكن عيلة وإعادة بيع"], ["آي فيلا", "بتختلف حسب المشروع", "جنينة أو روف في عمارة صغيرة"], ["تاون هاوس وتوين هاوس", "150 لـ 280 م²", "بيت بجنينة بأقل من سعر الفيلا"], ["فيلا مستقلة", "أكتر من 300 م²", "أعلى خصوصية"]] } },
          { note: "أغلب الوحدات بتتسلم نص تشطيب أو من غير تشطيب داخلي، وفيه مشاريع متشطبة بالكامل زي مشاريع حسن علام. دخّل سعر التشطيب في المقارنة." },
        ] },
        { heading: "مستقبل سيتي ولا التجمع الخامس ولا العاصمة الإدارية؟", blocks: [
          { table: { head: ["", "مستقبل سيتي", "التجمع الخامس", "العاصمة الإدارية"], rows: [["الخدمات", "بتكمل", "الأكمل", "بتكمل"], ["سعر المتر", "أقل من التجمع", "أعلى من مستقبل سيتي", "بيختلف حسب الحي"], ["التقسيط", "من الأطول", "المقدم غالبًا أكبر", "بيختلف حسب المشروع"], ["السكن الفعلي", "في المراحل القديمة", "مناطق كتير مسكونة", "لسه بيبدأ"], ["أنسب لـ", "سعر أقل وصبر شوية", "سكن قريب أو إيجار", "شغلك في العاصمة"]] } },
        ] },
        { heading: "إزاي تختار مشروعك في مستقبل سيتي", blocks: [
          { steps: ["حدد الميزانية كاملة: المقدم والقسط والتشطيب.", "حدد هتسكن إمتى، لأن ده بيحدد المرحلة.", "اختار 3 مشاريع وقارن نفس النوع ونفس المساحة تقريبًا.", "اسأل عن مكان المشروع والمسافة لطريق السويس والخدمات الشغالة.", "راجع سجل تسليم المطور.", "زور الموقع قبل ما تمضي."] },
          { p: "ابعتلنا الميزانية ونوع الوحدة على واتساب ونقارنلك المشاريع ونأكدلك آخر سعر من المطور." },
        ] },
      ],
    },
    en: {
      map: {
        heading: "Mostakbal City map with projects",
        lead: "MIDAR's official 2026 map numbers 24 plots across phases one, three and four. This is the key, with the starting price of every project we list.",
        keyHeading: "Mostakbal City projects and developers map",
        keyNote: "One project can cover several plots, as Aliva and Odyssia do. Confirm each project's boundaries on the developer's official master plan.",
        file: "/reports/mostakbal-city-map-2026-en.pdf",
        fileLabel: "Download the map key (PDF)",
        fileNote: "Two pages with all 24 plots, their projects and developers, and the roads around the city. We send the official master plan image on WhatsApp.",
        pdf: "Send me the official map on WhatsApp",
        pdfMessage: "I would like the Mostakbal City map with projects as a PDF",
        unnumberedHeading: "Well-known projects without a number on the map",
      },
      sections: [
        { heading: "Mostakbal City at a glance", blocks: [
          { facts: [["Area", "About 5,200 feddans"], ["Master developer", "MIDAR"], ["Developers", "More than 30"], ["Projects", "52"], ["Location", "Suez Road, km 46 to 51"], ["Neighbours", "Madinaty, El Shorouk, New Capital"]] },
          { p: "MIDAR handles the master plan, roads and utilities, and sells land to developers who build full compounds on it. That is why two projects in the same city can differ a lot in location, delivery and price." },
        ] },
        { heading: "Where is Mostakbal City?", blocks: [
          { p: "In East Cairo on the Cairo–Suez Road, framed by four roads: the Suez Road, the Middle Ring Road, the Regional Ring Road and the Al-Amal Axis." },
          { h3: "What is near Mostakbal City" },
          { table: { head: ["Place", "Approximate drive"], rows: [["Madinaty", "Next door"], ["Rehab and El Shorouk", "Minutes"], ["Fifth Settlement", "About 10 minutes"], ["American University in Cairo", "10–15 minutes"], ["New Administrative Capital", "10–15 minutes"], ["Cairo International Airport", "About 20 minutes"], ["90th Street and Cairo Festival City", "20–30 minutes"], ["Badr City", "25–30 minutes"], ["Ain Sokhna", "45–60 minutes"]] } },
          { note: "Times are for a normal day and depend on where the project sits. There is no monorail or LRT station inside the city yet; the nearest ones are on the New Capital side." },
        ] },
        { heading: "Mostakbal City master plan and phases", blocks: [
          { table: { head: ["Phase", "Area", "What is there"], rows: [["One", "1,435 feddans", "The oldest, near the schools, with Vibes"], ["Three", "1,548 feddans", "Homes and the Mercato commercial area"], ["Four", "1,806 feddans", "New residential districts"]] } },
          { cards: [["Older phases", ["Usually closer to delivery", "Neighbours and open services"]], ["Newer phases", ["Lower starting prices and longer plans", "Services around them still being built"]]] },
          { note: "Before reserving, ask for the project's position on the current master plan, its nearest entrance and the distance to the nearest service that is actually open." },
        ] },
        { heading: "Services in Mostakbal City: open and under construction", blocks: [
          { cards: [
            ["Open now", ["Mercato: an open-air mall of about 22 feddans with a police station", "Vibes: about 17.5 feddans with an indoor padel hall", "International schools inside the city", "Private services inside the large compounds"]],
            ["Under construction", ["A grand mosque on about 7 feddans for 5,000 worshippers", "Orange Park: about 36 feddans with an open-air theatre", "A sports club on 42–45 feddans with a company owned by Alexandria Sporting Club; phase one planned for the first half of 2027"]],
            ["Still outside the city", ["Large hospitals and universities: the nearest are in the Fifth Settlement, El Shorouk and Madinaty"]],
          ] },
        ] },
        { heading: "Mostakbal City compounds and malls by name", blocks: [
          { unnumbered: true },
          { h3: "Malls and commercial projects" },
          { table: { head: ["Mall", "Developer", "Details"], rows: [["Mercato", "MIDAR", "Open-air mall in phase three"], ["Coflow", "Tatweer Misr", "Inside Bloomfields: offices, clinics and shops"], ["Via Montenapoleone", "Reportage", "Retail, offices and clinics with homes"], ["Muse", "Arab Developers Holding", "Retail mall"], ["Pulse", "Melee Developments", "Announced delivery in 2027"]] } },
          { note: "KUKŪN by The Land Developers is about 6 km from the Suez Road, near Bloomfields and Talda, with an announced delivery around 2030. If your project is not listed, send us its name on WhatsApp." },
        ] },
        { heading: "Mostakbal City prices 2026", blocks: [
          { p: "{{live:asof}}" },
          { prices: true },
          { note: "Differences between similar units usually come from the developer, proximity to open services, the delivery date and the finishing." },
        ] },
        { heading: "Payment plans in Mostakbal City, with an example", blocks: [
          { p: "The lowest down payment and longest plan of each project are in the price index above. An example for an EGP 8.3 million apartment with 5% down over 10 years:" },
          { facts: [["Down payment", "About EGP 415,000"], ["Remaining", "About EGP 7.9 million"], ["Per quarter", "About EGP 197,000"], ["Per month", "About EGP 66,000"]] },
          { h3: "Ask before comparing two plans" },
          { list: ["Is this an installment price or a cash price?", "Is there a payment on delivery or larger yearly payments?", "How much is the maintenance deposit?"] },
        ] },
        { heading: "Delivery in Mostakbal City", blocks: [
          { cards: [["You need to move in soon", ["Look for a ready unit or delivery within a year or two", "Visit the inhabited phase of the same project", "A large part of HAPTown has been handed over"]], ["You can wait", ["Newer phases cost less and have longer plans", "Most deliver in phases between 2026 and 2030"]]] },
          { ready: "Ready-to-move homes in Mostakbal City" },
        ] },
        { heading: "Who is Mostakbal City for?", blocks: [
          { cards: [["To live in", ["Families who want a large green compound for less than the Fifth Settlement", "You do not mind driving daily"]], ["To invest", ["Small and mid-size apartments from known developers are easier to resell", "Returns are not guaranteed and rent is limited in new phases"]], ["Drawbacks to weigh", ["Large areas still being built", "Limited public transport", "Service levels differ between phases", "Strong competition on resale"]]] },
        ] },
        { heading: "Unit types in Mostakbal City", blocks: [
          { table: { head: ["Type", "Approximate size", "Good for"], rows: [["Studio and small apartment", "40–70 m²", "Cheapest entry point"], ["Two or three bedrooms", "90–160 m²", "Families and resale"], ["i-Villa", "Varies by project", "A garden or roof in a low building"], ["Townhouse and twin house", "150–280 m²", "A house with a garden for less than a villa"], ["Standalone villa", "Above 300 m²", "Most privacy"]] } },
          { note: "Most units are delivered semi-finished or core and shell, while some projects are fully finished, such as Hassan Allam's. Add finishing costs to the comparison." },
        ] },
        { heading: "Mostakbal City, the Fifth Settlement or the New Capital?", blocks: [
          { table: { head: ["", "Mostakbal City", "Fifth Settlement", "New Capital"], rows: [["Services", "Being completed", "Most complete", "Being completed"], ["Price per m²", "Below the Fifth Settlement", "Above Mostakbal City", "Varies by district"], ["Payment plans", "Among the longest", "Usually a larger down payment", "Varies by project"], ["Lived in", "In the older phases", "Many lived-in districts", "Only starting"], ["Best for", "A lower price and some patience", "Moving in soon or renting out", "Working in the New Capital"]] } },
        ] },
        { heading: "How to choose your Mostakbal City project", blocks: [
          { steps: ["Set the full budget: down payment, installments and finishing.", "Decide when you will move in, because that decides the phase.", "Shortlist three projects and compare the same type and similar size.", "Ask where the project sits, its distance to the Suez Road and which services are open.", "Check the developer's delivery record.", "Visit the site before signing."] },
          { p: "Send us your budget and unit type on WhatsApp and we will compare the projects for you and confirm the latest price with the developer." },
        ] },
      ],
    },
  },
};

const LAYOUT_CSS = ".gs{margin:18px 0;padding:22px 24px;border:1px solid var(--line);border-radius:20px;background:#fff}.gs>h2{margin:0 0 12px;font-size:23px;line-height:1.5}.gs h3{margin:20px 0 10px;font-size:17px}.gs p{margin:0 0 12px;max-width:78ch}.gs .note{margin:12px 0 0}.gs>:last-child{margin-bottom:0}"
  + ".gp p{font-size:14.5px}.gc.gp ul{list-style:none;padding:0}.gp li{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid var(--line);margin:0}.gp li a{font-weight:700}"
  + ".gf{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 14px}.gf div{padding:12px 14px;border-radius:14px;background:var(--warm)}.gf dt{font-size:12.5px;color:var(--muted)}.gf dd{margin:2px 0 0;font-weight:800;line-height:1.5}"
  + ".gc{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;margin:0 0 12px}.gc div{padding:14px 16px;border:1px solid var(--line);border-radius:16px;background:var(--warm)}.gc h3{margin:0 0 8px;font-size:16px}.gc ul,.gs ul.gl{margin:0;padding-inline-start:18px}.gc li,.gl li{margin:0 0 6px}"
  + ".gs ol.gst{list-style:none;counter-reset:s;margin:0 0 12px;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px}.gst li{counter-increment:s;display:flex;gap:10px;align-items:flex-start}.gst li:before{content:counter(s);flex:none;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#14352a;color:#fff;font-weight:800;font-size:13px}"
  + ".gs .table{margin:0 0 12px;border-radius:14px}.gs .table table{min-width:0}.gs .table th,.gs .table td{padding:10px 12px;font-size:14.5px;vertical-align:top}.gs .table tr:last-child>*{border-bottom:0}.gs .plot{width:46px;text-align:center;font-weight:800}.gs td a,.gs tbody th a{font-weight:800}.gs small.en{display:block;color:var(--muted);font-weight:400}.gs .num{white-space:nowrap}"
  + "#map iframe{display:block;width:100%;height:380px;border:0;border-radius:16px}.keys{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start}.keys .table{margin:0}.prose.pindex{max-width:none}.maplinks{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.maplinks a{padding:9px 16px;border-radius:999px;font-weight:700;font-size:14px;text-decoration:none;border:1px solid var(--line);background:#fff}.maplinks a.w{background:#e9f7ef;color:#137a3f;border-color:#bfe6cf}"
  + ".faqs details{border:1px solid var(--line);border-radius:14px;background:#fff;margin:0 0 8px}.faqs summary{cursor:pointer;list-style:none;padding:13px 16px;display:flex;justify-content:space-between;gap:12px;align-items:center}.faqs summary::-webkit-details-marker{display:none}.faqs summary:after{content:\"+\";flex:none;font-size:22px;line-height:1;color:#8a6630}.faqs details[open] summary:after{content:\"–\"}.faqs h3{margin:0;font-size:16px;line-height:1.6}.faqs details p{margin:0;padding:0 16px 14px;max-width:80ch}"
  + "@media(max-width:800px){.gs{padding:16px 14px;border-radius:16px}.gs>h2{font-size:20px}.pindex .table table{min-width:0}.pindex .table th,.pindex .table td{padding:9px 7px;font-size:12.5px}.prose.pindex h2{font-size:24px}nav.toc.toc{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch}nav.toc.toc>*{flex:none}.keys{grid-template-columns:1fr;gap:10px}.keys table{table-layout:fixed}.keys th:nth-child(1),.keys td:nth-child(1){width:38px}.keys th:nth-child(4),.keys td:nth-child(4){width:86px}#map iframe{height:280px}.gs .table th,.gs .table td{padding:9px 8px;font-size:13px}.gs .plot{width:32px}.gf{grid-template-columns:1fr 1fr}}";

/**
 * @param helpers escapeHtml, fill (live tokens), findProject(slug), minPrice(project), money(number),
 *   whatsapp (number), prices: [{ name, from, typical, size, perM2 }]
 */
function layoutRenderer(slug, lang, helpers) {
  const layout = AREA_LAYOUTS[slug];
  const copy = layout && layout[lang];
  if (!copy) return null;
  const ar = lang === "ar";
  const { escapeHtml: esc, intro = [], fill, findProject, minPrice, money, whatsapp, prices = [], ready = [], developerName = (project) => project.developer } = helpers;
  const projectLink = (project) => `<a href="${ar ? "" : "/en"}/projects/${esc(project.slug)}">${esc(project.name)}</a>`;
  const t = (value) => esc(fill(value));
  const tableHtml = (head, rows) => `<div class="table"><table><thead><tr>${head.map((cell) => `<th scope="col">${cell}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  // Name cell: linked to our project page when we list the project, with the other language under it.
  const nameCell = (nameAr, nameEn, projectSlug) => {
    const project = projectSlug ? findProject(projectSlug) : null;
    const main = esc(ar ? nameAr : nameEn);
    const label = project ? `<a href="${ar ? "" : "/en"}/projects/${esc(project.slug)}">${main}</a>` : main;
    const from = project ? minPrice(project) : 0;
    return { label: `${label}${ar && nameEn !== nameAr ? `<small class="en" lang="en">${esc(nameEn)}</small>` : ""}`, price: from ? `<span class="num">${esc(money(from))}</span>` : "—" };
  };
  const priceHead = ar ? "يبدأ من (جنيه)" : "From (EGP)";
  const heads = [ar ? "المشروع" : "Project", ar ? "المطور" : "Developer", priceHead];
  const unnumbered = () => `<h3>${esc(copy.map.unnumberedHeading)}</h3>${tableHtml(heads, layout.unnumbered.map(([nameAr, nameEn, devAr, devEn, projectSlug]) => {
    const cell = nameCell(nameAr, nameEn, projectSlug);
    return `<tr><th scope="row">${cell.label}</th><td>${esc(ar ? devAr : devEn)}</td><td>${cell.price}</td></tr>`;
  }))}`;
  const block = (item) => {
    if (item.p) return `<p>${t(item.p)}</p>`;
    if (item.h3) return `<h3>${t(item.h3)}</h3>`;
    if (item.note) return `<p class="note">${t(item.note)}</p>`;
    if (item.facts) return `<dl class="gf">${item.facts.map(([label, value]) => `<div><dt>${t(label)}</dt><dd>${t(value)}</dd></div>`).join("")}</dl>`;
    if (item.list) return `<ul class="gl">${item.list.map((line) => `<li>${t(line)}</li>`).join("")}</ul>`;
    if (item.steps) return `<ol class="gst">${item.steps.map((line) => `<li><span>${t(line)}</span></li>`).join("")}</ol>`;
    if (item.cards) return `<div class="gc">${item.cards.map(([title, lines]) => `<div><h3>${t(title)}</h3><ul>${lines.map((line) => `<li>${t(line)}</li>`).join("")}</ul></div>`).join("")}</div>`;
    if (item.table) return tableHtml(item.table.head.map(t), item.table.rows.map((row) => `<tr>${row.map((cell, index) => (index ? `<td>${t(cell)}</td>` : `<th scope="row">${t(cell)}</th>`)).join("")}</tr>`));
    if (item.groups) return `<div class="gc gp">${item.groups.map(([title, text, slugs]) => {
      const found = slugs.map(findProject).filter(Boolean);
      return `<div><h3>${t(title)}</h3><p>${t(text)}</p>${found.length ? `<ul>${found.map((project) => `<li>${projectLink(project)}${minPrice(project) ? `<span class="num">${esc(money(minPrice(project)))}</span>` : ""}</li>`).join("")}</ul>` : ""}</div>`;
    }).join("")}</div><p class="note">${ar ? "الرقم جنب كل مشروع هو سعر البداية بالجنيه عندنا دلوقتي." : "The figure next to each project is its starting price with us now, in EGP."}</p>`;
    if (item.ready) {
      if (!ready.length) return "";
      return `<h3>${t(item.ready)}</h3>${tableHtml(heads, ready.slice(0, 12).map(({ project, from }) => `<tr><th scope="row">${projectLink(project)}</th><td>${esc(developerName(project))}</td><td class="num">${esc(money(from))}</td></tr>`))}<p class="note">${ar ? "الأسعار للوحدات الجاهزة بس، وبتتحدّث أوتوماتيك." : "Prices are for the ready units only and update automatically."}</p>`;
    }
    if (item.unnumbered) return unnumbered();
    if (item.prices) {
      if (!prices.length) return "";
      return tableHtml([ar ? "النوع" : "Type", priceHead, ar ? "السعر الشائع" : "Typical price", ar ? "المساحة الشائعة" : "Typical size"], prices.map((row) => `<tr><th scope="row">${esc(row.name)}</th><td class="num">${esc(money(row.from))}</td><td class="num">${esc(money(row.typical))}</td><td class="num">${row.size ? `${row.size} ${ar ? "م²" : "m²"}` : "—"}${row.perM2 ? `<small class="en">${esc(money(row.perM2))} ${ar ? "للمتر" : "per m²"}</small>` : ""}</td></tr>`));
    }
    return "";
  };
  const mapHtml = ({ query }) => {
    const m = copy.map;
    const rows = layout.plots.map(([number, nameAr, nameEn, devAr, devEn, projectSlug]) => {
      const cell = nameCell(nameAr, nameEn, projectSlug);
      return `<tr><td class="plot">${number}</td><th scope="row">${cell.label}</th><td>${esc((ar ? devAr : devEn) || "—")}</td><td>${cell.price}</td></tr>`;
    });
    return `<section class="gs" id="map"><h2>${esc(m.heading)}</h2><p>${esc(m.lead)}</p><iframe title="${esc(m.heading)}" src="https://www.google.com/maps?q=${encodeURIComponent(query)}&amp;hl=${lang}&amp;output=embed" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe><div class="maplinks">${m.file ? `<a class="w" href="${m.file}" download>${esc(m.fileLabel)}</a>` : ""}<a class="w" href="https://wa.me/${whatsapp}?text=${encodeURIComponent(m.pdfMessage)}" rel="noopener">${esc(m.pdf)}</a><a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(query)}" target="_blank" rel="noopener">${ar ? "افتح الخريطة على Google Maps" : "Open in Google Maps"}</a></div>${m.fileNote ? `<p class="note">${esc(m.fileNote)}</p>` : ""}<h3>${esc(m.keyHeading)}</h3><div class="keys">${[rows.slice(0, 12), rows.slice(12)].map((part) => tableHtml([ar ? "رقم" : "No.", ...heads], part)).join("")}</div><p class="note">${esc(m.keyNote)}</p></section>`;
  };
  const guideHtml = copy.sections.map((section, index) => `<section class="gs"><h2>${t(section.heading)}</h2>${section.blocks.map(block).join("")}${index ? "" : intro.map((line) => `<p>${esc(line)}</p>`).join("")}</section>`).join("");
  return { mapHtml: copy.map ? mapHtml : null, guideHtml };
}

module.exports = { AREA_LAYOUTS, LAYOUT_CSS, PLOTS, UNNUMBERED, layoutRenderer };
