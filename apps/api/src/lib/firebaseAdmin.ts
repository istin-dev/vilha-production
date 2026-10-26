import { SignJWT, importPKCS8 } from 'jose';
import type { Env } from '../types';

type Credentials={project_id:string;client_email:string;private_key:string};
type CachedToken={accessToken:string;expiresAt:number};
const tokens=new WeakMap<object,CachedToken>();
export function firebaseAdminConfigured(env:Env){
 try{return Boolean(credentials(env));}catch{return false;}
}
function credentials(env:Env):Credentials{
 const value=JSON.parse(env.FIREBASE_ADMIN_SERVICE_ACCOUNT||'null');
 if(!value||value.project_id!==env.FIREBASE_PROJECT_ID||typeof value.client_email!=='string'||!value.client_email.endsWith(`@${env.FIREBASE_PROJECT_ID}.iam.gserviceaccount.com`)||typeof value.private_key!=='string'||!value.private_key.includes('PRIVATE KEY'))throw new Error('Firebase administrator credentials are unavailable');
 return value;
}
async function accessToken(env:Env){
 const cached=tokens.get(env);if(cached&&cached.expiresAt>Date.now()+60000)return cached.accessToken;
 const account=credentials(env),key=await importPKCS8(account.private_key,'RS256');
 const assertion=await new SignJWT({scope:'https://www.googleapis.com/auth/identitytoolkit'}).setProtectedHeader({alg:'RS256'}).setIssuer(account.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('1h').sign(key);
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(15000)});
 const result=await response.json<{access_token?:string;expires_in?:number}>();
 if(!response.ok||!result.access_token)throw new Error('Firebase administrator authentication failed');
 tokens.set(env,{accessToken:result.access_token,expiresAt:Date.now()+Math.min(Number(result.expires_in)||3600,3600)*1000});return result.access_token;
}
export async function deleteFirebaseUser(env:Env,uid:string){
 const token=await accessToken(env);
 const response=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:delete',{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify({localId:uid,targetProjectId:env.FIREBASE_PROJECT_ID}),signal:AbortSignal.timeout(15000)});
 if(response.ok)return;
 const result=await response.json<{error?:{message?:string}}>().catch(()=>({error:{message:''}}));
 if(response.status===400&&result.error?.message==='USER_NOT_FOUND')return;
 if(response.status===401)tokens.delete(env);
 // Never expose upstream credentials or response bodies to clients/logs.
 throw new Error('Firebase account deletion failed');
}
