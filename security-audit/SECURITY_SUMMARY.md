# Vilha — Production Security Audit Summary

**Website:** https://vilha.in (also https://vilha.pages.dev) · **API:** `vilha-api-production.vilha-in-official.workers.dev`
**Date:** 15 October 2026 · **Type:** source-code review, automated checks, low-volume read-only production testing, isolated harness testing. No code, configuration or production data was changed. A temporary harness test file was added to `apps/api/test/`, run, then removed; a copy is kept in `evidence/`.

## Security posture overview

The core security design is sound and was verified by tests:
- Every protected API route rejected missing and forged tokens on production (38/38 routes; `alg:none`, HS256, bad-signature and expired tokens).
- Roles, ownership and approval are enforced server-side. In 24 isolated cross-account tests, no IDOR/BOLA, function-level bypass, mass assignment or privilege escalation was possible.
- All SQL is parameterised, and injection probes against production search returned no extra data.
- Unapproved listings and photos stay private. Private addresses and phone numbers never appear in public responses.
- No secrets were found in the repository or the frontend bundle, and production dependencies have no known advisories.
- The website sends strong security headers, refuses TLS 1.0/1.1, redirects HTTP to HTTPS, and the API's CORS allow-list resists origin tricks.

The main weaknesses are **abuse resistance** and a **content-takedown gap**:
- Any free account can create unlimited listings and upload photos with no rate limit, which can fill the database (**High**).
- Archived or returned listings keep their photos publicly downloadable (**Medium**).
- Email ownership is never verified (**Medium**), and the admin account has no second factor (**Medium**).

The remaining items are low-severity robustness and hardening gaps.

## Test totals

| Status | Count |
|---|---|
| Tests attempted (rows in `SECURITY_TEST_RESULTS.md`) | **117** |
| Passed | 79 |
| Failed | 6 |
| Warnings | 16 |
| Not tested | 13 |
| Not implemented | 3 |

Underlying checks: 94 production HTTP checks (93 passed), 8 TLS handshakes, 10 DNS queries, 24 harness tests (+2 recorded as not testable in the harness), 32 existing regression tests, npm audit (production and full).

## Findings by severity

| Severity | Count | IDs |
|---|---|---|
| Critical | 0 | — |
| High | 1 | F-01 Unrestricted listing creation and photo uploads |
| Medium | 3 | F-02 Photos public after archive/return · F-03 Email verification not enforced · F-04 No admin MFA |
| Low | 14 | F-05 … F-18 |

## Important strengths

- Firebase ID tokens are cryptographically verified (RS256, Google JWKS with rotation, issuer, audience, expiry, 1-hour max age). Token decoding is never treated as verification.
- Blocked accounts and revoked sessions are re-checked against D1 on every request.
- Authorization is centralised by route prefix, and ownership is enforced inside the SQL `WHERE` clauses.
- Uploads are checked by magic bytes and real pixel dimensions. SVG/HTML/GIF uploads are refused, keys are generated server-side, and private photos are served with `no-store`.
- Premium access can only be granted by a signed Razorpay webhook. The browser-side verify call grants nothing, and payments are not yet switched on.
- Admin actions are audited, errors are generic, there are no source maps, and sensitive files aren't exposed.
- Firebase email-enumeration protection is on, and the bootstrap admin secret has been removed.

## OWASP coverage matrix

### OWASP Top 10 (2021)

| Category | Component | Test performed | Evidence | Result | Severity | Remediation |
|---|---|---|---|---|---|---|
| A01 Broken Access Control | API routes, ownership SQL, images | AUTHZ-01…13, VIS-01…05, DATA-01…03 | harness, prod checks | **FAIL** (F-02); all other access-control tests PASS | Medium | Check parent listing state on image route |
| A02 Cryptographic Failures | TLS, tokens, HMAC | TLS-01…03, AUTHN-08, code review | openssl, code | PASS on vilha.in; WARNING on workers.dev TLS 1.0/1.1 (F-08) | Low | Move API to api.vilha.in |
| A03 Injection | SQL, rendering | INJ-01…03, FE-01 | harness, prod probes | PASS | — | — |
| A04 Insecure Design | Abuse limits, verification | UPL-09, AUTHN-10 | harness, code | **FAIL** (F-01, F-03) | High / Medium | Caps + rate limits + Turnstile; require verified email |
| A05 Security Misconfiguration | Headers, CORS, Firebase, DNS, deployments | HDR-*, CORS-*, AUTHN-13, DNS-*, EXP-* | prod checks | PASS headers/CORS; WARNING F-09, F-10, F-11 | Low | Remove old deployments, localhost; DNS records |
| A06 Vulnerable Components | npm dependencies | TOOL-01/02 | npm audit | PASS (prod); WARNING dev (F-12) | Low | Remove/upgrade dev tooling |
| A07 Identification & Authentication Failures | Firebase + Worker auth | AUTHN-01…19 | prod checks, code | PASS token handling; **FAIL** admin MFA (F-04); WARNING F-13 | Medium | Admin 2SV/MFA |
| A08 Software & Data Integrity Failures | Webhook, deploy chain | DB-07, DB-08, code | code | PASS webhook signature design; WARNING F-16, F-17 (no version control) | Low | Git repo + protected branch; webhook retry fix |
| A09 Logging & Monitoring Failures | Error logs, audit log | ERR-02, DB-05, code | code | PASS (audit log, redacted errors); hardening: alerts not configured | Info | Enable Workers observability + notifications |
| A10 SSRF | Outbound fetches | SSRF-01 | code | PASS | — | — |

### OWASP API Security Top 10 (2023)

| Category | Test performed | Result | Severity |
|---|---|---|---|
| API1 Broken Object Level Authorization | AUTHZ-04…07 | PASS | — |
| API2 Broken Authentication | AUTHN-01…12 | PASS (MFA gap tracked under A07, F-04) | — |
| API3 Broken Object Property Level Authorization | AUTHZ-08, DATA-01…03, VIS-05 | PASS | — |
| API4 Unrestricted Resource Consumption | UPL-09, RL-01/02, PARAM-01 | **FAIL** (F-01) | High |
| API5 Broken Function Level Authorization | AUTHZ-01/02/09/10/11 | PASS | — |
| API6 Unrestricted Access to Sensitive Business Flows | BL-03 (free set), AUTHZ-13 (premium) | PASS; sign-up without bot protection noted in F-01 | — |
| API7 Server Side Request Forgery | SSRF-01 | PASS | — |
| API8 Security Misconfiguration | HDR-*, CORS-*, ERR-01, TLS-02, F-07 | WARNING (F-05, F-07, F-08) | Low |
| API9 Improper Inventory Management | Legacy routes, old deployments, workers.dev | WARNING (F-07, F-09) | Low |
| API10 Unsafe Consumption of APIs | Razorpay/Turnstile/JWKS responses | PASS by design; payments not configured | — |

## Not tested / not implemented

- **Not tested:** Semgrep, Gitleaks, OSV-Scanner, Trivy, OWASP ZAP and ESLint (not installed; installation needs your approval). Also: Cloudflare zone/WAF settings (token lacks permission); everything that needs a staging environment with real Firebase test accounts (real token expiry and revocation, Google sign-in, active scanning, race conditions on real D1, restore drill).
- **Not implemented:** Razorpay payments (code present, not configured), Cloudflare R2 and `images.vilha.in`, `api.vilha.in`.

## Release recommendation: **RESTRICT**

The site can stay online. No critical issue was found, and no data exposure or access-control bypass. Before handing over to the client or promoting it widely:

1. **Fix F-01.** As an immediate no-code stopgap, turn on **Admin → Settings → Limit owner listings** with a small free quota (this caps listings per account; photos stay capped at 10 per listing). Then add the rate limits and caps in the fix plan.
2. **Fix F-02**, so taken-down listings' photos stop being public.
3. **Turn on 2-Step Verification** for the admin account (F-04), then fix F-03.
4. **Remove the `[Sample]` listings** before real users arrive.

Reports: `SECURITY_FINDINGS.md`, `SECURITY_TEST_RESULTS.md`, `SECURITY_FIX_PLAN.md`, `SECURITY_RETEST_CHECKLIST.md`, `SECURITY_ARCHITECTURE.md`, plus `evidence/`.
