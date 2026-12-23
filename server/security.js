import crypto from "crypto";
/**
 * Rate limiting, IP extraction, login lockout, payment-bypass guards, edge-hardening.
 * In-memory (per Render instance). Pair with Cloudflare (Proxied + WAF + Rate Limit) for DDoS.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const buckets = new Map(); // key -> { count, resetAt }
const loginFails = new Map(); // ip -> { n, lockUntil }
const recentHits = new Map(); // ip -> number[] timestamps (short window flood)
const ipLocks = new Map(); // ip -> unlockAt ms
const lockStrikes = new Map(); // ip -> { n, lastAt } — repeat offenders get longer bans
const violations = new Map(); // ip -> { n, first } — rate-limit hits inside a 10 min window
const alertCooldown = new Map(); // eventKey -> last alert ts

/**
 * Progressive lock: same IP again → longer ban.
 * @param maxCapHours default 72; large DDoS can pass 168 (7 days)
 */
const PERMANENT_MINUTES = 10 * 365 * 24 * 60; // "forever"
function lockLabel(prog) { return prog.permanent ? "PERMANENT (2nd offence)" : prog.minutes + " min"; }
export function progressiveLockMinutes(ip, baseMinutes = 30, maxCapHours = 72) {
  const base = Math.max(1, Number(baseMinutes) || 30);
  const capH = Math.max(1, Number(maxCapHours) || 72);
  const row = lockStrikes.get(ip) || { n: 0, lastAt: 0 };
  // No decay: an IP that attacks again after being banned is banned for good.
  row.n = Math.min((row.n || 0) + 1, 10);
  row.lastAt = now();
  lockStrikes.set(ip, row);
  // 1st offence → timed ban (base..cap). 2nd offence (and any after) → permanent ban (~10 years, survives restarts).
  if (row.n >= 2) return { minutes: PERMANENT_MINUTES, strikes: row.n, capHours: capH, permanent: true };
  const mins = Math.min(base, capH * 60);
  return { minutes: Math.round(mins), strikes: row.n, capHours: capH, permanent: false };
}
let securityAlertFn = null; // async (text) => void — set from index via setSecurityAlertHandler

/** Register Telegram / channel notifier for security events */
export function setSecurityAlertHandler(fn) {
  securityAlertFn = typeof fn === "function" ? fn : null;
}

function maybeAlert(key, text) {
  const t0 = now();
  const last = alertCooldown.get(key) || 0;
  // one alert per key per 3 minutes
  if (t0 - last < 3 * 60_000) return;
  alertCooldown.set(key, t0);
  auditLog("security_alert", { key, preview: String(text).slice(0, 200) });
  if (!securityAlertFn) return;
  Promise.resolve()
    .then(() => securityAlertFn(text))
    .catch((e) => console.warn("[security-alert]", e?.message || e));
}

/** Owner-controlled (Render ENV): comma-separated IPs that are never locked, e.g. your home/mobile IP. */
function trustedIps() {
  return String(process.env.TRUSTED_IPS || "").split(",").map((x) => x.trim()).filter(Boolean);
}

export function isIpLocked(ip) {
  if (trustedIps().includes(ip)) return false;
  const until = ipLocks.get(ip);
  if (!until) return false;
  if (now() >= until) {
    ipLocks.delete(ip);
    return false;
  }
  return true;
}

export function lockIp(ip, minutes = 20, reason = "flood") {
  if (trustedIps().includes(ip)) return 0;
  const ms = Math.max(1, Number(minutes) || 20) * 60_000;
  const until = now() + ms;
  ipLocks.set(ip, until);
  persistLocks();
  auditLog("ip_locked", { ip, minutes, reason, until: new Date(until).toISOString() });
  return until;
}

export function unlockIp(ip) {
  ipLocks.delete(ip);
  lockStrikes.delete(ip); // manual unblock also forgives past strikes
  persistLocks();
  auditLog("ip_unlocked", { ip });
}

function now() {
  return Date.now();
}

/** Client IP behind Render / Cloudflare / nginx */
export function clientIp(req) {
  // req.ip honours Express "trust proxy" (TRUST_PROXY env). Never trust raw X-Forwarded-For alone.
  return String(req.ip || req.socket?.remoteAddress || "").trim().slice(0, 64) || "unknown";
}

export function clientUa(req) {
  return String(req.headers["user-agent"] || "").slice(0, 240);
}

/**
 * Sliding window rate limit.
 * @returns {{ ok: true } | { ok: false, retryAfter: number }}
 */
export function rateLimit(key, { limit = 60, windowMs = 60_000 } = {}) {
  const t = now();
  let b = buckets.get(key);
  if (!b || t >= b.resetAt) {
    b = { count: 0, resetAt: t + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  if (b.count > limit) {
    return { ok: false, retryAfter: Math.max(1, Math.ceil((b.resetAt - t) / 1000)) };
  }
  return { ok: true };
}


const esc = (v) => String(v).replace(/[&<>"\'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Friendly block/rate-limit response: HTML page for browsers on page routes, JSON for API calls. */
export function sendBlocked(req, res, error, retryAfter) {
  const wantsHtml = !String(req.path || "").startsWith("/api/") && String(req.headers?.accept || "").includes("text/html");
  if (!wantsHtml) return res.status(429).json({ error, retryAfter });
  const locked = error === "ip_locked";
  const perm = locked && ((ipLocks.get(clientIp(req)) || 0) - now() > 365 * 24 * 3600_000); // permanent ban (2nd offence)
  const secs = Math.max(1, Math.round(Number(retryAfter) || 60));
  res.setHeader("Cache-Control", "no-store");
  return res.status(429).type("html").send(`<!doctype html><html lang="km"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${locked ? "Access blocked" : "Too many requests"}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@500;700;800&family=Koulen&family=Noto+Sans+Khmer:wght@500;700&display=swap" rel="stylesheet">
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;font-family:Koulen,"Noto Sans Khmer",system-ui,sans-serif;letter-spacing:.2px;font-synthesis:none;color:#ecfdf5;background:radial-gradient(900px 500px at 50% -10%,${locked ? "rgba(220,38,38,.28)" : "rgba(245,158,11,.25)"},transparent 60%),linear-gradient(160deg,#064e3b,#022c22)}
.c{max-width:440px;width:100%;background:rgba(255,255,255,.06);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.16);border-radius:26px;padding:34px 26px 26px;text-align:center;box-shadow:0 24px 70px rgba(0,0,0,.5)}
.i{position:relative;width:76px;height:76px;margin:0 auto 18px;border-radius:50%;display:grid;place-items:center;background:${locked ? "linear-gradient(135deg,#ef4444,#b91c1c)" : "linear-gradient(135deg,#fbbf24,#d97706)"};box-shadow:0 10px 30px ${locked ? "rgba(220,38,38,.5)" : "rgba(245,158,11,.5)"}}
.i::after{content:"";position:absolute;inset:0;border-radius:50%;animation:p 2.2s infinite;box-shadow:0 0 0 0 ${locked ? "rgba(239,68,68,.55)" : "rgba(251,191,36,.55)"}}
@keyframes p{70%{box-shadow:0 0 0 18px transparent}100%{box-shadow:0 0 0 0 transparent}}
h1{font-family:Koulen,"Noto Sans Khmer",sans-serif;font-size:24px;line-height:1.5;margin:0 0 6px;font-weight:400;letter-spacing:.4px}p{margin:6px 0;color:#bbf7d0;font-size:14px;line-height:1.8}
.en{color:#86efac!important;font-size:13px!important}
.box{margin:20px 0 6px;padding:16px;border-radius:16px;background:rgba(0,0,0,.25);border:1px solid rgba(255,255,255,.1)}
.t{font-size:34px;font-weight:400;font-variant-numeric:tabular-nums;letter-spacing:.5px}
.bar{height:6px;border-radius:99px;background:rgba(255,255,255,.12);margin-top:12px;overflow:hidden}.bar i{display:block;height:100%;width:100%;border-radius:99px;background:linear-gradient(90deg,#34d399,#059669);transition:width 1s linear}
.l{font-size:12px;color:#86efac;margin-top:8px}
.btn{display:inline-flex;align-items:center;gap:8px;margin-top:18px;padding:11px 20px;border-radius:999px;background:#059669;color:#fff;text-decoration:none;font-weight:700;font-size:14px}
.btn:hover{background:#047857}.sm{margin-top:14px;font-size:12px;color:#86efac}
a{color:#6ee7b7}@media(prefers-reduced-motion:reduce){.i::after{animation:none}}
</style></head><body><div class="c">
<div class="i"><svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8v5M12 16.5v.01"/></svg></div>
<h1>${perm ? "ការចូលប្រើត្រូវបានរារាំងជាអចិន្ត្រៃយ៍" : locked ? "ការចូលប្រើត្រូវបានរារាំងបណ្តោះអាសន្ន" : "សំណើច្រើនពេក"}</h1>
<p>${locked ? "ប្រព័ន្ធសុវត្ថិភាពរកឃើញសកម្មភាពមិនធម្មតាពីបណ្តាញរបស់អ្នក។" : "សូមរង់ចាំបន្តិច រួចព្យាយាមម្តងទៀត។"}</p>
<p class="en">${perm ? "Access has been permanently blocked due to repeated abuse. If this is a mistake, please contact support." : locked ? "Access temporarily blocked due to unusual traffic." : "Too many requests. Please wait a moment."}</p>
${perm ? "" : '<div class="box"><div class="t" id="t"></div><div class="bar"><i id="b"></i></div><div class="l" id="m">Retry in</div></div>'}
<a class="btn" href="${esc(process.env.SUPPORT_TELEGRAM_URL || "https://t.me/smos_sne1")}" rel="noopener">ទាក់ទងជំនួយ · Support</a><p class="sm">បើអ្នកជាអតិថិជនពិតប្រាកដ សូមទាក់ទងជំនួយ</p></div>
<script>${perm ? "" : `(function(){var s=${secs},S0=${secs},e=document.getElementById("t"),bar=document.getElementById("b");function f(n){var h=Math.floor(n/3600),m=Math.floor(n%3600/60),x=n%60;return(h?h+"h ":"")+(h||m?m+"m ":"")+x+"s"}
function tick(){if(s<=0){e.textContent="✓";bar.style.width="0";document.getElementById("m").innerHTML='<a href="/">Reload</a>';return}e.textContent=f(s);bar.style.width=(100*s/S0)+"%";s--;setTimeout(tick,1000)}tick()})();`}</script></body></html>`);
}

/** Express middleware factory */
export function limit(name, opts) {
  return (req, res, next) => {
    const ip = clientIp(req);
    if (isIpLocked(ip)) {
      const until = ipLocks.get(ip) || now() + 60_000;
      const retryAfter = Math.max(1, Math.ceil((until - now()) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      return sendBlocked(req, res, "ip_locked", retryAfter);
    }
    const r = rateLimit(`${name}:${ip}`, opts);
    if (!r.ok) {
      res.setHeader("Retry-After", String(r.retryAfter));
      // Repeat offender: many 429s in 10 min on page/api buckets => long progressive ban (4h, 8h, 16h … cap 7d)
      if (name === "page" || name === "api") {
        const t = now();
        let v = violations.get(ip);
        if (!v || t - v.first > 10 * 60_000) v = { n: 0, first: t };
        v.n += 1;
        violations.set(ip, v);
        if (v.n >= 20) {
          violations.delete(ip);
          const prog = progressiveLockMinutes(ip, 240, 168);
          lockIp(ip, prog.minutes, `repeat_${name}_flood`);
          const retrySec = Math.min(prog.minutes * 60, 86400);
          res.setHeader("Retry-After", String(retrySec));
          maybeAlert(
            `repeat:${ip}`,
            `🚨 <b>YUKI REPEAT FLOOD</b>\n🌐 IP: <code>${ip}</code>\n📈 Strike <b>#${prog.strikes}</b>\n` +
              `🛡 IP LOCKED <b>${lockLabel(prog)}</b>\n💻 UA: <code>${clientUa(req).slice(0, 100)}</code>`
          );
          return sendBlocked(req, res, "ip_locked", retrySec);
        }
      }
      auditLog("rate_limited", { name, ip, path: req.path, ua: clientUa(req).slice(0, 80) });
      // Alert only. No hard IP lock here: shared IPs (CGNAT / Cloudflare) would lock real customers out.
      if (name === "api" || name === "global") {
        maybeAlert(
          `rate:${ip}`,
          `🚨 <b>YUKI RATE LIMIT</b>\n` +
            `🌐 IP: <code>${ip}</code>\n` +
            `🔗 ${req.method} <code>${String(req.path || "").slice(0, 80)}</code>\n` +
            `📊 Bucket: <code>${name}</code>\n` +
            `🛡 Rate limited (no lock)\n` +
            `💻 UA: <code>${clientUa(req).slice(0, 100)}</code>\n` +
            `🕒 ${new Date().toISOString()}`
        );
      }
      return sendBlocked(req, res, "rate_limited", r.retryAfter);
    }
    next();
  };
}

/**
 * Global per-IP shield for all /api traffic (cheap flood filter before heavy handlers).
 * Default: 120 req / 60s + burst 25 / 5s
 * A normal burst is only throttled (429 + Retry-After). The IP is locked only on an extreme flood (> 3x burst).
 */
export function globalApiShield(opts = {}) {
  const perMin = Number(opts.perMin) || 120;
  const burst = Number(opts.burst) || 25;
  const burstMs = Number(opts.burstMs) || 5_000;
  return (req, res, next) => {
    const ip = clientIp(req);
    if (isIpLocked(ip)) {
      const until = ipLocks.get(ip) || now() + 60_000;
      const retryAfter = Math.max(1, Math.ceil((until - now()) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      return sendBlocked(req, res, "ip_locked", retryAfter);
    }
    const r1 = rateLimit(`global:${ip}`, { limit: perMin, windowMs: 60_000 });
    if (!r1.ok) {
      res.setHeader("Retry-After", String(r1.retryAfter));
      return res.status(429).json({ error: "rate_limited", retryAfter: r1.retryAfter });
    }
    const t = now();
    let arr = recentHits.get(ip);
    if (!arr) arr = [];
    arr = arr.filter((x) => t - x < burstMs);
    arr.push(t);
    recentHits.set(ip, arr);
    if (arr.length > burst) {
      res.setHeader("Retry-After", "5");
      auditLog("burst_limited", { ip, path: req.path, n: arr.length });
      // Extreme flood = large DDoS; strong flood = normal DDoS
      if (arr.length > burst * 3) {
        const large = arr.length > burst * 8;
        // large: base 6h, cap 7d · normal flood: base 2h, cap 3d
        const baseMin = large ? 360 : 120;
        const capH = large ? 168 : 72;
        const prog = progressiveLockMinutes(ip, baseMin, capH);
        lockIp(ip, prog.minutes, large ? "ddos_large" : "burst_flood");
        const retrySec = Math.min(prog.minutes * 60, 86400);
        res.setHeader("Retry-After", String(retrySec));
        maybeAlert(
          `burst:${ip}`,
          `🚨 <b>YUKI ${large ? "LARGE DDoS" : "DDoS FLOOD"} DETECTED</b>\n` +
            `🌐 IP: <code>${ip}</code>\n` +
            `🔗 ${req.method} <code>${String(req.path || req.url || "").slice(0, 100)}</code>\n` +
            `📊 Rate: <b>${arr.length}</b> req / ${Math.round(burstMs / 1000)}s (limit ${burst})\n` +
            `📈 Strike <b>#${prog.strikes}</b>\n` +
            `🛡 IP LOCKED <b>${lockLabel(prog)}</b>\n` +
            `💻 Agent: <code>${clientUa(req).slice(0, 120)}</code>\n` +
            `🕒 ${new Date().toLocaleString("en-GB", { timeZone: "Asia/Phnom_Penh" })} UTC+7`
        );
        return res.status(429).json({ error: "rate_limited", retryAfter: retrySec });
      }
      return res.status(429).json({ error: "rate_limited", retryAfter: 5 });
    }
    next();
  };
}

/**
 * Limit concurrent in-flight requests per IP (slowloris / connection flood).
 * Extreme concurrency → progressive lock.
 */
const inFlight = new Map(); // ip -> count

export function concurrencyGuard({ max = 30 } = {}) {
  const maxN = Math.max(5, Number(max) || 30);
  return (req, res, next) => {
    const ip = clientIp(req);
    if (isIpLocked(ip)) {
      const until = ipLocks.get(ip) || now() + 60_000;
      const retryAfter = Math.max(1, Math.ceil((until - now()) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      return sendBlocked(req, res, "ip_locked", retryAfter);
    }
    const n = (inFlight.get(ip) || 0) + 1;
    if (n > maxN) {
      auditLog("concurrency_limited", { ip, n, path: req.path });
      if (n > maxN * 2) {
        const large = n > maxN * 4;
        const prog = progressiveLockMinutes(ip, large ? 360 : 120, large ? 168 : 72);
        lockIp(ip, prog.minutes, large ? "ddos_large" : "concurrency_flood");
        maybeAlert(
          `conc:${ip}`,
          `🚨 <b>YUKI ${large ? "LARGE DDoS" : "CONNECTION FLOOD"}</b>\n` +
            `🌐 IP: <code>${ip}</code>\n` +
            `🔗 ${req.method} <code>${String(req.path || "").slice(0, 100)}</code>\n` +
            `📊 Concurrent: <b>${n}</b> (limit ${maxN})\n` +
            `📈 Strike <b>#${prog.strikes}</b>\n` +
            `🛡 IP LOCKED <b>${lockLabel(prog)}</b>\n` +
            `💻 <code>${clientUa(req).slice(0, 100)}</code>\n` +
            `🕒 ${new Date().toLocaleString("en-GB", { timeZone: "Asia/Phnom_Penh" })} UTC+7`
        );
      }
      res.setHeader("Retry-After", "5");
      return res.status(429).json({ error: "rate_limited", retryAfter: 5 });
    }
    inFlight.set(ip, n);
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      const c = (inFlight.get(ip) || 1) - 1;
      if (c <= 0) inFlight.delete(ip);
      else inFlight.set(ip, c);
    };
    res.on("finish", done);
    res.on("close", done);
    next();
  };
}

/**
 * Site-wide shield (HTML + static + API).
 * Lighter than globalApiShield — stops page/static floods before they burn CPU.
 */
export function siteShield(opts = {}) {
  const perMin = Number(opts.perMin) || 180;
  const burst = Number(opts.burst) || 40;
  const burstMs = Number(opts.burstMs) || 5_000;
  return (req, res, next) => {
    const ip = clientIp(req);
    if (isIpLocked(ip)) {
      const until = ipLocks.get(ip) || now() + 60_000;
      const retryAfter = Math.max(1, Math.ceil((until - now()) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      return sendBlocked(req, res, "ip_locked", retryAfter);
    }
    const r1 = rateLimit(`site:${ip}`, { limit: perMin, windowMs: 60_000 });
    if (!r1.ok) {
      res.setHeader("Retry-After", String(r1.retryAfter));
      return res.status(429).json({ error: "rate_limited", retryAfter: r1.retryAfter });
    }
    const t = now();
    const key = `siteburst:${ip}`;
    let arr = recentHits.get(key);
    if (!arr) arr = [];
    arr = arr.filter((x) => t - x < burstMs);
    arr.push(t);
    recentHits.set(key, arr);
    if (arr.length > burst) {
      res.setHeader("Retry-After", "5");
      auditLog("site_burst", { ip, path: req.path, n: arr.length });
      if (arr.length > burst * 3) {
        const large = arr.length > burst * 8;
        const prog = progressiveLockMinutes(ip, large ? 360 : 120, large ? 168 : 72);
        lockIp(ip, prog.minutes, large ? "ddos_large" : "site_flood");
        maybeAlert(
          `siteburst:${ip}`,
          `🚨 <b>YUKI ${large ? "LARGE DDoS" : "SITE FLOOD"}</b>\n` +
            `🌐 IP: <code>${ip}</code>\n` +
            `🔗 ${req.method} <code>${String(req.path || req.url || "").slice(0, 100)}</code>\n` +
            `📊 ${arr.length} req / ${Math.round(burstMs / 1000)}s (site limit ${burst})\n` +
            `📈 Strike <b>#${prog.strikes}</b>\n` +
            `🛡 IP LOCKED <b>${lockLabel(prog)}</b>\n` +
            `💻 <code>${clientUa(req).slice(0, 100)}</code>\n` +
            `🕒 ${new Date().toLocaleString("en-GB", { timeZone: "Asia/Phnom_Penh" })} UTC+7`
        );
        return res.status(429).json({ error: "rate_limited", retryAfter: Math.min(prog.minutes * 60, 86400) });
      }
      return res.status(429).json({ error: "rate_limited", retryAfter: 5 });
    }
    next();
  };
}

/** Locked IPs + strikes (admin dashboard). */
export function listLockedIps() {
  const out = [];
  for (const [ip, until] of ipLocks) {
    if (until > now()) {
      const s = lockStrikes.get(ip);
      out.push({
        ip,
        until: new Date(until).toISOString(),
        remainingSec: Math.max(0, Math.ceil((until - now()) / 1000)),
        strikes: s?.n || 0,
      });
    }
  }
  out.sort((a, b) => b.remainingSec - a.remainingSec);
  return out;
}

export function getSecurityStats() {
  return {
    locked: listLockedIps(),
    probeIpCount: probeHits.size,
    strikeIpCount: lockStrikes.size,
    inFlightIps: inFlight.size,
    rateBuckets: buckets.size,
  };
}

/** Scanner / exploit path fragments (CMS, env leaks, CGI, shells, dumps). */
const PROBE_FRAGMENTS = [
  // WordPress / CMS
  "wp-admin", "wp-login", "wp-content", "wp-includes", "xmlrpc.php",
  "wordpress", "joomla", "drupal", "magento",
  // Admin panels / DB tools
  "phpmyadmin", "/pma/", "adminer", "adminphp",
  "at-admin", "administrator", "/backend/", "/backend",
  // Secrets / VCS / cloud — never expose
  "/.env", ".env.", ".env/", "env.production", "env.local", "env.development",
  "/.git", "/.svn", "/.hg", "/.htaccess", "/.aws", "/.ssh",
  "docker-compose", "dockerfile", "kubeconfig", ".npmrc", ".netrc",
  "id_rsa", "id_ed25519", "credentials.json", "secrets.json", "config.json.bak",
  "service-account", "firebase-adminsdk", "google-services.json",
  // CGI / PHP RCE
  "cgi-bin", "php-cgi", "php.cgi", "phpinfo",
  "vendor/phpunit", "eval-stdin", "pearcmd",
  "allow_url_include", "auto_prepend_file", "php://input",
  "base64_decode", "shell_exec", "passthru", "system(",
  // App servers / frameworks
  "actuator", "manager/html", "/solr", "struts",
  "laravel", "telescope", "horizon", "/_debugbar",
  "server-status", "server-info",
  // Shells / dumps
  "shell.php", "c99.php", "r57.php", "webshell", "wso.php",
  "backup.sql", "dump.sql", "database.sql", ".sql.gz",
  "web.config", "crossdomain.xml",
];

/** Paths that must never leak — lock IP on first hit (not after 3 probes). */
const SECRET_FRAGMENTS = [
  "/.env", ".env.", ".env/", "env.production", "env.local", "env.development", "env.staging",
  "/.git", "/.svn", "/.aws", "/.ssh", "id_rsa", "id_ed25519",
  "credentials.json", "secrets.json", "service-account", "firebase-adminsdk",
  ".npmrc", ".netrc", "kubeconfig",
];

function isSecretPath(raw) {
  let p = String(raw || "").toLowerCase();
  if (!p) return false;
  try {
    p = decodeURIComponent(p.replace(/\+/g, " "));
  } catch {}
  return SECRET_FRAGMENTS.some((f) => p.includes(f));
}

const probeHits = new Map(); // ip -> count

function isProbePath(raw) {
  let p = String(raw || "").toLowerCase();
  if (!p) return false;
  try {
    p = decodeURIComponent(p.replace(/\+/g, " "));
  } catch {}
  // path traversal
  if (p.includes("..") || p.includes("%2e%2e")) return true;
  // never treat real app routes as probes unless fragment matches
  for (const f of PROBE_FRAGMENTS) {
    if (p.includes(f)) return true;
  }
  // extension traps outside static assets
  if (/\.(php|asp|aspx|jsp|cgi)(\?|$)/i.test(p) && !p.startsWith("/api/")) return true;
  return false;
}

/**
 * Edge probe + weak-UA gate (all methods).
 * Blocks scanner noise: cgi-bin, php-cgi, AT-admin, .env, RCE query tricks…
 */
export function softBotGate(req, res, next) {
  const rawUrl = String(req.originalUrl || req.url || "");
  const pathOnly = String(req.path || "");
  const ip = clientIp(req);
  const ua = clientUa(req);

  if (isIpLocked(ip)) {
    const until = ipLocks.get(ip) || now() + 60_000;
    const retryAfter = Math.max(1, Math.ceil((until - now()) / 1000));
    res.setHeader("Retry-After", String(retryAfter));
    return sendBlocked(req, res, "ip_locked", retryAfter);
  }

  if (isProbePath(rawUrl) || isProbePath(pathOnly)) {
    const n = (probeHits.get(ip) || 0) + 1;
    probeHits.set(ip, n);
    const secret = isSecretPath(rawUrl) || isSecretPath(pathOnly);
    auditLog("probe_blocked", { ip, path: rawUrl.slice(0, 160), n, ua: ua.slice(0, 80), secret: !!secret });
    // Secret paths (.env, .git, keys): lock on FIRST hit — never allow enumeration
    if (secret) {
      const prog = progressiveLockMinutes(ip, 60);
      lockIp(ip, prog.minutes, "secret_probe");
      maybeAlert(
        `secret-probe:${ip}`,
        `🛑 <b>YUKI SECRET PROBE BLOCKED</b>\n` +
          `🌐 IP: <code>${ip}</code>\n` +
          `🔗 Path: <code>${rawUrl.slice(0, 140)}</code>\n` +
          `📊 Probes: <b>${n}</b> · secret path · strike <b>#${prog.strikes}</b>\n` +
          `🛡 IP LOCKED <b>${lockLabel(prog)}</b>\n` +
          `💻 Device: <code>${ua.slice(0, 100) || "empty"}</code>\n` +
          `🕒 ${new Date().toLocaleString("en-GB", { timeZone: "Asia/Phnom_Penh" })} UTC+7`
      );
      return res.status(404).end();
    }
    if (n >= 3) {
      const prog = progressiveLockMinutes(ip, 30);
      lockIp(ip, prog.minutes, "probe_scan");
      maybeAlert(
        `probe-flood:${ip}`,
        `🛑 <b>YUKI ATTACK ATTEMPT BLOCKED</b>\n` +
          `🌐 IP: <code>${ip}</code>\n` +
          `🔗 Path: <code>${rawUrl.slice(0, 140)}</code>\n` +
          `📊 Probes from IP: <b>${n}</b> · strike <b>#${prog.strikes}</b>\n` +
          `🛡 IP LOCKED <b>${lockLabel(prog)}</b>\n` +
          `💻 Device: <code>${ua.slice(0, 100) || "empty"}</code>\n` +
          `🕒 ${new Date().toLocaleString("en-GB", { timeZone: "Asia/Phnom_Penh" })} UTC+7`
      );
    } else {
      maybeAlert(
        `probe:${ip}:${rawUrl.slice(0, 32)}`,
        `⚠️ <b>YUKI PROBE BLOCKED</b>\n` +
          `🌐 IP: <code>${ip}</code>\n` +
          `🔗 <code>${rawUrl.slice(0, 140)}</code>\n` +
          `💻 UA: <code>${ua.slice(0, 80) || "empty"}</code>`
      );
    }
    return res.status(404).end();
  }

  if (pathOnly.startsWith("/api/webhook/")) return next();

  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
    if (!ua || ua.length < 8) {
      const r = rateLimit(`no_ua:${ip}`, { limit: 10, windowMs: 60_000 });
      if (!r.ok) {
        lockIp(ip, 10, "no_ua");
        return res.status(429).json({ error: "rate_limited", retryAfter: r.retryAfter });
      }
    }
  }
  next();
}

/** Standard browser security headers */
export function securityHeaders(isProd = false) {
  return (_req, res, next) => {
    res.removeHeader("X-Powered-By");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-site");
    if (isProd) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    }
    res.setHeader(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
        "object-src 'none'",
        "img-src 'self' data: https: blob:",
        "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com data:",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://telegram.org https://oauth.telegram.org https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
        "frame-src 'self' https://oauth.telegram.org https://telegram.org https://www.youtube.com https://www.youtube-nocookie.com",
        "media-src 'self' https: blob:",
        "connect-src 'self' https://telegram.org https://oauth.telegram.org",
        "form-action 'self' https://oauth.telegram.org",
      ].join("; "),
    );
    next();
  };
}

const MAX_FAILS = 5;
const LOCK_MS = 20 * 60 * 1000;

export function checkLoginAllowed(ip) {
  const row = loginFails.get(ip);
  if (!row) return { ok: true };
  if (row.lockUntil && now() < row.lockUntil) {
    return { ok: false, retryAfter: Math.ceil((row.lockUntil - now()) / 1000) };
  }
  return { ok: true };
}

export function recordLoginFail(ip) {
  const row = loginFails.get(ip) || { n: 0, lockUntil: 0 };
  row.n += 1;
  if (row.n >= MAX_FAILS) {
    row.lockUntil = now() + LOCK_MS;
    row.n = 0;
  }
  loginFails.set(ip, row);
  return row;
}

export function clearLoginFails(ip) {
  loginFails.delete(ip);
}

/** Prune maps occasionally */
setInterval(() => {
  const t = now();
  for (const [k, b] of buckets) {
    if (t >= b.resetAt) buckets.delete(k);
  }
  for (const [k, row] of loginFails) {
    if (row.lockUntil && t >= row.lockUntil && row.n === 0) loginFails.delete(k);
  }
  for (const [k, arr] of recentHits) {
    const next = (arr || []).filter((x) => t - x < 10_000);
    if (!next.length) recentHits.delete(k);
    else recentHits.set(k, next);
  }
  for (const [k, until] of ipLocks) {
    if (t >= until) ipLocks.delete(k);
  }
  // decay probe counters every prune cycle
  for (const [k, n] of probeHits) {
    if (n <= 1) probeHits.delete(k);
    else probeHits.set(k, Math.max(0, n - 1));
  }
  // drop strike records idle > 14 days
  for (const [k, row] of lockStrikes) {
    if (!row?.lastAt || now() - row.lastAt > 14 * 24 * 60 * 60 * 1000) lockStrikes.delete(k);
  }
}, 5 * 60_000).unref?.();

/**
 * Never trust the browser to say "I paid".
 * Only ABA PayWay checkPayment (or admin) may advance pending → paid.
 */
export function assertPaymentProviderPaid(pay) {
  return !!(pay && pay.paid === true);
}

const __secDir = path.dirname(fileURLToPath(import.meta.url));
const LOG_DIR = process.env.DATA_DIR || path.join(__secDir, "..", "data");
const LOG_FILE = path.join(LOG_DIR, "security.log");

/** Append structured security/audit log line */
export function auditLog(event, detail = {}) {
  try {
    if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      event,
      ...detail,
    });
    fs.appendFileSync(LOG_FILE, line + "\n");
  } catch (e) {
    console.error("[audit]", e.message);
  }
}

export function readAuditLog(limit = 200) {
  try {
    if (!fs.existsSync(LOG_FILE)) return [];
    const lines = fs.readFileSync(LOG_FILE, "utf8").trim().split("\n").filter(Boolean);
    return lines.slice(-limit).map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return { raw: l };
      }
    });
  } catch {
    return [];
  }
}



/** Base32 TOTP (RFC 6238) — admin 2FA */
export function totpCode(secretB32, step = 30, digits = 6) {
  const secret = String(secretB32 || "").replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  if (secret.length < 8) return null;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret) {
    const v = alphabet.indexOf(ch);
    if (v < 0) continue;
    bits += v.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  if (!bytes.length) return null;
  const key = Buffer.from(bytes);
  const counter = Math.floor(Date.now() / 1000 / step);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  buf.writeUInt32BE(counter & 0xffffffff, 4);
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const off = hmac[hmac.length - 1] & 0xf;
  const code =
    ((hmac[off] & 0x7f) << 24) |
    ((hmac[off + 1] & 0xff) << 16) |
    ((hmac[off + 2] & 0xff) << 8) |
    (hmac[off + 3] & 0xff);
  return String(code % 10 ** digits).padStart(digits, "0");
}

/** Accept current ±1 window */
export function verifyAdminTotp(secretB32, code) {
  const c = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(c)) return false;
  const cur = totpCode(secretB32);
  if (!cur) return false;
  if (c === cur) return true;
  // previous/next step
  const secret = String(secretB32 || "").replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of secret) {
    const v = alphabet.indexOf(ch);
    if (v < 0) continue;
    bits += v.toString(2).padStart(5, "0");
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  const key = Buffer.from(bytes);
  for (const delta of [-1, 1]) {
    const counter = Math.floor(Date.now() / 1000 / 30) + delta;
    const buf = Buffer.alloc(8);
    buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
    buf.writeUInt32BE(counter & 0xffffffff, 4);
    const hmac = crypto.createHmac("sha1", key).update(buf).digest();
    const off = hmac[hmac.length - 1] & 0xf;
    const n =
      ((hmac[off] & 0x7f) << 24) |
      ((hmac[off + 1] & 0xff) << 16) |
      ((hmac[off + 2] & 0xff) << 8) |
      (hmac[off + 3] & 0xff);
    if (c === String(n % 1e6).padStart(6, "0")) return true;
  }
  return false;
}

export function adminTotpEnabled() {
  const s = String(process.env.ADMIN_TOTP_SECRET || "").trim().replace(/\s+/g, "");
  return s.length >= 16;
}

export function adminTotpSecret() {
  return String(process.env.ADMIN_TOTP_SECRET || "").trim().replace(/\s+/g, "");
}


/* ---- Persist IP locks + strikes so a restart during an attack does not free the attacker ---- */
const LOCK_FILE = path.join(LOG_DIR, "ip-locks.json");
let persistTimer = null;
function persistLocks() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
      const t = now();
      const locks = {};
      for (const [ip, until] of ipLocks) if (until > t) locks[ip] = until;
      const strikes = {};
      for (const [ip, row] of lockStrikes) strikes[ip] = row; // kept forever (2nd offence = permanent ban)
      fs.writeFileSync(LOCK_FILE, JSON.stringify({ locks, strikes }));
    } catch (e) {
      console.warn("[ip-locks] save failed:", e.message);
    }
  }, 500);
}
(function loadLocks() {
  try {
    if (!fs.existsSync(LOCK_FILE)) return;
    const j = JSON.parse(fs.readFileSync(LOCK_FILE, "utf8"));
    const t = Date.now();
    for (const [ip, until] of Object.entries(j.locks || {})) if (Number(until) > t) ipLocks.set(ip, Number(until));
    for (const [ip, row] of Object.entries(j.strikes || {})) lockStrikes.set(ip, row);
    // Owner escape hatch: UNLOCK_IPS_ON_BOOT="*" (all) or "1.2.3.4,5.6.7.8" clears saved locks + strikes. Remove the ENV after use.
    const un = String(process.env.UNLOCK_IPS_ON_BOOT || "").trim();
    if (un) {
      const list = un === "*" ? null : un.split(",").map((x) => x.trim()).filter(Boolean);
      for (const ip of [...ipLocks.keys()]) if (!list || list.includes(ip)) ipLocks.delete(ip);
      for (const ip of [...lockStrikes.keys()]) if (!list || list.includes(ip)) lockStrikes.delete(ip);
      persistLocks();
      console.log(`[ip-locks] UNLOCK_IPS_ON_BOOT applied (${list ? list.join(",") : "all"})`);
    }
    console.log(`[ip-locks] restored ${ipLocks.size} locked IPs`);
  } catch (e) {
    console.warn("[ip-locks] load failed:", e.message);
  }
})();
