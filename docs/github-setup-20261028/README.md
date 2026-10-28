# Private source and backup setup — 28 October 2026

Repository: https://github.com/istin-dev/vilha-production. Created private under the client-requested `istin-dev` account. The initial reviewed production source and history were pushed, followed by the clean-install CI fix. `origin/main` is the tracked branch. Production payment records, credit balances and listing data were not changed by repository setup.

## Quality checks

`.github/workflows/quality.yml` installs from the lockfile under Node 24, audits dependencies, checks frontend/API types, runs API tests, builds the site and Worker, and tests the backup library. The [first actual clean Linux run](https://github.com/istin-dev/vilha-production/actions/runs/40621665405) correctly found that Node types were available locally but not declared directly. `@types/node` is now an explicit root development dependency; local type checks pass after the fix. The correction was pushed as `58a05c8`. Subsequent GitHub status requests were interrupted by connection timeouts and DNS refusal for `api.github.com` and `github.com`, so the corrected remote CI result is not yet verified. Workflow execution results must be checked in GitHub; file existence alone is not proof of a successful CI run.

## Source backups

`.github/workflows/backup.yml` has an independent source job that requires a private repository and `VILHA_BACKUP_KEY`, creates and verifies a Git bundle, encrypts it with the existing recovery key, and uploads only encrypted data plus a checksum manifest. Source snapshots retain 30 days. The daily schedule is 01:35 UTC (07:05 IST), with a manual Run workflow option.

The existing key was configured as a GitHub repository secret using public-key encryption. Its value was neither printed nor committed. A separate escrowed copy remains in the existing private local key location. Repository source itself is also pushed; source backups do not include ignored environment files, production data or provider credentials.

The initial automated attempt to dispatch a source-backup workflow was rejected by automatic approval review with only “blocked by policy” as its stated reason. The client was given the [manual workflow link](https://github.com/istin-dev/vilha-production/actions/workflows/backup.yml); the database job remains disabled. A first successful GitHub source-backup run and downloaded-artifact recovery must be verified before claiming end-to-end workflow backup verification. The scheduled source job is configured; no such verification is inferred from that configuration.

## Daily database backup — intentionally disabled

The client explicitly deferred Cloudflare API token setup. `DATABASE_BACKUPS_ENABLED=false` disables the database job, independently of the source job. `CLOUDFLARE_ACCOUNT_ID` and the backup encryption key are configured as repository secrets. `CLOUDFLARE_API_TOKEN` is not configured. The current Cloudflare OAuth session cannot create API tokens (403); its temporary session is not copied into GitHub secrets.

When the client supplies a dedicated token through GitHub repository secrets:

1. Store it as `CLOUDFLARE_API_TOKEN` in https://github.com/istin-dev/vilha-production/settings/secrets/actions. Do not paste it in chat or source.
2. Validate the required scoped D1 metadata/query/export access without modifying production rows.
3. Set the repository Actions variable `DATABASE_BACKUPS_ENABLED=true` only after credential validation.
4. Run the workflow manually and verify the encrypted database artifact by restoring it in isolation, checking all tables, photos and foreign keys.
5. Confirm the next scheduled run and its retention. Keep the recovery key separately escrowed.

The database job remains prepared and disabled until then. A local database export attempted during this setup failed on a network fetch; prior verified encrypted exports remain intact. No new export or off-device database recovery is claimed from that failed attempt. Source-backup or CI failures must not be addressed by enabling database access or changing payment/credit data.
