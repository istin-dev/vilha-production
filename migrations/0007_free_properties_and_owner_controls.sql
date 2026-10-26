-- Free access model: instead of "5 unlocks per account" (which fake accounts could multiply),
-- signed-in members can view the same fixed set of free properties. Admins choose the set;
-- if none are chosen, the most recently published properties are used.
ALTER TABLE properties ADD COLUMN free_preview INTEGER NOT NULL DEFAULT 0 CHECK(free_preview IN (0,1));
CREATE INDEX idx_properties_free ON properties(state, free_preview, approved_at);

-- Admin can stop a member from listing properties without blocking their whole account.
ALTER TABLE users ADD COLUMN listing_restricted INTEGER NOT NULL DEFAULT 0 CHECK(listing_restricted IN (0,1));

-- Owner listing limit is off by default (unlimited free listing). Admins can enable it later
-- together with paid owner plans.
INSERT INTO settings(key,value_json,updated_at) VALUES ('owner_listing_limit_enabled','false',datetime('now'))
ON CONFLICT(key) DO NOTHING;

UPDATE plans SET description='Signed-in members can view full details and owner contact for the free-to-view properties.', updated_at=datetime('now')
WHERE id='free-explorer';

-- Only houses and land are offered. Existing apartment listings are treated as houses.
UPDATE properties SET property_type='House', updated_at=datetime('now') WHERE property_type='Apartment';
