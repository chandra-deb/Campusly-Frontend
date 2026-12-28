<script setup lang="ts">
import { computed } from 'vue';
import type { AssistantMode } from '../../models/chat.types';

const props = withDefaults(
  defineProps<{
    mode: AssistantMode;
    paused: boolean;
    pausedLabel?: string;
  }>(),
  {
    pausedLabel: '',
  },
);

const emit = defineEmits<{
  (event: 'mode', mode: AssistantMode): void;
  (event: 'pause', minutes: number | null): void;
}>();

const MODES: Array<{ value: AssistantMode; label: string; hint: string }> = [
  {
    value: 'auto',
    label: 'Auto-answer',
    hint: 'Answers activity questions when students send them.',
  },
  {
    value: 'mention_only',
    label: 'Mention only',
    hint: 'Only answers when someone mentions @assistant.',
  },
  {
    value: 'off',
    label: 'Off',
    hint: 'Stays silent. You still see it in Group info.',
  },
];

const stateLabel = computed(() => {
  if (props.mode === 'off') return 'Off';
  if (props.paused) return 'Paused';
  return props.mode === 'auto' ? 'Auto' : 'Mention only';
});
</script>

<template>
  <view class="panel-card">
    <view class="panel-head">
      <view class="panel-title-row">
        <text class="panel-title">Assistant settings</text>
      </view>
      <text
        :class="[
          'assistant-state',
          mode === 'off'
            ? 'assistant-state--off'
            : paused
              ? 'assistant-state--paused'
              : 'assistant-state--on',
        ]"
      >
        {{ stateLabel }}
      </text>
    </view>

    <view class="mode-list">
      <view
        v-for="option in MODES"
        :key="option.value"
        :class="['mode-row', { 'mode-row--active': mode === option.value }]"
        role="button"
        tabindex="0"
        :aria-label="option.label"
        @click="emit('mode', option.value)"
        @keydown.enter.prevent="emit('mode', option.value)"
        @keydown.space.prevent="emit('mode', option.value)"
      >
        <view :class="['mode-radio', { 'mode-radio--on': mode === option.value }]">
          <view v-if="mode === option.value" class="mode-radio-dot" />
        </view>
        <view class="mode-copy">
          <text class="mode-label">{{ option.label }}</text>
          <text class="mode-hint">{{ option.hint }}</text>
        </view>
      </view>
    </view>

    <view v-if="mode !== 'off'" class="pause-block">
      <view class="pause-head">
        <text class="pause-title">Pause</text>
        <text v-if="paused && pausedLabel" class="pause-live">Paused until {{ pausedLabel }}</text>
      </view>
      <view class="pause-chips">
        <button class="pause-chip" @click="emit('pause', 60)">1 hour</button>
        <button class="pause-chip" @click="emit('pause', 240)">4 hours</button>
        <button class="pause-chip" @click="emit('pause', 720)">Until tomorrow</button>
        <button
          v-if="paused"

          class="pause-chip pause-chip--resume"
          @click="emit('pause', null)"
        >
          Resume now
        </button>
      </view>
      <text class="pause-note">
        While paused, the assistant stays quiet. Questions are not answered or passed on.
      </text>
    </view>

    <text class="settings-note">
      The assistant uses this group’s activity details and what leaders in this organization say.
      It never shares anything from another organization.
    </text>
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
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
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

.assistant-state {
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  border: 1px solid transparent;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.assistant-state--on {
  @include chat-pill-success;
}

.assistant-state--paused {
  @include chat-pill-warning;
}

.assistant-state--off {
  @include chat-pill-neutral;
}

.mode-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mode-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-height: 56px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.mode-row--active {
  background: $chat-blush-subtle;
  border-color: $chat-blush-border;
}

.mode-radio {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  margin-top: 1px;
  border-radius: 50%;
  border: 1px solid $chat-border;
  background: $chat-surface;
  box-sizing: border-box;
}

.mode-radio--on {
  border-color: $chat-brand-red;
}

.mode-radio-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: $chat-brand-red;
}

.mode-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.mode-label {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.mode-row--active .mode-label {
  color: $chat-ink;
  font-weight: 700;
}

.mode-hint {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.pause-block {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid $chat-divider;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pause-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pause-title {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-ink-secondary;
}

.pause-live {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-warn-fg;
}

.pause-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pause-chip {
  @include chat-chip-hit(34px);
  margin: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.pause-chip--resume {
  color: $chat-brand-ink;

  &::before {
    background: $chat-blush;
    border-color: $chat-blush-border;
  }
}

.pause-note,
.settings-note {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.settings-note {
  display: block;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid $chat-divider;
}
</style>
