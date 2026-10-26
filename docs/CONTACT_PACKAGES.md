# Owner contact packages

Superseded on 18 October 2026 by the property-based credit system. See [PROPERTY_CREDITS.md](PROPERTY_CREDITS.md). The owner selections, caps and deduplication rules below are historical and no longer grant access.

## Free access visibility and admin limit

Plans now displays a Free access card with the actual available free-owner contact count. Admin Plans shows selected count versus capacity, with shortcuts to Settings and People. In Admin Settings, Free owner contact limit accepts 0-1000, independently of Listings with free photos and Free photos on other listings. Migration `0013_free_owner_contact_limit.sql` initializes the limit to 4 (or the existing selected count if greater). It does not automatically select owners or grant per-account credits.

Choose individual owners using People > Make contact free. A database trigger enforces the global cap atomically, including concurrent selection requests. Another trigger rejects reducing capacity below the selection size; remove owners first. Selection/settings changes remain audited. Public counts include only eligible active owners with a phone and published listing, whereas the administrative selected count includes all selected records so inactive owners still occupy capacity until removed. Every property of one selected owner shares free contact access, and all users see the same set.

## Customer wording

Contact access shows remaining paid contacts in plain language. Accounts without a plan see "You don't have a contact plan yet" instead of zero counters or admin-selection rules. A zero shared free-owner count is hidden. PLAN_REQUIRED is presented as an informational notice with a View plans link; while checkout is disabled, it explains that plans will be available soon and provides Contact support. Access and credit rules are unchanged.

## Sample subscription reset requested on 17 October 2026

The owner subsequently requested removing all existing sample subscription access. Migration `0012_plan_archival_and_access_revocation.sql` adds plan archival and explicit payment access revocation. The one-time `scripts/reset-sample-subscriptions.sql` expires existing active subscriptions and all contact passes, archives Free Explorer/Silver/Gold/Platinum/Diamond, and marks existing orders as access-revoked. Their receipts and historical grants remain; late capture callbacks cannot restore access. Fresh purchases are unaffected. Archived plans are excluded from public/admin catalogues and cannot be reactivated through the editor. This supersedes the earlier promise to retain these sample subscribers' benefits.

All five current packages passed simulated order, signature verification, signed capture, duplicate capture, exact credit-limit, repeat-purchase and expiry tests. Browser fixture tests cover checkout, delayed server confirmation, refreshed balance and subsequent contact unlock at 375px and 1440px. Payment-status polling now checks expiry immediately, without depending on scheduled cleanup. Checkout remains disabled in production; no real Razorpay payment was taken or certified by this verification.

## Current model: shared free owner selection

Deployed to https://vilha.in on 17 October 2026: Worker `e457c16d-c39b-4244-b5cd-c13394295024`, Pages `7c471279`, migration `0011_shared_free_owner_contacts.sql`. Checkout remains disabled pending payment approval.

The owner approved replacing introductory credits with a global admin-selected free contact set. Descriptions, prices, amenities and approximate localities remain free to browse. Every signed-in account can contact the same selected owners free, and all other owners require an eligible paid package or a still-valid purchased legacy plan. There is no new-account allowance and no 30-day introductory balance. Historical introductory pass/grant rows remain for audit but no longer grant access. Existing paid benefits remain valid.

Admin → People → Make contact free / Make contact paid controls the selection. An owner must be active, have a contact number, and have a published listing before being selected. The selection starts empty; no owner is chosen automatically. Removing an owner from the free set revokes free access while preserving any valid paid unlock. Free contact selection does not grant access to package-only photos or expose private addresses. Sign-in is required before contact numbers are returned.

Deduplication remains by owner account ID. Several properties from one owner require one paid contact credit; distinct owners sharing a phone number remain separate. Phone numbers never merge entitlements or propagate a free selection across accounts. This resolves the shared-phone case without switching to per-property charges.

Migration: `0011_shared_free_owner_contacts.sql`. Verification: 64 API tests, including multiple customer accounts receiving the identical free set, no newly minted introductory credits, ignored historical free grants, shared-phone isolation, zero credits charged for selected free owners, selection removal, paid-grant preservation, and admin permissions/validation. Mobile/desktop fixture QA exercises both admin selection and removal.

The older introductory-credit rules below are historical and superseded by this section.

Implemented and deployed on 17 October 2026. Migration `0010_owner_contact_packages.sql` was applied before the production API and frontend, following staging verification. Production Worker: `db48fce7-799e-45f3-a95f-e36d6a73e2c1`; Pages: `00ab199c` (https://00ab199c.vilha.pages.dev), serving https://vilha.in. Razorpay checkout remains disabled. See `docs/qa-contact-release/` for deployment smoke evidence.

## Earlier model (superseded where noted above)

- Everyone can browse descriptions, price/rent, amenities and approximate locality without spending credits. Full private address and optional coordinates are never included in public or seeker responses, even after unlocking a contact. The owner can choose to share directions directly by call or WhatsApp.
- Every account, including existing accounts, gets four introductory unique-owner contacts once. After the owner delegated the free-period decision, the selected default is **30 days from the first successful free unlock**. Using all four credits blocks new free owners, but those four contacts remain accessible until the same expiry. Logging in, expiry and changing admin settings never replenish an existing allowance.
- Paid packages: ₹49 / 24 hours / 2 owners; ₹99 / 72 hours / 5 owners; ₹149 / 120 hours / 8 owners; ₹249 / 240 hours / 15 owners; ₹349 / 360 hours / 20 owners. Displayed prices include applicable taxes.
- Unlocking is explicit and backend enforced. It counts `owner_uid`, not property ID or phone. Atomic conditional inserts plus a unique `(pass_id, owner_uid)` constraint prevent duplicate and concurrent overspending. Listing views never consume credits. An existing eligible unlock also covers that owner's other properties.
- Contacts become inaccessible when the pass granting them expires or its subscription is refunded. A new eligible unlock is required after expiry. No credits carry over, no daily reset, no automatic renewal and no two-minute timer.
- Paid credits are used before introductory credits, with earlier-expiring eligible packages first. A new package may be bought after paid credits are exhausted even if its photo/contact validity has not ended. Already unlocked owners remain accessible through their original unexpired pass. Package-only photo access remains valid until package expiry even after contacts are exhausted.
- Existing unlimited subscribers retain their original expiry and access. Migration snapshots historical subscription names/modes and order terms. New orders snapshot name, mode, price, duration and allowance so later admin edits do not change purchased terms. Existing old plan rows are retained but are no longer offered in the new catalogue.
- Direct phone and WhatsApp links appear only after authorisation. There is no masked calling or in-app calling service.
- Follow-up requested on 17 October: sample listings now use exactly the same credit-unlock and enquiry flow as other approved listings. Their sample labels remain. The current 30 sample records share `sample-owner` and the Vilha support number, so unlocking that owner consumes one contact, not 30. Their number remains hidden before authorisation. This supersedes earlier release notes describing sample contact restrictions.

## Admin and owner controls

Settings separately control the number of listings with free photo defaults, the number of free photos on other listings and cover defaults. People controls the global free owner contact selection. Introductory-credit settings are retired. Existing paid passes retain their validity snapshot. Listing review provides a per-photo choice: default, visible free, or package only. Explicit choices take priority over listing/default allowances.

Protected original images are excluded from unauthorised API responses. The image endpoint independently checks listing publication, current package eligibility and photo settings, including when a caller already knows an image URL. Authenticated responses and originals use private/no-store caching. Restricted-photo tiles use a blurred neutral placeholder without downloading the original. Previously downloaded or saved images cannot be recalled by changing access rules.

Owner uploads have separate Hall, Bedroom, Kitchen, Bathroom/Toilet, Balcony, Exterior and Other Areas categories. Existing photos default to Other Areas. Categories can be changed on editable drafts. The overall configured photo limit still applies. Owners see reminders to keep contact numbers, house numbers, exact directions and personal documents out of public descriptions/photos. Administrators must review content for these disclosures; field-level privacy cannot remove details that an owner embeds in a photograph or description.

## Validation and release

API integration tests use SQLite with the actual migrations. Browser checks in `scripts/qa-contact-packages.mjs` use fixture Firebase/API responses and do not create real accounts or payments. Screenshots and results are in `docs/qa-contact-packages/`. Run `npm.cmd run check` for type checks, API tests, frontend build and a Worker dry run.

Before production rollout, record the current Worker/Pages versions and a D1 Time Travel bookmark. Apply migration to staging and verify the coordinated API/frontend there, then migrate production and deploy the API before the frontend. Do not enable payment collection as part of this release: Razorpay approval and a real test-mode order → checkout → signed webhook → account activation test are still outstanding. Unit/integration provider responses are mocked and do not replace that provider test.

Migration is additive and retains payments, subscriptions and historical property grants. Rolling the frontend/API back alone also requires restoring the old catalogue visibility flags without deleting new grants or purchases. Never reverse the migration or restore production data without assessing later activity and obtaining the required authorisation.
