-- Privacy minimization: no stable IP fingerprints are needed for support records.
UPDATE contact_messages SET ip_hash=NULL WHERE ip_hash IS NOT NULL;
ALTER TABLE contact_messages ADD COLUMN retention_hold INTEGER NOT NULL DEFAULT 0 CHECK(retention_hold IN (0,1));
-- Existing records may concern disputes. Release these holds explicitly after review.
UPDATE contact_messages SET retention_hold=1;
INSERT INTO settings(key,value_json,updated_at) VALUES('contact_retention_days','365',strftime('%Y-%m-%dT%H:%M:%fZ','now')) ON CONFLICT(key) DO NOTHING;
CREATE INDEX contact_retention ON contact_messages(retention_hold,updated_at);
