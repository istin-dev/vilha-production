# Security notes

## Current implementation clarification ? 26 October 2026

Cashfree is the live gateway. Current photos are stored in authenticated D1 BLOB routes, not R2 public keys; R2 remains disabled. The historical R2/Razorpay descriptions below are not an assertion of current storage or gateway configuration. Cashfree raw-body HMAC, server-side order/payment verification and idempotent activation are covered by tests. This release adds streamed upload limits, per-account/IP owner throttles, database storage/listing ceilings and bounded scheduled payment/refund rechecks. Backups use AES-256-GCM, with keys outside Git. See [current release and remaining risks](reliability-20261026/README.md) and the audit pending list. The previously exposed Cashfree key still needs rotation and migration to a Secret.

## Implemented

- Firebase tokens are verified cryptographically with `jose`, restricted to `RS256`, the configured audience, exact Secure Token issuer, expiry and a one-hour maximum age. Google signing keys are cached and rotated by the maintained remote-JWKS implementation.
- D1 is authoritative for roles and block status. Signup cannot choose a role and users cannot self-promote.
- Blocking immediately rejects future requests. `sessions_valid_after` rejects tokens whose Firebase `auth_time` predates an admin revocation.
- Server-side ownership, state, quota, amount, currency and entitlement checks are independent of the browser.
- CORS is an exact allowlist. Security headers disable framing and MIME sniffing. API CSP defaults to no content sources.
- Rate limiting uses SQLite-backed Durable Objects so counters are coordinated for a given key, unlike eventually consistent KV counters.
- R2 keys are server-generated. File signatures, byte limits, counts and ownership are checked. Only `public/` keys can be read anonymously.
- Razorpay webhook verification uses the raw body and constant-time HMAC comparison. Event IDs are unique and subscriptions are inserted idempotently.
- Admin actions are written to `audit_logs`; structured errors omit tokens and payment payloads.
- Webhook state transitions are order-safe: a late `payment.failed` cannot overwrite a capture, and a late `payment.captured` cannot re-grant access after a full refund (covered by tests).
- The public listing search escapes `%`/`_` in LIKE patterns and ignores malformed numeric filters.
- The web app (Cloudflare Pages) sends a Content-Security-Policy, HSTS, `X-Frame-Options: DENY`, `Referrer-Policy` and `Permissions-Policy` from `apps/web/public/_headers`. The CSP allows only the API, Firebase Auth, Razorpay Checkout, Cloudflare Turnstile and Google Fonts. Update it if the API or image domains change (e.g. when `api.vilha.in` or `images.vilha.in` go live).
- React escapes all user content; no HTML from users is rendered.

## Production configuration

- Enable Firebase email/password and Google providers, add the final and staging domains to Authorized Domains, and enable email enumeration protection.
- Use a separate Firebase project per environment. Review Google Cloud Identity Platform MFA: SMS MFA requires upgrading Firebase Authentication with Identity Platform and can add cost; TOTP availability must be confirmed in the selected project/plan.
- Store Worker secrets only with `wrangler secret put`; use GitHub Environment secrets for CI. Never place private keys in Pages variables prefixed with `VITE_`.
- Set Cloudflare WAF/rate-limit rules in front of authentication, enquiry, upload and payment endpoints. Turnstile verification is a required connection task for public registration/enquiry abuse protection.
- Restrict CORS to the exact production origin and disable the R2 `r2.dev` URL.

## Known limitations before production

- Photo metadata and size: the browser re-encodes every photo through a canvas (WebP at quality 0.9 where supported, otherwise JPEG; up to 2048px) before upload, which removes EXIF/GPS metadata. The server reads each image's real dimensions from its header and rejects images under 480px on the longest side. The server validates file signatures and size but does not itself re-encode, so a crafted direct API upload could still carry metadata. Server-side re-encoding needs an approved image service (e.g. Cloudflare Images, a paid add-on) — client decision.
- The local revocation epoch blocks Vilha API sessions but does not disable the Firebase account itself. To also disable the Firebase account, use the Firebase console (or add a narrowly scoped Firebase Admin service account later).
- Turnstile: implemented for the contact form. It activates only when both `TURNSTILE_SECRET_KEY` (Worker secret) and `VITE_TURNSTILE_SITE_KEY` (web build) are set; until then the contact form relies on the Durable Object rate limit (5/hour/IP).
- Contact messages are stored in D1 and shown in the admin console (Messages). No email notification is sent; an email provider is a client decision.
- Photos are stored in D1 (`property_image_data`) because R2 is not yet enabled on the client account. Move to R2 once the client enables it (see OPERATIONS.md).
