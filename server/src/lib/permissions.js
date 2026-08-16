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
  { key: 'manage_cad',        category: 'Operations', description: 'Create, assign and close CAD calls' },
  { key: 'view_radio',        category: 'Operations', description: 'Access the radio panel' },
  { key: 'manage_announcements', category: 'System',  description: 'Post and edit announcements' },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);

// Shared bundles, reused as-is by the rank-band roles below so every tier
// that's supposed to match an existing role's access actually stays in sync
// with it (edit the bundle once, every role built from it updates together).
const MEMBER_PERMS = ['view_units', 'view_badges', 'view_awards', 'view_personnel', 'view_cad', 'view_radio'];
const NCO_PERMS = [
  'view_units', 'assign_units',
  'view_badges', 'view_awards', 'view_user_awards',
  'view_personnel', 'manage_personnel',
  'view_cad', 'manage_cad', 'view_radio',
];
const OFFICER_PERMS = [
  'view_units', 'assign_units',
  'view_badges', 'assign_badges',
  'view_awards', 'assign_awards',
  'view_user_awards', 'remove_user_awards',
  'view_personnel', 'manage_personnel',
  'view_audit_logs', 'view_cad', 'manage_cad', 'view_radio',
];
// Field-grade tier: everything Officer gets, plus role and system-settings
// management — but NOT the full admin bundle (still no manage_announcements,
// manage_badges/awards/units catalogue editing, etc.).
const OFFICER_PLUS_PERMS = [...OFFICER_PERMS, 'manage_roles', 'manage_settings'];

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
    permissions: OFFICER_PERMS,
  },
  {
    name: 'Personnel NCO',
    description: 'Maintains personnel records and unit assignments.',
    is_system: true,
    permissions: NCO_PERMS,
  },
  {
    name: 'Member',
    description: 'Standard soldier account. Read-only access to public rosters.',
    is_system: true,
    permissions: MEMBER_PERMS,
  },

  // --- rank-band roles ------------------------------------------------------
  {
    name: 'Civilian',
    description: 'No platform access — not yet a member of the unit.',
    is_system: true,
    permissions: [],
  },
  {
    name: 'E1–E4 (Junior Enlisted)',
    description: 'Junior enlisted soldiers. Same access as Member.',
    is_system: true,
    permissions: MEMBER_PERMS,
  },
  {
    name: 'E5–E9 (NCO)',
    description: 'Noncommissioned officers. Same access as Personnel NCO.',
    is_system: true,
    permissions: NCO_PERMS,
  },
  {
    name: 'CW1–CW5 (Warrant Officer)',
    description: 'Warrant officers. Same access as Officer.',
    is_system: true,
    permissions: OFFICER_PERMS,
  },
  {
    name: 'O1–O4 (Company Grade Officer)',
    description: 'Company grade officers. Same access as Officer.',
    is_system: true,
    permissions: OFFICER_PERMS,
  },
  {
    name: 'O5–O6 (Field Grade Officer)',
    description: 'Field grade officers — Officer access plus role and system-settings management.',
    is_system: true,
    permissions: OFFICER_PLUS_PERMS,
  },
  {
    name: 'E9B (Command Senior Enlisted)',
    description: 'Command Sergeant Major / senior enlisted advisor. Full administrator access.',
    is_system: true,
    permissions: '*',
  },
  {
    name: 'O7–O8 (General Officer)',
    description: 'General officers. Full administrator access.',
    is_system: true,
    permissions: '*',
  },
];
