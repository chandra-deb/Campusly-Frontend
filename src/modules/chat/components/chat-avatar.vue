<script setup lang="ts">
import { computed } from 'vue';
import { avatarColor, initials } from '../utils/chat-text';

const props = withDefaults(
  defineProps<{
    name: string;
    seed?: string;
    size?: number;
    agent?: boolean;
    group?: boolean;
    ring?: boolean;
  }>(),
  {
    seed: '',
    size: 84,
    agent: false,
    group: false,
    ring: false,
  },
);

const style = computed(() => {
  if (props.agent) {
    return {
      width: `${props.size}rpx`,
      height: `${props.size}rpx`,
      borderRadius: `${Math.round(props.size * 0.34)}rpx`,
      fontSize: `${Math.round(props.size * 0.4)}rpx`,
    };
  }
  return {
    width: `${props.size}rpx`,
    height: `${props.size}rpx`,
    borderRadius: props.group ? `${Math.round(props.size * 0.32)}rpx` : '50%',
    fontSize: `${Math.round(props.size * 0.34)}rpx`,
    background: avatarColor(props.seed || props.name),
  };
});
</script>

<template>
  <view
    class="chat-avatar"
    :class="{ 'chat-avatar--agent': agent, 'chat-avatar--ring': ring }"
    :style="style"
  >
    <text v-if="agent" class="chat-avatar__spark">✦</text>
    <text v-else class="chat-avatar__text">{{ initials(name) }}</text>
    <view v-if="agent" class="chat-avatar__badge" />
  </view>
</template>

<style scoped lang="scss">
.chat-avatar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: #ffffff;
  font-weight: 800;
  letter-spacing: 0.5rpx;
  box-shadow: 0 6rpx 16rpx rgba(24, 24, 27, 0.12);
}

.chat-avatar--agent {
  background: linear-gradient(145deg, #5b4bd6 0%, #8b7cf6 60%, #c4b5fd 100%);
  color: #ffffff;
  box-shadow: 0 8rpx 20rpx rgba(91, 75, 214, 0.28);
}

.chat-avatar--ring {
  box-shadow: 0 0 0 4rpx rgba(255, 255, 255, 0.9), 0 6rpx 18rpx rgba(24, 24, 27, 0.16);
}

.chat-avatar__spark {
  font-size: 0.9em;
  line-height: 1;
}

.chat-avatar__text {
  line-height: 1;
}

.chat-avatar__badge {
  position: absolute;
  right: 2rpx;
  bottom: 2rpx;
  width: 16rpx;
  height: 16rpx;
  border-radius: 50%;
  background: #34d399;
  border: 3rpx solid #ffffff;
}
</style>
