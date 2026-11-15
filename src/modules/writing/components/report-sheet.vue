<template>
    <view v-if="open" class="report-sheet" role="dialog" aria-modal="true" :aria-label="`Report ${commentId ? 'comment' : 'post'}`">
        <text class="heading">Report {{ commentId ? 'comment' : 'post' }}</text>
        <text>Reports are reviewed by administrators; reporting does not automatically hide content.</text>
        <view class="categories">
            <button v-for="option in categories" :key="option" :disabled="pending" :aria-pressed="category === option" @click="category = option">{{ option }}</button>
        </view>
        <textarea v-model="details" aria-label="Report explanation (optional)" placeholder="Optional explanation" :maxlength="8000" :disabled="pending" />
        <text>{{ count }} / 2000 characters</text>
        <text v-if="error" role="alert">{{ error }}</text>
        <text v-if="receipt" role="status">Report #{{ receipt.report_id }} · {{ receipt.status }}</text>
        <button :disabled="pending || !valid || !!receipt" @click="submit">{{ pending ? 'Submitting…' : 'Submit report' }}</button>
        <button data-dialog-close @click="close">Close report</button>
    </view>
</template>
<script setup lang="ts">
import { computed, ref, watch, onScopeDispose } from 'vue';
import { reportPost, reportComment } from '@/app/data/api/writing';
import type { ReportCategory, ReportReceipt } from '@/app/data/models/writing';
import { normalizeWritingText, registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils';
import { writingError, writingStatus } from '../composables/use-writing-feed';
const props = defineProps<{ open: boolean; postId: number; commentId?: number | null }>();
const emit = defineEmits<{ close: []; submitted: [receipt: ReportReceipt]; unavailable: [] }>();
const categories: ReportCategory[] = ['SPAM', 'HARASSMENT', 'INAPPROPRIATE', 'OTHER'];
const category = ref<ReportCategory>('OTHER'), details = ref(''), pending = ref(false), error = ref<string | null>(null), receipt = ref<ReportReceipt | null>(null);
let epoch = 0;
const count = computed(() => { try { return normalizeWritingText(details.value, 'details').char_count; } catch { return -1; } });
const valid = computed(() => count.value >= 0 && count.value <= 2000);
function reset() { epoch++; category.value = 'OTHER'; details.value = ''; pending.value = false; error.value = null; receipt.value = null; }
function close() { reset(); emit('close'); }
watch(() => [props.open, props.postId, props.commentId], reset, { flush: 'sync' });
const unregister = registerWritingStateReset(close);
onScopeDispose(() => { reset(); unregister(); });
async function submit() {
    if (pending.value || !valid.value || !props.open || receipt.value) return;
    const request = epoch, generation = writingStateGeneration(); pending.value = true; error.value = null;
    try {
        const data = { category: category.value, details: details.value };
        const result = await (props.commentId ? reportComment(props.postId, props.commentId, data) : reportPost(props.postId, data));
        if (request !== epoch || !isWritingStateCurrent(generation)) return;
        details.value = ''; receipt.value = result; emit('submitted', result);
    } catch (e) {
        if (request !== epoch || !isWritingStateCurrent(generation)) return;
        if ([401, 403, 404, 503].includes(writingStatus(e))) { close(); emit('unavailable'); }
        else error.value = writingError(e);
    } finally { if (request === epoch && isWritingStateCurrent(generation)) pending.value = false; }
}
</script>
<style scoped>
.report-sheet { padding: 12px; background: #fff8f5; border: 1px solid #f3e5df; border-radius: 12px; display: flex; flex-direction: column; gap: 8px;font-size:13px; }
.heading { font-size: 16px; font-weight: 600; }.categories { display: flex; flex-wrap: wrap; gap: 6px; } textarea { width: 100%; box-sizing: border-box; background: white; padding: 12px;font-size:16px; }.report-sheet button{min-height:44px;font-size:13px;margin:0;background:white}.categories button[aria-pressed="true"]{border:1px solid #E63946;color:#E63946}.report-sheet button:focus-visible,.report-sheet textarea:focus-visible{outline:2px solid #E63946}
</style>
