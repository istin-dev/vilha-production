// Read-only production launch verification. No sign-in, orders or submitted forms.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const site='https://vilha.in',api='https://vilha-api-production.vilha-in-official.workers.dev';
const output='docs/launch-20261028';mkdirSync(output,{recursive:true});
const report={site,api,checks:[]};
async function get(path,status=200){const response=await fetch(api+path);assert.equal(response.status,status,path);return response.json();}
const config=(await get('/v1/config')).data;
assert.equal(config.paymentProvider,'CASHFREE');assert.equal(config.paymentMode,'production');assert.equal(config.paymentsEnabled,true);
const listings=(await get('/v1/properties?limit=24')).data;
assert.equal(listings.total,1);assert.ok(listings.items.every(p=>!p.id.startsWith('sample-')));
await get('/v1/properties/sample-2-bhk-independent-house-near-salamedu-bus-stop-01',404);
await get('/v1/images/d1/sample-rent-01-photo-1',404);
assert.equal((await get('/v1/properties/compare?ids=sample-rent-01,sample-sale-02')).data.items.length,0);
await get('/v1/manage/settings',401);await get('/v1/payments/unknown/status',401);
const unicode='\u0bb5\u0bbf\u0bb4\u0bc1\u0baa\u0bcd\u0baa\u0bc1\u0bb0\u0bae\u0bcd'.repeat(5);
await get('/v1/properties?locality='+encodeURIComponent(unicode));
await get('/v1/properties?locality=100%25_');
report.checks.push('Public inventory contains the one non-sample listing; retired sample details, images and comparisons are unavailable; protected endpoints require sign-in; long Unicode/literal search succeeds.');
report.config={paymentProvider:config.paymentProvider,paymentMode:config.paymentMode,paymentsEnabled:config.paymentsEnabled,freePropertyCount:config.freePropertyCount,initialPropertyCredits:config.initialPropertyCredits};
for(const path of ['about','terms','privacy','refund','delivery']){
  const response=await fetch(`${site}/${path}`);assert.equal(response.status,200);
  const html=await response.text();
  assert.ok(!/onboarding (?:and integration )?is completed|onboarding (?:and integration )?are completed|When payments become available/i.test(html),path);
  if(path==='about')assert.ok(!html.includes('Demonstration listings'));
}
const local=readFileSync('apps/web/dist/index.html','utf8').match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
const live=(await(await fetch(site)).text()).match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];assert.equal(live,local);report.entry=live;
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');
const core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const {chromium}=await import(pathToFileURL(join(core,'index.mjs')).href);
const browser=await chromium.launch({headless:true});
try{
  for(const width of [375,1440]){
    const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();page.setDefaultTimeout(20000);
    const errors=[],writes=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('request',request=>{if(request.url().startsWith(api)&&!['GET','OPTIONS'].includes(request.method()))writes.push(request.url());});
    for(const path of ['/','/properties','/plans','/about','/terms','/refund','/delivery','/demo']){
      await page.goto(site+path);await page.getByRole('heading',{level:1}).waitFor();
      if(path==='/properties'){await page.locator('article.property-card').waitFor();assert.equal(await page.locator('article.property-card').count(),1);}
      if(path==='/plans'){
        await page.getByRole('heading',{name:'1-Day Plan',exact:true}).waitFor();
        const buttons=page.getByRole('button',{name:'Sign in to buy',exact:true});assert.equal(await buttons.count(),5);assert.equal(await buttons.first().isEnabled(),true);
        assert.equal(await page.getByRole('button',{name:'Purchases currently unavailable',exact:true}).count(),0);
      }
      const text=await page.locator('main').innerText();
      if(path!=='/demo')assert.ok(!text.includes('[Sample]')&&!text.includes('Demonstration listings'));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width}px ${path}: overflow`);
      if(['/','/properties','/plans'].includes(path))await page.screenshot({path:`${output}/live-${path==='/'?'home':path.slice(1)}-${width}.png`,fullPage:true});
    }
    await page.goto(site+'/list-property');await page.waitForURL('**/login');assert.equal(await page.evaluate(()=>history.state.usr.from),'/list-property');
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
    report.checks.push(`PASS ${width}px: public pages, one non-sample property, enabled Cashfree plans, current policies, Demo help and listing sign-in redirect; no overflow, JavaScript errors or API writes.`);
    console.log(report.checks.at(-1));await context.close();
  }
  writeFileSync(`${output}/live.json`,JSON.stringify(report,null,2)+'\n');
}finally{await browser.close();}
