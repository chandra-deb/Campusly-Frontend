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
const reportTypeLabel = computed(() => {
    const raw = typeof pointer.value?.reportType === 'string' ? pointer.value.reportType.trim() : '';
    if (!raw) return 'Report';
    const key = raw.toLowerCase();
    if (key === 'attendance') return 'Attendance';
    return key
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
});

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
    <ChatAvatar name="Campusly Assistant" :size="30" agent />
    <view class="pa-main">
      <view class="pa-card">
        <view class="pa-head">
          <view class="pa-name-row">
            <text class="pa-name">Campusly Assistant</text>
            <text class="pa-ai">AI</text>
          </view>
          <text class="pa-time">{{ formatShortDate(message.createdAt) }} · {{ formatTime(message.createdAt) }}</text>
        </view>
        <view class="pa-top">
          <view class="pa-kicker-row">
            <view class="pa-kicker-dot" />
            <text class="pa-kicker">Report</text>
          </view>
          <view class="pa-report-badge">
            <text>{{ reportTypeLabel }}</text>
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
          <view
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

.pa-main {
  flex: 1;
  min-width: 0;
}

.pa-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 0 0 5px;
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

.pa-card {
  padding: 10px 12px;
  border-radius: $chat-radius-card;
  background: $chat-surface;
  border: 1px solid $chat-ai-card-border;
  box-shadow: 0 2px 8px rgba(230, 57, 70, 0.04);
  box-sizing: border-box;
  overflow: hidden;
}

.pa-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.pa-kicker-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pa-kicker-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: $chat-brand-red;
}

.pa-kicker {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-brand-ink;
}

.pa-report-badge {
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.pa-title {
  display: block;
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: $chat-ink;
  word-break: break-word;
}

.pa-body {
  display: block;
  margin-top: 4px;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  word-break: break-word;
}

.pa-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.pa-metric {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: calc(50% - 4px);
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  box-sizing: border-box;
}

.pa-metric-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.pa-metric-value {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
  word-break: break-word;
}

.pa-action-row {
  display: flex;
  margin-top: 10px;
}

.pa-open-activity {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  border: 1px solid $chat-blush-border;
  background: $chat-blush-subtle;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  @include chat-focus-ring;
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
