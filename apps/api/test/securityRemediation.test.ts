// Audit-only fixtures: no Cloudflare binding, Firebase project or payment network access.
// Security regressions exercise the real JWT verifier and actual Worker locally.
import {beforeAll,beforeEach,afterEach,it,expect,vi} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {generateKeyPair,SignJWT} from 'jose';
const keys=vi.hoisted(()=>({publicKey:null as any,privateKey:null as any}));
vi.mock('jose',async original=>({...await original<typeof import('jose')>(),createRemoteJWKSet:()=>async()=>keys.publicKey}));
import worker from '../src/index';
import {cashfreeSignature} from '../src/lib/cashfree';
import {hmacHex} from '../src/lib/security';
import {clearPrivateDrafts} from '../../web/src/lib/privateDrafts';
import type {Env} from '../src/types';

let db:DatabaseSync,env:Env,hook:undefined|((sql:string)=>Promise<void>);
const stamp=()=>new Date().toISOString();
const listing={title:'Synthetic audit house',description:'Synthetic property description for isolated audit only.',purpose:'SALE',propertyType:'House',priceMinor:450000000,bedrooms:2,bathrooms:2,areaSqft:1200,locality:'Audit Town',address:'Synthetic private address',submit:false};

beforeAll(async()=>{Object.assign(keys,await generateKeyPair('RS256'));});
async function token(uid='customer',claims:Record<string,unknown>={},otherKey?:any){return new SignJWT({email:uid+'@example.invalid',auth_time:Math.floor(Date.now()/1000),email_verified:true,...(uid==='admin'?{firebase:{sign_in_second_factor:'totp'}}:{}),...claims}).setProtectedHeader({alg:'RS256'}).setSubject(uid).setIssuer('https://securetoken.google.com/audit-local').setAudience('audit-local').setIssuedAt().setExpirationTime('1h').sign(otherKey||keys.privateKey);}
function prepared(sql:string){let args:any[]=[];const s={bind:(...v:any[])=>{args=v.map(x=>x instanceof ArrayBuffer?new Uint8Array(x):x);return s;},first:async()=>{const row=db.prepare(sql).get(...args)||null;await hook?.(sql);return row;},all:async()=>({success:true,results:db.prepare(sql).all(...args)}),run:async()=>{const r=db.prepare(sql).run(...args);return {success:true,meta:{changes:Number(r.changes)},results:[]};}};return s;}
beforeEach(()=>{
 db=new DatabaseSync(':memory:');const migrations=new URL('../../../migrations/',import.meta.url);for(const file of readdirSync(migrations).filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(new URL(file,migrations),'utf8'));
 for(const [uid,role] of [['admin','ADMIN'],['ownerA','OWNER'],['ownerB','OWNER'],['customer','CUSTOMER']])db.prepare("INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9000000000',?,'ACTIVE',?,?)").run(uid!,uid+'@example.invalid',uid!,role!,stamp(),stamp());
 env={DB:{prepare:prepared,batch:async(statements:any[])=>{db.exec('BEGIN');try{const rows=[];for(const s of statements)rows.push(await s.run());db.exec('COMMIT');return rows;}catch(e){db.exec('ROLLBACK');throw e;}}},RATE_LIMITER:{idFromName:(n:string)=>n,get:()=>({fetch:async()=>Response.json({allowed:true,reset:Date.now()+60000})})},ENVIRONMENT:'test',REQUIRE_VERIFIED_EMAIL:'true',REQUIRE_ADMIN_MFA:'true',FIREBASE_PROJECT_ID:'audit-local',ALLOWED_ORIGINS:'https://audit.local',IMAGES_PUBLIC_URL:'https://audit.local/v1/images',MAX_UPLOAD_BYTES:'1400000',MAX_PROPERTY_IMAGES:'10',DEFAULT_OWNER_QUOTA:'5',PAYMENT_PROVIDER:'CASHFREE',PAYMENT_CHECKOUT_ENABLED:'false'} as unknown as Env;
 hook=undefined;vi.stubGlobal('fetch',vi.fn(async()=>{throw new Error('AUDIT_NETWORK_DISABLED');}));
});
afterEach(()=>{hook=undefined;db.close();vi.unstubAllGlobals();});
async function call(path:string,uid='',method='GET',body?:unknown,headers:Record<string,string>={}){return worker.fetch(new Request('https://audit.local'+path,{method,headers:{'content-type':'application/json',...(uid?{authorization:'Bearer '+await token(uid)}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)}),env,{} as any);}
function property(pid='p',state='DRAFT'){db.prepare("INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,area_sqft,locality,district,private_address,state,created_at,updated_at) VALUES(?,'ownerA',?,'Synthetic audit house','Synthetic audit description','SALE','House',10000,1000,'Audit Town','Villupuram','Synthetic private address',?,?,?)").run(pid,pid,state,stamp(),stamp());}
function image(id='photo',pid='p',order=0){db.prepare("INSERT INTO property_images(id,property_id,owner_uid,staging_key,public_key,sort_order,content_type,bytes,status,created_at,updated_at) VALUES(?,?,'ownerA',?,?,?,'image/jpeg',100,'PUBLISHED',?,?)").run(id,pid,'database/'+id,'d1/'+id,order,stamp(),stamp());db.prepare('INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)').run(id,new Uint8Array(readFileSync(new URL('./fixtures/photo-800x600.jpg',import.meta.url))),stamp());}

it('FIX-AUTH-01 real local RS256 verification rejects forged signatures, wrong project, expiry and HMAC algorithms',async()=>{
 const other=await generateKeyPair('RS256');const invalid=[await token('customer',{},other.privateKey),await new SignJWT({email:'customer@example.invalid',auth_time:1}).setProtectedHeader({alg:'RS256'}).setSubject('customer').setIssuer('https://securetoken.google.com/other').setAudience('audit-local').setIssuedAt().setExpirationTime('1h').sign(keys.privateKey),await new SignJWT({email:'customer@example.invalid',auth_time:1}).setProtectedHeader({alg:'RS256'}).setSubject('customer').setIssuer('https://securetoken.google.com/audit-local').setAudience('other').setIssuedAt().setExpirationTime('1h').sign(keys.privateKey),await new SignJWT({email:'customer@example.invalid',auth_time:1}).setProtectedHeader({alg:'RS256'}).setSubject('customer').setIssuer('https://securetoken.google.com/audit-local').setAudience('audit-local').setIssuedAt().setExpirationTime(Math.floor(Date.now()/1000)-60).sign(keys.privateKey),await new SignJWT({sub:'customer'}).setProtectedHeader({alg:'HS256'}).sign(new Uint8Array(32))];
 for(const t of invalid)expect((await call('/v1/me','','GET',undefined,{authorization:'Bearer '+t})).status).toBe(401);
 expect((await call('/v1/me','customer')).status).toBe(200);expect(fetch).not.toHaveBeenCalled();
});
it('FIX-AUTH-02 D1 role beats signed client role claim; blocked/revoked/deleted sessions fail closed',async()=>{
 expect((await call('/v1/manage/users','','GET',undefined,{authorization:'Bearer '+await token('customer',{role:'ADMIN'})})).status).toBe(403);
 db.exec("UPDATE users SET status='BLOCKED' WHERE firebase_uid='customer'");expect((await call('/v1/me','customer')).status).toBe(401);
 db.exec("UPDATE users SET status='ACTIVE',sessions_valid_after=9999999999 WHERE firebase_uid='customer'");expect((await call('/v1/me','customer')).status).toBe(401);
 db.prepare("INSERT INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES('ownerB','admin',?,'deleted@example.invalid')").run(stamp());expect((await call('/v1/me','ownerB')).status).toBe(401);
});
it('FIX-IDOR-01 signed owner B cannot read/edit owner A workspace, images or listing and customer cannot invoke admin actions',async()=>{
 property();image();
 for(const [path,method,body] of [['/v1/workspace/listings/p','GET',undefined],['/v1/workspace/images/photo','GET',undefined],['/v1/owner/properties/p','PUT',listing],['/v1/workspace/listings/p/images/photo','DELETE',undefined],['/v1/workspace/listings/p/images/photo/category','PATCH',{category:'HALL'}]] as const){const r=await call(path,'ownerB',method,body);expect([403,404,409]).toContain(r.status);}
 for(const [path,method,body] of [['/v1/manage/users/customer/credits','POST',{}],['/v1/manage/settings','PATCH',{initial_property_credits:1000}],['/v1/admin/properties/p/review','POST',{decision:'APPROVE'}],['/v1/manage/payments/reconcile','POST',{}]] as const)expect((await call(path,'customer',method,body)).status).toBe(403);
 expect(db.prepare("SELECT COUNT(*) n FROM property_images WHERE status='PUBLISHED'").get()?.n).toBe(1);
});
it('FIX-PHOTO-01 cover remains public; additional photo is denied and archived originals disappear under real signed authentication',async()=>{
 property('p','APPROVED');image('cover');image('extra','p',1);db.exec("UPDATE properties SET free_preview=0 WHERE id='p'; UPDATE settings SET value_json='1' WHERE key='free_photo_count'");
 expect((await call('/v1/images/d1/cover')).status).toBe(200);expect((await call('/v1/images/d1/extra','customer')).status).toBe(403);
 db.exec("UPDATE properties SET state='ARCHIVED' WHERE id='p'");expect((await call('/v1/images/d1/cover')).status).toBe(404);
});

it('FIX-EMAIL denies unverified sensitive actions but permits profile and verifies refreshed claims',async()=>{
 const header={authorization:'Bearer '+await token('ownerA',{email_verified:false})};
 expect((await call('/v1/me','','GET',undefined,header)).status).toBe(200);
 for(const path of ['/v1/owner/properties','/v1/properties/p/unlock','/v1/properties/p/enquiries','/v1/payments/order','/v1/me/owner']){const response=await call(path,'','POST',listing,header);expect(response.status).toBe(403);expect((await response.json() as any).error.code).toBe('EMAIL_NOT_VERIFIED');}
 expect((await call('/v1/owner/properties','ownerA','POST',listing)).status).toBe(201);
 property('free','APPROVED');db.exec("UPDATE properties SET free_preview=1 WHERE id='free'");
 const free=await call('/v1/properties/free','','GET',undefined,{authorization:'Bearer '+await token('customer',{email_verified:false})});expect(free.status).toBe(200);expect((await free.json() as any).data.ownerPhone).toBeUndefined();
});
it('FIX-MFA denies single-factor admin on private/public capabilities and requires recent auth for writes',async()=>{
 property('p','APPROVED');
 const single={authorization:'Bearer '+await token('admin',{firebase:undefined})};
 const profile=await call('/v1/me','','GET',undefined,single);expect(profile.status).toBe(200);expect((await profile.json() as any).data.adminMfaRequired).toBe(true);
 for(const path of ['/v1/manage/users','/v1/workspace/listings/p','/v1/properties/p'])expect((await call(path,'','GET',undefined,single)).status).toBe(403);
 expect((await call('/v1/me/profile','','PATCH',{name:'Altered admin'},single)).status).toBe(403);
 expect((await call('/v1/manage/users','admin')).status).toBe(200);
 const stale={authorization:'Bearer '+await token('admin',{auth_time:Math.floor(Date.now()/1000)-601})};
 const response=await call('/v1/manage/settings','','PATCH',{district:'Safe district'},stale);expect(response.status).toBe(403);expect((await response.json() as any).error.code).toBe('ADMIN_REAUTH_REQUIRED');
 expect((await call('/v1/manage/settings','admin','PATCH',{district:'Safe district'})).status).toBe(200);
});
it('FIX-RESTRICT refuses every restricted workspace photo mutation and keeps bytes unchanged',async()=>{
 property();image();const before=db.prepare('SELECT length(data) n FROM property_image_data').get()?.n;db.exec("UPDATE users SET listing_restricted=1 WHERE firebase_uid='ownerA'");
 expect((await call('/v1/workspace/listings/p/images/photo/category','ownerA','PATCH',{category:'HALL'})).status).toBe(403);
 expect((await call('/v1/workspace/listings/p/images/photo','ownerA','DELETE')).status).toBe(403);
 expect(db.prepare('SELECT length(data) n FROM property_image_data').get()?.n).toBe(before);
});
it('FIX-REVIEW atomically rejects an intervening owner revision and publishes no staged photo',async()=>{
 property('p','PENDING_REVIEW');image();db.exec("UPDATE property_images SET status='STAGED',public_key=NULL");
 let release!:()=>void,seen!:()=>void;const reached=new Promise<void>(r=>seen=r),pause=new Promise<void>(r=>release=r);
 hook=async sql=>{if(sql==='SELECT state,owner_uid,revision FROM properties WHERE id=?'){seen();await pause;}};
 const approving=call('/v1/admin/properties/p/review','admin','POST',{decision:'APPROVE',revision:1});await reached;
 try{expect((await call('/v1/owner/properties/p','ownerA','PUT',{...listing,submit:true})).status).toBe(200);}finally{release();}
 expect((await approving).status).toBe(409);expect(db.prepare("SELECT state FROM properties WHERE id='p'").get()?.state).toBe('PENDING_REVIEW');expect(db.prepare("SELECT status FROM property_images").get()?.status).toBe('STAGED');
 expect(db.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='PROPERTY_APPROVED'").get()?.n).toBe(0);
});
it('FIX-REVIEW requires an explicit revision, supports valid approval/rejection and avoids duplicate audits',async()=>{
 property('p','PENDING_REVIEW');image();db.exec("UPDATE property_images SET status='STAGED',public_key=NULL");
 expect((await call('/v1/admin/properties/p/review','admin','POST',{decision:'APPROVE'})).status).toBe(400);
 expect((await call('/v1/admin/properties/p/review','admin','POST',{decision:'APPROVE',revision:1})).status).toBe(200);
 expect((await call('/v1/admin/properties/p/review','admin','POST',{decision:'APPROVE',revision:1})).status).toBe(409);
 expect(db.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action='PROPERTY_APPROVED'").get()?.n).toBe(1);expect(db.prepare('SELECT status FROM property_images').get()?.status).toBe('PUBLISHED');
 property('rejected','PENDING_REVIEW');expect((await call('/v1/admin/properties/rejected/review','admin','POST',{decision:'REJECT',reason:'Synthetic duplicate',revision:1})).status).toBe(200);
 expect(db.prepare("SELECT state FROM properties WHERE id='rejected'").get()?.state).toBe('REJECTED');
});
it('FIX-JSON rejects null, arrays, scalar and malformed requests on protected handlers without mutations',async()=>{
 for(const [path,uid] of [['/v1/me/profile','customer'],['/v1/workspace/enquiries/x','ownerA'],['/v1/manage/messages/x','admin'],['/v1/manage/listings/p/credits','admin'],['/v1/admin/users/ownerB/role','admin']] as const)for(const value of [null,[],42,'text'])expect((await call(path,uid,'PATCH',value)).status).toBe(400);
});
it('FIX-BODY stops oversized JSON and signed webhook streams and rejects missing signatures without draining',async()=>{
 const huge={name:'x'.repeat(70000)};expect((await call('/v1/me/profile','customer','PATCH',huge)).status).toBe(413);
 env.CASHFREE_MODE='sandbox';env.CASHFREE_APP_ID='synthetic-app';env.CASHFREE_SECRET_KEY='synthetic-secret';
 const raw=JSON.stringify({type:'WEBHOOK',data:{test_object:'connectivity'}}),timestamp=String(Date.now());
 expect((await worker.fetch(new Request('https://audit.local/v1/payments/cashfree/webhook',{method:'POST',headers:{'x-webhook-timestamp':timestamp,'x-webhook-signature':await cashfreeSignature(env.CASHFREE_SECRET_KEY,timestamp,raw)},body:raw}),env,{} as any)).status).toBe(200);
 const big='x'.repeat(140000);expect((await worker.fetch(new Request('https://audit.local/v1/payments/cashfree/webhook',{method:'POST',headers:{'x-webhook-timestamp':timestamp,'x-webhook-signature':await cashfreeSignature(env.CASHFREE_SECRET_KEY,timestamp,big)},body:big}),env,{} as any)).status).toBe(413);
 let reads=0;const stream=new ReadableStream<Uint8Array>({pull(c){reads++;c.enqueue(new Uint8Array(4096));}});const r=await worker.fetch(new Request('https://audit.local/v1/payments/cashfree/webhook',{method:'POST',body:stream,duplex:'half'} as RequestInit),env,{} as any);expect(r.status).toBe(400);expect(reads).toBeLessThanOrEqual(1);await stream.cancel();
});
it('FIX-CONFLICT returns actionable 409 for a different UID with the same email without stealing profile/credits',async()=>{
 const before=db.prepare("SELECT * FROM credit_lots WHERE user_uid='customer'").all();const response=await call('/v1/me','','GET',undefined,{authorization:'Bearer '+await token('new-identity',{email:'customer@example.invalid'})});expect(response.status).toBe(409);expect((await response.json() as any).error.code).toBe('ACCOUNT_PROFILE_CONFLICT');
 expect(db.prepare("SELECT * FROM users WHERE firebase_uid='new-identity'").get()).toBeUndefined();expect(db.prepare("SELECT * FROM credit_lots WHERE user_uid='customer'").all()).toEqual(before);
});
it('FIX-EMAIL synchronizes verified changes only within the same UID and never takes another profile email',async()=>{
 const uid='customer',before=db.prepare("SELECT SUM(remaining) n FROM credit_lots WHERE user_uid='customer'").get()?.n;
 const unverified=await call('/v1/me','','GET',undefined,{authorization:'Bearer '+await token(uid,{email:'new@example.invalid',email_verified:false})});expect(unverified.status).toBe(200);expect((await unverified.json() as any).data.email).toBe('new@example.invalid');expect(db.prepare("SELECT email FROM users WHERE firebase_uid='customer'").get()?.email).toBe('customer@example.invalid');
 expect((await call('/v1/me','','GET',undefined,{authorization:'Bearer '+await token(uid,{email:'new@example.invalid'})})).status).toBe(200);expect(db.prepare("SELECT email FROM users WHERE firebase_uid='customer'").get()?.email).toBe('new@example.invalid');
 expect((await call('/v1/me','','GET',undefined,{authorization:'Bearer '+await token(uid,{email:'ownerA@example.invalid'})})).status).toBe(409);expect(db.prepare("SELECT email FROM users WHERE firebase_uid='ownerA'").get()?.email).toBe('ownerA@example.invalid');expect(db.prepare("SELECT SUM(remaining) n FROM credit_lots WHERE user_uid='customer'").get()?.n).toBe(before);
});
it('FIX-PRIVACY omits IP fingerprints and honors retention holds during scheduled cleanup',async()=>{
 expect((await call('/v1/contact','','POST',{name:'Synthetic audit',email:'support@example.invalid',message:'Synthetic support request with no private data.'},{'cf-connecting-ip':'192.0.2.10'})).status).toBe(201);const m=db.prepare('SELECT id,ip_hash FROM contact_messages').get()!;expect(m.ip_hash).toBeNull();
 expect((await call('/v1/manage/messages/'+m.id,'admin','PATCH',{retentionHold:true})).status).toBe(200);
 db.prepare("UPDATE contact_messages SET updated_at='2000-01-01T00:00:00.000Z'").run();
 await worker.scheduled({cron:'15 2 * * *'} as any,env);expect(db.prepare('SELECT COUNT(*) n FROM contact_messages').get()?.n).toBe(1);
 await call('/v1/manage/messages/'+m.id,'admin','PATCH',{retentionHold:false});db.prepare("UPDATE contact_messages SET updated_at='2000-01-01T00:00:00.000Z'").run();await worker.scheduled({cron:'15 2 * * *'} as any,env);expect(db.prepare('SELECT COUNT(*) n FROM contact_messages').get()?.n).toBe(0);
});
it('FIX-DRAFT clears only private drafts and tolerates unavailable storage',()=>{
 const store=new Map([['vilha-draft-customer-new','PRIVATE'],['unrelated','KEEP']]);vi.stubGlobal('localStorage',{get length(){return store.size;},key:(i:number)=>[...store.keys()][i]??null,removeItem:(k:string)=>store.delete(k)});clearPrivateDrafts();expect([...store.keys()]).toEqual(['unrelated']);
 vi.stubGlobal('localStorage',{get length(){throw new Error('blocked');}});expect(()=>clearPrivateDrafts()).not.toThrow();
 const authSource=readFileSync(new URL('../../web/src/AuthContext.tsx',import.meta.url),'utf8');expect(authSource).toMatch(/logout: async[\s\S]*?clearPrivateDrafts\(\)/);
});
it('FIX-LEGACY retries a recorded unfinished Razorpay event and rejects conflicting re-use',async()=>{
 env.RAZORPAY_WEBHOOK_SECRET='synthetic-legacy';const raw=JSON.stringify({event:'synthetic.ignored',payload:{}}),hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw)),digest=[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
 db.prepare("INSERT INTO payment_events(event_id,event_type,payload_sha256,processing_status,received_at) VALUES('retry-event','synthetic.ignored',?,'RECEIVED',?)").run(digest,stamp());
 const signature=await hmacHex(env.RAZORPAY_WEBHOOK_SECRET,raw);const response=await worker.fetch(new Request('https://audit.local/v1/payments/webhook',{method:'POST',headers:{'x-razorpay-event-id':'retry-event','x-razorpay-signature':signature},body:raw}),env,{} as any);expect(response.status).toBe(200);expect(db.prepare("SELECT processing_status FROM payment_events WHERE event_id='retry-event'").get()?.processing_status).toBe('IGNORED');
 const changed=JSON.stringify({event:'different.event'});const conflict=await worker.fetch(new Request('https://audit.local/v1/payments/webhook',{method:'POST',headers:{'x-razorpay-event-id':'retry-event','x-razorpay-signature':await hmacHex(env.RAZORPAY_WEBHOOK_SECRET,changed)},body:changed}),env,{} as any);expect(conflict.status).toBe(409);
});
it('FIX-LEGACY recovers capture after a transaction failure without granting a paid credit twice',async()=>{
 env.RAZORPAY_WEBHOOK_SECRET='synthetic-legacy';
 db.prepare("INSERT INTO payments(id,user_uid,plan_id,razorpay_order_id,amount_minor,currency,status,receipt,created_at,updated_at,purchased_name,purchased_mode,purchased_days,purchased_limit) VALUES('legacy','customer','contact-1','legacy-order',4900,'INR','CREATED','r',?,?,'Property credits','PROPERTY_CREDITS',1,2)").run(stamp(),stamp());
 const raw=JSON.stringify({event:'payment.captured',payload:{payment:{entity:{id:'legacy-payment',order_id:'legacy-order',amount:4900,currency:'INR'}}}}),signature=await hmacHex(env.RAZORPAY_WEBHOOK_SECRET,raw);
 const send=()=>worker.fetch(new Request('https://audit.local/v1/payments/webhook',{method:'POST',headers:{'x-razorpay-event-id':'capture-retry','x-razorpay-signature':signature},body:raw}),env,{} as any);
 const batch=env.DB.batch.bind(env.DB);let fail=true;env.DB.batch=(async(statements:any)=>{if(fail){fail=false;throw new Error('Synthetic database outage');}return batch(statements);}) as any;
 expect((await send()).status).toBe(500);expect(db.prepare("SELECT processing_status FROM payment_events WHERE event_id='capture-retry'").get()?.processing_status).toBe('RECEIVED');
 expect((await send()).status).toBe(200);expect((await send()).status).toBe(200);
 expect(db.prepare("SELECT COUNT(*) n,SUM(remaining) credits FROM credit_lots WHERE payment_id='legacy'").get()).toMatchObject({n:1,credits:2});
});
it('FIX-METADATA strips a raw API upload and removes metadata from legacy D1 responses without rewriting stored data',async()=>{
 property();const original=readFileSync(new URL('./fixtures/photo-800x600.jpg',import.meta.url)),marker=Buffer.from('Exif\0\0SYNTHETIC_PRIVATE_GPS'),len=Buffer.alloc(2);len.writeUInt16BE(marker.length+2);
 const dirty=Buffer.concat([original.subarray(0,2),Buffer.from([255,225]),len,marker,original.subarray(2)]);
 const response=await worker.fetch(new Request('https://audit.local/v1/owner/properties/p/images',{method:'POST',headers:{authorization:'Bearer '+await token('ownerA'),'content-type':'image/jpeg'},body:dirty}),env,{} as any);
 expect(response.status).toBe(201);const id=(await response.json() as any).data.id;
 expect(Buffer.from(db.prepare('SELECT data FROM property_image_data WHERE image_id=?').get(id)?.data as Uint8Array).includes(marker)).toBe(false);
 db.prepare('UPDATE property_image_data SET data=? WHERE image_id=?').run(dirty,id);db.prepare("UPDATE property_images SET status='PUBLISHED',public_key='d1/'||id WHERE id=?").run(id);db.exec("UPDATE properties SET state='APPROVED' WHERE id='p'");
 for(const [path,uid] of [['/v1/images/d1/'+id,''],['/v1/workspace/images/'+id,'ownerA']] as const){const image=await call(path,uid);expect(image.status).toBe(200);expect(Buffer.from(await image.arrayBuffer()).includes(marker)).toBe(false);}
 expect(Buffer.from(db.prepare('SELECT data FROM property_image_data WHERE image_id=?').get(id)?.data as Uint8Array).includes(marker)).toBe(true);
});
