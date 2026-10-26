ALTER TABLE properties ADD COLUMN credit_cost INTEGER NOT NULL DEFAULT 1 CHECK(credit_cost BETWEEN 1 AND 1000);
ALTER TABLE plans ADD COLUMN credit_limit INTEGER;
UPDATE plans SET credit_limit=contact_limit,access_mode='PROPERTY_CREDITS',description='Property unlock credits. Each property shows its cost before unlocking.' WHERE access_mode='OWNER_CONTACTS';
-- Freeze the previous implicit free set so its visible FREE labels survive the transition.
UPDATE properties SET free_preview=1 WHERE id IN (
 SELECT id FROM properties WHERE state='APPROVED' AND property_type IN ('House','Plot') AND NOT(property_type='Plot' AND purpose='RENT')
 ORDER BY approved_at DESC LIMIT COALESCE((SELECT CAST(value_json AS INTEGER) FROM settings WHERE key='customer_free_unlocks'),5)
) AND NOT EXISTS(SELECT 1 FROM properties WHERE state='APPROVED' AND free_preview=1);
INSERT INTO settings(key,value_json,updated_at) VALUES('initial_property_credits','4',datetime('now')) ON CONFLICT(key) DO NOTHING;

CREATE TABLE credit_lots (
 id TEXT PRIMARY KEY,user_uid TEXT NOT NULL REFERENCES users(firebase_uid),payment_id TEXT UNIQUE REFERENCES payments(id),
 source TEXT NOT NULL CHECK(source IN ('INITIAL','PURCHASE')),total INTEGER NOT NULL CHECK(total>=0),remaining INTEGER NOT NULL CHECK(remaining>=0 AND remaining<=total),
 expires_at TEXT,revoked_at TEXT,created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX initial_credits_once ON credit_lots(user_uid) WHERE source='INITIAL';
CREATE INDEX credit_lots_user ON credit_lots(user_uid,expires_at);
-- Existing sample accounts were explicitly reset: do not restore their introductory access.
INSERT INTO credit_lots(id,user_uid,source,total,remaining,created_at) SELECT 'initial-'||firebase_uid,firebase_uid,'INITIAL',0,0,datetime('now') FROM users;
INSERT INTO credit_lots(id,user_uid,payment_id,source,total,remaining,expires_at,created_at)
 SELECT 'purchase-'||s.payment_id,s.user_uid,s.payment_id,'PURCHASE',cp.contact_limit,MAX(0,cp.contact_limit-(SELECT COUNT(*) FROM owner_contact_grants g WHERE g.pass_id=cp.id)),cp.expires_at,cp.created_at
 FROM contact_passes cp JOIN subscriptions s ON s.id=cp.subscription_id JOIN payments pay ON pay.id=s.payment_id
 WHERE s.status='ACTIVE' AND cp.expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now') AND pay.access_revoked_at IS NULL;

CREATE TRIGGER new_user_property_credits AFTER INSERT ON users BEGIN
 INSERT INTO credit_lots(id,user_uid,source,total,remaining,created_at)
 SELECT 'initial-'||NEW.firebase_uid,NEW.firebase_uid,'INITIAL',CAST(value_json AS INTEGER),CAST(value_json AS INTEGER),NEW.created_at FROM settings WHERE key='initial_property_credits';
END;

CREATE TABLE property_unlocks (
 user_uid TEXT NOT NULL REFERENCES users(firebase_uid),property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
 credits_spent INTEGER NOT NULL CHECK(credits_spent>=0),created_at TEXT NOT NULL,PRIMARY KEY(user_uid,property_id)
);
CREATE TABLE property_credit_spends (
 user_uid TEXT NOT NULL,property_id TEXT NOT NULL,lot_id TEXT NOT NULL REFERENCES credit_lots(id),amount INTEGER NOT NULL CHECK(amount>0),created_at TEXT NOT NULL,
 PRIMARY KEY(user_uid,property_id,lot_id),FOREIGN KEY(user_uid,property_id) REFERENCES property_unlocks(user_uid,property_id) ON DELETE CASCADE
);
CREATE TRIGGER property_credit_balance BEFORE INSERT ON property_unlocks
WHEN NOT EXISTS(SELECT 1 FROM property_unlocks WHERE user_uid=NEW.user_uid AND property_id=NEW.property_id)
AND NEW.credits_spent>COALESCE((SELECT SUM(remaining) FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0)
BEGIN SELECT RAISE(ABORT,'INSUFFICIENT_PROPERTY_CREDITS'); END;
CREATE TRIGGER property_credit_allocation AFTER INSERT ON property_unlocks WHEN NEW.credits_spent>0 BEGIN
 INSERT INTO property_credit_spends(user_uid,property_id,lot_id,amount,created_at)
 SELECT NEW.user_uid,NEW.property_id,id,MIN(remaining,NEW.credits_spent-prior),NEW.created_at FROM (
 SELECT id,remaining,COALESCE(SUM(remaining) OVER(ORDER BY COALESCE(expires_at,'9999'),id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior
 FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND remaining>0 AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 ) WHERE NEW.credits_spent>prior;
END;
CREATE TRIGGER property_credit_debit AFTER INSERT ON property_credit_spends BEGIN
 UPDATE credit_lots SET remaining=remaining-NEW.amount WHERE id=NEW.lot_id;
END;
