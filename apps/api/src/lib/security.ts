import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Context, Next } from 'hono';
import type { Env, Variables, AuthUser, Role } from '../types';

const jwks = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'), { cooldownDuration: 30_000, cacheMaxAge: 3_600_000 });

export async function verifyFirebaseToken(token:string, projectId:string){
  const { payload, protectedHeader } = await jwtVerify(token,jwks,{algorithms:['RS256'],issuer:`https://securetoken.google.com/${projectId}`,audience:projectId,maxTokenAge:'1h'});
  if(protectedHeader.alg!=='RS256'||!payload.sub||typeof payload.email!=='string'||typeof payload.auth_time!=='number')throw new Error('Invalid identity token');
  return {uid:payload.sub,email:payload.email,name:typeof payload.name==='string'?payload.name:payload.email.split('@')[0]!,authTime:payload.auth_time};
}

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
      if(!row)throw new Error('ACCOUNT_PROVISIONING_FAILED');
    }
    if(row.status==='BLOCKED'||claims.authTime<row.sessions_valid_after)throw new Error('SESSION_REVOKED');
    c.set('user',{uid:claims.uid,email:row.email,name:row.display_name,role:row.role as Role,authTime:claims.authTime});
}

export async function authenticate(c:Context<{Bindings:Env;Variables:Variables}>,next:Next){
  const header=c.req.header('authorization');
  if(!header?.startsWith('Bearer '))return c.json({error:{code:'UNAUTHENTICATED',message:'Sign in required'}},401);
  try{
    await loadAuthenticatedUser(c,header.slice(7));
  }catch{ return c.json({error:{code:'INVALID_TOKEN',message:'Your session is invalid or expired'}},401); }
  await next();
}

export async function optionalAuthenticate(c:Context<{Bindings:Env;Variables:Variables}>,next:Next){
  const header=c.req.header('authorization');
  if(!header){await next();return}
  if(!header.startsWith('Bearer '))return c.json({error:{code:'INVALID_TOKEN',message:'Your session is invalid or expired'}},401);
  try{await loadAuthenticatedUser(c,header.slice(7))}catch{return c.json({error:{code:'INVALID_TOKEN',message:'Your session is invalid or expired'}},401)}
  await next();
}

export function requireRole(...roles:Role[]){return async(c:Context<{Bindings:Env;Variables:Variables}>,next:Next)=>{const user=c.get('user');if(!user||!roles.includes(user.role))return c.json({error:{code:'FORBIDDEN',message:'You do not have access to this action'}},403);await next();}}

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
