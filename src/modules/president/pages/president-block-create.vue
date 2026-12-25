<script setup lang="ts">
import { onLoad, onUnload } from '@dcloudio/uni-app';
import { computed, nextTick, ref, watch } from 'vue';
import { getActivities } from '@/app/data/api/activities.api';
import { getActivityDetailForPresident, searchStudents } from '@/app/data/api/president.api';
import { createBlocks, getBlockCandidates } from '@/app/data/api/student-blocks.api';
import type { ActivitySummary } from '@/app/data/models/activity.models';
import type { StudentSearchResult } from '@/app/data/models/president.models';
import type { BlockCandidate, BlockStudentInfo, CreateBlocksResponse } from '@/app/data/models/student-blocks.models';
import { parseBlockApiError } from '@/app/data/models/student-blocks.models';
import { APP_ROUTES } from '@/app/routes/app-routes';
import { getStorageValue, removeStorageValue } from '@/app/core/services/storage.service';
import { bounceOutOfPresidentArea, handlePresidentApiError, usePresidentOrg } from '../composables/use-president-org';
import {
  BLOCK_HANDOFF_KEY,
  attendanceKindLabel,
  attendanceReason,
  describeStudentAttendance,
  isUsableHandoff,
  type AttendanceBlockHandoff,
  type HandoffStudent,
} from '../utils/block-handoff';
import { goBackOr, returnToOrRedirect } from '../utils/navigation';
import {
  MAX_ACTIVITIES_MAX,
  MAX_ACTIVITIES_MIN,
  REASON_MAX,
  SOURCE_ACTIVITIES_LIMIT,
  STUDENT_IDS_LIMIT,
  buildCreateBlocksPayload,
  describeBlockRules,
  excludedCandidateIds,
  expiryPreset,
  formatBlockDate,
  formatBlockDateTime,
  initialsOf,
  joinActivityTitles,
  matchesStudentQuery,
  pluralize,
  selectableCandidates,
  studentMeta,
  suggestReason,
  validateBlockForm,
} from '../utils/student-blocks';

type Step = 1 | 2 | 3 | 'done';
type ActivityFilter = 'ALL' | 'PUBLISHED' | 'COMPLETED';
type PickActivity = Pick<ActivitySummary, 'id' | 'title' | 'status'> & {
  start_date?: string | null;
  current_participants?: number;
  max_participants?: number | null;
};

const ACTIVITY_PAGE_SIZE = 20;
const CANDIDATE_SEARCH_THRESHOLD = 8;
const PREVIEW_STUDENTS = 5;
const GENERIC_REASONS = ['Repeated no-shows', 'Late cancellations', 'Code of conduct violation'];
const DATE_PRESETS = [{ days: 7, label: '1 week' }, { days: 30, label: '1 month' }, { days: 90, label: '3 months' }];
const COUNT_PRESETS = [1, 2, 3, 5];
const activityFilters: Array<{ value: ActivityFilter; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'COMPLETED', label: 'Past' },
];

const { org, load } = usePresidentOrg();
const step = ref<Step>(1);
const entryWithStudent = ref(false);
// Set when arriving from the attendance roster: only students who missed sessions start ticked.
const handoff = ref<AttendanceBlockHandoff | null>(null);
const handoffById = computed(() => new Map<number, HandoffStudent>((handoff.value?.students ?? []).map((student) => [student.id, student])));
const handoffActive = computed(() => Boolean(handoff.value) && sourceKey.value === String(handoff.value?.activityId));

// ── Step 1: activities ────────────────────────────────────────────────────────
const activities = ref<PickActivity[]>([]);
const activityIndex = ref<Record<number, PickActivity>>({});
const activityFilter = ref<ActivityFilter>('ALL');
const activityQuery = ref('');
const activitiesLoading = ref(false);
const activitiesError = ref(false);
const activitiesMore = ref(true);
const selectedActivityIds = ref<number[]>([]);
let activitySkip = 0;
let activitiesSequence = 0;

// ── Step 2: students ──────────────────────────────────────────────────────────
const candidates = ref<BlockCandidate[]>([]);
const candidatesKey = ref<string | null>(null);
const candidatesLoading = ref(false);
const candidatesError = ref('');
const ticked = ref<Set<number>>(new Set());
const candidateQuery = ref('');
const manualStudents = ref<StudentSearchResult[]>([]);
const studentQuery = ref('');
const studentResults = ref<StudentSearchResult[]>([]);
const studentSearching = ref(false);
const studentSearchError = ref('');
const studentSearched = ref(false);
let studentTimer: ReturnType<typeof setTimeout> | null = null;
let studentSequence = 0;
let candidatesSequence = 0;

// ── Step 3: reason + rules ────────────────────────────────────────────────────
const reason = ref('');
const useDate = ref(false);
const useCount = ref(false);
const expiresAt = ref<string | null>(null);
const maxActivities = ref(1);
const showDatePicker = ref(false);
const datePickerValue = ref(Date.now());
const showErrors = ref(false);

// ── Submit / result ───────────────────────────────────────────────────────────
const submitting = ref(false);
const submitError = ref('');
const result = ref<CreateBlocksResponse | null>(null);
const showAllBlocked = ref(false);

const selectedActivities = computed(() => selectedActivityIds.value.map((id) => activityIndex.value[id]).filter(Boolean) as PickActivity[]);
const selectedActivityTitles = computed(() => selectedActivities.value.map((activity) => activity.title));
const sourceKey = computed(() => [...selectedActivityIds.value].sort((a, b) => a - b).join(','));
const hasSources = computed(() => selectedActivityIds.value.length > 0);

const visibleActivities = computed(() => {
  const term = activityQuery.value.trim().toLowerCase();
  return activities.value.filter((activity) => {
    if (activity.status !== 'PUBLISHED' && activity.status !== 'COMPLETED') return false;
    if (activityFilter.value !== 'ALL' && activity.status !== activityFilter.value) return false;
    return !term || activity.title.toLowerCase().includes(term);
  });
});

const candidateIds = computed(() => new Set(candidates.value.map((candidate) => candidate.student_id)));
const selectableList = computed(() => selectableCandidates(candidates.value));
const alreadyBlockedCount = computed(() => candidates.value.length - selectableList.value.length);
const tickedCount = computed(() => selectableList.value.filter((candidate) => ticked.value.has(candidate.student_id)).length);
// Manually added students who are also candidates are handled through the candidate list instead.
const manualOnly = computed(() => manualStudents.value.filter((student) => !candidateIds.value.has(student.student_id)));
const finalCount = computed(() => tickedCount.value + manualOnly.value.length);
const excludedIds = computed(() => (hasSources.value ? excludedCandidateIds(candidates.value, ticked.value) : []));
// "Everyone except N" breaks down above the API's exclusion limit (e.g. 20 no-shows out of 600 registrants),
// so in that case the ticked students are sent explicitly instead.
const explicitMode = computed(() => hasSources.value && excludedIds.value.length > STUDENT_IDS_LIMIT);
const payloadStudentIds = computed(() => [
  ...(explicitMode.value ? selectableList.value.filter((candidate) => ticked.value.has(candidate.student_id)).map((candidate) => candidate.student_id) : []),
  ...manualOnly.value.map((student) => student.student_id),
]);
const showCandidateSearch = computed(() => candidates.value.length > CANDIDATE_SEARCH_THRESHOLD);
const filteredCandidates = computed(() => candidates.value.filter((candidate) => matchesStudentQuery(candidate, candidateQuery.value)));
const allTicked = computed(() => selectableList.value.length > 0 && tickedCount.value === selectableList.value.length);

const effectiveExpiresAt = computed(() => (useDate.value ? expiresAt.value : null));
const effectiveMaxActivities = computed(() => (useCount.value ? maxActivities.value : null));
function runValidation() {
  return validateBlockForm({
    reason: reason.value,
    expiresAt: effectiveExpiresAt.value,
    maxActivities: effectiveMaxActivities.value,
    studentCount: finalCount.value,
    manualCount: payloadStudentIds.value.length,
    excludedCount: explicitMode.value ? 0 : excludedIds.value.length,
  }, Date.now());
}
const validation = computed(runValidation);
const rulesSentence = computed(() => describeBlockRules({ expires_at: effectiveExpiresAt.value, max_activities: effectiveMaxActivities.value }));
const reasonChips = computed(() => {
  const suggestion = suggestReason(selectedActivityTitles.value);
  return suggestion ? [suggestion, ...GENERIC_REASONS] : GENERIC_REASONS;
});
const showReasonChips = computed(() => !reason.value.trim() || reasonChips.value.includes(reason.value));
const previewNames = computed(() => {
  const names = [
    ...selectableList.value.filter((candidate) => ticked.value.has(candidate.student_id)).map((candidate) => candidate.name),
    ...manualOnly.value.map((student) => student.name),
  ];
  const shown = names.slice(0, 3).join(', ');
  return names.length > 3 ? `${shown} and ${names.length - 3} more` : shown;
});
const stepTitle = computed(() => {
  if (step.value === 1) return 'Choose activities';
  if (step.value === 2) return 'Choose students';
  if (step.value === 3) return 'Reason & rules';
  return 'Done';
});
const isDirty = computed(() => step.value !== 'done' && (selectedActivityIds.value.length > 0 || manualStudents.value.length > 0 || reason.value.trim().length > 0));
const blockedPreview = computed(() => {
  const list = result.value?.blocked ?? [];
  return showAllBlocked.value ? list : list.slice(0, PREVIEW_STUDENTS);
});

watch(activityFilter, () => { void fetchActivities(true); });
watch(studentQuery, onStudentQueryInput);
watch(useDate, (on) => {
  if (on && !expiresAt.value) expiresAt.value = expiryPreset(30, Date.now()).toISOString();
});

function scrollTop() {
  void nextTick(() => uni.pageScrollTo({ scrollTop: 0, duration: 200 }));
}

function toPick(activity: ActivitySummary): PickActivity {
  return {
    id: activity.id,
    title: activity.title,
    status: activity.status,
    start_date: activity.start_date,
    current_participants: activity.current_participants,
    max_participants: activity.max_participants,
  };
}

// ── Activities ────────────────────────────────────────────────────────────────
async function fetchActivities(reset = false) {
  if (!org.value) return;
  if (!reset && (activitiesLoading.value || !activitiesMore.value)) return;
  const sequence = ++activitiesSequence;
  if (reset) {
    activitySkip = 0;
    activitiesMore.value = true;
    activities.value = [];
  }
  activitiesLoading.value = true;
  activitiesError.value = false;
  try {
    // Draft/cancelled activities cannot have registrations; keep paging a few times so "All" never looks empty by accident.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const items = await getActivities({
        org_id: org.value.orgId,
        status: activityFilter.value === 'ALL' ? undefined : activityFilter.value,
        skip: activitySkip,
        limit: ACTIVITY_PAGE_SIZE,
      });
      if (sequence !== activitiesSequence) return;
      activitySkip += items.length;
      activitiesMore.value = items.length === ACTIVITY_PAGE_SIZE;
      const picks = items.map(toPick);
      activities.value = [...activities.value, ...picks];
      activityIndex.value = { ...activityIndex.value, ...Object.fromEntries(picks.map((pick) => [pick.id, pick])) };
      if (!activitiesMore.value || visibleActivities.value.length >= 8) break;
    }
  } catch (error) {
    if (sequence !== activitiesSequence) return;
    if (!await handlePresidentApiError(error)) activitiesError.value = true;
  } finally {
    if (sequence === activitiesSequence) activitiesLoading.value = false;
  }
}

function toggleActivity(activity: PickActivity) {
  if (selectedActivityIds.value.includes(activity.id)) {
    selectedActivityIds.value = selectedActivityIds.value.filter((id) => id !== activity.id);
    return;
  }
  if (selectedActivityIds.value.length >= SOURCE_ACTIVITIES_LIMIT) {
    uni.showToast({ title: `Pick up to ${SOURCE_ACTIVITIES_LIMIT} activities`, icon: 'none' });
    return;
  }
  selectedActivityIds.value = [...selectedActivityIds.value, activity.id];
}

function removeActivity(id: number) {
  selectedActivityIds.value = selectedActivityIds.value.filter((value) => value !== id);
}

function activityMeta(activity: PickActivity): string {
  const parts: string[] = [];
  const date = formatBlockDate(activity.start_date);
  if (date) parts.push(date);
  if (typeof activity.current_participants === 'number') {
    parts.push(activity.max_participants ? `${activity.current_participants}/${activity.max_participants} registered` : `${activity.current_participants} registered`);
  }
  return parts.join(' · ');
}

// ── Candidates ────────────────────────────────────────────────────────────────
async function loadCandidates(force = false) {
  if (!org.value || !hasSources.value) return;
  if (!force && candidatesKey.value === sourceKey.value && !candidatesError.value) return;
  const sequence = ++candidatesSequence;
  const key = sourceKey.value;
  candidatesLoading.value = true;
  candidatesError.value = '';
  try {
    const response = await getBlockCandidates(org.value.orgId, [...selectedActivityIds.value].sort((a, b) => a - b));
    if (sequence !== candidatesSequence) return;
    candidates.value = response.candidates;
    candidatesKey.value = key;
    const selectable = selectableCandidates(response.candidates);
    const useHandoff = Boolean(handoff.value) && key === String(handoff.value?.activityId);
    ticked.value = new Set(
      (useHandoff ? selectable.filter((candidate) => handoffById.value.has(candidate.student_id)) : selectable)
        .map((candidate) => candidate.student_id),
    );
    candidateQuery.value = '';
  } catch (error) {
    if (sequence !== candidatesSequence) return;
    if (!await handlePresidentApiError(error)) candidatesError.value = parseBlockApiError(error, 'Could not load the students for these activities.');
  } finally {
    if (sequence === candidatesSequence) candidatesLoading.value = false;
  }
}

function toggleCandidate(candidate: BlockCandidate) {
  if (candidate.already_blocked) return;
  const next = new Set(ticked.value);
  if (next.has(candidate.student_id)) next.delete(candidate.student_id);
  else next.add(candidate.student_id);
  ticked.value = next;
}

function tickAll() {
  ticked.value = new Set(selectableList.value.map((candidate) => candidate.student_id));
}

function untickAll() {
  ticked.value = new Set();
}

function attendanceLabel(candidate: BlockCandidate): string {
  const info = handoffActive.value ? handoffById.value.get(candidate.student_id) : undefined;
  return info ? describeStudentAttendance(info) : '';
}

function registeredInLabel(candidate: BlockCandidate): string {
  if (handoffActive.value) return '';
  const total = selectedActivityIds.value.length;
  if (total <= 1) return '';
  const titles = candidate.registered_activity_ids.map((id) => activityIndex.value[id]?.title).filter(Boolean) as string[];
  if (candidate.registered_activity_ids.length === total) return `Registered in all ${total} activities`;
  return titles.length ? `Registered in ${joinActivityTitles(titles, 2)}` : `Registered in ${candidate.registered_activity_ids.length} of ${total} activities`;
}

// ── Manual student search ─────────────────────────────────────────────────────
function clearStudentTimer() {
  if (studentTimer) clearTimeout(studentTimer);
  studentTimer = null;
}

function onStudentQueryInput() {
  studentSequence += 1;
  clearStudentTimer();
  studentSearchError.value = '';
  const term = studentQuery.value.trim();
  if (term.length < 2) {
    studentSearching.value = false;
    studentSearched.value = false;
    studentResults.value = [];
    return;
  }
  studentTimer = setTimeout(() => { void runStudentSearch(term); }, 300);
}

async function runStudentSearch(term: string) {
  const sequence = ++studentSequence;
  studentSearching.value = true;
  studentSearchError.value = '';
  try {
    const found = await searchStudents(term, 20);
    if (sequence !== studentSequence) return;
    studentResults.value = found;
    studentSearched.value = true;
  } catch (error) {
    if (sequence !== studentSequence) return;
    studentResults.value = [];
    if (!await handlePresidentApiError(error)) studentSearchError.value = 'Could not search students. Please try again.';
  } finally {
    if (sequence === studentSequence) studentSearching.value = false;
  }
}

type StudentChipState = 'add' | 'added' | 'listed' | 'blocked';

function studentState(student: StudentSearchResult): StudentChipState {
  const candidate = candidates.value.find((item) => item.student_id === student.student_id);
  if (candidate?.already_blocked) return 'blocked';
  if (candidate) return ticked.value.has(candidate.student_id) ? 'listed' : 'add';
  return manualStudents.value.some((item) => item.student_id === student.student_id) ? 'added' : 'add';
}

function addStudent(student: StudentSearchResult) {
  const state = studentState(student);
  if (state === 'blocked') {
    uni.showToast({ title: `${student.name} is already blocked`, icon: 'none' });
    return;
  }
  if (state === 'listed' || state === 'added') return;
  if (candidateIds.value.has(student.student_id)) {
    const next = new Set(ticked.value);
    next.add(student.student_id);
    ticked.value = next;
    uni.showToast({ title: `${student.name} is in the list above — ticked`, icon: 'none' });
    return;
  }
  manualStudents.value = [...manualStudents.value, student];
}

function removeManual(studentId: number) {
  manualStudents.value = manualStudents.value.filter((student) => student.student_id !== studentId);
}

// ── Rules ─────────────────────────────────────────────────────────────────────
function pickDatePreset(days: number) {
  expiresAt.value = expiryPreset(days, Date.now()).toISOString();
}

function datePresetActive(days: number): boolean {
  return expiresAt.value === expiryPreset(days, Date.now()).toISOString();
}

function openDatePicker() {
  datePickerValue.value = expiresAt.value ? new Date(expiresAt.value).getTime() : Date.now() + 7 * 24 * 60 * 60 * 1000;
  showDatePicker.value = true;
}

function confirmDate() {
  const value = new Date(datePickerValue.value);
  if (!Number.isNaN(value.getTime())) expiresAt.value = value.toISOString();
  showDatePicker.value = false;
}

function setCount(value: number) {
  maxActivities.value = Math.min(MAX_ACTIVITIES_MAX, Math.max(MAX_ACTIVITIES_MIN, Math.round(value)));
}

// ── Navigation ────────────────────────────────────────────────────────────────
function goToStep(next: Step) {
  step.value = next;
  scrollTop();
}

async function nextFromActivities() {
  if (!hasSources.value) return;
  goToStep(2);
  await loadCandidates();
}

function skipToStudents() {
  goToStep(2);
}

function nextFromStudents() {
  if (candidatesLoading.value) return;
  if (finalCount.value < 1) {
    uni.showToast({ title: 'Select at least one student', icon: 'none' });
    return;
  }
  goToStep(3);
}

function exitPage() {
  goBackOr(APP_ROUTES.PRESIDENT_BLOCKS);
}

function requestExit() {
  if (!isDirty.value) return exitPage();
  uni.showModal({
    title: 'Discard this block?',
    content: 'Your selections will be lost.',
    confirmText: 'Discard',
    confirmColor: '#E63946',
    success: (response) => { if (response.confirm) exitPage(); },
  });
}

function goPrev() {
  if (step.value === 3) return goToStep(2);
  if (step.value === 2) return entryWithStudent.value && !hasSources.value ? requestExit() : goToStep(1);
  if (step.value === 1) return requestExit();
}

// ── Submit ────────────────────────────────────────────────────────────────────
function confirmBlock(): Promise<boolean> {
  const rules = rulesSentence.value;
  return new Promise((resolve) => {
    uni.showModal({
      title: `Block ${pluralize(finalCount.value, 'student')}?`,
      content: `${rules}\n\nThis does not cancel any existing registrations.`,
      confirmText: 'Block',
      confirmColor: '#E63946',
      success: (response) => resolve(Boolean(response.confirm)),
      fail: () => resolve(false),
    });
  });
}

async function submit() {
  if (submitting.value || !org.value) return;
  showErrors.value = true;
  submitError.value = '';
  const { valid, errors } = runValidation();
  if (!valid) {
    const first = errors.students ?? errors.reason ?? errors.rules ?? errors.expiresAt ?? errors.maxActivities ?? 'Please check the form.';
    uni.showToast({ title: first, icon: 'none', duration: 2800 });
    if (errors.students) goToStep(2);
    return;
  }
  if (!await confirmBlock()) return;

  submitting.value = true;
  try {
    result.value = await createBlocks(org.value.orgId, buildCreateBlocksPayload({
      sourceActivityIds: explicitMode.value ? [] : selectedActivityIds.value,
      excludeStudentIds: explicitMode.value ? [] : excludedIds.value,
      manualStudentIds: payloadStudentIds.value,
      reason: reason.value,
      expiresAt: effectiveExpiresAt.value,
      maxActivities: effectiveMaxActivities.value,
    }));
    showAllBlocked.value = false;
    goToStep('done');
  } catch (error) {
    if (await handlePresidentApiError(error)) return;
    submitError.value = parseBlockApiError(error, 'Could not create the block. Please try again.');
    uni.showToast({ title: submitError.value, icon: 'none', duration: 3200 });
    scrollTop();
  } finally {
    submitting.value = false;
  }
}

function resetForAnother() {
  result.value = null;
  selectedActivityIds.value = [];
  candidates.value = [];
  candidatesKey.value = null;
  ticked.value = new Set();
  handoff.value = null;
  manualStudents.value = [];
  studentQuery.value = '';
  reason.value = '';
  useDate.value = false;
  useCount.value = false;
  expiresAt.value = null;
  maxActivities.value = 1;
  showErrors.value = false;
  submitError.value = '';
  entryWithStudent.value = false;
  goToStep(1);
}

function openBlocks() {
  returnToOrRedirect(APP_ROUTES.PRESIDENT_BLOCKS);
}

// ── Entry ─────────────────────────────────────────────────────────────────────
function safeDecode(value: string | undefined): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function readQueryNumber(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

async function preselectActivity(activityId: number) {
  try {
    const detail = await getActivityDetailForPresident(activityId);
    if (detail.status !== 'PUBLISHED' && detail.status !== 'COMPLETED') return;
    const pick: PickActivity = { id: detail.id, title: detail.title, status: detail.status as PickActivity['status'], start_date: detail.sessions[0]?.start_time ?? null };
    activityIndex.value = { ...activityIndex.value, [pick.id]: pick };
    if (!selectedActivityIds.value.includes(pick.id)) selectedActivityIds.value = [...selectedActivityIds.value, pick.id];
  } catch (error) {
    await handlePresidentApiError(error);
  }
}

onLoad(async (query = {}) => {
  if (!await load()) return bounceOutOfPresidentArea();
  const params = query as Record<string, string | undefined>;
  const studentId = readQueryNumber(params.studentId);
  const activityId = readQueryNumber(params.activityId);

  if (studentId) {
    entryWithStudent.value = true;
    manualStudents.value = [{
      student_id: studentId,
      name: safeDecode(params.name) || `Student #${studentId}`,
      university_id: safeDecode(params.universityId),
      department: safeDecode(params.department) || undefined,
      year: readQueryNumber(params.year) ?? undefined,
    }];
    step.value = 2;
  }

  const stored = activityId && !studentId ? getStorageValue<unknown>(BLOCK_HANDOFF_KEY) : null;
  removeStorageValue(BLOCK_HANDOFF_KEY);
  if (activityId && isUsableHandoff(stored, activityId, Date.now())) {
    handoff.value = stored;
    reason.value = attendanceReason(stored.kind, stored.activityTitle);
    step.value = 2;
  }

  await Promise.all([fetchActivities(true), activityId ? preselectActivity(activityId) : Promise.resolve()]);

  if (handoff.value) {
    if (hasSources.value) await loadCandidates();
    else {
      // The activity couldn't be preselected (e.g. it is no longer published) — fall back to the normal flow.
      handoff.value = null;
      reason.value = '';
      step.value = 1;
    }
  }
});

onUnload(() => {
  clearStudentTimer();
  studentSequence += 1;
  candidatesSequence += 1;
  activitiesSequence += 1;
});

function asStudentLine(student: BlockStudentInfo): string {
  return studentMeta(student);
}
</script>

<template>
  <view class="page">
    <!-- Header -->
    <view class="topbar">
      <view v-if="step !== 'done'" class="back" hover-class="back-hover" @click="goPrev">
        <up-icon :name="step === 1 ? 'close' : 'arrow-left'" size="18" color="#1A1A1A" />
      </view>
      <view class="topbar-copy">
        <text class="eyebrow">{{ org?.orgName || 'Organization' }}</text>
        <text class="title">{{ step === 'done' ? 'Block created' : 'Block students' }}</text>
      </view>
    </view>

    <view v-if="step !== 'done'" class="stepper">
      <view v-for="n in 3" :key="n" class="step-seg" :class="{ done: typeof step === 'number' && n < step, active: n === step }" />
      <text class="step-label">Step {{ step }} of 3 · {{ stepTitle }}</text>
    </view>

    <!-- ───────────── STEP 1: activities ───────────── -->
    <template v-if="step === 1">
      <view class="intro">
        <text class="intro-title">Which activities did they register for?</text>
        <text class="intro-copy">We'll list everyone registered in the activities you pick. You choose who actually gets blocked in the next step.</text>
      </view>

      <view v-if="selectedActivities.length" class="selected-bar">
        <view v-for="activity in selectedActivities" :key="activity.id" class="sel-chip" @click="removeActivity(activity.id)">
          <text class="sel-chip-text">{{ activity.title }}</text>
          <text class="sel-chip-x">✕</text>
        </view>
      </view>

      <view class="pills">
        <view v-for="item in activityFilters" :key="item.value" class="pill" :class="{ active: activityFilter === item.value }" @click="activityFilter = item.value">{{ item.label }}</view>
      </view>

      <view class="search"><up-input v-model="activityQuery" placeholder="Search activities" border="surround" clearable prefixIcon="search" prefixIconStyle="font-size: 20px; color: #909399" /></view>

      <view v-if="activitiesLoading && !activities.length" class="skeletons">
        <view v-for="n in 3" :key="n" class="skeleton-card"><view class="sk sk-line w60" /><view class="sk sk-line w40" /></view>
      </view>

      <view v-else-if="activitiesError && !activities.length" class="state-card">
        <text class="state-title">Couldn't load activities</text>
        <up-button type="primary" size="small" @click="fetchActivities(true)">Try again</up-button>
      </view>

      <view v-else-if="!visibleActivities.length && !activitiesLoading" class="state-card">
        <text class="state-icon">📋</text>
        <text class="state-title">No activities to show</text>
        <text class="state-copy">Only published and past activities can have registered students.</text>
      </view>

      <view v-else class="list">
        <view
          v-for="activity in visibleActivities"
          :key="activity.id"
          class="pick-card"
          :class="{ picked: selectedActivityIds.includes(activity.id) }"
          @click="toggleActivity(activity)"
        >
          <view class="check" :class="{ on: selectedActivityIds.includes(activity.id) }"><text v-if="selectedActivityIds.includes(activity.id)">✓</text></view>
          <view class="pick-copy">
            <text class="pick-title">{{ activity.title }}</text>
            <text class="pick-meta">{{ activityMeta(activity) }}</text>
          </view>
          <view class="status-tag" :class="activity.status === 'COMPLETED' ? 'tag-past' : 'tag-live'">{{ activity.status === 'COMPLETED' ? 'Past' : 'Published' }}</view>
        </view>

        <view v-if="activitiesMore" class="load-more" @click="fetchActivities()">
          <text>{{ activitiesLoading ? 'Loading…' : 'Load more activities' }}</text>
        </view>
      </view>

      <view class="alt-link" @click="skipToStudents">
        <text>Or block specific students by name</text><up-icon name="arrow-right" size="13" color="#E63946" />
      </view>
    </template>

    <!-- ───────────── STEP 2: students ───────────── -->
    <template v-else-if="step === 2">
      <view class="intro">
        <text class="intro-title">Who should be blocked?</text>
        <text v-if="hasSources" class="intro-copy">
          Registered in <text class="strong">{{ joinActivityTitles(selectedActivityTitles) }}</text>.
          <text class="link" @click="goToStep(1)">Change</text>
        </text>
        <text v-else class="intro-copy">Search for the students you want to block.</text>
      </view>

      <template v-if="hasSources">
        <view v-if="candidatesLoading" class="skeletons">
          <view v-for="n in 4" :key="n" class="skeleton-card"><view class="sk sk-line w60" /><view class="sk sk-line w40" /></view>
        </view>

        <view v-else-if="candidatesError" class="state-card">
          <text class="state-icon">⚠️</text>
          <text class="state-title">Couldn't load students</text>
          <text class="state-copy">{{ candidatesError }}</text>
          <up-button type="primary" size="small" @click="loadCandidates(true)">Try again</up-button>
        </view>

        <view v-else-if="!candidates.length" class="state-card">
          <text class="state-icon">👥</text>
          <text class="state-title">No registered students</text>
          <text class="state-copy">Nobody is registered in these activities. Pick other activities, or add students by name below.</text>
        </view>

        <template v-else>
          <view class="toolbar">
            <text class="toolbar-count"><text class="strong">{{ tickedCount }}</text> of {{ selectableList.length }} selected</text>
            <text class="link" @click="allTicked ? untickAll() : tickAll()">{{ allTicked ? 'Clear' : 'Select all' }}</text>
          </view>

          <view v-if="showCandidateSearch" class="search"><up-input v-model="candidateQuery" placeholder="Filter by name or ID" border="surround" clearable prefixIcon="search" prefixIconStyle="font-size: 20px; color: #909399" /></view>

          <view v-if="handoffActive && handoff" class="handoff-banner">
            <up-icon name="checkmark-circle" size="16" color="#166534" />
            <text>Pre-selected {{ pluralize(tickedCount, 'student') }} who {{ attendanceKindLabel(handoff.kind) }}. Everyone else is un-ticked — adjust as you like.</text>
          </view>

          <view v-if="alreadyBlockedCount" class="info-banner">
            <up-icon name="info-circle" size="16" color="#92400e" />
            <text>{{ pluralize(alreadyBlockedCount, 'student is', 'students are') }} already blocked and will be skipped.</text>
          </view>

          <view class="list">
            <view
              v-for="candidate in filteredCandidates"
              :key="candidate.student_id"
              class="student-row"
              :class="{ disabled: candidate.already_blocked, picked: !candidate.already_blocked && ticked.has(candidate.student_id) }"
              @click="toggleCandidate(candidate)"
            >
              <view class="check" :class="{ on: ticked.has(candidate.student_id) && !candidate.already_blocked, off: candidate.already_blocked }">
                <text v-if="ticked.has(candidate.student_id) && !candidate.already_blocked">✓</text>
              </view>
              <view class="student-copy">
                <view class="name-line">
                  <text class="student-name">{{ candidate.name }}</text>
                  <view v-if="candidate.already_blocked" class="status-tag tag-blocked">Already blocked</view>
                </view>
                <text class="student-meta">{{ studentMeta(candidate) }}</text>
                <text v-if="attendanceLabel(candidate)" class="student-sub attendance" :class="{ none: handoffById.get(candidate.student_id)?.completed === 0 }">{{ attendanceLabel(candidate) }}</text>
                <text v-if="registeredInLabel(candidate)" class="student-sub">{{ registeredInLabel(candidate) }}</text>
              </view>
            </view>
            <view v-if="!filteredCandidates.length" class="state-card compact"><text class="state-copy">No student matches “{{ candidateQuery }}”.</text></view>
          </view>
        </template>
      </template>

      <!-- Add by name -->
      <view class="add-card">
        <text class="add-title">Add other students</text>
        <text class="add-copy">Block someone who isn't in the list above — search by name or university ID.</text>
        <up-input v-model="studentQuery" placeholder="Name or university ID" border="surround" clearable prefixIcon="search" prefixIconStyle="font-size: 20px; color: #909399" />

        <view v-if="studentSearching" class="inline-state"><up-loading-icon mode="circle" size="18" /><text>Searching…</text></view>
        <view v-else-if="studentSearchError" class="inline-state error"><text>{{ studentSearchError }}</text></view>
        <view v-else-if="studentSearched && !studentResults.length" class="inline-state"><text>No students found.</text></view>

        <view v-if="studentResults.length && !studentSearching" class="results">
          <view v-for="student in studentResults" :key="student.student_id" class="result-row">
            <view class="avatar">{{ initialsOf(student.name) }}</view>
            <view class="student-copy">
              <text class="student-name">{{ student.name }}</text>
              <text class="student-meta">{{ studentMeta({ university_id: student.university_id, department: student.department ?? null, year: student.year ?? null }) }}</text>
            </view>
            <view
              class="add-btn"
              :class="{ muted: studentState(student) !== 'add' }"
              @click="addStudent(student)"
            >{{ studentState(student) === 'add' ? 'Add' : studentState(student) === 'blocked' ? 'Blocked' : 'Added' }}</view>
          </view>
        </view>

        <view v-if="manualOnly.length" class="manual">
          <text class="manual-title">Added by name · {{ manualOnly.length }}</text>
          <view v-for="student in manualOnly" :key="student.student_id" class="result-row">
            <view class="avatar">{{ initialsOf(student.name) }}</view>
            <view class="student-copy">
              <text class="student-name">{{ student.name }}</text>
              <text class="student-meta">{{ studentMeta({ university_id: student.university_id, department: student.department ?? null, year: student.year ?? null }) }}</text>
            </view>
            <view class="remove-btn" @click="removeManual(student.student_id)">Remove</view>
          </view>
        </view>
      </view>
    </template>

    <!-- ───────────── STEP 3: reason + rules ───────────── -->
    <template v-else-if="step === 3">
      <view class="summary-card">
        <view class="summary-count">{{ finalCount }}</view>
        <view class="summary-copy">
          <text class="summary-title">{{ finalCount === 1 ? 'student' : 'students' }} will be blocked</text>
          <text class="summary-names">{{ previewNames }}</text>
        </view>
        <text class="link" @click="goToStep(2)">Edit</text>
      </view>

      <view v-if="submitError" class="error-banner">
        <up-icon name="close-circle" size="18" color="#c62828" />
        <view class="error-copy">
          <text>{{ submitError }}</text>
          <text class="link" @click="goToStep(2)">Review students</text>
        </view>
      </view>

      <!-- Reason -->
      <view class="form-card">
        <text class="field-label">Reason <text class="req">*</text></text>
        <text class="field-hint">Students see this exactly as you write it.</text>
        <up-textarea v-model="reason" placeholder="e.g. No-show at Hackathon 2025" count :maxlength="REASON_MAX" :autoHeight="true" />
        <text v-if="showErrors && validation.errors.reason" class="field-error">{{ validation.errors.reason }}</text>
        <view v-if="showReasonChips" class="reason-chips">
          <view v-for="chip in reasonChips" :key="chip" class="reason-chip" @click="reason = chip"><text>{{ chip }}</text></view>
        </view>
      </view>

      <!-- Rules -->
      <view class="form-card">
        <text class="field-label">When does the block end? <text class="req">*</text></text>
        <text class="field-hint">Turn on one or both. Whichever happens first ends the block.</text>

        <view class="rule" :class="{ on: useDate }">
          <view class="rule-head">
            <view class="rule-icon" @click="useDate = !useDate">📅</view>
            <view class="rule-copy" @click="useDate = !useDate"><text class="rule-title">On a date</text><text class="rule-sub">Block ends automatically at a set time</text></view>
            <up-switch v-model="useDate" activeColor="#E63946" size="22" />
          </view>
          <view v-if="useDate" class="rule-body">
            <view class="chip-row">
              <view v-for="preset in DATE_PRESETS" :key="preset.days" class="mini-chip" :class="{ active: datePresetActive(preset.days) }" @click="pickDatePreset(preset.days)">{{ preset.label }}</view>
            </view>
            <view class="date-field" @click="openDatePicker">
              <view class="date-copy">
                <text class="date-label">Ends</text>
                <text class="date-value">{{ expiresAt ? formatBlockDateTime(expiresAt) : 'Choose date and time' }}</text>
              </view>
              <up-icon name="arrow-down" size="14" color="#909193" />
            </view>
            <text v-if="showErrors && validation.errors.expiresAt" class="field-error">{{ validation.errors.expiresAt }}</text>
          </view>
        </view>

        <view class="rule" :class="{ on: useCount }">
          <view class="rule-head">
            <view class="rule-icon" @click="useCount = !useCount">🔢</view>
            <view class="rule-copy" @click="useCount = !useCount"><text class="rule-title">After a number of activities</text><text class="rule-sub">Ends after that many of your activities close registration</text></view>
            <up-switch v-model="useCount" activeColor="#E63946" size="22" />
          </view>
          <view v-if="useCount" class="rule-body">
            <view class="stepper-row">
              <view class="step-btn" :class="{ disabled: maxActivities <= MAX_ACTIVITIES_MIN }" @click="setCount(maxActivities - 1)">−</view>
              <view class="step-value"><text class="step-num">{{ maxActivities }}</text><text class="step-unit">{{ maxActivities === 1 ? 'activity' : 'activities' }}</text></view>
              <view class="step-btn" :class="{ disabled: maxActivities >= MAX_ACTIVITIES_MAX }" @click="setCount(maxActivities + 1)">+</view>
            </view>
            <view class="chip-row center">
              <view v-for="n in COUNT_PRESETS" :key="n" class="mini-chip" :class="{ active: maxActivities === n }" @click="setCount(n)">{{ n }}</view>
            </view>
            <text class="field-hint">Counts activities of this organization whose registration closes <text class="strong">after</text> the block starts. The activities you picked don't count.</text>
            <text v-if="showErrors && validation.errors.maxActivities" class="field-error">{{ validation.errors.maxActivities }}</text>
          </view>
        </view>

        <text v-if="showErrors && validation.errors.rules" class="field-error">{{ validation.errors.rules }}</text>
      </view>

      <view class="preview" :class="{ ready: !!(effectiveExpiresAt || effectiveMaxActivities !== null) }">
        <up-icon name="lock-fill" size="16" :color="effectiveExpiresAt || effectiveMaxActivities !== null ? '#E63946' : '#999999'" />
        <text>{{ rulesSentence }}</text>
      </view>
      <text class="reassure">Blocking doesn't cancel existing registrations. You can unblock anyone at any time.</text>
    </template>

    <!-- ───────────── RESULT ───────────── -->
    <template v-else-if="step === 'done' && result">
      <view class="hero">
        <view class="hero-icon">✓</view>
        <text class="hero-title">{{ pluralize(result.blocked.length, 'student') }} blocked</text>
        <text class="hero-copy">{{ rulesSentence }}</text>
      </view>

      <view v-if="result.blocked.length" class="form-card">
        <text class="field-label">Blocked now</text>
        <view v-for="student in blockedPreview" :key="student.student_id" class="result-row">
          <view class="avatar">{{ initialsOf(student.name) }}</view>
          <view class="student-copy">
            <text class="student-name">{{ student.name }}</text>
            <text class="student-meta">{{ asStudentLine(student) }}</text>
          </view>
        </view>
        <view v-if="result.blocked.length > PREVIEW_STUDENTS" class="load-more" @click="showAllBlocked = !showAllBlocked">
          <text>{{ showAllBlocked ? 'Show fewer' : `Show all ${result.blocked.length}` }}</text>
        </view>
      </view>

      <view v-if="result.skipped_already_blocked.length" class="form-card skipped">
        <text class="field-label">Skipped · {{ result.skipped_already_blocked.length }}</text>
        <text class="field-hint">These students already had an active block, so nothing changed for them.</text>
        <view v-for="student in result.skipped_already_blocked" :key="student.student_id" class="result-row">
          <view class="avatar warn">{{ initialsOf(student.name) }}</view>
          <view class="student-copy">
            <text class="student-name">{{ student.name }}</text>
            <text class="student-meta">{{ asStudentLine(student) }}</text>
          </view>
        </view>
      </view>

      <view class="result-actions">
        <view class="cta" hover-class="cta-hover" @click="openBlocks">View active blocks</view>
        <view class="cta-secondary" hover-class="cta-hover" @click="resetForAnother">Block more students</view>
      </view>
    </template>

    <!-- ───────────── Footer ───────────── -->
    <view v-if="step === 1" class="footer">
      <text class="footer-info">{{ selectedActivityIds.length ? `${pluralize(selectedActivityIds.length, 'activity', 'activities')} selected` : 'Pick at least one activity' }}</text>
      <view class="cta" :class="{ disabled: !hasSources }" @click="nextFromActivities">Next</view>
    </view>
    <view v-else-if="step === 2" class="footer">
      <text class="footer-info">{{ pluralize(finalCount, 'student') }} to block</text>
      <view class="cta" :class="{ disabled: finalCount < 1 || candidatesLoading }" @click="nextFromStudents">Next</view>
    </view>
    <view v-else-if="step === 3" class="footer">
      <text class="footer-info">{{ pluralize(finalCount, 'student') }}</text>
      <view class="cta danger" :class="{ disabled: submitting || (showErrors && !validation.valid) }" @click="submit">{{ submitting ? 'Blocking…' : `Block ${pluralize(finalCount, 'student')}` }}</view>
    </view>

    <up-datetime-picker
      v-model:show="showDatePicker"
      v-model="datePickerValue"
      mode="datetime"
      title="Block ends"
      :min-date="Date.now()"
      @confirm="confirmDate"
      @cancel="showDatePicker = false"
    />
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page { min-height: 100vh; background: $background; padding: calc(24rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 20rpx calc(200rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px))); display: flex; flex-direction: column; gap: 20rpx; box-sizing: border-box; }
.strong { font-weight: 800; color: $text-primary; }
.link { color: $primary; font-weight: 700; margin-left: 8rpx; }

/* Header */
.topbar { display: flex; align-items: center; gap: 16rpx; }
.back { width: 68rpx; height: 68rpx; flex: none; border-radius: 50%; background: $surface; box-shadow: $shadow-ambient; display: flex; align-items: center; justify-content: center; }
.back-hover { opacity: 0.6; }
.topbar-copy { display: flex; flex-direction: column; gap: 2rpx; }
.eyebrow { color: $text-secondary; font-size: 22rpx; font-weight: 700; letter-spacing: 1rpx; text-transform: uppercase; }
.title { color: $text-primary; font-size: 38rpx; font-weight: 800; }

.stepper { display: flex; flex-wrap: wrap; align-items: center; gap: 10rpx; }
.step-seg { flex: 1; height: 8rpx; border-radius: 99rpx; background: #e4e4e4; }
.step-seg.done, .step-seg.active { background: $primary-gradient; }
.step-seg.active { opacity: 0.55; }
.step-label { width: 100%; margin-top: 6rpx; font-size: 22rpx; font-weight: 700; color: $text-secondary; }

.intro { display: flex; flex-direction: column; gap: 8rpx; padding: 0 6rpx; }
.intro-title { font-size: 34rpx; font-weight: 800; color: $text-primary; }
.intro-copy { font-size: 24rpx; line-height: 1.55; color: $text-secondary; }

/* Selected activity chips */
.selected-bar { display: flex; flex-wrap: wrap; gap: 10rpx; }
.sel-chip { display: inline-flex; align-items: center; gap: 12rpx; max-width: 100%; padding: 10rpx 20rpx; border-radius: $radius-full; background: rgba($primary, 0.1); color: $primary-dark; font-size: 22rpx; font-weight: 700; }
.sel-chip-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 420rpx; }
.sel-chip-x { font-size: 18rpx; opacity: 0.7; }

.pills { display: flex; gap: 12rpx; }
.pill { padding: 12rpx 26rpx; border-radius: $radius-full; background: $surface-container; color: $text-secondary; font-size: 24rpx; font-weight: 700; }
.pill.active { background: $primary-gradient; color: #fff; box-shadow: $shadow-interactive; }
.search { background: $surface; padding: 12rpx 16rpx; border-radius: $radius-md; box-shadow: $shadow-ambient; }

/* Lists / rows */
.list { display: flex; flex-direction: column; gap: 14rpx; }
.pick-card, .student-row { display: flex; align-items: center; gap: 20rpx; padding: 24rpx; background: $surface; border-radius: $radius-md; box-shadow: $shadow-ambient; border: 2px solid transparent; }
.pick-card.picked, .student-row.picked { border-color: rgba($primary, 0.55); background: rgba($primary, 0.03); }
.student-row.disabled { opacity: 0.55; background: #f7f7f7; box-shadow: none; }
.pick-copy, .student-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.pick-title { font-size: 28rpx; font-weight: 750; color: $text-primary; word-break: break-word; }
.pick-meta, .student-meta { font-size: 22rpx; color: $text-secondary; }
.student-sub { font-size: 21rpx; color: $primary-dark; }
.name-line { display: flex; align-items: center; gap: 12rpx; flex-wrap: wrap; }
.student-name { font-size: 28rpx; font-weight: 750; color: $text-primary; }

.check { width: 44rpx; height: 44rpx; flex: none; border-radius: 12rpx; border: 2px solid $border; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 26rpx; font-weight: 800; background: $surface; }
.check.on { background: $primary; border-color: $primary; }
.check.off { background: #eee; border-color: #ddd; }

.status-tag { flex: none; padding: 6rpx 16rpx; border-radius: $radius-full; font-size: 20rpx; font-weight: 700; }
.tag-live { background: #ecfdf3; color: #166534; }
.tag-past { background: #f1f5f9; color: $text-secondary; }
.tag-blocked { background: #fef2f2; color: #991b1b; }

.load-more { text-align: center; padding: 20rpx; font-size: 25rpx; font-weight: 700; color: $primary; }
.alt-link { display: flex; align-items: center; justify-content: center; gap: 8rpx; padding: 16rpx; font-size: 25rpx; font-weight: 700; color: $primary; }

.toolbar { display: flex; align-items: center; justify-content: space-between; padding: 4rpx 8rpx; font-size: 25rpx; color: $text-secondary; }
.handoff-banner { display: flex; align-items: flex-start; gap: 12rpx; padding: 18rpx 22rpx; border-radius: $radius-md; background: #ecfdf3; color: #166534; font-size: 23rpx; line-height: 1.45; }
.student-sub.attendance { color: #92400e; font-weight: 600; }
.student-sub.attendance.none { color: #991b1b; }
.info-banner { display: flex; align-items: center; gap: 12rpx; padding: 18rpx 22rpx; border-radius: $radius-md; background: #fff7e0; color: #92400e; font-size: 23rpx; }

/* Add by name */
.add-card { background: $surface; border-radius: $radius-lg; box-shadow: $shadow-ambient; padding: 28rpx; display: flex; flex-direction: column; gap: 14rpx; margin-top: 8rpx; }
.add-title { font-size: 29rpx; font-weight: 800; color: $text-primary; }
.add-copy { font-size: 23rpx; line-height: 1.5; color: $text-secondary; }
.inline-state { display: flex; align-items: center; gap: 12rpx; font-size: 23rpx; color: $text-secondary; padding: 8rpx 4rpx; }
.inline-state.error { color: #c62828; }
.results, .manual { display: flex; flex-direction: column; border-top: 1px solid $divider; }
.manual { margin-top: 8rpx; }
.manual-title { font-size: 22rpx; font-weight: 800; color: $text-secondary; text-transform: uppercase; letter-spacing: 1rpx; padding: 16rpx 0 4rpx; }
.result-row { display: flex; align-items: center; gap: 18rpx; padding: 16rpx 0; border-bottom: 1px solid $divider; }
.result-row:last-child { border-bottom: 0; }
.avatar { width: 68rpx; height: 68rpx; flex: none; border-radius: 50%; background: rgba($primary, 0.1); color: $primary; display: flex; align-items: center; justify-content: center; font-size: 24rpx; font-weight: 800; }
.avatar.warn { background: rgba($warning, 0.14); color: #92400e; }
.add-btn { flex: none; padding: 12rpx 28rpx; border-radius: $radius-full; background: $primary-gradient; color: #fff; font-size: 23rpx; font-weight: 700; }
.add-btn.muted { background: #eee; color: $text-hint; }
.remove-btn { flex: none; padding: 10rpx 22rpx; border-radius: $radius-full; border: 1px solid $border; color: $text-secondary; font-size: 22rpx; font-weight: 700; }

/* Step 3 */
.summary-card { display: flex; align-items: center; gap: 22rpx; padding: 26rpx; border-radius: $radius-lg; background: $primary-gradient; color: #fff; box-shadow: $shadow-interactive; }
.summary-card .link { color: #fff; text-decoration: underline; }
.summary-count { width: 96rpx; height: 96rpx; flex: none; border-radius: 28rpx; background: rgba(255, 255, 255, 0.22); display: flex; align-items: center; justify-content: center; font-size: 44rpx; font-weight: 800; }
.summary-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.summary-title { font-size: 29rpx; font-weight: 800; }
.summary-names { font-size: 22rpx; opacity: 0.9; line-height: 1.4; }

.error-banner { display: flex; gap: 14rpx; padding: 20rpx 24rpx; border-radius: $radius-md; background: #fdecea; color: #b71c1c; font-size: 24rpx; line-height: 1.5; }
.error-copy { display: flex; flex-direction: column; gap: 6rpx; flex: 1; }

.form-card { background: $surface; border-radius: $radius-lg; box-shadow: $shadow-ambient; padding: 28rpx; display: flex; flex-direction: column; gap: 14rpx; }
.field-label { font-size: 28rpx; font-weight: 800; color: $text-primary; }
.req { color: $primary; }
.field-hint { font-size: 22rpx; line-height: 1.5; color: $text-secondary; }
.field-error { font-size: 22rpx; color: #c62828; font-weight: 600; }
.reason-chips { display: flex; flex-wrap: wrap; gap: 10rpx; }
.reason-chip { padding: 10rpx 20rpx; border-radius: $radius-full; background: $surface-container; color: $text-primary; font-size: 22rpx; font-weight: 600; max-width: 100%; word-break: break-word; }

.rule { border: 2px solid $border; border-radius: $radius-md; overflow: hidden; background: $surface; }
.rule.on { border-color: rgba($primary, 0.55); background: rgba($primary, 0.025); }
.rule-head { display: flex; align-items: center; gap: 18rpx; padding: 22rpx; }
.rule-icon { width: 64rpx; height: 64rpx; flex: none; border-radius: 18rpx; background: $surface-container; display: flex; align-items: center; justify-content: center; font-size: 30rpx; }
.rule-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.rule-title { font-size: 27rpx; font-weight: 750; color: $text-primary; }
.rule-sub { font-size: 21rpx; color: $text-secondary; }
.rule-body { padding: 0 22rpx 22rpx; display: flex; flex-direction: column; gap: 14rpx; }
.chip-row { display: flex; flex-wrap: wrap; gap: 10rpx; }
.chip-row.center { justify-content: center; }
.mini-chip { padding: 10rpx 24rpx; border-radius: $radius-full; background: $surface-container; color: $text-secondary; font-size: 23rpx; font-weight: 700; }
.mini-chip.active { background: $primary; color: #fff; }

.date-field { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 20rpx 24rpx; border-radius: $radius-md; border: 1px solid $border; background: $surface; }
.date-copy { display: flex; flex-direction: column; gap: 2rpx; }
.date-label { font-size: 20rpx; font-weight: 800; letter-spacing: 1rpx; text-transform: uppercase; color: $text-hint; }
.date-value { font-size: 27rpx; font-weight: 700; color: $text-primary; }

.stepper-row { display: flex; align-items: center; justify-content: center; gap: 30rpx; }
.step-btn { width: 80rpx; height: 80rpx; border-radius: 50%; background: $surface-container; color: $text-primary; display: flex; align-items: center; justify-content: center; font-size: 40rpx; font-weight: 700; }
.step-btn.disabled { opacity: 0.35; }
.step-value { min-width: 180rpx; display: flex; flex-direction: column; align-items: center; }
.step-num { font-size: 56rpx; font-weight: 800; color: $text-primary; line-height: 1.1; }
.step-unit { font-size: 22rpx; color: $text-secondary; }

.preview { display: flex; align-items: flex-start; gap: 12rpx; padding: 22rpx 26rpx; border-radius: $radius-md; background: $surface-container; color: $text-secondary; font-size: 25rpx; line-height: 1.5; font-weight: 600; }
.preview.ready { background: rgba($primary, 0.08); color: $text-primary; }
.reassure { font-size: 22rpx; line-height: 1.5; text-align: center; color: $text-secondary; padding: 0 20rpx; }

/* Result */
.hero { display: flex; flex-direction: column; align-items: center; gap: 12rpx; padding: 48rpx 30rpx; border-radius: $radius-lg; background: $surface; box-shadow: $shadow-ambient; text-align: center; }
.hero-icon { width: 120rpx; height: 120rpx; border-radius: 50%; background: rgba($success, 0.14); color: $success; display: flex; align-items: center; justify-content: center; font-size: 60rpx; font-weight: 800; }
.hero-title { font-size: 38rpx; font-weight: 800; color: $text-primary; }
.hero-copy { font-size: 24rpx; line-height: 1.5; color: $text-secondary; max-width: 600rpx; }
.form-card.skipped { border: 1px solid rgba($warning, 0.4); background: #fffaf0; }
.result-actions { display: flex; flex-direction: column; gap: 16rpx; }

/* Footer + CTAs */
.footer { position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 20rpx; padding: 22rpx 28rpx calc(22rpx + env(safe-area-inset-bottom)); background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(12px); box-shadow: 0 -8rpx 30rpx rgba(0, 0, 0, 0.08); }
.footer-info { font-size: 25rpx; font-weight: 700; color: $text-secondary; flex: 1; min-width: 0; }
.cta { padding: 24rpx 44rpx; border-radius: $radius-full; background: $primary-gradient; color: #fff; font-size: 28rpx; font-weight: 800; text-align: center; box-shadow: $shadow-interactive; }
.cta.danger { background: linear-gradient(135deg, $primary-dark, $primary); }
.cta.disabled { opacity: 0.45; box-shadow: none; }
.cta-hover { opacity: 0.85; }
.cta-secondary { padding: 22rpx 44rpx; border-radius: $radius-full; border: 1px solid $border; background: $surface; color: $text-primary; font-size: 27rpx; font-weight: 700; text-align: center; }

/* States / skeletons */
.state-card { background: $surface; border-radius: $radius-lg; box-shadow: $shadow-ambient; padding: 40rpx 34rpx; display: flex; flex-direction: column; align-items: center; gap: 14rpx; text-align: center; }
.state-card.compact { padding: 20rpx; box-shadow: none; }
.state-icon { font-size: 54rpx; }
.state-title { font-size: 29rpx; font-weight: 800; color: $text-primary; }
.state-copy { font-size: 23rpx; line-height: 1.55; color: $text-secondary; }
.skeletons { display: flex; flex-direction: column; gap: 14rpx; }
.skeleton-card { background: $surface; border-radius: $radius-md; padding: 26rpx; display: flex; flex-direction: column; gap: 14rpx; box-shadow: $shadow-ambient; }
.sk { background: linear-gradient(90deg, #eee 25%, #f6f6f6 50%, #eee 75%); background-size: 200% 100%; animation: shimmer 1.2s infinite linear; border-radius: 10rpx; }
.sk-line { height: 26rpx; }
.w40 { width: 40%; } .w60 { width: 60%; }
@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }

@media screen and (min-width: 768px) {
  .page { width: 100%; max-width: 760px; margin: 0 auto; padding: 32px 24px 140px; gap: 16px; }
  .back { width: 40px; height: 40px; cursor: pointer; }
  .eyebrow { font-size: 13px; }
  .title { font-size: 28px; }
  .step-label { font-size: 13px; }
  .intro-title { font-size: 22px; }
  .intro-copy { font-size: 14px; }
  .sel-chip { font-size: 13px; padding: 6px 14px; }
  .sel-chip-text { max-width: 300px; }
  .pill { font-size: 14px; padding: 8px 18px; cursor: pointer; }
  .pick-card, .student-row { padding: 16px 18px; gap: 14px; cursor: pointer; }
  .pick-title, .student-name { font-size: 16px; }
  .pick-meta, .student-meta { font-size: 13px; }
  .student-sub { font-size: 12px; }
  .check { width: 24px; height: 24px; border-radius: 6px; font-size: 15px; }
  .status-tag { font-size: 12px; padding: 3px 10px; }
  .load-more, .alt-link, .toolbar { font-size: 14px; cursor: pointer; }
  .info-banner, .handoff-banner { font-size: 13px; }
  .add-card, .form-card { padding: 22px; gap: 10px; }
  .add-title, .field-label { font-size: 17px; }
  .add-copy, .field-hint, .field-error { font-size: 13px; }
  .avatar { width: 40px; height: 40px; font-size: 14px; }
  .add-btn, .remove-btn { font-size: 13px; padding: 6px 16px; cursor: pointer; }
  .summary-count { width: 56px; height: 56px; font-size: 26px; border-radius: 16px; }
  .summary-title { font-size: 17px; }
  .summary-names { font-size: 13px; }
  .reason-chip, .mini-chip { font-size: 13px; padding: 6px 14px; cursor: pointer; }
  .rule-head { padding: 14px 16px; cursor: pointer; }
  .rule-icon { width: 38px; height: 38px; font-size: 18px; }
  .rule-title { font-size: 15px; }
  .rule-sub { font-size: 12px; }
  .rule-body { padding: 0 16px 16px; }
  .date-value { font-size: 15px; cursor: pointer; }
  .step-btn { width: 44px; height: 44px; font-size: 22px; cursor: pointer; }
  .step-num { font-size: 32px; }
  .step-unit { font-size: 13px; }
  .preview { font-size: 14px; }
  .reassure { font-size: 13px; }
  .hero-title { font-size: 24px; }
  .hero-copy { font-size: 14px; }
  .footer { padding: 14px max(24px, calc(50% - 356px)); }
  .footer-info { font-size: 14px; }
  .cta, .cta-secondary { font-size: 15px; padding: 12px 28px; cursor: pointer; }
  .state-title { font-size: 18px; }
  .state-copy { font-size: 14px; }
}
</style>
