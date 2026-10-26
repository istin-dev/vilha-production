// Read-only customer-facing release verification: no sign-in, orders or messages.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const base=process.env.VILHA_QA_URL||'http://127.0.0.1:5174';
const output=process.env.VILHA_QA_OUTPUT||'docs/qa-cashfree-release/local';mkdirSync(output,{recursive:true});
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');
const core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const {chromium}=await import(pathToFileURL(join(core,'index.mjs')).href);
const browser=await chromium.launch({headless:true}),results=[];
try{
 for(const width of [375,1440]){
  const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[],paymentCalls=[];
  page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
  // Production CORS intentionally excludes local preview origins. Proxy read-only
  // responses in the test browser without widening the deployed API allowlist.
  if(new URL(base).hostname==='127.0.0.1')await page.route('https://vilha-api-production.vilha-in-official.workers.dev/**',async route=>{
   const headers={'access-control-allow-origin':new URL(base).origin,'access-control-allow-headers':'content-type, authorization','access-control-allow-methods':'GET, OPTIONS'};
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
   assert.equal(route.request().method(),'GET');const response=await route.fetch({timeout:25000});return route.fulfill({response,headers:{...response.headers(),...headers}});
  });
  page.on('request',r=>{if(/checkout\.razorpay\.com|\/v1\/payments\/order|sdk\.cashfree\.com/.test(r.url()))paymentCalls.push(r.url());});
  for(const [route,heading] of [['','Houses and land, straight from the owner.'],['about','About Vilha'],['privacy','Privacy policy'],['terms','Terms & conditions'],['refund','Refund & cancellation policy'],['delivery','Service delivery policy'],['contact','How can we help?'],['plans','Find your next home. Unlock the properties you like.']]){
   await page.goto(base+'/'+route,{waitUntil:'domcontentloaded',timeout:45000});await page.getByRole('heading',{name:heading,exact:true}).waitFor();await page.locator('footer').waitFor();
   if(route==='plans')await page.getByRole('heading',{name:'1-Day Plan',exact:true}).waitFor();
   const text=await page.locator('body').innerText();assert(!text.includes('Razorpay'),route+': stale provider copy');
   if(['about','privacy','delivery','plans'].includes(route))assert(text.includes('Cashfree onboarding and integration are pending.'),route+': availability disclosure');
   if(route==='about')assert(text.includes('Demonstration listings'));
   if(route==='terms'){assert(text.includes('Unused purchased credits expire'));assert(text.includes('Property access already unlocked remains available'));}
   if(route==='refund')assert(text.includes('none of the credits from that purchase have been spent'));
   if(route==='plans'){
    const buttons=page.getByRole('button',{name:'Purchases currently unavailable',exact:true});assert.equal(await buttons.count(),5);for(const button of await buttons.all())assert(await button.isDisabled());
    assert(text.includes('one-time')||text.includes('One-time'));assert(text.includes('Property sale amounts, rent and deposits are not paid to Vilha.'));
   }
   for(const destination of ['about','privacy','terms','refund','delivery','contact','plans'])assert(await page.locator(`footer a[href="/${destination}"]`).count());
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,route+': overflow');
   if(['about','plans'].includes(route))await page.screenshot({path:join(output,`${route}-${width}.png`),fullPage:true});
   console.log(`PASS ${width}px /${route}`);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(paymentCalls,[]);results.push(`PASS ${width}px homepage, identity/support policies, Cashfree disclosures, accurate credit/refund rules, five disabled paid packs, footer links, layout and no checkout calls`);console.log(results.at(-1));await context.close();
 }
}finally{writeFileSync(join(output,'report.txt'),base+'\n'+results.join('\n')+'\n');await browser.close();}
