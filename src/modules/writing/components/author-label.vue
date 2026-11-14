<script setup lang="ts">
import type { AuthorSummary } from '@/app/data/models/writing';
withDefaults(defineProps<{ author: AuthorSummary | null; anonymous?: boolean; label?: 'STUDENT' | 'AUTHOR' | 'UNAVAILABLE' }>(), { anonymous: false, label: 'STUDENT' });
const emit = defineEmits<{ profile: [studentId: number] }>();
</script>

<template>
    <text v-if="label === 'UNAVAILABLE'">Comment unavailable</text>
    <text v-else-if="label === 'AUTHOR'">Author</text>
    <text v-else-if="anonymous || !author">Anonymous</text>
    <button v-else class="author-label" :aria-label="`View ${author.name}'s writing profile`" @click.stop="emit('profile', author.student_id)">{{ author.name }}</button>
</template>

<style scoped>
.author-label { display: inline; padding: 0; margin: 0; background: transparent; color: #2563eb; font: inherit; line-height: inherit; border: 0; }
.author-label::after { border: 0; }
.author-label:focus-visible { outline: 2px solid #2563eb; outline-offset: 3px; }
</style>
