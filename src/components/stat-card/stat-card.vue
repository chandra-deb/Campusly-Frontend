<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    value: string | number
    hint?: string
    accent?: boolean
  }>(),
  {
    hint: '',
    accent: false,
  },
);
</script>

<template>
  <app-card :variant="accent ? 'featured' : 'default'" padding="md">
    <view class="stat-card">
      <text class="stat-card__label">{{ label }}</text>
      <text class="stat-card__value">{{ value }}</text>
      <text v-if="hint" class="stat-card__hint">{{ hint }}</text>
    </view>
  </app-card>
</template>

<style scoped>
.stat-card {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.stat-card__label {
  font-size: 22rpx;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--ds-muted-foreground);
  font-family: var(--ds-font-mono);
}

.stat-card__value {
  font-size: 52rpx;
  line-height: 1;
  color: var(--ds-foreground);
  font-weight: 700;
}

.stat-card__hint {
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
}
</style>
