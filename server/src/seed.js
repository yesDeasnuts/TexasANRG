import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { db } from './db.js';
import { PERMISSIONS, ROLE_TEMPLATES } from './lib/permissions.js';

/* ------------------------------------------------------------------ data ---
 * These arrays only BOOTSTRAP the database on first run. They are not the
 * source of truth for the running application — administrators add, edit and
 * deactivate units / badges / awards through the admin panel at runtime and no
 * source change is required.
 * -------------------------------------------------------------------------*/

// Real U.S. Army enlisted/warrant/officer rank structure, E1 through O8.
// Separate from RBAC roles (Administrator/Officer/Personnel NCO/Member) —
// this only controls what a soldier's rank can be, not their permissions.
const RANKS = [
  { abbreviation: 'OSUT', name: 'One Station Unit Training', tier: 'enlisted', pay_grade: '' },
  { abbreviation: 'PVT', name: 'Private', tier: 'enlisted', pay_grade: 'E1' },
  { abbreviation: 'PV2', name: 'Private Second Class', tier: 'enlisted', pay_grade: 'E2' },
  { abbreviation: 'PFC', name: 'Private First Class', tier: 'enlisted', pay_grade: 'E3' },
  { abbreviation: 'SPC', name: 'Specialist', tier: 'enlisted', pay_grade: 'E4' },
  { abbreviation: 'CPL', name: 'Corporal', tier: 'enlisted', pay_grade: 'E4' },
  { abbreviation: 'SGT', name: 'Sergeant', tier: 'enlisted', pay_grade: 'E5' },
  { abbreviation: 'SSG', name: 'Staff Sergeant', tier: 'enlisted', pay_grade: 'E6' },
  { abbreviation: 'SFC', name: 'Sergeant First Class', tier: 'enlisted', pay_grade: 'E7' },
  { abbreviation: 'MSG', name: 'Master Sergeant', tier: 'enlisted', pay_grade: 'E8' },
  { abbreviation: '1SG', name: 'First Sergeant', tier: 'enlisted', pay_grade: 'E8' },
  { abbreviation: 'SGM', name: 'Sergeant Major', tier: 'enlisted', pay_grade: 'E9' },
  { abbreviation: 'CSM', name: 'Command Sergeant Major', tier: 'enlisted', pay_grade: 'E9' },
  { abbreviation: 'WO1', name: 'Warrant Officer 1', tier: 'warrant', pay_grade: 'W1' },
  { abbreviation: 'CW2', name: 'Chief Warrant Officer 2', tier: 'warrant', pay_grade: 'W2' },
  { abbreviation: 'CW3', name: 'Chief Warrant Officer 3', tier: 'warrant', pay_grade: 'W3' },
  { abbreviation: 'CW4', name: 'Chief Warrant Officer 4', tier: 'warrant', pay_grade: 'W4' },
  { abbreviation: 'CW5', name: 'Chief Warrant Officer 5', tier: 'warrant', pay_grade: 'W5' },
  { abbreviation: '2LT', name: 'Second Lieutenant', tier: 'officer', pay_grade: 'O1' },
  { abbreviation: '1LT', name: 'First Lieutenant', tier: 'officer', pay_grade: 'O2' },
  { abbreviation: 'CPT', name: 'Captain', tier: 'officer', pay_grade: 'O3' },
  { abbreviation: 'MAJ', name: 'Major', tier: 'officer', pay_grade: 'O4' },
  { abbreviation: 'LTC', name: 'Lieutenant Colonel', tier: 'officer', pay_grade: 'O5' },
  { abbreviation: 'COL', name: 'Colonel', tier: 'officer', pay_grade: 'O6' },
  { abbreviation: 'BG', name: 'Brigadier General', tier: 'officer', pay_grade: 'O7' },
  { abbreviation: 'MG', name: 'Major General', tier: 'officer', pay_grade: 'O8' },
];

const UNITS = [
  { name: '56th Infantry Brigade Combat Team', abbreviation: 'IBCT',
    description: 'Texas Army National Guard infantry brigade combat team.' },
  { name: '36th Combat Aviation Brigade', abbreviation: 'CAB',
    description: 'Rotary-wing aviation brigade providing air assault, MEDEVAC and lift support.' },
  { name: '3rd Battalion, 54th Regiment (Training)', abbreviation: 'BCT',
    description: 'Initial entry and basic combat training battalion.' },
  { name: '136th Military Police Battalion', abbreviation: 'MPBN',
    description: 'Military police battalion — law and order, detention and area security.' },
  { name: 'Company C, 1st Battalion, 19th Special Forces Group', abbreviation: 'SFGA',
    description: 'Special Forces company conducting unconventional warfare and special reconnaissance.' },
  { name: 'Directorate of Emergency Services', abbreviation: 'DES',
    description: 'Installation emergency services, comprised of Emergency Medical Services (EMS) and Fire & Rescue.' },
];

const RADIO_CHANNELS = [
  { name: 'Command', description: 'Battalion and brigade command net.' },
  { name: 'Dispatch', description: 'Primary dispatch and coordination channel.' },
  { name: 'Tac 1', description: 'Tactical operations channel 1.' },
  { name: 'Tac 2', description: 'Tactical operations channel 2.' },
  { name: 'EMS', description: 'Emergency Medical Services net.' },
  { name: 'Fire', description: 'Fire & Rescue net.' },
  { name: 'Echo Test', description: 'Solo mic check — loops your own voice back to you. Use headphones.', is_echo: 1 },
];

const BADGES = [
  // combat
  { name: 'Master Combat Infantryman Badge', type: 'combat',
    description: 'Awarded for a third qualifying period of active ground combat as an infantryman.' },
  { name: 'Master Combat Medical Badge', type: 'combat',
    description: 'Awarded to medical personnel for a third qualifying period of ground combat.' },
  { name: 'Master Combat Action Badge', type: 'combat',
    description: 'Awarded for a third qualifying period of active engagement by or with the enemy.' },
  // qualification
  { name: 'Expert Soldier Badge', type: 'qualification',
    description: 'Awarded for demonstrated mastery of core soldier skills, weapons and land navigation.' },
  { name: 'Explosive Ordnance Disposal Badge', type: 'qualification',
    description: 'Awarded on completion of the EOD course and qualifying service.' },
  { name: 'Parachute Rigger Badge', type: 'qualification',
    description: 'Awarded to soldiers qualified as parachute riggers.' },
  { name: 'Parachutist Badge', type: 'qualification',
    description: 'Awarded on completion of the Basic Airborne Course.' },
  { name: 'Pathfinder Badge', type: 'qualification',
    description: 'Awarded on completion of the Pathfinder course.' },
  { name: 'Air Assault Badge', type: 'qualification',
    description: 'Awarded on completion of the Air Assault School.' },
  { name: 'Military Freefall Parachutist Badge', type: 'qualification',
    description: 'Awarded on completion of the Military Free Fall Parachutist course.' },
  // specialty
  { name: 'Diver Badge', type: 'specialty',
    description: 'Awarded to soldiers qualified in military diving operations.' },
  { name: 'Special Operations Diver Badge', type: 'specialty',
    description: 'Awarded to special operations personnel qualified in combat diving.' },
  { name: 'Mountaineering Badge', type: 'specialty',
    description: 'Awarded on completion of military mountaineering qualification.' },
  // tabs
  { name: 'Special Forces Tab', type: 'tab',
    description: 'Awarded on completion of the Special Forces Qualification Course.' },
  { name: 'Ranger Tab', type: 'tab',
    description: 'Awarded on completion of the U.S. Army Ranger School.' },
  { name: 'Sapper Tab', type: 'tab',
    description: 'Awarded on completion of the Sapper Leader Course.' },
  { name: 'Jungle Tab', type: 'tab',
    description: 'Awarded on completion of the Jungle Operations Training Course.' },
];

const AWARDS = [
  // decorations (in order of precedence)
  { name: 'Distinguished Service Cross', category: 'decoration', description: 'Extraordinary heroism in action against an armed enemy.' },
  { name: 'Silver Star', category: 'decoration', description: 'Gallantry in action against an enemy of the United States.' },
  { name: "Soldier's Medal", category: 'decoration', description: 'Heroism not involving conflict with an armed enemy.' },
  { name: 'Distinguished Service Medal', category: 'decoration', description: 'Exceptionally meritorious service in a duty of great responsibility.' },
  { name: 'Legion of Merit', category: 'decoration', description: 'Exceptionally meritorious conduct in the performance of outstanding service.' },
  { name: 'Army Commendation Medal', category: 'decoration', description: 'Sustained acts of heroism or meritorious service.', allow_multiple: 1 },
  { name: 'Army Achievement Medal', category: 'decoration', description: 'Meritorious service or achievement.', allow_multiple: 1 },
  // service
  { name: 'National Defense Service Medal', category: 'service', description: 'Honorable service during a designated period of national emergency.' },
  { name: 'Army Good Conduct Medal', category: 'service', description: 'Exemplary behavior, efficiency and fidelity.', allow_multiple: 1 },
  { name: 'Army Reserve Components Achievement Medal', category: 'service', description: 'Exemplary service in the reserve components.', allow_multiple: 1 },
  { name: 'Armed Forces Reserve Medal', category: 'service', description: 'Honorable and satisfactory service in the reserve components.', allow_multiple: 1 },
  { name: 'Army Service Ribbon', category: 'ribbon', description: 'Successful completion of initial entry training.' },
  { name: 'Overseas Service Ribbon', category: 'ribbon', description: 'Completion of a normal overseas tour.', allow_multiple: 1 },
  { name: 'Army Reserve Components Overseas Training Ribbon', category: 'ribbon', description: 'Successful completion of annual training or active duty outside the fifty states.', allow_multiple: 1 },
  // expeditionary / campaign
  { name: 'Armed Forces Expeditionary Medal', category: 'expeditionary', description: 'Participation in designated U.S. military operations.' },
  { name: 'Armed Forces Service Medal', category: 'expeditionary', description: 'Participation in a designated significant military activity.' },
  { name: 'Humanitarian Service Medal', category: 'expeditionary', description: 'Direct participation in a significant humanitarian operation.' },
  { name: 'Global War on Terrorism Expeditionary Medal', category: 'campaign', description: 'Deployed service in support of the Global War on Terrorism.' },
  { name: 'Global War on Terrorism Service Medal', category: 'campaign', description: 'Service in support of the Global War on Terrorism.' },
  { name: 'Iraq Campaign Medal', category: 'campaign', description: 'Service in Iraq during a designated campaign phase.' },
  { name: 'Afghanistan Campaign Medal', category: 'campaign', description: 'Service in Afghanistan during a designated campaign phase.' },
  // unit awards
  { name: 'Army Superior Unit Award', category: 'unit', description: 'Outstanding meritorious performance by a unit during peacetime.' },
  { name: 'Army Reserve Meritorious Unit Award', category: 'unit', description: 'Exceptionally meritorious performance by a reserve component unit.' },
  // other
  { name: 'Army Recruiter Ribbon', category: 'ribbon', description: 'Awarded to personnel on recruiting duty who meet qualifying criteria.' },
];

// Only the bootstrap administrator is seeded — no fake roster. Every other
// account is created for real, by an admin, via Users → Add User.
const DEMO_USERS = [
  { username: 'jdavis', email: 'j.davis@texasarng.com', name: 'J. Davis', rank: 'SFC',
    callsign: 'REAPER-6', position: 'System Administrator', role: 'Administrator',
    unit: '56th Infantry Brigade Combat Team', password: 'Admin!2345' },
];

/* --------------------------------------------------------------- helpers ---*/

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

function upsertPermissions() {
  const stmt = db.prepare(
    `INSERT INTO permissions (key, description, category) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET description = excluded.description, category = excluded.category`
  );
  for (const p of PERMISSIONS) stmt.run(p.key, p.description, p.category);
}

function upsertRoles() {
  const insRole = db.prepare(
    `INSERT INTO roles (name, description, is_system) VALUES (?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET description = excluded.description`
  );
  const roleId = db.prepare('SELECT id FROM roles WHERE name = ?');
  const permId = db.prepare('SELECT id FROM permissions WHERE key = ?');
  const clear = db.prepare('DELETE FROM role_permissions WHERE role_id = ?');
  const link = db.prepare(
    'INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)'
  );

  for (const tpl of ROLE_TEMPLATES) {
    insRole.run(tpl.name, tpl.description, tpl.is_system ? 1 : 0);
    const rid = roleId.get(tpl.name).id;
    clear.run(rid);
    const keys = tpl.permissions === '*' ? PERMISSIONS.map((p) => p.key) : tpl.permissions;
    for (const k of keys) {
      const p = permId.get(k);
      if (p) link.run(rid, p.id);
    }
  }
}

function upsertUnits() {
  const stmt = db.prepare(
    `INSERT INTO units (name, abbreviation, description, logo_url, sort_order)
     VALUES (@name, @abbreviation, @description, @logo_url, @sort_order)
     ON CONFLICT(name) DO UPDATE SET
       abbreviation = excluded.abbreviation,
       description  = excluded.description,
       updated_at   = datetime('now')`
  );
  UNITS.forEach((u, i) =>
    stmt.run({ ...u, logo_url: `/uploads/units/${slug(u.abbreviation)}-${slug(u.name)}.svg`, sort_order: i })
  );
}

function upsertBadges() {
  const stmt = db.prepare(
    `INSERT INTO badges (name, description, type, icon_url, sort_order)
     VALUES (@name, @description, @type, @icon_url, @sort_order)
     ON CONFLICT(name) DO UPDATE SET
       description = excluded.description,
       type        = excluded.type,
       updated_at  = datetime('now')`
  );
  BADGES.forEach((b, i) =>
    stmt.run({ ...b, icon_url: `/uploads/badges/${slug(b.name)}.svg`, sort_order: i })
  );
}

function upsertAwards() {
  const stmt = db.prepare(
    `INSERT INTO awards (name, description, category, icon_url, allow_multiple, precedence)
     VALUES (@name, @description, @category, @icon_url, @allow_multiple, @precedence)
     ON CONFLICT(name) DO UPDATE SET
       description    = excluded.description,
       category       = excluded.category,
       allow_multiple = excluded.allow_multiple,
       precedence     = excluded.precedence,
       updated_at     = datetime('now')`
  );
  AWARDS.forEach((a, i) =>
    stmt.run({
      allow_multiple: 0,
      ...a,
      icon_url: `/uploads/awards/${slug(a.name)}.svg`,
      precedence: i,
    })
  );
}

function upsertUsers() {
  const unitId = db.prepare('SELECT id FROM units WHERE name = ?');
  const roleId = db.prepare('SELECT id FROM roles WHERE name = ?');
  const stmt = db.prepare(
    `INSERT INTO users (username, email, password_hash, name, rank, callsign, position, status, primary_unit_id, role_id)
     VALUES (@username, @email, @password_hash, @name, @rank, @callsign, @position, 'Active', @unit_id, @role_id)
     ON CONFLICT(username) DO UPDATE SET
       name = excluded.name, rank = excluded.rank, callsign = excluded.callsign,
       position = excluded.position, updated_at = datetime('now')`
  );
  for (const u of DEMO_USERS) {
    stmt.run({
      username: u.username,
      email: u.email,
      password_hash: bcrypt.hashSync(u.password, 10),
      name: u.name,
      rank: u.rank,
      callsign: u.callsign,
      position: u.position,
      unit_id: unitId.get(u.unit)?.id ?? null,
      role_id: roleId.get(u.role)?.id ?? null,
    });
  }
}

function upsertRadioChannels() {
  const stmt = db.prepare(
    `INSERT INTO radio_channels (name, description, is_echo, sort_order)
     VALUES (@name, @description, @is_echo, @sort_order)
     ON CONFLICT(name) DO UPDATE SET description = excluded.description, is_echo = excluded.is_echo, updated_at = datetime('now')`
  );
  RADIO_CHANNELS.forEach((c, i) => stmt.run({ is_echo: 0, ...c, sort_order: i }));
}

function upsertRanks() {
  const stmt = db.prepare(
    `INSERT INTO ranks (abbreviation, name, tier, pay_grade, sort_order)
     VALUES (@abbreviation, @name, @tier, @pay_grade, @sort_order)
     ON CONFLICT(abbreviation) DO UPDATE SET
       name = excluded.name, tier = excluded.tier, pay_grade = excluded.pay_grade,
       sort_order = excluded.sort_order, updated_at = datetime('now')`
  );
  RANKS.forEach((r, i) => stmt.run({ ...r, sort_order: i }));
}

export function seed({ quiet = false } = {}) {
  const run = db.transaction(() => {
    upsertPermissions();
    upsertRoles();
    upsertRanks();
    upsertUnits();
    upsertBadges();
    upsertAwards();
    upsertUsers();
    upsertRadioChannels();
  });
  run();

  if (!quiet) {
    const c = (t) => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
    console.log('Seed complete:');
    console.log(`  permissions ${c('permissions')}  roles ${c('roles')}  ranks ${c('ranks')}  units ${c('units')}`);
    console.log(`  badges ${c('badges')}  awards ${c('awards')}  users ${c('users')}  radio channels ${c('radio_channels')}`);
    console.log('\n  Admin login → jdavis / Admin!2345');
  }
}

/**
 * Re-syncs only permissions/roles/ranks from source — never touches users,
 * units, badges, awards or radio channels. Safe to re-run against a live
 * database that already has real (non-demo) personnel data in it.
 */
export function syncCatalog({ quiet = false } = {}) {
  const run = db.transaction(() => {
    upsertPermissions();
    upsertRoles();
    upsertRanks();
  });
  run();

  if (!quiet) {
    const c = (t) => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
    console.log(`Synced: permissions ${c('permissions')}  roles ${c('roles')}  ranks ${c('ranks')}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--catalog-only')) syncCatalog();
  else seed();
}
