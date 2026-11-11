-- Owner pack: when an admin enables it, a new listing needs a paid pack at its final submit.
-- Existing listings, payments and allowances are unchanged, and the feature starts switched off.
ALTER TABLE properties ADD COLUMN first_submitted_at TEXT;
ALTER TABLE properties ADD COLUMN owner_pack_subscription_id TEXT;

-- Anything already sent for review is never charged, even if it is a draft again right now.
UPDATE properties SET first_submitted_at=COALESCE(approved_at,updated_at)
WHERE state!='DRAFT' OR approved_at IS NOT NULL OR EXISTS(
  SELECT 1 FROM audit_logs a WHERE a.target_type='property' AND a.target_id=properties.id AND a.action IN ('PROPERTY_APPROVED','PROPERTY_REJECTED'));

CREATE TRIGGER properties_first_submitted_update AFTER UPDATE OF state ON properties
WHEN NEW.state='PENDING_REVIEW' AND NEW.first_submitted_at IS NULL
BEGIN
 UPDATE properties SET first_submitted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id;
END;

CREATE TRIGGER properties_first_submitted_insert AFTER INSERT ON properties
WHEN NEW.state='PENDING_REVIEW' AND NEW.first_submitted_at IS NULL
BEGIN
 UPDATE properties SET first_submitted_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id;
END;

-- A listing can be linked to a pack only once, so one listing can use only one allowance.
CREATE TRIGGER owner_pack_charge AFTER UPDATE OF owner_pack_subscription_id ON properties
WHEN OLD.owner_pack_subscription_id IS NULL AND NEW.owner_pack_subscription_id IS NOT NULL
BEGIN
 UPDATE subscriptions SET allowance_used=allowance_used+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
 WHERE id=NEW.owner_pack_subscription_id AND allowance_used<allowance_total;
END;
