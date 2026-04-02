<script setup lang="ts">
import { computed, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { getActivities } from '@/app/data/api/activities.api';
import type { ActivitySummary } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import { formatDate } from '@/app/core/utils/formatters';

const authStore = useAuthStore();
const isLoading = ref(false);
const errorMessage = ref('');
const activities = ref<ActivitySummary[]>([]);
const activityCount = ref(0);
const draftCount = ref(0);

const presidentOrg = computed(() =>
  authStore.user.value?.organization_roles.find((role) => role.role === 'PRESIDENT' && role.is_active) ?? null,
);
const sortedActivities = computed(() =>
  [...activities.value].sort((left, right) => {
    const leftTime = Date.parse(left.created_at);
    const rightTime = Date.parse(right.created_at);

    return (Number.isNaN(rightTime) ? 0 : rightTime) - (Number.isNaN(leftTime) ? 0 : leftTime);
  }),
);

async function loadDashboard() {
  if (isLoading.value) {
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    if (!authStore.user.value && authStore.isAuthenticated.value) {
      await authStore.hydrateSessionFromServer();
    }

    const orgId = presidentOrg.value?.org_id;
    if (!orgId) {
      throw new Error('No president organization was found on your account.');
    }

    const activityItems = await getActivities({ org_id: orgId, limit: 100, skip: 0 });

    activities.value = activityItems;
    activityCount.value = activityItems.length;
    draftCount.value = activityItems.filter((item) => item.status === 'DRAFT').length;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load president dashboard.';
  } finally {
    isLoading.value = false;
  }
}

function openActivities() {
  if (!presidentOrg.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST)}?orgId=${presidentOrg.value.org_id}`,
  });
}

function switchToStudent() {
  authStore.setRoleMode('STUDENT');
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_HOME) });
}

function activityHistoryState(activity: ActivitySummary): 'ended' | 'ongoing' | 'upcoming' {
  if (activity.status === 'COMPLETED' || activity.status === 'ARCHIVED' || activity.status === 'CANCELLED') {
    return 'ended';
  }

  const now = new Date();
  const startAt = activity.start_date ? new Date(activity.start_date) : null;
  const endAt = activity.end_date ? new Date(activity.end_date) : null;

  if (endAt && !Number.isNaN(endAt.getTime()) && endAt.getTime() < now.getTime()) {
    return 'ended';
  }

  if (startAt && !Number.isNaN(startAt.getTime()) && startAt.getTime() > now.getTime()) {
    return 'upcoming';
  }

  return 'ongoing';
}

function activityHistoryLabel(activity: ActivitySummary): string {
  const state = activityHistoryState(activity);

  if (state === 'ended') {
    return 'Ended';
  }

  if (state === 'upcoming') {
    return 'Upcoming';
  }

  return 'Ongoing';
}

function activityHistoryClass(activity: ActivitySummary): string {
  return `history-badge history-badge--${activityHistoryState(activity)}`;
}

function activityHistoryDate(activity: ActivitySummary): string {
  return formatDate(activity.start_date || activity.created_at);
}

onShow(() => {
  void loadDashboard();
});
</script>

<template>
  <role-shell
    class="workspace-page"
    title="Workspace"
    :subtitle="presidentOrg ? `Managing ${presidentOrg.org_name}` : ''"
    roleLabel="President"
    :showBack="false"
  >
    <template #actions>
      <app-button variant="secondary" size="sm" @click="switchToStudent">Switch to Student</app-button>
    </template>

    <state-banner v-if="errorMessage" tone="danger" title="Workspace unavailable" :message="errorMessage" />

    <up-skeleton v-if="isLoading" rows="4" title :loading="true" />

    <empty-state
      v-else-if="!presidentOrg"
      title="Workspace unavailable"
      message="No active president role found."
    />

    <view v-else class="workspace-grid">
      <app-card variant="default" padding="md" class="workspace-card workspace-card--primary">
        <view class="workspace-card__head">
          <view class="workspace-card__title-wrap">
            <view class="workspace-card__icon">
              <up-icon name="calendar" size="20" color="currentColor" />
            </view>
            <text class="workspace-card__title">Activities</text>
          </view>
          <text class="workspace-card__value">{{ activityCount }}</text>
        </view>
        <view class="workspace-card__footer">
          <text class="workspace-card__meta">{{ draftCount }} drafts</text>
          <app-button variant="primary" size="md" @click="openActivities">Open</app-button>
        </view>
      </app-card>

      <view class="history-section">
        <view class="history-section__head">
          <text class="history-card__title">Activities History</text>
          <text class="history-card__count">{{ sortedActivities.length }}</text>
        </view>

        <view v-if="sortedActivities.length" class="history-list">
          <view
            v-for="activity in sortedActivities"
            :key="activity.id"
            class="history-item"
            @click="openActivities"
          >
            <view class="history-item__main">
              <text class="history-item__title">{{ activity.title }}</text>
              <text class="history-item__date">{{ activityHistoryDate(activity) }}</text>
            </view>
            <text :class="activityHistoryClass(activity)">{{ activityHistoryLabel(activity) }}</text>
          </view>
        </view>

        <view v-else class="history-empty">
          <text class="history-empty__text">No activity history yet.</text>
        </view>
      </view>
    </view>
  </role-shell>
</template>

<style scoped lang="scss">
.workspace-page {
  :deep(.role-shell__hero) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    column-gap: 24rpx;
    row-gap: 20rpx;
  }

  :deep(.role-shell__actions) {
    margin-top: 60rpx;
    justify-content: flex-end;
  }
}

.workspace-grid {
  display: grid;
  gap: 24rpx;
  grid-template-columns: minmax(0, 1fr);
}

.workspace-card {
  border-radius: var(--ds-radius-2xl);
}

.workspace-card--primary {
  border: none !important;
  box-shadow: 0 12rpx 32rpx rgba(15, 23, 42, 0.06) !important;
}

.workspace-card__head,
.workspace-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.workspace-card__footer {
  margin-top: 32rpx;
}

.workspace-card__title-wrap {
  display: flex;
  align-items: center;
  gap: 16rpx;
  min-width: 0;
}

.workspace-card__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 72rpx;
  height: 72rpx;
  border-radius: 22rpx;
  background: linear-gradient(135deg, rgba(220, 38, 38, 0.12), rgba(248, 113, 113, 0.2));
  color: var(--ds-accent);
  flex-shrink: 0;
}

.workspace-card__title {
  font-size: 36rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.workspace-card__value {
  font-family: var(--ds-font-display);
  font-size: 54rpx;
  line-height: 1;
  color: var(--ds-foreground);
  flex-shrink: 0;
}

.workspace-card__meta {
  font-family: var(--ds-font-mono);
  font-size: 22rpx;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ds-muted-foreground);
}

.history-section {
  padding: 12rpx 0 0;
}

.history-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.history-card__title {
  font-size: 34rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.history-card__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 60rpx;
  height: 60rpx;
  padding: 0 18rpx;
  border-radius: var(--ds-radius-pill);
  background: rgba(220, 38, 38, 0.06);
  border: 2rpx solid rgba(220, 38, 38, 0.12);
  color: var(--ds-accent);
  font-family: var(--ds-font-mono);
  font-size: 22rpx;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  margin-top: 24rpx;
}

.history-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 24rpx 0;
  border-top: 2rpx solid rgba(15, 23, 42, 0.06);
}

.history-item:first-child {
  border-top: 0;
  padding-top: 0;
}

.history-item__main {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  min-width: 0;
}

.history-item__title {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ds-foreground);
}

.history-item__date {
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
}

.history-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 10rpx 18rpx;
  border-radius: var(--ds-radius-pill);
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  white-space: nowrap;
}

.history-badge--ended {
  background: rgba(15, 23, 42, 0.06);
  color: var(--ds-muted-foreground);
}

.history-badge--ongoing {
  background: rgba(220, 38, 38, 0.1);
  color: var(--ds-accent);
}

.history-badge--upcoming {
  background: rgba(13, 148, 136, 0.12);
  color: #0f766e;
}

.history-empty {
  margin-top: 24rpx;
  padding-top: 24rpx;
  border-top: 2rpx solid rgba(15, 23, 42, 0.06);
}

.history-empty__text {
  font-size: 26rpx;
  color: var(--ds-muted-foreground);
}

@media (min-width: 960px) {
  .workspace-card--primary {
    max-width: 720rpx;
  }
}
</style>
