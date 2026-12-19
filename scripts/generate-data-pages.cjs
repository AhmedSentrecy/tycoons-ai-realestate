"use strict";
const { correctIcityGuide } = require("../src/lib/icityGuide.mjs");

const fs = require("node:fs/promises");
const path = require("node:path");
const { renderProjectStatic, renderUnitStatic, pageShell } = require("./lib/data-pages.cjs");
const { editorialArticleView, fetchDevelopers, projectLogo } = require("../netlify/functions/_seo-utils.cjs");
const { projectAliases } = require("./lib/project-aliases.cjs");
const { SALES_FACTS_PUBLIC_COLUMNS } = require("../netlify/functions/_numbers-faq.cjs");
const { indexableUnitIds, projectPlanIds } = require("../netlify/functions/_unit-indexing.cjs");
const { unitPath } = require("../netlify/functions/_unit-url.cjs");
const { withoutMergedArticles } = require("../netlify/functions/_merged-articles.cjs");
const { fetchPaymentWindows } = require("../netlify/functions/_payment-window-fetch.cjs");
const { projectsFromUnits } = require("../src/lib/projectFaq.ts");
const { hasOwnWrittenGuide, attachPublishedGuides, guideArticleSlug, localizedProjectContent } = require("../netlify/functions/_localized-project-content.cjs");

const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");
const SUPABASE_URL = process.env.SUPABASE_URL || "https://coqnjymekrkoausiiytm.supabase.co";
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_6VFTijqKQB6RD7nIsSj_JQ_eEdoibGg";

const { publicUnit, canonicalProjectSlug } = require("../netlify/functions/_inventory-facts.cjs");

async function fetchRows(table, columns, filters = {}) {
  const all = [];
  for (let offset = 0; offset < 5000; offset += 1000) {
    const params = new URLSearchParams({ select: columns, limit: "1000", offset: String(offset), ...filters });
    const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, {
      headers: { apikey: SUPABASE_KEY, Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`${table} ${response.status}: ${await response.text()}`);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error(`${table} returned a non-array response`);
    all.push(...rows);
    if (rows.length < 1000) break;
  }
  return table === "units" ? all.map(publicUnit) : all;
}

async function writePage(relativePath, html) {
  const filePath = path.join(dist, relativePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, html, "utf8");
}

async function main() {
  const { homeShell, linked: isLinked } = require("./lib/linked-shell.cjs");
  const linked = isLinked();
  if (linked) {
    // Existing unforced Netlify routes fall through to seo-page only when no
    // file shadows them. Refuse a mixed build. Never delete an old artifact.
    for (const dir of ["projects","units","project-content","guides","en/guides","en/projects"]) {
      const files = await fs.readdir(path.join(dist, dir)).catch(error => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      if (files.length) throw Error("Stale data pages in " + dir + ". Use a clean Vite output directory.");
    }
  }
  const rawShell = await fs.readFile(path.join(dist, "index.html"), "utf8");
  const shell = homeShell(rawShell);
  if (rawShell !== shell) await writePage("index.html", shell);
  // Repo-owned project guides (content/project-articles.source.json) as one small file per project,
  // so the browser renders the same guide as the pre-rendered page instead of the older DB copy.
  const repoGuides = linked ? {} : require("../content/project-articles.source.json").projects || {};
  for (const [guideSlug, guide] of Object.entries(repoGuides)) {
    await writePage(`project-content/${guideSlug}.json`, JSON.stringify({ ar: guide.ar, en: guide.en }));
  }
  await writePage("en/index.html", require("./lib/english-home.cjs")(shell));
  const [projects, units] = await Promise.all([
    fetchRows("projects", linked ? "id,name,slug,developer,location,status,merged_into" : "id,name,slug,developer,location,description,status,merged_into,min_price,down_payment_text,installments_text,delivery_text,hero_text,seo_title,seo_description,seo_keywords,targeting,article_sections,faq,highlights,image_url,gallery_urls,video_url,last_updated_at,logo_path,logo_on_dark"),
    fetchRows("units", linked ? "id,project_id,project_name,developer,location" : "id,project_id,project_name,developer,location,unit_type,bedrooms_text,area_sqm,starting_price,down_payment_text,installments_text,delivery_text,finishing,availability_status,description,image_url,gallery_urls,brochure_url,video_url,created_at,last_updated_at", { availability_status: "eq.available", project_id: "not.is.null" }),
    linked ? [] : fetchDevelopers(),
  ]);
  // Live offers / launches / price changes (admin «تحديثات المشاريع»). A missing table or a failed read
  // must not stop the build: the pages are then published without the offers section.
  const offersByProject = new Map();
  try {
    for (const offer of linked ? [] : await fetchRows("project_offers", "project_id,kind,title_ar,body_ar,valid_until,created_at,updated_at,active,details", { active: "eq.true" })) {
      offersByProject.set(offer.project_id, [...(offersByProject.get(offer.project_id) || []), offer]);
    }
  } catch (error) {
    console.warn(`project_offers skipped: ${error.message}`);
  }
  // «أسئلة بالأرقام»: active sales facts (admin «معلومات البيع») + the expert cards pulled from Supabase.
  // Like the offers, a failed read only leaves the section out.
  const factsByProject = new Map();
  try {
    for (const fact of linked ? [] : await fetchRows("sales_facts_public", SALES_FACTS_PUBLIC_COLUMNS, { project_id: "not.is.null" })) {
      factsByProject.set(fact.project_id, [...(factsByProject.get(fact.project_id) || []), fact]);
    }
  } catch (error) {
    console.warn(`sales_facts_public skipped: ${error.message}`);
  }
  // Confirmed payment plans and running offers (the one window). Read before project ids are unified below.
  // A failed read only leaves the confirmed block out: the page keeps its older payment fields.
  let paymentByUnit = new Map();
  try {
    if (!linked) paymentByUnit = await fetchPaymentWindows(units);
    console.log(`Confirmed payment read for ${paymentByUnit.size} units.`);
  } catch (error) {
    console.warn(`payment window skipped: ${error.message}`);
  }
  const expertsBySlug = new Map();
  try {
    // One card per main project; its phases' pages (project.phase_slugs) share it.
    for (const card of linked ? [] : require("../content/project-experts/cards.json").cards || []) {
      for (const slug of [card.project.slug, ...(card.project.phase_slugs || [])]) expertsBySlug.set(slug, card);
    }
  } catch (error) {
    console.warn(`expert cards skipped: ${error.message}`);
  }
  // Only rows with a stored slug become pages: legacy duplicate rows without a
  // slug would otherwise collide with the canonical row via the generated slug
  // and overwrite its rich page.
  const { groupProjects, setLiveApartmentAreas } = require("../netlify/functions/_seo-utils.cjs");
  // Project and unit pages link an area's apartments page only when that page is live (5+ apartments).
  setLiveApartmentAreas(groupProjects(units, projects));
  const existing = new Set(projects.map((project) => project.slug).filter(Boolean));
  for (const group of groupProjects(units, projects)) {
    if (existing.has(group.slug) || !group.units.length) continue;
    const project = projects.find((item) => item.id === group.units[0].project_id);
    if (project && !project.slug) {
      project.slug = group.slug;
      existing.add(group.slug);
    }
  }
  // Phases merged into their main project keep only a redirect (see projectAliases).
  const mergedProjects = projects.filter((project) => project.merged_into && String(project.slug || "").trim());
  const normalizedProjects = projects
    .filter((project) => String(project.slug || "").trim() && !project.merged_into)
    .map((project) => ({ ...project, slug: String(project.slug).trim() }))
    // Developer logo (Supabase brand-logos) on every project; pages render without it.
    .map((project) => ({ ...project, logo: projectLogo(project) }));
  const bySlug = new Map(normalizedProjects.map((p) => [p.slug, p]));
  const projectById = new Map(normalizedProjects.map((project) => [project.id, project]));
  const indexableIds = indexableUnitIds(units, projectPlanIds(projects));
  const unitsByProject = new Map();
  for (const unit of units) {
    const source = projectById.get(unit.project_id);
    if (!source) continue;
    unit.project_id = (bySlug.get(canonicalProjectSlug(source.slug)) || source).id;
    const list = unitsByProject.get(unit.project_id) || [];
    list.push(unit);
    unitsByProject.set(unit.project_id, list);
  }

  // Published guides: built as pages on the site's own shell so visitors get the full
  // site (header, footer, contact) and crawlers get the article HTML at the same URL.
  let guides = [];
  try {
    // Articles merged into a project page 301 there: no static page, no embed, no link.
    guides = withoutMergedArticles(await fetchRows("published_editorial_articles", linked ? "project_id,slug,language,target_type,published_at" : "*")).map(correctIcityGuide);
  } catch (error) {
    console.warn(`Guides skipped: ${error.message}`);
  }
  // A published project guide from the writing tool becomes the project page's own guide.
  attachPublishedGuides(normalizedProjects, guides, new Set([...unitsByProject.keys()].map(String)));
  // The browser reads the same guide as the pre-rendered page (see loadProjectPage).
  for (const project of normalizedProjects) {
    if (linked || !project.targeting?._published_guide || repoGuides[project.slug] || !/^[a-z0-9-]+$/.test(project.slug)) continue;
    const ar = localizedProjectContent(project, "ar");
    if (ar) await writePage(`project-content/${project.slug}.json`, JSON.stringify({ ar, en: localizedProjectContent(project, "en") || undefined }));
  }
  const guidesByProject = new Map();
  for (const guide of guides) {
    if (!guide.project_id) continue;
    const list = guidesByProject.get(guide.project_id) || [];
    list.push(guide);
    guidesByProject.set(guide.project_id, list);
  }
  for (const list of guidesByProject.values()) list.sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));
  // Units that still have a page (sold or removed units drop out of `units`).
  const liveUnitIds = units.length ? new Set(units.map((unit) => String(unit.id))) : null;
  // Unit id -> readable URL, so guides link the same URL as the unit table.
  const unitPaths = new Map(units.filter((unit) => projectById.has(unit.project_id))
    .map((unit) => [String(unit.id).toLowerCase(), unitPath({ ...unit, project_slug: projectById.get(unit.project_id).slug })]));
  // The newest Arabic guide of a project that has units is shown in full on the project page
  // (renderProjectStatic). Its /guides/ URL then 301s to the project page: one page per project,
  // like the competitors ranking first, instead of the same article at two addresses.
  const embeddedGuideRedirects = new Map();
  for (const [projectId, list] of guidesByProject) {
    const project = projectById.get(projectId);
    const newest = list.find((guide) => guide.language === "ar" && /^[a-z0-9-]+$/.test(String(guide.slug || "")));
    if (!project) continue;
    // The article the page's own guide was built from always lives on the project page only.
    const ownSlug = guideArticleSlug(project, "ar");
    if (ownSlug) { embeddedGuideRedirects.set(ownSlug, `/projects/${project.slug}`); continue; }
    if (!newest || !(unitsByProject.get(projectId) || []).length || hasOwnWrittenGuide(project, "ar")) continue;
    embeddedGuideRedirects.set(newest.slug, `/projects/${project.slug}`);
  }
  // Linked pages stay on the current request path. Keep the same alias and private route generation below.
  let guideCount = 0;
  for (const guide of linked ? [] : guides) {
    if (!/^[a-z0-9-]+$/.test(String(guide.slug || ""))) continue;
    // Redirected to its project page (see embeddedGuideRedirects): no second copy is built.
    if (guide.language === "ar" && embeddedGuideRedirects.has(guide.slug)) continue;
    const project = guide.project_id ? projectById.get(guide.project_id) : null;
    if (guide.language === "en" && project && guideArticleSlug(project, "en") === guide.slug) continue;
    const related = (guidesByProject.get(guide.project_id) || []).filter((item) => item.language === guide.language);
    const translation = guide.translation_key ? guides.find((item) =>
      item.slug && item.translation_key === guide.translation_key && item.language !== guide.language && item.published_at && item.reviewed_at) : null;
    const view = editorialArticleView({ status: "published", ...guide }, translation ? { ...translation, status: "published" } : null, {
      project, related, liveUnitIds, unitPaths,
      // Live price table of this project's available units (as of this build).
      units: guide.project_id ? unitsByProject.get(guide.project_id) || [] : [],
      // The project pages built below embed the newest guide, so its canonical is the project page.
      projectEmbedsGuide: true,
    });
    if (!view) continue;
    const canonical = `https://tycoons-inv.com${view.canonicalPath || view.path}`;
    const html = pageShell(shell, {
      title: view.title, description: view.description, canonical, image: view.image, keywords: guide.focus_keyword ? [guide.focus_keyword] : [],
      lang: view.lang, alternates: view.alternatePath ? [{ hreflang: view.lang === "en" ? "ar-EG" : "en", href: `https://tycoons-inv.com${view.alternatePath}` }] : [],
      body: view.body, schemas: view.schemas.map(({ "@context": _context, ...schema }) => schema),
    });
    await writePage(path.join(guide.language === "en" ? "en/guides" : "guides", guide.slug, "index.html"), html);
    guideCount += 1;
  }

  const numberConflicts = [];
  // Other public projects (with units) for the "nearby" and "same developer" answers.
  const faqContext = {
    // Units that still have a page: guide links to any other unit render as plain text (SEO-05).
    liveUnitIds,
    unitPaths,
    // Pages that contradict themselves on a number (see _page-consistency.cjs).
    reportConflict: (slug, problems) => numberConflicts.push({ slug, problems }),
    otherProjects: projectsFromUnits(units.filter((unit) => projectById.has(unit.project_id))),
    // Every public project with units, so a page can link the projects it mentions and
    // show "projects near …" (internal links between project pages).
    projectLinks: normalizedProjects
      .filter((item) => (unitsByProject.get(item.id) || []).length)
      .map((item) => {
        const list = unitsByProject.get(item.id) || [];
        const prices = list.map((unit) => Number(unit.starting_price)).filter((value) => value > 0);
        return {
          id: item.id, name: String(item.name || "").trim(), slug: item.slug, developer: String(item.developer || "").trim(),
          location: String(item.location || list[0]?.location || "").trim(),
          minPrice: prices.length ? Math.min(...prices) : 0,
          image: String(item.image_url || "").split(",")[0].trim(),
        };
      })
      .filter((item) => item.name && item.slug),
  };
  let projectCount = 0;
  let unitCount = 0;
  for (const project of linked ? [] : normalizedProjects) {
    if (!project.slug) continue;
    const projectUnits = unitsByProject.get(project.id) || [];
    const projectGuides = (guidesByProject.get(project.id) || []).filter((guide) => guide.language === "ar");
    await writePage(path.join("projects", `${project.slug}.html`), renderProjectStatic(shell, { ...project, offers: offersByProject.get(project.id) || [], salesFacts: factsByProject.get(project.id) || [], expert: expertsBySlug.get(project.slug) || null }, projectUnits, projectGuides, faqContext));
    projectCount += 1;
  }
  for (const unit of linked ? [] : units) {
    const project = projectById.get(unit.project_id);
    if (!project) continue;
    const siblings = (unitsByProject.get(unit.project_id) || []).filter((sibling) => sibling.id !== unit.id);
    await writePage(
      path.join("units", `${unitPath({ ...unit, project_slug: project.slug }).replace(/^\/units\//, "")}.html`),
      renderUnitStatic(shell, unit, project, siblings, { indexable: indexableIds.has(String(unit.id)), payment: paymentByUnit.get(String(unit.id)) || null }),
    );
    unitCount += 1;
  }

  const aliases = projectAliases([...normalizedProjects, ...mergedProjects], unitsByProject);
  const redirects = [
    "/tycoons-crm /tycoons-crm/index.html 200!",
    "/sales-war-room/* /index.html 200!",
    "/admin /index.html 200!",
    "/admin/* /index.html 200!",
    ...[...aliases.entries()]
      .filter(([, canonicalSlug]) => normalizedProjects.some((project) => project.slug === canonicalSlug))
      .flatMap(([oldSlug, canonicalSlug]) => [
        `/projects/${oldSlug} /projects/${canonicalSlug} 301!`,
        `/ar/projects/${oldSlug} /projects/${canonicalSlug} 301!`,
        `/en/projects/${oldSlug} /en/projects/${canonicalSlug} 301!`,
      ]),
    ...[...embeddedGuideRedirects.entries()].flatMap(([slug, projectPath]) => [
      `/guides/${slug}/ ${projectPath} 301!`,
      `/guides/${slug} ${projectPath} 301!`,
    ]),
    // English project guides from the writing tool are the English project page's own guide.
    ...normalizedProjects.flatMap((project) => {
      const enSlug = guideArticleSlug(project, "en");
      return enSlug && /^[a-z0-9-]+$/.test(enSlug) ? [`/en/guides/${enSlug}/ /en/projects/${project.slug} 301!`, `/en/guides/${enSlug} /en/projects/${project.slug} 301!`] : [];
    }),
  ];
  await fs.writeFile(path.join(dist, "_redirects"), `${redirects.join("\n")}\n`, "utf8");

  for (const { slug, problems } of numberConflicts) {
    for (const problem of problems) {
      console.warn(problem.kind === "land_area"
        ? `Number conflict on /projects/${slug}: land area stated as ${problem.values.join(" / ")}. Keep one value in the project's texts.`
        : problem.kind === "acre_unit"
          ? `Unit on /projects/${slug}: land area written in acres (${problem.values.join(" / ")}). Write it in feddan (فدان).`
          : `Number conflict on /projects/${slug}: copy says the price starts from ${problem.values.join(" / ")} but the inventory minimum is ${problem.expected}.`);
    }
  }
  console.log(
    `Generated ${guideCount} guide pages, ${projectCount} project pages and ${unitCount} unit pages (${indexableIds.size} indexable) plus ${redirects.length} redirect rules from Supabase and private app routing.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
