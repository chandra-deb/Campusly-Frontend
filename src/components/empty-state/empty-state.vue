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
      <text class="empty-state__title">{{ title }}</text>
      <text v-if="message" class="empty-state__message">{{ message }}</text>
      <view v-if="$slots.action" class="empty-state__action">
        <slot name="action" />
      </view>
    </view>
  </app-card>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.empty-state__title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.empty-state__message {
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
}

.empty-state__action {
  margin-top: 8rpx;
}
</style>
