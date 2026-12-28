<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import {
  getActivities,
  getActivityRegistrations,
  reviewRegistration,
} from '@/app/data/api/activities.api';
import { getActivityDetailForPresident } from '@/app/data/api/president.api';
import { ApiError } from '@/app/data/api/http.client';
import { ACADEMIC_LEVEL_LABELS } from '@/app/core/utils/priority-registration';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { canAdministerTeams, type ActivityDetailWithSessions } from '@/app/data/models/president.models';
import type {
  ActivitySummary,
  ActivityRegistrationsResponse,
  ActivityRegistrationInfo,
  ActivityWaitlistInfo,
  QuestionnaireQuestion,
} from '@/app/data/models/activity.models';
import TeamRegistrationManager from '@/modules/president/components/team-registration-manager.vue';
import {
  bounceOutOfPresidentArea,
  handlePresidentApiError,
  usePresidentOrg,
} from '@/modules/president/composables/use-president-org';

type TabKey = 'PENDING_PRIORITY' | 'NOT_SELECTED' | 'PENDING_APPROVAL' | 'REGISTERED' | 'REJECTED' | 'WAITLIST' | 'ALL';
type PreviousRegistrationMode = 'ANY' | 'ALL' | 'NONE';
type DisplayRow =
  | { kind: 'registration'; data: ActivityRegistrationInfo }
  | { kind: 'waitlist'; data: ActivityWaitlistInfo };

const activityId = ref<number | null>(null);
const queryParentActivityId = ref<number | null>(null);
const activityMeta = ref<ActivityDetailWithSessions | null>(null);
const presidentContext = ref(false);
const teamManager = ref<InstanceType<typeof TeamRegistrationManager> | null>(null);
const isLoading = ref(true);
const isRefreshing = ref(false);
const errorMessage = ref('');
const data = ref<ActivityRegistrationsResponse | null>(null);
const activeTab = ref<TabKey>('PENDING_APPROVAL');
let initialTabSelected = false;
const filterVisible = ref(false);
const filterValues = ref<Record<string, unknown>>({});
const selectedYears = ref<string[]>([]);
const filterVersion = ref(0);
const selectedRegistrationId = ref<number | null>(null);
const showReviewModal = ref(false);
const reviewSubmitting = ref(false);
const reviewError = ref('');
const reviewNote = ref('');
const previousActivities = ref<ActivitySummary[]>([]);
const selectedPreviousActivityIds = ref<number[]>([]);
const previousRegistrationMode = ref<PreviousRegistrationMode>('ANY');
const previousRegistrantsByActivity = ref<Record<string, Set<number>>>({});
const previousRegistrationLoading = ref(false);
const previousRegistrationError = ref('');
let previousRegistrationRequestSequence = 0;
const { load: loadPresidentOrg, org: presidentOrg, hasPower } = usePresidentOrg();
const canReview = computed(() => !presidentContext.value || hasPower('registration.review'));
const canAdministerTeamAdmin = computed(() => presidentContext.value && canAdministerTeams(presidentOrg.value));
const teamParentActivityId = computed(() =>
  activityMeta.value?.parent_activity_id ?? queryParentActivityId.value ?? null,
);
const teamSessions = computed(() => activityMeta.value?.sessions ?? []);

const isPriorityAllocation = computed(() => Boolean(data.value?.final_position_at));
const tabs = computed<{ key: TabKey; label: string }[]>(() => [
  ...(isPriorityAllocation.value ? [
    { key: 'PENDING_PRIORITY' as const, label: 'Allocation pending' },
    { key: 'NOT_SELECTED' as const, label: 'Not selected' },
  ] : [
    { key: 'PENDING_APPROVAL' as const, label: 'Pending review' },
    { key: 'REJECTED' as const, label: 'Rejected' },
  ]),
  { key: 'REGISTERED', label: 'Registered' },
  { key: 'WAITLIST', label: 'Waitlist' },
  { key: 'ALL', label: 'All' },
]);

const schemaQuestions = computed<QuestionnaireQuestion[]>(
  () => data.value?.questionnaire_schema?.questions ?? [],
);

const allRegistrations = computed(() => data.value?.registrations ?? []);
const allWaitlist = computed(() => data.value?.waitlist_entries ?? []);

const pendingCount = computed(
  () => allRegistrations.value.filter((r) => r.status === 'PENDING_APPROVAL').length,
);
const registeredCount = computed(() => data.value?.registered_count ?? 0);
const rejectedCount = computed(
  () => allRegistrations.value.filter((r) => r.status === 'REJECTED').length,
);
const waitlistCount = computed(() => data.value?.waitlist_count ?? 0);
const hasPreviousRegistrationFilter = computed(() => selectedPreviousActivityIds.value.length > 0);

const tabCounts: Record<TabKey, ReturnType<typeof computed>> = {
  PENDING_APPROVAL: pendingCount,
  PENDING_PRIORITY: computed(() => data.value?.pending_priority_count ?? 0),
  NOT_SELECTED: computed(() => allRegistrations.value.filter(r => r.status === 'NOT_SELECTED').length),
  REGISTERED: registeredCount,
  REJECTED: rejectedCount,
  WAITLIST: waitlistCount,
  ALL: computed(() => allRegistrations.value.length + allWaitlist.value.length),
};

function universityYear(universityId: string | null | undefined): string | null {
  if (!universityId) return null;
  const year = universityId.trim().slice(0, 4);
  return /^\d{4}$/.test(year) ? year : null;
}

const availableYears = computed<string[]>(() => {
  const years = new Set<string>();
  for (const row of [...allRegistrations.value, ...allWaitlist.value]) {
    const year = universityYear(row.student_university_id);
    if (year) years.add(year);
  }
  return [...years].sort((a, b) => b.localeCompare(a));
});

function matchesFilters(
  answers: Record<string, unknown> | undefined,
  universityId: string | null | undefined,
): boolean {
  if (selectedYears.value.length) {
    const year = universityYear(universityId);
    if (!year || !selectedYears.value.includes(year)) return false;
  }

  const filters = filterValues.value;
  const keys = Object.keys(filters);
  if (!keys.length) return true;

  return keys.every((qId) => {
    const filterVal = filters[qId];
    if (filterVal === undefined || filterVal === null || filterVal === '') return true;

    const answerVal = answers?.[qId];
    if (answerVal === undefined || answerVal === null) return false;

    const question = schemaQuestions.value.find((q) => q.id === qId);
    if (!question) return true;

    switch (question.type) {
      case 'text':
      case 'url':
        return String(answerVal).toLowerCase().includes(String(filterVal).toLowerCase());
      case 'single_choice':
        return String(answerVal) === String(filterVal);
      case 'multiple_choice': {
        const selected = filterVal as string[];
        if (!selected.length) return true;
        const answerArr = Array.isArray(answerVal) ? answerVal : [];
        return selected.every((s) => answerArr.includes(s));
      }
      case 'boolean':
        return String(answerVal) === String(filterVal);
      case 'number': {
        const range = filterVal as { min?: number; max?: number };
        const num = Number(answerVal);
        if (!Number.isFinite(num)) return false;
        if (range.min !== undefined && range.min !== null && num < range.min) return false;
        if (range.max !== undefined && range.max !== null && num > range.max) return false;
        return true;
      }
      default:
        return true;
    }
  });
}

function matchesPreviousRegistrations(studentId: number): boolean {
  const selectedIds = selectedPreviousActivityIds.value;
  if (!selectedIds.length) return true;

  const matchedCount = selectedIds.filter((activityId) => {
    return previousRegistrantsByActivity.value[String(activityId)]?.has(studentId) ?? false;
  }).length;

  if (previousRegistrationMode.value === 'ALL') return matchedCount === selectedIds.length;
  if (previousRegistrationMode.value === 'NONE') return matchedCount === 0;
  return matchedCount > 0;
}

const filteredRows = computed<DisplayRow[]>(() => {
  const tab = activeTab.value;
  let rows: DisplayRow[] = [];

  if (tab === 'WAITLIST') {
    rows = allWaitlist.value.map((w) => ({ kind: 'waitlist' as const, data: w }));
  } else {
    let filtered = allRegistrations.value;
    if (tab !== 'ALL') {
      filtered = filtered.filter((r) => r.status === tab);
    }
    rows = filtered.map((r) => ({ kind: 'registration' as const, data: r }));
    if (tab === 'ALL') {
      rows.push(...allWaitlist.value.map((w) => ({ kind: 'waitlist' as const, data: w })));
    }
  }

  return rows.filter((row) => {
    return matchesPreviousRegistrations(row.data.student_id)
      && matchesFilters(row.data.questionnaire_answers, row.data.student_university_id);
  });
});

const emptyText = computed(() => {
  const tabLabel = tabs.value.find((t) => t.key === activeTab.value)?.label ?? '';
  if (hasActiveFilters.value) {
    return `No results match the current filters`;
  }
  return `No ${tabLabel.toLowerCase()} registrations found`;
});

const hasActiveFilters = computed(
  () => Object.keys(filterValues.value).length > 0
    || selectedYears.value.length > 0
    || hasPreviousRegistrationFilter.value,
);

function parseActivityId(query: Record<string, unknown>): number | null {
  const raw = query.activityId ?? query.id;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw > 0 ? raw : null;
  if (typeof raw === 'string') {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

async function loadActivityMeta() {
  const id = activityId.value;
  if (!id) return;
  try {
    const detail = await getActivityDetailForPresident(id);
    if (activityId.value === id) activityMeta.value = detail;
  } catch {
    // Team management still works without optional session metadata.
  }
}

async function loadRegistrations(showLoading = true) {
  if (!activityId.value) {
    errorMessage.value = 'Missing activity id';
    isLoading.value = false;
    return;
  }
  if (showLoading) isLoading.value = true;
  errorMessage.value = '';
  try {
    data.value = await getActivityRegistrations(activityId.value);
    if (!initialTabSelected) {
      activeTab.value = isPriorityAllocation.value ? 'PENDING_PRIORITY' : 'PENDING_APPROVAL';
      initialTabSelected = true;
    }
    if (data.value?.registration_mode === 'TEAM') void loadActivityMeta();
  } catch (error) {
    if (presidentContext.value && await handlePresidentApiError(error)) return;
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load registrations';
  } finally {
    isLoading.value = false;
  }
}

async function loadPreviousActivities() {
  if (!presidentContext.value || !presidentOrg.value || !activityId.value) return;

  previousRegistrationError.value = '';
  try {
    const activities = await getActivities({
      org_id: presidentOrg.value.orgId,
      status: 'PUBLISHED',
      limit: 20,
    });
    previousActivities.value = activities
      .filter((activity) => activity.id !== activityId.value)
      .sort((a, b) => String(b.start_date ?? '').localeCompare(String(a.start_date ?? '')))
      .slice(0, 10);
  } catch (error) {
    if (presidentContext.value && await handlePresidentApiError(error)) return;
    previousRegistrationError.value = error instanceof Error
      ? error.message
      : 'Failed to load previous activities';
  }
}

async function loadPreviousRegistrations() {
  const requestSequence = ++previousRegistrationRequestSequence;
  const selectedIds = selectedPreviousActivityIds.value;
  if (!selectedIds.length) {
    previousRegistrantsByActivity.value = {};
    previousRegistrationError.value = '';
    previousRegistrationLoading.value = false;
    return;
  }

  previousRegistrationLoading.value = true;
  previousRegistrationError.value = '';
  try {
    const responses = await Promise.all(
      selectedIds.map((selectedId) => getActivityRegistrations(selectedId, 'REGISTERED')),
    );
    if (requestSequence !== previousRegistrationRequestSequence) return;
    previousRegistrantsByActivity.value = Object.fromEntries(
      selectedIds.map((selectedId, index) => [
        String(selectedId),
        new Set((responses[index]?.registrations ?? []).map((registration) => registration.student_id)),
      ]),
    );
  } catch (error) {
    if (requestSequence !== previousRegistrationRequestSequence) return;
    previousRegistrantsByActivity.value = {};
    if (presidentContext.value && await handlePresidentApiError(error)) return;
    previousRegistrationError.value = error instanceof Error
      ? error.message
      : 'Failed to load previous registrations';
  } finally {
    if (requestSequence === previousRegistrationRequestSequence) {
      previousRegistrationLoading.value = false;
    }
  }
}

function handleRefresh() {
  isRefreshing.value = true;
  void Promise.all([loadRegistrations(false), teamManager.value?.reload(), loadActivityMeta()]).finally(() => {
    isRefreshing.value = false;
    uni.stopPullDownRefresh();
  });
}

function openHostActivity(hostActivityId: number) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL)}?activityId=${hostActivityId}`,
  });
}

function selectTab(key: TabKey) {
  activeTab.value = key;
}

function openFilter() {
  filterVisible.value = true;
}

function closeFilter() {
  filterVisible.value = false;
}

function clearFilters() {
  filterValues.value = {};
  selectedYears.value = [];
  previousRegistrationRequestSequence++;
  selectedPreviousActivityIds.value = [];
  previousRegistrationMode.value = 'ANY';
  previousRegistrantsByActivity.value = {};
  previousRegistrationLoading.value = false;
  previousRegistrationError.value = '';
  filterVersion.value++;
}

function applyFilters() {
  filterVisible.value = false;
}

function openReview(regId: number) {
  if (!canReview.value) return;
  const registration = allRegistrations.value.find(reg => reg.id === regId);
  if (isPriorityAllocation.value || !registration || ['PENDING_PRIORITY', 'NOT_SELECTED'].includes(registration.status)) return;
  selectedRegistrationId.value = regId;
  reviewError.value = '';
  showReviewModal.value = true;
}

function closeReview() {
  showReviewModal.value = false;
  selectedRegistrationId.value = null;
  reviewError.value = '';
  reviewNote.value = '';
}

function handleApprove() {
  if (!canReview.value) return;
  void handleReview(true, reviewNote.value || undefined);
}

function handleReject() {
  if (!canReview.value) return;
  uni.showModal({
    title: 'Confirm Rejection',
    content: 'Are you sure you want to reject this application?',
    success: (res) => {
      if (res.confirm) {
        void handleReview(false, reviewNote.value || undefined);
      }
    },
  });
}

async function handleReview(isApproved: boolean, reviewNote?: string) {
  if (!canReview.value || !activityId.value || selectedRegistrationId.value === null) return;
  reviewSubmitting.value = true;
  reviewError.value = '';
  try {
    await reviewRegistration(activityId.value, selectedRegistrationId.value, {
      is_approved: isApproved,
      review_note: reviewNote || undefined,
    });
    showReviewModal.value = false;
    selectedRegistrationId.value = null;
    uni.showToast({
      title: isApproved ? 'Application approved' : 'Application rejected',
      icon: 'success',
    });
    void loadRegistrations();
  } catch (error) {
    if (presidentContext.value && await handlePresidentApiError(error)) return;
    reviewError.value = error instanceof ApiError ? error.message : 'Failed to submit review';
  } finally {
    reviewSubmitting.value = false;
  }
}

function avatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length >= 2) return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function avatarColor(name: string): string {
  const palette = ['#E63946', '#FF8C42', '#FFD700', '#4CAF50', '#2196F3', '#722ED1', '#13C2C2'];
  const code = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return palette[code % palette.length] ?? '#E63946';
}

function formatTimestamp(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

function statusBadgeStyle(status: string) {
  switch (status) {
    case 'PENDING_PRIORITY':
    case 'PENDING_APPROVAL': return 'badge-pending';
    case 'REGISTERED': return 'badge-registered';
    case 'NOT_SELECTED':
    case 'REJECTED': return 'badge-rejected';
    case 'WITHDRAWN': return 'badge-withdrawn';
    case 'CANCELLED': return 'badge-cancelled';
    default: return '';
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case 'PENDING_PRIORITY': return 'Pending allocation';
    case 'NOT_SELECTED': return 'Not selected';
    case 'PENDING_APPROVAL': return 'Pending review';
    case 'REGISTERED': return 'Registered';
    case 'REJECTED': return 'Rejected';
    case 'WITHDRAWN': return 'Withdrawn';
    case 'CANCELLED': return 'Cancelled';
    default: return status;
  }
}

function rowStatus(row: DisplayRow): string {
  if (row.kind === 'waitlist') return `Waitlist #${row.data.position}`;
  return statusLabel(row.data.status);
}

function rowTimestamp(row: DisplayRow): string {
  if (row.kind === 'waitlist') return row.data.joined_at;
  return row.data.registered_at;
}

function rowId(row: DisplayRow): number {
  return row.data.id;
}

function rowHasAnswers(row: DisplayRow): boolean {
  const answers = row.kind === 'registration' ? row.data.questionnaire_answers : row.data.questionnaire_answers;
  return !!answers && Object.keys(answers).length > 0;
}

function initFilterValue(question: QuestionnaireQuestion): unknown {
  switch (question.type) {
    case 'multiple_choice': return [];
    case 'number': return {};
    default: return '';
  }
}

function resetFilterValue(question: QuestionnaireQuestion) {
  filterValues.value[question.id] = initFilterValue(question);
}

function getFilterValue(question: QuestionnaireQuestion): unknown {
  if (!(question.id in filterValues.value)) {
    filterValues.value[question.id] = initFilterValue(question);
  }
  return filterValues.value[question.id];
}

function onFilterInput(questionId: string, value: unknown) {
  filterValues.value[questionId] = value;
}

function toggleYear(year: string) {
  selectedYears.value = selectedYears.value.includes(year)
    ? selectedYears.value.filter((y) => y !== year)
    : [...selectedYears.value, year];
}

function togglePreviousActivity(activityIdToToggle: number) {
  selectedPreviousActivityIds.value = selectedPreviousActivityIds.value.includes(activityIdToToggle)
    ? selectedPreviousActivityIds.value.filter((id) => id !== activityIdToToggle)
    : [...selectedPreviousActivityIds.value, activityIdToToggle];
  void loadPreviousRegistrations();
}

function isPreviousActivitySelected(activityIdToCheck: number): boolean {
  return selectedPreviousActivityIds.value.includes(activityIdToCheck);
}

function formatActivityDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function isYearSelected(year: string): boolean {
  return selectedYears.value.includes(year);
}

function onFilterMultiToggle(questionId: string, option: string, checked: boolean) {
  const current: string[] = Array.isArray(filterValues.value[questionId])
    ? (filterValues.value[questionId] as string[])
    : [];
  if (checked) {
    if (!current.includes(option)) {
      filterValues.value[questionId] = [...current, option];
    }
  } else {
    filterValues.value[questionId] = current.filter((o) => o !== option);
  }
}

function isMultiSelected(questionId: string, option: string): boolean {
  const current = filterValues.value[questionId];
  return Array.isArray(current) && current.includes(option);
}

function onFilterNumberInput(questionId: string, field: 'min' | 'max', value: string) {
  const current = { ...((filterValues.value[questionId] as Record<string, unknown>) || {}) };
  if (value === '') {
    delete current[field];
  } else {
    current[field] = Number(value);
  }
  filterValues.value[questionId] = current;
}

onLoad(async (query = {}) => {
  presidentContext.value = query.context === 'president';
  if (presidentContext.value && !await loadPresidentOrg()) {
    bounceOutOfPresidentArea();
    return;
  }

  const parsed = parseActivityId(query as Record<string, unknown>);
  activityId.value = parsed;
  const parentRaw = (query as Record<string, unknown>).parentActivityId;
  const parsedParent = typeof parentRaw === 'number' ? parentRaw : Number(parentRaw);
  queryParentActivityId.value = Number.isFinite(parsedParent) && parsedParent > 0 ? parsedParent : null;
  if (!parsed) {
    isLoading.value = false;
    errorMessage.value = 'Missing activity id';
    return;
  }
  void Promise.all([loadRegistrations(), loadPreviousActivities()]);
});

onPullDownRefresh(handleRefresh);
</script>

<template>
  <view class="page">
    <up-loading-page :loading="isLoading" loading-text="Loading registrations" />

    <view v-if="!isLoading && errorMessage && !data" class="state-card">
      <text class="state-title">Failed to load</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadRegistrations">Try Again</up-button>
    </view>

    <view v-else-if="!isLoading && data?.registration_mode === 'TEAM' && activityId" class="content-wrap">
      <TeamRegistrationManager
        ref="teamManager"
        :activity-id="activityId"
        :summary="data"
        :parent-activity-id="teamParentActivityId"
        :activity-status="activityMeta?.status ?? null"
        :sessions="teamSessions"
        :can-administer="canAdministerTeamAdmin"
        :max-teams="activityMeta?.max_teams ?? null"
        :team-size-min="activityMeta?.team_size_min ?? null"
        :team-size-max="activityMeta?.team_size_max ?? null"
        :team-grace-seconds="activityMeta?.team_grace_seconds ?? null"
        @changed="loadRegistrations(false)"
        @open-host="openHostActivity"
      />
    </view>

    <view v-else-if="!isLoading && data" class="content-wrap">
      <view class="stats-card">
        <view class="stats-row">
          <text class="stats-title">{{ data.activity_title }}</text>
        </view>
        <text v-if="isPriorityAllocation" class="filter-help">{{ data.allocation_finalized ? `Allocation completed${data.priority_finalized_at ? ' ' + formatTimestamp(data.priority_finalized_at) : ''}` : `Allocation scheduled for ${formatTimestamp(data.final_position_at)}. Results remain pending until allocation completes.` }}</text>
        <text v-if="isPriorityAllocation && data.pending_priority_count" class="filter-help">{{ data.pending_priority_count }} application(s) pending allocation. Pending applications do not count as confirmed participants.</text>
      </view>

      <view class="toolbar">
        <view class="tabs-row">
          <view
            v-for="tab in tabs"
            :key="tab.key"
            class="tab-item"
            :class="{ selected: activeTab === tab.key }"
            @click="selectTab(tab.key)"
          >
            <text class="tab-count">{{ tabCounts[tab.key].value }}</text>
            <text class="tab-label">{{ tab.label }}</text>
          </view>
        </view>
        <up-button
          type="primary"
          size="small"
          :plain="!hasActiveFilters"
          @click="openFilter"
        >
          {{ hasActiveFilters ? 'Filtered' : 'Filter' }}
        </up-button>
      </view>

      <view v-if="filteredRows.length" class="list-wrap">
        <view
          v-for="row in filteredRows"
          :key="`${row.kind}-${rowId(row)}`"
          class="reg-card"
          :class="{ 'reg-card-waitlist': row.kind === 'waitlist', 'reg-card-has-answers': rowHasAnswers(row) }"
          @click="canReview && row.kind === 'registration' && openReview(rowId(row))"
        >
          <view
            class="avatar"
            :style="{
              color: avatarColor(row.data.student_name),
              borderColor: avatarColor(row.data.student_name),
              backgroundColor: `${avatarColor(row.data.student_name)}22`,
            }"
          >
            <text>{{ avatarInitials(row.data.student_name) }}</text>
          </view>

          <view class="reg-copy">
            <view class="name-row">
              <text class="reg-name">{{ row.data.student_name }}</text>
              <view class="badge" :class="statusBadgeStyle(row.kind === 'registration' ? row.data.status : 'WAITLIST')">
                <text>{{ rowStatus(row) }}</text>
              </view>
            </view>
            <view v-if="row.data.student_department" class="meta-row">
              <up-icon name="grid" size="14" color="#666666" />
              <text>{{ row.data.student_department }}</text>
              <text v-if="row.data.student_academic_level">· {{ ACADEMIC_LEVEL_LABELS[row.data.student_academic_level] }}</text>
            </view>
            <view class="meta-row">
              <up-icon name="clock" size="14" color="#666666" />
              <text class="mono">{{ formatTimestamp(rowTimestamp(row)) }}</text>
            </view>
            <view v-if="rowHasAnswers(row)" class="meta-row">
              <up-icon name="file-text" size="14" color="#4CAF50" />
              <text class="answer-hint">Has questionnaire answers</text>
            </view>
          </view>

          <view v-if="canReview && row.kind === 'registration' && row.data.status === 'PENDING_APPROVAL'" class="review-arrow">
            <up-icon name="arrow-right" size="18" color="#999999" />
          </view>
        </view>
      </view>

      <view v-else class="empty-wrap">
        <up-empty mode="search" :text="emptyText" />
        <up-button v-if="hasActiveFilters" type="primary" size="small" plain @click="clearFilters">
          Clear Filters
        </up-button>
      </view>
    </view>

    <up-popup :show="filterVisible" mode="bottom" round="16" @close="closeFilter">
      <view class="filter-popup">
        <view class="filter-header">
          <text class="filter-title">Filters</text>
          <text class="filter-clear" @click="clearFilters">Clear All</text>
        </view>

        <scroll-view scroll-y class="filter-body" :key="filterVersion">
          <view v-if="presidentContext && previousActivities.length" class="filter-group">
            <text class="filter-question">Previous activity registrations</text>
            <text class="filter-help">Select one or more completed activities</text>
            <view class="filter-options activity-filter-options">
              <view
                v-for="activity in previousActivities"
                :key="activity.id"
                class="filter-option activity-filter-option"
                :class="{ selected: isPreviousActivitySelected(activity.id) }"
                @click="togglePreviousActivity(activity.id)"
              >
                <text class="activity-filter-title">{{ activity.title }}</text>
                <text class="activity-filter-date">{{ formatActivityDate(activity.start_date) }}</text>
              </view>
            </view>

            <view v-if="hasPreviousRegistrationFilter" class="filter-group filter-group-nested">
              <text class="filter-question">Match students registered in</text>
              <view class="filter-options">
                <view
                  class="filter-option"
                  :class="{ selected: previousRegistrationMode === 'ANY' }"
                  @click="previousRegistrationMode = 'ANY'"
                >
                  <text>Any selected activity</text>
                </view>
                <view
                  class="filter-option"
                  :class="{ selected: previousRegistrationMode === 'ALL' }"
                  @click="previousRegistrationMode = 'ALL'"
                >
                  <text>All selected activities</text>
                </view>
                <view
                  class="filter-option"
                  :class="{ selected: previousRegistrationMode === 'NONE' }"
                  @click="previousRegistrationMode = 'NONE'"
                >
                  <text>None selected</text>
                </view>
              </view>
            </view>

            <view v-if="previousRegistrationLoading" class="filter-help">
              <text>Loading previous registrations...</text>
            </view>
            <view v-if="previousRegistrationError" class="filter-error">
              <text>{{ previousRegistrationError }}</text>
            </view>
          </view>

          <view v-if="availableYears.length" class="filter-group">
            <text class="filter-question">Year</text>
            <view class="filter-options">
              <view
                v-for="year in availableYears"
                :key="year"
                class="filter-option"
                :class="{ selected: isYearSelected(year) }"
                @click="toggleYear(year)"
              >
                <text>{{ year }}</text>
              </view>
            </view>
          </view>

          <view v-for="q in schemaQuestions" :key="q.id" class="filter-group">
            <text class="filter-question">{{ q.label }}</text>

            <view v-if="q.type === 'text' || q.type === 'url'" class="filter-input-wrap">
              <up-input
                class="filter-input"
                type="text"
                :placeholder="'Search ' + q.label.toLowerCase() + '...'"
                @update:model-value="(val: any) => onFilterInput(q.id, val)"
                border="surround"
              />
            </view>

            <view v-else-if="q.type === 'single_choice'">
              <view class="filter-options">
                <view
                  class="filter-option"
                  :class="{ selected: getFilterValue(q) === '' }"
                  @click="onFilterInput(q.id, '')"
                >
                  <text>Any</text>
                </view>
                <view
                  v-for="opt in (q.options ?? [])"
                  :key="opt"
                  class="filter-option"
                  :class="{ selected: getFilterValue(q) === opt }"
                  @click="onFilterInput(q.id, opt)"
                >
                  <text>{{ opt }}</text>
                </view>
              </view>
            </view>

            <view v-else-if="q.type === 'multiple_choice'">
              <view class="filter-options">
                <view
                  v-for="opt in (q.options ?? [])"
                  :key="opt"
                  class="filter-option"
                  :class="{ selected: isMultiSelected(q.id, opt) }"
                  @click="onFilterMultiToggle(q.id, opt, !isMultiSelected(q.id, opt))"
                >
                  <text>{{ opt }}</text>
                </view>
              </view>
            </view>

            <view v-else-if="q.type === 'boolean'">
              <view class="filter-options">
                <view
                  class="filter-option"
                  :class="{ selected: getFilterValue(q) === '' }"
                  @click="onFilterInput(q.id, '')"
                >
                  <text>Any</text>
                </view>
                <view
                  class="filter-option"
                  :class="{ selected: getFilterValue(q) === 'true' }"
                  @click="onFilterInput(q.id, 'true')"
                >
                  <text>Yes</text>
                </view>
                <view
                  class="filter-option"
                  :class="{ selected: getFilterValue(q) === 'false' }"
                  @click="onFilterInput(q.id, 'false')"
                >
                  <text>No</text>
                </view>
              </view>
            </view>

            <view v-else-if="q.type === 'number'">
              <view class="filter-range">
                <up-input
                  class="filter-input range-input"
                  type="number"
                  placeholder="Min"
                  @update:model-value="(val: any) => onFilterNumberInput(q.id, 'min', String(val))"
                  border="surround"
                />
                <text class="range-sep">—</text>
                <up-input
                  class="filter-input range-input"
                  type="number"
                  placeholder="Max"
                  @update:model-value="(val: any) => onFilterNumberInput(q.id, 'max', String(val))"
                  border="surround"
                />
              </view>
            </view>
          </view>

          <view v-if="!schemaQuestions.length && !availableYears.length" class="filter-empty">
            <text>No filterable questions available</text>
          </view>
        </scroll-view>

        <view class="filter-footer">
          <up-button type="primary" @click="applyFilters">Apply</up-button>
        </view>
      </view>
    </up-popup>

    <up-popup :show="showReviewModal" mode="bottom" round="0" :maxHeight="'100%'" @close="closeReview">
      <view class="review-modal">
        <view class="review-header">
          <text class="review-title">Review Application</text>
          <text class="review-close" @click="closeReview">Close</text>
        </view>

        <scroll-view scroll-y class="review-body">
          <template v-if="selectedRegistrationId !== null">
            <view v-for="reg in allRegistrations" :key="reg.id">
              <template v-if="reg.id === selectedRegistrationId">
                <view class="review-student">
                  <view
                    class="avatar avatar-lg"
                    :style="{
                      color: avatarColor(reg.student_name),
                      borderColor: avatarColor(reg.student_name),
                      backgroundColor: `${avatarColor(reg.student_name)}22`,
                    }"
                  >
                    <text>{{ avatarInitials(reg.student_name) }}</text>
                  </view>
                  <view class="review-student-copy">
                    <text class="review-student-name">{{ reg.student_name }}</text>
                    <text class="review-student-dept">{{ reg.student_department }}<template v-if="reg.student_academic_level"> · {{ ACADEMIC_LEVEL_LABELS[reg.student_academic_level] }}</template></text>
                    <text class="review-student-meta">Applied {{ formatTimestamp(reg.registered_at) }}</text>
                  </view>
                </view>

                <view v-if="schemaQuestions.length" class="qa-section">
                  <text class="qa-section-title">Questionnaire Answers</text>
                  <view v-for="q in schemaQuestions" :key="q.id" class="qa-item">
                    <text class="qa-question">{{ q.label }}</text>
                    <view class="qa-answer">
                      <template v-if="q.type === 'text' || q.type === 'url'">
                        <text>{{ reg.questionnaire_answers?.[q.id] ?? '—' }}</text>
                      </template>
                      <template v-else-if="q.type === 'single_choice'">
                        <view class="qa-choices">
                          <view
                            v-for="opt in (q.options ?? [])"
                            :key="opt"
                            class="qa-choice"
                            :class="{ selected: reg.questionnaire_answers?.[q.id] === opt }"
                          >
                            <text>{{ opt }}</text>
                          </view>
                        </view>
                      </template>
                      <template v-else-if="q.type === 'multiple_choice'">
                        <view class="qa-choices">
                          <view
                            v-for="opt in (q.options ?? [])"
                            :key="opt"
                            class="qa-choice"
                            :class="{ selected: Array.isArray(reg.questionnaire_answers?.[q.id]) && (reg.questionnaire_answers?.[q.id] as string[])?.includes(opt) }"
                          >
                            <text>{{ opt }}</text>
                          </view>
                        </view>
                      </template>
                      <template v-else-if="q.type === 'boolean'">
                        <text>{{ reg.questionnaire_answers?.[q.id] === true || reg.questionnaire_answers?.[q.id] === 'true' ? 'Yes' : reg.questionnaire_answers?.[q.id] === false || reg.questionnaire_answers?.[q.id] === 'false' ? 'No' : '—' }}</text>
                      </template>
                      <template v-else-if="q.type === 'number'">
                        <text>{{ reg.questionnaire_answers?.[q.id] ?? '—' }}</text>
                        <text v-if="(q.min !== undefined || q.max !== undefined) && reg.questionnaire_answers?.[q.id] !== undefined && reg.questionnaire_answers?.[q.id] !== null" class="qa-range-hint">
                          ({{ q.min !== undefined ? `min: ${q.min}` : '' }}{{ q.min !== undefined && q.max !== undefined ? ', ' : '' }}{{ q.max !== undefined ? `max: ${q.max}` : '' }})
                        </text>
                      </template>
                    </view>
                  </view>
                </view>

                <view v-else class="qa-empty">
                  <text>No questionnaire for this activity</text>
                </view>

                <view class="review-note-wrap">
                  <text class="review-note-label">Review Note (optional)</text>
                  <up-input
                    type="textarea"
                    border="surround"
                    placeholder="Add feedback for the student..."
                    :value="reviewNote"
                    @input="(e: any) => reviewNote = e.detail.value"
                    :maxlength="1000"
                    auto-height
                  />
                </view>
              </template>
            </view>
          </template>
        </scroll-view>

        <view v-if="canReview" class="review-sticky-bar">
          <view v-if="reviewError" class="review-error">
            <text>{{ reviewError }}</text>
          </view>
          <view class="review-actions-panel">
            <up-button
              type="primary"
              :plain="true"
              :disabled="reviewSubmitting"
              :custom-style="{ height: '88rpx', borderRadius: '20rpx' }"
              @click="handleReject"
            >
              <view class="cta-btn-inner">
                <text>Reject</text>
              </view>
            </up-button>
            <up-button
              type="primary"
              :disabled="reviewSubmitting"
              :loading="reviewSubmitting"
              :custom-style="{ height: '88rpx', borderRadius: '20rpx', border: 'none' }"
              @click="handleApprove"
            >
              <view class="cta-btn-inner">
                <text>Approve</text>
              </view>
            </up-button>
          </view>
        </view>
      </view>
    </up-popup>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page {
  min-height: 100vh;
  padding: calc(#{$container-margin} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $container-margin calc(#{$container-margin} + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $background;
  box-sizing: border-box;
}

.state-card {
  background: $surface;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.state-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.state-message {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $text-secondary;
}

.content-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.stats-card {
  background: $surface;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
  padding: $spacing-md;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.stats-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.stats-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
  flex: 1;
}

.toolbar {
  gap: $spacing-xs;
  align-items: stretch;
}

.tabs-row {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: $spacing-xs;
  background: $surface;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
  padding: $spacing-xs;
}

.tab-item {
  border-radius: $radius-md;
  border: 1px solid $border;
  padding: $spacing-sm $spacing-base;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.tab-item.selected {
  border-color: transparent;
  background: $sunset-gradient;
}

.tab-count {
  font-family: $font-family;
  font-size: 16px;
  font-weight: $h3-weight;
  color: $text-primary;
}

.tab-item.selected .tab-count,
.tab-item.selected .tab-label {
  color: $text-on-primary;
}

.tab-label {
  font-family: $font-family;
  font-size: 10px;
  color: $text-secondary;
}

.list-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.reg-card {
  background: $surface;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
  padding: $spacing-md;
  border: 1px solid $border;
  display: flex;
  gap: $spacing-sm;
  align-items: center;
}

.reg-card-waitlist {
  border-color: rgba($warning, 0.3);
}

.reg-card-has-answers {
  cursor: pointer;
}

.review-arrow {
  flex-shrink: 0;
}

.avatar {
  width: 72rpx;
  height: 72rpx;
  border-radius: $radius-full;
  border: 2px solid $primary;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $h3-weight;
  color: $primary;
  background: rgba($primary, 0.1);
  flex-shrink: 0;
}

.avatar-lg {
  width: 96rpx;
  height: 96rpx;
  font-size: $h2-size;
}

.reg-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.name-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.reg-name {
  flex: 1;
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.badge {
  padding: 4rpx 12rpx;
  border-radius: $radius-full;
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
}

.badge-pending { background: #fff7ed; color: #c2410c; }
.badge-registered { background: #ecfdf3; color: #166534; }
.badge-rejected { background: #fef2f2; color: #991b1b; }
.badge-withdrawn { background: #f8fafc; color: $text-secondary; }
.badge-cancelled { background: #f8fafc; color: $text-secondary; }

.meta-row {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  font-family: $font-family;
  font-size: $label-sm-size;
  color: $text-secondary;
}

.mono {
  font-family: 'Courier New', monospace;
}

.answer-hint {
  color: $success;
}

.empty-wrap {
  padding: $spacing-lg 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-sm;
}

.filter-popup {
  max-height: 80vh;
  height: 80vh;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.filter-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: $spacing-lg;
  border-bottom: 1px solid $border;
}

.filter-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.filter-clear {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $primary;
}

.filter-body {
  flex: 1;
  min-height: 0;
  height: 0;
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-lg;
  width: 100%;
  box-sizing: border-box;
}

.filter-group {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  width: 100%;
  box-sizing: border-box;
}

.filter-input-wrap {
  width: 100%;
  box-sizing: border-box;
}

.filter-question {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $label-bold-weight;
  color: $text-primary;
}

.filter-help {
  font-family: $font-family;
  font-size: $label-sm-size;
  color: $text-secondary;
}

.filter-group-nested {
  margin-top: $spacing-xs;
}

.activity-filter-options {
  flex-direction: column;
  flex-wrap: nowrap;
}

.activity-filter-option {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2rpx;
  width: 100%;
  box-sizing: border-box;
}

.activity-filter-title {
  font-family: $font-family;
  font-size: $body-md-size;
}

.activity-filter-date {
  font-family: $font-family;
  font-size: $label-sm-size;
  opacity: 0.8;
}

.filter-error {
  padding: $spacing-sm;
  border-radius: $radius-md;
  background: #fef2f2;
  color: #991b1b;
  font-family: $font-family;
  font-size: $label-sm-size;
}

.filter-input {
  width: 100%;
}

.filter-options {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-sm;
}

.filter-option {
  padding: $spacing-sm $spacing-md;
  border-radius: $radius-full;
  border: 1px solid $border;
  font-family: $font-family;
  font-size: $label-sm-size;
  color: $text-secondary;
  background: $surface;
}

.filter-option.selected {
  background: $primary;
  color: $text-on-primary;
  border-color: $primary;
}

.filter-check-row {
  padding: $spacing-xs 0;
}

.filter-check-label {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  font-family: $font-family;
  font-size: $body-md-size;
  color: $text-primary;
}

.filter-range {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
  width: 100%;
  box-sizing: border-box;
}

.range-input {
  flex: 1;
  min-width: 0;
}

.range-sep {
  color: $text-secondary;
  font-size: $body-md-size;
}

.filter-empty {
  text-align: center;
  padding: $spacing-xl;
  color: $text-secondary;
  font-family: $font-family;
  font-size: $body-md-size;
}

.filter-footer {
  padding: $spacing-lg;
  border-top: 1px solid $border;
}

.review-modal {
  display: flex;
  flex-direction: column;
  min-height: 60vh;
}

.review-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: $spacing-md;
  border-bottom: 1px solid $border;
}

.review-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.review-close {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $primary;
}

.review-body {
  flex: 1;
  padding: $spacing-md;
}

.review-student {
  display: flex;
  gap: $spacing-sm;
  align-items: center;
  margin-bottom: $spacing-md;
  padding-bottom: $spacing-md;
  border-bottom: 1px solid $border;
}

.review-student-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.review-student-name {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
}

.review-student-dept {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $text-secondary;
}

.review-student-meta {
  font-family: $font-family;
  font-size: $label-sm-size;
  color: $text-hint;
}

.qa-section {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.qa-section-title {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $label-bold-weight;
  color: $text-primary;
}

.qa-item {
  background: $background;
  border-radius: $radius-md;
  padding: $spacing-sm;
}

.qa-question {
  display: block;
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
  color: $text-secondary;
  margin-bottom: $spacing-base;
}

.qa-answer {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $text-primary;
}

.qa-choices {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.qa-choice {
  padding: $spacing-base $spacing-sm;
  border-radius: $radius-full;
  border: 1px solid $border;
  font-family: $font-family;
  font-size: $label-sm-size;
  color: $text-secondary;
}

.qa-choice.selected {
  background: $primary;
  color: $text-on-primary;
  border-color: $primary;
}

.qa-range-hint {
  color: $text-hint;
  font-size: $label-sm-size;
  margin-left: $spacing-base;
}

.qa-empty {
  text-align: center;
  padding: $spacing-lg;
  color: $text-secondary;
  font-family: $font-family;
  font-size: $body-md-size;
}

.review-note-wrap {
  margin-top: $spacing-md;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.review-note-label {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $label-bold-weight;
  color: $text-primary;
}

.review-error {
  padding: $spacing-sm $spacing-md;
  background: #fef2f2;
  color: #991b1b;
  font-family: $font-family;
  font-size: $body-md-size;
}

.review-sticky-bar {
  padding: 0 $spacing-md calc($spacing-sm + env(safe-area-inset-bottom));
  background: linear-gradient(180deg, rgba($background, 0) 0%, rgba($background, 0.95) 28%, $background 100%);
}

.review-actions-panel {
  display: flex;
  gap: $spacing-sm;
  background: $surface;
  border-radius: $radius-md;
  padding: $spacing-sm;
  box-shadow: $shadow-elevated;
}

.review-actions-panel > * {
  flex: 1;
}

.cta-btn-inner {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
}
</style>
