<script setup lang="ts">
withDefaults(
  defineProps<{
    pulse?: boolean
    /** start: left in column layouts (avoids full-width stretch); center: for centered headers */
    align?: 'start' | 'center'
  }>(),
  {
    pulse: false,
    align: 'start',
  },
);
</script>

<template>
  <view :class="['section-label', align === 'center' && 'section-label--center']">
    <view :class="['section-label__dot', pulse && 'section-label__dot--pulse']" />
    <text class="section-label__text">
      <slot />
    </text>
  </view>
</template>

<style scoped>
/* Shrink-wrap: column flex defaults to align-items: stretch — without this the pill spans full width */
.section-label {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 12rpx;
  width: fit-content;
  max-width: 100%;
  box-sizing: border-box;
  border-radius: var(--ds-radius-pill);
  border: 2rpx solid rgba(220, 38, 38, 0.3);
  background: rgba(220, 38, 38, 0.05);
  padding: 10rpx 20rpx;
}

.section-label--center {
  align-self: center;
}

.section-label__dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: var(--ds-accent);
  flex-shrink: 0;
}

.section-label__dot--pulse {
  animation: ds-pulse 2s infinite;
}

.section-label__text {
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--ds-accent);
  line-height: 1.2;
}
</style>
