import test from 'node:test';
import assert from 'node:assert/strict';
import { deferred, flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

const PAGE = 'src/modules/president/pages/president-activity-list.vue';
const shortcut = {
  rememberPresidentShortcut() {},
  removePresidentShortcut() {},
  hasPresidentShortcut: () => true,
};
const volunteerComponent = {
  default: { props: ['sessionId'], setup: () => () => null },
};

const realPresidentRole = {
  org_id: 2,
  org_name: 'Student Union',
  role: 'PRESIDENT',
  is_active: true,
  is_acting: false,
};
const actingPresidentRole = { ...realPresidentRole, is_acting: true };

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

function makeHarness(options = {}) {
  const calls = { get: [], assign: [], remove: [], revokeAll: [], search: [], modals: [], toasts: [], reLaunch: [] };
  let actingPresidents = [...(options.actingPresidents ?? (options.acting ? [options.acting] : []))];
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

  const h = pageHarness(PAGE, {
    '@/app/data/api/president.api': {
      getActingPresident,
      assignActingPresident,
      unassignActingPresident,
      revokeActingPresident,
      searchStudents,
      getActivityDetailForPresident: async () => null,
      getSessionWindows: async () => [],
    },
    '@/app/data/api/activities.api': { getActivities: async () => [] },
    '@/app/data/api/auth.api': {
      meRequest: async () => ({
        id: 'user-1',
        organization_roles: [options.role ?? realPresidentRole],
      }),
    },
    '@/app/core/services/president-shortcut.service': shortcut,
    '../components/president-volunteer-manager.vue': volunteerComponent,
    uni: {
      showToast: (opts) => calls.toasts.push(opts.title),
      showModal: (opts) => calls.modals.push(opts),
      navigateTo() {},
      redirectTo() {},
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

async function openSheet(h) {
  h.state.openActingPresidentSheet();
  await flush();
}

async function runSearch(h, query) {
  h.state.actingQuery.value = query;
  await flush();
  h.state.searchActingStudentsNow();
  await flush();
}

test('acting-president management is a compact trigger that loads lazily', async () => {
  const h = makeHarness();
  await boot(h);

  let html = await h.html();
  assert.match(html, /Acting president/);
  assert.doesNotMatch(html, /No acting president assigned/);
  assert.equal(h.calls.get.length, 0);

  await openSheet(h);
  assert.deepEqual(h.calls.get, [2]);
  html = await h.html();
  assert.match(html, /No acting president assigned/);
  assert.match(html, /Assign acting president/);
  assert.match(html, /class="stub-popup"[^>]*data-z-index="900"/);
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
  await openSheet(h);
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
  assert.match(html, /Couldn’t load acting presidents/);
  assert.match(html, /Retry/);
});

test('sheet lists all acting presidents with name, university ID, assigned time, and individual remove actions', async () => {
  const h = makeHarness({ actingPresidents: [currentActing, secondActing] });
  await boot(h);
  await openSheet(h);

  const html = await h.html();
  assert.match(html, /Alice Zhang/);
  assert.match(html, /STU-42/);
  assert.match(html, /Carol Wu/);
  assert.match(html, /STU-44/);
  assert.match(html, /Assigned/);
  assert.match(html, /Assign acting president/);
  assert.match(html, /Remove all/);
  const removeButtons = html.match(/Remove<\/button>/g) ?? [];
  assert.equal(removeButtons.length, 2);
  assert.doesNotMatch(html, /Replace acting president/);
});

test('acting presidents can view the list but get no modify controls', async () => {
  const h = makeHarness({ role: actingPresidentRole, actingPresidents: [currentActing, secondActing] });
  await boot(h);
  await openSheet(h);

  const html = await h.html();
  assert.match(html, /Alice Zhang/);
  assert.match(html, /Carol Wu/);
  assert.match(html, /Only the organization’s real president can change the acting president/);
  assert.doesNotMatch(html, /Assign acting president/);
  assert.doesNotMatch(html, /Remove all/);
  assert.doesNotMatch(html, /Remove<\/button>/);

  h.state.openActingAssignPanel();
  await flush();
  assert.equal(h.state.actingAssignOpen.value, false);

  h.state.selectActingStudent(searchResult);
  await flush();
  assert.equal(h.state.actingSelectedStudent.value, null);
  await h.state.assignActingPresident();
  await flush();
  assert.equal(h.calls.assign.length, 0);

  h.state.confirmRemoveActingPresident(currentActing);
  await flush();
  assert.equal(h.calls.modals.length, 0);
  assert.equal(h.calls.remove.length, 0);

  h.state.confirmRemoveAllActingPresidents();
  await flush();
  assert.equal(h.calls.modals.length, 0);
  assert.equal(h.calls.revokeAll.length, 0);
});

test('real president can search, select, and add another acting president without replacing existing ones', async () => {
  const h = makeHarness({ actingPresidents: [currentActing] });
  await boot(h);
  await openSheet(h);

  h.state.openActingAssignPanel();
  await flush();
  let html = await h.html();
  assert.match(html, /Enter at least 2 characters/);
  assert.doesNotMatch(html, /will replace/i);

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
  assert.doesNotMatch(html, /Replace acting president/);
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
  await openSheet(h);
  h.state.openActingAssignPanel();
  await flush();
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
    await openSheet(h);
    h.state.openActingAssignPanel();
    await flush();
    await runSearch(h, 'Bob');
    h.state.selectActingStudent(searchResult);
    await flush();
    await h.state.assignActingPresident();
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
  await openSheet(h);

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
  assert.doesNotMatch(html, /<text class="acting-name">Carol Wu<\/text>/);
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
    await openSheet(h);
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
  await openSheet(h);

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

test('acting president role is labelled on the president dashboard', async () => {
  const h = makeHarness({ role: actingPresidentRole });
  await boot(h);
  const html = await h.html();
  assert.match(html, /Acting President dashboard/);
});
