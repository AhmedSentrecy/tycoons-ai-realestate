"use strict";
// Dec 2026: short project names in section headings, photos on the "مشاريع قريبة" cards,
// and a direct answer to "هل هليوبوليس الجديدة مناسبة للسكن أو الاستثمار؟".
const assert = require("assert");
const d = require("./lib/data-pages.cjs");
const u = require("../netlify/functions/_seo-utils.cjs");
let n = 0;
const ok = (cond, msg) => { assert(cond, msg); n++; };

ok(d.shortHeadingName({ slug: "x", name: "كمبوند سوديك ايست هليوبوليس الجديدة من سوديك — SODIC East" }, "هليوبوليس الجديدة") === "سوديك ايست", "SODIC East short name");
ok(d.shortHeadingName({ slug: "x", name: "قرية بيانكي إيليوس الساحل الشمالي في سيدي عبد الرحمن من البروج مصر — Bianchi Ilios" }, "الساحل الشمالي") === "بيانكي إيليوس", "village short name");
ok(d.shortHeadingName({ slug: "x", name: "Talala" }, "هليوبوليس الجديدة") === "Talala", "Latin-only name stays");
ok(d.shortHeadingName({ slug: "bloomfields--tatweer-misr", name: "Bloomfields" }, "مستقبل سيتي") === u.arabicProjectName("bloomfields--tatweer-misr"), "reviewed names stay as written");

const html = d.nearbyProjectsHtml({ slug: "sodic-east--sodic", name: "كمبوند سوديك ايست هليوبوليس الجديدة من سوديك — SODIC East", location: "New Heliopolis" }, [
  { slug: "talala--madinet-masr", name: "Talala", developer: "Madinet Masr", minPrice: 4400000, image: "https://example.com/t.jpg", location: "New Heliopolis" },
  { slug: "al-burouj--imkan-misr", name: "Al Burouj", developer: "Imkan Misr", minPrice: 9000000, image: "", location: "New Heliopolis" },
]);
ok(/مشاريع قريبة من سوديك ايست في هليوبوليس الجديدة/.test(html), "nearby heading uses the short name");
ok((html.match(/<img /g) || []).length === 1, "a card shows the project photo when there is one, none otherwise");
ok(/loading="lazy"/.test(html) && /width="640"/.test(html), "card photos are lazy and sized");
ok(!/SODIC East/.test(html), "no English long name in the nearby block");

const facts = require("fs").readFileSync("netlify/functions/_seo-utils.cjs", "utf8");
ok(/suitability: "مناسبة للسكن لو شغلك/.test(facts), "New Heliopolis has a direct suitability answer");
ok(/\(ar \? areaFacts\.suitability : areaFacts\.suitabilityEn\) \|\| areaFacts\.buyerNote/.test(facts), "other areas keep their buyer note");
// Every reviewed Arabic name (Dec 2026): the Arabic name leads, the Latin one closes the H1, and no two projects share a title.
const reviewed = require("../src/content/project-names-ar.json").projects;
const titles = Object.entries(reviewed).filter(([, entry]) => entry.title).map(([, entry]) => entry.title);
ok(new Set(titles).size === titles.length, "reviewed titles are unique");
ok(Object.values(reviewed).every((entry) => /^[^A-Za-z]*[\u0600-\u06ff]/.test(entry.h1) && / — \S*[A-Za-z0-9]/.test(entry.h1)), "reviewed H1s start in Arabic and end with the Latin name");
const written = require("../content/project-articles.source.json").projects; // a written guide's own title wins over this file
ok(Object.entries(reviewed).every(([slug, entry]) => !entry.title || written[slug] || entry.title.length <= 60), "reviewed titles fit in 60 characters");
for (const [slug, name] of [["element-mall--ue-developments", "إليمنت مول التجمع الخامس"], ["twenty-plus-mall--mainlands-developments", "مول تونتي بلس التجمع الخامس"], ["at-east--al-ahly-sabbour", "كمبوند آت إيست المستقبل سيتي"], ["ri8--erg-developments", "كمبوند رايت العاصمة الإدارية"]]) ok(u.arabicProjectName(slug) === name, `${slug}: ${name}`);
const ivoire = reviewed["ivoire-east--pre-group"];
ok(u.arabicProjectName("ivoire-east--pre-group") === "كمبوند إيفوار إيست القاهرة الجديدة", "Ivoire East headings use the correct spelling only");
ok(ivoire.title.includes("إيفوري إيست") && ivoire.name_note.includes("إيفوري إيست") && ivoire.name_note.includes("كولاج"), "the other spelling and the Collage phase are named once");

console.log(`Short names, nearby photos and area answer: all checks passed (${n}).`);
