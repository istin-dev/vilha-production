// Browser UI verification uses fixture Firebase/API responses only. No real orders or accounts.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');
const core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const { chromium }=await import(pathToFileURL(join(core,'index.mjs')).href);
const base=process.env.VILHA_QA_URL||'http://127.0.0.1:5173';
const output=process.env.VILHA_QA_OUTPUT||'docs/qa-cashfree-checkout';mkdirSync(output,{recursive:true});
const results=[];const record=results.push.bind(results);results.push=(...items)=>{console.log(...items);return record(...items);};
const browser=await chromium.launch({headless:true});
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#daeae8"/></svg>';
const plans=[[1,2,49],[3,5,99],[5,8,149],[10,15,249],[15,20,349]].map(([days,limit,price])=>({id:`contact-${days}`,name:`${days}-Day Plan`,description:`${limit} property credits.`,priceMinor:price*100,durationDays:days,creditLimit:limit,accessMode:'PROPERTY_CREDITS',audience:'CUSTOMER',listingAllowance:null}));
async function setup(width,role='CUSTOMER',payments=false,empty=false){
  const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();await page.clock.install();page.setDefaultTimeout(30000);page.setDefaultNavigationTimeout(60000);
  const errors=[],calls=[];let unlocked=false,initialCredits=4,memberCredits=2,purchased=!payments&&!empty,polls=0,adminLocked=false,adminVersion=1,memberDeleted=false,deletionPending=false;
  const profile={uid:'fixture',name:'QA Member',email:'qa@example.com',phone:'9876543210',role};
  const expiry=new Date(Date.now()+86400000).toISOString();
  const balance=()=>({creditModel:'PROPERTY_CREDITS',availableCredits:purchased?(unlocked?1:2):0,initialCredits:0,paidCredits:purchased?(unlocked?1:2):0,unlockedProperties:unlocked?1:0,packages:purchased?[{id:'paid',name:'1-Day Plan',total:2,remaining:unlocked?1:2,expiresAt:expiry}]:[]});
  const listing={id:'sample-qa-house',slug:'sample-qa-house',title:'House near the town centre',locality:'Villupuram',district:'Villupuram',purpose:'SALE',propertyType:'House',priceMinor:450000000,bedrooms:2,bathrooms:2,areaSqft:1200,description:'A bright house with a spacious hall and kitchen.',imageUrls:['http://localhost:8787/v1/images/d1/clear'],photos:[{id:'clear',category:'HALL',locked:false,url:'http://localhost:8787/v1/images/d1/clear'},{id:'secret',category:'BEDROOM',locked:true,url:null}],lockedPhotoCount:1,locked:false,isFree:false,creditCost:1,createdAt:new Date().toISOString()};
  const detail={...listing,property_type:'House',price_minor:listing.priceMinor,area_sqft:1200,owner_name:'QA Owner',owner_email:'owner@example.com',owner_phone:'9876543210',private_address:'Private test house',private_latitude:12.12,private_longitude:79.12,state:'APPROVED',free_preview:0,photo_count:1,updated_at:new Date().toISOString(),images:[{id:'clear',status:'PUBLISHED',category:'HALL',free_visible:null},{id:'secret',status:'PUBLISHED',category:'BEDROOM',free_visible:null}]};
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://fonts.googleapis.com/**',r=>r.fulfill({body:'',contentType:'text/css'}));
  // Security refresh forces a fresh ID token; keep refresh traffic synthetic too.
  await page.route('**/securetoken.googleapis.com/**',async route=>{
    const time=Math.floor(Date.now()/1000),claims={iss:'https://securetoken.google.com/vilha-b84ba',aud:'vilha-b84ba',sub:'fixture',user_id:'fixture',email:'qa@example.com',iat:time,exp:time+3600,auth_time:time,firebase:{sign_in_provider:'password'}};
    const token=Buffer.from('{"alg":"RS256","typ":"JWT"}').toString('base64url')+'.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.fixture';
    return route.fulfill({json:{id_token:token,access_token:token,refresh_token:'fixture',expires_in:'3600',user_id:'fixture',project_id:'vilha-b84ba',token_type:'Bearer'}});
  });
  await page.route('**/identitytoolkit.googleapis.com/**',async route=>{
    const time=Math.floor(Date.now()/1000);const claims={iss:'https://securetoken.google.com/vilha-b84ba',aud:'vilha-b84ba',sub:'fixture',user_id:'fixture',email:'qa@example.com',iat:time,exp:time+3600,auth_time:time,firebase:{sign_in_provider:'password'}};
    const token=`${Buffer.from(JSON.stringify({alg:'RS256',typ:'JWT'})).toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.fixture`;
    return route.fulfill({json:route.request().url().includes('accounts:lookup')?{users:[{localId:'fixture',email:'qa@example.com',displayName:'QA Member',emailVerified:true,providerUserInfo:[],validSince:'1'}]}:{localId:'fixture',email:'qa@example.com',idToken:token,refreshToken:'fixture',expiresIn:'3600',registered:true}});
  });
  await page.route('**/v1/**',async route=>{
    if(!['localhost','127.0.0.1','vilha-api-production.vilha-in-official.workers.dev'].includes(new URL(route.request().url()).hostname))return route.fallback();
    const path=new URL(route.request().url()).pathname,method=route.request().method();calls.push({path,method,body:route.request().postData()});
    if(path.includes('/images/')){
      if(method==='GET')return route.fulfill({body:svg,contentType:'image/svg+xml'});
      return route.fulfill({json:{data:{updated:true}}});
    }
    let data=[];
    if(path==='/v1/config')data={district:'Villupuram',freeProperties:1,freePropertyCount:1,initialPropertyCredits:initialCredits,creditModel:'PROPERTY_CREDITS',maxPropertyImages:10,maxUploadBytes:1400000,paymentsEnabled:payments,publicCoverPhoto:true};
    else if(path==='/v1/me')data=profile;
    else if(path==='/v1/me/access')data=balance();
    else if(path==='/v1/me/unlocked-properties')data={items:unlocked?[{...listing,unlocked:true,unlockedAt:new Date().toISOString()}]:[],total:unlocked?1:0,page:1,limit:12};
    else if(path==='/v1/plans')data=plans;
    else if(path==='/v1/payments/order')data={orderId:'fixture-order',amount:4900,currency:'INR',keyId:'rzp_test_fixture'};
    else if(path==='/v1/payments/verify')data={verified:true,status:'PENDING_WEBHOOK'};
    else if(path==='/v1/payments/fixture-order/status'){purchased=++polls>1;data={status:'CAPTURED',active:purchased,expiresAt:expiry};}
    else if(path==='/v1/properties/sample-qa-house')data={...listing,description:unlocked?listing.description:'',descriptionLocked:!unlocked,unlocked,previouslyUnlocked:unlocked,...(unlocked?{ownerName:'QA Owner',ownerPhone:'9876543210'}:{})};
    else if(path==='/v1/properties/sample-qa-house/unlock'){if(empty)return route.fulfill({status:409,json:{error:{code:'INSUFFICIENT_CREDITS',message:'You need more credits to unlock this property.'}}});unlocked=true;data={unlocked:true,access:balance()};}
    else if(path==='/v1/properties/sample-free-house')data={...listing,id:'sample-free-house',slug:'sample-free-house',isFree:true,creditCost:0,unlocked:true,ownerName:'QA Owner',ownerPhone:'9876543210'};
    else if(path==='/v1/properties/sample-second-house')data={...listing,id:'sample-second-house',slug:'sample-second-house',unlocked:false};
    else if(path==='/v1/properties')data={items:[listing],total:1,page:1,limit:12,district:'Villupuram'};
    else if(path==='/v1/manage/listings'||path==='/v1/owner/properties')data=[detail];
    else if(path==='/v1/manage/users/fixture-owner/credits'){const body=JSON.parse(route.request().postData());if(body.action==='REMOVE'&&body.amount>memberCredits)return route.fulfill({status:409,json:{error:{code:'INSUFFICIENT_CREDITS',message:'This customer has fewer available credits than the amount you want to remove.'}}});memberCredits+=body.action==='ADD'?body.amount:-body.amount;data={availableCredits:memberCredits};}
    else if(path==='/v1/manage/unlocks')data={items:[{user_uid:'fixture-customer',property_id:listing.id,user_name:'Test Customer',user_email:'customer@example.com',user_role:'CUSTOMER',owner_uid:'fixture-owner',title:listing.title,slug:listing.slug,locality:listing.locality,price_minor:listing.priceMinor,unlocked_at:new Date().toISOString(),locked_at:adminLocked?new Date().toISOString():null,credits_spent:1,unlock_version:adminVersion}],total:1,page:1,limit:25};
    else if(path==='/v1/manage/users/fixture-customer/unlocks/sample-qa-house/restore'){adminLocked=false;adminVersion++;data={unlocked:true,creditsCharged:0,creditsRefunded:0};}
    else if(path==='/v1/manage/users/fixture-customer/unlocks/sample-qa-house/lock'){adminLocked=true;data={locked:true,creditsRefunded:0};}
    else if(path==='/v1/manage/users/fixture-owner'&&method==='DELETE'){if(!deletionPending){deletionPending=true;return route.fulfill({status:502,json:{error:{code:'FIREBASE_DELETE_PENDING',message:'Firebase deletion could not finish. Use Retry deletion to finish removing it from both systems.'}}});}memberDeleted=true;data={deleted:true,firebaseDeleted:true};}
    else if(path==='/v1/manage/users')data=memberDeleted?[]:[{firebase_uid:'fixture-owner',display_name:'Fixture Owner',email:'owner@example.com',phone:'9876543210',role:'OWNER',status:deletionPending?'BLOCKED':'ACTIVE',deletion_pending:deletionPending?1:0,listing_count:1,available_credits:memberCredits,created_at:new Date().toISOString()}];
    else if(path.startsWith('/v1/workspace/listings/'))data={...detail,state:role==='OWNER'?'DRAFT':'APPROVED'};
    else if(path==='/v1/manage/plans')data=plans.map(p=>({...p,price_minor:p.priceMinor,duration_days:p.durationDays,credit_limit:p.creditLimit,access_mode:p.accessMode,active:1}));
    else if(path==='/v1/manage/settings'&&method==='PATCH'){initialCredits=JSON.parse(route.request().postData()).initial_property_credits;data={updated:true};}
    else if(path==='/v1/manage/settings')data={initial_property_credits:initialCredits,district:'Villupuram',free_photo_count:1,max_property_images:10,owner_free_quota:5};
    return route.fulfill({json:{data}});
  });
  return {context,page,errors,calls,listing};
}
async function login(page){await page.goto(`${base}/login`);await page.getByLabel('Email address').fill('qa@example.com');await page.getByLabel('Password',{exact:true}).fill('Fixture-password-924!');await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL(/dashboard/);}
async function layout(page){assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);}
async function cashfreeSetup(width,{missingPhone=false,cancel=false,brokenSdk=false}={}){
 const state=await setup(width,'CUSTOMER',true),{page,listing}=state;
 let catalogueLimit=2,initialAllowance=1;let orderCreated=false;let phone=missingPhone?'':'9876543210',credits=0,activated=false,unlocked=false,polls=0;const calls=[];
 await page.route('https://sdk.cashfree.com/js/v3/cashfree.js',r=>brokenSdk?r.abort():r.fulfill({contentType:'text/javascript',body:`window.Cashfree=function(options){window.cashfreeMode=options.mode;return {checkout:async function(settings){window.cashfreeSettings=settings;return ${cancel==='empty'?"undefined":cancel?"{error:{message:'Closed'}}":"{paymentDetails:{}}"};}};};`}));
 await page.route('**/v1/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname;calls.push({path,method:req.method(),body:req.postData()});let data;
  if(path==='/v1/config')data={district:'Villupuram',freeProperties:1,freePropertyCount:1,initialPropertyCredits:initialAllowance,creditModel:'PROPERTY_CREDITS',maxPropertyImages:10,maxUploadBytes:1400000,paymentsEnabled:true,paymentProvider:'CASHFREE',paymentMode:'sandbox',publicCoverPhoto:true};
  else if(path==='/v1/plans')data=plans.map((plan,index)=>index===0?{...plan,creditLimit:catalogueLimit}:plan);
  else if(path==='/v1/me')data={uid:'fixture',name:'QA Member',email:'qa@example.com',phone,role:'CUSTOMER'};
  else if(path==='/v1/me/profile'){phone=JSON.parse(req.postData()).phone;data={phone,name:'QA Member'};}
  else if(path==='/v1/me/access')data={creditModel:'PROPERTY_CREDITS',availableCredits:credits,initialCredits:0,paidCredits:credits,unlockedProperties:unlocked?1:0,packages:activated?[{id:'fixture-paid',name:'1-Day Plan',total:2,remaining:credits,expiresAt:new Date(Date.now()+86400000).toISOString()}]:[]};
  else if(path==='/v1/me/payment-orders')data=orderCreated&&!activated?[{id:'fixture-cashfree-order',name:'1-Day Plan',mode:'PROPERTY_CREDITS'}]:[];
  else if(path==='/v1/payments/fixture-cashfree-order/methods')data={device:width<600?'mobile':'desktop',methods:[{method:'upi',eligible:width<600},{method:'card',eligible:true},{method:'netbanking',eligible:true}]};
  else if(path==='/v1/payments/order'){orderCreated=true;data={provider:'CASHFREE',orderId:'fixture-cashfree-order',amount:4900,currency:'INR',paymentSessionId:'fixture_payment_session',mode:'sandbox'};}
  else if(path==='/v1/payments/fixture-cashfree-order/status'){
   if(++polls>=(cancel?2:1)&&!activated){activated=true;credits+=2;}data={status:activated?'CAPTURED':'CREATED',active:activated,owner:false,expiresAt:activated?new Date(Date.now()+86400000).toISOString():null};
  }else if(path==='/v1/properties/sample-qa-house')data={...listing,description:unlocked?listing.description:'',descriptionLocked:!unlocked,unlocked,previouslyUnlocked:unlocked,...(unlocked?{ownerName:'QA Owner',ownerPhone:'9876543210'}:{})};
  else if(path==='/v1/properties/sample-qa-house/unlock'){if(!unlocked){assert(credits>0);credits--;unlocked=true;}data={unlocked:true};}
  else return route.fallback();
  return route.fulfill({json:{data}});
 });return {...state,cashfreeCalls:calls,balance:()=>credits,adjustCredits:value=>{credits=value;},adjustCatalogue:(limit,initial)=>{catalogueLimit=limit;initialAllowance=initial;}};
}
try{
 for(const width of [375,1440]){
  const s=await cashfreeSetup(width,{missingPhone:width===375});await login(s.page);
  // Old checkout metadata must not populate the catalogue with references and diagnostics.
  await s.page.evaluate(()=>localStorage.setItem('vilha-payment-pending:fixture',JSON.stringify({id:'legacy-order',owner:false})));
  await s.page.goto(base+'/plans');
  assert.equal(await s.page.getByLabel('Property credit balance').count(),0);
  assert.equal(await s.page.getByRole('heading',{name:'Free access',exact:true}).count(),0);
  assert.equal(await s.page.getByRole('heading',{name:'Your saved checkouts',exact:true}).count(),0);
  assert.equal(await s.page.getByRole('button',{name:'Check available payment methods',exact:true}).count(),0);
  assert.equal(await s.page.getByText('legacy-order',{exact:true}).count(),0);
  await s.page.getByRole('button',{name:'Get 1-Day Plan',exact:true}).click();
  if(width===375){await s.page.getByRole('dialog').waitFor();await s.page.getByLabel('Mobile number',{exact:true}).fill('9876543210');await s.page.getByRole('button',{name:'Continue to secure checkout',exact:true}).click();}
  await s.page.getByText(/Your property credit pack is active/).waitFor();assert.equal(s.balance(),2);
  assert.deepEqual(await s.page.evaluate(()=>window.cashfreeSettings),{paymentSessionId:'fixture_payment_session',redirectTarget:width>=768?'_self':'_modal'});
  assert.equal(s.cashfreeCalls.filter(c=>c.path==='/v1/payments/order').length,1);
  s.adjustCatalogue(7,6);await s.page.clock.fastForward(31000);await s.page.getByText('7 property credits',{exact:true}).waitFor();
  assert.equal(await s.page.getByText('Most popular',{exact:true}).count(),0);
  await s.page.screenshot({path:join(output,`clean-plans-${width}.png`),fullPage:true});
  await s.page.goto(base+'/dashboard?tab=access');await s.page.getByLabel('Property credit balance').getByText('2',{exact:true}).waitFor();
  s.adjustCredits(3);await s.page.clock.fastForward(26000);await s.page.getByLabel('Property credit balance').getByText('3',{exact:true}).waitFor();
  s.adjustCredits(2);await s.page.getByRole('button',{name:'Refresh credits',exact:true}).click();await s.page.getByLabel('Property credit balance').getByText('2',{exact:true}).waitFor();
  await s.page.goto(base+'/properties/sample-qa-house');await s.page.getByRole('button',{name:'Refresh credits',exact:true}).waitFor();
  let releaseOld,startedOld,readFresh;let held=false,oldReleased=false;
  const oldGate=new Promise(resolve=>{releaseOld=resolve;}),oldStarted=new Promise(resolve=>{startedOld=resolve;}),freshRead=new Promise(resolve=>{readFresh=resolve;});
  await s.page.route('**/v1/me/access',async route=>{
    if(!held){held=true;startedOld();await oldGate;oldReleased=true;return route.fulfill({json:{data:{creditModel:'PROPERTY_CREDITS',availableCredits:2,initialCredits:0,paidCredits:2,unlockedProperties:0,packages:[]}}});}
    if(oldReleased)readFresh();return route.fallback();
  });
  await s.page.getByRole('button',{name:'Refresh credits',exact:true}).click();await oldStarted;
  const unlockResponse=s.page.waitForResponse(response=>new URL(response.url()).pathname.endsWith('/unlock'));
  await s.page.locator('#unlock-property').click();await unlockResponse;assert.equal(s.balance(),1);releaseOld();
  await Promise.race([freshRead,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Post-unlock balance was not refreshed after the stale in-flight read')),5000))]);
  await s.page.getByText('You unlocked this property!',{exact:true}).waitFor();
  await s.page.goto(base+'/dashboard?tab=access');await s.page.getByLabel('Property credit balance').getByText('1',{exact:true}).waitFor();await layout(s.page);assert.deepEqual(s.errors,[]);
  results.push(`PASS ${width}px clean catalogue, ${width>=768?'full-page Cashfree':'mobile modal'} checkout, dynamic packs and live account balance 2 -> 3 -> 2 -> 1`);await s.context.close();
  const closed=await cashfreeSetup(width,{cancel:width===1440?'empty':true});await login(closed.page);await closed.page.goto(base+'/plans');await closed.page.getByRole('button',{name:'Get 1-Day Plan',exact:true}).click();
  await closed.page.getByRole('button',{name:'Check payment status',exact:true}).waitFor();assert.equal(closed.balance(),0);
  await closed.page.reload();await closed.page.getByRole('button',{name:'Check payment status',exact:true}).waitFor();
  assert.equal(await closed.page.getByRole('button',{name:'Check available payment methods',exact:true}).count(),0);assert.equal(await closed.page.getByText('fixture-cashfree-order',{exact:true}).count(),0);
  await closed.page.getByRole('button',{name:'Check payment status',exact:true}).click();await closed.page.getByText(/Payment is not confirmed yet/).waitFor();assert.equal(closed.balance(),0);
  await closed.page.getByRole('button',{name:'Dismiss',exact:true}).click();assert.equal(await closed.page.getByRole('button',{name:'Check payment status',exact:true}).count(),0);await closed.page.reload();assert.equal(await closed.page.getByRole('button',{name:'Check payment status',exact:true}).count(),0);
  assert.equal(closed.cashfreeCalls.filter(c=>c.path==='/v1/payments/order').length,1);assert.deepEqual(closed.errors,[]);
  results.push(`PASS ${width}px latest payment survives refresh without a history list or IDs, and Dismiss hides it without deleting payment records or granting credits`);await closed.context.close();
  const returned=await cashfreeSetup(width);await login(returned.page);await returned.page.goto(base+'/plans?cashfree_order_id=fixture-cashfree-order');await returned.page.getByText(/Your property credit pack is active/).waitFor();assert.equal(returned.cashfreeCalls.filter(c=>c.path==='/v1/payments/order').length,0);assert.equal(returned.balance(),2);assert.deepEqual(returned.errors,[]);
  results.push(`PASS ${width}px Cashfree return URL verifies the order on the server without creating another payment`);await returned.context.close();
 }
}finally{writeFileSync(join(output,'report.txt'),results.join('\n')+'\n');await browser.close();}
