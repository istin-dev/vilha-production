# Client handover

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
