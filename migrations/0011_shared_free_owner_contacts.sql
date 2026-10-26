-- Free access is selected globally by administrators, never renewed per account.
-- Retain historical introductory passes/grants for audit; the API no longer uses them.
CREATE TABLE free_owner_contacts (
  owner_uid TEXT PRIMARY KEY REFERENCES users(firebase_uid) ON DELETE CASCADE,
  selected_by_uid TEXT REFERENCES users(firebase_uid),
  created_at TEXT NOT NULL
);
