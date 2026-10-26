# Reliability release — 26 October 2026

This is a post-audit implementation report. It supersedes the corresponding findings in the earlier documentation snapshot; historical reports retain their original dates. Cashfree is the current gateway. No real charge/refund was initiated, no customer credits were reset, and production was never restored during testing.

## Implemented and released

- Cashfree: scheduled reconciliation every five minutes, bounded to eight rotating recent (90-day) orders per run. Server-to-server status checks recover successful purchases when the browser closes or a webhook is missed. Captured orders are checked for successful refunds using the provider API. Existing amount/currency/reference validation, idempotency, revoked-account guards and credit activation are shared with webhook processing. A failed provider request does not block the rest of the batch. Admin > Payments > Recheck Cashfree payments runs the same checks, limited to two requests/minute/IP. The scheduler is a bounded fallback, not a guarantee for every historical order or refund older than 90 days. No refund-creation feature was added.
- Plans distinguishes captured-but-expired purchases from awaiting-payment orders. Checking an order never creates another charge.
- Uploads: actual streamed body size is bounded before buffering, including missing or misleading Content-Length. Maximum 1,400,000 bytes/photo and existing ten-photo limit remain. Authenticated owner mutation limits are separate per account and IP: new listings 10/30 per hour, photos 60/180 per hour, PUT/PATCH edits 120/360 per hour. Rate-limit service failure blocks the mutation.
- Migration `0022_upload_safety_limits.sql` adds atomic database ceilings: 20 draft/rejected properties and 50 non-archived listings per owner; 50,000,000 stored photo bytes per owner; 350,000,000 total. Admin > Settings > Storage and safety can change these validated limits. MB means decimal 1,000,000 bytes. Existing records are retained, even if a new lower limit would be exceeded. Archiving releases listing slots, but does not delete stored photo bytes. This safety cap does not resolve the separate commercial paid-listing reservation race.
- Database backups now export with the explicit production environment, restore and compare every table, create portable SQL, then encrypt using AES-256-GCM. Data is inserted before triggers are recreated, avoiding automatic signup-credit duplication. Large BLOBs are restored in chunks to meet D1 statement limits. Plaintext temporary files are removed; keys and backups stay outside Git.
- Git backup tooling creates an encrypted, verified source bundle from committed branches/tags. It deliberately excludes unrelated Codex tree refs. An offline clone verifier checks the revision and absence of private files.

Implementation: `apps/api/src/lib/cashfree.ts`, `apps/api/src/lib/uploadLimits.ts`, `apps/api/src/management.ts`, `apps/api/src/index.ts`, `apps/api/wrangler.toml`, `apps/web/src/pages/Admin.tsx`, `Plans.tsx`, migration 0022, `scripts/backup/`, `.github/workflows/backup.yml`.

## Verification

| Check | Result / evidence |
|---|---|
| Full check | 124 API tests passed, one opt-in real identity test skipped; API/web type checks, builds and Worker dry run passed. `final-check.txt` |
| Backup library | Three tests passed: authenticated encryption/tamper rejection, large-BLOB and trigger-safe recovery, invalid foreign keys. `backup-tests.txt` |
| Browser fixtures | 20 scenarios passed at 375/1440px: ten existing property/admin flows (`../qa-property-credits/report.txt`), six Cashfree checkout flows (`../qa-cashfree-checkout/report.txt`), four new safety/expired-payment flows (`browser/report.txt`). Provider, identity and account data are fixtures. |
| Install graph | `npm ci --ignore-scripts --dry-run` passed after synchronizing workers-types manifest/lockfile. This was not a clean install. Local Node 22 emits Firebase engine warnings; use Node >=24.12 for setup/CI. |
| Database recovery | Actual encrypted production export restored into a new, unbound Cloudflare D1 database; all 26 table fingerprints and 4,229,968 photo bytes matched. Quick-check and foreign keys passed. A test marker was deleted and recovered with Time Travel. Temporary database deleted. `cloud-recovery.json` |
| Recovery harness correction | First attempt used unsupported D1 integrity_check; changed to quick_check and repeated successfully. Both disposable targets were deleted. `cloud-recovery-attempt1.json` preserves this history. |
| Post-release backup | 26 tables verified, source counts matched, portable photo recovery and simulated-loss recovery passed. Backup dated 17:08:14 UTC, 26 October. |

Fixture scrolling test now waits for the loaded Plans heading and actual top position instead of assuming a fixed 200ms load time. Application scrolling was unchanged in this release.

## Deployed versions

- Production Worker: `53d891ed-b82c-483e-b44f-a1aa04d6670b`.
- Staging Worker: `d44c2c9e-46ae-442a-990e-85bd708dbc6f`.
- Pages: `7a4a6ef5`, https://7a4a6ef5.vilha.pages.dev and https://vilha.in.
- Migration 0022 applied to both databases. Production `/health` and public configuration passed. Cashfree production checkout remains enabled. Initial signup credits remain the administrator's existing value, **1**; FREE property count remains **1**.
- Live scheduled reconciliation at 17:10 UTC completed with outcome ok, configured true, five selected, five checked, zero failures and no provider errors (`payment-live.json`); it does not prove a customer paid. No captured Cashfree purchase had been observed at the start of this task.

## Backup locations and recovery instructions

Private artifacts: `C:\Users\istin\AppData\Local\Vilha\backups\2026-10-26`.
Separate key file: `C:\Users\istin\AppData\Local\Vilha\keys\production.backup-key`. Never paste its contents, commit it, or store it with backup artifacts. Losing the key makes encrypted backups unrecoverable. These local copies are not an off-device backup.

From the repository root, run commands below using private paths. `<backup>` and `<manifest>` must belong to the same artifact; source bundles use a different manifest from database snapshots.

```powershell
node scripts/backup/backup-production.mjs --output <private-directory-outside-repo> --key-file <separate-key-file>
node scripts/backup/verify-backup.mjs --backup <database.backup.enc> --manifest <database.manifest.json> --key-file <separate-key-file>
node scripts/backup/cloud-recovery-drill.mjs --backup <database.backup.enc> --manifest <database.manifest.json> --key-file <separate-key-file> --report <sanitized-report.json>
node scripts/backup/check-git-files.mjs
node scripts/backup/backup-git.mjs --output <private-directory-outside-repo> --key-file <separate-key-file>
node scripts/backup/verify-git-backup.mjs --backup <source.backup.enc> --manifest <source.manifest.json> --key-file <separate-key-file>
```

The cloud drill incurs small Cloudflare operations and creates/deletes only a randomly named `vilha-recovery-drill-*` database, never the application databases. Do not adapt its target to production. For a genuine incident, first preserve the current database/bookmark, decrypt into a restricted location, restore to a separate database, verify contents and permissions, then plan an explicit reviewed binding switch. D1 recovery does not restore deleted Firebase identities or external provider state. Today images are D1 BLOBs, so the export includes them; R2 is not enabled and no image-storage migration was performed.

## Remaining external steps and known limits

1. A real successful Cashfree purchase is still required to verify the complete live gateway → webhook → credits → property unlock journey. Record the order ID, confirmed amount/status, webhook processing, single credit grant and repeated refresh behaviour. Do not infer this from fixture tests or a configured gateway. No payment was initiated for the user.
2. Supply an empty **private** client-owned GitHub repository URL. No remote was configured at the beginning of this work. A local commit and verified encrypted source bundle protect the current checkout, but cannot provide off-device recovery by themselves.
3. Push reviewed source and configure GitHub environment `production` with secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `VILHA_BACKUP_KEY`. Scope the token to the required D1 export/read operations in the Vilha account. Use the same securely escrowed 32-byte base64 recovery key, not a new value for each run. Run the workflow manually and verify/download/decrypt its artifacts before relying on its daily 01:35 UTC schedule. Retention is 30 days. Keep a separate protected copy of the key and selected encrypted backups outside the GitHub account. Workflow execution has not yet been proved on GitHub.
4. Rotate the previously exposed Cashfree production key and replace its plaintext Worker variable with a Secret. The user previously chose to continue with the current key; it was neither printed nor rotated here. Confirm merchant KYC/UPI enablement with Cashfree separately.
5. R2 remains future work; no billable storage feature was enabled. Database ceilings reduce risk but are not a billing guarantee. Backups are point-in-time snapshots; at daily frequency potential loss is approximately one day plus any failed-run interval. Configure failure notifications and periodically rehearse recovery.
6. Other audit findings still apply: commercial listing-quota concurrency, legacy admin validation paths, email verification/MFA policy, EXIF/privacy handling, query/subrequest budgets, search-pattern limits and dependency review. See `project-documentation/PENDING_TASKS.md`. This release is not a claim that every historical security finding is closed.

## Rollback

Preserve a fresh backup and logs first. Migration 0022 is additive and must not be rolled back by restoring production over subsequent customer activity. A compatible older Worker can leave the safety settings/triggers in place; it will lose friendly cap errors, streaming guards and reconciliation. Coordinate frontend/backend versions. Use the deployed versions above as the new forward baseline, and previous version records in `docs/DEPLOYMENT.md` for incident analysis. Do not delete credit/refund ledgers or replay paid events by editing SQL.
