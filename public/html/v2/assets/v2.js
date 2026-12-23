/* YUKI v2 shared shell: header, footer, trust band, support button, theme, auth state. */
(function () {
  "use strict";
  var page = document.body.getAttribute("data-page") || "home";
  var SUPPORT = "https://t.me/kairozen_support";
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  window.V2 = {
    esc: esc,
    money: function (n) { return "$" + (Number(n) || 0).toFixed(2); },
  };

  var icons = {
    home: '<svg viewBox="0 0 24 24"><path d="M3 11l9-8 9 8v10H3z"/></svg>',
    orders: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/></svg>',
    reseller: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/></svg>',
    chat: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg>',
  };
  var tgIcon =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.9 4.6c.3-1.3-.9-2.3-2.1-1.8L2.6 9.5c-1.3.5-1.2 2.3.1 2.7l4.4 1.4 1.7 5.3c.3 1 1.6 1.3 2.4.6l2.5-2.3 4.8 3.5c1 .7 2.4.2 2.7-1l2.7-15.1zM9.2 13.1l8.6-5.4-6.9 6.6-.3 3.4-1.4-4.6z"/></svg>';

  var header = document.getElementById("v2-header");
  if (header) {
    var on = function (p) { return page === p ? " on" : ""; };
    header.outerHTML =
      '<header><div class="wrap nav">' +
      '<button class="burger" id="burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="v2-drawer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>' +
      '<a class="logo" href="/"><img class="mark" src="/html/img/yuki-logo.png?v=3" alt="YUKI STORE"><span class="wm">YUKI <b>STORE</b></span></a>' +
      '<nav class="links" aria-label="Main">' +
      '<a href="/" class="' + on("home").trim() + (page === "game" ? " on" : "") + '">' + icons.home + "Home</a>" +
      '<a href="/orders" class="' + on("orders").trim() + '">' + icons.orders + "Track Order</a>" +
      '<a href="/reseller-desk" class="' + on("reseller").trim() + '">' + icons.reseller + "Reseller</a>" +
      '<a href="' + SUPPORT + '" data-support-contact="livechat">' + icons.chat + "Live Chat</a></nav>" +
      '<input class="search" id="q" placeholder="Search games or products…" aria-label="Search games or products">' +
      '<button class="pill" id="theme" type="button" aria-label="Toggle theme"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 14.5A8.5 8.5 0 1112.5 3 7 7 0 0021 14.5z"/></svg></button>' +
      /* Telegram zone — full button when guest */
      '<a class="tg-login-btn" id="authBtn" href="/login" aria-label="Login with Telegram">' +
      tgIcon +
      '<span class="tg-login-text"><b>ចូលតាម Telegram</b><small>Login / Wallet</small></span></a>' +
      "</div></header>";
  }

  /* Mobile drawer menu (hamburger). Only visible <= 900px, where the inline links are hidden. */
  if (document.getElementById("burger")) {
    var ic = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + "</svg>"; };
    var dr = document.createElement("div");
    dr.id = "v2-drawer"; dr.className = "dr"; dr.setAttribute("aria-hidden", "true");
    dr.innerHTML = '<div class="dr-back" data-dr-close></div><aside class="dr-panel" role="dialog" aria-label="Menu">' +
      '<div class="dr-top"><a class="logo" href="/"><img class="mark" src="/html/img/yuki-logo.png?v=3" alt=""><span class="wm">YUKI <b>STORE</b></span></a>' +
      '<button type="button" class="dr-x" data-dr-close aria-label="Close menu">' + ic('<path d="M6 6l12 12M18 6L6 18"/>') + "</button></div>" +
      '<nav class="dr-nav">' +
      '<a href="/">' + icons.home + "Home</a>" +
      '<a href="/orders">' + icons.orders + "Track Order</a>" +
      '<a href="/reseller-desk">' + icons.reseller + "Reseller</a>" +
      '<a href="' + SUPPORT + '" target="_blank" rel="noopener">' + icons.chat + "Live Chat</a>" +
      '<a href="/support">' + ic('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>') + "Help Center</a>" +
      '<small class="dr-h">Legal</small>' +
      '<a href="/legal/privacy">' + ic('<path d="M12 3l7 4v5c0 5-3.5 8-7 9-3.5-1-7-4-7-9V7l7-4z"/>') + "Privacy Policy</a>" +
      '<a href="/legal/terms">' + ic('<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7"/>') + "Terms &amp; Conditions</a>" +
      '<a href="/legal/cookies">' + ic('<circle cx="12" cy="12" r="9"/><path d="M9 10h.01M14 9h.01M10 15h.01M15 14h.01"/>') + "Cookies</a></nav>" +
      '<div class="dr-bot"><a class="dr-login" id="drLogin" href="/login">' + ic('<path d="M10 17l5-5-5-5M15 12H3M15 4h4a2 2 0 012 2v12a2 2 0 01-2 2h-4"/>') + "Login / Wallet</a></div></aside>";
    document.body.appendChild(dr);
    var bg = document.getElementById("burger"), lastF = null;
    var setDr = function (open) {
      dr.classList.toggle("open", open); dr.setAttribute("aria-hidden", String(!open)); bg.setAttribute("aria-expanded", String(open));
      document.documentElement.style.overflow = open ? "hidden" : "";
      if (open) { var ab = document.getElementById("authBtn"); if (ab) document.getElementById("drLogin").href = ab.getAttribute("href") || "/login"; lastF = document.activeElement; dr.querySelector(".dr-x").focus(); }
      else if (lastF && lastF.focus) lastF.focus();
    };
    bg.addEventListener("click", function () { setDr(true); });
    dr.addEventListener("click", function (e) { if (e.target.closest("[data-dr-close]") || e.target.closest("a")) setDr(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && dr.classList.contains("open")) setDr(false); });
    window.addEventListener("resize", function () { if (innerWidth > 900 && dr.classList.contains("open")) setDr(false); });
  }

  var foot = document.getElementById("v2-footer");
  if (foot) {
    foot.outerHTML =
      '<div class="band"><div class="wrap">' +
      '<div><b><svg class="band-ico" viewBox="0 0 24 24"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg> Fast</b><span>Instant delivery</span></div>' +
      '<div><b><svg class="band-ico" viewBox="0 0 24 24"><path d="M12 3l7 4v5c0 5-3.5 8-7 9-3.5-1-7-4-7-9V7l7-4z"/></svg> Secure</b><span>Protected payment</span></div>' +
      '<div><b><svg class="band-ico" viewBox="0 0 24 24"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z"/></svg> Support</b><span>Live chat 24/7</span></div>' +
      '<div><b><svg class="band-ico" viewBox="0 0 24 24"><path d="M6 3h12l4 6-10 12L2 9l4-6zM2 9h20"/></svg> Premium</b><span>Best rates</span></div>' +
      "</div></div>" +
      '<footer class="wrap foot">' +
      '<div><a class="logo" href="/"><img class="mark" src="/html/img/yuki-logo.png?v=3" alt=""><span class="wm">YUKI <b>STORE</b></span></a>' +
      "<p>Premium game top-up · Cambodia</p></div>" +
      '<div class="cols">' +
      "<div><b>Quick Links</b><a href=\"/\">Home</a><a href=\"/html/v2/orders.html\">Track Order</a><a href=\"/login\">My Account</a><a href=\"" + SUPPORT + "\" target=\"_blank\" rel=\"noopener\">Live Chat</a><a href=\"/html/v2/reseller.html\">Reseller</a></div>" +
      "<div class=\"f-follow\"><b>Follow Us</b><a href=\"" + SUPPORT + "\" target=\"_blank\" rel=\"noopener\">Telegram</a><a href=\"/support\">Help Center</a></div>" +
      "<div><b>Legal</b><a href=\"/legal/terms\">Terms &amp; Conditions</a><a href=\"/legal/privacy\">Privacy Policy</a><a href=\"/legal/cookies\">Cookies</a></div>" +
      "</div>" +
      '<div class="foot-bot"><span>© ' + new Date().getFullYear() + ' YUKI STORE. All rights reserved.</span>' +
      '<span class="accept"><img src="/payments/aba-logo.png" alt="ABA"><img src="/payments/khqr-logo.png" alt="KHQR"></span></div>' +
      '<div class="dev-line"><span>Developed by</span><a href="https://t.me/kairozen_support" target="_blank" rel="noopener">@kairozen_support</a></div></footer>' +
      '<a class="termux-dev" href="https://t.me/kairozen_support" target="_blank" rel="noopener" aria-label="Developed by @kairozen_support"><span class="tx-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 7l-5 5 5 5"/><path d="M16 7l5 5-5 5"/><path d="M14 4l-4 16"/></svg></span><span class="tx-txt"><span class="tx-p">$</span> developed_by <b>@kairozen_support</b><span class="tx-cur"></span></span><span class="tx-sub">Need a website or bot? <u>Contact</u></span></a>' +
      '<button type="button" class="to-top" id="toTop" aria-label="Back to top" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button>' +
      '<a class="chat" href="' + SUPPORT + '" data-support-contact="livechat" aria-label="Live chat"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16h-.0A2.5 2.5 0 0 1 4 13.5z"/><circle cx="8.5" cy="9.5" r=".6" fill="currentColor"/><circle cx="12" cy="9.5" r=".6" fill="currentColor"/><circle cx="15.5" cy="9.5" r=".6" fill="currentColor"/></svg><i class="chat-dot"></i></a>';
  }

  // back to top
  (function () {
    var b = document.getElementById("toTop"); if (!b) return;
    var on = function () { b.hidden = (window.pageYOffset || document.documentElement.scrollTop) < 600; };
    window.addEventListener("scroll", on, { passive: true }); on();
    b.addEventListener("click", function () {
      var rm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: rm ? "auto" : "smooth" });
    });
  })();

  // theme
  var root = document.documentElement;
  try {
    var t = localStorage.getItem("v2theme");
    if (t) root.dataset.theme = t;
  } catch (e) {}
  var tb = document.getElementById("theme");
  if (tb)
    tb.onclick = function () {
      root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
      try {
        localStorage.setItem("v2theme", root.dataset.theme);
      } catch (e) {}
    };


  // Admin logo + site name (Settings → logoUrl)
  function applyBranding(cfg) {
    if (!cfg) return;
    var logo = (cfg.logoUrl || "").trim();
    var name = (cfg.siteName || "").trim();
    if (logo) {
      document.querySelectorAll("img.mark, .logo .mark").forEach(function (img) {
        img.src = logo;
        img.alt = name || "YUKI STORE";
        img.style.background = "transparent";
        img.onerror = function () {
          this.onerror = null;
          this.src = "/html/img/yuki-logo.png?v=3";
        };
      });
      // Favicon / search icon: use server-rendered branding icons (not raw upload)
      var v = encodeURIComponent(logo).slice(0, 24);
      var favs = [
        { rel: "icon", type: "image/png", sizes: "48x48", href: "/favicon-48.png?v=" + v },
        { rel: "icon", type: "image/png", sizes: "192x192", href: "/icons/app-192.png?v=" + v },
        { rel: "shortcut icon", href: "/favicon.ico?v=" + v },
        { rel: "apple-touch-icon", href: "/apple-touch-icon.png?v=" + v },
      ];
      document.querySelectorAll('link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]').forEach(function (el) {
        el.remove();
      });
      favs.forEach(function (f) {
        var el = document.createElement("link");
        Object.keys(f).forEach(function (k) { el.setAttribute(k, f[k]); });
        document.head.appendChild(el);
      });
    }
    if (name) {
      document.querySelectorAll(".logo .wm").forEach(function (el) {
        // keep TOPUP bold if name is YUKI STORE style
        var parts = name.split(/\s+/);
        if (parts.length >= 2) {
          el.innerHTML = esc(parts[0]) + " <b>" + esc(parts.slice(1).join(" ")) + "</b>";
        } else {
          el.textContent = name;
        }
      });
      try {
        if (page === "home") document.title = name;
      } catch (e) {}
    }
  }
  // Motion + 3D effects (tilt, reveal on scroll) — cosmetic, off for reduced-motion
  (function () {
    if (document.querySelector('link[data-pp-fx]')) return;
    var l = document.createElement("link");
    l.rel = "stylesheet"; l.href = "/v2-assets/fx.css?v=1"; l.setAttribute("data-pp-fx", "1");
    document.head.appendChild(l);
    var sc = document.createElement("script");
    sc.src = "/v2-assets/fx.js?v=1"; sc.defer = true;
    document.body.appendChild(sc);
  })();
  // In-site live chat (same widget/API as the classic storefront): /api/chat/*
  (function () {
    if (document.querySelector('script[data-pp-livechat]')) return;
    var sc = document.createElement("script");
    sc.src = "/html/js/pp-livechat.js?v=3"; sc.defer = true; sc.setAttribute("data-pp-livechat", "1");
    document.body.appendChild(sc);
  })();

  fetch("/api/settings", { credentials: "same-origin", cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (cfg) {
      applyBranding(cfg);
      if (cfg && cfg.telegram) {
        var tg = String(cfg.telegram).trim();
        if (tg && !/^https?:\/\//i.test(tg)) tg = "https://t.me/" + tg.replace(/^@/, "");
        document.querySelectorAll('a[href*="t.me/"], a.chat').forEach(function (a) {
          if (/yukitopupii|kairozen_support|t\.me\//i.test(a.href) || a.classList.contains("chat")) {
            a.href = tg;
          }
        });
      }
    })
    .catch(function () {});


  // Telegram login modal (guest) — uses the existing oauth.telegram.org flow
  function openLogin() {
    if (document.getElementById("tgModal")) return;
    var m = document.createElement("div");
    m.id = "tgModal"; m.className = "tgm-back";
    m.innerHTML =
      '<div class="tgm" role="dialog" aria-modal="true" aria-label="Login with Telegram">' +
      '<button class="tgm-x" type="button" aria-label="Close"><svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
      '<div class="tgm-hex"><svg viewBox="0 0 24 24" width="40" height="40" fill="#2b5148"><path d="M21.5 4.3L2.9 11.5c-1.3.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.1.8.7.8.5 0 .7-.2 1-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.2-15c.3-1.3-.5-1.9-1.4-1.6z"/></svg></div>' +
      '<h3>ចូលគណនីតាម Telegram</h3>' +
      '<ol><li>ចុច <b>បើក Telegram</b></li><li>ចុច <b>Allow / Accept</b> ក្នុង Telegram</li><li>ប្រព័ន្ធនឹងនាំអ្នកត្រឡប់មកវិញដោយស្វ័យប្រវត្តិ</li></ol>' +
      '<button class="tgm-go" type="button">បើក Telegram</button>' +
      '<p class="tgm-err" hidden></p>' +
      '<p class="tgm-note">សូមបើកក្នុង browser ដែលអ្នកប្រើ Telegram ជាប់គណនី</p>' +
      '<a class="tgm-help" href="' + ((document.querySelector('footer a[href*="t.me"]') || {}).href || "https://t.me/kairozen_support") + '" target="_blank" rel="noopener">មានបញ្ហា? ទាក់ទងជំនួយ</a></div>';
    document.body.appendChild(m);
    var close = function () { m.remove(); document.removeEventListener("keydown", onKey); };
    var onKey = function (e) { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    m.addEventListener("click", function (e) { if (e.target === m) close(); });
    m.querySelector(".tgm-x").onclick = close;
    var go = m.querySelector(".tgm-go"), err = m.querySelector(".tgm-err");
    go.onclick = function () {
      go.disabled = true; go.textContent = "កំពុងបើក…"; err.hidden = true;
      fetch("/api/auth/telegram/start?return_to=" + encodeURIComponent(location.href), { credentials: "same-origin" })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (x) {
          if (!x.ok || !x.j.authorization_url) throw new Error(x.j && x.j.error || "fail");
          location.assign(x.j.authorization_url);
        })
        .catch(function () {
          go.disabled = false; go.textContent = "បើក Telegram";
          err.textContent = "មិនអាចចាប់ផ្តើមចូលបាន សូមព្យាយាមម្តងទៀត ឬទាក់ទងជំនួយ"; err.hidden = false;
        });
    };
    go.focus();
  }
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("#authBtn");
    if (a && !a.classList.contains("in")) { e.preventDefault(); openLogin(); }
  });

  // Telegram login state — full chip when signed in
  function renderAuth(d) {
    var b = document.getElementById("authBtn");
    if (!b) return;
    if (!d || !d.ok || !d.user) {
      // guest: keep full login CTA
      b.href = "/login";
      b.classList.remove("in");
      b.innerHTML =
        tgIcon +
        '<span class="tg-login-text"><b>ចូលតាម Telegram</b><small>Login / Wallet</small></span>';
      return;
    }
    var u = d.user;
    var name = u.first_name || u.username || u.name || "Account";
    var uname = u.username ? "@" + String(u.username).replace(/^@/, "") : "";
    var bal =
      d.wallet && d.wallet.balance != null
        ? window.V2.money(d.wallet.balance)
        : "";
    var photo = u.photo_url || u.photoUrl || "";
    b.href = "/wallet";
    b.classList.add("in");
    b.setAttribute("title", name + (uname ? " " + uname : "") + (bal ? " · " + bal : ""));
    var avatar = photo
      ? '<img class="tg-avatar" src="' + esc(photo) + '" alt="" width="28" height="28">'
      : '<span class="tg-avatar tg-avatar-fallback">' + esc(String(name).charAt(0).toUpperCase()) + "</span>";
    b.innerHTML =
      avatar +
      '<span class="tg-login-text">' +
      "<b>" +
      esc(name) +
      "</b>" +
      (uname || bal
        ? "<small>" +
          esc([uname, bal].filter(Boolean).join(" · ")) +
          "</small>"
        : "") +
      "</span>";
  }

  fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
    .then(function (r) {
      return r.json().then(function (j) {
        return { ok: r.ok, j: j };
      });
    })
    .then(function (x) {
      if (x.ok) renderAuth(x.j);
      else renderAuth(null);
    })
    .catch(function () {
      renderAuth(null);
    });

  // search
  var q = document.getElementById("q");
  if (q) {
    var pre = new URLSearchParams(location.search).get("q");
    if (pre && page === "home") q.value = pre;
    if (page !== "home")
      q.addEventListener("keydown", function (e) {
        if (e.key === "Enter")
          location.href = "/?q=" + encodeURIComponent(q.value);
      });
  }
})();

/* Christmas decorations: shown START Dec 00:00 - 25 Dec 23:59 (Cambodia time, UTC+7); gone from 26 Dec. ?xmas=1 forces on, ?xmas=0 forces off (remembered). Remove this block after the season. */
(function () {
  try {
    var q = /[?&]xmas=([01])/.exec(location.search);
    if (q) { try { localStorage.setItem("xmas_force", q[1]); } catch (e) {} }
    var f; try { f = localStorage.getItem("xmas_force"); } catch (e) {}
    var n = Date.now(), y = new Date(n + 252e5).getUTCFullYear(), H = 252e5;
    var START = 10; /* day of December when it appears for everyone (Cambodia time) */
    var season = n >= Date.UTC(y, 11, START) - H && n < Date.UTC(y, 11, 26) - H;
    if (f === "0" || (!season && !(q && q[1] === "1"))) return;   // outside the season only an explicit ?xmas=1 preview shows it
    var s = document.createElement("script"); s.src = "/v2-assets/christmas.js?v=20261216p"; s.defer = true;
    document.head.appendChild(s);
  } catch (e) {}
})();
