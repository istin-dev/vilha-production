// Writes sample-extra-details.sql: demo rental terms, amenities and nearby places for the
// 30 [Sample] listings only (ids sample-*). Run: node scripts/sample-data/make-sample-extra-details.mjs
import { writeFileSync } from 'node:fs';

const q = (v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${v}'`);
const ids = (kind, first) => Array.from({ length: 10 }, (_, i) => `sample-${kind}-${String(first + i * 3).padStart(2, '0')}`);
const ages = ['UNDER_1', '1_5', '5_10', '10_PLUS'];
const amenitySets = ['CCTV,POWER_BACKUP', 'GEYSER', 'CCTV,GEYSER,POWER_BACKUP', 'GEYSER,POWER_BACKUP', 'CCTV,GEYSER,POWER_BACKUP', 'CCTV', 'LIFT,CCTV,GEYSER', 'CCTV,GEYSER', 'POWER_BACKUP', 'CCTV,GEYSER,POWER_BACKUP'];
const parking = ['CAR_BIKE', 'BIKE', 'CAR_BIKE', 'BIKE', 'CAR_BIKE', 'CAR_BIKE', 'BIKE', 'NONE', 'CAR_BIKE', 'BIKE'];
const floors = [0, 0, 0, 1, 0, 0, 2, 0, 1, 0];
const nearby = (i, land = false) => JSON.stringify(Object.fromEntries([
  ['BUS_STOP', [0.3, 0.8, 0.5, 1.2, 0.4, 0.6, 0.2, 1.5, 0.7, 0.9][i]],
  ['BUS_DEPOT', [2.5, 4, 3.2, 6, 1.8, 5, 1.2, 7, 3.5, 4.5][i]],
  ['RAILWAY_STATION', [3, 6.5, 8, 2.5, 12, 9, 1.5, 10, 14, 5][i]],
  ['HOSPITAL', [1.5, 2, 1, 3.5, 2.2, 1.8, 0.8, 4, 2.5, 1.2][i]],
  ...(land && i % 3 === 0 ? [] : [['SHOPPING_MALL', [4, 7, 5.5, 3, 9, 6, 2, 11, 8, 4.5][i]]]),
]));

const sql = ['-- Demo rental terms, amenities and nearby places for the [Sample] listings only.'];
const rents = [9000, 15000, 5500, 8500, 18000, 10000, 6500, 7500, 14000, 8000];
const available = ['2026-10-01', '2026-11-01', '2026-10-15', '2026-12-01', '2026-11-15', '2026-10-01', '2026-11-10', '2026-12-15', '2026-11-01', '2026-10-20'];
const tenants = ['FAMILY', 'FAMILY', 'ANYONE', 'FAMILY', 'FAMILY', 'BACHELORS', 'ANYONE', 'FAMILY', 'FAMILY', 'ANYONE'];
const pets = [0, 1, 0, null, 1, 0, 0, 1, 0, null];
ids('rent', 1).forEach((id, i) => {
  sql.push(`UPDATE properties SET available_from=${q(available[i])}, deposit_minor=${rents[i] * 6 * 100}, tenant_preference=${q(tenants[i])}, pets_allowed=${q(pets[i])}, property_age=${q(ages[i % 4])}, floor_number=${floors[i]}, parking=${q(parking[i])}, amenities=${q(amenitySets[i])}, nearby=${q(nearby(i))} WHERE id='${id}' AND property_type='House' AND purpose='RENT';`);
});
ids('sale', 2).forEach((id, i) => {
  sql.push(`UPDATE properties SET property_age=${q(ages[(i + 1) % 4])}, floor_number=0, parking=${q(parking[(i + 3) % 10])}, amenities=${q(amenitySets[(i + 2) % 10].replace('LIFT,', ''))}, nearby=${q(nearby((i + 4) % 10))} WHERE id='${id}' AND property_type='House' AND purpose='SALE';`);
});
ids('land', 3).forEach((id, i) => {
  sql.push(`UPDATE properties SET nearby=${q(nearby((i + 7) % 10, true))} WHERE id='${id}' AND property_type='Plot';`);
});
writeFileSync(new URL('sample-extra-details.sql', import.meta.url), sql.join('\n') + '\n');
console.log(`Wrote ${sql.length - 1} updates.`);
