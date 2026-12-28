<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { getActivities, getActivityRegistrations, reviewRegistration } from '@/app/data/api/activities.api';
import { ApiError } from '@/app/data/api/http.client';
import { ACADEMIC_LEVEL_LABELS } from '@/app/core/utils/priority-registration';
import { downloadCsv } from '@/app/core/utils/csv';
import type {
  ActivityRegistrationInfo,
  ActivityRegistrationsResponse,
  ActivitySummary,
  ActivityWaitlistInfo,
  QuestionnaireQuestion,
} from '@/app/data/models/activity.models';
import { handlePresidentApiError } from '../composables/use-president-org';

type TabKey =
  | 'PENDING_PRIORITY'
  | 'NOT_SELECTED'
  | 'PENDING_APPROVAL'
  | 'REGISTERED'
  | 'REJECTED'
  | 'WITHDRAWN'
  | 'WAITLIST'
  | 'ALL';

type DisplayRow =
  | { kind: 'registration'; data: ActivityRegistrationInfo }
  | { kind: 'waitlist'; data: ActivityWaitlistInfo };

type PreviousRegistrationMode = 'ANY' | 'ALL' | 'NONE';

interface TabItem {
  key: TabKey;
  label: string;
  count: number;
}

const props = defineProps<{
  activityId: number;
  summary: ActivityRegistrationsResponse;
  canReview?: boolean;
  presidentContext?: boolean;
  showExport?: boolean;
  organizationId?: number | null;
  activityStatus?: string | null;
  requiresApproval?: boolean | null;
}>();

const emit = defineEmits<{
  changed: [];
  refresh: [];
}>();

const canReview = computed(() => props.canReview === true);
const showExport = computed(() => props.showExport === true);
const presidentContext = computed(() => props.presidentContext === true);
const activityStatus = computed(() => props.activityStatus ?? null);
const requiresApproval = computed(() => props.requiresApproval === true);
const data = computed(() => props.summary);
const activityTitle = computed(() => data.value.activity_title || 'Activity registrations');
const allRegistrations = computed(() => data.value.registrations ?? []);
const allWaitlist = computed(() => data.value.waitlist_entries ?? []);
const schemaQuestions = computed<QuestionnaireQuestion[]>(
  () => data.value.questionnaire_schema?.questions ?? [],
);
const isPriorityAllocation = computed(() => Boolean(data.value.final_position_at));

const pendingCount = computed(
  () => allRegistrations.value.filter((registration) => registration.status === 'PENDING_APPROVAL').length,
);
const registeredCount = computed(
  () => data.value.registered_count ?? allRegistrations.value.filter((registration) => registration.status === 'REGISTERED').length,
);
const rejectedCount = computed(
  () => allRegistrations.value.filter((registration) => registration.status === 'REJECTED').length,
);
const withdrawnCount = computed(
  () => data.value.withdrawn_count ?? allRegistrations.value.filter((registration) => registration.status === 'WITHDRAWN').length,
);
const waitlistCount = computed(() => data.value.waitlist_count ?? allWaitlist.value.length);
const pendingPriorityCount = computed(
  () => data.value.pending_priority_count ?? allRegistrations.value.filter((registration) => registration.status === 'PENDING_PRIORITY').length,
);
const notSelectedCount = computed(
  () => allRegistrations.value.filter((registration) => registration.status === 'NOT_SELECTED').length,
);
const allCount = computed(() => allRegistrations.value.length + allWaitlist.value.length);

const tabs = computed<TabItem[]>(() => {
  if (isPriorityAllocation.value) {
    return [
      { key: 'ALL', label: 'All', count: allCount.value },
      { key: 'PENDING_PRIORITY', label: 'Allocation pending', count: pendingPriorityCount.value },
      { key: 'NOT_SELECTED', label: 'Not selected', count: notSelectedCount.value },
      { key: 'REGISTERED', label: 'Registered', count: registeredCount.value },
      { key: 'WAITLIST', label: 'Waitlist', count: waitlistCount.value },
    ];
  }
  return [
    { key: 'ALL', label: 'All', count: allCount.value },
    { key: 'REGISTERED', label: 'Registered', count: registeredCount.value },
    { key: 'PENDING_APPROVAL', label: 'Pending', count: pendingCount.value },
    { key: 'WAITLIST', label: 'Waitlist', count: waitlistCount.value },
    { key: 'REJECTED', label: 'Rejected', count: rejectedCount.value },
    { key: 'WITHDRAWN', label: 'Withdrawn', count: withdrawnCount.value },
  ];
});

const activeTab = ref<TabKey>(isPriorityAllocation.value ? 'PENDING_PRIORITY' : 'ALL');

const maxParticipants = computed<number | null>(() => {
  const raw = data.value.max_participants;
  if (raw === null || raw === undefined) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
});
const seatsLeft = computed<number | null>(() => (
  maxParticipants.value === null ? null : Math.max(0, maxParticipants.value - registeredCount.value)
));
const capacityPercent = computed(() => {
  if (maxParticipants.value === null) return 0;
  return Math.min(100, Math.max(0, Math.round((registeredCount.value / maxParticipants.value) * 100)));
});
const capacityMainText = computed(() => (
  maxParticipants.value === null ? 'registered' : `of ${maxParticipants.value} seats filled`
));
const capacitySideText = computed(() => {
  if (seatsLeft.value === null) return 'No seat limit';
  return `${seatsLeft.value} ${seatsLeft.value === 1 ? 'seat' : 'seats'} left`;
});
const showReviewAction = computed(
  () => canReview.value && pendingCount.value > 0 && !isPriorityAllocation.value,
);
const showActions = computed(() => showReviewAction.value || showExport.value);

/* ---------- filters ---------- */
const filterVisible = ref(false);
const filterValues = ref<Record<string, unknown>>({});
const selectedYears = ref<string[]>([]);
const filterVersion = ref(0);
const previousActivities = ref<ActivitySummary[]>([]);
const selectedPreviousActivityIds = ref<number[]>([]);
const previousRegistrationMode = ref<PreviousRegistrationMode>('ANY');
const previousRegistrantsByActivity = ref<Record<string, Set<number>>>({});
const previousRegistrationLoading = ref(false);
const previousRegistrationError = ref('');
let previousRegistrationRequestSequence = 0;

function filterHasValue(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'object') {
    const range = value as { min?: number; max?: number };
    return range.min !== undefined || range.max !== undefined;
  }
  return true;
}

const hasPreviousRegistrationFilter = computed(() => selectedPreviousActivityIds.value.length > 0);
const hasActiveFilters = computed(
  () => selectedYears.value.length > 0
    || hasPreviousRegistrationFilter.value
    || Object.values(filterValues.value).some(filterHasValue),
);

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

  return Object.keys(filters).every((qId) => {
    const filterVal = filters[qId];
    if (!filterHasValue(filterVal)) return true;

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

  const matchedCount = selectedIds.filter((activityId) => (
    previousRegistrantsByActivity.value[String(activityId)]?.has(studentId) ?? false
  )).length;

  if (previousRegistrationMode.value === 'ALL') return matchedCount === selectedIds.length;
  if (previousRegistrationMode.value === 'NONE') return matchedCount === 0;
  return matchedCount > 0;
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
  if (!(question.id in filterValues.value)) return initFilterValue(question);
  return filterValues.value[question.id];
}

function textFilterValue(question: QuestionnaireQuestion): string {
  const value = getFilterValue(question);
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  return '';
}

function numberFilterValue(question: QuestionnaireQuestion, field: 'min' | 'max'): number | string {
  const value = getFilterValue(question);
  if (!value || typeof value !== 'object') return '';
  const raw = (value as Record<string, unknown>)[field];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : '';
}

function onFilterInput(questionId: string, value: unknown) {
  filterValues.value[questionId] = value;
}

function toggleYear(year: string) {
  selectedYears.value = selectedYears.value.includes(year)
    ? selectedYears.value.filter((item) => item !== year)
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

function isYearSelected(year: string): boolean {
  return selectedYears.value.includes(year);
}

function onFilterMultiToggle(questionId: string, option: string, checked: boolean) {
  const current: string[] = Array.isArray(filterValues.value[questionId])
    ? (filterValues.value[questionId] as string[])
    : [];
  if (checked) {
    if (!current.includes(option)) filterValues.value[questionId] = [...current, option];
  } else {
    filterValues.value[questionId] = current.filter((item) => item !== option);
  }
}

function isMultiSelected(questionId: string, option: string): boolean {
  const current = filterValues.value[questionId];
  return Array.isArray(current) && current.includes(option);
}

function onFilterNumberInput(questionId: string, field: 'min' | 'max', value: string) {
  const current = { ...(((filterValues.value[questionId] as Record<string, unknown>) || {})) };
  if (value === '') {
    delete current[field];
  } else {
    current[field] = Number(value);
  }
  filterValues.value[questionId] = current;
}

function formatActivityDate(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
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

async function loadPreviousActivities() {
  if (!props.presidentContext || !props.organizationId) return;
  previousRegistrationError.value = '';
  try {
    const activities = await getActivities({
      org_id: props.organizationId,
      status: 'PUBLISHED',
      limit: 20,
    });
    previousActivities.value = activities
      .filter((activity) => activity.id !== props.activityId)
      .sort((a, b) => String(b.start_date ?? '').localeCompare(String(a.start_date ?? '')))
      .slice(0, 10);
  } catch (error) {
    if (props.presidentContext && await handlePresidentApiError(error)) return;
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
    if (props.presidentContext && await handlePresidentApiError(error)) return;
    previousRegistrationError.value = error instanceof Error
      ? error.message
      : 'Failed to load previous registrations';
  } finally {
    if (requestSequence === previousRegistrationRequestSequence) {
      previousRegistrationLoading.value = false;
    }
  }
}

/* ---------- rows ---------- */
const filteredRows = computed<DisplayRow[]>(() => {
  const tab = activeTab.value;
  let rows: DisplayRow[] = [];

  if (tab === 'WAITLIST') {
    rows = allWaitlist.value.map((entry) => ({ kind: 'waitlist' as const, data: entry }));
  } else {
    let filtered = allRegistrations.value;
    if (tab !== 'ALL') {
      filtered = filtered.filter((registration) => registration.status === tab);
    }
    rows = filtered.map((registration) => ({ kind: 'registration' as const, data: registration }));
    if (tab === 'ALL') {
      rows.push(...allWaitlist.value.map((entry) => ({ kind: 'waitlist' as const, data: entry })));
    }
  }

  return rows.filter((row) => (
    matchesPreviousRegistrations(row.data.student_id)
    && matchesFilters(row.data.questionnaire_answers, row.data.student_university_id)
  ));
});

const emptyText = computed(() => {
  const tabLabel = tabs.value.find((tab) => tab.key === activeTab.value)?.label ?? '';
  if (hasActiveFilters.value) return 'No results match the current filters';
  return `No ${tabLabel.toLowerCase()} registrations found`;
});

const visibleCountText = computed(() => {
  const count = filteredRows.value.length;
  if (hasActiveFilters.value) return `${count} matching`;
  return `${count} ${count === 1 ? 'registration' : 'registrations'}`;
});

const STATUS_LABELS: Record<string, string> = {
  PENDING_PRIORITY: 'Pending allocation',
  NOT_SELECTED: 'Not selected',
  PENDING_APPROVAL: 'Pending',
  REGISTERED: 'Registered',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
  CANCELLED: 'Cancelled',
};

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

function rowStatus(row: DisplayRow): string {
  if (row.kind === 'waitlist') return `Waitlist #${row.data.position}`;
  return statusLabel(row.data.status);
}

function rowBadgeClass(row: DisplayRow): string {
  if (row.kind === 'waitlist') return 'badge-waitlist';
  switch (row.data.status) {
    case 'PENDING_PRIORITY':
    case 'PENDING_APPROVAL': return 'badge-pending';
    case 'REGISTERED': return 'badge-registered';
    case 'NOT_SELECTED':
    case 'REJECTED': return 'badge-rejected';
    case 'WITHDRAWN': return 'badge-withdrawn';
    case 'CANCELLED': return 'badge-cancelled';
    default: return 'badge-cancelled';
  }
}

function rowId(row: DisplayRow): number {
  return row.data.id;
}

function rowMetaLine(row: DisplayRow): string {
  const parts: string[] = [];
  if (row.data.student_department) parts.push(row.data.student_department);
  if (row.data.student_academic_level) parts.push(ACADEMIC_LEVEL_LABELS[row.data.student_academic_level]);
  if (row.data.student_university_id) parts.push(row.data.student_university_id);
  return parts.join(' · ');
}

function formatTimestamp(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function statusTimestampLabel(status: string, value?: string | null): string {
  const timestamp = formatTimestamp(value);
  switch (status) {
    case 'PENDING_APPROVAL':
    case 'PENDING_PRIORITY':
    case 'NOT_SELECTED':
      return `Applied ${timestamp}`;
    case 'REGISTERED': return `Registered ${timestamp}`;
    case 'REJECTED': return `Rejected ${timestamp}`;
    case 'WITHDRAWN': return `Withdrawn ${timestamp}`;
    case 'CANCELLED': return `Cancelled ${timestamp}`;
    default: return timestamp;
  }
}

function rowTimestampLabel(row: DisplayRow): string {
  if (row.kind === 'waitlist') return `Joined waitlist ${formatTimestamp(row.data.joined_at)}`;
  return statusTimestampLabel(row.data.status, row.data.registered_at);
}

function rowHasAnswers(row: DisplayRow): boolean {
  const answers = row.data.questionnaire_answers;
  return !!answers && Object.keys(answers).length > 0;
}

function rowAnswerCount(row: DisplayRow): number {
  const answers = row.data.questionnaire_answers;
  return answers ? Object.keys(answers).length : 0;
}

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length > 1) return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function avatarTone(name: string): 'red' | 'amber' | 'blue' | 'green' {
  const tones = ['red', 'amber', 'blue', 'green'] as const;
  const code = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return tones[code % tones.length] ?? 'red';
}

function canOpenReview(row: DisplayRow): boolean {
  if (!canReview.value || row.kind !== 'registration') return false;
  if (isPriorityAllocation.value && ['PENDING_PRIORITY', 'NOT_SELECTED'].includes(row.data.status)) return false;
  return true;
}

function selectTab(key: TabKey) {
  activeTab.value = key;
}

function refresh() {
  emit('refresh');
}

function reviewPending() {
  clearFilters();
  activeTab.value = 'PENDING_APPROVAL';
}

function exportRegisteredCsv() {
  const registeredStudents = allRegistrations.value.filter(
    (registration) => registration.status === 'REGISTERED',
  );

  if (!registeredStudents.length) {
    uni.showToast({ title: 'No registered students', icon: 'none' });
    return;
  }

  const rows = [
    ['S.No', 'Name', 'ID', 'Department'],
    ...registeredStudents.map((registration, index) => [
      index + 1,
      registration.student_name,
      registration.student_university_id ?? '',
      registration.student_department,
    ]),
  ];
  downloadCsv(`${data.value.activity_title || 'registered-students'}-registered-students`, rows);
  uni.showToast({ title: 'CSV downloaded', icon: 'success' });
}

/* ---------- review sheet ---------- */
const selectedRegistrationId = ref<number | null>(null);
const showReviewSheet = ref(false);
const reviewSubmitting = ref(false);
const reviewError = ref('');
const reviewNote = ref('');

const selectedRegistration = computed<ActivityRegistrationInfo | null>(() => (
  allRegistrations.value.find((registration) => registration.id === selectedRegistrationId.value) ?? null
));
const selectedIsPending = computed(() => selectedRegistration.value?.status === 'PENDING_APPROVAL');
const selectedTimestampLabel = computed(() => {
  const registration = selectedRegistration.value;
  if (!registration) return '';
  return statusTimestampLabel(registration.status, registration.registered_at);
});
const selectedMetaLine = computed(() => {
  const registration = selectedRegistration.value;
  if (!registration) return '';
  const parts: string[] = [];
  if (registration.student_department) parts.push(registration.student_department);
  if (registration.student_academic_level) parts.push(ACADEMIC_LEVEL_LABELS[registration.student_academic_level]);
  if (registration.student_university_id) parts.push(registration.student_university_id);
  return parts.join(' · ');
});
const approvalNote = computed(() => {
  if (maxParticipants.value === null) return 'Approving confirms a seat';
  const nextCount = Math.min(maxParticipants.value, registeredCount.value + 1);
  return `Approving confirms a seat · ${nextCount} / ${maxParticipants.value} after approval`;
});

function openReview(regId: number) {
  if (!canReview.value) return;
  const registration = allRegistrations.value.find((item) => item.id === regId);
  if (!registration) return;
  if (isPriorityAllocation.value && ['PENDING_PRIORITY', 'NOT_SELECTED'].includes(registration.status)) return;
  selectedRegistrationId.value = regId;
  reviewError.value = '';
  reviewNote.value = '';
  showReviewSheet.value = true;
}

function closeReview() {
  if (reviewSubmitting.value) return;
  showReviewSheet.value = false;
  selectedRegistrationId.value = null;
  reviewError.value = '';
  reviewNote.value = '';
}

function answerValue(questionId: string): unknown {
  return selectedRegistration.value?.questionnaire_answers?.[questionId];
}

function answerText(questionId: string): string {
  const value = answerValue(questionId);
  if (value === null || value === undefined || value === '') return '—';
  return String(value);
}

function hasNumberAnswer(questionId: string): boolean {
  const value = answerValue(questionId);
  return value !== null && value !== undefined && value !== '';
}

function booleanAnswer(questionId: string): string {
  const value = answerValue(questionId);
  if (value === true || value === 'true') return 'Yes';
  if (value === false || value === 'false') return 'No';
  return '—';
}

function arrayAnswer(questionId: string): string[] {
  const value = answerValue(questionId);
  return Array.isArray(value) ? value.map(String) : [];
}

function handleApprove() {
  if (!canReview.value || reviewSubmitting.value) return;
  void submitReview(true);
}

function handleReject() {
  if (!canReview.value || reviewSubmitting.value) return;
  uni.showModal({
    title: 'Reject application',
    content: `Reject ${selectedRegistration.value?.student_name || 'this'}'s application?`,
    confirmColor: '#E63946',
    success: (result) => {
      if (result.confirm) void submitReview(false);
    },
    fail: () => {},
  });
}

async function submitReview(isApproved: boolean) {
  if (!canReview.value || props.activityId <= 0 || selectedRegistrationId.value === null) return;
  reviewSubmitting.value = true;
  reviewError.value = '';
  try {
    await reviewRegistration(props.activityId, selectedRegistrationId.value, {
      is_approved: isApproved,
      review_note: reviewNote.value.trim() || undefined,
    });
    showReviewSheet.value = false;
    selectedRegistrationId.value = null;
    reviewNote.value = '';
    uni.showToast({
      title: isApproved ? 'Application approved' : 'Application rejected',
      icon: 'success',
    });
    emit('changed');
  } catch (error) {
    if (props.presidentContext && await handlePresidentApiError(error)) return;
    reviewError.value = error instanceof ApiError ? error.message : 'Failed to submit review';
  } finally {
    reviewSubmitting.value = false;
  }
}

onMounted(() => {
  if (props.presidentContext && props.organizationId) void loadPreviousActivities();
});
</script>

<template>
  <view class="manager">
    <view class="page-heading">
      <view class="heading-copy">
        <text class="eyebrow">ACTIVITY ROSTER</text>
        <text class="page-title">Registrations</text>
      </view>
      <button
        class="filter-pill"
        :class="{ active: hasActiveFilters }"
        aria-label="Filter registrations"
        @click="openFilter"
      >
        <up-icon name="list" size="14" :color="hasActiveFilters ? '#B42318' : '#344054'" />
        <text>{{ hasActiveFilters ? 'Filtered' : 'Filter' }}</text>
      </button>
    </view>

    <view class="summary-card">
      <view class="summary-top">
        <view class="summary-title-wrap">
          <text class="summary-title">{{ activityTitle }}</text>
          <text
            v-if="activityStatus"
            class="tiny-pill"
            :class="activityStatus === 'PUBLISHED' ? 'published' : 'draft'"
          >{{ activityStatus }}</text>
        </view>
      </view>
      <view class="summary-meta">
        <text class="mini-meta">Individual</text>
        <text v-if="requiresApproval" class="mini-meta">Approval required</text>
        <text v-if="data.has_waitlist" class="mini-meta">Waitlist on</text>
      </view>
      <view class="capacity-block">
        <view class="capacity-row">
          <view class="capacity-left">
            <text class="capacity-value">{{ registeredCount }}</text>
            <text class="capacity-main">{{ capacityMainText }}</text>
          </view>
          <text class="capacity-side">{{ capacitySideText }}</text>
        </view>
        <view v-if="maxParticipants !== null" class="capacity-track">
          <view class="capacity-fill" :style="{ width: `${capacityPercent}%` }" />
        </view>
      </view>
      <template v-if="isPriorityAllocation">
        <text class="priority-help">
          {{ data.allocation_finalized
            ? `Allocation completed${data.priority_finalized_at ? ' ' + formatTimestamp(data.priority_finalized_at) : ''}`
            : `Allocation scheduled for ${formatTimestamp(data.final_position_at)}. Results remain pending until allocation completes.` }}
        </text>
        <text v-if="data.pending_priority_count" class="priority-help">
          {{ data.pending_priority_count }} application(s) pending allocation. Pending applications do not count as confirmed participants.
        </text>
      </template>
    </view>

    <view v-if="showActions" class="actions-row">
      <button v-if="showReviewAction" class="action-btn action-primary" @click="reviewPending">
        <up-icon name="checkmark" size="16" color="#FFFFFF" />
        <text>Review pending</text>
      </button>
      <button v-if="showExport" class="action-btn action-secondary" @click="exportRegisteredCsv">
        <up-icon name="download" size="16" color="#344054" />
        <text>Export CSV</text>
      </button>
    </view>

    <scroll-view scroll-x class="status-tabs">
      <view class="tabs-row">
        <view
          v-for="tab in tabs"
          :key="tab.key"
          class="status-tab"
          :class="{ selected: activeTab === tab.key }"
          role="button"
          :aria-label="`${tab.label} (${tab.count})`"
          @click="selectTab(tab.key)"
        >
          <text>{{ tab.label }}</text>
          <text class="tab-count">{{ tab.count }}</text>
        </view>
      </view>
    </scroll-view>

    <view class="list-toolbar">
      <text class="list-count">{{ visibleCountText }}</text>
      <button class="refresh-btn" aria-label="Refresh registrations" @click="refresh">
        <up-icon name="reload" size="12" color="#5D6472" />
        <text>Refresh</text>
      </button>
    </view>

    <view v-if="filteredRows.length" class="reg-list">
      <view
        v-for="row in filteredRows"
        :key="`${row.kind}-${rowId(row)}`"
        class="reg-card"
        :class="{
          'reg-card-pending': row.kind === 'registration' && row.data.status === 'PENDING_APPROVAL',
          'reg-card-clickable': canOpenReview(row),
        }"
        :role="canOpenReview(row) ? 'button' : undefined"
        :aria-label="canOpenReview(row) ? `Review ${row.data.student_name}` : undefined"
        @click="canOpenReview(row) && openReview(rowId(row))"
      >
        <view class="avatar" :class="`avatar-${avatarTone(row.data.student_name)}`">
          <text>{{ initialsFor(row.data.student_name) }}</text>
        </view>
        <view class="reg-copy">
          <view class="name-row">
            <text class="reg-name">{{ row.data.student_name }}</text>
            <text class="badge" :class="rowBadgeClass(row)">{{ rowStatus(row) }}</text>
          </view>
          <text v-if="rowMetaLine(row)" class="reg-meta">{{ rowMetaLine(row) }}</text>
          <view class="reg-time">
            <up-icon name="clock" size="12" color="#7B8392" />
            <text>{{ rowTimestampLabel(row) }}</text>
          </view>
          <view v-if="rowHasAnswers(row)" class="reg-answer-hint">
            <up-icon name="file-text" size="12" color="#127A43" />
            <text>{{ rowAnswerCount(row) }} questionnaire {{ rowAnswerCount(row) === 1 ? 'answer' : 'answers' }}</text>
          </view>
        </view>
        <view
          v-if="canReview && row.kind === 'registration' && row.data.status === 'PENDING_APPROVAL'"
          class="review-chev"
        >
          <up-icon name="arrow-right" size="15" color="#B54708" />
        </view>
      </view>
    </view>

    <view v-else class="empty-wrap">
      <up-empty mode="search" :text="emptyText" />
      <button v-if="hasActiveFilters" class="empty-clear-btn" @click="clearFilters">
        Clear filters
      </button>
    </view>

    <!-- Filters bottom sheet -->
    <up-popup :show="filterVisible" mode="bottom" round="24" @close="closeFilter">
      <view class="filter-popup">
        <view class="sheet-handle" />
        <view class="filter-header">
          <view class="filter-head-copy">
            <text class="filter-title">Filter registrations</text>
            <text class="filter-sub">{{ activityTitle }}</text>
          </view>
          <button class="filter-clear" @click="clearFilters">Clear all</button>
        </view>

        <scroll-view scroll-y class="filter-body" :key="filterVersion">
          <view class="filter-groups">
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

            <text v-if="previousRegistrationLoading" class="filter-help">Loading previous registrations…</text>
            <text v-if="previousRegistrationError" class="filter-error">{{ previousRegistrationError }}</text>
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
                :model-value="textFilterValue(q)"
                @update:model-value="(val: any) => onFilterInput(q.id, val)"
              />
            </view>

            <view v-else-if="q.type === 'single_choice'" class="filter-options">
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

            <view v-else-if="q.type === 'multiple_choice'" class="filter-options">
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

            <view v-else-if="q.type === 'boolean'" class="filter-options">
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

            <view v-else-if="q.type === 'number'" class="filter-range">
              <view class="filter-input-wrap range-box">
                <up-input
                  class="filter-input"
                  type="number"
                  placeholder="Min"
                  :model-value="numberFilterValue(q, 'min')"
                  @update:model-value="(val: any) => onFilterNumberInput(q.id, 'min', String(val))"
                />
              </view>
              <text class="range-sep">—</text>
              <view class="filter-input-wrap range-box">
                <up-input
                  class="filter-input"
                  type="number"
                  placeholder="Max"
                  :model-value="numberFilterValue(q, 'max')"
                  @update:model-value="(val: any) => onFilterNumberInput(q.id, 'max', String(val))"
                />
              </view>
            </view>
          </view>

          <view v-if="!schemaQuestions.length && !availableYears.length && !(presidentContext && previousActivities.length)" class="filter-empty">
            <text>No filterable questions available</text>
          </view>
          </view>
        </scroll-view>

        <view class="filter-footer">
          <button class="filter-apply-btn" @click="applyFilters">Apply filters</button>
        </view>
        <view class="sheet-safe-bottom" />
      </view>
    </up-popup>

    <!-- Review / registration detail sheet -->
    <up-popup
      :show="showReviewSheet"
      mode="bottom"
      round="24"
      :close-on-click-overlay="!reviewSubmitting"
      @close="closeReview"
    >
      <view class="review-sheet">
        <view class="sheet-handle" />
        <view class="review-head">
          <view class="review-head-copy">
            <text class="review-title">{{ selectedIsPending ? 'Review application' : 'Registration details' }}</text>
            <text class="review-sub">{{ activityTitle }}</text>
          </view>
          <button class="review-close" aria-label="Close review sheet" @click="closeReview">
            <up-icon name="close" size="18" color="#475467" />
          </button>
        </view>

        <scroll-view v-if="selectedRegistration" scroll-y class="review-body">
          <view class="applicant-card">
            <view class="avatar avatar-lg" :class="`avatar-${avatarTone(selectedRegistration.student_name)}`">
              <text>{{ initialsFor(selectedRegistration.student_name) }}</text>
            </view>
            <view class="applicant-copy">
              <view class="applicant-top">
                <text class="applicant-name">{{ selectedRegistration.student_name }}</text>
                <text class="badge" :class="selectedIsPending ? 'badge-pending' : 'badge-registered'">
                  {{ statusLabel(selectedRegistration.status) }}
                </text>
              </view>
              <text v-if="selectedMetaLine" class="applicant-sub">{{ selectedMetaLine }}</text>
              <text class="applicant-meta">{{ selectedTimestampLabel }}</text>
            </view>
          </view>

          <template v-if="schemaQuestions.length">
            <view class="qa-head">
              <text class="qa-section-title">Questionnaire answers</text>
              <text class="qa-section-count">{{ schemaQuestions.length }} {{ schemaQuestions.length === 1 ? 'answer' : 'answers' }}</text>
            </view>
            <view class="qa-stack">
              <view v-for="q in schemaQuestions" :key="q.id" class="qa-item">
                <text class="qa-question">{{ q.label }}</text>
                <view class="qa-answer">
                  <template v-if="q.type === 'text' || q.type === 'url'">
                    <text :class="{ 'qa-link': q.type === 'url' }">{{ answerText(q.id) }}</text>
                  </template>
                  <template v-else-if="q.type === 'single_choice'">
                    <view class="qa-choices">
                      <view
                        v-for="opt in (q.options ?? [])"
                        :key="opt"
                        class="qa-choice"
                        :class="{ selected: answerValue(q.id) === opt }"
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
                        :class="{ selected: arrayAnswer(q.id).includes(opt) }"
                      >
                        <text>{{ opt }}</text>
                      </view>
                    </view>
                  </template>
                  <template v-else-if="q.type === 'boolean'">
                    <text>{{ booleanAnswer(q.id) }}</text>
                  </template>
                  <template v-else-if="q.type === 'number'">
                    <text>{{ answerText(q.id) }}</text>
                    <text
                      v-if="hasNumberAnswer(q.id) && (q.min !== undefined || q.max !== undefined)"
                      class="qa-range-hint"
                    >
                      ({{ q.min !== undefined ? `min: ${q.min}` : '' }}{{ q.min !== undefined && q.max !== undefined ? ', ' : '' }}{{ q.max !== undefined ? `max: ${q.max}` : '' }})
                    </text>
                  </template>
                </view>
              </view>
            </view>
          </template>
          <view v-else class="qa-empty">
            <text>No questionnaire for this activity</text>
          </view>

          <view v-if="canReview && selectedIsPending" class="review-note-wrap">
            <view class="qa-head">
              <text class="qa-section-title">Review note <text class="qa-optional">optional</text></text>
              <text class="qa-section-count">{{ reviewNote.length }} / 1000</text>
            </view>
            <view class="review-note-box">
              <up-textarea
                v-model="reviewNote"
                :maxlength="1000"
                :disabled="reviewSubmitting"
                placeholder="Add feedback for the student..."
              />
            </view>
          </view>
        </scroll-view>

        <view v-if="canReview && selectedIsPending" class="review-footer">
          <view v-if="reviewError" class="review-error" role="alert">
            <text>{{ reviewError }}</text>
          </view>
          <text class="review-footer-note">{{ approvalNote }}</text>
          <view class="review-actions">
            <button class="review-btn review-btn-reject" :disabled="reviewSubmitting" @click="handleReject">
              Reject
            </button>
            <button class="review-btn review-btn-approve" :disabled="reviewSubmitting" @click="handleApprove">
              <up-icon name="checkmark" size="16" color="#FFFFFF" />
              <text>{{ reviewSubmitting ? 'Approving…' : 'Approve' }}</text>
            </button>
          </view>
        </view>
        <view v-else class="review-footer review-footer-single">
          <button class="review-btn review-btn-ghost" @click="closeReview">Close</button>
        </view>
        <view class="sheet-safe-bottom" />
      </view>
    </up-popup>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.manager {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  font-family: $font-family;
  color: $text-primary;
  overflow-wrap: anywhere;
}

.manager * {
  box-sizing: border-box;
  max-width: 100%;
}

.manager :deep(.u-button) {
  font-family: $font-family;
}

.page-heading,
.summary-top,
.summary-title-wrap,
.capacity-row,
.capacity-left,
.list-toolbar,
.name-row,
.reg-time,
.reg-answer-hint,
.review-head,
.applicant-card,
.applicant-top,
.qa-head,
.review-actions,
.filter-header {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-width: 0;
}

.page-heading,
.review-head {
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.heading-copy,
.reg-copy,
.applicant-copy,
.review-head-copy,
.filter-head-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
  flex: 1;
}

.eyebrow {
  font-size: 20rpx;
  font-weight: 800;
  letter-spacing: 1.5rpx;
  color: #7b8392;
}

.page-title {
  font-size: 38rpx;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.22;
  color: $text-primary;
}

.filter-pill {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
  height: 64rpx;
  margin: 0;
  padding: 0 20rpx;
  border: 1rpx solid #e4e7ec;
  border-radius: 18rpx;
  background: #fff;
  color: #344054;
  font-family: $font-family;
  font-size: 22rpx;
  font-weight: 750;
  line-height: 1;
  box-shadow: 0 2rpx 8rpx rgba(16, 24, 40, 0.04);
}

.filter-pill.active {
  background: #fff1ed;
  border-color: #f8b4a8;
  color: #b42318;
}

.filter-pill::after,
.refresh-btn::after,
.filter-clear::after,
.filter-apply-btn::after,
.action-btn::after,
.review-close::after,
.review-btn::after,
.empty-clear-btn::after {
  border: 0;
}

.summary-card {
  display: flex;
  flex-direction: column;
  padding: 26rpx 28rpx 24rpx;
  border: 1rpx solid #eaecf0;
  border-radius: 32rpx;
  background: $surface;
  box-shadow: 0 4rpx 14rpx rgba(16, 24, 40, 0.045);
  min-width: 0;
}

.summary-top {
  justify-content: space-between;
}

.summary-title-wrap {
  gap: 12rpx;
}

.summary-title {
  font-size: 30rpx;
  font-weight: 800;
  letter-spacing: -0.01em;
  line-height: 1.3;
  color: #1a1a1a;
  overflow-wrap: anywhere;
}

.tiny-pill {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.05em;
  line-height: 1.4;
}

.tiny-pill.published {
  background: #e7f7ee;
  color: #127a43;
}

.tiny-pill.draft {
  background: #fff4e5;
  color: #b54708;
}

.summary-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-top: 14rpx;
}

.mini-meta {
  display: inline-flex;
  align-items: center;
  padding: 6rpx 12rpx;
  border-radius: 12rpx;
  background: #f4f5f7;
  color: #5d6472;
  font-size: 19rpx;
  font-weight: 700;
  line-height: 1.35;
}

.capacity-block {
  margin-top: 20rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid #f0f2f4;
}

.capacity-row {
  align-items: baseline;
  justify-content: space-between;
  gap: 16rpx;
}

.capacity-left {
  align-items: baseline;
  gap: 8rpx;
}

.capacity-value {
  flex-shrink: 0;
  font-size: 36rpx;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: #1a1a1a;
}

.capacity-main {
  font-size: 22rpx;
  font-weight: 650;
  line-height: 1.35;
  color: #667085;
  overflow-wrap: anywhere;
}

.capacity-side {
  flex-shrink: 0;
  font-size: 21rpx;
  font-weight: 750;
  line-height: 1.35;
  color: #475467;
  white-space: nowrap;
}

.capacity-track {
  height: 12rpx;
  border-radius: 999rpx;
  background: #eef2f4;
  overflow: hidden;
  margin-top: 14rpx;
}

.capacity-fill {
  height: 100%;
  border-radius: 999rpx;
  background: linear-gradient(90deg, #e63946, #ff8c42);
}

.priority-help {
  display: block;
  margin-top: 10rpx;
  font-size: 20rpx;
  font-weight: 600;
  line-height: 1.5;
  color: #7b8392;
}

.actions-row {
  display: flex;
  gap: 16rpx;
  min-width: 0;
}

.action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  height: 84rpx;
  margin: 0;
  padding: 0 24rpx;
  border-radius: 26rpx;
  font-family: $font-family;
  font-size: 25rpx;
  font-weight: 780;
  line-height: 1.2;
  white-space: nowrap;
  min-width: 0;
}

.action-primary {
  flex: 1.12;
  border: none;
  color: #fff;
  background: linear-gradient(135deg, #e63946 0%, #ff8c42 100%);
  box-shadow: 0 12rpx 28rpx rgba(230, 57, 70, 0.24);
}

.action-secondary {
  flex: 1;
  border: 1rpx solid #e4e7ec;
  background: #fff;
  color: #344054;
  box-shadow: 0 2rpx 8rpx rgba(16, 24, 40, 0.04);
}

.status-tabs {
  width: 100%;
  max-width: 100%;
  white-space: nowrap;
  margin-top: 4rpx;
}

.tabs-row {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  padding: 2rpx 2rpx 4rpx;
}

.status-tab {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  height: 60rpx;
  padding: 0 16rpx;
  border: 1rpx solid #eaecf0;
  border-radius: 999rpx;
  background: #fff;
  color: #475467;
  font-size: 21rpx;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
}

.status-tab .tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28rpx;
  padding: 2rpx 8rpx;
  border-radius: 999rpx;
  background: #f2f4f7;
  color: #667085;
  font-size: 17rpx;
  font-weight: 800;
  line-height: 1.45;
}

.status-tab.selected {
  background: #fff1ed;
  border-color: #f8b4a8;
  color: #b42318;
  box-shadow: 0 2rpx 6rpx rgba(230, 57, 70, 0.08);
}

.status-tab.selected .tab-count {
  background: #e63946;
  color: #fff;
}

.list-toolbar {
  justify-content: space-between;
  padding: 0 2rpx;
}

.list-count {
  font-size: 20rpx;
  font-weight: 650;
  line-height: 1.4;
  color: #7b8392;
}

.refresh-btn {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
  margin: 0;
  padding: 4rpx 0;
  border: none;
  background: transparent;
  color: #5d6472;
  font-family: $font-family;
  font-size: 20rpx;
  font-weight: 750;
  line-height: 1.3;
}

.reg-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.reg-card {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 18rpx 18rpx 18rpx 20rpx;
  border: 1rpx solid #eaecf0;
  border-radius: 28rpx;
  background: $surface;
  box-shadow: 0 4rpx 12rpx rgba(16, 24, 40, 0.04);
  min-width: 0;
}

.reg-card-pending {
  border-color: #fde3c3;
  background: #fffdf9;
  box-shadow: 0 5rpx 14rpx rgba(181, 71, 8, 0.07);
}

.reg-card-clickable {
  cursor: pointer;
}

.avatar {
  width: 76rpx;
  height: 76rpx;
  flex-shrink: 0;
  border-radius: 22rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 23rpx;
  font-weight: 800;
  letter-spacing: 0.01em;
  line-height: 1;
}

.avatar-lg {
  width: 84rpx;
  height: 84rpx;
  border-radius: 24rpx;
  font-size: 26rpx;
}

.avatar-red {
  background: #fff1ed;
  color: #c1121f;
}

.avatar-amber {
  background: #fff4e5;
  color: #b54708;
}

.avatar-blue {
  background: #eef4ff;
  color: #175cd3;
}

.avatar-green {
  background: #e7f7ee;
  color: #127a43;
}

.reg-copy {
  flex: 1 1 260rpx;
  gap: 4rpx;
  overflow-wrap: anywhere;
}

.name-row {
  justify-content: flex-start;
  gap: 10rpx;
  flex-wrap: wrap;
}

.reg-name {
  font-size: 26rpx;
  font-weight: 800;
  letter-spacing: -0.005em;
  line-height: 1.3;
  color: #1a1a1a;
  min-width: 0;
  overflow-wrap: anywhere;
}

.badge {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  background: #f2f4f7;
  color: #475467;
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.02em;
  line-height: 1.4;
  white-space: nowrap;
  max-width: 100%;
}

.badge-registered {
  background: #e7f7ee;
  color: #127a43;
}

.badge-pending {
  background: #fff4e5;
  color: #b54708;
}

.badge-waitlist {
  background: #eef4ff;
  color: #175cd3;
}

.badge-rejected {
  background: #fff1ed;
  color: #b42318;
}

.badge-withdrawn,
.badge-cancelled {
  background: #f2f4f7;
  color: #475467;
}

.reg-meta {
  display: block;
  font-size: 20rpx;
  font-weight: 600;
  line-height: 1.4;
  color: #667085;
  overflow-wrap: anywhere;
}

.reg-time {
  gap: 6rpx;
  margin-top: 2rpx;
  font-size: 19rpx;
  font-weight: 600;
  line-height: 1.4;
  color: #7b8392;
}

.reg-answer-hint {
  gap: 6rpx;
  margin-top: 2rpx;
  font-size: 18rpx;
  font-weight: 650;
  line-height: 1.4;
  color: #127a43;
}

.reg-time :deep(.u-icon),
.reg-answer-hint :deep(.u-icon) {
  flex-shrink: 0;
}

.review-chev {
  width: 52rpx;
  height: 52rpx;
  border-radius: 18rpx;
  background: #ffedd5;
  color: #b54708;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.empty-wrap {
  padding: $spacing-xl 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-sm;
}

.empty-clear-btn {
  margin: 0;
  padding: 12rpx 24rpx;
  border: 1rpx solid #f8b4a8;
  border-radius: 999rpx;
  background: #fff1ed;
  color: #b42318;
  font-family: $font-family;
  font-size: 21rpx;
  font-weight: 750;
}

.sheet-handle {
  width: 76rpx;
  height: 8rpx;
  border-radius: 999rpx;
  background: #d5d9e0;
  margin: 4rpx auto 18rpx;
  flex-shrink: 0;
}

/* ---------- filter sheet ---------- */
.filter-popup {
  max-height: 82vh;
  height: 82vh;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: #fff;
  border-radius: 40rpx 40rpx 0 0;
}

.filter-header {
  justify-content: space-between;
  align-items: flex-start;
  padding: 0 32rpx 22rpx;
  gap: 16rpx;
}

.filter-title {
  font-size: 34rpx;
  font-weight: 800;
  letter-spacing: -0.015em;
  line-height: 1.25;
  color: #1a1a1a;
}

.filter-sub {
  font-size: 21rpx;
  font-weight: 600;
  color: #667085;
  line-height: 1.4;
}

.filter-clear {
  flex-shrink: 0;
  margin: 8rpx 0 0;
  padding: 6rpx 0;
  border: none;
  background: transparent;
  color: #e63946;
  font-family: $font-family;
  font-size: 22rpx;
  font-weight: 750;
  line-height: 1.3;
}

.filter-body {
  flex: 1;
  min-height: 0;
  height: 0;
  padding: 0 32rpx 24rpx;
  width: 100%;
}

.filter-groups {
  display: flex;
  flex-direction: column;
  gap: 28rpx;
  width: 100%;
}

.filter-group {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  width: 100%;
}

.filter-group-nested {
  margin-top: 6rpx;
}

.filter-question {
  font-size: 24rpx;
  font-weight: 750;
  color: #344054;
  line-height: 1.4;
}

.filter-help {
  font-size: 20rpx;
  font-weight: 600;
  color: #7b8392;
  line-height: 1.45;
}

.filter-error {
  padding: 12rpx 16rpx;
  border-radius: 16rpx;
  background: #fef2f2;
  color: #991b1b;
  font-size: 20rpx;
  line-height: 1.45;
}

.filter-options {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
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
  border-radius: 22rpx;
}

.activity-filter-title {
  font-size: 24rpx;
  font-weight: 700;
  line-height: 1.35;
}

.activity-filter-date {
  font-size: 19rpx;
  opacity: 0.8;
  line-height: 1.35;
}

.filter-option {
  padding: 12rpx 22rpx;
  border-radius: 999rpx;
  border: 1rpx solid #e4e7ec;
  background: #fff;
  color: #475467;
  font-size: 21rpx;
  font-weight: 650;
  line-height: 1.35;
}

.filter-option.selected {
  background: #e63946;
  border-color: #e63946;
  color: #fff;
}

.filter-input-wrap {
  width: 100%;
  min-height: 76rpx;
  display: flex;
  align-items: center;
  padding: 0 18rpx;
  border: 1rpx solid #e4e7ec;
  border-radius: 22rpx;
  background: #fff;
}

.filter-input-wrap:focus-within {
  border-color: #f0b4a8;
  box-shadow: 0 0 0 4rpx rgba(230, 57, 70, 0.08);
}

.filter-input {
  width: 100%;
}

.filter-input-wrap :deep(.u-input),
.filter-input-wrap :deep(.u-input__content),
.filter-input-wrap :deep(.u-input__content__field-wrapper) {
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
  min-height: 0 !important;
}

.filter-input-wrap :deep(.u-input__content__field-wrapper__field),
.filter-input-wrap :deep(input) {
  font-family: $font-family !important;
  font-size: 23rpx !important;
  line-height: 1.45 !important;
  color: #1a1a1a !important;
  min-height: 44rpx !important;
}

.range-box {
  flex: 1;
  min-width: 0;
}

.filter-range {
  display: flex;
  align-items: center;
  gap: 14rpx;
  width: 100%;
}

.range-sep {
  color: #7b8392;
  font-size: 22rpx;
}

.filter-empty {
  text-align: center;
  padding: 40rpx 0;
  color: #7b8392;
  font-size: 22rpx;
}

.filter-footer {
  padding: 20rpx 32rpx 0;
  border-top: 1rpx solid #f0f2f4;
  flex-shrink: 0;
}

.filter-apply-btn {
  width: 100%;
  height: 88rpx;
  margin: 0;
  border: none;
  border-radius: 26rpx;
  background: linear-gradient(135deg, #e63946 0%, #ff8c42 100%);
  color: #fff;
  font-family: $font-family;
  font-size: 26rpx;
  font-weight: 780;
  box-shadow: 0 12rpx 28rpx rgba(230, 57, 70, 0.25);
}

.sheet-safe-bottom {
  height: calc(24rpx + env(safe-area-inset-bottom, 0px));
  flex-shrink: 0;
}

/* ---------- review sheet ---------- */
.review-sheet {
  display: flex;
  flex-direction: column;
  max-height: 88vh;
  min-height: 0;
  background: #fff;
  border-radius: 44rpx 44rpx 0 0;
  padding: 16rpx 32rpx 0;
}

.review-head {
  padding-bottom: 20rpx;
}

.review-title {
  display: block;
  font-size: 34rpx;
  font-weight: 800;
  letter-spacing: -0.015em;
  line-height: 1.25;
  color: #1a1a1a;
}

.review-sub {
  display: block;
  margin-top: 4rpx;
  font-size: 21rpx;
  font-weight: 600;
  color: #667085;
  line-height: 1.4;
}

.review-close {
  width: 58rpx;
  height: 58rpx;
  flex-shrink: 0;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 999rpx;
  background: #f4f5f7;
  display: flex;
  align-items: center;
  justify-content: center;
}

.review-body {
  flex: 1;
  min-height: 0;
  max-height: 58vh;
  width: 100%;
}

.applicant-card {
  align-items: center;
  gap: 18rpx;
  background: #f8f9fb;
  border: 1rpx solid #eef0f3;
  border-radius: 28rpx;
  padding: 18rpx 20rpx;
  margin-bottom: 22rpx;
}

.applicant-top {
  gap: 10rpx;
  flex-wrap: wrap;
  justify-content: flex-start;
}

.applicant-name {
  font-size: 28rpx;
  font-weight: 800;
  letter-spacing: -0.005em;
  color: #1a1a1a;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.applicant-sub {
  display: block;
  margin-top: 4rpx;
  font-size: 20rpx;
  font-weight: 600;
  color: #667085;
  line-height: 1.4;
}

.applicant-meta {
  display: block;
  margin-top: 4rpx;
  font-size: 19rpx;
  font-weight: 600;
  color: #7b8392;
  line-height: 1.4;
}

.qa-head {
  justify-content: space-between;
  gap: 12rpx;
  margin-bottom: 12rpx;
}

.qa-section-title {
  font-size: 22rpx;
  font-weight: 800;
  color: #1f1d1b;
  line-height: 1.4;
}

.qa-section-count {
  flex-shrink: 0;
  font-size: 19rpx;
  font-weight: 650;
  color: #98a2b3;
  line-height: 1.4;
}

.qa-optional {
  margin-left: 4rpx;
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.04em;
  color: #98a2b3;
  text-transform: uppercase;
}

.qa-stack {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.qa-item {
  background: #fff;
  border: 1rpx solid #eaecf0;
  border-radius: 24rpx;
  padding: 16rpx 20rpx;
  box-shadow: 0 2rpx 7rpx rgba(16, 24, 40, 0.03);
}

.qa-question {
  display: block;
  font-size: 19rpx;
  font-weight: 800;
  color: #667085;
  letter-spacing: 0.01em;
  line-height: 1.35;
}

.qa-answer {
  margin-top: 6rpx;
  font-size: 23rpx;
  font-weight: 650;
  color: #1a1a1a;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.qa-link {
  color: #175cd3;
  font-weight: 700;
}

.qa-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
}

.qa-choice {
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  border: 1rpx solid #e4e7ec;
  background: #fff;
  color: #667085;
  font-size: 20rpx;
  font-weight: 650;
  line-height: 1.35;
}

.qa-choice.selected {
  background: #e63946;
  border-color: #e63946;
  color: #fff;
}

.qa-range-hint {
  margin-left: 8rpx;
  color: #98a2b3;
  font-size: 19rpx;
}

.qa-empty {
  text-align: center;
  padding: 36rpx 16rpx;
  color: #667085;
  font-size: 22rpx;
}

.review-note-wrap {
  margin-top: 24rpx;
  display: flex;
  flex-direction: column;
}

.review-note-box {
  border: 1rpx solid #d5d9e0;
  border-radius: 24rpx;
  padding: 14rpx 18rpx;
  background: #fff;
  box-shadow: 0 1rpx 3rpx rgba(16, 24, 40, 0.03);
}

.review-note-box.disabled {
  opacity: 0.65;
}

.review-note-box :deep(.u-textarea) {
  background: transparent !important;
  padding: 0 !important;
  border: none !important;
}

.review-note-box :deep(.u-textarea__field),
.review-note-box :deep(textarea) {
  font-family: $font-family !important;
  font-size: 23rpx !important;
  line-height: 1.5 !important;
  color: #1a1a1a !important;
  min-height: 84rpx !important;
}

.review-footer {
  flex-shrink: 0;
  padding-top: 16rpx;
}

.review-footer-note {
  display: block;
  margin-bottom: 12rpx;
  text-align: center;
  font-size: 19rpx;
  font-weight: 600;
  color: #7b8392;
  line-height: 1.4;
}

.review-error {
  margin-bottom: 12rpx;
  padding: 12rpx 16rpx;
  border-radius: 16rpx;
  background: #fef2f2;
  color: #991b1b;
  font-size: 21rpx;
  line-height: 1.45;
}

.review-actions {
  display: grid;
  grid-template-columns: 0.82fr 1.18fr;
  gap: 14rpx;
}

.review-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  height: 86rpx;
  margin: 0;
  padding: 0 20rpx;
  border-radius: 26rpx;
  font-family: $font-family;
  font-size: 25rpx;
  font-weight: 780;
  line-height: 1.2;
}

.review-btn-reject {
  border: 1rpx solid #fecdca;
  background: #fff;
  color: #b42318;
  box-shadow: 0 2rpx 8rpx rgba(16, 24, 40, 0.04);
}

.review-btn-approve {
  border: none;
  background: linear-gradient(135deg, #e63946 0%, #ff8c42 100%);
  color: #fff;
  box-shadow: 0 12rpx 28rpx rgba(230, 57, 70, 0.25);
}

.review-btn-ghost {
  width: 100%;
  border: 1rpx solid #e4e7ec;
  background: #fff;
  color: #344054;
}

.review-btn[disabled] {
  opacity: 0.6;
}

.review-footer-single {
  padding-bottom: 4rpx;
}

@media screen and (max-width: 360px) {
  .manager {
    gap: 16rpx;
  }

  .page-title {
    font-size: 34rpx;
  }

  .summary-card {
    padding: 20rpx 20rpx 18rpx;
  }

  .summary-title {
    font-size: 27rpx;
  }

  .capacity-block {
    margin-top: 16rpx;
    padding-top: 14rpx;
  }

  .capacity-value {
    font-size: 32rpx;
  }

  .capacity-main,
  .capacity-side {
    font-size: 20rpx;
  }

  .action-btn {
    height: 76rpx;
    font-size: 23rpx;
    border-radius: 22rpx;
  }

  .status-tab {
    height: 54rpx;
    padding: 0 12rpx;
    font-size: 19rpx;
  }

  .reg-card {
    padding: 14rpx;
    gap: 14rpx;
  }

  .avatar {
    width: 68rpx;
    height: 68rpx;
    border-radius: 20rpx;
    font-size: 21rpx;
  }

  .reg-name {
    font-size: 24rpx;
  }

  .reg-meta,
  .reg-time {
    font-size: 18rpx;
  }

  .review-sheet {
    padding: 14rpx 24rpx 0;
  }

  .review-body {
    max-height: 62vh;
  }

  .review-note-wrap {
    margin-top: 16rpx;
  }

  .qa-stack {
    gap: 10rpx;
  }
}
</style>
