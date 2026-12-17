/**
 * Anajak Top Up reseller API
 * Base: https://www.anajaktopup.com/api/v1
 * Key: Admin Services (anajakApiKey) OR env ANAJAK_API_KEY
 */
import crypto from "crypto";

let _getSettings = null;
export function bindSettings(fn) {
  _getSettings = typeof fn === "function" ? fn : null;
}
function settingsBag() {
  try {
    return (_getSettings && _getSettings()) || {};
  } catch {
    return {};
  }
}

function baseUrl() {
  const fromAdmin = String(settingsBag().anajakApiUrl || "").trim().replace(/\/$/, "");
  const fromEnv = (process.env.ANAJAK_API_URL || "").trim().replace(/\/$/, "");
  return fromAdmin || fromEnv || "https://www.anajaktopup.com/api/v1";
}

function apiKey() {
  const fromAdmin = String(settingsBag().anajakApiKey || "").trim();
  const fromEnv = (process.env.ANAJAK_API_KEY || process.env.ANAJAK_KEY || "").trim();
  return fromAdmin || fromEnv;
}

export function isAnajakReady() {
  return Boolean(apiKey());
}

export function keySource() {
  if (String(settingsBag().anajakApiKey || "").trim()) return "admin";
  if ((process.env.ANAJAK_API_KEY || process.env.ANAJAK_KEY || "").trim()) return "env";
  return "none";
}

async function api(path, body = {}) {
  if (!isAnajakReady()) {
    const e = new Error("ANAJAK_API_KEY not set");
    e.code = "not_configured";
    throw e;
  }
  const payload = { api_key: apiKey(), ...body };
  const BASE = baseUrl();
  const url = `${BASE}${path.startsWith("/") ? path : `/${path}`}`;
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "YukiStore/1.0 (+anajak)",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  const text = await r.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { status: false, msg: text.slice(0, 200) || `HTTP ${r.status}` };
  }
  if (!r.ok || data.status === false) {
    const e = new Error(data.msg || data.message || `Anajak HTTP ${r.status}`);
    e.status = r.status;
    e.data = data;
    e.code = "ANAJAK_API";
    throw e;
  }
  return data;
}

export async function listServices() {
  const data = await api("/service", {});
  return Array.isArray(data.data) ? data.data : [];
}

/** Group flat Anajak products into Fox-style games[{slug,name,packs}] */
export async function listGamesGrouped() {
  const items = await listServices();
  const by = new Map();
  for (const it of items) {
    const productscode = String(it.productcode || it.productscode || it.product_code || it.code || it.id || "").trim();
    if (!productscode) continue;
    const gamecode = String(it.gamecode || it.game_code || it.category || "other").trim() || "other";
    const serviceName = String(it.service_name || it.name || productscode).trim();
    const category = String(it.category || it.gamecode || "Packages").trim();
    const cost = Number(it.reseller_price ?? it.price ?? it.cost ?? 0);
    if (!Number.isFinite(cost) || cost <= 0) continue;
    const status = String(it.status ?? "active").toLowerCase();
    if (["inactive", "disabled", "disable", "off", "false", "0", "empty", "out_of_stock", "maintenance"].includes(status)) continue;
    const slug = gamecode.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "other";
    if (!by.has(slug)) {
      by.set(slug, {
        id: `anajak_${slug}`,
        slug,
        anajakId: slug,
        gamecode,
        name: category && category !== "Packages" ? category : gamecode.replace(/-/g, " "),
        packs: [],
      });
    }
    const g = by.get(slug);
    // Prefer human title from first pack's category if game name is slug-like
    if (it.category && (!g.name || g.name === slug)) g.name = String(it.category);
    g.packs.push({
      id: productscode,
      productscode,
      name: serviceName,
      cost,
      price: cost,
      category: category || "Packages",
      inStock: true,
      gamecode,
    });
  }
  return [...by.values()].filter((g) => g.packs.length).sort((a, b) => a.name.localeCompare(b.name));
}


export async function getBalance() {
  const data = await api("/balance", {});
  return data.data || { balance: 0, currency: "USD" };
}

export async function placeOrder({ productscode, gamecode, target, idtrx, callback }) {
  const body = {
    // API docs name this field "productcode" (keep legacy alias for safety)
    productcode: String(productscode),
    productscode: String(productscode),
    gamecode: String(gamecode || ""),
    target: String(target),
    idtrx: String(idtrx),
  };
  const cb = callback || process.env.ANAJAK_CALLBACK || "";
  if (cb) body.callback = cb;
  const data = await api("/order", body);
  return data.data || data;
}

export async function checkStatus(orderId) {
  const data = await api("/status", { order_id: String(orderId) });
  return data.data || data;
}

export function verifyWebhookSignature(rawBody, signature) {
  if (!signature || !apiKey()) return false;
  const expected = crypto.createHash("sha256").update(String(rawBody) + apiKey()).digest("hex");
  try {
    const a = Buffer.from(String(signature).toLowerCase());
    const b = Buffer.from(expected.toLowerCase());
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function summarizeStatus(st) {
  const s = String(st || "").toLowerCase();
  if (["success", "completed", "done", "delivered"].includes(s)) return "delivered";
  if (["processing", "pending", "process"].includes(s)) return "processing";
  if (["failed", "error", "cancel", "cancelled", "refund"].includes(s)) return "failed";
  return "processing";
}

export function publicInfo() {
  return { ready: isAnajakReady(), base: baseUrl(), hasKey: Boolean(apiKey()), source: keySource() };
}
