import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

function draftActivity(overrides = {}) {
  return {
    id: 101,
    org_id: 12,
    org_name: 'CS Club',
    title: 'Code Sprint',
    description: null,
    category: null,
    status: 'DRAFT',
    entry_mode: 'REGISTERED',
    registration_mode: 'INDIVIDUAL',
    parent_activity_id: null,
    role_label: null,
    parent_summary: null,
    related_roles: [],
    max_participants: 40,
    max_teams: null,
    team_size_min: null,
    team_size_max: null,
    max_waitlisted_teams: null,
    team_grace_seconds: null,
    team_boundary_effective_at: null,
    team_boundary_resolved_at: null,
    capacity_unit: 'PERSON',
    confirmed_team_count: 0,
    waitlisted_team_count: 0,
    registered_member_count: 0,
    has_waitlist: true,
    waitlist_max: 10,
    requires_approval: false,
    registration_open: '2026-12-01T00:00:00Z',
    registration_close: '2026-12-10T00:00:00Z',
    sessions: [],
    ...overrides,
  };
}

function mountSettings(activityOverrides = {}, options = {}) {
  const calls = [];
  const toasts = [];
  const h = pageHarness('src/modules/president/components/activity-registration-settings.vue', {
    '@/app/data/api/president.api': {
      updateRegistrationSettings: options.save ?? (async (activityId, payload) => {
        calls.push({ activityId, payload });
        return draftActivity({ id: activityId });
      }),
    },
    uni: {
      showToast: (opts) => toasts.push(opts.title),
    },
  }, {
    activity: draftActivity(activityOverrides),
    canEdit: options.canEdit ?? true,
  });
  return { h, calls, toasts };
}

test('draft settings renders registration mode and team capacity fields', async () => {
  const { h } = mountSettings();
  await flush();
  let html = await h.html();
  assert.match(html, /Registration settings/);
  assert.match(html, /Individual/);
  assert.match(html, /Team/);
  assert.match(html, /Maximum participants/);
  assert.match(html, /Save draft registration settings/);

  h.state.chooseMode('TEAM');
  await flush();
  html = await h.html();
  assert.match(html, /Minimum members/);
  assert.match(html, /Maximum members/);
  assert.match(html, /Maximum confirmed teams/);
  assert.doesNotMatch(html, /Maximum participants/);
  assert.match(html, /Saving team mode clears approval, questionnaires and allocation preferences/);
});

test('saving individual settings patches only individual fields', async () => {
  const { h, calls, toasts } = mountSettings();
  await flush();
  h.state.capacity.value = '50';
  h.state.waitingCapacity.value = '15';
  await h.state.save();
  await flush();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].activityId, 101);
  assert.deepEqual(calls[0].payload, {
    registration_mode: 'INDIVIDUAL',
    team_size_min: null,
    team_size_max: null,
    max_teams: null,
    max_waitlisted_teams: null,
    max_participants: 50,
    waitlist_max: 15,
    has_waitlist: true,
  });
  assert.equal(toasts.at(-1), 'Settings saved');
});

test('saving team settings patches team fields and clears individual-only settings', async () => {
  const { h, calls } = mountSettings({
    registration_mode: 'TEAM',
    max_participants: null,
    max_teams: 12,
    team_size_min: 2,
    team_size_max: 4,
    max_waitlisted_teams: 3,
    team_grace_seconds: 300,
    waitlist_max: null,
    capacity_unit: 'TEAM',
    requires_approval: true,
    confirmed_team_count: 5,
    waitlisted_team_count: 1,
    registered_member_count: 18,
  });
  await flush();
  h.state.minimum.value = '2';
  h.state.maximum.value = '5';
  h.state.capacity.value = '16';
  h.state.waitlist.value = true;
  h.state.waitingCapacity.value = '4';
  await h.state.save();
  await flush();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].payload, {
    registration_mode: 'TEAM',
    team_size_min: 2,
    team_size_max: 5,
    max_teams: 16,
    max_waitlisted_teams: 4,
    max_participants: null,
    waitlist_max: null,
    has_waitlist: true,
    requires_approval: false,
    questionnaire_schema: {},
    priority_departments: [],
    priority_academic_levels: [],
  });
});

test('waitlist-disabled team save sends null waiting limit and ignores stale input', async () => {
  const { h, calls } = mountSettings({
    registration_mode: 'TEAM',
    max_participants: null,
    max_teams: 8,
    team_size_min: 2,
    team_size_max: 4,
    max_waitlisted_teams: 2,
    waitlist_max: null,
    has_waitlist: false,
    capacity_unit: 'TEAM',
  });
  await flush();
  h.state.capacity.value = '8';
  h.state.waitingCapacity.value = '999';
  h.state.waitlist.value = false;
  await h.state.save();
  await flush();
  assert.equal(calls[0].payload.max_waitlisted_teams, null);
  assert.equal(calls[0].payload.has_waitlist, false);
});

test('settings validation blocks invalid team sizes and non-positive limits', async () => {
  const { h, calls } = mountSettings();
  await flush();
  h.state.chooseMode('TEAM');
  h.state.minimum.value = '5';
  h.state.maximum.value = '2';
  h.state.capacity.value = '10';
  await h.state.save();
  await flush();
  assert.equal(calls.length, 0);
  assert.match(h.state.error.value, /valid minimum and maximum team sizes/);

  h.state.minimum.value = '2';
  h.state.maximum.value = '4';
  h.state.capacity.value = '0';
  await h.state.save();
  await flush();
  assert.equal(calls.length, 0);
  assert.match(h.state.error.value, /positive integers/);
});

test('published activities show frozen settings and read-only users cannot edit', async () => {
  const published = mountSettings({ status: 'PUBLISHED', registration_mode: 'TEAM', max_participants: null, max_teams: 12, team_size_min: 2, team_size_max: 4, team_grace_seconds: 300, capacity_unit: 'TEAM' });
  await flush();
  let html = await published.h.html();
  assert.match(html, /Settings are frozen after publication/);
  assert.match(html, /12 confirmed teams · 2–4 members each · Grace 5 minutes/);
  assert.doesNotMatch(html, /Save draft registration settings/);
  await published.h.state.save();
  assert.equal(published.calls.length, 0);

  const readOnly = mountSettings({}, { canEdit: false });
  await flush();
  html = await readOnly.h.html();
  assert.match(html, /You do not have permission to edit registration settings/);
  await readOnly.h.state.save();
  assert.equal(readOnly.calls.length, 0);
});

test('settings save surfaces team mode disabled errors from CAMS', async () => {
  const { h } = mountSettings({}, {
    save: async () => {
      const error = new Error('Disabled');
      error.statusCode = 400;
      error.data = { details: { code: 'TEAM_REGISTRATION_DISABLED' } };
      throw error;
    },
  });
  await flush();
  await h.state.save();
  await flush();
  assert.match(h.state.error.value, /New team registration is disabled/);
});

test('settings component CSS stays inside narrow mobile viewports', () => {
  const source = readFileSync('src/modules/president/components/activity-registration-settings.vue', 'utf8');
  assert.match(source, /\.settings-card\s*\{[^}]*max-width:\s*100%/);
  assert.match(source, /\.settings-card\s*\{[^}]*min-width:\s*0/);
  assert.match(source, /flex-wrap:\s*wrap/);
  assert.match(source, /overflow-wrap:\s*anywhere/);
  assert.match(source, /@media screen and \(max-width:\s*360px\)/);
  assert.doesNotMatch(source, /document\./);
  assert.doesNotMatch(source, /replaceAll\(/);
});
