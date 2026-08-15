-- TexasARNG.com — core schema
-- Everything is a real database entity. Nothing about units, badges or awards
-- is hard-coded in the UI: the seed only bootstraps the initial rows, and
-- administrators can add/edit/deactivate more at runtime.

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------- RBAC ----

CREATE TABLE IF NOT EXISTS permissions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  key         TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  category    TEXT NOT NULL DEFAULT 'general'
);

CREATE TABLE IF NOT EXISTS roles (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  is_system   INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id       INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- --------------------------------------------------------------- UNITS ----

CREATE TABLE IF NOT EXISTS units (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL UNIQUE,
  abbreviation  TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  logo_url      TEXT,
  active        INTEGER NOT NULL DEFAULT 1,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- --------------------------------------------------------------- USERS ----

CREATE TABLE IF NOT EXISTS users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  username        TEXT NOT NULL UNIQUE,
  email           TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,
  name            TEXT NOT NULL,
  rank            TEXT NOT NULL DEFAULT '',
  callsign        TEXT NOT NULL DEFAULT '',
  position        TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'Active',   -- Active | Inactive | Leave | Discharged
  primary_unit_id INTEGER REFERENCES units(id) ON DELETE SET NULL,
  role_id         INTEGER REFERENCES roles(id) ON DELETE SET NULL,
  avatar_url      TEXT,
  active          INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_unit ON users(primary_unit_id);

-- Command personnel for a unit (Commander, First Sergeant, XO, ...).
CREATE TABLE IF NOT EXISTS unit_command (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  unit_id    INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT NOT NULL DEFAULT 'Commander',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (unit_id, user_id, title)
);

-- ------------------------------------------------------------- BADGES ----

CREATE TABLE IF NOT EXISTS badges (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  type        TEXT NOT NULL DEFAULT 'qualification', -- qualification | combat | specialty | tab
  icon_url    TEXT,
  active      INTEGER NOT NULL DEFAULT 1,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_badges (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id   INTEGER NOT NULL REFERENCES badges(id) ON DELETE RESTRICT,
  awarded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
  notes      TEXT NOT NULL DEFAULT '',
  UNIQUE (user_id, badge_id)          -- prevents accidental duplicate assignment
);

CREATE INDEX IF NOT EXISTS idx_user_badges_user ON user_badges(user_id);
CREATE INDEX IF NOT EXISTS idx_user_badges_badge ON user_badges(badge_id);

-- ------------------------------------------------------------- AWARDS ----

CREATE TABLE IF NOT EXISTS awards (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT NOT NULL UNIQUE,
  description    TEXT NOT NULL DEFAULT '',
  category       TEXT NOT NULL DEFAULT 'decoration', -- decoration|service|campaign|expeditionary|unit|ribbon
  icon_url       TEXT,
  active         INTEGER NOT NULL DEFAULT 1,
  allow_multiple INTEGER NOT NULL DEFAULT 0,  -- oak leaf clusters / repeat awards
  precedence     INTEGER NOT NULL DEFAULT 0,  -- lower = higher order of precedence
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_awards (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  award_id   INTEGER NOT NULL REFERENCES awards(id) ON DELETE RESTRICT,
  awarded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
  notes      TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_user_awards_user ON user_awards(user_id);
CREATE INDEX IF NOT EXISTS idx_user_awards_award ON user_awards(award_id);
-- Duplicate guard. Awards flagged allow_multiple = 1 (oak leaf clusters, repeat
-- awards) may legitimately repeat; everything else is blocked at the database
-- level as well as in the service layer, so no code path can create a duplicate.
CREATE TRIGGER IF NOT EXISTS trg_user_awards_no_duplicate
BEFORE INSERT ON user_awards
FOR EACH ROW
WHEN (SELECT allow_multiple FROM awards WHERE id = NEW.award_id) = 0
 AND EXISTS (SELECT 1 FROM user_awards
              WHERE user_id = NEW.user_id AND award_id = NEW.award_id)
BEGIN
  SELECT RAISE(ABORT, 'DUPLICATE_AWARD: this award has already been presented to that soldier');
END;

-- ---------------------------------------------------------- AUDIT LOG ----

CREATE TABLE IF NOT EXISTS audit_logs (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name     TEXT NOT NULL DEFAULT '',
  target_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  target_name    TEXT NOT NULL DEFAULT '',
  action         TEXT NOT NULL,          -- assign | remove | create | update | deactivate | login
  entity_type    TEXT NOT NULL,          -- badge | award | unit | user | role
  entity_id      INTEGER,
  item_name      TEXT NOT NULL DEFAULT '',
  message        TEXT NOT NULL DEFAULT '',
  notes          TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_logs(target_user_id);
