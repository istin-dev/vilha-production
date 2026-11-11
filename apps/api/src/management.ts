import {enquiries} from './lib/enquiries';
import {referrals} from './lib/referrals';
import {adminTools,paging} from './lib/adminTools';
import {cleanupUnusedR2,deleteR2,migrateD1Photos,photoResponse} from './lib/photoStore';
import { deleteFirebaseUser, firebaseAdminConfigured } from './lib/firebaseAdmin';
import {runCashfreeMaintenance} from './lib/cashfree';
import {rateLimit,listingMutationGuard} from './lib/security';
import {ownerMutationLimits} from './lib/uploadLimits';
import {checkoutAvailable} from './lib/paymentAvailability';
import {OWNER_FEE_PLAN_ID} from './lib/ownerPack';
import { Hono } from 'hono';
import type { Env, Variables } from './types';
import { authenticate, requireRole, now, id, sha256 } from './lib/security';
import { PHOTO_CATEGORIES } from './lib/access';
import { decodeAmenities, decodeNearby, decodeOpenSides } from './lib/db';

export const management=new Hono<{Bindings:Env;Variables:Variables}>();
management.use('/v1/manage/*',authenticate,requireRole('ADMIN'));
management.use('/v1/workspace/*',authenticate);
management.route('/',enquiries);
management.route('/',referrals);
management.route('/',adminTools);
management.use('/v1/workspace/listings/*',listingMutationGuard,ownerMutationLimits);
management.use('/v1/manage/users/:uid/*',async(c,next)=>{
 if(c.req.method==='DELETE'){await next();return;}
 if(await c.env.DB.prepare('SELECT 1 FROM account_deletions WHERE user_uid=?').bind(c.req.param('uid')).first())return c.json({error:{message:'This account is being deleted or has been deleted.'}},409);
 await next();
});
management.delete('/v1/manage/users/:uid',async c=>{
 const uid=c.req.param('uid'),actor=c.get('user').uid;
 if(uid===actor)return c.json({error:{message:'You cannot delete your own administrator account.'}},409);
 const target=await c.env.DB.prepare('SELECT role FROM users WHERE firebase_uid=?').bind(uid).first<{role:string}>();
 if(!target)return c.json({error:{message:'User not found.'}},404);
 if(target.role==='ADMIN')return c.json({error:{message:'Administrator accounts cannot be deleted from People.'}},409);
 const body=await c.req.json<{confirmUid?:string}>().catch(()=>null);
 if(body?.confirmUid!==uid)return c.json({error:{message:'Confirm the selected user before deleting.'}},400);
 const previous=await c.env.DB.prepare('SELECT state FROM account_deletions WHERE user_uid=?').bind(uid).first<{state:string}>();
 if(previous?.state==='COMPLETE')return c.json({data:{deleted:true,firebaseDeleted:true,duplicate:true}});
 if(!firebaseAdminConfigured(c.env))return c.json({error:{code:'FIREBASE_ADMIN_UNAVAILABLE',message:'Firebase account deletion is not configured. No account changes were made.'}},503);
 const stamp=now(),replacement=`deleted-${await sha256(uid)}@deleted.vilha.invalid`;
 await c.env.DB.prepare("INSERT OR IGNORE INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES(?,?,?,?)").bind(uid,actor,stamp,replacement).run();
 try{await deleteFirebaseUser(c.env,uid);}catch{return c.json({error:{code:'FIREBASE_DELETE_PENDING',message:'Firebase deletion could not finish. This account is blocked and its listings are archived. Use Retry deletion to finish removing it from both systems.'}},502);}
 await c.env.DB.prepare("UPDATE account_deletions SET state='COMPLETE',completed_by_uid=?,completed_at=? WHERE user_uid=? AND state='PENDING'").bind(actor,now(),uid).run();
 return c.json({data:{deleted:true,firebaseDeleted:true,historyRetained:true}});
});

// Only the main admin can make a member an administrator or remove administrator access.
management.patch('/v1/manage/users/:uid/admin',async c=>{
 const actor=c.get('user').uid,uid=c.req.param('uid');
 const me=await c.env.DB.prepare('SELECT is_main_admin FROM users WHERE firebase_uid=?').bind(actor).first<{is_main_admin:number}>();
 if(me?.is_main_admin!==1)return c.json({error:{code:'MAIN_ADMIN_REQUIRED',message:'Only the main admin can change who is an administrator.'}},403);
 const body=await c.req.json<{admin?:unknown}>().catch(()=>null);
 if(typeof body?.admin!=='boolean')return c.json({error:{message:'Choose whether this member should be an administrator.'}},400);
 if(uid===actor)return c.json({error:{message:'You cannot change your own administrator access.'}},409);
 const target=await c.env.DB.prepare('SELECT role,status,is_main_admin,(SELECT COUNT(*) FROM properties p WHERE p.owner_uid=u.firebase_uid) listings FROM users u WHERE firebase_uid=?').bind(uid).first<{role:string;status:string;is_main_admin:number;listings:number}>();
 if(!target)return c.json({error:{message:'User not found.'}},404);
 if(target.is_main_admin===1)return c.json({error:{message:'The main admin cannot be changed here.'}},409);
 const stamp=now(),epoch=Math.floor(Date.now()/1000);
 if(body.admin){
  if(target.role==='ADMIN')return c.json({data:{role:'ADMIN',unchanged:true}});
  if(target.status!=='ACTIVE')return c.json({error:{message:'Unblock this account before making it an administrator.'}},409);
  await c.env.DB.batch([
   c.env.DB.prepare("UPDATE users SET role='ADMIN',listing_restricted=0,updated_at=? WHERE firebase_uid=? AND role!='ADMIN' AND status='ACTIVE'").bind(stamp,uid),
   c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'ADMIN_GRANTED','user',?,?,?)").bind(id(),actor,uid,JSON.stringify({from:target.role}),stamp),
  ]);
  return c.json({data:{role:'ADMIN'}});
 }
 if(target.role!=='ADMIN')return c.json({data:{role:target.role,unchanged:true}});
 // Former admins keep owner tools if they have listings; their current sessions must sign in again.
 const role=target.listings>0?'OWNER':'CUSTOMER';
 await c.env.DB.batch([
  c.env.DB.prepare("UPDATE users SET role=?,sessions_valid_after=?,updated_at=? WHERE firebase_uid=? AND role='ADMIN' AND is_main_admin=0").bind(role,epoch,stamp,uid),
  c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'ADMIN_REVOKED','user',?,?,?)").bind(id(),actor,uid,JSON.stringify({to:role}),stamp),
 ]);
 return c.json({data:{role}});
});

management.post('/v1/manage/users/:uid/credits',async c=>{
 const body=await c.req.json<{operationId?:string;action?:string;amount?:number;reason?:string}>().catch(()=>null);
 if(!body||typeof body.operationId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.operationId)||!['ADD','REMOVE'].includes(body.action??'')||!Number.isInteger(body.amount)||body.amount!<1||body.amount!>1000||body.reason!==undefined&&(typeof body.reason!=='string'||body.reason.length>500))return c.json({error:{message:'Choose add or remove and enter 1 to 1000 whole credits.'}},400);
 const uid=c.req.param('uid'),actor=c.get('user').uid,reason=body.reason?.trim()||'Admin credit adjustment',delta=body.action==='ADD'?body.amount!:-body.amount!;
 const target=await c.env.DB.prepare('SELECT role FROM users WHERE firebase_uid=?').bind(uid).first<{role:string}>();
 if(!target)return c.json({error:{message:'Customer account not found.'}},404);
 if(target.role==='ADMIN')return c.json({error:{message:'Choose a customer or owner account to adjust credits.'}},409);
 let changed=false;
 try{const result=await c.env.DB.prepare('INSERT OR IGNORE INTO credit_adjustments(id,user_uid,actor_uid,delta,reason,created_at) VALUES(?,?,?,?,?,?)').bind(body.operationId,uid,actor,delta,reason,now()).run();changed=Boolean(result.meta.changes);}
 catch(error){if(String(error).includes('INSUFFICIENT_ADJUSTMENT_CREDITS'))return c.json({error:{code:'INSUFFICIENT_CREDITS',message:'This customer has fewer available credits than the amount you want to remove. Refresh their balance and try again.'}},409);throw error}
 const saved=await c.env.DB.prepare('SELECT user_uid,actor_uid,delta,reason FROM credit_adjustments WHERE id=?').bind(body.operationId).first<any>();
 if(!saved||saved.user_uid!==uid||saved.actor_uid!==actor||saved.delta!==delta||saved.reason!==reason)return c.json({error:{code:'OPERATION_CONFLICT',message:'This adjustment reference was already used. Close this form and try again.'}},409);
 const balance=await c.env.DB.prepare('SELECT COALESCE(SUM(remaining),0) n FROM credit_lots WHERE user_uid=? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)').bind(uid,now()).first<{n:number}>();
 return c.json({data:{availableCredits:balance?.n??0,adjustmentId:body.operationId,duplicate:!changed}});
});

management.get('/v1/manage/unlocks',async c=>{
 const search=(c.req.query('search')??'').trim().slice(0,120),status=c.req.query('status')??'';
 if(status&&!['LOCKED','UNLOCKED','REMOVED'].includes(status))return c.json({error:{message:'Choose a valid unlock status.'}},400);
 const page=Math.max(1,Math.min(1000000,Math.floor(Number(c.req.query('page')))||1)),limit=Math.max(1,Math.min(100,Math.floor(Number(c.req.query('limit')))||25));
 // LOCKED/UNLOCKED cover live listings; REMOVED gathers unlocks on listings customers can no longer open.
 const where=`(?='' OR instr(lower(u.email||' '||u.display_name||' '||p.title||' '||p.locality||' '||p.slug),lower(?))>0) AND (?='' OR (?='LOCKED' AND g.locked_at IS NOT NULL AND p.state='APPROVED') OR (?='UNLOCKED' AND g.locked_at IS NULL AND p.state='APPROVED') OR (?='REMOVED' AND p.state!='APPROVED'))`;
 const bindings=[search,search,status,status,status,status];
 const [rows,count]=await Promise.all([
 c.env.DB.prepare(`SELECT g.*,COALESCE(g.last_unlocked_at,g.created_at) unlocked_at,u.display_name user_name,u.email user_email,u.phone user_phone,u.role user_role,
 p.title,p.slug,p.locality,p.property_type,p.price_minor,p.state property_state,p.free_preview,p.credit_cost,p.owner_uid,
 ou.display_name owner_name FROM property_unlocks g JOIN users u ON u.firebase_uid=g.user_uid JOIN properties p ON p.id=g.property_id JOIN users ou ON ou.firebase_uid=p.owner_uid
 WHERE ${where} ORDER BY COALESCE(g.last_unlocked_at,g.created_at) DESC,g.user_uid,g.property_id LIMIT ? OFFSET ?`).bind(...bindings,limit,(page-1)*limit).all(),
 c.env.DB.prepare(`SELECT COUNT(*) n FROM property_unlocks g JOIN users u ON u.firebase_uid=g.user_uid JOIN properties p ON p.id=g.property_id WHERE ${where}`).bind(...bindings).first<{n:number}>()]);
 return c.json({data:{items:rows.results,total:count?.n??0,page,limit}});
});
management.post('/v1/manage/users/:uid/unlocks/:propertyId/lock',async c=>{
 const body=await c.req.json<{version?:number}>().catch(()=>null);
 if(!Number.isInteger(body?.version)||body!.version!<1)return c.json({error:{message:'Refresh the unlock record and try again.'}},400);
 const uid=c.req.param('uid'),pid=c.req.param('propertyId');
 const grant=await c.env.DB.prepare('SELECT g.unlock_version,g.locked_at,p.owner_uid,u.role FROM property_unlocks g JOIN properties p ON p.id=g.property_id JOIN users u ON u.firebase_uid=g.user_uid WHERE g.user_uid=? AND g.property_id=?').bind(uid,pid).first<any>();
 if(!grant)return c.json({error:{message:'Property unlock not found.'}},404);
 if(grant.role==='ADMIN'||grant.owner_uid===uid)return c.json({error:{message:'This account manages the listing and already has owner or administrator access.'}},409);
 if(grant.unlock_version!==body!.version)return c.json({error:{code:'UNLOCK_CHANGED',message:'This user has unlocked the property again. Refresh the record before locking it.'}},409);
 const result=await c.env.DB.prepare('UPDATE property_unlocks SET locked_at=?,locked_by_uid=? WHERE user_uid=? AND property_id=? AND unlock_version=? AND locked_at IS NULL').bind(now(),c.get('user').uid,uid,pid,body!.version!).run();
 const current=await c.env.DB.prepare('SELECT locked_at FROM property_unlocks WHERE user_uid=? AND property_id=?').bind(uid,pid).first<{locked_at:string|null}>();
 if(!current?.locked_at)return c.json({error:{code:'UNLOCK_CHANGED',message:'This unlock changed. Refresh the record and try again.'}},409);
 return c.json({data:{locked:true,creditsRefunded:0,duplicate:!result.meta.changes}});
});

management.post('/v1/manage/users/:uid/unlocks/:propertyId/restore',async c=>{
 const body=await c.req.json<{version?:number}>().catch(()=>null);
 if(!Number.isInteger(body?.version)||body!.version!<1)return c.json({error:{message:'Refresh the unlock record and try again.'}},400);
 const uid=c.req.param('uid'),pid=c.req.param('propertyId'),actor=c.get('user').uid,version=body!.version!;
 const grant=await c.env.DB.prepare('SELECT unlock_version,locked_at,unlocked_by_uid FROM property_unlocks WHERE user_uid=? AND property_id=?').bind(uid,pid).first<any>();
 if(!grant)return c.json({error:{message:'Property unlock not found.'}},404);
 if(!grant.locked_at&&grant.unlock_version===version+1&&grant.unlocked_by_uid===actor)return c.json({data:{unlocked:true,creditsCharged:0,creditsRefunded:0,duplicate:true}});
 if(grant.unlock_version!==version||!grant.locked_at)return c.json({error:{code:'UNLOCK_CHANGED',message:'This access record changed. Refresh it before restoring access.'}},409);
 const result=await c.env.DB.prepare('UPDATE property_unlocks SET locked_at=NULL,locked_by_uid=NULL,unlocked_by_uid=?,unlock_version=unlock_version+1,last_unlocked_at=? WHERE user_uid=? AND property_id=? AND unlock_version=? AND locked_at IS NOT NULL').bind(actor,now(),uid,pid,version).run();
 if(!result.meta.changes)return c.json({error:{code:'UNLOCK_CHANGED',message:'This access record changed. Refresh it before restoring access.'}},409);
 return c.json({data:{unlocked:true,creditsCharged:0,creditsRefunded:0,duplicate:false}});
});

management.get('/v1/workspace/config',async c=>{const rows=await c.env.DB.prepare("SELECT key,value_json FROM settings WHERE key IN ('owner_free_quota','max_property_images','customer_free_unlocks')").all<{key:string;value_json:string}>();return c.json({data:Object.fromEntries(rows.results.map(r=>[r.key,JSON.parse(r.value_json)]))})});

// Server-side search and pages, so every listing stays reachable however many there are.
management.get('/v1/manage/listings',async c=>{
  const {page,limit,offset,search}=paging(c),state=c.req.query('state')??'';
  if(state&&!['DRAFT','PENDING_REVIEW','APPROVED','REJECTED','ARCHIVED'].includes(state))return c.json({error:{message:'Choose a valid listing status.'}},400);
  const match="(?='' OR instr(lower(p.title||' '||p.locality||' '||u.email||' '||u.display_name||' '||COALESCE(u.phone,'')||' '||p.slug||' '||p.id),lower(?))>0)";
  const [rows,count,states]=await Promise.all([
   c.env.DB.prepare(`SELECT p.*,u.display_name owner_name,u.email owner_email,u.phone owner_phone,(SELECT COUNT(*) FROM property_images i WHERE i.property_id=p.id AND i.status!='DELETED') photo_count,(SELECT COUNT(*) FROM listing_reports r WHERE r.property_id=p.id AND r.status='OPEN') open_reports FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE (?='' OR p.state=?) AND ${match} ORDER BY p.updated_at DESC,p.id LIMIT ? OFFSET ?`).bind(state,state,search,search,limit,offset).all(),
   c.env.DB.prepare(`SELECT COUNT(*) n FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE (?='' OR p.state=?) AND ${match}`).bind(state,state,search,search).first<{n:number}>(),
   c.env.DB.prepare(`SELECT p.state,COUNT(*) n FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE ${match} GROUP BY p.state`).bind(search,search).all<{state:string;n:number}>()]);
  return c.json({data:{items:rows.results,total:count?.n??0,page,limit,counts:Object.fromEntries(states.results.map(r=>[r.state,r.n]))}});
});
management.get('/v1/manage/users',async c=>{
 const {page,limit,offset,search}=paging(c),status=c.req.query('status')??'',role=c.req.query('role')??'';
 if(status&&!['ACTIVE','BLOCKED'].includes(status)||role&&!['CUSTOMER','OWNER','ADMIN'].includes(role))return c.json({error:{message:'Choose a valid filter.'}},400);
 const where="NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=u.firebase_uid AND d.state='COMPLETE') AND (?='' OR u.status=?) AND (?='' OR u.role=?) AND (?='' OR instr(lower(u.display_name||' '||u.email||' '||COALESCE(u.phone,'')||' '||u.firebase_uid),lower(?))>0)";
 const bindings=[status,status,role,role,search,search];
 const [rows,count]=await Promise.all([
  c.env.DB.prepare(`SELECT firebase_uid,email,display_name,phone,role,status,listing_restricted,is_main_admin,created_at,EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=u.firebase_uid AND d.state='PENDING') deletion_pending,COALESCE((SELECT SUM(remaining) FROM credit_lots l WHERE l.user_uid=u.firebase_uid AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0) available_credits,(SELECT COUNT(*) FROM properties p WHERE p.owner_uid=u.firebase_uid AND p.state='APPROVED') approved_listing_count,(SELECT COUNT(*) FROM properties p WHERE p.owner_uid=u.firebase_uid AND p.state!='ARCHIVED') listing_count FROM users u WHERE ${where} ORDER BY created_at DESC,firebase_uid LIMIT ? OFFSET ?`).bind(...bindings,limit,offset).all(),
  c.env.DB.prepare(`SELECT COUNT(*) n FROM users u WHERE ${where}`).bind(...bindings).first<{n:number}>()]);
 return c.json({data:{items:rows.results,total:count?.n??0,page,limit}});
});
management.get('/v1/manage/payments',async c=>{
 const {page,limit,offset,search}=paging(c),status=c.req.query('status')??'';
 if(status&&!/^[A-Z_]{3,30}$/.test(status))return c.json({error:{message:'Choose a valid status.'}},400);
 const where="(?='' OR p.status=?) AND (?='' OR instr(lower(u.email||' '||u.display_name||' '||COALESCE(u.phone,'')||' '||COALESCE(p.provider_order_id,p.razorpay_order_id,'')||' '||COALESCE(p.provider_payment_id,p.razorpay_payment_id,'')||' '||COALESCE(p.purchased_name,pl.name)),lower(?))>0)";
 const bindings=[status,status,search,search];
 const [rows,count,statuses]=await Promise.all([
  c.env.DB.prepare(`SELECT p.id,p.amount_minor,p.status,p.provider,p.refunded_minor,p.razorpay_order_id,p.razorpay_payment_id,COALESCE(p.provider_order_id,p.razorpay_order_id) provider_order_id,COALESCE(p.provider_payment_id,p.razorpay_payment_id) provider_payment_id,p.created_at,u.email,u.firebase_uid user_uid,COALESCE(p.purchased_name,pl.name) plan_name FROM payments p JOIN users u ON u.firebase_uid=p.user_uid JOIN plans pl ON pl.id=p.plan_id WHERE ${where} ORDER BY p.created_at DESC,p.id LIMIT ? OFFSET ?`).bind(...bindings,limit,offset).all(),
  c.env.DB.prepare(`SELECT COUNT(*) n FROM payments p JOIN users u ON u.firebase_uid=p.user_uid JOIN plans pl ON pl.id=p.plan_id WHERE ${where}`).bind(...bindings).first<{n:number}>(),
  c.env.DB.prepare('SELECT DISTINCT status FROM payments ORDER BY status').all<{status:string}>()]);
 return c.json({data:{items:rows.results,total:count?.n??0,page,limit,statuses:statuses.results.map(r=>r.status)}});
});
management.post('/v1/manage/payments/reconcile',async c=>{
 const limit=await rateLimit(c,'admin-payment-reconcile',2,60000);if(!limit.allowed)return c.json({error:{message:'Please wait a minute before checking again.'}},429);
 const result=await runCashfreeMaintenance(c.env);if(!result.configured)return c.json({error:{message:'Cashfree credentials are not configured.'}},503);
 return c.json({data:result});
});
management.get('/v1/manage/subscriptions',async c=>{
 const {page,limit,offset,search}=paging(c);
 const where="(?='' OR instr(lower(u.email||' '||p.name),lower(?))>0)";
 const [rows,count]=await Promise.all([
  c.env.DB.prepare(`SELECT s.id,s.starts_at,s.expires_at,s.status,u.email,p.name plan_name FROM subscriptions s JOIN users u ON u.firebase_uid=s.user_uid JOIN plans p ON p.id=s.plan_id WHERE ${where} ORDER BY s.created_at DESC,s.id LIMIT ? OFFSET ?`).bind(search,search,limit,offset).all(),
  c.env.DB.prepare(`SELECT COUNT(*) n FROM subscriptions s JOIN users u ON u.firebase_uid=s.user_uid JOIN plans p ON p.id=s.plan_id WHERE ${where}`).bind(search,search).first<{n:number}>()]);
 return c.json({data:{items:rows.results,total:count?.n??0,page,limit}});
});
management.get('/v1/manage/activity',async c=>{
 const {page,limit,offset,search}=paging(c);
 const where="(?='' OR instr(lower(a.action||' '||a.target_type||' '||COALESCE(a.target_id,'')||' '||COALESCE(u.email,'')),lower(?))>0)";
 const [rows,count]=await Promise.all([
  c.env.DB.prepare(`SELECT a.id,a.action,a.target_type,a.target_id,a.created_at,u.email actor_email FROM audit_logs a LEFT JOIN users u ON u.firebase_uid=a.actor_uid WHERE ${where} ORDER BY a.created_at DESC,a.id LIMIT ? OFFSET ?`).bind(search,search,limit,offset).all(),
  c.env.DB.prepare(`SELECT COUNT(*) n FROM audit_logs a LEFT JOIN users u ON u.firebase_uid=a.actor_uid WHERE ${where}`).bind(search,search).first<{n:number}>()]);
 return c.json({data:{items:rows.results,total:count?.n??0,page,limit}});
});
// Photo storage: how many photos are still in D1, and moving them to R2 in small batches.
management.get('/v1/manage/storage',async c=>{
 const [d1,r2]=await Promise.all([
  c.env.DB.prepare('SELECT COUNT(*) n,COALESCE(SUM(length(data)),0) bytes FROM property_image_data').first<{n:number;bytes:number}>(),
  c.env.DB.prepare("SELECT COUNT(*) n,COALESCE(SUM(bytes),0) bytes FROM property_images WHERE status!='DELETED' AND (staging_key LIKE 'r2/%' OR public_key LIKE 'r2/%')").first<{n:number;bytes:number}>(),
 ]);
 // Where the photos come from, so admins can see why the total is higher than what is public.
 const groups=await c.env.DB.prepare("SELECT CASE p.state WHEN 'APPROVED' THEN 'live' WHEN 'ARCHIVED' THEN 'archived' ELSE 'notPublished' END grp,COUNT(*) n FROM property_images i JOIN properties p ON p.id=i.property_id WHERE i.status!='DELETED' GROUP BY grp").all<{grp:string;n:number}>();
 const breakdown={live:0,notPublished:0,archived:0} as Record<string,number>;for(const g of groups.results)breakdown[g.grp]=g.n;
 return c.json({data:{r2Connected:Boolean(c.env.PHOTOS),d1Photos:d1?.n??0,d1Bytes:d1?.bytes??0,r2Photos:r2?.n??0,r2Bytes:r2?.bytes??0,breakdown}});
});
management.post('/v1/manage/storage/cleanup',async c=>{
 if(!c.env.PHOTOS)return c.json({error:{code:'R2_NOT_CONNECTED',message:'R2 photo storage is not connected.'}},409);
 const result=await cleanupUnusedR2(c);
 await c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'UNUSED_PHOTOS_REMOVED','storage','photos',?,?)").bind(id(),c.get('user').uid,JSON.stringify(result),now()).run();
 return c.json({data:result});
});
management.post('/v1/manage/storage/migrate-photos',async c=>{
 if(!c.env.PHOTOS)return c.json({error:{code:'R2_NOT_CONNECTED',message:'R2 photo storage is not connected.'}},409);
 const body=await c.req.json<{limit?:unknown}>().catch(()=>null);
 const limit=Number.isInteger(body?.limit)?Math.min(25,Math.max(1,body!.limit as number)):10;
 const result=await migrateD1Photos(c,limit);
 const stamp=now();
 if(result.moved||result.failed)await c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PHOTOS_MOVED_TO_R2','storage','photos',?,?)").bind(id(),c.get('user').uid,JSON.stringify(result),stamp).run();
 return c.json({data:result});
});

management.get('/v1/manage/settings',async c=>{const rows=await c.env.DB.prepare("SELECT key,value_json FROM settings WHERE key NOT IN ('free_owner_contact_limit','intro_validity_days','customer_free_unlocks')").all<{key:string;value_json:string}>();return c.json({data:Object.fromEntries(rows.results.map(r=>[r.key,JSON.parse(r.value_json)]))})});
management.patch('/v1/manage/settings',async c=>{
  const body=await c.req.json<Record<string,unknown>>().catch(()=>null);if(!body)return c.json({error:{message:'Invalid settings'}},400);
  const ranges:Record<string,[number,number]>={contact_retention_days:[30,3650],max_owner_drafts:[1,1000],max_owner_listings:[1,10000],max_owner_upload_bytes:[1400000,8000000000],max_total_upload_bytes:[1400000,1000000000000],initial_property_credits:[0,1000],owner_free_quota:[1,1000],owner_listing_fee_minor:[100,10000000],free_photo_count:[0,10],max_property_images:[1,10]};
  for(const [key,value] of Object.entries(body)){if(key==='site_notice'){if(typeof value!=='string'||value.length>300)return c.json({error:{message:'Keep the site notice under 300 characters.'}},400)}else if(key==='site_notice_tone'){if(!['info','warning'].includes(value as string))return c.json({error:{message:'Choose a notice style.'}},400)}else if(key==='public_cover_photo'||key==='owner_listing_limit_enabled'||key==='owner_pack_enabled'||key==='site_notice_enabled'){if(typeof value!=='boolean')return c.json({error:{message:`Invalid value for ${key}.`}},400)}else if(key==='district'){if(typeof value!=='string'||value.trim().length<2||value.length>100)return c.json({error:{message:'Enter a valid district name.'}},400)}else if(!Object.hasOwn(ranges,key)||!ranges[key]||typeof value!=='number'||!Number.isInteger(value)||value<ranges[key][0]||value>ranges[key][1])return c.json({error:{message:`Invalid value for ${key}.`}},400)}
  if(body.owner_pack_enabled===true||body.owner_listing_limit_enabled===true){
   // The two owner payment modes charge at different moments, so together they could charge one listing twice.
   const stored=await c.env.DB.prepare("SELECT key,value_json FROM settings WHERE key IN ('owner_pack_enabled','owner_listing_limit_enabled')").all<{key:string;value_json:string}>();
   const current=(key:string)=>body[key]===undefined?stored.results.find(row=>row.key===key)?.value_json==='true':body[key]===true;
   if(current('owner_pack_enabled')&&current('owner_listing_limit_enabled'))return c.json({error:{message:'The listing fee cannot be on together with the old listing limit.'}},409);
   if(body.owner_pack_enabled===true){
    if(!checkoutAvailable(c.env))return c.json({error:{message:'Online payments are not active, so owners could not pay the listing fee.'}},409);
    if(body.owner_listing_fee_minor===undefined&&!await c.env.DB.prepare("SELECT 1 FROM settings WHERE key='owner_listing_fee_minor'").first())return c.json({error:{message:'Enter the listing fee first.'}},400);
   }
  }
  const stamp=now();
  // The fee is charged through one hidden plan so it uses the normal payment records.
  const feePlan=typeof body.owner_listing_fee_minor==='number'?[c.env.DB.prepare("INSERT INTO plans(id,name,description,price_minor,currency,listing_allowance,duration_days,active,created_at,updated_at,access_mode,credit_limit) VALUES(?,'Listing fee','Fee to submit one property listing',?,'INR',1,365,1,?,?,'LISTING_ALLOWANCE',NULL) ON CONFLICT(id) DO UPDATE SET price_minor=excluded.price_minor,active=1,archived_at=NULL,updated_at=excluded.updated_at").bind(OWNER_FEE_PLAN_ID,body.owner_listing_fee_minor,stamp,stamp)]:[];
  try{await c.env.DB.batch([...feePlan,...Object.entries(body).map(([key,value])=>c.env.DB.prepare('INSERT INTO settings(key,value_json,updated_by_uid,updated_at) VALUES(?,?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_by_uid=excluded.updated_by_uid,updated_at=excluded.updated_at').bind(key,JSON.stringify(typeof value==='string'?value.trim():value),c.get('user').uid,stamp)),c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'SETTINGS_UPDATED','settings','marketplace',?,?)").bind(id(),c.get('user').uid,JSON.stringify(body),stamp)]);}catch(error){throw error}return c.json({data:{updated:true}});
});
management.get('/v1/manage/plans',async c=>{const rows=await c.env.DB.prepare("SELECT id,name,description,price_minor,duration_days,active,access_mode,listing_allowance,credit_limit,(SELECT COUNT(*) FROM payments WHERE plan_id=plans.id) purchases FROM plans WHERE archived_at IS NULL AND id!='owner-listing-fee' AND access_mode IN ('LISTING_ALLOWANCE','PROPERTY_CREDITS') ORDER BY access_mode,price_minor").all();return c.json({data:rows.results})});
management.patch('/v1/manage/plans/:id',async c=>{
  const body=await c.req.json<any>().catch(()=>null);if(!body||typeof body.name!=='string'||body.name.trim().length<2||body.name.length>100||typeof body.description!=='string'||body.description.length>1000||!Number.isInteger(body.priceMinor)||body.priceMinor<0||body.priceMinor>10000000||!Number.isInteger(body.durationDays)||body.durationDays<1||body.durationDays>36500||typeof body.active!=='boolean')return c.json({error:{message:'Enter a valid plan name, price and duration.'}},400);
  const plan=await c.env.DB.prepare('SELECT access_mode FROM plans WHERE id=? AND archived_at IS NULL').bind(c.req.param('id')).first<{access_mode:string}>();if(!plan)return c.json({error:{message:'Plan not found'}},404);if(plan.access_mode==='LIMITED_PROPERTIES'&&(body.priceMinor!==0||!body.active))return c.json({error:{message:'Free Explorer must remain free and active.'}},400);
  if(plan.access_mode!=='LIMITED_PROPERTIES'&&body.priceMinor<100)return c.json({error:{message:'Paid plans must cost at least ₹1.'}},400);
  if(c.req.param('id')===OWNER_FEE_PLAN_ID)return c.json({error:{message:'Change the listing fee in Settings.'}},409);
  if(plan.access_mode==='LISTING_ALLOWANCE'&&body.listingAllowance!==undefined&&(!Number.isInteger(body.listingAllowance)||body.listingAllowance<1||body.listingAllowance>1000))return c.json({error:{message:'Listings included must be between 1 and 1000.'}},400);
  if(plan.access_mode==='PROPERTY_CREDITS'&&(!Number.isInteger(body.creditLimit)||body.creditLimit<1||body.creditLimit>1000))return c.json({error:{message:'Property credits must be between 1 and 1000.'}},400);
  const stamp=now();await c.env.DB.batch([c.env.DB.prepare('UPDATE plans SET name=?,description=?,price_minor=?,duration_days=?,active=?,listing_allowance=CASE WHEN access_mode=\'LISTING_ALLOWANCE\' AND ? IS NOT NULL THEN ? ELSE listing_allowance END,credit_limit=COALESCE(?,credit_limit),updated_at=? WHERE id=?').bind(body.name.trim(),body.description,body.priceMinor,body.durationDays,body.active?1:0,body.listingAllowance??null,body.listingAllowance??null,body.creditLimit??null,stamp,c.req.param('id')),c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'PLAN_UPDATED','plan',?,?)").bind(id(),c.get('user').uid,c.req.param('id'),stamp)]);return c.json({data:{updated:true}});
});
management.patch('/v1/manage/listings/:id',async c=>{
  const body=await c.req.json<{action?:string;reason?:string}>().catch(()=>({action:'',reason:''}));const listing=await c.env.DB.prepare('SELECT state,owner_uid FROM properties WHERE id=?').bind(c.req.param('id')).first<{state:string;owner_uid:string}>();if(!listing)return c.json({error:{message:'Listing not found'}},404);
  if(body.action==='restore'&&await c.env.DB.prepare('SELECT 1 FROM account_deletions WHERE user_uid=?').bind(listing.owner_uid).first())return c.json({error:{message:'Listings belonging to a deleted account cannot be restored.'}},409);
  const state=body.action==='archive'?'ARCHIVED':body.action==='return'?'REJECTED':body.action==='restore'&&listing.state==='ARCHIVED'?'PENDING_REVIEW':null;
  if(!state)return c.json({error:{message:'Invalid listing action'}},400);if(body.action==='return'&&(!body.reason||body.reason.trim().length<5))return c.json({error:{message:'Add a reason of at least five characters.'}},400);
  const stamp=now();await c.env.DB.batch([c.env.DB.prepare('UPDATE properties SET state=?,rejection_reason=?,updated_at=? WHERE id=?').bind(state,body.action==='return'?body.reason!.trim().slice(0,1000):null,stamp,c.req.param('id')),c.env.DB.prepare('INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,?,?,?,?,?)').bind(id(),c.get('user').uid,`LISTING_${body.action!.toUpperCase()}`,'property',c.req.param('id'),JSON.stringify({reason:body.reason||''}),stamp)]);return c.json({data:{state}});
});

management.get('/v1/workspace/listings/:id',async c=>{
  const user=c.get('user');const row=await c.env.DB.prepare('SELECT p.*,u.phone owner_phone,u.email owner_email,u.display_name owner_name FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND (p.owner_uid=? OR ?=1)').bind(c.req.param('id'),user.uid,user.role==='ADMIN'?1:0).first<any>();if(!row)return c.json({error:{message:'Listing not found'}},404);
  const images=await c.env.DB.prepare("SELECT id,status,content_type,width,height,category,free_visible FROM property_images WHERE property_id=? AND status!='DELETED' ORDER BY sort_order,id").bind(row.id).all();return c.json({data:{...row,open_sides:decodeOpenSides(row.open_sides),amenities:decodeAmenities(row.amenities),nearby:decodeNearby(row.nearby),images:images.results}});
});
management.get('/v1/workspace/images/:id',async c=>{
  const user=c.get('user');const row=await c.env.DB.prepare("SELECT i.content_type,i.staging_key,i.public_key FROM property_images i JOIN properties p ON p.id=i.property_id WHERE i.id=? AND i.status!='DELETED' AND (p.owner_uid=? OR ?=1)").bind(c.req.param('id'),user.uid,user.role==='ADMIN'?1:0).first<any>();if(!row)return c.json({error:{message:'Photo not found'}},404);
  const headers={'content-type':row.content_type,'cache-control':'private, no-store','x-content-type-options':'nosniff'};
  void headers;const response=await photoResponse(c,{id:c.req.param('id'),content_type:row.content_type},row.public_key||row.staging_key);return response??c.json({error:{message:'Photo unavailable'}},404);
});
management.delete('/v1/workspace/listings/:id/images/:imageId',async c=>{
  const user=c.get('user');const row=await c.env.DB.prepare("SELECT id FROM properties WHERE id=? AND owner_uid=? AND state IN ('DRAFT','REJECTED')").bind(c.req.param('id'),user.uid).first();if(!row)return c.json({error:{message:'Save the listing as a draft before changing photos.'}},409);
  const image=await c.env.DB.prepare('SELECT staging_key,public_key FROM property_images WHERE id=? AND property_id=?').bind(c.req.param('imageId'),c.req.param('id')).first<{staging_key:string|null;public_key:string|null}>();
  await c.env.DB.batch([c.env.DB.prepare('DELETE FROM property_image_data WHERE image_id IN (SELECT id FROM property_images WHERE id=? AND property_id=?)').bind(c.req.param('imageId'),c.req.param('id')),c.env.DB.prepare("UPDATE property_images SET status='DELETED',updated_at=? WHERE id=? AND property_id=?").bind(now(),c.req.param('imageId'),c.req.param('id'))]);
  if(image)await deleteR2(c,[image.staging_key,image.public_key]);return c.json({data:{removed:true}});
});
management.get('/v1/workspace/enquiries',async c=>{const u=c.get('user');const rows=await c.env.DB.prepare('SELECT e.*,p.title,p.slug,cu.display_name customer_name,ou.display_name owner_name FROM enquiries e JOIN properties p ON p.id=e.property_id JOIN users cu ON cu.firebase_uid=e.customer_uid JOIN users ou ON ou.firebase_uid=e.owner_uid WHERE ((e.customer_uid=? AND e.customer_deleted_at IS NULL) OR (e.owner_uid=? AND e.owner_deleted_at IS NULL)) ORDER BY e.updated_at DESC LIMIT 100').bind(u.uid,u.uid).all();return c.json({data:rows.results})});
management.patch('/v1/workspace/enquiries/:id',async c=>{const body=await c.req.json<{status?:string}>();if(!['OPEN','REPLIED','CLOSED'].includes(body.status||''))return c.json({error:{message:'Invalid status'}},400);const result=await c.env.DB.prepare('UPDATE enquiries SET status=?,updated_at=? WHERE id=? AND owner_uid=? AND owner_deleted_at IS NULL').bind(body.status,now(),c.req.param('id'),c.get('user').uid).run();if(!result.meta.changes)return c.json({error:{message:'Enquiry not found'}},404);return c.json({data:{updated:true}})});
management.get('/v1/workspace/unlocked',async c=>{const rows=await c.env.DB.prepare("SELECT p.id,p.title,p.slug,p.locality,p.property_type,p.price_minor,g.created_at FROM property_unlocks g JOIN properties p ON p.id=g.property_id WHERE g.user_uid=? AND g.locked_at IS NULL AND p.state='APPROVED' ORDER BY g.created_at DESC").bind(c.get('user').uid).all();return c.json({data:rows.results})});
management.get('/v1/manage/messages',async c=>{const rows=await c.env.DB.prepare('SELECT id,name,email,phone,topic,message,status,retention_hold,created_at FROM contact_messages ORDER BY status=\'HANDLED\',created_at DESC LIMIT 200').all();return c.json({data:rows.results})});
management.patch('/v1/manage/messages/:id',async c=>{
 const body=await c.req.json<{status?:string;retentionHold?:boolean}>();
 if(body.status!==undefined&&!['NEW','HANDLED'].includes(body.status)||body.retentionHold!==undefined&&typeof body.retentionHold!=='boolean'||body.status===undefined&&body.retentionHold===undefined)return c.json({error:{message:'Choose a valid message status or retention hold.'}},400);
 const stamp=now(),result=await c.env.DB.prepare('UPDATE contact_messages SET status=COALESCE(?,status),retention_hold=COALESCE(?,retention_hold),updated_at=? WHERE id=?').bind(body.status??null,body.retentionHold===undefined?null:body.retentionHold?1:0,stamp,c.req.param('id')).run();
 if(!result.meta.changes)return c.json({error:{message:'Message not found'}},404);
 await c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'CONTACT_MESSAGE_UPDATED','contact_message',?,?,?)").bind(id(),c.get('user').uid,c.req.param('id'),JSON.stringify(body),stamp).run();
 return c.json({data:{updated:true}});
});

// Create a paid plan for customers (unlimited property access) or owners (extra listings).
management.post('/v1/manage/plans',async c=>{
  const body=await c.req.json<any>().catch(()=>null);
  const audience=body?.audience==='OWNER'?'OWNER':body?.audience==='CUSTOMER'?'CUSTOMER':null;
  if(!body||!audience||typeof body.name!=='string'||body.name.trim().length<2||body.name.length>100||typeof body.description!=='string'||body.description.length>1000||!Number.isInteger(body.priceMinor)||body.priceMinor<100||body.priceMinor>10000000||!Number.isInteger(body.durationDays)||body.durationDays<1||body.durationDays>3650)return c.json({error:{message:'Enter a name, a price of at least ₹1 and a validity of 1–3650 days.'}},400);
  const allowance=audience==='OWNER'?body.listingAllowance:1;
  if(!Number.isInteger(allowance)||allowance<1||allowance>1000)return c.json({error:{message:'Listings included must be between 1 and 1000.'}},400);
  if(audience==='CUSTOMER'&&(!Number.isInteger(body.creditLimit)||body.creditLimit<1||body.creditLimit>1000))return c.json({error:{message:'Set a property credit amount of 1?1000.'}},400);
  const planId=`plan-${crypto.randomUUID().slice(0,8)}`,stamp=now();
  await c.env.DB.batch([
    c.env.DB.prepare("INSERT INTO plans(id,name,description,price_minor,currency,listing_allowance,duration_days,active,created_at,updated_at,access_mode,credit_limit) VALUES(?,?,?,?,'INR',?,?,?,?,?,?,?)").bind(planId,body.name.trim(),body.description.trim(),body.priceMinor,allowance,body.durationDays,body.active===false?0:1,stamp,stamp,audience==='OWNER'?'LISTING_ALLOWANCE':'PROPERTY_CREDITS',audience==='CUSTOMER'?body.creditLimit:null),
    c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PLAN_CREATED','plan',?,?,?)").bind(id(),c.get('user').uid,planId,JSON.stringify({name:body.name.trim(),audience,priceMinor:body.priceMinor}),stamp),
  ]);
  return c.json({data:{id:planId}},201);
});

// Delete a plan that has never been purchased. Purchased plans keep their history and can only be turned off.
management.delete('/v1/manage/plans/:id',async c=>{
  if(c.req.param('id')===OWNER_FEE_PLAN_ID)return c.json({error:{message:'Change the listing fee in Settings.'}},409);
  const plan=await c.env.DB.prepare('SELECT access_mode,(SELECT COUNT(*) FROM payments WHERE plan_id=plans.id)+(SELECT COUNT(*) FROM subscriptions WHERE plan_id=plans.id) uses FROM plans WHERE id=?').bind(c.req.param('id')).first<{access_mode:string;uses:number}>();
  if(!plan)return c.json({error:{message:'Plan not found'}},404);
  if(plan.access_mode==='LIMITED_PROPERTIES')return c.json({error:{message:'The free plan cannot be deleted. Change the number of free properties in Settings.'}},400);
  if(plan.uses>0)return c.json({error:{code:'PLAN_IN_USE',message:'This plan has been purchased, so its records must be kept. Turn it off instead of deleting it.'}},409);
  const stamp=now();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM plans WHERE id=?').bind(c.req.param('id')),
    c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'PLAN_DELETED','plan',?,?)").bind(id(),c.get('user').uid,c.req.param('id'),stamp),
  ]);
  return c.json({data:{deleted:true}});
});

// Choose which published properties are free to view for every signed-in member.
management.patch('/v1/manage/listings/:id/free',async c=>{
  const body:{free?:unknown}=await c.req.json<{free?:unknown}>().catch(()=>({}));
  if(typeof body.free!=='boolean')return c.json({error:{message:'Invalid value'}},400);
  const listing=await c.env.DB.prepare('SELECT state FROM properties WHERE id=?').bind(c.req.param('id')).first<{state:string}>();
  if(!listing)return c.json({error:{message:'Listing not found'}},404);
  if(body.free){
    if(listing.state!=='APPROVED')return c.json({error:{message:'Only published listings can be free to view.'}},409);
  }
  const stamp=now();
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE properties SET free_preview=?,updated_at=updated_at WHERE id=?').bind(body.free?1:0,c.req.param('id')),
    c.env.DB.prepare('INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,?,\'property\',?,?)').bind(id(),c.get('user').uid,body.free?'LISTING_MADE_FREE':'LISTING_FREE_REMOVED',c.req.param('id'),stamp),
  ]);
  return c.json({data:{free:body.free}});
});

management.patch('/v1/manage/listings/:id/credits',async c=>{
 const body=await c.req.json<{creditCost?:number}>().catch(()=>({creditCost:undefined}));
 if(!Number.isInteger(body.creditCost)||body.creditCost!<1||body.creditCost!>1000)return c.json({error:{message:'Enter a property cost from 1 to 1000 credits.'}},400);
 const stamp=now(),pid=c.req.param('id');
 const exists=await c.env.DB.prepare('SELECT 1 FROM properties WHERE id=?').bind(pid).first();if(!exists)return c.json({error:{message:'Property not found'}},404);
 await c.env.DB.batch([c.env.DB.prepare('UPDATE properties SET credit_cost=? WHERE id=?').bind(body.creditCost!,pid),c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PROPERTY_CREDIT_COST_UPDATED','property',?,?,?)").bind(id(),c.get('user').uid,pid,JSON.stringify(body),stamp)]);
 return c.json({data:{creditCost:body.creditCost}});
});

// Stop (or allow again) a member from creating and editing listings, without blocking their account.
management.patch('/v1/manage/users/:uid/listing',async c=>{
  const body:{restricted?:unknown}=await c.req.json<{restricted?:unknown}>().catch(()=>({}));
  if(typeof body.restricted!=='boolean')return c.json({error:{message:'Invalid value'}},400);
  const stamp=now();
  const result=await c.env.DB.prepare("UPDATE users SET listing_restricted=?,updated_at=? WHERE firebase_uid=? AND role!='ADMIN'").bind(body.restricted?1:0,stamp,c.req.param('uid')).run();
  if(!result.meta.changes)return c.json({error:{message:'Member not found'}},404);
  await c.env.DB.prepare('INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,?,\'user\',?,?)').bind(id(),c.get('user').uid,body.restricted?'USER_LISTING_RESTRICTED':'USER_LISTING_ALLOWED',c.req.param('uid'),stamp).run();
  return c.json({data:{restricted:body.restricted}});
});

// Permanently delete a listing and everything attached to it (photos, enquiries, saves). Admin only; audited.
management.delete('/v1/manage/listings/:id',async c=>{
  const pid=c.req.param('id');
  const listing=await c.env.DB.prepare('SELECT title,owner_uid,state FROM properties WHERE id=?').bind(pid).first<{title:string;owner_uid:string;state:string}>();
  if(!listing)return c.json({error:{message:'Listing not found'}},404);
  const images=await c.env.DB.prepare('SELECT staging_key,public_key FROM property_images WHERE property_id=?').bind(pid).all<{staging_key:string;public_key:string|null}>();
  const stamp=now();
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM enquiries WHERE property_id=?').bind(pid),
    c.env.DB.prepare('DELETE FROM property_image_data WHERE image_id IN (SELECT id FROM property_images WHERE property_id=?)').bind(pid),
    c.env.DB.prepare('DELETE FROM property_images WHERE property_id=?').bind(pid),
    c.env.DB.prepare('DELETE FROM favourites WHERE property_id=?').bind(pid),
    c.env.DB.prepare('DELETE FROM property_access_grants WHERE property_id=?').bind(pid),
    c.env.DB.prepare('DELETE FROM listing_reports WHERE property_id=?').bind(pid),
    c.env.DB.prepare('DELETE FROM property_views WHERE property_id=?').bind(pid),
    c.env.DB.prepare('DELETE FROM admin_promotions WHERE property_id=?').bind(pid),
    c.env.DB.prepare('DELETE FROM properties WHERE id=?').bind(pid),
    c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'LISTING_DELETED','property',?,?,?)").bind(id(),c.get('user').uid,pid,JSON.stringify({title:listing.title,ownerUid:listing.owner_uid,state:listing.state,photos:images.results.length}),stamp),
  ]);
  // Photos stored in R2 (when enabled) are removed after the database rows; D1-stored photos were deleted above.
  if(c.env.PHOTOS){const keys=images.results.flatMap(i=>[i.staging_key,i.public_key]).filter((k):k is string=>typeof k==='string'&&!k.startsWith('database/')&&!k.startsWith('d1/'));if(keys.length)await c.env.PHOTOS.delete(keys).catch(()=>undefined)}
  return c.json({data:{deleted:true}});
});

management.patch('/v1/manage/listings/:id/images/:imageId/visibility',async c=>{
  const body=await c.req.json<{freeVisible?:unknown}>().catch(()=>({freeVisible:undefined}));
  if(body.freeVisible!==null&&typeof body.freeVisible!=='boolean')return c.json({error:{message:'Choose free, unlocked property only, or default.'}},400);
  const result=await c.env.DB.prepare("UPDATE property_images SET free_visible=?,updated_at=? WHERE id=? AND property_id=? AND status!='DELETED'")
    .bind(body.freeVisible===null?null:body.freeVisible?1:0,now(),c.req.param('imageId'),c.req.param('id')).run();
  if(!result.meta.changes)return c.json({error:{message:'Photo not found'}},404);
  await c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'PHOTO_VISIBILITY_CHANGED','image',?,?,?)")
    .bind(id(),c.get('user').uid,c.req.param('imageId'),JSON.stringify(body),now()).run();
  return c.json({data:{updated:true}});
});
management.patch('/v1/workspace/listings/:id/images/:imageId/category',async c=>{
  const body=await c.req.json<{category?:string}>().catch(()=>({category:''}));
  if(!PHOTO_CATEGORIES.includes(body.category as any))return c.json({error:{message:'Invalid photo category'}},400);
  const property=await c.env.DB.prepare('SELECT property_type FROM properties WHERE id=? AND owner_uid=?').bind(c.req.param('id'),c.get('user').uid).first<{property_type:string}>();
  if(property&&(property.property_type==='Plot'?!['LAND','OTHER'].includes(body.category??''):body.category==='LAND'))return c.json({error:{message:'Choose a photo category appropriate for this property type.'}},400);
  const result=await c.env.DB.prepare("UPDATE property_images SET category=?,updated_at=? WHERE id=? AND property_id=? AND owner_uid=? AND status!='DELETED' AND EXISTS(SELECT 1 FROM properties WHERE id=? AND state IN ('DRAFT','REJECTED'))")
    .bind(body.category,now(),c.req.param('imageId'),c.req.param('id'),c.get('user').uid,c.req.param('id')).run();
  if(!result.meta.changes)return c.json({error:{message:'Editable photo not found'}},404);
  return c.json({data:{updated:true}});
});
