import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Modal, SearchBox, SearchSelect, useToast, Empty, fmtDate, Person } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

/* ============================================================ unit listing ==*/

export function UnitsPage({ manage = false }) {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [units, setUnits] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    try {
      const { units } = await api.get('/units' + qs({ q, status }));
      setUnits(units);
    } catch (e) { toast.error('Could not load units', e.message); }
  }, [q, status]); // eslint-disable-line

  useEffect(() => { const t = setTimeout(load, 180); return () => clearTimeout(t); }, [load]);

  const canManage = manage && can('manage_units');

  const deactivate = async (unit) => {
    try {
      const res = await api.del(`/units/${unit.id}`);
      toast.success('Unit deactivated', res.message);
      load();
    } catch (e) { toast.error('Could not deactivate', e.message); }
  };

  return (
    <>
      <section className="card">
        <div className="card__head">
          <div>
            <h2>{manage ? 'Manage Units' : 'Units'}</h2>
            <p>
              {manage
                ? 'Create, edit and deactivate organizational units. Units referenced elsewhere are never hard-deleted.'
                : 'Organizational units and their assigned personnel.'}
            </p>
          </div>
          <div className="card__spacer" />
          {can('manage_units') ? (
            <button className="btn btn--primary" onClick={() => setEditing({})}>
              {Icon.plus({ width: 15, height: 15 })} Add Unit
            </button>
          ) : null}
        </div>

        <div className="card__body">
          <div className="filterbar">
            <SearchBox value={q} onChange={setQ} placeholder="Search units…" />
            {['all', 'active', 'inactive'].map((s) => (
              <button key={s} className={`filterchip ${status === s ? 'is-active' : ''}`} onClick={() => setStatus(s)}>
                {s[0].toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>

          <div className="unitgrid">
            {units.map((u) => (
              <div className={`unitcard ${u.active ? '' : 'unitcard--inactive'}`} key={u.id}>
                {u.logo_url ? <img className="unitcard__logo" src={u.logo_url} alt="" /> : <div className="unitcard__logo" />}
                <div className="unitcard__name">{u.name}</div>
                <div className="unitcard__abbr">{u.abbreviation}</div>
                <div className="unitcard__status">
                  <span className={`dot ${u.active ? 'dot--green' : 'dot--gray'}`} />
                  {u.active ? 'Active' : 'Inactive'}
                </div>
                <div className="faint" style={{ marginTop: 6 }}>{u.personnel_count} personnel</div>
                <div className="unitcard__actions">
                  <button className="btn btn--icon" title="Open roster" onClick={() => navigate(`/units/${u.id}`)}>
                    {Icon.personnel({ width: 15, height: 15 })}
                  </button>
                  {canManage ? (
                    <>
                      <button className="btn btn--icon" title="Edit unit" onClick={() => setEditing(u)}>
                        {Icon.edit({ width: 15, height: 15 })}
                      </button>
                      {u.active ? (
                        <button className="btn btn--icon" title="Deactivate unit" onClick={() => deactivate(u)}>
                          {Icon.trash({ width: 15, height: 15 })}
                        </button>
                      ) : (
                        <button className="btn btn--sm" onClick={async () => { await api.patch(`/units/${u.id}`, { active: 1 }); load(); }}>
                          Reactivate
                        </button>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
          {units.length === 0 ? <Empty>No units match that search</Empty> : null}
        </div>
      </section>

      {editing ? (
        <UnitEditor unit={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      ) : null}
    </>
  );
}

/* ============================================================= unit editor ==*/

function UnitEditor({ unit, onClose, onSaved }) {
  const toast = useToast();
  const fileRef = useRef(null);
  const [form, setForm] = useState({
    name: unit?.name || '',
    abbreviation: unit?.abbreviation || '',
    description: unit?.description || '',
  });
  const [logo, setLogo] = useState(unit?.logo_url || null);
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setBusy(true);
    try {
      const res = unit ? await api.patch(`/units/${unit.id}`, form) : await api.post('/units', form);
      toast.success(unit ? 'Unit updated' : 'Unit created', res.unit.name);
      onSaved();
    } catch (e) { toast.error('Could not save', e.message); }
    finally { setBusy(false); }
  };

  const pickLogo = async (file) => {
    if (!file || !unit) return;
    setBusy(true);
    try {
      const res = await api.upload(`/units/${unit.id}/logo`, file);
      setLogo(res.unit.logo_url);
      toast.success('Logo updated', res.unit.name);
    } catch (e) { toast.error('Upload failed', e.message); }
    finally { setBusy(false); }
  };

  return (
    <Modal
      title={unit ? `Edit Unit — ${unit.name}` : 'New Unit'}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn--primary" onClick={save} disabled={busy || !form.name || !form.abbreviation}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <div className="hstack" style={{ alignItems: 'flex-start', gap: 16, marginBottom: 14 }}>
        <div style={{ textAlign: 'center' }}>
          {logo ? <img src={logo} alt="" width="86" height="86" style={{ objectFit: 'contain' }} />
                : <div style={{ width: 86, height: 86, background: 'var(--card-2)', border: '1px solid var(--line)', borderRadius: 10 }} />}
          {unit ? (
            <>
              <input ref={fileRef} type="file" accept="image/png,image/webp,image/svg+xml,image/jpeg"
                     style={{ display: 'none' }} onChange={(e) => pickLogo(e.target.files?.[0])} />
              <button className="btn btn--sm" style={{ marginTop: 8 }} onClick={() => fileRef.current?.click()} disabled={busy}>
                {Icon.upload({ width: 13, height: 13 })} Logo
              </button>
            </>
          ) : <div className="faint" style={{ fontSize: 10.5, marginTop: 8, maxWidth: 92 }}>Save first, then upload a logo</div>}
        </div>
        <div style={{ flex: 1 }}>
          <div className="field">
            <label>Unit name</label>
            <input className="input" value={form.name} onChange={set('name')} />
          </div>
          <div className="field">
            <label>Abbreviation</label>
            <input className="input" value={form.abbreviation} onChange={set('abbreviation')} />
          </div>
        </div>
      </div>
      <div className="field">
        <label>Description</label>
        <textarea className="input" value={form.description} onChange={set('description')} />
      </div>
      {unit ? <p className="faint">Created {fmtDate(unit.created_at)} · Last modified {fmtDate(unit.updated_at)}</p> : null}
    </Modal>
  );
}

/* ============================================================= unit detail ==*/

export function UnitDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { can } = useAuth();
  const toast = useToast();
  const [unit, setUnit] = useState(null);
  const [users, setUsers] = useState([]);
  const [addUser, setAddUser] = useState('');
  const [cmdUser, setCmdUser] = useState('');
  const [cmdTitle, setCmdTitle] = useState('Commander');

  const load = useCallback(async () => {
    try {
      const { unit } = await api.get(`/units/${id}`);
      setUnit(unit);
      if (can('view_personnel')) setUsers((await api.get('/users' + qs({ limit: 500 }))).users);
    } catch (e) { toast.error('Could not load unit', e.message); }
  }, [id]); // eslint-disable-line

  useEffect(() => { load(); }, [load]);

  if (!unit) return <div className="card"><Empty>Loading…</Empty></div>;

  const assignable = users.filter((u) => u.primary_unit_id !== unit.id);

  const addPersonnel = async () => {
    try {
      await api.post(`/units/${unit.id}/personnel`, { user_id: Number(addUser) });
      toast.success('Personnel assigned', unit.name);
      setAddUser(''); load();
    } catch (e) { toast.error('Could not assign', e.message); }
  };

  const removePersonnel = async (userId, name) => {
    try {
      await api.del(`/units/${unit.id}/personnel/${userId}`);
      toast.success('Removed from unit', name);
      load();
    } catch (e) { toast.error('Could not remove', e.message); }
  };

  const addCommand = async () => {
    try {
      await api.post(`/units/${unit.id}/command`, { user_id: Number(cmdUser), title: cmdTitle });
      toast.success('Command assigned', `${cmdTitle}, ${unit.name}`);
      setCmdUser(''); load();
    } catch (e) { toast.error('Could not assign command', e.message); }
  };

  return (
    <div className="vstack">
      <section className="card">
        <div className="card__head">
          <button className="btn btn--icon" onClick={() => navigate(-1)} aria-label="Back">{Icon.back({})}</button>
          <div>
            <h2>{unit.name}</h2>
            <p>{unit.abbreviation} · {unit.personnel_count} assigned personnel</p>
          </div>
          <div className="card__spacer" />
          <span className="pill">
            <span className={`dot ${unit.active ? 'dot--green' : 'dot--gray'}`} />
            {unit.active ? 'Active' : 'Inactive'}
          </span>
        </div>
        <div className="card__body">
          <div className="hstack" style={{ alignItems: 'flex-start', gap: 18 }}>
            {unit.logo_url ? <img src={unit.logo_url} alt="" width="96" height="96" style={{ objectFit: 'contain' }} /> : null}
            <div>
              <p className="muted" style={{ marginTop: 0 }}>{unit.description || 'No description.'}</p>
              <p className="faint">Created {fmtDate(unit.created_at)} · Last modified {fmtDate(unit.updated_at)}</p>
            </div>
          </div>
        </div>
      </section>

      <div className="two-col">
        <section className="card">
          <div className="card__head" style={{ display: 'block' }}>
            <h3>Command personnel</h3>
            <p>Commanders and key leaders for this unit</p>
          </div>
          <div className="card__body">
            <div className="assignlist">
              {unit.command.map((c) => (
                <div className="assignrow" key={c.id}>
                  <div className="assignrow__body">
                    <div className="assignrow__name">{c.rank} {c.name}</div>
                    <div className="assignrow__meta">{c.title}{c.callsign ? ` · ${c.callsign}` : ''}</div>
                  </div>
                  {can('assign_units', 'manage_units') ? (
                    <button className="btn btn--icon" aria-label="Remove"
                            onClick={async () => { await api.del(`/units/${unit.id}/command/${c.id}`); load(); }}>
                      {Icon.trash({ width: 15, height: 15 })}
                    </button>
                  ) : null}
                </div>
              ))}
              {unit.command.length === 0 ? <Empty>No command personnel assigned</Empty> : null}
            </div>

            {can('assign_units', 'manage_units') ? (
              <div style={{ marginTop: 14, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
                <div className="field">
                  <label>Add command personnel</label>
                  <SearchSelect
                    options={users.map((u) => ({ value: u.id, label: `${u.rank} ${u.name}`, sub: u.callsign }))}
                    value={cmdUser} onChange={setCmdUser} placeholder="Select soldier…"
                  />
                </div>
                <div className="field">
                  <label>Position title</label>
                  <input className="input" value={cmdTitle} onChange={(e) => setCmdTitle(e.target.value)} />
                </div>
                <button className="btn btn--primary btn--block" disabled={!cmdUser} onClick={addCommand}>Assign command</button>
              </div>
            ) : null}
          </div>
        </section>

        <section className="card">
          <div className="card__head" style={{ display: 'block' }}>
            <h3>Unit roster</h3>
            <p>Soldiers whose primary unit is {unit.abbreviation}</p>
          </div>
          <div className="card__body">
            <table className="table">
              <tbody>
                {unit.personnel.map((p) => (
                  <tr key={p.id}>
                    <td><Person user={p} sub={p.position} /></td>
                    <td><span className="pill">{p.status}</span></td>
                    <td style={{ textAlign: 'right' }}>
                      <button className="btn btn--sm" onClick={() => navigate(`/users/${p.id}`)}>Profile</button>
                      {can('assign_units') ? (
                        <button className="btn btn--icon" aria-label="Remove from unit"
                                onClick={() => removePersonnel(p.id, p.name)}>
                          {Icon.trash({ width: 15, height: 15 })}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {unit.personnel.length === 0 ? <Empty>No personnel assigned</Empty> : null}

            {can('assign_units') ? (
              <div style={{ marginTop: 14, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
                <div className="field">
                  <label>Assign a soldier to this unit</label>
                  <SearchSelect
                    options={assignable.map((u) => ({
                      value: u.id, label: `${u.rank} ${u.name}`,
                      sub: u.unit_abbreviation ? `currently ${u.unit_abbreviation}` : 'unassigned',
                    }))}
                    value={addUser} onChange={setAddUser} placeholder="Select soldier…"
                  />
                </div>
                <button className="btn btn--primary btn--block" disabled={!addUser} onClick={addPersonnel}>
                  Add to unit
                </button>
              </div>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
