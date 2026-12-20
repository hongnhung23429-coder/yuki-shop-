/**
 * RielPay (rielpays.com) — KHQR gateway
 * POST /v1/payments  Authorization: Bearer sk_…
 * GET  /v1/payments/:id
 * Webhook: X-Webhook-Signature + RIELPAY_WEBHOOK_SECRET
 *
 * Env / Admin Settings (ENV wins): RIELPAY_API_KEY, RIELPAY_WEBHOOK_SECRET, RIELPAY_BASE_URL
 */
import crypto from "crypto";
import { cred } from "./credentials.js";

const DEFAULT_BASE = "https://rielpays.com";

/** Currency the merchant's ABA link charges in. Learned automatically on a currency_mismatch error. */
let _learnedCurrency = "";
export function khrRate() {
  const r = Number(process.env.KHR_RATE || 4100);
  return Number.isFinite(r) && r > 1000 ? r : 4100;
}
/** USD → KHR, rounded UP to the next ៛100 (KHQR minimum ៛100). */
export function usdToKhr(usd) {
  return Math.max(100, Math.ceil((Number(usd) * khrRate()) / 100) * 100);
}

function clean(v) {
  return String(v || "")
    .replace(/[\s\u200b\ufeff]+/g, "")
    .replace(/^["'`]+|["'`]+$/g, "");
}

function baseUrl() {
  return clean(process.env.RIELPAY_BASE_URL || DEFAULT_BASE).replace(/\/$/, "") || DEFAULT_BASE;
}

let _getSettings = null;
/** Wire getSettings from server/index.js so Admin-saved keys work without restart issues. */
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

/**
 * @param {"settings"|"env"|"auto"} source
 * - settings: Admin Settings (TikTok Khmer only)
 * - env: Render RIELPAY_API_KEY (Porpor main)
 * - auto: env only (do not mix TikTok merchant key)
 */
export function apiKey(source = "auto") {
  // Single payment key: Render env RIELPAY_API_KEY only (Admin Settings key is ignored).
  void source;
  return clean(cred(["RIELPAY_API_KEY"], "rielpayApiKey"));
}

export function webhookSecret(source = "auto") {
  void source;
  return clean(cred(["RIELPAY_WEBHOOK_SECRET"], "rielpayWebhookSecret"));
}

/** Secrets to try when verifying webhooks (order/env + TikTok settings). */
export function webhookSecrets() {
  const e = webhookSecret();
  return e ? [e] : [];
}

export function isReady(source = "auto") {
  return apiKey(source).length >= 8;
}

async function qrImageFromString(qrString) {
  if (!qrString) return "";
  const s = String(qrString);
  if (s.startsWith("data:image")) return s;
  if (/^https?:\/\//i.test(s) && /\.(png|jpe?g|webp|gif)(\?|$)/i.test(s)) return s;
  try {
    const url =
      "https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=8&data=" +
      encodeURIComponent(s);
    const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) return url;
    const buf = Buffer.from(await r.arrayBuffer());
    const b64 = buf.toString("base64");
    return `data:image/png;base64,${b64}`;
  } catch {
    return (
      "https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=8&data=" +
      encodeURIComponent(s)
    );
  }
}

/**
 * Create KHQR payment.
 * @returns {{ success, transaction_id, qr_image, qr_string, pay_url, deeplink, open_aba_url, expires_at, raw, error }}
 */
export async function createPayment(amount, orderId, description = "", opts = {}) {
  const keySource = "auto";
  const key = apiKey();
  if (!key) return { success: false, error: "RIELPAY_API_KEY is not set (Render Environment or Admin Settings)", keySource };
  const amt = Math.round(Number(amount) * 100) / 100;
  if (!(amt > 0)) return { success: false, error: "invalid_amount" };

  const cur = String(opts.currency || _learnedCurrency || process.env.RIELPAY_CURRENCY || "USD").toUpperCase() === "KHR" ? "KHR" : "USD";
  const charged = cur === "KHR" ? usdToKhr(amt) : amt;
  const body = {
    amount: charged,
    currency: cur,
    description: String(description || `Order ${orderId}`).slice(0, 120),
    metadata: { order_id: String(orderId), usd_amount: String(amt) },
  };

  const headers = {
    Authorization: `Bearer ${key}`,
    Accept: "application/json",
    "Content-Type": "application/json",
    "Idempotency-Key": `porpor-${String(orderId)}${cur === "KHR" ? "-khr" : ""}`.slice(0, 64),
    "User-Agent": "PorporTopup-RielPay/1.0",
  };

  let lastErr = "unknown";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetch(`${baseUrl()}/v1/payments`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Number(process.env.RIELPAY_TIMEOUT || 18) * 1000),
      });
      const text = await r.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        lastErr = `HTTP ${r.status} non-JSON: ${text.slice(0, 180)}`;
        if (r.status >= 500 && attempt < 2) {
          await new Promise((x) => setTimeout(x, 800 * attempt));
          continue;
        }
        return { success: false, error: lastErr, raw: text.slice(0, 400) };
      }
      if (data && data.data && typeof data.data === "object") data = data.data;

      if (r.status >= 400) {
        const errObj = data?.error;
        const errCode =
          (errObj && typeof errObj === "object" && errObj.code) ||
          data?.code ||
          "";
        const errMsg =
          (errObj && typeof errObj === "object" && errObj.message) ||
          (typeof errObj === "string" ? errObj : "") ||
          data?.message ||
          "";
        if (String(errCode) === "currency_mismatch" && !opts._cmRetry) {
          const want = /charges in KHR/i.test(errMsg) ? "KHR" : /charges in USD/i.test(errMsg) ? "USD" : (cur === "USD" ? "KHR" : "USD");
          _learnedCurrency = want;
          console.warn(`[rielpay] currency_mismatch → retrying in ${want}`);
          return createPayment(amount, orderId, description, { ...opts, currency: want, _cmRetry: true });
        }
        if (r.status === 401 || r.status === 403) { lastErr = `HTTP ${r.status} key rejected — check RIELPAY_API_KEY is a LIVE key (sk_live…), correct merchant, and not IP/domain-restricted. ${errMsg || errCode || ""}`.trim(); return { success: false, error: lastErr, code: String(errCode || r.status), raw: data }; }
        lastErr = errCode && errMsg
          ? `${errCode}: ${errMsg}`
          : errMsg || errCode || `HTTP ${r.status}`;
        if ((r.status === 429 || r.status >= 500) && attempt < 2) {
          await new Promise((x) => setTimeout(x, 1000 * attempt));
          continue;
        }
        return {
          success: false,
          error: String(lastErr),
          code: String(errCode || ""),
          raw: data,
        };
      }

      const pick = (...vals) => vals.find((v) => typeof v === "string" && v.trim()) || "";
      const q = data.qr && typeof data.qr === "object" ? data.qr : {};
      const id = data.id || data.payment_id || data.transaction_id || data.payment?.id || "";
      const qrString = pick(
        data.qr_string, data.qrString, data.khqr_string, data.khqr, data.qr_data, data.payload,
        typeof data.qr_code === "string" ? data.qr_code : "", typeof data.qr === "string" ? data.qr : "",
        q.string, q.qr_string, q.data, q.payload, q.value,
      );
      let qrImage = pick(
        data.qr_image, data.qrImage, data.qr_image_url, data.qr_code_url, data.qr_url, data.image, data.card_image,
        q.image, q.url, q.base64, q.png,
      );
      if (qrImage && !/^(data:|https?:)/i.test(qrImage) && /^[A-Za-z0-9+/=\s]{200,}$/.test(qrImage)) qrImage = `data:image/png;base64,${qrImage.replace(/\s+/g, "")}`;
      if (!qrImage && qrString) {
        qrImage = await qrImageFromString(qrString);
      }
      const payUrl = data.checkout_url || data.pay_url || data.url || "";
      const deeplink = data.deeplink || data.aba_deeplink || data.open_aba || "";

      if (!id && !qrString && !payUrl) {
        return { success: false, error: "unexpected response: " + Object.keys(data || {}).slice(0, 12).join(","), raw: data };
      }
      if (!qrImage && !qrString && !payUrl) {
        console.error("[rielpay] payment created but no QR in response; keys:", Object.keys(data || {}).join(","));
        return { success: false, error: "RielPay returned no QR (keys: " + Object.keys(data || {}).slice(0, 12).join(",") + ")", raw: data };
      }

      return {
        success: true,
        transaction_id: String(id),
        qr_image: qrImage,
        qr_string: String(qrString || ""),
        pay_url: String(payUrl || ""),
        deeplink: String(deeplink || ""),
        open_aba_url: String(deeplink || ""),
        expires_at: data.expires_at || data.expire_at || null,
        gateway: "rielpay",
        keySource,
        currency: cur,
        charged_amount: charged,
        raw: data,
      };
    } catch (e) {
      lastErr = `${e.name || "Error"}: ${e.message}`;
      if (attempt < 2) {
        await new Promise((x) => setTimeout(x, 1000 * attempt));
        continue;
      }
    }
  }
  return { success: false, error: lastErr, keySource };
}

/**
 * @returns {{ paid: boolean, status: string, amount?: number, raw?: object }}
 */
export async function checkPayment(paymentId, opts = {}) {
  const keysToTry = [];
  { const k = apiKey(); if (k) keysToTry.push(k); }
  if (!keysToTry.length || !paymentId) {
    return { paid: false, status: "no_key" };
  }
  let last = { paid: false, status: "unknown" };
  for (const key of keysToTry) {
    try {
      const r = await fetch(`${baseUrl()}/v1/payments/${encodeURIComponent(paymentId)}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: "application/json",
          "User-Agent": "PorporTopup-RielPay/1.0",
        },
        signal: AbortSignal.timeout(20000),
      });
      const text = await r.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        last = { paid: false, status: `http_${r.status}`, raw: { text: text.slice(0, 200) } };
        continue;
      }
      if (data && data.data && typeof data.data === "object") data = data.data;
      const status = String(data.status || data.payment_status || "").toLowerCase();
      const paid =
        status === "paid" ||
        status === "succeeded" ||
        status === "success" ||
        status === "completed" ||
        !!data.paid;
      if (r.status === 401 || r.status === 403) {
        last = { paid: false, status: `http_${r.status}` };
        continue;
      }
      return {
        paid,
        status: status || (paid ? "paid" : "pending"),
        amount: data.amount != null ? Number(data.amount) : undefined,
        currency: String(data.currency || "").toUpperCase() || undefined,
        raw: data,
      };
    } catch (e) {
      last = { paid: false, status: "error", raw: { error: e.message } };
    }
  }
  return last;
}

/** Verify webhook signature (HMAC-SHA256 of raw body). Tries env + TikTok settings secrets. */
export function verifyWebhookSignature(rawBody, signatureHeader) {
  const secrets = webhookSecrets();
  if (!secrets.length) return { ok: false, error: "no_webhook_secret" };
  const sig = String(signatureHeader || "").trim();
  if (!sig) return { ok: false, error: "missing_signature" };
  const body = typeof rawBody === "string" ? rawBody : Buffer.from(rawBody || "").toString("utf8");
  const candidates = [sig, sig.replace(/^sha256=/i, ""), sig.replace(/^v1=/i, "")];
  for (const secret of secrets) {
    const expected = crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");
    for (const c of candidates) {
      try {
        const a = Buffer.from(expected, "hex");
        const b = Buffer.from(c, "hex");
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) return { ok: true };
      } catch {}
      if (c === expected) return { ok: true };
    }
    try {
      const b64 = crypto.createHmac("sha256", secret).update(body, "utf8").digest("base64");
      if (candidates.includes(b64)) return { ok: true };
    } catch {}
  }
  return { ok: false, error: "invalid_signature" };
}

export async function diagnose() {
  const out = { ready: isReady(), keyLength: apiKey().length, baseUrl: baseUrl(), hasWebhookSecret: webhookSecrets().length > 0 };
  if (!out.ready) { out.error = "missing_key: set RIELPAY_API_KEY"; return out; }
  const t = await createPayment(0.05, `diag-${Date.now()}`, "diagnostic");
  out.test = { success: t.success, error: t.error || "", hasQr: !!(t.qr_image || t.qr_string), transaction_id: t.transaction_id || "" };
  return out;
}
