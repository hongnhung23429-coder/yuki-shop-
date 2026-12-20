# Yuki Store — KHQR flow (RielPay)

Customer picks pack → `POST /api/checkout/create` → `rielPay.createPayment()` (`POST /v1/payments`, Bearer `RIELPAY_API_KEY`)
→ QR + payment id → page polls `GET /api/checkout/:id/status` → `rielPay.checkPayment()` (`GET /v1/payments/:id`)
→ paid → order fulfilled. Webhook (optional): `POST /api/webhook/rielpay` (body never trusted; the server re-checks with RielPay).

Env (or Admin → Settings → Supplier API): `RIELPAY_API_KEY` (live key), `RIELPAY_WEBHOOK_SECRET` (optional),
`RIELPAY_BASE_URL` (default https://rielpays.com), `PUBLIC_BASE_URL`, `KAIROZEN_UID`, `KAIROZEN_API_KEY`.
