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
        role="button"
        tabindex="0"
        :aria-label="`Preview as ${item.name}`"
        @click="emit('select', item.role)"
        @keydown.enter.prevent="emit('select', item.role)"
        @keydown.space.prevent="emit('select', item.role)"
      >
        <ChatAvatar :name="item.name" :seed="item.role" :size="44" />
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
@import '@/modules/chat/styles/chat-tokens.scss';

.role-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 54vh;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.role-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 60px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  border: 1px solid $chat-divider;
  background: $chat-surface;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.role-row--active {
  border-color: $chat-blush-border;
  background: $chat-blush-subtle;
}

.role-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.role-title-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  flex-wrap: wrap;
}

.role-label {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 700;
  color: $chat-ink;
}

.role-name {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.role-hint {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.role-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1px solid $chat-border;
  background: $chat-surface;
  box-sizing: border-box;
}

.role-check--active {
  border-color: $chat-brand-red;
  background: $chat-brand-red;
}

.reset-btn {
  margin: 4px 0 0;
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid $chat-border;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  color: $chat-ink-secondary;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 600;
  @include chat-focus-ring;
}

.reset-hint {
  margin-top: -4px;
  text-align: center;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}
</style>
