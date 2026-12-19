import { sizedImageProps } from "@/lib/images";
import { tr, localeHref, isEnglish } from "@/lib/homeLanguage";
import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { BedDouble, Ruler, KeyRound, MessageCircle, ChevronRight, ChevronLeft } from "lucide-react";
import { projects as defaultProjects } from "@/data/projects";
import type { Project } from "@/data/projects";
import { watchEvidence, evidenceAvailable } from "@/lib/evidenceRefresh";
import { brainLinked } from "@/lib/brainLinked";
import { loadHomepageLaunches } from "@/lib/homepageLaunches";
import DeveloperLogo from "@/components/DeveloperLogo";
import { openProjectWhatsApp } from "@/lib/whatsapp";
import { arabicAreaPath } from "@/lib/areaPaths";
import SeeMore from "@/components/home/SeeMore";

const ease = [0.22, 1, 0.36, 1] as const;



export default function Projects() {
  const scroller = useRef<HTMLDivElement>(null);
  // Projects picked in the admin («أحدث العروض والطروحات العقارية» tab); the built-in list until/unless set.
  const [projects, setProjects] = useState<Project[]>(brainLinked ? [] : defaultProjects);
  useEffect(() => {
    let turn = 0;
    const reload = () => {
      const generation = ++turn;
      if (brainLinked) {
        setProjects([]);
        if (!evidenceAvailable() || document.hidden || navigator.onLine === false) return;
      }
      void loadHomepageLaunches().then(items => {
        if (turn === generation && items.length) setProjects(items);
      }).catch(() => undefined);
    };
    reload();
    const unwatch = watchEvidence(reload);
    const events = brainLinked ? ["focus", "offline", "online"] : [];
    for (const name of events) window.addEventListener(name, reload);
    if (brainLinked) document.addEventListener("visibilitychange", reload);
    return () => {
      turn++;
      unwatch();
      for (const name of events) window.removeEventListener(name, reload);
      document.removeEventListener("visibilitychange", reload);
    };
  }, []);
  if (brainLinked && !projects.length) return null;
  const scrollBy = (dir: number) =>
    scroller.current?.scrollBy({ left: dir * 420, behavior: "smooth" });

  return (
    <section className="relative overflow-hidden bg-[#0a1628] py-16 lg:py-20">
      {/* subtle glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[500px] w-[700px] -translate-x-1/2 rounded-full bg-[#1c3d6b]/30 blur-[140px]" />

      <div className="relative mx-auto max-w-6xl px-5 lg:px-8">
        {/* Heading */}
        <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
          <motion.div
            initial={{ opacity: 0, y: 26 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-80px" }}
            transition={{ duration: 0.8, ease }}
          >
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-red-400/25 bg-red-400/10 px-3.5 py-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-red-400 animate-pulse-dot" />
              <span className="text-xs font-semibold tracking-wide text-red-300">{tr("مباشر")}</span>
            </div>
            <h2 className="text-3xl font-extrabold text-white sm:text-4xl">{brainLinked ? (isEnglish() ? "Selected properties" : "مشروعات مختارة") : tr("أحدث العروض والطروحات العقارية")}</h2>
            <p className="mt-3 max-w-md text-sm font-light leading-relaxed text-white/60">
              {brainLinked
                ? (isEnglish() ? "Each price and its details refer to the same available unit." : "السعر والمواصفات لكل بطاقة يخصّوا نفس الوحدة المتاحة.")
                : tr("أول فرصة لمشاريع لسه نازلة — من المطوّرين مباشرة، قبل السوق كله.")}</p>
            {!brainLinked && !isEnglish() && (
              <a href="/offers-and-launches" className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[#f0bd4f] hover:text-white">
                عرض جميع العروض والطروحات العقارية ←
              </a>
            )}
          </motion.div>

          {/* Scroll controls */}
          <motion.div
            initial={{ opacity: 0 }}
            whileInView={{ opacity: 1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="flex items-center gap-3"
          >
            <span className="hidden text-xs font-light text-white/40 sm:block">
              {tr("اسحب أو استخدم الأسهم")}</span>
            <button
              onClick={() => scrollBy(1)}
              aria-label={tr("السابق")}
              className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-white transition-all hover:border-[#d99a2b] hover:bg-[#d99a2b] hover:text-[#231a0c]"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
            <button
              onClick={() => scrollBy(-1)}
              aria-label={tr("التالي")}
              className="grid h-10 w-10 place-items-center rounded-full border border-white/15 text-white transition-all hover:border-[#d99a2b] hover:bg-[#d99a2b] hover:text-[#231a0c]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          </motion.div>
        </div>
      </div>

      {/* Horizontal scroller */}
      <div
        ref={scroller}
        dir="rtl"
        className="scrollbar-hide relative flex snap-x snap-mandatory gap-5 overflow-x-auto px-5 pb-4 lg:px-[max(2rem,calc((100vw-72rem)/2+2rem))]"
      >
        {projects.map((p, i) => (
          <motion.article
            key={p.id || p.title}
            initial={{ opacity: 0, y: 40 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.75, delay: (i % 3) * 0.1, ease }}
            className="group w-[275px] shrink-0 snap-start overflow-hidden rounded-2xl bg-white/[0.04] ring-1 ring-white/10 transition-all duration-500 hover:-translate-y-1.5 hover:bg-white/[0.07] hover:ring-[#f0bd4f]/35 sm:w-[310px]"
          >
            {/* Image */}
            <div className="relative aspect-[16/10] overflow-hidden">
              <img
                {...sizedImageProps(p.image, 320)}
                alt={p.title}
                width={1012}
                height={733}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-110"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
              <span
                className={tr(`absolute right-4 top-4 rounded-full px-3.5 py-1.5 text-xs font-bold shadow-lg ${
                  p.badge === "جديد"
                    ? "bg-[#d99a2b] text-[#231a0c]"
                    : "bg-emerald-500/90 text-white"
                }`)}
              >
                {tr(p.badge)}
              </span>
              {" "}
              <span className="absolute bottom-4 right-4 rounded-full bg-black/45 px-3.5 py-1.5 text-xs text-white/90 backdrop-blur-sm">
                {tr(p.location)}
              </span>
              {" "}
              <DeveloperLogo developer={p.developer} className="absolute left-4 top-4" />
            </div>

            {/* Body */}
            <div className="p-4">
              <div className="text-xs font-medium text-[#f0bd4f]">
                {isEnglish() ? p.typeEn || tr(p.type) : p.type} · {p.developer}
              </div>
              <h3 className="mt-2 text-[17px] font-bold leading-snug text-white">{p.title}</h3>

              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-xs text-white/50">{tr("يبدأ من")}</span>{" "}
                <span className="text-lg font-extrabold text-[#f8dfa6]">{tr(p.price)}</span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-center">
                {[
                  { icon: BedDouble, v: p.beds, l: tr("غرف") },
                  { icon: Ruler, v: p.area, l: tr("المساحة") },
                  { icon: KeyRound, v: tr(p.delivery), l: tr("الاستلام") },
                ].map(({ icon: Icon, v, l }) => (
                  <div key={l}>
                    <Icon className="mx-auto h-4 w-4 text-[#d99a2b]/80" />
                    <div className="mt-1.5 text-[13px] font-semibold text-white/90">{tr(v)}</div>
                    <div className="text-[10px] text-white/45">{l}</div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex gap-2">
                <a
                  href={p.projectSlug ? `${isEnglish() ? '/en' : ''}/projects/${p.projectSlug}` : localeHref(arabicAreaPath(p.regionSlug))}
                  className="flex flex-1 items-center justify-center rounded-full border border-white/20 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-white/10"
                >
                  {tr("تفاصيل المشروع")}</a>
                <button
                  type="button"
                  onClick={() => openProjectWhatsApp(p)}
                  className="grid w-11 place-items-center rounded-full bg-[#1faa59] text-white transition-transform hover:scale-105"
                  aria-label={tr("واتساب")}
                >
                  <MessageCircle className="h-4 w-4" />
                </button>
              </div>
            </div>
          </motion.article>
        ))}
      </div>
      <div className="px-5">
        <SeeMore href={localeHref("/ar/")} label={tr("المزيد من المشاريع")} tone="dark" />
      </div>
    </section>
  );
}
