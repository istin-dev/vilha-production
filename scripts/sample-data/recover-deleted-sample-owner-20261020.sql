-- One-time recovery of the original automated demonstration listings.
-- The deleted UID/tombstone is retained. No Firebase login/password is created.
-- Only previously approved, unchanged sample-* properties are restored.
INSERT INTO users(firebase_uid,email,display_name,phone,role,status,created_at,updated_at)
SELECT 'vilha-sample-owner-20261020','samples-20261020@vilha.invalid','Vilha Sample Owner','9994115566','OWNER','ACTIVE',strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE EXISTS(SELECT 1 FROM properties WHERE owner_uid='sample-owner' AND id LIKE 'sample-%' AND state='ARCHIVED' AND approved_at IS NOT NULL AND published_revision=revision)
AND NOT EXISTS(SELECT 1 FROM users WHERE firebase_uid='vilha-sample-owner-20261020' OR email='samples-20261020@vilha.invalid');

INSERT OR IGNORE INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
SELECT 'sample-recovery-20261020-'||id,'SKln4Cyd1sbvfeh6trd7o2HmOIm2','SAMPLE_LISTING_RECOVERY','property',id,
json_object('previousOwner','sample-owner','replacementOwner','vilha-sample-owner-20261020','reason','User requested recovery after deleting automated sample owner','restoredPreviouslyApprovedRevision',revision),strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM properties WHERE owner_uid='sample-owner' AND id LIKE 'sample-%' AND state='ARCHIVED' AND approved_at IS NOT NULL AND published_revision=revision
AND EXISTS(SELECT 1 FROM users WHERE firebase_uid='vilha-sample-owner-20261020' AND status='ACTIVE' AND role='OWNER');

UPDATE properties SET owner_uid='vilha-sample-owner-20261020',state='APPROVED',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE owner_uid='sample-owner' AND id LIKE 'sample-%' AND state='ARCHIVED' AND approved_at IS NOT NULL AND published_revision=revision
AND EXISTS(SELECT 1 FROM users WHERE firebase_uid='vilha-sample-owner-20261020' AND status='ACTIVE' AND role='OWNER')
AND EXISTS(SELECT 1 FROM audit_logs WHERE id='sample-recovery-20261020-'||properties.id);

UPDATE property_images SET owner_uid='vilha-sample-owner-20261020',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE owner_uid='sample-owner' AND property_id IN (SELECT id FROM properties WHERE owner_uid='vilha-sample-owner-20261020' AND id LIKE 'sample-%' AND state='APPROVED');
