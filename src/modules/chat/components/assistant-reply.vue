<script setup lang="ts">
import { computed } from 'vue';
import type { AssistantOutcome, AssistantSource, ChatMessage } from '../models/chat.types';
import { formatTime } from '../utils/chat-time';
import ChatAvatar from './chat-avatar.vue';
import MarkdownBody from './markdown-body.vue';

const props = withDefaults(
  defineProps<{
    message: ChatMessage;
    replyTo?: ChatMessage | null;
    /** The message rendered just before this one, for quote de-duplication. */
    previousId?: string;
    highlight?: boolean;
  }>(),
  {
    replyTo: null,
    previousId: '',
    highlight: false,
  },
);

const emit = defineEmits<{
  (event: 'longpress', message: ChatMessage): void;
  (event: 'jump', messageId: string): void;
  (event: 'activity', activityId: number): void;
  (event: 'suggestion', message: string): void;
}>();

const reply = computed(
  () =>
    props.message.assistant ?? {
      outcome: 'answer' as const,
      headline: 'Assistant',
      body: props.message.text,
      sources: [],
      suggestions: [],
      topic: 'intro',
    },
);

const outcome = computed<AssistantOutcome>(() => reply.value?.outcome ?? 'answer');

const COMPACT_OUTCOMES: AssistantOutcome[] = [
  'passed-on',
  'already-escalated',
  'decline',
  'personal-status',
];

const compact = computed(() => COMPACT_OUTCOMES.includes(outcome.value));

/** A quotation repeating the message right above adds no information. */
const showQuoted = computed(
  () => Boolean(props.replyTo) && props.replyTo?.id !== props.previousId,
);

const compactQuoteLabel = computed(() => {
  if (!showQuoted.value || !props.replyTo) return '';
  const text = props.replyTo.text.replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const sender = props.replyTo.senderName || 'Member';
  return `${sender}: “${text}”`;
});

const outcomeLabel = computed(() => {
  if (reply.value?.topic === 'intro') return 'Group assistant';
  switch (outcome.value) {
    case 'undecided':
      return 'Not decided';
    case 'passed-on':
      return 'Passed on';
    case 'already-escalated':
      return 'With organizers';
    case 'confirming':
      return 'Confirming';
    case 'public-only':
      return 'Public details';
    case 'choose-activity':
      return 'Which activity?';
    case 'personal-status':
      return 'Your status';
    case 'decline':
      return 'Private';
    default:
      return 'Answer';
  }
});

const compactIcon = computed(() => {
  switch (outcome.value) {
    case 'passed-on':
      return '↗';
    case 'already-escalated':
      return '⏳';
    case 'personal-status':
      return '◎';
    default:
      return '·';
  }
});

function openSource(source: AssistantSource) {
  if (source.activityId) {
    emit('activity', source.activityId);
    return;
  }
  if (source.messageId) {
    emit('jump', source.messageId);
    return;
  }
  uni.showToast({ title: source.label, icon: 'none' });
}

function openSourceKey(source: AssistantSource, index: number): string {
  return `${props.message.id}-source-${index}-${source.activityId ?? source.messageId ?? 'text'}`;
}
</script>

<template>
  <view v-if="compact" class="assistant-row assistant-row--compact">
    <ChatAvatar name="Assistant" :size="48" agent />
    <view
      :class="['assistant-compact', `assistant-compact--${outcome}`, { 'assistant-card--highlight': highlight }]"
      @longpress.stop="emit('longpress', message)"
    >
      <view class="assistant-compact-head">
        <text class="assistant-compact-icon">{{ compactIcon }}</text>
        <text class="assistant-compact-label">{{ outcomeLabel }}</text>
        <text class="assistant-compact-time">{{ formatTime(message.createdAt) }}</text>
      </view>
      <view
        v-if="compactQuoteLabel && replyTo"
        class="assistant-compact-quote"
        @click.stop="emit('jump', replyTo.id)"
      >
        <text class="assistant-compact-quote-arrow">↳</text>
        <text class="assistant-compact-quote-text">{{ compactQuoteLabel }}</text>
      </view>
      <view class="assistant-compact-body">
        <MarkdownBody :content="reply?.body || message.text" />
      </view>
    </view>
  </view>

  <view v-else class="assistant-row">
    <ChatAvatar name="Assistant" :size="64" agent />
    <view class="assistant-main">
      <view class="assistant-head">
        <view class="assistant-name-row">
          <text class="assistant-name">Assistant</text>
          <text class="assistant-ai">AI</text>
        </view>
        <text class="assistant-time">{{ formatTime(message.createdAt) }}</text>
      </view>

      <view
        :class="['assistant-card', `assistant-card--${outcome}`, { 'assistant-card--highlight': highlight }]"
        @longpress.stop="emit('longpress', message)"
      >
        <view class="assistant-label-row">
          <view class="assistant-status-dot" />
          <text class="assistant-label">{{ outcomeLabel }}</text>
          <text
            v-if="outcome === 'answer' && reply?.sources?.length"
            class="assistant-source-note"
          >from the group’s sources</text>
        </view>

        <view
          v-if="showQuoted && replyTo"
          class="assistant-quoted"
          @click.stop="emit('jump', replyTo.id)"
        >
          <text class="assistant-quoted-name">{{ replyTo.senderName }}</text>
          <text class="assistant-quoted-text">{{ replyTo.text }}</text>
        </view>

        <view class="assistant-body">
          <MarkdownBody :content="reply?.body || message.text" />
        </view>

        <view v-if="reply?.suggestions?.length" class="assistant-suggestions">
          <view
            v-for="suggestion in reply.suggestions"
            :key="suggestion.label"
            class="assistant-suggestion"
            @click.stop="emit('suggestion', suggestion.message)"
          >
            <text>{{ suggestion.label }}</text>
            <up-icon name="arrow-right" size="13" color="#5b4bd6" />
          </view>
        </view>

        <view v-if="reply?.sources?.length" class="assistant-sources">
          <view
            v-for="(source, index) in reply.sources"
            :key="openSourceKey(source, index)"
            :class="[
              'assistant-source',
              { 'assistant-source--link': Boolean(source.messageId || source.activityId) },
            ]"
            @click.stop="openSource(source)"
          >
            <text class="assistant-source-icon">{{ source.messageId ? '↗' : '◈' }}</text>
            <text class="assistant-source-label">{{ source.label }}</text>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.assistant-row {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  padding: 0 24rpx;
  margin-bottom: 24rpx;
  box-sizing: border-box;
}

.assistant-row--compact {
  align-items: center;
  gap: 10rpx;
  margin-bottom: 14rpx;
  padding: 0 24rpx 0 30rpx;
}

.assistant-main {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  max-width: 88%;
}

.assistant-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin: 0 0 7rpx 8rpx;
}

.assistant-name-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.assistant-name {
  font-size: 21rpx;
  font-weight: 800;
  color: #4c1d95;
}

.assistant-ai {
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #ede9fe;
  color: #5b4bd6;
  font-size: 15rpx;
  font-weight: 800;
  letter-spacing: 0.4rpx;
}

.assistant-time {
  margin-left: auto;
  font-size: 18rpx;
  color: #71717a;
}

.assistant-compact {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
  padding: 10rpx 16rpx;
  border-radius: 8rpx 18rpx 18rpx 18rpx;
  background: #f7faff;
  border: 1rpx solid #e4ecf9;
}

.assistant-compact--already-escalated {
  background: #f7faff;
  border-color: #e4ecf9;
}

.assistant-compact--decline {
  background: #fafafa;
  border-color: #ededf0;
}

.assistant-compact--personal-status {
  background: #faf8ff;
  border-color: #eae3ff;
}

.assistant-compact-head {
  display: flex;
  align-items: center;
  gap: 7rpx;
}

.assistant-compact-icon {
  font-size: 17rpx;
  color: #5b8def;
}

.assistant-compact--personal-status .assistant-compact-icon {
  color: #6d5bd0;
}

.assistant-compact--decline .assistant-compact-icon {
  color: #71717a;
}

.assistant-compact-label {
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.5rpx;
  text-transform: uppercase;
  color: #1d4ed8;
}

.assistant-compact--personal-status .assistant-compact-label {
  color: #5b4bd6;
}

.assistant-compact--decline .assistant-compact-label {
  color: #52525b;
}

.assistant-compact-time {
  margin-left: auto;
  font-size: 17rpx;
  color: #71717a;
}

.assistant-compact-quote {
  display: flex;
  align-items: center;
  gap: 6rpx;
  min-width: 0;
  margin-top: 2rpx;
  padding: 6rpx 10rpx;
  border-radius: 8rpx;
  background: rgba(29, 78, 216, 0.055);
}

.assistant-compact-quote:active {
  opacity: 0.7;
}

.assistant-compact-quote-arrow {
  flex: 0 0 auto;
  font-size: 18rpx;
  font-weight: 800;
  color: #5b8def;
}

.assistant-compact-quote-text {
  flex: 1;
  min-width: 0;
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 19rpx;
  line-height: 1.35;
  color: #64748b;
}

.assistant-compact-body {
  font-size: 22rpx;
  line-height: 1.4;
  color: #3f3f46;
  word-break: break-word;
}

.assistant-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  padding: 20rpx 22rpx;
  border-radius: 8rpx 26rpx 26rpx 26rpx;
  border: 1rpx solid #e7e2ff;
  background: #fbfaff;
  box-shadow: 0 8rpx 24rpx rgba(91, 75, 214, 0.07);
  overflow: hidden;
}

.assistant-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 16rpx;
  bottom: 16rpx;
  width: 5rpx;
  border-radius: 5rpx;
  background: #8b7cf6;
}

.assistant-card--answer {
  background: #f7fdf9;
  border-color: #d9f0e3;
  box-shadow: 0 8rpx 24rpx rgba(22, 101, 52, 0.06);
}

.assistant-card--answer::before {
  background: #34a46e;
}

.assistant-card--undecided {
  background: #fffdf5;
  border-color: #f3e7c3;
  box-shadow: 0 8rpx 24rpx rgba(161, 98, 7, 0.06);
}

.assistant-card--undecided::before {
  background: #d9a21b;
}

.assistant-card--confirming {
  background: #fffbf2;
  border-color: #f6e2b8;
}

.assistant-card--confirming::before {
  background: #e08c1f;
}

.assistant-card--public-only {
  background: #faf9f6;
  border-color: #ece6da;
}

.assistant-card--public-only::before {
  background: #a16207;
}

.assistant-card--choose-activity {
  background: #faf8ff;
  border-color: #e7e2ff;
}

.assistant-card--choose-activity::before {
  background: #7c3aed;
}

.assistant-card--highlight {
  animation: card-flash 2.8s ease;
}

.assistant-label-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.assistant-status-dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: #8b7cf6;
}

.assistant-card--answer .assistant-status-dot {
  background: #34a46e;
}

.assistant-card--undecided .assistant-status-dot,
.assistant-card--confirming .assistant-status-dot {
  background: #d9a21b;
}

.assistant-label {
  font-size: 19rpx;
  font-weight: 800;
  letter-spacing: 0.4rpx;
  text-transform: uppercase;
  color: #5b4bd6;
}

.assistant-card--answer .assistant-label {
  color: #166534;
}

.assistant-card--undecided .assistant-label,
.assistant-card--confirming .assistant-label {
  color: #92400e;
}

.assistant-card--public-only .assistant-label {
  color: #854d0e;
}

.assistant-source-note {
  font-size: 18rpx;
  color: #71717a;
}

.assistant-quoted {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  padding: 10rpx 14rpx;
  border-radius: 8rpx;
  background: rgba(24, 24, 27, 0.035);
}

.assistant-quoted-name {
  font-size: 18rpx;
  font-weight: 800;
  color: #71717a;
}

.assistant-quoted-text {
  font-size: 20rpx;
  line-height: 1.35;
  color: #71717a;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.assistant-body {
  font-size: 27rpx;
  line-height: 1.5;
  color: #27272a;
  word-break: break-word;
}

.assistant-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
}

.assistant-suggestion {
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 10rpx 16rpx;
  border-radius: 999rpx;
  background: #ede9fe;
  border: 1rpx solid #ddd6fe;
  color: #5b4bd6;
  font-size: 22rpx;
  font-weight: 700;
}

.assistant-suggestion:active {
  background: #e0d9ff;
}

.assistant-sources {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  padding-top: 2rpx;
}

.assistant-source {
  display: flex;
  align-items: center;
  gap: 5rpx;
  padding: 6rpx 12rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.78);
  border: 1rpx solid rgba(24, 24, 27, 0.08);
}

.assistant-source--link {
  background: #ffffff;
}

.assistant-source-icon {
  font-size: 17rpx;
  color: #71717a;
}

.assistant-source-label {
  font-size: 19rpx;
  font-weight: 600;
  color: #52525b;
}

@keyframes card-flash {
  0%, 100% { box-shadow: 0 8rpx 24rpx rgba(91, 75, 214, 0.07); }
  15% { box-shadow: 0 0 0 6rpx rgba(139, 124, 246, 0.22); }
  55% { box-shadow: 0 0 0 4rpx rgba(139, 124, 246, 0.1); }
}
</style>
