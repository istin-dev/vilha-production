# Operations, backup and restore

Cashfree is the current payment gateway. Photos currently live in Cloudflare D1 BLOBs; R2 is not enabled. Read [the current recovery runbook](reliability-20261026/README.md) for commands, private artifact/key locations, recovery evidence and remaining setup.

## Daily checks

- Check Workers exceptions, Durable Object failures, D1 storage/query usage, Pages deployments and Firebase authentication errors.
- Review Cashfree payment/webhook failures and `audit_logs`. Never grant credits by changing payment status manually.
- Scheduled Cashfree order/refund reconciliation runs every five minutes; review safe checked/failed counters. Admin Payments provides a rate-limited manual recheck. This covers bounded recent orders, not every historical record indefinitely.
- Expired subscriptions are marked nightly. Credit/access checks also enforce expiry at request time.
- Monitor upload-limit errors and storage before raising safety settings. Archive does not delete photo bytes.
- Review backup workflow failures and artifact retention after GitHub setup. A configured YAML file is not a verified backup run.

## Backup and recovery

Production D1 export/restore has been tested with all 26 tables and photos; a separate cloud drill also verified Time Travel. Encrypted backups and the separate recovery key currently reside outside the source checkout. Copy encrypted artifacts off-device and escrow the key separately. GitHub automation requires the private remote and production environment secrets before it can run. Artifacts retain 30 days; configure failure notifications and periodic restore drills.

Restore into a new unbound database first, compare table checksums and photo access, and prepare a reviewed binding switch. Never test recovery by overwriting production. Save the current bookmark/export before any incident action. D1 recovery does not restore deleted Firebase accounts or reverse payment-provider actions. Large photo BLOBs and signup-credit triggers require the supplied portable recovery format rather than naive trigger-first raw SQL replay.

## Incident response

1. Restrict the affected route or payment checkout without deleting evidence.
2. Preserve logs, a Time Travel bookmark and a current encrypted export.
3. Rotate the affected secret and verify replacement bindings securely.
4. Recover in isolation, verify business flows, then perform a reviewed switch and record the incident.

Future R2 migration and object-backup requirements remain in `project-documentation/R2_MIGRATION_GUIDE.md`; they are not implemented by this release.
