import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Modal, useToast, fmtDate, Empty } from './ui.jsx';
import { labelFor } from './AssignPanel.jsx';
import { Icon } from './icons.jsx';

const CONFIG = {
  badge: {
    path: '/badges',
    field: 'type',
    options: ['combat', 'qualification', 'specialty', 'tab'],
    managePerm: 'manage_badges',
    label: 'Badge',
  },
  award: {
    path: '/awards',
    field: 'category',
    options: ['decoration', 'campaign', 'service', 'expeditionary', 'unit', 'ribbon'],
    managePerm: 'manage_awards',
    label: 'Award',
  },
};

/** Create / edit / deactivate a catalogue item, with image upload. */
export default function CatalogEditor({ kind, item, onClose, onSaved }) {
  const cfg = CONFIG[kind];
  const { can } = useAuth();
  const toast = useToast();
  const fileRef = useRef(null);
  const editable = can(cfg.managePerm);

  const [form, setForm] = useState(() => ({
    name: item?.name || '',
    description: item?.description || '',
    [cfg.field]: item?.[cfg.field] || cfg.options[0],
    allow_multiple: item?.allow_multiple ?? 0,
  }));
  const [icon, setIcon] = useState(item?.icon_url || null);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    if (!item) return;
    api.get(`${cfg.path}/${item.id}`).then((r) => setDetail(r.item)).catch(() => {});
  }, [item, cfg.path]);

  const set = (k) => (e) => {
    const v = e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value;
    setForm((f) => ({ ...f, [k]: v }));
  };

  const save = async () => {
    setBusy(true);
    try {
      const payload = { ...form };
      if (kind !== 'award') delete payload.allow_multiple;
      const res = item
        ? await api.patch(`${cfg.path}/${item.id}`, payload)
        : await api.post(cfg.path, payload);
      toast.success(item ? `${cfg.label} updated` : `${cfg.label} created`, res.item.name);
      onSaved();
    } catch (e) {
      toast.error('Could not save', e.message);
    } finally {
      setBusy(false);
    }
  };

  const pickImage = async (file) => {
    if (!file || !item) return;
    setBusy(true);
    try {
      const res = await api.upload(`${cfg.path}/${item.id}/image`, file);
      setIcon(res.item.icon_url);
      toast.success('Image updated', res.item.name);
      onSaved?.();
    } catch (e) {
      toast.error('Upload failed', e.message);
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async () => {
    setBusy(true);
    try {
      const res = await api.del(`${cfg.path}/${item.id}`);
      toast.success('Deactivated', res.message);
      onSaved();
    } catch (e) {
      toast.error('Could not deactivate', e.message);
    } finally {
      setBusy(false);
    }
  };

  const reactivate = async () => {
    await api.patch(`${cfg.path}/${item.id}`, { active: 1 });
    toast.success('Reactivated', item.name);
    onSaved();
  };

  return (
    <Modal
      title={item ? `${editable ? 'Edit' : 'View'} ${cfg.label} — ${item.name}` : `New ${cfg.label}`}
      onClose={onClose}
      width={560}
      footer={
        <>
          {item && editable ? (
            item.active
              ? <button className="btn btn--danger" onClick={deactivate} disabled={busy}>Deactivate</button>
              : <button className="btn" onClick={reactivate} disabled={busy}>Reactivate</button>
          ) : null}
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Close</button>
          {editable ? (
            <button className="btn btn--primary" onClick={save} disabled={busy || !form.name}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          ) : null}
        </>
      }
    >
      <div className="hstack" style={{ alignItems: 'flex-start', gap: 16, marginBottom: 16 }}>
        <div style={{ textAlign: 'center' }}>
          {icon ? (
            <img src={icon} alt="" width="86" height="86" style={{ objectFit: 'contain' }} />
          ) : (
            <div style={{ width: 86, height: 86, borderRadius: 10, background: 'var(--card-2)', border: '1px solid var(--line)' }} />
          )}
          {editable && item ? (
            <>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/webp,image/svg+xml,image/jpeg"
                style={{ display: 'none' }}
                onChange={(e) => pickImage(e.target.files?.[0])}
              />
              <button className="btn btn--sm" style={{ marginTop: 8 }} onClick={() => fileRef.current?.click()} disabled={busy}>
                {Icon.upload({ width: 13, height: 13 })} Image
              </button>
              <div className="faint" style={{ fontSize: 10.5, marginTop: 6, maxWidth: 96 }}>
                PNG / WebP / SVG, max 2 MB
              </div>
            </>
          ) : null}
        </div>

        <div style={{ flex: 1 }}>
          <div className="field">
            <label>Name</label>
            <input className="input" value={form.name} onChange={set('name')} disabled={!editable} />
          </div>
          <div className="field">
            <label>{kind === 'badge' ? 'Type' : 'Category'}</label>
            <select className="select" value={form[cfg.field]} onChange={set(cfg.field)} disabled={!editable}>
              {cfg.options.map((o) => <option key={o} value={o}>{labelFor(o)}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="field">
        <label>Description</label>
        <textarea className="input" value={form.description} onChange={set('description')} disabled={!editable} />
      </div>

      {kind === 'award' ? (
        <label className="hstack" style={{ gap: 8, marginBottom: 12 }}>
          <input type="checkbox" checked={!!form.allow_multiple} onChange={set('allow_multiple')} disabled={!editable} />
          <span style={{ fontSize: 13 }}>Allow multiple awards to the same soldier</span>
        </label>
      ) : null}

      {item ? (
        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
          <div className="hstack" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <strong style={{ fontSize: 13 }}>Held by {detail?.holders?.length ?? item.holder_count ?? 0} soldier(s)</strong>
            <span className="faint">Created {fmtDate(item.created_at)}</span>
          </div>
          <div className="assignlist" style={{ maxHeight: 190, overflowY: 'auto' }}>
            {(detail?.holders || []).map((h) => (
              <div className="assignrow" key={`${h.id}-${h.awarded_at}`}>
                <div className="assignrow__body">
                  <div className="assignrow__name">{h.rank} {h.name}</div>
                  <div className="assignrow__meta">{fmtDate(h.awarded_at)}{h.notes ? ` · ${h.notes}` : ''}</div>
                </div>
              </div>
            ))}
            {detail && detail.holders.length === 0 ? <Empty>Not yet assigned to anyone</Empty> : null}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
