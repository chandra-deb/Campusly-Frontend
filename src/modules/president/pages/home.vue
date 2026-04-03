<script setup lang="ts">
import { computed, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { getOrganizationWorkspaceActivities } from '@/app/data/api/activities.api';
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

const draftActivities = computed(() =>
  sortedActivities.value.filter((activity) => activity.status === 'DRAFT'),
);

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
  if (activity.status === 'DRAFT') {
    return 'Draft';
  }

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
  if (activity.status === 'DRAFT') {
    return 'history-badge history-badge--draft';
  }

  return `history-badge history-badge--${activityHistoryState(activity)}`;
}

function activityHistoryDate(activity: ActivitySummary): string {
  return formatDate(activity.start_date || activity.created_at);
}

const ongoingCount = computed(() =>
  activities.value.filter((activity) => activity.status !== 'DRAFT' && activityHistoryState(activity) === 'ongoing').length,
);

const upcomingCount = computed(() =>
  activities.value.filter((activity) => activity.status !== 'DRAFT' && activityHistoryState(activity) === 'upcoming').length,
);

const recentActivity = computed(() => sortedActivities.value[0] ?? null);

const shortcutItems = computed(() => {
  const orgId = presidentOrg.value?.org_id;

  return [
    {
      key: 'activities',
      label: 'Activities',
      icon: 'calendar',
      action: () => openActivities(),
    },
    {
      key: 'builder',
      label: 'New activity',
      icon: 'plus-circle',
      action: () => openBuilder(),
    },
    {
      key: 'review',
      label: 'Stamp review',
      icon: 'checkmark-circle',
      action: () => openStampReview(),
    },
    {
      key: 'members',
      label: 'Members',
      icon: 'account',
      action: () => openMembers(),
      disabled: !orgId,
    },
  ];
});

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

    const activityItems = await getOrganizationWorkspaceActivities(orgId);

    activities.value = activityItems;
    activityCount.value = activityItems.length;
    draftCount.value = activityItems.filter((item) => item.status === 'DRAFT').length;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load president dashboard.';
  } finally {
    isLoading.value = false;
  }
}

function openActivities(tab?: 'all' | 'drafts' | 'live' | 'ended') {
  if (!presidentOrg.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST)}?orgId=${presidentOrg.value.org_id}${tab ? `&tab=${tab}` : ''}`,
  });
}

function openBuilder(activityId?: number) {
  if (!presidentOrg.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_BUILDER)}?orgId=${presidentOrg.value.org_id}${activityId ? `&activityId=${activityId}` : ''}`,
  });
}

function openMembers() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.PRESIDENT_MEMBERS),
  });
}

function openStampReview() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.PRESIDENT_STAMP_REVIEW),
  });
}

function switchToStudent() {
  authStore.setRoleMode('STUDENT');
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_HOME) });
}

onShow(() => {
  void loadDashboard();
});
</script>

<template>
  <role-shell
    class="president-home-page"
    title="Workspace"
    :subtitle="presidentOrg ? `Managing ${presidentOrg.org_name}` : ''"
    roleLabel="President"
    navRole="president"
    :showBack="false"
  >
    <state-banner v-if="errorMessage" tone="danger" title="Workspace unavailable" :message="errorMessage" />

    <up-skeleton v-if="isLoading" rows="6" title :loading="true" />

    <empty-state
      v-else-if="!presidentOrg"
      title="Workspace unavailable"
      message="No active president role found."
    />

    <view v-else class="president-home">
      <view class="president-home__hero">
        <view class="president-home__hero-top">
          <view class="president-home__org">
            <text class="president-home__org-label">President workspace</text>
            <text class="president-home__org-name">{{ presidentOrg.org_name }}</text>
          </view>
          <view class="president-home__hero-actions">
            <view class="president-home__ghost-chip" @click="switchToStudent">
              <text class="president-home__ghost-chip-text">Student view</text>
            </view>
            <view class="president-home__avatar">
              <text class="president-home__avatar-text">
                {{ (authStore.user.value?.name || 'PR').slice(0, 2).toUpperCase() }}
              </text>
            </view>
          </view>
        </view>

        <view class="president-home__command-bar" @click="openActivities">
          <view class="president-home__command-pill">
            <up-icon name="search" size="18" color="#1f2439" />
            <text class="president-home__command-text">Search activities, drafts, and updates</text>
          </view>
          <view class="president-home__command-badge">
            <text class="president-home__command-badge-text">Open</text>
          </view>
        </view>

        <view class="president-home__shortcut-row">
          <view
            v-for="item in shortcutItems"
            :key="item.key"
            :class="['president-home__shortcut', item.disabled && 'president-home__shortcut--disabled']"
            @click="!item.disabled && item.action()"
          >
            <view class="president-home__shortcut-icon">
              <up-icon :name="item.icon" size="24" color="#ffffff" />
            </view>
            <text class="president-home__shortcut-label">{{ item.label }}</text>
          </view>
        </view>
      </view>

      <view class="president-home__section president-home__section--summary">
        <view class="president-home__section-head">
          <text class="president-home__section-title">Overview</text>
          <text class="president-home__section-meta">{{ recentActivity ? 'Live' : 'Setup' }}</text>
        </view>

        <view class="president-home__metric-grid">
          <view class="president-home__metric-card president-home__metric-card--primary president-home__metric-card--wide" @click="openActivities('all')">
            <text class="president-home__metric-label">Total activities</text>
            <text class="president-home__metric-value">{{ activityCount }}</text>
            <text class="president-home__metric-note">Across your organization</text>
          </view>

          <view class="president-home__metric-card" @click="openActivities('drafts')">
            <text class="president-home__metric-label">Drafts</text>
            <text class="president-home__metric-value">{{ draftCount }}</text>
            <text class="president-home__metric-note">Waiting to publish</text>
          </view>

          <view class="president-home__metric-card" @click="openActivities('live')">
            <text class="president-home__metric-label">Live pipeline</text>
            <text class="president-home__metric-value">{{ ongoingCount }} / {{ upcomingCount }}</text>
            <text class="president-home__metric-note">Ongoing and upcoming</text>
          </view>
        </view>
      </view>

      <view class="president-home__content-grid">
        <view class="president-home__section president-home__section--drafts">
          <view class="president-home__section-head">
            <text class="president-home__section-title">Draft queue</text>
            <text class="president-home__section-link" @click="openActivities('drafts')">Open</text>
          </view>

          <view v-if="draftActivities.length" class="history-list">
            <view
              v-for="activity in draftActivities.slice(0, 4)"
              :key="activity.id"
              class="history-item"
              @click="openBuilder(activity.id)"
            >
              <view class="history-item__main">
                <text class="history-item__title">{{ activity.title }}</text>
                <text class="history-item__date">Updated {{ formatDate(activity.updated_at || activity.created_at) }}</text>
              </view>
              <text class="history-badge history-badge--draft">Draft</text>
            </view>
          </view>

          <view v-else class="history-empty">
            <text class="history-empty__text">No drafts in progress.</text>
          </view>
        </view>

        <view class="president-home__section president-home__section--history">
          <view class="president-home__section-head">
            <text class="president-home__section-title">Activity feed</text>
            <text class="president-home__section-meta">0</text>
          </view>

          <view class="history-empty">
            <text class="history-empty__text">No activity feed yet.</text>
          </view>
        </view>
      </view>
    </view>
  </role-shell>
</template>

<style scoped lang="scss">
.president-home-page {
  :deep(.role-shell) {
    background:
      linear-gradient(180deg, #f6dedd 0%, #f7ecec 18%, #f9eded 18%, #f8efef 100%);
  }

  :deep(.role-shell__content) {
    margin-top: 0;
  }

  :deep(.app-topbar) {
    display: none;
  }

  :deep(.role-shell__hero) {
    display: none;
  }
}

.president-home {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  padding-bottom: 172rpx;
}

.president-home__hero {
  margin: 0;
  padding: 24rpx 0 0;
  display: flex;
  flex-direction: column;
  gap: 22rpx;
  position: relative;
}

.president-home__hero::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: calc(100% + 18rpx);
  border-radius: 0;
  background: transparent;
  pointer-events: none;
}

.president-home__hero > * {
  position: relative;
  z-index: 1;
}

.president-home__hero-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
}

.president-home__org {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  min-width: 0;
  flex: 1;
}

.president-home__org-label {
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(127, 29, 29, 0.88);
}

.president-home__org-name {
  font-family: var(--ds-font-display);
  font-size: 52rpx;
  line-height: 0.94;
  color: #1d1730;
  word-break: break-word;
  overflow-wrap: anywhere;
  max-width: 100%;
}

.president-home__hero-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
}

.president-home__ghost-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 70rpx;
  padding: 0 20rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.94);
  border: 2rpx solid rgba(220, 38, 38, 0.14);
  max-width: 220rpx;
}

.president-home__ghost-chip-text {
  font-size: 22rpx;
  font-weight: 600;
  color: var(--ds-accent);
  white-space: nowrap;
}

.president-home__avatar {
  width: 72rpx;
  height: 72rpx;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.96);
  border: 2rpx solid rgba(220, 38, 38, 0.14);
  box-shadow: 0 12rpx 24rpx rgba(127, 29, 29, 0.1);
}

.president-home__avatar-text {
  font-size: 24rpx;
  font-weight: 700;
  color: var(--ds-accent);
}

.president-home__command-bar {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 18rpx;
  border-radius: 34rpx;
  background: rgba(255, 247, 247, 0.92);
  border: 2rpx solid rgba(220, 38, 38, 0.12);
  box-shadow: 0 16rpx 32rpx rgba(127, 29, 29, 0.1);
}

.president-home__command-pill {
  flex: 1;
  min-width: 0;
  height: 84rpx;
  padding: 0 26rpx;
  border-radius: 999rpx;
  display: flex;
  align-items: center;
  gap: 14rpx;
  background: rgba(255, 241, 241, 0.98);
}

.president-home__command-text {
  font-size: 24rpx;
  color: #5f6f8b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.president-home__command-badge {
  min-width: 120rpx;
  height: 84rpx;
  padding: 0 26rpx;
  border-radius: 999rpx;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.92);
}

.president-home__command-badge-text {
  font-size: 24rpx;
  font-weight: 700;
  color: var(--ds-accent);
}

.president-home__shortcut-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14rpx;
}

.president-home__shortcut {
  min-height: 136rpx;
  padding: 18rpx 12rpx 14rpx;
  border-radius: 22rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  background: transparent;
  border: 0;
  text-align: center;
  box-shadow: none;
}

.president-home__shortcut--disabled {
  opacity: 0.58;
}

.president-home__shortcut-icon {
  width: 74rpx;
  height: 74rpx;
  border-radius: 24rpx;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background:
    linear-gradient(135deg, rgba(220, 38, 38, 0.94), rgba(248, 113, 113, 0.92));
  box-shadow: 0 10rpx 20rpx rgba(220, 38, 38, 0.18);
}

.president-home__shortcut-label {
  font-size: 20rpx;
  font-weight: 600;
  line-height: 1.25;
  color: #5b6477;
}

.president-home__section {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.president-home__section--summary {
  margin-top: 10rpx;
}

.president-home__section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.president-home__section-title {
  font-size: 34rpx;
  font-weight: 700;
  color: #1f2439;
}

.president-home__section-meta,
.president-home__section-link {
  font-size: 22rpx;
  color: var(--ds-accent);
}

.president-home__section-meta {
  font-family: var(--ds-font-mono);
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.president-home__metric-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}

.president-home__metric-card {
  min-height: 160rpx;
  padding: 24rpx;
  border-radius: 24rpx;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  background: linear-gradient(180deg, rgba(255, 252, 252, 0.92) 0%, rgba(255, 246, 246, 0.94) 100%);
  border: 2rpx solid rgba(220, 38, 38, 0.1);
  box-shadow: 0 12rpx 22rpx rgba(127, 29, 29, 0.05);
}

.president-home__metric-card--primary {
  background: linear-gradient(135deg, rgba(220, 38, 38, 0.96), rgba(248, 113, 113, 0.9));
  border-color: transparent;
  box-shadow: var(--ds-shadow-accent);
}

.president-home__metric-card--wide {
  grid-column: span 2;
}

.president-home__metric-label {
  font-size: 22rpx;
  color: #62718d;
}

.president-home__metric-card--primary .president-home__metric-label,
.president-home__metric-card--primary .president-home__metric-note,
.president-home__metric-card--primary .president-home__metric-value {
  color: #ffffff;
}

.president-home__metric-value {
  font-family: var(--ds-font-display);
  font-size: 50rpx;
  line-height: 1;
  color: #1f2439;
}

.president-home__metric-note {
  font-size: 22rpx;
  line-height: 1.4;
  color: #6d7b93;
}

.president-home__content-grid {
  display: grid;
  gap: 24rpx;
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.history-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
  padding: 24rpx 22rpx;
  border-radius: 22rpx;
  background: rgba(255, 252, 252, 0.92);
  border: 2rpx solid rgba(220, 38, 38, 0.08);
  box-shadow: 0 10rpx 18rpx rgba(127, 29, 29, 0.04);
}

.history-item:first-child {
  padding-top: 24rpx;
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
  color: #1f2439;
}

.history-item__date {
  font-size: 24rpx;
  color: #6c7a92;
}

.history-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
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

.history-badge--draft {
  background: rgba(220, 38, 38, 0.1);
  color: var(--ds-accent);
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
  padding: 24rpx 22rpx;
  border-radius: 22rpx;
  background: rgba(255, 252, 252, 0.92);
  border: 2rpx solid rgba(220, 38, 38, 0.08);
}

.history-empty__text {
  font-size: 26rpx;
  color: var(--ds-muted-foreground);
}

@media (min-width: 960px) {
  .president-home__hero {
    gap: 28rpx;
  }

  .president-home__org-name {
    font-size: 66rpx;
  }

  .president-home {
    padding-bottom: 132rpx;
  }

  .president-home__ghost-chip {
    max-width: none;
  }

  .president-home__command-bar {
    padding: 20rpx;
  }

  .president-home__shortcut-row {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .president-home__shortcut {
    min-height: 144rpx;
    padding: 20rpx 14rpx 16rpx;
  }

  .president-home__content-grid {
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
  }
}
</style>
