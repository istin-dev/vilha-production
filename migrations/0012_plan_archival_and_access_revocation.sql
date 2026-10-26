-- Preserve purchase history while allowing retired plans and sample purchases to be retired.
ALTER TABLE plans ADD COLUMN archived_at TEXT;
ALTER TABLE payments ADD COLUMN access_revoked_at TEXT;
