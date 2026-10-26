import {describe,it,expect} from 'vitest';
import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import {readLimitedBody,UploadBodyLimitError,ownerMutationLimits} from '../src/lib/uploadLimits';
describe('bounded upload streams',()=>{
 it('enforces both account and shared-IP rate budgets, including requests spread across accounts',async()=>{
  async function exercise(sharedUser:boolean){const counts=new Map<string,number>();let allowed=0,blocked=0;
   for(let i=0;i<(sharedUser?11:31);i++){
    const c:any={req:{path:'/v1/owner/properties',method:'POST',header:()=>sharedUser?'ip-'+i:'shared-ip'},get:()=>({uid:sharedUser?'one-user':'user-'+i}),header:()=>{},json:(_:unknown,status:number)=>{expect(status).toBe(429);blocked++;},env:{RATE_LIMITER:{idFromName:(x:string)=>x,get:(key:string)=>({fetch:async(_:string,options:any)=>{const {limit}=JSON.parse(options.body),n=(counts.get(key)??0)+1;counts.set(key,n);return Response.json({allowed:n<=limit,reset:Date.now()+3600000});}})}}};
    await ownerMutationLimits(c,async()=>{allowed++;});
   }return {allowed,blocked};
  }
  expect(await exercise(true)).toEqual({allowed:10,blocked:1});expect(await exercise(false)).toEqual({allowed:30,blocked:1});
 });
 it('rejects declared oversized bodies without reading the stream',async()=>{
  let reads=0;const body={cancel:async()=>{},getReader:()=>{reads++;throw new Error('must not read');}};
  await expect(readLimitedBody({headers:new Headers({'content-length':'2000'}),body} as unknown as Request,1000)).rejects.toBeInstanceOf(UploadBodyLimitError);expect(reads).toBe(0);
 });
 it('stops chunked or dishonest lengths at the actual byte limit',async()=>{
  for(const declared of [undefined,'2']){
   let cancelled=false,pulls=0;
   const body=new ReadableStream<Uint8Array>({pull(c){pulls++;c.enqueue(new Uint8Array(600));},cancel(){cancelled=true;}});
   const request={headers:new Headers(declared?{'content-length':declared}:{}),body} as Request;
   await expect(readLimitedBody(request,1000)).rejects.toBeInstanceOf(UploadBodyLimitError);expect(cancelled).toBe(true);expect(pulls).toBeLessThan(5);
  }
 });
 it('returns exact bytes for allowed requests',async()=>{
  const bytes=new Uint8Array([1,2,3,4]);expect(new Uint8Array(await readLimitedBody(new Request('https://test',{method:'POST',body:bytes}),4))).toEqual(bytes);
 });
});
describe('transactional listing and storage ceilings',()=>{
 function db(){const db=new DatabaseSync(':memory:');const dir=new URL('../../../migrations/',import.meta.url);for(const f of readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync(new URL(f,dir),'utf8'));db.exec("INSERT INTO users(firebase_uid,email,display_name,created_at,updated_at) VALUES('owner','owner@example.invalid','Owner','2026','2026');");return db;}
 function listing(d:DatabaseSync,id:string,state='DRAFT'){d.prepare("INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,area_sqft,locality,district,private_address,state,created_at,updated_at) VALUES(?,'owner',?,'Example house','A sufficiently long listing description','SALE','House',10000,1000,'Town','Villupuram','Private address',?,'2026','2026')").run(id,id,state);}
 function photo(d:DatabaseSync,id:string,size:number){d.exec('BEGIN');try{d.prepare("INSERT INTO property_images(id,property_id,owner_uid,staging_key,content_type,bytes,status,created_at,updated_at) VALUES(?,'p','owner',?,'image/jpeg',?,'STAGED','2026','2026')").run(id,'database/'+id,size);d.prepare("INSERT INTO property_image_data(image_id,data,created_at) VALUES(?,?,'2026')").run(id,new Uint8Array(size));d.exec('COMMIT');}catch(e){d.exec('ROLLBACK');throw e;}}
 it('enforces draft and active caps while paid listing limits are off; archive releases capacity',()=>{const d=db();try{
  d.exec("UPDATE settings SET value_json='1' WHERE key='max_owner_drafts'; UPDATE settings SET value_json='2' WHERE key='max_owner_listings';");listing(d,'a');expect(()=>listing(d,'b')).toThrow('OWNER_DRAFT_SAFETY_LIMIT');listing(d,'b','APPROVED');expect(()=>listing(d,'c','APPROVED')).toThrow('OWNER_LISTING_SAFETY_LIMIT');d.exec("UPDATE properties SET state='ARCHIVED' WHERE id='a'");listing(d,'c');expect(()=>d.exec("UPDATE properties SET state='DRAFT' WHERE id='b'")).toThrow('OWNER_DRAFT_SAFETY_LIMIT');
 }finally{d.close();}});
 it('atomically rejects owner/global storage exhaustion and removes no existing photo',()=>{const d=db();try{
  listing(d,'p');d.exec("UPDATE settings SET value_json='100' WHERE key='max_owner_upload_bytes'; UPDATE settings SET value_json='150' WHERE key='max_total_upload_bytes';");photo(d,'a',60);expect(()=>photo(d,'b',60)).toThrow('OWNER_STORAGE_LIMIT');expect(d.prepare('SELECT COUNT(*) n FROM property_images').get()?.n).toBe(1);
  d.exec("UPDATE settings SET value_json='1000' WHERE key='max_owner_upload_bytes'");photo(d,'b',60);expect(()=>photo(d,'c',60)).toThrow('TOTAL_STORAGE_LIMIT');expect(d.prepare('SELECT SUM(length(data)) n FROM property_image_data').get()?.n).toBe(120);
  d.exec("DELETE FROM property_image_data WHERE image_id='a'; UPDATE property_images SET status='DELETED' WHERE id='a'");photo(d,'c',60);expect(d.prepare('SELECT SUM(length(data)) n FROM property_image_data').get()?.n).toBe(120);
 }finally{d.close();}});
});
