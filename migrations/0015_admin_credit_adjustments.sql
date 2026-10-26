CREATE TABLE credit_adjustments (
 id TEXT PRIMARY KEY,
 user_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 actor_uid TEXT NOT NULL REFERENCES users(firebase_uid),
 delta INTEGER NOT NULL CHECK(typeof(delta)='integer' AND delta BETWEEN -1000 AND 1000 AND delta!=0),
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 500),
 created_at TEXT NOT NULL
);
CREATE INDEX credit_adjustments_user ON credit_adjustments(user_uid,created_at);
CREATE TABLE credit_adjustment_spends (
 adjustment_id TEXT NOT NULL REFERENCES credit_adjustments(id),
 lot_id TEXT NOT NULL REFERENCES credit_lots(id),
 amount INTEGER NOT NULL CHECK(amount>0),
 PRIMARY KEY(adjustment_id,lot_id)
);
CREATE TRIGGER admin_credit_balance BEFORE INSERT ON credit_adjustments
WHEN NEW.delta<0 AND NOT EXISTS(SELECT 1 FROM credit_adjustments WHERE id=NEW.id)
AND -NEW.delta>COALESCE((SELECT SUM(remaining) FROM credit_lots WHERE user_uid=NEW.user_uid AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))),0)
BEGIN SELECT RAISE(ABORT,'INSUFFICIENT_ADJUSTMENT_CREDITS'); END;

CREATE TRIGGER admin_credit_add AFTER INSERT ON credit_adjustments WHEN NEW.delta>0 BEGIN
 INSERT INTO credit_lots(id,user_uid,source,total,remaining,created_at)
 VALUES('initial-'||NEW.user_uid,NEW.user_uid,'INITIAL',NEW.delta,NEW.delta,NEW.created_at)
 ON CONFLICT(user_uid) WHERE source='INITIAL' DO UPDATE SET
 total=CASE WHEN credit_lots.revoked_at IS NULL AND credit_lots.expires_at IS NULL THEN credit_lots.total+NEW.delta ELSE NEW.delta END,
 remaining=CASE WHEN credit_lots.revoked_at IS NULL AND credit_lots.expires_at IS NULL THEN credit_lots.remaining+NEW.delta ELSE NEW.delta END,
 expires_at=NULL,revoked_at=NULL;
END;
CREATE TRIGGER admin_credit_remove AFTER INSERT ON credit_adjustments WHEN NEW.delta<0 BEGIN
 INSERT INTO credit_adjustment_spends(adjustment_id,lot_id,amount)
 SELECT NEW.id,id,MIN(remaining,-NEW.delta-prior) FROM (
 SELECT id,remaining,COALESCE(SUM(remaining) OVER(ORDER BY COALESCE(expires_at,'9999'),id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) prior
 FROM credit_lots WHERE user_uid=NEW.user_uid AND remaining>0 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>strftime('%Y-%m-%dT%H:%M:%fZ','now'))
 ) WHERE -NEW.delta>prior;
END;
CREATE TRIGGER admin_credit_debit AFTER INSERT ON credit_adjustment_spends BEGIN
 UPDATE credit_lots SET remaining=remaining-NEW.amount WHERE id=NEW.lot_id;
END;
CREATE TRIGGER admin_credit_audit AFTER INSERT ON credit_adjustments BEGIN
 INSERT INTO audit_logs(id,actor_uid,action,target_type,target_id,details_json,created_at)
 VALUES('credit-adjustment-'||NEW.id,NEW.actor_uid,CASE WHEN NEW.delta>0 THEN 'CREDITS_ADDED' ELSE 'CREDITS_REMOVED' END,'user',NEW.user_uid,json_object('credits',NEW.delta,'reason',NEW.reason),NEW.created_at);
END;
