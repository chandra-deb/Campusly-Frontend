<script setup lang="ts">
import type {
  ConflictOption,
  OpenQuestion,
  ResolveConflictInput,
} from '../../models/chat.types';
import { formatShortDate } from '../../utils/chat-time';

const props = defineProps<{
  conflicts: OpenQuestion[];
  busy?: boolean;
}>();

const emit = defineEmits<{
  (event: 'resolve', question: OpenQuestion, input: ResolveConflictInput): void;
  (event: 'update-activity', question: OpenQuestion): void;
  (event: 'jump', question: OpenQuestion): void;
}>();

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

function coreButtonLabel(question: OpenQuestion): string {
  const value = question.conflictDetails?.coreValue?.trim();
  return value ? `Keep activity page (${value})` : 'Keep activity page';
}

function isInactive(option: ConflictOption): boolean {
  return option.isActive === false;
}

function resolveCore(question: OpenQuestion) {
  if (props.busy) return;
  emit('resolve', question, { action: 'confirm_core' });
}

function resolve(question: OpenQuestion, option: ConflictOption) {
  if (props.busy || isInactive(option)) return;
  emit('resolve', question, { action: 'choose_item', winningItemId: option.id });
}

function updateActivity(question: OpenQuestion) {
  if (props.busy) return;
  emit('update-activity', question);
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
            :class="[
              'conflict-btn',
              'conflict-btn--primary',
              { 'conflict-btn--disabled': busy },
            ]"
            @click="resolveCore(question)"
          >
            <text>{{ coreButtonLabel(question) }}</text>
          </view>
          <view
            :class="['conflict-btn', 'conflict-btn--ghost', { 'conflict-btn--disabled': busy }]"
            @click="updateActivity(question)"
          >
            <text>Update activity</text>
          </view>
        </view>
      </template>

      <template v-else>
        <view class="conflict-options">
          <view
            v-for="option in question.conflictDetails?.options ?? []"
            :key="option.id"
            :class="[
              'conflict-option',
              {
                'conflict-option--inactive': isInactive(option),
                'conflict-option--disabled': busy,
              },
            ]"
            @click="resolve(question, option)"
          >
            <view class="conflict-option-head">
              <view class="conflict-option-label-row">
                <text class="conflict-option-label">{{ optionTitle(option) }}</text>
                <text v-if="option.isLocal === false" class="conflict-option-foreign">
                  From another org group
                </text>
              </view>
              <text v-if="isInactive(option)" class="conflict-option-inactive-label">
                Inactive
              </text>
              <text v-else class="conflict-option-pick">Keep this</text>
            </view>
            <text class="conflict-option-value">{{ option.value }}</text>
          </view>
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

.conflict-option--inactive,
.conflict-option--disabled {
  opacity: 0.55;
}

.conflict-option--inactive:active,
.conflict-option--disabled:active {
  background: #ffffff;
}

.conflict-option-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10rpx;
}

.conflict-option-label-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
  flex-wrap: wrap;
  min-width: 0;
}

.conflict-option-label {
  font-size: 20rpx;
  font-weight: 800;
  color: #92400e;
}

.conflict-option-foreign {
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #f4f4f5;
  color: #71717a;
  font-size: 15rpx;
  font-weight: 700;
}

.conflict-option-inactive-label {
  font-size: 18rpx;
  font-weight: 800;
  color: #71717a;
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

.conflict-btn--disabled {
  opacity: 0.55;
}

.conflict-link {
  align-self: flex-start;
  font-size: 20rpx;
  font-weight: 800;
  color: #e63946;
}
</style>
