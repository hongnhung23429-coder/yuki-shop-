/**
 * "Fox" supplier slot facade. Two interchangeable backends with the same interface:
 *   kairozen  (default) — Kairozen Store reseller API        -> ./foxKairozen.js
 *   topupfox            — TopupFox bot reseller API (AES)    -> ./foxBot.js
 * Pick with ENV FOX_BACKEND=topupfox|kairozen or Admin -> Services ("ប្រភពទិន្នន័យ"). Provider id in the catalog stays "fox".
 */
import { cred } from "./credentials.js";
import * as kz from "./foxKairozen.js";
import * as bot from "./foxBot.js";

export const DEFAULT_KAIROZEN_URL = kz.DEFAULT_KAIROZEN_URL;
export const kairozenBaseUrl = kz.kairozenBaseUrl;
export const mediaUrl = kz.mediaUrl;

/** @returns {"kairozen"|"topupfox"} */
export function foxBackend() {
  const chosen = String(cred(["FOX_BACKEND"], "foxBackend") || "").trim();
  if (/^topup-?fox$|^bot$/i.test(chosen)) return "topupfox";
  if (/^kairozen$/i.test(chosen)) return "kairozen";
  // Nothing chosen: if only the TopupFox credentials are filled in, use them. Otherwise auto top-up
  // would look "not ready" (Kairozen is the default) and every Fox order would fall back to manual.
  try {
    if (!kz.isFoxReady() && bot.isFoxReady()) return "topupfox";
  } catch {}
  return "kairozen";
}
const impl = () => (foxBackend() === "topupfox" ? bot : kz);

export const isFoxReady = () => impl().isFoxReady();
export const isFoxSigningReady = () => impl().isFoxSigningReady();
export const getProfile = (...a) => impl().getProfile(...a);
export const getBalance = (...a) => impl().getBalance(...a);
export const listGames = (...a) => impl().listGames(...a);
export const listProductsCached = (...a) => impl().listProductsCached(...a);
export const getGame = (...a) => impl().getGame(...a);
export const warmFoxProducts = (...a) => impl().warmFoxProducts(...a);
export const normalizeGamesPayload = (...a) => impl().normalizeGamesPayload(...a);
export const checkId = (...a) => impl().checkId(...a);
export const placeOrder = (...a) => impl().placeOrder(...a);
export const getOrder = (...a) => impl().getOrder(...a);
export const listOrders = (...a) => impl().listOrders(...a);
export const summarizeFoxStatus = (...a) => impl().summarizeFoxStatus(...a);
/** Both caches are cleared (the backend may have just been switched). */
export function resetFoxCache() { try { kz.resetFoxCache(); } catch {} try { bot.resetFoxCache && bot.resetFoxCache(); } catch {} }

/** Status of the TopupFox backend credentials (for the admin card). */
export const topupFoxReady = () => bot.isFoxReady();
export const topupFoxGetBalance = () => bot.getBalance();
export const kairozenReady = () => kz.isFoxReady();
export const kairozenGetBalance = () => kz.getBalance();
