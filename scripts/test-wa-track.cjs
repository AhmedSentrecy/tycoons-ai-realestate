"use strict";

// Runs public/wa-track.js in a tiny fake browser and checks what it does to WhatsApp clicks.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "public", "wa-track.js"), "utf8");

function element({ tag = "a", href = "", text = "", attrs = {}, parent = null, fixed = false } = {}) {
  const node = {
    tagName: tag.toUpperCase(),
    href,
    textContent: text,
    title: "",
    parentElement: parent,
    fixed,
    getAttribute: (name) => (name in attrs ? attrs[name] : null),
    closest(selector) {
      for (let current = node; current; current = current.parentElement) {
        if (selector === "a[href]" && current.tagName === "A" && current.href) return current;
        if (selector === "[data-wa-source]" && current.getAttribute("data-wa-source")) return current;
        if (selector === "header, nav" && ["HEADER", "NAV"].includes(current.tagName)) return current;
        if (selector === "footer" && current.tagName === "FOOTER") return current;
      }
      return null;
    },
  };
  return node;
}

function browser({ pathname = "/projects/sodic-east--sodic", search = "", referrer = "", lang = "ar", h1 = "SODIC East", lead = null, queued = null, answer = null } = {}) {
  const requests = [];
  const opened = [];
  const store = new Map();
  const local = new Map();
  if (lead) local.set("tycoons_lead", JSON.stringify(lead));
  if (queued) local.set("tycoons_lead_queue", JSON.stringify(queued));
  let clickListener = null;
  let back = null;
  const body = element({ tag: "body" });
  const window = {
    addEventListener() {},
    open: (url) => { opened.push(url); return null; },
  };
  const context = {
    window,
    location: { pathname, search, origin: "https://tycoons-inv.com", hostname: "tycoons-inv.com" },
    document: {
      referrer,
      body,
      visibilityState: "visible",
      documentElement: { lang },
      activeElement: null,
      addEventListener: (type, listener, capture) => { if (type === "click" && capture) clickListener = listener; if (type === "visibilitychange") back = listener; },
      querySelector: (selector) => (selector === "h1" && h1 ? { textContent: h1 } : null),
    },
    navigator: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Mobile" },
    sessionStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)) },
    localStorage: { getItem: (key) => local.get(key) ?? null, setItem: (key, value) => local.set(key, String(value)) },
    getComputedStyle: (node) => ({ position: node.fixed ? "fixed" : "static" }),
    fetch: (url, options) => { requests.push({ url, options, row: JSON.parse(options.body) }); return answer && /website-lead/.test(url) ? answer() : Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) }); },
    URL,
    URLSearchParams,
    Date,
    Math,
    JSON,
    String,
    Array,
    Promise,
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(source, context);
  return {
    requests,
    opened,
    local,
    comeBack() { back(); },
    window,
    document: context.document,
    body,
    click(target) {
      clickListener({ target });
      return target;
    },
  };
}

// 1. A plain WhatsApp link on a project page: code added to the message, click recorded.
{
  const page = browser({ search: "?utm_source=facebook&utm_campaign=sodic_east", referrer: "https://l.facebook.com/" });
  const link = page.click(element({ href: "https://wa.me/201110100025", text: " كلمنا واتساب ", parent: page.body }));
  const url = new URL(link.href);
  assert.match(url.searchParams.get("text"), /^كود الطلب: T-[A-Z2-9]{5}$/);
  assert.equal(page.requests.length, 1);
  const { url: endpoint, options, row } = page.requests[0];
  assert.equal(endpoint, "https://coqnjymekrkoausiiytm.supabase.co/rest/v1/whatsapp_clicks");
  assert.equal(options.keepalive, true);
  assert.equal(options.headers.Prefer, "return=minimal");
  assert.equal(row.tracking_id, url.searchParams.get("text").replace("كود الطلب: ", ""));
  assert.equal(row.source, "page");
  assert.equal(row.button_label, "كلمنا واتساب");
  assert.equal(row.page_path, "/projects/sodic-east--sodic");
  assert.equal(row.project_slug, "sodic-east--sodic");
  assert.equal(row.project_name, "SODIC East");
  assert.equal(row.traffic_source, "facebook");
  assert.equal(row.utm_campaign, "sodic_east");
  assert.equal(row.referrer, "l.facebook.com");
  assert.equal(row.device, "mobile");
}

// 2. A link whose message already carries a code keeps it (no second code).
{
  const page = browser({ referrer: "https://www.google.com/" });
  const message = "Hello\nTracking ID: wa_abc123_xyz";
  const href = `https://wa.me/201110100025?text=${encodeURIComponent(message)}`;
  const link = page.click(element({ href, text: "اطلب آخر الأسعار", parent: page.body }));
  assert.equal(link.href, href, "an existing code must not be duplicated");
  assert.equal(page.requests[0].row.tracking_id, "wa_abc123_xyz");
  assert.equal(page.requests[0].row.traffic_source, "google");
}

// 3. Placement: header, footer, floating, explicit data-wa-source.
{
  const page = browser();
  const header = element({ tag: "header", parent: page.body });
  page.click(element({ href: "https://wa.me/201110100025", text: "واتساب", parent: header }));
  const footer = element({ tag: "footer", parent: page.body });
  page.click(element({ href: "https://wa.me/201110100025?text=a", text: "تواصل معنا", parent: footer }));
  const floating = element({ tag: "div", parent: page.body, fixed: true });
  page.click(element({ href: "https://wa.me/201110100025?text=b", parent: floating }));
  const tagged = element({ tag: "div", parent: page.body, attrs: { "data-wa-source": "unit_card" } });
  page.click(element({ href: "https://wa.me/201110100025?text=c", parent: tagged }));
  assert.deepEqual(page.requests.map((request) => request.row.source), ["header", "footer", "floating", "unit_card"]);
}

// 4. Non-WhatsApp links are ignored.
{
  const page = browser();
  const link = page.click(element({ href: "https://tycoons-inv.com/ar/areas/new-cairo", parent: page.body }));
  assert.equal(link.href, "https://tycoons-inv.com/ar/areas/new-cairo");
  assert.equal(page.requests.length, 0);
}

// 5. Internal tools (sales war room, admin) are never touched.
for (const pathname of ["/sales-war-room/lead/12", "/admin", "/media-admin/x"]) {
  const page = browser({ pathname });
  const href = "https://wa.me/201000000000?text=hello";
  const link = page.click(element({ href, parent: page.body }));
  assert.equal(link.href, href, `${pathname} must keep its WhatsApp link unchanged`);
  assert.equal(page.requests.length, 0, `${pathname} must not be tracked`);
}

// 6. Buttons that call window.open (React app) are tracked and get the code too.
{
  const page = browser({ pathname: "/en/projects/eastvale--sodic", lang: "en", h1: "Eastvale" });
  page.document.activeElement = element({ tag: "button", text: "Ask about payment plan", parent: page.body });
  page.window.open("https://wa.me/201110100025?text=Hi", "_blank", "noopener,noreferrer");
  assert.equal(page.opened.length, 1);
  assert.match(new URL(page.opened[0]).searchParams.get("text"), /^Hi\n\nRef: T-[A-Z2-9]{5}$/);
  assert.equal(page.requests[0].row.button_label, "Ask about payment plan");
  assert.equal(page.requests[0].row.project_slug, "eastvale--sodic");
  assert.equal(page.requests[0].row.traffic_source, "direct");
  assert.equal(page.requests[0].row.lang, "en");
}

// 7. A double click on the same link is recorded once.
{
  const page = browser();
  const link = element({ href: "https://wa.me/201110100025", parent: page.body });
  page.click(link);
  page.click(link);
  assert.equal(page.requests.length, 1);
}

// 8. Every value respects the database size limits.
{
  const page = browser({ h1: "x".repeat(500) });
  page.click(element({ href: `https://wa.me/201110100025?text=${"y".repeat(3000)}`, text: "z".repeat(400), parent: page.body }));
  const row = page.requests[0].row;
  assert.ok(row.button_label.length <= 120 && row.project_name.length <= 160 && row.whatsapp_url.length <= 1500);
}

// 9. When Google Analytics is on the page, the click is also sent as a GA4 lead.
{
  const page = browser();
  const events = [];
  page.window.gtag = (...args) => events.push(args);
  page.click(element({ href: "https://wa.me/201110100025", parent: page.body }));
  assert.equal(events.length, 1);
  assert.equal(events[0][0], "event");
  assert.equal(events[0][1], "generate_lead");
  assert.equal(events[0][2].method, "whatsapp");
  assert.equal(events[0][2].lead_ref, page.requests[0].row.tracking_id);
  assert.equal(events[0][2].project, "SODIC East");
}

// 10. GA4 (public/ga4.js) is loaded by the SPA shell and the server-rendered pages, runs on
// public pages only, and the server pages' CSP allows it (inline scripts would be blocked).
{
  const shell = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const { GA4_TAG, CACHE_HEADERS } = require("../netlify/functions/_seo-utils.cjs");
  assert.match(shell, /<script src="\/wa-track\.js" defer><\/script>/);
  assert.match(shell, /<script src="\/ga4\.js" defer><\/script>/, "index.html must load /ga4.js without blocking the first paint");
  assert.equal(GA4_TAG, '<script src="/ga4.js" defer></script>', "SSR pages must load /ga4.js (deferred), not an inline script");
  const ssr = require("../netlify/functions/seo-page.cjs");
  assert.ok(ssr);

  const csp = Object.fromEntries(CACHE_HEADERS["content-security-policy"].split(";").map((part) => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
  assert.ok(csp["script-src"].includes("'self'"), "CSP must allow /ga4.js and /wa-track.js");
  assert.ok(csp["script-src"].includes("https://www.googletagmanager.com"), "CSP must allow the gtag.js loader");
  assert.ok(!csp["script-src"].includes("'unsafe-inline'"), "inline scripts stay blocked");
  for (const host of ["https://*.google-analytics.com", "https://*.analytics.google.com", "https://coqnjymekrkoausiiytm.supabase.co"]) {
    assert.ok(csp["connect-src"].includes(host), `CSP connect-src must allow ${host}`);
  }

  const code = fs.readFileSync(path.join(__dirname, "..", "public", "ga4.js"), "utf8");
  for (const [pathname, expected] of [["/projects/sodic-east--sodic", true], ["/ar/areas/new-cairo", true], ["/", true], ["/admin", false], ["/sales-war-room/lead/1", false], ["/media-admin", false]]) {
    const appended = [];
    const sandbox = {
      location: { pathname },
      window: {},
      document: { createElement: () => ({}), head: { appendChild: (node) => appended.push(node) } },
      Date,
    };
    vm.runInNewContext(code, sandbox);
    assert.equal(typeof sandbox.window.gtag === "function", expected, pathname);
    assert.equal(appended.length, expected ? 1 : 0, pathname);
    if (expected) {
      assert.equal(appended[0].src, "https://www.googletagmanager.com/gtag/js?id=G-2DC6V5L3XM");
      assert.deepEqual([...sandbox.window.dataLayer[1]], ["config", "G-2DC6V5L3XM"]);
    }
  }
}

// 11. A visitor who already left name + mobile: no form, the name goes into the WhatsApp message.
{
  const page = browser({ lead: { name: "Mona Adel", phone: "01012345678", at: Date.now() } });
  const link = page.click(element({ href: "https://wa.me/201110100025?text=%D8%A3%D9%87%D9%84%D8%A7", text: "واتساب", parent: page.body }));
  const text = new URL(link.href).searchParams.get("text");
  assert.match(text, /^الاسم: Mona Adel\n/, "the saved name leads the WhatsApp message");
  assert.match(text, /كود الطلب: T-[A-Z0-9]{5}$/, "the reference code is still added");
  assert.equal(page.requests.filter((r) => /whatsapp_clicks/.test(r.url)).length, 1, "the click is still recorded");
}

// 12. An old saved lead (over 60 days) and a page without a DOM: WhatsApp still opens as before.
{
  const page = browser({ lead: { name: "Old", phone: "01012345678", at: Date.now() - 61 * 86400000 } });
  const link = page.click(element({ href: "https://wa.me/201110100025", text: "واتساب", parent: page.body }));
  assert.ok(!/الاسم:/.test(new URL(link.href).searchParams.get("text") || ""), "an expired lead adds no name");
  assert.match(link.href, /T-[A-Z0-9]{5}/, "the click falls back to the normal tracked link");
}

// 13. The lead form posts to the website-lead edge function, never to 8X CRM directly from the browser.
{
  assert.match(source, /functions\/v1\/website-lead/);
  assert.doesNotMatch(source, /8xcrm/i, "the CRM endpoint and token stay on the server");
}

// 14-17: a lead leaves the browser only when the server has it (1 Jan 2027).
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const waiting = (page) => JSON.parse(page.local.get("tycoons_lead_queue") || "[]");
const leads = (page) => page.requests.filter((r) => /website-lead/.test(r.url));
const held = (at = Date.now()) => [{ at, payload: { name: "Mona", phone: "01012345678", tracking_id: "T-AAAAA" } }];
(async () => {
  // 14. A lead that never got through is sent again on the next page, then forgotten.
  {
    const page = browser({ queued: held() });
    assert.equal(leads(page).length, 1);
    assert.equal(leads(page)[0].row.tracking_id, "T-AAAAA");
    await settle();
    assert.deepEqual(waiting(page), []);
  }
  // 15. Server down, no network, or "could not store": it stays. A number that can never be taken, or a week old: it goes.
  for (const answer of [() => Promise.reject(new Error("offline")), () => Promise.resolve({ ok: false, json: () => Promise.resolve({ error: "store_failed" }) }), () => Promise.resolve({ ok: false, json: () => Promise.reject(new Error("html")) })]) {
    const page = browser({ queued: held(), answer });
    await settle();
    assert.equal(waiting(page).length, 1, "still waiting");
  }
  {
    const page = browser({ queued: held(), answer: () => Promise.resolve({ ok: false, json: () => Promise.resolve({ error: "invalid_phone" }) }) });
    await settle();
    assert.equal(waiting(page).length, 0);
    assert.equal(leads(browser({ queued: held(Date.now() - 8 * 86400000) })).length, 0);
  }
  // 16. A visitor we know asks about another project: sent once for each project, with no form.
  {
    const page = browser({ lead: { name: "Mona Adel", phone: "01012345678", at: Date.now() } });
    page.click(element({ href: "https://wa.me/201110100025?text=a", parent: page.body }));
    page.click(element({ href: "https://wa.me/201110100025?text=b", parent: page.body }));
    assert.equal(leads(page).length, 1);
    assert.deepEqual([leads(page)[0].row.phone, leads(page)[0].row.project_slug], ["01012345678", "sodic-east--sodic"]);
    await settle();
    assert.deepEqual(waiting(page), []);
  }
  // 16b. The same menu link on the next project (its href already has a code) is a second request, and one confirmation does not remove the other.
  {
    const two = [{ at: Date.now(), payload: { phone: "1", tracking_id: "T-MENU2", page_path: "/projects/a" } }, { at: Date.now(), payload: { phone: "1", tracking_id: "T-MENU2", page_path: "/projects/b" } }];
    let n = 0;
    const page = browser({ queued: two, answer: () => (n++ ? Promise.reject(new Error("offline")) : Promise.resolve({ ok: true })) });
    await settle();
    assert.deepEqual(waiting(page).map((item) => item.payload.page_path), ["/projects/b"]);
    // Just tried: another tab or a quick reload does not send it twice.
    assert.equal(leads(browser({ queued: waiting(page) })).length, 0);
  }
  // 16c. Back from WhatsApp to the same page (no page load): a lead that failed a while ago is sent again.
  {
    const page = browser({ queued: held(), answer: () => Promise.reject(new Error("offline")) });
    await settle();
    const late = waiting(page).map((item) => ({ ...item, tried: Date.now() - 30000 }));
    page.local.set("tycoons_lead_queue", JSON.stringify(late));
    page.comeBack();
    assert.equal(leads(page).length, 2);
    page.comeBack();
    assert.equal(leads(page).length, 2, "not twice in 20 seconds");
  }
  // 17. Nothing is sent from the internal tools, and a broken storage never stops the click.
  {
    assert.equal(leads(browser({ pathname: "/admin", queued: held() })).length, 0);
    const page = browser();
    page.local.set("tycoons_lead_queue", "not json");
    const link = page.click(element({ href: "https://wa.me/201110100025", parent: page.body }));
    assert.match(link.href, /T-[A-Z0-9]{5}/);
  }
  console.log("WhatsApp click tracking validation passed (17 scenarios).");
})().catch((error) => { console.error(error); process.exit(1); });
