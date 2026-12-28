import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { h } from 'vue';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

const approvals = [];
const downloads = [];
const toasts = [];
let modalConfirm = true;
let previousActivitiesResponse = [];

const api = {
  getActivities: async () => previousActivitiesResponse,
  getActivityRegistrations: async (activityId) => ({
    activity_id: activityId,
    activity_title: 'Previous Walk',
    registration_mode: 'INDIVIDUAL',
    registrations: [{ id: 99, student_id: 7, student_name: 'Arjun Patel', student_university_id: '2023BD018', student_department: 'B.Des Communication', status: 'REGISTERED', registered_at: '2099-11-01T09:00:00Z', used_member_invite: false }],
    waitlist_entries: [],
    registered_count: 1,
  }),
  reviewRegistration: async (activityId, registrationId, payload) => {
    approvals.push({ activityId, registrationId, payload });
    return { success: true, message: 'ok', status: payload.is_approved ? 'REGISTERED' : 'REJECTED' };
  },
};

function baseSummary(overrides = {}) {
  return {
    activity_id: 101,
    activity_title: 'Campus Photography Walk',
    registration_mode: 'INDIVIDUAL',
    has_waitlist: true,
    max_participants: 40,
    waitlist_max: null,
    questionnaire_schema: {
      questions: [
        { id: 'q1', type: 'text', label: 'Why do you want to join this walk?', required: true },
        { id: 'q2', type: 'url', label: 'Portfolio or social link', required: false },
        { id: 'q3', type: 'boolean', label: 'Do you have your own camera?', required: true },
        { id: 'q4', type: 'single_choice', label: 'Preferred time', required: false, options: ['Morning', 'Evening'] },
      ],
    },
    registrations: [
      {
        id: 1,
        student_id: 7,
        student_name: 'Arjun Patel',
        student_university_id: '2023BD018',
        student_department: 'B.Des Communication',
        status: 'PENDING_APPROVAL',
        registered_at: '2099-12-11T09:30:00Z',
        questionnaire_answers: {
          q1: 'I shoot street photography.',
          q2: 'behance.net/arjunpatel',
          q3: true,
          q4: 'Morning',
        },
        used_member_invite: false,
      },
      {
        id: 2,
        student_id: 8,
        student_name: 'Meera Krishnan',
        student_university_id: '2022CS1042',
        student_department: 'B.Tech CSE',
        status: 'REGISTERED',
        registered_at: '2099-12-10T16:12:00Z',
        questionnaire_answers: {},
        used_member_invite: false,
      },
      {
        id: 4,
        student_id: 10,
        student_name: 'Nikhil Rao',
        student_university_id: '2022ME118',
        student_department: 'B.Tech Mechanical',
        status: 'REJECTED',
        registered_at: '2099-12-10T12:20:00Z',
        questionnaire_answers: {},
        used_member_invite: false,
      },
    ],
    waitlist_entries: [
      {
        id: 3,
        student_id: 9,
        student_name: 'Sanya Kapoor',
        student_university_id: '2024DS077',
        student_department: 'B.Sc Data Science',
        position: 2,
        status: 'WAITLIST',
        joined_at: '2099-12-11T10:02:00Z',
      },
    ],
    pending_priority_count: 0,
    allocation_finalized: false,
    priority_finalized_at: null,
    final_position_at: null,
    registered_count: 1,
    withdrawn_count: 0,
    cancelled_count: 0,
    waitlist_count: 1,
    available_spots: 39,
    max_teams: null,
    team_size_min: null,
    team_size_max: null,
    team_grace_seconds: null,
    confirmed_team_count: 0,
    waitlisted_team_count: 0,
    registered_member_count: 0,
    capacity_unit: 'PERSON',
    ...overrides,
  };
}

function mountManager(props = {}) {
  const overrides = {
    '@/app/data/api/activities.api': api,
    '@/app/data/api/http.client': {
      ApiError: class ApiError extends Error {
        constructor(message, statusCode, data) {
          super(message);
          this.statusCode = statusCode;
          this.data = data;
        }
      },
    },
    '@/app/core/utils/priority-registration': {
      ACADEMIC_LEVEL_LABELS: { BACHELOR: "Bachelor's", MASTER: "Master's", PHD: 'PhD' },
    },
    '@/app/core/utils/csv': {
      downloadCsv: (filename, rows) => downloads.push({ filename, rows }),
    },
    '../composables/use-president-org': {
      handlePresidentApiError: async () => false,
    },
    uni: {
      showToast: (options) => toasts.push(options),
      showModal: (options) => {
        if (modalConfirm) options.success?.({ confirm: true, cancel: false });
        else options.success?.({ confirm: false, cancel: true });
      },
    },
  };
  const hh = pageHarness(
    'src/modules/president/components/individual-registration-manager.vue',
    overrides,
    {
      activityId: 101,
      summary: baseSummary(),
      canReview: true,
      presidentContext: true,
      showExport: true,
      organizationId: 12,
      activityStatus: 'PUBLISHED',
      requiresApproval: true,
      ...props,
    },
  );
  return hh;
}

async function render(hh) {
  return hh.html({
    'up-empty': {
      props: ['text'],
      setup: (props) => () => h('div', { class: 'empty' }, props.text),
    },
    'up-textarea': {
      props: ['modelValue', 'placeholder'],
      setup: (props) => () => h('textarea', { placeholder: props.placeholder }, props.modelValue ?? ''),
    },
  });
}

test('individual roster shows capacity, status counts, profile cards and actions', async () => {
  const hh = mountManager();
  await hh.fire('mount');
  await flush();
  const html = await render(hh);

  assert.match(html, /Campus Photography Walk/);
  assert.match(html, /PUBLISHED/);
  assert.match(html, /Individual/);
  assert.match(html, /Approval required/);
  assert.match(html, /Waitlist on/);
  assert.match(html, /capacity-value[^>]*>1</);
  assert.match(html, /of 40 seats filled/);
  assert.match(html, /39 seats left/);
  assert.match(html, /Review pending/);
  assert.match(html, /Export CSV/);
  assert.match(html, /Filter/);

  assert.match(html, /All \(4\)/);
  assert.match(html, /Registered \(1\)/);
  assert.match(html, /Pending \(1\)/);
  assert.match(html, /Waitlist \(1\)/);
  assert.match(html, /Rejected \(1\)/);

  assert.match(html, /Arjun Patel/);
  assert.match(html, /Meera Krishnan/);
  assert.match(html, /Nikhil Rao/);
  assert.match(html, /Sanya Kapoor/);
  assert.match(html, /Waitlist #2/);
  assert.match(html, /B\.Des Communication · 2023BD018/);
  assert.match(html, /Applied [A-Z][a-z]{2} \d{1,2},/);
  assert.match(html, /Registered [A-Z][a-z]{2} \d{1,2},/);
  assert.match(html, /Rejected [A-Z][a-z]{2} \d{1,2},/);
  assert.match(html, /Joined waitlist [A-Z][a-z]{2} \d{1,2},/);
  assert.match(html, /4 questionnaire answers/);
  assert.match(html, /reg-card-pending/);
  assert.match(html, /4 registrations/);
  assert.doesNotMatch(html, /Team controls/);
  assert.doesNotMatch(html, /Schedule correction/);
  assert.doesNotMatch(html, /Session ID/);
});

test('review pending switches to the pending queue and clears active filters', async () => {
  const hh = mountManager();
  await hh.fire('mount');
  await flush();
  hh.state.toggleYear('2022');
  assert.equal(hh.state.filteredRows.value.length, 2);
  hh.state.reviewPending();
  assert.equal(hh.state.activeTab.value, 'PENDING_APPROVAL');
  assert.equal(hh.state.hasActiveFilters.value, false);
  assert.equal(hh.state.filteredRows.value.length, 1);
  assert.equal(hh.state.filteredRows.value[0].data.student_name, 'Arjun Patel');
});

test('filter sheet filters by year and questionnaire answers', async () => {
  previousActivitiesResponse = [{ id: 102, title: 'Previous Walk', start_date: '2099-11-01T09:00:00Z' }];
  const hh = mountManager();
  await hh.fire('mount');
  await flush();
  assert.equal(hh.state.previousActivities.value.length, 1);
  hh.state.openFilter();
  assert.equal(hh.state.filterVisible.value, true);
  assert.equal(hh.state.hasActiveFilters.value, false);
  let html = await render(hh);
  assert.match(html, /Filter registrations/);
  assert.match(html, /Previous activity registrations/);
  assert.match(html, /Previous Walk/);
  assert.match(html, /Why do you want to join this walk\?/);
  assert.match(html, /Portfolio or social link/);
  assert.match(html, /placeholder="Search why do you want to join this walk\?\.\.\."/);
  assert.equal((html.match(/class="filter-input-wrap"/g) || []).length, 2);

  hh.state.onFilterInput('q4', '');
  assert.equal(hh.state.hasActiveFilters.value, false);

  hh.state.toggleYear('2023');
  hh.state.applyFilters();
  assert.equal(hh.state.filterVisible.value, false);
  assert.equal(hh.state.hasActiveFilters.value, true);
  assert.equal(hh.state.filteredRows.value.length, 1);
  assert.equal(hh.state.filteredRows.value[0].data.student_name, 'Arjun Patel');
  html = await render(hh);
  assert.match(html, /Filtered/);
  assert.match(html, /1 matching/);

  hh.state.clearFilters();
  assert.equal(hh.state.hasActiveFilters.value, false);
  assert.equal(hh.state.filteredRows.value.length, 4);

  hh.state.onFilterInput('q4', 'Evening');
  assert.equal(hh.state.filteredRows.value.length, 0);
  hh.state.clearFilters();
  hh.state.onFilterInput('q4', 'Morning');
  assert.equal(hh.state.filteredRows.value.length, 1);
  hh.state.clearFilters();
});

test('previous activity matching filters the roster', async () => {
  previousActivitiesResponse = [{ id: 102, title: 'Previous Walk', start_date: '2099-11-01T09:00:00Z' }];
  const hh = mountManager();
  await hh.fire('mount');
  await flush();
  hh.state.togglePreviousActivity(102);
  await flush();
  assert.equal(hh.state.selectedPreviousActivityIds.value.length, 1);
  assert.equal(hh.state.hasActiveFilters.value, true);
  assert.equal(hh.state.filteredRows.value.length, 1);
  assert.equal(hh.state.filteredRows.value[0].data.student_name, 'Arjun Patel');
});

test('review sheet shows answers, submits approval with note and emits change', async () => {
  approvals.length = 0;
  toasts.length = 0;
  const hh = mountManager();
  await hh.fire('mount');
  await flush();
  hh.state.openReview(1);
  assert.equal(hh.state.showReviewSheet.value, true);
  let html = await render(hh);
  assert.match(html, /Review application/);
  assert.match(html, /Arjun Patel/);
  assert.match(html, /B\.Des Communication · 2023BD018/);
  assert.match(html, /Questionnaire answers/);
  assert.match(html, /Why do you want to join this walk\?/);
  assert.match(html, /I shoot street photography\./);
  assert.match(html, /behance\.net\/arjunpatel/);
  assert.match(html, /qa-choice selected[^>]*><text>Morning/);
  assert.match(html, /Review note/);
  assert.match(html, /Approving confirms a seat · 2 \/ 40 after approval/);
  assert.match(html, /review-btn-approve/);
  assert.match(html, /review-btn-reject/);

  hh.state.reviewNote.value = '  Great portfolio  ';
  hh.state.handleApprove();
  await flush();
  assert.equal(approvals.length, 1);
  assert.deepEqual(approvals[0], {
    activityId: 101,
    registrationId: 1,
    payload: { is_approved: true, review_note: 'Great portfolio' },
  });
  assert.equal(hh.state.showReviewSheet.value, false);
  assert.equal(hh.state.reviewSubmitting.value, false);
  assert.equal(toasts.at(-1)?.title, 'Application approved');

  hh.state.openReview(1);
  hh.state.reviewNote.value = '';
  modalConfirm = true;
  hh.state.handleReject();
  await flush();
  assert.equal(approvals.length, 2);
  assert.equal(approvals[1].payload.is_approved, false);
  assert.equal(approvals[1].payload.review_note, undefined);
  assert.equal(hh.state.showReviewSheet.value, false);
  assert.equal(toasts.at(-1)?.title, 'Application rejected');
});

test('non-pending registrations open a read-only details sheet', async () => {
  const hh = mountManager();
  await hh.fire('mount');
  await flush();
  hh.state.openReview(2);
  const html = await render(hh);
  assert.match(html, /Registration details/);
  assert.match(html, /Meera Krishnan/);
  assert.match(html, /Questionnaire answers/);
  assert.doesNotMatch(html, /Review note/);
  assert.doesNotMatch(html, /review-btn-approve/);
  assert.doesNotMatch(html, /review-btn-reject/);
  assert.match(html, /review-btn-ghost/);
});

test('export includes registered students only and hides without the export flag', async () => {
  downloads.length = 0;
  const hh = mountManager();
  await hh.fire('mount');
  await flush();
  hh.state.exportRegisteredCsv();
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].filename, 'Campus Photography Walk-registered-students');
  assert.deepEqual(downloads[0].rows, [
    ['S.No', 'Name', 'ID', 'Department'],
    [1, 'Meera Krishnan', '2022CS1042', 'B.Tech CSE'],
  ]);

  const reviewer = mountManager({ showExport: false, presidentContext: false, organizationId: null });
  await reviewer.fire('mount');
  await flush();
  const html = await render(reviewer);
  assert.match(html, /Review pending/);
  assert.doesNotMatch(html, /Export CSV/);
});

test('priority allocation rosters hide review action and keep read-only priority tabs', async () => {
  const summary = baseSummary({
    final_position_at: '2099-12-20T10:00:00Z',
    pending_priority_count: 1,
    registrations: [
      {
        id: 11,
        student_id: 21,
        student_name: 'Aarav Rao',
        student_university_id: '2023CS201',
        student_department: 'CST',
        status: 'PENDING_PRIORITY',
        registered_at: '2099-12-12T09:00:00Z',
        questionnaire_answers: {},
        used_member_invite: false,
      },
      {
        id: 12,
        student_id: 22,
        student_name: 'Diya Nair',
        student_university_id: '2023CS202',
        student_department: 'CST',
        status: 'NOT_SELECTED',
        registered_at: '2099-12-12T09:05:00Z',
        questionnaire_answers: {},
        used_member_invite: false,
      },
    ],
    waitlist_entries: [],
    registered_count: 0,
    waitlist_count: 0,
  });
  const hh = mountManager({ summary });
  await hh.fire('mount');
  await flush();
  const html = await render(hh);
  assert.match(html, /Allocation pending \(1\)/);
  assert.match(html, /Not selected \(1\)/);
  assert.doesNotMatch(html, /Review pending/);
  assert.equal(hh.state.activeTab.value, 'PENDING_PRIORITY');
  assert.equal(hh.state.filteredRows.value.length, 1);
  hh.state.openReview(11);
  assert.equal(hh.state.showReviewSheet.value, false);
});

test('individual manager CSS stays inside narrow mobile viewports', () => {
  const source = readFileSync('src/modules/president/components/individual-registration-manager.vue', 'utf8');
  assert.match(source, /\.manager\s*\{[^}]*max-width:\s*100%/);
  assert.match(source, /\.manager\s*\{[^}]*min-width:\s*0/);
  assert.match(source, /@media screen and \(max-width:\s*360px\)/);
  assert.match(source, /overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(source, /document\./);
});
