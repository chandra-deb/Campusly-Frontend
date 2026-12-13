<script setup lang="ts">
withDefaults(
  defineProps<{
    show: boolean;
    title?: string;
    subtitle?: string;
    closeable?: boolean;
  }>(),
  {
    title: '',
    subtitle: '',
    closeable: true,
  },
);

const emit = defineEmits<{
  (event: 'close'): void;
}>();
</script>

<template>
  <up-popup
    :show="show"
    mode="bottom"
    round="28"
    :closeable="false"
    :safe-area-inset-bottom="true"
    @close="emit('close')"
  >
    <view class="chat-sheet">
      <view class="chat-sheet__grabber" />
      <view v-if="title" class="chat-sheet__head">
        <view class="chat-sheet__copy">
          <text class="chat-sheet__title">{{ title }}</text>
          <text v-if="subtitle" class="chat-sheet__subtitle">{{ subtitle }}</text>
        </view>
        <view v-if="closeable" class="chat-sheet__close" @click="emit('close')">
          <up-icon name="close" color="#71717a" size="18" />
        </view>
      </view>
      <slot />
    </view>
  </up-popup>
</template>

<style scoped lang="scss">
.chat-sheet {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  padding: 18rpx 28rpx calc(28rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: #ffffff;
  box-sizing: border-box;
}

.chat-sheet__grabber {
  align-self: center;
  width: 72rpx;
  height: 8rpx;
  border-radius: 8rpx;
  background: #e4e4e7;
}

.chat-sheet__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
}

.chat-sheet__copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  min-width: 0;
}

.chat-sheet__title {
  font-size: 36rpx;
  line-height: 1.25;
  font-weight: 800;
  color: #18181b;
}

.chat-sheet__subtitle {
  font-size: 24rpx;
  line-height: 1.45;
  color: #71717a;
}

.chat-sheet__close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56rpx;
  height: 56rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #f4f4f5;
}
</style>
