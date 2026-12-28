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
      showModal() {},
    },
  });
  return { ...h, captured, toasts };
}

async function boot(h) {
  await h.fire('load', {});
  await h.fire('mount');
  await flush();
}

test('team mode clears approval, questionnaire, priority and individual capacity fields', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.requiresApproval.value = true;
  h.state.questions.value = [{ id: 'q1', type: 'text', label: 'Why?', required: true }];
  h.state.selectedReviewerEmails.value = ['reviewer@nuist.edu.cn'];
  h.state.priorityDepartments.value = ['CST'];
  h.state.priorityAcademicLevels.value = ['BACHELOR'];
  h.state.maxParticipants.value = '40';
  h.state.waitlistMax.value = '10';

  h.state.teamMode.value = true;
  await flush();
  assert.equal(h.state.requiresApproval.value, false);
  assert.deepEqual(h.state.questions.value, []);
  assert.deepEqual(h.state.selectedReviewerEmails.value, []);
  assert.deepEqual(h.state.priorityDepartments.value, []);
  assert.deepEqual(h.state.priorityAcademicLevels.value, []);
  assert.equal(h.state.maxParticipants.value, '');
  assert.equal(h.state.waitlistMax.value, '');
});

test('team mode renders team fields and hides application and priority controls', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.teamMode.value = true;
  await flush();
  h.state.step.value = 1;
  await flush();
  let html = await h.html();
  assert.match(html, /Team registration/);
  assert.match(html, /Questionnaires, manual approval and allocation preferences are unavailable/);
  assert.doesNotMatch(html, /Application-based registration/);

  h.state.step.value = 2;
  await flush();
  html = await h.html();
  assert.match(html, /Minimum members \(including leader\)/);
  assert.match(html, /Maximum members \(including leader\)/);
  assert.match(html, /Maximum confirmed teams/);
  assert.doesNotMatch(html, /Maximum participants/);
  assert.doesNotMatch(html, /Priority registration/);
});

test('team validation rejects invalid sizes and positive limits', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.teamMode.value = true;
  h.state.teamSizeMin.value = '5';
  h.state.teamSizeMax.value = '2';
  await flush();
  assert.equal(h.state.validateStep(2), false);
  assert.match(h.toasts.at(-1), /valid team sizes/i);

  h.state.teamSizeMin.value = '2';
  h.state.teamSizeMax.value = '4';
  h.state.maxTeams.value = '0';
  assert.equal(h.state.validateStep(2), false);
  assert.match(h.toasts.at(-1), /Maximum confirmed teams/i);

  h.state.maxTeams.value = '';
  h.state.hasWaitlist.value = true;
  await flush();
  h.state.maxWaitingTeams.value = '-1';
  assert.equal(h.state.validateStep(2), false);
  assert.match(h.toasts.at(-1), /Maximum waitlisted teams/i);

  h.state.maxWaitingTeams.value = '3';
  assert.equal(h.state.validateStep(2), true);
});

test('team creation submits the backend team settings contract', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.title.value = 'Team contest';
  h.state.type.value = 'COMPETITION';
  h.state.teamMode.value = true;
  h.state.teamSizeMin.value = '2';
  h.state.teamSizeMax.value = '4';
  h.state.maxTeams.value = '12';
  h.state.hasWaitlist.value = true;
  await flush();
  h.state.maxWaitingTeams.value = '3';
  h.state.registrationOpen.value = '2026-11-29T10:00:00.000Z';
  h.state.registrationClose.value = '2026-11-29T12:00:00.000Z';

  await h.state.submit();
  assert.equal(h.captured.length, 1);
  assert.deepEqual(h.captured[0], {
    org_id: 2,
    title: 'Team contest',
    type: 'COMPETITION',
    entry_mode: 'REGISTERED',
    registration_mode: 'TEAM',
    registration_open: '2026-11-29T10:00:00.000Z',
    registration_close: '2026-11-29T12:00:00.000Z',
    has_waitlist: true,
    team_size_min: 2,
    team_size_max: 4,
    max_teams: 12,
    max_waitlisted_teams: 3,
    priority_departments: [],
    priority_academic_levels: [],
    requires_approval: false,
  });
});

test('switching to walk-in cancels team mode and keeps walk-in payload minimal', async () => {
  const h = makeHarness();
  await boot(h);
  h.state.teamMode.value = true;
  h.state.title.value = 'Check-in night';
  h.state.type.value = 'GENERAL';
  h.state.entryMode.value = 'WALK_IN';
  await flush();
  assert.equal(h.state.teamMode.value, false);
  await h.state.submit();
  assert.deepEqual(h.captured[0], {
    org_id: 2,
    title: 'Check-in night',
    type: 'GENERAL',
    entry_mode: 'WALK_IN',
  });
});
