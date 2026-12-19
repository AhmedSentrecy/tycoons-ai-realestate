import { watchEvidence, evidenceAvailable } from "@/lib/evidenceRefresh";
import { brainLinked } from "@/lib/brainLinked";
import { sizedImage } from "@/lib/images";
import { G_VILLA_ROWS, gVillaDefinition, isGVilla } from "@/lib/gVilla";
import { useSiteSky } from "@/lib/useSiteSky";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { useScrollTopOnNavigation } from "@/hooks/useScrollTopOnNavigation";
import { unitInquiry } from "../../netlify/functions/_inventory-facts.cjs";
import { hasDiscountedPlan, planRows, plansSentence, projectPlanText } from "../../netlify/functions/_payment-plans.cjs";
import { offerParts, windowLines, windowSentence, withoutConfirmed } from "../../netlify/functions/_payment-window.cjs";
import { unitPath } from "@/lib/unitUrl";
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  Building2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Maximize2,
  MessageCircle,
  WalletCards,
} from "lucide-react";
import Navbar from "@/sections/Navbar";
import Footer from "@/sections/Footer";
import FloatingContact from "@/components/FloatingContact";
import { loadUnitPage, loadUnitSiblings, type SiblingUnitRow, type UnitPageData } from "@/lib/unitPages";
import { arabicField } from "@/lib/arabicFields";
import { areaFor, areaFacts, computeUnitStats, rankClause, pick } from "@/lib/unitContent";
import { unitTitle } from "../lib/unitTitle";
import { fitTitle } from "@/lib/fitTitle";

import PageStructuredData from "@/components/PageStructuredData";
import { bookingLabel } from "@/lib/booking";

// Unit FAQ answers as full sentences (same wording as planAnswerAr/finishingAnswerAr/deliveryAnswerAr
// in netlify/functions/_seo-utils.cjs, Dec 2026).
function planAnswerAr(name: string, plan: string) {
  const value = String(plan || "").trim();
  return value.length < 40 ? `نظام السداد في ${name}: ${value.replace(/[.،]\s*$/, "")}. اطلب جدول السداد كامل مكتوب قبل الحجز.` : value;
}
function finishingAnswerAr(name: string, finishing: string) {
  const value = String(finishing || "").trim().replace(/[.،]\s*$/, "");
  return value
    ? `${name}: التشطيب ${value}. التشطيب بيفرق في السعر النهائي وميعاد السكن، فقارنه بالوحدات التانية قبل ما تحجز.`
    : `${name}: التشطيب لسه بيتأكد مع المطور. اسأل عليه قبل الحجز، لأنه بيفرق في السعر النهائي وميعاد السكن.`;
}
function deliveryAnswerAr(name: string, delivery: string) {
  const value = String(delivery || "").trim().replace(/[.،]\s*$/, "");
  return value
    ? `${name}: الاستلام ${value}. اطلب ميعاد الاستلام مكتوب في العقد، ومعاه غرامة التأخير لو موجودة.`
    : `${name}: ميعاد الاستلام لسه بيتأكد مع المطور. اطلبه مكتوب في العقد قبل أي دفع.`;
}

const UNIT_INTRO_BANK: Array<(vars: Record<string, string>) => string> = [
  (v) => `${v.unitType} بمساحة ${v.area} م² جوه ${v.projectName} من ${v.developer}، في ${v.areaAr}. ${v.rank}. السعر يبدأ من ${v.price}، والاستلام ${v.delivery}.`,
  (v) => `لو بتدوّر على ${v.unitType} في ${v.projectName} (${v.developer}) بمنطقة ${v.areaAr}، الوحدة دي مساحتها ${v.area} م² وسعرها يبدأ من ${v.price}. ${v.rank}.`,
  (v) => `وحدة ${v.unitType} داخل ${v.projectName} — مشروع ${v.developer} في ${v.areaAr} — بمساحة ${v.area} م². ${v.rank}. خطة السداد: ${v.installments}.`,
  (v) => `${v.projectName} من ${v.developer} بيقدّم ${v.unitType} بمساحة ${v.area} م² في ${v.areaAr}، سعرها يبدأ من ${v.price}. ${v.rank}.`,
  (v) => `دي ${v.unitType} بمساحة ${v.area} م² في مشروع ${v.projectName} (${v.developer})، منطقة ${v.areaAr}. ${v.rank}. السعر يبدأ من ${v.price} والتسليم ${v.delivery}.`,
  (v) => `وحدة من نوع ${v.unitType} في ${v.projectName}، ${v.developer}، ${v.areaAr}، بمساحة ${v.area} م² وسعر يبدأ من ${v.price}. ${v.rank}.`,
];

const SITE_URL = "https://tycoons-inv.com";


function slugify(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatPrice(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function setMeta(selector: string, attribute: "content" | "href", value: string) {
  const element = document.head.querySelector(selector);
  if (element) element.setAttribute(attribute, value);
}

export default function UnitPage() {
  useSiteSky();
  const { id = "" } = useParams();
  useScrollTopOnNavigation(id);
  const [unit, setUnit] = useState<UnitPageData | null>(null);
  const [siblings, setSiblings] = useState<SiblingUnitRow[]>([]);
  const [loadedId, setLoadedId] = useState("");
  const [unverified, setUnverified] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);

  useEffect(() => {
    let generation = 0;
    const reload = async () => {
      const turn = ++generation;
      setLoadedId("");
      setUnit(null);
      setSiblings([]);
      try {
        const data = await loadUnitPage(id);
        if (turn !== generation) return;
        setUnverified(false);
        setUnit(data);
        setLoadedId(id);
        if (data?.project_id) {
          const rows = await loadUnitSiblings(data.project_id, data.id).catch(() => []);
          if (turn === generation) setSiblings(rows);
        }
      } catch {
        if (turn !== generation) return;
        setUnit(null);
        setUnverified(true);
        setLoadedId(id);
      }
    };
    const focus = () => {
      if (!evidenceAvailable() || navigator.onLine === false || document.hidden) {
        generation++;
        setUnit(null); setSiblings([]); setUnverified(true); setLoadedId(id);
      } else void reload();
    };
    focus();
    const unwatch = watchEvidence(focus);
    for (const event of ["focus", "online", "offline", "pageshow"]) window.addEventListener(event, focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      generation++;
      unwatch();
      for (const event of ["focus", "online", "offline", "pageshow"]) window.removeEventListener(event, focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [id]);

  const loading = loadedId !== id;

  const images = useMemo(() => {
    if (!unit) return [];
    const own = [...new Set([
      unit.image_url,
      ...unit.gallery_urls.split(",").map((url) => url.trim()),
    ].filter(Boolean))];
    if (own.length) return own;
    // Media is uploaded per project; a unit without its own photos shows its project's gallery.
    return [...new Set([
      unit.project_image_url,
      ...unit.project_gallery_urls.split(",").map((url) => url.trim()),
    ].filter(Boolean))];
  }, [unit]);

  useEffect(() => {
    if (!unit) return;
    const canonicalPath = unitPath(unit);
    const pageUrl = `${SITE_URL}${canonicalPath}`;
    // Legacy UUID links and outdated words: show the one readable URL in the address bar.
    if (window.location.pathname.replace(/\/+$/, "") !== canonicalPath) window.history.replaceState(window.history.state, "", canonicalPath + window.location.search + window.location.hash);
    const unitType = arabicField(unit.unit_type);
    const title = fitTitle(unitTitle(unitType, unit.bedrooms_text, unit.area_sqm, unit.project_name, brainLinked ? null : unit.starting_price));
    const description = brainLinked ? `${unitType} في ${unit.project_name}. راجع تفاصيل الوحدة والسعر الحالي وخطة السداد.` : `${unitType} في ${unit.project_name} بسعر يبدأ من ${formatPrice(unit.starting_price)} جنيه. اعرف المساحة وخطة السداد والتشطيب.`;
    document.title = title;
    setMeta('meta[name="description"]', "content", description);
    setMeta('link[rel="canonical"]', "href", pageUrl);
    setMeta('meta[property="og:title"]', "content", title);
    setMeta('meta[property="og:description"]', "content", description);
    setMeta('meta[property="og:url"]', "content", pageUrl);
  }, [unit]);

  if (loading) return <main className="grid min-h-screen place-items-center bg-[#f4f6fa]"><p className="font-bold">جاري تحميل الوحدة…</p></main>;
  if (!unit) return <main className="grid min-h-screen place-items-center bg-[#f4f6fa] px-5 text-center"><div><p className="text-xl font-bold">{unverified ? "تعذّر تأكيد بيانات الوحدة دلوقتي. جرّب تاني." : "الوحدة غير متاحة"}</p><Link to="/" className="mt-4 inline-block text-[#b47c17] underline">ارجع للرئيسية</Link></div></main>;

  const pageUrl = `${SITE_URL}${unitPath(unit)}`;
  const unitTypeAr = arabicField(unit.unit_type);
  const projectUrl = unit.project_slug ? `${SITE_URL}/projects/${unit.project_slug}` : SITE_URL;
  const inquiry = unitInquiry(unit, unit.project_slug, "ar", brainLinked);
  const area = areaFor(unit.location);
  const facts = areaFacts(area.slug);
  const stats = computeUnitStats(unit.starting_price, unit.area_sqm, siblings);
  // The unit's price is the original price; every plan the developer announced is listed with its own discount.
  // The confirmed plan and its running offer come first, from the one window; the unit's own list adds only what they do not say.
  const payment = windowLines(unit.payment);
  const listed = { starting_price: unit.starting_price, payment_plans: withoutConfirmed(unit.payment_plans, unit.payment) };
  const plans = planRows(listed, "ar", (value) => arabicField(value));
  const plansText = [windowSentence(unit.payment), plansSentence(listed, "ar")].filter(Boolean).join(" ");
  const discounted = hasDiscountedPlan(listed);
  const projectPlan = payment.base.length || plans.length || unit.down_payment_text || unit.installments_text
    ? ""
    : projectPlanText({ down_payment_text: unit.project_down_payment_text, installments_text: unit.project_installments_text }, "ar", (value) => arabicField(value));
  const seed = unit.id;
  const introVars = {
    unitType: unitTypeAr,
    area: String(unit.area_sqm || "—"),
    projectName: unit.project_name,
    developer: unit.developer,
    areaAr: area.ar,
    rank: rankClause(stats),
    price: `${formatPrice(unit.starting_price)} جنيه`,
    delivery: arabicField(unit.delivery_text, "يتأكد مع المطور"),
    installments: arabicField(unit.installments_text, "تُحدَّد حسب المشروع"),
  };
  const intro = brainLinked
    ? [unit.project_name, unit.developer, area.ar, introVars.price,
        unit.finishing && arabicField(unit.finishing, ""), unit.delivery_text && arabicField(unit.delivery_text, "")]
      .filter(Boolean).join(" · ")
    : pick(UNIT_INTRO_BANK, seed, "intro")(introVars) || unit.description;
  const alternates = [...siblings]
    .sort((a, b) => Math.abs(a.starting_price - unit.starting_price) - Math.abs(b.starting_price - unit.starting_price))
    .slice(0, 4);
  const gVilla = !brainLinked && isGVilla(unit.unit_type) ? gVillaDefinition(unit.project_slug, unit.project_name) : "";
  const faqName = `${unitTypeAr} في ${unit.project_name}`;
  const faq: Array<[string, string]> = brainLinked ? [
    [`كام سعر ${faqName}؟`, [introVars.price, unit.last_updated_at].filter(Boolean).join(" · ")],
    ...(payment.base.length ? [["إيه خطة السداد المؤكدة للوحدة؟", plansText] as [string, string]] : []),
  ] : [
    ...(gVilla ? [["يعني إيه جي فيلا (G-Villa)؟", gVilla] as [string, string]] : []),
    [
      `كام سعر ${unitTypeAr} في ${unit.project_name}؟`,
      `السعر يبدأ من ${formatPrice(unit.starting_price)} جنيه لمساحة ${unit.area_sqm} م²، حسب آخر تحديث. السعر والتوفر يحتاجان تأكيد وقت الطلب.`,
    ],
    ["إيه خطة السداد المتاحة؟", planAnswerAr(faqName, plansText || projectPlan || `${arabicField(unit.down_payment_text, "المقدم يُحدَّد حسب المشروع.")} ${arabicField(unit.installments_text, "الأقساط تُحدَّد حسب المشروع وموعد الاستلام.")}`)],
    ["إيه التشطيب؟", finishingAnswerAr(faqName, unit.finishing ? arabicField(unit.finishing, "") : "")],
    ["امتى الاستلام؟", deliveryAnswerAr(faqName, unit.delivery_text ? arabicField(unit.delivery_text, "") : "")],
    [`هل ${area.ar} مكان مناسب للسكن أو الاستثمار؟`, facts.buyerNote],
  ];
  if (!brainLinked && siblings.length > 0) {
    faq.push([`فيه بدائل تانية في ${unit.project_name}؟`, `أيوه، عندنا ${siblings.length} وحدة تانية متاحة حاليًا في نفس المشروع بمساحات وأسعار مختلفة — شوف الجدول أسفل أو صفحة المشروع الكاملة.`]);
  }
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "RealEstateListing",
        "@id": `${pageUrl}#listing`,
        url: pageUrl,
        name: `${unitTypeAr} في ${unit.project_name}`,
        description: intro,
        image: images,
        dateModified: unit.last_updated_at,
        offers: { "@type": "Offer", price: unit.starting_price, priceCurrency: "EGP", availability: "https://schema.org/InStock" },
        about: {
          "@type": "Accommodation",
          floorSize: { "@type": "QuantitativeValue", value: unit.area_sqm, unitCode: "MTK" },
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "الرئيسية", item: SITE_URL },
          ...[
            ...(area.indexable ? [{ "@type": "ListItem", name: area.ar, item: `${SITE_URL}/ar/areas/${area.slug}` }] : []),
            { "@type": "ListItem", name: unit.developer, item: `${SITE_URL}/ar/developers/${slugify(unit.developer)}` },
            { "@type": "ListItem", name: unit.project_name, item: projectUrl },
            { "@type": "ListItem", name: unitTypeAr, item: pageUrl },
          ].map((item, index) => ({ ...item, position: index + 2 })),
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: faq.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
      },
    ],
  };

  const move = (step: number) => setImageIndex((current) => (current + step + images.length) % images.length);

  return (
    <main data-sky-page dir="rtl" className="min-h-screen bg-[#f4f6fa] pb-24 text-[#0f1724] md:pb-0">
      <Navbar />
      <section className="bg-[#0a1628] px-5 pb-12 pt-32 text-white lg:px-8">
        <div className="mx-auto max-w-6xl">
          <nav aria-label="مسار التصفح" className="mb-4 flex flex-wrap items-center gap-2 text-sm text-white/65">
            <Link to="/" className="hover:text-white">الرئيسية</Link><span>/</span>
            {area.indexable && <><a href={`/ar/areas/${area.slug}`} className="hover:text-white">{area.ar}</a><span>/</span></>}
            <a href={`/ar/developers/${slugify(unit.developer)}`} className="hover:text-white">{unit.developer}</a><span>/</span>
            <Link to={unit.project_slug ? `/projects/${unit.project_slug}` : "/"} className="hover:text-white">{unit.project_name}</Link>
          </nav>
          <Link to={unit.project_slug ? `/projects/${unit.project_slug}` : "/"} className="inline-flex items-center gap-2 text-sm text-white/65 hover:text-white"><ArrowRight className="h-4 w-4" />{unit.project_name}</Link>
          <div className="mt-8 grid items-end gap-8 lg:grid-cols-[1fr_auto]">
            <div>
              <div className="flex flex-wrap gap-4 text-sm text-[#f0bd4f]"><a href={`/ar/developers/${slugify(unit.developer)}`} className="inline-flex items-center gap-2 hover:text-white"><Building2 className="h-4 w-4" />{unit.developer}</a>{area.indexable ? <a href={`/ar/areas/${area.slug}`} className="inline-flex items-center gap-2 hover:text-white"><MapPin className="h-4 w-4" />{unit.location}</a> : <span className="inline-flex items-center gap-2"><MapPin className="h-4 w-4" />{unit.location}</span>}</div>
              <h1 className="mt-4 text-3xl font-extrabold leading-tight sm:text-4xl">{unitTypeAr} {unit.area_sqm} م² في {unit.project_name}</h1>
            </div>
            <a href={inquiry} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1faa59] px-6 py-3.5 font-bold"><MessageCircle className="h-5 w-5" />تأكيد السعر والمتاح</a>
          </div>
        </div>
      </section>

      {images.length > 0 && <section className="bg-[#0a1628] px-5 pb-9"><div className="relative mx-auto max-w-6xl overflow-hidden rounded-2xl bg-[#0a1628]"><img src={sizedImage(images[imageIndex], 1200)} alt={`${unit.project_name} ${unit.unit_type}`} className="aspect-[16/7] max-h-[500px] w-full object-contain" fetchPriority="high" />{images.length > 1 && <><button type="button" aria-label="الصورة السابقة" onClick={() => move(1)} className="absolute right-4 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white"><ChevronRight /></button><button type="button" aria-label="الصورة التالية" onClick={() => move(-1)} className="absolute left-4 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white"><ChevronLeft /></button><span className="absolute bottom-4 left-4 rounded-full bg-black/60 px-3 py-1 text-xs text-white">{imageIndex + 1} / {images.length}</span></>}</div></section>}

      <section className="mx-auto max-w-6xl px-5 py-12 lg:px-8"><div className="grid gap-7 lg:grid-cols-[1fr_0.75fr]">
        <article><h2 className="text-3xl font-extrabold">تفاصيل الوحدة</h2><p className="mt-5 font-light leading-loose text-[#556070]">{intro}</p><div className="mt-8 grid gap-4 sm:grid-cols-2">{[
          ...(/office|admin|clinic|retail|shop|commercial|مكتب|محل|عيادة/i.test(unit.unit_type) ? [] : [[BedDouble, "الغرف", arabicField(unit.bedrooms_text, "غير محدد")]]),
          [Building2, "الاستلام", arabicField(unit.delivery_text, "قيد التأكيد")],
          [Maximize2, "المساحة", `${unit.area_sqm} م²`],
          [WalletCards, "خطة السداد", arabicField(unit.installments_text, "حسب آخر تحديث")],
          [Building2, "التشطيب", arabicField(unit.finishing, "قيد التأكيد")],
        ].map(([Icon, label, value]) => { const DetailIcon = Icon as typeof BedDouble; return <div key={String(label)} className="rounded-2xl border border-[#dde4ee] bg-white/70 p-5"><DetailIcon className="h-5 w-5 text-[#b47c17]" /><p className="mt-3 text-xs text-[#7b877f]">{String(label)}</p><p className="mt-1 font-bold">{String(value)}</p></div>; })}</div></article>
        <aside className="rounded-3xl bg-[#0a1628] p-7 text-white lg:sticky lg:top-28 lg:self-start"><p className="text-sm text-white/55">{discounted ? "السعر قبل الخصم" : "السعر يبدأ من"}</p><p className="mt-2 text-3xl font-extrabold text-[#f8dfa6]">{formatPrice(unit.starting_price)} جنيه</p><p className="mt-5 text-sm text-white/70">{unit.down_payment_text}</p>{bookingLabel(unit.starting_price, unit.down_payment_text) ? <p className="mt-1 text-base font-bold text-[#f8dfa6]">{bookingLabel(unit.starting_price, unit.down_payment_text)}</p> : null}<Link to={unit.project_slug ? `/projects/${unit.project_slug}` : "/"} className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#f0bd4f]">شوف المشروع بالكامل <ArrowLeft className="h-4 w-4" /></Link></aside>
      </div></section>

      {payment.base.length > 0 && <section id="payment-now" className="mx-auto max-w-6xl px-5 pb-12 lg:px-8">
        <h2 className="text-2xl font-extrabold">نظام السداد</h2>
        {payment.base.map((plan) => <p key={plan.text} className="mt-4 font-bold leading-loose">{plan.text}.</p>)}
        {payment.offers.map((offer) => { const { title, detail } = offerParts(offer); return <div key={offer.text} className="mt-4 rounded-2xl border border-[#e0b64a] bg-[#fff8e6] p-5 leading-loose"><p className="font-extrabold text-[#8a5a12]">{title}</p>{detail && <p>{detail}.</p>}</div>; })}
      </section>}

      {plans.length > 0 && <section id="payment-plans" className="mx-auto max-w-6xl px-5 pb-12 lg:px-8">
        <h2 className="text-2xl font-extrabold">خطط السداد المتاحة</h2>
        <div className="mt-5 overflow-x-auto rounded-2xl border border-[#dde4ee] bg-white/70">
          <table className="w-full min-w-[480px] text-right text-sm">
            <thead className="bg-[#eef2f8] text-[#556070]"><tr><th scope="col" className="p-3 font-bold">الخطة</th><th scope="col" className="p-3 font-bold">الخصم</th><th scope="col" className="p-3 font-bold">السعر</th></tr></thead>
            <tbody>
              {plans.map((plan, index) => (
                <tr key={`${plan.name}-${index}`} className="border-t border-[#dde4ee]">
                  <td className="p-3 font-bold">{plan.name}{plan.later && <span className="mt-1 block text-xs font-normal text-[#7b877f]">{plan.later}</span>}</td>
                  <td className="p-3">{plan.discount}</td>
                  <td className="p-3 font-bold">{plan.price}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-[#7b877f]">{discounted
          ? `السعر الأصلي للوحدة ${formatPrice(unit.starting_price)} جنيه قبل أي خصم، وكل خطة مكتوب قدامها الخصم بتاعها والسعر بعده، زي ما المطور أعلنها.`
          : "دي خطط السداد اللي المطور أعلنها للوحدة دي على السعر المكتوب."} الخطط والخصومات بتتغير ولازم تتأكد وقت الطلب.</p>
      </section>}

      {projectPlan && <section id="payment-plans" className="mx-auto max-w-6xl px-5 pb-12 lg:px-8">
        <h2 className="text-2xl font-extrabold">خطة السداد</h2>
        <p className="mt-4 font-light leading-loose text-[#556070]">{projectPlan}</p>
      </section>}

      {gVilla && <section id="what-is-g-villa" className="mx-auto max-w-6xl px-5 pb-12 lg:px-8">
        <h2 className="text-2xl font-extrabold">يعني إيه جي فيلا (G-Villa)؟</h2>
        <p className="mt-4 font-light leading-loose text-[#556070]">{gVilla}</p>
        <div className="mt-5 overflow-x-auto rounded-2xl border border-[#dde4ee] bg-white/70"><table className="w-full text-right text-sm"><thead><tr className="bg-[#f6f1e7]"><th className="p-3">المقارنة</th><th className="p-3">شقة</th><th className="p-3">جي فيلا (G-Villa)</th><th className="p-3">تاون هاوس</th></tr></thead><tbody>
          {G_VILLA_ROWS.map(([label, ...cells]) => <tr key={label} className="border-t border-[#dde4ee]"><th scope="row" className="p-3">{label}</th>{cells.map((cell, i) => <td key={i} className="p-3">{cell}</td>)}</tr>)}
        </tbody></table></div>
        <p className="mt-3 text-sm text-[#7b877f]">قبل ما تحجز اسأل عن نموذج الجي فيلا بالتحديد: ليها جنينة خاصة ولا روف، ومدخلها مستقل ولا مشترك.</p>
      </section>}

      {brainLinked ? unit.reviewedFacts.map((row, i) => (
        <section key={i} className="mx-auto max-w-6xl px-5 pb-12 lg:px-8">
          <h2 className="text-2xl font-extrabold">{row.scope === "phase" ? "مرحلة " + row.phase : "عن المشروع"}</h2>
          <p className="mt-4 font-light leading-loose text-[#556070]">{row.statement}</p>
          <p className="mt-2 text-sm text-[#556070]">
            {row.evidence.sourceType === "whatsapp" ? "رسالة مطوّر راجعها المالك" : "تأكيد المالك"} · {row.evidence.confirmedAt}
          </p>
        </section>
      )) : (
        <section className="mx-auto max-w-6xl px-5 pb-12 lg:px-8">
          <h2 className="text-2xl font-extrabold">عن المنطقة — {area.ar}</h2>
          <p className="mt-4 font-light leading-loose text-[#556070]">{facts.context}</p>
          <p className="mt-2 text-sm text-[#7b877f]">{facts.buyerNote}</p>
        </section>
      )}

      {alternates.length > 0 && (
        <section className="mx-auto max-w-6xl px-5 pb-12 lg:px-8">
          <h2 className="text-2xl font-extrabold">بدائل قريبة داخل {unit.project_name}</h2>
          <div className="mt-5 overflow-auto rounded-2xl border border-[#dde4ee]">
            <table className="w-full min-w-[520px] border-collapse text-sm">
              <thead className="bg-[#e8edf5] text-[#556070]"><tr><th className="p-3 text-start">النوع</th><th className="p-3 text-start">الغرف / المساحة</th><th className="p-3 text-start">السعر</th></tr></thead>
              <tbody>
                {alternates.map((row) => (
                  <tr key={row.id} className="border-t border-[#dde4ee]">
                    <td className="p-3"><Link to={unitPath({ ...row, project_slug: unit.project_slug, project_name: unit.project_name })} className="font-bold text-[#9a640f] hover:underline">{arabicField(row.unit_type, row.unit_type)}</Link></td>
                    <td className="p-3">{arabicField(row.bedrooms_text, "غير محدد")}{row.area_sqm ? ` · ${row.area_sqm} م²` : ""}</td>
                    <td className="p-3"><Link to={unitPath({ ...row, project_slug: unit.project_slug, project_name: unit.project_name })} className="hover:underline">{formatPrice(row.starting_price)} جنيه</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Link to={unit.project_slug ? `/projects/${unit.project_slug}` : "/"} className="mt-4 inline-block text-sm font-bold text-[#b47c17] underline">شوف كل وحدات {unit.project_name}</Link>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-5 pb-12 lg:px-8">
        <h2 className="text-2xl font-extrabold">أسئلة شائعة</h2>
        <div className="mt-5 space-y-5">
          {faq.map(([q, a]) => (
            <div key={q}><h3 className="font-bold">{q}</h3><p className="mt-1 font-light leading-relaxed text-[#556070]">{a}</p></div>
          ))}
        </div>
      </section>

      <Footer />
      <FloatingContact message={new URL(inquiry).searchParams.get("text") || ""} />
      <PageStructuredData value={structuredData} />
    </main>
  );
}
