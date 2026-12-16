"use strict";

// Structured guides of New Cairo, the North Coast and Sheikh Zayed (Dec 2026), same block types as
// Mostakbal City in _area-layout.cjs. Only place facts are typed here (roads, distances, services).
// Prices, down payments, years and ready units are never typed: they come from the live blocks
// {prices}, {ready}, {groups} and the price index at the top of the page.

const NC_FIFTH = ["hydepark-new-cairo--hydepark-developments", "mountain-view-icity-new-cairo--mountain-view", "mountain-view-1-1--mountain-view", "palm-hills-new-cairo--palm-hills-developments", "97-hills--palm-hills-developments"];
const NC_GOLDEN = ["villette--sodic", "solay--living-yards-developments", "fifth-square--marasem", "el-patio-oro--la-vista-developments"];
const NC_SIXTH = ["crescent-walk--marakez", "el-patio-vida--la-vista-developments", "el-patio-riva--la-vista-developments", "nest--n-developments"];
const NS_ALAMEIN = ["downtown-new-alamein--city-edge-developments", "il-latini-sed--saudi-egyptian-developers-sed", "blu-stays-the-island--housing-and-development-properties-hdp"];
const NS_SIDI = ["mountain-view-crysta--mountain-view", "bianchi-ilios--al-borouj-misr-developments-group-abm", "zoya-ghazala-bay--lmd", "la-vista-cascada--la-vista-developments"];
const NS_DABAA = ["seazen--al-qamzi-developments", "d-o-s-e--akam-alrajhi-developments", "la-vista-bay-east--la-vista-developments"];
const NS_HEKMA = ["fouka-bay--tatweer-misr", "salt--tatweer-misr", "hacienda-ras-el-hekma--palm-hills", "mountain-view-ras-el-hekma--mountain-view", "jefaira--inertia-egypt", "the-med--people-places", "direction-white--arabella", "la-vista-ras-el-hikma--la-vista-developments"];
const SZ_OLD = ["allegria-residence--sodic", "forty-west--sodic", "mountain-view-4--mountain-view"];
const SZ_NEW = ["the-estates--sodic", "vye--sodic", "karmell--sodic", "sodic-464-acre--sodic", "jirian--palm-hills-developments", "rivers--tatweer-misr", "solana-west--ora"];

const PAY_AR = { cards: [["اسأل قبل ما تمضي", ["فيه دفعة تانية بعد المقدم بشهور؟", "فيه دفعة عند الاستلام؟", "وديعة الصيانة كام؟", "ميعاد الاستلام مكتوب في العقد مش في الإعلان؟"]], ["جاهز ولا تحت الإنشاء؟", ["الجاهز: غالبًا مقدمه أعلى وتقسيطه أقصر، وبيوفر الإيجار ومخاطرة التأخير", "تحت الإنشاء: أرخص في البداية وتقسيطه أطول، بس راجع سجل تسليم المطور"]]] };
const PAY_EN = { cards: [["Ask before signing", ["Is there a second payment a few months after the down payment?", "Is there a payment on delivery?", "How much is the maintenance deposit?", "Is the delivery date in the contract, not only in the ad?"]], ["Ready or off-plan?", ["Ready: usually a higher down payment and a shorter plan, with no rent or delay risk", "Off-plan: cheaper at the start with a longer plan, so check the developer's delivery record"]]] };
const PLANS_AR = { p: "أقل مقدم وأطول تقسيط لكل مشروع في جدول مؤشر الأسعار فوق، وبيتحدّث مع كل تغيير." };
const PLANS_EN = { p: "The lowest down payment and longest plan of each project are in the price index table above, updated with every change." };

const AREA_LAYOUT_GUIDES = {
  "new-cairo": {
    ar: { sections: [
      { heading: "القاهرة الجديدة في سطور", blocks: [
        { facts: [["المكان", "شرق القاهرة"], ["المساحة", "حوالي 343 كم²"], ["اتأسست", "سنة 2000"], ["بتضم", "التجمع الأول والتالت والخامس"], ["المطار", "حوالي 20 دقيقة"], ["مونوريل شرق النيل", "شغال من مايو 2026"]] },
        { p: "لما الناس بتقول «التجمع» غالبًا بتقصد التجمع الخامس. هو الجزء الأكبر والأغلى في المدينة، وفيه أغلب الكمبوندات الجديدة والجامعات والمولات." },
        { p: "{{live:intro}}" },
      ] },
      { heading: "مناطق القاهرة الجديدة: كل منطقة مختلفة", blocks: [
        { groups: [
          ["التجمع الخامس", "قلب المدينة حوالين شارع التسعين، وأحياء النرجس واللوتس والياسمين والبنفسج والشويفات وغرب الجولف.", NC_FIFTH],
          ["الجولدن سكوير", "جنوب التسعين وقريبة من الجامعة الأمريكية. فيها إطلاقات جديدة كتير، والأسعار بتفرق جدًا من مشروع للتاني.", NC_GOLDEN],
          ["التجمع السادس", "الناحية الشرقية قرب طريق السويس. مشاريع جديدة كتير، والخدمات لسه بتكمل.", NC_SIXTH],
          ["التجمع الأول والتالت", "أقدم وأهدى وأرخص في المتر، وأغلب المعروض إعادة بيع.", []],
          ["القطامية وقطامية هايتس", "الناحية الغربية جنب الطريق الدائري. كمبوندات قديمة راقية وملاعب جولف.", []],
        ] },
        { note: "مستقبل سيتي بعد التجمع السادس على طريق السويس، وهي مدينة منفصلة ليها صفحتها عندنا." },
      ] },
      { heading: "الطرق والمواصلات والمونوريل", blocks: [
        { table: { head: ["المكان", "الوقت التقريبي بالعربية"], rows: [["مطار القاهرة", "حوالي 20 دقيقة"], ["مدينة نصر ومصر الجديدة", "20 لـ 30 دقيقة"], ["العاصمة الإدارية", "حوالي 30 دقيقة"], ["وسط البلد", "40 دقيقة لساعة حسب الزحمة"], ["العين السخنة", "حوالي ساعة وربع"]] } },
        { cards: [["الطرق الرئيسية", ["الدائري من الغرب", "طريق السويس من الشمال", "طريق السخنة من الجنوب", "جوه المدينة: التسعين ومحور بن زايد ومحور المشير طنطاوي"]], ["مونوريل شرق النيل", ["المرحلة الأولى اشتغلت 6 مايو 2026", "16 محطة من المشير طنطاوي لمدينة العدالة في العاصمة", "المشاريع القريبة من المحطات أسهل في التنقل والإيجار"]]] },
        { note: "قيس المسافة الحقيقية من بوابة الكمبوند لأقرب محور ومحطة، مش المكتوبة في البروشور." },
      ] },
      { heading: "الخدمات: ليه القاهرة الجديدة غالية؟", blocks: [
        { p: "لأن الخدمات شغالة فعلًا مش لسه مخطط ليها، وده بيرفع الطلب على الإيجار وإعادة البيع." },
        { cards: [["جامعات ومدارس", ["الجامعة الأمريكية", "الجامعة الألمانية", "جامعة المستقبل", "مدارس دولية ولغات كتير"]], ["مولات", ["كايرو فيستيفال سيتي على مدخل المدينة (حوالي 700 فدان)", "مولات شارع التسعين"]], ["صحة", ["مستشفى القوات الجوية التخصصي", "خدمات جوه الكمبوندات الكبيرة"]]] },
      ] },
      { heading: "أسعار الشقق والفلل في التجمع الخامس 2026", blocks: [
        { p: "{{live:asof}}" }, { prices: true },
        { note: "نفس المساحة ممكن سعرها يبقى الضعف بين مشروع جنب التسعين بمطور كبير ومشروع على الأطراف بمطور جديد." },
      ] },
      { heading: "أنظمة السداد والاستلام", blocks: [PLANS_AR, PAY_AR, { ready: "وحدات جاهزة للاستلام في القاهرة الجديدة" }] },
      { heading: "تشتري في القاهرة الجديدة للسكن ولا للاستثمار؟", blocks: [
        { cards: [["للسكن", ["مناسبة لو شغلك أو مدارس ولادك في شرق القاهرة", "ركز على المسافة للمحور اللي هتستخدمه كل يوم", "اسأل عن مستوى الصيانة في الكمبوند"]], ["للإيجار", ["شقق الأوضتين والتلاتة قرب الجامعات والتسعين هي الأسهل", "الفلل الكبيرة أصعب مقارنة بسعرها"]], ["لإعادة البيع", ["المشاريع المسكونة لمطورين كبار بتتباع أسرع", "مشاريع الأطراف محتاجة صبر ومخاطرتها أعلى", "العائد مش مضمون في كل الحالات"]]] },
      ] },
      { heading: "إزاي تقارن أسعار مشاريع القاهرة الجديدة؟", blocks: [
        { steps: ["ثبّت نوع الوحدة والمساحة والتشطيب وميعاد الاستلام.", "قارن السعر الكلي بالتقسيط، مش سعر البداية.", "احسب المقدم والدفعات الإضافية ووديعة الصيانة.", "اسأل عن مكان الوحدة: لاند سكيب ولا شارع، والدور والاتجاه.", "احسب مساحة الجنينة أو الروف لو موجودة."] },
        { p: "ابعتلنا الوحدات اللي محتار بينها على واتساب ونقارنها لك بنفس الطريقة." },
      ] },
      { heading: "مشروعات القاهرة الجديدة حسب المطور", blocks: [{ p: "قايمة المطورين ومشاريعهم فوق، وكل مشروع مربوط بوحداته وأسعاره. بنأكدلك السعر والتوفر مع المطور وقت الطلب." }] },
    ] },
    en: { sections: [
      { heading: "New Cairo at a glance", blocks: [
        { facts: [["Location", "East Cairo"], ["Area", "About 343 km²"], ["Founded", "2000"], ["Includes", "First, Third and Fifth Settlements"], ["Cairo Airport", "About 20 minutes"], ["East Nile monorail", "Running since May 2026"]] },
        { p: "When people say \"El Tagamoa\" they usually mean the Fifth Settlement, the largest and most expensive part of the city, home to most new compounds, universities and malls." },
        { p: "{{live:intro}}" },
      ] },
      { heading: "New Cairo districts", blocks: [
        { groups: [
          ["Fifth Settlement", "The core of the city around 90th Street, with El Narges, El Lotus, El Yasmeen, El Banafseg, El Choueifat and West Golf.", NC_FIFTH],
          ["Golden Square", "South of 90th Street near the American University. Many recent launches and a wide price range.", NC_GOLDEN],
          ["Sixth Settlement", "The eastern side near the Suez Road. Many new projects, with services still being completed.", NC_SIXTH],
          ["First and Third Settlements", "Older, quieter and cheaper per m², with mostly resale stock.", []],
          ["Katameya and Katameya Heights", "The western side near the Ring Road, with older upscale compounds and golf courses.", []],
        ] },
        { note: "Mostakbal City, further along the Suez Road, is a separate city with its own guide." },
      ] },
      { heading: "Roads, transport and the monorail", blocks: [
        { table: { head: ["Place", "Approximate drive"], rows: [["Cairo Airport", "About 20 minutes"], ["Nasr City and Heliopolis", "20–30 minutes"], ["New Administrative Capital", "About 30 minutes"], ["Downtown Cairo", "40–60 minutes depending on traffic"], ["Ain Sokhna", "About an hour and a quarter"]] } },
        { cards: [["Main roads", ["Ring Road to the west", "Cairo–Suez Road to the north", "Ain Sokhna Road to the south", "Inside: 90th Street, the Mohamed Bin Zayed and El Moshir Tantawy axes"]], ["East Nile monorail", ["Phase one opened on 6 May 2026", "16 stations from El Moshir Tantawy to Madinet El Adala in the New Capital", "Projects near stations are easier for commuting and renting out"]]] },
      ] },
      { heading: "Why New Cairo costs more", blocks: [
        { p: "Its services already operate, which supports rental and resale demand." },
        { cards: [["Universities and schools", ["American University in Cairo", "German University in Cairo", "Future University", "Many international schools"]], ["Malls", ["Cairo Festival City at the city entrance (about 700 feddans)", "The malls along 90th Street"]], ["Health", ["Air Force Specialized Hospital", "Services inside the large compounds"]]] },
      ] },
      { heading: "How to compare New Cairo property prices", blocks: [
        { p: "{{live:asof}}" }, { prices: true },
        { steps: ["Keep the unit type, size, finishing and delivery date the same.", "Compare the total installment price, not the starting price.", "Add the down payment, extra payments and maintenance deposit.", "Ask where the unit sits, its floor and its orientation."] },
      ] },
      { heading: "Payment plans and delivery", blocks: [PLANS_EN, PAY_EN, { ready: "Ready-to-move homes in New Cairo" }] },
      { heading: "Buying in New Cairo to live in or to invest?", blocks: [
        { cards: [["To live in", ["Suits you if work or schools are in East Cairo", "Check the distance to the road you will use daily"]], ["To rent out", ["Two and three-bedroom apartments near universities and 90th Street rent most easily", "Large villas are harder relative to their price"]], ["To resell", ["Lived-in projects from large developers sell faster", "Projects on the edges need patience and carry more risk", "Returns are never guaranteed"]]] },
      ] },
      { heading: "New Cairo projects by developer", blocks: [{ p: "The developers list above links each project to its units and prices. We confirm price and availability with the developer when you ask." }] },
    ] },
  },
  "north-coast": {
    ar: { sections: [
      { heading: "الساحل الشمالي في سطور", blocks: [
        { facts: [["المكان", "غرب الإسكندرية على البحر المتوسط"], ["الطريق", "الإسكندرية–مطروح الدولي"], ["أغلب الوحدات", "شاليهات وتاون هاوس وفلل"], ["الأقرب للقاهرة", "العلمين وسيدي عبد الرحمن"], ["سكن طول السنة", "العلمين الجديدة"], ["الموسم", "يونيو لسبتمبر"]] },
        { p: "الساحل اتغير: بقى فيه مدن للسكن طول السنة، ومشروع ضخم في رأس الحكمة، وطرق أسرع من القاهرة. علشان كده المناطق جواه مختلفة جدًا في السعر والاستخدام." },
        { p: "{{live:intro}}" },
      ] },
      { heading: "مناطق الساحل الشمالي من الشرق للغرب", blocks: [
        { groups: [
          ["العلمين ومارينا", "الأقرب للإسكندرية والقاهرة. فيها العلمين الجديدة: أبراج وجامعات وخدمات طول السنة.", NS_ALAMEIN],
          ["سيدي عبد الرحمن وغزالة باي", "من أقدم مناطق الساحل الراقي، رمل أبيض ومية هادية. جزء كبير منها اتسلم واتسكن.", NS_SIDI],
          ["الضبعة", "بتكبر بسرعة بعد طريق الضبعة اللي قرّب المسافة من القاهرة.", NS_DABAA],
          ["رأس الحكمة", "الأكتر طلبًا بسبب مشروع مدينة رأس الحكمة، بس أبعد عن القاهرة.", NS_HEKMA],
        ] },
        { note: "كل ما تروح غرب ناحية مطروح الأسعار بتقل والمسافة بتزيد." },
      ] },
      { heading: "مشروع مدينة رأس الحكمة وتأثيره على الأسعار", blocks: [
        { facts: [["الصفقة", "فبراير 2024 مع ADQ الإماراتية"], ["المطور الرئيسي", "مدن القابضة"], ["المساحة", "حوالي 170 مليون م²"], ["المرحلة الأولى", "حوالي 50 مليون م²"], ["المستهدف", "110 مليار دولار بحلول 2045"]] },
        { cards: [["المخطط", ["سكن ومكاتب وفنادق", "مارينا دولية ومنطقة حرة", "مطار دولي من أولويات المراحل الأولى", "ربط بالقطار السريع"]], ["خد بالك", ["أسعار رأس الحكمة واللي حواليها زادت من 2024", "أغلب المعروض دلوقتي قرى لمطورين تانيين حوالين المشروع، مش جواه", "المدينة الكاملة هتاخد سنين"]]] },
      ] },
      { heading: "الطرق والمطارات والقطار السريع", blocks: [
        { table: { head: ["من غرب القاهرة لـ", "الوقت التقريبي بالعربية"], rows: [["العلمين وسيدي عبد الرحمن", "ساعتين ونص لـ 3 ساعات"], ["رأس الحكمة", "3 لـ 3.5 ساعة"]] } },
        { cards: [["الطريق", ["الصحراوي ثم طريق العلمين", "أو طريق الضبعة مباشرة للضبعة ورأس الحكمة"]], ["المطارات", ["العلمين الدولي", "برج العرب", "مرسى مطروح", "مطار جديد مخطط في رأس الحكمة"]], ["القطار السريع", ["من السخنة للعلمين ومطروح: 660 كيلو و21 محطة", "لسه تشغيل تجريبي، والمستهدف للركاب يوليو 2027", "المتوقع من القاهرة لمطروح: ساعتين لساعتين ونص"]]] },
        { note: "الأوقات في الأيام العادية، وبتزيد في الويك إند والصيف." },
      ] },
      { heading: "أسعار الشاليهات والفلل في الساحل الشمالي 2026", blocks: [
        { p: "{{live:asof}}" }, { prices: true },
        { h3: "إيه اللي بيغير السعر؟" },
        { list: ["الصف: أول صف على البحر ولا على اللاجون ولا ورا. نفس المساحة ممكن تفرق 50% بين أول صف وتالت صف.", "المسافة من الشاطئ.", "الدور: أرضي بجنينة ولا روف.", "التشطيب: أغلب الوحدات متشطبة بالكامل، وده من أسباب إن المتر أغلى من القاهرة الجديدة."] },
      ] },
      { heading: "أنظمة السداد والاستلام في الساحل", blocks: [PLANS_AR, PAY_AR, { note: "وديعة الصيانة في الساحل غالبًا أعلى من القاهرة، لأنها بتغطي الشواطئ وحمامات السباحة والأمن طول السنة. في بعض المشاريع بتوصل 10% من سعر الوحدة." }, { ready: "وحدات جاهزة للاستلام في الساحل الشمالي" }] },
      { heading: "مصيف ولا استثمار ولا سكن طول السنة؟", blocks: [
        { cards: [["مصيف", ["اختار حسب المسافة اللي هتسوقها كل ويك إند", "شوف نوع الشاطئ والخدمات بره الموسم"]], ["إيجار موسمي", ["الطلب في حوالي 3 شهور بس", "الشاليه الصغير القريب من البحر هو الأسهل", "اخصم الصيانة والفرش والإدارة قبل ما تحسب العائد", "الشقق الفندقية زي Swissotel Residences بتريحك من الإدارة"]], ["سكن طول السنة", ["العلمين الجديدة هي الأوضح دلوقتي", "رأس الحكمة ممكن تبقى كده مع المطار والقطار", "العائد مش مضمون في كل الحالات"]]] },
      ] },
      { heading: "إزاي تختار مشروع في الساحل الشمالي؟", blocks: [
        { steps: ["ابدأ بالمنطقة والمسافة.", "راجع سجل المطور في الساحل: فيه مطورين قراهم مسكونة من سنين.", "شوف مكان الوحدة جوه القرية.", "اسأل عن الشاطئ: رملي ولا صخري، والمية هادية ولا عميقة.", "اسأل عن مواعيد الخدمات في الشتا.", "قارن نظام السداد في الآخر، لأن المقدم الأقل مش دايمًا الصفقة الأحسن."] },
        { p: "ابعتلنا المشاريع اللي محتار بينها على واتساب ونقارنها لك." },
      ] },
    ] },
    en: { sections: [
      { heading: "The North Coast at a glance", blocks: [
        { facts: [["Location", "West of Alexandria on the Mediterranean"], ["Road", "Alexandria–Matrouh"], ["Most units", "Chalets, townhouses and villas"], ["Closest to Cairo", "Alamein and Sidi Abdel Rahman"], ["Year-round living", "New Alamein"], ["Season", "June to September"]] },
        { p: "The coast has changed: there are year-round cities, a major new city at Ras El Hekma and faster roads from Cairo, so its areas now differ widely in price and use." },
        { p: "{{live:intro}}" },
      ] },
      { heading: "North Coast areas from east to west", blocks: [
        { groups: [
          ["Alamein and Marina", "Closest to Alexandria and Cairo, including New Alamein with towers, universities and year-round services.", NS_ALAMEIN],
          ["Sidi Abdel Rahman and Ghazala Bay", "Among the oldest upscale stretches, known for white sand and calm water.", NS_SIDI],
          ["El Dabaa", "Growing fast since the Dabaa road shortened the drive from Cairo.", NS_DABAA],
          ["Ras El Hekma", "In highest demand because of the Ras El Hekma city project, but further from Cairo.", NS_HEKMA],
        ] },
      ] },
      { heading: "The Ras El Hekma city project", blocks: [
        { facts: [["Deal", "February 2024 with Abu Dhabi's ADQ"], ["Master developer", "Modon Holding"], ["Area", "About 170 million m²"], ["First phase", "About 50 million m²"], ["Target", "USD 110 billion by 2045"]] },
        { cards: [["The plan", ["Homes, offices and hotels", "An international marina and a free zone", "An international airport as an early priority", "A high-speed rail link"]], ["Keep in mind", ["Prices in and around Ras El Hekma have risen since 2024", "Most projects on sale are villages by other developers around it", "The full city will take years"]]] },
      ] },
      { heading: "Roads, airports and high-speed rail", blocks: [
        { table: { head: ["From West Cairo to", "Approximate drive"], rows: [["Alamein and Sidi Abdel Rahman", "2.5–3 hours"], ["Ras El Hekma", "3–3.5 hours"]] } },
        { cards: [["By road", ["The desert road, then the Alamein road", "Or the Dabaa road straight to El Dabaa and Ras El Hekma"]], ["Airports", ["El Alamein International", "Borg El Arab", "Marsa Matrouh", "A new one planned at Ras El Hekma"]], ["High-speed rail", ["Ain Sokhna to Alamein and Matrouh: 660 km, 21 stations", "In trial operation; passengers targeted for July 2027", "Cairo to Matrouh expected in 2–2.5 hours"]]] },
      ] },
      { heading: "North Coast prices in 2026", blocks: [
        { p: "{{live:asof}}" }, { prices: true },
        { h3: "What moves the price" },
        { list: ["The row: the same chalet size can differ by 50% between the first and third row.", "Distance to the beach.", "The floor: ground with a garden or a roof.", "Finishing: most units are fully finished, one reason the m² costs more than in New Cairo."] },
      ] },
      { heading: "Payment plans, delivery and maintenance", blocks: [PLANS_EN, PAY_EN, { note: "Maintenance deposits on the coast are usually higher than in Cairo and reach 10% of the unit price in some projects." }, { ready: "Ready-to-move homes on the North Coast" }] },
      { heading: "Holiday home, investment or year-round living?", blocks: [
        { cards: [["Holiday home", ["Choose by the distance you will drive every weekend", "Check the beach type and off-season services"]], ["Seasonal rental", ["Demand is concentrated in about three months", "Small chalets close to the sea rent most easily", "Hotel-managed units such as Swissotel Residences remove the management work"]], ["Year-round living", ["New Alamein is the clearest option today", "Returns are never guaranteed"]]] },
      ] },
    ] },
  },
  "sheikh-zayed": {
    ar: { sections: [
      { heading: "الشيخ زايد في سطور", blocks: [
        { facts: [["المكان", "غرب القاهرة، محافظة الجيزة"], ["اتأسست", "منتصف التسعينات"], ["جنبها", "مدينة 6 أكتوبر"], ["المهندسين", "حوالي 20 كيلو"], ["ميدان التحرير", "حوالي 28 كيلو"], ["زايد الجديدة", "حوالي 10 آلاف فدان"]] },
        { p: "{{live:intro}}" },
      ] },
      { heading: "الشيخ زايد القديمة وزايد الجديدة", blocks: [
        { table: { head: ["", "زايد القديمة", "زايد الجديدة"], rows: [["الخدمات", "مكتملة", "لسه بتكمل"], ["المعروض", "إعادة بيع ومراحل أخيرة", "أغلب الإطلاقات الجديدة"], ["السعر", "أعلى في إعادة البيع", "أرخص في البداية"], ["التقسيط", "أقصر غالبًا", "أطول"]] } },
        { groups: [["مشاريع زايد القديمة", "أحياء وكمبوندات مسكونة من سنين.", SZ_OLD], ["مشاريع زايد الجديدة", "امتداد المدينة، وبيتبني بسرعة.", SZ_NEW]] },
        { note: "اسأل دايمًا المشروع في أنهي جزء." },
      ] },
      { heading: "الطرق والمواصلات والمونوريل", blocks: [
        { table: { head: ["المكان", "الوقت التقريبي بالعربية"], rows: [["مطار سفنكس", "حوالي 20 دقيقة"], ["المتحف المصري الكبير والأهرامات", "حوالي 25 دقيقة"], ["المهندسين والزمالك", "25 لـ 40 دقيقة حسب الزحمة"], ["مطار القاهرة", "ساعة لساعة وربع"]] } },
        { cards: [["الطرق الرئيسية", ["محور 26 يوليو: للمهندسين ووسط البلد، وهو الأزحم", "طريق الإسكندرية الصحراوي", "وصلة دهشور والطريق الدائري", "محور روض الفرج"]], ["مونوريل غرب النيل", ["قرب يبدأ التشغيل التجريبي", "من المحطات المعلنة: مدينة الشيخ زايد ووصلة دهشور والصحراوي", "هيخفف الاعتماد على محور 26 يوليو"]]] },
      ] },
      { heading: "الخدمات في الشيخ زايد", blocks: [
        { cards: [["جامعات ومدارس", ["جامعة النيل", "هندسة القاهرة فرع زايد", "الأكاديمية العربية للعلوم والتكنولوجيا", "المدرسة البريطانية والمدرسة الأمريكية الدولية"]], ["مولات", ["أركان بلازا", "جاليريا 40", "هايبر وان", "مول العرب قريب على محور 26 يوليو"]], ["صحة ونوادي", ["مستشفى الشيخ زايد التخصصي", "نوادي وخدمات جوه الكمبوندات الكبيرة"]]] },
      ] },
      { heading: "أسعار الشقق والفلل في الشيخ زايد 2026", blocks: [
        { p: "{{live:asof}}" }, { prices: true },
        { note: "قارن وحدات من نفس النوع والمساحة والتشطيب والاستلام، مش سعر البداية في مشروع بوحدة كبيرة في مشروع تاني." },
      ] },
      { heading: "أنظمة السداد والاستلام", blocks: [PLANS_AR, PAY_AR, { ready: "وحدات جاهزة للاستلام في الشيخ زايد" }] },
      { heading: "الشيخ زايد ولا التجمع الخامس؟", blocks: [
        { table: { head: ["", "الشيخ زايد", "التجمع الخامس"], rows: [["أنسب لو حياتك في", "غرب القاهرة والمهندسين والدقي", "مدينة نصر ومصر الجديدة والعاصمة"], ["الطابع", "أهدى ومساحات أوسع", "حركة أكتر"], ["الاختيارات", "أقل", "أكتر في كل مستوى سعر"], ["الخدمات", "مكتملة", "مكتملة"]] } },
        { note: "في الاتنين، الكمبوندات القريبة من المحاور والخدمات الشغالة هي الأسهل في الإيجار وإعادة البيع." },
      ] },
      { heading: "إزاي تختار مشروع في الشيخ زايد؟", blocks: [
        { steps: ["حدد: زايد القديمة ولا الجديدة.", "حدد: جاهز ولا تحت الإنشاء.", "قارن المطورين بسجل التسليم.", "شوف المسافة للمحور اللي هتستخدمه كل يوم.", "قارن نظام السداد في الآخر."] },
        { p: "ابعتلنا الوحدات اللي محتار بينها على واتساب ونقارنها لك، ونأكدلك السعر والتوفر مع المطور." },
      ] },
    ] },
    en: { sections: [
      { heading: "Sheikh Zayed at a glance", blocks: [
        { facts: [["Location", "West Cairo, Giza Governorate"], ["Founded", "Mid-1990s"], ["Next to", "6th of October City"], ["Mohandessin", "About 20 km"], ["Tahrir Square", "About 28 km"], ["New Zayed", "About 10,000 feddans"]] },
        { p: "{{live:intro}}" },
      ] },
      { heading: "Old Sheikh Zayed vs New Zayed", blocks: [
        { table: { head: ["", "Old Sheikh Zayed", "New Zayed"], rows: [["Services", "Complete", "Still being completed"], ["Supply", "Resale and final phases", "Most new launches"], ["Price", "Higher on resale", "Lower at launch"], ["Payment plans", "Usually shorter", "Longer"]] } },
        { groups: [["Old Sheikh Zayed projects", "Districts and compounds lived in for years.", SZ_OLD], ["New Zayed projects", "The city's fast-growing extension.", SZ_NEW]] },
      ] },
      { heading: "Roads, transport and the monorail", blocks: [
        { table: { head: ["Place", "Approximate drive"], rows: [["Sphinx Airport", "About 20 minutes"], ["Grand Egyptian Museum and the Pyramids", "About 25 minutes"], ["Mohandessin and Zamalek", "25–40 minutes"], ["Cairo Airport", "60–75 minutes"]] } },
        { cards: [["Main roads", ["26th of July corridor to Mohandessin and Downtown, the busiest", "Cairo–Alexandria desert road", "Dahshur link and the Ring Road", "Rod El Farag axis"]], ["West Nile monorail", ["Close to trial operation", "Announced stations include Sheikh Zayed City, the Dahshur link and the desert road", "Should ease reliance on the 26th of July corridor"]]] },
      ] },
      { heading: "Services in Sheikh Zayed", blocks: [
        { cards: [["Universities and schools", ["Nile University", "Cairo University's engineering campus", "Arab Academy for Science and Technology", "The British School and the American International School"]], ["Malls", ["Arkan Plaza", "Galleria 40", "Hyper One", "Mall of Arabia nearby"]], ["Health and clubs", ["Sheikh Zayed Specialized Hospital", "Clubs and services inside the large compounds"]]] },
      ] },
      { heading: "Sheikh Zayed prices in 2026", blocks: [{ p: "{{live:asof}}" }, { prices: true }] },
      { heading: "Payment plans and delivery", blocks: [PLANS_EN, PAY_EN, { ready: "Ready-to-move homes in Sheikh Zayed" }] },
      { heading: "Sheikh Zayed or New Cairo?", blocks: [
        { table: { head: ["", "Sheikh Zayed", "New Cairo"], rows: [["Best if your life is in", "West Cairo, Mohandessin or Dokki", "Nasr City, Heliopolis or the New Capital"], ["Feel", "Quieter, larger units", "Busier"], ["Choice", "Fewer projects", "More projects at every price level"], ["Services", "Complete", "Complete"]] } },
      ] },
    ] },
  },
};

module.exports = { AREA_LAYOUT_GUIDES };
