import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';

/* ------------------------------------------------------------------ toast --*/

const ToastCtx = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const push = (title, msg = '', type = 'success') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, title, msg, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  };

  const value = useMemo(
    () => ({
      success: (title, msg) => push(title, msg, 'success'),
      error: (title, msg) => push(title, msg, 'error'),
    }),
    []
  );

  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.type}`}>
            <span aria-hidden style={{ color: t.type === 'error' ? 'var(--red)' : 'var(--green)' }}>
              {t.type === 'error' ? '✕' : '✓'}
            </span>
            <div>
              <div className="toast__title">{t.title}</div>
              {t.msg ? <div className="toast__msg">{t.msg}</div> : null}
            </div>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

/* ----------------------------------------------------------------- avatar --*/

export function Avatar({ user, size = '' }) {
  const initials = (user?.name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
  if (user?.avatar_url) {
    return <img className={`avatar ${size}`} src={user.avatar_url} alt="" />;
  }
  return <span className={`avatar ${size}`} aria-hidden>{initials}</span>;
}

export function Person({ user, sub }) {
  return (
    <div className="person">
      <Avatar user={user} size="avatar--sm" />
      <div style={{ minWidth: 0 }}>
        <div className="person__name">
          {user.rank ? `${user.rank} ` : ''}{user.name}
        </div>
        <div className="person__meta">{sub ?? user.callsign ?? ''}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ chips --*/

export function Chip({ item, tone = 'green', onRemove, onClick, selected, muted }) {
  const img = item.icon_url || item.logo_url;
  const Tag = onClick ? 'button' : 'span';
  return (
    <Tag
      className={[
        'chip', `chip--${tone}`,
        onClick ? 'chip--button' : '',
        selected ? 'chip--selected' : '',
        muted || item.active === 0 ? 'chip--muted' : '',
      ].join(' ')}
      onClick={onClick}
      title={item.description || item.name}
      type={onClick ? 'button' : undefined}
    >
      {img
        ? <img className="chip__img" src={img} alt="" />
        : <span className="chip__dot" />}
      <span className="chip__label">{item.name}</span>
      {onRemove ? (
        <button
          className="chip__x"
          type="button"
          aria-label={`Remove ${item.name}`}
          onClick={(e) => { e.stopPropagation(); onRemove(item); }}
        >
          ×
        </button>
      ) : null}
    </Tag>
  );
}

/* ------------------------------------------------------------------ modal --*/

export function Modal({ title, children, footer, onClose, width }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal__backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal" style={width ? { maxWidth: width } : undefined} role="dialog" aria-modal="true">
        <div className="modal__head">
          <h3>{title}</h3>
          <button className="btn btn--icon right" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal__body">{children}</div>
        {footer ? <div className="modal__foot">{footer}</div> : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------- searchable select -*/

/**
 * options: [{ value, label, sub?, image?, group? }]
 */
export function SearchSelect({ options, value, onChange, placeholder = 'Search…', disabled, emptyText = 'No matches' }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 10); }, [open]);

  const selected = options.find((o) => String(o.value) === String(value));
  const filtered = options.filter((o) => {
    const t = `${o.label} ${o.sub || ''} ${o.group || ''}`.toLowerCase();
    return t.includes(q.trim().toLowerCase());
  });

  const groups = [];
  for (const o of filtered) {
    const g = o.group || '';
    let bucket = groups.find((x) => x.name === g);
    if (!bucket) groups.push((bucket = { name: g, items: [] }));
    bucket.items.push(o);
  }

  return (
    <div className="ssel" ref={ref}>
      <button
        type="button"
        className="ssel__control"
        onClick={() => !disabled && setOpen((o) => !o)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {selected?.image ? <img src={selected.image} alt="" style={{ width: 20, height: 20, objectFit: 'contain' }} /> : null}
        <span className={`ssel__value ${selected ? '' : 'ssel__value--empty'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="ssel__caret" aria-hidden>▾</span>
      </button>

      {open ? (
        <div className="ssel__menu">
          <div className="ssel__search">
            <input
              ref={inputRef}
              className="input"
              placeholder="Type to filter…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="ssel__list" role="listbox">
            {filtered.length === 0 ? <div className="ssel__empty">{emptyText}</div> : null}
            {groups.map((g) => (
              <div key={g.name}>
                {g.name ? <div className="ssel__group">{g.name}</div> : null}
                {g.items.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    role="option"
                    aria-selected={String(o.value) === String(value)}
                    className={`ssel__opt ${String(o.value) === String(value) ? 'is-active' : ''}`}
                    onClick={() => { onChange(o.value); setOpen(false); setQ(''); }}
                  >
                    {o.image ? <img src={o.image} alt="" /> : null}
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block' }}>{o.label}</span>
                      {o.sub ? <small>{o.sub}</small> : null}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ---------------------------------------------------------------- helpers --*/

export function SearchBox({ value, onChange, placeholder = 'Search…' }) {
  return (
    <div className="searchbox">
      <span className="searchbox__icon" aria-hidden>⌕</span>
      <input className="input" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

const RANK_TIER_LABELS = { enlisted: 'Enlisted', warrant: 'Warrant Officer', officer: 'Officer' };

/** Real Army rank structure (E1–O8), grouped by tier. Stores the abbreviation, same as before. */
export function RankSelect({ value, onChange, className = 'select', id }) {
  const [ranks, setRanks] = useState([]);
  useEffect(() => { api.get('/ranks').then((res) => setRanks(res.ranks)).catch(() => {}); }, []);

  return (
    <select id={id} className={className} value={value || ''} onChange={onChange}>
      <option value="">No rank</option>
      {Object.entries(RANK_TIER_LABELS).map(([tier, label]) => {
        const items = ranks.filter((r) => r.tier === tier);
        if (!items.length) return null;
        return (
          <optgroup label={label} key={tier}>
            {items.map((r) => (
              <option key={r.id} value={r.abbreviation}>{r.abbreviation} — {r.name}{r.pay_grade ? ` (${r.pay_grade})` : ''}</option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );
}

export const fmtDate = (s) =>
  s ? new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z')).toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
  }) : '—';

export const fmtDateTime = (s) =>
  s ? new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z')).toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  }) : '—';

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}
