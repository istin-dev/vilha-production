# Client handover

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
