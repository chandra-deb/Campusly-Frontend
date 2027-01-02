<script setup lang="ts">
import { computed } from 'vue';
import type { AssistantOutcome, AssistantSource, ChatMessage } from '../models/chat.types';
import MarkdownBody from './markdown-body.vue';

const props = withDefaults(
  defineProps<{
    message: ChatMessage;
    replyTo?: ChatMessage | null;
    /** The message rendered just before this one, for quote de-duplication. */
    previousId?: string;
    highlight?: boolean;
    isLatestAssistantTurn?: boolean;
  }>(),
  {
    replyTo: null,
    previousId: '',
    highlight: false,
    isLatestAssistantTurn: true,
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

const showDisambiguationChoices = computed(
  () =>
    outcome.value === 'choose-activity' &&
    props.isLatestAssistantTurn &&
    Array.isArray(reply.value?.suggestions) &&
    reply.value.suggestions.length > 0,
);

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

function sendSuggestion(message: string) {
  const trimmed = typeof message === 'string' ? message.trim() : '';
  if (!trimmed) return;
  emit('suggestion', trimmed);
}
</script>

<template>
  <view
    :class="[
      'assistant-row',
      { 'assistant-row--compact': compact, 'assistant-row--highlight': highlight },
    ]"
    @longpress.stop="emit('longpress', message)"
  >
    <view class="assistant-eyebrow">
      <text class="assistant-mark">✦</text>
      <text class="assistant-name">Assistant</text>
      <text class="assistant-sep">·</text>
      <text v-if="compact" class="assistant-compact-icon">{{ compactIcon }}</text>
      <view v-else class="assistant-status-dot" />
      <text class="assistant-label">{{ outcomeLabel }}</text>
    </view>

    <view
      v-if="compact && compactQuoteLabel && replyTo"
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

    <view
      v-else-if="showQuoted && replyTo"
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

    <view v-if="showDisambiguationChoices" class="assistant-choices">
      <view
        v-for="suggestion in reply.suggestions"
        :key="suggestion.label"
        class="assistant-choice"
        role="button"
        tabindex="0"
        :aria-label="suggestion.label"
        @click.stop="sendSuggestion(suggestion.message)"
        @keydown.enter.stop.prevent="sendSuggestion(suggestion.message)"
        @keydown.space.stop.prevent="sendSuggestion(suggestion.message)"
      >
        <text>{{ suggestion.label }}</text>
        <text class="assistant-choice-arrow">›</text>
      </view>
    </view>

    <view v-if="reply?.sources?.length" class="assistant-links">
      <template v-for="(source, index) in reply.sources" :key="openSourceKey(source, index)">
        <text v-if="index > 0" class="assistant-link-sep">·</text>
        <view
          class="assistant-link"
          role="button"
          tabindex="0"
          :aria-label="source.label"
          :data-kind="source.activityId ? 'activity' : source.messageId ? 'message' : 'text'"
          @click.stop="openSource(source)"
          @keydown.enter.stop.prevent="openSource(source)"
          @keydown.space.stop.prevent="openSource(source)"
        >
          <text class="assistant-link-icon">{{ source.activityId ? '◆' : source.messageId ? '↗' : '·' }}</text>
          <text class="assistant-link-label">{{ source.label }}</text>
          <text v-if="source.activityId" class="assistant-link-arrow">›</text>
        </view>
      </template>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.assistant-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 0 16px;
  margin-bottom: 14px;
  box-sizing: border-box;
}

.assistant-row--compact {
  margin-bottom: 10px;
}

.assistant-row--highlight {
  animation: assistant-flash 2.8s ease;
}

.assistant-eyebrow {
  display: flex;
  align-items: center;
  gap: 5px;
}

.assistant-mark {
  font-size: $chat-text-label;
  line-height: 1;
  color: $chat-brand-red;
}

.assistant-name {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-ink-secondary;
  white-space: nowrap;
}

.assistant-sep {
  font-size: $chat-text-meta;
  line-height: 1;
  color: $chat-muted;
}

.assistant-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: $chat-gradient-signature;
  flex-shrink: 0;
}

.assistant-compact-icon {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: $chat-muted;
}

.assistant-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-answer-fg;
}

.assistant-compact-quote {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  min-height: $chat-tap-min;
  padding: 0 8px;
  border-radius: $chat-radius-sm;
  background: $chat-quote-bg;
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

.assistant-quoted {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 2px;
  min-height: $chat-tap-min;
  padding: 7px 10px;
  border-radius: $chat-radius-control;
  background: $chat-quote-bg;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.assistant-quoted-name {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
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

.assistant-choices {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 10px;
  margin-top: 4px;
}

.assistant-choice {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: $chat-tap-min;
  padding: 0 2px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  @include chat-focus-ring;
}

.assistant-choice-arrow {
  font-size: $chat-text-label;
  line-height: 1;
  color: $chat-muted;
}

.assistant-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 6px;
  width: 100%;
  margin-top: 8px;
  padding-top: 4px;
  border-top: 1px solid $chat-divider;
  box-sizing: border-box;
}

.assistant-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: $chat-tap-min;
  padding: 0 2px;
  color: $chat-brand-ink;
  @include chat-focus-ring;
}

.assistant-link-icon {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: $chat-brand-ink;
}

.assistant-link-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.assistant-link-arrow {
  font-size: $chat-text-label;
  line-height: 1;
  font-weight: 700;
  color: $chat-ink-secondary;
}

.assistant-link-sep {
  font-size: $chat-text-label;
  line-height: 1;
  color: $chat-muted;
}

@keyframes assistant-flash {
  0%, 100% { background: transparent; }
  20% { background: $chat-blush-subtle; }
}
</style>
