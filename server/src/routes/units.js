import { Router } from 'express';
import { db } from '../db.js';
import { logAction } from '../lib/audit.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { upload, saveImage } from '../lib/upload.js';

const router = Router();
router.use(requireAuth);

const unitRow = (id) => db.prepare('SELECT * FROM units WHERE id = ?').get(id);

const withCounts = `
  SELECT u.*,
         (SELECT COUNT(*) FROM users x WHERE x.primary_unit_id = u.id AND x.active = 1) AS personnel_count,
         (SELECT COUNT(*) FROM unit_command c WHERE c.unit_id = u.id) AS command_count
    FROM units u`;

/* --------------------------------------------------------------- listing ---*/

router.get('/', requirePermission('view_units'), (req, res) => {
  const { q = '', status = 'all' } = req.query;
  const clauses = [];
  const params = [];

  if (q) {
    clauses.push('(u.name LIKE ? OR u.abbreviation LIKE ? OR u.description LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (status === 'active') clauses.push('u.active = 1');
  if (status === 'inactive') clauses.push('u.active = 0');

  const sql = `${withCounts} ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''}
               ORDER BY u.sort_order, u.name`;
  res.json({ units: db.prepare(sql).all(...params) });
});

router.get('/:id', requirePermission('view_units'), (req, res) => {
  const unit = db.prepare(`${withCounts} WHERE u.id = ?`).get(req.params.id);
  if (!unit) return res.status(404).json({ error: 'Unit not found' });

  unit.personnel = db
    .prepare(
      `SELECT id, name, rank, callsign, position, status, avatar_url
         FROM users WHERE primary_unit_id = ? AND active = 1
        ORDER BY name`
    )
    .all(unit.id);

  unit.command = db
    .prepare(
      `SELECT c.id, c.title, u.id AS user_id, u.name, u.rank, u.callsign, u.avatar_url
         FROM unit_command c JOIN users u ON u.id = c.user_id
        WHERE c.unit_id = ? ORDER BY c.id`
    )
    .all(unit.id);

  res.json({ unit });
});

/* -------------------------------------------------------------- mutation ---*/

router.post('/', requirePermission('manage_units'), (req, res) => {
  const { name, abbreviation, description = '', logo_url = null } = req.body || {};
  if (!name || !abbreviation) {
    return res.status(400).json({ error: 'Name and abbreviation are required' });
  }
  if (db.prepare('SELECT 1 FROM units WHERE name = ?').get(name)) {
    return res.status(409).json({ error: 'A unit with that name already exists' });
  }

  const result = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO units (name, abbreviation, description, logo_url, sort_order)
         VALUES (?, ?, ?, ?, (SELECT IFNULL(MAX(sort_order), 0) + 1 FROM units))`
      )
      .run(name, abbreviation, description, logo_url);
    logAction({
      actor: req.user, action: 'create', entityType: 'unit',
      entityId: info.lastInsertRowid, itemName: name,
    });
    return unitRow(info.lastInsertRowid);
  })();

  res.status(201).json({ unit: result });
});

router.patch('/:id', requirePermission('manage_units'), (req, res) => {
  const unit = unitRow(req.params.id);
  if (!unit) return res.status(404).json({ error: 'Unit not found' });

  const fields = ['name', 'abbreviation', 'description', 'logo_url', 'active', 'sort_order'];
  const updates = {};
  for (const f of fields) if (f in (req.body || {})) updates[f] = req.body[f];
  if (!Object.keys(updates).length) return res.json({ unit });

  const sets = Object.keys(updates).map((k) => `${k} = @${k}`).join(', ');

  const result = db.transaction(() => {
    db.prepare(`UPDATE units SET ${sets}, updated_at = datetime('now') WHERE id = @id`)
      .run({ ...updates, id: unit.id });
    const action =
      'active' in updates && updates.active === 0 ? 'deactivate'
      : 'active' in updates && updates.active === 1 && !unit.active ? 'activate'
      : 'update';
    logAction({
      actor: req.user, action, entityType: 'unit',
      entityId: unit.id, itemName: updates.name || unit.name,
    });
    return unitRow(unit.id);
  })();

  res.json({ unit: result });
});

/**
 * Soft delete. Data referenced elsewhere is never destroyed — the unit is
 * deactivated and, only when nothing references it, may be hard-deleted.
 */
router.delete('/:id', requirePermission('manage_units'), (req, res) => {
  const unit = unitRow(req.params.id);
  if (!unit) return res.status(404).json({ error: 'Unit not found' });

  const refs =
    db.prepare('SELECT COUNT(*) n FROM users WHERE primary_unit_id = ?').get(unit.id).n +
    db.prepare('SELECT COUNT(*) n FROM unit_command WHERE unit_id = ?').get(unit.id).n;

  db.transaction(() => {
    db.prepare("UPDATE units SET active = 0, updated_at = datetime('now') WHERE id = ?").run(unit.id);
    logAction({
      actor: req.user, action: 'deactivate', entityType: 'unit',
      entityId: unit.id, itemName: unit.name,
      notes: refs ? `${refs} record(s) still reference this unit — retained.` : '',
    });
  })();

  res.json({
    ok: true,
    softDeleted: true,
    references: refs,
    message: refs
      ? `Unit deactivated. ${refs} record(s) still reference it, so no data was removed.`
      : 'Unit deactivated.',
  });
});

/* ----------------------------------------------------------------- logo ----*/

router.post(
  '/:id/logo',
  requirePermission('manage_units'),
  upload.single('image'),
  async (req, res, next) => {
    try {
      const unit = unitRow(req.params.id);
      if (!unit) return res.status(404).json({ error: 'Unit not found' });
      if (!req.file) return res.status(400).json({ error: 'No image uploaded' });

      const url = await saveImage(req.file, 'units');
      db.prepare("UPDATE units SET logo_url = ?, updated_at = datetime('now') WHERE id = ?")
        .run(url, unit.id);
      logAction({
        actor: req.user, action: 'update', entityType: 'unit',
        entityId: unit.id, itemName: unit.name, notes: 'Unit logo updated',
      });
      res.json({ unit: unitRow(unit.id) });
    } catch (e) { next(e); }
  }
);

/* ------------------------------------------------------- command / roster --*/

router.post('/:id/command', requirePermission('assign_units', 'manage_units'), (req, res) => {
  const unit = unitRow(req.params.id);
  if (!unit) return res.status(404).json({ error: 'Unit not found' });

  const { user_id, title = 'Commander' } = req.body || {};
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(user_id);
  if (!target) return res.status(404).json({ error: 'User not found' });

  const existing = db
    .prepare('SELECT 1 FROM unit_command WHERE unit_id = ? AND user_id = ? AND title = ?')
    .get(unit.id, target.id, title);
  if (existing) return res.status(409).json({ error: 'That soldier already holds this command position' });

  db.transaction(() => {
    db.prepare('INSERT INTO unit_command (unit_id, user_id, title) VALUES (?, ?, ?)')
      .run(unit.id, target.id, title);
    logAction({
      actor: req.user, target, action: 'assign', entityType: 'unit',
      entityId: unit.id, itemName: `${title}, ${unit.name}`,
    });
  })();

  res.status(201).json({ ok: true });
});

router.delete('/:id/command/:commandId', requirePermission('assign_units', 'manage_units'), (req, res) => {
  const row = db
    .prepare('SELECT c.*, u.name, u.rank FROM unit_command c JOIN users u ON u.id = c.user_id WHERE c.id = ?')
    .get(req.params.commandId);
  if (!row) return res.status(404).json({ error: 'Command assignment not found' });

  const unit = unitRow(row.unit_id);
  db.transaction(() => {
    db.prepare('DELETE FROM unit_command WHERE id = ?').run(row.id);
    logAction({
      actor: req.user,
      target: { id: row.user_id, name: row.name, rank: row.rank },
      action: 'remove', entityType: 'unit', entityId: unit.id,
      itemName: `${row.title}, ${unit.name}`,
    });
  })();

  res.json({ ok: true });
});

/** Add a soldier to this unit (sets their primary unit). */
router.post('/:id/personnel', requirePermission('assign_units'), (req, res) => {
  const unit = unitRow(req.params.id);
  if (!unit) return res.status(404).json({ error: 'Unit not found' });
  if (!unit.active) return res.status(400).json({ error: 'Cannot assign personnel to an inactive unit' });

  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.body?.user_id);
  if (!target) return res.status(404).json({ error: 'User not found' });

  db.transaction(() => {
    db.prepare("UPDATE users SET primary_unit_id = ?, updated_at = datetime('now') WHERE id = ?")
      .run(unit.id, target.id);
    logAction({
      actor: req.user, target, action: 'assign', entityType: 'unit',
      entityId: unit.id, itemName: unit.name, notes: req.body?.notes || '',
    });
  })();

  res.json({ ok: true });
});

router.delete('/:id/personnel/:userId', requirePermission('assign_units'), (req, res) => {
  const unit = unitRow(req.params.id);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.userId);
  if (!unit || !target) return res.status(404).json({ error: 'Not found' });
  if (target.primary_unit_id !== unit.id) {
    return res.status(400).json({ error: 'That soldier is not assigned to this unit' });
  }

  db.transaction(() => {
    db.prepare("UPDATE users SET primary_unit_id = NULL, updated_at = datetime('now') WHERE id = ?")
      .run(target.id);
    logAction({
      actor: req.user, target, action: 'remove', entityType: 'unit',
      entityId: unit.id, itemName: unit.name,
    });
  })();

  res.json({ ok: true });
});

export default router;
