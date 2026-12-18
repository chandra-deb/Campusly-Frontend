import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

function makeHarness(role) {
  return pageHarness('src/modules/student/pages/me.vue', {
    '@/app/data/api/auth.api': {
      meRequest: async () => ({
        id: 'user-1',
        name: 'Acting Student',
        email: 'acting@example.com',
        email_verified: true,
        organization_roles: [role],
      }),
      updateProfileRequest: async () => ({}),
      updateProfileNameRequest: async () => ({}),
    },
    '@/app/data/api/volunteer.api': {
      getMyCurrentVolunteerAssignment: async () => ({ serverTime: '2026-12-16T08:00:00Z', assignment: null }),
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
      hasPresidentShortcut: () => true,
      rememberPresidentShortcut() {},
      removePresidentShortcut() {},
    },
    '@/app/store/auth.store': { useAuthStore: () => ({ user: ref(null), sessionHydrationError: ref(null), logout() {} }) },
    uni: {
      showToast() {},
      navigateTo() {},
      reLaunch() {},
    },
  });
}

test('profile page labels an acting president instead of a regular president', async () => {
  const h = makeHarness({
    org_id: 2,
    org_name: 'Student Union',
    role: 'PRESIDENT',
    is_active: true,
    is_acting: true,
  });
  await h.fire('mount');
  await flush();
  const html = await h.html();
  assert.match(html, /Manage organization · Acting President/);
  assert.match(html, /temporary president access/i);
});

test('profile page keeps the regular president label for real presidents', async () => {
  const h = makeHarness({
    org_id: 2,
    org_name: 'Student Union',
    role: 'PRESIDENT',
    is_active: true,
    is_acting: false,
  });
  await h.fire('mount');
  await flush();
  const html = await h.html();
  assert.match(html, /Manage organization · President/);
  assert.doesNotMatch(html, /Acting President/);
});
