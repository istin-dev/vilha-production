import { Hono, type Context } from 'hono';
import type { D1Database } from '@cloudflare/workers-types';
import type { Env, Variables } from '../types';
import { id, now, optionalAuthenticate, rateLimit, verifyTurnstile } from './security';

/**
 * Admin console tools: overview totals, revenue report, CSV exports, member detail and profile fixes,
 * listing edits, admin-granted promotions, listing statistics and visitor reports.
 * Everything under /v1/manage/* is already limited to signed-in administrators by the management router.
 */
export const adminTools = new Hono<{ Bindings: Env; Variables: Variables }>();
type Ctx = Context<{ Bindings: Env; Variables: Variables }>;

const NOW_SQL = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
/** India date (UTC+5:30) used for daily view counts and report grouping. */
export const indiaDay = (ms = Date.now()) => new Date(ms + 330 * 60_000).toISOString().slice(0, 10);
const IST = (column: string) => `datetime(${column},'+330 minutes')`;
const audit = (db: D1Database, actor: string, action: string, type: string, target: string, details: unknown, stamp: string) =>
  db.prepare('INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,?,?,?,?,?)').bind(id(), actor, action, type, target, JSON.stringify(details), stamp);

/** Page, page size and search text shared by every paginated admin list. */
export function paging(c: Ctx, defaultLimit = 25) {
  const page = Math.max(1, Math.min(1_000_000, Math.floor(Number(c.req.query('page'))) || 1));
  const limit = Math.max(1, Math.min(100, Math.floor(Number(c.req.query('limit'))) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit, search: (c.req.query('search') ?? '').trim().slice(0, 120) };
}

/** Spreadsheet-safe CSV: quotes every cell and neutralises formula prefixes (=, +, -, @). */
function csv(rows: (string | number | null | undefined)[][]) {
  const cell = (value: string | number | null | undefined) => {
    let text = value == null ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return '﻿' + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
const rupees = (minor: number | null | undefined) => ((minor ?? 0) / 100).toFixed(2);
const istStamp = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 16).replace('T', ' ') : '');

/* ------------------------------ Overview and revenue ------------------------------ */

adminTools.get('/v1/manage/stats', async (c) => {
  const row = await c.env.DB.prepare(`SELECT
    (SELECT COUNT(*) FROM properties WHERE state='PENDING_REVIEW') pending,
    (SELECT COUNT(*) FROM properties WHERE state='APPROVED') live,
    (SELECT COUNT(*) FROM users u WHERE NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=u.firebase_uid AND d.state='COMPLETE')) members,
    (SELECT COUNT(*) FROM users WHERE role='OWNER') owners,
    (SELECT COUNT(*) FROM users WHERE created_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days')) newMembers,
    (SELECT COALESCE(SUM(amount_minor-COALESCE(refunded_minor,0)),0) FROM payments WHERE status IN ('CAPTURED','REFUNDED')) revenue,
    (SELECT COUNT(*) FROM payments WHERE status IN ('CAPTURED','REFUNDED')) paid,
    (SELECT COUNT(*) FROM subscriptions WHERE status='ACTIVE' AND expires_at>${NOW_SQL}) activeSubs,
    (SELECT COUNT(*) FROM contact_messages WHERE status='NEW') newMessages,
    (SELECT COUNT(*) FROM listing_reports WHERE status='OPEN') openReports`).first<Record<string, number>>();
  return c.json({ data: row });
});

adminTools.get('/v1/manage/revenue', async (c) => {
  const paid = "p.status IN ('CAPTURED','REFUNDED')";
  const [months, plans, days] = await Promise.all([
    c.env.DB.prepare(`SELECT substr(${IST('p.created_at')},1,7) month,COUNT(*) orders,SUM(p.amount_minor) gross,SUM(COALESCE(p.refunded_minor,0)) refunded
      FROM payments p WHERE ${paid} AND p.created_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-400 days') GROUP BY month ORDER BY month DESC LIMIT 12`).all<any>(),
    c.env.DB.prepare(`SELECT COALESCE(p.purchased_name,pl.name) plan,COUNT(*) orders,SUM(p.amount_minor-COALESCE(p.refunded_minor,0)) net
      FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE ${paid} GROUP BY plan ORDER BY net DESC`).all<any>(),
    c.env.DB.prepare(`SELECT substr(${IST('p.created_at')},1,10) day,COUNT(*) orders,SUM(p.amount_minor-COALESCE(p.refunded_minor,0)) net
      FROM payments p WHERE ${paid} AND p.created_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-31 days') GROUP BY day ORDER BY day`).all<any>(),
  ]);
  return c.json({ data: {
    months: months.results.map((m) => ({ month: m.month, orders: m.orders, grossMinor: m.gross, refundedMinor: m.refunded, netMinor: m.gross - m.refunded })),
    plans: plans.results.map((p) => ({ plan: p.plan, orders: p.orders, netMinor: p.net })),
    days: days.results.map((d) => ({ day: d.day, orders: d.orders, netMinor: d.net })),
  } });
});

/* ------------------------------ CSV exports ------------------------------ */

adminTools.get('/v1/manage/export/payments', async (c) => {
  const from = c.req.query('from') ?? '', to = c.req.query('to') ?? '';
  const valid = (d: string) => d === '' || /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (!valid(from) || !valid(to)) return c.json({ error: { message: 'Choose valid dates.' } }, 400);
  // Dates are India dates; convert the window to UTC instants.
  const start = from ? new Date(`${from}T00:00:00+05:30`).toISOString() : '';
  const end = to ? new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86_400_000).toISOString() : '';
  const rows = await c.env.DB.prepare(`SELECT p.created_at,COALESCE(p.provider_order_id,p.razorpay_order_id) order_id,COALESCE(p.provider_payment_id,p.razorpay_payment_id) payment_id,
    COALESCE(p.provider,'RAZORPAY') provider,u.display_name,u.email,u.phone,COALESCE(p.purchased_name,pl.name) plan,p.amount_minor,COALESCE(p.refunded_minor,0) refunded_minor,p.status
    FROM payments p JOIN users u ON u.firebase_uid=p.user_uid JOIN plans pl ON pl.id=p.plan_id
    WHERE (?='' OR p.created_at>=?) AND (?='' OR p.created_at<?) ORDER BY p.created_at DESC LIMIT 20000`).bind(start, start, end, end).all<any>();
  const body = csv([
    ['Date (IST)', 'Order ID', 'Payment ID', 'Provider', 'Customer', 'Email', 'Phone', 'Plan', 'Amount (INR)', 'Refunded (INR)', 'Net (INR)', 'Status'],
    ...rows.results.map((r) => [istStamp(r.created_at), r.order_id, r.payment_id, r.provider, r.display_name, r.email, r.phone, r.plan, rupees(r.amount_minor), rupees(r.refunded_minor),
      ['CAPTURED', 'REFUNDED'].includes(r.status) ? rupees(r.amount_minor - r.refunded_minor) : '0.00', r.status]),
  ]);
  await audit(c.env.DB, c.get('user').uid, 'PAYMENTS_EXPORTED', 'export', 'payments', { from, to, rows: rows.results.length }, now()).run();
  return new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="vilha-payments-${from || 'all'}-${to || indiaDay()}.csv"`, 'cache-control': 'private, no-store' } });
});

adminTools.get('/v1/manage/export/users', async (c) => {
  const rows = await c.env.DB.prepare(`SELECT u.display_name,u.email,u.phone,u.role,u.status,u.created_at,
    (SELECT COUNT(*) FROM properties p WHERE p.owner_uid=u.firebase_uid AND p.state='APPROVED') live,
    COALESCE((SELECT SUM(remaining) FROM credit_lots l WHERE l.user_uid=u.firebase_uid AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>${NOW_SQL})),0) credits
    FROM users u WHERE NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=u.firebase_uid) ORDER BY u.created_at DESC LIMIT 50000`).all<any>();
  const body = csv([
    ['Name', 'Email', 'Phone', 'Type', 'Status', 'Joined (IST)', 'Live listings', 'Available credits'],
    ...rows.results.map((r) => [r.display_name, r.email, r.phone, r.role, r.status, istStamp(r.created_at), r.live, r.credits]),
  ]);
  await audit(c.env.DB, c.get('user').uid, 'MEMBERS_EXPORTED', 'export', 'users', { rows: rows.results.length }, now()).run();
  return new Response(body, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="vilha-members-${indiaDay()}.csv"`, 'cache-control': 'private, no-store' } });
});

/* ------------------------------ Members ------------------------------ */

// Everything about one member on a single screen, for phone support.
adminTools.get('/v1/manage/members/:uid', async (c) => {
  const uid = c.req.param('uid');
  const user = await c.env.DB.prepare(`SELECT firebase_uid,email,display_name,phone,role,status,listing_restricted,is_main_admin,created_at,updated_at,
    EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=u.firebase_uid) deleted FROM users u WHERE firebase_uid=?`).bind(uid).first<any>();
  if (!user) return c.json({ error: { message: 'Member not found.' } }, 404);
  const [listings, payments, lots, adjustments, unlocks, unlockCount, referredBy, referrals, reports, samePhone] = await Promise.all([
    c.env.DB.prepare(`SELECT p.id,p.slug,p.title,p.locality,p.state,p.price_minor,p.updated_at,p.featured_until,p.promoted_until,
      COALESCE((SELECT SUM(views) FROM property_views v WHERE v.property_id=p.id),0) views,(SELECT COUNT(*) FROM enquiries e WHERE e.property_id=p.id) enquiries
      FROM properties p WHERE p.owner_uid=? ORDER BY p.updated_at DESC LIMIT 100`).bind(uid).all(),
    c.env.DB.prepare(`SELECT p.id,p.created_at,p.status,p.amount_minor,COALESCE(p.refunded_minor,0) refunded_minor,COALESCE(p.provider,'RAZORPAY') provider,
      COALESCE(p.provider_order_id,p.razorpay_order_id) order_id,COALESCE(p.purchased_name,pl.name) plan_name FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE p.user_uid=? ORDER BY p.created_at DESC LIMIT 50`).bind(uid).all(),
    c.env.DB.prepare('SELECT id,source,total,remaining,expires_at,revoked_at,created_at FROM credit_lots WHERE user_uid=? ORDER BY created_at DESC LIMIT 50').bind(uid).all(),
    c.env.DB.prepare('SELECT a.id,a.delta,a.reason,a.created_at,u.email actor_email FROM credit_adjustments a LEFT JOIN users u ON u.firebase_uid=a.actor_uid WHERE a.user_uid=? ORDER BY a.created_at DESC LIMIT 50').bind(uid).all(),
    c.env.DB.prepare(`SELECT g.property_id,p.title,p.slug,p.state,g.locked_at,COALESCE(g.last_unlocked_at,g.created_at) unlocked_at FROM property_unlocks g JOIN properties p ON p.id=g.property_id
      WHERE g.user_uid=? ORDER BY COALESCE(g.last_unlocked_at,g.created_at) DESC LIMIT 20`).bind(uid).all(),
    c.env.DB.prepare('SELECT COUNT(*) n FROM property_unlocks WHERE user_uid=?').bind(uid).first<{ n: number }>(),
    c.env.DB.prepare('SELECT r.status,r.created_at,u.display_name,u.email FROM owner_referrals r JOIN users u ON u.firebase_uid=r.referrer_uid WHERE r.referred_uid=?').bind(uid).first(),
    c.env.DB.prepare("SELECT COUNT(*) total,SUM(status='APPROVED') approved FROM owner_referrals WHERE referrer_uid=?").bind(uid).first<{ total: number; approved: number | null }>(),
    c.env.DB.prepare('SELECT COUNT(*) n FROM listing_reports WHERE reporter_uid=?').bind(uid).first<{ n: number }>(),
    user.phone ? c.env.DB.prepare('SELECT display_name,email FROM users WHERE phone=? AND firebase_uid!=? LIMIT 5').bind(user.phone, uid).all() : Promise.resolve({ results: [] }),
  ]);
  const stamp = now();
  const credits = (lots.results as any[]).filter((l) => !l.revoked_at && (!l.expires_at || l.expires_at > stamp)).reduce((sum, l) => sum + l.remaining, 0);
  return c.json({ data: {
    member: { ...user, deleted: Boolean(user.deleted), available_credits: credits },
    listings: listings.results, payments: payments.results, creditLots: lots.results, adjustments: adjustments.results,
    unlocks: unlocks.results, unlockCount: unlockCount?.n ?? 0, referredBy: referredBy ?? null,
    referrals: { total: referrals?.total ?? 0, approved: referrals?.approved ?? 0 }, reportsFiled: reports?.n ?? 0, samePhone: samePhone.results,
  } });
});

// Correct a member's name or mobile number (e.g. a typo that blocks referral approval).
adminTools.patch('/v1/manage/members/:uid/profile', async (c) => {
  const uid = c.req.param('uid'), actor = c.get('user').uid;
  const body = await c.req.json<{ name?: unknown; phone?: unknown }>().catch(() => null);
  if (!body || (body.name === undefined && body.phone === undefined)) return c.json({ error: { message: 'Nothing to update.' } }, 400);
  const target = await c.env.DB.prepare('SELECT display_name,phone,EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=users.firebase_uid) deleted FROM users WHERE firebase_uid=?').bind(uid).first<{ display_name: string; phone: string | null; deleted: number }>();
  if (!target) return c.json({ error: { message: 'Member not found.' } }, 404);
  if (target.deleted) return c.json({ error: { message: 'This account has been deleted.' } }, 409);
  const updates: string[] = [], values: unknown[] = [], changes: Record<string, { from: unknown; to: unknown }> = {};
  if (body.name !== undefined) {
    const name = String(body.name).trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 120) return c.json({ error: { message: 'Enter a name between 2 and 120 characters.' } }, 400);
    updates.push('display_name=?'); values.push(name); changes.name = { from: target.display_name, to: name };
  }
  if (body.phone !== undefined) {
    const raw = String(body.phone).replace(/[^0-9]/g, '').replace(/^91(?=\d{10}$)/, '');
    const phone = raw === '' ? null : raw;
    if (phone !== null && !/^[6-9]\d{9}$/.test(phone)) return c.json({ error: { message: 'Enter a valid 10-digit Indian mobile number, or leave it empty.' } }, 400);
    updates.push('phone=?'); values.push(phone); changes.phone = { from: target.phone, to: phone };
  }
  const stamp = now();
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE users SET ${updates.join(',')},updated_at=? WHERE firebase_uid=?`).bind(...values, stamp, uid),
    audit(c.env.DB, actor, 'MEMBER_PROFILE_UPDATED', 'user', uid, changes, stamp),
  ]);
  const phone = changes.phone?.to as string | null | undefined;
  const others = phone ? (await c.env.DB.prepare('SELECT COUNT(*) n FROM users WHERE phone=? AND firebase_uid!=?').bind(phone, uid).first<{ n: number }>())?.n ?? 0 : 0;
  return c.json({ data: { updated: true, phoneUsedByOthers: others } });
});

/* ------------------------------ Listings ------------------------------ */

const text = (value: unknown, min: number, max: number) => typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;
const whole = (value: unknown, min: number, max: number) => Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

// Admins correct a listing directly (typo, wrong price, contact number typed into the description).
adminTools.patch('/v1/manage/listings/:id/details', async (c) => {
  const pid = c.req.param('id'), actor = c.get('user').uid;
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  const current = await c.env.DB.prepare('SELECT title,description,price_minor,locality,bedrooms,bathrooms,area_sqft,private_address,property_type,deposit_minor,state FROM properties WHERE id=?').bind(pid).first<any>();
  if (!current) return c.json({ error: { message: 'Listing not found' } }, 404);
  if (!body) return c.json({ error: { message: 'Nothing to update.' } }, 400);
  const fields: [string, string, (v: unknown) => boolean, string][] = [
    ['title', 'title', (v) => text(v, 5, 120), 'Title must be 5 to 120 characters.'],
    ['description', 'description', (v) => text(v, 20, 5000), 'Description must be 20 to 5000 characters.'],
    ['priceMinor', 'price_minor', (v) => whole(v, 1, 100_000_000_000), 'Enter a valid price.'],
    ['locality', 'locality', (v) => text(v, 2, 100), 'Locality must be 2 to 100 characters.'],
    ['address', 'private_address', (v) => text(v, 5, 500), 'Private address must be 5 to 500 characters.'],
    ['bedrooms', 'bedrooms', (v) => v === null || whole(v, 0, 20), 'Bedrooms must be 0 to 20.'],
    ['bathrooms', 'bathrooms', (v) => v === null || whole(v, 0, 20), 'Bathrooms must be 0 to 20.'],
    ['areaSqft', 'area_sqft', (v) => whole(v, 1, 100_000_000), 'Enter a valid area in square feet.'],
    ['depositMinor', 'deposit_minor', (v) => v === null || whole(v, 0, 100_000_000_000), 'Enter a valid deposit.'],
  ];
  const updates: string[] = [], values: unknown[] = [], changed: Record<string, { from: unknown; to: unknown }> = {};
  for (const [key, column, check, message] of fields) {
    if (body[key] === undefined) continue;
    if (!check(body[key])) return c.json({ error: { message } }, 400);
    // Land area is tied to its own unit fields, and land has no rooms; the owner edits those.
    if (current.property_type === 'Plot' && ['areaSqft', 'bedrooms', 'bathrooms'].includes(key)) return c.json({ error: { message: 'Land area and rooms are edited by the owner.' } }, 400);
    const value = typeof body[key] === 'string' ? (body[key] as string).trim() : body[key];
    if (value === current[column]) continue;
    updates.push(`${column}=?`); values.push(value);
    changed[key] = key === 'description' || key === 'address' ? { from: '(previous text)', to: '(new text)' } : { from: current[column], to: value };
  }
  if (!updates.length) return c.json({ data: { updated: false } });
  const stamp = now();
  // A new revision makes any open review reload before approving.
  await c.env.DB.batch([
    c.env.DB.prepare(`UPDATE properties SET ${updates.join(',')},revision=revision+1,updated_at=? WHERE id=?`).bind(...values, stamp, pid),
    audit(c.env.DB, actor, 'LISTING_EDITED_BY_ADMIN', 'property', pid, changed, stamp),
  ]);
  return c.json({ data: { updated: true, fields: Object.keys(changed) } });
});

const PROMOTION: Record<string, { type: 'FEATURED_LISTING' | 'PROMOTED_LISTING'; column: 'featured_until' | 'promoted_until' }> = {
  FEATURED: { type: 'FEATURED_LISTING', column: 'featured_until' },
  PROMOTED: { type: 'PROMOTED_LISTING', column: 'promoted_until' },
};

/** Recomputes a listing's promotion end from the referral rewards and admin promotions still in effect. */
export const rebuildPromotion = (db: D1Database, propertyId: string, column: 'featured_until' | 'promoted_until', type: string) =>
  db.prepare(`UPDATE properties SET ${column}=NULLIF(MAX(
      COALESCE((SELECT MAX(promotion_ends_at) FROM owner_rewards WHERE redeemed_property_id=properties.id AND reward_type=? AND status='REDEEMED'),''),
      COALESCE((SELECT MAX(ends_at) FROM admin_promotions WHERE property_id=properties.id AND promotion_type=? AND cancelled_at IS NULL),'')),'') WHERE id=?`).bind(type, type, propertyId);

// Feature or promote a published listing for a number of days (stacks onto any current period).
adminTools.post('/v1/manage/listings/:id/promotion', async (c) => {
  const pid = c.req.param('id'), actor = c.get('user').uid;
  const body = await c.req.json<{ type?: unknown; days?: unknown; reason?: unknown }>().catch(() => null);
  const kind = PROMOTION[String(body?.type)];
  if (!kind) return c.json({ error: { message: 'Choose Featured or Promoted.' } }, 400);
  if (!whole(body?.days, 1, 365)) return c.json({ error: { message: 'Choose 1 to 365 days.' } }, 400);
  const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 300) : '';
  const listing = await c.env.DB.prepare(`SELECT ${kind.column} current,state FROM properties WHERE id=?`).bind(pid).first<{ current: string | null; state: string }>();
  if (!listing) return c.json({ error: { message: 'Listing not found' } }, 404);
  if (listing.state !== 'APPROVED') return c.json({ error: { message: 'Only published listings can be featured or promoted.' } }, 409);
  const days = body!.days as number, stamp = now();
  const ends = new Date(Math.max(Date.now(), listing.current ? new Date(listing.current).getTime() : 0) + days * 86_400_000).toISOString();
  const promotionId = id();
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO admin_promotions(id,property_id,promotion_type,days,ends_at,reason,created_by_uid,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(promotionId, pid, kind.type, days, ends, reason, actor, stamp),
    c.env.DB.prepare(`UPDATE properties SET ${kind.column}=?,updated_at=updated_at WHERE id=?`).bind(ends, pid),
    audit(c.env.DB, actor, `LISTING_${body!.type}_BY_ADMIN`, 'property', pid, { days, ends, reason }, stamp),
  ]);
  return c.json({ data: { type: body!.type, endsAt: ends } }, 201);
});

// End the admin-granted Featured or Promoted period early. Referral reward days the owner used are kept.
adminTools.delete('/v1/manage/listings/:id/promotion', async (c) => {
  const pid = c.req.param('id'), actor = c.get('user').uid, type = c.req.query('type') ?? '';
  const kind = PROMOTION[type];
  if (!kind) return c.json({ error: { message: 'Choose Featured or Promoted.' } }, 400);
  const stamp = now();
  const [cancelled] = await c.env.DB.batch([
    c.env.DB.prepare('UPDATE admin_promotions SET cancelled_at=?,cancelled_by_uid=? WHERE property_id=? AND promotion_type=? AND cancelled_at IS NULL').bind(stamp, actor, pid, kind.type),
    rebuildPromotion(c.env.DB, pid, kind.column, kind.type),
    audit(c.env.DB, actor, `LISTING_${type}_ENDED_BY_ADMIN`, 'property', pid, {}, stamp),
  ]);
  const after = await c.env.DB.prepare(`SELECT ${kind.column} ends FROM properties WHERE id=?`).bind(pid).first<{ ends: string | null }>();
  return c.json({ data: { ended: Boolean(cancelled?.meta.changes), remainingUntil: after?.ends && after.ends > stamp ? after.ends : null } });
});

/** Views, enquiries, saves and unlocks for one listing. */
export async function listingStats(db: D1Database, pid: string) {
  const since = indiaDay(Date.now() - 29 * 86_400_000);
  return db.prepare(`SELECT
    COALESCE((SELECT SUM(views) FROM property_views WHERE property_id=?1),0) views,
    COALESCE((SELECT SUM(views) FROM property_views WHERE property_id=?1 AND day>=?2),0) views30,
    (SELECT COUNT(*) FROM enquiries WHERE property_id=?1) enquiries,
    (SELECT COUNT(*) FROM favourites WHERE property_id=?1) saves,
    (SELECT COUNT(*) FROM property_unlocks WHERE property_id=?1) unlocks,
    (SELECT COUNT(*) FROM listing_reports WHERE property_id=?1 AND status='OPEN') openReports`).bind(pid, since).first<Record<string, number>>();
}
adminTools.get('/v1/manage/listings/:id/stats', async (c) => {
  const [stats, promotions] = await Promise.all([
    listingStats(c.env.DB, c.req.param('id')),
    c.env.DB.prepare(`SELECT a.promotion_type,a.days,a.ends_at,a.reason,a.created_at,a.cancelled_at,u.email created_by FROM admin_promotions a LEFT JOIN users u ON u.firebase_uid=a.created_by_uid
      WHERE a.property_id=? ORDER BY a.created_at DESC LIMIT 20`).bind(c.req.param('id')).all(),
  ]);
  return c.json({ data: { ...stats, adminPromotions: promotions.results } });
});

/** Counts one public view per page load (owners and admins are not counted). */
export async function recordView(db: D1Database, propertyId: string) {
  await db.prepare('INSERT INTO property_views(property_id,day,views) VALUES(?,?,1) ON CONFLICT(property_id,day) DO UPDATE SET views=views+1').bind(propertyId, indiaDay()).run();
}

/* ------------------------------ Visitor reports ------------------------------ */

const REPORT_REASONS = ['FAKE', 'SCAM', 'SOLD', 'WRONG_DETAILS', 'DUPLICATE', 'OTHER'];

// Anyone can report a published listing; signed-in reports are linked to the account.
adminTools.post('/v1/properties/:id/reports', optionalAuthenticate, async (c) => {
  const limit = await rateLimit(c, 'listing-report', 5, 3_600_000);
  if (!limit.allowed) return c.json({ error: { message: 'Too many reports from your network. Please try again later.' } }, 429);
  const body = await c.req.json<{ reason?: unknown; details?: unknown; contact?: unknown; turnstileToken?: unknown }>().catch(() => null);
  if (!body || !REPORT_REASONS.includes(String(body.reason))) return c.json({ error: { message: 'Choose a reason for the report.' } }, 400);
  const details = typeof body.details === 'string' ? body.details.trim() : '';
  const contact = typeof body.contact === 'string' && body.contact.trim() ? body.contact.trim() : null;
  if (details.length > 1000 || (contact && contact.length > 120)) return c.json({ error: { message: 'Please shorten your message.' } }, 400);
  if (body.reason === 'OTHER' && details.length < 10) return c.json({ error: { message: 'Tell us what is wrong (at least 10 characters).' } }, 400);
  const user = c.get('user');
  if (!user && c.env.TURNSTILE_SECRET_KEY && !await verifyTurnstile(c.env.TURNSTILE_SECRET_KEY, typeof body.turnstileToken === 'string' ? body.turnstileToken : '', c.req.header('cf-connecting-ip')))
    return c.json({ error: { code: 'TURNSTILE_FAILED', message: 'Please complete the verification check and try again.' } }, 400);
  const property = await c.env.DB.prepare("SELECT owner_uid FROM properties WHERE id=? AND state='APPROVED'").bind(c.req.param('id')).first<{ owner_uid: string }>();
  if (!property) return c.json({ error: { message: 'Property not found' } }, 404);
  if (user && user.uid === property.owner_uid) return c.json({ error: { message: 'You cannot report your own listing.' } }, 400);
  // One open report per signed-in member per listing.
  if (user && await c.env.DB.prepare("SELECT 1 FROM listing_reports WHERE property_id=? AND reporter_uid=? AND status='OPEN'").bind(c.req.param('id'), user.uid).first())
    return c.json({ data: { reported: true, duplicate: true } });
  await c.env.DB.prepare("INSERT INTO listing_reports(id,property_id,reporter_uid,reason,details,contact,status,created_at) VALUES(?,?,?,?,?,?,'OPEN',?)")
    .bind(id(), c.req.param('id'), user?.uid ?? null, body.reason, details, contact, now()).run();
  return c.json({ data: { reported: true } }, 201);
});

adminTools.get('/v1/manage/reports', async (c) => {
  const { page, limit, offset } = paging(c);
  const status = c.req.query('status') ?? 'OPEN';
  if (status && !['OPEN', 'RESOLVED', 'DISMISSED'].includes(status)) return c.json({ error: { message: 'Choose a valid status.' } }, 400);
  const [rows, count] = await Promise.all([
    c.env.DB.prepare(`SELECT r.*,p.title,p.slug,p.state property_state,p.locality,ow.display_name owner_name,ow.phone owner_phone,ow.email owner_email,
      rp.display_name reporter_name,rp.email reporter_email,ad.email resolved_by_email,
      (SELECT COUNT(*) FROM listing_reports x WHERE x.property_id=r.property_id AND x.status='OPEN') open_for_listing
      FROM listing_reports r JOIN properties p ON p.id=r.property_id JOIN users ow ON ow.firebase_uid=p.owner_uid
      LEFT JOIN users rp ON rp.firebase_uid=r.reporter_uid LEFT JOIN users ad ON ad.firebase_uid=r.resolved_by_uid
      WHERE (?='' OR r.status=?) ORDER BY r.created_at DESC LIMIT ? OFFSET ?`).bind(status, status, limit, offset).all(),
    c.env.DB.prepare("SELECT COUNT(*) n FROM listing_reports WHERE (?='' OR status=?)").bind(status, status).first<{ n: number }>(),
  ]);
  return c.json({ data: { items: rows.results, total: count?.n ?? 0, page, limit } });
});

adminTools.patch('/v1/manage/reports/:id', async (c) => {
  const body = await c.req.json<{ status?: unknown; note?: unknown }>().catch(() => null);
  const status = String(body?.status);
  if (!['OPEN', 'RESOLVED', 'DISMISSED'].includes(status)) return c.json({ error: { message: 'Choose a valid status.' } }, 400);
  const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 500) : '';
  const actor = c.get('user').uid, stamp = now(), open = status === 'OPEN';
  const [result] = await c.env.DB.batch([
    c.env.DB.prepare('UPDATE listing_reports SET status=?,resolution_note=?,resolved_by_uid=?,resolved_at=? WHERE id=?').bind(status, open ? null : note || null, open ? null : actor, open ? null : stamp, c.req.param('id')),
    audit(c.env.DB, actor, `LISTING_REPORT_${status}`, 'listing_report', c.req.param('id'), { note }, stamp),
  ]);
  if (!result?.meta.changes) return c.json({ error: { message: 'Report not found.' } }, 404);
  return c.json({ data: { status } });
});
