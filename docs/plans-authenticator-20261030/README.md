# Plans cleanup, balance freshness and authenticator setup - 30 October 2026

## Changes

- Plans no longer renders the account-credit banner, Free access block, saved-checkout history, raw order IDs, or customer payment-method diagnostics. The paid catalogue keeps actual admin-configured prices, credits and validity.
- A newly started checkout can retain one compact payment-status action for 24 hours, with Dismiss. Old local entries without a timestamp are not restored. Dismiss affects the browser presentation only; payment records, server verification and webhook reconciliation remain intact. Plans does not fetch the unresolved-order list. Cashfree return URLs still verify the authenticated order on the server.
- Desktop-width checkout uses Cashfree's documented `_self` hosted redirect; mobile-width checkout retains `_modal`. This removes the embedded desktop presentation from the path and allows Cashfree to render its full checkout. The return URL and server activation checks are unchanged. A browser result is never proof of paid status.
- The user's supplied desktop eligibility result already lists UPI. Do not claim UPI is generally disabled on the account. Real desktop QR rendering/collection remains a merchant acceptance check; this release tests redirect selection and return verification with fixtures, not a real charge.
- A read-only D1 check of the account linked to the supplied order references showed **2 available credits** at inspection time, from the initial allowance; the reported 3 was not the current database balance. No customer balance was edited. AuthContext now waits for an older balance request before issuing a post-mutation refresh, avoiding reuse of a pre-unlock result. Route changes and back/forward-cache restoration also refresh balances. Existing visible-tab/focus/expiry refreshes remain.
- Account security reauthenticates immediately before requesting a TOTP enrollment session. It generates the QR locally using `qrcode`; no setup secret is sent to an external QR service or persisted. A manual setup key and copy button remain for same-phone setup. Password entry is hidden while the QR/code enrollment form is active. Cancel, enrollment and account changes clear the secret/QR state.
- Recent-login, unverified-email, expired-session, incorrect-code and project-enablement failures have actionable messages. Existing enrollment is explained. Server-side verified-email and administrator MFA enforcement are unchanged.

## Verification and limits

- Web/API type checks passed; production web build passed; npm install audit reported zero vulnerabilities. The existing local Node 22 version produces the previously known Firebase >=24 engine warning; CI uses Node 24.
- Six browser scenarios pass at 375px/1440px: clean catalogue; updated structured plans; account balances 2 -> 3 -> 2 -> 1; deliberately delayed stale balance overlapping an unlock; desktop hosted/mobile modal selection; latest-checkout persistence/dismissal without record deletion; verified return flow with no duplicate order.
- Thirteen security browser checks pass, including fresh authentication, locally rendered authenticator QR, cancellation/enrollment, no setup-key persistence, MFA sign-in/reauthentication, admin revision checks and image decoding. All identity/payment responses and photographed QR secrets in test evidence are synthetic fixtures.
- API business logic, migrations and Worker configuration are unchanged, so the previously passing 168 API tests were not repeated. No real enquiries, charges, user changes or credit adjustments were executed by tests. Production D1 access in this follow-up was SELECT-only.
- The user has not yet provided the precise real-account authenticator failure. Real Firebase enrollment and real Cashfree desktop QR acceptance remain unverified; tests must not be presented as proof of those provider-account outcomes.

## Release

Frontend-only rollout; see production-release.json after deployment for the Pages ID and matching live bundle. Worker remains `34ed2d78-06c5-4524-aaff-2f45ed360775`; database remains at migration 0025. Existing property/enquiry/payment records and balances are preserved. Code and test evidence are backed up in the private Git repository. Rollback uses the preceding Pages deployment `d6a302e2`; no database rollback is needed.

## Primary documentation consulted

- https://www.cashfree.com/docs/payments/online/web/redirect - supported hosted redirect/modal choices and server payment confirmation.
- https://firebase.google.com/docs/auth/web/totp-mfa - recent authentication, local QR URI, verified email and TOTP enrollment.
