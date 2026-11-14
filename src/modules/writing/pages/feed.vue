<template>
    <view class="page">
        <view class="heading"><text>Campus Writing</text><button v-if="student" @click="go(APP_ROUTES.WRITING_EDITOR)">Write</button></view>
        <text>Thoughtful, plain-text writing from campus · One post per UTC day</text>
        <button v-if="student" @click="go(APP_ROUTES.MY_WRITING)">My Writing</button>
        <button :disabled="loading" @click="refresh">Refresh writing</button>
        <view v-if="loading && !items.length" aria-label="Loading writing" role="status"><view v-for="n in 3" :key="n" class="skeleton">Loading post…</view></view>
        <writing-empty-state v-else-if="!items.length && !error" title="No writing yet" description="Share a substantial reflection or thoughtful campus story. Posts are plain text, not short updates." />
        <post-card v-for="post in items" :key="post.id" :post="post" @open="open" @profile="profile" @activity="activity" />
        <cursor-list-footer :loading="loading" :error="error" :has-more="hasMore" :empty="!items.length" @load-more="load()" @retry="load()" />
    </view>
</template>
<script setup lang="ts">
import { computed, nextTick, onScopeDispose } from 'vue';
import { onShow, onHide, onPullDownRefresh, onReachBottom, onPageScroll } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useWritingFeed } from '../composables/use-writing-feed';
import PostCard from '../components/post-card.vue';
import WritingEmptyState from '../components/writing-empty-state.vue';
import CursorListFooter from '../components/cursor-list-footer.vue';
import { writingStateGeneration, isWritingStateCurrent, registerWritingStateReset } from '../utils';
const { items, loading, error, hasMore, load, reset } = useWritingFeed();
const auth = useAuthStore(), student = computed(() => auth.user.value?.user_type === 'STUDENT');
const go = (route: string, query = '') => uni.navigateTo({ url: toPageUrl(route) + query });
const open = (id: number) => go(APP_ROUTES.WRITING_POST_DETAIL, `?id=${id}`);
const profile = (id: number) => go(APP_ROUTES.WRITING_PROFILE, `?student_id=${id}`);
const activity = (id: number) => go(APP_ROUTES.STUDENT_ACTIVITY_DETAIL, `?id=${id}`);
let scroll = 0, active = false, epoch = 0;
onPageScroll(event => { if (active) scroll = event.scrollTop; });
onShow(async () => {
    active = true; const request = ++epoch, generation = writingStateGeneration(), position = scroll;
    await load(true); await nextTick();
    if (active && request === epoch && isWritingStateCurrent(generation)) uni.pageScrollTo({ scrollTop: position, duration: 0 });
});
onHide(() => { epoch++; active = false; reset(); });
async function refresh() {
    const request = ++epoch, generation = writingStateGeneration(); scroll = 0; await load(true);
    if (request !== epoch || !isWritingStateCurrent(generation) || !active) return;
    uni.stopPullDownRefresh(); uni.pageScrollTo({ scrollTop: 0, duration: 0 });
}
const unregister = registerWritingStateReset(() => { epoch++; scroll = 0; });
onScopeDispose(unregister);
onPullDownRefresh(refresh); onReachBottom(() => load());
</script>
<style scoped>.page { padding: 28rpx; max-width: 900px; margin: auto; display: flex; flex-direction: column; gap: 20rpx; }.heading { display: flex; justify-content: space-between; align-items: center; font-size: 42rpx; font-weight: 600; }.heading button { margin: 0; }.skeleton { padding: 50rpx; background: #f2f4f7; margin: 20rpx 0; border-radius: 20rpx; }</style>
