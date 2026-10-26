# Razorpay website review — 17 October 2026

The owner confirmed Razorpay during the checklist review. See [the current checklist](RAZORPAY_CHECKLIST.md) for live findings, supplied merchant details and changes awaiting deployment.

The application describes the actual business: owner-submitted property advertising and time-limited access to property information. Plan fees are separate from property prices, rent, booking advances and deposits. Do not describe Vilha as collecting property transaction funds in the merchant application unless its business and payment implementation actually change.

## Website changes

- Public About, Privacy, Terms, Refund & cancellation, Service delivery and Contact pages, linked in the footer and sitemap.
- Public policy/contact HTML is generated at build time from the same content used by React, so review tools do not need JavaScript to read it.
- Published refund process: request unused-plan cancellation within seven calendar days; acknowledge requests within two business days; aim for a decision within seven business days after receiving necessary information; initiate approved refunds within five business days, followed by estimated bank/provider processing of five to ten business days. These are operating commitments for Vilha to fulfil, not a statement of Razorpay's contractual timelines. Statutory rights remain unaffected.
- Browsing and free-account features continue. Paid buttons and new API payment orders are disabled. Existing payment records and signed webhook reconciliation are retained.
- Samples are explicitly identified as demonstrations, with enquiries and advertiser contact actions hidden for sample details. No listing data was deleted.

## Merchant details and operational confirmation

The owner supplied the proprietor name and full address. These are now in `apps/web/src/lib/policies.ts` (`business`) for consistent display on policies, Contact and generated HTML. The proprietor is used as the responsible complaint contact. Deploy these changes and verify the displayed identity matches the merchant application. Confirm that the existing support email and phone are monitored and the stated service hours and complaint/refund commitments can be met.

## Before accepting live payments

1. Complete Razorpay approval for the exact digital information/listing service and merchant identity. Website changes do not guarantee approval.
2. Validate the existing Razorpay integration in test mode: order creation, server-side payment verification, signed webhooks, idempotent fulfilment, refunds, account ownership and amount/currency matching.
3. Test checkout through account activation, final totals, purchase consent, cancellation and failure handling. Review public availability statements before enabling purchases.
4. Keep `PAYMENT_CHECKOUT_ENABLED = "false"` until an approved, tested integration is deployed. The frontend is independently disabled even if a server setting changes. Review both controls before enabling purchases.
5. Demonstration listings do not establish real inventory. Add genuine owner-authorised inventory before offering paid access based on real properties. Do not charge customers for sample availability.

Reference: [Razorpay website/app profile documentation](https://d6xcmfyh68wv8.cloudfront.net/docs/payments/dashboard/my-account/profile/). Policies and business disclosures must accurately reflect actual operations and the merchant application. Follow the merchant dashboard's account-specific requests.
