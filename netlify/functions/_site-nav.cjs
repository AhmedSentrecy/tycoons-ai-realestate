"use strict";

// One header menu and one footer for every page (server pages, pre-rendered project and unit
// pages, and the React footer). Links live in content/site-nav.json.
// Why (13 Dec 2026 competitor comparison): our templates had 3 to 24 fixed links each and the
// project page had no footer at all; a competitor ChatGPT cites has 30 to 44 on every page.

const NAV = require("../../content/site-nav.json");

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

function headerLinks(lang = "ar") {
  return NAV.header[lang === "en" ? "en" : "ar"].map((link) => [link.label, link.href, link.key]);
}

function footerGroups(lang = "ar") {
  return NAV.footer[lang === "en" ? "en" : "ar"];
}

const FOOTER_CSS = ".sf{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:22px 28px;margin-top:22px}.sf .sft{display:block;margin:0 0 10px;font-size:15px;color:#e8c98f}.sf ul{list-style:none;margin:0;padding:0}.sf li{margin:0 0 7px}.sf a{color:rgba(255,255,255,.78);text-decoration:none;font-size:14px;margin:0}.sf a:hover{color:#fff;text-decoration:underline}@media(max-width:800px){.sf{grid-template-columns:1fr 1fr}}";

// Plain-HTML footer link groups. Group titles are not headings, so the page outline (h1/h2)
// stays the page's own content.
function footerLinksHtml(lang = "ar") {
  const groups = footerGroups(lang);
  return `<nav class="sf" aria-label="${lang === "en" ? "Site links" : "روابط الموقع"}">${groups
    .map((group) => `<div><strong class="sft">${esc(group.title)}</strong><ul>${group.links
      .map((link) => `<li><a href="${esc(link.href)}">${esc(link.label)}</a></li>`)
      .join("")}</ul></div>`)
    .join("")}</nav>`;
}

// Table of contents from the page's own <h2> headings. Headings without an id get one
// (sec-1, sec-2 …). Returns { body, toc }; toc is "" when the page has fewer than 4 sections.
function withToc(body, lang = "ar", { skip = [] } = {}) {
  let index = 0;
  const items = [];
  const out = String(body).replace(/<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/g, (match, attrs = "", inner) => {
    const text = inner.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (!text || skip.some((word) => text.includes(word))) return match;
    const existing = (attrs || "").match(/\sid="([^"]+)"/);
    const id = existing ? existing[1] : `sec-${++index}`;
    items.push([id, text.length > 48 ? `${text.slice(0, 46).trim()}…` : text]);
    return existing ? match : `<h2${attrs || ""} id="${id}">${inner}</h2>`;
  });
  if (items.length < 4) return { body: String(body), toc: "" };
  const toc = `<nav class="toc" aria-label="${lang === "en" ? "On this page" : "في الصفحة دي"}"><strong>${lang === "en" ? "On this page" : "في الصفحة دي"}</strong>${items
    .map(([id, text]) => `<a href="#${esc(id)}">${esc(text)}</a>`)
    .join("")}</nav>`;
  return { body: out, toc };
}

const TOC_CSS = ".toc{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:18px 0 6px;padding:12px 14px;border:1px solid #e7ddc8;border-radius:16px;background:#fff}.toc strong{font-size:13px;color:#8a6630;margin-inline-end:4px}.toc a{font-size:13px;padding:5px 11px;border-radius:999px;background:#f6f1e7;color:#14352a;text-decoration:none}.toc a:hover{background:#ece3d0}h2[id]{scroll-margin-top:84px}";

// Pre-rendered project and unit pages (scripts/lib/data-pages.cjs) sit in the React shell, not in
// renderPage: they get the same menu, breadcrumb and footer as plain HTML with their own styles.
function shellHeaderHtml(lang = "ar", { otherHref = "" } = {}) {
  const ar = lang !== "en";
  const links = headerLinks(lang).map(([label, href]) => `<a href="${esc(href)}">${esc(label)}</a>`).join("");
  const other = otherHref ? `<a href="${esc(otherHref)}" lang="${ar ? "en" : "ar"}" hreflang="${ar ? "en" : "ar"}">${ar ? "English" : "عربي"}</a>` : "";
  return `<header class="tyh"><nav aria-label="${ar ? "القائمة الرئيسية" : "Main menu"}"><a class="tyl" href="${ar ? "/" : "/en/"}">TYCOONS INVESTMENTS</a><span>${links}${other}</span></nav></header>`;
}

function breadcrumbHtml(items, lang = "ar") {
  const list = items.filter((item) => item && item.name);
  return `<nav class="tyb" aria-label="${lang === "en" ? "Breadcrumb" : "مسار الصفحة"}">${list
    .map((item, index) => (index === list.length - 1 || !item.path
      ? `<span${index === list.length - 1 ? ' aria-current="page"' : ""}>${esc(item.name)}</span>`
      : `<a href="${esc(item.path)}">${esc(item.name)}</a>`))
    .join('<span aria-hidden="true"> ‹ </span>')}</nav>`;
}

function shellFooterHtml(lang = "ar") {
  return `<footer class="tyf"><div><strong>Tycoons Investments</strong><p>${lang === "en" ? "Prices and availability are indicative and reconfirmed on request." : "بيانات الأسعار والتوفر استرشادية ويتم تأكيدها وقت الطلب."}</p>${footerLinksHtml(lang)}</div></footer>`;
}

const SHELL_CSS = `.tyh{background:#060f1c;color:#fff;padding:18px 20px}.tyh nav{max-width:80rem;margin:auto;display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;justify-content:space-between}.tyh span{display:flex;flex-wrap:wrap;gap:8px 16px;font-size:14px}.tyh a{color:#fff;text-decoration:none}.tyh .tyl{font-weight:800;letter-spacing:.06em}.tyh span a{color:rgba(255,255,255,.82)}.tyh span a:hover{color:#f0bd4f}.tyb{max-width:80rem;margin:auto;padding:12px 20px;font-size:13px;color:#556070;display:flex;flex-wrap:wrap;gap:4px}.tyb a{color:#0f1724;text-decoration:underline}.tyf{background:#060f1c;color:#fff;padding:36px 20px}.tyf>div{max-width:80rem;margin:auto}.tyf p{color:rgba(255,255,255,.6);font-size:13px}${FOOTER_CSS}${TOC_CSS}`;

module.exports = { NAV, headerLinks, footerGroups, footerLinksHtml, FOOTER_CSS, withToc, TOC_CSS, shellHeaderHtml, breadcrumbHtml, shellFooterHtml, SHELL_CSS };
