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
console.log(`Merged article tests passed (${checks} checks).`);
