# Build rules: pages and data (since 8 Dec 2026)

Every new page, project, area, developer or unit follows these rules from the first build,
so nothing has to be redone later. Source: Search Console (to 5 Dec 2026) plus a live test of
Gemini and ChatGPT with the 5 fixed questions below.

## 1. Pages that group projects (area, developer)
Top of the page, in this order. Built automatically by `areaPriceIndex()` in
`netlify/functions/_seo-utils.cjs`; a new area or developer gets it with no extra work.
1. One answer line: median apartment price per m², 2-bedroom "from" and typical price,
   number of projects, last-update date.
2. Table: apartment prices by bedrooms (from, typical, typical size, projects).
3. Table: the 8 easiest payment plans (lowest down payment, then longest years).

Rules:
- Every number is computed live from inventory. Never type a price into code or an article.
- Count projects, never units (the inventory keeps one unit per type per project).
- Offices, shops, clinics, pharmacies, F&B are excluded from home prices (`isCommercialUnit`).
- Price per m² is the median, not the mean.
  Arabic pages call it «متوسط» (owner decision, 16 Dec 2026), and the same page must say it is
  «السعر اللي في النص بعد ترتيب الأسعار، مش المتوسط الحسابي». Never call it an average without that line.
- Area page with fewer than 3 projects with apartments: no index (better nothing than a
  misleading number). A developer page shows it from 1 project (its own figures).
- The index questions lead the FAQPage; a written question with the same intent is dropped.

## 2. Titles and descriptions
- Title ≤ 60 characters, the search phrase + the year. Written titles may say 2026: on pages with live prices
  `thisYear` (`_display-text.cjs`) shows the year we are in, in the title and the H1. Never in reports or dated text.
- The first 120 characters of the description carry a live number (price per m², "from",
  down payment) and the update date. Numbers that change come from data at build time;
  admin-written `seo_title`/`seo_description` only carry stable numbers (down %, years).
- Do not change a title again within 14 days of its last change. For high impressions and
  low CTR, change the description first.

### Yearly market report (owner decision, 16 Dec 2026)
`/reports/egypt-real-estate-2026` gathers market figures like a magazine report, so it may name its
sources (JLL, The Board Consulting, CAPMAS, the Central Bank) with a date and no link. Never
blend sources into one figure, and never name another brokerage or listing site (call it "market listings"). No other page names another website.
`/reports/egypt-property-prices-2027` attributes each forecast to the person who made it, with its date.
It never gives a forecast of our own.

## 3. Unit pages (indexing) — `netlify/functions/_unit-indexing.cjs`
- A home unit is indexable only with: project, type, size, price, a payment plan (down
  payment or installments), a delivery date, and a description of 40+ characters.
- Finishing is NOT required (the G-Villa unit, our top page, has none).
- Identical units (same project, type, bedrooms, size): one indexable page.
- Commercial units: ONE indexable page per project; the rest are `noindex,follow`, out of
  the sitemap, and listed on the project page.
- Villas, townhouses, twin houses (and iVilla, Sky Villa as their own families): ONE indexable
  page per family per project. G-Villa is its own product and is not grouped.
- Listing pages (e.g. `/apartments-for-sale`): a `?filter=` view points its canonical to the
  main page; pages 2+ are `noindex,follow`.
- Anything not indexable stays on the site for visitors, `noindex,follow`, out of the sitemap.
- A deleted unit: 301 to its project when known, otherwise 410.

## 4. Data coming in (WhatsApp → Supabase)
Rules of 13 Dec 2026 (owner's decisions). The code is `server/wa-inbox/rules.ts` (pure, tested by
`scripts/test-wa-rules.ts`); `server/wa-direct/rules.ts` is an exact copy of it.
- Required before approval: project, type, size, price, delivery. A message unit without size
  or price is not stored at all. Finishing when known; never block a unit for it. A payment plan
  is NOT required (see below).
- **Price and payment.** `starting_price` is the ORIGINAL price, before any discount. Every plan
  the message gives is kept in `payment_plans` (down %, years, its own discount, its own price)
  and all of them are shown on the unit page; no plan is picked for the buyer. Nothing is
  borrowed: a unit whose message gave no plan has no plan (never the project's). The two old
  fields `down_payment_text` / `installments_text` hold the longest installment plan, for search,
  summaries and the voice agent. A plan whose price is not original × (1 − discount), or is above
  the original, sends the unit to review (`plan_error`).
- **Types.** `unit_type` is one of the fixed types (`UNIT_TYPES`); the developer's wording is kept
  in `unit_type_raw`. Townhouse (no corner/middle), Apartment (no "typical"). Mountain View keeps
  its product names as the shown type (Millennial = Apartment), and so does Madinet Masr's S-Villa.
  A name the list does not know goes to review once, with the type the unit is priced like in its
  project as a suggestion; the admin's choice is remembered (`wa_unit_type_aliases`).
- **Same unit** = same project, phase, type, bedrooms, and size within 6 m².
- **Old prices.** When a newer price per m² is 20%+ higher for the same project, phase, type,
  bedrooms and finishing, the site's units of that kind not updated for 30 days move to
  «محتاجة تأكيد» (off the site, logged in `admin_change_requests`). Finished and unfinished units
  are never compared.
- **Price sanity.** A price per m² under half or over 2.5× the median of the project's units on
  the site sends the unit to review (`price_per_meter`).
- Commercial units of one mall are saved normally; the site groups them.
- Any count shown anywhere is by project (or "نماذج"), never by unit.
- **Reading cost** (`server/wa-direct`). The same text or the very same file within 7 days is
  read once. Everything WhatsApp asks of Claude stops at `wa_reader_daily_cap` (US dollars a day,
  15% kept for launches and offers); what does not fit waits and is read by the `wa-direct-drain`
  job, launches first, and is given up after 3 days. `wa_reader_mode` = `two_step` (the small
  model reads; the strong model re-reads only a reading that fails the checks), `strong` or
  `light`. Web research runs only for a new project name unless `wa_research_scope` = `all`.

## 5. Answers for AI (GEO / AEO)
- The first sentence answers the question with numbers.
- Tables over paragraphs; every table shows its date and how it is computed.
- One FAQ question per intent, phrased as people search: "أسعار الشقق في X 2026",
  "سعر متر الشقة في X", "مشاريع X بالتقسيط".
- No other website's name or domain anywhere on our pages.

## 6. Keywords and search intent (since 8 Dec 2026)
Every search maps to one entity and one intent, and each entity+intent has ONE page (or one
section of a page). No two pages chase the same search.
- Entities: area → developer → project → unit type.
- Fixed intents: تعريف (what is it), مكان (location / map / master plan), أسعار, شراء,
  تقسيط, استلام فوري, ريسيل, إيجار/عائد, تقييم (مميزات / عيوب / مشاكل), مقارنة.
- A project's intents (تعريف, مكان, أسعار, تقسيط, عيوب, phases) all live on its project page,
  each as a section or FAQ. Phases of one compound are sections of that page, not separate
  articles. Separate articles about one compound are merged into the project page and 301 there
  (`netlify/functions/_merged-articles.cjs` + the same rules in `netlify.toml`).
- The admin writing tool enforces this: it refuses to write for a phase merged into a main
  project (`project_merged_phase`), it blocks publishing a second non-guide article for a
  project that already has one (`one_page_per_project`), an Arabic guide title must start with
  the Arabic name (`guide_title_arabic_first`), and a project guide lists the merged phases as
  `###` sections of «المخطط العام والتصميم».
- Before a new page or article: check the keyword map (the Sheet «خريطة الكلمات» /
  «الكلمات الطويلة») and Search Console; if another page already owns the search, improve that
  page instead.
- Long-tail first: target «كمبوند X + area», «X + developer», «أسعار X», «عيوب X» before head
  terms that older sites already own.

### Overtaking the top results (per keyword)
1. Read the live page 1 (Egypt, mobile): who ranks, why (exact Arabic name in the title,
   area + year, depth, images, phase sections, FAQ, links to the site).
2. Copy what makes them rank: the title starts with the searched Arabic form
   («كمبوند X المنطقة 2026 | English name»), the H1 is Arabic, a section per phase, 20+ real
   photos and the master plan, and the "People also ask" questions answered word for word.
3. Add what only we have: live prices with their update date, price per m², payment plans
   compared across phases, resale vs developer price, drawbacks before advantages, nearby
   compounds compared.
4. Links: link every phase page and unit page up to the project page; earn outside links to
   the project page (exact-match sites rank with ~70 weak referring domains).
5. Measure per section 7 below, then move to the next keyword.

## 7. Measuring after every change
1. After deploy: Request Indexing for the changed pages.
2. After 7–10 days: Search Console (impressions, clicks, CTR per changed page), the
   Generative AI report, and the 5 fixed questions to Gemini and ChatGPT.
3. Only then decide the next change.

The 5 fixed questions:
1. يعني ايه G Villa من مدن وسعرها ومقدمها كام؟
2. أسعار الشقق في مستقبل سيتي 2026
3. أفضل مشاريع الشيخ زايد 2026 بالتقسيط
4. سعر متر الشقة في التجمع الخامس 2026
5. شركة وساطة عقارية في التجمع الخامس تساعدني أقارن المشاريع
