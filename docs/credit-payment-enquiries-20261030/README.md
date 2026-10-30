# Credits, payment recovery and enquiry conversations - 30 October 2026

## Live release

Deployed to **https://vilha.in**: Worker `34ed2d78-06c5-4524-aaff-2f45ed360775`, Pages `d6a302e2`, entry `/assets/index-CGCBprtR.js`; source commit `05a9e93`. Staging Worker `c09f76a4-7944-4f22-82ca-13cd49072dc2`. Migration 0025 applied in both environments. The live entry bundle matches the validated local build byte for byte. Public health/config and unauthenticated rejection of the new protected endpoints pass. See `production-release.json`, `live-api.json` and `live-browser.json` for observations and limitations.

Encrypted database recovery and source-bundle backups were verified outside the repository; source was pushed to the existing private GitHub repository. Baseline and after-rollout counts are recorded without customer details. Users (11), properties (31), photos (82), unlocks (7), enquiries (2) and remaining credits (33) matched; payment records increased from 39 to 41 during the live interval. No real orders were created by tests and no records were reset to force equality. Foreign-key checks pass; no existing enquiries/replies were deleted by the rollout.

## Scope and implementation

- `apps/web/src/AuthContext.tsx`: the account balance is read from `/v1/me/access`; visible tabs refresh every 25 seconds, on focus/visibility return, at package expiry, and after purchases/unlocks. Manual refresh is available. In-flight balance reads are deduplicated and account-switch responses are ignored. An unavailable balance is not represented as zero.
- `components/CreditBalance.tsx`, `pages/Dashboard.tsx`: remove repetitive credit-rule copy and stale dashboard copies of the balance. Account credit totals include administrative adjustments. Package remaining credits and validity come from server credit lots and purchased snapshots, not the current catalogue. No existing credits or pack entitlements were reset.
- `lib/hooks.ts`, `pages/Plans.tsx`: refresh public settings/catalogue on focus and every 30 seconds while visible. Customer credit-pack counts and duration use structured plan fields instead of potentially stale description text. My plan uses actual active pack names rather than a hardcoded Free account label. No assumed initial four-credit allowance and no invented ?Most popular? badge. Initial-credit settings apply to new accounts, not retroactively to all existing balances.
- `pages/Plans.tsx`: replace twenty sequential payment polls with one bounded verification per action; retain the check button after checkout errors/closure and reload. Only order ID/type metadata is optionally stored locally, keyed by Firebase UID; no credentials or payment-session tokens are cached. `/v1/me/payment-orders` restores unresolved purchases from the authenticated account, including when local storage is unavailable. Error during order creation triggers order recovery. Closing the modal, including an empty SDK result, grants no credits and is not treated as proof of failure. Users can buy a pack again without waiting for an unfinished checkout.
- `apps/api/src/lib/cashfree.ts`: interactive reconciliation shares a 7.5-second provider deadline across order and payment reads; scheduled reconciliation retains its existing bound. Frontend checks time out after 12 seconds. Order amount/currency/identity checks, signature validation, idempotent capture and server-only activation are preserved.
- `components/PaymentMethodsCheck.tsx`, `pages/Admin.tsx`, `/v1/payments/:orderId/methods`: signed-in purchasers and authorized admins can query Cashfree eligibility using the recorded amount and actual device/OS/browser headers. Response is reduced to method names/eligibility; secrets and provider customer details are never returned. Query is rate limited, read-only at Cashfree, and never creates an order or payment.
- `migrations/0025_enquiry_replies.sql`, `apps/api/src/lib/enquiries.ts`: reply records, stable 50-message pagination, participant authorization on every read/write, verified-email/rate guards on replies, UUID retry deduplication and database triggers for participant/status consistency. Owners reply from Dashboard > Enquiries > received > View conversation / Reply; buyers reply in sent conversations. Enquiries can continue after the property is archived or previously purchased access changes; starting an enquiry still requires existing property access checks.
- Either participant can permanently delete the conversation. The parent is removed from `enquiries`; `ON DELETE CASCADE` removes its `enquiry_replies`. The other account loses access too. No credits are changed. Unrelated users/admins cannot use these participant routes to read, reply to or delete a conversation. Existing listing deletion cascades remain compatible. Confirmation UI now displays failures and supports retry instead of an unhandled rejection.

## Cashfree desktop UPI: external acceptance still required

The existing order request and hosted SDK checkout impose **no payment-method whitelist**. Mobile intent and desktop QR are distinct flows. The eligibility diagnostic does not activate an account capability or guarantee the exact hosted UI. No live merchant diagnostic/authenticated checkout was performed without client credentials. If desktop QR is missing, use Admin > Payments > Cashfree > Check available payment methods on an existing order from the laptop, then ask Cashfree to verify desktop UPI dynamic QR eligibility/enablement for the merchant and order amount. Include order reference, browser, screenshot and the diagnostic result; never send secret keys. Do not create dummy successful payments, spoof a mobile device, or replace server verification with a browser callback.

Primary references checked 30 October 2026:
- https://www.cashfree.com/docs/api-reference/payments/latest/eligibility/get-eligible-payment-methods (queries.amount, device/OS/browser/rendering headers)
- https://www.cashfree.com/upi-payment-gateway/ (UPI intent and dynamic QR flows)

## Validation

- Full API suite: **168 passed, one optional real Firebase identity test skipped**, 11 files. Includes 11 new cases for enquiry participation/retries/deletion/pagination and payment recovery/eligibility/device headers/failure isolation.
- Type checks and production frontend build/API dry-run passed. One frontend missing icon import was caught during development and corrected before a passing rebuild.
- Mobile 375px / laptop 1440px browser fixtures: `checkout/report.txt` (six scenarios, including balance refresh, purchase/unlock, provider return URL and closure/reload recovery), `enquiries/report.txt` (four scenarios, both roles at both widths; deletion failure/retry also exercised).
- Because AuthContext/shared dialogs changed, the existing security browser suite was repeated: **13 checks passed**, covering email refresh/logout drafts, admin MFA/enrollment/reauthentication, review revisions and decoding protected photo formats. Evidence: `security-browser/report.txt`.
- All browser Firebase/payment/enquiry traffic is synthetic. Database cascade, IDOR and unchanged credit balances are checked with isolated SQLite databases loaded from every migration. No real charge, message, refund, user deletion or credit adjustment was performed.
- Fresh encrypted production export, original counts/fingerprints, integrity/FK checks, portable BLOB restore and simulated-loss recovery all passed. Backup and key are stored separately outside the repository.

## Deployment / rollback

Deployment metadata and read-only live checks are recorded in `production-release.json`. Migration 0025 only adds the reply table/index/triggers; it does not rewrite existing enquiries, property data, purchases or balances. Deploy schema before Worker, then frontend. Roll back Worker/Pages to the versions in the preceding security release if needed; leave the additive table intact to preserve new replies. Never drop new conversations during a code rollback. Restoring an entire production backup requires a separate recovery decision and would discard newer user writes.

## Acceptance still pending

Client-operated genuine paid checkout -> captured server record -> expected credits, desktop QR availability, and authenticated multi-device acceptance. Merchant key rotation evidence and the off-device database-backup token remain open security/account setup tasks from the earlier audit; this feature release does not close them.
