"""Build evidence-linked Markdown and handover documents; no application mutations."""
from pathlib import Path
import json,re
P=Path(__file__).resolve().parent; R=P.parent
D=json.loads((P/'AUDIT_INVENTORY.json').read_text(encoding='utf-8'))
def write(name,s):(P/name).write_text(s.strip()+'\n',encoding='utf-8')
def table(headers,rows):
    def esc(v):return str(v if v is not None else '—').replace('|','/').replace('\n',' ')
    return '\n'.join(['| '+' | '.join(map(esc,headers))+' |','| '+' | '.join(['---']*len(headers))+' |']+['| '+' | '.join(map(esc,row))+' |' for row in rows])+'\n'

pending=r'''
# Vilha pending tasks and prioritized handover

Audit date: 26 October 2026, Asia/Kolkata. Source review plus safe local tests. No production/dashboard inspection was performed for this audit. Prior release records and merchant screenshots are historical evidence, not a fresh live status check. Do not implement these items as part of generating documentation.

## P0 — immediate credentials and operational readiness

1. **Rotate the Cashfree production credential previously exposed in chat and stored as a plain Worker variable.** Historical source: docs/DEPLOYMENT.md activation entries and merchant conversation. Rotation is not proven complete. Owner: client account administrator. Regenerate in Cashfree; store both CASHFREE_APP_ID and CASHFREE_SECRET_KEY as Cloudflare Secret bindings, not TOML vars. Update the webhook verifier together with the API caller. Check a signed dashboard probe and a legitimate order after rotation; do not copy credentials into tickets or this folder.
2. **Resolve Full KYC and UPI activation with Cashfree.** Merchant screenshot showed Full KYC required; support said documents were submitted 21 October and expected review by 24 October 2026. As of this 26 October audit, no later approval evidence exists. Ask support for the actual current status and missing requirements. Website whitelisting approval is separate. Do not classify this as a Vilha UI bug or promise a code patch can activate UPI.
3. **Complete a controlled real Cashfree purchase-to-credit check.** Production checkout is enabled in local configuration and was recorded enabled on 21 October; no completed real charge/credit delivery is evidenced. Client-operated payment only. Record an order/payment reference, amount, one credit-lot grant, dashboard balance and a single property unlock. Retry status, not another payment, after an ambiguous debit. Test cancellation, failure and the refund process in sandbox first. No payment was initiated by this documentation audit.

## P1 — engineering and reliability

4. **Bound listing/upload resource consumption (historical F-01 still present).** apps/api/src/index.ts creates listings/uploads without route rate limits. Paid-listing quota is optional. Add unconditional per-user draft/storage caps, per-user and per-IP throttles, payload streaming/early size checks and orphan cleanup. R2 migration alone does not solve abuse. Verify with local concurrency and capped-volume staging tests.
5. **Create a client-owned version-control and release baseline (F-17).** This checkout has no commits and no configured remote. Review for secrets; create a private repository, commit reviewed source, protect main, tag releases and record locked dependency versions. Existing deployment IDs are not a source-history substitute. Resolve a confirmed clean-install mismatch: apps/api/package.json declares @cloudflare/workers-types ^4.20251011.0, while package-lock.json resolves 5.20261012.1. See LOCKFILE_REVIEW.json. Do not claim npm ci was verified by passing tests on the existing node_modules installation.
6. **Repair and prove backups.** .github/workflows/backup.yml exists but cannot run from this uncommitted checkout. Its D1 export omits --env production although the production binding is environment-specific. Confirm private backup bucket, permissions and retention; correct the command in a future change, run it and perform a disposable restore drill. D1 Time Travel is not a Firebase-account or future R2-object restore.
7. **Finish payment operations.** Cashfree refund handling exists but merchant refund-event subscription was not available in the UI and is unverified. Verify a supported signed event/version with support. There is no refund-creation API or refund-reconciliation scheduler. Track PENDING/RECEIVED failures, add a safe scheduled reconciliation/retry queue, preserve amount/currency/reference validation and account-deletion guards. Do not silently grant credits on browser success.
8. **Verify owner-quota concurrency.** The quota is checked before the batch; conditional allowance UPDATE is not checked for meta.changes before property INSERT. A successful zero-row update may still permit a concurrent extra listing. Make reservation and creation atomic under concurrent D1 requests. Photo count has a DB trigger; the owner quota does not have an equivalent guard.
9. **Require verified email for sensitive actions and strengthen admin authentication (F-03/F-04).** Verification email is sent, but token email_verified is not enforced. No app-level MFA policy exists. Define required actions, adoption path and clear UI errors; confirm provider-side MFA settings independently.
10. **R2 migration: design and staged delivery only after approval.** Follow R2_MIGRATION_GUIDE.md. Current uploads always write D1 BLOBs; merely adding PHOTOS is insufficient. Keep the bucket private, retain Worker authorization and stable image URLs. Account for metadata/object atomicity, deletion and rollback for newly uploaded objects.

## P2 — defects and hardening

11. Remove or validate legacy /v1/admin/settings/:key and /v1/admin/plans routes; the newer management validators do not protect these old entry points. Retire legacy Razorpay mutation/verification paths only after historical record/provider obligations are settled. Its webhook still treats any pre-existing RECEIVED record as a duplicate; Cashfree correctly retries unfinished events.
12. Normalize malformed JSON to 400 on remaining legacy/profile/workspace handlers that await req.json without a catch. Image-order and Cashfree handlers already catch parse failures. Add targeted negative tests rather than copying old audit conclusions wholesale.
13. Resolve D1 unique-email provisioning conflicts safely. INSERT OR IGNORE and name truncation fix concurrent/long-name failures, but a different Firebase UID with an existing D1 email can still leave no row and return 401. Require verified identity and audited resolution; never relink accounts only by untrusted email text.
14. Clear private draft localStorage on logout or migrate it to an explicitly retained server/session draft. Browser photo re-encoding removes metadata only for the standard client; raw API uploads need server-side EXIF/GPS stripping or privacy review.
15. Replace deterministic contact-IP hashes with an HMAC and define retention. Restrict sensitive error logging and test redaction; the global logger includes exception.message.
16. Reconcile UI/config inconsistencies: public_cover_photo is editable but API intentionally always reports true; free_photo_count=0 is accepted but clamped to one; max_upload_bytes has a stale seeded DB value while the API uses Worker configuration. Document or remove obsolete settings rather than implying they take effect.
17. Improve payment-status UI for historical CAPTURED orders with expired subscriptions. The current polling loop sees active=false and can report awaiting confirmation although payment is already captured. Return/display paid-but-expired distinctly.
18. Confirm current security advisories for the installed lockfile in a separate approved dependency review; the 15 October development-tool audit is historical. Review unused @cloudflare/vitest-pool-workers, Vitest/toolchain upgrades and lockfile consistency. Do not infer current vulnerability counts from the old report.
19. Consider batching listingPhotos per result page and indexing observed access patterns. Current 24-result search can exceed the Free plan's 50-query invocation allowance, especially logged in; confirm actual account plan and staging query count. Use D1 statement statistics before optimizing.
20. Fix search input/SQL platform mismatch: locality is sliced to 100 characters, but Cloudflare documents a 50-byte LIKE/GLOB pattern limit. Bound UTF-8 pattern bytes including wildcards/escapes; test Unicode and long names on D1, not only SQLite.

## P3 — handover and improvements (recommendations, not implemented commitments)

21. Move the API to a client-owned custom hostname, protect preview deployments, separate Firebase development/staging identities and verify DNS/TLS/email DNS configuration. Historical F-08/F-10/F-11 require fresh infrastructure checks; no current TLS/DNS scan was run.
22. Establish logging/alerts for Cashfree callback failures, pending orders, D1 usage, upload storage and Firebase deletion retries. Add an audited operational runbook and client ownership of accounts/billing.
23. Decide how demonstration inventory may be used while paid checkout is enabled. Current sample IDs are labeled and may use ordinary credit unlocks and Vilha support contacts. Do not describe samples as genuine verified owner inventory; obtain a clear client content/charging policy and genuine owner authorization.
24. Optional future work: transactional email/SMS notifications, OTP/phone verification, maps/geocoding, search indexing, invoices/tax reporting, accessibility audit, continuous integration, automated browser tests and monitoring. None is implied implemented by this roadmap. In-app calling and masked calling were explicitly excluded in prior requirements.

## Historical findings reconciled

F-02 archived-photo leakage is fixed in current source: approved parent required and no-store headers. F-06 photo count race is guarded by migration 0020, but owner quota remains open. F-09 lack of staging is superseded by configured staging Worker/D1; preview protection remains unverified. F-13 is partially fixed. F-16 is fixed for Cashfree but remains relevant to the legacy Razorpay handler. Keep historical test failures in the evidence history without reporting them as fresh failures.

## Acceptance checklist for the receiving developer

Confirm account ownership, current deployment version, DB migration head, starter-credit value, FREE property inventory and current credit catalogue. Verify credentials without displaying them. Run safe local tests, then sandbox payment and access tests. Test backup restore in disposable staging. Obtain client sign-off on KYC/payment readiness, refund operation, sample inventory and data retention. Record unresolved items explicitly; do not reset balances/listings to match old demo reports.
'''
write('PENDING_TASKS.md',pending)

r2=r'''
# Future Cloudflare R2 migration guide — Vilha

Status: design proposal, **not implemented**. Audit 26 October 2026. All commands and patches below are future instructions; none were executed during this audit. Preserve property IDs, FREE flags, cover order, categories, published revisions, credit balances, grants and account-deletion tombstones.

## 1. Exact current storage path

apps/api/src/index.ts POST /v1/owner/properties/:id/images verifies ownership, DRAFT/REJECTED state, category, photo count, magic bytes, dimensions and maximum bytes. It generates a database/<uid>/<property>/<image> key, inserts STAGED property_images metadata and the bytes in property_image_data, in a D1 batch. It does **not** write to PHOTOS, even if that binding is added.

Approval currently publishes D1 rows under d1/<imageId>. GET /v1/images/* requires a PUBLISHED photo and APPROVED parent; it re-evaluates property access and the cover rule before returning bytes. A d1/ key is resolved only from D1; the current else-if PHOTOS path is not a fallback for a missing d1/ BLOB. Workspace reads select D1 data first and otherwise try PHOTOS. Existing approval contains a separate staging/ → public/ R2 copy branch, but the current uploader never produces staging/ objects. Both admin review and workspace/delete paths must be audited during migration.

apps/api/wrangler.toml contains no R2 bucket binding. Env.PHOTOS is typed as mandatory despite conditional runtime use. BACKUP_BUCKET is optional and unbound. The GitHub backup workflow refers to a private bucket but existence/operation is not established. An images.vilha.in reference in CSP is an allow-list entry, not proof of a deployed image service.

## 2. Target architecture and invariant

Use a **private** R2 bucket per environment, retaining D1 for metadata/access. Browser → existing Vilha image API → current authentication/approval/FREE/admin-lock checks → R2 binding. Do not publish protected originals on r2.dev or on a public custom-domain bucket. Do not return a permanent object URL for locked images. The cover stays public through the Worker route; additional public previews still honor existing per-photo/global rules. Admin lock must override additional previews, while the first published photo remains visible.

Keep IMAGES_PUBLIC_URL pointing to the existing Worker /v1/images endpoint during the first migration. The word public in an internal key never grants bucket access. Protected image responses continue private, no-store. A query flag such as protected=1 is a frontend fetch hint, never authorization. Existing AccessImage attaches the Firebase token as an Authorization header, converts the response to a blob URL and revokes it on cleanup.

## 3. Provisioning and configuration (future)

Use a client-owned Cloudflare account. Confirm R2 billing/region policy and ownership first. Create separate private buckets, for example:

```powershell
npx wrangler r2 bucket create vilha-photos-staging
npx wrangler r2 bucket create vilha-photos-production
```

Add bindings in each environment, not merely at the top level:

```toml
[[env.staging.r2_buckets]]
binding = "PHOTOS"
bucket_name = "vilha-photos-staging"

[[env.production.r2_buckets]]
binding = "PHOTOS"
bucket_name = "vilha-photos-production"
```

Use a separate local/test bucket binding for development. Native Worker bindings need no S3 access key in application configuration. Keep r2.dev/public bucket access disabled. Retain existing API CORS; a server-side R2 binding does not require public bucket CORS. Direct-to-R2 uploads are a later design requiring short-lived scoped URLs, ownership claims and finalize-time inspection; do not introduce them silently.

Official configuration/API reference: https://developers.cloudflare.com/r2/api/workers/workers-api-usage/ and https://developers.cloudflare.com/r2/api/workers/workers-api-reference/.

## 4. Additive schema proposal

After checking the actual production migration head, create migration 0022 only if the number is still unused. Proposed columns, **not current schema**:

```sql
ALTER TABLE property_images ADD COLUMN storage_backend TEXT NOT NULL DEFAULT 'D1'
 CHECK(storage_backend IN ('D1','R2'));
ALTER TABLE property_images ADD COLUMN r2_key TEXT;
ALTER TABLE property_images ADD COLUMN content_sha256 TEXT;
ALTER TABLE property_images ADD COLUMN storage_verified_at TEXT;
CREATE UNIQUE INDEX property_images_r2_key ON property_images(r2_key)
 WHERE r2_key IS NOT NULL;
```

Add a durable deletion/outbox table with operation ID, image ID, object key, state, attempts, next retry, last redacted error and created/updated timestamps. Metadata records and outbox entries must be committed together. Derive and validate the exact schema with tests before rollout; do not assume this example covers every constraint. If any historical R2-key rows exist, classify/backfill them explicitly instead of marking everything D1 blindly.

Preserve id, staging_key and public_key for compatibility. Existing published URLs d1/<id> remain stable opaque API aliases even after their underlying backend becomes R2. A separate r2_key selects actual storage. New photos can also keep the same API alias. This avoids changing property-photo links, frontend URL detection and historical covers.

## 5. Required code changes by file

| File | Required future change |
| --- | --- |
| apps/api/src/types.ts | Make PHOTOS optional during transition; model storage rows/feature flags and deletion jobs explicitly. |
| apps/api/src/lib/imageStorage.ts (new) | Central read/write/delete adapter, checksum validation, D1/R2 fallback, safe key construction and metadata consistency. |
| apps/api/src/index.ts upload handler | Preserve all validation. Put an immutable private object, then commit metadata and optional rollback BLOB. On batch failure enqueue/delete the orphan. Never approve a missing object. |
| apps/api/src/index.ts image GET | Keep parent approval and access checks first; select backend by metadata, not only d1/ prefix; load R2 and fall back to retained verified D1 bytes during transition. |
| apps/api/src/index.ts review handler | Replace assumptions about database/ versus staging/ with the adapter. Verify existence/size/checksum before publishing; publish D1 metadata, not bucket ACLs. Avoid unnecessary object copies. |
| apps/api/src/management.ts workspace image GET | Reuse the adapter with owner/admin authorization and no-store. |
| apps/api/src/management.ts photo deletion | Current workspace deletion removes D1 data/soft-deletes metadata but never deletes an R2 object. Add atomic deletion-outbox enqueueing and retries. |
| apps/api/src/management.ts listing deletion | Capture all object keys in the durable outbox before metadata is removed; current best-effort PHOTOS.delete errors are swallowed. Preserve audited deletion and FK behavior. |
| apps/api/src/lib/access.ts | Preserve cover/FREE/grant/admin-lock precedence; storage migration must not change these rules. |
| apps/api/wrangler.toml | Add environment-specific private PHOTOS bindings and explicit rollout flags. Keep credentials out of vars. |
| apps/web/src/components/AccessImage.tsx and PrivateImage.tsx | No change expected if stable URLs/headers remain; verify protected=1 detection and blob cleanup. |
| apps/web/src/lib/photos.ts and ListingEditor.tsx | Keep compression, minimum dimensions, categories, full ordering and 10-photo limit. No direct public object upload. |
| .github/workflows/backup.yml | Correct environment selection, implement object backup and manifest checks; D1 export no longer contains migrated photo bytes. |
| apps/api/test/* | Add fake R2 storage and failure-injection tests alongside current database/auth tests. |

Storage adapter outline (pseudocode, not deployable implementation):

```typescript
// caller must already authorize this image and parent listing
if (row.storage_backend === 'R2' && env.PHOTOS && row.r2_key) {
  const object = await env.PHOTOS.get(row.r2_key);
  if (object) return privateNoStoreResponse(object.body, row.content_type);
}
// temporary fallback while retained BLOB bytes remain
const bytes = await loadD1ImageBytes(row.id);
if (bytes) return privateNoStoreResponse(bytes, row.content_type);
return notFound();
```

Write keys from trusted IDs only, e.g. photos/<uid>/<propertyId>/<imageId>/original.webp. Use a new UUID per new content version. Do not trust filenames/paths from a browser. Check object.size and a separately calculated SHA-256; do not equate every R2 ETag with a content hash. Keep uploaded MIME, bytes and dimensions in trusted metadata. Add server-side metadata stripping if required by privacy policy.

## 6. Migration procedure with measurable gates

1. **Inventory without mutation.** Collect metadata counts by status/backend and BLOB byte totals, including staged, archived and soft-deleted rows. Reconcile missing blobs and orphan metadata separately. Record FREE flags, sort_order, descriptions, prices, revisions, current unlock grants and credit sums. Do not export user contact data into public manifests.
2. **Prepare recovery.** Record a current D1 Time Travel bookmark, private export and code version. Confirm a separate object backup destination and retention policy. Restore a small sanitized test dataset in staging first. R2 copies must be covered independently from D1.
3. **Deploy additive schema and dual-read code to staging.** Keep all existing D1 rows readable; enabling a PHOTOS binding alone must change nothing. Test missing binding, missing object and storage-service failures.
4. **Copy in bounded batches, never inside a single giant migration.** A reviewed local/admin-only migration utility reads BLOBs through an authenticated private data path. Use keyset pagination by image ID and configurable batch size. Calculate SHA-256, store it in a private checkpoint manifest, upload deterministically, read back and verify bytes/hash/MIME. Never expose a temporary public download endpoint for migration.
5. **Per-row cutover.** Only after object verification, conditionally UPDATE metadata using expected prior version/state/key and checksum. If concurrent edits occurred, skip and retry from current state. Do not flip a backend row before the object exists. Deleted rows must not be resurrected by a late copy.
6. **Retain original BLOBs.** Verify all copied rows, counters and invariants. Prefer dual-writing newly uploaded photos to R2 and D1 during a bounded rollback window, accounting for existing 1.4 MB payload limit and D1 cost. Without dual-write, backfill new R2-only uploads into D1 before any rollback to old code.
7. **Staging acceptance.** Run the full permission matrix and failure tests below. Perform deliberate storage failover and a rollback drill. Compare data hashes and property/credit invariants, not just screenshot appearance.
8. **Production staged cutover (future authorized release).** Use a maintenance/controlled rollout policy for new uploads, fresh bookmark/export and named operator. Re-run inventory, copy, verify, conditional metadata flips, dual-write, smoke and monitors. No global property state or grant reset is part of this migration.
9. **Observe and finalize.** After the client-approved recovery window and successful restore drill, remove only verified migrated BLOB rows in small batches. Record per-object proof. Do not DROP property_image_data while rollback rows remain. Keep no-store protected serving and existing API aliases permanently unless an explicit second migration changes them.

## 7. Validation matrix

| Scenario | Expected behavior |
| --- | --- |
| Anonymous approved cover | 200 image; cover survives admin relock. |
| Anonymous locked extra photo, guessed key | 403/404, never original bytes or bucket URL. |
| FREE listing extra photos | Free preview rules preserved; contact still requires sign-in. |
| Paid unlock, same owner other property | Requested property only; one current-cost deduction; other property remains locked. |
| Admin relock / restore | Extras/description/contact revoked; cover visible; admin restore costs zero. |
| Grant after pack expiry | Existing property grant remains; expired unused credits excluded. |
| Owner/admin staged preview | Authorized workspace fetch succeeds; another user and public path denied. |
| Archive, return, re-edit, deleted owner | Public photo fetch unavailable regardless of retained object. |
| Concurrent upload / invalid MIME / dimensions | Existing API/DB limits remain, including maximum ten. |
| Failed R2 put / failed metadata commit | No approved broken image; orphan cleanup scheduled; retry safe. |
| Missing R2 object / bound bucket unavailable | Verified retained D1 fallback or controlled 404; no access bypass. |
| Delete / retry / duplicate outbox | Idempotent cleanup, audited metadata, no accidentally reused key. |
| Backfill interruption / duplicate batch | Resume deterministically without duplicate photos or grants. |
| Rollback with new R2 uploads | All URLs still work; newest photos retained and backed up. |

Add local fake-bucket integration tests, then isolated staging checks. Current tests are SQLite/fetch mocks, not an R2 integration certification. No production mutation/load tests belong in documentation generation.

## 8. Backup, monitoring and rollback

Alert on failed object reads/writes, fallback usage, deletion retries, orphan bytes, migration progress and D1/R2 cost. Logs use IDs/request IDs, not credentials or private image contents. Keep usage notifications; they are not a spending cap.

For a failed cutover: disable R2 writes via the future rollout flag; retain dual-read serving; stop copy/cleanup jobs. For each changed row with retained matching D1 bytes, conditionally reset storage_backend to D1. Restore missing D1 BLOBs for R2-only new uploads from verified private objects before reverting to a reader that only knows d1/. Reconcile any upload/delete performed during the window. Keep objects and metadata until consistency is proven. Prefer forward repair over a whole-database restore, which would erase new payments and property unlocks and could conflict with deleted Firebase identities. If an actual restore is required, coordinate payment/provider/Firebase reconciliation and object manifests as a separate incident operation.

Do not attach bucket lifecycle expiry to published original prefixes. Cleanup of abandoned staging objects must check active references, current listing state, review/dispute holds and retention policy; an aged object is not automatically unused.

## 9. Completion and cost expectations

R2 migration is complete only after private serving, live/staging bindings, verified manifests, deletion retries, backup/restore, authorization regression and rollback gates pass. R2 charges depend on stored bytes, operations and account plan; check current pricing rather than promising zero cost. D1 row size, memory, subrequest limits and R2 operations still apply. External references verified for documentation: 26 October 2026.

- https://developers.cloudflare.com/r2/api/workers/workers-api-usage/
- https://developers.cloudflare.com/r2/api/workers/workers-api-reference/
- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/d1/reference/time-travel/
'''
write('R2_MIGRATION_GUIDE.md',r2)

overview=r'''
# VILHA COMPLETE TECHNICAL DOCUMENTATION

Source audit and developer handover | 26 October 2026 | vilha.in

## 1. Scope, evidence and reading guide

This document describes what the existing repository implements. It does not certify the present Cloudflare account, Firebase console, Cashfree merchant approval or real payment delivery. Evidence labels: **SOURCE** = inspected implementation/configuration; **LOCAL PASS** = rerun during this audit; **HISTORICAL** = stored reports or prior merchant evidence; **UNVERIFIED** = requires live/provider/account access; **PROPOSED** = future design, not shipped.

No application source, production data, cloud settings or deployment was changed. The audit applied the SQL migrations only to in-memory SQLite and ran safe Node/Vitest tests with the live Firebase credentials removed from that test process. TypeScript checks used no-emit mode. No old seed/reset/provision/deployment script was executed. Private environment-file contents were not read. Secrets, PAN details, service-account private keys and private user records are excluded.

Start with sections 2–4 and 12 for status, sections 5–10 for implementation, section 11 for security, and sections 13–15 for operations/future work. Appendices contain exact source inventory, schema, API routes, function and SQL catalogues, and historical evidence indexes. Companion PENDING_TASKS.md and R2_MIGRATION_GUIDE.md contain prioritized action and migration detail. AI_PROJECT_CONTEXT.md is the future-session starting point.

## 2. Purpose and current development state

Vilha is a property-classifieds marketplace focused on houses for sale/rent and land for sale, with a configured district/locality model. Owners submit listings for administrator review. Customers browse public facts and use property-specific credits to unlock full descriptions, additional photos and advertiser contact actions. Plans sell digital information credits or optional extra listing allowances; the site does not implement property-sale, rental-deposit or brokerage payment collection.

The current payment gateway is **Cashfree**. Legacy Razorpay code and named database columns remain for historical compatibility and must not be mistaken for the active gateway. Payments are one-time purchases; an internal subscriptions table records validity and allowance, not a Cashfree recurring debit mandate.

Core catalogue, user/owner/admin workspaces, property-credit ledger, upload/approval, search, favourites, compare, legal/support and Cashfree adapter are implemented. They are not evidence of real-property authenticity, completed provider KYC, production-scale load readiness or successful real payment fulfilment. Full KYC/UPI was pending in the latest supplied merchant evidence. The 24 October support estimate has passed as of this audit; actual approval must be checked with Cashfree. R2 is future work.

Repository history: branch master has no commits; git log --all finds no commits and git remote -v is empty. All project source is untracked. Two refs/codex/turn-diffs/checkpoints objects do exist, but git cat-file identifies both as trees, not commits. Their source/migration diff has 48 changed paths, including later Cashfree, property-credit, admin-deletion and land modules/migrations. The whole-tree comparison shows 272 changed paths, 11,746 insertions and 411 deletions, including generated/evidence files. These are limited tool snapshots without commit parents, authorship or an auditable release chain; see GIT_CHECKPOINT_DIFF.txt. docs/DEPLOYMENT.md records operational releases, not a substitute for Git commits. This remains a material handover risk.

### 2.1 Stack and runtime

| Layer | Implementation |
| --- | --- |
| Workspace | npm workspaces apps/*; package version 0.1.0; packageManager npm@10.9.2. |
| Frontend | React 19, React Router 7, TypeScript, Vite 7, Tailwind 4, Lucide icons; lazy route chunks. |
| Authentication | Firebase email/password and Google sign-in through modular @firebase/app and @firebase/auth. |
| API | Cloudflare Worker, Hono 4, Zod 4 validation, jose JWT verification, Web Crypto HMAC/SHA-256. |
| Database | Cloudflare D1; ordered SQLite migrations 0001–0021; foreign keys, indexes, financial/access triggers. |
| Image bytes | D1 property_image_data BLOBs; partial dormant R2 read/publish/delete branches. |
| Rate limits | SQLite-backed Durable Object RateLimiter; selected API routes only. |
| Payments | Cashfree hosted JS v3 + server Payments API 2026-01-01; signed webhook and server reconciliation. |
| Hosting | Cloudflare Pages static build, separate Workers and D1 per configured environment; public site vilha.in. |
| Testing | Vitest in Node; node:sqlite in-memory D1 adapters; provider/auth mocks; Playwright-style fixture scripts. |
| Backups | GitHub workflow supplied, operation unverified; D1 Time Travel platform capability; R2 backup bucket not configured in Wrangler. |

Versions above are the package major families; exact lock versions are listed in the dependency appendix. A read-only semver review found one mismatch: the API manifest requests @cloudflare/workers-types ^4.20251011.0 but the lock resolves 5.20261012.1. Existing installed tests/type checks pass, but clean installation is unverified and this mismatch needs resolution. See LOCKFILE_REVIEW.json. Recommended Node 24 follows the existing backup workflow and avoids older runtimes without node:sqlite.

## 3. Architecture and trust boundaries

![Current architecture](architecture.png)

The browser downloads public static files from Pages and calls the Worker API using VITE_API_URL. Firebase issues ID tokens; the Worker validates signature/issuer/audience/age using Google JWKS, then reads D1 for current role, block state and deletion tombstones. Frontend role guards improve navigation but do not authorize data.

The Worker owns private field projection, current property costs, credit allocation, upload validation and provider credentials. D1 triggers make grants/credit spends and admin adjustment history consistent within database transactions. A Durable Object serializes each IP-derived rate bucket. Cashfree checkout receives only an order session, never the secret key. Signed Cashfree events or authenticated server-to-server status reconciliation activate purchases.

An approved public photo URL does not imply publicly accessible object storage. The image endpoint checks current parent state and per-user/per-photo rules on every request. Browser original downloads already delivered cannot be technically recalled; admin locking controls subsequent requests and UI visibility.

### 3.1 Typical request paths

| Journey | Connection chain |
| --- | --- |
| Search | Home/SearchPage → lib/api → GET /v1/properties → bound SQL filters → publicProperty/listingPhotos/propertyAccess → result cards. |
| Sign-in | AuthPage → Firebase SDK → ID token → /v1/me → verifyFirebaseToken + D1 profile provisioning → accessSummary. |
| Owner submission | ListingEditor → become owner/profile → save DRAFT → compress/upload photos → full image order → PUT submit → PENDING_REVIEW. |
| Publish | Admin → authenticated review → image publication + approved revision/state + audit → public search and image route. |
| Paid access | PropertyDetail explicit button → POST unlock → DB balance/allocation triggers → reload property → refresh credits → authenticated photos/contact links. |
| Recharge | Plans → server-priced Cashfree order → session checkout → signed success/status → capture batch → subscription + credit lot → refreshed balance. |
| Admin deletion | People → confirmed UID → D1 PENDING tombstone/block/archive → Firebase delete → COMPLETE anonymization/revoke + audit; retry on failure. |

## 4. Project layout and connection map

Root package.json orchestrates npm workspaces. apps/web contains the client; apps/api contains API, auth/access/payment libraries and tests. migrations is the canonical schema evolution. scripts contains QA, public HTML rendering and several historically destructive sample/reset tools. docs contains previous manuals/reports/screenshots; security-audit contains the dated security assessment. .github/workflows/backup.yml is the only supplied GitHub automation. project-documentation is this audit output.

### 4.1 Important implementation files

| File/group | Responsibility and important connections |
| --- | --- |
| apps/web/src/main.tsx | React root/provider composition; connects AuthProvider, shortlist state and App. |
| apps/web/src/App.tsx | Public/protected routes, lazy loading, one-time reload for missing deployment chunks, common error screen. |
| apps/web/src/AuthContext.tsx | Firebase session/profile/access lifecycle; register/login/reset/Google/logout; profile and pack-expiry/focus refresh. |
| apps/web/src/firebase.ts | Public Firebase client initialization; actual environment values deliberately not copied. |
| apps/web/src/lib/api.ts | API base URL, Bearer header, JSON/binary request handling and typed ApiError. |
| apps/web/src/lib/hooks.ts | Cached config promise, page metadata, debouncing and sticky filter sizing. |
| apps/web/src/lib/shortlist.tsx | Server favourites + optimistic rollback; four-item localStorage compare; cross-tab storage sync. |
| apps/web/src/pages/*.tsx | Home, search, details, authentication, dashboard, owner editor, plans, admin, compare, contact and legal views. |
| apps/web/src/components/* | Layout, galleries/cards, authenticated images, credit display, admin grants, unlocked list, workspace shells and shared UI. |
| apps/web/src/lib/policies.ts | Shared business/policy/support copy; rendered in React and generated public HTML. |
| apps/api/src/index.ts | Middleware and primary routes: catalogue/profile/owner/review/payments/contact/images, cron and global errors. |
| apps/api/src/management.ts | Admin management APIs, workspace data/images, manual grants, credit adjustments, deletion and messages. |
| apps/api/src/lib/security.ts | Firebase JWT, profile load, auth/role middleware, crypto, Turnstile and RateLimiter. |
| apps/api/src/lib/access.ts | Property-specific grant decision, valid credit summary, trigger-backed unlock, cover/preview rules. |
| apps/api/src/lib/cashfree.ts | Server order, amount parsing, HMAC verification, exact attempt validation, capture/refund batches and reconciliation. |
| apps/api/src/lib/paymentAvailability.ts | Checkout flag + provider/credentials/mode guard; production refuses sandbox mode. |
| apps/api/src/lib/db.ts, land.ts, validation.ts | Public/private data projection, house/land mappings, field normalization and Zod constraints. |
| apps/api/src/lib/images.ts | Header-based JPEG/PNG/WebP dimensions; minimum longest side 480 px, upper dimension bounds. |
| apps/api/src/lib/firebaseAdmin.ts | Service-account project validation, signed OAuth exchange, UID-scoped provider deletion and token caching. |
| apps/api/wrangler.toml | Worker names, D1, environment vars, Durable Object migration and cron; no R2 binding. |
| scripts/render-public-pages.mjs | Build-time static policy/contact/home navigation content for review tools without JS. |
| apps/web/public/_headers, _redirects | CSP/HSTS/cache/Permissions-Policy and SPA rewrite. |

The complete inventory and function/route appendices below provide paths and line references. A symbol catalogue is an index, not a claim that every internal arrow callback is a separately documented API.

## 5. Implemented features and behavior

### 5.1 Catalogue, discovery and public display

Home loads latest and FREE listings plus locality suggestions. House sale/rent and Land sale are the supported forms. Database CHECK constraints still permit Apartment/Commercial from the original schema, but current form/API/search intentionally restrict to House/Plot; land rent is rejected. Do not advertise those old types as supported features.

Search parameters are URL-driven and debounced in SearchPage. API uses bound parameters, escapes LIKE wildcards in locality/title matching and selects sort SQL from an allow-list. Pagination is page 1–1000 and limit 1–24 (default 12). The newest order prioritizes is_premium then approval/create timestamps; no current Cashfree product directly assigns premium ranking. Free-only selects approved free_preview rows, not a count of owners.

Filters implemented: purpose/type/locality/title match, minimum bedrooms, min/max INR price, min/max square-foot area, furnishing, bike/car parking, selected amenities, tenant preference, pets, maximum deposit, available-by date. Plot-only filters include land type, road access, facing, boundary, approval, electricity, water, minimum road width and open sides. Null optional fields do not match filters requiring a value. API supports area_desc sorting even if a particular frontend control exposes only a subset. There is no full-text engine, geospatial radius search or external map API integration.

Property facts, cover, price, amenities and locality are public. Full description is actually redacted server-side until property access is allowed; earlier requirements asking for fully free descriptions were superseded. Private address and latitude/longitude are omitted from public property serializers even after a customer unlock. Paid phone/name fields require both access and a signed-in user. FREE descriptions/photos may be anonymous, but FREE contacts still require sign-in. Property detail also handles unavailable/archive state with 404, favourites, share API/clipboard and comparison.

### 5.2 Users, favourites and compare

Registration uses Firebase email/password, updates display name, patches the Vilha profile and sends a verification email. Google popup falls back to redirect when blocked. Password verification/reset is performed by Firebase, not D1. D1 stores profile/role/status and may retain old/imported synthetic accounts without a Firebase credential; seeing a row in People does not prove a working login exists. There are no plaintext password columns.

Favourites use favourites(user_uid,property_id), sign-in, approved-property checks and idempotent insert/delete. The client optimistically updates the heart and rolls back on API failure; saved properties load into the dashboard. Compare is a browser-local list of ID/title objects under vilha-compare, maximum four, synchronized across tabs; comparison facts come from the approved-only API, with the same access-aware projection. Compare is not a server-persisted account preference.

Dashboard aggregates saved properties, enquiries, access summary and owned listings. It exposes profile updates, listing management, purchase history and a separate unlocked-properties tab. Home, search quick categories and account navigation link to /dashboard?tab=unlocked. That list queries saved grants with no locked_at and approved properties, displays unlock dates and refreshes on focus. It is not inferred from shared owner phone numbers.

### 5.3 Owner listing workflow

The editor is a multi-step form with local draft persistence by UID/edit ID, dynamic fields, validation, photo preview, cover choice and a review step. It promotes an unrestricted CUSTOMER to OWNER through an authenticated endpoint; ADMIN keeps its role. A listing-restricted user can still browse but cannot create/edit through owner mutation routes.

The client saves a DRAFT first, uploads remaining compressed photos sequentially, fetches the actual stored image list, sends every image ID exactly once to select cover/order, then submits for review. Partial upload failures can be resumed using saved IDs. Phone is stored in the user profile and required on submission. The backend validates title 5–120, description 20–5000, positive integer minor-unit price, area, location/address, enums, number ranges and type-specific requirements. A direct API submission is not equivalent to passing the editor review; current API review does not enforce a minimum-photo count.

States: DRAFT → PENDING_REVIEW → APPROVED or REJECTED. Owner updates return a non-archived listing to DRAFT or PENDING_REVIEW and increment revision; formerly approved content disappears from public search until reapproval. Owner archive is supported. Admin restore changes ARCHIVED to PENDING_REVIEW, not directly live. Deletion-tombstone guards prevent republishing a deleted owner's listing.

Owner quotas are optional: owner_listing_limit_enabled and owner_free_quota determine when an active LISTING_ALLOWANCE subscription is required. Quota counts non-archived rows, including drafts. Extra listing use increments allowance_used during creation; archiving does not automatically replenish that historical allowance counter. There is no unconditional global draft or byte quota. The conditional reservation race is tracked in PENDING_TASKS.md.

### 5.4 House and land details

House fields include bedrooms/bathrooms, furnishing, cardinal facing and relative open sides FRONT/BACK/LEFT/RIGHT. Building extras cover age, floor, parking, lift/CCTV/geyser/power backup. House rent includes availability date, deposit, tenant preference and pets. Nearby places store named distances in km; coordinates and address remain private. House photos include FRONT_VIEW (Front View / House Entrance), HALL, BEDROOM, KITCHEN, BATHROOM, BALCONY, EXTERIOR and OTHER.

Land is stored as property_type=Plot and purpose=SALE. Required new-land fields are area, price, locality/address, land type and road access. Units are SQFT, CENTS (435.6 sq ft) and ACRES (43,560 sq ft); API verifies rounded conversion matches area_sqft. Optional fields include road width, paired length/width, eight-direction facing, number/directions of open sides, boundary, DTCP/CMDA/other/not-approved/unknown, electricity and water availability. API requires directions/count agreement and paired dimensions. Legacy plots lacking both new required fields can be edited without invented values when the old client omits them; newly supplied fields are validated. Switching types clears house-only/land-only values and normalizes photo categories. Land has one LAND photo group, not room categories.

### 5.5 Uploads, cover and photo visibility

Browser checkPhoto rejects undecodable files and longest sides below 480 px; marks below 1000 px as low resolution. preparePhoto re-encodes WebP or JPEG, scales to 2048 then 1600 as necessary, tries decreasing quality and strips EXIF through canvas. API independently checks actual magic bytes, maximum configured bytes (1,400,000), dimensions and MIME, but does not server-side re-encode or strip metadata. Supported formats are JPEG, PNG and WebP. HEIC/SVG/GIF are not accepted by this implementation.

Maximum ten non-DELETED images per property is enforced both in the handler and migration 0020's insert trigger, with a lower configured max allowed. Only DRAFT/REJECTED listing photos can be changed by owners. Full ordering prevents accidental partial-cover saves. The first PUBLISHED photo ordered by sort_order,id is always public, regardless of free_visible, starter credit setting or a user's manual admin lock.

For other photos: unlocked/admin/owner access and admin-selected FREE properties or preview rules determine visibility. free_visible true/false overrides the default for that photo; global free_photo_count has an effective minimum one. A user's adminLocked state overrides every additional preview, but never the cover. API returns locked=true and url=null for locked originals; frontend shows neutral/blur-like placeholders without downloading the original. PrivateImage and AccessImage fetch protected bytes with Bearer headers and object URLs. The ?protected=1 marker is not an access token.

### 5.6 Credits and property unlocking

![Property access and credits](unlock-flow.png)

Current entitlements key on (user_uid,property_id). A shared owner or phone never unlocks another property. Admin can set each credit_cost to 1–1000; free_preview makes it zero. The API accepts no customer-supplied price for an unlock. Simply clicking a locked photo or description prompt scrolls to the explicit unlock button, with reduced-motion support, and does not POST an unlock.

Initial grants are created once by a user-insert database trigger using settings.initial_property_credits. Fresh migration default is 4, configurable 0–1000. Existing accounts were deliberately initialized to zero in migration 0014; a separate historical script granted reset accounts credits. Changing the setting does not refill existing users. The latest historical production observation was 1 initial credit and 1 FREE property; this audit did not fetch live values. Initial/admin bonus credits do not expire.

Purchased credits have a separate credit_lots row per payment with remaining, expiry and revocation. accessSummary sums only unexpired, unrevoked lots. Trigger-based allocation spends earliest expiry first and non-expiring credit last; a cost can span lots. A unique grant prevents duplicate/concurrent repeat spending. Existing unlocks survive pack expiry and refund of unused credits, unless manually locked, property unavailable or the account is blocked/deleted. Plan validity is the spending window for unused purchased credits, not a timer on saved property access.

unlockProperty checks current access, updates a manually locked grant or inserts a new grant using server state, and converts INSUFFICIENT_PROPERTY_CREDITS to a user-facing credit error. The API requires an approved property, active owner and owner phone to record an unlock. Explicit free unlocks can be saved at zero cost. Privileged owner/admin access is not equivalent to a customer-purchased grant.

The frontend reloads the property after success, refreshes access and displays 'You unlocked this property!'. Phone and WhatsApp links are displayed only after signed-in access. WhatsApp uses wa.me and Call uses tel:, not masked calling or an in-app voice service. Enquiries are stored messages requiring unlocked access; clicking a link never auto-sends an enquiry.

### 5.7 Admin management

Admin.tsx loads listings, People, plans, payments, subscriptions, audit entries, messages and settings; AdminUnlocks separately paginates/filter-searches user/property grants. Most older management lists are capped at 100 or 200 and lack server pagination. Admin can approve/reject (reason required), archive/return/restore, permanently delete listings, mark FREE, set credit costs, and choose per-photo visibility.

People are fetched from D1, not by listing all Firebase accounts. Admin can block/unblock users, set CUSTOMER/OWNER roles, restrict listing creation, adjust credits and delete non-admin accounts with UID confirmation. Admin/self deletion and inappropriate role changes are rejected. Added/removed credits use a stable UUID operationId and immutable adjustment ledger; retries with a different customer, actor or delta conflict. Removal cannot exceed available unexpired credit and does not revoke existing unlocks. Added credit goes into the non-expiring initial/bonus lot.

Manual property lock uses optimistic unlock_version, saves lock actor/date and refunds nothing. Customer re-unlock spends the current cost again and increments history/version. Admin restore unlocks the same grant without charging/refunding credits; duplicate retries are recognized, stale requests conflict. The cover remains visible under either action.

Plan create/edit uses validated audience, name, description, amount, duration and allowance/credit limits. Purchased plans cannot be deleted; turn them off to retain history. Purchased snapshots on payments/subscriptions preserve benefits across future admin plan edits. Old disabled plans and legacy tables remain for history; their presence does not mean they appear in the public catalogue. Settings are audited, range-checked in /v1/manage/settings, with stale legacy alternatives still reachable by admins.

User deletion is a multi-system workflow, not a SQL DELETE: PENDING tombstone blocks user and archives properties before Firebase provider deletion; failure returns a retry action. COMPLETE anonymizes the D1 stub, nulls phone, revokes lots and deletes favourites while retaining relational/payment/audit history. Auth rejects tombstoned UIDs, triggers block reactivation, and late capture cannot revive credits. Bulk database rollback must never resurrect an identity already deleted in Firebase.

### 5.8 Contact, legal, UX and missing integrations

Contact stores validated topic/name/email/optional phone/message and a deterministic IP hash; optional Turnstile is verified server-side only when configured. Admin marks NEW/HANDLED; no outbound support email delivery is implemented. Enquiry statuses OPEN/REPLIED/CLOSED are owner-updated; this is a status workflow, not a live chat or recorded reply body.

About/Privacy/Terms/Refund/Delivery and support/grievance details come from policies.ts. Build-time static HTML mirrors those public pages. Policy wording is not proof that operational refund/support timelines are being met. Route metadata sets private screens noindex; route-error reload handles missing lazy chunks after a release. NavigationScroll saves per-history-entry scroll, starts new navigation at top and restores POP positions appropriately; hash targets and dynamic page heights are handled.

Not implemented as current features: app/masked calling, SMS/phone OTP verification, recurring Cashfree AutoPay mandates, payment-method eligibility calls, automatic invoice generation, automatic refund initiation, transactional owner notifications, geospatial/map services, R2 upload migration, CI test/deploy pipeline, general background payment reconciliation or comprehensive abuse caps. Roadmap recommendations are separated from shipped features.

## 6. Database and transactional implementation

The schema appendix is generated by executing all 21 migrations against an isolated in-memory SQLite database; integrity_check=ok and foreign_key_check found no violations. It is the expected migrated schema, not a production dump or confirmation that remote migration head is unchanged today. There are 26 application tables and 73 explicit schema objects (tables/indexes/triggers). Detailed columns/defaults/constraints/relationships and final SQL appear in the appendices.

Primary domains: users ↔ properties ↔ property_images/property_image_data; favourites and enquiries link users to properties; plans/payments/subscriptions track purchases; credit_lots and spend tables track credits; property_unlocks and versioned events track property grants; account_deletions blocks identity resurrection; contact_messages/audit_logs/settings support operations. Financial values use integer paise, dates are text ISO strings (some historical datetime defaults differ), and JSON/comma-separated fields are decoded through explicit enum maps.

Important relationships are real FK constraints where declared, not inferred everywhere. subscriptions.payment_id and payment_events.payment_id are text references in the original schema and are not declared FKs; audit actor/target IDs are intentionally not complete relational FKs. Composite grant keys cascade to spend/history tables when a property grant is removed. Owner/account rows are generally retained to respect payment/property references.

Legacy tables still present after fresh migration replay: contact_passes, owner_contact_grants, free_owner_contacts, property_access_grants, plus old contact/free settings and modes. Current access.ts does not use them to grant property-credit access. Some old triggers/settings remain. Scripts such as retire-owner-credit-settings.sql represent separate historical operations, not automatic application migrations. Do not delete historical data just to match a new diagram.

### 6.1 Critical transaction mechanisms

| Mechanism | Actual implementation |
| --- | --- |
| Signup allocation | new_user_property_credits AFTER INSERT users snapshots the setting once. |
| Initial paid unlock | BEFORE balance check → AFTER allocation over eligible lots → per-spend debit; unique grant key. |
| Manual re-unlock | Versioned UPDATE; balance checks incremental credit difference; re-unlock event and spends; debit trigger. |
| Admin restore | Increment version with zero spent delta; restore audit trigger; no refund. |
| Credit adjustment | Unique adjustment ID; negative balance check; earliest-expiry allocation; bonus credit upsert; audit. |
| Cashfree capture | Atomic db.batch changes payment, applies already-known refunds, inserts one subscription and one PURCHASE lot; unique payment references. |
| Full refund | Sum successful matching-attempt refunds, cap amount; REFUNDED status and lot revocation. Existing unlocks retained. |
| Account deletion | Start/complete triggers plus BEFORE reactivation/new-listing guards; retained UID tombstone. |
| Photo maximum | BEFORE INSERT trigger checks non-DELETED photos against MIN(10, configured maximum). |

SQL statements in TypeScript are parameterized through .prepare(...).bind(...). Some dynamic column/order pieces are built from fixed constants/allow-lists. The generated SQL catalogue records every literal prepare statement and its path/line, including template placeholders that are resolved at runtime; it is an index for review, not an executable migration script.

## 7. Cashfree integration, current gateway

### 7.1 Configuration and checkout

Production configuration selects CASHFREE, mode production, return origin https://vilha.in and PAYMENT_CHECKOUT_ENABLED=true. Development and staging select sandbox and keep checkout false. checkoutAvailable requires the enable flag, both credentials and a supported mode; production additionally refuses sandbox. This only checks configuration presence, not credential validity or merchant activation. The create-order handler separately validates the HTTPS return origin. Frontend config failures default to unavailable rather than granting access.

CASHFREE_APP_ID and CASHFREE_SECRET_KEY belong in Worker Secret bindings. The browser receives only provider, orderId, paymentSessionId, mode, amount in paise and INR currency. There are no credential values in this documentation. A historically exposed/plain-text secret needs rotation confirmation, even though the integration can technically read a plain env binding. See PENDING_TASKS.md.

Plans.tsx requires sign-in and a valid saved 10-digit Indian mobile number; otherwise it collects and patches the number before ordering. POST /v1/payments/order authenticates, checks active/unarchived plan and optional owner-plan setting, applies rate limiting (10/minute per IP bucket), creates a pending snapshot row and sends server-side POST /orders to Cashfree with API version 2026-01-01, a UUID idempotency header, INR rupees, real profile details and notify/return URLs. Client-supplied price/credit limits are ignored. Upstream timeout preserves the pending payment instead of assuming non-payment.

The SDK is lazily loaded from https://sdk.cashfree.com/js/v3/cashfree.js and opened with paymentSessionId and redirectTarget=_modal. Browser results cause server status checks only. A failed/closed checkout remains unconfirmed; manual Check payment status is available. A return URL /plans?cashfree_order_id=... resumes an authenticated status check without creating a new order. No frontend amount or success message grants a credit.

### 7.2 Server confirmation and fulfilment

GET /v1/payments/:orderId/status requires the purchasing account. For unconfirmed Cashfree records it conditionally reserves a persisted 5-second polling interval, fetches the provider order, checks order ID/amount/INR and only for PAID fetches successful payment attempts. Capture requires exact SUCCESS amount/currency and a valid provider payment reference. EXPIRED/TERMINATED orders can become FAILED; one failed attempt does not make a retrying order permanently failed.

POST /v1/payments/cashfree/webhook is public but authenticated cryptographically. It computes Base64 HMAC-SHA256 over timestamp + exact raw body and compares x-webhook-signature; timestamp format and body-length limits are checked. It never parses/re-serializes before signature verification. It accepts signed dashboard WEBHOOK probes with no entitlement, then matches real events by provider_order_id and stored mode. Only PROCESSED/IGNORED event hashes are duplicate-terminal, so a previous RECEIVED attempt can retry after a database failure. Amount/currency/order/payment identity are checked before capture. Large provider IDs are retained as strings; unsafe rounded numeric IDs are rejected.

capture performs an atomic D1 batch: set canonical payment reference/status if not refunded/revoked, apply any pre-existing matching refund, insert one ACTIVE subscription only for an ACTIVE non-deleted user, and insert one PURCHASE lot only for a property-credit subscription. Unique subscription/payment and credit-lot/payment constraints prevent repeated grants across status polling and webhook retries. Frozen purchased_name/mode/days/limit determine new benefits, not later plan edits. Validity starts at recorded capture processing time.

### 7.3 Refunds, failures and historical compatibility

REFUND_STATUS_WEBHOOK SUCCESS stores a unique cf_refund_id with actual payment attempt, amount and order. Partial refunds accumulate; full matching captured-payment refund sets REFUNDED and revokes the unused lot/subscription. A refund of a failed attempt does not revoke a different successful attempt. Refund before capture is recorded and applied before credit activation. Customer property grants already delivered are not refunded or erased automatically.

No refund initiation endpoint exists. The client/support must operate provider refunds and verify the available webhook subscription; refund delivery was not configured in the supplied event list. A future scheduled refund reconciliation is also absent. Payment events store hashes and processing state, not complete raw payloads; provider logs remain important for diagnostics.

Legacy razorpay_order_id remains NOT NULL; new Cashfree rows use a cashfree:<merchant-order-id> compatibility marker there. Real references live in provider_order_id and provider_payment_id, with provider=CASHFREE and cashfree_mode. Migration 0021 backfills old rows as RAZORPAY without rewriting history. Admin payment display uses provider-neutral references. The old verify endpoint and old webhook are retained for historical Razorpay handling and are not the current Cashfree verification mechanism.

### 7.4 Catalogue and merchant readiness

Fresh migration defaults (administrator may change them): INR49 / 2 credits / 24 hours; INR99 / 5 / 72 hours; INR149 / 8 / 120 hours; INR249 / 15 / 240 hours; INR349 / 20 / 360 hours. Public catalogue states taxInclusive=true; no separate GST computation/invoicing engine is implemented. Buy another pack at any time; unused credits do not extend beyond their own lot expiry. New top-ups do not merge expiry with the old pack.

Historical records show domain approval, a saved 2026-01-01 success/failed/user-dropped webhook, and production enablement on 21 October. The user later saw only card/netbanking; their UPI screen explicitly required Full KYC. Support said review was pending through an estimated 24 October and allowed interim transactions up to a cumulative INR50,000. These are merchant-provided historical statements, not a fresh guarantee of current limits or approval. No successful real purchase is recorded in the evidence reviewed. The eligibility API is not implemented; it can diagnose allowed methods but cannot activate a disabled merchant method.

Official references (checked 26 October): https://www.cashfree.com/docs/payments/online/web/redirect, https://www.cashfree.com/docs/payments/online/webhooks/signature-verification, https://www.cashfree.com/docs/payments/manage/payment-methods/overview. Provider activation, supported methods and commercial terms must be confirmed in the account.

## 8. Cloudflare environments and deployment

| Environment | Worker | D1 binding name | Checkout/mode | Allowed web origin |
| --- | --- | --- | --- | --- |
| Development | vilha-api-dev | vilha-development | false / sandbox | http://localhost:5173 |
| Staging | vilha-api-staging | vilha-staging | false / sandbox | https://contact-packages-staging.vilha.pages.dev |
| Production | vilha-api-production | vilha-production | true / production | vilha.in, www.vilha.in, vilha.pages.dev over HTTPS |

Wrangler compatibility_date is 2026-10-01. Each environment binds RATE_LIMITER to class RateLimiter; the v1 durable migration creates a SQLite-backed class. Cron 15 2 * * * runs at 02:15 UTC (07:45 IST), expiring subscriptions and deleting audit records older than 730 days. Credit summaries also compare expiry at read time, so they do not rely on the cron having run. No PHOTOS or BACKUP_BUCKET binding appears in the current file.

Frontend production is direct-upload Pages project vilha; static build output is apps/web/dist. API Worker is deployed separately; D1 migrations must precede code using new columns. Existing Firebase JSON config describes providers/authorized redirects, not a separate Firestore database or Firebase-hosted site. Firebase is identity infrastructure here, not the application property database.

Current server config uses workers.dev API/image endpoints. CSP also allows optional api.vilha.in/images.vilha.in but does not prove those hosts exist. CORS matches exact configured origins. Staging needs a separate frontend build with staging VITE_API_URL; do not assume a preview hostname automatically changes an already built production API URL. Old public Pages hashes may still be reachable; account protection settings are unverified.

### 8.1 Environment and secret inventory

| Name/group | Scope and purpose |
| --- | --- |
| VITE_API_URL | Public browser build API origin; defaults localhost:8787. |
| VITE_FIREBASE_API_KEY, AUTH_DOMAIN, PROJECT_ID, APP_ID | Public Firebase client config; not privileged server credentials. |
| VITE_TURNSTILE_SITE_KEY | Public optional CAPTCHA site key; pair with server secret. |
| VITE_RAZORPAY_KEY_ID | Legacy browser variable; current Cashfree session flow does not need it. |
| DB, RATE_LIMITER | Worker bindings configured in each environment. |
| ENVIRONMENT, ALLOWED_ORIGINS | Runtime environment/strict web origin list. |
| PAYMENT_PROVIDER, PAYMENT_CHECKOUT_ENABLED | Current gateway and purchase switch. |
| CASHFREE_MODE, PAYMENT_RETURN_ORIGIN | Sandbox/live selection and trusted HTTPS return base. |
| CASHFREE_APP_ID, CASHFREE_SECRET_KEY | Server Secret bindings for current Payment Gateway; never VITE-prefixed. |
| FIREBASE_PROJECT_ID | Worker token verification project; configured as a remote binding outside vars. |
| FIREBASE_ADMIN_SERVICE_ACCOUNT | Privileged server-only JSON credential for account deletion. |
| FIREBASE_WEB_API_KEY | Optional legacy/config type; verify need before provisioning additional values. |
| TURNSTILE_SECRET_KEY | Optional server CAPTCHA verification key. |
| ADMIN_BOOTSTRAP_TOKEN | One-time admin setup; remove once provisioned; disabled when absent. |
| RAZORPAY_KEY_ID, KEY_SECRET, WEBHOOK_SECRET | Legacy/history-only provider credentials if retained. |
| IMAGES_PUBLIC_URL | Image API base, not a public R2 bucket. |
| MAX_UPLOAD_BYTES, MAX_PROPERTY_IMAGES, DEFAULT_OWNER_QUOTA | Worker defaults; DB settings override selected limits, with API hard maximum ten photos. |
| PHOTOS, BACKUP_BUCKET | Types/partial hooks only; unbound in current Wrangler file. |

Actual contents of .dev.vars/.env.local/.env.production were not inspected. Do not copy values out of cloud settings to synchronize source. Wrangler may print plain vars in deployment diffs; secrets must use Secret bindings and command output must be reviewed/redacted.

### 8.2 Limitations and scale considerations

D1 stores bytes as well as metadata, so photos compete with transactions for database capacity and read/write budget. Current maximum image payload is below the platform's 2 MB row/BLOB limit. Cloudflare currently documents database size 500 MB Free / 10 GB Paid, queries per invocation 50 Free / 1000 Paid, 100 bound parameters and 30-second SQL duration; verify account tier before capacity decisions. Search makes per-property image/permission queries, so the Free budget is a practical risk. SQLite passing locally does not prove these platform limits. Reference: https://developers.cloudflare.com/d1/platform/limits/ (checked 26 October 2026).

## 9. Future R2 migration

R2 is not implemented as the active image upload backend. The complete proposed guide follows later in this document and is also R2_MIGRATION_GUIDE.md. Its key requirement is private object storage behind current Worker authorization, stable image URLs/IDs, additive metadata, checksum-verified bounded backfill, deletion outbox, dual-read/temporary dual-write and rollback for newly uploaded images. Merely adding PHOTOS would leave new uploads in D1 and would not repair all delete/read/approval branches. No R2 code or cloud changes were made during this audit.

## 10. API contracts and data flows

Responses generally wrap success under data; errors use error.message and often code/requestId. A 204 delete returns no JSON. ApiError preserves status/code for the UI. Public routes may use optionalAuthenticate, which rejects malformed/expired provided tokens rather than silently downgrading to anonymous. Admin/workspace middleware is registered in management.ts; primary owner/admin prefixes are protected in index.ts. Route ordering matters, e.g. /properties/compare appears before /properties/:slug.

| Area | Important endpoints and guard |
| --- | --- |
| Public | /health, /v1/config, /v1/plans, /v1/localities; catalogue/detail/compare use optional auth. |
| Member | /v1/me, profile, access, subscriptions, unlocked-properties; signed-in own UID. |
| Grant | POST /v1/properties/:id/unlock; explicit authenticated action with trigger-backed cost. |
| Contact/enquiry | /v1/contact optional auth + rate/optional CAPTCHA; property enquiry requires auth/access. |
| Owner | /v1/owner/* requires OWNER/ADMIN plus ownership SQL and listing restriction checks. |
| Workspace | /v1/workspace/* auth; detail/images enforce property owner or admin; enquiry updates require owner. |
| Admin | /v1/manage/* and /v1/admin/* require ADMIN; legacy endpoints still exist. |
| Payment | order/status require user; Cashfree webhook public signed; legacy verify/webhook historical only. |
| Image | /v1/images/* optional auth plus approved parent, publication and actual photo-level access. |

The full path/method/source-line inventory appears in Appendix C, including middleware rows. SQL catalogue links request implementations to tables. No OpenAPI generator or external API SDK contract file is present for Vilha itself.

## 11. Security review and historical reconciliation

Positive controls in current source: RS256-only JWT verification with issuer/audience/time checks, D1 role/session/block/deletion checks, ownership-bound queries, approved-only public data, explicit private-field serializers, scoped workspace reads, no-store protected images, bind-parameter SQL, allow-listed sort/enum columns, MIME/header/dimension upload inspection, credit checks in database triggers, idempotent financial/grant operations, exact HMAC provider verification, deleted-account guards, optional Turnstile and scoped Durable Object buckets.

Pages sends CSP, HSTS, nosniff, frame restrictions, referrer and payment permissions policies. API secureHeaders denies active content by default. API CORS is an origin allow-list, not a replacement for authentication; non-browser requests do not need CORS permission. Cashfree/Razorpay SDK hosts are allowed for current/history compatibility. No server-side email-verified or MFA requirement is enforced. Privileged account security at Firebase/Google must be confirmed independently.

Rate-limited application actions are Cashfree order creation (10/minute), enquiries (8/hour) and contact (5/minute), keyed by bucket/IP. Property unlocking, listing creation/upload/profile/favourites and legacy payment entry points do not have a general route limiter. Raw upload is buffered before full size rejection, and the webhook length check occurs after reading text, so platform/request-level caps remain useful. Max ten photos does not prevent unlimited drafts.

The 15 October security report recorded 117 assessment rows: 79 passed, 6 failed, 16 warnings, 13 untested, 3 not implemented. These categories are historical and are not the current unit-test count. Source changes since then fix archived-photo serving, harden cover/locked access, add DB photo-count limits, deletion guards, staging and Cashfree callback retries. The old report's claims that payments/staging do not exist are superseded. Historical TLS/DNS/dashboard claims were not rescanned in this audit.

Remaining risks and fixes are fully prioritized in PENDING_TASKS.md: resource exhaustion, previously exposed credential rotation, current KYC/UPI readiness, backup/Git baseline, owner quota race, unverified-email/admin MFA, legacy weak routes, local draft privacy, browser-only EXIF stripping, deterministic IP hashes, historical captured/expired payment UI and platform query limits. This is a source audit, not a penetration-test certificate. No exploit, fuzzing, production mutation or live infrastructure scan was performed.

## 12. Testing, evidence and verification limits

On 26 October 2026, safe npm test completed **113 passed, 1 skipped, 8 passing files**. The skipped test creates/deletes a real Firebase identity and is deliberately opt-in; its credential environment variables were removed from the test process. API, frontend and Vite-config TypeScript checks all passed using no-emit commands. Logs are LOCAL_TEST_RUN.txt and TYPECHECK_*.txt in this folder.

Current test files: marketplace (68), Cashfree (17), land (8), workspace (6), Firebase admin (5 including one skipped), security (5), image headers (3) and deleted auth (2). Parameterized cases explain the difference between the extracted test-title index and runtime total. Tests use actual migration SQL and a local SQLite adapter; Firebase verification is mocked in marketplace-style tests. Security/deletedAuth cover primitives, inputs and deleted-session behavior, not a fresh live Google token-verification certification. Provider requests are mocked in Cashfree tests. No true D1/R2 service, real issuer, browser native payment app or network timing guarantee follows from these passes.

Cashfree tests cover server pricing/phone/credentials/mode, upstream failure, every pack, snapshot preservation, forged/mismatched signature or amount, exact-body decimal signatures, duplicate/concurrent success, authenticated reconciliation, failed-attempt retry, top-up while existing validity remains, partial/full/pre-capture/other-attempt refunds, deleted/revoked account safety, canonical admin/member references and signed connectivity probes. Listing/access tests cover independent property unlocks, credits across lots, repeat/concurrent grants, FREE access, admin relock/restore, deleted owners, private descriptions/images/addresses, owner forms, photo limits and land backward compatibility.

Existing reports show six Cashfree fixture browser scenarios and ten property-credit/admin/scroll/upload scenarios at 375/1440 px, plus two land-form scenarios; earlier broad QA reports include 375/768/1440 screens. These are stored results, not rerun in this audit. Some browser scripts overwrite report.txt and screenshot files; names are not immutable run IDs. Old Cashfree release assertions expect disabled checkout/old policy wording, and older owner-contact/Razorpay assertions may be stale. Do not run every script against production to reproduce a historical count. Several seed/reset/provision/sample-recovery scripts are intentionally destructive and excluded.

Historical fixes include mobile menu visibility, dashboard overflow, one-photo gallery gaps, accessible password labels, explicit unlock scrolling/login top behavior, cover visibility after admin relock, admin restore and account-delete retries. The original security audit failures are preserved in the appendix and classified against current source. No local test failed in this audit; provider KYC/UPI, real checkout fulfilment, refund subscription, storage limits under load, Firebase MFA, disaster recovery and R2 remain unverified.

## 13. Developer setup and safe execution

Prerequisites: a modern Node runtime with node:sqlite (Node 24 recommended), npm, a browser, Cloudflare Wrangler login/least-privilege token for future authorized cloud work, Firebase project and optional sandbox Cashfree access. First reconcile the manifest/lock mismatch documented in section 2.1 and PENDING_TASKS.md, then validate npm ci from a disposable clean checkout; no clean install was performed during this audit. Use npm.cmd/npx.cmd on Windows when PowerShell script execution policy blocks .ps1 launchers. Do not copy a real production service account into public VITE configuration.

Create apps/web/.env.local from the public template using VITE_API_URL=http://localhost:8787 and the intended Firebase test project. Create apps/api/.dev.vars privately with the server FIREBASE_PROJECT_ID and only needed sandbox secrets. The root .env.example is documentation, not an auto-loaded Worker secret store. Existing developer environment files were not read here; establish their contents with the account owner securely.

```powershell
npm.cmd ci
npm.cmd run db:migrate:local
npm.cmd run dev
```

The first migration command changes local Wrangler D1 state only; inspect before running any seed helper. Vite serves port 5173; local API port is Wrangler's normal 8787. Development checkout is intentionally false; configure sandbox keys/mode and a controlled HTTPS return origin only for a deliberate payment test. Real Firebase auth requires networking/authorized domains; local mocks do not bypass actual API JWT validation.

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

The root build runs web Vite/static rendering, then Worker **dry-run** bundle; it does not publish. Standard npm run typecheck uses tsc -b and may write generated build-info; this audit instead used direct no-emit projects. No npm install/update/build/deploy was run against application dependencies during this documentation task. Python documentation libraries were installed outside the app source to generate these artifacts.

### 13.1 Future authorized deployment sequence

Review source and lockfile, run safe checks, record release/source hash and recovery bookmark, then migrate staging and deploy/test staging before production. Environment configs are non-inherited in several Wrangler sections; verify every binding. Commands below are runbook examples, not actions performed now:

```powershell
npx.cmd wrangler d1 migrations apply vilha-staging --remote --env staging --config apps/api/wrangler.toml
npx.cmd wrangler deploy --env staging --config apps/api/wrangler.toml
npx.cmd wrangler d1 time-travel info vilha-production --env production --config apps/api/wrangler.toml
npx.cmd wrangler d1 export vilha-production --remote --env production --config apps/api/wrangler.toml --output PRIVATE_BACKUP_PATH.sql
npx.cmd wrangler d1 migrations apply vilha-production --remote --env production --config apps/api/wrangler.toml
npx.cmd wrangler deploy --env production --config apps/api/wrangler.toml
npx.cmd wrangler pages deploy apps/web/dist --project-name vilha --branch main
```

Provision Secret bindings separately with wrangler secret put NAME --env production --config apps/api/wrangler.toml or the Cloudflare dashboard. Never put secret values in command history/vars or copy provider keys here. --keep-vars was used historically to preserve dashboard bindings; it is not a substitute for deliberate configuration management and can preserve unsafe plain variables. Review deployment diffs without exposing their values.

After deployment, check /health, /v1/config, catalogue, authentication, approved cover/locked originals, FREE flags, plan amounts, app asset version and one authorized sandbox workflow. A successful deploy command is not a paid-payment validation. Frontend config is promise-cached for the current browser session and HTTP-cached briefly; refresh after changing flags/settings. Preserve additive schema and payment/grant history when rolling back code.

### 13.2 Backup and recovery

D1 Time Travel retention is plan-specific (currently 7 days Free / 30 Paid); keep current bookmarks/exports and test a disposable restore. Historical bookmarks from a month ago may have expired. Never restore production merely to retrieve a deleted account: Firebase deletion and D1 tombstones must remain aligned. Preserve recent payments/unlocks with explicit provider reconciliation if an incident requires rollback.

The supplied daily backup schedule is 01:35 UTC (07:05 IST), but the workflow is not proven operational and omits the production environment on its D1 export command. It requires a client-owned GitHub repository, environment secrets, an existing private bucket, least-privilege access and a tested export/object upload. Current D1 export includes BLOB photos, making it sensitive and potentially large. After R2 migration, back up bytes and a manifest separately. Secret and Firebase identity recovery is separate from D1.

### 13.3 Troubleshooting

| Symptom | Check and corrective direction |
| --- | --- |
| Payment buttons unavailable | /v1/config paymentsEnabled, correct provider/mode, secret names, cached config and API reachability; flag alone is not activation. |
| Only cards/netbanking | Check Cashfree Full KYC and UPI eligibility/status; SDK integration does not restrict to those methods. |
| Debit but no credits | Do not pay twice; check authenticated order status, provider payment, webhook signature/version/event state and lot uniqueness. |
| Returning old paid order shows pending | CAPTURED with expired subscription can hit the UI gap tracked in pending tasks. |
| 401 after Firebase sign-in | Project/audience/domain, token age, blocked/revoked/deleted D1 row and unique-email provisioning conflict. |
| User in People but absent in Firebase | D1 profile history/synthetic user is not proof of a Firebase identity/password. Do not recreate deleted UIDs blindly. |
| Cover or extra image missing | Parent APPROVED, image PUBLISHED, public_key, retained BLOB, user access/admin lock and protected fetch headers. |
| Admin setting appears unchanged | Signup credits are one-time; config cached; cover always public; old DB max_upload_bytes is not API authority. |
| Upload fails | Actual format/magic bytes, dimension >=480, compressed bytes <=1,400,000, editable state and ten-photo trigger. |
| Quota/search works locally but fails live | Account plan and D1 query/bind/LIKE/row limits; SQLite has different platform constraints. |
| PowerShell npm denied | Use npm.cmd/npx.cmd instead of changing machine-wide policy. |
| Missing module after deploy | RouteError reload once; verify current assets and stale preview deployments. |

## 14. Current status and priorities

Implemented and locally tested: catalogue/access projection, property-credit ledger and triggers, admin adjustments/relock/restore, dynamic house/land forms, image validation/order limits, identity deletion safeguards and Cashfree mocked activation/refund flows. Frontend workspaces/favourites/compare/legal/support are implemented with historical browser evidence. Source configurations and release records support a Cloudflare Pages/Workers/D1 deployment, with current remote state not re-queried during this audit.

Partially complete/operationally pending: real Cashfree payment verification, Full KYC/UPI and refund subscription; backups, source repository baseline, production-size abuse/usage controls, verified-email/admin MFA and infrastructure settings. R2 has partial code hooks but the active uploader is D1. Recommendations and verified gaps are prioritized in PENDING_TASKS.md; no inferred provider approval or unrun test is labeled complete.

## 15. Roadmap and client handover

First secure credentials and establish provider/account readiness, then baseline Git and backup/restore, then abuse controls and transaction hardening. Deliver R2 only as a separate staged change with the detailed plan below. Consider notification, search, tax/invoice, accessibility and observability improvements after the client approves their business scope and cost. Current credit-based rules and sample inventory policy need explicit client acceptance.

Client handover must include account owners/roles and billing for Cloudflare, Firebase, Cashfree and domain registrar; private secret-transfer procedure; current merchant/KYC/refund status; code baseline and deployment IDs; D1 migration head and backup/restore evidence; genuine listing authorization/content policy; starter credits, FREE selection and catalogue; data retention/support/grievance commitments; open security tasks; and a recorded acceptance test. Do not hand over private keys in the Word/PDF or in AI context.
'''

# Derived appendices: exact schemas/routes/symbols, not manually invented inventory.
parts=[overview]
parts.append('\n## Appendix A. Complete source and evidence folder structure\n\nExcluded generated/dependency/cloud-state directories are explicitly listed in the inventory header. Private env file names are shown, values are not inspected.\n\n```text\n'+(P/'FOLDER_STRUCTURE.txt').read_text(encoding='utf-8')+'\n```\n')
parts.append('\n## Appendix B. Database dictionary, relationships and final schema\n\n![Core data relationships](database-relations.png)\n\nDiagram shows principal relationships only; the full 26-table dictionary/FK list below is authoritative.\n')
purposes={
'users':'D1 identity profile, authorization role/status and session cut-off; no passwords.',
'properties':'Listing facts, private location, lifecycle, visibility/cost and house/land extras.',
'property_images':'Photo metadata, staged/published keys, order, MIME, dimensions, category and free override.',
'property_image_data':'Current active image-byte BLOB storage keyed by image ID.',
'plans':'Editable catalogue and legacy disabled modes; integer minor-unit INR price.',
'payments':'Provider order/payment snapshots, processing status, revocation and refund totals.',
'subscriptions':'Purchase validity/allowance snapshot; not a recurring payment mandate.',
'payment_events':'Provider webhook hash/deduplication and processing state.',
'cashfree_refunds':'Idempotent successful refund allocations to provider payment attempts.',
'credit_lots':'Initial/bonus and purchased credit balances with expiry and revocation.',
'property_unlocks':'Current user/property grant, lock actor/date, version and cumulative spending.',
'property_credit_spends':'Initial grant allocations to credit lots.',
'property_unlock_events':'Versioned unlock history and lock timestamps.',
'property_reunlock_spends':'Lot allocations for later unlock versions.',
'credit_adjustments':'Admin adjustment operation ledger with reason/actor/delta.',
'credit_adjustment_spends':'Negative admin adjustment allocation to available lots.',
'account_deletions':'Durable PENDING/COMPLETE UID tombstone and anonymization workflow.',
'favourites':'Signed-in saved-property join table.',
'enquiries':'Customer/owner property message and simple workflow status.',
'contact_messages':'Website support/grievance submissions and handling status.',
'audit_logs':'Administrative/security/account history with target details.',
'settings':'JSON-valued administrator configuration with audit metadata.',
'contact_passes':'Legacy owner-contact subscription pass; not current property-credit access authority.',
'owner_contact_grants':'Legacy owner-based grants; retained history/schema.',
'free_owner_contacts':'Legacy free-owner selection/cap table; current admin/UI no longer uses it.',
'property_access_grants':'Legacy access grant table; current grants use property_unlocks.'}
for t in D['tables']:
    parts.append('\n### B. '+t['name']+'\n\n'+purposes.get(t['name'],'See final schema.')+'\n\n')
    parts.append(table(['Column','Type','Nullability','PK position','Default'],[[c['name'],c['type'],'NOT NULL' if c['notnull'] else 'nullable / PK semantics',c['pk_position'] or '',c['default']] for c in t['columns']]))
    if t['foreign_keys']:parts.append('\n'+table(['From','References','ON DELETE'],[[f['from'],f['table']+'.'+str(f['to']),f['delete']] for f in t['foreign_keys']]))
    else:parts.append('\nNo declared foreign key on this table; application references may still exist.\n')
    parts.append('\n```sql\n'+t['sql']+';\n```\n')
parts.append('\n### B. Indexes and triggers\n\nThese are the final objects after all migrations, including retained legacy objects.\n')
for obj in D['schema_objects']:
    if obj['type']=='table':continue
    parts.append('\n#### '+obj['type']+' '+obj['name']+'\n\n```sql\n'+obj['sql']+';\n```\n')

summaries=[
'Initial relational schema, approved/draft lifecycle, plans, payments, settings and indexes.',
'Configure the marketplace district as Villupuram.',
'Set owner free quota five and image maximum ten.',
'Original free/unlimited customer access modes and grants; historical model.',
'D1 property_image_data BLOB fallback; current uploader backend.',
'Support messages and public-cover configuration.',
'FREE properties, owner listing restriction/control switches.',
'House facing and relative open sides.',
'Rental terms, building amenities, nearby places and private coordinates.',
'Legacy owner-contact packs, pass/grant schema and five price points.',
'Legacy shared free-owner selection.',
'Plan archival and access-revocation markers.',
'Legacy free-owner capacity setting and trigger safeguards.',
'Property-credit lots, cost, spend allocation and user/property grants; preserve FREE flags.',
'Admin credit adjustments with balance/allocation/audit triggers.',
'Manual locks and versioned re-unlock history/spending.',
'Admin free restore and audit actor.',
'Firebase/D1 deletion tombstones, archive/block/anonymization triggers.',
'Deleted-account profile/listing/late-credit safety guards.',
'Land details/backward compatibility and transactional ten-photo limit.',
'Cashfree/provider-neutral payment references and refund ledger; preserve historical Razorpay refs.']
parts.append('\n### B. Migration sequence\n\n'+table(['Migration','Effect'],[[m['file'],summaries[i]] for i,m in enumerate(D['migrations'])]))
parts.append('\n### B. Fresh migration defaults versus production\n\nThese are seed defaults derived locally, not current remote values. Historical admin changes and standalone scripts can differ. In particular old contact settings survive fresh replay but current property access ignores them.\n\n'+table(['Setting','JSON seed value'],D['fresh_settings']))

parts.append('\n## Appendix C. Complete API and middleware path inventory\n\nAuthentication is inherited from prefix middleware as explained in section 10; USE rows are middleware, not callable business endpoints. Line numbers refer to the audited source snapshot.\n\n'+table(['Method','Path','Source'],[[r['method'],r['path'],r['file']+':'+str(r['line'])] for r in D['routes']]))
parts.append('\n## Appendix D. Function and symbol index\n\nIndex of named functions/classes and exported constants detected in the inspected TypeScript source. JSX/internal arrow callbacks are not exhaustively represented as independent functions. Important behavior is explained in sections 4–7.\n')
for file in sorted(set(f['file'] for f in D['functions'])):
    parts.append('\n### '+file+'\n\n'+', '.join(f["name"]+' (line '+str(f['line'])+')' for f in D['functions'] if f['file']==file)+'\n')

parts.append('\n## Appendix E. SQL query catalogue\n\nAll '+str(len(D['queries']))+' literal .prepare statements detected in application and test TypeScript, with source references. Includes fixture setup and assertions as well as current/legacy application queries; dynamic template expressions are source fragments, not literal executable SQL. Database-trigger queries are in Appendix B.\n')
last=''
for i,q in enumerate(D['queries'],1):
    if q['file']!=last:parts.append('\n### '+q['file']+'\n');last=q['file']
    parts.append('\nQuery '+str(i)+' — '+q['file']+':'+str(q['line'])+'\n\n```sql\n'+q['sql']+'\n```\n')
write('SQL_QUERY_CATALOGUE.md','\n'.join(parts[-(len(D['queries'])+10):]) if False else '# SQL query source index\n\n'+'\n\n'.join(q['file']+':'+str(q['line'])+'\n```sql\n'+q['sql']+'\n```' for q in D['queries']))

parts.append('\n## Appendix F. Tests and previous report evidence\n\n### F.1 Current test case index\n\nParameterized tests expand to more runtime cases than source titles. The authoritative current run is 113 passed, one skipped.\n\n'+table(['File / line','Test title'],[[t['file']+':'+str(t['line']),t['name']] for t in D['tests']]))
parts.append('\n### F.2 Previous evidence inventory\n\nAll '+str(len(D['reports']))+' available Markdown/JSON/text reports under docs and security-audit were inspected by extraction. External provider reference downloads are excluded from test evidence. Rows below identify original paths and selected status text; old outcomes are not reclassified as current. JSON files without verdict text contain snapshots/screenshots or read-only observations and require their dated context. Binary screenshots are listed in Appendix A. Repeated PASS lines are historical scenario labels, not additional fresh tests.\n')
for rp in D['reports']:
    lines=rp['evidence_lines']
    snippets='; '.join('L'+str(n)+': '+re.sub(r'\s+',' ',s)[:250] for n,s in lines[:3]) or 'No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.'
    parts.append('\n#### '+rp['file']+'\n\n'+str(rp['lines'])+' lines; '+str(len(lines))+' status-bearing lines. '+snippets+'\n')
parts.append('\n### F.3 Historical security findings reconciliation\n\n'+table(['ID','Current assessment'],[
['F-01','Open: creation/upload abuse and byte/draft caps absent.'],['F-02','Fixed in source: approved-parent join and no-store image serving.'],['F-03','Open: verification email sent, claim not enforced.'],['F-04','App policy absent; provider MFA unverified.'],['F-05','Partially fixed: Cashfree/image order safe parse; several legacy handlers remain.'],['F-06','Photo count fixed by 0020 trigger; owner quota race remains.'],['F-07','Open: legacy admin paths still have weaker validation.'],['F-08','Historical infrastructure result; custom API domain not configured in source; no new TLS scan.'],['F-09','Staging configured since audit; preview access protection unverified.'],['F-10','Local config still lists localhost; actual Firebase authorized-domain settings unverified.'],['F-11','Historical DNS result only; no new DNS inspection.'],['F-12','Historical advisory findings; versions inventoried, no fresh npm advisory scan.'],['F-13','Partially fixed: OR IGNORE/truncated names; email conflict still unresolved.'],['F-14','Open: deterministic contact IP hash.'],['F-15','Open: localStorage drafts retained on logout.'],['F-16','Fixed in current Cashfree path; legacy Razorpay RECEIVED retry gap retained.'],['F-17','Confirmed open: no Git commits/remote and backup not proven.'],['F-18','Open: metadata stripping in browser only.']]))

parts.append('\n## Appendix G. Exact dependency resolution\n\nDeclared package ranges and root-lock installed versions. These are an inventory, not a current vulnerability certification.\n')
lock=json.loads((R/'package-lock.json').read_text(encoding='utf-8'))
rows=[]
for pkg in ['package.json','apps/web/package.json','apps/api/package.json']:
    j=json.loads((R/pkg).read_text(encoding='utf-8'))
    for scope in ['dependencies','devDependencies']:
        for name,rng in j.get(scope,{}).items():
            resolved=lock.get('packages',{}).get('node_modules/'+name,{}).get('version','workspace/nested: inspect lock')
            rows.append([pkg,scope,name,rng,resolved])
parts.append(table(['Package file','Scope','Dependency','Declared','Lock version'],rows))
parts.append('\n## Appendix H. Proposed detailed R2 migration guide\n\n'+re.sub(r'^# ','### ',r2.strip(),count=1)+'\n')
parts.append('\n## Appendix I. Prioritized action register\n\n'+re.sub(r'^# ','### ',pending.strip(),count=1)+'\n')
parts.append('\n## Appendix J. Audit integrity and limitations\n\nSOURCE_HASHES.json records SHA-256 for every inspected non-secret source/evidence file. AUDIT_INVENTORY.json contains generated schema, route, function, query and report indexes. DERIVED_SCHEMA.sql is locally derived schema only. FOLDER_STRUCTURE.txt excludes dependencies/cloud-local state/build output and names private env files without reading values. The final verification compares these hashes after document generation. No remote provider console or production database was read during the audit. Test log timestamps are host output; the report date is the supplied Asia/Kolkata date, 26 October 2026.\n')
write('VILHA_COMPLETE_DOCUMENTATION.md','\n'.join(parts))

context=r'''
# Vilha — context for future ChatGPT/Codex sessions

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
'''
write('AI_PROJECT_CONTEXT.md',context)
print('Authored complete Markdown, AI context, pending register and R2 guide.')
