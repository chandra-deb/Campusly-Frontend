<script setup lang="ts">
import type { AuthorSummary } from '@/app/data/models/writing';
withDefaults(defineProps<{ author: AuthorSummary | null; anonymous?: boolean; label?: 'STUDENT' | 'AUTHOR' | 'UNAVAILABLE' }>(), { anonymous: false, label: 'STUDENT' });
const emit = defineEmits<{ profile: [studentId: number] }>();
</script>

<template>
    <text v-if="label === 'UNAVAILABLE'">Comment unavailable</text>
    <text v-else-if="label === 'AUTHOR'">Author</text>
    <view v-else-if="anonymous || !author" class="identity"><text class="avatar" aria-hidden="true">?</text><text>Anonymous</text></view>
    <button v-else class="author-label identity" :aria-label="`View ${author.name}'s writing profile`" @click.stop="emit('profile', author.student_id)"><text class="avatar" aria-hidden="true">{{ author.name.trim().charAt(0).toUpperCase() }}</text><text>{{ author.name }}</text></button>
</template>

<style scoped>
.identity { display:inline-flex;align-items:center;gap:9px;font-size:14px;font-weight:600;min-height:44px; }.avatar{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;background:#f5eded;color:#8b4646;font-size:14px;flex-shrink:0}.author-label { padding: 0; margin: 0; background: transparent; color: #262626; font: inherit; line-height: inherit; border: 0; text-align:left; }
.author-label::after { border: 0; }
.author-label:focus-visible { outline: 2px solid #E63946; outline-offset: 3px; }
</style>
