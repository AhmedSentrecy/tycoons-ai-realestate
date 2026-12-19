"use strict";

// Photos and captions only. Live commercial terms are read in the unit
// selector using the same MCP selection as the voice and staff channels.
const { sizedImage } = require("./_images.cjs");

let CONFIG = {};
try { CONFIG = require("../../content/project-showcase.json").projects || {}; } catch { CONFIG = {}; }


function esc(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function showcaseConfig(slug) {
  const config = CONFIG[String(slug || "").trim()];
  return config && typeof config === "object" ? config : null;
}

// The card and hydrated page share one strict payment parser.
const { exactUnitPlan } = require("./_unit-financing.cjs");
function unitPlan(unit) {
  return exactUnitPlan(unit?.down_payment_text, unit?.installments_text);
}

const TEXT = {
  ar: { dir: "rtl", walkTitle: "جولة جوه {name}", walkCount: "{count} صور من المشروع.", of: "من", photo: "صورة {index}" },
  en: { dir: "ltr", walkTitle: "A walk through {name}", walkCount: "{count} photos of the project.", of: "of", photo: "Photo {index}" },
};
function fill(template, values) { return String(template).replace(/\{(\w+)\}/g, (_, key) => (key in values ? String(values[key]) : `{${key}}`)); }
const STYLE = `<style>
.tsc{--tsc-night:#050c18;--tsc-deep:#08162a;--tsc-line:rgba(255,255,255,.12);--tsc-soft:#c3cfdf;--tsc-gold:#f0bd4f;background:var(--tsc-night);color:#eef2f7;line-height:1.75}
.tsc *{box-sizing:border-box}
.tsc h2,.tsc h3,.tsc p{margin:0}
.tsc h2,.tsc h3{color:#fff}
.tsc-n{direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums}
.tsc-wrap{width:min(1120px,100%);margin:0 auto;padding-inline:clamp(18px,5vw,56px)}
.tsc-eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:var(--tsc-gold)}
.tsc-eyebrow::before{content:"";width:22px;height:1px;background:var(--tsc-gold)}
.tsc .tsc-h{font-size:clamp(24px,4.6vw,38px);font-weight:800;line-height:1.3;margin-block:10px 8px}
.tsc-sub{color:var(--tsc-soft);max-width:62ch}
.tsc-sec{padding-block:clamp(44px,7vw,80px)}
.tsc-facts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding-block:26px 0}
.tsc-fact{padding:14px 14px 12px;border:1px solid var(--tsc-line);border-radius:16px;background:var(--tsc-deep)}
.tsc-fact b{display:block;font-size:clamp(20px,4.4vw,30px);font-weight:800;line-height:1.2;color:#fff}
.tsc-fact>span{display:block;font-size:12.5px;color:var(--tsc-soft)}
.tsc-walk{position:relative}
.tsc-world{display:flex;gap:14px;overflow-x:auto;padding:22px clamp(18px,5vw,56px) 8px;scroll-snap-type:x mandatory}
.tsc-shot{position:relative;flex:0 0 min(78vw,520px);aspect-ratio:16/10.5;margin:0;border-radius:22px;overflow:hidden;background:var(--tsc-deep);scroll-snap-align:center}
.tsc-shot img{display:block;width:100%;height:100%;object-fit:cover}
.tsc-shot figcaption{position:absolute;inset:auto 0 0 0;padding:34px 18px 14px;background:linear-gradient(to top,rgba(6,15,28,.92),transparent);font-weight:700;font-size:15px}
.tsc-shot figcaption small{display:block;font-weight:400;color:var(--tsc-soft);font-size:12.5px}
.tsc-walk-title{padding:26px clamp(18px,5vw,56px) 0}
.tsc-bar{display:none}
@media (prefers-reduced-motion:no-preference){
.tsc-walk{height:calc(100svh * var(--tsc-screens,4))}
.tsc-walk .tsc-stage{position:sticky;top:0;height:100svh;overflow:hidden;perspective:1100px;perspective-origin:50% 48%;background:radial-gradient(120% 90% at 50% 40%,#0e2240 0%,var(--tsc-night) 70%)}
.tsc-walk .tsc-world{position:absolute;inset:0;display:block;overflow:visible;padding:0;transform-style:preserve-3d}
.tsc-walk .tsc-shot{--tsc-sw:min(82vw,820px,calc(100svh * .86));position:absolute;top:48%;left:50%;width:var(--tsc-sw);margin:calc(var(--tsc-sw) * -.33) 0 0 calc(var(--tsc-sw) * -.5);box-shadow:0 40px 90px -30px rgba(0,0,0,.85);will-change:transform,opacity;backface-visibility:hidden;opacity:0}
.tsc-walk .tsc-shot:first-child{opacity:1}
.tsc-walk .tsc-walk-title{position:absolute;inset:auto 0 0 0;z-index:5;padding:40px clamp(18px,5vw,56px) 96px;pointer-events:none;background:linear-gradient(to top,var(--tsc-night) 30%,transparent)}
.tsc-walk .tsc-bar{display:block;height:3px;margin-top:12px;border-radius:3px;background:rgba(255,255,255,.12);overflow:hidden}
}
.tsc-bar i{display:block;height:100%;background:var(--tsc-gold);transform-origin:right;transform:scaleX(0)}
.tsc[dir=ltr] .tsc-bar i{transform-origin:left}
.tsc-plans{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:28px}
.tsc-plan{padding:24px 22px;border-radius:22px;border:1px solid var(--tsc-line);background:linear-gradient(160deg,#10264a,#08162a)}
.tsc-plan.is-best{border-color:rgba(240,189,79,.7);background:linear-gradient(160deg,#18305a,#0a1a2e)}
.tsc-tag{display:inline-block;font-size:12px;font-weight:700;padding:3px 12px;border-radius:999px;background:rgba(240,189,79,.16);color:var(--tsc-gold)}
.tsc-plan h3{font-size:19px;line-height:1.4;margin-block:12px 4px}
.tsc-big{font-size:clamp(38px,6vw,54px);font-weight:800;line-height:1.1;color:#fff}
.tsc-big small{font-size:15px;font-weight:600;color:var(--tsc-soft)}
.tsc-plan ul{list-style:none;margin:16px 0 0;padding:0;display:flex;flex-direction:column;gap:8px;font-size:14.5px;color:var(--tsc-soft)}
.tsc-plan li{position:relative;padding-inline-start:18px}
.tsc-plan li::before{content:"";position:absolute;inset-inline-start:0;top:10px;width:7px;height:7px;border-radius:50%;background:var(--tsc-gold)}
.tsc-note{margin-top:16px;font-size:13px;color:var(--tsc-soft)}
.tsc-calc{display:grid;grid-template-columns:1.1fr .9fr;gap:22px;margin-top:26px;align-items:start}
.tsc-pick{display:flex;flex-direction:column;gap:8px}
.tsc-pick label{font-size:14px;font-weight:700}
.tsc-pick select{font:inherit;font-size:15px;padding:13px 14px;border-radius:14px;border:1px solid var(--tsc-line);background:var(--tsc-deep);color:#eef2f7;width:100%}
.tsc-steps{border:1px solid var(--tsc-line);border-radius:20px;overflow:hidden;background:var(--tsc-deep)}
.tsc-step{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:baseline;padding:15px 18px;border-bottom:1px solid var(--tsc-line)}
.tsc-step:last-child{border-bottom:0}
.tsc-step[hidden]{display:none}
.tsc-step span{font-size:14.5px;color:var(--tsc-soft)}
.tsc-step b{font-size:clamp(18px,3.4vw,24px);font-weight:800;color:#fff}
.tsc-step.is-total{background:rgba(240,189,79,.1)}
.tsc-step.is-total b{color:var(--tsc-gold)}
.tsc-btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;margin-top:8px;align-self:flex-start;border-radius:14px;background:#1faa59;color:#fff;font-weight:800;font-size:15px;text-decoration:none}
@media (max-width:860px){.tsc-plans,.tsc-calc{grid-template-columns:1fr}.tsc-fact{padding:12px 10px 10px}}
</style>`;

function showcaseHtml({ slug, images = [], lang = "ar" } = {}) {
  const config = showcaseConfig(slug);
  const en = lang === "en";
  if (!config || (lang !== "ar" && !en)) return "";
  const name = en ? config.name_en || config.en?.name || "" : config.name_ar || "";
  if (!name) return "";
  const t = TEXT[en ? "en" : "ar"];
  const stops = (en ? config.en?.stops : config.walk?.stops) || [];
  const photos = Array.isArray(config.walk?.photos) ? config.walk.photos : [];
  // Without written captions a photo is labelled with the project name only, so no caption can mismatch its photo.
  const shots = photos.map((position, index) => ({ stop: stops[index] || [name, ""], alt: stops[index] ? `${name}: ${stops[index][0]}` : `${name} — ${fill(t.photo, { index: index + 1 })}`, url: images[position] })).filter((shot) => shot.url);
  const walk = shots.length >= 3 ? `<div class="tsc-walk" data-tsc-walk data-of="${esc(t.of)}" style="--tsc-screens:${(shots.length * 0.55 + 1).toFixed(2)}"><div class="tsc-stage">
<div class="tsc-world">${shots.map((shot) => `<figure class="tsc-shot"><img src="${esc(sizedImage(shot.url, 1200))}" srcset="${esc(sizedImage(shot.url, 700))} 700w, ${esc(sizedImage(shot.url, 1200))} 1200w" sizes="(max-width: 700px) 82vw, 820px" alt="${esc(shot.alt)}" width="960" height="630" loading="lazy" decoding="async"><figcaption>${esc(shot.stop[0])}<small>${esc(shot.stop[1] || "")}</small></figcaption></figure>`).join("")}</div>
<div class="tsc-walk-title"><h2 class="tsc-h">${esc(fill(t.walkTitle, { name }))}</h2><p class="tsc-sub" data-tsc-caption>${esc(fill(t.walkCount, { count: shots.length }))}</p><div class="tsc-bar" aria-hidden="true"><i data-tsc-bar></i></div></div>
</div></div>` : "";

  if (!walk) return "";
  return `${STYLE}<div class="tsc" dir="${t.dir}" lang="${en ? "en" : "ar"}" data-showcase>${walk}</div>`;
}

module.exports = { showcaseHtml, showcaseConfig, unitPlan };
