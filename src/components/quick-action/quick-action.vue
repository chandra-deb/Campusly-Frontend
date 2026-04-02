<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    hint?: string
    variant?: 'default' | 'accent'
  }>(),
  {
    hint: '',
    variant: 'default',
  },
);

defineEmits<{
  click: [event: Event]
}>();
</script>

<template>
  <view
    :class="['qa', `qa--${variant}`]"
    hover-class="qa--pressed"
    :hover-stay-time="80"
    @click="$emit('click', $event)"
  >
    <view class="qa__body">
      <text class="qa__label">{{ label }}</text>
      <text v-if="hint" class="qa__hint">{{ hint }}</text>
    </view>
    <view class="qa__arrow">
      <up-icon name="arrow-right" size="14" :color="variant === 'accent' ? 'var(--ds-accent)' : 'var(--ds-muted-foreground)'" />
    </view>
  </view>
</template>

<style scoped>
.qa {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 28rpx 28rpx;
  background: var(--ds-card);
  border: 2rpx solid var(--ds-border);
  border-radius: var(--ds-radius-lg);
  gap: 20rpx;
  cursor: pointer;
  box-shadow: var(--ds-shadow-sm);
}

.qa--accent {
  border-color: rgba(220, 38, 38, 0.18);
  background: rgba(220, 38, 38, 0.03);
}

.qa--pressed {
  background: var(--ds-muted);
}

.qa__body {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  flex: 1;
  min-width: 0;
}

.qa__label {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ds-foreground);
}

.qa--accent .qa__label {
  color: var(--ds-accent);
}

.qa__hint {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
}

.qa__arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
</style>
