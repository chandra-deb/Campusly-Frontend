<script setup lang="ts">
import ChatAvatar from '../chat-avatar.vue';
</script>

<template>
  <view id="assistant-typing" class="typing-row">
    <ChatAvatar name="Campusly Assistant" :size="64" agent />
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
.typing-row {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  padding: 0 24rpx;
  margin-bottom: 24rpx;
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
  gap: 10rpx;
  margin: 0 0 7rpx 8rpx;
}

.typing-name-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.typing-name {
  font-size: 21rpx;
  font-weight: 800;
  color: #4c1d95;
}

.typing-ai {
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #ede9fe;
  color: #5b4bd6;
  font-size: 15rpx;
  font-weight: 800;
  letter-spacing: 0.4rpx;
}

.typing-bubble {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 14rpx;
  padding: 18rpx 22rpx;
  border-radius: 8rpx 26rpx 26rpx 26rpx;
  border: 1rpx solid #e7e2ff;
  background: linear-gradient(120deg, #fbfaff 0%, #f4f1ff 50%, #fbfaff 100%);
  background-size: 200% 100%;
  box-shadow: 0 8rpx 24rpx rgba(91, 75, 214, 0.07);
  animation: typing-shimmer 2.4s ease-in-out infinite;
  box-sizing: border-box;
  overflow: hidden;
}

.typing-dots {
  display: flex;
  align-items: center;
  gap: 7rpx;
}

.typing-dot {
  width: 11rpx;
  height: 11rpx;
  border-radius: 50%;
  background: #8b7cf6;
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
  font-size: 21rpx;
  line-height: 1.35;
  font-weight: 600;
  color: #6d5bd0;
}

@keyframes typing-bounce {
  0%,
  60%,
  100% {
    transform: translateY(0);
    opacity: 0.45;
  }
  30% {
    transform: translateY(-6rpx);
    opacity: 1;
  }
}

@keyframes typing-shimmer {
  0%,
  100% {
    background-position: 0% 50%;
  }
  50% {
    background-position: 100% 50%;
  }
}
</style>
