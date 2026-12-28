import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { harness } from './social-harness.mjs';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

const teamActivity = {
  id: 1,
  org_id: 7,
  org_name: 'CS Club',
  title: 'Annual Hackathon 2099',
  type: 'COMPETITION',
  status: 'PUBLISHED',
  entry_mode: 'REGISTERED',
  registration_mode: 'TEAM',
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
  waitlist_max: null,
  start_date: '2026-12-30T14:00:00Z',
  end_date: '2026-12-30T18:00:00Z',
  related_roles: [],
};

test('discovery card shows team capacity counts instead of individual places', async () => {
  const html = await harness().render('modules/student/components/activity-discovery-card.vue', {
    activity: teamActivity,
    now: Date.parse('2026-11-16T09:00:00Z'),
  });
  assert.match(html, /Capacity 5\/12 teams · Waitlist 1\/3 teams/);
});

test('participants page shows a team capacity summary above individual members', async () => {
  const page = pageHarness('src/modules/student/pages/activity-participants.vue', {
    '@/app/data/repositories/student-activities.repository': {
      getStudentActivityParticipants: async () => ({
        activity_id: 1,
        activity_title: 'Annual Hackathon 2099',
        registration_mode: 'TEAM',
        capacity_unit: 'TEAM',
        max_teams: 12,
        max_waitlisted_teams: 3,
        confirmed_team_count: 5,
        waitlisted_team_count: 1,
        registered_member_count: 18,
        max_participants: null,
        participants: [],
        participant_count: 0,
        is_priority_activity: false,
        pending_priority: [],
        pending_priority_count: 0,
        waitlist_enabled: true,
        waitlist: [],
        waitlist_count: 0,
        available_spots: null,
        is_full: false,
      }),
    },
  });
  await page.fire('onLoad', { activityId: '1' });
  await flush();
  const html = await page.html({
    'up-loading-page': { setup: () => () => null },
    'up-empty': { setup: () => () => null },
  });
  assert.match(html, /Team capacity/);
  assert.match(html, /5 \/ 12 confirmed teams/);
  assert.match(html, /Waitlist: 1 \/ 3 waiting teams/);
  assert.match(html, /18 registered members/);
  assert.match(html, /Participants below are individual members\./);
});

test('home shows My teams entries loaded from student team registrations', async () => {
  const discovery = {
    preview: ref([]), loading: ref(false), error: ref(''), now: ref(Date.parse('2026-11-16T09:00:00Z')),
    load: async () => {}, setVisible: () => {},
  };
  const feed = {
    items: ref([]), loading: ref(false), error: ref(null), hasMore: ref(false), refreshError: ref(null),
    load: async () => {}, reset: () => {},
  };
  const access = {
    config: ref({ enabled: false }), loading: ref(false), error: ref(''), enabled: ref(false), canCompose: ref(false),
    load: async () => {}, reset: () => {},
  };
  const social = {
    canLike: ref(false), pending: ref({}), errors: ref({}),
    activity() {}, open() {}, profile() {}, like() {}, comment() {}, menu() {},
  };
  const page = pageHarness('src/modules/student/pages/home.vue', {
    '../composables/use-activity-discovery': { useActivityDiscovery: () => discovery },
    '@/modules/writing/composables/use-writing-feed': { useWritingFeed: () => feed },
    '@/modules/writing/composables/use-writing-access': { useWritingAccess: () => access },
    '@/modules/writing/composables/use-post-interactions': { usePostInteractions: () => social },
    '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false, rememberPresidentShortcut() {}, removePresidentShortcut() {} },
    '../composables/use-president-shortcut-tab': { usePresidentShortcutTab: () => ({ isVisible: ref(false), refresh: async () => {} }) },
    '@/app/store/auth.store': { useAuthStore: () => ({ user: ref({ id: 'u1', name: 'Aisha', user_type: 'STUDENT' }) }) },
    '../components/activity-strip.vue': {},
    '@/modules/writing/components/post-card.vue': {},
    '@/modules/writing/components/cursor-list-footer.vue': {},
    '@/modules/writing/components/writing-empty-state.vue': {},
    '@/modules/writing/components/post-composer-modal.vue': { default: { setup: () => () => null } },
    '@/modules/volunteer/composables/use-current-assignment': { useCurrentAssignment: () => ({ data: ref({ assignment: null }), load: async () => {} }) },
    '@/app/data/repositories/student-activities.repository': {
      getPublishedActivities: async () => [],
      getStudentActivityRegistrations: async () => ({
        registrations: [],
        team_registrations: [{
          team_id: 41,
          activity_id: 1,
          activity_title: 'Annual Hackathon 2099',
          name: 'Code Crushers',
          status: 'WAITLISTED',
          member_count: 3,
          queue_position: 2,
        }],
        total_registered: 0,
        total_waitlisted: 0,
        total_pending_priority: 0,
      }),
    },
    uni: {
      navigateTo() {}, pageScrollTo() {}, stopPullDownRefresh() {},
      getStorageSync: () => '', setStorageSync() {}, removeStorageSync() {},
    },
  });
  await page.fire('onShow');
  await flush();
  const html = await page.html({
    ActivityStrip: { setup: () => () => null },
    PostCard: { setup: () => () => null },
    CursorListFooter: { setup: () => () => null },
    WritingEmptyState: { setup: () => () => null },
    PostComposerModal: { setup: () => () => null },
    SessionRetryBanner: { setup: () => () => null },
    'up-tabbar': { setup: (_, { slots }) => () => (slots.default ? slots.default() : null) },
    'up-tabbar-item': { props: ['text'], setup: (props) => () => props.text },
  });
  assert.match(html, /My teams/);
  assert.match(html, /Code Crushers/);
  assert.match(html, /Annual Hackathon 2099/);
  assert.match(html, /Waitlisted/);
  assert.match(html, /Queue #2/);
});
