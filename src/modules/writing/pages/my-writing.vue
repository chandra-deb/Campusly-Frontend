<script setup lang="ts">
import { ref } from 'vue';
import { vSocialControls } from '../utils/controls';
import { useWritingAccess } from '../composables/use-writing-access';
import { onShow, onUnload, onPullDownRefresh, onHide } from '@dcloudio/uni-app';
import { useMyWriting } from '../composables/use-my-writing';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatWritingDate } from '../utils/time';
import { writingStateGeneration, isWritingStateCurrent } from '../utils/memory';
import PostComposerModal from '../components/post-composer-modal.vue';
const list = useMyWriting();
const access = useWritingAccess();
const optionsId = ref<number | null>(null);
const { items, filter, busy, error, hasMore } = list;
const navigate = (path: string) => uni.navigateTo({ url: toPageUrl(path) });

// ── composer modal ─────────────────────────────────────────────────────────
const composerOpen = ref(false);
const composerPostId = ref<number | undefined>(undefined);

function openNewPost() { composerPostId.value = undefined; composerOpen.value = true; }
function openPost(id: number) { composerPostId.value = id; composerOpen.value = true; }
function closeComposer() { composerOpen.value = false; }
async function onComposerSaved() { composerOpen.value = false; await list.load(true); }
async function onComposerPublished() { composerOpen.value = false; await list.load(true); }

onShow(async () => { await access.load(); if (access.canCompose.value) await list.load(true); else { list.reset(); error.value = access.error.value || 'Writing management is available to student accounts when writing is enabled.'; } });
onHide(() => { composerOpen.value = false; });
onUnload(list.dispose);
onPullDownRefresh(async () => { await list.load(true); uni.stopPullDownRefresh(); });
function remove(id: number) {
    const generation = writingStateGeneration();
    uni.showModal({ title: 'Delete this writing?', content: 'Deletion is permanent and does not restore your UTC-day posting slot.', success: result => { if (result.confirm && isWritingStateCurrent(generation) && items.value.some(p => p.id === id)) void list.deleteItem(id); } });
}
</script>
<template>
    <view v-social-controls class="page">
        <SessionRetryBanner />
        <view class="heading-row"><text class="heading">My Writing</text><button v-if="access.canCompose.value" class="new-post" @click="openNewPost">Create post</button></view><button v-if="access.canCompose.value" class="collections-link" @click="navigate(APP_ROUTES.MY_WRITING_COLLECTIONS)">Collections ›</button>
        <view class="filters"><button :disabled="busy" :aria-pressed="filter === 'DRAFT'" @click="list.select('DRAFT')">Drafts</button><button :disabled="busy" :aria-pressed="filter === 'PUBLISHED'" @click="list.select('PUBLISHED')">Published</button></view>
        <text v-if="error" role="alert">{{ error }}</text><text v-if="busy" role="status">Loading…</text>
        <text v-if="!busy && !error && !items.length">{{ filter === 'DRAFT' ? 'No private drafts yet.' : 'No published writing yet.' }}</text>
        <view v-for="post in items" :key="post.id" class="card">
            <button class="post-preview" @click="post.status === 'DRAFT' ? openPost(post.id) : navigate(`${APP_ROUTES.WRITING_POST_DETAIL}?id=${post.id}`)"><text class="body-preview">{{ post.body || 'Empty draft' }}</text><text class="metadata">{{ post.is_anonymous ? 'Anonymous' : 'Your name' }} · {{ formatWritingDate(post.published_at ?? post.updated_at) }}</text></button>
            <text v-if="post.hidden_at">Hidden by administrator: {{ post.hidden_reason }}. Editing and publishing are unavailable.</text>
            <button class="options-button" :disabled="busy" :aria-expanded="optionsId === post.id" aria-label="Post options" @click="optionsId = optionsId === post.id ? null : post.id">•••</button><view v-if="optionsId === post.id"><button v-if="!post.hidden_at" :disabled="busy" @click="openPost(post.id)">{{ post.status === 'DRAFT' ? 'Open draft' : 'Edit post' }}</button><button :disabled="busy" @click="remove(post.id)">Delete post</button></view>
        </view>
        <button v-if="hasMore" :disabled="busy" @click="list.load()">Load more</button>
        <button :disabled="busy" @click="list.load(true)">{{ error ? 'Retry / refresh' : 'Refresh' }}</button>
    </view>
    <PostComposerModal
        :open="composerOpen"
        :initial-post-id="composerPostId"
        @close="closeComposer"
        @saved="onComposerSaved"
        @published="onComposerPublished"
    />
</template>
<style scoped lang="scss">@import '../styles/social-writing.scss';.heading-row{display:flex;justify-content:space-between;align-items:center}.new-post{margin:0;background:linear-gradient(135deg,#E63946,#FF8C42);color:white}.collections-link{margin:0 0 8px auto;background:transparent;font-size:12px;color:#666}.collections-link::after{border:0}.filters{display:flex;gap:8px;margin-bottom:12px}.filters button{flex:1;margin:0;background:white}.filters button[aria-pressed="true"]{color:#E63946;border-bottom:2px solid #E63946}.card{position:relative;background:white;border-radius:14px;padding:14px;margin-bottom:10px}.post-preview{display:block;width:100%;text-align:left;padding:0 40px 0 0;background:transparent;margin:0;line-height:1.6}.post-preview::after{border:0}.body-preview{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap;font-size:15px}.metadata{display:block;color:#888;font-size:11px;margin-top:8px}.options-button{position:absolute;right:8px;top:8px;margin:0;background:transparent;min-width:44px}.options-button::after{border:0}</style>
