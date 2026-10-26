// Seeds the LOCAL development D1 database with clearly labelled QA fixtures for interface testing.
// It always passes --local; it never touches staging or production.
// Usage: node scripts/qa-seed-local.mjs [path-to-small-jpeg]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const image = process.argv[2];
const hex = image ? readFileSync(image).toString('hex') : '';
// D1 limits one SQL statement to 100 KB; the image is hex-encoded (2 characters per byte).
if (hex.length > 96_000) throw new Error('Use an image under ~47 KB so each SQL statement stays under the D1 limit.');

const now = new Date().toISOString();
const localities = ['Gingee Road', 'Tindivanam', 'Vikravandi', 'Kandamangalam', 'Valavanur', 'Thiruvennainallur'];
const types = ['House', 'Plot'];
const sql = [
  '-- QA fixtures (local only). Not real properties. Re-running replaces earlier QA rows.',
  "DELETE FROM property_image_data WHERE image_id LIKE 'qa-img-%';",
  "DELETE FROM property_images WHERE id LIKE 'qa-img-%';",
  "DELETE FROM favourites WHERE property_id LIKE 'qa-%';",
  "DELETE FROM properties WHERE id LIKE 'qa-%';",
  `INSERT OR IGNORE INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at) VALUES('qa-owner','qa-owner@example.com','QA Owner','9994115566','OWNER','ACTIVE','${now}','${now}');`,
];
for (let i = 1; i <= 15; i++) {
  const type = types[i % 2];
  // Land is sale-only; every third house is for rent.
  const purpose = type === 'House' && i % 3 === 0 ? 'RENT' : 'SALE';
  const price = purpose === 'RENT' ? (8000 + i * 1000) * 100 : (1_500_000 + i * 750_000) * 100;
  const rooms = type === 'Plot' ? 'NULL' : String(1 + (i % 4));
  const area = type === 'Plot' ? 2178 + i * 100 : 900 + i * 60;
  const locality = localities[i % localities.length];
  sql.push(`INSERT OR IGNORE INTO properties(id,owner_uid,slug,title,description,purpose,property_type,price_minor,bedrooms,bathrooms,area_sqft,locality,district,private_address,state,approved_at,created_at,updated_at) VALUES('qa-${i}','qa-owner','qa-property-${i}','QA sample ${type === 'Plot' ? 'plot' : type.toLowerCase()} ${i} in ${locality}','QA fixture listing used for local interface testing only. Not a real property.','${purpose}','${type}',${price},${rooms},${rooms},${area},'${locality}','Villupuram','QA private address ${i}','APPROVED',datetime('now','-${i} days'),datetime('now','-${i} days'),'${now}');`);
  if (hex && i <= 4) {
    sql.push(`INSERT OR IGNORE INTO property_images(id,property_id,owner_uid,staging_key,public_key,sort_order,content_type,bytes,status,created_at,updated_at) VALUES('qa-img-${i}','qa-${i}','qa-owner','database/qa-${i}','d1/qa-img-${i}',0,'image/jpeg',${hex.length / 2},'PUBLISHED','${now}','${now}');`);
    sql.push(`INSERT OR IGNORE INTO property_image_data(image_id,data,created_at) VALUES('qa-img-${i}',X'${hex}','${now}');`);
  }
}
// qa-12 is a house for rent with every extra detail filled in; qa-14 (house) and qa-15 (land) stay blank.
sql.push(`UPDATE properties SET furnishing='Semi-furnished', available_from='2026-10-01', deposit_minor=5400000, tenant_preference='FAMILY', pets_allowed=1, property_age='1_5', floor_number=1, parking='CAR_BIKE', amenities='CCTV,POWER_BACKUP', nearby='{"BUS_STOP":0.3,"RAILWAY_STATION":3,"HOSPITAL":1.5}' WHERE id='qa-12';`);
const file = join(tmpdir(), 'vilha-qa-seed.sql');
writeFileSync(file, sql.join('\n'));
execFileSync('npx', ['wrangler', 'd1', 'execute', 'vilha-development', '--local', '--config', 'apps/api/wrangler.toml', '--file', file], { stdio: 'inherit', shell: true });
