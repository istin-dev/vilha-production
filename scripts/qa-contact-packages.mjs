// Browser UI verification uses fixture Firebase/API responses only. No real orders or accounts.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');
const core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const { chromium }=await import(pathToFileURL(join(core,'index.mjs')).href);
const base=process.env.VILHA_QA_URL||'http://127.0.0.1:5173';
const output='docs/qa-property-credits';mkdirSync(output,{recursive:true});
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
    const {context,page,errors,calls}=await setup(width);
    await page.goto(`${base}/plans`);await page.getByRole('heading',{name:'1-Day Plan',exact:true}).waitFor();await page.getByRole('heading',{name:'Free access',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Purchases currently unavailable',exact:true}).count(),5);await layout(page);
    await page.screenshot({path:join(output,`plans-${width}.png`),fullPage:true});
    await page.goto(`${base}/`);await page.getByRole('navigation',{name:'Property shortcuts'}).getByRole('link',{name:'Unlocked properties',exact:true}).waitFor();await layout(page);
    await page.goto(`${base}/properties/sample-qa-house`);await page.locator('#unlock-property').waitFor();
    await page.getByRole('button',{name:/Locked photo/}).click();await page.waitForTimeout(600);assert.equal(calls.filter(c=>c.path.endsWith('/unlock')).length,0);
    await page.locator('#unlock-property').click();await page.waitForURL(/login/);
    await page.getByLabel('Email address').fill('qa@example.com');await page.getByLabel('Password',{exact:true}).fill('Fixture-password-924!');await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await page.waitForURL(/properties\/sample-qa-house/);await page.getByRole('heading',{name:'About this property'}).waitFor();await page.waitForTimeout(500);assert((await page.evaluate(()=>scrollY))<20,'Login return should start at top');
    await page.evaluate(()=>scrollTo(0,400));await page.waitForTimeout(200);const savedY=await page.evaluate(()=>scrollY);
    await page.locator('footer a[href="/plans"]').first().evaluate(el=>el.click());await page.waitForURL(/plans/);await page.getByRole('heading',{name:'1-Day Plan',exact:true}).waitFor();await page.waitForFunction(()=>scrollY<20,null,{timeout:5000});assert((await page.evaluate(()=>scrollY))<20,'Fresh navigation should start at top');
    await page.goBack();await page.getByRole('heading',{name:'About this property'}).waitFor();await page.waitForTimeout(500);assert(Math.abs((await page.evaluate(()=>scrollY))-savedY)<30,'Back navigation should restore scroll');
    await page.goto(`${base}/properties/sample-qa-house`);await page.getByRole('heading',{name:'About this property'}).waitFor();assert.equal(await page.getByText('A bright house with a spacious hall and kitchen.',{exact:true}).count(),0);await page.getByText('Unlock this property to read the full description, view additional photos and contact the owner.',{exact:true}).waitFor();assert.equal(await page.locator('a[href^="tel:"]').count(),0);
    for(const name of ['Call','WhatsApp','Send enquiry'])assert.equal(await page.locator('#contact-owner').getByRole('button',{name,exact:true}).count(),0);
    assert.equal(await page.locator('a[href*="wa.me"]').count(),0);
    await page.getByRole('button',{name:'View unlock options',exact:true}).click();await page.waitForTimeout(500);assert.equal(calls.filter(c=>c.path.endsWith('/unlock')).length,0);assert(await page.locator('#unlock-property').evaluate(el=>document.activeElement===el));
    if(width<1024){await page.getByRole('button',{name:'Unlock property',exact:true}).click();assert.equal(calls.filter(c=>c.path.endsWith('/unlock')).length,0);}
    await page.getByRole('button',{name:/Locked photo/}).click();await page.waitForTimeout(500);assert.equal(calls.filter(c=>c.path.endsWith('/unlock')).length,0);assert(await page.locator('#unlock-property').evaluate(el=>document.activeElement===el));
    await page.screenshot({path:join(output,`locked-property-${width}.png`),fullPage:true});
    await page.locator('#unlock-property').click();await page.locator('a[href="tel:+919876543210"]').first().waitFor();assert.equal(calls.filter(c=>c.path==='/v1/properties/sample-qa-house/unlock').length,1);await page.getByText('You unlocked this property!',{exact:true}).waitFor();await page.getByLabel('Message the owner').waitFor();assert(await page.getByText('A bright house with a spacious hall and kitchen.',{exact:true}).isVisible());assert(!calls.some(c=>c.path.endsWith('/enquiries')&&c.method==='POST'));
    await page.getByLabel('Message the owner').fill('Fixture-only sample enquiry.');
    await page.locator('#contact-owner').getByRole('button',{name:'Send enquiry',exact:true}).click();
    await page.getByText('Enquiry sent. The owner can see it in their Vilha dashboard.').waitFor();
    assert(calls.some(c=>c.path==='/v1/properties/sample-qa-house/enquiries'&&c.method==='POST'));
    await layout(page);
    await page.reload();await page.getByText('You unlocked this property!',{exact:true}).waitFor();
    assert.equal(calls.filter(c=>c.path==='/v1/properties/sample-qa-house/unlock').length,1);
    await page.goto(`${base}/properties/sample-second-house`);
    await page.getByRole('button',{name:'Unlock Property - 1 Credit',exact:true}).waitFor();
    assert.equal(await page.locator('a[href^="tel:"]').count(),0);
    await page.goto(`${base}/properties/sample-free-house`);
    await page.getByText('FREE property: no credits needed',{exact:true}).waitFor();
    assert((await page.getByText('FREE',{exact:true}).count())>0);
    assert(await page.locator('a[href^="tel:"]').first().isVisible());
    await page.goto(`${base}/properties`);await page.getByRole('group',{name:'Quick categories'}).getByRole('link',{name:'Unlocked properties',exact:true}).click();await page.waitForURL(/dashboard\?tab=unlocked/);await page.getByRole('heading',{name:'Unlocked properties',exact:true}).waitFor();
    await page.getByRole('region',{name:'Your unlocked properties'}).getByRole('link',{name:/House near the town centre/}).waitFor();await layout(page);
    await page.screenshot({path:join(output,`unlocked-properties-${width}.png`),fullPage:true});
    await page.goto(`${base}/dashboard?tab=access`);await page.getByRole('heading',{name:'Your credits'}).waitFor();await layout(page);assert.deepEqual(errors,[]);results.push(`PASS ${width}px locked description and hidden contact actions, prompt/photo scroll without spending, login top, Back restoration, explicit unlock and quick-category access`);await context.close();
    const recharge=await setup(width,'CUSTOMER',true);
    await recharge.page.addInitScript(()=>{
      window.Razorpay=class{
        constructor(options){this.options=options;window.fixtureCheckout=options}
        on(){}
        open(){void this.options.handler({razorpay_order_id:'fixture-order',razorpay_payment_id:'fixture-payment',razorpay_signature:'fixture-signature'})}
      };
    });
    await login(recharge.page);await recharge.page.goto(`${base}/plans`);
    await recharge.page.getByRole('button',{name:'Get 1-Day Plan',exact:true}).click();
    await recharge.page.getByText('Checking your credit pack payment', {exact:false}).waitFor();
    await recharge.page.getByText(/Your property credit pack is active/).waitFor();
    const options=await recharge.page.evaluate(()=>({amount:window.fixtureCheckout.amount,currency:window.fixtureCheckout.currency,order:window.fixtureCheckout.order_id}));
    assert.deepEqual(options,{amount:4900,currency:'INR',order:'fixture-order'});
    assert.equal(recharge.calls.filter(c=>c.path==='/v1/payments/order').length,1);
    assert(recharge.calls.some(c=>c.path==='/v1/payments/verify'));
    assert(recharge.calls.filter(c=>c.path.endsWith('/status')).length>=2);
    await recharge.page.getByText(/2.*credits available/).waitFor();
    assert(await recharge.page.getByRole('button',{name:'Get 1-Day Plan',exact:true}).isEnabled());
    await recharge.page.goto(`${base}/properties/sample-qa-house`);
    await recharge.page.locator('#unlock-property').click();
    await recharge.page.locator('a[href="tel:+919876543210"]').first().waitFor();
    await layout(recharge.page);assert.deepEqual(recharge.errors,[]);
    results.push(`PASS ${width}px simulated checkout, delayed confirmation, credit refresh and purchased-property unlock`);
    await recharge.context.close();
    const empty=await setup(width,'CUSTOMER',false,true);
    await login(empty.page);await empty.page.goto(`${base}/properties/sample-qa-house`);
    await empty.page.getByText(/0.*credits available/).waitFor();
    await empty.page.locator('#unlock-property').click();
    await empty.page.getByText('You need more credits',{exact:true}).waitFor();
    assert.equal(await empty.page.getByText(/No eligible owner contacts remain/).count(),0);
    assert.equal(await empty.page.locator('a[href^="tel:"]').count(),0);
    assert(await empty.page.locator('#contact-owner').getByRole('link',{name:'Browse FREE properties',exact:true}).isVisible());
    await layout(empty.page);assert.deepEqual(empty.errors,[]);
    await empty.page.screenshot({path:join(output,`no-plan-${width}.png`),fullPage:true});
    results.push(`PASS ${width}px insufficient-credit guidance and FREE property link without exposing contact details`);
    await empty.context.close();
    const admin=await setup(width,'ADMIN');
    await login(admin.page);
    await admin.page.goto(`${base}/admin`);
    const nav=admin.page.getByRole('navigation',{name:'Admin console'});
    await nav.getByRole('button',{name:/^Plans/}).click();
    await admin.page.getByRole('button',{name:'New customer plan'}).click();
    const modal=admin.page.getByRole('dialog');
    await modal.getByLabel('Name',{exact:true}).fill('Contact offer');
    await modal.getByLabel(/Price/).fill('49');
    await modal.getByLabel('Property credits').fill('2');
    await modal.getByRole('button',{name:'Create plan',exact:true}).click();
    await modal.waitFor({state:'hidden'});
    assert(admin.calls.some(c=>c.method==='POST'&&c.path==='/v1/manage/plans'&&JSON.parse(c.body).creditLimit===2));
    await admin.page.getByRole('button',{name:'Edit initial credits',exact:true}).click();
    await admin.page.getByLabel('Initial credits for new users').fill('6');
    await admin.page.getByRole('button',{name:'Save settings',exact:true}).click();
    await admin.page.getByText('Marketplace settings saved.',{exact:true}).waitFor();
    assert(admin.calls.some(c=>c.path==='/v1/manage/settings'&&c.method==='PATCH'&&JSON.parse(c.body).initial_property_credits===6));
    await nav.getByRole('button',{name:/^Listings/}).click();
    await admin.page.getByRole('button',{name:/^All\s/}).click();
    await admin.page.getByRole('button',{name:/House near the town centre/}).first().click();
    await admin.page.getByRole('heading',{name:'Photo visibility',exact:true}).waitFor();
    assert(await admin.page.getByLabel(/Photo 1 ./).isDisabled());
    await admin.page.getByLabel(/Photo 2 ./).selectOption('PAID');
    await layout(admin.page);
    assert(admin.calls.some(c=>c.path.endsWith('/visibility')&&JSON.parse(c.body).freeVisible===false));
    await admin.page.screenshot({path:join(output,`admin-photo-${width}.png`),fullPage:true});
    await admin.page.getByLabel('Property credit cost').fill('3');
    await admin.page.getByRole('button',{name:'Save credit cost',exact:true}).click();
    await admin.page.getByText('Property credit cost saved.',{exact:true}).waitFor();
    assert(admin.calls.some(c=>c.path.endsWith('/credits')&&JSON.parse(c.body).creditCost===3));
    await admin.page.getByRole('button',{name:'Make property FREE',exact:true}).click();
    assert(admin.calls.some(c=>c.path.endsWith('/free')&&JSON.parse(c.body).free===true));
    await admin.page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
    await nav.getByRole('button',{name:/^People/}).click();
    assert.equal(await admin.page.getByRole('button',{name:'Make contact free',exact:true}).count(),0);
    await admin.page.getByRole('button',{name:'Adjust credits',exact:true}).click();
    let creditDialog=admin.page.getByRole('dialog');
    await creditDialog.getByLabel('Number of credits').fill('5');
    await creditDialog.getByLabel('Reason (optional)').fill('Manual support credit');
    await creditDialog.getByRole('button',{name:'Add credits',exact:true}).click();
    await creditDialog.waitFor({state:'hidden'});await admin.page.getByText('7 credits',{exact:true}).waitFor();
    await admin.page.getByRole('button',{name:'Adjust credits',exact:true}).click();
    creditDialog=admin.page.getByRole('dialog');
    await creditDialog.getByLabel('Credit action').selectOption('REMOVE');
    await creditDialog.getByLabel('Number of credits').fill('3');
    await creditDialog.getByRole('button',{name:'Remove credits',exact:true}).click();
    await creditDialog.waitFor({state:'hidden'});await admin.page.getByText('4 credits',{exact:true}).waitFor();
    assert(admin.calls.some(c=>c.path==='/v1/manage/users/fixture-owner/credits'&&JSON.parse(c.body).action==='ADD'&&JSON.parse(c.body).amount===5&&JSON.parse(c.body).operationId));
    assert(admin.calls.some(c=>c.path==='/v1/manage/users/fixture-owner/credits'&&JSON.parse(c.body).action==='REMOVE'&&JSON.parse(c.body).amount===3));
    await admin.page.getByRole('button',{name:'Adjust credits',exact:true}).click();
    creditDialog=admin.page.getByRole('dialog');await creditDialog.getByLabel('Credit action').selectOption('REMOVE');
    await creditDialog.getByLabel('Number of credits').fill('99');
    await creditDialog.getByRole('button',{name:'Remove credits',exact:true}).click();
    await creditDialog.getByText('This customer has fewer available credits than the amount you want to remove.',{exact:true}).waitFor();
    await layout(admin.page);await admin.page.screenshot({path:join(output,`admin-credit-adjustment-${width}.png`),fullPage:true});
    await creditDialog.getByRole('button',{name:'Cancel',exact:true}).click();await creditDialog.waitFor({state:'hidden'});
    await admin.page.getByText('4 credits',{exact:true}).waitFor();

    await admin.page.getByRole('button',{name:'Delete user',exact:true}).click();
    await admin.page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
    assert(!admin.calls.some(c=>c.path==='/v1/manage/users/fixture-owner'&&c.method==='DELETE'));
    await admin.page.getByRole('button',{name:'Delete user',exact:true}).click();
    await admin.page.getByRole('dialog').getByRole('button',{name:'Delete user',exact:true}).click();
    await admin.page.getByRole('dialog').waitFor({state:'hidden'});await admin.page.getByText('Deletion pending',{exact:true}).waitFor();
    assert(await admin.page.getByRole('button',{name:'Unblock',exact:true}).isDisabled());
    await admin.page.getByRole('button',{name:'Retry deletion',exact:true}).click();
    await admin.page.getByRole('dialog').getByRole('button',{name:'Retry deletion',exact:true}).click();
    await admin.page.getByRole('dialog').waitFor({state:'hidden'});await admin.page.getByText('User deleted from Firebase and Vilha People.',{exact:true}).waitFor();
    const deletes=admin.calls.filter(c=>c.path==='/v1/manage/users/fixture-owner'&&c.method==='DELETE');assert.equal(deletes.length,2);assert(deletes.every(c=>JSON.parse(c.body).confirmUid==='fixture-owner'));
    assert.equal(await admin.page.getByRole('button',{name:'Retry deletion',exact:true}).count(),0);await layout(admin.page);
    await nav.getByRole('button',{name:/^Property unlocks/}).click();
    await admin.page.getByText('customer@example.com',{exact:true}).waitFor();
    await admin.page.getByRole('button',{name:'Lock property',exact:true}).click();
    await admin.page.getByRole('dialog').getByRole('button',{name:'Lock property',exact:true}).click();
    await admin.page.getByRole('dialog').waitFor({state:'hidden'});
    await admin.page.getByRole('cell',{name:'Locked',exact:true}).waitFor();
    assert(admin.calls.some(c=>c.path==='/v1/manage/users/fixture-customer/unlocks/sample-qa-house/lock'&&JSON.parse(c.body).version===1));
    await admin.page.getByRole('button',{name:'Restore access',exact:true}).click();
    await admin.page.getByRole('dialog').getByRole('button',{name:'Restore access',exact:true}).click();
    await admin.page.getByRole('dialog').waitFor({state:'hidden'});await admin.page.getByRole('cell',{name:'Unlocked',exact:true}).waitFor();
    assert(admin.calls.some(c=>c.path.endsWith('/restore')&&JSON.parse(c.body).version===1));
    assert(await admin.page.getByRole('button',{name:'Lock property',exact:true}).isEnabled());await layout(admin.page);
    await admin.page.screenshot({path:join(output,`admin-restore-${width}.png`),fullPage:true});
    assert.deepEqual(admin.errors,[]);results.push(`PASS ${width}px admin deletion confirmation/cancel, pending retry and removal; property locks/restoration, credit adjustments and photo controls`);await admin.context.close();
    const owner=await setup(width,'OWNER');await login(owner.page);await owner.page.goto(`${base}/list-property`);await owner.page.getByRole('button',{name:/Photos/}).first().click();for(const label of ['Living Room / Hall','Bedroom','Kitchen','Bathroom / Toilet','Balcony','Exterior','Other Areas'])await owner.page.getByText(label,{exact:true}).waitFor();await layout(owner.page);assert.deepEqual(owner.errors,[]);results.push(`PASS ${width}px categorized owner photo uploads`);await owner.context.close();
  }
}finally{await browser.close();writeFileSync(join(output,'report.txt'),results.join('\n')+'\n');}
console.log(results.join('\n'));
