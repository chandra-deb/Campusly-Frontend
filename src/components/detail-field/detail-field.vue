<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    value?: string | number | null
    placeholder?: string
  }>(),
  {
    value: null,
    placeholder: '—',
  },
);
</script>

<template>
  <view class="df">
    <text class="df__label">{{ label }}</text>
    <view class="df__value-row">
      <text v-if="value !== null && value !== ''" class="df__value">{{ value }}</text>
      <text v-else class="df__placeholder">{{ placeholder }}</text>
      <slot name="end" />
    </view>
  </view>
</template>

<style scoped>
.df {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  padding: 18rpx 0;
  border-bottom: 1rpx solid var(--ds-border);
}

.df:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.df:first-child {
  padding-top: 0;
}

.df__label {
  font-size: 22rpx;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ds-muted-foreground);
  font-family: var(--ds-font-mono);
}

.df__value-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.df__value {
  font-size: 28rpx;
  font-weight: 500;
  color: var(--ds-foreground);
  line-height: 1.35;
  flex: 1;
  min-width: 0;
}

.df__placeholder {
  font-size: 28rpx;
  color: var(--ds-muted-foreground);
}
</style>
