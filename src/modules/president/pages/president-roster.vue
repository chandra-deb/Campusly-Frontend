<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { onLoad, onPullDownRefresh, onUnload } from '@dcloudio/uni-app';
import { getActivityRegistrations } from '@/app/data/api/activities.api';
import { getStudentAttendanceProgressForPresident } from '@/app/data/api/president.api';
import type {
  ActivityRegistrationsResponse,
  AttendanceProgressResponse,
  AttendanceSessionProgress,
} from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import {
  bounceOutOfPresidentArea,
  handlePresidentApiError,
  usePresidentOrg,
} from '../composables/use-president-org';

interface RegisteredStudent {
  student_id: number;
  student_name: string;
  student_university_id: string | null;
  student_department: string;
  status: string;
}

const { load } = usePresidentOrg();
const activityId = ref<number | null>(null);
const activityTitle = ref('');
const registrations = ref<RegisteredStudent[]>([]);
const hasLoadedRegistrations = ref(false);
const searchQuery = ref('');
const activeSearchQuery = ref('');
const isSearching = ref(false);
const hasSearched = ref(false);
const selectedStudent = ref<RegisteredStudent | null>(null);
const progress = ref<AttendanceProgressResponse | null>(null);
const isLoading = ref(true);
const isRefreshing = ref(false);
const isProgressLoading = ref(false);
const registrationsError = ref('');
const progressError = ref('');
const selectedStudentNoLongerRegistered = ref(false);

let registrationRequestSequence = 0;
let progressRequestSequence = 0;
let searchTimer: ReturnType<typeof setTimeout> | null = null;

const matchingStudents = computed(() => {
  const query = activeSearchQuery.value;
  if (!query) return registrations.value;
  return registrations.value.filter((student) =>
    (student.student_name ?? '').toLowerCase().includes(query)
    || (student.student_university_id ?? '').toLowerCase().includes(query));
});
const needsMoreSearchInput = computed(() => {
  const query = searchQuery.value.trim();
  return query.length > 0 && query.length < 2;
});
const visibleStudentCount = computed(() => {
  const query = searchQuery.value.trim();
  if (!query) return registrations.value.length;
  if (query.length < 2 || isSearching.value || !hasSearched.value) return 0;
  return matchingStudents.value.length;
});

watch(searchQuery, onSearchQueryInput);

function clearSearchTimer() {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = null;
}

function onSearchQueryInput() {
  clearSearchTimer();
  if (selectedStudent.value) {
    progressRequestSequence += 1;
    selectedStudent.value = null;
    progress.value = null;
    progressError.value = '';
    isProgressLoading.value = false;
    selectedStudentNoLongerRegistered.value = false;
  }
  hasSearched.value = false;
  activeSearchQuery.value = '';
  const query = searchQuery.value.trim();
  if (!query || query.length < 2) {
    isSearching.value = false;
    return;
  }

  isSearching.value = true;
  searchTimer = setTimeout(() => applyRosterSearch(query), 300);
}

function searchNow() {
  clearSearchTimer();
  const query = searchQuery.value.trim();
  if (query.length < 2) {
    isSearching.value = false;
    hasSearched.value = false;
    activeSearchQuery.value = '';
    return;
  }
  isSearching.value = true;
  applyRosterSearch(query);
}

function applyRosterSearch(query: string) {
  if (query !== searchQuery.value.trim()) return;
  activeSearchQuery.value = query.toLowerCase();
  isSearching.value = false;
  hasSearched.value = true;
  const matches = matchingStudents.value;
  const onlyMatch = matches[0];
  if (matches.length === 1 && onlyMatch) void selectStudent(onlyMatch);
}

const orderedSessions = computed(() => [...(progress.value?.sessions ?? [])]
  .sort((a, b) => a.session_number - b.session_number));

const completionPercentage = computed(() => {
  const total = progress.value?.total_sessions ?? 0;
  if (!total) return 0;
  return Math.min(100, Math.max(0, (progress.value?.completed_sessions ?? 0) / total * 100));
});

const possiblyWithdrawn = computed(() => {
  if (!progress.value || progress.value.completed_sessions !== 0 || progress.value.attended_windows !== 0) {
    return false;
  }
  const now = Date.now();
  return orderedSessions.value.some((session) => {
    const endAt = session.end_time ? Date.parse(session.end_time) : Number.NaN;
    if (Number.isFinite(endAt)) return endAt < now;
    const sessionDate = session.session_date?.slice(0, 10);
    return Boolean(sessionDate && sessionDate < localDateValue(new Date()));
  });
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

function apiStatusCode(error: unknown): number | null {
  const code = (error as { statusCode?: unknown } | null)?.statusCode;
  const parsed = Number(code);
  return Number.isFinite(parsed) ? parsed : null;
}

function backToActivityList() {
  uni.showToast({ title: 'This activity is no longer available', icon: 'none' });
  uni.reLaunch({ url: toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST) });
}

async function loadRegistrations(showPageLoading = false) {
  if (!activityId.value) {
    isLoading.value = false;
    uni.stopPullDownRefresh();
    backToActivityList();
    return;
  }

  const sequence = ++registrationRequestSequence;
  if (showPageLoading) isLoading.value = true;
  registrationsError.value = '';
  try {
    const response: ActivityRegistrationsResponse = await getActivityRegistrations(activityId.value, 'REGISTERED');
    if (sequence !== registrationRequestSequence) return;

    activityTitle.value = response.activity_title || 'Activity attendance';
    registrations.value = response.registrations.map((student) => ({
      student_id: student.student_id,
      student_name: student.student_name,
      student_university_id: student.student_university_id,
      student_department: student.student_department,
      status: student.status,
    }));
    hasLoadedRegistrations.value = true;

    if (selectedStudent.value) {
      const current = response.registrations.find((student) => student.student_id === selectedStudent.value?.student_id);
      selectedStudentNoLongerRegistered.value = !current || current.status !== 'REGISTERED';
      if (current) selectedStudent.value = current;
    }
  } catch (error) {
    if (sequence !== registrationRequestSequence) return;
    if (apiStatusCode(error) === 404) {
      backToActivityList();
    } else if (!handlePresidentApiError(error)) {
      registrationsError.value = error instanceof Error ? error.message : 'Could not load registered students.';
    }
  } finally {
    if (sequence === registrationRequestSequence) {
      isLoading.value = false;
      isRefreshing.value = false;
      uni.stopPullDownRefresh();
    }
  }
}

async function refreshRegistrations() {
  if (isRefreshing.value || isLoading.value) {
    uni.stopPullDownRefresh();
    return;
  }
  isRefreshing.value = true;
  await loadRegistrations();
}

async function selectStudent(student: RegisteredStudent) {
  clearSearchTimer();
  selectedStudent.value = student;
  progress.value = null;
  progressError.value = '';
  selectedStudentNoLongerRegistered.value = false;

  if (student.status !== 'REGISTERED') {
    progressError.value = 'This student is no longer registered. Refresh the student list before viewing attendance.';
    selectedStudentNoLongerRegistered.value = true;
    return;
  }
  if (!activityId.value || !student.student_id) {
    progressError.value = 'Could not identify this student’s attendance record.';
    return;
  }

  const sequence = ++progressRequestSequence;
  isProgressLoading.value = true;
  try {
    const response = await getStudentAttendanceProgressForPresident(activityId.value, student.student_id);
    if (sequence === progressRequestSequence && selectedStudent.value?.student_id === student.student_id) {
      progress.value = response;
    }
  } catch (error) {
    if (sequence !== progressRequestSequence) return;
    const statusCode = apiStatusCode(error);
    if (statusCode === 403) {
      progressError.value = 'You don’t have permission to view attendance detail for this activity.';
    } else if (statusCode === 404) {
      backToActivityList();
    } else if (!handlePresidentApiError(error)) {
      progressError.value = error instanceof Error ? error.message : 'Could not load attendance progress.';
    }
  } finally {
    if (sequence === progressRequestSequence) isProgressLoading.value = false;
  }
}

function retryProgress() {
  if (selectedStudent.value) void selectStudent(selectedStudent.value);
}

function returnToStudents() {
  progressRequestSequence += 1;
  selectedStudent.value = null;
  progress.value = null;
  progressError.value = '';
  selectedStudentNoLongerRegistered.value = false;
  isProgressLoading.value = false;
  void loadRegistrations();
}

function sessionStatus(session: AttendanceSessionProgress): 'complete' | 'partial' | 'absent' {
  if (session.is_complete) return 'complete';
  if (session.attended_windows > 0) return 'partial';
  return 'absent';
}

function sessionStatusLabel(session: AttendanceSessionProgress): string {
  const status = sessionStatus(session);
  return status === 'complete' ? 'Complete' : status === 'partial' ? 'Partial' : 'Absent';
}

function formatSessionDate(session: AttendanceSessionProgress): string {
  const value = session.session_date || session.start_time;
  if (!value) return 'Date not set';
  const date = session.session_date
    ? new Date(session.session_date.slice(0, 10) + 'T00:00:00')
    : new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatSessionTime(session: AttendanceSessionProgress): string {
  if (!session.start_time) return '';
  const start = new Date(session.start_time);
  if (Number.isNaN(start.getTime())) return '';
  const from = start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (!session.end_time) return from;
  const end = new Date(session.end_time);
  if (Number.isNaN(end.getTime())) return from;
  const to = end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return from + '–' + to;
}

function formatPercent(completedSessions: number): string {
  const total = progress.value?.total_sessions ?? 0;
  const rate = total ? completedSessions / total * 100 : 0;
  return Math.min(100, Math.max(0, Number.isFinite(rate) ? rate : 0)) + '%';
}

onLoad(async (query = {}) => {
  if (!await load()) return bounceOutOfPresidentArea();
  activityId.value = parseActivityId(query.activityId ?? query.id);
  await loadRegistrations(true);
});

onPullDownRefresh(() => {
  void refreshRegistrations();
});

onBeforeUnmount(() => {
  clearSearchTimer();
  registrationRequestSequence += 1;
  progressRequestSequence += 1;
});

onUnload(() => {
  clearSearchTimer();
  registrationRequestSequence += 1;
  progressRequestSequence += 1;
});
</script>

<template>
  <view class="page">
    <view v-if="!selectedStudent" class="hero-card">
        <view class="hero-head">
          <view class="hero-heading-copy">
            <text class="hero-kicker">{{ activityTitle || 'ACTIVITY ATTENDANCE' }}</text>
            <text class="hero-title">Attendance roster</text>
          </view>
          <up-button
            class="hero-action"
            size="small"
            :plain="true"
            :loading="isRefreshing"
            :disabled="isLoading || isRefreshing || !activityId"
            :custom-style="{ width: 'auto', color: '#fff', backgroundColor: 'rgba(255,255,255,0.15)', borderColor: 'rgba(255,255,255,0.3)', borderRadius: '30rpx' }"
            @click="refreshRegistrations"
          >Refresh</up-button>
        </view>
        <text class="hero-subtitle">Search registered students and review their session-by-session attendance.</text>
        <view class="hero-stats">
          <view class="hero-stat">
            <text class="hero-stat-label">Registered</text>
            <text class="hero-stat-value">{{ registrations.length }}</text>
          </view>
          <view class="hero-stat">
            <text class="hero-stat-label">Showing</text>
            <text class="hero-stat-value">{{ visibleStudentCount }}</text>
          </view>
          <view class="hero-stat">
            <text class="hero-stat-label">Search</text>
            <text class="hero-stat-value">On this list</text>
          </view>
        </view>
    </view>

    <view class="search-card">
      <text class="search-title">Find a student</text>
      <up-input v-model="searchQuery" placeholder="Name or university student ID" border="surround" clearable @confirm="searchNow" />
      <text class="search-note">Enter at least 2 characters. Results update after a short pause.</text>
    </view>

    <template v-if="!selectedStudent">
      <view v-if="isLoading && !hasLoadedRegistrations" class="state-card">
        <up-loading-icon mode="circle" />
        <text class="state-copy">Loading registered students…</text>
      </view>
      <view v-else-if="registrationsError && !hasLoadedRegistrations" class="state-card">
        <text class="state-title">Could not load attendance roster</text>
        <text class="state-copy">{{ registrationsError }}</text>
        <up-button size="small" type="primary" @click="loadRegistrations(true)">Try again</up-button>
      </view>
      <template v-else>
        <view v-if="registrationsError" class="inline-error">Could not refresh the student list: {{ registrationsError }}</view>

        <view v-if="registrations.length" class="journey-wrap">
          <view class="journey-header">
            <text class="journey-icon">👥</text>
            <text class="section-title">Registered students</text>
            <text class="count-badge" v-if="isSearching">Searching…</text>
            <text v-else class="count-badge">{{ hasSearched ? matchingStudents.length + ' matching' : registrations.length + ' registered' }}</text>
          </view>
          <view v-if="needsMoreSearchInput" class="empty-state">
            <text class="empty-icon">⌕</text>
            <text class="state-title">Search your registered students</text>
            <text class="state-copy">Type at least 2 characters to search by name or university ID.</text>
          </view>
          <view v-else-if="isSearching" class="searching-state">
            <up-loading-icon mode="circle" />
            <text class="state-copy">Searching students…</text>
          </view>
          <view v-else-if="hasSearched && !matchingStudents.length" class="empty-state">
            <text class="empty-icon">⌕</text>
            <text class="state-title">No students found</text>
            <text class="state-copy">Try another name or student ID.</text>
          </view>
          <view v-else-if="matchingStudents.length" class="journey-list student-list">
            <view
              v-for="student in matchingStudents"
              :key="student.student_id"
              class="student-card"
              @click="selectStudent(student)"
            >
              <view class="avatar">{{ student.student_name.trim().slice(0, 1).toUpperCase() || '?' }}</view>
              <view class="student-copy">
                <text class="student-name">{{ student.student_name || 'Unknown student' }}</text>
                <text class="student-meta">
                  {{ student.student_university_id || 'Student ID unavailable' }}
                  <template v-if="student.student_department"> · {{ student.student_department }}</template>
                </text>
              </view>
              <view class="student-open">
                <text>VIEW</text>
                <up-icon name="arrow-right" color="#9aa0a6" size="16" />
              </view>
            </view>
          </view>
        </view>

        <view v-else class="journey-wrap empty-roster">
          <view class="journey-header">
            <text class="journey-icon">👥</text>
            <text class="section-title">Registered students</text>
          </view>
          <view class="empty-state">
            <text class="empty-icon">▢</text>
            <text class="state-title">No registered students</text>
            <text class="state-copy">The attendance roster will appear once students register for this activity.</text>
          </view>
        </view>
      </template>
    </template>

    <template v-else>
      <view class="hero-card detail-hero">
        <view class="hero-head">
          <view class="hero-heading-copy">
            <text class="hero-kicker">{{ activityTitle || 'ACTIVITY ATTENDANCE' }}</text>
            <text class="hero-title">Attendance progress</text>
          </view>
          <view class="hero-action back-action" @click="returnToStudents">
            <up-icon name="arrow-left" color="#fff" size="16" />
            <text>Roster</text>
          </view>
        </view>
        <text class="hero-subtitle">Session-by-session attendance record</text>
        <template v-if="progress">
          <view class="progress-row">
            <text class="progress-text">Session completion</text>
            <text class="progress-text">{{ Math.round(completionPercentage) }}%</text>
          </view>
          <view class="progress-track"><view class="progress-fill" :style="{ width: formatPercent(progress.completed_sessions) }" /></view>
          <view class="hero-stats">
            <view class="hero-stat">
              <text class="hero-stat-label">Sessions</text>
              <text class="hero-stat-value">{{ progress.completed_sessions }}/{{ progress.total_sessions }}</text>
            </view>
            <view class="hero-stat">
              <text class="hero-stat-label">Windows</text>
              <text class="hero-stat-value">{{ progress.attended_windows }}/{{ progress.total_windows }}</text>
            </view>
            <view class="hero-stat">
              <text class="hero-stat-label">Rate</text>
              <text class="hero-stat-value">{{ Math.round(completionPercentage) }}%</text>
            </view>
          </view>
        </template>
      </view>

      <view class="student-identity-card">
        <view class="avatar identity-avatar">{{ selectedStudent.student_name.trim().slice(0, 1).toUpperCase() || '?' }}</view>
        <view class="student-copy">
          <text class="identity-label">Student</text>
          <text class="student-name">{{ selectedStudent.student_name || 'Unknown student' }}</text>
          <text class="student-meta">
            {{ selectedStudent.student_university_id || 'Student ID unavailable' }}
            <template v-if="selectedStudent.student_department"> · {{ selectedStudent.student_department }}</template>
          </text>
        </view>
        <text class="registered-badge" :class="{ 'registered-badge--stale': selectedStudentNoLongerRegistered }">
          {{ selectedStudentNoLongerRegistered ? 'NO LONGER REGISTERED' : 'REGISTERED' }}
        </text>
      </view>

      <view v-if="selectedStudentNoLongerRegistered" class="stale-note">
        <text>This student is no longer on the registered list. Refresh the roster before relying on this progress.</text>
        <text class="refresh-link" @click="refreshRegistrations">Refresh student list</text>
      </view>

      <view v-if="isProgressLoading" class="loading-detail">
        <text class="state-copy">Loading attendance progress…</text>
        <view class="skeleton-card"><view class="skeleton-line skeleton-short" /><view class="skeleton-line skeleton-value" /><view class="skeleton-line" /></view>
        <view v-for="index in 3" :key="index" class="skeleton-card skeleton-session"><view class="skeleton-line skeleton-short" /><view class="skeleton-line skeleton-medium" /></view>
      </view>
      <view v-else-if="progressError" class="state-card">
        <text class="state-title">Could not load attendance progress</text>
        <text class="state-copy">{{ progressError }}</text>
        <up-button v-if="progressError.includes('permission')" size="small" :plain="true" @click="returnToStudents">Back to students</up-button>
        <up-button v-else-if="!selectedStudentNoLongerRegistered" size="small" type="primary" @click="retryProgress">Try again</up-button>
      </view>

      <template v-else-if="progress">
        <view v-if="possiblyWithdrawn" class="withdrawal-hint">This student may have withdrawn since the roster loaded. Refresh the student list to confirm.</view>

        <view class="journey-wrap">
          <view class="journey-header">
            <text class="journey-icon">🏆</text>
            <text class="section-title">Session Journey</text>
            <text class="count-badge">{{ progress.sessions.length }} total</text>
          </view>
          <view v-if="!progress.sessions.length" class="empty-state">
            <text class="empty-icon">▢</text>
            <text class="state-title">No sessions scheduled</text>
            <text class="state-copy">This activity does not have any attendance sessions yet.</text>
          </view>
          <view v-else class="journey-list">
            <view v-for="session in orderedSessions" :key="session.session_id" class="session-card" :class="'session-card--' + sessionStatus(session)">
              <view class="session-card-main">
                <view class="session-icon" :class="'session-icon--' + sessionStatus(session)">
                  <text class="session-icon-text">{{ sessionStatus(session) === 'complete' ? '✓' : sessionStatus(session) === 'partial' ? '!' : '×' }}</text>
                </view>
                <view class="session-info">
                  <view class="session-info-top">
                    <view class="session-copy">
                      <text class="session-title">Session {{ session.session_number }}</text>
                      <text class="session-date">{{ formatSessionDate(session) }}<template v-if="formatSessionTime(session)"> · {{ formatSessionTime(session) }}</template></text>
                    </view>
                    <text class="session-status" :class="'status-' + sessionStatus(session)">{{ sessionStatusLabel(session) }}</text>
                  </view>
                  <text class="session-meta">{{ session.attended_windows }}/{{ session.total_windows }} attendance windows scanned</text>
                </view>
              </view>
            </view>
          </view>
        </view>
      </template>
    </template>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page { box-sizing: border-box; min-height: 100vh; padding: $spacing-md; display: flex; flex-direction: column; gap: $spacing-sm; background: $background; }
.hero-card { border-radius: $radius-lg; padding: $spacing-lg; display: flex; flex-direction: column; gap: $spacing-sm; background: $primary-gradient; box-shadow: $shadow-interactive; }
.hero-head { display: flex; justify-content: space-between; align-items: center; gap: $spacing-xs; }
.hero-heading-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.hero-kicker { color: rgba(255, 255, 255, .75); font-size: 19rpx; font-weight: 700; letter-spacing: 1rpx; }
.hero-title { color: $text-on-primary; font-size: 34rpx; line-height: 1.2; font-weight: 700; }
.hero-subtitle { color: rgba(255, 255, 255, .82); font-size: 22rpx; line-height: 1.45; }
.hero-action { flex-shrink: 0; width: auto; margin: 0; }
.back-action { padding: 8rpx 16rpx; border: 1px solid rgba(255, 255, 255, .3); border-radius: 30rpx; display: flex; align-items: center; gap: 8rpx; background: rgba(255, 255, 255, .15); color: #fff; font-size: 21rpx; font-weight: 650; }
.hero-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: $spacing-xs; }
.hero-stat { min-width: 0; border-radius: $radius; padding: $spacing-xs; display: flex; flex-direction: column; gap: 6rpx; background: rgba(255, 255, 255, .12); }
.hero-stat-label { color: rgba(255, 255, 255, .72); font-size: 19rpx; }
.hero-stat-value { overflow: hidden; color: $text-on-primary; font-size: 25rpx; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.hero-stat:last-child .hero-stat-value { font-size: 20rpx; }
.progress-row { display: flex; justify-content: space-between; align-items: center; margin-top: 2rpx; }
.progress-text { color: rgba(255, 255, 255, .9); font-size: 21rpx; font-weight: 600; }
.progress-track { overflow: hidden; height: 12rpx; border-radius: 999rpx; background: rgba(255, 255, 255, .22); }
.progress-fill { height: 100%; border-radius: inherit; background: #FFD700; }
.search-card,.journey-wrap,.state-card,.student-identity-card,.skeleton-card { border-radius: $radius-lg; background: $surface; box-shadow: $shadow-ambient; }
.search-card { max-width: 760px; padding: $spacing-md; display: flex; flex-direction: column; gap: $spacing-xs; }
.search-title { color: $text-primary; font-size: 24rpx; font-weight: 700; }
.search-note,.state-copy,.student-meta,.session-meta,.session-date { color: $text-secondary; font-size: 20rpx; line-height: 1.45; }
.search-note { display: block; }
.journey-wrap { padding: $spacing-lg; }
.journey-header { display: flex; align-items: center; gap: $spacing-xs; margin-bottom: $spacing-lg; }
.journey-icon { font-size: 28rpx; }
.section-title { min-width: 0; color: $text-primary; font-size: 26rpx; font-weight: 700; }
.count-badge { flex-shrink: 0; margin-left: auto; padding: 6rpx 12rpx; border-radius: $radius-full; color: $primary-dark; background: rgba($primary, .1); font-size: 19rpx; font-weight: 700; }
.journey-list { display: flex; flex-direction: column; gap: $spacing-sm; }
.student-list { display: grid; grid-template-columns: minmax(0, 1fr); }
.student-card { min-width: 0; min-height: 78px; padding: $spacing-sm; border-left: 4px solid $primary; border-radius: $radius; display: flex; align-items: center; gap: $spacing-sm; background: #fff7f4; }
.student-card:active { background: #fff0eb; }
.avatar { width: 42px; height: 42px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: $primary-gradient; color: #fff; font-size: 18px; font-weight: 800; }
.student-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.student-name { overflow: hidden; color: $text-primary; font-size: 23rpx; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.student-meta { overflow: hidden; font-size: 19rpx; text-overflow: ellipsis; white-space: nowrap; }
.student-open { flex-shrink: 0; display: flex; align-items: center; gap: 4rpx; color: $text-secondary; font-size: 16rpx; font-weight: 700; letter-spacing: .5rpx; }
.state-card { min-height: 180px; padding: $spacing-lg; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: $spacing-sm; text-align: center; }
.empty-state,.searching-state { min-height: 140px; padding: $spacing-md; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: $spacing-xs; text-align: center; }
.empty-icon { color: $primary; font-size: 40px; }
.state-title { color: $text-primary; font-size: 24rpx; font-weight: 700; }
.inline-error { padding: $spacing-sm $spacing-md; border-radius: $radius; color: #ad343d; background: #ffeded; font-size: 20rpx; line-height: 1.4; }
.student-identity-card { padding: $spacing-md; display: flex; align-items: center; gap: $spacing-sm; }
.identity-avatar { width: 48px; height: 48px; }
.identity-label { color: $text-secondary; font-size: 18rpx; }
.registered-badge { flex-shrink: 0; padding: 6rpx 10rpx; border-radius: $radius-full; color: #147b43; background: #e5f7ed; font-size: 15rpx; font-weight: 750; }
.registered-badge--stale { color: #ad343d; background: #ffeded; }
.stale-note,.withdrawal-hint { padding: $spacing-sm $spacing-md; border: 1px solid #f2d5a7; border-radius: $radius; background: #fff8e9; color: #80540f; font-size: 20rpx; line-height: 1.45; }
.refresh-link { display: inline-block; margin-top: 8rpx; color: #925e0b; font-weight: 750; }
.loading-detail { display: flex; flex-direction: column; gap: $spacing-sm; }
.skeleton-card { min-height: 74px; padding: $spacing-md; display: flex; flex-direction: column; justify-content: center; gap: $spacing-sm; }
.skeleton-line { width: 70%; height: 10px; border-radius: 999rpx; background: linear-gradient(90deg, #f0f1f3, #fafafa, #f0f1f3); background-size: 200% 100%; animation: shimmer 1.2s linear infinite; }
.skeleton-short { width: 34%; }
.skeleton-medium { width: 48%; }
.skeleton-value { width: 24%; height: 20px; }
.session-card { padding: $spacing-sm; border-left: 4px solid $divider; border-radius: $radius; display: flex; flex-direction: column; gap: $spacing-xs; }
.session-card--complete { border-left-color: $success; background: #f0fdf4; }
.session-card--partial { border-left-color: $warning; background: #fff8f0; }
.session-card--absent { border-left-color: $error; background: #fef2f2; }
.session-card-main { display: flex; align-items: center; gap: $spacing-sm; }
.session-icon { width: 32px; height: 32px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.session-icon-text { color: white; font-size: 16px; font-weight: 800; }
.session-icon--complete { background: $success; }
.session-icon--partial { background: $warning; }
.session-icon--absent { background: $error; }
.session-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4rpx; }
.session-info-top { display: flex; align-items: center; justify-content: space-between; gap: $spacing-xs; }
.session-copy { min-width: 0; display: flex; flex-direction: column; gap: 3rpx; }
.session-title { color: $text-primary; font-size: 22rpx; font-weight: 700; }
.session-date { font-size: 18rpx; }
.session-meta { font-size: 18rpx; }
.session-status { flex-shrink: 0; padding: 5rpx 10rpx; border-radius: $radius-full; font-size: 17rpx; font-weight: 700; }
.status-complete { color: #147b43; background: #e5f7ed; }
.status-partial { color: #99600b; background: #fff2d9; }
.status-absent { color: #ad343d; background: #ffeded; }

@media screen and (min-width: 768px) {
  .page { width: 100%; max-width: 980px; margin: 0 auto; padding: 40px 48px 64px; gap: 20px; }
  .hero-kicker { font-size: 13px; }
  .hero-title { font-size: 30px; }
  .hero-subtitle,.search-note,.state-copy,.student-meta,.session-meta,.session-date { font-size: 14px; }
  .hero-stat-label { font-size: 13px; }
  .hero-stat-value { font-size: 20px; }
  .hero-stat:last-child .hero-stat-value { font-size: 16px; }
  .search-card { padding: 16px 20px; }
  .search-title,.state-title,.section-title { font-size: 16px; }
  .journey-wrap { border-radius: 16px; }
  .student-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .student-card { min-width: 0; padding: 16px; }
  .student-name,.session-title { font-size: 16px; }
  .avatar { width: 46px; height: 46px; font-size: 18px; }
  .session-status { font-size: 12px; }
}

@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
</style>
