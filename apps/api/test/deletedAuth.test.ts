import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { Env, Variables } from '../src/types';
vi.mock('jose',async original=>({...await original<typeof import('jose')>(),jwtVerify:vi.fn(async()=>({protectedHeader:{alg:'RS256'},payload:{sub:'uid',email:'member@example.com',name:'Member',auth_time:1}}))}));
import { authenticate, optionalAuthenticate } from '../src/lib/security';
describe('deleted account session protection',()=>{
 it.each(['PENDING','COMPLETE'])('rejects an old valid token without provisioning the %s account again',async state=>{
  const queries:string[]=[];
  const app=new Hono<{Bindings:Env;Variables:Variables}>();app.get('/private',authenticate,c=>c.json({ok:true}));app.get('/optional',optionalAuthenticate,c=>c.json({ok:true}));
  const env={FIREBASE_PROJECT_ID:'test',DB:{prepare:(sql:string)=>{queries.push(sql);return {bind:()=>({first:async()=>({state})})};}}} as unknown as Env;
  for(const path of ['/private','/optional']){const response=await app.request(path,{headers:{authorization:'Bearer valid-old-token'}},env);expect(response.status).toBe(401);}
  expect(queries.every(sql=>sql.includes('account_deletions'))).toBe(true);
 });
});
