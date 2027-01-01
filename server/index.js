import express from "express";
import { cleanGuide, cleanSections } from "./guide.js";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import cookieParser from "cookie-parser";
import crypto from "crypto";
import {
  UPLOAD_DIR,
  getLikes,
  setLike,
  createOrder,
  createSession,
  deleteOrder,
  destroySession,
  getOrder,
  getSettings,
  maskSettings,
  clearDiskSecretsWhenEnvSet,
  listOrders,
  stats,
  updateOrder,
  updateSettings,
  validSession,
  getGiftStock,
  stockSummary,
  setPackStock,
  addPackStock,
  popPackStock,
  stockCount,
  runAutoBackup,
  listBackups,
  exportFullBackup,
  importFullBackup,
  SHOP_HOURS,
} from "./store.js";
import * as khmerSystem from "./khmerSystem.js";
import * as rielPay from "./rielPay.js"; // RielPay (rielpays.com) KHQR gateway
try { rielPay.bindSettings(() => getSettings()); } catch (_) {}
try { anajakTopup.bindSettings(() => getSettings()); } catch (_) {}
import * as khmerSystemPay from "./khmerSystemPay.js";
import * as liveChat from "./liveChat.js";
import * as wallet from "./wallet.js";
import * as khmerTopup from "./khmerTopup.js";
import * as foxTopup from "./foxTopup.js";
import * as mlbbLookup from "./mlbbLookup.js";
import * as anajakTopup from "./anajakTopup.js";
import * as bay2game from "./bay2game.js";
import * as priceWatch from "./priceWatch.js";
import * as robloxLookup from "./robloxLookup.js";
import * as robloxPayout from "./robloxPayout.js";
import * as tiktokLookup from "./tiktokLookup.js";
import * as catalog from "./catalog.js";
import dnsp from "node:dns/promises";
import net from "node:net";
import { cred, credSource, SUPPLIER_SECRET_FIELDS, SUPPLIER_PLAIN_FIELDS, publicBaseUrl, normalizeSiteUrl } from "./credentials.js";
import { isGiftCodeProduct, localCatalog, DEFAULT_LOCAL_PRODUCTS, cleanBanners, isHiddenLocal } from "./localProducts.js";
import {
  clientIp,
  clientUa,
  limit,
  globalApiShield,
  softBotGate,
  securityHeaders,
  concurrencyGuard,
  siteShield,
  checkLoginAllowed,
  recordLoginFail,
  clearLoginFails,
  assertPaymentProviderPaid,
  auditLog,
  readAuditLog,
  setSecurityAlertHandler,
  unlockIp,
  lockIp,
  isIpLocked,
  listLockedIps,
  getSecurityStats,
  adminTotpEnabled,
  adminTotpSecret,
  verifyAdminTotp,
} from "./security.js";
import { issueCsrf, csrfGuard } from "./csrf.js";
import * as branding from "./branding.js";
import * as tg from "./telegramNotify.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_ADMIN_PASSWORD = "yuki-admin-2026"; // public in the repo — never accepted in production
let ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD;

/** Constant-time string compare (hash both sides so lengths never leak). */
function safeEq(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

function isWeakAdminPassword(pw) {
  const p = String(pw || "");
  if (p.length < 12) return true;
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return true;
  if (/^yuki-admin-2026$/i.test(p)) return true;
  return false;
}
/** Private admin SPA path (no leading slash). Default: pp-console — set ADMIN_PATH on Render to hide it. */
const ADMIN_PATH = String(process.env.ADMIN_PATH || "pp-console").replace(/^\/+|\/+$/g, "") || "pp-console";
const isProd = process.env.NODE_ENV === "production";
// Render crash fix: a missing ADMIN_PASSWORD must not kill the storefront. Without a strong one the admin
// panel stays locked (random per-boot secret nobody knows); set ADMIN_PASSWORD in Render -> Environment to enable it.
if (isProd && (!process.env.ADMIN_PASSWORD || String(process.env.ADMIN_PASSWORD).trim() === DEFAULT_ADMIN_PASSWORD)) {
  console.warn("[security] WARN: ADMIN_PASSWORD is not set (or is the public default) - admin login is LOCKED until you set a strong ADMIN_PASSWORD in Render -> Environment.");
  ADMIN_PASSWORD = crypto.randomBytes(24).toString("hex");
}

/** Checkout idempotency: key -> { orderId, at } (in-memory, ~15 min) */
const checkoutIdem = new Map();
setInterval(() => {
  const cut = Date.now() - 15 * 60_000;
  for (const [k, v] of checkoutIdem) if (!v || v.at < cut) checkoutIdem.delete(k);
}, 60_000).unref?.();

const app = express();
// Number of proxy hops in front of the app: Render = 1 (default). Behind Cloudflare + Render set TRUST_PROXY=2.
const TRUST_PROXY = Number.isInteger(Number(process.env.TRUST_PROXY)) && process.env.TRUST_PROXY !== "" ? Number(process.env.TRUST_PROXY) : 1;
app.set("trust proxy", TRUST_PROXY);
app.disable("x-powered-by");
// Edge hardening (before body parse for probes)
app.use(securityHeaders(isProd));
// Security events → Telegram channel (same bot/channel as orders)
try {
  setSecurityAlertHandler(async (text) => {
    try {
      await tg.notifyChannel(text);
    } catch (e) {
      console.warn("[security→tg]", e?.message || e);
    }
  });
} catch (e) {
  console.warn("[security] alert handler", e?.message || e);
}

try {
  if (typeof tg.hydrateTelegramEnvFromSettings === "function") tg.hydrateTelegramEnvFromSettings();
  const st = typeof tg.notifyStatus === "function" ? tg.notifyStatus() : { ready: false };
  console.log("[telegram] notify status", JSON.stringify(st));
  if (!st.ready || !st.hasToken) {
    console.warn("[telegram] Orders/security will NOT reach channel until TELEGRAM_BOT_TOKEN (or Admin tgBotToken) is set");
  } else {
    tg.notifyChannel("<b>🟢 Yuki online</b>\nNotify channel ready — orders will post here.")
      .then((r) => console.log("[telegram] boot ping", r.ok ? "OK" : (r.error || r.raw)))
      .catch((e) => console.warn("[telegram] boot ping", e?.message || e));
  }
} catch (e) {
  console.warn("[telegram] status", e?.message || e);
}

try {
  const st = typeof tg.notifyStatus === "function" ? tg.notifyStatus() : { ready: false };
  console.log("[telegram] notify status", JSON.stringify(st));
  if (!st.ready || !st.hasToken) {
    console.warn("[telegram] Orders/security will NOT reach channel until TELEGRAM_BOT_TOKEN (or Admin tgBotToken) is set");
  }
} catch (e) {
  console.warn("[telegram] status", e?.message || e);
}


try {
  if (clearDiskSecretsWhenEnvSet()) console.log("[security] cleared secrets from disk (env overrides active)");
} catch (e) {
  console.warn("[security] clear disk secrets", e?.message || e);
}

app.use(softBotGate);
// Layer: concurrent connections + site-wide flood (HTML/static/API)
app.use(concurrencyGuard({ max: 30 }));
app.use(siteShield({ perMin: 180, burst: 40, burstMs: 5_000 }));
app.use(
  express.json({
    limit: "50mb" /* backups with upload images */,
    // keep the exact bytes of webhook bodies so HMAC signatures can be verified
    verify: (req, _res, buf) => {
      if (String(req.url || "").startsWith("/api/webhook/")) req.rawBody = buf.toString("utf8");
    },
  }),
);
// Origin lock (opt-in): when CF_ORIGIN_SECRET is set, only requests carrying the matching
// X-Origin-Secret header (added by a Cloudflare Transform Rule) are served, so attackers who find the
// *.onrender.com URL cannot bypass Cloudflare. Health check and payment webhooks stay reachable.
const CF_ORIGIN_SECRET = String(process.env.CF_ORIGIN_SECRET || "").trim();
if (CF_ORIGIN_SECRET) {
  const secretBuf = Buffer.from(CF_ORIGIN_SECRET);
  app.use((req, res, next) => {
    const p = req.path || "/";
    if (p === "/api/health" || p.startsWith("/api/webhook/")) return next();
    const got = Buffer.from(String(req.get("x-origin-secret") || ""));
    if (got.length === secretBuf.length && crypto.timingSafeEqual(got, secretBuf)) return next();
    return res.status(403).type("text/plain").send("Forbidden");
  });
  console.log("[security] origin lock ON (X-Origin-Secret required)");
}
app.use(cookieParser());
app.use(csrfGuard);
// DDoS / flood shields on API (stricter) — pair with Cloudflare at edge
app.use("/api/", globalApiShield({ perMin: 100, burst: 20, burstMs: 5_000 }));
app.use("/api/", limit("api", { limit: 90, windowMs: 60_000 }));
// Flood shield for HTML pages (/, /game/:id, SPA routes, *.html): static assets and /api are excluded.
// 150 page loads / min / IP is far above normal use; pair with Cloudflare at the edge.
// Daily per-IP cap on sensitive endpoints (checkout / logins). Override with env DAILY_LIMIT (default 100).
const DAILY_LIMIT = Math.max(1, Number(process.env.DAILY_LIMIT) || 100);
const pageFloodLimiter = limit("page", { limit: 150, windowMs: 60_000 });
app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  const p = req.path || "/";
  if (p.startsWith("/api/") || p.startsWith("/v2-assets/") || /\.(?!html?$)[a-z0-9]{2,5}$/i.test(p)) return next();
  return pageFloodLimiter(req, res, next);
});


function adminAuth(req, res, next) {
  const token = req.cookies?.yuki_admin || req.headers["x-admin-token"];
  if (!validSession(token)) {
    return res.status(401).json({ error: "unauthorized" });
  }
  next();
}

function newCode() {
  // Format: YUKI + 10 hex (e.g. YUKI2A1CF23C37) — no hyphen
  return `YUKI${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}

function uniqueCode() {
  let id = newCode();
  while (getOrder(id)) id = newCode();
  return id;
}

const round2 = (n) => Math.round(n * 100) / 100;

function calcCoupon(settings, code, subtotal) {
  const c = String(code || "").trim().toUpperCase();
  if (!c) return { ok: true, discount: 0, code: "" };
  const found = (settings.coupons || []).find((x) => String(x.code).toUpperCase() === c);
  if (!found) return { ok: false, error: "coupon_invalid" };
  if (subtotal < (Number(found.min) || 0)) return { ok: false, error: "coupon_min" };
  const raw = found.type === "fixed" ? Number(found.value) || 0 : (subtotal * (Number(found.value) || 0)) / 100;
  return { ok: true, discount: Math.min(subtotal, round2(raw)), code: c };
}

function publicOrder(o) {
  if (!o) return o;
  return {
    id: o.id,
    gameId: o.gameId,
    gameName: o.gameName,
    packName: o.packName,
    qty: o.qty,
    total: o.total,
    discount: o.discount,
    userId: o.userId,
    zoneId: o.zoneId,
    server: o.server,
    nickname: o.nickname,
    method: o.method,
    status: o.status,
    createdAt: o.createdAt,
    paidAt: o.paidAt || null,
    providerPaid: !!o.providerPaid,
    needsManual: !!o.needsManual,
    deliveryType: o.deliveryType || "topup",
    giftCode: o.giftCode || null,
    note: o.note || "",
    telegramId: o.telegramId || null,
  };
}

function summarizeKt(codes, statuses) {
  const vals = codes.map((c) => String(statuses[c] || "").toLowerCase());
  if (vals.length && vals.every((v) => v === "completed")) return { status: "delivered" };
  if (vals.some((v) => v === "refunded")) return { status: "failed", note: "Supplier refunded" };
  return { status: "processing" };
}

/* ---------- Auto-deliver paid stock orders that were waiting for stock ---------- */
let restockBusy = false;

function isAwaitingStock(o) {
  if (!o || o.status !== "paid") return false;
  const dt = o.deliveryType || "";
  if (dt !== "stock" && dt !== "gift_code") return false;
  return !!o.awaitingStock || /^(No stock|Partial stock)/.test(String(o.note || ""));
}

/**
 * Deliver waiting orders (oldest first) as soon as the pack has enough codes.
 * packId = only that pack (after admin adds stock); omit = sweep every pack.
 * Returns how many orders were delivered.
 */
function fulfillAwaitingStock(packId) {
  if (restockBusy) return 0;
  restockBusy = true;
  let delivered = 0;
  try {
    const want = packId == null ? null : String(packId);
    const queue = listOrders()
      .filter((o) => isAwaitingStock(o) && (want === null || String(o.packId) === want))
      .sort((a, b) => (Number(a.paidAt || a.createdAt) || 0) - (Number(b.paidAt || b.createdAt) || 0));
    const blocked = new Set(); // keep first-paid-first-served per pack
    for (const o of queue) {
      const pid = String(o.packId);
      if (blocked.has(pid)) continue;
      const qty = Math.max(1, Math.min(10, Number(o.qty) || 1));
      const have = String(o.giftCode || "").split("\n").map((x) => x.trim()).filter(Boolean);
      const need = qty - have.length;
      if (need > 0 && stockCount(pid) < need) {
        blocked.add(pid);
        continue;
      }
      const codes = have.slice();
      for (let i = 0; i < need; i++) {
        const c = popPackStock(pid);
        if (!c) break;
        codes.push(c);
      }
      if (codes.length < qty) {
        // should not happen (checked above) — keep what we got, stay in queue
        updateOrder(o.id, { giftCode: codes.join("\n"), awaitingStock: true });
        blocked.add(pid);
        continue;
      }
      const updated = updateOrder(o.id, {
        status: "delivered",
        giftCode: codes.join("\n"),
        awaitingStock: false,
        note: "Auto-delivered after restock",
        deliveredAt: Date.now(),
      });
      delivered++;
      try {
        tg.notifyOrder("delivered", updated).catch(() => {});
      } catch {}
      console.log(`[restock] auto-delivered order ${o.id} (${pid} x${qty})`);
    }
  } catch (e) {
    console.error("[restock]", e.message);
  } finally {
    restockBusy = false;
  }
  return delivered;
}

async function fulfillTopup(order, { force = false } = {}) {
  const dt = order.deliveryType || "topup";

  // Robux Send / Live Chat — queue for admin; try Robux group auto-payout when enabled
  if (dt === "live_chat" || dt === "robux_send") {
    const autoOn = dt === "robux_send" && robloxPayout.isRobuxAutoReady();
    const queued = updateOrder(order.id, {
      status: "queued",
      needsManual: true,
      note:
        dt === "robux_send"
          ? (autoOn
              ? "Robux Send — auto group payout pending…"
              : "Robux Send — MANUAL (auto off or not configured). Admin transfer via Live Chat / bot.")
          : "Live Chat / manual delivery — notify bot",
      paidAt: order.paidAt || Date.now(),
      queuedAt: Date.now(),
    });
    try {
      if (dt === "robux_send") {
        (async () => {
          let o = queued;
          try {
            const prof = await robloxLookup.lookupRobloxUsername(o.userId);
            if (prof && prof.valid) {
              o = updateOrder(o.id, {
                rbxUsername: prof.username || o.userId,
                rbxDisplayName: prof.displayName || o.nickname || "",
                rbxUserId: prof.userId != null ? String(prof.userId) : o.rbxUserId,
                rbxAvatarUrl: prof.avatarUrl || o.rbxAvatarUrl,
                rbxProfileUrl: prof.profileUrl || o.rbxProfileUrl,
                nickname: prof.displayName || o.nickname || "",
              }) || o;
            }
          } catch (e) {
            console.warn("[robux] profile enrich failed", e.message);
          }
          await tg.notifyRobuxSend(o).catch(() => {});
          if (robloxPayout.isRobuxAutoReady()) {
            try {
              const r = await robloxPayout.tryAutoRobuxSend(o);
              if (r && r.ok) {
                const done = updateOrder(o.id, {
                  status: "delivered",
                  needsManual: false,
                  note: "Auto group payout OK",
                  deliveredAt: Date.now(),
                });
                tg.notifyOrder("delivered", done || getOrder(o.id)).catch(() => {});
                console.log("[robux-auto] delivered", o.id);
              } else {
                console.warn("[robux-auto]", o.id, r && r.error, r && r.detail);
                updateOrder(o.id, {
                  note: `Robux auto failed: ${(r && r.error) || "unknown"} — manual required`,
                });
              }
            } catch (e) {
              console.warn("[robux-auto]", e.message);
              updateOrder(o.id, { note: `Robux auto error: ${e.message}` });
            }
          }
        })().catch(() => {});
      } else if (dt === "live_chat" && tg.isKaiRouteOrder(queued)) {
        tg.notifyOrder("paid", queued)
          .then((r) => {
            if (!r || !r.ok) console.warn("[telegram] Kai live_chat paid notify", queued.id, r);
            else console.log("[telegram] Kai live_chat paid notify OK", queued.id);
          })
          .catch((e) => console.warn("[telegram] Kai live_chat notify err", e.message));
      } else if (dt === "live_chat" && !tg.isKaiRouteOrder(queued)) {
        tg.notifyChannel(tg.formatRobuxSendMsg(queued)).catch(() => {});
      }
    } catch {}
    return queued;
  }

  // Stock / gift_code — auto-assign code from inventory
  if (dt === "gift_code" || dt === "stock") {
    const codes = [];
    const qty = Math.max(1, Math.min(10, Number(order.qty) || 1));
    for (let i = 0; i < qty; i++) {
      const c = popPackStock(order.packId);
      if (!c) break;
      codes.push(c);
    }
    if (codes.length >= qty) {
      return updateOrder(order.id, {
        status: "delivered",
        giftCode: codes.join("\n"),
        note: "Auto-delivered from stock",
        deliveredAt: Date.now(),
        paidAt: order.paidAt || Date.now(),
      });
    }
    if (codes.length) {
      return updateOrder(order.id, {
        status: "paid",
        giftCode: codes.join("\n"),
        note: `Partial stock (${codes.length}/${qty}) — rest will auto-deliver when restocked`,
        awaitingStock: true,
        paidAt: order.paidAt || Date.now(),
      });
    }
    return updateOrder(order.id, {
      status: "paid",
      note: "No stock — will auto-deliver when restocked",
      awaitingStock: true,
      paidAt: order.paidAt || Date.now(),
    });
  }
  const settings = getSettings();
  if (!settings.autoTopup && !force) {
    return updateOrder(order.id, { status: "paid", note: "autoTopup disabled — fulfill manually" });
  }

  // Provider: "khmer" | "fox" | "anajak" | "both"
  const pref = String(order.topupProvider || settings.topupProvider || "khmer").toLowerCase();
  const isFoxOrder =
    order.topupProvider === "fox" || order.provider === "fox" || String(order.gameId || "").startsWith("fox_");
  let useFox = false;
  let useKhmer = false;
  let useAnajakPref = false;
  if (isFoxOrder) {
    useFox = foxTopup.isFoxReady();
  } else if (pref === "anajak") {
    useAnajakPref = anajakTopup.isAnajakReady();
  } else if (pref === "fox") {
    useFox = foxTopup.isFoxReady();
  } else if (pref === "both") {
    const foxSel = settings.foxSelection?.games || {};
    const anjSel = settings.anajakSelection?.games || {};
    const slug = String(order.gameId || order.foxGame || "");
    const foxEnabled = !!(
      foxSel[slug]?.enabled ||
      foxSel[order.foxGame]?.enabled ||
      order.topupProvider === "fox" ||
      order.provider === "fox" ||
      String(order.gameId || "").startsWith("fox_")
    );
    const anjEnabled = !!(
      order.topupProvider === "anajak" ||
      order.provider === "anajak" ||
      order.anajakProductscode ||
      String(order.gameId || "").startsWith("anajak_") ||
      anjSel[slug]?.enabled ||
      anjSel[String(order.gameId || "").replace(/^anajak_/, "")]?.enabled
    );
    if (foxEnabled && foxTopup.isFoxReady()) useFox = true;
    else if (anjEnabled && anajakTopup.isAnajakReady()) useAnajakPref = true;
    else if (khmerTopup.isTopupReady()) useKhmer = true;
    else if (foxTopup.isFoxReady()) useFox = true;
  } else {
    if (order.topupProvider === "fox" || order.provider === "fox" || String(order.gameId || "").startsWith("fox_")) {
      useFox = foxTopup.isFoxReady();
    } else {
      useKhmer = khmerTopup.isTopupReady();
    }
  }

  // Never auto-API for manual delivery types
  if (order.deliveryType === "robux_send" || order.deliveryType === "live_chat") {
    return updateOrder(order.id, {
      status: "queued",
      needsManual: true,
      note: order.deliveryType === "robux_send"
        ? "Robux Send — MANUAL only (blocked auto topup path)"
        : "Live Chat — manual only",
      paidAt: order.paidAt || Date.now(),
    });
  }



  // Bay2Game (3rd supplier) — routed by the game's provider, independent of topupProvider
  if (order.topupProvider === "bay2game" || order.provider === "bay2game" || String(order.gameId || "").startsWith("b2g_")) {
    const productCode = String(order.b2gProduct || order.packId || "");
    if (!bay2game.isBay2GameReady() || !productCode) {
      return updateOrder(order.id, {
        status: "paid",
        topupProvider: "bay2game",
        note: !productCode ? "Bay2Game product missing on order — fulfill manually" : "BAY2GAME_API_KEY not set — fulfill manually",
        needsManual: true,
      });
    }
    const refs = [...(order.b2gRefs || [])];
    updateOrder(order.id, { status: "processing", topupProvider: "bay2game" });
    try {
      for (let i = refs.length; i < (order.qty || 1); i++) {
        const reference = order.qty > 1 ? `${order.id}-${i + 1}` : order.id;
        const result = await bay2game.placeOrder({
          productCode,
          playerId: order.userId,
          serverId: order.zoneId || order.serverId || undefined,
          reference,
        });
        const st = bay2game.summarizeStatus(result.status);
        if (!st.done) throw new Error(`status ${result.status || "unknown"}`);
        refs.push(reference);
        updateOrder(order.id, { b2gRefs: refs });
      }
      return updateOrder(order.id, {
        status: "done",
        paidAt: order.paidAt || Date.now(),
        providerPaid: true,
        topupProvider: "bay2game",
        b2gRefs: refs,
        note: `Bay2Game ${refs.join(", ")} · SUCCESS`,
        needsManual: false,
      });
    } catch (e) {
      return updateOrder(order.id, {
        status: "paid",
        paidAt: order.paidAt || Date.now(),
        providerPaid: true,
        topupProvider: "bay2game",
        b2gRefs: refs,
        note: `Bay2Game error after ${refs.length}/${order.qty || 1}: ${e.message} — check Bay2Game history, then fulfill manually`,
        needsManual: true,
      });
    }
  }

  if (isFoxOrder && !useFox) {
    return updateOrder(order.id, {
      status: "paid",
      paidAt: order.paidAt || Date.now(),
      providerPaid: true,
      topupProvider: "fox",
      needsManual: true,
      note: "Fox supplier not configured (Admin → Services → TopupFox UID / API Key / API Secret, or ENV FOX_TOPUP_*) — fulfill manually",
    });
  }

  if (useFox) {
    const gameCode = String(order.foxGame || order.dinoGame || order.gameId || "").replace(/^fox_/, "");
    const itemCode = String(order.foxProduct || order.dinoProduct || order.packId || "");
    if (!gameCode || !itemCode) {
      return updateOrder(order.id, {
        status: "paid",
        note: "Fox game/item missing on order — fulfill manually",
      });
    }
    try {
      const currentItemCode = await foxTopup.resolveItemCode(
        gameCode,
        [itemCode, order.packId],
        order.packName,
      );
      if (!currentItemCode) {
        throw new Error("Fox item no longer matches the current catalog; reselect the pack in Admin → Services");
      }
      updateOrder(order.id, { status: "processing", topupProvider: "fox", foxProduct: currentItemCode });
      const result = await foxTopup.placeOrder({
        gameCode,
        itemCode: currentItemCode,
        playerId: order.userId,
        serverId: order.zoneId || order.serverId || undefined,
        reference: order.id,
      });
      const remote = result.order || result.data || result;
      const st = foxTopup.summarizeFoxStatus(remote.status || remote.state);
      // summarizeFoxStatus returns { done, failed, pending } — map those to our order statuses
      const nextStatus = st.done ? "delivered" : st.failed ? "paid" : "processing";
      return updateOrder(order.id, {
        status: nextStatus,
        paidAt: order.paidAt || Date.now(),
        providerPaid: true,
        topupProvider: "fox",
        foxOrderId: remote.id || remote.order_id || null,
        foxStatus: remote.status || null,
        note: `Fox ${remote.id || remote.order_id || ""} · ${remote.status || ""}`,
        needsManual: st.failed,
        ...(st.done ? { deliveredAt: Date.now() } : {}),
      });
    } catch (e) {
      return updateOrder(order.id, {
        status: "paid",
        paidAt: order.paidAt || Date.now(),
        providerPaid: true,
        topupProvider: "fox",
        note: `Fox topup error: ${e.message} — fulfill manually`,
        needsManual: true,
      });
    }
  }

  // ── Anajak Top Up ──
  const useAnajak =
    anajakTopup.isAnajakReady() &&
    (useAnajakPref ||
      order.topupProvider === "anajak" ||
      order.provider === "anajak" ||
      order.anajakProductscode ||
      order.productscode ||
      String(order.gameId || "").startsWith("anajak_"));

  if (useAnajak) {
    const productscode = order.anajakProductscode || order.productscode || order.ktPackageId;
    const gamecode = order.anajakGamecode || order.gamecode || order.gameSlug || order.gameId || "";
    if (!productscode) {
      return updateOrder(order.id, {
        status: "paid",
        note: "Anajak productscode missing — fulfill manually",
        needsManual: true,
      });
    }
    const target = order.zoneId
      ? `${order.userId}|${order.zoneId}`
      : String(order.userId || order.target || "");
    const idtrx = String(order.id);
    const baseUrl = publicBaseUrl();
    const callback = process.env.ANAJAK_CALLBACK || (baseUrl ? baseUrl + "/api/webhook/anajak" : "");
    updateOrder(order.id, { status: "processing", topupProvider: "anajak" });
    try {
      const result = await anajakTopup.placeOrder({
        productscode,
        gamecode,
        target,
        idtrx,
        callback: callback.startsWith("http") ? callback : undefined,
      });
      const remoteStatus = anajakTopup.summarizeStatus(result.status);
      return updateOrder(order.id, {
        status: remoteStatus === "delivered" ? "delivered" : "processing",
        topupProvider: "anajak",
        anajakId: result.id || idtrx,
        anajakStatus: result.status || "processing",
        providerPaid: true,
        deliveredAt: remoteStatus === "delivered" ? Date.now() : undefined,
        note: `Anajak ${result.id || idtrx} · ${result.status || "processing"}`,
        needsManual: false,
      });
    } catch (e) {
      if (/idtrx.*exist/i.test(String(e.message || ""))) {
        // Already sent earlier (retry/double-click): keep processing, webhook will finish it
        return updateOrder(order.id, {
          status: "processing",
          topupProvider: "anajak",
          providerPaid: true,
          note: "Anajak: idtrx already exists — waiting webhook",
          needsManual: false,
        });
      }
      return updateOrder(order.id, {
        status: "paid",
        paidAt: order.paidAt || Date.now(),
        providerPaid: true,
        topupProvider: "anajak",
        note: `Anajak error: ${e.message} — fulfill manually`,
        needsManual: true,
      });
    }
  }

  if (!useKhmer) {
    return updateOrder(order.id, {
      status: "paid",
      note: "No topup provider ready (set DINO_TOPUP_API_KEY or KHMER_TOPUP_API_KEY)",
    });
  }
  if (!order.ktPackageId) {
    return updateOrder(order.id, {
      status: "paid",
      note: "Missing Khmer TopUp package id on this order — fulfill manually",
    });
  }

  const codes = [...(order.ktOrderCodes || (order.ktOrderCode ? [order.ktOrderCode] : []))];
  const statuses = { ...(order.ktStatuses || {}) };
  updateOrder(order.id, { status: "processing", topupProvider: "khmer" });

  try {
    for (let i = codes.length; i < (order.qty || 1); i++) {
      const result = await khmerTopup.placeOrder({
        packageId: order.ktPackageId,
        playerId: order.userId,
        serverId: order.zoneId || order.server || undefined,
        reference: order.qty > 1 ? `${order.id}-${i + 1}` : order.id,
      });
      codes.push(result.order_code);
      statuses[result.order_code] = result.status;
      updateOrder(order.id, { ktOrderCodes: codes, ktOrderCode: codes[0], ktStatuses: statuses });
    }
  } catch (e) {
    return updateOrder(order.id, {
      status: "paid",
      paidAt: order.paidAt || Date.now(),
      providerPaid: true,
      ktOrderCodes: codes,
      ktOrderCode: codes[0] || order.ktOrderCode,
      ktStatuses: statuses,
      note: `TopUp error after ${codes.length}/${order.qty || 1}: ${e.message} — fulfill manually`,
      needsManual: true,
    });
  }

  return updateOrder(order.id, {
    ...summarizeKt(codes, statuses),
    note: `Khmer TopUp ${codes.join(", ")}`,
  });
}

/** Fox / TopupFox orders are async: ask the supplier for the final status of a "processing" order. */
async function pollFoxStatus(order) {
  if (!order || order.topupProvider !== "fox" || order.status !== "processing") return order;
  if (!foxTopup.isFoxReady()) return order;
  try {
    const remote0 = await foxTopup.getOrder(order.foxOrderId || order.id);
    const r = remote0.order || remote0.data || remote0;
    const st = foxTopup.summarizeFoxStatus(r.status || r.state);
    if (st.done) {
      const done = updateOrder(order.id, {
        status: "delivered",
        deliveredAt: Date.now(),
        foxStatus: r.status || "success",
        needsManual: false,
        note: `Fox ${order.foxOrderId || ""} · ${r.status || "success"}`.trim(),
      });
      try { tg.notifyOrder("delivered", done || getOrder(order.id)).catch(() => {}); } catch {}
      return done || order;
    }
    if (st.failed) {
      return updateOrder(order.id, {
        status: "paid",
        foxStatus: r.status || "failed",
        needsManual: true,
        note: `Fox ${r.status || "failed"} ${r.message || r.error || ""} — fulfill manually`.replace(/\s+/g, " ").trim(),
      }) || order;
    }
    if (r.status && r.status !== order.foxStatus) return updateOrder(order.id, { foxStatus: r.status }) || order;
    return order;
  } catch (e) {
    console.warn("[fox] poll", order.id, e && e.message ? e.message : e);
    return order;
  }
}

async function pollKtStatus(order) {
  const codes = order.ktOrderCodes || (order.ktOrderCode ? [order.ktOrderCode] : []);
  if (!codes.length || !khmerTopup.isTopupReady()) return order;
  const statuses = { ...(order.ktStatuses || {}) };
  try {
    for (const code of codes) {
      if (String(statuses[code] || "").toLowerCase() === "completed") continue;
      const remote = await khmerTopup.getOrder(code);
      statuses[code] = String(remote.status || "").toLowerCase();
    }
    return updateOrder(order.id, { ktStatuses: statuses, ...summarizeKt(codes, statuses) });
  } catch {
    return order;
  }
}


app.get("/api/csrf", (req, res) => {
  const csrf = issueCsrf(res, isProd);
  res.json({ csrf });
});

app.get("/api/public-config", (_req, res) => {
  // Do not expose ADMIN_PATH here (security). Path is injected into index.html as window.__ADMIN_PATH__ only.
  res.json({ ok: true });
});


app.get("/api/ticker", (_req, res) => {
  // Everything here comes from real orders in the database — nothing is made up.
  res.set("Cache-Control", "public, max-age=10");
  try {
    const settings = getSettings();
    const all = listOrders();
    const okStatus = new Set([
      "paid", "delivered", "done", "success", "completed", "processing", "fulfilled",
    ]);
    const stamp = (o) => Number(o.paidAt || o.deliveredAt || o.createdAt) || 0;
    const real = all
      .filter((o) => okStatus.has(String(o.status || "").toLowerCase()))
      .sort((a, b) => stamp(b) - stamp(a));

    const items = real.slice(0, 30).map((o) => {
      const game = String(o.gameName || o.productName || o.serviceName || "").trim();
      const pack = String(o.packName || o.packageName || o.title || "").trim();
      const qty = Number(o.qty) > 1 ? ` ×${o.qty}` : "";
      let label = "";
      if (game && pack) label = `${game} — ${pack}${qty}`;
      else if (pack) label = `${pack}${qty}`;
      else if (game) label = `${game}${qty}`;
      else label = `Order ${String(o.id || "").slice(-6)}`;
      return {
        id: String(o.id || "").slice(-8),
        label: label.slice(0, 56),
        at: stamp(o),
      };
    });

    // Real average delivery time (payment → delivered), from the latest delivered orders
    const spans = real
      .filter((o) => o.deliveredAt && o.paidAt)
      .slice(0, 100)
      .map((o) => (Number(o.deliveredAt) - Number(o.paidAt)) / 1000)
      .filter((n) => Number.isFinite(n) && n >= 0 && n < 6 * 3600);
    const avgDeliverySec = spans.length ? Math.round(spans.reduce((a, b) => a + b, 0) / spans.length) : null;

    // Real sold count (a starting number is only added if the admin set one on purpose)
    const realCount = real.length;
    const base = Number(settings.tickerSoldBase);
    const sold = Number.isFinite(base) && base > 0 ? base + realCount : realCount;
    const soldLabel =
      (settings.tickerSoldLabel && String(settings.tickerSoldLabel).trim()) ||
      (sold > 0 ? `ការបញ្ជាទិញ — ${sold} បានលក់` : "ការបញ្ជាទិញ");

    res.json({
      ok: true,
      delivery: SHOP_HOURS,
      soldLabel,
      sold,
      avgDeliverySec,
      items, // real only — empty if no paid orders yet
    });
  } catch (e) {
    console.error("[ticker]", e);
    res.json({ ok: true, delivery: SHOP_HOURS, soldLabel: "ការបញ្ជាទិញ", sold: 0, avgDeliverySec: null, items: [] });
  }
});

const BOOT_ID = crypto.randomBytes(8).toString("hex"); // changes on every start; lets Admin prove a domain reaches THIS server
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    boot: BOOT_ID,
    name: "YUKI STORE",
    payment: rielPay.isReady(),
    topup: khmerTopup.isTopupReady(),
  });
});

app.get("/api/integrations/status", (_req, res) => {
  const s = getSettings();
  res.json({
    paymentReady: rielPay.isReady(),
    rielpayReady: rielPay.isReady("auto"),
    rielpayReadySettings: rielPay.isReady("settings"),
    rielpayReadyEnv: rielPay.isReady("env"),
    abaReady: khmerSystemPay.isPaymentReady(),
    topupReady: khmerTopup.isTopupReady() || foxTopup.isFoxReady() || bay2game.isBay2GameReady(),
    khmerTopupReady: khmerTopup.isTopupReady(),
    foxTopupReady: foxTopup.isFoxReady(),
    anajakTopupReady: anajakTopup.isAnajakReady(),
    bay2gameReady: bay2game.isBay2GameReady(),
    topupProvider: s.topupProvider || "khmer",
    autoTopup: !!s.autoTopup,
  });
});

app.get("/api/settings", (_req, res) => {
  const s = getSettings();
  res.json({
    siteName: s.siteName,
    taglineKm: s.taglineKm,
    taglineEn: s.taglineEn,
    telegram: s.telegram,
    messenger: s.messenger || "",
    announcementKm: s.announcementKm,
    announcementEn: s.announcementEn,
    maintenance: s.maintenance,
    logoUrl: s.logoUrl || "",
    bannerUrls: Array.isArray(s.bannerUrls) ? s.bannerUrls : [],
    // Never list coupon codes publicly — validate only at checkout when user types a code
    couponsEnabled: Array.isArray(s.coupons) && s.coupons.length > 0,
    specialItems: Array.isArray(s.specialItems)
      ? s.specialItems
          .filter((x) => x && x.enabled !== false)
          .sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0))
          .slice(0, 24)
          .map((x) => ({
            id: String(x.id || ""),
            title: String(x.title || "").slice(0, 80),
            titleKm: String(x.titleKm || "").slice(0, 80),
            subtitle: String(x.subtitle || "").slice(0, 100),
            price: Number(x.price) || 0,
            gameId: String(x.gameId || ""),
            packId: String(x.packId || ""),
            badge: String(x.badge || "SPECIAL").slice(0, 24),
            image: String(x.image || "").slice(0, 500),
          }))
      : [],
  });
});

/** Preview coupon discount — does not list codes; user must already know the code */
app.post("/api/coupon/preview", limit("coupon", { limit: 30, windowMs: 60_000 }), (req, res) => {
  const code = String(req.body?.code || "").trim();
  const subtotal = Number(req.body?.subtotal) || 0;
  if (!code) return res.json({ ok: true, discount: 0, code: "" });
  if (subtotal < 0 || subtotal > 1e6) return res.status(400).json({ ok: false, error: "bad_subtotal" });
  const cp = calcCoupon(getSettings(), code, subtotal);
  if (!cp.ok) return res.json({ ok: false, error: cp.error === "coupon_min" ? "min" : "bad", discount: 0 });
  res.json({ ok: true, discount: cp.discount, code: cp.code });
});

/** Which server build is live (to confirm a deploy actually took effect). */

/* ---------- In-site Live Chat ---------- */

/* ---------- Live Chat media (image + voice) — rate-limited by IP via body size ---------- */
function sniffChatMedia(b) {
  if (!Buffer.isBuffer(b) || b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.toString("ascii", 0, 4) === "GIF8") return "gif";
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "webp";
  // webm
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  // ogg
  if (b.toString("ascii", 0, 4) === "OggS") return "ogg";
  // mp4 / m4a
  if (b.toString("ascii", 4, 8) === "ftyp") return "m4a";
  return null;
}

/* Visitor uploads are capped (per IP per day + total disk) and old files are deleted automatically */
const CHAT_UPLOAD_MAX_BYTES = 300 * 1024 * 1024;
const CHAT_UPLOAD_TTL_MS = 45 * 24 * 3600 * 1000;

function chatUploadUsage() {
  let total = 0;
  try {
    for (const f of fs.readdirSync(UPLOAD_DIR)) {
      if (!f.startsWith("chat-")) continue;
      try {
        total += fs.statSync(path.join(UPLOAD_DIR, f)).size;
      } catch {}
    }
  } catch {}
  return total;
}

function pruneChatUploads() {
  try {
    const cut = Date.now() - CHAT_UPLOAD_TTL_MS;
    for (const f of fs.readdirSync(UPLOAD_DIR)) {
      if (!f.startsWith("chat-")) continue;
      const fp = path.join(UPLOAD_DIR, f);
      try {
        if (fs.statSync(fp).mtimeMs < cut) fs.unlinkSync(fp);
      } catch {}
    }
  } catch {}
}
setInterval(pruneChatUploads, 6 * 3600 * 1000).unref?.();
setTimeout(pruneChatUploads, 30 * 1000).unref?.();

app.post(
  "/api/chat/upload",
  limit("chat_upload", { limit: 8, windowMs: 60_000 }),
  limit("chat_upload_day", { limit: 40, windowMs: 24 * 3600 * 1000 }),
  express.raw({ type: () => true, limit: "3mb" }),
  (req, res) => {
  if (chatUploadUsage() > CHAT_UPLOAD_MAX_BYTES) return res.status(507).json({ error: "storage_full" });
  const ext = sniffChatMedia(req.body);
  if (!ext) return res.status(400).json({ error: "bad_file" });
  // images + audio only
  const ok = ["png", "jpg", "gif", "webp", "webm", "ogg", "m4a"].includes(ext);
  if (!ok) return res.status(400).json({ error: "bad_file" });
  if (!req.body || req.body.length < 64) return res.status(400).json({ error: "empty" });
  const name = `chat-${Date.now().toString(36)}-${crypto.randomBytes(5).toString("hex")}.${ext}`;
  try {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    fs.writeFileSync(path.join(UPLOAD_DIR, name), req.body);
  } catch (e) {
    return res.status(500).json({ error: "write_failed" });
  }
  res.json({ url: `/uploads/${name}`, type: ["webm", "ogg", "m4a"].includes(ext) ? "voice" : "image" });
});

/** Visitor chat identity = random cookie token (never the IP: CGNAT shares IPs, XFF can be forged). */
function chatToken(req, res) {
  const cur = String(req.cookies?.yuki_chat || "");
  if (/^[a-f0-9]{32}$/.test(cur)) return cur;
  const tok = crypto.randomBytes(16).toString("hex");
  res.cookie("yuki_chat", tok, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: 365 * 24 * 3600 * 1000,
    path: "/",
  });
  return tok;
}

app.post("/api/chat/session", limit("chat_session", { limit: 30, windowMs: 60_000 }), (req, res) => {
  const meta = {
    name: String(req.body?.name || "").slice(0, 80),
    orderId: String(req.body?.orderId || "").slice(0, 40),
    ip: clientIp(req),
  };
  const thread = liveChat.getOrCreateThread(chatToken(req, res), meta);
  res.json({ visitorId: thread.id, messages: thread.messages || [] });
});

app.get("/api/chat/messages", (req, res) => {
  // Always bind to the visitor's own cookie token (ignore any client-supplied thread id)
  const tid = chatToken(req, res);
  const after = Number(req.query.after || 0) || 0;
  const data = liveChat.getMessages(tid, after);
  if (!data) return res.status(404).json({ error: "not_found" });
  liveChat.markRead(tid, "user");
  res.json(data);
});

app.post("/api/chat/messages", limit("chat_msg", { limit: 20, windowMs: 60_000 }), (req, res) => {
  const tid = chatToken(req, res);
  const type = String(req.body?.type || "text");
  const text = String(req.body?.text || "").trim();
  const mediaUrl = String(req.body?.mediaUrl || "").trim();
  const duration = Number(req.body?.duration) || 0;
  if (type === "text") {
    if (!text) return res.status(400).json({ error: "invalid" });
    if (text.length > 2000) return res.status(400).json({ error: "too_long" });
  } else if (type === "image" || type === "voice") {
    if (!/^\/uploads\/chat-[\w.-]{1,120}$/.test(mediaUrl) || mediaUrl.includes("..")) {
      return res.status(400).json({ error: "bad_media" });
    }
  } else {
    return res.status(400).json({ error: "bad_type" });
  }
  const msg = liveChat.postUserMessage(
    tid,
    { type, text, mediaUrl, duration },
    { name: req.body?.name, orderId: req.body?.orderId, ip: clientIp(req) },
  );
  if (!msg) return res.status(400).json({ error: "invalid" });
  res.json({ ok: true, message: msg });
});

app.get("/api/admin/chat/threads", adminAuth, (_req, res) => {
  res.json({ threads: liveChat.listThreads() });
});

app.get("/api/admin/chat/:id", adminAuth, (req, res) => {
  const data = liveChat.getMessages(req.params.id, 0);
  if (!data) return res.status(404).json({ error: "not_found" });
  liveChat.markRead(req.params.id, "admin");
  res.json(data);
});


app.post("/api/admin/livechat/wipe", adminAuth, (_req, res) => {
  liveChat.clearAllThreads();
  auditLog("chat_clear_all", { via: "livechat_wipe" });
  res.json({ ok: true, cleared: true });
});

app.post("/api/admin/chat/clear-all", adminAuth, (_req, res) => {
  liveChat.clearAllThreads();
  auditLog("chat_clear_all", {});
  res.json({ ok: true, cleared: true });
});

app.post("/api/admin/chat/:id", adminAuth, (req, res) => {
  const type = String(req.body?.type || "text");
  const text = String(req.body?.text || "").trim();
  const mediaUrl = String(req.body?.mediaUrl || req.body?.url || "").trim();
  const duration = Number(req.body?.duration) || 0;
  if (type === "text" && !text) return res.status(400).json({ error: "empty" });
  if ((type === "image" || type === "voice") && !/^\/uploads\/[\w.-]{1,120}$/.test(mediaUrl)) {
    return res.status(400).json({ error: "bad_media" });
  }
  const msg = liveChat.postAgentMessage(req.params.id, { type, text, mediaUrl, duration });
  if (!msg) return res.status(404).json({ error: "not_found" });
  res.json({ ok: true, message: msg });
});


app.delete("/api/admin/chat/:id", adminAuth, (req, res) => {
  const ok = liveChat.deleteThread(req.params.id);
  if (!ok) return res.status(404).json({ error: "not_found" });
  auditLog("chat_delete", { id: req.params.id });
  res.json({ ok: true });
});


app.get("/api/version", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({
    build: "v2.0.0",
    usernameRequiredIds: String(process.env.USERNAME_REQUIRED_IDS || ""),
  });
});

/** Games + packages the admin selected from Khmer TopUp (prices include markup). */
/* 👍 likes: GET all counts, POST {gameId,on} toggles this visitor's vote */
app.get("/api/likes", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ likes: getLikes() });
});
app.post("/api/like", limit("like", { limit: 30, windowMs: 60_000 }), (req, res) => {
  const gameId = String(req.body?.gameId || "").trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(gameId)) return res.status(400).json({ error: "bad_game" });
  const voter = crypto
    .createHash("sha256")
    .update(String(req.ip || "") + "|" + String(req.headers["user-agent"] || "").slice(0, 120))
    .digest("hex")
    .slice(0, 24);
  try {
    res.json({ ok: true, ...setLike(gameId, voter, !!req.body?.on) });
  } catch (e) {
    res.status(500).json({ error: "like_failed" });
  }
});


/** Alpine header search — shape expected by public/html index (image_url, status, url, code). */
app.get("/api/search-games", async (req, res) => {
  try {
    const q = String(req.query.q || req.query.query || "").trim().toLowerCase();
    if (q.length < 1) return res.json([]);
    const settings = getSettings();
    let games = await catalog.publicCatalog();
    const tgUser = tg.readTgSession(req.cookies?.yuki_tg);
    const applied = catalog.applyResellerToCatalog(games, settings, tgUser);
    games = applied.games || games || [];
    const list = games.filter((g) => {
      if (g.open === false) return false;
      const blob = [g.id, g.name, g.nameKm, g.mark, g.code].map((x) => String(x || "").toLowerCase()).join(" ");
      return blob.includes(q);
    }).slice(0, 20);
    res.json(
      list.map((g) => ({
        id: g.id,
        name: g.name || g.nameKm || g.id,
        code: String(g.mark || g.id || "").slice(0, 8).toUpperCase(),
        image_url: g.image || g.icon || "",
        status: g.open !== false,
        url: "/game/" + encodeURIComponent(g.id),
      }))
    );
  } catch (e) {
    console.warn("[search-games]", e.message);
    res.json([]);
  }
});

app.get("/api/catalog", async (req, res) => {
  try {
    const settings = getSettings();
    const t0 = Date.now();
    let games = await catalog.publicCatalog();
    const tgUser = tg.readTgSession(req.cookies?.yuki_tg);
    const applied = catalog.applyResellerToCatalog(games, settings, tgUser);
    // Short browser/CDN cache — catalog changes are admin-side, 15s is fine
    res.setHeader("Cache-Control", "public, max-age=15, stale-while-revalidate=60");
    res.setHeader("X-Catalog-Ms", String(Date.now() - t0));
    res.json({
      games: applied.games,
      isReseller: applied.isReseller,
      resellerUsername: applied.isReseller ? (tgUser?.username || tgUser?.id || null) : null,
    });
  } catch (e) {
    res.status(502).json({ games: [], error: "catalog_unavailable", message: e.message });
  }
});

app.post("/api/verify", limit("verify", { limit: 15, windowMs: 60_000 }), async (req, res) => {
  const { slug, playerId, serverId } = req.body || {};
  if (!slug || !playerId) return res.status(400).json({ result: "incomplete", message: "slug and playerId required" });
  try {
    let game = await catalog.findGame(slug);
    if (!game) {
      // Fox / Bay2Game games are not in the Khmer storefront — look in the merged public catalog
      try {
        game = (await catalog.publicCatalog()).find((g) => String(g.id) === String(slug)) || null;
      } catch {}
    }
    if (!game) return res.status(404).json({ result: "unknown", error: "game_unavailable", message: "Game not found" });

    // Fox Topup: real player lookup
    if (game.provider === "fox" && foxTopup.isFoxReady()) {
      try {
        const d = await foxTopup.checkId(game.foxId || game.slug, playerId, serverId);
        const x = d && typeof d === "object" ? (d.data && typeof d.data === "object" ? { ...d, ...d.data } : d) : {};
        const nick = x.nickname || x.username || x.player_name || x.name || x.account_name || x.playerName || "";
        const bad = x.valid === false || x.success === false || x.found === false || x.status === "error" || x.status === "invalid";
        if (!bad && (nick || x.valid === true || x.success === true || x.found === true)) {
          return res.json({ result: "valid", valid: true, nickname: String(nick || playerId), region: x.region || null, provider: "fox" });
        }
        // MLBB: Fox often returns invalid even when ID is real — fall back to nickname API
        if (mlbbLookup.isMlbbGame(game) && serverId) {
          const ml = await mlbbLookup.lookupMlbbNickname(playerId, serverId);
          if (ml.ok && ml.nickname) {
            return res.json({
              result: "valid",
              valid: true,
              nickname: ml.nickname,
              region: ml.region || null,
              provider: "mlbb_fallback",
            });
          }
          if (ml.error === "not_found") {
            return res.json({ result: "invalid", valid: false, message: "Invalid ID", provider: "mlbb_fallback" });
          }
        }
        if (bad) return res.json({ result: "invalid", valid: false, message: x.message || x.error || "Invalid ID", provider: "fox" });
        return res.json({ result: "valid", valid: true, soft: true, nickname: String(playerId), message: "ID accepted — you can pay", provider: "fox" });
      } catch (e) {
        const st = Number(e.status) || 0;
        // MLBB fallback on Fox HTTP error
        if (mlbbLookup.isMlbbGame(game) && serverId) {
          try {
            const ml = await mlbbLookup.lookupMlbbNickname(playerId, serverId);
            if (ml.ok && ml.nickname) {
              return res.json({
                result: "valid",
                valid: true,
                nickname: ml.nickname,
                region: ml.region || null,
                provider: "mlbb_fallback",
              });
            }
            if (ml.error === "not_found") {
              return res.json({ result: "invalid", valid: false, message: "Invalid ID", provider: "mlbb_fallback" });
            }
          } catch (_) {}
        }
        if (st === 400 || st === 404 || st === 422) {
          return res.json({ result: "invalid", valid: false, message: (e.data && (e.data.message || e.data.error)) || "Invalid ID", provider: "fox" });
        }
        console.warn("[verify] fox lookup failed:", e.message);
        return res.json({ result: "unverified", valid: false, soft: true, nickname: String(playerId), message: "Could not check right now — you can still pay with this ID", provider: "fox" });
      }
    }
    // MLBB games without Fox (or Fox not configured): still resolve nickname
    if (mlbbLookup.isMlbbGame(game) && serverId) {
      try {
        const ml = await mlbbLookup.lookupMlbbNickname(playerId, serverId);
        if (ml.ok && ml.nickname) {
          return res.json({
            result: "valid",
            valid: true,
            nickname: ml.nickname,
            region: ml.region || null,
            provider: "mlbb_fallback",
          });
        }
        if (ml.error === "not_found") {
          return res.json({ result: "invalid", valid: false, message: "Invalid ID", provider: "mlbb_fallback" });
        }
      } catch (e) {
        console.warn("[verify] mlbb fallback", e.message || e);
      }
    }
    // Bay2Game has no player-lookup endpoint — accept the entered ID
    if (game.provider === "bay2game") {
      const raw = String(playerId || "").trim();
      if (raw.length >= 2) return res.json({ result: "valid", valid: true, soft: true, nickname: raw, message: "ID accepted — you can pay", provider: "bay2game" });
      return res.json({ result: "invalid", valid: false, message: "Enter a valid ID" });
    }
    // Anajak has no player-lookup endpoint, and Fox without credentials cannot look anyone up: the Khmer
    // supplier lookup below would only fail for these slugs, so accept the ID as entered.
    if (game.provider === "anajak" || (game.provider === "fox" && !foxTopup.isFoxReady())) {
      const raw = String(playerId || "").trim();
      if (raw.length >= 2) return res.json({ result: "valid", valid: true, soft: true, nickname: raw, message: "ID accepted — you can pay", provider: game.provider });
      return res.json({ result: "invalid", valid: false, message: "Enter a valid ID" });
    }
    // Closed local product may still be sold via Dino/Khmer on Home — allow Check ID
    if (game.open === false) {
      const slugL0 = String(game.id || slug).toLowerCase();
      const nameL0 = String(game.name || "").toLowerCase();
      const looksRbx =
        game.deliveryType === "robux_send" ||
        slugL0.includes("roblox") ||
        slugL0.includes("robux") ||
        slugL0.includes("rbx") ||
        nameL0.includes("roblox") ||
        nameL0.includes("robux");
      if (!looksRbx) {
        return res.status(404).json({ result: "unknown", error: "game_unavailable" });
      }
      // treat as open for verification only
      game = { ...game, open: true };
    }

    const slugL = String(game.id || slug).toLowerCase();
    const nameL = String(game.name || "").toLowerCase();
    const isTikTok =
      slugL.includes("tiktok") ||
      nameL.includes("tiktok") ||
      String(game.nameKm || "").toLowerCase().includes("tiktok");
    const isRoblox =
      game.deliveryType === "robux_send" ||
      (game.provider === "dino" && (slugL.includes("roblox") || slugL.includes("robux") || slugL.includes("rbx"))) ||
      slugL.includes("roblox") ||
      slugL.includes("robux") ||
      slugL.includes("rbx") ||
      nameL.includes("roblox") ||
      nameL.includes("robux") ||
      nameL.includes("rbx");

    // Telegram Premium / Stars / TG username — no external game lookup
    const isTelegram =
      slugL.includes("telegram") ||
      slugL.includes("tg-premium") ||
      slugL.includes("tg_premium") ||
      slugL.includes("tg-stars") ||
      slugL.includes("tg_stars") ||
      slugL.includes("tgstar") ||
      nameL.includes("telegram") ||
      nameL.includes("tg premium") ||
      nameL.includes("tg stars") ||
      nameL.includes("telegram stars") ||
      String(game.nameKm || "").toLowerCase().includes("telegram");
    if (isTelegram) {
      const raw = String(playerId || "").trim();
      const u = raw.replace(/^@/, "");
      // Telegram usernames: 5–32 chars, A–Z, 0–9, underscore
      if (/^[A-Za-z0-9_]{5,32}$/.test(u)) {
        return res.json({
          result: "valid",
          valid: true,
          nickname: "@" + u,
          provider: "telegram",
          message: "Telegram @" + u,
        });
      }
      // Numeric Telegram user id
      if (/^\d{5,15}$/.test(u)) {
        return res.json({
          result: "valid",
          valid: true,
          nickname: u,
          provider: "telegram",
          message: "Telegram ID " + u,
        });
      }
      return res.json({
        result: "invalid",
        valid: false,
        message: "Invalid Telegram username (5–32 letters/numbers/_)",
        provider: "telegram",
      });
    }

    // TikTok Khmer: accept @username OR video URL
    if (isTikTok) {
      try {
        const rawIn = String(playerId || "").trim();
        // Plain TikTok username (with or without @) — allowed for every order
        const userOnly = rawIn.replace(/^@/, "");
        const looksUsername =
          !!userOnly &&
          !/\s/.test(userOnly) &&
          !/^https?:\/\//i.test(rawIn) &&
          !/tiktok\.com/i.test(rawIn) &&
          /^[A-Za-z0-9._]{2,24}$/.test(userOnly);
        if (looksUsername) {
          return res.json({
            result: "valid",
            valid: true,
            nickname: "@" + userOnly,
            provider: "tiktok",
            tiktok: {
              username: userOnly,
              displayName: userOnly,
              authorUrl: "https://www.tiktok.com/@" + userOnly,
              from: "username",
            },
          });
        }
        const tt = await tiktokLookup.lookupTikTokLink(playerId);
        const looksTikTokUrl = /tiktok\.com\//i.test(String(playerId));
        if (!tt || !tt.valid) {
          // A well-formed TikTok link whose @username we could not read (TikTok often blocks
          // server look-ups of short vt./vm. links) must not block the customer: soft result.
          if (looksTikTokUrl) {
            console.warn("[tiktok] verify unresolved:", String(playerId).slice(0, 120), tt && tt.message);
            return res.json({
              result: "unverified",
              valid: false,
              soft: true,
              message: "Link accepted ✓ — we could not read the username, you can still pay",
              provider: "tiktok",
            });
          }
          return res.json({
            result: "invalid",
            valid: false,
            message: "បញ្ចូល @username TikTok ឬ link វីដេអូ (tiktok.com/…)",
            provider: "tiktok",
          });
        }
        if (!tt.username && !tt.displayName) {
          return res.json({
            result: "unverified",
            valid: false,
            soft: true,
            message: "Link accepted ✓ — we could not read the username, you can still pay",
            provider: "tiktok",
            tiktok: tt,
          });
        }
        return res.json({
          result: "valid",
          valid: true,
          nickname: tt.displayName || tt.username,
          provider: "tiktok",
          tiktok: {
            username: tt.username,
            displayName: tt.displayName,
            authorUrl: tt.authorUrl,
            thumbnail: tt.thumbnail,
            avatarUrl: tt.avatarUrl || null,
            title: tt.title,
            resolvedUrl: tt.resolvedUrl || tt.inputUrl,
            inputUrl: tt.inputUrl,
          },
        });
      } catch (e) {
        return res.json({ result: "unknown", error: e.message, provider: "tiktok" });
      }
    }

    // Roblox: always enrich with public profile (avatar + display name)
    let rbx = null;
    if (isRoblox) {
      try {
        rbx = await robloxLookup.lookupRobloxUsername(playerId);
      } catch (e) {
        rbx = { valid: false, message: e.message };
      }
    }

    const pref = String(getSettings().topupProvider || "khmer").toLowerCase();
    let supplier = null;
    try {
      if (!supplier && khmerTopup.isTopupReady() && !isRoblox) {
        const data = await khmerTopup.verifyAccount(slug, playerId, serverId);
        const result = data.result || (data.valid ? "valid" : data.valid === false ? "invalid" : "unknown");
        return res.json({ ...data, result: result === "ok" ? "valid" : result });
      }
    } catch (e) {
      if (!isRoblox) {
        const st = Number(e.status) || 0;
        if (st === 400 || st === 404 || st === 422) {
          return res.json({ result: "invalid", valid: false, message: (e.data && (e.data.message || e.data.error)) || "Invalid ID" });
        }
        // supplier down / timeout / 5xx: do not block the customer
        console.warn("[verify] khmer check failed:", slug, e.message);
        return res.json({ result: "unverified", valid: false, soft: true, nickname: String(playerId), message: "Could not check right now — you can still pay with this ID" });
      }
    }

    if (isRoblox) {
      // Prefer public Roblox profile; if Roblox API blocked, accept Dino check-id when valid
      if (rbx?.valid) {
        return res.json({
          result: "valid",
          valid: true,
          nickname: supplier?.nickname || rbx.displayName || rbx.username,
          region: supplier?.region || null,
          message: supplier?.message || null,
          provider: supplier?.provider || "roblox",
          roblox: {
            userId: rbx.userId,
            username: rbx.username,
            displayName: rbx.displayName,
            verified: !!rbx.verified,
            created: rbx.created || null,
            about: rbx.about || "",
            avatarUrl: rbx.avatarUrl || null,
            friends: rbx.friends,
            followers: rbx.followers,
            followings: rbx.followings,
            profileUrl: rbx.profileUrl || null,
          },
        });
      }
      if (supplier && supplier.valid === true) {
        const uname = String(playerId || "").trim().replace(/^@/, "");
        return res.json({
          result: "valid",
          valid: true,
          nickname: supplier.nickname || uname,
          region: supplier.region || null,
          message: supplier.message || null,
          provider: supplier.provider || "roblox",
          roblox: {
            userId: null,
            username: uname,
            displayName: supplier.nickname || uname,
            verified: false,
            created: null,
            about: "",
            avatarUrl: null,
            friends: null,
            followers: null,
            followings: null,
            profileUrl: uname ? `https://www.roblox.com/search/users?keyword=${encodeURIComponent(uname)}` : null,
          },
        });
      }
      if (rbx?.unavailable) {
        return res.json({
          result: "unknown",
          valid: false,
          message: rbx.message || "Roblox lookup unavailable",
          provider: "roblox",
        });
      }
      return res.json({
        result: "invalid",
        valid: false,
        message: rbx?.message || supplier?.message || "Invalid Roblox username",
        provider: supplier?.provider || "roblox",
      });
    }


    if (supplier) {
      return res.json({
        result: supplier.valid ? "valid" : "invalid",
        valid: supplier.valid,
        nickname: supplier.nickname,
        region: supplier.region,
        message: supplier.message,
        provider: supplier.provider,
      });
    }

    if (!khmerTopup.isTopupReady() && !foxTopup.isFoxReady() && !bay2game.isBay2GameReady()) {
      // Still accept ID for local/manual delivery — admin fulfills
      const raw = String(playerId || "").trim();
      if (raw.length >= 2) {
        return res.json({
          result: "valid",
          valid: true,
          soft: true,
          nickname: raw,
          message: "ID accepted",
          provider: "local",
        });
      }
      return res.status(503).json({ result: "unknown", error: "topup_not_configured" });
    }
    // No supplier check for this game — accept player ID as entered
    const rawId = String(playerId || "").trim();
    if (rawId.length >= 2) {
      return res.json({
        result: "valid",
        valid: true,
        soft: true,
        nickname: rawId,
        message: "ID accepted",
        provider: "none",
      });
    }
    return res.json({ result: "unknown", message: "no_check" });
  } catch (e) {
    return res.json({ result: "unknown", error: e.message });
  }
});


app.get("/api/auth/telegram/config", (_req, res) => {
  const botUsername = tg.botUsername() || null;
  const ready = tg.isLoginReady();
  res.set("Cache-Control", "no-store");
  res.json({
    ok: Boolean(botUsername),
    botUsername,
    configured: ready,
    hasToken: Boolean(typeof tg.botToken === "function" ? tg.botToken() : false),
  });
});

/** Natsu-compatible start: returns oauth.telegram.org URL + our callback (popup / full-page). */
let _tgBotIdCache = { at: 0, id: null };
async function resolveTelegramBotId() {
  if (_tgBotIdCache.id && Date.now() - _tgBotIdCache.at < 3600_000) return _tgBotIdCache.id;
  const token = typeof tg.botToken === "function" ? tg.botToken() : "";
  if (!token) return null;
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/getMe`, { signal: AbortSignal.timeout(8000) });
    const d = await r.json();
    const id = d?.result?.id != null ? String(d.result.id) : null;
    if (id) _tgBotIdCache = { at: Date.now(), id };
    return id;
  } catch (e) {
    console.warn("[tg-login] getMe failed:", e.message);
    return _tgBotIdCache.id;
  }
}
/** Share the login cookie across apex + www so login survives host changes. */
function tgCookieDomain(req) {
  const env = String(process.env.COOKIE_DOMAIN || "").trim();
  if (env) return env;
  const host = String(req.headers["x-forwarded-host"] || req.get("host") || "").split(",")[0].trim().split(":")[0].toLowerCase();
  return undefined; // set COOKIE_DOMAIN to share the login cookie across apex + www
}
app.get("/api/auth/telegram/start", limit("tglogin", { limit: 30, windowMs: 60_000 }), async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!tg.isLoginReady()) return res.status(503).json({ error: "not_configured" });
  const botId = await resolveTelegramBotId();
  if (!botId || !/^\d{6,20}$/.test(botId)) {
    return res.status(503).json({ error: "bot_id_unavailable", hint: "Check TELEGRAM_BOT_TOKEN" });
  }
  const proto = (req.headers["x-forwarded-proto"] || req.protocol || "https").toString().split(",")[0].trim() || "https";
  let host = (req.headers["x-forwarded-host"] || req.get("host") || "").toString().split(",")[0].trim();
  // Canonical site for OAuth (www) — BotFather domain must match this host
  const publicUrl = publicBaseUrl();
  if (publicUrl) {
    try {
      const pu = new URL(publicUrl);
      host = pu.host;
    } catch {}
  }
  const origin = `${proto === "http" && !host.includes("localhost") ? "https" : proto}://${host}`;
  const callback = `${origin}/api/auth/telegram/callback`;
  let returnTo = String(req.query.return_to || "").trim() || `${origin}/`;
  try {
    const u = new URL(returnTo, origin);
    if (u.origin !== origin) returnTo = `${origin}/`;
    else {
      u.hash = "";
      returnTo = u.toString();
    }
  } catch {
    returnTo = `${origin}/`;
  }
  // Store return path in cookie so callback can bounce user back to game page
  res.cookie("yuki_tg_return", returnTo, {
    domain: tgCookieDomain(req),
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: 10 * 60 * 1000,
    path: "/",
  });
  const authorization_url =
    `https://oauth.telegram.org/auth?bot_id=${encodeURIComponent(botId)}` +
    `&origin=${encodeURIComponent(origin)}` +
    `&request_access=write` +
    `&return_to=${encodeURIComponent(callback)}`;
  res.json({
    ok: true,
    authorization_url,
    callback_url: callback,
    bot_id: botId,
    botUsername: tg.botUsername(),
  });
});

function setTgCookie(res, user, req) {
  const token = tg.signTgSession(user);
  // drop any old host-only cookie so it can't shadow the shared one
  res.clearCookie("yuki_tg", { path: "/" });
  res.cookie("yuki_tg", token, {
    domain: req ? tgCookieDomain(req) : undefined,
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: 30 * 24 * 3600 * 1000,
    path: "/",
  });
}

app.post("/api/auth/telegram", limit("tglogin", { limit: 20, windowMs: 60_000 }), limit("tglogin_day", { limit: DAILY_LIMIT, windowMs: 86_400_000 }), (req, res) => {
  const v = tg.verifyTelegramLogin(req.body || {});
  if (!v.ok) {
    console.warn("[tg-login]", v.error, req.body?.id);
    return res.status(401).json({ error: v.error || "unauthorized" });
  }
  setTgCookie(res, v.user, req);
  auditLog("tg_login", { tgId: v.user.id, username: v.user.username, ip: clientIp(req) });
  res.json({ ok: true, user: v.user });
});

/** Redirect-based login (more reliable on mobile / when embed widget stays blank) */
app.get("/api/auth/telegram/callback", limit("tglogin", { limit: 30, windowMs: 60_000 }), (req, res) => {
  // oauth.telegram.org returns the result in the URL fragment (#tgAuthResult=...), which the
  // server never sees. Serve a tiny page that reads it and POSTs it to /api/auth/telegram.
  if (!req.query.hash) {
    res.set("Cache-Control", "no-store");
    return res.type("html").send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Login…</title>
<body style="background:#474342;color:#e8f1ff;font-family:system-ui;display:grid;place-items:center;min-height:100vh;margin:0"><p id="m">កំពុង Login…</p>
<script>(function(){var m=document.getElementById('m');function bad(r){location.replace('/login.html?tg_login=fail&reason='+encodeURIComponent(r)+'&domain='+encodeURIComponent(location.host));}
try{var h=new URLSearchParams(location.hash.slice(1)).get('tgAuthResult');if(!h)return bad('no_result');
var d=JSON.parse(atob(h.replace(/-/g,'+').replace(/_/g,'/')));
fetch('/api/auth/telegram',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)})
.then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j}})}).then(function(x){if(!x.ok)return bad(x.j&&x.j.error||'fail');location.replace('/?tg_login=ok');}).catch(function(){bad('network')});
}catch(e){bad('parse')}})();</script></body>`);
  }
  const v = tg.verifyTelegramLogin(req.query || {});
  if (!v.ok) {
    console.warn("[tg-login-callback]", v.error, req.query?.id);
    return res.redirect(
      "/login.html?tg_login=fail&reason=" + encodeURIComponent(v.error || "fail") +
      "&domain=" + encodeURIComponent((req.headers["x-forwarded-host"] || req.get("host") || "").toString().split(",")[0].trim())
    );
  }
  setTgCookie(res, v.user, req);
  auditLog("tg_login", { tgId: v.user.id, username: v.user.username, ip: clientIp(req), via: "callback" });
  let dest = "/?tg_login=ok";
  try {
    const ret = String(req.cookies?.yuki_tg_return || "").trim();
    if (ret) {
      const u = new URL(ret, `${req.protocol}://${req.get("host")}`);
      const host = (req.headers["x-forwarded-host"] || req.get("host") || "").toString().split(",")[0].trim();
      if (u.host === host || false) {
        u.searchParams.set("tg_login", "ok");
        dest = u.pathname + u.search + u.hash;
      }
    }
  } catch {}
  res.clearCookie("yuki_tg_return", { path: "/" });
  res.redirect(dest);
});
app.get("/api/auth/me", (req, res) => {
  const user = tg.readTgSession(req.cookies?.yuki_tg);
  if (!user) return res.json({ ok: false, user: null });
  const w = wallet.getWallet(user);
  res.json({ ok: true, user, wallet: { balance: w.balance } });
});

app.get("/api/wallet", (req, res) => {
  const user = tg.readTgSession(req.cookies?.yuki_tg);
  if (!user) return res.status(401).json({ error: "login_required" });
  const w = wallet.getWallet(user);
  res.json({ ok: true, balance: w.balance, history: w.history });
});

/** Create QR top-up into user wallet (min $1). */
app.post("/api/wallet/topup", limit("checkout", { limit: 8, windowMs: 60_000 }), async (req, res) => {
  try {
    const user = tg.readTgSession(req.cookies?.yuki_tg);
    if (!user) return res.status(401).json({ error: "login_required" });
    const amount = Math.round((Number(req.body?.amount) || 0) * 100) / 100;
    if (!(amount >= 1) || amount > 500) {
      return res.status(400).json({ error: "bad_amount", detail: "Min $1 · Max $500" });
    }
    if (!rielPay.isReady("env")) {
      return res.status(503).json({ error: "not_configured" });
    }
    const id = `YUKIW${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
    const order = createOrder({
      id,
      status: "pending",
      gameId: "wallet-topup",
      gameName: "Wallet Top-up",
      packId: "wallet-topup",
      packName: `Top-up $${amount.toFixed(2)}`,
      qty: 1,
      unitPrice: amount,
      total: amount,
      payAmount: amount,
      payCurrency: "USD",
      playerId: String(user.username || user.id || ""),
      deliveryType: "wallet_topup",
      walletTopup: true,
      tgUserId: String(user.id || ""),
      tgUsername: user.username || "",
      method: "wallet_topup",
      ip: clientIp(req),
      createdAt: Date.now(),
    });

    // Single payment API: Render RIELPAY_API_KEY only
    let chosenKeySource = "env";

    let qr = null;
    let lastErr = "";
    let usedGateway = "";
    const uname = String(user.username || user.id || "wallet");
    const payDesc = `Wallet top-up $${amount.toFixed(2)}`;

    async function tryRiel(source) {
      if (!rielPay.isReady(source)) {
        return { success: false, error: source === "settings" ? "missing_settings_key" : "missing_env_key" };
      }
      const raw = await rielPay.createPayment(amount, id, payDesc, { keySource: source });
      // rielPay returns snake_case (transaction_id, qr_image …) — same fields as /api/checkout/create.
      // Using the wrong key made transactionId fall back to our own order id, so the provider
      // could never confirm the payment and the wallet was never credited.
      if (raw && raw.success === true && raw.transaction_id) {
        return {
          success: true,
          keySource: source,
          transactionId: raw.transaction_id,
          qrImage: raw.qr_image || "",
          qrString: raw.qr_string || "",
          deeplink: raw.open_aba_url || raw.deeplink || raw.pay_url || "",
          payUrl: raw.pay_url || "",
          currency: raw.currency || "USD",
          chargedAmount: raw.charged_amount,
          expiresAt: raw.expires_at || null,
          raw,
        };
      }
      return { success: false, error: (raw && raw.error) || "riel_fail", raw };
    }

    {
      const r = await tryRiel("env");
      if (r.success) {
        qr = r;
        usedGateway = "rielpay";
      } else {
        lastErr = r.error || lastErr;
        console.warn("[wallet/topup] riel fail", lastErr);
      }
    }

    if (!qr || !qr.success) {
      updateOrder(id, { status: "failed", note: lastErr || "qr_failed" });
      return res.status(502).json({ error: "qr_failed", detail: lastErr || "qr_failed" });
    }
    // QR lifetime: 10 minutes (override with QR_EXPIRE_SEC). An earlier provider expiry is honoured.
    const QR_EXPIRE_SEC = Math.max(60, Number(process.env.QR_EXPIRE_SEC || 600) || 600);
    const maxExp = Date.now() + QR_EXPIRE_SEC * 1000;
    let expiresAt = qr.expiresAt;
    if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) > maxExp || Date.parse(expiresAt) < Date.now()) expiresAt = new Date(maxExp).toISOString();
    const updated = updateOrder(id, {
      transactionId: qr.transactionId,
      payCurrency: qr.currency || "USD",
      payAmount: qr.chargedAmount != null ? qr.chargedAmount : amount,
      payUrl: qr.payUrl || "",
      deeplink: qr.deeplink || "",
      openAbaUrl: qr.deeplink || "",
      expiresAt,
      qrImage: qr.qrImage || "",
      qrString: qr.qrString || "",
      paymentGateway: usedGateway || "rielpay",
      paymentKeySource: chosenKeySource,
      // Wallet must auto-credit when paid — do not hold settings-slot as unpaid forever
      holdUnpaid: false,
      needsManual: false,
      abaDeeplink: qr.deeplink || "",
    });
    auditLog("wallet_topup_create", { id, amount, tg: user.id });
    res.json({
      ok: true,
      orderId: updated.id,
      total: amount,
      balance: wallet.getWallet(user).balance,
      qrImage: updated.qrImage,
      qrString: updated.qrString,
      transactionId: updated.transactionId,
      abaDeeplink: updated.abaDeeplink || "",
      expiresAt: updated.expiresAt,
      paymentGateway: updated.paymentGateway,
    });
  } catch (e) {
    console.error("[wallet/topup]", e);
    res.status(500).json({ error: "server", detail: e.message });
  }
});

app.get("/api/wallet/topup/:id/status", limit("paystatus", { limit: 30, windowMs: 60_000 }), async (req, res) => {
  const user = tg.readTgSession(req.cookies?.yuki_tg);
  if (!user) return res.status(401).json({ error: "login_required" });
  let order = getOrder(req.params.id);
  if (!order || !order.walletTopup) return res.status(404).json({ error: "not_found" });
  if (String(order.tgUserId) !== String(user.id)) return res.status(403).json({ error: "forbidden" });
  order = await tryConfirmPayment(order, { source: "wallet_status", ip: clientIp(req) });
  const w = wallet.getWallet(user);
  res.json({
    ok: true,
    status: order.status,
    paid: order.status === "paid" || order.status === "completed",
    balance: w.balance,
    orderId: order.id,
  });
});
app.post("/api/auth/logout", (req, res) => {
  res.clearCookie("yuki_tg", { path: "/" });
  const cd = tgCookieDomain(req);
  if (cd) res.clearCookie("yuki_tg", { path: "/", domain: cd });
  res.json({ ok: true });
});

app.post("/api/checkout/create", limit("checkout", { limit: 8, windowMs: 60_000 }), limit("checkout_day", { limit: DAILY_LIMIT, windowMs: 86_400_000 }), async (req, res, next) => {
  try {
  const body = req.body || {};
  const settings = getSettings();
  if (settings.maintenance) {
    return res.status(503).json({ error: "maintenance" });
  }
  if (!rielPay.isReady("env")) {
    return res.status(503).json({
      error: "not_configured",
      detail: "Payment not ready — set RIELPAY_API_KEY on the server",
    });
  }
  if (!body.gameId || !body.packId) {
    return res.status(400).json({ error: "invalid" });
  }

  // Idempotency: same key within ~15 min returns the same still-pending order/QR
  const idemRaw = String(body.idempotencyKey || "").trim().slice(0, 160);
  if (idemRaw) {
    const hit = checkoutIdem.get(`${clientIp(req)}:${idemRaw}`);
    const prev = hit ? getOrder(hit.orderId) : null;
    if (prev && prev.status === "pending" && prev.qrImage) {
      return res.json({
        order: publicOrder(prev),
        payment: {
          transactionId: prev.transactionId,
          qrImage: prev.qrImage,
          qrString: prev.qrString || prev.qr_string || "",
          payUrl: prev.payUrl || "",
          deeplink: prev.openAbaUrl || prev.deeplink || prev.payUrl || "",
          openAbaUrl: prev.openAbaUrl || "",
          expiresAt: prev.expiresAt,
          keySource: prev.paymentKeySource || "",
        },
      });
    }
  }

  // Price comes from the server catalog — never trust the client total.
  let found;
  try {
    found = await catalog.findPack(body.gameId, body.packId);
  } catch (e) {
    return res.status(502).json({ error: "catalog_unavailable" });
  }
  if (!found) return res.status(400).json({ error: "pack_unavailable" });
  // A game the admin turned OFF can never be ordered, even by calling the API directly
  if (found.game.open === false) return res.status(400).json({ error: "pack_unavailable" });

  const giftCode = isGiftCodeProduct(found.game);
  if (giftCode) {
    const dt = found.game.deliveryType || "stock";
    if (dt === "stock" || dt === "gift_code") {
      const need = Math.min(10, Math.max(1, Math.floor(Number(body.qty)) || 1));
      const left = stockCount(found.pack.id);
      if (left < need) {
        return res.status(400).json({ error: "out_of_stock", stock: left });
      }
    }
  }

  // Only auto-topup games need Khmer TopUp / Dino API.
  // TikTok Khmer, live_chat, robux, stock/gift never need supplier topup API to create QR.
  {
    const dt0 = String(found.game.deliveryType || "").toLowerCase();
    const needsSupplierTopup =
      !giftCode &&
      dt0 !== "live_chat" &&
      dt0 !== "robux_send" &&
      dt0 !== "stock" &&
      dt0 !== "gift_code" &&
      !tg.isKaiRouteGame(found.game);
    if (needsSupplierTopup && !khmerTopup.isTopupReady() && !foxTopup.isFoxReady() && !bay2game.isBay2GameReady()) {
      return res.status(503).json({
        error: "not_configured",
        detail: "topup_api_missing",
      });
    }
  }

  const userId = String(body.userId || "").trim();
  const needUser = giftCode
    ? (typeof found.game.requireUsername === "boolean"
        ? found.game.requireUsername
        : found.game.deliveryType === "live_chat" || found.game.deliveryType === "robux_send" || found.game.deliveryType === "gift_code")
    : true;
  if (needUser && userId.length < 3) {
    return res.status(400).json({ error: "invalid", detail: "need_username" });
  }

  const zoneId = String(body.zoneId || "").trim();
  const server = String(body.server || "").trim();
  if (!giftCode && found.game.hasZone && !zoneId) return res.status(400).json({ error: "need_zone" });
  if (!giftCode && found.game.servers?.length && !found.game.servers.some((s) => s.value === server)) {
    return res.status(400).json({ error: "need_server" });
  }

  const qty = Math.min(10, Math.max(1, Math.floor(Number(body.qty)) || 1));
  // Reseller fixed price (USD) when logged-in TG user is in reseller list
  const tgUser = tg.readTgSession(req.cookies?.yuki_tg);
  const isRes = catalog.isResellerUser(settings, tgUser);
  const fixedRp = isRes ? catalog.resellerFixedPrice(settings, found.pack.id) : null;
  const unitPrice = fixedRp != null ? fixedRp : Number(found.pack.price);
  const unitCost = Number(found.pack.cost) || 0;
  const subtotal = round2(unitPrice * qty);
  const cp = calcCoupon(settings, body.coupon, subtotal);
  if (!cp.ok) return res.status(400).json({ error: cp.error });
  const total = round2(subtotal - cp.discount);
  if (!(total > 0)) return res.status(400).json({ error: "invalid" });

  let order = createOrder({
    id: uniqueCode(),
    gameId: found.game.id,
    gameName: found.game.name,
    packId: found.pack.id,
    packName: found.pack.name,
    qty,
    total,
    discount: cp.discount,
    cost: round2((found.pack.cost || found.pack.price) * qty),
    userId: giftCode ? (needUser ? userId : userId || "gift") : userId,
    zoneId,
    server,
    nickname: String(body.nickname || body.rbxDisplayName || ""),
    rbxUsername: String(body.rbxUsername || body.userId || "").trim().slice(0, 64) || null,
    rbxDisplayName: String(body.rbxDisplayName || body.nickname || "").trim().slice(0, 64) || null,
    rbxUserId: body.rbxUserId != null && body.rbxUserId !== "" ? String(body.rbxUserId).slice(0, 32) : null,
    rbxAvatarUrl: (() => {
      const u = String(body.rbxAvatarUrl || "").trim();
      if (/^https:\/\/[^\s"'<>]{1,500}$/.test(u)) return u;
      return null;
    })(),
    rbxProfileUrl: (() => {
      const u = String(body.rbxProfileUrl || "").trim();
      if (/^https:\/\/(www\.)?roblox\.com\/[^\s"'<>]{1,200}$/.test(u)) return u;
      return null;
    })(),
    method: "khqr",
    coupon: cp.code,
    ktPackageId: giftCode ? null : Number(found.pack.id) || null,
    dinoGame: null,
    dinoProduct: null,
    foxGame: giftCode ? null : (found.game.provider === "fox" ? (found.game.foxId || String(found.game.id || "").replace(/^fox_/, "")) : null),
    foxProduct: giftCode ? null : (found.game.provider === "fox" ? (found.pack.foxId || found.pack.id) : null),
    b2gProduct: giftCode ? null : (found.game.provider === "bay2game" ? String(found.pack.id) : null),
    anajakProductscode: giftCode ? null : (found.game.provider === "anajak" ? String(found.pack.productscode || found.pack.id) : null),
    anajakGamecode: giftCode ? null : (found.game.provider === "anajak" ? String(found.game.gamecode || found.game.slug || "").replace(/^anajak_/, "") : null),
    productscode: giftCode ? null : (found.game.provider === "anajak" ? String(found.pack.productscode || found.pack.id) : null),
    topupProvider: giftCode
      ? null
      : (found.game.provider === "bay2game"
        ? "bay2game"
        : found.game.provider === "anajak" || String(settings.topupProvider || "").toLowerCase() === "anajak"
          ? "anajak"
          : found.game.provider === "fox" || String(settings.topupProvider || "").toLowerCase() === "fox"
            ? "fox"
            : String(settings.topupProvider || "").toLowerCase() === "both" && found.game.provider === "fox"
              ? "fox"
              : String(settings.topupProvider || "").toLowerCase() === "both" && found.game.provider === "anajak"
                ? "anajak"
                : null),
    deliveryType: (() => {
      const dt = String(found.game.deliveryType || "").toLowerCase();
      if (giftCode) {
        if (["live_chat", "robux_send", "stock", "gift_code"].includes(dt)) return dt === "gift_code" ? "stock" : dt;
        return "stock";
      }
      if (dt === "robux_send") return "robux_send";
      if (dt === "live_chat") return "live_chat";
      // TikTok Khmer always manual/live_chat — never auto supplier topup
      if (tg.isKaiRouteGame(found.game)) return "live_chat";
      return "topup";
    })(),
    giftCode: null,
    status: "pending",
    clientIp: clientIp(req),
    userAgent: clientUa(req),
    createdAt: Date.now(),
  });

  const kaiRoute = tg.isKaiRouteOrder({
    gameId: order.gameId,
    gameName: order.gameName,
    packName: order.packName,
  });
  // TikTok / Kai: accept @username or resolve from video link
  if (kaiRoute && order.userId) {
    try {
      const raw = String(order.userId || "").trim();
      const bare = raw.replace(/^@/, "");
      const isUser =
        !!bare &&
        !/\s/.test(bare) &&
        !/^https?:\/\//i.test(raw) &&
        !/tiktok\.com/i.test(raw) &&
        /^[A-Za-z0-9._]{2,24}$/.test(bare);
      if (isUser) {
        order = updateOrder(order.id, {
          ttkUsername: bare,
          ttkDisplayName: bare,
          ttkAuthorUrl: "https://www.tiktok.com/@" + bare,
          userId: "@" + bare,
        }) || order;
      } else {
        const tt = await tiktokLookup.lookupTikTokLink(order.userId);
        if (tt && (tt.username || tt.displayName)) {
          order = updateOrder(order.id, {
            ttkUsername: tt.username || null,
            ttkDisplayName: tt.displayName || null,
            ttkAuthorUrl: tt.authorUrl || null,
            ttkThumbnail: tt.thumbnail || null,
            ttkAvatarUrl: tt.avatarUrl || null,
            ttkResolvedUrl: tt.resolvedUrl || null,
            ttkTitle: tt.title || null,
          }) || order;
        }
      }
    } catch (e) {
      console.warn("[tiktok] lookup on checkout", e.message);
    }
  }

  // Single payment API: Render RIELPAY_API_KEY for every order (no rotation, no Admin key).
  let qr;
  let usedGateway;
  let chosenKeySource = "env";
  const forcePendingManual = false;
  const gidLower = String(order.gameId || "").toLowerCase();
  const isTikTokPay =
    kaiRoute ||
    gidLower === "tiktok-khmer" ||
    gidLower === "tiktok_khmer" ||
    gidLower === "tiktokkhmer";

  // Pay with customer wallet (Telegram login required)
  if (String(body.payMethod || body.paymentMethod || "").toLowerCase() === "wallet") {
    const tgUser = tg.readTgSession(req.cookies?.yuki_tg);
    if (!tgUser) {
      updateOrder(order.id, { status: "failed", note: "wallet requires login" });
      return res.status(401).json({ error: "login_required", detail: "Login Telegram to pay with wallet" });
    }
    const deb = wallet.debit(tgUser, order.total, {
      orderId: order.id,
      note: `${order.gameName || ""} ${order.packName || ""}`.trim() || "Purchase",
    });
    if (!deb.ok) {
      updateOrder(order.id, { status: "failed", note: deb.error || "wallet_fail" });
      return res.status(402).json({
        error: deb.error === "insufficient" ? "insufficient_wallet" : "wallet_fail",
        balance: deb.balance,
        detail: deb.error === "insufficient" ? "Wallet balance too low" : "Wallet payment failed",
      });
    }
    let paid = updateOrder(order.id, {
      status: "paid",
      paidAt: Date.now(),
      providerPaid: true,
      paymentGateway: "wallet",
      paymentMethod: "wallet",
      walletPaid: true,
      walletBalanceAfter: deb.balance,
      tgUserId: String(tgUser.id || ""),
      tgUsername: tgUser.username || "",
      note: "Paid with wallet",
    });
    // Silent — no channel
    try {
      paid = await fulfillTopup(paid);
    } catch (e) {
      console.warn("[wallet-pay] fulfill", e.message);
    }
    auditLog("checkout_wallet", { orderId: paid.id, total: paid.total, bal: deb.balance });
    return res.json({
      ok: true,
      orderId: paid.id,
      status: paid.status,
      payment: { method: "wallet", paid: true, balance: deb.balance },
      wallet: { balance: deb.balance },
    });
  }

  const payDesc = `${order.gameName || "Topup"} ${order.packName || ""}`.trim() || `Order ${order.id}`;

  const rotateNNow = 0;
  const rotateSlot = 0;

  console.log("[checkout] pay-route", {
    orderId: order.id,
    gameId: order.gameId,
    isTikTokPay,
    keySource: chosenKeySource,
    rotateN: rotateNNow,
    rotateSlot,
    envReady: rielPay.isReady("env"),
    settingsReady: rielPay.isReady("settings"),
  });

  async function tryCreate(source) {
    if (!rielPay.isReady(source)) {
      return { success: false, error: source === "settings" ? "missing_settings_key" : "missing_env_key", keySource: source };
    }
    return rielPay.createPayment(order.total, order.id, payDesc, { keySource: source });
  }

  if (!rielPay.isReady("env")) {
    updateOrder(order.id, { status: "failed", note: "QR error: RIELPAY_API_KEY missing" });
    return res.status(502).json({ error: "qr_failed", detail: "RIELPAY_API_KEY missing on the server", gateway: "rielpay" });
  }
  qr = await tryCreate("env");
  usedGateway = "rielpay";
  chosenKeySource = "env";

  if (!qr || !qr.success) {
    const err = (qr && qr.error) || "no_payment_gateway";
    console.error("[checkout] QR failed:", usedGateway || "none", err, JSON.stringify((qr && qr.raw) || {}));
    updateOrder(order.id, { status: "failed", note: `QR error (${usedGateway || "none"}): ${err}` });
    return res.status(502).json({
      error: "qr_failed",
      detail: err,
      code: (qr && qr.code) || "",
      gateway: usedGateway || "",
    });
  }
  // QR lifetime: 10 minutes (override with QR_EXPIRE_SEC). An earlier provider expiry is honoured.
  const QR_EXPIRE_SEC = Math.max(60, Number(process.env.QR_EXPIRE_SEC || 600) || 600);
  const maxExpiryMs = Date.now() + QR_EXPIRE_SEC * 1000;
  let expiresAt = qr.expires_at || qr.expire_at || qr.expired_at || new Date(maxExpiryMs).toISOString();
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs) || expMs > maxExpiryMs || expMs < Date.now()) {
    expiresAt = new Date(maxExpiryMs).toISOString();
  }
  const openAba = qr.open_aba_url || "";
  const keySrc = "env";
  const pendingManual = false;
  const updated = updateOrder(order.id, {
    transactionId: qr.transaction_id,
    payCurrency: qr.currency || "USD",
    payAmount: qr.charged_amount != null ? qr.charged_amount : order.total,
    qrImage: qr.qr_image,
    qrString: qr.qr_string,
    paymentKeySource: keySrc,
    kaiRoute: !!isTikTokPay,
    payUrl: qr.pay_url || "",
    deeplink: qr.deeplink || qr.pay_url || "",
    openAbaUrl: openAba,
    expiresAt,
    payViaKai: false,
    paymentGateway: usedGateway === "aba" ? "aba" : "rielpay",
    method: usedGateway === "aba" ? "aba_khqr" : "aba_payway",
    status: "pending",
    needsManual: pendingManual ? true : !!order.needsManual,
    holdUnpaid: pendingManual ? true : !!order.holdUnpaid,
    note: order.note || "",
  });
  auditLog("checkout_create", {
    orderId: updated.id,
    total: updated.total,
    ip: clientIp(req),
    keySource: keySrc,
    pendingManual,
  });
  try {
    // Channel: skip settings-slot pending + wallet topups
    if (!pendingManual && !updated.walletTopup && updated.deliveryType !== "wallet_topup") {
      (async () => {
        let r = await tg.notifyOrder("new", updated);
        if (!r || !r.ok) {
          console.warn("[checkout] notifyOrder NEW failed", updated.id, r && (r.error || r.raw));
          r = await tg.notifyChannel(
            "<b>🛒 Order ថ្មី</b>\nID: <code>" + String(updated.id) + "</code>\nGame: " +
            String(updated.gameName || "") + "\nPack: " + String(updated.packName || "") +
            "\nTotal: <b>$" + Number(updated.total || 0).toFixed(2) + "</b>"
          );
          console.log("[checkout] fallback notifyChannel", updated.id, r && r.ok, r && r.error);
        } else {
          console.log("[checkout] channel notify NEW ok", updated.id);
        }
      })().catch((e) => console.warn("[checkout] channel notify NEW error", updated.id, e?.message || e));
    } else {
      console.log("[checkout] skip channel notify", updated.id, pendingManual ? "settings_slot" : "wallet");
    }
  } catch {}
  if (idemRaw) {
    checkoutIdem.set(`${clientIp(req)}:${idemRaw}`, { orderId: updated.id, at: Date.now() });
  }
  return res.json({
    order: publicOrder(updated),
    payment: {
      transactionId: qr.transaction_id,
      qrImage: qr.qr_image,
      qrString: qr.qr_string,
      payUrl: qr.pay_url || "",
      deeplink: openAba || qr.deeplink || qr.pay_url || "",
      openAbaUrl: openAba,
      expiresAt,
    },
  });
  } catch (e) {
    console.error("[checkout] unexpected:", e && e.stack ? e.stack : e);
    if (!res.headersSent) res.status(500).json({ error: "server_error" });
  }
});


/** Confirm provider payment + fulfill. Safe if user closed the page (no client poll). */
const _payConfirmLock = new Set();

async function tryConfirmPayment(order, meta = {}) {
  if (!order || !order.id) return order;
  if (_payConfirmLock.has(order.id)) return order;
  const st0 = order.status;
  if (!(st0 === "pending" || (st0 === "failed" && !order.providerPaid))) return order;
  if (!order.transactionId) return order;

  // Admin-Settings rotation slot (non-TikTok): NEVER auto-mark paid.
  // Stay "pending / មិនទាន់បង់" on site + channel until admin fulfills manually.
  const isTt =
    order.kaiRoute ||
    order.payViaKai ||
    /tiktok/i.test(String(order.gameId || "") + " " + String(order.gameName || ""));
  // Wallet top-ups always auto-confirm (credit balance) even on settings merchant key
  const isWalletTopup = !!(order.walletTopup || order.deliveryType === "wallet_topup");
  const holdUnpaid =
    !isTt &&
    !isWalletTopup &&
    (order.paymentKeySource === "settings" || order.holdUnpaid === true || (order.needsManual === true && order.paymentKeySource === "settings"));
  if (holdUnpaid && meta.source !== "admin_force") {
    console.log("[pay-reconcile] HOLD unpaid (settings slot)", order.id, meta.source || "");
    return order;
  }

  const gw = String(order.paymentGateway || order.method || "").toLowerCase();
  const useAba =
    gw.includes("aba") ||
    gw === "khmer" ||
    gw === "khmer_system" ||
    (!gw.includes("riel") && khmerSystemPay.isPaymentReady() && !rielPay.isReady());
  if (useAba && !khmerSystemPay.isPaymentReady()) return order;
  if (!useAba && !(rielPay.isReady("env") || rielPay.isReady("settings"))) return order;

  _payConfirmLock.add(order.id);
  try {
    const pay = useAba
      ? await khmerSystemPay.checkPayment(order.transactionId)
      : await rielPay.checkPayment(order.transactionId, {
          // Prefer order key, but rielPay always falls back to the other key
          keySource:
            order.paymentKeySource === "settings" || order.paymentKeySource === "env"
              ? order.paymentKeySource
              : (order.payViaKai || order.kaiRoute || /tiktok/i.test(String(order.gameId || "") + String(order.gameName || "")))
                ? "settings"
                : "auto",
        });
    console.log("[pay-reconcile]", order.id, useAba ? "aba" : "rielpay", pay.status, pay.paid, pay.error || "", meta.source || "");
    // Same bar for ABA and RielPay: must be provider-paid, not simulation, no error
    if (!(assertPaymentProviderPaid(pay) && pay.paid === true && !pay.simulation && !pay.error)) {
      return order;
    }
    // Require a recognized paid-ish status string when present (block empty/unknown)
    const st = String(pay.status || "").toLowerCase();
    if (st && !["paid", "succeeded", "success", "completed", "complete", "done", "settled"].includes(st)) {
      console.warn("[pay] status not paid BLOCKED", order.id, st);
      return order;
    }
    const paidAmt = Number(pay.amount ?? pay.total ?? pay.paid_amount);
    const payCur = String(pay.currency || order.payCurrency || "USD").toUpperCase();
    // KHR payments are compared in riel (±៛100 rounding), USD payments in dollars.
    const expected = payCur === "KHR" ? Number(order.payAmount || rielPay.usdToKhr(order.total)) : Number(order.total);
    const tol = payCur === "KHR" ? 100 : 0.05;
    if (Number.isFinite(paidAmt) && paidAmt > 0 && Math.abs(paidAmt - expected) > tol) {
      console.warn("[pay] amount mismatch BLOCKED", order.id, paidAmt, expected, payCur);
      return updateOrder(order.id, {
        note: `Amount mismatch blocked provider=${paidAmt} ${payCur} expected=${expected}`,
      });
    }
    const fresh = getOrder(order.id);
    if (!fresh) return order;
    if (!(fresh.status === "pending" || (fresh.status === "failed" && !fresh.providerPaid))) {
      return fresh;
    }
    let updated = updateOrder(fresh.id, {
      status: "paid",
      paidAt: Date.now(),
      paidIp: meta.ip || fresh.paidIp || null,
      providerPaid: true,
      payStatusRaw: pay.status || "paid",
      note: ((fresh.note || "") + (meta.source === "reconcile" ? " | auto-reconcile after client left" : "")).trim(),
    });
    // Credit customer wallet when this order is a wallet top-up
    if (updated.walletTopup || updated.deliveryType === "wallet_topup") {
      try {
        const tgUser = { id: updated.tgUserId, username: updated.tgUsername };
        const cr = wallet.credit(tgUser, updated.total, {
          orderId: updated.id,
          note: "Wallet top-up",
        });
        if (cr.ok) {
          updated = updateOrder(updated.id, {
            status: "completed",
            walletCredited: true,
            walletBalanceAfter: cr.balance,
            note: ((updated.note || "") + " | wallet credited").trim(),
          }) || updated;
          console.log("[wallet] credited", updated.id, updated.total, "bal", cr.balance);
        } else {
          console.warn("[wallet] credit fail", updated.id, cr.error);
        }
      } catch (e) {
        console.warn("[wallet] credit err", e.message);
      }
    }
    auditLog("payment_ok", {
      orderId: updated.id,
      total: updated.total,
      ip: meta.ip || null,
      status: pay.status,
      source: meta.source || "status",
    });
    if (tg.isKaiRouteOrder(updated) && updated.userId && !updated.ttkUsername) {
      try {
        const tt = await tiktokLookup.lookupTikTokLink(updated.userId);
        if (tt && (tt.username || tt.displayName)) {
          updated = updateOrder(updated.id, {
            ttkUsername: tt.username || null,
            ttkDisplayName: tt.displayName || null,
            ttkAuthorUrl: tt.authorUrl || null,
            ttkThumbnail: tt.thumbnail || null,
            ttkAvatarUrl: tt.avatarUrl || null,
            ttkResolvedUrl: tt.resolvedUrl || null,
            ttkTitle: tt.title || null,
          }) || updated;
        }
      } catch (e) {
        console.warn("[tiktok] lookup on paid", e.message);
      }
    }
    // Wallet top-up: no Telegram channel / order bot noise
    if (!(updated.walletTopup || updated.deliveryType === "wallet_topup")) {
      try {
        tg.notifyOrder("paid", updated)
          .then((r) => {
            if (!r || !r.ok) console.warn("[pay] channel notify PAID failed", updated && updated.id, r && (r.error || r.raw));
            else console.log("[pay] channel notify PAID ok", updated && updated.id);
          })
          .catch((e) => console.warn("[pay] channel notify PAID error", e?.message || e));
      } catch {}
    } else {
      console.log("[wallet] paid silent (no channel)", updated.id);
    }
    if (updated.walletTopup || updated.deliveryType === "wallet_topup") {
      return updated;
    }
    updated = await fulfillTopup(updated);
    if (updated && updated.status === "delivered") {
      try {
        tg.notifyOrder("delivered", updated).catch(() => {});
      } catch {}
    }
    return updated;
  } catch (e) {
    console.error("[pay-reconcile] error", order.id, e && e.message ? e.message : e);
    return order;
  } finally {
    _payConfirmLock.delete(order.id);
  }
}

/** Background: every 25s re-check pending ABA/KHQR payments even if user closed the page. */
async function reconcilePendingPayments() {
  if (!rielPay.isReady() && !khmerSystemPay.isPaymentReady()) return;
  const all = listOrders() || [];
  const now = Date.now();
  // pending up to 48h (user paid, left page, admin delayed)
  const pending = all.filter((o) => {
    if (!o || !o.transactionId) return false;
    if (!(o.status === "pending" || (o.status === "failed" && !o.providerPaid))) return false;
    const age = now - (Number(o.createdAt) || 0);
    return age >= 0 && age < 48 * 60 * 60 * 1000;
  });
  pending.sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  const batch = pending.slice(0, 40);
  for (const o of batch) {
    await tryConfirmPayment(o, { source: "reconcile" });
    await new Promise((r) => setTimeout(r, 150));
  }
}


/* ---------- RielPay webhook ---------- */
app.post("/api/webhook/rielpay", async (req, res) => {
  // SECURITY: the webhook body is NEVER trusted as proof of payment. It only tells us which
  // order to re-check; payment is confirmed by asking the provider's API (tryConfirmPayment),
  // which also enforces the amount. A forged webhook can therefore not mark an order paid.
  try {
    const raw = req.rawBody != null ? req.rawBody : JSON.stringify(req.body || {});
    const sig = req.get("X-Webhook-Signature") || req.get("x-webhook-signature") || "";
    if (rielPay.webhookSecret()) {
      const v = rielPay.verifyWebhookSignature(raw, sig);
      if (!v.ok) {
        console.warn("[rielpay webhook] bad signature", v.error);
        return res.status(400).json({ error: "invalid_signature" });
      }
    }
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const data = body?.data || body?.payment || body || {};
    const payId = String(data?.id || data?.payment_id || "").slice(0, 120);
    const orderId = String(
      data?.metadata?.order_id || data?.metadata?.orderId || body?.metadata?.order_id || ""
    ).slice(0, 80);
    let order = orderId ? getOrder(orderId) : null;
    if (!order && payId) {
      order = (listOrders() || []).find((o) => o.transactionId === payId) || null;
    }
    if (!order) return res.json({ ok: true, found: false });
    if (["paid", "processing", "delivered", "done", "queued"].includes(order.status)) {
      return res.json({ ok: true, already: order.status });
    }
    const confirmed = await tryConfirmPayment(order, { source: "webhook", ip: clientIp(req) });
    return res.json({ ok: true, orderId: order.id, status: confirmed?.status || order.status });
  } catch (e) {
    console.error("[rielpay webhook]", e.message);
    return res.status(500).json({ error: "server_error" });
  }
});

app.get("/api/checkout/:id/status", limit("paystatus", { limit: 30, windowMs: 60_000 }), async (req, res) => {
  let order = getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: "not_found" });

  if (order.status === "failed" && (order.providerPaid || order.paidAt)) {
    order = updateOrder(order.id, {
      status: "paid",
      note: ((order.note || "") + " | recovered from false failed").trim(),
      needsManual: true,
    });
  }

  // Confirm payment even if browser was closed mid-pay — client poll OR later track page
  order = await tryConfirmPayment(order, { source: "status", ip: clientIp(req) });

  if (order.status === "processing" && (order.ktOrderCode || (order.ktOrderCodes || []).length)) {
    order = await pollKtStatus(order);
  }
  order = await pollFoxStatus(order);

  res.json({ order: publicOrder(order) });
});

/* ---------- Anajak Top Up webhook ---------- */
app.post("/api/webhook/anajak", async (req, res) => {
  try {
    const raw = req.rawBody || JSON.stringify(req.body || {});
    const sig = req.get("X-Signature") || req.get("x-signature") || "";
    // Signature is mandatory: sha256(raw_body + api_key). Unsigned/forged calls are rejected.
    if (!anajakTopup.isAnajakReady() || !sig || !req.rawBody || !anajakTopup.verifyWebhookSignature(raw, sig)) {
      console.warn("[anajak webhook] rejected (missing/bad signature)");
      return res.status(401).json({ ok: false, error: "invalid_signature" });
    }
    const body = req.body || {};
    const trx = String(body.trx_id || body.idtrx || body.id || body.order_id || "").trim();
    const st = anajakTopup.summarizeStatus(body.status);
    if (!trx) return res.json({ ok: true, matched: false });
    let order = null;
    try { order = getOrder(trx); } catch (_) {}
    if (!order) {
      console.log("[anajak webhook] no order for", trx);
      return res.json({ ok: true, matched: false });
    }
    if (order.topupProvider !== "anajak") {
      console.warn("[anajak webhook] order is not an Anajak order", order.id);
      return res.json({ ok: true, matched: false });
    }
    if (order.status === "delivered" || order.status === "done") {
      return res.json({ ok: true, matched: true, duplicate: true });
    }
    if (st === "delivered") {
      const updated = updateOrder(order.id, {
        status: "delivered",
        anajakStatus: body.status,
        deliveredAt: Date.now(),
        note: body.msg || body.product || order.note || "Anajak delivered",
        needsManual: false,
      });
      try { tg.notifyOrder("delivered", updated || getOrder(order.id)).catch(() => {}); } catch (_) {}
    } else if (st === "failed") {
      updateOrder(order.id, {
        anajakStatus: body.status,
        note: `Anajak failed: ${body.msg || body.status}`,
        needsManual: true,
      });
    } else {
      updateOrder(order.id, { anajakStatus: body.status || order.anajakStatus });
    }
    return res.json({ ok: true, matched: true });
  } catch (e) {
    console.error("[anajak webhook]", e.message);
    return res.status(200).json({ ok: false });
  }
});

app.get("/api/admin/anajak/balance", adminAuth, async (req, res) => {
  try {
    if (!anajakTopup.isAnajakReady()) return res.status(503).json({ error: "Anajak not configured" });
    const bal = await anajakTopup.getBalance();
    const balance = Number(bal.balance ?? bal.data?.balance ?? 0);
    res.json({ ok: true, balance, currency: bal.currency || bal.data?.currency || "USD", info: anajakTopup.publicInfo() });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

app.get("/api/admin/anajak-games", adminAuth, async (req, res) => {
  if (!anajakTopup.isAnajakReady()) {
    return res.status(503).json({ error: "ANAJAK_API_KEY not set — Render → Environment → Redeploy" });
  }
  try {
    const games = await anajakTopup.listGamesGrouped();
    const selection = getSettings().anajakSelection || { markupPercent: 0, games: {} };
    res.json(req.query.raw ? { raw: games, selection } : { games, selection });
  } catch (e) {
    const msg = e.message || "Anajak API error";
    // Common: IP not whitelisted
    const hint = /whitelist|forbidden|403|IP/i.test(msg)
      ? " — ផ្ញើ Render outbound IP ទៅ Anajak ដើម្បី whitelist"
      : "";
    res.status(502).json({ error: msg + hint, code: e.code || "ANAJAK_API" });
  }
});

app.put("/api/admin/anajak-selection", adminAuth, (req, res) => {
  const body = req.body || {};
  const cur = getSettings();
  const anajakSelection = {
    markupPercent: Number(body.markupPercent) || 0,
    games: body.games && typeof body.games === "object" ? body.games : (cur.anajakSelection?.games || {}),
  };
  updateSettings({ anajakSelection });
  try { catalog.clearPublicCatalogCache?.(); } catch {}
  res.json({ ok: true, anajakSelection });
});



app.get("/api/admin/anajak-config", adminAuth, (_req, res) => {
  const st = getSettings();
  const hasAdmin = Boolean(String(st.anajakApiKey || "").trim());
  const hasEnv = Boolean((process.env.ANAJAK_API_KEY || process.env.ANAJAK_KEY || "").trim());
  res.json({
    ok: true,
    hasKey: hasAdmin || hasEnv,
    source: hasAdmin ? "admin" : hasEnv ? "env" : "none",
    anajakApiKey: hasAdmin ? "••••••••" : "",
    anajakApiUrl: st.anajakApiUrl || process.env.ANAJAK_API_URL || "https://www.anajaktopup.com/api/v1",
    ready: anajakTopup.isAnajakReady(),
  });
});

app.put("/api/admin/anajak-config", adminAuth, (req, res) => {
  const body = req.body || {};
  const patch = {};
  const key = body.anajakApiKey != null ? String(body.anajakApiKey).trim() : null;
  if (key && key !== "••••••••") patch.anajakApiKey = key;
  if (body.clearKey === true) patch.anajakApiKey = "";
  if (body.anajakApiUrl != null) {
    const u = String(body.anajakApiUrl).trim().replace(/\/$/, "");
    patch.anajakApiUrl = u || "";
  }
  if (Object.keys(patch).length) updateSettings(patch);
  try { catalog.clearPublicCatalogCache?.(); } catch {}
  const st = getSettings();
  const hasAdmin = Boolean(String(st.anajakApiKey || "").trim());
  const hasEnv = Boolean((process.env.ANAJAK_API_KEY || process.env.ANAJAK_KEY || "").trim());
  res.json({
    ok: true,
    hasKey: hasAdmin || hasEnv,
    source: hasAdmin ? "admin" : hasEnv ? "env" : "none",
    ready: anajakTopup.isAnajakReady(),
  });
});

app.get("/api/admin/anajak/services", adminAuth, async (req, res) => {
  try {
    if (!anajakTopup.isAnajakReady()) return res.status(400).json({ ok: false, error: "not_configured" });
    const list = await anajakTopup.listServices();
    res.json({ ok: true, count: list.length, data: list });
  } catch (e) {
    res.status(502).json({ ok: false, error: e.message });
  }
});

app.get("/api/orders/track", async (req, res) => {
  const q = String(req.query.q || "").trim().toLowerCase();
  if (!q) return res.json([]);
  let order = listOrders().find((o) => o.id.toLowerCase() === q);
  if (!order) return res.json([]);
  // User left pay page but opens Track later — still confirm + deliver
  order = await tryConfirmPayment(order, { source: "track", ip: clientIp(req) });
  if (order.status === "processing" && order.ktOrderCode) order = await pollKtStatus(order);
  order = await pollFoxStatus(order);
  res.json([publicOrder(order)]);
});

app.get("/api/admin/login-config", limit("login", { limit: 30, windowMs: 60_000 }), (_req, res) => {
  res.json({ totpEnabled: adminTotpEnabled() });
});

app.post("/api/admin/login", limit("login", { limit: 10, windowMs: 60_000 }), limit("login_day", { limit: DAILY_LIMIT, windowMs: 86_400_000 }), (req, res) => {
  const ip = clientIp(req);
  const allowed = checkLoginAllowed(ip);
  if (!allowed.ok) {
    res.setHeader("Retry-After", String(allowed.retryAfter));
    return res.status(429).json({ error: "locked", retryAfter: allowed.retryAfter });
  }
  const password = String(req.body?.password || "").trim();
  const expected = String(ADMIN_PASSWORD || "").trim();
  if (!password || !safeEq(password, expected)) {
    recordLoginFail(ip);
    auditLog("login_fail", { ip, reason: "bad_password" });
    return res.status(401).json({ error: "bad_password" });
  }
  // Optional admin 2FA: set ADMIN_TOTP_SECRET (base32) on Render
  if (adminTotpEnabled()) {
    const code = String(req.body?.totp || req.body?.otp || "").trim();
    if (!verifyAdminTotp(adminTotpSecret(), code)) {
      recordLoginFail(ip);
      auditLog("login_fail", { ip, reason: "bad_totp" });
      return res.status(401).json({ error: "bad_totp", totpRequired: true });
    }
  }
  clearLoginFails(ip);
  const { token, expires } = createSession();
  res.cookie("yuki_admin", token, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    maxAge: expires - Date.now(),
    path: "/",
  });
  const csrf = issueCsrf(res, isProd);
  auditLog("login_ok", { ip, totp: adminTotpEnabled() });
  res.json({
    ok: true,
    expires,
    csrf,
    token,
    weakPassword: isWeakAdminPassword(ADMIN_PASSWORD),
    totpEnabled: adminTotpEnabled(),
  });
});


app.get("/api/admin/telegram/status", adminAuth, async (_req, res) => {
  try {
    if (typeof tg.hydrateTelegramEnvFromSettings === "function") tg.hydrateTelegramEnvFromSettings();
    const st = typeof tg.notifyStatus === "function" ? tg.notifyStatus() : {};
    const verified = typeof tg.verifyBot === "function" ? await tg.verifyBot() : null;
    res.json({
      ok: true,
      status: st,
      verified,
      hint: !st.hasToken
        ? "No token: set TELEGRAM_BOT_TOKEN on Render Environment OR re-paste Bot Token in Admin and Save"
        : (verified && !verified.ok ? (verified.hint || verified.error) : "Token ready"),
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

app.post("/api/admin/telegram/test", adminAuth, async (_req, res) => {
  const verified = typeof tg.verifyBot === "function" ? await tg.verifyBot() : { ok: true };
  if (!verified.ok) {
    return res.status(400).json({
      ok: false,
      error: verified.error || "bot_verify_failed",
      hint: verified.hint || "",
      status: verified.status || null,
      chat: verified.chat || null,
    });
  }
  const chTitle = (verified.chat && verified.chat.title) || (typeof tg.notifyStatus === "function" ? tg.notifyStatus().channelId : "");
  const r = await tg.notifyChannel(
    "<b>✅ Yuki Store</b>\nTelegram notify តភ្ជាប់រួច។\nBot: @" +
      (verified.bot?.username || "?") +
      "\nChannel: " +
      chTitle +
      "\nOrder / security alerts នឹងផ្ញើចូល channel នេះ។"
  );
  if (!r.ok) {
    return res.status(400).json({
      ok: false,
      error: r.error || r.raw || "send_failed",
      status: typeof tg.notifyStatus === "function" ? tg.notifyStatus() : null,
      verified,
    });
  }
  res.json({ ok: true, verified, sent: true });
});

/** Fake DDoS / security alert → channel (test only) */
app.post("/api/admin/security/test-ddos", adminAuth, async (req, res) => {
  const ip = String(req.body?.ip || req.ip || "175.100.0.0").slice(0, 64);
  const path = String(req.body?.path || "GET /api/catalog").slice(0, 120);
  const text =
    `🚨 <b>YUKI DDoS FLOOD DETECTED</b> (TEST)\n` +
    `🌐 IP: <code>${ip}</code>\n` +
    `🔗 <code>${path}</code>\n` +
    `📊 Detail: Rate: 101 requests in 10s (limit: 100)\n` +
    `🛡 Action: IP LOCKED for 20 minutes (simulated)\n` +
    `💻 Agent: Mozilla/5.0 (Test; Yuki Security)\n` +
    `🕒 Time: ${new Date().toLocaleString("en-GB", { timeZone: "Asia/Phnom_Penh" })} UTC+7\n` +
    `\n<i>This is a manual test alert — not a real attack.</i>`;
  const r = await tg.notifyChannel(text);
  if (!r.ok) return res.status(400).json({ ok: false, error: r.error || r.raw || "failed" });
  try { auditLog("security_test_ddos", { ip, path }); } catch {}
  res.json({ ok: true, sent: true });
});


app.post("/api/admin/security/unlock-ip", adminAuth, (req, res) => {
  const ip = String(req.body?.ip || "").trim().slice(0, 64);
  if (!ip) return res.status(400).json({ error: "need_ip" });
  unlockIp(ip);
  try { auditLog("admin_unlock_ip", { ip }); } catch {}
  res.json({ ok: true, ip, locked: isIpLocked(ip) });
});

/** Live DDoS / lock status for admin */
app.get("/api/admin/security/status", adminAuth, (_req, res) => {
  res.json({ ok: true, ...getSecurityStats(), flow: [
    "1. Cloudflare edge (Bot Fight / WAF / Rate Limit)",
    "2. softBotGate — probes & secret paths (.env, .git)",
    "3. concurrencyGuard — max concurrent req/IP",
    "4. siteShield — site-wide req/min + burst",
    "5. globalApiShield — stricter /api burst + progressive lock",
    "6. route limit() — login, checkout, pay status",
  ]});
});

app.get("/api/admin/security/locked", adminAuth, (_req, res) => {
  res.json({ ok: true, locked: listLockedIps() });
});

app.post("/api/admin/logout", (req, res) => {
  destroySession(req.cookies?.yuki_admin);
  res.clearCookie("yuki_admin", { path: "/" });
  res.json({ ok: true });
});


/** Full data backup (admin only) — download regularly */

const WALLET_ID_RE = /^[0-9]{3,20}$/;
app.get("/api/admin/wallets", adminAuth, (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 32);
  let users = wallet.listAll();
  const totalBalance = Math.round(users.reduce((a, u) => a + u.balance, 0) * 100) / 100;
  const total = users.length;
  if (q) users = users.filter((u) => u.id.includes(q));
  res.json({ ok: true, total, totalBalance, users: users.slice(0, 300) });
});

app.get("/api/admin/wallets/:id", adminAuth, (req, res) => {
  const id = String(req.params.id || "");
  if (!WALLET_ID_RE.test(id)) return res.status(400).json({ error: "bad_id" });
  const w = wallet.getFull(id);
  if (!w) return res.status(404).json({ error: "not_found" });
  res.json({ ok: true, wallet: w });
});

app.post("/api/admin/wallets/:id/adjust", adminAuth, (req, res) => {
  const id = String(req.params.id || "");
  if (!WALLET_ID_RE.test(id)) return res.status(400).json({ error: "bad_id" });
  const amount = Number(req.body?.amount);
  if (!Number.isFinite(amount) || amount === 0 || Math.abs(amount) > 10000) return res.status(400).json({ error: "bad_amount" });
  const note = String(req.body?.note || "").trim().slice(0, 120) || "Admin adjust";
  const r = wallet.adminAdjust(id, amount, note);
  if (!r.ok) return res.status(400).json({ error: r.error || "failed" });
  try { auditLog("wallet_adjust", { ip: clientIp(req), id, amount, note, balance: r.balance }); } catch {}
  res.json({ ok: true, balance: r.balance });
});

app.get("/api/admin/audit-log", adminAuth, (req, res) => {
  const n = Math.min(500, Math.max(20, Number(req.query.limit) || 100));
  res.json({ events: readAuditLog(n) });
});

app.get("/api/admin/backups", adminAuth, (_req, res) => {
  res.json({ backups: listBackups() });
});

app.post("/api/admin/backups/run", adminAuth, (req, res) => {
  const dest = runAutoBackup();
  auditLog("backup_manual", { ip: clientIp(req), dest });
  res.json({ ok: true, dest, backups: listBackups() });
});

app.get("/api/admin/backup", adminAuth, (_req, res) => {
  try {
    const payload = exportFullBackup();
    const name = `yuki-full-backup-${new Date().toISOString().slice(0, 10)}.json`;
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.json(payload);
  } catch (e) {
    res.status(500).json({ error: "backup_failed", message: String(e.message || e) });
  }
});

/** Restore full backup JSON (for server migration). Body = export payload. */
app.post("/api/admin/restore", adminAuth, (req, res) => {
  try {
    const body = req.body || {};
    const summary = importFullBackup(body);
    auditLog("restore_full", { ip: clientIp(req), ...summary });
    res.json({ ok: true, summary });
  } catch (e) {
    res.status(400).json({ error: "restore_failed", message: String(e.message || e) });
  }
});

app.get("/api/admin/me", (req, res) => {
  const token = req.cookies?.yuki_admin || req.headers["x-admin-token"];
  if (!validSession(token)) return res.status(401).json({ ok: false });
  res.json({
    ok: true,
    weakPassword: isWeakAdminPassword(ADMIN_PASSWORD),
    https: isProd,
  });
});


app.post("/api/admin/orders/:id/gift-code", adminAuth, (req, res) => {
  const o = getOrder(req.params.id);
  if (!o) return res.status(404).json({ error: "not_found" });
  const code = String(req.body?.giftCode || req.body?.code || "").trim();
  if (!code) return res.status(400).json({ error: "empty_code" });
  const updated = updateOrder(o.id, {
    giftCode: code,
    status: "delivered",
    note: o.note || "Gift code delivered",
    deliveredAt: Date.now(),
  });
  res.json(updated);
});

app.get("/api/admin/stats", adminAuth, (_req, res) => {
  res.json(stats());
});


app.get("/api/admin/ips", adminAuth, (_req, res) => {
  const map = new Map();
  for (const o of listOrders()) {
    const ip = o.clientIp || o.paidIp || "unknown";
    const row = map.get(ip) || { ip, orders: 0, paid: 0, total: 0, lastAt: 0, samples: [] };
    row.orders += 1;
    if (o.status && o.status !== "pending" && o.status !== "failed") {
      row.paid += 1;
      row.total += Number(o.total) || 0;
    }
    row.lastAt = Math.max(row.lastAt, o.createdAt || 0);
    if (row.samples.length < 5) row.samples.push(o.id);
    map.set(ip, row);
  }
  const list = [...map.values()].sort((a, b) => b.lastAt - a.lastAt);
  res.json({ ips: list });
});

app.get("/api/admin/orders", adminAuth, (req, res) => {
  let list = listOrders();
  const q = String(req.query.q || "").trim().toLowerCase();
  const status = String(req.query.status || "").trim();
  if (q) {
    list = list.filter(
      (o) =>
        o.id.toLowerCase().includes(q) ||
        String(o.userId).toLowerCase().includes(q) ||
        String(o.gameName).toLowerCase().includes(q) ||
        String(o.nickname).toLowerCase().includes(q) ||
        String(o.clientIp || "").toLowerCase().includes(q) ||
        String(o.paidIp || "").toLowerCase().includes(q),
    );
  }
  if (status) list = list.filter((o) => (o.status || "delivered") === status);
  res.json(list);
});

app.post("/api/admin/orders/manual-topup", adminAuth, async (req, res) => {
  const body = req.body || {};
  const provider = String(body.provider || "").trim().toLowerCase();
  if (!["khmer", "fox", "anajak", "bay2game"].includes(provider)) {
    return res.status(400).json({ error: "invalid_provider" });
  }

  const gameId = String(body.gameId || "").trim();
  const packId = String(body.packId || "").trim();
  const userId = String(body.userId || "").trim();
  if (!gameId || !packId || userId.length < 2) {
    return res.status(400).json({ error: "missing_game_pack_or_player_id" });
  }

  let found;
  try {
    found = await catalog.findPack(gameId, packId);
  } catch (e) {
    return res.status(502).json({ error: "catalog_unavailable", message: e.message });
  }
  if (!found || found.game.open === false) return res.status(400).json({ error: "pack_unavailable" });
  const gameProvider = String(found.game.provider || "khmer").toLowerCase();
  if (gameProvider !== provider) return res.status(400).json({ error: "provider_game_mismatch" });

  const deliveryType = String(found.game.deliveryType || "topup").toLowerCase();
  if (
    isGiftCodeProduct(found.game) ||
    ["live_chat", "robux_send", "stock", "gift_code"].includes(deliveryType) ||
    tg.isKaiRouteGame(found.game)
  ) {
    return res.status(400).json({ error: "manual_topup_not_supported_for_game" });
  }

  const ready = {
    khmer: () => khmerTopup.isTopupReady(),
    fox: () => foxTopup.isFoxReady(),
    anajak: () => anajakTopup.isAnajakReady(),
    bay2game: () => bay2game.isBay2GameReady(),
  }[provider]();
  if (!ready) return res.status(503).json({ error: "supplier_not_configured", provider });

  const zoneId = String(body.zoneId || "").trim();
  const server = String(body.server || "").trim();
  if ((found.game.hasZone || found.game.needsZone) && !zoneId) {
    return res.status(400).json({ error: "need_zone" });
  }
  if (found.game.servers?.length && !found.game.servers.some((s) => String(s.value) === server)) {
    return res.status(400).json({ error: "need_server" });
  }

  let order = createOrder({
    id: uniqueCode(),
    gameId: found.game.id,
    gameName: found.game.name,
    packId: found.pack.id,
    packName: found.pack.name,
    qty: 1,
    total: 0,
    discount: 0,
    cost: round2(Number(found.pack.cost) || 0),
    userId,
    zoneId,
    server,
    method: "admin_manual",
    topupProvider: provider,
    provider,
    deliveryType: "topup",
    ktPackageId: provider === "khmer" ? Number(found.pack.id) || null : null,
    foxGame: provider === "fox" ? (found.game.foxId || String(found.game.id).replace(/^fox_/, "")) : null,
    foxProduct: provider === "fox" ? (found.pack.foxId || found.pack.id) : null,
    b2gProduct: provider === "bay2game" ? String(found.pack.id) : null,
    anajakProductscode: provider === "anajak" ? String(found.pack.productscode || found.pack.id) : null,
    anajakGamecode: provider === "anajak"
      ? String(found.game.gamecode || found.game.slug || "").replace(/^anajak_/, "")
      : null,
    productscode: provider === "anajak" ? String(found.pack.productscode || found.pack.id) : null,
    status: "paid",
    paidAt: Date.now(),
    providerPaid: true,
    adminManualTopup: true,
    note: "Admin manual top-up; recorded as $0",
    clientIp: clientIp(req),
    userAgent: clientUa(req),
    createdAt: Date.now(),
  });

  order = await fulfillTopup(order, { force: true });
  auditLog("admin_manual_topup", { orderId: order.id, provider, gameId, packId, userId });
  res.status(201).json({ order });
});

app.get("/api/admin/orders/:id", adminAuth, (req, res) => {
  const o = getOrder(req.params.id);
  if (!o) return res.status(404).json({ error: "not_found" });
  res.json(o);
});

app.patch("/api/admin/orders/:id", adminAuth, async (req, res) => {
  const patch = {};
  if (req.body?.status !== undefined) patch.status = req.body.status;
  if (req.body?.note !== undefined) patch.note = req.body.note;
  let o = updateOrder(req.params.id, patch);
  if (!o) return res.status(404).json({ error: "not_found" });
  if (req.body?.fulfill) {
    o = await fulfillTopup(o);
  }
  // TikTok Khmer → Kai bot/channel on done or rejected (never Yuki channel)
  try {
    const st = String(o.status || "").toLowerCase();
    if (st === "delivered" || st === "done") {
      tg.notifyOrder("delivered", o).catch(() => {});
    } else if (st === "rejected" || st === "cancelled" || st === "canceled") {
      tg.notifyOrder("rejected", o).catch(() => {});
    }
  } catch {}
  res.json(o);
});


/** Admin: re-check ABA payment for one order (stuck pending after real pay). */
app.post("/api/admin/orders/:id/recheck-pay", adminAuth, async (req, res) => {
  let o = getOrder(req.params.id);
  if (!o) return res.status(404).json({ error: "not_found" });
  const before = o.status;
  o = await tryConfirmPayment(o, { source: "admin_recheck", ip: clientIp(req) });
  res.json({
    ok: true,
    before,
    after: o.status,
    paid: o.status !== "pending" && o.status !== "failed",
    order: o,
    payStatusRaw: o.payStatusRaw || null,
    note: o.note || null,
  });
});

/** Admin: re-check all recent pending payments. */
app.post("/api/admin/orders/recheck-pending", adminAuth, async (req, res) => {
  await reconcilePendingPayments();
  const pending = (listOrders() || []).filter((o) => o.status === "pending").length;
  res.json({ ok: true, stillPending: pending });
});

/** Admin: force mark paid (when ABA paid but API check fails) then fulfill. */
app.post("/api/admin/orders/:id/force-paid", adminAuth, async (req, res) => {
  let o = getOrder(req.params.id);
  if (!o) return res.status(404).json({ error: "not_found" });
  if (o.status === "delivered" || o.status === "done") {
    return res.json({ ok: true, order: o, skipped: "already_done" });
  }
  o = updateOrder(o.id, {
    status: "paid",
    paidAt: o.paidAt || Date.now(),
    providerPaid: true,
    note: ((o.note || "") + " | admin force-paid").trim(),
  });
  auditLog("payment_force", { orderId: o.id, ip: clientIp(req), admin: true });
  try { tg.notifyOrder("paid", o).catch(() => {}); } catch {}
  o = await fulfillTopup(o);
  if (o && (o.status === "delivered" || o.status === "done")) {
    try { tg.notifyOrder("delivered", o).catch(() => {}); } catch {}
  }
  res.json({ ok: true, order: o });
});

app.delete("/api/admin/orders/:id", adminAuth, (req, res) => {
  if (!deleteOrder(req.params.id)) return res.status(404).json({ error: "not_found" });
  res.json({ ok: true });
});

/** Only allow our own uploads or https image URLs (blocks javascript:/data: URLs). */
function cleanImageUrl(v) {
  const s = String(v || "").trim();
  if (/^\/uploads\/[\w.-]{1,100}$/.test(s)) return s;
  if (/^https:\/\/[^\s"'<>]{1,500}$/.test(s)) return s;
  return "";
}


app.get("/api/admin/rielpay-test", adminAuth, async (_req, res) => {
  try {
    res.json(await rielPay.diagnose());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/admin/settings", adminAuth, (_req, res) => {
  const out = maskSettings(getSettings() || {});
  delete out.kairozenBaseUrl;
  delete out.kairozenUid;
  delete out.kairozenApiKey;
  delete out.foxBackend;
  out._paymentLabel = "ABA PayWay";
  out._rielpayEnvSet = !!(process.env.RIELPAY_API_KEY && String(process.env.RIELPAY_API_KEY).length >= 8);
  out._tgTokenEnvSet = !!(process.env.TELEGRAM_BOT_TOKEN || process.env.TG_BOT_TOKEN);
  out._anajakEnvSet = !!(process.env.ANAJAK_API_KEY || process.env.ANAJAK_KEY);
  out._tgTokenHint = out._tgTokenEnvSet
    ? "Render env មាន token — runtime ប្រើ env មុន Admin Settings"
    : "បំពេញ Bot Token + Channel ID ក្នុង Admin Settings រួច Save";
  res.json(out);
});

app.get("/api/admin/robux-auto/test", adminAuth, async (_req, res) => {
  try {
    const s = getSettings() || {};
    const funds = await robloxPayout.checkGroupFunds();
    res.json({
      ready: robloxPayout.isRobuxAutoReady(),
      enabled: !!s.robuxAutoEnabled,
      groupId: s.robuxGroupId || null,
      hasCookie: !!(s.robuxCookie && String(s.robuxCookie).length > 20),
      hasTotp: !!(s.robuxTotpSecret && String(s.robuxTotpSecret).length > 8),
      funds,
    });
  } catch (e) {
    res.status(500).json({ error: e.message || String(e) });
  }
});

app.get("/api/admin/pay-rotate", adminAuth, (_req, res) => {
  const n = Number(getSettings().payRotateN || 0) || 0;
  const slot = ((n % 5) + 5) % 5;
  const next = slot === 4 ? "settings" : "env";
  res.json({
    ok: true,
    payRotateN: n,
    slot,
    nextKeySource: next,
    pattern: "env,env,env,env,settings",
    envReady: rielPay.isReady("env"),
    settingsReady: rielPay.isReady("settings"),
    note: "Slot 0-3 = Render RIELPAY_API_KEY · Slot 4 = Admin Settings rielpayApiKey",
  });
});

app.put("/api/admin/settings", adminAuth, (req, res) => {
  const body = req.body || {};
  const allowed = [
    "siteName", "taglineKm", "taglineEn", "telegram", "messenger", "announcementKm", "announcementEn", "kaiBotToken", "kaiOrderBotToken", "kaiBotUsername", "kaiChatId", "kaiChannelId", "kaiRouteGames", "kaiAbaKey", "kaiAbaMerchant",
    "supportEmail", "maintenance", "coupons", "autoTopup", "topupProvider", "logoUrl", "bannerUrls", "localProducts",
    "deliveryHours", "tickerSoldBase", "tickerSoldLabel", "resellers", "resellerPrices",
    "tgBotToken", "tgBotUsername", "tgChannelId",
    "robuxAutoEnabled", "robuxCookie", "robuxGroupId", "robuxTotpSecret",
    "paymentGateway", "rielpayApiKey", "rielpayWebhookSecret", "anajakApiKey", "anajakApiUrl",
    "specialItems",
    ...SUPPLIER_SECRET_FIELDS, ...SUPPLIER_PLAIN_FIELDS,
  ];
  const patch = {};
  for (const k of allowed) {
    if (body[k] !== undefined) patch[k] = body[k];
  }
  if (patch.topupProvider !== undefined) {
    const v = String(patch.topupProvider || "khmer").toLowerCase();
    patch.topupProvider = ["khmer", "fox", "both"].includes(v) ? v : "khmer";
  }
  if (patch.logoUrl !== undefined) patch.logoUrl = cleanImageUrl(patch.logoUrl);
  if (patch.logoUrl !== undefined) branding.clearBrandingCache();
  if (patch.bannerUrls !== undefined) {
    patch.bannerUrls = (Array.isArray(patch.bannerUrls) ? patch.bannerUrls : [])
      .map(cleanImageUrl)
      .filter(Boolean)
      .slice(0, 5);
  }
  // Resellers: username list (Telegram) + optional telegramId; fixed prices by pack id
  if (patch.resellers !== undefined) {
    patch.resellers = (Array.isArray(patch.resellers) ? patch.resellers : [])
      .map((r) => ({
        username: String(r.username || "").trim().replace(/^@/, "").toLowerCase().slice(0, 64),
        telegramId: r.telegramId ? Number(r.telegramId) || null : null,
        active: r.active !== false,
        note: String(r.note || "").slice(0, 120),
      }))
      .filter((r) => r.username || r.telegramId)
      .slice(0, 200);
  }
  if (patch.tgBotToken !== undefined) {
    const tok = String(patch.tgBotToken || "").trim().slice(0, 200);
    if (!tok || tok.includes("•")) delete patch.tgBotToken;
    else {
      patch.tgBotToken = tok;
      process.env.TELEGRAM_BOT_TOKEN = tok;
      console.log("[telegram] Admin saved tgBotToken → process.env hydrated");
    }
  }
  for (const k of ["kaiBotToken", "kaiOrderBotToken"]) {
    if (patch[k] !== undefined) {
      const tok = String(patch[k] || "").trim().slice(0, 200);
      if (!tok || tok.includes("•")) delete patch[k];
      else patch[k] = tok;
    }
  }
  if (patch.robuxCookie !== undefined) {
    const c = String(patch.robuxCookie || "").trim();
    if (!c) delete patch.robuxCookie;
    else patch.robuxCookie = c.slice(0, 4096);
  }
  if (patch.robuxTotpSecret !== undefined) {
    const s = String(patch.robuxTotpSecret || "").trim().replace(/\s+/g, "");
    if (!s) delete patch.robuxTotpSecret;
    else patch.robuxTotpSecret = s.slice(0, 128);
  }
  if (patch.robuxGroupId !== undefined) {
    patch.robuxGroupId = String(patch.robuxGroupId || "").replace(/\D/g, "").slice(0, 20);
  }
  if (patch.robuxAutoEnabled !== undefined) {
    patch.robuxAutoEnabled = !!patch.robuxAutoEnabled;
  }
  // ABA PayWay (RielPay) keys may be set in Admin Settings (or env overrides at runtime)
  if (patch.rielpayApiKey === "" || patch.rielpayApiKey === "••••••••") {
    delete patch.rielpayApiKey; // keep existing
  }
  if (patch.anajakApiKey === "" || patch.anajakApiKey === "••••••••") {
    delete patch.anajakApiKey;
  }
  if (patch.rielpayWebhookSecret === "" || patch.rielpayWebhookSecret === "••••••••") {
    delete patch.rielpayWebhookSecret;
  }
  // Supplier API credentials (Admin -> Settings -> Supplier API). Empty / masked = keep the saved value;
  // "__CLEAR__" removes it. ENV values on the host always override these at runtime.
  let supplierChanged = false;
  for (const k of SUPPLIER_SECRET_FIELDS) {
    if (!(k in patch)) continue;
    const raw = String(patch[k] ?? "").trim();
    if (raw === "" || raw === "••••••••") { delete patch[k]; continue; }
    patch[k] = raw === "__CLEAR__" ? "" : raw.replace(/[\s\u200b\ufeff]+/g, "").slice(0, 300);
    supplierChanged = true;
  }
  if ("foxUid" in patch) {
    patch.foxUid = String(patch.foxUid || "").replace(/[^\w.-]/g, "").slice(0, 40);
    supplierChanged = true;
  }
  if ("siteDomain" in patch) {
    patch.siteDomain = normalizeSiteUrl(patch.siteDomain); // "" clears it
    supplierChanged = true;
  }
  if (supplierChanged) { try { catalog.clearPublicCatalogCache?.(); } catch {} try { foxTopup.resetFoxCache?.(); } catch {} }
  if ("paymentGateway" in patch) delete patch.paymentGateway;
  if (patch.specialItems !== undefined) {
    const list = Array.isArray(patch.specialItems) ? patch.specialItems : [];
    patch.specialItems = list
      .slice(0, 40)
      .map((x, i) => ({
        id: String(x?.id || `si-${Date.now()}-${i}`).slice(0, 64),
        enabled: x?.enabled !== false,
        title: String(x?.title || "").slice(0, 80),
        titleKm: String(x?.titleKm || "").slice(0, 80),
        subtitle: String(x?.subtitle || "").slice(0, 100),
        price: Math.max(0, Math.min(9999, Number(x?.price) || 0)),
        gameId: String(x?.gameId || "").slice(0, 80),
        packId: String(x?.packId || "").slice(0, 80),
        badge: String(x?.badge || "SPECIAL").slice(0, 24),
        image: String(x?.image || "").slice(0, 500),
        sort: Number(x?.sort) || i,
      }))
      .filter((x) => x.title || x.titleKm);
  }
  if (patch.tgChannelId !== undefined) {
    patch.tgChannelId = String(patch.tgChannelId || "").trim().slice(0, 64);
    if (patch.tgChannelId) process.env.TELEGRAM_CHANNEL_ID = patch.tgChannelId;
  }
  if (patch.tgBotUsername !== undefined) {
    patch.tgBotUsername = String(patch.tgBotUsername || "").trim().replace(/^@/, "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 64);
  }
  if (patch.resellerPrices !== undefined) {
    const src = patch.resellerPrices && typeof patch.resellerPrices === "object" ? patch.resellerPrices : {};
    const out = {};
    for (const [k, v] of Object.entries(src)) {
      const id = String(k).trim().slice(0, 80);
      const n = Number(v);
      if (!id || !Number.isFinite(n) || n <= 0) continue;
      out[id] = Math.round(n * 100) / 100;
    }
    patch.resellerPrices = out;
  }
  const saved = updateSettings(patch);
  try { rielPay.bindSettings(() => getSettings()); } catch (_) {}
  res.json(maskSettings(saved));
});

/** Which supplier credentials are configured, and where they come from (never returns the values). */
app.get("/api/admin/suppliers/status", adminAuth, (_req, res) => {
  const row = (envNames, key) => { const source = credSource(envNames, key); return { configured: source !== "none", source }; };
  res.json({
    rielpay: { ...row(["RIELPAY_API_KEY"], "rielpayApiKey"), webhookSecret: row(["RIELPAY_WEBHOOK_SECRET"], "rielpayWebhookSecret").configured },
    topupfox: { configured: foxTopup.isFoxReady(), uid: row(["FOX_TOPUP_UID", "FOX_UID"], "foxUid").source, apiKey: row(["FOX_TOPUP_API_KEY", "FOX_API_KEY"], "foxApiKey").source, apiSecret: row(["FOX_TOPUP_API_SECRET", "FOX_API_SECRET"], "foxApiSecret").source },
    khmer: row(["KHMER_TOPUP_API_KEY"], "khmerTopupApiKey"),
    bay2game: row(["BAY2GAME_API_KEY"], "bay2gameApiKey"),
    anajak: row(["ANAJAK_API_KEY", "ANAJAK_KEY"], "anajakApiKey"),
    site: {
      url: publicBaseUrl(),
      source: normalizeSiteUrl(process.env.PUBLIC_BASE_URL || process.env.PUBLIC_SITE_URL || process.env.SITE_URL) ? "env" : (normalizeSiteUrl(getSettings()?.siteDomain) ? "admin" : (publicBaseUrl() ? "host" : "none")),
      webhooks: publicBaseUrl() ? { rielpay: publicBaseUrl() + "/api/webhook/rielpay", anajak: publicBaseUrl() + "/api/webhook/anajak" } : null,
    },
  });
});

const isPrivateIp = (ip) =>
  net.isIP(ip) === 4
    ? /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
    : /^(::1|::|fe80:|fc|fd)/i.test(ip);

/** Admin: DNS records to paste into Namecheap for the chosen domain (target = this server's own host). */
app.get("/api/admin/site/dns-guide", adminAuth, (req, res) => {
  const url = normalizeSiteUrl(req.query.domain || getSettings()?.siteDomain || "");
  if (!url) return res.status(400).json({ ok: false, error: "ដាក់ domain ជាមុន" });
  const domain = new URL(url).hostname;
  // Target = the host this panel is served from (e.g. yuki-xxxx.onrender.com), unless that is the domain itself.
  let target = "";
  try { target = new URL(String(process.env.RENDER_EXTERNAL_URL || "")).hostname; } catch {}
  const reqHost = String(req.headers["x-forwarded-host"] || req.get("host") || "").split(",")[0].trim().split(":")[0].toLowerCase();
  if (!target && reqHost && reqHost !== domain) target = reqHost;
  const twoLevel = /\.(com|org|net|edu|gov)\.[a-z]{2}$|\.(co|ac|org)\.(uk|nz|jp)$/i.test(domain);
  const labels = domain.split(".");
  const rootLabels = twoLevel ? 3 : 2;
  const isSub = labels.length > rootLabels;
  const sub = isSub ? labels.slice(0, labels.length - rootLabels).join(".") : "@";
  const out = { ok: true, domain, target, isSubdomain: isSub, records: [], notes: [] };
  if (!target) {
    out.notes.push("រក target host មិនឃើញ — បើកផ្ទាំង Admin តាម URL របស់ host (ឧ. xxx.onrender.com) រួចសាកម្តងទៀត។");
    return res.json(out);
  }
  if (isSub) {
    out.records.push({ type: "CNAME Record", host: sub, value: target, ttl: "Automatic" });
  } else {
    out.records.push({ type: "URL Redirect Record (Unmasked)", host: "@", value: `https://${target}`, ttl: "Automatic" });
    out.notes.push("Namecheap មិនអនុញ្ញាត CNAME លើ @ ទេ។ ប្រើ subdomain (ឧ. shop." + domain + ") ឬ Cloudflare ដើម្បីឲ្យ domain ដើមដំណើរការ (ជាមួយ HTTPS ពេញ)។");
  }
  out.notes.push("Namecheap → Domain List → Manage → Advanced DNS → Add New Record (nameserver ត្រូវជា Namecheap BasicDNS)។");
  out.notes.push("បើ host មិនទទួលស្គាល់ domain (Render ជាដើម) ត្រូវ Add custom domain នៅ host ឬប្រើ Cloudflare Host-header rewrite។");
  res.json(out);
});

/** Admin: does this domain point at THIS server? DNS lookup + HTTPS probe of /api/health (compares boot id). */
app.post("/api/admin/site/check", adminAuth, async (req, res) => {
  const url = normalizeSiteUrl(req.body?.domain || getSettings()?.siteDomain || "");
  if (!url) return res.status(400).json({ ok: false, error: "domain មិនត្រឹមត្រូវ ឬមិនទាន់ដាក់" });
  const host = new URL(url).hostname;
  const out = { domain: host, dns: { cname: [], a: [], aaaa: [] }, reachable: false, sameServer: false, hint: "" };
  const safe = async (fn) => { try { return await fn(); } catch { return []; } };
  out.dns.cname = await safe(() => dnsp.resolveCname(host));
  out.dns.a = await safe(() => dnsp.resolve4(host));
  out.dns.aaaa = await safe(() => dnsp.resolve6(host));
  const ips = [...out.dns.a, ...out.dns.aaaa];
  if (!ips.length) {
    out.hint = "DNS មិនទាន់រកឃើញ — ពិនិត្យ record នៅ Namecheap/Cloudflare ហើយរង់ចាំ propagate (៥ នាទី–២៤ ម៉ោង)។";
    return res.json({ ok: true, ...out });
  }
  if (ips.some(isPrivateIp)) {
    out.hint = "domain ចង្អុលទៅ IP ឯកជន — មិនអាចសាកបាន។";
    return res.json({ ok: true, ...out });
  }
  try {
    const r = await fetch(`https://${host}/api/health`, { redirect: "manual", signal: AbortSignal.timeout(9000), headers: { "User-Agent": "YukiSiteCheck/1.0" } });
    out.reachable = true;
    out.status = r.status;
    const j = await r.json().catch(() => null);
    out.sameServer = !!(j && j.boot === BOOT_ID);
    out.hint = out.sameServer
      ? "✅ domain ទៅដល់ server នេះត្រឹមត្រូវ"
      : r.status === 404 || r.status === 421
        ? "DNS រួចហើយ តែ host មិនទទួលស្គាល់ domain (ត្រូវ Add custom domain នៅ host ឬប្រើ Cloudflare Host-header rewrite)"
        : "domain ឆ្លើយតប តែមិនមែន server នេះ (ប្រហែលនៅចង្អុលទៅ server ចាស់ ឬ cache DNS)";
  } catch (e) {
    out.hint = "DNS រួច តែ HTTPS មិនទាន់ដំណើរការ (" + String(e?.cause?.code || e?.message || "error").slice(0, 60) + ") — HTTPS/certificate ប្រហែលមិនទាន់រួច។";
  }
  res.json({ ok: true, ...out });
});

/** Check a supplier key by reading the account balance (read-only, no order is placed). */
app.post("/api/admin/suppliers/test", adminAuth, async (req, res) => {
  const id = String(req.body?.id || "");
  const fns = { topupfox: () => foxTopup.getBalance(), khmer: () => khmerTopup.getBalance(), bay2game: () => bay2game.getBalance() };
  if (!fns[id]) return res.status(400).json({ ok: false, error: "unknown supplier" });
  try {
    const b = await fns[id]();
    const bal = b && typeof b === "object" ? (b.balance ?? b.data?.balance ?? null) : b;
    res.json({ ok: true, balance: bal });
  } catch (e) {
    console.warn(`[suppliers] test ${id} failed:`, e?.code || "", String(e?.message || e).slice(0, 160));
    res.json({ ok: false, error: String(e?.message || "failed").slice(0, 160) });
  }
});

// TopupFox credential check (no secret values returned): where each value comes from, its length/shape, and
// the result of one encrypted call (ID lookup) and one signed+encrypted call that cannot create an order.
app.get("/api/admin/fox-debug", adminAuth, async (_req, res) => {
  const src = (names, key) => credSource(names, key);
  const shape = (v) => ({ length: String(v || "").length, hasColon: String(v || "").includes(":"), allBullets: /^[•*]+$/.test(String(v || "")) });
  const out = {
    ready: foxTopup.isFoxReady(),
    uid: { source: src(["FOX_TOPUP_UID", "FOX_UID"], "foxUid"), ...shape(cred(["FOX_TOPUP_UID", "FOX_UID"], "foxUid")) },
    apiKey: { source: src(["FOX_TOPUP_API_KEY", "FOX_API_KEY"], "foxApiKey"), ...shape(cred(["FOX_TOPUP_API_KEY", "FOX_API_KEY"], "foxApiKey")) },
    apiSecret: { source: src(["FOX_TOPUP_API_SECRET", "FOX_API_SECRET"], "foxApiSecret"), ...shape(cred(["FOX_TOPUP_API_SECRET", "FOX_API_SECRET"], "foxApiSecret")) },
  };
  const tryCall = async (fn) => { try { await fn(); return "ok"; } catch (e) { return String(e && e.message || e).slice(0, 300); } };
  if (out.ready) {
    out.balance = await tryCall(() => foxTopup.getBalance());
    out.signedGet = await tryCall(() => foxTopup.listOrders());
  }
  res.json(out);
});

// Telegram login check: which bot + which origin the login popup will use. BotFather /setdomain must be exactly this host, on exactly this bot.
app.get("/api/admin/tg-login-debug", adminAuth, async (req, res) => {
  const botId = await resolveTelegramBotId().catch(() => "");
  let host = String(req.headers["x-forwarded-host"] || req.get("host") || "").split(",")[0].trim();
  try { const pu = publicBaseUrl(); if (pu) host = new URL(pu).host; } catch {}
  res.json({
    botUsername: tg.botUsername ? tg.botUsername() : "",
    botId,
    originSentToTelegram: "https://" + host,
    setDomainInBotFatherMustBe: host,
    requestHost: req.get("host"),
    publicBaseUrl: (() => { try { return publicBaseUrl(); } catch { return ""; } })(),
    loginReady: !!tg.isLoginReady?.(),
    hint: "In @BotFather: /setdomain -> choose bot @" + (tg.botUsername ? tg.botUsername() : "?") + " -> send exactly: " + host,
  });
});

app.get("/api/admin/payment-test", adminAuth, async (_req, res) => {
  res.json({ note: "ABA PayWay", payment: await rielPay.diagnose() });
});

app.get("/api/admin/integrations", adminAuth, async (_req, res) => {
  const out = {
    paymentReady: khmerSystem.isPaymentReady(),
    topupReady: khmerTopup.isTopupReady(),
    balance: null,
    gamesCount: null,
    error: null,
  };
  if (khmerTopup.isTopupReady()) {
    try {
      const me = await khmerTopup.getBalance();
      out.balance = me.balance;
      out.username = me.username;
      const g = await khmerTopup.listGames();
      out.gamesCount = (g.games || []).length;
    } catch (e) {
      out.error = e.message;
    }
  }
  res.json(out);
});



app.get("/api/admin/gift-stock", adminAuth, (_req, res) => {
  res.json({ stock: getGiftStock(), counts: stockSummary() });
});

app.put("/api/admin/gift-stock/:packId", adminAuth, (req, res) => {
  const packId = String(req.params.packId || "").trim();
  if (!packId) return res.status(400).json({ error: "bad_pack" });
  const mode = String(req.body?.mode || "replace");
  const raw = req.body?.codes;
  let codes = [];
  if (typeof raw === "string") {
    codes = raw.split(/[\n,;]+/);
  } else if (Array.isArray(raw)) {
    codes = raw;
  }
  mode === "append" ? addPackStock(packId, codes) : setPackStock(packId, codes);
  const autoDelivered = fulfillAwaitingStock(packId);
  const count = stockCount(packId);
  res.json({ packId, count, autoDelivered, stock: getGiftStock()[packId] || [] });
});

app.get("/api/admin/local-products", adminAuth, (_req, res) => {
  const s = getSettings();
  let products;
  const usingDefaults = !(Array.isArray(s.localProducts) && s.localProducts.length);
  if (!usingDefaults) {
    const byId = new Map(s.localProducts.map((g) => [String(g.id), g]));
    for (const d of DEFAULT_LOCAL_PRODUCTS) {
      if (!byId.has(String(d.id))) byId.set(String(d.id), d);
    }
    products = [...byId.values()];
  } else {
    products = DEFAULT_LOCAL_PRODUCTS;
  }
  products = products.filter((g) => g && g.id);
  {
    const byId = new Map(products.map((g) => [String(g.id), g]));
    for (const d of DEFAULT_LOCAL_PRODUCTS) {
      if (!byId.has(String(d.id))) byId.set(String(d.id), { ...d });
    }
    products = [...byId.values()];
  }
  res.json({
    products,
    usingDefaults,
    stockCounts: stockSummary(),
  });
});

app.put("/api/admin/local-products", adminAuth, (req, res) => {
  const body = req.body || {};
  let list = Array.isArray(body.products) ? body.products : [];
  // sanitize
  list = list
    .map((g) => {
      if (!g || !g.id) return null;
      const packs = (Array.isArray(g.packs) ? g.packs : [])
        .map((p) => {
          let img = String(p.image || "").trim();
          if (!(/^\/uploads\/[\w.-]{1,100}$/.test(img) || /^https:\/\/[^\s"'<>]{1,490}$/.test(img))) img = "";
          return {
            id: String(p.id || "").trim(),
            name: String(p.name || p.id || "").trim(),
            nameKm: String(p.nameKm || p.name || p.id || "").trim(),
            price: Number(p.price),
            cost: Number(p.cost != null ? p.cost : p.price),
            category: (String(p.category || "").trim().toLowerCase() === "gift card" ? "Roblox" : String(p.category || "Roblox")),
            bonus: p.bonus ? String(p.bonus).trim().slice(0, 24) : "",
            tag: p.tag ? String(p.tag).trim().slice(0, 24) : "",
            image: img,
          };
        })
        .filter((p) => p.id && Number.isFinite(p.price) && p.price > 0);
      return {
        id: String(g.id).trim().toLowerCase().replace(/[^a-z0-9-]/g, "-"),
        name: String(g.name || g.id).trim(),
        nameKm: String(g.nameKm || g.name || g.id).trim(),
        region: String(g.region || ""),
        blurbKm: String(g.blurbKm || ""),
        blurbEn: String(g.blurbEn || ""),
        famous: !!g.famous,
        hot: !!g.hot,
        open: g.open !== false,
        showWhenOff: !!g.showWhenOff,
        hue: Number(g.hue) || 210,
        mark: String(g.mark || "GC").slice(0, 4),
        image: (function () {
          let u = String(g.image || "").trim();
          if (/^\/uploads\/[\w.-]{1,100}$/.test(u) || /^\/icons\/[\w.-]{1,100}$/.test(u) || /^https:\/\/[^\s"'<>]{1,490}$/.test(u)) return u;
          return "";
        })(),
        banners: cleanBanners(g.banners, g.banner),
        banner: cleanBanners(g.banners, g.banner)[0] || "",
        deliveryType: ["stock", "live_chat", "robux_send", "gift_code", "topup"].includes(g.deliveryType)
          ? (g.deliveryType === "gift_code" ? "stock" : g.deliveryType)
          : "stock",
        requireUsername: !!g.requireUsername,
        hasZone: false,
        servers: [],
        idHintKm: String(g.idHintKm || "").trim().slice(0, 120),
        idHintEn: String(g.idHintEn || g.idHintKm || "").trim().slice(0, 120),
        // Admin note under username. Previously dropped here, so edits to local-product notes never saved.
        // Always stored (even empty) so Admin can clear it instead of the built-in default coming back.
        notesKm: String(g.notesKm == null ? "" : g.notesKm).trim().slice(0, 1500),
        notesEn: String(g.notesEn != null ? g.notesEn : g.notesKm == null ? "" : g.notesKm).trim().slice(0, 1500),
        tutorialVideoUrl: (() => {
          const u = String(g.tutorialVideoUrl || "").trim();
          if (/^\/uploads\/[\w.-]{1,120}$/.test(u)) return u;
          if (/^https:\/\/[^\s"'<>]{1,490}$/.test(u)) return u;
          return "";
        })(),
        tutorialVideoTitle: String(g.tutorialVideoTitle || "").trim().slice(0, 120),
        customerNoteKm: String(g.customerNoteKm || "").trim().slice(0, 1000),
        customerNoteEn: String(g.customerNoteEn || "").trim().slice(0, 1000),
        supportContact: String(g.supportContact || "https://t.me/kairozen_support").trim().slice(0, 120),
        safetyGuide: cleanGuide(g.safetyGuide),
        sectionTitles: cleanSections(g.sectionTitles),
        packs,
      };
    })
    .filter(Boolean);
  const updated = updateSettings({ localProducts: list });
  res.json({ products: updated.localProducts || list });
});

app.get("/api/admin/kt-games", adminAuth, async (req, res) => {
  if (!khmerTopup.isTopupReady()) {
    return res.status(503).json({ error: "KHMER_TOPUP_API_KEY not set" });
  }
  try {
    const games = await catalog.fetchSupplierGames(true);
    const out = { games, selection: getSettings().ktSelection };
    if (req.query.raw) out.raw = catalog.rawSupplierGames();
    res.json(out);
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

app.put("/api/admin/kt-selection", adminAuth, (req, res) => {
  const selection = catalog.sanitizeSelection(req.body);
  updateSettings({ ktSelection: selection });
  res.json({ selection });
});


app.get("/api/admin/fox-games", adminAuth, async (req, res) => {
  if (!foxTopup.isFoxReady()) {
    return res.status(503).json({ error: "KAIROZEN_UID / KAIROZEN_API_KEY not set" });
  }
  try {
    const data = await foxTopup.listProductsCached();
    if (req.query.raw) {
      return res.json({ raw: data, selection: getSettings().foxSelection || { markupPercent: 0, games: {} } });
    }
    const games = foxTopup.normalizeGamesPayload(data);
    res.json({ games, selection: getSettings().foxSelection || { markupPercent: 0, games: {} } });
  } catch (e) {
    res.status(502).json({ error: e.message, code: e.code });
  }
});

app.get("/api/admin/fox/balance", adminAuth, async (req, res) => {
  if (!foxTopup.isFoxReady()) return res.status(503).json({ error: "Fox not configured" });
  try {
    const bal = await foxTopup.getBalance();
    res.json(bal);
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

app.get("/api/admin/b2g-games", adminAuth, async (req, res) => {
  if (!bay2game.isBay2GameReady()) return res.status(503).json({ error: "BAY2GAME_API_KEY not set" });
  try {
    const games = await bay2game.listGamesCached(true);
    const selection = getSettings().b2gSelection || { markupPercent: 0, games: {} };
    res.json(req.query.raw ? { raw: games, selection } : { games, selection });
  } catch (e) {
    res.status(502).json({ error: e.message, code: e.code });
  }
});

app.get("/api/admin/b2g/balance", adminAuth, async (_req, res) => {
  if (!bay2game.isBay2GameReady()) return res.status(503).json({ error: "Bay2Game not configured" });
  try {
    res.json(await bay2game.getBalance());
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

app.put("/api/admin/b2g-selection", adminAuth, (req, res) => {
  const body = req.body || {};
  const cur = getSettings();
  const b2gSelection = {
    markupPercent: Number(body.markupPercent) || 0,
    games: body.games && typeof body.games === "object" ? body.games : (cur.b2gSelection?.games || {}),
  };
  updateSettings({ b2gSelection });
  try { catalog.clearPublicCatalogCache?.(); } catch {}
  res.json({ ok: true, b2gSelection });
});


app.put("/api/admin/fox-selection", adminAuth, (req, res) => {
  const body = req.body || {};
  const cur = getSettings();
  const foxSelection = {
    markupPercent: Number(body.markupPercent) || 0,
    games: body.games && typeof body.games === "object" ? body.games : (cur.foxSelection?.games || {}),
  };
  try {
    updateSettings({ foxSelection });
  } catch (e) {
    console.error("[fox-selection] save failed (DATA_DIR writable?):", e?.message || e);
    return res.status(500).json({ error: "សរសេរ db មិនបាន: " + (e?.code || e?.message || "write error") });
  }
  try { catalog.clearPublicCatalogCache?.(); } catch {}
  res.json({ ok: true, foxSelection });
});



app.get("/api/admin/kt-prices", adminAuth, async (req, res) => {
  const provider = String(req.query.provider || "khmer").toLowerCase() === "dino" ? "dino" : "khmer";
  if (provider === "khmer" && !khmerTopup.isTopupReady()) {
    return res.status(503).json({ error: "KHMER_TOPUP_API_KEY not set" });
  }
  try {
    const data = await priceWatch.latestChanges(provider);
    res.json({ ok: true, ...data, snapshots: priceWatch.listSnapshots(provider, 15) });
  } catch (e) {
    console.error("[kt-prices]", e);
    res.status(502).json({ ok: false, error: e.message || String(e) });
  }
});

app.post("/api/admin/kt-prices/snapshot", adminAuth, async (req, res) => {
  const provider = String(req.body?.provider || req.query.provider || "khmer").toLowerCase() === "dino" ? "dino" : "khmer";
  if (provider === "khmer" && !khmerTopup.isTopupReady()) {
    return res.status(503).json({ error: "KHMER_TOPUP_API_KEY not set" });
  }
  try {
    const r = await priceWatch.takeSnapshot(provider, { force: true });
    // Don't serialize full prices map to client (huge)
    res.json({
      ok: true,
      skipped: r.skipped,
      provider: r.provider,
      previousAt: r.previousAt || null,
      snapshot: r.snapshot ? { at: r.snapshot.at, count: r.snapshot.count } : null,
      changes: r.changes || [],
      snapshots: priceWatch.listSnapshots(provider, 15),
    });
  } catch (e) {
    console.error("[kt-prices/snapshot]", e);
    res.status(502).json({ ok: false, error: e.message || String(e) });
  }
});



/* ---------- Image uploads (game + package images) ---------- */
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
app.use(
  "/uploads",
  express.static(UPLOAD_DIR, {
    dotfiles: "deny",
    index: false,
    maxAge: "30d",
    immutable: true,
    setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
  }),
);

/** Identify the image from its real bytes (never trust the filename / content-type). SVG is rejected on purpose. */
function sniffImage(b) {
  if (!Buffer.isBuffer(b) || b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.toString("ascii", 0, 4) === "GIF8") return "gif";
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

app.post("/api/admin/upload", adminAuth, express.raw({ type: () => true, limit: "4mb" }), (req, res) => {
  const ext = sniffImage(req.body);
  if (!ext) return res.status(400).json({ error: "bad_image" });
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), req.body);
  res.json({ url: `/uploads/${name}` });
});

/** Identify mp4/mov/webm from real bytes (never trust filename / content-type). */
function sniffVideo(b) {
  if (!Buffer.isBuffer(b) || b.length < 16) return null;
  if (b.toString("ascii", 4, 8) === "ftyp") return "mp4"; // mp4 / m4v / mov (iPhone)
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  return null;
}

/* Tutorial video upload (TikTok Khmer admin) — max 60MB, mp4 / mov / webm */
app.post("/api/admin/upload-video", adminAuth, express.raw({ type: () => true, limit: "60mb" }), (req, res) => {
  const ext = sniffVideo(req.body);
  if (!ext) return res.status(400).json({ error: "bad_video" });
  const name = `vid-${Date.now().toString(36)}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), req.body);
  res.json({ url: `/uploads/${name}`, size: req.body.length });
});

/* ---------- Branding: favicon / app icon / manifest follow the logo uploaded in Admin ---------- */
const ICON_CACHE = "public, max-age=3600"; // links carry ?v=<logo hash>, so a new logo is picked up immediately
function defaultIconPath(file) {
  for (const base of [path.join(DIST, "icons"), path.join(ROOT, "public", "icons")]) {
    const p = path.join(base, file);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
async function sendIcon(res, size, kind, fallbackFile) {
  const r = await branding.renderLogo(size, kind).catch(() => null);
  res.setHeader("Cache-Control", ICON_CACHE);
  if (r) return res.type(r.type).send(r.buf);
  const p = defaultIconPath(fallbackFile);
  return p ? res.sendFile(p) : res.status(404).end();
}
const ICON_ROUTES = [
  ["/favicon-48.png", 48, "any", "icon-192.png"],
  ["/favicon.ico", 48, "any", "icon-192.png"],
  ["/apple-touch-icon.png", 180, "apple", "apple-touch-icon.png"],
  ["/icons/app-192.png", 192, "any", "icon-192.png"],
  ["/icons/app-512.png", 512, "any", "icon-512.png"],
  ["/icons/app-maskable-192.png", 192, "maskable", "maskable-192.png"],
  ["/icons/app-maskable-512.png", 512, "maskable", "maskable-512.png"],
];
for (const [route, size, kind, fallback] of ICON_ROUTES) {
  app.get(route, (_req, res) => sendIcon(res, size, kind, fallback));
}
app.get("/manifest.webmanifest", (_req, res) => {
  let base = {};
  for (const p of [path.join(DIST, "manifest.webmanifest"), path.join(ROOT, "public", "manifest.webmanifest")]) {
    try {
      base = JSON.parse(fs.readFileSync(p, "utf8"));
      break;
    } catch {}
  }
  res.setHeader("Cache-Control", "no-cache");
  res.type("application/manifest+json").send(JSON.stringify(branding.buildManifest(base)));
});

/** OPEN ABA Mobile — MUST be before SPA catch-all or React treats /open-aba as admin */
app.get("/open-aba", (req, res) => khmerSystemPay.openAbaRoute(req, res));

if (fs.existsSync(DIST)) {
  // Serve assets but NEVER auto-serve index.html (we inject ADMIN_PATH ourselves)
  app.use(
    express.static(DIST, {
      index: false,
      dotfiles: "deny",
      maxAge: isProd ? "7d" : 0,
      setHeaders: (res, filePath) => {
        const f = path.basename(filePath);
        const relativePath = path.relative(DIST, filePath);
        if (relativePath.startsWith(`v2-assets${path.sep}`) && /\.(js|css)$/i.test(f)) {
          res.setHeader("Cache-Control", "no-cache");
        }
        // The service worker + manifest must always be revalidated so app updates reach installed users.
        if (f === "sw.js" || f === "manifest.webmanifest" || f === "offline.html") {
          res.setHeader("Cache-Control", "no-cache");
        }
        // HTML pages (e.g. /html/v2/reseller.html) must never be stuck in browser cache for 7 days
        if (/\.html?$/i.test(f)) res.setHeader("Cache-Control", "no-cache");
        if (f === "sw.js") res.setHeader("Service-Worker-Allowed", "/");
        if (f === "manifest.webmanifest") res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
      },
    }),
  );

  // v2 static assets (outside /html so catch-all never redirects them)
  app.use(
    "/v2-assets",
    express.static(path.join(ROOT, "public", "v2-assets"), {
      dotfiles: "deny",
      setHeaders: (res, fp) => {
        if (/\.(js|css)$/i.test(fp)) res.setHeader("Cache-Control", "no-cache");
      },
    }),
  );
  app.use(
    "/v2-assets",
    express.static(path.join(DIST, "v2-assets"), {
      dotfiles: "deny",
      setHeaders: (res, fp) => {
        if (/\.(js|css)$/i.test(fp)) res.setHeader("Cache-Control", "no-cache");
      },
    }),
  );

  // ---- HTML storefront — prefer tree that has v2 (navy UX) ----
  const HTML_SITE = path.join(DIST, "html");
  const HTML_FALLBACK = path.join(ROOT, "public", "html");
  function resolveHtmlRoot() {
    const candidates = [HTML_SITE, HTML_FALLBACK];
    // Prefer a root that actually contains the v2 storefront
    for (const c of candidates) {
      if (fs.existsSync(path.join(c, "v2", "index.html"))) return c;
    }
    for (const c of candidates) {
      if (fs.existsSync(path.join(c, "index.html"))) return c;
    }
    return HTML_FALLBACK;
  }
  const htmlRoot = resolveHtmlRoot();
  console.log("[storefront] htmlRoot=", htmlRoot, "v2=", fs.existsSync(path.join(htmlRoot, "v2", "index.html")));
  const sendHtml = (res, name) => {
    const fp = path.join(htmlRoot, name);
    if (!fs.existsSync(fp)) return false;
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.sendFile(fp);
    return true;
  };

  // FORCE navy/blue v2 storefront — always try public + dist (ignore STOREFRONT_V2 off unless explicit "0")
  const useV2 = () => String(process.env.STOREFRONT_V2 ?? "1").trim() !== "0";
  const v2Candidates = (name) => [
    path.join(ROOT, "public", "html", "v2", name),
    path.join(DIST, "html", "v2", name),
    path.join(HTML_FALLBACK, "v2", name),
    path.join(htmlRoot, "v2", name),
  ];
  const v2PageCache = new Map();
  const sendV2 = (res, name) => {
    if (!useV2()) {
      console.warn("[storefront] STOREFRONT_V2=0 — using legacy pages");
      return false;
    }
    for (const fp of v2Candidates(name)) {
      if (!fs.existsSync(fp)) continue;
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("X-PP-Home", "v2");
      res.setHeader("X-PP-V2-File", fp.replace(ROOT, ""));
      // Tiny in-memory cache (10s) so a page flood does not hit the disk on every request
      const hit = v2PageCache.get(fp);
      if (hit && Date.now() - hit.t < 10_000) {
        res.type("html").send(hit.body);
        return true;
      }
      try {
        const body = fs.readFileSync(path.resolve(fp));
        v2PageCache.set(fp, { t: Date.now(), body });
        res.type("html").send(body);
      } catch {
        res.sendFile(path.resolve(fp));
      }
      return true;
    }
    console.error("[storefront] v2 missing for", name, "tried", v2Candidates(name));
    return false;
  };

  function escHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]),
    );
  }

  /** Build static game cards so home works without JS (iOS Safari / blocked scripts). */
  function ssrGameCards(games, hot) {
    const list = Array.isArray(games) ? games : [];
    if (!list.length) {
      return `<div style="grid-column:1/-1;text-align:center;color:#b8d4f5;padding:20px">No games available</div>`;
    }
    return list
      .map((g) => {
        const packs = (g.packs || [])
          .filter((p) => p.inStock !== false)
          .map((p) => Number(p.price))
          .filter((n) => n > 0);
        const from = packs.length ? Math.min(...packs) : null;
        const mark = escHtml(String(g.name || "?").trim().charAt(0).toUpperCase());
        const img = g.image
          ? `<img src="${escHtml(g.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;display:block" onerror="this.style.display='none'">`
          : `<span style="font-size:40px;font-weight:800;color:#5eb0ff;display:flex;align-items:center;justify-content:center;height:100%;width:100%">${mark}</span>`;
        const badge = hot
          ? `<span style="position:absolute;top:0;left:0;background:#1d6adf;color:#fff;font-size:10px;font-weight:800;padding:2px 8px;border-bottom-right-radius:8px;z-index:1">TOP</span>`
          : "";
        return `<a class="pp-game-card" href="/game/${encodeURIComponent(g.id)}" style="display:block!important;text-decoration:none;color:#e8f1ff!important;background:#121a2b;border:1px solid rgba(29,106,223,.28);border-radius:14px;overflow:hidden;opacity:1!important;visibility:visible!important">
  <div class="pp-game-art" style="position:relative;aspect-ratio:1/1;background:#0c1220;display:flex;align-items:center;justify-content:center;overflow:hidden">${badge}${img}</div>
  <div class="pp-game-body" style="padding:8px 10px 10px">
    <div class="pp-game-name" style="font-weight:700;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#e8f1ff!important">${escHtml(g.name)}</div>
    ${from != null ? `<div class="pp-game-from" style="font-size:11px;color:#b8d4f5;margin-top:2px">From $${Number(from).toFixed(2)}</div>` : ""}
    <span class="pp-game-cta" style="display:block;text-align:center;margin-top:8px;padding:7px 0;border-radius:999px;font-weight:800;font-size:12px;color:#041428;background:linear-gradient(90deg,#1d6adf,#5eb0ff)">TOP UP</span>
  </div></a>`;
      })
      .join("\n");
  }

  function injectHomeCatalog(html, games) {
    const open = (games || []).filter((g) => g && g.open !== false);
    const trending = open.filter((g) => g.hot || g.famous || g.featured);
    const trendCards = ssrGameCards(trending.length ? trending : open.slice(0, 8), true);
    const allCards = ssrGameCards(open, false);
    let out = html;
    // Replace empty [data-catalog-grid] insides for trending then all (first match each)
    out = out.replace(
      /(<div[^>]*data-catalog-section="trending"[^>]*>[\s\S]*?<section[^>]*data-catalog-grid[^>]*>)([\s\S]*?)(<\/section>)/i,
      `$1\n${trendCards}\n$3`,
    );
    out = out.replace(
      /(<div[^>]*data-catalog-section="all"[^>]*>[\s\S]*?<section[^>]*data-catalog-grid[^>]*>)([\s\S]*?)(<\/section>)/i,
      `$1\n${allCards}\n$3`,
    );
    // Hide skeletons
    out = out.replace(/data-catalog-skeleton/g, 'data-catalog-skeleton hidden style="display:none!important"');
    return out;
  }

  // Serve public/html first so /html/v2/assets always resolves
  app.use("/html", express.static(path.join(ROOT, "public", "html"), {
    dotfiles: "deny",
    index: false,
    setHeaders: (res, fp) => {
      if (/\.(js|css|html)$/i.test(fp)) res.setHeader("Cache-Control", "no-cache");
      else res.setHeader("Cache-Control", "public, max-age=86400");
    },
  }));
  app.use("/html", express.static(htmlRoot, {
    dotfiles: "deny",
    index: false,
    setHeaders: (res, fp) => {
      if (/\.(js|css|html)$/i.test(fp)) res.setHeader("Cache-Control", "no-cache");
      else res.setHeader("Cache-Control", "public, max-age=86400");
    },
  }));
  app.get(["/", "/index.html"], async (req, res, next) => {
    // ALWAYS prefer full navy UX (v2). Read file as text so we can stamp a marker.
    const tries = [
      path.join(ROOT, "public", "html", "v2", "index.html"),
      path.join(DIST, "html", "v2", "index.html"),
      path.join(htmlRoot, "v2", "index.html"),
    ];
    for (const fp of tries) {
      if (!fs.existsSync(fp)) continue;
      try {
        let html = fs.readFileSync(fp, "utf8");
        if (!html.includes("data-pp-home=")) {
          html = html.replace("<body", '<body data-pp-home="v2-full"', 1);
        }
        // Admin logo → favicon / og image
        try {
          if (branding.hasLogo()) {
            const origin = `${req.protocol}://${req.get("host")}`;
            const tags = branding.headTags(origin);
            if (html.includes("</head>")) {
              html = html.replace(/<link[^>]+rel="(?:icon|shortcut icon|apple-touch-icon)"[^>]*>\s*/gi, "");
              html = html.replace("</head>", tags + "\n</head>");
            }
            const logo = String(getSettings().logoUrl || "").trim();
            if (logo) {
              html = html.replace(/src="\/html\/img\/yuki-logo\.png"/g, 'src="' + logo.replace(/"/g, "") + '"');
            }
          }
        } catch (e) {
          console.warn("[v2-brand]", e.message);
        }
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        res.setHeader("Pragma", "no-cache");
        res.setHeader("X-PP-Home", "v2-full");
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.send(html);
      } catch (e) {
        console.error("[home-v2]", e.message);
      }
    }
    console.error("[storefront] v2 index missing on disk — last-resort legacy");
    if (sendV2(res, "index.html")) return;
    try {
      const fp = path.join(htmlRoot, "index.html");
      if (!fs.existsSync(fp)) return next();
      let html = fs.readFileSync(fp, "utf8");
      res.setHeader("X-PP-Home", "legacy");
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.send(html);
    } catch (e) {
      return next();
    }
  });
  app.get("/login", (req, res, next) => {
    if (!sendHtml(res, "login.html")) return next();
  });
  // Old receipt URL (/success?code=…) now shows the new v2 invoice page.
  app.get("/success", (req, res, next) => {
    const c = String(req.query.code || "").trim();
    if (c && /^[A-Za-z0-9_-]+$/.test(c)) return res.redirect(302, "/invoice/" + encodeURIComponent(c));
    if (sendV2(res, "invoice.html")) return;
    return next();
  });
  app.get(["/invoice", "/invoice/:id"], (req, res, next) => {
    if (sendV2(res, "invoice.html")) return;
    return next();
  });
  app.get("/support", (req, res, next) => {
    if (sendV2(res, "help.html")) return;
    return next();
  });
  app.get(["/legal", "/legal/:slug"], (req, res, next) => {
    if (req.params.slug && !["terms", "privacy", "cookies"].includes(req.params.slug)) return res.redirect(302, "/legal/terms");
    if (!req.params.slug) return res.redirect(302, "/legal/terms");
    if (sendV2(res, "legal.html")) return;
    return next();
  });
  app.get("/wallet", (req, res, next) => {
    if (sendV2(res, "wallet.html")) return;
    if (!sendHtml(res, "wallet.html")) return next();
  });
  const SAFE_GAME_ID = /^[A-Za-z0-9_-]+$/;
  // Short, friendly URLs: /game/robux -> the Robux product (override with env ROBUX_DEFAULT_ID).
  const ROBUX_DEFAULT_ID = String(process.env.ROBUX_DEFAULT_ID || "robux-login").trim() || "robux-login";
  const resolveGameAlias = (slug) => (String(slug || "").toLowerCase() === "robux" ? ROBUX_DEFAULT_ID : String(slug || ""));
  // Old / typo URLs -> clean /game/:slug (301)
  app.get(["/html/game/:slug", "/html/game/:slug/*"], (req, res) => {
    const slug = String(req.params.slug || "");
    if (!SAFE_GAME_ID.test(slug)) return res.redirect(301, "/");
    const canon = String(slug).toLowerCase() === "rubux" ? "robux" : slug;
    return res.redirect(301, "/game/" + encodeURIComponent(canon));
  });
  app.get("/game/rubux", (_req, res) => res.redirect(301, "/game/robux"));
  // Common typo / legacy plural — never fall through to React admin
  app.get("/games/:id", (req, res) => {
    const id = String(req.params.id || "");
    if (!SAFE_GAME_ID.test(id)) return res.redirect(302, "/");
    return res.redirect(302, "/game/" + encodeURIComponent(id));
  });
  app.get("/game/:id", (req, res, next) => {
    const id = String(req.params.id || "");
    if (!SAFE_GAME_ID.test(id)) return res.redirect(302, "/");
    const realGameId = resolveGameAlias(id);
    // Force v2 game top-up UI
    const tries = [
      path.join(ROOT, "public", "html", "v2", "game.html"),
      path.join(DIST, "html", "v2", "game.html"),
      path.join(htmlRoot, "v2", "game.html"),
    ];
    for (const fp of tries) {
      if (!fs.existsSync(fp)) continue;
      try {
        let html = fs.readFileSync(fp, "utf8");
        if (realGameId !== id && html.includes("</head>")) {
          html = html.replace("</head>", `<meta name="pp-game" content="${realGameId.replace(/[^A-Za-z0-9_-]/g, "")}">\n</head>`);
        }
        if (branding.hasLogo()) {
          const origin = `${req.protocol}://${req.get("host")}`;
          const tags = branding.headTags(origin);
          html = html.replace(/<link[^>]+rel="(?:icon|shortcut icon|apple-touch-icon)"[^>]*>\s*/gi, "");
          if (html.includes("</head>")) html = html.replace("</head>", tags + "\n</head>");
          const logo = String(getSettings().logoUrl || "").trim();
          if (logo) {
            html = html.replace(/src="\/html\/img\/yuki-logo\.png"/g, 'src="' + logo.replace(/"/g, "") + '"');
          }
        }
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        res.setHeader("X-PP-Home", "v2-game");
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        return res.send(html);
      } catch (e) {
        console.warn("[v2-game]", e.message);
        res.setHeader("X-PP-Home", "v2-game");
        return res.sendFile(path.resolve(fp));
      }
    }
    if (sendV2(res, "game.html")) return;
    const legacy = path.join(htmlRoot, "game.html");
    if (fs.existsSync(legacy)) {
      res.setHeader("Cache-Control", "no-cache");
      return res.sendFile(legacy);
    }
    return next();
  });
  app.get("/html/game.html", (req, res) => {
    const id = String(req.query.id || "").trim();
    if (id && SAFE_GAME_ID.test(id)) return res.redirect(301, "/game/" + encodeURIComponent(id));
    return res.redirect(301, "/");
  });
  // Clean URLs for v2 track / reseller pages
  app.get(["/orders", "/track-order"], (_req, res) => {
    const tries = [
      path.join(ROOT, "public", "html", "v2", "orders.html"),
      path.join(DIST, "html", "v2", "orders.html"),
    ];
    for (const fp of tries) {
      if (fs.existsSync(fp)) {
        res.setHeader("Cache-Control", "no-cache");
        return res.sendFile(path.resolve(fp));
      }
    }
    return res.redirect(302, "/track");
  });
  app.get("/reseller-desk", (_req, res) => {
    const tries = [
      path.join(ROOT, "public", "html", "v2", "reseller.html"),
      path.join(DIST, "html", "v2", "reseller.html"),
    ];
    for (const fp of tries) {
      if (fs.existsSync(fp)) {
        res.setHeader("Cache-Control", "no-cache");
        return res.sendFile(path.resolve(fp));
      }
    }
    return res.redirect(302, "/reseller");
  });

  app.get("/html/index.html", (_req, res) => res.redirect(301, "/"));
  app.get(["/html", "/html/"], (_req, res) => res.redirect(301, "/"));

  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    // Never redirect away from HTML storefront / v2 assets
    if (req.path.startsWith("/html/") || req.path === "/html" || req.path.startsWith("/v2-assets")) {
      return res.status(404).type("text").send("not found");
    }
    // Public React pages (invoice / track / support) — serve SPA, do NOT redirect home
    const publicSpa = [
      "/success",
      "/track",
      "/orders",
      "/support",
      "/reseller",
      "/legal",
      "/special",
    ];
    const isPublicSpa = publicSpa.some(
      (p) => req.path === p || req.path.startsWith(p + "/")
    );
    // React shell: admin console + public SPA routes only
    if (
      !isPublicSpa &&
      req.path !== "/" + ADMIN_PATH &&
      !req.path.startsWith("/" + ADMIN_PATH + "/")
    ) {
      return res.redirect(302, "/");
    }
    // HTML storefront owns these — never inject React shell
    if (req.path.startsWith("/game") || req.path.startsWith("/games") || req.path === "/login") {
      return res.redirect(302, "/");
    }
    if (req.path.startsWith("/assets/") || /\.[a-z0-9]{2,5}$/i.test(req.path)) return res.status(404).end();
    const htmlPath = path.join(DIST, "index.html");
    try {
      let html = fs.readFileSync(htmlPath, "utf8");
      if (branding.hasLogo()) {
        // Replace the default favicon / manifest links with ones that point to the admin logo
        html = html
          .replace(/<link[^>]+rel="(?:icon|shortcut icon|apple-touch-icon|manifest)"[^>]*>\s*/g, "")
          .replace("</head>", `    ${branding.headTags(`${req.protocol}://${req.get("host")}`)}\n  </head>`);
      }
      const inj = `<script>window.__ADMIN_PATH__=${JSON.stringify(ADMIN_PATH)};</script>`;
      if (html.includes("window.__ADMIN_PATH__")) {
        html = html.replace(/<script>window\.__ADMIN_PATH__=.*?<\/script>/, inj);
      } else if (html.includes("</head>")) {
        html = html.replace("</head>", inj + "</head>");
      } else {
        html = inj + html;
      }
      res.type("html").send(html);
    } catch {
      res.sendFile(htmlPath);
    }
  });
} else {
  app.get("/", (_req, res) => {
    res.type("html").send(
      `<h1>Yuki TOPUP API</h1><p>payment=${khmerSystem.isPaymentReady()} topup=${khmerTopup.isTopupReady()}</p>`,
    );
  });
}

app.use((err, _req, res, next) => {
  if (err?.type === "entity.too.large") return res.status(413).json({ error: "too_large" });
  if (res.headersSent) return next(err);
  console.error(err);
  res.status(500).json({ error: "server_error" });
});

// Auto backup every 5 hours → disk + Telegram bot/channel
async function backupAndSendTelegram() {
  try {
    const dest = runAutoBackup();
    if (dest) auditLog("backup_auto", { dest });
  } catch (e) {
    console.error("[backup]", e.message);
  }
  try {
    const payload = exportFullBackup();
    const r = await tg.sendBackupToTelegram(payload);
    auditLog("backup_telegram", { ok: !!r?.ok, error: r?.error || null });
  } catch (e) {
    console.error("[backup-telegram]", e.message);
  }
}
setInterval(() => {
  backupAndSendTelegram();
}, 5 * 60 * 60 * 1000).unref?.();
// first run ~2 min after boot (avoid cold-start race)
setTimeout(() => {
  backupAndSendTelegram();
}, 2 * 60 * 1000).unref?.();




/** Worker / admin helper: list Robux Send queue (secret or admin session). */
function robuxWorkerAuth(req) {
  const secret = (process.env.ROBUX_WORKER_SECRET || process.env.ADMIN_TOKEN || "").trim();
  const h = String(req.headers["x-robux-secret"] || req.headers["x-admin-token"] || "").trim();
  if (secret && h && safeEq(h, secret)) return true;
  return false;
}

app.get("/api/robux/pending", (req, res) => {
  if (!robuxWorkerAuth(req)) return res.status(401).json({ ok: false, error: "unauthorized" });
  const all = listOrders();
  const pending = (all || []).filter(
    (o) =>
      o &&
      (o.status === "queued" || o.status === "paid" || o.status === "processing") &&
      (o.deliveryType === "robux_send" || o.deliveryType === "live_chat") &&
      o.needsManual
  );
  res.json({
    ok: true,
    orders: pending.map((o) => ({
      id: o.id,
      userId: o.userId,
      gameName: o.gameName,
      packName: o.packName,
      qty: o.qty,
      total: o.total,
      status: o.status,
      paidAt: o.paidAt,
      note: o.note,
    })),
  });
});

app.post("/api/robux/complete", express.json(), (req, res) => {
  if (!robuxWorkerAuth(req)) return res.status(401).json({ ok: false, error: "unauthorized" });
  const id = String(req.body?.orderId || "").trim();
  const receipt = String(req.body?.receipt || "").trim().slice(0, 200);
  if (!id) return res.status(400).json({ ok: false, error: "orderId required" });
  const o = getOrder(id);
  if (!o) return res.status(404).json({ ok: false, error: "not_found" });
  if (!["queued", "paid", "processing"].includes(o.status)) {
    return res.status(400).json({ ok: false, error: "bad_status", status: o.status });
  }
  const updated = updateOrder(id, {
    status: "delivered",
    needsManual: false,
    deliveredAt: Date.now(),
    transferReceipt: receipt || o.transferReceipt || "",
    note: (o.note || "") + (receipt ? ` | receipt ${receipt}` : " | marked delivered"),
  });
  try { tg.notifyOrder("delivered", updated).catch(() => {}); } catch {}
  res.json({ ok: true, order: publicOrder(updated) });
});





/* Safety net: every minute (and shortly after boot) deliver any order still waiting for stock */
setInterval(() => {
  // Finish Fox orders even if the buyer closed the page (max 20 per round).
  const open = (listOrders() || []).filter((o) => o && o.topupProvider === "fox" && o.status === "processing").slice(0, 20);
  (async () => { for (const o of open) { await pollFoxStatus(o); await new Promise((r) => setTimeout(r, 200)); } })().catch(() => {});
}, 30 * 1000).unref?.();
setInterval(() => fulfillAwaitingStock(), 60 * 1000).unref?.();
setInterval(() => { reconcilePendingPayments().catch((e) => console.error('[pay-reconcile]', e)); }, 25 * 1000).unref?.();
setTimeout(() => { reconcilePendingPayments().catch(() => {}); }, 15 * 1000).unref?.();

setTimeout(() => fulfillAwaitingStock(), 10 * 1000).unref?.();

app.listen(PORT, () => {
  console.log(`Yuki TOPUP on :${PORT}`);
  catalog.warmCatalog();
  if (isWeakAdminPassword(ADMIN_PASSWORD)) {
    console.warn("[security] ADMIN_PASSWORD is weak or default — set a strong password in Render env (12+ chars, letters+numbers)");
  }
  if (isProd) {
    console.log("[security] HSTS + CSP headers enabled; use Cloudflare WAF in front of the domain");
  }
  try { rielPay.bindSettings(() => getSettings()); } catch (_) {}
  console.log(`  ABA PayWay: ${rielPay.isReady() ? "READY" : "NOT CONFIGURED"}`);
  console.log(`  Khmer System ABA: ${khmerSystemPay.isPaymentReady() ? "READY" : "NOT CONFIGURED"}`);
  console.log(`  Khmer TopUp auto:     ${khmerTopup.isTopupReady() ? "READY" : "NOT CONFIGURED"}`);
});
