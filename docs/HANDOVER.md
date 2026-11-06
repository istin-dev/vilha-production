# Client handover

## Update — 6 November 2026

- New admin tools are live: revenue chart and CSV exports, member details and edits, admin listing edits, feature/promote a listing for N days, listing statistics (views, enquiries, saves), "Report this listing" with a Reported listings tab, paginated search on every admin table, and a site-wide notice banner. See the "Admin tools" section of `ADMIN_MANUAL.md`.
- Production deploy done: migration `0029_admin_tools.sql` applied, API version `3f08289c-1934-4b46-87e2-d31cad209ada`, website deployed to Pages. Live checks passed (site, config, listings, plans, admin endpoints refuse visitors who are not signed in).

## Update — 5 November 2026

- **First real Cashfree payment verified.** The owner temporarily set a plan price to ₹1, completed a live purchase and confirmed the money settled to the merchant bank account. Plan prices were restored afterwards (live `/v1/plans` checked: ₹49 / ₹99 / ₹149 / ₹249 / ₹349). This supersedes the "no successful real Cashfree purchase" note below.
- All source, migrations 0026–0028 (owner referrals) and documents committed and pushed to `istin-dev/vilha-production` (`main`, commit `0702fd1`).
- **Daily database backups enabled.** A Cloudflare API token `vilha-github-backup` (account-scoped, D1 Read + D1 Write only, required by `d1 export`) was created in the owner's logged-in dashboard and stored directly as the GitHub secret `CLOUDFLARE_API_TOKEN`; its value was never displayed or saved elsewhere. Manual run #10 of "Verified encrypted backups" (run 42083340647) succeeded: source backup and production database backup (export, recovery rehearsal, encryption) both passed and 2 encrypted artifacts were stored (30-day retention). Schedule: daily 01:35 UTC (07:05 IST). Earlier scheduled runs #7–#9 failed only because the token was missing. Photos in R2 are not included in this backup. Follow-up: GitHub warns the workflow actions target deprecated Node.js 20; bump action versions before GitHub removes it.
- Still open before full transfer: deploy the pending admin-console fixes, confirm the Cloudflare Workers plan, 2-step verification on all client accounts, rotate the previously exposed Cashfree key, update the address on the Cashfree merchant record, optionally enable Turnstile.

## Current handover — 28 October 2026

The website is deployed at https://vilha.in with active Cashfree production checkout, current business/support/policy content, a public Demo help centre and no public sample listings. See [the launch report](launch-20261028/README.md) for tested versions and limits. The merchant clarified that no successful real Cashfree purchase has yet been verified and explicitly prohibited changes to production payment records or credit balances; verification remains source/fixture review and read-only production inspection.

The client subsequently requested a new repository under `istin-dev`. Created and verified the private repository https://github.com/istin-dev/vilha-production, configured it as `origin`, and pushed the reviewed source. The earlier `vilhainofficial-wq` repository was inaccessible and is no longer the active remote. The first clean Linux CI run exposed an undeclared Node type dependency; it was added explicitly before pushing the fix. See [GitHub setup](github-setup-20261028/README.md) for current workflow status.

Quality checks and daily encrypted source backups are configured and their first successful GitHub runs are verified. The downloaded source-backup artifact passed checksum, authenticated decryption, offline-clone and expected-revision checks. Repository secrets contain the existing backup encryption key and Cloudflare account ID, without exposing their values. Per the client's instruction, daily D1 backups remain disabled (`DATABASE_BACKUPS_ENABLED=false`) until a dedicated `CLOUDFLARE_API_TOKEN` is supplied; the database job was confirmed skipped. The workflow uses repository secrets; the attempt to create a separate production environment returned HTTP 422, so no environment-level setup is claimed. Both Cashfree bindings are Secrets, but merchant-side rotation of the historically exposed key remains separate work.

The checklist below is historical; district, domain, published identity and Cashfree integration are already configured. R2 is future optional storage work, not a dependency for the current D1-photo deployment.

## Information still required

- Approved Villupuram localities to offer in search suggestions
- Legal business name, address, phone, support/grievance emails and logo/brand approval
- Final domain and current DNS host
- Approved privacy, terms and refund policies
- Free listing quota, photo limits, retention periods and premium plan/pricing decisions
- Invitations to the client-owned GitHub, Cloudflare, Firebase and Razorpay accounts
- Choice of contact inbox/delivery provider and backup destination

## Account and secret inventory

Client-owned: domain registrar/DNS, Cloudflare zone/Pages/Workers/D1/R2, Firebase project, GitHub private repository, Razorpay merchant account, alert inbox and billing method. Secrets: `FIREBASE_PROJECT_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `TURNSTILE_SECRET_KEY`, temporary `ADMIN_BOOTSTRAP_TOKEN`, CI `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`. This document intentionally contains no values.

## Acceptance checklist

- Client approves brand, district, content, policies, limits and prices
- Client admin can sign in with MFA where supported and complete all admin tasks
- Customer, owner, admin, payment, upload and recovery staging evidence is accepted
- Production URLs, DNS, HTTPS, Firebase domains and Razorpay test/live separation are verified
- Alerts, billing notifications, backups and a restore drill are client-owned and tested
- Repository, lockfile, migrations and all documentation are in the private client repository
- All temporary access and bootstrap secrets are removed; outgoing collaborators are removed

## Maintenance ownership

After acceptance, the client is responsible for provider billing, dependency/security updates, reviewing logs/alerts, moderation, support, legal policies, account access reviews, backup/restore drills, domain renewal and incident response. Arrange a maintenance provider before launch if the client will not perform these tasks.
