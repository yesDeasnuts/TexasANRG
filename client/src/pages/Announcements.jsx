import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Modal, useToast, Empty, fmtDateTime } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

export default function Announcements() {
  const { can } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [units, setUnits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const canManage = can('manage_announcements');

  const load = useCallback(async () => {
    try {
      const [{ items }, u] = await Promise.all([
        api.get('/announcements'),
        can('view_units') ? api.get('/units') : Promise.resolve({ units: [] }),
      ]);
      setItems(items);
      setUnits(u.units);
    } catch (e) { toast.error('Could not load announcements', e.message); }
    finally { setLoading(false); }
  }, []); // eslint-disable-line

  useEffect(() => { load(); }, [load]);

  const remove = async (item) => {
    try {
      await api.del(`/announcements/${item.id}`);
      toast.success('Announcement removed', item.title);
      load();
    } catch (e) { toast.error('Could not remove announcement', e.message); }
  };

  const togglePin = async (item) => {
    try {
      await api.patch(`/announcements/${item.id}`, { pinned: item.pinned ? 0 : 1 });
      load();
    } catch (e) { toast.error('Could not update announcement', e.message); }
  };

  return (
    <>
      <section className="card">
        <div className="card__head">
          <div>
            <h2>Announcements</h2>
            <p>Command announcements and unit bulletins.</p>
          </div>
          <div className="card__spacer" />
          {canManage ? (
            <button className="btn btn--primary" onClick={() => setCreating(true)}>
              {Icon.plus({ width: 15, height: 15 })} New Announcement
            </button>
          ) : null}
        </div>

        <div className="card__body">
          {!loading && items.length === 0 ? <Empty>No announcements posted yet</Empty> : null}

          <div className="vstack" style={{ gap: 12 }}>
            {items.map((a) => (
              <article key={a.id} className={`announcement ${a.pinned ? 'announcement--pinned' : ''}`}>
                <div className="announcement__head">
                  {a.pinned ? <span className="pill pill--gold">Pinned</span> : null}
                  {a.unit_name ? <span className="pill pill--blue">{a.unit_abbreviation}</span> : <span className="pill">All units</span>}
                  <span className="card__spacer" />
                  <span className="faint">{fmtDateTime(a.created_at)}</span>
                </div>
                <h3 className="announcement__title">{a.title}</h3>
                <p className="announcement__body">{a.body}</p>
                <div className="announcement__foot">
                  <span className="faint">— {a.author_rank ? `${a.author_rank} ` : ''}{a.author_name || 'Unknown'}</span>
                  {canManage ? (
                    <div className="hstack" style={{ gap: 6, marginLeft: 'auto' }}>
                      <button className="btn btn--sm" onClick={() => togglePin(a)}>{a.pinned ? 'Unpin' : 'Pin'}</button>
                      <button className="btn btn--sm btn--danger" onClick={() => remove(a)}>Remove</button>
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {creating ? (
        <NewAnnouncement units={units} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); load(); }} />
      ) : null}
    </>
  );
}

function NewAnnouncement({ units, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ title: '', body: '', unit_id: '', pinned: false });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async () => {
    setBusy(true);
    try {
      await api.post('/announcements', {
        title: form.title,
        body: form.body,
        unit_id: form.unit_id ? Number(form.unit_id) : null,
        pinned: form.pinned,
      });
      toast.success('Announcement posted', form.title);
      onSaved();
    } catch (e) { toast.error('Could not post announcement', e.message); }
    finally { setBusy(false); }
  };

  return (
    <Modal
      title="New announcement"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn--primary" disabled={busy || !form.title.trim() || !form.body.trim()} onClick={save}>
            {busy ? 'Posting…' : 'Post'}
          </button>
        </>
      }
    >
      <div className="field"><label>Title</label><input className="input" value={form.title} onChange={set('title')} /></div>
      <div className="field"><label>Message</label><textarea className="input" rows={5} value={form.body} onChange={set('body')} /></div>
      <div className="field">
        <label>Target unit</label>
        <select className="select" value={form.unit_id} onChange={set('unit_id')}>
          <option value="">All units</option>
          {units.map((u) => <option key={u.id} value={u.id}>{u.abbreviation} — {u.name}</option>)}
        </select>
      </div>
      <label className="hstack" style={{ gap: 8, fontSize: 13 }}>
        <input type="checkbox" checked={form.pinned} onChange={(e) => setForm((f) => ({ ...f, pinned: e.target.checked }))} />
        Pin to top
      </label>
    </Modal>
  );
}
