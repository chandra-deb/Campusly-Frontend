import test from 'node:test';
import assert from 'node:assert/strict';
import { deferred, flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

const PAGE = 'src/modules/president/pages/org-team.vue';
const shortcut = {
  rememberPresidentShortcut() {},
  removePresidentShortcut() {},
  hasPresidentShortcut: () => true,
};

const realPresidentRole = {
  org_id: 2,
  org_name: 'Student Union',
  role: 'PRESIDENT',
  is_active: true,
  is_acting: false,
  powers: ['activity.read_internal', 'activity.create', 'attendance.manage', 'volunteer.manage', 'registration.read', 'registration.review', 'activity.edit', 'activity.publish', 'attendance.read_stats', 'group_assistant.manage', 'personal_assistant.use'],
  can_manage_members: true,
};
const actingPresidentRole = { ...realPresidentRole, is_acting: true, can_manage_members: false };

const currentActing = {
  student_id: 42,
  university_id: 'STU-42',
  name: 'Alice Zhang',
  assigned_by_user_id: 'user-9',
  assigned_at: '2026-12-16T08:30:00Z',
};
const secondActing = {
  student_id: 44,
  university_id: 'STU-44',
  name: 'Carol Wu',
  assigned_by_user_id: 'user-9',
  assigned_at: '2026-12-16T09:00:00Z',
};
const searchResult = {
  student_id: 43,
  university_id: 'STU-43',
  name: 'Bob Li',
  department: 'Computer Science',
  year: 2,
};

const CATALOG = {
  powers: [
    { id: 'activity.read_internal', category: 'activities', label: 'View internal activities', description: '', implies: [], risk_level: 'low' },
    { id: 'activity.create', category: 'activities', label: 'Create draft activities', description: '', implies: ['activity.read_internal'], risk_level: 'medium' },
    { id: 'activity.edit', category: 'activities', label: 'Edit activities & sessions', description: '', implies: ['activity.read_internal'], risk_level: 'medium' },
    { id: 'activity.publish', category: 'activities', label: 'Publish activities', description: '', implies: ['activity.read_internal'], risk_level: 'high' },
    { id: 'attendance.read_stats', category: 'attendance', label: 'View attendance stats', description: '', implies: ['activity.read_internal'], risk_level: 'low' },
    { id: 'attendance.manage', category: 'attendance', label: 'Manage attendance windows', description: '', implies: ['attendance.read_stats', 'activity.read_internal'], risk_level: 'medium' },
    { id: 'volunteer.manage', category: 'volunteers', label: 'Manage session volunteers', description: '', implies: ['attendance.read_stats', 'activity.read_internal'], risk_level: 'medium' },
    { id: 'registration.read', category: 'registrations', label: 'View applications & roster', description: '', implies: ['activity.read_internal'], risk_level: 'low' },
    { id: 'registration.review', category: 'registrations', label: 'Review applications', description: '', implies: ['registration.read', 'activity.read_internal'], risk_level: 'high' },
    { id: 'group_assistant.manage', category: 'group_assistant', label: 'Manage group assistant', description: '', implies: ['activity.read_internal'], risk_level: 'medium' },
  ],
  presets: [
    { id: 'event_ops', label: 'Event Ops', description: 'Run live check-in windows', direct_powers: ['attendance.manage', 'registration.read', 'volunteer.manage'], effective_powers: ['activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'registration.read', 'volunteer.manage'] },
    { id: 'applications_reviewer', label: 'Applications Reviewer', description: 'Review applications', direct_powers: ['registration.review'], effective_powers: ['activity.read_internal', 'registration.read', 'registration.review'] },
    { id: 'activity_drafter', label: 'Activity Drafter', description: 'Draft and edit', direct_powers: ['activity.create', 'activity.edit'], effective_powers: ['activity.create', 'activity.edit', 'activity.read_internal'] },
    { id: 'event_manager', label: 'Event Manager', description: 'Full operational management', direct_powers: ['activity.create', 'activity.edit', 'activity.publish', 'attendance.manage', 'volunteer.manage', 'registration.review', 'group_assistant.manage'], effective_powers: ['activity.create', 'activity.edit', 'activity.publish', 'activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'group_assistant.manage', 'registration.read', 'registration.review', 'volunteer.manage'] },
  ],
};

function makeHarness(options = {}) {
  const calls = { get: [], assign: [], remove: [], revokeAll: [], search: [], modals: [], toasts: [], reLaunch: [], addMember: [], updateMember: [], replacePowers: [], removeMember: [] };
  let actingPresidents = [...(options.actingPresidents ?? (options.acting ? [options.acting] : []))];
  const members = [...(options.members ?? [])];
  const canManage = options.canManage ?? options.role?.can_manage_members !== false;
  const listResponse = (orgId) => ({
    org_id: orgId,
    acting_presidents: actingPresidents.map((item) => ({ ...item })),
  });
  const getActingPresident = options.getActingPresident ?? (async (orgId) => {
    calls.get.push(orgId);
    return listResponse(orgId);
  });
  const assignActingPresident = options.assignActingPresident ?? (async (orgId, studentId) => {
    calls.assign.push([orgId, studentId]);
    const existing = actingPresidents.find((item) => item.student_id === studentId);
    if (!existing) {
      const source = studentId === currentActing.student_id
        ? currentActing
        : studentId === secondActing.student_id
          ? secondActing
          : searchResult;
      actingPresidents = [...actingPresidents, {
        student_id: studentId,
        university_id: source.university_id,
        name: source.name,
        assigned_by_user_id: 'user-1',
        assigned_at: '2026-12-16T10:00:00Z',
      }];
    }
    return listResponse(orgId);
  });
  const unassignActingPresident = options.unassignActingPresident ?? (async (orgId, studentId) => {
    calls.remove.push([orgId, studentId]);
    actingPresidents = actingPresidents.filter((item) => item.student_id !== studentId);
    return listResponse(orgId);
  });
  const revokeActingPresident = options.revokeActingPresident ?? (async (orgId) => {
    calls.revokeAll.push(orgId);
    actingPresidents = [];
    return { org_id: orgId, acting_presidents: [] };
  });
  const searchStudents = options.searchStudents ?? (async (query, limit) => {
    calls.search.push([query, limit]);
    return [searchResult];
  });

  const orgTeamApi = {
    getPowerCatalog: async () => CATALOG,
    getOrgMembers: async (orgId) => ({
      org_id: orgId,
      can_manage_members: canManage,
      president: { student_id: 10, university_id: 'STU-10', name: 'Lin Wei', display_title: null, assigned_at: '2026-09-01T00:00:00Z' },
      acting_presidents: actingPresidents.map((item) => ({ ...item })),
      members: members.map((item) => ({ ...item })),
    }),
    getOrgPowerAudit: async (orgId) => ({ org_id: orgId, entries: [] }),
    addOrgMember: async (orgId, body) => { calls.addMember.push([orgId, body]); return { ...body }; },
    updateOrgMember: async (orgId, sid, body) => { calls.updateMember.push([orgId, sid, body]); return { student_id: sid, ...body }; },
    replaceOrgMemberPowers: async (orgId, sid, body) => { calls.replacePowers.push([orgId, sid, body]); return { student_id: sid }; },
    removeOrgMember: async (orgId, sid) => { calls.removeMember.push([orgId, sid]); },
  };

  const h = pageHarness(PAGE, {
    '@/app/data/api/org-team.api': orgTeamApi,
    '@/modules/chat/data/chat.config': { CHAT_DATA_SOURCE: 'api' },
    '@/app/data/api/president.api': {
      getActingPresident,
      assignActingPresident,
      unassignActingPresident,
      revokeActingPresident,
      searchStudents,
    },
    '@/app/data/api/auth.api': {
      meRequest: async () => ({
        id: 'user-1',
        organization_roles: [options.role ?? realPresidentRole],
      }),
    },
    '@/app/core/services/president-shortcut.service': shortcut,
    uni: {
      showToast: (opts) => calls.toasts.push(opts.title),
      showModal: (opts) => calls.modals.push(opts),
      navigateTo() {},
      navigateBack() {},
      reLaunch: () => calls.reLaunch.push(true),
      stopPullDownRefresh() {},
      setClipboardData() {},
    },
  });
  return { ...h, calls, get actingPresidents() { return actingPresidents.map((item) => ({ ...item })); } };
}

async function boot(h) {
  await h.fire('onLoad', {});
  await flush();
}

async function openActingTab(h) {
  h.state.selectTab('acting');
  await flush();
}

async function openAssignPanel(h) {
  h.state.openActingAssignPanel();
  await flush();
}

async function runSearch(h, query) {
  h.state.actingQuery.value = query;
  await flush();
  h.state.searchActingStudentsNow();
  await flush();
}

test('acting-presidents tab is available and loads lazily', async () => {
  const h = makeHarness();
  await boot(h);

  let html = await h.html();
  assert.match(html, /Org Team/);
  assert.match(html, /Acting Presidents/);
  assert.equal(h.calls.get.length, 0);

  await openActingTab(h);
  assert.deepEqual(h.calls.get, [2]);
  html = await h.html();
  assert.match(html, /No acting president assigned/);
  assert.match(html, /Assign acting president/);
});

test('sheet shows loading and load errors with retry', async () => {
  const pending = deferred();
  let fail = false;
  const h = makeHarness({
    getActingPresident: async (orgId) => {
      if (fail) throw { statusCode: 500, message: 'Server unavailable' };
      return pending.promise;
    },
  });
  await boot(h);
  h.state.selectTab('acting');
  await flush();
  let html = await h.html();
  assert.match(html, /Loading acting presidents/);

  pending.resolve({ org_id: 2, acting_presidents: [] });
  await flush();
  html = await h.html();
  assert.match(html, /No acting president assigned/);

  fail = true;
  h.state.loadActingPresident();
  await flush();
  html = await h.html();
  assert.match(html, /Server unavailable/);
  assert.match(html, /Retry/);
});

test('acting presidents list shows name, university ID, assigned time, and individual remove actions', async () => {
  const h = makeHarness({ actingPresidents: [currentActing, secondActing] });
  await boot(h);
  await openActingTab(h);

  const html = await h.html();
  assert.match(html, /Alice Zhang/);
  assert.match(html, /STU-42/);
  assert.match(html, /Carol Wu/);
  assert.match(html, /STU-44/);
  assert.match(html, /Assigned/);
  assert.match(html, /Assign acting president/);
  assert.match(html, /Remove all/);
  const removeButtons = html.match(/>Remove<\/button>/g) ?? [];
  assert.equal(removeButtons.length, 2);
});

test('acting presidents can view the list but get no modify controls', async () => {
  const h = makeHarness({ role: actingPresidentRole, actingPresidents: [currentActing, secondActing] });
  await boot(h);
  let html = await h.html();
  assert.match(html, /Only the organization President can add, remove, or change member permissions/);
  await openActingTab(h);

  html = await h.html();
  assert.match(html, /Alice Zhang/);
  assert.match(html, /Carol Wu/);
  assert.match(html, /Only the organization’s real president can change the acting president/);
  assert.doesNotMatch(html, /Assign acting president/);
  assert.doesNotMatch(html, /Remove all/);
  assert.doesNotMatch(html, /Remove<\/button>/);
});

test('real president can search, select, and add another acting president without replacing existing ones', async () => {
  const h = makeHarness({ actingPresidents: [currentActing] });
  await boot(h);
  await openActingTab(h);
  await openAssignPanel(h);

  h.state.openActingAssignPanel();
  await flush();
  let html = await h.html();
  assert.match(html, /Enter at least 2 characters/);

  await runSearch(h, 'Bob');
  assert.equal(h.calls.search.length, 1);
  assert.equal(h.calls.search[0][0], 'Bob');
  html = await h.html();
  assert.match(html, /Bob Li/);
  assert.match(html, /STU-43/);

  h.state.selectActingStudent(searchResult);
  await flush();
  html = await h.html();
  assert.match(html, /Confirm assignment/);

  await h.state.assignActingPresident();
  await flush();
  assert.deepEqual(h.calls.assign, [[2, 43]]);
  assert.deepEqual(h.state.actingPresidents.value.map((item) => item.student_id), [42, 43]);
  assert.match(h.state.actingFeedback.value.message, /Bob Li is now acting president/);
  assert.equal(h.state.actingAssignOpen.value, false);
  assert.equal(h.state.actingQuery.value, '');
  assert.equal(h.state.actingSelectedStudent.value, null);
  assert.equal(h.state.actingSearchResults.value.length, 0);
  assert.equal(h.state.actingHasSearched.value, false);
  html = await h.html();
  assert.match(html, /Alice Zhang/);
  assert.match(html, /Bob Li/);
  assert.match(html, /Assign acting president/);
});

test('selecting a student who is already an acting president shows an explanatory note', async () => {
  const h = makeHarness({
    actingPresidents: [currentActing],
    searchStudents: async () => [{
      student_id: currentActing.student_id,
      university_id: currentActing.university_id,
      name: currentActing.name,
    }],
  });
  await boot(h);
  await openActingTab(h);
  await openAssignPanel(h);
  await runSearch(h, 'Alice');
  h.state.selectActingStudent({
    student_id: currentActing.student_id,
    university_id: currentActing.university_id,
    name: currentActing.name,
  });
  await flush();

  assert.equal(h.state.actingSelectedAlreadyActing.value, true);
  const html = await h.html();
  assert.match(html, /This student is already an acting president/);
});

test('assignment errors are shown gracefully and keep the search/selection open', async () => {
  for (const [statusCode, message, expected] of [
    [404, 'Student not found', /not found/i],
    [400, 'target is the org real president', /real president/i],
    [403, 'Forbidden', /real president/i],
  ]) {
    const h = makeHarness({
      assignActingPresident: async () => { throw { statusCode, message }; },
    });
    await boot(h);
    await openActingTab(h);
    await openAssignPanel(h);
    await runSearch(h, 'Bob');
    h.state.selectActingStudent(searchResult);
    await flush();
    await h.state.assignActingPresident();
    await flush();
    assert.equal(h.state.actingFeedback.value.type, 'error');
    assert.match(h.state.actingFeedback.value.message, expected);
    assert.equal(h.state.actingAssignOpen.value, true);
    assert.equal(h.state.actingAssigning.value, false);
    assert.deepEqual(h.state.actingPresidents.value, []);
  }
});

test('individual remove requires confirmation, targets that student, supports loading, and updates the list', async () => {
  const pending = deferred();
  const h = makeHarness({
    actingPresidents: [currentActing, secondActing],
    unassignActingPresident: async (orgId, studentId) => {
      h.calls.remove.push([orgId, studentId]);
      return pending.promise;
    },
  });
  await boot(h);
  await openActingTab(h);

  h.state.confirmRemoveActingPresident(secondActing);
  assert.equal(h.calls.modals.length, 1);
  assert.match(h.calls.modals[0].title, /Remove/);
  assert.match(h.calls.modals[0].content, /Carol Wu/);

  await h.calls.modals[0].success({ confirm: false, cancel: true });
  await flush();
  assert.equal(h.calls.remove.length, 0);
  assert.equal(h.state.actingPresidents.value.length, 2);

  h.state.confirmRemoveActingPresident(secondActing);
  assert.equal(h.calls.modals.length, 2);
  const confirmation = h.calls.modals[1].success({ confirm: true, cancel: false });
  await flush();
  assert.equal(h.state.actingRevokingStudentId.value, secondActing.student_id);
  let html = await h.html();
  assert.match(html, /Alice Zhang/);
  assert.match(html, /Carol Wu/);

  pending.resolve({ org_id: 2, acting_presidents: [currentActing] });
  await confirmation;
  await flush();
  assert.deepEqual(h.calls.remove, [[2, secondActing.student_id]]);
  assert.equal(h.state.actingRevokingStudentId.value, null);
  assert.deepEqual(h.state.actingPresidents.value.map((item) => item.student_id), [currentActing.student_id]);
  assert.match(h.state.actingFeedback.value.message, /Carol Wu.*removed/i);
  html = await h.html();
  assert.match(html, /Alice Zhang/);
  assert.doesNotMatch(html, /<text class="member-name">Carol Wu<\/text>/);
});

test('individual remove errors leave the list intact and show an error', async () => {
  for (const [statusCode, message, expected] of [
    [500, 'Server error', /Server error|Could not remove/i],
    [403, 'Forbidden', /real president/i],
  ]) {
    const h = makeHarness({
      actingPresidents: [currentActing, secondActing],
      unassignActingPresident: async () => { throw { statusCode, message }; },
    });
    await boot(h);
    await openActingTab(h);
    h.state.confirmRemoveActingPresident(currentActing);
    await h.calls.modals[0].success({ confirm: true, cancel: false });
    await flush();

    assert.deepEqual(h.state.actingPresidents.value.map((item) => item.student_id), [currentActing.student_id, secondActing.student_id]);
    assert.equal(h.state.actingRevokingStudentId.value, null);
    assert.equal(h.state.actingFeedback.value.type, 'error');
    assert.match(h.state.actingFeedback.value.message, expected);
  }
});

test('remove all requires confirmation, supports loading, and clears the list on success', async () => {
  const pending = deferred();
  const h = makeHarness({
    actingPresidents: [currentActing, secondActing],
    revokeActingPresident: async (orgId) => {
      h.calls.revokeAll.push(orgId);
      return pending.promise;
    },
  });
  await boot(h);
  await openActingTab(h);

  h.state.confirmRemoveAllActingPresidents();
  assert.equal(h.calls.modals.length, 1);
  assert.match(h.calls.modals[0].title, /Remove all/);
  assert.match(h.calls.modals[0].content, /2 acting presidents/);

  await h.calls.modals[0].success({ confirm: false, cancel: true });
  await flush();
  assert.equal(h.calls.revokeAll.length, 0);
  assert.equal(h.state.actingPresidents.value.length, 2);

  h.state.confirmRemoveAllActingPresidents();
  const confirmation = h.calls.modals[1].success({ confirm: true, cancel: false });
  await flush();
  assert.equal(h.state.actingRevokingAll.value, true);
  assert.match(await h.html(), /Alice Zhang/);

  pending.resolve({ org_id: 2, acting_presidents: [] });
  await confirmation;
  await flush();
  assert.deepEqual(h.calls.revokeAll, [2]);
  assert.equal(h.state.actingRevokingAll.value, false);
  assert.deepEqual(h.state.actingPresidents.value, []);
  assert.match(h.state.actingFeedback.value.message, /removed/i);
  const html = await h.html();
  assert.match(html, /No acting president assigned/);
  assert.match(html, /Assign acting president/);
});
