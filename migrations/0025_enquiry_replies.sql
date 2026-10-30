-- Replies belong to the enquiry: either participant may permanently delete the conversation.
CREATE TABLE enquiry_replies (
  id TEXT PRIMARY KEY,
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE CASCADE,
  sender_uid TEXT NOT NULL REFERENCES users(firebase_uid) ON DELETE RESTRICT,
  message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL
);
CREATE INDEX enquiry_replies_thread ON enquiry_replies(enquiry_id, created_at, id);
CREATE TRIGGER enquiry_reply_participant BEFORE INSERT ON enquiry_replies
WHEN NOT EXISTS(SELECT 1 FROM enquiries e WHERE e.id=NEW.enquiry_id AND (e.customer_uid=NEW.sender_uid OR e.owner_uid=NEW.sender_uid))
BEGIN SELECT RAISE(ABORT,'ENQUIRY_PARTICIPANT_REQUIRED'); END;
CREATE TRIGGER enquiry_reply_status AFTER INSERT ON enquiry_replies
BEGIN
  UPDATE enquiries SET status=CASE WHEN owner_uid=NEW.sender_uid THEN 'REPLIED' ELSE 'OPEN' END,updated_at=NEW.created_at
  WHERE id=NEW.enquiry_id;
END;
