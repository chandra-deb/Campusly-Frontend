<script setup lang="ts">
import { computed, ref } from 'vue';
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { getPublishedActivities } from '@/app/data/repositories/student-activities.repository';
import type { ActivitySummary, ActivityType } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const activityTypes: Array<ActivityType | 'ALL'> = ['ALL', 'GENERAL', 'WORKSHOP', 'COMPETITION'];

const selectedType = ref<ActivityType | 'ALL'>('ALL');
const isLoading = ref(false);
const errorMessage = ref('');

const activities = ref<ActivitySummary[]>([]);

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

function formatSchedule(activity: ActivitySummary): string {
  if (!activity.start_date) {
    return 'Date TBD';
  }

  const start = new Date(activity.start_date);
  if (Number.isNaN(start.getTime())) {
    return 'Date TBD';
  }

  return start.toLocaleString();
}

onShow(() => {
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
  }
}
</script>

<template>
  <view class="activity-list-page">
    <text class="page-title">Activity List</text>
    <text class="page-subtitle">Browse by activity type.</text>

    <scroll-view class="type-scroll" scroll-x>
      <view class="type-row">
        <up-button
          v-for="type in activityTypes"
          :key="type"
          :type="selectedType === type ? 'primary' : 'info'"
          size="small"
          :plain="selectedType !== type"
          @click="setType(type)"
        >
          {{ type }}
        </up-button>
      </view>
    </scroll-view>

    <up-skeleton v-if="isLoading && !activities.length" rows="5" title :loading="true" />

    <view v-else-if="hasError && !activities.length" class="state-card">
      <text class="state-title">Could not load activities</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadActivities">Retry</up-button>
    </view>

    <view v-else-if="filteredActivities.length" class="list-wrap">
      <view v-for="activity in filteredActivities" :key="activity.id" class="activity-card" @click="openActivityDetail(activity)">
        <view class="activity-head">
          <text class="activity-title">{{ activity.title }}</text>
          <up-tag :text="formatType(activity.type)" type="primary" size="mini" plain />
        </view>
        <text class="activity-meta">{{ formatSchedule(activity) }} - {{ activity.location || 'Venue TBD' }}</text>
        <text class="activity-meta">{{ activity.current_participants }} joined</text>
      </view>
    </view>

    <up-empty v-else mode="list" text="No activities for this type" />

    <up-tabbar
      :value="0"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      activeColor="#1d4ed8"
      @change="handleTabChange"
    >
      <up-tabbar-item text="Activity" icon="list-dot" :name="0" />
      <up-tabbar-item text="Progress" icon="clock" :name="1" />
      <up-tabbar-item text="Profile" icon="account" :name="2" />
    </up-tabbar>
  </view>
</template>

<style scoped>
.activity-list-page {
  min-height: 100vh;
  padding: 28rpx;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  background: #f3f7fb;
}

.page-title {
  font-size: 38rpx;
  font-weight: 700;
  color: #0f172a;
}

.page-subtitle {
  font-size: 24rpx;
  color: #64748b;
}

.type-scroll {
  width: 100%;
  white-space: nowrap;
}

.type-row {
  display: inline-flex;
  gap: 12rpx;
  padding: 6rpx 2rpx;
}

.list-wrap {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.activity-card {
  background: #fff;
  border-radius: 18rpx;
  padding: 22rpx;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.07);
}

.state-card {
  background: #fff;
  border-radius: 18rpx;
  padding: 24rpx;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.07);
}

.state-title {
  font-size: 30rpx;
  font-weight: 600;
  color: #1e293b;
}

.state-message {
  font-size: 24rpx;
  color: #64748b;
}

.activity-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10rpx;
}

.activity-title {
  font-size: 30rpx;
  font-weight: 600;
  color: #1e293b;
}

.activity-meta {
  font-size: 24rpx;
  color: #475569;
}
</style>
