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
    /** Leaders only: this message is stored as an active knowledge item. */
    remembered?: boolean;
  }>(),
  {
    replyTo: null,
    highlight: false,
    showSender: true,
    senderRole: null,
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
  <view :class="['message-row', { 'message-row--mine': mine }]">
    <ChatAvatar
      v-if="!mine"
      :name="message.senderName"
      :seed="message.senderId"
      :size="64"
    />
    <view class="message-main">
      <view v-if="showSender && !mine" class="sender-row">
        <text class="sender-name">{{ message.senderName }}</text>
        <text v-if="senderRole === 'leader'" class="sender-tag">Leader</text>
      </view>
      <view
        :class="[
          'bubble',
          mine ? 'bubble--mine' : 'bubble--other',
          { 'bubble--highlight': highlight, 'bubble--recalled': message.recalled },
        ]"
        @longpress.stop="onLongPress"
      >
        <view v-if="message.recalled" class="bubble-text">
          <text class="recalled-text">Message recalled</text>
        </view>
        <template v-else>
          <view
            v-if="replyTo"
            class="quoted"
            @click.stop="emit('jump', replyTo.id)"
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
              aria-label="View Scheduled"
              @click.stop="openScheduled"
            >
              <up-icon name="clock" size="12" color="#1d4ed8" />
              <text>View Scheduled</text>
            </view>
          </view>
          <view class="bubble-text">
            <MarkdownBody :content="message.text" :mentions="message.mentions" />
          </view>
        </template>
      </view>
      <view :class="['bubble-meta', { 'bubble-meta--mine': mine }]">
        <text class="bubble-time">{{ formatTime(message.createdAt) }}</text>
      </view>
      <view
        v-if="remembered && !message.recalled"
        :class="['remembered', { 'remembered--mine': mine }]"
        @click.stop="emit('undo-knowledge', message)"
      >
        <text class="remembered-spark">✦</text>
        <text class="remembered-label">Remembered for assistant</text>
        <text class="remembered-action">Undo</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.message-row {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  padding: 0 24rpx;
  margin-bottom: 20rpx;
  box-sizing: border-box;
}

.message-row--mine {
  justify-content: flex-end;
}

.message-main {
  display: flex;
  flex-direction: column;
  max-width: 76%;
  min-width: 0;
}

.sender-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
  margin: 0 0 6rpx 8rpx;
}

.sender-name {
  font-size: 20rpx;
  font-weight: 700;
  color: #71717a;
}

.sender-tag {
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #fef3c7;
  color: #92400e;
  font-size: 16rpx;
  font-weight: 800;
  letter-spacing: 0.3rpx;
}

.bubble {
  position: relative;
  padding: 18rpx 22rpx;
  border-radius: 24rpx;
  box-sizing: border-box;
  transition: box-shadow 0.2s ease;
}

.bubble--other {
  background: #ffffff;
  border: 1rpx solid #efeff1;
  border-bottom-left-radius: 8rpx;
  box-shadow: 0 6rpx 18rpx rgba(24, 24, 27, 0.04);
}

.bubble--mine {
  background: linear-gradient(145deg, #e63946 0%, #ef4f4f 100%);
  border-bottom-right-radius: 8rpx;
  box-shadow: 0 8rpx 20rpx rgba(230, 57, 70, 0.18);
}

.bubble--highlight {
  animation: bubble-flash 2.8s ease;
}

.bubble--recalled,
.bubble--mine.bubble--recalled {
  background: #f4f4f5;
  border: 1rpx solid #e4e4e7;
  box-shadow: none;
}

.bubble-text {
  --md-mention-color: #2563eb;
  --md-mention-agent-color: #5b4bd6;
  font-size: 28rpx;
  line-height: 1.48;
  color: #18181b;
  word-break: break-word;
}

.notice-badge-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx;
  margin-bottom: 10rpx;
}

.notice-scheduled-link {
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  background: #ffffff;
  border: 1rpx solid #bfdbfe;
  font-size: 17rpx;
  font-weight: 800;
  color: #1d4ed8;
}

.notice-badge {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: #eff6ff;
  border: 1rpx solid #bfdbfe;
  box-sizing: border-box;
}

.notice-badge-text {
  font-size: 18rpx;
  font-weight: 800;
  letter-spacing: 0.2rpx;
  color: #1d4ed8;
  word-break: break-word;
}

.bubble--mine .notice-badge {
  background: rgba(255, 255, 255, 0.18);
  border-color: rgba(255, 255, 255, 0.4);
}

.bubble--mine .notice-badge-text {
  color: #ffffff;
}

.bubble--mine .notice-scheduled-link {
  background: rgba(255, 255, 255, 0.18);
  border-color: rgba(255, 255, 255, 0.4);
  color: #ffffff;
}

.bubble--mine .bubble-text {
  --md-mention-color: #fff1f2;
  --md-mention-agent-color: #ffffff;
  color: #ffffff;
}

.bubble--mine .bubble-text :deep(.md-mention) {
  text-decoration: underline;
  text-decoration-color: rgba(255, 255, 255, 0.5);
}

.bubble--mine .bubble-text :deep(.md-link) {
  background: rgba(255, 255, 255, 0.18);
  border-color: rgba(255, 255, 255, 0.38);
  color: #ffffff;
}

.bubble--mine .bubble-text :deep(.md-link:active) {
  background: rgba(255, 255, 255, 0.28);
}

.bubble--mine .bubble-text :deep(.md-code-inline) {
  background: rgba(255, 255, 255, 0.2);
  color: #ffffff;
}

.bubble--mine .bubble-text :deep(.md-code-block) {
  background: rgba(255, 255, 255, 0.16);
}

.bubble--mine .bubble-text :deep(.md-code-text) {
  color: #ffffff;
}

.bubble--mine .bubble-text :deep(.md-marker) {
  color: rgba(255, 255, 255, 0.85);
}

.bubble--mine .bubble-text :deep(.md-quoted) {
  border-left-color: rgba(255, 255, 255, 0.65);
}

.bubble--mine .bubble-text :deep(.md-hr) {
  background: rgba(255, 255, 255, 0.35);
}

.bubble--mine .bubble-text :deep(.md-table) {
  border-color: rgba(255, 255, 255, 0.3);
}

.bubble--mine .bubble-text :deep(.md-tr) {
  border-bottom-color: rgba(255, 255, 255, 0.25);
}

.bubble--mine .bubble-text :deep(.md-td) {
  border-right-color: rgba(255, 255, 255, 0.25);
}

.bubble--mine .bubble-text :deep(.md-tr--head) {
  background: rgba(255, 255, 255, 0.12);
}

.bubble--recalled .bubble-text,
.bubble--mine.bubble--recalled .bubble-text {
  color: #a1a1aa;
}

.recalled-text {
  font-size: 24rpx;
  font-style: italic;
  color: #a1a1aa;
}

.quoted {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  margin-bottom: 12rpx;
  padding: 10rpx 14rpx;
  border-left: 4rpx solid #e63946;
  border-radius: 8rpx;
  background: rgba(24, 24, 27, 0.045);
}

.bubble--mine .quoted {
  border-left-color: rgba(255, 255, 255, 0.75);
  background: rgba(255, 255, 255, 0.14);
}

.quoted-name {
  font-size: 19rpx;
  font-weight: 800;
  color: #e63946;
}

.bubble--mine .quoted-name {
  color: #ffe4e6;
}

.quoted-text {
  font-size: 21rpx;
  line-height: 1.35;
  color: #52525b;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.bubble--mine .quoted-text {
  color: #ffe4e6;
}

.bubble-meta {
  display: flex;
  align-items: center;
  gap: 8rpx;
  margin-top: 5rpx;
  padding-left: 8rpx;
}

.bubble-meta--mine {
  justify-content: flex-end;
  padding-right: 6rpx;
}

.bubble-time {
  font-size: 18rpx;
  color: #71717a;
}

.remembered {
  display: flex;
  align-items: center;
  gap: 6rpx;
  align-self: flex-start;
  margin-top: 6rpx;
  padding: 4rpx 10rpx 4rpx 8rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.72);
  border: 1rpx solid rgba(24, 24, 27, 0.07);
}

.remembered--mine {
  align-self: flex-end;
  margin-right: 6rpx;
}

.remembered-spark {
  font-size: 16rpx;
  color: #6d5bd0;
}

.remembered-label {
  font-size: 17rpx;
  font-weight: 600;
  color: #71717a;
}

.remembered-action {
  font-size: 17rpx;
  font-weight: 800;
  color: #5b4bd6;
}

.remembered:active {
  background: #ede9fe;
}

@keyframes bubble-flash {
  0%, 100% { box-shadow: none; }
  12% { box-shadow: 0 0 0 6rpx rgba(230, 57, 70, 0.22); }
  50% { box-shadow: 0 0 0 4rpx rgba(230, 57, 70, 0.12); }
}
</style>
