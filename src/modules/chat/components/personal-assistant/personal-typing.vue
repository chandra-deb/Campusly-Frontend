<script setup lang="ts">
import ChatAvatar from '../chat-avatar.vue';
</script>

<template>
  <view id="assistant-typing" class="typing-row">
    <ChatAvatar name="Campusly Assistant" :size="30" agent />
    <view class="typing-main">
      <view class="typing-head">
        <view class="typing-name-row">
          <text class="typing-name">Campusly Assistant</text>
          <text class="typing-ai">AI</text>
        </view>
      </view>
      <view class="typing-bubble">
        <view class="typing-dots">
          <view class="typing-dot typing-dot--1" />
          <view class="typing-dot typing-dot--2" />
          <view class="typing-dot typing-dot--3" />
        </view>
        <text class="typing-label">Working on it…</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.typing-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 0 16px;
  margin-bottom: 14px;
  box-sizing: border-box;
}

.typing-main {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  max-width: 88%;
}

.typing-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 4px 2px;
}

.typing-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.typing-name {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.typing-ai {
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

.typing-bubble {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border-radius: $chat-radius-lg;
  border-bottom-left-radius: 4px;
  border: 1px solid $chat-border;
  background: $chat-surface;
  box-shadow: $chat-elev-flat;
  animation: typing-shimmer 2.4s ease-in-out infinite;
  box-sizing: border-box;
  overflow: hidden;
}

.typing-dots {
  display: flex;
  align-items: center;
  gap: 4px;
}

.typing-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: $chat-brand-red;
  animation: typing-bounce 1.1s ease-in-out infinite;
}

.typing-dot--1 {
  animation-delay: 0ms;
}

.typing-dot--2 {
  animation-delay: 140ms;
}

.typing-dot--3 {
  animation-delay: 280ms;
}

.typing-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

@keyframes typing-bounce {
  0%,
  60%,
  100% {
    transform: translateY(0);
    opacity: 0.45;
  }
  30% {
    transform: translateY(-3px);
    opacity: 1;
  }
}

@keyframes typing-shimmer {
  0%,
  100% {
    background-color: $chat-surface;
    border-color: $chat-border;
  }
  50% {
    background-color: $chat-blush-subtle;
    border-color: $chat-blush-border;
  }
}
</style>
