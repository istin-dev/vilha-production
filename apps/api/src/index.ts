import {jsonObjectBody,RequestBodyError,webhookText} from './lib/requestBody';
import {stripImageMetadata,InvalidImageContainer} from './lib/imageMetadata';
import {photoResponse,r2Key} from './lib/photoStore';
import { ownerMutationLimits,readLimitedBody,uploadSafetyError } from './lib/uploadLimits';
import { createCashfreeOrder,cashfreeWebhook,reconcileCashfree,runCashfreeMaintenance,cashfreeMethods } from './lib/cashfree';
import { checkoutAvailable } from './lib/paymentAvailability';
import { claimOwnerPack,OWNER_FEE_PLAN_ID,OWNER_PACK_REQUIRED,ownerListingFee,ownerPackEnabled,ownerPackRemaining,ownerPlanPurchasable } from './lib/ownerPack';
import { LAND_COLUMNS, landDetails, landRequired, LAND_TYPES, ROAD_ACCESS, LAND_DIRECTIONS, BOUNDARIES, APPROVALS, UTILITIES } from './lib/land';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import type { Env, Variables } from './types';
import { z } from 'zod';
import { authenticate, verifiedEmailRequired, adminMfaRequired, requireVerifiedEmail, listingMutationGuard, verifyTurnstile, hmacHex, id, now, optionalAuthenticate, rateLimit, RateLimiter, requireRole, sha256, slugify, timingSafeEqual } from './lib/security';
import { district, encodeOpenSides, EXTRA_COLUMNS, extraDetails, publicProperty } from './lib/db';
import { enquiryInput, propertyInput, reviewInput } from './lib/validation';
import { imageSize, MIN_IMAGE_SIDE } from './lib/images';
import { management } from './management';
import { recordView } from './lib/adminTools';
import { accessSummary, propertyAccess, freePhoto, isCoverPhoto, PHOTO_CATEGORIES, readSetting, unlockProperty } from './lib/access';

const DETAIL_COLUMNS=[...EXTRA_COLUMNS,...LAND_COLUMNS];
type AppEnv={Bindings:Env;Variables:Variables};
const app=new Hono<AppEnv>();

async function setting(db:D1Database,key:string){const row=await db.prepare('SELECT value_json FROM settings WHERE key=?').bind(key).first<{value_json:string}>();return row?JSON.parse(row.value_json):undefined}

async function freePropertyIds(db:D1Database){
 const rows=await db.prepare("SELECT id FROM properties WHERE state='APPROVED' AND free_preview=1 AND property_type IN ('House','Plot')").all<{id:string}>();return {ids:new Set(rows.results.map(r=>r.id)),limit:rows.results.length};
}
async function listingPhotos(c:Context<AppEnv>,row:any,eligible=false,freeIds?:Set<string>,preloaded?:any[],adminLocked?:boolean){
  const ids=freeIds??(await freePropertyIds(c.env.DB)).ids;
  const restricted=adminLocked??(await propertyAccess(c,row.id,row)).adminLocked;
  const images=preloaded??(await c.env.DB.prepare("SELECT id,property_id,public_key,sort_order,category,free_visible FROM property_images WHERE property_id=? AND status='PUBLISHED' ORDER BY sort_order,id").bind(row.id).all<any>()).results;
  const photos=await Promise.all(images.map(async (image,index)=>{
    const clear=await freePhoto(c,{...image,public_rank:index},ids);
    const allowed=index===0||!restricted&&(eligible||clear);
    return {id:image.id,category:row.property_type==='Plot'?'LAND':image.category,locked:!allowed,url:allowed?`${c.env.IMAGES_PUBLIC_URL}/${image.public_key}${clear?'':'?protected=1'}`:null};
  }));
  return {photos,imageUrls:photos.filter(p=>p.url).map(p=>p.url!),lockedPhotoCount:photos.filter(p=>p.locked).length};
}

// One photo query per result set, with the same per-account access rules as details.
async function publicListings(c:Context<AppEnv>,rows:any[],freeIds?:Set<string>){
  if(!rows.length)return [];
  const ids=freeIds??(await freePropertyIds(c.env.DB)).ids;
  const photos=await c.env.DB.prepare(`SELECT id,property_id,public_key,sort_order,category,free_visible FROM property_images WHERE property_id IN (${rows.map(()=>'?').join(',')}) AND status='PUBLISHED' ORDER BY property_id,sort_order,id`).bind(...rows.map(row=>row.id)).all<any>();
  const groups=new Map<string,any[]>();
  for(const photo of photos.results){const group=groups.get(photo.property_id)??[];group.push(photo);groups.set(photo.property_id,group);}
  return Promise.all(rows.map(async row=>{
    const access=await propertyAccess(c,row.id,row);
    return {...publicProperty(row,[],access.unlocked),...await listingPhotos(c,row,access.unlocked,ids,groups.get(row.id)??[],access.adminLocked),...access,locked:false};
  }));
}

app.use('*',async(c,next)=>{c.set('requestId',crypto.randomUUID());await next();c.header('x-request-id',c.get('requestId'));c.header('cross-origin-resource-policy',c.req.path.startsWith('/v1/images/')?'cross-origin':'same-origin');});
app.use('*',secureHeaders({contentSecurityPolicy:{defaultSrc:["'none'"],frameAncestors:["'none'"]}}));
app.use('*',async(c,next)=>{await next();if(c.get('user'))c.header('cache-control','private, no-store')});
app.use('/v1/*',cors({origin:(origin,c)=>{const allowed=c.env.ALLOWED_ORIGINS.split(',').map((x:string)=>x.trim());return allowed.includes(origin)?origin:allowed[0]||''},allowHeaders:['authorization','content-type','x-turnstile-token'],allowMethods:['GET','POST','PUT','PATCH','DELETE','OPTIONS'],maxAge:86400}));
// Per-network limit on reads (search, listings, photos, plans) so bots cannot exhaust the daily
// request allowance. Uses Cloudflare's native rate limiter, which adds no extra billed requests.
// Writes keep their own tighter, per-action limits.
app.use('/v1/*',async(c,next)=>{
 if(c.env.PUBLIC_LIMITER&&(c.req.method==='GET'||c.req.method==='HEAD')){
  const {success}=await c.env.PUBLIC_LIMITER.limit({key:c.req.header('cf-connecting-ip')||'unknown'});
  if(!success){c.header('retry-after','60');c.header('cache-control','no-store');return c.json({error:{code:'RATE_LIMITED',message:'Too many requests from your network. Please wait a minute and try again.'}},429);}
 }
 await next();
});

app.use('/v1/*',jsonObjectBody);

app.get('/health',c=>c.json({status:'ok',environment:c.env.ENVIRONMENT,time:now(),requestId:c.get('requestId')}));

// Parses a non-negative finite number from a query value; anything else is ignored.
function queryNumber(value:string|undefined,max:number){if(value===undefined||value==='')return undefined;const n=Number(value);return Number.isFinite(n)&&n>=0?Math.min(n,max):undefined}
async function publicCoverEnabled(db:D1Database){const row=await db.prepare("SELECT value_json FROM settings WHERE key='public_cover_photo'").first<{value_json:string}>();return row?row.value_json!=='false':true}
const coverSql="(SELECT i.public_key FROM property_images i WHERE i.property_id=p.id AND i.status='PUBLISHED' ORDER BY i.sort_order,i.id LIMIT 1) cover_key";

app.get('/v1/properties',optionalAuthenticate,async c=>{
  const q=c.req.query();
  const page=Math.max(1,Math.min(1000,Math.floor(Number(q.page))||1));
  const limit=Math.max(1,Math.min(24,Math.floor(Number(q.limit))||12));
  const clauses=["p.state='APPROVED'","p.property_type IN ('House','Plot')","NOT (p.property_type='Plot' AND p.purpose='RENT')"];const values:unknown[]=[];
  const locality=(q.locality||'').trim().slice(0,100);
  // instr has no D1 LIKE/GLOB pattern-byte limit and treats wildcards literally.
  if(locality){clauses.push('(instr(lower(p.locality),lower(?))>0 OR instr(lower(p.title),lower(?))>0)');values.push(locality,locality)}
  if(q.purpose&&['SALE','RENT'].includes(q.purpose)){clauses.push('p.purpose=?');values.push(q.purpose)}
  if(q.type&&['House','Plot'].includes(q.type)){clauses.push('p.property_type=?');values.push(q.type)}
  const bedrooms=queryNumber(q.bedrooms,20);if(bedrooms!==undefined&&bedrooms>0){clauses.push('p.bedrooms>=?');values.push(Math.floor(bedrooms))}
  const minPrice=queryNumber(q.minPrice,1_000_000_000);if(minPrice!==undefined){clauses.push('p.price_minor>=?');values.push(Math.round(minPrice*100))}
  const maxPrice=queryNumber(q.maxPrice,1_000_000_000);if(maxPrice!==undefined&&maxPrice>0){clauses.push('p.price_minor<=?');values.push(Math.round(maxPrice*100))}
  const minArea=queryNumber(q.minArea,100_000_000);if(minArea!==undefined){clauses.push('p.area_sqft>=?');values.push(minArea)}
  const maxArea=queryNumber(q.maxArea,100_000_000);if(maxArea!==undefined&&maxArea>0){clauses.push('p.area_sqft<=?');values.push(maxArea)}
  // Extra house filters. Each one only matches listings where the owner gave that detail.
  if(q.furnishing&&['Unfurnished','Semi-furnished','Fully furnished'].includes(q.furnishing)){clauses.push('p.furnishing=?');values.push(q.furnishing)}
  if(q.parking==='BIKE')clauses.push("p.parking IN ('BIKE','CAR_BIKE')");else if(q.parking==='CAR')clauses.push("p.parking='CAR_BIKE'");
  for(const amenity of [...new Set((q.amenities||'').split(','))].filter(a=>['LIFT','CCTV','GEYSER','POWER_BACKUP'].includes(a))){clauses.push("(','||p.amenities||',') LIKE ?");values.push(`%,${amenity},%`)}
  if(q.tenant==='FAMILY'||q.tenant==='BACHELORS'){clauses.push("p.tenant_preference IN (?,'ANYONE')");values.push(q.tenant)}
  if(q.pets==='true')clauses.push('p.pets_allowed=1');
  const maxDeposit=queryNumber(q.maxDeposit,1_000_000_000);if(maxDeposit!==undefined&&maxDeposit>0){clauses.push('p.deposit_minor<=?');values.push(Math.round(maxDeposit*100))}
  if(q.availableBy&&/^\d{4}-\d{2}-\d{2}$/.test(q.availableBy)){clauses.push('p.available_from<=?');values.push(q.availableBy)}
  if(q.type==='Plot'){
    const enums:Record<string,{column:string;options:readonly string[]}>={landType:{column:'land_type',options:LAND_TYPES},roadAccess:{column:'road_access',options:ROAD_ACCESS},landFacing:{column:'land_facing',options:LAND_DIRECTIONS},boundary:{column:'boundary_type',options:BOUNDARIES},approval:{column:'approval_status',options:APPROVALS},electricity:{column:'electricity_status',options:UTILITIES},water:{column:'water_status',options:UTILITIES}};
    for(const [key,rule] of Object.entries(enums)){if(q[key]&&rule.options.includes(q[key]!)){clauses.push(`p.${rule.column}=?`);values.push(q[key]);}}
    const minRoadWidth=queryNumber(q.minRoadWidth,1000);if(minRoadWidth!==undefined&&minRoadWidth>0){clauses.push('p.road_width_ft>=?');values.push(minRoadWidth);}
    const minOpenSides=queryNumber(q.minOpenSides,4);if(minOpenSides!==undefined&&Number.isInteger(minOpenSides)&&minOpenSides>0){clauses.push('p.land_open_sides>=?');values.push(minOpenSides);}
  }
  const orders:Record<string,string>={newest:"(p.featured_until>strftime('%Y-%m-%dT%H:%M:%fZ','now')) DESC,(p.promoted_until>strftime('%Y-%m-%dT%H:%M:%fZ','now')) DESC,p.is_premium DESC,p.approved_at DESC,p.created_at DESC",price_asc:'p.price_minor ASC,p.created_at DESC',price_desc:'p.price_minor DESC,p.created_at DESC',area_desc:'p.area_sqft DESC,p.created_at DESC'};
  const free=await freePropertyIds(c.env.DB);
  if(q.free==='true'){const ids=[...free.ids];clauses.push(ids.length?`p.id IN (${ids.map(()=>'?').join(',')})`:'0');values.push(...ids)}
  const order=orders[q.sort||'']||orders.newest!;const where=clauses.join(' AND ');
  const [rows,count,d,cover]=await Promise.all([
    c.env.DB.prepare(`SELECT p.*,${coverSql} FROM properties p WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...values,limit,(page-1)*limit).all<any>(),
    c.env.DB.prepare(`SELECT COUNT(*) total FROM properties p WHERE ${where}`).bind(...values).first<{total:number}>(),
    district(c.env.DB),publicCoverEnabled(c.env.DB)
  ]);
  const items=await publicListings(c,rows.results,free.ids);
  c.header('cache-control',c.get('user')?'private, no-store':'public, max-age=30');
  return c.json({data:{items,total:count?.total||0,page,limit,district:d}});
});

app.get('/v1/localities',async c=>{
  const rows=await c.env.DB.prepare("SELECT locality,COUNT(*) total FROM properties WHERE state='APPROVED' AND property_type IN ('House','Plot') GROUP BY lower(locality) ORDER BY total DESC,locality LIMIT 100").all<{locality:string;total:number}>();
  c.header('cache-control','public, max-age=300');
  return c.json({data:{district:await district(c.env.DB),localities:rows.results}});
});

// Compare up to four published properties side by side. Returns the same public facts as the
// search results (no description, owner contact or address), in the order requested.
app.get('/v1/properties/compare',optionalAuthenticate,async c=>{
  const ids=[...new Set((c.req.query('ids')||'').split(',').map(s=>s.trim()).filter(s=>/^[A-Za-z0-9_-]{1,64}$/.test(s)))].slice(0,4);
  if(!ids.length)return c.json({data:{items:[]}});
  const [rows,free,cover]=await Promise.all([c.env.DB.prepare(`SELECT p.*,${coverSql} FROM properties p WHERE p.id IN (${ids.map(()=>'?').join(',')}) AND p.state='APPROVED' AND p.property_type IN ('House','Plot')`).bind(...ids).all<any>(),freePropertyIds(c.env.DB),publicCoverEnabled(c.env.DB)]);
  const byId=new Map(rows.results.map(r=>[r.id,r]));
  const items=await publicListings(c,ids.filter(i=>byId.has(i)).map(i=>byId.get(i)),free.ids);
  c.header('cache-control',c.get('user')?'private, no-store':'public, max-age=30');
  return c.json({data:{items}});
});

app.get('/v1/properties/:slug',optionalAuthenticate,async c=>{
  const row=await c.env.DB.prepare(`SELECT p.*,u.display_name owner_name,u.phone owner_phone,${coverSql} FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.slug=? AND p.state='APPROVED'`).bind(c.req.param('slug')).first<any>();
  if(!row)return c.json({error:{code:'NOT_FOUND',message:'This property is not available. It may have been sold, rented or removed by the owner.'}},404);
  const user=c.get('user');
  const [access,favourite]=await Promise.all([propertyAccess(c,row.id,row),user?c.env.DB.prepare('SELECT 1 ok FROM favourites WHERE user_uid=? AND property_id=?').bind(user.uid,row.id).first():Promise.resolve(null)]);
  // Listing statistics: count visitors, not the owner checking their own page or admins reviewing it.
  if(user?.uid!==row.owner_uid&&user?.role!=='ADMIN')await recordView(c.env.DB,row.id).catch(()=>undefined);
  c.header('cache-control','private, no-store');
  return c.json({data:{...publicProperty(row,[],access.unlocked),...await listingPhotos(c,row,access.unlocked),isFavourite:Boolean(favourite),isOwner:user?.uid===row.owner_uid,...access,locked:false,...(access.unlocked&&user&&(!verifiedEmailRequired(c.env)||user.emailVerified)?{ownerName:row.owner_name,ownerPhone:row.owner_phone}:{})}});
});
app.get('/v1/config',async c=>{
  const rows=await c.env.DB.prepare("SELECT key,value_json FROM settings WHERE key IN ('district','customer_free_unlocks','owner_free_quota','owner_listing_limit_enabled','owner_pack_enabled','owner_listing_fee_minor','max_property_images','public_cover_photo','free_photo_count','initial_property_credits','site_notice','site_notice_enabled','site_notice_tone')").all<{key:string;value_json:string}>();
  const v=Object.fromEntries(rows.results.map(r=>[r.key,JSON.parse(r.value_json)]));
  c.header('cache-control','public, max-age=60');
  return c.json({data:{district:v.district||'CLIENT_DISTRICT',freeProperties:(await freePropertyIds(c.env.DB)).ids.size,ownerListingLimitEnabled:v.owner_listing_limit_enabled===true,ownerFreeQuota:Number(v.owner_free_quota??5),ownerPackEnabled:v.owner_pack_enabled===true&&Number(v.owner_listing_fee_minor)>0,ownerListingFeeMinor:Number(v.owner_listing_fee_minor??0),maxPropertyImages:Number(v.max_property_images??10),maxUploadBytes:Number(c.env.MAX_UPLOAD_BYTES),publicCoverPhoto:true,freePhotoCount:Math.max(1,Number(v.free_photo_count??1)),creditModel:'PROPERTY_CREDITS',initialPropertyCredits:Number(await readSetting(c.env.DB,'initial_property_credits',4)),freePropertyCount:(await freePropertyIds(c.env.DB)).ids.size,turnstileRequired:Boolean(c.env.TURNSTILE_SECRET_KEY),paymentProvider:c.env.PAYMENT_PROVIDER||'RAZORPAY',paymentMode:c.env.CASHFREE_MODE||null,paymentsEnabled:checkoutAvailable(c.env),siteNotice:v.site_notice_enabled===true&&typeof v.site_notice==='string'&&v.site_notice.trim()?{text:v.site_notice.trim(),tone:v.site_notice_tone==='warning'?'warning':'info'}:null}});
});
app.get('/v1/plans',async c=>{
  const rows=await c.env.DB.prepare("SELECT id,name,description,price_minor,duration_days,access_mode,listing_allowance,credit_limit FROM plans WHERE archived_at IS NULL AND active=1 AND access_mode IN ('PROPERTY_CREDITS','LISTING_ALLOWANCE') ORDER BY price_minor").all<any>();
  const ownerPlans=(await setting(c.env.DB,'owner_listing_limit_enabled'))===true;
  return c.json({data:rows.results.filter(r=>r.id!==OWNER_FEE_PLAN_ID&&(r.access_mode!=='LISTING_ALLOWANCE'||ownerPlans)).map(r=>({id:r.id,name:r.name,description:r.description,priceMinor:r.price_minor,durationDays:r.duration_days,accessMode:r.access_mode,audience:r.access_mode==='LISTING_ALLOWANCE'?'OWNER':'CUSTOMER',creditLimit:r.credit_limit,taxInclusive:true,listingAllowance:r.access_mode==='LISTING_ALLOWANCE'?r.listing_allowance:null}))});
});

app.use('/v1/me',authenticate);app.get('/v1/me',async c=>{const u=c.get('user');const row=await c.env.DB.prepare('SELECT phone,listing_restricted,is_main_admin FROM users WHERE firebase_uid=?').bind(u.uid).first<{phone:string|null;listing_restricted:number;is_main_admin:number}>();return c.json({data:{uid:u.uid,name:u.name,email:u.email,role:u.role,isMainAdmin:u.role==='ADMIN'&&row?.is_main_admin===1,emailVerified:u.emailVerified===true,mfaAuthenticated:u.mfaAuthenticated===true,adminMfaRequired:u.role==='ADMIN'&&adminMfaRequired(c.env),adminRecentAuth:Date.now()/1000-u.authTime<=600,phone:row?.phone||'',listingRestricted:Boolean(row?.listing_restricted)}})});
app.patch('/v1/me/profile',authenticate,async c=>{
  const body:any=await c.req.json<{phone?:string;name?:string}>().catch(()=>({}));const updates:string[]=[],values:unknown[]=[];
  if(body.phone!==undefined){const phone=String(body.phone).replace(/[^0-9]/g,'').replace(/^91(?=\d{10}$)/,'');if(!/^[6-9]\d{9}$/.test(phone))return c.json({error:{code:'INVALID_PHONE',message:'Enter a valid 10-digit Indian mobile number'}},400);updates.push('phone=?');values.push(phone)}
  if(body.name!==undefined){const name=String(body.name).trim().replace(/\s+/g,' ');if(name.length<2||name.length>120)return c.json({error:{code:'INVALID_NAME',message:'Enter a name between 2 and 120 characters'}},400);updates.push('display_name=?');values.push(name)}
  if(!updates.length)return c.json({error:{code:'INVALID_INPUT',message:'Nothing to update'}},400);
  await c.env.DB.prepare(`UPDATE users SET ${updates.join(',')},updated_at=? WHERE firebase_uid=?`).bind(...values,now(),c.get('user').uid).run();
  const row=await c.env.DB.prepare('SELECT display_name,phone FROM users WHERE firebase_uid=?').bind(c.get('user').uid).first<{display_name:string;phone:string|null}>();
  return c.json({data:{name:row?.display_name,phone:row?.phone||''}});
});
app.get('/v1/me/unlocked-properties',authenticate,async c=>{
 const uid=c.get('user').uid,page=Math.max(1,Math.min(1000000,Math.floor(Number(c.req.query('page')))||1)),limit=12;
 const where="g.user_uid=? AND g.locked_at IS NULL AND p.state='APPROVED'";
 const [rows,count]=await Promise.all([
 c.env.DB.prepare(`SELECT p.*,COALESCE(g.last_unlocked_at,g.created_at) unlocked_at FROM property_unlocks g JOIN properties p ON p.id=g.property_id WHERE ${where} ORDER BY COALESCE(g.last_unlocked_at,g.created_at) DESC,p.id LIMIT ? OFFSET ?`).bind(uid,limit,(page-1)*limit).all<any>(),
 c.env.DB.prepare(`SELECT COUNT(*) n FROM property_unlocks g JOIN properties p ON p.id=g.property_id WHERE ${where}`).bind(uid).first<{n:number}>()]);
 const items=(await publicListings(c,rows.results)).map((item,index)=>({...item,unlockedAt:rows.results[index].unlocked_at}));
 return c.json({data:{items,total:count?.n??0,page,limit}});
});
app.get('/v1/me/access',authenticate,async c=>{c.header('cache-control','private, no-store');return c.json({data:await accessSummary(c)})});

// The signed-in member's plan purchases, newest first (no other user's data).
app.get('/v1/me/subscriptions',authenticate,async c=>{
  const rows=await c.env.DB.prepare("SELECT s.id,s.status,s.starts_at,s.expires_at,s.allowance_total,s.allowance_used,p.id plan_id,COALESCE(s.purchased_name,p.name) plan_name,COALESCE(s.purchased_mode,p.access_mode) access_mode,CAST(ROUND((julianday(s.expires_at)-julianday(s.starts_at))) AS INTEGER) duration_days,pay.amount_minor,COALESCE(pay.provider_payment_id,pay.razorpay_payment_id) razorpay_payment_id,COALESCE(pay.provider_order_id,pay.razorpay_order_id) razorpay_order_id,pay.provider,pay.status payment_status,pay.created_at paid_at FROM subscriptions s JOIN plans p ON p.id=s.plan_id LEFT JOIN payments pay ON pay.id=s.payment_id WHERE s.user_uid=? ORDER BY s.created_at DESC LIMIT 50").bind(c.get('user').uid).all<any>();
  const stamp=now();
  return c.json({data:rows.results.map(r=>({id:r.id,planId:r.plan_id,planName:r.plan_name,audience:r.access_mode==='LISTING_ALLOWANCE'?'OWNER':'CUSTOMER',status:r.status==='ACTIVE'&&r.expires_at<=stamp?'EXPIRED':r.status,startsAt:r.starts_at,expiresAt:r.expires_at,durationDays:r.duration_days,creditLimit:r.access_mode==='PROPERTY_CREDITS'?r.allowance_total:null,amountMinor:r.amount_minor??null,paymentId:r.razorpay_payment_id??null,orderId:r.razorpay_order_id??null,provider:r.provider??null,paymentStatus:r.payment_status??null,paidAt:r.paid_at??null,listingAllowance:r.access_mode==='LISTING_ALLOWANCE'?{total:r.allowance_total,used:r.allowance_used}:null}))});
});
// What the final step of listing a property should tell this owner about payment.
app.get('/v1/me/owner-pack',authenticate,async c=>{
  c.header('cache-control','private, no-store');
  if(!await ownerPackEnabled(c.env.DB))return c.json({data:{enabled:false,required:false,covered:false,remaining:0}});
  const uid=c.get('user').uid,propertyId=c.req.query('propertyId');
  const listing=propertyId?await c.env.DB.prepare('SELECT first_submitted_at,owner_pack_subscription_id FROM properties WHERE id=? AND owner_uid=?').bind(propertyId,uid).first<{first_submitted_at:string|null;owner_pack_subscription_id:string|null}>():null;
  const covered=Boolean(listing?.first_submitted_at||listing?.owner_pack_subscription_id),remaining=await ownerPackRemaining(c.env.DB,uid);
  return c.json({data:{enabled:true,required:!covered&&remaining<1,covered,remaining,planId:OWNER_FEE_PLAN_ID,feeMinor:await ownerListingFee(c.env.DB)}});
});
app.post('/v1/properties/:id/unlock',authenticate,requireVerifiedEmail,async c=>{
  c.header('cache-control','private, no-store');
  const property=await c.env.DB.prepare("SELECT p.owner_uid,u.phone FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND p.state='APPROVED' AND u.status='ACTIVE'").bind(c.req.param('id')).first<{owner_uid:string;phone:string|null}>();
  if(!property)return c.json({error:{code:'NOT_FOUND',message:'Property not found'}},404);
  if(!property.phone)return c.json({error:{message:'The owner has not supplied an eligible contact number. No credit was used.'}},409);
  if(property.owner_uid===c.get('user').uid)return c.json({error:{message:'You cannot spend credits on your own listing'}},400);
  const result=await unlockProperty(c,c.req.param('id')!);if(!result.ok)return c.json({error:{code:'INSUFFICIENT_CREDITS',message:'You need more credits to unlock this property. View credit packs to top up.'}},409);
  return c.json({data:{...await propertyAccess(c,c.req.param('id')!),message:'You unlocked this property!',creditsCharged:result.charged,access:await accessSummary(c)}});
});
app.post('/v1/me/owner',authenticate,requireVerifiedEmail,async c=>{const u=c.get('user');const row=await c.env.DB.prepare('SELECT listing_restricted FROM users WHERE firebase_uid=?').bind(u.uid).first<{listing_restricted:number}>();if(row?.listing_restricted)return c.json({error:{code:'LISTING_RESTRICTED',message:'Listing properties has been disabled for this account. Contact Vilha support.'}},403);if(u.role==='CUSTOMER')await c.env.DB.prepare("UPDATE users SET role='OWNER',updated_at=? WHERE firebase_uid=? AND role='CUSTOMER'").bind(now(),u.uid).run();return c.json({data:{role:u.role==='ADMIN'?'ADMIN':'OWNER'}})});
app.use('/v1/favourites',authenticate);app.use('/v1/favourites/*',authenticate);app.get('/v1/favourites',async c=>{const [rows,cover]=await Promise.all([c.env.DB.prepare(`SELECT p.*,${coverSql} FROM favourites f JOIN properties p ON p.id=f.property_id WHERE f.user_uid=? AND p.state='APPROVED' ORDER BY f.created_at DESC LIMIT 100`).bind(c.get('user').uid).all<any>(),publicCoverEnabled(c.env.DB)]);return c.json({data:(await publicListings(c,rows.results)).map(item=>({...item,isFavourite:true}))})});app.post('/v1/favourites/:propertyId',async c=>{const u=c.get('user'),p=c.req.param('propertyId');const exists=await c.env.DB.prepare("SELECT 1 FROM properties WHERE id=? AND state='APPROVED'").bind(p).first();if(!exists)return c.json({error:{message:'Property not found'}},404);await c.env.DB.prepare('INSERT OR IGNORE INTO favourites(user_uid,property_id,created_at) VALUES(?,?,?)').bind(u.uid,p,now()).run();return c.json({data:{saved:true}})});app.delete('/v1/favourites/:propertyId',async c=>{await c.env.DB.prepare('DELETE FROM favourites WHERE user_uid=? AND property_id=?').bind(c.get('user').uid,c.req.param('propertyId')).run();return c.body(null,204)});
app.get('/v1/enquiries',authenticate,async c=>{const u=c.get('user');const rows=await c.env.DB.prepare('SELECT e.id,e.message,e.status,e.created_at,p.title,p.slug FROM enquiries e JOIN properties p ON p.id=e.property_id WHERE ((e.customer_uid=? AND e.customer_deleted_at IS NULL) OR (e.owner_uid=? AND e.owner_deleted_at IS NULL)) ORDER BY e.updated_at DESC LIMIT 100').bind(u.uid,u.uid).all();return c.json({data:rows.results})});

app.use('/v1/properties/:id/enquiries',authenticate,requireVerifiedEmail);app.post('/v1/properties/:id/enquiries',async c=>{const rl=await rateLimit(c,'enquiry',8,3_600_000);if(!rl.allowed)return c.json({error:{message:'Too many enquiries. Try again later.'}},429);const parsed=enquiryInput.safeParse(await c.req.json().catch(()=>null));if(!parsed.success)return c.json({error:{message:parsed.error.issues[0]?.message}},400);const p=await c.env.DB.prepare("SELECT owner_uid FROM properties WHERE id=? AND state='APPROVED'").bind(c.req.param('id')).first<{owner_uid:string}>();if(!p)return c.json({error:{message:'Property not found'}},404);if(p.owner_uid===c.get('user').uid)return c.json({error:{message:'You cannot enquire about your own property'}},400);const access=await propertyAccess(c,c.req.param('id')!);if(!access.unlocked)return c.json({error:{code:'PROPERTY_LOCKED',message:'Unlock this property before sending an enquiry'}},403);const stamp=now();await c.env.DB.prepare("INSERT INTO enquiries(id,property_id,customer_uid,owner_uid,message,status,created_at,updated_at) VALUES(?,?,?,?,?,'OPEN',?,?)").bind(id(),c.req.param('id'),c.get('user').uid,p.owner_uid,parsed.data.message,stamp,stamp).run();return c.json({data:{sent:true}},201)});

app.use('/v1/owner/*',authenticate,requireRole('OWNER','ADMIN'));
app.use('/v1/owner/*',listingMutationGuard);
app.use('/v1/owner/*',ownerMutationLimits);
app.get('/v1/owner/properties',async c=>{const rows=await c.env.DB.prepare("SELECT id,slug,title,locality,state,rejection_reason,price_minor,updated_at,featured_until,promoted_until,COALESCE((SELECT SUM(views) FROM property_views v WHERE v.property_id=properties.id),0) views,(SELECT COUNT(*) FROM enquiries e WHERE e.property_id=properties.id) enquiries,(SELECT COUNT(*) FROM favourites f WHERE f.property_id=properties.id) saves FROM properties WHERE owner_uid=? ORDER BY updated_at DESC LIMIT 100").bind(c.get('user').uid).all();return c.json({data:rows.results})});
app.post('/v1/owner/properties',async c=>{const input=propertyInput.safeParse(await c.req.json().catch(()=>null));if(!input.success)return c.json({error:{message:input.error.issues[0]?.message}},400);const u=c.get('user');const limitEnabled=(await setting(c.env.DB,'owner_listing_limit_enabled'))===true;const quota=await c.env.DB.prepare("SELECT value_json FROM settings WHERE key='owner_free_quota'").first<{value_json:string}>();const free=Number(quota?.value_json||c.env.DEFAULT_OWNER_QUOTA)||5;const owned=await c.env.DB.prepare("SELECT COUNT(*) total FROM properties WHERE owner_uid=? AND state!='ARCHIVED'").bind(u.uid).first<{total:number}>();if(limitEnabled&&(owned?.total||0)>=free){const sub=await c.env.DB.prepare("SELECT s.id FROM subscriptions s JOIN plans p ON p.id=s.plan_id WHERE s.user_uid=? AND s.status='ACTIVE' AND s.expires_at>? AND s.allowance_used<s.allowance_total AND p.access_mode='LISTING_ALLOWANCE' ORDER BY s.expires_at LIMIT 1").bind(u.uid,now()).first<{id:string}>();if(!sub)return c.json({error:{code:'QUOTA_EXCEEDED',message:`Your ${free} free listings are in use. Archive one or buy an owner plan to add more.`}},409)}
  const d=await district(c.env.DB);if(d==='CLIENT_DISTRICT')return c.json({error:{code:'CONFIG_REQUIRED',message:'The marketplace district must be configured before listings can be submitted.'}},503);const x=input.data;if(!landRequired(x))return c.json({error:{message:'Select the land type and road access.'}},400);if(x.submit&&await ownerPackEnabled(c.env.DB))return c.json({error:OWNER_PACK_REQUIRED},402);if(x.submit){const contact=await c.env.DB.prepare('SELECT phone FROM users WHERE firebase_uid=?').bind(u.uid).first<{phone:string|null}>();if(!contact?.phone)return c.json({error:{code:'OWNER_PHONE_REQUIRED',message:'Save your 10-digit contact phone in the dashboard before submitting a listing.'}},409)}const stamp=now(),pid=id(),state=x.submit?'PENDING_REVIEW':'DRAFT';const statements=[c.env.DB.prepare(`INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,furnishing,facing,open_sides,${DETAIL_COLUMNS.join(',')},state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,${DETAIL_COLUMNS.map(()=>'?').join(',')},?,?,?)`).bind(pid,u.uid,slugify(x.title),x.title,x.description,x.purpose,x.propertyType,x.priceMinor,x.bedrooms,x.bathrooms,x.areaSqft,x.locality,d,x.address,x.furnishing||null,x.propertyType==='House'?x.facing??null:null,x.propertyType==='House'?encodeOpenSides(x.openSides):null,...extraDetails(x),...landDetails(x),state,stamp,stamp)];const result=await c.env.DB.batch(statements);if(result.some(r=>!r.success))return c.json({error:{message:'Could not reserve a listing allowance'}},409);return c.json({data:{id:pid,state}},201)});
app.put('/v1/owner/properties/:id',async c=>{const input=propertyInput.safeParse(await c.req.json().catch(()=>null));if(!input.success)return c.json({error:{message:input.error.issues[0]?.message}},400);const current=await c.env.DB.prepare('SELECT * FROM properties WHERE id=? AND owner_uid=?').bind(c.req.param('id'),c.get('user').uid).first<any>();if(!current||current.state==='ARCHIVED')return c.json({error:{message:'Editable property not found'}},404);const x=input.data;if(!landRequired(x,current))return c.json({error:{message:'Select the land type and road access.'}},400);if(x.submit){const contact=await c.env.DB.prepare('SELECT phone FROM users WHERE firebase_uid=?').bind(c.get('user').uid).first<{phone:string|null}>();if(!contact?.phone)return c.json({error:{code:'OWNER_PHONE_REQUIRED',message:'Save your 10-digit contact phone in the dashboard before submitting a listing.'}},409)}if(x.submit&&!await claimOwnerPack(c.env.DB,current,c.get('user').uid))return c.json({error:OWNER_PACK_REQUIRED},402);const stamp=now(),state=x.submit?'PENDING_REVIEW':'DRAFT';await c.env.DB.prepare(`UPDATE properties SET title=?,description=?,purpose=?,property_type=?,price_minor=?,bedrooms=?,bathrooms=?,area_sqft=?,locality=?,private_address=?,furnishing=?,facing=?,open_sides=?,${DETAIL_COLUMNS.map(c=>`${c}=?`).join(',')},state=?,rejection_reason=NULL,revision=revision+1,updated_at=? WHERE id=? AND owner_uid=?`).bind(x.title,x.description,x.purpose,x.propertyType,x.priceMinor,x.bedrooms,x.bathrooms,x.areaSqft,x.locality,x.address,x.furnishing||null,x.propertyType==='House'?x.facing??null:null,x.propertyType==='House'?encodeOpenSides(x.openSides):null,...extraDetails(x),...landDetails(x,current),state,stamp,c.req.param('id'),c.get('user').uid).run();await c.env.DB.prepare("UPDATE property_images SET category=CASE WHEN ?='Plot' THEN 'LAND' ELSE 'OTHER' END WHERE property_id=? AND status!='DELETED' AND (?='Plot' OR category='LAND')").bind(x.propertyType,c.req.param('id'),x.propertyType).run();return c.json({data:{state,reapprovalRequired:current.state==='APPROVED'}})});
app.post('/v1/owner/properties/:id/archive',async c=>{const result=await c.env.DB.prepare("UPDATE properties SET state='ARCHIVED',updated_at=? WHERE id=? AND owner_uid=? AND state!='ARCHIVED'").bind(now(),c.req.param('id'),c.get('user').uid).run();if(!result.meta.changes)return c.json({error:{message:'Property not found'}},404);return c.json({data:{state:'ARCHIVED'}})});
app.patch('/v1/owner/properties/:id/images/order',async c=>{
 const body=await c.req.json<{imageIds?:string[]}>().catch(()=>null),imageIds=body?.imageIds;
 if(!Array.isArray(imageIds)||imageIds.length>10||imageIds.some(value=>typeof value!=='string')||new Set(imageIds).size!==imageIds.length)return c.json({error:{message:'Invalid image order'}},400);
 const owned=await c.env.DB.prepare("SELECT 1 FROM properties WHERE id=? AND owner_uid=? AND state IN ('DRAFT','REJECTED')").bind(c.req.param('id'),c.get('user').uid).first();
 if(!owned)return c.json({error:{message:'Property is not editable'}},409);
 const images=await c.env.DB.prepare("SELECT id FROM property_images WHERE property_id=? AND owner_uid=? AND status!='DELETED'").bind(c.req.param('id'),c.get('user').uid).all<{id:string}>();
 if(images.results.length!==imageIds.length||images.results.some(image=>!imageIds.includes(image.id)))return c.json({error:{message:'Include every current photo exactly once when selecting the cover or ordering photos.'}},400);
 if(imageIds.length)await c.env.DB.batch(imageIds.map((imageId,index)=>c.env.DB.prepare('UPDATE property_images SET sort_order=?,updated_at=? WHERE id=? AND property_id=? AND owner_uid=?').bind(index,now(),imageId,c.req.param('id'),c.get('user').uid)));
 return c.json({data:{ordered:true}});
});

app.post('/v1/owner/properties/:id/images',async c=>{const u=c.get('user'),pid=c.req.param('id');const p=await c.env.DB.prepare("SELECT state,property_type FROM properties WHERE id=? AND owner_uid=?").bind(pid,u.uid).first<{state:string;property_type:string}>();if(!p)return c.json({error:{message:'Property not found'}},404);if(!['DRAFT','REJECTED'].includes(p.state))return c.json({error:{message:'Photos can only be changed on drafts or returned listings'}},409);const count=await c.env.DB.prepare("SELECT COUNT(*) total FROM property_images WHERE property_id=? AND status!='DELETED'").bind(pid).first<{total:number}>();const photoLimit=await c.env.DB.prepare("SELECT value_json FROM settings WHERE key='max_property_images'").first<{value_json:string}>();const maxPhotos=Math.min(10,Number(photoLimit?.value_json||c.env.MAX_PROPERTY_IMAGES));if((count?.total||0)>=maxPhotos)return c.json({error:{code:'PHOTO_LIMIT',message:`You can upload up to ${maxPhotos} photos per property`}},409);const category=c.req.query('category')||(p.property_type==='Plot'?'LAND':'OTHER');if(!PHOTO_CATEGORIES.includes(category as any)||(p.property_type==='Plot'?!['LAND','OTHER'].includes(category):category==='LAND'))return c.json({error:{message:'Invalid photo category'}},400);let body=await readLimitedBody(c.req.raw,Math.min(1400000,Number(c.env.MAX_UPLOAD_BYTES)||1400000));if(body.byteLength<12||body.byteLength>Number(c.env.MAX_UPLOAD_BYTES))return c.json({error:{message:'This photo is still too large after compression. Please choose another image.'}},413);const bytes=new Uint8Array(body.slice(0,12));let type:string|undefined;if(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)type='image/jpeg';else if(bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47)type='image/png';else if(String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')type='image/webp';if(!type)return c.json({error:{message:'Only JPEG, PNG and WebP photos are accepted'}},415);try{const clean=stripImageMetadata(new Uint8Array(body),type);body=clean.buffer.slice(clean.byteOffset,clean.byteOffset+clean.byteLength) as ArrayBuffer;}catch(error){if(error instanceof InvalidImageContainer)return c.json({error:{code:'UNREADABLE_IMAGE',message:'This photo is damaged or unreadable. Choose another photo.'}},415);throw error;}const size=imageSize(new Uint8Array(body),type);if(!size)return c.json({error:{code:'UNREADABLE_IMAGE',message:'This photo could not be read. Please choose another photo.'}},415);if(Math.max(size.width,size.height)<MIN_IMAGE_SIDE)return c.json({error:{code:'IMAGE_TOO_SMALL',message:`This photo is only ${size.width}×${size.height} pixels, so it would look blurry. Please use the original photo from your camera (at least ${MIN_IMAGE_SIDE} pixels wide).`}},422);const imageId=id(),ext=type.split('/')[1],stamp=now();
  // Storage ceilings count every live photo (R2 or D1); the D1 trigger alone never saw R2 uploads.
  const quota=await c.env.DB.prepare("SELECT COALESCE((SELECT SUM(bytes) FROM property_images WHERE owner_uid=? AND status!='DELETED'),0) mine,COALESCE((SELECT SUM(bytes) FROM property_images WHERE status!='DELETED'),0) total,COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_owner_upload_bytes'),50000000) owner_max,COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_total_upload_bytes'),350000000) total_max").bind(u.uid).first<{mine:number;total:number;owner_max:number;total_max:number}>();
  if(quota&&quota.mine+body.byteLength>quota.owner_max)return c.json({error:{code:'OWNER_STORAGE_LIMIT',message:'You have used all your photo storage. Delete photos you no longer need, then try again.'}},409);
  if(quota&&quota.total+body.byteLength>quota.total_max)return c.json({error:{code:'TOTAL_STORAGE_LIMIT',message:'Photo storage is full right now. Please contact Vilha support.'}},409);
  // Photos go to R2 when it is connected; otherwise (local/staging without a bucket) to D1.
  const useR2=Boolean(c.env.PHOTOS),key=useR2?r2Key(u.uid,pid,imageId,type):`database/${u.uid}/${pid}/${imageId}.${ext}`;
  if(useR2)await c.env.PHOTOS.put(key,body,{httpMetadata:{contentType:type}});
  try{await c.env.DB.batch([c.env.DB.prepare("INSERT INTO property_images(id,property_id,owner_uid,staging_key,sort_order,content_type,bytes,width,height,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,'STAGED',?,?)").bind(imageId,pid,u.uid,key,count?.total||0,type,body.byteLength,size.width,size.height,stamp,stamp),...(useR2?[]:[c.env.DB.prepare('INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)').bind(imageId,body,stamp)]),c.env.DB.prepare('UPDATE property_images SET category=? WHERE id=?').bind(p.property_type==='Plot'?'LAND':category,imageId)]);}catch(error){if(useR2)await c.env.PHOTOS.delete(key).catch(()=>undefined);if(String(error).includes('PHOTO_LIMIT'))return c.json({error:{code:'PHOTO_LIMIT',message:`You can upload up to ${maxPhotos} photos per property`}},409);throw error;}return c.json({data:{id:imageId}},201)});

app.post('/v1/bootstrap',authenticate,async c=>{if(!c.env.ADMIN_BOOTSTRAP_TOKEN)return c.json({error:{message:'Provisioning is disabled'}},410);const token=c.req.header('x-bootstrap-token');if(!token||!timingSafeEqual(token,c.env.ADMIN_BOOTSTRAP_TOKEN))return c.json({error:{message:'Invalid provisioning token'}},403);const existing=await c.env.DB.prepare("SELECT 1 FROM users WHERE role='ADMIN'").first();if(existing)return c.json({error:{message:'An admin already exists; provisioning is closed'}},409);await c.env.DB.prepare("UPDATE users SET role='ADMIN',updated_at=? WHERE firebase_uid=?").bind(now(),c.get('user').uid).run();return c.json({data:{provisioned:true}})});
app.use('/v1/admin/*',authenticate,requireRole('ADMIN'));
// Retired legacy admin reads (security audit F-07); the admin console uses /v1/manage/*.
app.get('/v1/admin/overview',c=>c.json({error:{code:'ENDPOINT_RETIRED',message:'Use the admin console.'}},410));
app.get('/v1/admin/properties/pending',c=>c.json({error:{code:'ENDPOINT_RETIRED',message:'Use the admin console.'}},410));
app.post('/v1/admin/properties/:id/review',async c=>{
 const input=reviewInput.safeParse(await c.req.json().catch(()=>null));if(!input.success)return c.json({error:{message:input.error.issues[0]?.message}},400);
 const pid=c.req.param('id'),stamp=now(),actor=c.get('user'),expected=input.data.revision;
 const p=await c.env.DB.prepare("SELECT state,owner_uid,revision FROM properties WHERE id=?").bind(pid).first<{state:string;owner_uid:string;revision:number}>();
 if(p&&await c.env.DB.prepare('SELECT 1 FROM account_deletions WHERE user_uid=?').bind(p.owner_uid).first())return c.json({error:{message:'Listings belonging to a deleted account cannot be published.'}},409);
 if(!p||p.state!=='PENDING_REVIEW'||p.revision!==expected)return c.json({error:{code:'REVIEW_CHANGED',message:'This listing changed. Reload its details and review the latest revision.'}},409);
 const approve=input.data.decision==='APPROVE';
 // Photos are published in place: R2 objects keep their key (r2/...), legacy D1 photos get d1/<id>. The old staging/ copy format stays blocked.
 if(approve&&await c.env.DB.prepare("SELECT 1 FROM property_images WHERE property_id=? AND status='STAGED' AND staging_key LIKE 'staging/%' LIMIT 1").bind(pid).first())return c.json({error:{message:'This photo storage format needs a supported migration before approval.'}},409);
 const result=await c.env.DB.batch([
  c.env.DB.prepare("UPDATE properties SET state=?,approved_at=CASE WHEN ?=1 THEN ? ELSE approved_at END,published_revision=CASE WHEN ?=1 THEN revision ELSE published_revision END,rejection_reason=?,updated_at=? WHERE id=? AND state='PENDING_REVIEW' AND revision=?")
   .bind(approve?'APPROVED':'REJECTED',approve?1:0,stamp,approve?1:0,approve?null:input.data.reason,stamp,pid,expected),
  c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) SELECT ?,?,?,'property',?,?,? WHERE changes()=1")
   .bind(id(),actor.uid,approve?'PROPERTY_APPROVED':'PROPERTY_REJECTED',pid,JSON.stringify({revision:expected,reason:input.data.reason}),stamp),
  c.env.DB.prepare("UPDATE property_images SET public_key=CASE WHEN staging_key LIKE 'r2/%' THEN staging_key ELSE 'd1/'||id END,status='PUBLISHED',updated_at=? WHERE property_id=? AND status='STAGED' AND ?=1 AND EXISTS(SELECT 1 FROM properties WHERE id=? AND state='APPROVED' AND revision=? AND published_revision=?)")
   .bind(stamp,pid,approve?1:0,pid,expected,expected)
 ]);
 if(!result[0]?.meta.changes)return c.json({error:{code:'REVIEW_CHANGED',message:'This listing changed. Reload its details before deciding.'}},409);
 return c.json({data:{state:approve?'APPROVED':'REJECTED',revision:expected}});
});

app.use('/v1/admin/users/:uid/*',async(c,next)=>{
 if(await c.env.DB.prepare('SELECT 1 FROM account_deletions WHERE user_uid=?').bind(c.req.param('uid')).first())return c.json({error:{message:'This account is being deleted or has been deleted.'}},409);
 await next();
});
app.post('/v1/admin/users/:uid/block',async c=>{const actor=c.get('user'),uid=c.req.param('uid');if(uid===actor.uid)return c.json({error:{message:'You cannot block your own account'}},400);const stamp=now(),epoch=Math.floor(Date.now()/1000);await c.env.DB.batch([c.env.DB.prepare("UPDATE users SET status='BLOCKED',sessions_valid_after=?,updated_at=? WHERE firebase_uid=? AND role!='ADMIN'").bind(epoch,stamp,uid),c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'USER_BLOCKED','user',?,?)").bind(id(),actor.uid,uid,stamp)]);return c.json({data:{blocked:true}})});
app.post('/v1/admin/users/:uid/unblock',async c=>{const actor=c.get('user'),uid=c.req.param('uid'),stamp=now();await c.env.DB.batch([c.env.DB.prepare("UPDATE users SET status='ACTIVE',updated_at=? WHERE firebase_uid=?").bind(stamp,uid),c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at) VALUES(?,?,'USER_UNBLOCKED','user',?,?)").bind(id(),actor.uid,uid,stamp)]);return c.json({data:{blocked:false}})});
app.patch('/v1/admin/users/:uid/role',async c=>{const {role}=await c.req.json<{role?:string}>();if(!['CUSTOMER','OWNER'].includes(role||''))return c.json({error:{message:'Only customer and owner roles may be assigned here'}},400);const stamp=now();await c.env.DB.batch([c.env.DB.prepare('UPDATE users SET role=?,updated_at=? WHERE firebase_uid=? AND role!=\'ADMIN\'').bind(role,stamp,c.req.param('uid')),c.env.DB.prepare("INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at) VALUES(?,?,'USER_ROLE_CHANGED','user',?,?,?)").bind(id(),c.get('user').uid,c.req.param('uid'),JSON.stringify({role}),stamp)]);return c.json({data:{role}})});
app.post('/v1/admin/plans',c=>c.json({error:{code:'ENDPOINT_RETIRED',message:'Use the Plans controls in the admin console.'}},410));
app.patch('/v1/admin/settings/:key',c=>c.json({error:{code:'ENDPOINT_RETIRED',message:'Use the Settings controls in the admin console.'}},410));

app.use('/v1/payments/order',authenticate,requireVerifiedEmail);app.post('/v1/payments/order',async c=>{if(c.env.PAYMENT_PROVIDER==='CASHFREE')return createCashfreeOrder(c);if(!checkoutAvailable(c.env))return c.json({error:{code:'PAYMENTS_UNAVAILABLE',message:'Online purchases are currently unavailable'}},503);if(!c.env.RAZORPAY_KEY_ID||!c.env.RAZORPAY_KEY_SECRET)return c.json({error:{message:'Payments are not configured'}},503);const {planId}=await c.req.json<{planId?:string}>();const plan=await c.env.DB.prepare("SELECT * FROM plans WHERE id=? AND archived_at IS NULL AND active=1 AND price_minor>0 AND access_mode IN ('PROPERTY_CREDITS','LISTING_ALLOWANCE')").bind(planId).first<any>();if(!plan)return c.json({error:{message:'Paid plan not found'}},404);if(plan.access_mode==='LISTING_ALLOWANCE'&&!await ownerPlanPurchasable(c.env.DB,plan.id))return c.json({error:{message:'Owner plans are not available right now'}},409);const paymentId=id(),receipt=`vilha_${paymentId.replaceAll('-','').slice(0,24)}`;const auth=btoa(`${c.env.RAZORPAY_KEY_ID}:${c.env.RAZORPAY_KEY_SECRET}`);const response=await fetch('https://api.razorpay.com/v1/orders',{method:'POST',headers:{authorization:`Basic ${auth}`,'content-type':'application/json'},body:JSON.stringify({amount:plan.price_minor,currency:'INR',receipt,notes:{vilha_payment_id:paymentId,plan_id:plan.id,user_uid:c.get('user').uid}})});if(!response.ok)return c.json({error:{message:'Payment provider could not create the order'}},502);const order=await response.json<any>();const stamp=now();await c.env.DB.prepare("INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,purchased_name,purchased_mode,purchased_days,purchased_limit) VALUES(?,?,?,?,?,'INR','CREATED',?,?,?,?,?,?,?)").bind(paymentId,c.get('user').uid,plan.id,order.id,plan.price_minor,receipt,stamp,stamp,plan.name,plan.access_mode,plan.duration_days,plan.access_mode==='PROPERTY_CREDITS'?plan.credit_limit:plan.listing_allowance).run();return c.json({data:{orderId:order.id,amount:plan.price_minor,currency:'INR',keyId:c.env.RAZORPAY_KEY_ID}})});
app.post('/v1/payments/verify',authenticate,async c=>{if(!c.env.RAZORPAY_KEY_SECRET)return c.json({error:{message:'Payments are not configured'}},503);const body=await c.req.json<{razorpay_order_id?:string;razorpay_payment_id?:string;razorpay_signature?:string}>();if(!body.razorpay_order_id||!body.razorpay_payment_id||!body.razorpay_signature)return c.json({error:{message:'Incomplete payment response'}},400);const expected=await hmacHex(c.env.RAZORPAY_KEY_SECRET,`${body.razorpay_order_id}|${body.razorpay_payment_id}`);if(!timingSafeEqual(expected,body.razorpay_signature))return c.json({error:{message:'Invalid payment signature'}},400);const owned=await c.env.DB.prepare("SELECT id FROM payments WHERE provider='RAZORPAY' AND razorpay_order_id=? AND user_uid=?").bind(body.razorpay_order_id,c.get('user').uid).first();if(!owned)return c.json({error:{message:'Order does not belong to this account'}},403);return c.json({data:{verified:true,status:'PENDING_WEBHOOK',message:'Signature verified. Premium activates after server confirmation.'}})});

app.post('/v1/payments/cashfree/webhook',cashfreeWebhook);

app.post('/v1/payments/webhook',async c=>{if(!c.env.RAZORPAY_WEBHOOK_SECRET)return c.json({error:{message:'Webhook is not configured'}},503);const signature=c.req.header('x-razorpay-signature')||'';if(!/^[a-f0-9]{64}$/i.test(signature))return c.json({error:{message:'Invalid signature'}},400);const raw=await webhookText(c),expected=await hmacHex(c.env.RAZORPAY_WEBHOOK_SECRET,raw);if(!timingSafeEqual(signature,expected))return c.json({error:{message:'Invalid signature'}},400);let event:any;try{event=JSON.parse(raw)}catch{return c.json({error:{message:'Invalid payload'}},400)}if(!event||typeof event!=='object'||Array.isArray(event)||typeof event.event!=='string')return c.json({error:{message:'Invalid payload'}},400);const eventId=c.req.header('x-razorpay-event-id')||await sha256(raw),stamp=now();const prior=await c.env.DB.prepare('SELECT processing_status,payload_sha256 FROM payment_events WHERE event_id=?').bind(eventId).first<{processing_status:string;payload_sha256:string}>();if(prior?.payload_sha256&&prior.payload_sha256!==await sha256(raw))return c.json({error:{message:'Conflicting payment event'}},409);if(prior?.processing_status==='PROCESSED'||prior?.processing_status==='IGNORED')return c.json({ok:true,duplicate:true});await c.env.DB.prepare("INSERT OR IGNORE INTO payment_events(event_id,event_type,payload_sha256,processing_status,received_at) VALUES(?,?,?,'RECEIVED',?)").bind(eventId,event.event,await sha256(raw),stamp).run();if(event.event!=='payment.captured'&&event.event!=='payment.failed'&&event.event!=='refund.processed'){await c.env.DB.prepare("UPDATE payment_events SET processing_status='IGNORED',processed_at=? WHERE event_id=?").bind(stamp,eventId).run();return c.json({ok:true})}
  const entity=event.payload?.payment?.entity||event.payload?.refund?.entity;if(!entity){await c.env.DB.prepare("UPDATE payment_events SET processing_status='FAILED',error_redacted='missing entity',processed_at=? WHERE event_id=?").bind(stamp,eventId).run();return c.json({error:{message:'Missing payment entity'}},400)}const orderId=entity.order_id;const payment=event.event==='refund.processed'?await c.env.DB.prepare('SELECT p.*,pl.listing_allowance,pl.duration_days FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE p.razorpay_payment_id=?').bind(entity?.payment_id||'').first<any>():orderId?await c.env.DB.prepare('SELECT p.*,pl.listing_allowance,pl.duration_days FROM payments p JOIN plans pl ON pl.id=p.plan_id WHERE p.razorpay_order_id=?').bind(orderId).first<any>():null;const amountValid=event.event==='refund.processed'?entity.amount<=payment?.amount_minor:entity.amount===payment?.amount_minor;if(!payment||!amountValid||entity.currency!=='INR'){await c.env.DB.prepare("UPDATE payment_events SET processing_status='FAILED',error_redacted='order validation failed',processed_at=? WHERE event_id=?").bind(stamp,eventId).run();return c.json({error:{message:'Order validation failed'}},400)}
  if(event.event==='payment.captured'&&payment.access_revoked_at){
    await c.env.DB.prepare("UPDATE payment_events SET payment_id=?,processing_status='IGNORED',error_redacted='access explicitly revoked',processed_at=? WHERE event_id=?").bind(payment.id,stamp,eventId).run();
    return c.json({ok:true,accessRevoked:true});
  }
  if(event.event==='payment.captured'){
    // Never resurrect a refunded payment; only grant when the payment row is CAPTURED after this update.
    const expires=new Date(new Date(stamp).getTime()+(payment.purchased_days??payment.duration_days)*86400000).toISOString();
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE payments SET razorpay_payment_id=?,status='CAPTURED',updated_at=? WHERE id=? AND access_revoked_at IS NULL AND status NOT IN ('CAPTURED','REFUNDED')").bind(entity.id,stamp,payment.id),
      c.env.DB.prepare("INSERT OR IGNORE INTO subscriptions(id,user_uid,plan_id,payment_id,allowance_total,starts_at,expires_at,status,created_at,updated_at) SELECT ?,?,?,?,?,?,?,'ACTIVE',?,? WHERE EXISTS (SELECT 1 FROM payments WHERE id=? AND status='CAPTURED' AND access_revoked_at IS NULL)").bind(id(),payment.user_uid,payment.plan_id,payment.id,payment.purchased_limit??payment.listing_allowance,stamp,expires,stamp,stamp,payment.id),
      c.env.DB.prepare("UPDATE subscriptions SET purchased_name=COALESCE(purchased_name,?),purchased_mode=COALESCE(purchased_mode,?) WHERE payment_id=?").bind(payment.purchased_name,payment.purchased_mode,payment.id),
      c.env.DB.prepare(`INSERT OR IGNORE INTO credit_lots(id,user_uid,payment_id,source,total,remaining,expires_at,created_at)
        SELECT 'purchase-'||s.payment_id,s.user_uid,s.payment_id,'PURCHASE',s.allowance_total,s.allowance_total,s.expires_at,? FROM subscriptions s JOIN payments p ON p.id=s.payment_id WHERE s.payment_id=? AND s.purchased_mode='PROPERTY_CREDITS' AND s.status='ACTIVE' AND p.access_revoked_at IS NULL`)
        .bind(stamp,payment.id),
      c.env.DB.prepare("UPDATE payment_events SET payment_id=?,processing_status='PROCESSED',processed_at=? WHERE event_id=?").bind(payment.id,stamp,eventId)
    ]);
  }else if(event.event==='payment.failed'){
    // A failed attempt must not override a later successful capture on the same order.
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE payments SET status='FAILED',updated_at=? WHERE id=? AND status IN ('CREATED','AUTHORIZED')").bind(stamp,payment.id),
      c.env.DB.prepare("UPDATE payment_events SET payment_id=?,processing_status='PROCESSED',processed_at=? WHERE event_id=?").bind(payment.id,stamp,eventId)
    ]);
  }else{
    const fullRefund=entity.amount===payment.amount_minor;
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE payments SET status='REFUNDED',updated_at=? WHERE id=? AND ?=1").bind(stamp,payment.id,fullRefund?1:0),
      c.env.DB.prepare("UPDATE credit_lots SET revoked_at=? WHERE payment_id=? AND ?=1").bind(stamp,payment.id,fullRefund?1:0),
      c.env.DB.prepare("UPDATE subscriptions SET status='REFUNDED',updated_at=? WHERE payment_id=? AND ?=1").bind(stamp,payment.id,fullRefund?1:0),
      c.env.DB.prepare("UPDATE payment_events SET payment_id=?,processing_status='PROCESSED',processed_at=? WHERE event_id=?").bind(payment.id,stamp,eventId)
    ]);
  }
  return c.json({ok:true})});

// Restore unresolved purchases after a refresh, a closed checkout or a lost browser session.
app.get('/v1/me/payment-orders',authenticate,async c=>{
  const rows=await c.env.DB.prepare(`SELECT provider_order_id id,purchased_name name,purchased_mode mode,amount_minor amount,status,created_at createdAt
    FROM payments WHERE user_uid=? AND provider='CASHFREE' AND cashfree_mode=? AND access_revoked_at IS NULL
    AND status IN ('CREATED','AUTHORIZED') ORDER BY created_at DESC LIMIT 10`)
    .bind(c.get('user').uid,c.env.CASHFREE_MODE??'sandbox').all();
  return c.json({data:rows.results});
});

app.get('/v1/payments/:orderId/methods',authenticate,async c=>{
  const user=c.get('user');
  const payment=await c.env.DB.prepare("SELECT user_uid,amount_minor,cashfree_mode FROM payments WHERE provider='CASHFREE' AND provider_order_id=? AND (user_uid=? OR ?='ADMIN')")
    .bind(c.req.param('orderId'),user.uid,user.role).first<any>();
  if(!payment)return c.json({error:{message:'Order not found'}},404);
  if(payment.cashfree_mode!==c.env.CASHFREE_MODE)return c.json({error:{message:'This order belongs to a different payment environment.'}},409);
  const limit=await rateLimit(c,'cashfree-methods',10,60000);
  if(!limit.allowed)return c.json({error:{message:'Please wait before checking payment methods again.'}},429);
  try{return c.json({data:await cashfreeMethods(c.env,payment.amount_minor,c.req.header('user-agent')||'')});}
  catch{return c.json({error:{message:'Cashfree payment methods could not be checked. Please try again or contact support.'}},503);}
});

app.get('/v1/payments/:orderId/status',authenticate,async c=>{
  const orderId=c.req.param('orderId'),uid=c.get('user').uid;
  const payment=await c.env.DB.prepare("SELECT * FROM payments WHERE user_uid=? AND (provider_order_id=? OR (provider='RAZORPAY' AND razorpay_order_id=?))").bind(uid,orderId,orderId).first<any>();
  if(!payment)return c.json({error:{code:'NOT_FOUND',message:'Order not found'}},404);
  if(payment.provider==='CASHFREE')try{await reconcileCashfree(c.env,payment,7500);}catch{return c.json({error:{code:'CONFIRMATION_PENDING',message:'Payment confirmation is temporarily unavailable. Please check again shortly.'}},503);}
  const row=await c.env.DB.prepare("SELECT p.status,p.purchased_mode,p.provider,s.expires_at,s.status subscription_status FROM payments p LEFT JOIN subscriptions s ON s.payment_id=p.id WHERE p.id=?").bind(payment.id).first<any>();
  return c.json({data:{status:row.status,active:row.subscription_status==='ACTIVE'&&Boolean(row.expires_at&&row.expires_at>now()),expiresAt:row.expires_at,owner:row.purchased_mode==='LISTING_ALLOWANCE',provider:row.provider}});
});

const contactInput=z.object({name:z.string().trim().min(2).max(120),email:z.string().trim().email().max(254),phone:z.string().trim().regex(/^[0-9+ -]{0,15}$/).optional(),topic:z.enum(['GENERAL','LISTING','ACCOUNT','PAYMENT','REPORT']).default('GENERAL'),message:z.string().trim().min(10).max(3000),turnstileToken:z.string().max(2048).optional()});
app.post('/v1/contact',optionalAuthenticate,async c=>{
  const rl=await rateLimit(c,'contact',5,3_600_000);if(!rl.allowed)return c.json({error:{code:'RATE_LIMITED',message:'Too many messages from this connection. Please try again later.'}},429);
  const parsed=contactInput.safeParse(await c.req.json().catch(()=>null));if(!parsed.success)return c.json({error:{code:'INVALID_INPUT',message:'Please enter your name, a valid email and a message of at least 10 characters.'}},400);
  if(c.env.TURNSTILE_SECRET_KEY&&!await verifyTurnstile(c.env.TURNSTILE_SECRET_KEY,parsed.data.turnstileToken||'',c.req.header('cf-connecting-ip')))return c.json({error:{code:'TURNSTILE_FAILED',message:'Please complete the verification check and try again.'}},400);
  const stamp=now(),x=parsed.data;
  await c.env.DB.prepare("INSERT INTO contact_messages(id,name,email,phone,topic,message,user_uid,status,ip_hash,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'NEW',?,?,?)").bind(id(),x.name,x.email,x.phone||null,x.topic,x.message,c.get('user')?.uid||null,null,stamp,stamp).run();
  return c.json({data:{received:true}},201);
});

app.get('/v1/images/*',optionalAuthenticate,async c=>{
  const key=c.req.path.replace('/v1/images/','');
  const image=await c.env.DB.prepare("SELECT i.*,p.state,p.owner_uid property_owner FROM property_images i JOIN properties p ON p.id=i.property_id WHERE i.public_key=? AND i.status='PUBLISHED' AND p.state='APPROVED'").bind(key).first<any>();
  if(!image)return c.json({error:{message:'Not found'}},404);
  const free=await freePropertyIds(c.env.DB);
  const access=await propertyAccess(c,image.property_id);
  const allowed=await isCoverPhoto(c,image)||!access.adminLocked&&(await freePhoto(c,image,free.ids)||access.unlocked);
  c.header('cache-control','private, no-store');
  if(!allowed)return c.json({error:{code:'PHOTO_LOCKED',message:'Unlock this property to view this photo'}},403);
  const headers={'content-type':image.content_type,'cache-control':'private, no-store','x-content-type-options':'nosniff'};
  void headers;
  const response=await photoResponse(c,image,key);
  return response??c.json({error:{message:'Not found'}},404);
});

app.route('/',management);
app.onError((error,c)=>{if(error instanceof RequestBodyError)return c.json({error:{code:error.code,message:error.message}},error.status);if(error instanceof SyntaxError)return c.json({error:{code:'INVALID_JSON',message:'Send a valid JSON request.'}},400);const safety=uploadSafetyError(error);if(safety)return c.json({error:{code:safety[0],message:safety[1]}},safety[2]);console.error(JSON.stringify({level:'error',requestId:c.get('requestId'),path:c.req.path,errorType:error.name}));return c.json({error:{code:'INTERNAL_ERROR',message:'Something went wrong',requestId:c.get('requestId')}},500)});
app.notFound(c=>c.json({error:{code:'NOT_FOUND',message:'Route not found'}},404));

export { RateLimiter };
export default {fetch:app.fetch,async scheduled(_controller:ScheduledController,env:Env){if(_controller.cron==='*/5 * * * *'){const result=await runCashfreeMaintenance(env);console.log(JSON.stringify({event:'cashfree_reconciliation',...result}));return;}const stamp=now();const retention=await env.DB.prepare("SELECT value_json FROM settings WHERE key='contact_retention_days'").first<{value_json:string}>();const days=Math.max(30,Math.min(3650,Number(retention?.value_json)||365));const cutoff=new Date(Date.now()-days*86400000).toISOString();await env.DB.batch([env.DB.prepare("DELETE FROM contact_messages WHERE retention_hold=0 AND updated_at<?").bind(cutoff),env.DB.prepare("UPDATE subscriptions SET status='EXPIRED',updated_at=? WHERE status='ACTIVE' AND expires_at<=?").bind(stamp,stamp),env.DB.prepare("DELETE FROM audit_logs WHERE created_at < datetime('now','-730 days')")]);}};
