// Browser QA for the Vilha web app.
//  - Public pages run against the REAL local Worker (wrangler dev --local) seeded by scripts/qa-seed-local.mjs.
//  - Signed-in pages use a mocked Firebase sign-in and fixture responses for authenticated endpoints only,
//    because the local Worker (correctly) rejects tokens that Google did not sign.
// Nothing here touches staging or production. Screenshots are written to docs/qa.
// Usage: VILHA_QA_URL=http://127.0.0.1:5173 node scripts/qa-browser.mjs
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const links = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', '.links');
const core = readdirSync(links).map((name) => readFileSync(join(links, name), 'utf8').trim()).find((path) => path.endsWith('playwright-core'));
if (!core) throw new Error('An existing Playwright installation is required.');
const { chromium } = await import(pathToFileURL(join(core, 'index.mjs')).href);

const base = process.env.VILHA_QA_URL || 'http://127.0.0.1:5173';
const output = resolve('docs/qa');
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

const viewports = [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 },
];
const results = [];
const problems = [];
const browser = await chromium.launch({ headless: true });

function check(name, fn) {
  return fn().then(() => results.push(`PASS ${name}`)).catch((error) => {
    problems.push(`FAIL ${name}: ${String(error.stack || error.message).replace(/\s+/g, ' ').slice(0, 500)}`);
  });
}

async function newPage(viewport, { signedIn = false, role = 'OWNER' } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  page.errors = [];
  page.calls = [];
  page.on('pageerror', (error) => page.errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/favicon|ERR_INTERNET_DISCONNECTED|fonts\.g|status of (404|429)/i.test(message.text())) page.errors.push(message.text().slice(0, 200));
  });
  await page.route('https://fonts.googleapis.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  if (signedIn) await mockSignedIn(page, role);
  return page;
}

async function noHorizontalOverflow(page) {
  // body has overflow-x: hidden, so measure both the document and the body content width.
  const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth, document.getElementById('main')?.scrollWidth ?? 0) - window.innerWidth);
  assert.ok(overflow <= 1, `page is ${overflow}px wider than the viewport`);
}

async function shot(page, name) {
  await page.screenshot({ path: join(output, `${name}.png`), fullPage: true });
}


/* ---------------- Public pages against the real local API ---------------- */

for (const viewport of viewports) {
  const page = await newPage(viewport);
  const tag = viewport.name;

  await check(`[${tag}] home renders the logo, guided search, free and latest listings`, async () => {
    await page.goto(base);
    await page.getByRole('heading', { level: 1, name: /straight from the owner/ }).waitFor();
    await page.locator('header img[src="/logo-mark.png"]').waitFor();
    assert.ok(await page.locator('header img[src="/logo-mark.png"]').evaluate((img) => img.naturalWidth > 0), 'logo image did not load');
    await page.getByRole('heading', { name: /free to view/ }).waitFor();
    await page.locator('article.property-card').first().waitFor();
    await noHorizontalOverflow(page);
    await shot(page, `home-${tag}`);
  });

  await check(`[${tag}] guided search: rent a house with a budget`, async () => {
    await page.getByRole('radio', { name: /Rent a house/ }).click();
    await page.getByLabel(/Monthly rent up to/).selectOption('20000');
    await page.getByRole('button', { name: 'Show houses for rent' }).click();
    await page.waitForURL(/purpose=RENT&type=House&maxPrice=20000/);
    await page.getByRole('heading', { level: 1, name: /Houses for rent/ }).waitFor();
    await page.getByText(/propert(y|ies) found/).waitFor();
  });

  await check(`[${tag}] search paginates, filters by land and free-to-view, and clears`, async () => {
    await page.goto(`${base}/properties`);
    await page.getByText(/15\s+properties found/).waitFor();
    assert.equal(await page.locator('article.property-card').count(), 12);
    await page.getByRole('navigation', { name: 'Pagination' }).getByRole('button', { name: '2' }).click();
    await page.waitForURL(/page=2/);
    await page.waitForFunction(() => document.querySelectorAll('article.property-card').length === 3);
    await page.getByRole('group', { name: 'Quick categories' }).getByRole('button', { name: 'Land for sale' }).click();
    await page.waitForURL(/purpose=SALE&type=Plot|type=Plot&purpose=SALE/);
    await page.getByRole('heading', { level: 1, name: /Land for sale/ }).waitFor();
    await page.getByRole('button', { name: /Remove filter Land for sale/ }).click();
    await page.getByText(/15\s+properties found/).waitFor();
    await page.getByRole('group', { name: 'Quick categories' }).getByRole('button', { name: 'Free to view' }).click();
    await page.getByText(/^5\s+properties found/).waitFor();
    assert.equal(await page.locator('article.property-card .badge', { hasText: 'Free to view' }).count(), 5);
    await noHorizontalOverflow(page);
    if (viewport.width < 1024) {
      await page.getByRole('button', { name: /Filters/ }).click();
      await page.getByRole('dialog', { name: 'Filters' }).waitFor();
      await shot(page, `search-filters-${tag}`);
      await page.getByRole('button', { name: /Show .* results/ }).click();
      await page.getByRole('dialog', { name: 'Filters' }).waitFor({ state: 'hidden' });
    }
    await shot(page, `search-${tag}`);
  });

  await check(`[${tag}] free property asks visitors to sign in; other properties ask for a plan`, async () => {
    await page.goto(`${base}/properties?free=true`);
    await page.locator('article.property-card a').first().click();
    await page.waitForURL(/\/properties\/qa-property-/);
    await page.getByText('This property is free to view').first().waitFor();
    await noHorizontalOverflow(page);
    await shot(page, `property-free-${tag}`);
    await page.goto(`${base}/properties/qa-property-15`);
    await page.getByText('Owner contact needs a plan').first().waitFor();
    await page.getByRole('link', { name: 'See plans' }).first().click();
    await page.waitForURL(/\/plans$/);
  });

  await check(`[${tag}] property page: house facing/open sides show "Not Specified"; hidden for land`, async () => {
    await page.goto(`${base}/properties/qa-property-14`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    for (const label of ['House facing', 'Open sides', 'Open positions']) {
      const fact = page.locator('dl > div', { has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) });
      assert.equal(await fact.locator('dd').innerText(), 'Not Specified', `${label} should read Not Specified`);
    }
    await page.goto(`${base}/properties/qa-property-15`);
    await page.getByRole('heading', { level: 1 }).waitFor();
    assert.equal(await page.locator('dt', { hasText: 'House facing' }).count(), 0);
  });

  await check(`[${tag}] property page: rental terms, amenities and nearby places; "Not Specified" when blank`, async () => {
    await page.goto(`${base}/properties/qa-property-12`);
    await page.getByRole('heading', { name: 'Rental terms' }).waitFor();
    const fact = (label) => page.locator('dl > div', { has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd').first().innerText();
    assert.equal(await fact('Security deposit'), '₹54,000');
    assert.equal(await fact('Preferred tenant'), 'Family');
    assert.equal(await fact('Pets'), 'Allowed');
    assert.equal(await fact('Available'), 'Ready to move in');
    assert.equal(await fact('Floor'), '1st floor');
    assert.equal(await fact('Parking'), 'Car and bike');
    assert.equal(await fact('Property age'), '1 to 5 years');
    await page.getByRole('listitem').filter({ hasText: 'CCTV: available' }).waitFor();
    await page.getByRole('listitem').filter({ hasText: 'Lift: not available' }).waitFor();
    await page.getByRole('listitem').filter({ hasText: 'Bus stop' }).filter({ hasText: '300 m' }).waitFor();
    await noHorizontalOverflow(page);
    await shot(page, `property-extras-${tag}`);
    await page.goto(`${base}/properties/qa-property-14`);
    await page.getByRole('heading', { name: 'Amenities' }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Rental terms' }).count(), 0, 'no rental terms for a house for sale');
    await page.getByText('The owner has not listed amenities yet.').waitFor();
    await page.getByText('The owner has not added nearby places yet.').waitFor();
    await page.goto(`${base}/properties/qa-property-15`);
    await page.getByRole('heading', { name: 'Nearby places' }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Amenities' }).count(), 0, 'no amenities for land');
  });

  await check(`[${tag}] rent filters: family, pets and deposit narrow the results`, async () => {
    await page.goto(`${base}/properties?purpose=RENT&type=House&tenant=FAMILY&pets=true&maxDeposit=100000`);
    await page.locator('a[href="/properties/qa-property-12"]').first().waitFor();
    assert.equal(await page.locator('a[href="/properties/qa-property-6"]').count(), 0);
    await page.getByRole('button', { name: 'Remove filter Pets allowed' }).waitFor();
    await page.getByRole('button', { name: 'Remove filter Family' }).waitFor();
    await page.goto(`${base}/properties?type=Plot&tenant=FAMILY&amenities=LIFT`);
    await page.locator('article.property-card').first().waitFor();
    await page.waitForFunction(() => !location.search.includes('tenant=') && !location.search.includes('amenities='));
    assert.equal(await page.getByRole('button', { name: /Remove filter (Family|Lift)/ }).count(), 0, 'house filters do not apply to land');
  });

  await check(`[${tag}] filters scroll on their own; scrolling over them never moves the results`, async () => {
    await page.goto(`${base}/properties?purpose=RENT&type=House`);
    await page.locator('article.property-card').first().waitFor();
    if (viewport.width >= 1024) {
      const panel = page.locator('aside[aria-label="Filters"] > div');
      const box = await panel.boundingBox();
      assert.ok(box.y + box.height <= viewport.height + 1, `filter column ends at ${Math.round(box.y + box.height)}, below the ${viewport.height}px screen`);
      await page.mouse.move(box.x + box.width / 2, box.y + 60);
      const before = await page.evaluate(() => window.scrollY);
      for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 400);
      await page.waitForFunction(() => { const el = document.querySelector('aside[aria-label="Filters"] > div'); return el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1; });
      assert.equal(await page.evaluate(() => window.scrollY), before, 'the results moved while scrolling the filters');
      const last = await page.getByText('Free to view only').boundingBox();
      assert.ok(last.y >= box.y && last.y + last.height <= box.y + box.height + 1, 'the last filter is visible at the end');
      await shot(page, `filters-scrolled-${tag}`);
    } else {
      await page.getByRole('button', { name: /^Filters/ }).click();
      const drawer = page.locator('dialog .overflow-y-auto');
      const box = await drawer.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const before = await page.evaluate(() => window.scrollY);
      for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 400);
      await page.waitForFunction(() => { const el = document.querySelector('dialog .overflow-y-auto'); return el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1; });
      assert.equal(await page.evaluate(() => window.scrollY), before, 'the results moved while scrolling the filter drawer');
      await page.getByRole('button', { name: /^Show \d* ?results/ }).click();
    }
  });

  await check(`[${tag}] wishlist heart asks visitors to sign in`, async () => {
    await page.goto(`${base}/properties`);
    await page.locator('article.property-card').first().getByRole('button', { name: /^Save .* to wishlist$/ }).click();
    await page.waitForURL(/\/login$/);
  });

  await check(`[${tag}] compare: add while browsing, limit of 4, side-by-side table, remove and clear`, async () => {
    await page.goto(`${base}/properties?purpose=RENT&type=House`);
    const cards = page.locator('article.property-card');
    await cards.first().waitFor();
    await cards.nth(0).getByRole('button', { name: 'Add to compare' }).click();
    await page.getByRole('region', { name: 'Compare list' }).getByText('Add 1 more').waitFor();
    await page.goto(`${base}/properties`);
    for (let i = 0; i < 4; i++) {
      const button = cards.nth(i).getByRole('button', { name: /compare/ });
      if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
      if ((await page.getByRole('region', { name: 'Compare list' }).innerText()).includes('(4/4)')) break;
    }
    await page.getByRole('region', { name: 'Compare list' }).getByText('(4/4)').waitFor();
    const fifth = page.getByRole('button', { name: 'Add to compare', exact: true }).first();
    await fifth.click();
    await page.getByRole('status').filter({ hasText: 'You can compare up to 4 properties' }).waitFor();
    assert.equal(await fifth.getAttribute('aria-pressed'), 'false');
    await noHorizontalOverflow(page);
    await page.getByRole('link', { name: 'Compare now' }).click();
    await page.waitForURL(/\/compare$/);
    const table = page.locator('table');
    await table.getByRole('rowheader', { name: 'Nearest transport' }).waitFor();
    assert.equal(await table.locator('thead th[scope="col"]').count(), 5, 'label column + 4 properties');
    await table.getByRole('rowheader', { name: 'Price' }).waitFor();
    await noHorizontalOverflow(page);
    await shot(page, `compare-${tag}`);
    await table.getByRole('button', { name: /^Remove .* from compare$/ }).first().click();
    await page.waitForFunction(() => document.querySelectorAll('table thead th[scope="col"]').length === 4);
    assert.equal(await page.getByRole('region', { name: 'Compare list' }).count(), 0, 'no compare bar on the compare page');
    await page.getByRole('button', { name: 'Clear all' }).click();
    await page.getByRole('heading', { name: 'Nothing to compare yet' }).waitFor();
    await page.goto(`${base}/properties/qa-property-12`);
    await page.getByRole('button', { name: 'Add to compare' }).first().click();
    await page.getByRole('button', { name: 'Added to compare' }).first().waitFor();
    await page.getByRole('region', { name: 'Compare list' }).getByText('(1/4)').waitFor();
    await page.getByRole('region', { name: 'Compare list' }).getByRole('button', { name: /^Remove .* from compare$/ }).click();
    assert.equal(await page.getByRole('region', { name: 'Compare list' }).count(), 0);
  });

  await check(`[${tag}] unknown property and page show friendly errors`, async () => {
    await page.goto(`${base}/properties/not-a-real-listing`);
    await page.getByRole('heading', { name: 'This property is no longer available' }).waitFor();
    await page.goto(`${base}/this-page-does-not-exist`);
    await page.getByRole('heading', { name: 'This page doesn’t exist' }).waitFor();
    await page.goto(`${base}/premium`);
    await page.waitForURL(/\/plans$/);
  });

  await check(`[${tag}] plans, legal and auth pages render without overflow`, async () => {
    for (const path of ['/plans', '/privacy', '/terms', '/refund', '/login', '/register', '/reset-password']) {
      await page.goto(`${base}${path}`);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await noHorizontalOverflow(page);
    }
    await page.goto(`${base}/plans`);
    await page.getByRole('heading', { name: 'Free Explorer' }).waitFor();
    await shot(page, `plans-${tag}`);
  });

  await check(`[${tag}] contact form stores a message through the real API`, async () => {
    await page.goto(`${base}/contact`);
    await page.getByLabel('Your name *').fill('QA Visitor');
    await page.getByLabel('Email *').fill('qa-visitor@example.com');
    await page.getByLabel('Message *').fill(`Local QA message from the ${tag} layout check.`);
    const whatsapp = page.getByRole('link', { name: 'Chat on WhatsApp' });
    assert.match(await whatsapp.getAttribute('href'), /^https:\/\/wa\.me\/917338940703\?text=Hi%20Vilha/);
    assert.equal(await whatsapp.getAttribute('target'), '_blank');
    await page.getByRole('button', { name: 'Send message' }).click();
    // The contact endpoint allows 5 messages per hour per connection; repeated QA runs may hit that limit.
    await page.getByRole('heading', { name: 'Message sent' }).or(page.getByText('Too many messages from this connection')).waitFor();
  });

  if (viewport.width < 1024) {
    await check(`[${tag}] menu opens and uses plain-language links`, async () => {
      await page.goto(base);
      await page.getByRole('button', { name: 'Open menu' }).click();
      await page.locator('#mobile-nav').getByRole('link', { name: 'Rent a house', exact: true }).click();
      await page.waitForURL(/purpose=RENT&type=House/);
      await page.locator('#mobile-nav').waitFor({ state: 'detached' });
    });
  } else {
    await check(`[${tag}] header uses plain-language links`, async () => {
      await page.goto(base);
      const nav = page.getByRole('navigation', { name: 'Main' });
      for (const label of ['Buy a house', 'Rent a house', 'Buy land', 'Plans']) await nav.getByRole('link', { name: label, exact: true }).waitFor();
      await nav.getByRole('link', { name: 'Buy land', exact: true }).click();
      await page.waitForURL(/purpose=SALE&type=Plot/);
      await nav.locator('a[aria-current="page"]', { hasText: 'Buy land' }).waitFor();
    });
  }

  if (page.errors.length) problems.push(`Console errors [${tag}, public]: ${[...new Set(page.errors)].join(' | ')}`);
  await page.context().close();
}

/* ---------------- Signed-in pages with mocked Firebase + fixtures ---------------- */

async function mockSignedIn(page, role) {
  const uid = 'qa-user';
  const claims = () => {
    const now = Math.floor(Date.now() / 1000);
    return { iss: 'https://securetoken.google.com/vilha-b84ba', aud: 'vilha-b84ba', sub: uid, user_id: uid, email: 'qa@example.com', email_verified: true, iat: now, exp: now + 3600, auth_time: now, firebase: { sign_in_provider: 'password' } };
  };
  const token = () => `${Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url')}.${Buffer.from(JSON.stringify(claims())).toString('base64url')}.fixture`;
  await page.route('**/identitytoolkit.googleapis.com/**', async (route) => {
    if (route.request().url().includes('accounts:lookup')) {
      return route.fulfill({ json: { users: [{ localId: uid, email: 'qa@example.com', displayName: 'Sample Member', emailVerified: true, providerUserInfo: [], validSince: '1', createdAt: String(Date.now()), lastLoginAt: String(Date.now()) }] } });
    }
    return route.fulfill({ json: { kind: 'identitytoolkit#VerifyPasswordResponse', localId: uid, email: 'qa@example.com', displayName: 'Sample Member', idToken: token(), refreshToken: 'qa-refresh', expiresIn: '3600', registered: true } });
  });

  const listing = { id: 'listing-1', slug: 'qa-property-1', title: 'Garden-facing 2 BHK near Gingee Road', locality: 'Gingee Road', state: 'PENDING_REVIEW', purpose: 'SALE', property_type: 'House', price_minor: 45_00_000_00, area_sqft: 1600, bedrooms: 2, bathrooms: 2, furnishing: 'Semi-furnished', owner_name: 'QA Owner', owner_email: 'owner@example.com', owner_phone: '9994115566', private_address: 'QA private address', description: 'Fixture listing for interface testing.', photo_count: 0, free_preview: 0, rejection_reason: null, updated_at: new Date().toISOString(), created_at: new Date().toISOString(), images: [] };
  const authed = /^\/v1\/(me|favourites|workspace|owner|manage|admin|enquiries|payments\/(order|verify)|properties\/[^/]+\/(unlock|enquiries))/;
  await page.route(/localhost:8787\/v1\//, async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();
    if (!authed.test(path)) return route.fallback();
    page.calls.push(`${method} ${path}`);
    let data = { updated: true };
    if (path === '/v1/me') data = { uid, email: 'qa@example.com', name: 'Sample Member', phone: '9994115566', role, listingRestricted: false };
    else if (path === '/v1/me/access') data = { freeProperties: 5, hasUnlimitedAccess: false, expiresAt: null };
    else if (path === '/v1/favourites') data = [];
    else if (path === '/v1/me/subscriptions') data = [];
    else if (path === '/v1/workspace/enquiries') data = [{ id: 'enq-1', title: listing.title, slug: listing.slug, message: 'Is this still available? I would like to visit on Saturday.', status: 'OPEN', customer_name: 'Sample Buyer', owner_name: 'QA Owner', owner_uid: uid, customer_uid: 'buyer', created_at: new Date().toISOString() }];
    else if (path === '/v1/owner/properties' && method === 'GET') data = [listing, { ...listing, id: 'listing-2', state: 'REJECTED', rejection_reason: 'Please add a photo of the front of the house.' }, { ...listing, id: 'listing-3', state: 'APPROVED' }];
    else if (path.startsWith('/v1/workspace/listings/') && method === 'GET') data = role === 'ADMIN' ? listing : { ...listing, state: 'DRAFT' };
    else if (path === '/v1/manage/listings') data = [listing, { ...listing, id: 'listing-3', state: 'APPROVED', free_preview: 1, title: 'Residential plot near Tindivanam', property_type: 'Plot' }];
    else if (path === '/v1/manage/users') data = [{ firebase_uid: 'admin', display_name: 'Admin', email: 'admin@example.com', role: 'ADMIN', status: 'ACTIVE', listing_restricted: 0, listing_count: 0, created_at: new Date().toISOString() }, { firebase_uid: 'owner', display_name: 'QA Owner', email: 'owner@example.com', phone: '9994115566', role: 'OWNER', status: 'ACTIVE', listing_restricted: 0, listing_count: 2, created_at: new Date().toISOString() }];
    else if (path === '/v1/manage/plans' && method === 'GET') data = [{ id: 'free-explorer', name: 'Free Explorer', description: 'Free-to-view properties', price_minor: 0, duration_days: 36500, active: 1, access_mode: 'LIMITED_PROPERTIES', purchases: 0 }, { id: 'gold', name: 'Gold', description: 'Unlimited for 30 days', price_minor: 19900, duration_days: 30, active: 1, access_mode: 'UNLIMITED_PROPERTIES', purchases: 3 }, { id: 'owner-plus', name: 'Owner Plus', description: '10 extra listings', price_minor: 29900, duration_days: 90, active: 1, access_mode: 'LISTING_ALLOWANCE', listing_allowance: 10, purchases: 0 }];
    else if (path === '/v1/manage/payments') data = Array.from({ length: 18 }, (_, i) => ({ id: `p${i}`, email: `buyer${i}@example.com`, plan_name: 'Gold', amount_minor: 19900, status: i % 3 ? 'CAPTURED' : 'CREATED', razorpay_order_id: `order_${i}`, razorpay_payment_id: null, created_at: new Date().toISOString() }));
    else if (path === '/v1/manage/subscriptions' || path === '/v1/manage/activity' || path === '/v1/manage/messages') data = [];
    else if (path === '/v1/manage/settings') data = { district: 'Villupuram', owner_free_quota: 5, owner_listing_limit_enabled: false, customer_free_unlocks: 5, max_property_images: 10, public_cover_photo: true };
    return route.fulfill({ json: { data } });
  });
}

async function signIn(page) {
  await page.goto(`${base}/login`);
  await page.getByLabel('Email address').fill('qa@example.com');
  await page.getByLabel('Password', { exact: true }).fill('Fixture-password-924!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/dashboard/);
}

for (const viewport of [viewports[0], viewports[2]]) {
  const tag = viewport.name;
  const owner = await newPage(viewport, { signedIn: true, role: 'OWNER' });
  await check(`[${tag}] owner signs in and uses the dashboard`, async () => {
    await signIn(owner);
    await owner.getByRole('heading', { name: 'Hello, Sample' }).waitFor();
    await noHorizontalOverflow(owner);
    await shot(owner, `dashboard-owner-${tag}`);
    await owner.getByRole('navigation', { name: 'Your account' }).getByRole('button', { name: /My listings/ }).click();
    await owner.getByText('Reviewer note:').waitFor();
    await noHorizontalOverflow(owner);
    await owner.getByRole('navigation', { name: 'Your account' }).getByRole('button', { name: /My plan/ }).click();
    await owner.getByRole('link', { name: /Free-to-view properties/ }).waitFor();
    await owner.getByRole('navigation', { name: 'Your account' }).getByRole('button', { name: /Profile/ }).click();
    await owner.getByLabel('Full name').waitFor();
  });
  await check(`[${tag}] listing editor: house or land only, land sale-only, area units`, async () => {
    await owner.goto(`${base}/list-property`);
    await owner.getByRole('heading', { name: 'List your property' }).waitFor();
    await owner.getByText('Listing is free — add as many houses and plots as you like.').waitFor();
    const typeButtons = owner.locator('section.panel button[aria-pressed]');
    assert.ok(await owner.getByRole('button', { name: /^House/ }).isVisible());
    assert.equal(await owner.getByRole('button', { name: /Apartment|Commercial/ }).count(), 0);
    await owner.getByRole('button', { name: /^Land/ }).click();
    await owner.getByText('Land is listed for sale.').waitFor();
    assert.equal(await owner.getByRole('button', { name: /^Rent out/ }).count(), 0);
    assert.ok(await typeButtons.count() >= 2);
    await owner.getByRole('button', { name: /Continue/ }).click();
    await owner.getByLabel('Area', { exact: true }).fill('5');
    await owner.getByLabel('Area unit').selectOption('cents');
    await owner.getByText('Saved as 2,178 sq.ft · 5 cents').waitFor();
    await noHorizontalOverflow(owner);
    await shot(owner, `editor-details-${tag}`);
    await owner.getByRole('button', { name: /Continue/ }).click();
    await owner.getByText('Drop photos here or tap to choose').waitFor();
    await owner.getByRole('button', { name: /Continue/ }).click();
    await owner.getByText('A few things are still needed:').waitFor();
    assert.equal(await owner.getByRole('button', { name: 'Submit for review' }).isDisabled(), true);
  });
  await check(`[${tag}] active plan: marked on Plans, detailed in My plan, free badges hidden`, async () => {
    const until = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const started = new Date().toISOString();
    await owner.route(/localhost:8787\/v1\/me\/access/, (route) => route.fulfill({ json: { data: { freeProperties: 5, hasUnlimitedAccess: true, expiresAt: until, plan: { id: 'silver', name: 'Silver', startsAt: started, expiresAt: until } } } }));
    await owner.route(/localhost:8787\/v1\/me\/subscriptions/, (route) => route.fulfill({ json: { data: [{ id: 's1', planId: 'silver', planName: 'Silver', audience: 'CUSTOMER', status: 'ACTIVE', startsAt: started, expiresAt: until, durationDays: 7, amountMinor: 9900, paymentId: 'pay_QAFIXTURE01', orderId: 'order_QA', paymentStatus: 'CAPTURED', paidAt: started, listingAllowance: null }] } }));
    await owner.goto(`${base}/plans`);
    await owner.getByText('Your plan', { exact: true }).waitFor();
    await owner.getByText(/Active until/).first().waitFor();
    assert.ok(await owner.getByText(/Available after/).count() >= 1, 'other plans should wait until the current plan ends');
    assert.equal(await owner.getByRole('button', { name: /^Get (Silver|Gold|Platinum|Diamond)/ }).count(), 0);
    await shot(owner, `plans-active-${tag}`);
    await owner.goto(`${base}/dashboard?tab=access`);
    await owner.getByRole('heading', { name: 'Purchase history' }).waitFor();
    await owner.getByText('pay_QAFIXTURE01').first().waitFor();
    await owner.getByText('Days left').waitFor();
    await noHorizontalOverflow(owner);
    await shot(owner, `my-plan-${tag}`);
    await owner.goto(`${base}/properties`);
    await owner.locator('article.property-card').first().waitFor();
    assert.equal(await owner.locator('article.property-card .badge', { hasText: 'Free to view' }).count(), 0);
    assert.equal(await owner.getByRole('group', { name: 'Quick categories' }).getByRole('button', { name: 'Free to view' }).count(), 0);
  });
  await check(`[${tag}] listing editor: house facing and open sides (house only)`, async () => {
    await owner.goto(`${base}/list-property`);
    await owner.getByRole('heading', { name: 'List your property' }).waitFor();
    await owner.getByRole('button', { name: /^House/ }).click();
    await owner.getByRole('button', { name: /Continue/ }).click();
    await owner.getByLabel('House facing').selectOption('EAST');
    await owner.getByRole('checkbox', { name: 'Front' }).check();
    await owner.getByRole('checkbox', { name: 'Left' }).check();
    await owner.getByText('Open sides:').filter({ hasText: '2' }).filter({ hasText: 'Front, Left' }).waitFor();
    await owner.getByRole('checkbox', { name: 'Back', exact: true }).check();
    await owner.getByRole('checkbox', { name: 'Back', exact: true }).uncheck();
    await noHorizontalOverflow(owner);
    await shot(owner, `editor-facing-${tag}`);
    await owner.getByRole('button', { name: /Continue/ }).click();
    await owner.getByRole('button', { name: /Continue/ }).click();
    const review = owner.locator('dl');
    await review.getByText('House facing').waitFor();
    assert.equal(await review.locator('div', { hasText: 'House facing' }).locator('dd').innerText(), 'East');
    assert.equal(await review.locator('div', { hasText: 'Open sides' }).locator('dd').innerText(), '2 (Front, Left)');
    await owner.getByRole('button', { name: /Basics/ }).click();
    await owner.getByRole('button', { name: /^Land/ }).click();
    await owner.getByRole('button', { name: /Continue/ }).click();
    await owner.getByLabel('Area unit').waitFor();
    assert.equal(await owner.getByLabel('House facing').count(), 0);
    assert.equal(await owner.getByRole('checkbox', { name: 'Front' }).count(), 0);
  });
  await check(`[${tag}] wishlist: heart turns red when saved and white when removed`, async () => {
    await owner.goto(`${base}/properties`);
    const heart = owner.locator('article.property-card').first().getByRole('button', { name: /wishlist$/ });
    assert.equal(await heart.getAttribute('aria-pressed'), 'false');
    await heart.click();
    await owner.waitForFunction(() => document.querySelector('article.property-card button[aria-pressed][aria-label$="wishlist"]')?.getAttribute('aria-pressed') === 'true');
    assert.ok(owner.calls.some((c) => /^POST \/v1\/favourites\/qa-/.test(c)), 'saved through the API');
    await shot(owner, `wishlist-heart-${tag}`);
    await heart.click();
    await owner.waitForFunction(() => document.querySelector('article.property-card button[aria-pressed][aria-label$="wishlist"]')?.getAttribute('aria-pressed') === 'false');
    assert.ok(owner.calls.some((c) => /^DELETE \/v1\/favourites\/qa-/.test(c)), 'removed through the API');
  });
  await check(`[${tag}] listing editor: rental terms (rent only), amenities and nearby places`, async () => {
    await owner.goto(`${base}/list-property`);
    await owner.getByRole('heading', { name: 'List your property' }).waitFor();
    await owner.getByRole('button', { name: /^House/ }).click();
    await owner.getByRole('button', { name: /^Rent out/ }).click();
    await owner.getByRole('button', { name: /Continue/ }).click();
    await owner.getByLabel('Security deposit (₹)').fill('50000');
    await owner.getByLabel('Available from').fill('2026-12-01');
    await owner.getByLabel('Preferred tenant').selectOption('FAMILY');
    await owner.getByLabel('Pets allowed').selectOption('no');
    await owner.getByLabel('Parking').selectOption('BIKE');
    await owner.getByLabel('Floor').selectOption('0');
    await owner.getByRole('checkbox', { name: 'Power backup' }).check();
    await owner.getByLabel('Bus stop').fill('0.5');
    await owner.getByLabel('Hospital').fill('2');
    await noHorizontalOverflow(owner);
    await shot(owner, `editor-extras-${tag}`);
    await owner.getByRole('button', { name: /Continue/ }).click();
    await owner.getByRole('button', { name: /Continue/ }).click();
    const value = (label) => owner.locator('dl > div', { has: owner.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd').innerText();
    assert.equal(await value('Security deposit'), '₹50,000');
    assert.equal(await value('Available'), 'From 1 Dec 2026');
    assert.equal(await value('Preferred tenant'), 'Family');
    assert.equal(await value('Pets'), 'Not allowed');
    assert.equal(await value('Floor'), 'Ground floor');
    assert.equal(await value('Parking'), 'Bike only');
    assert.equal(await value('Amenities'), 'Power backup');
    assert.equal(await value('Nearby places'), 'Bus stop 500 m, Hospital 2 km');
    await owner.getByRole('button', { name: /Basics/ }).click();
    await owner.getByRole('button', { name: /^Sell/ }).click();
    await owner.getByRole('button', { name: /Continue/ }).click();
    assert.equal(await owner.getByLabel('Security deposit (₹)').count(), 0, 'no rental terms when selling');
    await owner.getByLabel('Parking').waitFor();
    await owner.getByLabel('Bus stop').waitFor();
  });
  if (owner.errors.length) problems.push(`Console errors [${tag}, owner]: ${[...new Set(owner.errors)].join(' | ')}`);
  await owner.context().close();

  const admin = await newPage(viewport, { signedIn: true, role: 'ADMIN' });
  await check(`[${tag}] admin overview cards open their sections; review and publish`, async () => {
    await signIn(admin);
    await admin.goto(`${base}/admin`);
    await admin.getByRole('heading', { name: 'Marketplace overview' }).waitFor();
    await noHorizontalOverflow(admin);
    await shot(admin, `admin-overview-${tag}`);
    await admin.getByRole('button', { name: /^Members/ }).click();
    await admin.getByRole('heading', { level: 1, name: 'People' }).waitFor();
    await admin.getByRole('navigation', { name: 'Admin console' }).getByRole('button', { name: /^Overview/ }).click();
    await admin.getByRole('button', { name: /^Revenue/ }).click();
    await admin.getByRole('heading', { level: 1, name: 'Payments' }).waitFor();
    await admin.getByRole('navigation', { name: 'Admin console' }).getByRole('button', { name: /^Overview/ }).click();
    await admin.getByRole('button', { name: /^Awaiting review/ }).click();
    await admin.getByRole('heading', { level: 1, name: 'Listings' }).waitFor();
    await admin.getByRole('button', { name: /Garden-facing 2 BHK/ }).click();
    await admin.getByRole('dialog').getByText('Private address', { exact: true }).waitFor();
    await admin.getByRole('button', { name: 'Approve & publish' }).click();
    await admin.getByText('is now published').waitFor();
    assert.ok(admin.calls.includes('POST /v1/admin/properties/listing-1/review'));
    await admin.getByRole('button', { name: /Garden-facing 2 BHK/ }).first().click();
    await admin.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
    await admin.getByRole('dialog', { name: 'Delete this listing permanently?' }).getByRole('button', { name: 'Delete permanently' }).click();
    await admin.getByText('was deleted.').waitFor();
    assert.ok(admin.calls.includes('DELETE /v1/manage/listings/listing-1'));
  });
  await check(`[${tag}] admin people, plans (create/delete) and settings`, async () => {
    const nav = admin.getByRole('navigation', { name: 'Admin console' });
    await nav.getByRole('button', { name: /^People/ }).click();
    await admin.getByRole('button', { name: 'Stop listing' }).click();
    await admin.getByRole('dialog', { name: 'Stop this member listing?' }).getByRole('button', { name: 'Stop listing' }).click();
    await admin.getByText('Listing stopped for this member.').waitFor();
    assert.ok(admin.calls.includes('PATCH /v1/manage/users/owner/listing'));
    await shot(admin, `admin-people-${tag}`);
    await nav.getByRole('button', { name: /^Plans/ }).click();
    await admin.getByRole('heading', { name: 'Plans for owners' }).waitFor();
    await admin.getByRole('button', { name: 'New customer plan' }).click();
    const dialog = admin.getByRole('dialog', { name: 'New customer plan' });
    await dialog.getByLabel('Name').fill('Weekend');
    await dialog.getByLabel('Price (₹)').fill('49');
    await dialog.getByLabel('Validity (days)').fill('3');
    await dialog.getByRole('button', { name: 'Create plan' }).click();
    await admin.getByText('Plan created.').waitFor();
    assert.ok(admin.calls.includes('POST /v1/manage/plans'));
    await admin.locator('article', { hasText: 'Owner Plus' }).getByRole('button', { name: 'Delete' }).click();
    await admin.getByRole('dialog', { name: 'Delete Owner Plus?' }).getByRole('button', { name: 'Delete plan' }).click();
    await admin.getByText('Plan deleted.').waitFor();
    assert.ok(admin.calls.includes('DELETE /v1/manage/plans/owner-plus'));
    await noHorizontalOverflow(admin);
    await shot(admin, `admin-plans-${tag}`);
    await nav.getByRole('button', { name: /^Settings/ }).click();
    await admin.getByText('Limit owner listings').waitFor();
    assert.equal(await admin.getByLabel('Free listings per owner').isDisabled(), true);
    await admin.getByText('Limit owner listings').click();
    assert.equal(await admin.getByLabel('Free listings per owner').isDisabled(), false);
    await admin.getByRole('button', { name: 'Save settings' }).click();
    await admin.getByText('Marketplace settings saved.').waitFor();
    await shot(admin, `admin-settings-${tag}`);
  });
  if (admin.errors.length) problems.push(`Console errors [${tag}, admin]: ${[...new Set(admin.errors)].join(' | ')}`);
  await admin.context().close();
}

await browser.close();
console.log(results.join('\n'));
if (problems.length) {
  console.log(`\n${problems.join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`\nAll ${results.length} browser checks passed.`);
}
