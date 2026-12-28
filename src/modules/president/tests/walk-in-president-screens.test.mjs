import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

const presidentOrg = {
  meRequest: async () => ({
    organization_roles: [{ org_id: 2, org_name: 'Student Union', role: 'PRESIDENT', is_active: true }],
  }),
};
const shortcut = {
  rememberPresidentShortcut() {},
  removePresidentShortcut() {},
};
const volunteerComponent = {
  default: { props: ['sessionId'], setup: () => () => null },
};
const uni = {
  showToast() {},
  navigateTo() {},
  redirectTo() {},
  reLaunch() {},
};

function makeHarness(pagePath, overrides = {}) {
  return pageHarness(pagePath, {
    '@/app/data/api/president.api': {
      getActivityDetailForPresident: async () => null,
      getSessionWindows: async () => [],
      getSessionAttendanceStats: async () => null,
      searchStudents: async () => [],
      ...overrides.presidentApi,
    },
    '@/app/data/api/activities.api': { getActivities: async () => [] },
    '@/app/data/api/auth.api': presidentOrg,
    '@/app/core/services/president-shortcut.service': shortcut,
    '../components/president-volunteer-manager.vue': volunteerComponent,
    '../components/activity-registration-settings.vue': { default: { props: ['activity', 'canEdit'], setup: () => () => null } },
    uni,
  });
}

test('president activity list marks walk-in activities', async () => {
  const h = makeHarness('src/modules/president/pages/president-activity-list.vue');
  await h.fire('load', {});
  await flush();
  h.state.activities.value = [{
    id: 1,
    org_id: 2,
    title: 'Saturday match',
    type: 'GENERAL',
    entry_mode: 'WALK_IN',
    status: 'PUBLISHED',
    current_participants: 0,
    has_waitlist: false,
  }];
  h.state.activitiesLoaded.value = true;
  const html = await h.html();
  assert.match(html, /Walk-in/);
});

test('president detail hides the registration window rule for walk-in activities', async () => {
  const h = makeHarness('src/modules/president/pages/president-activity-detail.vue', {
    presidentApi: {
      getActivityDetailForPresident: async () => ({
        id: 1,
        title: 'Saturday match',
        status: 'PUBLISHED',
        entry_mode: 'WALK_IN',
        registration_open: null,
        registration_close: null,
        sessions: [],
      }),
    },
  });
  await h.fire('load', { activityId: 1 });
  await flush();
  h.state.activity.value = {
    id: 1,
    title: 'Saturday match',
    status: 'PUBLISHED',
    entry_mode: 'WALK_IN',
    registration_open: null,
    registration_close: null,
    sessions: [],
  };
  h.state.isInitialLoading.value = false;
  const html = await h.html();
  assert.match(html, /Walk-in/);
  assert.doesNotMatch(html, /Registration window/);

  h.state.sessionDate.value = '2026-12-01';
  h.state.startTime.value = '09:00';
  h.state.endTime.value = '10:00';
  assert.equal(h.state.canSaveSession.value, true);
});
