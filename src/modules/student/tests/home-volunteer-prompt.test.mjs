import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { deferred, flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

const READY = {
  activityId: 789,
  activityTitle: 'Hackathon',
  orgName: 'Green Club',
  sessionId: 12,
  sessionNumber: 1,
  activityEndsAt: null,
  attendance: {
    status: 'ready',
    window: { id: 44, startsAt: '2026-11-21T10:00:00Z', endsAt: '2026-11-21T11:00:00Z' },
  },
  specialCheckWindowOpen: true,
};

const response = (assignment) => ({ serverTime: '2026-11-21T10:00:00Z', assignment });

function fixture(options = {}) {
  const calls = [], navigation = [], storage = new Map();
  let current = response(options.assignment === undefined ? READY : options.assignment);
  const api = options.api ?? (async () => {
    calls.push(1);
    if (options.fail) throw new Error('offline');
    return current;
  });
  const h = pageHarness('src/modules/student/pages/home.vue', {
    '@/app/data/api/volunteer.api': { getMyCurrentVolunteerAssignment: api },
    '@/app/data/api/writing': { getWritingConfig: async () => ({ enabled: false }) },
    '../utils': {
      mergeCursorPage: (prev, next) => [...(prev ?? []), ...(next?.items ?? [])],
      registerWritingStateReset: () => {},
      writingStateGeneration: () => 1,
      isWritingStateCurrent: () => true,
    },
    '../components/activity-strip.vue': {},
    '@/modules/writing/components/post-card.vue': {},
    '@/modules/writing/components/cursor-list-footer.vue': {},
    '@/modules/writing/components/writing-empty-state.vue': {},
    '@/modules/writing/components/post-composer-modal.vue': {},
    '@/app/data/repositories/student-activities.repository': { getPublishedActivities: async () => [] },
    '@/app/data/repositories/activity-discovery.repository': { getDiscoveryActivities: async () => [] },
    '@/app/store/auth.store': {
      useAuthStore: () => ({ user: ref({ id: 'user-1', user_type: 'STUDENT', name: 'Student' }) }),
    },
    '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
    '../composables/use-president-shortcut-tab': {
      usePresidentShortcutTab: () => ({ isVisible: ref(false), refresh: async () => {} }),
    },
    uni: {
      navigateTo: (o) => navigation.push(o.url),
      pageScrollTo() {},
      stopPullDownRefresh() {},
      getStorageSync: (k) => storage.get(k) ?? '',
      setStorageSync: (k, v) => storage.set(k, v),
      removeStorageSync: (k) => storage.delete(k),
    },
  });
  return { ...h, calls, navigation, storage, setResponse: (a) => { current = response(a); } };
}

test('background check runs after onShow and opens the prompt for a ready QR', async () => {
  const h = fixture();
  await h.fire('onShow');
  assert.equal(h.calls.length, 1);
  assert.equal(h.state.volunteerPromptOpen.value, true);
  assert.equal(h.state.volunteerPrompt.value.activityTitle, 'Hackathon');
});

test('no assignment keeps the prompt closed', async () => {
  const h = fixture({ assignment: null });
  await h.fire('onShow');
  assert.equal(h.calls.length, 1);
  assert.equal(h.state.volunteerPromptOpen.value, false);
});

test('upcoming QR without a special-check window does not prompt', async () => {
  const h = fixture({
    assignment: {
      ...READY,
      attendance: { status: 'upcoming', window: READY.attendance.window },
      specialCheckWindowOpen: false,
    },
  });
  await h.fire('onShow');
  assert.equal(h.state.volunteerPromptOpen.value, false);
});

test('prompt exposes both actions and a dismiss action when both windows are active', async () => {
  const h = fixture();
  await h.fire('onShow');
  const html = await h.html();
  assert.match(html, /Show attendance QR/);
  assert.match(html, /Start special check/);
  assert.match(html, /Not now/);
});

test('attendance action routes to the volunteer shift page and dismisses', async () => {
  const h = fixture();
  await h.fire('onShow');
  await h.state.openVolunteerAttendance();
  assert.match(h.navigation.at(-1), /volunteer-shift\?sessionId=12$/);
  assert.equal(h.state.volunteerPromptOpen.value, false);
  assert.equal(h.storage.size, 1);
});

test('special-check action routes to the special-check start page', async () => {
  const h = fixture();
  await h.fire('onShow');
  await h.state.openVolunteerSpecialCheck();
  assert.match(h.navigation.at(-1), /special-check-start\?activityId=789&sessionId=12$/);
});

test('a dismissed assignment does not prompt again on the next visit', async () => {
  const h = fixture();
  await h.fire('onShow');
  assert.equal(h.state.volunteerPromptOpen.value, true);
  await h.state.dismissVolunteerPrompt();
  await h.fire('onShow');
  assert.equal(h.calls.length, 2, 'every visit still checks the server in v1');
  assert.equal(h.state.volunteerPromptOpen.value, false);
});

test('a new window for the same assignment prompts again', async () => {
  const h = fixture({
    assignment: { ...READY, attendance: { status: 'none', window: null }, specialCheckWindowOpen: true },
  });
  await h.fire('onShow');
  await h.state.dismissVolunteerPrompt();
  h.setResponse(READY);
  await h.fire('onShow');
  assert.equal(h.state.volunteerPromptOpen.value, true);
});

test('a failed assignment check is silent and leaves the prompt closed', async () => {
  const h = fixture({ fail: true });
  await h.fire('onShow');
  assert.equal(h.state.volunteerPromptOpen.value, false);
});

test('onShow settles without waiting for the background assignment check', async () => {
  const gate = deferred();
  let resolved = false;
  const h = fixture({
    api: async () => { await gate.promise; resolved = true; return response(READY); },
  });
  await h.fire('onShow');
  assert.equal(resolved, false, 'onShow did not await the volunteer request');
  gate.resolve();
  await flush();
  assert.equal(resolved, true);
});

test('a response arriving after onHide does not open the prompt', async () => {
  const gate = deferred();
  const h = fixture({ api: async () => gate.promise });
  await h.fire('onShow');
  await h.fire('onHide');
  gate.resolve(response(READY));
  await flush();
  assert.equal(h.state.volunteerPromptOpen.value, false);
});
