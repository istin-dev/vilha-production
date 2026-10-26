-- Derived locally by applying migrations 0001-0021 to in-memory SQLite; not a production export.

CREATE TABLE account_deletions (
 user_uid TEXT PRIMARY KEY,
 requested_by_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 completed_by_uid TEXT REFERENCES users(firebase_uid),
 state TEXT NOT NULL DEFAULT 'PENDING' CHECK(state IN ('PENDING','COMPLETE')),
 requested_at TEXT NOT NULL,
 completed_at TEXT,
 replacement_email TEXT NOT NULL UNIQUE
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

CREATE TABLE cashfree_refunds (
 cf_refund_id TEXT PRIMARY KEY,
 payment_id TEXT NOT NULL REFERENCES payments(id),
 cf_payment_id TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(amount_minor>0),
 created_at TEXT NOT NULL
);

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

CREATE TABLE credit_adjustment_spends (
 adjustment_id TEXT NOT NULL REFERENCES credit_adjustments(id),
 lot_id TEXT NOT NULL REFERENCES credit_lots(id),
 amount INTEGER NOT NULL CHECK(amount>0),
 PRIMARY KEY(adjustment_id,lot_id)
);

CREATE TABLE credit_adjustments (
 id TEXT PRIMARY KEY,
 user_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 actor_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 delta INTEGER NOT NULL CHECK(typeof(delta)='integer' AND delta BETWEEN -1000 AND 1000 AND delta!=0),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 500),
 created_at TEXT NOT NULL
);

CREATE TABLE credit_lots (
 id TEXT PRIMARY KEY,user_uid TEXT NOT NULL REFERENCES users(firebase_uid),payment_id TEXT UNIQUE REFERENCES payments(id),
 source TEXT NOT NULL CHECK(source IN ('INITIAL','PURCHASE')),total INTEGER NOT NULL CHECK(total>=0),remaining INTEGER NOT NULL CHECK(remaining>=0 AND remaining<=total),
 expires_at TEXT,revoked_at TEXT,created_at TEXT NOT NULL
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

CREATE TABLE favourites (
  user_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_uid, property_id)
);

CREATE TABLE free_owner_contacts (
  owner_uid TEXT PRIMARY KEY REFERENCES users(firebase_uid) ON DELETE CASCADE,
  selected_by_uid TEXT REFERENCES users(firebase_uid),
  created_at TEXT NOT NULL
);

CREATE TABLE owner_contact_grants (
 pass_id TEXT NOT NULL REFERENCES contact_passes(id),
 owner_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 created_at TEXT NOT NULL,
 PRIMARY KEY(pass_id,owner_uid)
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
, purchased_name TEXT, purchased_mode TEXT, purchased_days INTEGER, purchased_limit INTEGER, access_revoked_at TEXT, provider TEXT NOT NULL DEFAULT 'RAZORPAY' CHECK(provider IN ('RAZORPAY','CASHFREE')), provider_order_id TEXT, provider_payment_id TEXT, cashfree_mode TEXT CHECK(cashfree_mode IN ('sandbox','production')), provider_checked_at TEXT, refunded_minor INTEGER NOT NULL DEFAULT 0 CHECK(refunded_minor>=0));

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
, access_mode TEXT NOT NULL DEFAULT 'LISTING_ALLOWANCE', property_access_limit INTEGER, contact_limit INTEGER, archived_at TEXT, credit_limit INTEGER);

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
, free_preview INTEGER NOT NULL DEFAULT 0 CHECK(free_preview IN (0,1)), facing TEXT CHECK(facing IS NULL OR facing IN ('NORTH','SOUTH','EAST','WEST')), open_sides TEXT CHECK(open_sides IS NULL OR (length(open_sides) BETWEEN 4 AND 21 AND open_sides NOT GLOB '*[^A-Z,]*')), available_from TEXT CHECK(available_from IS NULL OR available_from GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'), deposit_minor INTEGER CHECK(deposit_minor IS NULL OR (deposit_minor >= 0 AND deposit_minor <= 100000000000)), tenant_preference TEXT CHECK(tenant_preference IS NULL OR tenant_preference IN ('FAMILY','BACHELORS','ANYONE')), pets_allowed INTEGER CHECK(pets_allowed IS NULL OR pets_allowed IN (0,1)), property_age TEXT CHECK(property_age IS NULL OR property_age IN ('UNDER_1','1_5','5_10','10_PLUS')), floor_number INTEGER CHECK(floor_number IS NULL OR floor_number BETWEEN 0 AND 50), parking TEXT CHECK(parking IS NULL OR parking IN ('NONE','BIKE','CAR_BIKE')), amenities TEXT CHECK(amenities IS NULL OR (length(amenities) BETWEEN 4 AND 40 AND amenities NOT GLOB '*[^A-Z_,]*')), nearby TEXT CHECK(nearby IS NULL OR (length(nearby) <= 200 AND json_valid(nearby))), private_latitude REAL, private_longitude REAL, credit_cost INTEGER NOT NULL DEFAULT 1 CHECK(credit_cost BETWEEN 1 AND 1000), land_type TEXT CHECK(land_type IN ('RESIDENTIAL','AGRICULTURAL','COMMERCIAL')), road_access TEXT CHECK(road_access IN ('PUBLIC_ROAD','PRIVATE_ROAD','NO_ACCESS','UNKNOWN')), road_width_ft REAL CHECK(road_width_ft>0 AND road_width_ft<=1000), plot_length_ft REAL CHECK(plot_length_ft>0 AND plot_length_ft<=100000), plot_width_ft REAL CHECK(plot_width_ft>0 AND plot_width_ft<=100000), land_facing TEXT CHECK(land_facing IN ('NORTH','NORTH_EAST','EAST','SOUTH_EAST','SOUTH','SOUTH_WEST','WEST','NORTH_WEST')), land_open_sides INTEGER CHECK(land_open_sides BETWEEN 1 AND 4), land_open_directions TEXT, boundary_type TEXT CHECK(boundary_type IN ('NONE','WALL','FENCING','BOTH','UNKNOWN')), approval_status TEXT CHECK(approval_status IN ('DTCP','CMDA','OTHER','NOT_APPROVED','UNKNOWN')), electricity_status TEXT CHECK(electricity_status IN ('AVAILABLE','NEARBY','NOT_AVAILABLE','UNKNOWN')), water_status TEXT CHECK(water_status IN ('AVAILABLE','NEARBY','NOT_AVAILABLE','UNKNOWN')), land_area_value REAL CHECK(land_area_value>0), land_area_unit TEXT CHECK(land_area_unit IN ('SQFT','CENTS','ACRES')));

CREATE TABLE property_access_grants (
  user_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE CASCADE,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_uid, property_id)
);

CREATE TABLE property_credit_spends (
 user_uid TEXT NOT NULL,property_id TEXT NOT NULL,lot_id TEXT NOT NULL REFERENCES credit_lots(id),amount INTEGER NOT NULL CHECK(amount>0),created_at TEXT NOT NULL,
 PRIMARY KEY(user_uid,property_id,lot_id),FOREIGN KEY(user_uid,property_id) REFERENCES property_unlocks(user_uid,property_id) ON DELETE CASCADE
);

CREATE TABLE property_image_data (
  image_id TEXT PRIMARY KEY REFERENCES property_images(id) ON DELETE CASCADE,
  data BLOB NOT NULL CHECK(length(data) <= 1500000),
  created_at TEXT NOT NULL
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
, category TEXT NOT NULL DEFAULT 'OTHER', free_visible INTEGER CHECK(free_visible IN (0,1)));

CREATE TABLE property_reunlock_spends (
 user_uid TEXT NOT NULL,property_id TEXT NOT NULL,unlock_version INTEGER NOT NULL,
 lot_id TEXT NOT NULL REFERENCES credit_lots(id),amount INTEGER NOT NULL CHECK(amount>0),
 PRIMARY KEY(user_uid,property_id,unlock_version,lot_id),
 FOREIGN KEY(user_uid,property_id,unlock_version) REFERENCES property_unlock_events(user_uid,property_id,unlock_version) ON DELETE CASCADE
);

CREATE TABLE property_unlock_events (
 user_uid TEXT NOT NULL,property_id TEXT NOT NULL,unlock_version INTEGER NOT NULL,
 credits_spent INTEGER NOT NULL CHECK(credits_spent>=0),unlocked_at TEXT NOT NULL,locked_at TEXT,
 PRIMARY KEY(user_uid,property_id,unlock_version),
 FOREIGN KEY(user_uid,property_id) REFERENCES property_unlocks(user_uid,property_id) ON DELETE CASCADE
);

CREATE TABLE property_unlocks (
 user_uid TEXT NOT NULL REFERENCES users(firebase_uid),property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
 credits_spent INTEGER NOT NULL CHECK(credits_spent>=0),created_at TEXT NOT NULL, locked_at TEXT, locked_by_uid TEXT REFERENCES users(firebase_uid), last_unlocked_at TEXT, unlock_version INTEGER NOT NULL DEFAULT 1 CHECK(unlock_version>=1), unlocked_by_uid TEXT REFERENCES users(firebase_uid),PRIMARY KEY(user_uid,property_id)
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by_uid TEXT,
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
, purchased_name TEXT, purchased_mode TEXT);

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
, listing_restricted INTEGER NOT NULL DEFAULT 0 CHECK(listing_restricted IN (0,1)));

CREATE INDEX cashfree_refunds_payment ON cashfree_refunds(payment_id);

CREATE INDEX credit_adjustments_user ON credit_adjustments(user_uid,created_at);

CREATE INDEX credit_lots_user ON credit_lots(user_uid,expires_at);

CREATE INDEX idx_audit_created ON audit_logs(created_at);

CREATE INDEX idx_contact_passes_user ON contact_passes(user_uid,expires_at);

CREATE INDEX idx_contact_status ON contact_messages(status, created_at);

CREATE INDEX idx_enquiries_customer ON enquiries(customer_uid, created_at);

CREATE INDEX idx_enquiries_owner ON enquiries(owner_uid, created_at);

CREATE INDEX idx_images_property ON property_images(property_id, status, sort_order);

CREATE INDEX idx_land_type_access ON properties(property_type,state,land_type,road_access);

CREATE INDEX idx_payments_user ON payments(user_uid, created_at);

CREATE INDEX idx_properties_free ON properties(state, free_preview, approved_at);

CREATE INDEX idx_properties_owner ON properties(owner_uid, state, updated_at);

CREATE INDEX idx_properties_public ON properties(state, district, locality, purpose, property_type, price_minor, created_at);

CREATE INDEX idx_properties_public_order ON properties(state, is_premium, created_at);

CREATE INDEX idx_properties_public_price ON properties(state, price_minor);

CREATE INDEX idx_properties_rent_terms ON properties(state, purpose, tenant_preference, pets_allowed);

CREATE INDEX idx_property_access_user ON property_access_grants(user_uid, created_at);

CREATE INDEX idx_subscriptions_entitlement ON subscriptions(user_uid, status, expires_at);

CREATE UNIQUE INDEX initial_credits_once ON credit_lots(user_uid) WHERE source='INITIAL';

CREATE UNIQUE INDEX payment_provider_order ON payments(provider,provider_order_id);

CREATE UNIQUE INDEX payment_provider_payment ON payments(provider,provider_payment_id) WHERE provider_payment_id IS NOT NULL;

CREATE TRIGGER account_deletion_completed AFTER UPDATE OF state ON account_deletions
WHEN OLD.state='PENDING' AND NEW.state='COMPLETE' BEGIN
 UPDATE users SET email=NEW.replacement_email,display_name='Deleted user',phone=NULL,status='BLOCKED',listing_restricted=1,updated_at=NEW.completed_at WHERE firebase_uid=NEW.user_uid;
 UPDATE credit_lots SET revoked_at=COALESCE(revoked_at,NEW.completed_at) WHERE user_uid=NEW.user_uid;
 DELETE FROM favourites WHERE user_uid=NEW.user_uid;
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.completed_by_uid,'USER_DELETED','user',NEW.user_uid,
 json_object('firebaseDeleted',json('true'),'profileAnonymized',json('true'),'historyRetained',json('true')),NEW.completed_at);
END;

CREATE TRIGGER account_deletion_started AFTER INSERT ON account_deletions BEGIN
 UPDATE users SET status='BLOCKED',listing_restricted=1,updated_at=NEW.requested_at WHERE firebase_uid=NEW.user_uid;
 UPDATE properties SET state='ARCHIVED',updated_at=NEW.requested_at WHERE owner_uid=NEW.user_uid;
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.requested_by_uid,'USER_DELETION_STARTED','user',NEW.user_uid,NEW.requested_at);
END;

CREATE TRIGGER admin_credit_add AFTER INSERT ON credit_adjustments WHEN NEW.delta>0 BEGIN
 INSERT INTO credit_lots(id,user_uid,source,total,remaining,created_at)
 VALUES('initial-'||NEW.user_uid,NEW.user_uid,'INITIAL',NEW.delta,NEW.delta,NEW.created_at)
 ON CONFLICT(user_uid) WHERE source='INITIAL' DO UPDATE SET
 total=CASE WHEN credit_lots.revoked_at IS NULL AND credit_lots.expires_at IS NULL THEN credit_lots.total+NEW.delta ELSE NEW.delta END,
 remaining=CASE WHEN credit_lots.revoked_at IS NULL AND credit_lots.expires_at IS NULL THEN credit_lots.remaining+NEW.delta ELSE NEW.delta END,
 expires_at=NULL,revoked_at=NULL;
END;

CREATE TRIGGER admin_credit_audit AFTER INSERT ON credit_adjustments BEGIN
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES('credit-adjustment-'||NEW.id,NEW.actor_uid,CASE WHEN NEW.delta>0 THEN 'CREDITS_ADDED' ELSE 'CREDITS_REMOVED' END,'user',NEW.user_uid,json_object('credits',NEW.delta,'reason',NEW.reason),NEW.created_at);
END;

CREATE TRIGGER admin_credit_balance BEFORE INSERT ON credit_adjustments
WHEN NEW.delta<0 AND NOT EXISTS(SELECT 1 FROM credit_adjustments WHERE id=NEW.id)
AND -NEW.delta>COALESCE((SELECT SUM(remaining) FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0)
BEGIN SELECT RAISE(ABORT,'INSUFFICIENT_ADJUSTMENT_CREDITS'); END;

CREATE TRIGGER admin_credit_debit AFTER INSERT ON credit_adjustment_spends BEGIN
 UPDATE credit_lots SET remaining=remaining-NEW.amount WHERE id=NEW.lot_id;
END;

CREATE TRIGGER admin_credit_remove AFTER INSERT ON credit_adjustments WHEN NEW.delta<0 BEGIN
 INSERT INTO credit_adjustment_spends(adjustment_id,lot_id,amount)
 SELECT NEW.id,id,MIN(remaining,-NEW.delta-prior) FROM (
 SELECT id,remaining,COALESCE(SUM(remaining) OVER(ORDER BY COALESCE(expires_at,'9999'),id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior
 FROM credit_lots WHERE user_uid=NEW.user_uid AND remaining>0 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 ) WHERE -NEW.delta>prior;
END;

CREATE TRIGGER deleted_account_no_recreation BEFORE INSERT ON users
WHEN EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.firebase_uid)
BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;

CREATE TRIGGER deleted_account_revoke_new_credits AFTER INSERT ON credit_lots
WHEN EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.user_uid AND state='COMPLETE') BEGIN
 UPDATE credit_lots SET revoked_at=COALESCE(NEW.revoked_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id=NEW.id;
END;

CREATE TRIGGER deleted_owner_keep_archived BEFORE UPDATE OF state ON properties
WHEN NEW.state!='ARCHIVED' AND EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.owner_uid)
BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;

CREATE TRIGGER deleted_owner_no_new_listing BEFORE INSERT ON properties
WHEN EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.owner_uid)
BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;

CREATE TRIGGER deleted_profile_no_reactivation BEFORE UPDATE ON users
WHEN EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=NEW.firebase_uid AND (
 NEW.status!='BLOCKED' OR NEW.listing_restricted!=1 OR
 (d.state='COMPLETE' AND (NEW.email!=d.replacement_email OR NEW.display_name!='Deleted user' OR NEW.phone IS NOT NULL))
)) BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;

CREATE TRIGGER free_owner_contact_capacity BEFORE INSERT ON free_owner_contacts
WHEN NOT EXISTS(SELECT 1 FROM free_owner_contacts WHERE owner_uid=NEW.owner_uid)
AND (SELECT COUNT(*) FROM free_owner_contacts)>=COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='free_owner_contact_limit'),4)
BEGIN SELECT RAISE(ABORT,'FREE_OWNER_LIMIT'); END;

CREATE TRIGGER free_owner_contact_limit_reduction BEFORE UPDATE ON settings
WHEN NEW.key='free_owner_contact_limit' AND CAST(NEW.value_json AS INTEGER)<(SELECT COUNT(*) FROM free_owner_contacts)
BEGIN SELECT RAISE(ABORT,'FREE_OWNER_LIMIT_REDUCTION'); END;

CREATE TRIGGER new_user_property_credits AFTER INSERT ON users BEGIN
 INSERT INTO credit_lots(id,user_uid,source,total,remaining,created_at)
 SELECT 'initial-'||NEW.firebase_uid,NEW.firebase_uid,'INITIAL',CAST(value_json AS INTEGER),CAST(value_json AS INTEGER),NEW.created_at FROM settings WHERE key='initial_property_credits';
END;

CREATE TRIGGER property_admin_lock_audit AFTER UPDATE ON property_unlocks
WHEN OLD.locked_at IS NULL AND NEW.locked_at IS NOT NULL BEGIN
 UPDATE property_unlock_events SET locked_at=NEW.locked_at
 WHERE user_uid=NEW.user_uid AND property_id=NEW.property_id AND unlock_version=NEW.unlock_version;
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.locked_by_uid,'PROPERTY_LOCKED_FOR_USER','property_unlock',NEW.user_uid||':'||NEW.property_id,
 json_object('userUid',NEW.user_uid,'propertyId',NEW.property_id,'unlockVersion',NEW.unlock_version,'creditsRefunded',0),NEW.locked_at);
END;

CREATE TRIGGER property_admin_restore_audit AFTER UPDATE ON property_unlocks
WHEN OLD.locked_at IS NOT NULL AND NEW.locked_at IS NULL AND NEW.unlocked_by_uid IS NOT NULL BEGIN
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.unlocked_by_uid,'PROPERTY_ACCESS_RESTORED','property_unlock',NEW.user_uid||':'||NEW.property_id,
 json_object('userUid',NEW.user_uid,'propertyId',NEW.property_id,'unlockVersion',NEW.unlock_version,'creditsCharged',0,'creditsRefunded',0),NEW.last_unlocked_at);
END;

CREATE TRIGGER property_credit_allocation AFTER INSERT ON property_unlocks WHEN NEW.credits_spent>0 BEGIN
 INSERT INTO property_credit_spends(user_uid,property_id,lot_id,amount,created_at)
 SELECT NEW.user_uid,NEW.property_id,id,MIN(remaining,NEW.credits_spent-prior),NEW.created_at FROM (
 SELECT id,remaining,COALESCE(SUM(remaining) OVER(ORDER BY COALESCE(expires_at,'9999'),id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior
 FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND remaining>0 AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 ) WHERE NEW.credits_spent>prior;
END;

CREATE TRIGGER property_credit_balance BEFORE INSERT ON property_unlocks
WHEN NOT EXISTS(SELECT 1 FROM property_unlocks WHERE user_uid=NEW.user_uid AND property_id=NEW.property_id)
AND NEW.credits_spent>COALESCE((SELECT SUM(remaining) FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0)
BEGIN SELECT RAISE(ABORT,'INSUFFICIENT_PROPERTY_CREDITS'); END;

CREATE TRIGGER property_credit_debit AFTER INSERT ON property_credit_spends BEGIN
 UPDATE credit_lots SET remaining=remaining-NEW.amount WHERE id=NEW.lot_id;
END;

CREATE TRIGGER property_photo_limit BEFORE INSERT ON property_images
WHEN NEW.status!='DELETED' AND (SELECT COUNT(*) FROM property_images WHERE property_id=NEW.property_id AND status!='DELETED')>=MIN(10,COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='max_property_images'),10))
BEGIN SELECT RAISE(ABORT,'PHOTO_LIMIT'); END;

CREATE TRIGGER property_reunlock_allocate AFTER UPDATE ON property_unlocks
WHEN OLD.locked_at IS NOT NULL AND NEW.locked_at IS NULL BEGIN
 INSERT INTO property_unlock_events(user_uid,property_id,unlock_version,credits_spent,unlocked_at)
 VALUES(NEW.user_uid,NEW.property_id,NEW.unlock_version,NEW.credits_spent-OLD.credits_spent,NEW.last_unlocked_at);
 INSERT INTO property_reunlock_spends(user_uid,property_id,unlock_version,lot_id,amount)
 SELECT NEW.user_uid,NEW.property_id,NEW.unlock_version,id,MIN(remaining,NEW.credits_spent-OLD.credits_spent-prior) FROM (
 SELECT id,remaining,COALESCE(SUM(remaining) OVER(ORDER BY COALESCE(expires_at,'9999'),id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior
 FROM credit_lots WHERE user_uid=NEW.user_uid AND remaining>0 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 ) WHERE NEW.credits_spent-OLD.credits_spent>prior;
END;

CREATE TRIGGER property_reunlock_balance BEFORE UPDATE ON property_unlocks
WHEN OLD.locked_at IS NOT NULL AND NEW.locked_at IS NULL
AND NEW.credits_spent-OLD.credits_spent>COALESCE((SELECT SUM(remaining) FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0)
BEGIN SELECT RAISE(ABORT,'INSUFFICIENT_PROPERTY_CREDITS'); END;

CREATE TRIGGER property_reunlock_debit AFTER INSERT ON property_reunlock_spends BEGIN
 UPDATE credit_lots SET remaining=remaining-NEW.amount WHERE id=NEW.lot_id;
END;

CREATE TRIGGER property_unlock_history AFTER INSERT ON property_unlocks BEGIN
 UPDATE property_unlocks SET last_unlocked_at=NEW.created_at WHERE user_uid=NEW.user_uid AND property_id=NEW.property_id;
 INSERT INTO property_unlock_events(user_uid,property_id,unlock_version,credits_spent,unlocked_at)
 VALUES(NEW.user_uid,NEW.property_id,NEW.unlock_version,NEW.credits_spent,NEW.created_at);
END;