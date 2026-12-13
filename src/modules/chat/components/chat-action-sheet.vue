<script setup lang="ts">
import ChatSheet from './chat-sheet.vue';

export interface ChatAction {
  key: string;
  label: string;
  description?: string;
  icon?: string;
  danger?: boolean;
}

withDefaults(
  defineProps<{
    show: boolean;
    title?: string;
    subtitle?: string;
    actions: ChatAction[];
  }>(),
  {
    title: '',
    subtitle: '',
  },
);

const emit = defineEmits<{
  (event: 'select', key: string): void;
  (event: 'close'): void;
}>();
</script>

<template>
  <ChatSheet :show="show" :title="title" :subtitle="subtitle" @close="emit('close')">
    <view class="action-list">
      <view
        v-for="action in actions"
        :key="action.key"
        class="action-row"
        :class="{ 'action-row--danger': action.danger }"
        @click="emit('select', action.key)"
      >
        <view class="action-icon">
          <up-icon
            :name="action.icon || 'more-dot-fill'"
            :color="action.danger ? '#b91c1c' : '#3f3f46'"
            size="20"
          />
        </view>
        <view class="action-copy">
          <text class="action-label">{{ action.label }}</text>
          <text v-if="action.description" class="action-description">{{ action.description }}</text>
        </view>
        <up-icon name="arrow-right" :color="action.danger ? '#fca5a5' : '#d4d4d8'" size="16" />
      </view>
    </view>
  </ChatSheet>
</template>

<style scoped lang="scss">
.action-list {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  padding-top: 4rpx;
}

.action-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 18rpx 14rpx;
  border-radius: 20rpx;
}

.action-row:active {
  background: #fafafa;
}

.action-row--danger:active {
  background: #fef2f2;
}

.action-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68rpx;
  height: 68rpx;
  flex-shrink: 0;
  border-radius: 20rpx;
  background: #f4f4f5;
}

.action-row--danger .action-icon {
  background: #fee2e2;
}

.action-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3rpx;
  min-width: 0;
}

.action-label {
  font-size: 28rpx;
  font-weight: 700;
  color: #18181b;
}

.action-row--danger .action-label {
  color: #b91c1c;
}

.action-description {
  font-size: 21rpx;
  color: #a1a1aa;
}
</style>
