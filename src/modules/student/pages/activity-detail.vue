<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import {
  getActivityDetailForStudent,
  registerForActivity,
  withdrawFromActivity,
  leaveWaitlist,
} from '@/app/data/api/activities.api';
import type { ActivityDetailWithStatus } from '@/app/data/models/activity.models';
import { APP_ROUTES } from '@/app/routes/app-routes';
import { expandSceneQuery } from '@/app/core/utils/query-string';
import { formatDateTime } from '@/app/core/utils/formatters';

const activityId = ref<number | null>(null);
const inviteToken = ref('');
const detail = ref<ActivityDetailWithStatus | null>(null);
const isLoading = ref(false);
const isActionLoading = ref(false);
const errorMessage = ref('');

const status = computed(() => detail.value?.registration_status ?? null);
const hasPrimaryAction = computed(() => {
  if (!status.value) {
    return false;
  }

  return status.value.actions.can_register
    || status.value.actions.can_join_waitlist
    || status.value.actions.can_withdraw
    || status.value.actions.can_leave_waitlist;
});
const statusTone = computed(() => {
  if (!status.value) {
    return 'info';
  }

  if (
    status.value.actions.can_register
    || status.value.actions.can_join_waitlist
    || status.value.actions.can_withdraw
  ) {
    return 'success';
  }

  if (
    status.value.activity_state === 'REGISTRATION_CLOSED'
    || status.value.activity_state === 'WAITLIST_FULL'
    || status.value.activity_state === 'ACTIVITY_ENDED'
    || status.value.activity_state === 'NOT_AVAILABLE'
    || status.value.user_state === 'PREVIOUSLY_WITHDRAWN'
    || status.value.user_state === 'PREVIOUSLY_LEFT_WAITLIST'
  ) {
    return 'danger';
  }

  if (status.value.user_state === 'REGISTERED') {
    return 'success';
  }

  if (status.value.user_state === 'WAITLISTED' || status.value.is_pending) {
    return 'warning';
  }

  return 'info';
});
const registrationCapsuleClass = computed(() => `activity-detail__status-pill--${statusTone.value}`);
const registrationCapsuleLabel = computed(() => {
  if (!status.value) {
    return 'Registration unavailable';
  }

  if (status.value.is_pending) {
    return 'Priority pending';
  }

  if (status.value.actions.can_register) {
    return 'Registration open';
  }

  if (status.value.actions.can_join_waitlist) {
    return 'Waitlist open';
  }

  if (status.value.actions.can_withdraw) {
    return 'Registered';
  }

  if (status.value.actions.can_leave_waitlist || status.value.user_state === 'WAITLISTED') {
    return `Waitlisted${status.value.waitlist_position ? ` #${status.value.waitlist_position}` : ''}`;
  }

  if (status.value.user_state === 'PREVIOUSLY_WITHDRAWN') {
    return 'Registration withdrawn';
  }

  if (status.value.user_state === 'PREVIOUSLY_LEFT_WAITLIST') {
    return 'Waitlist left';
  }

  return status.value.activity_state.replaceAll('_', ' ').toLowerCase();
});
const ctaLabel = computed(() => {
  if (!status.value) {
    return 'Unavailable';
  }

  if (status.value.actions.can_register) {
    return inviteToken.value ? 'Register with invite' : 'Register';
  }

  if (status.value.actions.can_join_waitlist) {
    return 'Join waitlist';
  }

  if (status.value.actions.can_withdraw) {
    return 'Withdraw';
  }

  if (status.value.actions.can_leave_waitlist) {
    return 'Leave waitlist';
  }

  if (status.value.user_state === 'WAITLISTED') {
    return `Waitlisted #${status.value.waitlist_position ?? '-'}`;
  }

  if (status.value.user_state === 'REGISTERED') {
    return 'Registered';
  }

  if (status.value.user_state === 'PREVIOUSLY_WITHDRAWN') {
    return 'Withdrawn - cannot apply again';
  }

  if (status.value.user_state === 'PREVIOUSLY_LEFT_WAITLIST') {
    return 'Waitlist left';
  }

  return status.value.activity_state.replaceAll('_', ' ');
});

const bannerMessage = computed(() => {
  if (!status.value) {
    return 'Registration details are unavailable for this activity.';
  }

  if (status.value.is_pending) {
    return 'Your registration is pending priority finalization.';
  }

  if (status.value.user_state === 'WAITLISTED') {
    return `You are currently on the waitlist at position #${status.value.waitlist_position ?? '-'}.`;
  }

  if (status.value.user_state === 'REGISTERED') {
    return 'You are currently confirmed for this activity.';
  }

  if (status.value.user_state === 'PREVIOUSLY_WITHDRAWN') {
    return 'You already withdrew from this activity. Registration is closed for you, so you cannot apply again.';
  }

  if (status.value.user_state === 'PREVIOUSLY_LEFT_WAITLIST') {
    return 'You already left the waitlist for this activity.';
  }

  return `Current registration state: ${status.value.activity_state.replaceAll('_', ' ')}.`;
});

async function loadDetail(stopRefresh = false) {
  if (!activityId.value || isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    detail.value = await getActivityDetailForStudent(activityId.value);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load activity detail.';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

async function handlePrimaryAction() {
  if (!activityId.value || !status.value || isActionLoading.value) {
    return;
  }

  isActionLoading.value = true;
  errorMessage.value = '';

  try {
    if (status.value.actions.can_register || status.value.actions.can_join_waitlist) {
      await registerForActivity(activityId.value, inviteToken.value || undefined);
    } else if (status.value.actions.can_withdraw) {
      await withdrawFromActivity(activityId.value);
    } else if (status.value.actions.can_leave_waitlist) {
      await leaveWaitlist(activityId.value);
    }

    await loadDetail();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'The action could not be completed.';
  } finally {
    isActionLoading.value = false;
  }
}

onLoad((query = {}) => {
  const safeQuery = expandSceneQuery(query as Record<string, unknown>);
  const parsedId = Number(safeQuery.id ?? safeQuery.activityId ?? '');
  activityId.value = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
  inviteToken.value = safeQuery.invite ?? '';
  void loadDetail();
});

onPullDownRefresh(() => {
  void loadDetail(true);
});
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <app-topbar
        :title="detail?.title || 'Activity detail'"
        roleLabel="Student"
        navRole="student"
        :backFallback="APP_ROUTES.STUDENT_ACTIVITY_LIST"
      />

      <view class="activity-detail__hero-head">
        <view class="activity-detail__hero-copy">
          <section-label pulse :class="['activity-detail__status-pill', registrationCapsuleClass]">{{ registrationCapsuleLabel }}</section-label>
          <text class="ds-title">{{ detail?.title || 'Activity detail' }}</text>
        </view>

        <view v-if="detail" class="activity-detail__hero-action">
          <app-button
            variant="primary"
            size="md"
            :block="true"
            :loading="isActionLoading"
            :disabled="!hasPrimaryAction"
            @click="handlePrimaryAction"
          >
            {{ ctaLabel }}
          </app-button>
        </view>
      </view>

      <text class="ds-subtitle">{{ detail?.description || 'Review the schedule and your registration state.' }}</text>

      <state-banner
        v-if="inviteToken"
        tone="info"
        title="Member invite detected"
        message="This link includes an organization invite token and will be used for registration priority if you are eligible."
      />

      <state-banner
        v-if="errorMessage"
        tone="danger"
        title="Activity unavailable"
        :message="errorMessage"
      />

      <up-skeleton v-if="isLoading && !detail" rows="6" title :loading="true" />

      <template v-else-if="detail">
        <app-card variant="elevated" padding="md">
          <view class="ds-page-stack">
            <view class="ds-grid ds-grid--two">
              <view class="ds-kv">
                <text class="ds-kv__label">Starts</text>
                <text class="ds-kv__value">{{ formatDateTime(detail.start_date) }}</text>
              </view>
              <view class="ds-kv">
                <text class="ds-kv__label">Registration closes</text>
                <text class="ds-kv__value">{{ formatDateTime(detail.registration_close) }}</text>
              </view>
            </view>

            <view class="ds-chip-row">
              <text class="ds-chip">{{ detail.type }}</text>
              <text class="ds-chip">{{ detail.status }}</text>
              <text v-if="detail.is_priority_activity" class="ds-chip">Priority activity</text>
            </view>
          </view>
        </app-card>

        <app-card variant="default" padding="md">
          <view class="activity-detail__sessions">
            <text class="activity-detail__sessions-title">Sessions</text>

            <view class="activity-detail__session-list">
              <view v-for="session in detail.sessions" :key="session.id" class="activity-detail__session-card">
                <view class="activity-detail__session-top">
                  <view class="activity-detail__session-badge">
                    <text class="activity-detail__session-badge-text">{{ session.session_number }}</text>
                  </view>

                  <view class="activity-detail__session-copy">
                    <text class="activity-detail__session-title">Session {{ session.session_number }}</text>
                    <text class="activity-detail__session-time">
                      {{ formatDateTime(session.start_time) }} to {{ formatDateTime(session.end_time) }}
                    </text>
                  </view>
                </view>

                <view class="activity-detail__session-meta">
                  <up-icon name="map" size="16" color="var(--ds-muted-foreground)" />
                  <text class="activity-detail__session-location">{{ session.location || 'Location will be announced.' }}</text>
                </view>
              </view>
            </view>
          </view>
        </app-card>

      </template>
    </view>

    <app-bottom-nav roleLabel="Student" navRole="student" />
  </view>
</template>

<style scoped>
.activity-detail__hero-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24rpx;
}

.activity-detail__hero-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.activity-detail__hero-action {
  width: 220rpx;
  flex-shrink: 0;
  align-self: center;
}

.activity-detail__hero-action :deep(.app-btn) {
  min-height: 112rpx;
  border-radius: 28rpx;
  box-shadow: var(--ds-shadow-accent);
}

.activity-detail__hero-action :deep(.app-btn__content) {
  justify-content: center;
  text-align: center;
  line-height: 1.2;
}

.activity-detail__hero-action :deep(.app-btn--disabled) {
  opacity: 1;
  background: rgba(148, 163, 184, 0.14);
  color: var(--ds-muted-foreground);
  box-shadow: none;
}

.activity-detail__sessions {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.activity-detail__sessions-title {
  font-size: 44rpx;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--ds-foreground);
}

.activity-detail__session-list {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.activity-detail__session-card {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  padding: 28rpx;
  border: 2rpx solid rgba(15, 23, 42, 0.06);
  border-radius: 24rpx;
  background: linear-gradient(180deg, rgba(248, 250, 252, 0.86), rgba(255, 255, 255, 0.96));
}

.activity-detail__session-top {
  display: flex;
  align-items: flex-start;
  gap: 18rpx;
}

.activity-detail__session-badge {
  width: 68rpx;
  height: 68rpx;
  flex-shrink: 0;
  border-radius: 20rpx;
  background: rgba(220, 38, 38, 0.08);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.activity-detail__session-badge-text {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-accent);
}

.activity-detail__session-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.activity-detail__session-title {
  font-size: 34rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.activity-detail__session-time {
  font-size: 27rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.activity-detail__session-meta {
  display: inline-flex;
  align-items: center;
  gap: 12rpx;
}

.activity-detail__session-location {
  font-size: 26rpx;
  line-height: 1.4;
  color: var(--ds-foreground);
}

.activity-detail__status-pill {
  border-color: rgba(100, 116, 139, 0.28);
  background: rgba(148, 163, 184, 0.08);
}

.activity-detail__status-pill :deep(.section-label__dot),
.activity-detail__status-pill :deep(.section-label__text) {
  color: #64748b;
}

.activity-detail__status-pill :deep(.section-label__dot) {
  background: #64748b;
}

.activity-detail__status-pill--success {
  border-color: rgba(34, 197, 94, 0.28);
  background: rgba(34, 197, 94, 0.08);
}

.activity-detail__status-pill--success :deep(.section-label__dot),
.activity-detail__status-pill--success :deep(.section-label__text) {
  color: #16a34a;
}

.activity-detail__status-pill--success :deep(.section-label__dot) {
  background: #16a34a;
}

.activity-detail__status-pill--warning {
  border-color: rgba(245, 158, 11, 0.28);
  background: rgba(245, 158, 11, 0.08);
}

.activity-detail__status-pill--warning :deep(.section-label__dot),
.activity-detail__status-pill--warning :deep(.section-label__text) {
  color: #d97706;
}

.activity-detail__status-pill--warning :deep(.section-label__dot) {
  background: #d97706;
}

.activity-detail__status-pill--danger {
  border-color: rgba(239, 68, 68, 0.3);
  background: rgba(239, 68, 68, 0.08);
}

.activity-detail__status-pill--danger :deep(.section-label__dot),
.activity-detail__status-pill--danger :deep(.section-label__text) {
  color: #dc2626;
}

.activity-detail__status-pill--danger :deep(.section-label__dot) {
  background: #dc2626;
}

@media (max-width: 720px) {
  .activity-detail__hero-action {
    width: 196rpx;
  }

  .activity-detail__session-top {
    align-items: center;
  }
}
</style>
