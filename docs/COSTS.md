# Costs and limits

Checked against official provider documentation on 12 October 2026. Prices can change; re-check before enabling billing.

- Cloudflare Workers Paid has a USD 5/month account minimum, including 10 million requests and 30 million CPU-ms monthly; overages are usage-based. Free Workers have 100,000 requests/day and a 10 ms CPU limit.
- D1 Free includes 5 million rows read/day and 100,000 rows written/day. Paid includes 25 billion reads and 50 million writes/month, then metered charges. D1 Time Travel is 7 days on Free and 30 days on Paid.
- R2 includes 10 GB-month, 1 million Class A operations and 10 million Class B operations monthly; standard storage is USD 0.015/GB-month after the included tier, with operation charges and no internet egress fee.
- Firebase base Authentication supports email and social sign-in. If upgraded to Identity Platform, Spark is limited to 3,000 DAU for these providers; Blaze includes 50,000 MAU before usage pricing.
- Razorpay charges depend on the client’s merchant plan, payment method, taxes and negotiated terms. Confirm the merchant dashboard rate card; this project makes no hard-coded fee assumption.

Sources: Cloudflare Workers pricing, Cloudflare D1 limits/Time Travel, Cloudflare R2 pricing, Firebase Authentication/pricing, and the client’s Razorpay merchant pricing page. Billing alerts are notifications, not hard spending caps.
