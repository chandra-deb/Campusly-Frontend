import test from 'node:test';
import assert from 'node:assert/strict';
import { flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

const drafterRole = {
  org_id: 12,
  org_name: 'CESS',
  role: 'MEMBER',
  is_active: true,
  is_acting: false,
  display_title: 'Activity Drafter',
  powers: ['activity.create', 'activity.edit', 'activity.read_internal', 'personal_assistant.use'],
  can_manage_members: false,
};
const eventOpsRole = {
  org_id: 12,
  org_name: 'CESS',
  role: 'MEMBER',
  is_active: true,
  is_acting: false,
  display_title: 'Event Ops',
  powers: ['activity.manage', 'activity.read_internal', 'attendance.read_stats', 'personal_assistant.use', 'registration.read', 'volunteer.manage'],
  can_manage_members: false,
};
const presidentRole = {
  org_id: 12,
  org_name: 'CESS',
  role: 'PRESIDENT',
  is_active: true,
  is_acting: false,
  powers: ['activity.create', 'activity.edit', 'activity.publish', 'activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'group_assistant.manage', 'personal_assistant.use', 'registration.read', 'registration.review', 'volunteer.manage'],
  can_manage_members: true,
};
const shortcut = { rememberPresidentShortcut() {}, removePresidentShortcut() {}, hasPresidentShortcut: () => true };
const volunteerStub = { default: { props: ['sessionId', 'orgId', 'trigger'], setup: () => () => null } };

const activitySummary = {
  id: 101, org_id: 12, title: 'Code Sprint 2026', type: 'GENERAL', status: 'PUBLISHED', entry_mode: 'REGISTERED',
  current_participants: 2, max_participants: 10, start_date: '2099-12-28T09:00:00Z', end_date: '2099-12-28T17:00:00Z', location: 'Hall B201',
};
const activityDetail = {
  id: 101, title: 'Code Sprint 2026', status: 'DRAFT', entry_mode: 'REGISTERED', registration_open: null, registration_close: null,
  sessions: [{ id: 501, activity_id: 101, session_number: 1, session_date: '2099-12-28', start_time: '2099-12-28T09:00:00Z', end_time: '2099-12-28T17:00:00Z', location: 'Hall B201', status: 'SCHEDULED' }],
};
const sessionStats = {
  session_id: 501, session_number: 1, session_date: '2099-12-28', location: 'Hall B201', activity_id: 101, activity_name: 'Code Sprint 2026',
  total_registered: 2, total_windows: 1, completion_stats: { completed_all: 1, completed_partial: 0, completed_none: 1 }, windows: [],
};

function makeHarness(pagePath, roles, extra = {}) {
  const calls = { windows: [], stats: [], activities: [], navigate: [], toasts: [], reLaunch: [] };
  const h = pageHarness(pagePath, {
    '@/app/data/api/auth.api': {
      meRequest: async () => ({ id: 'user-1', organization_roles: roles }),
    },
    '@/app/data/api/activities.api': {
      getActivities: async (params) => { calls.activities.push(params); return [activitySummary]; },
    },
    '@/app/data/api/president.api': {
      getActivityDetailForPresident: async () => activityDetail,
      getSessionWindows: async (sid) => { calls.windows.push(sid); return []; },
      getSessionAttendanceStats: async (aid, sid) => { calls.stats.push([aid, sid]); return sessionStats; },
      getStudentAttendanceProgressForPresident: async () => ({ total_sessions: 1, completed_sessions: 1, sessions: [] }),
      getWindowAttendanceStats: async () => ({ students: [] }),
      searchStudents: async () => [],
      ...(extra.presidentApi ?? {}),
    },
    '@/app/core/services/president-shortcut.service': shortcut,
    '../components/president-volunteer-manager.vue': volunteerStub,
    '../components/activity-registration-settings.vue': { default: { props: ['activity', 'canEdit'], setup: () => () => null } },
    uni: {
      showToast: (opts) => calls.toasts.push(opts.title),
      navigateTo: (opts) => calls.navigate.push(opts.url),
      navigateBack() {},
      redirectTo() {},
      reLaunch: (opts) => calls.reLaunch.push(opts.url),
      stopPullDownRefresh() {},
      setClipboardData() {},
    },
  });
  return { ...h, calls };
}

test('Activity Drafter list skips attendance window fetches and hides unauthorized controls', async () => {
  const h = makeHarness('src/modules/president/pages/president-activity-list.vue', [drafterRole]);
  await h.fire('onLoad', {});
  await flush();
  const html = await h.html();
  assert.equal(h.calls.windows.length, 0, 'must not call getSessionWindows without attendance powers');
  assert.doesNotMatch(html, /Org Team/);
  assert.doesNotMatch(html, /aria-label="Find student"/);
  assert.doesNotMatch(html, /aria-label="Blocks"/);
  assert.match(html, /Activity Drafter/);
  assert.doesNotMatch(html, /President dashboard/);
  assert.ok(h.calls.activities[0].org_id === 12);
  assert.equal(h.calls.activities[0].include_children, false);
});

test('Event Ops list reads attendance windows but hides Create Activity and Org Team', async () => {
  const h = makeHarness('src/modules/president/pages/president-activity-list.vue', [eventOpsRole]);
  await h.fire('onLoad', {});
  await flush();
  const html = await h.html();
  assert.ok(h.calls.windows.includes(501));
  assert.doesNotMatch(html, /aria-label="Create activity"/);
  assert.doesNotMatch(html, /Org Team/);
  assert.match(html, /aria-label="Find student"/);
});

test('Real president list shows Org Team chip and org switcher for multiple manageable orgs', async () => {
  const secondOrg = { ...presidentRole, org_id: 19, org_name: 'Robotics', powers: ['activity.read_internal', 'activity.create'] };
  const h = makeHarness('src/modules/president/pages/president-activity-list.vue', [presidentRole, secondOrg]);
  await h.fire('onLoad', {});
  await flush();
  let html = await h.html();
  assert.match(html, /Org Team/);
  assert.match(html, /Robotics/);
  h.state.openOrgTeam();
  assert.equal(h.calls.navigate.at(-1), '/modules/president/pages/org-team');
  await h.state.switchOrg(19);
  await flush();
  assert.equal(h.calls.activities.at(-1).org_id, 19);
});

test('Activity Drafter detail skips session windows and stats and hides publish and registration controls', async () => {
  const h = makeHarness('src/modules/president/pages/president-activity-detail.vue', [drafterRole]);
  await h.fire('onLoad', { activityId: 101 });
  await flush();
  const html = await h.html();
  assert.equal(h.calls.windows.length, 0);
  assert.equal(h.calls.stats.length, 0);
  assert.doesNotMatch(html, />Publish</);
  assert.match(html, />\+ Add session</);
  assert.match(html, /aria-label="Session actions"/);
  assert.doesNotMatch(html, />Registrations</);
  assert.doesNotMatch(html, />Attendance roster</);
  assert.doesNotMatch(html, /aria-label="More actions"/);
  assert.doesNotMatch(html, /<PresidentVolunteerManager/);
  assert.doesNotMatch(html, /Attendance isn’t available for your role\./);
  assert.doesNotMatch(html, /Start attendance|Open attendance|Show QR/);

  h.state.openSessionActions(h.state.sessions.value[0]);
  await flush();
  const sheetHtml = await h.html();
  assert.match(sheetHtml, />Edit session</);
  assert.match(sheetHtml, />Delete session</);
  assert.doesNotMatch(sheetHtml, /Session roles/);
});

test('Event Ops detail shows roster and volunteer controls but hides president-only and edit/publish controls', async () => {
  const h = makeHarness('src/modules/president/pages/president-activity-detail.vue', [eventOpsRole]);
  await h.fire('onLoad', { activityId: 101 });
  await flush();
  const html = await h.html();
  assert.ok(h.calls.windows.includes(501));
  assert.ok(h.calls.stats.length > 0);
  assert.match(html, />Registrations</);
  assert.match(html, />Attendance roster</);
  assert.doesNotMatch(html, /aria-label="More actions"/);
  assert.doesNotMatch(html, /<PresidentVolunteerManager/);
  assert.doesNotMatch(html, />Publish</);
  assert.doesNotMatch(html, />\+ Add session</);

  h.state.openSessionActions(h.state.sessions.value[0]);
  await flush();
  const sheetHtml = await h.html();
  assert.match(sheetHtml, /<PresidentVolunteerManager/);
  assert.match(sheetHtml, />Attendance windows</);
  assert.doesNotMatch(sheetHtml, />Edit session</);
  assert.doesNotMatch(sheetHtml, />Delete session</);
});

test('Real president detail shows publish, session editing, special checks and blocks', async () => {
  const h = makeHarness('src/modules/president/pages/president-activity-detail.vue', [presidentRole]);
  await h.fire('onLoad', { activityId: 101 });
  await flush();
  const html = await h.html();
  assert.match(html, />Publish</);
  assert.match(html, />\+ Add session</);
  assert.match(html, />Registrations</);
  assert.match(html, />Attendance roster</);
  assert.match(html, /aria-label="More actions"/);
  assert.doesNotMatch(html, /<PresidentVolunteerManager/);
  assert.doesNotMatch(html, />Special Checks</);
  assert.doesNotMatch(html, />Block students</);

  h.state.showMoreActions.value = true;
  await flush();
  const moreHtml = await h.html();
  assert.match(moreHtml, />Special Checks</);
  assert.match(moreHtml, />Block students</);
  h.state.showMoreActions.value = false;
  await flush();

  h.state.openSessionActions(h.state.sessions.value[0]);
  await flush();
  const sheetHtml = await h.html();
  assert.match(sheetHtml, /<PresidentVolunteerManager/);
  assert.match(sheetHtml, />Edit session</);
  assert.match(sheetHtml, />Delete session</);
});
