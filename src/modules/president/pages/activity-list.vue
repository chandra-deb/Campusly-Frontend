<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getActivities } from '@/app/data/api/activities.api';
import type { ActivitySummary } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDate, formatDateTime } from '@/app/core/utils/formatters';

const orgId = ref<number | null>(null);
const activities = ref<ActivitySummary[]>([]);
const isLoading = ref(false);
const errorMessage = ref('');
const draftCount = computed(() => activities.value.filter((item) => item.status === 'DRAFT').length);
const liveCount = computed(() => activities.value.filter((item) => item.status === 'PUBLISHED' || item.status === 'ACTIVE').length);
const totalParticipants = computed(() =>
  activities.value.reduce((sum, item) => sum + (Number.isFinite(item.current_participants) ? item.current_participants : 0), 0),
);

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
  <role-shell
    title="Manage Activities"
    subtitle="Review activity status, open registrations, and continue workspace setup."
    roleLabel="President"
  >
    <template #actions>
      <app-button variant="primary" size="sm" @click="openBuilder()">New activity</app-button>
    </template>

    <state-banner v-if="errorMessage" tone="danger" title="List unavailable" :message="errorMessage" />

    <app-card variant="featured" padding="md" class="president-hero">
      <view class="president-hero__content">
        <view class="president-hero__eyebrow">
          <view class="president-hero__eyebrow-dot" />
          <text>Activity command</text>
        </view>
        <view class="ds-page-stack">
          <text class="president-hero__title">See what is still in draft and what is already student-facing.</text>
          <text class="president-hero__subtitle">
            Pull-to-refresh when the roster changes, then move straight into the builder or registration details.
          </text>
        </view>
        <view class="president-hero__stats">
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Drafts</text>
            <text class="president-hero__stat-value">{{ draftCount }}</text>
          </view>
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Participants</text>
            <text class="president-hero__stat-value">{{ totalParticipants }}</text>
          </view>
        </view>
      </view>
    </app-card>

    <view v-if="activities.length" class="president-metric-strip">
      <view class="president-metric">
        <text class="president-metric__label">Total</text>
        <text class="president-metric__value">{{ activities.length }}</text>
      </view>
      <view class="president-metric">
        <text class="president-metric__label">Live</text>
        <text class="president-metric__value">{{ liveCount }}</text>
      </view>
      <view class="president-metric">
        <text class="president-metric__label">Waitlist enabled</text>
        <text class="president-metric__value">{{ activities.filter((item) => item.has_waitlist).length }}</text>
      </view>
      <view class="president-metric">
        <text class="president-metric__label">Updated</text>
        <text class="president-metric__value">{{ activities.length ? formatDate(activities[0]?.updated_at) : 'TBD' }}</text>
      </view>
    </view>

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
          <text class="president-list-card__caption">{{ activity.description || 'No description yet.' }}</text>
          <view class="president-kv-grid">
            <view class="president-kv-tile">
              <text class="ds-kv__label">Published</text>
              <text class="ds-kv__value">{{ formatDateTime(activity.published_at) }}</text>
            </view>
            <view class="president-kv-tile">
              <text class="ds-kv__label">Updated</text>
              <text class="ds-kv__value">{{ formatDateTime(activity.updated_at) }}</text>
            </view>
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
