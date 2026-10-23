<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getAttendanceRoster, getAttendanceRosterSummary } from '@/app/data/api/president.api';
import type { AttendanceRosterSummary, RosterStudent } from '@/app/data/models/president.models';
import {
  bounceOutOfPresidentArea,
  handlePresidentApiError,
  usePresidentOrg,
} from '../composables/use-president-org';

type SortBy = 'sessions_asc' | 'sessions_desc' | 'name';

const { load } = usePresidentOrg();
const activityId = ref<number | null>(null);
const summary = ref<AttendanceRosterSummary | null>(null);
const rows = ref<RosterStudent[]>([]);
const isLoading = ref(true);
const isRosterLoading = ref(false);
const isRefreshing = ref(false);
const errorMessage = ref('');
const rosterError = ref('');
const searchQuery = ref('');
const attendedSession = ref<number | null>(null);
const missedSession = ref<number | null>(null);
const minSessions = ref<number | null>(null);
const sortBy = ref<SortBy>('sessions_asc');

let searchTimer: ReturnType<typeof setTimeout> | null = null;
let rosterRequestSequence = 0;
let suppressSearchWatch = false;

const sessions = computed(() => [...(summary.value?.sessions ?? [])]
  .sort((a, b) => a.session_number - b.session_number));

const attendedOptions = computed(() => [
  'All sessions',
  ...sessions.value.map((session) => 'Session ' + session.session_number + ' · ' + session.completed_count + '/' + (summary.value?.total_registered ?? 0)),
]);
const missedOptions = computed(() => [
  'Any session',
  ...sessions.value.map((session) => 'Session ' + session.session_number),
]);
const minSessionOptions = computed(() => [
  'Any',
  ...Array.from({ length: summary.value?.total_sessions ?? 0 }, (_, index) => '≥ ' + (index + 1)),
]);

const attendedPickerIndex = computed(() => {
  if (attendedSession.value === null) return 0;
  const index = sessions.value.findIndex((session) => session.session_number === attendedSession.value);
  return index < 0 ? 0 : index + 1;
});
const missedPickerIndex = computed(() => {
  if (missedSession.value === null) return 0;
  const index = sessions.value.findIndex((session) => session.session_number === missedSession.value);
  return index < 0 ? 0 : index + 1;
});
const minSessionsPickerIndex = computed(() => minSessions.value ?? 0);

const hasActiveFilters = computed(() => Boolean(
  searchQuery.value.trim()
  || attendedSession.value !== null
  || missedSession.value !== null
  || minSessions.value !== null,
));
const visibleZeroAttendanceCount = computed(() => rows.value.filter((student) => student.completed_sessions === 0).length);
const sessionsHeld = computed(() => {
  const today = localDateValue(new Date());
  return sessions.value.filter((session) => Boolean(session.date) && session.date.slice(0, 10) <= today).length;
});

function parseActivityId(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function localDateValue(date: Date): string {
  return date.getFullYear() + '-'
    + String(date.getMonth() + 1).padStart(2, '0') + '-'
    + String(date.getDate()).padStart(2, '0');
}

function rosterParams() {
  return {
    q: searchQuery.value.trim() || undefined,
    sort_by: sortBy.value,
    min_sessions: minSessions.value ?? undefined,
    attended_session: attendedSession.value ?? undefined,
    missed_session: missedSession.value ?? undefined,
  };
}

function applySummary(nextSummary: AttendanceRosterSummary) {
  summary.value = nextSummary;
  const sessionNumbers = new Set(nextSummary.sessions.map((session) => session.session_number));
  if (attendedSession.value !== null && !sessionNumbers.has(attendedSession.value)) attendedSession.value = null;
  if (missedSession.value !== null && !sessionNumbers.has(missedSession.value)) missedSession.value = null;
  if (minSessions.value !== null && minSessions.value > nextSummary.total_sessions) minSessions.value = null;
}

async function loadInitial() {
  if (!activityId.value) {
    errorMessage.value = 'Missing or invalid activity ID.';
    isLoading.value = false;
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';
  rosterError.value = '';
  try {
    const [nextSummary, nextRows] = await Promise.all([
      getAttendanceRosterSummary(activityId.value),
      getAttendanceRoster(activityId.value, rosterParams()),
    ]);
    applySummary(nextSummary);
    rows.value = nextRows;
  } catch (error) {
    if (!handlePresidentApiError(error)) {
      errorMessage.value = error instanceof Error ? error.message : 'Failed to load attendance roster.';
    }
  } finally {
    isLoading.value = false;
  }
}

async function loadRoster() {
  if (!activityId.value) return;
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = null;
  const requestSequence = ++rosterRequestSequence;
  isRosterLoading.value = true;
  rosterError.value = '';

  try {
    const nextRows = await getAttendanceRoster(activityId.value, rosterParams());
    if (requestSequence !== rosterRequestSequence) return;
    rows.value = nextRows;
  } catch (error) {
    if (requestSequence !== rosterRequestSequence) return;
    if (!handlePresidentApiError(error)) {
      rosterError.value = error instanceof Error ? error.message : 'Failed to load roster.';
    }
  } finally {
    if (requestSequence === rosterRequestSequence) isRosterLoading.value = false;
  }
}

async function refreshRoster() {
  if (!activityId.value || isRefreshing.value || isLoading.value) {
    uni.stopPullDownRefresh();
    return;
  }
  isRefreshing.value = true;
  errorMessage.value = '';
  try {
    applySummary(await getAttendanceRosterSummary(activityId.value));
    await loadRoster();
  } catch (error) {
    if (!handlePresidentApiError(error)) {
      uni.showToast({ title: error instanceof Error ? error.message : 'Failed to refresh roster', icon: 'none' });
    }
  } finally {
    isRefreshing.value = false;
    uni.stopPullDownRefresh();
  }
}

function scheduleSearch() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    searchTimer = null;
    void loadRoster();
  }, 300);
}

function clearSearch() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = null;
  if (!searchQuery.value) return;
  suppressSearchWatch = true;
  searchQuery.value = '';
  void loadRoster();
}

function searchNow() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = null;
  void loadRoster();
}

function selectedIndex(event: { detail?: { value?: string | number } }): number {
  const value = Number(event.detail?.value ?? 0);
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

function selectAttendedSession(event: { detail?: { value?: string | number } }) {
  const index = selectedIndex(event);
  attendedSession.value = index === 0 ? null : sessions.value[index - 1]?.session_number ?? null;
  if (attendedSession.value !== null) missedSession.value = null;
  void loadRoster();
}

function selectMissedSession(event: { detail?: { value?: string | number } }) {
  const index = selectedIndex(event);
  missedSession.value = index === 0 ? null : sessions.value[index - 1]?.session_number ?? null;
  if (missedSession.value !== null) attendedSession.value = null;
  void loadRoster();
}

function selectMinSessions(event: { detail?: { value?: string | number } }) {
  const index = selectedIndex(event);
  minSessions.value = index === 0 ? null : index;
  void loadRoster();
}

function selectSort(value: SortBy) {
  if (sortBy.value === value) return;
  sortBy.value = value;
  void loadRoster();
}

function clearFilters() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = null;
  if (searchQuery.value) suppressSearchWatch = true;
  searchQuery.value = '';
  attendedSession.value = null;
  missedSession.value = null;
  minSessions.value = null;
  sortBy.value = 'sessions_asc';
  void loadRoster();
}

function attendanceRate(student: RosterStudent): number {
  const total = summary.value?.total_sessions ?? 0;
  if (!total) return 0;
  const rate = student.completed_sessions / total * 100;
  return Number.isFinite(rate) ? Math.min(100, Math.max(0, rate)) : 0;
}

function attendanceTone(student: RosterStudent): string {
  if (student.completed_sessions === 0) return 'tone-zero';
  if (attendanceRate(student) >= 75) return 'tone-good';
  if (attendanceRate(student) >= 40) return 'tone-mid';
  return 'tone-low';
}

watch(searchQuery, () => {
  if (suppressSearchWatch) {
    suppressSearchWatch = false;
    return;
  }
  scheduleSearch();
});
onBeforeUnmount(() => {
  if (searchTimer) clearTimeout(searchTimer);
});

onLoad(async (query = {}) => {
  if (!await load()) return bounceOutOfPresidentArea();
  activityId.value = parseActivityId(query.activityId ?? query.id);
  await loadInitial();
});

onPullDownRefresh(() => {
  void refreshRoster();
});
</script>

<template>
  <view class="page">
    <view class="page-head">
      <view class="heading-copy">
        <text class="eyebrow">ACTIVITY ATTENDANCE</text>
        <text class="title">{{ summary?.activity_title || 'Attendance roster' }}</text>
        <text v-if="summary" class="subtitle">{{ summary.total_registered }} students · {{ summary.total_sessions }} sessions</text>
      </view>
      <up-button
        class="refresh-button"
        size="small"
        :plain="true"
        :loading="isRefreshing"
        :disabled="isLoading || isRefreshing"
        @click="refreshRoster"
      >Refresh</up-button>
    </view>

    <view v-if="isLoading" class="state-card">
      <up-loading-icon mode="circle" />
      <text>Loading attendance roster…</text>
    </view>

    <view v-else-if="errorMessage && !summary" class="state-card error-state">
      <text class="state-title">Could not load attendance roster</text>
      <text class="state-copy">{{ errorMessage }}</text>
      <up-button v-if="activityId" type="primary" size="small" @click="loadInitial">Try again</up-button>
    </view>

    <template v-else-if="summary">
      <view class="summary-card">
        <view class="summary-title-row">
          <view class="summary-icon"><up-icon name="calendar" color="#3976e8" size="20" /></view>
          <view class="summary-title-copy">
            <text class="summary-title">Attendance overview</text>
            <text class="summary-subtitle">Full attendance is counted when all windows in a session are completed.</text>
          </view>
        </view>

        <view class="stat-grid">
          <view class="stat-box stat-registered"><text class="stat-value">{{ summary.total_registered }}</text><text class="stat-label">Registered</text></view>
          <view class="stat-box stat-sessions"><text class="stat-value">{{ summary.total_sessions }}</text><text class="stat-label">Sessions</text></view>
          <view class="stat-box stat-zero"><text class="stat-value">{{ visibleZeroAttendanceCount }}</text><text class="stat-label">Zero shown</text></view>
        </view>

        <view class="attendance-note">
          <up-icon name="info-circle" color="#3976e8" size="15" />
          <text>Progress is out of {{ summary.total_sessions }} sessions · {{ sessionsHeld }} held so far.</text>
        </view>
      </view>

      <view class="filters-card">
        <view class="search-field">
          <up-icon name="search" color="#7b8492" size="19" />
          <input v-model="searchQuery" class="search-input" placeholder="Search name or student number" confirm-type="search" @confirm="searchNow" />
          <up-icon v-if="searchQuery" name="close-circle-fill" color="#a0a7b2" size="18" @click="clearSearch" />
        </view>

        <view class="picker-row">
          <picker mode="selector" :range="attendedOptions" :value="attendedPickerIndex" @change="selectAttendedSession">
            <view class="filter-picker"><text class="picker-caption">Attended</text><text class="picker-value">{{ attendedOptions[attendedPickerIndex] }}</text><up-icon name="arrow-down" color="#7b8492" size="13" /></view>
          </picker>
          <picker mode="selector" :range="missedOptions" :value="missedPickerIndex" @change="selectMissedSession">
            <view class="filter-picker"><text class="picker-caption">Missed</text><text class="picker-value">{{ missedOptions[missedPickerIndex] }}</text><up-icon name="arrow-down" color="#7b8492" size="13" /></view>
          </picker>
        </view>

        <view class="picker-row">
          <picker mode="selector" :range="minSessionOptions" :value="minSessionsPickerIndex" @change="selectMinSessions">
            <view class="filter-picker"><text class="picker-caption">Min attended</text><text class="picker-value">{{ minSessionOptions[minSessionsPickerIndex] }}</text><up-icon name="arrow-down" color="#7b8492" size="13" /></view>
          </picker>
          <view class="sort-control">
            <text class="picker-caption">Order</text>
            <view class="sort-options">
              <text class="sort-option" :class="{ selected: sortBy === 'sessions_asc' }" @click="selectSort('sessions_asc')">Least</text>
              <text class="sort-option" :class="{ selected: sortBy === 'sessions_desc' }" @click="selectSort('sessions_desc')">Most</text>
              <text class="sort-option" :class="{ selected: sortBy === 'name' }" @click="selectSort('name')">A–Z</text>
            </view>
          </view>
        </view>

        <view v-if="hasActiveFilters" class="filter-footer">
          <text class="result-count">{{ rows.length }} of {{ summary.total_registered }} shown</text>
          <text class="clear-filters" @click="clearFilters">Clear filters</text>
        </view>
        <view v-if="isRosterLoading" class="loading-track"><view class="loading-bar" /></view>
        <view v-if="rosterError" class="roster-error"><text>{{ rosterError }}</text><text class="retry-link" @click="loadRoster">Retry</text></view>
      </view>

      <view class="list-heading">
        <text>STUDENT</text>
        <text>ATTENDED</text>
      </view>

      <view v-if="!rows.length && summary.total_registered === 0" class="empty-card">
        <up-empty mode="list" text="No registered students yet" />
        <text class="empty-hint">The roster will appear when students register for this activity.</text>
      </view>
      <view v-else-if="!rows.length" class="empty-card">
        <up-empty mode="search" text="No students match these filters" />
        <text v-if="hasActiveFilters" class="clear-empty" @click="clearFilters">Clear filters</text>
      </view>

      <view v-for="student in rows" :key="student.student_number" class="student-card" :class="attendanceTone(student)">
        <view class="avatar" :class="attendanceTone(student)">{{ student.name.trim().slice(0, 1).toUpperCase() || '?' }}</view>
        <view class="student-copy">
          <text class="student-name">{{ student.name || 'Unknown student' }}</text>
          <text class="student-number">{{ student.student_number }}</text>
        </view>
        <view class="attendance-progress">
          <text class="attendance-count">{{ student.completed_sessions }} / {{ summary.total_sessions }}</text>
          <view class="progress-track"><view class="progress-fill" :class="attendanceTone(student)" :style="{ width: attendanceRate(student) + '%' }" /></view>
        </view>
      </view>
    </template>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page { min-height: 100vh; padding: 28rpx 30rpx 64rpx; display: flex; flex-direction: column; gap: 18rpx; background: $background; }
.page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14rpx; }
.heading-copy { min-width: 0; display: flex; flex-direction: column; gap: 5rpx; }
.eyebrow { color: $primary; font-size: 19rpx; font-weight: 800; letter-spacing: 1.4rpx; }
.title { color: $text-primary; font-size: 36rpx; line-height: 1.2; font-weight: 800; overflow-wrap: anywhere; }
.subtitle { color: $text-secondary; font-size: 23rpx; }
.refresh-button { flex-shrink: 0; margin: 0; }
.state-card,.summary-card,.filters-card,.empty-card,.student-card { background: #fff; border-radius: $radius-xl; box-shadow: $shadow-ambient; }
.state-card { min-height: 240rpx; padding: 32rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16rpx; color: $text-secondary; text-align: center; }
.error-state { color: $text-primary; }
.state-title { font-size: 28rpx; font-weight: 750; }
.state-copy { color: $text-secondary; font-size: 23rpx; }
.summary-card { padding: 24rpx; }
.summary-title-row { display: flex; align-items: center; gap: 14rpx; }
.summary-icon { width: 58rpx; height: 58rpx; flex-shrink: 0; border-radius: 18rpx; display: flex; align-items: center; justify-content: center; background: #edf4ff; }
.summary-title-copy { min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.summary-title { color: $text-primary; font-size: 27rpx; font-weight: 800; }
.summary-subtitle { color: $text-secondary; font-size: 20rpx; line-height: 1.4; }
.stat-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12rpx; margin-top: 22rpx; }
.stat-box { min-width: 0; padding: 14rpx 8rpx; display: flex; flex-direction: column; align-items: center; gap: 3rpx; border: 1rpx solid; border-radius: 18rpx; }
.stat-registered { color: #2c6fcb; background: #eff6ff; border-color: #d8e9ff; }
.stat-sessions { color: #138276; background: #edfaf7; border-color: #d2f1e9; }
.stat-zero { color: #c3444b; background: #fff2f1; border-color: #f8d9d7; }
.stat-value { font-size: 31rpx; font-weight: 850; }
.stat-label { font-size: 19rpx; font-weight: 650; text-align: center; }
.attendance-note { margin-top: 16rpx; padding: 12rpx 14rpx; display: flex; align-items: flex-start; gap: 9rpx; border-radius: 14rpx; color: #3965a4; background: #f2f7ff; font-size: 20rpx; line-height: 1.4; }
.filters-card { padding: 18rpx; display: flex; flex-direction: column; gap: 13rpx; }
.search-field { min-height: 76rpx; padding: 0 16rpx; display: flex; align-items: center; gap: 12rpx; border: 1rpx solid #e3e7ed; border-radius: 16rpx; background: #fbfcfe; }
.search-input { flex: 1; min-width: 0; height: 72rpx; color: $text-primary; font-size: 23rpx; }
.picker-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10rpx; }
.filter-picker,.sort-control { min-width: 0; min-height: 78rpx; padding: 10rpx 12rpx; display: flex; flex-direction: column; justify-content: center; gap: 5rpx; border: 1rpx solid #e3e7ed; border-radius: 14rpx; background: #fff; }
.filter-picker { position: relative; padding-right: 32rpx; }
.filter-picker :deep(.u-icon) { position: absolute; right: 12rpx; bottom: 14rpx; }
.picker-caption { color: $text-secondary; font-size: 18rpx; }
.picker-value { display: block; overflow: hidden; color: $text-primary; font-size: 21rpx; font-weight: 650; text-overflow: ellipsis; white-space: nowrap; }
.sort-options { display: flex; align-items: center; gap: 5rpx; }
.sort-option { flex: 1; padding: 5rpx 4rpx; border-radius: 999rpx; color: $text-secondary; font-size: 18rpx; text-align: center; }
.sort-option.selected { color: #fff; background: $primary; font-weight: 750; }
.filter-footer { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding-top: 2rpx; }
.result-count { color: $primary; font-size: 20rpx; font-weight: 700; }
.clear-filters,.clear-empty,.retry-link { color: $primary; font-size: 20rpx; font-weight: 700; }
.loading-track,.progress-track { overflow: hidden; height: 6rpx; border-radius: 999rpx; background: #edf0f4; }
.loading-track { height: 4rpx; }
.loading-bar { width: 35%; height: 100%; border-radius: inherit; background: $primary; animation: loading 1.1s ease-in-out infinite alternate; }
.roster-error { display: flex; align-items: center; justify-content: space-between; gap: 10rpx; color: #bc3944; font-size: 20rpx; }
.retry-link { flex-shrink: 0; }
.list-heading { display: flex; justify-content: space-between; padding: 4rpx 8rpx 0; color: $text-secondary; font-size: 18rpx; font-weight: 800; letter-spacing: 1rpx; }
.empty-card { padding: 24rpx 16rpx; display: flex; flex-direction: column; align-items: center; }
.empty-hint { color: $text-secondary; font-size: 20rpx; text-align: center; }
.clear-empty { margin-top: 8rpx; }
.student-card { min-height: 108rpx; padding: 18rpx; display: flex; align-items: center; gap: 14rpx; border: 1rpx solid #e9edf2; }
.student-card.tone-zero { border-color: #f0c8c7; background: #fffafa; }
.avatar { width: 60rpx; height: 60rpx; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: #edf1f6; color: #536172; font-size: 25rpx; font-weight: 800; }
.avatar.tone-zero { color: #c3444b; background: #ffe5e3; }
.avatar.tone-good { color: #16834a; background: #e2f6eb; }
.avatar.tone-mid { color: #a45309; background: #fff1d9; }
.avatar.tone-low { color: #536172; background: #edf1f6; }
.student-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.student-name { overflow: hidden; color: $text-primary; font-size: 24rpx; font-weight: 750; text-overflow: ellipsis; white-space: nowrap; }
.student-number { overflow: hidden; color: $text-secondary; font-size: 20rpx; text-overflow: ellipsis; white-space: nowrap; }
.attendance-progress { width: 120rpx; flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 9rpx; }
.attendance-count { font-size: 23rpx; font-weight: 800; }
.tone-zero .attendance-count { color: #c3444b; }
.tone-good .attendance-count { color: #16834a; }
.tone-mid .attendance-count { color: #a45309; }
.tone-low .attendance-count { color: #536172; }
.progress-track { width: 100%; height: 8rpx; }
.progress-fill { height: 100%; border-radius: inherit; background: #64748b; }
.progress-fill.tone-zero { background: #cf4d52; }
.progress-fill.tone-good { background: #20a45d; }
.progress-fill.tone-mid { background: #df8c27; }
.progress-fill.tone-low { background: #64748b; }
@keyframes loading { from { transform: translateX(0); } to { transform: translateX(180%); } }
</style>
