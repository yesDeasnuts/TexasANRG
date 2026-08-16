import { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Icon, Crest } from './icons.jsx';
import { Avatar } from './ui.jsx';

/**
 * Navigation tree. Each entry names the permission(s) that reveal it. This is
 * cosmetic only — the API re-checks every request, so hiding an item never
 * stands in for authorisation.
 */
const NAV = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/messages', label: 'Messages', icon: 'chat' },
  { to: '/users', label: 'Users', icon: 'users', perms: ['view_personnel'] },
  { to: '/archived', label: 'Archived', icon: 'archive', perms: ['manage_personnel'] },
  { to: '/roles', label: 'Roles & Permissions', icon: 'shield', perms: ['manage_roles'] },
  {
    label: 'Units', icon: 'units', perms: ['view_units'],
    children: [
      { to: '/units', label: 'All Units' },
      { to: '/units/manage', label: 'Manage Units', perms: ['manage_units'] },
    ],
  },
  {
    label: 'Awards & Badges', icon: 'medal', perms: ['view_badges', 'view_awards'],
    children: [
      { to: '/awards-badges/badges', label: 'Badges', perms: ['view_badges'] },
      { to: '/awards-badges/awards', label: 'Awards', perms: ['view_awards'] },
      { to: '/awards-badges/assignments', label: 'User Assignments', perms: ['assign_badges', 'assign_awards', 'assign_units', 'view_user_awards'] },
    ],
  },
  { to: '/cad', label: 'CAD / MDT', icon: 'cad', perms: ['view_cad'] },
  { to: '/radio', label: 'Radio', icon: 'radio', perms: ['view_radio'] },
  { to: '/personnel', label: 'Personnel', icon: 'personnel', perms: ['view_personnel'] },
  { to: '/announcements', label: 'Announcements', icon: 'megaphone' },
  { to: '/settings', label: 'System Settings', icon: 'settings', perms: ['manage_settings'] },
  { to: '/audit-logs', label: 'Audit Logs', icon: 'log', perms: ['view_audit_logs'] },
];

export default function Layout({ children }) {
  const { user, logout, can } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(() => ({ 'Awards & Badges': true, Units: false }));
  const [search, setSearch] = useState('');

  useEffect(() => { setOpen(false); }, [location.pathname]);

  const visible = useMemo(
    () =>
      NAV.filter((n) => !n.perms || can(...n.perms)).map((n) =>
        n.children ? { ...n, children: n.children.filter((c) => !c.perms || can(...c.perms)) } : n
      ).filter((n) => !n.children || n.children.length),
    [can]
  );

  const submitSearch = (e) => {
    e.preventDefault();
    if (search.trim()) navigate(`/users?q=${encodeURIComponent(search.trim())}`);
  };

  const goToOwnProfile = () => navigate(`/users/${user.id}`);

  return (
    <div className="shell">
      {open ? <div className="scrim" onClick={() => setOpen(false)} /> : null}

      <aside className={`sidebar ${open ? 'is-open' : ''}`}>
        <div className="sidebar__brand">
          <span className="sidebar__brand-mark" aria-hidden>★</span>
          <span className="sidebar__brand-text">TexasARNG.com</span>
        </div>

        <div className="sidebar__crest"><Crest /></div>

        <nav className="sidebar__nav">
          {visible.map((item) =>
            item.children ? (
              <div className="navgroup" key={item.label}>
                <button
                  className={`navitem ${item.children.some((c) => location.pathname.startsWith(c.to)) ? 'is-active' : ''}`}
                  onClick={() => setExpanded((e) => ({ ...e, [item.label]: !e[item.label] }))}
                  aria-expanded={!!expanded[item.label]}
                >
                  <span className="navitem__icon">{Icon[item.icon]({})}</span>
                  <span className="navitem__label">{item.label}</span>
                  <span className="navitem__chevron" aria-hidden>{expanded[item.label] ? '▾' : '▸'}</span>
                </button>
                {expanded[item.label] ? (
                  <div className="navgroup__children">
                    {item.children.map((c) => (
                      <NavLink key={c.to} to={c.to} className={({ isActive }) => `navitem ${isActive ? 'is-active' : ''}`}>
                        <span className="navitem__label">{c.label}</span>
                      </NavLink>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `navitem ${isActive ? 'is-active' : ''}`}
              >
                <span className="navitem__icon">{Icon[item.icon]({})}</span>
                <span className="navitem__label">{item.label}</span>
              </NavLink>
            )
          )}
        </nav>

        <div className="sidebar__footer">
          <button className="sidebar__profile" onClick={goToOwnProfile} title="Edit your profile">
            <Avatar user={user} />
            <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
              <div style={{ fontSize: 13, fontWeight: 550 }}>{user?.rank} {user?.name}</div>
              <div className="status"><span className="dot dot--green" /> Online</div>
            </div>
          </button>
          <button className="btn btn--icon" onClick={logout} title="Sign out" aria-label="Sign out">
            {Icon.logout({})}
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="btn btn--icon sidebar__toggle" onClick={() => setOpen((o) => !o)} aria-label="Toggle navigation">
            {Icon.menu({})}
          </button>
          <div className="topbar__spacer" />
          <form className="topbar__search searchbox" onSubmit={submitSearch}>
            <span className="searchbox__icon" aria-hidden>⌕</span>
            <input className="input" placeholder="Search users…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </form>
          <button className="btn btn--icon" aria-label="Notifications">{Icon.bell({})}</button>
          <button className="topbar__profile" onClick={goToOwnProfile} title="Edit your profile">
            <Avatar user={user} />
            <div style={{ lineHeight: 1.25, textAlign: 'left' }}>
              <div style={{ fontSize: 13, fontWeight: 550 }}>{user?.rank} {user?.name}</div>
              <div className="faint">{user?.role_name || 'User'}</div>
            </div>
          </button>
        </header>

        <main className="content">{children}</main>

        <footer className="disclaimer disclaimer--app">
          Unofficial roleplay community — not affiliated with or endorsed by the U.S. Army,
          the Army National Guard, or the Texas Military Department.
        </footer>
      </div>
    </div>
  );
}
