<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getOrganizationWorkspaceActivities } from '@/app/data/api/activities.api';
import type { ActivitySummary } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDateTime } from '@/app/core/utils/formatters';

const orgId = ref<number | null>(null);
const activities = ref<ActivitySummary[]>([]);
const isLoading = ref(false);
const errorMessage = ref('');
const currentTab = ref<'all' | 'drafts' | 'live' | 'ended'>('all');

const sortedActivities = computed(() =>
  [...activities.value].sort((left, right) => {
    const leftTime = Date.parse(left.updated_at || left.created_at);
    const rightTime = Date.parse(right.updated_at || right.created_at);

    return (Number.isNaN(rightTime) ? 0 : rightTime) - (Number.isNaN(leftTime) ? 0 : leftTime);
  }),
);

const draftActivities = computed(() => sortedActivities.value.filter((activity) => activity.status === 'DRAFT'));
const liveActivities = computed(() =>
  sortedActivities.value.filter((activity) => activity.status === 'PUBLISHED' || activity.status === 'ACTIVE'),
);
const endedActivities = computed(() =>
  sortedActivities.value.filter((activity) => ['COMPLETED', 'ARCHIVED', 'CANCELLED'].includes(activity.status)),
);
const displayedActivities = computed(() => {
  if (currentTab.value === 'drafts') {
    return draftActivities.value;
  }

  if (currentTab.value === 'live') {
    return liveActivities.value;
  }

  if (currentTab.value === 'ended') {
    return endedActivities.value;
  }

  return sortedActivities.value;
});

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
    activities.value = await getOrganizationWorkspaceActivities(orgId.value);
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

function setTab(tab: 'all' | 'drafts' | 'live' | 'ended') {
  currentTab.value = tab;
}

function primaryActionLabel(activity: ActivitySummary) {
  return activity.status === 'DRAFT' ? 'Resume draft' : 'Open builder';
}

function emptyTitle() {
  if (currentTab.value === 'drafts') {
    return 'No drafts';
  }

  if (currentTab.value === 'live') {
    return 'No live activities';
  }

  if (currentTab.value === 'ended') {
    return 'No ended activities';
  }

  return 'No activities yet';
}

function emptyMessage() {
  if (currentTab.value === 'drafts') {
    return 'Saved drafts will appear here.';
  }

  if (currentTab.value === 'live') {
    return 'Published and active activities will appear here.';
  }

  if (currentTab.value === 'ended') {
    return 'Completed or archived activities will appear here.';
  }

  return 'Create an activity to get started.';
}

onLoad((query) => {
  const parsedOrgId = Number(query?.orgId ?? '');
  orgId.value = Number.isFinite(parsedOrgId) && parsedOrgId > 0 ? parsedOrgId : null;
  if (query?.tab === 'drafts' || query?.tab === 'live' || query?.tab === 'ended' || query?.tab === 'all') {
    currentTab.value = query.tab;
  }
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

    <view v-else class="president-list-page__content">
      <view class="activity-tabs">
        <view :class="['activity-tabs__item', currentTab === 'all' && 'activity-tabs__item--active']" @click="setTab('all')">
          <view class="activity-tabs__icon">
            <up-icon name="grid" size="20" color="currentColor" />
          </view>
          <text class="activity-tabs__label">All</text>
          <text class="activity-tabs__count">{{ sortedActivities.length }}</text>
        </view>
        <view :class="['activity-tabs__item', currentTab === 'drafts' && 'activity-tabs__item--active']" @click="setTab('drafts')">
          <view class="activity-tabs__icon">
            <up-icon name="bookmark" size="20" color="currentColor" />
          </view>
          <text class="activity-tabs__label">Drafts</text>
          <text class="activity-tabs__count">{{ draftActivities.length }}</text>
        </view>
        <view :class="['activity-tabs__item', currentTab === 'live' && 'activity-tabs__item--active']" @click="setTab('live')">
          <view class="activity-tabs__icon">
            <up-icon name="play-right" size="20" color="currentColor" />
          </view>
          <text class="activity-tabs__label">Live</text>
          <text class="activity-tabs__count">{{ liveActivities.length }}</text>
        </view>
        <view :class="['activity-tabs__item', currentTab === 'ended' && 'activity-tabs__item--active']" @click="setTab('ended')">
          <view class="activity-tabs__icon">
            <up-icon name="checkmark-circle" size="20" color="currentColor" />
          </view>
          <text class="activity-tabs__label">Ended</text>
          <text class="activity-tabs__count">{{ endedActivities.length }}</text>
        </view>
      </view>

      <empty-state
        v-if="!displayedActivities.length"
        :title="emptyTitle()"
        :message="emptyMessage()"
      >
      <template #action>
        <app-button variant="primary" size="md" :block="true" @click="openBuilder()">
          <up-icon name="plus" size="16" color="currentColor" />
          <text>New activity</text>
        </app-button>
      </template>
      </empty-state>

      <view v-else class="president-list">
        <app-card v-for="activity in displayedActivities" :key="activity.id" variant="default" padding="md">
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
              <text v-else class="president-badge president-badge--warning">Draft saved</text>
              <text class="president-badge president-badge--muted">Updated {{ formatDateTime(activity.updated_at) }}</text>
            </view>
            <view class="president-list-card__actions">
              <app-button variant="primary" size="md" :block="true" @click="openBuilder(activity.id)">{{ primaryActionLabel(activity) }}</app-button>
              <app-button
                v-if="activity.status !== 'DRAFT'"
                variant="secondary"
                size="md"
                :block="true"
                @click="openRegistrations(activity.id)"
              >
                Registrations
              </app-button>
            </view>
          </view>
        </app-card>
      </view>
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

.president-list-page__content {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.activity-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12rpx;
}

.activity-tabs__item {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 10rpx;
  min-height: 156rpx;
  padding: 18rpx 10rpx 16rpx;
  border-radius: 22rpx;
  background: rgba(255, 255, 255, 0.82);
  border: 2rpx solid rgba(220, 38, 38, 0.08);
  box-shadow: 0 10rpx 18rpx rgba(15, 23, 42, 0.04);
  text-align: center;
}

.activity-tabs__item--active {
  background: linear-gradient(135deg, rgba(220, 38, 38, 0.96), rgba(248, 113, 113, 0.88));
  border-color: transparent;
  box-shadow: var(--ds-shadow-accent);
}

.activity-tabs__icon {
  width: 56rpx;
  height: 56rpx;
  border-radius: 18rpx;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(220, 38, 38, 0.08);
  color: var(--ds-accent);
}

.activity-tabs__label {
  font-size: 22rpx;
  font-weight: 700;
  line-height: 1.2;
  color: var(--ds-muted-foreground);
}

.activity-tabs__count {
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ds-muted-foreground);
}

.activity-tabs__item--active .activity-tabs__icon {
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
}

.activity-tabs__item--active .activity-tabs__label,
.activity-tabs__item--active .activity-tabs__count {
  color: #ffffff;
}
</style>
