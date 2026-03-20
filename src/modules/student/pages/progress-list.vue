<script setup lang="ts">
import { ref } from 'vue';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

interface RegisteredActivity {
  id: string;
  title: string;
  type: string;
  completedSteps: number;
  totalSteps: number;
}

const registeredActivities = ref<RegisteredActivity[]>([
  {
    id: 'r1',
    title: 'Team Building Warmup',
    type: 'Workshop',
    completedSteps: 2,
    totalSteps: 5,
  },
  {
    id: 'r2',
    title: 'Communication Basics',
    type: 'Session',
    completedSteps: 4,
    totalSteps: 6,
  },
]);

function openProgressDetail(activity: RegisteredActivity) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_PROGRESS_DETAIL)}?activityId=${activity.id}&title=${encodeURIComponent(activity.title)}`,
  });
}

function handleTabChange(tabIndex: number | string) {
  if (tabIndex === 0 || tabIndex === '0') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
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
  <view class="progress-list-page">
    <text class="page-title">My Progress</text>
    <text class="page-subtitle">Only registered activities are shown here.</text>

    <view v-if="registeredActivities.length" class="list-wrap">
      <view v-for="activity in registeredActivities" :key="activity.id" class="progress-card" @click="openProgressDetail(activity)">
        <view class="progress-head">
          <text class="activity-title">{{ activity.title }}</text>
          <up-tag :text="activity.type" type="success" size="mini" plain />
        </view>
        <text class="progress-meta">Progress: {{ activity.completedSteps }}/{{ activity.totalSteps }}</text>
        <up-button size="mini" type="primary">Open Progress</up-button>
      </view>
    </view>

    <up-empty v-else mode="list" text="No registered activities yet" />

    <up-tabbar
      :value="1"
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
.progress-list-page {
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

.list-wrap {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.progress-card {
  background: #fff;
  border-radius: 18rpx;
  padding: 22rpx;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  box-shadow: 0 8rpx 24rpx rgba(15, 23, 42, 0.07);
}

.progress-head {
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

.progress-meta {
  font-size: 24rpx;
  color: #475569;
}
</style>
