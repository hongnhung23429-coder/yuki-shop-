import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

/** Shop working hours (Cambodia time). Single source of truth — shown on the storefront ticker. */
export const SHOP_HOURS = "8:30 AM – 11:00 PM";

const DEFAULT_SETTINGS = {
  siteName: "YUKI STORE",
  taglineKm: "ហាងហ្គេមព្រីមៀម",
  taglineEn: "PREMIUM GAME STORE",
  telegram: "https://t.me/kairozen_support",
  /** Messenger support link shown in the storefront support widget (Admin → Settings) */
  messenger: "https://m.me/966156173243491",
  /** Telegram Login Widget — can set in Admin (env TELEGRAM_* still overrides if set) */
  tgBotToken: "", // set via env TELEGRAM_BOT_TOKEN or Admin → Settings (never commit)
  tgBotUsername: "YukiStoreBot",
  tgChannelId: "-1004493908885",
  announcementKm: "",
  announcementEn: "",
  supportEmail: "support@kairozen_support.com",
  maintenance: false,
  /** Site logo (uploaded via Admin → Settings) — "" = use the default "PP" mark */
  logoUrl: "",
  /** Homepage banner images (max 5) — empty = use the built-in gradient slides */
  bannerUrls: [],
  deliveryHours: SHOP_HOURS,
  /** 0 = show only real orders (no fake starting number) */
  tickerSoldBase: 0,
  tickerSoldLabel: "",
  coupons: [
    { code: "YUKI10", type: "percent", value: 10, min: 0 },
    { code: "BLUE", type: "fixed", value: 0.5, min: 2 },
  ],
  /** When true and keys set, auto-order on Khmer TopUp after payment */
  autoTopup: true,
  /** khmer | fox | both */
  topupProvider: "khmer",
  /** Which Khmer TopUp games/packages to sell (Admin → Services) */
  ktSelection: { markupPercent: 0, games: {} },
  /** Local services (gift cards etc.) managed in Admin → Services */
  localProducts: [],
  /**
   * Reseller accounts (Telegram username without @, optional telegramId).
   * Example: [{ username: "seller01", telegramId: 123, active: true }]
   */
  resellers: [],
  /**
   * Fixed reseller sell prices by pack id (USD, not percent).
   * Example: { "12345": 0.95, "gift-robux-10": 8.5 }
   */
  resellerPrices: {},
  /**
   * Homepage "Special Items" — admin-curated packs (not whole games).
   * { id, enabled, title, titleKm, subtitle, price, gameId, packId, badge, image, sort }
   */
  specialItems: [],
};

const LEGACY_KEYS = ["defaultWallet", "closedGames", "packageMap", "allowDemoPay"];

let ensured = false;
/** In-memory copy of db.json — avoids re-reading + re-parsing the whole file on every request. */
let mem = null;
let lastBak = 0;

function ensure() {
  if (ensured && fs.existsSync(DB_FILE)) return;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const seed = {
      settings: { ...DEFAULT_SETTINGS },
      orders: [],
      sessions: {},
      giftStock: {},
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2));
    mem = null;
  }
  ensured = true;
}

function read() {
  if (mem) return mem;
  ensure();
  try {
    mem = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch {
    // db.json damaged (e.g. crash mid-write) — fall back to the last good backup
    try {
      mem = JSON.parse(fs.readFileSync(DB_FILE + ".bak", "utf8"));
    } catch {
      mem = { settings: { ...DEFAULT_SETTINGS }, orders: [], sessions: {}, giftStock: {} };
    }
  }
  return mem;
}

/** Atomic write (tmp file + rename) with a rolling backup (at most one every 30s), so saved services never get lost half-written. */
function write(db) {
  ensure();
  const tmp = DB_FILE + ".tmp";
  try {
    fs.writeFileSync(tmp, JSON.stringify(db));
    const now = Date.now();
    if (now - lastBak > 30_000) {
      try {
        if (fs.existsSync(DB_FILE)) fs.copyFileSync(DB_FILE, DB_FILE + ".bak");
        lastBak = now;
      } catch {}
    }
    fs.renameSync(tmp, DB_FILE);
    mem = db;
  } catch (e) {
    mem = null; // reload from disk next time
    throw e;
  }
}


/** Keys that must never leave the server in clear text (API, backup, logs). */
export const SECRET_SETTING_KEYS = [
  "tgBotToken", "kaiBotToken", "kaiOrderBotToken", "orderBotToken",
  "robuxCookie", "robuxTotpSecret",
  "rielpayApiKey", "rielpayWebhookSecret", "anajakApiKey",
  "kaiAbaKey", "adminPassword", "adminTotpSecret",
  "paywayApiKey", "jlaApiKey", "barayApiKey",
  "rielpayApiKey", "rielpayWebhookSecret", "kairozenApiKey", "foxApiKey", "foxApiSecret", "khmerTopupApiKey", "bay2gameApiKey",
];

/** Copy settings with secrets masked for HTTP responses. */
export function maskSettings(s) {
  const out = { ...(s || {}) };
  for (const k of SECRET_SETTING_KEYS) {
    if (out[k]) out[k] = "••••••••";
  }
  return out;
}

/**
 * If Render env holds the live token, wipe the same key from disk
 * so backups / db.json never retain it.
 */
export function clearDiskSecretsWhenEnvSet() {
  try {
    const patch = {};
    // tgBotToken: keep Admin Settings value (env still preferred at runtime)
    if ((process.env.ANAJAK_API_KEY || process.env.ANAJAK_KEY || "").trim()) {
      patch.anajakApiKey = "";
    }
    if ((process.env.RIELPAY_API_KEY || "").trim()) {
      patch.rielpayApiKey = "";
    }
    if ((process.env.RIELPAY_WEBHOOK_SECRET || "").trim()) {
      patch.rielpayWebhookSecret = "";
    }
    if ((process.env.KAI_BOT_TOKEN || process.env.KAI_ORDER_BOT_TOKEN || "").trim()) {
      patch.kaiBotToken = "";
      patch.kaiOrderBotToken = "";
    }
    if (!Object.keys(patch).length) return false;
    const db = read();
    let changed = false;
    for (const [k, v] of Object.entries(patch)) {
      if (db.settings && db.settings[k]) {
        db.settings[k] = v;
        changed = true;
      }
    }
    if (changed) write(db);
    return changed;
  } catch (e) {
    console.warn("[security] clearDiskSecretsWhenEnvSet", e?.message || e);
    return false;
  }
}

export function getSettings() {
  const db = read();
  const merged = { ...DEFAULT_SETTINGS, ...db.settings };
  for (const k of LEGACY_KEYS) delete merged[k];
  // Working hours are fixed; also drop the old hours + the old fake sold-counter seed saved in db.json
  merged.deliveryHours = SHOP_HOURS;
  // Support Telegram: always @kairozen_support (replace any old Yuki / empty / wrong link)
  {
    const SUPPORT_TG = "https://t.me/kairozen_support";
    const tg = String(merged.telegram || "").trim();
    const isBad =
      !tg ||
      /yukitopup/i.test(tg) ||
      /t\.me\/yuki/i.test(tg) ||
      !/t\.me\/kairozen_support\/?$/i.test(tg);
    if (isBad) merged.telegram = SUPPORT_TG;
  }
  if (Number(merged.tickerSoldBase) === 4000) merged.tickerSoldBase = 0;
  return merged;
}

export function updateSettings(patch) {
  const db = read();
  const next = { ...DEFAULT_SETTINGS, ...db.settings, ...patch };
  for (const k of LEGACY_KEYS) delete next[k];
  // Never keep old Yuki support links
  if (next.telegram != null) {
    const tg = String(next.telegram || "").trim();
    if (!tg || /yukitopup/i.test(tg) || /t\.me\/yuki/i.test(tg)) {
      next.telegram = "https://t.me/kairozen_support";
    } else if (!/^https?:\/\//i.test(tg) && tg) {
      next.telegram = "https://t.me/" + tg.replace(/^@/, "");
    }
  }
  db.settings = next;
  write(db);
  return db.settings;
}

/* ---- Customer 👍 likes per game (one vote per visitor hash) ---- */
export function getLikes() {
  const db = read();
  const out = {};
  for (const [id, arr] of Object.entries(db.likes || {})) out[id] = Array.isArray(arr) ? arr.length : 0;
  return out;
}

export function setLike(gameId, voter, on) {
  const db = read();
  db.likes = db.likes || {};
  const keys = Object.keys(db.likes);
  if (!db.likes[gameId] && keys.length >= 500) return getLikes();
  const arr = Array.isArray(db.likes[gameId]) ? db.likes[gameId] : [];
  const i = arr.indexOf(voter);
  if (on && i < 0) arr.push(voter);
  if (!on && i >= 0) arr.splice(i, 1);
  db.likes[gameId] = arr.slice(-20000);
  write(db);
  return { count: arr.length, liked: arr.includes(voter) };
}

export function listOrders() {
  return (read().orders || []).slice();
}

export function getOrder(id) {
  return listOrders().find((o) => o.id === id) || null;
}

const MAX_ORDERS = Math.max(500, Number(process.env.MAX_ORDERS) || 2000);

export function createOrder(order) {
  const db = read();
  let all = [order, ...(db.orders || [])];
  if (all.length > MAX_ORDERS) {
    // Never silently lose orders: unresolved ones stay, finished ones go to an archive file.
    const overflow = all.slice(MAX_ORDERS);
    const isOpen = (o) =>
      !!(o.awaitingStock || o.needsManual || ["paid", "queued", "processing"].includes(o.status));
    const keep = overflow.filter(isOpen);
    const archive = overflow.filter((o) => !isOpen(o));
    all = all.slice(0, MAX_ORDERS).concat(keep);
    if (archive.length) {
      try {
        fs.appendFileSync(
          path.join(DATA_DIR, "orders-archive.jsonl"),
          archive.map((o) => JSON.stringify(o)).join("\n") + "\n",
        );
      } catch (e) {
        console.error("[orders-archive]", e.message);
      }
    }
  }
  db.orders = all;
  write(db);
  return order;
}

export function updateOrder(id, patch) {
  const db = read();
  const i = (db.orders || []).findIndex((o) => o.id === id);
  if (i < 0) return null;
  db.orders[i] = { ...db.orders[i], ...patch, updatedAt: Date.now() };
  write(db);
  return db.orders[i];
}

export function deleteOrder(id) {
  const db = read();
  const before = (db.orders || []).length;
  db.orders = (db.orders || []).filter((o) => o.id !== id);
  write(db);
  return before !== db.orders.length;
}

export function createSession() {
  const db = read();
  const token = crypto.randomBytes(24).toString("hex");
  const expires = Date.now() + 1000 * 60 * 60 * 12;
  db.sessions = db.sessions || {};
  db.sessions[token] = { expires };
  // prune old
  for (const [k, v] of Object.entries(db.sessions)) {
    if (v.expires < Date.now()) delete db.sessions[k];
  }
  write(db);
  return { token, expires };
}

export function validSession(token) {
  if (!token) return false;
  const db = read();
  const s = db.sessions?.[token];
  if (!s || s.expires < Date.now()) return false;
  return true;
}

export function destroySession(token) {
  const db = read();
  if (db.sessions?.[token]) {
    delete db.sessions[token];
    write(db);
  }
}

export function stats() {
  const orders = listOrders();
  const st = (o) => o.status || "delivered";
  const delivered = orders.filter((o) => st(o) === "delivered");
  const sum = (arr, f) => arr.reduce((n, o) => n + (Number(f(o)) || 0), 0);
  const revenue = sum(delivered, (o) => o.total);
  const profit = sum(delivered, (o) => (Number(o.total) || 0) - (Number(o.cost) || 0));
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const today = startOfDay.getTime();

  const byStatus = {};
  for (const o of orders) byStatus[st(o)] = (byStatus[st(o)] || 0) + 1;

  // last 7 days (oldest → newest)
  const daily = [];
  for (let i = 6; i >= 0; i--) {
    const from = today - i * 86400000;
    const to = from + 86400000;
    const day = orders.filter((o) => o.createdAt >= from && o.createdAt < to);
    const done = day.filter((o) => st(o) === "delivered");
    daily.push({
      date: from,
      orders: day.length,
      revenue: Math.round(sum(done, (o) => o.total) * 100) / 100,
    });
  }

  return {
    totalOrders: orders.length,
    todayOrders: orders.filter((o) => o.createdAt >= today).length,
    revenue: Math.round(revenue * 100) / 100,
    profit: Math.round(profit * 100) / 100,
    pending: byStatus.pending || 0,
    byStatus,
    daily,
  };
}


/** giftStock: { [packId]: string[] } — codes available for auto-delivery */
export function getGiftStock() {
  const db = read();
  return db.giftStock && typeof db.giftStock === "object" ? db.giftStock : {};
}

export function stockCount(packId) {
  const list = getGiftStock()[String(packId)] || [];
  return list.length;
}

export function stockSummary() {
  const s = getGiftStock();
  const out = {};
  for (const [k, v] of Object.entries(s)) out[k] = Array.isArray(v) ? v.length : 0;
  return out;
}

/** Replace stock for a pack with a list of codes (deduped, trimmed). */
export function setPackStock(packId, codes) {
  const db = read();
  if (!db.giftStock) db.giftStock = {};
  const id = String(packId);
  const clean = [];
  const seen = new Set();
  for (const c of codes || []) {
    const t = String(c).trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    clean.push(t);
  }
  db.giftStock[id] = clean;
  write(db);
  return clean.length;
}

/** Append codes to pack stock. */
export function addPackStock(packId, codes) {
  const db = read();
  if (!db.giftStock) db.giftStock = {};
  const id = String(packId);
  const cur = Array.isArray(db.giftStock[id]) ? db.giftStock[id] : [];
  const seen = new Set(cur);
  for (const c of codes || []) {
    const t = String(c).trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    cur.push(t);
  }
  db.giftStock[id] = cur;
  write(db);
  return cur.length;
}

/** Pop one code from stock (FIFO). Returns code or null. */
export function popPackStock(packId) {
  const db = read();
  if (!db.giftStock) db.giftStock = {};
  const id = String(packId);
  const cur = Array.isArray(db.giftStock[id]) ? db.giftStock[id] : [];
  if (!cur.length) return null;
  const code = cur.shift();
  db.giftStock[id] = cur;
  write(db);
  return code;
}


/** Automatic rotating backups under data/backups/ */
export function runAutoBackup() {
  ensure();
  const dir = path.join(DATA_DIR, "backups");
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DB_FILE)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dest = path.join(dir, `db-${stamp}.json`);
  fs.copyFileSync(DB_FILE, dest);
  // keep last 14 backups
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith("db-") && f.endsWith(".json"))
    .sort();
  while (files.length > 14) {
    const old = files.shift();
    try {
      fs.unlinkSync(path.join(dir, old));
    } catch {}
  }
  return dest;
}

export function listBackups() {
  const dir = path.join(DATA_DIR, "backups");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.startsWith("db-") && f.endsWith(".json"))
    .sort()
    .reverse()
    .map((f) => ({
      name: f,
      size: fs.statSync(path.join(dir, f)).size,
      mtime: fs.statSync(path.join(dir, f)).mtimeMs,
    }));
}


/** Full snapshot for server migration (db + metadata). */
export function exportFullBackup() {
  ensure();
  const db = read();
  let livechat = null;
  const lc = path.join(DATA_DIR, "livechat.json");
  try {
    if (fs.existsSync(lc)) livechat = JSON.parse(fs.readFileSync(lc, "utf8"));
  } catch {
    livechat = null;
  }
  /** File names under uploads/ */
  let uploads = [];
  /** Actual file bytes as base64 (for server migration restore) */
  const uploadFiles = {};
  const MAX_FILE = 3 * 1024 * 1024; // 3MB per file
  const MAX_TOTAL = 40 * 1024 * 1024; // ~40MB total embedded
  let totalBytes = 0;
  const skipped = [];
  try {
    if (fs.existsSync(UPLOAD_DIR)) {
      uploads = fs.readdirSync(UPLOAD_DIR).filter((f) => !f.startsWith(".") && !f.endsWith(".tmp"));
      for (const name of uploads) {
        try {
          const fp = path.join(UPLOAD_DIR, name);
          const st = fs.statSync(fp);
          if (!st.isFile()) continue;
          if (st.size > MAX_FILE) {
            skipped.push({ name, reason: "too_large", size: st.size });
            continue;
          }
          if (totalBytes + st.size > MAX_TOTAL) {
            skipped.push({ name, reason: "total_limit", size: st.size });
            continue;
          }
          const buf = fs.readFileSync(fp);
          uploadFiles[name] = buf.toString("base64");
          totalBytes += st.size;
        } catch {
          skipped.push({ name, reason: "read_error" });
        }
      }
    }
  } catch {
    uploads = [];
  }
  // Counts for admin UI
  const settings = db.settings || {};
  const serviceStats = {
    localProducts: Array.isArray(settings.localProducts) ? settings.localProducts.length : 0,
    orders: Array.isArray(db.orders) ? db.orders.length : 0,
    giftStockKeys: db.giftStock && typeof db.giftStock === "object" ? Object.keys(db.giftStock).length : 0,
    resellers: Array.isArray(settings.resellers) ? settings.resellers.length : 0,
    uploadFilesEmbedded: Object.keys(uploadFiles).length,
    uploadBytes: totalBytes,
  };
  // Deep-clone db and STRIP secrets — backups go to Telegram; never embed tokens
  const SECRET_KEYS = new Set([
    "tgBotToken", "kaiBotToken", "kaiOrderBotToken", "orderBotToken",
    "robuxCookie", "robuxTotpSecret",
    "rielpayApiKey", "rielpayWebhookSecret", "anajakApiKey",
    "kaiAbaKey", "adminPassword", "adminTotpSecret",
    "paywayApiKey", "paywayMerchant", "jlaApiKey", "barayApiKey",
    "rielpayApiKey", "rielpayWebhookSecret", "kairozenApiKey", "foxApiKey", "foxApiSecret", "khmerTopupApiKey", "bay2gameApiKey",
  ]);
  function scrub(obj) {
    if (!obj || typeof obj !== "object") return obj;
    if (Array.isArray(obj)) return obj.map(scrub);
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
      if (SECRET_KEYS.has(k)) {
        out[k] = v ? "[REDACTED]" : "";
        continue;
      }
      // nested settings blobs
      if (v && typeof v === "object") out[k] = scrub(v);
      else out[k] = v;
    }
    return out;
  }
  const safeDb = scrub(JSON.parse(JSON.stringify(db)));
  return {
    version: 2,
    kind: "yuki-full-backup",
    exportedAt: new Date().toISOString(),
    dataDir: DATA_DIR,
    secretsRedacted: true,
    db: safeDb,
    livechat,
    uploads,
    uploadFiles,
    skippedUploads: skipped,
    stats: serviceStats,
  };
}

/** Restore from exportFullBackup payload. Returns summary. Safe for server migration. */
export function importFullBackup(payload) {
  if (!payload || typeof payload !== "object") throw new Error("invalid_payload");
  ensure();
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

  const summary = {
    db: false,
    livechat: false,
    uploadsListed: 0,
    uploadsRestored: 0,
    uploadsFailed: 0,
    services: 0,
    orders: 0,
  };

  // --- Full db (settings = services, payment flags, resellers, banners, coupons, …) ---
  if (payload.db && typeof payload.db === "object") {
    const incoming = payload.db;
    // Keep structure complete
    if (!incoming.settings || typeof incoming.settings !== "object") {
      throw new Error("backup_missing_settings");
    }
    write(incoming);
    summary.db = true;
    summary.services = Array.isArray(incoming.settings?.localProducts)
      ? incoming.settings.localProducts.length
      : 0;
    summary.orders = Array.isArray(incoming.orders) ? incoming.orders.length : 0;
  } else if (payload.settings || payload.orders) {
    // legacy partial backup
    const db = read();
    if (payload.settings) db.settings = { ...DEFAULT_SETTINGS, ...payload.settings };
    if (Array.isArray(payload.orders)) db.orders = payload.orders;
    if (payload.giftStock && typeof payload.giftStock === "object") db.giftStock = payload.giftStock;
    write(db);
    summary.db = true;
    summary.services = Array.isArray(db.settings?.localProducts) ? db.settings.localProducts.length : 0;
    summary.orders = Array.isArray(db.orders) ? db.orders.length : 0;
  } else {
    throw new Error("backup_has_no_db");
  }

  // --- Live chat ---
  if (payload.livechat && typeof payload.livechat === "object") {
    const lc = path.join(DATA_DIR, "livechat.json");
    const tmp = lc + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(payload.livechat));
    fs.renameSync(tmp, lc);
    summary.livechat = true;
  }

  // --- Upload files (logos, receipts, service images) ---
  if (Array.isArray(payload.uploads)) summary.uploadsListed = payload.uploads.length;
  const files = payload.uploadFiles && typeof payload.uploadFiles === "object" ? payload.uploadFiles : {};
  for (const [name, b64] of Object.entries(files)) {
    const safe = path.basename(String(name || "")).replace(/[^a-zA-Z0-9._-]/g, "_");
    if (!safe || safe.startsWith(".")) {
      summary.uploadsFailed += 1;
      continue;
    }
    try {
      const buf = Buffer.from(String(b64 || ""), "base64");
      if (!buf.length || buf.length > 5 * 1024 * 1024) {
        summary.uploadsFailed += 1;
        continue;
      }
      const dest = path.join(UPLOAD_DIR, safe);
      const tmp = dest + ".tmp";
      fs.writeFileSync(tmp, buf);
      fs.renameSync(tmp, dest);
      summary.uploadsRestored += 1;
    } catch {
      summary.uploadsFailed += 1;
    }
  }

  return summary;
}
