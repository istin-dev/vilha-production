-- One-time grant requested for accounts reset before the property-credit release.
-- A spent starter allowance has total>0 and is deliberately not refilled.
INSERT INTO audit_logs(id,action,target_type,target_id,details_json,created_at)
SELECT lower(hex(randomblob(16))),'RESET_ACCOUNT_STARTER_CREDITS_GRANTED','user',user_uid,
 '{"credits":4,"reason":"User requested four starter credits for previously reset accounts"}',strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM credit_lots WHERE source='INITIAL' AND total=0 AND remaining=0 AND revoked_at IS NULL;

UPDATE credit_lots SET total=4,remaining=4
WHERE source='INITIAL' AND total=0 AND remaining=0 AND revoked_at IS NULL;
