-- In-flight profile edits or late payment callbacks cannot revive deleted profiles/credits.
CREATE TRIGGER deleted_profile_no_reactivation BEFORE UPDATE ON users
WHEN EXISTS(SELECT 1 FROM account_deletions d WHERE d.user_uid=NEW.firebase_uid AND (
 NEW.status!='BLOCKED' OR NEW.listing_restricted!=1 OR
 (d.state='COMPLETE' AND (NEW.email!=d.replacement_email OR NEW.display_name!='Deleted user' OR NEW.phone IS NOT NULL))
)) BEGIN SELECT RAISE(ABORT,'ACCOUNT_DELETED'); END;

CREATE TRIGGER deleted_account_revoke_new_credits AFTER INSERT ON credit_lots
WHEN EXISTS(SELECT 1 FROM account_deletions WHERE user_uid=NEW.user_uid AND state='COMPLETE') BEGIN
 UPDATE credit_lots SET revoked_at=COALESCE(NEW.revoked_at,strftime('%Y-%m-%dT%H:%M:%fZ','now')) WHERE id=NEW.id;
END;
