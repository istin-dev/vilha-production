# Vilha security

Updated 30 October 2026. Cashfree is the current payment gateway. The sections below distinguish the prepared security changes from live deployment evidence.

## Release status

The Medium/Low security release is **deployed to https://vilha.in**. Production Worker: `c6aa713a-a5db-4619-bad3-a48eb9e0fb80`; Pages: `1f4aa4ea`; staging Worker: `6604a3d9-11ee-44c7-9961-8ac0178adce8`. Migration `0024_contact_privacy.sql` is applied in staging and production. The client confirmed Firebase TOTP/MFA is enabled; real authenticated enrollment/recovery still requires client acceptance. The dedicated automated-backup token/first database run remains pending.

A fresh encrypted production backup was created on 30 October before release preparation and verified by isolated local restoration of all 26 tables, including photo BLOBs. No production source rows were changed. This one-off backup uses the existing operator session and does not activate the pending automated off-device database job. See [deployment preflight](security-remediation-20261030/deployment-preflight.json).

Validation: 157 API tests passed, one opt-in real-provider identity test skipped; three backup tests and 23 browser checks passed. API/web type checks, frontend builds and Worker dry run passed. Application source hashes match the recorded verification manifest; updating this document does not change application code.

Evidence: [remediation report](security-remediation-20261030/README.md), [verification manifest](security-remediation-20261030/verification.json), [account setup instructions](security-remediation-20261030/SETUP_STEPS.md), and [complete audit](../SECURITY_AUDIT_REPORT.md). Current release details and rollback guidance are in [DEPLOYMENT.md](DEPLOYMENT.md). Live public/route checks passed at 375px and 1440px, with one public property photo decoded, zero browser exceptions and no API write requests. Business record totals were preserved; the existing support record is held and its old IP fingerprint cleared. See [live checks](security-remediation-20261030/production-release.json) and [preservation evidence](security-remediation-20261030/production-preservation.json).

## Authentication and sessions

- Firebase identity tokens are checked with jose: RS256, exact project issuer/audience, signature, expiry and a one-hour maximum age. Google JWKS retrieval is cached. Passwords remain in Firebase Auth; D1 does not store them.
- D1 determines roles, block status and session-revocation epoch. Client role fields cannot grant administrative access. Deletion tombstones reject old identities and prevent reprovisioning.
- Sensitive-action guards require a verified email for listings, contact unlocking, enquiries, owner promotion and checkout. Unverified sessions do not receive owner contact details, including on FREE listings. Public facts, FREE previews and cover photos retain their browsing rules.
- Administrator guards require a Firebase second-factor claim for privileged capabilities. Administrator writes also require auth_time within ten minutes. Only GET /v1/me and /v1/me/access are exempt for account setup; these do not expose administrative data.
- Production always enforces the email/MFA policies; false opt-in environment flags cannot disable them. Staging explicitly enables both flags. The client confirmed provider TOTP enablement before this deployment.
- Account security supports verification-email resend, forced token refresh after email verification, TOTP enrollment/challenges, invalid-code retry and password/Google reauthentication. Enrollment keys stay in page memory; no external QR service is used. Existing SMS-only factors need a separately supported recovery/migration path.
- Verified email changes can update only the same UID's profile. Different-UID email conflicts produce an actionable 409 and require verified support recovery; profiles, roles, payments and credits are never automatically merged by matching email text.

## Authorization and business rules

- Ownership and role checks run in the API independently of browser route guards. Shared mutation restrictions cover both owner routes and workspace photo-edit/delete aliases.
- Property access uses the unique user/property pair, not a phone number or owner. Previously unlocked properties are not charged again unless manually locked; administrator restoration does not refund or spend credits.
- The first published photo is public. Additional photos, owner phone/WhatsApp access and paid descriptions follow server-side property access and configured preview rules. Archived/unapproved image parents are rejected, and protected responses use private, no-store caching.
- Approval compares the administrator's viewed revision and performs the state change, audit write and D1 photo publication transactionally. Intervening edits produce 409. The matching frontend sends the reviewed revision.
- Database triggers enforce credit balances, idempotent grants, photo counts, listing/storage ceilings and listing-allowance allocation. Initial credits remain once per UID; verified-email checks are not a guarantee of one account per person.

## Request and upload protection

- Object-JSON middleware bounds declared and streamed request bytes to 65,536, rejecting null, arrays, scalars and malformed JSON with 400, and oversized requests with 413.
- Webhooks reject missing/malformed signature headers before reading bodies and cap actual streamed bytes at 131,072. Raw signed decimal payloads are preserved; invalid UTF-8 is rejected.
- Photos retain the 1,400,000-byte and ten-photo ceilings, signature/dimension validation, minimum 480-pixel longest side, ownership and moderation checks.
- Server filtering removes JPEG/PNG/WebP metadata on upload and when serving existing D1 photos. Minimal JPEG orientation and image structure are preserved; invalid containers fail closed. Original legacy BLOBs/backups may still contain metadata, but the protected responses remove it without a production rewrite. Container filtering is not malware scanning or full decoder validation.
- Per-user/IP Durable Object budgets protect owner/workspace mutations; other contact/enquiry/payment limits remain. Atomic storage defaults are 20 drafts/rejections, 50 non-archived listings, 50 MB per owner and 350 MB globally. Archive does not release photo bytes. These limits are not a guarantee against every bot, query or billing risk.

## Payments

- Cashfree orders use server-side plan prices and frozen purchase terms. Browser checkout success does not grant access.
- Webhook HMAC verifies exact raw content; authenticated provider status verifies order/payment references, INR and amount. Transactional unique payment/subscription/credit keys prevent duplicate grants. Refund reconciliation revokes eligible unused credits while preserving delivered property-unlock history by design.
- Scheduled reconciliation rotates a bounded set of recent orders/refunds; admin manual rechecks are rate-limited. Provider connectivity and fixture tests are not evidence of a successful real customer purchase.
- Historical Razorpay handlers/records are separate. The prepared legacy retry fix processes unfinished events safely and rejects conflicting event reuse. Cashfree remains the configured gateway.
- The two Cashfree credential bindings were recorded as Cloudflare Secrets on 28 October. Rotation of the previously exposed value remains unproven and is the separate open High finding. No credential values belong in source, logs, chat or this document.

## Data privacy, headers and injection defenses

- Logout/session-switch cleanup removes private listing drafts while preserving unrelated browser storage. Storage failures do not prevent sign-out.
- Contact storage omits stable IP fingerprints. Migration 0024 clears existing contact hashes, adds retention holds and protects every existing message with a hold; it deletes no messages. New unheld records expire after 365 days without updates by default. Admin supports 30-3650 days and audited dispute/evidence holds. Legacy holds require review before release.
- SQL values are bound; interpolated query fragments use server-controlled lists. Current locality search uses literal instr matching rather than LIKE patterns. React escapes text; the static policy renderer escapes HTML.
- API CORS uses explicit origins; authentication is bearer-based rather than an ambient application cookie. API headers prohibit framing and MIME sniffing. Pages headers configure CSP, HSTS, referrer and permissions policies; exact vendor allowances are in apps/web/public/_headers. Broad provider/Workers origins should be reviewed before narrowing.
- Request IDs, redacted error types and audit records support investigation. Current logs are not independently tamperproof, and alert delivery/access retention requires operational verification.

## Cloudflare storage, backups and deployment

- Current photos are D1 BLOBs. R2 is not bound in current configuration; fallback types/code are not proof of an active or secured bucket. Future R2 object access, metadata filtering and atomic publication need a separate reviewed migration.
- Development, staging and production D1 bindings are distinct. Cloudflare IAM/token scopes, WAF/Bot settings, TLS minimums, preview protection and current provider-console policies remain independently verifiable account controls.
- Encrypted Git source backups have historical off-device restore evidence. D1 recovery and Time Travel have a historical disposable-database drill; this does not prove current scheduled off-device database protection.
- The updated backup workflow makes the database job mandatory on main rather than silently skipping it, and independently decrypts/clones source artifacts. Missing backup credentials fail visibly. It still needs CLOUDFLARE_API_TOKEN, an approved first database export/restore and alert confirmation. Source, updated security notes and workflow changes are saved in the private istin-dev/vilha-production repository. GitHub secret configuration and the first automated database run remain pending.
- For future releases, preserve a fresh encrypted backup/bookmark and deploy matching schema/API/frontend versions. Migration 0024 and both app deployments are now complete. Refresh old admin clients, whose approvals lack the now-required revision. Never test restore over production or roll back the entire database over subsequent payment/credit activity.

## Remaining acceptance and known limits

- Firebase TOTP enablement is client-confirmed; complete real administrator enrollment/recovery and fresh-authentication acceptance. Email-delivery and real-provider flows require acceptance beyond mocks.
- Configure the dedicated D1 Read backup token, prove the first encrypted database artifact/restoration and failure notifications. Keep recovery keys separate from artifacts.
- Rotate the exposed Cashfree credential and verify a client-operated successful payment-to-credit/property-unlock journey. No charge or refund is initiated to manufacture verification evidence.
- Review legacy support-message holds, current retention obligations and account-conflict recovery requests through verified support procedures.
- Confirm Firebase password/enumeration/domain policy, least-privilege IAM, Cloudflare edge/preview/DNS controls and isolated edge-runtime contention/performance. Local tests do not certify these settings.
- Turnstile is implemented for the contact form only and requires both its Worker secret and web site key; otherwise the existing contact rate limit applies. Contact submission does not itself send support email notifications.

No production-ready or fully resolved claim should be inferred solely from a green local test run. Record actual deployment IDs and live acceptance results when the release is completed.
