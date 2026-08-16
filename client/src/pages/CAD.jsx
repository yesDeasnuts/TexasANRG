import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getToken } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast, Empty, Avatar, Modal, fmtDateTime } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

const PRIORITY_TONE = { 1: 'pill--red', 2: 'pill--gold', 3: 'pill--blue', 4: 'pill' };
const TONE_CLASS = { green: 'pill--green', gold: 'pill--gold', blue: 'pill--blue', red: 'pill--red', gray: 'pill' };

export default function CAD() {
  const { user, can } = useAuth();
  const toast = useToast();

  const [units, setUnits] = useState([]);
  const [statusCodes, setStatusCodes] = useState([]);
  const [calls, setCalls] = useState([]);
  const [showNewCall, setShowNewCall] = useState(false);
  const wsRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const [u, c] = await Promise.all([api.get('/cad/units'), api.get('/cad/calls')]);
      setUnits(u.units);
      setStatusCodes(u.statusCodes);
      setCalls(c.calls);
    } catch (e) {
      toast.error('Could not load CAD', e.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/cad?token=${encodeURIComponent(getToken())}`);
    wsRef.current = ws;

    ws.onmessage = (evt) => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch { return; }

      if (msg.type === 'status') {
        setUnits((list) => list.map((u) => (u.id === msg.unit.id ? { ...u, ...msg.unit } : u)));
      } else if (msg.type === 'call-created') {
        setCalls((list) => [msg.call, ...list.filter((c) => c.id !== msg.call.id)]);
      } else if (msg.type === 'call-updated') {
        setCalls((list) =>
          msg.call.status === 'closed'
            ? list.filter((c) => c.id !== msg.call.id)
            : list.map((c) => (c.id === msg.call.id ? msg.call : c))
        );
      }
    };

    return () => ws.close();
  }, []);

  const setUnitStatus = async (targetId, status) => {
    try {
      await api.patch('/cad/status', { status, user_id: targetId });
      setUnits((list) => list.map((u) => (u.id === targetId ? { ...u, cad_status: status, cad_status_at: new Date().toISOString() } : u)));
    } catch (e) {
      toast.error('Could not update status', e.message);
    }
  };

  const attachSelf = async (callId) => {
    try {
      const res = await api.post(`/cad/calls/${callId}/units`, {});
      setCalls((list) => list.map((c) => (c.id === callId ? res.call : c)));
      toast.success('Attached to call', res.call.number);
    } catch (e) {
      toast.error('Could not attach', e.message);
    }
  };

  const detach = async (callId, userId) => {
    try {
      const res = await api.del(`/cad/calls/${callId}/units/${userId}`);
      setCalls((list) => list.map((c) => (c.id === callId ? res.call : c)));
    } catch (e) {
      toast.error('Could not remove unit', e.message);
    }
  };

  const closeCall = async (callId) => {
    try {
      await api.patch(`/cad/calls/${callId}`, { status: 'closed' });
      setCalls((list) => list.filter((c) => c.id !== callId));
    } catch (e) {
      toast.error('Could not close call', e.message);
    }
  };

  const statusMeta = (code) => statusCodes.find((s) => s.code === code) || {};

  return (
    <div className="page-grid">
      <section className="card">
        <div className="card__head">
          <div>
            <h2>Active Units</h2>
            <p>Unit status board — click your own status to update it.</p>
          </div>
        </div>
        <div className="card__body">
          <div className="cadunits">
            {units.map((u) => {
              const meta = statusMeta(u.cad_status);
              const editable = u.id === user?.id || can('manage_cad');
              return (
                <div className="cadunit" key={u.id}>
                  <Avatar user={u} size="avatar--sm" />
                  <div className="cadunit__body">
                    <div className="cadunit__name">{u.rank ? `${u.rank} ` : ''}{u.name}</div>
                    <div className="faint">{u.callsign || '—'} · {u.unit_abbreviation || 'Unassigned'}</div>
                  </div>
                  {editable ? (
                    <select
                      className="select cadunit__status-select"
                      value={u.cad_status}
                      onChange={(e) => setUnitStatus(u.id, e.target.value)}
                    >
                      {statusCodes.map((s) => <option key={s.code} value={s.code}>{s.code} {s.label}</option>)}
                    </select>
                  ) : (
                    <span className={`pill ${TONE_CLASS[meta.tone] || 'pill'}`}>{u.cad_status} {meta.label || ''}</span>
                  )}
                </div>
              );
            })}
          </div>
          {units.length === 0 ? <Empty>No active personnel</Empty> : null}
          {can('manage_cad') ? <p className="faint" style={{ marginTop: 10 }}>As dispatch, you can set any unit's status.</p> : null}
        </div>
      </section>

      <section className="card">
        <div className="card__head">
          <div>
            <h2>Active Calls</h2>
            <p>Calls for service. Any unit can self-attach; dispatch closes and reassigns.</p>
          </div>
          {can('manage_cad') ? (
            <button className="btn btn--primary" onClick={() => setShowNewCall(true)}>
              {Icon.plus({ width: 15, height: 15 })} New Call
            </button>
          ) : null}
        </div>
        <div className="card__body">
          <div className="vstack" style={{ gap: 10 }}>
            {calls.map((c) => (
              <div className="cadcall" key={c.id}>
                <div className="cadcall__head">
                  <span className={`pill ${PRIORITY_TONE[c.priority] || 'pill'}`}>P{c.priority}</span>
                  <span className="mono faint">{c.number}</span>
                  <span style={{ fontWeight: 600 }}>{c.type}</span>
                  <span className="right faint">{fmtDateTime(c.created_at)}</span>
                </div>
                <div className="cadcall__body">
                  <div>{c.location}</div>
                  {c.description ? <div className="faint">{c.description}</div> : null}
                </div>
                <div className="cadcall__units">
                  {c.units.map((u) => (
                    <span className="chip" key={u.id}>
                      <span className="chip__dot" />
                      <span className="chip__label">{u.rank ? `${u.rank} ` : ''}{u.name}</span>
                      {u.id === user?.id || can('manage_cad') ? (
                        <button className="chip__x" onClick={() => detach(c.id, u.id)} aria-label="Remove">×</button>
                      ) : null}
                    </span>
                  ))}
                  {c.units.length === 0 ? <span className="faint">No units attached</span> : null}
                </div>
                <div className="hstack" style={{ marginTop: 10, gap: 8 }}>
                  <button className="btn btn--sm" onClick={() => attachSelf(c.id)}>Attach me</button>
                  {can('manage_cad') ? (
                    <button className="btn btn--sm btn--danger" onClick={() => closeCall(c.id)}>Close call</button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
          {calls.length === 0 ? <Empty>No active calls</Empty> : null}
        </div>
      </section>

      {showNewCall ? (
        <NewCallModal
          onClose={() => setShowNewCall(false)}
          onCreated={(call) => {
            // The 'cad' WS broadcast also delivers this call to our own connection —
            // dedupe by id so it isn't added twice, whichever arrives first.
            setCalls((list) => (list.some((c) => c.id === call.id) ? list : [call, ...list]));
            setShowNewCall(false);
          }}
        />
      ) : null}
    </div>
  );
}

function NewCallModal({ onClose, onCreated }) {
  const toast = useToast();
  const [type, setType] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('3');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!type.trim() || !location.trim()) return;
    setBusy(true);
    try {
      const res = await api.post('/cad/calls', { type, location, description, priority });
      toast.success('Call created', res.call.number);
      onCreated(res.call);
    } catch (e) {
      toast.error('Could not create call', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New Call for Service"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn--primary" disabled={busy || !type.trim() || !location.trim()} onClick={submit}>
            {busy ? 'Creating…' : 'Create call'}
          </button>
        </>
      }
    >
      <div className="field">
        <label>Type</label>
        <input className="input" value={type} onChange={(e) => setType(e.target.value)} placeholder="e.g. Traffic stop, Structure fire, Medical" />
      </div>
      <div className="field">
        <label>Location</label>
        <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} />
      </div>
      <div className="field">
        <label>Description <span className="faint">(optional)</span></label>
        <textarea className="input" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="field">
        <label>Priority</label>
        <select className="select" value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="1">1 — Emergency</option>
          <option value="2">2 — High</option>
          <option value="3">3 — Routine</option>
          <option value="4">4 — Low</option>
        </select>
      </div>
    </Modal>
  );
}
