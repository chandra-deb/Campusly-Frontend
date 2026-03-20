<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const activityId = ref<number | null>(null);
const source = ref('wechat-qr');
const tokenPresent = ref(false);
const confirmedAt = ref(new Date().toLocaleString());

const confirmationMessage = computed(() =>
  activityId.value
    ? `Attendance entry recorded for activity #${activityId.value}.`
    : 'Attendance entry recorded.',
);

function getStringParam(query: Record<string, unknown>, key: string): string {
  const value = query[key];
  return typeof value === 'string' ? value : '';
}

function goToProgressList() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST),
  });
}

function goToActivities() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
  });
}

onLoad((query = {}) => {
  const safeQuery = query as Record<string, unknown>;

  const parsed = Number.parseInt(getStringParam(safeQuery, 'activityId'), 10);
  activityId.value = Number.isFinite(parsed) ? parsed : null;

  const parsedSource = getStringParam(safeQuery, 'source');
  source.value = parsedSource || 'wechat-qr';

  tokenPresent.value = Boolean(getStringParam(safeQuery, 'token'));
  confirmedAt.value = new Date().toLocaleString();
});
</script>

<template>
  <view class="attendance-confirmation-page">
    <view class="confirm-card">
      <up-icon name="checkmark-circle-fill" color="#16a34a" size="56" />
      <text class="confirm-title">Attendance Confirmed</text>
      <text class="confirm-message">{{ confirmationMessage }}</text>

      <view class="meta-list">
        <text class="meta-item">Source: {{ source }}</text>
        <text class="meta-item">Token Included: {{ tokenPresent ? 'Yes' : 'No' }}</text>
        <text class="meta-item">Confirmed At: {{ confirmedAt }}</text>
      </view>

      <up-button type="primary" @click="goToProgressList">Open My Progress</up-button>
      <up-button plain @click="goToActivities">Back to Activities</up-button>
    </view>
  </view>
</template>

<style scoped>
.attendance-confirmation-page {
  min-height: 100vh;
  padding: 28rpx;
  background: linear-gradient(180deg, #f0fdf4 0%, #ecfeff 100%);
}

.confirm-card {
  background: #fff;
  border-radius: 20rpx;
  padding: 28rpx;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  align-items: flex-start;
  box-shadow: 0 10rpx 30rpx rgba(15, 23, 42, 0.08);
}

.confirm-title {
  font-size: 34rpx;
  font-weight: 700;
  color: #14532d;
}

.confirm-message {
  font-size: 25rpx;
  color: #166534;
}

.meta-list {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  background: #f8fafc;
  border-radius: 14rpx;
  padding: 16rpx;
}

.meta-item {
  font-size: 23rpx;
  color: #334155;
}
</style>
