# Cashfree integration — 21 October 2026

## Current production status — 28 October 2026

The merchant has reconfirmed Cashfree approval. Production checkout is enabled in production mode. Both Cashfree bindings are Cloudflare Secrets; the secret key was converted from a plain variable without changing its value. Scheduled reconciliation checked six existing orders with no provider errors. No successful Cashfree payment has yet been evidenced, and the old key still requires merchant-side rotation. The disabled-state paragraphs below are historical implementation notes. See [the production launch report](launch-20261028/README.md) for current verification and remaining external steps.

Implemented hosted Cashfree v3 checkout, server-side order creation (API 2026-01-01), authenticated server reconciliation and exact-raw-body HMAC webhook verification. Browser success never grants credits. Saved real Indian mobile numbers are required before ordering; missing numbers are collected and saved through the existing profile API.

Order price, credits and validity are frozen from the active server-side catalogue. Each payment grants one subscription and credit lot transactionally. Users may buy another pack while a previous pack remains active. Duplicate and concurrent notifications cannot add credits twice. Failed/dropped attempts do not prevent a later successful attempt. Refunds are deduplicated per refund reference and matched to the captured payment attempt; a full refund revokes the associated unused credit lot without deleting existing property-unlock history.

Migration 0021 adds provider-neutral references and refund tracking without rebuilding payments or changing property, photo, unlock or balance data. Historical Razorpay processing remains. The old required razorpay_order_id column receives a cashfree: compatibility marker on new Cashfree rows only; the real provider references are stored separately and displayed in admin/member payment history.

Checkout remains disabled in all environments. Production requires CASHFREE_MODE=production and cannot run sandbox checkout. Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY as Worker Secrets, never TOML vars or frontend variables. An existing dashboard plain-text credential was retained during deployment at the user's request; replace it with a regenerated Secret binding. No credential value is included in this document.

## Merchant dashboard setup

1. Payment Gateway, Production: Developers > Whitelisting > Add New > Website URL. Submit https://vilha.in and confirm approval. Add https://www.vilha.in if serving checkout there.
2. Developers > Webhooks > Add Webhook Endpoint. URL: https://vilha-api-production.vilha-in-official.workers.dev/v1/payments/cashfree/webhook. Choose 2026-01-01 if offered. Select Success Payment and Refund; Failed Payment and User Dropped Payment are also safely ignored without activating credits.
3. The endpoint accepts correctly signed dashboard WEBHOOK connectivity probes without creating records or credits. Unsigned/forged probes are rejected.
4. Before enabling customer purchases, validate the real credentials, provider domain approval, signed webhook delivery and a payment through the actual provider. Fixture tests do not replace these merchant-side checks. No real charge was made during implementation testing.

Official references: https://www.cashfree.com/docs/api-reference/authentication, https://www.cashfree.com/docs/payments/online/go-live/whitelist, https://www.cashfree.com/docs/payments/online/webhooks/configure, https://www.cashfree.com/docs/payments/online/web/redirect.

## Verification

Full npm run check passed with 112 API tests, one unrelated opt-in integration skipped, type checks and web/Worker builds. A subsequent signed-dashboard-test fix passed all 17 targeted Cashfree tests. Six fixture browser scenarios at 375/1440px cover saved/missing phone, verified payment activation, credit refresh/property unlock, cancelled checkout and return URL reconciliation without a new order. Evidence: docs/qa-cashfree-checkout/report.txt. The existing regression script was updated to assert the new server-checking message instead of claiming an unverified payment was received.

Production pre-migration recovery bookmark: 00000165-00000000-0000510b-7fd5d0a2f4553825663d1e2f91e4a1ea. Before/after migration counts match: 31 properties, 82 photos, 22 payments, 7 property unlocks and 33 remaining credits. All 22 historical payment order references were backfilled correctly. Admin configuration remains initial credits 1 and FREE properties 1.

## Production activation update

Production checkout was enabled after the merchant confirmed domain approval and showed the saved 2026-01-01 success/failed/user-dropped webhook configuration. Worker 6e8b05fd-2dd6-48d0-874f-fcfdcd4f1a3b; public config verified paymentsEnabled=true in production. The earlier disabled-state notes describe the initial deployment. Staging/development remain disabled. Real provider credentials and charge/credit delivery are not yet proven by a real purchase. Refund subscription was not available in the merchant event selector. See the latest DEPLOYMENT.md entry.
