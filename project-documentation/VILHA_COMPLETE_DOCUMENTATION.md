# VILHA COMPLETE TECHNICAL DOCUMENTATION

Source audit and developer handover | 26 October 2026 | vilha.in

## 1. Scope, evidence and reading guide

This document describes what the existing repository implements. It does not certify the present Cloudflare account, Firebase console, Cashfree merchant approval or real payment delivery. Evidence labels: **SOURCE** = inspected implementation/configuration; **LOCAL PASS** = rerun during this audit; **HISTORICAL** = stored reports or prior merchant evidence; **UNVERIFIED** = requires live/provider/account access; **PROPOSED** = future design, not shipped.

No application source, production data, cloud settings or deployment was changed. The audit applied the SQL migrations only to in-memory SQLite and ran safe Node/Vitest tests with the live Firebase credentials removed from that test process. TypeScript checks used no-emit mode. No old seed/reset/provision/deployment script was executed. Private environment-file contents were not read. Secrets, PAN details, service-account private keys and private user records are excluded.

Start with sections 2–4 and 12 for status, sections 5–10 for implementation, section 11 for security, and sections 13–15 for operations/future work. Appendices contain exact source inventory, schema, API routes, function and SQL catalogues, and historical evidence indexes. Companion PENDING_TASKS.md and R2_MIGRATION_GUIDE.md contain prioritized action and migration detail. AI_PROJECT_CONTEXT.md is the future-session starting point.

## 2. Purpose and current development state

Vilha is a property-classifieds marketplace focused on houses for sale/rent and land for sale, with a configured district/locality model. Owners submit listings for administrator review. Customers browse public facts and use property-specific credits to unlock full descriptions, additional photos and advertiser contact actions. Plans sell digital information credits or optional extra listing allowances; the site does not implement property-sale, rental-deposit or brokerage payment collection.

The current payment gateway is **Cashfree**. Legacy Razorpay code and named database columns remain for historical compatibility and must not be mistaken for the active gateway. Payments are one-time purchases; an internal subscriptions table records validity and allowance, not a Cashfree recurring debit mandate.

Core catalogue, user/owner/admin workspaces, property-credit ledger, upload/approval, search, favourites, compare, legal/support and Cashfree adapter are implemented. They are not evidence of real-property authenticity, completed provider KYC, production-scale load readiness or successful real payment fulfilment. Full KYC/UPI was pending in the latest supplied merchant evidence. The 24 October support estimate has passed as of this audit; actual approval must be checked with Cashfree. R2 is future work.

Repository history: branch master has no commits; git log --all finds no commits and git remote -v is empty. All project source is untracked. Two refs/codex/turn-diffs/checkpoints objects do exist, but git cat-file identifies both as trees, not commits. Their source/migration diff has 48 changed paths, including later Cashfree, property-credit, admin-deletion and land modules/migrations. The whole-tree comparison shows 272 changed paths, 11,746 insertions and 411 deletions, including generated/evidence files. These are limited tool snapshots without commit parents, authorship or an auditable release chain; see GIT_CHECKPOINT_DIFF.txt. docs/DEPLOYMENT.md records operational releases, not a substitute for Git commits. This remains a material handover risk.

### 2.1 Stack and runtime

| Layer | Implementation |
| --- | --- |
| Workspace | npm workspaces apps/*; package version 0.1.0; packageManager npm@10.9.2. |
| Frontend | React 19, React Router 7, TypeScript, Vite 7, Tailwind 4, Lucide icons; lazy route chunks. |
| Authentication | Firebase email/password and Google sign-in through modular @firebase/app and @firebase/auth. |
| API | Cloudflare Worker, Hono 4, Zod 4 validation, jose JWT verification, Web Crypto HMAC/SHA-256. |
| Database | Cloudflare D1; ordered SQLite migrations 0001–0021; foreign keys, indexes, financial/access triggers. |
| Image bytes | D1 property_image_data BLOBs; partial dormant R2 read/publish/delete branches. |
| Rate limits | SQLite-backed Durable Object RateLimiter; selected API routes only. |
| Payments | Cashfree hosted JS v3 + server Payments API 2026-01-01; signed webhook and server reconciliation. |
| Hosting | Cloudflare Pages static build, separate Workers and D1 per configured environment; public site vilha.in. |
| Testing | Vitest in Node; node:sqlite in-memory D1 adapters; provider/auth mocks; Playwright-style fixture scripts. |
| Backups | GitHub workflow supplied, operation unverified; D1 Time Travel platform capability; R2 backup bucket not configured in Wrangler. |

Versions above are the package major families; exact lock versions are listed in the dependency appendix. A read-only semver review found one mismatch: the API manifest requests @cloudflare/workers-types ^4.20251011.0 but the lock resolves 5.20261012.1. Existing installed tests/type checks pass, but clean installation is unverified and this mismatch needs resolution. See LOCKFILE_REVIEW.json. Recommended Node 24 follows the existing backup workflow and avoids older runtimes without node:sqlite.

## 3. Architecture and trust boundaries

![Current architecture](architecture.png)

The browser downloads public static files from Pages and calls the Worker API using VITE_API_URL. Firebase issues ID tokens; the Worker validates signature/issuer/audience/age using Google JWKS, then reads D1 for current role, block state and deletion tombstones. Frontend role guards improve navigation but do not authorize data.

The Worker owns private field projection, current property costs, credit allocation, upload validation and provider credentials. D1 triggers make grants/credit spends and admin adjustment history consistent within database transactions. A Durable Object serializes each IP-derived rate bucket. Cashfree checkout receives only an order session, never the secret key. Signed Cashfree events or authenticated server-to-server status reconciliation activate purchases.

An approved public photo URL does not imply publicly accessible object storage. The image endpoint checks current parent state and per-user/per-photo rules on every request. Browser original downloads already delivered cannot be technically recalled; admin locking controls subsequent requests and UI visibility.

### 3.1 Typical request paths

| Journey | Connection chain |
| --- | --- |
| Search | Home/SearchPage → lib/api → GET /v1/properties → bound SQL filters → publicProperty/listingPhotos/propertyAccess → result cards. |
| Sign-in | AuthPage → Firebase SDK → ID token → /v1/me → verifyFirebaseToken + D1 profile provisioning → accessSummary. |
| Owner submission | ListingEditor → become owner/profile → save DRAFT → compress/upload photos → full image order → PUT submit → PENDING_REVIEW. |
| Publish | Admin → authenticated review → image publication + approved revision/state + audit → public search and image route. |
| Paid access | PropertyDetail explicit button → POST unlock → DB balance/allocation triggers → reload property → refresh credits → authenticated photos/contact links. |
| Recharge | Plans → server-priced Cashfree order → session checkout → signed success/status → capture batch → subscription + credit lot → refreshed balance. |
| Admin deletion | People → confirmed UID → D1 PENDING tombstone/block/archive → Firebase delete → COMPLETE anonymization/revoke + audit; retry on failure. |

## 4. Project layout and connection map

Root package.json orchestrates npm workspaces. apps/web contains the client; apps/api contains API, auth/access/payment libraries and tests. migrations is the canonical schema evolution. scripts contains QA, public HTML rendering and several historically destructive sample/reset tools. docs contains previous manuals/reports/screenshots; security-audit contains the dated security assessment. .github/workflows/backup.yml is the only supplied GitHub automation. project-documentation is this audit output.

### 4.1 Important implementation files

| File/group | Responsibility and important connections |
| --- | --- |
| apps/web/src/main.tsx | React root/provider composition; connects AuthProvider, shortlist state and App. |
| apps/web/src/App.tsx | Public/protected routes, lazy loading, one-time reload for missing deployment chunks, common error screen. |
| apps/web/src/AuthContext.tsx | Firebase session/profile/access lifecycle; register/login/reset/Google/logout; profile and pack-expiry/focus refresh. |
| apps/web/src/firebase.ts | Public Firebase client initialization; actual environment values deliberately not copied. |
| apps/web/src/lib/api.ts | API base URL, Bearer header, JSON/binary request handling and typed ApiError. |
| apps/web/src/lib/hooks.ts | Cached config promise, page metadata, debouncing and sticky filter sizing. |
| apps/web/src/lib/shortlist.tsx | Server favourites + optimistic rollback; four-item localStorage compare; cross-tab storage sync. |
| apps/web/src/pages/*.tsx | Home, search, details, authentication, dashboard, owner editor, plans, admin, compare, contact and legal views. |
| apps/web/src/components/* | Layout, galleries/cards, authenticated images, credit display, admin grants, unlocked list, workspace shells and shared UI. |
| apps/web/src/lib/policies.ts | Shared business/policy/support copy; rendered in React and generated public HTML. |
| apps/api/src/index.ts | Middleware and primary routes: catalogue/profile/owner/review/payments/contact/images, cron and global errors. |
| apps/api/src/management.ts | Admin management APIs, workspace data/images, manual grants, credit adjustments, deletion and messages. |
| apps/api/src/lib/security.ts | Firebase JWT, profile load, auth/role middleware, crypto, Turnstile and RateLimiter. |
| apps/api/src/lib/access.ts | Property-specific grant decision, valid credit summary, trigger-backed unlock, cover/preview rules. |
| apps/api/src/lib/cashfree.ts | Server order, amount parsing, HMAC verification, exact attempt validation, capture/refund batches and reconciliation. |
| apps/api/src/lib/paymentAvailability.ts | Checkout flag + provider/credentials/mode guard; production refuses sandbox mode. |
| apps/api/src/lib/db.ts, land.ts, validation.ts | Public/private data projection, house/land mappings, field normalization and Zod constraints. |
| apps/api/src/lib/images.ts | Header-based JPEG/PNG/WebP dimensions; minimum longest side 480 px, upper dimension bounds. |
| apps/api/src/lib/firebaseAdmin.ts | Service-account project validation, signed OAuth exchange, UID-scoped provider deletion and token caching. |
| apps/api/wrangler.toml | Worker names, D1, environment vars, Durable Object migration and cron; no R2 binding. |
| scripts/render-public-pages.mjs | Build-time static policy/contact/home navigation content for review tools without JS. |
| apps/web/public/_headers, _redirects | CSP/HSTS/cache/Permissions-Policy and SPA rewrite. |

The complete inventory and function/route appendices below provide paths and line references. A symbol catalogue is an index, not a claim that every internal arrow callback is a separately documented API.

## 5. Implemented features and behavior

### 5.1 Catalogue, discovery and public display

Home loads latest and FREE listings plus locality suggestions. House sale/rent and Land sale are the supported forms. Database CHECK constraints still permit Apartment/Commercial from the original schema, but current form/API/search intentionally restrict to House/Plot; land rent is rejected. Do not advertise those old types as supported features.

Search parameters are URL-driven and debounced in SearchPage. API uses bound parameters, escapes LIKE wildcards in locality/title matching and selects sort SQL from an allow-list. Pagination is page 1–1000 and limit 1–24 (default 12). The newest order prioritizes is_premium then approval/create timestamps; no current Cashfree product directly assigns premium ranking. Free-only selects approved free_preview rows, not a count of owners.

Filters implemented: purpose/type/locality/title match, minimum bedrooms, min/max INR price, min/max square-foot area, furnishing, bike/car parking, selected amenities, tenant preference, pets, maximum deposit, available-by date. Plot-only filters include land type, road access, facing, boundary, approval, electricity, water, minimum road width and open sides. Null optional fields do not match filters requiring a value. API supports area_desc sorting even if a particular frontend control exposes only a subset. There is no full-text engine, geospatial radius search or external map API integration.

Property facts, cover, price, amenities and locality are public. Full description is actually redacted server-side until property access is allowed; earlier requirements asking for fully free descriptions were superseded. Private address and latitude/longitude are omitted from public property serializers even after a customer unlock. Paid phone/name fields require both access and a signed-in user. FREE descriptions/photos may be anonymous, but FREE contacts still require sign-in. Property detail also handles unavailable/archive state with 404, favourites, share API/clipboard and comparison.

### 5.2 Users, favourites and compare

Registration uses Firebase email/password, updates display name, patches the Vilha profile and sends a verification email. Google popup falls back to redirect when blocked. Password verification/reset is performed by Firebase, not D1. D1 stores profile/role/status and may retain old/imported synthetic accounts without a Firebase credential; seeing a row in People does not prove a working login exists. There are no plaintext password columns.

Favourites use favourites(user_uid,property_id), sign-in, approved-property checks and idempotent insert/delete. The client optimistically updates the heart and rolls back on API failure; saved properties load into the dashboard. Compare is a browser-local list of ID/title objects under vilha-compare, maximum four, synchronized across tabs; comparison facts come from the approved-only API, with the same access-aware projection. Compare is not a server-persisted account preference.

Dashboard aggregates saved properties, enquiries, access summary and owned listings. It exposes profile updates, listing management, purchase history and a separate unlocked-properties tab. Home, search quick categories and account navigation link to /dashboard?tab=unlocked. That list queries saved grants with no locked_at and approved properties, displays unlock dates and refreshes on focus. It is not inferred from shared owner phone numbers.

### 5.3 Owner listing workflow

The editor is a multi-step form with local draft persistence by UID/edit ID, dynamic fields, validation, photo preview, cover choice and a review step. It promotes an unrestricted CUSTOMER to OWNER through an authenticated endpoint; ADMIN keeps its role. A listing-restricted user can still browse but cannot create/edit through owner mutation routes.

The client saves a DRAFT first, uploads remaining compressed photos sequentially, fetches the actual stored image list, sends every image ID exactly once to select cover/order, then submits for review. Partial upload failures can be resumed using saved IDs. Phone is stored in the user profile and required on submission. The backend validates title 5–120, description 20–5000, positive integer minor-unit price, area, location/address, enums, number ranges and type-specific requirements. A direct API submission is not equivalent to passing the editor review; current API review does not enforce a minimum-photo count.

States: DRAFT → PENDING_REVIEW → APPROVED or REJECTED. Owner updates return a non-archived listing to DRAFT or PENDING_REVIEW and increment revision; formerly approved content disappears from public search until reapproval. Owner archive is supported. Admin restore changes ARCHIVED to PENDING_REVIEW, not directly live. Deletion-tombstone guards prevent republishing a deleted owner's listing.

Owner quotas are optional: owner_listing_limit_enabled and owner_free_quota determine when an active LISTING_ALLOWANCE subscription is required. Quota counts non-archived rows, including drafts. Extra listing use increments allowance_used during creation; archiving does not automatically replenish that historical allowance counter. There is no unconditional global draft or byte quota. The conditional reservation race is tracked in PENDING_TASKS.md.

### 5.4 House and land details

House fields include bedrooms/bathrooms, furnishing, cardinal facing and relative open sides FRONT/BACK/LEFT/RIGHT. Building extras cover age, floor, parking, lift/CCTV/geyser/power backup. House rent includes availability date, deposit, tenant preference and pets. Nearby places store named distances in km; coordinates and address remain private. House photos include FRONT_VIEW (Front View / House Entrance), HALL, BEDROOM, KITCHEN, BATHROOM, BALCONY, EXTERIOR and OTHER.

Land is stored as property_type=Plot and purpose=SALE. Required new-land fields are area, price, locality/address, land type and road access. Units are SQFT, CENTS (435.6 sq ft) and ACRES (43,560 sq ft); API verifies rounded conversion matches area_sqft. Optional fields include road width, paired length/width, eight-direction facing, number/directions of open sides, boundary, DTCP/CMDA/other/not-approved/unknown, electricity and water availability. API requires directions/count agreement and paired dimensions. Legacy plots lacking both new required fields can be edited without invented values when the old client omits them; newly supplied fields are validated. Switching types clears house-only/land-only values and normalizes photo categories. Land has one LAND photo group, not room categories.

### 5.5 Uploads, cover and photo visibility

Browser checkPhoto rejects undecodable files and longest sides below 480 px; marks below 1000 px as low resolution. preparePhoto re-encodes WebP or JPEG, scales to 2048 then 1600 as necessary, tries decreasing quality and strips EXIF through canvas. API independently checks actual magic bytes, maximum configured bytes (1,400,000), dimensions and MIME, but does not server-side re-encode or strip metadata. Supported formats are JPEG, PNG and WebP. HEIC/SVG/GIF are not accepted by this implementation.

Maximum ten non-DELETED images per property is enforced both in the handler and migration 0020's insert trigger, with a lower configured max allowed. Only DRAFT/REJECTED listing photos can be changed by owners. Full ordering prevents accidental partial-cover saves. The first PUBLISHED photo ordered by sort_order,id is always public, regardless of free_visible, starter credit setting or a user's manual admin lock.

For other photos: unlocked/admin/owner access and admin-selected FREE properties or preview rules determine visibility. free_visible true/false overrides the default for that photo; global free_photo_count has an effective minimum one. A user's adminLocked state overrides every additional preview, but never the cover. API returns locked=true and url=null for locked originals; frontend shows neutral/blur-like placeholders without downloading the original. PrivateImage and AccessImage fetch protected bytes with Bearer headers and object URLs. The ?protected=1 marker is not an access token.

### 5.6 Credits and property unlocking

![Property access and credits](unlock-flow.png)

Current entitlements key on (user_uid,property_id). A shared owner or phone never unlocks another property. Admin can set each credit_cost to 1–1000; free_preview makes it zero. The API accepts no customer-supplied price for an unlock. Simply clicking a locked photo or description prompt scrolls to the explicit unlock button, with reduced-motion support, and does not POST an unlock.

Initial grants are created once by a user-insert database trigger using settings.initial_property_credits. Fresh migration default is 4, configurable 0–1000. Existing accounts were deliberately initialized to zero in migration 0014; a separate historical script granted reset accounts credits. Changing the setting does not refill existing users. The latest historical production observation was 1 initial credit and 1 FREE property; this audit did not fetch live values. Initial/admin bonus credits do not expire.

Purchased credits have a separate credit_lots row per payment with remaining, expiry and revocation. accessSummary sums only unexpired, unrevoked lots. Trigger-based allocation spends earliest expiry first and non-expiring credit last; a cost can span lots. A unique grant prevents duplicate/concurrent repeat spending. Existing unlocks survive pack expiry and refund of unused credits, unless manually locked, property unavailable or the account is blocked/deleted. Plan validity is the spending window for unused purchased credits, not a timer on saved property access.

unlockProperty checks current access, updates a manually locked grant or inserts a new grant using server state, and converts INSUFFICIENT_PROPERTY_CREDITS to a user-facing credit error. The API requires an approved property, active owner and owner phone to record an unlock. Explicit free unlocks can be saved at zero cost. Privileged owner/admin access is not equivalent to a customer-purchased grant.

The frontend reloads the property after success, refreshes access and displays 'You unlocked this property!'. Phone and WhatsApp links are displayed only after signed-in access. WhatsApp uses wa.me and Call uses tel:, not masked calling or an in-app voice service. Enquiries are stored messages requiring unlocked access; clicking a link never auto-sends an enquiry.

### 5.7 Admin management

Admin.tsx loads listings, People, plans, payments, subscriptions, audit entries, messages and settings; AdminUnlocks separately paginates/filter-searches user/property grants. Most older management lists are capped at 100 or 200 and lack server pagination. Admin can approve/reject (reason required), archive/return/restore, permanently delete listings, mark FREE, set credit costs, and choose per-photo visibility.

People are fetched from D1, not by listing all Firebase accounts. Admin can block/unblock users, set CUSTOMER/OWNER roles, restrict listing creation, adjust credits and delete non-admin accounts with UID confirmation. Admin/self deletion and inappropriate role changes are rejected. Added/removed credits use a stable UUID operationId and immutable adjustment ledger; retries with a different customer, actor or delta conflict. Removal cannot exceed available unexpired credit and does not revoke existing unlocks. Added credit goes into the non-expiring initial/bonus lot.

Manual property lock uses optimistic unlock_version, saves lock actor/date and refunds nothing. Customer re-unlock spends the current cost again and increments history/version. Admin restore unlocks the same grant without charging/refunding credits; duplicate retries are recognized, stale requests conflict. The cover remains visible under either action.

Plan create/edit uses validated audience, name, description, amount, duration and allowance/credit limits. Purchased plans cannot be deleted; turn them off to retain history. Purchased snapshots on payments/subscriptions preserve benefits across future admin plan edits. Old disabled plans and legacy tables remain for history; their presence does not mean they appear in the public catalogue. Settings are audited, range-checked in /v1/manage/settings, with stale legacy alternatives still reachable by admins.

User deletion is a multi-system workflow, not a SQL DELETE: PENDING tombstone blocks user and archives properties before Firebase provider deletion; failure returns a retry action. COMPLETE anonymizes the D1 stub, nulls phone, revokes lots and deletes favourites while retaining relational/payment/audit history. Auth rejects tombstoned UIDs, triggers block reactivation, and late capture cannot revive credits. Bulk database rollback must never resurrect an identity already deleted in Firebase.

### 5.8 Contact, legal, UX and missing integrations

Contact stores validated topic/name/email/optional phone/message and a deterministic IP hash; optional Turnstile is verified server-side only when configured. Admin marks NEW/HANDLED; no outbound support email delivery is implemented. Enquiry statuses OPEN/REPLIED/CLOSED are owner-updated; this is a status workflow, not a live chat or recorded reply body.

About/Privacy/Terms/Refund/Delivery and support/grievance details come from policies.ts. Build-time static HTML mirrors those public pages. Policy wording is not proof that operational refund/support timelines are being met. Route metadata sets private screens noindex; route-error reload handles missing lazy chunks after a release. NavigationScroll saves per-history-entry scroll, starts new navigation at top and restores POP positions appropriately; hash targets and dynamic page heights are handled.

Not implemented as current features: app/masked calling, SMS/phone OTP verification, recurring Cashfree AutoPay mandates, payment-method eligibility calls, automatic invoice generation, automatic refund initiation, transactional owner notifications, geospatial/map services, R2 upload migration, CI test/deploy pipeline, general background payment reconciliation or comprehensive abuse caps. Roadmap recommendations are separated from shipped features.

## 6. Database and transactional implementation

The schema appendix is generated by executing all 21 migrations against an isolated in-memory SQLite database; integrity_check=ok and foreign_key_check found no violations. It is the expected migrated schema, not a production dump or confirmation that remote migration head is unchanged today. There are 26 application tables and 73 explicit schema objects (tables/indexes/triggers). Detailed columns/defaults/constraints/relationships and final SQL appear in the appendices.

Primary domains: users ↔ properties ↔ property_images/property_image_data; favourites and enquiries link users to properties; plans/payments/subscriptions track purchases; credit_lots and spend tables track credits; property_unlocks and versioned events track property grants; account_deletions blocks identity resurrection; contact_messages/audit_logs/settings support operations. Financial values use integer paise, dates are text ISO strings (some historical datetime defaults differ), and JSON/comma-separated fields are decoded through explicit enum maps.

Important relationships are real FK constraints where declared, not inferred everywhere. subscriptions.payment_id and payment_events.payment_id are text references in the original schema and are not declared FKs; audit actor/target IDs are intentionally not complete relational FKs. Composite grant keys cascade to spend/history tables when a property grant is removed. Owner/account rows are generally retained to respect payment/property references.

Legacy tables still present after fresh migration replay: contact_passes, owner_contact_grants, free_owner_contacts, property_access_grants, plus old contact/free settings and modes. Current access.ts does not use them to grant property-credit access. Some old triggers/settings remain. Scripts such as retire-owner-credit-settings.sql represent separate historical operations, not automatic application migrations. Do not delete historical data just to match a new diagram.

### 6.1 Critical transaction mechanisms

| Mechanism | Actual implementation |
| --- | --- |
| Signup allocation | new_user_property_credits AFTER INSERT users snapshots the setting once. |
| Initial paid unlock | BEFORE balance check → AFTER allocation over eligible lots → per-spend debit; unique grant key. |
| Manual re-unlock | Versioned UPDATE; balance checks incremental credit difference; re-unlock event and spends; debit trigger. |
| Admin restore | Increment version with zero spent delta; restore audit trigger; no refund. |
| Credit adjustment | Unique adjustment ID; negative balance check; earliest-expiry allocation; bonus credit upsert; audit. |
| Cashfree capture | Atomic db.batch changes payment, applies already-known refunds, inserts one subscription and one PURCHASE lot; unique payment references. |
| Full refund | Sum successful matching-attempt refunds, cap amount; REFUNDED status and lot revocation. Existing unlocks retained. |
| Account deletion | Start/complete triggers plus BEFORE reactivation/new-listing guards; retained UID tombstone. |
| Photo maximum | BEFORE INSERT trigger checks non-DELETED photos against MIN(10, configured maximum). |

SQL statements in TypeScript are parameterized through .prepare(...).bind(...). Some dynamic column/order pieces are built from fixed constants/allow-lists. The generated SQL catalogue records every literal prepare statement and its path/line, including template placeholders that are resolved at runtime; it is an index for review, not an executable migration script.

## 7. Cashfree integration, current gateway

### 7.1 Configuration and checkout

Production configuration selects CASHFREE, mode production, return origin https://vilha.in and PAYMENT_CHECKOUT_ENABLED=true. Development and staging select sandbox and keep checkout false. checkoutAvailable requires the enable flag, both credentials and a supported mode; production additionally refuses sandbox. This only checks configuration presence, not credential validity or merchant activation. The create-order handler separately validates the HTTPS return origin. Frontend config failures default to unavailable rather than granting access.

CASHFREE_APP_ID and CASHFREE_SECRET_KEY belong in Worker Secret bindings. The browser receives only provider, orderId, paymentSessionId, mode, amount in paise and INR currency. There are no credential values in this documentation. A historically exposed/plain-text secret needs rotation confirmation, even though the integration can technically read a plain env binding. See PENDING_TASKS.md.

Plans.tsx requires sign-in and a valid saved 10-digit Indian mobile number; otherwise it collects and patches the number before ordering. POST /v1/payments/order authenticates, checks active/unarchived plan and optional owner-plan setting, applies rate limiting (10/minute per IP bucket), creates a pending snapshot row and sends server-side POST /orders to Cashfree with API version 2026-01-01, a UUID idempotency header, INR rupees, real profile details and notify/return URLs. Client-supplied price/credit limits are ignored. Upstream timeout preserves the pending payment instead of assuming non-payment.

The SDK is lazily loaded from https://sdk.cashfree.com/js/v3/cashfree.js and opened with paymentSessionId and redirectTarget=_modal. Browser results cause server status checks only. A failed/closed checkout remains unconfirmed; manual Check payment status is available. A return URL /plans?cashfree_order_id=... resumes an authenticated status check without creating a new order. No frontend amount or success message grants a credit.

### 7.2 Server confirmation and fulfilment

GET /v1/payments/:orderId/status requires the purchasing account. For unconfirmed Cashfree records it conditionally reserves a persisted 5-second polling interval, fetches the provider order, checks order ID/amount/INR and only for PAID fetches successful payment attempts. Capture requires exact SUCCESS amount/currency and a valid provider payment reference. EXPIRED/TERMINATED orders can become FAILED; one failed attempt does not make a retrying order permanently failed.

POST /v1/payments/cashfree/webhook is public but authenticated cryptographically. It computes Base64 HMAC-SHA256 over timestamp + exact raw body and compares x-webhook-signature; timestamp format and body-length limits are checked. It never parses/re-serializes before signature verification. It accepts signed dashboard WEBHOOK probes with no entitlement, then matches real events by provider_order_id and stored mode. Only PROCESSED/IGNORED event hashes are duplicate-terminal, so a previous RECEIVED attempt can retry after a database failure. Amount/currency/order/payment identity are checked before capture. Large provider IDs are retained as strings; unsafe rounded numeric IDs are rejected.

capture performs an atomic D1 batch: set canonical payment reference/status if not refunded/revoked, apply any pre-existing matching refund, insert one ACTIVE subscription only for an ACTIVE non-deleted user, and insert one PURCHASE lot only for a property-credit subscription. Unique subscription/payment and credit-lot/payment constraints prevent repeated grants across status polling and webhook retries. Frozen purchased_name/mode/days/limit determine new benefits, not later plan edits. Validity starts at recorded capture processing time.

### 7.3 Refunds, failures and historical compatibility

REFUND_STATUS_WEBHOOK SUCCESS stores a unique cf_refund_id with actual payment attempt, amount and order. Partial refunds accumulate; full matching captured-payment refund sets REFUNDED and revokes the unused lot/subscription. A refund of a failed attempt does not revoke a different successful attempt. Refund before capture is recorded and applied before credit activation. Customer property grants already delivered are not refunded or erased automatically.

No refund initiation endpoint exists. The client/support must operate provider refunds and verify the available webhook subscription; refund delivery was not configured in the supplied event list. A future scheduled refund reconciliation is also absent. Payment events store hashes and processing state, not complete raw payloads; provider logs remain important for diagnostics.

Legacy razorpay_order_id remains NOT NULL; new Cashfree rows use a cashfree:<merchant-order-id> compatibility marker there. Real references live in provider_order_id and provider_payment_id, with provider=CASHFREE and cashfree_mode. Migration 0021 backfills old rows as RAZORPAY without rewriting history. Admin payment display uses provider-neutral references. The old verify endpoint and old webhook are retained for historical Razorpay handling and are not the current Cashfree verification mechanism.

### 7.4 Catalogue and merchant readiness

Fresh migration defaults (administrator may change them): INR49 / 2 credits / 24 hours; INR99 / 5 / 72 hours; INR149 / 8 / 120 hours; INR249 / 15 / 240 hours; INR349 / 20 / 360 hours. Public catalogue states taxInclusive=true; no separate GST computation/invoicing engine is implemented. Buy another pack at any time; unused credits do not extend beyond their own lot expiry. New top-ups do not merge expiry with the old pack.

Historical records show domain approval, a saved 2026-01-01 success/failed/user-dropped webhook, and production enablement on 21 October. The user later saw only card/netbanking; their UPI screen explicitly required Full KYC. Support said review was pending through an estimated 24 October and allowed interim transactions up to a cumulative INR50,000. These are merchant-provided historical statements, not a fresh guarantee of current limits or approval. No successful real purchase is recorded in the evidence reviewed. The eligibility API is not implemented; it can diagnose allowed methods but cannot activate a disabled merchant method.

Official references (checked 26 October): https://www.cashfree.com/docs/payments/online/web/redirect, https://www.cashfree.com/docs/payments/online/webhooks/signature-verification, https://www.cashfree.com/docs/payments/manage/payment-methods/overview. Provider activation, supported methods and commercial terms must be confirmed in the account.

## 8. Cloudflare environments and deployment

| Environment | Worker | D1 binding name | Checkout/mode | Allowed web origin |
| --- | --- | --- | --- | --- |
| Development | vilha-api-dev | vilha-development | false / sandbox | http://localhost:5173 |
| Staging | vilha-api-staging | vilha-staging | false / sandbox | https://contact-packages-staging.vilha.pages.dev |
| Production | vilha-api-production | vilha-production | true / production | vilha.in, www.vilha.in, vilha.pages.dev over HTTPS |

Wrangler compatibility_date is 2026-10-01. Each environment binds RATE_LIMITER to class RateLimiter; the v1 durable migration creates a SQLite-backed class. Cron 15 2 * * * runs at 02:15 UTC (07:45 IST), expiring subscriptions and deleting audit records older than 730 days. Credit summaries also compare expiry at read time, so they do not rely on the cron having run. No PHOTOS or BACKUP_BUCKET binding appears in the current file.

Frontend production is direct-upload Pages project vilha; static build output is apps/web/dist. API Worker is deployed separately; D1 migrations must precede code using new columns. Existing Firebase JSON config describes providers/authorized redirects, not a separate Firestore database or Firebase-hosted site. Firebase is identity infrastructure here, not the application property database.

Current server config uses workers.dev API/image endpoints. CSP also allows optional api.vilha.in/images.vilha.in but does not prove those hosts exist. CORS matches exact configured origins. Staging needs a separate frontend build with staging VITE_API_URL; do not assume a preview hostname automatically changes an already built production API URL. Old public Pages hashes may still be reachable; account protection settings are unverified.

### 8.1 Environment and secret inventory

| Name/group | Scope and purpose |
| --- | --- |
| VITE_API_URL | Public browser build API origin; defaults localhost:8787. |
| VITE_FIREBASE_API_KEY, AUTH_DOMAIN, PROJECT_ID, APP_ID | Public Firebase client config; not privileged server credentials. |
| VITE_TURNSTILE_SITE_KEY | Public optional CAPTCHA site key; pair with server secret. |
| VITE_RAZORPAY_KEY_ID | Legacy browser variable; current Cashfree session flow does not need it. |
| DB, RATE_LIMITER | Worker bindings configured in each environment. |
| ENVIRONMENT, ALLOWED_ORIGINS | Runtime environment/strict web origin list. |
| PAYMENT_PROVIDER, PAYMENT_CHECKOUT_ENABLED | Current gateway and purchase switch. |
| CASHFREE_MODE, PAYMENT_RETURN_ORIGIN | Sandbox/live selection and trusted HTTPS return base. |
| CASHFREE_APP_ID, CASHFREE_SECRET_KEY | Server Secret bindings for current Payment Gateway; never VITE-prefixed. |
| FIREBASE_PROJECT_ID | Worker token verification project; configured as a remote binding outside vars. |
| FIREBASE_ADMIN_SERVICE_ACCOUNT | Privileged server-only JSON credential for account deletion. |
| FIREBASE_WEB_API_KEY | Optional legacy/config type; verify need before provisioning additional values. |
| TURNSTILE_SECRET_KEY | Optional server CAPTCHA verification key. |
| ADMIN_BOOTSTRAP_TOKEN | One-time admin setup; remove once provisioned; disabled when absent. |
| RAZORPAY_KEY_ID, KEY_SECRET, WEBHOOK_SECRET | Legacy/history-only provider credentials if retained. |
| IMAGES_PUBLIC_URL | Image API base, not a public R2 bucket. |
| MAX_UPLOAD_BYTES, MAX_PROPERTY_IMAGES, DEFAULT_OWNER_QUOTA | Worker defaults; DB settings override selected limits, with API hard maximum ten photos. |
| PHOTOS, BACKUP_BUCKET | Types/partial hooks only; unbound in current Wrangler file. |

Actual contents of .dev.vars/.env.local/.env.production were not inspected. Do not copy values out of cloud settings to synchronize source. Wrangler may print plain vars in deployment diffs; secrets must use Secret bindings and command output must be reviewed/redacted.

### 8.2 Limitations and scale considerations

D1 stores bytes as well as metadata, so photos compete with transactions for database capacity and read/write budget. Current maximum image payload is below the platform's 2 MB row/BLOB limit. Cloudflare currently documents database size 500 MB Free / 10 GB Paid, queries per invocation 50 Free / 1000 Paid, 100 bound parameters and 30-second SQL duration; verify account tier before capacity decisions. Search makes per-property image/permission queries, so the Free budget is a practical risk. SQLite passing locally does not prove these platform limits. Reference: https://developers.cloudflare.com/d1/platform/limits/ (checked 26 October 2026).

## 9. Future R2 migration

R2 is not implemented as the active image upload backend. The complete proposed guide follows later in this document and is also R2_MIGRATION_GUIDE.md. Its key requirement is private object storage behind current Worker authorization, stable image URLs/IDs, additive metadata, checksum-verified bounded backfill, deletion outbox, dual-read/temporary dual-write and rollback for newly uploaded images. Merely adding PHOTOS would leave new uploads in D1 and would not repair all delete/read/approval branches. No R2 code or cloud changes were made during this audit.

## 10. API contracts and data flows

Responses generally wrap success under data; errors use error.message and often code/requestId. A 204 delete returns no JSON. ApiError preserves status/code for the UI. Public routes may use optionalAuthenticate, which rejects malformed/expired provided tokens rather than silently downgrading to anonymous. Admin/workspace middleware is registered in management.ts; primary owner/admin prefixes are protected in index.ts. Route ordering matters, e.g. /properties/compare appears before /properties/:slug.

| Area | Important endpoints and guard |
| --- | --- |
| Public | /health, /v1/config, /v1/plans, /v1/localities; catalogue/detail/compare use optional auth. |
| Member | /v1/me, profile, access, subscriptions, unlocked-properties; signed-in own UID. |
| Grant | POST /v1/properties/:id/unlock; explicit authenticated action with trigger-backed cost. |
| Contact/enquiry | /v1/contact optional auth + rate/optional CAPTCHA; property enquiry requires auth/access. |
| Owner | /v1/owner/* requires OWNER/ADMIN plus ownership SQL and listing restriction checks. |
| Workspace | /v1/workspace/* auth; detail/images enforce property owner or admin; enquiry updates require owner. |
| Admin | /v1/manage/* and /v1/admin/* require ADMIN; legacy endpoints still exist. |
| Payment | order/status require user; Cashfree webhook public signed; legacy verify/webhook historical only. |
| Image | /v1/images/* optional auth plus approved parent, publication and actual photo-level access. |

The full path/method/source-line inventory appears in Appendix C, including middleware rows. SQL catalogue links request implementations to tables. No OpenAPI generator or external API SDK contract file is present for Vilha itself.

## 11. Security review and historical reconciliation

Positive controls in current source: RS256-only JWT verification with issuer/audience/time checks, D1 role/session/block/deletion checks, ownership-bound queries, approved-only public data, explicit private-field serializers, scoped workspace reads, no-store protected images, bind-parameter SQL, allow-listed sort/enum columns, MIME/header/dimension upload inspection, credit checks in database triggers, idempotent financial/grant operations, exact HMAC provider verification, deleted-account guards, optional Turnstile and scoped Durable Object buckets.

Pages sends CSP, HSTS, nosniff, frame restrictions, referrer and payment permissions policies. API secureHeaders denies active content by default. API CORS is an origin allow-list, not a replacement for authentication; non-browser requests do not need CORS permission. Cashfree/Razorpay SDK hosts are allowed for current/history compatibility. No server-side email-verified or MFA requirement is enforced. Privileged account security at Firebase/Google must be confirmed independently.

Rate-limited application actions are Cashfree order creation (10/minute), enquiries (8/hour) and contact (5/minute), keyed by bucket/IP. Property unlocking, listing creation/upload/profile/favourites and legacy payment entry points do not have a general route limiter. Raw upload is buffered before full size rejection, and the webhook length check occurs after reading text, so platform/request-level caps remain useful. Max ten photos does not prevent unlimited drafts.

The 15 October security report recorded 117 assessment rows: 79 passed, 6 failed, 16 warnings, 13 untested, 3 not implemented. These categories are historical and are not the current unit-test count. Source changes since then fix archived-photo serving, harden cover/locked access, add DB photo-count limits, deletion guards, staging and Cashfree callback retries. The old report's claims that payments/staging do not exist are superseded. Historical TLS/DNS/dashboard claims were not rescanned in this audit.

Remaining risks and fixes are fully prioritized in PENDING_TASKS.md: resource exhaustion, previously exposed credential rotation, current KYC/UPI readiness, backup/Git baseline, owner quota race, unverified-email/admin MFA, legacy weak routes, local draft privacy, browser-only EXIF stripping, deterministic IP hashes, historical captured/expired payment UI and platform query limits. This is a source audit, not a penetration-test certificate. No exploit, fuzzing, production mutation or live infrastructure scan was performed.

## 12. Testing, evidence and verification limits

On 26 October 2026, safe npm test completed **113 passed, 1 skipped, 8 passing files**. The skipped test creates/deletes a real Firebase identity and is deliberately opt-in; its credential environment variables were removed from the test process. API, frontend and Vite-config TypeScript checks all passed using no-emit commands. Logs are LOCAL_TEST_RUN.txt and TYPECHECK_*.txt in this folder.

Current test files: marketplace (68), Cashfree (17), land (8), workspace (6), Firebase admin (5 including one skipped), security (5), image headers (3) and deleted auth (2). Parameterized cases explain the difference between the extracted test-title index and runtime total. Tests use actual migration SQL and a local SQLite adapter; Firebase verification is mocked in marketplace-style tests. Security/deletedAuth cover primitives, inputs and deleted-session behavior, not a fresh live Google token-verification certification. Provider requests are mocked in Cashfree tests. No true D1/R2 service, real issuer, browser native payment app or network timing guarantee follows from these passes.

Cashfree tests cover server pricing/phone/credentials/mode, upstream failure, every pack, snapshot preservation, forged/mismatched signature or amount, exact-body decimal signatures, duplicate/concurrent success, authenticated reconciliation, failed-attempt retry, top-up while existing validity remains, partial/full/pre-capture/other-attempt refunds, deleted/revoked account safety, canonical admin/member references and signed connectivity probes. Listing/access tests cover independent property unlocks, credits across lots, repeat/concurrent grants, FREE access, admin relock/restore, deleted owners, private descriptions/images/addresses, owner forms, photo limits and land backward compatibility.

Existing reports show six Cashfree fixture browser scenarios and ten property-credit/admin/scroll/upload scenarios at 375/1440 px, plus two land-form scenarios; earlier broad QA reports include 375/768/1440 screens. These are stored results, not rerun in this audit. Some browser scripts overwrite report.txt and screenshot files; names are not immutable run IDs. Old Cashfree release assertions expect disabled checkout/old policy wording, and older owner-contact/Razorpay assertions may be stale. Do not run every script against production to reproduce a historical count. Several seed/reset/provision/sample-recovery scripts are intentionally destructive and excluded.

Historical fixes include mobile menu visibility, dashboard overflow, one-photo gallery gaps, accessible password labels, explicit unlock scrolling/login top behavior, cover visibility after admin relock, admin restore and account-delete retries. The original security audit failures are preserved in the appendix and classified against current source. No local test failed in this audit; provider KYC/UPI, real checkout fulfilment, refund subscription, storage limits under load, Firebase MFA, disaster recovery and R2 remain unverified.

## 13. Developer setup and safe execution

Prerequisites: a modern Node runtime with node:sqlite (Node 24 recommended), npm, a browser, Cloudflare Wrangler login/least-privilege token for future authorized cloud work, Firebase project and optional sandbox Cashfree access. First reconcile the manifest/lock mismatch documented in section 2.1 and PENDING_TASKS.md, then validate npm ci from a disposable clean checkout; no clean install was performed during this audit. Use npm.cmd/npx.cmd on Windows when PowerShell script execution policy blocks .ps1 launchers. Do not copy a real production service account into public VITE configuration.

Create apps/web/.env.local from the public template using VITE_API_URL=http://localhost:8787 and the intended Firebase test project. Create apps/api/.dev.vars privately with the server FIREBASE_PROJECT_ID and only needed sandbox secrets. The root .env.example is documentation, not an auto-loaded Worker secret store. Existing developer environment files were not read here; establish their contents with the account owner securely.

```powershell
npm.cmd ci
npm.cmd run db:migrate:local
npm.cmd run dev
```

The first migration command changes local Wrangler D1 state only; inspect before running any seed helper. Vite serves port 5173; local API port is Wrangler's normal 8787. Development checkout is intentionally false; configure sandbox keys/mode and a controlled HTTPS return origin only for a deliberate payment test. Real Firebase auth requires networking/authorized domains; local mocks do not bypass actual API JWT validation.

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
```

The root build runs web Vite/static rendering, then Worker **dry-run** bundle; it does not publish. Standard npm run typecheck uses tsc -b and may write generated build-info; this audit instead used direct no-emit projects. No npm install/update/build/deploy was run against application dependencies during this documentation task. Python documentation libraries were installed outside the app source to generate these artifacts.

### 13.1 Future authorized deployment sequence

Review source and lockfile, run safe checks, record release/source hash and recovery bookmark, then migrate staging and deploy/test staging before production. Environment configs are non-inherited in several Wrangler sections; verify every binding. Commands below are runbook examples, not actions performed now:

```powershell
npx.cmd wrangler d1 migrations apply vilha-staging --remote --env staging --config apps/api/wrangler.toml
npx.cmd wrangler deploy --env staging --config apps/api/wrangler.toml
npx.cmd wrangler d1 time-travel info vilha-production --env production --config apps/api/wrangler.toml
npx.cmd wrangler d1 export vilha-production --remote --env production --config apps/api/wrangler.toml --output PRIVATE_BACKUP_PATH.sql
npx.cmd wrangler d1 migrations apply vilha-production --remote --env production --config apps/api/wrangler.toml
npx.cmd wrangler deploy --env production --config apps/api/wrangler.toml
npx.cmd wrangler pages deploy apps/web/dist --project-name vilha --branch main
```

Provision Secret bindings separately with wrangler secret put NAME --env production --config apps/api/wrangler.toml or the Cloudflare dashboard. Never put secret values in command history/vars or copy provider keys here. --keep-vars was used historically to preserve dashboard bindings; it is not a substitute for deliberate configuration management and can preserve unsafe plain variables. Review deployment diffs without exposing their values.

After deployment, check /health, /v1/config, catalogue, authentication, approved cover/locked originals, FREE flags, plan amounts, app asset version and one authorized sandbox workflow. A successful deploy command is not a paid-payment validation. Frontend config is promise-cached for the current browser session and HTTP-cached briefly; refresh after changing flags/settings. Preserve additive schema and payment/grant history when rolling back code.

### 13.2 Backup and recovery

D1 Time Travel retention is plan-specific (currently 7 days Free / 30 Paid); keep current bookmarks/exports and test a disposable restore. Historical bookmarks from a month ago may have expired. Never restore production merely to retrieve a deleted account: Firebase deletion and D1 tombstones must remain aligned. Preserve recent payments/unlocks with explicit provider reconciliation if an incident requires rollback.

The supplied daily backup schedule is 01:35 UTC (07:05 IST), but the workflow is not proven operational and omits the production environment on its D1 export command. It requires a client-owned GitHub repository, environment secrets, an existing private bucket, least-privilege access and a tested export/object upload. Current D1 export includes BLOB photos, making it sensitive and potentially large. After R2 migration, back up bytes and a manifest separately. Secret and Firebase identity recovery is separate from D1.

### 13.3 Troubleshooting

| Symptom | Check and corrective direction |
| --- | --- |
| Payment buttons unavailable | /v1/config paymentsEnabled, correct provider/mode, secret names, cached config and API reachability; flag alone is not activation. |
| Only cards/netbanking | Check Cashfree Full KYC and UPI eligibility/status; SDK integration does not restrict to those methods. |
| Debit but no credits | Do not pay twice; check authenticated order status, provider payment, webhook signature/version/event state and lot uniqueness. |
| Returning old paid order shows pending | CAPTURED with expired subscription can hit the UI gap tracked in pending tasks. |
| 401 after Firebase sign-in | Project/audience/domain, token age, blocked/revoked/deleted D1 row and unique-email provisioning conflict. |
| User in People but absent in Firebase | D1 profile history/synthetic user is not proof of a Firebase identity/password. Do not recreate deleted UIDs blindly. |
| Cover or extra image missing | Parent APPROVED, image PUBLISHED, public_key, retained BLOB, user access/admin lock and protected fetch headers. |
| Admin setting appears unchanged | Signup credits are one-time; config cached; cover always public; old DB max_upload_bytes is not API authority. |
| Upload fails | Actual format/magic bytes, dimension >=480, compressed bytes <=1,400,000, editable state and ten-photo trigger. |
| Quota/search works locally but fails live | Account plan and D1 query/bind/LIKE/row limits; SQLite has different platform constraints. |
| PowerShell npm denied | Use npm.cmd/npx.cmd instead of changing machine-wide policy. |
| Missing module after deploy | RouteError reload once; verify current assets and stale preview deployments. |

## 14. Current status and priorities

Implemented and locally tested: catalogue/access projection, property-credit ledger and triggers, admin adjustments/relock/restore, dynamic house/land forms, image validation/order limits, identity deletion safeguards and Cashfree mocked activation/refund flows. Frontend workspaces/favourites/compare/legal/support are implemented with historical browser evidence. Source configurations and release records support a Cloudflare Pages/Workers/D1 deployment, with current remote state not re-queried during this audit.

Partially complete/operationally pending: real Cashfree payment verification, Full KYC/UPI and refund subscription; backups, source repository baseline, production-size abuse/usage controls, verified-email/admin MFA and infrastructure settings. R2 has partial code hooks but the active uploader is D1. Recommendations and verified gaps are prioritized in PENDING_TASKS.md; no inferred provider approval or unrun test is labeled complete.

## 15. Roadmap and client handover

First secure credentials and establish provider/account readiness, then baseline Git and backup/restore, then abuse controls and transaction hardening. Deliver R2 only as a separate staged change with the detailed plan below. Consider notification, search, tax/invoice, accessibility and observability improvements after the client approves their business scope and cost. Current credit-based rules and sample inventory policy need explicit client acceptance.

Client handover must include account owners/roles and billing for Cloudflare, Firebase, Cashfree and domain registrar; private secret-transfer procedure; current merchant/KYC/refund status; code baseline and deployment IDs; D1 migration head and backup/restore evidence; genuine listing authorization/content policy; starter credits, FREE selection and catalogue; data retention/support/grievance commitments; open security tasks; and a recorded acceptance test. Do not hand over private keys in the Word/PDF or in AI context.


## Appendix A. Complete source and evidence folder structure

Excluded generated/dependency/cloud-state directories are explicitly listed in the inventory header. Private env file names are shown, values are not inspected.

```text
# Source and evidence file inventory

Dependency folders, .git internals, .wrangler state, dist builds and this output folder are excluded. Environment/credential file contents are never read; their names are shown only.

.env.example
.firebaserc
.gitignore
README.md
firebase-debug.log
firebase.json
package-lock.json
package.json
tsconfig.base.json
.github/workflows/backup.yml
.vscode/extensions.json
apps/api/.dev.vars [contents excluded]
apps/api/package.json
apps/api/tsconfig.json
apps/api/vitest.config.ts
apps/api/wrangler.toml
apps/api/src/index.ts
apps/api/src/management.ts
apps/api/src/types.ts
apps/api/src/lib/access.ts
apps/api/src/lib/cashfree.ts
apps/api/src/lib/db.ts
apps/api/src/lib/firebaseAdmin.ts
apps/api/src/lib/images.ts
apps/api/src/lib/land.ts
apps/api/src/lib/paymentAvailability.ts
apps/api/src/lib/security.ts
apps/api/src/lib/validation.ts
apps/api/test/cashfree.test.ts
apps/api/test/deletedAuth.test.ts
apps/api/test/firebaseAdmin.test.ts
apps/api/test/images.test.ts
apps/api/test/land.test.ts
apps/api/test/marketplace.test.ts
apps/api/test/security.test.ts
apps/api/test/workspace.test.ts
apps/api/test/fixtures/photo-1000x750-lossy.webp
apps/api/test/fixtures/photo-640x480.png
apps/api/test/fixtures/photo-700x300-lossless.webp
apps/api/test/fixtures/photo-800x600.jpg
apps/api/test/fixtures/photo-900x500-alpha.webp
apps/api/test/fixtures/tiny-246x180.jpg
apps/web/.env.local [contents excluded]
apps/web/.env.production [contents excluded]
apps/web/index.html
apps/web/package.json
apps/web/tsconfig.app.json
apps/web/tsconfig.json
apps/web/tsconfig.node.json
apps/web/vite.config.ts
apps/web/dist-staging/_headers
apps/web/dist-staging/_redirects
apps/web/dist-staging/apple-touch-icon.png
apps/web/dist-staging/favicon-32.png
apps/web/dist-staging/favicon-48.png
apps/web/dist-staging/hero-1600.jpg
apps/web/dist-staging/hero-900.jpg
apps/web/dist-staging/icon-192.png
apps/web/dist-staging/icon-512.png
apps/web/dist-staging/index.html
apps/web/dist-staging/logo-mark.png
apps/web/dist-staging/robots.txt
apps/web/dist-staging/site.webmanifest
apps/web/dist-staging/sitemap.xml
apps/web/dist-staging/assets/Admin-BpyPRujS.js
apps/web/dist-staging/assets/Admin-GbnfjW3y.js
apps/web/dist-staging/assets/AuthPage--2zykD72.js
apps/web/dist-staging/assets/AuthPage-D5MdACft.js
apps/web/dist-staging/assets/Compare-CGvEYpKJ.js
apps/web/dist-staging/assets/Compare-D1qi0_6r.js
apps/web/dist-staging/assets/Contact-Cqhg8Doa.js
apps/web/dist-staging/assets/Contact-Dvq1v_Oj.js
apps/web/dist-staging/assets/ContactBalance-DKN0-GM1.js
apps/web/dist-staging/assets/CreditBalance-Dz_FJD4r.js
apps/web/dist-staging/assets/Dashboard-4wXl9_xW.js
apps/web/dist-staging/assets/Dashboard-B7o8cC7I.js
apps/web/dist-staging/assets/Legal-BB5qi6FN.js
apps/web/dist-staging/assets/Legal-zu60q2Qp.js
apps/web/dist-staging/assets/ListingEditor-DQyDXuiu.js
apps/web/dist-staging/assets/ListingEditor-DprVB5Gh.js
apps/web/dist-staging/assets/NotFound-CPU1_uqc.js
apps/web/dist-staging/assets/NotFound-CxdeCEkW.js
apps/web/dist-staging/assets/Plans-BitjW7hs.js
apps/web/dist-staging/assets/Plans-CsIgVRz7.js
apps/web/dist-staging/assets/PrivateImage-BVbQ3z3R.js
apps/web/dist-staging/assets/PrivateImage-CF0ULtVG.js
apps/web/dist-staging/assets/PropertyDetail-DOfitWY7.js
apps/web/dist-staging/assets/PropertyDetail-aO58gF3d.js
apps/web/dist-staging/assets/SearchPage-Cqu6uKC3.js
apps/web/dist-staging/assets/SearchPage-DMtsLPta.js
apps/web/dist-staging/assets/arrow-left-BZu4xAb3.js
apps/web/dist-staging/assets/arrow-left-DJCnLjDH.js
apps/web/dist-staging/assets/clock-Ct9HHDgu.js
apps/web/dist-staging/assets/clock-eu56I69g.js
apps/web/dist-staging/assets/eye-BLT5OD17.js
apps/web/dist-staging/assets/eye-DJ2Tu44l.js
apps/web/dist-staging/assets/index-1NrpP3_N.js
apps/web/dist-staging/assets/index-BAV7njIg.js
apps/web/dist-staging/assets/index-DHf5OlyN.css
apps/web/dist-staging/assets/index-Dl19TJWL.css
apps/web/dist-staging/assets/pencil-B_ydNv8q.js
apps/web/dist-staging/assets/pencil-CX0Gpt8N.js
apps/web/dist-staging/assets/photoCategories-BOGQ3Wum.js
apps/web/dist-staging/assets/policies-C_vnSdIT.js
apps/web/dist-staging/assets/policies-r0Jn5JGW.js
apps/web/dist-staging/assets/send-DF2rvWiS.js
apps/web/dist-staging/assets/send-iY5usOar.js
apps/web/dist-staging/assets/trash-2-DHGqo_DU.js
apps/web/dist-staging/assets/trash-2-Tla2rmST.js
apps/web/dist-staging/assets/users-C93VDqg4.js
apps/web/dist-staging/assets/users-CfVj0iHj.js
apps/web/public/_headers
apps/web/public/_redirects
apps/web/public/apple-touch-icon.png
apps/web/public/favicon-32.png
apps/web/public/favicon-48.png
apps/web/public/hero-1600.jpg
apps/web/public/hero-900.jpg
apps/web/public/icon-192.png
apps/web/public/icon-512.png
apps/web/public/logo-mark.png
apps/web/public/robots.txt
apps/web/public/site.webmanifest
apps/web/public/sitemap.xml
apps/web/src/App.tsx
apps/web/src/AuthContext.tsx
apps/web/src/firebase.ts
apps/web/src/index.css
apps/web/src/main.tsx
apps/web/src/types.ts
apps/web/src/vite-env.d.ts
apps/web/src/components/AccessImage.tsx
apps/web/src/components/AdminUnlocks.tsx
apps/web/src/components/Brand.tsx
apps/web/src/components/CompareBar.tsx
apps/web/src/components/CreditBalance.tsx
apps/web/src/components/DataTable.tsx
apps/web/src/components/Gallery.tsx
apps/web/src/components/LandFields.tsx
apps/web/src/components/Layout.tsx
apps/web/src/components/NavigationScroll.tsx
apps/web/src/components/PrivateImage.tsx
apps/web/src/components/PropertyCard.tsx
apps/web/src/components/Turnstile.tsx
apps/web/src/components/UnlockedProperties.tsx
apps/web/src/components/Workspace.tsx
apps/web/src/components/ui.tsx
apps/web/src/lib/api.ts
apps/web/src/lib/format.ts
apps/web/src/lib/hooks.ts
apps/web/src/lib/land.ts
apps/web/src/lib/photoCategories.ts
apps/web/src/lib/photos.ts
apps/web/src/lib/policies.ts
apps/web/src/lib/shortlist.tsx
apps/web/src/pages/Admin.tsx
apps/web/src/pages/AuthPage.tsx
apps/web/src/pages/Compare.tsx
apps/web/src/pages/Contact.tsx
apps/web/src/pages/Dashboard.tsx
apps/web/src/pages/Home.tsx
apps/web/src/pages/Legal.tsx
apps/web/src/pages/ListingEditor.tsx
apps/web/src/pages/NotFound.tsx
apps/web/src/pages/Plans.tsx
apps/web/src/pages/PropertyDetail.tsx
apps/web/src/pages/SearchPage.tsx
docs/ACCOUNT_DELETION.md
docs/ADMIN_MANUAL.md
docs/API.md
docs/ARCHITECTURE.md
docs/CASHFREE_INTEGRATION.md
docs/CASHFREE_READINESS.md
docs/CONTACT_PACKAGES.md
docs/COSTS.md
docs/DEPLOYMENT.md
docs/DESIGN.md
docs/HANDOVER.md
docs/OPERATIONS.md
docs/PAYMENT_ONBOARDING.md
docs/PROPERTY_CREDITS.md
docs/PROPERTY_LISTINGS.md
docs/RAZORPAY_CHECKLIST.md
docs/SECURITY.md
docs/TEST_REPORT.md
docs/sample-recovery-live.json
docs/brand/vilha-logo-original.jpeg
docs/brand/vilha-symbol-transparent.png
docs/cashfree-reference/create-order.md
docs/cashfree-reference/index.txt
docs/cashfree-reference/payment-webhooks.md
docs/cashfree-reference/payments-index.txt
docs/cashfree-reference/refund-webhooks.md
docs/cashfree-reference/signature.md
docs/cashfree-reference/webhooks.md
docs/qa/admin-overview-desktop.png
docs/qa/admin-overview-phone.png
docs/qa/admin-people-desktop.png
docs/qa/admin-people-phone.png
docs/qa/admin-plans-desktop.png
docs/qa/admin-plans-phone.png
docs/qa/admin-settings-desktop.png
docs/qa/admin-settings-phone.png
docs/qa/compare-desktop.png
docs/qa/compare-phone.png
docs/qa/compare-tablet.png
docs/qa/dashboard-owner-desktop.png
docs/qa/dashboard-owner-phone.png
docs/qa/editor-details-desktop.png
docs/qa/editor-details-phone.png
docs/qa/editor-extras-desktop.png
docs/qa/editor-extras-phone.png
docs/qa/editor-facing-desktop.png
docs/qa/editor-facing-phone.png
docs/qa/filters-scrolled-desktop.png
docs/qa/home-desktop.png
docs/qa/home-phone.png
docs/qa/home-tablet.png
docs/qa/my-plan-desktop.png
docs/qa/my-plan-phone.png
docs/qa/plans-active-desktop.png
docs/qa/plans-active-phone.png
docs/qa/plans-desktop.png
docs/qa/plans-phone.png
docs/qa/plans-tablet.png
docs/qa/property-extras-desktop.png
docs/qa/property-extras-phone.png
docs/qa/property-extras-tablet.png
docs/qa/property-free-desktop.png
docs/qa/property-free-phone.png
docs/qa/property-free-tablet.png
docs/qa/search-desktop.png
docs/qa/search-filters-phone.png
docs/qa/search-filters-tablet.png
docs/qa/search-phone.png
docs/qa/search-tablet.png
docs/qa/wishlist-heart-desktop.png
docs/qa/wishlist-heart-phone.png
docs/qa-account-deletion/live.json
docs/qa-admin-property-locks/cover-restore-live.json
docs/qa-admin-property-locks/live.json
docs/qa-cashfree-checkout/checkout-phone-375.png
docs/qa-cashfree-checkout/live-home.html
docs/qa-cashfree-checkout/live-pages.html
docs/qa-cashfree-checkout/live-plans.js
docs/qa-cashfree-checkout/report.txt
docs/qa-cashfree-release/live/about-1440.png
docs/qa-cashfree-release/live/about-375.png
docs/qa-cashfree-release/live/about.html
docs/qa-cashfree-release/live/contact.html
docs/qa-cashfree-release/live/delivery.html
docs/qa-cashfree-release/live/home.html
docs/qa-cashfree-release/live/plans-1440.png
docs/qa-cashfree-release/live/plans-375.png
docs/qa-cashfree-release/live/privacy.html
docs/qa-cashfree-release/live/refund.html
docs/qa-cashfree-release/live/release.json
docs/qa-cashfree-release/live/report.txt
docs/qa-cashfree-release/live/static-checks.json
docs/qa-cashfree-release/live/terms.html
docs/qa-cashfree-release/local/about-1440.png
docs/qa-cashfree-release/local/about-375.png
docs/qa-cashfree-release/local/plans-1440.png
docs/qa-cashfree-release/local/plans-375.png
docs/qa-cashfree-release/local/report.txt
docs/qa-cashfree-review/REVIEW.md
docs/qa-cashfree-review/about.html
docs/qa-cashfree-review/browser.json
docs/qa-cashfree-review/config.json
docs/qa-cashfree-review/contact.html
docs/qa-cashfree-review/contact.png
docs/qa-cashfree-review/delivery.html
docs/qa-cashfree-review/home.html
docs/qa-cashfree-review/listings-1.json
docs/qa-cashfree-review/listings-2.json
docs/qa-cashfree-review/plans.html
docs/qa-cashfree-review/plans.json
docs/qa-cashfree-review/plans.png
docs/qa-cashfree-review/privacy.html
docs/qa-cashfree-review/production-config-updated.json
docs/qa-cashfree-review/properties.png
docs/qa-cashfree-review/public-pages.json
docs/qa-cashfree-review/refund.html
docs/qa-cashfree-review/staging-config.json
docs/qa-cashfree-review/terms.html
docs/qa-contact-packages/admin-free-owner-1440.png
docs/qa-contact-packages/admin-free-owner-375.png
docs/qa-contact-packages/admin-photo-1440.png
docs/qa-contact-packages/admin-photo-375.png
docs/qa-contact-packages/no-plan-1440.png
docs/qa-contact-packages/no-plan-375.png
docs/qa-contact-packages/plans-1440.png
docs/qa-contact-packages/plans-375.png
docs/qa-contact-packages/report.txt
docs/qa-contact-release/production-plans-1440.png
docs/qa-contact-release/production-plans-375.png
docs/qa-contact-release/production.json
docs/qa-contact-release/sample-reset.json
docs/qa-contact-release/staging-plans-1440.png
docs/qa-contact-release/staging-plans-375.png
docs/qa-contact-release/staging.json
docs/qa-description-release/categories-1440.png
docs/qa-description-release/categories-375.png
docs/qa-description-release/live.json
docs/qa-description-release/locked-property-1440.png
docs/qa-description-release/locked-property-375.png
docs/qa-enabled-contact/contact-1440.png
docs/qa-enabled-contact/contact-375.png
docs/qa-enabled-contact/report.txt
docs/qa-land-listings/land-details-1440.png
docs/qa-land-listings/land-details-375.png
docs/qa-land-listings/live-checks.json
docs/qa-land-listings/live-editor.js
docs/qa-land-listings/live-search.js
docs/qa-land-listings/production-config.json
docs/qa-land-listings/production-home.html
docs/qa-land-listings/production-land.json
docs/qa-land-listings/report.txt
docs/qa-land-listings/staging-listings.json
docs/qa-property-credits/admin-credit-adjustment-1440.png
docs/qa-property-credits/admin-credit-adjustment-375.png
docs/qa-property-credits/admin-photo-1440.png
docs/qa-property-credits/admin-photo-375.png
docs/qa-property-credits/admin-restore-1440.png
docs/qa-property-credits/admin-restore-375.png
docs/qa-property-credits/locked-property-1440.png
docs/qa-property-credits/locked-property-375.png
docs/qa-property-credits/no-plan-1440.png
docs/qa-property-credits/no-plan-375.png
docs/qa-property-credits/plans-1440.png
docs/qa-property-credits/plans-375.png
docs/qa-property-credits/report.txt
docs/qa-property-credits/unlocked-properties-1440.png
docs/qa-property-credits/unlocked-properties-375.png
docs/qa-property-release/free-detail-1440.png
docs/qa-property-release/free-detail-375.png
docs/qa-property-release/free-search-1440.png
docs/qa-property-release/free-search-375.png
docs/qa-property-release/preservation.json
docs/qa-property-release/production-plans-1440.png
docs/qa-property-release/production-plans-375.png
docs/qa-property-release/production.json
docs/qa-property-release/staging-plans-1440.png
docs/qa-property-release/staging-plans-375.png
docs/qa-property-release/staging.json
docs/qa-razorpay-checklist/contact-1440.png
docs/qa-razorpay-checklist/contact-375.png
docs/qa-razorpay-checklist/home-1440.png
docs/qa-razorpay-checklist/home-375.png
docs/qa-razorpay-checklist/plans-1440.png
docs/qa-razorpay-checklist/plans-375.png
docs/qa-razorpay-checklist/report.json
docs/qa-razorpay-deployment/browser-report.json
docs/qa-razorpay-deployment/http-report.json
docs/qa-sample-contact/contact-1440.png
docs/qa-sample-contact/contact-375.png
docs/qa-sample-contact/report.txt
docs/qa-sample-unlock/report.txt
migrations/0001_initial.sql
migrations/0002_configure_villupuram.sql
migrations/0003_limits.sql
migrations/0004_customer_access_plans.sql
migrations/0005_d1_photo_fallback.sql
migrations/0006_contact_and_public_cover.sql
migrations/0007_free_properties_and_owner_controls.sql
migrations/0008_house_facing_open_sides.sql
migrations/0009_rental_amenities_nearby.sql
migrations/0010_owner_contact_packages.sql
migrations/0011_shared_free_owner_contacts.sql
migrations/0012_plan_archival_and_access_revocation.sql
migrations/0013_free_owner_contact_limit.sql
migrations/0014_property_credits.sql
migrations/0015_admin_credit_adjustments.sql
migrations/0016_admin_property_locks.sql
migrations/0017_admin_access_restore.sql
migrations/0018_account_deletion.sql
migrations/0019_deleted_account_guards.sql
migrations/0020_land_listing_details.sql
migrations/0021_cashfree_payments.sql
scripts/grant-reset-starter-credits.sql
scripts/provision-firebase-deletion.mjs
scripts/qa-browser.mjs
scripts/qa-cashfree-checkout.mjs
scripts/qa-cashfree-readonly.mjs
scripts/qa-cashfree-release.mjs
scripts/qa-contact-packages.mjs
scripts/qa-land-listings.mjs
scripts/qa-payment-onboarding.mjs
scripts/qa-razorpay-checklist.mjs
scripts/qa-seed-local.mjs
scripts/render-public-pages.mjs
scripts/reset-sample-subscriptions.sql
scripts/retire-owner-credit-settings.sql
scripts/smoke-contact-release.mjs
scripts/smoke-description-release.mjs
scripts/smoke-free-properties.mjs
scripts/sample-data/make-sample-extra-details.mjs
scripts/sample-data/recover-deleted-sample-owner-20261020.sql
scripts/sample-data/remove-samples.sql
scripts/sample-data/sample-extra-details.sql
scripts/sample-data/sample-house-details.sql
scripts/sample-data/seed-samples.mjs
scripts/sample-data/photos/house-1.webp
scripts/sample-data/photos/house-2.webp
scripts/sample-data/photos/house-3.webp
scripts/sample-data/photos/house-4.webp
scripts/sample-data/photos/house-5.webp
scripts/sample-data/photos/house-6.webp
scripts/sample-data/photos/land-1.webp
scripts/sample-data/photos/land-2.webp
scripts/sample-data/photos/land-3.webp
scripts/sample-data/photos/land-4.webp
security-audit/SECURITY_ARCHITECTURE.md
security-audit/SECURITY_FINDINGS.md
security-audit/SECURITY_FIX_PLAN.md
security-audit/SECURITY_RETEST_CHECKLIST.md
security-audit/SECURITY_SUMMARY.md
security-audit/SECURITY_TEST_RESULTS.md
security-audit/evidence/runtime-prod-checks.mjs
security-audit/evidence/runtime-prod-results.json
security-audit/evidence/security-harness-run.txt
security-audit/evidence/security-harness.test.ts.txt
security-audit/evidence/vitest-full-run.txt
```


## Appendix B. Database dictionary, relationships and final schema

![Core data relationships](database-relations.png)

Diagram shows principal relationships only; the full 26-table dictionary/FK list below is authoritative.


### B. account_deletions

Durable PENDING/COMPLETE UID tombstone and anonymization workflow.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| user_uid | TEXT | nullable / PK semantics | 1 | — |
| requested_by_uid | TEXT | NOT NULL |  | — |
| completed_by_uid | TEXT | nullable / PK semantics |  | — |
| state | TEXT | NOT NULL |  | 'PENDING' |
| requested_at | TEXT | NOT NULL |  | — |
| completed_at | TEXT | nullable / PK semantics |  | — |
| replacement_email | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| completed_by_uid | users.firebase_uid | NO ACTION |
| requested_by_uid | users.firebase_uid | NO ACTION |


```sql
CREATE TABLE account_deletions (
 user_uid TEXT PRIMARY KEY,
 requested_by_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 completed_by_uid TEXT REFERENCES users(firebase_uid),
 state TEXT NOT NULL DEFAULT 'PENDING' CHECK(state IN ('PENDING','COMPLETE')),
 requested_at TEXT NOT NULL,
 completed_at TEXT,
 replacement_email TEXT NOT NULL UNIQUE
);
```


### B. audit_logs

Administrative/security/account history with target details.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| actor_uid | TEXT | nullable / PK semantics |  | — |
| action | TEXT | NOT NULL |  | — |
| target_type | TEXT | NOT NULL |  | — |
| target_id | TEXT | nullable / PK semantics |  | — |
| details_json | TEXT | NOT NULL |  | '{}' |
| ip_hash | TEXT | nullable / PK semantics |  | — |
| created_at | TEXT | NOT NULL |  | — |


No declared foreign key on this table; application references may still exist.


```sql
CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_uid TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  ip_hash TEXT,
  created_at TEXT NOT NULL
);
```


### B. cashfree_refunds

Idempotent successful refund allocations to provider payment attempts.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| cf_refund_id | TEXT | nullable / PK semantics | 1 | — |
| payment_id | TEXT | NOT NULL |  | — |
| cf_payment_id | TEXT | NOT NULL |  | — |
| amount_minor | INTEGER | NOT NULL |  | — |
| created_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| payment_id | payments.id | NO ACTION |


```sql
CREATE TABLE cashfree_refunds (
 cf_refund_id TEXT PRIMARY KEY,
 payment_id TEXT NOT NULL REFERENCES payments(id),
 cf_payment_id TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
 created_at TEXT NOT NULL
);
```


### B. contact_messages

Website support/grievance submissions and handling status.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| name | TEXT | NOT NULL |  | — |
| email | TEXT | NOT NULL |  | — |
| phone | TEXT | nullable / PK semantics |  | — |
| topic | TEXT | NOT NULL |  | 'GENERAL' |
| message | TEXT | NOT NULL |  | — |
| user_uid | TEXT | nullable / PK semantics |  | — |
| status | TEXT | NOT NULL |  | 'NEW' |
| ip_hash | TEXT | nullable / PK semantics |  | — |
| created_at | TEXT | NOT NULL |  | — |
| updated_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| user_uid | users.firebase_uid | SET NULL |


```sql
CREATE TABLE contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 120),
  email TEXT NOT NULL CHECK(length(email) BETWEEN 5 AND 254),
  phone TEXT,
  topic TEXT NOT NULL DEFAULT 'GENERAL' CHECK(topic IN ('GENERAL','LISTING','ACCOUNT','PAYMENT','REPORT')),
  message TEXT NOT NULL CHECK(length(message) BETWEEN 10 AND 3000),
  user_uid TEXT REFERENCES users(firebase_uid) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'NEW' CHECK(status IN ('NEW','HANDLED')),
  ip_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```


### B. contact_passes

Legacy owner-contact subscription pass; not current property-credit access authority.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| user_uid | TEXT | NOT NULL |  | — |
| subscription_id | TEXT | nullable / PK semantics |  | — |
| contact_limit | INTEGER | NOT NULL |  | — |
| validity_days | INTEGER | NOT NULL |  | — |
| starts_at | TEXT | nullable / PK semantics |  | — |
| expires_at | TEXT | nullable / PK semantics |  | — |
| created_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| subscription_id | subscriptions.id | NO ACTION |
| user_uid | users.firebase_uid | NO ACTION |


```sql
CREATE TABLE contact_passes (
 id TEXT PRIMARY KEY,
 user_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 subscription_id TEXT UNIQUE REFERENCES subscriptions(id),
 contact_limit INTEGER NOT NULL CHECK(contact_limit>0),
 validity_days INTEGER NOT NULL CHECK(validity_days>0),
 starts_at TEXT,
 expires_at TEXT,
 created_at TEXT NOT NULL
);
```


### B. credit_adjustment_spends

Negative admin adjustment allocation to available lots.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| adjustment_id | TEXT | NOT NULL | 1 | — |
| lot_id | TEXT | NOT NULL | 2 | — |
| amount | INTEGER | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| lot_id | credit_lots.id | NO ACTION |
| adjustment_id | credit_adjustments.id | NO ACTION |


```sql
CREATE TABLE credit_adjustment_spends (
 adjustment_id TEXT NOT NULL REFERENCES credit_adjustments(id),
 lot_id TEXT NOT NULL REFERENCES credit_lots(id),
 amount INTEGER NOT NULL CHECK(amount>0),
 PRIMARY KEY(adjustment_id,lot_id)
);
```


### B. credit_adjustments

Admin adjustment operation ledger with reason/actor/delta.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| user_uid | TEXT | NOT NULL |  | — |
| actor_uid | TEXT | NOT NULL |  | — |
| delta | INTEGER | NOT NULL |  | — |
| reason | TEXT | NOT NULL |  | — |
| created_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| actor_uid | users.firebase_uid | NO ACTION |
| user_uid | users.firebase_uid | NO ACTION |


```sql
CREATE TABLE credit_adjustments (
 id TEXT PRIMARY KEY,
 user_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 actor_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 delta INTEGER NOT NULL CHECK(typeof(delta)='integer' AND delta BETWEEN -1000 AND 1000 AND delta!=0),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 500),
 created_at TEXT NOT NULL
);
```


### B. credit_lots

Initial/bonus and purchased credit balances with expiry and revocation.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| user_uid | TEXT | NOT NULL |  | — |
| payment_id | TEXT | nullable / PK semantics |  | — |
| source | TEXT | NOT NULL |  | — |
| total | INTEGER | NOT NULL |  | — |
| remaining | INTEGER | NOT NULL |  | — |
| expires_at | TEXT | nullable / PK semantics |  | — |
| revoked_at | TEXT | nullable / PK semantics |  | — |
| created_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| payment_id | payments.id | NO ACTION |
| user_uid | users.firebase_uid | NO ACTION |


```sql
CREATE TABLE credit_lots (
 id TEXT PRIMARY KEY,user_uid TEXT NOT NULL REFERENCES users(firebase_uid),payment_id TEXT UNIQUE REFERENCES payments(id),
 source TEXT NOT NULL CHECK(source IN ('INITIAL','PURCHASE')),total INTEGER NOT NULL CHECK(total>=0),remaining INTEGER NOT NULL CHECK(remaining>=0 AND remaining<=total),
 expires_at TEXT,revoked_at TEXT,created_at TEXT NOT NULL
);
```


### B. enquiries

Customer/owner property message and simple workflow status.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| property_id | TEXT | NOT NULL |  | — |
| customer_uid | TEXT | NOT NULL |  | — |
| owner_uid | TEXT | NOT NULL |  | — |
| message | TEXT | NOT NULL |  | — |
| status | TEXT | NOT NULL |  | 'OPEN' |
| created_at | TEXT | NOT NULL |  | — |
| updated_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| owner_uid | users.firebase_uid | RESTRICT |
| customer_uid | users.firebase_uid | RESTRICT |
| property_id | properties.id | RESTRICT |


```sql
CREATE TABLE enquiries (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE RESTRICT,
  customer_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  owner_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  message TEXT NOT NULL CHECK(length(message) BETWEEN 10 AND 2000),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','REPLIED','CLOSED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```


### B. favourites

Signed-in saved-property join table.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| user_uid | TEXT | NOT NULL | 1 | — |
| property_id | TEXT | NOT NULL | 2 | — |
| created_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| property_id | properties.id | CASCADE |
| user_uid | users.firebase_uid | CASCADE |


```sql
CREATE TABLE favourites (
  user_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_uid, property_id)
);
```


### B. free_owner_contacts

Legacy free-owner selection/cap table; current admin/UI no longer uses it.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| owner_uid | TEXT | nullable / PK semantics | 1 | — |
| selected_by_uid | TEXT | nullable / PK semantics |  | — |
| created_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| selected_by_uid | users.firebase_uid | NO ACTION |
| owner_uid | users.firebase_uid | CASCADE |


```sql
CREATE TABLE free_owner_contacts (
  owner_uid TEXT PRIMARY KEY REFERENCES users(firebase_uid) ON DELETE CASCADE,
  selected_by_uid TEXT REFERENCES users(firebase_uid),
  created_at TEXT NOT NULL
);
```


### B. owner_contact_grants

Legacy owner-based grants; retained history/schema.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| pass_id | TEXT | NOT NULL | 1 | — |
| owner_uid | TEXT | NOT NULL | 2 | — |
| created_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| owner_uid | users.firebase_uid | NO ACTION |
| pass_id | contact_passes.id | NO ACTION |


```sql
CREATE TABLE owner_contact_grants (
 pass_id TEXT NOT NULL REFERENCES contact_passes(id),
 owner_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 created_at TEXT NOT NULL,
 PRIMARY KEY(pass_id,owner_uid)
);
```


### B. payment_events

Provider webhook hash/deduplication and processing state.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| event_id | TEXT | nullable / PK semantics | 1 | — |
| event_type | TEXT | NOT NULL |  | — |
| payment_id | TEXT | nullable / PK semantics |  | — |
| payload_sha256 | TEXT | NOT NULL |  | — |
| processing_status | TEXT | NOT NULL |  | — |
| error_redacted | TEXT | nullable / PK semantics |  | — |
| received_at | TEXT | NOT NULL |  | — |
| processed_at | TEXT | nullable / PK semantics |  | — |


No declared foreign key on this table; application references may still exist.


```sql
CREATE TABLE payment_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  payment_id TEXT,
  payload_sha256 TEXT NOT NULL,
  processing_status TEXT NOT NULL CHECK(processing_status IN ('RECEIVED','PROCESSED','IGNORED','FAILED')),
  error_redacted TEXT,
  received_at TEXT NOT NULL,
  processed_at TEXT
);
```


### B. payments

Provider order/payment snapshots, processing status, revocation and refund totals.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| user_uid | TEXT | NOT NULL |  | — |
| plan_id | TEXT | NOT NULL |  | — |
| razorpay_order_id | TEXT | NOT NULL |  | — |
| razorpay_payment_id | TEXT | nullable / PK semantics |  | — |
| amount_minor | INTEGER | NOT NULL |  | — |
| currency | TEXT | NOT NULL |  | — |
| status | TEXT | NOT NULL |  | — |
| receipt | TEXT | NOT NULL |  | — |
| created_at | TEXT | NOT NULL |  | — |
| updated_at | TEXT | NOT NULL |  | — |
| purchased_name | TEXT | nullable / PK semantics |  | — |
| purchased_mode | TEXT | nullable / PK semantics |  | — |
| purchased_days | INTEGER | nullable / PK semantics |  | — |
| purchased_limit | INTEGER | nullable / PK semantics |  | — |
| access_revoked_at | TEXT | nullable / PK semantics |  | — |
| provider | TEXT | NOT NULL |  | 'RAZORPAY' |
| provider_order_id | TEXT | nullable / PK semantics |  | — |
| provider_payment_id | TEXT | nullable / PK semantics |  | — |
| cashfree_mode | TEXT | nullable / PK semantics |  | — |
| provider_checked_at | TEXT | nullable / PK semantics |  | — |
| refunded_minor | INTEGER | NOT NULL |  | 0 |


| From | References | ON DELETE |
| --- | --- | --- |
| plan_id | plans.id | RESTRICT |
| user_uid | users.firebase_uid | RESTRICT |


```sql
CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  user_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
  razorpay_order_id TEXT NOT NULL UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL CHECK(currency = 'INR'),
  status TEXT NOT NULL CHECK(status IN ('CREATED','AUTHORIZED','CAPTURED','FAILED','REFUNDED')),
  receipt TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
, purchased_name TEXT, purchased_mode TEXT, purchased_days INTEGER, purchased_limit INTEGER, access_revoked_at TEXT, provider TEXT NOT NULL DEFAULT 'RAZORPAY' CHECK(provider IN ('RAZORPAY','CASHFREE')), provider_order_id TEXT, provider_payment_id TEXT, cashfree_mode TEXT CHECK(cashfree_mode IN ('sandbox','production')), provider_checked_at TEXT, refunded_minor INTEGER NOT NULL DEFAULT 0 CHECK(refunded_minor>=0));
```


### B. plans

Editable catalogue and legacy disabled modes; integer minor-unit INR price.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| name | TEXT | NOT NULL |  | — |
| description | TEXT | NOT NULL |  | — |
| price_minor | INTEGER | NOT NULL |  | — |
| currency | TEXT | NOT NULL |  | 'INR' |
| listing_allowance | INTEGER | NOT NULL |  | — |
| duration_days | INTEGER | NOT NULL |  | — |
| active | INTEGER | NOT NULL |  | 1 |
| created_at | TEXT | NOT NULL |  | — |
| updated_at | TEXT | NOT NULL |  | — |
| access_mode | TEXT | NOT NULL |  | 'LISTING_ALLOWANCE' |
| property_access_limit | INTEGER | nullable / PK semantics |  | — |
| contact_limit | INTEGER | nullable / PK semantics |  | — |
| archived_at | TEXT | nullable / PK semantics |  | — |
| credit_limit | INTEGER | nullable / PK semantics |  | — |


No declared foreign key on this table; application references may still exist.


```sql
CREATE TABLE plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  price_minor INTEGER NOT NULL CHECK(price_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency = 'INR'),
  listing_allowance INTEGER NOT NULL CHECK(listing_allowance > 0),
  duration_days INTEGER NOT NULL CHECK(duration_days > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
, access_mode TEXT NOT NULL DEFAULT 'LISTING_ALLOWANCE', property_access_limit INTEGER, contact_limit INTEGER, archived_at TEXT, credit_limit INTEGER);
```


### B. properties

Listing facts, private location, lifecycle, visibility/cost and house/land extras.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| owner_uid | TEXT | NOT NULL |  | — |
| slug | TEXT | NOT NULL |  | — |
| title | TEXT | NOT NULL |  | — |
| description | TEXT | NOT NULL |  | — |
| purpose | TEXT | NOT NULL |  | — |
| property_type | TEXT | NOT NULL |  | — |
| price_minor | INTEGER | NOT NULL |  | — |
| bedrooms | INTEGER | nullable / PK semantics |  | — |
| bathrooms | INTEGER | nullable / PK semantics |  | — |
| area_sqft | INTEGER | NOT NULL |  | — |
| locality | TEXT | NOT NULL |  | — |
| district | TEXT | NOT NULL |  | — |
| private_address | TEXT | NOT NULL |  | — |
| furnishing | TEXT | nullable / PK semantics |  | — |
| state | TEXT | NOT NULL |  | 'DRAFT' |
| rejection_reason | TEXT | nullable / PK semantics |  | — |
| is_premium | INTEGER | NOT NULL |  | 0 |
| approved_at | TEXT | nullable / PK semantics |  | — |
| published_revision | INTEGER | NOT NULL |  | 0 |
| revision | INTEGER | NOT NULL |  | 1 |
| created_at | TEXT | NOT NULL |  | — |
| updated_at | TEXT | NOT NULL |  | — |
| free_preview | INTEGER | NOT NULL |  | 0 |
| facing | TEXT | nullable / PK semantics |  | — |
| open_sides | TEXT | nullable / PK semantics |  | — |
| available_from | TEXT | nullable / PK semantics |  | — |
| deposit_minor | INTEGER | nullable / PK semantics |  | — |
| tenant_preference | TEXT | nullable / PK semantics |  | — |
| pets_allowed | INTEGER | nullable / PK semantics |  | — |
| property_age | TEXT | nullable / PK semantics |  | — |
| floor_number | INTEGER | nullable / PK semantics |  | — |
| parking | TEXT | nullable / PK semantics |  | — |
| amenities | TEXT | nullable / PK semantics |  | — |
| nearby | TEXT | nullable / PK semantics |  | — |
| private_latitude | REAL | nullable / PK semantics |  | — |
| private_longitude | REAL | nullable / PK semantics |  | — |
| credit_cost | INTEGER | NOT NULL |  | 1 |
| land_type | TEXT | nullable / PK semantics |  | — |
| road_access | TEXT | nullable / PK semantics |  | — |
| road_width_ft | REAL | nullable / PK semantics |  | — |
| plot_length_ft | REAL | nullable / PK semantics |  | — |
| plot_width_ft | REAL | nullable / PK semantics |  | — |
| land_facing | TEXT | nullable / PK semantics |  | — |
| land_open_sides | INTEGER | nullable / PK semantics |  | — |
| land_open_directions | TEXT | nullable / PK semantics |  | — |
| boundary_type | TEXT | nullable / PK semantics |  | — |
| approval_status | TEXT | nullable / PK semantics |  | — |
| electricity_status | TEXT | nullable / PK semantics |  | — |
| water_status | TEXT | nullable / PK semantics |  | — |
| land_area_value | REAL | nullable / PK semantics |  | — |
| land_area_unit | TEXT | nullable / PK semantics |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| owner_uid | users.firebase_uid | RESTRICT |


```sql
CREATE TABLE properties (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 5 AND 120),
  description TEXT NOT NULL CHECK(length(description) BETWEEN 20 AND 5000),
  purpose TEXT NOT NULL CHECK(purpose IN ('SALE','RENT')),
  property_type TEXT NOT NULL CHECK(property_type IN ('Apartment','House','Plot','Commercial')),
  price_minor INTEGER NOT NULL CHECK(price_minor > 0),
  bedrooms INTEGER CHECK(bedrooms BETWEEN 0 AND 20),
  bathrooms INTEGER CHECK(bathrooms BETWEEN 0 AND 20),
  area_sqft INTEGER NOT NULL CHECK(area_sqft > 0),
  locality TEXT NOT NULL CHECK(length(locality) BETWEEN 2 AND 100),
  district TEXT NOT NULL CHECK(length(district) BETWEEN 2 AND 100),
  private_address TEXT NOT NULL CHECK(length(private_address) BETWEEN 5 AND 500),
  furnishing TEXT,
  state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','PENDING_REVIEW','APPROVED','REJECTED','ARCHIVED')),
  rejection_reason TEXT,
  is_premium INTEGER NOT NULL DEFAULT 0 CHECK(is_premium IN (0,1)),
  approved_at TEXT,
  published_revision INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
, free_preview INTEGER NOT NULL DEFAULT 0 CHECK(free_preview IN (0,1)), facing TEXT CHECK(facing IS NULL OR facing IN ('NORTH','SOUTH','EAST','WEST')), open_sides TEXT CHECK(open_sides IS NULL OR (length(open_sides) BETWEEN 4 AND 21 AND open_sides NOT GLOB '*[^A-Z,]*')), available_from TEXT CHECK(available_from IS NULL OR available_from GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'), deposit_minor INTEGER CHECK(deposit_minor IS NULL OR (deposit_minor >= 0 AND deposit_minor <= 100000000000)), tenant_preference TEXT CHECK(tenant_preference IS NULL OR tenant_preference IN ('FAMILY','BACHELORS','ANYONE')), pets_allowed INTEGER CHECK(pets_allowed IS NULL OR pets_allowed IN (0,1)), property_age TEXT CHECK(property_age IS NULL OR property_age IN ('UNDER_1','1_5','5_10','10_PLUS')), floor_number INTEGER CHECK(floor_number IS NULL OR floor_number BETWEEN 0 AND 50), parking TEXT CHECK(parking IS NULL OR parking IN ('NONE','BIKE','CAR_BIKE')), amenities TEXT CHECK(amenities IS NULL OR (length(amenities) BETWEEN 4 AND 40 AND amenities NOT GLOB '*[^A-Z_,]*')), nearby TEXT CHECK(nearby IS NULL OR (length(nearby) <= 200 AND json_valid(nearby))), private_latitude REAL, private_longitude REAL, credit_cost INTEGER NOT NULL DEFAULT 1 CHECK(credit_cost BETWEEN 1 AND 1000), land_type TEXT CHECK(land_type IN ('RESIDENTIAL','AGRICULTURAL','COMMERCIAL')), road_access TEXT CHECK(road_access IN ('PUBLIC_ROAD','PRIVATE_ROAD','NO_ACCESS','UNKNOWN')), road_width_ft REAL CHECK(road_width_ft>0 AND road_width_ft<=1000), plot_length_ft REAL CHECK(plot_length_ft>0 AND plot_length_ft<=100000), plot_width_ft REAL CHECK(plot_width_ft>0 AND plot_width_ft<=100000), land_facing TEXT CHECK(land_facing IN ('NORTH','NORTH_EAST','EAST','SOUTH_EAST','SOUTH','SOUTH_WEST','WEST','NORTH_WEST')), land_open_sides INTEGER CHECK(land_open_sides BETWEEN 1 AND 4), land_open_directions TEXT, boundary_type TEXT CHECK(boundary_type IN ('NONE','WALL','FENCING','BOTH','UNKNOWN')), approval_status TEXT CHECK(approval_status IN ('DTCP','CMDA','OTHER','NOT_APPROVED','UNKNOWN')), electricity_status TEXT CHECK(electricity_status IN ('AVAILABLE','NEARBY','NOT_AVAILABLE','UNKNOWN')), water_status TEXT CHECK(water_status IN ('AVAILABLE','NEARBY','NOT_AVAILABLE','UNKNOWN')), land_area_value REAL CHECK(land_area_value>0), land_area_unit TEXT CHECK(land_area_unit IN ('SQFT','CENTS','ACRES')));
```


### B. property_access_grants

Legacy access grant table; current grants use property_unlocks.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| user_uid | TEXT | NOT NULL | 1 | — |
| property_id | TEXT | NOT NULL | 2 | — |
| created_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| property_id | properties.id | CASCADE |
| user_uid | users.firebase_uid | CASCADE |


```sql
CREATE TABLE property_access_grants (
  user_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_uid, property_id)
);
```


### B. property_credit_spends

Initial grant allocations to credit lots.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| user_uid | TEXT | NOT NULL | 1 | — |
| property_id | TEXT | NOT NULL | 2 | — |
| lot_id | TEXT | NOT NULL | 3 | — |
| amount | INTEGER | NOT NULL |  | — |
| created_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| user_uid | property_unlocks.user_uid | CASCADE |
| property_id | property_unlocks.property_id | CASCADE |
| lot_id | credit_lots.id | NO ACTION |


```sql
CREATE TABLE property_credit_spends (
 user_uid TEXT NOT NULL,property_id TEXT NOT NULL,lot_id TEXT NOT NULL REFERENCES credit_lots(id),amount INTEGER NOT NULL CHECK(amount>0),created_at TEXT NOT NULL,
 PRIMARY KEY(user_uid,property_id,lot_id),FOREIGN KEY(user_uid,property_id) REFERENCES property_unlocks(user_uid,property_id) ON DELETE CASCADE
);
```


### B. property_image_data

Current active image-byte BLOB storage keyed by image ID.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| image_id | TEXT | nullable / PK semantics | 1 | — |
| data | BLOB | NOT NULL |  | — |
| created_at | TEXT | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| image_id | property_images.id | CASCADE |


```sql
CREATE TABLE property_image_data (
  image_id TEXT PRIMARY KEY REFERENCES property_images(id) ON DELETE CASCADE,
  data BLOB NOT NULL CHECK(length(data) <= 1500000),
  created_at TEXT NOT NULL
);
```


### B. property_images

Photo metadata, staged/published keys, order, MIME, dimensions, category and free override.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| property_id | TEXT | NOT NULL |  | — |
| owner_uid | TEXT | NOT NULL |  | — |
| staging_key | TEXT | NOT NULL |  | — |
| public_key | TEXT | nullable / PK semantics |  | — |
| sort_order | INTEGER | NOT NULL |  | 0 |
| content_type | TEXT | NOT NULL |  | — |
| bytes | INTEGER | NOT NULL |  | — |
| width | INTEGER | nullable / PK semantics |  | — |
| height | INTEGER | nullable / PK semantics |  | — |
| status | TEXT | NOT NULL |  | 'STAGED' |
| created_at | TEXT | NOT NULL |  | — |
| updated_at | TEXT | NOT NULL |  | — |
| category | TEXT | NOT NULL |  | 'OTHER' |
| free_visible | INTEGER | nullable / PK semantics |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| owner_uid | users.firebase_uid | RESTRICT |
| property_id | properties.id | CASCADE |


```sql
CREATE TABLE property_images (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  owner_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  staging_key TEXT NOT NULL UNIQUE,
  public_key TEXT UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK(sort_order >= 0),
  content_type TEXT NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp')),
  bytes INTEGER NOT NULL CHECK(bytes > 0),
  width INTEGER,
  height INTEGER,
  status TEXT NOT NULL DEFAULT 'STAGED' CHECK(status IN ('STAGED','PUBLISHED','DELETED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
, category TEXT NOT NULL DEFAULT 'OTHER', free_visible INTEGER CHECK(free_visible IN (0,1)));
```


### B. property_reunlock_spends

Lot allocations for later unlock versions.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| user_uid | TEXT | NOT NULL | 1 | — |
| property_id | TEXT | NOT NULL | 2 | — |
| unlock_version | INTEGER | NOT NULL | 3 | — |
| lot_id | TEXT | NOT NULL | 4 | — |
| amount | INTEGER | NOT NULL |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| user_uid | property_unlock_events.user_uid | CASCADE |
| property_id | property_unlock_events.property_id | CASCADE |
| unlock_version | property_unlock_events.unlock_version | CASCADE |
| lot_id | credit_lots.id | NO ACTION |


```sql
CREATE TABLE property_reunlock_spends (
 user_uid TEXT NOT NULL,property_id TEXT NOT NULL,unlock_version INTEGER NOT NULL,
 lot_id TEXT NOT NULL REFERENCES credit_lots(id),amount INTEGER NOT NULL CHECK(amount>0),
 PRIMARY KEY(user_uid,property_id,unlock_version,lot_id),
 FOREIGN KEY(user_uid,property_id,unlock_version) REFERENCES property_unlock_events(user_uid,property_id,unlock_version) ON DELETE CASCADE
);
```


### B. property_unlock_events

Versioned unlock history and lock timestamps.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| user_uid | TEXT | NOT NULL | 1 | — |
| property_id | TEXT | NOT NULL | 2 | — |
| unlock_version | INTEGER | NOT NULL | 3 | — |
| credits_spent | INTEGER | NOT NULL |  | — |
| unlocked_at | TEXT | NOT NULL |  | — |
| locked_at | TEXT | nullable / PK semantics |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| user_uid | property_unlocks.user_uid | CASCADE |
| property_id | property_unlocks.property_id | CASCADE |


```sql
CREATE TABLE property_unlock_events (
 user_uid TEXT NOT NULL,property_id TEXT NOT NULL,unlock_version INTEGER NOT NULL,
 credits_spent INTEGER NOT NULL CHECK(credits_spent>=0),unlocked_at TEXT NOT NULL,locked_at TEXT,
 PRIMARY KEY(user_uid,property_id,unlock_version),
 FOREIGN KEY(user_uid,property_id) REFERENCES property_unlocks(user_uid,property_id) ON DELETE CASCADE
);
```


### B. property_unlocks

Current user/property grant, lock actor/date, version and cumulative spending.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| user_uid | TEXT | NOT NULL | 1 | — |
| property_id | TEXT | NOT NULL | 2 | — |
| credits_spent | INTEGER | NOT NULL |  | — |
| created_at | TEXT | NOT NULL |  | — |
| locked_at | TEXT | nullable / PK semantics |  | — |
| locked_by_uid | TEXT | nullable / PK semantics |  | — |
| last_unlocked_at | TEXT | nullable / PK semantics |  | — |
| unlock_version | INTEGER | NOT NULL |  | 1 |
| unlocked_by_uid | TEXT | nullable / PK semantics |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| unlocked_by_uid | users.firebase_uid | NO ACTION |
| locked_by_uid | users.firebase_uid | NO ACTION |
| property_id | properties.id | CASCADE |
| user_uid | users.firebase_uid | NO ACTION |


```sql
CREATE TABLE property_unlocks (
 user_uid TEXT NOT NULL REFERENCES users(firebase_uid),property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
 credits_spent INTEGER NOT NULL CHECK(credits_spent>=0),created_at TEXT NOT NULL, locked_at TEXT, locked_by_uid TEXT REFERENCES users(firebase_uid), last_unlocked_at TEXT, unlock_version INTEGER NOT NULL DEFAULT 1 CHECK(unlock_version>=1), unlocked_by_uid TEXT REFERENCES users(firebase_uid),PRIMARY KEY(user_uid,property_id)
);
```


### B. settings

JSON-valued administrator configuration with audit metadata.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| key | TEXT | nullable / PK semantics | 1 | — |
| value_json | TEXT | NOT NULL |  | — |
| updated_by_uid | TEXT | nullable / PK semantics |  | — |
| updated_at | TEXT | NOT NULL |  | — |


No declared foreign key on this table; application references may still exist.


```sql
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by_uid TEXT,
  updated_at TEXT NOT NULL
);
```


### B. subscriptions

Purchase validity/allowance snapshot; not a recurring payment mandate.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| id | TEXT | nullable / PK semantics | 1 | — |
| user_uid | TEXT | NOT NULL |  | — |
| plan_id | TEXT | NOT NULL |  | — |
| payment_id | TEXT | nullable / PK semantics |  | — |
| allowance_total | INTEGER | NOT NULL |  | — |
| allowance_used | INTEGER | NOT NULL |  | 0 |
| starts_at | TEXT | NOT NULL |  | — |
| expires_at | TEXT | NOT NULL |  | — |
| status | TEXT | NOT NULL |  | — |
| created_at | TEXT | NOT NULL |  | — |
| updated_at | TEXT | NOT NULL |  | — |
| purchased_name | TEXT | nullable / PK semantics |  | — |
| purchased_mode | TEXT | nullable / PK semantics |  | — |


| From | References | ON DELETE |
| --- | --- | --- |
| plan_id | plans.id | RESTRICT |
| user_uid | users.firebase_uid | RESTRICT |


```sql
CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  user_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
  payment_id TEXT UNIQUE,
  allowance_total INTEGER NOT NULL CHECK(allowance_total > 0),
  allowance_used INTEGER NOT NULL DEFAULT 0 CHECK(allowance_used >= 0 AND allowance_used <= allowance_total),
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','EXPIRED','REFUNDED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
, purchased_name TEXT, purchased_mode TEXT);
```


### B. users

D1 identity profile, authorization role/status and session cut-off; no passwords.


| Column | Type | Nullability | PK position | Default |
| --- | --- | --- | --- | --- |
| firebase_uid | TEXT | nullable / PK semantics | 1 | — |
| email | TEXT | NOT NULL |  | — |
| display_name | TEXT | NOT NULL |  | — |
| phone | TEXT | nullable / PK semantics |  | — |
| role | TEXT | NOT NULL |  | 'CUSTOMER' |
| status | TEXT | NOT NULL |  | 'ACTIVE' |
| sessions_valid_after | INTEGER | NOT NULL |  | 0 |
| created_at | TEXT | NOT NULL |  | — |
| updated_at | TEXT | NOT NULL |  | — |
| listing_restricted | INTEGER | NOT NULL |  | 0 |


No declared foreign key on this table; application references may still exist.


```sql
CREATE TABLE users (
  firebase_uid TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 1 AND 120),
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK(role IN ('CUSTOMER','OWNER','ADMIN')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','BLOCKED')),
  sessions_valid_after INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
, listing_restricted INTEGER NOT NULL DEFAULT 0 CHECK(listing_restricted IN (0,1)));
```


### B. Indexes and triggers

These are the final objects after all migrations, including retained legacy objects.


#### index cashfree_refunds_payment

```sql
CREATE INDEX cashfree_refunds_payment ON cashfree_refunds(payment_id);
```


#### index credit_adjustments_user

```sql
CREATE INDEX credit_adjustments_user ON credit_adjustments(user_uid,created_at);
```


#### index credit_lots_user

```sql
CREATE INDEX credit_lots_user ON credit_lots(user_uid,expires_at);
```


#### index idx_audit_created

```sql
CREATE INDEX idx_audit_created ON audit_logs(created_at);
```


#### index idx_contact_passes_user

```sql
CREATE INDEX idx_contact_passes_user ON contact_passes(user_uid,expires_at);
```


#### index idx_contact_status

```sql
CREATE INDEX idx_contact_status ON contact_messages(status, created_at);
```


#### index idx_enquiries_customer

```sql
CREATE INDEX idx_enquiries_customer ON enquiries(customer_uid, created_at);
```


#### index idx_enquiries_owner

```sql
CREATE INDEX idx_enquiries_owner ON enquiries(owner_uid, created_at);
```


#### index idx_images_property

```sql
CREATE INDEX idx_images_property ON property_images(property_id, status, sort_order);
```


#### index idx_land_type_access

```sql
CREATE INDEX idx_land_type_access ON properties(property_type,state,land_type,road_access);
```


#### index idx_payments_user

```sql
CREATE INDEX idx_payments_user ON payments(user_uid, created_at);
```


#### index idx_properties_free

```sql
CREATE INDEX idx_properties_free ON properties(state, free_preview, approved_at);
```


#### index idx_properties_owner

```sql
CREATE INDEX idx_properties_owner ON properties(owner_uid, state, updated_at);
```


#### index idx_properties_public

```sql
CREATE INDEX idx_properties_public ON properties(state, district, locality, purpose, property_type, price_minor, created_at);
```


#### index idx_properties_public_order

```sql
CREATE INDEX idx_properties_public_order ON properties(state, is_premium, created_at);
```


#### index idx_properties_public_price

```sql
CREATE INDEX idx_properties_public_price ON properties(state, price_minor);
```


#### index idx_properties_rent_terms

```sql
CREATE INDEX idx_properties_rent_terms ON properties(state, purpose, tenant_preference, pets_allowed);
```


#### index idx_property_access_user

```sql
CREATE INDEX idx_property_access_user ON property_access_grants(user_uid, created_at);
```


#### index idx_subscriptions_entitlement

```sql
CREATE INDEX idx_subscriptions_entitlement ON subscriptions(user_uid, status, expires_at);
```


#### index initial_credits_once

```sql
CREATE UNIQUE INDEX initial_credits_once ON credit_lots(user_uid) WHERE source='INITIAL';
```


#### index payment_provider_order

```sql
CREATE UNIQUE INDEX payment_provider_order ON payments(provider,provider_order_id);
```


#### index payment_provider_payment

```sql
CREATE UNIQUE INDEX payment_provider_payment ON payments(provider,provider_payment_id) WHERE provider_payment_id IS NOT NULL;
```


#### trigger account_deletion_completed

```sql
CREATE TRIGGER account_deletion_completed AFTER UPDATE OF state ON account_deletions
WHEN OLD.state='PENDING' AND NEW.state='COMPLETE' BEGIN
 UPDATE users SET email=NEW.replacement_email,display_name='Deleted user',phone=NULL,status='BLOCKED',listing_restricted=1,updated_at=NEW.completed_at WHERE firebase_uid=NEW.user_uid;
 UPDATE credit_lots SET revoked_at=COALESCE(revoked_at,NEW.completed_at) WHERE user_uid=NEW.user_uid;
 DELETE FROM favourites WHERE user_uid=NEW.user_uid;
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.completed_by_uid,'USER_DELETED','user',NEW.user_uid,
 json_object('firebaseDeleted',json('true'),'profileAnonymized',json('true'),'historyRetained',json('true')),NEW.completed_at);
END;
```


#### trigger account_deletion_started

```sql
CREATE TRIGGER account_deletion_started AFTER INSERT ON account_deletions BEGIN
 UPDATE users SET status='BLOCKED',listing_restricted=1,updated_at=NEW.requested_at WHERE firebase_uid=NEW.user_uid;
 UPDATE properties SET state='ARCHIVED',updated_at=NEW.requested_at WHERE owner_uid=NEW.user_uid;
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.requested_by_uid,'USER_DELETION_STARTED','user',NEW.user_uid,NEW.requested_at);
END;
```


#### trigger admin_credit_add

```sql
CREATE TRIGGER admin_credit_add AFTER INSERT ON credit_adjustments WHEN NEW.delta>0 BEGIN
 INSERT INTO credit_lots(id,user_uid,source,total,remaining,created_at)
 VALUES('initial-'||NEW.user_uid,NEW.user_uid,'INITIAL',NEW.delta,NEW.delta,NEW.created_at)
 ON CONFLICT(user_uid) WHERE source='INITIAL' DO UPDATE SET
 total=CASE WHEN credit_lots.revoked_at IS NULL AND credit_lots.expires_at IS NULL THEN credit_lots.total+NEW.delta ELSE NEW.delta END,
 remaining=CASE WHEN credit_lots.revoked_at IS NULL AND credit_lots.expires_at IS NULL THEN credit_lots.remaining+NEW.delta ELSE NEW.delta END,
 expires_at=NULL,revoked_at=NULL;
END;
```


#### trigger admin_credit_audit

```sql
CREATE TRIGGER admin_credit_audit AFTER INSERT ON credit_adjustments BEGIN
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES('credit-adjustment-'||NEW.id,NEW.actor_uid,CASE WHEN NEW.delta>0 THEN 'CREDITS_ADDED' ELSE 'CREDITS_REMOVED' END,'user',NEW.user_uid,json_object('credits',NEW.delta,'reason',NEW.reason),NEW.created_at);
END;
```


#### trigger admin_credit_balance

```sql
CREATE TRIGGER admin_credit_balance BEFORE INSERT ON credit_adjustments
WHEN NEW.delta<0 AND NOT EXISTS(SELECT 1 FROM credit_adjustments WHERE id=NEW.id)
AND -NEW.delta>COALESCE((SELECT SUM(remaining) FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0)
BEGIN SELECT RAISE(ABORT,'INSUFFICIENT_ADJUSTMENT_CREDITS'); END;
```


#### trigger admin_credit_debit

```sql
CREATE TRIGGER admin_credit_debit AFTER INSERT ON credit_adjustment_spends BEGIN
 UPDATE credit_lots SET remaining=remaining-NEW.amount WHERE id=NEW.lot_id;
END;
```


#### trigger admin_credit_remove

```sql
CREATE TRIGGER admin_credit_remove AFTER INSERT ON credit_adjustments WHEN NEW.delta<0 BEGIN
 INSERT INTO credit_adjustment_spends(adjustment_id,lot_id,amount)
 SELECT NEW.id,id,MIN(remaining,-NEW.delta-prior) FROM (
 SELECT id,remaining,COALESCE(SUM(remaining) OVER(ORDER BY COALESCE(expires_at,'9999'),id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior
 FROM credit_lots WHERE user_uid=NEW.user_uid AND remaining>0 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 ) WHERE -NEW.delta>prior;
END;
```


#### trigger deleted_account_no_recreation

```sql
CREATE TRIGGER deleted_account_no_recreation BEFORE INSERT ON users
WHEN EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.firebase_uid)
BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;
```


#### trigger deleted_account_revoke_new_credits

```sql
CREATE TRIGGER deleted_account_revoke_new_credits AFTER INSERT ON credit_lots
WHEN EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.user_uid AND state='COMPLETE') BEGIN
 UPDATE credit_lots SET revoked_at=COALESCE(NEW.revoked_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id=NEW.id;
END;
```


#### trigger deleted_owner_keep_archived

```sql
CREATE TRIGGER deleted_owner_keep_archived BEFORE UPDATE OF state ON properties
WHEN NEW.state!='ARCHIVED' AND EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.owner_uid)
BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;
```


#### trigger deleted_owner_no_new_listing

```sql
CREATE TRIGGER deleted_owner_no_new_listing BEFORE INSERT ON properties
WHEN EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.owner_uid)
BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;
```


#### trigger deleted_profile_no_reactivation

```sql
CREATE TRIGGER deleted_profile_no_reactivation BEFORE UPDATE ON users
WHEN EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=NEW.firebase_uid AND (
 NEW.status!='BLOCKED' OR NEW.listing_restricted!=1 OR
 (d.state='COMPLETE' AND (NEW.email!=d.replacement_email OR NEW.display_name!='Deleted user' OR NEW.phone IS NOT NULL))
)) BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;
```


#### trigger free_owner_contact_capacity

```sql
CREATE TRIGGER free_owner_contact_capacity BEFORE INSERT ON free_owner_contacts
WHEN NOT EXISTS(SELECT 1 FROM free_owner_contacts WHERE owner_uid=NEW.owner_uid)
AND (SELECT COUNT(*) FROM free_owner_contacts)>=COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='free_owner_contact_limit'),4)
BEGIN SELECT RAISE(ABORT,'FREE_OWNER_LIMIT'); END;
```


#### trigger free_owner_contact_limit_reduction

```sql
CREATE TRIGGER free_owner_contact_limit_reduction BEFORE UPDATE ON settings
WHEN NEW.key='free_owner_contact_limit' AND CAST(NEW.value_json AS INTEGER)<(SELECT COUNT(*) FROM free_owner_contacts)
BEGIN SELECT RAISE(ABORT,'FREE_OWNER_LIMIT_REDUCTION'); END;
```


#### trigger new_user_property_credits

```sql
CREATE TRIGGER new_user_property_credits AFTER INSERT ON users BEGIN
 INSERT INTO credit_lots(id,user_uid,source,total,remaining,created_at)
 SELECT 'initial-'||NEW.firebase_uid,NEW.firebase_uid,'INITIAL',CAST(value_json AS INTEGER),CAST(value_json AS INTEGER),NEW.created_at FROM settings WHERE key='initial_property_credits';
END;
```


#### trigger property_admin_lock_audit

```sql
CREATE TRIGGER property_admin_lock_audit AFTER UPDATE ON property_unlocks
WHEN OLD.locked_at IS NULL AND NEW.locked_at IS NOT NULL BEGIN
 UPDATE property_unlock_events SET locked_at=NEW.locked_at
 WHERE user_uid=NEW.user_uid AND property_id=NEW.property_id AND unlock_version=NEW.unlock_version;
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.locked_by_uid,'PROPERTY_LOCKED_FOR_USER','property_unlock',NEW.user_uid||':'||NEW.property_id,
 json_object('userUid',NEW.user_uid,'propertyId',NEW.property_id,'unlockVersion',NEW.unlock_version,'creditsRefunded',0),NEW.locked_at);
END;
```


#### trigger property_admin_restore_audit

```sql
CREATE TRIGGER property_admin_restore_audit AFTER UPDATE ON property_unlocks
WHEN OLD.locked_at IS NOT NULL AND NEW.locked_at IS NULL AND NEW.unlocked_by_uid IS NOT NULL BEGIN
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.unlocked_by_uid,'PROPERTY_ACCESS_RESTORED','property_unlock',NEW.user_uid||':'||NEW.property_id,
 json_object('userUid',NEW.user_uid,'propertyId',NEW.property_id,'unlockVersion',NEW.unlock_version,'creditsCharged',0,'creditsRefunded',0),NEW.last_unlocked_at);
END;
```


#### trigger property_credit_allocation

```sql
CREATE TRIGGER property_credit_allocation AFTER INSERT ON property_unlocks WHEN NEW.credits_spent>0 BEGIN
 INSERT INTO property_credit_spends(user_uid,property_id,lot_id,amount,created_at)
 SELECT NEW.user_uid,NEW.property_id,id,MIN(remaining,NEW.credits_spent-prior),NEW.created_at FROM (
 SELECT id,remaining,COALESCE(SUM(remaining) OVER(ORDER BY COALESCE(expires_at,'9999'),id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior
 FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND remaining>0 AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 ) WHERE NEW.credits_spent>prior;
END;
```


#### trigger property_credit_balance

```sql
CREATE TRIGGER property_credit_balance BEFORE INSERT ON property_unlocks
WHEN NOT EXISTS(SELECT 1 FROM property_unlocks WHERE user_uid=NEW.user_uid AND property_id=NEW.property_id)
AND NEW.credits_spent>COALESCE((SELECT SUM(remaining) FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0)
BEGIN SELECT RAISE(ABORT,'INSUFFICIENT_PROPERTY_CREDITS'); END;
```


#### trigger property_credit_debit

```sql
CREATE TRIGGER property_credit_debit AFTER INSERT ON property_credit_spends BEGIN
 UPDATE credit_lots SET remaining=remaining-NEW.amount WHERE id=NEW.lot_id;
END;
```


#### trigger property_photo_limit

```sql
CREATE TRIGGER property_photo_limit BEFORE INSERT ON property_images
WHEN NEW.status!='DELETED' AND (SELECT COUNT(*) FROM property_images WHERE property_id=NEW.property_id AND status!='DELETED')>=MIN(10,COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_property_images'),10))
BEGIN SELECT RAISE(ABORT,'PHOTO_LIMIT'); END;
```


#### trigger property_reunlock_allocate

```sql
CREATE TRIGGER property_reunlock_allocate AFTER UPDATE ON property_unlocks
WHEN OLD.locked_at IS NOT NULL AND NEW.locked_at IS NULL BEGIN
 INSERT INTO property_unlock_events(user_uid,property_id,unlock_version,credits_spent,unlocked_at)
 VALUES(NEW.user_uid,NEW.property_id,NEW.unlock_version,NEW.credits_spent-OLD.credits_spent,NEW.last_unlocked_at);
 INSERT INTO property_reunlock_spends(user_uid,property_id,unlock_version,lot_id,amount)
 SELECT NEW.user_uid,NEW.property_id,NEW.unlock_version,id,MIN(remaining,NEW.credits_spent-OLD.credits_spent-prior) FROM (
 SELECT id,remaining,COALESCE(SUM(remaining) OVER(ORDER BY COALESCE(expires_at,'9999'),id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior
 FROM credit_lots WHERE user_uid=NEW.user_uid AND remaining>0 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 ) WHERE NEW.credits_spent-OLD.credits_spent>prior;
END;
```


#### trigger property_reunlock_balance

```sql
CREATE TRIGGER property_reunlock_balance BEFORE UPDATE ON property_unlocks
WHEN OLD.locked_at IS NOT NULL AND NEW.locked_at IS NULL
AND NEW.credits_spent-OLD.credits_spent>COALESCE((SELECT SUM(remaining) FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0)
BEGIN SELECT RAISE(ABORT,'INSUFFICIENT_PROPERTY_CREDITS'); END;
```


#### trigger property_reunlock_debit

```sql
CREATE TRIGGER property_reunlock_debit AFTER INSERT ON property_reunlock_spends BEGIN
 UPDATE credit_lots SET remaining=remaining-NEW.amount WHERE id=NEW.lot_id;
END;
```


#### trigger property_unlock_history

```sql
CREATE TRIGGER property_unlock_history AFTER INSERT ON property_unlocks BEGIN
 UPDATE property_unlocks SET last_unlocked_at=NEW.created_at WHERE user_uid=NEW.user_uid AND property_id=NEW.property_id;
 INSERT INTO property_unlock_events(user_uid,property_id,unlock_version,credits_spent,unlocked_at)
 VALUES(NEW.user_uid,NEW.property_id,NEW.unlock_version,NEW.credits_spent,NEW.created_at);
END;
```


### B. Migration sequence

| Migration | Effect |
| --- | --- |
| migrations/0001_initial.sql | Initial relational schema, approved/draft lifecycle, plans, payments, settings and indexes. |
| migrations/0002_configure_villupuram.sql | Configure the marketplace district as Villupuram. |
| migrations/0003_limits.sql | Set owner free quota five and image maximum ten. |
| migrations/0004_customer_access_plans.sql | Original free/unlimited customer access modes and grants; historical model. |
| migrations/0005_d1_photo_fallback.sql | D1 property_image_data BLOB fallback; current uploader backend. |
| migrations/0006_contact_and_public_cover.sql | Support messages and public-cover configuration. |
| migrations/0007_free_properties_and_owner_controls.sql | FREE properties, owner listing restriction/control switches. |
| migrations/0008_house_facing_open_sides.sql | House facing and relative open sides. |
| migrations/0009_rental_amenities_nearby.sql | Rental terms, building amenities, nearby places and private coordinates. |
| migrations/0010_owner_contact_packages.sql | Legacy owner-contact packs, pass/grant schema and five price points. |
| migrations/0011_shared_free_owner_contacts.sql | Legacy shared free-owner selection. |
| migrations/0012_plan_archival_and_access_revocation.sql | Plan archival and access-revocation markers. |
| migrations/0013_free_owner_contact_limit.sql | Legacy free-owner capacity setting and trigger safeguards. |
| migrations/0014_property_credits.sql | Property-credit lots, cost, spend allocation and user/property grants; preserve FREE flags. |
| migrations/0015_admin_credit_adjustments.sql | Admin credit adjustments with balance/allocation/audit triggers. |
| migrations/0016_admin_property_locks.sql | Manual locks and versioned re-unlock history/spending. |
| migrations/0017_admin_access_restore.sql | Admin free restore and audit actor. |
| migrations/0018_account_deletion.sql | Firebase/D1 deletion tombstones, archive/block/anonymization triggers. |
| migrations/0019_deleted_account_guards.sql | Deleted-account profile/listing/late-credit safety guards. |
| migrations/0020_land_listing_details.sql | Land details/backward compatibility and transactional ten-photo limit. |
| migrations/0021_cashfree_payments.sql | Cashfree/provider-neutral payment references and refund ledger; preserve historical Razorpay refs. |


### B. Fresh migration defaults versus production

These are seed defaults derived locally, not current remote values. Historical admin changes and standalone scripts can differ. In particular old contact settings survive fresh replay but current property access ignores them.

| Setting | JSON seed value |
| --- | --- |
| customer_free_unlocks | 5 |
| district | "Villupuram" |
| free_owner_contact_limit | 4 |
| free_photo_count | 1 |
| initial_property_credits | 4 |
| intro_validity_days | 30 |
| max_property_images | 10 |
| max_upload_bytes | 8388608 |
| owner_free_quota | 5 |
| owner_listing_limit_enabled | false |
| public_cover_photo | true |


## Appendix C. Complete API and middleware path inventory

Authentication is inherited from prefix middleware as explained in section 10; USE rows are middleware, not callable business endpoints. Line numbers refer to the audited source snapshot.

| Method | Path | Source |
| --- | --- | --- |
| USE | * | apps/api/src/index.ts:37 |
| USE | * | apps/api/src/index.ts:38 |
| USE | * | apps/api/src/index.ts:39 |
| USE | /v1/* | apps/api/src/index.ts:40 |
| GET | /health | apps/api/src/index.ts:42 |
| GET | /v1/properties | apps/api/src/index.ts:49 |
| GET | /v1/localities | apps/api/src/index.ts:91 |
| GET | /v1/properties/compare | apps/api/src/index.ts:99 |
| GET | /v1/properties/:slug | apps/api/src/index.ts:109 |
| GET | /v1/config | apps/api/src/index.ts:117 |
| GET | /v1/plans | apps/api/src/index.ts:123 |
| USE | /v1/me | apps/api/src/index.ts:129 |
| GET | /v1/me | apps/api/src/index.ts:129 |
| PATCH | /v1/me/profile | apps/api/src/index.ts:130 |
| GET | /v1/me/unlocked-properties | apps/api/src/index.ts:139 |
| GET | /v1/me/access | apps/api/src/index.ts:148 |
| GET | /v1/me/subscriptions | apps/api/src/index.ts:151 |
| POST | /v1/properties/:id/unlock | apps/api/src/index.ts:156 |
| POST | /v1/me/owner | apps/api/src/index.ts:165 |
| USE | /v1/favourites | apps/api/src/index.ts:166 |
| USE | /v1/favourites/* | apps/api/src/index.ts:166 |
| GET | /v1/favourites | apps/api/src/index.ts:166 |
| POST | /v1/favourites/:propertyId | apps/api/src/index.ts:166 |
| DELETE | /v1/favourites/:propertyId | apps/api/src/index.ts:166 |
| GET | /v1/enquiries | apps/api/src/index.ts:167 |
| USE | /v1/properties/:id/enquiries | apps/api/src/index.ts:169 |
| POST | /v1/properties/:id/enquiries | apps/api/src/index.ts:169 |
| USE | /v1/owner/* | apps/api/src/index.ts:171 |
| USE | /v1/owner/* | apps/api/src/index.ts:172 |
| GET | /v1/owner/properties | apps/api/src/index.ts:173 |
| POST | /v1/owner/properties | apps/api/src/index.ts:174 |
| PUT | /v1/owner/properties/:id | apps/api/src/index.ts:176 |
| POST | /v1/owner/properties/:id/archive | apps/api/src/index.ts:177 |
| PATCH | /v1/owner/properties/:id/images/order | apps/api/src/index.ts:178 |
| POST | /v1/owner/properties/:id/images | apps/api/src/index.ts:189 |
| POST | /v1/bootstrap | apps/api/src/index.ts:191 |
| USE | /v1/admin/* | apps/api/src/index.ts:192 |
| GET | /v1/admin/overview | apps/api/src/index.ts:193 |
| GET | /v1/admin/properties/pending | apps/api/src/index.ts:194 |
| POST | /v1/admin/properties/:id/review | apps/api/src/index.ts:195 |
| USE | /v1/admin/users/:uid/* | apps/api/src/index.ts:199 |
| POST | /v1/admin/users/:uid/block | apps/api/src/index.ts:203 |
| POST | /v1/admin/users/:uid/unblock | apps/api/src/index.ts:204 |
| PATCH | /v1/admin/users/:uid/role | apps/api/src/index.ts:205 |
| POST | /v1/admin/plans | apps/api/src/index.ts:206 |
| PATCH | /v1/admin/settings/:key | apps/api/src/index.ts:207 |
| USE | /v1/payments/order | apps/api/src/index.ts:209 |
| POST | /v1/payments/order | apps/api/src/index.ts:209 |
| POST | /v1/payments/verify | apps/api/src/index.ts:210 |
| POST | /v1/payments/cashfree/webhook | apps/api/src/index.ts:212 |
| POST | /v1/payments/webhook | apps/api/src/index.ts:214 |
| GET | /v1/payments/:orderId/status | apps/api/src/index.ts:249 |
| POST | /v1/contact | apps/api/src/index.ts:259 |
| GET | /v1/images/* | apps/api/src/index.ts:268 |
| USE | /v1/manage/* | apps/api/src/management.ts:9 |
| USE | /v1/workspace/* | apps/api/src/management.ts:10 |
| USE | /v1/manage/users/:uid/* | apps/api/src/management.ts:11 |
| DELETE | /v1/manage/users/:uid | apps/api/src/management.ts:16 |
| POST | /v1/manage/users/:uid/credits | apps/api/src/management.ts:34 |
| GET | /v1/manage/unlocks | apps/api/src/management.ts:50 |
| POST | /v1/manage/users/:uid/unlocks/:propertyId/lock | apps/api/src/management.ts:64 |
| POST | /v1/manage/users/:uid/unlocks/:propertyId/restore | apps/api/src/management.ts:78 |
| GET | /v1/workspace/config | apps/api/src/management.ts:91 |
| GET | /v1/manage/listings | apps/api/src/management.ts:93 |
| GET | /v1/manage/users | apps/api/src/management.ts:98 |
| GET | /v1/manage/payments | apps/api/src/management.ts:99 |
| GET | /v1/manage/subscriptions | apps/api/src/management.ts:100 |
| GET | /v1/manage/activity | apps/api/src/management.ts:101 |
| GET | /v1/manage/settings | apps/api/src/management.ts:102 |
| PATCH | /v1/manage/settings | apps/api/src/management.ts:103 |
| GET | /v1/manage/plans | apps/api/src/management.ts:109 |
| PATCH | /v1/manage/plans/:id | apps/api/src/management.ts:110 |
| PATCH | /v1/manage/listings/:id | apps/api/src/management.ts:118 |
| GET | /v1/workspace/listings/:id | apps/api/src/management.ts:126 |
| GET | /v1/workspace/images/:id | apps/api/src/management.ts:130 |
| DELETE | /v1/workspace/listings/:id/images/:imageId | apps/api/src/management.ts:135 |
| GET | /v1/workspace/enquiries | apps/api/src/management.ts:139 |
| PATCH | /v1/workspace/enquiries/:id | apps/api/src/management.ts:140 |
| GET | /v1/workspace/unlocked | apps/api/src/management.ts:141 |
| GET | /v1/manage/messages | apps/api/src/management.ts:142 |
| PATCH | /v1/manage/messages/:id | apps/api/src/management.ts:143 |
| POST | /v1/manage/plans | apps/api/src/management.ts:146 |
| DELETE | /v1/manage/plans/:id | apps/api/src/management.ts:162 |
| PATCH | /v1/manage/listings/:id/free | apps/api/src/management.ts:176 |
| PATCH | /v1/manage/listings/:id/credits | apps/api/src/management.ts:192 |
| PATCH | /v1/manage/users/:uid/listing | apps/api/src/management.ts:202 |
| DELETE | /v1/manage/listings/:id | apps/api/src/management.ts:213 |
| PATCH | /v1/manage/listings/:id/images/:imageId/visibility | apps/api/src/management.ts:233 |
| PATCH | /v1/workspace/listings/:id/images/:imageId/category | apps/api/src/management.ts:243 |
| GET | /private | apps/api/test/deletedAuth.test.ts:9 |
| GET | /optional | apps/api/test/deletedAuth.test.ts:9 |


## Appendix D. Function and symbol index

Index of named functions/classes and exported constants detected in the inspected TypeScript source. JSX/internal arrow callbacks are not exhaustively represented as independent functions. Important behavior is explained in sections 4–7.


### apps/api/src/index.ts

setting (line 20), freePropertyIds (line 22), listingPhotos (line 25), queryNumber (line 45), publicCoverEnabled (line 46)


### apps/api/src/lib/access.ts

PHOTO_CATEGORIES (line 5), readSetting (line 6), propertyAccess (line 8), accessSummary (line 17), unlockProperty (line 23), isCoverPhoto (line 39), freePhoto (line 46)


### apps/api/src/lib/cashfree.ts

amountMinor (line 8), cashfreeSignature (line 14), providerRequest (line 19), sameMode (line 26), validReference (line 27), validPayment (line 28), refundState (line 33), capture (line 41), createCashfreeOrder (line 58), reconcileCashfree (line 94), cashfreeWebhook (line 111)


### apps/api/src/lib/db.ts

district (line 4), encodeOpenSides (line 7), decodeOpenSides (line 8), decodeAmenities (line 11), decodeNearby (line 13), extraDetails (line 18), EXTRA_COLUMNS (line 19), publicProperty (line 20)


### apps/api/src/lib/firebaseAdmin.ts

firebaseAdminConfigured (line 7), credentials (line 10), accessToken (line 15), deleteFirebaseUser (line 24)


### apps/api/src/lib/images.ts

MIN_IMAGE_SIDE (line 2), imageSize (line 8), valid (line 40)


### apps/api/src/lib/land.ts

LAND_TYPES (line 1), ROAD_ACCESS (line 2), LAND_DIRECTIONS (line 3), BOUNDARIES (line 4), APPROVALS (line 5), UTILITIES (line 6), LAND_FIELDS (line 7), LAND_COLUMNS (line 8), landValues (line 9), landDetails (line 16), landRequired (line 21), publicLandDetails (line 27)


### apps/api/src/lib/paymentAvailability.ts

cashfreeConfigured (line 3), checkoutAvailable (line 9)


### apps/api/src/lib/security.ts

verifyFirebaseToken (line 7), loadAuthenticatedUser (line 13), authenticate (line 29), optionalAuthenticate (line 38), requireRole (line 46), hmacHex (line 48), timingSafeEqual (line 49), sha256 (line 50), id (line 51), now (line 52), slugify (line 53), RateLimiter (line 55), rateLimit (line 59), verifyTurnstile (line 62)


### apps/api/src/lib/validation.ts

HOUSE_FACINGS (line 3), OPEN_SIDES (line 4), TENANT_PREFERENCES (line 5), PROPERTY_AGES (line 6), PARKING (line 7), AMENITIES (line 8), NEARBY_PLACES (line 9), propertyInput (line 12), enquiryInput (line 13), reviewInput (line 14)


### apps/api/src/management.ts

management (line 8)


### apps/api/test/cashfree.test.ts

prepared (line 37), request (line 48), addProperty (line 58), addImage (line 65), create (line 116), row (line 120), success (line 121), webhook (line 124), refund (line 128)


### apps/api/test/land.test.ts

prepared (line 20), request (line 25), create (line 35), upload (line 37), publish (line 38)


### apps/api/test/marketplace.test.ts

prepared (line 37), request (line 48), addProperty (line 58), addImage (line 65), user (line 173), credits (line 174), capture (line 175), webhook (line 364), addMember (line 407)


### apps/api/test/workspace.test.ts

prepared (line 20), request (line 25)


### apps/web/src/App.tsx

RouteError (line 25), App (line 80)


### apps/web/src/AuthContext.tsx

authErrorMessage (line 49), requireAuth (line 55), AuthProvider (line 60), useAuth (line 173)


### apps/web/src/components/AccessImage.tsx

AccessImage (line 6)


### apps/web/src/components/AdminUnlocks.tsx

AdminUnlocks (line 11)


### apps/web/src/components/Brand.tsx

BrandMark (line 2), Brand (line 6)


### apps/web/src/components/CompareBar.tsx

CompareBar (line 9)


### apps/web/src/components/CreditBalance.tsx

dateTime (line 3), CreditBalance (line 4)


### apps/web/src/components/Gallery.tsx

Gallery (line 8), Lightbox (line 43)


### apps/web/src/components/LandFields.tsx

landFormFromRow (line 5), landFormPayload (line 6), landFormProblems (line 7), Select (line 9), LandRequiredFields (line 10), LandOptionalFields (line 11)


### apps/web/src/components/Layout.tsx

useIsActive (line 20), AccountMenu (line 29), MenuLink (line 84), Header (line 92), Footer (line 161), FooterColumn (line 205), Layout (line 216)


### apps/web/src/components/NavigationScroll.tsx

NavigationScroll (line 7)


### apps/web/src/components/PrivateImage.tsx

PrivateImage (line 10)


### apps/web/src/components/PropertyCard.tsx

PropertyCard (line 17)


### apps/web/src/components/Turnstile.tsx

turnstileEnabled (line 13), loadScript (line 16), Turnstile (line 29)


### apps/web/src/components/UnlockedProperties.tsx

UnlockedProperties (line 12)


### apps/web/src/components/Workspace.tsx

Workspace (line 22), RequireAuth (line 60), Metric (line 71)


### apps/web/src/components/ui.tsx

Modal (line 16), ConfirmDialog (line 65), Notice (line 101), EmptyState (line 116), ErrorState (line 127), Spinner (line 138), PageLoader (line 142), CardSkeletonGrid (line 150), TrustNotice (line 167), StatusBadge (line 206), Pagination (line 213), pageWindow (line 241)


### apps/web/src/firebase.ts

firebaseConfigured (line 11), auth (line 12)


### apps/web/src/lib/api.ts

API_URL (line 1), ApiError (line 4), errorMessage (line 32)


### apps/web/src/lib/format.ts

money (line 5), moneyShort (line 10), trim (line 17), SQFT_PER_CENT (line 21), SQFT_PER_ACRE (line 22), area (line 25), date (line 32), relativeDate (line 36), typeLabel (line 45), purposeLabel (line 46), searchModes (line 49), budgetSteps (line 57), HOUSE_FACINGS (line 60), OPEN_SIDES (line 68), NOT_SPECIFIED (line 75), facingLabel (line 77), openSidesLabel (line 82), openSidesCountLabel (line 88), TENANT_PREFERENCES (line 94), PROPERTY_AGES (line 101), PARKING_OPTIONS (line 108), AMENITIES (line 114), NEARBY_PLACES (line 121), FURNISHING_OPTIONS (line 129), tenantLabel (line 132), propertyAgeLabel (line 133), parkingLabel (line 134), petsLabel (line 135), depositLabel (line 136), floorLabel (line 139), distanceLabel (line 147), availableLabel (line 154)


### apps/web/src/lib/hooks.ts

setMeta (line 8), usePageMeta (line 19), useConfig (line 39), useStickyScrollPanel (line 70)


### apps/web/src/lib/land.ts

LAND_TYPES (line 1), ROAD_ACCESS (line 2), LAND_DIRECTIONS (line 3), BOUNDARIES (line 4), APPROVALS (line 5), UTILITIES (line 6), LAND_FILTER_KEYS (line 7), optionLabel (line 9), landFromRow (line 11), landRows (line 12)


### apps/web/src/lib/photoCategories.ts

PHOTO_CATEGORIES (line 1), photoCategoryLabel (line 5)


### apps/web/src/lib/photos.ts

MIN_PHOTO_SIDE (line 2), GOOD_PHOTO_SIDE (line 4), checkPhoto (line 10), supportsWebp (line 26), drawScaled (line 35), preparePhoto (line 61)


### apps/web/src/lib/policies.ts

business (line 2), policyUpdated (line 12), serviceDescription (line 13), paymentAvailability (line 14)


### apps/web/src/lib/shortlist.tsx

COMPARE_LIMIT (line 6), readCompare (line 29), ShortlistProvider (line 38), useShortlist (line 117)


### apps/web/src/pages/Admin.tsx

Admin (line 53), PlanEditor (line 495), SettingsForm (line 532), PhotoVisibilityControls (line 593), CreditAdjustment (line 609)


### apps/web/src/pages/AuthPage.tsx

GoogleIcon (line 18), AuthPage (line 26)


### apps/web/src/pages/Compare.tsx

nearestTransport (line 37), lowestIndex (line 90), Compare (line 98)


### apps/web/src/pages/Contact.tsx

SUPPORT_EMAIL (line 11), SUPPORT_PHONE (line 12), SUPPORT_WHATSAPP_URL (line 14), Contact (line 24)


### apps/web/src/pages/Dashboard.tsx

Dashboard (line 31), MyPlan (line 339), CheckIcon (line 400), ProfileForm (line 404)


### apps/web/src/pages/Home.tsx

Home (line 15), SectionHeading (line 270)


### apps/web/src/pages/Legal.tsx

Legal (line 6)


### apps/web/src/pages/ListingEditor.tsx

storageGet (line 63), storageSet (line 66), storageRemove (line 69), ListingEditor (line 73)


### apps/web/src/pages/NotFound.tsx

NotFound (line 5)


### apps/web/src/pages/Plans.tsx

loadCashfree (line 22), loadCheckout (line 30), Plans (line 43)


### apps/web/src/pages/PropertyDetail.tsx

PropertyDetail (line 16)


### apps/web/src/pages/SearchPage.tsx

currentMode (line 22), titleFor (line 26), SearchPage (line 36), Filters (line 222), activeChips (line 360)


## Appendix E. SQL query catalogue

All 373 literal .prepare statements detected in application and test TypeScript, with source references. Includes fixture setup and assertions as well as current/legacy application queries; dynamic template expressions are source fragments, not literal executable SQL. Database-trigger queries are in Appendix B.


### apps/api/src/index.ts


Query 1 — apps/api/src/index.ts:20

```sql
SELECT value_json FROM settings WHERE key=?
```


Query 2 — apps/api/src/index.ts:23

```sql
SELECT id FROM properties WHERE state='APPROVED' AND free_preview=1 AND property_type IN ('House','Plot')
```


Query 3 — apps/api/src/index.ts:28

```sql
SELECT id,property_id,public_key,sort_order,category,free_visible FROM property_images WHERE property_id=? AND status='PUBLISHED' ORDER BY sort_order,id
```


Query 4 — apps/api/src/index.ts:46

```sql
SELECT value_json FROM settings WHERE key='public_cover_photo'
```


Query 5 — apps/api/src/index.ts:82

```sql
SELECT p.*,${coverSql} FROM properties p WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?
```


Query 6 — apps/api/src/index.ts:83

```sql
SELECT COUNT(*) total FROM properties p WHERE ${where}
```


Query 7 — apps/api/src/index.ts:92

```sql
SELECT locality,COUNT(*) total FROM properties WHERE state='APPROVED' AND property_type IN ('House','Plot') GROUP BY lower(locality) ORDER BY total DESC,locality LIMIT 100
```


Query 8 — apps/api/src/index.ts:102

```sql
SELECT p.*,${coverSql} FROM properties p WHERE p.id IN (${ids.map(()=>'?').join(',')}) AND p.state='APPROVED' AND p.property_type IN ('House','Plot')
```


Query 9 — apps/api/src/index.ts:110

```sql
SELECT p.*,u.display_name owner_name,u.phone owner_phone,${coverSql} FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.slug=? AND p.state='APPROVED'
```


Query 10 — apps/api/src/index.ts:113

```sql
SELECT 1 ok FROM favourites WHERE user_uid=? AND property_id=?
```


Query 11 — apps/api/src/index.ts:118

```sql
SELECT key,value_json FROM settings WHERE key IN ('district','customer_free_unlocks','owner_free_quota','owner_listing_limit_enabled','max_property_images','public_cover_photo','free_photo_count','initial_property_credits')
```


Query 12 — apps/api/src/index.ts:124

```sql
SELECT id,name,description,price_minor,duration_days,access_mode,listing_allowance,credit_limit FROM plans WHERE archived_at IS NULL AND active=1 AND access_mode IN ('PROPERTY_CREDITS','LISTING_ALLOWANCE') ORDER BY price_minor
```


Query 13 — apps/api/src/index.ts:129

```sql
SELECT phone,listing_restricted FROM users WHERE firebase_uid=?
```


Query 14 — apps/api/src/index.ts:135

```sql
UPDATE users SET ${updates.join(',')},updated_at=? WHERE firebase_uid=?
```


Query 15 — apps/api/src/index.ts:136

```sql
SELECT display_name,phone FROM users WHERE firebase_uid=?
```


Query 16 — apps/api/src/index.ts:143

```sql
SELECT p.*,COALESCE(g.last_unlocked_at,g.created_at) unlocked_at FROM property_unlocks g JOIN properties p ON p.id=g.property_id WHERE ${where} ORDER BY COALESCE(g.last_unlocked_at,g.created_at) DESC,p.id LIMIT ? OFFSET ?
```


Query 17 — apps/api/src/index.ts:144

```sql
SELECT COUNT(*) n FROM property_unlocks g JOIN properties p ON p.id=g.property_id WHERE ${where}
```


Query 18 — apps/api/src/index.ts:152

```sql
SELECT s.id,s.status,s.starts_at,s.expires_at,s.allowance_total,s.allowance_used,p.id plan_id,COALESCE(s.purchased_name,p.name) plan_name,COALESCE(s.purchased_mode,p.access_mode) access_mode,CAST(ROUND((julianday(s.expires_at)-julianday(s.starts_at))) AS INTEGER) duration_days,pay.amount_minor,COALESCE(pay.provider_payment_id,pay.razorpay_payment_id) razorpay_payment_id,COALESCE(pay.provider_order_id,pay.razorpay_order_id) razorpay_order_id,pay.provider,pay.status payment_status,pay.created_at paid_at FROM subscriptions s JOIN plans p ON p.id=s.plan_id LEFT JOIN payments pay ON pay.id=s.payment_id WHERE s.user_uid=? ORDER BY s.created_at DESC LIMIT 50
```


Query 19 — apps/api/src/index.ts:158

```sql
SELECT p.owner_uid,u.phone FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND p.state='APPROVED' AND u.status='ACTIVE'
```


Query 20 — apps/api/src/index.ts:165

```sql
SELECT listing_restricted FROM users WHERE firebase_uid=?
```


Query 21 — apps/api/src/index.ts:165

```sql
UPDATE users SET role='OWNER',updated_at=? WHERE firebase_uid=? AND role='CUSTOMER'
```


Query 22 — apps/api/src/index.ts:166

```sql
SELECT p.*,${coverSql} FROM favourites f JOIN properties p ON p.id=f.property_id WHERE f.user_uid=? AND p.state='APPROVED' ORDER BY f.created_at DESC LIMIT 100
```


Query 23 — apps/api/src/index.ts:166

```sql
SELECT 1 FROM properties WHERE id=? AND state='APPROVED'
```


Query 24 — apps/api/src/index.ts:166

```sql
INSERT OR IGNORE INTO favourites(user_uid,property_id,created_at) VALUES(?,?,?)
```


Query 25 — apps/api/src/index.ts:166

```sql
DELETE FROM favourites WHERE user_uid=? AND property_id=?
```


Query 26 — apps/api/src/index.ts:167

```sql
SELECT e.id,e.message,e.status,e.created_at,p.title,p.slug FROM enquiries e JOIN properties p ON p.id=e.property_id WHERE e.${column}=? ORDER BY e.created_at DESC LIMIT 100
```


Query 27 — apps/api/src/index.ts:169

```sql
SELECT owner_uid FROM properties WHERE id=? AND state='APPROVED'
```


Query 28 — apps/api/src/index.ts:169

```sql
INSERT INTO enquiries(id,property_id,customer_uid,owner_uid,message,status,created_at,updated_at) VALUES(?,?,?,?,?,'OPEN',?,?)
```


Query 29 — apps/api/src/index.ts:172

```sql
SELECT listing_restricted FROM users WHERE firebase_uid=?
```


Query 30 — apps/api/src/index.ts:173

```sql
SELECT id,slug,title,locality,state,rejection_reason,price_minor,updated_at FROM properties WHERE owner_uid=? ORDER BY updated_at DESC LIMIT 100
```


Query 31 — apps/api/src/index.ts:174

```sql
SELECT value_json FROM settings WHERE key='owner_free_quota'
```


Query 32 — apps/api/src/index.ts:174

```sql
SELECT COUNT(*) total FROM properties WHERE owner_uid=? AND state!='ARCHIVED'
```


Query 33 — apps/api/src/index.ts:174

```sql
SELECT s.id FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.user_uid=? AND s.status='ACTIVE' AND s.expires_at>? AND s.allowance_used<s.allowance_total AND p.access_mode='LISTING_ALLOWANCE' ORDER BY s.expires_at LIMIT 1
```


Query 34 — apps/api/src/index.ts:175

```sql
SELECT phone FROM users WHERE firebase_uid=?
```


Query 35 — apps/api/src/index.ts:175

```sql
INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,furnishing,facing,open_sides,${DETAIL_COLUMNS.join(',')},state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,${DETAIL_COLUMNS.map(()=>'?').join(',')},?,?,?)
```


Query 36 — apps/api/src/index.ts:175

```sql
UPDATE subscriptions SET allowance_used=allowance_used+1,updated_at=? WHERE id=? AND allowance_used<allowance_total AND status='ACTIVE' AND expires_at>?
```


Query 37 — apps/api/src/index.ts:176

```sql
SELECT * FROM properties WHERE id=? AND owner_uid=?
```


Query 38 — apps/api/src/index.ts:176

```sql
SELECT phone FROM users WHERE firebase_uid=?
```


Query 39 — apps/api/src/index.ts:176

```sql
UPDATE properties SET title=?,description=?,purpose=?,property_type=?,price_minor=?,bedrooms=?,bathrooms=?,area_sqft=?,locality=?,private_address=?,furnishing=?,facing=?,open_sides=?,${DETAIL_COLUMNS.map(c=>`${c}=?
```


Query 40 — apps/api/src/index.ts:176

```sql
UPDATE property_images SET category=CASE WHEN ?='Plot' THEN 'LAND' ELSE 'OTHER' END WHERE property_id=? AND status!='DELETED' AND (?='Plot' OR category='LAND')
```


Query 41 — apps/api/src/index.ts:177

```sql
UPDATE properties SET state='ARCHIVED',updated_at=? WHERE id=? AND owner_uid=? AND state!='ARCHIVED'
```


Query 42 — apps/api/src/index.ts:181

```sql
SELECT 1 FROM properties WHERE id=? AND owner_uid=? AND state IN ('DRAFT','REJECTED')
```


Query 43 — apps/api/src/index.ts:183

```sql
SELECT id FROM property_images WHERE property_id=? AND owner_uid=? AND status!='DELETED'
```


Query 44 — apps/api/src/index.ts:185

```sql
UPDATE property_images SET sort_order=?,updated_at=? WHERE id=? AND property_id=? AND owner_uid=?
```


Query 45 — apps/api/src/index.ts:189

```sql
SELECT state,property_type FROM properties WHERE id=? AND owner_uid=?
```


Query 46 — apps/api/src/index.ts:189

```sql
SELECT COUNT(*) total FROM property_images WHERE property_id=? AND status!='DELETED'
```


Query 47 — apps/api/src/index.ts:189

```sql
SELECT value_json FROM settings WHERE key='max_property_images'
```


Query 48 — apps/api/src/index.ts:189

```sql
INSERT INTO property_images(id,property_id,owner_uid,staging_key,sort_order,content_type,bytes,width,height,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,'STAGED',?,?)
```


Query 49 — apps/api/src/index.ts:189

```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)
```


Query 50 — apps/api/src/index.ts:189

```sql
UPDATE property_images SET category=? WHERE id=?
```


Query 51 — apps/api/src/index.ts:191

```sql
SELECT 1 FROM users WHERE role='ADMIN'
```


Query 52 — apps/api/src/index.ts:191

```sql
UPDATE users SET role='ADMIN',updated_at=? WHERE firebase_uid=?
```


Query 53 — apps/api/src/index.ts:193

```sql
SELECT COUNT(*) value FROM properties WHERE state='PENDING_REVIEW'
```


Query 54 — apps/api/src/index.ts:193

```sql
SELECT COUNT(*) value FROM properties WHERE state='APPROVED'
```


Query 55 — apps/api/src/index.ts:193

```sql
SELECT COUNT(*) value FROM users
```


Query 56 — apps/api/src/index.ts:193

```sql
SELECT COUNT(*) value FROM payments WHERE status='CAPTURED'
```


Query 57 — apps/api/src/index.ts:194

```sql
SELECT p.id,p.title,p.locality,p.property_type,p.purpose,p.price_minor,p.created_at,u.display_name owner_name,u.email owner_email FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.state='PENDING_REVIEW' ORDER BY p.created_at LIMIT 100
```


Query 58 — apps/api/src/index.ts:195

```sql
SELECT state,owner_uid FROM properties WHERE id=?
```


Query 59 — apps/api/src/index.ts:195

```sql
SELECT 1 FROM account_deletions WHERE user_uid=?
```


Query 60 — apps/api/src/index.ts:195

```sql
UPDATE properties SET state='REJECTED',rejection_reason=?,updated_at=? WHERE id=? AND state='PENDING_REVIEW'
```


Query 61 — apps/api/src/index.ts:195

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PROPERTY_REJECTED','property',?,?,?)
```


Query 62 — apps/api/src/index.ts:196

```sql
SELECT id,staging_key,content_type FROM property_images WHERE property_id=? AND status='STAGED'
```


Query 63 — apps/api/src/index.ts:196

```sql
UPDATE property_images SET public_key=?,status='PUBLISHED',updated_at=? WHERE id=?
```


Query 64 — apps/api/src/index.ts:196

```sql
UPDATE property_images SET public_key=?,status='PUBLISHED',updated_at=? WHERE id=?
```


Query 65 — apps/api/src/index.ts:197

```sql
UPDATE properties SET state='APPROVED',approved_at=?,published_revision=revision,rejection_reason=NULL,updated_at=? WHERE id=? AND state='PENDING_REVIEW'
```


Query 66 — apps/api/src/index.ts:197

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'PROPERTY_APPROVED','property',?,?)
```


Query 67 — apps/api/src/index.ts:200

```sql
SELECT 1 FROM account_deletions WHERE user_uid=?
```


Query 68 — apps/api/src/index.ts:203

```sql
UPDATE users SET status='BLOCKED',sessions_valid_after=?,updated_at=? WHERE firebase_uid=? AND role!='ADMIN'
```


Query 69 — apps/api/src/index.ts:203

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'USER_BLOCKED','user',?,?)
```


Query 70 — apps/api/src/index.ts:204

```sql
UPDATE users SET status='ACTIVE',updated_at=? WHERE firebase_uid=?
```


Query 71 — apps/api/src/index.ts:204

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'USER_UNBLOCKED','user',?,?)
```


Query 72 — apps/api/src/index.ts:205

```sql
UPDATE users SET role=?,updated_at=? WHERE firebase_uid=? AND role!=\'ADMIN\'
```


Query 73 — apps/api/src/index.ts:205

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'USER_ROLE_CHANGED','user',?,?,?)
```


Query 74 — apps/api/src/index.ts:206

```sql
INSERT INTO plans(id,name,description,price_minor,currency,listing_allowance,duration_days,active,created_at,updated_at) VALUES(?,?,?,?,'INR',?,?,1,?,?)
```


Query 75 — apps/api/src/index.ts:207

```sql
INSERT INTO settings(key,value_json,updated_by_uid,updated_at) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_by_uid=excluded.updated_by_uid,updated_at=excluded.updated_at
```


Query 76 — apps/api/src/index.ts:207

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'SETTING_CHANGED','setting',?,?)
```


Query 77 — apps/api/src/index.ts:209

```sql
SELECT * FROM plans WHERE id=? AND archived_at IS NULL AND active=1 AND price_minor>0 AND access_mode IN ('PROPERTY_CREDITS','LISTING_ALLOWANCE')
```


Query 78 — apps/api/src/index.ts:209

```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,purchased_name,purchased_mode,purchased_days,purchased_limit) VALUES(?,?,?,?,?,'INR','CREATED',?,?,?,?,?,?,?)
```


Query 79 — apps/api/src/index.ts:210

```sql
SELECT id FROM payments WHERE provider='RAZORPAY' AND razorpay_order_id=? AND user_uid=?
```


Query 80 — apps/api/src/index.ts:214

```sql
SELECT processing_status FROM payment_events WHERE event_id=?
```


Query 81 — apps/api/src/index.ts:214

```sql
INSERT INTO payment_events(event_id,event_type,payload_sha256,processing_status,received_at) VALUES(?,?,?,'RECEIVED',?)
```


Query 82 — apps/api/src/index.ts:214

```sql
UPDATE payment_events SET processing_status='IGNORED',processed_at=? WHERE event_id=?
```


Query 83 — apps/api/src/index.ts:215

```sql
UPDATE payment_events SET processing_status='FAILED',error_redacted='missing entity',processed_at=? WHERE event_id=?
```


Query 84 — apps/api/src/index.ts:215

```sql
SELECT p.*,pl.listing_allowance,pl.duration_days FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE p.razorpay_payment_id=?
```


Query 85 — apps/api/src/index.ts:215

```sql
SELECT p.*,pl.listing_allowance,pl.duration_days FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE p.razorpay_order_id=?
```


Query 86 — apps/api/src/index.ts:215

```sql
UPDATE payment_events SET processing_status='FAILED',error_redacted='order validation failed',processed_at=? WHERE event_id=?
```


Query 87 — apps/api/src/index.ts:217

```sql
UPDATE payment_events SET payment_id=?,processing_status='IGNORED',error_redacted='access explicitly revoked',processed_at=? WHERE event_id=?
```


Query 88 — apps/api/src/index.ts:224

```sql
UPDATE payments SET razorpay_payment_id=?,status='CAPTURED',updated_at=? WHERE id=? AND access_revoked_at IS NULL AND status NOT IN ('CAPTURED','REFUNDED')
```


Query 89 — apps/api/src/index.ts:225

```sql
INSERT OR IGNORE INTO subscriptions(id,user_uid,plan_id,payment_id,allowance_total,starts_at,expires_at,status,created_at,updated_at) SELECT ?,?,?,?,?,?,?,'ACTIVE',?,? WHERE EXISTS (SELECT 1 FROM payments WHERE id=? AND status='CAPTURED' AND access_revoked_at IS NULL)
```


Query 90 — apps/api/src/index.ts:226

```sql
UPDATE subscriptions SET purchased_name=COALESCE(purchased_name,?),purchased_mode=COALESCE(purchased_mode,?) WHERE payment_id=?
```


Query 91 — apps/api/src/index.ts:227

```sql
INSERT OR IGNORE INTO credit_lots(id,user_uid,payment_id,source,total,remaining,expires_at,created_at)
        SELECT 'purchase-'||s.payment_id,s.user_uid,s.payment_id,'PURCHASE',s.allowance_total,s.allowance_total,s.expires_at,? FROM subscriptions s JOIN payments p ON p.id=s.payment_id WHERE s.payment_id=? AND s.purchased_mode='PROPERTY_CREDITS' AND s.status='ACTIVE' AND p.access_revoked_at IS NULL
```


Query 92 — apps/api/src/index.ts:230

```sql
UPDATE payment_events SET payment_id=?,processing_status='PROCESSED',processed_at=? WHERE event_id=?
```


Query 93 — apps/api/src/index.ts:235

```sql
UPDATE payments SET status='FAILED',updated_at=? WHERE id=? AND status IN ('CREATED','AUTHORIZED')
```


Query 94 — apps/api/src/index.ts:236

```sql
UPDATE payment_events SET payment_id=?,processing_status='PROCESSED',processed_at=? WHERE event_id=?
```


Query 95 — apps/api/src/index.ts:241

```sql
UPDATE payments SET status='REFUNDED',updated_at=? WHERE id=? AND ?=1
```


Query 96 — apps/api/src/index.ts:242

```sql
UPDATE credit_lots SET revoked_at=? WHERE payment_id=? AND ?=1
```


Query 97 — apps/api/src/index.ts:243

```sql
UPDATE subscriptions SET status='REFUNDED',updated_at=? WHERE payment_id=? AND ?=1
```


Query 98 — apps/api/src/index.ts:244

```sql
UPDATE payment_events SET payment_id=?,processing_status='PROCESSED',processed_at=? WHERE event_id=?
```


Query 99 — apps/api/src/index.ts:251

```sql
SELECT * FROM payments WHERE user_uid=? AND (provider_order_id=? OR (provider='RAZORPAY' AND razorpay_order_id=?))
```


Query 100 — apps/api/src/index.ts:254

```sql
SELECT p.status,p.purchased_mode,p.provider,s.expires_at,s.status subscription_status FROM payments p LEFT JOIN subscriptions s ON s.payment_id=p.id WHERE p.id=?
```


Query 101 — apps/api/src/index.ts:264

```sql
INSERT INTO contact_messages(id,name,email,phone,topic,message,user_uid,status,ip_hash,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'NEW',?,?,?)
```


Query 102 — apps/api/src/index.ts:270

```sql
SELECT i.*,p.state,p.owner_uid property_owner FROM property_images i JOIN properties p ON p.id=i.property_id WHERE i.public_key=? AND i.status='PUBLISHED' AND p.state='APPROVED'
```


Query 103 — apps/api/src/index.ts:279

```sql
SELECT data FROM property_image_data WHERE image_id=?
```


Query 104 — apps/api/src/index.ts:290

```sql
UPDATE subscriptions SET status='EXPIRED',updated_at=? WHERE status='ACTIVE' AND expires_at<=?
```


Query 105 — apps/api/src/index.ts:290

```sql
DELETE FROM audit_logs WHERE created_at < datetime('now','-730 days')
```


### apps/api/src/management.ts


Query 106 — apps/api/src/management.ts:13

```sql
SELECT 1 FROM account_deletions WHERE user_uid=?
```


Query 107 — apps/api/src/management.ts:19

```sql
SELECT role FROM users WHERE firebase_uid=?
```


Query 108 — apps/api/src/management.ts:24

```sql
SELECT state FROM account_deletions WHERE user_uid=?
```


Query 109 — apps/api/src/management.ts:28

```sql
INSERT OR IGNORE INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES(?,?,?,?)
```


Query 110 — apps/api/src/management.ts:30

```sql
UPDATE account_deletions SET state='COMPLETE',completed_by_uid=?,completed_at=? WHERE user_uid=? AND state='PENDING'
```


Query 111 — apps/api/src/management.ts:38

```sql
SELECT role FROM users WHERE firebase_uid=?
```


Query 112 — apps/api/src/management.ts:42

```sql
INSERT OR IGNORE INTO credit_adjustments(id,user_uid,actor_uid,delta,reason,created_at) VALUES(?,?,?,?,?,?)
```


Query 113 — apps/api/src/management.ts:44

```sql
SELECT user_uid,actor_uid,delta,reason FROM credit_adjustments WHERE id=?
```


Query 114 — apps/api/src/management.ts:46

```sql
SELECT COALESCE(SUM(remaining),0) n FROM credit_lots WHERE user_uid=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)
```


Query 115 — apps/api/src/management.ts:57

```sql
SELECT g.*,COALESCE(g.last_unlocked_at,g.created_at) unlocked_at,u.display_name user_name,u.email user_email,u.phone user_phone,u.role user_role,
 p.title,p.slug,p.locality,p.property_type,p.price_minor,p.state property_state,p.free_preview,p.credit_cost,p.owner_uid,
 ou.display_name owner_name FROM property_unlocks g JOIN users u ON u.firebase_uid=g.user_uid JOIN properties p ON p.id=g.property_id JOIN users ou ON ou.firebase_uid=p.owner_uid
 WHERE ${where} ORDER BY COALESCE(g.last_unlocked_at,g.created_at) DESC,g.user_uid,g.property_id LIMIT ? OFFSET ?
```


Query 116 — apps/api/src/management.ts:61

```sql
SELECT COUNT(*) n FROM property_unlocks g JOIN users u ON u.firebase_uid=g.user_uid JOIN properties p ON p.id=g.property_id WHERE ${where}
```


Query 117 — apps/api/src/management.ts:68

```sql
SELECT g.unlock_version,g.locked_at,p.owner_uid,u.role FROM property_unlocks g JOIN properties p ON p.id=g.property_id JOIN users u ON u.firebase_uid=g.user_uid WHERE g.user_uid=? AND g.property_id=?
```


Query 118 — apps/api/src/management.ts:72

```sql
UPDATE property_unlocks SET locked_at=?,locked_by_uid=? WHERE user_uid=? AND property_id=? AND unlock_version=? AND locked_at IS NULL
```


Query 119 — apps/api/src/management.ts:73

```sql
SELECT locked_at FROM property_unlocks WHERE user_uid=? AND property_id=?
```


Query 120 — apps/api/src/management.ts:82

```sql
SELECT unlock_version,locked_at,unlocked_by_uid FROM property_unlocks WHERE user_uid=? AND property_id=?
```


Query 121 — apps/api/src/management.ts:86

```sql
UPDATE property_unlocks SET locked_at=NULL,locked_by_uid=NULL,unlocked_by_uid=?,unlock_version=unlock_version+1,last_unlocked_at=? WHERE user_uid=? AND property_id=? AND unlock_version=? AND locked_at IS NOT NULL
```


Query 122 — apps/api/src/management.ts:91

```sql
SELECT key,value_json FROM settings WHERE key IN ('owner_free_quota','max_property_images','customer_free_unlocks')
```


Query 123 — apps/api/src/management.ts:95

```sql
SELECT p.*,u.display_name owner_name,u.email owner_email,u.phone owner_phone,(SELECT COUNT(*) FROM property_images i WHERE i.property_id=p.id AND i.status!='DELETED') photo_count FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE (?='' OR p.state=?) AND (?='' OR instr(lower(p.title||' '||p.locality||' '||u.email),lower(?))>0) ORDER BY p.updated_at DESC LIMIT 200
```


Query 124 — apps/api/src/management.ts:98

```sql
SELECT firebase_uid,email,display_name,phone,role,status,listing_restricted,created_at,EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=u.firebase_uid AND d.state='PENDING') deletion_pending,COALESCE((SELECT SUM(remaining) FROM credit_lots l WHERE l.user_uid=u.firebase_uid AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0) available_credits,(SELECT COUNT(*) FROM properties p WHERE p.owner_uid=u.firebase_uid AND p.state='APPROVED') approved_listing_count,(SELECT COUNT(*) FROM properties p WHERE p.owner_uid=u.firebase_uid AND p.state!='ARCHIVED') listing_count FROM users u WHERE NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=u.firebase_uid AND d.state='COMPLETE') ORDER BY created_at DESC LIMIT 200
```


Query 125 — apps/api/src/management.ts:99

```sql
SELECT p.id,p.amount_minor,p.status,p.provider,p.refunded_minor,p.razorpay_order_id,p.razorpay_payment_id,COALESCE(p.provider_order_id,p.razorpay_order_id) provider_order_id,COALESCE(p.provider_payment_id,p.razorpay_payment_id) provider_payment_id,p.created_at,u.email,COALESCE(p.purchased_name,pl.name) plan_name FROM payments p JOIN users u ON u.firebase_uid=p.user_uid JOIN plans pl ON pl.id=p.plan_id ORDER BY p.created_at DESC LIMIT 200
```


Query 126 — apps/api/src/management.ts:100

```sql
SELECT s.id,s.starts_at,s.expires_at,s.status,u.email,p.name plan_name FROM subscriptions s JOIN users u ON u.firebase_uid=s.user_uid JOIN plans p ON p.id=s.plan_id ORDER BY s.created_at DESC LIMIT 200
```


Query 127 — apps/api/src/management.ts:101

```sql
SELECT a.id,a.action,a.target_type,a.target_id,a.created_at,u.email actor_email FROM audit_logs a LEFT JOIN users u ON u.firebase_uid=a.actor_uid ORDER BY a.created_at DESC LIMIT 100
```


Query 128 — apps/api/src/management.ts:102

```sql
SELECT key,value_json FROM settings WHERE key NOT IN ('free_owner_contact_limit','intro_validity_days','customer_free_unlocks')
```


Query 129 — apps/api/src/management.ts:107

```sql
INSERT INTO settings(key,value_json,updated_by_uid,updated_at) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_by_uid=excluded.updated_by_uid,updated_at=excluded.updated_at
```


Query 130 — apps/api/src/management.ts:107

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'SETTINGS_UPDATED','settings','marketplace',?,?)
```


Query 131 — apps/api/src/management.ts:109

```sql
SELECT id,name,description,price_minor,duration_days,active,access_mode,listing_allowance,credit_limit,(SELECT COUNT(*) FROM payments WHERE plan_id=plans.id) purchases FROM plans WHERE archived_at IS NULL AND access_mode IN ('LISTING_ALLOWANCE','PROPERTY_CREDITS') ORDER BY access_mode,price_minor
```


Query 132 — apps/api/src/management.ts:112

```sql
SELECT access_mode FROM plans WHERE id=? AND archived_at IS NULL
```


Query 133 — apps/api/src/management.ts:116

```sql
UPDATE plans SET name=?,description=?,price_minor=?,duration_days=?,active=?,listing_allowance=CASE WHEN access_mode=\'LISTING_ALLOWANCE\' AND ? IS NOT NULL THEN ? ELSE listing_allowance END,credit_limit=COALESCE(?,credit_limit),updated_at=? WHERE id=?
```


Query 134 — apps/api/src/management.ts:116

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'PLAN_UPDATED','plan',?,?)
```


Query 135 — apps/api/src/management.ts:119

```sql
SELECT state,owner_uid FROM properties WHERE id=?
```


Query 136 — apps/api/src/management.ts:120

```sql
SELECT 1 FROM account_deletions WHERE user_uid=?
```


Query 137 — apps/api/src/management.ts:123

```sql
UPDATE properties SET state=?,rejection_reason=?,updated_at=? WHERE id=?
```


Query 138 — apps/api/src/management.ts:123

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,?,?,?,?,?)
```


Query 139 — apps/api/src/management.ts:127

```sql
SELECT p.*,u.phone owner_phone,u.email owner_email,u.display_name owner_name FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND (p.owner_uid=? OR ?=1)
```


Query 140 — apps/api/src/management.ts:128

```sql
SELECT id,status,content_type,width,height,category,free_visible FROM property_images WHERE property_id=? AND status!='DELETED' ORDER BY sort_order,id
```


Query 141 — apps/api/src/management.ts:131

```sql
SELECT d.data,i.content_type,i.staging_key,i.public_key FROM property_images i JOIN properties p ON p.id=i.property_id LEFT JOIN property_image_data d ON d.image_id=i.id WHERE i.id=? AND i.status!='DELETED' AND (p.owner_uid=? OR ?=1)
```


Query 142 — apps/api/src/management.ts:136

```sql
SELECT id FROM properties WHERE id=? AND owner_uid=? AND state IN ('DRAFT','REJECTED')
```


Query 143 — apps/api/src/management.ts:137

```sql
DELETE FROM property_image_data WHERE image_id IN (SELECT id FROM property_images WHERE id=? AND property_id=?)
```


Query 144 — apps/api/src/management.ts:137

```sql
UPDATE property_images SET status='DELETED',updated_at=? WHERE id=? AND property_id=?
```


Query 145 — apps/api/src/management.ts:139

```sql
SELECT e.*,p.title,p.slug,cu.display_name customer_name,ou.display_name owner_name FROM enquiries e JOIN properties p ON p.id=e.property_id JOIN users cu ON cu.firebase_uid=e.customer_uid JOIN users ou ON ou.firebase_uid=e.owner_uid WHERE e.customer_uid=? OR e.owner_uid=? ORDER BY e.updated_at DESC LIMIT 100
```


Query 146 — apps/api/src/management.ts:140

```sql
UPDATE enquiries SET status=?,updated_at=? WHERE id=? AND owner_uid=?
```


Query 147 — apps/api/src/management.ts:141

```sql
SELECT p.id,p.title,p.slug,p.locality,p.property_type,p.price_minor,g.created_at FROM property_unlocks g JOIN properties p ON p.id=g.property_id WHERE g.user_uid=? AND g.locked_at IS NULL AND p.state='APPROVED' ORDER BY g.created_at DESC
```


Query 148 — apps/api/src/management.ts:142

```sql
SELECT id,name,email,phone,topic,message,status,created_at FROM contact_messages ORDER BY status=\'HANDLED\',created_at DESC LIMIT 200
```


Query 149 — apps/api/src/management.ts:143

```sql
UPDATE contact_messages SET status=?,updated_at=? WHERE id=?
```


Query 150 — apps/api/src/management.ts:143

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'CONTACT_MESSAGE_UPDATED','contact_message',?,?)
```


Query 151 — apps/api/src/management.ts:155

```sql
INSERT INTO plans(id,name,description,price_minor,currency,listing_allowance,duration_days,active,created_at,updated_at,access_mode,credit_limit) VALUES(?,?,?,?,'INR',?,?,?,?,?,?,?)
```


Query 152 — apps/api/src/management.ts:156

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PLAN_CREATED','plan',?,?,?)
```


Query 153 — apps/api/src/management.ts:163

```sql
SELECT access_mode,(SELECT COUNT(*) FROM payments WHERE plan_id=plans.id)+(SELECT COUNT(*) FROM subscriptions WHERE plan_id=plans.id) uses FROM plans WHERE id=?
```


Query 154 — apps/api/src/management.ts:169

```sql
DELETE FROM plans WHERE id=?
```


Query 155 — apps/api/src/management.ts:170

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'PLAN_DELETED','plan',?,?)
```


Query 156 — apps/api/src/management.ts:179

```sql
SELECT state FROM properties WHERE id=?
```


Query 157 — apps/api/src/management.ts:186

```sql
UPDATE properties SET free_preview=?,updated_at=updated_at WHERE id=?
```


Query 158 — apps/api/src/management.ts:187

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,?,\'property\',?,?)
```


Query 159 — apps/api/src/management.ts:196

```sql
SELECT 1 FROM properties WHERE id=?
```


Query 160 — apps/api/src/management.ts:197

```sql
UPDATE properties SET credit_cost=? WHERE id=?
```


Query 161 — apps/api/src/management.ts:197

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PROPERTY_CREDIT_COST_UPDATED','property',?,?,?)
```


Query 162 — apps/api/src/management.ts:206

```sql
UPDATE users SET listing_restricted=?,updated_at=? WHERE firebase_uid=? AND role!='ADMIN'
```


Query 163 — apps/api/src/management.ts:208

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,?,\'user\',?,?)
```


Query 164 — apps/api/src/management.ts:215

```sql
SELECT title,owner_uid,state FROM properties WHERE id=?
```


Query 165 — apps/api/src/management.ts:217

```sql
SELECT staging_key,public_key FROM property_images WHERE property_id=?
```


Query 166 — apps/api/src/management.ts:220

```sql
DELETE FROM enquiries WHERE property_id=?
```


Query 167 — apps/api/src/management.ts:221

```sql
DELETE FROM property_image_data WHERE image_id IN (SELECT id FROM property_images WHERE property_id=?)
```


Query 168 — apps/api/src/management.ts:222

```sql
DELETE FROM property_images WHERE property_id=?
```


Query 169 — apps/api/src/management.ts:223

```sql
DELETE FROM favourites WHERE property_id=?
```


Query 170 — apps/api/src/management.ts:224

```sql
DELETE FROM property_access_grants WHERE property_id=?
```


Query 171 — apps/api/src/management.ts:225

```sql
DELETE FROM properties WHERE id=?
```


Query 172 — apps/api/src/management.ts:226

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'LISTING_DELETED','property',?,?,?)
```


Query 173 — apps/api/src/management.ts:236

```sql
UPDATE property_images SET free_visible=?,updated_at=? WHERE id=? AND property_id=? AND status!='DELETED'
```


Query 174 — apps/api/src/management.ts:239

```sql
INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PHOTO_VISIBILITY_CHANGED','image',?,?,?)
```


Query 175 — apps/api/src/management.ts:246

```sql
SELECT property_type FROM properties WHERE id=? AND owner_uid=?
```


Query 176 — apps/api/src/management.ts:248

```sql
UPDATE property_images SET category=?,updated_at=? WHERE id=? AND property_id=? AND owner_uid=? AND status!='DELETED' AND EXISTS(SELECT 1 FROM properties WHERE id=? AND state IN ('DRAFT','REJECTED'))
```


### apps/api/src/lib/access.ts


Query 177 — apps/api/src/lib/access.ts:6

```sql
SELECT value_json FROM settings WHERE key=?
```


Query 178 — apps/api/src/lib/access.ts:9

```sql
SELECT owner_uid,free_preview,credit_cost FROM properties WHERE id=? AND state='APPROVED'
```


Query 179 — apps/api/src/lib/access.ts:12

```sql
SELECT property_id,locked_at,unlock_version FROM property_unlocks WHERE user_uid=?
```


Query 180 — apps/api/src/lib/access.ts:19

```sql
SELECT l.*,p.purchased_name name FROM credit_lots l LEFT JOIN payments p ON p.id=l.payment_id WHERE l.user_uid=? AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>?) ORDER BY l.expires_at
```


Query 181 — apps/api/src/lib/access.ts:20

```sql
SELECT COUNT(*) n FROM property_unlocks WHERE user_uid=? AND locked_at IS NULL
```


Query 182 — apps/api/src/lib/access.ts:27

```sql
UPDATE property_unlocks SET locked_at=NULL,locked_by_uid=NULL,unlocked_by_uid=NULL,unlock_version=unlock_version+1,last_unlocked_at=?,
 credits_spent=credits_spent+(SELECT CASE WHEN free_preview=1 THEN 0 ELSE credit_cost END FROM properties WHERE id=?)
 WHERE user_uid=? AND property_id=? AND locked_at IS NOT NULL
 AND EXISTS(SELECT 1 FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND p.state='APPROVED' AND u.status='ACTIVE' AND length(u.phone)>0)
```


Query 183 — apps/api/src/lib/access.ts:32

```sql
INSERT OR IGNORE INTO property_unlocks(user_uid,property_id,credits_spent,created_at)
 SELECT ?,p.id,CASE WHEN p.free_preview=1 THEN 0 ELSE p.credit_cost END,? FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND p.state='APPROVED' AND u.status='ACTIVE' AND length(u.phone)>0
```


Query 184 — apps/api/src/lib/access.ts:35

```sql
SELECT e.credits_spent FROM property_unlock_events e JOIN property_unlocks g ON g.user_uid=e.user_uid AND g.property_id=e.property_id AND g.unlock_version=e.unlock_version WHERE g.user_uid=? AND g.property_id=?
```


Query 185 — apps/api/src/lib/access.ts:41

```sql
SELECT COUNT(*) n FROM property_images WHERE property_id=? AND status='PUBLISHED'
 AND (sort_order<? OR (sort_order=? AND id<?))
```


Query 186 — apps/api/src/lib/access.ts:54

```sql
SELECT COUNT(*) n FROM property_images WHERE property_id=? AND status='PUBLISHED'
    AND (sort_order<? OR (sort_order=? AND id<?))
```


### apps/api/src/lib/cashfree.ts


Query 187 — apps/api/src/lib/cashfree.ts:34

```sql
UPDATE payments SET refunded_minor=MIN(amount_minor,(SELECT COALESCE(SUM(r.amount_minor),0) FROM cashfree_refunds r WHERE r.payment_id=payments.id AND r.cf_payment_id=payments.provider_payment_id)),updated_at=? WHERE id=?
```


Query 188 — apps/api/src/lib/cashfree.ts:35

```sql
UPDATE payments SET status='REFUNDED' WHERE id=? AND provider_payment_id IS NOT NULL AND refunded_minor>=amount_minor
```


Query 189 — apps/api/src/lib/cashfree.ts:36

```sql
UPDATE subscriptions SET status='REFUNDED',updated_at=? WHERE payment_id=? AND EXISTS(SELECT 1 FROM payments WHERE id=? AND status='REFUNDED')
```


Query 190 — apps/api/src/lib/cashfree.ts:37

```sql
UPDATE credit_lots SET revoked_at=COALESCE(revoked_at,?) WHERE payment_id=? AND EXISTS(SELECT 1 FROM payments WHERE id=? AND status='REFUNDED')
```


Query 191 — apps/api/src/lib/cashfree.ts:45

```sql
UPDATE payments SET provider_payment_id=?,status='CAPTURED',updated_at=? WHERE id=? AND provider='CASHFREE' AND status NOT IN ('CAPTURED','REFUNDED') AND access_revoked_at IS NULL
```


Query 192 — apps/api/src/lib/cashfree.ts:47

```sql
INSERT OR IGNORE INTO subscriptions(id,user_uid,plan_id,payment_id,allowance_total,starts_at,expires_at,status,created_at,updated_at,purchased_name,purchased_mode)
      SELECT ?,p.user_uid,p.plan_id,p.id,p.purchased_limit,?,?,'ACTIVE',?,?,p.purchased_name,p.purchased_mode FROM payments p JOIN users u ON u.firebase_uid=p.user_uid
      WHERE p.id=? AND p.status='CAPTURED' AND p.provider_payment_id=? AND p.access_revoked_at IS NULL AND u.status='ACTIVE'
      AND NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=p.user_uid)
```


Query 193 — apps/api/src/lib/cashfree.ts:52

```sql
INSERT OR IGNORE INTO credit_lots(id,user_uid,payment_id,source,total,remaining,expires_at,created_at)
      SELECT 'purchase-'||p.id,p.user_uid,p.id,'PURCHASE',s.allowance_total,s.allowance_total,s.expires_at,? FROM payments p JOIN subscriptions s ON s.payment_id=p.id
      WHERE p.id=? AND p.status='CAPTURED' AND p.access_revoked_at IS NULL AND s.status='ACTIVE' AND s.purchased_mode='PROPERTY_CREDITS'
```


Query 194 — apps/api/src/lib/cashfree.ts:63

```sql
SELECT * FROM plans WHERE id=? AND archived_at IS NULL AND active=1 AND price_minor>0 AND access_mode IN ('PROPERTY_CREDITS','LISTING_ALLOWANCE')
```


Query 195 — apps/api/src/lib/cashfree.ts:66

```sql
SELECT value_json FROM settings WHERE key='owner_listing_limit_enabled'
```


Query 196 — apps/api/src/lib/cashfree.ts:69

```sql
SELECT firebase_uid,email,display_name,phone FROM users WHERE firebase_uid=? AND status='ACTIVE'
```


Query 197 — apps/api/src/lib/cashfree.ts:76

```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,purchased_name,purchased_mode,purchased_days,purchased_limit,provider,provider_order_id,cashfree_mode)
    VALUES(?,?,?,?,?,'INR','CREATED',?,?,?,?,?,?,?,'CASHFREE',?,?)
```


Query 198 — apps/api/src/lib/cashfree.ts:98

```sql
UPDATE payments SET provider_checked_at=? WHERE id=? AND (provider_checked_at IS NULL OR provider_checked_at<?)
```


Query 199 — apps/api/src/lib/cashfree.ts:108

```sql
UPDATE payments SET status='FAILED',updated_at=? WHERE id=? AND status IN ('CREATED','AUTHORIZED')
```


Query 200 — apps/api/src/lib/cashfree.ts:122

```sql
SELECT * FROM payments WHERE provider='CASHFREE' AND provider_order_id=?
```


Query 201 — apps/api/src/lib/cashfree.ts:125

```sql
SELECT processing_status FROM payment_events WHERE event_id=?
```


Query 202 — apps/api/src/lib/cashfree.ts:127

```sql
INSERT OR IGNORE INTO payment_events(event_id,event_type,payment_id,payload_sha256,processing_status,received_at) VALUES(?,?,?,?,'RECEIVED',?)
```


Query 203 — apps/api/src/lib/cashfree.ts:134

```sql
SELECT payment_id,cf_payment_id,amount_minor FROM cashfree_refunds WHERE cf_refund_id=?
```


Query 204 — apps/api/src/lib/cashfree.ts:137

```sql
INSERT OR IGNORE INTO cashfree_refunds(cf_refund_id,payment_id,cf_payment_id,amount_minor,created_at) VALUES(?,?,?,?,?)
```


Query 205 — apps/api/src/lib/cashfree.ts:142

```sql
UPDATE payment_events SET processing_status='IGNORED',processed_at=? WHERE event_id=?
```


Query 206 — apps/api/src/lib/cashfree.ts:144

```sql
UPDATE payment_events SET processing_status='PROCESSED',processed_at=? WHERE event_id=?
```


### apps/api/src/lib/db.ts


Query 207 — apps/api/src/lib/db.ts:4

```sql
SELECT value_json FROM settings WHERE key='district'
```


### apps/api/src/lib/security.ts


Query 208 — apps/api/src/lib/security.ts:15

```sql
SELECT 1 FROM account_deletions WHERE user_uid=?
```


Query 209 — apps/api/src/lib/security.ts:18

```sql
SELECT firebase_uid,email,display_name,role,status,sessions_valid_after FROM users WHERE firebase_uid=?
```


Query 210 — apps/api/src/lib/security.ts:21

```sql
INSERT OR IGNORE INTO users(firebase_uid,email,display_name,role,status,created_at,updated_at) VALUES(?,?,?,'CUSTOMER','ACTIVE',?,?)
```


Query 211 — apps/api/src/lib/security.ts:22

```sql
SELECT firebase_uid,email,display_name,role,status,sessions_valid_after FROM users WHERE firebase_uid=?
```


### apps/api/test/cashfree.test.ts


Query 212 — apps/api/test/cashfree.test.ts:16

```sql
SELECT * FROM users WHERE firebase_uid=?
```


Query 213 — apps/api/test/cashfree.test.ts:62

```sql
INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,1,?,?,'Villupuram','Private address 12',?,?,?,?)
```


Query 214 — apps/api/test/cashfree.test.ts:66

```sql
INSERT INTO property_images(id,property_id,owner_uid,staging_key,public_key,sort_order,content_type,bytes,status,created_at,updated_at) VALUES(?,?,'owner',?,?,?,'image/jpeg',100,?,?,?)
```


Query 215 — apps/api/test/cashfree.test.ts:75

```sql
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566',?,'ACTIVE',?,?)
```


Query 216 — apps/api/test/cashfree.test.ts:107

```sql
UPDATE credit_lots SET total=0,remaining=0 WHERE user_uid='customer'
```


Query 217 — apps/api/test/cashfree.test.ts:120

```sql
SELECT * FROM payments WHERE provider_order_id=?
```


Query 218 — apps/api/test/cashfree.test.ts:131

```sql
SELECT SUM(remaining) n FROM credit_lots WHERE user_uid='customer' AND revoked_at IS NULL
```


Query 219 — apps/api/test/cashfree.test.ts:138

```sql
SELECT COUNT(*) n FROM payments
```


Query 220 — apps/api/test/cashfree.test.ts:157

```sql
UPDATE users SET phone=NULL WHERE firebase_uid='customer'
```


Query 221 — apps/api/test/cashfree.test.ts:169

```sql
SELECT COUNT(*) n FROM subscriptions
```


Query 222 — apps/api/test/cashfree.test.ts:175

```sql
SELECT * FROM subscriptions WHERE payment_id=?
```


Query 223 — apps/api/test/cashfree.test.ts:178

```sql
SELECT COUNT(*) n FROM credit_lots WHERE source='PURCHASE'
```


Query 224 — apps/api/test/cashfree.test.ts:179

```sql
UPDATE plans SET credit_limit=999,price_minor=1,duration_days=100 WHERE id='contact-1'
```


Query 225 — apps/api/test/cashfree.test.ts:194

```sql
SELECT COUNT(*) n FROM subscriptions
```


Query 226 — apps/api/test/cashfree.test.ts:214

```sql
SELECT COUNT(*) n FROM subscriptions WHERE status='ACTIVE'
```


Query 227 — apps/api/test/cashfree.test.ts:214

```sql
SELECT COUNT(*) n FROM property_unlocks
```


Query 228 — apps/api/test/cashfree.test.ts:219

```sql
SELECT COUNT(*) n FROM property_unlocks
```


Query 229 — apps/api/test/cashfree.test.ts:223

```sql
SELECT COUNT(*) n FROM subscriptions
```


Query 230 — apps/api/test/cashfree.test.ts:229

```sql
UPDATE payments SET access_revoked_at=? WHERE id=?
```


Query 231 — apps/api/test/cashfree.test.ts:230

```sql
INSERT INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES('customer','admin',?,'deleted@example.invalid')
```


Query 232 — apps/api/test/cashfree.test.ts:230

```sql
SELECT COUNT(*) n FROM subscriptions
```


### apps/api/test/land.test.ts


Query 233 — apps/api/test/land.test.ts:11

```sql
SELECT * FROM users WHERE firebase_uid=?
```


Query 234 — apps/api/test/land.test.ts:29

```sql
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566',?,'ACTIVE',?,?)
```


Query 235 — apps/api/test/land.test.ts:43

```sql
SELECT * FROM properties
```


Query 236 — apps/api/test/land.test.ts:43

```sql
SELECT * FROM property_images
```


Query 237 — apps/api/test/land.test.ts:43

```sql
SELECT * FROM credit_lots
```


Query 238 — apps/api/test/land.test.ts:44

```sql
SELECT * FROM properties
```


Query 239 — apps/api/test/land.test.ts:44

```sql
SELECT * FROM property_images
```


Query 240 — apps/api/test/land.test.ts:44

```sql
SELECT * FROM credit_lots
```


Query 241 — apps/api/test/land.test.ts:53

```sql
SELECT * FROM properties WHERE id=?
```


Query 242 — apps/api/test/land.test.ts:59

```sql
SELECT * FROM properties WHERE id=?
```


Query 243 — apps/api/test/land.test.ts:60

```sql
UPDATE properties SET land_type=NULL,road_access=NULL WHERE id=?
```


Query 244 — apps/api/test/land.test.ts:61

```sql
SELECT * FROM properties WHERE id=?
```


Query 245 — apps/api/test/land.test.ts:64

```sql
UPDATE properties SET free_preview=1 WHERE id=?
```


Query 246 — apps/api/test/land.test.ts:66

```sql
SELECT category FROM property_images WHERE property_id=?
```


Query 247 — apps/api/test/land.test.ts:66

```sql
SELECT free_preview FROM properties WHERE id=?
```


Query 248 — apps/api/test/land.test.ts:67

```sql
SELECT land_type,road_access FROM properties WHERE id=?
```


Query 249 — apps/api/test/land.test.ts:67

```sql
SELECT category FROM property_images WHERE property_id=?
```


Query 250 — apps/api/test/land.test.ts:77

```sql
SELECT land_type FROM properties WHERE id=?
```


Query 251 — apps/api/test/land.test.ts:80

```sql
SELECT COUNT(*) n FROM property_images WHERE property_id=? AND category=?
```


Query 252 — apps/api/test/land.test.ts:81

```sql
INSERT INTO property_images(id,property_id,owner_uid,staging_key,content_type,bytes,status,created_at,updated_at) SELECT 'extra',property_id,owner_uid,'unique-extra',content_type,bytes,status,created_at,updated_at FROM property_images WHERE property_id=? LIMIT 1
```


Query 253 — apps/api/test/land.test.ts:88

```sql
SELECT slug FROM properties WHERE id=?
```


Query 254 — apps/api/test/land.test.ts:88

```sql
SELECT COUNT(*) n FROM property_unlocks
```


### apps/api/test/marketplace.test.ts


Query 255 — apps/api/test/marketplace.test.ts:16

```sql
SELECT * FROM users WHERE firebase_uid=?
```


Query 256 — apps/api/test/marketplace.test.ts:62

```sql
INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,1,?,?,'Villupuram','Private address 12',?,?,?,?)
```


Query 257 — apps/api/test/marketplace.test.ts:66

```sql
INSERT INTO property_images(id,property_id,owner_uid,staging_key,public_key,sort_order,content_type,bytes,status,created_at,updated_at) VALUES(?,?,'owner',?,?,?,'image/jpeg',100,?,?,?)
```


Query 258 — apps/api/test/marketplace.test.ts:75

```sql
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566',?,'ACTIVE',?,?)
```


Query 259 — apps/api/test/marketplace.test.ts:109

```sql
INSERT INTO users(firebase_uid,email,display_name,created_at,updated_at) VALUES('old-owner','old@example.com','Existing owner',?,?)
```


Query 260 — apps/api/test/marketplace.test.ts:110

```sql
UPDATE settings SET value_json='2' WHERE key='customer_free_unlocks'
```


Query 261 — apps/api/test/marketplace.test.ts:111

```sql
INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at,free_preview) VALUES(?,'old-owner',?,?,'Preserved description','SALE','House',123456,1200,'Town','Villupuram','Private location','APPROVED',?,?,?,?)
```


Query 262 — apps/api/test/marketplace.test.ts:113

```sql
SELECT COUNT(*) n FROM properties
```


Query 263 — apps/api/test/marketplace.test.ts:114

```sql
SELECT COUNT(*) n FROM properties WHERE free_preview=1
```


Query 264 — apps/api/test/marketplace.test.ts:115

```sql
SELECT price_minor,description,private_address FROM properties WHERE id='p0'
```


Query 265 — apps/api/test/marketplace.test.ts:116

```sql
SELECT remaining FROM credit_lots WHERE user_uid='old-owner'
```


Query 266 — apps/api/test/marketplace.test.ts:132

```sql
SELECT COUNT(*) n FROM credit_adjustments
```


Query 267 — apps/api/test/marketplace.test.ts:138

```sql
SELECT actor_uid,target_id,details_json FROM audit_logs WHERE action='CREDITS_ADDED'
```


Query 268 — apps/api/test/marketplace.test.ts:140

```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='CREDITS_ADDED'
```


Query 269 — apps/api/test/marketplace.test.ts:149

```sql
INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('paid','customer','PURCHASE',3,3,?,?)
```


Query 270 — apps/api/test/marketplace.test.ts:150

```sql
INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('expired','customer','PURCHASE',100,100,'2000-01-01T00:00:00.000Z',?)
```


Query 271 — apps/api/test/marketplace.test.ts:153

```sql
SELECT total,remaining,expires_at FROM credit_lots WHERE id='paid'
```


Query 272 — apps/api/test/marketplace.test.ts:154

```sql
SELECT remaining FROM credit_lots WHERE id='expired'
```


Query 273 — apps/api/test/marketplace.test.ts:155

```sql
SELECT SUM(amount) n FROM credit_adjustment_spends
```


Query 274 — apps/api/test/marketplace.test.ts:159

```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='CREDITS_REMOVED'
```


Query 275 — apps/api/test/marketplace.test.ts:164

```sql
UPDATE properties SET credit_cost=2 WHERE id='b'
```


Query 276 — apps/api/test/marketplace.test.ts:167

```sql
SELECT MIN(remaining) n FROM credit_lots
```


Query 277 — apps/api/test/marketplace.test.ts:173

```sql
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566','CUSTOMER','ACTIVE',?,?)
```


Query 278 — apps/api/test/marketplace.test.ts:174

```sql
UPDATE credit_lots SET total=?,remaining=? WHERE user_uid='customer' AND source='INITIAL'
```


Query 279 — apps/api/test/marketplace.test.ts:226

```sql
SELECT COUNT(*) n FROM property_unlocks
```


Query 280 — apps/api/test/marketplace.test.ts:227

```sql
INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('extra','customer','PURCHASE',2,2,?,?)
```


Query 281 — apps/api/test/marketplace.test.ts:229

```sql
SELECT SUM(amount) n FROM property_credit_spends
```


Query 282 — apps/api/test/marketplace.test.ts:237

```sql
SELECT COUNT(*) n FROM property_unlocks
```


Query 283 — apps/api/test/marketplace.test.ts:238

```sql
SELECT SUM(amount) n FROM property_credit_spends
```


Query 284 — apps/api/test/marketplace.test.ts:241

```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)
```


Query 285 — apps/api/test/marketplace.test.ts:241

```sql
UPDATE property_images SET free_visible=0 WHERE id=?
```


Query 286 — apps/api/test/marketplace.test.ts:252

```sql
UPDATE properties SET owner_uid='customer' WHERE id='own'
```


Query 287 — apps/api/test/marketplace.test.ts:252

```sql
UPDATE users SET phone=NULL WHERE firebase_uid='owner'
```


Query 288 — apps/api/test/marketplace.test.ts:264

```sql
SELECT COUNT(*) n FROM credit_lots WHERE source='PURCHASE'
```


Query 289 — apps/api/test/marketplace.test.ts:265

```sql
SELECT * FROM credit_lots WHERE source='PURCHASE'
```


Query 290 — apps/api/test/marketplace.test.ts:269

```sql
UPDATE credit_lots SET expires_at='2000-01-01T00:00:00.000Z' WHERE source='PURCHASE'
```


Query 291 — apps/api/test/marketplace.test.ts:276

```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,purchased_name,purchased_mode,purchased_days,purchased_limit) VALUES('p','customer','contact-1','o',4900,'INR','CREATED','r',?,?,'Property credits','PROPERTY_CREDITS',1,2)
```


Query 292 — apps/api/test/marketplace.test.ts:283

```sql
UPDATE payments SET access_revoked_at=? WHERE id='p'
```


Query 293 — apps/api/test/marketplace.test.ts:304

```sql
UPDATE settings SET value_json='0' WHERE key='customer_free_unlocks'
```


Query 294 — apps/api/test/marketplace.test.ts:347

```sql
SELECT display_name,phone FROM users WHERE firebase_uid='customer'
```


Query 295 — apps/api/test/marketplace.test.ts:369

```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at) VALUES('pay1','customer','gold','order_1',19900,'INR','CREATED','r1',?,?)
```


Query 296 — apps/api/test/marketplace.test.ts:379

```sql
SELECT COUNT(*) total FROM subscriptions WHERE status='ACTIVE'
```


Query 297 — apps/api/test/marketplace.test.ts:387

```sql
SELECT COUNT(*) total FROM subscriptions
```


Query 298 — apps/api/test/marketplace.test.ts:393

```sql
SELECT status FROM payments WHERE id='pay1'
```


Query 299 — apps/api/test/marketplace.test.ts:397

```sql
UPDATE payments SET razorpay_payment_id='pay_ok' WHERE id='pay1'
```


Query 300 — apps/api/test/marketplace.test.ts:400

```sql
SELECT status FROM payments WHERE id='pay1'
```


Query 301 — apps/api/test/marketplace.test.ts:401

```sql
SELECT COUNT(*) total FROM subscriptions WHERE status='ACTIVE'
```


Query 302 — apps/api/test/marketplace.test.ts:408

```sql
INSERT INTO users(firebase_uid,email,display_name,role,status,created_at,updated_at) VALUES(?,?,?,'CUSTOMER','ACTIVE',?,?)
```


Query 303 — apps/api/test/marketplace.test.ts:469

```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at) VALUES('pay-g','customer','gold','order_g',19900,'INR','CAPTURED','rg',?,?)
```


Query 304 — apps/api/test/marketplace.test.ts:471

```sql
SELECT COUNT(*) total FROM audit_logs WHERE action IN ('PLAN_CREATED','PLAN_DELETED')
```


Query 305 — apps/api/test/marketplace.test.ts:497

```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES('gone-img',X'FFD8FFD9',?)
```


Query 306 — apps/api/test/marketplace.test.ts:498

```sql
INSERT INTO enquiries(id,property_id,customer_uid,owner_uid,message,status,created_at,updated_at) VALUES('enq-gone','gone','customer','owner','Is this still available please?','OPEN',?,?)
```


Query 307 — apps/api/test/marketplace.test.ts:504

```sql
SELECT COUNT(*) total FROM ${table} WHERE ${column}='gone'
```


Query 308 — apps/api/test/marketplace.test.ts:506

```sql
SELECT COUNT(*) total FROM property_image_data WHERE image_id='gone-img'
```


Query 309 — apps/api/test/marketplace.test.ts:507

```sql
SELECT details_json FROM audit_logs WHERE action='LISTING_DELETED' AND target_id='gone'
```


Query 310 — apps/api/test/marketplace.test.ts:517

```sql
INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,razorpay_payment_id,amount_minor,currency,status,receipt,created_at,updated_at) VALUES('pay-s','customer','silver','order_s','pay_rzp_s',9900,'INR','CAPTURED','rs',?,?)
```


Query 311 — apps/api/test/marketplace.test.ts:518

```sql
INSERT INTO subscriptions(id,user_uid,plan_id,payment_id,allowance_total,starts_at,expires_at,status,created_at,updated_at) VALUES('sub-s','customer','silver','pay-s',1,?,?,'ACTIVE',?,?)
```


Query 312 — apps/api/test/marketplace.test.ts:562

```sql
SELECT COUNT(*) n FROM payments
```


Query 313 — apps/api/test/marketplace.test.ts:570

```sql
SELECT COUNT(*) n FROM payments
```


Query 314 — apps/api/test/marketplace.test.ts:585

```sql
SELECT facing,open_sides FROM properties WHERE id=?
```


Query 315 — apps/api/test/marketplace.test.ts:593

```sql
UPDATE properties SET facing='NORTH', open_sides='FRONT,BACK,RIGHT' WHERE id='old'
```


Query 316 — apps/api/test/marketplace.test.ts:605

```sql
SELECT facing,open_sides FROM properties WHERE id=?
```


Query 317 — apps/api/test/marketplace.test.ts:607

```sql
SELECT facing,open_sides FROM properties WHERE id=?
```


Query 318 — apps/api/test/marketplace.test.ts:609

```sql
SELECT facing,open_sides FROM properties WHERE id=?
```


Query 319 — apps/api/test/marketplace.test.ts:620

```sql
SELECT facing,open_sides FROM properties WHERE id=?
```


Query 320 — apps/api/test/marketplace.test.ts:625

```sql
UPDATE properties SET facing='UP' WHERE id='db'
```


Query 321 — apps/api/test/marketplace.test.ts:626

```sql
UPDATE properties SET open_sides='FRONT;DROP' WHERE id='db'
```


Query 322 — apps/api/test/marketplace.test.ts:666

```sql
UPDATE properties SET ${sql} WHERE id='dbx'
```


Query 323 — apps/api/test/marketplace.test.ts:672

```sql
UPDATE properties SET furnishing='Semi-furnished',tenant_preference='FAMILY',pets_allowed=1,parking='CAR_BIKE',amenities='LIFT,CCTV',deposit_minor=4000000,available_from='2026-11-01' WHERE id='fam'
```


Query 324 — apps/api/test/marketplace.test.ts:674

```sql
UPDATE properties SET furnishing='Unfurnished',tenant_preference='ANYONE',pets_allowed=0,parking='BIKE',amenities='CCTV',deposit_minor=9000000,available_from='2026-12-15' WHERE id='any'
```


Query 325 — apps/api/test/marketplace.test.ts:711

```sql
UPDATE properties SET deposit_minor=1000000 WHERE id='fav'
```


Query 326 — apps/api/test/marketplace.test.ts:739

```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)
```


Query 327 — apps/api/test/marketplace.test.ts:747

```sql
SELECT SUM(amount) n FROM property_credit_spends
```


Query 328 — apps/api/test/marketplace.test.ts:748

```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='PROPERTY_LOCKED_FOR_USER'
```


Query 329 — apps/api/test/marketplace.test.ts:749

```sql
SELECT locked_at FROM property_unlock_events WHERE property_id=?
```


Query 330 — apps/api/test/marketplace.test.ts:757

```sql
SELECT credits_spent,unlock_version FROM property_unlocks
```


Query 331 — apps/api/test/marketplace.test.ts:757

```sql
SELECT COUNT(*) n FROM property_unlock_events
```


Query 332 — apps/api/test/marketplace.test.ts:757

```sql
SELECT SUM(amount) n FROM property_reunlock_spends
```


Query 333 — apps/api/test/marketplace.test.ts:758

```sql
UPDATE properties SET credit_cost=2 WHERE id='a'
```


Query 334 — apps/api/test/marketplace.test.ts:762

```sql
INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('paid','customer','PURCHASE',1,1,?,?)
```


Query 335 — apps/api/test/marketplace.test.ts:763

```sql
UPDATE properties SET credit_cost=3 WHERE id='a'
```


Query 336 — apps/api/test/marketplace.test.ts:764

```sql
SELECT remaining FROM credit_lots WHERE id='paid'
```


Query 337 — apps/api/test/marketplace.test.ts:764

```sql
SELECT COUNT(*) n FROM property_reunlock_spends
```


Query 338 — apps/api/test/marketplace.test.ts:767

```sql
UPDATE properties SET free_preview=1 WHERE id='a'
```


Query 339 — apps/api/test/marketplace.test.ts:767

```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)
```


Query 340 — apps/api/test/marketplace.test.ts:780

```sql
INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)
```


Query 341 — apps/api/test/marketplace.test.ts:792

```sql
SELECT SUM(amount) n FROM property_credit_spends
```


Query 342 — apps/api/test/marketplace.test.ts:795

```sql
SELECT SUM(amount) n FROM property_credit_spends
```


Query 343 — apps/api/test/marketplace.test.ts:795

```sql
SELECT credits_spent,unlock_version FROM property_unlocks
```


Query 344 — apps/api/test/marketplace.test.ts:796

```sql
SELECT credits_spent FROM property_unlock_events WHERE unlock_version=2
```


Query 345 — apps/api/test/marketplace.test.ts:797

```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='PROPERTY_ACCESS_RESTORED' AND actor_uid='admin'
```


Query 346 — apps/api/test/marketplace.test.ts:848

```sql
INSERT INTO users(firebase_uid,email,display_name,role,status,created_at,updated_at) VALUES('admin2','admin2@example.com','Admin 2','ADMIN','ACTIVE',?,?)
```


Query 347 — apps/api/test/marketplace.test.ts:849

```sql
SELECT COUNT(*) n FROM account_deletions
```


Query 348 — apps/api/test/marketplace.test.ts:852

```sql
SELECT status,email FROM users WHERE firebase_uid='customer'
```


Query 349 — apps/api/test/marketplace.test.ts:852

```sql
SELECT COUNT(*) n FROM account_deletions
```


Query 350 — apps/api/test/marketplace.test.ts:857

```sql
SELECT state FROM account_deletions WHERE user_uid='customer'
```


Query 351 — apps/api/test/marketplace.test.ts:857

```sql
SELECT email,status FROM users WHERE firebase_uid='customer'
```


Query 352 — apps/api/test/marketplace.test.ts:859

```sql
SELECT display_name,phone,status FROM users WHERE firebase_uid='customer'
```


Query 353 — apps/api/test/marketplace.test.ts:860

```sql
SELECT email FROM users WHERE firebase_uid='customer'
```


Query 354 — apps/api/test/marketplace.test.ts:861

```sql
SELECT state FROM properties WHERE id='owned'
```


Query 355 — apps/api/test/marketplace.test.ts:861

```sql
SELECT state FROM properties WHERE id='other'
```


Query 356 — apps/api/test/marketplace.test.ts:862

```sql
SELECT remaining,revoked_at FROM credit_lots WHERE user_uid='customer'
```


Query 357 — apps/api/test/marketplace.test.ts:863

```sql
SELECT COUNT(*) n FROM property_unlocks
```


Query 358 — apps/api/test/marketplace.test.ts:863

```sql
SELECT COUNT(*) n FROM property_credit_spends
```


Query 359 — apps/api/test/marketplace.test.ts:863

```sql
SELECT COUNT(*) n FROM favourites
```


Query 360 — apps/api/test/marketplace.test.ts:866

```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='USER_DELETED'
```


Query 361 — apps/api/test/marketplace.test.ts:869

```sql
INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('late-payment','customer','PURCHASE',2,2,?,?)
```


Query 362 — apps/api/test/marketplace.test.ts:869

```sql
SELECT revoked_at FROM credit_lots WHERE id='late-payment'
```


Query 363 — apps/api/test/marketplace.test.ts:873

```sql
SELECT email,status FROM users WHERE firebase_uid='customer'
```


Query 364 — apps/api/test/marketplace.test.ts:873

```sql
SELECT state FROM account_deletions
```


Query 365 — apps/api/test/marketplace.test.ts:875

```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='USER_DELETION_STARTED'
```


Query 366 — apps/api/test/marketplace.test.ts:875

```sql
SELECT COUNT(*) n FROM audit_logs WHERE action='USER_DELETED'
```


Query 367 — apps/api/test/marketplace.test.ts:878

```sql
INSERT INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES('removed','admin',?,'removed@deleted.vilha.invalid')
```


Query 368 — apps/api/test/marketplace.test.ts:879

```sql
INSERT INTO users(firebase_uid,email,display_name,created_at,updated_at) VALUES('removed','again@example.com','Again',?,?)
```


### apps/api/test/workspace.test.ts


Query 369 — apps/api/test/workspace.test.ts:11

```sql
SELECT * FROM users WHERE firebase_uid=?
```


Query 370 — apps/api/test/workspace.test.ts:29

```sql
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566',?,'ACTIVE',?,?)
```


Query 371 — apps/api/test/workspace.test.ts:47

```sql
SELECT COUNT(*) total FROM audit_logs WHERE action='SETTINGS_UPDATED'
```


Query 372 — apps/api/test/workspace.test.ts:55

```sql
SELECT state FROM properties WHERE id=?
```


Query 373 — apps/api/test/workspace.test.ts:74

```sql
SELECT price_minor FROM plans WHERE id='silver'
```


## Appendix F. Tests and previous report evidence

### F.1 Current test case index

Parameterized tests expand to more runtime cases than source titles. The authoritative current run is 113 passed, one skipped.

| File / line | Test title |
| --- | --- |
| apps/api/test/cashfree.test.ts:134 | acknowledges signed dashboard connectivity tests without activating payments |
| apps/api/test/cashfree.test.ts:140 | rejects malformed signed events and unsafe numeric payment references without granting credits |
| apps/api/test/cashfree.test.ts:146 | creates server-priced orders, sends a real saved phone, and never exposes server credentials |
| apps/api/test/cashfree.test.ts:154 | requires authentication, a phone, valid plan and enabled credentials before any order is sent |
| apps/api/test/cashfree.test.ts:161 | rejects sandbox configuration in production and rejects unknown modes |
| apps/api/test/cashfree.test.ts:166 | handles provider order failures without creating entitlements or returning an invalid session |
| apps/api/test/cashfree.test.ts:171 | activates every advertised pack once using frozen price, credits and validity |
| apps/api/test/cashfree.test.ts:181 | rejects forged, altered, mismatched and unknown payment events without crediting users |
| apps/api/test/cashfree.test.ts:192 | verifies signatures against exact raw decimal bytes and handles concurrent duplicate successes |
| apps/api/test/cashfree.test.ts:196 | reconciles PAID orders through authenticated provider APIs and protects other users orders |
| apps/api/test/cashfree.test.ts:204 | does not grant credits for ACTIVE orders, unverified browser success or failed payment attempts |
| apps/api/test/cashfree.test.ts:211 | allows a new purchase after credits run out while the previous pack is still active |
| apps/api/test/cashfree.test.ts:216 | tracks cumulative partial refunds once, revokes unused credits on full refund and keeps unlock history |
| apps/api/test/cashfree.test.ts:222 | handles a refund arriving before success without granting already refunded credits |
| apps/api/test/cashfree.test.ts:225 | does not let an auto-refund for a failed attempt revoke a different successful payment |
| apps/api/test/cashfree.test.ts:228 | never restores revoked or deleted-account access through a late success event |
| apps/api/test/cashfree.test.ts:232 | exposes provider references in admin and member history without exposing another member purchases |
| apps/api/test/firebaseAdmin.test.ts:12 | uses a signed service-account token to delete only the selected UID/project |
| apps/api/test/firebaseAdmin.test.ts:19 | handles an already absent Firebase account as successful deletion and caches OAuth tokens |
| apps/api/test/firebaseAdmin.test.ts:23 | rejects wrong-project credentials and fails closed on provider errors |
| apps/api/test/firebaseAdmin.test.ts:27 | does not treat a permission failure as deletion |
| apps/api/test/firebaseAdmin.test.ts:34 | deletes a temporary Firebase identity through the real provider |
| apps/api/test/images.test.ts:8 | reads real JPEG, PNG and WebP files produced by a browser encoder |
| apps/api/test/images.test.ts:17 | reads simple lossy (VP8) and lossless (VP8L) WebP headers |
| apps/api/test/images.test.ts:26 | returns null for truncated or mismatched data |
| apps/api/test/land.test.ts:40 | migrates existing rows without changing values, free flags, photo order or credits |
| apps/api/test/land.test.ts:47 | requires land type and road access on new plots and rejects inconsistent optional data |
| apps/api/test/land.test.ts:51 | stores exact area units, round trips details publicly and retains description/contact gating |
| apps/api/test/land.test.ts:57 | preserves legacy land and modern fields for old clients without inventing defaults |
| apps/api/test/land.test.ts:63 | requires new land details when changing a house to land and normalizes photos without changing free access |
| apps/api/test/land.test.ts:69 | filters recorded land details and excludes missing values only when a filter is selected |
| apps/api/test/land.test.ts:76 | supports front-view photos for sale and rent houses while enforcing simple land photos and ten-photo limit |
| apps/api/test/land.test.ts:83 | selects the cover with a complete owned photo order, retains its public visibility and preserves unlock credits |
| apps/api/test/marketplace.test.ts:124 | enforces administrator permissions, valid amounts and customer account selection |
| apps/api/test/marketplace.test.ts:134 | adds credits only to the selected account, audits them and handles retries once |
| apps/api/test/marketplace.test.ts:147 | removes available credits across lots without changing expiry or already unlocked properties |
| apps/api/test/marketplace.test.ts:161 | prevents concurrent removals or an unlock and removal from overdrawing the balance |
| apps/api/test/marketplace.test.ts:176 | grants the configured initial credits once per new account, including a zero setting |
| apps/api/test/marketplace.test.ts:189 | charges separately for properties of the SAME owner and SAME phone; repeated unlocks cost zero |
| apps/api/test/marketplace.test.ts:204 | makes explicitly FREE properties accessible without a credit or active pack, preserving labels everywhere |
| apps/api/test/marketplace.test.ts:219 | enforces the real property cost, supports spending across credit lots, and never overdraws |
| apps/api/test/marketplace.test.ts:233 | serializes simultaneous unlocks: same property once, competing properties cannot spend the last credit twice |
| apps/api/test/marketplace.test.ts:240 | protects every property photo and enquiry independently, even for another property of the same owner |
| apps/api/test/marketplace.test.ts:251 | does not charge for missing, unapproved, own or phone-less properties |
| apps/api/test/marketplace.test.ts:275 | revokes unused refunded credits and ignores callbacks for reset orders |
| apps/api/test/marketplace.test.ts:288 | returns only approved listings, filters, sorts and ignores malformed numbers |
| apps/api/test/marketplace.test.ts:303 | keeps the first published cover visible even when legacy cover settings are disabled |
| apps/api/test/marketplace.test.ts:317 | keeps owner contacts locked while details are free for visitors and reports favourite state for members |
| apps/api/test/marketplace.test.ts:332 | serves public config and localities from approved listings only |
| apps/api/test/marketplace.test.ts:343 | updates name and validates phone numbers |
| apps/api/test/marketplace.test.ts:350 | stores valid contact messages, rejects invalid ones and rate limits |
| apps/api/test/marketplace.test.ts:372 | rejects bad signatures and grants exactly one subscription for duplicate captures |
| apps/api/test/marketplace.test.ts:385 | rejects mismatched amounts |
| apps/api/test/marketplace.test.ts:390 | does not let a late failure overwrite a capture |
| apps/api/test/marketplace.test.ts:396 | does not re-grant access when a capture arrives after a full refund |
| apps/api/test/marketplace.test.ts:411 | uses explicit free labels consistently without granting access to unmarked properties |
| apps/api/test/marketplace.test.ts:422 | accepts only houses and land, and land only for sale |
| apps/api/test/marketplace.test.ts:429 | lets owners list without a limit until the admin enables one |
| apps/api/test/marketplace.test.ts:437 | can stop a member from listing without blocking their account |
| apps/api/test/marketplace.test.ts:453 | creates customer and owner plans, deletes unused ones and protects purchased or free plans |
| apps/api/test/marketplace.test.ts:481 | rejects photos that are too small and records the dimensions of accepted ones |
| apps/api/test/marketplace.test.ts:494 | lets only admins delete a listing and removes its photos, enquiries and saves |
| apps/api/test/marketplace.test.ts:521 | does not restore legacy unlimited access under the property credit model |
| apps/api/test/marketplace.test.ts:527 | lists only the caller’s own purchases with payment details |
| apps/api/test/marketplace.test.ts:535 | disables new orders and advertises checkout as unavailable even with legacy keys configured |
| apps/api/test/marketplace.test.ts:553 | rejects retired plans rather than granting unlimited access |
| apps/api/test/marketplace.test.ts:558 | keeps Cashfree onboarding closed even if the checkout flag and legacy keys are enabled |
| apps/api/test/marketplace.test.ts:580 | stores facing and open sides for houses (sale and rent) in a fixed order and returns the count |
| apps/api/test/marketplace.test.ts:591 | exposes facing and open sides on public listings, with null/empty for unspecified |
| apps/api/test/marketplace.test.ts:602 | updates and clears the values on edit; existing listings without values are unaffected |
| apps/api/test/marketplace.test.ts:612 | rejects invalid values and house-only fields on land |
| apps/api/test/marketplace.test.ts:623 | enforces the allowed values in the database itself |
| apps/api/test/marketplace.test.ts:639 | stores every detail for a house for rent, in a fixed order, and returns it on the listing |
| apps/api/test/marketplace.test.ts:648 | keeps only the details that apply: no rental terms for sale, only nearby places for land |
| apps/api/test/marketplace.test.ts:657 | rejects invalid values |
| apps/api/test/marketplace.test.ts:663 | enforces the allowed values in the database itself |
| apps/api/test/marketplace.test.ts:670 | filters search results by the new details |
| apps/api/test/marketplace.test.ts:693 | compares up to four published properties in the order asked, without private details |
| apps/api/test/marketplace.test.ts:709 | returns saved properties with their details and cover photo |
| apps/api/test/marketplace.test.ts:726 | restricts admin operations and lists every user/property pair with pagination and filters |
| apps/api/test/marketplace.test.ts:738 | locks only the selected pair without refund, keeps its cover and blocks additional photos and contacts |
| apps/api/test/marketplace.test.ts:751 | charges once per explicit re-unlock, preserves history and rejects stale admin locks |
| apps/api/test/marketplace.test.ts:760 | uses current property cost and allocates re-unlock spending across paid and starter lots |
| apps/api/test/marketplace.test.ts:766 | preserves FREE labels while requiring explicit free re-unlock after an admin lock |
| apps/api/test/marketplace.test.ts:778 | always serves the first published image, while re-locking every additional image across browsing APIs |
| apps/api/test/marketplace.test.ts:788 | restores access with no charge or refund, audits once and rejects stale versions |
| apps/api/test/marketplace.test.ts:801 | lists only this user?s active unlocked published properties, with pagination and no private data |
| apps/api/test/marketplace.test.ts:816 | withholds paid descriptions from detail, search, comparison and saved results until unlocked |
| apps/api/test/marketplace.test.ts:829 | keeps FREE, owner and administrator descriptions available, and revokes/restores paid descriptions with access |
| apps/api/test/marketplace.test.ts:845 | requires admin and a specific confirmation, and protects administrators and self |
| apps/api/test/marketplace.test.ts:851 | makes no account changes when Firebase credentials are unavailable |
| apps/api/test/marketplace.test.ts:854 | deletes Firebase first, anonymizes the profile, archives owned listings, revokes credits and preserves history |
| apps/api/test/marketplace.test.ts:871 | retains a blocked retryable record when Firebase fails, then completes once on retry |
| apps/api/test/marketplace.test.ts:877 | cannot recreate a tombstoned UID at the database level |
| apps/api/test/security.test.ts:6 | computes the Razorpay-compatible SHA-256 HMAC |
| apps/api/test/security.test.ts:7 | compares signatures without early equality exit |
| apps/api/test/security.test.ts:8 | creates bounded URL slugs |
| apps/api/test/security.test.ts:13 | accepts a valid listing and rejects client-supplied role/state |
| apps/api/test/security.test.ts:14 | requires meaningful enquiry text and rejection reasons |
| apps/api/test/workspace.test.ts:35 | requires administrator access for every management resource |
| apps/api/test/workspace.test.ts:38 | lets an owner create and reopen a draft without exposing it to another owner |
| apps/api/test/workspace.test.ts:42 | updates real quota settings and rejects invalid photo limits |
| apps/api/test/workspace.test.ts:49 | archives and restores a listing to the review queue without deleting its records |
| apps/api/test/workspace.test.ts:57 | keeps unpublished photo data private to its owner and administrators |
| apps/api/test/workspace.test.ts:71 | allows plan edits while keeping Free Explorer free |


### F.2 Previous evidence inventory

All 66 available Markdown/JSON/text reports under docs and security-audit were inspected by extraction. External provider reference downloads are excluded from test evidence. Rows below identify original paths and selected status text; old outcomes are not reclassified as current. JSON files without verdict text contain snapshots/screenshots or read-only observations and require their dated context. Binary screenshots are listed in Appendix A. Repeated PASS lines are historical scenario labels, not additional fresh tests.


#### docs/ACCOUNT_DELETION.md

29 lines; 1 status-bearing lines. L29: 87 automated API/security tests pass, including synchronized cleanup, protected admins/self, missing credentials, provider failure/retry, retained history, profile guards, old tokens and orphan accounts. The additional opt-in live Firebase provider t


#### docs/ADMIN_MANUAL.md

39 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/API.md

104 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/ARCHITECTURE.md

26 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/CASHFREE_INTEGRATION.md

28 lines; 4 status-bearing lines. L5: Order price, credits and validity are frozen from the active server-side catalogue. Each payment grants one subscription and credit lot transactionally. Users may buy another pack while a previous pack remains active. Duplicate and concurrent notific; L14: 2. Developers > Webhooks > Add Webhook Endpoint. URL: https://vilha-api-production.vilha-in-official.workers.dev/v1/payments/cashfree/webhook. Choose 2026-01-01 if offered. Select Success Payment and Refund; Failed Payment and User Dropped Payment ar; L22: Full npm run check passed with 112 API tests, one unrelated opt-in integration skipped, type checks and web/Worker builds. A subsequent signed-dashboard-test fix passed all 17 targeted Cashfree tests. Six fixture browser scenarios at 375/1440px cover


#### docs/CASHFREE_READINESS.md

24 lines; 2 status-bearing lines. L16: 4. Validate successful, pending, failed and duplicate payments, credit top-ups before pack expiry, refunds and credit expiry before enabling approved live processing.; L22: Web/API type checks and production builds passed. 96 API/security tests passed; one unrelated opt-in live Firebase deletion test skipped. The new integration test confirms Cashfree and unknown provider selections fail closed even with the enable flag


#### docs/CONTACT_PACKAGES.md

63 lines; 4 status-bearing lines. L19: All five current packages passed simulated order, signature verification, signed capture, duplicate capture, exact credit-limit, repeat-purchase and expiry tests. Browser fixture tests cover checkout, delayed server confirmation, refreshed balance an; L25: The owner approved replacing introductory credits with a global admin-selected free contact set. Descriptions, prices, amenities and approximate localities remain free to browse. Every signed-in account can contact the same selected owners free, and ; L43: - Contacts become inaccessible when the pass granting them expires or its subscription is refunded. A new eligible unlock is required after expiry. No credits carry over, no daily reset, no automatic renewal and no two-minute timer.


#### docs/COSTS.md

11 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/DEPLOYMENT.md

247 lines; 24 status-bearing lines. L9: Validation: type checks, 66 API tests, web/API builds and ten mobile/desktop browser fixture scenarios passed. Fixtures cover adding five credits, removing three, rejecting an excessive removal and displaying the error inside the modal. Production re; L19: Replaces owner/phone-based contact allowances and global free-owner selections with per-property costs, signup credits and property-specific unlocks. Migration `0014_property_credits.sql` applied to staging then production. Staging Worker `0eede2a9-a; L25: Validation: type checks, 62 API tests, web build and Worker dry run passed. Ten mobile/desktop fixture scenarios passed, including independent unlocks and credit balances, FREE badges, exact success message, admin controls and simulated checkout. Pro


#### docs/DESIGN.md

65 lines; 1 status-bearing lines. L65: - **Photos:** `apps/web/src/lib/photos.ts` — size check (refuse < 480px, warn < 1000px), step-down resizing to 2048px, WebP 0.9 / JPEG fallback, up to 1.4 MB.


#### docs/HANDOVER.md

29 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/OPERATIONS.md

25 lines; 1 status-bearing lines. L7: - Review failed payment events and `audit_logs`; do not replay a webhook by editing the database.


#### docs/PAYMENT_ONBOARDING.md

27 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/PROPERTY_CREDITS.md

65 lines; 2 status-bearing lines. L37: 76 API tests pass, including one-time signup settings, migration preservation, separate unlocks for identical owner/phone details, repeat and concurrent requests, zero-credit FREE access, variable costs spanning lots, photo/enquiry authorization, all; L39: Ten fixture browser scenarios pass at 375px/1440px, covering cost display, the exact success message, persistent unlock, another property remaining locked, visible FREE labels, credit balance refresh after simulated checkout, insufficient-credit guid


#### docs/PROPERTY_LISTINGS.md

11 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/RAZORPAY_CHECKLIST.md

48 lines; 3 status-bearing lines. L38: Browser verification completed all eight routes at 375px. The subsequent desktop run timed out waiting for the homepage footer; desktop verification is incomplete. Evidence from the completed mobile run is in the JSON report. The existing onboarding ; L40: Local validation passed: `npm.cmd run check` (web/API type checks, all 48 API tests, production web build and Worker deployment dry run). Generated HTML for all six policy/contact pages was checked for the supplied name, address PIN, grievance contac; L46: Post-deployment browser checks passed for Contact at 375px and 1440px: merchant/address/support content, grievance section and footer link, no horizontal overflow and no browser exceptions.


#### docs/SECURITY.md

33 lines; 1 status-bearing lines. L14: - Webhook state transitions are order-safe: a late `payment.failed` cannot overwrite a capture, and a late `payment.captured` cannot re-grant access after a full refund (covered by tests).


#### docs/TEST_REPORT.md

148 lines; 35 status-bearing lines. L5: 66 API tests, type checks, frontend production build and Worker dry run passed. New tests cover admin-only access, input/account validation, selected-customer isolation, audit reasons/amounts, duplicate/conflicting operation IDs, removals across paid; L7: Ten mobile/desktop fixture scenarios passed at 375px/1440px. Admin checks now add five credits (2 to 7), remove three (7 to 4), reject a removal of 99, display the server error inside the form and preserve the balance after cancellation. Existing pro; L9: After production deployment, live checks passed for the served admin build/add/remove controls, property credit configuration and 401 without authentication. Database totals are unchanged by this deployment: 36 available credits across 10 lots, 4 pri


#### docs/sample-recovery-live.json

1 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-account-deletion/live.json

15 lines; 1 status-bearing lines. L14:  "liveProviderTest": "Temporary QA Firebase identity created, deleted and confirmed absent; absent-user retry passed"


#### docs/qa-admin-property-locks/cover-restore-live.json

11 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-admin-property-locks/live.json

10 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-cashfree-checkout/report.txt

6 lines; 6 status-bearing lines. L1: PASS 375px Cashfree session checkout, verified activation, balance refresh and property unlock; required saved phone flow; L2: PASS 375px cancelled/pending checkout grants nothing before server confirmation and can be checked again; L3: PASS 375px return URL checks the authenticated order without creating a payment or charging again


#### docs/qa-cashfree-release/live/release.json

16 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-cashfree-release/live/report.txt

3 lines; 2 status-bearing lines. L2: PASS 375px homepage, identity/support policies, Cashfree disclosures, accurate credit/refund rules, five disabled paid packs, footer links, layout and no checkout calls; L3: PASS 1440px homepage, identity/support policies, Cashfree disclosures, accurate credit/refund rules, five disabled paid packs, footer links, layout and no checkout calls


#### docs/qa-cashfree-release/live/static-checks.json

37 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-cashfree-release/local/report.txt

3 lines; 2 status-bearing lines. L2: PASS 375px homepage, identity/support policies, Cashfree disclosures, accurate credit/refund rules, five disabled paid packs, footer links, layout and no checkout calls; L3: PASS 1440px homepage, identity/support policies, Cashfree disclosures, accurate credit/refund rules, five disabled paid packs, footer links, layout and no checkout calls


#### docs/qa-cashfree-review/REVIEW.md

13 lines; 1 status-bearing lines. L7: Live catalogue: tax-inclusive Rs49/99/149/249/349 packs; 2/5/8/15/20 credits; 1/3/5/10/15 day validity respectively. Current initial credits 1, FREE property count 1, checkout disabled. Five disabled purchase buttons observed in the browser. All 31 p


#### docs/qa-cashfree-review/browser.json

215 lines; 3 status-bearing lines. L4:  "text": "Skip to content\nVILHA\nBuy a house\nRent a house\nBuy land\nPlans\nList property\nLog in\n\nPLANS\n\nFind your next home. Unlock the properties you like.\n\nBrowse cover photos, prices and amenities for free. Unlock paid properties with cr; L75:  "text": "Skip to content\nVILHA\nBuy a house\nRent a house\nBuy land\nPlans\nList property\nLog in\nHome/Properties\nHouses and land in Villupuram\nAll\nHouses for sale\nHouses for rent\nLand for sale\nFree to view\nUnlocked properties\nLooking for\; L146:  "text": "Skip to content\nVILHA\nBuy a house\nRent a house\nBuy land\nPlans\nList property\nLog in\n\nHELP & SUPPORT\n\nHow can we help?\n\nQuestions about a listing, your account or a payment? Chat with us on WhatsApp for the quickest reply, or sen


#### docs/qa-cashfree-review/config.json

1 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-cashfree-review/listings-1.json

1 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-cashfree-review/listings-2.json

1 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-cashfree-review/plans.json

1 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-cashfree-review/production-config-updated.json

1 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-cashfree-review/public-pages.json

90 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-cashfree-review/staging-config.json

1 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-contact-packages/report.txt

10 lines; 10 status-bearing lines. L1: PASS 375px plans, explicit contact unlock, balance and expiry UI; L2: PASS 375px simulated checkout, delayed confirmation, balance refresh and purchased-credit unlock; L3: PASS 375px no-plan guidance and support link without exposing contact details


#### docs/qa-contact-release/production.json

12 lines; 5 status-bearing lines. L6:  "PASS catalogue, final prices, owner limits, durations, shared free-owner model and disabled checkout",; L7:  "PASS anonymous property browsing, contact/address privacy and protected photo URL",; L8:  "PASS member access requires authentication",


#### docs/qa-contact-release/sample-reset.json

17 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-contact-release/staging.json

11 lines; 4 status-bearing lines. L6:  "PASS catalogue, final prices, owner limits, durations, shared free-owner model and disabled checkout",; L7:  "PASS member access requires authentication",; L8:  "PASS 375px live plans, disabled payment controls, no overflow or browser exceptions",


#### docs/qa-description-release/live.json

11 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-enabled-contact/report.txt

2 lines; 2 status-bearing lines. L1: PASS 375px enabled contact actions, sign-in handoff, no unauthorised unlock or exposed contact links; L2: PASS 1440px enabled contact actions, sign-in handoff, no unauthorised unlock or exposed contact links


#### docs/qa-land-listings/live-checks.json

26 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-land-listings/production-config.json

1 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-land-listings/production-land.json

1 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-land-listings/report.txt

2 lines; 2 status-bearing lines. L1: PASS 375px house sale/rent categories, dynamic land form, exact units, uploads, cover changes, review and search; L2: PASS 1440px house sale/rent categories, dynamic land form, exact units, uploads, cover changes, review and search


#### docs/qa-land-listings/staging-listings.json

1 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-property-credits/report.txt

10 lines; 10 status-bearing lines. L1: PASS 375px locked description and hidden contact actions, prompt/photo scroll without spending, login top, Back restoration, explicit unlock and quick-category access; L2: PASS 375px simulated checkout, delayed confirmation, credit refresh and purchased-property unlock; L3: PASS 375px insufficient-credit guidance and FREE property link without exposing contact details


#### docs/qa-property-release/preservation.json

23 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-property-release/production.json

13 lines; 6 status-bearing lines. L6:  "PASS catalogue, final prices, credit amounts, validity, property credit model and disabled checkout",; L7:  "PASS anonymous property browsing, contact/address privacy and protected photo URL",; L8:  "PASS FREE property flags, zero costs and access",


#### docs/qa-property-release/staging.json

12 lines; 5 status-bearing lines. L6:  "PASS catalogue, final prices, credit amounts, validity, property credit model and disabled checkout",; L7:  "PASS FREE property flags, zero costs and access",; L8:  "PASS member access requires authentication",


#### docs/qa-razorpay-checklist/report.json

759 lines; 2 status-bearing lines. L457:  "text": "POLICIES & SUPPORT\n\nTerms & conditions\n\nConditions for using Vilha accounts, listings and digital plans.\n\nLast updated 17 October 2026.\n\nAbout Vilha\nPrivacy policy\nTerms & conditions\nRefund & cancellation policy\nService delivery; L531:  "text": "POLICIES & SUPPORT\n\nRefund & cancellation policy\n\nHow to cancel a purchase or request a refund for Vilha’s digital services.\n\nLast updated 17 October 2026.\n\nAbout Vilha\nPrivacy policy\nTerms & conditions\nRefund & cancellation poli


#### docs/qa-razorpay-deployment/browser-report.json

16 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-razorpay-deployment/http-report.json

43 lines; 0 status-bearing lines. No explicit PASS/FAIL text; metadata/status snapshot or narrative reference. See original file.


#### docs/qa-sample-contact/report.txt

2 lines; 2 status-bearing lines. L1: PASS 375px: visible disabled contact buttons, compact sample label, no contact links or browser errors; L2: PASS 1440px: visible disabled contact buttons, compact sample label, no contact links or browser errors


#### docs/qa-sample-unlock/report.txt

3 lines; 3 status-bearing lines. L1: PASS live API health; sign-in still required; L2: PASS 375px live sample controls and sign-in handoff; L3: PASS 1440px live sample controls and sign-in handoff


#### security-audit/SECURITY_ARCHITECTURE.md

119 lines; 48 status-bearing lines. L16: | Payments | Not implemented (per brief) | Razorpay code present but **not configured** (no secrets) |; L59: | GET | `/health` | No | — | — | static | PASS (HDR-03) |; L60: | GET | `/v1/properties` | No | — | `state='APPROVED'`, houses + land-for-sale only; locked projection | `index.ts:54` | PASS (DATA-01, INJ-02) |


#### security-audit/SECURITY_FINDINGS.md

168 lines; 6 status-bearing lines. L35: - **Impact:** A single free account can script uploads of ~14 MB per draft. The production database is **3.72 MB** today (`wrangler d1 info`, 15 Oct 2026). Cloudflare's published D1 per-database size limit is **500 MB on the Workers Free plan** and 1; L53: - **Fix:** Require `email_verified === true` (Google accounts are verified automatically) for listing creation/submission, enquiries and paid actions; return a clear `EMAIL_NOT_VERIFIED` error with a "resend verification" action in the UI. Optionally; L54: - **Verify:** Unit test: token with `email_verified:false` → 403 on owner/enquiry routes; staging test with a fresh unverified account.


#### security-audit/SECURITY_FIX_PLAN.md

57 lines; 1 status-bearing lines. L37: | 15 | F-16 Webhook retry handling | Only skip `PROCESSED`/`IGNORED` events as duplicates (before enabling payments) | 30 min |


#### security-audit/SECURITY_RETEST_CHECKLIST.md

47 lines; 3 status-bearing lines. L29: - [ ] **F-08** — `openssl s_client -tls1_1 -connect api.vilha.in:443` fails; site uses `api.vilha.in`; the workers.dev URL no longer serves the API; CSP updated; production checks still pass.; L37: - [ ] **F-16** — Unit test: an event left in RECEIVED is processed on retry; PROCESSED events are still skipped.; L41: ## Coverage still to complete (NOT TESTED in this audit)


#### security-audit/SECURITY_SUMMARY.md

101 lines; 26 status-bearing lines. L28: | Passed | 79 |; L29: | Failed | 6 |; L31: | Not tested | 13 |


#### security-audit/SECURITY_TEST_RESULTS.md

199 lines; 108 status-bearing lines. L13: | **STAGING** | Isolated staging with real Firebase test accounts | **Does not exist** (`vilha-api-staging` Worker not deployed). All tests that require it are NOT TESTED. | — |; L18: Status values: **PASS** · **FAIL** (confirmed weakness) · **WARNING** (weakness or hardening gap, lower confidence/impact, or code-review only) · **NOT TESTED** · **NOT IMPLEMENTED** (feature/component does not exist).; L26: | TOOL-01 | Vulnerable dependencies | Production dependencies (hono, jose, zod, React, Firebase SDK…) | `npm audit --omit=dev` (npm 10.9.8) | CODE | 0 advisories | **0 vulnerabilities** | PASS | console output | — | — |


#### security-audit/evidence/runtime-prod-results.json

1110 lines; 96 status-bearing lines. L4:  "pass": 93,; L5:  "fail": 1,; L14:  "pass": true,


#### security-audit/evidence/security-harness-run.txt

65 lines; 4 status-bearing lines. L27:  ↓ test/zz-security-audit.test.ts > Uploads > UPL-03 NOT TESTED: concurrent-upload race needs real D1 (the in-memory stand-in serialises transactions); L53:  ↓ test/zz-security-audit.test.ts > Resource consumption and robustness > RES-02 NOT TESTED: concurrent quota race needs real D1 (the in-memory stand-in serialises transactions); L61:  Test Files 1 passed (1)


#### security-audit/evidence/security-harness.test.ts.txt

300 lines; 2 status-bearing lines. L257:  it.skip('UPL-03 NOT TESTED: concurrent-upload race needs real D1 (the in-memory stand-in serialises transactions)', () => {});; L273:  it.skip('RES-02 NOT TESTED: concurrent quota race needs real D1 (the in-memory stand-in serialises transactions)', () => {});


#### security-audit/evidence/vitest-full-run.txt

46 lines; 3 status-bearing lines. L39:  ✓ test/zz-security-audit.test.ts (26 tests | 2 skipped) 3229ms; L42:  Test Files 5 passed (5); L43:  Tests 56 passed | 2 skipped (58)


### F.3 Historical security findings reconciliation

| ID | Current assessment |
| --- | --- |
| F-01 | Open: creation/upload abuse and byte/draft caps absent. |
| F-02 | Fixed in source: approved-parent join and no-store image serving. |
| F-03 | Open: verification email sent, claim not enforced. |
| F-04 | App policy absent; provider MFA unverified. |
| F-05 | Partially fixed: Cashfree/image order safe parse; several legacy handlers remain. |
| F-06 | Photo count fixed by 0020 trigger; owner quota race remains. |
| F-07 | Open: legacy admin paths still have weaker validation. |
| F-08 | Historical infrastructure result; custom API domain not configured in source; no new TLS scan. |
| F-09 | Staging configured since audit; preview access protection unverified. |
| F-10 | Local config still lists localhost; actual Firebase authorized-domain settings unverified. |
| F-11 | Historical DNS result only; no new DNS inspection. |
| F-12 | Historical advisory findings; versions inventoried, no fresh npm advisory scan. |
| F-13 | Partially fixed: OR IGNORE/truncated names; email conflict still unresolved. |
| F-14 | Open: deterministic contact IP hash. |
| F-15 | Open: localStorage drafts retained on logout. |
| F-16 | Fixed in current Cashfree path; legacy Razorpay RECEIVED retry gap retained. |
| F-17 | Confirmed open: no Git commits/remote and backup not proven. |
| F-18 | Open: metadata stripping in browser only. |


## Appendix G. Exact dependency resolution

Declared package ranges and root-lock installed versions. These are an inventory, not a current vulnerability certification.

| Package file | Scope | Dependency | Declared | Lock version |
| --- | --- | --- | --- | --- |
| package.json | devDependencies | concurrently | ^9.1.2 | 9.2.5 |
| package.json | devDependencies | wrangler | ^4.45.0 | 4.149.0 |
| apps/web/package.json | dependencies | @firebase/app | 0.16.3 | workspace/nested: inspect lock |
| apps/web/package.json | dependencies | @firebase/auth | 1.13.7 | workspace/nested: inspect lock |
| apps/web/package.json | dependencies | @tailwindcss/vite | ^4.1.16 | 4.3.3 |
| apps/web/package.json | dependencies | lucide-react | ^0.468.0 | 0.468.0 |
| apps/web/package.json | dependencies | react | ^19.1.1 | 19.3.0 |
| apps/web/package.json | dependencies | react-dom | ^19.1.1 | 19.3.0 |
| apps/web/package.json | dependencies | react-router-dom | ^7.9.4 | 7.18.4 |
| apps/web/package.json | dependencies | tailwindcss | ^4.1.16 | 4.3.3 |
| apps/web/package.json | devDependencies | @types/react | ^19.1.16 | 19.3.0 |
| apps/web/package.json | devDependencies | @types/react-dom | ^19.1.9 | 19.3.0 |
| apps/web/package.json | devDependencies | @vitejs/plugin-react | ^5.0.4 | 5.2.0 |
| apps/web/package.json | devDependencies | typescript | ^5.9.3 | 5.9.3 |
| apps/web/package.json | devDependencies | vite | ^7.1.12 | 7.3.7 |
| apps/api/package.json | dependencies | hono | ^4.10.2 | 4.13.13 |
| apps/api/package.json | dependencies | jose | ^6.1.0 | 6.2.12 |
| apps/api/package.json | dependencies | zod | ^4.1.12 | 4.6.6 |
| apps/api/package.json | devDependencies | @cloudflare/vitest-pool-workers | ^0.9.6 | 0.9.14 |
| apps/api/package.json | devDependencies | @cloudflare/workers-types | ^4.20251011.0 | 5.20261012.1 |
| apps/api/package.json | devDependencies | typescript | ^5.9.3 | 5.9.3 |
| apps/api/package.json | devDependencies | vitest | ^3.2.4 | 3.2.7 |


## Appendix H. Proposed detailed R2 migration guide

### Future Cloudflare R2 migration guide — Vilha

Status: design proposal, **not implemented**. Audit 26 October 2026. All commands and patches below are future instructions; none were executed during this audit. Preserve property IDs, FREE flags, cover order, categories, published revisions, credit balances, grants and account-deletion tombstones.

## 1. Exact current storage path

apps/api/src/index.ts POST /v1/owner/properties/:id/images verifies ownership, DRAFT/REJECTED state, category, photo count, magic bytes, dimensions and maximum bytes. It generates a database/<uid>/<property>/<image> key, inserts STAGED property_images metadata and the bytes in property_image_data, in a D1 batch. It does **not** write to PHOTOS, even if that binding is added.

Approval currently publishes D1 rows under d1/<imageId>. GET /v1/images/* requires a PUBLISHED photo and APPROVED parent; it re-evaluates property access and the cover rule before returning bytes. A d1/ key is resolved only from D1; the current else-if PHOTOS path is not a fallback for a missing d1/ BLOB. Workspace reads select D1 data first and otherwise try PHOTOS. Existing approval contains a separate staging/ → public/ R2 copy branch, but the current uploader never produces staging/ objects. Both admin review and workspace/delete paths must be audited during migration.

apps/api/wrangler.toml contains no R2 bucket binding. Env.PHOTOS is typed as mandatory despite conditional runtime use. BACKUP_BUCKET is optional and unbound. The GitHub backup workflow refers to a private bucket but existence/operation is not established. An images.vilha.in reference in CSP is an allow-list entry, not proof of a deployed image service.

## 2. Target architecture and invariant

Use a **private** R2 bucket per environment, retaining D1 for metadata/access. Browser → existing Vilha image API → current authentication/approval/FREE/admin-lock checks → R2 binding. Do not publish protected originals on r2.dev or on a public custom-domain bucket. Do not return a permanent object URL for locked images. The cover stays public through the Worker route; additional public previews still honor existing per-photo/global rules. Admin lock must override additional previews, while the first published photo remains visible.

Keep IMAGES_PUBLIC_URL pointing to the existing Worker /v1/images endpoint during the first migration. The word public in an internal key never grants bucket access. Protected image responses continue private, no-store. A query flag such as protected=1 is a frontend fetch hint, never authorization. Existing AccessImage attaches the Firebase token as an Authorization header, converts the response to a blob URL and revokes it on cleanup.

## 3. Provisioning and configuration (future)

Use a client-owned Cloudflare account. Confirm R2 billing/region policy and ownership first. Create separate private buckets, for example:

```powershell
npx wrangler r2 bucket create vilha-photos-staging
npx wrangler r2 bucket create vilha-photos-production
```

Add bindings in each environment, not merely at the top level:

```toml
[[env.staging.r2_buckets]]
binding = "PHOTOS"
bucket_name = "vilha-photos-staging"

[[env.production.r2_buckets]]
binding = "PHOTOS"
bucket_name = "vilha-photos-production"
```

Use a separate local/test bucket binding for development. Native Worker bindings need no S3 access key in application configuration. Keep r2.dev/public bucket access disabled. Retain existing API CORS; a server-side R2 binding does not require public bucket CORS. Direct-to-R2 uploads are a later design requiring short-lived scoped URLs, ownership claims and finalize-time inspection; do not introduce them silently.

Official configuration/API reference: https://developers.cloudflare.com/r2/api/workers/workers-api-usage/ and https://developers.cloudflare.com/r2/api/workers/workers-api-reference/.

## 4. Additive schema proposal

After checking the actual production migration head, create migration 0022 only if the number is still unused. Proposed columns, **not current schema**:

```sql
ALTER TABLE property_images ADD COLUMN storage_backend TEXT NOT NULL DEFAULT 'D1'
 CHECK(storage_backend IN ('D1','R2'));
ALTER TABLE property_images ADD COLUMN r2_key TEXT;
ALTER TABLE property_images ADD COLUMN content_sha256 TEXT;
ALTER TABLE property_images ADD COLUMN storage_verified_at TEXT;
CREATE UNIQUE INDEX property_images_r2_key ON property_images(r2_key)
 WHERE r2_key IS NOT NULL;
```

Add a durable deletion/outbox table with operation ID, image ID, object key, state, attempts, next retry, last redacted error and created/updated timestamps. Metadata records and outbox entries must be committed together. Derive and validate the exact schema with tests before rollout; do not assume this example covers every constraint. If any historical R2-key rows exist, classify/backfill them explicitly instead of marking everything D1 blindly.

Preserve id, staging_key and public_key for compatibility. Existing published URLs d1/<id> remain stable opaque API aliases even after their underlying backend becomes R2. A separate r2_key selects actual storage. New photos can also keep the same API alias. This avoids changing property-photo links, frontend URL detection and historical covers.

## 5. Required code changes by file

| File | Required future change |
| --- | --- |
| apps/api/src/types.ts | Make PHOTOS optional during transition; model storage rows/feature flags and deletion jobs explicitly. |
| apps/api/src/lib/imageStorage.ts (new) | Central read/write/delete adapter, checksum validation, D1/R2 fallback, safe key construction and metadata consistency. |
| apps/api/src/index.ts upload handler | Preserve all validation. Put an immutable private object, then commit metadata and optional rollback BLOB. On batch failure enqueue/delete the orphan. Never approve a missing object. |
| apps/api/src/index.ts image GET | Keep parent approval and access checks first; select backend by metadata, not only d1/ prefix; load R2 and fall back to retained verified D1 bytes during transition. |
| apps/api/src/index.ts review handler | Replace assumptions about database/ versus staging/ with the adapter. Verify existence/size/checksum before publishing; publish D1 metadata, not bucket ACLs. Avoid unnecessary object copies. |
| apps/api/src/management.ts workspace image GET | Reuse the adapter with owner/admin authorization and no-store. |
| apps/api/src/management.ts photo deletion | Current workspace deletion removes D1 data/soft-deletes metadata but never deletes an R2 object. Add atomic deletion-outbox enqueueing and retries. |
| apps/api/src/management.ts listing deletion | Capture all object keys in the durable outbox before metadata is removed; current best-effort PHOTOS.delete errors are swallowed. Preserve audited deletion and FK behavior. |
| apps/api/src/lib/access.ts | Preserve cover/FREE/grant/admin-lock precedence; storage migration must not change these rules. |
| apps/api/wrangler.toml | Add environment-specific private PHOTOS bindings and explicit rollout flags. Keep credentials out of vars. |
| apps/web/src/components/AccessImage.tsx and PrivateImage.tsx | No change expected if stable URLs/headers remain; verify protected=1 detection and blob cleanup. |
| apps/web/src/lib/photos.ts and ListingEditor.tsx | Keep compression, minimum dimensions, categories, full ordering and 10-photo limit. No direct public object upload. |
| .github/workflows/backup.yml | Correct environment selection, implement object backup and manifest checks; D1 export no longer contains migrated photo bytes. |
| apps/api/test/* | Add fake R2 storage and failure-injection tests alongside current database/auth tests. |

Storage adapter outline (pseudocode, not deployable implementation):

```typescript
// caller must already authorize this image and parent listing
if (row.storage_backend === 'R2' && env.PHOTOS && row.r2_key) {
  const object = await env.PHOTOS.get(row.r2_key);
  if (object) return privateNoStoreResponse(object.body, row.content_type);
}
// temporary fallback while retained BLOB bytes remain
const bytes = await loadD1ImageBytes(row.id);
if (bytes) return privateNoStoreResponse(bytes, row.content_type);
return notFound();
```

Write keys from trusted IDs only, e.g. photos/<uid>/<propertyId>/<imageId>/original.webp. Use a new UUID per new content version. Do not trust filenames/paths from a browser. Check object.size and a separately calculated SHA-256; do not equate every R2 ETag with a content hash. Keep uploaded MIME, bytes and dimensions in trusted metadata. Add server-side metadata stripping if required by privacy policy.

## 6. Migration procedure with measurable gates

1. **Inventory without mutation.** Collect metadata counts by status/backend and BLOB byte totals, including staged, archived and soft-deleted rows. Reconcile missing blobs and orphan metadata separately. Record FREE flags, sort_order, descriptions, prices, revisions, current unlock grants and credit sums. Do not export user contact data into public manifests.
2. **Prepare recovery.** Record a current D1 Time Travel bookmark, private export and code version. Confirm a separate object backup destination and retention policy. Restore a small sanitized test dataset in staging first. R2 copies must be covered independently from D1.
3. **Deploy additive schema and dual-read code to staging.** Keep all existing D1 rows readable; enabling a PHOTOS binding alone must change nothing. Test missing binding, missing object and storage-service failures.
4. **Copy in bounded batches, never inside a single giant migration.** A reviewed local/admin-only migration utility reads BLOBs through an authenticated private data path. Use keyset pagination by image ID and configurable batch size. Calculate SHA-256, store it in a private checkpoint manifest, upload deterministically, read back and verify bytes/hash/MIME. Never expose a temporary public download endpoint for migration.
5. **Per-row cutover.** Only after object verification, conditionally UPDATE metadata using expected prior version/state/key and checksum. If concurrent edits occurred, skip and retry from current state. Do not flip a backend row before the object exists. Deleted rows must not be resurrected by a late copy.
6. **Retain original BLOBs.** Verify all copied rows, counters and invariants. Prefer dual-writing newly uploaded photos to R2 and D1 during a bounded rollback window, accounting for existing 1.4 MB payload limit and D1 cost. Without dual-write, backfill new R2-only uploads into D1 before any rollback to old code.
7. **Staging acceptance.** Run the full permission matrix and failure tests below. Perform deliberate storage failover and a rollback drill. Compare data hashes and property/credit invariants, not just screenshot appearance.
8. **Production staged cutover (future authorized release).** Use a maintenance/controlled rollout policy for new uploads, fresh bookmark/export and named operator. Re-run inventory, copy, verify, conditional metadata flips, dual-write, smoke and monitors. No global property state or grant reset is part of this migration.
9. **Observe and finalize.** After the client-approved recovery window and successful restore drill, remove only verified migrated BLOB rows in small batches. Record per-object proof. Do not DROP property_image_data while rollback rows remain. Keep no-store protected serving and existing API aliases permanently unless an explicit second migration changes them.

## 7. Validation matrix

| Scenario | Expected behavior |
| --- | --- |
| Anonymous approved cover | 200 image; cover survives admin relock. |
| Anonymous locked extra photo, guessed key | 403/404, never original bytes or bucket URL. |
| FREE listing extra photos | Free preview rules preserved; contact still requires sign-in. |
| Paid unlock, same owner other property | Requested property only; one current-cost deduction; other property remains locked. |
| Admin relock / restore | Extras/description/contact revoked; cover visible; admin restore costs zero. |
| Grant after pack expiry | Existing property grant remains; expired unused credits excluded. |
| Owner/admin staged preview | Authorized workspace fetch succeeds; another user and public path denied. |
| Archive, return, re-edit, deleted owner | Public photo fetch unavailable regardless of retained object. |
| Concurrent upload / invalid MIME / dimensions | Existing API/DB limits remain, including maximum ten. |
| Failed R2 put / failed metadata commit | No approved broken image; orphan cleanup scheduled; retry safe. |
| Missing R2 object / bound bucket unavailable | Verified retained D1 fallback or controlled 404; no access bypass. |
| Delete / retry / duplicate outbox | Idempotent cleanup, audited metadata, no accidentally reused key. |
| Backfill interruption / duplicate batch | Resume deterministically without duplicate photos or grants. |
| Rollback with new R2 uploads | All URLs still work; newest photos retained and backed up. |

Add local fake-bucket integration tests, then isolated staging checks. Current tests are SQLite/fetch mocks, not an R2 integration certification. No production mutation/load tests belong in documentation generation.

## 8. Backup, monitoring and rollback

Alert on failed object reads/writes, fallback usage, deletion retries, orphan bytes, migration progress and D1/R2 cost. Logs use IDs/request IDs, not credentials or private image contents. Keep usage notifications; they are not a spending cap.

For a failed cutover: disable R2 writes via the future rollout flag; retain dual-read serving; stop copy/cleanup jobs. For each changed row with retained matching D1 bytes, conditionally reset storage_backend to D1. Restore missing D1 BLOBs for R2-only new uploads from verified private objects before reverting to a reader that only knows d1/. Reconcile any upload/delete performed during the window. Keep objects and metadata until consistency is proven. Prefer forward repair over a whole-database restore, which would erase new payments and property unlocks and could conflict with deleted Firebase identities. If an actual restore is required, coordinate payment/provider/Firebase reconciliation and object manifests as a separate incident operation.

Do not attach bucket lifecycle expiry to published original prefixes. Cleanup of abandoned staging objects must check active references, current listing state, review/dispute holds and retention policy; an aged object is not automatically unused.

## 9. Completion and cost expectations

R2 migration is complete only after private serving, live/staging bindings, verified manifests, deletion retries, backup/restore, authorization regression and rollback gates pass. R2 charges depend on stored bytes, operations and account plan; check current pricing rather than promising zero cost. D1 row size, memory, subrequest limits and R2 operations still apply. External references verified for documentation: 26 October 2026.

- https://developers.cloudflare.com/r2/api/workers/workers-api-usage/
- https://developers.cloudflare.com/r2/api/workers/workers-api-reference/
- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/d1/reference/time-travel/


## Appendix I. Prioritized action register

### Vilha pending tasks and prioritized handover

Audit date: 26 October 2026, Asia/Kolkata. Source review plus safe local tests. No production/dashboard inspection was performed for this audit. Prior release records and merchant screenshots are historical evidence, not a fresh live status check. Do not implement these items as part of generating documentation.

## P0 — immediate credentials and operational readiness

1. **Rotate the Cashfree production credential previously exposed in chat and stored as a plain Worker variable.** Historical source: docs/DEPLOYMENT.md activation entries and merchant conversation. Rotation is not proven complete. Owner: client account administrator. Regenerate in Cashfree; store both CASHFREE_APP_ID and CASHFREE_SECRET_KEY as Cloudflare Secret bindings, not TOML vars. Update the webhook verifier together with the API caller. Check a signed dashboard probe and a legitimate order after rotation; do not copy credentials into tickets or this folder.
2. **Resolve Full KYC and UPI activation with Cashfree.** Merchant screenshot showed Full KYC required; support said documents were submitted 21 October and expected review by 24 October 2026. As of this 26 October audit, no later approval evidence exists. Ask support for the actual current status and missing requirements. Website whitelisting approval is separate. Do not classify this as a Vilha UI bug or promise a code patch can activate UPI.
3. **Complete a controlled real Cashfree purchase-to-credit check.** Production checkout is enabled in local configuration and was recorded enabled on 21 October; no completed real charge/credit delivery is evidenced. Client-operated payment only. Record an order/payment reference, amount, one credit-lot grant, dashboard balance and a single property unlock. Retry status, not another payment, after an ambiguous debit. Test cancellation, failure and the refund process in sandbox first. No payment was initiated by this documentation audit.

## P1 — engineering and reliability

4. **Bound listing/upload resource consumption (historical F-01 still present).** apps/api/src/index.ts creates listings/uploads without route rate limits. Paid-listing quota is optional. Add unconditional per-user draft/storage caps, per-user and per-IP throttles, payload streaming/early size checks and orphan cleanup. R2 migration alone does not solve abuse. Verify with local concurrency and capped-volume staging tests.
5. **Create a client-owned version-control and release baseline (F-17).** This checkout has no commits and no configured remote. Review for secrets; create a private repository, commit reviewed source, protect main, tag releases and record locked dependency versions. Existing deployment IDs are not a source-history substitute. Resolve a confirmed clean-install mismatch: apps/api/package.json declares @cloudflare/workers-types ^4.20251011.0, while package-lock.json resolves 5.20261012.1. See LOCKFILE_REVIEW.json. Do not claim npm ci was verified by passing tests on the existing node_modules installation.
6. **Repair and prove backups.** .github/workflows/backup.yml exists but cannot run from this uncommitted checkout. Its D1 export omits --env production although the production binding is environment-specific. Confirm private backup bucket, permissions and retention; correct the command in a future change, run it and perform a disposable restore drill. D1 Time Travel is not a Firebase-account or future R2-object restore.
7. **Finish payment operations.** Cashfree refund handling exists but merchant refund-event subscription was not available in the UI and is unverified. Verify a supported signed event/version with support. There is no refund-creation API or refund-reconciliation scheduler. Track PENDING/RECEIVED failures, add a safe scheduled reconciliation/retry queue, preserve amount/currency/reference validation and account-deletion guards. Do not silently grant credits on browser success.
8. **Verify owner-quota concurrency.** The quota is checked before the batch; conditional allowance UPDATE is not checked for meta.changes before property INSERT. A successful zero-row update may still permit a concurrent extra listing. Make reservation and creation atomic under concurrent D1 requests. Photo count has a DB trigger; the owner quota does not have an equivalent guard.
9. **Require verified email for sensitive actions and strengthen admin authentication (F-03/F-04).** Verification email is sent, but token email_verified is not enforced. No app-level MFA policy exists. Define required actions, adoption path and clear UI errors; confirm provider-side MFA settings independently.
10. **R2 migration: design and staged delivery only after approval.** Follow R2_MIGRATION_GUIDE.md. Current uploads always write D1 BLOBs; merely adding PHOTOS is insufficient. Keep the bucket private, retain Worker authorization and stable image URLs. Account for metadata/object atomicity, deletion and rollback for newly uploaded objects.

## P2 — defects and hardening

11. Remove or validate legacy /v1/admin/settings/:key and /v1/admin/plans routes; the newer management validators do not protect these old entry points. Retire legacy Razorpay mutation/verification paths only after historical record/provider obligations are settled. Its webhook still treats any pre-existing RECEIVED record as a duplicate; Cashfree correctly retries unfinished events.
12. Normalize malformed JSON to 400 on remaining legacy/profile/workspace handlers that await req.json without a catch. Image-order and Cashfree handlers already catch parse failures. Add targeted negative tests rather than copying old audit conclusions wholesale.
13. Resolve D1 unique-email provisioning conflicts safely. INSERT OR IGNORE and name truncation fix concurrent/long-name failures, but a different Firebase UID with an existing D1 email can still leave no row and return 401. Require verified identity and audited resolution; never relink accounts only by untrusted email text.
14. Clear private draft localStorage on logout or migrate it to an explicitly retained server/session draft. Browser photo re-encoding removes metadata only for the standard client; raw API uploads need server-side EXIF/GPS stripping or privacy review.
15. Replace deterministic contact-IP hashes with an HMAC and define retention. Restrict sensitive error logging and test redaction; the global logger includes exception.message.
16. Reconcile UI/config inconsistencies: public_cover_photo is editable but API intentionally always reports true; free_photo_count=0 is accepted but clamped to one; max_upload_bytes has a stale seeded DB value while the API uses Worker configuration. Document or remove obsolete settings rather than implying they take effect.
17. Improve payment-status UI for historical CAPTURED orders with expired subscriptions. The current polling loop sees active=false and can report awaiting confirmation although payment is already captured. Return/display paid-but-expired distinctly.
18. Confirm current security advisories for the installed lockfile in a separate approved dependency review; the 15 October development-tool audit is historical. Review unused @cloudflare/vitest-pool-workers, Vitest/toolchain upgrades and lockfile consistency. Do not infer current vulnerability counts from the old report.
19. Consider batching listingPhotos per result page and indexing observed access patterns. Current 24-result search can exceed the Free plan's 50-query invocation allowance, especially logged in; confirm actual account plan and staging query count. Use D1 statement statistics before optimizing.
20. Fix search input/SQL platform mismatch: locality is sliced to 100 characters, but Cloudflare documents a 50-byte LIKE/GLOB pattern limit. Bound UTF-8 pattern bytes including wildcards/escapes; test Unicode and long names on D1, not only SQLite.

## P3 — handover and improvements (recommendations, not implemented commitments)

21. Move the API to a client-owned custom hostname, protect preview deployments, separate Firebase development/staging identities and verify DNS/TLS/email DNS configuration. Historical F-08/F-10/F-11 require fresh infrastructure checks; no current TLS/DNS scan was run.
22. Establish logging/alerts for Cashfree callback failures, pending orders, D1 usage, upload storage and Firebase deletion retries. Add an audited operational runbook and client ownership of accounts/billing.
23. Decide how demonstration inventory may be used while paid checkout is enabled. Current sample IDs are labeled and may use ordinary credit unlocks and Vilha support contacts. Do not describe samples as genuine verified owner inventory; obtain a clear client content/charging policy and genuine owner authorization.
24. Optional future work: transactional email/SMS notifications, OTP/phone verification, maps/geocoding, search indexing, invoices/tax reporting, accessibility audit, continuous integration, automated browser tests and monitoring. None is implied implemented by this roadmap. In-app calling and masked calling were explicitly excluded in prior requirements.

## Historical findings reconciled

F-02 archived-photo leakage is fixed in current source: approved parent required and no-store headers. F-06 photo count race is guarded by migration 0020, but owner quota remains open. F-09 lack of staging is superseded by configured staging Worker/D1; preview protection remains unverified. F-13 is partially fixed. F-16 is fixed for Cashfree but remains relevant to the legacy Razorpay handler. Keep historical test failures in the evidence history without reporting them as fresh failures.

## Acceptance checklist for the receiving developer

Confirm account ownership, current deployment version, DB migration head, starter-credit value, FREE property inventory and current credit catalogue. Verify credentials without displaying them. Run safe local tests, then sandbox payment and access tests. Test backup restore in disposable staging. Obtain client sign-off on KYC/payment readiness, refund operation, sample inventory and data retention. Record unresolved items explicitly; do not reset balances/listings to match old demo reports.


## Appendix J. Audit integrity and limitations

SOURCE_HASHES.json records SHA-256 for every inspected non-secret source/evidence file. AUDIT_INVENTORY.json contains generated schema, route, function, query and report indexes. DERIVED_SCHEMA.sql is locally derived schema only. FOLDER_STRUCTURE.txt excludes dependencies/cloud-local state/build output and names private env files without reading values. The final verification compares these hashes after document generation. No remote provider console or production database was read during the audit. Test log timestamps are host output; the report date is the supplied Asia/Kolkata date, 26 October 2026.
