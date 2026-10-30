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

const rich={...listing,landType:'AGRICULTURAL',roadAccess:'PRIVATE_ROAD',roadWidthFt:24,plotLengthFt:40,plotWidthFt:30,landFacing:'NORTH_EAST',landOpenSides:2,landOpenDirections:['EAST','NORTH'],boundaryType:'FENCING',approvalStatus:'UNKNOWN',electricityStatus:'NEARBY',waterStatus:'NOT_AVAILABLE',landAreaValue:1200,landAreaUnit:'SQFT'};
async function create(body:any=rich){const response=await request('/v1/owner/properties','owner','POST',body);expect(response.status).toBe(201);return ((await response.json()) as any).data.id as string;}
const jpeg=new Uint8Array([255,216,255,224,0,16,74,70,73,70,0,1,1,0,0,1,0,1,0,0,255,192,0,17,8,2,88,3,32,3,1,34,0,2,17,1,3,17,1,255,217]);
function upload(id:string,category:string){return worker.fetch(new Request(`https://test.local/v1/owner/properties/${id}/images?category=${category}`,{method:'POST',headers:{'x-test-user':'owner','content-type':'image/jpeg'},body:jpeg}),env,{} as ExecutionContext);}
async function publish(id:string,body:any=rich){expect((await request(`/v1/owner/properties/${id}`,'owner','PUT',{...body,submit:true})).status).toBe(200);expect((await request(`/v1/admin/properties/${id}/review`,'admin','POST',{decision:'APPROVE',revision:Number(sqlite.prepare('SELECT revision FROM properties WHERE id=?').get(id)?.revision)})).status).toBe(200);}
describe('land listing details and type-specific photos',()=>{
 it('migrates existing rows without changing values, free flags, photo order or credits',()=>{
  const old=new DatabaseSync(':memory:');try{const migrations=new URL('../../../migrations/',import.meta.url);for(const file of readdirSync(migrations).filter(f=>f.endsWith('.sql')&&f<'0020').sort())old.exec(readFileSync(new URL(file,migrations),'utf8'));
   old.exec("INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES('legacy','legacy@example.com','Legacy','9994115566','OWNER','ACTIVE','2026','2026'); INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,area_sqft,locality,district,private_address,state,created_at,updated_at,free_preview) VALUES('old','legacy','old','Old land','Preserved description','SALE','Plot',123456,1201,'Old locality','Villupuram','Private street','APPROVED','2026','2026',1); INSERT INTO property_images(id,property_id,owner_uid,staging_key,content_type,bytes,status,created_at,updated_at,category,sort_order) VALUES('old-image','old','legacy','legacy-image','image/jpeg',100,'PUBLISHED','2026','2026','HALL',3);");
   const property=old.prepare('SELECT * FROM properties').get()!,photo=old.prepare('SELECT * FROM property_images').get()!,credits=old.prepare('SELECT * FROM credit_lots').all();old.exec(readFileSync(new URL('0020_land_listing_details.sql',migrations),'utf8'));
   const result=old.prepare('SELECT * FROM properties').get()!;for(const [key,value]of Object.entries(property))expect(result[key]).toEqual(value);expect(result.land_type).toBeNull();expect(result.road_access).toBeNull();expect(old.prepare('SELECT * FROM property_images').get()).toEqual(photo);expect(old.prepare('SELECT * FROM credit_lots').all()).toEqual(credits);
  }finally{old.close();}
 });
 it('requires land type and road access on new plots and rejects inconsistent optional data',async()=>{
  for(const fields of [{landType:undefined},{roadAccess:null},{landType:'INVALID'},{roadWidthFt:0},{plotWidthFt:null},{landOpenDirections:['NORTH','NORTH']},{landOpenSides:1},{landAreaValue:4,landAreaUnit:'CENTS'},{approvalStatus:'APPROVED'},{electricityStatus:'YES'}])expect((await request('/v1/owner/properties','owner','POST',{...rich,...fields})).status).toBe(400);
  for(const approvalStatus of ['DTCP','CMDA','OTHER','NOT_APPROVED','UNKNOWN'])await create({...listing,approvalStatus});
 });
 it('stores exact area units, round trips details publicly and retains description/contact gating',async()=>{
  const body={...rich,landAreaValue:2.5,landAreaUnit:'CENTS',areaSqft:1089};const id=await create(body);await publish(id,body);
  const row=sqlite.prepare('SELECT * FROM properties WHERE id=?').get(id)!;expect(row.land_open_directions).toBe('NORTH,EAST');expect(row.land_area_value).toBe(2.5);expect(row.free_preview).toBe(0);
  const detail=(await (await request(`/v1/properties/${row.slug}`, '')).json() as any).data;expect(detail.landType).toBe('AGRICULTURAL');expect(detail.landOpenDirections).toEqual(['NORTH','EAST']);expect(detail.roadWidthFt).toBe(24);expect(detail.description).toBe('');expect(detail.ownerPhone).toBeUndefined();
  for(const path of [`/v1/properties?type=Plot`,`/v1/properties/compare?ids=${id}`]){const data=(await (await request(path,'')).json() as any).data;expect(data.items[0].waterStatus).toBe('NOT_AVAILABLE');}
 });
 it('preserves legacy land and modern fields for old clients without inventing defaults',async()=>{
  const id=await create();const old={...listing} as any;delete old.landType;delete old.roadAccess;
  expect((await request(`/v1/owner/properties/${id}`,'owner','PUT',old)).status).toBe(200);let row=sqlite.prepare('SELECT * FROM properties WHERE id=?').get(id)!;expect(row.land_type).toBe('AGRICULTURAL');expect(row.road_width_ft).toBe(24);
  sqlite.prepare('UPDATE properties SET land_type=NULL,road_access=NULL WHERE id=?').run(id);
  expect((await request(`/v1/owner/properties/${id}`,'owner','PUT',{...old,areaSqft:1201})).status).toBe(200);row=sqlite.prepare('SELECT * FROM properties WHERE id=?').get(id)!;expect(row.land_type).toBeNull();expect(row.area_sqft).toBe(1201);expect(row.land_area_value).toBeNull();expect(row.land_area_unit).toBeNull();
 });
 it('requires new land details when changing a house to land and normalizes photos without changing free access',async()=>{
  const id=await create({...listing,propertyType:'House'});await upload(id,'FRONT_VIEW');sqlite.prepare('UPDATE properties SET free_preview=1 WHERE id=?').run(id);
  const missing={...listing} as any;delete missing.landType;delete missing.roadAccess;expect((await request(`/v1/owner/properties/${id}`,'owner','PUT',missing)).status).toBe(400);
  expect((await request(`/v1/owner/properties/${id}`,'owner','PUT',rich)).status).toBe(200);expect(sqlite.prepare('SELECT category FROM property_images WHERE property_id=?').get(id)?.category).toBe('LAND');expect(sqlite.prepare('SELECT free_preview FROM properties WHERE id=?').get(id)?.free_preview).toBe(1);
  expect((await request(`/v1/owner/properties/${id}`,'owner','PUT',{...listing,propertyType:'House'})).status).toBe(200);expect(sqlite.prepare('SELECT land_type,road_access FROM properties WHERE id=?').get(id)).toMatchObject({land_type:null,road_access:null});expect(sqlite.prepare('SELECT category FROM property_images WHERE property_id=?').get(id)?.category).toBe('OTHER');
 });
 it('filters recorded land details and excludes missing values only when a filter is selected',async()=>{
  const id=await create();await publish(id);const second=await create(listing);await publish(second,listing);
  for(const query of ['landType=AGRICULTURAL','roadAccess=PRIVATE_ROAD','minRoadWidth=24','minOpenSides=2','landFacing=NORTH_EAST','boundary=FENCING','approval=UNKNOWN','electricity=NEARBY','water=NOT_AVAILABLE']){const data=(await (await request(`/v1/properties?type=Plot&${query}`,'')).json() as any).data;expect(data.items.map((p:any)=>p.id)).toEqual([id]);}
  expect(((await (await request('/v1/properties?type=Plot&minRoadWidth=25','')).json() as any).data.total)).toBe(0);
  expect(((await (await request('/v1/properties?type=Plot&landType=invalid','')).json() as any).data.total)).toBe(2);
  expect(((await (await request('/v1/properties?type=House&landType=AGRICULTURAL','')).json() as any).data.total)).toBe(0);
 });
 it('supports front-view photos for sale and rent houses while enforcing simple land photos and ten-photo limit',async()=>{
  for(const purpose of ['SALE','RENT']){const id=await create({...listing,propertyType:'House',purpose});expect((await upload(id,'FRONT_VIEW')).status).toBe(201);expect((await upload(id,'LAND')).status).toBe(400);expect(sqlite.prepare('SELECT land_type FROM properties WHERE id=?').get(id)?.land_type).toBeNull();}
  const id=await create();expect((await upload(id,'HALL')).status).toBe(400);
  for(let i=0;i<10;i++)expect((await upload(id,'LAND')).status).toBe(201);
  expect((await upload(id,'LAND')).status).toBe(409);expect(sqlite.prepare('SELECT COUNT(*) n FROM property_images WHERE property_id=? AND category=?').get(id,'LAND')?.n).toBe(10);
  expect(()=>sqlite.prepare("INSERT INTO property_images(id,property_id,owner_uid,staging_key,content_type,bytes,status,created_at,updated_at) SELECT 'extra',property_id,owner_uid,'unique-extra',content_type,bytes,status,created_at,updated_at FROM property_images WHERE property_id=? LIMIT 1").run(id)).toThrow('PHOTO_LIMIT');
 });
 it('selects the cover with a complete owned photo order, retains its public visibility and preserves unlock credits',async()=>{
  const id=await create();const a=(await (await upload(id,'LAND')).json() as any).data.id;const b=(await (await upload(id,'LAND')).json() as any).data.id;
  for(const imageIds of [[a],[a,a],[a,'foreign']])expect((await request(`/v1/owner/properties/${id}/images/order`,'owner','PATCH',{imageIds})).status).toBe(400);
  expect((await request(`/v1/owner/properties/${id}/images/order`,'other','PATCH',{imageIds:[b,a]})).status).toBe(409);
  expect((await request(`/v1/owner/properties/${id}/images/order`,'owner','PATCH',{imageIds:[b,a]})).status).toBe(200);await publish(id);
  const slug=sqlite.prepare('SELECT slug FROM properties WHERE id=?').get(id)!.slug;const detail=(await (await request(`/v1/properties/${slug}`,'')).json() as any).data;expect(detail.photos[0]).toMatchObject({id:b,category:'LAND',locked:false});expect(detail.photos[1].locked).toBe(true);expect(sqlite.prepare('SELECT COUNT(*) n FROM property_unlocks').get()?.n).toBe(0);
  expect((await upload(id,'LAND')).status).toBe(409);expect((await request(`/v1/owner/properties/${id}/images/order`,'owner','PATCH',{imageIds:[a,b]})).status).toBe(409);
 });
});

