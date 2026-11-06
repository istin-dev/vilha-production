-- Admin tools: listing reports from visitors, daily listing view counts, admin-granted promotions,
-- and indexes for server-side search/pagination in the admin console.

-- Visitors report a published listing (fake, scam, already sold, wrong details). Reviewed by admins.
CREATE TABLE listing_reports (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  reporter_uid TEXT REFERENCES users(firebase_uid),
  reason TEXT NOT NULL CHECK(reason IN ('FAKE','SCAM','SOLD','WRONG_DETAILS','DUPLICATE','OTHER')),
  details TEXT NOT NULL DEFAULT '' CHECK(length(details)<=1000),
  contact TEXT CHECK(contact IS NULL OR length(contact)<=120),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ('OPEN','RESOLVED','DISMISSED')),
  resolution_note TEXT CHECK(resolution_note IS NULL OR length(resolution_note)<=500),
  resolved_by_uid TEXT REFERENCES users(firebase_uid),
  resolved_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_listing_reports_status ON listing_reports(status,created_at);
CREATE INDEX idx_listing_reports_property ON listing_reports(property_id,status);

-- Public page views per listing per day (India date). Owners and admins viewing are not counted.
CREATE TABLE property_views (
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0 CHECK(views>=0),
  PRIMARY KEY(property_id,day)
);

-- Featured/Promoted periods granted by an admin (goodwill or sold offline). Kept separately from
-- referral rewards so cancelling one never removes the other's days.
CREATE TABLE admin_promotions (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  promotion_type TEXT NOT NULL CHECK(promotion_type IN ('FEATURED_LISTING','PROMOTED_LISTING')),
  days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 365),
  ends_at TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=300),
  created_by_uid TEXT NOT NULL REFERENCES users(firebase_uid),
  created_at TEXT NOT NULL,
  cancelled_at TEXT,
  cancelled_by_uid TEXT REFERENCES users(firebase_uid)
);
CREATE INDEX idx_admin_promotions_property ON admin_promotions(property_id,promotion_type,cancelled_at);

CREATE INDEX IF NOT EXISTS idx_users_created ON users(created_at);
CREATE INDEX IF NOT EXISTS idx_payments_created ON payments(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
