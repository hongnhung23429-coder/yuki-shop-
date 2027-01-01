/* v2 game top-up page. Uses the existing storefront API: catalog, verify, coupon/preview, csrf, checkout/create, checkout/:id/status. */
(function () {
  var GO = '<svg class="go-ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h13"/><path d="M13 6l6 6-6 6"/></svg>';
  "use strict";
  var E = window.V2.esc, M = window.V2.money;
  var root = document.getElementById("gameRoot");
  var gameId = ((document.querySelector('meta[name="pp-game"]') || {}).content) || new URLSearchParams(location.search).get("id") || (location.pathname.split("/").filter(Boolean).pop() || "");
  var S = { game: null, pack: null, qty: 1, discount: 0, coupon: "", couponMsg: "", userId: "", zoneId: "", server: "", check: null, checkMsg: "", checkOk: false,
            pay: "khqr", agreed: false, err: "", busy: false, csrf: "", logged: false, balance: 0, checkoutId: "", timer: null };

  function api(path, opts) {
    opts = opts || {};
    return fetch(path, Object.assign({ credentials: "same-origin" }, opts)).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
    }).catch(function () { return { ok: false, status: 0, data: { error: "network" } }; });
  }
  var hasZone = function () { return !!(S.game && (S.game.hasZone || S.game.needsZone)); };
  var hasServer = function () { return !!(S.game && Array.isArray(S.game.servers) && S.game.servers.length); };
  var MAXQ = 10;
  var subtotal = function () { return S.pack ? Number(S.pack.price) * S.qty : 0; };
  var total = function () { return Math.max(0, subtotal() - S.discount); };
  var idLabel = function () { return /robux|roblox/i.test(S.game.id + " " + S.game.name) ? "Roblox username" : /tiktok/i.test(S.game.id + " " + S.game.name) ? "TikTok @username or link" : (S.game.numericId ? "User ID" : "Player ID"); };
  var zoneLabel = function () { return S.game.zoneLabelEn || S.game.zoneLabelKm || "Zone ID"; };

  var ERR = { need_zone: "Please enter the zone ID", need_server: "Please select server", need_username: "Please enter your user ID",
    out_of_stock: "This package is out of stock", pack_unavailable: "This package is not available", maintenance: "Store is under maintenance" };

  function packsHtml() {
    var groups = {}, order = [];
    // Sections like "Passes & Membership / Special Package / Double Diamonds / Diamonds": a supplier category is kept when it is
    // specific; generic or missing ones ("Packages", "Diamond"...) are sorted by what the package name says.
    var GENERIC = /^(|packages?|diamonds?|default|other|others|general|all)$/i;
    function smartCat(p) {
      var raw = String(p.category || "").trim();
      if (raw && !GENERIC.test(raw)) return raw;
      var n = String(p.name || "").toLowerCase();
      if (/(first\s*re-?charge|double|\b\d+\s*[x×]\s*2\b|[x×]\s*2\s*dia)/i.test(n) || /^\s*\d+\s*[x×]\s*2/i.test(n)) return "Double Diamonds";
      if (/\+/.test(n) && /(weekly|monthly|pass|elite|epic|twilight|member)/i.test(n)) return "Special Package";
      if (/(weekly|monthly|pass|membership|elite|epic|twilight|subscription|member)/i.test(n)) return "Passes & Membership";
      if (/(dia|diamond|\bUC\b|\bcp\b|coin|gem|credit|robux|star|token)/i.test(n) || /^\s*\d/.test(n)) return "Diamonds";
      return raw || "Packages";
    }
    var RANK = { "passes & membership": 1, "special package": 2, "double diamonds": 3, "diamonds": 4 };
    (S.game.packs || []).forEach(function (p) { var k = smartCat(p); if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(p); });
    // Admin-edited headings: lines "Original = Shown title"; listed sections come first, in the listed order.
    var TT = {}, TO = [];
    String(S.game.sectionTitles || "").split(/\n+/).forEach(function (l) {
      var m = /^(.+?)\s*=\s*(.+)$/.exec(l.trim()); if (m) { TT[m[1].trim().toLowerCase()] = m[2].trim(); TO.push(m[1].trim().toLowerCase()); }
    });
    var EMO = { "passes & membership": "🎟️", "special package": "🔥", "double diamonds": "✨", "diamonds": "💎", "robux": "🎮" };
    order = order.map(function (k, i) { return [k, i]; }).sort(function (a, b) {
      var ta = TO.indexOf(String(a[0]).toLowerCase()), tb = TO.indexOf(String(b[0]).toLowerCase());
      if (ta >= 0 || tb >= 0) return ta >= 0 && tb >= 0 ? ta - tb : ta >= 0 ? -1 : 1;
      var ra = RANK[String(a[0]).toLowerCase()] || 0, rb = RANK[String(b[0]).toLowerCase()] || 0;
      return ra && rb ? ra - rb : ra ? -1 : rb ? 1 : a[1] - b[1];
    }).map(function (x) { return x[0]; });
    return order.map(function (k) {
      var lk = String(k).toLowerCase(), title = TT[lk] || ((EMO[lk] ? EMO[lk] + " " : "") + String(k).toUpperCase());
      return '<div class="cat-bar"><h3>' + E(title) + '</h3><span class="dash"></span><span class="cnt">' + groups[k].length + '</span></div><div class="pkg-grid">' +
        groups[k].map(function (p, i) {
          var out = p.inStock === false, sel = S.pack && String(S.pack.id) === String(p.id);
          return '<div class="pkg-cell' + (sel ? " active" : "") + '"><button type="button" class="pkg' + (i % 3 === 1 ? " alt" : "") + (sel ? " active" : "") + '" data-pack="' + E(p.id) + '"' + (out ? " disabled" : "") + '>' +
            (p.tag ? '<span class="ribbon">' + E(String(p.tag).toUpperCase()) + '</span>' : "") +
            '<div class="pkg-ico">' + (p.image ? '<img src="' + E(p.image) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 3h12l4 6-10 12L2 9l4-6z"/></svg>') + '</div>' +
            '<div class="pkg-info"><b>' + E(p.name) + '</b><span>' + (out ? "Out of stock" : M(p.price)) + '</span></div></button>' +
            (sel && !out ? '<div class="qty" role="group" aria-label="Quantity"><button type="button" class="qty-b" data-qty="-1" aria-label="Decrease"' + (S.qty <= 1 ? " disabled" : "") + '>−</button><output aria-live="polite">' + S.qty + '</output><button type="button" class="qty-b" data-qty="1" aria-label="Increase"' + (S.qty >= MAXQ ? " disabled" : "") + '>+</button></div>' : "") + '</div>';
        }).join("") + '</div>';
    }).join("") || '<p class="empty-msg">No packages available.</p>';
  }

  function render() {
    var g = S.game;
    if (!g) { root.innerHTML = '<p class="empty-msg">' + E(S.err || "Game not found.") + '</p>'; return; }
    var focus = document.activeElement && document.activeElement.id;
    var mark = E(String(g.name || "?").slice(0, 4).toUpperCase());
    root.innerHTML =
      '<div class="main-grid"><div>' +
      '<div class="hero-banner' + (bannersOf(g).length ? ' has-img' : '') + '">' + bannerImgs(g) + '<div><span class="hero-tag"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" style="vertical-align:-2px;margin-right:4px"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>INSTANT TOP-UP · 24/7</span><h1>' + E(g.name) + '</h1><p>បញ្ចូលលឿនរហ័ស សុវត្ថិភាព និងតម្លៃសមរម្យបំផុតនៅ YUKI STORE</p></div></div>' +
      '<div class="t-card game-head"><div class="game-icon">' + (g.image ? '<img src="' + E(g.image) + '" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:14px" referrerpolicy="no-referrer" onerror="this.remove()">' : mark) + '</div>' +
      '<div><div class="game-title">' + E(g.name) + '</div><div class="badges"><span><svg viewBox="0 0 24 24" width="12" height="12"><path d="M12 3l7 4v5c0 5-3.5 8-7 9-3.5-1-7-4-7-9V7l7-4z"/></svg> Secure</span><span><svg viewBox="0 0 24 24" width="12" height="12"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg> Fast</span><span><svg viewBox="0 0 24 24" width="12" height="12"><path d="M20 6L9 17l-5-5"/></svg> Trusted</span><span><svg viewBox="0 0 24 24" width="12" height="12"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l2 2"/></svg> Easy</span></div></div></div>' +
      '<div class="t-card"><div class="step-head"><span class="step-num">1</span><h2>Enter Information</h2><span class="step-line"></span></div>' +
      '<div class="id-row" style="' + (hasZone() || hasServer() ? "" : (S.game.noIdCheck ? "grid-template-columns:1fr" : "grid-template-columns:1fr auto")) + '">' +
      '<div class="field"><label>' + E(idLabel()) + '</label><input id="f-user" type="text" inputmode="text" value="' + E(S.userId) + '" placeholder="' + E(idLabel()) + '"></div>' +
      (hasZone() ? '<div class="field"><label>' + E(zoneLabel()) + '</label><input id="f-zone" type="text" value="' + E(S.zoneId) + '" placeholder="' + E(zoneLabel()) + '"></div>' : "") +
      (hasServer() ? '<div class="field"><label>Server</label><select id="f-server" style="width:100%;padding:11px 14px;border-radius:12px;border:1.5px solid #cce0dc;font:600 14px Lexend,"Kdam Thmor Pro",sans-serif"><option value="">Select server</option>' +
        g.servers.map(function (s) { var v = typeof s === "object" ? (s.id || s.value || s.name) : s, n = typeof s === "object" ? (s.name || s.label || v) : s; return '<option value="' + E(v) + '"' + (String(v) === S.server ? " selected" : "") + '>' + E(n) + '</option>'; }).join("") + '</select></div>' : "") +
      (S.game.noIdCheck ? '' : '<button class="btn-check" id="btnCheck" type="button">Check ID <svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>') + '</div>' +
      rbxCard() + playerCard() + '<div class="id-msg ' + (S.checkOk ? "ok" : "warn") + '" id="idMsg"><span>ⓘ</span><span>' +
        E(S.checkOk ? ((S.check && S.check.nickname) || S.userId) : (S.checkMsg || (S.game.noIdCheck ? "សូមបញ្ចូលព័ត៌មានគណនីឲ្យបានត្រឹមត្រូវ រួចជ្រើសកញ្ចប់" : "សូមបញ្ចូលព័ត៌មានគណនី រួចចុច Check ID"))) + '</span></div>' + notesHtml() + '</div>' +
      '<div class="t-card"><div class="step-head"><span class="step-num">2</span><h2>Select Package</h2><span class="step-line"></span></div>' + packsHtml() + '</div>' +
      '</div>' +
      '<aside class="pay-box"><div class="pay-title">Select Payment</div>' +
      '<label class="coupon-lbl">Coupon Code (Optional)</label><div class="coupon-wrap"><input id="f-coupon" value="' + E(S.coupon) + '" placeholder="YUKI168"><button type="button" id="btnCoupon">Apply</button></div>' +
      (S.couponMsg ? '<p style="font-size:12px;color:#c1fcf1;margin:-8px 0 10px">' + E(S.couponMsg) + '</p>' : "") +
      '<span class="way-lbl">CHOOSE WAY TO PAY</span>' +
      '<div class="pay-opt' + (S.pay === "wallet" ? " on" : "") + '" data-pay="wallet"><div class="pay-logo wallet"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 012-2h12a2 2 0 012 2v2"/><path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2v-3"/><path d="M21 9h-5a2 2 0 000 4h5z"/></svg></div><div><b>Yuki Wallet</b><small>' + (S.logged ? "Balance " + M(S.balance) : "Login Telegram · use balance") + '</small></div><span class="arr"><svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></span></div>' +
      '<div class="pay-opt' + (S.pay === "khqr" ? " on" : "") + '" data-pay="khqr"><div class="pay-logos"><img src="/payments/aba-logo.png" alt="ABA"></div><div><b>ABA KHQR</b><small>Scan to pay with any banking app</small></div><span class="arr"><svg class="ic" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></span></div>' +
      '<div class="summary"><div><span>ហ្គេម (Game):</span><b>' + E(g.name) + '</b></div>' +
      (S.checkOk && S.check ? '<div><span>អ្នកលេង (Player):</span><b>' + E((S.check.roblox && (S.check.roblox.displayName || S.check.roblox.username)) || S.check.nickname) + '</b></div>' : '') +
      '<div><span>កញ្ចប់ (Package):</span><b>' + (S.pack ? E(S.pack.name) : "មិនទាន់ជ្រើសរើស") + '</b></div>' +
      '<div><span>បញ្ចុះតម្លៃ (Discount):</span><b>-' + M(S.discount) + '</b></div><div class="tot"><span>សរុប (Total):</span><b>' + M(total()) + '</b></div></div>' +
      '<label class="agree"><input type="checkbox" id="f-agree"' + (S.agreed ? " checked" : "") + '><span>I agree to the <a href="/legal/terms" target="_blank" rel="noopener" style="text-decoration:underline">Terms</a> and confirm the account details are correct.</span></label>' +
      (S.err ? '<p class="err" style="color:#fecaca">' + E(S.err) + '</p>' : "") +
      '<button class="btn-order" id="btnOrder" type="button"' + (S.busy ? " disabled" : "") + '>' + (S.busy ? "Please wait…" : S.pack ? "Pay " + M(total()) + " " + GO : "Select a package " + GO) + '</button>' +
      '<p class="terms">By continuing you agree to our Terms &amp; Privacy.</p>' +
      '<div class="thanks-badge"><img class="tb-logo" src="/html/img/yuki-logo.png?v=3" alt=""><div class="tb-txt"><b>YUKI STORE</b><span>Thank you for your support! <i class="tb-heart" aria-hidden="true">\u2665</i></span></div></div></aside></div>';
    bind();
    if (focus) { var f = document.getElementById(focus); if (f && f.tagName === "INPUT") { f.focus(); try { var l = f.value.length; f.setSelectionRange(l, l); } catch (e) {} } }
  }

  function csrf() { if (S.csrf) return Promise.resolve(S.csrf); return api("/api/csrf").then(function (r) { S.csrf = (r.data && r.data.csrf) || ""; return S.csrf; }); }

  function checkId() {
    var pid = S.userId.trim();
    S.checkOk = false; S.check = null;
    if (!pid) { S.checkMsg = "Enter your " + idLabel(); return render(); }
    if (hasZone() && !S.zoneId.trim()) { S.checkMsg = "Enter " + zoneLabel(); return render(); }
    if (hasServer() && !S.server) { S.checkMsg = "Select server"; return render(); }
    S.checkMsg = "Checking…"; render();
    api("/api/verify", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: S.game.id, playerId: pid, serverId: S.zoneId.trim() || S.server || undefined }) }).then(function (r) {
      var d = r.data || {};
      if (d.valid === true || d.result === "valid" || (d.soft && d.result !== "invalid")) {
        S.checkOk = true; S.check = { nickname: d.nickname || pid, roblox: d.roblox || null, soft: !!(d.soft && d.valid !== true && d.result !== "valid"), region: d.region || "" }; S.checkMsg = "";
      } else {
        S.checkMsg = d.message || (d.result === "invalid" ? "Invalid ID" : r.status === 429 ? "Too many checks — wait a minute" : "Could not verify — check the ID" + (function () { var c = d.error || (d.result && d.result !== "invalid" ? d.result : "") || (r.status ? "HTTP " + r.status : ""); return c ? " (" + String(c).replace(/[<>]/g, "").slice(0, 60) + ")" : ""; })());
      }
      render();
    });
  }

  function bannersOf(g) {
    var list = Array.isArray(g.banners) && g.banners.length ? g.banners : (g.banner ? [g.banner] : []);
    return list.filter(function (u) { return typeof u === "string" && /^(https:\/\/|\/uploads\/|\/icons\/)/.test(u); }).slice(0, 5);
  }
  function bannerImgs(g) {
    var b = bannersOf(g); if (!b.length) return "";
    var cur = (S.bi || 0) % b.length;
    return '<div class="hb-imgs" aria-hidden="true">' + b.map(function (u, i) {
      return '<img class="hb-img' + (i === cur ? " on" : "") + '" src="' + E(u) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">';
    }).join("") + '</div><span class="hb-shade"></span>' +
      (b.length > 1 ? '<div class="hb-dots">' + b.map(function (u, i) { return '<i' + (i === cur ? ' class="on"' : "") + '></i>'; }).join("") + '</div>' : "");
  }
  function notesHtml() {
    var g = S.game, raw = String((g && (g.notesKm || g.notesEn)) || "").trim();
    if (!raw) return "";
    var lines = raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).slice(0, 12);
    return '<div class="gm-notes" role="note"><b class="gm-notes-h">សម្គាល់ · Notes</b><ul>' + lines.map(function (l) {
      var warn = /^[•\-\*\s]*(⚠|❗|!)/.test(l);
      var t = l.replace(/^[•\-\*\s]+/, "").replace(/^(⚠️?|❗)\s*/, "");
      return '<li' + (warn ? ' class="warn"' : "") + '>' + E(t) + '</li>';
    }).join("") + '</ul></div>';
  }
  setInterval(function () {
    var g = S.game; if (!g) return; var b = bannersOf(g); if (b.length < 2) return;
    S.bi = ((S.bi || 0) + 1) % b.length;
    document.querySelectorAll(".hb-img").forEach(function (im, i) { im.classList.toggle("on", i === S.bi); });
    document.querySelectorAll(".hb-dots i").forEach(function (d, i) { d.classList.toggle("on", i === S.bi); });
  }, 5000);

  function playerCard() {
    var c = S.check; if (!S.checkOk || !c || c.roblox) return "";
    var g = S.game, mark = E(String(g.name || "?").slice(0, 2).toUpperCase());
    var ico = g.image ? '<img src="' + E(g.image) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : mark;
    var extra = [];
    if (S.zoneId.trim()) extra.push(E(zoneLabel()) + ": " + E(S.zoneId.trim()));
    if (S.server) extra.push("Server: " + E(S.server));
    if (c.region) extra.push(E(c.region));
    var named = c.nickname && String(c.nickname) !== String(S.userId.trim());
    return '<div class="pl-card' + (c.soft ? " soft" : "") + '"><div class="pl-ico">' + ico + '</div><div class="pl-info">' +
      '<small>' + E(g.name) + '</small><b>' + E(named || !c.soft ? c.nickname : S.userId.trim()) + '</b>' +
      '<span>' + E(idLabel()) + ": " + E(S.userId.trim()) + (extra.length ? " · " + extra.join(" · ") : "") + '</span></div>' +
      '<span class="pl-ok">' + (c.soft ? "ID accepted" : "<svg class='ic' viewBox='0 0 24 24' width='14' height='14' fill='none' stroke='currentColor' stroke-width='3' stroke-linecap='round' stroke-linejoin='round' aria-hidden='true'><path d='M5 12.5l4.2 4.2L19 7'/></svg> Verified") + '</span></div>';
  }

  function rbxCard() {
    var r = S.checkOk && S.check && S.check.roblox; if (!r) return "";
    var img = r.avatarUrl && /^https:\/\//.test(r.avatarUrl) ? '<img src="' + E(r.avatarUrl) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : "";
    return '<div class="rbx-card"><div class="rbx-av">' + img + '<i class="ico-check" aria-hidden="true"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6L9 17l-5-5"/></svg></i></div><div class="rbx-info"><b>' + E(r.displayName || r.username) + (r.username ? ' <span>(@' + E(r.username) + ')</span>' : '') + '</b><small>ID: ' + E(r.userId) + '</small></div><span class="rbx-ok">មានក្នុងហ្គេម</span></div>';
  }

  function applyCoupon() {
    var code = S.coupon.trim();
    if (!code) { S.discount = 0; S.couponMsg = ""; return render(); }
    api("/api/coupon/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code, subtotal: subtotal() || 1 }) }).then(function (r) {
      if (!r.data.ok) { S.discount = 0; S.couponMsg = r.data.error === "min" ? "Order is below the minimum for this code" : "កូដបញ្ចុះតម្លៃមិនត្រឹមត្រូវ"; }
      else { S.discount = subtotal() ? Number(r.data.discount) || 0 : 0; S.couponMsg = "បានប្រើកូដ"; }
      render();
    });
  }

  function pay() {
    var g = S.game, pid = S.userId.trim();
    S.err = "";
    if (!S.pack) S.err = "Please choose a package";
    else if (pid.length < 3) S.err = "Please enter your " + idLabel();
    else if (hasZone() && !S.zoneId.trim()) S.err = "Please enter " + zoneLabel();
    else if (hasServer() && !S.server) S.err = "Please select server";
    else if (!S.agreed) S.err = "Please agree to the terms before paying";
    else if (S.pay === "wallet" && !S.logged) S.err = "Please login with Telegram to use the wallet";
    if (S.err) return render();
    S.busy = true; render();
    csrf().then(function (token) {
      return api("/api/checkout/create", { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
        body: JSON.stringify({ gameId: g.id, packId: S.pack.id, qty: S.qty, userId: pid, zoneId: S.zoneId.trim(), server: S.server,
          nickname: S.check ? S.check.nickname : "", coupon: S.discount ? S.coupon.trim().toUpperCase() : "",
          payMethod: S.pay === "wallet" ? "wallet" : "khqr",
          idempotencyKey: g.id + "-" + S.pack.id + "-" + S.qty + "-" + pid + "-" + S.zoneId.trim() + "-" + S.pay + "-" + Math.floor(Date.now() / 120000) }) });
    }).then(function (r) {
      S.busy = false;
      var d = r.data || {};
      if (!r.ok) {
        var code = d.error || "";
        if (code === "not_configured") {
          S.err = d.detail === "topup_api_missing"
            ? "The game top-up service is not configured. Please contact support."
            : "The payment gateway is not configured. Please contact support.";
        } else if (code === "qr_failed") {
          S.err = "Could not create the payment QR. Please try again or contact support." + (d.detail && d.detail !== "qr_failed" ? " [" + String(d.detail).replace(/[<>]/g, "").slice(0, 110) + "]" : "");
        } else {
          S.err = ERR[code] || ({
            csrf: "Your session expired. Refresh the page and try again.",
            login_required: "Please login with Telegram to continue.",
            insufficient_wallet: "Your wallet balance is too low.",
            wallet_fail: "Wallet payment failed. Please try again or contact support.",
            pack_unavailable: "This package is no longer available. Please choose another package.",
            catalog_unavailable: "The game catalog is temporarily unavailable. Please try again.",
            network: "Connection failed. Check your internet and try again.",
            server_error: "Checkout failed unexpectedly. Please contact support."
          })[code] || (d.message ? String(d.message) : "Checkout failed. Please try again.");
        }
        return render();
      }
      var p = d.payment || {};
      if (p.method === "wallet" || p.paid === true) { var oid = d.orderId || d.id; if (oid) { location.href = "/invoice/" + encodeURIComponent(oid); return; } S.err = "Wallet paid"; return render(); }
      if (!p.qrImage && !p.qrString) { S.err = "Payment is not available right now. Please contact support."; return render(); }
      render(); showQr(d);
    });
  }

  function showQr(d) {
    var p = d.payment, m = document.getElementById("qrModal");
    S.checkoutId = (d.order && d.order.id) || "";
    document.getElementById("qrDesc").textContent = S.pack.name + " \u00b7 ID: " + S.userId + (S.zoneId ? " (" + S.zoneId + ")" : "");
    document.getElementById("qrAmount").textContent = Number((d.order && d.order.total) || total()).toFixed(2);
    document.getElementById("qrRef").textContent = S.checkoutId ? "Order " + S.checkoutId : "";
    var box = document.getElementById("qrBox"), save = document.getElementById("qrSave");
    box.innerHTML = p.qrImage ? '<img class="qr-img" src="' + E(p.qrImage) + '" alt="KHQR">' : '<pre style="white-space:pre-wrap;word-break:break-all;font-size:11px">' + E(p.qrString) + '</pre>';
    if (p.qrImage && /^(data:image\/|https:\/\/)/.test(p.qrImage)) { save.href = p.qrImage; save.hidden = false; } else save.hidden = true;
    var dl = String(p.deeplink || ""), native = /^abamobilebank:\/\//i.test(dl) ? dl : (p.qrString ? "abamobilebank://ababank.com?type=payway&qrcode=" + encodeURIComponent(p.qrString) : "");
    var href = native || p.openAbaUrl || p.deeplink || p.payUrl || "";
    // Auto-open the ABA app (no button): mobile only, once per checkout. The QR + Download QR stay as fallback.
    if (href) {
      var key = "kq_auto_" + S.checkoutId;
      if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && !/^https?:\/\//i.test(href) && !sessionStorage.getItem(key)) {
        try { sessionStorage.setItem(key, "1"); } catch (e) {}
        setTimeout(function () { try { location.href = href; } catch (e) {} }, 700);
      } else if (/^https?:\/\//i.test(href) && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && !sessionStorage.getItem(key)) {
        try { sessionStorage.setItem(key, "1"); } catch (e) {}
        setTimeout(function () { try { location.href = href; } catch (e) {} }, 700);
      }
    }
    var st = document.getElementById("qrStatus"), setSt = function (t, cls) { st.className = "kq-status" + (cls ? " " + cls : ""); st.querySelector("span").textContent = t; };
    setSt("Waiting for payment\u2026");
    var paidBtn = document.getElementById("markPaidBtn");
    if (paidBtn) {
      paidBtn.disabled = false; paidBtn.textContent = "\u2705 \u1781\u17d2\u1789\u17bb\u17c6\u1794\u17b6\u1793\u1794\u1784\u17cb\u1794\u17d2\u179a\u17b6\u1780\u17cb\u17a0\u17be\u1799"; paidBtn.hidden = false;
      paidBtn.onclick = function () {
        if (!S.checkoutId) return;
        paidBtn.disabled = true;
        paidBtn.textContent = "\u2026";
        api("/api/checkout/" + encodeURIComponent(S.checkoutId) + "/mark-paid", { method: "POST" }).then(function () {
          paidBtn.textContent = "\u23f3 រង់ចាំ Admin ផ្ទៀងផ្ទាត់\u2026";
          setSt("Waiting for admin to confirm\u2026");
        }).catch(function () {
          paidBtn.disabled = false;
          paidBtn.textContent = "\u2705 \u1781\u17d2\u1789\u17bb\u17c6\u1794\u17b6\u1793\u1794\u1784\u17cb\u1794\u17d2\u179a\u17b6\u1780\u17cb\u17a0\u17be\u1799";
        });
      };
    }
    m.hidden = false;
    clearInterval(S.timer); clearInterval(S.cd);
    // optional countdown when the gateway supplies an expiry time
    var exp = Number(p.expiresAt) ? (Number(p.expiresAt) < 1e12 ? Number(p.expiresAt) * 1000 : Number(p.expiresAt)) : (p.expiresAt ? Date.parse(p.expiresAt) : 0);
    var tm = document.getElementById("qrTimer"), left = document.getElementById("qrLeft");
    if (exp && exp > Date.now()) {
      tm.hidden = false; tm.classList.remove("exp");
      var tick = function () {
        var s = Math.max(0, Math.round((exp - Date.now()) / 1000));
        left.textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
        if (!s) { clearInterval(S.cd); tm.classList.add("exp"); tm.textContent = "QR expired \u2014 close and try again"; setSt("QR expired", "bad"); }
      };
      tick(); S.cd = setInterval(tick, 1000);
    } else tm.hidden = true;
    S.timer = setInterval(function () {
      if (!S.checkoutId) return;
      api("/api/checkout/" + encodeURIComponent(S.checkoutId) + "/status").then(function (r) {
        var o = r.data && r.data.order;
        if (o && o.status && o.status !== "pending") { clearInterval(S.timer); clearInterval(S.cd); setSt("Payment received", "ok"); setTimeout(function () { location.href = "/invoice/" + encodeURIComponent(S.checkoutId); }, 600); }
      });
    }, 4000);
  }
  document.getElementById("closeQr").onclick = function () { clearInterval(S.timer); clearInterval(S.cd); document.getElementById("qrModal").hidden = true; };

  function bind() {
    var $ = function (id) { return document.getElementById(id); };
    $("f-user").oninput = function (e) { S.userId = e.target.value; S.checkOk = false; };
    if ($("f-zone")) $("f-zone").oninput = function (e) { S.zoneId = e.target.value; S.checkOk = false; };
    if ($("f-server")) $("f-server").onchange = function (e) { S.server = e.target.value; S.checkOk = false; };
    $("f-coupon").oninput = function (e) { S.coupon = e.target.value; };
    $("f-agree").onchange = function (e) { S.agreed = e.target.checked; S.err = ""; };
    if ($("btnCheck")) $("btnCheck").onclick = checkId;
    $("btnCoupon").onclick = applyCoupon;
    $("btnOrder").onclick = pay;
    root.querySelectorAll("[data-pack]").forEach(function (b) { b.onclick = function () {
      var np = S.game.packs.filter(function (p) { return String(p.id) === b.dataset.pack; })[0] || null;
      if (!S.pack || !np || String(S.pack.id) !== String(np.id)) S.qty = 1;
      S.pack = np; S.discount = 0; S.couponMsg = ""; S.err = ""; render(); }; });
    root.querySelectorAll("[data-qty]").forEach(function (b) { b.onclick = function (ev) {
      ev.stopPropagation();
      var n = Math.max(1, Math.min(MAXQ, S.qty + Number(b.dataset.qty)));
      if (n === S.qty) return;
      S.qty = n; S.err = "";
      if (S.coupon.trim()) applyCoupon(); else { S.discount = 0; render(); }
    }; });
    root.querySelectorAll("[data-pay]").forEach(function (b) { b.onclick = function () { S.pay = b.dataset.pay; S.err = ""; render(); }; });
  }

  Promise.all([api("/api/catalog"), api("/api/auth/me")]).then(function (res) {
    var cat = res[0], me = res[1].data || {};
    S.logged = !!(me.ok && me.user); S.balance = (me.wallet && me.wallet.balance) || 0;
    var games = (cat.data && cat.data.games) || [];
    S.game = games.filter(function (g) { return String(g.id) === gameId; })[0] || null;
    if (!S.game) S.err = cat.ok ? "Game not found." : "Cannot load games. Please try again.";
    else document.title = S.game.name + " · YUKI STORE";
    render();
    if (S.game && window.V2Guide) window.V2Guide.init(S.game);
  });
})();
