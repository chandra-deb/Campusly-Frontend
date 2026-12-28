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

const teamActivity = {
  id: 101,
  org_id: 12,
  org_name: 'CESS',
  title: 'Team Hackathon',
  type: 'COMPETITION',
  status: 'PUBLISHED',
  entry_mode: 'REGISTERED',
  registration_mode: 'TEAM',
  max_participants: null,
  max_teams: 12,
  team_size_min: 2,
  team_size_max: 4,
  confirmed_team_count: 5,
  waitlisted_team_count: 1,
  registered_member_count: 18,
  current_participants: 0,
  has_waitlist: true,
  max_waitlisted_teams: 3,
  start_date: '2099-12-30T14:00:00Z',
  end_date: '2099-12-30T18:00:00Z',
};

test('president activity list shows team counts and Manage Teams navigation', async () => {
  const calls = { navigate: [] };
  const page = pageHarness('src/modules/president/pages/president-activity-list.vue', {
    '@/app/data/api/auth.api': { meRequest: async () => ({ id: 'user-1', organization_roles: [presidentRole] }) },
    '@/app/data/api/activities.api': { getActivities: async () => [teamActivity] },
    '@/app/data/api/president.api': {
      getActivityDetailForPresident: async () => ({
        id: 101, title: 'Team Hackathon', status: 'PUBLISHED', entry_mode: 'REGISTERED',
        registration_mode: 'TEAM', sessions: [], registration_open: null, registration_close: null,
      }),
      getSessionWindows: async () => [],
      getSessionAttendanceStats: async () => null,
      searchStudents: async () => [],
    },
    '@/app/core/services/president-shortcut.service': { rememberPresidentShortcut() {}, removePresidentShortcut() {}, hasPresidentShortcut: () => true },
    '../components/president-volunteer-manager.vue': { default: { props: ['sessionId', 'orgId', 'trigger'], setup: () => () => null } },
    uni: {
      navigateTo: (opts) => calls.navigate.push(opts.url),
      showToast() {}, showModal() {}, navigateBack() {}, redirectTo() {}, reLaunch() {}, stopPullDownRefresh() {},
    },
  });
  await page.fire('onLoad', {});
  await flush();
  const html = await page.html({
    'up-tabbar': { setup: (_, { slots }) => () => (slots.default ? slots.default() : null) },
    'up-tabbar-item': { props: ['text'], setup: (props) => () => props.text },
    'up-loading-icon': { setup: () => () => null },
  });
  assert.match(html, /5 \/ 12 teams · 18 members/);
  assert.match(html, /Manage Teams/);
  page.state.openTeamRegistrations(101);
  assert.equal(calls.navigate.at(-1), '/modules/president/pages/president-registrations?activityId=101');
});
