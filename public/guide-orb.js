// Sitewide page guide: a small golden orb that follows the reader and, each time they stop
// scrolling, says one new thing about the part of the page they are looking at.
// Plain script (no build step), loaded on every page like voice-cta.js.
//
// - In a connected build the server sends the Brain's reviewed project lines.
//   The browser discards the text and its WhatsApp link as a single unit.
// - It never says the same line twice in a visit, even across pages (sessionStorage).
// - The homepage has its own guide (src/components/home/PageGuide.tsx); admin and the Sales
//   War Room never show it.
// - Light on the phone: the orb is drawn only while it moves, never while the page is idle or
//   hidden, and not at all with "reduce motion" switched on.
(function () {
  "use strict";
  if (window.__tycoonsGuideOrb) return;
  window.__tycoonsGuideOrb = true;

  var HIDDEN = /^\/(?:en\/?)?$|^\/(?:admin|sales|war-room|sales-war-room|media-admin|search)(?:[\/.?#]|$)/i;
  var ENDPOINT = "/.netlify/functions/orb-lines?path=";
  var WHATSAPP = "201110100025";
  var SEEN_KEY = "tycoons_orb_seen";
  var CLOSED_KEY = "tycoons_orb_closed";
  var SIZE = 60;

  var TOPIC_RULES = [
    ["offer", /عرض|خصم|offer|discount|promo/i],
    ["payment", /مقدم|قسط|تقسيط|أقساط|دفعة|سداد|down ?payment|instal?ments?|monthly|payment plan/i],
    ["delivery", /استلام|تسليم|delivery|handover|ready to move|جاهز|فوري/i],
    ["price", /سعر|أسعار|جنيه|مليون|price|egp|million/i],
    ["units", /شقة|شقق|فيلا|فيلات|تاون|توين|دوبلكس|شاليه|بنتهاوس|ستوديو|غرف|apartment|villa|townhouse|twin|duplex|chalet|penthouse|studio|bedroom/i],
    ["location", /طريق|دقيقة|دقايق|منطقة|موقع|قريب|المطار|road|minutes|location|near|airport/i],
    ["developer", /مطور|المطور|تأسست|شركة|developer|founded|company/i],
  ];
  // Topics that go well together when the exact one has nothing new left.
  var NEAR = { offer: ["payment", "price"], payment: ["offer", "price"], price: ["offer", "payment", "units"], units: ["price", "delivery"], delivery: ["units", "payment"], location: ["units", "developer"], developer: ["general", "offer"], general: ["developer", "offer"] };

  var TEXT = {
    ar: { next: "قولّي حاجة تانية", close: "اقفل", open: "افتح نصايح الصفحة", wa: "اسأل على واتساب", plans: "شوف أنظمة السداد", typing: "بيكتب" },
    en: { next: "Tell me something else", close: "Close", open: "Open page tips", wa: "Ask on WhatsApp", plans: "See the payment plans", typing: "Typing" },
  };

  function lang() {
    var value = (document.documentElement.getAttribute("lang") || "").toLowerCase();
    if (value.indexOf("en") === 0) return "en";
    return /^\/en(\/|$)/.test(location.pathname) ? "en" : "ar";
  }

  function store(kind, key, value) {
    try {
      var box = kind === "local" ? window.localStorage : window.sessionStorage;
      if (value === undefined) return box.getItem(key);
      box.setItem(key, value);
    } catch (error) {
      return null;
    }
    return null;
  }

  function hash(text) {
    var h = 5381;
    for (var i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  var seen = {};
  try { seen = JSON.parse(store("session", SEEN_KEY) || "{}") || {}; } catch (error) { seen = {}; }
  function markSeen(line) {
    seen[hash(line.text)] = 1;
    store("session", SEEN_KEY, JSON.stringify(seen));
  }

  function topicOf(text) {
    for (var i = 0; i < TOPIC_RULES.length; i++) if (TOPIC_RULES[i][1].test(text)) return TOPIC_RULES[i][0];
    return "general";
  }

  // The topic of the part of the page in the middle of the screen.
  function topicInView() {
    var el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight * 0.45);
    var hops = 0;
    while (el && el !== document.body && hops < 12) {
      if (/^(SECTION|ARTICLE|TABLE|ASIDE)$/.test(el.tagName) || el.hasAttribute("data-showcase") || (el.querySelector && el.querySelector("h2,h3") && el.textContent.length > 120)) break;
      el = el.parentElement;
      hops++;
    }
    if (!el || el === document.body) return "general";
    var heading = el.querySelector && el.querySelector("h2,h3");
    var text = ((heading ? heading.textContent + " " : "") + el.textContent).slice(0, 600);
    if (el.hasAttribute && el.hasAttribute("data-showcase")) return "offer";
    return topicOf(text);
  }

  // ---------- the orb (canvas) ----------
  // Same orb as the homepage guide: its colours follow the sky — gold in the morning, warm at
  // noon, coral at sunset, silver-blue at night.
  function scrollProgress() {
    if (typeof window.__tycoonsSkyProgress === "function") return window.__tycoonsSkyProgress();
    var max = (document.documentElement.scrollHeight || 0) - window.innerHeight;
    var y = window.scrollY || window.pageYOffset || 0;
    return max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
  }
  function palette(sp) {
    if (sp < 0.3) return ["#fff3d1", "#f0bd4f", "#d99a2b"];
    if (sp < 0.62) return ["#fff8e6", "#ffd36b", "#f0a43a"];
    if (sp < 0.8) return ["#ffe0d4", "#ff8a6a", "#ff5a36"];
    return ["#ffffff", "#ffe3a3", "#4f6fd9"];
  }

  var energy = 0;
  var frame = 0;
  var reduce = false;
  try { reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (error) { reduce = false; }

  function Orb(canvas) {
    var ctx = canvas.getContext && canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    canvas.style.width = SIZE + "px";
    canvas.style.height = SIZE + "px";
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var start = Date.now();

    function draw() {
      if (!ctx) return;
      var t = reduce ? 0 : Date.now() - start;
      var c = SIZE / 2;
      var R = SIZE * 0.3 * (1 + energy * 0.1);
      var pal = palette(scrollProgress());
      ctx.clearRect(0, 0, SIZE, SIZE);
      var halo = ctx.createRadialGradient(c, c, R * 0.5, c, c, SIZE * 0.5);
      halo.addColorStop(0, pal[1] + "77");
      halo.addColorStop(1, pal[1] + "00");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, SIZE, SIZE);
      for (var layer = 0; layer < 3; layer++) {
        ctx.beginPath();
        for (var a = 0; a <= Math.PI * 2 + 0.01; a += 0.08) {
          var n = Math.sin(a * 3 + t / (700 - layer * 120) + layer) * 0.06 + Math.sin(a * 5 - t / 900) * 0.04 * (1 + energy * 2);
          var r = R * (1 - layer * 0.16) * (1 + n);
          var x = c + Math.cos(a) * r;
          var y = c + Math.sin(a) * r;
          if (a === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        var g = ctx.createRadialGradient(c - R * 0.3, c - R * 0.4, 2, c, c, R * 1.1);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.35, pal[0]);
        g.addColorStop(0.75, pal[1]);
        g.addColorStop(1, pal[2]);
        ctx.globalAlpha = layer ? 0.55 : 1;
        ctx.fillStyle = g;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Animate only while there is energy left; then stop drawing until the next nudge.
    function loop() {
      draw();
      energy *= 0.97;
      if (!reduce && !document.hidden && energy > 0.02) frame = requestAnimationFrame(loop);
      else { frame = 0; energy = 0; draw(); }
    }

    return {
      draw: draw,
      nudge: function (amount) {
        energy = Math.min(1.6, energy + amount);
        if (!frame && !reduce) frame = requestAnimationFrame(loop);
      },
    };
  }

  // ---------- the bubble ----------
  var root, bubble, orb, lines = [], current = null, path = "", loaded = false, closed = false, shownFirst = false;
  var lastStopY = 0, scrollTimer = 0, request = 0;

  function style() {
    if (document.getElementById("tgo-style")) return;
    var css =
      ".tgo{position:fixed;z-index:61;right:12px;bottom:calc(max(14px,env(safe-area-inset-bottom)) + 66px);font:500 13.5px/1.6 Alexandria,Arial,'Noto Sans Arabic',sans-serif;" +
      "opacity:0;transform:translateY(10px);transition:opacity .35s ease,transform .35s ease;pointer-events:none}" +
      ".tgo.on{opacity:1;transform:none;pointer-events:auto}" +
      ".tgo-orb{display:block;border:0;padding:0;background:none;cursor:pointer;border-radius:50%}" +
      ".tgo-orb:focus-visible{outline:3px solid #d99a2b;outline-offset:2px}" +
      // Anchored beside the orb, out of its flow: the orb never moves when the text grows.
      ".tgo-b{position:absolute;bottom:0;right:calc(100% + 8px);box-sizing:border-box;width:max-content;max-width:min(290px,calc(100vw - 96px));background:#fff;color:#0f1724;border-radius:18px 18px 4px 18px;padding:10px 14px;" +
      "box-shadow:0 20px 50px -20px rgba(6,15,28,.55);border:1px solid rgba(11,27,48,.08)}" +
      ".tgo-b[hidden]{display:none}.tgo-b p{margin:0}" +
      ".tgo-x{float:inline-end;margin-inline-start:8px;border:0;background:none;color:#8a93a3;font-size:16px;line-height:1;cursor:pointer;padding:2px}" +
      ".tgo-x:hover{color:#0f1724}" +
      ".tgo-a{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}" +
      ".tgo-a a,.tgo-a button{border-radius:999px;padding:4px 12px;font:700 12px/1.6 inherit;font-family:inherit;text-decoration:none;cursor:pointer}" +
      ".tgo-wa{border:1px solid rgba(31,170,89,.4);background:rgba(31,170,89,.1);color:#147a40}" +
      ".tgo-go{border:1px solid #e3e9f2;background:#f4f6fa;color:#0b1b30}.tgo-go:hover{border-color:#d99a2b}" +
      ".tgo-dots{display:inline-flex;gap:4px;padding:6px 0}.tgo-dots i{width:6px;height:6px;border-radius:50%;background:#b8c1cf;animation:tgo-p 1s infinite}" +
      ".tgo-dots i:nth-child(2){animation-delay:.15s}.tgo-dots i:nth-child(3){animation-delay:.3s}" +
      "@keyframes tgo-p{0%,100%{opacity:.3}50%{opacity:1}}" +
      "@media (prefers-reduced-motion:reduce){.tgo{transition:none}.tgo-dots i{animation:none}}" +
      "@media print{.tgo{display:none}}";
    var node = document.createElement("style");
    node.id = "tgo-style";
    node.textContent = css;
    document.head.appendChild(node);
  }

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    for (var key in attrs) if (Object.prototype.hasOwnProperty.call(attrs, key)) node.setAttribute(key, attrs[key]);
    if (text) node.textContent = text;
    return node;
  }

  function waHref(line) {
    var en = lang() === "en";
    var message = [
      "Hello Tycoons Investments,",
      en ? "I saw this on your website and want to know more:" : "شفت المعلومة دي على موقعكم وعايز أعرف تفاصيل أكتر:",
      line.text,
      "",
      "Source: guide_orb",
      "Page: " + location.href.split("#")[0],
    ].join("\n");
    return "https://wa.me/" + WHATSAPP + "?text=" + encodeURIComponent(message);
  }

  // A new node per message. Resizing the old one counts as a layout shift (Core Web Vitals CLS);
  // a node that was not on the page before does not.
  function freshBubble() {
    var next = el("div", { class: "tgo-b" });
    root.replaceChild(next, bubble);
    bubble = next;
  }

  function show(line) {
    current = line;
    markSeen(line);
    var t = TEXT[lang()];
    freshBubble();
    var x = el("button", { type: "button", class: "tgo-x", "aria-label": t.close }, "×");
    x.addEventListener("click", close);
    bubble.appendChild(x);
    bubble.appendChild(el("p", {}, line.text));
    var actions = el("div", { class: "tgo-a" });
    var plans = document.querySelector("[data-showcase]");
    if (plans && (line.topic === "offer" || line.topic === "payment")) {
      var go = el("button", { type: "button", class: "tgo-go" }, t.plans);
      go.addEventListener("click", function () { plans.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); });
      actions.appendChild(go);
    }
    actions.appendChild(el("a", { class: "tgo-wa", href: waHref(line), target: "_blank", rel: "noopener", "data-wa-source": "guide-orb" }, t.wa));
    bubble.appendChild(actions);
  }

  function typing() {
    freshBubble();
    var dots = el("span", { class: "tgo-dots", "aria-label": TEXT[lang()].typing });
    dots.innerHTML = "<i></i><i></i><i></i>";
    bubble.appendChild(dots);
  }

  // The next line nobody has heard yet: same topic as the part of the page in view, then a close
  // topic, then anything left. Null when everything has been said.
  function pick(topic) {
    var fresh = lines.filter(function (line) { return !seen[hash(line.text)]; });
    if (!fresh.length) return null;
    var order = [topic].concat(NEAR[topic] || []);
    for (var i = 0; i < order.length; i++) {
      for (var j = 0; j < fresh.length; j++) if (fresh[j].topic === order[i]) return fresh[j];
    }
    return fresh[0];
  }

  function firstFresh() {
    for (var i = 0; i < lines.length; i++) if (!seen[hash(lines[i].text)]) return lines[i];
    return null;
  }

  function speak(force) {
    if (!lines.length || (closed && !force)) return;
    // The first line is the page's strongest one (the server orders them: the offer on a project
    // page, what the developer is known for on a developer page); after that, the part in view.
    var line = shownFirst ? pick(topicInView()) : firstFresh();
    if (!line) return;
    shownFirst = true;
    orb.nudge(1.2);
    typing();
    var mine = request;
    setTimeout(function () { if (mine === request) show(line); }, reduce ? 0 : 480);
  }

  function close() {
    closed = true;
    store("session", CLOSED_KEY, "1");
    bubble.hidden = true;
  }

  function reveal() {
    if (!root || root.classList.contains("on") || !lines.length) return;
    root.classList.add("on");
    orb.draw();
    var mine = request;
    if (!closed) setTimeout(function () { if (mine === request) speak(false); }, 600);
  }

  function onScroll() {
    if (!root || !loaded) return;
    if (orb) orb.nudge(0.08);
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () {
      var y = window.scrollY || window.pageYOffset || 0;
      if (!root.classList.contains("on")) {
        if (y > window.innerHeight * 0.25) reveal();
        return;
      }
      // A new line only after the reader moved about half a screen and stopped.
      if (Math.abs(y - lastStopY) < window.innerHeight * 0.45) return;
      lastStopY = y;
      speak(false);
    }, 450);
  }

  function load() {
    var mine = ++request;
    lines = [];
    loaded = false;
    shownFirst = false;
    current = null;
    clearTimeout(scrollTimer);
    if (root) { root.classList.remove("on"); bubble.hidden = true; bubble.textContent = ""; }
    path = location.pathname;
    if (HIDDEN.test(path) || document.documentElement.hasAttribute("data-tycoons-evidence-hold")) return;
    var done = function (data) {
      if (mine !== request) return;
      lines = (data && Array.isArray(data.lines) ? data.lines : []).filter(function (line) { return line && typeof line.text === "string" && line.text.length > 4; });
      loaded = true;
      lastStopY = window.scrollY || 0;
      // The orb comes in a moment after the lines arrive, with the page's strongest line.
      if (lines.length) setTimeout(function () { if (mine === request) reveal(); }, 1200);
    };
    if (!window.fetch) return;
    // Never hang: without an answer in 10 seconds, try once more, then give up quietly.
    var timeout = function (ms) {
      try { return AbortSignal.timeout(ms); } catch (error) { return undefined; }
    };
    var get = function () {
      if (mine !== request) return Promise.resolve(null);
      return fetch(ENDPOINT + encodeURIComponent(path), { credentials: "omit", cache: "no-store", signal: timeout(10000) })
        .then(function (response) { return response.ok ? response.json() : null; });
    };
    get()
      .then(function (data) { return data && data.lines && data.lines.length ? data : get(); }, get)
      .then(done, function () { done(null); });
  }

  function mount() {
    if (document.getElementById("tgo")) return;
    style();
    closed = store("session", CLOSED_KEY) === "1";
    root = el("div", { id: "tgo", class: "tgo", role: "status", "aria-live": "polite" });
    var t = TEXT[lang()];
    var button = el("button", { type: "button", class: "tgo-orb", "aria-label": t.next });
    var canvas = el("canvas", { "aria-hidden": "true" });
    button.appendChild(canvas);
    bubble = el("div", { class: "tgo-b" });
    bubble.hidden = true;
    root.appendChild(button);
    root.appendChild(bubble);
    root.setAttribute("dir", lang() === "en" ? "ltr" : "rtl");
    document.body.appendChild(root);
    orb = Orb(canvas);
    button.addEventListener("click", function () {
      closed = false;
      store("session", CLOSED_KEY, "0");
      if (!pick("general")) { seen = {}; store("session", SEEN_KEY, "{}"); } // said everything: start over on request
      speak(true);
    });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("tycoons-evidence-refresh", load);
    document.addEventListener("visibilitychange", function () { if (!document.hidden && orb) orb.draw(); });

    // The React app changes pages without a reload: load the new page's lines.
    ["pushState", "replaceState"].forEach(function (name) {
      var original = history[name];
      if (typeof original !== "function") return;
      history[name] = function () {
        var result = original.apply(this, arguments);
        setTimeout(function () { if (location.pathname !== path) load(); }, 0);
        return result;
      };
    });
    window.addEventListener("popstate", function () { if (location.pathname !== path) load(); });
    load();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
