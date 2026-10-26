# Vilha — Security Fix Plan

No fixes have been applied. Each item references the finding in `SECURITY_FINDINGS.md`. Effort is a rough estimate for a developer familiar with the codebase.

## 1. Critical

None found.

## 2. High — fix before handover / wider promotion

| # | Finding | Action | Effort |
|---|---|---|---|
| 1 | **F-01** Unrestricted listing creation and photo uploads | a) Hard cap of non-archived listings per owner even when paid limits are off (e.g. 20) and a per-owner photo-bytes cap. b) Durable-Object rate limits per user and per IP on `POST/PUT /v1/owner/properties*` and photo upload. c) Turnstile on sign-up/first listing (needs a Turnstile site + secret key) or a Cloudflare WAF rate-limit rule on `/v1/owner/*`. d) Daily cleanup of drafts untouched for 30 days. e) Cloudflare usage notification on D1 storage. f) Plan the move of photos to R2. | 0.5–1 day (a–c), R2 move 1–2 days |

## 3. Medium

| # | Finding | Action | Effort |
|---|---|---|---|
| 2 | **F-02** Photos public after archive/return/edit | Add `JOIN properties … AND p.state='APPROVED'` to the image route (and R2 path), shorten cache to `max-age=86400` without `immutable`; add regression test | 1–2 hours |
| 3 | **F-03** Email verification not enforced | Require `email_verified` (Google accounts are verified) for listing submit, enquiries and payments; UI message + "resend verification email" | 2–4 hours |
| 4 | **F-04** No admin MFA | Immediately: protect the admin Google/email account with 2-Step Verification. Then: Firebase TOTP MFA (Identity Platform — check pricing) and require a second factor in the token for ADMIN routes | 1 hour (account) / 1 day (enforced MFA) |

## 4. Low

| # | Finding | Action | Effort |
|---|---|---|---|
| 5 | F-05 Malformed JSON → 500 | `.catch(() => null)` + 400 on the six routes; or shared body parser | 30 min |
| 6 | F-07 Legacy admin endpoints | Delete `/v1/admin/overview`, `/properties/pending`, `/plans`, `/settings/:key` (UI uses `/v1/manage/*`) | 30 min |
| 7 | F-08 API on workers.dev | Add `api.vilha.in` custom domain; update `VITE_API_URL`, CSP and `IMAGES_PUBLIC_URL`; set `workers_dev = false` | 1–2 hours |
| 8 | F-11 DNS hardening | Enable DNSSEC (Cloudflare + DS at Hostinger), CAA, `v=spf1 -all`, DMARC `p=reject`, null MX | 30 min |
| 9 | F-10 `localhost` authorised domain | Remove from the production Firebase project; separate dev project | 15 min |
| 10 | F-09 Old deployments / no staging | Delete old Pages deployments (keep 2–3), deploy staging Worker + staging frontend on the staging D1 | 2–3 hours |
| 11 | F-06 Check-then-insert races | Conditional `INSERT … SELECT … WHERE count < limit` and check `meta.changes` | 1 hour |
| 12 | F-13 Provisioning conflicts | Truncate names; handle email conflicts explicitly and log them | 1 hour |
| 13 | F-15 Drafts in localStorage | Clear `vilha-draft-*` on logout | 15 min |
| 14 | F-14 IP hash | Keyed HMAC with a Worker secret, or drop the column | 30 min |
| 15 | F-16 Webhook retry handling | Only skip `PROCESSED`/`IGNORED` events as duplicates (before enabling payments) | 30 min |
| 16 | F-12 Dev dependencies | Remove unused `@cloudflare/vitest-pool-workers`; upgrade vitest to 5.x | 1 hour |
| 17 | F-17 No version control | Commit to the client's private GitHub repo, protect `main`, configure backup workflow secrets, run it once | 1 hour |
| 18 | F-18 Server-side metadata | Strip EXIF/XMP server-side (or Cloudflare Images) | 0.5–1 day |

## 5. Hardening recommendations (not findings)

- Install and run Semgrep, Gitleaks, OSV-Scanner and an OWASP ZAP baseline in CI (approval needed for installation).
- Restrict the Firebase web API key to `vilha.in`, `www.vilha.in` and `vilha.pages.dev` referrers in Google Cloud Console.
- Configure Cloudflare WAF managed rules and Bot Fight Mode on the zone once the API is on `api.vilha.in`.
- Add `Cache-Control: no-store` to all authenticated JSON responses (defence in depth).
- Add an HSTS `preload` directive once all subdomains are HTTPS-only, then submit to the preload list.
- Turn on Workers observability/log retention and a Cloudflare notification for Worker error-rate spikes.
- Perform and document a D1 Time Travel restore drill on the staging database.
- Remove the `[Sample]` listings and the sample owner before public launch (`scripts/sample-data/remove-samples.sql`).

## Suggested order

1. Same day: F-04 (2-Step Verification on the admin account), F-11 (DNS records), F-10, F-02.
2. Before handover: F-01, F-03, F-05, F-07, F-15, F-17.
3. Next iteration: F-08 (api.vilha.in), F-09 (staging), F-06, F-13, F-14, F-12, F-18; F-16 before enabling payments.
