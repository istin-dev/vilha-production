// Read-only verification of the published Demo. Never submits auth or property forms.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const base = 'https://vilha.in';
const output = 'docs/qa-demo';
mkdirSync(output, { recursive: true });
const html = await (await fetch(`${base}/demo`)).text();
const entry = html.match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
const local = readFileSync('apps/web/dist/index.html', 'utf8').match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1];
assert.equal(entry, local, 'Custom domain must serve the new build');
const images = readdirSync('apps/web/public/demo').filter(f => f.endsWith('.jpg'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
await Promise.all(images.map(async name => {
  const response = await fetch(`${base}/demo/${name}`);
  assert.equal(response.status, 200, name);
  assert.match(response.headers.get('content-type'), /^image\/jpeg/, name);
  assert.equal(digest(Buffer.from(await response.arrayBuffer())), digest(readFileSync(`apps/web/public/demo/${name}`)), name);
}));
const links = join(process.env.LOCALAPPDATA, 'ms-playwright', '.links');
const core = readdirSync(links).map(n => readFileSync(join(links, n), 'utf8').trim()).find(p => p.endsWith('playwright-core'));
const { chromium } = await import(pathToFileURL(join(core, 'index.mjs')).href);
const browser = await chromium.launch({ headless: true });
const checks = [];
try {
  for (const width of [375, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [], writes = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (request.url().includes('/v1/') && !['GET', 'OPTIONS'].includes(request.method())) writes.push(request.url()); });
    await page.goto(`${base}/demo`);
    await page.getByRole('heading', { name: 'What would you like to do?' }).waitFor();
    if (width === 375) await page.getByRole('button', { name: 'Open menu' }).click();
    const nav = page.getByRole('navigation', { name: width === 375 ? 'Mobile' : 'Main', exact: true });
    const labels = await nav.getByRole('link').allTextContents();
    assert.equal(labels[labels.indexOf('Plans') + 1], 'Demo');
    await nav.getByRole('link', { name: 'Demo', exact: true }).click();
    await page.screenshot({ path: `${output}/live-welcome-${width}.png`, fullPage: true });
    for (const id of ['buy-house', 'list-land']) {
      await page.goto(`${base}/demo?guide=${id}`);
      for (let step = 1; step <= 5; step++) {
        await page.getByRole('status').filter({ hasText: `Step ${step} of 5` }).waitFor();
        await page.locator('figure img').evaluate(img => img.decode());
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        if (step === 4) await page.screenshot({ path: `${output}/live-${id}-${width}.png`, fullPage: true });
        if (step < 5) await page.getByRole('link', { name: 'Next', exact: true }).click();
      }
      await page.getByRole('link', { name: 'Get Started', exact: true }).click();
      if (id === 'list-land') {
        await page.waitForURL('**/login');
        assert.equal(await page.evaluate(() => history.state.usr.from), '/list-property');
      } else await page.waitForURL('**/properties?purpose=SALE&type=House');
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(writes, []);
    checks.push(`PASS ${width}px: live navigation, buying/listing guides, screenshots, final search/sign-in redirects, no overflow, JavaScript errors or API mutations.`);
    console.log(checks.at(-1));
    await context.close();
  }
  writeFileSync(`${output}/live.json`, JSON.stringify({ site: `${base}/demo`, entry, screenshots: images.length, screenshotsMatchBuild: true, checks }, null, 2) + '\n');
} finally {
  await browser.close();
}
