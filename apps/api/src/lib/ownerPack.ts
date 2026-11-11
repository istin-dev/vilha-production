import { now } from './security';

// The listing fee is one hidden LISTING_ALLOWANCE plan, priced from Settings and never shown on the Plans page.
// While it is on, a listing's first submission for review must use one paid listing.
export const OWNER_FEE_PLAN_ID='owner-listing-fee';
const eligiblePack=`SELECT s.id FROM subscriptions s JOIN plans p ON p.id=s.plan_id
  WHERE s.user_uid=? AND s.status='ACTIVE' AND s.expires_at>? AND s.allowance_used<s.allowance_total AND p.access_mode='LISTING_ALLOWANCE'
  ORDER BY s.expires_at,s.id LIMIT 1`;

export const OWNER_PACK_REQUIRED={code:'OWNER_PACK_REQUIRED',message:'Your listing is saved as a draft. Pay the listing fee to submit it for review.'};

/** The fee only applies once an admin has both switched it on and set an amount. */
export async function ownerPackEnabled(db:D1Database){
  return Boolean(await db.prepare("SELECT 1 FROM settings a JOIN settings b ON b.key='owner_listing_fee_minor' WHERE a.key='owner_pack_enabled' AND a.value_json='true'").first());
}

export async function ownerListingFee(db:D1Database){
  const row=await db.prepare("SELECT value_json FROM settings WHERE key='owner_listing_fee_minor'").first<{value_json:string}>();
  return row?Number(JSON.parse(row.value_json)):0;
}

/** The listing fee is sold only while it is on; older owner plans only under the legacy listing limit. */
export async function ownerPlanPurchasable(db:D1Database,planId:string){
  if(planId===OWNER_FEE_PLAN_ID)return ownerPackEnabled(db);
  return Boolean(await db.prepare("SELECT 1 FROM settings WHERE key='owner_listing_limit_enabled' AND value_json='true'").first());
}

export async function ownerPackRemaining(db:D1Database,uid:string){
  const row=await db.prepare(`SELECT COALESCE(SUM(s.allowance_total-s.allowance_used),0) remaining FROM subscriptions s JOIN plans p ON p.id=s.plan_id
    WHERE s.user_uid=? AND s.status='ACTIVE' AND s.expires_at>? AND s.allowance_used<s.allowance_total AND p.access_mode='LISTING_ALLOWANCE'`).bind(uid,now()).first<{remaining:number}>();
  return Number(row?.remaining??0);
}

/** True when this listing may go to review. Takes one paid listing the first time only. */
export async function claimOwnerPack(db:D1Database,listing:{id:string;first_submitted_at?:string|null;owner_pack_subscription_id?:string|null},uid:string){
  if(listing.first_submitted_at||listing.owner_pack_subscription_id||!await ownerPackEnabled(db))return true;
  const stamp=now();
  // One statement, so two submissions cannot both take the last paid listing.
  const claimed=await db.prepare(`UPDATE properties SET owner_pack_subscription_id=(${eligiblePack}) WHERE id=? AND owner_uid=? AND owner_pack_subscription_id IS NULL AND EXISTS(${eligiblePack})`)
    .bind(uid,stamp,listing.id,uid,uid,stamp).run();
  if(claimed.meta.changes)return true;
  // A simultaneous submit of this same listing may already have claimed it.
  const row=await db.prepare('SELECT owner_pack_subscription_id FROM properties WHERE id=? AND owner_uid=?').bind(listing.id,uid).first<{owner_pack_subscription_id:string|null}>();
  return Boolean(row?.owner_pack_subscription_id);
}
