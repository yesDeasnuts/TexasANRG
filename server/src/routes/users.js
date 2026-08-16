import { Router } from 'express';
import { db } from '../db.js';
import { hash } from '../lib/auth.js';
import { logAction } from '../lib/audit.js';
import { requireAuth, requirePermission, hasPermission } from '../middleware/auth.js';
import { upload, saveImage } from '../lib/upload.js';

const router = Router();
router.use(requireAuth);

const BASE_SELECT = `
  SELECT u.id, u.username, u.email, u.name, u.rank, u.callsign, u.position, u.status,
         u.avatar_url, u.active, u.primary_unit_id, u.role_id, u.created_at, u.updated_at,
         un.name AS unit_name, un.abbreviation AS unit_abbreviation, un.logo_url AS unit_logo_url,
         r.name AS role_name
    FROM users u
    LEFT JOIN units un ON un.id = u.primary_unit_id
    LEFT JOIN roles r  ON r.id  = u.role_id`;

export function getUserBadges(userId) {
  return db
    .prepare(
      `SELECT ub.id AS assignment_id, ub.awarded_at, ub.notes,
              b.id, b.name, b.description, b.type, b.icon_url, b.active,
              aw.name AS awarded_by_name, aw.rank AS awarded_by_rank, ub.awarded_by
         FROM user_badges ub
         JOIN badges b ON b.id = ub.badge_id
         LEFT JOIN users aw ON aw.id = ub.awarded_by
        WHERE ub.user_id = ?
        ORDER BY b.sort_order, b.name`
    )
    .all(userId);
}

export function getUserAwards(userId) {
  return db
    .prepare(
      `SELECT ua.id AS assignment_id, ua.awarded_at, ua.notes, ua.sort_order,
              a.id, a.name, a.description, a.category, a.icon_url, a.active, a.allow_multiple,
              aw.name AS awarded_by_name, aw.rank AS awarded_by_rank, ua.awarded_by
         FROM user_awards ua
         JOIN awards a ON a.id = ua.award_id
         LEFT JOIN users aw ON aw.id = ua.awarded_by
        WHERE ua.user_id = ?
        ORDER BY ua.sort_order, a.precedence, a.name`
    )
    .all(userId);
}

/* --------------------------------------------------------------- listing ---*/

router.get('/', requirePermission('view_personnel'), (req, res) => {
  const { q = '', unit = 'all', status = 'all', archived = '0', limit = 200 } = req.query;

  // The archive (access-removed accounts) is admin territory — everyone with
  // view_personnel can list the normal roster, but only manage_personnel can
  // see who's been archived.
  const wantsArchived = archived === '1';
  if (wantsArchived && !hasPermission(req.user, 'manage_personnel')) {
    return res.status(403).json({ error: 'You do not have permission to view archived personnel' });
  }

  const clauses = [wantsArchived ? 'u.active = 0' : 'u.active = 1'];
  const params = [];

  if (q) {
    clauses.push('(u.name LIKE ? OR u.username LIKE ? OR u.callsign LIKE ? OR u.rank LIKE ? OR u.position LIKE ?)');
    params.push(...Array(5).fill(`%${q}%`));
  }
  if (unit !== 'all') { clauses.push('u.primary_unit_id = ?'); params.push(unit); }
  if (status !== 'all') { clauses.push('u.status = ?'); params.push(status); }

  const sql = `${BASE_SELECT} ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''}
               ORDER BY u.name LIMIT ?`;
  const users = db.prepare(sql).all(...params, Number(limit));

  // counts for the directory chips
  const badgeCounts = db.prepare('SELECT user_id, COUNT(*) n FROM user_badges GROUP BY user_id').all();
  const awardCounts = db.prepare('SELECT user_id, COUNT(*) n FROM user_awards GROUP BY user_id').all();
  const bMap = Object.fromEntries(badgeCounts.map((r) => [r.user_id, r.n]));
  const aMap = Object.fromEntries(awardCounts.map((r) => [r.user_id, r.n]));

  res.json({
    users: users.map((u) => ({ ...u, badge_count: bMap[u.id] || 0, award_count: aMap[u.id] || 0 })),
  });
});

/** Full profile: personnel info + badges + awards + unit. */
router.get('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const self = req.user.id === id;
  if (!self && !hasPermission(req.user, 'view_personnel')) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }

  const user = db.prepare(`${BASE_SELECT} WHERE u.id = ?`).get(id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const canSeeItems = self || hasPermission(req.user, 'view_user_awards') || hasPermission(req.user, 'view_personnel');

  res.json({
    user,
    badges: canSeeItems ? getUserBadges(id) : [],
    awards: canSeeItems ? getUserAwards(id) : [],
    command: db
      .prepare(
        `SELECT c.id, c.title, un.id AS unit_id, un.name AS unit_name, un.abbreviation
           FROM unit_command c JOIN units un ON un.id = c.unit_id WHERE c.user_id = ?`
      )
      .all(id),
  });
});

/* -------------------------------------------------------------- mutation ---*/

router.post('/', requirePermission('manage_personnel'), (req, res) => {
  const b = req.body || {};
  if (!b.username || !b.email || !b.name || !b.password) {
    return res.status(400).json({ error: 'username, email, name and password are required' });
  }
  const clash = db.prepare('SELECT 1 FROM users WHERE username = ? OR email = ?').get(b.username, b.email);
  if (clash) return res.status(409).json({ error: 'Username or email is already in use' });

  const user = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO users (username, email, password_hash, name, rank, callsign, position, status, primary_unit_id, role_id)
         VALUES (@username, @email, @password_hash, @name, @rank, @callsign, @position, @status, @primary_unit_id, @role_id)`
      )
      .run({
        username: b.username,
        email: b.email,
        password_hash: hash(b.password),
        name: b.name,
        rank: b.rank || '',
        callsign: b.callsign || '',
        position: b.position || '',
        status: b.status || 'Active',
        primary_unit_id: b.primary_unit_id || null,
        role_id: b.role_id || null,
      });
    logAction({
      actor: req.user, action: 'create', entityType: 'user',
      entityId: info.lastInsertRowid, itemName: b.name,
    });
    return db.prepare(`${BASE_SELECT} WHERE u.id = ?`).get(info.lastInsertRowid);
  })();

  res.status(201).json({ user });
});

router.patch('/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).json({ error: 'User not found' });

  const b = req.body || {};
  const self = req.user.id === id;
  const canManage = hasPermission(req.user, 'manage_personnel');
  if (!self && !canManage) return res.status(403).json({ error: 'Insufficient permissions' });

  // Changing unit needs assign_units; changing role needs manage_roles.
  if ('primary_unit_id' in b && !hasPermission(req.user, 'assign_units')) {
    return res.status(403).json({ error: 'Insufficient permissions', required: ['assign_units'] });
  }
  if ('role_id' in b && !hasPermission(req.user, 'manage_roles')) {
    return res.status(403).json({ error: 'Insufficient permissions', required: ['manage_roles'] });
  }

  const selfEditable = ['name', 'callsign', 'email'];
  const adminEditable = [...selfEditable, 'rank', 'position', 'status', 'primary_unit_id', 'role_id', 'active', 'username'];
  const allowed = canManage ? adminEditable : selfEditable;
  if ('primary_unit_id' in b) allowed.push('primary_unit_id');

  const updates = {};
  for (const f of allowed) if (f in b) updates[f] = b[f];
  if (b.password && (self || canManage)) updates.password_hash = hash(b.password);
  if (!Object.keys(updates).length) {
    return res.json({ user: db.prepare(`${BASE_SELECT} WHERE u.id = ?`).get(id) });
  }

  const unitChanged = 'primary_unit_id' in updates && updates.primary_unit_id !== target.primary_unit_id;
  const sets = Object.keys(updates).map((k) => `${k} = @${k}`).join(', ');

  const user = db.transaction(() => {
    db.prepare(`UPDATE users SET ${sets}, updated_at = datetime('now') WHERE id = @id`)
      .run({ ...updates, id });

    if (unitChanged) {
      const unit = updates.primary_unit_id
        ? db.prepare('SELECT * FROM units WHERE id = ?').get(updates.primary_unit_id)
        : null;
      logAction({
        actor: req.user, target,
        action: unit ? 'assign' : 'remove',
        entityType: 'unit',
        entityId: unit?.id ?? null,
        itemName: unit?.name ?? 'unit assignment',
      });
    }
    logAction({
      actor: req.user, target, action: 'update', entityType: 'user',
      entityId: id, itemName: target.name,
    });
    return db.prepare(`${BASE_SELECT} WHERE u.id = ?`).get(id);
  })();

  res.json({ user });
});

router.post('/:id/avatar', requireAuth, upload.single('image'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (req.user.id !== id && !hasPermission(req.user, 'manage_personnel')) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    if (!req.file) return res.status(400).json({ error: 'No image uploaded' });
    const url = await saveImage(req.file, 'avatars');
    db.prepare("UPDATE users SET avatar_url = ?, updated_at = datetime('now') WHERE id = ?").run(url, id);
    res.json({ user: db.prepare(`${BASE_SELECT} WHERE u.id = ?`).get(id) });
  } catch (e) { next(e); }
});

export default router;
