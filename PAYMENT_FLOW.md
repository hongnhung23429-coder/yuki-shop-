# Yuki Store — KHQR flow (khqrpay.site)

Customer picks pack → `POST /api/checkout` → `khqrpay.createPayment()` (`POST /api/v1/aba/create`, Bearer `KQP_API_KEY`)
→ QR + payment id → page polls `GET /api/checkout/:id/status` → `khqrpay.checkPayment()` (`GET /api/v1/payment?id=`)
→ paid (amount verified) → `fulfillTopup` → Kairozen Store `POST /v1/orders` (reference = order id) → delivered.

Env: `KQP_API_KEY`, `KQP_RAIL`, `PUBLIC_BASE_URL`, `KAIROZEN_UID`, `KAIROZEN_API_KEY`.
Diagnose: `GET <admin>/api/admin/rielpay-test` (route name kept) runs a 0.05 test payment.
