# Vilha payment website checklist — 17 October 2026

Reviewed the live public website at https://vilha.in and the local source. This report assesses the requested website checklist; it does not establish the merchant account's approval status or completion of KYC.

| Requested item | Finding | Remaining work |
| --- | --- | --- |
| Homepage | Present: houses for sale/rent and land for sale, direct owner contact, service area and links to plans. | No page-level gap identified. Sample inventory must not be represented as real availability. |
| About Us | Partial: explains property advertising, digital information access, marketplace role and what plan fees cover. | Publish the confirmed legal business/proprietor name. The local `business.legalName` is blank. |
| Contact Us | Partial: support email, phone, hours, WhatsApp and contact form are displayed. | Publish the full business address including PIN code. A service area is not a business address. Owner must confirm the email/phone are genuine and monitored; the audit did not send a message or call. |
| Privacy Policy | Present: account, listing, enquiry, payment-reference and device data; purposes, providers, storage, disclosures, retention and requests. | Resolve the payment-provider discrepancy: the current content mentions Cashfree onboarding while this request names Razorpay. |
| Terms and Conditions | Present: account use, advertisers, customers, listing review, digital plans, payment scope, delivery and disputes. | Keep availability/provider statements consistent with the confirmed provider and deployed integration. |
| Refund and Cancellation Policy | Present: unused-purchase eligibility, duplicates/non-delivery, cancellation and request process, decision/initiation/credit timelines and original payment method. | Owner must be able to meet the published commitments. |
| Pricing / Premium Plans | Present: Free Explorer plus Silver ₹99/7 days, Gold ₹199/30 days, Platinum ₹499/90 days and Diamond ₹999/365 days. Benefits, free access limits and no auto-renewal are described. | Paid plans are displayed but cannot currently be purchased. |
| Checkout / Payment Flow | Incomplete: purchase buttons are disabled and the production API reports `paymentsEnabled: false`. Local frontend also hard-disables purchases. | Confirm the provider, configure and validate its test checkout → server verification/webhook → account activation journey before enabling purchases. No payment was attempted during this audit. |
| Grievance / Complaint Contact | Partial: complaint instructions, email/phone and response targets are present. | Identify and display the responsible grievance contact. The local `business.grievanceName` is blank. |
| HTTPS / SSL | Verified: both apex and www serve HTTPS successfully, redirect HTTP to HTTPS with 301, and send HSTS. | Continue to use HTTPS for API/assets. |

## Arrangement and discoverability

Plans is in the main navigation. The footer groups About, Contact, Privacy, Terms, Refund & cancellation and Service delivery under Company. Plans is also linked in the footer. Policy pages cross-link to one another; the Contact page links to support policies. These pages are public and do not require sign-in. This is a sensible arrangement for customers and reviewers.

## Additional live-site issue

Live policy/contact HTML has Cloudflare email obfuscation (`data-cfemail` and `[email protected]`) instead of a directly readable support address. The existing `scripts/qa-payment-onboarding.mjs` stops at `about: missing contact` for this reason. JavaScript browsers can display the address, but tools that do not execute scripts may not read it. The local public-page renderer already contains `<!--email_off-->` protection; the fetched live HTML does not contain it. Publish that existing change and verify the deployed response before considering this fixed.

## Evidence and follow-up

The read-only `scripts/qa-razorpay-checklist.mjs` records HTTP responses, HTTPS redirects/HSTS, public configuration, plan data, browser page text, footer links, overflow, browser exceptions and insecure requests at 375px and 1440px. Results and screenshots are written to `docs/qa-razorpay-checklist/`. It does not create accounts, submit contact forms, create orders or make payments.

Required owner input: confirmed payment provider, legal business/proprietor name matching the merchant application, full business address with PIN code, named grievance contact, and confirmation that the published support channels and commitments are operational.

## Owner details received and local changes

The owner confirmed Razorpay and supplied the individual merchant name and address during this review. Local policy data now displays THANGARAJ DANIELAPPAJIKANAGARAJ, trading as Vilha, at No A2 HI G, Opp To Arts College, Keelperumpakkan, Villupuram, Tamil Nadu 605602, India. The proprietor is used as the responsible grievance contact through the existing support channels. Contact now has a dedicated Grievance & complaints section linked from the footer. Privacy content now identifies Razorpay as the intended provider with approval pending. No merchant tax identifier has been added to public content.

The checklist table above describes the live site before these changes. These local corrections require deployment before the live identity/provider gaps can be marked resolved. The email readability fix is already in the local renderer and will also need deployment. Checkout remains disabled in both frontend and API configuration.

Browser verification completed all eight routes at 375px. The subsequent desktop run timed out waiting for the homepage footer; desktop verification is incomplete. Evidence from the completed mobile run is in the JSON report. The existing onboarding check separately failed because of live Cloudflare email obfuscation.

Local validation passed: `npm.cmd run check` (web/API type checks, all 48 API tests, production web build and Worker deployment dry run). Generated HTML for all six policy/contact pages was checked for the supplied name, address PIN, grievance contact, readable support email and email-obfuscation protection, with no Cashfree reference. No production deployment was performed.

## Deployment follow-up — 17 October 2026

At the owner's subsequent request, published Pages production deployment `d15eb710` (https://d15eb710.vilha.pages.dev). Verified https://vilha.in serves the supplied merchant details and grievance contact on all six policy/contact pages, with a directly readable support email and no Cashfree reference. This resolves the previously documented live identity/provider/email gaps. Checkout remains disabled and the payment journey remains outstanding. Production verification evidence is in `docs/qa-razorpay-deployment/`. No Worker/database changes were required.

Post-deployment browser checks passed for Contact at 375px and 1440px: merchant/address/support content, grievance section and footer link, no horizontal overflow and no browser exceptions.

Razorpay's [website/app profile documentation](https://d6xcmfyh68wv8.cloudfront.net/docs/payments/dashboard/my-account/profile/) lists business and policy URLs used for profile review. The merchant dashboard's current requests determine the account-specific approval steps. Website readiness alone does not confirm approval.
