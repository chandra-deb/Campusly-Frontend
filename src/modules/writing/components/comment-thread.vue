<template>
    <view class="thread">
        <view class="comment">
            <author-label :author="comment.author" :label="comment.author_label" @profile="$emit('profile', $event)" />
            <text>{{ formatWritingDate(comment.created_at) }}</text>
            <text v-if="comment.unavailable">Comment unavailable</text>
            <writing-text v-else :text="comment.body || ''" />
            <view v-if="!comment.unavailable" class="actions">
                <button v-if="canComment && comment.parent_id === null" :disabled="pending" @click="$emit('reply', comment.id)">Reply to comment</button>
                <button aria-label="Comment options" :aria-expanded="optionsId === comment.id" @click="optionsId = optionsId === comment.id ? null : comment.id">•••</button>
            </view>
            <view v-if="!comment.unavailable && optionsId === comment.id" class="context-menu">
                <button v-if="comment.viewer.can_delete" :disabled="pending" @click="$emit('delete', comment.id)">Delete this comment</button>
                <button v-if="comment.viewer.can_hide" :disabled="pending" @click="$emit('hide', comment.id)">Hide this comment</button>
                <button :disabled="pending" @click="$emit('report', comment.id)">Report this comment</button>
            </view>
        </view>
        <view v-for="reply in replies" :key="reply.id" class="reply">
            <author-label :author="reply.author" :label="reply.author_label" @profile="$emit('profile', $event)" />
            <text>{{ formatWritingDate(reply.created_at) }}</text>
            <writing-text :text="reply.body || ''" />
            <button v-if="!reply.unavailable" aria-label="Reply options" :aria-expanded="optionsId === reply.id" @click="optionsId = optionsId === reply.id ? null : reply.id">•••</button>
            <view v-if="!reply.unavailable && optionsId === reply.id" class="context-menu"><button v-if="reply.viewer.can_delete" :disabled="pending" @click="$emit('delete', reply.id)">Delete this reply</button>
            <button v-if="reply.viewer.can_hide" :disabled="pending" @click="$emit('hide', reply.id)">Hide this reply</button>
            <button :disabled="pending" @click="$emit('report', reply.id)">Report this reply</button></view>
        </view>
        <text v-if="replyError" role="alert">{{ replyError }}</text>
        <button v-if="comment.reply_count > 0 && hasMoreReplies" :disabled="loadingReplies" @click="$emit('replies', comment.id)">{{ loadingReplies ? 'Loading replies…' : `Load replies (${comment.reply_count})` }}</button>
    </view>
</template>
<script setup lang="ts">
import type { CommentResponse } from '@/app/data/models/writing';
import { ref } from 'vue';
import AuthorLabel from './author-label.vue';
import WritingText from './writing-text.vue';
import { formatWritingDate } from '../utils';
withDefaults(defineProps<{ comment: CommentResponse; replies?: CommentResponse[]; canComment?: boolean; pending?: boolean; loadingReplies?: boolean; hasMoreReplies?: boolean; replyError?: string | null }>(), { replies: () => [], hasMoreReplies: true });
defineEmits<{ profile: [id: number]; reply: [id: number]; delete: [id: number]; hide: [id: number]; report: [id: number]; replies: [id: number] }>();
const optionsId = ref<number | null>(null);
</script>
<style scoped>.thread{padding:12px 0;border-bottom:1px solid #f2f2f2;font-size:13px}.comment,.reply{display:flex;flex-direction:column;gap:6px}.reply{margin:10px 0 0 16px;padding:10px;background:#f7f7f7;border-radius:12px}.actions{display:flex;flex-wrap:wrap;gap:6px}.context-menu{display:flex;flex-direction:column;background:#fafafa;padding:8px;border-radius:10px;gap:4px}button{font-size:12px;margin:0;min-height:44px;background:transparent}button:focus-visible{outline:2px solid #E63946}.context-menu button{background:white;width:100%;text-align:left}</style>
