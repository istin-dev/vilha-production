-- Retire generated inventory without deleting customer payment/access history.
-- Take and verify an encrypted production backup before running this file.
-- Only the seed script's reserved sample-* IDs are targeted. Safe to repeat.
INSERT OR IGNORE INTO audit_logs(id,action,target_type,target_id,details_json,created_at)
SELECT 'sample-retired-20261028-' || id,'SAMPLE_LISTING_RETIRED','property',id,
       json_object('previousState',state,'reason','Production launch: remove demonstration inventory'),
       strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM properties WHERE id GLOB 'sample-*' AND state!='ARCHIVED';

UPDATE properties SET state='ARCHIVED',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE id GLOB 'sample-*' AND state!='ARCHIVED';
