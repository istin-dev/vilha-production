# Vilha — context for future ChatGPT/Codex sessions

## Plans and authenticator follow-up - 30 October 2026

See [current follow-up report](../docs/plans-authenticator-20261030/README.md). Customer Plans removes saved checkout lists/IDs, eligibility diagnostics, the balance banner and Free access block. Latest-checkout checking stays compact and dismissible. Desktop switches to the documented Cashfree hosted redirect; mobile keeps its modal. The supplied desktop eligibility response includes UPI, but real QR checkout acceptance is still unverified. Balance refresh handles overlapping pre-mutation reads and navigation; no stored balances were changed. Authenticator enrollment now reauthenticates immediately before setup and displays a locally generated QR plus manual key. MFA enforcement remains enabled; actual provider-account enrollment failure is not yet independently reproduced. Read deployment metadata before treating the follow-up as deployed.


## Credits, payment recovery and enquiries - 30 October 2026

Current feature work and evidence are in [the release report](../docs/credit-payment-enquiries-20261030/README.md). Migration 0025 adds participant-only enquiry replies with idempotent sends and permanent parent/reply deletion; existing enquiry data is preserved. Account balances/settings/catalogue refresh from the server; misleading static pack labels are removed. Payment checks are bounded and unresolved order references recover after refresh. Server verification remains mandatory for credits. Cashfree methods diagnostics use device headers and server amounts, not a hardcoded UPI option. Desktop UPI/QR merchant acceptance remains unverified and may require Cashfree account enablement; no code can certify this from mobile availability. API validation: 168 passed, one optional real identity test skipped. Feature release deployed: Worker `34ed2d78-06c5-4524-aaff-2f45ed360775`, Pages `d6a302e2`, migration 0025 in staging/production; live public checks and validated-entry hash match passed. Source commit `05a9e93` was backed up and pushed privately. Existing High key-rotation and off-device DB backup setup findings remain open.


## Current deployed security release - 30 October 2026

Client confirmed Firebase TOTP enabled. Production Worker `c6aa713a-a5db-4619-bad3-a48eb9e0fb80`, staging Worker `6604a3d9-11ee-44c7-9961-8ac0178adce8`, Pages `1f4aa4ea`, migration 0024 in both databases. API/UI email and admin MFA enforcement is live; do not weaken it or omit expected revision from approval requests. Public site and unauthenticated boundary smoke checks passed; no real admin identity/payment was exercised. Business record counts and balances were preserved; the prior support record is held with its obsolete IP fingerprint removed. Read [current SECURITY.md](../docs/SECURITY.md) and [release evidence](../docs/security-remediation-20261030/production-release.json). Dedicated off-device D1 backup secret/first run, High credential rotation and real provider acceptance remain pending. Historical no-deployment/local-only notes below describe earlier phases.

## Security fixes prepared locally - 30 October 2026

Read [security remediation](../docs/security-remediation-20261030/README.md) and [setup requirements](../docs/security-remediation-20261030/SETUP_STEPS.md) before further work. The user authorized Medium/Low fixes; current working changes include verified-email enforcement, admin Firebase second-factor/recent-auth checks, Account security/TOTP UI, revision-bound transactional approval, shared workspace restrictions, bounded object-JSON/webhook parsing, private-draft cleanup, upload and legacy-response metadata filtering, safe profile-conflict errors, support privacy/retention holds (migration 0024), and retryable legacy webhook handling. Production always enforces email/admin MFA regardless of false flags. Do not weaken these guards to make synthetic tests pass.

157 API tests passed (one opt-in identity test skipped), three backup tests and 23 browser checks passed. No production migration or deployment occurred. Firebase TOTP/Identity Platform activation, backup-token configuration and first off-device D1 run remain pending; the client asked for setup steps. Profile recovery is manual with identity verification; never auto-merge on email alone. High Cashfree credential rotation and real payment delivery acceptance remain open. Older audit/launch entries below are dated history, not current fix or deployment status.


## Post-audit implementation update ? 26 October 2026

The subsequent user request authorized payment verification, upload protection, Git backup and database recovery work. Read [the current release report](../docs/reliability-20261026/README.md) before the older audit snapshot below. Migration 0022, database upload ceilings, streaming limits, owner/IP throttles, five-minute Cashfree order/refund reconciliation, manual admin rechecks and expired-purchase UI are now implemented and deployed. 124 API tests, three backup tests and 20 browser scenarios passed. Production reconciliation checked five existing Cashfree orders with zero provider failures; a genuine captured Cashfree payment remains unverified. Encrypted D1 backup/restore and actual disposable Cloudflare import, full table/photo checks and Time Travel passed. No production restore or real charge occurred. Git source backup tooling and encrypted GitHub artifact workflow are prepared; the local baseline and verified encrypted source bundle are established. An off-device remote and first CI run require the client's private repository URL and secrets. The old no-commit/manifest mismatch and no-reconciliation findings below describe the audit time, not the updated release. R2 remains disabled.

As of 26 October 2026. Read PENDING_TASKS.md for action priorities and the complete documentation for evidence. This file contains no credentials. Do not interpret historical reports as current live verification.

## Workspace and boundaries

Windows PowerShell workspace: C:\Users\istin\OneDrive\ドキュメント\vilha-cloud. npm monorepo with apps/web and apps/api. Use npm.cmd/npx.cmd if PowerShell .ps1 launchers are blocked. Root Git master has no commits and no remote as audited; all source is untracked. Two Codex checkpoint refs point to tree objects (2634b2aa and ccfee40a), not commits; their diff provides limited snapshots, not source release history. GIT_CHECKPOINT_DIFF.txt records changed source/migration paths. Do not overwrite unrelated files or infer a commit history. No agents were delegated for this audit. This task authorized documentation only: no existing app code, production data or deployment changes. Future R2 changes require a separate implementation request.

## Architecture

React 19/Router 7/Vite 7/Tailwind 4 SPA on Cloudflare Pages. Hono/Zod/jose Worker API, D1 migrations 0001–0021, Durable Object RateLimiter. Firebase email/password + Google identity, D1 application profile/role/status/history. No D1 password storage or Firestore property database. Browser public Firebase keys are not server credentials. Privileged Firebase service account is only for server account deletion.

Current site https://vilha.in; API https://vilha-api-production.vilha-in-official.workers.dev. Staging Worker vilha-api-staging with D1 vilha-staging and origin https://contact-packages-staging.vilha.pages.dev. Production D1 vilha-production; dev vilha-development. API /health has no /v1 prefix. API success usually {data:...}; errors {error:{message,code}}.

## Current business/access rules (do not revert to old owner-based plans)

House sale/rent and land sale supported; land=Plot, only SALE. Public facts/cover/amenities/locality/prices; full paid description is locked at the API. Private address/coordinates are owner/admin workspace only even after customer unlock. Signed-in eligible access reveals owner name/phone and tel:/wa.me links. No app calling/masked calling requested.

Grants use unique (user_uid,property_id), not owner/phone. Same owner has independent property charges. credit_cost default 1, admin editable 1–1000. free_preview=1 means FREE and no credits; preserve current labels. First PUBLISHED photo by sort_order,id always public, including manually locked grants. Extra images follow photo overrides/global preview unless adminLocked overrides them. Locked originals have no public payload URL; Worker checks actual authorization.

Initial credits are a one-time insert-trigger snapshot from initial_property_credits, fresh default4 configurable0–1000. Initial/admin bonus lots do not expire. Changing the setting never replenishes existing users. Historical live setting was1 on21Oct, not verified26Oct. Purchased lots expire independently; spend earliest expiry first. Existing saved property grants survive pack expiry/refund of unused credit. Customer can buy more packs immediately, including with an active pack. No repeat charge while grant remains unlocked.

Admin lock has version/date/actor, no refund. Customer re-unlock pays current cost. Admin restore is free and increments history. Explicit unlocked-properties tab at /dashboard?tab=unlocked is linked near quick property categories. Locked photos/prompts scroll to the existing explicit button; never auto-spend. New navigations/login start at top; POP restores per-history-entry scroll.

Admin People reads D1; synthetic/old profiles may not exist in Firebase and do not imply passwords. Deletion confirms UID, blocks/archives through PENDING tombstone, attempts Firebase deletion, then COMPLETE anonymizes/revokes while retaining relational/audit/payment history. Failed provider call must be retried, never silently reactivate a deleted UID. Do not restore deleted users from a backup.

## Listings/photos

ListingEditor saves draft, uploads, persists full order/cover, then submits PENDING_REVIEW. Admin review approves or rejects with reason; approved edits require reapproval. House FRONT_VIEW entrance/exterior category is present alongside existing rooms. Land uses generic LAND upload, maximum10 and cover selection. Land area SQFT/CENTS/ACRES, type/road access required on new listings, nullable detailed fields backward-compatible. See lib/land.ts and validation.ts.

Current uploads always D1 property_image_data BLOB + property_images metadata. Max1,400,000 bytes, longest side>=480, JPEG/PNG/WebP. Browser compresses/re-encodes up to2048px; API header/dimension validation does not remove EXIF. DB photo count trigger prevents more than10. No active R2 binding/uploader; PHOTOS read/publish/delete hooks are partial. Do not claim migration done. R2_MIGRATION_GUIDE.md specifies private buckets, stable API aliases, storage metadata, dual-read/backfill/outbox/rollback.

## Cashfree is current, not Razorpay

Production wrangler.toml: PAYMENT_PROVIDER=CASHFREE, CASHFREE_MODE=production, PAYMENT_CHECKOUT_ENABLED=true, PAYMENT_RETURN_ORIGIN=https://vilha.in. Dev/staging false/sandbox. Needs server CASHFREE_APP_ID and CASHFREE_SECRET_KEY bindings. Never paste secrets in chat, docs, VITE vars or source. A key was historically exposed/stored plain; rotation not confirmed and is P0.

Cashfree integration: apps/api/src/lib/cashfree.ts, paymentAvailability.ts, index.ts; apps/web/src/pages/Plans.tsx. Server creates INR-priced order from active plan; phone validated; amount sent in rupees, stored/displayed in paise. APIversion2026-01-01; SDKv3 session modal. Exact timestamp+rawbody Base64 HMAC validates x-webhook-signature. Only matching successful capture/reconciled PAID order grants subscription+lot atomically/idempotently. Status route belongs to purchasing UID; browser return/session messages grant nothing. Duplicate webhook/NOTIFY_URL deliveries cannot grant twice. 5-second persisted reconciliation throttle. Late captures cannot revive revoked/deleted accounts.

Refund ledger deduplicates real successful refunds by attempt; full matching refund revokes unused lot/subscription, delivered property grants remain. Refund handler implemented but merchant refund subscription unverified; no refund-create API/scheduled reconciliation. Old razorpay fields/routes/handler remain for historical compatibility. New Cashfree canonical IDs use provider_order_id/provider_payment_id; old NOT NULL razorpay_order_id contains cashfree:<id> marker. Do not rename/drop history casually. Legacy webhook retry bug still exists; new Cashfree retries unfinished events correctly.

Fresh catalogue: INR49=2credits/1day;99=5/3days;149=8/5days;249=15/10days;349=20/15days, tax-inclusive. Admin can edit actual catalogue. Internal subscriptions do not mean Cashfree AutoPay. Optional owner listing plans hidden unless limit switch enabled. Payment eligibility API not implemented; checking it does not activate UPI.

Merchant previously confirmed website approval and saved2026 webhook success/failed/user-dropped endpoint: https://vilha-api-production.vilha-in-official.workers.dev/v1/payments/cashfree/webhook. Later UPI screen required Full KYC; support said documents21Oct review estimate24Oct, interim totalINR50,000. No later approval evidence supplied by26Oct. Real purchase/credit delivery still not proven; do not certify live payments/UPI based on mocked tests. Ask merchant for current support status when relevant; do not request secret values.

Last recorded deployed Worker6e8b05fd-2dd6-48d0-874f-fcfdcd4f1a3b; Pagesce46d4a2, index-BB9OiXci.js; not rechecked remotely26Oct. Historical counts21Oct31properties/82photos/22payments/7unlocks/33remainingcredits, not current facts. Sample-owner restoration20Oct transferred30samples to a synthetic D1 owner while preserving deleted UID tombstone. Do not rerun recovery/reset/sample scripts or treat sample contacts as genuine owners.

## Key files

API index.ts routes/middleware, management.ts admin/workspace, lib/access.ts grants/previews, security.ts JWT/roles/limiter, firebaseAdmin.ts deletion, db.ts public projection, land.ts and validation.ts forms. Migrations carry allocation/deletion/audit constraints. Frontend AuthContext.tsx, App.tsx, pages/Plans/PropertyDetail/ListingEditor/Admin/Dashboard/SearchPage; components/AdminUnlocks/UnlockedProperties/AccessImage/PrivateImage/NavigationScroll; lib/policies/shortlist/photos/hooks/api. Static policies generated by scripts/render-public-pages.mjs. _headers contains Cashfree and legacy CSP allowances.

## Verified audit results and unresolved work

Safe local npm test26Oct:113passed/1skipped across8files; API/web/Vite no-emit types pass. Skip is real Firebase create/delete provider integration; environment opt-in removed for audit. Actual provider calls mocked in local payment tests. All21migrations replay in memory:26tables/73explicitobjects, integrity ok, no FK violations. Existing browser/history evidence indexed, not rerun. Full/source SQL schemas/query/function/API and file inventories in this folder. No production/account read/mutation/deploy occurred during audit.

High-priority engineering: credential rotation, KYC/UPI/real payment/refund verification, listing/upload abuse caps, owner-quota race, Git baseline and real backup restore. Manifest/lock mismatch confirmed: API @cloudflare/workers-types declared ^4.20251011.0 versus locked5.20261012.1; reconcile and verify a clean install separately (LOCKFILE_REVIEW.json). Verification-email/MFA policy absent; legacy admin validators weaker; private local drafts retained; raw EXIF retained; deterministic contactIP hash. Archived-image leak fixed; photo count race fixed; old audit not current. Stale config knobs and CAPTURED-but-expired status UI need cleanup. DB legacy owner-contact tables still exist after fresh migrations even though current access/UI ignores them. D1Free query limits and longLIKE input platform mismatch need staging checks.

## Safe future workflow

Read source/current environment first. Use rg and bounded batches; do not dump .env, .dev.vars, service-account JSON or cloud variable values. Local npm test/type checks are safe when opt-in live credentials absent. Never execute scripts/reset-sample-subscriptions.sql, grant/reset/recovery/seed/provision tools without explicit scoped authorization. Cloudflare deploy/migrations alter real resources: documentation tasks do not authorize them. For a future deploy record hashes/bookmark, test staging, preserve grants/FREE labels and update current documentation. Backup workflow export needs --env production and real private storage; no Git remote means scheduled workflow not proven operational. Test restore only on disposable staging. Do not solve a frontend issue by restoring old production balances.

Full documentation: VILHA_COMPLETE_DOCUMENTATION.docx/.pdf/.md. Open tasks: PENDING_TASKS.md. R2 design: R2_MIGRATION_GUIDE.md. Evidence: AUDIT_INVENTORY.json, DERIVED_SCHEMA.sql, SOURCE_HASHES.json, LOCAL_TEST_RUN.txt, TYPECHECK_*.txt and verification report. Source paths/line numbers belong to this audit snapshot and can drift.
