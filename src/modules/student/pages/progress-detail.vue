<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { getActivityAttendanceProgress } from '@/app/data/api/activities.api';
import type {
  AttendanceProgressResponse,
  AttendanceSessionProgress,
} from '@/app/data/models/activity.models';

const activityId = ref<number | null>(null);
const pageTitle = ref('Activity Progress');
const isLoading = ref(false);
const errorMessage = ref('');
const progress = ref<AttendanceProgressResponse | null>(null);

const hasError = computed(() => Boolean(errorMessage.value));
const hasData = computed(() => Boolean(progress.value));
const sessions = computed(() => progress.value?.sessions ?? []);

const completionPercentage = computed(() => {
  if (!progress.value || progress.value.total_sessions <= 0) {
    return 0;
  }

  return Math.round((progress.value.completed_sessions / progress.value.total_sessions) * 100);
});

function parseActivityId(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return null;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return parsed;
}

function sessionStatus(session: AttendanceSessionProgress): 'success' | 'warning' | 'info' {
  if (session.is_complete) {
    return 'success';
  }

  if (session.attended_windows > 0) {
    return 'warning';
  }

  return 'info';
}

function sessionStatusText(session: AttendanceSessionProgress): string {
  if (session.is_complete) {
    return 'Complete';
  }

  if (session.attended_windows > 0) {
    return 'Partial';
  }

  return 'Not Started';
}

function formatSessionName(session: AttendanceSessionProgress): string {
  const fallback = `Session ${session.session_number}`;
  const candidate = session.start_time ?? session.session_date;

  if (!candidate) {
    return fallback;
  }

  const timestamp = Date.parse(candidate);
  if (Number.isNaN(timestamp)) {
    return fallback;
  }

  const date = new Date(timestamp);
  const formatted = `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
  return `${fallback} - ${formatted}`;
}

async function loadProgress(stopRefresh = false) {
  if (!activityId.value) {
    errorMessage.value = 'Invalid activity ID';
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  if (isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    const response = await getActivityAttendanceProgress(activityId.value);
    progress.value = response;
    pageTitle.value = response.activity_title || pageTitle.value;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load progress detail';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

onLoad((query) => {
  const parsedActivityId = parseActivityId(query?.activityId);
  activityId.value = parsedActivityId;

  if (query?.title && typeof query.title === 'string') {
    pageTitle.value = decodeURIComponent(query.title);
  }

  void loadProgress();
});

onPullDownRefresh(() => {
  void loadProgress(true);
});
</script>

<template>
  <view class="progress-detail-page">
    <text class="page-title">{{ pageTitle }}</text>
    <text class="page-subtitle">Session-by-session attendance progress.</text>

    <up-skeleton v-if="isLoading && !hasData" rows="6" title :loading="true" />

    <view v-else-if="hasError && !hasData" class="state-card">
      <text class="state-title">Could not load detail</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadProgress">Retry</up-button>
    </view>

    <view v-else-if="hasData" class="content-wrap">
      <view class="summary-card">
        <text class="summary-title">{{ progress?.completed_sessions }}/{{ progress?.total_sessions }} Sessions Completed</text>
        <text class="summary-meta">Windows: {{ progress?.attended_windows }}/{{ progress?.total_windows }}</text>
        <text class="summary-meta">Completion: {{ completionPercentage }}%</text>
      </view>

      <view class="step-list">
        <view v-for="session in sessions" :key="session.session_id" class="step-item">
          <view class="step-row">
            <text class="step-label">{{ formatSessionName(session) }}</text>
            <up-tag :text="sessionStatusText(session)" :type="sessionStatus(session)" size="mini" plain />
          </view>
          <text class="step-meta">Windows attended: {{ session.attended_windows }}/{{ session.total_windows }}</text>
        </view>
      </view>
    </view>

    <up-empty v-else mode="list" text="No progress detail available" />
  </view>
</template>

<style scoped>
.progress-detail-page {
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

.content-wrap {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.summary-card {
  background: #fff;
  border-radius: 18rpx;
  padding: 22rpx;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  box-shadow: 0 8rpx 20rpx rgba(15, 23, 42, 0.07);
}

.summary-title {
  font-size: 30rpx;
  font-weight: 700;
  color: #0f172a;
}

.summary-meta {
  font-size: 24rpx;
  color: #475569;
}

.step-list {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.step-item {
  background: #fff;
  border-radius: 16rpx;
  padding: 18rpx 20rpx;
  box-shadow: 0 8rpx 20rpx rgba(15, 23, 42, 0.06);
}

.step-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12rpx;
}

.step-label {
  font-size: 28rpx;
  color: #1e293b;
}

.step-meta {
  font-size: 22rpx;
  color: #64748b;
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
