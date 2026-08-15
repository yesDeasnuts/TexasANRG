import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requirePermission } from '../middleware/auth.js';
import { logAction } from '../lib/audit.js';
import { PERMISSIONS } from '../lib/permissions.js';

const router = Router();
router.use(requireAuth);

/* ----------------------------------------------------------- audit logs ----*/

router.get('/audit-logs', requirePermission('view_audit_logs'), (req, res) => {
  const { q = '', entity = 'all', action = 'all', user_id, limit = 100, offset = 0 } = req.query;
  const clauses = [];
  const params = [];

  if (q) {
    clauses.push('(message LIKE ? OR actor_name LIKE ? OR target_name LIKE ? OR item_name LIKE ?)');
    params.push(...Array(4).fill(`%${q}%`));
  }
  if (entity !== 'all') { clauses.push('entity_type = ?'); params.push(entity); }
  if (action !== 'all') { clauses.push('action = ?'); params.push(action); }
  if (user_id) { clauses.push('(target_user_id = ? OR actor_id = ?)'); params.push(user_id, user_id); }

  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const logs = db
    .prepare(`SELECT * FROM audit_logs ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...params, Number(limit), Number(offset));
  const total = db.prepare(`SELECT COUNT(*) n FROM audit_logs ${where}`).get(...params).n;

  res.json({ logs, total });
});

/* ------------------------------------------------------ roles & perms ------*/

router.get('/permissions', requirePermission('manage_roles', 'view_personnel'), (_req, res) => {
  res.json({ permissions: db.prepare('SELECT * FROM permissions ORDER BY category, key').all(), catalogue: PERMISSIONS });
});

router.get('/roles', requirePermission('manage_roles', 'view_personnel'), (_req, res) => {
  const roles = db.prepare('SELECT * FROM roles ORDER BY id').all();
  const links = db
    .prepare('SELECT rp.role_id, p.key FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id')
    .all();
  const counts = db.prepare('SELECT role_id, COUNT(*) n FROM users WHERE active = 1 GROUP BY role_id').all();
  const cMap = Object.fromEntries(counts.map((r) => [r.role_id, r.n]));

  res.json({
    roles: roles.map((r) => ({
      ...r,
      user_count: cMap[r.id] || 0,
      permissions: links.filter((l) => l.role_id === r.id).map((l) => l.key),
    })),
  });
});

router.post('/roles', requirePermission('manage_roles'), (req, res) => {
  const { name, description = '', permissions = [] } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Name is required' });
  if (db.prepare('SELECT 1 FROM roles WHERE name = ?').get(name)) {
    return res.status(409).json({ error: 'A role with that name already exists' });
  }

  const id = db.transaction(() => {
    const info = db.prepare('INSERT INTO roles (name, description) VALUES (?, ?)').run(name, description);
    setPermissions(info.lastInsertRowid, permissions);
    logAction({ actor: req.user, action: 'create', entityType: 'role', entityId: info.lastInsertRowid, itemName: name });
    return info.lastInsertRowid;
  })();

  res.status(201).json({ role: db.prepare('SELECT * FROM roles WHERE id = ?').get(id) });
});

router.patch('/roles/:id', requirePermission('manage_roles'), (req, res) => {
  const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(req.params.id);
  if (!role) return res.status(404).json({ error: 'Role not found' });

  const { name, description, permissions } = req.body || {};
  db.transaction(() => {
    if (name || description !== undefined) {
      db.prepare("UPDATE roles SET name = ?, description = ?, updated_at = datetime('now') WHERE id = ?")
        .run(name ?? role.name, description ?? role.description, role.id);
    }
    if (Array.isArray(permissions)) setPermissions(role.id, permissions);
    logAction({ actor: req.user, action: 'update', entityType: 'role', entityId: role.id, itemName: name ?? role.name });
  })();

  res.json({ ok: true });
});

function setPermissions(roleId, keys) {
  db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(roleId);
  const permId = db.prepare('SELECT id FROM permissions WHERE key = ?');
  const link = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
  for (const k of keys) {
    const p = permId.get(k);
    if (p) link.run(roleId, p.id);
  }
}

/* ------------------------------------------------------------ dashboard ----*/

router.get('/stats', requireAuth, (_req, res) => {
  const one = (sql) => db.prepare(sql).get().n;
  res.json({
    stats: {
      personnel: one('SELECT COUNT(*) n FROM users WHERE active = 1'),
      units: one('SELECT COUNT(*) n FROM units WHERE active = 1'),
      badges: one('SELECT COUNT(*) n FROM badges WHERE active = 1'),
      awards: one('SELECT COUNT(*) n FROM awards WHERE active = 1'),
      badges_assigned: one('SELECT COUNT(*) n FROM user_badges'),
      awards_assigned: one('SELECT COUNT(*) n FROM user_awards'),
    },
    recent: db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 8').all(),
    unitBreakdown: db
      .prepare(
        `SELECT un.id, un.name, un.abbreviation, un.logo_url,
                (SELECT COUNT(*) FROM users u WHERE u.primary_unit_id = un.id AND u.active = 1) AS personnel
           FROM units un WHERE un.active = 1 ORDER BY un.sort_order`
      )
      .all(),
  });
});

export default router;
