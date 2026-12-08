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
- Area page with fewer than 3 projects with apartments: no index (better nothing than a
  misleading number). A developer page shows it from 1 project (its own figures).
- The index questions lead the FAQPage; a written question with the same intent is dropped.

## 2. Titles and descriptions
- Title ≤ 60 characters, the search phrase + 2026.
- The first 120 characters of the description carry a live number (price per m², "from",
  down payment) and the update date. Numbers that change come from data at build time;
  admin-written `seo_title`/`seo_description` only carry stable numbers (down %, years).
- Do not change a title again within 14 days of its last change. For high impressions and
  low CTR, change the description first.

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
- Required before approval: project, type, bedrooms, size, price, down %, installment years,
  delivery. Finishing when known; never block a unit for it.
- Commercial units of one mall are saved normally; the site groups them.
- Any count shown anywhere is by project (or "نماذج"), never by unit.

## 5. Answers for AI (GEO / AEO)
- The first sentence answers the question with numbers.
- Tables over paragraphs; every table shows its date and how it is computed.
- One FAQ question per intent, phrased as people search: "أسعار الشقق في X 2026",
  "سعر متر الشقة في X", "مشاريع X بالتقسيط".
- No other website's name or domain anywhere on our pages.

## 6. Measuring after every change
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
