# Medium/Low security remediation — 30 October 2026

## Deployment completed - 30 October 2026

The client confirmed TOTP enabled and authorized release. Migration 0024 is applied to staging/production. Worker `c6aa713a-a5db-4619-bad3-a48eb9e0fb80` and Pages `1f4aa4ea` now serve https://vilha.in; staging Worker is `6604a3d9-11ee-44c7-9961-8ac0178adce8`. Read-only live mobile/desktop checks passed and business record counts/balances were preserved. One existing support message was held and its old IP hash cleared. See [deployment checks](production-release.json), [live browser checks](live-browser.json) and [preservation](production-preservation.json). No real authenticated MFA session or payment was exercised; these remain client acceptance. Dedicated automated-backup token/first run and High credential rotation remain pending. The local implementation notes below describe the preparation phase and are retained as history.

Implemented locally against baseline `def2c6511f054e0191119cb55a0945aca2ac5af9`, following the user's approval to fix the Medium/Low findings. No production deployment, data migration, provider configuration, GitHub secret update, real payment or refund was performed. The working changes are not a production release. The original audit evidence remains a historical snapshot.

## Finding disposition

| Finding | Local implementation | Remaining acceptance |
|---|---|---|
| S-02 email trust | Cryptographically verified `email_verified` claim is retained and enforced on owner mutations, property unlocks, enquiries, purchases and owner promotion. Unverified sessions do not receive owner contacts, including on FREE detail responses. `/account-security` supports resend/reload. Public browsing/FREE previews remain available. | Real email delivery/verification acceptance after approved deployment. Multiple genuinely verified identities are still possible; this is not a one-person identity system. Starter balances and plan rules were not reset. |
| S-03 admin authentication | Server checks Firebase second-factor claims across admin capabilities, including privileged public-detail/workspace reads. Sensitive admin writes require auth_time within ten minutes. Only GET `/v1/me` and `/v1/me/access` remain available for setup without MFA. TOTP enrollment, sign-in challenge, invalid-code retry and password/Google reauthentication UI added. Secrets stay in page memory. | **Provider enablement pending.** Client said MFA configuration is unknown. Enable Identity Platform/TOTP, prove real enrollment and recovery before deployment. TOTP is supported by this UI; migrate any existing SMS-only MFA users deliberately. |
| S-04 workspace bypass | Shared listing-restriction/email guard and account/IP mutation limits protect workspace photo category/deletion aliases as well as owner routes. | Approved staging/production rollout. |
| S-05 approval race | Review requires the viewed revision; frontend sends it. State/revision compare-and-update, audit insertion and D1 photo publication execute in a batch. Changed revisions return 409 without publication or approval audit. Unsupported future R2 staging publication fails closed rather than using the former non-atomic copy path. | Real isolated-D1 contention acceptance; current storage is D1. No R2 migration was performed. |
| S-06 late body limits | Streamed JSON requests capped at 65,536 bytes; non-object JSON rejected with 400. Webhooks validate required signature/header shape first and cap actual streamed bytes at 131,072. UTF-8 errors return 400. Raw signed decimal payloads remain unchanged. | Approved edge-runtime acceptance. No production flood or load test. |
| S-07 D1 backups | Workflow's database job is mandatory on main rather than silently skipped by the old repository variable. Missing credentials fail visibly. Source job additionally decrypts and clones its encrypted artifact independently. Existing export/restore/encryption code retained. | **Dedicated token and first database run still pending.** Client confirmed no CLOUDFLARE_API_TOKEN secret yet. No off-device database artifact or alert delivery is claimed. |
| S-08 draft retention | One cleanup helper runs on normal sign-out, rejected sessions, signed-out auth restoration and identity switches. Unrelated storage is preserved and storage exceptions do not block logout. | Local function and actual browser logout verified. |
| S-09 image metadata | Server filters JPEG EXIF/XMP/comments/APP metadata, PNG ancillary metadata and WebP metadata on upload. D1 image responses are filtered too, protecting legacy photos without rewriting stored production BLOBs. Minimal JPEG orientation/required image structure retained; ICC/other identifying metadata discarded. Invalid containers fail closed. | Browser decoder checks passed for five real fixture formats. This is bounded container filtering, not malware scanning, full image decoding, or a guarantee against identifiers visually embedded in pixels. Existing stored BLOBs/backups may still contain their original metadata; responses are protected. Future R2 response paths require a separate review. |
| S-10 JSON null errors | Shared runtime object validation covers protected JSON handlers before they dereference bodies. Null/array/scalar/malformed bodies return 400; oversized input returns 413. | Existing valid operations and negative regressions pass. |
| S-11 profile conflict | Verified email changes synchronize within the same UID only. Different-UID/same-email conflict returns actionable `409 ACCOUNT_PROFILE_CONFLICT`, preserves existing identity/credits and does not blindly merge profiles. Protected routes display an error/support link rather than an indefinite spinner. Contact form can submit anonymously when a profile/MFA session is unusable. | Human identity recovery remains deliberate. The fix provides safe conflict handling/support, not automatic account migration or takeover by matching email text. |
| S-12 support privacy | No contact IP fingerprint is written. Migration 0024 clears old hashes, adds holds and protects every pre-existing message with a hold. New unheld messages expire after 365 days without updates by default. Admin can set 30–3650 days and manage audited dispute/evidence holds. | Migration/deployment approval and review/release of legacy holds. The migration itself deletes no support messages. Retained holds require operational review. |
| S-13 legacy retries | Razorpay legacy handler skips only completed/ignored events, retries unfinished processing, checks payload-hash conflict and tolerates concurrent event insertion. Cashfree stays current. | Actual legacy provider obligations/configuration remain to be confirmed; no live legacy callback was invoked. |

S-01 High credential rotation is not resolved by these changes. Production readiness remains conditional on rotation evidence and the provider/backup acceptance above. Do not describe all findings as fixed in production.

## Validation

- Full `npm run check` passed with 156 API tests at that stage (`check.txt`). After the final verified-email synchronization refinement, the complete API suite passed **157 tests**, with one opt-in real Firebase test skipped; both type checks passed (`final-typecheck.txt`, `final-tests.txt`), and the Worker dry run passed (`final-worker-build.txt`).
- Latest frontend build after the support fallback: passed, `web-build.txt`. Vite emitted a chunk-size recommendation; build succeeded. No dependency was added or lockfile changed.
- Three backup-library tests passed; workflow YAML parsed successfully. `backup-tests.txt`.
- New security regressions use locally generated RSA keys with actual jose verification, synthetic users, all migrations and in-memory SQLite. New metadata tests exercise real fixture formats, malformed containers, privacy removal and decoder-compatible output. Regression assertions require secure outcomes; original audit FINDING fixtures were preserved separately and are not included in normal app CI.
- **23 browser checks:** eight security flows (375/1440px), five actual browser image decodes, four existing expiry/admin-settings flows and six existing Cashfree checkout flows. Evidence: `browser/report.txt`, `existing-flows/report.txt`, `checkout/report.txt`. Payment and identity responses are fixtures, not real provider transactions.
- Fresh-token refresh now has an explicit synthetic securetoken endpoint in the existing checkout harness. Early QA attempts exposed missing fixture coverage and selector mistakes; corrected runs are the recorded final reports. No real identity credentials or payment session were used.
- Source credential-pattern scan passed. No production query, real identity deletion, production restoration, migration or deployment command was run.

Tests were broadened because shared authentication, JSON parsing, photo responses and moderation were changed. Pre-existing passing payment/credit tests were retained and rerun as affected regressions, not reported as newly discovered coverage.

## Implementation map

Backend: `apps/api/src/lib/security.ts`, `requestBody.ts`, `imageMetadata.ts`, `cashfree.ts`, `uploadLimits.ts`, `validation.ts`, `apps/api/src/index.ts`, `management.ts`, `types.ts`, `apps/api/wrangler.toml`, migration `0024_contact_privacy.sql`.

Frontend: `apps/web/src/AuthContext.tsx`, `pages/AccountSecurity.tsx`, `lib/privateDrafts.ts`, `components/Workspace.tsx`, `components/Layout.tsx`, `pages/Admin.tsx`, `pages/Contact.tsx`, routing and profile types.

Tests: `apps/api/test/securityRemediation.test.ts`, `imageMetadata.test.ts`, updated existing fixtures for explicit reviewed revisions, verified identity and valid image bytes; `scripts/qa-security-remediation.mjs` and the checkout fixture refresh interception.

Operational: `.github/workflows/backup.yml`, `.env.example`, [account setup steps](SETUP_STEPS.md). Account secrets are not embedded in code.

## Release and rollback notes

Read [SETUP_STEPS.md](SETUP_STEPS.md) before deployment. Provider setup is a prerequisite to enforcing admin MFA; do not deploy blindly and lock the administrator out. The user requested setup instructions and has not supplied the backup token. No external account activation was inferred from elapsed time.

After approval, preserve an encrypted backup/bookmark, apply migration 0024, deploy the API before the matching frontend, and refresh admin browser sessions. Old admin UI approval requests without a revision are intentionally rejected until refreshed. Do not roll back the database over subsequent payment/credit activity. The additive contact fields can remain during a code rollback, but restoring older code would remove the security protections. Rotating credentials and provider settings are separate account operations, not automatic rollback steps.

Use the private Git clone outside OneDrive for source-history operations if the workspace's loose-object read errors recur. The baseline/history scan limitations from the audit still apply. Production payment evidence, IAM/edge settings and other explicitly unverified controls remain outside local-test proof.
