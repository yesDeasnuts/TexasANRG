import { Router } from 'express';
import { db } from '../db.js';
import { logAction } from '../lib/audit.js';
import { requireAuth, hasPermission } from '../middleware/auth.js';
import { getUserBadges, getUserAwards } from './users.js';

const router = Router();
router.use(requireAuth);

const ASSIGN_PERM = { badge: 'assign_badges', award: 'assign_awards', unit: 'assign_units' };

const getUser = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);

/** Everything the admin "User Assignments" panel needs, in one round trip. */
router.get('/user/:id', (req, res) => {
  const id = Number(req.params.id);
  const self = req.user.id === id;
  if (!self && !hasPermission(req.user, 'view_user_awards') && !hasPermission(req.user, 'view_personnel')) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }

  const user = db
    .prepare(
      `SELECT u.id, u.name, u.rank, u.callsign, u.position, u.status, u.avatar_url,
              un.id AS unit_id, un.name AS unit_name, un.abbreviation AS unit_abbreviation,
              un.logo_url AS unit_logo_url
         FROM users u LEFT JOIN units un ON un.id = u.primary_unit_id
        WHERE u.id = ?`
    )
    .get(id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  res.json({ user, badges: getUserBadges(id), awards: getUserAwards(id) });
});

/**
 * Single assignment entry point behind the "Assign to User" panel.
 * body: { user_id, type: 'badge'|'award'|'unit', item_id, notes? }
 */
router.post('/', (req, res) => {
  const { user_id, type, item_id, notes = '' } = req.body || {};
  if (!user_id || !type || !item_id) {
    return res.status(400).json({ error: 'user_id, type and item_id are required' });
  }
  if (!ASSIGN_PERM[type]) return res.status(400).json({ error: 'type must be badge, award or unit' });
  if (!hasPermission(req.user, ASSIGN_PERM[type])) {
    return res.status(403).json({ error: 'Insufficient permissions', required: [ASSIGN_PERM[type]] });
  }

  const target = getUser(user_id);
  if (!target) return res.status(404).json({ error: 'User not found' });

  try {
    if (type === 'badge') {
      const badge = db.prepare('SELECT * FROM badges WHERE id = ?').get(item_id);
      if (!badge) return res.status(404).json({ error: 'Badge not found' });
      if (!badge.active) return res.status(400).json({ error: 'That badge is inactive' });

      const dup = db
        .prepare('SELECT 1 FROM user_badges WHERE user_id = ? AND badge_id = ?')
        .get(target.id, badge.id);
      if (dup) return res.status(409).json({ error: `${target.name} already holds the ${badge.name}` });

      db.transaction(() => {
        db.prepare('INSERT INTO user_badges (user_id, badge_id, awarded_by, notes) VALUES (?, ?, ?, ?)')
          .run(target.id, badge.id, req.user.id, notes);
        logAction({
          actor: req.user, target, action: 'assign', entityType: 'badge',
          entityId: badge.id, itemName: badge.name, notes,
        });
      })();

      return res.status(201).json({ ok: true, ...currentState(target.id) });
    }

    if (type === 'award') {
      const award = db.prepare('SELECT * FROM awards WHERE id = ?').get(item_id);
      if (!award) return res.status(404).json({ error: 'Award not found' });
      if (!award.active) return res.status(400).json({ error: 'That award is inactive' });

      if (!award.allow_multiple) {
        const dup = db
          .prepare('SELECT 1 FROM user_awards WHERE user_id = ? AND award_id = ?')
          .get(target.id, award.id);
        if (dup) {
          return res.status(409).json({
            error: `${target.name} has already been awarded the ${award.name}`,
            hint: 'Enable "allow multiple" on this award to permit repeat awards.',
          });
        }
      }

      db.transaction(() => {
        const next = db
          .prepare('SELECT IFNULL(MAX(sort_order), 0) + 1 n FROM user_awards WHERE user_id = ?')
          .get(target.id).n;
        db.prepare(
          'INSERT INTO user_awards (user_id, award_id, awarded_by, notes, sort_order) VALUES (?, ?, ?, ?, ?)'
        ).run(target.id, award.id, req.user.id, notes, next);
        logAction({
          actor: req.user, target, action: 'award', entityType: 'award',
          entityId: award.id, itemName: award.name, notes,
        });
      })();

      return res.status(201).json({ ok: true, ...currentState(target.id) });
    }

    // unit
    const unit = db.prepare('SELECT * FROM units WHERE id = ?').get(item_id);
    if (!unit) return res.status(404).json({ error: 'Unit not found' });
    if (!unit.active) return res.status(400).json({ error: 'That unit is inactive' });
    if (target.primary_unit_id === unit.id) {
      return res.status(409).json({ error: `${target.name} is already assigned to ${unit.name}` });
    }

    db.transaction(() => {
      db.prepare("UPDATE users SET primary_unit_id = ?, updated_at = datetime('now') WHERE id = ?")
        .run(unit.id, target.id);
      logAction({
        actor: req.user, target, action: 'assign', entityType: 'unit',
        entityId: unit.id, itemName: unit.name, notes,
      });
    })();

    return res.status(201).json({ ok: true, ...currentState(target.id) });
  } catch (e) {
    if (String(e.message).includes('DUPLICATE_AWARD')) {
      return res.status(409).json({
        error: 'That award has already been presented to this soldier',
        hint: 'Enable "allow multiple" on this award to permit repeat awards.',
      });
    }
    if (String(e.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'That item is already assigned to this soldier' });
    }
    throw e;
  }
});

function currentState(userId) {
  const user = db
    .prepare(
      `SELECT u.id, u.name, u.rank, u.callsign, u.position, u.status,
              un.id AS unit_id, un.name AS unit_name, un.abbreviation AS unit_abbreviation,
              un.logo_url AS unit_logo_url
         FROM users u LEFT JOIN units un ON un.id = u.primary_unit_id WHERE u.id = ?`
    )
    .get(userId);
  return { user, badges: getUserBadges(userId), awards: getUserAwards(userId) };
}

/* ---------------------------------------------------------------- removal --*/

function canRemove(user, type) {
  return hasPermission(user, ASSIGN_PERM[type]) || hasPermission(user, 'remove_user_awards');
}

router.delete('/badge/:assignmentId', (req, res) => {
  if (!canRemove(req.user, 'badge')) {
    return res.status(403).json({ error: 'Insufficient permissions', required: ['assign_badges', 'remove_user_awards'] });
  }
  const row = db
    .prepare(
      `SELECT ub.*, b.name AS badge_name FROM user_badges ub
         JOIN badges b ON b.id = ub.badge_id WHERE ub.id = ?`
    )
    .get(req.params.assignmentId);
  if (!row) return res.status(404).json({ error: 'Assignment not found' });

  const target = getUser(row.user_id);
  db.transaction(() => {
    db.prepare('DELETE FROM user_badges WHERE id = ?').run(row.id);
    logAction({
      actor: req.user, target, action: 'remove', entityType: 'badge',
      entityId: row.badge_id, itemName: row.badge_name, notes: req.body?.notes || '',
    });
  })();

  res.json({ ok: true, ...currentState(row.user_id) });
});

router.delete('/award/:assignmentId', (req, res) => {
  if (!canRemove(req.user, 'award')) {
    return res.status(403).json({ error: 'Insufficient permissions', required: ['assign_awards', 'remove_user_awards'] });
  }
  const row = db
    .prepare(
      `SELECT ua.*, a.name AS award_name FROM user_awards ua
         JOIN awards a ON a.id = ua.award_id WHERE ua.id = ?`
    )
    .get(req.params.assignmentId);
  if (!row) return res.status(404).json({ error: 'Assignment not found' });

  const target = getUser(row.user_id);
  db.transaction(() => {
    db.prepare('DELETE FROM user_awards WHERE id = ?').run(row.id);
    logAction({
      actor: req.user, target, action: 'revoke', entityType: 'award',
      entityId: row.award_id, itemName: row.award_name, notes: req.body?.notes || '',
    });
  })();

  res.json({ ok: true, ...currentState(row.user_id) });
});

/* ------------------------------------------------------- edit / reorder ----*/

router.patch('/award/:assignmentId', (req, res) => {
  if (!hasPermission(req.user, 'assign_awards')) {
    return res.status(403).json({ error: 'Insufficient permissions', required: ['assign_awards'] });
  }
  const row = db.prepare('SELECT * FROM user_awards WHERE id = ?').get(req.params.assignmentId);
  if (!row) return res.status(404).json({ error: 'Assignment not found' });

  const updates = {};
  for (const f of ['notes', 'awarded_at', 'sort_order']) if (f in (req.body || {})) updates[f] = req.body[f];
  if (Object.keys(updates).length) {
    const sets = Object.keys(updates).map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE user_awards SET ${sets} WHERE id = @id`).run({ ...updates, id: row.id });
    const award = db.prepare('SELECT name FROM awards WHERE id = ?').get(row.award_id);
    logAction({
      actor: req.user, target: getUser(row.user_id), action: 'update', entityType: 'award',
      entityId: row.award_id, itemName: award.name, notes: 'Award record edited',
    });
  }
  res.json({ ok: true, ...currentState(row.user_id) });
});

router.patch('/badge/:assignmentId', (req, res) => {
  if (!hasPermission(req.user, 'assign_badges')) {
    return res.status(403).json({ error: 'Insufficient permissions', required: ['assign_badges'] });
  }
  const row = db.prepare('SELECT * FROM user_badges WHERE id = ?').get(req.params.assignmentId);
  if (!row) return res.status(404).json({ error: 'Assignment not found' });

  const updates = {};
  for (const f of ['notes', 'awarded_at']) if (f in (req.body || {})) updates[f] = req.body[f];
  if (Object.keys(updates).length) {
    const sets = Object.keys(updates).map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE user_badges SET ${sets} WHERE id = @id`).run({ ...updates, id: row.id });
  }
  res.json({ ok: true, ...currentState(row.user_id) });
});

/** body: { user_id, order: [assignmentId, ...] } */
router.put('/awards/order', (req, res) => {
  if (!hasPermission(req.user, 'assign_awards')) {
    return res.status(403).json({ error: 'Insufficient permissions', required: ['assign_awards'] });
  }
  const { user_id, order } = req.body || {};
  if (!user_id || !Array.isArray(order)) {
    return res.status(400).json({ error: 'user_id and order[] are required' });
  }
  const stmt = db.prepare('UPDATE user_awards SET sort_order = ? WHERE id = ? AND user_id = ?');
  db.transaction(() => order.forEach((id, i) => stmt.run(i, id, user_id)))();
  res.json({ ok: true, ...currentState(user_id) });
});

export default router;
