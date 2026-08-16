import { Router } from 'express';
import crypto from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { db } from '../db.js';
import { verifyPassword, signToken, loadUser, hash } from '../lib/auth.js';
import { logAction } from '../lib/audit.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const googleClient = process.env.GOOGLE_CLIENT_ID ? new OAuth2Client(process.env.GOOGLE_CLIENT_ID) : null;

router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const row = db
    .prepare('SELECT * FROM users WHERE (username = ? OR email = ?) AND active = 1')
    .get(username, username);

  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const user = loadUser(row.id);
  logAction({ actor: user, action: 'login', entityType: 'user', entityId: user.id });
  res.json({ token: signToken(row), user });
});

/**
 * Sign in (or self-register) with a Google account. New accounts land as
 * plain Members with no unit — an admin assigns rank/unit/callsign after the
 * fact, same as any other roster addition.
 */
router.post('/google', async (req, res) => {
  if (!googleClient) {
    return res.status(503).json({ error: 'Google sign-in is not configured on this server' });
  }
  const { credential } = req.body || {};
  if (!credential) return res.status(400).json({ error: 'Missing Google credential' });

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch {
    return res.status(401).json({ error: 'Invalid Google credential' });
  }
  if (!payload?.sub || !payload?.email) {
    return res.status(401).json({ error: 'Invalid Google credential' });
  }
  if (!payload.email_verified) {
    return res.status(401).json({ error: 'That Google account\'s email is not verified' });
  }

  let row = db.prepare('SELECT * FROM users WHERE google_id = ?').get(payload.sub);

  if (!row) {
    // Same verified email, no Google account linked yet — link it.
    row = db.prepare('SELECT * FROM users WHERE email = ?').get(payload.email);
    if (row) {
      db.prepare("UPDATE users SET google_id = ?, updated_at = datetime('now') WHERE id = ?").run(payload.sub, row.id);
      row = db.prepare('SELECT * FROM users WHERE id = ?').get(row.id);
    }
  }

  if (!row) {
    const memberRole = db.prepare("SELECT id FROM roles WHERE name = 'Member'").get();
    const username = uniqueUsernameFromEmail(payload.email);
    const created = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO users (username, email, password_hash, name, google_id, avatar_url, role_id, status)
           VALUES (@username, @email, @password_hash, @name, @google_id, @avatar_url, @role_id, 'Active')`
        )
        .run({
          username,
          email: payload.email,
          password_hash: hash(crypto.randomBytes(32).toString('hex')),
          name: payload.name || payload.email.split('@')[0],
          google_id: payload.sub,
          avatar_url: payload.picture || null,
          role_id: memberRole?.id ?? null,
        });
      const newRow = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
      logAction({
        actor: null, target: newRow, action: 'create', entityType: 'user',
        entityId: newRow.id, itemName: newRow.name, notes: 'Self-registered via Google sign-in',
      });
      return newRow;
    })();
    row = created;
  }

  if (!row.active) {
    return res.status(403).json({ error: 'This account has been deactivated' });
  }

  const user = loadUser(row.id);
  logAction({ actor: user, action: 'login', entityType: 'user', entityId: user.id, notes: 'Google sign-in' });
  res.json({ token: signToken(row), user });
});

function uniqueUsernameFromEmail(email) {
  const base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]+/g, '').slice(0, 40) || 'user';
  const exists = db.prepare('SELECT 1 FROM users WHERE username = ?');
  if (!exists.get(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${base}${i}`;
    if (!exists.get(candidate)) return candidate;
  }
  return `${base}${crypto.randomBytes(3).toString('hex')}`;
}

router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

export default router;
