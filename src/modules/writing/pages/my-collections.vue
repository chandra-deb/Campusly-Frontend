<script setup lang="ts">
import { vSocialControls } from '../utils/controls';
import { onShow, onUnload, onPullDownRefresh } from '@dcloudio/uni-app';
import { useMyCollections } from '../composables/use-my-writing';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { writingStateGeneration, isWritingStateCurrent } from '../utils/memory';
const list = useMyCollections();
const { items, busy, error, hasMore } = list;
const open = (id?: number) => uni.navigateTo({ url: toPageUrl(APP_ROUTES.WRITING_COLLECTION_EDITOR) + (id ? `?collection_id=${id}` : '') });
onShow(() => { void list.load(true); }); onUnload(list.dispose);
onPullDownRefresh(async () => { await list.load(true); uni.stopPullDownRefresh(); });
function remove(id: number) {
    const generation = writingStateGeneration();
    uni.showModal({ title: 'Delete collection?', content: 'Posts are not deleted. The collection cannot be restored and its name remains reserved.', success: result => { if (result.confirm && isWritingStateCurrent(generation) && items.value.some(c => c.id === id)) void list.deleteItem(id); } });
}
</script>
<template>
    <view v-social-controls class="page">
        <text class="heading">My collections</text><text>Public collections of your named, published writing. Empty collections are public too.</text>
        <button @click="open()">Create collection</button>
        <text v-if="error" role="alert">{{ error }}</text><text v-if="busy">Loading…</text><text v-if="!busy && !error && !items.length">No collections yet.</text>
        <view v-for="collection in items" :key="collection.id" class="card"><text>{{ collection.name }}</text><text class="description">{{ collection.description }}</text><text>{{ collection.visible_post_count }} visible posts</text><button :disabled="busy" @click="open(collection.id)">Edit collection and membership</button><button :disabled="busy" @click="remove(collection.id)">Delete collection</button></view>
        <button v-if="hasMore" :disabled="busy" @click="list.load()">Load more</button><button :disabled="busy" @click="list.load(true)">{{ error ? 'Retry / refresh' : 'Refresh' }}</button>
    </view>
</template>
<style scoped lang="scss">@import '../styles/social-writing.scss';text{display:block;line-height:1.6;font-size:13px;margin:6px 0}.card{background:white;border-radius:14px;padding:14px;margin-top:10px}.description{white-space:pre-wrap;overflow-wrap:anywhere}button{margin-top:8px;background:white}.heading{font-size:18px}</style>
