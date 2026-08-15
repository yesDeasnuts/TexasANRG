import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, qs } from '../api.js';
import { useAuth } from '../auth.jsx';
import AssignPanel, { labelFor } from '../components/AssignPanel.jsx';
import CatalogEditor from '../components/CatalogEditor.jsx';
import { Chip, SearchBox, useToast, Empty, fmtDate } from '../components/ui.jsx';
import { Icon } from '../components/icons.jsx';

const BADGE_TYPES = ['combat', 'qualification', 'specialty', 'tab'];
const AWARD_CATEGORIES = ['decoration', 'campaign', 'service', 'expeditionary', 'unit', 'ribbon'];

export default function AwardsBadges() {
  const { tab = 'badges' } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { can } = useAuth();
  const toast = useToast();

  const [units, setUnits] = useState([]);
  const [badges, setBadges] = useState([]);
  const [awards, setAwards] = useState([]);
  const [users, setUsers] = useState([]);
  const [selectedUser, setSelectedUser] = useState(params.get('user') || '');

  const [badgeQuery, setBadgeQuery] = useState('');
  const [badgeFilters, setBadgeFilters] = useState([]);
  const [awardQuery, setAwardQuery] = useState('');
  const [awardFilters, setAwardFilters] = useState([]);
  const [editing, setEditing] = useState(null); // { kind, item|null }

  const loadAll = useCallback(async () => {
    const jobs = [
      can('view_units') ? api.get('/units') : Promise.resolve({ units: [] }),
      can('view_badges') ? api.get('/badges') : Promise.resolve({ items: [] }),
      can('view_awards') ? api.get('/awards') : Promise.resolve({ items: [] }),
      can('view_personnel') ? api.get('/users' + qs({ limit: 500 })) : Promise.resolve({ users: [] }),
    ];
    try {
      const [u, b, a, us] = await Promise.all(jobs);
      setUnits(u.units); setBadges(b.items); setAwards(a.items); setUsers(us.users);
    } catch (e) {
      toast.error('Could not load data', e.message);
    }
  }, [can]); // eslint-disable-line

  useEffect(() => { loadAll(); }, [loadAll]);

  const selectUser = (id) => {
    setSelectedUser(id);
    const next = new URLSearchParams(params);
    if (id) next.set('user', id); else next.delete('user');
    setParams(next, { replace: true });
  };

  const visibleBadges = useMemo(
    () => filterItems(badges, badgeQuery, badgeFilters, 'type'),
    [badges, badgeQuery, badgeFilters]
  );
  const visibleAwards = useMemo(
    () => filterItems(awards, awardQuery, awardFilters, 'category'),
    [awards, awardQuery, awardFilters]
  );

  return (
    <>
      <div className="tabs" style={{ margin: '-20px -20px 18px', padding: '12px 20px 0' }}>
        {[
          ['badges', 'Badges'],
          ['awards', 'Awards'],
          ['assignments', 'User Assignments'],
        ].map(([key, label]) => (
          <button
            key={key}
            className={`tab ${tab === key ? 'is-active' : ''}`}
            onClick={() => navigate(`/awards-badges/${key}${selectedUser ? `?user=${selectedUser}` : ''}`)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="page-grid">
        <div className="vstack">
          {tab === 'badges' ? (
            <>
              <section className="card">
                <div className="card__head">
                  <div>
                    <h2>Badges</h2>
                    <p>Manage unit badges and assign them to users.</p>
                  </div>
                  <div className="card__spacer" />
                  {can('manage_badges') ? (
                    <button className="btn btn--primary" onClick={() => setEditing({ kind: 'badge', item: null })}>
                      {Icon.plus({ width: 15, height: 15 })} Add Badge
                    </button>
                  ) : null}
                </div>

                {can('view_units') ? (
                  <div className="section">
                    <p className="section__title">Units</p>
                    <p className="section__sub">Organizational units and their badges</p>
                    <div className="unitgrid">
                      {units.map((u) => (
                        <UnitCard key={u.id} unit={u} onOpen={() => navigate(`/units/${u.id}`)} />
                      ))}
                      {units.length === 0 ? <Empty>No units yet</Empty> : null}
                    </div>
                  </div>
                ) : null}
              </section>

              <div className="two-col">
                <CatalogColumn
                  title="Badges"
                  sub="Military skill and qualification badges"
                  tone="green"
                  items={visibleBadges}
                  total={badges.length}
                  query={badgeQuery}
                  onQuery={setBadgeQuery}
                  filters={BADGE_TYPES}
                  active={badgeFilters}
                  onToggleFilter={(f) => setBadgeFilters(toggle(badgeFilters, f))}
                  onClick={(item) => setEditing({ kind: 'badge', item })}
                />
                <CatalogColumn
                  title="Awards"
                  sub="Decorations and service awards"
                  tone="gold"
                  items={visibleAwards}
                  total={awards.length}
                  query={awardQuery}
                  onQuery={setAwardQuery}
                  filters={AWARD_CATEGORIES}
                  active={awardFilters}
                  onToggleFilter={(f) => setAwardFilters(toggle(awardFilters, f))}
                  onClick={(item) => setEditing({ kind: 'award', item })}
                  footer={
                    <button className="btn btn--block" onClick={() => navigate('/awards-badges/awards')}>
                      View All Awards
                    </button>
                  }
                />
              </div>
            </>
          ) : null}

          {tab === 'awards' ? (
            <CatalogTable
              kind="award"
              title="Awards"
              sub="Decorations, campaign and service awards. Administrators can add more at any time."
              items={visibleAwards}
              categories={AWARD_CATEGORIES}
              categoryField="category"
              query={awardQuery}
              onQuery={setAwardQuery}
              active={awardFilters}
              onToggleFilter={(f) => setAwardFilters(toggle(awardFilters, f))}
              canManage={can('manage_awards')}
              onEdit={(item) => setEditing({ kind: 'award', item })}
              onCreate={() => setEditing({ kind: 'award', item: null })}
              tone="gold"
            />
          ) : null}

          {tab === 'assignments' ? (
            <AssignmentsTab
              users={users}
              selectedUser={selectedUser}
              onSelectUser={selectUser}
            />
          ) : null}
        </div>

        <AssignPanel
          users={users}
          badges={badges}
          awards={awards}
          units={units}
          userId={selectedUser}
          onSelectUser={selectUser}
          defaultType={tab === 'awards' ? 'award' : 'badge'}
          onChanged={loadAll}
        />
      </div>

      {editing ? (
        <CatalogEditor
          kind={editing.kind}
          item={editing.item}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); loadAll(); }}
        />
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------- fragments ---*/

function UnitCard({ unit, onOpen }) {
  return (
    <div className={`unitcard ${unit.active ? '' : 'unitcard--inactive'}`}>
      {unit.logo_url ? (
        <img className="unitcard__logo" src={unit.logo_url} alt="" />
      ) : (
        <div className="unitcard__logo" />
      )}
      <div className="unitcard__name">{unit.name}</div>
      <div className="unitcard__abbr">{unit.abbreviation}</div>
      <div className="unitcard__status">
        <span className={`dot ${unit.active ? 'dot--green' : 'dot--gray'}`} />
        {unit.active ? 'Active' : 'Inactive'}
      </div>
      <div className="unitcard__actions">
        <button className="btn btn--icon" onClick={onOpen} title="Open unit">{Icon.edit({ width: 15, height: 15 })}</button>
        <span className="faint" style={{ alignSelf: 'center' }}>{unit.personnel_count} assigned</span>
      </div>
    </div>
  );
}

function CatalogColumn({ title, sub, tone, items, total, query, onQuery, filters, active, onToggleFilter, onClick, footer }) {
  return (
    <section className="card">
      <div className="card__head" style={{ display: 'block' }}>
        <h3>{title}</h3>
        <p>{sub}</p>
      </div>
      <div className="card__body">
        <div className="filterbar">
          <SearchBox value={query} onChange={onQuery} placeholder={`Search ${title.toLowerCase()}…`} />
        </div>
        <div className="filterbar">
          {filters.map((f) => (
            <button
              key={f}
              className={`filterchip ${active.includes(f) ? (tone === 'gold' ? 'is-active is-active--gold' : 'is-active') : ''}`}
              onClick={() => onToggleFilter(f)}
            >
              {labelFor(f)}
            </button>
          ))}
        </div>
        <div className="chiplist">
          {items.map((it) => (
            <Chip key={it.id} item={it} tone={tone} onClick={() => onClick(it)} />
          ))}
        </div>
        {items.length === 0 ? <Empty>No matches</Empty> : null}
        <p className="faint" style={{ marginTop: 12 }}>
          Showing {items.length} of {total}
        </p>
        {footer ? <div style={{ marginTop: 10 }}>{footer}</div> : null}
      </div>
    </section>
  );
}

function CatalogTable({
  title, sub, items, categories, categoryField, query, onQuery, active, onToggleFilter,
  canManage, onEdit, onCreate, tone,
}) {
  return (
    <section className="card">
      <div className="card__head">
        <div>
          <h2>{title}</h2>
          <p>{sub}</p>
        </div>
        <div className="card__spacer" />
        {canManage ? (
          <button className="btn btn--primary" onClick={onCreate}>
            {Icon.plus({ width: 15, height: 15 })} Add {title.replace(/s$/, '')}
          </button>
        ) : null}
      </div>
      <div className="card__body">
        <div className="filterbar">
          <SearchBox value={query} onChange={onQuery} placeholder={`Search ${title.toLowerCase()}…`} />
          {categories.map((c) => (
            <button
              key={c}
              className={`filterchip ${active.includes(c) ? (tone === 'gold' ? 'is-active is-active--gold' : 'is-active') : ''}`}
              onClick={() => onToggleFilter(c)}
            >
              {labelFor(c)}
            </button>
          ))}
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th style={{ width: 46 }} />
                <th>Name</th>
                <th>Category</th>
                <th>Holders</th>
                <th>Status</th>
                <th>Updated</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id}>
                  <td>{it.icon_url ? <img src={it.icon_url} alt="" width="30" height="30" style={{ objectFit: 'contain' }} /> : null}</td>
                  <td>
                    <div style={{ fontWeight: 550 }}>{it.name}</div>
                    <div className="faint" style={{ maxWidth: 380 }}>{it.description}</div>
                  </td>
                  <td><span className={`pill pill--${tone}`}>{labelFor(it[categoryField])}</span></td>
                  <td className="mono">{it.holder_count}</td>
                  <td>
                    <span className="pill">
                      <span className={`dot ${it.active ? 'dot--green' : 'dot--gray'}`} />
                      {it.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="faint mono">{fmtDate(it.updated_at)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="btn btn--sm" onClick={() => onEdit(it)}>
                      {canManage ? 'Edit' : 'View'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {items.length === 0 ? <Empty>No matches</Empty> : null}
      </div>
    </section>
  );
}

function AssignmentsTab({ users, selectedUser, onSelectUser }) {
  const [q, setQ] = useState('');
  const filtered = users.filter((u) =>
    `${u.rank} ${u.name} ${u.callsign} ${u.unit_name || ''} ${u.position}`.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <section className="card">
      <div className="card__head" style={{ display: 'block' }}>
        <h2>User Assignments</h2>
        <p>Select a soldier to review and manage everything assigned to them.</p>
      </div>
      <div className="card__body">
        <div className="filterbar">
          <SearchBox value={q} onChange={setQ} placeholder="Search personnel…" />
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="table table--clickable">
            <thead>
              <tr><th>Soldier</th><th>Unit</th><th>Position</th><th>Badges</th><th>Awards</th></tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr
                  key={u.id}
                  onClick={() => onSelectUser(String(u.id))}
                  style={String(selectedUser) === String(u.id) ? { background: '#16283a' } : undefined}
                >
                  <td>
                    <div style={{ fontWeight: 550 }}>{u.rank} {u.name}</div>
                    <div className="faint">{u.callsign}</div>
                  </td>
                  <td>{u.unit_name ? <span className="pill pill--blue">{u.unit_abbreviation}</span> : <span className="faint">—</span>}</td>
                  <td className="muted">{u.position || '—'}</td>
                  <td><span className="pill pill--green">{u.badge_count}</span></td>
                  <td><span className="pill pill--gold">{u.award_count}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 ? <Empty>No personnel match that search</Empty> : null}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- helpers ---*/

function filterItems(items, query, filters, field) {
  const q = query.trim().toLowerCase();
  return items.filter((it) => {
    if (filters.length && !filters.includes(it[field])) return false;
    if (!q) return true;
    return `${it.name} ${it.description}`.toLowerCase().includes(q);
  });
}

const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
