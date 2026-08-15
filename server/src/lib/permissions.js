/**
 * Canonical permission catalogue.
 *
 * Adding a permission here and re-running the seed makes it available to the
 * Roles & Permissions admin screen. Every protected route names a permission
 * from this list; the frontend never decides access on its own.
 */
export const PERMISSIONS = [
  // units
  { key: 'view_units',        category: 'Units',      description: 'View units and unit rosters' },
  { key: 'manage_units',      category: 'Units',      description: 'Create, edit and deactivate units' },
  { key: 'assign_units',      category: 'Units',      description: "Change a user's primary unit and unit command staff" },

  // badges
  { key: 'view_badges',       category: 'Badges',     description: 'View the badge catalogue' },
  { key: 'manage_badges',     category: 'Badges',     description: 'Create, edit and deactivate badges' },
  { key: 'assign_badges',     category: 'Badges',     description: 'Assign and remove badges on users' },

  // awards
  { key: 'view_awards',       category: 'Awards',     description: 'View the award catalogue' },
  { key: 'manage_awards',     category: 'Awards',     description: 'Create, edit and deactivate awards' },
  { key: 'assign_awards',     category: 'Awards',     description: 'Award and revoke awards on users' },

  // user-held items
  { key: 'view_user_awards',  category: 'Personnel',  description: "View a user's badges and awards" },
  { key: 'remove_user_awards',category: 'Personnel',  description: "Remove a user's badges and awards" },
  { key: 'view_personnel',    category: 'Personnel',  description: 'View the personnel directory' },
  { key: 'manage_personnel',  category: 'Personnel',  description: 'Create and edit personnel records' },

  // platform
  { key: 'manage_roles',      category: 'System',     description: 'Manage roles and permission grants' },
  { key: 'view_audit_logs',   category: 'System',     description: 'View the administrative audit log' },
  { key: 'manage_settings',   category: 'System',     description: 'Change system settings' },
  { key: 'view_cad',          category: 'Operations', description: 'Access CAD / MDT' },
  { key: 'view_radio',        category: 'Operations', description: 'Access the radio panel' },
  { key: 'manage_announcements', category: 'System',  description: 'Post and edit announcements' },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);

export const ROLE_TEMPLATES = [
  {
    name: 'Administrator',
    description: 'Full access to every area of the platform.',
    is_system: true,
    permissions: '*',
  },
  {
    name: 'Officer',
    description: 'Can assign badges, awards and units but cannot edit the catalogues.',
    is_system: true,
    permissions: [
      'view_units', 'assign_units',
      'view_badges', 'assign_badges',
      'view_awards', 'assign_awards',
      'view_user_awards', 'remove_user_awards',
      'view_personnel', 'manage_personnel',
      'view_audit_logs', 'view_cad', 'view_radio',
    ],
  },
  {
    name: 'Personnel NCO',
    description: 'Maintains personnel records and unit assignments.',
    is_system: true,
    permissions: [
      'view_units', 'assign_units',
      'view_badges', 'view_awards', 'view_user_awards',
      'view_personnel', 'manage_personnel',
      'view_cad', 'view_radio',
    ],
  },
  {
    name: 'Member',
    description: 'Standard soldier account. Read-only access to public rosters.',
    is_system: true,
    permissions: ['view_units', 'view_badges', 'view_awards', 'view_personnel', 'view_cad', 'view_radio'],
  },
];
