"use strict";

// Articles merged into one project page (Dec 2026): each one 301s there from netlify.toml and from
// the guide function, and is dropped from every list, the sitemap and the project-page embed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { MERGED_ARTICLES, mergedArticleTarget, withoutMergedArticles } = require("../netlify/functions/_merged-articles.cjs");

let checks = 0;
const ok = (value, message) => { checks += 1; assert.ok(value, message); };

const netlify = fs.readFileSync("netlify.toml", "utf8");
const catchAll = netlify.indexOf('from = "/guides/*"');
for (const [slug, target] of Object.entries(MERGED_ARTICLES)) {
  ok(/^\/projects\/[a-z0-9-]+--[a-z0-9-]+$/.test(target), `${slug}: target is a project page`);
  for (const from of [`/guides/${slug}`, `/guides/${slug}/*`]) {
    const at = netlify.indexOf(`from = "${from}"`);
    ok(at > -1, `${from}: redirect exists`);
    ok(at < catchAll, `${from}: redirect comes before the /guides/* rule`);
    ok(new RegExp(`from = "${from.replace(/[*/]/g, "\\$&")}"\\s+to = "${target}"\\s+status = 301\\s+force = true`).test(netlify), `${from}: 301 to ${target}`);
  }
  ok(mergedArticleTarget(slug) === target && mergedArticleTarget(`${slug}/`) === target, `${slug}: lookup`);
}
ok(mergedArticleTarget("sarai") === null && mergedArticleTarget("") === null, "unrelated slugs are kept");
const rows = [{ slug: "sarai-sheya-new-cairo-buyers-guide" }, { slug: "real-estate-investment-egypt" }, null];
ok(withoutMergedArticles(rows).length === 2 && withoutMergedArticles(rows)[0].slug === "real-estate-investment-egypt", "lists drop merged articles");

const seoPage = fs.readFileSync("netlify/functions/seo-page.cjs", "utf8");
ok(/mergedArticleTarget\(slug\)[\s\S]{0,200}statusCode: 301/.test(seoPage), "guide function 301s a merged article");
ok(/path === "published_editorial_articles" \? withoutMergedArticles\(rows\)/.test(seoPage), "every article query on the page function drops merged articles");
ok(/withoutMergedArticles\(await fetchRows\("published_editorial_articles"/.test(fs.readFileSync("netlify/functions/sitemap.cjs", "utf8")), "sitemap drops merged articles");
ok(/withoutMergedArticles\(await fetchRows\("published_editorial_articles"/.test(fs.readFileSync("scripts/generate-data-pages.cjs", "utf8")), "static build drops merged articles");

const sarai = require("../content/project-articles.source.json").projects["sarai--madinet-masr"];
ok(sarai && sarai.ar.seo_title.startsWith("كمبوند سراي القاهرة الجديدة"), "Sarai page title starts with the searched Arabic name");
ok(sarai.ar.faq.some((item) => item.question.includes("كمبوند سراي")), "Sarai FAQ carries the main keyword");

for (const slug of ["al-burouj--imkan-misr", "hydepark-new-cairo--hydepark-developments"]) {
  const guide = require("../content/project-articles.source.json").projects[slug];
  ok(guide && /^كمبوند /.test(guide.ar.seo_title), `${slug}: Arabic title starts with «كمبوند»`);
}
// Names people type in Google (Search Console, Dec 2026) lead the title and H1; other spellings stay in the intro.
const guides = require("../content/project-articles.source.json").projects;
for (const [slug, searched, others] of [
  ["montenapoleone--reportage-properties", "مونتي نابوليوني المستقبل سيتي", ["مونت نابليوني", "مونتينابوليوني"]],
  ["the-butterfly--madinet-masr", "ذا بترفلاي المستقبل سيتي", ["ذا باترفلاي"]],
]) {
  const { ar } = guides[slug];
  ok(ar.seo_title.includes(searched) && ar.seo_title.length <= 60 && ar.h1.includes(searched), `${slug}: title and H1 use «${searched}»`);
  const intro = JSON.stringify(ar.article_sections[0]);
  for (const other of others) ok(intro.includes(other), `${slug}: intro also names «${other}»`);
}
ok(JSON.stringify(guides["jefaira--inertia-egypt"].ar.article_sections[0]).includes("قرية جيفيرا"), "Jefaira intro names the searched spelling");
for (const [from, to] of [["/ar/developers/al-dawlia-boutique-developments", "/ar/developers/al-dawlia-developments"], ["/en/developers/al-dawlia-boutique-developments", "/en/developers/al-dawlia-developments"], ["/en/guides/caesar-sodic-north-coast-location-guide", "/en/projects/caesar--sodic"]]) {
  const at = netlify.indexOf(`from = "${from}"`);
  ok(at > -1 && netlify.slice(at, at + 260).includes(`to = "${to}"\n  status = 301`), `${from}: 301 to ${to}`);
}

console.log(`Merged article tests passed (${checks} checks).`);
