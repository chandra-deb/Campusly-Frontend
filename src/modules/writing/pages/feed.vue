<template>
    <view v-social-controls class="page">
        <SessionRetryBanner />
        <!-- ── heading row ── -->
        <view class="heading">
            <text>Campus posts</text>
            <button v-if="access.canCompose.value" @click="go(APP_ROUTES.MY_WRITING)">My Writing</button>
        </view>

        <!-- ── post composer trigger ── -->
        <view v-if="access.canCompose.value" class="compose-trigger" role="button" tabindex="0" aria-label="Create a post" @click="openComposer" @keydown.enter.prevent="openComposer" @keydown.space.prevent="openComposer">
            <view class="compose-trigger__avatar" aria-hidden="true">{{ userInitial }}</view>
            <text class="compose-trigger__placeholder">Share something from campus life…</text>
            <view class="compose-trigger__btn" aria-hidden="true">Post</view>
        </view>

        <!-- ── refresh control ── -->
        <button :disabled="loading" class="feed-refresh" @click="refresh">Refresh</button>

        <!-- ── skeletons ── -->
        <view v-if="loading && !items.length" aria-label="Loading posts" role="status">
            <view v-for="n in 3" :key="n" class="skeleton">Loading post…</view>
        </view>

        <!-- ── access errors / disabled ── -->
        <view v-if="access.error.value" role="alert">
            <text>{{ access.error.value }}</text>
            <button @click="refresh">Retry</button>
        </view>
        <text v-else-if="access.config.value && !access.enabled.value">Writing is currently unavailable.</text>

        <!-- ── empty state ── -->
        <writing-empty-state v-else-if="!items.length && !error && !access.loading.value" title="No posts yet" description="Share something from campus life." />

        <!-- ── feed ── -->
        <post-card
            v-for="post in items"
            :key="post.id"
            :post="post"
            :can-like="social.canLike.value"
            :pending="social.pending.value[post.id]"
            :action-error="social.errors.value[post.id]"
            @open="open"
            @profile="profile"
            @activity="activity"
            @like="social.like"
            @comment="social.comment"
            @menu="social.menu"
        />

        <!-- ── load-more errors ── -->
        <view v-if="refreshError" role="alert">
            <text>{{ refreshError }}</text>
            <button @click="refresh">Retry refresh</button>
        </view>
        <cursor-list-footer :loading="loading" :error="error" :has-more="hasMore" :empty="!items.length" @load-more="load()" @retry="load()" />
    </view>

    <!-- ── post composer modal (outside the scrollable page) ── -->
    <PostComposerModal
        :open="composerOpen"
        @close="closeComposer"
        @published="onPublished"
    />
</template>
<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref } from 'vue';
import { onShow, onHide, onPullDownRefresh, onReachBottom, onPageScroll } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useWritingFeed } from '../composables/use-writing-feed';
import { usePostInteractions } from '../composables/use-post-interactions';
import { useWritingAccess } from '../composables/use-writing-access';
import { vSocialControls } from '../utils/controls';
import { writingStateGeneration, isWritingStateCurrent, registerWritingStateReset } from '../utils';
import PostCard from '../components/post-card.vue';
import WritingEmptyState from '../components/writing-empty-state.vue';
import CursorListFooter from '../components/cursor-list-footer.vue';
import PostComposerModal from '../components/post-composer-modal.vue';

const { items, loading, error, hasMore, load, reset, refreshError } = useWritingFeed();
const social = usePostInteractions(items);
const access = useWritingAccess();
const auth = useAuthStore();

const userInitial = computed(() => {
    const name = auth.user.value?.name ?? '';
    return name.charAt(0).toUpperCase() || '?';
});

const go = (route: string, query = '') => uni.navigateTo({ url: toPageUrl(route) + query });
const open    = (id: number) => go(APP_ROUTES.WRITING_POST_DETAIL,  `?id=${id}`);
const profile = (id: number) => go(APP_ROUTES.WRITING_PROFILE,       `?student_id=${id}`);
const activity= (id: number) => go(APP_ROUTES.STUDENT_ACTIVITY_DETAIL, `?id=${id}`);

// ── composer modal ─────────────────────────────────────────────────────────
const composerOpen = ref(false);

function openComposer() { composerOpen.value = true; }
function closeComposer() { composerOpen.value = false; }

async function onPublished() {
    composerOpen.value = false;
    // Refresh the feed so the new post appears without a full page reload
    await refresh();
}

// ── scroll position restoration ─────────────────────────────────────────────
let scroll = 0, active = false, epoch = 0;
onPageScroll(event => { if (active) scroll = event.scrollTop; });

onShow(async () => {
    active = true;
    const request = ++epoch, generation = writingStateGeneration(), position = scroll;
    await access.load();
    if (access.enabled.value) await load(true);
    else if (!access.error.value) reset();
    await nextTick();
    if (active && request === epoch && isWritingStateCurrent(generation)) {
        uni.pageScrollTo({ scrollTop: position, duration: 0 });
    }
});

onHide(() => {
    epoch++;
    active = false;
    // Close modal on page hide so it doesn't reappear unexpectedly
    composerOpen.value = false;
});

async function refresh() {
    const request = ++epoch, generation = writingStateGeneration();
    await access.load();
    if (access.enabled.value) await load(true);
    else if (!access.error.value) reset();
    if (request !== epoch || !isWritingStateCurrent(generation) || !active) return;
    uni.stopPullDownRefresh();
    if (!refreshError.value && !error.value && !access.error.value) {
        scroll = 0;
        uni.pageScrollTo({ scrollTop: 0, duration: 0 });
    }
}

const unregister = registerWritingStateReset(() => { epoch++; scroll = 0; });
onScopeDispose(unregister);
onPullDownRefresh(refresh);
onReachBottom(() => load());
</script>
<style scoped lang="scss">
@import '../styles/social-writing.scss';

.heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 12px;
}
.heading button {
    margin: 0;
    background: linear-gradient(135deg, #E63946, #FF8C42);
    color: white;
}

/* ── compose trigger ──────────────────────────────────────────────────────── */
.compose-trigger {
    display: flex;
    align-items: center;
    gap: 10px;
    background: #fff;
    border-radius: 14px;
    padding: 12px 14px;
    margin-bottom: 14px;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.07);
    cursor: pointer;
}
.compose-trigger:focus-visible { outline: 2px solid #E63946; outline-offset: 2px; }

.compose-trigger__avatar {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: #f5eded;
    color: #8b4646;
    font-size: 16px;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}

.compose-trigger__placeholder {
    flex: 1;
    font-size: 14px;
    color: #aaa;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.compose-trigger__btn {
    background: linear-gradient(135deg, #E63946, #FF8C42);
    color: #fff;
    font-size: 13px;
    font-weight: 600;
    border-radius: 20px;
    padding: 6px 16px;
    white-space: nowrap;
    flex-shrink: 0;
}

/* ── miscellaneous ─────────────────────────────────────────────────────────── */
.feed-refresh {
    margin: 0 0 10px;
    background: transparent;
    color: #888;
    font-size: 12px;
    min-height: 32px;
    padding: 0 10px;
    border-radius: 20px;
    border: 1px solid #e8e8e8;
}
.feed-refresh::after { border: 0; }

.skeleton {
    padding: 30px;
    background: white;
    border-radius: 14px;
    margin-bottom: 10px;
}
</style>
