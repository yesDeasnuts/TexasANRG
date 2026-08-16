import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Modal, SearchBox, SearchSelect, RankSelect, useToast, Empty, Person } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

/**
 * Users (admin management) and Personnel (directory) share this component —
 * `directory` mode simply drops the admin-only controls. `archived` mode
 * shows access-removed accounts instead of the active roster (admin-only,
 * enforced server-side by GET /users?archived=1 requiring manage_personnel).
 */
export default function Users({ directory = false, archived = false }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [units, setUnits] = useState([]);
  const [roles, setRoles] = useState([]);
  const [q, setQ] = useState(params.get('q') || '');
  const [unit, setUnit] = useState('all');
  const [creating, setCreating] = useState(false);
  const [menu, setMenu] = useState(null); // { x, y, user }

  const load = useCallback(async () => {
    try {
      const [{ users }, u] = await Promise.all([
        api.get('/users' + qs({ q, unit, limit: 500, archived: archived ? 1 : undefined })),
        can('view_units') ? api.get('/units') : Promise.resolve({ units: [] }),
      ]);
      setUsers(users);
      setUnits(u.units);
      if (can('manage_roles')) setRoles((await api.get('/admin/roles')).roles);
    } catch (e) { toast.error('Could not load personnel', e.message); }
  }, [q, unit]); // eslint-disable-line

  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t); }, [load]);
  useEffect(() => { const n = new URLSearchParams(params); q ? n.set('q', q) : n.delete('q'); setParams(n, { replace: true }); }, [q]); // eslint-disable-line

  const openMenu = (e, u) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, user: u });
  };

  const setAccess = async (u, active) => {
    setMenu(null);
    try {
      await api.patch(`/users/${u.id}`, { active });
      toast.success(active ? 'Access restored' : 'Access removed', u.name);
      load();
    } catch (e) { toast.error('Could not update access', e.message); }
  };

  return (
    <>
      <section className="card">
        <div className="card__head">
          <div>
            <h2>{archived ? 'Archived Personnel' : directory ? 'Personnel Directory' : 'Users'}</h2>
            <p>
              {archived
                ? 'Accounts with access removed. Restore access to bring them back to the roster.'
                : directory
                ? 'All soldiers, their unit, position and status.'
                : 'Manage accounts, unit assignment, rank and access.'}
            </p>
          </div>
          <div className="card__spacer" />
          {!directory && !archived && can('manage_personnel') ? (
            <button className="btn btn--primary" onClick={() => setCreating(true)}>
              {Icon.plus({ width: 15, height: 15 })} Add User
            </button>
          ) : null}
        </div>

        <div className="card__body">
          <div className="filterbar">
            <SearchBox value={q} onChange={setQ} placeholder="Search by name, rank, callsign or position…" />
            <select className="select" style={{ width: 220 }} value={unit} onChange={(e) => setUnit(e.target.value)}>
              <option value="all">All units</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.abbreviation} — {u.name}</option>)}
            </select>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="table table--clickable">
              <thead>
                <tr>
                  <th>Soldier</th>
                  <th>Unit</th>
                  <th>Position</th>
                  <th>Status</th>
                  <th>Badges</th>
                  <th>Awards</th>
                  {!directory ? <th>Role</th> : null}
                  <th />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} onClick={() => navigate(`/users/${u.id}`)} onContextMenu={(e) => openMenu(e, u)}>
                    <td><Person user={u} sub={u.callsign} /></td>
                    <td>
                      {u.unit_name
                        ? <span className="pill pill--blue" title={u.unit_name}>{u.unit_abbreviation}</span>
                        : <span className="faint">Unassigned</span>}
                    </td>
                    <td className="muted">{u.position || '—'}</td>
                    <td><span className={`pill ${u.status === 'Active' ? 'pill--green' : ''}`}>{u.status}</span></td>
                    <td className="mono">{u.badge_count}</td>
                    <td className="mono">{u.award_count}</td>
                    {!directory ? <td className="muted">{u.role_name || '—'}</td> : null}
                    <td style={{ textAlign: 'right' }}>
                      {archived ? (
                        <button className="btn btn--sm" onClick={(e) => { e.stopPropagation(); setAccess(u, 1); }}>
                          Restore access
                        </button>
                      ) : (
                        <button
                          className="btn btn--sm"
                          onClick={(e) => { e.stopPropagation(); navigate(`/awards-badges/assignments?user=${u.id}`); }}
                        >
                          Awards &amp; Badges
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {users.length === 0 ? <Empty>No personnel match that search</Empty> : null}
        </div>
      </section>

      {creating ? (
        <CreateUser units={units} roles={roles} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); load(); }} />
      ) : null}

      {menu ? (
        <PersonContextMenu
          menu={menu}
          canManage={can('manage_personnel')}
          onClose={() => setMenu(null)}
          onView={() => { navigate(`/users/${menu.user.id}`); setMenu(null); }}
          onMessage={() => { navigate(`/messages/${menu.user.id}`); setMenu(null); }}
          onAssign={() => { navigate(`/awards-badges/assignments?user=${menu.user.id}`); setMenu(null); }}
          onSetAccess={(active) => setAccess(menu.user, active)}
        />
      ) : null}
    </>
  );
}

/** Right-click menu for a directory/roster row. Fixed-positioned, closes on outside click, Escape, or scroll. */
function PersonContextMenu({ menu, canManage, onClose, onView, onMessage, onAssign, onSetAccess }) {
  const { can } = useAuth();
  const ref = useRef(null);
  const { x, y, user } = menu;

  useEffect(() => {
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onClose, true);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  const left = Math.min(x, window.innerWidth - 220);
  const top = Math.min(y, window.innerHeight - 220);
  const canAssign = can('assign_badges', 'assign_awards', 'assign_units');

  return (
    <div className="ctxmenu" ref={ref} style={{ left, top }}>
      <div className="ctxmenu__header">{user.rank ? `${user.rank} ` : ''}{user.name}</div>
      <button className="ctxmenu__item" onClick={onView}>View profile</button>
      <button className="ctxmenu__item" onClick={onMessage}>Message</button>
      {canAssign ? <button className="ctxmenu__item" onClick={onAssign}>Assign badge / award</button> : null}
      {canManage ? (
        <>
          <div className="ctxmenu__divider" />
          {user.active === 0 ? (
            <button className="ctxmenu__item" onClick={() => onSetAccess(1)}>Restore access</button>
          ) : (
            <button className="ctxmenu__item ctxmenu__item--danger" onClick={() => onSetAccess(0)}>Remove access</button>
          )}
        </>
      ) : null}
    </div>
  );
}

function CreateUser({ units, roles, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({
    username: '', email: '', password: '', name: '', rank: '', callsign: '', position: '',
    status: 'Active', primary_unit_id: '', role_id: '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setBusy(true);
    try {
      const payload = {
        ...form,
        primary_unit_id: form.primary_unit_id ? Number(form.primary_unit_id) : null,
        role_id: form.role_id ? Number(form.role_id) : null,
      };
      const res = await api.post('/users', payload);
      toast.success('User created', res.user.name);
      onSaved();
    } catch (e) { toast.error('Could not create user', e.message); }
    finally { setBusy(false); }
  };

  return (
    <Modal
      title="New user"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn--primary" disabled={busy || !form.username || !form.email || !form.name || !form.password} onClick={save}>
            {busy ? 'Creating…' : 'Create'}
          </button>
        </>
      }
    >
      <div className="two-col" style={{ gap: 12 }}>
        <div className="field"><label>Full name</label><input className="input" value={form.name} onChange={set('name')} /></div>
        <div className="field"><label>Rank</label><RankSelect value={form.rank} onChange={set('rank')} /></div>
        <div className="field"><label>Username</label><input className="input" value={form.username} onChange={set('username')} /></div>
        <div className="field"><label>Email</label><input className="input" type="email" value={form.email} onChange={set('email')} /></div>
        <div className="field"><label>Callsign</label><input className="input" value={form.callsign} onChange={set('callsign')} /></div>
        <div className="field"><label>Position</label><input className="input" value={form.position} onChange={set('position')} /></div>
        <div className="field">
          <label>Primary unit</label>
          <select className="select" value={form.primary_unit_id} onChange={set('primary_unit_id')}>
            <option value="">Unassigned</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.abbreviation} — {u.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Role</label>
          <select className="select" value={form.role_id} onChange={set('role_id')}>
            <option value="">No role</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>
      </div>
      <div className="field"><label>Temporary password</label><input className="input" type="text" value={form.password} onChange={set('password')} /></div>
    </Modal>
  );
}
