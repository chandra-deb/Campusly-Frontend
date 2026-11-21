<template>
    <view v-social-controls class="page">
        <SessionRetryBanner />
        <text v-if="busy" role="status">Loading collection…</text>
        <view v-if="collection">
            <text class="heading">{{ collection.name }}</text>
            <author-label :author="collection.author" @profile="profile" />
            <writing-text :text="collection.description" />
            <text>{{ collection.visible_post_count }} visible posts · Author's order</text>
            <post-card v-for="post in posts.items.value" :key="post.id" :post="post" :can-like="social.canLike.value" :pending="social.pending.value[post.id]" :action-error="social.errors.value[post.id]" @open="open" @profile="profile" @activity="activity" @like="social.like" @comment="social.comment" @menu="social.menu" />
            <writing-empty-state v-if="!posts.items.value.length && !posts.loading.value && !posts.error.value" title="No visible posts in this collection" />
            <cursor-list-footer :loading="posts.loading.value" :error="posts.error.value" :has-more="posts.hasMore.value" @load-more="posts.load()" @retry="posts.load()" />
        </view>
        <view v-if="error"><text role="alert">{{ error }}</text><button :disabled="busy" @click="load">Retry collection</button></view>
    </view>
</template>
<script setup lang="ts">
import { ref, onScopeDispose } from 'vue';
import { onLoad, onShow, onHide, onPullDownRefresh, onReachBottom } from '@dcloudio/uni-app';
import { getCollection, getCollectionPosts } from '@/app/data/api/writing';
import type { CollectionResponse } from '@/app/data/models/writing';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useWritingFeed, writingError } from '../composables/use-writing-feed';
import { usePostInteractions } from '../composables/use-post-interactions';
import { vSocialControls } from '../utils/controls';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils';
import PostCard from '../components/post-card.vue';
import AuthorLabel from '../components/author-label.vue';
import WritingText from '../components/writing-text.vue';
import WritingEmptyState from '../components/writing-empty-state.vue';
import CursorListFooter from '../components/cursor-list-footer.vue';
const collection = ref<CollectionResponse | null>(null), busy = ref(false), error = ref<string | null>(null);
let id = 0, epoch = 0;
const posts = useWritingFeed(params => getCollectionPosts(id, params), () => { clear(); error.value = 'This collection is unavailable.'; });
const social = usePostInteractions(posts.items);
function clear() { epoch++; collection.value = null; busy.value = false; error.value = null; posts.reset(); }
async function load() {
    clear(); const request = epoch, generation = writingStateGeneration(); busy.value = true;
    try {
        if (!Number.isSafeInteger(id) || id <= 0) throw { statusCode: 404 };
        const result = await getCollection(id);
        if (request !== epoch || !isWritingStateCurrent(generation)) return;
        collection.value = result; await posts.load(true);
    } catch (e) { if (request === epoch && isWritingStateCurrent(generation)) { clear(); error.value = writingError(e); } }
    finally { if (request === epoch && isWritingStateCurrent(generation)) busy.value = false; }
}
const go = (route: string, query: string) => uni.navigateTo({ url: toPageUrl(route) + query });
const open = (id: number) => go(APP_ROUTES.WRITING_POST_DETAIL, `?id=${id}`);
const profile = (id: number) => go(APP_ROUTES.WRITING_PROFILE, `?student_id=${id}`);
const activity = (id: number) => go(APP_ROUTES.STUDENT_ACTIVITY_DETAIL, `?id=${id}`);
onLoad(query => { id = Number(query?.id); }); onShow(load); onHide(clear); onReachBottom(() => posts.load());
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh(); });
const unregister = registerWritingStateReset(clear); onScopeDispose(() => { clear(); unregister(); });
</script>
<style scoped lang="scss">@import '../styles/social-writing.scss';</style>
