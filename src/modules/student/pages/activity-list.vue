<script setup lang="ts">
import { computed, ref } from 'vue';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

type ActivityType = 'Workshop' | 'Session' | 'Sports' | 'Community';

interface ActivityItem {
  id: string;
  title: string;
  type: ActivityType;
  time: string;
  location: string;
}

const activityTypes: Array<ActivityType | 'All'> = ['All', 'Workshop', 'Session', 'Sports', 'Community'];

const selectedType = ref<ActivityType | 'All'>('All');

const activities = ref<ActivityItem[]>([
  {
    id: 'a1',
    title: 'Team Building Warmup',
    type: 'Workshop',
    time: '09:00 AM',
    location: 'Hall A',
  },
  {
    id: 'a2',
    title: 'Communication Basics',
    type: 'Session',
    time: '11:00 AM',
    location: 'Room 2',
  },
  {
    id: 'a3',
    title: 'Campus Relay Practice',
    type: 'Sports',
    time: '03:00 PM',
    location: 'Main Ground',
  },
  {
    id: 'a4',
    title: 'Community Clean-up Prep',
    type: 'Community',
    time: '04:30 PM',
    location: 'Lab 1',
  },
]);

const filteredActivities = computed(() => {
  if (selectedType.value === 'All') {
    return activities.value;
  }

  return activities.value.filter((item) => item.type === selectedType.value);
});

function setType(type: ActivityType | 'All') {
  selectedType.value = type;
}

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

    <view v-if="filteredActivities.length" class="list-wrap">
      <view v-for="activity in filteredActivities" :key="activity.id" class="activity-card">
        <view class="activity-head">
          <text class="activity-title">{{ activity.title }}</text>
          <up-tag :text="activity.type" type="primary" size="mini" plain />
        </view>
        <text class="activity-meta">{{ activity.time }} - {{ activity.location }}</text>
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
