// Browser UI verification uses fixture Firebase/API responses only. No real orders or accounts.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');
const core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const { chromium }=await import(pathToFileURL(join(core,'index.mjs')).href);
const base=process.env.VILHA_QA_URL||'http://127.0.0.1:5173';
const output=process.env.VILHA_QA_OUTPUT||'docs/qa-enquiries';mkdirSync(output,{recursive:true});
const results=[];const record=results.push.bind(results);results.push=(...items)=>{console.log(...items);return record(...items);};
const browser=await chromium.launch({headless:true});
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="#daeae8"/></svg>';
const plans=[[1,2,49],[3,5,99],[5,8,149],[10,15,249],[15,20,349]].map(([days,limit,price])=>({id:`contact-${days}`,name:`${days}-Day Plan`,description:`${limit} property credits.`,priceMinor:price*100,durationDays:days,creditLimit:limit,accessMode:'PROPERTY_CREDITS',audience:'CUSTOMER',listingAllowance:null}));
async function setup(width,role='CUSTOMER',payments=false,empty=false){
  const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();page.setDefaultTimeout(30000);page.setDefaultNavigationTimeout(60000);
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

try{
 for(const width of [375,1440])for(const role of ['CUSTOMER','OWNER']){
  const {page,context,errors}=await setup(width,role);
  const thread={id:'thread-qa',title:'House near the town centre',slug:'sample-qa-house',message:'Is this property available?',status:'OPEN',customer_name:role==='CUSTOMER'?'QA Member':'QA Buyer',owner_name:role==='OWNER'?'QA Member':'QA Owner',customer_uid:role==='CUSTOMER'?'fixture':'buyer',owner_uid:role==='OWNER'?'fixture':'owner',created_at:new Date().toISOString()};
  let deleted=false,deletionAttempts=0;const replies=[],requests=[];
  await page.route('**/v1/**',async route=>{
   const path=new URL(route.request().url()).pathname,method=route.request().method();let data;
   if(path==='/v1/workspace/enquiries')data=deleted?[]:[thread];
   else if(path==='/v1/workspace/enquiries/thread-qa/messages'){
     if(deleted)return route.fulfill({status:404,json:{error:{message:'Conversation deleted.'}}});
     if(method==='POST'){const body=JSON.parse(route.request().postData());requests.push(body);replies.push({id:body.id,message:body.message,sender_uid:'fixture',sender_name:'QA Member',created_at:new Date().toISOString()});thread.status=role==='OWNER'?'REPLIED':'OPEN';data={sent:true};}
     else data={messages:replies,hasMore:false};
   }else if(path==='/v1/workspace/enquiries/thread-qa'&&method==='DELETE'){if(role==='OWNER'&&width===375&&++deletionAttempts===1)return route.fulfill({status:503,json:{error:{message:'Temporary deletion failure. Please retry.'}}});deleted=true;replies.length=0;data={deleted:true};}
   else return route.fallback();
   return route.fulfill({json:{data}});
  });
  await login(page);await page.goto(base+'/dashboard?tab=enquiries');
  if(role==='OWNER')await page.getByRole('button',{name:/received/i}).click();
  await page.getByRole('button',{name:'View conversation / Reply',exact:true}).click();
  await page.getByRole('dialog').getByText('Is this property available?',{exact:true}).waitFor();
  const reply=role==='OWNER'?'Yes, you can visit tomorrow.':'Thank you. Can I visit tomorrow?';
  await page.getByRole('dialog').getByLabel('Your reply').fill(reply);
  await page.getByRole('button',{name:'Send reply',exact:true}).click();await page.getByRole('dialog').getByText(reply,{exact:true}).waitFor();
  assert.equal(requests.length,1);assert.match(requests[0].id,/^[a-f0-9-]{36}$/);await layout(page);
  await page.screenshot({path:join(output,`conversation-${role}-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:'Delete conversation',exact:true}).click();
  await page.getByRole('dialog').getByText(/permanently deletes/).waitFor();assert.equal(deleted,false);
  await page.getByRole('button',{name:'Delete permanently',exact:true}).click();
  if(role==='OWNER'&&width===375){await page.getByRole('alert').getByText('Temporary deletion failure. Please retry.',{exact:true}).waitFor();assert.equal(deleted,false);await page.getByRole('button',{name:'Delete permanently',exact:true}).click();}
  await page.getByRole('dialog').waitFor({state:'hidden'});assert.equal(deleted,true);assert.equal(replies.length,0);
  assert.equal(await page.getByRole('button',{name:'View conversation / Reply',exact:true}).count(),0);assert.deepEqual(errors,[]);
  results.push(`PASS ${width}px ${role} can read, reply and confirm permanent deletion; text and mobile layout render correctly (API fixtures; database cascade tested separately)`);
  await context.close();
 }
}finally{writeFileSync(join(output,'report.txt'),results.join('\n')+'\n');await browser.close();}
