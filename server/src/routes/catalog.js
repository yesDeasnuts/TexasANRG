import { Router } from 'express';
import { db } from '../db.js';
import { logAction } from '../lib/audit.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { upload, saveImage } from '../lib/upload.js';

/**
 * Badges and awards are structurally the same kind of thing: a named,
 * categorised, image-bearing catalogue item that gets attached to users through
 * a join table. One factory builds both routers so behaviour stays identical
 * and new catalogues (qualifications, ribbons, personnel categories...) can be
 * added later by calling this again — no forked logic to keep in sync.
 */
export function makeCatalogRouter({
  table,            // 'badges' | 'awards'
  joinTable,        // 'user_badges' | 'user_awards'
  fkColumn,         // 'badge_id' | 'award_id'
  categoryField,    // 'type' | 'category'
  categories,       // allowed values
  folder,           // upload subfolder
  entityType,       // audit entity label
  perms,            // { view, manage }
  extraFields = [], // additional editable columns
  orderBy = 'sort_order, name',
}) {
  const router = Router();
  router.use(requireAuth);

  const row = (id) => db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);

  const listSql = `
    SELECT t.*,
           (SELECT COUNT(DISTINCT j.user_id) FROM ${joinTable} j WHERE j.${fkColumn} = t.id) AS holder_count
      FROM ${table} t`;

  /* ------------------------------------------------------------- listing ---*/
  router.get('/', requirePermission(perms.view), (req, res) => {
    const { q = '', category = 'all', status = 'all' } = req.query;
    const clauses = [];
    const params = [];

    if (q) {
      clauses.push('(t.name LIKE ? OR t.description LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }
    if (category !== 'all') {
      const wanted = String(category).split(',').map((s) => s.trim()).filter(Boolean);
      if (wanted.length) {
        clauses.push(`t.${categoryField} IN (${wanted.map(() => '?').join(',')})`);
        params.push(...wanted);
      }
    }
    if (status === 'active') clauses.push('t.active = 1');
    if (status === 'inactive') clauses.push('t.active = 0');

    const sql = `${listSql} ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''} ORDER BY t.${orderBy}`;
    res.json({ items: db.prepare(sql).all(...params), categories });
  });

  router.get('/:id', requirePermission(perms.view), (req, res) => {
    const item = db.prepare(`${listSql} WHERE t.id = ?`).get(req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });

    item.holders = db
      .prepare(
        `SELECT u.id, u.name, u.rank, u.callsign, j.awarded_at, j.notes
           FROM ${joinTable} j JOIN users u ON u.id = j.user_id
          WHERE j.${fkColumn} = ? ORDER BY j.awarded_at DESC`
      )
      .all(item.id);

    res.json({ item });
  });

  /* ------------------------------------------------------------ mutation ---*/
  router.post('/', requirePermission(perms.manage), (req, res) => {
    const b = req.body || {};
    if (!b.name) return res.status(400).json({ error: 'Name is required' });
    if (b[categoryField] && !categories.includes(b[categoryField])) {
      return res.status(400).json({ error: `Invalid ${categoryField}`, allowed: categories });
    }
    if (db.prepare(`SELECT 1 FROM ${table} WHERE name = ?`).get(b.name)) {
      return res.status(409).json({ error: 'An item with that name already exists' });
    }

    const cols = ['name', 'description', categoryField, 'icon_url', ...extraFields];
    const values = {
      name: b.name,
      description: b.description || '',
      [categoryField]: b[categoryField] || categories[0],
      icon_url: b.icon_url || null,
    };
    for (const f of extraFields) values[f] = b[f] ?? 0;

    const item = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO ${table} (${cols.join(', ')}, sort_order)
           VALUES (${cols.map((c) => '@' + c).join(', ')},
                   (SELECT IFNULL(MAX(sort_order), 0) + 1 FROM ${table}))`
        )
        .run(values);
      logAction({
        actor: req.user, action: 'create', entityType,
        entityId: info.lastInsertRowid, itemName: b.name,
      });
      return row(info.lastInsertRowid);
    })();

    res.status(201).json({ item });
  });

  router.patch('/:id', requirePermission(perms.manage), (req, res) => {
    const item = row(req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });

    const editable = ['name', 'description', categoryField, 'icon_url', 'active', 'sort_order', ...extraFields];
    const updates = {};
    for (const f of editable) if (f in (req.body || {})) updates[f] = req.body[f];
    if (categoryField in updates && !categories.includes(updates[categoryField])) {
      return res.status(400).json({ error: `Invalid ${categoryField}`, allowed: categories });
    }
    if (!Object.keys(updates).length) return res.json({ item });

    const sets = Object.keys(updates).map((k) => `${k} = @${k}`).join(', ');
    const updated = db.transaction(() => {
      db.prepare(`UPDATE ${table} SET ${sets}, updated_at = datetime('now') WHERE id = @id`)
        .run({ ...updates, id: item.id });
      const action =
        'active' in updates && updates.active === 0 ? 'deactivate'
        : 'active' in updates && updates.active === 1 && !item.active ? 'activate'
        : 'update';
      logAction({
        actor: req.user, action, entityType,
        entityId: item.id, itemName: updates.name || item.name,
      });
      return row(item.id);
    })();

    res.json({ item: updated });
  });

  /** Soft delete — the catalogue row survives so historical awards stay intact. */
  router.delete('/:id', requirePermission(perms.manage), (req, res) => {
    const item = row(req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });

    const refs = db
      .prepare(`SELECT COUNT(*) n FROM ${joinTable} WHERE ${fkColumn} = ?`)
      .get(item.id).n;

    db.transaction(() => {
      db.prepare(`UPDATE ${table} SET active = 0, updated_at = datetime('now') WHERE id = ?`)
        .run(item.id);
      logAction({
        actor: req.user, action: 'deactivate', entityType,
        entityId: item.id, itemName: item.name,
        notes: refs ? `Held by ${refs} soldier(s) — assignments retained.` : '',
      });
    })();

    res.json({
      ok: true,
      softDeleted: true,
      references: refs,
      message: refs
        ? `Deactivated. ${refs} soldier(s) still hold this, so nothing was deleted.`
        : 'Deactivated.',
    });
  });

  /* ---------------------------------------------------------------- image --*/
  router.post('/:id/image', requirePermission(perms.manage), upload.single('image'), async (req, res, next) => {
    try {
      const item = row(req.params.id);
      if (!item) return res.status(404).json({ error: 'Not found' });
      if (!req.file) return res.status(400).json({ error: 'No image uploaded' });

      const url = await saveImage(req.file, folder);
      db.prepare(`UPDATE ${table} SET icon_url = ?, updated_at = datetime('now') WHERE id = ?`)
        .run(url, item.id);
      logAction({
        actor: req.user, action: 'update', entityType,
        entityId: item.id, itemName: item.name, notes: 'Image updated',
      });
      res.json({ item: row(item.id) });
    } catch (e) { next(e); }
  });

  return router;
}
