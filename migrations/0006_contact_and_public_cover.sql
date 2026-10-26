-- Contact form submissions (previously the contact form was not connected to anything).
CREATE TABLE contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 2 AND 120),
  email TEXT NOT NULL CHECK(length(email) BETWEEN 5 AND 254),
  phone TEXT,
  topic TEXT NOT NULL DEFAULT 'GENERAL' CHECK(topic IN ('GENERAL','LISTING','ACCOUNT','PAYMENT','REPORT')),
  message TEXT NOT NULL CHECK(length(message) BETWEEN 10 AND 3000),
  user_uid TEXT REFERENCES users(firebase_uid) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'NEW' CHECK(status IN ('NEW','HANDLED')),
  ip_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_contact_status ON contact_messages(status, created_at);

-- Public result ordering and approved-only lookups.
CREATE INDEX idx_properties_public_order ON properties(state, is_premium, created_at);
CREATE INDEX idx_properties_public_price ON properties(state, price_minor);

-- Whether the first approved photo is shown on public cards for locked listings.
INSERT INTO settings(key,value_json,updated_at) VALUES ('public_cover_photo','true',datetime('now'))
ON CONFLICT(key) DO NOTHING;
