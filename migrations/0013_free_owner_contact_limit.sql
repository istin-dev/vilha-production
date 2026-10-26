INSERT INTO settings(key,value_json,updated_at)
SELECT 'free_owner_contact_limit',CAST(MAX(4,(SELECT COUNT(*) FROM free_owner_contacts)) AS TEXT),datetime('now')
ON CONFLICT(key) DO NOTHING;

-- Enforce the cap atomically even when two administrators act concurrently.
CREATE TRIGGER free_owner_contact_capacity BEFORE INSERT ON free_owner_contacts
WHEN NOT EXISTS(SELECT 1 FROM free_owner_contacts WHERE owner_uid=NEW.owner_uid)
AND (SELECT COUNT(*) FROM free_owner_contacts)>=COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='free_owner_contact_limit'),4)
BEGIN SELECT RAISE(ABORT,'FREE_OWNER_LIMIT'); END;

CREATE TRIGGER free_owner_contact_limit_reduction BEFORE UPDATE ON settings
WHEN NEW.key='free_owner_contact_limit' AND CAST(NEW.value_json AS INTEGER)<(SELECT COUNT(*) FROM free_owner_contacts)
BEGIN SELECT RAISE(ABORT,'FREE_OWNER_LIMIT_REDUCTION'); END;
