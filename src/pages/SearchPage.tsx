import { useEffect, useMemo, useState } from "react";
import { brainLinked } from "@/lib/brainLinked";
import { useReviewedReport } from "@/lib/projectNumbers";
import { useSiteSky } from "@/lib/useSiteSky";
import { Link, useNavigate, useSearchParams } from "react-router";
import { CheckCircle2, MessageCircle, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import Navbar from "@/sections/Navbar";
import Footer from "@/sections/Footer";
import ProjectResultCard from "@/components/ProjectResultCard";
import SmartSearchBar from "@/components/SmartSearchBar";
import { runSearch, usePropertySearch } from "@/hooks/usePropertySearch";
import { detectBedrooms, detectQuestion, expertAnswer, namesProject, understandQuery, type SearchUnderstanding } from "@/lib/searchUnderstanding";
import { parseSearchQuery } from "@/lib/propertySearch";
import { groupByProject } from "@/lib/searchDisplay";
import { openSearchWhatsApp } from "@/lib/whatsapp";

const GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3";
const EXAMPLES = [
  "شقة في التجمع تحت 10 مليون",
  "فيلا في زايد بمقدم 5%",
  "شاليه في الساحل استلام قريب",
  "وحدة متشطبة وتقسيط 10 سنين",
];

export default function SearchPage() {
  useSiteSky();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const q = (params.get("q") ?? "").trim();
  const { results, searchFresh, inventory, verifying } = usePropertySearch(brainLinked ? q : undefined);
  const [visible, setVisible] = useState(24);
  const [understood, setUnderstood] = useState<{ q: string; value: SearchUnderstanding | null; used: string } | null>(null);

  useEffect(() => {
    document.title = q ? `نتائج البحث: ${q} | Tycoons Investments` : "البحث | Tycoons Investments";
    let robots = document.head.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }
    const previousRobots = robots.content;
    robots.content = "noindex,follow";
    return () => {
      if (robots) robots.content = previousRobots || "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1";
    };
  }, [q]);

  useEffect(() => {
    // Reset pagination when the URL query changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisible(24);
    if (!brainLinked && q && inventory.units.length) void searchFresh(q);
  }, [q, inventory.units.length, searchFresh]);

  // Smart search: OpenAI cleans the request (spelling, question words). The normal search runs first,
  // then the cleaned query replaces it only if it finds exact matches. On any failure nothing changes.
  const units = inventory.units;
  useEffect(() => {
    if (!q || !units.length) return;
    // Classify the topic if possible. A model rewrite must never remove
    // a project, developer, phase or commercial restriction in a linked search.
    const initial = brainLinked ? null : runSearch(units, q);
    const original = initial?.criteria ?? parseSearchQuery(q);
    // A rewritten search must never drop the buyer's payment limits.
    if (original.clarification || [original.monthlyInstallmentMax, original.downPaymentMax,
      original.downPaymentCashMax, original.installmentsYearsMin].some(value => value !== null)) return;
    let active = true;
    void understandQuery(q).then((value) => {
      if (!active) return;
      const cleaned = value?.search_query?.trim() ?? "";
      let used = q;
      // Keep a named project with an explicit area or price. Still use the question classification.
      const revised = initial && !initial.projectScoped && cleaned && cleaned !== q ? runSearch(units, cleaned) : null;
      const keepsBudget = original.budgetMax === null || original.budgetMax === revised?.criteria.budgetMax;
      const keepsArea = (original.areaMin === null && original.areaMax === null) ||
        (original.areaMin === revised?.criteria.areaMin && original.areaMax === revised?.criteria.areaMax);
      if (revised && revised.totalExact > 0 && keepsArea && keepsBudget) {
        used = cleaned;
        void searchFresh(cleaned);
      }
      setUnderstood({ q, value, used });
    });
    return () => { active = false; };
  }, [q, units, searchFresh]);

  const exactGroups = useMemo(() => groupByProject(results.exact), [results]);
  const altGroups = useMemo(() => groupByProject(results.alternatives), [results]);
  const total = results.totalExact + results.totalAlternatives;
  const clarification = results.criteria.clarification;
  const ai = understood?.q === q ? understood : null;
  const selected = useMemo(() => {
    if (!brainLinked || !q) return undefined;
    if (!results.projectScoped) return undefined;
    const named = results.exact.map(x => x.unit).filter(unit => unit.project_id && unit.project_slug);
    return new Set(named.map(unit => unit.project_id)).size === 1 ? named[0] : undefined;
  }, [q, results]);
  const report = useReviewedReport(selected);
  const answer = useMemo(() => {
    if (!q) return null;
    // Keywords win when they find a topic ("اسعار ايجار" is a rent question even if the AI says price).
    const keyword = detectQuestion(q);
    const question = keyword !== "none" ? keyword : ai?.value?.question ?? "none";
    if (brainLinked) {
      if (!selected) return null;
      const selectedRows = report.items.filter(item => question === "rent" ? item.question.startsWith("إيجار ") :
        question === "none" && item.question.startsWith("معلومات عن "));
      return selectedRows.length ? {title:selected.project_name,
        lines:[...new Set(selectedRows.map(x => x.answer))], note:"المعلومات المعتمدة للمشروع"} : null;
    }
    const bedrooms = ai?.value?.bedrooms ?? detectBedrooms(q);
    // Use the first matching project that has an expert card, not only the top result.
    const slugs = [...new Set(results.exact.map((item) => item.unit.project_slug).filter(Boolean))];
    // Only for a project the buyer named, so a general search like "شقة في التجمع" shows no project box.
    for (const slug of slugs.filter((item) => namesProject(item, q) || namesProject(item, ai?.used ?? ""))) {
      const found = expertAnswer(slug, question, bedrooms, ai?.value?.furnished ?? null, q);
      if (found) return found;
    }
    return null;
  }, [q, ai, results, report, selected]);

  return (
    <div data-sky-page dir="rtl" className="min-h-screen bg-[#f4f6fa] text-[#0f1724]">
      <Navbar />
      <section className="bg-[#0a1628] px-5 pb-8 pt-24 text-white lg:px-8">
        <div className="mx-auto max-w-6xl">
          <p className="text-xs font-bold text-[#f0bd4f]"><Link to="/" className="hover:underline">الرئيسية</Link> / البحث</p>
          <div className="mt-3 grid items-end gap-6 lg:grid-cols-[1fr_0.85fr]">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white/70">
                <Search className="h-3.5 w-3.5 text-[#f0bd4f]" /> بحث مباشر في المخزون الحالي
              </span>
              <h1 className="mt-3 max-w-3xl text-2xl font-extrabold leading-tight sm:text-4xl">
                {q ? "الاختيارات الأقرب لطلبك" : "قولنا بتدور على إيه"}
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/65 sm:text-base">
                اكتب المنطقة ونوع الوحدة والميزانية والمقدم أو التقسيط، وهنرتب النتائج حسب أقرب تطابق.
              </p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-3 backdrop-blur sm:p-4">
              <SmartSearchBar compact initialQuery={q} />
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <button key={example} type="button" onClick={() => navigate(`/search?q=${encodeURIComponent(example)}`)} className="rounded-full border border-white/15 px-3.5 py-2 text-xs text-white/75 transition hover:border-[#f0bd4f]/60 hover:bg-white/10 hover:text-white">
                {example}
              </button>
            ))}
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-6xl px-5 pb-16 pt-7 lg:px-8">
        {q && (
          <div className="mb-7 rounded-3xl border border-[#e3d7c0] bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#9a640f]">طلب البحث</p>
                <h2 className="mt-1 text-xl font-extrabold text-[#0a1628] sm:text-2xl">{q}</h2>
                {results.interpreted && <p className="mt-2 text-sm font-semibold text-[#92733f]">{results.interpreted}</p>}
                {clarification && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {[[clarification.areaQuery, `${clarification.amount} متر`], [clarification.budgetQuery, `${clarification.amount} مليون جنيه`]].map(([query, label]) => (
                      <Link key={query} to={`/search?q=${encodeURIComponent(query)}`} className="rounded-full border border-[#d8ccb4] px-4 py-2 text-sm font-bold text-[#5e5139] hover:bg-[#f4efe2]">{label}</Link>
                    ))}
                  </div>
                )}
                {results.criteria.monthlyInstallmentMax !== null && !clarification && (
                  <p className="mt-1 text-xs leading-5 text-[#53685f]">بنفحص أقرب ٨ اختيارات. المطابق قسطه التقريبي في حدود طلبك، والبدائل ممكن تحتاج تأكيد أو تكون أعلى.</p>
                )}
                {ai && ai.used !== q && <p className="mt-1 text-xs font-semibold text-[#6b7585]">دوّرنا على: {ai.used}</p>}
              </div>
              {!inventory.loading && total > 0 && (
                <div className="flex gap-2 text-center">
                  <div className="rounded-2xl bg-[#e9f6ee] px-4 py-2.5"><b className="block text-xl text-[#126a3b]">{exactGroups.length.toLocaleString("en-US")}</b><span className="text-[11px] text-[#51705d]">مشروع مطابق</span></div>
                  <div className="rounded-2xl bg-[#fff4db] px-4 py-2.5"><b className="block text-xl text-[#896719]">{altGroups.length.toLocaleString("en-US")}</b><span className="text-[11px] text-[#7d6a3b]">بديل قريب</span></div>
                </div>
              )}
            </div>
          </div>
        )}

        {!inventory.loading && answer && (
          <div className="mb-7 rounded-3xl border border-[#cfe3d6] bg-[#f3faf5] p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-[#126a3b]" /><h2 className="text-lg font-extrabold text-[#0a1628]">{answer.title}</h2></div>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#1f2d3d] sm:text-base">
              {answer.lines.map((line) => <li key={line}>• {line}</li>)}
            </ul>
            <p className="mt-3 text-xs text-[#5b6b62]">{answer.note}</p>
          </div>
        )}

        {inventory.loading && (
          <p className="py-16 text-center text-sm font-semibold text-[#6b7585]">بنحمّل المخزون المحدث...</p>
        )}

        {!inventory.loading && exactGroups.length > 0 && (
          <section>
            <div className="mb-4 flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-emerald-700" /><h2 className="text-lg font-extrabold text-emerald-900">نتائج مطابقة لطلبك</h2></div>
            <div className={GRID}>
              {exactGroups.slice(0, visible).map((group) => (
                <ProjectResultCard key={group.key} group={group} query={q} />
              ))}
            </div>
          </section>
        )}

        {!inventory.loading && altGroups.length > 0 && (
          <section className={exactGroups.length ? "mt-10" : ""}>
            <div className="mb-4 flex items-center gap-2"><SlidersHorizontal className="h-5 w-5 text-amber-700" /><h2 className="text-lg font-extrabold text-amber-900">
              {exactGroups.length ? "بدائل قريبة" : "أقرب بدائل متاحة"}
            </h2></div>
            <div className={GRID}>
              {altGroups.slice(0, Math.max(6, visible - exactGroups.length)).map((group) => (
                <ProjectResultCard key={`alt-${group.key}`} group={group} query={q} />
              ))}
            </div>
          </section>
        )}

        {!inventory.loading && exactGroups.length + altGroups.length > visible && (
          <div className="mt-8 text-center">
            <button
              type="button"
              onClick={() => setVisible((v) => v + 24)}
              className="rounded-full border border-[#d8ccb4] bg-white px-8 py-3 text-sm font-extrabold text-[#5e5139] transition-colors hover:bg-[#f4efe2]"
            >
              اعرض المزيد من النتائج
            </button>
          </div>
        )}

        {brainLinked && !inventory.loading && q && (verifying || inventory.error || results.notice || !units.length) && (
          <p role="status" className="rounded-2xl bg-white p-5 text-center text-sm font-semibold text-[#475466]">
            {verifying ? "بنتأكد من الاختيارات..." : results.notice || inventory.error || "تعذّر التحقق من المخزون دلوقتي."}
          </p>
        )}
        {!brainLinked && !inventory.loading && q && !clarification && !exactGroups.length && !altGroups.length && (
          <div className="rounded-3xl border border-[#dde4ee] bg-white px-6 py-14 text-center">
            <p className="text-base font-extrabold">ملقيناش نتيجة قريبة كفاية</p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#6b7585]">
              ابعتلنا نفس الطلب على واتساب وهنراجع كل الاختيارات المتاحة يدويًا ونرد عليك بأحدث الأسعار.
            </p>
            <button
              type="button"
              onClick={() => openSearchWhatsApp(q)}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#1faa59] px-6 py-3 text-sm font-bold text-white"
            >
              <MessageCircle className="h-4 w-4" /> كمّل على واتساب
            </button>
          </div>
        )}

        {!inventory.loading && !q && (
          <div className="rounded-3xl border border-[#dde4ee] bg-white px-6 py-16 text-center">
            <Search className="mx-auto h-9 w-9 text-[#b47c17]" />
            <p className="mt-4 text-lg font-extrabold">ابدأ بوصف العقار اللي بتدور عليه</p>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#6b7585]">كل ما تكتب تفاصيل أكتر عن المنطقة والميزانية ونوع الوحدة، ترتيب النتائج يبقى أدق.</p>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
