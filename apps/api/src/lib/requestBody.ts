import type {Context,Next} from 'hono';
import type {Env,Variables} from '../types';
import {readLimitedBody,UploadBodyLimitError} from './uploadLimits';
type AppContext=Context<{Bindings:Env;Variables:Variables}>;
export class RequestBodyError extends Error {constructor(public status:400|413,public code:string,message:string){super(message);}}
export async function boundedBytes(request:Request,limit:number){
 try{return await readLimitedBody(request,limit);}catch(error){if(error instanceof UploadBodyLimitError)throw new RequestBodyError(413,'REQUEST_TOO_LARGE','This request is too large. Please send less information.');throw error;}
}
export async function jsonObjectBody(c:AppContext,next:Next){
 if(!['POST','PUT','PATCH','DELETE'].includes(c.req.method)||c.req.path.endsWith('/webhook')||/^\/v1\/owner\/properties\/[^/]+\/images$/.test(c.req.path)){await next();return;}
 const bytes=await boundedBytes(c.req.raw,65536);
 if(bytes.byteLength){
  let parsed:unknown;try{parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new RequestBodyError(400,'INVALID_JSON','Send a valid JSON object.');}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new RequestBodyError(400,'INVALID_JSON','Send a JSON object with the required fields.');
  // Reuse the validated value; handlers cannot accidentally drain/reparse the stream.
  c.req.json=async<T>()=>parsed as T;
 }
 await next();
}
export async function webhookText(c:AppContext){
 const bytes=await boundedBytes(c.req.raw,131072);
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw new RequestBodyError(400,'INVALID_PAYLOAD','Send a valid UTF-8 payment notification.');}
}
