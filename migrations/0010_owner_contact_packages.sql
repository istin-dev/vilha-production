-- Preserve historical purchase terms; all new packages count unique owners.
ALTER TABLE plans ADD COLUMN contact_limit INTEGER;
ALTER TABLE payments ADD COLUMN purchased_name TEXT;
ALTER TABLE payments ADD COLUMN purchased_mode TEXT;
ALTER TABLE payments ADD COLUMN purchased_days INTEGER;
ALTER TABLE payments ADD COLUMN purchased_limit INTEGER;
UPDATE payments SET purchased_name=(SELECT name FROM plans WHERE id=plan_id),
 purchased_mode=(SELECT access_mode FROM plans WHERE id=plan_id),
 purchased_days=(SELECT duration_days FROM plans WHERE id=plan_id),
 purchased_limit=(SELECT listing_allowance FROM plans WHERE id=plan_id);
ALTER TABLE subscriptions ADD COLUMN purchased_name TEXT;
ALTER TABLE subscriptions ADD COLUMN purchased_mode TEXT;
UPDATE subscriptions SET purchased_name=(SELECT name FROM plans WHERE id=plan_id),
 purchased_mode=(SELECT access_mode FROM plans WHERE id=plan_id);

CREATE TABLE contact_passes (
 id TEXT PRIMARY KEY,
 user_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 subscription_id TEXT UNIQUE REFERENCES subscriptions(id),
 contact_limit INTEGER NOT NULL CHECK(contact_limit>0),
 validity_days INTEGER NOT NULL CHECK(validity_days>0),
 starts_at TEXT,
 expires_at TEXT,
 created_at TEXT NOT NULL
);
CREATE INDEX idx_contact_passes_user ON contact_passes(user_uid,expires_at);
CREATE TABLE owner_contact_grants (
 pass_id TEXT NOT NULL REFERENCES contact_passes(id),
 owner_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 created_at TEXT NOT NULL,
 PRIMARY KEY(pass_id,owner_uid)
);
ALTER TABLE property_images ADD COLUMN category TEXT NOT NULL DEFAULT 'OTHER';
ALTER TABLE property_images ADD COLUMN free_visible INTEGER CHECK(free_visible IN (0,1));
ALTER TABLE properties ADD COLUMN private_latitude REAL;
ALTER TABLE properties ADD COLUMN private_longitude REAL;

INSERT INTO settings(key,value_json,updated_at) VALUES
 ('free_photo_count','1',datetime('now')),
 ('intro_validity_days','30',datetime('now'))
ON CONFLICT(key) DO NOTHING;
-- Four one-time contacts; validity starts at the first successful unlock.
UPDATE plans SET active=0 WHERE access_mode IN ('LIMITED_PROPERTIES','UNLIMITED_PROPERTIES');
INSERT INTO plans(id,name,description,price_minor,currency,listing_allowance,duration_days,active,created_at,updated_at,access_mode,contact_limit) VALUES
 ('contact-1','1-Day Plan','Contact up to 2 unique owners over 24 hours.',4900,'INR',1,1,1,datetime('now'),datetime('now'),'OWNER_CONTACTS',2),
 ('contact-3','3-Day Plan','Contact up to 5 unique owners over 72 hours.',9900,'INR',1,3,1,datetime('now'),datetime('now'),'OWNER_CONTACTS',5),
 ('contact-5','5-Day Plan','Contact up to 8 unique owners over 5 days.',14900,'INR',1,5,1,datetime('now'),datetime('now'),'OWNER_CONTACTS',8),
 ('contact-10','10-Day Plan','Contact up to 15 unique owners over 10 days.',24900,'INR',1,10,1,datetime('now'),datetime('now'),'OWNER_CONTACTS',15),
 ('contact-15','15-Day Plan','Contact up to 20 unique owners over 15 days.',34900,'INR',1,15,1,datetime('now'),datetime('now'),'OWNER_CONTACTS',20);
