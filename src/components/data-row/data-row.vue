<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    hint?: string
    clickable?: boolean
    avatarSrc?: string
  }>(),
  {
    subtitle: '',
    hint: '',
    clickable: false,
    avatarSrc: '',
  },
);

defineEmits<{
  click: [event: Event]
}>();
</script>

<template>
  <view
    :class="['dr', clickable && 'dr--clickable']"
    :hover-class="clickable ? 'dr--pressed' : ''"
    :hover-stay-time="80"
    @click="clickable ? $emit('click', $event) : undefined"
  >
    <view class="dr__body">
      <view v-if="avatarSrc || $slots.avatar" class="dr__avatar">
        <slot name="avatar">
          <image v-if="avatarSrc" class="dr__avatar-image" :src="avatarSrc" mode="aspectFill" />
        </slot>
      </view>
      <view class="dr__main">
        <text class="dr__title">{{ title }}</text>
        <text v-if="subtitle" class="dr__subtitle">{{ subtitle }}</text>
        <text v-if="hint" class="dr__hint">{{ hint }}</text>
      </view>
      <view class="dr__end">
        <slot name="end" />
        <view v-if="clickable" class="dr__chevron">
          <up-icon name="arrow-right" size="14" color="var(--ds-muted-foreground)" />
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.dr {
  padding: 28rpx 28rpx;
  background: var(--ds-card);
  border-bottom: 1rpx solid var(--ds-border);
}

.dr:first-child {
  border-radius: var(--ds-radius-lg) var(--ds-radius-lg) 0 0;
}

.dr:last-child {
  border-bottom: none;
  border-radius: 0 0 var(--ds-radius-lg) var(--ds-radius-lg);
}

.dr:only-child {
  border-radius: var(--ds-radius-lg);
}

.dr--clickable {
  cursor: pointer;
}

.dr--pressed {
  background: var(--ds-muted);
}

.dr__body {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.dr__avatar {
  width: 88rpx;
  height: 88rpx;
  border-radius: 22rpx;
  background: linear-gradient(135deg, rgba(220, 38, 38, 0.14), rgba(248, 113, 113, 0.24));
  border: 1rpx solid rgba(220, 38, 38, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: hidden;
  box-shadow: 0 8rpx 18rpx rgba(220, 38, 38, 0.10);
}

.dr__avatar-image {
  width: 64rpx;
  height: 64rpx;
}

.dr__main {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  flex: 1;
  min-width: 0;
}

.dr__title {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ds-foreground);
  line-height: 1.25;
}

.dr__subtitle {
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
  line-height: 1.3;
}

.dr__hint {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
  margin-top: 2rpx;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.dr__end {
  display: flex;
  align-items: center;
  gap: 14rpx;
  flex-shrink: 0;
}

.dr__chevron {
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
