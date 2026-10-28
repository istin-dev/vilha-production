-- Reserve commercial capacity in the same transaction as the new property.
-- Existing listings, allowances, payments and account balances are unchanged.
CREATE TRIGGER listing_allowance_check_insert BEFORE INSERT ON properties
WHEN NEW.state!='ARCHIVED'
 AND (SELECT value_json FROM settings WHERE key='owner_listing_limit_enabled')='true'
 AND (SELECT COUNT(*) FROM properties WHERE owner_uid=NEW.owner_uid AND state!='ARCHIVED')
     >= COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='owner_free_quota'),5)
BEGIN
 SELECT CASE WHEN NOT EXISTS (
   SELECT 1 FROM subscriptions s JOIN plans p ON p.id=s.plan_id
   WHERE s.user_uid=NEW.owner_uid AND s.status='ACTIVE'
    AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')
    AND s.allowance_used<s.allowance_total AND p.access_mode='LISTING_ALLOWANCE'
 ) THEN RAISE(ABORT,'LISTING_QUOTA_EXCEEDED') END;
END;

CREATE TRIGGER listing_allowance_charge_insert AFTER INSERT ON properties
WHEN NEW.state!='ARCHIVED'
 AND (SELECT value_json FROM settings WHERE key='owner_listing_limit_enabled')='true'
 AND (SELECT COUNT(*) FROM properties WHERE owner_uid=NEW.owner_uid AND state!='ARCHIVED')
     > COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='owner_free_quota'),5)
BEGIN
 UPDATE subscriptions SET allowance_used=allowance_used+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
 WHERE id=(
   SELECT s.id FROM subscriptions s JOIN plans p ON p.id=s.plan_id
   WHERE s.user_uid=NEW.owner_uid AND s.status='ACTIVE'
    AND s.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now')
    AND s.allowance_used<s.allowance_total AND p.access_mode='LISTING_ALLOWANCE'
   ORDER BY s.expires_at,s.id LIMIT 1
 );
END;
