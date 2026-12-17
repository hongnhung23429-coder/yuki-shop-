/* v2 home: promo, banners from Admin settings + game grid */
(function () {
  "use strict";
  var E = window.V2.esc, M = window.V2.money;

  function bindPromoCopy() {
    document.querySelectorAll(".promo-copy").forEach(function (btn) {
      btn.onclick = function () {
        var code = btn.dataset.code, old = btn.textContent;
        function done() {
          btn.textContent = "បានចម្លង";
          btn.classList.add("copied");
          setTimeout(function () {
            btn.textContent = old;
            btn.classList.remove("copied");
          }, 1800);
        }
        if (navigator.clipboard && navigator.clipboard.writeText)
          navigator.clipboard.writeText(code).then(done, function () {});
        else {
          var t = document.createElement("textarea");
          t.value = code;
          document.body.appendChild(t);
          t.select();
          try { document.execCommand("copy"); done(); } catch (e) {}
          t.remove();
        }
      };
    });
  }

  // Banners + promo from /api/settings
  fetch("/api/settings", { credentials: "same-origin", cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (s) {
      if (!s) return;
      var banners = Array.isArray(s.bannerUrls) ? s.bannerUrls.filter(Boolean) : [];
      var bannerEl = document.querySelector(".banner");
      if (bannerEl && banners.length) {
        // Slider: crossfade, dots, arrows (desktop), swipe, pause on hover/tab hidden
        bannerEl.innerHTML = '<div class="bn-track">' + banners.map(function (u, k) {
          return '<img src="' + E(u) + '" alt="Banner ' + (k + 1) + '"' + (k ? ' loading="lazy"' : "") + ' class="' + (k ? "" : "on") + '" referrerpolicy="no-referrer" onerror="this.remove()">';
        }).join("") + "</div>" + (banners.length > 1
          ? '<button type="button" class="bn-nav prev" aria-label="Previous">\u2039</button><button type="button" class="bn-nav next" aria-label="Next">\u203A</button><div class="bn-dots">' +
            banners.map(function (_, k) { return '<button type="button" aria-label="Banner ' + (k + 1) + '" class="' + (k ? "" : "on") + '"></button>'; }).join("") + "</div>"
          : "");
        bannerEl.style.display = "";
        bannerEl.classList.toggle("multi", banners.length > 1);
        var imgs = bannerEl.querySelectorAll(".bn-track img"), dots = bannerEl.querySelectorAll(".bn-dots button"), idx = 0, timer = null;
        // keep the first banner's natural ratio so nothing is cropped and the page does not jump
        var first = imgs[0];
        function setRatio() { if (first && first.naturalWidth) bannerEl.style.setProperty("--bn-ratio", first.naturalWidth + " / " + first.naturalHeight); }
        if (first) { if (first.complete) setRatio(); else first.addEventListener("load", setRatio); }
        function go(n) {
          var all = bannerEl.querySelectorAll(".bn-track img"); if (!all.length) return;
          idx = (n + all.length) % all.length;
          all.forEach(function (im, k) { im.classList.toggle("on", k === idx); });
          dots.forEach(function (d, k) { d.classList.toggle("on", k === idx); });
        }
        function start() { stop(); if (banners.length > 1) timer = setInterval(function () { go(idx + 1); }, 5000); }
        function stop() { if (timer) clearInterval(timer); timer = null; }
        if (banners.length > 1) {
          bannerEl.querySelector(".prev").onclick = function () { go(idx - 1); start(); };
          bannerEl.querySelector(".next").onclick = function () { go(idx + 1); start(); };
          dots.forEach(function (d, k) { d.onclick = function () { go(k); start(); }; });
          bannerEl.addEventListener("mouseenter", stop); bannerEl.addEventListener("mouseleave", start);
          var x0 = null;
          bannerEl.addEventListener("touchstart", function (e) { x0 = e.touches[0].clientX; stop(); }, { passive: true });
          bannerEl.addEventListener("touchend", function (e) { if (x0 != null) { var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) go(idx + (dx < 0 ? 1 : -1)); } x0 = null; start(); });
          document.addEventListener("visibilitychange", function () { document.hidden ? stop() : start(); });
          start();
        }
      }
      // Promo cards: only when coupons enabled (do not advertise dead codes)
      var promo = document.querySelector(".promo-grid");
      if (promo) {
        if (!s.couponsEnabled) {
          promo.style.display = "none";
        } else {
          promo.style.display = "";
          bindPromoCopy();
        }
      }
    })
    .catch(function () {
      bindPromoCopy();
    });

  var grid = document.getElementById("grid"),
    count = document.getElementById("count"),
    games = [];
  function minPrice(g) {
    var ps = (g.packs || [])
      .filter(function (p) { return p.inStock !== false; })
      .map(function (p) { return Number(p.price); })
      .filter(function (n) { return n > 0; });
    return ps.length ? Math.min.apply(null, ps) : null;
  }
  function draw(f) {
    f = (f || "").toLowerCase();
    var list = games.filter(function (g) {
      return String(g.name || "").toLowerCase().indexOf(f) >= 0;
    });
    if (count) count.textContent = list.length + " games";
    if (!grid) return;
    grid.innerHTML =
      list
        .map(function (g) {
          var from = minPrice(g),
            mark = E(String(g.name || "?").trim().charAt(0).toUpperCase());
          return (
            '<a class="game" href="/game/' +
            encodeURIComponent(g.id) +
            '"><div class="img">' +
            (g.image
              ? '<img src="' +
                E(g.image) +
                '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">'
              : "") +
            mark +
            "</div><p>" +
            E(g.name) +
            "</p>" +
            (from != null ? "<small>From " + M(from) + "</small>" : "") +
            '<span class="buy">ទិញឥឡូវ</span></a>'
          );
        })
        .join("") || '<p class="empty-msg">No games found.</p>';
  }
  var q = document.getElementById("q");
  if (q) q.addEventListener("input", function () { draw(q.value); });
  fetch("/api/catalog", { credentials: "same-origin" })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      games = (d && d.games) || [];
      draw(q ? q.value : "");
    })
    .catch(function () {
      if (grid)
        grid.innerHTML =
          '<p class="empty-msg">Cannot load games. Please try again.</p>';
    });
})();
