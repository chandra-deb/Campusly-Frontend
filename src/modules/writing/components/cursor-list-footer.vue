<script setup lang="ts">
withDefaults(defineProps<{ loading?: boolean; error?: string | null; hasMore: boolean; empty?: boolean }>(), { loading: false, error: null, empty: false });
const emit = defineEmits<{ loadMore: []; retry: [] }>();
</script>

<template>
    <view class="cursor-footer" aria-live="polite" :aria-busy="loading">
        <text v-if="loading" role="status">Loading…</text>
        <view v-else-if="error"><text role="alert">{{ error }}</text><button aria-label="Retry loading writing" @click="emit('retry')">Retry</button></view>
        <button v-else-if="hasMore" aria-label="Load more writing" @click="emit('loadMore')">Load more</button>
        <text v-else-if="!empty">You're all caught up</text>
    </view>
</template>

<style scoped>
.cursor-footer { padding: 32rpx; text-align: center; color: #64748b; }
</style>
