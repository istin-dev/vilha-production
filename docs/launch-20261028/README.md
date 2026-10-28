# Production launch update — 28 October 2026

This update removes demonstration inventory from the public marketplace and aligns the website with the merchant's confirmed Cashfree approval. The Demo navigation remains as a beginner help feature; its isolated example screenshots are not marketplace offers.

## Inventory and recovery

The 30 reserved `sample-*` properties were archived using `scripts/sample-data/remove-samples.sql`. The other published property was preserved. No sample was relabelled as a genuine offer. Existing accounts, photos, favourites, enquiries, payment records, credit lots and unlock ledgers were not deleted. Archived details and photos are no longer publicly accessible. The retirement script writes one audit record per listing and is safe to repeat.

Before retirement, a fresh encrypted production export was verified by restoring all 26 tables, checking foreign keys and rehearsing photo recovery. The retirement was tested against that isolated restore: the non-sample property and every other table except the intended audit records were unchanged. Production counts after retirement: 11 accounts, 31 retained properties (30 archived samples, one other published property), 82 photos, 28 payments, seven unlocks and 33 remaining credits. The backup and recovery key remain outside Git in the existing private backup locations.

## Payments and public content

- Cashfree approval is confirmed by the merchant in this session. Production configuration independently confirms Cashfree, production mode and enabled checkout; staging remains disabled.
- Terms, refund and service-delivery pages no longer say onboarding is pending or purchases unavailable. About no longer describes sample inventory as part of the live catalogue. The same updated policy content is included in the static HTML served to non-JavaScript readers.
- Both Cashfree credential bindings are now Cloudflare Secrets. The previously readable secret-key variable was converted atomically while inheriting all other bindings. The existing key value was preserved, never printed or written into source, and not rotated.
- Live scheduled reconciliation successfully checked six existing Cashfree orders with no provider errors. Evidence: `payment-live.json`. At verification, all six Cashfree orders were CREATED; no captured Cashfree payment was evidenced. This verifies credential/API connectivity, not a successful customer payment or delivery of paid credits.

## Engineering changes

- Migration 0023 enforces free-listing capacity and paid allowance consumption in the same property-insert transaction. Competing requests cannot use the same final slot or allowance twice. Existing balances and allowances are unchanged by the migration. Deploy the matching API with this migration; an older API also increments allowances and must not be used unchanged with the new triggers.
- Search uses literal substring matching, avoiding D1's LIKE/GLOB pattern-byte limit for long Unicode locality names. Wildcard characters are literal search input.
- Search, comparisons, saved properties and unlocked lists fetch published photos in batches. A full signed-in 24-property result set is tested within 15 prepared queries while retaining locked-photo and description restrictions.
- Unsafe legacy plan/settings mutation endpoints return 410 after the existing authentication/role checks. The current admin console continues using validated management routes.
- Malformed JSON is reported as a client error. Unexpected server logs include request ID, path and error type, excluding raw exception messages.
- Signing out removes local property drafts containing private addresses.
- Updated Wrangler, Vitest and Zod, removed the unused Workers test-pool dependency, and corrected the Workers type import to support the actual installed package. The dependency audit reports zero known vulnerabilities at verification; see `dependency-audit.json`.
- Added a Node 24 quality workflow for clean installation, dependency auditing, API tests and builds. GitHub execution requires the private source repository; a workflow file alone is not a verified remote run.

## Verification

`npm run check` passed: frontend/API type checks, 131 API tests, one intentionally opt-in real identity test skipped, production frontend build and Worker dry run. All three backup-library tests passed. Browser fixture checks passed on 375px and 1440px: six Cashfree checkout scenarios, two complete house/land listing scenarios and four expired-payment/admin safety scenarios. Reports and screenshots are in the adjacent subdirectories. Fixtures did not create real accounts, orders or listings.

The existing Demo guides retain their six-flow responsive verification and live checks in `../qa-demo/`. Source credential scan found no credential patterns. Live release evidence and deployment IDs are recorded in `../DEPLOYMENT.md` and the release smoke report.

## Remaining external launch checks and limits

1. Complete one client-operated real Cashfree purchase and supply its order/payment reference. Verify captured status, signed success delivery, exactly one credit grant and a real property unlock. No charge or refund was initiated on the client's behalf. Approval and provider connectivity do not prove this full journey. Confirm refund-event delivery and available payment methods in the merchant dashboard.
2. Rotate the historically exposed Cashfree key in the merchant account and install the replacement as a Cloudflare Secret. Secret storage is fixed; it does not revoke an old exposed value. No merchant-dashboard access or replacement key was supplied.
3. The client subsequently requested a new repository under `istin-dev`. The private repository https://github.com/istin-dev/vilha-production was created and the reviewed source was pushed. Source-backup secrets and daily scheduling are configured. Per the client's instruction, D1 backup setup is deferred: `DATABASE_BACKUPS_ENABLED=false` remains until a dedicated `CLOUDFLARE_API_TOKEN` is provided and an export/recovery run succeeds. See [GitHub setup](../github-setup-20261028/README.md). Local encrypted database exports are not off-device database backups.

The client explicitly clarified that production payment records and credit balances must not be modified during verification, and that no real Cashfree payment should be assumed completed. Source review and fixture tests cover raw-body signatures, amount/currency/reference validation, server-only confirmation, concurrent duplicate delivery, frozen purchase terms, refunds, deleted/revoked accounts and exactly-once activation. Production checks remain read-only; no manual reconciliation, order, refund or balance mutation is used as a verification shortcut.

This release is not an assertion that every historical audit finding is resolved. Email-verification/admin-MFA adoption, raw-upload EXIF/GPS sanitization, contact-IP pseudonymization/retention, separate development identities, alert ownership and the remaining items in `../../project-documentation/PENDING_TASKS.md` still need their own acceptance and implementation. R2 is optional future storage work; current D1 photos have tested encrypted recovery and storage ceilings.
