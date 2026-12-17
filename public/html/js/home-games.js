/* Home catalog: fill trending + all from /api/catalog. Vanilla, no Alpine. */
(function () {
  "use strict";
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
    );
  const money = (n) => "$" + (Number(n) || 0).toFixed(2);

  if (!document.getElementById("pp-home-games-css")) {
    const style = document.createElement("style");
    style.id = "pp-home-games-css";
    style.textContent =
      ".pp-game-card{display:block!important;text-decoration:none;color:#e9fef9!important;background:#132a24;border:1px solid rgba(34,218,176,.28);border-radius:14px;overflow:hidden;min-width:0;opacity:1!important;visibility:visible!important;animation:none!important;transform:none!important}" +
      ".pp-game-card:hover{border-color:#62fbe4}" +
      ".pp-game-art{position:relative;aspect-ratio:1/1;background:#0d1f1a;display:flex;align-items:center;justify-content:center;overflow:hidden}" +
      ".pp-game-art img{width:100%;height:100%;object-fit:cover;display:block}" +
      ".pp-game-mark{font-size:40px;font-weight:800;color:#62fbe4;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 30% 20%,rgba(98,251,228,.28),transparent 60%),#0d1f1a}" +
      ".pp-game-body{padding:8px 10px 10px;min-width:0}" +
      ".pp-game-name{font-weight:700;font-size:13px;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#e9fef9!important}" +
      ".pp-game-from{font-size:11px;color:#baf3e9;opacity:.9;margin-top:2px}" +
      ".pp-game-cta{display:block;text-align:center;margin-top:8px;padding:7px 0;border-radius:999px;font-weight:800;font-size:12px;color:#052720;background:linear-gradient(90deg,#22dab0,#62fbe4)}" +
      ".pp-game-badge{position:absolute;top:0;left:0;background:#22dab0;color:#fff;font-size:10px;font-weight:800;font-style:italic;padding:2px 8px;border-bottom-right-radius:8px;z-index:1}" +
      ".pp-game-empty{grid-column:1/-1;color:#baf3e9;text-align:center;padding:20px 0}" +
      "[data-catalog-grid]{min-height:40px}" +
      "[data-catalog-skeleton]{display:none!important}" +
      "[data-catalog-loading]{display:none!important}";
    document.head.appendChild(style);
  }

  function minPrice(g) {
    const ps = (g.packs || [])
      .filter((p) => p.inStock !== false)
      .map((p) => Number(p.price))
      .filter((n) => n > 0);
    return ps.length ? Math.min(...ps) : null;
  }

  function card(g, hot) {
    const from = minPrice(g);
    const mark = esc(String(g.name || "?").trim().charAt(0).toUpperCase());
    const art = g.image
      ? `<img src="${esc(g.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-mark="${mark}" onerror="this.onerror=null;var m=document.createElement('span');m.className='pp-game-mark';m.textContent=this.dataset.mark;this.replaceWith(m)">`
      : `<span class="pp-game-mark">${mark}</span>`;
    return `<a class="pp-game-card" href="/game/${encodeURIComponent(g.id)}">
      <div class="pp-game-art">${hot ? '<span class="pp-game-badge">TOP</span>' : ""}${art}</div>
      <div class="pp-game-body">
        <div class="pp-game-name" title="${esc(g.name)}">${esc(g.name)}</div>
        ${from != null ? `<div class="pp-game-from">From ${money(from)}</div>` : ""}
        <span class="pp-game-cta">TOP UP</span>
      </div></a>`;
  }

  function findGrid(sectionKey) {
    const section = document.querySelector('[data-catalog-section="' + sectionKey + '"]');
    if (!section) return null;
    return (
      section.querySelector("[data-catalog-grid]") ||
      (section.matches("[data-catalog-grid]") ? section : null)
    );
  }

  function fill(sectionKey, games, hot, countLabel) {
    const grid = findGrid(sectionKey);
    if (!grid) {
      console.warn("[home-games] no grid for", sectionKey);
      return;
    }
    // hide skeletons / loading in this section
    const root = grid.closest("[data-catalog-section]") || grid.parentElement;
    if (root) {
      root.querySelectorAll("[data-catalog-skeleton],[data-catalog-loading]").forEach((el) => {
        el.hidden = true;
        el.setAttribute("hidden", "");
        el.style.display = "none";
      });
    }
    grid.innerHTML = games.length
      ? games.map((g) => card(g, hot)).join("")
      : `<div class="pp-game-empty">No games available</div>`;
    grid.querySelectorAll(".entrance-animate").forEach((el) => el.classList.add("is-visible"));

    // update count badge near section
    try {
      let el = root && root.previousElementSibling;
      let label = null;
      while (el && !label) {
        label = el.matches("span.font-semibold") ? el : el.querySelector && el.querySelector("span.font-semibold");
        el = el.previousElementSibling;
      }
      if (!label && root && root.parentElement) {
        let up = root.parentElement.previousElementSibling;
        while (up && !label) {
          label = up.matches && up.matches("span.font-semibold") ? up : up.querySelector && up.querySelector("span.font-semibold");
          up = up.previousElementSibling;
        }
      }
      // also search within header siblings of home-catalog-block
      if (!label && root) {
        const block = root.closest(".home-catalog-block") || root.parentElement;
        if (block) label = block.querySelector("span.font-semibold");
      }
      if (label) label.textContent = games.length + " " + countLabel;
    } catch (_) {}
  }

  function run() {
    fetch("/api/catalog", { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("catalog " + r.status))))
      .then((d) => {
        const list = Array.isArray(d && d.games) ? d.games : [];
        const open = list.filter((g) => g && g.open !== false);
        const trending = open.filter((g) => g.hot || g.famous || g.featured);
        if (open.length) {
          fill("trending", trending.length ? trending : open.slice(0, 8), true, "items");
          fill("all", open, false, "games");
        }
      })
      .catch((e) => {
        console.warn("[home-games]", e);
        // Keep any static/SSR cards already in the HTML — do not wipe to empty
      });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
})();
