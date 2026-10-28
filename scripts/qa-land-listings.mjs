// Browser UI verification uses fixture Firebase/API responses only. No real orders or accounts.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');
const core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const { chromium }=await import(pathToFileURL(join(core,'index.mjs')).href);
const base=process.env.VILHA_QA_URL||'http://127.0.0.1:5173';
const output=process.env.VILHA_QA_OUTPUT||'docs/qa-land-listings';mkdirSync(output,{recursive:true});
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
  return {context,page,errors,calls};
}
async function login(page){await page.goto(`${base}/login`);await page.getByLabel('Email address').fill('qa@example.com');await page.getByLabel('Password',{exact:true}).fill('Fixture-password-924!');await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL(/dashboard/);}
async function layout(page){assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);}
try{
 for(const width of [375,1440]){
  const {page,context,errors,calls}=await setup(width,'OWNER');let payload,images=[],coverOrder;
  await page.route('**/v1/**',async route=>{
   const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method();
   if(path==='/v1/owner/properties'&&method==='POST'){payload=request.postDataJSON();return route.fulfill({json:{data:{id:'new-land',state:'DRAFT'}}});}
   if(path==='/v1/owner/properties/new-land'&&method==='PUT'){payload=request.postDataJSON();return route.fulfill({json:{data:{state:'DRAFT'}}});}
   if(path==='/v1/owner/properties/new-land/images'&&method==='POST'){assert.equal(url.searchParams.get('category'),'LAND');const id=`uploaded-${images.length+1}`;images.push({id,status:'STAGED',category:'LAND'});return route.fulfill({json:{data:{id}}});}
   if(path==='/v1/owner/properties/new-land/images/order'){coverOrder=request.postDataJSON().imageIds;images=coverOrder.map(id=>images.find(p=>p.id===id));return route.fulfill({json:{data:{ordered:true}}});}
   if(path==='/v1/workspace/listings/new-land')return route.fulfill({json:{data:{id:'new-land',...payload,property_type:'Plot',price_minor:payload.priceMinor,area_sqft:payload.areaSqft,private_address:payload.address,state:'DRAFT',images}}});
   return route.fallback();
  });
  console.log('START',width);await login(page);console.log('LOGIN',width);await page.goto(`${base}/list-property`);
  await page.getByRole('button',{name:/Photos/}).first().click();await page.getByText('Front View / House Entrance',{exact:true}).waitFor();assert.equal(await page.locator('input[type=file]').count(),8);
  await page.getByRole('button',{name:/Basics/}).first().click();await page.getByRole('button',{name:/Rent out/}).click();await page.getByRole('button',{name:/Photos/}).first().click();await page.getByText('Front View / House Entrance',{exact:true}).waitFor();
  await page.getByRole('button',{name:/Basics/}).first().click();await page.getByRole('button',{name:/Land Residential/}).click();
  await page.getByRole('button',{name:/Details/}).first().click();assert.equal(await page.getByLabel('Bedrooms',{exact:true}).count(),0);assert.equal(await page.getByLabel('Road width (ft)',{exact:true}).isVisible(),false);
  console.log('LAND DETAILS',width);await page.getByLabel('Listing title *',{exact:true}).fill('Residential land near Villupuram');await page.getByLabel(/Locality/).fill('Gingee Road');await page.getByLabel(/Expected price/).fill('1500000');await page.getByLabel('Area',{exact:true}).fill('2.5');await page.getByLabel('Area unit',{exact:true}).selectOption('cents');
  await page.locator('select').filter({has:page.locator('option[value=RESIDENTIAL]')}).selectOption('RESIDENTIAL');await page.locator('select').filter({has:page.locator('option[value=PUBLIC_ROAD]')}).selectOption('PUBLIC_ROAD');
  await page.getByText('Optional land details',{exact:true}).click();await page.getByLabel('Road width (ft)',{exact:true}).fill('24');await page.getByLabel('Plot length (ft)',{exact:true}).fill('40');await page.getByLabel('Plot width (ft)',{exact:true}).fill('30');await page.getByLabel('Land facing',{exact:true}).selectOption('EAST');await page.getByLabel('Open sides',{exact:true}).selectOption('2');await page.getByLabel('North',{exact:true}).check();await page.getByLabel('East',{exact:true}).check();await page.getByLabel('Approval status (owner reported)',{exact:true}).selectOption('OTHER');await page.getByLabel('Electricity availability',{exact:true}).selectOption('NEARBY');await page.getByLabel('Water availability',{exact:true}).selectOption('UNKNOWN');
  await page.getByLabel(/^Full address/).fill('12 Private Street, Villupuram');await page.getByLabel(/^Description/).fill('A genuine residential plot with road access and accurate information.');await layout(page);
  await page.screenshot({path:join(output,`land-details-${width}.png`),fullPage:true});
  await page.getByRole('button',{name:/Photos/}).first().click();assert.equal(await page.locator('input[type=file]').count(),1);assert.equal(await page.getByText('Living Room / Hall',{exact:true}).count(),0);
  console.log('PHOTOS',width);const photo={name:'land.jpg',mimeType:'image/jpeg',buffer:readFileSync('apps/api/test/fixtures/photo-800x600.jpg')};await page.locator('input[type=file]').setInputFiles([photo,{...photo,name:'cover.jpg'}]);await page.getByRole('button',{name:'Make cover photo',exact:true}).click();
  await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByRole('button',{name:'Save draft',exact:true}).waitFor();await page.waitForFunction(()=>!document.querySelector('.spinner'));await page.waitForTimeout(500);
  console.log('SAVED',width,payload?.landType,coverOrder);assert.equal(payload.landAreaValue,2.5);assert.equal(payload.landAreaUnit,'CENTS');assert.equal(payload.areaSqft,1089);assert.equal(payload.landType,'RESIDENTIAL');assert.equal(payload.roadAccess,'PUBLIC_ROAD');assert.deepEqual(payload.landOpenDirections,['NORTH','EAST']);assert.equal(payload.approvalStatus,'OTHER');assert.deepEqual(coverOrder,['uploaded-2','uploaded-1']);assert.equal(images.length,2);await layout(page);
  await page.getByRole('button',{name:'Make saved photo 2 cover',exact:true}).click();await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.waitForTimeout(1000);assert.deepEqual(coverOrder,['uploaded-1','uploaded-2']);
  await page.getByRole('button',{name:/Review/}).first().click();await page.getByText('Road width',{exact:true}).waitFor();await page.getByText('24 ft',{exact:true}).waitFor();
  await page.goto(`${base}/properties?type=Plot&purpose=SALE`);if(width<1024)await page.getByRole('button',{name:/^Filters/}).click();const scope=width<1024?page.getByRole('dialog'):page.getByRole('complementary',{name:'Filters'});await scope.getByLabel('Land type',{exact:true}).selectOption('RESIDENTIAL');await page.waitForTimeout(300);await scope.getByLabel('Road access',{exact:true}).selectOption('PUBLIC_ROAD');await page.waitForTimeout(300);assert(page.url().includes('landType=RESIDENTIAL'));assert(page.url().includes('roadAccess=PUBLIC_ROAD'));assert(calls.some(c=>c.path==='/v1/properties'));
  assert.deepEqual(errors,[]);results.push(`PASS ${width}px house sale/rent categories, dynamic land form, exact units, uploads, cover changes, review and search`);await context.close();
 }
 writeFileSync(join(output,'report.txt'),results.join('\n')+'\n');
}finally{await browser.close();}
