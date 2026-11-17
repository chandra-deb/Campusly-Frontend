import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHarness, flush } from './special-check-harness.mjs';

const empty = (serverTime = '2026-11-17T10:00:00Z') => ({ serverTime, assignment: null });

function makeHarness(getAssignment) {
  const toasts = [];
  const h = pageHarness('src/modules/student/pages/home.vue', {
    '@/app/data/api/volunteer.api': { getMyCurrentVolunteerAssignment: getAssignment },
    '@/app/store/auth.store': { useAuthStore: () => ({ user: { value: null }, logout() {} }) },
    '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
    '@/app/data/api/writing': { getWritingConfig: async () => ({ enabled: false }) },
    uni: { showToast: (o) => toasts.push(o.title) },
  });
  return { ...h, toasts };
}

test('endpoint constant is the discovery route', () => {
  // Loading through the harness shims import.meta.env, which a bare .ts import cannot.
  const h = makeHarness(async () => empty());
  const { VOLUNTEER_ENDPOINTS } = h.load('src/app/core/constants/api.constants.ts');
  assert.equal(VOLUNTEER_ENDPOINTS.MY_CURRENT_ASSIGNMENT, '/me/volunteer/current');
});

test('loader replaces the snapshot on success and fails silently with an empty snapshot', async () => {
  let response = empty();
  let fail = false;
  const h = makeHarness(async () => { if (fail) throw new Error('offline'); return response; });
  const { useCurrentAssignment } = h.load('src/modules/volunteer/composables/use-current-assignment.ts');
  const s = useCurrentAssignment();
  await s.load();
  assert.equal(s.data.value.serverTime, '2026-11-17T10:00:00Z');
  assert.ok(s.syncedAtMs.value > 0);
  response = { serverTime: '2026-11-17T11:00:00Z', assignment: {
    activityId: 1, sessionId: 2, activityTitle: 'A', orgName: '', sessionNumber: 1,
    activityEndsAt: null, attendance: { status: 'none', window: null }, specialCheckWindowOpen: false,
  } };
  await s.load();
  assert.equal(s.data.value.serverTime, '2026-11-17T11:00:00Z');
  assert.equal(s.data.value.assignment.activityId, 1);
  fail = true;
  await s.load();
  assert.equal(s.data.value.assignment, null);
  assert.equal(s.data.value.serverTime, null);
  assert.deepEqual(h.toasts, []);
  assert.equal(s.loading.value, false);
  await flush();
});
