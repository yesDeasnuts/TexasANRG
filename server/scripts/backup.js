/**
 * Consistent SQLite backup using the online backup API — safe to run while the
 * application is serving traffic (no need to stop writes or copy a WAL by hand).
 *
 *   node server/scripts/backup.js
 *
 * Env:
 *   BACKUP_DIR   where to write   (default: <DATA_DIR>/backups)
 *   BACKUP_KEEP  how many to keep (default: 14)
 */
import fs from 'node:fs';
import path from 'node:path';
import { db, DATA_DIR, UPLOAD_DIR } from '../src/db.js';

const BACKUP_DIR = process.env.BACKUP_DIR || path.join(DATA_DIR, 'backups');
const KEEP = Number(process.env.BACKUP_KEEP || 14);

fs.mkdirSync(BACKUP_DIR, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const target = path.join(BACKUP_DIR, `texasarng-${stamp}.db`);

await db.backup(target);

const { size } = fs.statSync(target);
console.log(`Backup written: ${target} (${(size / 1024 / 1024).toFixed(2)} MB)`);

// Prune old backups.
const existing = fs
  .readdirSync(BACKUP_DIR)
  .filter((f) => f.startsWith('texasarng-') && f.endsWith('.db'))
  .sort()
  .reverse();

for (const stale of existing.slice(KEEP)) {
  fs.unlinkSync(path.join(BACKUP_DIR, stale));
  console.log(`Pruned old backup: ${stale}`);
}

// Reminder: the database is only half the story.
console.log(
  `\nRemember uploaded artwork lives in ${UPLOAD_DIR} — include it in off-site backups:\n` +
  `  tar czf uploads-${stamp}.tar.gz -C ${UPLOAD_DIR} .`
);

db.close();
