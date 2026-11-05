import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import type { Context, Next } from 'hono';
import type { Env, Variables } from '../src/types';

vi.mock('../src/lib/security',async importOriginal=>{
  const original=await importOriginal<typeof import('../src/lib/security')>();
  const authenticate=async(c:Context<{Bindings:Env;Variables:Variables}>,next:Next)=>{
    const uid=c.req.header('x-test-user');if(!uid)return c.json({error:{message:'Sign in required'}},401);
    const row=await c.env.DB.prepare('SELECT * FROM users WHERE firebase_uid=?').bind(uid).first<any>();if(!row||row.status==='BLOCKED')return c.json({error:{message:'Invalid account'}},401);
    c.set('user',{uid,email:row.email,name:row.display_name,role:row.role,authTime:1});await next();
  };
  return {...original,authenticate,optionalAuthenticate:async(c:Context<{Bindings:Env;Variables:Variables}>,next:Next)=>{if(c.req.header('x-test-user'))return authenticate(c,next);await next()}};
});
import worker from '../src/index';

let sqlite:DatabaseSync;
let env:Env;
function prepared(sql:string){
  let values:any[]=[];
  const statement={bind:(...args:any[])=>{values=args.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v);return statement},first:async()=>sqlite.prepare(sql).get(...values)||null,all:async()=>({success:true,results:sqlite.prepare(sql).all(...values)}),run:async()=>{const result=sqlite.prepare(sql).run(...values);return {success:true,meta:{changes:Number(result.changes)},results:[]}}};return statement;
}
const listing={title:'Test land for sale',description:'A residential plot with road access and accurate details.',purpose:'SALE',propertyType:'Plot',landType:'RESIDENTIAL',roadAccess:'PUBLIC_ROAD',priceMinor:10000000,bedrooms:null,bathrooms:null,areaSqft:1200,locality:'Villupuram',address:'12 Test Street',submit:false};
async function request(path:string,uid='admin',method='GET',body?:unknown){return worker.fetch(new Request(`https://test.local${path}`,{method,headers:{'content-type':'application/json',...(uid?{'x-test-user':uid}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env,{} as ExecutionContext)}

beforeEach(()=>{
  sqlite=new DatabaseSync(':memory:');const migrations=new URL('../../../migrations/',import.meta.url);for(const file of readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync(new URL(file,migrations),'utf8'));
  for(const [uid,role] of [['admin','ADMIN'],['owner','OWNER'],['other','OWNER'],['customer','CUSTOMER']])sqlite.prepare("INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES(?,?,?,'9994115566',?,'ACTIVE',?,?)").run(uid!,`${uid}@example.com`,uid!,role!,new Date().toISOString(),new Date().toISOString());
  env={DB:{prepare:prepared,batch:async(statements:any[])=>{sqlite.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());sqlite.exec('COMMIT');return result}catch(e){sqlite.exec('ROLLBACK');throw e}}} as unknown as D1Database,RATE_LIMITER:{idFromName:(name:string)=>name,get:()=>({fetch:async()=>Response.json({allowed:true,reset:Date.now()+3600000})})} as unknown as DurableObjectNamespace,ENVIRONMENT:'test',ALLOWED_ORIGINS:'https://test.local',FIREBASE_PROJECT_ID:'test',DEFAULT_OWNER_QUOTA:'5',MAX_PROPERTY_IMAGES:'10',MAX_UPLOAD_BYTES:'650000',IMAGES_PUBLIC_URL:'https://test.local/v1/images'} as Env;
});
afterEach(()=>sqlite.close());

describe('workspace permissions and workflows',()=>{
  it('requires administrator access for every management resource',async()=>{
    for(const endpoint of ['listings','users','plans','payments','subscriptions','activity','settings']){expect((await request(`/v1/manage/${endpoint}`,'')).status).toBe(401);expect((await request(`/v1/manage/${endpoint}`,'customer')).status).toBe(403);expect((await request(`/v1/manage/${endpoint}`)).status).toBe(200)}
  });
  it('lets an owner create and reopen a draft without exposing it to another owner',async()=>{
    const response=await request('/v1/owner/properties','owner','POST',listing);expect(response.status).toBe(201);const {data}=await response.json() as any;
    expect((await request(`/v1/workspace/listings/${data.id}`,'owner')).status).toBe(200);expect((await request(`/v1/workspace/listings/${data.id}`,'other')).status).toBe(404);expect((await request(`/v1/workspace/listings/${data.id}`,'admin')).status).toBe(200);
  });
  it('updates real quota settings and rejects invalid photo limits',async()=>{
    expect((await request('/v1/manage/settings','admin','PATCH',{max_property_images:11})).status).toBe(400);
    expect((await request('/v1/manage/settings','admin','PATCH',{owner_free_quota:1,owner_listing_limit_enabled:true})).status).toBe(200);
    expect((await request('/v1/owner/properties','owner','POST',listing)).status).toBe(201);
    expect((await request('/v1/owner/properties','owner','POST',listing)).status).toBe(409);
    expect(sqlite.prepare("SELECT COUNT(*) total FROM audit_logs WHERE action='SETTINGS_UPDATED'").get()?.total).toBe(1);
  });
  it('archives and restores a listing to the review queue without deleting its records',async()=>{
    const {data}=await (await request('/v1/owner/properties','owner','POST',listing)).json() as any;
    expect((await request(`/v1/manage/listings/${data.id}`,'customer','PATCH',{action:'archive'})).status).toBe(403);
    expect((await request(`/v1/manage/listings/${data.id}`,'admin','PATCH',{action:'return',reason:'bad'})).status).toBe(400);
    expect((await request(`/v1/manage/listings/${data.id}`,'admin','PATCH',{action:'archive'})).status).toBe(200);
    expect((await request(`/v1/manage/listings/${data.id}`,'admin','PATCH',{action:'restore'})).status).toBe(200);
    expect(sqlite.prepare('SELECT state FROM properties WHERE id=?').get(data.id)?.state).toBe('PENDING_REVIEW');
  });
  it('keeps unpublished photo data private to its owner and administrators',async()=>{
    const {data}=await (await request('/v1/owner/properties','owner','POST',listing)).json() as any;
    // Minimal JPEG header with a start-of-frame segment declaring 800x600 pixels.
    const image=new Uint8Array([255,216,255,224,0,16,74,70,73,70,0,1,1,0,0,1,0,1,0,0,255,192,0,17,8,2,88,3,32,3,1,34,0,2,17,1,3,17,1,255,217]);
    const upload=await worker.fetch(new Request(`https://test.local/v1/owner/properties/${data.id}/images`,{method:'POST',headers:{'x-test-user':'owner','content-type':'image/jpeg'},body:image}),env,{} as ExecutionContext);
    expect(upload.status).toBe(201);const uploaded=await upload.json() as any;
    expect((await request(`/v1/workspace/images/${uploaded.data.id}`,'other')).status).toBe(404);
    expect((await request(`/v1/workspace/images/${uploaded.data.id}`,'owner')).status).toBe(200);
    expect((await request(`/v1/workspace/images/${uploaded.data.id}`,'admin')).status).toBe(200);
    expect((await request(`/v1/images/d1/${uploaded.data.id}`,'')).status).toBe(404);
    await request(`/v1/owner/properties/${data.id}`,'owner','PUT',{...listing,submit:true});
    expect((await request(`/v1/admin/properties/${data.id}/review`,'admin','POST',{decision:'APPROVE',revision:Number(sqlite.prepare('SELECT revision FROM properties WHERE id=?').get(data.id)?.revision)})).status).toBe(200);
    const published=await request(`/v1/images/d1/${uploaded.data.id}`,'');expect(published.status).toBe(200);expect(published.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
  });
  it('allows plan edits while keeping Free Explorer free',async()=>{
    const changes={name:'Silver',description:'Unlimited access',priceMinor:10900,durationDays:7,active:true};
    expect((await request('/v1/manage/plans/silver','admin','PATCH',changes)).status).toBe(200);
    expect(sqlite.prepare("SELECT price_minor FROM plans WHERE id='silver'").get()?.price_minor).toBe(10900);
    expect((await request('/v1/manage/plans/free-explorer','admin','PATCH',changes)).status).toBe(400);
  });
});


describe('private enquiry conversations',()=>{
  const replyId='00000000-0000-4000-8000-000000000001';
  const seed=async()=>{
    const response=await request('/v1/owner/properties','owner','POST',listing);
    const {data}=await response.json() as any;
    expect(response.status).toBe(201);
    const stamp=new Date().toISOString();
    sqlite.prepare("INSERT INTO enquiries(id,property_id,customer_uid,owner_uid,message,status,created_at,updated_at) VALUES('thread',?,'customer','owner','Please share more information.','OPEN',?,?)").run(data.id,stamp,stamp);
    return data.id;
  };
  it('allows both participants to reply, returns text safely, and does not touch credits',async()=>{
    await seed();
    const before=sqlite.prepare('SELECT SUM(remaining) n FROM credit_lots').get()?.n;
    expect((await request('/v1/workspace/enquiries/thread/messages','owner','POST',{id:replyId,message:'<script>alert(1)</script>'})).status).toBe(201);
    expect(sqlite.prepare("SELECT status FROM enquiries WHERE id='thread'").get()?.status).toBe('REPLIED');
    const history=await (await request('/v1/workspace/enquiries/thread/messages','customer')).json() as any;
    expect(history.data.messages[0].message).toBe('<script>alert(1)</script>');
    expect((await request('/v1/workspace/enquiries/thread/messages','customer','POST',{id:'00000000-0000-4000-8000-000000000002',message:'Thank you'})).status).toBe(201);
    expect(sqlite.prepare("SELECT status FROM enquiries WHERE id='thread'").get()?.status).toBe('OPEN');
    expect(sqlite.prepare('SELECT SUM(remaining) n FROM credit_lots').get()?.n).toBe(before);
  });
  it('denies outsiders, including administrators who are not participants',async()=>{
    await seed();
    for(const uid of ['other','admin'])for(const method of ['GET','POST','DELETE']){
      const path='/v1/workspace/enquiries/thread'+(method==='DELETE'?'':'/messages');
      expect((await request(path,uid,method,method==='POST'?{id:replyId,message:'Intrusion'}:undefined)).status).toBe(404);
    }
    expect((await request('/v1/workspace/enquiries/thread/messages','')).status).toBe(401);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM enquiries').get()?.n).toBe(1);
  });
  it('deduplicates reply retries and rejects conflicting references',async()=>{
    await seed();
    const body={id:replyId,message:'The land is available.'};
    expect((await request('/v1/workspace/enquiries/thread/messages','owner','POST',body)).status).toBe(201);
    await request('/v1/workspace/enquiries/thread','owner','PATCH',{status:'CLOSED'});
    expect((await request('/v1/workspace/enquiries/thread/messages','owner','POST',body)).status).toBe(201);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM enquiry_replies').get()?.n).toBe(1);
    expect(sqlite.prepare("SELECT status FROM enquiries WHERE id='thread'").get()?.status).toBe('CLOSED');
    expect((await request('/v1/workspace/enquiries/thread/messages','owner','POST',{...body,message:'Different'})).status).toBe(409);
    expect((await request('/v1/workspace/enquiries/thread/messages','customer','POST',body)).status).toBe(409);
  });
  const list=async(uid:string)=>((await (await request('/v1/workspace/enquiries',uid)).json()) as any).data.map((e:any)=>e.id);
  it.each([['owner','customer'],['customer','owner']])('deleting hides the conversation only for %s; %s keeps it',async(me,other)=>{
    await seed();
    await request('/v1/workspace/enquiries/thread/messages','owner','POST',{id:replyId,message:'A reply'});
    expect((await request('/v1/workspace/enquiries/thread',me,'DELETE')).status).toBe(200);
    expect(await list(me)).toEqual([]);
    expect(await list(other)).toEqual(['thread']);
    expect((await request('/v1/workspace/enquiries/thread/messages',me)).status).toBe(404);
    expect((await request('/v1/workspace/enquiries/thread',me,'DELETE')).status).toBe(404);
    const history=await (await request('/v1/workspace/enquiries/thread/messages',other)).json() as any;
    expect(history.data.messages).toHaveLength(1);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM enquiry_replies').get()?.n).toBe(1);
  });
  it('a new reply brings the conversation back for the person who deleted it',async()=>{
    await seed();
    await request('/v1/workspace/enquiries/thread','customer','DELETE');
    expect(await list('customer')).toEqual([]);
    expect((await request('/v1/workspace/enquiries/thread/messages','owner','POST',{id:replyId,message:'Still available'})).status).toBe(201);
    expect(await list('customer')).toEqual(['thread']);
  });
  it('removes the conversation and replies from the database once both have deleted it',async()=>{
    await seed();
    await request('/v1/workspace/enquiries/thread/messages','owner','POST',{id:replyId,message:'A reply'});
    expect((await request('/v1/workspace/enquiries/thread','owner','DELETE')).status).toBe(200);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM enquiries').get()?.n).toBe(1);
    expect((await request('/v1/workspace/enquiries/thread','customer','DELETE')).status).toBe(200);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM enquiries').get()?.n).toBe(0);
    expect(sqlite.prepare('SELECT COUNT(*) n FROM enquiry_replies').get()?.n).toBe(0);
    expect((await request('/v1/workspace/enquiries/thread/messages','customer')).status).toBe(404);
  });
  it('validates replies, paginates with stable cursors and includes enquiries sent by an owner',async()=>{
    const pid=await seed();
    for(const message of ['', ' ', 'x'.repeat(2001)])expect((await request('/v1/workspace/enquiries/thread/messages','owner','POST',{id:replyId,message})).status).toBe(400);
    for(let n=0;n<53;n++)sqlite.prepare("INSERT INTO enquiry_replies(id,enquiry_id,sender_uid,message,created_at) VALUES(?,'thread','owner',?,?)").run(`r-${String(n).padStart(2,'0')}`,`Reply ${n}`,'2026-10-30T00:00:00.000Z');
    const newest=(await (await request('/v1/workspace/enquiries/thread/messages','customer')).json() as any).data;
    expect(newest.messages).toHaveLength(50);expect(newest.hasMore).toBe(true);
    const older=(await (await request('/v1/workspace/enquiries/thread/messages?before='+newest.messages[0].id,'customer')).json() as any).data;
    expect(older.messages).toHaveLength(3);expect(older.hasMore).toBe(false);
    const stamp=new Date().toISOString();sqlite.prepare("INSERT INTO enquiries(id,property_id,customer_uid,owner_uid,message,created_at,updated_at) VALUES('owner-sent',?,'other','owner','An owner may also buy.',?,?)").run(pid,stamp,stamp);
    expect((await (await request('/v1/enquiries','other')).json() as any).data.map((r:any)=>r.id)).toContain('owner-sent');
  });
});
