# Deployment and rollback

## Current release: 30 October 2026 - Security remediation

Production Worker `c6aa713a-a5db-4619-bad3-a48eb9e0fb80`, staging Worker `6604a3d9-11ee-44c7-9961-8ac0178adce8`, Pages `1f4aa4ea` (https://1f4aa4ea.vilha.pages.dev) serving https://vilha.in with entry `/assets/index-Di99K01x.js`. Migration 0024 applied to both databases. Client confirmed TOTP enabled before production MFA enforcement. No provider setting or secret was changed by deployment.

157 API tests (one opt-in identity test skipped), three backup tests and 23 browser fixture/decoder checks passed. Staging health, disabled sandbox checkout, authentication, invalid-JSON 400 and oversized-body 413 passed. Production health, Cashfree production checkout, protected 401 boundaries and exact deployed frontend asset passed. Read-only browser checks at 375px/1440px passed for home/search/plans/login, decoded the public property photo and confirmed account-security/admin sign-in redirects, without browser exceptions or API writes. Real authenticated MFA acceptance is client-operated; no identity, charge or refund was created for smoke testing.

Fresh encrypted export `vilha-2026-10-30T09-28-16.087Z.backup.enc` verified all 26 tables, foreign keys and photo recovery before migration. Counts preserved: 11 users, 31 properties, 82 photos (4,229,968 bytes), 35 payments, seven unlocks, 33 remaining credits and one support message. Migration cleared the old contact IP hash and placed the existing support record under a retention hold; it deleted no support/business records. New unheld support records have configurable retention.

Previous Worker `db17d40d-0bed-4690-8dcf-71e8694e8327`, Pages `20ffce61`. Keep additive migration 0024 on code rollback; never restore over subsequent customer activity. An older API would remove these security protections. Old browser approval requests without a revision are rejected until refreshed. Automated D1 backups still require the dedicated token/first run, and exposed Cashfree-key rotation is not proven. Evidence: [security release](security-remediation-20261030/production-release.json), [live browser checks](security-remediation-20261030/live-browser.json), [security guidance](SECURITY.md).

## Current release: 28 October 2026 — Production inventory and Cashfree readiness

Production Worker `db17d40d-0bed-4690-8dcf-71e8694e8327`, staging Worker `0ca90cf0-cbdb-412b-af06-afac8243b5cc`, Pages `20ffce61` (https://20ffce61.vilha.pages.dev), serving https://vilha.in with entry `/assets/index-DGcxFOPO.js`. Additive migration 0023 is applied in staging and production. Thirty sample listings were archived with audit entries; the other published listing, 11 accounts, 28 payments, seven unlocks, 33 remaining credits and 82 photos were preserved. A fresh encrypted export and isolated recovery test preceded retirement.

Cashfree approval is merchant-confirmed. Production checkout remains enabled in production mode. Both credential bindings are now Cloudflare Secrets; the existing key was preserved rather than rotated. Live reconciliation checked six orders with zero provider errors. Public Terms/Refund/Delivery and static HTML now reflect active Cashfree checkout; sample-inventory messaging was removed from About. Includes atomic listing capacity, batched photo reads, long-Unicode search, legacy-admin route retirement, redacted error logging, private-draft cleanup and dependency updates. Type checks, 131 API tests (one opt-in skipped), production builds, three recovery tests and mobile/desktop checkout/listing/safety browser scenarios passed. See [launch evidence and remaining external checks](launch-20261028/README.md).

Previous Pages: `3590c33a`; previous Worker source: `53d891ed-b82c-483e-b44f-a1aa04d6670b`. Migration 0023 moves allowance consumption into triggers: do not roll back to the old allowance-incrementing API unchanged, or it will double-charge listing capacity. A frontend-only rollback does not require a database restore. Keep retired samples archived and retain payment/credit history.

## Earlier release: 28 October 2026 — Demo guides

Published frontend Pages deployment `3590c33a` (https://3590c33a.vilha.pages.dev), serving https://vilha.in/demo with entry `/assets/index-CppOFiqp.js`. Demo appears beside Plans and provides six visual guides covering house buying, house renting, land buying and the three listing types. Includes 21 screenshots captured from the actual Vilha components, highlighted controls, progress, Previous/Next, image enlargement and existing-route Get Started links. Compact desktop navigation spacing accommodates long signed-in account names.

Validation: web TypeScript/production build passed; all six guides passed at 375/768/1024/1440px, plus long-account-name header checks at 1024/1440px. Live read-only browser checks passed at 375/1440px for navigation, buying/listing guides, image loading and final search/authentication redirects without overflow or JavaScript errors. All 21 production screenshots match the build byte-for-byte. Evidence: `docs/qa-demo/live.json`, screenshots and local check reports. No API Worker deployment, database migration, payment setting change or real account/property/payment mutation was performed. Details: [Demo documentation](DEMO.md).

Previous Pages deployment: `7a4a6ef5-e20c-4ad0-af57-3832d11d35b3`. A frontend-only rollback can restore that deployment; keep the existing Worker and database in place.

## Release: 26 October 2026

Cashfree reconciliation and upload safety are deployed: production Worker `53d891ed-b82c-483e-b44f-a1aa04d6670b`, staging `d44c2c9e-46ae-442a-990e-85bd708dbc6f`, Pages `7a4a6ef5`. Migration 0022 is applied in staging and production. Live scheduled reconciliation checked five orders without provider errors. See [release evidence and rollback](reliability-20261026/README.md). Historical checkout/provider statements below apply only to their dated releases.

## Release 18 Oct 2026: per-customer admin credit adjustments

Admin > People > Adjust credits adds/removes credits for a selected customer/owner account. Migration `0015_admin_credit_adjustments.sql` adds the adjustment/removal ledgers and atomic balance/audit triggers. Added credits are non-expiring; removals leave property unlocks and pack expiry unchanged. Duplicate requests are idempotent and cannot overdraw the balance.

Applied the migration to staging, deployed staging Worker `fa02717d-56b6-493f-a1f6-892997197674` and verified health/catalogue/authentication. Then applied production migration, deployed Worker `5a5fa061-0798-41af-8d4a-c9e7cd2b63e0` and Pages `940b8bb9` (https://940b8bb9.vilha.pages.dev). Previous production Worker `bdb20179-9545-4e59-bcc6-75daa40da062`; Pages `3230d483`. Pre-migration bookmark `0000010f-00000000-00005108-60baf99d638d0527a1f72fd39a6e2ae5`.

Validation: type checks, 66 API tests, web/API builds and ten mobile/desktop browser fixture scenarios passed. Fixtures cover adding five credits, removing three, rejecting an excessive removal and displaying the error inside the modal. Production read-only checks verify the new admin bundle/controls and 401 without authentication. Database checks match the pre-deploy baseline: 10 credit lots, 36 remaining credits, 4 existing property unlocks and 0 adjustments. No real customer balance was changed during deployment/testing. Checkout remains disabled.

The migration is additive. A coordinated frontend/API rollback may leave the new ledger and triggers in place; do not delete executed adjustments or reset balances during rollback. Evidence: `docs/qa-property-credits/admin-credit-adjustment-*.png` and the test report.

## Follow-up 18 Oct 2026: starter credits for reset accounts

User explicitly requested that previously reset accounts also receive 4 default credits. Executed `scripts/grant-reset-starter-credits.sql` against production after local SQLite validation. It targets only INITIAL lots with total=0/remaining=0, sets each to total=4/remaining=4 and writes one audit record per account. Running it again grants nothing; spent starter allowances and purchased lots are preserved. This supersedes the earlier release note that existing accounts remain at zero. No API/frontend deployment is required for live balance data.

## Release 18 Oct 2026: property-based credits and permanent property unlocks

Replaces owner/phone-based contact allowances and global free-owner selections with per-property costs, signup credits and property-specific unlocks. Migration `0014_property_credits.sql` applied to staging then production. Staging Worker `0eede2a9-a689-46c4-9554-1aea4e771b27`, Pages `d48aee39`; staging live mobile/desktop smoke passed before production. Production Worker `bdb20179-9545-4e59-bcc6-75daa40da062`, Pages `3230d483` (https://3230d483.vilha.pages.dev), serving https://vilha.in. Previous production Worker `16bc2cac-c1c2-498b-92ac-d58586ca8f55`, Pages `b5931db2`.

After each new API deployment, executed `scripts/retire-owner-credit-settings.sql`: removes the owner-selection table, cap triggers, owner-limit setting, introductory-validity setting and obsolete automatic photo-listing count. Historical purchases/subscriptions/contact ledgers are retained for audit and cannot unlock properties. Property FREE flags are preserved. Initial credits default to 4 for newly created accounts; existing reset sample accounts retain zero. No payment activation or charge was performed.

Pre-migration production Time Travel bookmark: `00000108-00000000-00005108-1b60db10d0eca99296fcb0a8cf461349`. Before/after listing checks match: 30 properties, total price_minor 6528200000, total area_sqft 120689, description length total 7305; one explicit FREE listing, `sample-rent-01`. All 10 users and 22 payment records remain. After cleanup: zero owner-selection tables/settings, initial-credit setting 4. Stored cost for a FREE property is its fallback paid cost; the API always exposes effective cost 0 while FREE.

Validation: type checks, 62 API tests, web build and Worker dry run passed. Ten mobile/desktop fixture scenarios passed, including independent unlocks and credit balances, FREE badges, exact success message, admin controls and simulated checkout. Production read-only smoke passed for the credit catalogue, privacy/protected images, FREE property flags/costs, authentication and plans at 375px/1440px without overflow/browser exceptions. Evidence: `docs/qa-property-credits/` and `docs/qa-property-release/`; implementation: `docs/PROPERTY_CREDITS.md`. Actual Razorpay charges remain unverified and checkout stays disabled.

Rollback requires a coordinated schema/data plan: the former API requires the removed selection table, and an old API would ignore the new property grants/debits. Do not simply roll back the Worker or restore the entire database after new credits/unlocks have been created. Preserve the new ledger and coordinate any reverse migration explicitly.

## Release 17 Oct 2026: Free access card and admin contact capacity

Applied `0013_free_owner_contact_limit.sql` to staging and production. Staging Worker `2c76e2ee-9dbb-4c39-96c3-6d7b7c1fa653`; production Worker `16bc2cac-c1c2-498b-92ac-d58586ca8f55`; production Pages `b5931db2` (https://b5931db2.vilha.pages.dev). Previous production Worker `cedc6bc2-ec5b-4c94-a662-36f27ff0a230`; Pages `1a4f4ef6`. Pre-migration bookmark `000000fa-00000000-00005107-69cb904f7edaa475cb1974f9ff0e1db8`.

Public Plans shows Free access with the actual free-owner count. Admin Plans/People show selected count/capacity; Settings exposes Free owner contact limit, separate from photo-preview counts. The default cap is 4; no owners selected automatically. Database triggers enforce capacity and prevent unsafe reductions. Migration preserves larger existing selections. Production read-only verification confirms cap 4, selected 0, active subscriptions 0; no old access restored. Checkout remains disabled.

Validation: 71 API tests, type checks, frontend/API builds and 10 fixture browser scenarios at 375px/1440px passed, including cap editing. Staging health/config/catalogue passed. See `docs/qa-contact-packages/` and `docs/qa-contact-release/` for evidence. Rollback API/frontend together if necessary; leave additive setting/triggers in place rather than restoring database data.

## Release 17 Oct 2026: clearer contact messages

Pages production `1a4f4ef6` (https://1a4f4ef6.vilha.pages.dev), replacing `7c471279`. Contact access hides a zero free-owner count and replaces admin-selection explanations with plain-language no-plan/remaining-contact messages. A denied unlock shows an informational notice and relevant plan/support links, including an accurate coming-soon message while checkout is disabled. The plan introduction is simplified. No API, database, payment setting or entitlement change.

Validation: type checks and frontend production build passed; 10 fixture browser scenarios passed at 375px and 1440px, including no-plan guidance, simulated recharge, contact unlock and admin controls. Evidence: `docs/qa-contact-packages/`. Previous Pages deployment can be used for a frontend-only rollback.

## Release 17 Oct 2026: sample subscription reset and recharge verification

The user explicitly requested removal of old sample subscribers' access and old plans. Applied migration `0012_plan_archival_and_access_revocation.sql` to staging and production; deployed staging Worker `9732f040-37d7-45df-b79b-53b7214ea343` and production Worker `cedc6bc2-ec5b-4c94-a662-36f27ff0a230`. Pages remains `7c471279`; frontend assets are unchanged. Previous production Worker: `e457c16d-c39b-4244-b5cd-c13394295024`.

Executed the explicitly requested one-time `scripts/reset-sample-subscriptions.sql` on staging and then production. Production verification: 0 active subscriptions, 0 valid contact passes, 5 archived legacy plans, 5 current plans, 22 existing orders marked access-revoked. Silver and Gold subscriptions now show EXPIRED. All 9 users, 30 listings and 22 payment records remain. Archived plans are excluded from the admin catalogue and edits; revoked orders cannot grant access through delayed captures. Fresh orders retain normal activation. No refund or provider-side cancellation was issued.

Validation: 70 API tests, type checks, frontend/API builds and 8 fixture browser scenarios passed. Covers all package prices/credits/durations, activation, duplicate callbacks, repeat purchase, expiry and reset. Staging live smoke passed at 375px/1440px. Evidence: `docs/qa-contact-packages/` and `docs/qa-contact-release/`. Checkout remains disabled; actual Razorpay charging was not exercised.

Pre-change production Time Travel bookmark: `000000f5-00000000-00005107-ccb14fd77b5a218c93d195c3d1f0fd75`. The schema additions are compatible with the prior code, but rolling back the Worker alone removes the delayed-capture revocation guard. Keep the guard in any rollback while old orders exist; do not automatically restore revoked subscription access or rerun this reset after fresh purchases.

## Release 17 Oct 2026: global admin-selected free owner contacts

Replaces per-account introductory contacts with one shared free-owner selection. All other owners require paid access; existing paid benefits remain. Deduplication uses owner account ID, never phone number. Descriptions, prices and amenities remain freely browsable. The selection starts empty; configure it in Admin > People > Make contact free.

- Production pre-migration Time Travel bookmark: `000000ee-00000000-00005107-2b962e084ea294a6b6ff4a57d020d5c8`.
- Applied additive migration `0011_shared_free_owner_contacts.sql` to staging and production. Historical passes, grants, subscriptions and payments are retained.
- Staging Worker `c0cb6f24-33a1-4185-a58e-3462a952498f`; Pages `33d3d868`. Mobile/desktop live preview checks passed before production.
- Production Worker `e457c16d-c39b-4244-b5cd-c13394295024`; Pages `7c471279` (https://7c471279.vilha.pages.dev), serving https://vilha.in. Previous production Worker `1d28f37a-2c7e-4887-9998-24736f047e34`; Pages `27e520ea`.
- Type checks, 64 API tests, web/API builds and six fixture browser scenarios passed. Live smoke evidence is in `docs/qa-contact-release/`. Checkout remains disabled.
- Post-deploy read-only counts: 9 users, 30 properties, 2 subscriptions, 22 payments, 0 selected free owners.
- A rollback to the prior API would restore introductory access. Coordinate API/frontend rollback deliberately; the additive table can remain. Do not restore the database or delete historical ledger rows as part of a code rollback.

## Required client access

Use invitations, not shared passwords: GitHub repository collaborator/admin; Cloudflare scoped member access; Firebase project member; Razorpay developer access; domain/DNS access if DNS is outside Cloudflare. Secrets are entered with provider consoles or `wrangler secret put` in a protected terminal.

## Provision

1. Create three D1 databases and three private R2 buckets: development, staging and production. Create a separate private backup bucket.
2. Replace all `REPLACE_*` IDs and example origins/domains in `apps/api/wrangler.toml`.
3. Apply staging migrations with `npm run db:migrate:staging`; inspect results before production.
4. Set Worker secrets separately for staging and production: `FIREBASE_PROJECT_ID`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `TURNSTILE_SECRET_KEY`, and temporarily `ADMIN_BOOTSTRAP_TOKEN`.
5. Build the frontend with production `VITE_*` values and deploy `apps/web/dist` to Pages.
6. Deploy Worker with `npx wrangler deploy --env production --config apps/api/wrangler.toml`.
7. Connect the apex domain to Pages and (optionally) `api.<domain>` to the Worker. Preserve MX, TXT and unrelated DNS records. Keep the R2 bucket private: no custom domain and `r2.dev` disabled. Photos are served only through the Worker's `/v1/images/*` route, which enforces unlocks and admin locks; a public bucket domain would bypass those checks.
8. Add final domains in Firebase Authorized Domains and configure the Razorpay webhook URL. Start in Razorpay test mode. Live keys require explicit client confirmation.

## First admin

Generate a high-entropy, one-time bootstrap value in a protected terminal, set it as a Worker secret, sign in with the intended client-admin Firebase account, then call `POST /v1/bootstrap` with `x-bootstrap-token`. Confirm the D1 role and immediately delete `ADMIN_BOOTSTRAP_TOKEN`. This endpoint refuses to run after any admin exists.

## Rollback

Pages and Workers retain deployment versions; redeploy the last known-good version first. Never reverse a destructive migration blindly. Obtain a D1 Time Travel bookmark before migrations. If data restoration is necessary, export the current damaged state, confirm the target UTC timestamp/bookmark with the client, then run `wrangler d1 time-travel restore`. This overwrites the database and requires explicit approval.

## Release 14 Oct 2026 (frontend rebuild + API fixes)

Pre-release state recorded on 14 Oct 2026:
- Production D1 Time Travel bookmark: `00000036-00000000-00005104-b890c5cdba1ffcb9745dd501b2ffe569`
- Previous Pages production deployment: `c554779b` (https://c554779b.vilha.pages.dev)

Migration `0006_contact_and_public_cover.sql` is additive only (new `contact_messages` table, two indexes, one setting inserted if missing). Run from the repository root:

```sh
npm run check
npx wrangler d1 migrations apply vilha-staging --remote --env staging --config apps/api/wrangler.toml
npx wrangler d1 migrations apply vilha-production --remote --env production --config apps/api/wrangler.toml
npx wrangler deploy --env production --config apps/api/wrangler.toml
npm run build -w @vilha/web            # uses apps/web/.env.production
npx wrangler pages deploy apps/web/dist --project-name vilha --branch main
```

Smoke test: `/health`, `/v1/config`, `/v1/properties`, then open https://vilha.pages.dev on a phone and desktop, sign in, open a property, send a test contact message and check it under Admin → Messages.

Rollback: Pages → Deployments → `c554779b` → "Rollback to this deployment"; Worker → `npx wrangler rollback --env production --config apps/api/wrangler.toml`. The migration does not need reverting (old code ignores the new table). Only if data were damaged: `npx wrangler d1 time-travel restore vilha-production --env production --config apps/api/wrangler.toml --bookmark=<bookmark>` (overwrites the database — client approval required).

## Connecting vilha.in (DNS)

The `vilha.in` zone is active on Cloudflare, but its apex and `www` records still point to the Hostinger parking IPs, so the Pages custom domains show "CNAME record not set". In Cloudflare dashboard → vilha.in → DNS → Records:

1. Note any MX / TXT (SPF, DKIM, DMARC, verification) records — leave them untouched.
2. Delete the `A`/`AAAA` records for `vilha.in` (`@`) and `www` that point to Hostinger parking addresses.
3. Add `CNAME @ → vilha.pages.dev` (proxied) and `CNAME www → vilha.pages.dev` (proxied).
4. Pages → vilha → Custom domains: both should change to Active within minutes (re-check if needed).
5. Optional API domain: Workers → vilha-api-production → Settings → Domains & Routes → add custom domain `api.vilha.in`, then set `VITE_API_URL=https://api.vilha.in` in `apps/web/.env.production`, rebuild and redeploy Pages.
6. Firebase console → Authentication → Settings → Authorized domains: confirm `vilha.in` and `www.vilha.in` are listed.

## Release 14 Oct 2026 (evening): house/land only, free-to-view, admin controls, logo, photo quality

- Production D1 Time Travel bookmark before migration 0007: `00000051-00000000-00005104-d0aa74dbcf064a4e165ee32b8bfcbbb5`
- Previous Pages production deployment: `1b9599cf`; previous Worker version: `e08387a2-e339-48b9-89aa-b72a8cd3fcac`
- Applied `0007_free_properties_and_owner_controls.sql` to production (not yet to staging). It adds `properties.free_preview`, `users.listing_restricted`, the `owner_listing_limit_enabled` setting, updates the free-plan text, and converts existing `Apartment` listings to `House`.
- Deployed Worker version `60625d00-d7b4-4605-b67a-f7033de024bd` (`MAX_UPLOAD_BYTES=1400000`) and Pages deployment `c9cb90ba`.
- Rollback: Pages → Deployments → `1b9599cf` → Rollback; `npx wrangler rollback --env production --config apps/api/wrangler.toml`. The old code ignores the new columns. Restoring the apartment type would need the Time Travel bookmark above (overwrites later data — client approval required).

- 14 Oct 2026 (late): admin listing deletion. Worker version `acd4413d-ad20-460c-bab3-11cdf0ba3bb9`, Pages deployment `f3ab9eeb`. CSP now allows Cloudflare Web Analytics (`static.cloudflareinsights.com`, `cloudflareinsights.com`), which Cloudflare injects on the vilha.in custom domain. vilha.in and www.vilha.in are Active on Pages.

- 16 Oct 2026: house facing and open sides. Migration 0008 (two nullable columns) applied to production; Worker version `852f86c9-b080-4903-a8b8-f812b25782d2`; Pages deployment `d291ef12`. Not yet applied to the staging database.

- 16 Oct 2026 (night): rental terms, amenities, nearby places, wishlist hearts and compare. D1 Time Travel bookmark taken before migration 0009: `000000bf-00000000-00005106-e90102e51635edb34df7d0e2b7893d4f`. Migration 0009 (nine nullable columns and one index) applied to production; Worker version `c7176981-810b-4761-974a-80e74b3701a0`; Pages deployment `1a25d87a`. Demo values written to the 30 `sample-*` listings only (`scripts/sample-data/sample-extra-details.sql`). Not yet applied to the staging database. Rollback: Pages → Deployments → `d291ef12` → Rollback; `npx wrangler rollback --env production --config apps/api/wrangler.toml`. The previous code ignores the new columns, so the migration does not need reversing.

- 17 Oct 2026: search filter column scrolls on its own (website only). Pages deployment `9cf1f863`.

- 17 Oct 2026: published the Razorpay checklist updates to Pages production deployment `d15eb710` (https://d15eb710.vilha.pages.dev). Includes supplied proprietor/address, proprietor grievance contact, dedicated complaint section/footer link, Razorpay privacy disclosure and readable public support email. Previous production deployment: `1bd33b86-9e4a-42de-ac2f-3fdaf1c968d8`. Verified all six live policy/contact HTML pages on https://vilha.in. Checkout remains disabled; no Worker deployment, database migration or payment activation was performed. Pre-deployment validation: type checks, 48 API tests, frontend build and Worker dry run passed. Evidence: `docs/qa-razorpay-deployment/`. Rollback through Pages to deployment `1bd33b86` if required.

## Release 17 Oct 2026: unique owner contact packages

- Pre-release production D1 Time Travel bookmark: `000000e0-00000000-00005107-a8687cba72ced5f9239829bdb8a134bf`. Previous Worker: `25195f9e-c310-49b9-a725-73754e948388`; previous Pages: `d15eb710-1db3-4866-88eb-d9b0c938acc8`.
- Applied outstanding staging migrations 0006–0010, deployed staging Worker `c57b90b0-5b3a-4be2-907b-5961145eb494` and Pages preview `48629a11` at https://contact-packages-staging.vilha.pages.dev. Staging CORS now allows that actual preview origin. Verified catalogue, free-introduction validity, disabled checkout, authentication requirement and plan layout at 375/1440px.
- Applied production migration `0010_owner_contact_packages.sql`, then deployed Worker `db48fce7-799e-45f3-a95f-e36d6a73e2c1` and Pages `00ab199c` (https://00ab199c.vilha.pages.dev), serving https://vilha.in.
- Keeps all old payment/subscription records and snapshots existing benefits. New packages: ₹49/2 owners/24h, ₹99/5/72h, ₹149/8/120h, ₹249/15/240h and ₹349/20/360h, taxes included. Every account receives four introductory contacts once with 30-day validity from first unlock.
- Payment collection stays disabled in both environments. Real Razorpay checkout/webhook delivery was not exercised. Release evidence: `docs/qa-contact-release/`; implementation: `docs/CONTACT_PACKAGES.md`.
- Post-release production smoke passed for the catalogue, tax-inclusive prices, contact limits/durations, introductory validity, authentication requirement, private address/contact fields and protected original images. Plans passed live at 375/1440px with no overflow or browser exceptions. Database counts matched the pre-release baseline: 9 users, 30 properties, 2 subscriptions and 22 payments; both existing subscriptions have preserved-term snapshots.
- Rollback must coordinate API/frontend and catalogue state: old active plan IDs were `diamond`, `free-explorer`, `gold`, `platinum`, `silver`. Migration deactivates those and adds five `OWNER_CONTACTS` plans. Restore appropriate old catalogue visibility and disable new packages only after reviewing post-release purchases/grants; retain new ledger/history. Do not restore production data or reverse schema changes without the required explicit authorisation.

## Release 17 Oct 2026: sample contact controls

Pages deployment `bac2989e` (https://bac2989e.vilha.pages.dev), replacing `00ab199c`. Sample property pages display Call, WhatsApp and Send enquiry as disabled buttons, including disabled mobile contact controls. The large sample notices are replaced by a compact Sample listing label. Backend sample restrictions remain in place; no API deployment or migration was required. Frontend type check/build passed. Live verification evidence: `docs/qa-sample-contact/`.

## Release 17 Oct 2026: enabled contact actions with credit unlock

At the owner's request, Pages deployment `766334ed` (https://766334ed.vilha.pages.dev) replaces `bac2989e`. Call, WhatsApp and Send enquiry are enabled before unlocking and initiate sign-in/authorised credit unlock; phone/WhatsApp navigation occurs only after successful access. Enquiry opens the message form after authorisation and does not send a message automatically. The explicit unlock button remains available. No backend or database changes were required. The owner confirmed genuine owners will create their own real listings; current sample records retain backend contact restrictions and cannot consume contact credits. The sample-owner support number is not used as a genuine owner contact in the interface. Frontend build and six fixture browser scenarios at 375/1440px passed, including contact-action unlock and no automatic enquiry. Live evidence: `docs/qa-enabled-contact/`.

## Release 17 Oct 2026: sample contacts enabled under normal credits

The owner explicitly requested removing the sample-only contact restrictions. Deployed staging Worker `41d71f2d-311a-4100-ac37-06772dbbce08`, then production Worker `1d28f37a-2c7e-4887-9998-24736f047e34` and Pages `27e520ea` (https://27e520ea.vilha.pages.dev). Previous production Worker: `db48fce7-799e-45f3-a95f-e36d6a73e2c1`; previous Pages: `766334ed`. No migration or record edits were needed. Sample prefix no longer blocks unlock, hides an authorised number, or stops call/WhatsApp/enquiry actions. Existing sign-in, owner-credit deduplication, allowance, expiry, self-contact, missing-phone and publication checks remain. Sample labels remain and sample WhatsApp messages identify themselves as sample testing. All current samples share one owner and the Vilha support number; this was explained before the change. Checkout stays disabled.

Validation: type checks, 60 API tests, web/API builds, staging health/authentication smoke and six fixture browser scenarios at 375/1440px passed. New regression tests verify sample unlock, one credit across that owner's listings, successful authorised enquiry and expiry enforcement. Live smoke evidence: `docs/qa-sample-unlock/`. The sample restrictions described in previous release entries are superseded by this release.

## Release 18 October 2026: admin property locks and scrolling

Pre-migration D1 bookmark: `00000112-00000000-00005108-73c4edda9e89ed670837302174e1f53c`. Prior production Worker `5a5fa061-0798-41af-8d4a-c9e7cd2b63e0`, Pages `940b8bb9`.

Applied additive migration `0016_admin_property_locks.sql` to staging and production. Staging Worker `06f2813a-ee9a-42cc-bf33-559319240c6f`; production Worker `77ca58b2-e45c-44d5-98d8-9d396eb23c57`. Admin unlock records are paginated/searchable and support individual manual locks with no refund. Versioned re-unlocks atomically charge the current listing cost. Public-facing actions scroll to the explicit unlock button without spending credits. Fresh/login navigation starts at top, history navigation restores after async content loads.

Before/after production counts agree: 30 properties, 4 unlocks, 36 remaining credits, 0 manually locked grants and 0 currently FREE-flagged properties. The current FREE selection was preserved; it was not changed to a historical snapshot. All 4 existing unlocks received history entries. Price sum 6528200000, area sum 120689 and description length sum 7305 unchanged. No live user was manually locked or charged in verification. Checkout remains disabled. Do not roll back to an API that ignores lock state once administrators start locking access; retain migration and history.

Published Pages `329356ba` (https://329356ba.vilha.pages.dev), serving https://vilha.in. Production serves frontend entry `/assets/index-BmJ4-oO5.js`. All 71 API tests, 10 fixture browser scenarios at 375/1440px, type checks and final web/Worker builds passed. Evidence: `docs/qa-property-credits/` and `docs/qa-admin-property-locks/live.json`.

Post-release live smoke passed: current credit catalogue, current admin FREE selection, anonymous contact/address/photo protection, member authentication, and responsive plans at 375/1440px without browser exceptions. Evidence: `docs/qa-property-release/production.json`.

## Release 18 October 2026: public cover, admin restore and user unlock list

Pre-migration D1 bookmark: `0000011a-00000000-00005108-3a85165c959e00ef607b2907749ea7b2`. Previous production Worker `77ca58b2-e45c-44d5-98d8-9d396eb23c57`, Pages `329356ba`.

Applied additive migration `0017_admin_access_restore.sql` to staging and production. Staging Worker `98c39772-54e9-4606-9a1c-179620830d81`; production Worker `66055981-609d-4224-bfd9-258132c1cdfe`. Covers remain public after manual locks, even with legacy cover-off or per-photo PAID settings. Additional images and contacts remain locked. Restore access is admin-only, version-checked, audited and charges/refunds zero credits. Users have a separate paginated Unlocked properties section and account-menu link.

Before/after counts match: 30 properties, 37 remaining credits, 5 grants, 1 manually locked grant, 6 unlock-history events, 0 current FREE flags. No real user was locked/restored/charged by testing. Validation: 74 API tests, type checks, production frontend build, Worker dry run, staging health/auth checks and 10 fixture browser scenarios at 375/1440px. Checkout remains disabled. Retain the additive schema and history during any rollback; older APIs do not implement the current restoration/cover behavior.

Published Pages `a57f480d` (https://a57f480d.vilha.pages.dev), serving https://vilha.in with entry `/assets/index-Cwy2H0LK.js`. Focused live smoke passed public cover metadata/original delivery, contact privacy, authentication on the new endpoints, and final admin/dashboard assets. Evidence: `docs/qa-admin-property-locks/cover-restore-live.json`.

## Release 18 October 2026: top shortcuts and protected descriptions

Previous production Worker `66055981-609d-4224-bfd9-258132c1cdfe`, Pages `a57f480d`. No database migration or record edits are needed. Staging Worker `0d150a86-7378-49aa-90c7-bedffee0d6b9`; production Worker `1f2a3246-0a87-46f9-b2e7-f677dbb3c996`.

Adds Unlocked properties beside Free to view in the Properties quick categories and homepage shortcuts. Categories wrap on mobile. Paid full descriptions now use the existing property entitlement in every public serializer; locked responses omit the text and flag descriptionLocked. Descriptions, additional images and contacts return with an eligible unlock or admin restoration. Covers/prices/amenities and FREE access remain public. Locked pages show a compact prompt; Call/WhatsApp/enquiry actions appear only with access. Prompt/photo/mobile actions scroll to the explicit unlock button without spending credits.

Validation: 76 API tests, type checks, production web build, Worker dry run, staging description-access smoke and 10 fixture browser scenarios at 375/1440px passed. Existing admin restore, credit adjustment, simulated payments and FREE behavior remain covered. Checkout stays disabled. Existing descriptions and balances are unchanged in the database; the serializer controls disclosure.

Published Pages `a0e90f8c` (https://a0e90f8c.vilha.pages.dev), serving https://vilha.in with entry `/assets/index-CeWX9ATr.js`. Focused live smoke passed the description access policy, visible top shortcut without horizontal swiping, guest sign-in routing, locked prompts, hidden contact actions, prompt focus and responsive layout at 375/1440px without browser exceptions. Evidence: `docs/qa-description-release/live.json` and screenshots in that directory.

## Release 18 October 2026: synchronized admin account deletion

Pre-migration D1 bookmark `00000122-00000000-00005108-0253f5dbf8bce7d762f7f88d09d4fe5f`. Previous production source Worker `1f2a3246-0a87-46f9-b2e7-f677dbb3c996`, Pages `a0e90f8c`. The new server-only Firebase credential was provisioned before code deployment using the dedicated deletion-only service identity, then tested against one temporary QA identity which was removed. No private credentials were written into the workspace or browser bundles.

Applied additive migrations `0018_account_deletion.sql` and `0019_deleted_account_guards.sql` to staging and production. Staging Worker `929b7d00-d387-4481-8c6f-91bcb1484cab`; production Worker `3d5c7180-e247-453b-9967-21815699ad9b`. Staging intentionally has no production Firebase deletion credential while it shares the same Firebase project; unauthenticated requests are denied and deletion without a configured credential fails closed before changes.

Production D1 counts before/after migration match: 10 users, 30 properties, 22 payments, 33 remaining credits and 6 property unlock grants. Deletion requests remain zero. No real user/profile was deleted by deployment or tests. The People action confirms the user and owned-listing count, blocks/archives immediately after a deletion request, deletes Firebase, then anonymizes the retained relational stub and removes it from People. Provider failure remains pending and retryable. Payment/audit/spending history stays. Tombstones/SQL guards prevent old-session recreation, reactivation and republication. See ACCOUNT_DELETION.md for behavior and integration details.

Validation: 87 API/security tests, one live Firebase provider integration, type checks, web/Worker builds, targeted marketplace tests after final SQL guards, staging health/auth smoke and 10 fixture browser scenarios at 375/1440px pass. Checkout remains disabled. Do not restore a database backup to resurrect profiles whose Firebase account has already been deleted; the systems must remain consistent. Retain deletion tombstones and guards during any source rollback.

Published Pages `a581db4b` (https://a581db4b.vilha.pages.dev), serving https://vilha.in with entry `/assets/index-D6sBCHXN.js`. Final live checks passed health, admin authentication on People/deletion, deployed confirmation/retry UI assets, preserved public description/contact rules and disabled checkout. No real member was deleted in release verification. Evidence: `docs/qa-account-deletion/live.json`; provider/UI behavior details: `docs/ACCOUNT_DELETION.md` and `docs/qa-property-credits/report.txt`.


### 18 October 2026 - House and land listing forms

Applied additive migration 0020 to staging and production. Production recovery bookmark: `0000012c-00000000-00005108-c32e4220386630b446a6ef4312d4add0`. Staging Worker `958f9d63-c66a-4d9d-9db5-ca3f32f227da`; production Worker `faf7249a-8dde-4171-a651-43bebe098666`; Pages `af62ab0b` (https://af62ab0b.vilha.pages.dev), serving https://vilha.in. Entry `/assets/index-DZNVP7Ab.js`. Previous production Worker `3d5c7180-e247-453b-9967-21815699ad9b`, Pages `a581db4b`. Older code ignores the additive columns; do not restore D1 merely to roll back code.

House sale/rent gain Front View / House Entrance. Land sale gets one uploader, dedicated required and optional land fields, original area-unit preservation, generic photo labels, detail/review/compare display and land-specific filters. Complete photo ordering saves selected covers. The existing 10-photo limit is also enforced transactionally by a database trigger. Existing design, approval and property-credit access rules stay in place. Details: PROPERTY_LISTINGS.md.

Before/after counts and aggregates match: 10 users, 30 properties, 22 payments, 6 unlock grants, 33 remaining credits, 80 photos, sort-order sum 70, prices 6528200000, area 120689, description length 7305, free flags 0. The existing 30 properties are currently archived; no listing was published by this deployment. Current admin-configured initial credits are 1 and were not changed. Checkout stays disabled. Evidence: `docs/qa-land-listings/live-checks.json`.

Validation: type checks and production builds passed; 95 API/security tests passed, one unrelated opt-in live Firebase deletion test skipped. All ten existing credit/recharge/admin/scroll fixture scenarios passed at 375/1440px. New house sale/rent and land form, optional fields, cents conversion, photo uploads, new/saved cover selection, review and filters passed at both sizes. Staging and production health, filtered search, authentication and deployed assets checked. No real listing, payment, unlock or user was created/deleted by the tests.


### 20 October 2026 - Recover deleted automated sample owner listings

User requested recovery after deleting the generated sample-owner profile. Verified all 30 sample properties were ARCHIVED under the deleted UID, previously approved at their current revision, with all 80 published images and data blobs retained. Recovery bookmark: `00000147-00000000-0000510a-bfa40d4f38004af1463988d1b0a9bacc`.

Ran `scripts/sample-data/recover-deleted-sample-owner-20261020.sql` once on production. Created replacement synthetic sample profile `vilha-sample-owner-20261020` (Vilha Sample Owner; no Firebase login/password), transferred only the original sample-* properties and matching photo ownership, restored their previously approved unchanged revisions, and recorded 30 per-property audit entries. The old deletion tombstone remains COMPLETE and old profile remains blocked/anonymized. Existing description, photos, prices, area, free labels and unlock grants were retained. New profile received its automatic default 1 credit from the existing new-user trigger; existing users' credits were not adjusted. Total credits became 34; grants remain 6.

Live search reports 30 published sample listings; cover accessibility and locked descriptions verified. Labels still identify demonstration properties and sample contacts remain the historical Vilha support number. No code/hosting deployment was required; recovery is live in D1. Evidence: `docs/sample-recovery-live.json`.


### 20 October 2026 - Cashfree public website readiness

Updated public Home, About, Privacy, Terms, Refund, Service delivery and Plans to describe Vilha's digital information offering and Cashfree onboarding/integration as pending. Corrected credit-expiry/property-access wording and unused-purchase refund eligibility. Added an explicit About explanation of sample inventory. Identity, address, contacts, plan prices, free labels, samples, balances and actual unlock behavior remain unchanged. Static policy/home HTML includes the same disclosures.

Staging Worker `6c48f11b-7e21-41c6-8c25-f821b9efa93e`; production Worker `fd21ff1c-d884-4811-939c-d43675cd68f4`. Pages `284b38cd` (https://284b38cd.vilha.pages.dev), serving https://vilha.in with `/assets/index-DG5-gvsg.js`. Prior production Worker `faf7249a-8dde-4171-a651-43bebe098666`, Pages `af62ab0b`. No D1 migration or data mutation was performed by this release. Recovery of the sample owner earlier today is documented separately above.

Both API environments explicitly select CASHFREE with checkout false. A new server guard refuses new orders for CASHFREE or unknown providers even with the enable flag and legacy Razorpay keys present. Existing historical processing remains. This release does not implement Cashfree checkout; merchant approval, credentials, provider-specific adapter/webhooks/credit activation and sandbox validation remain required before real payments. See CASHFREE_READINESS.md.

Validation: web/API type checks and builds passed, 96 API/security tests passed (one unrelated opt-in live Firebase deletion test skipped), and eight public pages passed browser checks at 375/1440px before publication. Seven live static HTML pages checked for current assets, Cashfree status and readable business/support details. Browser evidence and final live report: `docs/qa-cashfree-release/`. Public production config confirms CASHFREE and paymentsEnabled=false. No orders, messages, sign-ins or payments were made during release verification.

### 21 October 2026 - Cashfree payment integration (checkout disabled)

Applied additive migration 0021 to staging and production. Final staging Worker f96eb4f1-fe74-4aa6-bf64-4afbc6a93e37; production Worker d14efbe5-6fb5-4117-b07d-36ee1c4c10e1; Pages ce46d4a2 (https://ce46d4a2.vilha.pages.dev), serving https://vilha.in with entry index-BB9OiXci.js. Recovery bookmark 00000165-00000000-0000510b-7fd5d0a2f4553825663d1e2f91e4a1ea. Public config confirms CASHFREE, production mode and paymentsEnabled=false. Production health, deployed Cashfree SDK loader, signature rejection and public assets checked.

Implements real provider order creation, hosted checkout, authenticated status reconciliation, signed payment/refund webhooks, atomic credit activation, member/admin provider references and phone collection. This supersedes the previous entry saying the Cashfree adapter is unimplemented. Full check: 112 API tests passed, one unrelated opt-in skipped, type checks/builds passed. Final Cashfree tests: 17 passed. Six Cashfree and ten existing regression browser scenarios passed at 375/1440px. Existing script wording updated for server confirmation. No real provider checkout/charge was tested. Merchant domain approval and webhook setup are pending; checkout remains disabled.

Before/after production counts match: 31 properties, 82 photos, 22 payments, 7 unlocks and 33 remaining credits. All 22 historical order references preserved. Free labels and admin initial-credit settings unchanged. Deploy used --keep-vars to retain existing dashboard bindings; never copy exported credential values into source. Details and outstanding setup: CASHFREE_INTEGRATION.md.

### 21 October 2026 - Enable Cashfree production checkout

Merchant confirmed vilha.in domain approval and supplied the saved 2026-01-01 webhook endpoint list. Enabled only production PAYMENT_CHECKOUT_ENABLED=true in tracked Wrangler configuration and deployed Worker 6e8b05fd-2dd6-48d0-874f-fcfdcd4f1a3b using --keep-vars. Staging/development remain disabled. Live config confirms CASHFREE, production and paymentsEnabled=true; unauthenticated order creation remains rejected. All 17 Cashfree tests passed. No real order or charge was created during activation verification. A customer-operated INR49 purchase is the next end-to-end check; actual provider checkout, signed success delivery and real credit activation remain unverified. Duplicate NOTIFY_URL and explicit endpoint events are handled idempotently. Refund event subscription was unavailable in the merchant UI and is not claimed configured. Existing balances/listings were not changed. Merchant will replace the exposed dashboard credential later; no credential value is included in source.

- 3 Nov 2026: main admin. D1 bookmark before migration 0026: `00000a7d-00000000-00005118-f4c995d6d189bdcc49c43e2e16826a27`. Worker `544ff20a-c348-4c18-bfdb-4a145a29181d`, Pages `fb43e20f`. Main admin set to vilha.in.official@gmail.com. Also: demo page redesign, plans layout, dialog centring, My plan crash fix, account security tidy-up (Pages `6eee4788`).

- 3 Nov 2026: enquiries "delete for me". D1 bookmark before migration 0027: `00000a80-00000000-00005118-444460413b05d691843c130173123aad`. Worker `b0fefcfc-04b7-41b1-94d0-e8e7cd499b07`, Pages `0b5d9a55`. Deleting hides a conversation for that participant only; a new reply restores it; when both delete, the enquiry and replies are removed.

- 3 Nov 2026 (mobile UX): logo boot loader replaces the plain-text fallback flash (text kept for no-JS readers); policy pages get In short / Contents / contact card; footer tidied (2 columns on phones); demo step bar is sticky with swipe and arrow keys; signed-in phones get a bottom tab bar and a one-time welcome guide (not for admins). Pages `c4925ae5`.

- 3 Nov 2026: owner referral & rewards (docs/REFERRALS.md). D1 bookmark before migration 0028: `00000a8a-00000000-00005118-4221a4333ea3b0a88a862c82ec0afe21`. Worker `d2d0a73c-34b0-49fe-8f3d-26f93b43dfc3`, Pages `2edca744`.

- 3 Nov 2026: Refer & Earn opened to all signed-in members (was owners/admins only) and added to the account menu. Pages + Worker redeployed.

- 3 Nov 2026: photos to R2. Production Worker binds PHOTOS to the private bucket `vilha-bucket` (r2.dev public URL disabled). New uploads are stored in R2 as `r2/<owner>/<property>/<image>.<ext>` and published in place; legacy D1 photos (`d1/<id>`) keep working until moved with Admin → Settings → Photo storage (copies, verifies size in R2, then deletes the D1 copy; strips legacy metadata, closing S-09 for stored photos; audited as PHOTOS_MOVED_TO_R2). Photo/listing deletion also removes R2 objects. Retired unused /v1/admin/overview and /v1/admin/properties/pending (audit F-07). Worker `2b708993-eb22-423d-899b-de17243451c5`, Pages `155c164f`. Staging has no bucket and keeps using D1.

- 3 Nov 2026: listing-submitted pop-up; Admin → Messages Reply by email / WhatsApp; Photo storage breakdown and "Remove unused files from R2" (audited UNUSED_PHOTOS_REMOVED). Worker `0ab8c995-031f-4ce5-ad0f-a427e0b084b3`, Pages `4983b552`.

- 3 Nov 2026: public read rate limit (Cloudflare Workers rate-limit binding PUBLIC_LIMITER, 600 GET/min per IP, 429 RATE_LIMITED with Retry-After). Worker `fde3d15d-bd52-4675-88e4-69180d2de65e`.


- 4 Nov 2026: security audit fixes (audit run-1). Photo storage ceilings (max_owner_upload_bytes, max_total_upload_bytes) now apply to R2 uploads, checked from property_images.bytes before storing (OWNER_STORAGE_LIMIT / TOTAL_STORAGE_LIMIT, 409). Admin reward cancel rebuilds featured_until/promoted_until from the rewards still REDEEMED, fixing stacked rewards and the redeem/cancel race. Provisioning step 7 now says to keep the R2 bucket private (confirmed: no custom domain, r2.dev disabled). D1 bookmark before release `00000b5e-00000000-00005119-8c401db338ce57d8511afefd9f51499d`. Worker `3cf4762c-51fe-49d8-9b90-ec08daec7d90`.

- 4 Nov 2026: business address on the website changed to "6 Kesavan Street, Near LIC, Villupuram, Villupuram District, Tamil Nadu 605602, India" at the client's request (apps/web/src/lib/policies.ts; Contact, About, Privacy, Terms, Refund and Delivery pages). The Cashfree merchant record still holds the old address and must be updated by the client. Pages `dac98f09`.

- 6 Nov 2026: admin tools. **Apply migration `0029_admin_tools.sql` before deploying the API** (`npx wrangler d1 migrations apply vilha-production --remote --env production --config apps/api/wrangler.toml`); it adds `listing_reports`, `property_views`, `admin_promotions` and list indexes. Admin list endpoints (`/v1/manage/listings|users|payments|subscriptions|activity`) now return `{items,total,page,limit}` with server-side `search`/`page`/`limit`; new endpoints `/v1/manage/stats`, `/v1/manage/revenue`, `/v1/manage/export/payments|users` (CSV), `/v1/manage/members/:uid` (+ `/profile`), `/v1/manage/listings/:id/details|promotion|stats`, `/v1/manage/reports`, public `POST /v1/properties/:id/reports`; `/v1/config` returns `siteNotice`. Property page views are counted per India day. Referral reward cancellation now also keeps admin-granted promotion days. See ADMIN_MANUAL.md "Admin tools". Tests: 203 passed, 1 skipped; browser check of all features on desktop and phone against the local harness.
