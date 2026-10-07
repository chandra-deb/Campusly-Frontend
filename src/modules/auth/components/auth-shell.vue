<script setup lang="ts">
defineProps<{ title: string; subtitle?: string }>();

// Placeholder brand — single replacement point when the real name lands
const BRAND_NAME = 'CAMs';
const BRAND_TAGLINE = 'Your campus life, one tap away';
</script>

<template>
  <view class="auth-page">
    <view class="auth-hero">
      <image class="auth-logo" src="/static/logo.png" mode="aspectFit" />
      <text class="auth-brand">{{ BRAND_NAME }}</text>
      <text class="auth-tagline">{{ BRAND_TAGLINE }}</text>
    </view>
    <view class="auth-card">
      <text class="auth-title">{{ title }}</text>
      <text v-if="subtitle" class="auth-subtitle">{{ subtitle }}</text>
      <slot />
      <slot name="footer" />
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.auth-page {
  min-height: 100vh;
  background: $background;
  display: flex;
  flex-direction: column;
}

.auth-hero {
  background: $primary-gradient;
  padding: 64rpx 40rpx 152rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  text-align: center;
}

.auth-logo {
  width: 104rpx;
  height: 104rpx;
  background: #fff;
  border-radius: 24rpx;
}

.auth-brand {
  font-family: $font-family;
  font-size: $h1-size;
  font-weight: 700;
  line-height: $h1-line;
  color: #fff;
}

.auth-tagline {
  font-family: $font-family;
  font-size: $body-md-size;
  line-height: $body-md-line;
  color: rgba(255, 255, 255, 0.85);
}

.auth-card {
  width: calc(100% - 2 * #{$container-margin});
  margin: -112rpx auto 40rpx;
  background: $surface;
  border-radius: $radius-xl;
  box-shadow: $shadow-ambient;
  padding: 40rpx;
  display: flex;
  flex-direction: column;
  gap: $spacing-lg;
}

.auth-title {
  font-family: $font-family;
  font-size: $h2-size;
  font-weight: $h2-weight;
  line-height: $h2-line;
  color: $text-primary;
}

.auth-subtitle {
  font-family: $font-family;
  font-size: $body-md-size;
  line-height: $body-md-line;
  color: $text-secondary;
}

.gradient-input-shell {
  width: 100%;
  box-sizing: border-box;
  padding: 2px;
  border-radius: $radius-md;
  background: $primary-gradient;
}

:deep(.gradient-input-shell .u-input) {
  border: 0 !important;
  border-radius: calc(#{$radius-md} - 2px);
  background: $surface;
}

:deep(.gradient-input-shell .u-input__content) {
  border: 0 !important;
  border-radius: calc(#{$radius-md} - 2px);
  background: $surface;
}
</style>
