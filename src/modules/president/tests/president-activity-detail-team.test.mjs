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
const drafterRole = {
  ...presidentRole,
  role: 'MEMBER',
  powers: ['activity.create', 'activity.edit', 'activity.read_internal'],
  can_manage_members: false,
};
const eventOpsRole = {
  ...presidentRole,
  role: 'MEMBER',
  powers: ['activity.read_internal', 'attendance.read_stats', 'registration.read'],
  can_manage_members: false,
};

const SettingsStub = {
  props: ['activity', 'canEdit'],
  setup: (props) => () => h('div', {
    class: 'settings-stub',
    'data-settings-for': props.activity?.id,
    'data-can-edit': String(Boolean(props.canEdit)),
  }, 'Registration Settings'),
};

function makeHarness(roles, detail, extra = {}) {
  const calls = { navigate: [], toasts: [] };
  const page = pageHarness('src/modules/president/pages/president-activity-detail.vue', {
    '@/app/data/api/auth.api': { meRequest: async () => ({ id: 'user-1', organization_roles: roles }) },
    '@/app/data/api/activities.api': { getActivities: async () => [], getActivityRoles: async () => ({ host_activity_id: detail.id, roles: [] }) },
    '@/app/data/api/president.api': {
      getActivityDetailForPresident: async () => detail,
      getSessionWindows: async () => [],
      getSessionAttendanceStats: async () => null,
      ...(extra.presidentApi ?? {}),
    },
    '@/app/core/services/president-shortcut.service': { rememberPresidentShortcut() {}, removePresidentShortcut() {}, hasPresidentShortcut: () => true },
    '../components/president-volunteer-manager.vue': { default: { props: ['sessionId', 'orgId', 'trigger'], setup: () => () => null } },
    '../components/activity-registration-settings.vue': { default: SettingsStub },
    uni: {
      showToast: (opts) => calls.toasts.push(opts.title),
      showModal() {},
      navigateTo: (opts) => calls.navigate.push(opts.url),
      navigateBack() {},
      redirectTo() {},
      reLaunch() {},
      stopPullDownRefresh() {},
      setClipboardData() {},
    },
  });
  return { ...page, calls };
}

async function render(page) {
  return page.html({
    ActivityRegistrationSettings: SettingsStub,
    'up-switch': { props: ['modelValue'], setup: () => () => null },
  });
}

function draftDetail(overrides = {}) {
  return {
    id: 101,
    org_id: 12,
    org_name: 'CESS',
    title: 'Hackathon',
    description: null,
    category: 'Technology',
    type: 'COMPETITION',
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
    team_boundary_effective_at: null,
    team_boundary_resolved_at: null,
    capacity_unit: 'TEAM',
    confirmed_team_count: 5,
    waitlisted_team_count: 1,
    registered_member_count: 18,
    has_waitlist: true,
    waitlist_max: null,
    requires_approval: false,
    registration_open: '2026-12-01T00:00:00Z',
    registration_close: '2026-12-10T00:00:00Z',
    status: 'DRAFT',
    sessions: [
      { id: 501, activity_id: 101, session_number: 1, session_date: '2026-12-28', start_time: '2026-12-28T09:00:00Z', end_time: '2026-12-28T17:00:00Z', location: 'Hall B201', status: 'SCHEDULED' },
    ],
    ...overrides,
  };
}

test('draft activity registration settings mount only for users with activity.edit', async () => {
  const drafter = makeHarness([drafterRole], draftDetail());
  await drafter.fire('onLoad', { activityId: 101 });
  await flush();
  let html = await render(drafter);
  assert.match(html, /data-settings-for="101"/);
  assert.match(html, /data-can-edit="true"/);

  const eventOps = makeHarness([eventOpsRole], draftDetail());
  await eventOps.fire('onLoad', { activityId: 101 });
  await flush();
  html = await render(eventOps);
  assert.doesNotMatch(html, /settings-stub/);

  const president = makeHarness([presidentRole], draftDetail({ status: 'PUBLISHED' }));
  await president.fire('onLoad', { activityId: 101 });
  await flush();
  html = await render(president);
  assert.doesNotMatch(html, /settings-stub/);
});

test('team activity detail shows team counts and opens team management for host and child roles', async () => {
  const host = makeHarness([presidentRole], draftDetail());
  await host.fire('onLoad', { activityId: 101 });
  await flush();
  let html = await render(host);
  assert.match(html, /5 \/ 12 teams/);
  assert.match(html, /18 members/);
  assert.match(html, /2–4 members each/);
  assert.match(html, />Manage Teams</);
  assert.doesNotMatch(html, />Registrations</);
  host.state.openRegistrations();
  assert.equal(host.calls.navigate.at(-1), '/modules/president/pages/president-registrations?activityId=101');

  const childDetail = draftDetail({
    id: 102,
    parent_activity_id: 101,
    role_label: 'Team Participant',
    parent_summary: { id: 101, title: 'Hackathon', description: null, category: 'Technology', org_id: 12, org_name: 'CESS', status: 'DRAFT' },
  });
  const child = makeHarness([presidentRole], childDetail);
  await child.fire('onLoad', { activityId: 102 });
  await flush();
  html = await render(child);
  assert.match(html, /data-settings-for="102"/);
  assert.match(html, /5 \/ 12 teams/);
  child.state.openRegistrations();
  assert.equal(child.calls.navigate.at(-1), '/modules/president/pages/president-registrations?activityId=102&parentActivityId=101');
});
