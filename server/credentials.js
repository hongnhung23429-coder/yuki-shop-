/**
 * Supplier / gateway credentials. ENV always wins (Render/host Environment); otherwise the value saved in
 * Admin -> Settings -> "Supplier API" is used. Values are secrets: never log them or return them over HTTP.
 */
import { getSettings } from "./store.js";

const clean = (v) => String(v ?? "").replace(/[\s\u200b\ufeff]+/g, "").replace(/^["'`]+|["'`]+$/g, "");

/** @param {string[]} envNames  @param {string} settingKey */
export function cred(envNames, settingKey) {
  for (const n of envNames) {
    const v = clean(process.env[n]);
    if (v) return v;
  }
  try {
    return clean(getSettings()?.[settingKey]);
  } catch {
    return "";
  }
}

export function credSource(envNames, settingKey) {
  for (const n of envNames) if (clean(process.env[n])) return "env";
  try {
    if (clean(getSettings()?.[settingKey])) return "admin";
  } catch {}
  return "none";
}

/** Normalise "shop.example.com" / "https://shop.example.com/" -> "https://shop.example.com" (or "" if invalid). */
export function normalizeSiteUrl(v) {
  const t = String(v ?? "").trim();
  if (!t) return "";
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : "https://" + t);
    if (!/^[a-z0-9.-]+$/i.test(u.hostname) || !u.hostname.includes(".")) return "";
    return (u.protocol === "http:" && !/^(localhost|127\.)/.test(u.hostname) ? "https:" : u.protocol) + "//" + u.host;
  } catch {
    return "";
  }
}

/** Public site URL: ENV (PUBLIC_BASE_URL / PUBLIC_SITE_URL / SITE_URL) > Admin "siteDomain" > host-provided URL. */
export function publicBaseUrl() {
  const env = normalizeSiteUrl(process.env.PUBLIC_BASE_URL || process.env.PUBLIC_SITE_URL || process.env.SITE_URL);
  if (env) return env;
  let admin = "";
  try { admin = normalizeSiteUrl(getSettings()?.siteDomain); } catch {}
  return admin || normalizeSiteUrl(process.env.RENDER_EXTERNAL_URL);
}

/** Settings keys managed from the admin "Supplier API" card (secret = masked in API responses/backups). */
export const SUPPLIER_SECRET_FIELDS = ["kqpApiKey", "kqpWebhookSecret", "kairozenApiKey", "khmerTopupApiKey", "bay2gameApiKey"];
export const SUPPLIER_PLAIN_FIELDS = ["kqpRail", "kairozenUid", "siteDomain"];
