<template>
    <view v-social-controls class="page">
        <view class="heading"><text>Campus posts</text><button v-if="access.canCompose.value" @click="go(APP_ROUTES.WRITING_EDITOR)">Create post</button></view>
        <button v-if="access.canCompose.value" @click="go(APP_ROUTES.MY_WRITING)">My Writing</button>
        <button :disabled="loading" @click="refresh">Refresh writing</button>
        <view v-if="loading && !items.length" aria-label="Loading writing" role="status"><view v-for="n in 3" :key="n" class="skeleton">Loading post…</view></view>
        <view v-if="access.error.value" role="alert"><text>{{ access.error.value }}</text><button @click="refresh">Retry writing</button></view><text v-else-if="access.config.value && !access.enabled.value">Writing is currently unavailable.</text>
        <writing-empty-state v-else-if="!items.length && !error && !access.loading.value" title="No posts yet" description="Share something from campus life." />
        <post-card v-for="post in items" :key="post.id" :post="post" :can-like="social.canLike.value" :pending="social.pending.value[post.id]" :action-error="social.errors.value[post.id]" @open="open" @profile="profile" @activity="activity" @like="social.like" @comment="social.comment" @menu="social.menu" />
        <view v-if="refreshError" role="alert"><text>{{ refreshError }}</text><button @click="refresh">Retry refresh</button></view>
        <cursor-list-footer :loading="loading" :error="error" :has-more="hasMore" :empty="!items.length" @load-more="load()" @retry="load()" />
    </view>
</template>
<script setup lang="ts">
import { computed, nextTick, onScopeDispose } from 'vue';
import { onShow, onHide, onPullDownRefresh, onReachBottom, onPageScroll } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useWritingFeed } from '../composables/use-writing-feed';
import { usePostInteractions } from '../composables/use-post-interactions';
import { useWritingAccess } from '../composables/use-writing-access';
import { vSocialControls } from '../utils/controls';
import PostCard from '../components/post-card.vue';
import WritingEmptyState from '../components/writing-empty-state.vue';
import CursorListFooter from '../components/cursor-list-footer.vue';
import { writingStateGeneration, isWritingStateCurrent, registerWritingStateReset } from '../utils';
const { items, loading, error, hasMore, load, reset, refreshError } = useWritingFeed();
const social = usePostInteractions(items), access = useWritingAccess();
const auth = useAuthStore(), student = computed(() => auth.user.value?.user_type === 'STUDENT');
const go = (route: string, query = '') => uni.navigateTo({ url: toPageUrl(route) + query });
const open = (id: number) => go(APP_ROUTES.WRITING_POST_DETAIL, `?id=${id}`);
const profile = (id: number) => go(APP_ROUTES.WRITING_PROFILE, `?student_id=${id}`);
const activity = (id: number) => go(APP_ROUTES.STUDENT_ACTIVITY_DETAIL, `?id=${id}`);
let scroll = 0, active = false, epoch = 0;
onPageScroll(event => { if (active) scroll = event.scrollTop; });
onShow(async () => {
    active = true; const request = ++epoch, generation = writingStateGeneration(), position = scroll;
    await access.load(); if (access.enabled.value) await load(true); else if (!access.error.value) reset(); await nextTick();
    if (active && request === epoch && isWritingStateCurrent(generation)) uni.pageScrollTo({ scrollTop: position, duration: 0 });
});
onHide(() => { epoch++; active = false; });
async function refresh() {
    const request = ++epoch, generation = writingStateGeneration(); await access.load(); if (access.enabled.value) await load(true); else if (!access.error.value) reset();
    if (request !== epoch || !isWritingStateCurrent(generation) || !active) return;
    uni.stopPullDownRefresh(); if (!refreshError.value && !error.value && !access.error.value) { scroll = 0; uni.pageScrollTo({ scrollTop: 0, duration: 0 }); }
}
const unregister = registerWritingStateReset(() => { epoch++; scroll = 0; });
onScopeDispose(unregister);
onPullDownRefresh(refresh); onReachBottom(() => load());
</script>
<style scoped lang="scss">@import '../styles/social-writing.scss';.heading{display:flex;align-items:center;justify-content:space-between}.heading button{margin:0;background:linear-gradient(135deg,#E63946,#FF8C42);color:white}.skeleton{padding:30px;background:white;border-radius:14px;margin-bottom:10px}</style>
