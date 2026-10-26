-- Retain a UID tombstone and anonymized relational stub, never a reusable login profile.
CREATE TABLE account_deletions (
 user_uid TEXT PRIMARY KEY,
 requested_by_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 completed_by_uid TEXT REFERENCES users(firebase_uid),
 state TEXT NOT NULL DEFAULT 'PENDING' CHECK(state IN ('PENDING','COMPLETE')),
 requested_at TEXT NOT NULL,
 completed_at TEXT,
 replacement_email TEXT NOT NULL UNIQUE
);
CREATE TRIGGER deleted_account_no_recreation BEFORE INSERT ON users
WHEN EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.firebase_uid)
BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;

CREATE TRIGGER account_deletion_started AFTER INSERT ON account_deletions BEGIN
 UPDATE users SET status='BLOCKED',listing_restricted=1,updated_at=NEW.requested_at WHERE firebase_uid=NEW.user_uid;
 UPDATE properties SET state='ARCHIVED',updated_at=NEW.requested_at WHERE owner_uid=NEW.user_uid;
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.requested_by_uid,'USER_DELETION_STARTED','user',NEW.user_uid,NEW.requested_at);
END;
CREATE TRIGGER account_deletion_completed AFTER UPDATE OF state ON account_deletions
WHEN OLD.state='PENDING' AND NEW.state='COMPLETE' BEGIN
 UPDATE users SET email=NEW.replacement_email,display_name='Deleted user',phone=NULL,status='BLOCKED',listing_restricted=1,updated_at=NEW.completed_at WHERE firebase_uid=NEW.user_uid;
 UPDATE credit_lots SET revoked_at=COALESCE(revoked_at,NEW.completed_at) WHERE user_uid=NEW.user_uid;
 DELETE FROM favourites WHERE user_uid=NEW.user_uid;
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES(lower(hex(randomblob(16))),NEW.completed_by_uid,'USER_DELETED','user',NEW.user_uid,
 json_object('firebaseDeleted',json('true'),'profileAnonymized',json('true'),'historyRetained',json('true')),NEW.completed_at);
END;

CREATE TRIGGER deleted_owner_no_new_listing BEFORE INSERT ON properties
WHEN EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.owner_uid)
BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;
CREATE TRIGGER deleted_owner_keep_archived BEFORE UPDATE OF state ON properties
WHEN NEW.state!='ARCHIVED' AND EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.owner_uid)
BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;
