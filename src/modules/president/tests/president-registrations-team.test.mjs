import test from 'node:test';
import assert from 'node:assert/strict';
import { h } from 'vue';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

const presidentRole = {
  org_id: 12,
  org_name: 'CESS',
  role: 'PRESIDENT',
  is_active: true,
  is_acting: false,
  powers: ['activity.create', 'activity.edit', 'activity.publish', 'activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'registration.read', 'registration.review', 'volunteer.manage'],
  can_manage_members: true,
};
const memberRole = {
  ...presidentRole,
  role: 'MEMBER',
  powers: ['activity.read_internal', 'registration.read'],
  can_manage_members: false,
};

const teamSummaryResponse = {
  activity_id: 101,
  activity_title: 'Annual Hackathon 2099',
  registration_mode: 'TEAM',
  has_waitlist: true,
  max_participants: null,
  waitlist_max: null,
  questionnaire_schema: null,
  registrations: [],
  waitlist_entries: [],
  pending_priority_count: 0,
  allocation_finalized: false,
  priority_finalized_at: null,
  final_position_at: null,
  registered_count: 0,
  withdrawn_count: 0,
  cancelled_count: 0,
  waitlist_count: 0,
  available_spots: null,
  max_teams: 12,
  team_size_min: 2,
  team_size_max: 4,
  team_grace_seconds: 300,
  confirmed_team_count: 5,
  waitlisted_team_count: 1,
  registered_member_count: 18,
  capacity_unit: 'TEAM',
};

const teamDetailResponse = {
  id: 101,
  org_id: 12,
  org_name: 'CESS',
  title: 'Annual Hackathon 2099',
  status: 'PUBLISHED',
  entry_mode: 'REGISTERED',
  registration_mode: 'TEAM',
  parent_activity_id: null,
  role_label: 'Participant',
  parent_summary: null,
  related_roles: [],
  max_participants: null,
  max_teams: 12,
  team_size_min: 2,
  team_size_max: 4,
  max_waitlisted_teams: 3,
  team_grace_seconds: 300,
  confirmed_team_count: 5,
  waitlisted_team_count: 1,
  registered_member_count: 18,
  capacity_unit: 'TEAM',
  has_waitlist: true,
  waitlist_max: null,
  requires_approval: false,
  registration_open: '2099-12-01T00:00:00Z',
  registration_close: '2099-12-10T00:00:00Z',
  sessions: [
    { id: 501, activity_id: 101, session_number: 1, session_date: '2099-12-30', start_time: '2099-12-30T14:00:00Z', end_time: '2099-12-30T16:00:00Z', location: 'Hall A', status: 'SCHEDULED', applies_to_all_roles: true, eligible_activity_ids: [101] },
  ],
};

const TeamManagerStub = {
  props: ['activityId', 'summary', 'parentActivityId', 'activityStatus', 'sessions', 'canAdminister', 'maxTeams', 'teamSizeMin', 'teamSizeMax', 'teamGraceSeconds'],
  setup: (props) => () => h('div', {
    class: 'team-manager-stub',
    'data-activity-id': props.activityId,
    'data-title': props.summary?.activity_title,
    'data-parent-activity-id': props.parentActivityId ?? '',
    'data-status': props.activityStatus ?? '',
    'data-sessions': props.sessions?.length ?? 0,
    'data-can-administer': String(Boolean(props.canAdminister)),
    'data-max-teams': props.maxTeams ?? '',
    'data-team-size': `${props.teamSizeMin ?? ''}-${props.teamSizeMax ?? ''}`,
    'data-grace-seconds': props.teamGraceSeconds ?? '',
  }, 'Team Registration Manager'),
};

const IndividualManagerStub = {
  props: ['activityId', 'summary', 'canReview', 'presidentContext', 'showExport', 'organizationId', 'activityStatus', 'requiresApproval'],
  setup: (props) => () => h('div', {
    class: 'individual-manager-stub',
    'data-activity-id': props.activityId,
    'data-title': props.summary?.activity_title,
    'data-reg-mode': props.summary?.registration_mode,
    'data-can-review': String(Boolean(props.canReview)),
    'data-president-context': String(Boolean(props.presidentContext)),
    'data-show-export': String(Boolean(props.showExport)),
    'data-org-id': props.organizationId ?? '',
    'data-status': props.activityStatus ?? '',
    'data-requires-approval': String(props.requiresApproval ?? ''),
  }, 'Individual Registration Manager'),
};

function makeHarness({ role = presidentRole, registrations = teamSummaryResponse, detail = teamDetailResponse, page = 'president-registrations' } = {}) {
  const requests = [];
  const httpClient = {
    ApiError: class ApiError extends Error {
      constructor(message, statusCode, data) { super(message); this.statusCode = statusCode; this.data = data; }
    },
    request: async (req) => {
      requests.push(req);
      if (req.url === '/activities/101/registrations') return registrations;
      if (req.url.match(/^\/activities\/\d+$/)) return detail;
      if (req.url.includes('/teams?')) return { teams: [], next_cursor: null };
      return {};
    },
  };
  const overrides = {
    './http.client': httpClient,
    '@/app/data/api/http.client': httpClient,
    '@/app/data/api/auth.api': { meRequest: async () => ({ id: 'user-1', organization_roles: [role] }) },
    '@/app/core/services/president-shortcut.service': {
      rememberPresidentShortcut() {},
      removePresidentShortcut() {},
      hasPresidentShortcut: () => true,
    },
    uni: {
      showToast() {}, navigateTo() {}, redirectTo() {}, reLaunch() {}, stopPullDownRefresh() {},
      showModal() {},
    },
  };
  if (page === 'president-registrations') {
    overrides['../components/team-registration-manager.vue'] = { default: TeamManagerStub };
    overrides['../components/individual-registration-manager.vue'] = { default: IndividualManagerStub };
  } else {
    overrides['@/modules/president/components/team-registration-manager.vue'] = { default: TeamManagerStub };
    overrides['@/modules/president/components/individual-registration-manager.vue'] = { default: IndividualManagerStub };
  }
  const path = page === 'president-registrations'
    ? 'src/modules/president/pages/president-registrations.vue'
    : 'src/modules/shared/pages/activity-registrations.vue';
  const hh = pageHarness(path, overrides);
  return { h: hh, requests };
}

async function render(hh) {
  return hh.html({
    TeamRegistrationManager: TeamManagerStub,
    IndividualRegistrationManager: IndividualManagerStub,
    'up-loading-page': { setup: () => () => null },
    'up-empty': { setup: () => () => null },
    'up-button': { setup: (_, { slots }) => () => h('button', slots.default?.()) },
  });
}

test('president registrations swaps to team management for TEAM activities', async () => {
  const { h: hh, requests } = makeHarness();
  await hh.fire('onLoad', { activityId: '101' });
  await flush();
  const html = await render(hh);
  assert.match(html, /Team Registration Manager/);
  assert.match(html, /data-activity-id="101"/);
  assert.match(html, /data-title="Annual Hackathon 2099"/);
  assert.match(html, /data-can-administer="true"/);
  assert.match(html, /data-status="PUBLISHED"/);
  assert.match(html, /data-sessions="1"/);
  assert.match(html, /data-max-teams="12"/);
  assert.match(html, /data-team-size="2-4"/);
  assert.match(html, /data-grace-seconds="300"/);
  assert.doesNotMatch(html, /data-parent-activity-id="\d+"/);
  assert.doesNotMatch(html, /No registered students/);
  assert.ok(requests.some((req) => req.url === '/activities/101/registrations'));
  assert.ok(requests.some((req) => req.url === '/activities/101'));
});

test('president registrations passes parentActivityId for child TEAM roles', async () => {
  const childDetail = {
    ...teamDetailResponse,
    id: 102,
    parent_activity_id: 101,
    role_label: 'Team Participant',
    parent_summary: { id: 101, title: 'Annual Hackathon 2099', description: null, category: 'Technology', org_id: 12, org_name: 'CESS', status: 'PUBLISHED' },
  };
  const { h: hh } = makeHarness({ detail: childDetail });
  await hh.fire('onLoad', { activityId: '101', parentActivityId: '55' });
  await flush();
  const html = await render(hh);
  assert.match(html, /data-parent-activity-id="101"/);
});

test('president registrations keeps the individual roster view for INDIVIDUAL activities', async () => {
  const individual = {
    ...teamSummaryResponse,
    registration_mode: 'INDIVIDUAL',
    max_participants: 20,
    registrations: [{
      id: 1, student_id: 7, student_name: 'Aisha', student_university_id: '2023001', student_department: 'CST',
      status: 'REGISTERED', registered_at: '2099-12-01T00:00:00Z', used_member_invite: false,
    }],
    registered_count: 1,
  };
  const { h: hh } = makeHarness({ registrations: individual });
  await hh.fire('onLoad', { activityId: '101' });
  await flush();
  const html = await render(hh);
  assert.doesNotMatch(html, /team-manager-stub/);
  assert.match(html, /Individual Registration Manager/);
  assert.match(html, /data-activity-id="101"/);
  assert.match(html, /data-reg-mode="INDIVIDUAL"/);
  assert.match(html, /data-can-review="true"/);
  assert.match(html, /data-president-context="true"/);
  assert.match(html, /data-show-export="true"/);
  assert.match(html, /data-org-id="12"/);
  assert.match(html, /data-status="PUBLISHED"/);
  assert.match(html, /data-requires-approval="false"/);
});

test('shared activity registrations renders the shared individual roster for INDIVIDUAL activities', async () => {
  const individual = {
    ...teamSummaryResponse,
    registration_mode: 'INDIVIDUAL',
    max_participants: 20,
    registrations: [{
      id: 1, student_id: 7, student_name: 'Aisha', student_university_id: '2023001', student_department: 'CST',
      status: 'REGISTERED', registered_at: '2099-12-01T00:00:00Z', used_member_invite: false,
    }],
    registered_count: 1,
  };
  const { h: hh } = makeHarness({ page: 'shared', role: memberRole, registrations: individual });
  await hh.fire('onLoad', { activityId: '101' });
  await flush();
  const html = await render(hh);
  assert.doesNotMatch(html, /team-manager-stub/);
  assert.match(html, /Individual Registration Manager/);
  assert.match(html, /data-activity-id="101"/);
  assert.match(html, /data-reg-mode="INDIVIDUAL"/);
  assert.match(html, /data-can-review="true"/);
  assert.match(html, /data-president-context="false"/);
  assert.match(html, /data-show-export="false"/);
  assert.match(html, /data-org-id/);
});

test('shared activity registrations swaps to team management for TEAM activities when context president', async () => {
  const { h: hh } = makeHarness({ page: 'shared' });
  await hh.fire('onLoad', { activityId: '101', context: 'president' });
  await flush();
  let html = await render(hh);
  assert.match(html, /Team Registration Manager/);
  assert.match(html, /data-activity-id="101"/);
  assert.match(html, /data-can-administer="true"/);
  assert.match(html, /data-sessions="1"/);

  const nonPresident = makeHarness({ page: 'shared', role: memberRole });
  await nonPresident.h.fire('onLoad', { activityId: '101', context: 'president' });
  await flush();
  html = await render(nonPresident.h);
  assert.match(html, /Team Registration Manager/);
  assert.match(html, /data-can-administer="false"/);
});
