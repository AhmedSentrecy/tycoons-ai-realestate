"use strict";

const SECTIONS_HTML = require("../../src/content/english-home-sections.json").html;

const TITLE = "New Cairo, North Coast & New Capital Properties | Prices 2026";
const DESCRIPTION = "Compare 240+ projects in New Cairo, Mostakbal City, the North Coast and Sheikh Zayed: prices per m², payment plans from 5% down and ready units.";
const ENGLISH_CONTENT = `<div id="root"><main>
  <section aria-labelledby="home-title">
    <h1 id="home-title">Tell us what you have in mind. Find the property that fits.</h1>
    <p>${DESCRIPTION} Tycoons helps homebuyers compare Egyptian residential projects by location, developer, unit type, size, finishing, delivery and payment plan instead of relying on an advertised starting price alone.</p>
    <img src="/images/hero.webp" width="1767" height="1080" alt="Explore residential properties in Egypt" style="max-width:100%;height:auto"/>
    <h2>Explore properties by location</h2>
    <p>Start with the neighbourhood or city where you want to live or invest. Each area guide links to relevant projects and developers, along with considerations that matter when comparing homes.</p>
    <nav aria-label="Property areas">
      <a href="/en/areas/new-cairo">New Cairo projects</a> ·
      <a href="/en/areas/mostakbal-city">Mostakbal City projects and map</a> ·
      <a href="/en/areas/north-coast">North Coast chalets and villas</a> ·
      <a href="/en/areas/sheikh-zayed">Sheikh Zayed projects</a> ·
      <a href="/en/areas/ain-sokhna">Ain Sokhna projects</a> ·
      <a href="/en/areas/new-capital">New Capital projects</a>
    </nav>
    <h2>Explore projects by developer</h2>
    <p>Check the available projects from a specific developer and compare the published unit details. Developer reputation is one factor, but delivery history, contract terms and the individual project also matter.</p>
    <nav aria-label="Popular property developers">
      <a href="/en/developers/mountain-view">Mountain View</a> ·
      <a href="/en/developers/sodic">SODIC</a> ·
      <a href="/en/developers/palm-hills-developments">Palm Hills</a> ·
      <a href="/en/developers/la-vista-developments">La Vista</a> ·
      <a href="/en/developers/hyde-park-developments">Hyde Park</a> ·
      <a href="/en/developers/ora-developers">Ora</a> ·
      <a href="/en/developers/madinet-masr">Madinet Masr</a> ·
      <a href="/en/directory/">Full project directory</a>
    </nav>
    ${SECTIONS_HTML}
  </section>
</main></div>`;

module.exports = function englishHome(shell) {
  const { linked } = require("./linked-shell.cjs");
  const description = linked() ? "Explore homes in Egypt and compare verified property details." : DESCRIPTION;
  const title = linked() ? "Property search in Egypt | Tycoons Investments" : TITLE;
  const content = linked() ? ENGLISH_CONTENT.replace(DESCRIPTION, description).replace(SECTIONS_HTML, "") : ENGLISH_CONTENT;
  return shell
    .replace('<html lang="ar" dir="rtl">', '<html lang="en" dir="ltr">')
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta\s+(?:name|property)="(?:description|og:description|twitter:description)"\s+content=")[^"]*("\s*\/?>)/g, `$1${description}$2`)
    .replace(/(<meta\s+(?:name|property)="(?:og:title|twitter:title)"\s+content=")[^"]*("\s*\/?>)/g, `$1${title}$2`)
    .replace(/(<link rel="canonical" href=")[^"]+/, '$1https://tycoons-inv.com/en/')
    .replace(/(<meta property="og:url" content=")[^"]+/, '$1https://tycoons-inv.com/en/')
    .replace('content="ar_EG"', 'content="en_US"')
    .replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g, (full, json) => JSON.parse(json)["@type"] === "FAQPage" ? "" : full)
    .replace(/<div id="root">[\s\S]*?<\/main>\s*<\/div>/, content);
};
