<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    message?: string
    tone?: 'warning' | 'danger' | 'info'
    clickable?: boolean
  }>(),
  {
    message: '',
    tone: 'warning',
    clickable: false,
  },
);

defineEmits<{
  click: [event: Event]
}>();
</script>

<template>
  <view
    :class="['ar', `ar--${tone}`, clickable && 'ar--clickable']"
    :hover-class="clickable ? 'ar--pressed' : ''"
    :hover-stay-time="80"
    @click="clickable ? $emit('click', $event) : undefined"
  >
    <view :class="['ar__indicator', `ar__indicator--${tone}`]" />
    <view class="ar__body">
      <text class="ar__title">{{ title }}</text>
      <text v-if="message" class="ar__message">{{ message }}</text>
    </view>
    <view v-if="clickable" class="ar__chevron">
      <up-icon name="arrow-right" size="14" color="var(--ds-muted-foreground)" />
    </view>
  </view>
</template>

<style scoped>
.ar {
  display: flex;
  align-items: center;
  gap: 20rpx;
  padding: 24rpx 24rpx;
  background: var(--ds-card);
  border-bottom: 1rpx solid var(--ds-border);
}

.ar:first-child {
  border-radius: var(--ds-radius-lg) var(--ds-radius-lg) 0 0;
}

.ar:last-child {
  border-bottom: none;
  border-radius: 0 0 var(--ds-radius-lg) var(--ds-radius-lg);
}

.ar:only-child {
  border-radius: var(--ds-radius-lg);
}

.ar--clickable {
  cursor: pointer;
}

.ar--pressed {
  background: var(--ds-muted);
}

.ar__indicator {
  width: 8rpx;
  height: 44rpx;
  border-radius: 4rpx;
  flex-shrink: 0;
}

.ar__indicator--warning { background: #f59e0b; }
.ar__indicator--danger { background: #dc2626; }
.ar__indicator--info { background: var(--ds-accent); }

.ar__body {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  flex: 1;
  min-width: 0;
}

.ar__title {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ds-foreground);
  line-height: 1.25;
}

.ar__message {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
  line-height: 1.3;
}

.ar__chevron {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}
</style>
