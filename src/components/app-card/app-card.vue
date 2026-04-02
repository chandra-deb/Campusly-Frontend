<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'default' | 'elevated' | 'featured'
    padding?: 'sm' | 'md' | 'lg'
  }>(),
  {
    variant: 'default',
    padding: 'md',
  },
);
</script>

<template>
  <view v-if="variant === 'featured'" class="app-card__border-wrap">
    <view :class="['app-card', 'app-card--featured', `app-card--pad-${padding}`]">
      <slot />
    </view>
  </view>
  <view v-else :class="['app-card', `app-card--${variant}`, `app-card--pad-${padding}`]">
    <slot />
  </view>
</template>

<style scoped>
.app-card {
  background: var(--ds-card);
  border: 2rpx solid var(--ds-border);
  border-radius: var(--ds-radius-lg);
  transition: box-shadow 0.2s ease-out;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.app-card--default {
  box-shadow: var(--ds-shadow-md);
}

.app-card--elevated {
  box-shadow: var(--ds-shadow-lg);
}

.app-card--featured {
  border: none;
  box-shadow: none;
  border-radius: calc(var(--ds-radius-lg) - 4rpx);
}

/* ── Gradient Border Wrapper ───────────────────────────── */
.app-card__border-wrap {
  border-radius: var(--ds-radius-lg);
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary), var(--ds-accent));
  padding: 4rpx;
  box-shadow: var(--ds-shadow-lg);
  overflow: hidden;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

/* ── Padding Variants ──────────────────────────────────── */
.app-card--pad-sm {
  padding: 24rpx;
}

.app-card--pad-md {
  padding: 40rpx;
}

.app-card--pad-lg {
  padding: 56rpx 48rpx;
}
</style>
