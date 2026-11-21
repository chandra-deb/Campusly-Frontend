<template>
    <view v-social-controls class="page">
        <SessionRetryBanner />
        <text v-if="busy" role="status">Loading writing profile…</text>
        <view v-if="profile">
            <text class="heading">{{ profile.author.name }} · Writing</text>
            <text>{{ profile.published_post_count }} named posts · {{ profile.collection_count }} collections</text>
            <text>Only public, named writing appears here.</text>
            <text class="section">Posts</text>
            <post-card v-for="post in posts.items.value" :key="post.id" :post="post" :can-like="social.canLike.value" :pending="social.pending.value[post.id]" :action-error="social.errors.value[post.id]" @open="openPost" @profile="openProfile" @activity="openActivity" @like="social.like" @comment="social.comment" @menu="social.menu" />
            <writing-empty-state v-if="!posts.items.value.length && !posts.loading.value && !posts.error.value" title="No public named posts" />
            <cursor-list-footer :loading="posts.loading.value" :error="posts.error.value" :has-more="posts.hasMore.value" @load-more="posts.load()" @retry="posts.load()" />
            <text class="section">Collections</text>
            <view v-for="collection in collections.items.value" :key="collection.id" class="collection">
                <button @click="openCollection(collection.id)">{{ collection.name }} · {{ collection.visible_post_count }} posts</button>
                <writing-text :text="collection.description" />
            </view>
            <writing-empty-state v-if="!collections.items.value.length && !collections.loading.value && !collections.error.value" title="No collections" />
            <cursor-list-footer :loading="collections.loading.value" :error="collections.error.value" :has-more="collections.hasMore.value" @load-more="collections.load()" @retry="collections.load()" />
        </view>
        <view v-if="error"><text role="alert">{{ error }}</text><button :disabled="busy" @click="load">Retry profile</button></view>
    </view>
</template>
<script setup lang="ts">
import { ref, onScopeDispose } from 'vue';
import { onLoad, onShow, onHide, onPullDownRefresh } from '@dcloudio/uni-app';
import { getWritingProfile, getStudentPosts, getStudentCollections } from '@/app/data/api/writing';
import type { WritingProfile, CollectionResponse } from '@/app/data/models/writing';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useWritingFeed, writingError } from '../composables/use-writing-feed';
import { usePostInteractions } from '../composables/use-post-interactions';
import { vSocialControls } from '../utils/controls';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils';
import PostCard from '../components/post-card.vue';
import WritingText from '../components/writing-text.vue';
import WritingEmptyState from '../components/writing-empty-state.vue';
import CursorListFooter from '../components/cursor-list-footer.vue';
const profile = ref<WritingProfile | null>(null), busy = ref(false), error = ref<string | null>(null);
let id = 0, epoch = 0;
function unavailable() { clear(); error.value = 'This writing profile is unavailable.'; }
const posts = useWritingFeed(params => getStudentPosts(id, params), unavailable);
const social = usePostInteractions(posts.items);
const collections = useWritingFeed<CollectionResponse>(params => getStudentCollections(id, params), unavailable);
function clear() { epoch++; profile.value = null; busy.value = false; error.value = null; posts.reset(); collections.reset(); }
async function load() {
    clear(); const request = epoch, generation = writingStateGeneration(); busy.value = true;
    try {
        if (!Number.isSafeInteger(id) || id <= 0) throw { statusCode: 404 };
        const result = await getWritingProfile(id);
        if (request !== epoch || !isWritingStateCurrent(generation)) return;
        profile.value = result;
        await Promise.all([posts.load(true), collections.load(true)]);
    } catch (e) { if (request === epoch && isWritingStateCurrent(generation)) { clear(); error.value = writingError(e); } }
    finally { if (request === epoch && isWritingStateCurrent(generation)) busy.value = false; }
}
const go = (route: string, query: string) => uni.navigateTo({ url: toPageUrl(route) + query });
const openPost = (id: number) => go(APP_ROUTES.WRITING_POST_DETAIL, `?id=${id}`);
const openProfile = (id: number) => go(APP_ROUTES.WRITING_PROFILE, `?student_id=${id}`);
const openActivity = (id: number) => go(APP_ROUTES.STUDENT_ACTIVITY_DETAIL, `?id=${id}`);
const openCollection = (id: number) => go(APP_ROUTES.WRITING_COLLECTION_DETAIL, `?id=${id}`);
onLoad(query => { id = Number(query?.student_id); }); onShow(load); onHide(clear);
onPullDownRefresh(async () => { await load(); uni.stopPullDownRefresh(); });
const unregister = registerWritingStateReset(clear); onScopeDispose(() => { clear(); unregister(); });
</script>
<style scoped lang="scss">@import '../styles/social-writing.scss';.collection{padding:12px;background:white;border-radius:14px;margin-bottom:10px}.collection button{background:transparent;margin:0;font-size:14px}</style>
