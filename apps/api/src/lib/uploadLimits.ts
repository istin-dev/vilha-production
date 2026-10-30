import type { Context,Next } from 'hono';
import type { Env,Variables } from '../types';
import { sha256 } from './security';

type C=Context<{Bindings:Env;Variables:Variables}>;
export class UploadBodyLimitError extends Error{constructor(){super('UPLOAD_BODY_LIMIT');}}

/** Enforce the actual stream size, including absent or dishonest Content-Length. */
export async function readLimitedBody(request:Request,limit:number):Promise<ArrayBuffer>{
 const declared=request.headers.get('content-length');
 if(declared&&/^\d+$/.test(declared)&&Number(declared)>limit){await request.body?.cancel();throw new UploadBodyLimitError();}
 if(!request.body)return new ArrayBuffer(0);
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new UploadBodyLimitError();}chunks.push(value);}
 }finally{reader.releaseLock();}
 const result=new Uint8Array(size);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength;}return result.buffer;
}

export async function ownerMutationLimits(c:C,next:Next){
 const path=c.req.path,method=c.req.method;
 const creating=method==='POST'&&path==='/v1/owner/properties';
 const uploading=method==='POST'&&/^\/v1\/owner\/properties\/[^/]+\/images$/.test(path);
 const editing=method==='PUT'||method==='PATCH'||method==='DELETE';
 if(!creating&&!uploading&&!editing){await next();return;}
 const bucket=creating?'listing-create':uploading?'photo-upload':'listing-edit';
 const uid=c.get('user').uid,ip=c.req.header('cf-connecting-ip')||'local';
 const limits=creating?[10,30]:uploading?[60,180]:[120,360];
 const checks=await Promise.all([['user:'+uid,limits[0]],['ip:'+ip,limits[1]]].map(async([subject,limit])=>{
  const name=await sha256(`${bucket}:${subject}`),stub=c.env.RATE_LIMITER.get(c.env.RATE_LIMITER.idFromName(name));
  return (await stub.fetch('https://rate.local',{method:'POST',body:JSON.stringify({limit,windowMs:3600000})})).json<{allowed:boolean;reset:number}>();
 }));
 if(checks.some(check=>!check.allowed)){c.header('retry-after',String(Math.max(1,Math.ceil((Math.max(...checks.map(check=>check.reset))-Date.now())/1000))));return c.json({error:{code:'RATE_LIMITED',message:'You have made several listing changes recently. Please wait before trying again.'}},429);}
 await next();
}

export function uploadSafetyError(error:unknown){
 const text=String(error);
 const rules=[
  ['LISTING_QUOTA_EXCEEDED','Your listing allowance is in use. Archive a listing or choose an owner plan before adding another.',409],
  ['UPLOAD_BODY_LIMIT','This photo is too large. Choose a compressed photo up to 1.4 MB.',413],
  ['OWNER_DRAFT_SAFETY_LIMIT','Your draft limit is reached. Finish or archive an existing draft before adding another.',409],
  ['OWNER_LISTING_SAFETY_LIMIT','Your listing safety limit is reached. Archive an existing listing or contact Vilha support.',409],
  ['OWNER_STORAGE_LIMIT','Your photo storage limit is reached. Remove unused draft photos or contact Vilha support.',409],
  ['TOTAL_STORAGE_LIMIT','Photo uploads are temporarily unavailable. Please contact Vilha support.',503],
 ] as const;
 return rules.find(([code])=>text.includes(code));
}
