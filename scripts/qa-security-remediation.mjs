// Fully intercepted browser fixtures; never create real identities, payments or listings.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';import {pathToFileURL} from 'node:url';import ts from 'typescript';
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');const core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const {chromium}=await import(pathToFileURL(join(core,'index.mjs')).href);
const compiled=ts.transpileModule(readFileSync('apps/api/src/lib/imageMetadata.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText;
const {stripImageMetadata}=await import('data:text/javascript;base64,'+Buffer.from(compiled).toString('base64'));
const base=process.env.VILHA_QA_URL||'http://127.0.0.1:5174',output=process.env.VILHA_QA_OUTPUT||'docs/security-remediation-20261030/browser';mkdirSync(output,{recursive:true});
const browser=await chromium.launch({headless:true}),results=[];const pass=s=>{results.push('PASS '+s);console.log('PASS '+s);};
async function setup(width,mode){
 const role=mode==='email'?'CUSTOMER':'ADMIN',context=await browser.newContext({viewport:{width,height:950}}),page=await context.newPage();page.setDefaultTimeout(20000);
 let verified=mode!=='email',mfaDone=false,factorEnrolled=false;const errors=[],calls=[],reviews=[];let reviewState='PENDING_REVIEW';page.on('pageerror',e=>errors.push(e.message));
 const token=()=>{const time=Math.floor(Date.now()/1000),claims={iss:'https://securetoken.google.com/vilha-b84ba',aud:'vilha-b84ba',sub:'fixture',user_id:'fixture',email:'fixture@example.invalid',email_verified:verified,iat:time,exp:time+3600,auth_time:time,firebase:{sign_in_provider:'password',...(mfaDone?{sign_in_second_factor:'totp'}:{})}};return Buffer.from('{"alg":"RS256","typ":"JWT"}').toString('base64url')+'.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture';};
 const normal=()=>({localId:'fixture',email:'fixture@example.invalid',idToken:token(),refreshToken:'fixture',expiresIn:'3600',registered:true});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;let body=null;try{body=JSON.parse(route.request().postData()||'null');}catch{}
  if(url.hostname==='securetoken.googleapis.com')return route.fulfill({json:{access_token:token(),id_token:token(),refresh_token:'fixture',expires_in:'3600',user_id:'fixture',project_id:'vilha-b84ba',token_type:'Bearer'}});
  if(url.hostname==='identitytoolkit.googleapis.com'){
   calls.push(path);
   if(path.includes('accounts:signInWithPassword')&&mode==='challenge'){mfaDone=false;return route.fulfill({json:{mfaPendingCredential:'synthetic-mfa-pending',mfaInfo:[{mfaEnrollmentId:'totp-factor',displayName:'Vilha authenticator',totpInfo:{}}]}});}
   if(path.includes('mfaSignIn:finalize')){if(body?.totpVerificationInfo?.verificationCode!=='123456')return route.fulfill({status:400,json:{error:{code:400,message:'INVALID_CODE'}}});mfaDone=true;return route.fulfill({json:normal()});}
   if(path.includes('mfaEnrollment:start'))return route.fulfill({json:{totpSessionInfo:{sharedSecretKey:'JBSWY3DPEHPK3PXP',hashingAlgorithm:'SHA1',verificationCodeLength:6,periodSec:30,sessionInfo:'synthetic-session',finalizeEnrollmentTime:new Date(Date.now()+300000).toISOString()}}});
   if(path.includes('mfaEnrollment:finalize')){factorEnrolled=true;return route.fulfill({json:normal()});}
   if(path.includes('accounts:lookup'))return route.fulfill({json:{users:[{localId:'fixture',email:'fixture@example.invalid',displayName:'Fixture member',emailVerified:verified,providerUserInfo:[{providerId:'password',email:'fixture@example.invalid'}],validSince:'1',...(mode==='challenge'||factorEnrolled?{mfaInfo:[{mfaEnrollmentId:'totp-factor',displayName:'Vilha authenticator',totpInfo:{}}]}:{})}]}});
   return route.fulfill({json:normal()});
  }
  if(path.startsWith('/v1/')){
   calls.push(path);let data=[];
   if(path==='/v1/config')data={district:'Villupuram',freeProperties:1,freePropertyCount:1,initialPropertyCredits:1,creditModel:'PROPERTY_CREDITS',maxPropertyImages:10,maxUploadBytes:1400000,paymentsEnabled:false,publicCoverPhoto:true};
   if(path==='/v1/me')data={uid:'fixture',name:'Fixture member',email:'fixture@example.invalid',phone:'9000000000',role,emailVerified:verified,mfaAuthenticated:mfaDone,adminMfaRequired:role==='ADMIN',adminRecentAuth:true};
   if(path==='/v1/me/access')data={creditModel:'PROPERTY_CREDITS',availableCredits:1,initialCredits:1,paidCredits:0,unlockedProperties:0,packages:[]};
   if(path==='/v1/properties')data={items:[],total:0,page:1,limit:12,district:'Villupuram'};
   if(path==='/v1/manage/settings')data={district:'Villupuram'};
   const review={id:'fixture-review',revision:7,slug:'fixture-review',title:'Synthetic review listing',description:'Synthetic property for local review only.',purpose:'SALE',property_type:'House',price_minor:450000000,area_sqft:1000,bedrooms:2,bathrooms:1,locality:'Villupuram',district:'Villupuram',owner_name:'Fixture owner',owner_email:'owner@example.invalid',owner_phone:'9000000000',private_address:'Synthetic private address',state:reviewState,photo_count:0,images:[],created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
   if(path==='/v1/manage/listings'&&mode==='challenge')data=[review];
   if(path==='/v1/workspace/listings/fixture-review')data=review;
   if(path==='/v1/admin/properties/fixture-review/review'){assert.equal(body.revision,7);assert.equal(body.decision,'APPROVE');reviews.push(body);reviewState='APPROVED';data={state:reviewState,revision:7};}

   if(path.startsWith('/v1/me/unlocked-properties'))data={items:[],total:0,page:1,limit:12};
   return route.fulfill({json:{data}});
  }
  if(url.origin===new URL(base).origin)return route.continue();
  if(url.hostname==='fonts.googleapis.com')return route.fulfill({body:'',contentType:'text/css'});
  return route.abort();
 });
 await page.goto(base+'/login');await page.getByLabel('Email address').fill('fixture@example.invalid');await page.getByLabel('Password',{exact:true}).fill('fixture-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 return {context,page,errors,calls,reviews,verify:()=>{verified=true;}};
}
async function layout(page){assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
try{
 for(const width of [375,1440]){
  const customer=await setup(width,'email');await customer.page.waitForURL('**/dashboard');await customer.page.goto(base+'/account-security');await customer.page.getByRole('heading',{name:'Account security',exact:true}).waitFor();
  await customer.page.getByRole('button',{name:'Send verification email',exact:true}).click();await customer.page.getByText('Verification email sent. Check your inbox and spam folder.').waitFor();assert(customer.calls.some(x=>x.includes('accounts:sendOobCode')));
  customer.verify();await customer.page.getByRole('button',{name:'I have verified / Refresh',exact:true}).click();await customer.page.getByText('Your email is verified.',{exact:true}).waitFor();
  await customer.page.evaluate(()=>{localStorage.setItem('vilha-draft-fixture-new','PRIVATE_ADDRESS');localStorage.setItem('fixture-unrelated','KEEP');});await layout(customer.page);await customer.page.screenshot({path:join(output,`email-${width}.png`),fullPage:true});
  await customer.page.locator('button[aria-haspopup="menu"]').click();await customer.page.getByRole('menuitem',{name:/Sign out/}).click();await customer.page.waitForFunction(()=>localStorage.getItem('vilha-draft-fixture-new')===null);assert.equal(await customer.page.evaluate(()=>localStorage.getItem('fixture-unrelated')),'KEEP');assert.deepEqual(customer.errors,[]);pass(`${width}px email resend/refresh and actual logout clears only private drafts`);await customer.context.close();
  const admin=await setup(width,'enroll');await admin.page.waitForURL('**/dashboard');await admin.page.goto(base+'/admin');await admin.page.waitForURL('**/account-security');assert(!admin.calls.includes('/v1/manage/users'));
  await admin.page.getByLabel('Current password',{exact:true}).fill('fixture-password');await admin.page.getByRole('button',{name:'Add authenticator',exact:true}).click();await admin.page.getByText('JBSWY3DPEHPK3PXP',{exact:true}).waitFor();await admin.page.getByAltText('Scan with your authenticator app to add Vilha').waitFor();assert(await admin.page.getByAltText('Scan with your authenticator app to add Vilha').evaluate(img=>img.src.startsWith('data:image/png;base64,')));await admin.page.screenshot({path:join(output,`authenticator-qr-${width}.png`),fullPage:true});assert.equal(await admin.page.evaluate(()=>Object.values(localStorage).some(v=>v.includes('JBSWY3DPEHPK3PXP'))),false);
  await admin.page.getByRole('button',{name:'Cancel',exact:true}).click();await admin.page.getByRole('button',{name:'Add authenticator',exact:true}).waitFor();await layout(admin.page);await admin.page.screenshot({path:join(output,`admin-security-${width}.png`),fullPage:true});await admin.page.getByLabel('Current password',{exact:true}).fill('fixture-password');await admin.page.getByRole('button',{name:'Add authenticator',exact:true}).click();await admin.page.getByLabel('Six-digit code',{exact:true}).fill('123456');await admin.page.getByRole('button',{name:'Confirm authenticator',exact:true}).click();await admin.page.getByText('Authenticator added. Sign out and sign in again to confirm the second factor.').waitFor();await admin.page.getByRole('button',{name:'Sign out and verify with your authenticator',exact:true}).waitFor();assert.deepEqual(admin.errors,[]);pass(`${width}px single-factor admin redirected, fresh sign-in precedes local QR setup, cancellation and enrollment; no key persisted`);await admin.context.close();
  const challenged=await setup(width,'challenge');const dialog=challenged.page.getByRole('dialog');await dialog.getByRole('heading',{name:'Two-step verification'}).waitFor();await dialog.getByLabel('Authenticator code').fill('000000');await dialog.getByRole('button',{name:'Verify and continue'}).click();await dialog.getByRole('alert').waitFor();await dialog.getByLabel('Authenticator code').fill('123456');await dialog.getByRole('button',{name:'Verify and continue'}).click();await challenged.page.waitForURL('**/dashboard');await challenged.page.goto(base+'/admin');await challenged.page.getByRole('heading',{name:'Marketplace overview'}).waitFor();await layout(challenged.page);await challenged.page.getByRole('button',{name:/Synthetic review listing/}).click();await challenged.page.getByRole('button',{name:'Approve & publish',exact:true}).click();await challenged.page.getByText(/Synthetic review listing.*is now published/).waitFor();assert.equal(challenged.reviews.length,1);pass(`${width}px admin approval sends the reviewed revision to the API`);await challenged.page.goto(base+'/account-security');await challenged.page.getByLabel('Current password',{exact:true}).fill('fixture-password');await challenged.page.getByRole('button',{name:'Confirm sign-in again',exact:true}).click();await dialog.getByLabel('Authenticator code').fill('123456');await dialog.getByRole('button',{name:'Verify and continue'}).click();await dialog.waitFor({state:'hidden'});assert.equal(await challenged.page.getByRole('alert').count(),0);assert.deepEqual(challenged.errors,[]);pass(`${width}px invalid MFA code rejected; correct sign-in and fresh MFA reauthentication complete`);await challenged.context.close();
 }
 // Browser decoder evidence for the actual server-filtered formats (no production images).
 const page=await browser.newPage();await page.goto(base+'/login');for(const [file,type] of [['photo-800x600.jpg','image/jpeg'],['photo-640x480.png','image/png'],['photo-1000x750-lossy.webp','image/webp'],['photo-900x500-alpha.webp','image/webp'],['photo-700x300-lossless.webp','image/webp']]){
  const clean=stripImageMetadata(new Uint8Array(readFileSync('apps/api/test/fixtures/'+file)),type),bytes=Buffer.from(clean).toString('base64');const dimensions=await page.evaluate(async({bytes,type})=>{const raw=Uint8Array.from(atob(bytes),x=>x.charCodeAt(0)),image=await createImageBitmap(new Blob([raw],{type}));const result=[image.width,image.height];image.close();return result;},{bytes,type});assert(dimensions[0]>=480);pass(`browser decodes filtered ${file} (${dimensions.join('x')})`);
 }await page.close();
}finally{writeFileSync(join(output,'report.txt'),results.join('\n')+'\n');await browser.close();}
