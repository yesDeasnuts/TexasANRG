import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { SearchSelect, useToast, fmtDate, Empty, Avatar } from './ui.jsx';
import { Icon } from './icons.jsx';

const TYPE_PERM = { badge: 'assign_badges', award: 'assign_awards', unit: 'assign_units' };

/**
 * "Assign to User" + "User Assignments" — the two right-rail panels from the
 * design reference. Everything here talks to the API; nothing is local-only.
 *
 * Props:
 *   users, badges, awards, units  — catalogues loaded by the parent page
 *   userId / onSelectUser         — controlled selected user
 *   onChanged                     — called after any successful mutation
 */
export default function AssignPanel({
  users, badges, awards, units,
  userId, onSelectUser,
  defaultType = 'badge',
  onChanged,
}) {
  const { can } = useAuth();
  const toast = useToast();

  const allowed = ['badge', 'award', 'unit'].filter((t) => can(TYPE_PERM[t]));
  const [type, setType] = useState(allowed.includes(defaultType) ? defaultType : allowed[0] || 'badge');
  const [itemId, setItemId] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => { setItemId(''); }, [type]);

  const load = async (id) => {
    if (!id) { setState(null); return; }
    setLoading(true);
    try {
      setState(await api.get(`/assignments/user/${id}`));
    } catch (e) {
      toast.error('Could not load assignments', e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(userId); /* eslint-disable-next-line */ }, [userId]);

  const itemOptions = useMemo(() => {
    if (type === 'badge') {
      return (badges || []).filter((b) => b.active).map((b) => ({
        value: b.id, label: b.name, sub: b.type, image: b.icon_url, group: labelFor(b.type),
      }));
    }
    if (type === 'award') {
      return (awards || []).filter((a) => a.active).map((a) => ({
        value: a.id, label: a.name, sub: a.category, image: a.icon_url, group: labelFor(a.category),
      }));
    }
    return (units || []).filter((u) => u.active).map((u) => ({
      value: u.id, label: u.name, sub: u.abbreviation, image: u.logo_url,
    }));
  }, [type, badges, awards, units]);

  const userOptions = (users || []).map((u) => ({
    value: u.id,
    label: `${u.rank ? u.rank + ' ' : ''}${u.name}`,
    sub: [u.callsign, u.unit_abbreviation].filter(Boolean).join(' · '),
    image: u.avatar_url || undefined,
  }));

  const assign = async () => {
    if (!userId || !itemId) return;
    setBusy(true);
    try {
      const res = await api.post('/assignments', {
        user_id: Number(userId), type, item_id: Number(itemId), notes,
      });
      setState({ user: res.user, badges: res.badges, awards: res.awards });
      setItemId('');
      setNotes('');
      const label = itemOptions.find((o) => String(o.value) === String(itemId))?.label || 'Item';
      toast.success('Assignment saved', `${label} → ${res.user.name}`);
      onChanged?.();
    } catch (e) {
      toast.error('Assignment failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (kind, assignmentId, name) => {
    try {
      const res = await api.del(`/assignments/${kind}/${assignmentId}`);
      setState({ user: res.user, badges: res.badges, awards: res.awards });
      toast.success('Removed', `${name} removed from ${res.user.name}`);
      onChanged?.();
    } catch (e) {
      toast.error('Could not remove', e.message);
    }
  };

  const reorder = async (index, dir) => {
    const list = [...(state?.awards || [])];
    const j = index + dir;
    if (j < 0 || j >= list.length) return;
    [list[index], list[j]] = [list[j], list[index]];
    setState((s) => ({ ...s, awards: list }));
    try {
      const res = await api.put('/assignments/awards/order', {
        user_id: Number(userId),
        order: list.map((a) => a.assignment_id),
      });
      setState({ user: res.user, badges: res.badges, awards: res.awards });
    } catch (e) {
      toast.error('Could not reorder', e.message);
      load(userId);
    }
  };

  const canRemove = (kind) => can(TYPE_PERM[kind]) || can('remove_user_awards');

  return (
    <div className="assignpanel">
      {/* ------------------------------------------------- Assign to User -- */}
      <section className="card">
        <div className="card__head" style={{ paddingBottom: 4, display: 'block' }}>
          <h3>Assign to User</h3>
          <p>Select a user and assign badges, awards or a unit.</p>
        </div>
        <div className="card__body" style={{ paddingTop: 14 }}>
          <div className="field">
            <label>Select User</label>
            <SearchSelect
              options={userOptions}
              value={userId || ''}
              onChange={(v) => onSelectUser(v)}
              placeholder="Search user…"
            />
          </div>

          <div className="field">
            <label>Assign Type</label>
            <div className="segmented">
              {allowed.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={type === t ? 'is-active' : ''}
                  onClick={() => setType(t)}
                >
                  {t === 'badge' ? 'Badge' : t === 'award' ? 'Award' : 'Unit'}
                </button>
              ))}
              {allowed.length === 0 ? <span className="faint">No assignment permissions</span> : null}
            </div>
          </div>

          <div className="field">
            <label>Select Item</label>
            <SearchSelect
              options={itemOptions}
              value={itemId}
              onChange={setItemId}
              placeholder={`Select ${type}…`}
              disabled={!allowed.length}
            />
          </div>

          <div className="field">
            <label>Notes <span className="faint">(optional)</span></label>
            <input
              className="input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Citation, class number, order reference…"
            />
          </div>

          <button
            className="btn btn--primary btn--block"
            disabled={!userId || !itemId || busy}
            onClick={assign}
          >
            {busy ? 'ASSIGNING…' : 'ASSIGN'}
          </button>
        </div>
      </section>

      {/* ---------------------------------------------- User Assignments -- */}
      <section className="card">
        <div className="card__head" style={{ paddingBottom: 4, display: 'block' }}>
          <h3>User Assignments</h3>
          <p>Manage this user's current unit, badges and awards.</p>
        </div>
        <div className="card__body" style={{ paddingTop: 12 }}>
          {!userId ? (
            <Empty>No user selected</Empty>
          ) : loading ? (
            <Empty>Loading…</Empty>
          ) : !state ? (
            <Empty>Nothing to show</Empty>
          ) : (
            <>
              <div className="hstack" style={{ marginBottom: 14 }}>
                <Avatar user={state.user} />
                <div>
                  <div style={{ fontWeight: 600 }}>{state.user.rank} {state.user.name}</div>
                  <div className="faint">{state.user.callsign} · {state.user.position || '—'}</div>
                </div>
              </div>

              <PanelSection title="Current Unit">
                {state.user.unit_id ? (
                  <div className="assignrow">
                    {state.user.unit_logo_url ? <img src={state.user.unit_logo_url} alt="" /> : null}
                    <div className="assignrow__body">
                      <div className="assignrow__name">{state.user.unit_name}</div>
                      <div className="assignrow__meta">{state.user.unit_abbreviation}</div>
                    </div>
                  </div>
                ) : (
                  <div className="faint">Unassigned</div>
                )}
              </PanelSection>

              <PanelSection title={`Current Badges (${state.badges.length})`}>
                {state.badges.length === 0 ? <div className="faint">None assigned</div> : null}
                <div className="assignlist">
                  {state.badges.map((b) => (
                    <div className="assignrow" key={b.assignment_id}>
                      {b.icon_url ? <img src={b.icon_url} alt="" /> : <span className="dot dot--green" />}
                      <div className="assignrow__body">
                        <div className="assignrow__name">{b.name}</div>
                        <div className="assignrow__meta">
                          {fmtDate(b.awarded_at)}
                          {b.awarded_by_name ? ` · by ${b.awarded_by_rank || ''} ${b.awarded_by_name}` : ''}
                        </div>
                      </div>
                      {canRemove('badge') ? (
                        <button
                          className="btn btn--icon"
                          title="Remove badge"
                          aria-label={`Remove ${b.name}`}
                          onClick={() => remove('badge', b.assignment_id, b.name)}
                        >
                          {Icon.trash({ width: 15, height: 15 })}
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </PanelSection>

              <PanelSection title={`Current Awards (${state.awards.length})`}>
                {state.awards.length === 0 ? <div className="faint">None awarded</div> : null}
                <div className="assignlist">
                  {state.awards.map((a, i) => (
                    <div className="assignrow" key={a.assignment_id}>
                      {a.icon_url ? <img src={a.icon_url} alt="" /> : <span className="dot dot--gold" />}
                      <div className="assignrow__body">
                        <div className="assignrow__name">{a.name}</div>
                        <div className="assignrow__meta">
                          {fmtDate(a.awarded_at)}
                          {a.awarded_by_name ? ` · by ${a.awarded_by_rank || ''} ${a.awarded_by_name}` : ''}
                        </div>
                      </div>
                      {can('assign_awards') ? (
                        <span style={{ display: 'flex', flexDirection: 'column' }}>
                          <button className="btn btn--icon" style={{ padding: 2 }} aria-label="Move up"
                                  disabled={i === 0} onClick={() => reorder(i, -1)}>
                            {Icon.up({ width: 13, height: 13 })}
                          </button>
                          <button className="btn btn--icon" style={{ padding: 2 }} aria-label="Move down"
                                  disabled={i === state.awards.length - 1} onClick={() => reorder(i, 1)}>
                            {Icon.down({ width: 13, height: 13 })}
                          </button>
                        </span>
                      ) : null}
                      {canRemove('award') ? (
                        <button
                          className="btn btn--icon"
                          title="Remove award"
                          aria-label={`Remove ${a.name}`}
                          onClick={() => remove('award', a.assignment_id, a.name)}
                        >
                          {Icon.trash({ width: 15, height: 15 })}
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </PanelSection>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function PanelSection({ title, children }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.07em', color: 'var(--text-faint)', marginBottom: 8 }}>
        {title}
      </div>
      {children}
    </div>
  );
}

export function labelFor(key) {
  return {
    qualification: 'Qualification', combat: 'Combat', specialty: 'Specialty', tab: 'Tabs',
    decoration: 'Decorations', service: 'Service', campaign: 'Campaign',
    expeditionary: 'Expeditionary', unit: 'Unit Awards', ribbon: 'Ribbons',
  }[key] || key;
}
