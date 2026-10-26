-- One-time, explicitly requested sample access reset. Not a recurring migration.
-- Retain receipts and grants for audit. Block late callbacks for every existing order.
UPDATE payments SET access_revoked_at=COALESCE(access_revoked_at,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
UPDATE subscriptions SET status='EXPIRED',expires_at=MIN(expires_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE status='ACTIVE';
UPDATE contact_passes SET expires_at=MIN(COALESCE(expires_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')),strftime('%Y-%m-%dT%H:%M:%fZ','now'));
UPDATE plans SET active=0,archived_at=COALESCE(archived_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE access_mode IN ('LIMITED_PROPERTIES','UNLIMITED_PROPERTIES');
INSERT INTO audit_logs(id,action,target_type,target_id,details_json,created_at) VALUES(lower(hex(randomblob(16))),'SAMPLE_SUBSCRIPTIONS_RESET','marketplace','sample-access','{"reason":"User requested removing all existing sample subscriptions and retiring old plans"}',strftime('%Y-%m-%dT%H:%M:%fZ','now'));
