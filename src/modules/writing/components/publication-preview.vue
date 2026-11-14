<script setup lang="ts">
import type { ActivitySummary } from '@/app/data/models/writing';
import WritingText from './writing-text.vue';
defineProps<{ title: string; body: string; anonymous: boolean; activityIds: number[]; activities: ActivitySummary[]; resetAt: string; busy: boolean; canPublish: boolean }>();
defineEmits<{ publish: []; cancel: [] }>();
</script>
<template>
    <view class="preview" role="region" aria-label="Publication preview">
        <text class="heading">Publication preview</text>
        <text>{{ anonymous ? 'Anonymous' : 'Named — your public student name will be shown' }}</text>
        <WritingText :text="title" /><WritingText :text="body" />
        <text v-for="id in activityIds" :key="id">{{ activities.find(a => a.activity_id === id)?.title ?? `Selected activity ${id}` }}</text>
        <text>One post per UTC day. Local availability: {{ resetAt }}. Availability is advisory until the server accepts publication.</text>
        <text>Identity and activity links become permanent at publication. Deletion does not restore the slot.</text>
        <button :disabled="busy || !canPublish" @click="$emit('publish')">{{ busy ? 'Publishing…' : 'Publish now' }}</button>
        <button :disabled="busy" @click="$emit('cancel')">Back to editing</button>
    </view>
</template>
<style scoped>.preview { padding: 18px; background: #eef6ff; border: 1px solid #aac8ef; border-radius: 12px; } text { display: block; line-height: 1.6; } .heading { font-weight: 700; font-size: 20px; }</style>
