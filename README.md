# Yuki Store

Full storefront + admin, forked from the Porpor Topup codebase (React + Express) and re-skinned
(violet / sakura palette, Yuki branding) with two integrations swapped in:

| Part | Provider |
|---|---|
| **Payments (KHQR)** | **khqrpay.site** — `server/khqrpay.js` (drop-in for the old RielPay module: same interface) |
| **Game top-up supplier** | **Kairozen Store reseller API** — `server/foxTopup.js` (transport rewritten; id/`fox` provider name kept so the storefront, admin selection and fulfilment code keep working) |

Other suppliers from the original code (Khmer TopUp, Anajak, Bay2Game) stay in the code but are inactive unless you set their keys.

## ENV (Render → Environment; never commit keys)
`KQP_API_KEY` (required) · `KQP_RAIL=aba|bakong` · `KQP_WEBHOOK_SECRET` (optional) · `PUBLIC_BASE_URL`
`KAIROZEN_UID` + `KAIROZEN_API_KEY` · `ADMIN_PASSWORD` · `ADMIN_PATH` · `DATA_DIR=/var/data` · `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`
Webhook (optional): `POST /api/webhook/khqrpay` — the body is never trusted; the server re-checks the payment with khqrpay.site.

## Run
`npm install && npm run build && npm start` (Render does this via `render-build.sh`).

## Admin
Path is `ADMIN_PATH` (default shown in `server/index.js`). Services → **Kairozen Store**: pull games, enable, set markup %.
Banners live in Admin → Settings/Services (original porpor banner manager).

## Notes
- Telegram bot username defaults to `YukiStoreBot` and the reseller contact to `@smos_sne1` — change them in Admin → Settings.
- Replace `YOUR-DOMAIN` placeholders when you have a domain.
- The original author's branding (logo/banner) was replaced; `public/images/yuki-logo.png` is the new mark.

## Storefront allow-list (TikTok Khmer only)

By default only the `tiktok-khmer` service is sold. All other local services (Roblox) and every supplier game
(Kairozen, Khmer, Fox, Bay2Game, Anajak) are hidden from Home, the admin lists and checkout, and suppliers are not queried.
Set the ENV `STOREFRONT_ONLY` to change this: `tiktok-khmer,robux-send` (several ids) or `*` (show everything).

## Supplier API keys in Admin

Admin -> Settings -> **Supplier API** lets you paste the keys for khqrpay.site, Kairozen Store, Khmer TopUp and Bay2Game
(Anajak has its own card). Keys are stored server-side only, masked in every API response and removed from backups.
ENV on the host always takes priority over the Admin value (`KQP_API_KEY`, `KAIROZEN_UID`, `KAIROZEN_API_KEY`,
`KHMER_TOPUP_API_KEY`, `BAY2GAME_API_KEY`). "Test key" reads the account balance only (no order is placed).
Note: the data folder (`DATA_DIR`) holds these keys in plain JSON, so keep it on a private persistent disk.

## Site domain in Admin

Admin -> Settings -> Supplier API -> **Domain** (`siteDomain`) sets the public URL used for the khqrpay webhook, ABA open-links
and the Anajak callback. Priority: ENV `PUBLIC_BASE_URL` / `PUBLIC_SITE_URL` / `SITE_URL` > Admin domain > host URL.
This does not attach the domain to your host: add the DNS record (Namecheap) and the custom domain at the host as well.

**Check domain**: the "ពិនិត្យ domain" button in Admin resolves the domain's DNS and calls `https://<domain>/api/health`;
if the returned `boot` id equals this server's, the domain really reaches this server.

## Kairozen Store API (Services → Kairozen Store)

Default URL: `https://kairozen-store-nocb.onrender.com` (the app appends `/v1`).
Fill **URL / UID / API Key** in Admin → Services → Kairozen Store (card "API Kairozen Store"), or in Settings → Supplier API.
ENV `KAIROZEN_BASE_URL`, `KAIROZEN_UID`, `KAIROZEN_API_KEY` override the admin values. Never commit keys.

## IP lock (`ip_locked`)
Locks are saved to disk. Owner tools (Render ENV): `UNLOCK_IPS_ON_BOOT=*` (or a comma list of IPs) clears saved locks at the next start — remove it afterwards; `TRUSTED_IPS=<your ip>` is never locked.
