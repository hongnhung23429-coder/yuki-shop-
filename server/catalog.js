/**
 * Storefront catalog built live from Khmer TopUp (GET /games).
 * Admin chooses which games / packages to sell + markup (Admin → Services).
 */
import { getSettings } from "./store.js";
import { cleanGuide, publicGuide, cleanSections } from "./guide.js";
import * as khmerTopup from "./khmerTopup.js";
import * as foxTopup from "./foxTopup.js";
import * as bay2game from "./bay2game.js";
import * as anajakTopup from "./anajakTopup.js";
import { localCatalog, findLocalPack, cleanBanners, DEFAULT_LOCAL_PRODUCTS, isAllowedGameId, allowedGameIds } from "./localProducts.js";

const TTL = 60_000;
let cache = { at: 0, games: null, raw: null };

function pick(o, keys) {
  for (const k of keys) {
    if (o && o[k] !== undefined && o[k] !== null && o[k] !== "") return o[k];
  }
  return undefined;
}

function hueOf(s) {
  let h = 0;
  for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 195 + (h % 40); // keep the blue brand range
}

function markOf(name) {
  const w = String(name).replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean);
  if (!w.length) return "?";
  return (w.length === 1 ? w[0].slice(0, 2) : w[0][0] + w[1][0]).toUpperCase();
}

export function normalizeGame(g) {
  const slug = String(pick(g, ["slug", "code", "key", "id"]) ?? "");
  const name = String(pick(g, ["name", "title"]) ?? slug);
  const rawPacks = pick(g, ["packages", "products", "items", "denominations", "packs"]) || [];

  const packs = (Array.isArray(rawPacks) ? rawPacks : [])
    .map((p) => {
      const active = pick(p, ["active", "available", "in_stock", "enabled"]);
      return {
        id: String(pick(p, ["id", "package_id", "packageId"]) ?? ""),
        name: String(pick(p, ["name", "title", "label"]) ?? ""),
        cost: Number(pick(p, ["price", "cost", "amount", "unit_price"])),
        category: String(pick(p, ["category", "type", "group"]) ?? "Packages"),
        bonus: pick(p, ["bonus"]) ? String(pick(p, ["bonus"])) : "",
        image: String(pick(p, ["image", "image_url", "icon", "icon_url", "thumbnail"]) ?? ""),
        inStock: active === undefined ? true : !!active,
      };
    })
    .filter((p) => p.id && Number.isFinite(p.cost) && p.cost > 0);

  const serversRaw = pick(g, ["servers", "server_list", "regions"]);
  const servers = Array.isArray(serversRaw)
    ? serversRaw
        .map((s) =>
          typeof s === "object"
            ? { value: String(pick(s, ["id", "value", "code"]) ?? ""), label: String(pick(s, ["name", "label", "title"]) ?? pick(s, ["id", "value", "code"]) ?? "") }
            : { value: String(s), label: String(s) },
        )
        .filter((s) => s.value)
    : [];

  const flag = !!pick(g, ["requires_server", "server_required", "needs_server", "has_zone", "requires_zone"]);
  const hasZone =
    servers.length > 0 ||
    flag ||
    /mobile\s*legends|mlbb|magic\s*chess|honor\s*of\s*kings|\bhok\b/i.test(name) ||
    /mobile\s*legends|mlbb|magic\s*chess/i.test(String(slug || ""));

  return {
    slug,
    name,
    image: String(pick(g, ["image", "image_url", "icon", "icon_url", "logo", "logo_url", "thumbnail"]) ?? ""),
    hint: String(pick(g, ["id_hint", "hint", "description"]) ?? ""),
    hasZone,
    servers,
    numericId: pick(g, ["numeric_id"]) === undefined ? false : !!pick(g, ["numeric_id"]),
    packs,
  };
}

let inflight = null;

/** One shared request to the supplier — concurrent callers reuse it instead of each waiting on their own. */
function refresh() {
  if (inflight) return inflight;
  inflight = khmerTopup
    .listGames()
    .then((data) => {
      const list = Array.isArray(data) ? data : data.games || data.data || [];
      cache = { at: Date.now(), games: list.map(normalizeGame).filter((g) => g.slug), raw: list };
      return cache.games;
    })
    .catch((e) => {
      if (!cache.games) throw e;
      cache.at = Date.now() - TTL + 15_000; // serve stale, retry in 15s
      return cache.games;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/**
 * Stale-while-revalidate: once loaded, customers always get the cached list instantly;
 * an expired cache is refreshed in the background instead of making the next customer wait.
 */
export async function fetchSupplierGames(force = false) {
  if (force) return refresh();
  if (cache.games) {
    if (Date.now() - cache.at >= TTL) refresh().catch(() => {});
    return cache.games;
  }
  return refresh();
}

/** Call at startup so the first customer doesn't pay for the cold supplier request. */
export function warmCatalog() {
  if (khmerTopup.isTopupReady()) {
    refresh().catch((e) => console.warn("[catalog] warm-up failed:", e.message));
    setInterval(() => {
      if (Date.now() - cache.at >= TTL - 5_000) refresh().catch(() => {});
    }, TTL / 2).unref();
  }
  try {
    foxTopup.warmFoxProducts?.();
    bay2game.warmBay2Game?.();
  } catch (e) {
  }
  // Pre-build public catalog once
  publicCatalog().catch((e) => console.warn("[catalog] public warm failed:", e.message));
}

export function rawSupplierGames() {
  return cache.raw;
}

export function sellPrice(cost, markupPercent) {
  const m = Number(markupPercent) || 0;
  return Math.ceil(cost * (1 + m / 100) * 100 - 1e-9) / 100;
}

/** Games + packages the admin enabled, priced for customers (includes `cost`, strip before sending). */
export async function storefront() {
  const sel = getSettings().ktSelection || {};
  const globalMarkup = Number(sel.markupPercent) || 0;
  const supplier = await fetchSupplierGames();
  const out = [];

  for (const g of supplier) {
    const s = sel.games?.[g.slug];
    // Show all known games; enabled=false → open:false (OFF / MAINTENANCE on storefront)
    const isOpen = !!s?.enabled;
    const hasOwn = s && s.markup !== undefined && s.markup !== null && s.markup !== "" && Number.isFinite(Number(s.markup));
    const markup = hasOwn ? Number(s.markup) : globalMarkup;
    // packages: null/undefined = all packs; [] = none; [ids] = only those
    const allowed = Array.isArray(s?.packages) ? new Set(s.packages.map(String)) : null;

    const packPrices = (s && s.packPrices) || {};
    const packs = (g.packs || [])
      .filter((p) => p.inStock !== false && (allowed === null || allowed.has(String(p.id))))
      .map((p) => {
        const pid = String(p.id);
        const cost = Number(p.cost) || 0;
        const fixed = packPrices[pid];
        const price =
          fixed != null && Number.isFinite(Number(fixed)) && Number(fixed) >= 0
            ? Math.round(Number(fixed) * 100) / 100
            : sellPrice(cost, markup);
        return {
          id: p.id,
          name: p.name,
          nameKm: p.name,
          price,
          cost,
          category: p.category,
          bonus: (s && s.packBonus?.[pid]) || p.bonus || "",
          tag: (s && s.packTags?.[pid]) || p.tag || "",
          image: (s && (s.packImages?.[p.id] || s.packIcon)) || p.image || "",
        };
      });

    // OFF games are hidden from the website unless the admin chose "show as OFF" for that game
    if (!isOpen && !s?.showWhenOff) continue;
    if (!s && !packs.length) continue;
    if (isOpen && !packs.length) continue;

    out.push({
      id: g.slug,
      name: g.name,
      nameKm: g.name,
      image: (s && s.image) || g.image,
      banners: cleanBanners(s?.banners, s?.banner),
      banner: cleanBanners(s?.banners, s?.banner)[0] || "",
      mark: markOf(g.name),
      hue: hueOf(g.slug),
      famous: !!(s && s.featured),
      hot: !!(s && s.featured),
      open: isOpen,
      showWhenOff: !!s?.showWhenOff,
      safetyGuide: publicGuide(s?.safetyGuide),
      sectionTitles: cleanSections(s?.sectionTitles),
      notesKm: String(s?.notesKm || "").trim(),
      notesEn: String(s?.notesEn || s?.notesKm || "").trim(),
      hasZone: !!(
        g.hasZone ||
        g.needsZone ||
        g.needs_zone_id ||
        (Array.isArray(g.servers) && g.servers.length > 0) ||
        /mobile\s*legends|mlbb|magic\s*chess|hok|honor\s*of\s*kings/i.test(
          String(g.name || "") + " " + String(g.slug || g.id || "")
        )
      ),
      zoneLabelKm: "Zone ID",
      zoneLabelEn: "Zone ID",
      servers: g.servers || [],
      idHintKm: String(s?.idHintKm || g.hint || "").trim(),
      idHintEn: String(s?.idHintEn || s?.idHintKm || g.hint || "").trim(),
      numericId: g.numericId,
      packs: isOpen ? packs : packs, // keep packs for display; checkout blocked by open
    });
  }
  return out;
}




let _publicCatCache = { at: 0, games: null };
export function clearPublicCatalogCache() {
  _publicCatCache = { at: 0, games: null };
}

const PUBLIC_CAT_TTL_MS = 15_000;

let _publicInflight = null;
const SUPPLIER_DEADLINE_MS = 6000;
const _lastGood = { khmer: [], fox: [], b2g: [] };

/** Race a supplier against a deadline; on slow/failed fall back to its last good list. */
function withDeadline(key, fn) {
  const p = Promise.resolve().then(fn).then((v) => {
    if (Array.isArray(v) && v.length) _lastGood[key] = v;
    return v;
  });
  p.catch(() => {});
  return Promise.race([
    p.catch(() => _lastGood[key]),
    new Promise((r) => setTimeout(() => r(_lastGood[key]), SUPPLIER_DEADLINE_MS)),
  ]);
}

export async function publicCatalog() {
  const now = Date.now();
  if (_publicCatCache.games) {
    if (now - _publicCatCache.at < PUBLIC_CAT_TTL_MS) return _publicCatCache.games;
    // stale: serve instantly, refresh in background
    if (!_publicInflight) {
      _publicInflight = buildPublicCatalog().finally(() => { _publicInflight = null; });
      _publicInflight.catch(() => {});
    }
    return _publicCatCache.games;
  }
  if (!_publicInflight) {
    _publicInflight = buildPublicCatalog().finally(() => { _publicInflight = null; });
  }
  return _publicInflight;
}

async function buildPublicCatalog() {
  // Allow-list active (default: TikTok Khmer only) -> do not even query suppliers; only local products are sold.
  const restricted = allowedGameIds() !== null;
  const [khmerGames, foxGames, b2gGames, anajakGames] = restricted
    ? [[], [], [], []]
    : await Promise.all([
        withDeadline("khmer", storefront),
        withDeadline("fox", foxStorefront),
        withDeadline("b2g", b2gStorefront),
        withDeadline("anajak", anajakStorefront),
      ]);

  let local = localCatalog()
    .filter((g) => g.open !== false || g.showWhenOff)
    .map((g) => ({
      ...g,
      packs: (Array.isArray(g.packs) ? g.packs : []).map(({ cost, ...p }) => p),
      provider: g.provider || "local",
    }));
  if (!local.length) {
    local = (DEFAULT_LOCAL_PRODUCTS || [])
      .filter((g) => g && g.open !== false && isAllowedGameId(g.id))
      .map((g) => ({
        ...g,
        packs: (Array.isArray(g.packs) ? g.packs : []).map(({ cost, ...p }) => p),
        provider: "local",
      }));
  }

  // Merge: local, Khmer, Fox
  const seen = new Set(local.map((g) => String(g.id)));
  const merged = [];
  for (const g of khmerGames) {
    const id = String(g.id);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push({ ...g, packs: g.packs.map(({ cost, ...p }) => p), provider: g.provider || "khmer" });
  }
  for (const g of foxGames) {
    const id = String(g.id);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push({ ...g, packs: g.packs.map(({ cost, ...p }) => p), provider: "fox" });
  }
  for (const g of b2gGames) {
    const id = String(g.id);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push({ ...g, packs: g.packs.map(({ cost, ...p }) => p), provider: "bay2game" });
  }
  for (const g of anajakGames || []) {
    const id = String(g.id);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push({ ...g, packs: g.packs.map(({ cost, ...p }) => p), provider: "anajak" });
  }
  const mergedAll = [...local, ...merged];
  _publicCatCache = { at: Date.now(), games: mergedAll };
  return mergedAll;
}

export async function findPack(gameId, packId) {
  const local = findLocalPack(gameId, packId);
  if (local) return local;
  if (!isAllowedGameId(gameId)) return null; // blocked by storefront allow-list
  // Prefer full public catalog
  const all = await publicCatalog();
  const game = all.find((g) => String(g.id) === String(gameId));
  if (!game) return null;
  // Load prices from this game's provider only; another supplier being unavailable must not block checkout.
  const loadProvider =
    game.provider === "fox" ? foxStorefront
      : game.provider === "bay2game" ? b2gStorefront
        : game.provider === "anajak" ? anajakStorefront
          : game.provider === "khmer" ? storefront
            : null;
  const withCost = loadProvider
    ? (await loadProvider()).find((g) => String(g.id) === String(gameId))
    : null;
  const g = withCost || game;
  const pack = (g.packs || []).find((p) => String(p.id) === String(packId));
  return pack ? { game: g, pack } : null;
}

export async function findGame(gameId) {
  const id = String(gameId);
  if (!isAllowedGameId(id)) return null; // blocked by storefront allow-list
  const local = localCatalog().find((g) => g.id === id);
  // Prefer open source
  if (local && local.open !== false) return local;
  const fromKt = (await storefront().catch(() => [])).find((g) => String(g.id) === id);
  if (fromKt && fromKt.open !== false) {
    // keep local deliveryType / requireUsername when local exists
    if (local) {
      return {
        ...fromKt,
        deliveryType: local.deliveryType || fromKt.deliveryType,
        requireUsername: local.requireUsername ?? fromKt.requireUsername,
        name: local.name || fromKt.name,
        nameKm: local.nameKm || fromKt.nameKm,
      };
    }
    return fromKt;
  }
  // last resort: closed local / any match (admin tools)
  if (local) return local;
  return fromKt || null;
}

/** Only allow our own uploads or https URLs as image sources. */
function cleanImg(u) {
  const s = String(u || "").trim();
  if (!s) return "";
  if (/^\/uploads\/[\w.-]{1,120}$/.test(s)) return s;
  if (/^\/icons\/[\w.-]{1,80}$/.test(s)) return s;
  if (/^https:\/\/[^\s"'<>]{1,490}$/.test(s)) return s;
  return "";
}

export function sanitizeSelection(input) {
  const out = { markupPercent: 0, games: {} };
  const m = Number(input?.markupPercent);
  out.markupPercent = Number.isFinite(m) ? Math.min(500, Math.max(0, m)) : 0;
  for (const [slug, v] of Object.entries(input?.games || {})) {
    if (typeof slug !== "string" || !slug || slug.length > 120) continue;
    const mk = v?.markup;
    const mkNum = mk === "" || mk === null || mk === undefined ? null : Number(mk);
    const packImages = {};
    for (const [pid, url] of Object.entries(v?.packImages || {}).slice(0, 2000)) {
      const clean = cleanImg(url);
      if (clean && String(pid).length <= 60) packImages[String(pid)] = clean;
    }
    const cleanLabels = (obj) => {
      const m = {};
      for (const [pid, txt] of Object.entries(obj || {}).slice(0, 2000)) {
        const t = String(txt ?? "").trim().replace(/[<>"']/g, "").slice(0, 24);
        if (t && String(pid).length <= 80) m[String(pid)] = t;
      }
      return m;
    };
    const packTags = cleanLabels(v?.packTags);
    const packBonus = cleanLabels(v?.packBonus);
    const packPrices = {};
    for (const [pid, pr] of Object.entries(v?.packPrices || {}).slice(0, 2000)) {
      const n = Number(pr);
      if (String(pid).length <= 80 && Number.isFinite(n) && n >= 0 && n <= 100000) {
        packPrices[String(pid)] = Math.round(n * 100) / 100;
      }
    }
    const notesKm = String(v?.notesKm || "").trim().slice(0, 1500);
    const notesEn = String(v?.notesEn || v?.notesKm || "").trim().slice(0, 1500);
    const idHintKm = String(v?.idHintKm || "").trim().slice(0, 120);
    const idHintEn = String(v?.idHintEn || v?.idHintKm || "").trim().slice(0, 120);
    out.games[slug] = {
      enabled: !!v?.enabled,
      showWhenOff: !!v?.showWhenOff,
      featured: !!v?.featured,
      markup: mkNum !== null && Number.isFinite(mkNum) ? Math.min(500, Math.max(0, mkNum)) : null,
      packages: Array.isArray(v?.packages) ? v.packages.map(String).slice(0, 2000) : null,
      packPrices: Object.keys(packPrices).length ? packPrices : undefined,
      image: cleanImg(v?.image),
      banners: cleanBanners(v?.banners, v?.banner),
      banner: cleanBanners(v?.banners, v?.banner)[0] || "",
      packIcon: cleanImg(v?.packIcon),
      packImages,
      packTags,
      packBonus,
      safetyGuide: cleanGuide(v?.safetyGuide),
      sectionTitles: cleanSections(v?.sectionTitles),
      notesKm: notesKm || undefined,
      notesEn: notesEn || undefined,
      idHintKm: idHintKm || undefined,
      idHintEn: idHintEn || undefined,
    };
  }
  return out;
}


/**
 * Apply fixed reseller pack prices (USD) for a logged-in reseller user.
 * settings.resellerPrices = { packId: number }
 * settings.resellers = [{ username, telegramId, active }]
 */
export function isResellerUser(settings, tgUser) {
  if (!tgUser) return false;
  const list = Array.isArray(settings?.resellers) ? settings.resellers : [];
  const uname = String(tgUser.username || "").toLowerCase().replace(/^@/, "");
  const tid = Number(tgUser.id) || 0;
  return list.some((r) => {
    if (r && r.active === false) return false;
    const ru = String(r.username || "").toLowerCase().replace(/^@/, "");
    const rid = Number(r.telegramId) || 0;
    if (tid && rid && tid === rid) return true;
    if (uname && ru && uname === ru) return true;
    return false;
  });
}

export function resellerFixedPrice(settings, packId) {
  const map = settings?.resellerPrices || {};
  const v = Number(map[String(packId)]);
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
}

export function applyResellerToCatalog(games, settings, tgUser) {
  if (!isResellerUser(settings, tgUser)) return { games, isReseller: false };
  const out = (games || []).map((g) => ({
    ...g,
    packs: (g.packs || []).map((p) => {
      const rp = resellerFixedPrice(settings, p.id);
      if (rp == null) return p;
      return { ...p, price: rp, resellerPrice: true, retailPrice: p.price };
    }),
  }));
  return { games: out, isReseller: true };
}


/** Fox Topup games the admin enabled (foxSelection) */
export async function foxStorefront() {
  if (!foxTopup.isFoxReady()) return [];
  const settings = getSettings();
  const sel = settings.foxSelection || {};
  const globalMarkup = Number(sel.markupPercent) || 0;
  let supplier = [];
  try {
    const data = await foxTopup.listProductsCached();
    supplier = foxTopup.normalizeGamesPayload(data);
  } catch (e) {
    console.warn("[catalog] fox list failed:", e.message);
    return [];
  }
  const out = [];
  for (const g of supplier) {
    const key = g.foxId || g.slug || String(g.id || "").replace(/^fox_/, "");
    const s = sel.games?.[key] || sel.games?.[g.id] || sel.games?.[String(key).toLowerCase()];
    if (!s?.enabled) continue;
    const hasOwn = s && s.markup !== undefined && s.markup !== null && s.markup !== "" && Number.isFinite(Number(s.markup));
    const markup = hasOwn ? Number(s.markup) : globalMarkup;
    const packPrices = (s && s.packPrices) || {};
    // packages: null = all; [] = none; [ids] = subset
    const allowedFox = Array.isArray(s?.packages) ? new Set(s.packages.map(String)) : null;
    const packs = (g.packs || [])
      .filter((p) => allowedFox === null || allowedFox.has(String(p.id)))
      .map((p) => {
      const pid = String(p.id);
      const cost = Number(p.cost) || Number(p.price) || 0;
      const fixed = packPrices[pid];
      const price =
        fixed != null && Number.isFinite(Number(fixed)) && Number(fixed) >= 0
          ? Math.round(Number(fixed) * 100) / 100
          : Math.round(cost * (1 + markup / 100) * 100) / 100;
      return {
        ...p,
        id: pid,
        foxId: p.foxId || pid,
        price,
        cost,
        bonus: s?.packBonus?.[pid] || p.bonus || "",
        tag: s?.packTags?.[pid] || p.tag || "",
        image: p.image || s?.packImages?.[pid] || g.image || "",
      };
    });
    out.push({
      ...g,
      id: (g.id && String(g.id).startsWith("fox_")) ? g.id : `fox_${key}`,
      foxId: key,
      slug: key,
      name: s?.title || g.name,
      nameKm: s?.titleKm || g.nameKm || g.name,
      image: s?.image || g.image,
      open: true,
      // Admin chip uses `featured`; older rows may have `famous` — accept both
      famous: !!(s?.famous || s?.featured),
      hot: !!(s?.famous || s?.featured),
      featured: !!(s?.famous || s?.featured),
      provider: "fox",
      banners: cleanBanners(s?.banners, s?.banner),
      banner: cleanBanners(s?.banners, s?.banner)[0] || "",
      safetyGuide: publicGuide(s?.safetyGuide),
      sectionTitles: cleanSections(s?.sectionTitles),
      notesKm: String(s?.notesKm || "").trim(),
      notesEn: String(s?.notesEn || s?.notesKm || "").trim(),
      idHintKm: String(s?.idHintKm || "").trim(),
      idHintEn: String(s?.idHintEn || s?.idHintKm || "").trim(),
      packs,
    });
  }
  return out;
}



/** Bay2Game games the admin enabled (b2gSelection) — same shape as foxStorefront */
export async function b2gStorefront() {
  if (!bay2game.isBay2GameReady()) return [];
  const sel = getSettings().b2gSelection || {};
  const globalMarkup = Number(sel.markupPercent) || 0;
  let supplier = [];
  try {
    supplier = await bay2game.listGamesCached();
  } catch (e) {
    console.warn("[catalog] bay2game list failed:", e.message);
    return [];
  }
  const out = [];
  for (const g of supplier) {
    const key = g.b2gId || g.slug;
    const s = sel.games?.[key] || sel.games?.[g.id];
    if (!s?.enabled) continue;
    const hasOwn = s.markup !== undefined && s.markup !== null && s.markup !== "" && Number.isFinite(Number(s.markup));
    const markup = hasOwn ? Number(s.markup) : globalMarkup;
    const packPrices = s.packPrices || {};
    const allowed = Array.isArray(s.packages) ? new Set(s.packages.map(String)) : null;
    const packs = (g.packs || [])
      .filter((p) => allowed === null || allowed.has(String(p.id)))
      .map((p) => {
        const pid = String(p.id);
        const cost = Number(p.cost) || 0;
        const fixed = packPrices[pid];
        const price =
          fixed != null && Number.isFinite(Number(fixed)) && Number(fixed) >= 0
            ? Math.round(Number(fixed) * 100) / 100
            : Math.round(cost * (1 + markup / 100) * 100) / 100;
        return {
          ...p,
          id: pid,
          b2gId: pid,
          price,
          cost,
          bonus: s.packBonus?.[pid] || "",
          tag: s.packTags?.[pid] || "",
          image: s.packImages?.[pid] || g.image || "",
        };
      });
    out.push({
      ...g,
      id: `b2g_${key}`,
      b2gId: key,
      slug: key,
      name: s.title || g.name,
      nameKm: s.titleKm || g.nameKm || g.name,
      image: s.image || g.image,
      open: true,
      famous: !!(s.famous || s.featured),
      hot: !!(s.famous || s.featured),
      featured: !!(s.famous || s.featured),
      provider: "bay2game",
      noIdCheck: true,
      banners: cleanBanners(s?.banners, s?.banner),
      banner: cleanBanners(s?.banners, s?.banner)[0] || "",
      safetyGuide: publicGuide(s.safetyGuide),
      sectionTitles: cleanSections(s.sectionTitles),
      notesKm: String(s?.notesKm || "").trim(),
      notesEn: String(s?.notesEn || s?.notesKm || "").trim(),
      idHintKm: String(s?.idHintKm || "").trim(),
      idHintEn: String(s?.idHintEn || s?.idHintKm || "").trim(),
      packs,
    });
  }
  return out;
}


/** Anajak Top Up — admin-enabled games (anajakSelection) */
export async function anajakStorefront() {
  if (!anajakTopup.isAnajakReady()) return [];
  const sel = getSettings().anajakSelection || {};
  const globalMarkup = Number(sel.markupPercent) || 0;
  let supplier = [];
  try {
    supplier = await anajakTopup.listGamesGrouped();
  } catch (e) {
    console.warn("[catalog] anajak list failed:", e.message);
    return [];
  }
  const out = [];
  for (const g of supplier) {
    const key = g.slug || g.anajakId;
    const s = sel.games?.[key] || sel.games?.[g.id];
    if (!s?.enabled) continue;
    const hasOwn = s.markup !== undefined && s.markup !== null && s.markup !== "" && Number.isFinite(Number(s.markup));
    const markup = hasOwn ? Number(s.markup) : globalMarkup;
    const packPrices = s.packPrices || {};
    const allowed = Array.isArray(s.packages) ? new Set(s.packages.map(String)) : null;
    const packs = (g.packs || [])
      .filter((p) => allowed === null || allowed.has(String(p.id)))
      .map((p) => {
        const pid = String(p.id);
        const cost = Number(p.cost) || 0;
        const fixed = packPrices[pid];
        const price =
          fixed != null && Number.isFinite(Number(fixed)) && Number(fixed) >= 0
            ? Math.round(Number(fixed) * 100) / 100
            : Math.round(cost * (1 + markup / 100) * 100) / 100;
        return {
          ...p,
          id: pid,
          productscode: p.productscode || pid,
          price,
          cost,
          bonus: s?.packBonus?.[pid] || p.bonus || "",
          image: p.image || s?.packImages?.[pid] || g.image || "",
        };
      })
      .filter((p) => p.price > 0);
    if (!packs.length) continue;
    out.push({
      ...g,
      id: (g.id && String(g.id).startsWith("anajak_")) ? g.id : `anajak_${key}`,
      anajakId: key,
      slug: key,
      name: s?.title || g.name,
      nameKm: s?.titleKm || g.nameKm || g.name,
      image: s?.image || g.image || "",
      open: true,
      famous: !!(s?.famous || s?.featured),
      hot: !!(s?.famous || s?.featured),
      featured: !!(s?.famous || s?.featured),
      provider: "anajak",
      noIdCheck: true,
      banners: cleanBanners(s?.banners, s?.banner),
      banner: cleanBanners(s?.banners, s?.banner)[0] || "",
      safetyGuide: publicGuide(s?.safetyGuide),
      sectionTitles: cleanSections(s?.sectionTitles),
      notesKm: String(s?.notesKm || "").trim(),
      notesEn: String(s?.notesEn || s?.notesKm || "").trim(),
      hasZone: /mobile.?legends|mlbb|honor.?of.?kings|\bhok\b/i.test(String(g.name) + key),
      packs,
    });
  }
  return out;
}

