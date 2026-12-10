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
    url: toPageUrl(APP_ROUTES.STUDENT_HOME),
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
    <view class="entry-gradient">
      <view v-if="isResolving" class="entry-loader">
        <view class="spinner" />
        <text class="entry-title">Checking Attendance</text>
        <text class="entry-subtitle">Processing attendance link...</text>
        <view class="shimmer-bar">
          <view class="shimmer-track" />
        </view>
      </view>

      <view v-if="!isResolving && errorMessage" class="entry-card error-card">
        <text class="entry-card-title">Unable to process QR link</text>
        <text class="entry-card-message">{{ errorMessage }}</text>
        <button class="gradient-btn" @click="goToActivities">Open Activities</button>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.attendance-entry-page {
  min-height: 100vh;
}

.entry-gradient {
  min-height: 100vh;
  background: $primary-gradient;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(#{$spacing-xl} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $spacing-xl calc(#{$spacing-xl} + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  box-sizing: border-box;
}

.entry-loader {
  text-align: center;
}

.spinner {
  width: 48px;
  height: 48px;
  border: 4px solid rgba(255, 255, 255, 0.25);
  border-top-color: $text-on-primary;
  border-radius: 50%;
  margin: 0 auto $spacing-lg;
  animation: spin 1s linear infinite;
}

.entry-title {
  display: block;
  color: $text-on-primary;
  font-size: $h2-size;
  font-weight: $h2-weight;
  margin-bottom: $spacing-xs;
}

.entry-subtitle {
  display: block;
  color: rgba(255, 255, 255, 0.75);
  font-size: $body-md-size;
  margin-bottom: 28px;
}

.shimmer-bar {
  width: 200px;
  height: 4px;
  background: rgba(255, 255, 255, 0.25);
  border-radius: $radius-full;
  margin: 0 auto;
  overflow: hidden;
}

.shimmer-track {
  width: 50%;
  height: 100%;
  background: $text-on-primary;
  border-radius: $radius-full;
  animation: shimmer 1.5s ease-in-out infinite;
}

.entry-card {
  background: $surface;
  border-radius: $radius-md;
  padding: $spacing-lg;
  box-shadow: $shadow-elevated;
  max-width: 400px;
  width: 100%;
  text-align: center;
}

.error-card {
  border-top: 4px solid $error;
}

.entry-card-title {
  display: block;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
  margin-bottom: $spacing-xs;
}

.entry-card-message {
  display: block;
  font-size: $body-md-size;
  color: $text-secondary;
  margin-bottom: $spacing-lg;
}

.gradient-btn {
  width: 100%;
  box-sizing: border-box;
  background: $button-gradient;
  color: $text-on-primary;
  border: none;
  border-radius: $radius-lg;
  padding: $spacing-md;
  font-size: $body-lg-size;
  font-weight: $body-lg-weight;
  box-shadow: $shadow-interactive;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@keyframes shimmer {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(300%); }
}
</style>
