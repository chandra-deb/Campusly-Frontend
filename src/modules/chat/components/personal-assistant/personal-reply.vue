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
    <ChatAvatar name="Campusly Assistant" :size="isCompact ? 52 : 64" agent />
    <view class="pa-main">
      <view class="pa-head">
        <view class="pa-name-row">
          <text class="pa-name">Campusly Assistant</text>
          <text class="pa-ai">AI</text>
        </view>
        <text class="pa-time">{{ formatShortDate(message.createdAt) }} · {{ formatTime(message.createdAt) }}</text>
      </view>

      <view :class="['pa-bubble', { 'pa-bubble--compact': isCompact }]">
        <text v-if="pointer?.headline" class="pa-reply-headline">{{ pointer.headline }}</text>
        <view class="pa-reply-body">
          <MarkdownBody :content="pointer?.body || message.text" />
        </view>

        <view v-if="pointer?.activityId || scheduledActionId" class="pa-action-row">
          <view v-if="pointer?.activityId" class="pa-open-activity" @click="openActivity">
            <text>Open Activity</text>
            <up-icon name="arrow-right" size="13" color="#5b4bd6" />
          </view>
          <view
            v-if="scheduledActionId"
            class="pa-open-scheduled"
            data-action="open-scheduled"
            role="button"
            aria-label="View Scheduled"
            @click="openScheduled"
          >
            <up-icon name="clock" size="13" color="#0f766e" />
            <text>View Scheduled</text>
            <up-icon name="arrow-right" size="13" color="#0f766e" />
          </view>
        </view>

        <view v-if="pointer?.suggestions?.length" class="pa-suggestions">
          <view
            v-for="suggestion in pointer.suggestions"
            :key="suggestion.label"
            class="pa-suggestion"
            @click="sendSuggestion(suggestion.message)"
          >
            <text>{{ suggestion.label }}</text>
            <up-icon name="arrow-right" size="12" color="#5b4bd6" />
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.pa-row {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  padding: 0 24rpx;
  margin-bottom: 22rpx;
  box-sizing: border-box;
}

.pa-row--compact {
  align-items: center;
  gap: 10rpx;
  margin-bottom: 16rpx;
}

.pa-main {
  flex: 1;
  min-width: 0;
}

.pa-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin: 0 0 6rpx 4rpx;
}

.pa-name-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
}

.pa-name {
  font-size: 21rpx;
  font-weight: 800;
  color: #4c1d95;
  white-space: nowrap;
}

.pa-ai {
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #ede9fe;
  color: #5b4bd6;
  font-size: 15rpx;
  font-weight: 800;
  letter-spacing: 0.4rpx;
}

.pa-time {
  margin-left: auto;
  font-size: 18rpx;
  color: #71717a;
  white-space: nowrap;
}

.pa-bubble {
  padding: 18rpx 20rpx;
  border-radius: 8rpx 22rpx 22rpx 22rpx;
  background: #ffffff;
  border: 1rpx solid #ece9f8;
  box-shadow: 0 8rpx 20rpx rgba(76, 29, 149, 0.07);
  box-sizing: border-box;
  overflow: hidden;
}

.pa-bubble--compact {
  padding: 12rpx 16rpx;
  border-radius: 8rpx 18rpx 18rpx 18rpx;
  box-shadow: 0 4rpx 12rpx rgba(76, 29, 149, 0.05);
}

.pa-reply-headline {
  display: block;
  margin-bottom: 4rpx;
  font-size: 22rpx;
  font-weight: 800;
  color: #18181b;
  line-height: 1.35;
}

.pa-bubble--compact .pa-reply-headline {
  font-size: 20rpx;
}

.pa-reply-body {
  display: block;
  font-size: 23rpx;
  line-height: 1.48;
  color: #3f3f46;
  word-break: break-word;
}

.pa-bubble--compact .pa-reply-body {
  font-size: 21rpx;
}

.pa-action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  margin-top: 12rpx;
}

.pa-open-scheduled {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  background: #ecfdf5;
  border: 1rpx solid #a7f3d0;
  font-size: 20rpx;
  font-weight: 800;
  color: #0f766e;
}

.pa-open-activity {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  background: #eef2ff;
  border: 1rpx solid #dbe4ff;
  font-size: 20rpx;
  font-weight: 800;
  color: #4338ca;
}

.pa-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  margin-top: 14rpx;
}

.pa-suggestion {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 10rpx 16rpx;
  border-radius: 999rpx;
  background: #f5f3ff;
  border: 1rpx solid #e4ddff;
  font-size: 20rpx;
  font-weight: 700;
  color: #5b4bd6;
  line-height: 1.35;
  word-break: break-word;
  box-sizing: border-box;
  max-width: 100%;
}
</style>
