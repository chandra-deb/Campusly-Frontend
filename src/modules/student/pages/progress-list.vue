<script setup lang="ts">
import { computed, ref } from 'vue';
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import {
  getRegisteredActivityProgressList,
  type RegisteredActivityProgressSummary,
} from '@/app/data/repositories/student-activities.repository';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { usePresidentShortcutTab } from '../composables/use-president-shortcut-tab';

const registeredActivities = ref<RegisteredActivityProgressSummary[]>([]);
const isLoading = ref(false);
const errorMessage = ref('');
const { isVisible: showPresidentTab, refresh: refreshPresidentShortcut } = usePresidentShortcutTab();
const hasError = computed(() => Boolean(errorMessage.value));

async function loadProgressList(stopRefresh = false) {
  if (isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }

    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    registeredActivities.value = await getRegisteredActivityProgressList();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load progress list';
  } finally {
    isLoading.value = false;

    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

function openProgressDetail(activity: RegisteredActivityProgressSummary) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_PROGRESS_DETAIL)}?activityId=${activity.activityId}&title=${encodeURIComponent(activity.title)}`,
  });
}

function formatType(type: string): string {
  switch (type) {
    case 'GENERAL':
      return 'General';
    case 'WORKSHOP':
      return 'Workshop';
    case 'COMPETITION':
      return 'Competition';
    case 'SEMINAR':
      return 'Seminar';
    case 'VOLUNTEER':
      return 'Volunteer';
    default:
      return type;
  }
}

onShow(() => {
  refreshPresidentShortcut();
  void loadProgressList();
});

onPullDownRefresh(() => {
  void loadProgressList(true);
});

function handleTabChange(tabIndex: number | string) {
  if (tabIndex === 0 || tabIndex === '0') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_HOME),
    });
    return;
  }

  if (tabIndex === 1 || tabIndex === '1') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_BROWSE),
    });
    return;
  }

  if (tabIndex === 2 || tabIndex === '2') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_ME),
    });
    return;
  }

  if (tabIndex === 3 || tabIndex === '3') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST),
    });
    return;
  }
}
</script>

<template>
  <view class="progress-list-page">
    <text class="page-title">My Progress</text>
    <text class="page-subtitle">Only registered activities are shown here.</text>

    <up-skeleton v-if="isLoading && !registeredActivities.length" rows="5" title :loading="true" />

    <view v-else-if="hasError && !registeredActivities.length" class="state-card">
      <text class="state-title">Could not load progress</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadProgressList">Retry</up-button>
    </view>

    <view v-else-if="registeredActivities.length" class="list-wrap">
      <view v-for="activity in registeredActivities" :key="activity.activityId" class="progress-card" @click="openProgressDetail(activity)">
        <view class="progress-head">
          <view class="title-row">
            <text class="activity-title">{{ activity.title }}</text>
            <text v-if="activity.roleLabel" class="role-pill">{{ activity.roleLabel }}</text>
          </view>
          <up-tag :text="formatType(activity.type)" type="success" size="mini" plain />
        </view>
        <text class="progress-meta">Progress: {{ activity.completedSteps }}/{{ activity.totalSteps }} ({{ activity.percentage }}%)</text>
        <up-button size="mini" type="primary" @click.stop="openProgressDetail(activity)">Open Progress</up-button>
      </view>
    </view>

    <up-empty v-else mode="list" text="No registered activities yet" />

    <up-tabbar
      :value="4"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      activeColor="#E63946"
      @change="handleTabChange"
    >
      <up-tabbar-item text="Home" icon="list-dot" :name="0" />
      <up-tabbar-item text="Activities" icon="grid" :name="1" />
      <up-tabbar-item text="Progress" icon="clock" :name="4" />
      <up-tabbar-item v-if="showPresidentTab" text="Manage" icon="setting" :name="3" />
      <up-tabbar-item text="Me" icon="account" :name="2" />
    </up-tabbar>
  </view>
</template>

<style scoped>
.progress-list-page {
  min-height: 100vh;
  padding: calc(28rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 28rpx calc(160rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  background: #f3f7fb;
  box-sizing: border-box;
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

.title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx;
  min-width: 0;
  flex: 1;
}

.activity-title {
  font-size: 30rpx;
  font-weight: 600;
  color: #1e293b;
  overflow-wrap: anywhere;
}

.role-pill {
  display: inline-flex;
  align-items: center;
  flex-shrink: 1;
  max-width: 100%;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: #fff1e9;
  color: #a34418;
  font-size: 20rpx;
  font-weight: 700;
  line-height: 1.4;
  overflow-wrap: anywhere;
  white-space: normal;
}

.progress-meta {
  font-size: 24rpx;
  color: #475569;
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
</style>
