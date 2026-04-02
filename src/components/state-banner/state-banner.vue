<script setup lang="ts">
withDefaults(
  defineProps<{
    tone?: 'info' | 'success' | 'warning' | 'danger'
    title: string
    message?: string
  }>(),
  {
    tone: 'info',
    message: '',
  },
);
</script>

<template>
  <view :class="['state-banner', `state-banner--${tone}`]">
    <view class="state-banner__copy">
      <text class="state-banner__title">{{ title }}</text>
      <text v-if="message" class="state-banner__message">{{ message }}</text>
    </view>
    <view v-if="$slots.action" class="state-banner__action">
      <slot name="action" />
    </view>
  </view>
</template>

<style scoped>
.state-banner {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 24rpx;
  border-radius: var(--ds-radius-lg);
  border: 2rpx solid var(--ds-border);
  background: var(--ds-card);
  box-shadow: var(--ds-shadow-sm);
}

.state-banner--info {
  border-color: rgba(220, 38, 38, 0.18);
  background: rgba(220, 38, 38, 0.05);
}

.state-banner--success {
  border-color: rgba(34, 197, 94, 0.18);
  background: rgba(34, 197, 94, 0.06);
}

.state-banner--warning {
  border-color: rgba(245, 158, 11, 0.18);
  background: rgba(245, 158, 11, 0.08);
}

.state-banner--danger {
  border-color: rgba(220, 38, 38, 0.18);
  background: rgba(220, 38, 38, 0.06);
}

.state-banner__copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.state-banner__title {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.state-banner__message {
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
}
</style>
