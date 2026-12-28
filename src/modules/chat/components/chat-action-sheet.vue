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
        role="button"
        tabindex="0"
        :aria-label="action.label"
        @click="emit('select', action.key)"
        @keydown.enter.prevent="emit('select', action.key)"
        @keydown.space.prevent="emit('select', action.key)"
      >
        <view class="action-icon">
          <up-icon
            :name="action.icon || 'more-dot-fill'"
            :color="action.danger ? '#B42318' : '#57534E'"
            size="20"
          />
        </view>
        <view class="action-copy">
          <text class="action-label">{{ action.label }}</text>
          <text v-if="action.description" class="action-description">{{ action.description }}</text>
        </view>
        <up-icon name="arrow-right" :color="action.danger ? '#B42318' : '#6E6862'" size="16" />
      </view>
    </view>
  </ChatSheet>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.action-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 4px;
}

.action-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 8px 12px;
  border-radius: $chat-radius-md;
  @include chat-focus-ring;
}

.action-row:active {
  background: $chat-soft;
}

.action-row--danger:active {
  background: $chat-err-bg;
}

.action-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: $chat-soft;
}

.action-row--danger .action-icon {
  background: $chat-err-bg;
}

.action-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.action-label {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.action-row--danger .action-label {
  color: $chat-err-fg;
}

.action-description {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}
</style>
