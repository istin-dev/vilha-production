# API

Base URLs: production `https://vilha-api-production.vilha-in-official.workers.dev` (planned: `https://api.vilha.in`), local `http://localhost:8787`.

All JSON responses use `{ "data": ... }` on success and `{ "error": { "code", "message", "requestId"? } }` on failure. Protected routes require `Authorization: Bearer <Firebase ID token>`. Money is integer paise; timestamps are UTC ISO-8601.

## Public

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Service health |
| GET | `/v1/config` | District, `freeProperties`, `ownerListingLimitEnabled`, owner quota, photo limit, upload size, whether payments/Turnstile are configured |
| GET | `/v1/properties` | Approved houses and land-for-sale only. Query: `free=true` (free-to-view set only), `locality` (matches locality or title), `purpose` (`SALE`/`RENT`), `type` (`House`/`Plot`), `bedrooms` (minimum), `minPrice`/`maxPrice` (whole rupees), `minArea`/`maxArea` (sq.ft), `sort` (`newest`, `price_asc`, `price_desc`, `area_desc`), `page`, `limit` (max 24). Malformed numbers are ignored. Items are always "locked" (no description/contact) and carry `isFree`; `imageUrls` holds at most the first approved photo when the `public_cover_photo` setting is on |
| GET | `/v1/localities` | Distinct localities of approved listings (max 100) for search suggestions |
| GET | `/v1/properties/:slug` | Approved property. Full details for: the owner, admins, members with an active unlimited plan, and any signed-in member when the property is in the free-to-view set (`isFree`). Includes `isFavourite`/`isOwner` when signed in |
| GET | `/v1/plans` | Active plans with `audience` (`CUSTOMER`/`OWNER`); owner plans are listed only while the owner listing limit is on |
| POST | `/v1/contact` | Contact form. Body: `name`, `email`, `phone?`, `topic` (`GENERAL`/`LISTING`/`ACCOUNT`/`PAYMENT`/`REPORT`), `message`, `turnstileToken?` (required when `TURNSTILE_SECRET_KEY` is set). 5 per hour per IP |
| POST | `/v1/payments/webhook` | Razorpay webhook, raw-body HMAC verified, idempotent by event id |

## Signed in

| Method | Path | Purpose |
|---|---|---|
| GET | `/v1/me` | Creates/reads the D1 profile (role comes from D1, never from the client) |
| PATCH | `/v1/me/profile` | Update `name` and/or `phone` (10-digit Indian mobile) |
| POST | `/v1/me/owner` | Opt into the owner role |
| GET | `/v1/me/access` | Number of free-to-view properties and any active unlimited plan |
| POST | `/v1/properties/:id/unlock` | Legacy: returns `PLAN_REQUIRED` unless the viewer already has full access |
| GET, POST, DELETE | `/v1/favourites`, `/v1/favourites/:propertyId` | Saved properties |
| POST | `/v1/properties/:id/enquiries` | Enquiry to the owner (requires unlocked access; 8 per hour per IP) |
| GET | `/v1/workspace/enquiries` | Enquiries sent and received |
| PATCH | `/v1/workspace/enquiries/:id` | Owner sets `OPEN`/`REPLIED`/`CLOSED` |
| GET | `/v1/workspace/unlocked` | Legacy per-account unlocks (still honoured) |
| GET | `/v1/workspace/listings/:id` | Own listing (or any, for admins) including private address and photo ids |
| GET | `/v1/workspace/images/:id` | Private photo bytes for the owner/admin (`no-store`) |
| DELETE | `/v1/workspace/listings/:id/images/:imageId` | Remove a photo from a draft/returned listing |
| POST | `/v1/payments/order` | Create a Razorpay order; price comes from D1 |
| POST | `/v1/payments/verify` | Verify the checkout signature. Never grants access |
| GET | `/v1/payments/:orderId/status` | Payment and subscription status for the caller's own order (used by checkout polling) |

## Owner (role OWNER or ADMIN)

| Method | Path | Purpose |
|---|---|---|
| GET | `/v1/owner/properties` | Own listings |
| POST | `/v1/owner/properties` | Create draft/submit. Houses (sale/rent) and land (sale only). Unlimited unless the admin enables the owner limit; then free quota and paid allowance are enforced atomically. Blocked for members whose listing is stopped |
| PUT | `/v1/owner/properties/:id` | Edit; any edit returns the listing to `DRAFT` (or `PENDING_REVIEW` with `submit: true`) |
| POST | `/v1/owner/properties/:id/archive` | Archive |
| POST | `/v1/owner/properties/:id/images` | Upload one image (raw body; JPEG/PNG/WebP magic bytes checked; real dimensions read from the header — under 480 px on the longest side is rejected with `IMAGE_TOO_SMALL`; size and count limits) |
| PATCH | `/v1/owner/properties/:id/images/order` | Reorder photos (draft/returned listings) |

## Admin

| Method | Path | Purpose |
|---|---|---|
| POST | `/v1/bootstrap` | One-time first-admin provisioning with `x-bootstrap-token` |
| GET | `/v1/manage/listings`, `/users`, `/plans`, `/payments`, `/subscriptions`, `/activity`, `/settings`, `/messages` | Admin views (latest 100–200 records) |
| POST | `/v1/admin/properties/:id/review` | `APPROVE` (publishes photos) or `REJECT` with reason |
| PATCH | `/v1/manage/listings/:id` | `archive`, `return` (with reason) or `restore` |
| DELETE | `/v1/manage/listings/:id` | Permanently delete a listing with its photos, enquiries, saves and old unlocks (audited as `LISTING_DELETED` with the title) |
| POST | `/v1/admin/users/:uid/block`, `/unblock` | Block (revokes sessions) / unblock |
| PATCH | `/v1/admin/users/:uid/role` | Set `CUSTOMER`/`OWNER` (admin cannot be assigned here) |
| POST | `/v1/manage/plans` | Create a plan: `audience` `CUSTOMER` (unlimited access) or `OWNER` (with `listingAllowance`) |
| PATCH | `/v1/manage/plans/:id` | Edit plan name, description, price, validity, availability (and owner `listingAllowance`) |
| DELETE | `/v1/manage/plans/:id` | Delete a never-purchased plan; purchased plans return `PLAN_IN_USE` (turn them off instead); the free plan cannot be deleted |
| PATCH | `/v1/manage/listings/:id/free` | `{ free: boolean }` — choose free-to-view properties (published only, up to the configured count) |
| PATCH | `/v1/manage/users/:uid/listing` | `{ restricted: boolean }` — stop or allow a member's listing without blocking the account |
| PATCH | `/v1/manage/settings` | `district`, `customer_free_unlocks` (number of free-to-view properties, 0–50), `owner_listing_limit_enabled`, `owner_free_quota`, `max_property_images`, `public_cover_photo` |
| PATCH | `/v1/manage/messages/:id` | Mark a contact message `NEW`/`HANDLED` |

Every admin write is recorded in `audit_logs`.

## House facing and open sides (16 Oct 2026)

`POST /v1/owner/properties` and `PUT /v1/owner/properties/:id` accept two optional, house-only fields:

- `facing`: `NORTH` | `SOUTH` | `EAST` | `WEST` | `null`
- `openSides`: array of unique values from `FRONT`, `BACK`, `LEFT`, `RIGHT` (max 4)

Sending either for land (`Plot`) returns 400. Omitting them stores `NULL` (shown as "Not Specified"). Public responses include `facing`, `openSides` (fixed order Front, Back, Left, Right) and `openSidesCount`; the owner/admin listing detail returns `facing` and `open_sides` (array). Stored in `properties.facing` and `properties.open_sides` (comma-separated), migration `0008_house_facing_open_sides.sql`.

## Rental terms, amenities, nearby places, wishlist and compare (16 Oct 2026)

`POST /v1/owner/properties` and `PUT /v1/owner/properties/:id` accept these optional fields. The API stores `NULL` wherever a field does not apply instead of rejecting it, so switching a draft from rent to sale or from house to land simply drops the extra values.

| Field | Applies to | Values |
|---|---|---|
| `availableFrom` | houses for rent | `YYYY-MM-DD` (a real date) or `null` |
| `depositMinor` | houses for rent | integer paise, 0 or more, or `null` |
| `tenantPreference` | houses for rent | `FAMILY` \| `BACHELORS` \| `ANYONE` \| `null` |
| `petsAllowed` | houses for rent | `true` \| `false` \| `null` |
| `propertyAge` | houses | `UNDER_1` \| `1_5` \| `5_10` \| `10_PLUS` \| `null` |
| `floorNumber` | houses | integer 0 (ground) to 50, or `null` |
| `parking` | houses | `NONE` \| `BIKE` \| `CAR_BIKE` \| `null` |
| `amenities` | houses | unique values from `LIFT`, `CCTV`, `GEYSER`, `POWER_BACKUP` |
| `nearby` | houses and land | object of `BUS_STOP`, `BUS_DEPOT`, `HOSPITAL`, `RAILWAY_STATION`, `SHOPPING_MALL` → km (0–100, rounded to 0.1); unknown keys return 400 |

Public property responses include all of them (`petsAllowed` as boolean, `amenities` as an array in fixed order, `nearby` as an object). The owner/admin listing detail returns the raw columns with `amenities` and `nearby` decoded. Stored in migration `0009_rental_amenities_nearby.sql` with CHECK constraints.

New search filters on `GET /v1/properties` (each matches only listings where the owner gave that detail): `furnishing` (`Unfurnished` | `Semi-furnished` | `Fully furnished`), `parking` (`BIKE` = any parking, `CAR` = car and bike), `amenities` (comma list, all required), `tenant` (`FAMILY` or `BACHELORS`; `ANYONE` listings match both), `pets=true`, `maxDeposit` (rupees), `availableBy` (`YYYY-MM-DD`).

`GET /v1/properties/compare?ids=a,b,c,d` — public. Reads the first four ids, returns the published ones in the order asked, with the same public fields as search results (no description, owner contact or address).

`GET /v1/favourites` now returns the full public facts and the cover photo for each saved property (`isFavourite: true`). The wishlist heart on cards uses the existing `POST`/`DELETE /v1/favourites/:propertyId`. The compare list is kept in the visitor's browser (`localStorage` key `vilha-compare`, up to 4), so it needs no account.
