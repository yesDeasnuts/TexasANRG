import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { logAction } from '../lib/audit.js';

const router = Router();
router.use(requireAuth);

const TIERS = ['enlisted', 'warrant', 'officer'];
const row = (id) => db.prepare('SELECT * FROM ranks WHERE id = ?').get(id);

// Reference data — anyone signed in can list ranks (they need the options to
// edit their own profile), not just people with view_personnel.
router.get('/', (req, res) => {
  const status = req.query.status === 'all' ? 'all' : 'active';
  const sql = status === 'active'
    ? 'SELECT * FROM ranks WHERE active = 1 ORDER BY sort_order'
    : 'SELECT * FROM ranks ORDER BY sort_order';
  res.json({ ranks: db.prepare(sql).all(), tiers: TIERS });
});

router.post('/', requirePermission('manage_personnel'), (req, res) => {
  const b = req.body || {};
  if (!b.abbreviation || !b.name) return res.status(400).json({ error: 'Abbreviation and name are required' });
  if (b.tier && !TIERS.includes(b.tier)) return res.status(400).json({ error: 'Invalid tier', allowed: TIERS });
  if (db.prepare('SELECT 1 FROM ranks WHERE abbreviation = ?').get(b.abbreviation)) {
    return res.status(409).json({ error: 'A rank with that abbreviation already exists' });
  }

  const item = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO ranks (abbreviation, name, tier, pay_grade, sort_order)
         VALUES (@abbreviation, @name, @tier, @pay_grade, (SELECT IFNULL(MAX(sort_order), 0) + 1 FROM ranks))`
      )
      .run({ abbreviation: b.abbreviation, name: b.name, tier: b.tier || 'enlisted', pay_grade: b.pay_grade || '' });
    logAction({ actor: req.user, action: 'create', entityType: 'rank', entityId: info.lastInsertRowid, itemName: b.abbreviation });
    return row(info.lastInsertRowid);
  })();

  res.status(201).json({ item });
});

router.patch('/:id', requirePermission('manage_personnel'), (req, res) => {
  const item = row(req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });

  const editable = ['abbreviation', 'name', 'tier', 'pay_grade', 'active', 'sort_order'];
  const updates = {};
  for (const f of editable) if (f in (req.body || {})) updates[f] = req.body[f];
  if (updates.tier && !TIERS.includes(updates.tier)) return res.status(400).json({ error: 'Invalid tier', allowed: TIERS });
  if (!Object.keys(updates).length) return res.json({ item });

  const sets = Object.keys(updates).map((k) => `${k} = @${k}`).join(', ');
  const updated = db.transaction(() => {
    db.prepare(`UPDATE ranks SET ${sets}, updated_at = datetime('now') WHERE id = @id`).run({ ...updates, id: item.id });
    logAction({ actor: req.user, action: 'update', entityType: 'rank', entityId: item.id, itemName: updates.abbreviation || item.abbreviation });
    return row(item.id);
  })();

  res.json({ item: updated });
});

router.delete('/:id', requirePermission('manage_personnel'), (req, res) => {
  const item = row(req.params.id);
  if (!item) return res.status(404).json({ error: 'Not found' });
  const refs = db.prepare('SELECT COUNT(*) n FROM users WHERE rank = ?').get(item.abbreviation).n;

  db.transaction(() => {
    db.prepare("UPDATE ranks SET active = 0, updated_at = datetime('now') WHERE id = ?").run(item.id);
    logAction({
      actor: req.user, action: 'deactivate', entityType: 'rank', entityId: item.id, itemName: item.abbreviation,
      notes: refs ? `Held by ${refs} soldier(s) — left as-is.` : '',
    });
  })();

  res.json({ ok: true, softDeleted: true, references: refs });
});

export default router;
