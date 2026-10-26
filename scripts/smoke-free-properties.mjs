// Read-only browser verification of the actual production FREE listing and search badge.
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const response=await fetch('https://vilha-api-production.vilha-in-official.workers.dev/v1/properties?free=true&limit=24');
assert(response.ok);const {data}=await response.json();
assert(data.items.some(p=>p.id==='sample-rent-01'));
const property=data.items.find(p=>p.id==='sample-rent-01');
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');
const core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const {chromium}=await import(pathToFileURL(join(core,'index.mjs')).href);
const browser=await chromium.launch({headless:true});
try{
 for(const width of [375,1440]){
  const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();page.setDefaultTimeout(25000);
  await page.goto('https://vilha.in/properties?free=true',{waitUntil:'domcontentloaded'});
  await page.locator('article.property-card').first().getByText('FREE',{exact:true}).waitFor();
  for(const card of await page.locator('article.property-card').all())assert(await card.getByText('FREE',{exact:true}).isVisible());
  await page.screenshot({path:`docs/qa-property-release/free-search-${width}.png`,fullPage:true,timeout:25000});
  await page.goto(`https://vilha.in/properties/${property.slug}`,{waitUntil:'domcontentloaded'});
  await page.getByRole('heading',{name:property.title,exact:true}).waitFor();await page.getByText('FREE',{exact:true}).first().waitFor();
  assert((await page.locator('main').innerText()).includes('FREE: no credits needed'));
  assert.equal(await page.locator('a[href^="tel:"]').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.screenshot({path:`docs/qa-property-release/free-detail-${width}.png`,fullPage:true,timeout:25000});
  await context.close();console.log(`PASS ${width}px actual FREE search badges, preserved listing and no-credit detail`);
 }
}finally{await browser.close()}
