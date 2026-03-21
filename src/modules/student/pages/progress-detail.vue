<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh, onUnload } from '@dcloudio/uni-app';
import { getActivityAttendanceProgress } from '@/app/data/api/activities.api';
import { useAuthStore } from '@/app/store/auth.store';
import type {
  AttendanceProgressResponse,
  AttendanceSessionProgress,
  AttendanceWindowDetail,
} from '@/app/data/models/activity.models';

const activityId = ref<number | null>(null);
const pageTitle = ref('Activity Progress');
const isLoading = ref(false);
const errorMessage = ref('');
const progress = ref<AttendanceProgressResponse | null>(null);
const authStore = useAuthStore();

const hasError = computed(() => Boolean(errorMessage.value));
const hasData = computed(() => Boolean(progress.value));
const sessions = computed(() =>
  [...(progress.value?.sessions ?? [])].sort((a, b) => a.session_number - b.session_number),
);

const completionPercentage = computed(() => {
  if (!progress.value || progress.value.total_sessions <= 0) {
    return 0;
  }

  return Math.round((progress.value.completed_sessions / progress.value.total_sessions) * 100);
});

const attendedWindows = computed(() => progress.value?.attended_windows ?? 0);
const totalWindows = computed(() => progress.value?.total_windows ?? 0);
const windowCompletionPercentage = computed(() => {
  if (!totalWindows.value) {
    return 0;
  }

  return Math.round((attendedWindows.value / totalWindows.value) * 100);
});

const activeLiveSession = computed(
  () => sessions.value.find((session) => hasLiveWindows(session)) ?? null,
);
const activeLiveWindows = computed(
  () => activeLiveSession.value?.windows.filter((window) => !window.attended) ?? [],
);

const liveClockMs = ref(Date.now());
let liveClockTimer: ReturnType<typeof setInterval> | null = null;
const liveClockLabel = computed(() => {
  const now = new Date(liveClockMs.value);
  const yy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  return `${yy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
});
const studentDisplayName = computed(() => authStore.user.value?.name ?? 'Unknown Student');
const studentDisplayId = computed(() => {
  const nestedId = authStore.user.value?.student_profile?.student_id;
  return authStore.user.value?.student_id ?? nestedId ?? 'Unknown ID';
});
const studentDepartment = computed(() => {
  const nestedDepartment = authStore.user.value?.student_profile?.department;
  return authStore.user.value?.department ?? nestedDepartment ?? 'Unknown Department';
});

async function hydrateStudentIdentity(): Promise<void> {
  if (!authStore.isAuthenticated.value) {
    return;
  }

  if (authStore.user.value || authStore.isHydratingSession.value) {
    return;
  }

  try {
    await authStore.hydrateSessionFromServer();
  } catch {
    // Keep fallback identity labels when profile hydration fails.
  }
}

function parseActivityId(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return parsed;
}

function startLiveClock() {
  if (liveClockTimer) {
    return;
  }

  liveClockMs.value = Date.now();
  liveClockTimer = setInterval(() => {
    liveClockMs.value = Date.now();
  }, 1000);
}

function stopLiveClock() {
  if (!liveClockTimer) {
    return;
  }

  clearInterval(liveClockTimer);
  liveClockTimer = null;
}

function sessionStateLabel(session: AttendanceSessionProgress): string {
  if (session.is_complete) {
    return 'Complete';
  }

  const phase = sessionPhase(session);
  if (phase === 'live') {
    return 'Active Now';
  }

  if (phase === 'upcoming') {
    return 'Upcoming';
  }

  return session.attended_windows > 0 ? 'Incomplete' : 'Closed';
}

function sessionStateTagType(session: AttendanceSessionProgress): 'success' | 'warning' | 'primary' | 'error' {
  if (session.is_complete) {
    return 'success';
  }

  const phase = sessionPhase(session);
  if (phase === 'live') {
    return 'warning';
  }

  if (phase === 'upcoming') {
    return 'primary';
  }

  return 'error';
}

function sessionCardClass(session: AttendanceSessionProgress): string {
  if (session.is_complete) {
    return 'session-card--complete';
  }

  const phase = sessionPhase(session);
  if (phase === 'live') {
    return 'session-card--live';
  }

  if (phase === 'upcoming') {
    return 'session-card--upcoming';
  }

  return 'session-card--closed';
}

function formatWindowLabel(window: AttendanceWindowDetail): string {
  return `Window ${window.window_number}`;
}

function sessionPhase(session: AttendanceSessionProgress): 'live' | 'upcoming' | 'closed' {
  const now = Date.now();
  const start = session.start_time ? Date.parse(session.start_time) : Number.NaN;
  const end = session.end_time ? Date.parse(session.end_time) : Number.NaN;

  if (!Number.isNaN(start) && !Number.isNaN(end)) {
    if (now >= start && now <= end) {
      return 'live';
    }

    if (now < start) {
      return 'upcoming';
    }

    return 'closed';
  }

  if (!Number.isNaN(start) && now < start) {
    return 'upcoming';
  }

  return 'closed';
}

function windowStatus(session: AttendanceSessionProgress, window: AttendanceWindowDetail): 'success' | 'warning' | 'primary' | 'error' {
  if (window.attended) {
    return 'success';
  }

  const phase = sessionPhase(session);
  if (phase === 'live') {
    return 'warning';
  }

  if (phase === 'upcoming') {
    return 'primary';
  }

  return 'error';
}

function windowStatusText(session: AttendanceSessionProgress, window: AttendanceWindowDetail): string {
  if (window.attended) {
    return 'Cleared';
  }

  const phase = sessionPhase(session);
  if (phase === 'live') {
    return 'Open Now';
  }

  if (phase === 'upcoming') {
    return 'Locked';
  }

  return 'Missed';
}

function hasLiveWindows(session: AttendanceSessionProgress): boolean {
  return sessionPhase(session) === 'live' && session.windows.some((window) => !window.attended);
}

function liveCountdownMs(session: AttendanceSessionProgress): number {
  if (!session.end_time) {
    return 0;
  }

  const end = Date.parse(session.end_time);
  if (Number.isNaN(end)) {
    return 0;
  }

  return Math.max(0, end - Date.now());
}

function formatSessionName(session: AttendanceSessionProgress): string {
  const fallback = `Session ${session.session_number}`;
  const candidate = session.start_time ?? session.session_date;

  if (!candidate) {
    return fallback;
  }

  const timestamp = Date.parse(candidate);
  if (Number.isNaN(timestamp)) {
    return fallback;
  }

  const date = new Date(timestamp);
  const formatted = `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
  return `${fallback} - ${formatted}`;
}

async function loadProgress(stopRefresh = false) {
  if (!activityId.value) {
    errorMessage.value = 'Invalid activity ID';
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  if (isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    const response = await getActivityAttendanceProgress(activityId.value);
    progress.value = response;
    pageTitle.value = response.activity_title || pageTitle.value;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load progress detail';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

onLoad((query) => {
  startLiveClock();
  void hydrateStudentIdentity();

  const parsedActivityId = parseActivityId(query?.activityId);
  activityId.value = parsedActivityId;

  if (query?.title && typeof query.title === 'string') {
    pageTitle.value = decodeURIComponent(query.title);
  }

  void loadProgress();
});

onPullDownRefresh(() => {
  void loadProgress(true);
});

onUnload(() => {
  stopLiveClock();
});
</script>

<template>
  <view class="progress-detail-page">
    <view class="hero-card">
      <view class="hero-head">
        <text class="hero-title">{{ pageTitle }}</text>
        <up-tag text="Quest Mode" type="primary" plain size="mini" />
      </view>
      <text class="hero-subtitle">Quest timeline for sessions and attendance windows</text>

      <view class="progress-row">
        <text class="progress-text">Quest Completion</text>
        <text class="progress-text">{{ completionPercentage }}%</text>
      </view>
      <up-line-progress :percentage="completionPercentage" activeColor="#22d3ee" inactiveColor="rgba(255,255,255,0.22)" :showText="false" height="16" />

      <view class="hero-stats">
        <view class="hero-stat">
          <text class="hero-stat-label">Sessions</text>
          <text class="hero-stat-value">{{ progress?.completed_sessions ?? 0 }}/{{ progress?.total_sessions ?? 0 }}</text>
        </view>
        <view class="hero-stat">
          <text class="hero-stat-label">Windows</text>
          <text class="hero-stat-value">{{ attendedWindows }}/{{ totalWindows }}</text>
        </view>
        <view class="hero-stat">
          <text class="hero-stat-label">Rate</text>
          <text class="hero-stat-value">{{ windowCompletionPercentage }}%</text>
        </view>
      </view>
    </view>

    <view class="verification-clock" v-if="hasData">
      <view class="verification-clock-head">
        <text class="verification-clock-title">Live Verification Clock</text>
        <up-tag text="Live" type="error" size="mini" />
      </view>

      <view class="identity-row">
        <view class="identity-item">
          <text class="identity-label">Student Name</text>
          <text class="identity-value">{{ studentDisplayName }}</text>
        </view>
        <view class="identity-item">
          <text class="identity-label">Student ID</text>
          <text class="identity-value">{{ studentDisplayId }}</text>
        </view>
        <view class="identity-item identity-item--full">
          <text class="identity-label">Department</text>
          <text class="identity-value">{{ studentDepartment }}</text>
        </view>
      </view>

      <text class="verification-clock-time">{{ liveClockLabel }}</text>
    </view>

    <up-skeleton v-if="isLoading && !hasData" rows="6" title :loading="true" />

    <view v-else-if="hasError && !hasData" class="state-card">
      <text class="state-title">Could not load detail</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadProgress">Retry</up-button>
    </view>

    <view v-else-if="hasData" class="content-wrap">
      <view v-if="activeLiveSession" class="active-target-card">
        <view class="active-target-head">
          <text class="active-target-title">Active Target</text>
          <up-tag text="Live" type="warning" size="mini" />
        </view>
        <text class="active-target-session">{{ formatSessionName(activeLiveSession) }}</text>
        <view class="live-box">
          <text class="live-label">Window closes in</text>
          <up-count-down :time="liveCountdownMs(activeLiveSession)" format="HH:mm:ss" />
        </view>
        <view class="active-window-list">
          <view
            v-for="window in activeLiveWindows"
            :key="`active-${activeLiveSession.session_id}-${window.window_id}`"
            class="active-window-item"
          >
            <text class="active-window-label">{{ formatWindowLabel(window) }}</text>
            <up-tag text="Open Now" type="warning" size="mini" />
          </view>
        </view>
      </view>

      <view class="journey-wrap">
        <text class="section-title">Session Journey</text>
        <view class="journey-list">
          <view
            v-for="session in sessions"
            :key="session.session_id"
            class="session-card"
            :class="sessionCardClass(session)"
          >
            <view class="session-card-head">
              <view class="session-card-title-group">
                <text class="session-card-title">{{ formatSessionName(session) }}</text>
                <text class="session-inline-meta">{{ session.attended_windows }}/{{ session.total_windows }} windows cleared</text>
              </view>
              <up-tag :text="sessionStateLabel(session)" :type="sessionStateTagType(session)" size="mini" plain />
            </view>

            <view v-if="hasLiveWindows(session)" class="live-box">
              <text class="live-label">Live attendance window ends in</text>
              <up-count-down :time="liveCountdownMs(session)" format="HH:mm:ss" />
            </view>

            <view class="window-chip-list">
              <view
                v-for="window in session.windows"
                :key="`${session.session_id}-${window.window_id}`"
                class="window-chip"
              >
                <text class="window-label">{{ formatWindowLabel(window) }}</text>
                <up-tag :text="windowStatusText(session, window)" :type="windowStatus(session, window)" size="mini" />
              </view>
            </view>
          </view>
        </view>
      </view>

      <view v-if="hasError" class="state-card">
        <text class="state-title">Refresh issue</text>
        <text class="state-message">{{ errorMessage }}</text>
        <up-button type="primary" size="small" @click="loadProgress">Try Again</up-button>
      </view>
    </view>

    <up-empty v-else mode="list" text="No progress detail available" />
  </view>
</template>

<style scoped>
.progress-detail-page {
  min-height: 100vh;
  padding: 22rpx;
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  background:
    radial-gradient(circle at 12% 8%, rgba(34, 211, 238, 0.22), transparent 35%),
    radial-gradient(circle at 85% 2%, rgba(45, 212, 191, 0.19), transparent 30%),
    #f1f7ff;
}

.hero-card {
  border-radius: 24rpx;
  padding: 24rpx;
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  background: linear-gradient(135deg, #0f172a 0%, #0f766e 58%, #0e7490 100%);
  box-shadow: 0 14rpx 30rpx rgba(15, 23, 42, 0.24);
}

.hero-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12rpx;
}

.hero-title {
  color: #f8fafc;
  font-size: 34rpx;
  font-weight: 700;
}

.hero-subtitle {
  color: rgba(226, 232, 240, 0.86);
  font-size: 23rpx;
}

.progress-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.progress-text {
  color: #ccfbf1;
  font-size: 22rpx;
  font-weight: 600;
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10rpx;
}

.hero-stat {
  border-radius: 16rpx;
  background: rgba(255, 255, 255, 0.1);
  padding: 12rpx;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.hero-stat-label {
  color: rgba(226, 232, 240, 0.8);
  font-size: 20rpx;
}

.hero-stat-value {
  color: #ecfeff;
  font-size: 27rpx;
  font-weight: 700;
}

.content-wrap {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.verification-clock {
  border-radius: 16rpx;
  padding: 18rpx 18rpx;
  border: 2rpx solid #ef4444;
  background: linear-gradient(180deg, #ffe4e6 0%, #fff1f2 45%, #ffffff 100%);
  box-shadow:
    0 0 0 3rpx rgba(239, 68, 68, 0.14),
    0 12rpx 28rpx rgba(127, 29, 29, 0.18);
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.verification-clock-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10rpx;
}

.verification-clock-title {
  font-size: 20rpx;
  font-weight: 700;
  color: #b91c1c;
  text-transform: uppercase;
  letter-spacing: 1rpx;
}

.verification-clock-time {
  font-size: 44rpx;
  font-weight: 800;
  color: #7f1d1d;
  font-variant-numeric: tabular-nums;
  letter-spacing: 1rpx;
  text-align: center;
  padding: 10rpx 12rpx;
  border-radius: 12rpx;
  border: 1rpx solid #fecaca;
  background: rgba(255, 255, 255, 0.82);
}

.identity-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8rpx;
}

.identity-item {
  border-radius: 12rpx;
  border: 1rpx solid #fecdd3;
  background: rgba(255, 255, 255, 0.8);
  padding: 8rpx 10rpx;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.identity-label {
  font-size: 18rpx;
  color: #9f1239;
  text-transform: uppercase;
}

.identity-value {
  font-size: 22rpx;
  color: #111827;
  font-weight: 700;
}

.identity-item--full {
  grid-column: 1 / -1;
}

.section-title {
  font-size: 26rpx;
  font-weight: 700;
  color: #0f172a;
  margin-bottom: 10rpx;
}

.active-target-card,
.journey-wrap {
  background: #ffffff;
  border-radius: 20rpx;
  padding: 18rpx;
  box-shadow: 0 10rpx 22rpx rgba(15, 23, 42, 0.08);
}

.active-target-card {
  border: 2rpx solid #fdba74;
  background: linear-gradient(180deg, #fffbeb 0%, #fff7ed 100%);
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.active-target-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10rpx;
}

.active-target-title {
  font-size: 26rpx;
  font-weight: 700;
  color: #9a3412;
}

.active-target-session {
  font-size: 24rpx;
  font-weight: 600;
  color: #1e293b;
}

.active-window-list {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.active-window-item {
  border-radius: 12rpx;
  padding: 10rpx 12rpx;
  background: rgba(255, 255, 255, 0.75);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8rpx;
}

.active-window-label {
  font-size: 22rpx;
  color: #7c2d12;
  font-weight: 600;
}

.journey-list {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.session-card {
  border-radius: 16rpx;
  padding: 14rpx;
  border: 2rpx solid #dbeafe;
  background: #f8fbff;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.session-card--live {
  border-color: #f59e0b;
  background: linear-gradient(180deg, #fffbeb 0%, #ffffff 100%);
}

.session-card--upcoming {
  border-color: #93c5fd;
  background: #eff6ff;
}

.session-card--complete {
  border-color: #86efac;
  background: #f0fdf4;
}

.session-card--closed {
  border-color: #fecaca;
  background: #fef2f2;
}

.session-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10rpx;
}

.session-card-title-group {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.session-card-title {
  font-size: 24rpx;
  color: #0f172a;
  font-weight: 700;
}

.session-inline-meta {
  font-size: 22rpx;
  color: #64748b;
}

.live-box {
  border-radius: 14rpx;
  padding: 12rpx;
  background: #fff7ed;
  border: 1rpx solid #fdba74;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10rpx;
}

.live-label {
  font-size: 22rpx;
  color: #9a3412;
  font-weight: 600;
}

.window-chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
}

.window-chip {
  border-radius: 12rpx;
  padding: 10rpx 12rpx;
  background: #ffffff;
  border: 1rpx solid #e2e8f0;
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.window-label {
  font-size: 22rpx;
  color: #1e293b;
}

.state-card {
  background: #fff;
  border-radius: 18rpx;
  padding: 24rpx;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.07);
}

.state-title {
  font-size: 30rpx;
  font-weight: 600;
  color: #1e293b;
}

.state-message {
  font-size: 24rpx;
  color: #64748b;
}

@media (max-width: 420px) {
  .hero-stats {
    grid-template-columns: repeat(1, minmax(0, 1fr));
  }

  .session-card-head {
    flex-direction: column;
    align-items: flex-start;
  }

  .live-box {
    flex-direction: column;
    align-items: flex-start;
  }

  .identity-row {
    grid-template-columns: repeat(1, minmax(0, 1fr));
  }
}
</style>
