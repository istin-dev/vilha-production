// Read-only smoke test of a deployed release. No accounts, contact unlocks or orders are created.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const staging=process.env.VILHA_RELEASE_ENV==='staging';
const base=staging?'https://contact-packages-staging.vilha.pages.dev':'https://vilha.in';
const api=`https://vilha-api-${staging?'staging':'production'}.vilha-in-official.workers.dev`;
const report={checkedAt:new Date().toISOString(),base,api,checks:[]};
const request=async path=>{const r=await fetch(api+path,{signal:AbortSignal.timeout(25000)});assert.equal(r.status,200,path);return (await r.json()).data};
const config=await request('/v1/config');
assert.equal(config.paymentsEnabled,false);assert.equal(config.creditModel,'PROPERTY_CREDITS');assert(Number.isInteger(config.initialPropertyCredits));assert(Number.isInteger(config.freePropertyCount));assert.equal(config.freeOwnerContacts,undefined);
const plans=await request('/v1/plans');
assert.deepEqual(plans.filter(p=>p.audience==='CUSTOMER').map(p=>[p.priceMinor,p.creditLimit,p.durationDays]),[[4900,2,1],[9900,5,3],[14900,8,5],[24900,15,10],[34900,20,15]]);
assert(plans.every(p=>p.taxInclusive));report.checks.push('PASS catalogue, final prices, credit amounts, validity, property credit model and disabled checkout');
const properties=await request('/v1/properties?limit=1');
if(properties.items.length){
  const property=await request(`/v1/properties/${properties.items[0].slug}`);
  assert.equal(property.descriptionLocked,!property.unlocked);if(!property.unlocked)assert.equal(property.description,'');assert.equal(property.ownerPhone,undefined);assert.equal(property.private_address,undefined);assert.equal(property.private_latitude,undefined);
  const locked=property.photos.find(p=>p.locked);
  if(locked){assert.equal(locked.url,null);const original=await fetch(`${api}/v1/images/d1/${locked.id}`,{signal:AbortSignal.timeout(20000)});assert([403,404].includes(original.status));}
  report.checks.push('PASS anonymous property browsing, contact/address privacy and protected photo URL');
}
const freeProperties=await request('/v1/properties?free=true&limit=24');
for(const p of freeProperties.items){assert.equal(p.isFree,true);assert.equal(p.creditCost,0);assert.equal(p.unlocked,true);}
assert.equal(freeProperties.total,config.freePropertyCount,'FREE listing count matches current admin selection');
report.checks.push('PASS FREE property flags, zero costs and access');
const denied=await fetch(`${api}/v1/me/access`,{signal:AbortSignal.timeout(20000)});assert.equal(denied.status,401);
report.checks.push('PASS member access requires authentication');
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');
const core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const {chromium}=await import(pathToFileURL(join(core,'index.mjs')).href);
const browser=await chromium.launch({headless:true});
const output='docs/qa-property-release';mkdirSync(output,{recursive:true});
try{
  for(const width of [375,1440]){
    const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();page.setDefaultTimeout(25000);const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(`${base}/plans`,{waitUntil:'domcontentloaded'});
    await page.getByRole('heading',{name:'1-Day Plan',exact:true}).waitFor();
    await page.getByRole('heading',{name:'15-Day Plan',exact:true}).waitFor();
    const freePlan=page.locator('section[aria-label="Free access plan"]');
    await freePlan.getByRole('heading',{name:'Free access',exact:true}).waitFor();
    assert.equal(await freePlan.locator('strong').innerText(),String(config.initialPropertyCredits));
    const buttons=page.getByRole('button',{name:'Purchases currently unavailable',exact:true});assert.equal(await buttons.count(),5);
    for(const button of await buttons.all())assert(await button.isDisabled());
    assert((await page.locator('main').innerText()).includes('Browse cover photos, prices and amenities for free.'));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    await page.screenshot({path:join(output,`${staging?'staging':'production'}-plans-${width}.png`),fullPage:true,timeout:25000});
    if(!staging){await page.goto(`${base}/about`,{waitUntil:'domcontentloaded'});await page.getByRole('heading',{name:'About Vilha',exact:true}).waitFor();assert((await page.locator('main').innerText()).includes('THANGARAJ DANIELAPPAJIKANAGARAJ'));}
    assert.deepEqual(errors,[]);await context.close();report.checks.push(`PASS ${width}px live plans, disabled payment controls, no overflow or browser exceptions`);
  }
}catch(error){report.failure=error.message;throw error}
finally{await browser.close();writeFileSync(join(output,`${staging?'staging':'production'}.json`),JSON.stringify(report,null,2));}
console.log(report.checks.join('\n'));
