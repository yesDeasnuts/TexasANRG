import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Avatar, Chip, Empty, Modal, RankSelect, useToast, fmtDate } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

export default function UserProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user: me, can } = useAuth();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [units, setUnits] = useState([]);
  const [roles, setRoles] = useState([]);
  const [editing, setEditing] = useState(false);
  const avatarInputRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setData(await api.get(`/users/${id}`));
      if (can('view_units')) setUnits((await api.get('/units' + qs({ status: 'active' }))).units);
      if (can('manage_roles')) setRoles((await api.get('/admin/roles')).roles);
    } catch (e) { toast.error('Could not load profile', e.message); }
  }, [id]); // eslint-disable-line

  useEffect(() => { load(); }, [load]);

  if (!data) return <div className="card"><Empty>Loading…</Empty></div>;

  const { user, badges, awards, command } = data;
  const canEdit = can('manage_personnel') || me?.id === user.id;

  const uploadAvatar = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await api.upload(`/users/${user.id}/avatar`, file);
      setData((d) => ({ ...d, user: res.user }));
      toast.success('Profile picture updated');
    } catch (err) {
      toast.error('Could not upload image', err.message);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="vstack">
      <section className="card">
        <div className="card__head">
          <button className="btn btn--icon" onClick={() => navigate(-1)} aria-label="Back">{Icon.back({})}</button>
          <div style={{ flex: 1 }}>
            <h2>Personnel Information</h2>
            <p>Service record and assigned qualifications</p>
          </div>
          {can('assign_badges', 'assign_awards', 'assign_units') ? (
            <button className="btn" onClick={() => navigate(`/awards-badges/assignments?user=${user.id}`)}>
              Assign badge / award
            </button>
          ) : null}
          {canEdit ? <button className="btn btn--primary" onClick={() => setEditing(true)}>Edit</button> : null}
        </div>

        <div className="card__body">
          <div className="profile__hero">
            <div className="profile__avatar-wrap">
              <Avatar user={user} size="avatar--lg" />
              {canEdit ? (
                <>
                  <button
                    type="button"
                    className="profile__avatar-edit"
                    onClick={() => avatarInputRef.current?.click()}
                    aria-label="Change profile picture"
                    title="Change profile picture"
                  >
                    {Icon.upload({ width: 13, height: 13 })}
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    style={{ display: 'none' }}
                    onChange={uploadAvatar}
                  />
                </>
              ) : null}
            </div>
            <div>
              <div style={{ fontSize: 20, fontWeight: 650 }}>{user.rank} {user.name}</div>
              <div className="muted">{user.position || 'No position assigned'}</div>
              <div className="hstack wrap" style={{ marginTop: 8, gap: 8 }}>
                <span className={`pill ${user.status === 'Active' ? 'pill--green' : ''}`}>{user.status}</span>
                {user.unit_name ? <span className="pill pill--blue">{user.unit_abbreviation}</span> : null}
                {user.role_name ? <span className="pill">{user.role_name}</span> : null}
              </div>
            </div>
            {user.unit_logo_url ? (
              <img src={user.unit_logo_url} alt="" width="72" height="72" style={{ objectFit: 'contain', marginLeft: 'auto' }} />
            ) : null}
          </div>

          <div className="profile__meta">
            <Meta label="Name" value={user.name} />
            <Meta label="Rank" value={user.rank || '—'} />
            <Meta label="Callsign" value={user.callsign || '—'} />
            <Meta label="Primary Unit" value={user.unit_name || 'Unassigned'} />
            <Meta label="Position" value={user.position || '—'} />
            <Meta label="Status" value={user.status} />
          </div>

          {command?.length ? (
            <div style={{ marginTop: 16 }}>
              <div className="metaitem__label">Command appointments</div>
              <div className="chiplist" style={{ marginTop: 8 }}>
                {command.map((c) => (
                  <span className="pill pill--blue" key={c.id}>{c.title} — {c.abbreviation}</span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </section>

      <div className="two-col">
        <section className="card">
          <div className="card__head" style={{ display: 'block' }}>
            <h3>Badges</h3>
            <p>{badges.length} qualification and combat badge{badges.length === 1 ? '' : 's'}</p>
          </div>
          <div className="card__body">
            <div className="chiplist">
              {badges.map((b) => <Chip key={b.assignment_id} item={b} tone="green" />)}
            </div>
            {badges.length === 0 ? <Empty>No badges assigned</Empty> : null}
            {badges.length ? (
              <table className="table" style={{ marginTop: 14 }}>
                <thead><tr><th>Badge</th><th>Awarded</th><th>By</th></tr></thead>
                <tbody>
                  {badges.map((b) => (
                    <tr key={`row-${b.assignment_id}`}>
                      <td>{b.name}</td>
                      <td className="faint mono">{fmtDate(b.awarded_at)}</td>
                      <td className="faint">{b.awarded_by_name ? `${b.awarded_by_rank || ''} ${b.awarded_by_name}` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        </section>

        <section className="card">
          <div className="card__head" style={{ display: 'block' }}>
            <h3>Awards</h3>
            <p>{awards.length} decoration{awards.length === 1 ? '' : 's'} and service award{awards.length === 1 ? '' : 's'}, in order of precedence</p>
          </div>
          <div className="card__body">
            <div className="chiplist">
              {awards.map((a) => <Chip key={a.assignment_id} item={a} tone="gold" />)}
            </div>
            {awards.length === 0 ? <Empty>No awards presented</Empty> : null}
            {awards.length ? (
              <table className="table" style={{ marginTop: 14 }}>
                <thead><tr><th>Award</th><th>Awarded</th><th>By</th><th>Notes</th></tr></thead>
                <tbody>
                  {awards.map((a) => (
                    <tr key={`row-${a.assignment_id}`}>
                      <td>{a.name}</td>
                      <td className="faint mono">{fmtDate(a.awarded_at)}</td>
                      <td className="faint">{a.awarded_by_name ? `${a.awarded_by_rank || ''} ${a.awarded_by_name}` : '—'}</td>
                      <td className="faint">{a.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        </section>
      </div>

      {editing ? (
        <EditUser
          user={user}
          units={units}
          roles={roles}
          onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); load(); }}
        />
      ) : null}
    </div>
  );
}

function Meta({ label, value }) {
  return (
    <div className="metaitem">
      <div className="metaitem__label">{label}</div>
      <div className="metaitem__value">{value}</div>
    </div>
  );
}

function EditUser({ user, units, roles, onClose, onSaved }) {
  const { can } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    name: user.name, rank: user.rank, callsign: user.callsign, position: user.position,
    status: user.status, email: user.email,
    primary_unit_id: user.primary_unit_id || '',
    role_id: user.role_id || '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setBusy(true);
    try {
      const payload = { ...form };
      if (!can('assign_units')) delete payload.primary_unit_id;
      else payload.primary_unit_id = payload.primary_unit_id ? Number(payload.primary_unit_id) : null;
      if (!can('manage_roles')) delete payload.role_id;
      else payload.role_id = payload.role_id ? Number(payload.role_id) : null;

      await api.patch(`/users/${user.id}`, payload);
      toast.success('Profile updated', form.name);
      onSaved();
    } catch (e) { toast.error('Could not save', e.message); }
    finally { setBusy(false); }
  };

  return (
    <Modal
      title={`Edit — ${user.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn--primary" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </>
      }
    >
      <div className="two-col" style={{ gap: 12 }}>
        <div className="field"><label>Name</label><input className="input" value={form.name} onChange={set('name')} /></div>
        <div className="field"><label>Rank</label><RankSelect value={form.rank} onChange={set('rank')} /></div>
        <div className="field"><label>Callsign</label><input className="input" value={form.callsign} onChange={set('callsign')} /></div>
        <div className="field"><label>Position</label><input className="input" value={form.position} onChange={set('position')} /></div>
        <div className="field"><label>Email</label><input className="input" value={form.email} onChange={set('email')} /></div>
        <div className="field">
          <label>Status</label>
          <select className="select" value={form.status} onChange={set('status')}>
            {['Active', 'Inactive', 'Leave', 'Discharged'].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        {can('assign_units') ? (
          <div className="field">
            <label>Primary unit</label>
            <select className="select" value={form.primary_unit_id} onChange={set('primary_unit_id')}>
              <option value="">Unassigned</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.abbreviation} — {u.name}</option>)}
            </select>
          </div>
        ) : null}
        {can('manage_roles') ? (
          <div className="field">
            <label>Role</label>
            <select className="select" value={form.role_id} onChange={set('role_id')}>
              <option value="">No role</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
