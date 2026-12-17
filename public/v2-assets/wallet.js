/* v2 wallet page. APIs: /api/auth/me, /api/wallet, /api/wallet/topup, /api/wallet/topup/:id/status, /api/csrf, /api/auth/logout */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var E = window.V2.esc, M = window.V2.money;
  var orderId = "", poll = null, csrfTok = "";

  var UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  var DN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12l7 7 7-7"/></svg>';

  function msg(t, cls) { var m = $("wl-msg"); m.textContent = t || ""; m.className = "wl-msg" + (cls ? " " + cls : ""); }
  function csrf() {
    if (csrfTok) return Promise.resolve(csrfTok);
    return fetch("/api/csrf", { credentials: "same-origin" }).then(function (r) { return r.json(); })
      .then(function (d) { csrfTok = (d && d.csrf) || ""; return csrfTok; }).catch(function () { return ""; });
  }
  function showLogin() { $("wl-login").hidden = false; $("wl-app").hidden = true; }

  function loadMe() {
    return fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok || !d.user) { showLogin(); return null; }
      $("wl-login").hidden = true; $("wl-app").hidden = false;
      var u = d.user, name = u.first_name || u.username || "User";
      $("wl-name").textContent = name;
      $("wl-id").textContent = u.username ? "@" + String(u.username).replace(/^@/, "") : (u.id ? "ID " + u.id : "");
      var av = $("wl-av");
      if (u.photo_url && /^https:\/\//.test(u.photo_url)) av.innerHTML = '<img src="' + E(u.photo_url) + '" alt="" referrerpolicy="no-referrer">';
      else av.textContent = String(name).charAt(0).toUpperCase();
      if (d.wallet && d.wallet.balance != null) $("wl-bal").textContent = M(d.wallet.balance);
      return u;
    }).catch(function () { showLogin(); return null; });
  }

  function loadWallet() {
    return fetch("/api/wallet", { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) return;
      $("wl-bal").textContent = M(d.balance);
      var rows = Array.isArray(d.history) ? d.history.slice(0, 30) : [], ul = $("wl-hist");
      if (!rows.length) { ul.innerHTML = '<li class="wl-empty">មិនទាន់មានប្រតិបត្តិការ</li>'; return; }
      ul.innerHTML = rows.map(function (h) {
        var cr = h.type === "credit", when = h.at ? new Date(h.at).toLocaleString("en-GB", { timeZone: "Asia/Phnom_Penh", hour12: false }) : "";
        return '<li><span class="wl-hi ' + (cr ? "cr" : "db") + '">' + (cr ? UP : DN) + '</span>' +
          '<div class="wl-hm"><b>' + E(h.note || (cr ? "Top-up" : "Purchase")) + '</b><small>' + E(when) + (h.orderId ? " · " + E(h.orderId) : "") + '</small></div>' +
          '<span class="wl-ha ' + (cr ? "cr" : "db") + '">' + (cr ? "+" : "−") + M(h.amount) + '</span></li>';
      }).join("");
    }).catch(function () {});
  }

  function stopPoll() { if (poll) clearInterval(poll); poll = null; }
  function closeModal() { $("wl-modal").hidden = true; document.body.style.overflow = ""; stopPoll(); }

  function checkStatus() {
    if (!orderId) return;
    fetch("/api/wallet/topup/" + encodeURIComponent(orderId) + "/status", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { return r.json(); }).then(function (d) {
        if (d && d.paid) {
          stopPoll();
          if (d.balance != null) $("wl-bal").textContent = M(d.balance);
          var st = $("wl-qst"); st.textContent = "បង់រួចហើយ · Paid"; st.className = "wl-qst ok";
          msg("បញ្ចូលលុយជោគជ័យ", "ok"); loadWallet();
        }
      }).catch(function () {});
  }

  function topup() {
    var amount = Math.round((Number($("wl-amt").value) || 0) * 100) / 100;
    if (!(amount >= 1) || amount > 500) return msg("ចំនួនត្រូវនៅចន្លោះ $1 – $500", "err");
    var b = $("wl-top"); b.disabled = true; msg("កំពុងបង្កើត QR…"); stopPoll(); orderId = "";
    csrf().then(function (tok) {
      return fetch("/api/wallet/topup", { method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": tok }, body: JSON.stringify({ amount: amount }) });
    }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, status: r.status, d: d }; }); }).then(function (x) {
      b.disabled = false;
      if (x.status === 401) { showLogin(); return; }
      if (!x.ok || !x.d.ok) return msg(x.d.detail || (x.d.error === "not_configured" ? "ប្រព័ន្ធបង់ប្រាក់មិនទាន់រួចរាល់" : "បរាជ័យ សូមព្យាយាមម្តងទៀត"), "err");
      var d = x.d; orderId = d.orderId; msg("");
      $("wl-qamt").textContent = M(d.total != null ? d.total : amount);
      var q = $("wl-qr"); if (d.qrImage) { q.src = d.qrImage; q.hidden = false; } else q.hidden = true;
      var st = $("wl-qst"); st.textContent = "រង់ចាំការបង់…"; st.className = "wl-qst";
      $("wl-modal").hidden = false; document.body.style.overflow = "hidden";
      poll = setInterval(checkStatus, 3000);
    }).catch(function () { b.disabled = false; msg("បញ្ហាបណ្តាញ", "err"); });
  }

  $("wl-chips").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-a]"); if (!b) return;
    document.querySelectorAll("#wl-chips button").forEach(function (x) { x.classList.remove("on"); });
    b.classList.add("on"); $("wl-amt").value = b.getAttribute("data-a");
  });
  $("wl-amt").addEventListener("input", function () {
    document.querySelectorAll("#wl-chips button").forEach(function (x) { x.classList.toggle("on", x.getAttribute("data-a") === $("wl-amt").value); });
  });
  $("wl-top").onclick = topup;
  $("wl-x").onclick = closeModal; $("wl-done").onclick = closeModal;
  $("wl-modal").addEventListener("click", function (e) { if (e.target === $("wl-modal")) closeModal(); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("wl-modal").hidden) closeModal(); });
  $("wl-go").onclick = function () { var a = document.getElementById("authBtn"); if (a) a.click(); else location.href = "/login?return_to=" + encodeURIComponent("/wallet"); };
  $("wl-out").onclick = function () {
    csrf().then(function (tok) { return fetch("/api/auth/logout", { method: "POST", credentials: "same-origin", headers: { "X-CSRF-Token": tok } }); })
      .then(function () { location.href = "/"; }).catch(function () { location.href = "/"; });
  };

  loadMe().then(function (u) { if (u) loadWallet(); });
})();
