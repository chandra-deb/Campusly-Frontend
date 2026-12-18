import test from 'node:test';
import assert from 'node:assert/strict';
import { h, ref } from 'vue';
import { flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

function makeHarness({ available = true, optedIn = false } = {}) {
  const calls = [];
  let currentOptedIn = optedIn;
  const pushService = {
    isPushNotificationAvailable: () => available,
    isNotificationsOptedIn: () => currentOptedIn,
    setNotificationsEnabled: async (enabled) => {
      calls.push(enabled);
      currentOptedIn = enabled;
      return { ok: true };
    },
  };
  const harness = pageHarness('src/modules/student/pages/me.vue', {
    '@/app/data/api/auth.api': {
      meRequest: async () => ({
        id: 'user-1',
        name: 'Student',
        email: 'student@example.com',
        email_verified: true,
        organization_roles: [],
      }),
      updateProfileRequest: async () => ({}),
      updateProfileNameRequest: async () => ({}),
    },
    '@/app/data/api/volunteer.api': {
      getMyCurrentVolunteerAssignment: async () => ({ serverTime: '2026-12-18T08:00:00Z', assignment: null }),
    },
    '@/app/data/api/writing': { getWritingConfig: async () => ({ enabled: false }) },
    '@/app/data/repositories/competition-profiles.repository': {
      fetchStudentCompetitionProfiles: async () => [],
      linkCompetitionProfile: async () => null,
    },
    '@/modules/volunteer/composables/use-current-assignment': {
      useCurrentAssignment: () => ({
        data: ref({ serverTime: null, assignment: null }),
        syncedAtMs: ref(0),
        load: async () => {},
      }),
    },
    '@/app/core/services/president-shortcut.service': {
      hasPresidentShortcut: () => false,
      rememberPresidentShortcut() {},
      removePresidentShortcut() {},
    },
    '@/app/core/services/push-notifications.service': pushService,
    '@/app/store/auth.store': {
      useAuthStore: () => ({
        user: ref(null),
        sessionHydrationError: ref(null),
        logout() {},
      }),
    },
    uni: { showToast() {}, navigateTo() {}, reLaunch() {} },
  });
  return { harness, calls };
}

const extraComponents = {
  'up-switch': {
    props: ['modelValue'],
    setup: (props) => () => h('span', { class: 'switch-state' }, String(props.modelValue)),
  },
  'up-empty': { setup: () => () => h('span') },
  'up-tabbar': { setup: () => () => h('span') },
  'up-tabbar-item': { setup: () => () => h('span') },
};

test('Me page shows the notification toggle on supported Android builds and toggles opt-in', async () => {
  const { harness, calls } = makeHarness({ available: true, optedIn: false });
  await harness.fire('mount');
  await flush();
  const html = await harness.html(extraComponents);
  assert.match(html, /Activity notifications/);
  assert.match(html, /Waitlist promotions, activity reminders/);
  assert.match(html, /class="switch-state"[^>]*>false/);

  await harness.state.onNotificationToggle(true);
  assert.deepEqual(calls, [true]);
  assert.equal(harness.state.pushEnabled.value, true);
});

test('Me page hides the notification toggle on H5/unsupported builds', async () => {
  const { harness } = makeHarness({ available: false, optedIn: false });
  await harness.fire('mount');
  await flush();
  const html = await harness.html(extraComponents);
  assert.doesNotMatch(html, /Activity notifications/);
});
