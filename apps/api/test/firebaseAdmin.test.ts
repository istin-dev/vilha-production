import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportPKCS8, generateKeyPair, decodeJwt } from 'jose';
import { deleteFirebaseUser, firebaseAdminConfigured } from '../src/lib/firebaseAdmin';
import type { Env } from '../src/types';

let privateKey:string,env:Env;
const fetchMock=vi.fn();
beforeAll(async()=>{privateKey=await exportPKCS8((await generateKeyPair('RS256',{extractable:true})).privateKey);});
beforeEach(()=>{env={FIREBASE_PROJECT_ID:'test',FIREBASE_ADMIN_SERVICE_ACCOUNT:JSON.stringify({project_id:'test',client_email:'deletion@test.iam.gserviceaccount.com',private_key:privateKey})} as Env;fetchMock.mockReset();vi.stubGlobal('fetch',fetchMock);});
afterEach(()=>vi.unstubAllGlobals());
describe('Firebase privileged deletion',()=>{
 it('uses a signed service-account token to delete only the selected UID/project',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({access_token:'fixture-oauth',expires_in:3600})).mockResolvedValueOnce(Response.json({}));
  await deleteFirebaseUser(env,'selected-user');
  const [tokenUrl,tokenInit]=fetchMock.mock.calls[0]!;expect(tokenUrl).toBe('https://oauth2.googleapis.com/token');
  const claims=decodeJwt(tokenInit.body.get('assertion'));expect(claims).toMatchObject({iss:'deletion@test.iam.gserviceaccount.com',scope:'https://www.googleapis.com/auth/identitytoolkit',aud:'https://oauth2.googleapis.com/token'});
  const [deleteUrl,deleteInit]=fetchMock.mock.calls[1]!;expect(deleteUrl).toBe('https://identitytoolkit.googleapis.com/v1/accounts:delete');expect(deleteInit.headers.authorization).toBe('Bearer fixture-oauth');expect(JSON.parse(deleteInit.body)).toEqual({localId:'selected-user',targetProjectId:'test'});
 });
 it('handles an already absent Firebase account as successful deletion and caches OAuth tokens',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({access_token:'fixture',expires_in:3600})).mockResolvedValueOnce(Response.json({error:{message:'USER_NOT_FOUND'}},{status:400})).mockResolvedValueOnce(Response.json({}));
  await deleteFirebaseUser(env,'missing');await deleteFirebaseUser(env,'another');expect(fetchMock).toHaveBeenCalledTimes(3);
 });
 it('rejects wrong-project credentials and fails closed on provider errors',async()=>{
  const wrong={...env,FIREBASE_PROJECT_ID:'another'};expect(firebaseAdminConfigured(wrong)).toBe(false);await expect(deleteFirebaseUser(wrong,'user')).rejects.toThrow();expect(fetchMock).not.toHaveBeenCalled();
  fetchMock.mockResolvedValueOnce(Response.json({error:'invalid_grant'},{status:400}));await expect(deleteFirebaseUser(env,'user')).rejects.toThrow('Firebase administrator authentication failed');expect(fetchMock).toHaveBeenCalledTimes(1);
 });
 it('does not treat a permission failure as deletion',async()=>{
  fetchMock.mockResolvedValueOnce(Response.json({access_token:'fixture',expires_in:3600})).mockResolvedValueOnce(Response.json({error:{message:'PERMISSION_DENIED'}},{status:403}));
  await expect(deleteFirebaseUser(env,'user')).rejects.toThrow('Firebase account deletion failed');
 });
});

// Opt-in, isolated provider integration: creates and deletes one temporary test identity.
it.skipIf(!process.env.VILHA_LIVE_FIREBASE_CREDENTIALS)('deletes a temporary Firebase identity through the real provider',async()=>{
 vi.unstubAllGlobals();
 const credentials=JSON.parse(process.env.VILHA_LIVE_FIREBASE_CREDENTIALS!),project=credentials.project_id,uid=`vilha-deletion-qa-${crypto.randomUUID()}`;
 const operator=process.env.VILHA_LIVE_FIREBASE_OPERATOR_TOKEN!;
 const realEnv={FIREBASE_PROJECT_ID:project,FIREBASE_ADMIN_SERVICE_ACCOUNT:JSON.stringify(credentials)} as Env;
 const call=async(action:string,body:unknown)=>{const r=await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:${action}`,{method:'POST',headers:{authorization:`Bearer ${operator}`,'content-type':'application/json'},body:JSON.stringify(body)});return {status:r.status,body:await r.json() as any};};
 const response=await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts`,{method:'POST',headers:{authorization:`Bearer ${operator}`,'content-type':'application/json'},body:JSON.stringify({localId:uid,email:`${uid}@example.com`,displayName:'Vilha deletion integration test'})});
 expect(response.status).toBe(200);expect((await response.json() as any).localId).toBe(uid);
 try{
  await deleteFirebaseUser(realEnv,uid);
  const lookup=await call('lookup',{localId:[uid]});expect(lookup.status).toBe(200);expect(lookup.body.users||[]).toHaveLength(0);
  await deleteFirebaseUser(realEnv,uid); // Absent-user retry must also succeed.
 }finally{
  const cleanup=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:delete',{method:'POST',headers:{authorization:`Bearer ${operator}`,'content-type':'application/json'},body:JSON.stringify({localId:uid,targetProjectId:project})});
  if(!cleanup.ok){const result=await cleanup.json() as any;expect(result.error?.message).toBe('USER_NOT_FOUND');}
 }
},60000);
