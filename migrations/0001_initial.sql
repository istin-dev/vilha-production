PRAGMA foreign_keys = ON;

CREATE TABLE users (
  firebase_uid TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL CHECK(length(display_name) BETWEEN 1 AND 120),
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK(role IN ('CUSTOMER','OWNER','ADMIN')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','BLOCKED')),
  sessions_valid_after INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE properties (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 5 AND 120),
  description TEXT NOT NULL CHECK(length(description) BETWEEN 20 AND 5000),
  purpose TEXT NOT NULL CHECK(purpose IN ('SALE','RENT')),
  property_type TEXT NOT NULL CHECK(property_type IN ('Apartment','House','Plot','Commercial')),
  price_minor INTEGER NOT NULL CHECK(price_minor > 0),
  bedrooms INTEGER CHECK(bedrooms BETWEEN 0 AND 20),
  bathrooms INTEGER CHECK(bathrooms BETWEEN 0 AND 20),
  area_sqft INTEGER NOT NULL CHECK(area_sqft > 0),
  locality TEXT NOT NULL CHECK(length(locality) BETWEEN 2 AND 100),
  district TEXT NOT NULL CHECK(length(district) BETWEEN 2 AND 100),
  private_address TEXT NOT NULL CHECK(length(private_address) BETWEEN 5 AND 500),
  furnishing TEXT,
  state TEXT NOT NULL DEFAULT 'DRAFT' CHECK(state IN ('DRAFT','PENDING_REVIEW','APPROVED','REJECTED','ARCHIVED')),
  rejection_reason TEXT,
  is_premium INTEGER NOT NULL DEFAULT 0 CHECK(is_premium IN (0,1)),
  approved_at TEXT,
  published_revision INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE property_images (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  owner_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  staging_key TEXT NOT NULL UNIQUE,
  public_key TEXT UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK(sort_order >= 0),
  content_type TEXT NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp')),
  bytes INTEGER NOT NULL CHECK(bytes > 0),
  width INTEGER,
  height INTEGER,
  status TEXT NOT NULL DEFAULT 'STAGED' CHECK(status IN ('STAGED','PUBLISHED','DELETED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE favourites (
  user_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_uid, property_id)
);

CREATE TABLE enquiries (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE RESTRICT,
  customer_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  owner_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  message TEXT NOT NULL CHECK(length(message) BETWEEN 10 AND 2000),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','REPLIED','CLOSED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  price_minor INTEGER NOT NULL CHECK(price_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency = 'INR'),
  listing_allowance INTEGER NOT NULL CHECK(listing_allowance > 0),
  duration_days INTEGER NOT NULL CHECK(duration_days > 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE subscriptions (
  id TEXT PRIMARY KEY,
  user_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
  payment_id TEXT UNIQUE,
  allowance_total INTEGER NOT NULL CHECK(allowance_total > 0),
  allowance_used INTEGER NOT NULL DEFAULT 0 CHECK(allowance_used >= 0 AND allowance_used <= allowance_total),
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ACTIVE','EXPIRED','REFUNDED')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  user_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE RESTRICT,
  razorpay_order_id TEXT NOT NULL UNIQUE,
  razorpay_payment_id TEXT UNIQUE,
  amount_minor INTEGER NOT NULL CHECK(amount_minor > 0),
  currency TEXT NOT NULL CHECK(currency = 'INR'),
  status TEXT NOT NULL CHECK(status IN ('CREATED','AUTHORIZED','CAPTURED','FAILED','REFUNDED')),
  receipt TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE payment_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  payment_id TEXT,
  payload_sha256 TEXT NOT NULL,
  processing_status TEXT NOT NULL CHECK(processing_status IN ('RECEIVED','PROCESSED','IGNORED','FAILED')),
  error_redacted TEXT,
  received_at TEXT NOT NULL,
  processed_at TEXT
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_uid TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  ip_hash TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by_uid TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_properties_public ON properties(state, district, locality, purpose, property_type, price_minor, created_at);
CREATE INDEX idx_properties_owner ON properties(owner_uid, state, updated_at);
CREATE INDEX idx_images_property ON property_images(property_id, status, sort_order);
CREATE INDEX idx_enquiries_customer ON enquiries(customer_uid, created_at);
CREATE INDEX idx_enquiries_owner ON enquiries(owner_uid, created_at);
CREATE INDEX idx_subscriptions_entitlement ON subscriptions(user_uid, status, expires_at);
CREATE INDEX idx_payments_user ON payments(user_uid, created_at);
CREATE INDEX idx_audit_created ON audit_logs(created_at);

INSERT INTO settings(key,value_json,updated_at) VALUES
 ('district', '"CLIENT_DISTRICT"', datetime('now')),
 ('owner_free_quota', '2', datetime('now')),
 ('max_property_images', '12', datetime('now')),
 ('max_upload_bytes', '8388608', datetime('now'));
