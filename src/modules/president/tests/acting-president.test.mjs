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
const searchResult = {
  student_id: 43,
  university_id: 'STU-43',
  name: 'Bob Li',
  department: 'Computer Science',
  year: 2,
};

function makeHarness(options = {}) {
  const calls = { get: [], assign: [], revoke: [], search: [], modals: [], toasts: [] };
  let acting = options.acting ?? null;
  const getActingPresident = options.getActingPresident ?? (async (orgId) => {
    calls.get.push(orgId);
    return { org_id: orgId, acting_president: acting };
  });
  const assignActingPresident = options.assignActingPresident ?? (async (orgId, studentId) => {
    calls.assign.push([orgId, studentId]);
    acting = {
      student_id: studentId,
      university_id: searchResult.university_id,
      name: searchResult.name,
      assigned_by_user_id: 'user-1',
      assigned_at: '2026-12-16T10:00:00Z',
    };
    return { org_id: orgId, acting_president: acting };
  });
  const revokeActingPresident = options.revokeActingPresident ?? (async (orgId) => {
    calls.revoke.push(orgId);
    acting = null;
    return { org_id: orgId, acting_president: null };
  });
  const searchStudents = options.searchStudents ?? (async (query, limit) => {
    calls.search.push([query, limit]);
    return [searchResult];
  });

  const h = pageHarness(PAGE, {
    '@/app/data/api/president.api': {
      getActingPresident,
      assignActingPresident,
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
      reLaunch() {},
      stopPullDownRefresh() {},
      setClipboardData() {},
    },
  });
  return { ...h, calls, get acting() { return acting; } };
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
  assert.match(html, /Loading acting president/);

  pending.resolve({ org_id: 2, acting_president: null });
  await flush();
  html = await h.html();
  assert.match(html, /No acting president assigned/);

  fail = true;
  h.state.loadActingPresident();
  await flush();
  html = await h.html();
  assert.match(html, /Couldn’t load acting president/);
  assert.match(html, /Retry/);
});

test('sheet shows the current acting president with name, university ID, assigned time, and replace/revoke actions', async () => {
  const h = makeHarness({ acting: currentActing });
  await boot(h);
  await openSheet(h);

  const html = await h.html();
  assert.match(html, /Alice Zhang/);
  assert.match(html, /STU-42/);
  assert.match(html, /Assigned/);
  assert.match(html, /Replace acting president/);
  assert.match(html, /Revoke/);
});

test('acting presidents can view the current acting president but get no modify controls', async () => {
  const h = makeHarness({ role: actingPresidentRole, acting: currentActing });
  await boot(h);
  await openSheet(h);

  const html = await h.html();
  assert.match(html, /Alice Zhang/);
  assert.match(html, /STU-42/);
  assert.match(html, /Only the organization’s real president can change the acting president/);
  assert.doesNotMatch(html, /Assign acting president/);
  assert.doesNotMatch(html, /Replace acting president/);
  assert.doesNotMatch(html, /Revoke acting president|>Revoke/);

  h.state.openActingAssignPanel();
  await flush();
  assert.equal(h.state.actingAssignOpen.value, false);

  h.state.selectActingStudent(searchResult);
  await flush();
  assert.equal(h.state.actingSelectedStudent.value, null);
  await h.state.assignActingPresident();
  await flush();
  assert.equal(h.calls.assign.length, 0);

  h.state.confirmRevokeActingPresident();
  await flush();
  assert.equal(h.calls.modals.length, 0);
  assert.equal(h.calls.revoke.length, 0);
});

test('real president can search, select, and assign an acting president', async () => {
  const h = makeHarness();
  await boot(h);
  await openSheet(h);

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
  assert.deepEqual(h.calls.assign, [[2, 43]]);
  assert.equal(h.state.actingPresident.value.name, 'Bob Li');
  assert.match(h.state.actingFeedback.value.message, /Bob Li is now acting president/);
  assert.equal(h.state.actingAssignOpen.value, false);
  html = await h.html();
  assert.match(html, /Bob Li/);
  assert.match(html, /Replace acting president/);
});

test('replacing an existing acting president explains the replacement before confirming', async () => {
  const h = makeHarness({ acting: currentActing });
  await boot(h);
  await openSheet(h);

  h.state.openActingAssignPanel();
  await flush();
  let html = await h.html();
  assert.match(html, /This will replace Alice Zhang as acting president/);

  await runSearch(h, 'Bob');
  h.state.selectActingStudent(searchResult);
  await flush();
  html = await h.html();
  assert.match(html, /Confirm replacement/);

  await h.state.assignActingPresident();
  assert.deepEqual(h.calls.assign, [[2, 43]]);
  assert.equal(h.state.actingPresident.value.student_id, 43);
  assert.match(h.state.actingFeedback.value.message, /Bob Li is now acting president/);
});

test('assignment errors are shown gracefully and keep the search/selection open', async () => {
  for (const [statusCode, message, expected] of [
    [404, 'Student not found', /not found/i],
    [400, 'target is the org real president', /real president/i],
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
    assert.equal(h.state.actingPresident.value, null);
  }
});

test('revoke requires confirmation, supports loading, and clears the acting president on success', async () => {
  const pending = deferred();
  const h = makeHarness({
    acting: currentActing,
    revokeActingPresident: async (orgId) => {
      h.calls.revoke.push(orgId);
      return pending.promise;
    },
  });
  await boot(h);
  await openSheet(h);

  h.state.confirmRevokeActingPresident();
  assert.equal(h.calls.modals.length, 1);
  assert.match(h.calls.modals[0].title, /Revoke/);
  assert.match(h.calls.modals[0].content, /Alice Zhang/);

  await h.calls.modals[0].success({ confirm: false, cancel: true });
  await flush();
  assert.equal(h.calls.revoke.length, 0);
  assert.equal(h.state.actingPresident.value.name, 'Alice Zhang');

  h.state.confirmRevokeActingPresident();
  assert.equal(h.calls.modals.length, 2);
  const confirmation = h.calls.modals[1].success({ confirm: true, cancel: false });
  await flush();
  assert.equal(h.state.actingRevoking.value, true);
  let html = await h.html();
  assert.match(html, /Alice Zhang/);

  pending.resolve({ org_id: 2, acting_president: null });
  await confirmation;
  await flush();
  assert.equal(h.state.actingRevoking.value, false);
  assert.equal(h.state.actingPresident.value, null);
  assert.match(h.state.actingFeedback.value.message, /revoked/i);
  html = await h.html();
  assert.match(html, /No acting president assigned/);
  assert.match(html, /Assign acting president/);
});

test('revoke errors leave the current acting president in place and show an error', async () => {
  const h = makeHarness({
    acting: currentActing,
    revokeActingPresident: async () => { throw { statusCode: 500, message: 'Server error' }; },
  });
  await boot(h);
  await openSheet(h);
  h.state.confirmRevokeActingPresident();
  await h.calls.modals[0].success({ confirm: true, cancel: false });
  await flush();

  assert.equal(h.state.actingPresident.value.name, 'Alice Zhang');
  assert.equal(h.state.actingRevoking.value, false);
  assert.equal(h.state.actingFeedback.value.type, 'error');
  assert.match(h.state.actingFeedback.value.message, /Server error|Could not revoke/i);
});

test('acting president role is labelled on the president dashboard', async () => {
  const h = makeHarness({ role: actingPresidentRole });
  await boot(h);
  const html = await h.html();
  assert.match(html, /Acting President dashboard/);
});
