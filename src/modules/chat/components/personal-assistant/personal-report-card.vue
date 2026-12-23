<script setup lang="ts">
import { computed } from 'vue';
import type { ChatMessage, PersonalAssistantMessage } from '../../models/chat.types';
import { formatShortDate, formatTime } from '../../utils/chat-time';
import ChatAvatar from '../chat-avatar.vue';
import MarkdownBody from '../markdown-body.vue';

type ReportPointer = Extract<PersonalAssistantMessage, { kind: 'report' }>;

const props = defineProps<{
    message: ChatMessage;
}>();

const emit = defineEmits<{
    (event: 'suggestion', message: string): void;
    (event: 'open-activity', activityId: number): void;
}>();

const pointer = computed(
    () => props.message.personalAssistant as ReportPointer | undefined,
);
const metrics = computed(() => pointer.value?.metrics ?? []);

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
</script>

<template>
  <view class="pa-row">
    <ChatAvatar name="Campusly Assistant" :size="64" agent />
    <view class="pa-main">
      <view class="pa-head">
        <view class="pa-name-row">
          <text class="pa-name">Campusly Assistant</text>
          <text class="pa-ai">AI</text>
        </view>
        <text class="pa-time">{{ formatShortDate(message.createdAt) }} · {{ formatTime(message.createdAt) }}</text>
      </view>

      <view class="pa-card">
        <view class="pa-top">
          <view class="pa-kicker-row">
            <view class="pa-kicker-dot" />
            <text class="pa-kicker">Report</text>
          </view>
          <view class="pa-report-badge">
            <text>{{ pointer?.reportType || 'attendance' }}</text>
          </view>
        </view>

        <text class="pa-title">{{ pointer?.headline || 'Report' }}</text>
        <view class="pa-body">
          <MarkdownBody :content="pointer?.body || message.text" />
        </view>

        <view v-if="metrics.length" class="pa-metrics">
          <view v-for="metric in metrics" :key="metric.label" class="pa-metric">
            <text class="pa-metric-label">{{ metric.label }}</text>
            <text class="pa-metric-value">{{ metric.value }}</text>
          </view>
        </view>

        <view v-if="pointer?.activityId" class="pa-action-row">
          <view class="pa-open-activity" @click="openActivity">
            <text>Open Activity</text>
            <up-icon name="arrow-right" size="13" color="#5b4bd6" />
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
  margin-bottom: 24rpx;
  box-sizing: border-box;
}

.pa-main {
  flex: 1;
  min-width: 0;
}

.pa-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin: 0 0 8rpx 4rpx;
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

.pa-card {
  padding: 22rpx;
  border-radius: 24rpx;
  background: #ffffff;
  border: 1rpx solid #e6eef8;
  box-shadow: 0 10rpx 26rpx rgba(30, 64, 175, 0.07);
  box-sizing: border-box;
  overflow: hidden;
}

.pa-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-bottom: 12rpx;
}

.pa-kicker-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.pa-kicker-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: #2563eb;
}

.pa-kicker {
  font-size: 19rpx;
  font-weight: 800;
  letter-spacing: 0.8rpx;
  text-transform: uppercase;
  color: #1d4ed8;
}

.pa-report-badge {
  padding: 5rpx 12rpx;
  border-radius: 999rpx;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 16rpx;
  font-weight: 800;
}

.pa-title {
  display: block;
  font-size: 29rpx;
  line-height: 1.32;
  font-weight: 800;
  color: #18181b;
  word-break: break-word;
}

.pa-body {
  display: block;
  margin-top: 8rpx;
  font-size: 22rpx;
  line-height: 1.5;
  color: #3f3f46;
  word-break: break-word;
}

.pa-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-top: 16rpx;
}

.pa-metric {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  width: calc(50% - 5rpx);
  padding: 14rpx 16rpx;
  border-radius: 16rpx;
  background: #f8fafc;
  border: 1rpx solid #e8eef7;
  box-sizing: border-box;
}

.pa-metric-label {
  font-size: 18rpx;
  font-weight: 700;
  color: #64748b;
  line-height: 1.35;
}

.pa-metric-value {
  font-size: 25rpx;
  font-weight: 800;
  color: #0f172a;
  line-height: 1.3;
  word-break: break-word;
}

.pa-action-row {
  display: flex;
  margin-top: 14rpx;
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
  padding: 9rpx 15rpx;
  border-radius: 999rpx;
  background: #f5f3ff;
  border: 1rpx solid #e4ddff;
  font-size: 19rpx;
  font-weight: 700;
  color: #5b4bd6;
}
</style>
