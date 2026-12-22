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
        @click.stop="emit('select', 'assistant')"
      >
        <ChatAvatar name="Assistant" :size="60" agent />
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
        @click.stop="emit('select', member.name)"
      >
        <ChatAvatar :name="member.name" :seed="member.id" :size="60" />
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
.mention-pop {
  position: absolute;
  left: 20rpx;
  right: 20rpx;
  bottom: calc(100% + 12rpx);
  z-index: 30;
  overflow: hidden;
  border-radius: 24rpx;
  border: 1rpx solid #ececf0;
  background: #ffffff;
  box-shadow: 0 24rpx 60rpx rgba(24, 24, 27, 0.18);
}

.mention-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20rpx 22rpx 12rpx;
  border-bottom: 1rpx solid #f4f4f5;
}

.mention-title {
  font-size: 24rpx;
  font-weight: 800;
  letter-spacing: 0.4rpx;
  color: #3f3f46;
}

.mention-hint {
  font-size: 20rpx;
  color: #71717a;
}

.mention-scroll {
  max-height: 380rpx;
  padding: 8rpx 0;
  box-sizing: border-box;
}

.mention-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 14rpx 22rpx;
}

.mention-row:active {
  background: #fafafa;
}

.mention-row--agent {
  background: #faf8ff;
  border-bottom: 1rpx solid #f1edff;
}

.mention-row--agent:active {
  background: #f3efff;
}

.mention-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.mention-name-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
}

.mention-name {
  font-size: 27rpx;
  font-weight: 700;
  color: #18181b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mention-tag {
  flex-shrink: 0;
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #fef3c7;
  color: #92400e;
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.3rpx;
}

.mention-tag--ai {
  background: #ede9fe;
  color: #5b4bd6;
}

.mention-role {
  font-size: 21rpx;
  color: #71717a;
}

.mention-empty {
  padding: 30rpx;
  text-align: center;
  font-size: 23rpx;
  color: #71717a;
}
</style>
