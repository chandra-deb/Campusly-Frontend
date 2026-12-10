<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh, onUnload } from '@dcloudio/uni-app';
import { getActivityAttendanceProgress, getMyCompetitionResult } from '@/app/data/api/activities.api';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import type {
  AttendanceProgressResponse,
  AttendanceSessionProgress,
  AttendanceWindowDetail,
  CompetitionResult,
} from '@/app/data/models/activity.models';

const activityId = ref<number | null>(null);
const pageTitle = ref('Activity Progress');
const isLoading = ref(false);
const errorMessage = ref('');
const progress = ref<AttendanceProgressResponse | null>(null);
const competitionResult = ref<CompetitionResult | null>(null);
const isCompetitionLoading = ref(false);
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

const liveClockMs = ref(Date.now());
let liveClockTimer: ReturnType<typeof setInterval> | null = null;
const liveClockMain = computed(() => {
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

async function hydrateStudentIdentity(): Promise<void> {
  if (!authStore.isAuthenticated.value) return;
  if (authStore.user.value || authStore.isHydratingSession.value) return;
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

function sessionTimeRange(session: AttendanceSessionProgress): string {
  if (!session.start_time) return '';
  const start = Date.parse(session.start_time);
  if (Number.isNaN(start)) return '';
  const startDate = new Date(start);
  const hh1 = String(startDate.getHours()).padStart(2, '0');
  const mi1 = String(startDate.getMinutes()).padStart(2, '0');
  if (!session.end_time) return `${hh1}:${mi1}`;
  const end = Date.parse(session.end_time);
  if (Number.isNaN(end)) return `${hh1}:${mi1}`;
  const endDate = new Date(end);
  const hh2 = String(endDate.getHours()).padStart(2, '0');
  const mi2 = String(endDate.getMinutes()).padStart(2, '0');
  return `${hh1}:${mi1} - ${hh2}:${mi2}`;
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

type SessionAttendanceState = 'attended' | 'partial' | 'live' | 'missed' | 'upcoming';

function sessionAttendanceState(session: AttendanceSessionProgress): SessionAttendanceState {
  if (session.is_complete) {
    return session.attended_windows === session.total_windows ? 'attended' : 'partial';
  }
  const phase = sessionPhase(session);
  if (phase === 'live') return 'live';
  if (session.attended_windows > 0) return 'partial';
  if (phase === 'upcoming') return 'upcoming';
  return 'missed';
}

function shouldShowWindows(session: AttendanceSessionProgress): boolean {
  const state = sessionAttendanceState(session);
  return state === 'partial' || state === 'live';
}

function attendanceLabel(session: AttendanceSessionProgress): string {
  const labels: Record<SessionAttendanceState, string> = {
    attended: 'Attended',
    partial: 'Partial',
    live: 'Active Now',
    missed: 'Missed',
    upcoming: 'Upcoming',
  };
  return labels[sessionAttendanceState(session)];
}

function attendanceTagType(session: AttendanceSessionProgress): 'success' | 'warning' | 'error' | 'primary' | 'info' {
  const types: Record<SessionAttendanceState, 'success' | 'warning' | 'error' | 'primary' | 'info'> = {
    attended: 'success',
    partial: 'warning',
    live: 'error',
    missed: 'error',
    upcoming: 'info',
  };
  return types[sessionAttendanceState(session)];
}

function windowClearedAtText(window: AttendanceWindowDetail): string {
  if (!window.attended || !window.scanned_at) {
    return '';
  }

  const timestamp = Date.parse(window.scanned_at);
  if (Number.isNaN(timestamp)) {
    return '';
  }

  const date = new Date(timestamp);
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mi}`;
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

async function fetchCompetitionResult() {
  if (!activityId.value) return;
  isCompetitionLoading.value = true;
  try {
    const result = await getMyCompetitionResult(activityId.value);
    competitionResult.value = result;
  } catch {
    competitionResult.value = null;
  } finally {
    isCompetitionLoading.value = false;
  }
}

function goHome() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST),
  });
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

    if (response.is_competition) {
      await fetchCompetitionResult();
    }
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
    <SessionRetryBanner />
    <view class="hero-card">
      <view class="hero-head">
        <text class="hero-title">{{ pageTitle }}</text>
        <view class="hero-actions">
          <view class="home-btn" @click="goHome">
            <up-icon name="home" color="#ffffff" size="18"></up-icon>
            <text>Progress</text>
          </view>
        </view>
      </view>
      <text class="hero-subtitle">Quest timeline for sessions and attendance windows</text>
      <view class="progress-row">
        <text class="progress-text">Quest Completion</text>
        <text class="progress-text">{{ completionPercentage }}%</text>
      </view>
      <up-line-progress :percentage="completionPercentage" activeColor="#FFD700" inactiveColor="rgba(255,255,255,0.22)" :showText="false" height="16" />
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
      <view class="clock-dot" />
      <view class="clock-body">
        <view class="clock-header">
          <text class="clock-title">LIVE VERIFICATION</text>
        </view>
        <view class="clock-time">
          <text class="clock-time-main">{{ liveClockMain }}</text>
        </view>
      </view>
      <view class="clock-student">
        <text class="clock-student-label">Student</text>
        <text class="clock-student-value">{{ studentDisplayName }}</text>
        <text class="clock-student-label">ID</text>
        <text class="clock-student-value">{{ studentDisplayId }}</text>
      </view>
    </view>

    <view v-if="progress?.is_competition" class="competition-card">
      <view class="competition-row">
        <text class="competition-label">Platform</text>
        <up-tag v-if="progress?.required_platform" :text="progress.required_platform" type="warning" plain size="mini" />
        <text v-else class="competition-value">—</text>
      </view>
      <view class="competition-divider" />
      <view class="competition-row">
        <text class="competition-label">Ranking</text>
        <text v-if="isCompetitionLoading" class="competition-loading-text">Loading...</text>
        <text v-else-if="competitionResult" class="competition-value competition-rank">#{{ competitionResult.rank }}</text>
        <text v-else class="competition-value competition-na">N/A</text>
      </view>
      <view class="competition-divider" />
      <view class="competition-row">
        <text class="competition-label">Score</text>
        <text v-if="isCompetitionLoading" class="competition-loading-text">Loading...</text>
        <text v-else-if="competitionResult" class="competition-value competition-score">{{ Number.isInteger(competitionResult.score) ? competitionResult.score : competitionResult.score.toFixed(1) }}</text>
        <text v-else class="competition-value competition-na">N/A</text>
      </view>
    </view>

    <up-skeleton v-if="isLoading && !hasData" rows="6" title :loading="true" />

    <view v-else-if="hasError && !hasData" class="state-card">
      <text class="state-title">Could not load detail</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadProgress">Retry</up-button>
    </view>

    <view v-else-if="hasData" class="content-wrap">
      <view class="journey-wrap">
        <view class="journey-header">
          <text class="journey-icon">🏆</text>
          <text class="section-title">Session Journey</text>
        </view>
        <view class="journey-list">
          <view
            v-for="session in sessions"
            :key="session.session_id"
            class="session-card"
            :class="`session-card--${sessionAttendanceState(session)}`"
          >
            <view class="session-card-main">
              <view class="session-icon" :class="`session-icon--${sessionAttendanceState(session)}`">
                <text class="session-icon-text">
                  {{ sessionAttendanceState(session) === 'attended' ? '✓' : sessionAttendanceState(session) === 'partial' ? '⚠' : sessionAttendanceState(session) === 'live' ? '⚔️' : sessionAttendanceState(session) === 'missed' ? '✗' : '?' }}
                </text>
              </view>
              <view class="session-info">
                <view class="session-info-top">
                  <text class="session-name">{{ formatSessionName(session) }}</text>
                  <up-tag
                    :text="attendanceLabel(session)"
                    :type="attendanceTagType(session)"
                    size="mini"
                  />
                </view>
                <text class="session-meta">{{ session.attended_windows }}/{{ session.total_windows }} windows · {{ sessionTimeRange(session) }}</text>
              </view>
            </view>
            <view v-if="shouldShowWindows(session)" class="window-chip-list">
              <view
                v-for="window in session.windows"
                :key="`${session.session_id}-${window.window_id}`"
                class="window-chip"
                :class="window.attended ? 'window-chip--attended' : sessionAttendanceState(session) === 'live' ? 'window-chip--pending' : 'window-chip--missed'"
              >
                <text>W{{ window.window_number }}: {{ window.attended ? (windowClearedAtText(window) || '✓') : sessionAttendanceState(session) === 'live' ? 'Pending' : 'Missed' }}</text>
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

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.progress-detail-page {
  min-height: 100vh;
  padding: calc(#{$spacing-md} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $spacing-md calc(#{$spacing-lg} + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $background;
  box-sizing: border-box;
}

.hero-card {
  border-radius: $radius-lg;
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $primary-gradient;
  box-shadow: $shadow-interactive;
}

.hero-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: $spacing-xs;
}

.hero-actions {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.home-btn {
  display: flex;
  align-items: center;
  gap: 8rpx;
  background: rgba(255, 255, 255, 0.15);
  border: 1px solid rgba(255, 255, 255, 0.3);
  padding: 8rpx 16rpx;
  border-radius: 30rpx;
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  color: $text-on-primary;
}

.hero-title {
  color: $text-on-primary;
  font-size: 34rpx;
  font-weight: 700;
}

.hero-subtitle {
  color: rgba(255, 255, 255, 0.8);
  font-size: 23rpx;
}

.progress-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.progress-text {
  color: rgba(255, 255, 255, 0.9);
  font-size: 22rpx;
  font-weight: 600;
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $spacing-xs;
}

.hero-stat {
  border-radius: $radius;
  background: rgba(255, 255, 255, 0.12);
  padding: $spacing-xs;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.hero-stat-label {
  color: rgba(255, 255, 255, 0.7);
  font-size: 20rpx;
}

.hero-stat-value {
  color: $text-on-primary;
  font-size: 27rpx;
  font-weight: 700;
}

.verification-clock {
  border-radius: $radius;
  padding: $spacing-sm $spacing-md;
  border: 2px solid $error;
  background: $surface;
  box-shadow: 0 0 0 3rpx rgba($error, 0.14), $shadow-elevated;
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.clock-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: $error;
  flex-shrink: 0;
  animation: pulse-dot 2s ease-in-out infinite;
}

@keyframes pulse-dot {
  0%, 100% { box-shadow: 0 0 0 0 rgba($error, 0.5); }
  50% { box-shadow: 0 0 0 8px rgba($error, 0); }
}

.clock-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.clock-header {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
}

.clock-title {
  font-size: 20rpx;
  font-weight: 700;
  color: $error;
  text-transform: uppercase;
  letter-spacing: 1rpx;
}

.clock-time {
  display: flex;
  align-items: baseline;
  gap: 4rpx;
}

.clock-time-main {
  font-size: 20px;
  font-weight: 800;
  color: $text-primary;
  font-variant-numeric: tabular-nums;
  letter-spacing: 1rpx;
}

.clock-student {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2rpx;
}

.clock-student-label {
  font-size: 20rpx;
  color: $text-secondary;
}

.clock-student-value {
  font-size: 30rpx;
  font-weight: 700;
  color: $text-primary;
}

.content-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.journey-wrap {
  background: $surface;
  border-radius: $radius-lg;
  padding: $spacing-lg;
  box-shadow: $shadow-ambient;
}

.journey-header {
  display: flex;
  align-items: center;
  gap: $spacing-xs;
  margin-bottom: $spacing-lg;
}

.journey-icon {
  font-size: 28rpx;
}

.section-title {
  font-size: 26rpx;
  font-weight: 700;
  color: $text-primary;
}

.journey-list {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.session-card {
  border-radius: $radius;
  padding: $spacing-sm;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.session-card--attended {
  background: #f0fdf4;
  border-left: 4px solid $success;
}

.session-card--partial {
  background: #fff8f0;
  border-left: 4px solid $warning;
}

.session-card--live {
  background: #fff5f5;
  border-left: 4px solid $primary;
  box-shadow: 0 0 0 1rpx rgba($primary, 0.1);
}

.session-card--missed {
  background: #fef2f2;
  border-left: 4px solid $error;
}

.session-card--upcoming {
  background: #fafafa;
  border-left: 4px solid $divider;
}

.session-card-main {
  display: flex;
  align-items: center;
  gap: $spacing-sm;
}

.session-icon {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.session-icon-text {
  font-size: 16px;
}

.session-icon--attended {
  background: $success;
  color: white;
}

.session-icon--partial {
  background: $warning;
  color: white;
}

.session-icon--live {
  background: $primary-gradient;
  color: white;
  box-shadow: 0 0 12rpx rgba($primary, 0.3);
}

.session-icon--missed {
  background: $error;
  color: white;
}

.session-icon--upcoming {
  background: $divider;
  color: white;
}

.session-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.session-info-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-xs;
}

.session-name {
  font-size: 24rpx;
  font-weight: 700;
  color: $text-primary;
}

.session-meta {
  font-size: 20rpx;
  color: $text-secondary;
}

.window-chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6rpx;
  margin-left: 44px;
}

.window-chip {
  border-radius: $radius;
  padding: 4rpx 10rpx;
  font-size: 18rpx;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 4rpx;
}

.window-chip--attended {
  background: $success;
  color: white;
}

.window-chip--missed {
  background: $error;
  color: white;
}

.window-chip--pending {
  background: $primary;
  color: white;
}

.state-card {
  background: $surface;
  border-radius: $radius-lg;
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  box-shadow: $shadow-ambient;
}

.state-title {
  font-size: 30rpx;
  font-weight: 600;
  color: $text-primary;
}

.state-message {
  font-size: 24rpx;
  color: $text-secondary;
}

.competition-card {
  background: $surface;
  border-radius: $radius-lg;
  padding: $spacing-md;
  box-shadow: $shadow-ambient;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  border: 1px solid #fde68a;
  background: linear-gradient(135deg, #fffbeb 0%, $surface 100%);
}

.competition-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: $spacing-xs 0;
}

.competition-label {
  font-size: 22rpx;
  font-weight: 600;
  color: $text-secondary;
}

.competition-value {
  font-size: 24rpx;
  font-weight: 700;
  color: $text-primary;
}

.competition-rank {
  color: #d97706;
}

.competition-score {
  color: $text-primary;
}

.competition-na {
  color: $text-secondary;
  font-weight: 400;
}

.competition-loading-text {
  font-size: 22rpx;
  color: $text-secondary;
  font-weight: 400;
}

.competition-divider {
  height: 1px;
  background: $divider;
}

</style>
