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
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { appendQueryToPath, expandSceneQuery } from '@/app/core/utils/query-string';
import { formatDateTime } from '@/app/core/utils/formatters';

const activityId = ref<number | null>(null);
const inviteToken = ref('');
const detail = ref<ActivityDetailWithStatus | null>(null);
const isLoading = ref(false);
const isActionLoading = ref(false);
const errorMessage = ref('');

const status = computed(() => detail.value?.registration_status ?? null);
const ctaLabel = computed(() => {
  if (!status.value) {
    return 'Unavailable';
  }

  if (status.value.actions.can_register) {
    return inviteToken.value ? 'Register with invite' : 'Register now';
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

function openParticipants() {
  if (!activityId.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_PARTICIPANTS)}?activityId=${activityId.value}`,
  });
}

function openProgress() {
  if (!activityId.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_PROGRESS_DETAIL)}?activityId=${activityId.value}`,
  });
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

      <section-label pulse>Activity</section-label>
      <text class="ds-title">{{ detail?.title || 'Activity detail' }}</text>
      <text class="ds-subtitle">{{ detail?.description || 'Review the schedule and your registration state.' }}</text>

      <state-banner
        v-if="inviteToken"
        tone="info"
        title="Member invite detected"
        message="This link includes an organization invite token and will be used for registration priority if you are eligible."
      />

      <state-banner
        v-if="detail"
        :tone="status?.user_state === 'REGISTERED' ? 'success' : status?.user_state === 'WAITLISTED' ? 'warning' : 'info'"
        title="Registration status"
        :message="bannerMessage"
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

            <app-button variant="primary" size="lg" :block="true" :loading="isActionLoading" @click="handlePrimaryAction">
              {{ ctaLabel }}
            </app-button>
            <app-button variant="secondary" size="md" :block="true" @click="openParticipants">Participants</app-button>
            <app-button variant="ghost" size="md" :block="true" @click="openProgress">Attendance progress</app-button>
          </view>
        </app-card>

        <app-card variant="default" padding="md">
          <view class="ds-page-stack">
            <text class="ds-kv__value">Sessions</text>
            <view v-for="session in detail.sessions" :key="session.id" class="ds-page-stack">
              <text class="ds-kv__value">Session {{ session.session_number }}</text>
              <text class="ds-subtitle">
                {{ formatDateTime(session.start_time) }} to {{ formatDateTime(session.end_time) }}
              </text>
              <text class="ds-subtitle">{{ session.location || 'Location will be announced.' }}</text>
              <view class="ds-divider" />
            </view>
          </view>
        </app-card>

        <app-card variant="default" padding="md">
          <view class="ds-page-stack">
            <text class="ds-kv__value">Stamp rules</text>
            <empty-state
              v-if="!detail.stamp_rules.length"
              title="No stamp rules yet"
              message="This activity has not published any stamp criteria."
            />
            <view v-else class="ds-card-list">
              <view v-for="rule in detail.stamp_rules" :key="rule.id" class="ds-page-stack">
                <text class="ds-kv__value">{{ rule.name }}</text>
                <text class="ds-subtitle">{{ rule.description || rule.rule_type }}</text>
                <view class="ds-divider" />
              </view>
            </view>
          </view>
        </app-card>
      </template>
    </view>

    <app-bottom-nav roleLabel="Student" navRole="student" />
  </view>
</template>
