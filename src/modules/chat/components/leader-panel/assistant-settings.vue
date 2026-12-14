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
        @click="emit('mode', option.value)"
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
        <view class="pause-chip" @click="emit('pause', 60)">1 hour</view>
        <view class="pause-chip" @click="emit('pause', 240)">4 hours</view>
        <view class="pause-chip" @click="emit('pause', 720)">Until tomorrow</view>
        <view v-if="paused" class="pause-chip pause-chip--resume" @click="emit('pause', null)">
          Resume now
        </view>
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
.panel-card {
  background: #ffffff;
  border-radius: 24rpx;
  border: 1rpx solid #efeff1;
  padding: 24rpx;
  box-shadow: 0 10rpx 24rpx rgba(24, 24, 27, 0.04);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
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

.assistant-state {
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.4rpx;
  text-transform: uppercase;
}

.assistant-state--on {
  background: #ecfdf5;
  color: #047857;
}

.assistant-state--paused {
  background: #fffbeb;
  color: #b45309;
}

.assistant-state--off {
  background: #f4f4f5;
  color: #52525b;
}

.mode-list {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.mode-row {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  padding: 16rpx;
  border-radius: 18rpx;
  background: #fafafa;
  border: 1rpx solid #f0f0f2;
}

.mode-row--active {
  background: #fbfaff;
  border-color: #ddd6fe;
}

.mode-radio {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34rpx;
  height: 34rpx;
  flex-shrink: 0;
  margin-top: 2rpx;
  border-radius: 50%;
  border: 2rpx solid #d4d4d8;
  background: #ffffff;
  box-sizing: border-box;
}

.mode-radio--on {
  border-color: #5b4bd6;
}

.mode-radio-dot {
  width: 16rpx;
  height: 16rpx;
  border-radius: 50%;
  background: #5b4bd6;
}

.mode-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.mode-label {
  font-size: 24rpx;
  font-weight: 800;
  color: #27272a;
}

.mode-row--active .mode-label {
  color: #3b2f86;
}

.mode-hint {
  font-size: 20rpx;
  line-height: 1.4;
  color: #71717a;
}

.pause-block {
  margin-top: 18rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid #f4f4f5;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.pause-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.pause-title {
  font-size: 23rpx;
  font-weight: 800;
  color: #3f3f46;
}

.pause-live {
  font-size: 19rpx;
  font-weight: 700;
  color: #b45309;
}

.pause-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
}

.pause-chip {
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  background: #fafafa;
  border: 1rpx solid #efeff1;
  font-size: 21rpx;
  font-weight: 600;
  color: #52525b;
}

.pause-chip--resume {
  background: #fff7ed;
  border-color: #fed7aa;
  color: #c2410c;
}

.pause-note,
.settings-note {
  font-size: 19rpx;
  line-height: 1.45;
  color: #71717a;
}

.settings-note {
  margin-top: 16rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid #f4f4f5;
}
</style>
