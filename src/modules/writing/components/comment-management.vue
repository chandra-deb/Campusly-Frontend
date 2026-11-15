<template>
    <view v-if="open" class="management" role="dialog" aria-modal="true" aria-label="Hidden comment management">
        <text>Comments hidden by you</text>
        <text>Only author-hidden comments are listed here. Deleted or administrator-hidden comments cannot be restored here.</text>
        <view v-for="comment in comments" :key="comment.id">
            <author-label :author="comment.author" :label="comment.author_label" />
            <writing-text :text="comment.body || ''" />
            <button v-if="comment.viewer.can_restore" :disabled="pending" @click="$emit('restore', comment.id)">Restore this {{ comment.parent_id ? 'reply' : 'comment' }}</button>
        </view>
        <text v-if="!comments.length && !loading && !error">No restorable comments.</text>
        <cursor-list-footer :loading="loading" :error="error" :has-more="hasMore" @load-more="$emit('loadMore')" @retry="$emit('loadMore')" />
        <button data-dialog-close @click="$emit('close')">Close comment management</button>
    </view>
</template>
<script setup lang="ts">
import type { HiddenCommentResponse } from '@/app/data/models/writing';
import AuthorLabel from './author-label.vue';
import WritingText from './writing-text.vue';
import CursorListFooter from './cursor-list-footer.vue';
defineProps<{ open: boolean; comments: HiddenCommentResponse[]; loading: boolean; pending: boolean; hasMore: boolean; error: string | null }>();
defineEmits<{ restore: [id: number]; loadMore: []; close: [] }>();
</script>
<style scoped>.management{display:flex;flex-direction:column;gap:8px;padding:12px;background:#f7f7f7;border:1px solid #eee;border-radius:12px;font-size:13px}.management button{min-height:44px;font-size:13px;background:white}.management button:focus-visible{outline:2px solid #E63946}</style>
