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
        <button class="panel-add" @click="emit('add')">+ Add</button>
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
        <button
          v-if="item.sourceMessageId"

          class="knowledge-source"
          @click="emit('jump', item.sourceMessageId)"
        >View source</button>
        <button class="knowledge-edit" @click="emit('edit', item)">Edit</button>
        <button class="knowledge-remove" @click="emit('remove', item)">Remove</button>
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

.panel-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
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
  @include chat-pill-neutral;
}

.panel-count--soft {
  @include chat-pill-neutral;
}

.panel-subtitle {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.panel-add {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  margin: 0;
  padding: 0 12px;
  border-radius: $chat-radius-pill;
  border: 1px solid $chat-blush-border;
  background: $chat-blush;
  color: $chat-brand-ink;
  font-family: $chat-font;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  box-sizing: border-box;
  @include chat-focus-ring;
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
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-red;
  font-size: $chat-text-body;
  font-weight: 700;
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

.knowledge-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 0;
  border-top: 1px solid $chat-divider;
}

.knowledge-row:first-of-type {
  border-top: none;
}

.knowledge-top {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.knowledge-topic {
  padding: 2px 8px;
  border-radius: $chat-radius-sm;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  text-transform: capitalize;
}

.knowledge-status {
  padding: 2px 8px;
  border-radius: $chat-radius-sm;
  border: 1px solid transparent;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.knowledge-status--answer {
  @include chat-pill-success;
}

.knowledge-status--pending {
  @include chat-pill-warning;
}

.knowledge-author {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.knowledge-statement {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
}

.knowledge-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 10px;
}

.knowledge-manual {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.knowledge-source,
.knowledge-edit,
.knowledge-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  margin: 0;
  padding: 0 4px;
  border: none;
  background: transparent;
  font-family: $chat-font;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.knowledge-source,
.knowledge-edit {
  color: $chat-brand-ink;
}

.knowledge-remove {
  padding: 0 10px;
  border-radius: $chat-radius-md;
  border: 1px solid $chat-err-border;
  background: $chat-err-bg;
  color: $chat-err-fg;
}
</style>
