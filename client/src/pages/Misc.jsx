import { useCallback, useEffect, useState } from 'react';
import { api, qs } from '../api.js';
import { useAuth } from '../auth.jsx';
import { SearchBox, useToast, Empty, fmtDateTime } from '../components/ui.jsx';

/* =============================================================== audit log ==*/

export function AuditLogs() {
  const toast = useToast();
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [entity, setEntity] = useState('all');
  const [action, setAction] = useState('all');

  const load = useCallback(async () => {
    try {
      const res = await api.get('/admin/audit-logs' + qs({ q, entity, action, limit: 200 }));
      setLogs(res.logs); setTotal(res.total);
    } catch (e) { toast.error('Could not load audit log', e.message); }
  }, [q, entity, action]); // eslint-disable-line

  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t); }, [load]);

  return (
    <section className="card">
      <div className="card__head" style={{ display: 'block' }}>
        <h2>Audit Logs</h2>
        <p>Every assignment, removal and catalogue change, with the administrator who made it.</p>
      </div>
      <div className="card__body">
        <div className="filterbar">
          <SearchBox value={q} onChange={setQ} placeholder="Search log entries…" />
          <select className="select" style={{ width: 150 }} value={entity} onChange={(e) => setEntity(e.target.value)}>
            <option value="all">All entities</option>
            {['badge', 'award', 'unit', 'user', 'role'].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
          <select className="select" style={{ width: 150 }} value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="all">All actions</option>
            {['assign', 'remove', 'award', 'revoke', 'create', 'update', 'deactivate', 'activate', 'login'].map((v) => (
              <option key={v} value={v}>{v}</option>
            ))}
          </select>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr><th>Timestamp</th><th>Administrator</th><th>Action</th><th>Item</th><th>Target</th><th>Notes</th></tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="faint mono" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(l.created_at)}</td>
                  <td>{l.actor_name || '—'}</td>
                  <td><span className={`pill ${toneFor(l.action)}`}>{l.action}</span></td>
                  <td>{l.item_name || '—'} <span className="faint">({l.entity_type})</span></td>
                  <td>{l.target_name || '—'}</td>
                  <td className="faint">{l.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {logs.length === 0 ? <Empty>No log entries match those filters</Empty> : null}
        <p className="faint" style={{ marginTop: 12 }}>Showing {logs.length} of {total} entries</p>
      </div>
    </section>
  );
}

const toneFor = (a) =>
  ['assign', 'award', 'create', 'activate'].includes(a) ? 'pill--green'
  : ['remove', 'revoke', 'deactivate'].includes(a) ? 'pill--red'
  : 'pill--blue';

/* ================================================================== roles ===*/

export function Roles() {
  const toast = useToast();
  const { can } = useAuth();
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState([]);

  const load = useCallback(async () => {
    try {
      const [r, p] = await Promise.all([api.get('/admin/roles'), api.get('/admin/permissions')]);
      setRoles(r.roles); setPermissions(p.permissions);
      setSelected((s) => s ?? r.roles[0] ?? null);
    } catch (e) { toast.error('Could not load roles', e.message); }
  }, []); // eslint-disable-line

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setDraft(selected?.permissions || []); }, [selected]);

  const byCategory = permissions.reduce((acc, p) => {
    (acc[p.category] ||= []).push(p);
    return acc;
  }, {});

  const save = async () => {
    try {
      await api.patch(`/admin/roles/${selected.id}`, { permissions: draft });
      toast.success('Role updated', selected.name);
      load();
    } catch (e) { toast.error('Could not save role', e.message); }
  };

  return (
    <div className="two-col">
      <section className="card">
        <div className="card__head" style={{ display: 'block' }}>
          <h2>Roles</h2>
          <p>Every backend operation verifies these permissions server-side.</p>
        </div>
        <div className="card__body">
          <table className="table table--clickable">
            <thead><tr><th>Role</th><th>Users</th><th>Permissions</th></tr></thead>
            <tbody>
              {roles.map((r) => (
                <tr key={r.id} onClick={() => setSelected(r)} style={selected?.id === r.id ? { background: '#16283a' } : undefined}>
                  <td>
                    <div style={{ fontWeight: 550 }}>{r.name}</div>
                    <div className="faint">{r.description}</div>
                  </td>
                  <td className="mono">{r.user_count}</td>
                  <td className="mono">{r.permissions.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card__head" style={{ display: 'block' }}>
          <h3>{selected ? `Permissions — ${selected.name}` : 'Permissions'}</h3>
          <p>{can('manage_roles') ? 'Toggle a permission then save.' : 'Read-only — you cannot manage roles.'}</p>
        </div>
        <div className="card__body">
          {Object.entries(byCategory).map(([cat, perms]) => (
            <div key={cat} style={{ marginBottom: 16 }}>
              <div className="metaitem__label" style={{ marginBottom: 8 }}>{cat}</div>
              <div className="vstack" style={{ gap: 6 }}>
                {perms.map((p) => (
                  <label key={p.key} className="hstack" style={{ gap: 9, alignItems: 'flex-start' }}>
                    <input
                      type="checkbox"
                      checked={draft.includes(p.key)}
                      disabled={!can('manage_roles')}
                      onChange={(e) =>
                        setDraft((d) => (e.target.checked ? [...d, p.key] : d.filter((k) => k !== p.key)))
                      }
                      style={{ marginTop: 3 }}
                    />
                    <span>
                      <code style={{ fontSize: 12 }}>{p.key}</code>
                      <div className="faint">{p.description}</div>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ))}
          {can('manage_roles') && selected ? (
            <button className="btn btn--primary btn--block" onClick={save}>Save permissions</button>
          ) : null}
          {!selected ? <Empty>Select a role</Empty> : null}
        </div>
      </section>
    </div>
  );
}

/* ============================================================ placeholders ==*/

export function ModulePlaceholder({ title, description, points = [] }) {
  const { user } = useAuth();
  return (
    <section className="card">
      <div className="card__head" style={{ display: 'block' }}>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <div className="card__body">
        <p className="muted">
          This module is wired into the same navigation, permission and unit model as the rest of the
          platform. Your unit context is carried through automatically:
        </p>
        <div className="hstack wrap" style={{ gap: 8, margin: '12px 0 18px' }}>
          <span className="pill pill--blue">{user?.unit_name || 'Unassigned'}</span>
          <span className="pill">{user?.rank} {user?.name}</span>
          {user?.callsign ? <span className="pill">{user.callsign}</span> : null}
          <span className="pill">{user?.position || '—'}</span>
        </div>
        {points.length ? (
          <ul className="muted" style={{ paddingLeft: 18, lineHeight: 1.8 }}>
            {points.map((p) => <li key={p}>{p}</li>)}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
