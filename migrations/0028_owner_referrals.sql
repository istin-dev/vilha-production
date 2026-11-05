-- Owner referral & rewards. See docs/REFERRALS.md.

-- One referral code per owner.
CREATE TABLE owner_referral_codes (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL UNIQUE REFERENCES users(firebase_uid),
  referral_code TEXT NOT NULL UNIQUE CHECK(referral_code GLOB 'VILHA[A-Z0-9]*' AND length(referral_code) BETWEEN 9 AND 14),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1)),
  created_at TEXT NOT NULL
);

-- A referred account belongs to exactly one referrer, recorded at registration.
-- PENDING: registered, waiting for an approved listing. ELIGIBLE: has an approved listing,
-- waiting for admin review. APPROVED: counted. REJECTED: not counted (reason required).
CREATE TABLE owner_referrals (
  id TEXT PRIMARY KEY,
  referrer_uid TEXT NOT NULL REFERENCES users(firebase_uid),
  referred_uid TEXT NOT NULL UNIQUE REFERENCES users(firebase_uid),
  referral_code TEXT NOT NULL,
  registered_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ELIGIBLE','APPROVED','REJECTED')),
  status_reason TEXT CHECK(status_reason IS NULL OR length(status_reason) <= 500),
  eligible_at TEXT,
  decided_at TEXT,
  decided_by_uid TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(referrer_uid <> referred_uid),
  CHECK(status <> 'REJECTED' OR status_reason IS NOT NULL)
);
CREATE INDEX idx_owner_referrals_referrer ON owner_referrals(referrer_uid, status);

-- Admin-configurable milestones.
CREATE TABLE referral_milestones (
  id TEXT PRIMARY KEY,
  referrals_required INTEGER NOT NULL UNIQUE CHECK(referrals_required BETWEEN 1 AND 1000),
  reward_type TEXT NOT NULL CHECK(reward_type IN ('PROMOTED_LISTING','FEATURED_LISTING')),
  promotion_days INTEGER NOT NULL CHECK(promotion_days BETWEEN 1 AND 365),
  redeem_within_days INTEGER CHECK(redeem_within_days IS NULL OR redeem_within_days BETWEEN 1 AND 3650),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
INSERT INTO referral_milestones(id,referrals_required,reward_type,promotion_days,redeem_within_days,active,created_at,updated_at) VALUES
  ('milestone-3',3,'PROMOTED_LISTING',15,90,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('milestone-5',5,'FEATURED_LISTING',30,90,1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),strftime('%Y-%m-%dT%H:%M:%fZ','now'));

-- Rewards: at most one per owner per milestone. Terms are copied at issue time.
CREATE TABLE owner_rewards (
  id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL REFERENCES users(firebase_uid),
  milestone_id TEXT NOT NULL REFERENCES referral_milestones(id),
  referrals_required INTEGER NOT NULL,
  reward_type TEXT NOT NULL CHECK(reward_type IN ('PROMOTED_LISTING','FEATURED_LISTING')),
  promotion_days INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK(status IN ('AVAILABLE','REDEEMED','EXPIRED','REVOKED')),
  earned_at TEXT NOT NULL,
  expires_at TEXT,
  redeemed_property_id TEXT,
  redeemed_at TEXT,
  promotion_ends_at TEXT,
  revoked_reason TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE(owner_uid, milestone_id),
  CHECK(status <> 'REDEEMED' OR (redeemed_property_id IS NOT NULL AND redeemed_at IS NOT NULL))
);
CREATE INDEX idx_owner_rewards_owner ON owner_rewards(owner_uid, status);

-- Promotion windows on listings (ISO timestamps; active while in the future).
ALTER TABLE properties ADD COLUMN promoted_until TEXT;
ALTER TABLE properties ADD COLUMN featured_until TEXT;
