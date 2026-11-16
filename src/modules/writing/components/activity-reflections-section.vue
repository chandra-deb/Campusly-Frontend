<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue';
import { onShow, onHide } from '@dcloudio/uni-app';
import { getWritingConfig, getActivityPosts, getWritingActivities } from '@/app/data/api/writing';
import type { PublicPostSummary } from '@/app/data/models/writing';
import { mergeCursorPage, registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '@/modules/writing/utils';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import PostCard from './post-card.vue';
import CursorListFooter from './cursor-list-footer.vue';
import { usePostInteractions } from '../composables/use-post-interactions';
import { vSocialControls } from '../utils/controls';
import PostComposerModal from './post-composer-modal.vue';
const props = withDefaults(defineProps<{ activityId: number; full?: boolean }>(), { full: false });
const auth = useAuthStore();
const items = ref<PublicPostSummary[]>([]), enabled = ref(false), eligible = ref(false), loading = ref(false), eligibilityLoading = ref(false);
const social = usePostInteractions(items);
const error = ref(''), eligibilityError = ref(''), cursor = ref<string | null>(null), hasMore = ref(false);
let epoch = 0, active = false;
function clear() { epoch++; items.value = []; enabled.value = false; eligible.value = false; loading.value = false; eligibilityLoading.value = false; error.value = ''; eligibilityError.value = ''; cursor.value = null; hasMore.value = false; }
function stop() { active = false; clear(); composerOpen.value = false; }
const unregister = registerWritingStateReset(stop);
const validId = () => Number.isSafeInteger(props.activityId) && props.activityId > 0;
async function checkEligibility(token: number, generation: number) {
    if (auth.user.value?.user_type !== 'STUDENT') return;
    const current = () => active && token === epoch && isWritingStateCurrent(generation);
    eligibilityLoading.value = true;
    try {
        let next: string | undefined;
        const seen = new Set<string>();
        do {
            const page = await getWritingActivities({limit: 50, cursor: next});
            if (!current()) return;
            if (page.items.some(item => item.activity_id === props.activityId)) { eligible.value = true; return; }
            if (!page.has_more) return;
            if (!page.next_cursor || seen.has(page.next_cursor)) throw new Error('Invalid pagination');
            seen.add(page.next_cursor); next = page.next_cursor;
        } while (current());
    } catch {
        if (current()) { eligible.value = false; eligibilityError.value = 'Unable to check reflection eligibility. Retry to check attendance.'; }
    } finally { if (current()) eligibilityLoading.value = false; }
}
async function loadMore() {
    if (!active || !enabled.value || loading.value || !hasMore.value) return;
    const token = epoch, generation = writingStateGeneration();
    loading.value = true; error.value = '';
    try {
        const page = await getActivityPosts(props.activityId, {limit: 20, cursor: cursor.value || undefined});
        if (!active || token !== epoch || !isWritingStateCurrent(generation)) return;
        items.value = mergeCursorPage(items.value, page); cursor.value = page.next_cursor; hasMore.value = page.has_more;
    } catch (cause) {
        if (active && token === epoch && isWritingStateCurrent(generation)) {
            const status = (cause as {statusCode?: number})?.statusCode;
            if (status === 403 || status === 404 || status === 503) { clear(); error.value = status === 404 ? 'This activity is unavailable.' : 'Reflections are unavailable.'; }
            else error.value = 'Unable to load reflections. Please retry.';
        }
    } finally { if (token === epoch && isWritingStateCurrent(generation)) loading.value = false; }
}
async function refresh() {
    clear(); active = true;
    if (!validId()) { error.value = 'This activity is unavailable.'; return; }
    const token = epoch, generation = writingStateGeneration();
    const current = () => active && token === epoch && isWritingStateCurrent(generation);
    loading.value = true;
    try {
        const config = await getWritingConfig();
        if (!current()) return;
        enabled.value = config.enabled;
        if (!config.enabled) return;
        const page = await getActivityPosts(props.activityId, {limit: props.full ? 20 : 3});
        if (!current()) return;
        items.value = page.items; cursor.value = page.next_cursor; hasMore.value = page.has_more;
        void checkEligibility(token, generation);
    } catch (cause) {
        if (current()) {
            items.value = []; eligible.value = false;
            error.value = (cause as {statusCode?: number})?.statusCode === 404 ? 'This activity is unavailable.' : 'Unable to load reflections. Please retry.';
        }
    } finally { if (current()) loading.value = false; }
}
function start() { if (!active) void refresh(); }
onMounted(start); onShow(start); onHide(stop);
onUnmounted(() => { stop(); unregister(); });
watch(() => [props.activityId, props.full], () => { if (active) void refresh(); else clear(); });
function navigate(route: string, key: string, id: number) { uni.navigateTo({url: `${toPageUrl(route)}?${key}=${id}`}); }
const composerOpen = ref(false);
function write() { if (active && enabled.value && eligible.value) composerOpen.value = true; }
function onReflectionPublished() { composerOpen.value = false; void refresh(); }
</script>
<template>
 <view v-if="full || enabled || loading || error" v-social-controls class="reflections">
  <text class="heading">Reflections</text><text>Verified attendance reflections. Writing grants no stamps, certificates or attendance credit.</text>
  <text v-if="full && !enabled && !loading && !error">Writing is temporarily unavailable.</text>
  <button v-if="eligible" @click="write">Write a reflection</button><text v-else-if="eligibilityLoading">Checking attendance eligibility…</text>
  <view v-if="eligibilityError"><text role="alert">{{ eligibilityError }}</text><button :disabled="eligibilityLoading || loading" @click="refresh">Retry eligibility</button></view>
  <PostCard v-for="post in items" :key="post.id" :post="post" :can-like="social.canLike.value" :pending="social.pending.value[post.id]" :action-error="social.errors.value[post.id]" @open="navigate(APP_ROUTES.WRITING_POST_DETAIL, 'id', $event)" @profile="navigate(APP_ROUTES.WRITING_PROFILE, 'student_id', $event)" @activity="navigate(APP_ROUTES.STUDENT_ACTIVITY_DETAIL, 'id', $event)" @like="social.like" @comment="social.comment" @menu="social.menu" />
  <text v-if="enabled && !loading && !error && !items.length">No reflections yet. Eligible attendees can write the first one.</text>
  <button v-if="!full && enabled && !error" @click="navigate(APP_ROUTES.ACTIVITY_REFLECTIONS, 'activityId', activityId)">View all reflections</button>
  <button v-if="full && enabled" :disabled="loading" @click="refresh">Refresh reflections</button>
  <CursorListFooter v-if="full || loading || error" :loading="loading" :has-more="full && hasMore" :error="error || null" @load-more="loadMore" @retry="items.length && hasMore ? loadMore() : refresh()" />
 </view>
 <PostComposerModal
     v-if="eligible"
     :open="composerOpen"
     :initial-activity-id="activityId"
     @close="composerOpen = false"
     @published="onReflectionPublished"
 />
</template>
<style scoped>.reflections{display:flex;flex-direction:column;gap:10px;background:#f5f5f5;padding:12px;border-radius:14px;overflow-wrap:anywhere;font-size:13px;color:#666}.heading{font-size:16px;font-weight:600;color:#262626}.reflections>button{min-height:44px;font-size:13px;background:white}.reflections>button:focus-visible{outline:2px solid #E63946}</style>
