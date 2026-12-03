import { tr, isEnglish } from "@/lib/homeLanguage";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { motion } from "framer-motion";
import { Menu, MessageCircle, X } from "lucide-react";

export default function Navbar({ solid = false }: { solid?: boolean }) {
// Same links, order and targets as the server-rendered header (siteHeader in _seo-utils.cjs).
const links = [
  { label: tr("الرئيسية"), to: isEnglish() ? "/en/" : "/", external: true },
  { label: tr("المشاريع"), to: isEnglish() ? "/en/directory/" : "/ar/", external: true },
  ...(isEnglish() ? [] : [{ label: tr("عروض وطروحات"), to: "/offers-and-launches", external: true }]),
  { label: tr("المناطق"), to: isEnglish() ? "/en/directory/#areas" : "/ar/#areas", external: true },
  { label: tr("المطورين"), to: isEnglish() ? "/en/directory/#developers" : "/ar/#developers", external: true },
  { label: tr("الأدلة"), to: isEnglish() ? "/en/guides/" : "/guides/", external: true },
  { label: tr("من نحن"), to: isEnglish() ? "/en/#about" : "/about", external: true },
];

  const { pathname, search } = useLocation();
  const projectPath = pathname.match(/^\/(?:en\/)?projects\/([^/]+)\/?$/);
  const localized = pathname.match(/^\/(?:ar|en)\/(areas|developers|reports)\/(.+)$/);
  const arabicPath = projectPath ? "/projects/" + projectPath[1] : localized ? "/ar/" + localized[1] + "/" + localized[2] + search : "/";
  const englishPath = projectPath ? "/en/projects/" + projectPath[1] : localized ? "/en/" + localized[1] + "/" + localized[2] + search : "/en/";
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(solid || window.scrollY > 60);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [solid]);

  return (
    <motion.header
      initial={{ y: -80, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${
        scrolled ? "glass-light shadow-[0_8px_40px_-12px_rgba(20,30,25,0.25)]" : "bg-transparent"
      }`}
    >
      <div className="mx-auto flex h-[64px] max-w-6xl items-center justify-between px-5 lg:px-8">
        {/* Logo */}
        <a href={isEnglish() ? "/en/" : "/"} className="flex items-center gap-3">
          <span
            className={`grid h-10 w-10 place-items-center rounded-xl transition-colors ${
              scrolled ? "bg-[#0b1b30]" : "glass"
            }`}
          >
            <img
              src="/images/logo-badge-gold.png"
              alt="Tycoons Investments"
              width={256}
              height={256}
              decoding="async"
              className="h-6 w-6 object-contain"
            />
          </span>
          <span className="hidden leading-tight min-[360px]:block">
            <span
              className={`block text-[17px] font-bold tracking-[0.18em] transition-colors ${
                scrolled ? "text-[#0f1724]" : "text-white"
              }`}
            >
              TYCOONS
            </span>
            <span
              className={`block text-[10px] font-light tracking-[0.42em] transition-colors ${
                scrolled ? "text-[#8a7550]" : "text-white/60"
              }`}
            >
              INVESTMENTS
            </span>
          </span>
        </a>

        {/* Links */}
        <nav className="hidden items-center gap-8 lg:flex">
          {links.map((l) =>
            l.external ? (
              <a
                key={l.to}
                href={l.to}
                className={`text-sm font-medium transition-colors hover:text-[#d99a2b] ${
                  scrolled ? "text-[#3b4658]" : "text-white/85"
                }`}
              >
                {l.label}
              </a>
            ) : (
              <Link
                key={l.to}
                to={l.to}
                className={`text-sm font-medium transition-colors hover:text-[#d99a2b] ${
                  scrolled ? "text-[#3b4658]" : "text-white/85"
                }`}
              >
                {l.label}
              </Link>
            )
          )}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div
            aria-label={tr("اختيار اللغة")}
            className={`flex items-center rounded-full p-1 text-[11px] font-semibold transition-colors ${
              scrolled ? "bg-[#e3e9f2] text-[#4a3a1a]" : "glass text-white/90"
            }`}
          >
            <a
              href={arabicPath}
              hrefLang="ar"
              lang="ar"
              aria-current={!isEnglish() ? "page" : undefined}
              className={`rounded-full px-2 py-1 ${scrolled ? "bg-white/75" : "bg-white/15"}`}
            >
              {tr("عربي")}</a>
            <a
              href={englishPath}
              hrefLang="en"
              lang="en"
              aria-label={englishPath === "/en/" ? "English homepage" : "English version"}
              aria-current={isEnglish() ? "page" : undefined}
              className="rounded-full px-2 py-1 transition-colors hover:bg-white/20"
            >
              EN
            </a>
          </div>
          <a
            href="https://wa.me/201110100025"
            target="_blank"
            rel="noreferrer"
            aria-label={tr("تواصل معنا على واتساب")}
            className="flex items-center gap-2 rounded-full bg-[#1faa59] px-3 py-2.5 text-sm font-semibold text-white shadow-[0_10px_30px_-8px_rgba(31,170,89,0.6)] transition-transform hover:scale-[1.04] min-[430px]:px-5"
          >
            <MessageCircle className="h-4 w-4" />
            <span className="hidden min-[430px]:inline">{tr("واتساب")}</span>
          </a>
          {/* Phones and tablets: the same links as desktop, in a menu. */}
          <button
            type="button"
            aria-label={menuOpen ? tr("اقفل القائمة") : tr("القائمة")}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            onClick={() => setMenuOpen((open) => !open)}
            className={`grid h-10 w-10 place-items-center rounded-xl transition-colors lg:hidden ${
              scrolled || menuOpen ? "bg-[#e3e9f2] text-[#0b1b30]" : "glass text-white"
            }`}
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav
          id="mobile-menu"
          aria-label={tr("القائمة")}
          className="mx-4 mb-3 grid gap-1 rounded-2xl bg-white p-2 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.35)] lg:hidden"
        >
          {links.map((l) => (
            <a
              key={l.to}
              href={l.to}
              onClick={() => setMenuOpen(false)}
              className="rounded-xl px-4 py-3 text-[15px] font-semibold text-[#3b4658] hover:bg-[#f1f4f9] hover:text-[#0b1b30]"
            >
              {l.label}
            </a>
          ))}
        </nav>
      )}
    </motion.header>
  );
}
