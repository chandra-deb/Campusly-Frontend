<script setup lang="ts">
import type { KnowledgeItem } from '../../models/chat.types';
import { formatShortDate } from '../../utils/chat-time';

defineProps<{
  items: KnowledgeItem[];
}>();

const emit = defineEmits<{
  (event: 'remove', item: KnowledgeItem): void;
  (event: 'edit', item: KnowledgeItem): void;
  (event: 'add'): void;
  (event: 'jump', messageId: string): void;
}>();

const statusLabel = (status: KnowledgeItem['status']): string => {
  if (status === 'pending') return 'Not decided';
  return 'Answer';
};
</script>

<template>
  <view class="panel-card">
    <view class="panel-head">
      <view class="panel-title-row">
        <text class="panel-title">What the assistant knows</text>
        <text class="panel-count panel-count--soft">{{ items.length }}</text>
      </view>
      <view class="panel-head-row">
        <text class="panel-subtitle">Learned from leaders’ messages</text>
        <text class="panel-add" @click="emit('add')">+ Add</text>
      </view>
    </view>

    <view v-if="!items.length" class="panel-empty">
      <text class="panel-empty-icon">✦</text>
      <view class="panel-empty-copy">
        <text class="panel-empty-title">Nothing learned yet</text>
        <text class="panel-empty-text">Answer a question and the assistant will reuse it.</text>
      </view>
    </view>

    <view v-for="item in items" :key="item.id" class="knowledge-row">
      <view class="knowledge-top">
        <text class="knowledge-topic">{{ item.topic }}</text>
        <text :class="['knowledge-status', `knowledge-status--${item.status}`]">
          {{ statusLabel(item.status) }}
        </text>
        <text class="knowledge-author">{{ item.authorName }} · {{ formatShortDate(item.createdAt) }}</text>
      </view>
      <text class="knowledge-statement">{{ item.statement }}</text>
      <view class="knowledge-actions">
        <text v-if="item.sourceKind === 'manual'" class="knowledge-manual">Added manually</text>
        <text
          v-if="item.sourceMessageId"
          class="knowledge-source"
          @click="emit('jump', item.sourceMessageId)"
        >View source</text>
        <text class="knowledge-edit" @click="emit('edit', item)">Edit</text>
        <text class="knowledge-remove" @click="emit('remove', item)">Remove</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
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

.panel-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  width: 100%;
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
  background: #ede9fe;
  color: #5b4bd6;
  font-size: 19rpx;
  font-weight: 800;
  box-sizing: border-box;
}

.panel-count--soft {
  background: #f4f4f5;
  color: #52525b;
}

.panel-subtitle {
  font-size: 20rpx;
  color: #71717a;
}

.panel-add {
  flex-shrink: 0;
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  background: #f5f3ff;
  color: #5b4bd6;
  font-size: 19rpx;
  font-weight: 800;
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
  background: #f5f3ff;
  color: #6d5bd0;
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

.knowledge-row {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 18rpx 0;
  border-top: 1rpx solid #f4f4f5;
}

.knowledge-row:first-of-type {
  border-top: none;
}

.knowledge-top {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex-wrap: wrap;
}

.knowledge-topic {
  padding: 3rpx 10rpx;
  border-radius: 6rpx;
  background: #f4f4f5;
  color: #3f3f46;
  font-size: 17rpx;
  font-weight: 700;
  text-transform: capitalize;
}

.knowledge-status {
  padding: 3rpx 10rpx;
  border-radius: 6rpx;
  font-size: 16rpx;
  font-weight: 800;
  letter-spacing: 0.3rpx;
}

.knowledge-status--answer {
  background: #ecfdf5;
  color: #047857;
}

.knowledge-status--pending {
  background: #fffbeb;
  color: #b45309;
}

.knowledge-author {
  font-size: 19rpx;
  color: #71717a;
}

.knowledge-statement {
  font-size: 24rpx;
  line-height: 1.5;
  color: #27272a;
}

.knowledge-actions {
  display: flex;
  align-items: center;
  gap: 24rpx;
}

.knowledge-manual {
  font-size: 19rpx;
  color: #a1a1aa;
}

.knowledge-source,
.knowledge-edit {
  font-size: 20rpx;
  font-weight: 700;
  color: #2563eb;
}

.knowledge-edit {
  color: #5b4bd6;
}

.knowledge-remove {
  font-size: 20rpx;
  font-weight: 600;
  color: #71717a;
}
</style>
