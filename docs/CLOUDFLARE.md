# Cloudflare in front of Render (DDoS protection)

1. Add `your-domain.com` to Cloudflare, switch nameservers, enable the orange-cloud proxy on `@` and `www`.
2. SSL/TLS mode: **Full (strict)**.
3. Security: enable Bot Fight Mode; add a WAF Rate Limiting rule on `/` (e.g. 100 req / 10 s per IP -> Managed Challenge). Use **Under Attack Mode** while attacked.
4. Rules > Transform Rules > Modify Request Header: set `X-Origin-Secret` = a long random value (static) for the zone.
5. Render env: `CF_ORIGIN_SECRET` = the same value, `TRUST_PROXY=2`. Redeploy.
   - Direct hits to `*.onrender.com` now get 403. `/api/health` and `/api/webhook/*` stay open.
6. Test: `https://YOUR-DOMAIN/` works; the onrender URL returns 403.
   If the site shows 403 for everyone, the header rule is missing: remove `CF_ORIGIN_SECRET` to disable the lock.
Never commit the secret value.
