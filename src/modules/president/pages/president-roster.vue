<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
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

const matchingStudents = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();
  if (!query) return registrations.value;
  return registrations.value.filter((student) =>
    (student.student_name ?? '').toLowerCase().includes(query)
    || (student.student_university_id ?? '').toLowerCase().includes(query));
});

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
  registrationRequestSequence += 1;
  progressRequestSequence += 1;
});

onUnload(() => {
  registrationRequestSequence += 1;
  progressRequestSequence += 1;
});
</script>

<template>
  <view class="page-shell">
    <view v-if="!selectedStudent" class="page">
      <view class="page-heading">
        <view class="heading-copy">
          <text class="eyebrow">{{ activityTitle || 'ACTIVITY ATTENDANCE' }}</text>
          <text class="title">Attendance roster</text>
          <text class="description">Search registered students to view their session-by-session attendance progress.</text>
        </view>
        <up-button
          class="refresh-button"
          size="small"
          :plain="true"
          :loading="isRefreshing"
          :disabled="isLoading || isRefreshing || !activityId"
          @click="refreshRegistrations"
        >Refresh</up-button>
      </view>

      <view class="search-box">
        <up-input v-model="searchQuery" placeholder="Search name or university student ID" border="surround" clearable />
        <text class="search-note">Search happens on this list; it won’t send a request for each keystroke.</text>
      </view>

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
        <view v-if="registrations.length" class="list-heading">
          <text class="section-title">Registered students</text>
          <text class="result-count">{{ matchingStudents.length }} shown</text>
        </view>

        <view v-if="!registrations.length" class="state-card">
          <text class="state-icon">▢</text>
          <text class="state-title">No registered students</text>
          <text class="state-copy">The attendance roster will appear once students register for this activity.</text>
        </view>
        <view v-else-if="!matchingStudents.length" class="state-card">
          <text class="state-icon">⌕</text>
          <text class="state-title">No student matches “{{ searchQuery.trim() }}”</text>
          <text class="state-copy">Search by the student’s name or university ID.</text>
        </view>
        <view v-else class="student-list">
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
            <up-icon name="arrow-right" color="#9aa0a6" size="18" />
          </view>
        </view>
      </template>
    </view>

    <view v-else class="page detail-page">
      <view class="detail-toolbar">
        <view class="back-link" @click="returnToStudents">
          <up-icon name="arrow-left" color="#3976e8" size="18" />
          <text>Attendance roster</text>
        </view>
        <text class="toolbar-activity">{{ activityTitle }}</text>
      </view>

      <view class="selected-student">
        <view class="avatar">{{ selectedStudent.student_name.trim().slice(0, 1).toUpperCase() || '?' }}</view>
        <view class="student-copy">
          <text class="student-name">{{ selectedStudent.student_name || 'Unknown student' }}</text>
          <text class="student-meta">
            {{ selectedStudent.student_university_id || 'Student ID unavailable' }}
            <template v-if="selectedStudent.student_department"> · {{ selectedStudent.student_department }}</template>
          </text>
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
        <view class="progress-summary">
          <view class="summary-heading">
            <view>
              <text class="summary-eyebrow">ATTENDANCE</text>
              <text class="summary-count">{{ progress.completed_sessions }} / {{ progress.total_sessions }}</text>
              <text class="summary-label">sessions completed</text>
            </view>
            <view class="summary-badge">{{ Math.round(completionPercentage) }}%</view>
          </view>
          <view class="progress-track"><view class="progress-fill" :style="{ width: formatPercent(progress.completed_sessions) }" /></view>
          <text class="summary-meta">{{ progress.attended_windows }} of {{ progress.total_windows }} attendance windows scanned</text>
        </view>

        <view v-if="possiblyWithdrawn" class="withdrawal-hint">This student may have withdrawn since the roster loaded. Refresh the student list to confirm.</view>

        <view class="section-heading">
          <text class="section-title">Sessions</text>
          <text class="result-count">{{ progress.sessions.length }} total</text>
        </view>

        <view v-if="!progress.sessions.length" class="state-card">
          <text class="state-icon">▢</text>
          <text class="state-title">No sessions scheduled</text>
          <text class="state-copy">This activity does not have any attendance sessions yet.</text>
        </view>
        <view v-else class="session-list">
          <view v-for="session in orderedSessions" :key="session.session_id" class="session-card" :class="'session-' + sessionStatus(session)">
            <view class="session-copy">
              <text class="session-title">Session {{ session.session_number }}</text>
              <text class="session-date">{{ formatSessionDate(session) }}<template v-if="formatSessionTime(session)"> · {{ formatSessionTime(session) }}</template></text>
            </view>
            <view class="session-attendance">
              <text class="window-count">{{ session.attended_windows }} / {{ session.total_windows }}</text>
              <text class="session-status" :class="'status-' + sessionStatus(session)">{{ sessionStatusLabel(session) }}</text>
            </view>
          </view>
        </view>
      </template>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page-shell { min-height: 100vh; background: $background; }
.page { box-sizing: border-box; min-height: 100vh; padding: 30rpx; display: flex; flex-direction: column; gap: 18rpx; }
.page-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12rpx; }
.heading-copy { min-width: 0; display: flex; flex-direction: column; gap: 7rpx; }
.eyebrow,.summary-eyebrow { color: $primary; font-size: 20rpx; font-weight: 800; letter-spacing: 1rpx; }
.title { color: $text-primary; font-size: 38rpx; line-height: 1.2; font-weight: 800; }
.description,.student-meta,.search-note,.state-copy,.summary-meta,.session-date { color: $text-secondary; font-size: 21rpx; line-height: 1.45; }
.refresh-button { flex-shrink: 0; margin: 0; }
.search-box,.state-card,.selected-student,.progress-summary,.session-card { background: #fff; border-radius: $radius-xl; box-shadow: $shadow-ambient; }
.search-box { padding: 16rpx; }
.search-note { display: block; margin: 10rpx 4rpx 0; font-size: 19rpx; }
.state-card { min-height: 230rpx; padding: 30rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 13rpx; text-align: center; }
.inline-error { padding: 12rpx 16rpx; border-radius: 14rpx; color: #ad343d; background: #ffeded; font-size: 20rpx; line-height: 1.4; }
.state-icon { color: $primary; font-size: 52rpx; }
.state-title { color: $text-primary; font-size: 27rpx; font-weight: 750; }
.section-title { color: $text-primary; font-size: 27rpx; font-weight: 800; }
.list-heading,.section-heading { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 4rpx 4rpx 0; }
.result-count { flex-shrink: 0; color: $text-secondary; font-size: 20rpx; }
.student-list,.session-list { display: flex; flex-direction: column; gap: 12rpx; }
.student-card,.selected-student { min-height: 98rpx; padding: 18rpx; display: flex; align-items: center; gap: 14rpx; }
.student-card { border: 1rpx solid transparent; }
.student-card:active { border-color: rgba($primary, .28); background: #fffafa; }
.avatar { width: 60rpx; height: 60rpx; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: $primary-gradient; color: #fff; font-size: 25rpx; font-weight: 800; }
.student-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 5rpx; }
.student-name { overflow: hidden; color: $text-primary; font-size: 24rpx; font-weight: 750; text-overflow: ellipsis; white-space: nowrap; }
.student-meta { overflow: hidden; font-size: 20rpx; text-overflow: ellipsis; white-space: nowrap; }
.detail-page { padding-top: 22rpx; }
.detail-toolbar { min-height: 54rpx; display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.back-link { display: flex; align-items: center; gap: 8rpx; color: $primary; font-size: 22rpx; font-weight: 750; }
.toolbar-activity { max-width: 48%; overflow: hidden; color: $text-secondary; font-size: 20rpx; text-overflow: ellipsis; white-space: nowrap; }
.progress-summary { padding: 24rpx; }
.summary-heading { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.summary-heading > view:first-child { display: flex; flex-direction: column; gap: 3rpx; }
.summary-count { color: $text-primary; font-size: 42rpx; font-weight: 850; line-height: 1.15; }
.summary-label { color: $text-secondary; font-size: 21rpx; }
.summary-badge { width: 78rpx; height: 78rpx; border: 5rpx solid #f8d8d9; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: $primary; font-size: 22rpx; font-weight: 850; }
.progress-track { overflow: hidden; height: 10rpx; margin-top: 20rpx; border-radius: 999rpx; background: #f4e8e8; }
.progress-fill { height: 100%; border-radius: inherit; background: $primary-gradient; }
.summary-meta { display: block; margin-top: 10rpx; }
.stale-note,.withdrawal-hint { padding: 15rpx 18rpx; border: 1rpx solid #f2d5a7; border-radius: 16rpx; background: #fff8e9; color: #80540f; font-size: 20rpx; line-height: 1.45; }
.loading-detail { display: flex; flex-direction: column; gap: 12rpx; }
.skeleton-card { padding: 24rpx; display: flex; flex-direction: column; gap: 14rpx; border-radius: $radius-xl; background: #fff; box-shadow: $shadow-ambient; }
.skeleton-session { min-height: 74rpx; justify-content: center; }
.skeleton-line { width: 70%; height: 18rpx; border-radius: 999rpx; background: linear-gradient(90deg, #f0f1f3, #fafafa, #f0f1f3); background-size: 200% 100%; animation: shimmer 1.2s linear infinite; }
.skeleton-short { width: 34%; height: 14rpx; }
.skeleton-medium { width: 48%; height: 14rpx; }
.skeleton-value { width: 24%; height: 34rpx; }
.refresh-link { display: inline-block; margin-top: 8rpx; color: #925e0b; font-weight: 750; }
.session-card { min-height: 96rpx; padding: 18rpx 20rpx; display: flex; align-items: center; justify-content: space-between; gap: 12rpx; border-left: 6rpx solid #d6dce4; }
.session-complete { border-left-color: #28a464; }
.session-partial { border-left-color: #e09b28; }
.session-absent { border-left-color: #d85b5b; }
.session-copy { min-width: 0; display: flex; flex-direction: column; gap: 5rpx; }
.session-title { color: $text-primary; font-size: 23rpx; font-weight: 750; }
.session-date { font-size: 19rpx; }
.session-attendance { flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 5rpx; }
.window-count { color: $text-primary; font-size: 22rpx; font-weight: 800; }
.session-status { padding: 5rpx 11rpx; border-radius: 999rpx; font-size: 18rpx; font-weight: 750; }
.status-complete { color: #147b43; background: #e5f7ed; }
.status-partial { color: #99600b; background: #fff2d9; }
.status-absent { color: #ad343d; background: #ffeded; }

@media screen and (min-width: 768px) {
  .page { width: 100%; max-width: 980px; margin: 0 auto; padding: 40px 48px 64px; gap: 20px; }
  .eyebrow,.summary-eyebrow { font-size: 13px; }
  .title { font-size: 30px; }
  .description,.student-meta,.search-note,.state-copy,.summary-meta,.session-date { font-size: 14px; }
  .search-box,.state-card,.selected-student,.progress-summary,.session-card { border-radius: 16px; }
  .search-box { max-width: 760px; padding: 16px 20px; }
  .search-note { margin-top: 8px; }
  .state-card { min-height: 210px; }
  .student-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .student-card { min-width: 0; padding: 16px; }
  .student-name { font-size: 16px; }
  .student-meta { font-size: 13px; }
  .avatar { width: 46px; height: 46px; font-size: 18px; }
  .detail-page { max-width: 860px; }
  .summary-count { font-size: 34px; }
  .session-title { font-size: 16px; }
  .window-count { font-size: 15px; }
  .session-status { font-size: 12px; }
}

@keyframes shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
</style>
