// Read-only public-site audit. Does not submit forms, create orders or make payments.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const links = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', '.links');
const core = readdirSync(links).map(name => readFileSync(join(links, name), 'utf8').trim()).find(path => path.endsWith('playwright-core'));
if (!core) throw new Error('An existing Playwright installation is required.');
const { chromium } = await import(pathToFileURL(join(core, 'index.mjs')).href);
const base = 'https://vilha.in';
const output = resolve('docs/qa-razorpay-checklist');
mkdirSync(output, { recursive: true });
const report = { checkedAt: new Date().toISOString(), base, transport: [], pages: [], browser: [] };
const request = (url, options = {}) => fetch(url, { ...options, signal: AbortSignal.timeout(20000) });
for (const url of ['http://vilha.in', 'http://www.vilha.in', base, 'https://www.vilha.in']) {
  const response = await request(url, { redirect: 'manual' });
  report.transport.push({ url, status: response.status, redirect: response.headers.get('location'), hsts: response.headers.get('strict-transport-security') });
}
const routes = ['', 'about', 'contact', 'privacy', 'terms', 'refund', 'delivery', 'plans'];
await Promise.all(routes.map(async route => {
  const response = await request(`${base}/${route}`);
  const html = await response.text();
  report.pages.push({ route: `/${route}`, status: response.status, staticEmailReadable: html.includes('vilha.in.official@gmail.com'), cloudflareEmailObfuscation: html.includes('data-cfemail'), staticHeading: html.match(/<h1[^>]*>(.*?)<\/h1>/s)?.[1] ?? null });
}));
console.log('Static pages and HTTPS checked. Starting browser checks.');
const api = 'https://vilha-api-production.vilha-in-official.workers.dev';
report.config = await (await request(`${api}/v1/config`)).json();
report.plans = await (await request(`${api}/v1/plans`)).json();
const browser = await chromium.launch({ headless: true });
try {
  for (const width of [375, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    const exceptions = [];
    const insecureRequests = [];
    page.on('pageerror', error => exceptions.push(error.message));
    page.on('request', request => { if (request.url().startsWith('http:')) insecureRequests.push(request.url()); });
    for (const route of routes) {
      await page.goto(`${base}/${route}`, { waitUntil: 'domcontentloaded' });
      await page.locator('footer').waitFor();
      await page.locator('main h1').waitFor();
      if (route === 'plans') await page.getByRole('button', { name: 'Purchases currently unavailable', exact: true }).first().waitFor();
      const text = await page.locator('main').innerText();
      const footerLinks = await page.locator('footer a').evaluateAll(elements => elements.map(element => ({ label: element.textContent, href: element.getAttribute('href') })));
      const buttons = page.getByRole('button', { name: 'Purchases currently unavailable', exact: true });
      report.browser.push({ width, route: `/${route}`, heading: await page.locator('h1').allTextContents(), overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), emailReadable: text.includes('vilha.in.official@gmail.com'), mentionsCashfree: text.includes('Cashfree'), disabledPurchaseButtons: route === 'plans' ? await Promise.all((await buttons.all()).map(button => button.isDisabled())) : [], footerLinks, text });
      if (['', 'contact', 'plans'].includes(route)) await page.screenshot({ path: join(output, `${route || 'home'}-${width}.png`), fullPage: true, timeout: 15000 });
      console.log(`Checked /${route} at ${width}px`);
    }
    report.browser.push({ width, exceptions, insecureRequests });
    await context.close();
  }
} catch (error) {
  report.failure = { message: error.message };
  throw error;
} finally {
  await browser.close();
  writeFileSync(join(output, 'report.json'), JSON.stringify(report, null, 2));
}
console.log(JSON.stringify({ transport: report.transport, pages: report.pages, browser: report.browser.map(({ text, footerLinks, ...result }) => result), config: report.config, plans: report.plans }, null, 2));
