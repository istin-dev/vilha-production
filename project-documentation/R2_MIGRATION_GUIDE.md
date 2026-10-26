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
