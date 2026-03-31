<script setup lang="ts">
withDefaults(
  defineProps<{
    status: 'active' | 'inactive' | 'warning' | 'unassigned'
    label?: string
    size?: 'sm' | 'md'
  }>(),
  {
    label: '',
    size: 'md',
  },
);

const statusDefaults: Record<string, string> = {
  active: 'Active',
  inactive: 'Inactive',
  warning: 'Attention',
  unassigned: 'Unassigned',
};
</script>

<template>
  <view :class="['sb', `sb--${status}`, `sb--${size}`]">
    <view :class="['sb__dot', `sb__dot--${status}`]" />
    <text class="sb__text">{{ label || statusDefaults[status] || status }}</text>
  </view>
</template>

<style scoped>
.sb {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  border-radius: var(--ds-radius-pill);
  flex-shrink: 0;
}

.sb--md {
  padding: 8rpx 18rpx;
}

.sb--sm {
  padding: 5rpx 14rpx;
}

.sb__dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  flex-shrink: 0;
}

.sb__text {
  font-size: 22rpx;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.sb--active {
  background: rgba(34, 197, 94, 0.08);
  border: 1rpx solid rgba(34, 197, 94, 0.20);
}
.sb--active .sb__text { color: #16a34a; }
.sb__dot--active { background: #22c55e; }

.sb--inactive {
  background: rgba(148, 163, 184, 0.10);
  border: 1rpx solid rgba(148, 163, 184, 0.22);
}
.sb--inactive .sb__text { color: #64748b; }
.sb__dot--inactive { background: #94a3b8; }

.sb--warning {
  background: rgba(245, 158, 11, 0.08);
  border: 1rpx solid rgba(245, 158, 11, 0.20);
}
.sb--warning .sb__text { color: #d97706; }
.sb__dot--warning { background: #f59e0b; }

.sb--unassigned {
  background: rgba(220, 38, 38, 0.06);
  border: 1rpx solid rgba(220, 38, 38, 0.18);
}
.sb--unassigned .sb__text { color: #dc2626; }
.sb__dot--unassigned { background: #dc2626; }
</style>
