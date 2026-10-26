// Read-only review of the deployed public site. Never creates accounts, orders or messages.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const links = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', '.links');
const core = readdirSync(links).map((name) => readFileSync(join(links, name), 'utf8').trim()).find((path) => path.endsWith('playwright-core'));
if (!core) throw new Error('An existing Playwright installation is required.');
const { chromium } = await import(pathToFileURL(join(core, 'index.mjs')).href);
const base = process.env.VILHA_QA_URL || 'https://vilha.in';
const api = 'https://vilha-api-production.vilha-in-official.workers.dev';
const output = resolve('docs/qa-payment-onboarding');
mkdirSync(output, { recursive: true });
const results = [];
const browser = await chromium.launch({ headless: true });
try {
  const routes = { about: 'About Vilha', privacy: 'Privacy policy', terms: 'Terms & conditions', refund: 'Refund & cancellation policy', delivery: 'Service delivery policy', contact: 'How can we help?' };
  for (const [route, title] of Object.entries(routes)) {
    const response = await fetch(`${base}/${route}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert(html.includes(route === 'contact' ? 'Contact us' : title.replaceAll('&', '&amp;')), `${route}: missing static content`);
    assert(html.includes('vilha.in.official@gmail.com'), `${route}: missing contact`);
    assert(!html.includes('Client to add') && !html.includes('pre-launch draft'), `${route}: unfinished copy`);
  }
  results.push('PASS: all six public information pages return substantive HTML without JavaScript.');
  for (const viewport of [{ width: 375, height: 812 }, { width: 1440, height: 900 }]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    const errors = [];
    const checkoutRequests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (/checkout\.razorpay\.com|\/v1\/payments\/order/.test(request.url())) checkoutRequests.push(request.url());
    });
    for (const [route, title] of Object.entries(routes)) {
      await page.goto(`${base}/${route}`, { waitUntil: 'domcontentloaded' });
      await page.locator('footer').waitFor();
      await page.getByRole('heading', { name: title, exact: true }).waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, `${route}: horizontal overflow at ${viewport.width}px`);
      const text = await page.locator('body').innerText();
      assert(!/Client to add|pre-launch draft|Payments are processed by Razorpay/.test(text));
      for (const destination of ['about', 'privacy', 'terms', 'refund', 'delivery', 'contact']) {
        assert(await page.locator(`footer a[href="/${destination}"]`).count(), `Missing footer link: ${destination}`);
      }
      if (route === 'refund' || route === 'contact') await page.screenshot({ path: join(output, `${route}-${viewport.width}.png`), fullPage: true });
    }
    await page.goto(`${base}/plans`);
    const buttons = page.getByRole('button', { name: 'Purchases currently unavailable', exact: true });
    await buttons.first().waitFor();
    assert(await buttons.count() > 0);
    for (const button of await buttons.all()) assert(await button.isDisabled());
    await page.getByText('No payment is being collected.', { exact: false }).waitFor();
    await page.screenshot({ path: join(output, `plans-${viewport.width}.png`), fullPage: true });
    const properties = await (await fetch(`${api}/v1/properties?limit=1`)).json();
    const sample = properties.data.items.find((property) => property.id.startsWith('sample-'));
    if (sample) {
      await page.goto(`${base}/properties/${sample.slug}`);
      await page.getByText('Sample listing', { exact: true }).waitFor();
      assert.equal(await page.locator('a[href^="tel:"], a[href^="https://wa.me/"]').filter({ hasText: /Call|WhatsApp/ }).count(), 0);
      assert(await page.getByRole('button', { name: 'Send enquiry', exact: true }).isEnabled());
    }
    assert.deepEqual(checkoutRequests, [], 'A closed checkout was requested');
    assert.deepEqual(errors, [], 'Browser exceptions');
    results.push(`PASS: ${viewport.width}px public routes, footer links, layout, disabled checkout, sample contact restrictions and browser exceptions.`);
    await context.close();
  }
  const config = await (await fetch(`${api}/v1/config`)).json();
  assert.equal(config.data.paymentsEnabled, false);
  results.push('PASS: production API reports paymentsEnabled=false.');
  writeFileSync(join(output, 'report.txt'), `${new Date().toISOString()}\n${base}\n${results.join('\n')}\n`);
  console.log(results.join('\n'));
} finally {
  await browser.close();
}
