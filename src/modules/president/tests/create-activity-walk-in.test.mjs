import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

function makeHarness() {
  const captured = [];
  const toasts = [];
  const h = pageHarness('src/modules/president/pages/create-activity.vue', {
    '@/app/data/api/president.api': {
      createActivity: async (payload) => { captured.push(payload); return { id: 99 }; },
      searchStudents: async () => ({ results: [] }),
    },
    '@/app/data/api/auth.api': {
      meRequest: async () => ({
        organization_roles: [{ org_id: 2, org_name: 'Student Union', role: 'PRESIDENT', is_active: true }],
      }),
    },
    '@/app/core/services/president-shortcut.service': {
      rememberPresidentShortcut() {},
      removePresidentShortcut() {},
    },
    uni: {
      showToast: (options) => toasts.push(options.title),
      redirectTo() {},
    },
  });
  return { ...h, captured, toasts };
}

async function boot(h) {
  await h.fire('load', {});
  await h.fire('mount');
  await flush();
}

test('walk-in wizard skips the application, capacity and registration schedule steps', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.entryMode.value = 'WALK_IN';
  assert.deepEqual(h.state.stepTitles.value, ['Basic info', 'Review']);
  const html = await h.html();
  assert.doesNotMatch(html, /Application process/);
  assert.doesNotMatch(html, /Capacity settings/);
  assert.doesNotMatch(html, /Registration schedule/);
  assert.match(html, /Walk-in check-in/);
});

test('walk-in wizard renders the review summary after advancing to the review step', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.title.value = 'Saturday match';
  h.state.type.value = 'GENERAL';
  h.state.entryMode.value = 'WALK_IN';
  await flush();
  h.state.nextStep();
  await flush();
  assert.equal(h.state.step.value, 1);
  const html = await h.html();
  assert.match(html, /Review and create/);
  assert.match(html, /Walk-in check-in · students scan/);
  assert.doesNotMatch(html, /Application process/);
});

test('walk-in creation sends only core activity fields', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.title.value = 'Saturday match';
  h.state.type.value = 'GENERAL';
  h.state.entryMode.value = 'WALK_IN';
  await h.state.submit();
  assert.equal(h.captured.length, 1);
  assert.deepEqual(h.captured[0], {
    org_id: 2,
    title: 'Saturday match',
    type: 'GENERAL',
    entry_mode: 'WALK_IN',
  });
});

test('registered creation keeps all steps and advance-registration fields', async () => {
  const h = makeHarness();
  await boot(h);
  assert.equal(h.state.stepTitles.value.length, 5);
  h.state.title.value = 'Research workshop';
  h.state.type.value = 'WORKSHOP';
  h.state.registrationOpen.value = '2026-11-29T10:00:00.000Z';
  h.state.registrationClose.value = '2026-11-29T12:00:00.000Z';
  await h.state.submit();
  assert.equal(h.captured.length, 1);
  assert.equal(h.captured[0].entry_mode, 'REGISTERED');
  assert.equal(h.captured[0].registration_open, '2026-11-29T10:00:00.000Z');
  assert.equal(h.captured[0].has_waitlist, false);
});
