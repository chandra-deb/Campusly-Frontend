<script setup lang="ts">
import { computed } from 'vue';
import type { ChatActivity } from '../../models/chat.types';

const props = defineProps<{
  covered: ChatActivity[];
  linkable: ChatActivity[];
  canManage: boolean;
}>();

const emit = defineEmits<{
  (event: 'link', activity: ChatActivity): void;
  (event: 'unlink', activity: ChatActivity): void;
}>();

const available = computed(() =>
  props.linkable.filter(
    (activity) => !props.covered.some((covered) => covered.id === activity.id),
  ),
);
</script>

<template>
  <view class="panel-card">
    <view class="panel-head">
      <view class="panel-title-row">
        <text class="panel-title">Activities this group covers</text>
      </view>
      <text class="panel-subtitle">{{ covered.length }} linked</text>
    </view>

    <view v-if="!covered.length" class="panel-empty">
      <text class="panel-empty-icon">◎</text>
      <view class="panel-empty-copy">
        <text class="panel-empty-title">No activities yet</text>
        <text class="panel-empty-text">Link one so the assistant can answer from its details.</text>
      </view>
    </view>

    <view v-for="activity in covered" :key="activity.id" class="activity-row">
      <view class="activity-icon">◎</view>
      <view class="activity-copy">
        <text class="activity-title">{{ activity.title }}</text>
        <text class="activity-meta">{{ activity.dateLabel }} · {{ activity.venue }}</text>
      </view>
      <button
        v-if="canManage"

        class="activity-action activity-action--remove"
        @click="emit('unlink', activity)"
      >Unlink</button>
      <text v-else class="activity-locked">Linked</text>
    </view>

    <view v-if="canManage" class="link-block">
      <text class="link-title">Add an activity</text>
      <text class="link-hint">Only activities you can edit are shown.</text>
      <view v-for="activity in available" :key="activity.id" class="activity-row activity-row--available">
        <view class="activity-icon activity-icon--soft">＋</view>
        <view class="activity-copy">
          <text class="activity-title">{{ activity.title }}</text>
          <text class="activity-meta">{{ activity.dateLabel }}</text>
        </view>
        <button class="activity-action" @click="emit('link', activity)">Link</button>
      </view>
      <text v-if="!available.length" class="link-empty">
        Nothing else to link. Edit rights come from the activity’s organizers.
      </text>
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
  padding: 6px 0 10px;
}

.panel-empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  color: $chat-muted;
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

.activity-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 8px 0;
  border-top: 1px solid $chat-divider;
  box-sizing: border-box;
}

.activity-row--available {
  padding: 6px 0;
}

.activity-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  color: $chat-muted;
  font-size: $chat-text-label;
  font-weight: 600;
}

.activity-icon--soft {
  background: $chat-surface;
  border: 1px solid $chat-divider;
}

.activity-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.activity-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.activity-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.activity-action {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  margin: 0;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  border: 1px solid $chat-blush-border;
  background: $chat-blush-subtle;
  color: $chat-brand-ink;
  font-family: $chat-font;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.activity-action--remove {
  border-color: $chat-err-border;
  background: $chat-err-bg;
  color: $chat-err-fg;
}

.activity-locked {
  flex-shrink: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.link-block {
  margin-top: 8px;
  padding-top: 12px;
  border-top: 1px solid $chat-divider;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.link-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 700;
  color: $chat-ink;
}

.link-hint {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
  margin-bottom: 2px;
}

.link-empty {
  padding: 6px 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}
</style>
