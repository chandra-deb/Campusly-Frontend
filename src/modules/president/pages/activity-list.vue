<script setup lang="ts">
import { ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getActivities } from '@/app/data/api/activities.api';
import type { ActivitySummary } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const orgId = ref<number | null>(null);
const activities = ref<ActivitySummary[]>([]);
const isLoading = ref(false);
const errorMessage = ref('');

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
  <role-shell
    title="Manage Activities"
    subtitle="Review activity status, open registrations, and continue workspace setup."
    roleLabel="President"
  >
    <template #actions>
      <app-button variant="primary" size="sm" @click="openBuilder()">New activity</app-button>
    </template>

    <state-banner v-if="errorMessage" tone="danger" title="List unavailable" :message="errorMessage" />

    <up-skeleton v-if="isLoading && !activities.length" rows="6" title :loading="true" />

    <empty-state
      v-else-if="!activities.length"
      title="No activities yet"
      message="Create your first draft to start building the experience for students."
    >
      <template #action>
        <app-button variant="primary" size="md" :block="true" @click="openBuilder()">Create activity</app-button>
      </template>
    </empty-state>

    <view v-else class="ds-card-list">
      <app-card v-for="activity in activities" :key="activity.id" variant="default" padding="md">
        <view class="ds-page-stack">
          <view class="ds-row">
            <text class="ds-kv__value">{{ activity.title }}</text>
            <text class="ds-chip">{{ activity.status }}</text>
          </view>
          <text class="ds-subtitle">{{ activity.description || 'No description yet.' }}</text>
          <app-button variant="primary" size="md" :block="true" @click="openBuilder(activity.id)">Open builder</app-button>
          <app-button variant="secondary" size="md" :block="true" @click="openRegistrations(activity.id)">Registrations</app-button>
        </view>
      </app-card>
    </view>
  </role-shell>
</template>
