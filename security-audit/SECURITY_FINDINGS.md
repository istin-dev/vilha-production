# Vilha — Security Findings

Audit date: 15 October 2026. Line numbers refer to the working tree on that date. "Confirmed" means reproduced at runtime (production read-only checks or the isolated harness); "code review" means identified in source but not reproduced.

| ID | Severity | Title | Status |
|---|---|---|---|
| F-01 | **High** | Unrestricted listing creation and photo uploads (storage exhaustion / cost) | Confirmed (harness) |
| F-02 | Medium | Published photos stay public after a listing is archived, returned or edited | Confirmed (harness) |
| F-03 | Medium | Email verification is never enforced | Code review |
| F-04 | Medium | No multi-factor authentication for administrator accounts | Code review |
| F-05 | Low | Malformed JSON causes HTTP 500 on five routes | Confirmed (harness) |
| F-06 | Low | Check-then-insert races on photo count and owner quota | Code review (not reproducible in harness) |
| F-07 | Low | Legacy admin endpoints lack input validation | Confirmed (harness) |
| F-08 | Low | API is only reachable on `workers.dev`, which accepts TLS 1.0/1.1 | Confirmed (production) |
| F-09 | Low | Old Pages deployments remain public; no staging/preview separation | Confirmed (production) |
| F-10 | Low | `localhost` is a Firebase authorised domain in production | Confirmed (production) |
| F-11 | Low | No CAA, DNSSEC, SPF or DMARC for vilha.in | Confirmed (production DNS) |
| F-12 | Low | Vulnerable development/test dependencies | Confirmed (npm audit) |
| F-13 | Low | User provisioning fails permanently on duplicate email or long names | Code review |
| F-14 | Low | Unsalted SHA-256 of visitor IP stored with contact messages | Code review |
| F-15 | Low | Listing drafts (private address, phone) persist in localStorage after sign-out | Code review |
| F-16 | Low | Webhook events recorded before processing (retry treated as duplicate) | Code review; payments not configured |
| F-17 | Low | Source not under version control; scheduled backups cannot run | Confirmed (repository state) |
| F-18 | Low | Photo metadata stripping depends on the browser | Code review |

No Critical findings. No SQL injection, IDOR/BOLA, privilege escalation, authentication bypass or secret exposure was found.

---

## F-01 — Unrestricted listing creation and photo uploads · High

- **Affected:** `POST /v1/owner/properties`, `POST /v1/owner/properties/:id/images`, `POST /v1/me/owner`; D1 storage.
- **Root cause:** Owner listing limits are disabled by default (`migrations/0007_free_properties_and_owner_controls.sql:12`) and the quota check only runs when enabled (`apps/api/src/index.ts:131`). Any signed-in user can become an owner (`index.ts:122`). Photos (up to 1.4 MB each, 10 per listing) are stored as BLOBs in D1 (`index.ts:137`). There is no per-account or per-IP rate limit on these routes (rate limits exist only for enquiries `index.ts:126` and contact `index.ts:190`), sign-up is open, and Turnstile is not configured.
- **Evidence:** Harness RES-01 — one account created **40 drafts and 120 photos in 0.65 s** with no throttling (`evidence/security-harness-run.txt`).
- **Impact:** A single free account can script uploads of ~14 MB per draft. The production database is **3.72 MB** today (`wrangler d1 info`, 15 Oct 2026). Cloudflare's published D1 per-database size limit is **500 MB on the Workers Free plan** and 10 GB on Workers Paid (re-check current limits). On the Free plan roughly 360 photos — about 36 fully-loaded drafts, a few minutes of scripting — would fill it, after which **all writes on the site fail** (new listings, enquiries, sign-ups, settings). On a paid plan it raises storage and row-write costs. Abuse content in drafts is invisible to the public but consumes admin attention.
- **Fix:** (1) Cap drafts per owner even when the paid limit is off (e.g. 20 non-archived listings) and cap total stored bytes per owner. (2) Add Durable-Object rate limits per user and per IP on listing create, update and photo upload (e.g. 30 uploads/hour). (3) Configure Turnstile on sign-up and listing creation, or use a Cloudflare WAF rate-limiting rule on `/v1/owner/*`. (4) Move photos to R2 (cheaper, not in the transactional DB) and add a cleanup job for drafts untouched for 30+ days. (5) Add a Cloudflare usage notification on D1 storage.
- **Verify:** Re-run harness RES-01 → requests beyond the cap return 429/409; confirm in staging that a scripted burst is throttled.

## F-02 — Published photos stay public after archive / return / re-edit · Medium

- **Affected:** `GET /v1/images/d1/:id` (`index.ts:198`); admin archive/return (`management.ts:34-38`); owner edits that move an approved listing back to DRAFT (`index.ts:133`).
- **Root cause:** The image route checks only `property_images.status='PUBLISHED'`, not the parent listing's state. Archiving, returning or re-editing a listing never un-publishes its photos. Responses also carry `Cache-Control: public, max-age=31536000, immutable`.
- **Evidence:** Harness VIS-03 — after archive: **200**; after return-for-changes: **200**.
- **Impact:** Contradicts the requirement that only approved, active listings are public. If an admin takes a listing down for an inappropriate or privacy-violating photo (e.g. showing a house number or people), the photo remains downloadable by anyone who has the URL (it appeared in public API responses while live) and may remain in browser caches for a year.
- **Fix:** Join the parent property in the image query (`… JOIN properties p ON p.id=i.property_id WHERE … AND p.state='APPROVED'`), or flip images back to a non-public status when a listing leaves APPROVED. Reduce `max-age` (e.g. 1 day) and drop `immutable` for D1-served photos. Add a regression test.
- **Verify:** Harness VIS-03 expects 404 after archive and after return; production spot check on a sample listing (archive → fetch photo URL → 404).

## F-03 — Email verification is never enforced · Medium

- **Affected:** `verifyFirebaseToken` / `loadAuthenticatedUser` (`apps/api/src/lib/security.ts:9,18`).
- **Root cause:** The `email_verified` claim is ignored. Firebase email/password sign-up creates accounts with any email address without proof of ownership (the frontend sends a verification email, `AuthContext.tsx`, but nothing requires it).
- **Impact:** Someone can register as `someone-else@example.com`, list properties, contact owners and appear to admins and owners under that identity. That matters on a property marketplace, where owners and buyers exchange phone numbers. (If the real owner later signs in with Google, Firebase usually takes the address over, but listings already made remain.)
- **Fix:** Require `email_verified === true` (Google accounts are verified automatically) for listing creation/submission, enquiries and paid actions; return a clear `EMAIL_NOT_VERIFIED` error with a "resend verification" action in the UI. Optionally block admin role for unverified accounts.
- **Verify:** Unit test: token with `email_verified:false` → 403 on owner/enquiry routes; staging test with a fresh unverified account.

## F-04 — No MFA for administrator accounts · Medium

- **Affected:** Admin console, `/v1/admin/*`, `/v1/manage/*` (`requireRole('ADMIN')`, `security.ts:42`).
- **Root cause:** Admin access is a single factor (password or Google). No MFA enrolment or `firebase.sign_in_second_factor` check exists.
- **Impact:** A phished or reused admin password gives full control: publish/delete listings, block users, read all members' emails and phone numbers, change prices.
- **Fix:** Use a Google Workspace / Google account with 2-Step Verification for the admin, and/or enable Firebase Identity Platform TOTP MFA (may change Firebase pricing — client decision) and require `sign_in_second_factor` in the token for ADMIN routes. Keep the admin account separate from day-to-day email.
- **Verify:** Admin token without a second factor → 403 on `/v1/manage/*`; with MFA → 200.

## F-05 — Malformed JSON causes HTTP 500 · Low

- **Affected:** `PATCH /v1/owner/properties/:id/images/order` (`index.ts:135`), `PATCH /v1/workspace/enquiries/:id` (`management.ts:55`), `PATCH /v1/admin/users/:uid/role` (`index.ts:149`), `POST /v1/admin/plans` (`index.ts:150`), `PATCH /v1/admin/settings/:key` (`index.ts:151`); `POST /v1/payments/order` has the same pattern (`index.ts:153`).
- **Root cause:** `await c.req.json()` without `.catch()`.
- **Evidence:** Harness ERR-01: all five → 500 `INTERNAL_ERROR` (generic body, no stack trace leaked).
- **Impact:** Noisy error logs and misleading monitoring; no data exposure.
- **Fix:** Use `.catch(() => null)` and return 400, or a shared JSON-body helper with zod validation.
- **Verify:** Harness ERR-01 expects 400 for every route.

## F-06 — Check-then-insert races · Low (code review)

- **Affected:** Photo limit (`index.ts:137`: COUNT then INSERT) and owner quota when enabled (`index.ts:131`: COUNT then INSERT).
- **Impact:** Concurrent requests may exceed the photo limit or free listing quota by a few items. Low impact today (owner limit disabled).
- **Note:** Could not be reproduced because the harness database serialises transactions — needs real D1 on staging.
- **Fix:** Use a single conditional statement, e.g. `INSERT … SELECT … WHERE (SELECT COUNT(*) …) < ?`, and check `meta.changes`.
- **Verify:** Staging: 20 parallel uploads to one draft → stored count ≤ limit.

## F-07 — Legacy admin endpoints lack input validation · Low

- **Affected:** `PATCH /v1/admin/settings/:key` (`index.ts:151`), `POST /v1/admin/plans` (`index.ts:150`), `GET /v1/admin/overview`, `GET /v1/admin/properties/pending` (`index.ts:141-142`) — superseded by `/v1/manage/*`, not used by the UI.
- **Evidence:** Harness INJ-02: setting `customer_free_unlocks` to an object was stored; `/v1/config` then returned `freeProperties: null` and the free-to-view feature switched off.
- **Impact:** Admin-only; an admin mistake or compromised admin script can break features. Larger attack surface than needed.
- **Fix:** Remove the legacy routes (or route them through the validated `/v1/manage/settings` logic).
- **Verify:** Routes return 404; harness INJ-02 updated accordingly.

## F-08 — API only on `workers.dev`, which accepts TLS 1.0/1.1 · Low

- **Evidence:** `openssl s_client -tls1` / `-tls1_1` against `vilha-api-production.vilha-in-official.workers.dev` negotiated TLS 1.0/1.1; `vilha.in` refuses both. `api.vilha.in` does not exist (NXDOMAIN).
- **Impact:** Legacy-protocol clients can connect to the API; zone-level controls (minimum TLS, WAF, rate-limit rules) do not apply to the workers.dev hostname.
- **Fix:** Add the custom domain `api.vilha.in` to the Worker, point the frontend at it, update the CSP, and disable the `workers.dev` route (`workers_dev = false`) once switched.
- **Verify:** `openssl s_client -tls1_1 -connect api.vilha.in:443` fails; workers.dev URL no longer serves the API.

## F-09 — Old deployments public; no environment separation · Low

- **Evidence:** `https://c554779b.vilha.pages.dev` (an earlier build) still serves and talks to the production API; 14 deployments exist. No staging Worker (`vilha-api-staging` not found). Pages is direct-upload with production settings only.
- **Impact:** Older frontend code (with since-fixed UI bugs) remains reachable; authorisation is server-side so no direct data exposure. Any future preview would write to production data.
- **Fix:** Delete superseded deployments (keep the last 2–3 for rollback) or protect `*.vilha.pages.dev` previews with Cloudflare Access; deploy a staging Worker + staging Pages build that use the staging D1 database.
- **Verify:** Old hash URL returns 404 or an Access login; staging API URL serves staging data.

## F-10 — `localhost` is an authorised Firebase domain · Low

- **Evidence:** Firebase public project config lists `localhost` alongside the production domains.
- **Impact:** A malicious page served on a victim's localhost (or a local dev tool) can run Firebase sign-in flows for this project; combined with phishing this eases OAuth abuse. Low likelihood.
- **Fix:** Remove `localhost` from the production project; use a separate Firebase project for development.
- **Verify:** Re-run `FB-project-config` → `localhost` absent.

## F-11 — No CAA, DNSSEC, SPF or DMARC · Low

- **Evidence:** DNS-over-HTTPS: no CAA, no DS record, no MX/SPF, no `_dmarc`.
- **Impact:** Any CA may issue certificates for vilha.in; DNS answers are not signed; anyone can send email that appears to come from `@vilha.in` (phishing customers/owners with fake "listing approved / pay now" mails).
- **Fix:** In Cloudflare DNS: enable DNSSEC (then add the DS record at Hostinger), add CAA records for the CAs Cloudflare uses, and — since vilha.in sends no mail — add `TXT v=spf1 -all`, `_dmarc TXT v=DMARC1; p=reject;` and a null MX (`MX 0 .`).
- **Verify:** DoH queries show the records; `AD=true` for vilha.in.

## F-12 — Vulnerable development/test dependencies · Low

- **Evidence:** `npm audit`: vitest 3.2.7 (tinypool critical, @vitest/mocker moderate) and the unused `@cloudflare/vitest-pool-workers` 0.9.14 (nested wrangler ≤4.113, miniflare, undici, ws, sharp). Production dependencies: 0 advisories; the top-level deploy `wrangler` 4.149.0 is unaffected.
- **Impact:** Risk limited to developer machines/CI running tests; nothing ships to users.
- **Fix:** Remove `@cloudflare/vitest-pool-workers` (unused — tests run in Node) and upgrade `vitest` to a fixed major (5.x) after checking test compatibility.
- **Verify:** `npm audit` → 0 advisories.

## F-13 — User provisioning fails permanently on conflicts · Low (code review)

- **Affected:** `apps/api/src/lib/security.ts:17-19`; `migrations/0001_initial.sql:5-6`.
- **Root cause:** The first-sign-in `INSERT INTO users` has no conflict handling. A new Firebase UID with an email already in D1 (e.g. account deleted and recreated, or provider change), or a display name longer than 120 characters, violates a constraint; the error is swallowed and the user always gets "session invalid" (401).
- **Fix:** Truncate names; on email conflict, link or flag for admin review instead of failing; log the condition.
- **Verify:** Unit test with a duplicate email and a 200-character name.

## F-14 — Unsalted IP hash in contact messages · Low (code review)

- **Affected:** `index.ts:193` (`sha256('contact:'+ip)`).
- **Impact:** IPv4 addresses can be recovered by brute force (2³² hashes), so the field is effectively personal data.
- **Fix:** Use an HMAC with a secret (`wrangler secret put IP_HASH_KEY`) or drop the column if not needed; document retention.

## F-15 — Drafts with private address persist after sign-out · Low (code review)

- **Affected:** `apps/web/src/pages/ListingEditor.tsx:47-51,60,200,229` (localStorage key `vilha-draft-<uid>-…`); `AuthContext.tsx:124-125` (logout does not clear it).
- **Impact:** On a shared device the next person can read the previous user's draft address and phone from browser storage.
- **Fix:** Remove `vilha-draft-*` keys on logout, or keep drafts in sessionStorage / server only.

## F-16 — Webhook marks events RECEIVED before processing · Low (code review)

- **Affected:** `index.ts:156-180`.
- **Impact:** If processing fails after the event row is written (transient D1 error), Razorpay's retry is answered as a duplicate and the paid plan is never granted. Payments are not configured yet.
- **Fix:** Treat `RECEIVED`/`FAILED` events as retryable (only skip `PROCESSED`/`IGNORED`), or insert the event row in the same batch as the entitlement change.

## F-17 — No version control; backup workflow cannot run · Low

- **Evidence:** `git log` → "does not have any commits yet"; no remote. `.github/workflows/backup.yml` therefore never runs.
- **Impact:** No change history or integrity trail for the code, no review before deploys, and no scheduled off-platform database export (D1 Time Travel still covers 7 days).
- **Fix:** Commit to the client-owned private GitHub repository, protect `main`, add the `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` secrets and test the backup workflow once.

## F-18 — Photo metadata stripping depends on the browser · Low (code review)

- **Affected:** `apps/web/src/lib/photos.ts` re-encodes images (removing EXIF/GPS); the API (`index.ts:137`) stores uploaded bytes as-is.
- **Impact:** A client that calls the API directly can publish photos containing GPS location of the property owner's home.
- **Fix:** Strip metadata server-side (Cloudflare Images, or a Worker-side JPEG/WebP segment filter that drops APP1/EXIF and XMP chunks) before approval.

---

## Informational (not vulnerabilities)

- **Wildcard CORS on Pages** (`Access-Control-Allow-Origin: *`): Cloudflare Pages default on public static files; no credentials involved and the API uses a strict allow-list (CORS-01…04). Not security-significant.
- **Payments (Razorpay):** code present (server-side pricing, signature verification, webhook-only entitlement — verified in harness AUTHZ-13) but **not configured** in production. Marked NOT IMPLEMENTED.
- **R2, `api.vilha.in`, `images.vilha.in`:** not set up; photos are served from D1 by the API.
- **Firebase web API key in the bundle** is public by design; restrict it to the site's HTTP referrers in Google Cloud Console as defence in depth (not verified — no Google Cloud access).
