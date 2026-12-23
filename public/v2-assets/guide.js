/* v2 product guide popup. Content comes from the game's `safetyGuide` (editable in Admin > product > guide).
   window.V2Guide.init(game) shows it once per session when a visitor opens the product, plus a small button to reopen it. */
(function () {
  "use strict";
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var hl = function (t) { return esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"); };
  var INFO = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.6" r=".7"/></svg>';
  var BOOK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5V5.5"/><path d="M9 8h6M9 12h6"/></svg>';

  function data(g) {
    var sg = g && g.safetyGuide;
    if (!sg || !sg.enabled) return null;
    var steps = (sg.stepsKm && sg.stepsKm.length ? sg.stepsKm : sg.stepsEn) || [];
    return steps.length ? { sg: sg, steps: steps } : null;
  }
  function show(g, done) {
    var x = data(g); if (!x) return;
    var sg = x.sg, old = document.getElementById("v2-guide"); if (old) old.remove();
    var d = document.createElement("dialog"); d.id = "v2-guide"; d.className = "vg"; d.setAttribute("aria-labelledby", "v2-guide-t");
    var sub = sg.subtitleKm || sg.subtitleEn || "";
    var chips = (sg.chips || []).map(function (c) { var m = /^~(.+)~$/.exec(c); return "<span" + (m ? ' class="x"' : "") + ">" + esc(m ? m[1] : c) + "</span>"; }).join("");
    d.innerHTML = '<div class="vg-card"><div class="vg-head"><div class="vg-ico">' + INFO + '</div><h2 class="vg-title" id="v2-guide-t">' + esc(sg.titleKm || sg.titleEn || "ការណែនាំ") + "</h2>" +
      (sub ? '<p class="vg-sub">' + esc(sub) + "</p>" : "") + '</div><div class="vg-body">' + (chips ? '<div class="vg-chips">' + chips + "</div>" : "") +
      '<ol class="vg-steps">' + x.steps.map(function (t, i) { return "<li><i>" + (i + 1) + "</i><span>" + hl(t) + "</span></li>"; }).join("") + "</ol>" +
      '<button type="button" class="vg-ok">' + esc(sg.buttonKm || sg.buttonEn || "យល់ព្រម") + "</button></div></div>";
    document.body.appendChild(d);
    var close = function () { try { d.close(); } catch (e) {} d.remove(); document.documentElement.classList.remove("vg-lock"); if (done) done(); };
    d.querySelector(".vg-ok").onclick = close;
    d.addEventListener("click", function (e) { if (e.target === d) close(); });
    d.addEventListener("cancel", function (e) { e.preventDefault(); close(); });
    document.documentElement.classList.add("vg-lock");
    if (d.showModal) d.showModal(); else d.setAttribute("open", "");
    d.querySelector(".vg-ok").focus();
  }
  function init(g) {
    if (!data(g)) return;
    var key = "v2_guide_seen:" + g.id;
    if (!document.getElementById("v2-guide-fab")) {
      var f = document.createElement("button"); f.id = "v2-guide-fab"; f.type = "button"; f.className = "vg-fab";
      f.innerHTML = BOOK + "<span>ការណែនាំ</span>"; f.onclick = function () { show(g); };
      document.body.appendChild(f);
    }
    var seen = false; try { seen = !!sessionStorage.getItem(key); } catch (e) {}
    if (!seen) show(g, function () { try { sessionStorage.setItem(key, "1"); } catch (e) {} });
  }
  window.V2Guide = { init: init, show: show };
})();
