ALTER TABLE plans ADD COLUMN access_mode TEXT NOT NULL DEFAULT 'LISTING_ALLOWANCE';
ALTER TABLE plans ADD COLUMN property_access_limit INTEGER;

CREATE TABLE property_access_grants (
  user_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_uid, property_id)
);

CREATE INDEX idx_property_access_user ON property_access_grants(user_uid, created_at);

INSERT INTO settings(key,value_json,updated_at) VALUES
  ('customer_free_unlocks', '5', datetime('now'))
ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at;

UPDATE plans SET active=0, updated_at=datetime('now');
INSERT INTO plans(id,name,description,price_minor,currency,listing_allowance,duration_days,active,created_at,updated_at,access_mode,property_access_limit) VALUES
  ('free-explorer','Free Explorer','Five lifetime property-detail unlocks for every registered account.',0,'INR',1,36500,1,datetime('now'),datetime('now'),'LIMITED_PROPERTIES',5),
  ('silver','Silver','Unlimited property details and owner contact for 7 days.',9900,'INR',1,7,1,datetime('now'),datetime('now'),'UNLIMITED_PROPERTIES',NULL),
  ('gold','Gold','Unlimited property details and owner contact for 30 days.',19900,'INR',1,30,1,datetime('now'),datetime('now'),'UNLIMITED_PROPERTIES',NULL),
  ('platinum','Platinum','Unlimited property details and owner contact for 90 days.',49900,'INR',1,90,1,datetime('now'),datetime('now'),'UNLIMITED_PROPERTIES',NULL),
  ('diamond','Diamond','Unlimited property details and owner contact for 365 days.',99900,'INR',1,365,1,datetime('now'),datetime('now'),'UNLIMITED_PROPERTIES',NULL)
ON CONFLICT(id) DO UPDATE SET name=excluded.name,description=excluded.description,price_minor=excluded.price_minor,duration_days=excluded.duration_days,active=1,updated_at=excluded.updated_at,access_mode=excluded.access_mode,property_access_limit=excluded.property_access_limit;
