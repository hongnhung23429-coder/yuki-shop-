/**
 * khqrpay.site — KHQR gateway (ABA / Bakong). Drop-in replacement for the old rielPay.js:
 * same exported interface, so the rest of the server is unchanged.
 *   POST /api/v1/aba/create | /api/v1/bakong/create   {amount, webhook?}   Authorization: Bearer <KQP_API_KEY>
 *   GET  /api/v1/payment?id=<id>
 * ENV: KQP_API_KEY (required), KQP_RAIL=aba|bakong (default aba), KQP_BASE_URL, KQP_WEBHOOK_SECRET (optional)
 */
import crypto from "crypto";
import { cred } from "./credentials.js";

const DEFAULT_BASE = "https://khqrpay.site";
const clean = (v) => String(v || "").replace(/[\s\u200b\ufeff]+/g, "").replace(/^["'`]+|["'`]+$/g, "");
const baseUrl = () => clean(process.env.KQP_BASE_URL || DEFAULT_BASE).replace(/\/$/, "") || DEFAULT_BASE;
const rail = () => (/^(bakong|bk|b)$/i.test(cred(["KQP_RAIL"], "kqpRail") || "aba") ? "bakong" : "aba");

export function khrRate() { const r = Number(process.env.KHR_RATE || 4100); return Number.isFinite(r) && r > 1000 ? r : 4100; }
export function usdToKhr(usd) { return Math.max(100, Math.ceil((Number(usd) * khrRate()) / 100) * 100); }
export function bindSettings() {}
export function apiKey() { return cred(["KQP_API_KEY"], "kqpApiKey"); }
export function webhookSecret() { return cred(["KQP_WEBHOOK_SECRET"], "kqpWebhookSecret"); }
export function webhookSecrets() { const e = webhookSecret(); return e ? [e] : []; }
export function isReady() { return apiKey().length >= 8; }

async function qrImageFromString(qrString) {
  const s = String(qrString || "");
  if (!s) return "";
  if (s.startsWith("data:image")) return s;
  const url = "https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=8&data=" + encodeURIComponent(s);
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) return url;
    return "data:image/png;base64," + Buffer.from(await r.arrayBuffer()).toString("base64");
  } catch { return url; }
}

const unwrap = (d) => (d && typeof d.payment === "object" && d.payment ? { ...d, ...d.payment } : d || {});

/** @returns {{ success, transaction_id, qr_image, qr_string, pay_url, deeplink, open_aba_url, expires_at, currency, charged_amount, raw, error }} */
export async function createPayment(amount, orderId, description = "", opts = {}) {
  const key = apiKey();
  if (!key) return { success: false, error: "KQP_API_KEY is not set on the server" };
  const amt = Math.round(Number(amount) * 100) / 100;
  if (!(amt > 0)) return { success: false, error: "invalid_amount" };
  const path = rail() === "bakong" ? "/api/v1/bakong/create" : "/api/v1/aba/create";
  const base = clean(process.env.PUBLIC_BASE_URL || process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "");
  const body = { amount: amt };
  if (base) body.webhook = `${base}/api/webhook/khqrpay`;
  const headers = { Authorization: `Bearer ${key}`, Accept: "application/json", "Content-Type": "application/json", "Idempotency-Key": `yuki-${String(orderId)}`.slice(0, 64), "User-Agent": "YukiStore-KQP/1.0" };
  let lastErr = "unknown";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetch(baseUrl() + path, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(Number(process.env.KQP_TIMEOUT || 18) * 1000) });
      const text = await r.text();
      let data; try { data = JSON.parse(text); } catch { lastErr = `HTTP ${r.status} non-JSON: ${text.slice(0, 160)}`; if (r.status >= 500 && attempt < 2) continue; return { success: false, error: lastErr }; }
      data = unwrap(data);
      if (r.status >= 400 || data.ok === false) {
        lastErr = r.status === 401 || r.status === 403 ? `HTTP ${r.status} key rejected — check KQP_API_KEY` : String(data.error || data.msg || data.message || `HTTP ${r.status}`).slice(0, 200);
        if ((r.status === 429 || r.status >= 500) && attempt < 2) { await new Promise((x) => setTimeout(x, 1000)); continue; }
        return { success: false, error: lastErr, raw: data };
      }
      const id = data.id || data.payment_id || data.transaction_id || "";
      const qrString = String(data.qr || data.qr_string || data.qr_data || "");
      let qrImage = String(data.qr_image || data.qrImage || "");
      if (!qrImage && qrString) qrImage = await qrImageFromString(qrString);
      const deeplink = String(data.aba_deeplink || data.aba_deeplink_android || data.deeplink || "");
      if (!id || (!qrImage && !qrString)) return { success: false, error: "khqrpay returned no id/QR (keys: " + Object.keys(data).slice(0, 12).join(",") + ")", raw: data };
      return { success: true, transaction_id: String(id), qr_image: qrImage, qr_string: qrString, pay_url: String(data.checkout_url || ""), deeplink, open_aba_url: deeplink, expires_at: data.expires_at || data.expire_at || null, gateway: "khqrpay", currency: "USD", charged_amount: amt, raw: data };
    } catch (e) { lastErr = `${e.name || "Error"}: ${e.message}`; if (attempt < 2) await new Promise((x) => setTimeout(x, 800)); }
  }
  return { success: false, error: lastErr };
}

/** @returns {{ paid: boolean, status: string, amount?: number, raw?: object }} */
export async function checkPayment(paymentId) {
  const key = apiKey();
  if (!key || !paymentId) return { paid: false, status: "no_key" };
  try {
    const r = await fetch(`${baseUrl()}/api/v1/payment?id=${encodeURIComponent(paymentId)}`, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json", "User-Agent": "YukiStore-KQP/1.0" }, signal: AbortSignal.timeout(20000) });
    if (r.status === 401 || r.status === 403) return { paid: false, status: `http_${r.status}` };
    let data; try { data = unwrap(await r.json()); } catch { return { paid: false, status: `http_${r.status}` }; }
    const status = String(data.status || data.payment_status || "").toLowerCase();
    const paid = status === "paid" || data.paid === true;
    return { paid, status: status || (paid ? "paid" : "pending"), amount: data.amount != null && data.amount !== "" ? Number(data.amount) : undefined, currency: String(data.currency || "").toUpperCase() || undefined, raw: data };
  } catch (e) { return { paid: false, status: "error", raw: { error: e.message } }; }
}

/** Optional HMAC check (only used if KQP_WEBHOOK_SECRET is set). Body is never trusted for payment anyway. */
export function verifyWebhookSignature(rawBody, signatureHeader) {
  const secret = webhookSecret();
  if (!secret) return { ok: false, error: "no_webhook_secret" };
  const sig = String(signatureHeader || "").trim().replace(/^(sha256|v1)=/i, "");
  if (!sig) return { ok: false, error: "missing_signature" };
  const body = typeof rawBody === "string" ? rawBody : Buffer.from(rawBody || "").toString("utf8");
  const hex = crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");
  try { const a = Buffer.from(hex, "hex"), b = Buffer.from(sig, "hex"); if (a.length === b.length && crypto.timingSafeEqual(a, b)) return { ok: true }; } catch {}
  return { ok: false, error: "invalid_signature" };
}

export async function diagnose() {
  const out = { ready: isReady(), keyLength: apiKey().length, baseUrl: baseUrl(), rail: rail(), hasWebhookSecret: !!webhookSecret() };
  if (!out.ready) { out.error = "missing_key: set KQP_API_KEY"; return out; }
  const t = await createPayment(0.05, `diag-${Date.now()}`, "diagnostic");
  out.test = { success: t.success, error: t.error || "", hasQr: !!(t.qr_image || t.qr_string), transaction_id: t.transaction_id || "" };
  return out;
}
