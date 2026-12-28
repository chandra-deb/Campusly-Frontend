<script setup lang="ts">
import { computed } from 'vue';
import { avatarTone, initials } from '../utils/chat-text';

let sparkSequence = 0;

const props = withDefaults(
  defineProps<{
    name: string;
    seed?: string;
    size?: number;
    agent?: boolean;
    group?: boolean;
    ring?: boolean;
    gradient?: boolean;
  }>(),
  {
    seed: '',
    size: 44,
    agent: false,
    group: false,
    ring: false,
    gradient: false,
  },
);

const sparkGradientId = `chat-spark-${++sparkSequence}`;

const sizeTier = computed(() => {
  if (props.size >= 44) return 'list';
  if (props.size >= 36) return 'header';
  return 'stream';
});

const tone = computed(() => avatarTone(props.seed || props.name));

const style = computed(() => {
  const px = `${props.size}px`;
  if (props.agent) {
    return {
      width: px,
      height: px,
    };
  }
  if (props.gradient) {
    return {
      width: px,
      height: px,
      color: '#FFFFFF',
    };
  }
  return {
    width: px,
    height: px,
    background: tone.value.background,
    color: tone.value.foreground,
  };
});

const sparkSize = computed(() => {
  if (props.size >= 44) return 22;
  if (props.size >= 36) return 18;
  return 15;
});
</script>

<template>
  <view
    class="chat-avatar"
    :class="[
      `chat-avatar--${sizeTier}`,
      {
        'chat-avatar--agent': agent,
        'chat-avatar--ring': ring,
        'chat-avatar--group': group,
        'chat-avatar--gradient': gradient && !agent,
      },
    ]"
    :style="style"
    :aria-label="agent ? 'Campusly Assistant' : name"
    role="img"
  >
    <svg
      v-if="agent"
      class="chat-avatar__spark"
      :width="sparkSize"
      :height="sparkSize"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient :id="sparkGradientId" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop stop-color="#E63946" />
          <stop offset="1" stop-color="#FF8C42" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.5C12.9 7.8 16.2 11.1 21.5 12C16.2 12.9 12.9 16.2 12 21.5C11.1 16.2 7.8 12.9 2.5 12C7.8 11.1 11.1 7.8 12 2.5Z"
        :fill="`url(#${sparkGradientId})`"
      />
    </svg>
    <text v-else class="chat-avatar__text">{{ initials(name) }}</text>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.chat-avatar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-sizing: border-box;
  font-family: var(--chat-font);
  font-weight: 700;
  letter-spacing: 0;
  overflow: hidden;
}

.chat-avatar--list {
  border-radius: 13px;
  font-size: 15px;
  font-weight: 800;
  line-height: 1;
}

.chat-avatar--header {
  border-radius: 10px;
  font-size: 13px;
  line-height: 18px;
}

.chat-avatar--stream {
  border-radius: 9px;
  font-size: 12px;
  line-height: 16px;
}

.chat-avatar--group {
  border-radius: 13px;
}

.chat-avatar--header.chat-avatar--group {
  border-radius: 10px;
}

.chat-avatar--stream.chat-avatar--group {
  border-radius: 9px;
}

.chat-avatar:not(.chat-avatar--agent):not(.chat-avatar--group) {
  border-radius: 50%;
}

.chat-avatar--agent {
  background: $chat-blush-subtle;
  border: 1px solid $chat-ai-avatar-border;
  border-radius: 13px;
}

.chat-avatar--gradient {
  background: $chat-gradient-signature;
  box-shadow: $chat-elev-squircle;
}

.chat-avatar--agent.chat-avatar--header {
  border-radius: 10px;
}

.chat-avatar--agent.chat-avatar--stream {
  border-radius: 9px;
}

.chat-avatar--ring {
  box-shadow: 0 0 0 2px $chat-surface, 0 0 0 3px $chat-border;
}

.chat-avatar__spark {
  display: block;
  flex-shrink: 0;
}

.chat-avatar__text {
  line-height: 1;
}
</style>
