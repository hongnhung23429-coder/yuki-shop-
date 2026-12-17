# Cloudflare checklist — Yuki Store

Goal: stop floods **before** Render. App rate-limit is a backup.

## 1. DNS
- [ ] Domain on Cloudflare
- [ ] `www` + apex **Proxied** (orange cloud)
- [ ] SSL/TLS mode **Full (strict)**

## 2. Security basics
- [ ] Security → Settings → **Security Level: Medium** (or High under attack)
- [ ] Bot Fight Mode **On** (Free) or Super Bot Fight (Pro+)
- [ ] Browser Integrity Check **On**

## 3. Rate limiting (WAF / Rate rules)
Create rule for your zone:

| Field | Value |
|-------|--------|
| Path | `starts with /api/` |
| Characteristics | IP |
| Rate | 100 requests / 10 seconds |
| Action | Block 1 minute |

Optional second rule:
- Path contains `wp-admin` OR `cgi-bin` OR `.env` → **Block**

## 4. WAF custom rules (examples)
- Block known bad ASNs only if you understand false positives
- Challenge empty User-Agent on `/api/*` (careful with webhooks — exclude `/api/webhook/`)

## 5. Caching
- Do **not** cache `/api/*`
- Cache static `/assets/*`, `/icons/*`, `/html/*` if useful

## 6. After enable
1. Purge cache once
2. Test site + Telegram login + admin login
3. Run light self-test — expect 429 from Cloudflare **or** app

## 7. Render env (app layer still required)
```
ADMIN_PASSWORD=...strong...
ADMIN_PATH=pp-console-xxxx
ADMIN_TOTP_SECRET=...base32 from authenticator app...
TELEGRAM_BOT_TOKEN=...
TELEGRAM_CHANNEL_ID=...
TRUST_PROXY=2
```
`TRUST_PROXY=2` when Cloudflare + Render (so real client IP is used for locks).
