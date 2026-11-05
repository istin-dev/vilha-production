-- Main admin: the one administrator who can make other members admins or remove admin access.
-- The flag is set separately for the chosen account (see docs/ADMIN_MANUAL.md); this migration
-- changes no existing roles.
ALTER TABLE users ADD COLUMN is_main_admin INTEGER NOT NULL DEFAULT 0 CHECK(is_main_admin IN (0,1));

-- At most one main admin.
CREATE UNIQUE INDEX IF NOT EXISTS ux_users_single_main_admin ON users(is_main_admin) WHERE is_main_admin=1;

-- The main admin must be an active administrator.
CREATE TRIGGER IF NOT EXISTS trg_main_admin_must_be_admin
BEFORE UPDATE OF is_main_admin ON users
WHEN NEW.is_main_admin=1 AND (NEW.role!='ADMIN' OR NEW.status!='ACTIVE')
BEGIN SELECT RAISE(ABORT,'MAIN_ADMIN_MUST_BE_ACTIVE_ADMIN'); END;

-- The main admin cannot lose the admin role or be blocked while they hold the flag.
CREATE TRIGGER IF NOT EXISTS trg_main_admin_keeps_role
BEFORE UPDATE OF role, status ON users
WHEN OLD.is_main_admin=1 AND NEW.is_main_admin=1 AND (NEW.role!='ADMIN' OR NEW.status!='ACTIVE')
BEGIN SELECT RAISE(ABORT,'MAIN_ADMIN_PROTECTED'); END;
