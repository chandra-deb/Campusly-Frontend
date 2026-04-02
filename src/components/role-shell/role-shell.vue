<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    subtitle?: string
    roleLabel?: string
    contextLabel?: string
    navRole?: 'student' | 'president' | 'admin' | 'volunteer'
    backFallback?: string
    showBack?: boolean
  }>(),
  {
    subtitle: '',
    roleLabel: '',
    contextLabel: '',
    navRole: undefined,
    backFallback: '',
    showBack: true,
  },
);
</script>

<template>
  <view class="role-shell">
    <app-topbar
      :title="title"
      :roleLabel="roleLabel"
      :navRole="navRole"
      :backFallback="backFallback"
      :showBack="showBack"
    />

    <view class="role-shell__hero">
      <view class="role-shell__meta">
        <section-label v-if="roleLabel">{{ roleLabel }}</section-label>
        <text class="role-shell__title">{{ title }}</text>
        <text v-if="subtitle" class="role-shell__subtitle">{{ subtitle }}</text>
      </view>
      <view v-if="$slots.actions" class="role-shell__actions">
        <slot name="actions" />
      </view>
    </view>

    <view v-if="contextLabel" class="role-shell__context">
      <text class="role-shell__context-text">{{ contextLabel }}</text>
    </view>

    <view class="role-shell__content">
      <slot />
    </view>

    <view v-if="$slots.footer" class="role-shell__footer">
      <slot name="footer" />
    </view>

    <app-bottom-nav :roleLabel="roleLabel" :navRole="navRole" />
  </view>
</template>

<style scoped>
.role-shell {
  min-height: 100vh;
  background:
    radial-gradient(circle at top right, rgba(220, 38, 38, 0.08), transparent 26%),
    var(--ds-background);
  padding: 0 28rpx 0;
  box-sizing: border-box;
}

.role-shell__hero {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  margin-top: 28rpx;
}

.role-shell__meta {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.role-shell__title {
  font-family: var(--ds-font-display);
  font-size: 62rpx;
  line-height: 1.05;
  color: var(--ds-foreground);
}

.role-shell__subtitle {
  font-size: 26rpx;
  color: var(--ds-muted-foreground);
}

.role-shell__actions {
  display: flex;
  gap: 16rpx;
  flex-wrap: wrap;
}

.role-shell__context {
  margin-top: 24rpx;
  padding: 20rpx 24rpx;
  border-radius: var(--ds-radius-lg);
  background: rgba(255, 255, 255, 0.75);
  border: 2rpx solid rgba(220, 38, 38, 0.12);
}

.role-shell__context-text {
  color: var(--ds-muted-foreground);
  font-size: 24rpx;
}

.role-shell__content {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  margin-top: 28rpx;
}

.role-shell__footer {
  margin-top: 24rpx;
}
</style>
