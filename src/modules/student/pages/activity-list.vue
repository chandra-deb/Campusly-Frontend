<script setup lang="ts">
import { computed, ref } from 'vue';
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { getPublishedActivities } from '@/app/data/repositories/student-activities.repository';
import type { ActivitySummary, ActivityType } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { hasPresidentShortcut } from '@/app/core/services/president-shortcut.service';

const activityTypes: Array<ActivityType | 'ALL'> = ['ALL', 'GENERAL', 'WORKSHOP', 'COMPETITION'];

const selectedType = ref<ActivityType | 'ALL'>('ALL');
const isLoading = ref(false);
const errorMessage = ref('');

const activities = ref<ActivitySummary[]>([]);
const showPresidentTab = ref(hasPresidentShortcut());

const hasError = computed(() => Boolean(errorMessage.value));

async function loadActivities(stopRefresh = false) {
  if (isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }

    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    activities.value = await getPublishedActivities();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load activities';
  } finally {
    isLoading.value = false;

    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

const filteredActivities = computed(() => {
  if (selectedType.value === 'ALL') {
    return activities.value;
  }

  return activities.value.filter((item) => item.type === selectedType.value);
});

function setType(type: ActivityType | 'ALL') {
  selectedType.value = type;
}

function openActivityDetail(activity: ActivitySummary) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${activity.id}`,
  });
}

function formatType(type: ActivityType): string {
  switch (type) {
    case 'GENERAL':
      return 'General';
    case 'WORKSHOP':
      return 'Workshop';
    case 'COMPETITION':
      return 'Competition';
    default:
      return type;
  }
}

function getActivityIcon(type: ActivityType): string {
  switch (type) {
    case 'GENERAL':
      return 'list-dot';
    case 'WORKSHOP':
      return 'setting';
    case 'COMPETITION':
      return 'star-fill';
    default:
      return 'list-dot';
  }
}

function getActivityIconStyle(_type: ActivityType) {
  return {
    background: 'linear-gradient(135deg, #E63946, #FF8C42)',
    color: '#ffffff',
  };
}

function getActivityBadgeStyle(type: ActivityType) {
  const styles: Record<ActivityType, { backgroundColor: string; color: string }> = {
    GENERAL: { backgroundColor: '#e3f2fd', color: '#1565c0' },
    WORKSHOP: { backgroundColor: '#fce4cc', color: '#672c00' },
    COMPETITION: { backgroundColor: '#fff3d6', color: '#5b4300' },
  };
  return styles[type];
}

function formatRegistrationDate(activity: ActivitySummary): string {
  if (!activity.registration_open) {
    return 'Date TBD';
  }

  const registrationDate = new Date(activity.registration_open);
  if (Number.isNaN(registrationDate.getTime())) {
    return 'Date TBD';
  }

  return registrationDate.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

onShow(() => {
  showPresidentTab.value = hasPresidentShortcut();
  void loadActivities();
});

onPullDownRefresh(() => {
  void loadActivities(true);
});

function handleTabChange(tabIndex: number | string) {
  if (tabIndex === 1 || tabIndex === '1') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST),
    });
    return;
  }

  if (tabIndex === 2 || tabIndex === '2') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_HOME),
    });
    return;
  }

  if (tabIndex === 3 || tabIndex === '3') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST),
    });
  }
}
</script>

<template>
  <view class="activity-list-page">
    <view class="brand-bar" aria-label="Campusly">
      <image class="brand-logo" src="/static/cams-funny-icon.svg" mode="aspectFit" />
      <view class="brand-copy">
        <text class="brand-name">Campusly</text>
        <text class="brand-tagline">Your campus life, one tap away</text>
      </view>
    </view>

    <scroll-view class="type-scroll" scroll-x>
      <view class="type-row">
        <view
          v-for="type in activityTypes"
          :key="type"
          class="filter-pill"
          :class="{ active: selectedType === type }"
          @click="setType(type)"
        >
          <text class="filter-text">{{ type === 'ALL' ? 'All' : formatType(type) }}</text>
        </view>
      </view>
    </scroll-view>

    <up-skeleton v-if="isLoading && !activities.length" rows="5" title :loading="true" />

    <view v-else-if="hasError && !activities.length" class="state-card">
      <text class="state-title">Could not load activities</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadActivities">Retry</up-button>
    </view>

    <view v-else-if="filteredActivities.length" class="list-wrap">
      <view
        v-for="activity in filteredActivities"
        :key="activity.id"
        class="activity-card"
        @click="openActivityDetail(activity)"
      >
        <view class="icon-container" :style="getActivityIconStyle(activity.type)">
          <up-icon :name="getActivityIcon(activity.type)" size="24" color="#ffffff" />
        </view>

        <view class="card-content">
          <view class="card-header">
            <text class="activity-title">{{ activity.title }}</text>
            <view class="type-badge" :style="getActivityBadgeStyle(activity.type)">
              <text class="badge-text">{{ formatType(activity.type) }}</text>
            </view>
          </view>

          <view class="meta-row">
            <up-icon name="calendar" size="14" color="#666666" />
            <text class="activity-meta">Registration: {{ formatRegistrationDate(activity) }}</text>
          </view>

          <view class="meta-row">
            <up-icon name="account" size="14" color="#666666" />
            <text class="activity-meta">
              Capacity {{ activity.registration_mode === 'TEAM' ? `${activity.confirmed_team_count ?? 0} / ${activity.max_teams ?? 'Unlimited'} teams` : activity.max_participants || 'Unlimited' }}
              <text class="capacity-text">
                · Waitlist {{ activity.has_waitlist ? activity.registration_mode === 'TEAM' ? `${activity.waitlisted_team_count ?? 0} / ${activity.max_waitlisted_teams ?? 'Unlimited'} teams` : activity.waitlist_max ?? 'Open' : 'None' }}
              </text>
            </text>
          </view>

        </view>
      </view>
    </view>

    <up-empty v-else mode="list" text="No activities for this type" />

    <up-tabbar
      :value="0"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      activeColor="#E63946"
      @change="handleTabChange"
    >
      <up-tabbar-item text="Activity" icon="list-dot" :name="0" />
      <up-tabbar-item text="Progress" icon="clock" :name="1" />
      <up-tabbar-item v-if="showPresidentTab" text="Manage" icon="setting" :name="3" />
      <up-tabbar-item text="Profile" icon="account" :name="2" />
    </up-tabbar>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.activity-list-page {
  min-height: 100vh;
  padding: $container-margin;
  padding-bottom: 80px;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  background: $background;
}

.brand-bar {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 4rpx 0;
}

.brand-logo {
  width: 52rpx;
  height: 52rpx;
  border-radius: 14rpx;
  box-shadow: 0 6rpx 14rpx rgba(230, 57, 70, 0.16);
}

.brand-name {
  color: $text-primary;
  font-family: $font-family;
  font-size: 30rpx;
  font-weight: 800;
  line-height: 1.1;
}

.brand-copy {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.brand-tagline {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  line-height: $body-md-line;
  color: $text-secondary;
}

.type-scroll {
  width: 100%;
  white-space: nowrap;
  margin-bottom: $spacing-md;
}

.type-row {
  display: inline-flex;
  gap: $spacing-xs;
  padding: $spacing-base 0;
}

.filter-pill {
  padding: $spacing-xs $spacing-md;
  border-radius: $radius-full;
  background: $surface-container;
  transition: all 0.2s ease;

  &.active {
    background: $sunset-gradient;
    box-shadow: $shadow-interactive;
  }
}

.filter-text {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  color: $text-secondary;

  .filter-pill.active & {
    color: $text-on-primary;
  }
}

.list-wrap {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
}

.activity-card {
  background: $surface-container-lowest;
  border-radius: $radius-md;
  padding: $spacing-md;
  display: flex;
  flex-direction: row;
  gap: $spacing-sm;
  box-shadow: $shadow-ambient;
  transition: transform 0.2s ease, box-shadow 0.2s ease;

  &:active {
    transform: scale(0.98);
    box-shadow: 0 5px 10px rgba(0, 0, 0, 0.08);
  }
}

.icon-container {
  width: 48px;
  height: 48px;
  border-radius: $radius-md;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.card-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: $spacing-xs;
}

.activity-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  line-height: $h3-line;
  color: $text-primary;
  flex: 1;
}

.type-badge {
  padding: 4px 12px;
  border-radius: $radius-full;
  flex-shrink: 0;
}

.badge-text {
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-sm-weight;
  line-height: $label-sm-line;
}

.meta-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.activity-meta {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  line-height: $body-md-line;
  color: $text-secondary;
}

.capacity-text {
  color: $outline;
  font-size: $label-bold-size;
}

.state-card {
  background: $surface-container-lowest;
  border-radius: $radius-md;
  padding: $spacing-lg;
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  box-shadow: $shadow-ambient;
  align-items: center;
  text-align: center;
}

.state-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  line-height: $h3-line;
  color: $text-primary;
}

.state-message {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  line-height: $body-md-line;
  color: $text-secondary;
}
</style>
