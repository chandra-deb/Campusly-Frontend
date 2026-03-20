<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';

interface ProgressStep {
  id: string;
  label: string;
  done: boolean;
}

const activityTitle = ref('Activity Progress');

const steps = ref<ProgressStep[]>([
  { id: 's1', label: 'Registration verified', done: true },
  { id: 's2', label: 'Attendance marked', done: true },
  { id: 's3', label: 'Task submission', done: false },
  { id: 's4', label: 'Mentor review', done: false },
]);

onLoad((query) => {
  if (query?.title && typeof query.title === 'string') {
    activityTitle.value = decodeURIComponent(query.title);
  }
});
</script>

<template>
  <view class="progress-detail-page">
    <text class="page-title">{{ activityTitle }}</text>
    <text class="page-subtitle">Progress detail for this registered activity.</text>

    <view class="step-list">
      <view v-for="step in steps" :key="step.id" class="step-item">
        <view class="step-row">
          <text class="step-label">{{ step.label }}</text>
          <up-tag :text="step.done ? 'Done' : 'Pending'" :type="step.done ? 'success' : 'warning'" size="mini" plain />
        </view>
      </view>
    </view>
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
</style>
