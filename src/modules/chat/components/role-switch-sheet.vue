<script setup lang="ts">
import { computed } from 'vue';
import type { ChatViewerRole } from '../models/chat.types';
import { CHAT_ROLE_META } from '../data/chat.config';
import ChatAvatar from './chat-avatar.vue';
import ChatSheet from './chat-sheet.vue';

const props = withDefaults(
  defineProps<{
    show: boolean;
    current: ChatViewerRole;
    resetting?: boolean;
  }>(),
  {
    resetting: false,
  },
);

const emit = defineEmits<{
  (event: 'select', role: ChatViewerRole): void;
  (event: 'reset'): void;
  (event: 'close'): void;
}>();

const currentMeta = computed(
  () => CHAT_ROLE_META.find((item) => item.role === props.current) ?? CHAT_ROLE_META[0],
);
</script>

<template>
  <ChatSheet
    :show="show"
    title="Preview as"
    :subtitle="`Currently ${currentMeta.name}. Switch identity to see what each person sees.`"
    @close="emit('close')"
  >
    <view class="role-list">
      <view
        v-for="item in CHAT_ROLE_META"
        :key="item.role"
        class="role-row"
        :class="{ 'role-row--active': item.role === current }"
        @click="emit('select', item.role)"
      >
        <ChatAvatar :name="item.name" :seed="item.role" :size="76" />
        <view class="role-copy">
          <view class="role-title-row">
            <text class="role-label">{{ item.label }}</text>
            <text class="role-name">{{ item.name }}</text>
          </view>
          <text class="role-hint">{{ item.hint }}</text>
        </view>
        <view :class="['role-check', { 'role-check--active': item.role === current }]">
          <up-icon
            v-if="item.role === current"
            name="checkmark"
            color="#ffffff"
            size="14"
          />
        </view>
      </view>
    </view>

    <button
      class="reset-btn"
      :disabled="resetting"
      @click="emit('reset')"
    >
      {{ resetting ? 'Resetting…' : 'Reset demo data' }}
    </button>
    <text class="reset-hint">
      Restores the seeded groups, messages and assistant knowledge. Your role stays the same.
    </text>
  </ChatSheet>
</template>

<style scoped lang="scss">
.role-list {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  max-height: 54vh;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.role-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 18rpx;
  border-radius: 22rpx;
  border: 2rpx solid transparent;
  background: #fafafa;
}

.role-row--active {
  border-color: #fecdd3;
  background: #fff7f7;
}

.role-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 5rpx;
  min-width: 0;
}

.role-title-row {
  display: flex;
  align-items: baseline;
  gap: 10rpx;
}

.role-label {
  font-size: 27rpx;
  font-weight: 800;
  color: #18181b;
}

.role-name {
  font-size: 21rpx;
  color: #71717a;
}

.role-hint {
  font-size: 20rpx;
  line-height: 1.4;
  color: #71717a;
}

.role-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40rpx;
  height: 40rpx;
  flex-shrink: 0;
  border-radius: 50%;
  border: 2rpx solid #e4e4e7;
  background: #ffffff;
}

.role-check--active {
  border-color: #e63946;
  background: #e63946;
}

.reset-btn {
  margin: 8rpx 0 0;
  height: 92rpx;
  line-height: 92rpx;
  border: none;
  border-radius: 20rpx;
  background: #f4f4f5;
  color: #52525b;
  font-size: 26rpx;
  font-weight: 700;
}

.reset-hint {
  margin-top: -8rpx;
  text-align: center;
  font-size: 19rpx;
  line-height: 1.4;
  color: #71717a;
}
</style>
