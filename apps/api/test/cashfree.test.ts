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
    c.set('user', { uid, email: row.email, name: row.display_name, role: row.role, authTime: 1,emailVerified:true });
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
import {runCashfreeMaintenance} from '../src/lib/cashfree';
import { hmacHex } from '../src/lib/security';

let sqlite: DatabaseSync;
let env: Env;
let rateAllowed = true;

function prepared(sql: string) {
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

import {createHmac} from 'node:crypto';
let upstream:any;
beforeEach(()=>{
 Object.assign(env,{PAYMENT_PROVIDER:'CASHFREE',PAYMENT_CHECKOUT_ENABLED:'true',CASHFREE_APP_ID:'fixture_app',CASHFREE_SECRET_KEY:'fixture_cashfree_secret',CASHFREE_MODE:'sandbox',PAYMENT_RETURN_ORIGIN:'https://vilha.in'});
 sqlite.prepare("UPDATE credit_lots SET total=0,remaining=0 WHERE user_uid='customer'").run();
 upstream=vi.spyOn(globalThis,'fetch').mockImplementation(async(_url,options)=>{
  if(options?.method==='POST'){
   const body=JSON.parse(String(options.body));return Response.json({order_id:body.order_id,order_amount:body.order_amount,order_currency:body.order_currency,payment_session_id:'session_fixture'});
  }
  return Response.json({});
 });
});
afterEach(()=>vi.restoreAllMocks());
async function create(planId='contact-1'){
 const response=await request('/v1/payments/order','customer','POST',{planId,amount:1,creditLimit:999});expect(response.status).toBe(200);
 const data=(await response.json() as any).data;expect(data.provider).toBe('CASHFREE');return data;
}
function row(orderId:string){return sqlite.prepare('SELECT * FROM payments WHERE provider_order_id=?').get(orderId) as any;}
function success(orderId:string,payRef='1453995084705707520'){
 const payment=row(orderId);return {type:'PAYMENT_SUCCESS_WEBHOOK',event_time:stamp(),data:{order:{order_id:orderId,order_amount:payment.amount_minor/100,order_currency:'INR'},payment:{cf_payment_id:payRef,payment_status:'SUCCESS',payment_amount:payment.amount_minor/100,payment_currency:'INR'}}};
}
async function webhook(event:any,signature?:string){
 const raw=typeof event==='string'?event:JSON.stringify(event),timestamp=String(Date.now());
 return request('/v1/payments/cashfree/webhook','','POST',raw,{'x-webhook-timestamp':timestamp,'x-webhook-signature':signature??createHmac('sha256','fixture_cashfree_secret').update(timestamp+raw).digest('base64')});
}
function refund(orderId:string,amount:number,ref='11325632',payRef='1453995084705707520'){
 return {type:'REFUND_STATUS_WEBHOOK',data:{refund:{order_id:orderId,cf_refund_id:ref,cf_payment_id:payRef,refund_amount:amount,refund_currency:'INR',refund_status:'SUCCESS'}}};
}
const balance=()=>sqlite.prepare("SELECT SUM(remaining) n FROM credit_lots WHERE user_uid='customer' AND revoked_at IS NULL").get()?.n;

describe('Cashfree checkout and verified credit activation',()=>{
 it('allows only administrators to manually reconcile and throttles repeated checks',async()=>{
  expect((await request('/v1/manage/payments/reconcile','','POST')).status).toBe(401);
  expect((await request('/v1/manage/payments/reconcile','customer','POST')).status).toBe(403);
  const order=await create(),event=success(order.orderId);upstream.mockReset();
  upstream.mockResolvedValueOnce(Response.json({...event.data.order,order_status:'PAID'})).mockResolvedValueOnce(Response.json([event.data.payment]));
  expect((await request('/v1/manage/payments/reconcile','admin','POST')).status).toBe(200);expect(balance()).toBe(2);
  rateAllowed=false;expect((await request('/v1/manage/payments/reconcile','admin','POST')).status).toBe(429);expect(balance()).toBe(2);
 });
 it('recovers a paid order without browser polling or webhook and never grants twice',async()=>{
  const order=await create(),event=success(order.orderId);upstream.mockReset();
  upstream.mockResolvedValueOnce(Response.json({...event.data.order,order_status:'PAID'})).mockResolvedValueOnce(Response.json([event.data.payment]));
  expect(await runCashfreeMaintenance(env)).toMatchObject({selected:1,checked:1,failed:0});expect(balance()).toBe(2);
  await runCashfreeMaintenance(env);expect(balance()).toBe(2);expect(sqlite.prepare('SELECT COUNT(*) n FROM subscriptions').get()?.n).toBe(1);
 });
 it('reconciles a missing refund webhook while preserving delivered property unlocks',async()=>{
  const order=await create();await webhook(success(order.orderId));addProperty('paid-property');await request('/v1/properties/paid-property/unlock','customer','POST');
  upstream.mockReset();upstream.mockResolvedValueOnce(Response.json([refund(order.orderId,49).data.refund]));
  expect(await runCashfreeMaintenance(env)).toMatchObject({checked:1,failed:0});expect(row(order.orderId).status).toBe('REFUNDED');expect(balance()).toBe(0);
  expect(sqlite.prepare('SELECT COUNT(*) n FROM property_unlocks').get()?.n).toBe(1);
 });
 it('bounds background requests and rotates after provider errors without granting credits',async()=>{
  for(let i=0;i<9;i++)await create();upstream.mockReset();upstream.mockRejectedValue(new Error('Provider unavailable'));
  expect(await runCashfreeMaintenance(env)).toMatchObject({selected:8,failed:8});expect(upstream).toHaveBeenCalledTimes(8);expect(balance()).toBe(0);
  await runCashfreeMaintenance(env);expect(upstream).toHaveBeenCalledTimes(9);expect(balance()).toBe(0);
 });
 it('does not misrepresent an already captured expired purchase as an unpaid order',async()=>{
  const order=await create();await webhook(success(order.orderId));sqlite.prepare("UPDATE subscriptions SET expires_at='2000-01-01T00:00:00.000Z',status='EXPIRED'").run();
  const status=(await(await request(`/v1/payments/${order.orderId}/status`,'customer')).json() as any).data;
  expect(status).toMatchObject({status:'CAPTURED',active:false,expiresAt:'2000-01-01T00:00:00.000Z'});
 });
 it('acknowledges signed dashboard connectivity tests without activating payments',async()=>{
  const event={type:'WEBHOOK',data:{test_object:{test_key:'test_value'}},event_time:stamp()};
  expect((await webhook(event,'forged')).status).toBe(400);
  expect((await webhook(event)).status).toBe(200);
  expect(sqlite.prepare('SELECT COUNT(*) n FROM payments').get()?.n).toBe(0);expect(balance()).toBe(0);
 });
 it('rejects malformed signed events and unsafe numeric payment references without granting credits',async()=>{
  for(const payload of ['null','[]','{}','42'])expect((await webhook(payload)).status).toBe(400);
  const order=await create(),event=success(order.orderId);
  expect((await webhook({...event,data:{...event.data,payment:{...event.data.payment,cf_payment_id:1453995084705707520}}})).status).toBe(400);
  expect(balance()).toBe(0);expect(row(order.orderId).status).toBe('CREATED');
 });
 it('returns an owner to their own listing and lets it submit only after Cashfree confirms the pack',async()=>{
  expect((await request('/v1/manage/settings','admin','PATCH',{owner_pack_enabled:false,owner_listing_fee_minor:4900})).status).toBe(200);
  expect((await request('/v1/payments/order','owner','POST',{planId:'owner-listing-fee'})).status).toBe(409);
  expect((await request('/v1/manage/settings','admin','PATCH',{owner_pack_enabled:true})).status).toBe(200);
  const listing={title:'Owner house for sale',description:'Accurate house details with a private viewing address.',purpose:'SALE',propertyType:'House',priceMinor:450000000,bedrooms:2,bathrooms:2,areaSqft:1200,locality:'Villupuram',address:'12 Private Street',submit:false};
  const {data:{id}}=await (await request('/v1/owner/properties','owner','POST',listing)).json() as any;
  addProperty('someone-else');sqlite.prepare("UPDATE properties SET owner_uid='customer' WHERE id='someone-else'").run();
  const order=await (await request('/v1/payments/order','owner','POST',{planId:'owner-listing-fee',propertyId:id})).json() as any;
  expect(JSON.parse(upstream.mock.calls.at(-1)[1].body).order_meta.return_url).toBe(`https://vilha.in/list-property?edit=${id}&cashfree_order_id=${order.data.orderId}`);
  await request('/v1/payments/order','owner','POST',{planId:'owner-listing-fee',propertyId:'someone-else'});
  expect(JSON.parse(upstream.mock.calls.at(-1)[1].body).order_meta.return_url).toMatch(/^https:\/\/vilha\.in\/plans\?cashfree_order_id=/);
  // An unpaid order grants nothing.
  expect((await request(`/v1/owner/properties/${id}`,'owner','PUT',{...listing,submit:true})).status).toBe(402);
  await webhook(success(order.data.orderId));
  expect(row(order.data.orderId).status).toBe('CAPTURED');
  expect((await request(`/v1/owner/properties/${id}`,'owner','PUT',{...listing,submit:true})).status).toBe(200);
  expect(sqlite.prepare("SELECT allowance_total total,allowance_used used FROM subscriptions WHERE user_uid='owner'").get()).toMatchObject({total:1,used:1});
 });
 it('creates server-priced orders, sends a real saved phone, and never exposes server credentials',async()=>{
  const order=await create();expect(order).toMatchObject({amount:4900,currency:'INR',paymentSessionId:'session_fixture',mode:'sandbox'});
  expect(JSON.stringify(order)).not.toMatch(/fixture_app|fixture_cashfree_secret/);
  const [url,options]=upstream.mock.calls[0];expect(url).toBe('https://sandbox.cashfree.com/pg/orders');
  expect(options.headers).toMatchObject({'x-api-version':'2026-01-01','x-client-id':'fixture_app','x-client-secret':'fixture_cashfree_secret','x-client-device':'desktop'});
  const body=JSON.parse(options.body);expect(body.order_amount).toBe(49);expect(body.customer_details.customer_phone).toBe('9994115566');expect(body.order_meta.return_url).toBe('https://vilha.in/plans?cashfree_order_id='+order.orderId);expect(body.order_meta.notify_url).toBe('https://test.local/v1/payments/cashfree/webhook');
  expect(row(order.orderId)).toMatchObject({provider:'CASHFREE',provider_order_id:order.orderId,status:'CREATED',purchased_limit:2,purchased_days:1});expect(balance()).toBe(0);
 });
 it('requires authentication, a phone, valid plan and enabled credentials before any order is sent',async()=>{
  expect((await request('/v1/payments/order','','POST',{planId:'contact-1'})).status).toBe(401);
  expect((await request('/v1/payments/order','customer','POST',{planId:'gold'})).status).toBe(404);
  sqlite.prepare("UPDATE users SET phone=NULL WHERE firebase_uid='customer'").run();expect((await request('/v1/payments/order','customer','POST',{planId:'contact-1'})).status).toBe(409);
  env.PAYMENT_CHECKOUT_ENABLED='false';expect((await request('/v1/payments/order','customer','POST',{planId:'contact-1'})).status).toBe(503);env.PAYMENT_CHECKOUT_ENABLED='true';env.CASHFREE_SECRET_KEY=undefined;
  expect(((await (await request('/v1/config')).json() as any).data.paymentsEnabled)).toBe(false);expect((await request('/v1/payments/order','customer','POST',{planId:'contact-1'})).status).toBe(503);expect(upstream).not.toHaveBeenCalled();
 });
 it('rejects sandbox configuration in production and rejects unknown modes',async()=>{
  env.ENVIRONMENT='production';expect(((await (await request('/v1/config')).json() as any).data.paymentsEnabled)).toBe(false);
  expect((await request('/v1/payments/order','customer','POST',{planId:'contact-1'})).status).toBe(503);
  env.CASHFREE_MODE='invalid';expect((await request('/v1/payments/order','customer','POST',{planId:'contact-1'})).status).toBe(503);expect(upstream).not.toHaveBeenCalled();
 });
 it('handles provider order failures without creating entitlements or returning an invalid session',async()=>{
  upstream.mockResolvedValueOnce(new Response('unavailable',{status:503}));expect((await request('/v1/payments/order','customer','POST',{planId:'contact-1'})).status).toBe(502);
  upstream.mockResolvedValueOnce(Response.json({order_id:'wrong',order_amount:1,order_currency:'INR',payment_session_id:'bad'}));expect((await request('/v1/payments/order','customer','POST',{planId:'contact-1'})).status).toBe(502);
  expect(balance()).toBe(0);expect(sqlite.prepare('SELECT COUNT(*) n FROM subscriptions').get()?.n).toBe(0);
 });
 it('activates every advertised pack once using frozen price, credits and validity',async()=>{
  for(const [days,credits,amount] of [[1,2,4900],[3,5,9900],[5,8,14900],[10,15,24900],[15,20,34900]]){
   const order=await create('contact-'+days);expect(order.amount).toBe(amount);
   const event=success(order.orderId,String(100000+days!));expect((await webhook(event)).status).toBe(200);expect((await webhook({...event,event_time:'different retry'})).status).toBe(200);
   const sub=sqlite.prepare('SELECT * FROM subscriptions WHERE payment_id=?').get(row(order.orderId).id)!;
   expect(sub.allowance_total).toBe(credits);expect(new Date(String(sub.expires_at)).getTime()-new Date(String(sub.starts_at)).getTime()).toBe(days!*86400000);
  }
  expect(balance()).toBe(50);expect(sqlite.prepare("SELECT COUNT(*) n FROM credit_lots WHERE source='PURCHASE'").get()?.n).toBe(5);
  const order=await create();sqlite.prepare("UPDATE plans SET credit_limit=999,price_minor=1,duration_days=100 WHERE id='contact-1'").run();expect((await webhook(success(order.orderId,'100099'))).status).toBe(200);expect(balance()).toBe(52);
 });
 it('rejects forged, altered, mismatched and unknown payment events without crediting users',async()=>{
  const order=await create(),event=success(order.orderId);
  expect((await webhook(event,'forged')).status).toBe(400);
  for(const changed of [
    {...event,data:{...event.data,order:{...event.data.order,order_amount:50}}},
    {...event,data:{...event.data,payment:{...event.data.payment,payment_amount:1}}},
    {...event,data:{...event.data,payment:{...event.data.payment,payment_currency:'USD'}}},
    {...event,data:{...event.data,order:{...event.data.order,order_id:'unknown'}}}
  ])expect((await webhook(changed)).status).toBe(400);
  expect(balance()).toBe(0);expect(row(order.orderId).status).toBe('CREATED');
 });
 it('verifies signatures against exact raw decimal bytes and handles concurrent duplicate successes',async()=>{
  const order=await create(),event=success(order.orderId),raw=JSON.stringify(event).replace('"payment_amount":49','"payment_amount":49.00');
  const responses=await Promise.all([webhook(raw),webhook(raw)]);expect(responses.map(r=>r.status)).toEqual([200,200]);expect(balance()).toBe(2);expect(sqlite.prepare('SELECT COUNT(*) n FROM subscriptions').get()?.n).toBe(1);
 });
 it('reconciles PAID orders through authenticated provider APIs and protects other users orders',async()=>{
  const order=await create(),event=success(order.orderId);upstream.mockReset();
  expect((await request(`/v1/payments/${order.orderId}/status`,'owner')).status).toBe(404);expect(upstream).not.toHaveBeenCalled();
  upstream.mockResolvedValueOnce(Response.json({...event.data.order,order_status:'PAID'})).mockResolvedValueOnce(Response.json([event.data.payment]));
  const status=(await (await request(`/v1/payments/${order.orderId}/status`,'customer')).json() as any).data;expect(status.active).toBe(true);expect(balance()).toBe(2);
  const before=upstream.mock.calls.length;await request(`/v1/payments/${order.orderId}/status`,'customer');expect(upstream.mock.calls.length).toBe(before);
  expect((await webhook(event)).status).toBe(200);expect(balance()).toBe(2);
 });
 it('does not grant credits for ACTIVE orders, unverified browser success or failed payment attempts',async()=>{
  const order=await create(),event=success(order.orderId);upstream.mockResolvedValueOnce(Response.json({...event.data.order,order_status:'ACTIVE'}));
  expect(((await (await request(`/v1/payments/${order.orderId}/status`,'customer')).json() as any).data.active)).toBe(false);
  expect((await request('/v1/payments/verify','customer','POST',{orderId:order.orderId,status:'SUCCESS'})).status).not.toBe(200);
  expect((await webhook({...event,type:'PAYMENT_FAILED_WEBHOOK',data:{...event.data,payment:{...event.data.payment,payment_status:'FAILED'}}})).status).toBe(200);expect(row(order.orderId).status).toBe('CREATED');expect(balance()).toBe(0);
  await webhook(event);expect(balance()).toBe(2);
 });
 it('allows a new purchase after credits run out while the previous pack is still active',async()=>{
  const first=await create();await webhook(success(first.orderId));addProperty('a');addProperty('b');
  expect((await request('/v1/properties/a/unlock','customer','POST')).status).toBe(200);expect((await request('/v1/properties/b/unlock','customer','POST')).status).toBe(200);expect(balance()).toBe(0);
  const second=await create();await webhook(success(second.orderId,'100002'));expect(balance()).toBe(2);expect(sqlite.prepare("SELECT COUNT(*) n FROM subscriptions WHERE status='ACTIVE'").get()?.n).toBe(2);expect(sqlite.prepare('SELECT COUNT(*) n FROM property_unlocks').get()?.n).toBe(2);
 });
 it('tracks cumulative partial refunds once, revokes unused credits on full refund and keeps unlock history',async()=>{
  const order=await create();await webhook(success(order.orderId));addProperty('a');await request('/v1/properties/a/unlock','customer','POST');
  await webhook(refund(order.orderId,20,'101'));await webhook(refund(order.orderId,20,'101'));expect(row(order.orderId).refunded_minor).toBe(2000);expect(balance()).toBe(1);
  await webhook(refund(order.orderId,29,'102'));expect(row(order.orderId).status).toBe('REFUNDED');expect(balance()).toBe(0);expect(sqlite.prepare('SELECT COUNT(*) n FROM property_unlocks').get()?.n).toBe(1);
  await webhook(success(order.orderId));expect(balance()).toBe(0);expect(row(order.orderId).status).toBe('REFUNDED');
 });
 it('handles a refund arriving before success without granting already refunded credits',async()=>{
  const order=await create();await webhook(refund(order.orderId,49));expect(balance()).toBe(0);await webhook(success(order.orderId));expect(row(order.orderId).status).toBe('REFUNDED');expect(balance()).toBe(0);expect(sqlite.prepare('SELECT COUNT(*) n FROM subscriptions').get()?.n).toBe(0);
 });
 it('does not let an auto-refund for a failed attempt revoke a different successful payment',async()=>{
  const order=await create();await webhook(refund(order.orderId,49,'111','9999'));await webhook(success(order.orderId));expect(row(order.orderId).status).toBe('CAPTURED');expect(row(order.orderId).refunded_minor).toBe(0);expect(balance()).toBe(2);
 });
 it('never restores revoked or deleted-account access through a late success event',async()=>{
  const order=await create();sqlite.prepare('UPDATE payments SET access_revoked_at=? WHERE id=?').run(stamp(),row(order.orderId).id);await webhook(success(order.orderId));expect(balance()).toBe(0);
  const second=await create();sqlite.prepare("INSERT INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES('customer','admin',?,'deleted@example.invalid')").run(stamp());await webhook(success(second.orderId,'222'));expect(balance()).toBe(0);expect(sqlite.prepare('SELECT COUNT(*) n FROM subscriptions').get()?.n).toBe(0);
 });
 it('exposes provider references in admin and member history without exposing another member purchases',async()=>{
  const order=await create();await webhook(success(order.orderId));const admin=(await (await request('/v1/manage/payments','admin')).json() as any).data.items;expect(admin[0]).toMatchObject({provider:'CASHFREE',provider_order_id:order.orderId,provider_payment_id:'1453995084705707520'});
  const own=(await (await request('/v1/me/subscriptions','customer')).json() as any).data;expect(own[0]).toMatchObject({orderId:order.orderId,paymentId:'1453995084705707520',provider:'CASHFREE'});expect((await (await request('/v1/me/subscriptions','owner')).json() as any).data).toHaveLength(0);
 });
});


describe('recoverable payment checks and device eligibility',()=>{
 it('restores only the signed-in account unresolved orders in the current environment',async()=>{
   const order=await create();
   const result=await request('/v1/me/payment-orders','customer');expect(result.status).toBe(200);
   const data=(await result.json() as any).data;
   expect(data.map((r:any)=>r.id)).toContain(order.orderId);
   expect(JSON.stringify(data)).not.toContain('paymentSessionId');expect(JSON.stringify(data)).not.toContain('fixture_cashfree_secret');
   expect((await (await request('/v1/me/payment-orders','owner')).json() as any).data).toEqual([]);
   expect((await request('/v1/me/payment-orders','')).status).toBe(401);
   sqlite.prepare("UPDATE payments SET status='FAILED' WHERE provider_order_id=?").run(order.orderId);
   expect((await (await request('/v1/me/payment-orders','customer')).json() as any).data).toEqual([]);
 });
 it('keeps a recoverable order without granting credits when verification fails',async()=>{
   const order=await create();upstream.mockRejectedValue(new Error('Network timeout'));
   expect((await request(`/v1/payments/${order.orderId}/status`,'customer')).status).toBe(503);
   expect(row(order.orderId).status).toBe('CREATED');
   expect(sqlite.prepare("SELECT COUNT(*) n FROM credit_lots WHERE source='PURCHASE'").get()?.n).toBe(0);
   expect((await (await request('/v1/me/payment-orders','customer')).json() as any).data).toHaveLength(1);
   expect((await request(`/v1/payments/${order.orderId}/status`,'owner')).status).toBe(404);
 });
 it.each([
   ['desktop','windows','edge','Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537 Edg/130'],
   ['mobile','android','chrome','Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile Safari/537'],
 ])('queries %s eligibility with server amount, and never creates or captures a payment',async(device,os,browser,ua)=>{
   const order=await create();let query:any,headers:any;
   upstream.mockImplementation(async(url:any,options:any)=>{
     expect(String(url)).toContain('/eligibility/payment_methods');query=JSON.parse(options.body);headers=options.headers;
     return Response.json([{entity_type:'payment_methods',entity_value:'upi',eligibility:device==='mobile',entity_details:{private_value:'never exposed'}}]);
   });
   const response=await request(`/v1/payments/${order.orderId}/methods`,'customer','GET',undefined,{'user-agent':ua});
   expect(response.status).toBe(200);const data=(await response.json() as any).data;
   expect(data).toEqual({device,methods:[{method:'upi',eligible:device==='mobile'}]});
   expect(query).toEqual({queries:{amount:order.amount/100}});
   expect(headers['x-client-device']).toBe(device);expect(headers['x-client-os']).toBe(os);expect(headers['x-client-browser']).toBe(browser);
   expect(headers['x-client-rendering-type']).toBe(device==='mobile'?'mweb':undefined);
   expect(row(order.orderId).status).toBe('CREATED');
   expect((await request(`/v1/payments/${order.orderId}/methods`,'owner')).status).toBe(404);
 });
 it('fails safely on malformed eligibility and mismatched environment',async()=>{
   const order=await create();upstream.mockResolvedValue(Response.json({secret:'not exposed'}));
   const response=await request(`/v1/payments/${order.orderId}/methods`,'customer');expect(response.status).toBe(503);expect(await response.text()).not.toContain('not exposed');
   env.CASHFREE_MODE='production';expect((await request(`/v1/payments/${order.orderId}/methods`,'customer')).status).toBe(409);
 });
});
