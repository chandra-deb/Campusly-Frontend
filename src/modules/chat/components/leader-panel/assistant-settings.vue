<script setup lang="ts">
withDefaults(
  defineProps<{
    enabled: boolean;
    paused: boolean;
    pausedLabel?: string;
  }>(),
  {
    pausedLabel: '',
  },
);

const emit = defineEmits<{
  (event: 'toggle', enabled: boolean): void;
  (event: 'pause', minutes: number | null): void;
}>();
</script>

<template>
  <view class="panel-card">
    <view class="panel-head">
      <view class="panel-title-row">
        <text class="panel-title">Assistant settings</text>
      </view>
      <text :class="['assistant-state', enabled && !paused ? 'assistant-state--on' : 'assistant-state--off']">
        {{ !enabled ? 'Off' : paused ? 'Paused' : 'On' }}
      </text>
    </view>

    <view class="toggle-row">
      <view class="toggle-copy">
        <text class="toggle-title">Answer questions in this group</text>
        <text class="toggle-hint">
          The assistant reads sent messages and replies to activity questions.
        </text>
      </view>
      <view
        :class="['switch', { 'switch--on': enabled }]"
        @click="emit('toggle', !enabled)"
      >
        <view class="switch-knob" />
      </view>
    </view>

    <view v-if="enabled" class="pause-block">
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
      The assistant only uses this group’s activity details and what its leaders say here.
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

.assistant-state--off {
  background: #f4f4f5;
  color: #71717a;
}

.toggle-row {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding-bottom: 18rpx;
}

.toggle-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.toggle-title {
  font-size: 24rpx;
  font-weight: 700;
  color: #27272a;
}

.toggle-hint {
  font-size: 20rpx;
  line-height: 1.4;
  color: #a1a1aa;
}

.switch {
  position: relative;
  width: 88rpx;
  height: 52rpx;
  flex-shrink: 0;
  border-radius: 999rpx;
  background: #e4e4e7;
  transition: background 0.18s ease;
}

.switch--on {
  background: #e63946;
}

.switch-knob {
  position: absolute;
  top: 5rpx;
  left: 5rpx;
  width: 42rpx;
  height: 42rpx;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 3rpx 8rpx rgba(24, 24, 27, 0.18);
  transition: transform 0.18s ease;
}

.switch--on .switch-knob {
  transform: translateX(36rpx);
}

.pause-block {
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
  color: #a1a1aa;
}

.settings-note {
  margin-top: 16rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid #f4f4f5;
}
</style>
