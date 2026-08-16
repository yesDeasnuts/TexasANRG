import { Router } from 'express';
import { db } from '../db.js';
import { requireAuth, requirePermission, hasPermission } from '../middleware/auth.js';
import { logAction } from '../lib/audit.js';
import { broadcast } from '../lib/realtime.js';

const router = Router();
router.use(requireAuth, requirePermission('view_cad'));

/** Sonoran-style unit status board codes. */
export const STATUS_CODES = [
  { code: '10-8', label: 'Available', tone: 'green' },
  { code: '10-6', label: 'Busy', tone: 'gold' },
  { code: '10-11', label: 'En Route', tone: 'blue' },
  { code: '10-23', label: 'On Scene', tone: 'blue' },
  { code: '10-97', label: 'Arrived', tone: 'blue' },
  { code: '10-7', label: 'Out of Service', tone: 'gray' },
  { code: '10-100', label: 'Emergency', tone: 'red' },
];
const CODES = STATUS_CODES.map((s) => s.code);

router.get('/units', (req, res) => {
  const units = db
    .prepare(
      `SELECT u.id, u.name, u.rank, u.callsign, u.position, u.avatar_url, u.cad_status, u.cad_status_at,
              un.name AS unit_name, un.abbreviation AS unit_abbreviation
         FROM users u
         LEFT JOIN units un ON un.id = u.primary_unit_id
        WHERE u.active = 1
        ORDER BY u.name`
    )
    .all();
  res.json({ units, statusCodes: STATUS_CODES, canDispatchOthers: hasPermission(req.user, 'manage_cad') });
});

/**
 * Self-service by default. A dispatcher (manage_cad — Officers, NCOs and
 * Administrators) can set anyone's status, same as a real dispatch console.
 */
router.patch('/status', (req, res) => {
  const { status } = req.body || {};
  if (!CODES.includes(status)) return res.status(400).json({ error: 'Invalid status code' });

  const targetId = Number(req.body?.user_id) || req.user.id;
  if (targetId !== req.user.id && !hasPermission(req.user, 'manage_cad')) {
    return res.status(403).json({ error: 'Insufficient permissions', required: ['manage_cad'] });
  }
  const target = db.prepare('SELECT id, name, rank FROM users WHERE id = ? AND active = 1').get(targetId);
  if (!target) return res.status(404).json({ error: 'User not found' });

  db.prepare("UPDATE users SET cad_status = ?, cad_status_at = datetime('now'), cad_status_by = ? WHERE id = ?")
    .run(status, req.user.id, targetId);

  if (targetId !== req.user.id) {
    logAction({
      actor: req.user, target, action: 'update', entityType: 'status',
      entityId: targetId, itemName: status,
      message: `${req.user.rank || ''} ${req.user.name}`.trim() + ` set ${target.rank || ''} ${target.name}`.trim() + `'s status to ${status}`,
    });
  }

  const row = { id: targetId, cad_status: status, cad_status_at: new Date().toISOString(), cad_status_by: req.user.id };
  broadcast('cad', { type: 'status', unit: row });
  res.json({ ok: true, cad_status: status });
});

function callWithUnits(callId) {
  const call = db.prepare('SELECT * FROM cad_calls WHERE id = ?').get(callId);
  if (!call) return null;
  const units = db
    .prepare(
      `SELECT u.id, u.name, u.rank, u.callsign
         FROM cad_call_units ccu JOIN users u ON u.id = ccu.user_id
        WHERE ccu.call_id = ?
        ORDER BY ccu.assigned_at`
    )
    .all(callId);
  return { ...call, units };
}

router.get('/calls', (_req, res) => {
  const ids = db.prepare("SELECT id FROM cad_calls WHERE status != 'closed' ORDER BY priority, created_at DESC").all();
  res.json({ calls: ids.map((r) => callWithUnits(r.id)) });
});

router.post('/calls', requirePermission('manage_cad'), (req, res) => {
  const b = req.body || {};
  if (!b.type || !b.location) {
    return res.status(400).json({ error: 'Call type and location are required' });
  }
  const priority = ['1', '2', '3', '4'].includes(String(b.priority)) ? String(b.priority) : '3';

  const call = db.transaction(() => {
    const next = db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS n FROM cad_calls').get().n;
    const number = `CFS-${String(next).padStart(5, '0')}`;
    const info = db
      .prepare(
        `INSERT INTO cad_calls (number, type, location, description, priority, status, created_by)
         VALUES (@number, @type, @location, @description, @priority, 'open', @created_by)`
      )
      .run({
        number,
        type: b.type,
        location: b.location,
        description: b.description || '',
        priority,
        created_by: req.user.id,
      });
    logAction({
      actor: req.user, action: 'create', entityType: 'call',
      entityId: info.lastInsertRowid, itemName: `${number} — ${b.type}`,
    });
    return callWithUnits(info.lastInsertRowid);
  })();

  broadcast('cad', { type: 'call-created', call });
  res.status(201).json({ call });
});

router.post('/calls/:id/units', (req, res) => {
  const callId = Number(req.params.id);
  const call = db.prepare('SELECT * FROM cad_calls WHERE id = ?').get(callId);
  if (!call) return res.status(404).json({ error: 'Call not found' });
  if (call.status === 'closed') return res.status(409).json({ error: 'Call is closed' });

  // Self-dispatch is allowed for anyone with CAD access; assigning someone
  // else onto a call requires manage_cad.
  const userId = Number(req.body?.user_id) || req.user.id;
  if (userId !== req.user.id && !hasPermission(req.user, 'manage_cad')) {
    return res.status(403).json({ error: 'Insufficient permissions', required: ['manage_cad'] });
  }
  const target = db.prepare('SELECT id, name, rank FROM users WHERE id = ? AND active = 1').get(userId);
  if (!target) return res.status(404).json({ error: 'User not found' });

  db.prepare('INSERT OR IGNORE INTO cad_call_units (call_id, user_id) VALUES (?, ?)').run(callId, userId);
  db.prepare("UPDATE cad_calls SET status = 'assigned', updated_at = datetime('now') WHERE id = ?").run(callId);
  logAction({
    actor: req.user, target, action: 'assign', entityType: 'call',
    entityId: callId, itemName: call.number,
  });

  const updated = callWithUnits(callId);
  broadcast('cad', { type: 'call-updated', call: updated });
  res.json({ call: updated });
});

router.delete('/calls/:id/units/:userId', (req, res) => {
  const callId = Number(req.params.id);
  const userId = Number(req.params.userId);
  const call = db.prepare('SELECT * FROM cad_calls WHERE id = ?').get(callId);
  if (!call) return res.status(404).json({ error: 'Call not found' });
  if (userId !== req.user.id && !hasPermission(req.user, 'manage_cad')) {
    return res.status(403).json({ error: 'Insufficient permissions', required: ['manage_cad'] });
  }

  db.prepare('DELETE FROM cad_call_units WHERE call_id = ? AND user_id = ?').run(callId, userId);
  const remaining = db.prepare('SELECT COUNT(*) n FROM cad_call_units WHERE call_id = ?').get(callId).n;
  if (remaining === 0 && call.status === 'assigned') {
    db.prepare("UPDATE cad_calls SET status = 'open', updated_at = datetime('now') WHERE id = ?").run(callId);
  }
  logAction({ actor: req.user, action: 'remove', entityType: 'call', entityId: callId, itemName: call.number });

  const updated = callWithUnits(callId);
  broadcast('cad', { type: 'call-updated', call: updated });
  res.json({ call: updated });
});

router.patch('/calls/:id', requirePermission('manage_cad'), (req, res) => {
  const callId = Number(req.params.id);
  const call = db.prepare('SELECT * FROM cad_calls WHERE id = ?').get(callId);
  if (!call) return res.status(404).json({ error: 'Call not found' });

  const b = req.body || {};
  if (b.status === 'closed') {
    db.prepare("UPDATE cad_calls SET status = 'closed', closed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(callId);
    logAction({ actor: req.user, action: 'update', entityType: 'call', entityId: callId, itemName: `${call.number} closed` });
  } else {
    const updates = {};
    for (const f of ['type', 'location', 'description', 'priority']) if (f in b) updates[f] = b[f];
    if (Object.keys(updates).length) {
      const sets = Object.keys(updates).map((k) => `${k} = @${k}`).join(', ');
      db.prepare(`UPDATE cad_calls SET ${sets}, updated_at = datetime('now') WHERE id = @id`).run({ ...updates, id: callId });
      logAction({ actor: req.user, action: 'update', entityType: 'call', entityId: callId, itemName: call.number });
    }
  }

  const updated = callWithUnits(callId);
  broadcast('cad', { type: 'call-updated', call: updated });
  res.json({ call: updated });
});

export default router;
