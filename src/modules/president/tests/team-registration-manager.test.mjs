import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { h } from 'vue';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

function team(overrides = {}) {
  return {
    team_id: 9,
    activity_id: 1,
    activity_title: 'Annual Hackathon 2099',
    activity_status: 'PUBLISHED',
    activity_start_date: '2099-12-30T14:00:00Z',
    activity_end_date: '2099-12-30T18:00:00Z',
    name: 'Code Crushers',
    status: 'CONFIRMED',
    version: 4,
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
    server_time: '2099-12-10T10:00:00Z',
    minimum_size_waiver_event_id: null,
    ended_at: null,
    end_reason: null,
    historical_view: false,
    actions: {
      can_add_members: true,
      can_leave: false,
      can_remove_members: false,
      can_withdraw_team: false,
      can_administer: true,
    },
    ...overrides,
  };
}

function waitingTeam(overrides = {}) {
  return team({
    team_id: 10,
    name: 'Waiting Wolves',
    status: 'WAITLISTED',
    queue_position: 2,
    promotion_eligible: true,
    complete: true,
    ...overrides,
  });
}

const candidate = {
  student_id: 9,
  name: 'Chen',
  university_id: '2023003',
  department: 'CST',
  selectable: true,
  unavailability_code: null,
};

function event(overrides = {}) {
  return {
    event_sequence: 1,
    id: 'evt-1',
    team_id: 9,
    activity_id: 1,
    event_type: 'ADMIN_REMOVE_MEMBER',
    actor_user_id: 'u1',
    actor_snapshot: { name: 'President Aisha' },
    affected_student_ids: [8],
    before_state: { status: 'GRACE' },
    after_state: { status: 'CONFIRMED' },
    reason: 'Fixed the roster',
    effective_at: '2099-12-10T10:06:00Z',
    recorded_at: '2099-12-10T10:06:00Z',
    request_id: 'req-1',
    is_administrative_override: true,
    ...overrides,
  };
}

function mountManager(options = {}) {
  const requests = [];
  const toasts = [];
  let teamsResponse = options.teams ?? [team(), waitingTeam()];
  let teamDetail = options.teamDetail ?? team();
  let eventsResponse = options.events ?? { events: [event()], next_cursor: null };
  let postHandler = options.post ?? null;

  const http = {
    request: async (req) => {
      requests.push(req);
      if (options.handler) return options.handler(req, requests);
      if (req.method === 'GET' && req.url.match(/\/activities\/1\/teams\?/)) {
        const filtered = req.url.includes('status=')
          ? teamsResponse.filter((item) => req.url.includes(`status=${item.status}`))
          : teamsResponse;
        return { teams: filtered, next_cursor: options.nextCursor ?? null };
      }
      if (req.method === 'GET' && /\/teams\/\d+$/.test(req.url)) return teamDetail;
      if (req.method === 'GET' && req.url.includes('/team-candidates')) return { candidates: options.candidates ?? [candidate] };
      if (req.method === 'GET' && req.url.includes('/events')) return eventsResponse;
      if (req.method === 'GET' && req.url.includes('/team-events')) return eventsResponse;
      if (req.method === 'POST') {
        if (postHandler) return postHandler(req);
        if (req.url.includes('/admin-actions')) return teamDetail;
        if (req.url.includes('/cancel') || req.url.includes('/correct-team-schedule')) {
          return { id: 1, org_id: 7, title: 'Annual Hackathon 2099', status: 'PUBLISHED', registration_mode: 'TEAM', type: 'COMPETITION', entry_mode: 'REGISTERED', has_waitlist: true };
        }
        return teamDetail;
      }
      return {};
    },
  };
  const hh = pageHarness('src/modules/president/components/team-registration-manager.vue', {
    './http.client': http,
    uni: {
      showModal: (opts) => opts.success?.({ confirm: true }),
      showToast: (opts) => toasts.push(opts.title),
    },
  }, {
    activityId: 1,
    summary: options.summary === undefined ? {
      activity_id: 1,
      activity_title: 'Annual Hackathon 2099',
      max_teams: 12,
      team_size_min: 2,
      team_size_max: 4,
      team_grace_seconds: 300,
      confirmed_team_count: 5,
      waitlisted_team_count: 1,
      registered_member_count: 18,
    } : options.summary,
    parentActivityId: options.parentActivityId ?? null,
    activityStatus: 'PUBLISHED',
    sessions: options.sessions ?? [
      { id: 501, session_number: 1, session_date: '2099-12-30', start_time: '2099-12-30T14:00:00Z', end_time: '2099-12-30T16:00:00Z', location: 'Lab 1' },
    ],
    canAdminister: options.canAdminister ?? true,
  });
  return { h: hh, requests, toasts, setTeamDetail: (value) => { teamDetail = value; }, setPost: (fn) => { postHandler = fn; } };
}

async function render(hh) {
  return hh.html({
    'up-empty': { props: ['text'], setup: (props) => () => h('div', { class: 'empty' }, props.text) },
    'up-textarea': { props: ['modelValue'], setup: (props) => () => h('textarea', { value: props.modelValue ?? '' }) },
    'up-switch': { props: ['modelValue'], setup: () => () => h('span') },
    'up-datetime-picker': { setup: () => () => null },
  });
}

test('manager lists teams, filters status, shows counts and loads audit history', async () => {
  const fixture = mountManager();
  const { h: hh } = fixture;
  await hh.fire('mount');
  await flush();
  assert.ok(fixture.requests.some((req) => req.url === '/activities/1/teams?cursor=0&limit=50'));
  let html = await render(hh);
  assert.match(html, /Team registrations/);
  assert.match(html, /Annual Hackathon 2099/);
  assert.match(html, /Code Crushers/);
  assert.match(html, /Waiting Wolves/);
  assert.match(html, /18 members/);
  assert.match(html, /of 12 team places filled/);
  assert.match(html, /capacity-value[^>]*>5</);
  assert.match(html, /7 left/);
  assert.match(html, /2–4 members per team/);
  assert.match(html, /Grace period 5 minutes/);
  assert.doesNotMatch(html, /Confirmed teams/);
  assert.doesNotMatch(html, /Waiting team/);
  assert.doesNotMatch(html, /Team controls/);
  assert.doesNotMatch(html, /Schedule correction/);
  assert.doesNotMatch(html, /Session ID/);

  hh.state.filterTeams('WAITLISTED');
  await flush();
  assert.ok(fixture.requests.some((req) => req.url.includes('status=WAITLISTED')));
  html = await render(hh);
  assert.match(html, /Waiting Wolves/);
  assert.doesNotMatch(html, /Code Crushers/);

  hh.state.openTeam(waitingTeam());
  await flush();
  html = await render(hh);
  assert.match(html, /Members/);
  assert.match(html, /Manage/);
  assert.match(html, /2 \/ 4 members/);
  assert.match(html, /Aisha/);
  assert.match(html, /Leader/);
  assert.match(html, /Manage team/);

  await hh.state.openHistory('team');
  await flush();
  assert.ok(fixture.requests.some((req) => req.url.startsWith('/activities/1/teams/10/events?')));
  html = await render(hh);
  assert.match(html, /Member removed/);
  assert.match(html, /President Aisha/);
  assert.match(html, /Fixed the roster/);
  assert.match(html, /Override/);
  assert.match(html, /Bao/);
  assert.match(html, /Effective &amp; recorded/);
  assert.doesNotMatch(html, /Students:\s*8/);
  assert.doesNotMatch(html, /Team #9/);

  await hh.state.openHistory('activity');
  await flush();
  assert.ok(fixture.requests.some((req) => req.url.startsWith('/activities/1/team-events?')));
  html = await render(hh);
  assert.match(html, /Activity history/);
});

test('manager summary shows no team limit when capacity is unlimited', async () => {
  const fixture = mountManager({
    summary: {
      activity_id: 1,
      activity_title: 'Annual Hackathon 2099',
      registration_mode: 'TEAM',
      confirmed_team_count: 2,
      max_teams: null,
      registered_member_count: 6,
      team_size_min: 2,
      team_size_max: 4,
      team_grace_seconds: null,
    },
  });
  await fixture.h.fire('mount');
  await flush();
  const html = await render(fixture.h);
  assert.match(html, /capacity-value[^>]*>2</);
  assert.match(html, /team places filled/);
  assert.match(html, /No team limit/);
  assert.doesNotMatch(html, /capacity-track/);
});

test('manager loads more teams with the next cursor', async () => {
  let first = true;
  const fixture = mountManager({
    handler: async (req) => {
      if (req.method === 'GET' && req.url.includes('/teams?')) {
        if (first) {
          first = false;
          return { teams: [team()], next_cursor: 9 };
        }
        return { teams: [waitingTeam({ team_id: 11, name: 'Second Page Team' })], next_cursor: null };
      }
      return {};
    },
  });
  await fixture.h.fire('mount');
  await flush();
  let html = await render(fixture.h);
  assert.match(html, /Load more teams/);
  await fixture.h.state.load(true);
  await flush();
  assert.ok(fixture.requests.some((req) => req.url.includes('cursor=9')));
  html = await render(fixture.h);
  assert.match(html, /Second Page Team/);
  assert.doesNotMatch(html, /Load more teams/);
});

test('manager permissions gate roster administration and hide audited team controls', async () => {
  const denied = mountManager({ canAdminister: false });
  await denied.h.fire('mount');
  await flush();
  assert.equal(denied.requests.length, 0);
  let html = await render(denied.h);
  assert.match(html, /Team management requires the organization president\./);
  assert.doesNotMatch(html, /Team controls/);
  assert.doesNotMatch(html, /Cancel activity/);
  assert.doesNotMatch(html, /Correct session schedule/);

  const allowed = mountManager();
  await allowed.h.fire('mount');
  await flush();
  html = await render(allowed.h);
  assert.doesNotMatch(html, /Team controls/);
  assert.doesNotMatch(html, /Schedule correction/);
  assert.doesNotMatch(html, /Cancel activity/);
  assert.doesNotMatch(html, /Session ID/);

  const readOnlyTeam = mountManager({ teams: [team({ actions: { can_add_members: false, can_leave: false, can_remove_members: false, can_withdraw_team: false, can_administer: false } })] });
  await readOnlyTeam.h.fire('mount');
  await flush();
  readOnlyTeam.h.state.openTeam(team({ actions: { can_add_members: false, can_leave: false, can_remove_members: false, can_withdraw_team: false, can_administer: false } }));
  await flush();
  html = await render(readOnlyTeam.h);
  assert.match(html, /Members/);
  assert.doesNotMatch(html, /sheet-tab[^>]*>Manage</);
  assert.doesNotMatch(html, /Manage team/);
});

test('admin team action sends reason, expected version and idempotency key, and retries ambiguous failures', async () => {
  const fixture = mountManager();
  await fixture.h.fire('mount');
  await flush();
  fixture.h.state.openTeam(team());
  fixture.h.state.sheetTab.value = 'manage';
  fixture.h.state.operation.value = 'remove_member';
  fixture.h.state.memberId.value = 8;
  fixture.h.state.reason.value = '  Fixed roster  ';
  await flush();

  let attempts = 0;
  fixture.setPost((req) => {
    if (req.url.includes('/admin-actions')) {
      attempts += 1;
      if (attempts === 1) {
        const error = new Error('Network request failed');
        error.statusCode = 0;
        error.data = null;
        throw error;
      }
      return team({ version: 5 });
    }
    return team({ version: 5 });
  });
  await fixture.h.state.applyTeamAction();
  await flush();
  const first = fixture.requests.filter((req) => req.method === 'POST').find((req) => req.url.includes('/admin-actions'));
  assert.equal(first.url, '/activities/1/teams/9/admin-actions');
  assert.ok(first.header['Idempotency-Key'].startsWith('team-'));
  assert.deepEqual(first.data, {
    action: 'remove_member',
    student_id: 8,
    retain_confirmed_under_minimum: false,
    cancel_if_under_minimum: false,
    reason: 'Fixed roster',
    expected_version: 4,
  });
  assert.ok(fixture.h.state.pending.value);
  let html = await render(fixture.h);
  assert.match(html, /Retry same action/);

  fixture.setTeamDetail(team({ version: 5 }));
  fixture.setPost(() => team({ version: 5 }));
  const key = fixture.h.state.pending.value.mutation.key;
  const body = JSON.stringify(fixture.h.state.pending.value.mutation.body);
  await fixture.h.state.sendPending();
  await flush();
  const posts = fixture.requests.filter((req) => req.method === 'POST');
  assert.equal(posts.length, 2);
  assert.equal(posts[1].header['Idempotency-Key'], key);
  assert.equal(JSON.stringify(posts[1].data), body);
  assert.equal(fixture.h.state.pending.value, null);
  html = await render(fixture.h);
  assert.match(html, /Team updated\. Your reason was saved in its audit history\./);
});

test('confirm waiting team and reinstate operations follow backend action schemas', async () => {
  const fixture = mountManager({ teams: [waitingTeam()], teamDetail: waitingTeam() });
  await fixture.h.fire('mount');
  await flush();
  fixture.h.state.openTeam(waitingTeam());
  await flush();
  assert.ok(fixture.h.state.operations.value.some((item) => item.value === 'confirm_team'));
  fixture.h.state.sheetTab.value = 'manage';
  fixture.h.state.operation.value = 'confirm_team';
  fixture.h.state.reason.value = 'Confirmed manually';
  await flush();
  await fixture.h.state.applyTeamAction();
  await flush();
  let post = fixture.requests.filter((req) => req.method === 'POST').at(-1);
  assert.deepEqual(post.data, { action: 'confirm_team', reason: 'Confirmed manually', expected_version: 4 });

  const terminal = team({ status: 'CANCELLED', ended_at: '2099-12-10T10:00:00Z', end_reason: 'ADMINISTRATIVE_REMOVAL' });
  fixture.h.state.openTeam(terminal);
  await flush();
  assert.deepEqual(fixture.h.state.operations.value.map((item) => item.value), ['reinstate_team']);
  assert.equal(fixture.h.state.operation.value, 'reinstate_team');
});

test('manager candidate search supports add_member payloads', async () => {
  const fixture = mountManager();
  await fixture.h.fire('mount');
  await flush();
  fixture.h.state.openTeam(team());
  fixture.h.state.sheetTab.value = 'manage';
  fixture.h.state.operation.value = 'add_member';
  fixture.h.state.query.value = 'Ch';
  await flush();
  const timer = [...fixture.h.timers.values()].find((entry) => entry.ms === 300);
  assert.ok(timer);
  await timer.fn();
  await flush();
  assert.equal(fixture.h.state.candidates.value.length, 1);
  fixture.h.state.selectCandidate(candidate);
  fixture.h.state.reason.value = 'Added a member';
  await fixture.h.state.applyTeamAction();
  await flush();
  const post = fixture.requests.filter((req) => req.method === 'POST').at(-1);
  assert.equal(post.url, '/activities/1/teams/9/admin-actions');
  assert.deepEqual(post.data, {
    action: 'add_member',
    student_ids: [9],
    reason: 'Added a member',
    expected_version: 4,
  });
});

test('history shows resolved names, reasons and collapses equal effective and recorded times', async () => {
  const events = {
    events: [
      event({
        id: 'evt-schedule',
        team_id: null,
        event_type: 'SCHEDULE_CORRECTED',
        affected_student_ids: [7, 8, 999],
        effective_at: '2099-12-10T10:06:00Z',
        recorded_at: '2099-12-10T10:06:00Z',
        reason: 'Moved to Lab 2',
      }),
      event({
        id: 'evt-remove',
        team_id: 9,
        event_type: 'ADMIN_REMOVE_MEMBER',
        affected_student_ids: [8],
        effective_at: '2099-12-10T10:06:00Z',
        recorded_at: '2099-12-10T10:12:00Z',
        reason: 'Member withdrew',
      }),
      event({
        id: 'evt-unknown',
        team_id: 902,
        event_type: 'TEAM_UNLISTED_EVENT',
        affected_student_ids: [777],
        effective_at: '2099-12-10T10:06:00Z',
        recorded_at: '2099-12-10T10:06:00Z',
        reason: null,
        is_administrative_override: false,
      }),
    ],
    next_cursor: null,
  };
  const fixture = mountManager({ events });
  await fixture.h.fire('mount');
  await flush();
  await fixture.h.state.openHistory('activity');
  await flush();
  const html = await render(fixture.h);
  assert.match(html, /Schedule corrected/);
  assert.match(html, /All teams/);
  assert.match(html, /Reason:/);
  assert.match(html, /Moved to Lab 2/);
  assert.match(html, /3 students affected/);
  assert.match(html, /Code Crushers/);
  assert.match(html, /Member withdrew/);
  assert.match(html, /Bao/);
  assert.match(html, /Team unlisted event/);
  assert.match(html, /1 student affected/);
  assert.match(html, /Effective &amp; recorded /);
  assert.match(html, /Effective [^<]*· Recorded /);
  assert.doesNotMatch(html, /Team #902/);
  assert.doesNotMatch(html, /Students:\s*\d/);
  assert.doesNotMatch(html, /Students:\s*777/);

  assert.match(fixture.h.state.historyTimeLabel(events.events[0]), /^Effective & recorded /);
  assert.match(fixture.h.state.historyTimeLabel(events.events[1]), /^Effective .* · Recorded /);
});

test('child TEAM roles point to the Host activity instead of exposing activity controls', async () => {
  const fixture = mountManager({ parentActivityId: 101 });
  await fixture.h.fire('mount');
  await flush();
  assert.equal(fixture.h.state.isChildTeamActivity.value, true);
  const html = await render(fixture.h);
  assert.match(html, /Sessions are managed on the Host activity/);
  assert.match(html, /Open Host activity/);
  assert.doesNotMatch(html, /Team controls/);
  assert.doesNotMatch(html, /Session ID/);
  assert.doesNotMatch(html, /Cancel activity/);
  assert.doesNotMatch(html, /Reason for this correction/);
});

test('manager CSS stays inside narrow mobile viewports with safe-area sheet padding', () => {
  const source = readFileSync('src/modules/president/components/team-registration-manager.vue', 'utf8');
  assert.match(source, /\.manager\s*\{[^}]*max-width:\s*100%/);
  assert.match(source, /\.manager\s*\{[^}]*min-width:\s*0/);
  assert.match(source, /\.team-sheet\s*\{[^}]*var\(--app-safe-bottom/);
  assert.match(source, /flex-wrap:\s*wrap/);
  assert.match(source, /overflow-wrap:\s*anywhere/);
  assert.match(source, /@media screen and \(max-width:\s*360px\)/);
  assert.doesNotMatch(source, /document\./);
  assert.doesNotMatch(source, /replaceAll\(/);
});
