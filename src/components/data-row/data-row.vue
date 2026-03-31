<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    hint?: string
    clickable?: boolean
  }>(),
  {
    subtitle: '',
    hint: '',
    clickable: false,
  },
);

defineEmits<{
  click: [event: Event]
}>();
</script>

<template>
  <view
    :class="['dr', clickable && 'dr--clickable']"
    :hover-class="clickable ? 'dr--pressed' : ''"
    :hover-stay-time="80"
    @click="clickable ? $emit('click', $event) : undefined"
  >
    <view class="dr__body">
      <view class="dr__main">
        <text class="dr__title">{{ title }}</text>
        <text v-if="subtitle" class="dr__subtitle">{{ subtitle }}</text>
        <text v-if="hint" class="dr__hint">{{ hint }}</text>
      </view>
      <view class="dr__end">
        <slot name="end" />
        <view v-if="clickable" class="dr__chevron">
          <up-icon name="arrow-right" size="14" color="var(--ds-muted-foreground)" />
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.dr {
  padding: 28rpx 28rpx;
  background: var(--ds-card);
  border-bottom: 1rpx solid var(--ds-border);
}

.dr:first-child {
  border-radius: var(--ds-radius-lg) var(--ds-radius-lg) 0 0;
}

.dr:last-child {
  border-bottom: none;
  border-radius: 0 0 var(--ds-radius-lg) var(--ds-radius-lg);
}

.dr:only-child {
  border-radius: var(--ds-radius-lg);
}

.dr--clickable {
  cursor: pointer;
}

.dr--pressed {
  background: var(--ds-muted);
}

.dr__body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.dr__main {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  flex: 1;
  min-width: 0;
}

.dr__title {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ds-foreground);
  line-height: 1.25;
}

.dr__subtitle {
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
  line-height: 1.3;
}

.dr__hint {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
  margin-top: 2rpx;
}

.dr__end {
  display: flex;
  align-items: center;
  gap: 14rpx;
  flex-shrink: 0;
}

.dr__chevron {
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
