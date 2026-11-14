<template>
    <view class="page">
        <text v-if="loading" role="status">Loading post…</text>
        <view v-if="error"><text role="alert">{{ error }}</text><button :disabled="loading" @click="loadPage">Retry post</button></view>
        <view v-if="post" class="detail">
            <text class="title">{{ post.title }}</text>
            <author-label :author="post.author" :anonymous="post.is_anonymous" @profile="profile" />
            <text>{{ formatWritingDate(post.published_at) }}{{ post.edited_at ? ' · Edited ' + formatWritingDate(post.edited_at) : '' }}</text>
            <view v-if="!post.is_anonymous" class="activities">
                <view v-for="(item, index) in post.activities" :key="index">
                    <text v-if="item.unavailable">Activity unavailable</text>
                    <button v-else @click="activity(item.activity_id)">{{ item.title }}</button>
                </view>
            </view>
            <writing-text :text="post.body" />
            <text>{{ post.like_count }} likes · {{ post.read_count }} reads · {{ post.comment_count }} comments</text>
            <button v-if="student" :disabled="pending" :aria-pressed="post.viewer.has_liked" @click="action('like')">{{ pending ? 'Please wait…' : post.viewer.has_liked ? 'Unlike post' : 'Like post' }}</button>
            <text v-if="actionError" role="alert">{{ actionError }}</text>
            <view class="actions">
                <button @click="report(null)">Report post</button>
                <button v-if="post.viewer.can_edit" :disabled="pending" @click="edit">Edit post</button>
                <button v-if="post.viewer.can_delete" :disabled="pending" @click="removePost">Delete post</button>
                <button v-if="post.viewer.can_hide_comments" @click="manage">Manage hidden comments</button>
            </view>
            <report-sheet :open="reportOpen" :post-id="post.id" :comment-id="reportTarget" @close="reportOpen = false" @unavailable="unavailable" />
            <comment-management :open="managementOpen" :comments="thread.hidden.items.value" :loading="thread.hidden.loading.value" :error="thread.hidden.error.value" :has-more="thread.hidden.hasMore.value" :pending="thread.pending.value" @load-more="thread.hidden.load()" @restore="restore" @close="closeManagement" />
            <text class="section">Discussion</text>
            <text v-if="thread.error.value" role="alert">{{ thread.error.value }}</text>
            <text v-if="!thread.roots.items.value.length && !thread.roots.loading.value && !thread.roots.error.value">No comments yet.</text>
            <comment-thread v-for="comment in thread.roots.items.value" :key="comment.id" :comment="comment" :can-comment="student" :pending="thread.pending.value" :replies="thread.replies.value[comment.id]?.items" :loading-replies="thread.replies.value[comment.id]?.loading" :has-more-replies="thread.replies.value[comment.id]?.more ?? true" :reply-error="thread.replies.value[comment.id]?.error" @replies="thread.loadReplies" @reply="replyTarget = $event" @delete="removeComment" @hide="hideComment" @report="report" @profile="profile" />
            <cursor-list-footer :loading="thread.roots.loading.value" :error="thread.roots.error.value" :has-more="thread.roots.hasMore.value" @load-more="thread.roots.load()" @retry="thread.roots.load()" />
            <text v-if="anonymousAuthor && !replyTarget">On your anonymous post, reply to a reader or edit the post instead of adding a top-level comment.</text>
            <comment-composer v-if="student && limits" :min="limits.comment_min_chars" :max="limits.comment_max_chars" :parent-id="replyTarget" :anonymous-author="anonymousAuthor" :disabled="anonymousAuthor && !replyTarget" :pending="thread.pending.value" :reset-key="composerKey" @submit="submitComment" @cancel="replyTarget = null" />
            <view v-if="configError"><text role="alert">{{ configError }}</text><button :disabled="configPending" @click="loadConfig">Retry comment settings</button></view>
        </view>
    </view>
</template>
<script setup lang="ts">
import { computed, ref, watch, onScopeDispose } from 'vue';
import { onLoad, onShow, onHide, onPullDownRefresh } from '@dcloudio/uni-app';
import { getWritingConfig } from '@/app/data/api/writing';
import type { WritingLimits } from '@/app/data/models/writing';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import { usePostDetail } from '../composables/use-post-detail';
import { useCommentThread } from '../composables/use-comment-thread';
import { writingError, writingStatus } from '../composables/use-writing-feed';
import { formatWritingDate, registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils';
import AuthorLabel from '../components/author-label.vue';
import WritingText from '../components/writing-text.vue';
import CommentThread from '../components/comment-thread.vue';
import CommentComposer from '../components/comment-composer.vue';
import CommentManagement from '../components/comment-management.vue';
import ReportSheet from '../components/report-sheet.vue';
import CursorListFooter from '../components/cursor-list-footer.vue';
const detail = usePostDetail();
const { post, loading, error, actionError, pending, action } = detail;
const auth = useAuthStore(), student = computed(() => auth.user.value?.user_type === 'STUDENT');
const anonymousAuthor = computed(() => !!post.value?.is_anonymous && !!post.value.viewer.can_edit);
const reportOpen = ref(false), managementOpen = ref(false), reportTarget = ref<number | null>(null), replyTarget = ref<number | null>(null), composerKey = ref(0);
const limits = ref<WritingLimits | null>(null), configError = ref<string | null>(null), configPending = ref(false);
let id = 0, epoch = 0, active = false;
const thread = useCommentThread(() => id, unavailable, () => { void loadPage(); });
function clearLocal() { epoch++; reportOpen.value = false; managementOpen.value = false; reportTarget.value = null; replyTarget.value = null; composerKey.value++; limits.value = null; configError.value = null; configPending.value = false; thread.reset(); }
function unavailable(e: unknown = { statusCode: 404 }) { clearLocal(); detail.invalidate(e); }
watch(() => post.value, value => { if (!value) { thread.reset(); reportOpen.value = false; managementOpen.value = false; replyTarget.value = null; } });
async function loadConfig() {
    if (configPending.value) return;
    const request = epoch, generation = writingStateGeneration();
    configError.value = null; configPending.value = true;
    try {
        const result = await getWritingConfig();
        if (request !== epoch || !isWritingStateCurrent(generation) || !active) return;
        if (!result.enabled) { unavailable({ statusCode: 503 }); return; }
        limits.value = result.limits;
    } catch (e) {
        if (request === epoch && isWritingStateCurrent(generation)) {
            if ([401, 403, 404, 503].includes(writingStatus(e))) unavailable(e);
            else configError.value = writingError(e);
        }
    } finally { if (request === epoch && isWritingStateCurrent(generation)) configPending.value = false; }
}
async function loadPage() {
    clearLocal(); const request = epoch, generation = writingStateGeneration();
    await detail.load(id);
    if (request !== epoch || !isWritingStateCurrent(generation) || !active || !post.value) return;
    await Promise.all([thread.roots.load(true), loadConfig()]);
}
function report(target: number | null) { reportTarget.value = target; reportOpen.value = true; }
function manage() { managementOpen.value = true; void thread.hidden.load(true); }
function closeManagement() { managementOpen.value = false; thread.hidden.reset(); }
const go = (route: string, query: string) => uni.navigateTo({ url: toPageUrl(route) + query });
const profile = (id: number) => go(APP_ROUTES.WRITING_PROFILE, `?student_id=${id}`);
const activity = (id: number) => go(APP_ROUTES.STUDENT_ACTIVITY_DETAIL, `?id=${id}`);
function edit() { if (post.value?.viewer.can_edit) go(APP_ROUTES.WRITING_EDITOR, `?post_id=${id}`); }
function confirm(title: string, content: string, run: () => void) {
    const request = epoch, generation = writingStateGeneration();
    uni.showModal({ title, content, success: result => { if (result.confirm && active && request === epoch && isWritingStateCurrent(generation)) run(); } });
}
function removePost() { confirm('Delete this post?', 'Deletion is permanent. Your posting slot for this UTC day is not restored.', () => { void action('delete'); }); }
function removeComment(target: number) { confirm('Delete this comment or reply?', 'The text will be removed. Existing visible replies remain readable.', () => { void thread.mutate('delete', target); }); }
function hideComment(target: number) { confirm('Hide this comment or reply?', 'Readers will no longer see this text. You can restore author-hidden comments in Manage hidden comments.', () => { void thread.mutate('hide', target); }); }
function restore(target: number) { void thread.mutate('restore', target); }
async function submitComment(body: string) {
    const generation = writingStateGeneration();
    if (await thread.mutate('create', undefined, body, replyTarget.value ?? undefined) && isWritingStateCurrent(generation) && active) { composerKey.value++; replyTarget.value = null; }
}
onLoad(query => { id = Number(query?.id); });
onShow(() => { active = true; detail.timer.setActive(true); void loadPage(); });
onHide(() => { active = false; detail.timer.setActive(false); clearLocal(); detail.reset(); });
onPullDownRefresh(async () => { await loadPage(); uni.stopPullDownRefresh(); });
const unregister = registerWritingStateReset(clearLocal); onScopeDispose(() => { active = false; clearLocal(); unregister(); });
</script>
<style scoped>.page { padding: 28rpx; max-width: 900px; margin: auto; }.detail { display: flex; flex-direction: column; gap: 24rpx; }.title { font-size: 44rpx; font-weight: 700; overflow-wrap: anywhere; }.section { font-size: 36rpx; margin-top: 24rpx; }.actions,.activities { display: flex; flex-wrap: wrap; gap: 12rpx; } button { font-size: 28rpx; }</style>
