-- Removes every SAMPLE listing (ids starting with "sample-") and the sample owner account.
-- Production: npx wrangler d1 execute vilha-production --remote --env production --config apps/api/wrangler.toml --file scripts/sample-data/remove-samples.sql
DELETE FROM enquiries WHERE property_id LIKE 'sample-%' OR owner_uid = 'sample-owner';
DELETE FROM property_image_data WHERE image_id IN (SELECT id FROM property_images WHERE property_id LIKE 'sample-%');
DELETE FROM property_images WHERE property_id LIKE 'sample-%';
DELETE FROM favourites WHERE property_id LIKE 'sample-%';
DELETE FROM property_access_grants WHERE property_id LIKE 'sample-%';
DELETE FROM properties WHERE id LIKE 'sample-%';
DELETE FROM users WHERE firebase_uid = 'sample-owner';
