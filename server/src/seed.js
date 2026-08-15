import bcrypt from 'bcryptjs';
import { db } from './db.js';
import { PERMISSIONS, ROLE_TEMPLATES } from './lib/permissions.js';

/* ------------------------------------------------------------------ data ---
 * These arrays only BOOTSTRAP the database on first run. They are not the
 * source of truth for the running application — administrators add, edit and
 * deactivate units / badges / awards through the admin panel at runtime and no
 * source change is required.
 * -------------------------------------------------------------------------*/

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
    description: 'Installation emergency services — police, fire and emergency management.' },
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

const DEMO_USERS = [
  { username: 'jdavis', email: 'j.davis@texasarng.com', name: 'J. Davis', rank: 'SFC',
    callsign: 'REAPER-6', position: 'System Administrator', role: 'Administrator',
    unit: '56th Infantry Brigade Combat Team', password: 'Admin!2345' },
  { username: 'mreyes', email: 'm.reyes@texasarng.com', name: 'M. Reyes', rank: 'CPT',
    callsign: 'STEEL-6', position: 'Company Commander', role: 'Officer',
    unit: '36th Combat Aviation Brigade', password: 'Change!2345' },
  { username: 'tkline', email: 't.kline@texasarng.com', name: 'T. Kline', rank: 'SSG',
    callsign: 'HAWK-3', position: 'Squad Leader', role: 'Personnel NCO',
    unit: '136th Military Police Battalion', password: 'Change!2345' },
  { username: 'awalters', email: 'a.walters@texasarng.com', name: 'A. Walters', rank: 'SGT',
    callsign: 'VIPER-4', position: 'Team Leader', role: 'Member',
    unit: 'Company C, 1st Battalion, 19th Special Forces Group', password: 'Change!2345' },
  { username: 'rnguyen', email: 'r.nguyen@texasarng.com', name: 'R. Nguyen', rank: 'SPC',
    callsign: 'ECHO-9', position: 'Rifleman', role: 'Member',
    unit: '3rd Battalion, 54th Regiment (Training)', password: 'Change!2345' },
  { username: 'lbrooks', email: 'l.brooks@texasarng.com', name: 'L. Brooks', rank: '1LT',
    callsign: 'GUARDIAN-2', position: 'Watch Commander', role: 'Officer',
    unit: 'Directorate of Emergency Services', password: 'Change!2345' },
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

export function seed({ quiet = false } = {}) {
  const run = db.transaction(() => {
    upsertPermissions();
    upsertRoles();
    upsertUnits();
    upsertBadges();
    upsertAwards();
    upsertUsers();
  });
  run();

  if (!quiet) {
    const c = (t) => db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n;
    console.log('Seed complete:');
    console.log(`  permissions ${c('permissions')}  roles ${c('roles')}  units ${c('units')}`);
    console.log(`  badges ${c('badges')}  awards ${c('awards')}  users ${c('users')}`);
    console.log('\n  Admin login → jdavis / Admin!2345');
  }
}

if (import.meta.url === `file://${process.argv[1]}`) seed();
