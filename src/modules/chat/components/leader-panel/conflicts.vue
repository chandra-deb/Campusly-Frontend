<script setup lang="ts">
import { reactive } from 'vue';
import type { ConflictOption, OpenQuestion } from '../../models/chat.types';
import { formatShortDate } from '../../utils/chat-time';

defineProps<{
  conflicts: OpenQuestion[];
  busy?: boolean;
}>();

const emit = defineEmits<{
  (event: 'resolve', question: OpenQuestion, optionId: string, postClarification: boolean): void;
  (event: 'update-activity', question: OpenQuestion): void;
  (event: 'jump', question: OpenQuestion): void;
}>();

const clarify = reactive<Record<string, boolean>>({});

function isClarify(questionId: string): boolean {
  return clarify[questionId] === true;
}

function toggleClarify(questionId: string) {
  clarify[questionId] = !clarify[questionId];
}

function kindLabel(question: OpenQuestion): string {
  return question.conflictDetails?.kind === 'leader-vs-core'
    ? 'Activity page differs'
    : 'Leaders disagree';
}

function topicLabel(question: OpenQuestion): string {
  const topic = question.conflictDetails?.topic ?? 'topic';
  return topic.charAt(0).toUpperCase() + topic.slice(1);
}

function optionTitle(option: ConflictOption): string {
  return option.label;
}

function resolve(question: OpenQuestion, option: ConflictOption) {
  emit('resolve', question, option.id, isClarify(question.id));
}
</script>

<template>
  <view class="panel-card">
    <view class="panel-head">
      <view class="panel-title-row">
        <text class="panel-title">Conflicts</text>
        <text v-if="conflicts.length" class="panel-count">{{ conflicts.length }}</text>
      </view>
      <text class="panel-subtitle">Pick the right answer once — students stop guessing</text>
    </view>

    <view v-if="!conflicts.length" class="panel-empty">
      <text class="panel-empty-icon">✓</text>
      <view class="panel-empty-copy">
        <text class="panel-empty-title">No conflicts</text>
        <text class="panel-empty-text">Leaders and the activity page agree.</text>
      </view>
    </view>

    <view v-for="question in conflicts" :key="question.id" class="conflict-card">
      <view class="conflict-top">
        <text class="conflict-kind">{{ kindLabel(question) }}</text>
        <text class="conflict-topic">{{ topicLabel(question) }}</text>
        <text class="conflict-time">{{ formatShortDate(question.createdAt) }}</text>
      </view>
      <text class="conflict-summary">
        {{ question.conflictDetails?.summary ?? question.note ?? question.questionText }}
      </text>

      <template v-if="question.conflictDetails?.kind === 'leader-vs-core'">
        <view class="conflict-actions">
          <view
            class="conflict-btn conflict-btn--primary"
            @click="
              emit(
                'resolve',
                question,
                question.conflictDetails.options.find((item) => item.id === 'core')?.id ??
                  'core',
                false,
              )
            "
          >
            <text>Keep activity page ({{ question.conflictDetails.coreValue }})</text>
          </view>
          <view class="conflict-btn conflict-btn--ghost" @click="emit('update-activity', question)">
            <text>Update activity</text>
          </view>
        </view>
      </template>

      <template v-else>
        <view class="conflict-options">
          <view
            v-for="option in question.conflictDetails?.options ?? []"
            :key="option.id"
            class="conflict-option"
            @click="resolve(question, option)"
          >
            <view class="conflict-option-head">
              <text class="conflict-option-label">{{ optionTitle(option) }}</text>
              <text class="conflict-option-pick">Keep this</text>
            </view>
            <text class="conflict-option-value">{{ option.value }}</text>
          </view>
        </view>
        <view class="conflict-toggle-row" @click="toggleClarify(question.id)">
          <view :class="['conflict-check', { 'conflict-check--on': isClarify(question.id) }]">
            <text v-if="isClarify(question.id)" class="conflict-check-mark">✓</text>
          </view>
          <text class="conflict-toggle-label">Post clarification in chat</text>
        </view>
      </template>

      <text class="conflict-link" @click="emit('jump', question)">Go to question</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
.panel-card {
  background: #ffffff;
  border-radius: 24rpx;
  border: 1rpx solid #f3e2c7;
  padding: 24rpx;
  box-shadow: 0 10rpx 24rpx rgba(161, 98, 7, 0.06);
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
  background: #fef3c7;
  color: #92400e;
  font-size: 19rpx;
  font-weight: 800;
  box-sizing: border-box;
}

.panel-subtitle {
  font-size: 20rpx;
  color: #71717a;
}

.panel-empty {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 8rpx 0 6rpx;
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
  color: #71717a;
}

.conflict-card {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 16rpx;
  border-radius: 18rpx;
  background: #fffcf5;
  border: 1rpx solid #f6e7c8;
}

.conflict-card + .conflict-card {
  margin-top: 12rpx;
}

.conflict-top {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-wrap: wrap;
}

.conflict-kind {
  padding: 3rpx 10rpx;
  border-radius: 6rpx;
  background: #fef3c7;
  color: #92400e;
  font-size: 16rpx;
  font-weight: 800;
}

.conflict-topic {
  font-size: 19rpx;
  font-weight: 700;
  color: #3f3f46;
}

.conflict-time {
  margin-left: auto;
  font-size: 18rpx;
  color: #71717a;
}

.conflict-summary {
  font-size: 22rpx;
  line-height: 1.45;
  color: #44403c;
}

.conflict-options {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.conflict-option {
  display: flex;
  flex-direction: column;
  gap: 3rpx;
  padding: 12rpx 14rpx;
  border-radius: 14rpx;
  background: #ffffff;
  border: 1rpx solid #f0e4cd;
}

.conflict-option:active {
  background: #fef3c7;
}

.conflict-option-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10rpx;
}

.conflict-option-label {
  font-size: 20rpx;
  font-weight: 800;
  color: #92400e;
}

.conflict-option-pick {
  font-size: 18rpx;
  font-weight: 800;
  color: #b45309;
}

.conflict-option-value {
  font-size: 22rpx;
  line-height: 1.4;
  color: #27272a;
}

.conflict-actions {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.conflict-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 68rpx;
  padding: 12rpx 16rpx;
  border-radius: 14rpx;
  font-size: 21rpx;
  font-weight: 800;
  text-align: center;
}

.conflict-btn--primary {
  background: #f59e0b;
  color: #ffffff;
}

.conflict-btn--ghost {
  background: #ffffff;
  border: 1rpx solid #f0e4cd;
  color: #92400e;
}

.conflict-toggle-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding-top: 2rpx;
}

.conflict-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30rpx;
  height: 30rpx;
  border-radius: 8rpx;
  border: 2rpx solid #d6c8ae;
  background: #ffffff;
  box-sizing: border-box;
}

.conflict-check--on {
  background: #5b4bd6;
  border-color: #5b4bd6;
}

.conflict-check-mark {
  font-size: 18rpx;
  font-weight: 800;
  color: #ffffff;
}

.conflict-toggle-label {
  font-size: 20rpx;
  color: #52525b;
}

.conflict-link {
  align-self: flex-start;
  font-size: 20rpx;
  font-weight: 800;
  color: #e63946;
}
</style>
