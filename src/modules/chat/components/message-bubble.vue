<script setup lang="ts">
import type { ChatMessage } from '../models/chat.types';
import { formatTime } from '../utils/chat-time';
import ChatAvatar from './chat-avatar.vue';
import MarkdownBody from './markdown-body.vue';

const props = withDefaults(
  defineProps<{
    message: ChatMessage;
    mine: boolean;
    replyTo?: ChatMessage | null;
    highlight?: boolean;
    showSender?: boolean;
    senderRole?: 'leader' | 'member' | null;
    /** Same-sender follow-up: no avatar or card header, timestamp bottom-right. */
    continued?: boolean;
    /** Leaders only: this message is stored as an active knowledge item. */
    remembered?: boolean;
  }>(),
  {
    replyTo: null,
    highlight: false,
    showSender: true,
    senderRole: null,
    continued: false,
    remembered: false,
  },
);

const emit = defineEmits<{
  (event: 'longpress', message: ChatMessage): void;
  (event: 'jump', messageId: string): void;
  (event: 'undo-knowledge', message: ChatMessage): void;
  (event: 'open-scheduled', scheduledActionId: string): void;
}>();

function onLongPress() {
  if (props.message.recalled) return;
  emit('longpress', props.message);
}

function openScheduled() {
  const id = props.message.orgNotice?.scheduledActionId;
  if (typeof id === 'string' && id.trim()) {
    emit('open-scheduled', id.trim());
  }
}
</script>

<template>
  <view
    :class="[
      'message-row',
      { 'message-row--mine': mine, 'message-row--continued': continued },
    ]"
  >
    <ChatAvatar
      v-if="!mine && !continued"
      :name="message.senderName"
      :seed="message.senderId"
      :size="30"
    />
    <view :class="['message-main', { 'message-main--mine': mine }]">
      <view
        :class="[
          'message-card',
          mine ? 'message-card--mine' : 'message-card--other',
          {
            'message-card--continued': continued,
            'message-card--highlight': highlight,
            'message-card--recalled': message.recalled,
          },
        ]"
        @longpress.stop="onLongPress"
      >
        <view v-if="!continued" class="card-head">
          <view class="sender-wrap">
            <text class="sender-name">{{ mine ? 'You' : message.senderName }}</text>
            <text v-if="senderRole === 'leader'" class="micro-tag micro-tag--org">Organizer</text>
          </view>
          <text class="card-time">{{ formatTime(message.createdAt) }}</text>
        </view>
        <template v-if="!message.recalled">
          <view
            v-if="replyTo"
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
          <view v-if="message.orgNotice" class="notice-badge-row">
            <view class="notice-badge">
              <text class="notice-badge-text">✦ Official Notice · {{ message.orgNotice.orgName }}</text>
            </view>
            <view
              v-if="message.orgNotice.scheduledActionId"
              class="notice-scheduled-link"
              data-action="open-scheduled"
              role="button"
              tabindex="0"
              aria-label="View Scheduled"
              @click.stop="openScheduled"
              @keydown.enter.stop.prevent="openScheduled"
              @keydown.space.stop.prevent="openScheduled"
            >
              <up-icon name="clock" size="12" color="#C82333" />
              <text>View Scheduled</text>
            </view>
          </view>
        </template>
        <view :class="['card-content', { 'card-content--continued': continued }]">
          <view v-if="message.recalled" class="bubble-text">
            <text class="recalled-text">Message recalled</text>
          </view>
          <view v-else class="bubble-text">
            <MarkdownBody :content="message.text" :mentions="message.mentions" />
          </view>
          <text v-if="continued" class="card-time card-time--bottom">
            {{ formatTime(message.createdAt) }}
          </text>
        </view>
      </view>
      <view
        v-if="remembered && !message.recalled"
        :class="['remembered', { 'remembered--mine': mine }]"
        role="button"
        tabindex="0"
        aria-label="Undo remembering this message for the assistant"
        @click.stop="emit('undo-knowledge', message)"
        @keydown.enter.stop.prevent="emit('undo-knowledge', message)"
        @keydown.space.stop.prevent="emit('undo-knowledge', message)"
      >
        <text class="remembered-spark">✦</text>
        <text class="remembered-label">Remembered for assistant</text>
        <text class="remembered-action">Undo</text>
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

.message-row--mine {
  justify-content: flex-end;
}

.message-row--continued:not(.message-row--mine) {
  padding-left: 54px;
}

.message-main {
  display: flex;
  flex-direction: column;
  max-width: 78%;
  min-width: 0;
}

.message-main--mine {
  align-items: flex-end;
  max-width: 82%;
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

.message-card--mine {
  background: $chat-peach-wash;
  border: 1px solid $chat-peach-border;
  color: $chat-ink;
  box-shadow: $chat-elev-card;
}

.message-card--highlight {
  animation: bubble-flash 2.8s ease;
}

.message-card--recalled,
.message-card--mine.message-card--recalled {
  background: $chat-soft;
  border: 1px solid $chat-border;
  box-shadow: none;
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

.micro-tag {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  border: 1px solid transparent;
  background: $chat-neu-bg;
  color: $chat-neu-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.micro-tag--org {
  background: $chat-org-tag-bg;
  color: $chat-org-tag-fg;
}

.card-content--continued {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 10px;
}

.card-content--continued .bubble-text {
  flex: 1;
  min-width: 0;
}

.card-time--bottom {
  margin-left: auto;
}

.bubble-text {
  --md-mention-color: #{$chat-brand-ink};
  --md-mention-agent-color: #{$chat-brand-ink};
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  word-break: break-word;
}

.notice-badge-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}

.notice-scheduled-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 44px;
  padding: 0 10px;
  border-radius: $chat-radius-pill;
  background: $chat-surface;
  border: 1px solid $chat-blush-border;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.notice-badge {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 4px 10px;
  border-radius: $chat-radius-pill;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  box-sizing: border-box;
}

.notice-badge-text {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: $chat-neu-fg;
  word-break: break-word;
}

.message-card--mine .notice-badge {
  background: rgba(255, 255, 255, 0.62);
  border-color: $chat-peach-border;
}

.message-card--mine .notice-badge-text {
  color: $chat-ink-secondary;
}

.message-card--mine .notice-scheduled-link {
  background: $chat-surface;
  border-color: $chat-peach-border;
  color: $chat-brand-ink;
}

.message-card--mine .bubble-text {
  --md-mention-color: #{$chat-brand-ink};
  --md-mention-agent-color: #{$chat-brand-ink};
  color: $chat-ink;
}

.message-card--mine .bubble-text :deep(.md-mention) {
  text-decoration: underline;
  text-decoration-color: $chat-peach-border;
}

.message-card--mine .bubble-text :deep(.md-link) {
  color: $chat-brand-ink;
}

.message-card--mine .bubble-text :deep(.md-link::before) {
  background: $chat-surface;
  border-color: $chat-peach-border;
}

.message-card--mine .bubble-text :deep(.md-code-inline) {
  background: rgba(255, 255, 255, 0.62);
  color: $chat-ink;
}

.message-card--mine .bubble-text :deep(.md-code-block) {
  background: rgba(255, 255, 255, 0.62);
  border-color: $chat-peach-border;
}

.message-card--mine .bubble-text :deep(.md-code-text) {
  color: $chat-ink;
}

.message-card--mine .bubble-text :deep(.md-marker) {
  color: $chat-muted;
}

.message-card--mine .bubble-text :deep(.md-quoted) {
  background: rgba(255, 255, 255, 0.62);
  border-color: $chat-peach-border;
}

.message-card--mine .bubble-text :deep(.md-hr) {
  background: $chat-peach-border;
}

.message-card--mine .bubble-text :deep(.md-table) {
  border-color: $chat-peach-border;
}

.message-card--mine .bubble-text :deep(.md-tr) {
  border-bottom-color: $chat-peach-border;
}

.message-card--mine .bubble-text :deep(.md-td) {
  border-right-color: $chat-peach-border;
}

.message-card--mine .bubble-text :deep(.md-tr--head) {
  background: rgba(255, 255, 255, 0.5);
}

.message-card--recalled .bubble-text,
.message-card--mine.message-card--recalled .bubble-text {
  color: $chat-muted;
}

.recalled-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-style: italic;
  color: $chat-muted;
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

.message-card--mine .quoted {
  background: rgba(255, 255, 255, 0.62);
  border-color: $chat-peach-border;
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

.remembered {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: flex-start;
  min-height: 44px;
  margin-top: 0;
  padding: 0 10px;
  border: none;
  background: transparent;
  border-radius: $chat-radius-pill;
  box-sizing: border-box;
  isolation: isolate;
  font-family: var(--chat-font);
  @include chat-focus-ring;

  &::before {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 6px;
    bottom: 6px;
    border-radius: $chat-radius-pill;
    background: $chat-blush-subtle;
    border: 1px solid $chat-blush-border;
    z-index: -1;
  }
}

.remembered--mine {
  align-self: flex-end;
}

.remembered-spark {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: $chat-brand-red;
}

.remembered-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.remembered-action {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-brand-ink;
}

.remembered:active {
  &::before {
    background: $chat-blush;
  }
}

@keyframes bubble-flash {
  0%, 100% { box-shadow: $chat-elev-card; }
  12% { box-shadow: 0 0 0 3px rgba(230, 57, 70, 0.22); }
  50% { box-shadow: 0 0 0 2px rgba(230, 57, 70, 0.12); }
}
</style>
