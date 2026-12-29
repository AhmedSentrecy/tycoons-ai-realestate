"use strict";

// Builds public/reports/mostakbal-city-map-2026-{ar,en}.pdf from the same plots the area page shows
// (netlify/functions/_area-layout.cjs). Run it again after any change to PLOTS or UNNUMBERED:
//   node scripts/build-mostakbal-map-pdf.cjs            (needs Google Chrome)
// No prices in the file: they change, the page has the live ones. The road sketch is ours, not to
// scale, and says so; MIDAR's own map image is never copied.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { PLOTS, UNNUMBERED } = require("../netlify/functions/_area-layout.cjs");

const root = path.join(__dirname, "..");
const out = path.join(root, "public", "reports");
const stamp = () => crypto.createHash("sha256").update(JSON.stringify([PLOTS, UNNUMBERED])).digest("hex").slice(0, 16);
const esc = (value) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const font = (file) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(root, "public", "fonts", file)).toString("base64")}) format("woff2")`;

const T = {
  ar: {
    dir: "rtl", title: "دليل خريطة المستقبل سيتي بالمشاريع 2026", sub: "الـ24 قطعة المرقّمة على خريطة مدار، ومشروع كل قطعة ومطورها",
    facts: [["المساحة", "حوالي 5,200 فدان"], ["المطور الرئيسي", "مدار"], ["المكان", "طريق السويس، ك 46 لـ 51"]],
    sketch: "الطرق اللي حوالين المدينة", scale: "رسم توضيحي للاتجاهات، مش بمقياس رسم ومش الماستر بلان الرسمي",
    north: "شمال", city: "المستقبل سيتي", suez: "طريق القاهرة السويس", middle: "الدائري الأوسطي", regional: "الدائري الإقليمي", amal: "محور الأمل",
    shorouk: "مدينتي والشروق", cairo: "القاهرة الجديدة", capital: "العاصمة الإدارية",
    key: "مفتاح الخريطة: رقم القطعة والمشروع والمطور", no: "رقم", project: "المشروع", dev: "المطور",
    more: "مشاريع معروفة مالهاش رقم على الخريطة",
    phases: "مراحل المدينة", phaseRows: [["المرحلة الأولى", "1,435 فدان"], ["المرحلة التالتة", "1,548 فدان"], ["المرحلة الرابعة", "1,806 فدان"]],
    how: "إزاي تستخدم الدليل", steps: ["اعرف رقم مشروعك من الجدول.", "افتح الماستر بلان الرسمي ودوّر على نفس الرقم.", "بص على أقرب مدخل ليه: طريق السويس ولا الدائري الأوسطي.", "اسأل عن المسافة لأقرب خدمة شغالة فعلًا، مش اللي هتتبني."],
    note: "المشروع الواحد ممكن ياخد أكتر من قطعة. وحدود كل مشروع بتتأكد من الماستر بلان الرسمي للمطور. الأرقام من طبعة 2026 لبروشور مدار.",
    live: "الأسعار المحدثة", url: "tycoons-inv.com/ar/areas/mostakbal-city",
  },
  en: {
    dir: "ltr", title: "Mostakbal City map key 2026", sub: "The 24 numbered plots on MIDAR's map, with each project and developer",
    facts: [["Area", "About 5,200 feddan"], ["Master developer", "MIDAR"], ["Location", "Suez Road, km 46 to 51"]],
    sketch: "Roads around the city", scale: "A sketch of directions, not to scale and not the official master plan",
    north: "North", city: "Mostakbal City", suez: "Cairo–Suez Road", middle: "Middle Ring Road", regional: "Regional Ring Road", amal: "Al-Amal Axis",
    shorouk: "Madinaty and El Shorouk", cairo: "New Cairo", capital: "New Capital",
    key: "Map key: plot number, project and developer", no: "No.", project: "Project", dev: "Developer",
    more: "Well-known projects without a number on the map",
    phases: "City phases", phaseRows: [["Phase one", "1,435 feddan"], ["Phase three", "1,548 feddan"], ["Phase four", "1,806 feddan"]],
    how: "How to use this key", steps: ["Find your project's number in the table.", "Open the official master plan and look for the same number.", "Check its nearest entrance: Suez Road or the Middle Ring Road.", "Ask how far the nearest open service is, not the planned one."],
    note: "One project can cover several plots. Confirm each project's boundaries on the developer's official master plan. Numbers follow MIDAR's 2026 brochure.",
    live: "Updated prices", url: "tycoons-inv.com/en/areas/mostakbal-city",
  },
};

const sketch = (t) => `<svg viewBox="0 0 640 300" role="img"><rect width="640" height="300" rx="14" fill="#f6f1e6"/>
<rect x="170" y="78" width="300" height="150" rx="16" fill="#1c4a3a"/><text x="320" y="162" class="c">${esc(t.city)}</text>
<path d="M20 58H620" class="r"/><path d="M140 30V270" class="r"/><path d="M500 30V270" class="r"/><path d="M90 248H550" class="r"/>
<g class="l"><text x="320" y="51">${esc(t.suez)}</text><text x="320" y="268">${esc(t.amal)}</text><text transform="translate(122 153) rotate(-90)">${esc(t.middle)}</text><text transform="translate(524 153) rotate(-90)">${esc(t.regional)}</text></g>
<g class="p"><text x="320" y="24">${esc(t.shorouk)}</text><text x="58" y="170">${esc(t.cairo)}</text><text x="578" y="225">${esc(t.capital)}</text></g>
<g transform="translate(600 88)"><path d="M0 26V0M-6 9L0 0L6 9" stroke="#1c4a3a" stroke-width="2.5" fill="none"/><text y="42" class="n">${esc(t.north)}</text></g></svg>`;

function pageHtml(lang) {
  const t = T[lang];
  const ar = lang === "ar";
  const row = ([number, nameAr, nameEn, devAr, devEn]) => `<tr><td class="n">${number}</td><td><b>${esc(ar ? nameAr : nameEn)}</b>${ar && nameEn !== "Unnamed plot" ? ` <small dir="ltr">${esc(nameEn)}</small>` : ""}</td><td>${esc((ar ? devAr : devEn) || "—")}</td></tr>`;
  const table = (rows) => `<table><thead><tr><th>${t.no}</th><th>${t.project}</th><th>${t.dev}</th></tr></thead><tbody>${rows.map(row).join("")}</tbody></table>`;
  const foot = `<footer><span>${esc(t.live)}: <a href="https://${t.url}">${t.url}</a></span><span dir="ltr">Tycoons Investments · +20 111 010 0025</span></footer>`;
  return `<!doctype html><html lang="${lang}" dir="${t.dir}"><head><meta charset="utf-8"><title>${esc(t.title)}</title><style>
@font-face{font-family:Alx;src:${font("alexandria-arabic-wght-normal.woff2")};font-weight:100 900;unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF}
@font-face{font-family:Alx;src:${font("alexandria-latin-wght-normal.woff2")};font-weight:100 900;unicode-range:U+0000-00FF,U+2000-206F}
@font-face{font-family:Alx;src:${font("alexandria-latin-ext-wght-normal.woff2")};font-weight:100 900;unicode-range:U+0100-02FF}
@page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;font:11pt/1.55 Alx,sans-serif;color:#17352b;-webkit-print-color-adjust:exact}
.pg{width:210mm;height:296.5mm;padding:14mm 15mm 12mm;display:flex;flex-direction:column;gap:5mm;page-break-after:always;overflow:hidden}.pg:last-child{page-break-after:auto}
h1{font-size:22pt;line-height:1.3;margin:0;font-weight:700}h2{font-size:14pt;margin:0;font-weight:700}p{margin:0}.sub{font-size:12pt;color:#4b6359}
.facts{display:flex;gap:4mm}.facts div{flex:1;border-top:2px solid #c39a4a;padding-top:2mm}.facts small{display:block;color:#4b6359;font-size:10pt}.facts b{font-size:11.5pt}
svg{width:100%;display:block}svg text{font-family:Alx;text-anchor:middle}.c{fill:#fff;font-size:24px;font-weight:700}.r{stroke:#c39a4a;stroke-width:6;fill:none;stroke-linecap:round}.l text{font-size:14px;font-weight:600;fill:#17352b;paint-order:stroke;stroke:#f6f1e6;stroke-width:4px}.p text{font-size:14px;fill:#4b6359}.n{font-size:12px;fill:#17352b}
.scale{font-size:10pt;color:#4b6359;margin-top:1.5mm}.two{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
table{width:100%;border-collapse:collapse;font-size:10.5pt}th{text-align:start;font-weight:600;border-bottom:1.5px solid #17352b;padding:1.2mm 1mm}td{border-bottom:.5px solid #d8d2c2;padding:.95mm 1mm;vertical-align:top}td.n{font-weight:700;color:#96702a;width:10mm;font-size:11pt}td small{color:#4b6359;font-size:9.5pt}
ol{margin:0;padding-inline-start:6mm}li{margin-bottom:1mm}footer{margin-top:auto;border-top:.5px solid #b9b19c;padding-top:2.5mm;display:flex;justify-content:space-between;gap:4mm;font-size:9pt;white-space:nowrap}a{color:#17352b}</style></head><body>
<section class="pg"><header><h1>${esc(t.title)}</h1><p class="sub">${esc(t.sub)}</p></header>
<div class="facts">${t.facts.map(([k, v]) => `<div><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("")}</div>
<div><h2>${esc(t.sketch)}</h2>${sketch(t)}<p class="scale">${esc(t.scale)}</p></div>
<div class="two"><div><h2>${esc(t.how)}</h2><ol>${t.steps.map((step) => `<li>${esc(step)}</li>`).join("")}</ol></div>
<div><h2>${esc(t.phases)}</h2><table><tbody>${t.phaseRows.map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join("")}</tbody></table></div></div>${foot}</section>
<section class="pg"><h2>${esc(t.key)}</h2>${ar ? table(PLOTS) : table(PLOTS)}
<div><h2 style="font-size:12pt">${esc(t.more)}</h2><p style="font-size:10.5pt">${UNNUMBERED.map(([nameAr, nameEn, devAr, devEn]) => `<b>${esc(ar ? nameAr : nameEn)}</b> (${esc(ar ? devAr : devEn)})`).join(ar ? "، " : ", ")}</p></div>
<p class="scale">${esc(t.note)}</p>${foot}</section></body></html>`;
}

if (require.main === module) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mc-map-"));
  for (const lang of ["ar", "en"]) {
    const html = path.join(tmp, `${lang}.html`);
    fs.writeFileSync(html, pageHtml(lang));
    execFileSync(process.env.CHROME || "google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--no-pdf-header-footer", `--user-data-dir=${path.join(tmp, "p")}`, "--virtual-time-budget=4000", `--print-to-pdf=${path.join(out, `mostakbal-city-map-2026-${lang}.pdf`)}`, `file://${html}`], { stdio: "ignore" });
  }
  fs.writeFileSync(path.join(root, "content", "mostakbal-map-pdf.json"), `${JSON.stringify({ note: "Hash of the plots inside the PDFs; scripts/build-mostakbal-map-pdf.cjs rewrites it.", plots: stamp() }, null, 2)}\n`);
  console.log("Built the Mostakbal City map PDFs");
}
module.exports = { stamp };
