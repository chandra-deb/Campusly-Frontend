<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';

const isResolving = ref(true);
const errorMessage = ref('');

function normalizeParamValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value)) {
    const first = value[0];
    return typeof first === 'string' ? first : '';
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return '';
}

function buildQueryString(query: Record<string, unknown>): string {
  const params = new URLSearchParams();

  Object.entries(query).forEach(([key, value]) => {
    const normalized = normalizeParamValue(value);
    if (normalized) {
      params.set(key, normalized);
    }
  });

  return params.toString();
}

function goToActivities() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
  });
}

onLoad((query = {}) => {
  const safeQuery = query as Record<string, unknown>;
  const queryString = buildQueryString(safeQuery);

  if (!queryString) {
    isResolving.value = false;
    errorMessage.value = 'Invalid QR link. Missing attendance parameters.';
    return;
  }

  uni.redirectTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE)}?${queryString}`,
  });
});
</script>

<template>
  <view class="attendance-entry-page">
    <up-loading-page :loading="isResolving" loading-text="Processing attendance link" />

    <view v-if="!isResolving && errorMessage" class="state-card">
      <text class="state-title">Unable to process QR link</text>
      <text class="state-message">{{ errorMessage }}</text>
      <up-button type="primary" @click="goToActivities">Open Activities</up-button>
    </view>
  </view>
</template>

<style scoped>
.attendance-entry-page {
  min-height: 100vh;
  padding: 28rpx;
  background: #f3f7fb;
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
