<script setup lang="ts">
import { computed } from 'vue';
import type { AssistantOutcome, ChatMessage } from '../models/chat.types';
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

/** Maya is the group assistant's participant name; treat legacy labels as her. */
const displayName = computed(() => {
  const raw = (props.message.senderName ?? '').trim();
  const lower = raw.toLowerCase();
  if (!raw || lower === 'assistant' || lower === 'campusly assistant') return 'Maya';
  return raw;
});

const outcome = computed<AssistantOutcome>(() => reply.value?.outcome ?? 'answer');

/** A quotation repeating the message right above adds no information. */
const showQuoted = computed(
  () =>
    Boolean(props.replyTo) &&
    props.replyTo?.id !== props.previousId &&
    Boolean(props.replyTo?.text?.trim()),
);

const showDisambiguationChoices = computed(
  () =>
    outcome.value === 'choose-activity' &&
    props.isLatestAssistantTurn &&
    Array.isArray(reply.value?.suggestions) &&
    reply.value.suggestions.length > 0,
);

function sendSuggestion(message: string) {
  const trimmed = typeof message === 'string' ? message.trim() : '';
  if (!trimmed) return;
  emit('suggestion', trimmed);
}
</script>

<template>
  <view class="message-row">
    <ChatAvatar :name="displayName" :seed="message.senderId" :size="30" />
    <view class="message-main">
      <view
        :class="[
          'message-card',
          'message-card--other',
          { 'message-card--highlight': highlight },
        ]"
        @longpress.stop="emit('longpress', message)"
      >
        <view class="card-head">
          <view class="sender-wrap">
            <text class="sender-name">{{ displayName }}</text>
          </view>
          <text class="card-time">{{ formatTime(message.createdAt) }}</text>
        </view>
        <view
          v-if="showQuoted && replyTo"
          class="quoted"
          role="button"
          tabindex="0"
          aria-label="Jump to quoted message"
          @click.stop="emit('jump', replyTo.id)"
          @keydown.enter.stop.prevent="emit('jump', replyTo.id)"
          @keydown.space.stop.prevent="emit('jump', replyTo.id)"
        >
          <text class="quoted-name">{{ replyTo.senderName }}</text>
          <text class="quoted-text">{{ replyTo.text }}</text>
        </view>
        <view class="bubble-text">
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
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.message-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 0 16px;
  margin-bottom: 10px;
  box-sizing: border-box;
}

.message-main {
  display: flex;
  flex-direction: column;
  max-width: 78%;
  min-width: 0;
}

.message-card {
  width: 100%;
  padding: 9px 11px;
  border-radius: $chat-radius-card;
  box-sizing: border-box;
  transition: box-shadow 0.2s ease;
  @include chat-focus-ring;
}

.message-card--other {
  background: $chat-surface;
  border: 1px solid $chat-card-border;
  color: $chat-ink;
  box-shadow: $chat-elev-card;
}

.message-card--highlight {
  animation: bubble-flash 2.8s ease;
}

.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 3px;
}

.sender-wrap {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.sender-name {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-ink;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-time {
  flex-shrink: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  white-space: nowrap;
}

.quoted {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 8px;
  padding: 8px 10px;
  border: 1px solid $chat-quote-border;
  border-radius: $chat-radius-control;
  background: $chat-quote-bg;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.quoted-name {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-ink-secondary;
}

.quoted-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.bubble-text {
  --md-mention-color: #{$chat-brand-ink};
  --md-mention-agent-color: #{$chat-brand-ink};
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

@keyframes bubble-flash {
  0%, 100% { box-shadow: $chat-elev-card; }
  12% { box-shadow: 0 0 0 3px rgba(230, 57, 70, 0.22); }
  50% { box-shadow: 0 0 0 2px rgba(230, 57, 70, 0.12); }
}
</style>
