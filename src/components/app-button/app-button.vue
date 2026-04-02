<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost'
    size?: 'sm' | 'md' | 'lg'
    loading?: boolean
    disabled?: boolean
    block?: boolean
  }>(),
  {
    variant: 'primary',
    size: 'md',
    loading: false,
    disabled: false,
    block: false,
  },
);

defineEmits<{
  click: [event: Event]
}>();
</script>

<template>
  <view
    :class="[
      'app-btn',
      `app-btn--${variant}`,
      `app-btn--${size}`,
      block && 'app-btn--block',
      loading && 'app-btn--loading',
      disabled && 'app-btn--disabled',
    ]"
    @click="!disabled && !loading ? $emit('click', $event) : undefined"
  >
    <view v-if="loading" class="app-btn__spinner" />
    <view v-else class="app-btn__content">
      <slot />
    </view>
  </view>
</template>

<style scoped>
.app-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--ds-font-body);
  font-weight: 600;
  border-radius: var(--ds-radius-md);
  transition: all 0.2s ease-out;
  cursor: pointer;
  user-select: none;
  position: relative;
  overflow: hidden;
  box-sizing: border-box;
}

.app-btn:active {
  transform: scale(0.98);
}

/* ── Sizes ─────────────────────────────────────────────── */
.app-btn--sm {
  height: 80rpx;
  padding: 0 32rpx;
  font-size: 26rpx;
  border-radius: var(--ds-radius-sm);
}

.app-btn--md {
  height: 96rpx;
  padding: 0 40rpx;
  font-size: 28rpx;
}

.app-btn--lg {
  height: 112rpx;
  padding: 0 48rpx;
  font-size: 32rpx;
  border-radius: var(--ds-radius-lg);
}

/* ── Primary ───────────────────────────────────────────── */
.app-btn--primary {
  background: linear-gradient(to right, var(--ds-accent), var(--ds-accent-secondary));
  color: var(--ds-accent-foreground);
  box-shadow: var(--ds-shadow-sm);
}

.app-btn--primary:active {
  box-shadow: var(--ds-shadow-accent);
}

/* ── Secondary ─────────────────────────────────────────── */
.app-btn--secondary {
  background: transparent;
  color: var(--ds-foreground);
  border: 2rpx solid var(--ds-border);
}

.app-btn--secondary:active {
  background: var(--ds-muted);
  border-color: rgba(220, 38, 38, 0.3);
}

/* ── Ghost ─────────────────────────────────────────────── */
.app-btn--ghost {
  background: transparent;
  color: var(--ds-muted-foreground);
}

.app-btn--ghost:active {
  color: var(--ds-foreground);
  background: var(--ds-muted);
}

/* ── Block ─────────────────────────────────────────────── */
.app-btn--block {
  display: flex;
  width: 100%;
  max-width: 100%;
  flex-shrink: 0;
}

/* ── States ────────────────────────────────────────────── */
.app-btn--loading {
  opacity: 0.8;
  pointer-events: none;
}

.app-btn--disabled {
  opacity: 0.4;
  pointer-events: none;
  box-shadow: none;
}

/* ── Spinner ───────────────────────────────────────────── */
.app-btn__spinner {
  width: 36rpx;
  height: 36rpx;
  border: 4rpx solid rgba(255, 255, 255, 0.3);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: ds-spin 0.8s linear infinite;
}

.app-btn--secondary .app-btn__spinner,
.app-btn--ghost .app-btn__spinner {
  border-color: rgba(0, 0, 0, 0.1);
  border-top-color: var(--ds-accent);
}

.app-btn__content {
  display: flex;
  align-items: center;
  gap: 12rpx;
}
</style>
