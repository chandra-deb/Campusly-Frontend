import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

const SERVER_TIME = '2099-12-10T10:00:00Z';

function activity(overrides = {}) {
  return {
    id: 1,
    org_id: 7,
    org_name: 'CS Club',
    title: 'Annual Hackathon 2099',
    type: 'COMPETITION',
    entry_mode: 'REGISTERED',
    registration_mode: 'TEAM',
    status: 'PUBLISHED',
    parent_activity_id: null,
    role_label: 'Participant',
    parent_summary: null,
    related_roles: [],
    team_size_min: 2,
    team_size_max: 4,
    max_teams: 12,
    max_waitlisted_teams: 3,
    team_grace_seconds: 300,
    capacity_unit: 'TEAM',
    confirmed_team_count: 5,
    waitlisted_team_count: 1,
    registered_member_count: 18,
    max_participants: null,
    current_participants: 0,
    has_waitlist: true,
    requires_approval: false,
    ...overrides,
  };
}

function team(overrides = {}) {
  return {
    team_id: 41,
    activity_id: 1,
    activity_title: 'Annual Hackathon 2099',
    activity_status: 'PUBLISHED',
    activity_start_date: '2099-12-30T14:00:00Z',
    activity_end_date: '2099-12-30T18:00:00Z',
    name: 'Code Crushers',
    status: 'CONFIRMED',
    version: 3,
    leader_student_id: 7,
    members: [
      { student_id: 7, name: 'Aisha', university_id: '2023001', department: 'CST', membership_id: 101, joined_at: '2099-12-01T00:00:00Z' },
      { student_id: 8, name: 'Bao', university_id: '2023002', department: 'AI', membership_id: 102, joined_at: '2099-12-01T00:00:00Z' },
    ],
    member_count: 2,
    team_size_min: 2,
    team_size_max: 4,
    complete: true,
    queue_position: null,
    promotion_eligible: false,
    grace_started_at: null,
    grace_expires_at: null,
    withdrawal_deadline: '2099-12-29T21:00:00Z',
    membership_locked: false,
    server_time: SERVER_TIME,
    minimum_size_waiver_event_id: null,
    ended_at: null,
    end_reason: null,
    historical_view: false,
    actions: {
      can_add_members: true,
      can_leave: false,
      can_remove_members: true,
      can_withdraw_team: true,
      can_administer: false,
    },
    ...overrides,
  };
}

function myTeam(overrides = {}) {
  return {
    student_id: 7,
    team: team(),
    latest_ended: null,
    can_create_team: false,
    withdrawal_deadline: '2099-12-29T21:00:00Z',
    membership_locked: false,
    server_time: SERVER_TIME,
    ...overrides,
  };
}

const candidate = {
  student_id: 9,
  name: 'Chen',
  university_id: '2023003',
  department: 'CST',
  selectable: true,
  unavailability_code: null,
};

function mountPanel(options = {}) {
  const requests = [];
  const toasts = [];
  let meResponse = options.me ?? myTeam();
  let candidatesResponse = options.candidates ?? [candidate];
  let postHandler = options.post ?? null;

  const http = {
    request: async (req) => {
      requests.push(req);
      if (options.handler) return options.handler(req, requests);
      if (req.method === 'GET' && req.url.includes('/teams/me')) return meResponse;
      if (req.method === 'GET' && req.url.includes('/team-candidates')) return { candidates: candidatesResponse };
      if (req.method === 'POST') {
        if (postHandler) return postHandler(req);
        return team();
      }
      return {};
    },
  };
  const h = pageHarness('src/modules/student/components/team-registration-panel.vue', {
    './http.client': http,
    uni: {
      showModal: (opts) => opts.success?.({ confirm: true }),
      showToast: (opts) => toasts.push(opts.title),
    },
  }, {
    activity: activity(),
    initialState: options.initialState ?? null,
    otherActiveRole: options.otherActiveRole ?? null,
    cancelledFromEvent: options.cancelledFromEvent ?? false,
    blockReason: options.blockReason ?? null,
  });
  return {
    h,
    requests,
    toasts,
    setMe: (value) => { meResponse = value; },
    setCandidates: (value) => { candidatesResponse = value; },
    setPost: (handler) => { postHandler = handler; },
  };
}

test('team panel shows confirmed roster, grace countdown and action gating', async () => {
  const graceTeam = team({
    status: 'GRACE',
    complete: false,
    grace_started_at: '2099-12-10T09:55:00Z',
    grace_expires_at: '2099-12-10T10:10:00Z',
    actions: {
      can_add_members: true,
      can_leave: false,
      can_remove_members: true,
      can_withdraw_team: true,
      can_administer: false,
    },
  });
  const fixture = mountPanel({ me: myTeam({ team: graceTeam }) });
  const { h } = fixture;
  await h.fire('mount');
  await flush();
  assert.equal(fixture.requests[0].url, '/activities/1/teams/me');
  const html = await h.html();
  assert.match(html, /Code Crushers/);
  assert.match(html, /Needs members/);
  assert.match(html, /Members · 2\/4/);
  assert.match(html, /Aisha · Leader/);
  assert.match(html, /Bao/);
  assert.match(html, /Add members to keep your confirmed spot/);
  assert.match(html, /10m 0s remaining/);
  assert.match(html, /5 \/ 12 confirmed teams/);
  assert.match(html, /1 \/ 3 waiting teams/);
  assert.match(html, /18 members registered/);
  assert.match(html, /Withdraw whole team/);
  assert.doesNotMatch(html, /Leave team/);
  assert.equal((html.match(/Remove\s*<\/button>/g) ?? []).length, 1);

  h.state.now.value = Date.parse('2099-12-10T10:00:35Z');
  await flush();
  assert.match(await h.html(), /9m 25s remaining/);

  await h.fire('unmount');
  assert.equal([...h.timers.values()].some((timer) => timer.ms === 1000), false);
});

test('waitlisted teams show queue position and incomplete eligibility state', async () => {
  const waiting = team({
    status: 'WAITLISTED',
    complete: false,
    queue_position: 2,
    promotion_eligible: false,
    actions: { can_add_members: true, can_leave: false, can_remove_members: true, can_withdraw_team: true, can_administer: false },
  });
  const { h } = mountPanel({ me: myTeam({ team: waiting }) });
  await h.fire('mount');
  await flush();
  const html = await h.html();
  assert.match(html, /Waitlisted/);
  assert.match(html, /Waiting team #2/);
  assert.match(html, /Incomplete — add members to become eligible/);
});

test('team creation searches candidates, includes the leader and retries ambiguous failures with the same key', async () => {
  const fixture = mountPanel({ me: myTeam({ team: null, can_create_team: true }) });
  const { h } = fixture;
  await h.fire('mount');
  await flush();
  let html = await h.html();
  assert.match(html, /Register as a team/);
  assert.match(html, /Create team/);
  assert.equal(h.state.canCreateTeam.value, true);

  h.state.name.value = 'Alpha';
  h.state.query.value = 'Ch';
  await flush();
  const searchTimer = [...h.timers.values()].find((timer) => timer.ms === 300);
  assert.ok(searchTimer);
  await searchTimer.fn();
  await flush();
  assert.equal(h.state.candidates.value.length, 1);
  assert.equal(h.state.candidates.value[0].name, 'Chen');

  h.state.selectCandidate(candidate);
  assert.equal(h.state.selected.value.length, 1);
  await flush();

  let postAttempt = 0;
  fixture.setPost(() => {
    postAttempt += 1;
    if (postAttempt === 1) {
      const error = new Error('Network request failed');
      error.statusCode = 0;
      error.data = null;
      throw error;
    }
    return team({ name: 'Alpha', version: 1, members: [team().members[0]], member_count: 1, complete: false, actions: { can_add_members: true, can_leave: false, can_remove_members: false, can_withdraw_team: true, can_administer: false } });
  });

  await h.state.createTeam();
  await flush();
  const firstPost = fixture.requests.find((req) => req.method === 'POST');
  assert.equal(firstPost.url, '/activities/1/teams');
  assert.equal(firstPost.header['Idempotency-Key'].startsWith('team-'), true);
  assert.deepEqual(firstPost.data, { name: 'Alpha', member_student_ids: [7, 9] });
  assert.ok(h.state.pending.value);
  html = await h.html();
  assert.match(html, /Retry same action/);
  assert.equal(h.state.selected.value.length, 1);

  fixture.setMe(myTeam({ team: null, can_create_team: true }));
  h.state.selected.value = [candidate];
  const retryKey = h.state.pending.value.key;
  const retryBody = JSON.stringify(h.state.pending.value.body);
  await h.state.send();
  await flush();
  const posts = fixture.requests.filter((req) => req.method === 'POST');
  assert.equal(posts.length, 2);
  assert.equal(posts[1].header['Idempotency-Key'], retryKey);
  assert.equal(JSON.stringify(posts[1].data), retryBody);
  assert.equal(h.state.pending.value, null);
  assert.equal(h.state.busy.value, false);
});

test('add, remove, leave and withdraw send versioned idempotent requests', async () => {
  const fixture = mountPanel({ me: myTeam({ team: team() }) });
  const { h } = fixture;
  await h.fire('mount');
  await flush();

  h.state.selected.value = [candidate];
  await h.state.addSelected();
  await flush();
  let post = fixture.requests.filter((req) => req.method === 'POST').at(-1);
  assert.equal(post.url, '/activities/1/teams/41/members');
  assert.deepEqual(post.data, { expected_version: 3, student_ids: [9] });
  assert.ok(post.header['Idempotency-Key']);

  fixture.setMe(myTeam({ team: team({ version: 4 }) }));
  await h.state.refresh();
  await flush();
  await h.state.removeMember(team().members[1]);
  await flush();
  post = fixture.requests.filter((req) => req.method === 'POST').at(-1);
  assert.equal(post.url, '/activities/1/teams/41/members/8/remove');
  assert.deepEqual(post.data, { expected_version: 4 });

  fixture.setMe(myTeam({ team: team({ version: 5, actions: { can_add_members: false, can_leave: true, can_remove_members: false, can_withdraw_team: true, can_administer: false } }) }));
  await h.state.refresh();
  await flush();
  await h.state.leaveTeam();
  await flush();
  post = fixture.requests.filter((req) => req.method === 'POST').at(-1);
  assert.equal(post.url, '/activities/1/teams/41/leave');
  assert.deepEqual(post.data, { expected_version: 5 });

  fixture.setMe(myTeam({ team: team({ version: 6 }) }));
  await h.state.refresh();
  await flush();
  await h.state.withdrawTeam();
  await flush();
  post = fixture.requests.filter((req) => req.method === 'POST').at(-1);
  assert.equal(post.url, '/activities/1/teams/41/withdraw');
  assert.deepEqual(post.data, { expected_version: 6 });
});

test('role conflict, cancelled event and disabled registration errors are parsed and block creation', async () => {
  const fixture = mountPanel({ me: myTeam({ team: null, can_create_team: true }) });
  const { h } = fixture;
  await h.fire('mount');
  await flush();
  h.state.name.value = 'Alpha';
  h.state.selected.value = [candidate];

  fixture.setPost((req) => {
    if (req.data.name === 'Alpha') {
      const error = new Error('Conflict');
      error.statusCode = 409;
      error.data = { details: { error_code: 'ALREADY_IN_OTHER_ROLE', active_activity_id: 2, active_role_label: 'Audience' } };
      throw error;
    }
    const error = new Error('Disabled');
    error.statusCode = 400;
    error.data = { details: { code: 'TEAM_REGISTRATION_DISABLED' } };
    throw error;
  });
  await h.state.createTeam();
  await flush();
  let html = await h.html();
  assert.equal(h.state.pending.value, null);
  assert.equal(h.state.serverOtherRole.value.role_label, 'Audience');
  assert.match(html, /You are already in the Audience role for this event\. Withdraw from that role to register a team here\./);
  assert.match(html, /Go to Audience/);
  assert.equal(h.state.canCreateTeam.value, false);

  const disabled = mountPanel({ me: myTeam({ team: null, can_create_team: true }) });
  await disabled.h.fire('mount');
  await flush();
  disabled.h.state.name.value = 'Beta';
  disabled.h.state.selected.value = [candidate];
  disabled.setPost(() => {
    const error = new Error('Disabled');
    error.statusCode = 400;
    error.data = { details: { code: 'TEAM_REGISTRATION_DISABLED' } };
    throw error;
  });
  await disabled.h.state.createTeam();
  await flush();
  assert.equal(disabled.h.state.pending.value, null);
  assert.match(await disabled.h.html(), /New team registration is disabled\./);

  const cancelled = mountPanel({ me: myTeam({ team: null, can_create_team: true }) });
  await cancelled.h.fire('mount');
  await flush();
  cancelled.h.state.name.value = 'Gamma';
  cancelled.h.state.selected.value = [candidate];
  cancelled.setPost(() => {
    const error = new Error('Removed');
    error.statusCode = 403;
    error.data = { detail: 'Removed', error_code: 'CANCELLED_FROM_EVENT' };
    throw error;
  });
  await cancelled.h.state.createTeam();
  await flush();
  const cancelledHtml = await cancelled.h.html();
  assert.match(cancelledHtml, /removed from this event by an organizer/i);
  assert.equal(cancelled.h.state.canCreateTeam.value, false);
});

test('blocking props disable team creation and show clear guidance', async () => {
  const otherRole = mountPanel({
    me: myTeam({ team: null, can_create_team: true }),
    otherActiveRole: { activity_id: 2, role_label: 'Audience', user_state: 'REGISTERED' },
  });
  await otherRole.h.fire('mount');
  await flush();
  let html = await otherRole.h.html();
  assert.match(html, /You are already in the Audience role for this event\. Withdraw from that role to register a team here\./);
  assert.match(html, /Go to Audience/);
  assert.equal(otherRole.h.state.canCreateTeam.value, false);
  assert.doesNotMatch(html, /Team name/);
  otherRole.h.state.name.value = 'Blocked';
  otherRole.h.state.selected.value = [candidate];
  await otherRole.h.state.createTeam();
  await flush();
  assert.equal(otherRole.requests.filter((req) => req.method === 'POST').length, 0);

  const cancelled = mountPanel({
    me: myTeam({ team: null, can_create_team: true }),
    cancelledFromEvent: true,
  });
  await cancelled.h.fire('mount');
  await flush();
  html = await cancelled.h.html();
  assert.match(html, /removed from this event by an organizer/i);
  assert.equal(cancelled.h.state.canCreateTeam.value, false);
  assert.doesNotMatch(html, /Team name/);

  const blocked = mountPanel({
    me: myTeam({ team: null, can_create_team: true }),
    blockReason: 'Disruptive behavior',
  });
  await blocked.h.fire('mount');
  await flush();
  html = await blocked.h.html();
  assert.match(html, /You can(?:'|&#39;)t register for this organization(?:'|&#39;)s activities right now\./);
  assert.match(html, /Disruptive behavior/);
  assert.equal(blocked.h.state.canCreateTeam.value, false);
});

test('team panel CSS stays inside narrow mobile viewports', () => {
  const source = readFileSync('src/modules/student/components/team-registration-panel.vue', 'utf8');
  assert.match(source, /\.team-panel\s*\{[^}]*max-width:\s*100%/);
  assert.match(source, /\.team-panel\s*\{[^}]*min-width:\s*0/);
  assert.match(source, /\.team-panel\s*\{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(source, /flex-wrap:\s*wrap/);
  assert.match(source, /@media screen and \(max-width:\s*360px\)/);
  assert.doesNotMatch(source, /document\./);
  assert.doesNotMatch(source, /replaceAll\(/);
});
