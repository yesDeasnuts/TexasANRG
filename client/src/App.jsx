import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Users from './pages/Users.jsx';
import UserProfile from './pages/UserProfile.jsx';
import AwardsBadges from './pages/AwardsBadges.jsx';
import { UnitsPage, UnitDetail } from './pages/Units.jsx';
import { AuditLogs, Roles, ModulePlaceholder } from './pages/Misc.jsx';

/** Route-level gate. Cosmetic — the API enforces the same permission again. */
function Guard({ perms, children }) {
  const { can } = useAuth();
  if (perms && !can(...perms)) {
    return (
      <section className="card">
        <div className="card__body" style={{ padding: 28 }}>
          <h2 style={{ marginTop: 0 }}>Access denied</h2>
          <p className="muted">
            Your role does not include the permission required for this area
            {perms ? ` (${perms.join(' or ')})` : ''}.
          </p>
        </div>
      </section>
    );
  }
  return children;
}

export default function App() {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="login"><div className="muted">Loading…</div></div>;
  }
  if (!user) return <Login />;

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />

        <Route path="/users" element={<Guard perms={['view_personnel']}><Users /></Guard>} />
        <Route path="/users/:id" element={<UserProfile />} />
        <Route path="/personnel" element={<Guard perms={['view_personnel']}><Users directory /></Guard>} />

        <Route path="/roles" element={<Guard perms={['manage_roles']}><Roles /></Guard>} />

        <Route path="/units" element={<Guard perms={['view_units']}><UnitsPage /></Guard>} />
        <Route path="/units/manage" element={<Guard perms={['manage_units']}><UnitsPage manage /></Guard>} />
        <Route path="/units/:id" element={<Guard perms={['view_units']}><UnitDetail /></Guard>} />

        <Route path="/awards-badges" element={<Navigate to="/awards-badges/badges" replace />} />
        <Route
          path="/awards-badges/:tab"
          element={<Guard perms={['view_badges', 'view_awards']}><AwardsBadges /></Guard>}
        />

        <Route path="/audit-logs" element={<Guard perms={['view_audit_logs']}><AuditLogs /></Guard>} />

        <Route
          path="/cad"
          element={
            <Guard perms={['view_cad']}>
              <ModulePlaceholder
                title="CAD / MDT"
                description="Computer-aided dispatch and mobile data terminal."
                points={[
                  'Unit, rank and callsign are read from the personnel record shown above.',
                  'Badges and awards resolve through the same API used by the personnel directory.',
                  'Dispatch entities can reference units by ID — no duplicated unit list.',
                ]}
              />
            </Guard>
          }
        />
        <Route
          path="/radio"
          element={
            <Guard perms={['view_radio']}>
              <ModulePlaceholder
                title="Radio"
                description="Net control and channel assignment."
                points={['Channels can be scoped per unit using the units table.']}
              />
            </Guard>
          }
        />
        <Route
          path="/announcements"
          element={
            <ModulePlaceholder
              title="Announcements"
              description="Command announcements and unit bulletins."
              points={['Announcements can be targeted at a unit or a role.']}
            />
          }
        />
        <Route
          path="/settings"
          element={
            <Guard perms={['manage_settings']}>
              <ModulePlaceholder
                title="System Settings"
                description="Platform configuration."
                points={[
                  'Upload limits and accepted image types are enforced server-side.',
                  'New badge types, award categories, units and roles are added through the admin panel.',
                ]}
              />
            </Guard>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
