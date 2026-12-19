"use strict";
const brainPages = require("../lib/brain/server-pages.cjs");
const { correctIcityGuide } = require("./_icity-guide.cjs");

const {
  CACHE_HEADERS,
  fetchUnits,
  fetchProjectsMeta,
  fetchDevelopers,
  groupProjects,
  renderDirectory,
  setLiveApartmentAreas,
  renderAreasIndex,
  renderAuthorPage,
  renderPriceIndex,
  renderDevelopersIndex,
  renderProject,
  renderUnit,

  renderCollection,
  matchedDeveloperProjects,
  renderApartments,
  renderPriceReport,
  guideUsesLive,
  renderGuide,
  renderEditorialArticle,
  renderStaticPage,
  renderGuidesIndex,
  renderLaunches,
  notFound,
  unitPath,
  findUnitByParam,
} = require("./_seo-utils.cjs");
const { fetchMcpPayment } = require("./_payment-window-fetch.cjs");
const { attachPublishedGuides, isProjectGuideArticle } = require("./_localized-project-content.cjs");
const { projectForRemovedUnit, parseUnitParam } = require("./_unit-url.cjs");
const { mergedArticleTarget, withoutMergedArticles } = require("./_merged-articles.cjs");
const { renderTool, renderToolsIndex } = require("./_tools.cjs");
const { serverPageUnits } = require("./_inventory-facts.cjs");

const SUPABASE_URL = process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";

const EDITORIAL_BASE_COLUMNS = "id,status,language,title,slug,excerpt,body_markdown,meta_title,meta_description,reviewed_by_name,reviewed_at,published_at,updated_at";
// project_id was missing here, so guide pages never knew their project: no project card,
// no related guides and no live price table were shown.
const EDITORIAL_SEO_COLUMNS = `${EDITORIAL_BASE_COLUMNS},source_refs,focus_keyword,key_takeaways,faq,translation_key,hero_image_url,project_id,target_type,area_name`;

async function fetchPublishedEditorial(filters, columns) {
  const params = new URLSearchParams({ select: columns, ...filters, status: "eq.published", limit: "1" });
  const response = await fetch(`${SUPABASE_URL}/rest/v1/published_editorial_articles?${params}`, {
    headers: { apikey: SUPABASE_KEY, Accept: "application/json" }, signal: AbortSignal.timeout(8000),
  });
  if ([400, 404].includes(response.status)) return { missing: true, row: null };
  if (!response.ok) throw new Error(`editorial article ${response.status}`);
  const rows = await response.json();
  return { missing: false, row: Array.isArray(rows) ? rows[0] || null : null };
}

async function fetchEditorialArticle(slug, lang) {
  const filters = { slug: `eq.${slug}`, language: `eq.${lang}` };
  let result = await fetchPublishedEditorial(filters, EDITORIAL_SEO_COLUMNS);
  // Before the SEO-fields migration is applied the new columns do not exist (400):
  // fall back to the original column list so published guides keep rendering.
  if (result.missing) result = await fetchPublishedEditorial(filters, EDITORIAL_BASE_COLUMNS);
  return correctIcityGuide(result.row);
}

async function fetchEditorialTranslation(article) {
  if (!article?.translation_key || !/^[0-9a-f-]{36}$/i.test(String(article.translation_key))) return null;
  try {
    const { row } = await fetchPublishedEditorial({
      translation_key: `eq.${article.translation_key}`,
      language: `eq.${article.language === "en" ? "ar" : "en"}`,
    }, EDITORIAL_SEO_COLUMNS);
    return row;
  } catch {
    return null; // hreflang is optional; never fail the page for it
  }
}

async function fetchRest(path, params) {
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}?${new URLSearchParams(params)}`, {
      headers: { apikey: SUPABASE_KEY, Accept: "application/json" }, signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return [];
    const rows = await response.json();
    // Articles merged into a project page are never listed or embedded again.
    if (!Array.isArray(rows)) return [];
    return path === "published_editorial_articles" ? withoutMergedArticles(rows).map(correctIcityGuide) : rows;
  } catch {
    return []; // links are optional; never fail the page for them
  }
}

// The article's project row and the other published guides about it.
async function fetchEditorialExtras(article) {
  if (!article?.project_id || !/^[0-9a-f-]{36}$/i.test(String(article.project_id))) return {};
  const [projects, related] = await Promise.all([
    fetchRest("projects", { select: "id,name,slug,developer,location,image_url,targeting", id: `eq.${article.project_id}`, limit: "1" }),
    fetchRest("published_editorial_articles", { select: "title,slug,language,project_id", project_id: `eq.${article.project_id}`, language: `eq.${article.language}`, order: "published_at.desc", limit: "9" }),
  ]);
  return { project: projects[0] || null, related };
}

// Live launches for the area / developer boxes (a failed read leaves the box out).
function fetchLaunchOffers() {
  if (brainPages.linked()) return Promise.resolve([]);
  return fetchRest("project_offers", { select: "project_id,kind,title_ar,valid_until,active,details", kind: "eq.launch", active: "eq.true", limit: "100" });
}

exports.handler = async function handler(event) {
  const params = event.queryStringParameters || {};
  const originalPath = (() => {
    try {
      return new URL(event.rawUrl || `https://tycoons-inv.com${event.path || "/"}`).pathname;
    } catch {
      return event.path || "/";
    }
  })();
  const route = originalPath.match(/^\/(ar|en)\/(projects|areas|developers)\/(.+?)\/?$/);
  // Arabic project URLs have no /ar prefix. Detect them from the path itself so an unknown
  // slug returns a real 404 instead of falling back to the directory page (soft 404).
  const arProjectRoute = originalPath.match(/^\/projects\/(.+?)\/?$/);
  const unitRoute = originalPath.match(/^\/units\/(.+?)\/?$/);
  const guidesIndexRoute = originalPath.match(/^\/(?:(en)\/)?guides\/?$/);
  const guideRoute = originalPath.match(/^\/(?:(en)\/)?guides\/(.+?)\/?$/);
  const reportRoute = originalPath.match(/^\/(ar|en)\/reports\/(.+?)\/?$/);
  const staticRoute = originalPath.match(/^\/(about|faq|methodology|corrections|contact|privacy)\/?$/);
  const directoryRoute = originalPath.match(/^\/(ar|en)(?:\/directory)?\/?$/);
  // /ar/areas and /ar/developers (no slug): index pages (Dec 2026).
  // Calculators (Dec 2026): static, no inventory needed.
  const toolsRoute = originalPath.match(/^\/ar\/tools(?:\/([a-z-]+))?\/?$/);
  if (toolsRoute) {
    const html = toolsRoute[1] ? renderTool(toolsRoute[1]) : renderToolsIndex();
    if (html) return { statusCode: 200, headers: { ...CACHE_HEADERS, "content-type": "text/html; charset=utf-8" }, body: html };
  }
  const indexRoute = originalPath.match(/^\/(ar|en)\/(areas|developers|price-index)\/?$/);
  const authorRoute = /^\/ar\/authors\/ahmed-mahmoud\/?$/.test(originalPath);
  const launchesRoute = /^\/offers-and-launches\/?$/.test(originalPath);

  const lang = indexRoute?.[1] === "en" || reportRoute?.[1] === "en" || route?.[1] === "en" || directoryRoute?.[1] === "en" || guideRoute?.[1] === "en" || guidesIndexRoute?.[1] === "en" || params.lang === "en" ? "en" : "ar";
  let type = String(params.type || "home");
  let rawSlug = String(params.slug || "");

  if (authorRoute) {
    type = "author";
  } else if (indexRoute) {
    type = { areas: "areas-index", developers: "developers-index", "price-index": "price-index" }[indexRoute[2]];
  } else if (route) {
    type = { projects: "project", areas: "area", developers: "developer" }[route[2]];
    rawSlug = route[3];
  } else if (arProjectRoute) {
    type = "project";
    rawSlug = arProjectRoute[1];
  } else if (unitRoute) {
    type = "unit";
    rawSlug = unitRoute[1];
  } else if (guidesIndexRoute) {
    type = "guides";
  } else if (guideRoute) {
    type = "guide";
    rawSlug = guideRoute[2];
  } else if (reportRoute) {
    type = "report";
    rawSlug = reportRoute[2];
  } else if (staticRoute) {
    type = "static";
    rawSlug = staticRoute[1];
  } else if (directoryRoute) {
    type = "home";
  } else if (launchesRoute) {
    type = "launches";
  }

  const slug = decodeURIComponent(rawSlug.replace(/^\/+|\/+$/g, ""));

  async function render() {
    let html = null;
    if (type === "guide") {
      // An article merged into one strong page 301s there (netlify.toml catches it first; this
      // covers the function URL and any spelling the redirect rules miss).
      const merged = mergedArticleTarget(slug);
      if (merged) return { statusCode: 301, headers: { ...CACHE_HEADERS, location: lang === "en" ? `/en${merged}` : merged }, body: "" };
      // Static buying guides quote live per-area prices; load the inventory only for guides that use it.
      let guideProjects = null;
      if (guideUsesLive(slug, lang)) {
        const [units, projectsMeta] = await Promise.all([fetchUnits(), fetchProjectsMeta().catch(() => [])]);
        guideProjects = groupProjects(units, projectsMeta);
      }
      html = renderGuide(slug, lang, guideProjects);
      if (!html) {
        const article = await fetchEditorialArticle(slug, lang);
        const [translation, extras, liveUnits] = article
          ? await Promise.all([fetchEditorialTranslation(article), fetchEditorialExtras(article), fetchUnits().catch(() => null)])
          : [null, {}, null];
        // Links to units that no longer have a page render as plain text (SEO-05); if the units
        // can't be loaded, keep the links rather than strip them all.
        const liveUnitIds = Array.isArray(liveUnits) && liveUnits.length ? new Set(liveUnits.map((unit) => String(unit.id))) : null;
        html = renderEditorialArticle(article, translation, { ...extras, liveUnitIds, units: Array.isArray(liveUnits) ? liveUnits : [] });
      }
    }
    if (type === "static") {
      // The about page states live site-wide counts (projects, units, developers, last update).
      let live = null;
      if (slug === "about") {
        const [units, projectsMeta] = await Promise.all([fetchUnits(), fetchProjectsMeta().catch(() => [])]);
        live = groupProjects(units, projectsMeta);
      }
      html = renderStaticPage(slug, live, brainPages.linked() && slug === "faq" ? await brainPages.publicAnswers() : []);
    }
    if (type === "report") html = renderPriceReport(slug, lang);
    if (type === "guides") {
      const [articles, projectsForGuides, unitsForGuides] = await Promise.all([
        fetchRest("published_editorial_articles", { select: "title,slug,language,excerpt,published_at,project_id,target_type,body_markdown", language: `eq.${lang}`, order: "published_at.desc", limit: "300" }),
        fetchProjectsMeta().catch(() => []),
        fetchUnits().catch(() => null),
      ]);
      // Guides shown in full on their project page link that page, not the /guides/ redirect.
      const projectIdsWithUnits = Array.isArray(unitsForGuides) ? new Set(unitsForGuides.map((unit) => String(unit.project_id || "")).filter(Boolean)) : null;
      html = renderGuidesIndex(lang, articles, projectsForGuides, projectIdsWithUnits);
    }
    if (!["guide", "guides", "static", "report"].includes(type)) {
      const [fetchedUnits, projectsMeta] = await Promise.all([
        fetchUnits(),
        fetchProjectsMeta({ strict: type === "project" }),
        fetchDevelopers(),
      ]);
      // Preserve the identity-only fallback for unproven rows. A unit
      // page also requires its own fresh MCP payment check below.
      const units = type === "unit" || fetchedUnits.every(brainPages.checkedUnit)
        ? fetchedUnits : serverPageUnits(fetchedUnits, brainPages.linked());
      const projects = groupProjects(units, projectsMeta);
      setLiveApartmentAreas(projects);
      if (type === "home") {
        const articles = brainPages.linked() ? [] : await fetchRest("published_editorial_articles", { select: "title,slug,language,published_at,project_id", language: `eq.${lang}`, order: "published_at.desc", limit: "6" });
        html = renderDirectory(projects, lang, articles, brainPages.linked() && lang === "ar" ? await brainPages.publicAnswers() : []);
      }
      if (type === "areas-index") html = renderAreasIndex(projects, lang);
      if (type === "developers-index") html = renderDevelopersIndex(projects, lang);
      if (type === "price-index") html = renderPriceIndex(projects, lang);
      if (type === "author") html = renderAuthorPage(projects);
      if (type === "launches") {
        const offers = brainPages.linked() ? await brainPages.reviewedOffers(projects) : await fetchRest("project_offers", { select: "project_id,kind,title_ar,body_ar,valid_until,created_at,updated_at,active,details", active: "eq.true", order: "created_at.desc", limit: "200" });
        html = renderLaunches(projects, offers);
      }
      if (type === "project") {
        const hasCanonicalProject = projectsMeta.some((project) =>
          String(project.slug || "").trim() === slug);
        const projectRow = projectsMeta.find((project) => String(project.slug || "").trim() === slug);
        const recent = !brainPages.linked() && projectRow?.id
          ? await fetchRest("published_editorial_articles", { select: "*", project_id: `eq.${projectRow.id}`, language: `eq.${lang}`, order: "published_at.desc", limit: "5" })
          : [];
        // A writing-tool project guide becomes this page's own guide (title, H1, sections, FAQ);
        // otherwise the newest article is embedded under the page as before.
        const project = projects.find((item) => item.slug === slug);
        if (project && brainPages.linked()) project.reviewed = await brainPages.reviewedFacts(project);
        if (project && !brainPages.linked()) attachPublishedGuides([project], recent, project.units?.length ? new Set([String(project.id)]) : new Set());
        const article = recent.find((item) => !isProjectGuideArticle(item)) || null;
        // A project row saved without a slug still has live units grouped under a slug built from
        // its name. The directory links that slug, so render it instead of returning a 404.
        const hasListedUnits = Boolean(project && project.units?.length);
        html = hasCanonicalProject || hasListedUnits ? renderProject(projects, slug, lang, article) : null;
      }
      if (type === "unit") {
        // Legacy /units/<uuid> and outdated words 301 to the one readable URL.
        const unit = findUnitByParam(projects.flatMap((project) => project.units), slug);
        const owner = unit ? projects.find((project) => project.units.includes(unit)) : null;
        const canonical = unit && owner ? unitPath({ ...unit, project_slug: owner.slug }) : "";
        if (canonical && `/units/${slug}` !== canonical) {
          return { statusCode: 301, headers: { ...CACHE_HEADERS, location: canonical }, body: "" };
        }
        const check = unit ? await fetchMcpPayment(brainPages.originalUnit(unit)) : null;
        if (unit && !check?.listingVerified) throw new Error("Unit verification unavailable");
        if (unit) {
          if (brainPages.linked()) await brainPages.attachUnitFacts(unit, owner);
          // Don't fall back to older project descriptions or old unit plans.
          unit.down_payment_text = unit.installments_text = unit.description = "";
          owner.down_payment_text = owner.installments_text = "";
        }
        html = renderUnit(projects, slug, "ar", [], check?.win ?? null);
        if (!unit && !html) {
          // Removed unit: 301 to its project when the old URL names a listed project; otherwise 410
          // so Google drops the URL instead of keeping it as a 404 (289 such URLs on 3 Dec 2026).
          const project = projectForRemovedUnit(projects.filter((item) => item.units?.length), slug);
          if (project) return { statusCode: 301, headers: { ...CACHE_HEADERS, location: `/projects/${project.slug}` }, body: "" };
          if (parseUnitParam(slug)) {
            return {
              statusCode: 410,
              headers: { ...CACHE_HEADERS, "cache-control": "public, max-age=0, s-maxage=300", "netlify-cdn-cache-control": "public, s-maxage=300", "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex, follow" },
              body: notFound("ar"),
            };
          }
        }
      }
      // /ar/areas/<area>/apartments-for-sale: the apartments page next to the area guide.
      const apartmentsRoute = type === "area" ? slug.match(/^([a-z0-9-]+)\/apartments-for-sale$/) : null;
      if (apartmentsRoute) {
        html = renderApartments(projects, apartmentsRoute[1], lang, { ...Object.fromEntries(new URLSearchParams((event.rawUrl || "").split("?")[1])), ...params });
      } else if (type === "area") {
        const guides = brainPages.linked() ? [] : await fetchRest("published_editorial_articles", { select: "title,slug,language,project_id,area_name,target_type,published_at", language: `eq.${lang}`, order: "published_at.desc", limit: "200" });
        html = renderCollection(projects, "area", slug, lang, guides, process.env.TYCOONS_BRAIN_URL ? [] : await fetchLaunchOffers());
      }
      if (type === "developer") {
        if (brainPages.linked() && lang === "ar") await brainPages.attachDeveloperFacts(matchedDeveloperProjects(projects, slug));
        const guides = brainPages.linked() ? [] : await fetchRest("published_editorial_articles", { select: "title,slug,language,project_id,area_name,target_type,published_at", language: `eq.${lang}`, order: "published_at.desc", limit: "200" });
        html = renderCollection(projects, "developer", slug, lang, guides, process.env.TYCOONS_BRAIN_URL ? [] : await fetchLaunchOffers());
      }
    }
    if (!html) {
      return {
        statusCode: 404,
        headers: {
          ...CACHE_HEADERS,
          // A 404 can become a real page minutes later (new project): keep it short and per-region.
          "cache-control": "public, max-age=0, s-maxage=300",
          "netlify-cdn-cache-control": "public, s-maxage=300",
          "content-language": lang,
          "content-type": "text/html; charset=utf-8",
          "x-robots-tag": "noindex, follow",
        },
        body: notFound(lang),
      };
    }
    // Every page that rendered verified inventory must clear both the
    // price at the top and the result rows when the source changes.
    if (brainPages.linked() && (["launches","unit","project","home","areas-index","developers-index",
        "price-index","area","developer","author"].includes(type) || (type === "static" && ["faq","about"].includes(slug)))) {
      html = html.replace("</head>", '<script type="module" src="/widget/verified-page.js"></script></head>');
    }
    return {
      statusCode: 200,
      headers: {
        ...CACHE_HEADERS,
        // Never serve a commercial page after a price change or withdrawal.
        "cache-control": "private, no-store",
        "netlify-cdn-cache-control": "no-store",
        "content-language": lang,
        "content-type": "text/html; charset=utf-8",
      },
      body: html,
    };
  }
  try {
    if (!brainPages.linked()) return await render();
    const { reviewedPage } = await import("../lib/brain/channel.mjs");
    return await reviewedPage(render);
  } catch (error) {
    console.error("[seo-page]", brainPages.linked() ? "verified read unavailable" : error);
    return {
      statusCode: 503,
      headers: {
        ...CACHE_HEADERS,
        // Never cache a temporary failure, or crawlers keep seeing it after it recovers.
        "cache-control": "no-store",
        "netlify-cdn-cache-control": "no-store",
        "content-language": lang,
        "content-type": "text/html; charset=utf-8",
        "retry-after": "60",
        "x-robots-tag": "noindex, follow",
      },
      body: notFound(lang),
    };
  }
};
