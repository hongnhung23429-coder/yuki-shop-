# Yuki Store — Security & DDoS flow

## Defense layers (request order)

```
Internet
   │
   ▼
[0] Cloudflare (edge) — Proxied, Bot Fight, WAF, Rate Limit, Under Attack Mode
   │
   ▼
[1] securityHeaders — CSP, HSTS, no X-Powered-By
   │
   ▼
[2] softBotGate — block scanners (.env, .git, wp-admin, shells)
   │                 secret path → lock on 1st hit (progressive, up to 72h)
   ▼
[3] concurrencyGuard — max ~30 concurrent req/IP
   │                    extreme → progressive lock (up to 7d if large)
   ▼
[4] siteShield — all routes: ~180/min + burst 40/5s
   │              flood → progressive lock (2h–3d / large 6h–7d)
   ▼
[5] body parse + CSRF
   │
   ▼
[6] globalApiShield — /api only: ~100/min + burst 20/5s (stricter)
   │                   large DDoS → longer progressive ban
   ▼
[7] limit("api") + per-route limits (login, checkout, pay)
   │
   ▼
App handlers
```

## Progressive lock (same IP again → longer)

| Event | Base | Cap |
|-------|------|-----|
| Secret probe (.env, .git, keys) | 60 min | 72 h |
| Probe flood (3+ scanner hits) | 30 min | 72 h |
| Site / API flood | 2 h | 3 d |
| **Large DDoS** (>8× burst or extreme concurrency) | **6 h** | **7 d** |

Each repeat strike doubles duration until cap. Quiet 7 days → strike reset.

## Admin API

- `GET /api/admin/security/status` — locked IPs, counters, flow summary
- `GET /api/admin/security/locked` — list bans + remaining time
- `POST /api/admin/security/unlock-ip` — `{ "ip": "…" }`
- `POST /api/admin/security/test-ddos` — send test alert to Telegram
- `GET /api/admin/audit-log` — security.log events

## Edge (required for big DDoS)

App limits are **per instance in memory**. Large volumetric DDoS must be stopped at Cloudflare:

1. Orange-cloud proxy for the domain  
2. Bot Fight Mode ON  
3. Rate limiting rules on `/api/*`  
4. Security Level High; Under Attack only during attacks  
5. Render: `TRUST_PROXY=2` if Cloudflare is in front  

## Rules

- Never commit tokens — Render env only  
- Payment confirmed only via provider API, not client claims  
- Strong `ADMIN_PASSWORD` + private `ADMIN_PATH`  
- Optional `ADMIN_TOTP_SECRET` for admin 2FA  
