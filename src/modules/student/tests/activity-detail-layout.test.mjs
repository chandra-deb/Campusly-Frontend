import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { h } from 'vue';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

const pagePath = 'src/modules/student/pages/activity-detail.vue';

function activityDetail(overrides = {}) {
  return {
    id: 1,
    org_id: 1,
    org_name: 'Student Union',
    title: 'DAD Culture Beyond Borders',
    description: 'A cultural exchange event.',
    location: 'Student Center Hall A',
    category: 'Culture',
    type: 'GENERAL',
    entry_mode: 'REGISTERED',
    status: 'PUBLISHED',
    max_participants: 40,
    current_participants: 40,
    has_waitlist: true,
    waitlist_max: null,
    requires_approval: false,
    registration_open: '2099-12-01T09:00:00',
    registration_close: '2099-12-18T21:20:00',
    priority_departments: [],
    priority_academic_levels: [],
    priority_mode: 'NONE',
    allocation_finalized: false,
    priority_finalized_at: null,
    is_priority_activity: false,
    start_date: '2099-12-19T14:15:00',
    end_date: '2099-12-19T15:45:00',
    required_platform_for_competition: null,
    reviewer_emails: [],
    created_at: '2099-11-20T09:00:00',
    updated_at: '2099-11-20T09:00:00',
    sessions: [
      {
        id: 1,
        start_time: '2099-12-19T14:15:00',
        end_time: '2099-12-19T15:45:00',
        location: 'Student Center Hall A',
        status: 'SCHEDULED',
      },
    ],
    stamp_rules: [],
    registration_status: {
      user_state: 'NOT_REGISTERED',
      activity_state: 'CAPACITY_FULL',
      waitlist_position: null,
      actions: {
        can_register: false,
        can_apply: false,
        can_withdraw: false,
        can_join_waitlist: true,
        can_leave_waitlist: false,
      },
      deadlines: { withdrawal_deadline: null },
      is_pending: false,
      is_priority_activity: false,
      is_student_priority: false,
      final_position_at: null,
      allocation_finalized: false,
      priority_finalized_at: null,
      is_student_level_priority: false,
      used_member_invite: false,
      block_reason: null,
    },
    ...overrides,
  };
}

async function renderDetail(overrides) {
  const hh = pageHarness(pagePath, {
    '@/app/data/api/activities.api': {
      getActivityDetailForStudent: async () => activityDetail(overrides),
      leaveWaitlist: async () => {},
      registerForActivity: async () => {},
      withdrawFromActivity: async () => {},
      getRegistrationQuestionnaire: async () => ({}),
    },
    '@/app/store/auth.store': { useAuthStore: () => ({}) },
    '@/app/core/services/token.service': { getStoredUserEmail: () => null },
    '../components/application-form-modal.vue': { default: { setup: () => () => null } },
    '../components/team-registration-panel.vue': { default: { setup: () => () => h('div', { class: 'team-panel-stub' }) } },
  });
  await hh.fire('onLoad', { id: '1' });
  await flush();
  const html = await hh.html({
    ActivityReflectionsSection: { setup: () => () => h('div', { class: 'reflections-sentinel' }, 'Reflections') },
    ApplicationFormModal: { setup: () => () => null },
    'up-loading-page': { setup: () => () => null },
    'up-empty': { setup: () => () => null },
    'up-tag': { props: ['text'], setup: props => () => h('span', { class: 'tag' }, props.text) },
  });
  return { html, state: hh.state };
}

function cssBlock(source, selector) {
  const match = source.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{`));
  if (!match) return '';
  let depth = 1;
  let i = match.index + match[0].length;
  const start = i;
  while (i < source.length && depth > 0) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') depth -= 1;
    i += 1;
  }
  return source.slice(start, i - 1);
}

test('activity detail does not render writing reflections', async () => {
  const { html } = await renderDetail();
  assert.doesNotMatch(html, /reflections-sentinel/);
});

test('activity detail quick facts combine session date and time into one tile and include registration opens', async () => {
  const { html } = await renderDetail();
  assert.match(html, /class="facts-grid"/);
  assert.equal((html.match(/class="fact-item"/g) ?? []).length, 4);
  assert.equal((html.match(/class="fact-head"/g) ?? []).length, 4);
  assert.equal((html.match(/class="fact-label"/g) ?? []).length, 4);
  assert.equal((html.match(/class="fact-value"/g) ?? []).length, 4);
  assert.match(html, /class="fact-label">Next Session</);
  assert.doesNotMatch(html, /class="fact-label">Time</);
  assert.match(html, /class="fact-value">Dec 19, 2099</);
  assert.match(html, /class="fact-sub">2:15 PM - 3:45 PM</);
  assert.match(html, /class="fact-label">Capacity</);
  assert.match(html, /class="fact-sub">Waitlist Open</);
  assert.match(html, /class="fact-label">Registration Opens</);
  assert.match(html, /class="fact-label">Registration Closes</);
  assert.ok(html.indexOf('Registration Opens') < html.indexOf('Registration Closes'));
});

test('activity detail hides registration facts when the date is missing or the activity has ended', async () => {
  const noOpen = await renderDetail({ registration_open: null });
  assert.doesNotMatch(noOpen.html, /Registration Opens/);
  assert.match(noOpen.html, /Registration Closes/);

  const ended = await renderDetail({ end_date: '2000-01-01T00:00:00' });
  assert.doesNotMatch(ended.html, /Registration Opens/);
  assert.doesNotMatch(ended.html, /Registration Closes/);
});

test('activity detail hides the whole quick facts card when the activity has ended', async () => {
  const endedByDate = await renderDetail({ end_date: '2000-01-01T00:00:00' });
  assert.doesNotMatch(endedByDate.html, /Quick Facts/);
  assert.doesNotMatch(endedByDate.html, /class="facts-grid"/);

  const currentYear = new Date().getFullYear();
  const pastYear = currentYear - 2;
  const endedBySessions = await renderDetail({
    end_date: null,
    sessions: [
      {
        id: 1,
        start_time: `${pastYear}-12-18T14:15:00`,
        end_time: `${pastYear}-12-18T15:45:00`,
        location: 'Student Center Hall A',
        status: 'COMPLETED',
      },
      {
        id: 2,
        start_time: `${pastYear}-12-19T14:15:00`,
        end_time: `${pastYear}-12-19T15:45:00`,
        location: 'Student Center Hall A',
        status: 'COMPLETED',
      },
    ],
  });
  assert.doesNotMatch(endedBySessions.html, /Quick Facts/);
  assert.doesNotMatch(endedBySessions.html, /class="facts-grid"/);

  const upcomingBySessions = await renderDetail({ end_date: null });
  assert.match(upcomingBySessions.html, /Quick Facts/);
  assert.match(upcomingBySessions.html, /class="facts-grid"/);
});

test('activity detail hides the registration status card when the activity has ended', async () => {
  const active = await renderDetail();
  assert.match(active.html, /Registration Status/);

  const endedByDate = await renderDetail({ end_date: '2000-01-01T00:00:00' });
  assert.doesNotMatch(endedByDate.html, /Registration Status/);

  const currentYear = new Date().getFullYear();
  const pastYear = currentYear - 2;
  const endedBySessions = await renderDetail({
    end_date: null,
    sessions: [
      {
        id: 1,
        start_time: `${pastYear}-12-18T14:15:00`,
        end_time: `${pastYear}-12-18T15:45:00`,
        location: 'Student Center Hall A',
        status: 'COMPLETED',
      },
    ],
  });
  assert.doesNotMatch(endedBySessions.html, /Registration Status/);

  const completed = await renderDetail({
    end_date: null,
    registration_status: {
      ...activityDetail().registration_status,
      user_state: 'REGISTERED',
      activity_state: 'ACTIVITY_ENDED',
    },
  });
  assert.doesNotMatch(completed.html, /Registration Status/);
  assert.doesNotMatch(completed.html, /Quick Facts/);
});

test('activity detail swaps the participant title to Who Joined after the activity ends', async () => {
  const active = await renderDetail();
  assert.match(active.html, /Who’s Joining/);
  assert.doesNotMatch(active.html, /Who Joined/);

  const ended = await renderDetail({ end_date: '2000-01-01T00:00:00' });
  assert.match(ended.html, /Who Joined/);
  assert.doesNotMatch(ended.html, /Who’s Joining/);

  const completed = await renderDetail({
    end_date: null,
    registration_status: {
      ...activityDetail().registration_status,
      user_state: 'REGISTERED',
      activity_state: 'ACTIVITY_ENDED',
    },
  });
  assert.match(completed.html, /Who Joined/);
  assert.doesNotMatch(completed.html, /Who’s Joining/);
});

test('activity detail pluralizes session counts', async () => {
  const one = await renderDetail();
  assert.match(one.html, />1 Session</);
  assert.doesNotMatch(one.html, />1 Sessions</);

  const two = await renderDetail({
    sessions: [
      ...activityDetail().sessions,
      {
        id: 2,
        start_time: '2099-12-20T14:15:00',
        end_time: '2099-12-20T15:45:00',
        location: 'Student Center Hall A',
        status: 'SCHEDULED',
      },
    ],
  });
  assert.match(two.html, />2 Sessions</);
});

test('activity detail quick facts use a two-column grid with compact inline-label tiles', () => {
  const source = readFileSync(pagePath, 'utf8');
  const grid = cssBlock(source, '.facts-grid');
  assert.match(grid, /display:\s*grid/);
  assert.match(grid, /grid-template-columns:\s*repeat\(\s*2\s*,\s*minmax\(\s*0\s*,\s*1fr\s*\)\s*\)/);
  const head = cssBlock(source, '.fact-head');
  assert.match(head, /display:\s*flex/);
  assert.match(head, /align-items:\s*center/);
  const oddLast = cssBlock(source, '.fact-item:last-child:nth-child(odd)');
  assert.match(oddLast, /grid-column:\s*1\s*\/\s*-1/);
  for (const selector of ['.fact-copy', '.stamp-copy', '.timeline-content']) {
    const block = cssBlock(source, selector);
    assert.match(block, /display:\s*flex/, `${selector} must stack its text children`);
    assert.match(block, /flex-direction:\s*column/, `${selector} must stack its text children`);
  }
});

test('activity detail fact values use soft charcoal instead of near-black', () => {
  const source = readFileSync(pagePath, 'utf8');
  const value = cssBlock(source, '.fact-value');
  assert.match(value, /color:\s*#333333/i);
  assert.doesNotMatch(value, /color:\s*\$text-primary/);
});

test('activity detail hero has no overlapping decorative watermark', () => {
  const source = readFileSync(pagePath, 'utf8');
  assert.doesNotMatch(source, /hero-watermark/);
});
