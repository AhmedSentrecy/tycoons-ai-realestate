"use strict";
// Stored HTML cannot attest prices, forecasts, sales terms or office details.
// Leave canonical links, the root mount and navigation in place.
const { linked } = require("../../netlify/lib/brain/enabled.cjs");
function homeShell(html) {
  if (!linked()) return html;
  return html
    .replace(/(<meta\s+(?:name|property)="(?:description|og:description|twitter:description)"\s+content=")[^"]*(")/gi,
      "$1ابحث عن عقارك في مصر وقارن تفاصيل الوحدات بعد التحقق من بياناتها.$2")
    .replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (full, json) => {
      const entry = JSON.parse(json);
      if (entry["@type"] === "FAQPage") return "";
      if (entry["@id"] !== "https://tycoons-inv.com/#organization") return full;
      for (const field of ["address", "telephone", "contactPoint"]) delete entry[field];
      return '<script type="application/ld+json">' + JSON.stringify(entry) + '</script>';
    });
}
module.exports = { homeShell, linked };
