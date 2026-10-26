# Vilha — Verified Security Architecture

Verified on 15 October 2026 from source code, Cloudflare/Firebase read-only queries and production responses. Where the brief's expected architecture differs from reality, the actual state is shown.

## Components (expected vs actual)

| Component | Expected | Actual (verified) |
|---|---|---|
| Frontend | React on Cloudflare Pages | ✅ React 19 + Vite + Tailwind, Pages project `vilha` (direct upload, production branch `main`), served on `vilha.in`, `www.vilha.in`, `vilha.pages.dev` and per-deployment hash URLs |
| Backend | Cloudflare Workers | ✅ Hono app, Worker `vilha-api-production`, reachable **only** at `vilha-api-production.vilha-in-official.workers.dev` |
| `api.vilha.in` | Custom API domain | ❌ Does not exist (NXDOMAIN) |
| Database | Cloudflare D1 | ✅ `vilha-production` (APAC, 15 tables, 3.72 MB). Migrations 0001–0007 |
| Image storage | Cloudflare R2 + `images.vilha.in` | ❌ R2 not enabled; `images.vilha.in` does not exist. Photos are BLOBs in D1 (`property_image_data`), served by the API at `/v1/images/d1/<id>` |
| Authentication | Firebase Authentication | ✅ Project `vilha-b84ba`; email/password + Google; email-enumeration protection on |
| Rate limiting | — | Durable Object `RateLimiter` (enquiries 8/h/IP, contact 5/h/IP) |
| Payments | Not implemented (per brief) | Razorpay code present but **not configured** (no secrets) |
| Turnstile | — | Code present, **not configured** |
| Staging | Separate staging | ❌ Staging D1 database exists; staging Worker not deployed; no staging frontend |
| Secrets | Server-side | Worker secrets: `FIREBASE_PROJECT_ID` only. No secrets in code or `wrangler.toml` |
| Version control | Client GitHub repo | ❌ Local repository with no commits/remote |

## Trust boundaries

```text
 Browser (untrusted)
   │  React SPA — no authority; hides/shows UI only
   │  Firebase JS SDK ──► Google Identity Toolkit (issues RS256 ID token, 1 h)
   │
   ├─ HTTPS ──► Cloudflare Pages (static files only; CSP, HSTS, XFO DENY)
   │
   └─ HTTPS + Authorization: Bearer <Firebase ID token>
        ▼
 Cloudflare Worker (trust boundary — all decisions here)
   1. CORS allow-list (vilha.in, www.vilha.in, vilha.pages.dev)
   2. authenticate: jose RS256 verify against Google JWKS (iss, aud, exp, max age 1 h)
   3. Load D1 user row → role, BLOCKED status, session-revocation epoch, listing restriction
   4. requireRole (OWNER/ADMIN) per route prefix
   5. Ownership enforced inside SQL (`… WHERE id=? AND owner_uid=?`)
   6. Input validation (zod / explicit checks), parameterised SQL
        ▼
 Cloudflare D1 (authoritative data: users, roles, listings, photos, payments, audit log)

 Razorpay ──(HMAC-signed webhook, raw body)──► Worker   [not configured]
```

Key properties verified:
- The browser never decides roles, prices, ownership, approval or entitlements; zod strips unknown fields (mass assignment blocked — AUTHZ-08).
- Roles live only in D1. Self-service can move CUSTOMER → OWNER (intended), never → ADMIN (AUTHZ-10). First admin via a one-time secret that is not currently set.
- Blocking sets `status=BLOCKED` and a session epoch; every request re-reads the row (AUTHN-11).
- Public listing responses are "locked" projections (no description, phone, private address); full details only for owner/admin, active unlimited plan, or the free-to-view set when signed in (DATA-01…03, VIS-05).
- Unapproved photos are never public (VIS-02). Known gap: published photos remain public after the listing leaves APPROVED (F-02).

## Endpoint authorization matrix

Auth = Firebase ID token required. Role = enforced role. Ownership = how object access is scoped. Result = audit evidence.

| Method | Route | Auth | Role | Ownership / scoping | Implementation | Result |
|---|---|---|---|---|---|---|
| GET | `/health` | No | — | — | static | PASS (HDR-03) |
| GET | `/v1/properties` | No | — | `state='APPROVED'`, houses + land-for-sale only; locked projection | `index.ts:54` | PASS (DATA-01, INJ-02) |
| GET | `/v1/localities` | No | — | approved only | `index.ts:82` | PASS |
| GET | `/v1/properties/:slug` | Optional | — | approved only; full details only if owner/admin/plan/free-set | `index.ts:88` | PASS (DATA-02/03, VIS-01/05) |
| GET | `/v1/config` | No | — | public settings | `index.ts:98` | PASS |
| GET | `/v1/plans` | No | — | active plans | `index.ts:104` | PASS |
| POST | `/v1/contact` | Optional | — | rate limit 5/h/IP; Turnstile if configured | `index.ts:189` | PASS (code); WARNING F-14 |
| POST | `/v1/payments/webhook` | HMAC | — | raw-body HMAC, idempotent event id | `index.ts:156` | NOT IMPLEMENTED (503); F-16 |
| GET | `/v1/images/*` | No | — | `d1/<id>` with PUBLISHED status; `public/` R2 keys | `index.ts:198` | PASS (IMG-*); **FAIL F-02** |
| GET | `/v1/me` | Yes | any | self | `index.ts:110` | PASS (AUTHN-01) |
| PATCH | `/v1/me/profile` | Yes | any | self; only name/phone | `index.ts:111` | PASS (AUTHZ-10) |
| GET | `/v1/me/access` | Yes | any | self | `index.ts:120` | PASS |
| POST | `/v1/properties/:id/unlock` | Yes | any | legacy; returns PLAN_REQUIRED unless full access | `index.ts:121` | PASS |
| POST | `/v1/me/owner` | Yes | any | self; CUSTOMER→OWNER only; blocked if restricted | `index.ts:122` | PASS (AUTHZ-10/12); contributes to F-01 |
| GET/POST/DELETE | `/v1/favourites[/:propertyId]` | Yes | any | `user_uid=self`; approved properties only | `index.ts:123` | PASS (VIS-01) |
| GET | `/v1/enquiries` | Yes | any | `customer_uid` or `owner_uid = self` | `index.ts:124` | PASS (AUTHZ-06) |
| POST | `/v1/properties/:id/enquiries` | Yes | any | approved property, not own, full access required; 8/h/IP | `index.ts:126` | PASS |
| GET | `/v1/owner/properties` | Yes | OWNER/ADMIN | `owner_uid=self` | `index.ts:130` | PASS (AUTHZ-02) |
| POST | `/v1/owner/properties` | Yes | OWNER/ADMIN, not restricted | owner from token; quota if enabled | `index.ts:131` | PASS (AUTHZ-08/12); **FAIL F-01**; WARNING F-06 |
| PUT | `/v1/owner/properties/:id` | Yes | OWNER/ADMIN, not restricted | `WHERE id=? AND owner_uid=?` | `index.ts:133` | PASS (AUTHZ-04/08/09) |
| POST | `/v1/owner/properties/:id/archive` | Yes | OWNER/ADMIN, not restricted | `owner_uid=self` | `index.ts:134` | PASS (AUTHZ-04) |
| PATCH | `/v1/owner/properties/:id/images/order` | Yes | OWNER/ADMIN, not restricted | property owned + DRAFT/REJECTED; image `property_id` + `owner_uid` | `index.ts:135` | PASS (AUTHZ-04/05); **FAIL F-05** |
| POST | `/v1/owner/properties/:id/images` | Yes | OWNER/ADMIN, not restricted | property owned + DRAFT/REJECTED; magic bytes, size, dimensions, count | `index.ts:137` | PASS (UPL-01/02/04); **FAIL F-01**; WARNING F-06 |
| POST | `/v1/bootstrap` | Yes + secret | any | only if secret set and no admin exists | `index.ts:139` | PASS (secret absent → 410) |
| GET | `/v1/admin/overview`, `/v1/admin/properties/pending` | Yes | ADMIN | — | `index.ts:141-142` (legacy) | PASS (AUTHZ-01); F-07 |
| POST | `/v1/admin/properties/:id/review` | Yes | ADMIN | only PENDING_REVIEW | `index.ts:143` | PASS (AUTHZ-09) |
| POST | `/v1/admin/users/:uid/block`, `/unblock` | Yes | ADMIN | not self, not ADMIN targets | `index.ts:147-148` | PASS (AUTHZ-11) |
| PATCH | `/v1/admin/users/:uid/role` | Yes | ADMIN | CUSTOMER/OWNER only; not ADMIN targets | `index.ts:149` | PASS (AUTHZ-10/11); FAIL F-05 |
| POST | `/v1/admin/plans` | Yes | ADMIN | legacy | `index.ts:150` | PASS (AUTHZ-01); F-05, F-07 |
| PATCH | `/v1/admin/settings/:key` | Yes | ADMIN | legacy, unvalidated | `index.ts:151` | **FAIL F-07**; F-05 |
| POST | `/v1/payments/order` | Yes | any | server-side price | `index.ts:153` | NOT IMPLEMENTED (not configured) |
| POST | `/v1/payments/verify` | Yes | any | order must belong to caller; never grants | `index.ts:154` | PASS (AUTHZ-13) |
| GET | `/v1/payments/:orderId/status` | Yes | any | `user_uid=self` | `index.ts:182` | PASS (AUTHZ-07) |
| GET | `/v1/workspace/config` | Yes | any | — | `management.ts:8` | PASS |
| GET | `/v1/workspace/listings/:id` | Yes | owner or ADMIN | `owner_uid=self OR admin` | `management.ts:41` | PASS (AUTHZ-04) |
| GET | `/v1/workspace/images/:id` | Yes | owner or ADMIN | via property owner; `no-store` | `management.ts:45` | PASS (AUTHZ-04, UPL-02) |
| DELETE | `/v1/workspace/listings/:id/images/:imageId` | Yes | owner | owned + DRAFT/REJECTED; image must belong to property | `management.ts:50` | PASS (AUTHZ-05) |
| GET | `/v1/workspace/enquiries` | Yes | any | party to the enquiry | `management.ts:54` | PASS (AUTHZ-06) |
| PATCH | `/v1/workspace/enquiries/:id` | Yes | receiving owner | `owner_uid=self` | `management.ts:55` | PASS (AUTHZ-06); FAIL F-05 |
| GET | `/v1/workspace/unlocked` | Yes | any | self | `management.ts:56` | PASS |
| GET | `/v1/manage/listings`, `users`, `payments`, `subscriptions`, `activity`, `settings`, `plans`, `messages` | Yes | ADMIN | — (admin sees all) | `management.ts:10-26,57` | PASS (AUTHZ-01) |
| PATCH | `/v1/manage/settings` | Yes | ADMIN | validated ranges/types | `management.ts:20` | PASS |
| POST/PATCH/DELETE | `/v1/manage/plans[/:id]` | Yes | ADMIN | free plan protected; purchased plans not deletable | `management.ts:27,61,76` | PASS (AUTHZ-01, existing tests) |
| PATCH/DELETE | `/v1/manage/listings/:id` | Yes | ADMIN | valid transitions; delete cascades + audit | `management.ts:34,124` | PASS (VIS-04); FAIL F-02 (archive keeps photos public) |
| PATCH | `/v1/manage/listings/:id/free` | Yes | ADMIN | published only; count limit | `management.ts:90` | PASS |
| PATCH | `/v1/manage/users/:uid/listing` | Yes | ADMIN | not ADMIN targets | `management.ts:113` | PASS (AUTHZ-11/12) |
| PATCH | `/v1/manage/messages/:id` | Yes | ADMIN | — | `management.ts:58` | PASS |

All admin writes insert an `audit_logs` row (actor, action, target, timestamp). Audit rows older than 730 days are purged by the daily cron.

## Data classification

| Data | Where | Who can read |
|---|---|---|
| Firebase password hashes | Firebase only | Nobody in Vilha (never stored in D1) |
| Email, phone, role, status | D1 `users` | The user; admins (People page); owner phone shown to members with full access to that listing |
| Private property address | D1 `properties.private_address` | Owner and admins only (never in public responses — VIS-05) |
| Draft/pending/rejected listings and staged photos | D1 | Owner and admins only (VIS-01/02) |
| Contact messages | D1 `contact_messages` (+ unsalted IP hash) | Admins |
| Payment records | D1 `payments`, `payment_events` (no card data) | The payer (status only); admins |
| Audit log | D1 `audit_logs` | Admins |
