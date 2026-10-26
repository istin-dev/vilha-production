ALTER TABLE property_unlocks ADD COLUMN unlocked_by_uid TEXT REFERENCES users(firebase_uid);

CREATE TRIGGER property_admin_restore_audit AFTER UPDATE ON property_unlocks
WHEN OLD.locked_at IS NOT NULL AND NEW.locked_at IS NULL AND NEW.unlocked_by_uid IS NOT NULL BEGIN
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.unlocked_by_uid,'PROPERTY_ACCESS_RESTORED','property_unlock',NEW.user_uid||':'||NEW.property_id,
 json_object('userUid',NEW.user_uid,'propertyId',NEW.property_id,'unlockVersion',NEW.unlock_version,'creditsCharged',0,'creditsRefunded',0),NEW.last_unlocked_at);
END;
