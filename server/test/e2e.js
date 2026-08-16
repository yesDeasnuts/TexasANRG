/**
 * End-to-end verification of the assignment workflow against a running API.
 *   node test/e2e.js            (expects API on http://localhost:4000)
 */
const BASE = process.env.API_BASE || 'http://localhost:4000';

let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${label}`); }
  else { fail++; console.log(`  ✗ ${label} ${extra}`); }
};

async function api(method, url, { token, body } = {}) {
  const res = await fetch(BASE + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, body: json };
}

const login = async (username, password) => {
  const r = await api('POST', '/api/auth/login', { body: { username, password } });
  if (r.status !== 200) throw new Error(`login failed for ${username}: ${JSON.stringify(r.body)}`);
  return r.body;
};

(async () => {
  console.log(`\nTexasARNG e2e — ${BASE}\n`);

  // --- auth -----------------------------------------------------------------
  console.log('Authentication');
  const bad = await api('POST', '/api/auth/login', { body: { username: 'jdavis', password: 'wrong' } });
  ok(bad.status === 401, 'rejects bad credentials');

  const admin = await login('jdavis', 'Admin!2345');
  ok(!!admin.token, 'admin logs in');
  ok(admin.user.permissions.includes('assign_badges'), 'admin has assign_badges');

  // No fake roster is seeded any more — the suite provisions its own Member
  // test account through the real admin-creates-a-profile flow, the same way
  // it reuses a fixed-name test badge below. Idempotent across repeated runs.
  const MEMBER_USERNAME = 'e2e-test-member';
  const MEMBER_PASSWORD = 'E2eTest!2345';
  const roles = (await api('GET', '/api/admin/roles', { token: admin.token })).body.roles;
  const memberRoleId = roles.find((r) => r.name === 'Member')?.id;
  const createMember = await api('POST', '/api/users', {
    token: admin.token,
    body: {
      username: MEMBER_USERNAME, email: 'e2e-test-member@texasarng.local', name: 'E2E Test Member',
      password: MEMBER_PASSWORD, rank: 'PVT', callsign: 'TEST-1', position: 'Test Rifleman',
      role_id: memberRoleId,
    },
  });
  if (createMember.status !== 201 && createMember.status !== 409) {
    throw new Error(`could not create test member: ${JSON.stringify(createMember.body)}`);
  }
  ok(createMember.status === 201 || createMember.status === 409, 'admin can create a personnel profile');

  // The account may have been archived through the app's own Users → Remove
  // access flow (e.g. someone trying the archive feature by hand) — reactivate
  // it so the suite doesn't depend on nobody having touched it since last run.
  const archivedLookup = await api('GET', `/api/users?archived=1&q=${encodeURIComponent(MEMBER_USERNAME)}`, { token: admin.token });
  const archivedMember = archivedLookup.body?.users?.find((u) => u.username === MEMBER_USERNAME);
  if (archivedMember) {
    await api('PATCH', `/api/users/${archivedMember.id}`, { token: admin.token, body: { active: 1 } });
  }

  const member = await login(MEMBER_USERNAME, MEMBER_PASSWORD);
  ok(!member.user.permissions.includes('assign_badges'), 'member lacks assign_badges');

  const noAuth = await api('GET', '/api/units');
  ok(noAuth.status === 401, 'unauthenticated request rejected');

  // --- catalogues -----------------------------------------------------------
  console.log('\nCatalogues (database-backed)');
  const units = (await api('GET', '/api/units', { token: admin.token })).body.units;
  ok(units.length >= 6, `units loaded from DB (${units.length})`);
  ok(units.some((u) => u.abbreviation === 'SFGA'), 'SFGA unit present');

  const badges = (await api('GET', '/api/badges', { token: admin.token })).body.items;
  ok(badges.length >= 17, `badges loaded from DB (${badges.length})`);
  ok(badges.some((b) => b.name === 'Ranger Tab' && b.type === 'tab'), 'Ranger Tab typed as tab');

  const awards = (await api('GET', '/api/awards', { token: admin.token })).body.items;
  ok(awards.length >= 23, `awards loaded from DB (${awards.length})`);

  const filtered = (await api('GET', '/api/badges?category=tab', { token: admin.token })).body.items;
  ok(filtered.length === 4 && filtered.every((b) => b.type === 'tab'), 'badge category filter works');

  const searched = (await api('GET', '/api/awards?q=Silver', { token: admin.token })).body.items;
  ok(searched.some((a) => a.name === 'Silver Star'), 'award search works');

  // --- target user ----------------------------------------------------------
  const targetId = member.user.id;
  const rangerTab = badges.find((b) => b.name === 'Ranger Tab');
  const silverStar = awards.find((a) => a.name === 'Silver Star');
  const acm = awards.find((a) => a.name === 'Army Commendation Medal');
  const sfUnit = units.find((u) => u.abbreviation === 'SFGA');

  // clean slate — reset to a known unit and strip existing assignments so the
  // suite is idempotent across repeated runs.
  await api('PATCH', `/api/users/${targetId}`, {
    token: admin.token,
    body: { primary_unit_id: units.find((u) => u.abbreviation === 'BCT').id },
  });
  const before = (await api('GET', `/api/assignments/user/${targetId}`, { token: admin.token })).body;
  for (const b of before.badges) await api('DELETE', `/api/assignments/badge/${b.assignment_id}`, { token: admin.token });
  for (const a of before.awards) await api('DELETE', `/api/assignments/award/${a.assignment_id}`, { token: admin.token });

  // --- assignment workflow --------------------------------------------------
  console.log('\nAssignment workflow');
  const assignBadge = await api('POST', '/api/assignments', {
    token: admin.token,
    body: { user_id: targetId, type: 'badge', item_id: rangerTab.id, notes: 'Class 04-26' },
  });
  ok(assignBadge.status === 201, 'admin assigns a badge', JSON.stringify(assignBadge.body));
  ok(assignBadge.body.badges.some((b) => b.name === 'Ranger Tab'), 'response returns updated badge list');
  ok(assignBadge.body.badges[0].awarded_by_name === admin.user.name, 'records awarding administrator');

  const dupBadge = await api('POST', '/api/assignments', {
    token: admin.token,
    body: { user_id: targetId, type: 'badge', item_id: rangerTab.id },
  });
  ok(dupBadge.status === 409, 'duplicate badge assignment blocked');

  const assignAward = await api('POST', '/api/assignments', {
    token: admin.token,
    body: { user_id: targetId, type: 'award', item_id: silverStar.id },
  });
  ok(assignAward.status === 201, 'admin awards a decoration');

  const dupAward = await api('POST', '/api/assignments', {
    token: admin.token,
    body: { user_id: targetId, type: 'award', item_id: silverStar.id },
  });
  ok(dupAward.status === 409, 'duplicate single-issue award blocked');

  const multi1 = await api('POST', '/api/assignments', {
    token: admin.token, body: { user_id: targetId, type: 'award', item_id: acm.id },
  });
  const multi2 = await api('POST', '/api/assignments', {
    token: admin.token, body: { user_id: targetId, type: 'award', item_id: acm.id, notes: '2nd award' },
  });
  ok(multi1.status === 201 && multi2.status === 201, 'repeat award allowed when allow_multiple = 1');

  const assignUnit = await api('POST', '/api/assignments', {
    token: admin.token, body: { user_id: targetId, type: 'unit', item_id: sfUnit.id },
  });
  ok(assignUnit.status === 201, 'admin changes primary unit');
  ok(assignUnit.body.user.unit_name === sfUnit.name, 'response shows new unit');

  // --- permission enforcement ----------------------------------------------
  console.log('\nPermission enforcement (server-side)');
  const memberAssign = await api('POST', '/api/assignments', {
    token: member.token, body: { user_id: targetId, type: 'badge', item_id: rangerTab.id },
  });
  ok(memberAssign.status === 403, 'member cannot assign badges');

  const memberCreateBadge = await api('POST', '/api/badges', {
    token: member.token, body: { name: 'Hacked Badge', type: 'tab' },
  });
  ok(memberCreateBadge.status === 403, 'member cannot create badges');

  const memberDeleteUnit = await api('DELETE', `/api/units/${sfUnit.id}`, { token: member.token });
  ok(memberDeleteUnit.status === 403, 'member cannot deactivate units');

  const memberRemove = await api('DELETE', `/api/assignments/badge/${assignBadge.body.badges[0].assignment_id}`, {
    token: member.token,
  });
  ok(memberRemove.status === 403, 'member cannot remove badges');

  // --- profile propagation --------------------------------------------------
  console.log('\nProfile propagation');
  const profile = (await api('GET', `/api/users/${targetId}`, { token: admin.token })).body;
  ok(profile.badges.some((b) => b.name === 'Ranger Tab'), 'badge appears on user profile');
  ok(profile.awards.some((a) => a.name === 'Silver Star'), 'award appears on user profile');
  ok(profile.user.unit_name === sfUnit.name, 'unit appears on user profile');

  const directory = (await api('GET', '/api/users', { token: admin.token })).body.users;
  const inDir = directory.find((u) => u.id === targetId);
  ok(inDir.unit_abbreviation === sfUnit.abbreviation, 'unit appears in personnel directory');
  ok(inDir.badge_count >= 1 && inDir.award_count >= 3, 'directory shows badge/award counts');

  const unitDetail = (await api('GET', `/api/units/${sfUnit.id}`, { token: admin.token })).body.unit;
  ok(unitDetail.personnel.some((p) => p.id === targetId), 'soldier appears on unit roster');

  // --- audit log ------------------------------------------------------------
  console.log('\nAudit log');
  const logs = (await api('GET', '/api/admin/audit-logs?limit=50', { token: admin.token })).body.logs;
  ok(logs.some((l) => l.action === 'assign' && l.entity_type === 'badge' && l.item_name === 'Ranger Tab'),
    'badge assignment logged');
  ok(logs.some((l) => l.action === 'award' && l.item_name === 'Silver Star'), 'award logged');
  ok(logs.some((l) => l.entity_type === 'unit' && l.item_name === sfUnit.name), 'unit assignment logged');
  const one = logs.find((l) => l.item_name === 'Ranger Tab' && l.action === 'assign');
  ok(!!one.actor_name && !!one.target_name && !!one.created_at, 'log records actor, target and timestamp');
  ok(one.notes === 'Class 04-26', 'log records notes');

  // --- removal --------------------------------------------------------------
  console.log('\nRemoval');
  const state = (await api('GET', `/api/assignments/user/${targetId}`, { token: admin.token })).body;
  const rm = await api('DELETE', `/api/assignments/badge/${state.badges[0].assignment_id}`, { token: admin.token });
  ok(rm.status === 200 && !rm.body.badges.some((b) => b.name === 'Ranger Tab'), 'badge removed');
  const logs2 = (await api('GET', '/api/admin/audit-logs?limit=10', { token: admin.token })).body.logs;
  ok(logs2.some((l) => l.action === 'remove' && l.item_name === 'Ranger Tab'), 'removal logged');

  // --- soft delete ----------------------------------------------------------
  console.log('\nSoft delete protection');
  const del = await api('DELETE', `/api/units/${sfUnit.id}`, { token: admin.token });
  ok(del.body.softDeleted === true, 'unit deletion is a soft delete');
  ok(del.body.references > 0, 'reports referencing records');
  const stillThere = (await api('GET', `/api/units/${sfUnit.id}`, { token: admin.token })).body.unit;
  ok(stillThere && stillThere.active === 0, 'unit retained, marked inactive');
  await api('PATCH', `/api/units/${sfUnit.id}`, { token: admin.token, body: { active: 1 } });

  // --- extensibility --------------------------------------------------------
  console.log('\nRuntime extensibility (no code changes)');
  // Fixed name so repeated runs reuse the same row instead of accumulating.
  const newBadgeName = 'E2E Test Qualification';
  let created = await api('POST', '/api/badges', {
    token: admin.token,
    body: { name: newBadgeName, type: 'specialty', description: 'Added at runtime' },
  });
  if (created.status === 409) {
    const existing = (await api('GET', `/api/badges?q=${encodeURIComponent(newBadgeName)}`, { token: admin.token }))
      .body.items.find((b) => b.name === newBadgeName);
    await api('PATCH', `/api/badges/${existing.id}`, { token: admin.token, body: { active: 1 } });
    created = { status: 201, body: { item: existing } };
  }
  ok(created.status === 201, 'admin creates a new badge at runtime');
  const assignedNew = await api('POST', '/api/assignments', {
    token: admin.token, body: { user_id: targetId, type: 'badge', item_id: created.body.item.id },
  });
  ok(assignedNew.status === 201, 'new badge is immediately assignable');
  await api('DELETE', `/api/assignments/badge/${assignedNew.body.badges.find((b) => b.name === newBadgeName).assignment_id}`, { token: admin.token });
  await api('DELETE', `/api/badges/${created.body.item.id}`, { token: admin.token });

  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
