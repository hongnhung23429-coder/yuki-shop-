/**
 * Show Telegram account in header after login (cookie yuki_tg is httpOnly → /api/auth/me).
 */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

  function nameOf(u) {
    if (!u) return "";
    if (u.username) return "@" + String(u.username).replace(/^@/, "");
    const n = [u.first_name, u.last_name].filter(Boolean).join(" ").trim();
    return n || "Account";
  }

  function paint(user) {
    const actions = $$(".customer-login-action, a[data-customer-login-open], a.customer-login-action");
    if (!actions.length) return;

    if (!user) {
      actions.forEach((a) => {
        a.classList.remove("is-signed-in");
        const label = a.querySelector(".customer-login-action__label");
        if (label) label.textContent = "Login";
        a.setAttribute("href", a.getAttribute("data-login-href") || "/login");
        a.onclick = null;
      });
      return;
    }

    actions.forEach((a) => {
      if (!a.getAttribute("data-login-href")) {
        a.setAttribute("data-login-href", a.getAttribute("href") || "/login");
      }
      a.classList.add("is-signed-in");
      a.setAttribute("href", "#account");
      a.setAttribute("title", nameOf(user));
      const label = a.querySelector(".customer-login-action__label");
      if (label) {
        label.textContent = nameOf(user);
      } else {
        // rebuild core if structure differs
        const core = a.querySelector(".customer-login-action__core");
        if (core && !core.querySelector(".customer-login-action__label")) {
          const span = document.createElement("span");
          span.className = "customer-login-action__label";
          span.textContent = nameOf(user);
          core.appendChild(span);
        }
      }
      // photo
      let icon = a.querySelector(".customer-login-action__icon");
      if (icon && user.photo_url) {
        icon.innerHTML = "";
        icon.style.cssText =
          "display:inline-grid;place-items:center;width:1.35rem;height:1.35rem;border-radius:999px;overflow:hidden;background:#242121";
        const img = document.createElement("img");
        img.src = user.photo_url;
        img.alt = "";
        img.width = 22;
        img.height = 22;
        img.style.cssText = "width:100%;height:100%;object-fit:cover;border-radius:999px";
        img.referrerPolicy = "no-referrer";
        icon.appendChild(img);
      }
      a.onclick = (e) => {
        e.preventDefault();
        openMenu(user, a);
      };
    });
  }

  function openWalletModal(user) {
    let m = document.getElementById("pp-wallet-modal");
    if (m) m.remove();
    m = document.createElement("div");
    m.id = "pp-wallet-modal";
    m.innerHTML = `<div class="pp-wal-back"><div class="pp-wal-card">
      <h3 style="display:flex;align-items:center;gap:8px"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 7a2 2 0 012-2h13v4"/><path d="M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2z"/><circle cx="16.5" cy="14.5" r="1.3" fill="currentColor" stroke="none"/></svg>Wallet</h3>
      <p class="pp-wal-bal">Balance: <strong id="pp-wal-live">…</strong></p>
      <p class="pp-wal-hint">ដាក់លុយចូល account — ប្រើទិញ service បាន</p>
      <div class="pp-wal-amounts" id="pp-wal-amts">
        <button type="button" data-a="1">$1</button>
        <button type="button" data-a="2">$2</button>
        <button type="button" data-a="5">$5</button>
        <button type="button" data-a="10">$10</button>
      </div>
      <input id="pp-wal-input" type="number" min="1" max="500" step="0.01" placeholder="Amount USD (min 1)" inputmode="decimal">
      <div class="pp-wal-actions">
        <button type="button" id="pp-wal-save">Add money</button>
        <button type="button" id="pp-wal-close">Close</button>
      </div>
      <div id="pp-wal-qr" class="pp-wal-qr" hidden></div>
      <p id="pp-wal-msg" class="pp-wal-msg"></p>
    </div></div>`;
    const st = document.createElement("style");
    st.textContent = `#pp-wallet-modal{position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.5);display:grid;place-items:center;padding:16px}
      .pp-wal-card{background:#12201d;border:1px solid rgba(34,218,176,.4);border-radius:16px;padding:18px;width:min(380px,94vw);max-height:90vh;overflow:auto}
      .pp-wal-card h3{margin:0 0 6px;color:#e9fef9}
      .pp-wal-bal{margin:0 0 8px;color:#8cc3b7;font-size:14px}
      .pp-wal-bal strong{color:#62fbe4;font-size:18px}
      .pp-wal-hint{margin:0 0 12px;color:#8cc3b7;font-size:12px}
      .pp-wal-amounts{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px}
      .pp-wal-amounts button{border:1px solid rgba(34,218,176,.35);background:#0c1f1a;color:#e9fef9;border-radius:10px;padding:10px 0;font-weight:800;cursor:pointer}
      .pp-wal-amounts button:hover{border-color:#62fbe4}
      #pp-wal-input{width:100%;box-sizing:border-box;padding:11px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.12);background:#0c1f1a;color:#e9fef9;margin-bottom:12px}
      .pp-wal-actions{display:flex;gap:8px}
      #pp-wal-save{flex:1;border:0;border-radius:10px;padding:11px;font-weight:800;background:#22dab0;color:#fff;cursor:pointer}
      #pp-wal-close{flex:1;border:0;border-radius:10px;padding:11px;font-weight:700;background:#2d2a29;color:#e9fef9;cursor:pointer}
      .pp-wal-qr{margin-top:14px;text-align:center}
      .pp-wal-qr img{max-width:220px;width:100%;border-radius:12px;background:#fff;padding:8px}
      .pp-wal-msg{margin:10px 0 0;font-size:13px;color:#baf3e9;min-height:1.2em}`;
    m.appendChild(st);
    document.body.appendChild(m);
    const card = m.querySelector(".pp-wal-card");
    if (card) card.onclick = (e) => e.stopPropagation();
    m.querySelector("#pp-wal-close").onclick = (e) => { e.preventDefault(); m.remove(); };
    m.onclick = (e) => { if (e.target === m || e.target.classList.contains("pp-wal-back")) m.remove(); };
    const input = m.querySelector("#pp-wal-input");
    const msg = m.querySelector("#pp-wal-msg");
    const qrBox = m.querySelector("#pp-wal-qr");
    const live = m.querySelector("#pp-wal-live");
    m.querySelectorAll("#pp-wal-amts button").forEach((b) => {
      b.onclick = () => { input.value = b.getAttribute("data-a"); };
    });
    async function refreshBal() {
      try {
        const r = await fetch("/api/wallet", { credentials: "same-origin", cache: "no-store" });
        const d = await r.json();
        if (d && d.ok) live.textContent = "$" + Number(d.balance || 0).toFixed(2);
        else live.textContent = "$0.00";
      } catch {
        live.textContent = "$0.00";
      }
    }
    refreshBal();
    let pollTimer = null;
    function stopPoll() { if (pollTimer) clearInterval(pollTimer); pollTimer = null; }
    m.addEventListener("remove", stopPoll);
    const obs = new MutationObserver(() => { if (!document.body.contains(m)) { stopPoll(); obs.disconnect(); } });
    obs.observe(document.body, { childList: true });

    m.querySelector("#pp-wal-save").onclick = async () => {
      const amount = Number(input.value);
      if (!(amount >= 1)) { msg.textContent = "Min $1"; msg.style.color = "#f87171"; return; }
      msg.textContent = "Creating QR…"; msg.style.color = "#baf3e9";
      qrBox.hidden = true; qrBox.innerHTML = "";
      try {
        const r = await fetch("/api/wallet/topup", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amount }),
        });
        const d = await r.json();
        if (!r.ok || !d.ok) {
          msg.textContent = d.detail || d.error || "Failed";
          msg.style.color = "#f87171";
          return;
        }
        msg.textContent = "Scan QR · Order " + d.orderId;
        msg.style.color = "#62fbe4";
        if (d.qrImage) {
          qrBox.hidden = false;
          const amt = Number(d.total || 0).toFixed(2);
          qrBox.innerHTML = `
            <div style="background:#f3fbf9;border-radius:16px;padding:12px;text-align:left">
              <div style="font-size:13px;font-weight:800;color:#0e8777;margin-bottom:8px">ABA KHQR</div>
              <div style="background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e8f5f2;box-shadow:0 8px 24px rgba(0,0,0,.08)">
                <div style="background:#e31b23;color:#fff;text-align:center;font-weight:800;font-size:22px;letter-spacing:.08em;padding:12px 10px 14px;clip-path:polygon(0 0,100% 0,100% 78%,90% 100%,0 100%)">KHQR</div>
                <div style="padding:14px 16px 6px">
                  <div style="font-size:13px;color:#34544d;font-weight:600">YUKI STORE</div>
                  <div style="font-size:26px;font-weight:800;color:#102921">${amt} <span style="font-size:12px;color:#658a82">USD</span></div>
                  <div style="border-top:1.5px dashed #cce0dc;margin:12px 0"></div>
                  <div style="text-align:center"><img src="${d.qrImage}" alt="KHQR" style="width:min(220px,70vw);background:#fff;border-radius:4px"></div>
                </div>
                <p style="text-align:center;font-size:11px;color:#95b7b0;line-height:1.4;padding:8px 12px 14px;margin:0">Scan with ABA Mobile, or other Mobile<br>Banking App supporting KHQR</p>
              </div>
            </div>`;
        } else if (d.qrString) {
          qrBox.hidden = false;
          qrBox.innerHTML = `<p style="word-break:break-all;font-size:11px">${d.qrString}</p>`;
        }
        stopPoll();
        pollTimer = setInterval(async () => {
          try {
            const sr = await fetch("/api/wallet/topup/" + encodeURIComponent(d.orderId) + "/status", { credentials: "same-origin" });
            const sd = await sr.json();
            if (sd && sd.paid) {
              stopPoll();
              live.textContent = "$" + Number(sd.balance || 0).toFixed(2);
              msg.textContent = "Paid · balance updated";
              msg.style.color = "#4ade80";
              const balEl = document.getElementById("pp-wallet-bal");
              if (balEl) balEl.textContent = "$" + Number(sd.balance || 0).toFixed(2);
            }
          } catch (_) {}
        }, 3000);
      } catch (e) {
        msg.textContent = "Network error";
        msg.style.color = "#f87171";
      }
    };
  }

function openMenu(user, anchor) {
    let menu = document.getElementById("pp-account-menu");
    if (menu) menu.remove();
    menu = document.createElement("div");
    menu.id = "pp-account-menu";
    menu.innerHTML = `
      <div class="pp-acc-card">
        <div class="pp-acc-row">
          ${user.photo_url ? `<img class="pp-acc-av" src="${user.photo_url}" alt="" referrerpolicy="no-referrer">` : `<span class="pp-acc-av pp-acc-ph"></span>`}
          <div>
            <strong>${nameOf(user)}</strong>
            <p>${user.first_name || ""} ${user.last_name || ""}</p>
          </div>
        </div>
        <div class="pp-acc-wallet">
          <div class="pp-acc-wallet-row">
            <span style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 7a2 2 0 012-2h13v4"/><path d="M3 7v11a2 2 0 002 2h15V9H5a2 2 0 01-2-2z"/><circle cx="16.5" cy="14.5" r="1.3" fill="currentColor" stroke="none"/></svg>Wallet</span>
            <strong id="pp-wallet-bal">$0.00</strong>
          </div>
          <a href="/wallet" id="pp-acc-wallet-page" style="display:block;text-align:center;margin:0 0 8px;color:#62fbe4;font-size:12px;font-weight:700;text-decoration:none">Open wallet page <svg class="go-ic" viewBox="0 0 24 24" width="14" height="14" style="vertical-align:-2px" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h13"/><path d="M13 6l6 6-6 6"/></svg></a>
          <button type="button" id="pp-acc-wallet">Add money (QR)</button>
        </div>
        <button type="button" id="pp-acc-logout">Logout</button>
      </div>`;
    const st = document.createElement("style");
    st.textContent = `
      #pp-account-menu{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.35);display:flex;align-items:flex-start;justify-content:flex-end;padding:64px 12px 12px}
      .pp-acc-card{background:#1a1614;border:1px solid rgba(34,218,176,.35);border-radius:14px;padding:14px;min-width:220px;max-width:92vw;box-shadow:0 16px 40px rgba(0,0,0,.45)}
      .pp-acc-row{display:flex;gap:10px;align-items:center;margin-bottom:12px}
      .pp-acc-av{width:40px;height:40px;border-radius:999px;object-fit:cover}
      .pp-acc-ph{background:linear-gradient(145deg,#62fbe4,#22dab0);display:inline-block}
      .pp-acc-card strong{color:#62fbe4;font-size:14px}
      .pp-acc-card p{margin:2px 0 0;color:#baf3e9;font-size:12px}
      #pp-acc-logout{width:100%;border:0;border-radius:10px;padding:10px;font-weight:800;cursor:pointer;background:#2d2a29;color:#e9fef9;border:1px solid rgba(255,255,255,.1)}
      .pp-acc-wallet{margin:0 0 10px;padding:10px;border-radius:10px;background:rgba(34,218,176,.12);border:1px solid rgba(34,218,176,.28)}
      .pp-acc-wallet-row{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;color:#baf3e9;font-size:12px}
      .pp-acc-wallet-row strong{color:#e9fef9;font-size:15px}
      #pp-acc-wallet{width:100%;border:0;border-radius:10px;padding:9px;font-weight:800;cursor:pointer;background:linear-gradient(90deg,#22dab0,#62fbe4);color:#052720}
    `;
    menu.appendChild(st);
    document.body.appendChild(menu);
    menu.addEventListener("click", (e) => {
      if (e.target === menu) menu.remove();
    });
    fetch("/api/wallet", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const el = menu.querySelector("#pp-wallet-bal");
        if (el && d && d.ok) el.textContent = "$" + Number(d.balance || 0).toFixed(2);
      })
      .catch(() => {});
    const walBtn = menu.querySelector("#pp-acc-wallet");
    if (walBtn) {
      walBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        menu.remove();
        location.href = "/wallet";
      };
    }
    menu.querySelector("#pp-acc-logout").onclick = async () => {
      try {
        await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
      } catch (_) {}
      menu.remove();
      paint(null);
      location.reload();
    };
  }

  /* Always-visible wallet chip next to the Login/Profile button → /wallet */
  function walletChip(bal) {
    if (location.pathname === "/wallet") return;
    $$(".pp-wal-chip").forEach((x) => x.remove());
    const vis = $$(".customer-login-action, a[data-customer-login-open]").filter((a) => a.getClientRects().length > 0);
    const a = vis[vis.length - 1];
    if (a && a.parentNode) {
      const c = document.createElement("a");
      c.className = "pp-wal-chip";
      c.href = "/wallet";
      c.textContent = bal == null ? "Top up" : "$" + Number(bal).toFixed(2) + " +";
      a.parentNode.insertBefore(c, a);
    }
    if (!document.getElementById("pp-wal-chip-css")) {
      const st = document.createElement("style");
      st.id = "pp-wal-chip-css";
      st.textContent = ".pp-wal-chip{display:inline-flex;align-items:center;justify-content:center;flex:none;min-height:36px;padding:0 12px;margin-right:6px;border-radius:999px;background:rgba(34,218,176,.18);border:1px solid rgba(98,251,228,.45);color:#d0fef5;font:700 13px/1 system-ui,sans-serif;text-decoration:none;white-space:nowrap}.pp-wal-chip:active{transform:scale(.97)}";
      document.head.appendChild(st);
    }
  }

  async function refresh() {
    try {
      const r = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" });
      const d = await r.json();
      paint(d && d.ok && d.user ? d.user : null);
      walletChip(d && d.ok && d.user && d.wallet ? d.wallet.balance : null);
      if (d && d.ok && d.user) {
        document.documentElement.dataset.tgUser = String(d.user.id || "");
      }
    } catch (_) {
      paint(null);
      walletChip(null);
    }
  }

  // After redirect ?tg_login=ok
  try {
    const q = new URLSearchParams(location.search);
    if (q.get("tg_login") === "ok") {
      q.delete("tg_login");
      const clean = location.pathname + (q.toString() ? "?" + q : "") + location.hash;
      history.replaceState(null, "", clean);
    }
  } catch (_) {}

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", refresh);
  } else {
    refresh();
  }
  window.ppRefreshAuth = refresh;
})();
