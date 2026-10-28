// Capture the real local Vilha components with isolated example data.
// Run the web dev server first, then: node scripts/capture-demo.mjs
// Browser interception prevents account creation, uploads, purchases or production writes.
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const links = join(process.env.LOCALAPPDATA, 'ms-playwright', '.links');
const core = readdirSync(links).map(n => readFileSync(join(links, n), 'utf8').trim()).find(p => p.endsWith('playwright-core'));
const { chromium } = await import(pathToFileURL(join(core, 'index.mjs')).href);
const base = process.env.VILHA_QA_URL || 'http://127.0.0.1:5173';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('Capture requires a local web server.');
const output = 'apps/web/public/demo';
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.setDefaultTimeout(15000);
let mode = 'buy-house', unlocked = false;
const listing = () => ({ id: 'sample-demo', slug: 'sample-demo', title: mode === 'buy-land' ? 'Example land listing' : 'Example house listing', locality: 'Villupuram', district: 'Villupuram', purpose: mode === 'rent-house' ? 'RENT' : 'SALE', propertyType: mode === 'buy-land' ? 'Plot' : 'House', priceMinor: mode === 'rent-house' ? 1500000 : 450000000, areaSqft: 1200, bedrooms: mode === 'buy-land' ? null : 2, bathrooms: 2, imageUrls: [], photos: [], isFree: false, creditCost: 1, unlocked, descriptionLocked: !unlocked, description: unlocked ? 'Example listing for the Vilha visual guide. This is not a property offer.' : '', ...(unlocked ? { ownerName: 'Example owner' } : {}), createdAt: new Date().toISOString() });
await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
await page.route('**/identitytoolkit.googleapis.com/**', async route => {
  const time = Math.floor(Date.now() / 1000);
  const claims = { iss: 'https://securetoken.google.com/vilha-b84ba', aud: 'vilha-b84ba', sub: 'demo', user_id: 'demo', email: 'demo@example.com', iat: time, exp: time + 3600, auth_time: time, firebase: { sign_in_provider: 'password' } };
  const token = `${Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.fixture`;
  await route.fulfill({ json: route.request().url().includes('accounts:lookup') ? { users: [{ localId: 'demo', email: 'demo@example.com', displayName: 'Demo user', emailVerified: true, providerUserInfo: [], validSince: '1' }] } : { localId: 'demo', email: 'demo@example.com', idToken: token, refreshToken: 'fixture', expiresIn: '3600', registered: true } });
});
await page.route('**/v1/**', async route => {
  if (new URL(route.request().url()).hostname.endsWith('googleapis.com')) return route.fallback();
  const path = new URL(route.request().url()).pathname;
  let data = [];
  if (route.request().method() !== 'GET') throw new Error(`Unexpected mutation: ${path}`);
  if (path === '/v1/config') data = { district: 'Villupuram', freeProperties: 5, maxPropertyImages: 10, maxUploadBytes: 1400000, paymentsEnabled: false, publicCoverPhoto: true };
  else if (path === '/v1/me') data = { uid: 'demo', name: 'Demo user', email: 'demo@example.com', phone: '', role: 'OWNER' };
  else if (path === '/v1/me/access') data = { creditModel: 'PROPERTY_CREDITS', availableCredits: 2, packages: [], unlockedProperties: unlocked ? 1 : 0 };
  else if (path === '/v1/localities') data = { localities: [{ locality: 'Villupuram' }] };
  else if (path === '/v1/properties') data = { items: [listing()], total: 1, page: 1, limit: 12, district: 'Villupuram' };
  else if (path === '/v1/properties/sample-demo') data = listing();
  await route.fulfill({ json: { data } });
});

async function capture(name, target, region = target) {
  await page.addStyleTag({ content: '#contact-owner { position: static !important; }' });
  await target.scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelectorAll('[data-demo-highlight]').forEach(e => e.remove()));
  // The highlight is added only to the screenshot; production components stay unchanged.
  const box = await target.boundingBox();
  const bounds = await region.boundingBox();
  if (!box || !bounds) throw new Error(`Missing screenshot region: ${name}`);
  await page.evaluate(({ box }) => {
    const marker = document.createElement('div');
    marker.dataset.demoHighlight = '';
    Object.assign(marker.style, { position: 'absolute', left: `${box.x + scrollX - 4}px`, top: `${box.y + scrollY - 4}px`, width: `${box.width + 8}px`, height: `${box.height + 8}px`, border: '4px solid #0a6e63', borderRadius: '14px', boxShadow: '0 0 0 3px white', pointerEvents: 'none', zIndex: '9999' });
    document.body.append(marker);
  }, { box });
  const x = Math.max(0, bounds.x - 16);
  const top = Math.max(bounds.y - 16, box.y + box.height + 16 - 760);
  const y = Math.max(0, top + await page.evaluate(() => scrollY));
  await page.screenshot({ path: `${output}/${name}.jpg`, type: 'jpeg', quality: 88, fullPage: true, clip: { x, y, width: Math.min(1100 - x, bounds.width + 32), height: Math.min(bounds.height + 32, 760) }, animations: 'disabled' });
  await page.evaluate(() => document.querySelectorAll('[data-demo-highlight]').forEach(e => e.remove()));
  console.log(`Captured ${name}`);
}

try {
  await page.goto(`${base}/login`);
  await capture('sign-in', page.getByRole('button', { name: 'Sign in', exact: true }), page.locator('form'));
  for (mode of ['buy-house', 'rent-house', 'buy-land']) {
    const query = mode === 'rent-house' ? 'purpose=RENT&type=House' : `purpose=SALE&type=${mode === 'buy-land' ? 'Plot' : 'House'}`;
    await page.goto(`${base}/properties?${query}`);
    await page.locator('article.property-card').waitFor();
    await capture(`${mode}-filters`, page.getByRole('radio', { name: mode === 'rent-house' ? 'Houses for rent' : mode === 'buy-land' ? 'Land for sale' : 'Houses for sale', exact: true }), page.locator('aside[aria-label="Filters"]'));
    await capture(`${mode}-open`, page.locator('article.property-card a').first(), page.locator('article.property-card'));
  }
  mode = 'buy-house';
  await page.goto(`${base}/login`);
  await page.getByLabel('Email address').fill('demo@example.com');
  await page.getByLabel('Password', { exact: true }).fill('Demo-fixture-924!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/dashboard/);
  await page.goto(`${base}/properties/sample-demo`);
  await capture('unlock', page.locator('#unlock-property'), page.locator('#contact-owner'));
  unlocked = true;
  await page.reload();
  await page.getByLabel('Message the owner').fill('Hello, I would like to arrange a visit.');
  await capture('contact', page.getByRole('button', { name: 'Send enquiry', exact: true }), page.locator('#contact-owner'));
  for (const kind of ['sale', 'rent', 'land']) {
    await page.evaluate(({ kind }) => {
      localStorage.setItem('vilha-draft-demo-new', JSON.stringify({ form: { title: `Example ${kind === 'land' ? 'land' : 'house'} listing`, propertyType: kind === 'land' ? 'Plot' : 'House', purpose: kind === 'rent' ? 'RENT' : 'SALE', locality: 'Villupuram', priceRupees: kind === 'rent' ? '15000' : '4500000', areaValue: '1200', areaUnit: 'sqft', address: 'Example private address', description: 'Example listing for this guide. Replace with your own property details.', landType: 'RESIDENTIAL', roadAccess: 'PUBLIC_ROAD' } }));
    }, { kind });
    await page.goto(`${base}/list-property`);
    const panel = page.locator('section.panel');
    await page.getByRole('heading', { name: 'What kind of property is it?' }).waitFor();
    await capture(`list-${kind}-basics`, kind === 'land' ? page.getByRole('button', { name: /Land Residential plot/ }) : page.getByRole('button', { name: kind === 'rent' ? /Rent out Find a tenant/ : /Sell Find a buyer/ }), panel);
    await page.getByRole('button', { name: /^2 Details$/ }).click();
    await capture(`list-${kind}-details`, page.getByLabel('Listing title *', { exact: true }), panel);
    await page.getByRole('button', { name: /^3 Photos$/ }).click();
    await capture(`list-${kind}-photos`, panel.locator('label').filter({ hasText: kind === 'land' ? 'Land photos' : 'Exterior' }).first(), panel);
    await page.getByRole('button', { name: /^4 Review$/ }).click();
    await panel.locator('input[type="checkbox"]').check();
    await capture(`list-${kind}-review`, page.getByRole('button', { name: 'Submit for review', exact: true }), panel);
  }
} finally {
  await browser.close();
}
