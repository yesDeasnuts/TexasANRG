import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
export const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
for (const sub of ['badges', 'awards', 'units', 'avatars']) {
  fs.mkdirSync(path.join(UPLOAD_DIR, sub), { recursive: true });
}

const dbFile = process.env.DB_FILE || path.join(DATA_DIR, 'texasarng.db');
export const db = new Database(dbFile);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function migrate() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);

  // Columns added after the initial release — guarded so existing installs
  // pick them up without editing schema.sql in place.
  const userColumns = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
  if (!userColumns.has('google_id')) {
    db.exec('ALTER TABLE users ADD COLUMN google_id TEXT');
  }
  if (!userColumns.has('cad_status')) {
    db.exec("ALTER TABLE users ADD COLUMN cad_status TEXT NOT NULL DEFAULT '10-8'");
  }
  if (!userColumns.has('cad_status_at')) {
    db.exec('ALTER TABLE users ADD COLUMN cad_status_at TEXT');
  }
  if (!userColumns.has('cad_status_by')) {
    db.exec('ALTER TABLE users ADD COLUMN cad_status_by INTEGER REFERENCES users(id) ON DELETE SET NULL');
  }
  // Partial unique index — SQLite can't add a UNIQUE column via ALTER TABLE.
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id) WHERE google_id IS NOT NULL');

  const radioColumns = new Set(db.prepare('PRAGMA table_info(radio_channels)').all().map((c) => c.name));
  if (!radioColumns.has('is_echo')) {
    db.exec('ALTER TABLE radio_channels ADD COLUMN is_echo INTEGER NOT NULL DEFAULT 0');
  }

  // The AI chat widget was removed — drop its table on any install that still has it.
  db.exec('DROP TABLE IF EXISTS chat_messages');
}

migrate();
