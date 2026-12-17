/**
 * MLBB player nickname lookup (fallback when Fox / provider check fails).
 * Uses a public nickname API; never blocks checkout if lookup is down.
 */
const TIMEOUT_MS = 8000;

export function isMlbbGame(game) {
  if (!game) return false;
  const s = `${game.id || ""} ${game.slug || ""} ${game.foxId || ""} ${game.name || ""} ${game.provider || ""}`.toLowerCase();
  return /mlbb|mobile\s*legends|magic\s*chess/.test(s);
}

/**
 * @returns {Promise<{ ok: boolean, nickname?: string, region?: string, error?: string }>}
 */
export async function lookupMlbbNickname(playerId, zoneId) {
  const id = String(playerId || "").trim();
  const zone = String(zoneId || "").trim();
  if (!/^\d{5,15}$/.test(id) || !/^\d{1,8}$/.test(zone)) {
    return { ok: false, error: "bad_format" };
  }

  // Primary: isan.eu.org (returns real in-game name)
  try {
    const r = await fetch("https://api.isan.eu.org/nickname/mlbb", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ id: Number(id) || id, zone: Number(zone) || zone }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const d = await r.json().catch(() => ({}));
    const name = d?.name || d?.nickname || d?.username || d?.data?.name || "";
    if (d?.success && name) {
      return {
        ok: true,
        nickname: String(name).trim(),
        region: d.country || d.region || null,
      };
    }
    if (d && d.success === false) {
      return { ok: false, error: "not_found" };
    }
  } catch (e) {
    console.warn("[mlbbLookup] isan", e.message || e);
  }

  // Secondary: jumplink-style query
  try {
    const url =
      "https://api.sahrulniam.my.id/api/game/mobile-legends?id=" +
      encodeURIComponent(id) +
      "&zone=" +
      encodeURIComponent(zone);
    const r = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const d = await r.json().catch(() => ({}));
    const name =
      d?.data?.username ||
      d?.data?.name ||
      d?.username ||
      d?.name ||
      d?.nickname ||
      "";
    if (name) {
      return { ok: true, nickname: String(name).trim(), region: d?.data?.region || null };
    }
  } catch (e) {
    console.warn("[mlbbLookup] secondary", e.message || e);
  }

  return { ok: false, error: "unavailable" };
}
