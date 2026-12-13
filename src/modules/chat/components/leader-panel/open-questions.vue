<script setup lang="ts">
import type { OpenQuestion } from '../../models/chat.types';
import { formatShortDate } from '../../utils/chat-time';

defineProps<{
  questions: OpenQuestion[];
}>();

const emit = defineEmits<{
  (event: 'jump', question: OpenQuestion): void;
  (event: 'dismiss', question: OpenQuestion): void;
}>();
</script>

<template>
  <view class="panel-card">
    <view class="panel-head">
      <view class="panel-title-row">
        <text class="panel-title">Open questions</text>
        <text v-if="questions.length" class="panel-count">{{ questions.length }}</text>
      </view>
      <text class="panel-subtitle">Needs a leader’s answer</text>
    </view>

    <view v-if="!questions.length" class="panel-empty">
      <text class="panel-empty-icon">✓</text>
      <view class="panel-empty-copy">
        <text class="panel-empty-title">Nothing waiting</text>
        <text class="panel-empty-text">The assistant is handling routine questions.</text>
      </view>
    </view>

    <view
      v-for="question in questions"
      :key="question.id"
      class="question-row"
      @click="emit('jump', question)"
    >
      <view :class="['question-mark', { 'question-mark--conflict': question.kind === 'conflict' }]">
        <text>{{ question.kind === 'conflict' ? '!' : '?' }}</text>
      </view>
      <view class="question-copy">
        <view class="question-meta-row">
          <text class="question-asker">{{ question.askerName }}</text>
          <text class="question-dot">·</text>
          <text class="question-time">{{ formatShortDate(question.createdAt) }}</text>
          <text v-if="question.kind === 'conflict'" class="question-tag">Conflict</text>
        </view>
        <text class="question-text">{{ question.questionText }}</text>
        <text v-if="question.note" class="question-note">{{ question.note }}</text>
        <view class="question-actions">
          <text class="question-open">Go to question</text>
          <text class="question-dismiss" @click.stop="emit('dismiss', question)">Dismiss</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.panel-card {
  background: #ffffff;
  border-radius: 24rpx;
  border: 1rpx solid #efeff1;
  padding: 24rpx;
  box-shadow: 0 10rpx 24rpx rgba(24, 24, 27, 0.04);
}

.panel-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2rpx;
  margin-bottom: 18rpx;
}

.panel-title-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.panel-title {
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
}

.panel-count {
  min-width: 34rpx;
  height: 34rpx;
  line-height: 34rpx;
  text-align: center;
  padding: 0 8rpx;
  border-radius: 999rpx;
  background: #fee2e2;
  color: #b91c1c;
  font-size: 19rpx;
  font-weight: 800;
  box-sizing: border-box;
}

.panel-subtitle {
  font-size: 20rpx;
  color: #a1a1aa;
}

.panel-empty {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 14rpx 0 6rpx;
}

.panel-empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  background: #ecfdf5;
  color: #059669;
  font-size: 22rpx;
  font-weight: 800;
}

.panel-empty-copy {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.panel-empty-title {
  font-size: 23rpx;
  font-weight: 700;
  color: #3f3f46;
}

.panel-empty-text {
  font-size: 20rpx;
  color: #a1a1aa;
}

.question-row {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  padding: 16rpx 0;
  border-top: 1rpx solid #f4f4f5;
}

.question-row:first-of-type {
  border-top: none;
}

.question-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48rpx;
  height: 48rpx;
  flex-shrink: 0;
  border-radius: 16rpx;
  background: #eff6ff;
  color: #2563eb;
  font-size: 24rpx;
  font-weight: 800;
}

.question-mark--conflict {
  background: #fff7ed;
  color: #c2410c;
}

.question-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.question-meta-row {
  display: flex;
  align-items: center;
  gap: 6rpx;
  flex-wrap: wrap;
}

.question-asker {
  font-size: 21rpx;
  font-weight: 700;
  color: #3f3f46;
}

.question-dot,
.question-time {
  font-size: 19rpx;
  color: #a1a1aa;
}

.question-tag {
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #ffedd5;
  color: #9a3412;
  font-size: 16rpx;
  font-weight: 800;
}

.question-text {
  font-size: 24rpx;
  line-height: 1.45;
  color: #27272a;
}

.question-note {
  font-size: 19rpx;
  line-height: 1.4;
  color: #a1a1aa;
}

.question-actions {
  display: flex;
  align-items: center;
  gap: 22rpx;
  margin-top: 4rpx;
}

.question-open {
  font-size: 21rpx;
  font-weight: 800;
  color: #e63946;
}

.question-dismiss {
  font-size: 21rpx;
  font-weight: 600;
  color: #a1a1aa;
}
</style>
