"use strict";
// Offline only: SEO/GEO article fields (focus keyword, key takeaways, FAQ,
// AR/EN pairing, hero image) across generation, review, admin save, public
// rendering and the editor's SEO score. No network, provider or database.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const { parseOpenAiOutput, buildOpenAiRequest, areaLinks, ensureKeywordHeading, normalizeClosingHeading, ensureProjectLink, factualTakeaways, isBrokerSource } = require("../netlify/functions/_article-generation.cjs");
const { renderSafeMarkdown } = require("../netlify/functions/_article-render.cjs");
const { renderEditorialArticle } = require("../netlify/functions/_seo-utils.cjs");
const copy = (value) => JSON.parse(JSON.stringify(value));
const transpile = (code) => ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
let checks = 0;
const check = (value, message) => { assert.ok(value, message); checks += 1; };

const projects = [{ id: "project-1", name: "Mountain View", slug: "mountain-view", location: "New Cairo" }];
const refs = [{ type: "project", id: "project-1", label: "Mountain View", url: "/projects/mountain-view" }];
const draft = {
  focus_keyword: "  كمبوند ماونتن فيو\nالتجمع  ", title: "كمبوند ماونتن فيو التجمع: دليل المشترين", slug: "mountain-view-new-cairo-guide",
  excerpt: "مقدمة", meta_title: "كمبوند ماونتن فيو التجمع", meta_description: "وصف",
  key_takeaways: ["نقطة أولى", "  ", "نقطة تانية"], body_markdown: "كمبوند ماونتن فيو التجمع إجابة مباشرة.\n\n## القسم\nنص",
  faq: [{ question: "سؤال؟", answer: "إجابة." }, { question: "", answer: "" }],
  comparison_project_ids: [], unit_evidence: [], claim_evidence: [],
};

(async () => {
  // ---- generation ----
  const request = buildOpenAiRequest({ action: "draft", language: "ar", targetType: "project", topic: "دليل ماونتن فيو" }, projects, []);
  const schema = request.text.format.schema;
  for (const field of ["focus_keyword", "key_takeaways", "faq"]) check(schema.required.includes(field), `draft schema requires ${field}`);
  check(schema.properties.faq.items.required.join() === "question,answer", "faq items are question/answer only");
  check(/focus_keyword/.test(request.input[0].content) && /key_takeaways/.test(request.input[0].content), "SEO/GEO rules are sent to the model");
  check(/FAQ answers follow the same restrictions/.test(request.input[0].content), "FAQ inherits the commercial-fact restrictions");
  check(request.max_output_tokens >= 12000, "drafts have room for a full-length article");
  check(request.reasoning?.effort === "medium", "drafts use medium reasoning");
  const topicRequest = buildOpenAiRequest({ action: "topics", language: "ar", targetType: "project", topic: "" }, projects, []);
  check(topicRequest.model === "gpt-6.3-astra" && topicRequest.reasoning?.effort === "medium", "Astra topic suggestions use medium effort");

  const parsed = parseOpenAiOutput({ status: "completed", output_text: JSON.stringify(draft) }, "draft", { input: { language: "ar" }, projects, units: [] });
  check(parsed.focus_keyword === "كمبوند ماونتن فيو التجمع", "keyword is trimmed to one line");
  check(JSON.stringify(parsed.key_takeaways) === JSON.stringify(["نقطة أولى", "نقطة تانية"]), "empty takeaways are dropped");
  check(parsed.faq.length === 1 && parsed.faq[0].question === "سؤال؟", "empty FAQ rows are dropped");
  const legacy = { ...draft }; delete legacy.focus_keyword; delete legacy.key_takeaways; delete legacy.faq;
  const parsedLegacy = parseOpenAiOutput({ status: "completed", output_text: JSON.stringify(legacy) }, "draft", { input: { language: "ar" }, projects, units: [] });
  check(parsedLegacy.focus_keyword === "" && parsedLegacy.key_takeaways.length === 0 && parsedLegacy.faq.length === 0, "older drafts without SEO fields default safely");
  assert.throws(() => parseOpenAiOutput({ status: "completed", output_text: JSON.stringify({ ...draft, faq: "nope" }) }, "draft", { projects, units: [] }), /generation_shape_invalid/); checks += 1;

  // ---- review: same numeric policy for the new fields ----
  const { assessArticleReview } = await import(pathToFileURL(path.join(root, "server/tycoons-admin/article-review.mjs")));
  const base = { language: "ar", target_type: "project", project_id: "project-1", area_name: null, title: "دليل Mountain View", slug: "mountain-view-guide", excerpt: "مقدمة", meta_title: "دليل", meta_description: "وصف", body_markdown: "Mountain View دليل.", source_refs: refs };
  const blocker = (issues, field) => issues.some((issue) => issue.severity === "blocker" && issue.code === "unsupported_numeric_claim" && issue.field === field);
  check(blocker(assessArticleReview({ ...base, faq: [{ question: "السعر كام؟", answer: "يبدأ من 5 مليون جنيه" }] }, { projects, units: [] }), "faq"), "numbers in FAQ answers block publication");
  check(blocker(assessArticleReview({ ...base, key_takeaways: ["مقدم 10%"] }, { projects, units: [] }), "key_takeaways"), "numbers in takeaways block publication");
  check(blocker(assessArticleReview({ ...base, focus_keyword: "شقق 3 غرف" }, { projects, units: [] }), "focus_keyword"), "numbers in the keyword are reviewed too");
  check(!assessArticleReview({ ...base, key_takeaways: ["مشروع هادي"], faq: [{ question: "فين؟", answer: "في التجمع." }] }, { projects, units: [] }).some((issue) => issue.severity === "blocker"), "clean SEO fields do not block");

  // ---- admin backend: save + translation pairing ----
  const serverSource = fs.readFileSync(path.join(root, "server/tycoons-admin/index.ts"), "utf8").replace(/^import .*;\s*$/gm, "");
  const executable = `${transpile(serverSource)}\nglobalThis.api = { saveArticle, listArticles };`;
  const tables = { projects: copy(projects), units: [], editorial_articles: [] };
  let nextId = 1;
  const db = { from(table) {
    const filters = []; let operation = "read"; let payload;
    const query = {
      select() { return query; }, order() { return query; },
      eq(field, value) { filters.push((row) => row[field] === value); return query; },
      neq(field, value) { filters.push((row) => row[field] !== value); return query; },
      is(field, value) { filters.push((row) => (row[field] ?? null) === value); return query; },
      in(field, values) { filters.push((row) => values.includes(row[field])); return query; },
      insert(values) { operation = "insert"; payload = values; return query; },
      update(values) { operation = "update"; payload = values; return query; },
      maybeSingle() { return run(true); }, single() { return run(true); }, then(resolve, reject) { return run(false).then(resolve, reject); },
    };
    async function run(single) {
      let rows = tables[table].filter((row) => filters.every((filter) => filter(row)));
      if (operation === "insert") { const row = { id: `article-${nextId++}`, revision: 1, translation_key: null, ...copy(payload) }; tables[table].push(row); rows = [row]; }
      if (operation === "update") {
        if (table === "editorial_articles" && payload.translation_key) {
          for (const row of rows) {
            if (tables[table].some((other) => other.id !== row.id && other.translation_key === payload.translation_key && other.language === row.language)) return { data: null, error: { message: "duplicate key value violates unique constraint" } };
          }
        }
        for (const row of rows) Object.assign(row, copy(payload));
      }
      return { data: copy(single ? rows[0] ?? null : rows), error: null };
    }
    return query;
  } };
  const context = { createClient: () => db, assessArticleReview, Deno: { env: { get: () => "offline-fixture" }, serve() {} }, crypto: webcrypto, TextEncoder, Response, console, setTimeout, fetch: () => { throw Error("network forbidden"); } };
  vm.runInNewContext(executable, context, { filename: "tycoons-admin-seo-offline.js" });
  const { api } = context;
  const owner = { id: "owner-1", username: "owner", display_name: "Owner", role: "owner" };
  const values = { ...base, focus_keyword: "دليل Mountain View", key_takeaways: ["مشروع هادي", ""], faq: [{ question: "فين؟", answer: "في التجمع." }, { question: "", answer: "" }], hero_image_url: "https://example.com/hero.webp" };
  const ar = (await api.saveArticle(owner, { values })).article;
  check(ar.focus_keyword === "دليل Mountain View" && ar.key_takeaways.length === 1 && ar.faq.length === 1, "SEO fields are cleaned and stored");
  check(ar.hero_image_url === "https://example.com/hero.webp", "hero image is stored");
  await assert.rejects(api.saveArticle(owner, { values: { ...values, hero_image_url: "http://insecure.example/x.png" } }), (error) => /invalid_url/.test(error.code)); checks += 1;
  await assert.rejects(api.saveArticle(owner, { values: { ...values, faq: [{ question: "سؤال بدون إجابة", answer: "" }] } }), (error) => error.code === "article_faq_invalid"); checks += 1;
  await assert.rejects(api.saveArticle(owner, { values: { ...values, key_takeaways: Array(7).fill("نقطة") } }), (error) => error.code === "article_takeaways_invalid"); checks += 1;
  const hashBefore = ar.content_hash;
  const en = (await api.saveArticle(owner, { values: { ...values, language: "en", slug: "mountain-view-guide-en", title: "Mountain View guide" }, translation_article_id: ar.id })).article;
  const arRow = tables.editorial_articles.find((row) => row.id === ar.id);
  check(en.translation_key && en.translation_key === arRow.translation_key, "linking pairs both language versions");
  check(arRow.content_hash === hashBefore && arRow.revision === 1, "pairing never changes the counterpart's content revision");
  await assert.rejects(api.saveArticle(owner, { values: { ...values, slug: "second-arabic" }, translation_article_id: ar.id }), (error) => error.code === "article_translation_same_language"); checks += 1;
  const other = (await api.saveArticle(owner, { values: { ...values, language: "en", slug: "another-english", title: "Another English guide" } })).article;
  await assert.rejects(api.saveArticle(owner, { id: other.id, expected_revision: other.revision, values: { ...values, language: "en", slug: "another-english", title: "Another English guide" }, translation_article_id: ar.id }), (error) => error.code === "article_translation_taken"); checks += 1;
  const unlinked = (await api.saveArticle(owner, { id: en.id, expected_revision: en.revision, values: { ...values, language: "en", slug: "mountain-view-guide-en", title: "Mountain View guide" }, translation_article_id: "" })).article;
  check(unlinked.translation_key === null, "an empty selection unlinks");
  const kept = (await api.saveArticle(owner, { id: ar.id, expected_revision: 1, values })).article;
  check(kept.translation_key === arRow.translation_key, "omitting the field keeps the existing pairing");

  // ---- public page ----
  const published = {
    id: "a", status: "published", language: "ar", title: "دليل ماونتن فيو", slug: "mountain-view-guide", excerpt: "مقدمة",
    body_markdown: "## القسم\nنص", meta_title: "دليل", meta_description: "وصف", focus_keyword: "ماونتن فيو التجمع",
    key_takeaways: ["نقطة <b>أولى</b>"], faq: [{ question: "فين المشروع؟", answer: "في التجمع." }], translation_key: "11111111-1111-4111-8111-111111111111",
    hero_image_url: "https://example.com/hero.webp", reviewed_by_name: "Owner", reviewed_at: "2026-10-10T10:00:00Z", published_at: "2026-10-10T10:00:00Z", updated_at: "2026-10-10T10:00:00Z",
  };
  const pair = { ...published, id: "b", language: "en", slug: "mountain-view-guide" };
  const html = renderEditorialArticle(published, pair);
  check(/id="key-takeaways"/.test(html) && /نقطة &lt;b&gt;أولى&lt;\/b&gt;/.test(html), "takeaways render escaped at the top");
  check(/"@type":"FAQPage"/.test(html) && /فين المشروع؟/.test(html), "FAQ renders visibly and as FAQPage schema");
  check(/hreflang="en" href="https:\/\/tycoons-inv\.com\/en\/guides\/mountain-view-guide\/"/.test(html), "paired article emits hreflang");
  check(/og:image" content="https:\/\/example\.com\/hero\.webp"/.test(html) && /"keywords":"ماونتن فيو التجمع"/.test(html), "hero image and keyword reach metadata");
  check(!/hreflang="en"/.test(renderEditorialArticle(published, { ...pair, translation_key: "22222222-2222-4222-8222-222222222222" })), "a mismatched pair key emits no hreflang");
  check(!/hreflang="en"/.test(renderEditorialArticle(published, { ...pair, status: "draft" })), "an unpublished counterpart emits no hreflang");
  const plainHtml = renderEditorialArticle({ ...published, key_takeaways: undefined, faq: undefined, hero_image_url: null, translation_key: null });
  check(plainHtml && !/FAQPage/.test(plainHtml) && !/key-takeaways/.test(plainHtml), "rows without SEO fields still render");

  // ---- editor SEO score ----
  const editor = fs.readFileSync(path.join(root, "src/components/admin/ArticlesTab.tsx"), "utf8");
  const helpers = editor.slice(0, editor.indexOf("function Preview(")).replace(/^import .*\n/gm, "");
  const sandbox = {};
  vm.runInNewContext(`${transpile(helpers)}\nglobalThis.seo = { seoChecks, seoScore, geoChecks, aeoChecks };`, sandbox);
  const strong = {
    language: "ar", focus_keyword: "كمبوند ماونتن فيو", title: "كمبوند ماونتن فيو: دليل كامل", slug: "mountain-view-new-cairo-guide",
    meta_title: "كمبوند ماونتن فيو في التجمع الخامس: دليل المشتري الكامل", meta_description: `كمبوند ماونتن فيو ${"وصف مفيد ".repeat(12)}`.slice(0, 140),
    excerpt: "مقدمة", key_takeaways: ["أ", "ب", "ج"], faq: [{ question: "س1", answer: "ج1" }, { question: "س2", answer: "ج2" }, { question: "س3", answer: "ج3" }],
    body_markdown: `كمبوند ماونتن فيو إجابة مباشرة.\n\n## كمبوند ماونتن فيو فين؟\n${"كلام مفيد ".repeat(620)}\n## ب\n[المشروع](/projects/mountain-view)\n## ج\n[وحدة](/units/u-1)\n## د\nنص`,
    target_type: "project", project_id: "project-1", area_name: null, source_refs: [],
  };
  const strongChecks = sandbox.seo.seoChecks(strong);
  check(sandbox.seo.seoScore(strongChecks) === 100, `a complete article scores 100 (got ${sandbox.seo.seoScore(strongChecks)}: ${strongChecks.filter((c) => c.earned < c.weight).map((c) => c.id).join(",")})`);
  check(strongChecks.reduce((sum, item) => sum + item.weight, 0) === 100, "weights add up to 100");
  check(sandbox.seo.seoScore(sandbox.seo.seoChecks({ ...strong, focus_keyword: "كمبوند ماونتن فيو".replace("ة", "ه") })) === 100, "Arabic letter variants still match");
  const spread = sandbox.seo.seoChecks({ ...strong, focus_keyword: "5A التجمع الخامس", meta_description: "5A في التجمع الخامس على الطريق الدائري" });
  check(spread.find((item) => item.id === "keyword_meta_description").earned === 4, "keyword words separated by في still count");
  const missing = sandbox.seo.seoChecks({ ...strong, focus_keyword: "5A التجمع الخامس", meta_description: "مشروع في القاهرة الجديدة" });
  check(missing.find((item) => item.id === "keyword_meta_description").earned === 0, "missing keyword words do not count");
  const empty = sandbox.seo.seoChecks({ ...strong, focus_keyword: "", title: "", slug: "", meta_title: "", meta_description: "", excerpt: "", body_markdown: "", key_takeaways: [], faq: [] });
  check(sandbox.seo.seoScore(empty) === 0, "an empty article scores 0");
  check(sandbox.seo.seoChecks({ ...strong, focus_keyword: "ذا ١٠١ المستقبل" }).find((item) => item.id === "keyword").earned === 5, "a keyword with Arabic-Indic digits loses half");

  // ---- GEO and AEO scores ----
  const guide = {
    ...strong, focus_keyword: "كريسنت ووك", excerpt: "كريسنت ووك كمبوند سكني من مراكز في التجمع السادس بالقاهرة الجديدة.",
    key_takeaways: ["كريسنت ووك من مراكز في التجمع السادس.", "كريسنت ووك على مساحة 118 فدان.", "كريسنت ووك قريب من طريق العين السخنة.", "كريسنت ووك فيه شقق وفيلات."],
    faq: [1, 2, 3, 4, 5, 6].map((n) => ({ question: n % 2 ? `كريسنت ووك فين بالظبط ${n}؟` : `سؤال ${n}؟`, answer: "في التجمع السادس. والوصول سهل." })),
    source_refs: [{ type: "web", url: "https://marakez.net" }, { type: "web", url: "https://news.example" }, { type: "project", url: "/projects/x" }],
    body_markdown: [
      "كريسنت ووك كمبوند سكني من مراكز في التجمع السادس على مساحة 118 فدان.",
      "## موقع كريسنت ووك", "### كريسنت ووك فين بالظبط؟", "كريسنت ووك في التجمع السادس قريب من الكيلو 20 وطريق 90.",
      "- طريق العين السخنة.\n- الدائري الأوسطي.", "## مين مطور كريسنت ووك؟", "مراكز هي مطور كريسنت ووك.",
      "- مول العرب.\n- رملة.", "كريسنت ووك فيه ممشى أخضر. وكريسنت ووك مناسب للعيلة.",
    ].join("\n\n"),
  };
  const geo = sandbox.seo.geoChecks(guide);
  const aeo = sandbox.seo.aeoChecks(guide);
  check(geo.reduce((sum, item) => sum + item.weight, 0) === 100 && aeo.reduce((sum, item) => sum + item.weight, 0) === 100, "GEO and AEO weights add up to 100");
  check(sandbox.seo.seoScore(geo) === 100, `a quotable guide scores 100 on GEO (got ${sandbox.seo.seoScore(geo)}: ${geo.filter((c) => c.earned < c.weight).map((c) => c.id).join(",")})`);
  check(sandbox.seo.seoScore(aeo) === 100, `an answer-ready guide scores 100 on AEO (got ${sandbox.seo.seoScore(aeo)}: ${aeo.filter((c) => c.earned < c.weight).map((c) => c.id).join(",")})`);
  const english = sandbox.seo.geoChecks({ ...guide, body_markdown: `${guide.body_markdown}\n\nمشاريع AEON Towers و Ramla و Mall of Arabia و U Residences.` });
  check(english.find((item) => item.id === "geo_language").earned === 0, "English names inside Arabic text are flagged");
  check(sandbox.seo.geoChecks({ ...guide, body_markdown: `${guide.body_markdown}\n\n[شقة](/units/abc) و Tycoons` }).find((item) => item.id === "geo_language").earned === 10, "link URLs and Tycoons are not counted as English text");
  const weakAeo = sandbox.seo.aeoChecks({ ...guide, faq: [{ question: "س؟", answer: `${"كلمة ".repeat(40)}. جملة. جملة. جملة.` }], excerpt: "" , body_markdown: "نص من غير أسئلة.\n\n## الموقع\n\nنص." });
  check(sandbox.seo.seoScore(weakAeo) <= 15, `an article with no answers scores low on AEO (got ${sandbox.seo.seoScore(weakAeo)})`);

  // Keyword stuffing (Dec 2026): the full phrase repeated 14 times in a long-tail keyword was 6% of the words.
  const stuffedKeyword = "لافيستا راس الحكمة الساحل الشمالي";
  const stuffedBody = `${`${stuffedKeyword} قرية ساحلية هادية. `.repeat(14)}\n\n${"كلام مفيد ".repeat(450)}`;
  const stuffed = sandbox.seo.seoChecks({ ...strong, focus_keyword: stuffedKeyword, body_markdown: stuffedBody }).find((item) => item.id === "keyword_density");
  check(stuffed && stuffed.earned === 0, `a stuffed keyword (6%) loses the density points (got ${stuffed && stuffed.label})`);
  check(sandbox.seo.seoChecks(strong).find((item) => item.id === "keyword_density").earned === 5, "a natural keyword share keeps the density points");
  const crowded = sandbox.seo.geoChecks({ ...guide, body_markdown: `${guide.body_markdown}\n\n${"كريسنت ووك جميل. ".repeat(40)}` }).find((item) => item.id === "geo_entity");
  check(crowded.earned === 5, `the name 40+ times in a short body loses half the entity points (got ${crowded.earned})`);
  const { shortName } = require("../netlify/functions/_article-generation.cjs");
  const lvPrompt = buildOpenAiRequest({ action: "draft", language: "ar", targetType: "project", projectId: "p1", topic: "x", researchFacts: [], seoBrief: { keyword: stuffedKeyword, source: "google_autocomplete", competitors: [] } }, [{ id: "p1", name: "La Vista Ras El Hikma", developer: "La Vista", location: "North Coast", slug: "lv" }], []).input[0].content;
  check(lvPrompt.includes(`## موقع ${stuffedKeyword} وإزاي توصله`) && lvPrompt.includes("## عيوب لافيستا راس الحكمة:") && lvPrompt.includes("«لافيستا راس الحكمة» 6 to 12 times") && lvPrompt.includes("under 2.5%"), "the writer gets the short name, a 6-12 cap and the 2.5% limit");
  check(shortName(stuffedKeyword) === "لافيستا راس الحكمة" && shortName("سولاي التجمع الخامس") === "سولاي" && shortName("كمبوند لافيستا سيتي العاصمة الإدارية") === "لافيستا سيتي", "the short name drops the area and «كمبوند»");
  check(shortName("ذا 101") === "ذا 101" && shortName("التجمع الخامس") === "التجمع الخامس" && shortName("Solay New Cairo") === "Solay", "short names keep the project's own words");

  // Area hub links, keyword heading repair and the longer body target.
  check(JSON.stringify(areaLinks([{ location: "New Cairo" }, { location: "التجمع الخامس" }, { location: "Unknown place" }], "ar")) === JSON.stringify([{ label: "القاهرة الجديدة والتجمع", url: "/ar/areas/new-cairo" }]), "area links are deduplicated, indexable and localized");
  check(areaLinks([{ location: "New Cairo" }], "en")[0].url === "/en/areas/new-cairo", "English drafts link the English area page");
  const draftRequest = JSON.stringify(buildOpenAiRequest({ action: "draft", language: "ar", targetType: "project", projectId: "project-1", topic: "دليل Mountain View" }, projects, []));
  check(draftRequest.includes("/ar/areas/new-cairo") && draftRequest.includes("area page at least once"), "draft prompt approves and asks for the area page link");
  check(draftRequest.includes("at least 1100") && draftRequest.includes("first '## ' heading"), "draft prompt asks for a longer body and the keyword in the first heading");
  const repaired = ensureKeywordHeading("مقدمة\n\n## ليه موقع Avelin مهم؟\nنص\n## قبل ما تقرر\nنص", "Avelin التجمع الخامس");
  check(repaired.includes("## Avelin التجمع الخامس: ليه موقع Avelin مهم؟"), "a missing keyword is added to the first content heading");
  check(ensureKeywordHeading("## Avelin في التجمع الخامس\nنص", "Avelin التجمع الخامس") === "## Avelin في التجمع الخامس\nنص", "a heading with every keyword word is left alone");
  check(ensureKeywordHeading("## قبل ما تقرر\nنص", "Avelin") === "## قبل ما تقرر\nنص", "the closing section heading is never rewritten");
  check(ensureKeywordHeading("## عنوان\nنص", "") === "## عنوان\nنص", "no keyword means no change");
  const areaHtml = renderSafeMarkdown("شوف [التجمع الخامس](/ar/areas/new-cairo) و[المطور](/en/developers/times) و[x](/ar/areas/../a) و[y](https://evil.example)");
  check(areaHtml.includes('<a href="/ar/areas/new-cairo">') && areaHtml.includes('<a href="/en/developers/times">'), "area and developer links render publicly");
  check(!areaHtml.includes('href="/ar/areas/..') && !areaHtml.includes('href="https://evil'), "unsafe or external links stay plain text");

  // Closing heading, project link, factual takeaways, broker sources.
  check(normalizeClosingHeading("نص\n\nقبل ما تقرر\nنص", "ar").includes("\n## قبل ما تقرر\n"), "a plain closing line becomes a ## heading");
  check(normalizeClosingHeading("**Before you decide:**", "en") === "## Before you decide", "bold English closing line becomes a ## heading");
  check(normalizeClosingHeading("قبل ما تقرر تأكد من المعلومات", "ar") === "قبل ما تقرر تأكد من المعلومات", "a sentence starting with the phrase is untouched");
  const mv = { name: "Mountain View 1.1", slug: "mountain-view-1-1--mountain-view" };
  const linked = ensureProjectLink("مقدمة\n\n## عنوان\nنص", mv, "ar");
  check(linked.split("\n")[2].includes("[Mountain View 1.1](/projects/mountain-view-1-1--mountain-view)") && linked.indexOf("](/projects/") < linked.indexOf("## عنوان"), "a missing project link is added after the opening paragraph");
  check(ensureProjectLink(linked, mv, "ar") === linked, "an existing project link is not duplicated");
  check(JSON.stringify(factualTakeaways(["أ", "ب", "ج", "قبل الشراء راجع دلائل الإدارة."])) === JSON.stringify(["أ", "ب", "ج"]), "advice takeaways are dropped when three facts remain");
  check(factualTakeaways(["أ", "راجع العقد"]).length === 2, "takeaways are kept when dropping would leave fewer than three");
  check(isBrokerSource({ url: "https://shary.eg/ar/project/x", title: "x" }) && isBrokerSource({ url: "https://new-projects-media.propertyfinder.com/a.pdf", title: "brochure" }), "portals and brokers are not sources");
  check(isBrokerSource({ url: "https://www.mountain-viewegypt.org/", title: "ماونتن فيو 1.1 | استلام فوري من 14.5 مليون" }), "sales landing pages are not sources");
  check(!isBrokerSource({ url: "https://www.mountainviewegypt.com/", title: "Mountain View Projects | Luxury Gated Community In Egypt" }), "developer sites stay");
  const parsedDraft = parseOpenAiOutput({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ title: "Mountain View دليل", slug: "mountain-view-guide", excerpt: "مقدمة", meta_title: "Mountain View دليل", meta_description: "وصف", body_markdown: "Mountain View مشروع.\n\n## Mountain View\nنص\n\nقبل ما تقرر\nنص", focus_keyword: "Mountain View", key_takeaways: ["أ", "ب", "ج", "تأكد من العقد"], faq: [], comparison_project_ids: [], unit_evidence: [], claim_evidence: [] }) }] }] }, "draft", { input: { action: "draft", language: "ar", targetType: "project", projectId: "project-1" }, projects, units: [] });
  check(parsedDraft.body_markdown.includes("[Mountain View](/projects/mountain-view)") && parsedDraft.body_markdown.includes("## قبل ما تقرر") && parsedDraft.key_takeaways.length === 3, "draft output gets the project link, closing heading and factual takeaways");
  const pageHero = renderEditorialArticle({ ...published, hero_image_url: "https://tycoons-inv.com/projects/mountain-view-1-1--mountain-view" });
  check(!pageHero.includes('og:image" content="https://tycoons-inv.com/projects/'), "a page URL never becomes og:image");
  const realHero = renderEditorialArticle({ ...published, hero_image_url: "https://coqnjymekrkoausiiytm.supabase.co/storage/v1/object/public/media/a.webp" });
  check(realHero.includes("a.webp"), "an image file becomes og:image");

  const research = parseOpenAiOutput({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ notes: "", facts: [
    { fact: "المشروع قريب من الطريق الدائري.", category: "location", confidence: "corroborated", sources: [{ url: "https://shary.eg/a", title: "x" }, { url: "https://dev.example/a", title: "Developer" }] },
    { fact: "المشروع فيه نادي اجتماعي كبير.", category: "amenities", confidence: "official", sources: [{ url: "https://dev.example/b", title: "Developer" }, { url: "https://www.aqarmap.com.eg/b", title: "Aqarmap" }] },
  ] }) }] }] }, "research", { input: { action: "research", language: "ar", targetType: "project", topic: "دليل" }, projects });
  check(research.facts.length === 1 && research.facts[0].sources.every((source) => !/aqarmap|shary/.test(source.url)), "broker sources are removed from research facts");
  check(research.excluded.some((item) => item.reason === "broker_source"), "a fact corroborated only with a broker is excluded");

  console.log(`Article SEO/GEO field tests passed (${checks} checks; offline only).`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
