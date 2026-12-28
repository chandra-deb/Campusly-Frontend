<script setup lang="ts">
withDefaults(
  defineProps<{
    show: boolean;
    title?: string;
    subtitle?: string;
    closeable?: boolean;
  }>(),
  {
    title: '',
    subtitle: '',
    closeable: true,
  },
);

const emit = defineEmits<{
  (event: 'close'): void;
}>();
</script>

<template>
  <up-popup
    :show="show"
    mode="bottom"
    round="20"
    :closeable="false"
    :safe-area-inset-bottom="true"
    @close="emit('close')"
  >
    <view class="chat-sheet">
      <view class="chat-sheet__grabber" />
      <view v-if="title" class="chat-sheet__head">
        <view class="chat-sheet__copy">
          <text class="chat-sheet__title">{{ title }}</text>
          <text v-if="subtitle" class="chat-sheet__subtitle">{{ subtitle }}</text>
        </view>
        <view
          v-if="closeable"
          class="chat-sheet__close"
          role="button"
          tabindex="0"
          aria-label="Close sheet"
          @click="emit('close')"
          @keydown.enter.prevent="emit('close')"
          @keydown.space.prevent="emit('close')"
        >
          <up-icon name="close" color="#57534E" size="20" />
        </view>
      </view>
      <slot />
    </view>
  </up-popup>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.chat-sheet {
  @include chat-theme;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 16px calc(16px + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: $chat-surface;
  border-radius: $chat-radius-sheet $chat-radius-sheet 0 0;
  box-sizing: border-box;
}

.chat-sheet__grabber {
  align-self: center;
  width: 36px;
  height: 4px;
  border-radius: $chat-radius-pill;
  background: $chat-border;
}

.chat-sheet__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.chat-sheet__copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.chat-sheet__title {
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: $chat-ink;
}

.chat-sheet__subtitle {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.chat-sheet__close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 50%;
  background: $chat-soft;
  @include chat-focus-ring;
}
</style>
