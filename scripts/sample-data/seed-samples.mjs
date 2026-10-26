// Adds 30 clearly labelled SAMPLE listings (10 houses for rent, 10 houses for sale, 10 land for sale)
// in Villupuram district, owned by a "Vilha Sample Owner" account that cannot sign in.
// Every id starts with "sample-" so they can all be removed with remove-samples.sql.
//
// Usage (from the repository root):
//   node scripts/sample-data/seed-samples.mjs --local        # local development database
//   node scripts/sample-data/seed-samples.mjs --production   # live database (asks wrangler to run remotely)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const target = process.argv[2];
if (!['--local', '--production'].includes(target)) throw new Error('Pass --local or --production');
const here = new URL('.', import.meta.url);
const photo = (name) => readFileSync(new URL(`photos/${name}.webp`, here));

const SAMPLE_NOTE = 'Sample listing for testing Vilha — this is not a real property.';
const rent = [
  ['2 BHK independent house near Salamedu bus stop', 'Salamedu', 2, 2, 950, 9000, 'Semi-furnished'],
  ['3 BHK family house with car parking', 'Kakuppam', 3, 2, 1350, 15000, 'Unfurnished'],
  ['1 BHK house for small family', 'Valavanur', 1, 1, 600, 5500, 'Unfurnished'],
  ['2 BHK first-floor portion near temple', 'Tindivanam', 2, 1, 900, 8500, 'Semi-furnished'],
  ['Spacious 3 BHK villa with garden', 'Gingee', 3, 3, 1600, 18000, 'Fully furnished'],
  ['2 BHK house on main road', 'Vikravandi', 2, 2, 1000, 10000, 'Unfurnished'],
  ['Compact 1 BHK near railway station', 'Villupuram Town', 1, 1, 550, 6500, 'Semi-furnished'],
  ['2 BHK house near school and market', 'Kandamangalam', 2, 2, 980, 7500, 'Unfurnished'],
  ['3 BHK house close to the beach road', 'Kottakuppam', 3, 2, 1400, 14000, 'Semi-furnished'],
  ['2 BHK ground-floor house with borewell water', 'Koliyanur', 2, 1, 920, 8000, 'Unfurnished'],
];
const sale = [
  ['3 BHK independent house with terrace', 'Salamedu', 3, 3, 1800, 72_00_000, 'Unfurnished'],
  ['2 BHK new house ready to move', 'Kakuppam', 2, 2, 1100, 45_00_000, 'Unfurnished'],
  ['Traditional 2 BHK tiled-roof house', 'Valavanur', 2, 1, 1000, 32_00_000, 'Unfurnished'],
  ['4 BHK duplex house in gated layout', 'Tindivanam', 4, 4, 2400, 95_00_000, 'Semi-furnished'],
  ['2 BHK house near Gingee Fort road', 'Gingee', 2, 2, 1050, 38_00_000, 'Unfurnished'],
  ['3 BHK corner house with car parking', 'Vikravandi', 3, 2, 1500, 58_00_000, 'Semi-furnished'],
  ['1 BHK starter home near town centre', 'Villupuram Town', 1, 1, 650, 25_00_000, 'Unfurnished'],
  ['2 BHK house with open courtyard', 'Mailam', 2, 2, 1200, 36_00_000, 'Unfurnished'],
  ['3 BHK house near ECR junction', 'Marakkanam', 3, 2, 1450, 52_00_000, 'Unfurnished'],
  ['2 BHK east-facing house', 'Vanur', 2, 2, 1150, 41_00_000, 'Semi-furnished'],
];
const land = [
  ['5 cent residential plot near bypass', 'Salamedu', 5, 9_00_000],
  ['10 cent DTCP layout plot', 'Kandamangalam', 10, 14_50_000],
  ['3 cent house plot in developing area', 'Valavanur', 3, 4_80_000],
  ['1 acre farm land with well', 'Thiruvennainallur', 100, 38_00_000],
  ['8 cent corner plot on 30 ft road', 'Tindivanam', 8, 16_00_000],
  ['50 cent agricultural land', 'Melmalayanur', 50, 21_00_000],
  ['6 cent plot near Vikravandi toll', 'Vikravandi', 6, 10_50_000],
  ['4 cent residential plot near school', 'Kanai', 4, 6_00_000],
  ['25 cent land facing the main road', 'Olakkur', 25, 18_00_000],
  ['12 cent plot close to the ECR', 'Marakkanam', 12, 20_00_000],
];

const q = (v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
const listings = [];
for (let i = 0; i < 10; i++) {
  const [rt, rl, rb, rba, ra, rp, rf] = rent[i];
  listings.push({ kind: 'rent', title: rt, locality: rl, purpose: 'RENT', type: 'House', bedrooms: rb, bathrooms: rba, area: ra, price: rp, furnishing: rf,
    description: `${rt} in ${rl}, Villupuram district. ${rb} bedroom${rb > 1 ? 's' : ''}, ${rba} bathroom${rba > 1 ? 's' : ''}, about ${ra} sq.ft, ${rf.toLowerCase()}. Monthly rent ₹${rp.toLocaleString('en-IN')}. Water and power available; family preferred.\n\n${SAMPLE_NOTE}` });
  const [st, sl, sb, sba, sa, sp, sf] = sale[i];
  listings.push({ kind: 'sale', title: st, locality: sl, purpose: 'SALE', type: 'House', bedrooms: sb, bathrooms: sba, area: sa, price: sp, furnishing: sf,
    description: `${st} in ${sl}, Villupuram district. ${sb} bedroom${sb > 1 ? 's' : ''}, ${sba} bathroom${sba > 1 ? 's' : ''}, about ${sa} sq.ft built-up area. Clear title documents available for verification. Price negotiable.\n\n${SAMPLE_NOTE}` });
  const [lt, ll, cents, lp] = land[i];
  listings.push({ kind: 'land', title: lt, locality: ll, purpose: 'SALE', type: 'Plot', bedrooms: null, bathrooms: null, area: Math.round(cents * 435.6), price: lp, furnishing: null,
    description: `${lt} in ${ll}, Villupuram district. About ${cents} cents (${Math.round(cents * 435.6).toLocaleString('en-IN')} sq.ft). Road access, patta and EC available for verification.\n\n${SAMPLE_NOTE}` });
}

const housePhotos = ['house-1', 'house-2', 'house-3', 'house-4', 'house-5', 'house-6'];
const landPhotos = ['land-1', 'land-2', 'land-3', 'land-4'];
const now = new Date().toISOString();
const sql = [
  '-- Vilha SAMPLE listings. Remove with scripts/sample-data/remove-samples.sql',
  readFileSync(new URL('remove-samples.sql', here), 'utf8'),
  `INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES('sample-owner','sample-owner@vilha.invalid','Vilha Sample Owner','9994115566','OWNER','ACTIVE','${now}','${now}');`,
];
listings.forEach((l, index) => {
  const n = String(index + 1).padStart(2, '0');
  const id = `sample-${l.kind}-${n}`;
  // Listing 1 is the most recently published, so the free-to-view set mixes rent, sale and land.
  const approved = new Date(Date.now() - index * 6 * 3_600_000).toISOString();
  const slug = `sample-${l.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}-${n}`;
  sql.push(`INSERT INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,furnishing,state,approved_at,published_revision,created_at,updated_at) VALUES(${[id, 'sample-owner', slug, `[Sample] ${l.title}`, l.description, l.purpose, l.type, l.price * 100, l.bedrooms, l.bathrooms, l.area, l.locality, 'Villupuram', `Sample address, ${l.locality}`, l.furnishing, 'APPROVED', approved, 1, approved, approved].map(q).join(',')});`);
  const photos = l.type === 'Plot'
    ? [landPhotos[index % 4], landPhotos[(index + 1) % 4]]
    : [housePhotos[index % 6], housePhotos[(index + 2) % 6], housePhotos[(index + 4) % 6]];
  photos.forEach((name, order) => {
    const bytes = photo(name);
    const imageId = `${id}-photo-${order + 1}`;
    sql.push(`INSERT INTO property_images(id,property_id,owner_uid,staging_key,public_key,sort_order,content_type,bytes,width,height,status,created_at,updated_at) VALUES('${imageId}','${id}','sample-owner','database/${imageId}','d1/${imageId}',${order},'image/webp',${bytes.length},720,480,'PUBLISHED','${now}','${now}');`);
    sql.push(`INSERT INTO property_image_data(image_id,data,created_at) VALUES('${imageId}',X'${bytes.toString('hex')}','${now}');`);
  });
});

// Demo house facing / open sides for the sample houses.
sql.push(readFileSync(new URL('sample-house-details.sql', here), 'utf8'));
// Demo rental terms, amenities and nearby places.
sql.push(readFileSync(new URL('sample-extra-details.sql', here), 'utf8'));

const file = join(tmpdir(), 'vilha-sample-listings.sql');
writeFileSync(file, sql.join('\n'));
console.log(`Prepared ${listings.length} sample listings (${sql.length} statements).`);
const args = target === '--local'
  ? ['wrangler', 'd1', 'execute', 'vilha-development', '--local', '--config', 'apps/api/wrangler.toml', '--file', file]
  : ['wrangler', 'd1', 'execute', 'vilha-production', '--remote', '--env', 'production', '--config', 'apps/api/wrangler.toml', '--file', file];
execFileSync('npx', args, { stdio: 'inherit', shell: true, env: { ...process.env, CI: '1' } });
