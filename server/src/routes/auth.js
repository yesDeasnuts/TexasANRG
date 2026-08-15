import { Router } from 'express';
import { db } from '../db.js';
import { verifyPassword, signToken, loadUser } from '../lib/auth.js';
import { logAction } from '../lib/audit.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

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

router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

export default router;
