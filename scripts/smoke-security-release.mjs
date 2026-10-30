// Read-only deployed-site checks. No identities, forms, purchases or admin writes.
import assert from 'node:assert/strict';import {readFileSync,readdirSync,writeFileSync} from 'node:fs';import {join} from 'node:path';import {pathToFileURL} from 'node:url';
const dir=process.env.VILHA_SMOKE_OUTPUT||'docs/security-remediation-20261030',site='https://vilha.in',api='https://vilha-api-production.vilha-in-official.workers.dev';
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links'),core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const {chromium}=await import(pathToFileURL(join(core,'index.mjs')).href);const browser=await chromium.launch({headless:true}),results=[];
try{
 for(const width of [375,1440]){
  const context=await browser.newContext({viewport:{width,height:950}}),page=await context.newPage(),errors=[],writes=[];page.setDefaultTimeout(25000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(api+'/**',route=>{if(!['GET','HEAD','OPTIONS'].includes(route.request().method())){writes.push(route.request().url());return route.abort();}return route.continue();});
  let photosChecked=0;
  for(const path of ['/','/properties','/plans','/login']){
   await page.goto(site+path);await page.getByRole('heading',{level:1}).first().waitFor();
   if(path==='/properties'){
    await page.locator('article.property-card').first().waitFor();
    await page.waitForFunction(()=>[...document.querySelectorAll('article.property-card img')].every(img=>img.complete&&img.naturalWidth>0));
    photosChecked=await page.locator('article.property-card img').count();
   }
   if(path==='/plans'){await page.getByRole('heading',{name:'1-Day Plan',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Sign in to buy',exact:true}).count(),5);}
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+' overflow');
  }
  for(const path of ['/account-security','/admin']){await page.goto(site+path);await page.waitForURL('**/login');assert.equal(await page.evaluate(()=>history.state.usr.from),path);}
  await page.screenshot({path:join(dir,`live-login-${width}.png`),fullPage:true});assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  const result={width,publicPagesPassed:true,signInProtectedSecurityAndAdminRoutes:true,publicPhotosDecoded:photosChecked,javascriptErrors:0,apiWriteRequests:0};results.push(result);console.log(JSON.stringify(result));await context.close();
 }
 writeFileSync(join(dir,'live-browser.json'),JSON.stringify({date:'2026-10-30',site,results,authenticatedMfaAcceptance:'Client action required; no real credentials used'},null,2));
}finally{await browser.close();}
