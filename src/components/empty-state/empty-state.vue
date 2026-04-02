<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    message?: string
  }>(),
  {
    message: '',
  },
);
</script>

<template>
  <app-card variant="default" padding="md">
    <view class="empty-state">
      <view class="empty-state__ornament" aria-hidden="true">
        <view class="empty-state__ornament-ring">
          <view class="empty-state__ornament-core" />
        </view>
      </view>

      <view class="empty-state__content">
        <text class="empty-state__title">{{ title }}</text>
        <text v-if="message" class="empty-state__message">{{ message }}</text>
      </view>

      <view v-if="$slots.action" class="empty-state__action">
        <view class="empty-state__action-shell">
          <slot name="action" />
        </view>
      </view>
    </view>
  </app-card>
</template>

<style scoped lang="scss">
.empty-state {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.empty-state__ornament {
  display: inline-flex;
}

.empty-state__ornament-ring {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 88rpx;
  height: 88rpx;
  border-radius: 28rpx;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.92), rgba(241, 245, 249, 0.82)),
    linear-gradient(135deg, rgba(220, 38, 38, 0.14), rgba(248, 113, 113, 0.18));
  border: 2rpx solid rgba(255, 255, 255, 0.72);
  box-shadow:
    inset 0 1px 0 rgba(255, 255, 255, 0.9),
    0 14rpx 32rpx rgba(15, 23, 42, 0.08);
}

.empty-state__ornament-core {
  width: 28rpx;
  height: 28rpx;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
  box-shadow:
    0 8rpx 18rpx rgba(220, 38, 38, 0.22),
    0 0 0 10rpx rgba(220, 38, 38, 0.08);
}

.empty-state__content {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.empty-state__title {
  font-size: 44rpx;
  font-weight: 700;
  line-height: 1.08;
  letter-spacing: -0.02em;
  color: var(--ds-foreground);
}

.empty-state__message {
  max-width: 540rpx;
  font-size: 27rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.empty-state__action {
  margin-top: 8rpx;
}

.empty-state__action-shell {
  padding-top: 24rpx;
  border-top: 2rpx solid rgba(15, 23, 42, 0.06);
}

@media (min-width: 960px) {
  .empty-state {
    gap: 28rpx;
  }

  .empty-state__title {
    font-size: 48rpx;
  }
}
</style>
