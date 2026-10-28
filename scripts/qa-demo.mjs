// Demo browser checks. All API reads use local fixtures; no accounts or property writes.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const links = join(process.env.LOCALAPPDATA, 'ms-playwright', '.links');
const core = readdirSync(links).map(n => readFileSync(join(links, n), 'utf8').trim()).find(p => p.endsWith('playwright-core'));
const { chromium } = await import(pathToFileURL(join(core, 'index.mjs')).href);
const base = process.env.VILHA_QA_URL || 'http://127.0.0.1:5173';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('QA requires a local server.');
const output = 'docs/qa-demo';
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const results = [];
const authOnly = process.env.VILHA_QA_AUTH_ONLY === '1';
const paths = [
  ['buy-house', 'Buy a House', '/properties?purpose=SALE&type=House'],
  ['rent-house', 'Rent a House', '/properties?purpose=RENT&type=House'],
  ['buy-land', 'Buy a Land', '/properties?purpose=SALE&type=Plot'],
  ['list-sale', 'House for sale', '/list-property'],
  ['list-rent', 'House for rent', '/list-property'],
  ['list-land', 'Land', '/list-property'],
];
try {
  for (const width of authOnly ? [1024, 1440] : [375, 768, 1024, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [], writes = [];
    let signedIn = false;
    page.on('pageerror', e => errors.push(e.message));
    await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
    await page.route('**/v1/**', async route => {
      if (new URL(route.request().url()).hostname.endsWith('googleapis.com')) return route.fallback();
      if (route.request().method() !== 'GET') writes.push(route.request().url());
      const path = new URL(route.request().url()).pathname;
      const data = path === '/v1/config' ? { district: 'Villupuram', freeProperties: 5, maxPropertyImages: 10, paymentsEnabled: false } : path === '/v1/me' && signedIn ? { uid: 'demo', name: 'Alexandersonlongname Example', email: 'demo@example.com', role: 'OWNER' } : path === '/v1/me/access' ? { availableCredits: 2, packages: [], creditModel: 'PROPERTY_CREDITS' } : path === '/v1/properties' ? { items: [], total: 0, page: 1, limit: 12 } : path === '/v1/localities' ? { localities: [] } : [];
      await route.fulfill({ json: { data } });
    });
    const layout = async () => {
      assert.ok(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.getElementById('main').scrollWidth) <= innerWidth + 1), `${width}: horizontal overflow`);
      if (width >= 1024) {
        const nav = await page.getByRole('navigation', { name: 'Main', exact: true }).boundingBox();
        const actions = await page.locator('header a[href="/list-property"]').boundingBox();
        const brand = await page.locator('header a[aria-label="Vilha home"]').boundingBox();
        assert.ok(brand.x + brand.width <= nav.x, `${width}: navigation overlaps brand`);
        assert.ok(nav.x + nav.width <= actions.x, `${width}: navigation overlaps actions`);
        assert.ok(nav.height <= 52, `${width}: navigation labels wrap`);
      }
    };
    if (!authOnly) {
    await page.goto(`${base}/`);
    if (width < 1024) await page.getByRole('button', { name: 'Open menu' }).click();
    const nav = page.getByRole('navigation', { name: width < 1024 ? 'Mobile' : 'Main', exact: true });
    const navLabels = await nav.getByRole('link').allTextContents();
    assert.equal(navLabels[navLabels.indexOf('Plans') + 1], 'Demo');
    await nav.getByRole('link', { name: 'Demo', exact: true }).click();
    await page.getByRole('heading', { name: 'What would you like to do?' }).waitFor();
    if (width < 1024) assert.equal(await page.locator('#mobile-nav').count(), 0);
    await layout();
    await page.screenshot({ path: `${output}/welcome-${width}.png`, fullPage: true });
    for (const [id, label, destination] of paths) {
      await page.goto(`${base}/demo`);
      if (id.startsWith('list-')) {
        await page.getByRole('link', { name: /List a Property Show/ }).click();
        await page.getByRole('heading', { name: 'What would you like to list?' }).waitFor();
        await layout();
      }
      await page.locator(`a[href="/demo?guide=${id}"]`).click();
      for (let step = 1; step <= 5; step++) {
        await page.getByRole('status').filter({ hasText: `Step ${step} of 5` }).waitFor();
        await page.locator('figure img').evaluate(async img => { await img.decode(); });
        assert.ok(await page.locator('figure img').evaluate(img => img.naturalWidth > 100), `${id} step ${step}: missing screenshot`);
        assert.equal(await page.locator('[aria-current="step"]').count(), 1);
        await layout();
        if (step === 1) assert.equal(await page.getByRole('button', { name: 'Previous', exact: true }).isDisabled(), true);
        if (step === 2) {
          await page.getByRole('link', { name: 'Previous', exact: true }).click();
          await page.getByRole('status').filter({ hasText: 'Step 1 of 5' }).waitFor();
          await page.getByRole('link', { name: 'Next', exact: true }).click();
        }
        if (id === 'buy-house' && step === 2) {
          await page.getByRole('button', { name: /Enlarge screenshot/ }).click();
          await page.getByRole('dialog').waitFor();
          assert.equal(await page.getByRole('dialog').locator('img').getAttribute('src'), '/demo/buy-house-open.jpg');
          await page.keyboard.press('Escape');
          assert.equal(await page.getByRole('dialog').count(), 0);
          assert.ok(await page.getByRole('button', { name: /Enlarge screenshot/ }).evaluate(el => el === document.activeElement));
        }
        if (id === 'buy-house' && step === 4) await page.screenshot({ path: `${output}/guide-${width}.png`, fullPage: true });
        if (step < 5) await page.getByRole('link', { name: 'Next', exact: true }).click();
      }
      const start = page.getByRole('link', { name: 'Get Started', exact: true });
      assert.equal(await start.getAttribute('href'), destination);
      await start.click();
      if (id.startsWith('list-')) {
        await page.waitForURL('**/login');
        assert.equal(await page.evaluate(() => history.state.usr.from), '/list-property');
      } else {
        await page.waitForURL(`${base}${destination}`);
        await page.getByRole('heading', { level: 1 }).waitFor();
      }
      console.log(`Checked ${width}px ${id}`);
    }
    // Reload/deep link, invalid input and progress shortcuts.
    await page.goto(`${base}/demo?guide=list-land&step=3`);
    await page.getByRole('heading', { name: 'Tell people about your property' }).waitFor();
    await page.reload();
    await page.getByRole('status').filter({ hasText: 'Step 3 of 5' }).waitFor();
    await page.getByRole('link', { name: 'Step 5: Check everything and submit for review' }).click();
    await page.getByRole('link', { name: 'Get Started', exact: true }).waitFor();
    await page.getByRole('link', { name: 'Change property type' }).click();
    await page.getByRole('heading', { name: 'What would you like to list?' }).waitFor();
    for (const query of ['guide=unknown', 'guide=__proto__', 'guide=constructor']) {
      await page.goto(`${base}/demo?${query}`);
      await page.getByRole('heading', { name: 'What would you like to do?' }).waitFor();
    }
    for (const [value, expected] of [['-2', 1], ['abc', 1], ['999', 5]]) {
      await page.goto(`${base}/demo?guide=buy-house&step=${value}`);
      await page.getByRole('status').filter({ hasText: `Step ${expected} of 5` }).waitFor();
    }
    }
    if (width >= 1024) {
      signedIn = true;
      await page.route('**/identitytoolkit.googleapis.com/**', async route => {
        const time = Math.floor(Date.now() / 1000);
        const claims = { iss: 'https://securetoken.google.com/vilha-b84ba', aud: 'vilha-b84ba', sub: 'demo', user_id: 'demo', email: 'demo@example.com', iat: time, exp: time + 3600, auth_time: time, firebase: { sign_in_provider: 'password' } };
        const token = `${Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.fixture`;
        await route.fulfill({ json: route.request().url().includes('accounts:lookup') ? { users: [{ localId: 'demo', email: 'demo@example.com', displayName: 'Alexandersonlongname Example', emailVerified: true, providerUserInfo: [], validSince: '1' }] } : { localId: 'demo', email: 'demo@example.com', idToken: token, refreshToken: 'fixture', expiresIn: '3600', registered: true } });
      });
      await page.goto(`${base}/login`);
      await page.getByLabel('Email address').fill('demo@example.com');
      await page.getByLabel('Password', { exact: true }).fill('Demo-fixture-924!');
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.waitForURL('**/dashboard');
      await page.goto(`${base}/demo`);
      await page.getByRole('heading', { name: 'What would you like to do?' }).waitFor();
      await layout();
      await page.locator('header').screenshot({ path: `${output}/signed-in-header-${width}.png` });
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(writes, []);
    results.push(authOnly ? `PASS ${width}px: signed-in navigation with a long account name; no overlapping controls, wrapped links or errors.` : `PASS ${width}px: navigation, 6 guides / 30 screens, screenshots, previous/next, zoom, progress, deep links, invalid inputs, final search and sign-in redirects; no errors or API writes.`);
    console.log(results.at(-1));
    await context.close();
  }
  writeFileSync(`${output}/${authOnly ? 'results-auth' : 'results'}.txt`, `${results.join('\n')}\n`);
} finally {
  await browser.close();
}
