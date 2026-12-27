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
    <ChatAvatar name="Assistant" :size="30" agent />
    <view
      :class="['assistant-compact', `assistant-compact--${outcome}`, { 'assistant-card--highlight': highlight }]"
      @longpress.stop="emit('longpress', message)"
    >
      <view class="assistant-compact-head">
        <view class="assistant-compact-pill">
          <text class="assistant-compact-icon">{{ compactIcon }}</text>
          <text class="assistant-compact-label">{{ outcomeLabel }}</text>
        </view>
        <text class="assistant-compact-time">{{ formatTime(message.createdAt) }}</text>
      </view>
      <view
        v-if="compactQuoteLabel && replyTo"
        class="assistant-compact-quote"
        role="button"
        tabindex="0"
        aria-label="Jump to quoted message"
        @click.stop="emit('jump', replyTo.id)"
        @keydown.enter.stop.prevent="emit('jump', replyTo.id)"
        @keydown.space.stop.prevent="emit('jump', replyTo.id)"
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
    <ChatAvatar name="Assistant" :size="30" agent />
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
          <view class="assistant-status-pill">
            <view class="assistant-status-dot" />
            <text class="assistant-label">{{ outcomeLabel }}</text>
          </view>
          <text
            v-if="outcome === 'answer' && reply?.sources?.length"
            class="assistant-source-note"
          >from the group’s sources</text>
        </view>

        <view
          v-if="showQuoted && replyTo"
          class="assistant-quoted"
          role="button"
          tabindex="0"
          aria-label="Jump to quoted message"
          @click.stop="emit('jump', replyTo.id)"
          @keydown.enter.stop.prevent="emit('jump', replyTo.id)"
          @keydown.space.stop.prevent="emit('jump', replyTo.id)"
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
            role="button"
            tabindex="0"
            :aria-label="suggestion.label"
            @click.stop="emit('suggestion', suggestion.message)"
            @keydown.enter.stop.prevent="emit('suggestion', suggestion.message)"
            @keydown.space.stop.prevent="emit('suggestion', suggestion.message)"
          >
            <text>{{ suggestion.label }}</text>
            <up-icon name="arrow-right" size="13" color="#C82333" />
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
            :role="source.messageId || source.activityId ? 'button' : undefined"
            :tabindex="source.messageId || source.activityId ? 0 : undefined"
            :aria-label="source.label"
            @click.stop="openSource(source)"
            @keydown.enter.stop.prevent="openSource(source)"
            @keydown.space.stop.prevent="openSource(source)"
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
@import '@/modules/chat/styles/chat-tokens.scss';

.assistant-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 0 16px;
  margin-bottom: 14px;
  box-sizing: border-box;
}

.assistant-row--compact {
  align-items: flex-start;
  gap: 10px;
  margin-bottom: 10px;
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
  gap: 8px;
  margin: 0 0 4px 2px;
}

.assistant-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.assistant-name {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.assistant-ai {
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.assistant-time {
  margin-left: auto;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.assistant-compact {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 10px 12px;
  border-radius: $chat-radius-lg;
  border-bottom-left-radius: 4px;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: $chat-elev-flat;
  box-sizing: border-box;
}

.assistant-compact--decline,
.assistant-compact--personal-status {
  border-color: $chat-border;
}

.assistant-compact-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.assistant-compact-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  box-sizing: border-box;
}

.assistant-compact--already-escalated .assistant-compact-pill,
.assistant-compact--decline .assistant-compact-pill,
.assistant-compact--personal-status .assistant-compact-pill {
  @include chat-pill-neutral;
}

.assistant-compact-icon {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: inherit;
}

.assistant-compact-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: inherit;
}

.assistant-compact-time {
  margin-left: auto;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.assistant-compact-quote {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  min-height: 44px;
  padding: 0 8px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.assistant-compact-quote:active {
  opacity: 0.75;
}

.assistant-compact-quote-arrow {
  flex: 0 0 auto;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
}

.assistant-compact-quote-text {
  flex: 1;
  min-width: 0;
  display: block;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-ink-secondary;
}

.assistant-compact-body {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  word-break: break-word;
}

.assistant-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: $chat-radius-lg;
  border-bottom-left-radius: 4px;
  border: 1px solid $chat-border;
  background: $chat-surface;
  box-shadow: $chat-elev-flat;
  overflow: hidden;
  box-sizing: border-box;
}

.assistant-card::before {
  content: '';
  position: absolute;
  left: 0;
  top: 12px;
  bottom: 12px;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: $chat-brand-red;
}

.assistant-card--answer::before {
  background: $chat-ok-fg;
}

.assistant-card--undecided::before,
.assistant-card--confirming::before,
.assistant-card--public-only::before {
  background: $chat-warn-fg;
}

.assistant-card--passed-on::before,
.assistant-card--already-escalated::before,
.assistant-card--decline::before,
.assistant-card--personal-status::before {
  background: $chat-border;
}

.assistant-card--highlight {
  animation: card-flash 2.8s ease;
}

.assistant-label-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.assistant-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-blush;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-ink;
  box-sizing: border-box;
}

.assistant-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}

.assistant-card--answer .assistant-status-pill {
  @include chat-pill-success;
}

.assistant-card--undecided .assistant-status-pill,
.assistant-card--confirming .assistant-status-pill,
.assistant-card--public-only .assistant-status-pill {
  @include chat-pill-warning;
}

.assistant-card--passed-on .assistant-status-pill,
.assistant-card--already-escalated .assistant-status-pill,
.assistant-card--decline .assistant-status-pill,
.assistant-card--personal-status .assistant-status-pill {
  @include chat-pill-neutral;
}

.assistant-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: inherit;
}

.assistant-source-note {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.assistant-quoted {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.assistant-quoted-name {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.assistant-quoted-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.assistant-body {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  word-break: break-word;
}

.assistant-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
}

.assistant-suggestion {
  @include chat-chip-hit(34px);
  gap: 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;

  &::before {
    background: $chat-blush;
    border-color: $chat-blush-border;
  }
}

.assistant-suggestion:active {
  &::before {
    background: $chat-blush-subtle;
  }
}

.assistant-sources {
  display: flex;
  flex-wrap: wrap;
  gap: 0 6px;
  padding-top: 2px;
}

.assistant-source {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 44px;
  padding: 0 10px;
  border: none;
  border-radius: $chat-radius-pill;
  background: transparent;
  box-sizing: border-box;
  isolation: isolate;
  @include chat-focus-ring;

  &::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 8px;
    bottom: 8px;
    border-radius: $chat-radius-pill;
    background: $chat-soft;
    border: 1px solid $chat-divider;
    z-index: -1;
  }
}

.assistant-source--link {
  &::before {
    background: $chat-surface;
    border-color: $chat-border;
  }
}

.assistant-source-icon {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: $chat-muted;
}

.assistant-source-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

@keyframes card-flash {
  0%, 100% { box-shadow: $chat-elev-flat; }
  15% { box-shadow: 0 0 0 3px rgba(230, 57, 70, 0.22); }
  55% { box-shadow: 0 0 0 2px rgba(230, 57, 70, 0.1); }
}
</style>
