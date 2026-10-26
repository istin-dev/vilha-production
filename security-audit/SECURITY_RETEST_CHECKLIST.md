# Vilha — Security Retest Checklist

Use after fixes are deployed. Production checks must stay low-volume and read-only; anything that writes data runs on staging or in the local harness.

How to re-run the existing evidence:
- Harness: copy `security-audit/evidence/security-harness.test.ts.txt` to `apps/api/test/zz-security-audit.test.ts`, run `npx vitest run test/zz-security-audit.test.ts` in `apps/api`, then delete the copy. Update the `[FINDING]` tests to expect the fixed behaviour.
- Production read-only checks: `node security-audit/evidence/runtime-prod-checks.mjs > security-audit/evidence/runtime-prod-results.json`.

## High

- [ ] **F-01** — Harness RES-01: requests beyond the per-owner cap return 409/429; uploads per hour are throttled.
- [ ] **F-01** — Staging: a scripted burst of 50 uploads from one account is throttled; a second IP/account is throttled independently.
- [ ] **F-01** — Turnstile (if chosen): sign-up / first listing without a valid token is refused server-side.
- [ ] **F-01** — Cloudflare usage notification for D1 storage is configured (screenshot of the notification settings).

## Medium

- [ ] **F-02** — Harness VIS-03: photo URL returns 404 after archive and after "return for changes"; 200 again only after re-approval.
- [ ] **F-02** — Production (read-only): on a `[Sample]` listing, archive it in the admin console, fetch its former photo URL → 404, restore it.
- [ ] **F-03** — Unit test: token with `email_verified:false` → 403 on listing submit and enquiries; Google sign-in still works.
- [ ] **F-03** — Staging: new email/password account cannot submit a listing until the email link is clicked.
- [ ] **F-04** — Admin account shows 2-Step Verification enabled; if MFA is enforced in code, an admin token without a second factor gets 403 on `/v1/manage/users`.

## Low

- [ ] **F-05** — Harness ERR-01 expects 400 (not 500) on all six routes.
- [ ] **F-06** — Staging: 20 parallel uploads to one draft store at most the configured limit; with the owner limit on, parallel creates never exceed the quota.
- [ ] **F-07** — Legacy `/v1/admin/overview`, `/properties/pending`, `/plans`, `/settings/:key` return 404.
- [ ] **F-08** — `openssl s_client -tls1_1 -connect api.vilha.in:443` fails; site uses `api.vilha.in`; the workers.dev URL no longer serves the API; CSP updated; production checks still pass.
- [ ] **F-09** — `https://c554779b.vilha.pages.dev` returns 404 (or Cloudflare Access); a staging deployment uses the staging API and database.
- [ ] **F-10** — Firebase project config no longer lists `localhost` (`FB-project-config` check).
- [ ] **F-11** — DoH queries show DS (AD=true), CAA, `v=spf1 -all`, `_dmarc` p=reject and null MX.
- [ ] **F-12** — `npm audit` reports 0 advisories; `npm test` still passes.
- [ ] **F-13** — Unit test: duplicate email / 200-character name no longer locks the user out.
- [ ] **F-14** — New contact messages store a keyed hash (or no IP data).
- [ ] **F-15** — After sign-out, no `vilha-draft-*` keys remain in localStorage (browser devtools).
- [ ] **F-16** — Unit test: an event left in RECEIVED is processed on retry; PROCESSED events are still skipped.
- [ ] **F-17** — Repository has commits on a protected `main` in the client's GitHub; backup workflow run succeeded and the export exists in the private bucket.
- [ ] **F-18** — Upload a JPEG with GPS EXIF through the API directly; the published photo has no EXIF (`exiftool`).

## Coverage still to complete (NOT TESTED in this audit)

- [ ] Install and run Semgrep, Gitleaks, OSV-Scanner, Trivy and an OWASP ZAP baseline; active ZAP scan on staging only.
- [ ] Read Cloudflare zone settings (SSL mode, min TLS, Always HTTPS, WAF, rate-limit rules) with a read-only token.
- [ ] Staging cross-account tests with real Firebase test accounts (customer, two owners, admin): real token expiry and revocation after block, Google sign-in.
- [ ] D1 restore drill on staging; photo backup/restore once R2 is in use.
- [ ] Payment security tests once Razorpay test keys are configured (order tampering, signature, duplicate/out-of-order webhooks).
