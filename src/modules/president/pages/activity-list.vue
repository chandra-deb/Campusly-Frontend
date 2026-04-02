<script setup lang="ts">
import { ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getActivities } from '@/app/data/api/activities.api';
import type { ActivitySummary } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDateTime } from '@/app/core/utils/formatters';

const orgId = ref<number | null>(null);
const activities = ref<ActivitySummary[]>([]);
const isLoading = ref(false);
const errorMessage = ref('');

function activityStatusClass(status: ActivitySummary['status']): string {
  if (status === 'ACTIVE' || status === 'PUBLISHED') {
    return 'president-badge president-badge--success';
  }

  if (status === 'DRAFT') {
    return 'president-badge president-badge--warning';
  }

  if (status === 'CANCELLED' || status === 'ARCHIVED') {
    return 'president-badge president-badge--danger';
  }

  return 'president-badge president-badge--muted';
}

async function loadActivities(stopRefresh = false) {
  if (!orgId.value || isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    activities.value = await getActivities({
      org_id: orgId.value,
      limit: 100,
      skip: 0,
    });
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load activities.';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

function openBuilder(activityId?: number) {
  if (!orgId.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_BUILDER)}?orgId=${orgId.value}${activityId ? `&activityId=${activityId}` : ''}`,
  });
}

function openRegistrations(activityId: number) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_REGISTRATIONS)}?activityId=${activityId}`,
  });
}

onLoad((query) => {
  const parsedOrgId = Number(query?.orgId ?? '');
  orgId.value = Number.isFinite(parsedOrgId) && parsedOrgId > 0 ? parsedOrgId : null;
  void loadActivities();
});

onPullDownRefresh(() => {
  void loadActivities(true);
});
</script>

<template>
  <role-shell class="activity-list-page" title="Activities" roleLabel="President">
    <template #actions>
      <app-button variant="primary" size="sm" @click="openBuilder()">
        <up-icon name="plus" size="16" color="currentColor" />
        <text>New activity</text>
      </app-button>
    </template>

    <state-banner v-if="errorMessage" tone="danger" title="List unavailable" :message="errorMessage" />

    <up-skeleton v-if="isLoading && !activities.length" rows="6" title :loading="true" />

    <empty-state
      v-else-if="!activities.length"
      title="No activities yet"
      message="Create an activity to get started."
    >
      <template #action>
        <app-button variant="primary" size="md" :block="true" @click="openBuilder()">
          <up-icon name="plus" size="16" color="currentColor" />
          <text>New activity</text>
        </app-button>
      </template>
    </empty-state>

    <view v-else class="president-list">
      <app-card v-for="activity in activities" :key="activity.id" variant="default" padding="md">
        <view class="president-list-card">
          <view class="president-list-card__head">
            <view class="president-list-card__title-row">
              <text class="president-list-card__title">{{ activity.title }}</text>
              <text :class="activityStatusClass(activity.status)">{{ activity.status }}</text>
            </view>
            <view class="president-list-card__meta">
              <text class="president-badge president-badge--muted">{{ activity.type }}</text>
              <text v-if="activity.category" class="president-badge president-badge--muted">{{ activity.category }}</text>
              <text class="president-badge president-badge--muted">{{ activity.current_participants }} joined</text>
              <text v-if="activity.max_participants" class="president-badge president-badge--muted">Cap {{ activity.max_participants }}</text>
            </view>
          </view>
          <text v-if="activity.description" class="president-list-card__caption">{{ activity.description }}</text>
          <view class="president-list-card__meta">
            <text v-if="activity.published_at" class="president-badge president-badge--muted">
              Published {{ formatDateTime(activity.published_at) }}
            </text>
            <text class="president-badge president-badge--muted">Updated {{ formatDateTime(activity.updated_at) }}</text>
          </view>
          <view class="president-list-card__actions">
            <app-button variant="primary" size="md" :block="true" @click="openBuilder(activity.id)">Open builder</app-button>
            <app-button variant="secondary" size="md" :block="true" @click="openRegistrations(activity.id)">Registrations</app-button>
          </view>
        </view>
      </app-card>
    </view>
  </role-shell>
</template>

<style scoped lang="scss">
.activity-list-page {
  :deep(.role-shell__hero) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
    column-gap: 24rpx;
    row-gap: 20rpx;
  }

  :deep(.role-shell__actions) {
    justify-content: flex-end;
  }
}
</style>
