// Article cost log (article_ai_usage), research context from our own data, 5 searches max.
const assert = require("node:assert/strict");
let checks = 0;
const check = (ok, label) => { assert.ok(ok, label); checks += 1; };

(async () => {
  process.env.ANTHROPIC_API_KEY = "test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  delete process.env.ARTICLE_OPENAI_FALLBACK;
  const { __test } = require("../netlify/functions/article-generate.cjs");
  const { buildResearchRequest } = require("../netlify/functions/_article-generation.cjs");

  // 1. Prices: Opus 4$/20$, Sonnet 2$/10$, search 1 cent; cache reads 10% and cache writes 125% of input
  //    (input_tokens already includes the cached tokens, Dec 2026).
  check(Math.abs(__test.callCost("claude-opus-5-5", { input_tokens: 10000, output_tokens: 5000 }) - 0.14) < 1e-9, "Opus: 10k in + 5k out = 0.14$");
  check(Math.abs(__test.callCost("claude-sonnet-5-5-20261101", { input_tokens: 50000, output_tokens: 2000, web_searches: 5 }) - 0.17) < 1e-9, "Sonnet research: 50k in + 2k out + 5 searches = 0.17$");
  check(Math.abs(__test.callCost("claude-sonnet-5-5", { input_tokens: 20000, cache_read_input_tokens: 20000 }) - 0.004) < 1e-9, "cache reads cost 10% of input");
  check(Math.abs(__test.callCost("claude-sonnet-5-5", { input_tokens: 10000, cache_creation_input_tokens: 10000 }) - 0.025) < 1e-9, "cache writes cost 125% of input");

  check(Math.abs(__test.callCost("gpt-6.3-astra", { input_tokens: 10000, input_tokens_details: { cached_tokens: 5000 }, output_tokens: 1000 }) - 0.082) < 1e-9, "Astra standard rates with cached input");
  check(Math.abs(__test.callCost("gpt-6.3-astra", { input_tokens: 273000, output_tokens: 1000 }) - 4.428) < 1e-9, "Astra long context");

  // 2. Every provider call inside a run is logged with its stage, model, tokens and cost.
  const posts = [];
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("/rest/v1/article_ai_usage")) { posts.push(JSON.parse(options.body)); return new Response(null, { status: 201 }); }
    return new Response(JSON.stringify({ id: "m1", model: "claude-opus-5-5", type: "message", stop_reason: "end_turn", content: [{ type: "text", text: "{\"ok\":1}" }], usage: { input_tokens: 10000, output_tokens: 5000 } }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const request = { model: "x", input: [{ role: "user", content: "hi" }], max_output_tokens: 2000 };
  await __test.usageContext.run({ runId: "run-1", projectId: "11111111-1111-1111-1111-111111111111", language: "ar", action: "write", stage: "draft" }, () => __test.providerCall(request, 60000, "sid"));
  check(posts.length === 1 && posts[0].run_id === "run-1" && posts[0].stage === "draft" && posts[0].model === "claude-opus-5-5" && posts[0].ok === true, "a successful call is logged with run and stage");
  check(posts[0].cost_usd === 0.14 && posts[0].input_tokens === 10000 && posts[0].output_tokens === 5000, "logged cost and tokens");

  global.fetch = async (url, options = {}) => {
    if (String(url).includes("/rest/v1/article_ai_usage")) { posts.push(JSON.parse(options.body)); return new Response(null, { status: 201 }); }
    return new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "x" } }), { status: 529, headers: { "content-type": "application/json" } });
  };
  const originalError = console.error; console.error = () => {};
  await assert.rejects(__test.usageContext.run({ runId: "run-2", stage: "web_research" }, () => __test.providerCall(request, 60000, "sid"))); checks += 1;
  console.error = originalError;
  check(posts.length === 2 && posts[1].ok === false && posts[1].stage === "web_research" && posts[1].error, "a failed call is logged too (no OpenAI fallback)");

  // Outside a run (e.g. tests, other actions) nothing is written.
  posts.length = 0;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("/rest/v1/article_ai_usage")) posts.push(1);
    return new Response(JSON.stringify({ id: "m", model: "claude-opus-5-5", type: "message", stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: {} }), { status: 200, headers: { "content-type": "application/json" } });
  };
  await __test.providerCall(request, 60000, "sid");
  check(posts.length === 0, "no run context, no log row");

  // 3. Research gets our own data and what buyers search for, with at most 5 searches.
  const project = { id: "p1", name: "Solay", developer: "Living Yards", location: "New Cairo", hero_text: "Next to Al Ahly club", description: "Residential compound", highlights: ["Club park"], faq: [{ question: "Where is it?", answer: "Fifth Settlement" }] };
  const known = __test.knownFacts(project, [{ unit_type: "Apartment", area_sqm: 120 }, { unit_type: "Duplex", area_sqm: 210 }]);
  check(known.includes("Solay by Living Yards in New Cairo") && known.includes("Club park") && known.includes("Q: Where is it? A: Fifth Settlement") && known.includes("Apartment, Duplex (120 to 210 m²)"), "known facts come from the project and our units");
  check(!/price|جنيه|EGP/i.test(known), "known facts carry no prices");
  const intent = __test.searchIntent({ variants: ["سولاي", "سولاي التجمع الخامس"], questions: ["سولاي فين"], gsc_queries: [{ query: "solay new cairo", clicks: 0 }] });
  check(intent.includes("Search phrases: سولاي | سولاي التجمع الخامس") && intent.includes("Buyer questions: سولاي فين") && intent.includes("solay new cairo"), "search intent has phrases, questions and Search Console queries");
  const research = buildResearchRequest({ language: "ar", topic: "سولاي", knownFacts: known, searchIntent: intent }, [project]);
  const user = research.input[1].content; const system = research.input[0].content;
  check(research.max_tool_calls === 5, "research is capped at 5 searches");
  check(user.includes("Already known from our own data") && user.includes("What buyers search for") && system.includes("do not spend searches repeating it"), "research prompt carries our data and the buyer intent");
  const plain = buildResearchRequest({ language: "ar", topic: "سولاي" }, [project]);
  check(!plain.input[1].content.includes("Already known"), "the plain research action is unchanged");

  // 4. Thinking effort: light jobs ask for "low"; the draft keeps the model default.
  const { toClaudeRequest } = require("../netlify/functions/_anthropic-provider.cjs");
  const { buildTranslateRequest, buildExpandRequest, buildOpenAiRequest } = require("../netlify/functions/_article-generation.cjs");
  const { buildKeywordVariantsRequest, matchesOurArea } = require("../netlify/functions/_seo-brief.cjs");
  check(toClaudeRequest(research).output_config?.effort === "low", "research: low effort");
  check(toClaudeRequest(buildKeywordVariantsRequest(project)).output_config?.effort === "low", "keyword spellings: low effort");
  const draftReq = buildOpenAiRequest({ action: "draft", language: "ar", targetType: "project", projectId: "p1", topic: "x", researchFacts: [] }, [project], []);
  check(!toClaudeRequest(draftReq).output_config?.effort, "the draft keeps the model default (medium)");
  check(toClaudeRequest(buildExpandRequest(draftReq, { body_markdown: "x" }, 1200, 1400)).output_config?.effort === "low", "expand: low effort");
  const tr = buildTranslateRequest({ action: "draft", language: "en", targetType: "project", projectId: "p1", topic: "x", researchFacts: [] }, [project], [], { title: "t", body_markdown: "b", key_takeaways: [], faq: [] });
  if (!process.env.OPENAI_ARTICLE_MODEL && !process.env.OPENAI_RESEARCH_MODEL) {
    for (const req of [research, buildKeywordVariantsRequest(project), draftReq, tr]) {
      check(req.model === "gpt-6.3-astra" && req.reasoning?.effort === "medium", "Astra medium default");
    }
  }
  check(toClaudeRequest(tr).output_config?.effort === "low", "translation: low effort");

  // 5. A keyword never names another settlement than our data (Nest: 6th, portals say 5th).
  const nest = { name: "Nest", sub_area: "6th Settlement", location: "6th settlement, New Cairo" };
  check(!matchesOurArea("كمبوند نيست التجمع الخامس", nest) && matchesOurArea("كمبوند نيست التجمع السادس", nest) && matchesOurArea("كمبوند نيست", nest), "6th-settlement project rejects a 5th-settlement keyword");
  check(matchesOurArea("كمبوند نيست التجمع الخامس", { location: "New Cairo" }), "no settlement in our data: any keyword is fine");

  // 6. Research conflicts with our location become pending change requests (never applied directly).
  const parse = require("../netlify/functions/_article-generation.cjs").parseOpenAiOutput;
  const researchText = JSON.stringify({ facts: [], notes: "", data_conflicts: [
    { field: "sub_area", ours: "5th Settlement", found: "6th Settlement", confidence: "official", sources: [{ url: "https://www.nawassy.com/projects", title: "N Developments" }] },
    { field: "location", ours: "New Cairo", found: "Mostakbal City", confidence: "corroborated", sources: [{ url: "https://news.example.com/a", title: "a" }] },
    { field: "developer", ours: "x", found: "y", confidence: "official", sources: [{ url: "https://dev.example.com", title: "d" }] },
    { field: "sub_area", ours: "x", found: "z", confidence: "official", sources: [{ url: "https://www.nawy.com/compound/1", title: "broker" }] },
  ] });
  const parsed = parse({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: researchText }] }] }, "research", { input: { language: "ar", topic: "x" }, projects: [project] });
  check(parsed.data_conflicts.length === 1 && parsed.data_conflicts[0].found === "6th Settlement", "only an official/2-source location conflict survives (not developer, not broker, not 1 source)");

  const calls = [];
  global.fetch = async (url, options = {}) => {
    const u = String(url);
    calls.push({ url: u, method: options.method || "GET", body: options.body ? JSON.parse(options.body) : null });
    if (u.includes("/admin_users")) return new Response(JSON.stringify([{ id: "bot-1" }]), { status: 200, headers: { "content-type": "application/json" } });
    if (u.includes("/admin_change_requests") && !options.method) return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(null, { status: 201 });
  };
  const nestRow = { id: "p-nest", name: "Nest", location: "New Cairo", sub_area: "5th Settlement" };
  const made = await __test.proposeDataFixes(nestRow, parsed.data_conflicts);
  const post = calls.find((call) => call.method === "POST");
  check(made.length === 1 && post && post.body.status === "pending" && post.body.created_by === "bot-1" && post.body.before === null, "a pending change request is created by the research user");
  check(post.body.ops[0].op === "project_update" && post.body.ops[0].values.sub_area === "6th Settlement" && post.body.summary.includes("nawassy.com") && post.body.summary.includes("5th Settlement"), "the request carries the new value, our old value and the source");
  calls.length = 0;
  global.fetch = async (url, options = {}) => {
    const u = String(url); calls.push({ method: options.method || "GET" });
    if (u.includes("/admin_users")) return new Response(JSON.stringify([{ id: "bot-1" }]), { status: 200, headers: { "content-type": "application/json" } });
    if (u.includes("/admin_change_requests") && !options.method) return new Response(JSON.stringify([{ ops: [{ op: "project_update", values: { sub_area: "6th Settlement" } }] }]), { status: 200, headers: { "content-type": "application/json" } });
    return new Response(null, { status: 201 });
  };
  check((await __test.proposeDataFixes(nestRow, parsed.data_conflicts)).length === 0 && !calls.some((call) => call.method === "POST"), "no duplicate while one is pending");
  check((await __test.proposeDataFixes({ ...nestRow, sub_area: "6th Settlement" }, parsed.data_conflicts)).length === 0, "nothing when our data already says it");

  console.log(`Article usage and research-context tests passed (${checks} checks; offline only).`);
})().catch((error) => { console.error(error); process.exit(1); });
