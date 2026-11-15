<script setup lang="ts">
defineProps<{ modelValue: boolean; linked: boolean; disabled?: boolean }>();
defineEmits<{ 'update:modelValue': [value: boolean] }>();
</script>
<template>
    <view class="disclosure">
        <text>Other students can't see who you are. Administrators of this platform can identify authors if rules are broken.</text>
        <button :disabled="disabled || linked" :aria-pressed="modelValue" aria-label="Toggle anonymous publication" @click="$emit('update:modelValue', !modelValue)">{{ modelValue ? 'Anonymous: on' : 'Anonymous: off (named)' }}</button>
        <text v-if="linked">Remove all activity links before choosing anonymous. Activity reflections are named.</text>
    </view>
</template>
<style scoped>.disclosure { padding: 10px; background: #fff6ef; border-radius: 12px; } text { display: block; line-height: 1.6;font-size:12px;color:#666 } button { margin: 8px 0 0;min-height:44px;font-size:13px;background:white }button:focus-visible{outline:2px solid #E63946}</style>
