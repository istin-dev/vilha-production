// Audit-only fixtures: no Cloudflare binding, Firebase project or payment network access.
// FINDING tests assert vulnerable CURRENT behaviour; passing does not mean secure.
import {beforeAll,beforeEach,afterEach,it,expect,vi} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {generateKeyPair,SignJWT} from 'jose';
const keys=vi.hoisted(()=>({publicKey:null as any,privateKey:null as any}));
vi.mock('jose',async original=>({...await original<typeof import('jose')>(),createRemoteJWKSet:()=>async()=>keys.publicKey}));
import worker from '../../apps/api/src/index';
import type {Env} from '../../apps/api/src/types';

let db:DatabaseSync,env:Env,hook:undefined|((sql:string)=>Promise<void>);
const stamp=()=>new Date().toISOString();
const listing={title:'Synthetic audit house',description:'Synthetic property description for isolated audit only.',purpose:'SALE',propertyType:'House',priceMinor:450000000,bedrooms:2,bathrooms:2,areaSqft:1200,locality:'Audit Town',address:'Synthetic private address',submit:false};
const evidence:Record<string,unknown>={};
beforeAll(async()=>{Object.assign(keys,await generateKeyPair('RS256'));});
async function token(uid='customer',claims:Record<string,unknown>={},otherKey?:any){return new SignJWT({email:uid+'@example.invalid',auth_time:Math.floor(Date.now()/1000),email_verified:false,...claims}).setProtectedHeader({alg:'RS256'}).setSubject(uid).setIssuer('https://securetoken.google.com/audit-local').setAudience('audit-local').setIssuedAt().setExpirationTime('1h').sign(otherKey||keys.privateKey);}
function prepared(sql:string){let args:any[]=[];const s={bind:(...v:any[])=>{args=v.map(x=>x instanceof ArrayBuffer?new Uint8Array(x):x);return s;},first:async()=>{const row=db.prepare(sql).get(...args)||null;await hook?.(sql);return row;},all:async()=>({success:true,results:db.prepare(sql).all(...args)}),run:async()=>{const r=db.prepare(sql).run(...args);return {success:true,meta:{changes:Number(r.changes)},results:[]};}};return s;}
beforeEach(()=>{
 db=new DatabaseSync(':memory:');for(const file of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync('migrations/'+file,'utf8'));
 for(const [uid,role] of [['admin','ADMIN'],['ownerA','OWNER'],['ownerB','OWNER'],['customer','CUSTOMER']])db.prepare("INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9000000000',?,'ACTIVE',?,?)").run(uid,uid+'@example.invalid',uid,role,stamp(),stamp());
 env={DB:{prepare:prepared,batch:async(statements:any[])=>{db.exec('BEGIN');try{const rows=[];for(const s of statements)rows.push(await s.run());db.exec('COMMIT');return rows;}catch(e){db.exec('ROLLBACK');throw e;}}},RATE_LIMITER:{idFromName:(n:string)=>n,get:()=>({fetch:async()=>Response.json({allowed:true,reset:Date.now()+60000})})},ENVIRONMENT:'test',FIREBASE_PROJECT_ID:'audit-local',ALLOWED_ORIGINS:'https://audit.local',IMAGES_PUBLIC_URL:'https://audit.local/v1/images',MAX_UPLOAD_BYTES:'1400000',MAX_PROPERTY_IMAGES:'10',DEFAULT_OWNER_QUOTA:'5',PAYMENT_PROVIDER:'CASHFREE',PAYMENT_CHECKOUT_ENABLED:'false'} as unknown as Env;
 hook=undefined;vi.stubGlobal('fetch',vi.fn(async()=>{throw new Error('AUDIT_NETWORK_DISABLED');}));
});
afterEach(()=>{hook=undefined;db.close();vi.unstubAllGlobals();});
async function call(path:string,uid='',method='GET',body?:unknown,headers:Record<string,string>={}){return worker.fetch(new Request('https://audit.local'+path,{method,headers:{'content-type':'application/json',...(uid?{authorization:'Bearer '+await token(uid)}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)}),env,{} as any);}
function property(pid='p',state='DRAFT'){db.prepare("INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,area_sqft,locality,district,private_address,state,created_at,updated_at) VALUES(?,'ownerA',?,'Synthetic audit house','Synthetic audit description','SALE','House',10000,1000,'Audit Town','Villupuram','Synthetic private address',?,?,?)").run(pid,pid,state,stamp(),stamp());}
function image(id='photo',pid='p',order=0){db.prepare("INSERT INTO property_images(id,property_id,owner_uid,staging_key,public_key,sort_order,content_type,bytes,status,created_at,updated_at) VALUES(?,?,'ownerA',?,?,?,'image/jpeg',100,'PUBLISHED',?,?)").run(id,pid,'database/'+id,'d1/'+id,order,stamp(),stamp());db.prepare('INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,?)').run(id,new Uint8Array(100),stamp());}

it('NEW-AUTH-01 real local RS256 verification rejects forged signatures, wrong project, expiry and HMAC algorithms',async()=>{
 const other=await generateKeyPair('RS256');const invalid=[await token('customer',{},other.privateKey),await new SignJWT({email:'customer@example.invalid',auth_time:1}).setProtectedHeader({alg:'RS256'}).setSubject('customer').setIssuer('https://securetoken.google.com/other').setAudience('audit-local').setIssuedAt().setExpirationTime('1h').sign(keys.privateKey),await new SignJWT({email:'customer@example.invalid',auth_time:1}).setProtectedHeader({alg:'RS256'}).setSubject('customer').setIssuer('https://securetoken.google.com/audit-local').setAudience('other').setIssuedAt().setExpirationTime('1h').sign(keys.privateKey),await new SignJWT({email:'customer@example.invalid',auth_time:1}).setProtectedHeader({alg:'RS256'}).setSubject('customer').setIssuer('https://securetoken.google.com/audit-local').setAudience('audit-local').setIssuedAt().setExpirationTime(Math.floor(Date.now()/1000)-60).sign(keys.privateKey),await new SignJWT({sub:'customer'}).setProtectedHeader({alg:'HS256'}).sign(new Uint8Array(32))];
 for(const t of invalid)expect((await call('/v1/me','','GET',undefined,{authorization:'Bearer '+t})).status).toBe(401);
 expect((await call('/v1/me','customer')).status).toBe(200);expect(fetch).not.toHaveBeenCalled();
});
it('NEW-AUTH-02 D1 role beats signed client role claim; blocked/revoked/deleted sessions fail closed',async()=>{
 expect((await call('/v1/manage/users','','GET',undefined,{authorization:'Bearer '+await token('customer',{role:'ADMIN'})})).status).toBe(403);
 db.exec("UPDATE users SET status='BLOCKED' WHERE firebase_uid='customer'");expect((await call('/v1/me','customer')).status).toBe(401);
 db.exec("UPDATE users SET status='ACTIVE',sessions_valid_after=9999999999 WHERE firebase_uid='customer'");expect((await call('/v1/me','customer')).status).toBe(401);
 db.prepare("INSERT INTO account_deletions(user_uid,requested_by_uid,requested_at,replacement_email) VALUES('ownerB','admin',?,'deleted@example.invalid')").run(stamp());expect((await call('/v1/me','ownerB')).status).toBe(401);
});
it('NEW-AUTH-03 FINDING unverified email can submit a listing and single-factor admin can read all users',async()=>{
 expect((await call('/v1/owner/properties','ownerA','POST',{...listing,submit:true})).status).toBe(201);
 expect((await call('/v1/manage/users','admin')).status).toBe(200);
 console.log('EVIDENCE unverifiedEmailListing=201 adminWithoutSecondFactor=200');
});
it('NEW-IDOR-01 signed owner B cannot read/edit owner A workspace, images or listing and customer cannot invoke admin actions',async()=>{
 property();image();
 for(const [path,method,body] of [['/v1/workspace/listings/p','GET',undefined],['/v1/workspace/images/photo','GET',undefined],['/v1/owner/properties/p','PUT',listing],['/v1/workspace/listings/p/images/photo','DELETE',undefined],['/v1/workspace/listings/p/images/photo/category','PATCH',{category:'HALL'}]] as const){const r=await call(path,'ownerB',method,body);expect([403,404,409]).toContain(r.status);}
 for(const [path,method,body] of [['/v1/manage/users/customer/credits','POST',{}],['/v1/manage/settings','PATCH',{initial_property_credits:1000}],['/v1/admin/properties/p/review','POST',{decision:'APPROVE'}],['/v1/manage/payments/reconcile','POST',{}]] as const)expect((await call(path,'customer',method,body)).status).toBe(403);
 expect(db.prepare("SELECT COUNT(*) n FROM property_images WHERE status='PUBLISHED'").get()?.n).toBe(1);
});
it('NEW-PHOTO-01 cover remains public; additional photo is denied and archived originals disappear under real signed authentication',async()=>{
 property('p','APPROVED');image('cover');image('extra','p',1);db.exec("UPDATE properties SET free_preview=0 WHERE id='p'; UPDATE settings SET value_json='1' WHERE key='free_photo_count'");
 expect((await call('/v1/images/d1/cover')).status).toBe(200);expect((await call('/v1/images/d1/extra','customer')).status).toBe(403);
 db.exec("UPDATE properties SET state='ARCHIVED' WHERE id='p'");expect((await call('/v1/images/d1/cover')).status).toBe(404);
});
it('NEW-RESTRICT-01 FINDING listing-restricted owner can still change category and delete draft photos through workspace routes',async()=>{
 property();image();db.exec("UPDATE users SET listing_restricted=1 WHERE firebase_uid='ownerA'");
 expect((await call('/v1/owner/properties/p','ownerA','PUT',listing)).status).toBe(403);
 expect((await call('/v1/workspace/listings/p/images/photo/category','ownerA','PATCH',{category:'HALL'})).status).toBe(200);
 expect(db.prepare("SELECT category FROM property_images WHERE id='photo'").get()?.category).toBe('HALL');
 expect((await call('/v1/workspace/listings/p/images/photo','ownerA','DELETE')).status).toBe(200);
 expect(db.prepare('SELECT COUNT(*) n FROM property_image_data').get()?.n).toBe(0);
 console.log('EVIDENCE restrictedOwnerMainEdit=403 workspaceCategory=200 workspacePhotoDelete=200');
});
it('NEW-REVIEW-01 FINDING owner can change a pending revision while admin approval is in progress',async()=>{
 property('p','PENDING_REVIEW');let release!:()=>void,seen!:()=>void;const reached=new Promise<void>(r=>seen=r),pause=new Promise<void>(r=>release=r);
 hook=async(sql)=>{if(sql==='SELECT state,owner_uid FROM properties WHERE id=?'){seen();await pause;}};
 const approving=call('/v1/admin/properties/p/review','admin','POST',{decision:'APPROVE'});await reached;
 const updated=await call('/v1/owner/properties/p','ownerA','PUT',{...listing,title:'Changed after admin review snapshot',submit:true});expect(updated.status).toBe(200);release();
 expect((await approving).status).toBe(200);const row=db.prepare("SELECT title,state,revision,published_revision FROM properties WHERE id='p'").get();expect(row?.state).toBe('APPROVED');expect(row?.title).toBe('Changed after admin review snapshot');
 console.log('EVIDENCE reviewRace='+JSON.stringify(row));
});
it('NEW-INPUT-01 FINDING valid JSON null still causes generic 500 on several protected handlers',async()=>{
 const results:Record<string,number>={};for(const [path,uid] of [['/v1/me/profile','customer'],['/v1/workspace/enquiries/x','ownerA'],['/v1/manage/messages/x','admin'],['/v1/manage/listings/p/credits','admin'],['/v1/admin/users/ownerB/role','admin']]){const r=await call(path,uid,'PATCH',null);results[path]=r.status;expect(r.status).toBe(500);expect(JSON.stringify(await r.json())).not.toContain('TypeError');}
 console.log('EVIDENCE JSON-null='+JSON.stringify(results));
});
it('NEW-CSRF-01 hostile-origin simple requests cannot use ambient credentials; disallowed CORS origin is not reflected',async()=>{
 const r=await call('/v1/me/profile','','PATCH',{name:'Attacker'},{origin:'https://evil.invalid'});expect(r.status).toBe(401);expect(r.headers.get('access-control-allow-origin')).not.toBe('https://evil.invalid');
 expect((await call('/v1/manage/settings','customer','PATCH',{initial_property_credits:99},{origin:'https://evil.invalid'})).status).toBe(403);
});
it('NEW-UPLOAD-01 FINDING synthetic EXIF payload is preserved unchanged by the raw upload API',async()=>{
 property();const jpeg=readFileSync('apps/api/test/fixtures/photo-800x600.jpg');const payload=Buffer.from('Exif\0\0AUDIT_SYNTHETIC_GPS_MARKER');const length=Buffer.alloc(2);length.writeUInt16BE(payload.length+2);const photo=Buffer.concat([jpeg.subarray(0,2),Buffer.from([0xff,0xe1]),length,payload,jpeg.subarray(2)]);
 const r=await worker.fetch(new Request('https://audit.local/v1/owner/properties/p/images',{method:'POST',headers:{authorization:'Bearer '+await token('ownerA'),'content-type':'image/jpeg'},body:photo}),env,{} as any);expect(r.status).toBe(201);const row=db.prepare('SELECT data FROM property_image_data').get();expect(Buffer.from(row!.data as Uint8Array).includes(payload)).toBe(true);
 console.log('EVIDENCE rawUploadPreservedSyntheticExif=true');
});
it('NEW-STORAGE-01 FINDING explicit logout callback leaves the private draft untouched (cleanup exists only on API 401)',async()=>{
 const source=readFileSync('apps/web/src/AuthContext.tsx','utf8');const code=source.match(/logout: async \(\) => \{([\s\S]*?)\n    \},/)?.[1];expect(code).toBeTruthy();
 const store=new Map([['vilha-draft-customer-new','{"address":"SYNTHETIC_PRIVATE_ADDRESS"}']]);const logout=new Function('auth','signOut','localStorage','return (async()=>{'+code+'})()');
 await logout({},async()=>{}, {removeItem:(k:string)=>store.delete(k)});expect(store.has('vilha-draft-customer-new')).toBe(true);
 expect(source.indexOf("key?.startsWith('vilha-draft-')")).toBeLessThan(source.indexOf('logout: async'));
 console.log('EVIDENCE explicitLogoutPrivateDraftRetained=true');
});
