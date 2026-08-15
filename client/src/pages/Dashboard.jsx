import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Empty, fmtDateTime } from '../components/ui.jsx';

export default function Dashboard() {
  const { user, can } = useAuth();
  const [data, setData] = useState(null);

  useEffect(() => { api.get('/admin/stats').then(setData).catch(() => {}); }, []);

  const s = data?.stats;

  return (
    <div className="vstack">
      <section className="card">
        <div className="card__head" style={{ display: 'block' }}>
          <h2>Welcome back, {user?.rank} {user?.name}</h2>
          <p>
            {user?.unit_name ? `${user.unit_name} · ` : ''}{user?.position || 'Soldier'}
            {user?.callsign ? ` · ${user.callsign}` : ''}
          </p>
        </div>
        <div className="card__body">
          <div className="statgrid">
            <Stat label="Personnel" value={s?.personnel} />
            <Stat label="Active units" value={s?.units} />
            <Stat label="Badges in catalogue" value={s?.badges} />
            <Stat label="Awards in catalogue" value={s?.awards} />
            <Stat label="Badges assigned" value={s?.badges_assigned} />
            <Stat label="Awards presented" value={s?.awards_assigned} />
          </div>
        </div>
      </section>

      <div className="two-col">
        <section className="card">
          <div className="card__head" style={{ display: 'block' }}>
            <h3>Unit strength</h3>
            <p>Assigned personnel per active unit</p>
          </div>
          <div className="card__body">
            <table className="table">
              <tbody>
                {(data?.unitBreakdown || []).map((u) => (
                  <tr key={u.id}>
                    <td style={{ width: 44 }}>{u.logo_url ? <img src={u.logo_url} alt="" width="30" height="30" /> : null}</td>
                    <td>
                      <Link to={`/units/${u.id}`} style={{ fontWeight: 550 }}>{u.name}</Link>
                      <div className="faint">{u.abbreviation}</div>
                    </td>
                    <td className="mono" style={{ textAlign: 'right' }}>{u.personnel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data?.unitBreakdown?.length ? <Empty>No units yet</Empty> : null}
          </div>
        </section>

        <section className="card">
          <div className="card__head" style={{ display: 'block' }}>
            <h3>Recent activity</h3>
            <p>Latest administrative actions</p>
          </div>
          <div className="card__body">
            <div className="assignlist">
              {(data?.recent || []).map((l) => (
                <div className="assignrow" key={l.id}>
                  <div className="assignrow__body">
                    <div className="assignrow__name" style={{ whiteSpace: 'normal' }}>{l.message}</div>
                    <div className="assignrow__meta">{fmtDateTime(l.created_at)}</div>
                  </div>
                </div>
              ))}
            </div>
            {!data?.recent?.length ? <Empty>Nothing logged yet</Empty> : null}
            {can('view_audit_logs') ? (
              <Link className="btn btn--block" to="/audit-logs" style={{ marginTop: 12 }}>View audit logs</Link>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="stat">
      <span className="stat__value mono">{value ?? '—'}</span>
      <span className="stat__label">{label}</span>
    </div>
  );
}
