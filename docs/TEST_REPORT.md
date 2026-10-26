# Test report

## Current verification: 26 October 2026

124 API tests passed, one optional real-identity test skipped; three backup tests and 20 browser fixture scenarios passed. Type checks/builds passed. Actual Cloudflare recovery verified all 26 tables, photo bytes and Time Travel in a disposable database, then deleted it. Live Cashfree scheduled reconciliation checked five orders without errors. No real payment was made. See [complete evidence and remaining checks](reliability-20261026/README.md). Historical failures/results below retain their dates.

## Admin adjustments for individual customers (18 October 2026)

66 API tests, type checks, frontend production build and Worker dry run passed. New tests cover admin-only access, input/account validation, selected-customer isolation, audit reasons/amounts, duplicate/conflicting operation IDs, removals across paid/initial lots, preserved expiry/unlocks, ignored expired credits, insufficient funds, and concurrent removals/unlocks without overdrawing.

Ten mobile/desktop fixture scenarios passed at 375px/1440px. Admin checks now add five credits (2 to 7), remove three (7 to 4), reject a removal of 99, display the server error inside the form and preserve the balance after cancellation. Existing property isolation, FREE labels, credit-pack activation and uploads also passed. Evidence: `docs/qa-property-credits/report.txt` and `admin-credit-adjustment-*.png`. Fixtures do not modify real customers. Staging health/catalogue and the unauthenticated adjustment boundary passed.

After production deployment, live checks passed for the served admin build/add/remove controls, property credit configuration and 401 without authentication. Database totals are unchanged by this deployment: 36 available credits across 10 lots, 4 prior unlocks, 0 manual adjustments. The feature is ready for the administrator to apply to a selected account.

## Property-based credit system (18 October 2026)

62 API tests passed after replacing the superseded owner-based tests with property-credit scenarios. Type checks, frontend production build and Worker dry run passed. Coverage includes preserved property data/FREE flags, one-time configurable signup credits, independent unlocks for the same owner/phone, accurate cost deductions, costs spanning multiple lots, repeated/concurrent unlock safety, no-credit FREE access, property-specific photos and enquiries, private-field isolation, all five purchased packs, duplicate captures, unused-credit expiry, permanent unlocks, refunds and reset-order replay protection.

Ten fixture browser scenarios passed at 375px and 1440px. They verify visible costs and FREE labels, the exact success message, saved unlocks, another property remaining locked, available credits, simulated checkout activation, insufficient-credit guidance, admin signup-credit/cost/FREE controls and uploads. Evidence: `docs/qa-property-credits/`. No real charge, Firebase account or recipient message was created by these fixtures. Checkout remains disabled; actual Razorpay payment collection is not verified.

Post-deployment production smoke passed for the credit catalogue, original-image/contact/address privacy, authentication, zero-cost FREE access and plans at 375px/1440px. An additional real-site browser check verified FREE badges on every result of the free-only search and on the preserved `sample-rent-01` detail page at both widths; anonymous phone numbers remain hidden and there is no horizontal overflow. Evidence: `docs/qa-property-release/production.json`, `preservation.json`, `free-search-*.png` and `free-detail-*.png`. Before/after database totals match for all 30 properties and their prices, areas and description lengths; all 10 users and 22 payments remain. The old owner-selection table and cap setting are absent.

## Free access count and admin capacity (17 October 2026)

71 API tests, type checks, web build and Worker dry run passed. Added regression coverage for admin-only cap updates, input ranges, concurrent selection capacity, idempotent selections, live selected-count reporting, refusal of unsafe reductions with full transaction rollback, zero capacity and capacity increases. The test D1 adapter now serializes batches to match D1 rather than attempting nested SQLite transactions.

Ten fixture browser scenarios passed at 375px/1440px, including the Free access card and changing/saving the contact limit through Admin Plans > Edit free limits. Existing unlock, checkout, no-plan, photo and upload checks also pass. Evidence: `docs/qa-contact-packages/report.txt` and screenshots. Staging migration/Worker and health/config/catalogue checks passed before production rollout.

## Clearer contact messages (17 October 2026)

Frontend type checks/build passed. Ten fixture browser scenarios passed at 375px/1440px. New no-plan checks cover the plain-language balance, informational plan-required guidance, support link and continued protection of phone numbers; the raw backend eligibility error is hidden. Existing simulated checkout, purchased-credit unlock, admin controls and uploads also passed. Evidence: `docs/qa-contact-packages/report.txt` and `no-plan-375.png` / `no-plan-1440.png`. Backend unchanged; prior 70 API tests remain the latest backend validation.

## Current package purchase and sample reset verification (17 October 2026)

**70 API tests passed**, type checks, frontend build and Worker dry run passed. New parameterized tests exercise every current package (49/99/149/249/349 rupees), provider order amount/currency, verified callback without premature activation, signed capture activation, duplicate-event idempotence, exact owner-credit limit and validity, purchase blocking until exhaustion, immediate repurchase after exhaustion, protected contact/photo expiry and accurate expired payment status. Reset regression checks revoked access, hidden/immutable archived plans, ignored late captures for old paid/pending orders and successful fresh activation after reset. Existing refund, signature and mismatched-amount tests also pass.

**Eight fixture browser scenarios passed** at 375px and 1440px, including simulated checkout, delayed confirmation, access-balance refresh and using a newly purchased credit. No real provider order, charge, account or recipient message was created. Evidence: `docs/qa-contact-packages/report.txt`. Actual Razorpay charging remains unverified because production checkout is disabled.

After production deployment/reset, live smoke passed for catalogue prices/limits, free-owner configuration, anonymous contact/address privacy, protected original photos, authentication and responsive plans at 375px/1440px with no overflow or browser errors. Read-only database checks confirm 0 active subscriptions, 0 valid contact passes, 5 archived old plans and 5 current plans; all users/listings/payment history retained. Evidence: `docs/qa-contact-release/production.json` and `sample-reset.json`.

## Shared free owner selection (17 October 2026)

Latest validation: **64 API tests passed**, type checks, web production build and Worker dry run passed. Regression cases cover identical free selection across customer accounts, no new introductory allowance, ignored historical introductory grants, distinct owner accounts sharing one phone, one credit across the same owner's properties, no credit charge for selected owners, selection removal, preservation of paid unlocks and admin authorization/validation. Six fixture browser scenarios passed at 375px/1440px, including admin free/paid contact toggles, contact unlock/enquiry, photo controls and uploads. Fixture messages are intercepted locally.

Staging live checks passed before production deployment. Production live checks also passed for the new config/catalogue, anonymous browsing and protected photos/contacts, authentication, and plans at 375px/1440px with no overflow or browser exceptions. Initial production browser navigation timed out twice; the subsequent unmodified full smoke run passed. Read-only live reports/screenshots are in `docs/qa-contact-release/`. Real Razorpay checkout remains disabled and was not exercised.

Latest sample-contact follow-up (17 October 2026): **60 API tests passed**, type checks and production builds passed. Added coverage for sample unlocks, deduplication across the same sample owner, successful authorised enquiries, and denial after expiry. Six phone/desktop fixture browser scenarios also passed; sample IDs are used to verify that clicking Send enquiry unlocks access, reveals phone links, and subsequently submits the message only after the user enters it and presses Send. Provider calls and fixture messages are intercepted locally, not sent to real recipients.

## Owner contact packages (17 October 2026)

- Web/API type checks passed. API tests: **59 passed** across four files, including the real SQL migrations.
- New coverage: four lifetime introductory credits with 30-day validity from first use, unique-owner counting across properties, repeat/concurrent unlocks, exhaustion and expiry, missing numbers/samples/self contacts, repurchase after exhaustion, final tax-inclusive package prices, order snapshots through admin edits, idempotent captures and refund revocation.
- Privacy coverage: protected originals rejected for unauthorised, expired and refunded access; anonymous search/detail/compare and saved responses omit locked original URLs; authenticated photo responses use private/no-store caching; private address/coordinates stay absent even after a contact unlock. Archived images return 404.
- Migration test verifies existing subscription names/modes and expiry survive the transition without replacing legacy subscriptions.
- Six browser scenarios passed at 375px and 1440px using fixture authentication/API responses: plans, explicit contact unlock and balance/expiry display; admin package creation and per-photo visibility; all seven owner photo-upload categories. No horizontal overflow or browser exceptions. Evidence: `docs/qa-contact-packages/`; script: `scripts/qa-contact-packages.mjs`.
- Provider responses in API/browser tests are mocked. Real Razorpay checkout/webhook delivery remains unverified, and payment collection stays disabled. No production migration or deployment has been performed for this feature release.

Implementation and rollout notes: [CONTACT_PACKAGES.md](CONTACT_PACKAGES.md).

Deployment follow-up: staging and production releases completed on 17 October 2026. Applied migration 0010 to production, Worker `db48fce7-799e-45f3-a95f-e36d6a73e2c1`, Pages `00ab199c`. Read-only deployed smoke checks passed for the five-package catalogue, tax-inclusive prices, 30-day introduction, disabled checkout, authentication requirement, anonymous contact/address privacy and protected originals. Live plans passed at 375px and 1440px with no horizontal overflow or browser exceptions. Evidence: `docs/qa-contact-release/production.json` and `staging.json`. No real purchases or contact-credit consumption were performed during deployment smoke tests.

Date: 14 October 2026 (frontend rebuild and API fixes)

## Automated — passed

| Check | Command | Result |
|---|---|---|
| Type checks (web + API) | `npm run typecheck` | Passed |
| API integration tests against the real SQL migrations (SQLite) | `npm test` | 31 / 31 passed |
| Production builds (Vite + Wrangler dry-run bundle) | `npm run build` | Passed |
| Browser QA, 375 / 768 / 1440 px | `node scripts/qa-browser.mjs` | 32 / 32 checks passed |

API tests cover: admin-only management routes, listing ownership isolation, quota enforcement, archive/restore, private-photo visibility before/after approval, plan editing rules, approved-only search, filter sorting and malformed input, LIKE wildcard escaping, cover-photo setting, locked details for visitors, favourite state, config and localities endpoints, profile name/phone validation, contact storage/validation/rate limiting, webhook signature rejection, duplicate-capture idempotency, amount mismatch rejection, late failure after capture, and late capture after refund.

Browser QA runs the public pages against the real local Worker and local D1 seeded with labelled QA fixtures (`scripts/qa-seed-local.mjs`): home, hero search, search pagination/filters/chips, mobile filter drawer, mobile menu, property detail (locked), unknown property, 404, `/premium` redirect, plans, legal and auth pages, and contact form submission. Signed-in screens (owner dashboard, listing editor with area-unit conversion and validation, admin review/publish and every admin tab) use a mocked Firebase sign-in and fixture API responses, because the Worker correctly rejects tokens not signed by Google. Every page is checked for horizontal overflow and console errors. Screenshots are in `docs/qa` (fixture data, not real records).

Defects found and fixed by this QA: mobile menu invisible (backdrop-filter containing block), heading colours overriding white text on dark backgrounds, dashboard rendering 920px wide on phones, single-photo gallery leaving an empty column, password field accessible name including the "Forgot password?" link.

## Production smoke test (14 Oct 2026, after deployment)

Migration 0006 applied to production D1; Worker version `e08387a2-e339-48b9-89aa-b72a8cd3fcac`; Pages deployment `1b9599cf`. Verified on https://vilha.pages.dev in Chromium at 375 px and 1440 px: home, search, plans, contact, login, `/premium` → `/plans` redirect, 404 page and a real listing detail page (locked state) all render; no horizontal overflow; no console errors (CSP does not block anything). API `/health`, `/v1/config`, `/v1/properties` and `/v1/localities` respond correctly. Migration 0006 has not yet been applied to the staging database.

## Not yet verified (requires live services or permissions)

- Real Firebase sign-in, Google popup and password-reset email in the browser against the deployed site.
- Razorpay test-mode order → checkout → webhook → activation (needs Razorpay test keys as Worker secrets and the webhook URL configured).
- Turnstile (no site/secret keys yet).
- Custom domain `vilha.in` (DNS still points to the Hostinger parking page).
- R2 photo storage and photo backup/restore drill (R2 not enabled on the account).
- Scheduled D1 export workflow (needs GitHub repository secrets).
- Real-device testing on iOS Safari and Android Chrome.

## Search filter scrolling (17 Oct 2026)

Problem reported: on laptops, scrolling over the filter column moved the property list instead, and the lower filters could not be reached (the rent filters are about 1,550px tall, the column was pinned to the screen and could not scroll). Fix: the desktop filter column is sized to the space left on screen and scrolls on its own; while it has more filters than fit, scrolling over it never moves the results; when everything fits, the page scrolls as usual. The phone/tablet filter drawer also keeps its scrolling to itself.

- Browser QA: 58 / 58 checks passed (new check: wheel over the filters reaches the last filter with the results unchanged on desktop, and the drawer scrolls without moving the page on phone and tablet).
- Live check on https://vilha.in with a real mouse wheel at 1024×700, 1280×600, 1366×768, 1440×900 and 1920×1080, on Rent a house, Buy a house, Buy land and All: last filter reachable, results never moved; after scrolling the list down, the filter column stays pinned below the header and inside the screen.

## Rental terms, amenities, nearby places, wishlist and compare (16 Oct 2026)

- API tests: 47 / 47 passed (`npm test -w @vilha/api`). New: every detail stored and returned for a house for rent (amenities in fixed order, distances rounded); only applicable details kept for sale houses and land, and cleared on edit; invalid values rejected (impossible dates, negative deposit, unknown tenant/age/parking/amenity/place, duplicates, distances over 100 km); database CHECK constraints; every new search filter, including that "Anyone" listings match Family and Bachelors searches and that junk filter values are ignored; compare returns at most four published properties in the order asked, skips drafts and unknown ids, and exposes no private fields; saved list returns details and cover photo.
- Browser QA: 55 / 55 checks passed at 375, 768 and 1440 px (`node scripts/qa-browser.mjs` against local wrangler + Vite). New: property page shows rental terms, amenities (with available/not available) and nearby distances, and "Not Specified" when blank, with no amenities section for land; rent filters (family, pets, deposit) narrow results and house-only filters are dropped from a land search link; the wishlist heart sends visitors to sign in, and for signed-in users turns red/white through the API; compare: add while browsing, limit of 4 with a message, side-by-side table, remove one, clear all, add from a property page; listing editor rental terms (rent only), floor, parking, amenities and nearby places, shown correctly on the review step and hidden when switching to sell.
- Production smoke test: compare endpoint returns the sample rent house, sale house and land with the right details and no private fields; family + pets filter returns the three matching sample rent houses; https://vilha.in/, /compare and a property page return 200 and serve the new build.

## Evening release (14 Oct 2026)

New API tests: the free-to-view set is identical for a second account (fake-account protection); admin-chosen free set and its limit; house/land only and land sale-only; unlimited owner listing until the limit is enabled; listing restriction (create blocked, browsing allowed, admin exempt); plan create/delete rules (free plan and purchased plans protected; owner plans hidden until enabled); image dimension parsing against real browser-encoded JPEG/PNG/WebP files plus VP8/VP8L headers; tiny-photo upload rejected and dimensions stored.

New browser checks: logo loads; guided home search (rent + budget); land and free-to-view filters; free property asks visitors to sign in while other properties point to plans; plain-language header and menu links; listing editor offers only House/Land and keeps land sale-only; admin overview cards open People/Payments/Listings; Stop listing; create and delete plans; owner-limit setting.

Production smoke test after deployment: `/v1/config` reports `freeProperties` and the 1.4 MB limit; both live listings are houses marked free-to-view; plans carry audiences; https://vilha.pages.dev home, land search and a property page render at 390px and 1440px with no overflow and no console errors; `/logo-mark.png` is served (273×144 PNG).

## Admin property locks and scrolling (18 October 2026)

71 API tests pass. Added coverage for admin-only paginated unlock records; individual pair locks; unchanged credit balances; photo/preview/contact/enquiry protection; active-unlock list/count; duplicate and concurrent re-unlocks; current costs spanning paid/starter lots; immutable spending history; stale lock versions; insufficient balance; FREE-label preservation and zero-cost FREE re-unlock. Type checks, frontend production build and Worker dry run passed. Browser fixture checks include locked-action scroll without unlock requests, explicit button charging, login top and Back restoration, and admin locking at 375/1440px. No real user was locked during testing; checkout remains disabled.

## Cover lock fix, admin restoration and user unlock list (18 October 2026)

74 API tests and type checks pass; web production build and Worker dry run pass. Cover visibility tests cover anonymous and locked users, disabled legacy cover settings, a cover marked PAID, staged images, and matching detail/search/compare/favourites/image-original authorization. Additional photos and contacts stay locked. Restoration tests cover admin-only access, missing/invalid/stale requests, zero available balance, no charge/refund, duplicate retries, version increments and one audit event. The member unlock-list tests cover isolation, pagination, current access, archived listings, restoration and absence of private contact/address fields.

Fixture browser checks at 375/1440px include the separate Unlocked properties section, disabled cover-visibility control, lock then restore actions and confirmation. Existing scrolling, explicit credit spending, simulated recharge and photo upload scenarios are retained. Real payment collection remains disabled.

## Top unlocked shortcuts, protected descriptions and hidden contact actions (18 October 2026)

76 API tests, type checks, production web build and Worker dry run pass. New tests verify that paid descriptions are withheld from guest/member detail, search, compare and favourites responses; individual unlocks restore only that property; FREE, owner/admin and unlocked lists retain descriptions; manual locking hides them and admin restoration exposes them without charging again. Staging API smoke passed the public metadata/access policy.

The browser fixture suite verifies the homepage shortcut, the top Properties quick-category link, locked-description prompt, absent Call/WhatsApp/enquiry controls before access, prompt/mobile/photo scrolling without spending credits, and description/contact visibility after explicit unlock. Existing admin lock/restore, credit adjustment, simulated recharge, FREE and upload checks are retained.

## Admin deletion across Firebase and Vilha (18 October 2026)

87 API/security tests pass, with one additional opt-in real-provider test passed separately. The real test creates a uniquely named temporary Firebase identity, deletes it using the production deletion service identity, verifies absence and verifies an absent-user retry. No real customer/admin is deleted. Unit coverage includes permission checks, self/admin protection, missing credentials without side effects, tombstones before provider calls, provider failure/retry, anonymization/removal from People, archived listings, no republication, revoked current and late credits, immutable profiles, retained spending/audit history, duplicate completion and rejection of previously valid tokens before profile provisioning.

Type checks and web/Worker builds pass. Ten fixture browser scenarios at 375/1440px pass, including deletion confirmation/cancel, zero request on Cancel, pending-provider failure, disabled Unblock, Retry deletion and successful removal. Existing property unlock, scrolling, credit, simulated payment and photo controls remain covered.


### 18 October 2026 - House and land form release

95 API/security tests passed; one unrelated opt-in provider deletion test skipped. Eight land integration tests cover required/optional validation, exact-unit storage, public serialization and description privacy, filters, legacy client edits, type conversion, photo categories, ten-photo insert protection, complete owned cover ordering, approval and additive migration preservation. Full type checks and web/API builds passed.

Browser fixtures at 375px and 1440px passed for house sale/rent front-view categories, land-only upload, collapsed optional details, exact cents conversion, saved payload, photo upload, selecting a new cover over existing photos, changing to another saved cover, review details and land filters. Existing ten credit/recharge/unlock/manual-lock/admin-deletion/scroll scenarios also passed. Evidence: `qa-land-listings/report.txt`, `qa-land-listings/land-details-375.png`, `qa-land-listings/land-details-1440.png`, `qa-property-credits/report.txt`.

Live deployment/assets, health, unauthenticated owner rejection, disabled checkout, filtered search and production preservation aggregates verified. Existing production listings are archived, so live public property details cannot be exercised without changing publication state; detailed property rendering/serialization is covered by fixtures and API tests. No publication flags were changed. Release IDs and recovery bookmark are in DEPLOYMENT.md.


### 20 October 2026 - Cashfree website readiness

96 API/security tests passed; one unrelated opt-in live Firebase deletion test skipped. Added an integration regression for selected CASHFREE/unknown providers remaining closed even with enabled checkout and legacy keys: no upstream call, order or payment record. Web/API type checks and builds passed.

`qa-cashfree-release.mjs` checks eight public routes at 375px and 1440px: new provider disclosures, no stale customer-facing Razorpay wording, correct credit validity/refund usage language, policy footer links, five disabled paid packs, no horizontal overflow, no page exceptions and no checkout requests. Local preview's read-only test proxy adjusts CORS only in the test browser; the production API allowlist is not widened. Seven live HTML pages also verified without JavaScript. Evidence: `docs/qa-cashfree-release/local/`, `docs/qa-cashfree-release/live/`.

No Cashfree sandbox or live charge was attempted; a Cashfree payment adapter is not part of this website-readiness release. Checkout remains intentionally unavailable pending account approval, credentials and a separately validated integration.
