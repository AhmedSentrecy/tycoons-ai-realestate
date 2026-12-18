"use strict";

const {
  SITE_URL,
  CACHE_HEADERS,
  GUIDES,
  ENGLISH_GUIDES,
  areaFor,
  slugify,
  escapeHtml,
} = require("./_seo-utils.cjs");
const { developerGroups, developerKey, fetchDevelopers, isApartmentUnit, APARTMENT_PAGE_AREAS } = require("./_seo-utils.cjs");
const { indexableUnitIds, projectPlanIds } = require("./_unit-indexing.cjs");
const { canonicalProjectSlug } = require("./_inventory-facts.cjs");
const { groupProjects } = require("./_seo-utils.cjs");
const { publishedProjectSlugs } = require("./_project-indexing.cjs");
const { hasOwnWrittenGuide, attachPublishedGuides, isProjectGuideArticle } = require("./_localized-project-content.cjs");
const { unitPath } = require("./_unit-url.cjs");
const { PRICE_REPORTS } = require("./_price-reports.cjs");
const { withoutMergedArticles } = require("./_merged-articles.cjs");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";

async function fetchRows(table, select, filters = {}) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const params = new URLSearchParams({
      select,
      order: table === "published_editorial_articles" ? "slug.asc,language.asc" : "id.asc",
      limit: "1000",
      offset: String(offset),
      ...filters,
    });
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, {
      headers: { apikey: SUPABASE_KEY, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`${table} index ${response.status}`);
    const page = await response.json();
    if (!Array.isArray(page)) throw new Error(`${table} index invalid`);
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

async function fetchPublishedArticles() {
  try {
    // Body and FAQ too: a writing-tool project guide is the project page itself (attachPublishedGuides).
    // Articles merged into a project page 301 there, so the sitemap never lists them.
    return withoutMergedArticles(await fetchRows("published_editorial_articles", "slug,language,project_id,target_type,published_at,updated_at,title,meta_title,meta_description,body_markdown,faq"));
  } catch (error) {
    // Safe rollout ordering: before the additive migration exists, publish no
    // dynamic article URLs while keeping the established sitemap available.
    if (/published_editorial_articles index (400|404)/.test(String(error?.message || ""))) return [];
    throw error;
  }
}

exports.handler = async function handler() {
  try {
    const [projects, units, articles, offers] = await Promise.all([
      fetchRows("projects", "id,name,slug,developer,location,last_updated_at,image_url,gallery_urls,targeting,merged_into,down_payment_text,installments_text"),
      fetchRows("units", "id,project_id,project_name,developer,location,unit_type,bedrooms_text,area_sqm,starting_price,description,down_payment_text,installments_text,delivery_text,last_updated_at", {
        availability_status: "eq.available",
        project_id: "not.is.null",
      }),
      fetchPublishedArticles(),
      fetchRows("project_offers", "created_at,updated_at", { active: "eq.true" }).catch(() => []),
      // Developer rows give each company its canonical page slug. Without them, name variants
      // were grouped by a loose key ("Modon Holding" and "Modon Developments" both became "modon"),
      // so a separate company like Modon Holding had no sitemap URL and others got a wrong slug.
      fetchDevelopers().catch(() => []),
    ]);
    // /offers-and-launches changes whenever a launch or offer is approved: its lastmod is the newest one.
    const newestOffer = offers.map((row) => row.updated_at || row.created_at).filter(Boolean).sort().pop() || null;
    attachPublishedGuides(projects, articles, new Set(units.map((unit) => String(unit.project_id))));
    // Mirror the directory's name-derived URLs for live units whose project has no stored slug.
    const fallbackGroups = groupProjects(units, projects);
    for (const p of projects) {
      if (!p.slug) p.slug = fallbackGroups.find((group) => group.units.some((unit) => unit.project_id === p.id))?.slug || "";
    }
    const projectsById = new Map(projects.map((project) => [project.id, project]));
    const publishedSlugs = publishedProjectSlugs(projects, units);
    const indexableIds = indexableUnitIds(units, projectPlanIds(projects));
    const urls = new Map([
      [`${SITE_URL}/about`, null],
      [`${SITE_URL}/faq`, null],
      [`${SITE_URL}/methodology`, "2026-07-26"],
      [`${SITE_URL}/corrections`, "2026-07-26"],
      [`${SITE_URL}/privacy`, "2026-10-13"],
      [`${SITE_URL}/contact`, "2026-07-26"],
      [`${SITE_URL}/`, null],
      [`${SITE_URL}/en/directory/`, null],
      [`${SITE_URL}/ar/`, null],
      [`${SITE_URL}/offers-and-launches`, newestOffer],
      [`${SITE_URL}/en/`, null],
      [`${SITE_URL}/guides/`, null],
      [`${SITE_URL}/en/guides/`, null],
      // Index pages of every area and developer (Dec 2026).
      [`${SITE_URL}/ar/areas`, null],
      [`${SITE_URL}/en/areas`, null],
      [`${SITE_URL}/ar/developers`, null],
      [`${SITE_URL}/en/developers`, null],
      [`${SITE_URL}/ar/price-index`, null],
      [`${SITE_URL}/en/price-index`, null],
      // Projects delivering in 2027 (live list, Dec 2026).
      [`${SITE_URL}/ar/delivery-2027`, null],
      [`${SITE_URL}/en/delivery-2027`, null],
      [`${SITE_URL}/ar/tools`, null],
      [`${SITE_URL}/ar/authors/ahmed-mahmoud`, null],
      [`${SITE_URL}/ar/tools/installment-calculator`, null],
      [`${SITE_URL}/ar/tools/purchase-costs-calculator`, null],
      [`${SITE_URL}/ar/tools/rental-yield-calculator`, null],
    ]);
    // Image sitemap entries: Google Images is a real discovery path for project searches.
    const images = new Map();
    const projectImages = (project) => [project.image_url, ...String(project.gallery_urls || "").split(",")]
      .map((value) => String(value || "").trim())
      .filter((value) => /^https:\/\//.test(value))
      .filter((value, index, list) => list.indexOf(value) === index)
      .slice(0, 5);

    // Dated price reports (frozen snapshots).
    const latest = require("../../content/new-cairo-prices-2026-11-23.json");
    const market = require("../../content/egypt-market-2026.json");
    for (const lang of ["ar","en"]) urls.set(`${SITE_URL}/${lang}/reports/${latest.slug}`, latest.date);
    for (const lang of ["ar", "en"]) {
      urls.set(`${SITE_URL}/${lang}/reports/${market.slug}`, market.updated);
      urls.set(`${SITE_URL}/${lang}/reports/egypt-property-prices-2027`, market.updated);
    }
    for (const report of Object.values(PRICE_REPORTS)) {
      urls.set(`${SITE_URL}/en/reports/${report.slug}`, report.published);
      urls.set(`${SITE_URL}/ar/reports/${report.slug}`, report.published);
    }
    for (const [guideSlug, guide] of Object.entries(GUIDES)) {
      urls.set(`${SITE_URL}/guides/${guideSlug}/`, guide.modified || "2026-07-26");
    }
    for (const [guideSlug, guide] of Object.entries(ENGLISH_GUIDES)) {
      urls.set(`${SITE_URL}/en/guides/${guideSlug}/`, guide.modified || "2026-08-26");
    }
    // The newest guide about each project is shown in full on the project page (its
    // canonical), so only that project page is listed, not the guide URL.
    const embedded = new Set();
    const newestByProject = new Map();
    for (const article of articles) {
      if (!article.project_id || !article.published_at) continue;
      const key = `${article.project_id}:${article.language}`;
      const current = newestByProject.get(key);
      if (!current || String(article.published_at) > String(current.published_at)) newestByProject.set(key, article);
    }
    for (const article of newestByProject.values()) {
      // A project with its own written guide links the article instead of embedding it,
      // so that article keeps its own URL in the sitemap.
      if (projects.some((project) => project.id === article.project_id && String(project.slug || "").trim() && !hasOwnWrittenGuide(project, article.language === "en" ? "en" : "ar"))) embedded.add(`${article.language}:${article.slug}`);
    }
    // A writing-tool project guide is shown as the project page itself: only that page is listed.
    for (const article of articles) {
      if (isProjectGuideArticle(article)) embedded.add(`${article.language}:${article.slug}`);
    }
    for (const article of articles) {
      if (!article.published_at || !article.slug) continue;
      if (embedded.has(`${article.language}:${article.slug}`)) continue;
      const prefix = article.language === "en" ? "/en" : "";
      urls.set(`${SITE_URL}${prefix}/guides/${article.slug}/`, article.updated_at || article.published_at);
    }
    // One developer URL per company (name variants share the canonical developer page).
    const developerSlugs = new Map(developerGroups(projects).map((group) => [group.key, group.slug]));
    // Area and developer pages only list projects that have available units, so a project
    // published through its written guide alone must not add a developer/area URL that 404s.
    const projectIdsWithUnits = new Set(units.map((unit) => unit.project_id).filter(Boolean));
    // A project page changes whenever one of its unit prices changes (live prices in the guide, Dec 2026),
    // so its lastmod is the newer of the project row and its newest unit price.
    const newestUnit = new Map();
    for (const unit of units) {
      if (!unit.project_id || !unit.last_updated_at) continue;
      if (!newestUnit.has(unit.project_id) || unit.last_updated_at > newestUnit.get(unit.project_id)) newestUnit.set(unit.project_id, unit.last_updated_at);
    }
    for (const project of projects) {
      const projectSlug = String(project.slug || "").trim();
      if (!publishedSlugs.has(projectSlug)) continue;
      const unitUpdated = newestUnit.get(project.id) || null;
      const updated = [project.last_updated_at, unitUpdated].filter(Boolean).map((value) => new Date(value).toISOString()).sort().pop() || null;
      const area = areaFor(project.location);
      urls.set(`${SITE_URL}/projects/${projectSlug}`, updated);
      // The English project pages exist and are canonical; list them so Google finds them.
      urls.set(`${SITE_URL}/en/projects/${projectSlug}`, updated);
      const imageList = projectImages(project);
      if (imageList.length) {
        images.set(`${SITE_URL}/projects/${projectSlug}`, imageList);
        images.set(`${SITE_URL}/en/projects/${projectSlug}`, imageList);
      }
      if (!projectIdsWithUnits.has(project.id)) continue;
      for (const lang of ["ar", "en"]) {
        if (area.indexable) urls.set(`${SITE_URL}/${lang}/areas/${area.slug}`, updated);
        urls.set(`${SITE_URL}/${lang}/developers/${developerSlugs.get(developerKey(project.developer)) || slugify(project.developer)}`, updated);
      }
    }
    for (const unit of units) {
      if (!projectsById.has(unit.project_id)) continue;
      if (!indexableIds.has(String(unit.id))) continue;
      urls.set(`${SITE_URL}${unitPath({ ...unit, project_slug: canonicalProjectSlug(projectsById.get(unit.project_id)?.slug) })}`, unit.last_updated_at || null);
    }

    // /ar/areas/<area>/apartments-for-sale, listed when the area has apartments to show
    // (the page itself needs at least 5; same rule here so the sitemap never lists a 404).
    for (const areaSlug of APARTMENT_PAGE_AREAS) {
      const apartments = units.filter((unit) => projectsById.has(unit.project_id)
        && areaFor(projectsById.get(unit.project_id).location || unit.location).slug === areaSlug
        && isApartmentUnit(unit) && Number(unit.starting_price) > 0);
      if (apartments.length < 5) continue;
      const newest = apartments.map((unit) => unit.last_updated_at).filter(Boolean).sort().pop() || null;
      urls.set(`${SITE_URL}/ar/areas/${areaSlug}/apartments-for-sale`, newest);
      urls.set(`${SITE_URL}/en/areas/${areaSlug}/apartments-for-sale`, newest);
    }

    const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${[...urls.entries()]
  .map(([loc, lastmod]) => `  <url><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${escapeHtml(new Date(lastmod).toISOString())}</lastmod>` : ""}${(images.get(loc) || []).map((src) => `<image:image><image:loc>${escapeHtml(src)}</image:loc></image:image>`).join("")}</url>`)
  .join("\n")}
</urlset>`;
    return {
      statusCode: 200,
      headers: { ...CACHE_HEADERS, "content-type": "application/xml; charset=utf-8" },
      body,
    };
  } catch (error) {
    console.error("[sitemap]", error);
    return {
      statusCode: 503,
      headers: {
        "cache-control": "no-store",
        "content-type": "text/plain; charset=utf-8",
        "retry-after": "60",
      },
      body: "Sitemap is temporarily unavailable.",
    };
  }
};
