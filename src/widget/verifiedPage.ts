// Server-rendered review pages have no React root. Invalidate them through
// the same evidence stream, cross-tab signal and Cairo clock as search.
import { brainLinked } from "../lib/brainLinked";
import { evidenceAvailable, watchEvidence } from "../lib/evidenceRefresh";

const marker = 'script[src="/widget/verified-page.js"]';
const metadata = 'meta[name="description"],meta[name="robots"],meta[property^="og:"],meta[name^="twitter:"],script[type="application/ld+json"]';

// Some directory headers, statistics and price cards are siblings of
// <main>. Replace the entire evidence-bearing region in a single step.
const region = "[data-tycoons-reviewed]";

function listen(main: HTMLElement) {
  let pending: AbortController | undefined;
  let widget = main.querySelector("[data-tycoons-search]");
  const english = document.documentElement.lang === "en";

  function hold() {
    pending?.abort();
    pending = undefined;
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    status.textContent = english ? "Checking current details…" : "بنتأكد من البيانات الحالية…";
    widget = main.querySelector("[data-tycoons-search]") || widget;
    main.replaceChildren(status);
    document.title = "Tycoons Investments";
    document.head.querySelectorAll(metadata).forEach(node => node.remove());
    return status;
  }

  async function refresh() {
    const message = hold();
    const controller = new AbortController();
    pending = controller;
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      if (!evidenceAvailable()) throw Error();
      const res = await fetch(location.pathname + location.search, {
        cache: "no-store", credentials: "omit", redirect: "error", mode: "same-origin",
        signal: controller.signal, headers: { Accept: "text/html" },
      });
      if (!res.ok || !res.headers.get("Content-Type")?.startsWith("text/html")) throw Error();
      const html = await res.text();
      if (pending !== controller || controller.signal.aborted || !evidenceAvailable()) throw Error();
      const next = new DOMParser().parseFromString(html, "text/html");
      const verified = next.querySelector<HTMLElement>(region);
      if (!verified || !next.head.querySelector(marker) ||
          next.head.querySelector<HTMLLinkElement>("link[rel=canonical]")?.href !==
          document.head.querySelector<HTMLLinkElement>("link[rel=canonical]")?.href) throw Error();
      verified.querySelectorAll("script").forEach(node => node.remove());
      if (widget) verified.querySelector("[data-tycoons-search]")?.replaceWith(widget);
      main.replaceWith(verified);
      main = verified;
      document.title = next.title;
      next.head.querySelectorAll(metadata).forEach(node => document.head.append(node));
    } catch {
      if (pending === controller) message.textContent = english
        ? "Current details could not be verified. Please refresh the page."
        : "تعذّر تأكيد البيانات الحالية. حدّث الصفحة للمحاولة تاني.";
    } finally {
      window.clearTimeout(timeout);
      if (pending === controller) pending = undefined;
    }
  }

  watchEvidence(() => { void refresh(); });
  if (!evidenceAvailable()) hold();
  window.addEventListener("pagehide", hold);
  window.addEventListener("pageshow", event => { if (event.persisted) void refresh(); });
}
const main = document.querySelector<HTMLElement>(region);
if (main && brainLinked && document.head.querySelector(marker)) listen(main);
