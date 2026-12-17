/* Mobile + desktop search — works without Alpine */
(function () {
  "use strict";
  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function ensureModal() {
    let m = document.getElementById("pp-search-modal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "pp-search-modal";
    m.hidden = true;
    m.innerHTML =
      '<div class="pp-sm-panel">' +
      '<div class="pp-sm-bar">' +
      '<button type="button" class="pp-sm-back" aria-label="Close"><svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H6"/><path d="M11 6l-6 6 6 6"/></svg></button>' +
      '<input type="search" class="pp-sm-input" placeholder="Search games..." autocomplete="off" enterkeyhint="search">' +
      '<span class="pp-sm-spin" hidden></span>' +
      "</div>" +
      '<div class="pp-sm-results"></div>' +
      "</div>";
    const st = document.createElement("style");
    st.textContent =
      "#pp-search-modal{position:fixed;inset:0;z-index:120000;background:rgba(7,27,22,.96);display:flex;flex-direction:column}" +
      "#pp-search-modal[hidden]{display:none!important}" +
      ".pp-sm-panel{display:flex;flex-direction:column;height:100%;max-width:640px;width:100%;margin:0 auto}" +
      ".pp-sm-bar{display:flex;align-items:center;gap:10px;padding:14px 12px;border-bottom:1px solid rgba(34,218,176,.25)}" +
      ".pp-sm-back{border:0;background:#1b372f;color:#e9fef9;width:40px;height:40px;border-radius:10px;font-size:18px;cursor:pointer}" +
      ".pp-sm-input{flex:1;border:0;border-radius:12px;padding:12px 14px;background:#102721;color:#e9fef9;font-size:16px;outline:none}" +
      ".pp-sm-spin{width:18px;height:18px;border:2px solid #62fbe4;border-top-color:transparent;border-radius:50%;animation:pp-sm-r .7s linear infinite}" +
      "@keyframes pp-sm-r{to{transform:rotate(360deg)}}" +
      ".pp-sm-results{flex:1;overflow:auto;padding:10px 12px 24px}" +
      ".pp-sm-item{display:flex;align-items:center;gap:12px;padding:10px;border-radius:12px;text-decoration:none;color:#e9fef9;border:1px solid transparent}" +
      ".pp-sm-item:hover{background:rgba(34,218,176,.15);border-color:rgba(34,218,176,.35)}" +
      ".pp-sm-item img{width:48px;height:48px;border-radius:10px;object-fit:cover;background:#1b372f}" +
      ".pp-sm-item .pp-sm-mark{width:48px;height:48px;border-radius:10px;display:grid;place-items:center;background:#1b372f;color:#62fbe4;font-weight:800}" +
      ".pp-sm-item b{display:block;font-size:14px}" +
      ".pp-sm-item small{color:#8cc3b7;font-size:12px}" +
      ".pp-sm-empty{padding:24px 8px;text-align:center;color:#8cc3b7;font-size:14px}";
    document.head.appendChild(st);
    document.body.appendChild(m);
    const input = m.querySelector(".pp-sm-input");
    const results = m.querySelector(".pp-sm-results");
    const spin = m.querySelector(".pp-sm-spin");
    let timer = null;
    function close() {
      m.hidden = true;
      input.value = "";
      results.innerHTML = "";
      document.body.style.overflow = "";
    }
    m.querySelector(".pp-sm-back").onclick = close;
    m.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
    });
    async function runSearch(q) {
      q = String(q || "").trim();
      if (!q) {
        results.innerHTML = '<p class="pp-sm-empty">Type a game name…</p>';
        return;
      }
      spin.hidden = false;
      try {
        const r = await fetch("/api/search-games?q=" + encodeURIComponent(q));
        const data = await r.json();
        const list = Array.isArray(data) ? data : [];
        if (!list.length) {
          results.innerHTML = '<p class="pp-sm-empty">No games match</p>';
        } else {
          results.innerHTML = list
            .map((g) => {
              const url = g.url || "/game/" + encodeURIComponent(g.id);
              const img = g.image_url
                ? '<img src="' + esc(g.image_url) + '" alt="" loading="lazy" referrerpolicy="no-referrer">'
                : '<span class="pp-sm-mark">' + esc(String(g.code || g.name || "?").charAt(0)) + "</span>";
              return (
                '<a class="pp-sm-item" href="' +
                esc(url) +
                '">' +
                img +
                "<div><b>" +
                esc(g.name) +
                "</b><small>" +
                esc(g.code || "") +
                "</small></div></a>"
              );
            })
            .join("");
        }
      } catch (e) {
        results.innerHTML = '<p class="pp-sm-empty">Search failed</p>';
      } finally {
        spin.hidden = true;
      }
    }
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => runSearch(input.value), 220);
    });
    m._open = function () {
      m.hidden = false;
      document.body.style.overflow = "hidden";
      setTimeout(() => input.focus(), 50);
      results.innerHTML = '<p class="pp-sm-empty">Type a game name…</p>';
    };
    return m;
  }
  function openSearch() {
    ensureModal()._open();
  }
  function wire() {
    document.querySelectorAll(".header-search-button, [aria-label='Search games']").forEach((btn) => {
      if (btn.dataset.ppSearchWired) return;
      btn.dataset.ppSearchWired = "1";
      btn.addEventListener(
        "click",
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          openSearch();
        },
        true
      );
    });
    // desktop search field: open modal on focus/click for reliability
    document.querySelectorAll(".header-search-input").forEach((inp) => {
      if (inp.dataset.ppSearchWired) return;
      inp.dataset.ppSearchWired = "1";
      inp.addEventListener("focus", () => openSearch());
      inp.addEventListener("click", () => openSearch());
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
  document.addEventListener("click", (e) => {
    const btn = e.target.closest && e.target.closest(".header-search-button");
    if (btn) {
      e.preventDefault();
      openSearch();
    }
  });
})();
