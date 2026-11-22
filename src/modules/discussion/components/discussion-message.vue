<template>
  <view class="message-row" :class="{ 'message-row--mine': mine }">
    <view class="message-avatar" :class="{ 'message-avatar--president': message.presidentPost }">
      {{ label.charAt(0) }}
    </view>
    <view class="message-main">
      <view class="message-meta">
        <text class="message-author">{{ label }}</text>
        <text v-if="message.kind === 'notice'" class="badge badge--notice">Official notice</text>
        <text v-else-if="message.presidentPost" class="badge badge--president">President</text>
        <text v-if="message.visibility === 'private'" class="badge badge--private">🔒 Private inquiry</text>
        <text class="message-time">{{ time }}</text>
      </view>
      <view class="message-bubble" :class="{
        'message-bubble--mine': mine,
        'message-bubble--notice': message.kind === 'notice',
        'message-bubble--pending': message.delivery === 'pending',
        'message-bubble--failed': message.delivery === 'failed',
      }">
        <text v-if="message.replyToMessageId" class="reply-context">{{ parent ? parent.body : 'Reply' }}</text>
        <text class="message-body">{{ message.body }}</text>
      </view>
      <view v-if="!message.delivery" class="message-actions">
        <button class="message-action" @click="$emit('reply', message)">Reply</button>
        <button v-if="canPin" class="message-action" :disabled="pinDisabled" @click="$emit('pin')">Pin notice</button>
      </view>
      <view v-if="message.delivery" class="delivery-row">
        <text v-if="message.delivery === 'pending'" class="delivery delivery--pending">Sending…</text>
        <view v-else class="delivery delivery--failed" @click="$emit('retry', message)">
          <text>Failed to send · Tap to retry</text>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { DiscussionMessage } from '@/app/data/models/discussion.models';

const props = defineProps<{ message: DiscussionMessage; mine: boolean; parent?: DiscussionMessage; canPin?: boolean; pinDisabled?: boolean }>();
defineEmits<{ retry: [message: DiscussionMessage]; reply: [message: DiscussionMessage]; pin: [] }>();

// Prefer the sender's display name when the API provides one; fall back to the
// authenticated attribution it always provides rather than inventing an identity.
const label = computed(() => {
    if (props.mine) return 'You';
    if (props.message.presidentPost) return 'President';
    return props.message.senderName || `Member #${props.message.senderId}`;
});
const time = computed(() => {
    const date = new Date(props.message.createdAt);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
});
</script>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.message-row {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
  padding: 12rpx 0;

  &--mine {
    flex-direction: row-reverse;
    .message-main { align-items: flex-end; }
    .message-meta { flex-direction: row-reverse; }
  }
}

.message-avatar {
  width: 64rpx;
  height: 64rpx;
  border-radius: 50%;
  background: $primary-light;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28rpx;
  font-weight: 700;
  flex: none;

  &--president { background: $primary-gradient; }
}

.message-main { display: flex; flex-direction: column; max-width: 78%; min-width: 0; }

.message-meta {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin-bottom: 8rpx;
  flex-wrap: wrap;
}

.message-author { font-size: 24rpx; font-weight: 600; color: $text-primary; }
.message-time { font-size: 20rpx; color: $text-hint; }

.badge {
  font-size: 18rpx;
  padding: 2rpx 10rpx;
  border-radius: 999rpx;

  &--private { background: #efebf9; color: #513581; }
  &--notice { background: #fff1e6; color: #c26000; }
  &--president { background: #fdecee; color: $primary-dark; }
}

.message-bubble {
  background: $surface;
  border: 1rpx solid $border;
  border-radius: 8rpx 24rpx 24rpx 24rpx;
  padding: 18rpx 22rpx;

  &--mine {
    background: $primary-gradient;
    border-color: transparent;
    border-radius: 24rpx 8rpx 24rpx 24rpx;
    .message-body { color: #fff; }
  }
  &--notice { border-left: 6rpx solid $secondary; background: #fffaf3; }
  &--pending { opacity: 0.6; }
  &--failed { border-color: $error; }
}

.message-body { font-size: 28rpx; line-height: 1.55; color: $text-primary; word-break: break-word; }
.reply-context { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; border-left: 3rpx solid currentColor; padding-left: 12rpx; margin-bottom: 12rpx; opacity: .8; color: $text-secondary; font-size: 24rpx; }
.message-bubble--mine .reply-context { color: #fff; }
.message-actions { display: flex; }
.message-action { margin: 0; min-height: 36px; padding: 0 8px; background: transparent; color: $primary-dark; font-size: 12px; }
.message-action::after { border: 0; }
.delivery-row { margin-top: 6rpx; }
.delivery { font-size: 20rpx; &--pending { color: $text-hint; } &--failed { color: $error; } }
</style>
