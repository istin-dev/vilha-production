# Cashfree website readiness - 20 October 2026

## This release

Public Home/About describe Vilha as property classifieds and digital information access. One-time credit packs purchase access to individual property information, additional photos and advertiser contacts; property purchase amounts, rent and deposits are not collected by Vilha. Existing sample labels remain, with an explicit demonstration explanation on About. Merchant identity, address, support/grievance contact, published prices, existing records and actual credit rules are retained.

Privacy, About, service delivery and Plans identify Cashfree as the intended provider with onboarding/integration pending. They do not claim merchant approval or working Cashfree payments. Terms now distinguish expiry of unspent purchased credits from continuing access to properties already unlocked. Refund eligibility for an unused purchase is based on whether credits from that purchase or its listing allowance were used. Refund request/review/initiation timelines remain unchanged. Public policy pages and homepage HTML are rendered for readers without JavaScript too.

All Worker environments explicitly select `PAYMENT_PROVIDER=CASHFREE`, with `PAYMENT_CHECKOUT_ENABLED=false`. The public configuration exposes the intended provider. New Cashfree orders remain unavailable even if the enable flag is accidentally changed or legacy Razorpay keys are present. Legacy code/webhooks and payment references remain for historical records. This is an application-readiness release, not a Cashfree payment adapter implementation.

## Still required before collecting money

1. Owner completes Cashfree KYC, bank verification and business/category approval, responding to its account-specific requirements. Data & Information Services was suggested from the supplied category list based on the current paid offering; Cashfree assigns/confirms the final category.
2. Build a Cashfree order/checkout integration with server-verified confirmation and signed webhooks, provider-specific payment references, duplicate/retry handling, credit activation and refund reconciliation. Historical payments must retain their actual provider.
3. Configure credentials securely in the Worker, update browser checkout permissions/CSP for the verified integration, and test in sandbox. Do not paste private keys in chat or public frontend configuration.
4. Validate successful, pending, failed and duplicate payments, credit top-ups before pack expiry, refunds and credit expiry before enabling approved live processing.

Existing Razorpay keys cannot simply be replaced with Cashfree keys. The server currently deliberately rejects new Cashfree purchases. Website changes do not guarantee provider approval. Sample properties must remain identified as demonstrations, not presented as genuine inventory or proof of delivering a genuine paid property service.

## Validation

Web/API type checks and production builds passed. 96 API/security tests passed; one unrelated opt-in live Firebase deletion test skipped. The new integration test confirms Cashfree and unknown provider selections fail closed even with the enable flag and legacy keys, without calling a provider or creating a payment record. Browser/static release evidence is in `docs/qa-cashfree-release/`; pre-change public review evidence is in `docs/qa-cashfree-review/`.

No database migration, balance reset, property mutation, account change, merchant submission or payment collection is part of this release.
