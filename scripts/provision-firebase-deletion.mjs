// Set up only the Firebase-user-delete permission. Credentials stay in memory and Worker secrets.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
const project='vilha-b84ba',accountId='vilha-auth-deletion',roleId='vilhaAuthUserDeletion';
const root=join(process.env.LOCALAPPDATA,'npm-cache','_npx');
const library=readdirSync(root).map(name=>join(root,name,'node_modules/firebase-tools/lib/api.js')).find(existsSync);
if(!library)throw Error('Firebase CLI connection is unavailable');
const api=createRequire(import.meta.url)(library);
const config=JSON.parse(readFileSync(join(process.env.USERPROFILE,'.config/configstore/firebase-tools.json'),'utf8'));
const authResponse=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:api.clientId(),client_secret:api.clientSecret(),refresh_token:config.tokens.refresh_token,grant_type:'refresh_token'})});
const auth=await authResponse.json();if(!authResponse.ok||!auth.access_token)throw Error('Firebase operator login must be refreshed');
const operator=auth.access_token;
const request=async(url,method='GET',body)=>{
 const response=await fetch(url,{method,headers:{authorization:`Bearer ${operator}`,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await response.json().catch(()=>({}));return {status:response.status,data};
};
const requireSuccess=(result,label)=>{if(result.status<200||result.status>=300)throw Error(`${label} failed (${result.status}: ${result.data.error?.status||'provider error'})`);return result.data;};
const role=`projects/${project}/roles/${roleId}`,roleUrl=`https://iam.googleapis.com/v1/${role}`;
let roleResult=await request(roleUrl);
if(roleResult.status===404)roleResult=await request(`https://iam.googleapis.com/v1/projects/${project}/roles`,'POST',{roleId,role:{title:'Vilha user account deletion',description:'Delete Firebase Authentication users through the Vilha admin console only.',includedPermissions:['firebaseauth.users.delete'],stage:'GA'}});
const configuredRole=requireSuccess(roleResult,'Deletion role setup');
if(JSON.stringify(configuredRole.includedPermissions?.slice().sort())!==JSON.stringify(['firebaseauth.users.delete']))throw Error('Existing deletion role has unexpected permissions');
const email=`${accountId}@${project}.iam.gserviceaccount.com`,serviceUrl=`https://iam.googleapis.com/v1/projects/${project}/serviceAccounts/${email}`;
let account=await request(serviceUrl);
if(account.status===404)account=await request(`https://iam.googleapis.com/v1/projects/${project}/serviceAccounts`,'POST',{accountId,serviceAccount:{displayName:'Vilha account deletion',description:'Dedicated identity for user-confirmed admin deletion. No read/create-user permissions.'}});
requireSuccess(account,'Service identity setup');
const resource=`https://cloudresourcemanager.googleapis.com/v1/projects/${project}`;
let bound=false;
for(let attempt=0;attempt<3;attempt++){
 const policy=requireSuccess(await request(`${resource}:getIamPolicy`,'POST',{options:{requestedPolicyVersion:3}}),'Read project access policy');
 const member=`serviceAccount:${email}`;
 if((policy.bindings||[]).some(binding=>binding.members?.includes(member)&&binding.role!==role))throw Error('Service identity has unexpected additional roles');
 let binding=(policy.bindings||[]).find(binding=>binding.role===role&&!binding.condition);
 if(binding?.members?.includes(member)){bound=true;break;}
 if(!binding){binding={role,members:[]};(policy.bindings??=[]).push(binding);}binding.members.push(member);
 const updated=await request(`${resource}:setIamPolicy`,'POST',{policy});if(updated.status===409)continue;
 requireSuccess(updated,'Grant deletion-only permission');bound=true;break;
}
if(!bound)throw Error('Project access policy changed; retry setup');
console.log('Configured dedicated service identity with firebaseauth.users.delete only.');
const keyResult=requireSuccess(await request(`${serviceUrl}/keys`,'POST',{privateKeyType:'TYPE_GOOGLE_CREDENTIALS_FILE',keyAlgorithm:'KEY_ALG_RSA_2048'}),'Service credential creation');
let deployed=false;
const run=(args,input,extraEnv={})=>new Promise((resolve,reject)=>{
 const child=spawn(process.execPath,args,{windowsHide:true,env:{...process.env,...extraEnv},stdio:['pipe','pipe','pipe']});let output='';
 child.stdout.on('data',data=>{output+=data;});child.stderr.on('data',data=>{output+=data;});child.on('error',reject);child.on('exit',code=>{if(code===0){console.log(output.trim());resolve();}else reject(Error(`Setup command failed (${code}). ${output}`));});child.stdin.end(input);
});
try{
 const credentials=Buffer.from(keyResult.privateKeyData,'base64').toString('utf8');
 const parsed=JSON.parse(credentials);if(parsed.project_id!==project||parsed.client_email!==email)throw Error('Credential identity mismatch');
 // First exercise the real provider against one temporary QA identity, never a real user.
 await run(['node_modules/vitest/vitest.mjs','run','test/firebaseAdmin.test.ts','--root','apps/api'],'',{VILHA_LIVE_FIREBASE_CREDENTIALS:credentials,VILHA_LIVE_FIREBASE_OPERATOR_TOKEN:operator});
 await run(['node_modules/wrangler/bin/wrangler.js','secret','put','FIREBASE_ADMIN_SERVICE_ACCOUNT','--env','production','--config','apps/api/wrangler.toml'],credentials+'\n');
 deployed=true;console.log('Production Worker deletion credential configured. No real user accounts were deleted.');
}finally{
 if(!deployed)requireSuccess(await request(`https://iam.googleapis.com/v1/${keyResult.name}`,'DELETE'),'Remove unused credential');
}
