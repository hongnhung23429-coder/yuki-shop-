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

/** Settings keys managed from the admin "Supplier API" card (secret = masked in API responses/backups). */
export const SUPPLIER_SECRET_FIELDS = ["kqpApiKey", "kqpWebhookSecret", "kairozenApiKey", "khmerTopupApiKey", "bay2gameApiKey"];
export const SUPPLIER_PLAIN_FIELDS = ["kqpRail", "kairozenUid"];
