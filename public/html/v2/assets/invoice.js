/* v2 invoice: /invoice/:orderId or /invoice?code=… ; data from /api/orders/track?q= */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var E = window.V2.esc, M = window.V2.money;
  var code = ((location.pathname.match(/\/invoice\/([^/?#]+)/) || [])[1] || new URLSearchParams(location.search).get("code") || "").trim();
  try { code = decodeURIComponent(code); } catch (e) {}

  var METHOD = { khqr: "ABA KHQR", wallet: "Yuki Wallet", wallet_topup: "ABA KHQR (Wallet top-up)", aba: "ABA", bakong: "Bakong KHQR" };
  var STATUS = { delivered: ["Delivered", "ok"], completed: ["Completed", "ok"], paid: ["Paid", "ok"], processing: ["Processing", "wait"], pending: ["Awaiting payment", "wait"], failed: ["Failed", "bad"], refunded: ["Refunded", "bad"], expired: ["Expired", "bad"], cancelled: ["Cancelled", "bad"] };
  var fmt = function (t) { return t ? new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Phnom_Penh", hour12: false, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " (UTC+7)" : "—"; };

  function show(o) {
    var st = STATUS[String(o.status || "").toLowerCase()] || [String(o.status || "—"), "wait"];
    var qty = Number(o.qty) || 1, total = Number(o.total) || 0, disc = Number(o.discount) || 0, sub = total + disc, unit = sub / qty;
    var player = [o.userId, o.zoneId ? "(" + o.zoneId + ")" : "", o.server ? "· " + o.server : ""].filter(Boolean).join(" ");
    var meta = function (k, v) { return v ? "<div><small>" + k + "</small><b>" + E(v) + "</b></div>" : ""; };
    var ICON = { ok: '<path d="M5 12.5l4.2 4.2L19 7"/>', wait: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', bad: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>' };
    var HEAD = { ok: "Payment successful", wait: "Awaiting payment", bad: "Payment not completed" };
    var mk = String(o.method || "").toLowerCase(), isKh = mk === "khqr" || mk === "wallet_topup" || mk === "aba" || mk === "bakong";
    var methodHtml = isKh ? '<span class="iv-pm"><img src="/payments/aba-logo.png" alt="ABA"><img src="/payments/khqr-logo.png" alt="KHQR"></span>' : E(METHOD[mk] || o.method || "—");
    var row = function (k, v, raw) { return v ? '<div class="iv-row"><span>' + k + "</span><b>" + (raw ? v : E(v)) + "</b></div>" : ""; };
    $("iv-paper").innerHTML =
      '<div class="iv-hero ' + st[1] + '"><div class="iv-ic"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[st[1]] + '</svg></div>' +
      "<h2>" + HEAD[st[1]] + '</h2><div class="iv-amt">' + M(total) + '</div><span class="iv-st ' + st[1] + '">' + E(st[0]) + "</span></div>" +
      '<div class="iv-tear"><i></i><i></i></div>' +
      '<div class="iv-body">' +
      '<div class="iv-brand"><img src="/html/img/yuki-logo.png?v=3" alt=""><div><b>YUKI STORE</b><small>Premium game top-up · Cambodia</small></div></div>' +
      '<div class="iv-rows">' + row("Invoice no.", o.id) + row("Date", fmt(o.createdAt)) + (o.paidAt ? row("Paid at", fmt(o.paidAt)) : "") + row("Payment method", methodHtml, isKh) +
      row("Player ID", player) + row("Account name", o.nickname) + "</div>" +
      '<div class="iv-item"><div><b>' + E(o.packName || "Top-up") + "</b><small>" + E(o.gameName || "") + " · " + M(unit) + " × " + qty + "</small></div><strong>" + M(sub) + "</strong></div>" +
      '<div class="iv-sum">' + (disc > 0 ? '<div><span>Subtotal</span><b>' + M(sub) + '</b></div><div class="dis"><span>Discount</span><b>−' + M(disc) + "</b></div>" : "") + '<div class="tot"><span>Total paid</span><b>' + M(total) + "</b></div></div>" +
      (o.note ? '<div class="iv-note">' + E(o.note) + "</div>" : "") +
      '<div class="iv-foot">Thank you for your order. Keep this invoice and your Order ID for support.<br>Generated automatically · valid without a signature.</div></div>';
    $("iv-wrap").hidden = false; $("iv-find").hidden = true; $("iv-msg").hidden = true;
    document.title = "Invoice " + o.id + " · YUKI STORE";
    $("iv-track").href = "/html/v2/orders.html?order=" + encodeURIComponent(o.id);
  }
  function fail(t) { $("iv-msg").textContent = t; $("iv-msg").hidden = false; $("iv-find").hidden = false; $("iv-wrap").hidden = true; }

  function load(c) {
    $("iv-msg").hidden = true;
    fetch("/api/orders/track?q=" + encodeURIComponent(c), { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.json(); }).then(function (a) {
      var o = Array.isArray(a) ? a[0] : null;
      if (!o) return fail("រកមិនឃើញបញ្ជាទិញ · No order found for “" + c + "”.");
      show(o);
    }).catch(function () { fail("Could not load. Please try again."); });
  }

  $("iv-print").onclick = function () { window.print(); };
  $("iv-copy").onclick = function () {
    var b = this, url = location.href, done = function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy link"; }, 1800); };
    try { navigator.clipboard.writeText(url).then(done, function () { b.textContent = "Copy failed"; }); } catch (e) { b.textContent = "Copy failed"; }
  };
  $("iv-find").addEventListener("submit", function (e) { e.preventDefault(); var v = $("iv-in").value.trim(); if (!v) return; history.replaceState(null, "", "/invoice/" + encodeURIComponent(v)); load(v); });
  if (code) load(code); else $("iv-find").hidden = false;
})();
