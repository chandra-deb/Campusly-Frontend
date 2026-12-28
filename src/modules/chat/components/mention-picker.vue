<script setup lang="ts">
import { computed } from 'vue';
import type { ChatMember } from '../models/chat.types';
import ChatAvatar from './chat-avatar.vue';

const props = withDefaults(
  defineProps<{
    show: boolean;
    query: string;
    members: ChatMember[];
    assistantEnabled?: boolean;
    showAssistant?: boolean;
  }>(),
  {
    assistantEnabled: true,
    showAssistant: true,
  },
);

const emit = defineEmits<{
  (event: 'select', name: string): void;
}>();

const filtered = computed(() => {
  const query = props.query.trim().toLowerCase();
  const seen = new Set<string>();
  return props.members
    .filter((member) => {
      // The dedicated assistant row above owns the agent entry; hide the raw
      // agent member so paused/off agents cannot be mentioned through it.
      if (member.isAgent) return false;
      if (seen.has(member.name)) return false;
      seen.add(member.name);
      return !query || member.name.toLowerCase().includes(query);
    })
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === 'leader' ? -1 : 1;
      return a.name.localeCompare(b.name);
    })
    .slice(0, 24);
});
</script>

<template>
  <view v-if="show" class="mention-pop">
    <view class="mention-head">
      <text class="mention-title">Mention someone</text>
      <text class="mention-hint">Tap to insert</text>
    </view>
    <scroll-view scroll-y class="mention-scroll" :show-scrollbar="false">
      <!-- TODO(F8): enable @assistant mention when AI consumer ships -->
      <view
        v-if="showAssistant && assistantEnabled"
        class="mention-row mention-row--agent"
        role="button"
        tabindex="0"
        aria-label="Mention Assistant"
        @click.stop="emit('select', 'assistant')"
        @keydown.enter.stop.prevent="emit('select', 'assistant')"
        @keydown.space.stop.prevent="emit('select', 'assistant')"
      >
        <ChatAvatar name="Assistant" :size="44" agent />
        <view class="mention-copy">
          <view class="mention-name-row">
            <text class="mention-name">Assistant</text>
            <text class="mention-tag mention-tag--ai">AI</text>
          </view>
          <text class="mention-role">Ask about an activity</text>
        </view>
      </view>
      <view
        v-for="member in filtered"
        :key="member.id"
        class="mention-row"
        role="button"
        tabindex="0"
        :aria-label="`Mention ${member.name}`"
        @click.stop="emit('select', member.name)"
        @keydown.enter.stop.prevent="emit('select', member.name)"
        @keydown.space.stop.prevent="emit('select', member.name)"
      >
        <ChatAvatar :name="member.name" :seed="member.id" :size="44" />
        <view class="mention-copy">
          <view class="mention-name-row">
            <text class="mention-name">{{ member.name }}</text>
            <text v-if="member.role === 'leader'" class="mention-tag">Leader</text>
          </view>
          <text class="mention-role">{{ member.headline ?? 'Member' }}</text>
        </view>
      </view>
      <view v-if="!filtered.length" class="mention-empty">
        <text>No members match “{{ query }}”.</text>
      </view>
    </scroll-view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.mention-pop {
  @include chat-token-vars;
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: calc(100% + 8px);
  z-index: 30;
  overflow: hidden;
  border-radius: $chat-radius-lg;
  border: 1px solid $chat-border;
  background: $chat-surface;
  box-shadow: $chat-elev-lift;
  font-family: var(--chat-font);
}

.mention-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px 8px;
  border-bottom: 1px solid $chat-divider;
}

.mention-title {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.mention-hint {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.mention-scroll {
  max-height: 320px;
  padding: 4px 0;
  box-sizing: border-box;
}

.mention-row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 6px 14px;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.mention-row:active {
  background: $chat-soft;
}

.mention-row--agent {
  background: $chat-blush-subtle;
  border-bottom: 1px solid $chat-blush-border;
}

.mention-row--agent:active {
  background: $chat-blush;
}

.mention-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.mention-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.mention-name {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mention-tag {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  background: $chat-warn-bg;
  border: 1px solid $chat-warn-border;
  color: $chat-warn-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.mention-tag--ai {
  background: $chat-neu-bg;
  border-color: $chat-neu-border;
  color: $chat-neu-fg;
}

.mention-role {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.mention-empty {
  padding: 16px;
  text-align: center;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-muted;
}
</style>
