import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { logAction } from '../lib/audit.js';

const router = Router();
router.use(requireAuth);

const SELECT = `
  SELECT a.*, u.rank author_rank, u.name author_name,
         un.name unit_name, un.abbreviation unit_abbreviation
  FROM announcements a
  LEFT JOIN users u ON u.id = a.created_by
  LEFT JOIN units un ON un.id = a.unit_id
`;
const row = (id) => db.prepare(`${SELECT} WHERE a.id = ?`).get(id);

// Everyone signed in reads the feed — posting is gated below.
router.get('/', (req, res) => {
  const items = db.prepare(`${SELECT} WHERE a.active = 1 ORDER BY a.pinned DESC, a.created_at DESC`).all();
  res.json({ items });
});

router.post('/', requirePermission('manage_announcements'), (req, res) => {
  const b = req.body || {};
  if (!b.title?.trim() || !b.body?.trim()) return res.status(400).json({ error: 'Title and body are required' });
  if (b.unit_id && !db.prepare('SELECT 1 FROM units WHERE id = ?').get(b.unit_id)) {
    return res.status(400).json({ error: 'Unknown unit' });
  }

  const item = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO announcements (title, body, unit_id, pinned, created_by)
         VALUES (@title, @body, @unit_id, @pinned, @created_by)`
      )
      .run({
        title: b.title.trim(),
        body: b.body.trim(),
        unit_id: b.unit_id || null,
        pinned: b.pinned ? 1 : 0,
        created_by: req.user.id,
      });
    logAction({ actor: req.user, action: 'create', entityType: 'announcement', entityId: info.lastInsertRowid, itemName: b.title.trim() });
    return row(info.lastInsertRowid);
  })();

  res.status(201).json({ item });
});

router.patch('/:id', requirePermission('manage_announcements'), (req, res) => {
  const item = row(req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });

  const editable = ['title', 'body', 'unit_id', 'pinned', 'active'];
  const updates = {};
  for (const f of editable) if (f in (req.body || {})) updates[f] = req.body[f];
  if (updates.unit_id && !db.prepare('SELECT 1 FROM units WHERE id = ?').get(updates.unit_id)) {
    return res.status(400).json({ error: 'Unknown unit' });
  }
  if (!Object.keys(updates).length) return res.json({ item });

  const sets = Object.keys(updates).map((k) => `${k} = @${k}`).join(', ');
  const updated = db.transaction(() => {
    db.prepare(`UPDATE announcements SET ${sets}, updated_at = datetime('now') WHERE id = @id`).run({ ...updates, id: item.id });
    logAction({ actor: req.user, action: 'update', entityType: 'announcement', entityId: item.id, itemName: updates.title || item.title });
    return row(item.id);
  })();

  res.json({ item: updated });
});

router.delete('/:id', requirePermission('manage_announcements'), (req, res) => {
  const item = row(req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });

  db.transaction(() => {
    db.prepare("UPDATE announcements SET active = 0, updated_at = datetime('now') WHERE id = ?").run(item.id);
    logAction({ actor: req.user, action: 'deactivate', entityType: 'announcement', entityId: item.id, itemName: item.title });
  })();

  res.json({ ok: true, softDeleted: true });
});

export default router;
