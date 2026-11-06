import { Hono } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { Env, Variables } from '../types';
import { id, now, rateLimit } from './security';

/**
 * Owner referral & rewards. Owners share a code; a new account that registers with it is
 * linked to the referrer. A referral becomes ELIGIBLE automatically once the new owner has an
 * approved listing, and counts (APPROVED) only after an administrator approves it. Reaching a
 * milestone issues that milestone's reward once; the owner redeems it on an approved listing.
 */
export const referrals = new Hono<{ Bindings: Env; Variables: Variables }>();

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = /^VILHA[A-Z0-9]{4,9}$/;
/** A referral can only be attached to an account created within this window. */
const ATTRIBUTION_WINDOW_MS = 7 * 86_400_000;
const REASON = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');
const audit = (db: D1Database, actor: string, action: string, type: string, target: string, details: unknown, stamp: string) =>
  db.prepare('INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,?,?,?,?,?)').bind(id(), actor, action, type, target, JSON.stringify(details), stamp);

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(5));
  return `VILHA${Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')}`;
}

async function ensureCode(db: D1Database, uid: string) {
  const existing = await db.prepare('SELECT referral_code,is_active FROM owner_referral_codes WHERE owner_uid=?').bind(uid).first<{ referral_code: string; is_active: number }>();
  if (existing) return existing;
  for (let attempt = 0; attempt < 5; attempt++) {
    await db.prepare('INSERT OR IGNORE INTO owner_referral_codes(id,owner_uid,referral_code,is_active,created_at) VALUES(?,?,?,1,?)').bind(id(), uid, newCode(), now()).run();
    const row = await db.prepare('SELECT referral_code,is_active FROM owner_referral_codes WHERE owner_uid=?').bind(uid).first<{ referral_code: string; is_active: number }>();
    if (row) return row;
  }
  throw new Error('Could not create a referral code');
}

/** PENDING referrals whose new owner now has an approved listing become ELIGIBLE; unused rewards past expiry expire. */
export async function refreshReferrals(db: D1Database) {
  const stamp = now();
  await db.batch([
    db.prepare(`UPDATE owner_referrals SET status='ELIGIBLE',eligible_at=?,updated_at=? WHERE status='PENDING'
      AND EXISTS(SELECT 1 FROM properties p WHERE p.owner_uid=owner_referrals.referred_uid AND p.state='APPROVED')`).bind(stamp, stamp),
    db.prepare("UPDATE owner_rewards SET status='EXPIRED',updated_at=? WHERE status='AVAILABLE' AND expires_at IS NOT NULL AND expires_at<=?").bind(stamp, stamp),
  ]);
}

/** Issues every reached, active milestone reward that the owner does not have yet. */
async function issueRewards(db: D1Database, ownerUid: string, actor: string) {
  const stamp = now();
  const count = (await db.prepare("SELECT COUNT(*) n FROM owner_referrals WHERE referrer_uid=? AND status='APPROVED'").bind(ownerUid).first<{ n: number }>())?.n ?? 0;
  const due = await db.prepare(`SELECT * FROM referral_milestones m WHERE active=1 AND referrals_required<=?
    AND NOT EXISTS(SELECT 1 FROM owner_rewards r WHERE r.owner_uid=? AND r.milestone_id=m.id)`).bind(count, ownerUid).all<any>();
  for (const m of due.results) {
    const rewardId = id();
    const expires = m.redeem_within_days ? new Date(Date.now() + m.redeem_within_days * 86_400_000).toISOString() : null;
    const [insert] = await db.batch([
      db.prepare(`INSERT OR IGNORE INTO owner_rewards(id,owner_uid,milestone_id,referrals_required,reward_type,promotion_days,status,earned_at,expires_at,updated_at)
        VALUES(?,?,?,?,?,?,'AVAILABLE',?,?,?)`).bind(rewardId, ownerUid, m.id, m.referrals_required, m.reward_type, m.promotion_days, stamp, expires, stamp),
    ]);
    if (insert?.meta.changes) await audit(db, actor, 'REFERRAL_REWARD_ISSUED', 'owner_reward', rewardId, { ownerUid, milestone: m.referrals_required, rewardType: m.reward_type }, stamp).run();
  }
}

const shortName = (name: string | null) => {
  const parts = (name || 'Owner').trim().split(/\s+/);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1]![0]}.` : parts[0]!;
};

/* ------------------------------ Members ------------------------------ */

// Attach the signed-in (new) account to a referral code captured from an invite link.
referrals.post('/v1/workspace/referral-claim', async (c) => {
  const user = c.get('user');
  const limit = await rateLimit(c, `referral-claim:${user.uid}`, 10, 3_600_000);
  if (!limit.allowed) return c.json({ error: { message: 'Too many attempts. Please try again later.' } }, 429);
  const body = await c.req.json<{ code?: unknown }>().catch(() => null);
  const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase() : '';
  if (!CODE_PATTERN.test(code)) return c.json({ error: { code: 'INVALID_CODE', message: 'This referral code is not valid.' } }, 400);
  const me = await c.env.DB.prepare('SELECT created_at,email,phone FROM users WHERE firebase_uid=?').bind(user.uid).first<{ created_at: string; email: string; phone: string | null }>();
  if (!me) return c.json({ error: { message: 'Account not found.' } }, 404);
  if (await c.env.DB.prepare('SELECT 1 FROM owner_referrals WHERE referred_uid=?').bind(user.uid).first()) return c.json({ data: { attached: false, reason: 'ALREADY_REFERRED' } });
  if (Date.now() - new Date(me.created_at).getTime() > ATTRIBUTION_WINDOW_MS) return c.json({ error: { code: 'NOT_NEW_ACCOUNT', message: 'Referral codes can only be used when creating a new account.' } }, 409);
  const ref = await c.env.DB.prepare(`SELECT c.owner_uid,u.email,u.phone,u.status FROM owner_referral_codes c JOIN users u ON u.firebase_uid=c.owner_uid
    WHERE c.referral_code=? AND c.is_active=1`).bind(code).first<{ owner_uid: string; email: string; phone: string | null; status: string }>();
  if (!ref || ref.status !== 'ACTIVE') return c.json({ error: { code: 'INVALID_CODE', message: 'This referral code is not active.' } }, 404);
  if (ref.owner_uid === user.uid || ref.email.toLowerCase() === me.email.toLowerCase() || (ref.phone && ref.phone === me.phone))
    return c.json({ error: { code: 'SELF_REFERRAL', message: 'You cannot use your own referral code.' } }, 409);
  const stamp = now(), referralId = id();
  const result = await c.env.DB.prepare(`INSERT OR IGNORE INTO owner_referrals(id,referrer_uid,referred_uid,referral_code,registered_at,status,created_at,updated_at)
    VALUES(?,?,?,?,?,'PENDING',?,?)`).bind(referralId, ref.owner_uid, user.uid, code, me.created_at, stamp, stamp).run();
  if (result.meta.changes) await audit(c.env.DB, user.uid, 'REFERRAL_REGISTERED', 'owner_referral', referralId, { referrerUid: ref.owner_uid, code }, stamp).run();
  return c.json({ data: { attached: Boolean(result.meta.changes) } });
});

// The owner's Refer & Earn page.
referrals.get('/v1/workspace/referrals', async (c) => {
  const user = c.get('user');
  await refreshReferrals(c.env.DB);
  const code = await ensureCode(c.env.DB, user.uid);
  const [history, rewards, milestones, listings] = await Promise.all([
    c.env.DB.prepare(`SELECT r.id,r.registered_at,r.status,r.status_reason,u.display_name FROM owner_referrals r JOIN users u ON u.firebase_uid=r.referred_uid
      WHERE r.referrer_uid=? ORDER BY r.registered_at DESC LIMIT 200`).bind(user.uid).all<any>(),
    c.env.DB.prepare(`SELECT w.id,w.reward_type,w.referrals_required,w.promotion_days,w.status,w.earned_at,w.expires_at,w.redeemed_at,w.promotion_ends_at,w.revoked_reason,p.title redeemed_title,p.slug redeemed_slug
      FROM owner_rewards w LEFT JOIN properties p ON p.id=w.redeemed_property_id WHERE w.owner_uid=? ORDER BY w.earned_at DESC`).bind(user.uid).all<any>(),
    c.env.DB.prepare('SELECT referrals_required,reward_type,promotion_days,redeem_within_days FROM referral_milestones WHERE active=1 ORDER BY referrals_required').all<any>(),
    c.env.DB.prepare("SELECT id,title,locality,promoted_until,featured_until FROM properties WHERE owner_uid=? AND state='APPROVED' ORDER BY approved_at DESC LIMIT 100").bind(user.uid).all<any>(),
  ]);
  const rows = history.results;
  const successful = rows.filter((r) => r.status === 'APPROVED').length;
  return c.json({ data: {
    code: code.referral_code,
    active: code.is_active === 1,
    link: `https://vilha.in/register?ref=${code.referral_code}`,
    summary: {
      successful,
      pending: rows.filter((r) => r.status === 'PENDING' || r.status === 'ELIGIBLE').length,
      rejected: rows.filter((r) => r.status === 'REJECTED').length,
      rewardsEarned: rewards.results.length,
      rewardsAvailable: rewards.results.filter((r) => r.status === 'AVAILABLE').length,
    },
    milestones: milestones.results,
    history: rows.map((r) => ({ id: r.id, name: shortName(r.display_name), registeredAt: r.registered_at, status: r.status, reason: r.status === 'REJECTED' ? r.status_reason : null, counted: r.status === 'APPROVED' })),
    rewards: rewards.results,
    listings: listings.results,
  } });
});

// Redeem an available reward on one of the owner's approved listings.
referrals.post('/v1/workspace/rewards/:id/redeem', async (c) => {
  const user = c.get('user'), rewardId = c.req.param('id');
  const body = await c.req.json<{ propertyId?: unknown }>().catch(() => null);
  const propertyId = typeof body?.propertyId === 'string' ? body.propertyId : '';
  await refreshReferrals(c.env.DB);
  const reward = await c.env.DB.prepare("SELECT reward_type,promotion_days FROM owner_rewards WHERE id=? AND owner_uid=? AND status='AVAILABLE'").bind(rewardId, user.uid).first<{ reward_type: string; promotion_days: number }>();
  if (!reward) return c.json({ error: { message: 'This reward is not available. It may have been used, expired or cancelled.' } }, 409);
  const property = await c.env.DB.prepare("SELECT promoted_until,featured_until FROM properties WHERE id=? AND owner_uid=? AND state='APPROVED'").bind(propertyId, user.uid).first<{ promoted_until: string | null; featured_until: string | null }>();
  if (!property) return c.json({ error: { message: 'Choose one of your published listings.' } }, 400);
  const stamp = now();
  const column = reward.reward_type === 'FEATURED_LISTING' ? 'featured_until' : 'promoted_until';
  const current = reward.reward_type === 'FEATURED_LISTING' ? property.featured_until : property.promoted_until;
  // A second reward on the same listing extends its current promotion instead of overlapping it.
  const startMs = Math.max(Date.now(), current ? new Date(current).getTime() : 0);
  const ends = new Date(startMs + reward.promotion_days * 86_400_000).toISOString();
  const [claimed] = await c.env.DB.batch([
    c.env.DB.prepare("UPDATE owner_rewards SET status='REDEEMED',redeemed_property_id=?,redeemed_at=?,promotion_ends_at=?,updated_at=? WHERE id=? AND owner_uid=? AND status='AVAILABLE'").bind(propertyId, stamp, ends, stamp, rewardId, user.uid),
    c.env.DB.prepare(`UPDATE properties SET ${column}=?,updated_at=updated_at WHERE id=? AND EXISTS(SELECT 1 FROM owner_rewards WHERE id=? AND redeemed_property_id=? AND redeemed_at=?)`).bind(ends, propertyId, rewardId, propertyId, stamp),
    audit(c.env.DB, user.uid, 'REFERRAL_REWARD_REDEEMED', 'owner_reward', rewardId, { propertyId, rewardType: reward.reward_type, ends }, stamp),
  ]);
  if (!claimed?.meta.changes) return c.json({ error: { message: 'This reward was already used.' } }, 409);
  return c.json({ data: { redeemed: true, promotionEndsAt: ends } });
});

/* ------------------------------ Admin ------------------------------ */

referrals.get('/v1/manage/referrals', async (c) => {
  await refreshReferrals(c.env.DB);
  const [rows, referrers, rewards, milestones] = await Promise.all([
    c.env.DB.prepare(`SELECT r.*,ru.display_name referrer_name,ru.email referrer_email,ru.phone referrer_phone,
        nu.display_name referred_name,nu.email referred_email,nu.phone referred_phone,nu.status referred_account_status,
        (SELECT COUNT(*) FROM properties p WHERE p.owner_uid=r.referred_uid AND p.state!='DRAFT') submitted_listings,
        (SELECT COUNT(*) FROM properties p WHERE p.owner_uid=r.referred_uid AND p.state='APPROVED') approved_listings,
        (SELECT COUNT(*) FROM users o WHERE o.phone=nu.phone AND o.firebase_uid<>nu.firebase_uid) phone_shared_with
      FROM owner_referrals r JOIN users ru ON ru.firebase_uid=r.referrer_uid JOIN users nu ON nu.firebase_uid=r.referred_uid
      ORDER BY CASE r.status WHEN 'ELIGIBLE' THEN 0 WHEN 'PENDING' THEN 1 ELSE 2 END, r.registered_at DESC LIMIT 500`).all<any>(),
    c.env.DB.prepare(`SELECT c.owner_uid,c.referral_code,c.is_active,u.display_name,u.email,
        SUM(r.status='APPROVED') approved,SUM(r.status IN ('PENDING','ELIGIBLE')) pending,SUM(r.status='REJECTED') rejected,COUNT(r.id) total,
        (SELECT COUNT(*) FROM owner_rewards w WHERE w.owner_uid=c.owner_uid) rewards
      FROM owner_referral_codes c JOIN users u ON u.firebase_uid=c.owner_uid LEFT JOIN owner_referrals r ON r.referrer_uid=c.owner_uid
      GROUP BY c.owner_uid ORDER BY approved DESC,total DESC LIMIT 500`).all<any>(),
    c.env.DB.prepare(`SELECT w.*,u.display_name owner_name,u.email owner_email,p.title redeemed_title,p.slug redeemed_slug
      FROM owner_rewards w JOIN users u ON u.firebase_uid=w.owner_uid LEFT JOIN properties p ON p.id=w.redeemed_property_id ORDER BY w.earned_at DESC LIMIT 500`).all<any>(),
    c.env.DB.prepare('SELECT * FROM referral_milestones ORDER BY referrals_required').all<any>(),
  ]);
  const referrals = rows.results.map((r) => {
    const checks = {
      hasApprovedListing: r.approved_listings > 0,
      hasPhone: Boolean(r.referred_phone),
      phoneUnique: Boolean(r.referred_phone) && r.phone_shared_with === 0,
      notReferrersPhone: !r.referred_phone || r.referred_phone !== r.referrer_phone,
      accountActive: r.referred_account_status === 'ACTIVE',
    };
    return { ...r, checks, eligible: Object.values(checks).every(Boolean) };
  });
  return c.json({ data: { referrals, referrers: referrers.results, rewards: rewards.results, milestones: milestones.results } });
});

// Approve, reject or manually move a referral back to pending. Every change is audited.
referrals.patch('/v1/manage/referrals/:id', async (c) => {
  const actor = c.get('user').uid, referralId = c.req.param('id');
  const body = await c.req.json<{ status?: unknown; reason?: unknown }>().catch(() => null);
  const status = typeof body?.status === 'string' ? body.status : '';
  const reason = REASON(body?.reason);
  if (!['APPROVED', 'REJECTED', 'PENDING'].includes(status)) return c.json({ error: { message: 'Choose approve, reject or pending.' } }, 400);
  if (reason.length > 500) return c.json({ error: { message: 'Keep the reason under 500 characters.' } }, 400);
  if (status !== 'APPROVED' && reason.length < 5) return c.json({ error: { message: 'Add a reason of at least 5 characters.' } }, 400);
  await refreshReferrals(c.env.DB);
  const row = await c.env.DB.prepare(`SELECT r.status,r.referrer_uid,r.referred_uid,nu.phone referred_phone,ru.phone referrer_phone,nu.status account_status,
      (SELECT COUNT(*) FROM properties p WHERE p.owner_uid=r.referred_uid AND p.state='APPROVED') approved_listings,
      (SELECT COUNT(*) FROM users o WHERE o.phone=nu.phone AND o.firebase_uid<>nu.firebase_uid) phone_shared_with
    FROM owner_referrals r JOIN users nu ON nu.firebase_uid=r.referred_uid JOIN users ru ON ru.firebase_uid=r.referrer_uid WHERE r.id=?`).bind(referralId).first<any>();
  if (!row) return c.json({ error: { message: 'Referral not found.' } }, 404);
  if (status === 'APPROVED') {
    const problems = [
      row.approved_listings > 0 ? '' : 'the new owner has no approved listing yet',
      row.referred_phone ? '' : 'the new owner has no mobile number',
      row.referred_phone && row.phone_shared_with > 0 ? 'their mobile number is used by another account' : '',
      row.referred_phone && row.referred_phone === row.referrer_phone ? 'their mobile number is the referrer’s' : '',
      row.account_status === 'ACTIVE' ? '' : 'their account is blocked',
    ].filter(Boolean);
    if (problems.length) return c.json({ error: { code: 'NOT_ELIGIBLE', message: `Cannot approve: ${problems.join('; ')}.` } }, 409);
  }
  const stamp = now();
  const nextStatus = status === 'PENDING' && row.approved_listings > 0 ? 'ELIGIBLE' : status;
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE owner_referrals SET status=?,status_reason=?,decided_at=?,decided_by_uid=?,updated_at=? WHERE id=?').bind(nextStatus, reason || null, stamp, actor, stamp, referralId),
    audit(c.env.DB, actor, `REFERRAL_${nextStatus}`, 'owner_referral', referralId, { from: row.status, to: nextStatus, reason: reason || null, referrerUid: row.referrer_uid }, stamp),
  ]);
  if (nextStatus === 'APPROVED') await issueRewards(c.env.DB, row.referrer_uid, actor);
  return c.json({ data: { status: nextStatus } });
});

// Cancel a reward (and end its promotion if it was already used).
referrals.patch('/v1/manage/rewards/:id', async (c) => {
  const actor = c.get('user').uid, rewardId = c.req.param('id');
  const body = await c.req.json<{ action?: unknown; reason?: unknown }>().catch(() => null);
  const reason = REASON(body?.reason);
  if (body?.action !== 'REVOKE') return c.json({ error: { message: 'Unsupported action.' } }, 400);
  if (reason.length < 5 || reason.length > 500) return c.json({ error: { message: 'Add a reason of 5 to 500 characters.' } }, 400);
  const reward = await c.env.DB.prepare('SELECT status,reward_type,redeemed_property_id,promotion_ends_at FROM owner_rewards WHERE id=?').bind(rewardId).first<any>();
  if (!reward) return c.json({ error: { message: 'Reward not found.' } }, 404);
  if (!['AVAILABLE', 'REDEEMED'].includes(reward.status)) return c.json({ error: { message: 'Only available or used rewards can be cancelled.' } }, 409);
  const stamp = now();
  // After revoking, rebuild the listing's promotion from the rewards still in use. The property is read
  // from the reward row inside the batch, so a redeem racing this cancel is still undone, and stacked
  // rewards keep only the days of those not cancelled (each stacked reward's end already includes earlier ones).
  // Days granted by an admin (admin_promotions) are kept as well.
  const rebuild = (column: string, type: string) => c.env.DB.prepare(`UPDATE properties SET ${column}=NULLIF(MAX(
      COALESCE((SELECT MAX(promotion_ends_at) FROM owner_rewards WHERE redeemed_property_id=properties.id AND reward_type=? AND status='REDEEMED'),''),
      COALESCE((SELECT MAX(ends_at) FROM admin_promotions WHERE property_id=properties.id AND promotion_type=? AND cancelled_at IS NULL),'')),'')
    WHERE id=(SELECT redeemed_property_id FROM owner_rewards WHERE id=?)`).bind(type, type, rewardId);
  const [revoked] = await c.env.DB.batch([
    c.env.DB.prepare("UPDATE owner_rewards SET status='REVOKED',revoked_reason=?,updated_at=? WHERE id=? AND status IN ('AVAILABLE','REDEEMED')").bind(reason, stamp, rewardId),
    rebuild('featured_until', 'FEATURED_LISTING'),
    rebuild('promoted_until', 'PROMOTED_LISTING'),
    audit(c.env.DB, actor, 'REFERRAL_REWARD_REVOKED', 'owner_reward', rewardId, { reason, previous: reward.status }, stamp),
  ]);
  if (!revoked?.meta.changes) return c.json({ error: { message: 'Only available or used rewards can be cancelled.' } }, 409);
  return c.json({ data: { status: 'REVOKED' } });
});

// Turn an owner's referral code on or off.
referrals.patch('/v1/manage/referral-codes/:uid', async (c) => {
  const actor = c.get('user').uid, uid = c.req.param('uid');
  const body = await c.req.json<{ active?: unknown }>().catch(() => null);
  if (typeof body?.active !== 'boolean') return c.json({ error: { message: 'Choose whether the code is active.' } }, 400);
  const stamp = now();
  const [result] = await c.env.DB.batch([
    c.env.DB.prepare('UPDATE owner_referral_codes SET is_active=? WHERE owner_uid=?').bind(body.active ? 1 : 0, uid),
    audit(c.env.DB, actor, body.active ? 'REFERRAL_CODE_ENABLED' : 'REFERRAL_CODE_DISABLED', 'user', uid, {}, stamp),
  ]);
  if (!result?.meta.changes) return c.json({ error: { message: 'Referral code not found.' } }, 404);
  return c.json({ data: { active: body.active } });
});

const milestoneInput = (body: any) => {
  const required = body?.referralsRequired, days = body?.promotionDays, within = body?.redeemWithinDays;
  if (!Number.isInteger(required) || required < 1 || required > 1000) return 'Referrals needed must be 1 to 1000.';
  if (!['PROMOTED_LISTING', 'FEATURED_LISTING'].includes(body?.rewardType)) return 'Choose a reward type.';
  if (!Number.isInteger(days) || days < 1 || days > 365) return 'Promotion length must be 1 to 365 days.';
  if (within !== null && (!Number.isInteger(within) || within < 1 || within > 3650)) return 'Use-within days must be 1 to 3650, or empty for no expiry.';
  if (typeof body?.active !== 'boolean') return 'Choose whether the milestone is active.';
  return '';
};

referrals.post('/v1/manage/referral-milestones', async (c) => {
  const body = await c.req.json<any>().catch(() => null);
  const problem = milestoneInput(body);
  if (problem) return c.json({ error: { message: problem } }, 400);
  const stamp = now(), milestoneId = id(), actor = c.get('user').uid;
  try {
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO referral_milestones(id,referrals_required,reward_type,promotion_days,redeem_within_days,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)')
        .bind(milestoneId, body.referralsRequired, body.rewardType, body.promotionDays, body.redeemWithinDays, body.active ? 1 : 0, stamp, stamp),
      audit(c.env.DB, actor, 'REFERRAL_MILESTONE_CREATED', 'referral_milestone', milestoneId, body, stamp),
    ]);
  } catch { return c.json({ error: { message: 'A milestone with that number of referrals already exists.' } }, 409); }
  return c.json({ data: { id: milestoneId } }, 201);
});

// Changes apply to rewards issued from now on; already issued rewards keep their terms.
referrals.patch('/v1/manage/referral-milestones/:id', async (c) => {
  const body = await c.req.json<any>().catch(() => null);
  const problem = milestoneInput(body);
  if (problem) return c.json({ error: { message: problem } }, 400);
  const stamp = now(), actor = c.get('user').uid, milestoneId = c.req.param('id');
  try {
    const [result] = await c.env.DB.batch([
      c.env.DB.prepare('UPDATE referral_milestones SET referrals_required=?,reward_type=?,promotion_days=?,redeem_within_days=?,active=?,updated_at=? WHERE id=?')
        .bind(body.referralsRequired, body.rewardType, body.promotionDays, body.redeemWithinDays, body.active ? 1 : 0, stamp, milestoneId),
      audit(c.env.DB, actor, 'REFERRAL_MILESTONE_UPDATED', 'referral_milestone', milestoneId, body, stamp),
    ]);
    if (!result?.meta.changes) return c.json({ error: { message: 'Milestone not found.' } }, 404);
  } catch { return c.json({ error: { message: 'A milestone with that number of referrals already exists.' } }, 409); }
  return c.json({ data: { updated: true } });
});
