/**
 * Bay2Game reseller API (3rd top-up supplier)
 * Docs: https://bay2game.xyz (Developer docs)
 * Env (Render only): BAY2GAME_API_KEY  · optional BAY2GAME_URL (default https://api.bay2game.xyz/api)
 *
 * GET /profile?api_key                                → { status, user:{ balance (USD) } }
 * GET /categories?api_key                             → { status, categories:[{ game_code, name, game_fields }] }
 * GET /products?api_key&game_code                     → { status, game, products:[{ product_code, name, sell_price, status }] }
 * GET /create_order?api_key&product_code&game_user_id&game_zone_id&reference
 *                                                     → { status:"SUCCESS", reference, amount, balance_after, ... }
 */
import { cred } from "./credentials.js";
const BASE = (process.env.BAY2GAME_URL || "https://api.bay2game.xyz/api").replace(/\/+$/, "");

function key() {
  return cred(["BAY2GAME_API_KEY"], "bay2gameApiKey");
}

export function isBay2GameReady() {
  return Boolean(key());
}

function redact(s) {
  const k = key();
  let out = String(s || "");
  if (k) out = out.split(k).join("***");
  return out.replace(/api_key=[^&\s"']+/gi, "api_key=***");
}

async function api(path, params = {}, { timeout = 15000 } = {}) {
  if (!isBay2GameReady()) {
    throw Object.assign(new Error("BAY2GAME_API_KEY not set"), { code: "not_configured" });
  }
  const q = new URLSearchParams({ api_key: key() });
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  }
  let r;
  try {
    r = await fetch(`${BASE}${path}?${q}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeout),
    });
  } catch (e) {
    throw Object.assign(new Error(redact(e.message || "network error")), { code: "network" });
  }
  const data = await r.json().catch(() => ({}));
  const st = String(data.status || "").toUpperCase();
  if (!r.ok || (st && st !== "SUCCESS")) {
    const err = new Error(redact(data.message || data.error || `HTTP ${r.status}`));
    err.status = r.status;
    err.code = data.code || (st ? st.toLowerCase() : undefined);
    err.data = data;
    throw err;
  }
  return data;
}

export async function getProfile() {
  return api("/profile");
}

export async function getBalance() {
  const d = await getProfile();
  const u = d.user || d.data || d;
  const n = Number(u.balance);
  return {
    balance: Number.isFinite(n) ? n : null,
    currency: "USD",
    profile: { username: u.username || null, role: u.role || null, status: u.status || null },
    source: "bay2game /profile",
  };
}

export async function listCategories() {
  const d = await api("/categories");
  return Array.isArray(d.categories) ? d.categories : [];
}

export async function listProducts(gameCode) {
  const d = await api("/products", { game_code: gameCode });
  return Array.isArray(d.products) ? d.products : [];
}

let _cache = { at: 0, games: null };
const TTL = 60_000;

/** All games + products, normalised for the catalog (cached 60s, stale served on error). */
export async function listGamesCached(force = false) {
  const now = Date.now();
  if (!force && _cache.games && now - _cache.at < TTL) return _cache.games;
  try {
    const cats = await listCategories();
    const games = await Promise.all(
      cats.map(async (c) => {
        const code = String(c.game_code || "").trim();
        if (!code) return null;
        const prods = await listProducts(code).catch(() => []);
        const fields = (Array.isArray(c.game_fields) ? c.game_fields : []).map((f) => String(f).toLowerCase());
        const packs = prods
          .filter((p) => String(p.status || "active").toLowerCase() === "active")
          .map((p) => {
            const cost = Number(p.sell_price);
            return {
              id: String(p.product_code || ""),
              name: String(p.name || p.product_code || ""),
              cost,
              price: cost,
              category: "Diamonds",
              inStock: true,
              image: "",
            };
          })
          .filter((p) => p.id && Number.isFinite(p.cost));
        return {
          slug: code,
          id: `b2g_${code}`,
          b2gId: code,
          name: String(c.name || code),
          nameKm: String(c.name || code),
          open: true,
          needsZone:
            fields.some((f) => /zone|server/.test(String(f?.name || f?.key || f || "").toLowerCase())) ||
            /mobile\s*legends|mlbb|magic\s*chess/i.test(String(c.name || code || "")),
          description: String(c.description || ""),
          packs,
          provider: "bay2game",
          image: String(c.image_url || ""),
          mark: String(c.name || code).slice(0, 2).toUpperCase(),
          hue: 25,
        };
      }),
    );
    _cache = { at: now, games: games.filter((g) => g && g.packs.length) };
  } catch (e) {
    if (_cache.games) return _cache.games;
    throw e;
  }
  return _cache.games;
}

export function warmBay2Game() {
  if (isBay2GameReady()) listGamesCached().catch(() => {});
}

export async function placeOrder({ productCode, playerId, serverId, reference }) {
  return api(
    "/create_order",
    {
      product_code: productCode,
      game_user_id: playerId,
      game_zone_id: serverId,
      reference,
    },
    { timeout: 40000 },
  );
}

export function summarizeStatus(status) {
  const s = String(status || "").toLowerCase();
  return {
    done: ["success", "completed", "done"].includes(s),
    failed: ["failed", "error", "cancelled", "canceled", "refunded"].includes(s),
    raw: status,
  };
}
