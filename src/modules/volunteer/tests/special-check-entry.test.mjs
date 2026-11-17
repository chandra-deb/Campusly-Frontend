import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ref } from 'vue';
import { pageHarness, flush } from './special-check-harness.mjs';

const homePath = 'src/modules/student/pages/home.vue';

function assignment(over = {}) {
  return {
    activityId: 789, activityTitle: 'Hackathon', orgName: 'Green Club',
    sessionId: 12, sessionNumber: 1, activityEndsAt: '2026-11-17T12:00:00Z',
    attendance: { status: 'none', window: null },
    specialCheckWindowOpen: false, ...over,
  };
}

function homeFixture(getAssignment) {
  const navigation = [], toasts = [], starts = [], resolved = [];
  const h = pageHarness(homePath, {
    '@/app/data/api/volunteer.api': {
      getMyCurrentVolunteerAssignment: getAssignment,
      startVolunteerShift: async (id) => { starts.push(id); return { activeWindows: [] }; },
      resolveVolunteerActivityId: async (id) => { resolved.push(id); return 789; },
    },
    '@/app/store/auth.store': { useAuthStore: () => ({ user: ref(null), logout() {} }) },
    '@/modules/writing/utils/memory': {
      isWritingStateCurrent: () => true, registerWritingStateReset: () => () => {},
      writingStateGeneration: () => 1,
    },
    '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
    '@/app/core/services/pending-verification.service': { startPendingVerification: () => ({}) },
    '@/app/data/api/writing': { getWritingConfig: async () => ({ enabled: false }) },
    '@/app/data/api/auth.api': {
      meRequest: async () => ({ email: 'v@example.com', name: 'Volunteer', email_verified: true }),
      updateProfileNameRequest: async () => ({}), updateProfileRequest: async () => ({}),
    },
    '@/app/data/repositories/competition-profiles.repository': {
      fetchStudentCompetitionProfiles: async () => [], linkCompetitionProfile: async () => ({}),
    },
    uni: { navigateTo: (o) => navigation.push(o.url), showToast: (o) => toasts.push(o.title) },
  });
  return { ...h, navigation, toasts, starts, resolved };
}

test('the Special Check entry lives on Home, not on the shift QR page', () => {
    const home = readFileSync(new URL('../../student/pages/home.vue', import.meta.url), 'utf8');
    assert.match(home, /@click="openSpecialCheck"/);
    assert.match(home, /Special Check/);
    const shift = readFileSync(new URL('../pages/volunteer-shift.vue', import.meta.url), 'utf8');
    assert.doesNotMatch(shift, /Special Check|VOLUNTEER_SPECIAL_CHECK_SCAN/);
});

test('Home renders Special Check with no attendance window', async () => {
  const h = homeFixture(async () => ({ serverTime: '2026-11-17T10:00:00Z', assignment: assignment() }));
  await h.fire('mount'); await flush();
  assert.equal(h.state.showVolunteerCard.value, true);
  const html = await h.html();
  assert.match(html, /Special Check/); assert.match(html, /Hackathon/);
  assert.match(html, /Window closed/); assert.doesNotMatch(html, /Show attendance QR/);
});

test('Home shows both options with the same activity/session context', async () => {
  const h = homeFixture(async () => ({ serverTime: '2026-11-17T10:00:00Z', assignment: assignment({
    attendance: { status: 'ready', window: { id: 45, startsAt: '2026-11-17T09:55:00Z', endsAt: '2026-11-17T10:30:00Z' } },
    specialCheckWindowOpen: true,
  }) }));
  await h.fire('mount'); await flush();
  const html = await h.html();
  assert.match(html, /Active now/); assert.match(html, /Window open/); assert.match(html, /Show attendance QR/);
  h.state.openVolunteerShift();
  assert.match(h.navigation.at(-1), /\/volunteer-shift\?sessionId=12$/);
  h.state.openSpecialCheck();
  assert.match(h.navigation.at(-1), /\/special-check-start\?activityId=789&sessionId=12$/);
});

test('Home disables Special Check while closed and Refresh reloads', async () => {
  let open = false;
  const h = homeFixture(async () => ({ serverTime: '2026-11-17T10:00:00Z', assignment: assignment({ specialCheckWindowOpen: open }) }));
  await h.fire('mount'); await flush();
  assert.match(await h.html(), /Window closed/); assert.match(await h.html(), /disabled/);
  h.state.openSpecialCheck(); assert.equal(h.navigation.length, 0);
  open = true;
  h.state.refreshCurrentAssignment(); await flush();
  const html = await h.html();
  assert.match(html, /Window open/); assert.doesNotMatch(html, /Window closed/);
});

test('attendance countdown uses server time, not the device clock', async () => {
  const h = homeFixture(async () => ({ serverTime: '2026-01-01T00:00:00Z', assignment: assignment({
    attendance: { status: 'upcoming', window: { id: 45, startsAt: '2026-01-01T00:10:00Z', endsAt: '2026-01-01T00:30:00Z' } },
  }) }));
  await h.fire('mount'); await flush();
  assert.equal(h.state.attendanceOpensInLabel.value, 'Opens in 10m');
});

test('Home never resolves an activity or starts a shift, and guards double taps', async () => {
  const h = homeFixture(async () => ({ serverTime: '2026-11-17T10:00:00Z', assignment: assignment({ specialCheckWindowOpen: true }) }));
  await h.fire('mount'); await flush();
  h.state.openSpecialCheck(); h.state.openSpecialCheck();
  assert.equal(h.navigation.length, 1);
  assert.deepEqual(h.starts, []); assert.deepEqual(h.resolved, []);
});

test('Home hides the card when there is no assignment', async () => {
  const h = homeFixture(async () => ({ serverTime: '2026-11-17T10:00:00Z', assignment: null }));
  await h.fire('mount'); await flush();
  assert.equal(h.state.showVolunteerCard.value, false);
  h.state.openSpecialCheck(); assert.equal(h.navigation.length, 0);
});

test('the start page is registered as a protected route', () => {
  const routes = readFileSync(new URL('../../../app/routes/app-routes.ts', import.meta.url), 'utf8');
  const pages = readFileSync(new URL('../../../pages.json', import.meta.url), 'utf8');
  assert.match(routes, /VOLUNTEER_SPECIAL_CHECK_START: 'modules\/volunteer\/pages\/special-check-start'/);
  assert.match(routes, /APP_ROUTES\.VOLUNTEER_SPECIAL_CHECK_START,/);
  assert.match(pages, /"path": "modules\/volunteer\/pages\/special-check-start"/);
});
