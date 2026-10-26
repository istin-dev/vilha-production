# Property credits

The property-credit system supersedes the owner-contact models in CONTACT_PACKAGES.md.

## Customer behavior

- Cover photos, prices, amenities and locality remain browsable. Full descriptions on paid properties require an unlock. FREE properties have `free_preview=1`; their full photos are available without credits. Contact details still require sign-in. Private address/coordinate fields remain restricted to the advertiser and administrators.
- A paid property displays its `credit_cost`, default 1. Admins may set 1-1000 credits per property. Cost is read from the database, never accepted from the customer's unlock request.
- A successful unlock is saved under the unique `(user_uid,property_id)` key and returns `You unlocked this property!`. It unlocks that property's full description, additional photos, contact number and enquiry action only. Shared owner IDs or phone numbers never propagate access.
- Repeat unlocks cost zero while access remains unlocked. A recorded unlock remains valid after credit-pack expiry, price changes or later removal of a property's FREE flag. Explicitly unlocking a FREE property records a zero-cost unlock. Viewing a listing never spends credits.
- Initial credits do not expire. Unused purchased credits retain each pack's advertised validity. Expiring or refunding a pack removes its unused credits; delivered property unlocks remain saved. More packs may be bought without exhausting the current balance.

## Admin controls

People > Adjust credits lets an administrator add or remove 1-1000 credits for a specific customer or owner account. Added credits do not expire. Removals consume only available unexpired credits, using the earliest-expiring lots first, and cannot make the balance negative. They never revoke existing property unlocks or extend purchased-credit validity. The optional reason, actor and signed amount are recorded in Activity/audit history. A stable operation ID makes retries idempotent; reusing it with a different customer or amount is rejected.

Migration `0015_admin_credit_adjustments.sql` adds an adjustment ledger, removal allocations and database triggers for balance checks, additions, deductions and audit entries. Added credits are placed in the account's non-expiring starter/bonus lot. The dashboard labels these Free credits left to include both signup and administrator grants. Installing this feature alone does not modify any account balance.

Settings > Customers > Initial credits for new users controls the one-time signup grant (0-1000, default 4). It is a snapshot taken by a database trigger when the user row is first created. Signing in, refreshing, or changing the setting does not refill existing accounts. Existing sample accounts retain the previously requested reset: migration creates their initial balance as zero rather than restoring access.

Follow-up on 18 October 2026: the user requested four starter credits for those previously reset accounts as well. `scripts/grant-reset-starter-credits.sql` grants 4 once to INITIAL lots with total=0 and remaining=0. It never refills a spent allowance whose original total is already positive, and never modifies purchased credits. The migration-time zero balance described above is superseded by this explicit one-time grant.

Listings > open a listing > FREE property toggles free access independently for each listing. Property credit cost sets the price of a paid unlock. Per-photo previews remain separately configurable; FREE properties include all their photos. People shows available credits. Plans edits purchased credit quantities and validity. There are no free-owner selections or owner-contact limits.

## Database and enforcement

Migration `0014_property_credits.sql` adds property costs, plan credit amounts, `credit_lots`, `property_unlocks` and `property_credit_spends`. It preserves all listing fields and explicit FREE flags, and freezes the former implicit free set when no explicit selection exists. Existing valid paid credit balances are preserved as lots without expanding historical owner grants into property unlocks.

The unlock INSERT reads the actual property cost. A database trigger checks available unexpired/non-revoked credits. Another allocates the charge across lots (earliest-expiring paid credits first), and debit triggers reduce those lots in the same statement. The property key prevents duplicate charges; the balance trigger prevents simultaneous requests from overspending. Failure rolls back the whole unlock. Signup and payment lots have unique keys to prevent repeated grants or duplicated webhook crediting.

Photo-original endpoints, search results, favourites, comparison, property details and enquiries all independently use the same property access rule. A request-scoped map of property unlocks and lock status prevents repeated per-card entitlement queries. No credential is placed in a photo URL.

After the new API is deployed, `scripts/retire-owner-credit-settings.sql` removes the old owner-selection table, cap triggers and obsolete settings. Historical payment/subscription/contact ledgers remain for audit and are not consulted for property access. Do not roll back to an owner-based API after this cleanup without a coordinated schema/data plan.

## Verification

76 API tests pass, including one-time signup settings, migration preservation, separate unlocks for identical owner/phone details, repeat and concurrent requests, zero-credit FREE access, variable costs spanning lots, photo/enquiry authorization, all five credit packs, duplicate captures, expiry, refunds and reset-order replay protection. Existing listing/search/upload/permissions tests also pass.

Ten fixture browser scenarios pass at 375px/1440px, covering cost display, the exact success message, persistent unlock, another property remaining locked, visible FREE labels, credit balance refresh after simulated checkout, insufficient-credit guidance, admin settings/cost/FREE controls uploads, admin individual access locks, locked-action scroll without spending, login top and Back restoration. Evidence: `docs/qa-property-credits/`.

Checkout remains disabled pending payment-provider approval. Provider calls are simulated in automated payment tests; no real charge is claimed. Read-only deployment smoke evidence is in `docs/qa-property-release/`.

## Admin property access locks (18 October 2026)

Admin > Property unlocks lists all recorded user/property unlocks with user name/email, listing title/locality/price, last unlock date, cumulative credits spent and current access status. Search, status filters and server pagination are supported. Lock property affects only the selected user/property pair and does not refund credits. Owner/admin management access cannot be locked this way.

Migration 0016 adds lock state, an unlock version, the last unlock time and an immutable per-cycle spending history. Locking preserves the original grant and debit ledger. Explicit re-unlock charges the current property cost atomically, across eligible lots, once per cycle. FREE flags remain unchanged and FREE re-unlock costs zero. Stale lock requests cannot lock a later unlock version. Shared authorization blocks additional photos, contact disclosure and enquiries for a locked authenticated user. The first published cover photo remains public, including after a manual lock. Anonymous FREE/previews remain public; downloaded information cannot be recalled.

Locked photos, phone, WhatsApp and enquiry controls scroll/focus the existing unlock button without calling the unlock endpoint. Only that button initiates an unlock. Scroll restoration uses browser history-entry keys; fresh navigation/login return starts at the top and Back/Forward restores position. Global smooth scrolling is removed to prevent route restoration animations; the unlock prompt explicitly scrolls smoothly and respects reduced motion.

## Cover photos, restoring access and user unlock list (18 October 2026)

The first published image in `(sort_order,id)` order is always public, overriding legacy cover-off settings and a PAID flag on that image. Staged/deleted images cannot become the public cover. Default previews show one photo; other admin-configured previews still apply to ordinary browsing. A manual user lock hides every additional image, even configured previews, while preserving the cover. FREE labels are unchanged.

Admin > Property unlocks > Restore access reverses a selected user/property lock without charging or refunding credits. Migration 0017 adds the restoration actor and an audit trigger. The existing atomic re-unlock trigger creates a new zero-cost access event; old spending and lock history are retained. Each restoration advances the version, preventing an old lock/restore request from changing a newer access cycle. Normal customer re-unlocks clear the admin-restoration actor.

Dashboard > Unlocked properties and the account menu provide a separate paginated list for users. `/v1/me/unlocked-properties` uses the authenticated account, excludes admin-locked and unpublished properties, and returns listing cards with last-unlock dates and current authorized photos. Restored access reappears automatically on reload/focus. The endpoint never returns private addresses or owner phone numbers in card data.

## Browse shortcuts and description protection (18 October 2026)

Unlocked properties is available beside Free to view in the top Properties categories, and alongside Free to view below the homepage search. The category pills wrap on phones so the shortcut is visible without swiping. Signed-out users sign in before viewing their own list; Dashboard and account-menu shortcuts remain available.

Public property serialization now requires an explicit access decision before returning description text. Unavailable descriptions are empty and marked `descriptionLocked: true` across detail, search, comparison, favourites and user unlock-list responses. FREE, owner/admin and currently unlocked access retains descriptions. Admin locks revoke description access; restoration returns it without spending credits. Descriptions stored in the database are unchanged.

Locked property pages show a short prompt and unlock options instead of full descriptions and Call/WhatsApp/enquiry actions. Mobile has a single prompt button that scrolls to the explicit unlock button without spending credits. Unlocked contact links work as before. Public covers remain visible. No schema migration is required.
