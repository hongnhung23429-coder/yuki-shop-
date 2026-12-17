/* v2 motion: 3D tilt (mouse/pen only) + reveal on scroll. No dependencies. */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) return;
  var TILT = ".game,.rx-card,.feat div,.band div,.wl-card,.hero-banner,.rx-stats div";
  var REVEAL = ".game,.rx-card,.feat div,.band div,.rx-steps li,.rx-faq details,.rx-end,.wl-card,.pkg,.cat-bar,.iv-card,.faq-item,.lg-card";

  // ---- scroll reveal
  var io = "IntersectionObserver" in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("fx-in"); io.unobserve(e.target); } });
  }, { threshold: 0.08, rootMargin: "0px 0px -6% 0px" }) : null;
  function prep(root) {
    (root || document).querySelectorAll(REVEAL).forEach(function (el) {
      if (el.__fx) return; el.__fx = 1;
      if (!io) return;
      var sib = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
      el.style.setProperty("--fx-d", Math.min(sib, 8) * 55 + "ms");
      el.classList.add("fx-reveal");
      io.observe(el);
    });
    (root || document).querySelectorAll(TILT).forEach(function (el) { el.classList.add("fx-tilt"); });
  }
  prep();
  // content is rendered by JS after fetch: watch for new nodes (throttled)
  var t = null;
  new MutationObserver(function () { clearTimeout(t); t = setTimeout(prep, 80); })
    .observe(document.body, { childList: true, subtree: true });

  // ---- 3D tilt via delegation
  var cur = null, raf = 0;
  function reset(el) { if (!el) return; el.classList.remove("fx-on"); el.style.transform = ""; }
  document.addEventListener("pointermove", function (e) {
    if (e.pointerType === "touch") return;
    var el = e.target.closest ? e.target.closest(".fx-tilt") : null;
    if (el !== cur) { reset(cur); cur = el; }
    if (!el) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function () {
      var r = el.getBoundingClientRect(); if (!r.width) return;
      var px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      var max = r.width > 500 ? 3 : 9;                 // big blocks tilt less
      el.classList.add("fx-on");
      el.style.setProperty("--mx", (px * 100).toFixed(1) + "%");
      el.style.setProperty("--my", (py * 100).toFixed(1) + "%");
      el.style.transform = "perspective(800px) rotateX(" + ((0.5 - py) * max).toFixed(2) + "deg) rotateY(" + ((px - 0.5) * max * 1.2).toFixed(2) + "deg) translateZ(6px)";
    });
  }, { passive: true });
  document.addEventListener("pointerleave", function () { reset(cur); cur = null; }, true);
  window.addEventListener("blur", function () { reset(cur); cur = null; });
})();
