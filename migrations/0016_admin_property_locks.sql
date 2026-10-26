ALTER TABLE property_unlocks ADD COLUMN locked_at TEXT;
ALTER TABLE property_unlocks ADD COLUMN locked_by_uid TEXT REFERENCES users(firebase_uid);
ALTER TABLE property_unlocks ADD COLUMN last_unlocked_at TEXT;
ALTER TABLE property_unlocks ADD COLUMN unlock_version INTEGER NOT NULL DEFAULT 1 CHECK(unlock_version>=1);
UPDATE property_unlocks SET last_unlocked_at=created_at;

CREATE TABLE property_unlock_events (
 user_uid TEXT NOT NULL,property_id TEXT NOT NULL,unlock_version INTEGER NOT NULL,
 credits_spent INTEGER NOT NULL CHECK(credits_spent>=0),unlocked_at TEXT NOT NULL,locked_at TEXT,
 PRIMARY KEY(user_uid,property_id,unlock_version),
 FOREIGN KEY(user_uid,property_id) REFERENCES property_unlocks(user_uid,property_id) ON DELETE CASCADE
);
INSERT INTO property_unlock_events(user_uid,property_id,unlock_version,credits_spent,unlocked_at)
SELECT user_uid,property_id,1,credits_spent,created_at FROM property_unlocks;
CREATE TABLE property_reunlock_spends (
 user_uid TEXT NOT NULL,property_id TEXT NOT NULL,unlock_version INTEGER NOT NULL,
 lot_id TEXT NOT NULL REFERENCES credit_lots(id),amount INTEGER NOT NULL CHECK(amount>0),
 PRIMARY KEY(user_uid,property_id,unlock_version,lot_id),
 FOREIGN KEY(user_uid,property_id,unlock_version) REFERENCES property_unlock_events(user_uid,property_id,unlock_version) ON DELETE CASCADE
);

CREATE TRIGGER property_unlock_history AFTER INSERT ON property_unlocks BEGIN
 UPDATE property_unlocks SET last_unlocked_at=NEW.created_at WHERE user_uid=NEW.user_uid AND property_id=NEW.property_id;
 INSERT INTO property_unlock_events(user_uid,property_id,unlock_version,credits_spent,unlocked_at)
 VALUES(NEW.user_uid,NEW.property_id,NEW.unlock_version,NEW.credits_spent,NEW.created_at);
END;
CREATE TRIGGER property_reunlock_balance BEFORE UPDATE ON property_unlocks
WHEN OLD.locked_at IS NOT NULL AND NEW.locked_at IS NULL
AND NEW.credits_spent-OLD.credits_spent>COALESCE((SELECT SUM(remaining) FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0)
BEGIN SELECT RAISE(ABORT,'INSUFFICIENT_PROPERTY_CREDITS'); END;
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
CREATE TRIGGER property_reunlock_debit AFTER INSERT ON property_reunlock_spends BEGIN
 UPDATE credit_lots SET remaining=remaining-NEW.amount WHERE id=NEW.lot_id;
END;
CREATE TRIGGER property_admin_lock_audit AFTER UPDATE ON property_unlocks
WHEN OLD.locked_at IS NULL AND NEW.locked_at IS NOT NULL BEGIN
 UPDATE property_unlock_events SET locked_at=NEW.locked_at
 WHERE user_uid=NEW.user_uid AND property_id=NEW.property_id AND unlock_version=NEW.unlock_version;
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.locked_by_uid,'PROPERTY_LOCKED_FOR_USER','property_unlock',NEW.user_uid||':'||NEW.property_id,
 json_object('userUid',NEW.user_uid,'propertyId',NEW.property_id,'unlockVersion',NEW.unlock_version,'creditsRefunded',0),NEW.locked_at);
END;
