<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { onLoad, onPullDownRefresh, onUnload } from '@dcloudio/uni-app';
import { downloadCsv } from '@/app/core/utils/csv';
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
const isAttendanceExporting = ref(false);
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

async function exportAttendanceCsv() {
  if (!activityId.value || isAttendanceExporting.value) return;

  isAttendanceExporting.value = true;
  try {
    const progressResults = await Promise.all(
      registrations.value.map(async (student) => ({
        student,
        progress: await getStudentAttendanceProgressForPresident(activityId.value as number, student.student_id),
      })),
    );
    const attendedStudents = progressResults.filter(({ progress }) => progress.attended_windows > 0);

    if (!attendedStudents.length) {
      uni.showToast({ title: 'No attended students', icon: 'none' });
      return;
    }

    const rows = [
      ['S.No', 'Name', 'ID', 'Department', 'Attendance', 'Completed Sessions', 'Total Sessions', 'Attendance %'],
      ...attendedStudents.map(({ student, progress }, index) => {
        const percentage = progress.total_sessions
          ? Math.round(progress.completed_sessions / progress.total_sessions * 100)
          : 0;
        const attendance = progress.total_sessions > 0
          && progress.completed_sessions === progress.total_sessions
          ? 'Full'
          : 'Partial';
        return [
          index + 1,
          student.student_name,
          student.student_university_id,
          student.student_department,
          attendance,
          progress.completed_sessions,
          progress.total_sessions,
          `${percentage}%`,
        ];
      }),
    ];
    downloadCsv(`${activityTitle.value || 'activity'}-attendance`, rows);
    uni.showToast({ title: 'Attendance CSV downloaded', icon: 'success' });
  } catch (error) {
    if (!handlePresidentApiError(error)) {
      uni.showToast({ title: 'Could not export attendance', icon: 'none' });
    }
  } finally {
    isAttendanceExporting.value = false;
  }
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

function avatarInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function avatarColor(name: string): string {
  const palette = ['#E63946', '#FF8C42', '#FFD700', '#4CAF50', '#2196F3', '#722ED1', '#13C2C2'];
  const code = Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return palette[code % palette.length] ?? '#E63946';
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
    <view class="page-toolbar">
      <view class="toolbar-copy">
        <text class="activity-title">{{ activityTitle || 'Attendance roster' }}</text>
      </view>
      <up-button
        class="export-action"
        type="success"
        size="small"
        icon="download"
        :loading="isAttendanceExporting"
        :disabled="isAttendanceExporting || !registrations.length"
        @click="exportAttendanceCsv"
      >
        Export Attendance
      </up-button>
    </view>

    <view class="search-card">
      <up-input v-model="searchQuery" placeholder="Name or university student ID" border="surround" clearable @confirm="searchNow" />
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
              <view
                class="avatar"
                :style="{
                  color: avatarColor(student.student_name),
                  borderColor: avatarColor(student.student_name),
                  backgroundColor: `${avatarColor(student.student_name)}22`,
                }"
              >
                <text>{{ avatarInitials(student.student_name) }}</text>
              </view>
              <view class="student-copy">
                <view class="student-name-row">
                  <text class="student-name">{{ student.student_name || 'Unknown student' }}</text>
                  <view class="student-status-badge"><text>Registered</text></view>
                </view>
                <view class="student-meta-row">
                  <text class="student-id-label">ID</text>
                  <text class="student-meta">{{ student.student_university_id || 'Student ID unavailable' }}</text>
                </view>
                <view v-if="student.student_department" class="student-meta-row">
                  <up-icon name="grid" size="14" color="#666666" />
                  <text class="student-meta">{{ student.student_department }}</text>
                </view>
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

      <view v-if="progress" class="progress-summary">
        <view class="summary-heading">
          <text class="summary-title">Attendance progress</text>
          <text class="summary-percent">{{ Math.round(completionPercentage) }}%</text>
        </view>
        <view class="progress-track"><view class="progress-fill" :style="{ width: formatPercent(progress.completed_sessions) }" /></view>
        <view class="summary-stats">
          <view class="summary-stat">
            <text class="summary-stat-value">{{ progress.completed_sessions }}/{{ progress.total_sessions }}</text>
            <text class="summary-stat-label">Sessions</text>
          </view>
          <view class="summary-stat">
            <text class="summary-stat-value">{{ progress.attended_windows }}/{{ progress.total_windows }}</text>
            <text class="summary-stat-label">Windows</text>
          </view>
          <view class="summary-stat">
            <text class="summary-stat-value">{{ Math.round(completionPercentage) }}%</text>
            <text class="summary-stat-label">Complete</text>
          </view>
        </view>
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

.page { position: relative; z-index: 0; isolation: isolate; box-sizing: border-box; min-height: 100vh; padding: $spacing-md; display: flex; flex-direction: column; gap: $spacing-sm; background: $background; }
.page::before { content: ''; position: fixed; inset: 0; z-index: -1; background: $background; pointer-events: none; }
.page-toolbar { display: flex; align-items: center; justify-content: space-between; gap: $spacing-sm; padding: 4rpx 2rpx; }
.toolbar-copy { min-width: 0; display: flex; flex-direction: column; gap: 3rpx; }
.activity-title { overflow: hidden; color: $text-primary; font-size: 27rpx; font-weight: 750; text-overflow: ellipsis; white-space: nowrap; }
.activity-caption { color: $text-secondary; font-size: 19rpx; }
.refresh-action { flex: none; width: auto; min-width: 112rpx; margin: 0; }
.export-action { flex: none; width: auto; min-width: 220rpx; margin: 0; }
.progress-summary { padding: $spacing-md; border-radius: $radius-lg; display: flex; flex-direction: column; gap: $spacing-sm; background: $surface; box-shadow: $shadow-ambient; }
.summary-heading { display: flex; align-items: center; justify-content: space-between; gap: $spacing-sm; }
.summary-title { color: $text-primary; font-size: 24rpx; font-weight: 750; }
.summary-percent { color: $primary; font-size: 26rpx; font-weight: 800; }
.progress-track { overflow: hidden; height: 10rpx; border-radius: 999rpx; background: #f0e6e5; }
.progress-fill { height: 100%; border-radius: inherit; background: $primary-gradient; }
.summary-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: $spacing-xs; }
.summary-stat { display: flex; flex-direction: column; gap: 3rpx; }
.summary-stat-value { color: $text-primary; font-size: 21rpx; font-weight: 750; }
.summary-stat-label { color: $text-secondary; font-size: 18rpx; }
.search-card,.journey-wrap,.state-card,.student-identity-card,.skeleton-card { border-radius: $radius-lg; background: $surface; box-shadow: $shadow-ambient; }
.search-card { max-width: 760px; padding: $spacing-xs; display: flex; flex-direction: column; gap: 5rpx; }
.search-note,.state-copy,.student-meta,.session-meta,.session-date { color: $text-secondary; font-size: 20rpx; line-height: 1.45; }
.search-note { display: block; }
.journey-wrap { padding: $spacing-lg; }
.journey-header { display: flex; align-items: center; gap: $spacing-xs; margin-bottom: $spacing-lg; }
.journey-icon { font-size: 28rpx; }
.section-title { min-width: 0; color: $text-primary; font-size: 26rpx; font-weight: 700; }
.count-badge { flex-shrink: 0; margin-left: auto; padding: 6rpx 12rpx; border-radius: $radius-full; color: $primary-dark; background: rgba($primary, .1); font-size: 19rpx; font-weight: 700; }
.journey-list { display: flex; flex-direction: column; gap: $spacing-sm; }
.student-list { display: grid; grid-template-columns: minmax(0, 1fr); }
.student-card { min-width: 0; padding: $spacing-md; border: 1px solid $border; border-radius: $radius-lg; display: flex; align-items: center; gap: $spacing-sm; background: $surface; box-shadow: $shadow-ambient; }
.student-card:active { background: rgba($primary, .04); }
.avatar { width: 72rpx; height: 72rpx; flex: none; border: 2px solid $primary; border-radius: $radius-full; display: flex; align-items: center; justify-content: center; font-size: $body-md-size; font-weight: $h3-weight; }
.student-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: $spacing-xs; }
.student-name-row { min-width: 0; display: flex; align-items: center; gap: $spacing-xs; }
.student-name { min-width: 0; flex: 1; overflow: hidden; color: $text-primary; font-size: $h3-size; font-weight: $h3-weight; text-overflow: ellipsis; white-space: nowrap; }
.student-meta-row { min-width: 0; display: flex; align-items: center; gap: $spacing-xs; color: $text-secondary; font-size: $label-sm-size; }
.student-meta { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.student-id-label { flex: none; padding: 2rpx 8rpx; border-radius: $radius-sm; color: $text-secondary; background: rgba($primary, .08); font-size: $label-sm-size; font-weight: $label-bold-weight; }
.student-status-badge { flex-shrink: 0; padding: 4rpx 12rpx; border-radius: $radius-full; color: #166534; background: #ecfdf3; font-size: $label-sm-size; font-weight: $label-bold-weight; }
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
  .activity-title { font-size: 20px; }
  .activity-caption,.search-note,.state-copy,.student-meta,.session-meta,.session-date { font-size: 13px; }
  .search-card { max-width: 520px; }
  .state-title,.section-title,.summary-title { font-size: 16px; }
  .summary-percent { font-size: 20px; }
  .summary-stat-value { font-size: 14px; }
  .summary-stat-label { font-size: 12px; }
  .journey-wrap { border-radius: 16px; }
.student-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.student-card { min-width: 0; padding: 16px; }
.student-name,.session-title { font-size: 16px; }
.avatar { width: 46px; height: 46px; font-size: 18px; }
.student-status-badge { font-size: 11px; }
  .session-status { font-size: 12px; }
}

@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
</style>
