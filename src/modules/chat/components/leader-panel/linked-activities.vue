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
      <text v-if="canManage" class="activity-action activity-action--remove" @click="emit('unlink', activity)">
        Unlink
      </text>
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
        <text class="activity-action" @click="emit('link', activity)">Link</text>
      </view>
      <text v-if="!available.length" class="link-empty">
        Nothing else to link. Edit rights come from the activity’s organizers.
      </text>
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

.panel-title {
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
}

.panel-subtitle {
  font-size: 20rpx;
  color: #a1a1aa;
}

.panel-empty {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 8rpx 0 12rpx;
}

.panel-empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  background: #f4f4f5;
  color: #71717a;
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

.activity-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 14rpx 0;
  border-top: 1rpx solid #f4f4f5;
}

.activity-row--available {
  padding: 10rpx 0;
}

.activity-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48rpx;
  height: 48rpx;
  flex-shrink: 0;
  border-radius: 14rpx;
  background: #f4f4f5;
  color: #52525b;
  font-size: 22rpx;
  font-weight: 800;
}

.activity-icon--soft {
  background: #fafafa;
  color: #a1a1aa;
}

.activity-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.activity-title {
  font-size: 24rpx;
  font-weight: 700;
  color: #27272a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.activity-meta {
  font-size: 19rpx;
  color: #a1a1aa;
}

.activity-action {
  flex-shrink: 0;
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  background: #f5f3ff;
  color: #5b4bd6;
  font-size: 20rpx;
  font-weight: 800;
}

.activity-action--remove {
  background: #fafafa;
  color: #71717a;
}

.activity-locked {
  font-size: 19rpx;
  color: #a1a1aa;
}

.link-block {
  margin-top: 14rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid #f0f0f2;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.link-title {
  font-size: 23rpx;
  font-weight: 800;
  color: #3f3f46;
}

.link-hint {
  font-size: 19rpx;
  color: #a1a1aa;
  margin-bottom: 4rpx;
}

.link-empty {
  padding: 8rpx 0;
  font-size: 20rpx;
  line-height: 1.4;
  color: #a1a1aa;
}
</style>
