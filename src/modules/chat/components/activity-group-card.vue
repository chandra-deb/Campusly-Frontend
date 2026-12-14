<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { ActivityGroupPreview, ChatConversation } from '../models/chat.types';
import { getChatRepository } from '../data/chat.repository';
import ChatAvatar from './chat-avatar.vue';

const props = defineProps<{
  activityId: number;
}>();

const emit = defineEmits<{
  (event: 'open', conversation: ChatConversation): void;
}>();

const preview = ref<ActivityGroupPreview | null>(null);
const loading = ref(true);
const opening = ref(false);
const meta = computed(() => {
  if (!preview.value) return '';
  const memberLabel = `${preview.value.memberCount} ${
    preview.value.memberCount === 1 ? 'member' : 'members'
  }`;
  return preview.value.activityTitle === preview.value.title
    ? memberLabel
    : `${memberLabel} · ${preview.value.activityTitle}`;
});

async function load() {
  if (!props.activityId) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    preview.value = await getChatRepository().getActivityGroupPreview(props.activityId);
  } catch {
    preview.value = null;
  } finally {
    loading.value = false;
  }
}

async function open() {
  if (opening.value) return;
  opening.value = true;
  try {
    const conversation = await getChatRepository().openActivityGroup(props.activityId);
    if (!conversation) {
      uni.showToast({ title: 'This activity has no group yet', icon: 'none' });
      return;
    }
    emit('open', conversation);
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : 'Could not open the group',
      icon: 'none',
    });
  } finally {
    opening.value = false;
  }
}

onMounted(load);
watch(() => props.activityId, load);
</script>

<template>
  <view v-if="loading" class="group-entry group-entry--loading">
    <view class="group-skeleton-avatar" />
    <view class="group-skeleton-copy">
      <view class="group-skeleton-line group-skeleton-line--short" />
      <view class="group-skeleton-line" />
    </view>
  </view>
  <view v-else-if="preview" class="group-entry" @click="open">
    <ChatAvatar :name="preview.title" :seed="preview.conversationId" :size="78" group />
    <view class="group-entry-copy">
      <view class="group-entry-kicker-row">
        <text class="group-entry-kicker">Activity group</text>
        <text v-if="preview.assistantMode !== 'off'" class="group-entry-ai">✦ Assistant</text>
      </view>
      <text class="group-entry-title">{{ preview.title }}</text>
      <text class="group-entry-meta">{{ meta }}</text>
    </view>
    <view class="group-entry-action">
      <text>{{ opening ? 'Opening…' : 'Open' }}</text>
      <up-icon name="arrow-right" size="15" color="#ffffff" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.group-entry {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: 22rpx;
  background: #ffffff;
  border: 1rpx solid #efeff1;
  box-shadow: 0 10rpx 24rpx rgba(24, 24, 27, 0.05);
}

.group-entry--loading {
  opacity: 0.8;
}

.group-skeleton-avatar {
  width: 78rpx;
  height: 78rpx;
  flex-shrink: 0;
  border-radius: 24rpx;
  background: #f0f0f2;
  animation: shimmer 1.3s ease-in-out infinite;
}

.group-skeleton-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.group-skeleton-line {
  width: 70%;
  height: 18rpx;
  border-radius: 8rpx;
  background: #f0f0f2;
  animation: shimmer 1.3s ease-in-out infinite;
}

.group-skeleton-line--short {
  width: 36%;
  height: 14rpx;
}

.group-entry-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.group-entry-kicker-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.group-entry-kicker {
  font-size: 19rpx;
  font-weight: 800;
  letter-spacing: 1rpx;
  text-transform: uppercase;
  color: #b45309;
}

.group-entry-ai {
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #f5f3ff;
  color: #6d5bd0;
  font-size: 16rpx;
  font-weight: 800;
}

.group-entry-title {
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-entry-meta {
  font-size: 20rpx;
  color: #71717a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-entry-action {
  display: flex;
  align-items: center;
  gap: 4rpx;
  flex-shrink: 0;
  padding: 12rpx 18rpx;
  border-radius: 999rpx;
  background: linear-gradient(135deg, #e63946 0%, #ff6b5e 100%);
  color: #ffffff;
  font-size: 21rpx;
  font-weight: 800;
  box-shadow: 0 8rpx 18rpx rgba(230, 57, 70, 0.22);
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
