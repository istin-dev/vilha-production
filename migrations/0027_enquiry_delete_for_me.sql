-- "Delete for me": each participant can hide a conversation from their own list without
-- removing the other person's copy. When both have deleted it, the API removes the row
-- (and its replies, by cascade). A new reply from either side makes it visible again.
ALTER TABLE enquiries ADD COLUMN customer_deleted_at TEXT;
ALTER TABLE enquiries ADD COLUMN owner_deleted_at TEXT;
