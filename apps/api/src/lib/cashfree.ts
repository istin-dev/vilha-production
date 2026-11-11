import { ownerPlanPurchasable } from './ownerPack';
import {webhookText} from './requestBody';
import type { Context } from 'hono';
import type { Env,Variables } from '../types';
import { cashfreeConfigured,checkoutAvailable } from './paymentAvailability';
import { id,now,rateLimit,sha256,timingSafeEqual } from './security';

type AppContext=Context<{Bindings:Env;Variables:Variables}>;
const VERSION='2026-01-01';
export function amountMinor(value:unknown):number|null {
  if(typeof value!=='number'&&typeof value!=='string')return null;
  if(typeof value==='string'&&!/^\d+(\.\d{1,2})?$/.test(value))return null;
  const number=Number(value),minor=Math.round(number*100);
  return Number.isFinite(number)&&Number.isSafeInteger(minor)&&minor>0&&Math.abs(number*100-minor)<0.00001?minor:null;
}
export async function cashfreeSignature(secret:string,timestamp:string,raw:string){
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(timestamp+raw)));
  return btoa(String.fromCharCode(...bytes));
}
async function providerRequest(env:Env,path:string,options:RequestInit={}) {
  if(!cashfreeConfigured(env))throw new Error('CASHFREE_NOT_CONFIGURED');
  const origin=env.CASHFREE_MODE==='production'?'https://api.cashfree.com/pg':'https://sandbox.cashfree.com/pg';
  const response=await fetch(origin+path,{...options,signal:options.signal??AbortSignal.timeout(15000),headers:{'x-api-version':VERSION,'x-client-id':env.CASHFREE_APP_ID!,'x-client-secret':env.CASHFREE_SECRET_KEY!,'content-type':'application/json',...options.headers}});
  if(!response.ok)throw new Error(`CASHFREE_HTTP_${response.status}`);
  return response.json<any>();
}
function sameMode(env:Env,payment:any){return payment.provider==='CASHFREE'&&payment.cashfree_mode===env.CASHFREE_MODE;}

/** Parse a User-Agent string into the Cashfree x-client-* device/os/browser triple. */
function detectClientDevice(userAgent:string){
  const ua=userAgent.toLowerCase();
  const device=/ipad|tablet/.test(ua)?'tablet':/mobile|iphone|android/.test(ua)?'mobile':'desktop';
  const os=/iphone|ipad/.test(ua)?'ios':/android/.test(ua)?'android':/windows/.test(ua)?'windows':/macintosh|mac os/.test(ua)?'macos':/linux/.test(ua)?'linux':'others';
  const browser=/edg\//.test(ua)?'edge':/firefox/.test(ua)?'firefox':/chrome|crios/.test(ua)?'chrome':/safari/.test(ua)?'safari':'others';
  return {device,os,browser};
}
/** Cashfree x-client-* headers required for eligible payment method resolution (UPI QR on desktop, wallets, etc). */
function clientDeviceHeaders(client:{device:string;os:string;browser:string}):Record<string,string>{
  return {'x-client-device':client.device,'x-client-os':client.os,'x-client-browser':client.browser,...(client.device==='mobile'?{'x-client-rendering-type':'mweb'}:{})};
}

/** Read-only provider eligibility query. It cannot enable a merchant payment channel. */
export async function cashfreeMethods(env:Env,amount:number,userAgent:string){
  const client=detectClientDevice(userAgent);
  const result=await providerRequest(env,'/eligibility/payment_methods',{
    method:'POST',signal:AbortSignal.timeout(7500),
    headers:clientDeviceHeaders(client),
    body:JSON.stringify({queries:{amount:amount/100}}),
  });
  if(!Array.isArray(result)||result.some(row=>typeof row?.entity_value!=='string'||typeof row?.eligibility!=='boolean'))throw new Error('CASHFREE_INVALID_ELIGIBILITY');
  return {device:client.device,methods:result.map(row=>({method:row.entity_value,eligible:row.eligibility}))};
}
function validReference(value:unknown){return (typeof value==='string'&&/^\d+$/.test(value))||(typeof value==='number'&&Number.isSafeInteger(value)&&value>0);}
function validPayment(payment:any,order:any,attempt:any){
  return order?.order_id===payment.provider_order_id && order.order_currency==='INR' && amountMinor(order.order_amount)===payment.amount_minor
    && attempt?.payment_status==='SUCCESS' && attempt.payment_currency==='INR' && amountMinor(attempt.payment_amount)===payment.amount_minor
    && validReference(attempt.cf_payment_id);
}
function refundState(db:D1Database,paymentId:string,stamp:string){return [
  db.prepare("UPDATE payments SET refunded_minor=MIN(amount_minor,(SELECT COALESCE(SUM(r.amount_minor),0) FROM cashfree_refunds r WHERE r.payment_id=payments.id AND r.cf_payment_id=payments.provider_payment_id)),updated_at=? WHERE id=?").bind(stamp,paymentId),
  db.prepare("UPDATE payments SET status='REFUNDED' WHERE id=? AND provider_payment_id IS NOT NULL AND refunded_minor>=amount_minor").bind(paymentId),
  db.prepare("UPDATE subscriptions SET status='REFUNDED',updated_at=? WHERE payment_id=? AND EXISTS(SELECT 1 FROM payments WHERE id=? AND status='REFUNDED')").bind(stamp,paymentId,paymentId),
  db.prepare("UPDATE credit_lots SET revoked_at=COALESCE(revoked_at,?) WHERE payment_id=? AND EXISTS(SELECT 1 FROM payments WHERE id=? AND status='REFUNDED')").bind(stamp,paymentId,paymentId)
];}
// Unique subscription/payment and credit-lot/payment keys make activation atomic
// and idempotent across webhook retries and browser status reconciliation.
async function capture(db:D1Database,payment:any,attempt:any){
  const stamp=now(),paymentRef=String(attempt.cf_payment_id);
  const expires=new Date(new Date(stamp).getTime()+payment.purchased_days*86400000).toISOString();
  await db.batch([
    db.prepare("UPDATE payments SET provider_payment_id=?,status='CAPTURED',updated_at=? WHERE id=? AND provider='CASHFREE' AND status NOT IN ('CAPTURED','REFUNDED') AND access_revoked_at IS NULL").bind(paymentRef,stamp,payment.id),
    ...refundState(db,payment.id,stamp),
    db.prepare(`INSERT OR IGNORE INTO subscriptions(id,user_uid,plan_id,payment_id,allowance_total,starts_at,expires_at,status,created_at,updated_at,purchased_name,purchased_mode)
      SELECT ?,p.user_uid,p.plan_id,p.id,p.purchased_limit,?,?,'ACTIVE',?,?,p.purchased_name,p.purchased_mode FROM payments p JOIN users u ON u.firebase_uid=p.user_uid
      WHERE p.id=? AND p.status='CAPTURED' AND p.provider_payment_id=? AND p.access_revoked_at IS NULL AND u.status='ACTIVE'
      AND NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=p.user_uid)`)
      .bind(id(),stamp,expires,stamp,stamp,payment.id,paymentRef),
    db.prepare(`INSERT OR IGNORE INTO credit_lots(id,user_uid,payment_id,source,total,remaining,expires_at,created_at)
      SELECT 'purchase-'||p.id,p.user_uid,p.id,'PURCHASE',s.allowance_total,s.allowance_total,s.expires_at,? FROM payments p JOIN subscriptions s ON s.payment_id=p.id
      WHERE p.id=? AND p.status='CAPTURED' AND p.access_revoked_at IS NULL AND s.status='ACTIVE' AND s.purchased_mode='PROPERTY_CREDITS'`)
      .bind(stamp,payment.id)
  ]);
}
async function recordRefund(db:D1Database,payment:any,refund:any){
  const minor=amountMinor(refund?.refund_amount),ref=String(refund?.cf_refund_id||''),payRef=String(refund?.cf_payment_id||'');
  if(!minor||minor>payment.amount_minor||refund.order_id!==payment.provider_order_id||refund.refund_currency!=='INR'||!validReference(refund.cf_refund_id)||!validReference(refund.cf_payment_id))throw new Error('CASHFREE_INVALID_REFUND');
  const previous=await db.prepare('SELECT payment_id,cf_payment_id,amount_minor FROM cashfree_refunds WHERE cf_refund_id=?').bind(ref).first<any>();
  if(previous&&(previous.payment_id!==payment.id||previous.cf_payment_id!==payRef||previous.amount_minor!==minor))throw new Error('CASHFREE_REFUND_CONFLICT');
  const stamp=now();await db.batch([
    db.prepare('INSERT OR IGNORE INTO cashfree_refunds(cf_refund_id,payment_id,cf_payment_id,amount_minor,created_at) VALUES(?,?,?,?,?)').bind(ref,payment.id,payRef,minor,stamp),
    ...refundState(db,payment.id,stamp)
  ]);
}

export async function reconcileCashfreeRefunds(env:Env,payment:any){
  if(!sameMode(env,payment)||!cashfreeConfigured(env)||payment.status!=='CAPTURED'||payment.access_revoked_at||!payment.provider_payment_id)return;
  const stamp=now(),reserved=await env.DB.prepare('UPDATE payments SET provider_checked_at=? WHERE id=? AND (provider_checked_at IS NULL OR provider_checked_at<?)')
    .bind(stamp,payment.id,new Date(Date.now()-5000).toISOString()).run();
  if(!reserved.meta.changes)return;
  const refunds=await providerRequest(env,'/orders/'+encodeURIComponent(payment.provider_order_id)+'/refunds');
  if(!Array.isArray(refunds))throw new Error('CASHFREE_INVALID_REFUNDS');
  for(const refund of refunds)if(refund.refund_status==='SUCCESS')await recordRefund(env.DB,payment,refund);
}

/** Bounded, rotating retries work even if the browser closes or a webhook is missed. */
export async function runCashfreeMaintenance(env:Env){
  if(!cashfreeConfigured(env))return {selected:0,checked:0,failed:0,configured:false};
  const orders=await env.DB.prepare(`SELECT p.* FROM payments p JOIN users u ON u.firebase_uid=p.user_uid
    WHERE p.provider='CASHFREE' AND p.cashfree_mode=? AND p.status IN ('CREATED','AUTHORIZED','CAPTURED')
    AND p.access_revoked_at IS NULL AND u.status='ACTIVE' AND NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=p.user_uid)
    AND p.created_at>=? ORDER BY COALESCE(p.provider_checked_at,''),p.created_at LIMIT 8`)
    .bind(env.CASHFREE_MODE,new Date(Date.now()-90*86400000).toISOString()).all<any>();
  let checked=0,failed=0;const errors:Record<string,number>={};
  for(const order of orders.results){try{if(order.status==='CAPTURED')await reconcileCashfreeRefunds(env,order);else await reconcileCashfree(env,order);checked++;}catch(error){failed++;const code=String(error).match(/CASHFREE_[A-Z_]+(?:\d{3})?/)?.[0]??'RECONCILIATION_ERROR';errors[code]=(errors[code]??0)+1;}}
  return {selected:orders.results.length,checked,failed,configured:true,errors};
}
export async function createCashfreeOrder(c:AppContext){
  if(!checkoutAvailable(c.env))return c.json({error:{code:'PAYMENTS_UNAVAILABLE',message:'Online purchases are currently unavailable'}},503);
  const limit=await rateLimit(c,'cashfree-order',10,60000);if(!limit.allowed)return c.json({error:{message:'Please wait a moment before trying checkout again.'}},429);
  const body=await c.req.json<{planId?:unknown;propertyId?:unknown}>().catch(()=>null);
  if(typeof body?.planId!=='string')return c.json({error:{message:'Choose a valid credit pack.'}},400);
  const plan=await c.env.DB.prepare("SELECT * FROM plans WHERE id=? AND archived_at IS NULL AND active=1 AND price_minor>0 AND access_mode IN ('PROPERTY_CREDITS','LISTING_ALLOWANCE')").bind(body.planId).first<any>();
  if(!plan)return c.json({error:{message:'Paid plan not found'}},404);
  if(plan.access_mode==='LISTING_ALLOWANCE'){
    const offered=await ownerPlanPurchasable(c.env.DB,plan.id);
    if(!offered)return c.json({error:{message:'Owner plans are not available right now'}},409);
  }
  const user=await c.env.DB.prepare("SELECT firebase_uid,email,display_name,phone FROM users WHERE firebase_uid=? AND status='ACTIVE'").bind(c.get('user').uid).first<any>();
  if(!user||!/^[6-9]\d{9}$/.test(user.phone||''))return c.json({error:{code:'PHONE_REQUIRED',message:'Add your 10-digit mobile number before checkout.'}},409);
  const returnOrigin=c.env.PAYMENT_RETURN_ORIGIN;
  if(!returnOrigin||!/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(returnOrigin))return c.json({error:{message:'Checkout return address is not configured'}},503);
  // An owner paying from the listing form returns to that listing, and only if it is theirs.
  const returningListing=plan.access_mode==='LISTING_ALLOWANCE'&&typeof body.propertyId==='string'&&/^[\w-]{1,100}$/.test(body.propertyId)
    ?await c.env.DB.prepare('SELECT id FROM properties WHERE id=? AND owner_uid=?').bind(body.propertyId,user.firebase_uid).first<{id:string}>():null;
  const paymentId=id(),orderId='vilha_'+paymentId.replaceAll('-',''),stamp=now();
  const returnPath=returningListing?`/list-property?edit=${encodeURIComponent(returningListing.id)}&cashfree_order_id=${orderId}`:`/plans?cashfree_order_id=${orderId}`;
  // The legacy NOT NULL column retains a namespaced compatibility marker only.
  // Canonical Cashfree IDs always live in provider_order_id/provider_payment_id.
  await c.env.DB.prepare(`INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,purchased_name,purchased_mode,purchased_days,purchased_limit,provider,provider_order_id,cashfree_mode)
    VALUES(?,?,?,?,?,'INR','CREATED',?,?,?,?,?,?,?,'CASHFREE',?,?)`)
    .bind(paymentId,user.firebase_uid,plan.id,'cashfree:'+orderId,plan.price_minor,orderId,stamp,stamp,plan.name,plan.access_mode,plan.duration_days,plan.access_mode==='PROPERTY_CREDITS'?plan.credit_limit:plan.listing_allowance,orderId,c.env.CASHFREE_MODE).run();
  try{
    const client=detectClientDevice(c.req.header('user-agent')||'');
    const order=await providerRequest(c.env,'/orders',{method:'POST',headers:{'x-idempotency-key':paymentId,...clientDeviceHeaders(client)},body:JSON.stringify({
      order_id:orderId,order_amount:plan.price_minor/100,order_currency:'INR',
      customer_details:{customer_id:user.firebase_uid,customer_name:user.display_name,customer_email:user.email,customer_phone:user.phone},
      order_meta:{return_url:`${returnOrigin}${returnPath}`,notify_url:new URL(c.req.url).origin+'/v1/payments/cashfree/webhook'},
      order_note:`Vilha ${plan.name}: ${plan.access_mode==='PROPERTY_CREDITS'?plan.credit_limit+' property credits':plan.listing_allowance+' listings'}`
    })});
    if(order.order_id!==orderId||order.order_currency!=='INR'||amountMinor(order.order_amount)!==plan.price_minor||typeof order.payment_session_id!=='string'||!order.payment_session_id)throw new Error('CASHFREE_INVALID_ORDER');
    return c.json({data:{provider:'CASHFREE',orderId,paymentSessionId:order.payment_session_id,mode:c.env.CASHFREE_MODE,amount:plan.price_minor,currency:'INR'}});
  }catch{
    // A network timeout may leave an order at the provider; keep its recorded ID
    // available for reconciliation rather than treating a timeout as non-payment.
    return c.json({error:{code:'CHECKOUT_UNAVAILABLE',message:'Checkout could not open. Please try again shortly.'}},502);
  }
}
export async function reconcileCashfree(env:Env,payment:any,timeoutMs=15000){
  const signal=AbortSignal.timeout(timeoutMs);
  if(!sameMode(env,payment)||!cashfreeConfigured(env)||payment.access_revoked_at||payment.status==='REFUNDED'||payment.status==='CAPTURED')return;
  const stamp=now();
  // Status polling is read-only at Cashfree and throttled per persisted order.
  const reserved=await env.DB.prepare("UPDATE payments SET provider_checked_at=? WHERE id=? AND (provider_checked_at IS NULL OR provider_checked_at<?)")
    .bind(stamp,payment.id,new Date(Date.now()-5000).toISOString()).run();
  if(!reserved.meta.changes)return;
  const order=await providerRequest(env,'/orders/'+encodeURIComponent(payment.provider_order_id),{signal});
  if(order.order_id!==payment.provider_order_id||order.order_currency!=='INR'||amountMinor(order.order_amount)!==payment.amount_minor)throw new Error('CASHFREE_ORDER_MISMATCH');
  if(order.order_status==='PAID'){
    const attempts=await providerRequest(env,'/orders/'+encodeURIComponent(payment.provider_order_id)+'/payments',{signal});
    if(!Array.isArray(attempts))throw new Error('CASHFREE_INVALID_PAYMENTS');
    const successful=attempts.find(attempt=>validPayment(payment,order,attempt));
    if(successful)await capture(env.DB,payment,successful);
  }else if(['EXPIRED','TERMINATED'].includes(order.order_status))await env.DB.prepare("UPDATE payments SET status='FAILED',updated_at=? WHERE id=? AND status IN ('CREATED','AUTHORIZED')").bind(stamp,payment.id).run();
}

export async function cashfreeWebhook(c:AppContext){
  if(!cashfreeConfigured(c.env))return c.json({error:{message:'Webhook is not configured'}},503);
  const timestamp=c.req.header('x-webhook-timestamp')||'',signature=c.req.header('x-webhook-signature')||'';
  if(!/^\d{10,16}$/.test(timestamp)||!/^[-A-Za-z0-9+/]{43}=$/.test(signature))return c.json({error:{message:'Invalid signature'}},400);
  const raw=await webhookText(c);
  if(raw.length>131072||!/^\d{10,16}$/.test(timestamp)||!timingSafeEqual(signature,await cashfreeSignature(c.env.CASHFREE_SECRET_KEY!,timestamp,raw)))return c.json({error:{message:'Invalid signature'}},400);
  let event:any;try{event=JSON.parse(raw)}catch{return c.json({error:{message:'Invalid payload'}},400)}
  if(!event||typeof event!=='object'||Array.isArray(event)||typeof event.type!=='string')return c.json({error:{message:'Invalid payload'}},400);
  // Cashfree's signed dashboard connectivity test has no merchant order.
  // Acknowledge it without creating a payment, subscription or credit lot.
  if(event.type==='WEBHOOK'&&event.data?.test_object)return c.json({ok:true,test:true});
  const refund=event.type==='REFUND_STATUS_WEBHOOK'?event.data?.refund:null,order=event.data?.order;
  const orderId=refund?.order_id||order?.order_id;
  const payment=typeof orderId==='string'?await c.env.DB.prepare("SELECT * FROM payments WHERE provider='CASHFREE' AND provider_order_id=?").bind(orderId).first<any>():null;
  if(!payment||!sameMode(c.env,payment))return c.json({error:{message:'Unknown payment order'}},400);
  const hash=await sha256(raw),eventId='cashfree:'+hash,stamp=now();
  const prior=await c.env.DB.prepare('SELECT processing_status FROM payment_events WHERE event_id=?').bind(eventId).first<{processing_status:string}>();
  if(prior?.processing_status==='PROCESSED'||prior?.processing_status==='IGNORED')return c.json({ok:true,duplicate:true});
  await c.env.DB.prepare("INSERT OR IGNORE INTO payment_events(event_id,event_type,payment_id,payload_sha256,processing_status,received_at) VALUES(?,?,?,?,'RECEIVED',?)").bind(eventId,String(event.type).slice(0,100),payment.id,hash,stamp).run();
  if(event.type==='PAYMENT_SUCCESS_WEBHOOK'){
    if(!validPayment(payment,order,event.data?.payment))return c.json({error:{message:'Payment details do not match the order'}},400);
    await capture(c.env.DB,payment,event.data.payment);
  }else if(refund?.refund_status==='SUCCESS'){
    try{await recordRefund(c.env.DB,payment,refund);}catch(error){
      if(String(error).includes('CASHFREE_INVALID_REFUND'))return c.json({error:{message:'Refund details do not match the order'}},400);
      if(String(error).includes('CASHFREE_REFUND_CONFLICT'))return c.json({error:{message:'Conflicting refund reference'}},409);
      throw error;
    }
  }else{
    // Failed/dropped attempts are not terminal orders: the same order may succeed.
    await c.env.DB.prepare("UPDATE payment_events SET processing_status='IGNORED',processed_at=? WHERE event_id=?").bind(stamp,eventId).run();return c.json({ok:true,ignored:true});
  }
  await c.env.DB.prepare("UPDATE payment_events SET processing_status='PROCESSED',processed_at=? WHERE event_id=?").bind(stamp,eventId).run();
  return c.json({ok:true});
}
