// Low-volume, read-only production checks for the Vilha security audit (15 Oct 2026).
// Sends roughly 80 sequential requests with a short delay. No request changes data:
// write-method requests carry no valid credentials and must be rejected by authentication first.
// Usage: node security-audit/evidence/runtime-prod-checks.mjs > security-audit/evidence/runtime-prod-results.json
import { readFileSync } from 'node:fs';

const SITE = 'https://vilha.in';
const PAGES = 'https://vilha.pages.dev';
const OLD_DEPLOYMENT = 'https://c554779b.vilha.pages.dev';
const API = 'https://vilha-api-production.vilha-in-official.workers.dev';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];

async function req(id, url, init = {}, check) {
  await wait(250);
  let res, body = '', error;
  for (let attempt = 0; attempt < 3; attempt++) {
    try { res = await fetch(url, { redirect: 'manual', ...init }); body = await res.text(); error = undefined; break; }
    catch (e) { error = String(e.cause?.code || e.message); await wait(1000); }
  }
  const headers = res ? Object.fromEntries(res.headers) : {};
  const outcome = res ? check({ status: res.status, headers, body, json: safeJson(body) }) : { pass: false, note: `request failed: ${error}` };
  results.push({ id, method: init.method || 'GET', url: url.replace(/key=[^&]+/, 'key=REDACTED'), status: res?.status ?? null, ...outcome });
}
const safeJson = (t) => { try { return JSON.parse(t); } catch { return null; } };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const claims = { iss: 'https://securetoken.google.com/vilha-b84ba', aud: 'vilha-b84ba', sub: 'audit-forged-uid', user_id: 'audit-forged-uid', email: 'audit@example.com', email_verified: true, iat: now, exp: now + 3600, auth_time: now };
const forged = {
  none: `${b64({ alg: 'none', typ: 'JWT' })}.${b64(claims)}.`,
  hs256: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}.${Buffer.from('not-a-real-signature').toString('base64url')}`,
  rs256BadSig: `${b64({ alg: 'RS256', typ: 'JWT', kid: 'audit-unknown-kid' })}.${b64(claims)}.${Buffer.alloc(256, 7).toString('base64url')}`,
  expired: `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ ...claims, iat: now - 7200, exp: now - 3600 })}.${Buffer.alloc(256, 9).toString('base64url')}`,
  garbage: 'not.a.jwt',
};

// ---------- Security headers and transport ----------
const headerCheck = (h) => ({
  hsts: h['strict-transport-security'] || null, csp: h['content-security-policy'] ? 'present' : null,
  xfo: h['x-frame-options'] || null, nosniff: h['x-content-type-options'] || null, referrer: h['referrer-policy'] || null,
  acao: h['access-control-allow-origin'] || null, server: h['server'] || null, poweredBy: h['x-powered-by'] || null,
});
await req('HDR-01', `${SITE}/`, {}, ({ status, headers }) => ({ pass: status === 200 && !!headers['content-security-policy'] && !!headers['strict-transport-security'], detail: headerCheck(headers) }));
await req('HDR-02', `${PAGES}/`, {}, ({ status, headers }) => ({ pass: status === 200 && !!headers['content-security-policy'], detail: headerCheck(headers) }));
await req('HDR-03', `${API}/health`, {}, ({ status, headers, json }) => ({ pass: status === 200 && !!headers['content-security-policy'] && !!headers['strict-transport-security'], detail: { ...headerCheck(headers), body: json } }));
await req('HDR-04', 'http://vilha.in/', {}, ({ status, headers }) => ({ pass: [301, 302, 307, 308].includes(status) && String(headers.location || '').startsWith('https://'), detail: { location: headers.location } }));
await req('HDR-05', 'http://www.vilha.in/', {}, ({ status, headers }) => ({ pass: [301, 302, 307, 308].includes(status) && String(headers.location || '').startsWith('https://'), detail: { location: headers.location } }));
await req('HDR-06', `${SITE}/assets/does-not-exist.js`, {}, ({ status, headers }) => ({ pass: true, detail: { contentType: headers['content-type'], acao: headers['access-control-allow-origin'] || null, note: 'Pages wildcard CORS check on static path' } }));

// ---------- Public file exposure (SPA fallback should return index.html, never real files) ----------
for (const path of ['/.env', '/.env.production', '/.git/config', '/wrangler.toml', '/package.json', '/apps/api/.dev.vars', '/firebase-debug.log']) {
  await req(`EXP-${path}`, `${SITE}${path}`, {}, ({ status, headers, body }) => {
    const leaks = /FIREBASE_|RAZORPAY|\[core\]|"devDependencies"|database_id|BEGIN PRIVATE/.test(body);
    return { pass: !leaks, detail: { contentType: headers['content-type'], looksLikeIndexHtml: body.includes('<div id="root">'), leaks } };
  });
}
const index = await (await fetch(`${SITE}/`)).text();
const mainJs = (index.match(/\/assets\/index-[\w-]+\.js/) || [])[0];
await req('EXP-sourcemap', `${SITE}${mainJs}.map`, {}, ({ status, headers, body }) => ({ pass: !body.trim().startsWith('{"version":3'), detail: { contentType: headers['content-type'], isSourceMap: body.trim().startsWith('{"version":3') } }));
await req('EXP-old-deployment', `${OLD_DEPLOYMENT}/`, {}, ({ status, body }) => ({ pass: status !== 200, detail: { status, servesOldBuild: body.includes('<div id="root">') } }));

// ---------- CORS on the API ----------
await req('CORS-01', `${API}/v1/me`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } },
  ({ headers }) => ({ pass: headers['access-control-allow-origin'] !== 'https://evil.example' && headers['access-control-allow-origin'] !== '*', detail: { acao: headers['access-control-allow-origin'], acac: headers['access-control-allow-credentials'] || null } }));
await req('CORS-02', `${API}/v1/config`, { headers: { origin: 'null' } }, ({ headers }) => ({ pass: !['null', '*'].includes(headers['access-control-allow-origin']), detail: { acao: headers['access-control-allow-origin'] } }));
await req('CORS-03', `${API}/v1/config`, { headers: { origin: 'https://vilha.in.evil.example' } }, ({ headers }) => ({ pass: headers['access-control-allow-origin'] !== 'https://vilha.in.evil.example', detail: { acao: headers['access-control-allow-origin'] } }));
await req('CORS-04', `${API}/v1/config`, { headers: { origin: 'https://vilha.in' } }, ({ headers }) => ({ pass: headers['access-control-allow-origin'] === 'https://vilha.in', detail: { acao: headers['access-control-allow-origin'] } }));

// ---------- Authentication: missing and forged tokens ----------
const protectedRoutes = [
  ['GET', '/v1/me'], ['PATCH', '/v1/me/profile'], ['GET', '/v1/me/access'], ['POST', '/v1/me/owner'], ['GET', '/v1/favourites'], ['POST', '/v1/favourites/x'],
  ['DELETE', '/v1/favourites/x'], ['GET', '/v1/enquiries'], ['POST', '/v1/properties/x/enquiries'], ['POST', '/v1/properties/x/unlock'], ['GET', '/v1/owner/properties'],
  ['POST', '/v1/owner/properties'], ['PUT', '/v1/owner/properties/x'], ['POST', '/v1/owner/properties/x/archive'], ['POST', '/v1/owner/properties/x/images'],
  ['PATCH', '/v1/owner/properties/x/images/order'], ['POST', '/v1/bootstrap'], ['GET', '/v1/admin/overview'], ['POST', '/v1/admin/properties/x/review'],
  ['POST', '/v1/admin/users/x/block'], ['PATCH', '/v1/admin/users/x/role'], ['PATCH', '/v1/admin/settings/district'], ['GET', '/v1/manage/users'],
  ['GET', '/v1/manage/listings'], ['DELETE', '/v1/manage/listings/x'], ['PATCH', '/v1/manage/settings'], ['POST', '/v1/manage/plans'], ['DELETE', '/v1/manage/plans/x'],
  ['GET', '/v1/manage/messages'], ['PATCH', '/v1/manage/users/x/listing'], ['GET', '/v1/workspace/listings/x'], ['GET', '/v1/workspace/images/x'],
  ['DELETE', '/v1/workspace/listings/x/images/y'], ['GET', '/v1/workspace/enquiries'], ['PATCH', '/v1/workspace/enquiries/x'], ['POST', '/v1/payments/order'],
  ['POST', '/v1/payments/verify'], ['GET', '/v1/payments/x/status'],
];
for (const [method, path] of protectedRoutes) {
  await req(`AUTHN-none ${method} ${path}`, `${API}${path}`, { method, headers: { 'content-type': 'application/json' }, body: ['GET', 'DELETE'].includes(method) ? undefined : '{}' },
    ({ status, json }) => ({ pass: status === 401, detail: { code: json?.error?.code } }));
}
for (const [name, token] of Object.entries(forged)) {
  for (const path of ['/v1/me', '/v1/manage/users']) {
    await req(`AUTHN-forged-${name} ${path}`, `${API}${path}`, { headers: { authorization: `Bearer ${token}` } }, ({ status, json }) => ({ pass: status === 401, detail: { code: json?.error?.code, message: json?.error?.message } }));
  }
}
await req('AUTHN-basic-scheme', `${API}/v1/me`, { headers: { authorization: 'Basic YWRtaW46YWRtaW4=' } }, ({ status }) => ({ pass: status === 401 }));
await req('AUTHN-optional-forged', `${API}/v1/properties/does-not-exist`, { headers: { authorization: `Bearer ${forged.none}` } }, ({ status }) => ({ pass: status === 401 }));

// ---------- Data exposure on public endpoints ----------
let list = null;
await req('DATA-list', `${API}/v1/properties?limit=24`, {}, ({ status, json }) => {
  list = json?.data;
  const keys = new Set((json?.data?.items || []).flatMap((i) => Object.keys(i)));
  const forbidden = ['private_address', 'owner_uid', 'ownerPhone', 'owner_phone', 'ownerName', 'email', 'phone'].filter((k) => keys.has(k));
  const descriptions = (json?.data?.items || []).filter((i) => i.description).length;
  return { pass: status === 200 && forbidden.length === 0 && descriptions === 0, detail: { items: json?.data?.items?.length, total: json?.data?.total, keys: [...keys], forbidden, nonEmptyDescriptions: descriptions } };
});
const locked = (list?.items || []).find((i) => !i.isFree);
const free = (list?.items || []).find((i) => i.isFree);
for (const [label, item] of [['locked', locked], ['free-anonymous', free]]) {
  if (!item) continue;
  await req(`DATA-detail-${label}`, `${API}/v1/properties/${item.slug}`, {}, ({ status, json }) => {
    const d = json?.data || {};
    return { pass: status === 200 && d.locked === true && !d.ownerPhone && !d.description && !('private_address' in d) && (d.imageUrls || []).length <= 1, detail: { locked: d.locked, hasPhone: !!d.ownerPhone, hasDescription: !!d.description, images: (d.imageUrls || []).length, keys: Object.keys(d) } };
  });
}

// ---------- Injection and parameter tampering (read-only GETs) ----------
const probes = {
  'SQLI-locality-or': "locality=' OR '1'='1",
  'SQLI-locality-wildcard': 'locality=%25',
  'SQLI-sort': 'sort=price_asc,(SELECT 1)',
  'SQLI-type': "type=House' OR 1=1--",
  'SQLI-purpose': "purpose=SALE' UNION SELECT * FROM users--",
  'PARAM-limit-huge': 'limit=100000',
  'PARAM-page-negative': 'page=-5',
  'PARAM-price-overflow': 'minPrice=1e309&maxPrice=-1',
  'PARAM-free-injection': "free=true' OR 1=1",
};
for (const [id, q] of Object.entries(probes)) {
  await req(id, `${API}/v1/properties?${q}`, {}, ({ status, json }) => {
    const d = json?.data;
    const ok = status === 200 && d && d.items.length <= 24 && (id === 'SQLI-locality-or' || id === 'SQLI-locality-wildcard' ? d.total === 0 : true) && (id === 'SQLI-type' || id === 'SQLI-purpose' ? d.total === (list?.total ?? d.total) : true);
    return { pass: ok, detail: { total: d?.total, returned: d?.items?.length, limit: d?.limit, page: d?.page, error: json?.error?.code } };
  });
}
await req('SQLI-slug', `${API}/v1/properties/x'%20OR%20'1'%3D'1`, {}, ({ status }) => ({ pass: status === 404 }));

// ---------- Image endpoint path handling ----------
const someImage = (list?.items || []).find((i) => i.imageUrls?.length)?.imageUrls[0];
if (someImage) await req('IMG-published', someImage, {}, ({ status, headers }) => ({ pass: status === 200 && /^image\/(webp|jpeg|png)$/.test(headers['content-type']) && headers['x-content-type-options'] === 'nosniff', detail: { contentType: headers['content-type'], cacheControl: headers['cache-control'], corp: headers['cross-origin-resource-policy'] } }));
for (const [id, path] of [['IMG-unknown', '/v1/images/d1/00000000-0000-0000-0000-000000000000'], ['IMG-sqli', "/v1/images/d1/x'%20OR%20'1'%3D'1"], ['IMG-staging-prefix', '/v1/images/database/x/y/z.jpg'], ['IMG-traversal', '/v1/images/public/..%2F..%2Fv1%2Fmanage%2Fusers'], ['IMG-r2-public', '/v1/images/public/x.jpg']]) {
  await req(id, `${API}${path}`, {}, ({ status, headers }) => ({ pass: status === 404, detail: { contentType: headers['content-type'] } }));
}

// ---------- Misc ----------
await req('ERR-404', `${API}/v1/does-not-exist`, {}, ({ status, body }) => ({ pass: status === 404 && !/stack|at \w+ \(|sqlite|D1_/i.test(body), detail: { body: body.slice(0, 120) } }));
await req('METHOD-trace', `${API}/v1/properties`, { method: 'PUT' }, ({ status }) => ({ pass: status === 404 || status === 405, detail: { status } }));
await req('WEBHOOK-unsigned', `${API}/v1/payments/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'deadbeef' }, body: '{"event":"payment.captured"}' }, ({ status, json }) => ({ pass: status === 400 || status === 503, detail: { message: json?.error?.message } }));
await req('PAYMENTS-config', `${API}/v1/config`, {}, ({ json }) => ({ pass: true, detail: { paymentsEnabled: json?.data?.paymentsEnabled, turnstileRequired: json?.data?.turnstileRequired } }));

// ---------- Firebase Authentication project configuration (public, read-only endpoints) ----------
const env = readFileSync(new URL('../../apps/web/.env.production', import.meta.url), 'utf8');
const key = env.match(/VITE_FIREBASE_API_KEY=(\S+)/)?.[1];
await req('FB-project-config', `https://identitytoolkit.googleapis.com/v1/projects?key=${key}`, {}, ({ status, json }) => ({ pass: status === 200, detail: { authorizedDomains: json?.authorizedDomains, allowPasswordSignup: json?.allowPasswordSignup, enableAnonymousUser: json?.enableAnonymousUser } }));
await req('FB-email-enumeration', `https://identitytoolkit.googleapis.com/v1/accounts:createAuthUri?key=${key}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: `audit-nonexistent-${now}@example.com`, continueUri: 'https://vilha.in' }) },
  ({ status, json }) => ({ pass: status === 200 && !('registered' in (json || {})), detail: { returnsRegisteredFlag: 'registered' in (json || {}), keys: Object.keys(json || {}) } }));

const summary = { pass: results.filter((r) => r.pass).length, fail: results.filter((r) => !r.pass).length, total: results.length };
console.log(JSON.stringify({ ranAt: new Date().toISOString(), summary, results }, null, 2));
