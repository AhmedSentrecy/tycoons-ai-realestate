import { unitInquiry } from "../../netlify/functions/_inventory-facts.cjs";
import { sizedImage } from "@/lib/images";
import { useSiteSky } from "@/lib/useSiteSky";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  House,
  MapPin,
  Maximize2,
  MessageCircle,
  WalletCards,
} from "lucide-react";
import Navbar from "@/sections/Navbar";
import Footer from "@/sections/Footer";
import FloatingContact from "@/components/FloatingContact";
import { guidePath, loadProjectArticleBySlug, loadProjectGuidesBySlug, publicMarkdown, type GuideLink, type PublishedGuide } from "@/lib/editorialGuides";
import GuideBody from "@/components/GuideBody";
import PriceDateNote from "@/components/PriceDateNote";
import { useDeveloper } from "@/lib/developers";
import { fallbackImageFor, useInventory, type InventoryUnit } from "@/lib/inventory";
import { fillPriceTokens, type PriceTokenUnit } from "@/lib/priceTokens";
import { buildProjectFaq, cleanPublicFaq, isCuratedFaq, projectsFromUnits, researchFaqItems } from "@/lib/projectFaq";
import {
  loadProjectPage,
  type ProjectPageContent,
  type ProjectContentSegment,
} from "@/lib/projectPages";
import { arabicField, downPaymentAr, yearsAr } from "@/lib/arabicFields";
import { priceBoxPlan } from "../../netlify/functions/_payment-plans.cjs";
import { exactUnitPlan, monthlyUnitEstimate } from "../../netlify/functions/_unit-financing.cjs";
import { bookingLabel } from "@/lib/booking";
import { areaFor } from "@/lib/unitContent";

import { buildProjectSchemas } from "../../netlify/functions/_project-schema.cjs";
import { projectFacts, lastPriceUpdate } from "../../netlify/functions/_project-facts.cjs";
import { unitTypeAr, bedroomsAr, arabicHeroLine, defaultHeroLine, hasLatinWords, tidyArabicName } from "../../netlify/functions/_unit-labels.cjs";
import ProjectFacts from "@/components/ProjectFacts";
import ProjectAnswer from "@/components/ProjectAnswer";
import { projectAnswer } from "../../netlify/functions/_project-answer.cjs";
import ProjectShowcase from "@/components/ProjectShowcase";
import { useScrollTopOnNavigation } from "@/hooks/useScrollTopOnNavigation";
import PageStructuredData from "@/components/PageStructuredData";
import { unitPath } from "@/lib/unitUrl";
import { fitTitle } from "@/lib/fitTitle";
import projectNamesAr from "@/content/project-names-ar.json";
import ServerHtmlOr from "@/components/ServerHtmlOr";
import ProjectOffersSection from "@/components/ProjectOffersSection";
import { useProjectOffers } from "@/lib/projectOffers";
import ProjectNumbersSection from "@/components/ProjectNumbersSection";
import { useProjectNumbers } from "@/lib/projectNumbers";

// Arabic H1/title for the top projects (audit SEO-07); same file as the static and server pages.
const PROJECT_NAMES_AR: Record<string, { h1: string; title?: string; name?: string; name_note?: string }> = projectNamesAr.projects;

const SITE_URL = "https://tycoons-inv.com";
const WHATSAPP_NUMBER = "201110100025";

function slugify(value: string) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatPrice(value: number) {
  return new Intl.NumberFormat("en-US").format(value);
}

function isVillaLike(unit: InventoryUnit) {
  const value = `${unit.unit_type || ""} ${unit.bedrooms_text || ""}`;
  return /villa|townhouse|town\s*house|townhome|twin\s*house|twinhome|standalone|فيلا|تاون\s*هاوس|توين\s*هاوس/i.test(value);
}

function FinancingDetails({
  price,
  downText,
  installmentsText,
  startsFrom = false,
}: {
  price: number;
  downText: string;
  installmentsText: string;
  startsFrom?: boolean;
}) {
  const plan = startsFrom ? null : exactUnitPlan(downText, installmentsText);
  const estimate = monthlyUnitEstimate(price, plan);

  if (!plan || !estimate) {
    return (
      <div className="grid gap-3 border-t border-[#e8decd] bg-[#faf7f1] p-5 sm:grid-cols-2">
        <div>
          <p className="text-xs text-[#7b877f]">المقدم الموجود في الصفحة</p>
          <p className="mt-1 font-extrabold text-[#0b1b30]">{arabicField(downText, "يُحدد حسب الوحدة")}</p>
        </div>
        <div>
          <p className="text-xs text-[#7b877f]">خطة التقسيط</p>
          <p className="mt-1 font-extrabold text-[#9a640f]">{arabicField(installmentsText, "تُحدد حسب الوحدة")}</p>
          <p className="mt-2 text-xs text-[#7b877f]">القسط الشهري يحتاج خطة محددة للوحدة وأقساط متساوية.</p>
        </div>
      </div>
    );
  }

  const { down: downAmount, monthly: monthlyInstallment } = estimate;
  return (
    <div className="grid gap-3 border-t border-[#e8decd] bg-[#faf7f1] p-5 sm:grid-cols-3">
      <div>
        <p className="text-xs text-[#7b877f]">خطة المقدم</p>
        <p className="mt-1 font-extrabold text-[#0b1b30]">{arabicField(downText)}</p>
      </div>
      <div>
        <p className="text-xs text-[#7b877f]">إجمالي المقدم {plan.downPercent}%</p>
        <p className="mt-1 font-extrabold text-[#0b1b30]">
          {formatPrice(downAmount)} جنيه
        </p>
      </div>
      <div>
        <p className="text-xs text-[#7b877f]">القسط الشهري على {yearsAr(String(plan.years))}</p>
        <p className="mt-1 font-extrabold text-[#9a640f]">
          {formatPrice(monthlyInstallment)} جنيه تقريبًا
        </p>
        <p className="mt-2 text-xs text-[#7b877f]">بافتراض أقساط متساوية وبدون رسوم إضافية.</p>
      </div>
    </div>
  );
}

// Price tokens of written guides are filled from the live units (src/lib/priceTokens.ts, same rules as the
// static pages): paragraphs and answers also get the developer-price date next to a price (Dec 2026).
function replaceTokens(value: string, minPrice: number, minArea: number, maxArea: number, dated = false, tokenUnits: PriceTokenUnit[] = []) {
  const base = value
    .replaceAll("{{min_area}}", String(minArea))
    .replaceAll("{{max_area}}", String(maxArea));
  // Blocks rendered without the project's units (minPrice 0) keep the old fallback.
  if (!tokenUnits.length) return base.replaceAll("{{min_price}}", formatPrice(minPrice)).replace(/\{\{(?:live_prices|live_price_m2|price_m2|price_date|min_price:[^}]*)\}\}/g, "").trim();
  return fillPriceTokens(base, tokenUnits, { dated });
}

function RichSegments({ value, minPrice, minArea, maxArea, units = [] }: { value: ProjectContentSegment[]; minPrice: number; minArea: number; maxArea: number; units?: PriceTokenUnit[] }) {
  return <>{value.map((segment, index) => {
    const label = replaceTokens(segment.text, minPrice, minArea, maxArea, true, units);
    return segment.href ? <a key={index} href={segment.href} rel={segment.href.startsWith("https://") ? "noopener noreferrer" : undefined} className="font-semibold text-[#9a640f] underline">{label}</a> : <span key={index}>{label}</span>;
  })}</>;
}

function setMeta(selector: string, attribute: "content" | "href", value: string) {
  let element = document.head.querySelector(selector) as HTMLMetaElement | HTMLLinkElement | null;
  if (!element) {
    element = selector.startsWith("link") ? document.createElement("link") : document.createElement("meta");
    if (selector.includes('rel="canonical"')) element.setAttribute("rel", "canonical");
    const name = selector.match(/name="([^"]+)"/)?.[1];
    if (name) element.setAttribute("name", name);
    if (selector.includes('property="og:')) {
      const property = selector.match(/property="([^"]+)"/)?.[1];
      if (property) element.setAttribute("property", property);
    }
    document.head.appendChild(element);
  }
  element.setAttribute(attribute, value);
}

function uniqueUnits(units: InventoryUnit[]) {
  return [
    ...new Map(
      units.map((unit) => [
        [unit.unit_type, unit.bedrooms_text, unit.area_sqm, unit.starting_price].join("|"),
        unit,
      ]),
    ).values(),
  ];
}

function ProjectGallery({
  images,
  videos,
  name,
}: {
  images: string[];
  videos: string[];
  name: string;
}) {
  const media = [
    ...images.map((src) => ({ type: "image" as const, src })),
    ...videos.map((src) => ({ type: "video" as const, src })),
  ];
  const [index, setIndex] = useState(0);
  const current = media[index];

  const move = (step: number) =>
    setIndex((previous) => (previous + step + media.length) % media.length);

  if (!current) return null;

  return (
    <section className="mx-auto max-w-6xl px-5 pb-8 lg:px-8">
      <div className="relative overflow-hidden rounded-3xl bg-[#0a1628] shadow-2xl">
        <div className="aspect-[4/3] sm:aspect-[16/8]">
          {current.type === "video" ? (
            <video
              src={current.src}
              controls
              playsInline
              preload="metadata"
              className="h-full w-full object-contain"
            />
          ) : (
            <img
              src={sizedImage(current.src, 1200)}
              alt={`${name} — صورة ${index + 1}`}
              className="h-full w-full object-contain"
              fetchPriority={index === 0 ? "high" : "auto"}
            />
          )}
        </div>
        {media.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => move(1)}
              aria-label="الصورة السابقة"
              className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/70 sm:right-5"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={() => move(-1)}
              aria-label="الصورة التالية"
              className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/70 sm:left-5"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <span className="absolute bottom-4 left-4 rounded-full bg-black/55 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur">
              {index + 1} / {media.length}
            </span>
            <div className="absolute bottom-5 right-1/2 flex max-w-[60%] translate-x-1/2 gap-1.5 overflow-hidden">
              {media.slice(Math.max(0, index - 3), Math.min(media.length, index + 4)).map((item) => {
                const itemIndex = media.indexOf(item);
                return (
                  <button
                    key={`${item.type}-${item.src}`}
                    type="button"
                    onClick={() => setIndex(itemIndex)}
                    aria-label={`افتح الوسيط ${itemIndex + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      itemIndex === index ? "w-6 bg-white" : "w-1.5 bg-white/45"
                    }`}
                  />
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/** Price per square metre from the listed price and area (Western digits), or "" when unknown. */
function sqmPrice(unit: { starting_price?: unknown; area_sqm?: unknown }) {
  const price = Number(String(unit.starting_price ?? "").replace(/,/g, ""));
  const area = Number(String(unit.area_sqm ?? "").replace(/,/g, ""));
  return price > 0 && area >= 20 ? new Intl.NumberFormat("en-EG").format(Math.round(price / area)) : "";
}

export default function ProjectPage() {
  useSiteSky();
  const { slug = "" } = useParams();
  const { units, loading, error } = useInventory();
  useScrollTopOnNavigation(slug);
  const [content, setContent] = useState<ProjectPageContent | null>(null);
  const [loadedSlug, setLoadedSlug] = useState("");
  // Published buyer-question guides about this project, linked under the FAQ.
  const [guides, setGuides] = useState<GuideLink[]>([]);
  // The newest article written in the admin for this project, shown in full on this page.
  const [projectArticle, setProjectArticle] = useState<PublishedGuide | null>(null);
  useEffect(() => {
    let active = true;
    loadProjectGuidesBySlug(slug).then((rows) => { if (active) setGuides(rows); }).catch(() => { if (active) setGuides([]); });
    loadProjectArticleBySlug(slug).then((row) => { if (active) setProjectArticle(row); }).catch(() => { if (active) setProjectArticle(null); });
    return () => { active = false; };
  }, [slug]);
  const projectUnits = useMemo(
    () => uniqueUnits(units.filter((unit) => {
      const nameSlug = slugify(unit.project_name);
      return unit.project_slug
        ? unit.project_slug === slug
        : nameSlug === slug || `${nameSlug}--${slugify(unit.developer)}` === slug;
    })),
    [slug, units],
  );
  const project = projectUnits[0];
  // Arabic searched name for headings, the same rule as the pre-rendered page (arabicProjectName).
  const arabicHeadingName = tidyArabicName(PROJECT_NAMES_AR[slug]?.name || (PROJECT_NAMES_AR[slug]?.title || "").split(/\s+20\d\d|\s+—\s+/)[0].trim() || (PROJECT_NAMES_AR[slug]?.h1 || "").split(/\s+—\s+/)[0].trim()) || project?.project_name || "";
  const developerBrand = useDeveloper(project?.developer ?? "");
  const offers = useProjectOffers(project?.project_id);
  const numbers = useProjectNumbers({ projectId: project?.project_id, slug, projectName: project?.project_name || "", developer: project?.developer });
  // Hero line in Arabic: stored copy with the English names swapped; if English is still left,
  // the plain Arabic sentence instead (same rule as the pre-rendered page).
  const heroLine = (() => {
    if (!project) return "";
    const areaAr = areaFor(project.location).ar;
    const swapped = arabicHeroLine(content?.hero_text || project.description, {
      name: project.project_name, nameAr: arabicHeadingName, location: project.location, areaAr,
      developer: project.developer, developerAr: developerBrand?.name_ar || "",
    });
    return swapped && !hasLatinWords(swapped)
      ? swapped
      : defaultHeroLine(arabicHeadingName, areaAr);
  })();
  // Ids of units that still have a page (null while loading, so no guide link is dropped early).
  const liveUnitIds = useMemo(() => (loading || !units.length ? null : new Set(units.map((unit) => unit.id))), [loading, units]);
  // The developer page exists only when one of its projects has listed units; a project shown
  // through its written guide alone links no 404 developer page (audit SEO-05, Park Sight).
  const developerHasPage = loading || units.some((unit) => slugify(unit.developer) === slugify(project?.developer ?? ""));
  // Other public projects with units, for the "nearby" and "same developer" FAQ answers.
  const faqProjects = useMemo(() => projectsFromUnits(units.filter((unit) => unit.project_slug)), [units]);

  useEffect(() => {
    let active = true;
    void loadProjectPage(slug)
      .then((next) => {
        if (active) setContent(next);
      })
      .catch(() => {
        if (active) setContent(null);
      })
      .finally(() => {
        if (active) setLoadedSlug(slug);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const contentLoading = loadedSlug !== slug;
  const isIcityOctober = slug === "mountain-view-icity-october--mountain-view";
  const localizedArabic = content?.localized_content.ar;
  // Same rule as the pre-rendered page: a no-unit project with a full written guide
  // (500+ words, 4+ FAQs) is a real page, so it renders that guide and stays indexable.
  const ownGuide = useMemo(() => {
    if (!localizedArabic) return false;
    const parts: string[] = [];
    for (const section of localizedArabic.article_sections) {
      parts.push(section.heading || "");
      for (const block of section.blocks) {
        if (block.type === "subheading") parts.push(block.text);
        else if (block.type === "ordered_list") block.items.forEach((item) => item.forEach((segment) => parts.push(segment.text)));
        else block.content.forEach((segment) => parts.push(segment.text));
      }
    }
    return localizedArabic.faq.length >= 4 && parts.join(" ").split(/\s+/).filter(Boolean).length >= 500;
  }, [localizedArabic]);

  useEffect(() => {
    // A failed or empty inventory load (a slow fetch during Googlebot's render, say) is not proof the
    // project has no units: keep the pre-rendered head, which already has the right robots value.
    if (loading || contentLoading || project || !content || error || !units.length) return;
    const title = (ownGuide && localizedArabic?.seo_title) || content.seo_title || `${content.name} | Tycoons Investments`;
    document.title = fitTitle(title);
    setMeta('meta[name="description"]', "content", (ownGuide && localizedArabic?.seo_description) || content.seo_description || `تفاصيل مشروع ${content.name} من ${content.developer}. تواصل معنا لتأكيد آخر الوحدات المتاحة.`);
    setMeta('link[rel="canonical"]', "href", `${SITE_URL}/projects/${slug}`);
    setMeta('meta[name="robots"]', "content", ownGuide ? "index,follow" : "noindex,follow");
  }, [content, contentLoading, error, loading, localizedArabic, ownGuide, project, slug, units.length]);

  useEffect(() => {
    if (!project) return;
    setMeta('meta[name="robots"]', "content", "index,follow");
    const pageUrl = `${SITE_URL}/projects/${slug}`;
    const prices = projectUnits.map((unit) => unit.starting_price).filter((price) => price > 0);
    const title = isIcityOctober
      ? `${project.project_name} — الأسعار والموقع والوحدات | Tycoons`
      : content?.seo_title || `${project.project_name} | الأسعار والوحدات المتاحة`;
    const description = isIcityOctober && prices.length
      ? `${project.project_name} من ${project.developer} في ${project.location}. الأسعار الظاهرة من ${formatPrice(Math.min(...prices))} إلى ${formatPrice(Math.max(...prices))} جنيه عبر ${projectUnits.length} خيار، مع طريقة التأكد من الموقع والـmaster plan الرسمي.`
      : content?.seo_description || project.description ||
        `اعرف أسعار ومساحات ${project.project_name} وخطط السداد والوحدات المتاحة.`;
    const localizedTitle = localizedArabic?.seo_title || PROJECT_NAMES_AR[slug]?.title || title;
    const localizedDescription = localizedArabic?.seo_description || description;
    document.title = fitTitle(localizedTitle);
    setMeta('meta[name="description"]', "content", localizedDescription);
    setMeta('link[rel="canonical"]', "href", pageUrl);
    setMeta('meta[property="og:title"]', "content", localizedTitle);
    setMeta('meta[property="og:description"]', "content", localizedDescription);
    setMeta('meta[property="og:url"]', "content", pageUrl);
    setMeta('meta[property="og:type"]', "content", "article");
  }, [content, isIcityOctober, localizedArabic, project, projectUnits, slug]);

  if (loading || contentLoading) {
    return (
      <ServerHtmlOr>
        <main className="grid min-h-screen place-items-center bg-[#f4f6fa]">
          <p className="font-bold text-[#0f1724]">جاري تحميل تفاصيل المشروع…</p>
        </main>
      </ServerHtmlOr>
    );
  }

  if (error || (!project && !content)) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f4f6fa] px-5 text-center">
        <div>
          <p className="text-xl font-bold text-[#0f1724]">تعذّر فتح المشروع</p>
          <Link to="/" className="mt-4 inline-block text-[#b47c17] underline">
            ارجع للرئيسية
          </Link>
        </div>
      </main>
    );
  }

  if (!project) {
    // The no-content case returned above; a project record can still have no available units.
    const projectContent = content!;
    const pageUrl = `${SITE_URL}/projects/${slug}`;
    const message = encodeURIComponent(
      `Hello Tycoons Investments,\nI am interested in ${projectContent.name} by ${projectContent.developer}.\nPlease confirm the latest availability and payment plan.\n\nSource: project_page\nPage: ${pageUrl}`,
    );
    return (
      <main data-sky-page dir="rtl" className="min-h-screen bg-[#f4f6fa] pb-24 text-[#0f1724] md:pb-0">
        <Navbar />
        <section className="mx-auto max-w-4xl px-5 pb-20 pt-36">
          <Link to="/ar/" className="text-sm font-bold text-[#9a640f] hover:underline">دليل المشاريع</Link>
          <h1 className="mt-5 text-3xl font-extrabold sm:text-4xl">{(ownGuide && localizedArabic?.h1) || projectContent.name}</h1>
          <p className="mt-3 text-[#556070]">{projectContent.developer} · {projectContent.location}</p>
          {ownGuide && localizedArabic ? (
            <article className="mt-10">
              {localizedArabic.article_sections.map((section, sectionIndex) => (
                <section key={section.key || section.heading} className={sectionIndex ? "mt-12" : ""}>
                  {section.heading && <h2 className={sectionIndex ? "text-2xl font-extrabold" : "text-3xl font-extrabold"}>{section.heading}</h2>}
                  {section.blocks.map((block, blockIndex) => block.type === "subheading" ? (
                    <h3 key={blockIndex} className="mt-7 text-xl font-extrabold">{block.text}</h3>
                  ) : block.type === "ordered_list" ? (
                    <ol key={blockIndex} className="mt-5 list-decimal space-y-3 pr-6 font-light leading-loose text-[#556070]">{block.items.map((item, itemIndex) => <li key={itemIndex}><RichSegments value={item} minPrice={0} minArea={0} maxArea={0} /></li>)}</ol>
                  ) : (
                    <p key={blockIndex} className="mt-5 font-light leading-loose text-[#556070]"><RichSegments value={block.content} minPrice={0} minArea={0} maxArea={0} /></p>
                  ))}
                </section>
              ))}
            </article>
          ) : (
            <>
              <p className="mt-8 rounded-2xl border border-[#dde4ee] bg-white p-6 leading-loose">
                معلومات المشروع موجودة، لكن مفيش وحدات متاحة مؤكدة نقدر نعرضها حاليًا. تواصل معنا عشان نراجع أحدث التوافر والأسعار مع المطور.
              </p>
              {projectContent.description && <p className="mt-7 leading-loose text-[#556070]">{projectContent.description}</p>}
            </>
          )}
          <a href={`https://wa.me/${WHATSAPP_NUMBER}?text=${message}`} target="_blank" rel="noreferrer" className="mt-8 inline-flex items-center gap-2 rounded-full bg-[#1faa59] px-6 py-3 font-bold text-white">
            <MessageCircle className="h-5 w-5" /> اسأل عن آخر المتاح
          </a>
        </section>
        <Footer />
        <FloatingContact message={decodeURIComponent(message)} />
      </main>
    );
  }

  const images = [
    ...new Set(
      [
        content?.image_url || "",
        ...(content?.gallery_urls || "").split(",").map((url) => url.trim()),
        ...projectUnits.flatMap((unit) =>
          unit.images.length ? unit.images : [unit.image_url || fallbackImageFor(unit)],
        ),
      ].filter(Boolean),
    ),
  ].filter(Boolean);
  // Same photo order as the pre-rendered page (project photo, then its gallery): the showcase
  // walk-through picks photos by their position in this list.
  const showcaseImages = [...new Set([content?.image_url || "", ...(content?.gallery_urls || "").split(",").map((url) => url.trim())].filter(Boolean))];
  const videos = [
    ...new Set(
      [content?.video_url || "", ...projectUnits.map((unit) => unit.video_url)]
        .flatMap((value) => value
          .split(",")
          .map((url) => url.trim())
          .filter(Boolean)),
    ),
  ];
  const minPrice = Math.min(...projectUnits.map((unit) => unit.starting_price));
  const areas = projectUnits
    .map((unit) => unit.area_sqm)
    .filter((area): area is number => typeof area === "number" && area > 0);
  const minArea = areas.length ? Math.min(...areas) : 0;
  const maxArea = areas.length ? Math.max(...areas) : 0;
  const priceRanges = content?.price_ranges || [];
  const villaUnits = projectUnits.filter(isVillaLike);
  const otherUnits = projectUnits.filter((unit) => !isVillaLike(unit));
  const totalOptionCount = projectUnits.length + priceRanges.length;
  const pageUrl = `${SITE_URL}/projects/${slug}`;
  const message = encodeURIComponent(
    `Hello Tycoons Investments,\nI am interested in this project:\n\nProject: ${project.project_name}\nDeveloper: ${project.developer}\nLocation: ${project.location}\nStarting price: ${formatPrice(minPrice)} EGP\nStatus: Available\n\nURL: ${pageUrl}\n\nPlease send me available options and details.\n\nSource: project_page\nPage: ${pageUrl}`,
  );
  const storedArticleSections = content?.article_sections.length
    ? content.article_sections
    : [
        {
          heading: `عن ${project.project_name}`,
          paragraphs: [
            project.description ||
              `${project.project_name} من مشروعات ${project.developer} في ${project.location}.`,
          ],
        },
      ];
  const articleSections = isIcityOctober
    ? [
        ...storedArticleSections,
        {
          heading: `موقع ${project.project_name} والـmaster plan`,
          paragraphs: [
            `سجل Tycoons بيصنّف المشروع في ${project.location}. لتحديد المرحلة والقطعة وأقرب مدخل بدقة، راجع الـmaster plan الرسمي الصادر من ${project.developer} قبل الحجز؛ الصفحة دي للمقارنة بين الوحدات وليست خريطة مساحية.`,
          ],
        },
      ]
    : storedArticleSections;
  const storedFaq = localizedArabic?.faq.length ? localizedArabic.faq : content?.faq || [];
  // Hand-written questions stay as they are; template ones are replaced by questions computed from the live units.
  const computedFaq = isCuratedFaq(storedFaq)
    ? []
    : buildProjectFaq(
        { name: content?.name || project.project_name, developer: content?.developer || project.developer, location: content?.location || project.location },
        projectUnits,
        { otherProjects: faqProjects, research: researchFaqItems(content?.targeting?.research_faq) },
      );
  const baseFaq = computedFaq.length ? computedFaq : storedFaq;
  const faq = cleanPublicFaq(isIcityOctober && !localizedArabic?.article_sections.length
    ? [
        ...baseFaq,
        {
          question: `فين ألاقي master plan ${project.project_name}؟`,
          answer: `استخدم النسخة الرسمية من ${project.developer} لتأكيد المراحل والمداخل. الصفحة تعرض الوحدات والأسعار للمقارنة ولا تستبدل المخطط المساحي الرسمي.`,
        },
      ]
    : baseFaq);
  // Same rule as the pre-rendered page: the FAQ stays visible (it backs the FAQPage schema) unless the
  // guide already has its own FAQ section.
  const localizedHasFaq = (localizedArabic?.article_sections || []).some((section) => /أسئلة شائعة|frequently asked|\bfaq\b/i.test(section.heading || ""));
  const visibleFaq = localizedHasFaq ? [] : faq;
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      ...buildProjectSchemas({ url: pageUrl, name: project.project_name, projectSlug: slug, location: project.location,
        title: localizedArabic?.seo_title || content?.seo_title || project.project_name,
        description: localizedArabic?.seo_description || content?.seo_description || project.description,
        // The newest price update, the same date the facts box shows.
        images, modified: lastPriceUpdate(projectUnits, content?.last_updated_at || project.last_updated_at),
        units: projectUnits, ranges: priceRanges,
        articleSections: localizedArabic?.article_sections.length ? localizedArabic.article_sections : content?.article_sections,
      }),
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
          // No crumb for an area without a page (free-text locations 404).
          ...[
            ...(areaFor(project.location).indexable ? [{ "@type": "ListItem", name: areaFor(project.location).ar, item: `${SITE_URL}/ar/areas/${areaFor(project.location).slug}` }] : []),
            ...(developerHasPage ? [{ "@type": "ListItem", name: developerBrand?.name_ar || project.developer, item: `${SITE_URL}/ar/developers/${slugify(project.developer)}` }] : []),
            { "@type": "ListItem", name: project.project_name, item: pageUrl },
          ].map((item, index) => ({ ...item, position: index + 2 })),
        ],
      },
      ...(faq.length || numbers.items.length
        ? [{
            "@type": "FAQPage",
            mainEntity: [
              ...faq.map((item) => ({
                "@type": "Question",
                name: replaceTokens(item.question, minPrice, minArea, maxArea, false, projectUnits),
                acceptedAnswer: {
                  "@type": "Answer",
                  text: replaceTokens(item.answer, minPrice, minArea, maxArea, true, projectUnits),
                },
              })),
              // «أسئلة بالأرقام»: rent, yield, resale, plans, live offers, developer record.
              ...numbers.items.map((item) => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })),
            ],
          }]
        : []),
    ],
  };

  return (
    <main data-sky-page dir="rtl" className="min-h-screen bg-[#f4f6fa] pb-24 text-[#0f1724] md:pb-0">
      <Navbar />

      <section className="bg-[#0a1628] px-5 pb-12 pt-32 text-white lg:px-8">
        <div className="mx-auto max-w-6xl">
          {/* Visible breadcrumb, same trail as the BreadcrumbList schema (Dec 2026). */}
          <nav aria-label="مسار الصفحة" className="flex flex-wrap items-center gap-2 text-sm text-white/65">
            <Link to="/" className="inline-flex items-center gap-2 hover:text-white">
              <ArrowRight className="h-4 w-4" />
              الرئيسية
            </Link>
            {areaFor(project.location).indexable && (
              <>
                <span aria-hidden="true">‹</span>
                <a href={`/ar/areas/${areaFor(project.location).slug}`} className="hover:text-white">{areaFor(project.location).ar}</a>
              </>
            )}
            {developerHasPage && (
              <>
                <span aria-hidden="true">‹</span>
                <a href={`/ar/developers/${slugify(project.developer)}`} className="hover:text-white">{developerBrand?.name_ar || project.developer}</a>
              </>
            )}
            <span aria-hidden="true">‹</span>
            <span aria-current="page" className="text-white/85">{arabicHeadingName || project.project_name}</span>
          </nav>
          <div className="mt-8 grid items-end gap-8 lg:grid-cols-[1fr_auto]">
            <div>
              <div className="flex flex-wrap items-center gap-3 text-sm text-[#f0bd4f]">
                {developerHasPage ? (
                  <a href={`/ar/developers/${slugify(project.developer)}`} className="inline-flex items-center gap-1.5 hover:text-white">
                    <Building2 className="h-4 w-4" />
                    {developerBrand?.name_ar || project.developer}
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="h-4 w-4" />
                    {developerBrand?.name_ar || project.developer}
                  </span>
                )}
                {areaFor(project.location).indexable ? (
                  <a href={`/ar/areas/${areaFor(project.location).slug}`} className="inline-flex items-center gap-1.5 hover:text-white">
                    <MapPin className="h-4 w-4" />
                    {areaFor(project.location).ar}
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4" />
                    {areaFor(project.location).ar}
                  </span>
                )}
              </div>
              {content?.logo_url && (
                <span className={`mt-5 inline-flex h-14 items-center rounded-xl px-3.5 py-2 ${content.logo_on_dark ? "border border-white/20" : "bg-white"}`}>
                  <img src={content.logo_url} alt={`${project.project_name} logo`} className="h-10 w-auto max-w-[220px] object-contain" decoding="async" />
                </span>
              )}
              <h1 className="mt-4 max-w-3xl text-3xl font-extrabold leading-tight sm:text-4xl">
                {localizedArabic?.h1 || PROJECT_NAMES_AR[slug]?.h1 || project.project_name}
              </h1>
              <p className="mt-5 text-lg font-light text-white/70">
                {heroLine}
              </p>
              {PROJECT_NAMES_AR[slug]?.name_note && (
                <p className="mt-3 max-w-3xl text-sm leading-7 text-white/70">{PROJECT_NAMES_AR[slug]?.name_note}</p>
              )}
              <ProjectFacts
                title={`${arabicHeadingName} في سطور`}
                facts={projectFacts({
                  developer: developerBrand?.name_ar || project.developer,
                  developerHref: developerHasPage ? `/ar/developers/${slugify(project.developer)}` : "",
                  area: areaFor(project.location).ar,
                  areaHref: areaFor(project.location).indexable ? `/ar/areas/${areaFor(project.location).slug}` : "",
                  units: projectUnits,
                })}
              />
              <ProjectAnswer answer={projectAnswer({ slug, nameAr: arabicHeadingName, units: projectUnits, unitHref: (unit) => unitPath({ ...unit, project_slug: slug }) })} />
            </div>
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}?text=${message}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1faa59] px-6 py-3.5 font-bold text-white shadow-lg transition hover:scale-[1.02]"
            >
              <MessageCircle className="h-5 w-5" />
              اسأل عن المشروع
            </a>
          </div>
        </div>
      </section>

      <div className="-mt-px bg-[#0a1628] pb-4">
        <ProjectGallery images={images} videos={videos} name={project.project_name} />
      </div>

      <ProjectShowcase slug={slug} images={showcaseImages} units={projectUnits} />

      <section className="mx-auto max-w-6xl px-5 py-12 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-[1.6fr_0.8fr]">
          <article>
            <ProjectOffersSection offers={offers} projectName={arabicHeadingName} />
            <ProjectNumbersSection items={numbers.items} projectName={arabicHeadingName} updated={numbers.updated} />
            {localizedArabic?.article_sections.length ? localizedArabic.article_sections.map((section, sectionIndex) => (
              <section key={section.key || section.heading} className={sectionIndex ? "mt-12" : ""}>
                {section.heading && <h2 className={sectionIndex ? "text-2xl font-extrabold" : "text-3xl font-extrabold"}>{replaceTokens(section.heading, minPrice, minArea, maxArea, false, projectUnits)}</h2>}
                {section.blocks.map((block, blockIndex) => block.type === "subheading" ? (
                  <h3 key={blockIndex} className="mt-7 text-xl font-extrabold">{replaceTokens(block.text, minPrice, minArea, maxArea, false, projectUnits)}</h3>
                ) : block.type === "ordered_list" ? (
                  <ol key={blockIndex} className="mt-5 list-decimal space-y-3 pr-6 font-light leading-loose text-[#556070]">{block.items.map((item, itemIndex) => <li key={itemIndex}><RichSegments value={item} minPrice={minPrice} minArea={minArea} maxArea={maxArea} units={projectUnits} /></li>)}</ol>
                ) : (
                  <p key={blockIndex} className="mt-5 font-light leading-loose text-[#556070]"><RichSegments value={block.content} minPrice={minPrice} minArea={minArea} maxArea={maxArea} units={projectUnits} /></p>
                ))}
              </section>
            )) : articleSections.map((section, sectionIndex) => (
              <section key={section.heading} className={sectionIndex ? "mt-12" : ""}>
                <h2 className={sectionIndex ? "text-2xl font-extrabold" : "text-3xl font-extrabold"}>
                  {replaceTokens(section.heading, minPrice, minArea, maxArea, false, projectUnits)}
                </h2>
                {section.paragraphs.map((paragraph, paragraphIndex) => (
                  <p
                    key={paragraph}
                    className={`${paragraphIndex ? "mt-5" : "mt-6"} font-light leading-loose text-[#556070]`}
                  >
                    {replaceTokens(paragraph, minPrice, minArea, maxArea, true, projectUnits)}
                  </p>
                ))}
              </section>
            ))}

            {/* Same rule as the pre-rendered page: a project with its own full guide shows no second article. */}
            {projectArticle && !ownGuide && (
              <section className="mt-14" aria-labelledby="project-article" id="article">
                <p className="text-sm font-bold text-[#b47c17]">دليل Tycoons — تمت مراجعته قبل النشر</p>
                <h2 id="project-article" className="mt-2 text-3xl font-extrabold leading-snug">{projectArticle.title}</h2>
                {projectArticle.excerpt && <p className="mt-4 text-lg font-light leading-loose text-[#556070]">{projectArticle.excerpt}</p>}
                {(projectArticle.key_takeaways ?? []).filter(Boolean).length > 0 && (
                  <div className="mt-6 rounded-2xl border border-[#dde4ee] bg-[#fffaf1] p-5">
                    <h3 className="text-xl font-extrabold">الخلاصة</h3>
                    <ul className="mt-3 list-disc space-y-2 ps-6 leading-loose text-[#556070]">
                      {(projectArticle.key_takeaways ?? []).filter(Boolean).slice(0, 6).map((item) => <li key={item}>{item}</li>)}
                    </ul>
                  </div>
                )}
                <PriceDateNote markdown={projectArticle.body_markdown} reviewedAt={projectArticle.reviewed_at} unitsHref={projectUnits.length ? "#units" : ""} />
                <div className="text-[#3f4b44]">
                  <GuideBody markdown={publicMarkdown(projectArticle.body_markdown, true)} liveUnitIds={liveUnitIds} />
                </div>
                {projectArticle.reviewed_at && (
                  <p className="mt-6 text-sm text-[#556070]">
                    آخر مراجعة: {new Date(projectArticle.reviewed_at).toLocaleDateString("ar-EG-u-nu-latn", { year: "numeric", month: "long", day: "numeric" })}
                    {projectArticle.reviewed_by_name ? ` — ${projectArticle.reviewed_by_name}` : ""}
                  </p>
                )}
              </section>
            )}

            {developerBrand?.about_ar && !ownGuide && (
              <section className="mt-14" aria-labelledby="project-developer">
                <h2 id="project-developer" className="text-2xl font-extrabold">عن المطور: {developerBrand.name_ar || developerBrand.name}</h2>
                <p className="mt-4 font-light leading-loose text-[#556070]">{developerBrand.about_ar}</p>
                {developerHasPage && <a href={`/ar/developers/${developerBrand.slug}`} className="mt-3 inline-block font-bold text-[#b47c17] underline">كل مشاريع {developerBrand.name_ar || developerBrand.name}</a>}
              </section>
            )}

            {ownGuide && developerHasPage && developerBrand && (
              <p className="mt-10"><a href={`/ar/developers/${developerBrand.slug}`} className="font-bold text-[#b47c17] underline">كل مشاريع {developerBrand.name_ar || developerBrand.name}</a></p>
            )}
            {visibleFaq.length > 0 && <section className="mt-14" aria-labelledby="project-faq">
              <h2 id="project-faq" className="text-2xl font-extrabold">
                أسئلة شائعة عن {arabicHeadingName}
              </h2>
              <div className="mt-6 space-y-4">
                {visibleFaq.map((item) => (
                  <details key={item.question} className="group rounded-2xl border border-[#dde4ee] bg-white/70 p-5">
                    <summary className="cursor-pointer list-none font-bold">
                      {replaceTokens(item.question, minPrice, minArea, maxArea, false, projectUnits)}
                    </summary>
                    <p className="mt-3 font-light leading-relaxed text-[#556070]">
                      {replaceTokens(item.answer, minPrice, minArea, maxArea, true, projectUnits)}
                    </p>
                  </details>
                ))}
              </div>
            </section>}
            {guides.filter((guide) => guide.slug !== projectArticle?.slug).length > 0 && <section className="mt-10" aria-labelledby="project-buyer-questions">
              <h2 id="project-buyer-questions" className="text-2xl font-extrabold">
                عايز تفاصيل أكتر؟ أسئلة المشترين عن {project.project_name}
              </h2>
              <ul className="mt-6 space-y-3">
                {guides.filter((guide) => guide.slug !== projectArticle?.slug).map((guide) => (
                  <li key={guide.slug}>
                    <a href={guidePath(guide)} className="group flex items-center justify-between gap-4 rounded-2xl border border-[#e0d3bb] bg-white p-5 transition hover:shadow-md">
                      <span>
                        <span className="block font-extrabold group-hover:text-[#b47c17]">{guide.title}</span>
                        {guide.excerpt && <span className="mt-1 block text-sm font-light text-[#556070]">{guide.excerpt}</span>}
                      </span>
                      <ArrowLeft className="h-5 w-5 shrink-0 text-[#b47c17]" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>}
          </article>

          <aside className="lg:sticky lg:top-28 lg:self-start">
            <div className="rounded-3xl bg-[#0a1628] p-7 text-white">
              <p className="text-sm text-white/55">الأسعار تبدأ من</p>
              <p className="mt-2 text-3xl font-extrabold text-[#f8dfa6]">
                {formatPrice(minPrice)} جنيه
              </p>
              <div className="mt-6 space-y-4 border-t border-white/10 pt-6 text-sm">
                {(() => {
                  // The cheapest unit's own plan next to its price; the project's only when it has none, labelled so.
                  const box = priceBoxPlan(projectUnits, project, (value) => arabicField(value));
                  return box.lines.length ? (
                    <div className="flex items-start gap-3">
                      <WalletCards className="mt-0.5 h-5 w-5 text-[#f0bd4f]" />
                      <span>
                        <span className="block text-xs text-white/50">{box.label === "project" ? "خطة المشروع" : "خطة الوحدة دي"}</span>
                        {box.lines.join("، ")}
                      </span>
                    </div>
                  ) : null;
                })()}
                <div className="flex items-center gap-3">
                  <Maximize2 className="h-5 w-5 text-[#f0bd4f]" />
                  {minArea === maxArea ? `المساحة ${minArea} م²` : `مساحات من ${minArea} إلى ${maxArea} م²`}
                </div>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <section id="units" className="border-y border-[#dde4ee] bg-[#e8edf5] py-16" aria-labelledby="project-unit-options">
        <div className="mx-auto max-w-6xl px-5 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-[#b47c17]">كل اختيارات الطرح الحالي</p>
              <h2 id="project-unit-options" className="mt-2 text-3xl font-extrabold">اختار وحدتك واحسب القسط</h2>
            </div>
            <span className="text-sm text-[#556070]">{totalOptionCount === 1 ? "اختيار واحد" : totalOptionCount === 2 ? "اختيارين" : totalOptionCount <= 10 ? `${totalOptionCount} اختيارات` : `${totalOptionCount} اختيار`}</span>
          </div>

          {(priceRanges.length > 0 || villaUnits.length > 0) && (
            <section className="mt-9 rounded-[2rem] bg-[#0a1628] p-5 text-white shadow-xl sm:p-8" aria-labelledby="villa-options">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="inline-flex items-center gap-2 text-sm font-semibold text-[#f0bd4f]">
                    <House className="h-4 w-4" />
                    الاختيارات الرئيسية
                  </p>
                  <h3 id="villa-options" className="mt-2 text-2xl font-extrabold">فلل وتاون هاوس</h3>
                </div>
                <p className="text-sm text-white/60">اضغط على الوحدة لعرض المقدم والقسط الشهري</p>
              </div>
              <div className="mt-7 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {priceRanges.map((range) => (
                  <details
                    key={`${range.unit_type}-${range.area_sqm}`}
                    className="group overflow-hidden rounded-3xl bg-white text-[#0f1724] shadow-sm open:ring-2 open:ring-[#f0bd4f]"
                  >
                    <summary className="cursor-pointer list-none p-5 [&::-webkit-details-marker]:hidden">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold text-[#b47c17]">فيلا / تاون هاوس</p>
                          <h4 className="mt-1 text-lg font-extrabold text-[#0b1b30]">{unitTypeAr(range.unit_type) || range.unit_type}</h4>
                        </div>
                        <span className="rounded-full bg-[#e8edf5] px-3 py-1 text-xs font-bold text-[#6e522c]">{range.area_sqm} م²</span>
                      </div>
                      <p className="mt-5 text-xs text-[#7b877f]">نطاق السعر</p>
                      <p className="mt-1 text-xl font-extrabold text-[#0b1b30]">
                        {formatPrice(range.min_price / 1_000_000)}–{formatPrice(range.max_price / 1_000_000)} مليون جنيه
                      </p>
                      <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#9a640f]">
                        اعرض المقدم والقسط
                        <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
                      </span>
                    </summary>
                    <FinancingDetails
                      price={range.min_price}
                      downText={project.down_payment_text}
                      installmentsText={project.installments_text}
                      startsFrom
                    />
                  </details>
                ))}
                {villaUnits.map((unit) => (
                  <details
                    key={unit.id || [unit.unit_type, unit.bedrooms_text, unit.area_sqm].join("|")}
                    className="group overflow-hidden rounded-3xl bg-white text-[#0f1724] shadow-sm open:ring-2 open:ring-[#f0bd4f]"
                  >
                    <summary className="cursor-pointer list-none p-5 [&::-webkit-details-marker]:hidden">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          {bedroomsAr(unit.bedrooms_text) ? <p className="text-xs font-semibold text-[#b47c17]">{unitTypeAr(unit.unit_type) || arabicField(unit.unit_type)}</p> : null}
                          <h4 className="mt-1 text-lg font-extrabold text-[#0b1b30]">
                            {bedroomsAr(unit.bedrooms_text) || unitTypeAr(unit.unit_type) || arabicField(unit.unit_type)}
                          </h4>
                          <p className="mt-1 text-sm text-[#556070]">{unit.area_sqm} م²</p>
                        </div>
                        <span className="rounded-full bg-[#e8f5ed] px-3 py-1 text-xs font-bold text-[#14733c]">متاح</span>
                      </div>
                      <p className="mt-5 text-xs text-[#7b877f]">يبدأ من</p>
                      <p className="mt-1 text-xl font-extrabold text-[#0b1b30]">
                        {formatPrice(unit.starting_price)} جنيه
                      </p>
                      {sqmPrice(unit) ? <p className="mt-1 text-xs text-[#7b877f]">سعر المتر {sqmPrice(unit)} جنيه</p> : null}
                      {unit.down_payment_text ? <p className="mt-2 text-sm text-[#556070]">{downPaymentAr(unit.down_payment_text)}</p> : null}
                      {bookingLabel(unit.starting_price, unit.down_payment_text) ? <p className="mt-1 text-sm font-bold text-[#14733c]">{bookingLabel(unit.starting_price, unit.down_payment_text)}</p> : null}
                      <span className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#9a640f]">
                        اعرض المقدم والقسط
                        <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
                      </span>
                    </summary>
                    <FinancingDetails
                      price={unit.starting_price}
                      downText={unit.down_payment_text}
                      installmentsText={unit.installments_text}
                    />
                    {unit.id && (
                      <div className="bg-[#faf7f1] px-5 pb-5">
                        <a className="me-4 font-bold text-[#14733c]" data-wa-source="project-unit" data-unit-path={unitPath({ ...unit, project_slug: slug })} href={unitInquiry(unit, slug)}>اسأل عن الوحدة دي</a>
                    <Link to={unitPath({ ...unit, project_slug: slug })} className="inline-flex items-center gap-2 text-sm font-bold text-[#9a640f] hover:underline">
                          كل تفاصيل الوحدة
                          <ArrowLeft className="h-4 w-4" />
                        </Link>
                      </div>
                    )}
                  </details>
                ))}
              </div>
              <p className="mt-5 text-sm leading-relaxed text-white/55">
                الحسابات التقريبية بتظهر فقط عند وجود نسبة مقدم ومدة تقسيط محددين في بيانات الصفحة، والأسعار والتوافر بيتأكدوا وقت الحجز.
              </p>
            </section>
          )}

          {otherUnits.length > 0 && <section className="mt-12" aria-labelledby="other-unit-options">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                {otherUnits.length > 1 && otherUnits.every((unit) => !/office|clinic|retail|admin|shop|pharmacy|bank|f&b|showroom|مكتب|عيادة|محل/i.test(unit.unit_type || "")) && <p className="text-sm font-semibold text-[#b47c17]">اختيارات سكنية متنوعة</p>}
                <h3 id="other-unit-options" className="mt-2 text-2xl font-extrabold">
                  {villaUnits.length || priceRanges.length ? "شقق ووحدات أخرى" : otherUnits.length === 1 ? "الوحدة المتاحة" : "الوحدات المتاحة"}
                </h3>
              </div>
              <p className="text-sm text-[#556070]">اضغط على الوحدة لعرض المقدم والقسط الشهري</p>
            </div>
            <div className="mt-7 grid gap-5 md:grid-cols-2">
            {otherUnits.map((unit) => (
              <details
                key={unit.id || [unit.unit_type, unit.bedrooms_text, unit.area_sqm].join("|")}
                className="group overflow-hidden rounded-3xl border border-[#e0d3bb] bg-white shadow-sm open:border-[#b47c17] open:ring-1 open:ring-[#b47c17]"
              >
                <summary className="cursor-pointer list-none p-6 [&::-webkit-details-marker]:hidden">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      {bedroomsAr(unit.bedrooms_text) ? <p className="text-sm text-[#8a7550]">{unitTypeAr(unit.unit_type) || arabicField(unit.unit_type)}</p> : null}
                      <h4 className="mt-1 text-xl font-extrabold">
                        {bedroomsAr(unit.bedrooms_text) || unitTypeAr(unit.unit_type) || arabicField(unit.unit_type)}
                      </h4>
                    </div>
                    <span className="rounded-full bg-[#e8f5ed] px-3 py-1 text-xs font-bold text-[#14733c]">متاح</span>
                  </div>
                  <div className="mt-5 flex items-center gap-5 text-sm text-[#556070]">
                    {bedroomsAr(unit.bedrooms_text) && <span className="inline-flex items-center gap-2">
                      <BedDouble className="h-4 w-4 text-[#b47c17]" />
                      {bedroomsAr(unit.bedrooms_text)}
                    </span>}
                    <span className="inline-flex items-center gap-2">
                      <Maximize2 className="h-4 w-4 text-[#b47c17]" />
                      {unit.area_sqm} م²
                    </span>
                  </div>
                  <div className="mt-6 border-t border-[#eee5d6] pt-5">
                  <p className="text-xs text-[#7b877f]">يبدأ من</p>
                  <p className="mt-1 text-2xl font-extrabold text-[#0b1b30]">
                    {formatPrice(unit.starting_price)} جنيه
                  </p>
                  {sqmPrice(unit) ? <p className="mt-1 text-xs text-[#7b877f]">سعر المتر {sqmPrice(unit)} جنيه</p> : null}
                  <p className="mt-2 text-sm text-[#556070]">{downPaymentAr(unit.down_payment_text)}</p>
                  {bookingLabel(unit.starting_price, unit.down_payment_text) ? <p className="mt-1 text-sm font-bold text-[#14733c]">{bookingLabel(unit.starting_price, unit.down_payment_text)}</p> : null}
                    <span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#9a640f]">
                      اعرض المقدم والقسط
                      <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
                    </span>
                  </div>
                </summary>
                <FinancingDetails
                  price={unit.starting_price}
                  downText={unit.down_payment_text}
                  installmentsText={unit.installments_text}
                />
                {unit.id && (
                  <div className="bg-[#faf7f1] px-5 pb-5">
                    <a className="me-4 font-bold text-[#14733c]" data-wa-source="project-unit" data-unit-path={unitPath({ ...unit, project_slug: slug })} href={unitInquiry(unit, slug)}>اسأل عن الوحدة دي</a>
                    <Link to={unitPath({ ...unit, project_slug: slug })} className="inline-flex items-center gap-2 text-sm font-bold text-[#9a640f] hover:underline">
                      كل تفاصيل الوحدة
                      <ArrowLeft className="h-4 w-4" />
                    </Link>
                  </div>
                )}
              </details>
            ))}
            </div>
          </section>}
          </div>
      </section>


      <section className="mx-auto max-w-4xl px-5 py-16 text-center">
        <h2 className="text-3xl font-extrabold">عايز تقارن الوحدات وخطة السداد؟</h2>
        <p className="mt-4 font-light text-[#556070]">
          ابعتلنا على واتساب وهنأكد لك أحدث توافر وأسعار قبل الحجز.
        </p>
        <a
          href={`https://wa.me/${WHATSAPP_NUMBER}?text=${message}`}
          target="_blank"
          rel="noreferrer"
          className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#1faa59] px-7 py-3.5 font-bold text-white"
        >
          <MessageCircle className="h-5 w-5" />
          تواصل على واتساب
          <ArrowLeft className="h-4 w-4" />
        </a>
      </section>

      <Footer />
      <FloatingContact message={decodeURIComponent(message)} />
      <PageStructuredData value={structuredData} />
    </main>
  );
}
