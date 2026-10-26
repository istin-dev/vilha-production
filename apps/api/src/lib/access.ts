import type { Context } from 'hono';
import type { Env, Variables } from '../types';
import { now } from './security';
type AppContext = Context<{ Bindings: Env; Variables: Variables }>;
export const PHOTO_CATEGORIES = ['FRONT_VIEW','HALL','BEDROOM','KITCHEN','BATHROOM','BALCONY','EXTERIOR','OTHER','LAND'] as const;
export async function readSetting(db:D1Database,key:string,fallback?:unknown):Promise<any>{const r=await db.prepare('SELECT value_json FROM settings WHERE key=?').bind(key).first<{value_json:string}>();return r?JSON.parse(r.value_json):fallback;}
const unlockedSets=new WeakMap<object,Promise<Map<string,{locked_at:string|null;unlock_version:number}>>>();
export async function propertyAccess(c:AppContext,propertyId:string,existing?:any){
 const p=existing??await c.env.DB.prepare("SELECT owner_uid,free_preview,credit_cost FROM properties WHERE id=? AND state='APPROVED'").bind(propertyId).first<any>();
 if(!p)return {unlocked:false,isFree:false,creditCost:0,previouslyUnlocked:false,adminLocked:false};
 const u=c.get('user');let grant:{locked_at:string|null;unlock_version:number}|undefined;
 if(u){let pending=unlockedSets.get(c);if(!pending){pending=c.env.DB.prepare('SELECT property_id,locked_at,unlock_version FROM property_unlocks WHERE user_uid=?').bind(u.uid).all<{property_id:string;locked_at:string|null;unlock_version:number}>().then(r=>new Map(r.results.map(p=>[p.property_id,p])));unlockedSets.set(c,pending)}grant=(await pending).get(propertyId);}
 const privileged=u?.role==='ADMIN'||u?.uid===p.owner_uid;
 const adminLocked=Boolean(grant?.locked_at)&&!privileged;
 return {unlocked:Boolean(privileged||!adminLocked&&(p.free_preview||grant)),isFree:Boolean(p.free_preview),creditCost:p.free_preview?0:p.credit_cost,previouslyUnlocked:Boolean(grant&&!grant.locked_at),adminLocked};
}
export async function accessSummary(c:AppContext){
 const uid=c.get('user').uid,stamp=now();
 const lots=(await c.env.DB.prepare("SELECT l.*,p.purchased_name name FROM credit_lots l LEFT JOIN payments p ON p.id=l.payment_id WHERE l.user_uid=? AND l.revoked_at IS NULL AND (l.expires_at IS NULL OR l.expires_at>?) ORDER BY l.expires_at").bind(uid,stamp).all<any>()).results;
 const count=await c.env.DB.prepare('SELECT COUNT(*) n FROM property_unlocks WHERE user_uid=? AND locked_at IS NULL').bind(uid).first<{n:number}>();
 return {creditModel:'PROPERTY_CREDITS',availableCredits:lots.reduce((n,l)=>n+l.remaining,0),initialCredits:lots.filter(l=>l.source==='INITIAL').reduce((n,l)=>n+l.remaining,0),paidCredits:lots.filter(l=>l.source==='PURCHASE').reduce((n,l)=>n+l.remaining,0),unlockedProperties:count?.n??0,packages:lots.filter(l=>l.source==='PURCHASE').map(l=>({id:l.id,name:l.name??'Property credits',total:l.total,remaining:l.remaining,expiresAt:l.expires_at}))};
}
export async function unlockProperty(c:AppContext,propertyId:string){
 const access=await propertyAccess(c,propertyId);
 if(access.unlocked&&(!access.isFree||access.previouslyUnlocked||c.get('user').role==='ADMIN'))return {ok:true,charged:0};
 try{
 let result=await c.env.DB.prepare(`UPDATE property_unlocks SET locked_at=NULL,locked_by_uid=NULL,unlocked_by_uid=NULL,unlock_version=unlock_version+1,last_unlocked_at=?,
 credits_spent=credits_spent+(SELECT CASE WHEN free_preview=1 THEN 0 ELSE credit_cost END FROM properties WHERE id=?)
 WHERE user_uid=? AND property_id=? AND locked_at IS NOT NULL
 AND EXISTS(SELECT 1 FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND p.state='APPROVED' AND u.status='ACTIVE' AND length(u.phone)>0)`)
 .bind(now(),propertyId,c.get('user').uid,propertyId,propertyId).run();
 if(!result.meta.changes)result=await c.env.DB.prepare(`INSERT OR IGNORE INTO property_unlocks(user_uid,property_id,credits_spent,created_at)
 SELECT ?,p.id,CASE WHEN p.free_preview=1 THEN 0 ELSE p.credit_cost END,? FROM properties p JOIN users u ON u.firebase_uid=p.owner_uid WHERE p.id=? AND p.state='APPROVED' AND u.status='ACTIVE' AND length(u.phone)>0`).bind(c.get('user').uid,now(),propertyId).run();
 unlockedSets.delete(c);
 const grant=await c.env.DB.prepare('SELECT e.credits_spent FROM property_unlock_events e JOIN property_unlocks g ON g.user_uid=e.user_uid AND g.property_id=e.property_id AND g.unlock_version=e.unlock_version WHERE g.user_uid=? AND g.property_id=?').bind(c.get('user').uid,propertyId).first<{credits_spent:number}>();
 return {ok:(await propertyAccess(c,propertyId)).unlocked,charged:result.meta.changes?(grant?.credits_spent??0):0};
 }catch(error){if(String(error).includes('INSUFFICIENT_PROPERTY_CREDITS'))return {ok:false,charged:0};throw error}
}
export async function isCoverPhoto(c:AppContext,image:any){
 if(typeof image.public_rank==='number')return image.public_rank===0;
 const rank=await c.env.DB.prepare(`SELECT COUNT(*) n FROM property_images WHERE property_id=? AND status='PUBLISHED'
 AND (sort_order<? OR (sort_order=? AND id<?))`).bind(image.property_id,image.sort_order,image.sort_order,image.id).first<{n:number}>();
 return (rank?.n??0)===0;
}
const photoRules=new WeakMap<object,Promise<number>>();
export async function freePhoto(c: AppContext, image: any, freeIds: Set<string>) {
  if(await isCoverPhoto(c,image))return true;
  if (image.free_visible!==null && image.free_visible!==undefined) return image.free_visible===1;
  if (freeIds.has(image.property_id)) return true;
  let rules=photoRules.get(c);
  if(!rules){rules=readSetting(c.env.DB,'free_photo_count',1).then(count=>Math.max(1,Number(count)));photoRules.set(c,rules)}
  const count=await rules;
  if(typeof image.public_rank==='number')return image.public_rank<count;
  const rank=await c.env.DB.prepare(`SELECT COUNT(*) n FROM property_images WHERE property_id=? AND status='PUBLISHED'
    AND (sort_order<? OR (sort_order=? AND id<?))`).bind(image.property_id,image.sort_order,image.sort_order,image.id).first<{n:number}>();
  return (rank?.n??0)<count;
}
