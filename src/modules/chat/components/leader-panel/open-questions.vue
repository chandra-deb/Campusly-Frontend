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
      role="button"
      tabindex="0"
      :aria-label="`Open question from ${question.askerName}`"
      @click="emit('jump', question)"
      @keydown.enter.prevent="emit('jump', question)"
      @keydown.space.prevent="emit('jump', question)"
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
          <button
            class="question-open"
            @click.stop="emit('jump', question)"
            @keydown.enter.stop.prevent="emit('jump', question)"
            @keydown.space.stop.prevent="emit('jump', question)"
          >Go to question</button>
          <button
            class="question-dismiss"
            @click.stop="emit('dismiss', question)"
            @keydown.enter.stop.prevent="emit('dismiss', question)"
            @keydown.space.stop.prevent="emit('dismiss', question)"
          >Dismiss</button>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.panel-card {
  display: flex;
  flex-direction: column;
  background: $chat-surface;
  border-radius: $chat-radius-lg;
  border: 1px solid $chat-border;
  padding: 16px;
  box-shadow: $chat-elev-flat;
  box-sizing: border-box;
}

.panel-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  margin-bottom: 10px;
}

.panel-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.panel-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
}

.panel-count {
  min-width: 22px;
  height: 22px;
  line-height: 22px;
  text-align: center;
  padding: 0 6px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  box-sizing: border-box;
  @include chat-pill-danger;
}

.panel-subtitle {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.panel-empty {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0 4px;
}

.panel-empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: $chat-radius-md;
  font-size: $chat-text-body;
  font-weight: 700;
  @include chat-pill-success;
}

.panel-empty-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.panel-empty-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.panel-empty-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.question-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 0;
  border-top: 1px solid $chat-divider;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.question-row:first-of-type {
  border-top: none;
}

.question-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  font-size: $chat-text-label;
  font-weight: 700;
}

.question-mark--conflict {
  background: $chat-err-bg;
  border-color: $chat-err-border;
  color: $chat-err-fg;
}

.question-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.question-meta-row {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}

.question-asker {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.question-dot,
.question-time {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.question-tag {
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  @include chat-pill-danger;
}

.question-text {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
}

.question-note {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.question-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}

.question-open,
.question-dismiss {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  margin: 0;
  padding: 0 8px;
  border: none;
  background: transparent;
  font-family: $chat-font;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.question-open {
  color: $chat-brand-ink;
}

.question-dismiss {
  color: $chat-ink-secondary;
}
</style>
