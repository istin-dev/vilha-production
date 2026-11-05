// Builds brochure.pdf from brochure.html: inlines Lucide icons and a QR code, renders A4 pages with Chromium.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = process.argv[2];
const OUT_PDF = process.argv[3];
const require = createRequire(join(REPO, 'package.json'));
const QRCode = require('qrcode');
const iconsDir = join(REPO, 'node_modules/lucide-react/dist/esm/icons');

function icon(name) {
  const src = readFileSync(join(iconsDir, `${name}.js`), 'utf8');
  const nodes = new Function(`return ${src.slice(src.indexOf('['), src.lastIndexOf(']') + 1)}`)();
  const body = nodes.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

let html = readFileSync(join(HERE, 'brochure.html'), 'utf8');
html = html.replace(/<i class="ic" data-i="([a-z0-9-]+)"([^>]*)><\/i>/g, (_, name, rest) => `<i class="ic"${rest}>${icon(name)}</i>`);
const qr = await QRCode.toString('https://vilha.in', { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#150f3bff', light: '#ffffff00' } });
html = html.replace('{{QR}}', qr);
writeFileSync(join(HERE, 'brochure.built.html'), html);

const links = join(process.env.LOCALAPPDATA, 'ms-playwright', '.links');
const core = readdirSync(links).map((n) => readFileSync(join(links, n), 'utf8').trim()).find((p) => p.endsWith('playwright-core'));
const { chromium } = await import(pathToFileURL(join(core, 'index.mjs')).href);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
await page.goto(pathToFileURL(join(HERE, 'brochure.built.html')).href, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
const fontOk = await page.evaluate(() => document.fonts.check('800 20px "Plus Jakarta Sans"'));
// Report anything that spills outside its page.
const overflow = await page.evaluate(() => [...document.querySelectorAll('.page')].flatMap((p, i) => {
  const box = p.getBoundingClientRect();
  return [...p.querySelectorAll('*')].filter((el) => { const r = el.getBoundingClientRect(); return r.height && (r.bottom > box.bottom + 0.5 || r.right > box.right + 0.5); })
    .filter((el) => !el.closest('.photo') && !el.matches('.refer::before')).slice(0, 3).map((el) => `page ${i + 1}: ${el.className || el.tagName} bottom=${Math.round(el.getBoundingClientRect().bottom - box.top)}`);
}));
await page.pdf({ path: OUT_PDF, format: 'A4', printBackground: true, preferCSSPageSize: true });
mkdirSync(join(HERE, 'preview'), { recursive: true });
const pages = await page.$$('.page');
for (const [i, p] of pages.entries()) await p.screenshot({ path: join(HERE, 'preview', `page-${i + 1}.png`) });
console.log({ fontOk, pages: pages.length, overflow });
await browser.close();
