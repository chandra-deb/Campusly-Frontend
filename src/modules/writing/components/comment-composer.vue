<template>
    <view class="composer">
        <text>{{ parentId ? 'Reply to comment' : 'Add a comment' }}</text>
        <text>{{ anonymousAuthor && parentId ? 'Your reply will appear as Author' : 'Your comment will show your name.' }}</text>
        <textarea v-model="body" :disabled="pending || disabled" :maxlength="8000" :aria-label="parentId ? 'Reply body' : 'Comment body'" placeholder="Share a thoughtful response" />
        <text :role="valid ? undefined : 'status'">{{ count < 0 ? 'Invalid text' : `${count} characters` }} · {{ min }}–{{ max }} required</text>
        <button :disabled="pending || disabled || !valid" @click="$emit('submit', body)">{{ pending ? 'Sending…' : parentId ? 'Send reply' : 'Post comment' }}</button>
        <button v-if="parentId" :disabled="pending" @click="$emit('cancel')">Cancel reply</button>
    </view>
</template>
<script setup lang="ts">
import { computed, ref, watch, onScopeDispose } from 'vue';
import { normalizeWritingText, registerWritingStateReset } from '../utils';
const props = defineProps<{ min: number; max: number; pending?: boolean; disabled?: boolean; parentId?: number | null; anonymousAuthor?: boolean; resetKey?: number }>();
defineEmits<{ submit: [body: string]; cancel: [] }>();
const body = ref('');
const count = computed(() => { try { return normalizeWritingText(body.value, 'comment').char_count; } catch { return -1; } });
const valid = computed(() => count.value >= props.min && count.value <= props.max);
watch(() => [props.parentId, props.resetKey], () => { body.value = ''; }, { flush: 'sync' });
const unregister = registerWritingStateReset(() => { body.value = ''; });
onScopeDispose(unregister);
</script>
<style scoped>.composer{display:flex;flex-direction:column;gap:8px;padding:12px;background:#f7f7f7;border-radius:12px;font-size:12px;color:#666}textarea{width:100%;box-sizing:border-box;padding:12px;background:white;min-height:110px;font-size:16px;border-radius:10px;overflow-wrap:anywhere}button{min-height:44px;font-size:13px;background:linear-gradient(135deg,#E63946,#FF8C42);color:white;margin:0}button[disabled]{opacity:.5}button:focus-visible,textarea:focus-visible{outline:2px solid #E63946;outline-offset:2px}</style>
