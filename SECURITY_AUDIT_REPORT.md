# Vilha security audit — 30 October 2026

## Plans and authenticator follow-up - 30 October 2026

See [current follow-up report](docs/plans-authenticator-20261030/README.md). Customer Plans removes saved checkout lists/IDs, eligibility diagnostics, the balance banner and Free access block. Latest-checkout checking stays compact and dismissible. Desktop switches to the documented Cashfree hosted redirect; mobile keeps its modal. The supplied desktop eligibility response includes UPI, but real QR checkout acceptance is still unverified. Balance refresh handles overlapping pre-mutation reads and navigation; no stored balances were changed. Authenticator enrollment now reauthenticates immediately before setup and displays a locally generated QR plus manual key. MFA enforcement remains enabled; actual provider-account enrollment failure is not yet independently reproduced. Read deployment metadata before treating the follow-up as deployed.


## Credits, payment recovery and enquiries - 30 October 2026

Current feature work and evidence are in [the release report](docs/credit-payment-enquiries-20261030/README.md). Migration 0025 adds participant-only enquiry replies with idempotent sends and permanent parent/reply deletion; existing enquiry data is preserved. Account balances/settings/catalogue refresh from the server; misleading static pack labels are removed. Payment checks are bounded and unresolved order references recover after refresh. Server verification remains mandatory for credits. Cashfree methods diagnostics use device headers and server amounts, not a hardcoded UPI option. Desktop UPI/QR merchant acceptance remains unverified and may require Cashfree account enablement; no code can certify this from mobile availability. API validation: 168 passed, one optional real identity test skipped. Feature release deployed: Worker `34ed2d78-06c5-4524-aaff-2f45ed360775`, Pages `d6a302e2`, migration 0025 in staging/production; live public checks and validated-entry hash match passed. Source commit `05a9e93` was backed up and pushed privately. Existing High key-rotation and off-device DB backup setup findings remain open.


## Production release update - 30 October 2026

Medium/Low code remediations are deployed: Worker `c6aa713a-a5db-4619-bad3-a48eb9e0fb80`, Pages `1f4aa4ea`, migration 0024 in staging/production. The client confirmed TOTP enablement before rollout. Production public/mobile/desktop smoke checks passed; business record totals and credit balances were preserved, while contact privacy flags/hashes were migrated as intended. See [current security notes](docs/SECURITY.md) and [live release evidence](docs/security-remediation-20261030/production-release.json). Real authenticated MFA acceptance, automated off-device D1 backup activation and the High Cashfree-key rotation finding are not independently resolved. Earlier audit/local-only statements below describe their original phases, not current deployment status.

## Authorized remediation update - 30 October 2026

The user subsequently approved Medium/Low fixes. They are implemented and tested in the local working tree; see [remediation status and evidence](docs/security-remediation-20261030/README.md) and [required account setup](docs/security-remediation-20261030/SETUP_STEPS.md). Shared authorization, revision-bound moderation, streamed body limits, draft cleanup, metadata privacy (including legacy D1 responses), JSON validation, profile-conflict handling, support retention and legacy event retries are addressed locally. MFA enforcement/enrollment and mandatory database-backup workflow changes are prepared, but Firebase TOTP enablement and the dedicated backup token/first run remain pending. Profile conflicts use safe human recovery rather than automatic identity merging.

Validation: 157 API tests passed, one real-provider identity test skipped; three backup tests; 23 browser checks; type checks and builds passed. No production settings/data, migration, payment, deployment or external secret was changed. The High exposed-key rotation finding remains open. Do not interpret local implementation as production risk closure. The audit findings and source-line references below describe the original audited revision and are preserved for traceability.

---

**Audited revision:** `def2c6511f054e0191119cb55a0945aca2ac5af9` (`main`). Date uses the client's Asia/Kolkata calendar. **Gateway: Cashfree.** Historical Razorpay records and handlers are distinguished below.

**Assessment:** production security sign-off is withheld. Core authorization, cryptographic token verification and the tested property-credit/payment controls have substantial evidence. However, the exposed Cashfree credential has no evidenced rotation, several authorization/business-flow gaps remain, and automatic off-device database backups are explicitly disabled. This is a source/evidence audit with isolated tests, not a certificate that production configuration is secure.

| Open risk level | Count | Interpretation |
|---|---:|---|
| Critical | 0 | None identified in reviewed source/evidence; not proof none exist. |
| High | 1 | Previously exposed payment credential; rotation unproven. |
| Medium | 6 | Email trust, admin authentication policy, workspace restriction bypass, approval race, request buffering, database-backup gap. |
| Low | 6 | Draft retention, metadata retention, null-body handling, provisioning conflict, contact-IP handling, dormant legacy webhook retries. |

Severity reflects prerequisites and impact. Missing dashboard evidence is recorded separately rather than presented as a confirmed exploit. The High item is a historical credential incident still requiring closure, not a newly discovered key in Git. The backup gap is a known, client-deferred operational risk.

## 1. Scope, boundaries and method

Reviewed the 491 tracked files by inventory and risk-based inspection: all 13 API source modules and their route/middleware boundaries; React authentication, API client, listing editor, property access, checkout and admin flows; 23 SQL migrations; deployment/storage configuration; workflows, backup scripts, current tests, historical audit findings/raw output and five Git commits. Static images, screenshots and generated Word/PDF documents were inventoried; they were not treated as executable security coverage. Detailed documentation was cross-checked against current source rather than accepted as implementation proof.

Only audit files were created. No existing application code, configuration, lockfile or test was changed. No deployment, production database/dashboard action, account creation, payment, refund, manual reconciliation, load test or production restore was performed. No new production HTTP probes were sent. Network use was limited to public technical references, the npm advisory service and a read-only clone of the configured private Git repository. The audit does not activate deferred backup services.

The local Git object store raised `mmap failed: Invalid argument`/read errors under OneDrive. A fresh private bare clone under `%LOCALAPPDATA%\Vilha\security-audit-20261030\repository.git` matched the audited HEAD and allowed release-history inspection. Local Codex checkpoint tree refs are not release commits and were not successfully scanned. This is a workspace/tooling limitation, not evidence of application compromise or proven Git corruption. Prefer a development checkout outside synchronized folders; no relocation was performed.

The history scan examined **505 release-history blobs**, scanning **313 text blobs**; **192 binary blobs** were excluded and no blob exceeded its 10 MB threshold. It found no selected Cashfree/GitHub/private-key patterns and no tracked private environment/key/database artifacts. Pattern scans cannot prove absence of all secret formats or secrets inside binaries. Public Firebase web configuration and Cloudflare database/account identifiers are not server credentials. No key values are included in this report.

Evidence and reproducible audit fixtures: [`security-audit/2026-10-30/`](security-audit/2026-10-30/). Source hashes and the Git/CI comparison are in [`inventory.json`](security-audit/2026-10-30/inventory.json).

## 2. Previous evidence: what can and cannot be carried forward

### Evidence reviewed

| Date / source | What it actually establishes | Limit |
|---|---|---|
| 15 Oct: `security-audit/SECURITY_TEST_RESULTS.md`, `SECURITY_FINDINGS.md`, and five raw evidence files | Historical read-only production checks and a synthetic SQLite harness. Raw runtime JSON says 93 passing checks and one failure out of 94; harness output says 24 tests passed and two skipped. | Several passing harness tests intentionally reproduced vulnerabilities. Green runner output was not a clean security result. No committed pre-15-Oct source baseline exists to bind every assertion to current code. |
| 26 Oct: `docs/reliability-20261026/final-check.txt`, backup/browser reports | 124 API tests passed, one skipped; streaming/storage protections, reconciliation and recovery work had local evidence. | Superseded by later code/CI for overall suite counts. Provider fixtures are not actual payment delivery. |
| 26 Oct: `docs/reliability-20261026/cloud-recovery.json` | Separate D1 import, all 26 table fingerprints and 4,229,968 photo bytes, foreign keys, quick-check and Time Travel passed; disposable target deleted. | Historical successful recovery, not evidence of ongoing scheduled database backups. An earlier failed unsupported-pragma attempt is retained separately. |
| 28 Oct: `docs/launch-20261028/checks.json`, `payment-tests.json`, browser reports | 131 API tests passed and one opt-in identity test skipped; 22 Cashfree tests passed; launch controls and 12 browser scenarios recorded. | `checks.json` contains an older failed remote-repository attempt, superseded by the GitHub setup evidence below. |
| 28 Oct: `docs/github-setup-20261028/status.json`, `restore-verification.json` | CI run `40622236055` succeeded after a Node-types fix; source-backup run `40624032461` succeeded, downloaded artifact checksum/decryption/offline clone matched commit `58a05c8`; database job was skipped. | These are saved run/restore records, not a new GitHub run during this audit. Branch protection, current alert delivery and subsequent schedules are unverified. |
| Current source vs `58a05c8` | `git diff --name-only 58a05c8 HEAD -- apps/api apps/web migrations package-lock.json package.json` is empty. | Supports retaining that CI's unchanged source/dependency coverage. Does not prove Cloudflare still runs that source or current merchant settings. |
| 28 Oct: `docs/launch-20261028/payment-live.json` | Scheduled provider API connectivity checked six Cashfree orders without error. | All recorded Cashfree orders remained CREATED; no captured Cashfree purchase/credit delivery is established. No fresh reconciliation was triggered here. |

The unchanged 131-test suite, 22 Cashfree scenarios, backup-library tests and responsive UI suites were **not rerun**. Their evidence and matching source were inspected. Fresh tests address missing evidence, trust-boundary coverage and newly identified gaps. The dependency advisory lookup was repeated because advisory data can change independently of source.

### Historical finding disposition

| Original ID | Current disposition after source/evidence review |
|---|---|
| F-01 unrestricted uploads | Original unlimited-allocation issue addressed: account/IP mutation limits, bounded image streams, atomic draft/listing/storage ceilings. Bot/Sybil and public-read exhaustion remain design/operational concerns; no production load test. |
| F-02 archived photo exposure | Fixed by approved-parent check and no-store responses; newly verified locally with signed authentication (`NEW-PHOTO-01`). |
| F-03 unverified email | Open; newly reproduced, S-02. |
| F-04 admin MFA | No application enforcement; newly reproduced, S-03. Provider-side compensating controls unverified. |
| F-05 malformed JSON | Syntax errors now normalize to 400. Valid JSON `null` still causes 500 in several handlers, S-10. |
| F-06 photo/listing concurrency | Photo-count trigger in 0020 and commercial allowance triggers in 0023 address original allocation races. Current tests cover final-slot contention. Distributed real-D1 contention remains untested by this audit. |
| F-07 legacy admin mutation validation | Unsafe settings/plan endpoints now return 410 after admin authentication. Current validated management routes remain. Prior CI tests these retirements. |
| F-08 legacy API TLS | Historical only; current protocol negotiation and zone settings not rechecked. |
| F-09 no staging / public previews | Separate staging Worker/D1 now configured. Preview access protection/deletion remains unverified. |
| F-10 localhost Firebase domain | Development URI remains in repository Firebase configuration; actual console allowlist and separate identity projects unverified. Not equivalent to an authentication bypass. |
| F-11 DNS/mail records | Historical observations only; current DNSSEC/CAA/SPF/DMARC/registrar status unverified. |
| F-12 vulnerable development dependencies | Prior packages upgraded/unused pool removed. Fresh complete-lockfile audit reports zero known advisories. |
| F-13 profile provisioning | Name truncation and simultaneous first-request handling fixed. Different-UID/same-email conflict remains, S-11. |
| F-14 contact IP hash | Open, S-12. |
| F-15 private local drafts | Claimed fix is incomplete: cleanup was placed in the API-401 branch, not normal logout, S-08. |
| F-16 webhook retry | Cashfree retries unfinished events and has reconciliation; legacy Razorpay still skips any prior event, S-13. |
| F-17 no Git/backups | Private committed source and verified source artifact recovery now evidenced. Automated D1 backup is separately disabled, S-07. |
| F-18 metadata stripping | Browser strips metadata, raw API preserves it; newly demonstrated, S-09. |

Old free-owner/contact-selection tests do not describe today's credit model. Current access is **property-specific**, independent of phone number or owner. Historical owner-based “passed” results were not used as proof of current property-credit behavior.

## 3. New isolated test results

**12 tests passed across two audit-only files. Five tests verify defensive behavior; seven intentionally demonstrate vulnerabilities/control gaps.** A passing FINDING test means the problem was reproduced, not fixed. Source: `audit.test.ts`, `body-limit.test.ts`; canonical output: [`local-tests-final.txt`](security-audit/2026-10-30/local-tests-final.txt).

The harness imports the actual Worker and migrations into temporary in-memory SQLite, uses synthetic accounts and locally generated RSA signatures, and substitutes only the remote JWKS key resolver. Actual `jose.jwtVerify`, authentication middleware, D1 role/status lookup and API handlers execute. It does not prove Google JWKS availability/rotation or Firebase console policy. External fetches are blocked in the main fixture; the body-size fixture invokes the webhook with a synthetic context and no provider request. Rate-limit responses are synthetic in this harness; separate pre-existing tests cover budget accounting. SQLite interleaving is controlled and does not simulate every Cloudflare scheduling behavior.

| Test | Outcome / evidence |
|---|---|
| NEW-AUTH-01 | Correct local RS256 accepted. Forged signature, wrong issuer, wrong audience, expired signed token and HS256 rejected with 401. No network request. Unlike the old unsigned-expiry probe, expiry was isolated using a valid local signature. |
| NEW-AUTH-02 | Signed client role=ADMIN does not override D1 CUSTOMER; 403. Blocked, revoked and deletion-tombstoned sessions rejected, 401. |
| NEW-AUTH-03 | **Finding:** unverified email submits listing, 201; admin with no second-factor claim reads users, 200. |
| NEW-IDOR-01 | Signed owner B cannot read owner A's workspace/image or edit/delete/reclassify A's listing/photos. Customer cannot adjust credits/settings, approve properties or reconcile payments. Synthetic records remain intact. |
| NEW-PHOTO-01 | Anonymous cover=200, customer locked extra=403, archived cover=404. |
| NEW-RESTRICT-01 | **Finding:** restricted owner's main edit=403, workspace category edit=200, workspace photo delete=200; stored photo bytes deleted. |
| NEW-REVIEW-01 | **Finding:** pause admin approval after state lookup; owner edits/resubmits; admin continues. Changed title is APPROVED at revision=2/published_revision=2. |
| NEW-INPUT-01 | **Finding:** valid JSON null produces generic 500 on five selected protected handlers; raw TypeError is not disclosed to clients. |
| NEW-CSRF-01 | Missing bearer token rejected, 401; hostile Origin not reflected in ACAO; customer's admin mutation remains 403. PATCH is a preflighted request, not a browser-simple form request. Static review also confirms form submissions carry no ambient application auth cookie. |
| NEW-UPLOAD-01 | **Finding:** a valid fixture JPEG with synthetic EXIF marker uploads, 201; stored bytes retain marker. No real GPS data used. |
| NEW-STORAGE-01 | **Finding:** extracted current logout callback leaves a synthetic private draft in mock localStorage. Function-level execution plus callback/state-source review; not a newly run end-to-end browser test. |
| NEW-BODY-01 | **Finding:** unsigned 1 MiB webhook stream is fully read before invalid headers/size are rejected, 400. No stress test or assertion of actual Worker exhaustion. |

Fresh `npm audit --json --ignore-scripts`: **0 critical/high/moderate/low advisories**, covering the complete resolved lockfile including development packages; see [`dependency-audit.json`](security-audit/2026-10-30/dependency-audit.json). This is not proof against unknown vulnerabilities, malicious packages or all supply-chain attacks.

Audit harness setup initially used an unavailable root Vitest binary and an incorrect relative import in the added fixture. Corrected paths use the existing API workspace Vitest 5.0.5; final 12-test output is authoritative. Earlier setup output is retained as non-application test history. No dependency installation or application edit was needed. Host Node was 22.23.2, with experimental SQLite warning; release CI uses Node 24.

## 4. Open findings and recommended regression tests

### S-01 — High — Previously exposed Cashfree production credential has no evidenced rotation

**Evidence:** historical merchant conversation and deployment records; `docs/launch-20261028/README.md` explicitly records conversion to Cloudflare Secrets while preserving the old value and leaves rotation pending. `apps/api/src/lib/cashfree.ts:19` uses the shared production secret for provider calls; `:144` uses it for webhook authentication. No credential was printed, tested for validity or newly found in Git.

**Impact:** if the exposed value remains valid and the required related identifiers are available, an unauthorized party could authenticate provider operations and/or forge trusted payment notifications. Secret binding storage prevents dashboard/source plaintext exposure but does not revoke an already exposed value. No actual misuse or compromise was established.

**Recommended fix:** merchant rotates the exposed credential, updates both API and webhook verification bindings securely, verifies provider-supported transition behavior, reviews provider activity and removes obsolete copies. Do not rotate blindly during live processing or paste replacements into chat/source. **Regression:** old credentials rejected at the provider; current valid signed webhook accepted, old-secret forgery rejected; exactly one grant under retries and reconciliation. Requires separately approved merchant interaction.

### S-02 — Medium — Unverified email identities can perform trust-sensitive actions

**Affected:** `apps/api/src/lib/security.ts:7-26`, `apps/web/src/AuthContext.tsx` registration, `migrations/0014_property_credits.sql` new-user credit trigger. **Proof:** NEW-AUTH-03, listing submission=201 with email_verified=false. The verified token's email claim is read but its verification flag is discarded.

**Impact:** users can act under email addresses they have not proved they own. Introductory credits are awarded once per Firebase UID, not once per person or verified phone. Additional valid identities therefore receive additional introductory allowances; the existing unique-credit index prevents same-UID double grants but does not provide Sybil resistance. This is not a forged-token attack, and no actual Firebase signup quota was bypassed/tested.

**Recommended fix:** define sensitive actions requiring verified email, implement server enforcement and resend/reload UX; assess verified-phone/device/risk checks for starter-credit abuse without collecting unnecessary personal data. Keep public FREE listings accessible according to business policy. **Regression:** unverified identities denied submit/enquiry/paid-sensitive actions with an explicit code; verified identities succeed; repeated provisioning of one UID never grants again; approved anti-abuse policy tested across multiple identities. Email verification alone cannot guarantee one account per person.

### S-03 — Medium — Admin second factor and recent authentication are not application-enforced

**Affected:** `apps/api/src/lib/security.ts:7-10,46`, `apps/api/src/management.ts:11`, admin middleware in `index.ts:208`. **Proof:** NEW-AUTH-03 reads all user profiles with an ADMIN token carrying no second-factor claim. Role authorization works; the gap is strength of the authorized identity, not customer-to-admin escalation.

**Impact:** compromise of a single-factor admin account/session exposes customer data and destructive controls. External Google/Firebase MFA enforcement might compensate, but was not inspected. No dedicated recent-login requirement exists for deletions, role changes or credit adjustments.

**Recommended fix:** approve an admin MFA policy using provider-supported MFA/2-step enforcement, separate admin accounts and recent-authentication requirements for sensitive actions; retain recovery procedures. **Regression:** no-factor admin denied where policy requires MFA; properly authenticated admin succeeds; stale auth_time denied destructive actions; legitimate recovery path tested separately. Do not treat a browser role check as sufficient.

### S-04 — Medium — Listing restriction bypass through workspace photo mutations

**Affected:** `apps/api/src/management.ts:12,142-146,250-258` vs `apps/api/src/index.ts:185-186` owner mutation restriction. **Proof:** NEW-RESTRICT-01: owner route edit=403, workspace category and deletion=200; property_image_data removed.

**Impact:** an administrator's listing restriction does not stop all changes to that owner's drafts. The bypass is limited to the caller's own draft/rejected photos, not another owner's files or an admin role.

**Recommended fix:** reuse a central listing-restriction mutation guard across owner and workspace routes; apply account/IP mutation limits consistently. Preserve deliberate administrative exceptions explicitly. **Regression:** a restricted owner cannot change category/delete/upload/reorder/edit through any route alias; unrestricted owner succeeds; other-owner IDOR remains denied; blocked accounts continue to fail authentication.

### S-05 — Medium — Approval is not bound to the revision the administrator reviewed

**Affected:** `apps/api/src/index.ts:192` owner update, `:211-213` review. **Proof:** NEW-REVIEW-01 pauses after initial pending-state read, edits/resubmits to revision 2, then resumes approval; changed content is published and published_revision is set to current revision 2.

**Impact:** a legitimate owner can race a moderation decision so it applies to a different revision. The owner still needs an admin to approve a pending listing; this is not autonomous self-approval. The existing revision columns do not provide protection because the review request/update does not compare the reviewed revision.

**Recommended fix:** include expected reviewed revision, condition approval and photo publication on state+revision in one atomic workflow, check affected rows and return conflict after intervening edits. **Regression:** approve revision N while owner writes N+1; approval fails safely and N+1 remains unapproved with no newly published photos. Also test concurrent archive/reject/delete and retries. Repeat on isolated D1 when separately authorized; the local test controls a reproducible interleaving only.

### S-06 — Medium — Webhook/JSON bodies are buffered before useful size rejection

**Affected:** `apps/api/src/lib/cashfree.ts:144-147`; legacy webhook `apps/api/src/index.ts:230`; JSON handlers generally use req.json without a shared early cap. The image-upload-specific `readLimitedBody` is a stronger pattern already present.

**Proof:** NEW-BODY-01 reads all 1,048,576 synthetic bytes before returning 400. Cashfree's 131,072-character check occurs after req.text, and necessary signature/timestamp headers are also read/validated after buffering. Byte limits and JavaScript character counts are different.

**Impact:** unauthenticated traffic can force avoidable allocation/CPU before authentication on the webhook. Cloudflare request ceilings and any WAF may reduce impact; this audit did not determine live rules or demonstrate memory exhaustion. Authenticated JSON routes also permit unnecessarily large parse operations before schema limits.

**Recommended fix:** validate mandatory header shape first, bound declared and actual streaming bytes with endpoint-specific limits before JSON/text parsing, reject early with 413, and assess an endpoint budget without breaking provider retries. **Regression:** declared-oversized and chunked/dishonest lengths stop promptly, missing signature does not drain a large body, ordinary signed decimal-byte payloads remain valid, invalid bodies allocate no payment/event rows. Use capped synthetic payloads; no production flood test.

### S-07 — Medium — Automatic off-device production database backups remain disabled

**Affected:** `.github/workflows/backup.yml:45`, `docs/github-setup-20261028/status.json`. **Evidence:** `DATABASE_BACKUPS_ENABLED=false`, token not configured, database job skipped, client-deferred setup. Encrypted source backup recovery is evidenced; automatic database export is not.

**Impact:** scheduled source protection does not protect ongoing users, properties, credit/payment ledgers or photo BLOBs. D1 Time Travel and historical local encrypted exports provide recovery options, but do not prove independent, current off-device coverage.

**Recommended fix:** after approval, scope a dedicated Cloudflare token, enable the gated job, securely escrow key material separately, verify an exported artifact by isolated restore, set failure notifications and agree retention/RPO/RTO. **Regression:** manually initiated authorized database job succeeds; all table/photo checks match; artifact decrypts/restores independently; failure alert reaches its owner. No change was made to the client's deferment.

### S-08 — Low — Normal logout retains private property drafts

**Affected:** `apps/web/src/AuthContext.tsx:92-100,172-174`, `apps/web/src/pages/ListingEditor.tsx:64-70`. **Proof:** NEW-STORAGE-01 executes the actual extracted logout callback and retains the synthetic address. Cleanup occurs only in the API-401 branch; the normal onAuthStateChanged(null) path does not perform it.

**Impact:** a later person with access to the same browser profile can inspect private drafts. This does not disclose data to an arbitrary remote visitor.

**Recommended fix:** centralize draft cleanup for explicit sign-out, rejected/expired sessions and account switches; consider session storage or intentionally retained server drafts. **Regression:** full browser logout and reload/account switch remove vilha-draft-* data while unrelated storage remains; sign-out still works when storage throws. The earlier claimed fix should not be considered closed.

### S-09 — Low — Raw uploads preserve location/other image metadata

**Affected:** `apps/api/src/index.ts:205`, `apps/api/src/lib/images.ts`, browser re-encoder `apps/web/src/lib/photos.ts`. **Proof:** NEW-UPLOAD-01 inserts a synthetic EXIF marker into a valid JPEG; accepted bytes retain it unchanged.

**Impact:** a raw client can publish EXIF/GPS metadata, potentially revealing a private location through an otherwise public cover photo. The standard browser encoder strips metadata; API callers are not required to use it. No real GPS coordinates were inspected or exposed in testing.

**Recommended fix:** strip EXIF/XMP/GPS server-side using a vetted bounded parser/encoder or approved image service; preserve correct orientation, dimensions and quality. **Regression:** synthetic GPS/EXIF/XMP absent after upload and serving, valid image remains readable, malformed metadata cannot cause excessive work. Header/signature/dimension checks are useful but not a complete image decoder or metadata sanitizer.

### S-10 — Low — TypeScript body annotations do not validate JSON null

**Affected:** `apps/api/src/index.ts:145-149,221`; `apps/api/src/management.ts:147,150,199` and related hand-written handlers. Exact selected paths are in NEW-INPUT-01 output. **Proof:** five PATCH routes return 500 on valid JSON null. SyntaxError normalization in index.ts:302 does not cover TypeError from dereferencing null.

**Impact:** avoidable server-error responses and monitoring noise. Generic error bodies and redacted logs prevented a stack/secret leak in the reproduction; no privilege escalation was found.

**Recommended fix:** parse all body shapes through runtime schemas/guards; distinguish invalid input from server failures. **Regression:** null, arrays, scalars, missing fields and malformed JSON return 400 without writes; valid requests preserve behavior. Do not merely map every TypeError to 400 and hide genuine programming failures.

### S-11 — Low — Existing email under another UID can prevent profile provisioning

**Affected:** `apps/api/src/lib/security.ts:19-23`, unique email constraint in `migrations/0001_initial.sql`. **Evidence:** source review: INSERT OR IGNORE then lookup by new UID returns no row on a different-UID/same-email conflict and authentication becomes 401. Existing truncation/first-request fixes do not resolve that case. Not newly reproduced against real Firebase accounts.

**Impact:** affected legitimate identities can be stuck after provider/account lifecycle inconsistencies. Do not “fix” this by relinking on unverified email alone.

**Recommended fix:** audited verified-identity conflict resolution/support path and a distinct safe error. **Regression:** long names and same-UID concurrency still work; different-UID email conflicts fail safely with actionable handling; one user cannot take another user's D1 role, listings, payment or credits.

### S-12 — Low — Predictable IP hashes and no enforced contact-message retention

**Affected:** `apps/api/src/index.ts:279`, `contact_messages` schema, scheduled cleanup at index.ts:306. **Evidence:** SHA256('contact:'+ip) is deterministic without a secret; current cleanup deletes old audit_logs, not contact_messages.

**Impact:** hashes of enumerable IPv4 addresses are reversible by guessing and linkable over time. A privacy notice alone is not an enforced retention process. This is pseudonymization weakness, not a new remote database read vulnerability.

**Recommended fix:** minimize/remove the field or use keyed pseudonymization with a defined rotation/retention policy; agree support-record retention and deletion requirements. **Regression:** no raw IP in stored/logged records, hashes cannot be reproduced without the key, expiry deletes only eligible records and preserves required disputes/evidence.

### S-13 — Low, conditional legacy path — Razorpay retries skip unfinished events

**Affected:** `apps/api/src/index.ts:230`. **Evidence:** any prior payment_events row returns duplicate=true, including RECEIVED/FAILED. The current Cashfree handler at cashfree.ts:159 skips only completed/ignored events and is not affected by this retry defect.

**Impact:** if legacy Razorpay webhook credentials remain enabled and processing fails after event insertion, a legitimate retry may never deliver the entitlement. Current live gateway is Cashfree; live reachability/configuration and pending historical Razorpay obligations were not inspected. No claim of a current Cashfree credit bypass is made.

**Recommended fix:** confirm historical obligations, retire/disable unnecessary legacy mutations or safely retry unfinished events with compatible idempotency. **Regression:** signed synthetic legacy event fails once after recording and succeeds on retry exactly once; concurrent delivery, refund ordering and historical data remain correct. Never switch the merchant back to Razorpay as part of this fix.

## 5. OWASP coverage and secure implementation evidence

Uses the current [OWASP Top 10:2025](https://top10.owasp.org/2025/0x00_2025-Introduction/) categories. This is a risk-based coverage map, not an OWASP certification or exhaustive ASVS verification.

| OWASP 2025 area | Reviewed controls / result | Gaps |
|---|---|---|
| A01 Broken Access Control | Actual signed-token role/IDOR/ownership denials; D1 role/status authoritative; workspace scopes and private photos checked; bearer design limits CSRF; server-generated image keys. Outbound provider/JWKS/Turnstile URLs are fixed, no arbitrary URL fetch identified. | S-04 restriction alias, S-05 moderation revision race. Real Firebase cross-account staging and edge-specific behavior unverified. SSRF reviewed by source, no active exploit scanner. |
| A02 Security Misconfiguration | Explicit API CORS allowlist, response headers/CSP, staging/prod D1 separation in TOML; unsafe legacy mutations retired. | Live Cloudflare/Firebase configuration, preview protection, TLS and DNS unverified. CSP permits broad *.workers.dev, *.firebaseapp.com and payment vendor domains; narrow where feasible after integration testing. |
| A03 Software Supply Chain Failures | Lockfile, current zero-advisory npm lookup, verified historical clean CI, read-only workflow permissions. | Actions use mutable @v4 tags, SDK is a vendor-managed runtime script, no attestation/SBOM/branch-protection evidence. Pin trusted action commits where practical. Advisory scan does not prove package provenance. |
| A04 Cryptographic Failures | RS256 issuer/audience/signature/expiry enforced; HMAC raw-body payment signatures; AES-256-GCM backups with separate key, authenticated-decryption evidence. | S-01 exposed-key closure; S-12 predictable IP pseudonyms; live TLS/secret permissions/key escrow unverified. |
| A05 Injection | Bound SQL values; dynamic sort/column/table fragments from server-controlled allowlists; locality is literal instr search; React escapes text; static policy renderer HTML-escapes content. No application dangerouslySetInnerHTML/eval/document.write sink found. | No exploitable SQLi or XSS identified in this review. Full browser payload matrix, image-decoder fuzzing and external SAST not run; absence is bounded by coverage. |
| A06 Insecure Design | Property-specific grants, per-UID starter-credit uniqueness, database credit debit/allocation and capacity triggers, approval workflow. | S-02 multi-identity/free-credit risk, S-05 race, S-06 resource buffering, S-07 recovery operations. Broader bot/credential-stuffing/WAF policies need verification. |
| A07 Authentication Failures | Genuine local RSA verification plus D1 blocked/revoked/deletion guards; Firebase handles passwords/OAuth; no D1 password store. | S-02 email ownership, S-03 MFA/recent-auth policy, S-11 provisioning. Real provider revocation timing, password rules, enumeration protection and admin MFA console state unverified. |
| A08 Software or Data Integrity Failures | Cashfree signatures and independently validated provider results; frozen plan terms; transactionally idempotent credit grants; encrypted artifact checksum/decryption/restore evidence. | S-05 revision binding, S-13 conditional legacy retry. Real Cashfree capture/refund delivery unverified. |
| A09 Security Logging and Alerting Failures | Request IDs, redacted error type/path, audit ledgers for sensitive admin operations, safe reconciliation counters. | Failure/abuse alerts, log access/retention, immutable off-account evidence and incident owner not proven. Contact retention S-12; audit logs share the application D1 and are not tamperproof against account compromise. |
| A10 Mishandling of Exceptional Conditions | Generic client errors, SyntaxError=400, image-cap failures atomic, payment network errors do not blindly grant, blocked/deleted guards, bounded provider retries. | S-06 late body rejection, S-10 null-body errors, S-11 identity conflict, conditional S-13 retry handling. Real provider outage/queue exhaustion recovery not stress-tested. |

For the 2021 taxonomy: authentication maps to A07; SQLi/XSS to A03; cryptography to A02; dependency/supply-chain to A06/A08; misconfiguration to A05; logging to A09; and SSRF (2021 A10) is incorporated in 2025 A01. Both access-control and business-design concerns were explicitly covered.

### Business logic / payment details

- **Initial credits:** new_user_property_credits awards from the admin setting on initial D1 user insertion. A partial unique index prevents multiple INITIAL lots for one UID. Existing production setting was last recorded as 1; this audit did not query or change it. Multiple genuine identities remain separate, as discussed in S-02.
- **Unlocks:** primary key `(user_uid,property_id)` and versioned unlock events isolate each property. Owner/phone matching is not an unlocking key. Repeated unlock is no-charge; a manually locked grant requires a new version/debit unless an administrator explicitly restores access. Cover remains public, additional images enforce server access. FREE property flags and configured photo previews are deliberate access rules, not bypasses. Anonymous FREE description availability does not itself expose an owner phone; owner contact is returned only when authenticated and eligible.
- **Credit safety:** trigger-enforced balances, allocations and spend records prevent negative remaining balances; expired/revoked lots are ignored. Paid lots expire according to frozen terms; unlocked properties persist independently of pack expiry unless manually locked. Refunds revoke unused purchased credits while preserving delivered unlock history by design; this is not automatically a refund exploit. Product acceptance should confirm that policy explicitly.
- **Purchase price/activation:** Cashfree order uses active server plan price, currency and saved phone; amount/term snapshots are stored before provider creation. Browser success is not trusted. Webhook or authenticated provider status confirms matching order/payment references, INR and exact amount. Unique subscription/payment/lot keys prevent duplicate grants. Foreign users cannot read another order's status.
- **Retries/refunds:** current 22 saved tests include forged/altered/wrong-amount events, exact raw decimal bytes, duplicates, frozen all-pack terms, failed/pending flows, purchase before prior expiry, cumulative partial/full refunds, failed-attempt refunds, deleted/revoked users and missed webhook recovery. Source is unchanged, so these were retained rather than run again. Background checks rotate at most eight recent 90-day orders per invocation, with five-second persisted per-order polling throttle; this is not an unlimited historical reconciliation service. No refund-creation API was added.
- **Remaining live payment evidence:** merchant approval and six successful status lookups do not prove payment collection, UPI availability, webhook delivery, settlement or credited purchase. Obtain a client-operated successful Cashfree order, prove exactly-once credit delivery and a property unlock, then test appropriate sandbox failure/cancel/refund journeys. No such charge was initiated in this audit.
- **Listings:** ownership is server-derived, Zod strips unrecognized fields, submissions go to pending review, admin controls publication. Commercial capacity now uses 0023 transactional triggers; storage/count caps use 0020/0022. S-05 remains independent of those fixes.

### Cloudflare / database / storage / CI

Current uploads insert metadata and BLOBs into D1 in a batch. Photo-count, listing and storage caps are enforced at insert time; archive does not delete photo bytes. Default safety ceilings are 20 draft/rejected listings, 50 non-archived listings, 50 MB/owner and 350 MB globally, with a 1,400,000-byte/photo and ten-photo cap. Admin ranges can be much larger than the account's plan supports: operational approval must accompany raising them. These caps are not a guarantee against all Worker/DO/query costs.

API bindings use distinct development/staging/production database IDs. There is no unauthenticated SQL console in source. Authenticated user-derived SQL values are bound. D1 account access, at-rest controls and Cloudflare token scopes are provider/account settings, not independently verified here. A browser's ability to call the API directly is expected; API authorization must remain the protection.

R2 PHOTOS is **not bound in current TOML** and the stored images are D1 BLOBs according to current source/release evidence. Fallback R2 code and a mandatory TypeScript PHOTOS type do not establish an active bucket. R2 public access, object policies, CORS, signed URLs and lifecycle are **not applicable to the current deployed storage evidence** and remain prerequisites for a future migration. Do not claim private R2 security from unused code. Review `project-documentation/R2_MIGRATION_GUIDE.md` before implementing it.

RateLimiter uses Durable Object storage, with per-user/IP budgets on selected owner mutations and IP budgets on contact/enquiry/order/manual reconciliation. The actual storage concurrency semantics use Cloudflare input gates; a simplistic Node mock race is not proof of a real Durable Object bypass. See [Cloudflare's concurrency guidance](https://developers.cloudflare.com/durable-objects/api/state/). Public catalogue/image reads, first-profile creation and several workspace mutations have no route-specific application throttle; bot/WAF/Firebase protections may exist externally but were not observed. No traffic flood was performed. Assess aggregate costs, shared-IP fairness, account creation abuse and notification ownership in staging.

The source-backup job uses a private repository guard, read-only token permissions, encryption and 30-day artifact retention. It is independent from the explicitly gated database job. The quality workflow executes npm ci and scripts in code under review; this is normal CI behavior, not by itself a demonstrated secret leak. Review branch protection, action pinning, secret scopes and backup workflow dispatch permissions. No branch setting was changed.

## 6. Unverified controls and deliberate exclusions

These are **not passed** simply because no issue was reproduced:

1. Current production Worker/Pages revision and response headers, API TLS minimums, Workers custom-domain routing, bypass routes, WAF/Bot rules, firewall/rate-limit dashboards, usage limits and notifications. Historical 15/28-Oct observations are retained only as dated evidence.
2. Actual Firebase password policy, email-enumeration protection, authorized domains/API key restrictions, token-revocation behavior, admin MFA enrollment/mandatory policy, OAuth redirect behavior, separate dev identities and administrator/service-account IAM privileges. The existing opt-in real Firebase identity deletion test remains skipped; do not enable it against production during an audit.
3. Rotation/revocation of the exposed Cashfree key; actual payment/refund webhook subscriptions, signing-version delivery, whitelisted domains, payment methods, settlement/refund events and real paid entitlement delivery.
4. Current Cloudflare Secret binding metadata/permissions, D1 plan/storage alarms, Time Travel retention settings, off-account key escrow, current restore duration/RPO/RTO and enabled off-device database job. The successful historical restore is not a fresh backup-health check.
5. Current DNSSEC, CAA, SPF/DMARC and registrar/account security; public preview retention/Access protection; custom API domain migration.
6. Real Cloudflare distributed contention, DO restarts, capped staging load, very large tables, provider outages and cost/bot exhaustion. Local SQLite and fixture counters are not a full edge-runtime simulation.
7. Semgrep, Gitleaks, OSV-Scanner, Trivy, ESLint security plugins and OWASP ZAP were not executed. No new tools or dependencies were installed. Current evidence uses manual source review, a bounded custom Git pattern scan, npm audit and isolated fixtures, not a claim that these named scanners passed.
8. Exhaustive DOM XSS/OAuth tests across browsers, arbitrary malformed-file fuzzing, malware scanning and every generated binary's embedded contents. Header/metadata tests do not validate every image decoder path.

## 7. Remediation order and acceptance plan — approval required before fixes

| Priority | Work | Acceptance / owner |
|---|---|---|
| P0 | Close exposed-key incident, S-01 | Merchant administrator supplies rotation/revocation evidence through secure channels; validate replacement without disclosing credentials. |
| P1 | Centralize listing restrictions; revision-bound approval; early body caps, S-04/05/06 | Developer changes reviewed; negative regression assertions replace FINDING expectations; local tests then isolated edge validation. |
| P1 | Agree email/admin MFA and starter-credit abuse policies, S-02/03 | Business owner + identity administrator approve friction/recovery; implement and test enforcement and legitimate users. |
| P1 | Complete controlled real Cashfree delivery evidence | Client-operated order and consented validation; no assumption a payment has occurred. |
| P1 | Enable and prove database backups when client approves, S-07 | Cloudflare/GitHub administrators configure least-privilege secrets, run/restore artifact and prove alerts; preserve the existing deferment until approval. |
| P2 | Logout cleanup, metadata stripping, body schemas, provisioning conflict, IP retention, S-08–12 | Targeted tests below each finding plus appropriate browser/privacy checks. |
| P2 | Confirm/retire conditional legacy provider behavior, S-13 | Preserve obligations/history, do not alter Cashfree behavior. |
| P2 | Verify external configuration/alerts and CI protections | Read-only dashboard evidence, approved staging probes and recorded ownership. |

No fix, deployment or production mutation is included in this audit. After approval, implement separate reviewable changes, rerun only impacted regressions, then perform an approved isolated staging assessment. Convert each audit FINDING assertion to the required secure outcome; retaining a passing vulnerable-behavior test is not acceptance.

## 8. Reproduction and evidence index

From the existing Windows workspace (no package install required):

```powershell
# Audit fixtures do not require real Firebase/provider credentials.
$env:VILHA_LIVE_FIREBASE_CREDENTIALS=$null
$env:VILHA_LIVE_FIREBASE_OPERATOR_TOKEN=$null
.\apps\api\node_modules\.bin\vitest.cmd run --config security-audit/2026-10-30/vitest.config.ts --reporter=verbose
npm.cmd audit --json --ignore-scripts
# Use the optional private clone argument to avoid the OneDrive Git-object issue:
python security-audit/2026-10-30/inventory.py "$env:LOCALAPPDATA\Vilha\security-audit-20261030\repository.git"
```

Paths assume the current workspace dependency layout: Vitest is installed under apps/api/node_modules. The audit config is separate from the application's normal test include pattern, so these deliberate vulnerable-behavior assertions are not added to production CI accidentally. No existing test configuration was edited.

- [Source/history scan and source hashes](security-audit/2026-10-30/inventory.json)
- [Reproducible isolated audit tests](security-audit/2026-10-30/audit.test.ts)
- [Bounded webhook-buffering proof](security-audit/2026-10-30/body-limit.test.ts)
- [Canonical final 12-test output](security-audit/2026-10-30/local-tests-final.txt)
- [Current dependency advisory result](security-audit/2026-10-30/dependency-audit.json)
- [Historical security evidence](security-audit/SECURITY_TEST_RESULTS.md)
- [Launch source/payment verification](docs/launch-20261028/README.md)
- [Verified source backup / deferred D1 status](docs/github-setup-20261028/README.md)
- [Historical cloud recovery evidence](docs/reliability-20261026/cloud-recovery.json)

Coding-pattern review identified misplaced cleanup, duplicated authorization boundaries, type assertions mistaken for validation, and state checks not bound to transaction-time revisions. These defects can occur in human- or AI-written code. Git history does not reliably establish authorship of individual lines, and no attribution was invented. Remediation should target the demonstrated behavior and regression evidence.
