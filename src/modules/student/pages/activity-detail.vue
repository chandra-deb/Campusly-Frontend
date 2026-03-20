<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { getActivityDetailForStudent } from '@/app/data/api/activities.api';
import type {
  ActivityDetailWithStatus,
  ActivitySession,
  ActivityRegistrationState,
  UserRegistrationState,
} from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';

const authStore = useAuthStore();
const ACTIVITY_DETAIL_PATH = '/modules/student/pages/activity-detail';

const activityId = ref<number | null>(null);
const inviteToken = ref('');
const isLoading = ref(true);
const errorMessage = ref('');
const detail = ref<ActivityDetailWithStatus | null>(null);

const hasInviteToken = computed(() => Boolean(inviteToken.value));

const registrationStatus = computed(() => detail.value?.registration_status ?? null);

const isRegistrationOpen = computed(() =>
  registrationStatus.value?.activity_state === 'REGISTRATION_OPEN',
);

const isRegistered = computed(() => registrationStatus.value?.user_state === 'REGISTERED');

const isCompleted = computed(() =>
  registrationStatus.value?.user_state === 'REGISTERED' &&
  registrationStatus.value?.activity_state === 'ACTIVITY_ENDED',
);

const nextSession = computed(() => {
  const sessions = detail.value?.sessions ?? [];
  const now = Date.now();

  const future = sessions
    .filter((session) => Date.parse(session.end_time) > now)
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));

  return future[0] ?? null;
});

const sortedSessions = computed(() => {
  const sessions = detail.value?.sessions ?? [];
  return [...sessions].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
});

const statusCard = computed(() => {
  const status = registrationStatus.value;

  if (!status) {
    return {
      title: 'Status unavailable',
      message: 'Please refresh to retry.',
      tone: 'neutral',
    };
  }

  const userState: UserRegistrationState = status.user_state;
  const activityState: ActivityRegistrationState = status.activity_state;

  if (userState === 'REGISTERED' && activityState === 'ACTIVITY_ENDED') {
    return {
      title: 'Completed',
      message: 'You participated in this activity.',
      tone: 'success',
    };
  }

  if (userState === 'REGISTERED') {
    if (status.is_priority_activity && status.final_position_at && activityState !== 'ACTIVITY_ENDED') {
      return {
        title: 'Registered • Pending',
        message: `Final position at ${formatDateTime(status.final_position_at)}`,
        tone: 'warning',
      };
    }

    return {
      title: 'Registered',
      message: 'You have a confirmed registration.',
      tone: 'success',
    };
  }

  if (userState === 'WAITLISTED') {
    return {
      title: 'Waitlisted',
      message: status.waitlist_position
        ? `You are #${status.waitlist_position} on the waitlist.`
        : 'You are on the waitlist.',
      tone: 'warning',
    };
  }

  if (userState === 'PREVIOUSLY_WITHDRAWN') {
    return {
      title: 'Previously Withdrawn',
      message: 'You withdrew from this activity and cannot re-register.',
      tone: 'neutral',
    };
  }

  if (userState === 'PREVIOUSLY_LEFT_WAITLIST') {
    return {
      title: 'Previously Left Waitlist',
      message: 'You left the waitlist for this activity and cannot re-register.',
      tone: 'neutral',
    };
  }

  switch (activityState) {
    case 'REGISTRATION_OPEN':
      return {
        title: 'Registration Open',
        message: 'Review details below before registration.',
        tone: 'info',
      };
    case 'CAPACITY_FULL':
      return {
        title: 'Capacity Full',
        message: 'Activity is full. Waitlist may still be available.',
        tone: 'warning',
      };
    case 'WAITLIST_FULL':
      return {
        title: 'Activity & Waitlist Full',
        message: 'No more spots are currently available.',
        tone: 'danger',
      };
    case 'REGISTRATION_CLOSED':
      return {
        title: 'Registration Closed',
        message: 'The registration period has ended.',
        tone: 'neutral',
      };
    case 'ACTIVITY_ENDED':
      return {
        title: 'Activity Ended',
        message: 'This activity has already taken place.',
        tone: 'neutral',
      };
    default:
      return {
        title: 'Not Available',
        message: 'This activity is not currently available.',
        tone: 'neutral',
      };
  }
});

function parseActivityId(query: Record<string, unknown>): number | null {
  const raw = typeof query.id === 'string'
    ? query.id
    : typeof query.activityId === 'string'
      ? query.activityId
      : '';

  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

async function loadActivityDetail(targetId: number) {
  isLoading.value = true;
  errorMessage.value = '';

  try {
    detail.value = await getActivityDetailForStudent(targetId);
  } catch (error) {
    detail.value = null;
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load activity detail';
  } finally {
    isLoading.value = false;
  }
}

function refreshPage() {
  if (!activityId.value) {
    return;
  }

  void loadActivityDetail(activityId.value);
}

function openProgress() {
  if (!detail.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_PROGRESS_DETAIL)}?activityId=${detail.value.id}&title=${encodeURIComponent(detail.value.title)}`,
  });
}

function openParticipants() {
  uni.showToast({
    title: 'Participants page next',
    icon: 'none',
  });
}

function copyShareLink() {
  if (!detail.value) {
    return;
  }

  const route = `${ACTIVITY_DETAIL_PATH}?id=${detail.value.id}${
    inviteToken.value ? `&invite=${encodeURIComponent(inviteToken.value)}` : ''
  }`;

  uni.setClipboardData({
    data: route,
    success: () => {
      uni.showToast({
        title: 'Link copied',
        icon: 'none',
      });
    },
  });
}

function formatDateTime(value?: string | null): string {
  if (!value) {
    return 'TBD';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'TBD';
  }

  return date.toLocaleString();
}

function formatSessionStatus(session: ActivitySession): string {
  const now = Date.now();
  const start = Date.parse(session.start_time);
  const end = Date.parse(session.end_time);

  if (!Number.isNaN(end) && now > end) {
    return 'COMPLETED';
  }

  if (!Number.isNaN(start) && !Number.isNaN(end) && now >= start && now <= end) {
    return 'IN_PROGRESS';
  }

  return session.status;
}

function statusType(status: string): 'primary' | 'success' | 'warning' | 'error' | 'info' {
  switch (status) {
    case 'COMPLETED':
      return 'success';
    case 'IN_PROGRESS':
      return 'warning';
    case 'CANCELLED':
      return 'error';
    case 'SCHEDULED':
      return 'primary';
    default:
      return 'info';
  }
}

function formatTypeLabel(type: string): string {
  return type.replaceAll('_', ' ').toUpperCase();
}

function formatStatusLabel(status: string): string {
  return status.replaceAll('_', ' ').toUpperCase();
}

function formatDateShort(value?: string | null): string {
  if (!value) {
    return 'Completed';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Completed';
  }

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTimeOnly(value?: string | null): string {
  if (!value) {
    return 'TBD';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'TBD';
  }

  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function statusIcon(tone: string): string {
  switch (tone) {
    case 'success': return 'checkmark';
    case 'warning': return 'info';
    case 'danger': return 'close';
    case 'info': return 'info-circle';
    default: return 'more-circle';
  }
}

function statusColor(tone: string): string {
  switch (tone) {
    case 'success': return '#166534';
    case 'warning': return '#c2410c';
    case 'danger': return '#b91c1c';
    case 'info': return '#1d4ed8';
    default: return '#334155';
  }
}

onLoad((query = {}) => {
  authStore.hydrateSession();
    const safeQuery = (query ?? {}) as Record<string, unknown>;

  if (!authStore.isAuthenticated.value) {
    const currentRoute = `${ACTIVITY_DETAIL_PATH}?${new URLSearchParams(
        safeQuery as Record<string, string>,
    ).toString()}`;

    uni.redirectTo({
      url: `${toPageUrl(APP_ROUTES.AUTH_LOGIN)}?returnUrl=${encodeURIComponent(currentRoute)}`,
    });
    return;
  }

    const parsedId = parseActivityId(safeQuery);
    const parsedInvite = typeof safeQuery.invite === 'string' ? safeQuery.invite : '';

  inviteToken.value = parsedInvite;
  activityId.value = parsedId;

  if (!parsedId) {
    isLoading.value = false;
    errorMessage.value = 'Missing activity id';
    return;
  }

  void loadActivityDetail(parsedId);
});
</script>

<template>
  <view class="detail-page">
    <up-loading-page :loading="isLoading" loading-text="Loading activity" />

    <view v-if="!isLoading && detail" class="content-wrap">
      <view class="hero-card">
        <view class="hero-watermark">EVENT</view>
        <view class="hero-row">
          <view class="hero-badges">
            <view class="hero-badge">{{ formatTypeLabel(detail.type) }}</view>
            <view v-if="detail.status !== 'PUBLISHED'" class="hero-badge hero-badge-status">{{ formatStatusLabel(detail.status) }}</view>
          </view>
          <view class="share-btn" @click="copyShareLink">
            <up-icon name="share" color="#ffffff" size="18"></up-icon>
            <text>Share</text>
          </view>
        </view>
        <text class="hero-title">{{ detail.title }}</text>
      </view>

      <view v-if="hasInviteToken" class="invite-banner">
        <view class="invite-icon">
          <up-icon name="star-fill" size="20" color="#ffffff"></up-icon>
        </view>
        <view class="invite-copy">
          <text class="invite-title">Member Invite</text>
          <text class="invite-text">You are entering with priority placement context.</text>
        </view>
      </view>

      <view class="section-card">
        <view class="section-head">
          <text class="section-title">Quick Facts</text>
        </view>

        <view class="facts-grid">
          <view class="fact-item">
            <view class="fact-icon">
              <up-icon name="calendar" size="20" color="#1d4ed8"></up-icon>
            </view>
            <view class="fact-copy">
              <text class="fact-label">{{ nextSession ? 'Next Session' : 'Date' }}</text>
              <text class="fact-value">{{ formatDateShort(nextSession?.start_time) }}</text>
            </view>
          </view>

          <view class="fact-item">
            <view class="fact-icon">
              <up-icon name="clock" size="20" color="#1d4ed8"></up-icon>
            </view>
            <view class="fact-copy">
              <text class="fact-label">{{ nextSession ? 'Time' : 'Status' }}</text>
              <text class="fact-value">{{ nextSession ? `${formatTimeOnly(nextSession.start_time)} - ${formatTimeOnly(nextSession.end_time)}` : 'Ended' }}</text>
            </view>
          </view>

          <view class="fact-item">
            <view class="fact-icon">
              <up-icon name="account" size="20" color="#1d4ed8"></up-icon>
            </view>
            <view class="fact-copy">
              <text class="fact-label">Capacity</text>
              <text class="fact-value">{{ detail.max_participants ? `Max ${detail.max_participants}` : 'Unlimited' }}</text>
              <text class="fact-sub">{{ detail.has_waitlist ? `Waitlist ${detail.waitlist_max ?? 'Open'}` : 'No waitlist' }}</text>
            </view>
          </view>
        </view>
      </view>

      <view v-if="detail.is_priority_activity" class="section-card priority-card">
        <view class="section-head">
          <text class="section-title">Priority Registration</text>
        </view>
        <view class="priority-wrap">
          <view class="tag-row">
            <up-tag
              v-for="dept in detail.priority_departments || []"
              :key="dept"
              :text="dept"
              type="warning"
              plain
              size="mini"
            />
          </view>
          <text class="muted-text">
            {{ detail.registration_status.is_student_priority ? 'You are in a priority department.' : 'You are not in a priority department.' }}
          </text>
          <text v-if="detail.registration_status.final_position_at" class="muted-text">
            Final position at {{ formatDateTime(detail.registration_status.final_position_at) }}
          </text>
        </view>
      </view>

      <view class="section-card">
        <view class="section-head">
          <text class="section-title">Registration Status</text>
        </view>
        <view class="status-row" :class="`tone-${statusCard.tone}`">
          <view class="status-icon">
            <up-icon :name="statusIcon(statusCard.tone)" size="22" :color="statusColor(statusCard.tone)"></up-icon>
          </view>
          <view class="status-copy">
            <text class="status-title">{{ statusCard.title }}</text>
            <text class="status-message">{{ statusCard.message }}</text>
          </view>
        </view>
      </view>

      <view v-if="detail.stamp_rules.length" class="section-card rewards-card">
        <view class="section-head">
          <text class="section-title">Rewards & Stamps</text>
        </view>
        <view class="stamp-list">
          <view v-for="rule in detail.stamp_rules" :key="rule.id" class="stamp-item">
            <view class="stamp-bullet">
              <up-icon name="checkmark" size="14" color="#c2410c"></up-icon>
            </view>
            <view class="stamp-copy">
              <text class="stamp-name">{{ rule.name }}</text>
              <text v-if="rule.description" class="stamp-desc">{{ rule.description }}</text>
            </view>
          </view>
        </view>
      </view>

      <view v-if="detail.description" class="section-card">
        <view class="section-head">
          <text class="section-title">About this Activity</text>
        </view>
        <text class="body-text">{{ detail.description }}</text>
      </view>

      <view v-if="!isRegistrationOpen" class="section-card action-card" @click="openParticipants">
        <view class="action-copy">
          <text class="action-title">Who’s Joining</text>
          <text class="action-sub">View participant list</text>
        </view>
        <up-icon name="arrow-right" size="20" color="#94a3b8"></up-icon>
      </view>

      <view v-if="!isRegistrationOpen && (isRegistered || isCompleted)" class="section-card progress-card" @click="openProgress">
        <view class="action-copy">
          <text class="action-title">My Progress</text>
          <text class="action-sub">View attendance and stamp status</text>
        </view>
        <up-icon name="arrow-right" size="20" color="#94a3b8"></up-icon>
      </view>

      <view v-if="sortedSessions.length" class="section-card">
        <view class="section-head section-head-sessions">
          <text class="section-title">Sessions</text>
          <text class="session-count">{{ sortedSessions.length }} Sessions</text>
        </view>
        <view class="timeline-list">
          <view v-for="(session, index) in sortedSessions" :key="session.id" class="timeline-item">
            <view class="timeline-rail">
              <view class="timeline-dot">{{ index + 1 }}</view>
              <view v-if="index < sortedSessions.length - 1" class="timeline-line" />
            </view>

            <view class="timeline-content">
              <view class="session-head">
                <text class="session-time">{{ formatDateShort(session.start_time) }}</text>
                <up-tag :text="formatSessionStatus(session)" :type="statusType(formatSessionStatus(session))" size="mini" plain />
              </view>
              <text class="session-sub">{{ formatTimeOnly(session.start_time) }} - {{ formatTimeOnly(session.end_time) }}</text>
              <text class="session-location">{{ session.location || 'Venue TBD' }}</text>
            </view>
          </view>
        </view>
      </view>

      <view class="cta-placeholder">
        <text>Registration action area is intentionally skipped for now.</text>
      </view>
    </view>

    <view v-if="!isLoading && !detail" class="state-wrap">
      <up-empty mode="data" :text="errorMessage || 'Activity not found'" />
      <up-button type="primary" @click="refreshPage">Retry</up-button>
    </view>
  </view>
</template>

<style scoped>
.detail-page {
  min-height: 100vh;
  background: #edf1f7;
}

.content-wrap {
  padding: 24rpx 22rpx 40rpx;
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.hero-card {
  position: relative;
  overflow: hidden;
  border-radius: 24rpx;
  padding: 28rpx;
  background: linear-gradient(138deg, #2451d6 0%, #0e1f4f 62%, #0a1431 100%);
  color: #ffffff;
  box-shadow: 0 16rpx 30rpx rgba(18, 41, 116, 0.24);
}

.hero-watermark {
  position: absolute;
  right: 12rpx;
  top: 10rpx;
  font-size: 64rpx;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.08);
  letter-spacing: 2rpx;
}

.hero-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 14rpx;
  position: relative;
  z-index: 2;
}

.hero-badges {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.hero-badge {
  padding: 6rpx 12rpx;
  border-radius: 8rpx;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.15);
  color: #ffffff;
  font-size: 19rpx;
  font-weight: 700;
  letter-spacing: 0.5rpx;
}

.hero-badge-status {
  background: rgba(249, 115, 22, 0.92);
  border-color: rgba(255, 196, 150, 0.6);
}

.share-btn {
  display: flex;
  align-items: center;
  gap: 8rpx;
  background: rgba(255, 255, 255, 0.15);
  border: 1px solid rgba(255, 255, 255, 0.3);
  padding: 8rpx 16rpx;
  border-radius: 30rpx;
  font-size: 22rpx;
  font-weight: 600;
}

.hero-title {
  position: relative;
  z-index: 2;
  font-size: 58rpx;
  font-weight: 700;
  line-height: 1.2;
  text-shadow: 0 3rpx 10rpx rgba(0, 0, 0, 0.32);
}

.invite-banner {
  display: flex;
  align-items: center;
  gap: 16rpx;
  border-radius: 18rpx;
  padding: 18rpx;
  background: linear-gradient(124deg, #ffd454 0%, #f59e0b 50%, #ea580c 100%);
  color: #ffffff;
  box-shadow: 0 12rpx 24rpx rgba(234, 88, 12, 0.2);
}

.invite-icon {
  width: 58rpx;
  height: 58rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.24);
}

.invite-copy {
  display: flex;
  flex-direction: column;
}

.invite-title {
  font-size: 30rpx;
  font-weight: 700;
}

.invite-text {
  margin-top: 6rpx;
  font-size: 24rpx;
  opacity: 0.94;
}

.section-card {
  background: #ffffff;
  border-radius: 22rpx;
  padding: 24rpx;
  box-shadow: 0 10rpx 20rpx rgba(15, 23, 42, 0.06);
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14rpx;
}

.section-title {
  font-size: 29rpx;
  font-weight: 700;
  color: #0f172a;
}

.facts-grid {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.fact-item {
  display: flex;
  align-items: flex-start;
  gap: 12rpx;
}

.fact-icon {
  width: 48rpx;
  height: 48rpx;
  border-radius: 12rpx;
  background: rgba(37, 99, 235, 0.1);
  color: #1d4ed8;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22rpx;
  font-weight: 700;
}

.fact-copy {
  flex: 1;
  min-width: 0;
}

.fact-label {
  font-size: 21rpx;
  color: #475569;
}

.fact-value {
  margin-top: 3rpx;
  font-size: 25rpx;
  color: #0f172a;
  font-weight: 600;
}

.fact-sub {
  margin-top: 2rpx;
  font-size: 22rpx;
  color: #64748b;
}

.priority-card {
  background: linear-gradient(160deg, #fff8e6 0%, #ffffff 100%);
  border: 1px solid #fde68a;
}

.priority-wrap,
.stamp-list,
.session-list {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
}

.muted-text,
.body-text,
.session-sub,
.stamp-desc {
  font-size: 24rpx;
  color: #475569;
  line-height: 1.5;
}

.status-row {
  border-radius: 14rpx;
  padding: 16rpx;
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
}

.status-icon {
  width: 50rpx;
  height: 50rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.5);
}

.status-copy {
  flex: 1;
  min-width: 0;
}

.status-title {
  font-size: 30rpx;
  font-weight: 700;
}

.status-message {
  font-size: 24rpx;
  line-height: 1.45;
}

.tone-info {
  background: #eaf2ff;
  color: #1d4ed8;
}

.tone-success {
  background: #ecfdf3;
  color: #166534;
}

.tone-warning {
  background: #fff7ed;
  color: #c2410c;
}

.tone-danger {
  background: #fef2f2;
  color: #b91c1c;
}

.tone-neutral {
  background: #f8fafc;
  color: #334155;
}

.rewards-card {
  background: linear-gradient(144deg, #fff6e8 0%, #ffffff 100%);
  border: 1px solid rgba(251, 146, 60, 0.3);
}

.stamp-item {
  border-radius: 12rpx;
  padding: 12rpx;
  background: rgba(255, 255, 255, 0.8);
  display: flex;
  align-items: flex-start;
  gap: 10rpx;
}

.stamp-bullet {
  width: 30rpx;
  height: 30rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(251, 146, 60, 0.18);
}

.stamp-copy {
  flex: 1;
  min-width: 0;
}

.stamp-name,
.session-time {
  font-size: 26rpx;
  color: #0f172a;
  font-weight: 600;
}

.section-head-sessions {
  margin-bottom: 6rpx;
}

.session-count {
  font-size: 22rpx;
  color: #64748b;
}

.timeline-list {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.timeline-item {
  display: flex;
  align-items: stretch;
  gap: 12rpx;
}

.timeline-rail {
  width: 42rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.timeline-dot {
  width: 36rpx;
  height: 36rpx;
  border-radius: 50%;
  background: rgba(37, 99, 235, 0.1);
  border: 1px solid rgba(37, 99, 235, 0.3);
  color: #1d4ed8;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 19rpx;
  font-weight: 700;
}

.timeline-line {
  width: 2rpx;
  flex: 1;
  background: #d9e2f1;
  margin: 6rpx 0;
}

.timeline-content {
  flex: 1;
  min-width: 0;
  padding: 0 0 14rpx;
}

.session-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10rpx;
  margin-bottom: 6rpx;
}

.session-location {
  font-size: 23rpx;
  color: #1d4ed8;
  text-decoration: underline;
}

.action-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.action-copy {
  display: flex;
  flex-direction: column;
}

.progress-card {
  background: linear-gradient(145deg, rgba(37, 99, 235, 0.12) 0%, #ffffff 64%);
  border: 1px solid rgba(37, 99, 235, 0.18);
}

.action-title {
  font-size: 29rpx;
  font-weight: 700;
  color: #0f172a;
}

.action-sub {
  margin-top: 3rpx;
  font-size: 23rpx;
  color: #64748b;
}

.cta-placeholder {
  text-align: center;
  padding: 30rpx 0 60rpx;
  color: #64748b;
  font-size: 22rpx;
}

.state-wrap {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 20rpx;
  padding: 28rpx;
}
</style>
