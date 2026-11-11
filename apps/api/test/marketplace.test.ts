import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import type { Context, Next } from 'hono';
import type { Env, Variables } from '../src/types';

const firebaseDeletion=vi.hoisted(()=>({configured:true,remove:vi.fn()}));
vi.mock('../src/lib/firebaseAdmin',()=>({firebaseAdminConfigured:()=>firebaseDeletion.configured,deleteFirebaseUser:firebaseDeletion.remove}));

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
  return {
    ...original,
    authenticate,
    optionalAuthenticate: async (c: Context<{ Bindings: Env; Variables: Variables }>, next: Next) => {
      if (c.req.header('x-test-user')) return authenticate(c, next);
      await next();
    },
  };
});
import worker from '../src/index';
import { hmacHex } from '../src/lib/security';

let sqlite: DatabaseSync;
let env: Env;
let rateAllowed = true;
let queryCount = 0;

function prepared(sql: string) {
  queryCount++;
  let values: any[] = [];
  const statement = {
    bind: (...args: any[]) => { values = args.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v)); return statement; },
    first: async () => sqlite.prepare(sql).get(...values) || null,
    all: async () => ({ success: true, results: sqlite.prepare(sql).all(...values) }),
    run: async () => { const result = sqlite.prepare(sql).run(...values); return { success: true, meta: { changes: Number(result.changes) }, results: [] }; },
  };
  return statement;
}

async function request(path: string, uid = '', method = 'GET', body?: unknown, headers: Record<string, string> = {}) {
  return worker.fetch(new Request(`https://test.local${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(uid ? { 'x-test-user': uid } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  }), env, {} as ExecutionContext);
}

const stamp = () => new Date().toISOString();
let approvals = 0;
function addProperty(id: string, fields: Record<string, unknown> = {}) {
  const row = { title: `Property ${id}`, locality: 'Gingee Road', purpose: 'SALE', property_type: 'House', price_minor: 5_000_000_00, area_sqft: 1200, bedrooms: 2, state: 'APPROVED', ...fields };
  // Each property is "published" one minute after the previous one, so publish order is deterministic.
  const approvedAt = row.state === 'APPROVED' ? new Date(Date.UTC(2026, 0, 1) + ++approvals * 60_000).toISOString() : null;
  sqlite.prepare(`INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,1,?,?,'Villupuram','Private address 12',?,?,?,?)`).run(id, 'owner', `slug-${id}`, row.title as string, 'A detailed description of this property.', row.purpose as string, row.property_type as string, row.price_minor as number, row.bedrooms as number, row.area_sqft as number, row.locality as string, row.state as string, approvedAt, stamp(), stamp());
}
function addImage(id: string, propertyId: string, status: 'STAGED' | 'PUBLISHED', order = 0) {
  sqlite.prepare("INSERT INTO property_images(id,property_id,owner_uid,staging_key,public_key,sort_order,content_type,bytes,status,created_at,updated_at) VALUES(?,?,'owner',?,?,?,'image/jpeg',100,?,?,?)")
    .run(id, propertyId, `database/${id}`, status === 'PUBLISHED' ? `d1/${id}` : null, order, status, stamp(), stamp());
}

beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  const migrations = new URL('../../../migrations/', import.meta.url);
  for (const file of readdirSync(migrations).filter((f) => f.endsWith('.sql')).sort()) sqlite.exec(readFileSync(new URL(file, migrations), 'utf8'));
  for (const [uid, role] of [['admin', 'ADMIN'], ['owner', 'OWNER'], ['customer', 'CUSTOMER']]) {
    sqlite.prepare("INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566',?,'ACTIVE',?,?)").run(uid!, `${uid}@example.com`, uid!, role!, stamp(), stamp());
  }
  rateAllowed = true;firebaseDeletion.configured=true;firebaseDeletion.remove.mockReset();firebaseDeletion.remove.mockResolvedValue(undefined);
  let batchQueue:Promise<unknown>=Promise.resolve();
  env = {
    DB: {
      prepare: prepared,
      batch: (statements: any[]) => {
        // D1 serializes transactional batches; mirror that rather than nesting SQLite transactions.
        const result=batchQueue.then(async()=>{
          sqlite.exec('BEGIN');
          try { const out = []; for (const s of statements) out.push(await s.run()); sqlite.exec('COMMIT'); return out; } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
        });
        batchQueue=result.then(()=>undefined,()=>undefined);
        return result;
      },
    } as unknown as D1Database,
    RATE_LIMITER: {
      idFromName: (name: string) => name,
      get: () => ({ fetch: async () => Response.json({ allowed: rateAllowed, remaining: 1, reset: 0 }) }),
    } as unknown as DurableObjectNamespace,
    ENVIRONMENT: 'test', ALLOWED_ORIGINS: 'https://test.local', FIREBASE_PROJECT_ID: 'test', DEFAULT_OWNER_QUOTA: '5',
    MAX_PROPERTY_IMAGES: '10', MAX_UPLOAD_BYTES: '650000', IMAGES_PUBLIC_URL: 'https://test.local/v1/images',
    RAZORPAY_WEBHOOK_SECRET: 'whsec_test',
  } as Env;
});
afterEach(() => sqlite.close());

describe('production launch safeguards', () => {
  const listing = { title: 'Owner house for sale', description: 'Accurate house details with a private viewing address.', purpose: 'SALE', propertyType: 'House', priceMinor: 450000000, bedrooms: 2, bathrooms: 2, areaSqft: 1200, locality: 'Villupuram', address: '12 Private Street', submit: false };
  const quota = () => sqlite.exec("UPDATE settings SET value_json='true' WHERE key='owner_listing_limit_enabled'; UPDATE settings SET value_json='1' WHERE key='owner_free_quota'");

  it('serializes competing requests for the final free listing slot', async () => {
    quota();
    const responses = await Promise.all(Array.from({ length: 4 }, () => request('/v1/owner/properties', 'owner', 'POST', listing)));
    expect(responses.map(r => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(sqlite.prepare("SELECT COUNT(*) n FROM properties WHERE owner_uid='owner'").get()?.n).toBe(1);
  });

  it('charges each paid listing allowance once and rejects competing excess listings', async () => {
    addProperty('existing');quota();
    const time = stamp(), expires = new Date(Date.now() + 86400000).toISOString();
    sqlite.prepare("INSERT INTO plans(id,name,description,price_minor,listing_allowance,duration_days,access_mode,created_at,updated_at) VALUES('owner-extra','Owner extra','Extra listing capacity',9900,2,1,'LISTING_ALLOWANCE',?,?)").run(time,time);
    sqlite.prepare("INSERT INTO subscriptions(id,user_uid,plan_id,allowance_total,allowance_used,starts_at,expires_at,status,created_at,updated_at) VALUES('owner-extra-sub','owner','owner-extra',2,0,?,?,'ACTIVE',?,?)").run(time,expires,time,time);
    const responses = await Promise.all(Array.from({ length: 4 }, () => request('/v1/owner/properties', 'owner', 'POST', listing)));
    expect(responses.map(r => r.status).sort()).toEqual([201, 201, 409, 409]);
    expect(sqlite.prepare("SELECT allowance_used FROM subscriptions WHERE id='owner-extra-sub'").get()?.allowance_used).toBe(2);
    expect(sqlite.prepare("SELECT COUNT(*) n FROM properties WHERE owner_uid='owner'").get()?.n).toBe(3);
  });

  describe('listing fee at final submit', () => {
    const submitted = { ...listing, submit: true };
    const FEE = 'owner-listing-fee';
    const enablePayments = () => Object.assign(env, { PAYMENT_CHECKOUT_ENABLED: 'true', RAZORPAY_KEY_ID: 'rzp_fixture', RAZORPAY_KEY_SECRET: 'fixture' });
    const grant = (id = 'sub-one', total = 1) => { const time = stamp(), expires = new Date(Date.now() + 86400000).toISOString(); sqlite.prepare("INSERT INTO subscriptions(id,user_uid,plan_id,allowance_total,allowance_used,starts_at,expires_at,status,created_at,updated_at) VALUES(?,'owner',?,?,0,?,?,'ACTIVE',?,?)").run(id, FEE, total, time, expires, time, time); };
    const turnOn = async (fee = 9900) => { enablePayments(); expect((await request('/v1/manage/settings', 'admin', 'PATCH', { owner_pack_enabled: true, owner_listing_fee_minor: fee })).status).toBe(200); };
    const draft = async () => ((await (await request('/v1/owner/properties', 'owner', 'POST', listing)).json()) as any).data.id as string;
    const used = (id = 'sub-one') => sqlite.prepare('SELECT allowance_used used FROM subscriptions WHERE id=?').get(id)?.used;
    const state = (id: string) => sqlite.prepare('SELECT state FROM properties WHERE id=?').get(id)?.state;

    it('stays free and unchanged until an admin turns it on', async () => {
      const id = await draft();
      expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', submitted)).status).toBe(200);
      expect(state(id)).toBe('PENDING_REVIEW');
      expect(((await (await request('/v1/me/owner-pack', 'owner')).json()) as any).data).toMatchObject({ enabled: false, required: false });
    });

    it('needs payments and an amount, rejects bad amounts and non-admins', async () => {
      expect((await request('/v1/manage/settings', 'admin', 'PATCH', { owner_pack_enabled: true, owner_listing_fee_minor: 9900 })).status).toBe(409);
      enablePayments();
      expect((await request('/v1/manage/settings', 'admin', 'PATCH', { owner_pack_enabled: true })).status).toBe(400);
      expect((await request('/v1/manage/settings', 'admin', 'PATCH', { owner_pack_enabled: true, owner_listing_fee_minor: 0 })).status).toBe(400);
      expect((await request('/v1/manage/settings', 'admin', 'PATCH', { owner_pack_enabled: true, owner_listing_fee_minor: '99' })).status).toBe(400);
      expect((await request('/v1/manage/settings', 'owner', 'PATCH', { owner_pack_enabled: true, owner_listing_fee_minor: 9900 })).status).toBe(403);
      expect((await request('/v1/manage/settings', 'admin', 'PATCH', { owner_pack_enabled: true, owner_listing_limit_enabled: true, owner_listing_fee_minor: 9900 })).status).toBe(409);
      await turnOn();
      expect(((await (await request('/v1/config')).json()) as any).data).toMatchObject({ ownerPackEnabled: true, ownerListingFeeMinor: 9900 });
    });

    it('keeps the fee off the Plans page and admin plan list, and follows price changes', async () => {
      await turnOn();
      expect(((await (await request('/v1/plans')).json()) as any).data.some((p: any) => p.id === FEE || p.audience === 'OWNER')).toBe(false);
      expect(((await (await request('/v1/manage/plans', 'admin')).json()) as any).data.some((p: any) => p.id === FEE)).toBe(false);
      await turnOn(14900);
      expect(sqlite.prepare('SELECT price_minor price,listing_allowance listings FROM plans WHERE id=?').get(FEE)).toMatchObject({ price: 14900, listings: 1 });
      expect(sqlite.prepare("SELECT COUNT(*) n FROM plans WHERE id=?").get(FEE)?.n).toBe(1);
      expect((await request(`/v1/manage/plans/${FEE}`, 'admin', 'DELETE')).status).toBe(409);
      expect((await request(`/v1/manage/plans/${FEE}`, 'admin', 'PATCH', { name: 'Cheap', description: '', priceMinor: 100, durationDays: 1, active: true })).status).toBe(409);
    });

    it('saves the draft but asks for payment at submit, then charges one listing once', async () => {
      await turnOn();
      const id = await draft();
      expect(state(id)).toBe('DRAFT');
      expect(((await (await request(`/v1/me/owner-pack?propertyId=${id}`, 'owner')).json()) as any).data).toMatchObject({ enabled: true, required: true, remaining: 0, planId: FEE, feeMinor: 9900 });
      const blocked = await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', submitted);
      expect(blocked.status).toBe(402);
      expect(((await blocked.json()) as any).error.code).toBe('OWNER_PACK_REQUIRED');
      expect(state(id)).toBe('DRAFT');
      expect((await request('/v1/owner/properties', 'owner', 'POST', submitted)).status).toBe(402);
      grant();
      expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', submitted)).status).toBe(200);
      expect(state(id)).toBe('PENDING_REVIEW');
      expect(used()).toBe(1);
      expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', listing)).status).toBe(200);
      expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', submitted)).status).toBe(200);
      expect(used()).toBe(1);
      const next = await draft();
      expect((await request(`/v1/owner/properties/${next}`, 'owner', 'PUT', submitted)).status).toBe(402);
    });

    it('never charges a listing submitted before the fee was turned on', async () => {
      const id = await draft();
      expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', submitted)).status).toBe(200);
      await turnOn();
      expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', listing)).status).toBe(200);
      expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', submitted)).status).toBe(200);
      expect(state(id)).toBe('PENDING_REVIEW');
    });

    it('lets only one of two listings take the last paid listing and charges once under double submit', async () => {
      await turnOn();
      grant();
      const [a, b] = [await draft(), await draft()];
      const racing = await Promise.all([a, b].map((id) => request(`/v1/owner/properties/${id}`, 'owner', 'PUT', submitted)));
      expect(racing.map((r) => r.status).sort()).toEqual([200, 402]);
      expect(used()).toBe(1);
      grant('sub-two', 5);
      const c = await draft();
      const doubled = await Promise.all([1, 2].map(() => request(`/v1/owner/properties/${c}`, 'owner', 'PUT', submitted)));
      expect(doubled.every((r) => r.status === 200)).toBe(true);
      expect(used('sub-two')).toBe(1);
    });

    it('ignores expired payments and another owner\'s payment', async () => {
      await turnOn();
      grant();
      sqlite.prepare("UPDATE subscriptions SET expires_at='2020-01-01T00:00:00.000Z' WHERE id='sub-one'").run();
      const id = await draft();
      expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', submitted)).status).toBe(402);
      grant('sub-other');
      sqlite.prepare("UPDATE subscriptions SET user_uid='customer' WHERE id='sub-other'").run();
      expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', submitted)).status).toBe(402);
      expect(used('sub-other')).toBe(0);
    });

    it('does not sell a cheaper leftover owner plan in place of the fee', async () => {
      await turnOn();
      const time = stamp();
      sqlite.prepare("INSERT INTO plans(id,name,description,price_minor,listing_allowance,duration_days,access_mode,active,created_at,updated_at) VALUES('old-pack','Old pack','Old',100,5,30,'LISTING_ALLOWANCE',1,?,?)").run(time, time);
      expect((await request('/v1/payments/order', 'owner', 'POST', { planId: 'old-pack' })).status).toBe(409);
    });
  });

  it('searches long Unicode localities and literal wildcard characters safely', async () => {
    const locality = 'விழுப்புரம்'.repeat(5);
    addProperty('unicode', { locality });addProperty('literal', { locality: 'Area 100%_road' });addProperty('other');
    for (const [term, id] of [[locality, 'unicode'], ['100%_', 'literal']]) {
      const response = await request(`/v1/properties?locality=${encodeURIComponent(term!)}`);
      expect(response.status).toBe(200);
      expect(((await response.json()) as any).data.items.map((p: any) => p.id)).toEqual([id]);
    }
  });

  it('keeps a full signed-in result page within the query budget without leaking photos', async () => {
    for (let index=0;index<24;index++) { const id=`result-${index}`;addProperty(id);addImage(`cover-${index}`,id,'PUBLISHED');addImage(`locked-${index}`,id,'PUBLISHED',1); }
    queryCount=0;
    const response=await request('/v1/properties?limit=24','customer');
    expect(response.status).toBe(200);
    const {data}=await response.json() as any;
    expect(data.items).toHaveLength(24);
    expect(queryCount).toBeLessThanOrEqual(15);
    for(const property of data.items){expect(property.description).toBe('');expect(property.photos[0].locked).toBe(false);expect(property.photos[1]).toMatchObject({locked:true,url:null});}
  });

  it('retires unsafe legacy admin mutations while keeping authentication checks', async () => {
    for(const [path,method] of [['/v1/admin/settings/max_property_images','PATCH'],['/v1/admin/plans','POST']]){
      expect((await request(path!,'',method!,{})).status).toBe(401);
      expect((await request(path!,'customer',method!,{})).status).toBe(403);
      expect((await request(path!,'admin',method!,{})).status).toBe(410);
    }
  });

  it('returns a client error for malformed JSON without changing records', async () => {
    expect((await request('/v1/workspace/enquiries/missing','owner','PATCH','{')).status).toBe(400);
    expect((await request('/v1/admin/users/customer/role','admin','PATCH','{')).status).toBe(400);
  });

  it('removes seeded inventory without deleting real listings or credit history', async () => {
    addProperty('sample-house');addProperty('real-house');addImage('sample-cover','sample-house','PUBLISHED');
    const before=sqlite.prepare('SELECT COUNT(*) n,SUM(remaining) credits FROM credit_lots').get();
    const sql=readFileSync(new URL('../../../scripts/sample-data/remove-samples.sql',import.meta.url),'utf8');
    sqlite.exec(sql);sqlite.exec(sql);
    expect(sqlite.prepare("SELECT state FROM properties WHERE id='sample-house'").get()?.state).toBe('ARCHIVED');
    expect(sqlite.prepare("SELECT state FROM properties WHERE id='real-house'").get()?.state).toBe('APPROVED');
    expect(sqlite.prepare('SELECT COUNT(*) n,SUM(remaining) credits FROM credit_lots').get()).toEqual(before);
    expect((await request('/v1/properties/slug-sample-house')).status).toBe(404);
    expect((await request('/v1/images/d1/sample-cover')).status).toBe(404);
    expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='SAMPLE_LISTING_RETIRED'").get()?.n).toBe(1);
  });
});

describe('property credit migration',()=>{
 it.each([false,true])('preserves listing data and existing FREE labels (explicit selection: %s)',explicit=>{
  const old=new DatabaseSync(':memory:');
  try{
   const dir=new URL('../../../migrations/',import.meta.url);
   for(const file of readdirSync(dir).filter(f=>f.endsWith('.sql')&&f<'0014').sort())old.exec(readFileSync(new URL(file,dir),'utf8'));
   const t=stamp();old.prepare("INSERT INTO users(firebase_uid,email,display_name,created_at,updated_at) VALUES('old-owner','old@example.com','Existing owner',?,?)").run(t,t);
   old.prepare("UPDATE settings SET value_json='2' WHERE key='customer_free_unlocks'").run();
   for(let i=0;i<6;i++)old.prepare("INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at,free_preview) VALUES(?,'old-owner',?,?,'Preserved description','SALE','House',123456,1200,'Town','Villupuram','Private location','APPROVED',?,?,?,?)").run(`p${i}`,`p${i}`,`Title ${i}`,new Date(Date.now()+i*1000).toISOString(),t,t,explicit&&i<3?1:0);
   old.exec(readFileSync(new URL('0014_property_credits.sql',dir),'utf8'));
   expect(old.prepare('SELECT COUNT(*) n FROM properties').get()?.n).toBe(6);
   expect(old.prepare('SELECT COUNT(*) n FROM properties WHERE free_preview=1').get()?.n).toBe(explicit?3:2);
   expect(old.prepare("SELECT price_minor,description,private_address FROM properties WHERE id='p0'").get()).toMatchObject({price_minor:123456,description:'Preserved description',private_address:'Private location'});
   expect(old.prepare("SELECT remaining FROM credit_lots WHERE user_uid='old-owner'").get()?.remaining).toBe(0);
  }finally{old.close()}
 });
});

describe('admin customer credit adjustments',()=>{
 const balance=async(uid='customer')=>(await (await request('/v1/me/access',uid)).json() as any).data.availableCredits;
 const adjust=(uid='customer',action='ADD',amount=3,operationId:string=crypto.randomUUID(),actor='admin',reason='Customer support adjustment')=>request(`/v1/manage/users/${uid}/credits`,actor,'POST',{operationId,action,amount,reason});
 it('enforces administrator permissions, valid amounts and customer account selection',async()=>{
  expect((await adjust('customer','ADD',3,crypto.randomUUID(),'')).status).toBe(401);
  expect((await adjust('customer','ADD',3,crypto.randomUUID(),'customer')).status).toBe(403);
  expect((await adjust('missing')).status).toBe(404);expect((await adjust('admin')).status).toBe(409);
  for(const amount of [0,-1,1.5,1001])expect((await adjust('customer','ADD',amount)).status).toBe(400);
  expect((await adjust('customer','SET')).status).toBe(400);
  expect((await adjust('customer','ADD',3,'bad-reference')).status).toBe(400);
  expect((await adjust('customer','ADD',3,crypto.randomUUID(),'admin','x'.repeat(501))).status).toBe(400);
  expect(await balance()).toBe(4);expect(sqlite.prepare('SELECT COUNT(*) n FROM credit_adjustments').get()?.n).toBe(0);
 });
 it('adds credits only to the selected account, audits them and handles retries once',async()=>{
  const operationId=crypto.randomUUID();
  for(let i=0;i<2;i++){const response=await adjust('customer','ADD',3,operationId,'admin',"Owner's support request");expect(response.status).toBe(200);expect((await response.json() as any).data).toMatchObject({availableCredits:7,duplicate:i>0});}
  expect(await balance()).toBe(7);expect(await balance('owner')).toBe(4);
  const log=sqlite.prepare("SELECT actor_uid,target_id,details_json FROM audit_logs WHERE action='CREDITS_ADDED'").get() as any;
  expect(log.actor_uid).toBe('admin');expect(log.target_id).toBe('customer');expect(JSON.parse(log.details_json)).toEqual({credits:3,reason:"Owner's support request"});
  expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='CREDITS_ADDED'").get()?.n).toBe(1);
  expect((await adjust('customer','ADD',2,operationId,'admin',"Owner's support request")).status).toBe(409);
  expect((await adjust('owner','ADD',3,operationId,'admin',"Owner's support request")).status).toBe(409);
  expect(await balance()).toBe(7);expect(await balance('owner')).toBe(4);
  const people=(await (await request('/v1/manage/users','admin')).json() as any).data.items;
  expect(people.find((p:any)=>p.firebase_uid==='customer').available_credits).toBe(7);
 });
 it('removes available credits across lots without changing expiry or already unlocked properties',async()=>{
  const expiry=new Date(Date.now()+86400000).toISOString();
  sqlite.prepare("INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('paid','customer','PURCHASE',3,3,?,?)").run(expiry,stamp());
  sqlite.prepare("INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('expired','customer','PURCHASE',100,100,'2000-01-01T00:00:00.000Z',?)").run(stamp());
  addProperty('a');await request('/v1/properties/a/unlock','customer','POST');expect(await balance()).toBe(6);
  const operationId=crypto.randomUUID();expect((await adjust('customer','REMOVE',5,operationId)).status).toBe(200);expect(await balance()).toBe(1);
  expect(sqlite.prepare("SELECT total,remaining,expires_at FROM credit_lots WHERE id='paid'").get()).toMatchObject({total:3,remaining:0,expires_at:expiry});
  expect(sqlite.prepare("SELECT remaining FROM credit_lots WHERE id='expired'").get()?.remaining).toBe(100);
  expect(sqlite.prepare('SELECT SUM(amount) n FROM credit_adjustment_spends').get()?.n).toBe(5);
  expect((await (await request('/v1/properties/a/unlock','customer','POST')).json() as any).data.creditsCharged).toBe(0);
  expect((await adjust('customer','REMOVE',5,operationId)).status).toBe(200);expect(await balance()).toBe(1);
  expect((await adjust('customer','REMOVE',2)).status).toBe(409);expect(await balance()).toBe(1);
  expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='CREDITS_REMOVED'").get()?.n).toBe(1);
 });
 it('prevents concurrent removals or an unlock and removal from overdrawing the balance',async()=>{
  const results=await Promise.all([adjust('customer','REMOVE',3),adjust('customer','REMOVE',3)]);
  expect(results.map(r=>r.status).sort()).toEqual([200,409]);expect(await balance()).toBe(1);
  await adjust('customer','ADD',3);addProperty('b');sqlite.prepare("UPDATE properties SET credit_cost=2 WHERE id='b'").run();
  const competing=await Promise.all([adjust('customer','REMOVE',3),request('/v1/properties/b/unlock','customer','POST')]);
  expect(competing.map(r=>r.status).sort()).toEqual([200,409]);expect([1,2]).toContain(await balance());
  expect(sqlite.prepare('SELECT MIN(remaining) n FROM credit_lots').get()!.n).toBeGreaterThanOrEqual(0);
 });
});

describe('property credit unlocking',()=>{
 const balance=async(uid='customer')=>(await (await request('/v1/me/access',uid)).json() as any).data;
 function user(uid:string){sqlite.prepare("INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566','CUSTOMER','ACTIVE',?,?)").run(uid,`${uid}@example.com`,uid,stamp(),stamp());}
 function credits(n:number){sqlite.prepare("UPDATE credit_lots SET total=?,remaining=? WHERE user_uid='customer' AND source='INITIAL'").run(n,n);}
 async function capture(order:string,amount:number,eventId:string){const raw=JSON.stringify({event:'payment.captured',payload:{payment:{entity:{id:`payment-${order}`,order_id:order,amount,currency:'INR'}}}});return request('/v1/payments/webhook','','POST',raw,{'x-razorpay-signature':await hmacHex('whsec_test',raw),'x-razorpay-event-id':eventId});}
 it('grants the configured initial credits once per new account, including a zero setting',async()=>{
  expect((await balance()).availableCredits).toBe(4);
  expect((await request('/v1/manage/settings','customer','PATCH',{initial_property_credits:7})).status).toBe(403);
  for(const n of [-1,1001,1.5,'4'])expect((await request('/v1/manage/settings','admin','PATCH',{initial_property_credits:n})).status).toBe(400);
  expect((await request('/v1/manage/settings','admin','PATCH',{initial_property_credits:7})).status).toBe(200);
  user('new');for(let i=0;i<3;i++)expect((await balance('new')).availableCredits).toBe(7);
  expect((await balance()).availableCredits).toBe(4);
  await request('/v1/manage/settings','admin','PATCH',{initial_property_credits:0});user('zero');expect((await balance('zero')).availableCredits).toBe(0);
  expect((await request('/v1/manage/settings','admin','PATCH',{free_owner_contact_limit:2})).status).toBe(400);
  expect((await request('/v1/manage/users/owner/free-contact','admin','PATCH',{free:true})).status).toBe(404);
  const settings=(await (await request('/v1/manage/settings','admin')).json() as any).data;
  expect(settings.free_owner_contact_limit).toBeUndefined();
 });
 it('charges separately for properties of the SAME owner and SAME phone; repeated unlocks cost zero',async()=>{
  addProperty('a');addProperty('b');
  for(let i=0;i<3;i++)expect((await (await request('/v1/properties/slug-a','customer')).json() as any).data.ownerPhone).toBeUndefined();
  expect((await balance()).availableCredits).toBe(4);
  const unlocked=(await (await request('/v1/properties/a/unlock','customer','POST')).json() as any).data;
  expect(unlocked).toMatchObject({message:'You unlocked this property!',creditsCharged:1,unlocked:true});
  expect((await balance()).availableCredits).toBe(3);
  expect((await (await request('/v1/properties/slug-b','customer')).json() as any).data).toMatchObject({unlocked:false,creditCost:1});
  expect((await (await request('/v1/properties/slug-b','customer')).json() as any).data.ownerPhone).toBeUndefined();
  expect((await request('/v1/properties/b/enquiries','customer','POST',{message:'This property is not unlocked.'})).status).toBe(403);
  expect((await request('/v1/properties/a/enquiries','customer','POST',{message:'Please arrange a visit for this property.'})).status).toBe(201);
  for(let i=0;i<3;i++)expect((await (await request('/v1/properties/a/unlock','customer','POST')).json() as any).data.creditsCharged).toBe(0);
  await request('/v1/properties/b/unlock','customer','POST');expect((await balance()).availableCredits).toBe(2);
  user('other');expect((await (await request('/v1/properties/slug-a','other')).json() as any).data.ownerPhone).toBeUndefined();
 });
 it('makes explicitly FREE properties accessible without a credit or active pack, preserving labels everywhere',async()=>{
  addProperty('free');addProperty('paid');credits(0);
  await request('/v1/manage/listings/free/free','admin','PATCH',{free:true});
  const guest=(await (await request('/v1/properties/slug-free')).json() as any).data;
  expect(guest).toMatchObject({isFree:true,creditCost:0,unlocked:true});expect(guest.ownerPhone).toBeUndefined();
  expect((await request('/v1/properties/free/unlock','customer','POST')).status).toBe(200);expect((await balance()).availableCredits).toBe(0);
  expect((await (await request('/v1/properties/slug-free','customer')).json() as any).data.ownerPhone).toBe('9994115566');
  const search=(await (await request('/v1/properties?free=true')).json() as any).data.items;expect(search.map((p:any)=>p.id)).toEqual(['free']);expect(search[0].isFree).toBe(true);
  await request('/v1/favourites/free','customer','POST');expect((await (await request('/v1/favourites','customer')).json() as any).data[0].isFree).toBe(true);
  expect((await (await request('/v1/properties/compare?ids=free,paid')).json() as any).data.items.map((p:any)=>p.isFree)).toEqual([true,false]);
  expect((await request('/v1/properties/paid/unlock','customer','POST')).status).toBe(409);
  await request('/v1/manage/listings/free/free','admin','PATCH',{free:false});
  expect((await (await request('/v1/properties/free/unlock','customer','POST')).json() as any).data.creditsCharged).toBe(0);
  expect((await balance()).availableCredits).toBe(0);
 });
 it('enforces the real property cost, supports spending across credit lots, and never overdraws',async()=>{
  addProperty('a');credits(1);
  expect((await request('/v1/manage/listings/a/credits','customer','PATCH',{creditCost:3})).status).toBe(403);
  for(const n of [0,1001,1.5])expect((await request('/v1/manage/listings/a/credits','admin','PATCH',{creditCost:n})).status).toBe(400);
  await request('/v1/manage/listings/a/credits','admin','PATCH',{creditCost:3});
  expect((await (await request('/v1/properties/slug-a')).json() as any).data.creditCost).toBe(3);
  expect((await request('/v1/properties/a/unlock','customer','POST',{creditCost:0})).status).toBe(409);
  expect((await balance()).availableCredits).toBe(1);expect(sqlite.prepare('SELECT COUNT(*) n FROM property_unlocks').get()?.n).toBe(0);
  sqlite.prepare("INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('extra','customer','PURCHASE',2,2,?,?)").run(new Date(Date.now()+86400000).toISOString(),stamp());
  expect((await (await request('/v1/properties/a/unlock','customer','POST')).json() as any).data.creditsCharged).toBe(3);
  expect((await balance()).availableCredits).toBe(0);expect(sqlite.prepare('SELECT SUM(amount) n FROM property_credit_spends').get()?.n).toBe(3);
  await request('/v1/manage/listings/a/credits','admin','PATCH',{creditCost:10});
  expect((await (await request('/v1/properties/a/unlock','customer','POST')).json() as any).data.creditsCharged).toBe(0);
 });
 it('serializes simultaneous unlocks: same property once, competing properties cannot spend the last credit twice',async()=>{
  addProperty('a');addProperty('b');credits(1);
  const result=await Promise.all(['a','a','b','a','b'].map(id=>request(`/v1/properties/${id}/unlock`,'customer','POST')));
  expect(result.some(r=>r.status===200)).toBe(true);expect((await balance()).availableCredits).toBe(0);
  expect(sqlite.prepare('SELECT COUNT(*) n FROM property_unlocks').get()?.n).toBe(1);
  expect(sqlite.prepare('SELECT SUM(amount) n FROM property_credit_spends').get()?.n).toBe(1);
 });
 it('protects every property photo and enquiry independently, even for another property of the same owner',async()=>{
  for(const key of ['a','b']){addProperty(key);addImage(`cover-${key}`,key,'PUBLISHED',0);addImage(`photo-${key}`,key,'PUBLISHED',1);sqlite.prepare('INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)').run(`photo-${key}`,new Uint8Array(readFileSync(new URL('./fixtures/photo-800x600.jpg',import.meta.url))),stamp());sqlite.prepare('UPDATE property_images SET free_visible=0 WHERE id=?').run(`photo-${key}`);}
  expect((await request('/v1/images/d1/photo-a','customer')).status).toBe(403);
  await request('/v1/properties/a/unlock','customer','POST');
  expect((await request('/v1/images/d1/photo-a','customer')).status).toBe(200);
  expect((await request('/v1/images/d1/photo-b','customer')).status).toBe(403);
  expect((await request('/v1/images/d1/photo-a')).status).toBe(403);
  const detail=(await (await request('/v1/properties/slug-a','customer')).json() as any).data;
  expect(detail.private_address).toBeUndefined();expect(detail.private_latitude).toBeUndefined();expect(detail.photos[0].locked).toBe(false);
  await request('/v1/manage/listings/b/free','admin','PATCH',{free:true});expect((await request('/v1/images/d1/photo-b')).status).toBe(200);
 });
 it('does not charge for missing, unapproved, own or phone-less properties',async()=>{
  addProperty('draft',{state:'DRAFT'});addProperty('own');addProperty('no-phone');sqlite.prepare("UPDATE properties SET owner_uid='customer' WHERE id='own'").run();sqlite.prepare("UPDATE users SET phone=NULL WHERE firebase_uid='owner'").run();
  for(const key of ['missing','draft','own','no-phone'])expect((await request(`/v1/properties/${key}/unlock`,'customer','POST')).status).not.toBe(200);
  expect((await balance()).availableCredits).toBe(4);
 });
 it.each([[1,2,4900],[3,5,9900],[5,8,14900],[10,15,24900],[15,20,34900]])('activates %i-day pack with %i property credits for %i paise, once',async(days,limit,amount)=>{
  credits(0);env.PAYMENT_CHECKOUT_ENABLED='true';env.RAZORPAY_KEY_ID='rzp_test_fixture';env.RAZORPAY_KEY_SECRET='fixture_secret';
  const provider=vi.spyOn(globalThis,'fetch').mockResolvedValue(Response.json({id:'pack-order'}));
  try{
   const res=await request('/v1/payments/order','customer','POST',{planId:`contact-${days}`});expect(res.status).toBe(200);expect((await res.json() as any).data.amount).toBe(amount);
   expect((await balance()).availableCredits).toBe(0);
   const verify=await request('/v1/payments/verify','customer','POST',{razorpay_order_id:'pack-order',razorpay_payment_id:'payment-pack-order',razorpay_signature:await hmacHex('fixture_secret','pack-order|payment-pack-order')});expect((await verify.json() as any).data.status).toBe('PENDING_WEBHOOK');expect((await balance()).availableCredits).toBe(0);
   for(const key of ['capture','capture','capture-again'])expect((await capture('pack-order',amount,key)).status).toBe(200);
   expect((await balance()).availableCredits).toBe(limit);expect(sqlite.prepare("SELECT COUNT(*) n FROM credit_lots WHERE source='PURCHASE'").get()?.n).toBe(1);
   const lot=sqlite.prepare("SELECT * FROM credit_lots WHERE source='PURCHASE'").get() as any;
   expect(Math.round((new Date(lot.expires_at).getTime()-new Date(lot.created_at).getTime())/86400000)).toBe(days);
   addProperty('a');addProperty('b');await request('/v1/properties/a/unlock','customer','POST');expect((await balance()).availableCredits).toBe(limit-1);
   provider.mockResolvedValue(Response.json({id:'second-order'}));expect((await request('/v1/payments/order','customer','POST',{planId:`contact-${days}`})).status).toBe(200);
   sqlite.prepare("UPDATE credit_lots SET expires_at='2000-01-01T00:00:00.000Z' WHERE source='PURCHASE'").run();expect((await balance()).availableCredits).toBe(0);
   expect((await (await request('/v1/properties/slug-a','customer')).json() as any).data.unlocked).toBe(true);
   expect((await (await request('/v1/properties/a/unlock','customer','POST')).json() as any).data.creditsCharged).toBe(0);
   expect((await request('/v1/properties/b/unlock','customer','POST')).status).toBe(409);
  }finally{provider.mockRestore()}
 });
 it('revokes unused refunded credits and ignores callbacks for reset orders',async()=>{
  credits(0);const t=stamp();sqlite.prepare("INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,purchased_name,purchased_mode,purchased_days,purchased_limit) VALUES('p','customer','contact-1','o',4900,'INR','CREATED','r',?,?,'Property credits','PROPERTY_CREDITS',1,2)").run(t,t);
  await capture('o',4900,'first');expect((await balance()).availableCredits).toBe(2);
  addProperty('a');await request('/v1/properties/a/unlock','customer','POST');
  const raw=JSON.stringify({event:'refund.processed',payload:{refund:{entity:{payment_id:'payment-o',amount:4900,currency:'INR'}}}});
  expect((await request('/v1/payments/webhook','','POST',raw,{'x-razorpay-signature':await hmacHex('whsec_test',raw),'x-razorpay-event-id':'refund'})).status).toBe(200);
  expect((await balance()).availableCredits).toBe(0);expect((await (await request('/v1/properties/a/unlock','customer','POST')).json() as any).data.creditsCharged).toBe(0);
  await capture('o',4900,'late');expect((await balance()).availableCredits).toBe(0);
  sqlite.prepare("UPDATE payments SET access_revoked_at=? WHERE id='p'").run(stamp());expect((await (await capture('o',4900,'reset-late')).json() as any).accessRevoked).toBe(true);
 });
});

describe('public search', () => {
  it('returns only approved listings, filters, sorts and ignores malformed numbers', async () => {
    addProperty('a', { price_minor: 30_00_000_00, locality: 'Tindivanam' });
    addProperty('b', { price_minor: 10_00_000_00 });
    addProperty('c', { state: 'PENDING_REVIEW' });
    addProperty('d', { purpose: 'RENT', price_minor: 12_000_00 });
    const all = await (await request('/v1/properties?minPrice=abc&maxArea=-5&bedrooms=x')).json() as any;
    expect(all.data.total).toBe(3);
    const sorted = await (await request('/v1/properties?purpose=SALE&sort=price_asc')).json() as any;
    expect(sorted.data.items.map((p: any) => p.id)).toEqual(['b', 'a']);
    const local = await (await request('/v1/properties?locality=tindi')).json() as any;
    expect(local.data.items.map((p: any) => p.id)).toEqual(['a']);
    const wildcard = await (await request('/v1/properties?locality=%25')).json() as any;
    expect(wildcard.data.total).toBe(0);
  });

  it('keeps the first published cover visible even when legacy cover settings are disabled', async () => {
    sqlite.prepare("UPDATE settings SET value_json='0' WHERE key='customer_free_unlocks'").run();
    addProperty('a');
    addImage('staged', 'a', 'STAGED', 0);
    addImage('second', 'a', 'PUBLISHED', 2);
    addImage('first', 'a', 'PUBLISHED', 1);
    let body = await (await request('/v1/properties')).json() as any;
    expect(body.data.items[0].imageUrls).toEqual(['https://test.local/v1/images/d1/first']);
    expect(body.data.items[0]).toMatchObject({description:'',descriptionLocked:true});
    expect((await request('/v1/manage/settings', 'admin', 'PATCH', { public_cover_photo: false })).status).toBe(200);
    body = await (await request('/v1/properties')).json() as any;
    expect(body.data.items[0].imageUrls).toEqual(['https://test.local/v1/images/d1/first']);
  });

  it('keeps owner contacts locked while details are free for visitors and reports favourite state for members', async () => {
    addProperty('a');
    const anonymous = await (await request('/v1/properties/slug-a')).json() as any;
    expect(anonymous.data.locked).toBe(false);
    expect(anonymous.data.ownerPhone).toBeUndefined();
    await request('/v1/favourites/a', 'customer', 'POST');
    const member = await (await request('/v1/properties/slug-a', 'customer')).json() as any;
    expect(member.data.isFavourite).toBe(true);
    expect(member.data.isOwner).toBe(false);
    const owner = await (await request('/v1/properties/slug-a', 'owner')).json() as any;
    expect(owner.data.locked).toBe(false);
    expect(owner.data.isOwner).toBe(true);
    expect((await request('/v1/properties/does-not-exist')).status).toBe(404);
  });

  it('serves public config and localities from approved listings only', async () => {
    addProperty('a', { locality: 'Tindivanam' });
    addProperty('b', { locality: 'Hidden Draft Area', state: 'DRAFT' });
    const config = await (await request('/v1/config')).json() as any;
    expect(config.data).toMatchObject({ district: 'Villupuram', freeProperties: 0, creditModel:'PROPERTY_CREDITS',initialPropertyCredits:4, ownerListingLimitEnabled: false, maxPropertyImages: 10, publicCoverPhoto: true });
    const localities = await (await request('/v1/localities')).json() as any;
    expect(localities.data.localities.map((l: any) => l.locality)).toEqual(['Tindivanam']);
  });
});

describe('profile and contact', () => {
  it('updates name and validates phone numbers', async () => {
    expect((await request('/v1/me/profile', 'customer', 'PATCH', { phone: '12345' })).status).toBe(400);
    const ok = await request('/v1/me/profile', 'customer', 'PATCH', { name: '  Priya   Kumar ', phone: '+91 98765 43210' });
    expect(ok.status).toBe(200);
    expect(sqlite.prepare("SELECT display_name,phone FROM users WHERE firebase_uid='customer'").get()).toMatchObject({ display_name: 'Priya Kumar', phone: '9876543210' });
  });

  it('stores valid contact messages, rejects invalid ones and rate limits', async () => {
    const message = { name: 'Visitor', email: 'visitor@example.com', topic: 'LISTING', message: 'I need help with my listing photos.' };
    expect((await request('/v1/contact', '', 'POST', message)).status).toBe(201);
    expect((await request('/v1/contact', '', 'POST', { ...message, email: 'nope' })).status).toBe(400);
    rateAllowed = false;
    expect((await request('/v1/contact', '', 'POST', message)).status).toBe(429);
    expect((await request('/v1/manage/messages', 'customer')).status).toBe(403);
    const list = await (await request('/v1/manage/messages', 'admin')).json() as any;
    expect(list.data).toHaveLength(1);
    expect((await request(`/v1/manage/messages/${list.data[0].id}`, 'admin', 'PATCH', { status: 'HANDLED' })).status).toBe(200);
  });
});

describe('payment webhooks', () => {
  async function webhook(event: string, entity: Record<string, unknown>, eventId: string) {
    const raw = JSON.stringify({ event, payload: event === 'refund.processed' ? { refund: { entity } } : { payment: { entity } } });
    return request('/v1/payments/webhook', '', 'POST', raw, { 'x-razorpay-signature': await hmacHex('whsec_test', raw), 'x-razorpay-event-id': eventId });
  }
  beforeEach(() => {
    sqlite.prepare("INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at) VALUES('pay1','customer','gold','order_1',19900,'INR','CREATED','r1',?,?)").run(stamp(), stamp());
  });

  it('rejects bad signatures and grants exactly one subscription for duplicate captures', async () => {
    const bad = await request('/v1/payments/webhook', '', 'POST', '{}', { 'x-razorpay-signature': 'bad' });
    expect(bad.status).toBe(400);
    const captured = { id: 'pay_rzp_1', order_id: 'order_1', amount: 19900, currency: 'INR' };
    expect((await webhook('payment.captured', captured, 'evt1')).status).toBe(200);
    expect((await webhook('payment.captured', captured, 'evt1')).status).toBe(200);
    expect((await webhook('payment.captured', captured, 'evt2')).status).toBe(200);
    expect(sqlite.prepare("SELECT COUNT(*) total FROM subscriptions WHERE status='ACTIVE'").get()?.total).toBe(1);
    const status = await (await request('/v1/payments/order_1/status', 'customer')).json() as any;
    expect(status.data).toMatchObject({ status: 'CAPTURED', active: true });
    expect((await request('/v1/payments/order_1/status', 'owner')).status).toBe(404);
  });

  it('rejects mismatched amounts', async () => {
    expect((await webhook('payment.captured', { id: 'p', order_id: 'order_1', amount: 100, currency: 'INR' }, 'evt-amt')).status).toBe(400);
    expect(sqlite.prepare('SELECT COUNT(*) total FROM subscriptions').get()?.total).toBe(0);
  });

  it('does not let a late failure overwrite a capture', async () => {
    await webhook('payment.captured', { id: 'pay_ok', order_id: 'order_1', amount: 19900, currency: 'INR' }, 'evt-cap');
    await webhook('payment.failed', { id: 'pay_bad', order_id: 'order_1', amount: 19900, currency: 'INR' }, 'evt-fail');
    expect(sqlite.prepare("SELECT status FROM payments WHERE id='pay1'").get()?.status).toBe('CAPTURED');
  });

  it('does not re-grant access when a capture arrives after a full refund', async () => {
    sqlite.prepare("UPDATE payments SET razorpay_payment_id='pay_ok' WHERE id='pay1'").run();
    await webhook('refund.processed', { id: 'rfnd_1', payment_id: 'pay_ok', amount: 19900, currency: 'INR' }, 'evt-refund');
    await webhook('payment.captured', { id: 'pay_ok', order_id: 'order_1', amount: 19900, currency: 'INR' }, 'evt-late');
    expect(sqlite.prepare("SELECT status FROM payments WHERE id='pay1'").get()?.status).toBe('REFUNDED');
    expect(sqlite.prepare("SELECT COUNT(*) total FROM subscriptions WHERE status='ACTIVE'").get()?.total).toBe(0);
  });
});

describe('free-to-view properties (same set for every account)', () => {
  const listing = { title: 'Independent house near bus stand', description: 'A detailed and accurate property description.', purpose: 'SALE', propertyType: 'House', priceMinor: 45_00_000_00, bedrooms: 2, bathrooms: 2, areaSqft: 1200, locality: 'Gingee Road', address: '12 Private Street', submit: false };
  function addMember(uid: string) {
    sqlite.prepare("INSERT INTO users(firebase_uid,email,display_name,role,status,created_at,updated_at) VALUES(?,?,?,'CUSTOMER','ACTIVE',?,?)").run(uid, `${uid}@example.com`, uid, stamp(), stamp());
  }

  it('uses explicit free labels consistently without granting access to unmarked properties',async()=>{
    addProperty('free');addProperty('paid');addMember('second-account');
    await request('/v1/manage/listings/free/free','admin','PATCH',{free:true});
    for(const uid of ['customer','second-account']){
      expect((await (await request('/v1/properties/slug-free',uid)).json() as any).data).toMatchObject({isFree:true,unlocked:true,creditCost:0});
      expect((await (await request('/v1/properties/slug-paid',uid)).json() as any).data).toMatchObject({isFree:false,unlocked:false,creditCost:1});
    }
    expect((await request('/v1/manage/listings/paid/free','customer','PATCH',{free:true})).status).toBe(403);
    addProperty('draft',{state:'DRAFT'});expect((await request('/v1/manage/listings/draft/free','admin','PATCH',{free:true})).status).toBe(409);
  });

  it('accepts only houses and land, and land only for sale', async () => {
    expect((await request('/v1/owner/properties', 'owner', 'POST', { ...listing, propertyType: 'Apartment' })).status).toBe(400);
    expect((await request('/v1/owner/properties', 'owner', 'POST', { ...listing, propertyType: 'Plot', purpose: 'RENT', bedrooms: null, bathrooms: null })).status).toBe(400);
    expect((await request('/v1/owner/properties', 'owner', 'POST', { ...listing, propertyType: 'Plot', landType: 'RESIDENTIAL', roadAccess: 'PUBLIC_ROAD', bedrooms: null, bathrooms: null })).status).toBe(201);
    expect((await request('/v1/owner/properties', 'owner', 'POST', { ...listing, purpose: 'RENT' })).status).toBe(201);
  });

  it('lets owners list without a limit until the admin enables one', async () => {
    for (let i = 0; i < 7; i++) expect((await request('/v1/owner/properties', 'owner', 'POST', listing)).status).toBe(201);
    expect((await request('/v1/manage/settings', 'admin', 'PATCH', { owner_listing_limit_enabled: true, owner_free_quota: 7 })).status).toBe(200);
    const blocked = await request('/v1/owner/properties', 'owner', 'POST', listing);
    expect(blocked.status).toBe(409);
    expect(((await blocked.json()) as any).error.code).toBe('QUOTA_EXCEEDED');
  });

  it('can stop a member from listing without blocking their account', async () => {
    expect((await request('/v1/manage/users/owner/listing', 'admin', 'PATCH', { restricted: true })).status).toBe(200);
    expect((await request('/v1/owner/properties', 'owner', 'POST', listing)).status).toBe(403);
    expect((await request('/v1/owner/properties', 'owner')).status).toBe(200);
    expect((await request('/v1/me/owner', 'customer', 'POST')).status).toBe(200);
    expect((await request('/v1/manage/users/customer/listing', 'admin', 'PATCH', { restricted: true })).status).toBe(200);
    expect((await request('/v1/me/owner', 'customer', 'POST')).status).toBe(403);
    expect((await request('/v1/manage/users/admin/listing', 'admin', 'PATCH', { restricted: true })).status).toBe(404);
    const me = await (await request('/v1/me', 'owner')).json() as any;
    expect(me.data.listingRestricted).toBe(true);
    expect((await request('/v1/manage/users/owner/listing', 'admin', 'PATCH', { restricted: false })).status).toBe(200);
    expect((await request('/v1/owner/properties', 'owner', 'POST', listing)).status).toBe(201);
  });
});

describe('plan management', () => {
  it('creates customer and owner plans, deletes unused ones and protects purchased or free plans', async () => {
    const customer = await request('/v1/manage/plans', 'admin', 'POST', { audience: 'CUSTOMER', creditLimit:5, name: 'Weekend', description: 'Unlimited for 3 days', priceMinor: 4900, durationDays: 3 });
    expect(customer.status).toBe(201);
    const owner = await request('/v1/manage/plans', 'admin', 'POST', { audience: 'OWNER', name: 'Owner 10', description: '10 extra listings', priceMinor: 29900, durationDays: 90, listingAllowance: 10 });
    expect(owner.status).toBe(201);
    const ownerId = ((await owner.json()) as any).data.id;
    expect((await request('/v1/manage/plans', 'customer', 'POST', { audience: 'CUSTOMER', creditLimit:5, name: 'x', description: '', priceMinor: 100, durationDays: 1 })).status).toBe(403);

    let publicPlans = await (await request('/v1/plans')).json() as any;
    expect(publicPlans.data.some((p: any) => p.audience === 'OWNER')).toBe(false);
    await request('/v1/manage/settings', 'admin', 'PATCH', { owner_listing_limit_enabled: true });
    publicPlans = await (await request('/v1/plans')).json() as any;
    expect(publicPlans.data.find((p: any) => p.id === ownerId)).toMatchObject({ audience: 'OWNER', listingAllowance: 10 });

    expect((await request(`/v1/manage/plans/${ownerId}`, 'admin', 'DELETE')).status).toBe(200);
    expect((await request('/v1/manage/plans/free-explorer', 'admin', 'DELETE')).status).toBe(400);
    sqlite.prepare("INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at) VALUES('pay-g','customer','gold','order_g',19900,'INR','CAPTURED','rg',?,?)").run(stamp(), stamp());
    expect((await request('/v1/manage/plans/gold', 'admin', 'DELETE')).status).toBe(409);
    expect(sqlite.prepare("SELECT COUNT(*) total FROM audit_logs WHERE action IN ('PLAN_CREATED','PLAN_DELETED')").get()?.total).toBe(3);
  });
});

describe('photo uploads', () => {
  const draft = { title: 'Independent house near bus stand', description: 'A detailed and accurate property description.', purpose: 'SALE', propertyType: 'House', priceMinor: 45_00_000_00, bedrooms: 2, bathrooms: 2, areaSqft: 1200, locality: 'Gingee Road', address: '12 Private Street', submit: false };
  const upload = (propertyId: string, file: string, type: string) => worker.fetch(new Request(`https://test.local/v1/owner/properties/${propertyId}/images`, {
    method: 'POST', headers: { 'x-test-user': 'owner', 'content-type': type }, body: readFileSync(new URL(`./fixtures/${file}`, import.meta.url)),
  }), env, {} as ExecutionContext);

  it('rejects photos that are too small and records the dimensions of accepted ones', async () => {
    const { data } = await (await request('/v1/owner/properties', 'owner', 'POST', draft)).json() as any;
    const tiny = await upload(data.id, 'tiny-246x180.jpg', 'image/jpeg');
    expect(tiny.status).toBe(422);
    expect(((await tiny.json()) as any).error.code).toBe('IMAGE_TOO_SMALL');
    expect((await upload(data.id, 'photo-1000x750-lossy.webp', 'image/webp')).status).toBe(201);
    const detail = await (await request(`/v1/workspace/listings/${data.id}`, 'owner')).json() as any;
    expect(detail.data.images).toHaveLength(1);
    expect(detail.data.images[0]).toMatchObject({ content_type: 'image/webp', width: 1000, height: 750 });
  });
});

describe('admin listing deletion', () => {
  it('lets only admins delete a listing and removes its photos, enquiries and saves', async () => {
    addProperty('gone');
    addImage('gone-img', 'gone', 'PUBLISHED');
    sqlite.prepare("INSERT INTO property_image_data(image_id,data,created_at) VALUES('gone-img',X'FFD8FFD9',?)").run(stamp());
    sqlite.prepare("INSERT INTO enquiries(id,property_id,customer_uid,owner_uid,message,status,created_at,updated_at) VALUES('enq-gone','gone','customer','owner','Is this still available please?','OPEN',?,?)").run(stamp(), stamp());
    await request('/v1/favourites/gone', 'customer', 'POST');
    expect((await request('/v1/manage/listings/gone', 'owner', 'DELETE')).status).toBe(403);
    expect((await request('/v1/manage/listings/gone', 'customer', 'DELETE')).status).toBe(403);
    expect((await request('/v1/manage/listings/gone', 'admin', 'DELETE')).status).toBe(200);
    for (const [table, column] of [['properties', 'id'], ['property_images', 'property_id'], ['enquiries', 'property_id'], ['favourites', 'property_id']]) {
      expect(sqlite.prepare(`SELECT COUNT(*) total FROM ${table} WHERE ${column}='gone'`).get()?.total).toBe(0);
    }
    expect(sqlite.prepare("SELECT COUNT(*) total FROM property_image_data WHERE image_id='gone-img'").get()?.total).toBe(0);
    const audit = sqlite.prepare("SELECT details_json FROM audit_logs WHERE action='LISTING_DELETED' AND target_id='gone'").get() as any;
    expect(JSON.parse(audit.details_json)).toMatchObject({ title: 'Property gone', photos: 1 });
    expect((await request('/v1/properties/slug-gone')).status).toBe(404);
    expect((await request('/v1/manage/listings/gone', 'admin', 'DELETE')).status).toBe(404);
  });
});

describe('active plan details and repeat purchases', () => {
  beforeEach(() => {
    const later = new Date(Date.now() + 7 * 86_400_000).toISOString();
    sqlite.prepare("INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,razorpay_payment_id,amount_minor,currency,status,receipt,created_at,updated_at) VALUES('pay-s','customer','silver','order_s','pay_rzp_s',9900,'INR','CAPTURED','rs',?,?)").run(stamp(), stamp());
    sqlite.prepare("INSERT INTO subscriptions(id,user_uid,plan_id,payment_id,allowance_total,starts_at,expires_at,status,created_at,updated_at) VALUES('sub-s','customer','silver','pay-s',1,?,?,'ACTIVE',?,?)").run(stamp(), later, stamp(), stamp());
  });

  it('does not restore legacy unlimited access under the property credit model',async()=>{
    const access=(await (await request('/v1/me/access','customer')).json() as any).data;
    expect(access).toMatchObject({creditModel:'PROPERTY_CREDITS',availableCredits:4});expect(access.hasUnlimitedAccess).toBeUndefined();
    addProperty('paid');expect((await (await request('/v1/properties/slug-paid','customer')).json() as any).data.unlocked).toBe(false);
  });

  it('lists only the caller’s own purchases with payment details', async () => {
    const mine = await (await request('/v1/me/subscriptions', 'customer')).json() as any;
    expect(mine.data).toHaveLength(1);
    expect(mine.data[0]).toMatchObject({ planName: 'Silver', status: 'ACTIVE', amountMinor: 9900, paymentId: 'pay_rzp_s', audience: 'CUSTOMER' });
    expect(((await (await request('/v1/me/subscriptions', 'owner')).json()) as any).data).toHaveLength(0);
    expect((await request('/v1/me/subscriptions')).status).toBe(401);
  });

  it('disables new orders and advertises checkout as unavailable even with legacy keys configured', async () => {
    env.RAZORPAY_KEY_ID = 'rzp_test_unit';
    env.RAZORPAY_KEY_SECRET = 'unit_secret';
    const provider = vi.spyOn(globalThis, 'fetch');
    for (const flag of [undefined, 'false']) {
      env.PAYMENT_CHECKOUT_ENABLED = flag;
      const config = await (await request('/v1/config')).json() as any;
      expect(config.data.paymentsEnabled).toBe(false);
      const res = await request('/v1/payments/order', 'customer', 'POST', { planId: 'gold' });
      expect(res.status).toBe(503);
      expect(((await res.json()) as any).error.code).toBe('PAYMENTS_UNAVAILABLE');
    }
    expect(provider).not.toHaveBeenCalled();
    provider.mockRestore();
    env.PAYMENT_CHECKOUT_ENABLED = 'true';
    expect(((await (await request('/v1/config')).json()) as any).data.paymentsEnabled).toBe(true);
  });

  it('rejects retired plans rather than granting unlimited access',async()=>{
    env.PAYMENT_CHECKOUT_ENABLED='true';env.RAZORPAY_KEY_ID='rzp_test_unit';env.RAZORPAY_KEY_SECRET='unit_secret';
    expect((await request('/v1/payments/order','customer','POST',{planId:'gold'})).status).toBe(404);
  });

  it('keeps Cashfree onboarding closed even if the checkout flag and legacy keys are enabled',async()=>{
    env.PAYMENT_CHECKOUT_ENABLED='true';env.RAZORPAY_KEY_ID='rzp_test_fixture';env.RAZORPAY_KEY_SECRET='fixture_secret';
    const provider=vi.spyOn(globalThis,'fetch');
    try{
      const before=sqlite.prepare('SELECT COUNT(*) n FROM payments').get()?.n;
      for(const selection of ['CASHFREE','UNKNOWN']){
        env.PAYMENT_PROVIDER=selection;
        const config=(await (await request('/v1/config')).json() as any).data;
        expect(config.paymentProvider).toBe(selection);expect(config.paymentsEnabled).toBe(false);
        const response=await request('/v1/payments/order','customer','POST',{planId:'contact-1'});
        expect(response.status).toBe(503);expect((await response.json() as any).error.code).toBe('PAYMENTS_UNAVAILABLE');
      }
      expect(sqlite.prepare('SELECT COUNT(*) n FROM payments').get()?.n).toBe(before);
      expect(provider).not.toHaveBeenCalled();
    }finally{provider.mockRestore();}
  });
});

describe('house facing and open sides', () => {
  const house = { title: 'Independent house near bus stand', description: 'A detailed and accurate property description.', purpose: 'SALE', propertyType: 'House', priceMinor: 45_00_000_00, bedrooms: 2, bathrooms: 2, areaSqft: 1200, locality: 'Gingee Road', address: '12 Private Street', submit: false };
  const land = { ...house, propertyType: 'Plot', landType: 'RESIDENTIAL', roadAccess: 'PUBLIC_ROAD', bedrooms: null, bathrooms: null };

  it('stores facing and open sides for houses (sale and rent) in a fixed order and returns the count', async () => {
    for (const purpose of ['SALE', 'RENT']) {
      const res = await request('/v1/owner/properties', 'owner', 'POST', { ...house, purpose, facing: 'EAST', openSides: ['LEFT', 'FRONT'] });
      expect(res.status).toBe(201);
      const id = ((await res.json()) as any).data.id;
      expect(sqlite.prepare('SELECT facing,open_sides FROM properties WHERE id=?').get(id)).toMatchObject({ facing: 'EAST', open_sides: 'FRONT,LEFT' });
      const detail = await (await request(`/v1/workspace/listings/${id}`, 'owner')).json() as any;
      expect(detail.data).toMatchObject({ facing: 'EAST', open_sides: ['FRONT', 'LEFT'] });
    }
  });

  it('exposes facing and open sides on public listings, with null/empty for unspecified', async () => {
    addProperty('old');
    sqlite.prepare("UPDATE properties SET facing='NORTH', open_sides='FRONT,BACK,RIGHT' WHERE id='old'").run();
    addProperty('plain');
    const items = ((await (await request('/v1/properties?limit=24')).json()) as any).data.items;
    expect(items.find((p: any) => p.id === 'old')).toMatchObject({ facing: 'NORTH', openSides: ['FRONT', 'BACK', 'RIGHT'], openSidesCount: 3 });
    expect(items.find((p: any) => p.id === 'plain')).toMatchObject({ facing: null, openSides: [], openSidesCount: 0 });
    const detail = ((await (await request('/v1/properties/slug-old')).json()) as any).data;
    expect(detail).toMatchObject({ facing: 'NORTH', openSidesCount: 3 });
  });

  it('updates and clears the values on edit; existing listings without values are unaffected', async () => {
    const id = ((await (await request('/v1/owner/properties', 'owner', 'POST', { ...house, facing: 'SOUTH', openSides: ['BACK'] })).json()) as any).data.id;
    expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', { ...house, facing: 'WEST', openSides: ['RIGHT', 'FRONT', 'BACK', 'LEFT'] })).status).toBe(200);
    expect(sqlite.prepare('SELECT facing,open_sides FROM properties WHERE id=?').get(id)).toMatchObject({ facing: 'WEST', open_sides: 'FRONT,BACK,LEFT,RIGHT' });
    expect((await request(`/v1/owner/properties/${id}`, 'owner', 'PUT', house)).status).toBe(200);
    expect(sqlite.prepare('SELECT facing,open_sides FROM properties WHERE id=?').get(id)).toMatchObject({ facing: null, open_sides: null });
    const legacy = ((await (await request('/v1/owner/properties', 'owner', 'POST', house)).json()) as any).data.id;
    expect(sqlite.prepare('SELECT facing,open_sides FROM properties WHERE id=?').get(legacy)).toMatchObject({ facing: null, open_sides: null });
  });

  it('rejects invalid values and house-only fields on land', async () => {
    for (const bad of [{ facing: 'NORTH-EAST' }, { facing: 'east' }, { openSides: ['TOP'] }, { openSides: ['FRONT', 'FRONT'] }, { openSides: ['FRONT', 'BACK', 'LEFT', 'RIGHT', 'FRONT'] }, { openSides: 'FRONT' }]) {
      expect(`${JSON.stringify(bad)} ${(await request('/v1/owner/properties', 'owner', 'POST', { ...house, ...bad })).status}`).toBe(`${JSON.stringify(bad)} 400`);
    }
    expect((await request('/v1/owner/properties', 'owner', 'POST', { ...land, facing: 'EAST' })).status).toBe(400);
    expect((await request('/v1/owner/properties', 'owner', 'POST', { ...land, openSides: ['FRONT'] })).status).toBe(400);
    const plot = await request('/v1/owner/properties', 'owner', 'POST', { ...land, openSides: [] });
    expect(plot.status).toBe(201);
    expect(sqlite.prepare('SELECT facing,open_sides FROM properties WHERE id=?').get(((await plot.json()) as any).data.id)).toMatchObject({ facing: null, open_sides: null });
  });

  it('enforces the allowed values in the database itself', () => {
    addProperty('db');
    expect(() => sqlite.prepare("UPDATE properties SET facing='UP' WHERE id='db'").run()).toThrow();
    expect(() => sqlite.prepare("UPDATE properties SET open_sides='FRONT;DROP' WHERE id='db'").run()).toThrow();
  });
});

describe('rental terms, amenities, nearby places and compare', () => {
  const rentHouse = { title: 'Independent house near bus stand', description: 'A detailed and accurate property description.', purpose: 'RENT', propertyType: 'House', priceMinor: 9_000_00, bedrooms: 2, bathrooms: 2, areaSqft: 1000, locality: 'Salamedu', address: '12 Private Street', submit: false };
  const extras = {
    availableFrom: '2026-11-01', depositMinor: 50_000_00, tenantPreference: 'FAMILY', petsAllowed: false,
    propertyAge: '1_5', floorNumber: 1, parking: 'CAR_BIKE', amenities: ['POWER_BACKUP', 'CCTV'],
    nearby: { HOSPITAL: 2, BUS_STOP: 0.45 },
  };
  const columns = 'SELECT available_from,deposit_minor,tenant_preference,pets_allowed,property_age,floor_number,parking,amenities,nearby FROM properties WHERE id=?';

  it('stores every detail for a house for rent, in a fixed order, and returns it on the listing', async () => {
    const res = await request('/v1/owner/properties', 'owner', 'POST', { ...rentHouse, ...extras });
    expect(res.status).toBe(201);
    const id = ((await res.json()) as any).data.id;
    expect(sqlite.prepare(columns).get(id)).toMatchObject({ available_from: '2026-11-01', deposit_minor: 50_000_00, tenant_preference: 'FAMILY', pets_allowed: 0, property_age: '1_5', floor_number: 1, parking: 'CAR_BIKE', amenities: 'CCTV,POWER_BACKUP', nearby: '{"BUS_STOP":0.5,"HOSPITAL":2}' });
    const detail = ((await (await request(`/v1/workspace/listings/${id}`, 'owner')).json()) as any).data;
    expect(detail).toMatchObject({ amenities: ['CCTV', 'POWER_BACKUP'], nearby: { BUS_STOP: 0.5, HOSPITAL: 2 } });
  });

  it('keeps only the details that apply: no rental terms for sale, only nearby places for land', async () => {
    const sale = ((await (await request('/v1/owner/properties', 'owner', 'POST', { ...rentHouse, purpose: 'SALE', ...extras })).json()) as any).data.id;
    expect(sqlite.prepare(columns).get(sale)).toMatchObject({ available_from: null, deposit_minor: null, tenant_preference: null, pets_allowed: null, property_age: '1_5', parking: 'CAR_BIKE', amenities: 'CCTV,POWER_BACKUP' });
    const land = ((await (await request('/v1/owner/properties', 'owner', 'POST', { ...rentHouse, ...extras, purpose: 'SALE', propertyType: 'Plot', landType: 'RESIDENTIAL', roadAccess: 'PUBLIC_ROAD', bedrooms: null, bathrooms: null })).json()) as any).data.id;
    expect(sqlite.prepare(columns).get(land)).toMatchObject({ available_from: null, deposit_minor: null, property_age: null, floor_number: null, parking: null, amenities: null, nearby: '{"BUS_STOP":0.5,"HOSPITAL":2}' });
    expect((await request(`/v1/owner/properties/${sale}`, 'owner', 'PUT', { ...rentHouse, purpose: 'SALE' })).status).toBe(200);
    expect(sqlite.prepare(columns).get(sale)).toMatchObject({ property_age: null, parking: null, amenities: null, nearby: null });
  });

  it('rejects invalid values', async () => {
    for (const bad of [{ availableFrom: '2026-02-30' }, { availableFrom: '01/11/2026' }, { depositMinor: -1 }, { tenantPreference: 'STUDENTS' }, { petsAllowed: 'yes' }, { propertyAge: '20' }, { floorNumber: 51 }, { parking: 'CAR' }, { amenities: ['POOL'] }, { amenities: ['LIFT', 'LIFT'] }, { nearby: { AIRPORT: 3 } }, { nearby: { HOSPITAL: 101 } }, { nearby: { HOSPITAL: -1 } }]) {
      expect(`${JSON.stringify(bad)} ${(await request('/v1/owner/properties', 'owner', 'POST', { ...rentHouse, ...bad })).status}`).toBe(`${JSON.stringify(bad)} 400`);
    }
  });

  it('enforces the allowed values in the database itself', () => {
    addProperty('dbx');
    for (const sql of ["available_from='soon'", "tenant_preference='ALL'", 'pets_allowed=2', "property_age='OLD'", 'floor_number=99', "parking='TRUCK'", "amenities='LIFT;DROP'", "nearby='not json'"]) {
      expect(() => sqlite.prepare(`UPDATE properties SET ${sql} WHERE id='dbx'`).run(), sql).toThrow();
    }
  });

  it('filters search results by the new details', async () => {
    addProperty('fam', { purpose: 'RENT' });
    sqlite.prepare("UPDATE properties SET furnishing='Semi-furnished',tenant_preference='FAMILY',pets_allowed=1,parking='CAR_BIKE',amenities='LIFT,CCTV',deposit_minor=4000000,available_from='2026-11-01' WHERE id='fam'").run();
    addProperty('any', { purpose: 'RENT' });
    sqlite.prepare("UPDATE properties SET furnishing='Unfurnished',tenant_preference='ANYONE',pets_allowed=0,parking='BIKE',amenities='CCTV',deposit_minor=9000000,available_from='2026-12-15' WHERE id='any'").run();
    addProperty('blank', { purpose: 'RENT' });
    const ids = async (query: string) => ((await (await request(`/v1/properties?purpose=RENT&limit=24&${query}`)).json()) as any).data.items.map((p: any) => p.id).sort();
    expect(await ids('')).toEqual(['any', 'blank', 'fam']);
    expect(await ids('furnishing=Semi-furnished')).toEqual(['fam']);
    expect(await ids('tenant=FAMILY')).toEqual(['any', 'fam']);
    expect(await ids('tenant=BACHELORS')).toEqual(['any']);
    expect(await ids('pets=true')).toEqual(['fam']);
    expect(await ids('parking=BIKE')).toEqual(['any', 'fam']);
    expect(await ids('parking=CAR')).toEqual(['fam']);
    expect(await ids('amenities=CCTV')).toEqual(['any', 'fam']);
    expect(await ids('amenities=LIFT,CCTV')).toEqual(['fam']);
    expect(await ids('maxDeposit=50000')).toEqual(['fam']);
    expect(await ids('availableBy=2026-11-30')).toEqual(['fam']);
    expect(await ids("amenities=LIFT'--&furnishing=x")).toEqual(['any', 'blank', 'fam']);
    const item = ((await (await request('/v1/properties?purpose=RENT&pets=true')).json()) as any).data.items[0];
    expect(item).toMatchObject({ depositMinor: 4000000, tenantPreference: 'FAMILY', petsAllowed: true, parking: 'CAR_BIKE', amenities: ['LIFT', 'CCTV'], availableFrom: '2026-11-01' });
  });

  it('compares up to four published properties in the order asked, without private details', async () => {
    for (const id of ['c1', 'c2', 'c3', 'c4', 'c5']) addProperty(id);
    addProperty('draft', { state: 'DRAFT' });
    const res = await request('/v1/properties/compare?ids=c3,c1,draft,missing,c1,c2,c4,c5');
    expect(res.status).toBe(200);
    const items = ((await res.json()) as any).data.items;
    // Only the first four ids are read; drafts and unknown ids are skipped.
    expect(items.map((p: any) => p.id)).toEqual(['c3', 'c1']);
    const capped = ((await (await request('/v1/properties/compare?ids=c5,c4,c3,c2,c1')).json()) as any).data.items;
    expect(capped.map((p: any) => p.id)).toEqual(['c5', 'c4', 'c3', 'c2']);
    expect(items[0]).toMatchObject({ locked: false, description: '', descriptionLocked:true, amenities: [], nearby: {} });
    expect(JSON.stringify(items)).not.toMatch(/Private address|owner_phone|ownerPhone/);
    expect(((await (await request('/v1/properties/compare')).json()) as any).data.items).toEqual([]);
    expect(((await (await request("/v1/properties/compare?ids=c1'%20OR%201=1")).json()) as any).data.items).toEqual([]);
  });

  it('returns saved properties with their details and cover photo', async () => {
    addProperty('fav', { purpose: 'RENT' });
    sqlite.prepare("UPDATE properties SET deposit_minor=1000000 WHERE id='fav'").run();
    addImage('fav-img', 'fav', 'PUBLISHED');
    await request('/v1/favourites/fav', 'customer', 'POST');
    const saved = ((await (await request('/v1/favourites', 'customer')).json()) as any).data;
    expect(saved[0]).toMatchObject({ id: 'fav', depositMinor: 1000000, isFavourite: true });
    expect(saved[0].imageUrls).toHaveLength(1);
  });
});


describe('admin property access locks',()=>{
 const unlock=(id='a',uid='customer')=>request(`/v1/properties/${id}/unlock`,uid,'POST');
 const lock=(id='a',version=1,actor='admin',uid='customer')=>request(`/v1/manage/users/${uid}/unlocks/${id}/lock`,actor,'POST',{version});
 const data=async(path:string,uid='customer')=>(await (await request(path,uid)).json() as any).data;
 const balance=async()=> (await data('/v1/me/access')).availableCredits;
 it('restricts admin operations and lists every user/property pair with pagination and filters',async()=>{
  addProperty('a');addProperty('b');await unlock();await unlock('b');await unlock('a','owner');
  expect((await request('/v1/manage/unlocks')).status).toBe(401);
  expect((await request('/v1/manage/unlocks','customer')).status).toBe(403);
  expect((await lock('a',1,'customer')).status).toBe(403);expect((await lock('a',1,'')).status).toBe(401);
  expect((await lock('missing')).status).toBe(404);expect((await lock('a',0)).status).toBe(400);
  const list=await data('/v1/manage/unlocks?limit=1&page=1','admin');expect(list.total).toBe(2);expect(list.items).toHaveLength(1);
  expect(list.items[0]).toMatchObject({user_email:'customer@example.com',user_name:'customer',unlock_version:1});expect(list.items[0].unlocked_at).toBeTruthy();expect(list.items[0].title).toContain('Property');
  expect((await data('/v1/manage/unlocks?search=Property%20b','admin')).items).toHaveLength(1);
  await lock();expect((await data('/v1/manage/unlocks?status=LOCKED','admin')).items).toHaveLength(1);expect((await data('/v1/manage/unlocks?status=UNLOCKED','admin')).items).toHaveLength(1);
  expect((await request('/v1/manage/unlocks?status=BAD','admin')).status).toBe(400);
 });
 it('separates unlocks on listings the owner removed, and reports the listing state',async()=>{
  addProperty('a');addProperty('b');await unlock();await unlock('b');
  expect((await request('/v1/owner/properties/b/archive','owner','POST',{})).status).toBe(200);
  const removed=await data('/v1/manage/unlocks?status=REMOVED','admin');
  expect(removed.items.map((i:any)=>[i.property_id,i.property_state])).toEqual([['b','ARCHIVED']]);
  expect((await data('/v1/manage/unlocks?status=UNLOCKED','admin')).items.map((i:any)=>i.property_id)).toEqual(['a']);
  expect((await data('/v1/manage/unlocks','admin')).total).toBe(2);
 });
 it('locks only the selected pair without refund, keeps its cover and blocks additional photos and contacts',async()=>{
  addProperty('a');addProperty('b');addImage('cover','a','PUBLISHED');addImage('extra','a','PUBLISHED',1);sqlite.prepare('INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)').run('cover',new Uint8Array(readFileSync(new URL('./fixtures/photo-800x600.jpg',import.meta.url))),stamp());
  await unlock();await unlock('b');await unlock('a','admin');expect(await balance()).toBe(2);
  expect((await lock()).status).toBe(200);expect((await (await lock()).json() as any).data).toMatchObject({duplicate:true,creditsRefunded:0});expect(await balance()).toBe(2);
  const a=await data('/v1/properties/slug-a');expect(a).toMatchObject({unlocked:false,adminLocked:true});expect(a.ownerPhone).toBeUndefined();expect(a.photos[0]).toMatchObject({id:'cover',locked:false});expect(a.photos[1]).toMatchObject({id:'extra',locked:true,url:null});
  expect((await request('/v1/images/d1/cover','customer')).status).toBe(200);expect((await request('/v1/images/d1/extra','customer')).status).toBe(403);
  expect((await request('/v1/properties/a/enquiries','customer','POST',{message:'Cannot contact locked owner.'})).status).toBe(403);
  expect((await data('/v1/properties/slug-b')).unlocked).toBe(true);expect((await data('/v1/properties/slug-a','admin')).unlocked).toBe(true);
  expect((await data('/v1/workspace/unlocked')).map((p:any)=>p.id)).toEqual(['b']);expect((await data('/v1/me/access')).unlockedProperties).toBe(1);
  expect(sqlite.prepare('SELECT SUM(amount) n FROM property_credit_spends').get()?.n).toBe(2);
  expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='PROPERTY_LOCKED_FOR_USER'").get()?.n).toBe(1);
  expect(sqlite.prepare('SELECT locked_at FROM property_unlock_events WHERE property_id=?').get('a')?.locked_at).toBeTruthy();
 });
 it('charges once per explicit re-unlock, preserves history and rejects stale admin locks',async()=>{
  addProperty('a');await unlock();await lock();
  const results=await Promise.all([unlock(),unlock(),unlock()]);expect(results.every(r=>r.status===200)).toBe(true);
  const charged=await Promise.all(results.map(async r=>(await r.json() as any).data.creditsCharged));expect(charged.reduce((a,b)=>a+b,0)).toBe(1);expect(await balance()).toBe(2);
  expect((await lock('a',1)).status).toBe(409);expect((await data('/v1/properties/slug-a')).unlocked).toBe(true);
  await lock('a',2);expect((await unlock()).status).toBe(200);expect(await balance()).toBe(1);
  expect(sqlite.prepare('SELECT credits_spent,unlock_version FROM property_unlocks').get()).toMatchObject({credits_spent:3,unlock_version:3});expect(sqlite.prepare('SELECT COUNT(*) n FROM property_unlock_events').get()?.n).toBe(3);expect(sqlite.prepare('SELECT SUM(amount) n FROM property_reunlock_spends').get()?.n).toBe(2);
  await lock('a',3);sqlite.prepare("UPDATE properties SET credit_cost=2 WHERE id='a'").run();expect((await unlock()).status).toBe(409);expect(await balance()).toBe(1);expect((await data('/v1/properties/slug-a')).adminLocked).toBe(true);
 });
 it('uses current property cost and allocates re-unlock spending across paid and starter lots',async()=>{
  addProperty('a');await unlock();await lock();
  sqlite.prepare("INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('paid','customer','PURCHASE',1,1,?,?)").run(new Date(Date.now()+86400000).toISOString(),stamp());
  sqlite.prepare("UPDATE properties SET credit_cost=3 WHERE id='a'").run();expect((await (await unlock()).json() as any).data.creditsCharged).toBe(3);expect(await balance()).toBe(1);
  expect(sqlite.prepare("SELECT remaining FROM credit_lots WHERE id='paid'").get()?.remaining).toBe(0);expect(sqlite.prepare('SELECT COUNT(*) n FROM property_reunlock_spends').get()?.n).toBe(2);
 });
 it('preserves FREE labels while requiring explicit free re-unlock after an admin lock',async()=>{
  addProperty('a');sqlite.prepare("UPDATE properties SET free_preview=1 WHERE id='a'").run();addImage('free-photo','a','PUBLISHED');sqlite.prepare('INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)').run('free-photo',new Uint8Array(readFileSync(new URL('./fixtures/photo-800x600.jpg',import.meta.url))),stamp());
  await unlock();await lock();expect((await data('/v1/properties/slug-a'))).toMatchObject({isFree:true,creditCost:0,unlocked:false,adminLocked:true});expect((await request('/v1/images/d1/free-photo','customer')).status).toBe(200);
  expect((await (await unlock()).json() as any).data).toMatchObject({creditsCharged:0,unlocked:true});expect(await balance()).toBe(4);expect((await request('/v1/images/d1/free-photo','customer')).status).toBe(200);
 });
});


describe('cover visibility, admin restoration and user unlocked properties',()=>{
 const body=async(path:string,uid='customer')=>(await (await request(path,uid)).json() as any).data;
 const unlock=(id:string)=>request(`/v1/properties/${id}/unlock`,'customer','POST');
 const change=(action:string,version=1,actor='admin')=>request(`/v1/manage/users/customer/unlocks/a/${action}`,actor,'POST',{version});
 it('always serves the first published image, while re-locking every additional image across browsing APIs',async()=>{
  addProperty('a');addImage('staged','a','STAGED');
  for(const [id,order] of [['cover',1],['extra',2]] as const){addImage(id,'a','PUBLISHED',order);sqlite.prepare('INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)').run(id,new Uint8Array(readFileSync(new URL('./fixtures/photo-800x600.jpg',import.meta.url))),stamp());}
  sqlite.exec("UPDATE property_images SET free_visible=CASE WHEN id='cover' THEN 0 ELSE 1 END;UPDATE settings SET value_json='false' WHERE key='public_cover_photo';UPDATE settings SET value_json='0' WHERE key='free_photo_count';");
  for(const uid of ['', 'customer'])expect((await request('/v1/images/d1/cover',uid)).status).toBe(200);
  await unlock('a');await change('lock');await request('/v1/favourites/a','customer','POST');
  const detail=await body('/v1/properties/slug-a');expect(detail.imageUrls).toEqual(['https://test.local/v1/images/d1/cover']);expect(detail.photos[1]).toMatchObject({locked:true,url:null});
  expect((await request('/v1/images/d1/cover','customer')).status).toBe(200);expect((await request('/v1/images/d1/extra','customer')).status).toBe(403);
  for(const path of ['/v1/properties','/v1/properties/compare?ids=a','/v1/favourites']){const data=await body(path);const row=(Array.isArray(data)?data:data.items)[0];expect(row.photos[0]).toMatchObject({id:'cover',locked:false});expect(row.photos[1].locked).toBe(true);}
 });
 it('restores access with no charge or refund, audits once and rejects stale versions',async()=>{
  addProperty('a');expect((await change('restore')).status).toBe(404);await unlock('a');await change('lock');
  sqlite.exec("UPDATE credit_lots SET remaining=0 WHERE user_uid='customer'");
  expect((await change('restore',1,'')).status).toBe(401);expect((await change('restore',1,'customer')).status).toBe(403);expect((await change('restore',0)).status).toBe(400);
  const before=sqlite.prepare('SELECT SUM(amount) n FROM property_credit_spends').get()?.n;
  for(let i=0;i<2;i++){const r=await change('restore');expect(r.status).toBe(200);expect((await r.json() as any).data).toMatchObject({unlocked:true,creditsCharged:0,creditsRefunded:0,duplicate:i>0});}
  expect((await body('/v1/me/access')).availableCredits).toBe(0);expect((await body('/v1/properties/slug-a')).ownerPhone).toBe('9994115566');
  expect(sqlite.prepare('SELECT SUM(amount) n FROM property_credit_spends').get()?.n).toBe(before);expect(sqlite.prepare('SELECT credits_spent,unlock_version FROM property_unlocks').get()).toMatchObject({credits_spent:1,unlock_version:2});
  expect(sqlite.prepare('SELECT credits_spent FROM property_unlock_events WHERE unlock_version=2').get()?.credits_spent).toBe(0);
  expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='PROPERTY_ACCESS_RESTORED' AND actor_uid='admin'").get()?.n).toBe(1);
  expect((await change('lock',1)).status).toBe(409);await change('lock',2);expect((await change('restore',1)).status).toBe(409);expect((await body('/v1/properties/slug-a')).adminLocked).toBe(true);
  expect((await change('restore',2)).status).toBe(200);expect((await body('/v1/properties/slug-a')).unlocked).toBe(true);
 });
 it('lists only this user?s active unlocked published properties, with pagination and no private data',async()=>{
  expect((await request('/v1/me/unlocked-properties')).status).toBe(401);
  sqlite.exec("UPDATE credit_lots SET total=20,remaining=20 WHERE user_uid='customer'");
  for(let i=0;i<14;i++){addProperty(`p${i}`);await unlock(`p${i}`);}
  addProperty('a');await unlock('a');await change('lock');addProperty('not-unlocked');
  let page=await body('/v1/me/unlocked-properties?page=1');expect(page.total).toBe(14);expect(page.items).toHaveLength(12);expect(page.items.every((p:any)=>p.unlocked&&p.unlockedAt)).toBe(true);expect(JSON.stringify(page)).not.toMatch(/Private address|private_address|owner_phone|ownerPhone/);
  expect((await body('/v1/me/unlocked-properties?page=2')).items).toHaveLength(2);expect((await body('/v1/me/unlocked-properties','owner')).total).toBe(0);
  await change('restore');expect((await body('/v1/me/unlocked-properties')).total).toBe(15);
  sqlite.exec("UPDATE properties SET state='ARCHIVED' WHERE id='a'");expect((await body('/v1/me/unlocked-properties')).total).toBe(14);
 });
});


describe('property description access',()=>{
 const data=async(path:string,uid='')=>(await (await request(path,uid)).json() as any).data;
 it('withholds paid descriptions from detail, search, comparison and saved results until unlocked',async()=>{
  addProperty('a');addProperty('b');await request('/v1/favourites/a','customer','POST');
  for(const uid of ['', 'customer']){
   expect(await data('/v1/properties/slug-a',uid)).toMatchObject({description:'',descriptionLocked:true,unlocked:false,priceMinor:500000000});
   for(const path of ['/v1/properties','/v1/properties/compare?ids=a,b']){const result=await data(path,uid);expect(result.items.every((p:any)=>p.description===''&&p.descriptionLocked)).toBe(true);expect(JSON.stringify(result)).not.toContain('A detailed description');}
  }
  expect((await data('/v1/favourites','customer'))[0]).toMatchObject({description:'',descriptionLocked:true});
  await request('/v1/properties/a/unlock','customer','POST');
  expect(await data('/v1/properties/slug-a','customer')).toMatchObject({description:'A detailed description of this property.',descriptionLocked:false});
  expect(await data('/v1/properties/slug-b','customer')).toMatchObject({description:'',descriptionLocked:true});
  expect((await data('/v1/favourites','customer'))[0].description).toBe('A detailed description of this property.');
  expect((await data('/v1/me/unlocked-properties','customer')).items[0].descriptionLocked).toBe(false);
 });
 it('keeps FREE, owner and administrator descriptions available, and revokes/restores paid descriptions with access',async()=>{
  addProperty('a');addProperty('free');sqlite.exec("UPDATE properties SET free_preview=1 WHERE id='free'");
  expect((await data('/v1/properties/slug-free')).description).toBe('A detailed description of this property.');
  for(const uid of ['owner','admin'])expect((await data('/v1/properties/slug-a',uid)).descriptionLocked).toBe(false);
  await request('/v1/properties/a/unlock','customer','POST');
  await request('/v1/manage/users/customer/unlocks/a/lock','admin','POST',{version:1});
  expect(await data('/v1/properties/slug-a','customer')).toMatchObject({description:'',descriptionLocked:true});
  await request('/v1/manage/users/customer/unlocks/a/restore','admin','POST',{version:1});
  expect((await data('/v1/properties/slug-a','customer')).description).toBe('A detailed description of this property.');
  expect((await data('/v1/me/access','customer')).availableCredits).toBe(3);
 });
});


describe('synchronized Firebase and Vilha account deletion',()=>{
 const remove=(uid='customer',actor='admin',body:unknown={confirmUid:uid})=>request(`/v1/manage/users/${uid}`,actor,'DELETE',body);
 it('requires admin and a specific confirmation, and protects administrators and self',async()=>{
  expect((await remove('customer','')).status).toBe(401);expect((await remove('customer','customer')).status).toBe(403);
  expect((await remove('missing')).status).toBe(404);expect((await remove('admin')).status).toBe(409);expect((await remove('customer','admin',{})).status).toBe(400);
  sqlite.prepare("INSERT INTO users(firebase_uid,email,display_name,role,status,created_at,updated_at) VALUES('admin2','admin2@example.com','Admin 2','ADMIN','ACTIVE',?,?)").run(stamp(),stamp());expect((await remove('admin2')).status).toBe(409);
  expect(firebaseDeletion.remove).not.toHaveBeenCalled();expect(sqlite.prepare('SELECT COUNT(*) n FROM account_deletions').get()?.n).toBe(0);
 });
 it('makes no account changes when Firebase credentials are unavailable',async()=>{
  firebaseDeletion.configured=false;expect((await remove()).status).toBe(503);expect(firebaseDeletion.remove).not.toHaveBeenCalled();expect(sqlite.prepare("SELECT status,email FROM users WHERE firebase_uid='customer'").get()).toMatchObject({status:'ACTIVE',email:'customer@example.com'});expect(sqlite.prepare('SELECT COUNT(*) n FROM account_deletions').get()?.n).toBe(0);
 });
 it('deletes Firebase first, anonymizes the profile, archives owned listings, revokes credits and preserves history',async()=>{
  addProperty('owned');addProperty('other');sqlite.exec("UPDATE properties SET owner_uid='customer' WHERE id='owned'");
  await request('/v1/properties/other/unlock','customer','POST');await request('/v1/favourites/other','customer','POST');
  firebaseDeletion.remove.mockImplementationOnce(async(_env:any,uid:string)=>{expect(uid).toBe('customer');expect(sqlite.prepare("SELECT state FROM account_deletions WHERE user_uid='customer'").get()?.state).toBe('PENDING');expect(sqlite.prepare("SELECT email,status FROM users WHERE firebase_uid='customer'").get()).toMatchObject({email:'customer@example.com',status:'BLOCKED'});});
  const response=await remove();expect(response.status).toBe(200);expect((await response.json() as any).data).toMatchObject({deleted:true,firebaseDeleted:true,historyRetained:true});
  expect(firebaseDeletion.remove).toHaveBeenCalledTimes(1);expect(sqlite.prepare("SELECT display_name,phone,status FROM users WHERE firebase_uid='customer'").get()).toMatchObject({display_name:'Deleted user',phone:null,status:'BLOCKED'});
  expect(sqlite.prepare("SELECT email FROM users WHERE firebase_uid='customer'").get()?.email).toMatch(/^deleted-[a-f0-9]{64}@deleted.vilha.invalid$/);
  expect(sqlite.prepare("SELECT state FROM properties WHERE id='owned'").get()?.state).toBe('ARCHIVED');expect(sqlite.prepare("SELECT state FROM properties WHERE id='other'").get()?.state).toBe('APPROVED');
  expect(sqlite.prepare("SELECT remaining,revoked_at FROM credit_lots WHERE user_uid='customer'").get()).toMatchObject({remaining:3,revoked_at:expect.any(String)});
  expect(sqlite.prepare('SELECT COUNT(*) n FROM property_unlocks').get()?.n).toBe(1);expect(sqlite.prepare('SELECT COUNT(*) n FROM property_credit_spends').get()?.n).toBe(1);expect(sqlite.prepare('SELECT COUNT(*) n FROM favourites').get()?.n).toBe(0);
  const people=(await (await request('/v1/manage/users','admin')).json() as any).data.items;expect(people.some((p:any)=>p.firebase_uid==='customer')).toBe(false);expect(people.some((p:any)=>p.firebase_uid==='owner')).toBe(true);
  expect((await request('/v1/me','customer')).status).toBe(401);expect((await request('/v1/admin/users/customer/unblock','admin','POST')).status).toBe(409);expect((await request('/v1/manage/users/customer/credits','admin','POST',{operationId:crypto.randomUUID(),action:'ADD',amount:4})).status).toBe(409);
  expect((await remove()).status).toBe(200);expect(firebaseDeletion.remove).toHaveBeenCalledTimes(1);expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='USER_DELETED'").get()?.n).toBe(1);
  expect((await request('/v1/manage/listings/owned','admin','PATCH',{action:'restore'})).status).toBe(409);expect(()=>sqlite.exec("UPDATE properties SET state='APPROVED' WHERE id='owned'")).toThrow('ACCOUNT_DELETED');
  expect(()=>sqlite.exec("UPDATE users SET display_name='Old profile',phone='1234567890' WHERE firebase_uid='customer'")).toThrow('ACCOUNT_DELETED');
  sqlite.prepare("INSERT INTO credit_lots(id,user_uid,source,total,remaining,expires_at,created_at) VALUES('late-payment','customer','PURCHASE',2,2,?,?)").run(new Date(Date.now()+86400000).toISOString(),stamp());expect(sqlite.prepare("SELECT revoked_at FROM credit_lots WHERE id='late-payment'").get()?.revoked_at).toBeTruthy();
 });
 it('retains a blocked retryable record when Firebase fails, then completes once on retry',async()=>{
  firebaseDeletion.remove.mockRejectedValueOnce(new Error('upstream failed'));expect((await remove()).status).toBe(502);
  expect(sqlite.prepare("SELECT email,status FROM users WHERE firebase_uid='customer'").get()).toMatchObject({email:'customer@example.com',status:'BLOCKED'});expect(sqlite.prepare("SELECT state FROM account_deletions").get()?.state).toBe('PENDING');
  const people=(await (await request('/v1/manage/users','admin')).json() as any).data.items;expect(people.find((p:any)=>p.firebase_uid==='customer').deletion_pending).toBe(1);
  expect((await remove()).status).toBe(200);expect(firebaseDeletion.remove).toHaveBeenCalledTimes(2);expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='USER_DELETION_STARTED'").get()?.n).toBe(1);expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='USER_DELETED'").get()?.n).toBe(1);
 });
 it('cannot recreate a tombstoned UID at the database level',()=>{
  sqlite.prepare("INSERT INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES('removed','admin',?,'removed@deleted.vilha.invalid')").run(stamp());
  expect(()=>sqlite.prepare("INSERT INTO users(firebase_uid,email,display_name,created_at,updated_at) VALUES('removed','again@example.com','Again',?,?)").run(stamp(),stamp())).toThrow('ACCOUNT_DELETED');
 });
});

describe('main admin manages administrators', () => {
  const setAdmin = (uid: string, admin: boolean, actor = 'admin') => request(`/v1/manage/users/${uid}/admin`, actor, 'PATCH', { admin });
  const role = (uid: string) => (sqlite.prepare('SELECT role FROM users WHERE firebase_uid=?').get(uid) as any).role;
  beforeEach(() => { sqlite.prepare("UPDATE users SET is_main_admin=1 WHERE firebase_uid='admin'").run(); });

  it('lets the main admin make and remove admins, with audit entries', async () => {
    expect((await setAdmin('customer', true)).status).toBe(200);
    expect(role('customer')).toBe('ADMIN');
    expect((await request('/v1/manage/users', 'customer')).status).toBe(200);
    expect((await setAdmin('customer', false)).status).toBe(200);
    expect(role('customer')).toBe('CUSTOMER');
    expect((await request('/v1/manage/users', 'customer')).status).toBe(403);
    const actions = sqlite.prepare("SELECT action FROM audit_logs WHERE target_id='customer' AND action LIKE 'ADMIN_%' ORDER BY created_at").all().map((r: any) => r.action);
    expect(actions).toEqual(['ADMIN_GRANTED', 'ADMIN_REVOKED']);
  });

  it('keeps owner tools for former admins who have listings', async () => {
    await setAdmin('owner', true);
    addProperty('former-admin-house');
    expect((await setAdmin('owner', false)).status).toBe(200);
    expect(role('owner')).toBe('OWNER');
  });

  it('refuses other admins, self-changes, the main admin and blocked accounts', async () => {
    await setAdmin('owner', true);
    expect((await setAdmin('customer', true, 'owner')).status).toBe(403);
    expect((await setAdmin('admin', false, 'owner')).status).toBe(403);
    expect((await setAdmin('admin', false)).status).toBe(409);
    expect((await setAdmin('customer', true, 'customer')).status).toBe(403);
    sqlite.prepare("UPDATE users SET status='BLOCKED' WHERE firebase_uid='customer'").run();
    expect((await setAdmin('customer', true)).status).toBe(409);
    expect(role('customer')).toBe('CUSTOMER');
    expect((await request('/v1/manage/users/customer/admin', 'admin', 'PATCH', { admin: 'yes' })).status).toBe(400);
  });

  it('protects the main admin and allows only one, in the database itself', () => {
    expect(() => sqlite.prepare("UPDATE users SET role='CUSTOMER' WHERE firebase_uid='admin'").run()).toThrow(/MAIN_ADMIN_PROTECTED/);
    expect(() => sqlite.prepare("UPDATE users SET status='BLOCKED' WHERE firebase_uid='admin'").run()).toThrow(/MAIN_ADMIN_PROTECTED/);
    expect(() => sqlite.prepare("UPDATE users SET is_main_admin=1 WHERE firebase_uid='customer'").run()).toThrow();
    sqlite.prepare("UPDATE users SET role='ADMIN' WHERE firebase_uid='owner'").run();
    expect(() => sqlite.prepare("UPDATE users SET is_main_admin=1 WHERE firebase_uid='owner'").run()).toThrow();
  });

  it('reports the main admin flag on /v1/me and in People', async () => {
    expect(((await (await request('/v1/me', 'admin')).json()) as any).data.isMainAdmin).toBe(true);
    expect(((await (await request('/v1/me', 'customer')).json()) as any).data.isMainAdmin).toBe(false);
    const people = ((await (await request('/v1/manage/users', 'admin')).json()) as any).data.items;
    expect(people.find((u: any) => u.firebase_uid === 'admin').is_main_admin).toBe(1);
  });
});

describe('owner referrals and rewards', () => {
  const addUser = (uid: string, phone: string | null, role = 'CUSTOMER', createdAt = stamp()) =>
    sqlite.prepare("INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,?,?,'ACTIVE',?,?)").run(uid, `${uid}@example.com`, `Owner ${uid}`, phone, role, createdAt, createdAt);
  const listFor = (uid: string, state = 'APPROVED') =>
    sqlite.prepare("INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at) VALUES(?,?,?,?,'A detailed description of this property.','SALE','House',100000000,1000,'Kakuppam','Villupuram','Private',?,?,?,?)")
      .run(`p-${uid}`, uid, `slug-p-${uid}`, `House of ${uid}`, state, state === 'APPROVED' ? stamp() : null, stamp(), stamp());
  const page = async (uid = 'owner') => ((await (await request('/v1/workspace/referrals', uid)).json()) as any).data;
  const claim = (uid: string, code: string) => request('/v1/workspace/referral-claim', uid, 'POST', { code });
  const admin = async () => ((await (await request('/v1/manage/referrals', 'admin')).json()) as any).data;
  const decide = (id: string, status: string, reason?: string) => request(`/v1/manage/referrals/${id}`, 'admin', 'PATCH', { status, reason });
  let code = '';
  beforeEach(async () => {
    sqlite.prepare("UPDATE users SET phone='9000000001' WHERE firebase_uid='owner'").run();
    sqlite.prepare("UPDATE users SET phone='9000000002' WHERE firebase_uid='customer'").run();
    sqlite.prepare("UPDATE users SET phone='9000000003' WHERE firebase_uid='admin'").run();
    code = (await page()).code;
  });
  /** Registers n referred owners with approved listings and approves them all. */
  const approvedReferrals = async (n: number, from = 0) => {
    for (let i = from; i < from + n; i++) { addUser(`new${i}`, `91000000${String(i).padStart(2, '0')}`); expect((await claim(`new${i}`, code)).status).toBe(200); listFor(`new${i}`); }
    for (const r of (await admin()).referrals.filter((r: any) => r.status === 'ELIGIBLE')) expect((await decide(r.id, 'APPROVED')).status).toBe(200);
  };

  it('gives every member one stable code and link, including customers', async () => {
    expect(code).toMatch(/^VILHA[A-Z0-9]{5}$/);
    expect((await page()).link).toBe(`https://vilha.in/register?ref=${code}`);
    expect((await page()).code).toBe(code);
    const customer = await page('customer');
    expect(customer.code).toMatch(/^VILHA[A-Z0-9]{5}$/);
    expect(customer.code).not.toBe(code);
  });

  it('links a new account at registration; rejects self, old accounts, repeats and bad codes', async () => {
    addUser('fresh', '9100000001');
    expect((await claim('fresh', code)).status).toBe(200);
    expect(((await (await claim('fresh', code)).json()) as any).data.attached).toBe(false);
    expect((await claim('owner', code)).status).toBe(409);
    addUser('old', '9100000002', 'CUSTOMER', new Date(Date.now() - 10 * 86_400_000).toISOString());
    expect((await claim('old', code)).status).toBe(409);
    addUser('samephone', '9000000001');
    expect(((await (await claim('samephone', code)).json()) as any).error.code).toBe('SELF_REFERRAL');
    addUser('typo', '9100000003');
    expect((await claim('typo', 'VILHAZZZZZ')).status).toBe(404);
    expect((await claim('typo', 'not-a-code')).status).toBe(400);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM owner_referrals').get()?.n).toBe(1);
  });

  it('counts a referral only after an approved listing and admin approval', async () => {
    addUser('n1', '9100000011'); await claim('n1', code);
    expect((await page()).summary).toMatchObject({ successful: 0, pending: 1 });
    let row = (await admin()).referrals[0];
    expect(row.status).toBe('PENDING');
    expect((await decide(row.id, 'APPROVED')).status).toBe(409);
    listFor('n1', 'PENDING_REVIEW');
    expect((await admin()).referrals[0].status).toBe('PENDING');
    sqlite.prepare("UPDATE properties SET state='APPROVED' WHERE owner_uid='n1'").run();
    row = (await admin()).referrals[0];
    expect(row).toMatchObject({ status: 'ELIGIBLE', eligible: true });
    expect((await decide(row.id, 'APPROVED')).status).toBe(200);
    const mine = await page();
    expect(mine.summary).toMatchObject({ successful: 1, pending: 0 });
    expect(mine.history[0]).toMatchObject({ name: 'Owner n.', status: 'APPROVED', counted: true });
  });

  it('refuses approval for duplicate or missing mobile numbers; rejection needs a reason', async () => {
    addUser('dup', '9000000002'); await claim('dup', code); listFor('dup');
    const row = (await admin()).referrals[0];
    expect(row.checks.phoneUnique).toBe(false);
    expect(((await (await decide(row.id, 'APPROVED')).json()) as any).error.message).toMatch(/used by another account/);
    expect((await decide(row.id, 'REJECTED')).status).toBe(400);
    expect((await decide(row.id, 'REJECTED', 'Duplicate account')).status).toBe(200);
    expect((await page()).history[0]).toMatchObject({ status: 'REJECTED', reason: 'Duplicate account', counted: false });
    expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='REFERRAL_REJECTED'").get()?.n).toBe(1);
  });

  it('issues each milestone reward exactly once and only for approved referrals', async () => {
    await approvedReferrals(2);
    expect((await page()).rewards).toHaveLength(0);
    await approvedReferrals(1, 2);
    let rewards = (await page()).rewards;
    expect(rewards.map((r: any) => r.reward_type)).toEqual(['PROMOTED_LISTING']);
    const ref = (await admin()).referrals.find((r: any) => r.status === 'APPROVED');
    await decide(ref.id, 'REJECTED', 'Checked again: not genuine');
    await decide(ref.id, 'PENDING', 'Re-checking documents');
    await decide(ref.id, 'APPROVED');
    expect((await page()).rewards).toHaveLength(1);
    await approvedReferrals(2, 3);
    rewards = (await page()).rewards;
    expect(rewards.map((r: any) => r.reward_type).sort()).toEqual(['FEATURED_LISTING', 'PROMOTED_LISTING']);
    expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='REFERRAL_REWARD_ISSUED'").get()?.n).toBe(2);
    expect(() => sqlite.prepare("INSERT INTO owner_rewards(id,owner_uid,milestone_id,referrals_required,reward_type,promotion_days,earned_at,updated_at) VALUES('x','owner','milestone-3',3,'PROMOTED_LISTING',15,'t','t')").run()).toThrow();
  });

  it('redeems a reward on an approved listing, puts it first in search, and only once', async () => {
    await approvedReferrals(3);
    addProperty('mine');
    addProperty('other-newer');
    const reward = (await page()).rewards[0];
    expect((await request(`/v1/workspace/rewards/${reward.id}/redeem`, 'customer', 'POST', { propertyId: 'mine' })).status).toBe(409);
    expect((await request(`/v1/workspace/rewards/${reward.id}/redeem`, 'owner', 'POST', { propertyId: 'p-new0' })).status).toBe(400);
    expect((await request(`/v1/workspace/rewards/${reward.id}/redeem`, 'owner', 'POST', { propertyId: 'mine' })).status).toBe(200);
    expect((await request(`/v1/workspace/rewards/${reward.id}/redeem`, 'owner', 'POST', { propertyId: 'mine' })).status).toBe(409);
    const items = ((await (await request('/v1/properties?limit=24')).json()) as any).data.items;
    expect(items[0]).toMatchObject({ id: 'mine', isPromoted: true, isFeatured: false });
    expect((await page()).rewards[0]).toMatchObject({ status: 'REDEEMED', redeemed_title: 'Property mine' });
  });

  it('lets admins revoke rewards (ending the promotion), expire them, and edit milestones; members cannot', async () => {
    await approvedReferrals(3);
    addProperty('mine');
    const reward = (await page()).rewards[0];
    await request(`/v1/workspace/rewards/${reward.id}/redeem`, 'owner', 'POST', { propertyId: 'mine' });
    expect((await request(`/v1/manage/rewards/${reward.id}`, 'admin', 'PATCH', { action: 'REVOKE', reason: 'Fraud found' })).status).toBe(200);
    const items = ((await (await request('/v1/properties?limit=24')).json()) as any).data.items;
    expect(items.find((p: any) => p.id === 'mine').isPromoted).toBe(false);
    sqlite.prepare("UPDATE owner_rewards SET status='AVAILABLE',expires_at='2020-01-01T00:00:00.000Z' WHERE id=?").run(reward.id);
    expect((await page()).rewards[0].status).toBe('EXPIRED');
    expect((await request('/v1/manage/referral-milestones/milestone-3', 'admin', 'PATCH', { referralsRequired: 4, rewardType: 'PROMOTED_LISTING', promotionDays: 20, redeemWithinDays: null, active: true })).status).toBe(200);
    expect((await request('/v1/manage/referral-milestones/milestone-3', 'admin', 'PATCH', { referralsRequired: 5, rewardType: 'PROMOTED_LISTING', promotionDays: 20, redeemWithinDays: null, active: true })).status).toBe(409);
    expect((await request('/v1/manage/referral-milestones', 'admin', 'POST', { referralsRequired: 10, rewardType: 'FEATURED_LISTING', promotionDays: 60, redeemWithinDays: 120, active: true })).status).toBe(201);
    for (const [path, method] of [['/v1/manage/referrals', 'GET'], ['/v1/manage/referral-milestones', 'POST'], [`/v1/manage/rewards/${reward.id}`, 'PATCH']]) expect((await request(path!, 'owner', method!, method === 'GET' ? undefined : {})).status).toBe(403);
    expect((await request('/v1/manage/referral-codes/owner', 'admin', 'PATCH', { active: false })).status).toBe(200);
    addUser('late', '9100000099');
    expect((await claim('late', code)).status).toBe(404);
  });

  it('cancelling one of two stacked rewards keeps only the other reward’s days', async () => {
    addProperty('mine');
    const t = stamp();
    sqlite.prepare("INSERT INTO referral_milestones(id,referrals_required,reward_type,promotion_days,redeem_within_days,active,created_at,updated_at) VALUES('milestone-9',9,'PROMOTED_LISTING',10,NULL,1,?,?)").run(t, t);
    const add = sqlite.prepare("INSERT INTO owner_rewards(id,owner_uid,milestone_id,referrals_required,reward_type,promotion_days,earned_at,updated_at) VALUES(?,?,?,?,'PROMOTED_LISTING',?,?,?)");
    add.run('reward-a', 'owner', 'milestone-3', 3, 15, t, t);
    add.run('reward-b', 'owner', 'milestone-9', 9, 10, t, t);
    for (const id of ['reward-a', 'reward-b']) expect((await request(`/v1/workspace/rewards/${id}/redeem`, 'owner', 'POST', { propertyId: 'mine' })).status).toBe(200);
    const until = () => (sqlite.prepare("SELECT promoted_until FROM properties WHERE id='mine'").get() as any).promoted_until as string | null;
    const endA = (sqlite.prepare("SELECT promotion_ends_at e FROM owner_rewards WHERE id='reward-a'").get() as any).e;
    const endB = (sqlite.prepare("SELECT promotion_ends_at e FROM owner_rewards WHERE id='reward-b'").get() as any).e;
    expect(until()).toBe(endB);
    // Cancelling the later reward removes only its extension.
    expect((await request('/v1/manage/rewards/reward-b', 'admin', 'PATCH', { action: 'REVOKE', reason: 'Fraud found' })).status).toBe(200);
    expect(until()).toBe(endA);
    // Cancelling the last one ends the promotion.
    expect((await request('/v1/manage/rewards/reward-a', 'admin', 'PATCH', { action: 'REVOKE', reason: 'Fraud found' })).status).toBe(200);
    expect(until()).toBeNull();
    expect((await request('/v1/manage/rewards/reward-a', 'admin', 'PATCH', { action: 'REVOKE', reason: 'Fraud found' })).status).toBe(409);
  });
});

describe('R2 photo storage', () => {
  /** In-memory stand-in for the R2 bucket binding. */
  const bucket = new Map<string, Uint8Array>();
  const uploaded = new Map<string, Date>();
  const fakeR2 = {
    list: async ({ prefix = '' }: { prefix?: string }) => ({ objects: [...bucket.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, uploaded: uploaded.get(key) ?? new Date() })), truncated: false }),
    put: async (key: string, value: ArrayBuffer | Uint8Array) => { uploaded.set(key, new Date()); bucket.set(key, new Uint8Array(value instanceof Uint8Array ? value : new Uint8Array(value))); return {}; },
    get: async (key: string) => { const v = bucket.get(key); return v ? { arrayBuffer: async () => v.slice().buffer, body: v } : null; },
    head: async (key: string) => { const v = bucket.get(key); return v ? { size: v.byteLength } : null; },
    delete: async (keys: string | string[]) => { for (const k of Array.isArray(keys) ? keys : [keys]) bucket.delete(k); },
  };
  const jpeg = () => readFileSync(new URL('./fixtures/photo-800x600.jpg', import.meta.url));
  const draft = { title: 'Independent house near bus stand', description: 'A detailed and accurate property description.', purpose: 'SALE', propertyType: 'House', priceMinor: 45_00_000_00, bedrooms: 2, bathrooms: 2, areaSqft: 1200, locality: 'Gingee Road', address: '12 Private Street', submit: false };
  const upload = (propertyId: string) => worker.fetch(new Request(`https://test.local/v1/owner/properties/${propertyId}/images`, {
    method: 'POST', headers: { 'x-test-user': 'owner', 'content-type': 'image/jpeg' }, body: jpeg(),
  }), env, {} as ExecutionContext);
  beforeEach(() => { bucket.clear(); (env as any).PHOTOS = fakeR2; });
  afterEach(() => { delete (env as any).PHOTOS; });

  it('stores new uploads in R2 only, serves them to the owner, and publishes the same object on approval', async () => {
    const { data } = await (await request('/v1/owner/properties', 'owner', 'POST', draft)).json() as any;
    const res = await upload(data.id);
    expect(res.status).toBe(201);
    const imageId = ((await res.json()) as any).data.id;
    const row = sqlite.prepare('SELECT staging_key,public_key FROM property_images WHERE id=?').get(imageId) as any;
    expect(row.staging_key).toBe(`r2/owner/${data.id}/${imageId}.jpeg`);
    expect(bucket.has(row.staging_key)).toBe(true);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM property_image_data').get()?.n).toBe(0);
    const own = await request(`/v1/workspace/images/${imageId}`, 'owner');
    expect(own.status).toBe(200);
    expect(own.headers.get('content-type')).toBe('image/jpeg');
    expect((await request(`/v1/workspace/images/${imageId}`, 'customer')).status).toBe(404);
    sqlite.prepare("UPDATE properties SET state='PENDING_REVIEW' WHERE id=?").run(data.id);
    const revision = (sqlite.prepare('SELECT revision FROM properties WHERE id=?').get(data.id) as any).revision;
    expect((await request(`/v1/admin/properties/${data.id}/review`, 'admin', 'POST', { decision: 'APPROVE', revision })).status).toBe(200);
    const published = sqlite.prepare('SELECT public_key,status FROM property_images WHERE id=?').get(imageId) as any;
    expect(published).toMatchObject({ public_key: row.staging_key, status: 'PUBLISHED' });
    const cover = await request(`/v1/images/${published.public_key}`);
    expect(cover.status).toBe(200);
    expect(new Uint8Array(await cover.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });

  it('removes the R2 object when the owner deletes a draft photo', async () => {
    const { data } = await (await request('/v1/owner/properties', 'owner', 'POST', draft)).json() as any;
    const imageId = ((await (await upload(data.id)).json()) as any).data.id;
    expect(bucket.size).toBe(1);
    expect((await request(`/v1/workspace/listings/${data.id}/images/${imageId}`, 'owner', 'DELETE')).status).toBe(200);
    expect(bucket.size).toBe(0);
  });

  it('moves legacy D1 photos to R2 for admins only, verified, keeping published photos visible', async () => {
    addProperty('legacy');
    addImage('legacy-img', 'legacy', 'PUBLISHED');
    sqlite.prepare("UPDATE property_images SET public_key='d1/legacy-img' WHERE id='legacy-img'").run();
    sqlite.prepare('INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)').run('legacy-img', jpeg(), stamp());
    expect((await request('/v1/images/d1/legacy-img')).status).toBe(200);
    expect(((await (await request('/v1/manage/storage', 'admin')).json()) as any).data).toMatchObject({ r2Connected: true, d1Photos: 1, r2Photos: 0 });
    expect((await request('/v1/manage/storage/migrate-photos', 'owner', 'POST', { limit: 5 })).status).toBe(403);
    const moved = ((await (await request('/v1/manage/storage/migrate-photos', 'admin', 'POST', { limit: 5 })).json()) as any).data;
    expect(moved).toEqual({ moved: 1, failed: 0, remaining: 0 });
    const row = sqlite.prepare("SELECT staging_key,public_key FROM property_images WHERE id='legacy-img'").get() as any;
    expect(row.public_key).toBe('r2/owner/legacy/legacy-img.jpeg');
    expect(row.staging_key).toBe(row.public_key);
    expect(bucket.has(row.public_key)).toBe(true);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM property_image_data').get()?.n).toBe(0);
    expect((await request(`/v1/images/${row.public_key}`)).status).toBe(200);
    expect(sqlite.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='PHOTOS_MOVED_TO_R2'").get()?.n).toBe(1);
  });

  it('removes only unused, older R2 files and reports where photos come from', async () => {
    const { data } = await (await request('/v1/owner/properties', 'owner', 'POST', draft)).json() as any;
    const imageId = ((await (await upload(data.id)).json()) as any).data.id;
    const usedKey = (sqlite.prepare('SELECT staging_key FROM property_images WHERE id=?').get(imageId) as any).staging_key;
    const old = new Date(Date.now() - 2 * 3_600_000);
    for (const key of ['r2/owner/x/orphan-old.jpeg', 'r2/owner/x/orphan-new.jpeg']) bucket.set(key, new Uint8Array([1]));
    uploaded.set('r2/owner/x/orphan-old.jpeg', old);
    uploaded.set(usedKey, old);
    expect((await request('/v1/manage/storage/cleanup', 'owner', 'POST', {})).status).toBe(403);
    const result = ((await (await request('/v1/manage/storage/cleanup', 'admin', 'POST', {})).json()) as any).data;
    expect(result).toEqual({ checked: 3, removed: 1 });
    expect([...bucket.keys()].sort()).toEqual([usedKey, 'r2/owner/x/orphan-new.jpeg'].sort());
    const status = ((await (await request('/v1/manage/storage', 'admin')).json()) as any).data;
    expect(status.breakdown).toMatchObject({ notPublished: 1 });
  });

  it('applies the per-owner and total photo storage limits to R2 uploads', async () => {
    const { data } = await (await request('/v1/owner/properties', 'owner', 'POST', draft)).json() as any;
    const setLimit = (key: string, value: number) => sqlite.prepare('INSERT INTO settings(key,value_json,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json').run(key, String(value), stamp());
    setLimit('max_owner_upload_bytes', 1000);
    const blocked = await upload(data.id);
    expect(blocked.status).toBe(409);
    expect(((await blocked.json()) as any).error.code).toBe('OWNER_STORAGE_LIMIT');
    setLimit('max_owner_upload_bytes', 50_000_000);
    setLimit('max_total_upload_bytes', 1000);
    expect(((await (await upload(data.id)).json()) as any).error.code).toBe('TOTAL_STORAGE_LIMIT');
    expect(bucket.size).toBe(0);
    setLimit('max_total_upload_bytes', 350_000_000);
    expect((await upload(data.id)).status).toBe(201);
    expect(bucket.size).toBe(1);
  });

  it('keeps using D1 when R2 is not connected', async () => {
    delete (env as any).PHOTOS;
    const { data } = await (await request('/v1/owner/properties', 'owner', 'POST', draft)).json() as any;
    expect((await upload(data.id)).status).toBe(201);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM property_image_data').get()?.n).toBe(1);
    expect((await request('/v1/manage/storage/migrate-photos', 'admin', 'POST', {})).status).toBe(409);
  });
});

describe('public read rate limit', () => {
  afterEach(() => { delete (env as any).PUBLIC_LIMITER; });
  it('blocks a network after its read allowance, per network, and leaves writes to their own limits', async () => {
    const counts = new Map<string, number>();
    (env as any).PUBLIC_LIMITER = { limit: async ({ key }: { key: string }) => { const n = (counts.get(key) ?? 0) + 1; counts.set(key, n); return { success: n <= 2 }; } };
    const from = (ip: string) => request('/v1/properties', '', 'GET', undefined, { 'cf-connecting-ip': ip });
    expect((await from('1.1.1.1')).status).toBe(200);
    expect((await from('1.1.1.1')).status).toBe(200);
    const blocked = await from('1.1.1.1');
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('60');
    expect(((await blocked.json()) as any).error.code).toBe('RATE_LIMITED');
    expect((await from('2.2.2.2')).status).toBe(200);
    const post = await request('/v1/contact', '', 'POST', {}, { 'cf-connecting-ip': '1.1.1.1' });
    expect(post.status).not.toBe(429);
  });
  it('does nothing when the limiter is not connected', async () => {
    for (let i = 0; i < 5; i++) expect((await request('/v1/properties')).status).toBe(200);
  });
});
