/**
 * Kairozen Store reseller API (https://www.kairozenstore.site/v1) — the game top-up supplier.
 * (File keeps its old name `foxTopup.js` and the "fox" provider id so the existing storefront,
 *  admin selection and fulfilment code paths keep working unchanged; only the transport changed.)
 *
 * Env:
 *   KAIROZEN_UID       reseller id   (header X-Uid)
 *   KAIROZEN_API_KEY   api key       (header X-Api-Key)
 *   KAIROZEN_BASE_URL  default https://kairozen-store-nocb.onrender.com (also settable in Admin -> Services)
 * Orders carry `reference` = our order id, so retries are idempotent.
 */
import crypto from "crypto";
import { cred, normalizeApiBase } from "./credentials.js";

export const DEFAULT_KAIROZEN_URL = "https://kairozen-store-nocb.onrender.com";
/** Base origin of the Kairozen Store API: ENV KAIROZEN_BASE_URL > Admin (Services) > default. */
export function kairozenBaseUrl() {
  return normalizeApiBase(cred(["KAIROZEN_BASE_URL"], "kairozenBaseUrl")) || DEFAULT_KAIROZEN_URL;
}
const BASE_URL = () => kairozenBaseUrl() + "/v1";
const uid = () => cred(["KAIROZEN_UID"], "kairozenUid");
const key = () => cred(["KAIROZEN_API_KEY"], "kairozenApiKey");

export function isFoxReady() {
  return /^\d+$/.test(uid()) && key().length >= 8;
}
export function isFoxSigningReady() {
  return isFoxReady();
}

async function request(method, path, body) {
  if (!isFoxReady()) {
    throw Object.assign(new Error("KAIROZEN_UID / KAIROZEN_API_KEY not set"), { code: "not_configured" });
  }
  const headers = { "X-Uid": uid(), "X-Api-Key": key(), Accept: "application/json", "User-Agent": "YukiStore/1.0" };
  if (body) headers["Content-Type"] = "application/json";
  const r = await fetch(`${BASE_URL()}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(method === "POST" ? 35000 : 15000) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = data?.error?.message || data?.message || data?.detail || data?.error || `HTTP ${r.status}`;
    const err = new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
    err.status = r.status;
    err.code = data?.error?.code || data?.code || `HTTP_${r.status}`;
    err.data = data;
    throw err;
  }
  return data;
}
const apiGet = (path) => request("GET", path);
const apiPost = (path, body = {}) => request("POST", path, body);

/* ---------- account / catalog ---------- */

export async function getProfile() {
  return apiGet("/users/me");
}

/** Walk object for first numeric balance-like field */
function pickBalance(obj, depth = 0) {
  if (obj == null || depth > 5) return null;
  if (typeof obj === "number" && Number.isFinite(obj)) return obj;
  if (typeof obj === "string") {
    const n = Number(String(obj).replace(/[$,\s]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  if (typeof obj !== "object") return null;
  const prefer = [
    "balance",
    "wallet_balance",
    "walletBalance",
    "available_balance",
    "availableBalance",
    "credit",
    "credits",
    "amount",
    "usd",
    "money",
  ];
  for (const k of prefer) {
    if (obj[k] != null && typeof obj[k] !== "object") {
      const n = pickBalance(obj[k], depth + 1);
      if (n != null) return n;
    }
  }
  // nested wallet / account objects
  for (const k of ["wallet", "account", "user", "data", "profile", "reseller"]) {
    if (obj[k] && typeof obj[k] === "object") {
      const n = pickBalance(obj[k], depth + 1);
      if (n != null) return n;
    }
  }
  return null;
}

export async function getBalance() {
  const tried = [];
  let me = null;
  let bal = null;
  let source = "";

  // 1) /users/me
  try {
    me = await getProfile();
    tried.push({ path: "/users/me", ok: true });
    bal = pickBalance(me);
    if (bal != null) source = "/users/me";
  } catch (e) {
    tried.push({ path: "/users/me", ok: false, error: e.message });
  }

  // 2) alternate endpoints if still null
  if (bal == null) {
    for (const path of ["/wallet", "/balance", "/account", "/users/me/wallet"]) {
      try {
        const d = await apiGet(path);
        tried.push({ path, ok: true });
        const n = pickBalance(d);
        if (n != null) {
          bal = n;
          source = path;
          if (!me) me = d;
          break;
        }
      } catch (e) {
        tried.push({ path, ok: false, error: e.message || String(e.code || e.status || "") });
      }
    }
  }

  // If still null but profile has explicit 0
  if (bal == null && me) {
    const u = me.user || me.data || me;
    if (u.balance === 0 || u.wallet === 0 || u.credit === 0) {
      bal = 0;
      source = "explicit-zero";
    }
  }

  const u = (me && (me.user || me.data || me)) || {};
  return {
    ok: true,
    balance: bal != null && Number.isFinite(Number(bal)) ? Number(bal) : null,
    source,
    profile: {
      id: u.id || u.uid || u.user_id || null,
      username: u.username || u.name || u.email || null,
      email: u.email || null,
      // small raw snapshot for admin debug (no secrets)
      rawKeys: u && typeof u === "object" ? Object.keys(u).slice(0, 20) : [],
      rawBalanceFields: {
        balance: u.balance,
        wallet: typeof u.wallet === "object" ? u.wallet : u.wallet,
        credit: u.credit,
        credits: u.credits,
      },
    },
    tried,
  };
}

const TTL_MS = 90_000;
let _cache = { at: 0, data: null };
/** Call after credentials/base URL change so the next catalog read hits the new supplier. */
export function resetFoxCache() { _cache = { at: 0, data: null }; }
let _inflight = null;

async function fetchCatalog() {
  const data = await apiGet("/games");
  _cache = { at: Date.now(), data };
  return data;
}

export async function listGames() {
  const now = Date.now();
  if (_cache.data && now - _cache.at < TTL_MS) return _cache.data;
  if (_cache.data && now - _cache.at < TTL_MS * 4) {
    if (!_inflight) {
      _inflight = fetchCatalog().finally(() => {
        _inflight = null;
      });
      _inflight.catch(() => {});
    }
    return _cache.data;
  }
  if (_inflight) {
    try {
      return await _inflight;
    } catch {
      /* fall through */
    }
  }
  return fetchCatalog();
}

export async function listProductsCached() {
  return listGames();
}

export async function getGame(code) {
  return apiGet(`/games/${encodeURIComponent(code)}`);
}

export function warmFoxProducts() {
  if (!isFoxReady()) return;
  listGames().catch((e) => console.warn("[fox] warm failed:", e.message));
  setInterval(() => {
    if (isFoxReady()) listGames().catch(() => {});
  }, TTL_MS).unref?.();
}

/** Turn whatever image reference the Kairozen API returns into an https URL the storefront can load. */
export function mediaUrl(v, base = kairozenBaseUrl()) {
  let u = "";
  if (typeof v === "string") u = v;
  else if (v && typeof v === "object") u = String(v.url || v.src || v.path || v.href || "");
  u = u.trim();
  if (!u || /^(javascript|data:text|vbscript):/i.test(u)) return "";
  if (u.startsWith("data:image/")) return u;
  if (u.startsWith("//")) u = "https:" + u;
  if (/^http:\/\//i.test(u)) u = "https://" + u.slice(7);
  if (/^https:\/\//i.test(u)) return u;
  try {
    return new URL(u.startsWith("/") ? u : "/" + u, base).toString();
  } catch {
    return "";
  }
}

function pickImage(o) {
  if (!o || typeof o !== "object") return "";
  for (const k of ["image", "image_url", "imageUrl", "icon", "icon_url", "iconUrl", "logo", "logo_url", "thumbnail", "thumb", "cover", "banner", "picture", "photo"]) {
    const u = mediaUrl(o[k]);
    if (u) return u;
  }
  return "";
}

export function normalizeGamesPayload(data) {
  const out = [];
  if (!data || typeof data !== "object") return out;
  let list =
    (Array.isArray(data) ? data : null) ||
    data.games ||
    data.data?.games ||
    (Array.isArray(data.data) ? data.data : null);
  if (!list && (data.code || data.items)) list = [data.game || data];
  if (!Array.isArray(list)) list = [];

  for (const g of list) {
    if (!g || typeof g !== "object") continue;
    const slug = String(g.code || g.id || g.slug || "").trim();
    let items = g.items || g.packages || g.products || g.packs || [];
    if (!Array.isArray(items)) items = [];
    const packs = items
      .map((p) => {
        const price = Number(p.reseller_price ?? p.price ?? p.cost ?? p.amount ?? NaN);
        return {
          id: String(p.code ?? p.id ?? p.item_code ?? ""),
          name: String(p.name || p.title || p.label || p.code || ""),
          cost: price,
          price,
          category: String(p.category || p.group || "Diamonds"),
          inStock:
            p.available !== false &&
            p.in_stock !== false &&
            p.open !== false &&
            p.active !== false &&
            p.unavailable !== true,
          image: pickImage(p),
        };
      })
      .filter((p) => p.id && Number.isFinite(p.cost));

    const fields = g.fields || g.inputs || g.required_fields || g.required_inputs || [];
    const fieldNames = (Array.isArray(fields) ? fields : Object.keys(fields || {})).map((f) =>
      String(typeof f === "string" ? f : f?.name || f?.key || "").toLowerCase(),
    );
    const needsZone =
      !!(g.requires_zone || g.needs_zone_id || g.needsZone || g.requires_server) ||
      fieldNames.some((n) => /zone|server/.test(n)) ||
      /mobile\s*legends|mlbb|magic\s*chess/i.test(String(g.name || g.title || slug || ""));

    if (!slug || !packs.length) continue;
    out.push({
      slug,
      id: `fox_${slug}`,
      foxId: slug,
      name: String(g.name || g.title || slug),
      nameKm: String(g.name || g.title || slug),
      open: g.open !== false && g.active !== false && g.enabled !== false,
      needsZone,
      packs,
      provider: "fox",
      image: pickImage(g),
      mark: String(g.name || slug).slice(0, 2).toUpperCase(),
      hue: 25,
    });
  }
  return out;
}

/* ---------- lookup + orders ---------- */

export async function checkId(game, playerId, serverId) {
  const body = { player_id: String(playerId || "") };
  if (serverId) body.server_id = String(serverId);
  return apiPost(`/games/${encodeURIComponent(game)}/lookup`, body);
}

export async function placeOrder({
  gameCode,
  itemCode,
  gameItemId,
  playerId,
  serverId,
  reference,
  extra = {},
} = {}) {
  const body = { ...extra, reference: reference || crypto.randomUUID() };
  if (playerId) body.player_id = String(playerId);
  if (serverId) body.server_id = String(serverId);
  if (gameItemId != null) body.game_item_id = gameItemId;
  else {
    body.game_code = gameCode;
    body.item_code = itemCode;
  }
  return apiPost("/orders", body);
}

export async function getOrder(idOrRef) {
  return apiGet(`/orders/${encodeURIComponent(idOrRef)}`);
}

export async function listOrders() {
  return apiGet("/orders");
}

export function summarizeFoxStatus(status) {
  const s = String(status || "").toLowerCase();
  return {
    done: ["success", "completed", "done", "delivered"].includes(s),
    failed: ["failed", "error", "cancelled", "canceled", "refunded"].includes(s),
    pending: ["queued", "pending", "processing", "partial"].includes(s),
    raw: status,
  };
}
