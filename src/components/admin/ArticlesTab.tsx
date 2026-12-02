import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { adminApi, AdminApiError, isImageUrl, type AdminArticle, type AdminProject, type ArticleFaqItem, type ArticleValues, type ResearchFact, type ResearchResult, type SeoBrief, type TopicIdea } from "../../lib/adminApi";
import { useAdmin } from "./AdminContext";
import { Badge, EmptyState, Modal, inputClass } from "./ui";
import EditorialWorkflowPanel from "./EditorialWorkflowPanel";
import HeroImagePicker from "./HeroImagePicker";
import { applyLines, articleProjects, canonicalProject, cleanBody, cleanText, issueInArabic, numericLines, repairSources, safeSlug, stripNumbers } from "../../lib/articleAutofix";
import ArticleQueue from "./ArticleQueue";

const emptyArticle = (): ArticleValues => ({
  language: "ar", title: "", slug: "", excerpt: "", body_markdown: "", meta_title: "", meta_description: "",
  target_type: "project", project_id: null, area_name: null, source_refs: [],
  focus_keyword: "", key_takeaways: [], faq: [], hero_image_url: null,
});

// Older rows (or rows saved before the SEO migration) may lack the SEO fields.
const withSeoDefaults = <T extends ArticleValues>(article: T): T => ({
  ...article,
  focus_keyword: article.focus_keyword ?? "",
  key_takeaways: Array.isArray(article.key_takeaways) ? article.key_takeaways : [],
  faq: Array.isArray(article.faq) ? article.faq : [],
  hero_image_url: article.hero_image_url ?? null,
});

const articleFingerprint = (article: ArticleValues) => JSON.stringify({
  language: article.language, title: article.title, slug: article.slug, excerpt: article.excerpt,
  body_markdown: article.body_markdown, meta_title: article.meta_title, meta_description: article.meta_description,
  target_type: article.target_type, project_id: article.project_id, area_name: article.area_name, source_refs: article.source_refs,
  focus_keyword: article.focus_keyword ?? "", key_takeaways: article.key_takeaways ?? [], faq: article.faq ?? [], hero_image_url: article.hero_image_url ?? null,
});

const REVIEW_FIELD_LABELS: Record<string, string> = {
  title: "العنوان", slug: "الرابط", excerpt: "المقدمة", body_markdown: "نص المقال",
  meta_title: "عنوان SEO", meta_description: "وصف SEO", source_refs: "المصادر",
  claim_evidence: "أدلة الحقائق", unit_evidence: "أدلة الوحدات", comparison_project_ids: "مشاريع المقارنة",
  language: "اللغة", target_type: "النطاق", project_id: "المشروع", area_name: "المنطقة",
  focus_keyword: "الكلمة المفتاحية", key_takeaways: "الخلاصة", faq: "الأسئلة الشائعة", hero_image_url: "الصورة الرئيسية",
};

// ---------- SEO / GEO score (pure; runs on every keystroke, no network) ----------

type SeoCheck = { id: string; label: string; hint: string; weight: number; earned: number };

const normalizeSearchText = (value: string) => String(value || "")
  .normalize("NFKC").toLocaleLowerCase()
  .replace(/[ً-ْـ]/g, "")
  .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
  .replace(/\s+/g, " ").trim();

// Exact phrase, or every keyword word present (Arabic inserts في/من between words).
const containsKeyword = (haystack: string, keyword: string) => {
  const needle = normalizeSearchText(keyword);
  if (!needle) return false;
  const text = normalizeSearchText(haystack);
  if (text.includes(needle)) return true;
  const words = needle.split(" ").filter((word) => word.length > 1);
  return words.length > 1 && words.every((word) => text.includes(word));
};

const countWords = (value: string) => String(value || "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").split(/\s+/).filter((word) => /\p{L}/u.test(word)).length;

function seoChecks(values: ArticleValues): SeoCheck[] {
  const keyword = (values.focus_keyword || "").trim();
  const body = values.body_markdown || "";
  const lines = body.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const firstParagraph = lines.find((line) => !/^#{1,6}\s|^[-*]\s/.test(line)) || "";
  const h2s = lines.filter((line) => /^##\s/.test(line));
  const takeaways = (values.key_takeaways || []).filter((item) => item.trim());
  const faq = (values.faq || []).filter((item) => item.question.trim() && item.answer.trim());
  const internalLinks = new Set([...body.matchAll(/\]\((\/(?:projects|units|guides|ar\/areas|en\/areas|ar\/developers|en\/developers)\/[^)\s]+)\)/g)].map((match) => match[1])).size;
  const words = countWords(body) + takeaways.reduce((sum, item) => sum + countWords(item), 0) + faq.reduce((sum, item) => sum + countWords(`${item.question} ${item.answer}`), 0);
  const metaTitle = (values.meta_title || values.title || "").trim();
  const metaDescription = (values.meta_description || values.excerpt || "").trim();
  const slugWords = (values.slug || "").split("-").filter(Boolean).length;
  // Project guides: 1200+ words in Arabic, 800+ in English (body + takeaways + FAQ); other articles 900+.
  const minWords = values.target_type === "project" ? (values.language === "en" ? 800 : 1200) : 900;
  // Keyword stuffing (Dec 2026): the full phrase as a share of the body's words; over 2.5% reads as spam.
  const keywordWords = countWords(keyword) || 1;
  const bodyWordCount = countWords(body);
  const fullMentions = keyword ? normalizeSearchText(visibleText(body)).split(normalizeSearchText(keyword)).length - 1 : 0;
  const density = bodyWordCount ? (fullMentions * keywordWords * 100) / bodyWordCount : 0;
  const check = (id: string, label: string, hint: string, weight: number, ratio: number): SeoCheck => ({ id, label, hint, weight, earned: Math.round(weight * Math.max(0, Math.min(1, ratio))) });
  return [
    check("keyword", "كلمة مفتاحية محددة", "اكتب العبارة اللي العميل بيكتبها في جوجل (2-6 كلمات)، بأرقام إنجليزي (101 مش ١٠١).", 10, !keyword ? 0 : /[٠-٩۰-۹]/.test(keyword) ? 0.5 : 1),
    check("keyword_title", "الكلمة في العنوان", "حط الكلمة المفتاحية في أول العنوان.", 10, containsKeyword(values.title, keyword) ? 1 : 0),
    check("keyword_meta_title", "الكلمة في عنوان SEO", "عنوان SEO هو اللي بيظهر في نتايج جوجل.", 5, containsKeyword(metaTitle, keyword) ? 1 : 0),
    check("meta_title_length", `طول عنوان SEO (${metaTitle.length} حرف)`, "الأفضل من 35 لـ 60 حرف عشان ميتقصّش.", 8, metaTitle.length >= 35 && metaTitle.length <= 60 ? 1 : metaTitle.length >= 20 && metaTitle.length <= 70 ? 0.5 : 0),
    check("meta_description_length", `طول وصف SEO (${metaDescription.length} حرف)`, "الأفضل من 120 لـ 160 حرف: إجابة مباشرة + سبب للضغط.", 8, metaDescription.length >= 120 && metaDescription.length <= 160 ? 1 : metaDescription.length >= 80 && metaDescription.length <= 200 ? 0.5 : 0),
    check("keyword_meta_description", "الكلمة في وصف SEO", "جوجل بيعمل bold للكلمة في الوصف.", 4, containsKeyword(metaDescription, keyword) ? 1 : 0),
    check("keyword_intro", "الكلمة في أول فقرة", "أول فقرة لازم تجاوب على السؤال مباشرة وفيها الكلمة.", 8, containsKeyword(firstParagraph, keyword) ? 1 : 0),
    check("keyword_heading", "الكلمة في عنوان فرعي (##)", "حط الكلمة أو صيغة قريبة منها في عنوان فرعي واحد على الأقل.", 5, h2s.some((line) => containsKeyword(line, keyword)) ? 1 : 0),
    check("length", `طول المقال (${words} كلمة)`, `الأفضل ${minWords} كلمة أو أكتر من محتوى مفيد.`, 10, words >= minWords ? 1 : words >= minWords * 0.75 ? 0.6 : words >= 300 ? 0.3 : 0),
    check("structure", `عناوين فرعية (${h2s.length})`, "قسّم المقال لـ 4 أقسام على الأقل بعناوين ##، ويفضل بعضها يكون سؤال.", 5, h2s.length >= 4 ? 1 : h2s.length >= 2 ? 0.5 : 0),
    check("internal_links", `لينكات داخلية (${internalLinks})`, "اربط بصفحة المشروع أو المنطقة أو الوحدات (لينكين على الأقل).", 7, internalLinks >= 2 ? 1 : internalLinks === 1 ? 0.5 : 0),
    check("keyword_density", `تكرار الكلمة المفتاحية (${fullMentions} مرة · ${density.toFixed(1)}%)`, "الكلمة كاملة أقل من 2.5% من كلام المقال. في باقي النص اكتب اسم المشروع القصير أو «المشروع»: التكرار الزيادة جوجل بيعتبره حشو.", 5, !keyword || !fullMentions ? 0 : density <= 2.5 ? 1 : density <= 3.5 ? 0.5 : 0),
    check("slug", "رابط قصير وواضح", "كلمات إنجليزي صغيرة بينها - (من 3 لـ 8 كلمات).", 3, /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(values.slug || "") && slugWords >= 3 && slugWords <= 8 && (values.slug || "").length <= 75 ? 1 : 0),
    check("takeaways", `الخلاصة (${takeaways.length} نقاط)`, "3-5 جمل قصيرة بتجاوب مباشرة — دي اللي الـ AI بيقتبسها.", 6, takeaways.length >= 3 ? 1 : takeaways.length > 0 ? 0.5 : 0),
    check("faq", `أسئلة شائعة (${faq.length})`, "3 أسئلة على الأقل بإجابات قصيرة — بتظهر في جوجل وفي إجابات الـ AI.", 6, faq.length >= 3 ? 1 : faq.length > 0 ? 0.5 : 0),
  ];
}

const seoScore = (checks: SeoCheck[]) => checks.reduce((sum, item) => sum + item.earned, 0);

// ---------- GEO (cited by AI answers: ChatGPT, Gemini, Perplexity, Google AI) and
// AEO (picked as the direct answer: featured snippets, "People also ask", voice) ----------

const paragraphsOf = (body: string) => body.split(/\n\s*\n/).map((block) => block.trim()).filter((block) => block && !/^#{1,6}\s/.test(block) && !/^[-*]\s/.test(block));
const sentencesOf = (text: string) => String(text || "").split(/(?<=[.!؟?])\s+/).map((item) => item.trim()).filter(Boolean);
const QUESTION_HEADING = /[؟?]\s*$|^(?:#{2,3}\s+)?(?:فين|مين|إيه|ايه|ليه|إزاي|ازاي|كام|هل|امتى|إمتى|where|who|what|how|why|which|is|are|does|can|when)\b/i;
// The searched name's first word (e.g. «كريسنت» of «كريسنت ووك»): the entity AI answers must see.
const entityWord = (keyword: string) => normalizeSearchText(keyword).split(" ").find((word) => word.length > 2 && !["كمبوند", "مشروع", "compound", "project"].includes(word)) || "";
// Visible text only: links keep their label, URLs and the H1-style "— Latin name" tail are ignored.
const visibleText = (body: string) => body.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
const latinWordsIn = (text: string) => (visibleText(text).match(/[A-Za-z][A-Za-z'&.-]+/g) || []).filter((word) => !/^(?:Tycoons|m²|m2)$/i.test(word));

function geoChecks(values: ArticleValues): SeoCheck[] {
  const keyword = (values.focus_keyword || "").trim();
  const body = values.body_markdown || "";
  const paragraphs = paragraphsOf(body);
  const first = paragraphs[0] || "";
  const firstWords = countWords(first);
  const takeaways = (values.key_takeaways || []).filter((item) => item.trim());
  const entity = entityWord(keyword);
  const namedTakeaways = takeaways.filter((item) => entity && normalizeSearchText(item).includes(entity)).length;
  const shortTakeaways = takeaways.filter((item) => countWords(item) <= 30).length;
  const facts = (visibleText(body).match(/\d[\d.,]*/g) || []).length;
  const webSources = (values.source_refs || []).filter((ref) => ref && typeof ref === "object" && (ref as { type?: string }).type === "web").length;
  const avgParagraph = paragraphs.length ? paragraphs.reduce((sum, item) => sum + countWords(item), 0) / paragraphs.length : 0;
  const longParagraphs = paragraphs.filter((item) => countWords(item) > 90).length;
  const lists = (body.match(/(?:^|\n)(?:[-*]\s[^\n]*\n?)+/g) || []).length;
  const mentions = entity ? normalizeSearchText(visibleText(body)).split(entity).length - 1 : 0;
  const latin = values.language === "en" ? 0 : latinWordsIn(body).length;
  const arabicInEnglish = values.language === "en" ? (visibleText(body).match(/[\u0600-\u06ff]+/g) || []).length : 0;
  const foreign = latin + arabicInEnglish;
  const check = (id: string, label: string, hint: string, weight: number, ratio: number): SeoCheck => ({ id, label, hint, weight, earned: Math.round(weight * Math.max(0, Math.min(1, ratio))) });
  return [
    check("geo_definition", `أول فقرة تعريف (${firstWords} كلمة)`, "أول فقرة 2-3 جمل (أقل من 70 كلمة) فيها الاسم والمطور والمكان: دي الجملة اللي الـ AI بيقتبسها.", 15, containsKeyword(first, keyword) ? (firstWords > 0 && firstWords <= 70 ? 1 : 0.5) : 0),
    check("geo_takeaways", `خلاصة بتتقتبس لوحدها (${namedTakeaways}/${takeaways.length})`, "4-5 جمل، كل جملة فيها اسم المشروع وأقل من 30 كلمة، عشان تتفهم لوحدها برا المقال.", 15, takeaways.length >= 3 ? (namedTakeaways / takeaways.length) * 0.6 + (shortTakeaways / takeaways.length) * 0.4 : 0),
    check("geo_facts", `حقائق بأرقام (${facts})`, "3 أرقام موثقة على الأقل (المساحة بالفدان، الكيلو، اسم/رقم الطريق، المسافة).", 15, facts / 3),
    check("geo_sources", `مصادر خارجية (${webSources})`, "مصدرين على الأقل (موقع المطور + جريدة) في المراجع: الـ AI بيثق في الكلام الموثق.", 15, webSources / 2),
    check("geo_paragraphs", `فقرات قصيرة (متوسط ${Math.round(avgParagraph)} كلمة)`, "كل فقرة فكرة واحدة (أقل من 60 كلمة): الـ AI بيقتبس فقرات كاملة.", 10, avgParagraph && avgParagraph <= 60 && !longParagraphs ? 1 : avgParagraph <= 80 ? 0.5 : 0),
    check("geo_lists", `قوايم نقط (${lists})`, "قايمتين على الأقل (أنواع الوحدات، العيوب، الطرق): أسهل حاجة تتقتبس.", 10, lists / 2),
    // 5+ mentions so AI answers see the entity, but more than ~20 per 1000 words is stuffing.
    check("geo_entity", `اسم المشروع متكرر (${mentions} مرة)`, "اكتب اسم المشروع نفسه 5 لـ 15 مرة في النص، وفي الباقي «المشروع»: أكتر من كده بيبان حشو.", 10, mentions > Math.max(15, countWords(body) / 50) ? 0.5 : mentions / 5),
    check("geo_language", values.language === "en" ? `عربي وسط الإنجليزي (${foreign})` : `إنجليزي وسط العربي (${foreign} كلمة)`, "اكتب الأسماء بالحروف العربي في النص (الاسم اللاتيني في آخر العنوان بس).", 10, foreign === 0 ? 1 : foreign <= 3 ? 0.5 : 0),
  ];
}

function aeoChecks(values: ArticleValues): SeoCheck[] {
  const keyword = (values.focus_keyword || "").trim();
  const body = values.body_markdown || "";
  const faq = (values.faq || []).filter((item) => item.question.trim() && item.answer.trim());
  const entity = entityWord(keyword);
  const direct = faq.filter((item) => { const sentences = sentencesOf(item.answer); return sentences.length > 0 && sentences.length <= 3 && countWords(sentences[0]) <= 30; }).length;
  const named = faq.filter((item) => entity && normalizeSearchText(item.question).includes(entity)).length;
  const blocks = body.split(/\n(?=#{2,3}\s)/);
  const questionBlocks = blocks.filter((block) => /^#{2,3}\s/.test(block) && QUESTION_HEADING.test(block.split("\n")[0].trim()));
  const answered = questionBlocks.filter((block) => { const answer = paragraphsOf(block.split("\n").slice(1).join("\n"))[0] || ""; return answer && countWords(sentencesOf(answer)[0] || answer) <= 35; }).length;
  const excerpt = (values.excerpt || "").trim();
  const check = (id: string, label: string, hint: string, weight: number, ratio: number): SeoCheck => ({ id, label, hint, weight, earned: Math.round(weight * Math.max(0, Math.min(1, ratio))) });
  return [
    check("aeo_faq", `أسئلة شائعة (${faq.length})`, "6-9 أسئلة حقيقية من اللي الناس بتسألها في جوجل.", 20, faq.length >= 6 ? 1 : faq.length >= 3 ? 0.5 : 0),
    check("aeo_faq_direct", `إجابات مباشرة (${direct}/${faq.length})`, "أول جملة في كل إجابة تجاوب السؤال على طول (أقل من 30 كلمة)، والإجابة كلها 1-3 جمل.", 20, faq.length ? direct / faq.length : 0),
    check("aeo_faq_named", `أسئلة فيها اسم المشروع (${named}/${faq.length})`, "نص الأسئلة على الأقل فيها اسم المشروع، زي ما الناس بتكتبها.", 15, faq.length ? Math.min(1, named / (faq.length / 2)) : 0),
    check("aeo_question_headings", `عناوين على شكل سؤال (${questionBlocks.length})`, "عنوانين فرعيين على الأقل على شكل سؤال (فين؟ مين؟ مناسب لمين؟): جوجل بيطلعهم في «الناس بتسأل كمان».", 15, questionBlocks.length / 2),
    check("aeo_heading_answer", `إجابة تحت كل سؤال (${answered}/${questionBlocks.length})`, "تحت كل عنوان سؤال: أول جملة تجاوب على طول في أقل من 35 كلمة.", 15, questionBlocks.length ? answered / questionBlocks.length : 0),
    check("aeo_excerpt", `مقدمة كإجابة (${countWords(excerpt)} كلمة)`, "المقدمة 1-2 جملة (أقل من 45 كلمة) فيها الكلمة المفتاحية وبتجاوب على «إيه هو المشروع».", 15, containsKeyword(excerpt, keyword) && countWords(excerpt) <= 45 ? 1 : excerpt ? 0.5 : 0),
  ];
}

// ---------- rendering helpers (JSX stays below Preview) ----------

function Preview({ article }: { article: ArticleValues }) {
  const takeaways = (article.key_takeaways ?? []).filter((item) => item.trim());
  const faq = (article.faq ?? []).filter((item) => item.question.trim() && item.answer.trim());
  return <div dir={article.language === "ar" ? "rtl" : "ltr"} className="prose max-w-none">
    <h1 className="text-3xl font-black">{article.title || "عنوان المقال"}</h1>
    <p className="mt-2 text-lg text-[#556070]">{article.excerpt}</p>
    {article.hero_image_url && <img src={article.hero_image_url} alt={article.title} className="mt-3 w-full rounded-2xl" />}
    {takeaways.length > 0 && <div className="mt-5 rounded-2xl border border-[#e3e9f2] bg-[#f7f9fc] p-4"><h2 className="text-xl font-black">{article.language === "ar" ? "الخلاصة" : "Key takeaways"}</h2><ul className="mt-2 list-disc ps-5">{takeaways.map((item, index) => <li key={index}>{item}</li>)}</ul></div>}
    <div className="mt-6 space-y-3">
      {article.body_markdown.split(/\n+/).filter(Boolean).map((line, index) => {
        if (line.startsWith("## ")) return <h2 key={index} className="pt-3 text-2xl font-black"><InlineText text={line.slice(3)} /></h2>;
        if (line.startsWith("### ")) return <h3 key={index} className="pt-2 text-xl font-black"><InlineText text={line.slice(4)} /></h3>;
        if (/^[-*]\s/.test(line)) return <p key={index} className="ms-5">• <InlineText text={line.replace(/^[-*]\s+/, "")} /></p>;
        return <p key={index} className="leading-8"><InlineText text={line} /></p>;
      })}
    </div>
    {faq.length > 0 && <div className="mt-8"><h2 className="text-2xl font-black">{article.language === "ar" ? "أسئلة شائعة" : "Frequently asked questions"}</h2>{faq.map((item, index) => <div key={index} className="mt-3"><h3 className="font-black">{item.question}</h3><p className="leading-8">{item.answer}</p></div>)}</div>}
    {article.source_refs.length > 0 && <div className="mt-8 rounded-2xl bg-[#f4f6fa] p-4"><strong>المصادر العامة المستخدمة</strong><ul>{article.source_refs.map((source) => <li key={source.id}>{source.label} — {source.url}</li>)}</ul></div>}
  </div>;
}

function InlineText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  const pattern = /\[([^\]]{1,160})\]\(([^)\s]+)\)|\*\*([^*]{1,200})\*\*/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) parts.push(text.slice(last, index));
    parts.push(match[1] ? <span key={index} className="font-bold text-[#b47c17] underline" title={match[2]}>{match[1]}</span> : <strong key={index}>{match[3]}</strong>);
    last = index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

function SerpPreview({ article }: { article: ArticleValues }) {
  const title = (article.meta_title || article.title || "عنوان المقال").trim();
  const description = (article.meta_description || article.excerpt || "وصف المقال هيظهر هنا").trim();
  const path = article.language === "en" ? "en › guides" : "guides";
  return <div dir={article.language === "ar" ? "rtl" : "ltr"} className="rounded-2xl border bg-white p-4">
    <p className="text-xs text-[#556070]">شكل المقال في نتايج جوجل (تقريبي)</p>
    <p dir="ltr" className="mt-2 truncate text-xs text-[#202124]">tycoons-inv.com › {path} › {article.slug || "slug"}</p>
    <p className="mt-1 text-lg leading-6 text-[#1a0dab]">{title.length > 60 ? `${title.slice(0, 60)}…` : title}</p>
    <p className="mt-1 text-sm leading-6 text-[#4d5156]">{description.length > 158 ? `${description.slice(0, 158)}…` : description}</p>
  </div>;
}

function ScoreBlock({ title, note, checks }: { title: string; note: string; checks: SeoCheck[] }) {
  const score = seoScore(checks);
  const tone = score >= 80 ? "bg-emerald-700" : score >= 60 ? "bg-amber-500" : "bg-red-600";
  return <details open={score < 80} className="rounded-xl border border-[#e3e9f2] bg-white p-3">
    <summary className="flex cursor-pointer items-center justify-between gap-3">
      <span><strong>{title}</strong> <small className="block text-xs text-[#556070]">{note}</small></span>
      <span className={`rounded-full px-3 py-1 font-black text-white ${tone}`}>{score}/100</span>
    </summary>
    <ul className="mt-3 space-y-2 text-sm">
      {checks.map((item) => <li key={item.id} className="flex items-start gap-2">
        <span aria-hidden className={item.earned === item.weight ? "text-emerald-700" : item.earned > 0 ? "text-amber-600" : "text-red-600"}>{item.earned === item.weight ? "✓" : item.earned > 0 ? "◐" : "✗"}</span>
        <span><strong>{item.label}</strong> <small className="text-[#556070]">({item.earned}/{item.weight})</small>{item.earned < item.weight && <span className="block text-xs text-[#556070]">{item.hint}</span>}</span>
      </li>)}
    </ul>
  </details>;
}

// SEO (Google ranking), GEO (cited by AI answers) and AEO (picked as the direct answer): one
// article has to pass all three, so each has its own score out of 100.
function SeoScorePanel({ checks, geo, aeo }: { checks: SeoCheck[]; geo: SeoCheck[]; aeo: SeoCheck[] }) {
  const scores = [seoScore(checks), seoScore(geo), seoScore(aeo)];
  const lowest = Math.min(...scores);
  const tone = lowest >= 80 ? "bg-emerald-700" : lowest >= 60 ? "bg-amber-500" : "bg-red-600";
  return <div className="rounded-2xl border border-[#e3e9f2] bg-[#f7f9fc] p-4">
    <div className="flex items-center justify-between gap-3">
      <h3 className="font-black">تقييم SEO / GEO / AEO</h3>
      <span className={`rounded-full px-3 py-1 text-sm font-black text-white ${tone}`}>{scores.join(" · ")}</span>
    </div>
    <div className="mt-3 space-y-2">
      <ScoreBlock title="SEO" note="الترتيب في جوجل" checks={checks} />
      <ScoreBlock title="GEO" note="الـ AI يقتبس منّا (ChatGPT، Gemini، Perplexity)" checks={geo} />
      <ScoreBlock title="AEO" note="جوجل يختارنا كإجابة مباشرة و«الناس بتسأل كمان»" checks={aeo} />
    </div>
    <p className="mt-3 text-xs text-[#556070]">التقييم بيقيس شكل المقال وهيكله بس، مش صحة المعلومات. الأفضل التلاتة يوصلوا 80+ قبل النشر.</p>
  </div>;
}

// What Google showed for this article: the chosen keyword with real monthly searches in Egypt,
// and the headings / length of the pages ranking first (their text is never kept).
// Where the focus keyword came from; saved with every guide (article_seo_briefs) to compare later.
const SOURCE_LABELS: Record<string, string> = {
  dataforseo: "من أرقام جوجل (DataForSEO)",
  search_console: "من Search Console (ظهور موقعنا)",
  google_autocomplete: "من اقتراحات جوجل (مجاني)",
  google_trends: "من Google Trends (مجاني)",
  ai: "من غير أرقام بحث",
};

function SeoBriefPanel({ brief }: { brief: SeoBrief }) {
  const format = (value: number) => new Intl.NumberFormat("en-EG").format(value);
  return (
    <div className="mt-3 rounded-xl border bg-white p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <strong>تحليل جوجل:</strong>
        <span>الكلمة المفتاحية <b>«{brief.keyword}»</b></span>
        <Badge tone={brief.source === "dataforseo" ? "ok" : "gold"}>{SOURCE_LABELS[brief.source] ?? "من غير أرقام بحث"}</Badge>
        <span className="text-xs text-[#556070]">الطول المستهدف: {format(brief.target_words)} كلمة</span>
      </div>
      {brief.notes.includes("dataforseo_not_configured") && <p className="mt-1 text-xs text-amber-700">بيانات DataForSEO مش متحطة في Netlify، فالكلمة اتختارت من غير أرقام بحث.</p>}
      {brief.notes.filter((note) => /_failed/.test(note)).map((note) => <p key={note} className="mt-1 text-xs text-amber-700" dir="auto">{/40100|401\b/.test(note) ? "DataForSEO رفض الدخول: راجع DATAFORSEO_LOGIN و DATAFORSEO_PASSWORD (الـ API password من صفحة API Access، مش باسورد الحساب). " : /40200|402\b/.test(note) ? "رصيد DataForSEO خلص. " : ""}({note})</p>)}
      {brief.volumes.length > 0 && <table className="mt-2 w-full text-xs"><thead><tr className="text-[#556070]"><th className="text-start">الكلمة</th><th className="text-start">بحث/شهر في مصر</th></tr></thead><tbody>{brief.volumes.slice(0, 8).map((row) => <tr key={row.keyword} className={row.keyword === brief.keyword ? "font-black" : ""}><td className="text-start"><span dir="auto">{row.keyword}</span></td><td className="text-start">{format(row.volume)}</td></tr>)}</tbody></table>}
      {(brief.questions?.length ?? 0) > 0 && <details className="mt-2 text-xs"><summary className="cursor-pointer font-bold">أسئلة الناس في جوجل ({brief.questions?.length}) — {brief.question_source === "dataforseo" ? "«الناس بتسأل كمان»" : "اقتراحات جوجل"}</summary><ul className="mt-1 list-disc ps-5">{brief.questions?.map((question) => <li key={question} dir="auto">{question}</li>)}</ul></details>}
      {(brief.gsc_queries?.length ?? 0) > 0 && <details className="mt-2 text-xs"><summary className="cursor-pointer font-bold">كلمات بتجيبلنا ظهور في Search Console ({brief.gsc_queries?.length})</summary><table className="mt-1 w-full"><tbody>{brief.gsc_queries?.slice(0, 10).map((row) => <tr key={row.query}><td className="text-start" dir="auto">{row.query}</td><td className="text-start">{format(row.impressions)} ظهور</td><td className="text-start">مركز {row.position}</td></tr>)}</tbody></table></details>}
      {brief.competitors.length > 0 && <details className="mt-2 text-xs"><summary className="cursor-pointer font-bold">أول نتايج في جوجل ({brief.competitors.length})</summary><ul className="mt-1 space-y-2">{brief.competitors.map((page) => <li key={page.url}><a href={page.url} target="_blank" rel="noopener noreferrer" className="font-bold text-[#b47c17] underline" dir="auto">#{page.rank} {page.domain}</a> — {page.words ? `${format(page.words)} كلمة` : "الطول غير معروف"}{page.headings.length > 0 && <span className="block text-[#556070]" dir="auto">{page.headings.slice(0, 12).map((heading) => heading.text).join(" • ")}</span>}</li>)}</ul></details>}
    </div>
  );
}

export default function ArticlesTab({ projects, focusProjectId = null, onFocusHandled }: { projects: AdminProject[]; focusProjectId?: string | null; onFocusHandled?: () => void }) {
  const { token, handleError, notify } = useAdmin();
  const [articles, setArticles] = useState<AdminArticle[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadedArticle, setLoadedArticle] = useState<AdminArticle | null>(null);
  const [values, setValues] = useState<ArticleValues>(emptyArticle);
  const [savedFingerprint, setSavedFingerprint] = useState("");
  const [ideas, setIdeas] = useState<TopicIdea[]>([]);
  const [topic, setTopic] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"load" | "topics" | "research" | "draft" | "write" | "save" | "publish" | "fix" | "">("");
  const [seoBrief, setSeoBrief] = useState<SeoBrief | null>(null);
  // Web research results; only facts the editor keeps checked are sent to the draft.
  const [research, setResearch] = useState<ResearchResult | null>(null);
  const [droppedFacts, setDroppedFacts] = useState<number[]>([]);
  const [preview, setPreview] = useState(false);
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  // null = keep the saved AR/EN pairing; "" = unlink; an id = link on next save.
  const [translationChoice, setTranslationChoice] = useState<string | null>(null);
  const idempotency = useRef(new Map<string, string>());
  const editorContext = useRef(0);
  const operationId = useRef(0);
  const busyRef = useRef<typeof busy>("");
  const areas = useMemo(() => [...new Set(projects.map((project) => project.location?.trim()).filter(Boolean) as string[])].sort(), [projects]);
  const dirty = !loadedArticle || savedFingerprint !== articleFingerprint(values);
  const reviewIssues = values.review_issues ?? [];
  const hasPublishBlockers = reviewIssues.some((issue) => issue.severity === "blocker");
  const checks = useMemo(() => seoChecks(values), [values]);
  const geo = useMemo(() => geoChecks(values), [values]);
  const aeo = useMemo(() => aeoChecks(values), [values]);
  const translationCandidates = useMemo(() => articles.filter((article) => article.id !== selectedId
    && article.language !== values.language
    && article.target_type === values.target_type
    && (values.target_type === "project" ? article.project_id === values.project_id : (article.area_name || "") === (values.area_name || ""))), [articles, selectedId, values.language, values.target_type, values.project_id, values.area_name]);
  const pairedId = useMemo(() => {
    const key = loadedArticle?.translation_key;
    return key ? articles.find((article) => article.id !== selectedId && article.translation_key === key)?.id ?? "" : "";
  }, [articles, loadedArticle, selectedId]);

  useEffect(() => {
    if (!dirty || !values.body_markdown) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, values.body_markdown]);

  function patchValues(patch: Partial<ArticleValues>, contextChanged = false) {
    if (["load", "save", "publish"].includes(busyRef.current)) return;
    if (contextChanged) {
      editorContext.current += 1;
      operationId.current += 1;
      busyRef.current = "";
      setBusy("");
      idempotency.current.clear();
      setIdeas([]);
      setResearch(null);
      setSeoBrief(null);
      setDroppedFacts([]);
      setTopic("");
      setSelectedId(null);
      setLoadedArticle(null);
      setSavedFingerprint("");
      setPreview(false);
      setTranslationChoice(null);
    }
    setValues((current) => contextChanged
      ? { ...emptyArticle(), language: current.language, target_type: current.target_type, project_id: current.project_id, area_name: current.area_name, ...patch }
      : { ...current, ...patch });
    setReviewConfirmed(false);
  }

  function removeSource(index: number) {
    if (busyRef.current) return;
    patchValues({ source_refs: values.source_refs.filter((_, sourceIndex) => sourceIndex !== index) });
  }

  function updateFaq(index: number, patch: Partial<ArticleFaqItem>) {
    if (busyRef.current) return;
    patchValues({ faq: (values.faq ?? []).map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item) });
  }

  function addFaq() {
    if (busyRef.current || (values.faq ?? []).length >= 10) return;
    patchValues({ faq: [...(values.faq ?? []), { question: "", answer: "" }] });
  }

  function removeFaq(index: number) {
    if (busyRef.current) return;
    patchValues({ faq: (values.faq ?? []).filter((_, itemIndex) => itemIndex !== index) });
  }

  function beginOperation(kind: Exclude<typeof busy, "">) {
    if (busyRef.current) return null;
    const id = ++operationId.current;
    busyRef.current = kind;
    setBusy(kind);
    return id;
  }

  function endOperation(id: number) {
    if (operationId.current !== id) return;
    busyRef.current = "";
    setBusy("");
  }

  const refresh = useCallback(async () => {
    try { setArticles((await adminApi.articles(token)).articles); } catch (error) { handleError(error); } finally { setLoading(false); }
  }, [token, handleError]);

  useEffect(() => {
    adminApi.articles(token)
      .then((data) => setArticles(data.articles))
      .catch(handleError)
      .finally(() => setLoading(false));
  }, [token, handleError]);

  const editorRef = useRef<HTMLElement>(null);
  /**
   * "اكتب العربي / الإنجليزي" from the list (or from the projects tab): a new article on that project in
   * the missing language, already paired (hreflang) with the published article in the other language.
   */
  function writeFor(project: AdminProject, language: "ar" | "en" = "ar") {
    if (busyRef.current) return;
    patchValues({ language, target_type: "project", project_id: project.id, area_name: null }, true);
    setTopic(language === "ar" ? `${project.name}${project.developer ? ` من ${project.developer}` : ""}` : `${project.name}${project.developer ? ` by ${project.developer}` : ""}`);
    const other = articles.find((article) => article.project_id === project.id && article.status === "published" && article.language !== language);
    if (other) setTranslationChoice(other.id);
    editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  useEffect(() => {
    if (!focusProjectId || loading) return;
    const project = projects.find((row) => row.id === focusProjectId);
    const published = new Set(articles.filter((article) => article.project_id === focusProjectId && article.status === "published").map((article) => article.language));
    if (project) writeFor(project, published.has("ar") && !published.has("en") ? "en" : "ar");
    onFocusHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusProjectId, loading]);

  async function openArticle(id: string) {
    const operation = beginOperation("load");
    if (!operation) return;
    const context = ++editorContext.current;
    try {
      const { article } = await adminApi.article(token, id);
      if (operation !== operationId.current || context !== editorContext.current) return;
      const normalized = withSeoDefaults(article);
      setSelectedId(id); setLoadedArticle(normalized); setValues(normalized); setSavedFingerprint(articleFingerprint(normalized)); setIdeas([]); setResearch(null); setSeoBrief(null); setDroppedFacts([]); setTopic(article.title); setReviewConfirmed(false); setTranslationChoice(null);
    } catch (error) { if (operation === operationId.current) handleError(error); } finally { endOperation(operation); }
  }

  function newArticle() {
    if (busyRef.current) return;
    editorContext.current += 1;
    setSelectedId(null); setLoadedArticle(null); setValues(emptyArticle()); setSavedFingerprint(""); setIdeas([]); setResearch(null); setSeoBrief(null); setDroppedFacts([]); setTopic(""); setReviewConfirmed(false); setTranslationChoice(null);
  }

  const generationTarget = () => ({ language: values.language, target_type: values.target_type, project_id: values.target_type === "project" ? values.project_id : null, area_name: values.target_type === "area" ? values.area_name : null });
  const requestKey = (kind: string, subject: string) => {
    const signature = JSON.stringify([kind, generationTarget(), subject]);
    if (!idempotency.current.has(signature)) idempotency.current.set(signature, `${kind}:${crypto.randomUUID()}`);
    return idempotency.current.get(signature)!;
  };

  async function suggestTopics() {
    const operation = beginOperation("topics");
    if (!operation) return;
    const context = editorContext.current;
    try {
      const result = await adminApi.articleTopics(token, requestKey("topics", ""), generationTarget());
      if (operation !== operationId.current || context !== editorContext.current) return;
      setIdeas(result.topics); patchValues({ source_refs: result.source_refs });
    } catch (error) { if (operation === operationId.current) handleError(error); } finally { endOperation(operation); }
  }

  const selectedFacts = (): ResearchFact[] => (research?.facts ?? []).filter((_, index) => !droppedFacts.includes(index));

  async function researchTopic() {
    if (!topic.trim()) return;
    const operation = beginOperation("research");
    if (!operation) return;
    const context = editorContext.current;
    try {
      const result = await adminApi.articleResearch(token, requestKey("research", topic.trim()), generationTarget(), topic.trim());
      if (operation !== operationId.current || context !== editorContext.current) return;
      setResearch(result); setDroppedFacts([]);
      notify(result.facts.length ? `لقيت ${result.facts.length} معلومة من مصادر موثوقة. راجعها وشيل اللي مش عاجبك قبل إنشاء المسودة.` : "ما لقيتش معلومات موثوقة كفاية من النت. تقدر تنشئ المسودة من بيانات الموقع بس.");
    } catch (error) { if (operation === operationId.current) handleError(error); } finally { endOperation(operation); }
  }

  function toggleFact(index: number) {
    if (busyRef.current) return;
    setDroppedFacts((current) => current.includes(index) ? current.filter((item) => item !== index) : [...current, index]);
  }

  async function generateDraft() {
    if (!topic.trim()) return;
    const operation = beginOperation("draft");
    if (!operation) return;
    const context = editorContext.current;
    try {
      const facts = selectedFacts();
      const result = await adminApi.articleDraft(token, requestKey("draft", `${topic.trim()}|${JSON.stringify(facts.map((fact) => fact.fact))}`), generationTarget(), topic.trim(), facts);
      if (operation !== operationId.current || context !== editorContext.current) return;
      patchValues({
        ...result, source_refs: result.source_refs, review_issues: result.review_issues ?? [],
        focus_keyword: result.focus_keyword ?? values.focus_keyword ?? "",
        key_takeaways: Array.isArray(result.key_takeaways) ? result.key_takeaways : [],
        faq: Array.isArray(result.faq) ? result.faq : [],
      });
      notify("تم إنشاء مسودة فقط. راجعها وعدّلها قبل الحفظ أو النشر.");
    } catch (error) { if (operation === operationId.current) handleError(error); } finally { endOperation(operation); }
  }

  // "اكتب المقال": the server analyses Google, researches and writes; the result is saved
  // straight away as a draft (never published) and opened for review.
  async function writeArticle() {
    if (values.target_type !== "project" || !values.project_id) return;
    const operation = beginOperation("write");
    if (!operation) return;
    const context = editorContext.current;
    try {
      const result = await adminApi.articleWrite(token, requestKey("write", values.project_id), generationTarget());
      if (operation !== operationId.current || context !== editorContext.current) return;
      const next: ArticleValues = {
        ...values,
        title: result.title, slug: result.slug, excerpt: result.excerpt, body_markdown: result.body_markdown,
        meta_title: result.meta_title, meta_description: result.meta_description, source_refs: result.source_refs,
        focus_keyword: result.focus_keyword ?? "", key_takeaways: Array.isArray(result.key_takeaways) ? result.key_takeaways : [],
        faq: Array.isArray(result.faq) ? result.faq : [], review_issues: result.review_issues ?? [],
      };
      // An English guide translated from the published Arabic one is linked to it (hreflang) on save.
      const pair = translationChoice ?? (result.translation_of && !loadedArticle?.translation_key ? result.translation_of : undefined);
      const { article } = await adminApi.articleSave(token, selectedId, next, loadedArticle?.revision ?? null, pair);
      if (operation !== operationId.current) return;
      const normalized = withSeoDefaults(article);
      setSelectedId(article.id); setLoadedArticle(normalized); setValues(normalized); setSavedFingerprint(articleFingerprint(normalized)); setReviewConfirmed(false); setTranslationChoice(null);
      setResearch({ ...result.research, generated_as: "research" }); setDroppedFacts([]); setSeoBrief(result.seo_brief ?? null);
      await refresh();
      notify(result.translation_of ? "اتترجم المقال من النسخة العربي المنشورة واتحفظ كمسودة مربوطة بيها. راجعه وانشره بنفسك." : "اتكتب المقال واتحفظ كمسودة. راجعه وانشره بنفسك.");
    } catch (error) { if (operation === operationId.current) handleError(error); } finally { endOperation(operation); }
  }

  async function save() {
    if (values.hero_image_url && !isImageUrl(values.hero_image_url)) { notify("الصورة الرئيسية لازم تكون رابط صورة (.jpg أو .png أو .webp). اختار صورة أو شيلها قبل الحفظ.", "error"); return; }
    const operation = beginOperation("save");
    if (!operation) return;
    try {
      const { article } = await adminApi.articleSave(token, selectedId, values, loadedArticle?.revision ?? null, translationChoice ?? undefined);
      if (operation !== operationId.current) return;
      const normalized = withSeoDefaults(article);
      setSelectedId(article.id); setLoadedArticle(normalized); setValues(normalized); setSavedFingerprint(articleFingerprint(normalized)); setReviewConfirmed(false); setTranslationChoice(null); await refresh();
      notify("تم حفظ المسودة. لم يتم نشرها.");
    } catch (error) { if (operation === operationId.current) handleError(error); } finally { endOperation(operation); }
  }

  // One click: re-ground the article on the project row that has a public page, clean
  // sources and links, save (server re-review), then rewrite lines with unverified numbers.
  async function autoFix() {
    if (!selectedId || !loadedArticle || dirty) return;
    const operation = beginOperation("fix");
    if (!operation) return;
    try {
      const current = values.target_type === "project" ? projects.find((project) => project.id === values.project_id) ?? null : null;
      const project = values.target_type === "project" ? canonicalProject(projects, values.project_id) : null;
      const projectChanged = Boolean(project && current && project.id !== current.id);
      const source_refs = repairSources(values, project, projectChanged);
      const allowed = new Set(source_refs.filter((ref) => ref.type !== "web").map((ref) => ref.url));
      let next: ArticleValues = {
        ...values,
        project_id: project ? project.id : values.project_id,
        source_refs,
        hero_image_url: values.hero_image_url && isImageUrl(values.hero_image_url) ? values.hero_image_url : null,
        title: cleanText(values.title, allowed), excerpt: cleanText(values.excerpt, allowed),
        meta_title: cleanText(values.meta_title, allowed), meta_description: cleanText(values.meta_description, allowed),
        body_markdown: cleanBody(values.body_markdown, allowed),
        key_takeaways: (values.key_takeaways ?? []).map((item) => cleanText(item, allowed)).filter((item) => item.trim()),
        faq: (values.faq ?? []).map((item) => ({ question: cleanText(item.question, allowed), answer: cleanText(item.answer, allowed) })),
      };
      let saved = (await adminApi.articleSave(token, selectedId, next, loadedArticle.revision)).article;
      if (operation !== operationId.current) return;
      let normalized = withSeoDefaults(saved);
      const names = projects.filter((item) => source_refs.some((ref) => ref.type === "project" && ref.id === item.id)).map((item) => item.name);
      const lines = numericLines(normalized, normalized.review_issues ?? [], names);
      const slugBlocked = (normalized.review_issues ?? []).some((issue) => issue.severity === "blocker" && issue.field === "slug");
      if (lines.length || slugBlocked) {
        const target = { language: normalized.language, target_type: normalized.target_type, project_id: normalized.project_id, area_name: normalized.area_name };
        let rewritten: string[] = lines.map((line) => line.text);
        if (lines.length) try {
          const result = await adminApi.articleRewrite(token, `rewrite:${crypto.randomUUID()}`, target, lines.map((line) => line.text));
          if (Array.isArray(result.lines) && result.lines.length === lines.length) rewritten = result.lines;
        } catch (error) { if (error instanceof AdminApiError && error.status === 401) throw error; }
        if (operation !== operationId.current) return;
        next = applyLines(normalized, lines, rewritten.map((line) => stripNumbers(line, names)));
        if (slugBlocked) next = { ...next, slug: safeSlug(next.slug, project?.slug) };
        saved = (await adminApi.articleSave(token, selectedId, next, normalized.revision)).article;
        if (operation !== operationId.current) return;
        normalized = withSeoDefaults(saved);
      }
      setLoadedArticle(normalized); setValues(normalized); setSavedFingerprint(articleFingerprint(normalized)); setReviewConfirmed(false); setTranslationChoice(null); await refresh();
      const left = (normalized.review_issues ?? []).filter((issue) => issue.severity === "blocker").length;
      notify(left ? `اتصلح جزء، وفاضل ${left} ملاحظة محتاجة إيدك. شوف الملاحظات الحمرا تحت.` : `اتصلح كل اللي كان بيمنع النشر${projectChanged ? " (واتربط بالنسخة الصح من المشروع)" : ""}. راجع المقال، علّم على "راجعت" ودوس نشر.`, left ? "error" : "ok");
    } catch (error) { if (operation === operationId.current) handleError(error); } finally { endOperation(operation); }
  }

  async function publish() {
    if (!selectedId || !loadedArticle || dirty || hasPublishBlockers || !reviewConfirmed) return;
    const operation = beginOperation("publish");
    if (!operation) return;
    try {
      const { article } = await adminApi.articlePublish(token, selectedId, loadedArticle.revision, loadedArticle.content_hash);
      if (operation !== operationId.current) return;
      const normalized = withSeoDefaults(article);
      setLoadedArticle(normalized); setValues(normalized); setSavedFingerprint(articleFingerprint(normalized)); setReviewConfirmed(false); await refresh();
      // No deploy per article (each Netlify deploy costs credits): the guide page itself is live
      // now, and it shows on the project page after the daily site update.
      notify("تم نشر المقال وصفحته شغالة دلوقتي. هيظهر في صفحة المشروع مع تحديث الموقع اليومي (الساعة 4 الفجر)، ولو مستعجل دوس \"حدّث الموقع\".");
    } catch (error) {
      if (operation !== operationId.current) return;
      if (error instanceof AdminApiError && error.code === "article_review_blocked") {
        setReviewConfirmed(false);
        const reviewIssues = error.reviewIssues;
        if (reviewIssues) setValues((current) => ({ ...current, review_issues: reviewIssues }));
      }
      handleError(error);
    } finally { endOperation(operation); }
  }

  const canGenerate = values.target_type === "project" ? Boolean(values.project_id) : Boolean(values.area_name);
  const translationValue = translationChoice ?? pairedId;
  return <><EditorialWorkflowPanel projects={projects} /><ArticleQueue projects={projects} articles={articles} busy={Boolean(busy)} activeProjectId={values.target_type === "project" ? values.project_id ?? null : null} onWrite={writeFor} onOpen={(id) => { void openArticle(id); editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }} onBatchSaved={refresh} /><div className="grid gap-4 lg:grid-cols-[300px_1fr]">
    <aside className="rounded-3xl bg-white p-4 shadow-sm">
      <button disabled={Boolean(busy)} onClick={newArticle} className="w-full rounded-xl bg-[#060f1c] px-4 py-3 font-black text-white disabled:opacity-50">مقال جديد</button>
      <div className="mt-3 space-y-2">
        {loading ? <p>جارٍ التحميل…</p> : articles.length === 0 ? <EmptyState title="لا توجد مقالات بعد" /> : articles.map((article) =>
          <button disabled={Boolean(busy)} key={article.id} onClick={() => void openArticle(article.id)} className={`w-full rounded-xl border p-3 text-start disabled:opacity-50 ${selectedId === article.id ? "border-[#b47c17] bg-[#f7f9fc]" : "border-[#ecf0f6]"}`}>
            <span className="block font-black">{article.title}</span>
            <span className="mt-1 flex flex-wrap gap-2"><Badge tone={article.status === "published" ? "ok" : "pending"}>{article.status === "published" ? "منشور" : "مسودة"}</Badge><Badge tone="muted">{article.language === "ar" ? "عربي" : "EN"}</Badge>{article.translation_key && <Badge tone="gold">مربوط بالترجمة</Badge>}<small>{article.updated_at.slice(0, 10)}</small></span>
            {article.focus_keyword && <small className="mt-1 block truncate text-[#556070]">🔑 {article.focus_keyword}</small>}
          </button>)}
      </div>
    </aside>
    <section ref={editorRef} className="min-w-0 rounded-3xl bg-white p-5 shadow-sm">
      <div className="grid gap-3 md:grid-cols-3">
        <label className="text-sm font-bold">اللغة<select disabled={Boolean(busy)} className={inputClass} value={values.language} onChange={(event) => patchValues({ language: event.target.value as "ar" | "en" }, true)}><option value="ar">العربية</option><option value="en">English</option></select></label>
        <label className="text-sm font-bold">النطاق<select disabled={Boolean(busy)} className={inputClass} value={values.target_type} onChange={(event) => patchValues({ target_type: event.target.value as "project" | "area", project_id: null, area_name: null }, true)}><option value="project">مشروع</option><option value="area">منطقة</option></select></label>
        {values.target_type === "project" ? <label className="text-sm font-bold">المشروع<select disabled={Boolean(busy)} className={inputClass} value={values.project_id || ""} onChange={(event) => patchValues({ project_id: event.target.value || null }, true)}><option value="">اختر مشروعاً</option>{articleProjects(projects).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}{values.project_id && !articleProjects(projects).some((project) => project.id === values.project_id) && <option value={values.project_id}>{projects.find((project) => project.id === values.project_id)?.name ?? "مشروع"} (نسخة قديمة — دوس صلّح)</option>}</select></label> : <label className="text-sm font-bold">المنطقة<select disabled={Boolean(busy)} className={inputClass} value={values.area_name || ""} onChange={(event) => patchValues({ area_name: event.target.value || null }, true)}><option value="">اختر منطقة</option>{areas.map((area) => <option key={area}>{area}</option>)}</select></label>}
      </div>
      <div className="mt-4 rounded-2xl border border-[#e3e9f2] bg-[#f7f9fc] p-4">
        {values.target_type === "project" && <div className="flex flex-wrap items-center gap-3">
          <button disabled={!canGenerate || Boolean(busy)} onClick={() => void writeArticle()} className="rounded-xl bg-[#060f1c] px-5 py-3 font-black text-white disabled:opacity-50">{busy === "write" ? "جارٍ كتابة المقال… (3–6 دقايق، سيب الصفحة مفتوحة)" : "اكتب المقال"}</button>
          <small className="max-w-md text-[#556070]">بيحلل جوجل بالأرقام (الكلمة اللي الناس بتدوّر بيها وإيه اللي واخد أول ترتيب)، يبحث في النت، يكتب المقال ويحفظه مسودة. مفيش حاجة بتتنشر غير لما تراجعها.</small>
        </div>}
        {seoBrief && <SeoBriefPanel brief={seoBrief} />}
        <details className="mt-3" open={values.target_type !== "project"}>
          <summary className="cursor-pointer text-sm font-bold text-[#556070]">{values.target_type === "project" ? "مقال بموضوع تاني (خطوات يدوية، اختياري)" : "خطوات كتابة مقال المنطقة"}</summary>
          <div className="mt-3">
        <div className="flex flex-wrap gap-2"><button disabled={!canGenerate || Boolean(busy)} onClick={() => void suggestTopics()} className="rounded-xl bg-[#f0bd4f] px-4 py-2 font-black disabled:opacity-50">{busy === "topics" ? "جارٍ الاقتراح…" : "اقترح موضوعات"}</button></div>
        {ideas.length > 0 && <div className="mt-3 grid gap-2 md:grid-cols-2">{ideas.map((idea) => <button disabled={Boolean(busy)} key={idea.title} onClick={() => setTopic(idea.title)} className="rounded-xl border bg-white p-3 text-start disabled:opacity-50"><strong>{idea.title}</strong><span className="mt-1 block text-xs text-[#556070]">{idea.rationale}</span>{idea.angle && <span className="mt-1 block text-xs text-[#b47c17]">{idea.angle}</span>}</button>)}</div>}
        <div className="mt-3 flex gap-2"><input disabled={Boolean(busy)} className={inputClass} value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="موضوع المقال" /><button disabled={!canGenerate || !topic.trim() || Boolean(busy)} onClick={() => void researchTopic()} className="shrink-0 rounded-xl bg-[#f0bd4f] px-4 py-2 font-black disabled:opacity-50">{busy === "research" ? "جارٍ البحث في النت… (حتى دقيقتين)" : "ابحث في النت"}</button><button disabled={!canGenerate || !topic.trim() || Boolean(busy)} onClick={() => void generateDraft()} className="shrink-0 rounded-xl bg-[#060f1c] px-4 py-2 font-black text-white disabled:opacity-50">{busy === "draft" ? "جارٍ كتابة المسودة… (2–5 دقايق، سيب الصفحة مفتوحة)" : "أنشئ مسودة"}</button></div>
          </div>
        </details>
        {research && <div className="mt-3 rounded-xl border bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>معلومات من النت ({selectedFacts().length} من {research.facts.length} مختارة)</strong><small className="text-[#556070]">الأسعار والسداد والتسليم والمتاح بتيجي من بيانات الموقع بس، مش من النت.</small></div>
          {research.facts.length === 0 ? <p className="mt-2 text-sm text-[#556070]">مفيش معلومات موثوقة من مصدرين أو من موقع المطور.</p> : <ul className="mt-2 space-y-2">{research.facts.map((fact, index) => <li key={index} className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" disabled={Boolean(busy)} checked={!droppedFacts.includes(index)} onChange={() => toggleFact(index)} aria-label={`استخدم المعلومة ${index + 1}`} />
            <span><span className={droppedFacts.includes(index) ? "text-[#a9b4c4] line-through" : ""}>{fact.fact}</span> <Badge tone={fact.confidence === "official" ? "ok" : "gold"}>{fact.confidence === "official" ? "موقع المطور" : "مصدرين متفقين"}</Badge>
              <span className="mt-1 flex flex-wrap gap-2" dir="ltr">{fact.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="break-all text-xs text-[#b47c17] underline">{source.title || new URL(source.url).hostname}</a>)}</span></span>
          </li>)}</ul>}
          {research.excluded.length > 0 && <details className="mt-2 text-xs text-[#556070]"><summary>اتشال {research.excluded.length} معلومة (مصدر واحد أو معلومة تجارية)</summary><ul className="mt-1 list-disc ps-5">{research.excluded.map((fact, index) => <li key={index}>{fact.fact} — {fact.reason === "commercial" ? "معلومة تجارية" : "مصدر واحد بس"}</li>)}</ul></details>}
          {research.notes && <p className="mt-2 text-xs text-[#556070]">ملاحظات البحث: {research.notes}</p>}
        </div>}
        <p className="mt-2 text-xs text-[#556070]">الأسعار والسداد والاستلام بتظهر في جدول حي من وحداتنا جنب المقال، مش جوه نصّه.</p>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm font-bold md:col-span-2">الكلمة المفتاحية (Focus Keyword)<input disabled={Boolean(busy)} className={inputClass} value={values.focus_keyword ?? ""} onChange={(event) => patchValues({ focus_keyword: event.target.value })} placeholder={values.language === "ar" ? "مثال: كمبوند ماونتن فيو التجمع الخامس" : "e.g. Mountain View New Cairo compound"} /></label>
            {([['title','العنوان'],['slug','الرابط'],['meta_title','عنوان SEO'],['meta_description','وصف SEO'],['excerpt','المقدمة']] as const).map(([field,label]) => <label key={field} className={`text-sm font-bold ${field === 'excerpt' ? 'md:col-span-2' : ''}`}>{label}{(field === 'meta_title' || field === 'meta_description') && <small className="ms-2 font-normal text-[#556070]">{values[field].length}/{field === 'meta_title' ? 60 : 160}</small>}<input disabled={Boolean(busy)} dir={field === 'slug' ? 'ltr' : undefined} className={inputClass} value={values[field]} onChange={(event) => patchValues({ [field]: event.target.value })} /></label>)}
            <label className="text-sm font-bold md:col-span-2">الخلاصة — نقطة في كل سطر (3-5 نقاط)<textarea disabled={Boolean(busy)} className={`${inputClass} min-h-28 font-sans`} value={(values.key_takeaways ?? []).join("\n")} onChange={(event) => patchValues({ key_takeaways: event.target.value.split("\n") })} placeholder="جمل قصيرة بتجاوب مباشرة على موضوع المقال — من غير أسعار أو أرقام" /></label>
            <label className="text-sm font-bold md:col-span-2">نص المقال (Markdown آمن)<textarea disabled={Boolean(busy)} className={`${inputClass} min-h-80 font-sans`} value={values.body_markdown} onChange={(event) => patchValues({ body_markdown: event.target.value })} /></label>
          </div>

          <div className="mt-4 rounded-2xl border border-[#e3e9f2] p-4">
            <div className="flex items-center justify-between gap-3"><h3 className="font-black">الأسئلة الشائعة (FAQ)</h3><button disabled={Boolean(busy) || (values.faq ?? []).length >= 10} onClick={addFaq} className="rounded-lg border px-3 py-1 text-sm font-bold disabled:opacity-50">+ سؤال</button></div>
            <p className="mt-1 text-xs text-[#556070]">بتظهر في آخر المقال وبتتسجل لجوجل كـ FAQ. الإجابات من غير أسعار أو مواعيد أو أرقام.</p>
            {(values.faq ?? []).length === 0 ? <p className="mt-3 text-sm text-[#556070]">مفيش أسئلة لسه.</p> : <div className="mt-3 space-y-3">{(values.faq ?? []).map((item, index) => <div key={index} className="rounded-xl bg-[#f7f9fc] p-3">
              <div className="flex gap-2"><input disabled={Boolean(busy)} className={inputClass} value={item.question} onChange={(event) => updateFaq(index, { question: event.target.value })} placeholder="السؤال" /><button disabled={Boolean(busy)} onClick={() => removeFaq(index)} className="shrink-0 rounded-lg border px-3 text-sm font-bold disabled:opacity-50" aria-label={`حذف السؤال ${index + 1}`}>حذف</button></div>
              <textarea disabled={Boolean(busy)} className={`${inputClass} mt-2 min-h-20 font-sans`} value={item.answer} onChange={(event) => updateFaq(index, { answer: event.target.value })} placeholder="الإجابة (1-3 جمل)" />
            </div>)}</div>}
          </div>

          <div className="mt-4"><HeroImagePicker projects={projects} defaultProjectId={values.target_type === "project" ? values.project_id ?? null : projects.find((project) => project.location?.trim() === values.area_name)?.id ?? null} value={values.hero_image_url ?? null} disabled={Boolean(busy)} onChange={(url) => patchValues({ hero_image_url: url })} /></div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <label className="text-sm font-bold">النسخة باللغة التانية (hreflang)<select disabled={Boolean(busy)} className={inputClass} value={translationValue} onChange={(event) => setTranslationChoice(event.target.value)}><option value="">— بدون ربط —</option>{translationCandidates.map((article) => <option key={article.id} value={article.id}>{article.title} ({article.status === "published" ? "منشور" : "مسودة"})</option>)}</select>{translationChoice !== null && translationChoice !== pairedId && <small className="mt-1 block font-normal text-amber-700">الربط هيتطبق لما تحفظ.</small>}</label>
          </div>
        </div>
        <div className="space-y-4">
          <SeoScorePanel checks={checks} geo={geo} aeo={aeo} />
          <SerpPreview article={values} />
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-[#e3e9f2] bg-[#f7f9fc] p-4" aria-live="polite">
        <h3 className="font-black">ملاحظات المراجعة</h3>
        <p className="mt-1 text-sm">راجع الحقائق والمصادر وجميع الملاحظات قبل النشر. الفحص الآلي لا يثبت صحة المعلومات.</p>
        {dirty && <p className="mt-2 text-sm font-bold">قد تكون الملاحظات غير محدثة. احفظ التعديلات لتحديثها قبل تأكيد المراجعة والنشر.</p>}
        {values.source_refs.length > 0 && <div className="mt-3">
          <h4 className="text-sm font-bold">مصادر المسودة</h4>
          <p className="mt-1 text-xs">عند إزالة مصدر، عدّل أو احذف الحقائق المرتبطة به من جميع حقول المقال، ثم احفظ لإعادة الفحص.</p>
          <ul className="mt-2 space-y-2">{values.source_refs.map((source, index) => <li key={`${source.type}:${source.id}:${index}`} className="flex items-start justify-between gap-3 text-sm">
            <span>{source.label}<span className="block break-all text-xs text-[#556070]" dir="ltr">{source.url}</span></span>
            <button disabled={Boolean(busy)} onClick={() => removeSource(index)} className="shrink-0 rounded-lg border px-3 py-1 font-bold disabled:opacity-50" aria-label={`إزالة المصدر: ${source.label}`}>إزالة المصدر</button>
          </li>)}</ul>
        </div>}
        {reviewIssues.length > 0 && <ul className="mt-3 space-y-2">{reviewIssues.map((issue, index) => <li key={`${issue.field}:${issue.code}:${index}`} className="text-sm">
          <strong>{REVIEW_FIELD_LABELS[issue.field] || issue.field}: {issue.severity === "blocker" ? "يمنع النشر" : "تحتاج مراجعة"}</strong>
          <span className="block">{issueInArabic(issue)}</span>
          <span className="block text-xs text-[#556070]" dir="ltr">{issue.message}</span>
        </li>)}</ul>}
        {hasPublishBlockers && <div className="mt-3 rounded-xl bg-red-50 p-3"><p className="text-sm font-bold text-red-700">فيه ملاحظات بتمنع النشر. دوس الزرار وهو يصلحها لوحده ويحفظ ويعيد الفحص. يمكنك متابعة التحرير وحفظها كمسودة.</p>{dirty && <p className="mt-1 text-xs text-red-700">احفظ تعديلاتك الأول.</p>}<button disabled={!selectedId || dirty || Boolean(busy)} onClick={() => void autoFix()} className="mt-2 rounded-xl bg-red-700 px-5 py-2 font-black text-white disabled:opacity-50">{busy === "fix" ? "بيصلّح…" : "صلّح اللي بيمنع النشر"}</button></div>}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button disabled={!values.title || !values.body_markdown || !values.source_refs.length || Boolean(busy)} onClick={() => void save()} className="rounded-xl bg-[#060f1c] px-5 py-2 font-black text-white disabled:opacity-50">{busy === "save" ? "جارٍ الحفظ…" : "حفظ كمسودة"}</button>
        <button disabled={!values.body_markdown} onClick={() => setPreview(true)} className="rounded-xl border px-5 py-2 font-black">معاينة</button>
        {loadedArticle?.status !== "published" && <Fragment><label className="flex items-center gap-2 text-sm font-bold"><input disabled={dirty || hasPublishBlockers || Boolean(busy)} type="checkbox" checked={reviewConfirmed} onChange={(event) => setReviewConfirmed(event.target.checked)} />راجعت حقائق النسخة المحفوظة ومصادرها وجميع ملاحظات المراجعة</label><button disabled={!selectedId || dirty || hasPublishBlockers || !reviewConfirmed || Boolean(busy)} onClick={() => void publish()} className="rounded-xl bg-emerald-700 px-5 py-2 font-black text-white disabled:opacity-50">{busy === "publish" ? "جارٍ النشر…" : "نشر النسخة المحفوظة"}</button></Fragment>}
      </div>
    </section>
    {preview && <Modal title="معاينة المقال — غير منشور" wide onClose={() => setPreview(false)}><Preview article={values} /><button onClick={() => setPreview(false)} className="mt-5 rounded-xl bg-[#060f1c] px-5 py-2 font-black text-white">العودة للتحرير</button></Modal>}
  </div></>;
}
