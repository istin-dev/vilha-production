# Owner Referral & Rewards

Owners invite other property owners; approved referrals earn listing promotions.

## Owner flow (Dashboard → Refer & Earn)

- Every owner gets one code (`VILHA` + 5 characters) and link `https://vilha.in/register?ref=CODE`, with Copy link, Share on WhatsApp and the phone's share sheet.
- Visiting any page with `?ref=CODE` remembers the code on that device for 30 days. After the visitor signs up (email or Google), the account is linked to the referrer once. Only accounts created within the last 7 days can be linked; own codes, the same email and the same mobile number are refused.
- The page shows successful/pending referrals, rewards earned/available, progress to the next milestone, rewards (with "Use on a listing") and the referral history (names shortened, e.g. "Kumar S.").

## When a referral counts

1. New account registered with the link (`PENDING`, "Waiting for listing").
2. The new owner has an approved listing → automatically `ELIGIBLE` ("Ready to review"). Listing submission already requires a verified email.
3. An admin approves it (`APPROVED`, counted). Approval is refused unless the new owner has a mobile number that no other account uses, it differs from the referrer's, and the account is active. Rejections need a reason, shown to the referrer.

Mobile numbers are not SMS-verified (that needs Firebase SMS, a paid service); uniqueness plus admin review is used instead.

## Rewards

Default milestones (Admin → Referral Management → Reward settings):

| Successful referrals | Reward | Effect |
|---|---|---|
| 3 | Free Promotional Listing | Listing near the top of search with a "Promoted" badge for 15 days |
| 5 | Featured Property Promotion | Listing first in search with a "Featured" badge for 30 days |

Rewards are created automatically when approved referrals reach a milestone, at most once per owner per milestone (database unique key), and must be used within 90 days. Terms are copied when issued, so later milestone edits don't change issued rewards. The owner applies a reward to one of their published listings; a second reward on the same listing extends it. Promotion order applies to the default "Newest first" search sort.

## Admin (Admin console → Referral Management)

- **Referrals:** filter by status; see both owners, contact details, listing counts and eligibility checks; Approve / Reject (reason) / Move to pending (reason).
- **Referring owners:** counts per owner; pause or re-enable a code.
- **Rewards:** every reward with status, dates and the listing it was used on; Cancel (reason) also ends an active promotion.
- **Reward settings:** edit or add milestones (referrals needed, reward type, promotion days, use-within days, active).

Every change is written to the audit log (`REFERRAL_*`). Tables: `owner_referral_codes`, `owner_referrals`, `referral_milestones`, `owner_rewards`; `properties.promoted_until` / `featured_until` (migration `0028_owner_referrals.sql`). API: `/v1/workspace/referrals`, `/v1/workspace/referral-claim`, `/v1/workspace/rewards/:id/redeem`, `/v1/manage/referrals`, `/v1/manage/rewards/:id`, `/v1/manage/referral-codes/:uid`, `/v1/manage/referral-milestones`.
