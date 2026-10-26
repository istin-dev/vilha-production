// Read-only production verification. No sign-in, credits, orders or property data are changed.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const base='https://vilha.in',api='https://vilha-api-production.vilha-in-official.workers.dev';
const output='docs/qa-description-release';mkdirSync(output,{recursive:true});
const report={checkedAt:new Date().toISOString(),checks:[]};
const get=async path=>{const response=await fetch(api+path,{signal:AbortSignal.timeout(25000)});assert.equal(response.status,200);return (await response.json()).data;};
const catalogue=await get('/v1/properties?limit=12');
for(const property of catalogue.items){assert.equal(property.descriptionLocked,!property.unlocked);if(!property.unlocked)assert.equal(property.description,'');}
const paid=catalogue.items.find(property=>!property.isFree);assert(paid,'A paid listing is needed for this check');
const detail=await get(`/v1/properties/${paid.slug}`);assert.equal(detail.description,'');assert.equal(detail.descriptionLocked,true);assert.equal(detail.ownerPhone,undefined);
if(detail.photos.length)assert.equal(detail.photos[0].locked,false);
report.checks.push('Paid descriptions withheld by live list/detail API; contacts private and covers visible');
const local=readFileSync('apps/web/dist/index.html','utf8'),entry=local.match(/src="([^"]+\/index-[^"]+\.js)"/)[1];
assert((await (await fetch(base+'/properties')).text()).includes(entry));report.entry=entry;
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');
const core=readdirSync(links).map(name=>readFileSync(join(links,name),'utf8').trim()).find(path=>path.endsWith('playwright-core'));
const {chromium}=await import(pathToFileURL(join(core,'index.mjs')).href);
const browser=await chromium.launch({headless:true});
try{
 for(const width of [375,1440]){
  const context=await browser.newContext({viewport:{width,height:900}}),page=await context.newPage(),errors=[];page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${base}/properties`,{waitUntil:'domcontentloaded'});
  const shortcut=page.getByRole('group',{name:'Quick categories'}).getByRole('link',{name:'Unlocked properties',exact:true});await shortcut.waitFor();
  const bounds=await shortcut.boundingBox();assert(bounds&&bounds.x>=0&&bounds.x+bounds.width<=width);
  await page.screenshot({path:join(output,`categories-${width}.png`),fullPage:false});
  await shortcut.click();await page.waitForURL(/\/login/);report.checks.push(`${width}px top shortcut visible without swiping; guests reach sign-in`);
  await page.goto(`${base}/properties/${paid.slug}`,{waitUntil:'domcontentloaded'});
  await page.getByText('Unlock this property to read the full description, view additional photos and contact the owner.',{exact:true}).waitFor();
  assert.equal(await page.locator('#contact-owner a[href^="tel:"], #contact-owner a[href*="wa.me"]').count(),0);
  assert.equal(await page.getByRole('button',{name:'Call',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'WhatsApp',exact:true}).count(),0);
  await page.getByRole('button',{name:'View unlock options',exact:true}).click();assert(await page.locator('#unlock-property').evaluate(element=>document.activeElement===element));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.screenshot({path:join(output,`locked-property-${width}.png`),fullPage:true});assert.deepEqual(errors,[]);
  await context.close();report.checks.push(`${width}px locked prompt, hidden contacts and unlock-option focus; no overflow or browser exceptions`);
 }
}catch(error){report.failure=error.message;throw error;}
finally{await browser.close();writeFileSync(join(output,'live.json'),JSON.stringify(report,null,2));}
console.log(report.checks.join('\n'));
