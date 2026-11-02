import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Context, Next } from 'hono';
import type { Env, Variables, AuthUser, Role } from '../types';

const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'), { cooldownDuration: 30_000, cacheMaxAge: 3_600_000 });

export async function verifyFirebaseToken(token:string, projectId:string){
  const { payload, protectedHeader } = await jwtVerify(token,jwks,{algorithms:['RS256'],issuer:`https://securetoken.google.com/${projectId}`,audience:projectId,maxTokenAge:'1h'});
  if(protectedHeader.alg!=='RS256'||!payload.sub||typeof payload.email!=='string'||typeof payload.auth_time!=='number')throw new Error('Invalid identity token');
  const firebase=payload.firebase as {sign_in_second_factor?:unknown}|undefined;
  return {uid:payload.sub,email:payload.email,name:typeof payload.name==='string'?payload.name:payload.email.split('@')[0]!,authTime:payload.auth_time,emailVerified:payload.email_verified===true,mfaAuthenticated:typeof firebase?.sign_in_second_factor==='string'&&firebase.sign_in_second_factor.length>0};
}

export class IdentityError extends Error {constructor(public status:403|409,public code:string,message:string){super(message);}}
export const adminMfaRequired=(env:Env)=>env.REQUIRE_ADMIN_MFA==='true';
export const verifiedEmailRequired=(env:Env)=>env.REQUIRE_VERIFIED_EMAIL==='true'||env.ENVIRONMENT==='production';

async function loadAuthenticatedUser(c:Context<{Bindings:Env;Variables:Variables}>, token:string){
    const claims=await verifyFirebaseToken(token,c.env.FIREBASE_PROJECT_ID);
    const deleted=await c.env.DB.prepare('SELECT 1 FROM account_deletions WHERE user_uid=?').bind(claims.uid).first();
    if(deleted)throw new Error('ACCOUNT_DELETED');
    const stamp=new Date().toISOString();
    let row=await c.env.DB.prepare('SELECT firebase_uid,email,display_name,role,status,sessions_valid_after FROM users WHERE firebase_uid=?').bind(claims.uid).first<any>();
    if(!row){
      // OR IGNORE: two first requests from a new member can arrive together; the second must not fail.
      await c.env.DB.prepare(`INSERT OR IGNORE INTO users(firebase_uid,email,display_name,role,status,created_at,updated_at) VALUES(?,?,?,'CUSTOMER','ACTIVE',?,?)`).bind(claims.uid,claims.email,claims.name.slice(0,120)||'Member',stamp,stamp).run();
      row=await c.env.DB.prepare('SELECT firebase_uid,email,display_name,role,status,sessions_valid_after FROM users WHERE firebase_uid=?').bind(claims.uid).first<any>();
      if(!row)throw new IdentityError(409,'ACCOUNT_PROFILE_CONFLICT','Your sign-in could not be linked safely to a Vilha profile. Contact Vilha support using your registered email. Your existing data has not been moved.');
    }
    if(row.status==='BLOCKED'||claims.authTime<row.sessions_valid_after)throw new Error('SESSION_REVOKED');
    // A verified email change may update this UID's own profile, never another identity.
    if(claims.emailVerified&&row.email!==claims.email){
      const changed=await c.env.DB.prepare('UPDATE users SET email=?,updated_at=? WHERE firebase_uid=? AND NOT EXISTS(SELECT 1 FROM users WHERE email=? AND firebase_uid!=?)')
        .bind(claims.email,stamp,claims.uid,claims.email,claims.uid).run();
      if(!changed.meta.changes)throw new IdentityError(409,'ACCOUNT_PROFILE_CONFLICT','This verified email has an existing Vilha profile. Contact support to resolve the identity conflict. No accounts or credits were merged.');
    }
    c.set('user',{uid:claims.uid,email:claims.email,name:row.display_name,role:row.role as Role,authTime:claims.authTime,emailVerified:claims.emailVerified,mfaAuthenticated:claims.mfaAuthenticated});
    // Permit profile/security setup without granting any administrative capabilities.
    const setup=c.req.method==='GET'&&['/v1/me','/v1/me/access'].includes(c.req.path);
    if(row.role==='ADMIN'&&!setup){
      if(verifiedEmailRequired(c.env)&&!claims.emailVerified)throw new IdentityError(403,'EMAIL_NOT_VERIFIED','Verify your email in Account security before continuing.');
      if(adminMfaRequired(c.env)){
        if(!claims.mfaAuthenticated)throw new IdentityError(403,'ADMIN_MFA_REQUIRED','Complete two-step verification in Account security before using administrator tools.');
        if(!['GET','HEAD','OPTIONS'].includes(c.req.method)&&Date.now()/1000-claims.authTime>600)throw new IdentityError(403,'ADMIN_REAUTH_REQUIRED','Confirm your sign-in again in Account security before making administrator changes.');
      }
    }
}

export async function authenticate(c:Context<{Bindings:Env;Variables:Variables}>,next:Next){
  const header=c.req.header('authorization');
  if(!header?.startsWith('Bearer '))return c.json({error:{code:'UNAUTHENTICATED',message:'Sign in required'}},401);
  try{
    await loadAuthenticatedUser(c,header.slice(7));
  }catch(error){if(error instanceof IdentityError)return c.json({error:{code:error.code,message:error.message}},error.status);return c.json({error:{code:'INVALID_TOKEN',message:'Your session is invalid or expired'}},401); }
  await next();
}

export async function optionalAuthenticate(c:Context<{Bindings:Env;Variables:Variables}>,next:Next){
  const header=c.req.header('authorization');
  if(!header){await next();return}
  if(!header.startsWith('Bearer '))return c.json({error:{code:'INVALID_TOKEN',message:'Your session is invalid or expired'}},401);
  try{await loadAuthenticatedUser(c,header.slice(7))}catch(error){if(error instanceof IdentityError)return c.json({error:{code:error.code,message:error.message}},error.status);return c.json({error:{code:'INVALID_TOKEN',message:'Your session is invalid or expired'}},401)}
  await next();
}

export function requireRole(...roles:Role[]){return async(c:Context<{Bindings:Env;Variables:Variables}>,next:Next)=>{const user=c.get('user');if(!user||!roles.includes(user.role))return c.json({error:{code:'FORBIDDEN',message:'You do not have access to this action'}},403);await next();}}

export async function requireVerifiedEmail(c:Context<{Bindings:Env;Variables:Variables}>,next:Next){
 if(verifiedEmailRequired(c.env)&&!c.get('user')?.emailVerified)return c.json({error:{code:'EMAIL_NOT_VERIFIED',message:'Verify your email in Account security before continuing.'}},403);
 await next();
}
export async function listingMutationGuard(c:Context<{Bindings:Env;Variables:Variables}>,next:Next){
 if(['GET','HEAD','OPTIONS'].includes(c.req.method)){await next();return;}
 const row=await c.env.DB.prepare('SELECT listing_restricted FROM users WHERE firebase_uid=?').bind(c.get('user').uid).first<{listing_restricted:number}>();
 if(row?.listing_restricted)return c.json({error:{code:'LISTING_RESTRICTED',message:'Listing properties has been disabled for this account. Contact Vilha support.'}},403);
 return requireVerifiedEmail(c,next);
}

export async function hmacHex(secret:string,value:string){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return [...new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value)))].map(b=>b.toString(16).padStart(2,'0')).join('')}
export function timingSafeEqual(a:string,b:string){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0}
export async function sha256(value:string){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(b=>b.toString(16).padStart(2,'0')).join('')}
export const id=()=>crypto.randomUUID();
export const now=()=>new Date().toISOString();
export function slugify(value:string){return `${value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'').slice(0,70)}-${crypto.randomUUID().slice(0,8)}`}

export class RateLimiter {
  constructor(private state:DurableObjectState){}
  async fetch(request:Request){const {limit,windowMs}=await request.json<{limit:number;windowMs:number}>();const current=Date.now();const data=await this.state.storage.get<{count:number;reset:number}>('window');const next=!data||data.reset<=current?{count:1,reset:current+windowMs}:{count:data.count+1,reset:data.reset};await this.state.storage.put('window',next);return Response.json({allowed:next.count<=limit,remaining:Math.max(0,limit-next.count),reset:next.reset});}
}
export async function rateLimit(c:Context<{Bindings:Env;Variables:Variables}>,bucket:string,limit:number,windowMs:number){const ip=c.req.header('cf-connecting-ip')||'local';const key=await sha256(`${bucket}:${ip}`);const stub=c.env.RATE_LIMITER.get(c.env.RATE_LIMITER.idFromName(key));const result=await stub.fetch('https://rate.local',{method:'POST',body:JSON.stringify({limit,windowMs})});return result.json<{allowed:boolean;remaining:number;reset:number}>();}

// Server-side Cloudflare Turnstile verification (https://developers.cloudflare.com/turnstile/get-started/server-side-validation/).
export async function verifyTurnstile(secret:string,token:string,ip?:string){
  if(!token)return false;
  const body=new FormData();body.append('secret',secret);body.append('response',token);if(ip)body.append('remoteip',ip);
  try{const response=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body});const result=await response.json<{success:boolean}>();return result.success===true}catch{return false}
}
