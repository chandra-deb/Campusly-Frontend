<script setup lang="ts">
import { onShow, onUnload, onPullDownRefresh } from '@dcloudio/uni-app';
import { useMyWriting } from '../composables/use-my-writing';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatWritingDate } from '../utils/time';
import { writingStateGeneration, isWritingStateCurrent } from '../utils/memory';
const list = useMyWriting();
const { items, filter, busy, error, hasMore } = list;
const navigate = (path: string) => uni.navigateTo({ url: toPageUrl(path) });
onShow(() => { void list.load(true); });
onUnload(list.dispose);
onPullDownRefresh(async () => { await list.load(true); uni.stopPullDownRefresh(); });
function remove(id: number) {
    const generation = writingStateGeneration();
    uni.showModal({ title: 'Delete this writing?', content: 'Deletion is permanent and does not restore your UTC-day posting slot.', success: result => { if (result.confirm && isWritingStateCurrent(generation) && items.value.some(p => p.id === id)) void list.deleteItem(id); } });
}
</script>
<template>
    <view class="page">
        <text class="heading">My Writing · private management</text>
        <button @click="navigate(APP_ROUTES.WRITING_EDITOR)">New draft</button><button @click="navigate(APP_ROUTES.MY_WRITING_COLLECTIONS)">Manage collections</button>
        <view class="filters"><button :disabled="busy" :aria-pressed="filter === 'DRAFT'" @click="list.select('DRAFT')">Drafts</button><button :disabled="busy" :aria-pressed="filter === 'PUBLISHED'" @click="list.select('PUBLISHED')">Published</button></view>
        <text v-if="error" role="alert">{{ error }}</text><text v-if="busy" role="status">Loading…</text>
        <text v-if="!busy && !error && !items.length">{{ filter === 'DRAFT' ? 'No private drafts yet.' : 'No published writing yet.' }}</text>
        <view v-for="post in items" :key="post.id" class="card">
            <text class="title">{{ post.title || 'Untitled draft' }}</text><text>{{ post.status }} · {{ post.is_anonymous ? 'Anonymous' : 'Named' }} · {{ formatWritingDate(post.created_at) }}</text>
            <text>{{ post.body_char_count }} body characters · {{ post.like_count }} likes · {{ post.read_count }} reads · {{ post.comment_count }} comments</text>
            <text v-if="post.hidden_at">Hidden by administrator: {{ post.hidden_reason }}. Editing and publishing are unavailable.</text>
            <button v-if="!post.hidden_at" :disabled="busy" @click="navigate(`${APP_ROUTES.WRITING_EDITOR}?post_id=${post.id}`)">{{ post.status === 'DRAFT' ? 'Open private draft' : 'Edit title and body' }}</button>
            <button :disabled="busy" @click="remove(post.id)">Delete writing</button>
        </view>
        <button v-if="hasMore" :disabled="busy" @click="list.load()">Load more</button>
        <button :disabled="busy" @click="list.load(true)">{{ error ? 'Retry / refresh' : 'Refresh' }}</button>
    </view>
</template>
<style scoped>.page { max-width: 760px; margin: auto; padding: 20px; } text { display: block; margin: 8px 0; line-height: 1.6; } .heading { font-size: 24px; font-weight: 700; } .title { font-weight: 700; } .card { border: 1px solid #dce3ec; border-radius: 12px; padding: 16px; margin-top: 16px; } button { margin-top: 8px; } .filters { display: flex; gap: 12px; }</style>
