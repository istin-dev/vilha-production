-- Safety ceilings are independent of commercial listing allowances.
-- Existing listings/photos are retained; only new allocations are constrained.
INSERT INTO settings(key,value_json,updated_at) VALUES
 ('max_owner_drafts','20',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('max_owner_listings','50',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('max_owner_upload_bytes','50000000',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 ('max_total_upload_bytes','350000000',strftime('%Y-%m-%dT%H:%M:%fZ','now'))
ON CONFLICT(key) DO NOTHING;
CREATE INDEX IF NOT EXISTS images_owner_storage ON property_images(owner_uid,id);
CREATE INDEX IF NOT EXISTS cashfree_reconciliation ON payments(provider,cashfree_mode,status,provider_checked_at);

CREATE TRIGGER owner_listing_safety_insert BEFORE INSERT ON properties BEGIN
 SELECT CASE WHEN NEW.state!='ARCHIVED' AND (SELECT COUNT(*) FROM properties WHERE owner_uid=NEW.owner_uid AND state!='ARCHIVED') >= COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_owner_listings'),50)
 THEN RAISE(ABORT,'OWNER_LISTING_SAFETY_LIMIT') END;
 SELECT CASE WHEN NEW.state IN ('DRAFT','REJECTED') AND (SELECT COUNT(*) FROM properties WHERE owner_uid=NEW.owner_uid AND state IN ('DRAFT','REJECTED')) >= COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_owner_drafts'),20)
 THEN RAISE(ABORT,'OWNER_DRAFT_SAFETY_LIMIT') END;
END;
CREATE TRIGGER owner_listing_safety_update BEFORE UPDATE OF state,owner_uid ON properties BEGIN
 SELECT CASE WHEN NEW.state!='ARCHIVED' AND (OLD.state='ARCHIVED' OR NEW.owner_uid!=OLD.owner_uid)
 AND (SELECT COUNT(*) FROM properties WHERE owner_uid=NEW.owner_uid AND state!='ARCHIVED' AND id!=NEW.id) >= COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_owner_listings'),50)
 THEN RAISE(ABORT,'OWNER_LISTING_SAFETY_LIMIT') END;
 SELECT CASE WHEN NEW.state IN ('DRAFT','REJECTED') AND (OLD.state NOT IN ('DRAFT','REJECTED') OR NEW.owner_uid!=OLD.owner_uid)
 AND (SELECT COUNT(*) FROM properties WHERE owner_uid=NEW.owner_uid AND state IN ('DRAFT','REJECTED') AND id!=NEW.id) >= COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_owner_drafts'),20)
 THEN RAISE(ABORT,'OWNER_DRAFT_SAFETY_LIMIT') END;
END;

CREATE TRIGGER photo_storage_safety_insert BEFORE INSERT ON property_image_data BEGIN
 SELECT CASE WHEN length(NEW.data)>1400000 THEN RAISE(ABORT,'UPLOAD_BODY_LIMIT') END;
 SELECT CASE WHEN length(NEW.data)+COALESCE((SELECT SUM(length(d.data)) FROM property_image_data d JOIN property_images i ON i.id=d.image_id WHERE i.owner_uid=(SELECT owner_uid FROM property_images WHERE id=NEW.image_id)),0) > COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_owner_upload_bytes'),50000000)
 THEN RAISE(ABORT,'OWNER_STORAGE_LIMIT') END;
 SELECT CASE WHEN length(NEW.data)+COALESCE((SELECT SUM(length(data)) FROM property_image_data),0) > COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_total_upload_bytes'),350000000)
 THEN RAISE(ABORT,'TOTAL_STORAGE_LIMIT') END;
END;
