// Serve the same policy content to browsers and reviewers that do not execute JavaScript.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = new URL('../', import.meta.url);
const source = await readFile(new URL('apps/web/src/lib/policies.ts', root), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { business, policies, policyUpdated, serviceDescription, paymentAvailability } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const output = new URL('apps/web/dist/', root);
const shell = await readFile(new URL('index.html', output), 'utf8');
if (!shell.includes('<div id="root"></div>')) throw new Error('Cannot find the empty application root for public page rendering.');
const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const link = (path, label) => `<a class="link" href="/${path}">${escape(label)}</a>`;
const nav = `<nav class="mt-8 flex flex-wrap gap-4" aria-label="Public pages">${[link('', 'Home'), link('plans', 'Plans & prices'), ...Object.entries(policies).map(([key, page]) => link(key, page.title)), link('contact', 'Contact us')].join(' ')}</nav>`;
const identity = business.legalName ? `<section><h2>Business details</h2><p>Operated by ${escape(business.legalName)}, an individual proprietor trading as Vilha.</p><p>${escape(business.address)}</p>${business.grievanceName ? `<p>Grievance contact: ${escape(business.grievanceName)}</p>` : ''}</section>` : '';
const support = `<p>Email: <a class="link" href="mailto:${escape(business.email)}">${escape(business.email)}</a>. Phone: <a class="link" href="tel:${business.phone.replace(/\s/g, '')}">${escape(business.phone)}</a>.</p><p>${escape(business.hours)}</p>`;
// Public support addresses must remain readable without Cloudflare's email-decoding script.
// Browsers running the app see only the logo loader until React replaces #root; the text stays for no-JS readers.
const bootLoader = '<div class="boot-loader" aria-hidden="true"><img src="/logo-mark.png" alt="" width="96" /><span></span></div>';
const appRoot = (content) => `<!--email_off--><div id="root">${bootLoader}<div class="static-page">${content}</div></div><!--/email_off-->`;

for (const [path, page] of Object.entries({ ...policies, contact: { title: 'Contact us', summary: 'Help with Vilha accounts, listings, payments and privacy.', sections: [{ heading: 'Support and complaints', text: 'Include your registered email and the relevant order or listing reference. We aim to acknowledge requests within two business days and respond within seven business days, or explain any additional time needed. Never send passwords, OTPs or UPI PINs.' }] } })) {
  const article = `<main id="main" class="container-x py-12"><div class="mx-auto max-w-3xl"><h1 class="text-4xl font-extrabold">${escape(page.title)}</h1><p class="mt-3">${escape(page.summary)}</p><p>Last updated ${escape(policyUpdated)}.</p>${nav}<article class="prose-v mt-8 rounded-[22px] border border-line bg-white p-6">${identity}${page.sections.map((section, index) => `<section><h2>${index + 1}. ${escape(section.heading)}</h2><p>${escape(section.text)}</p></section>`).join('')}${support}</article></div></main>`;
  const url = `https://vilha.in/${path}`;
  const html = shell
    .replace(/<title>.*?<\/title>/, () => `<title>${escape(page.title)} | Vilha</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, (_, start) => start + escape(page.summary))
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, start) => start + escape(`${page.title} | Vilha`))
    .replace(/(<meta property="og:description" content=")[^"]*/, (_, start) => start + escape(page.summary))
    .replace(/(<meta property="og:url" content=")[^"]*/, (_, start) => start + url)
    .replace('</head>', `<link rel="canonical" href="${url}" /></head>`)
    .replace(/<noscript>.*?<\/noscript>/s, '<noscript>Policies and contact information are available below. Enable JavaScript for interactive marketplace features.</noscript>')
    .replace('<div id="root"></div>', () => appRoot(article));
  const directory = new URL(`${path}/`, output);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL('index.html', directory), html);
}

// Public navigation remains discoverable on the homepage without executing the SPA.
const home = `<main class="container-x py-12"><h1 class="text-4xl font-extrabold">Vilha</h1><p class="mt-4">${escape(serviceDescription)} One-time credit packs provide digital information access, additional photos and advertiser contacts. Property sale amounts, rent and deposits are not paid to Vilha.</p>${nav}${identity}${support}<p class="mt-4">Enable JavaScript to browse listings and use account features. ${escape(paymentAvailability)}</p></main>`;
await writeFile(new URL('index.html', output), shell.replace('<div id="root"></div>', () => appRoot(home)));
console.log(`Rendered ${Object.keys(policies).length + 1} public pages and homepage navigation in ${fileURLToPath(output)}`);
