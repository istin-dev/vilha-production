DROP TRIGGER IF EXISTS free_owner_contact_capacity;
DROP TRIGGER IF EXISTS free_owner_contact_limit_reduction;
DELETE FROM settings WHERE key IN ('free_owner_contact_limit','intro_validity_days','customer_free_unlocks');
DROP TABLE IF EXISTS free_owner_contacts;
