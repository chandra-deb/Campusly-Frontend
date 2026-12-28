<script setup lang="ts">
import { computed } from 'vue';
import type { ChatMessage, PersonalAssistantMessage } from '../../models/chat.types';
import { formatShortDate, formatTime } from '../../utils/chat-time';
import ChatAvatar from '../chat-avatar.vue';
import MarkdownBody from '../markdown-body.vue';

type ReplyPointer = Extract<PersonalAssistantMessage, { kind: 'reply' }>;

const props = defineProps<{
    message: ChatMessage;
}>();

const emit = defineEmits<{
    (event: 'suggestion', message: string): void;
    (event: 'open-activity', activityId: number): void;
    (event: 'open-scheduled', scheduledActionId: string): void;
}>();

const pointer = computed(
    () => props.message.personalAssistant as ReplyPointer | undefined,
);
const scheduledActionId = computed(() => {
    const id = pointer.value?.scheduledActionId;
    return typeof id === 'string' && id.trim() ? id.trim() : '';
});
const isCompact = computed(
    () =>
        (pointer.value?.suggestions?.length ?? 0) === 0 &&
        !pointer.value?.activityId &&
        !scheduledActionId.value,
);

function sendSuggestion(message: string) {
    if (!message.trim()) return;
    emit('suggestion', message);
}

function openActivity() {
    const id = pointer.value?.activityId;
    if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) {
        emit('open-activity', id);
    }
}

function openScheduled() {
    if (scheduledActionId.value) {
        emit('open-scheduled', scheduledActionId.value);
    }
}
</script>

<template>
  <view :class="['pa-row', { 'pa-row--compact': isCompact }]">
    <ChatAvatar name="Campusly Assistant" :size="30" agent />
    <view class="pa-main">
      <view :class="['pa-bubble', { 'pa-bubble--compact': isCompact }]">
        <view class="pa-head">
          <view class="pa-name-row">
            <text class="pa-name">Campusly Assistant</text>
            <text class="pa-ai">AI</text>
          </view>
          <text class="pa-time">{{ formatShortDate(message.createdAt) }} · {{ formatTime(message.createdAt) }}</text>
        </view>

        <text v-if="pointer?.headline" class="pa-reply-headline">{{ pointer.headline }}</text>
        <view class="pa-reply-body">
          <MarkdownBody :content="pointer?.body || message.text" />
        </view>

        <view v-if="pointer?.activityId || scheduledActionId" class="pa-action-row">
          <view
            v-if="pointer?.activityId"
            class="pa-open-activity"
            role="button"
            tabindex="0"
            aria-label="Open Activity"
            @click="openActivity"
            @keydown.enter.prevent="openActivity"
            @keydown.space.prevent="openActivity"
          >
            <text>Open Activity</text>
            <up-icon name="arrow-right" size="13" color="#C82333" />
          </view>
          <view
            v-if="scheduledActionId"
            class="pa-open-scheduled"
            data-action="open-scheduled"
            role="button"
            tabindex="0"
            aria-label="View Scheduled"
            @click="openScheduled"
            @keydown.enter.prevent="openScheduled"
            @keydown.space.prevent="openScheduled"
          >
            <up-icon name="clock" size="13" color="#C82333" />
            <text>View Scheduled</text>
            <up-icon name="arrow-right" size="13" color="#C82333" />
          </view>
        </view>

        <view v-if="pointer?.suggestions?.length" class="pa-suggestions">
          <view
            v-for="suggestion in pointer.suggestions"
            :key="suggestion.label"
            class="pa-suggestion"
            role="button"
            tabindex="0"
            :aria-label="suggestion.label"
            @click="sendSuggestion(suggestion.message)"
            @keydown.enter.prevent="sendSuggestion(suggestion.message)"
            @keydown.space.prevent="sendSuggestion(suggestion.message)"
          >
            <text>{{ suggestion.label }}</text>
            <up-icon name="arrow-right" size="12" color="#C82333" />
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.pa-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 0 16px;
  margin-bottom: 12px;
  box-sizing: border-box;
}

.pa-row--compact {
  align-items: flex-start;
  margin-bottom: 10px;
}

.pa-main {
  flex: 1;
  min-width: 0;
}

.pa-bubble {
  padding: 10px 12px;
  border-radius: $chat-radius-card;
  background: $chat-surface;
  border: 1px solid $chat-ai-card-border;
  box-shadow: 0 2px 8px rgba(230, 57, 70, 0.04);
  box-sizing: border-box;
  overflow: hidden;
}

.pa-bubble--compact {
  padding: 9px 11px;
}

.pa-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 4px;
}

.pa-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.pa-name {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-ink;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pa-ai {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  letter-spacing: 0.02em;
}

.pa-time {
  flex-shrink: 0;
  margin-left: auto;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  white-space: nowrap;
}

.pa-reply-headline {
  display: block;
  margin-bottom: 4px;
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: $chat-ink;
}

.pa-reply-body {
  display: block;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  word-break: break-word;
}

.pa-action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.pa-open-scheduled,
.pa-open-activity {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-control;
  border: 1px solid $chat-border;
  background: $chat-surface;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.pa-open-activity {
  color: $chat-brand-ink;
  border-color: $chat-blush-border;
  background: $chat-blush-subtle;
}

.pa-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
  margin-top: 8px;
}

.pa-suggestion {
  @include chat-chip-hit(34px);
  gap: 4px;
  max-width: 100%;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  word-break: break-word;

  &::before {
    background: $chat-blush;
    border-color: $chat-blush-border;
  }
}

.pa-suggestion:active {
  &::before {
    background: $chat-blush-subtle;
  }
}
</style>
