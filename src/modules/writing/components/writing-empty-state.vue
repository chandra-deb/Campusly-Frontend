<script setup lang="ts">
withDefaults(defineProps<{ title?: string; description?: string; actionLabel?: string; disabled?: boolean }>(), {
    title: 'No posts yet', description: 'Share something from campus life.', actionLabel: '', disabled: false,
});
const emit = defineEmits<{ action: [] }>();
</script>

<template>
    <view class="writing-empty" role="status">
        <text class="writing-empty__title">{{ title }}</text>
        <text class="writing-empty__description">{{ description }}</text>
        <button v-if="actionLabel" :disabled="disabled" :aria-label="actionLabel" @click="emit('action')">{{ actionLabel }}</button>
    </view>
</template>

<style scoped>
.writing-empty { padding: 48rpx 32rpx; text-align: center; color: #64748b; }
.writing-empty__title, .writing-empty__description { display: block; margin-bottom: 16rpx; }
.writing-empty__title { color: #0f172a; font-weight: 600; }
</style>
