import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import type { Context, Next } from 'hono';
import type { Env, Variables } from '../src/types';

vi.mock('../src/lib/firebaseAdmin', () => ({ firebaseAdminConfigured: () => true, deleteFirebaseUser: async () => undefined }));
// Firebase verification is covered separately; here a test header identifies the D1 user.
vi.mock('../src/lib/security', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/lib/security')>();
  const authenticate = async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => {
    const uid = c.req.header('x-test-user');
    if (!uid) return c.json({ error: { message: 'Sign in required' } }, 401);
    const row = await c.env.DB.prepare('SELECT * FROM users WHERE firebase_uid=?').bind(uid).first<any>();
    if (!row || row.status === 'BLOCKED') return c.json({ error: { message: 'Invalid account' } }, 401);
    c.set('user', { uid, email: row.email, name: row.display_name, role: row.role, authTime: 1 });
    await next();
  };
  return { ...original, authenticate, optionalAuthenticate: async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => (c.req.header('x-test-user') ? authenticate(c, next) : next()) };
});
import worker from '../src/index';

let sqlite: DatabaseSync;
let env: Env;

function prepared(sql: string) {
  let values: any[] = [];
  const statement = {
    bind: (...args: any[]) => { values = args; return statement; },
    first: async () => sqlite.prepare(sql).get(...values) || null,
    all: async () => ({ success: true, results: sqlite.prepare(sql).all(...values) }),
    run: async () => { const result = sqlite.prepare(sql).run(...values); return { success: true, meta: { changes: Number(result.changes) }, results: [] }; },
  };
  return statement;
}
const request = (path: string, uid = '', method = 'GET', body?: unknown) => worker.fetch(new Request(`https://test.local${path}`, {
  method, headers: { 'content-type': 'application/json', ...(uid ? { 'x-test-user': uid } : {}) }, body: body === undefined ? undefined : JSON.stringify(body),
}), env, {} as ExecutionContext);
const json = async (path: string, uid = '', method = 'GET', body?: unknown) => { const res = await request(path, uid, method, body); return { status: res.status, body: (await res.json().catch(() => ({}))) as any }; };
const iso = (days = 0) => new Date(Date.now() + days * 86_400_000).toISOString();

function addUser(uid: string, role = 'CUSTOMER', fields: { name?: string; phone?: string | null; created?: string } = {}) {
  sqlite.prepare("INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)")
    .run(uid, `${uid}@example.com`, fields.name ?? uid, fields.phone === undefined ? null : fields.phone, role, fields.created ?? iso(), fields.created ?? iso());
}
let approved = 0;
function addProperty(pid: string, fields: Record<string, unknown> = {}) {
  const row = { owner: 'owner', title: `Property ${pid}`, state: 'APPROVED', type: 'House', ...fields };
  sqlite.prepare(`INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at)
    VALUES(?,?,?,?,'A detailed description of this property.','SALE',?,450000000,2,1,1200,'Salamedu','Villupuram','12 Private Street',?,?,?,?)`)
    .run(pid, row.owner as string, `slug-${pid}`, row.title as string, row.type as string, row.state as string, row.state === 'APPROVED' ? new Date(Date.UTC(2026, 0, 1) + ++approved * 60_000).toISOString() : null, iso(), iso());
}
function addPayment(pid: string, uid: string, amount: number, status = 'CAPTURED', created = iso(), refunded = 0) {
  sqlite.prepare("INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,provider,provider_order_id,refunded_minor,purchased_name) VALUES(?,?,'contact-3',?,?,'INR',?,?,?,?,'CASHFREE',?,?,'3-Day Plan')")
    .run(pid, uid, `order-${pid}`, amount, status, `r-${pid}`, created, created, `order-${pid}`, refunded);
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  const migrations = new URL('../../../migrations/', import.meta.url);
  for (const file of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) sqlite.exec(readFileSync(new URL(file, migrations), 'utf8'));
  addUser('admin', 'ADMIN', { phone: '9994115566' });
  addUser('owner', 'OWNER', { name: 'Ravi Kumar', phone: '9876543210' });
  addUser('customer', 'CUSTOMER', { phone: '9123456780' });
  let queue: Promise<unknown> = Promise.resolve();
  env = {
    DB: { prepare: prepared, batch: (statements: any[]) => { const r = queue.then(async () => { sqlite.exec('BEGIN'); try { const out = []; for (const s of statements) out.push(await s.run()); sqlite.exec('COMMIT'); return out; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } }); queue = r.then(() => undefined, () => undefined); return r; } } as unknown as D1Database,
    RATE_LIMITER: { idFromName: (n: string) => n, get: () => ({ fetch: async () => Response.json({ allowed: true, remaining: 1, reset: 0 }) }) } as unknown as DurableObjectNamespace,
    ENVIRONMENT: 'test', ALLOWED_ORIGINS: 'https://test.local', FIREBASE_PROJECT_ID: 'test', DEFAULT_OWNER_QUOTA: '5', MAX_PROPERTY_IMAGES: '10', MAX_UPLOAD_BYTES: '650000', IMAGES_PUBLIC_URL: 'https://test.local/v1/images',
  } as Env;
});
afterEach(() => sqlite.close());

describe('admin lists are searchable beyond the newest 200 records', () => {
  it('pages members and finds the oldest by phone, and pages listings with state counts', async () => {
    for (let i = 0; i < 230; i++) addUser(`member-${i}`, 'CUSTOMER', { phone: `90000${String(i).padStart(5, '0')}`, created: iso(-1000 + i) });
    const first = await json('/v1/manage/users?limit=25', 'admin');
    expect(first.status).toBe(200);
    expect(first.body.data.items).toHaveLength(25);
    expect(first.body.data.total).toBe(233);
    const oldest = await json('/v1/manage/users?search=9000000000', 'admin');
    expect(oldest.body.data.items.map((u: any) => u.firebase_uid)).toEqual(['member-0']);
    const last = await json('/v1/manage/users?limit=25&page=10', 'admin');
    expect(last.body.data.items).toHaveLength(8);
    expect((await json('/v1/manage/users?status=NOPE', 'admin')).status).toBe(400);

    for (let i = 0; i < 205; i++) addProperty(`p${i}`, { owner: `member-${i}`, state: i % 5 ? 'APPROVED' : 'PENDING_REVIEW' });
    const listings = await json('/v1/manage/listings?state=APPROVED&limit=50&page=4', 'admin');
    expect(listings.body.data.total).toBe(164);
    expect(listings.body.data.items).toHaveLength(14);
    expect(listings.body.data.counts).toMatchObject({ APPROVED: 164, PENDING_REVIEW: 41 });
    const byOwnerPhone = await json('/v1/manage/listings?search=9000000007', 'admin');
    expect(byOwnerPhone.body.data.items.map((l: any) => l.id)).toEqual(['p7']);
    expect((await json('/v1/manage/users', 'customer')).status).toBe(403);
  });

  it('pages and searches payments, subscriptions and the audit log', async () => {
    for (let i = 0; i < 40; i++) addPayment(`pay${i}`, 'customer', 9900);
    const page = await json('/v1/manage/payments?limit=25&page=2', 'admin');
    expect(page.body.data).toMatchObject({ total: 40, page: 2 });
    expect(page.body.data.items).toHaveLength(15);
    expect((await json('/v1/manage/payments?search=order-pay7', 'admin')).body.data.items[0].id).toBe('pay7');
    expect((await json('/v1/manage/subscriptions', 'admin')).body.data).toMatchObject({ total: 0, items: [] });
    expect((await json('/v1/manage/activity?search=settings', 'admin')).body.data.total).toBe(0);
  });
});

describe('overview totals and revenue report', () => {
  it('counts listings, members, net revenue and open reports', async () => {
    addProperty('live'); addProperty('queued', { state: 'PENDING_REVIEW' });
    addPayment('a', 'customer', 9900); addPayment('b', 'customer', 24900, 'REFUNDED', iso(), 24900); addPayment('c', 'customer', 14900, 'CAPTURED', iso(), 4900); addPayment('d', 'customer', 4900, 'CREATED');
    const stats = (await json('/v1/manage/stats', 'admin')).body.data;
    expect(stats).toMatchObject({ pending: 1, live: 1, members: 3, owners: 1, revenue: 9900 + 10000, paid: 3, openReports: 0 });
    const revenue = (await json('/v1/manage/revenue', 'admin')).body.data;
    expect(revenue.months[0]).toMatchObject({ orders: 3, grossMinor: 9900 + 24900 + 14900, refundedMinor: 24900 + 4900, netMinor: 19900 });
    expect(revenue.plans[0]).toMatchObject({ plan: '3-Day Plan', orders: 3, netMinor: 19900 });
    expect(revenue.days.at(-1).netMinor).toBe(19900);
    expect((await json('/v1/manage/stats', 'owner')).status).toBe(403);
  });
});

describe('CSV exports', () => {
  it('exports payments for a date range and members, neutralising spreadsheet formulas, and records the export', async () => {
    addUser('formula', 'CUSTOMER', { name: '=HYPERLINK("http://x")' });
    addPayment('old', 'formula', 4900, 'CAPTURED', '2026-01-10T06:00:00.000Z');
    addPayment('new', 'customer', 9900, 'CAPTURED', '2026-03-10T06:00:00.000Z');
    const res = await request('/v1/manage/export/payments?from=2026-01-01&to=2026-01-31', 'admin');
    expect(res.headers.get('content-type')).toContain('text/csv');
    const text = await res.text();
    expect(text).toContain('"Date (IST)","Order ID"');
    expect(text).toContain('"order-old"');
    expect(text).not.toContain('order-new');
    expect(text).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(text).toContain('"49.00","0.00","49.00","CAPTURED"');
    const members = await (await request('/v1/manage/export/users', 'admin')).text();
    expect(members.split('\r\n').filter(Boolean)).toHaveLength(5);
    expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action IN ('PAYMENTS_EXPORTED','MEMBERS_EXPORTED')").get()).toEqual({ n: 2 });
    expect((await request('/v1/manage/export/users', 'customer')).status).toBe(403);
    expect((await request('/v1/manage/export/payments?from=bad', 'admin')).status).toBe(400);
  });
});

describe('member detail and profile corrections', () => {
  it('shows one member’s listings, payments, credits and referral, and fixes their phone with an audit entry', async () => {
    addProperty('mine'); addPayment('p1', 'owner', 9900);
    addUser('twin', 'CUSTOMER', { phone: '9000011111' });
    const detail = (await json('/v1/manage/members/owner', 'admin')).body.data;
    expect(detail.member).toMatchObject({ firebase_uid: 'owner', display_name: 'Ravi Kumar' });
    expect(detail.listings.map((l: any) => l.id)).toEqual(['mine']);
    expect(detail.payments[0]).toMatchObject({ order_id: 'order-p1', plan_name: '3-Day Plan' });
    expect(detail.referrals).toEqual({ total: 0, approved: 0 });
    expect((await json('/v1/manage/members/nobody', 'admin')).status).toBe(404);

    expect((await json('/v1/manage/members/owner/profile', 'admin', 'PATCH', { phone: '12345' })).status).toBe(400);
    const fixed = await json('/v1/manage/members/owner/profile', 'admin', 'PATCH', { phone: '+91 90000 11111', name: '  Ravi   K ' });
    expect(fixed.body.data).toEqual({ updated: true, phoneUsedByOthers: 1 });
    expect(sqlite.prepare("SELECT display_name,phone FROM users WHERE firebase_uid='owner'").get()).toEqual({ display_name: 'Ravi K', phone: '9000011111' });
    const log = sqlite.prepare("SELECT details_json FROM audit_logs WHERE action='MEMBER_PROFILE_UPDATED'").get() as any;
    expect(JSON.parse(log.details_json).phone).toEqual({ from: '9876543210', to: '9000011111' });
    expect((await json('/v1/manage/members/owner/profile', 'customer', 'PATCH', { name: 'Hacker' })).status).toBe(403);
  });
});

describe('admin listing edits', () => {
  it('edits listing details, bumps the review revision and logs the change; owners and bad values are refused', async () => {
    addProperty('house', { state: 'PENDING_REVIEW' }); addProperty('land', { type: 'Plot' });
    const before = (sqlite.prepare("SELECT revision FROM properties WHERE id='house'").get() as any).revision;
    const edit = await json('/v1/manage/listings/house/details', 'admin', 'PATCH', { title: 'Corrected 2 BHK house', priceMinor: 420000000, description: 'Fixed description without any phone number in it.', bedrooms: 3 });
    expect(edit.body.data).toEqual({ updated: true, fields: ['title', 'description', 'priceMinor', 'bedrooms'] });
    expect(sqlite.prepare("SELECT title,price_minor,bedrooms,revision,state FROM properties WHERE id='house'").get()).toEqual({ title: 'Corrected 2 BHK house', price_minor: 420000000, bedrooms: 3, revision: before + 1, state: 'PENDING_REVIEW' });
    expect(JSON.parse((sqlite.prepare("SELECT details_json FROM audit_logs WHERE action='LISTING_EDITED_BY_ADMIN'").get() as any).details_json).priceMinor).toEqual({ from: 450000000, to: 420000000 });
    // The stale revision can no longer be approved; the reviewer must reload.
    expect((await json('/v1/admin/properties/house/review', 'admin', 'POST', { decision: 'APPROVE', revision: before })).status).toBe(409);
    expect((await json('/v1/manage/listings/house/details', 'admin', 'PATCH', { title: 'no' })).status).toBe(400);
    expect((await json('/v1/manage/listings/land/details', 'admin', 'PATCH', { areaSqft: 5000 })).status).toBe(400);
    expect((await json('/v1/manage/listings/house/details', 'admin', 'PATCH', { title: 'Corrected 2 BHK house' })).body.data).toEqual({ updated: false });
    expect((await json('/v1/manage/listings/house/details', 'owner', 'PATCH', { title: 'Owner bypass attempt' })).status).toBe(403);
    expect((await json('/v1/manage/listings/missing/details', 'admin', 'PATCH', { title: 'Missing listing' })).status).toBe(404);
  });
});

describe('admin-granted promotions', () => {
  it('features a listing first in search, stacks days, and ends early', async () => {
    addProperty('older'); addProperty('newer');
    const featured = await json('/v1/manage/listings/older/promotion', 'admin', 'POST', { type: 'FEATURED', days: 10, reason: 'Paid boost' });
    expect(featured.status).toBe(201);
    let search = (await json('/v1/properties')).body.data.items;
    expect(search[0]).toMatchObject({ id: 'older', isFeatured: true });
    const again = await json('/v1/manage/listings/older/promotion', 'admin', 'POST', { type: 'FEATURED', days: 5 });
    expect(new Date(again.body.data.endsAt).getTime() - new Date(featured.body.data.endsAt).getTime()).toBe(5 * 86_400_000);
    const ended = await json('/v1/manage/listings/older/promotion?type=FEATURED', 'admin', 'DELETE');
    expect(ended.body.data).toEqual({ ended: true, remainingUntil: null });
    search = (await json('/v1/properties')).body.data.items;
    expect(search[0]).toMatchObject({ id: 'newer', isFeatured: false });
    addProperty('draft', { state: 'DRAFT' });
    expect((await json('/v1/manage/listings/draft/promotion', 'admin', 'POST', { type: 'PROMOTED', days: 3 })).status).toBe(409);
    expect((await json('/v1/manage/listings/older/promotion', 'admin', 'POST', { type: 'PROMOTED', days: 0 })).status).toBe(400);
    expect((await json('/v1/manage/listings/older/promotion', 'owner', 'POST', { type: 'PROMOTED', days: 3 })).status).toBe(403);
  });

  it('keeps referral reward days when the admin ends a promotion, and admin days when a reward is cancelled', async () => {
    addProperty('boosted');
    const rewardEnds = iso(15);
    sqlite.prepare("INSERT INTO owner_rewards(id,owner_uid,milestone_id,referrals_required,reward_type,promotion_days,status,earned_at,redeemed_property_id,redeemed_at,promotion_ends_at,updated_at) VALUES('rw','owner','milestone-3',3,'PROMOTED_LISTING',15,'REDEEMED',?,'boosted',?,?,?)").run(iso(), iso(), rewardEnds, iso());
    sqlite.prepare("UPDATE properties SET promoted_until=? WHERE id='boosted'").run(rewardEnds);
    const admin = await json('/v1/manage/listings/boosted/promotion', 'admin', 'POST', { type: 'PROMOTED', days: 5 });
    expect(new Date(admin.body.data.endsAt).getTime() - new Date(rewardEnds).getTime()).toBe(5 * 86_400_000);
    const ended = await json('/v1/manage/listings/boosted/promotion?type=PROMOTED', 'admin', 'DELETE');
    expect(ended.body.data.remainingUntil).toBe(rewardEnds);
    // Grant again, then cancel the referral reward: the admin period stays.
    const again = await json('/v1/manage/listings/boosted/promotion', 'admin', 'POST', { type: 'PROMOTED', days: 5 });
    expect((await json('/v1/manage/rewards/rw', 'admin', 'PATCH', { action: 'REVOKE', reason: 'Referral was fake' })).status).toBe(200);
    expect((sqlite.prepare("SELECT promoted_until FROM properties WHERE id='boosted'").get() as any).promoted_until).toBe(again.body.data.endsAt);
  });
});

describe('listing statistics', () => {
  it('counts visitor views per day but not the owner or admins, with enquiries and saves', async () => {
    addProperty('viewed');
    await request('/v1/properties/slug-viewed'); await request('/v1/properties/slug-viewed', 'customer');
    await request('/v1/properties/slug-viewed', 'owner'); await request('/v1/properties/slug-viewed', 'admin');
    sqlite.prepare("INSERT INTO favourites(user_uid,property_id,created_at) VALUES('customer','viewed',?)").run(iso());
    const stats = (await json('/v1/manage/listings/viewed/stats', 'admin')).body.data;
    expect(stats).toMatchObject({ views: 2, views30: 2, saves: 1, enquiries: 0, unlocks: 0, openReports: 0, adminPromotions: [] });
    const own = (await json('/v1/owner/properties', 'owner')).body.data;
    expect(own[0]).toMatchObject({ id: 'viewed', views: 2, saves: 1, enquiries: 0 });
  });
});

describe('visitor reports', () => {
  it('lets visitors report a listing, de-duplicates members, and lets admins resolve it', async () => {
    addProperty('suspicious');
    expect((await json('/v1/properties/suspicious/reports', '', 'POST', { reason: 'NOPE' })).status).toBe(400);
    expect((await json('/v1/properties/suspicious/reports', '', 'POST', { reason: 'OTHER', details: 'short' })).status).toBe(400);
    expect((await json('/v1/properties/suspicious/reports', '', 'POST', { reason: 'SCAM', details: 'Asked for advance before visit', contact: '9123400001' })).status).toBe(201);
    expect((await json('/v1/properties/suspicious/reports', 'customer', 'POST', { reason: 'SOLD' })).status).toBe(201);
    expect((await json('/v1/properties/suspicious/reports', 'customer', 'POST', { reason: 'SOLD' })).body.data).toEqual({ reported: true, duplicate: true });
    expect((await json('/v1/properties/suspicious/reports', 'owner', 'POST', { reason: 'FAKE' })).status).toBe(400);
    addProperty('hidden', { state: 'DRAFT' });
    expect((await json('/v1/properties/hidden/reports', '', 'POST', { reason: 'FAKE' })).status).toBe(404);

    const queue = (await json('/v1/manage/reports', 'admin')).body.data;
    expect(queue.total).toBe(2);
    expect(queue.items[0]).toMatchObject({ title: 'Property suspicious', owner_phone: '9876543210', open_for_listing: 2 });
    expect((await json('/v1/manage/stats', 'admin')).body.data.openReports).toBe(2);
    expect((await json('/v1/manage/listings?search=suspicious', 'admin')).body.data.items[0].open_reports).toBe(2);
    const resolved = await json(`/v1/manage/reports/${queue.items[0].id}`, 'admin', 'PATCH', { status: 'RESOLVED', note: 'Called owner, listing archived' });
    expect(resolved.body.data).toEqual({ status: 'RESOLVED' });
    expect((await json('/v1/manage/reports?status=RESOLVED', 'admin')).body.data.items[0]).toMatchObject({ resolution_note: 'Called owner, listing archived', resolved_by_email: 'admin@example.com' });
    expect((await json('/v1/manage/reports', 'customer')).status).toBe(403);
    // Deleting the listing removes its reports, views and promotions too.
    expect((await json('/v1/manage/listings/suspicious', 'admin', 'DELETE')).status).toBe(200);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM listing_reports').get()).toEqual({ n: 0 });
  });
});

describe('site notice', () => {
  it('shows an admin notice on every page only while switched on', async () => {
    expect((await json('/v1/config')).body.data.siteNotice).toBeNull();
    expect((await json('/v1/manage/settings', 'admin', 'PATCH', { site_notice: 'x'.repeat(301) })).status).toBe(400);
    expect((await json('/v1/manage/settings', 'admin', 'PATCH', { site_notice_tone: 'party' })).status).toBe(400);
    expect((await json('/v1/manage/settings', 'admin', 'PATCH', { site_notice: ' Office closed for Pongal, 14–16 Jan. ', site_notice_enabled: true, site_notice_tone: 'warning' })).status).toBe(200);
    expect((await json('/v1/config')).body.data.siteNotice).toEqual({ text: 'Office closed for Pongal, 14–16 Jan.', tone: 'warning' });
    await json('/v1/manage/settings', 'admin', 'PATCH', { site_notice_enabled: false });
    expect((await json('/v1/config')).body.data.siteNotice).toBeNull();
    expect((await json('/v1/manage/settings', 'owner', 'PATCH', { site_notice_enabled: true })).status).toBe(403);
  });
});
