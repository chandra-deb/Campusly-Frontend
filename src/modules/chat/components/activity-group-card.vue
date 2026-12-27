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
  <view
    v-else-if="preview"
    class="group-entry"
    role="button"
    tabindex="0"
    :aria-label="`Open group ${preview.title}`"
    @click="open"
    @keydown.enter.prevent="open"
    @keydown.space.prevent="open"
  >
    <ChatAvatar :name="preview.title" :seed="preview.conversationId" :size="44" group />
    <view class="group-entry-copy">
      <view class="group-entry-kicker-row">
        <text class="group-entry-kicker">Activity group</text>
        <text v-if="preview.assistantMode !== 'off'" class="group-entry-ai">✦ AI</text>
      </view>
      <text class="group-entry-title">{{ preview.title }}</text>
      <text class="group-entry-meta">{{ meta }}</text>
    </view>
    <view class="group-entry-action">
      <text>{{ opening ? 'Opening…' : 'Open group' }}</text>
      <up-icon name="arrow-right" size="15" color="#ffffff" />
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.group-entry {
  @include chat-token-vars;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: $chat-elev-flat;
  font-family: var(--chat-font);
  box-sizing: border-box;
  @include chat-focus-ring;
}

.group-entry--loading {
  opacity: 0.8;
}

.group-skeleton-avatar {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 13px;
  background: $chat-soft;
  animation: shimmer 1.3s ease-in-out infinite;
}

.group-skeleton-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.group-skeleton-line {
  width: 70%;
  height: 12px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  animation: shimmer 1.3s ease-in-out infinite;
}

.group-skeleton-line--short {
  width: 36%;
  height: 10px;
}

.group-entry-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.group-entry-kicker-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.group-entry-kicker {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.group-entry-ai {
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
}

.group-entry-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: $chat-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-entry-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-entry-action {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex-shrink: 0;
  min-height: 40px;
  padding: 0 14px;
  border-radius: $chat-radius-md;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
  box-sizing: border-box;
  white-space: nowrap;
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
