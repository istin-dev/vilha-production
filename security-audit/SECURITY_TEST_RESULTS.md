# Vilha — Security Test Results

Audit date: 15 October 2026 · Auditor: Claude (AI-assisted audit, authorised by the site owner)
Scope: repository `vilha-cloud` (working tree, no commits) and production at https://vilha.in, https://vilha.pages.dev and the API at `https://vilha-api-production.vilha-in-official.workers.dev`.

## Environments used

| Code | Environment | What ran there | Safety |
|---|---|---|---|
| **PROD-RO** | Production, read-only | ~110 low-volume requests: headers, TLS, DNS, CORS, unauthenticated and forged-token requests, public data exposure, injection probes on public GET search | No valid credentials used; every write-method request was rejected by authentication before any handler ran. No data was read beyond public endpoints. |
| **HARNESS** | Isolated local harness (`vitest`, Node 22.23.2, `node:sqlite`) | Real Worker code + real SQL migrations on a throwaway in-memory database with synthetic users (admin, admin2, ownerA, ownerB, customer, blocked). Authentication replaced by a test header that loads the D1 user row (incl. BLOCKED status) | Never touches Cloudflare. File kept as evidence: `evidence/security-harness.test.ts.txt` (removed from the app after the run). |
| **CODE** | Source-code review | Manual review of all API routes, middleware, SQL, migrations, frontend auth/storage/rendering, configuration | — |
| **STAGING** | Isolated staging with real Firebase test accounts | **Does not exist** (`vilha-api-staging` Worker not deployed). All tests that require it are NOT TESTED. | — |

Tool versions: Node v22.23.2 · npm 10.9.8 · wrangler 4.149.0 · vitest 3.2.7 · OpenSSL 3.5.7 · DNS via Cloudflare DNS-over-HTTPS.
Evidence files: `evidence/runtime-prod-checks.mjs` (script), `evidence/runtime-prod-results.json` (94 results), `evidence/security-harness.test.ts.txt`, `evidence/security-harness-run.txt`, `evidence/vitest-full-run.txt`.

Status values: **PASS** · **FAIL** (confirmed weakness) · **WARNING** (weakness or hardening gap, lower confidence/impact, or code-review only) · **NOT TESTED** · **NOT IMPLEMENTED** (feature/component does not exist).

---

## 1. Automated tools

| Test ID | Category | Component | Tool / command | Env | Expected | Actual | Status | Evidence | Severity | Fix |
|---|---|---|---|---|---|---|---|---|---|---|
| TOOL-01 | Vulnerable dependencies | Production dependencies (hono, jose, zod, React, Firebase SDK…) | `npm audit --omit=dev` (npm 10.9.8) | CODE | 0 advisories | **0 vulnerabilities** | PASS | console output | — | — |
| TOOL-02 | Vulnerable dependencies | Dev/test tooling | `npm audit --json` | CODE | 0 advisories | 9 advisories (2 critical, 6 high, 1 moderate) in vitest 3.2.7 / tinypool / @vitest/mocker and in **@cloudflare/vitest-pool-workers 0.9.14** (nested wrangler/miniflare/undici/ws/sharp). Top-level deploy `wrangler` 4.149.0 is **not** affected. None ship to production. | WARNING | see F-12 | Low | F-12 |
| TOOL-03 | Insecure code patterns | All source | Semgrep | — | — | Not installed; installation needs approval | NOT TESTED | — | — | Approve `pip install semgrep` and run `semgrep --config p/owasp-top-ten --config p/typescript` |
| TOOL-04 | Secret exposure | Repository | Gitleaks | — | — | Not installed | NOT TESTED | — | — | Approve install; run `gitleaks detect --no-git -s .` |
| TOOL-05 | Secret exposure | Repository (excl. node_modules) | Manual regex scan (Razorpay keys, PEM private keys, AWS/GitHub/Slack tokens, `client_secret`, `oauth_token`, bootstrap token assignments) + `git check-ignore` | CODE | No secrets | No secrets found. Only Google key present is the **public** Firebase web API key (in git-ignored `.env*` files and the built bundle — public by design). `.env.local`, `.env.production`, `.dev.vars`, `firebase-debug.log` are git-ignored. | PASS | console output | — | — |
| TOOL-06 | Dependency vulnerabilities | Lockfile | OSV-Scanner | — | — | Not installed | NOT TESTED | — | — | Approve install |
| TOOL-07 | Config & dependency scanning | Repo/IaC | Trivy | — | — | Not installed (no Docker either) | NOT TESTED | — | — | Approve install |
| TOOL-08 | DAST | Public site | OWASP ZAP baseline | — | — | Not installed; ZAP active scan requires staging (none) | NOT TESTED | — | — | Approve install; run `zap-baseline.py -t https://vilha.in` |
| TOOL-09 | Lint security rules | Frontend/API | ESLint (+ security plugin) | — | — | No ESLint configuration in the repo | NOT TESTED | — | — | Add ESLint with `eslint-plugin-security` |
| TOOL-10 | Regression / security unit tests | API | `npx vitest run` | HARNESS | All pass | 5 files, **56 passed, 2 skipped** (includes the 24-test audit harness) | PASS | `evidence/vitest-full-run.txt` | — | — |
| TOOL-11 | Source maps | Built frontend | `find dist -name *.map`, `grep sourceMappingURL`; runtime fetch of `<main>.js.map` | CODE + PROD-RO | No public source maps | None in `apps/web/dist`; production returns the SPA HTML (not a map) for `.map` paths. (`apps/api/dist/index.js.map` is a local dry-run artefact, not deployed publicly.) | PASS | EXP-sourcemap | — | — |
| TOOL-12 | Cloud configuration | Cloudflare zone settings (SSL mode, min TLS, Always HTTPS, WAF) | Cloudflare API GET `/zones/{id}/settings/*` with the existing Wrangler OAuth token | PROD-RO | Readable | **Unauthorised** — the token lacks zone-settings scope | NOT TESTED | console output | — | Re-run with a read-only Zone Settings API token |

## 2. Authentication

| Test ID | Category | Component | Tool / command | Env | Expected | Actual | Status | Evidence | Severity | Fix |
|---|---|---|---|---|---|---|---|---|---|---|
| AUTHN-01 | Missing authentication | 38 protected routes (all methods: me, favourites, enquiries, owner, admin, manage, workspace, payments, bootstrap) | `runtime-prod-checks.mjs` — requests with no `Authorization` header | PROD-RO | 401 | **38/38 returned 401** before any handler ran | PASS | `AUTHN-none …` entries | — | — |
| AUTHN-02 | Token forgery | `authenticate` (`lib/security.ts:7-11`) | JWT with `alg:none` | PROD-RO | 401 | 401 on `/v1/me` and `/v1/manage/users` | PASS | `AUTHN-forged-none` | — | — |
| AUTHN-03 | Algorithm confusion | same | HS256-signed JWT with correct iss/aud | PROD-RO | 401 | 401 | PASS | `AUTHN-forged-hs256` | — | — |
| AUTHN-04 | Signature validation | same | RS256 JWT, valid-looking claims, unknown `kid`, random signature | PROD-RO | 401 | 401 | PASS | `AUTHN-forged-rs256BadSig` | — | — |
| AUTHN-05 | Expiry | same | RS256 JWT with past `exp` (also unsigned) | PROD-RO + CODE | 401 | 401; code passes `maxTokenAge:'1h'` and jose enforces `exp`/`nbf`. Expiry could not be isolated from signature failure without a real Google-signed expired token. | PASS | `AUTHN-forged-expired` | — | Re-test with a real expired token on staging |
| AUTHN-06 | Malformed tokens | same | `Bearer not.a.jwt`, `Basic …` scheme | PROD-RO | 401 | 401 | PASS | `AUTHN-forged-garbage`, `AUTHN-basic-scheme` | — | — |
| AUTHN-07 | Optional auth | `optionalAuthenticate` | forged token on public detail route | PROD-RO | 401 (not silently anonymous) | 401 | PASS | `AUTHN-optional-forged` | — | — |
| AUTHN-08 | Claim validation | `verifyFirebaseToken` | Review | CODE | RS256 only, iss `securetoken.google.com/<project>`, aud = project, exp, max age, remote JWKS with caching/rotation | All present (`lib/security.ts:5,8-9`); jose `createRemoteJWKSet` with 1 h cache and 30 s cooldown | PASS | code | — | — |
| AUTHN-09 | Trusting client user IDs | All routes | Review + HARNESS | CODE | uid only from verified token | uid always comes from `c.get('user')`; no route accepts a user id from the body for self-actions. Admin routes take a target uid in the path (admin-only). | PASS | code, AUTHZ-08/10 | — | — |
| AUTHN-10 | Email verification | `verifyFirebaseToken` / `loadAuthenticatedUser` | Review | CODE | Unverified emails restricted for trust-sensitive actions | `email_verified` is never checked; accounts with unverified (possibly someone else's) email can list properties, contact owners and appear to admins under that email | **FAIL** | `lib/security.ts:9,18` | Medium | F-03 |
| AUTHN-11 | Blocked/revoked sessions | `loadAuthenticatedUser` | Review + HARNESS AUTHZ-03 | CODE + HARNESS | Blocked users rejected; tokens issued before a block invalid | `status==='BLOCKED'` and `auth_time < sessions_valid_after` both rejected (`lib/security.ts:21`); harness: blocked account gets 401 on 3 route families | PASS | AUTHZ-03 | — | — |
| AUTHN-12 | Email enumeration | Firebase project | `accounts:createAuthUri` with a non-existent address (public endpoint, read-only) | PROD-RO | No `registered` flag | No `registered`/`signinMethods` returned → **email enumeration protection is on** | PASS | `FB-email-enumeration` | — | — |
| AUTHN-13 | Authorised domains | Firebase project | `GET identitytoolkit …/projects` (public config) | PROD-RO | Only production domains | `vilha-b84ba.firebaseapp.com`, `vilha-b84ba.web.app`, **`localhost`**, `vilha.pages.dev`, `vilha.in`, `www.vilha.in` | WARNING | `FB-project-config` | Low | F-10 |
| AUTHN-14 | MFA for admins | Admin accounts | Review | CODE | MFA enforced for ADMIN | No MFA enrolment or enforcement; admin = single password or Google login | **FAIL** | `AuthContext.tsx`, `lib/security.ts:42` | Medium | F-04 |
| AUTHN-15 | First-admin provisioning | `POST /v1/bootstrap` | `wrangler secret list` (names only) + HARNESS | PROD-RO + HARNESS | Disabled after use | Only secret present is `FIREBASE_PROJECT_ID`; `ADMIN_BOOTSTRAP_TOKEN` absent → endpoint returns 410 (harness AUTHZ-10). Also refuses when any admin exists. | PASS | console output | — | — |
| AUTHN-16 | Password reset | `AuthPage.tsx` (Firebase `sendPasswordResetEmail`) | Review | CODE | Generic response, handled by Firebase | Generic "if an account exists…" message; reset handled entirely by Firebase | PASS | code | — | — |
| AUTHN-17 | Secrets in frontend | Web bundle | grep of `dist` and `src` | CODE | Only public config | Only Firebase web config + API URL (`VITE_*`); no server secrets | PASS | TOOL-05 | — | — |
| AUTHN-18 | Account provisioning robustness | `loadAuthenticatedUser` | Review | CODE | New UID with an existing email handled | `INSERT INTO users` has no conflict handling; `email UNIQUE` / `display_name ≤120` violations throw → user receives 401 "session invalid" forever | WARNING | `lib/security.ts:17-19`, `migrations/0001_initial.sql:5-6` | Low | F-13 |
| AUTHN-19 | Real-token behaviour (expiry, revocation, Google sign-in) | Firebase ↔ Worker | — | STAGING | — | No staging or test accounts | NOT TESTED | — | — | Provision staging + test accounts |

## 3. Authorization (BFLA / BOLA / IDOR / mass assignment / escalation)

| Test ID | Category | Component | Tool | Env | Expected | Actual | Status | Evidence |
|---|---|---|---|---|---|---|---|---|
| AUTHZ-01 | BFLA | 25 admin routes (`/v1/admin/*`, `/v1/manage/*`) | harness | HARNESS | customer & owner → 403 | 50/50 → 403 | PASS | harness |
| AUTHZ-02 | BFLA | 6 owner routes | harness | HARNESS | customer → 403 | 6/6 → 403 | PASS | harness |
| AUTHZ-03 | Blocked accounts | me / owner / workspace | harness | HARNESS | 401 | 401 | PASS | harness |
| AUTHZ-04 | BOLA/IDOR | Owner B vs owner A: read listing, read private photo, PUT, archive, reorder, upload, delete photo | harness | HARNESS | All refused, A's data unchanged | 404/409 everywhere; title, state, owner and photo unchanged | PASS | harness |
| AUTHZ-05 | IDOR (parameter pairing) | Delete/reorder A's photo via B's own listing id | harness | HARNESS | No effect | Photo still STAGED, same listing, data intact | PASS | harness |
| AUTHZ-06 | IDOR | Enquiry status / enquiry lists | harness | HARNESS | Only receiving owner can change; lists scoped | Others → 404; lists empty for non-parties | PASS | harness |
| AUTHZ-07 | IDOR | `GET /v1/payments/:orderId/status` | harness | HARNESS | Other users → 404 | 404 | PASS | harness |
| AUTHZ-08 | Mass assignment | Create/update listing with `state`, `owner_uid`, `is_premium`, `free_preview`, `district`, `slug`, `approved_at` | harness | HARNESS | Ignored | All ignored (zod strips unknown keys; server sets state/owner/district/slug) | PASS | harness |
| AUTHZ-09 | Approval bypass | Owner submit / self-review / restore | harness | HARNESS | Max state PENDING_REVIEW; review & restore 403 | As expected; pending listing not public | PASS | harness |
| AUTHZ-10 | Privilege escalation | `PATCH /v1/me/profile {role}`, `POST /v1/me/owner {role}`, admin role PATCH to ADMIN, bootstrap | harness | HARNESS | Never ADMIN | Customer → OWNER only (by design); ADMIN impossible | PASS | harness |
| AUTHZ-11 | Admin-on-admin | Block self/other admin, demote admin, restrict admin | harness | HARNESS | Refused | Refused; admin2 unchanged | PASS | harness |
| AUTHZ-12 | Listing restriction | create / edit / upload when restricted | harness | HARNESS | 403 | 403 ×3 | PASS | harness |
| AUTHZ-13 | Premium entitlement | `/v1/payments/verify` with valid browser signature; spoofed header | harness | HARNESS | No subscription; still locked | 0 subscriptions; detail still locked, no phone | PASS | harness |
| AUTHZ-14 | Cross-account with real Firebase identities | all | — | STAGING | — | No staging/test accounts | NOT TESTED | — |

## 4. Data visibility and business logic

| Test ID | Category | Component | Env | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| VIS-01 | Non-public listings | DRAFT/PENDING/REJECTED/ARCHIVED via slug, search, favourites, enquiries | HARNESS | Not reachable | Not reachable in all 4 states | PASS | — | harness |
| VIS-02 | Private photos | Staged photo via public image route | HARNESS | 404 | 404 | PASS | — | harness |
| VIS-03 | Photo un-publishing | Published photo after listing is archived / returned | HARNESS | 404 | **200 in both cases** | **FAIL** | Medium | harness log `AUDIT VIS-03` → F-02 |
| VIS-04 | Deleted listings | slug + photo after admin delete | HARNESS | 404 | 404 / 404 | PASS | — | harness |
| VIS-05 | Excess data (locked) | Locked detail for visitor and customer | HARNESS | No phone/description/address | None present | PASS | — | harness |
| DATA-01 | Excess data | `GET /v1/properties` (24 items) | PROD-RO | No private fields, no descriptions | Keys limited to public fields; 0 descriptions; no address/phone/owner id | PASS | — | `DATA-list` |
| DATA-02 | Excess data | Locked listing detail (anonymous) | PROD-RO | Locked, ≤1 photo, no phone | As expected | PASS | — | `DATA-detail-locked` |
| DATA-03 | Excess data | Free-to-view listing (anonymous) | PROD-RO | Locked until sign-in | Locked, no phone | PASS | — | `DATA-detail-free-anonymous` |
| BL-01 | Invalid prices/data | `propertyInput` zod schema + DB CHECKs | CODE + existing tests | Reject negative/huge/invalid | Rejected (positive int ≤ ₹1,000 crore; types/purposes enum; land sale-only) | PASS | — | existing suite |
| BL-02 | State transitions | archive/return/restore/review | CODE + HARNESS | Only allowed transitions | Review only from PENDING_REVIEW; restore only from ARCHIVED; owner cannot set state | PASS | — | AUTHZ-09 |
| BL-03 | Free-to-view abuse with extra accounts | free set | existing suite | Same set for every account | Same set | PASS | — | marketplace.test.ts |
| BL-04 | Payments / Razorpay | order, verify, webhook | PROD-RO | — | Code present but **not configured** (no Razorpay secrets); webhook returns 503; `paymentsEnabled:false` | NOT IMPLEMENTED | — | `WEBHOOK-unsigned`, `PAYMENTS-config` |

## 5. Uploads and image storage

| Test ID | Category | Component | Env | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| UPL-01 | Dangerous types / spoofing / size | SVG, HTML-as-PNG, GIF-as-JPEG, 246×180 JPEG, 1.4 MB + 1 byte | HARNESS | 415/415/415/422/413 | Exactly as expected | PASS | — | harness |
| UPL-02 | Polyglot content | JPEG header + HTML | HARNESS | If stored, served only as image/* with nosniff, private | Stored; served `image/jpeg`, `nosniff`, `private, no-store` | PASS | — | harness |
| UPL-03 | Photo-count race | 14 concurrent uploads | HARNESS | ≤ limit | Could not be reproduced: the in-memory stand-in serialises transactions | NOT TESTED | (Low, code review F-06) | — |
| UPL-04 | Ownership | Upload/delete/reorder others' photos | HARNESS | Refused | Refused (AUTHZ-04/05) | PASS | — | harness |
| UPL-05 | Object keys / path manipulation | Server-generated keys; image route prefixes | CODE + PROD-RO | No traversal | Keys are `database/<uid>/<pid>/<uuid>.<ext>`; image route only serves `d1/<id>` with PUBLISHED status or `public/` R2 keys; traversal/unknown/staging-prefix probes → 404 (5/5) | PASS | — | `IMG-*` |
| UPL-06 | Served headers | Published photo | PROD-RO | Correct type, nosniff | `image/webp`, `nosniff`, `CORP: cross-origin`, `immutable` | PASS | — | `IMG-published` |
| UPL-07 | R2 bucket permissions / signed URLs / R2 credentials | R2 | — | — | **R2 not enabled**; photos stored in D1 BLOBs | NOT IMPLEMENTED | — | `wrangler.toml` |
| UPL-08 | Metadata removal | Upload pipeline | CODE | EXIF removed | Browser re-encodes via canvas (removes EXIF); server does not re-encode | WARNING | Low | see Architecture |
| UPL-09 | Upload rate / volume | Upload + listing creation | HARNESS | Throttled / capped per account | **40 drafts + 120 photos by one account in 0.65 s, no throttling, no cap** | **FAIL** | High | harness log `AUDIT RES-01` → F-01 |

## 6. API robustness, injection and CORS

| Test ID | Category | Component | Env | Expected | Actual | Status | Severity | Evidence |
|---|---|---|---|---|---|---|---|---|
| INJ-01 | SQL injection | All search filters (8 payloads) | HARNESS | Data, not SQL | 200, payloads treated as literals; users table intact | PASS | — | harness |
| INJ-02 | SQL injection | Public search & slug (10 payloads incl. `' OR '1'='1`, UNION, `%`, sort injection) | PROD-RO | No extra rows / errors | `' OR '1'='1` → 0 results; `%` → 0 (escaped); sort/type/purpose injections ignored; slug → 404 | PASS | — | `SQLI-*` |
| INJ-03 | Query construction | Every `prepare()` call | CODE | Parameterised; dynamic fragments whitelisted | All values bound; dynamic parts are fixed strings, whitelisted ORDER BY map, generated `?` lists | PASS | — | code |
| INJ-04 | Input validation (admin) | Legacy `PATCH /v1/admin/settings/:key` | HARNESS | Validated | Stores arbitrary JSON (object accepted); `/v1/config` then reports `freeProperties: null` and the free-to-view feature silently turns off | **FAIL** | Low | `AUDIT INJ-02` → F-07 |
| PARAM-01 | Resource limits | `limit=100000`, `page=-5`, `minPrice=1e309` | PROD-RO | Capped/ignored | limit 24, page 1, overflow ignored | PASS | — | `PARAM-*` |
| ERR-01 | Unhandled exceptions | 5 routes with malformed JSON | HARNESS | 400 | **500** INTERNAL_ERROR (generic body, no stack) on images/order, enquiry status, admin role, legacy admin plans, legacy admin settings | **FAIL** | Low | `AUDIT ERR-01` → F-05 |
| ERR-02 | Information leakage | 404 route, error handler | PROD-RO + CODE | Generic | Generic JSON; no stack/SQL; logs contain only path + message | PASS | — | `ERR-404` |
| METHOD-01 | Unexpected methods | `PUT /v1/properties` | PROD-RO | 404/405 | 404 | PASS | — | `METHOD-trace` |
| CORS-01 | CORS | Preflight from `https://evil.example` | PROD-RO | Not reflected | ACAO = `https://vilha.in`; no credentials header | PASS | — | `CORS-01` |
| CORS-02 | CORS | `Origin: null` | PROD-RO | Not reflected | ACAO = `https://vilha.in` | PASS | — | `CORS-02` |
| CORS-03 | CORS | Suffix trick `https://vilha.in.evil.example` | PROD-RO | Not reflected | ACAO = `https://vilha.in` | PASS | — | `CORS-03` |
| CORS-04 | CORS | Legit origin | PROD-RO | Reflected | Reflected | PASS | — | `CORS-04` |
| CORS-05 | Reported wildcard CORS | Cloudflare Pages static responses | PROD-RO | Assess | `Access-Control-Allow-Origin: *` on Pages HTML/assets (Pages default). Content is public, no cookies/credentials, API not affected → **not security-significant** | PASS (Info) | Info | `HDR-01`, `HDR-06` |
| CSRF-01 | CSRF | API | CODE | Not exploitable | API uses `Authorization: Bearer` only; no cookies → classic CSRF not applicable | PASS | — | code |
| SSRF-01 | SSRF | Outbound fetches | CODE | No user-controlled URLs | Only fixed URLs (Google JWKS, Razorpay, Turnstile) | PASS | — | code |
| RL-01 | Rate limiting | Enquiries (8/h/IP), contact (5/h/IP) | CODE + earlier tests | Present | Present (Durable Object) | PASS | — | code |
| RL-02 | Rate limiting | All other write routes, sign-up | CODE | Throttled | None (see F-01); Turnstile not configured | WARNING | (part of F-01) | code |
| RACE-01 | Quota race | owner quota with limit enabled | HARNESS | — | Not reproducible in stand-in | NOT TESTED | (Low, F-06) | — |

## 7. Frontend

| Test ID | Category | Component | Env | Expected | Actual | Status | Severity |
|---|---|---|---|---|---|---|---|
| FE-01 | XSS sinks | `apps/web/src` | CODE | None | No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `document.write`; all user text rendered by React (escaped) | PASS | — |
| FE-02 | Open redirect | Login `from`, links | CODE | None | `from` comes from router state (not URL); external links only fixed wa.me/tel built from digits + `encodeURIComponent` | PASS | — |
| FE-03 | Reverse tabnabbing | `target="_blank"` | CODE | `rel=noopener` | External WhatsApp links have `rel="noopener noreferrer"`; the admin link is same-origin | PASS | — |
| FE-04 | Sensitive browser storage | Listing editor drafts | CODE | Cleared on sign-out | Draft (incl. **private address and phone**) stays in `localStorage` after sign-out | WARNING | Low (F-15) |
| FE-05 | CSP | Pages `_headers` | PROD-RO | No inline/eval scripts | `script-src 'self'` + Razorpay/Turnstile/Google/Cloudflare Insights; `object-src 'none'`; `frame-ancestors 'none'`; styles allow `'unsafe-inline'` | PASS | — |
| FE-06 | Clickjacking | Pages | PROD-RO | Denied | `X-Frame-Options: DENY` + `frame-ancestors 'none'` | PASS | — |
| FE-07 | Private-response caching | API | CODE + PROD-RO | Private data not shared-cached | Private photos `no-store`; authenticated JSON has no `Cache-Control` (not cached by shared caches because requests carry `Authorization`) | PASS | Info |

## 8. Cloudflare, domains, TLS, DNS

| Test ID | Category | Component | Env | Expected | Actual | Status | Severity |
|---|---|---|---|---|---|---|---|
| HDR-01 | Security headers | https://vilha.in | PROD-RO | HSTS, CSP, XFO, nosniff, Referrer | All present (HSTS 1 year + includeSubDomains) | PASS | — |
| HDR-02 | Security headers | https://vilha.pages.dev | PROD-RO | same | same | PASS | — |
| HDR-03 | Security headers | API `/health` | PROD-RO | CSP, HSTS, nosniff | `default-src 'none'`, HSTS 180 days, nosniff, XFO SAMEORIGIN; no `x-powered-by` | PASS | — |
| HDR-04 | HTTPS redirect | http://vilha.in, http://www.vilha.in | PROD-RO | 301 → https | 301 → https (both) | PASS | — |
| TLS-01 | Legacy TLS | vilha.in | PROD-RO (`openssl s_client -tls1/-tls1_1`) | Refused | TLS 1.0 and 1.1 **refused**; 1.2/1.3 OK | PASS | — |
| TLS-02 | Legacy TLS | API host `*.workers.dev` | PROD-RO | Refused | **TLS 1.0 and 1.1 accepted** (workers.dev is not controlled by the zone's minimum-TLS setting) | WARNING | Low (F-08) |
| TLS-03 | Certificate | vilha.in | PROD-RO | Valid | Google Trust Services WE1, valid to 12 Jan 2027, SAN vilha.in | PASS | — |
| DNS-01 | Planned subdomains | api.vilha.in, images.vilha.in | PROD-RO (DoH) | — | **NXDOMAIN** — not configured; API runs on workers.dev, images served by the API | NOT IMPLEMENTED | — |
| DNS-02 | CAA | vilha.in | PROD-RO (DoH) | Present | None | WARNING | Low (F-11) |
| DNS-03 | DNSSEC | vilha.in | PROD-RO (DoH) | Signed | No DS record; `AD=false` | WARNING | Low (F-11) |
| DNS-04 | Email spoofing protection | vilha.in SPF/DMARC/MX | PROD-RO (DoH) | SPF + DMARC (or null MX) | No MX, no SPF TXT, no `_dmarc` record | WARNING | Low (F-11) |
| EXP-01 | Public file exposure | `/.env`, `/.env.production`, `/.git/config`, `/wrangler.toml`, `/package.json`, `/apps/api/.dev.vars`, `/firebase-debug.log` | PROD-RO | Not served | 7/7 return the SPA `index.html`; no file contents leaked | PASS | — |
| EXP-02 | Old deployments | `https://c554779b.vilha.pages.dev` | PROD-RO | Removed or restricted | **Old build still publicly served** (14 deployments listed, each on its own hash URL) and calls the production API | WARNING | Low (F-09) |
| CF-01 | Environment separation | Pages project / Workers | PROD-RO (Cloudflare API) | Separate staging; previews not on prod data | No staging Worker; Pages has only production deployments (direct upload, no git); any new preview would be built with production API settings | WARNING | Low (F-09) |
| CF-02 | Secret storage | Worker secrets | PROD-RO (`wrangler secret list`, names only) | Secrets server-side only | Only `FIREBASE_PROJECT_ID`; no secrets in `wrangler.toml` vars | PASS | — |
| CF-03 | WAF / rate-limit rules / zone settings | Cloudflare zone | PROD-RO | Readable | Token not authorised | NOT TESTED | — |
| CF-04 | workers.dev exposure | API Worker | PROD-RO | Intended | workers.dev is the only API hostname (intended until api.vilha.in exists); exposes only the API routes listed in the architecture | PASS | Info |

## 9. Database and operations

| Test ID | Category | Component | Env | Expected | Actual | Status | Severity |
|---|---|---|---|---|---|---|---|
| DB-01 | Parameterised SQL | All queries | CODE | Bound parameters | Yes (INJ-03) | PASS | — |
| DB-02 | Constraints | Migrations 0001–0007 | CODE | CHECKs, FKs, UNIQUE | Present on all core tables (states, prices > 0, lengths, money in paise, FKs) | PASS | — |
| DB-03 | Multi-step atomicity | approvals, deletes, settings, payments | CODE | `batch()` transactions | Used for state + audit writes; photo publishing loop is per-image (acceptable) | PASS | — |
| DB-04 | Check-then-act races | photo count, owner quota | CODE | Atomic | Count, then insert in separate statements (TOCTOU) | WARNING | Low (F-06) |
| DB-05 | Sensitive data in logs | `onError` | CODE | No PII/tokens | Logs request id, path, error message only | PASS | — |
| DB-06 | IP privacy | `contact_messages.ip_hash` | CODE | Salted/keyed | Unsalted SHA-256 of IP (reversible by brute force) | WARNING | Low (F-14) |
| DB-07 | Webhook processing reliability | `/v1/payments/webhook` | CODE | Idempotent and retry-safe | Event stored as RECEIVED before processing; a transient failure makes Razorpay's retry look like a duplicate | WARNING | Low (F-16; payments not configured) |
| DB-08 | Backups | D1 | CODE + PROD-RO | Point-in-time + exports | D1 Time Travel available (bookmarks captured before each migration). Scheduled export workflow exists but **cannot run** — repository has no commits and no GitHub remote | WARNING | Low (F-17) |
| DB-09 | Restore test | D1 / photos | — | Drill performed | Not performed (would need staging) | NOT TESTED | — |

---

## Totals (rows in this document)

| Status | Count |
|---|---|
| PASS | 79 |
| FAIL | 6 |
| WARNING | 16 |
| NOT TESTED | 13 |
| NOT IMPLEMENTED | 3 |
| **Total** | **117** |

(Counted mechanically from the status column of every test row above.)

Individual checks behind these rows: 94 production HTTP checks (93 passed; the 1 failure is EXP-02), 8 TLS handshakes, 10 DNS queries, 24 harness tests (+2 skipped), 32 existing regression tests.
