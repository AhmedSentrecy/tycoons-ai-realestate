// Movement for the project "showcase" block (netlify/functions/_project-showcase.cjs):
// Photos move toward the viewer as the page scrolls. Layout and scroll length are
// already set by the block's CSS, so nothing on the page shifts when this file loads.
(function () {
  "use strict";
  if (window.TycoonsShowcase) return;
  var GAP = 1000; // distance between two photos along the depth axis, in px
  function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }

  function initWalk(walk) {
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var shots = Array.prototype.slice.call(walk.querySelectorAll(".tsc-shot"));
    if (reduce || shots.length < 3) return function () {};
    var bar = walk.querySelector("[data-tsc-bar]"), caption = walk.querySelector("[data-tsc-caption]");
    var labels = shots.map(function (shot) { var c = shot.querySelector("figcaption"); return c && c.firstChild ? c.firstChild.textContent : ""; });
    var ticking = false, placed = false, last = -1;
    var of = walk.getAttribute("data-of") || "/";
    function frame() {
      ticking = false;
      var vh = window.innerHeight, rect = walk.getBoundingClientRect(), total = rect.height - vh;
      if (total <= 0) return;
      if (placed && (rect.top > vh || rect.bottom < 0)) return;
      placed = true;
      var progress = clamp(-rect.top / total, 0, 1);
      var travel = clamp(progress * 1.08, 0, 1) * (shots.length - 1) * GAP;
      var side = Math.min(window.innerWidth * 0.2, 230), nearest = 0, distance = Infinity;
      for (var i = 0; i < shots.length; i += 1) {
        var z = travel - i * GAP, direction = i % 2 === 0 ? 1 : -1;
        var approach = clamp(-z / GAP, 0, 3), near = clamp(approach, 0, 1);
        var opacity = z > 0 ? clamp(1 - z / 240, 0, 1) : clamp(1 - (approach - 0.12) / 1.05, 0, 1);
        var shot = shots[i];
        if (Math.abs(z) < distance) { distance = Math.abs(z); nearest = i; }
        if (opacity <= 0.01) { shot.style.opacity = "0"; shot.style.visibility = "hidden"; continue; }
        shot.style.visibility = "visible";
        shot.style.opacity = opacity.toFixed(3);
        shot.style.zIndex = String(1000 - Math.round(Math.abs(z)));
        shot.style.transform = "translate3d(" + (direction * side * near).toFixed(1) + "px,0," + z.toFixed(1) + "px) rotateY(" + (-direction * 14 * near).toFixed(2) + "deg)";
      }
      if (bar) bar.style.transform = "scaleX(" + progress.toFixed(4) + ")";
      if (caption && nearest !== last) { last = nearest; caption.textContent = (nearest + 1) + " " + of + " " + shots.length + " · " + labels[nearest]; }
    }
    function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    frame();
    return function () {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }

  // Returns a function that removes the listeners (the browser page calls it when it unmounts).
  function init(root) {
    if (!root || root.getAttribute("data-tsc-ready")) return function () {};
    root.setAttribute("data-tsc-ready", "1");
    var undo = [];
    Array.prototype.forEach.call(root.querySelectorAll("[data-tsc-walk]"), function (walk) { undo.push(initWalk(walk)); });
    return function () { undo.forEach(function (stop) { stop(); }); root.removeAttribute("data-tsc-ready"); };
  }

  window.TycoonsShowcase = { init: init };
  function auto() { Array.prototype.forEach.call(document.querySelectorAll("[data-showcase]"), function (root) { init(root); }); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", auto); else auto();
})();
