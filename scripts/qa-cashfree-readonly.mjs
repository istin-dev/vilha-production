// Public review only. No sign-in, forms, orders, account changes or payments.
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const links=join(process.env.LOCALAPPDATA,'ms-playwright','.links');
const core=readdirSync(links).map(n=>readFileSync(join(links,n),'utf8').trim()).find(p=>p.endsWith('playwright-core'));
const {chromium}=await import(pathToFileURL(join(core,'index.mjs')).href);
const browser=await chromium.launch({headless:true});const results=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});page.setDefaultTimeout(20000);
 for(const route of ['plans','properties','contact']){
  await page.goto('https://vilha.in/'+route,{waitUntil:'domcontentloaded',timeout:45000});
  if(route==='plans')await page.getByRole('heading',{name:'1-Day Plan',exact:true}).waitFor();
  if(route==='properties')await page.getByText('Searching…',{exact:true}).waitFor({state:'hidden'});
  if(route==='contact')await page.getByRole('heading',{name:'How can we help?',exact:true}).waitFor();
  await page.waitForTimeout(1000);const body=await page.locator('body').innerText();
  results.push({route,text:body,links:await page.locator('footer a').evaluateAll(nodes=>nodes.map(a=>({text:a.textContent,href:a.getAttribute('href')}))),disabledPurchaseButtons:await page.getByRole('button',{name:'Purchases currently unavailable',exact:true}).count()});
  await page.screenshot({path:`docs/qa-cashfree-review/${route}.png`,fullPage:true});console.log('Reviewed /'+route);
 }
}finally{writeFileSync('docs/qa-cashfree-review/browser.json',JSON.stringify(results,null,2));await browser.close();}
