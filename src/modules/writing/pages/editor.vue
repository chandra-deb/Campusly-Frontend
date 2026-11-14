<script setup lang="ts">
import { computed, watch } from 'vue';
import { onLoad, onShow, onHide, onUnload, onBackPress } from '@dcloudio/uni-app';
import { usePostEditor, useWritingLeaveGuard } from '../composables/use-post-editor';
import { formatWritingDate, publicationWaitMilliseconds } from '../utils/time';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { writingStateGeneration, isWritingStateCurrent } from '../utils/memory';
import AnonymousDisclosure from '../components/anonymous-disclosure.vue';
import ActivityPicker from '../components/activity-picker.vue';
import PublicationPreview from '../components/publication-preview.vue';
const editor = usePostEditor();
const { post, form, availability, limits, counts, dirty, published, editable, busy, loading, error, notice, stale, uncertain, preview, blocked } = editor;
const guard = useWritingLeaveGuard(dirty, busy);
const resetAt = computed(() => formatWritingDate(availability.value?.next_post_available_at ?? post.value?.next_post_available_at ?? ''));
const canPublish = computed(() => !!availability.value?.can_publish && !published.value && !stale.value && !uncertain.value && !blocked.value);
let timer: ReturnType<typeof setTimeout> | undefined;
let active = true;
const openMyWriting = () => uni.navigateTo({ url: toPageUrl(APP_ROUTES.MY_WRITING) });
function stopTimer() { if (timer) clearTimeout(timer); timer = undefined; }
function schedule() {
    stopTimer(); const state = availability.value;
    if (!active || !state || state.can_publish) return;
    const delay = publicationWaitMilliseconds(state.next_post_available_at, state.server_now);
    // Fetch authoritative state at UTC reset; do not locally grant a publication slot.
    timer = setTimeout(() => { timer = undefined; void editor.refreshAvailability(); }, Math.min(2147483647, Math.max(1000, delay)));
}
watch(availability, schedule);
onLoad(query => {
    const postParam = query?.post_id ?? query?.id;
    const id = postParam !== undefined ? Number(postParam) : undefined;
    const activityId = query?.activity_id ? Number(query.activity_id) : undefined;
    if ((query?.post_id !== undefined && query?.id !== undefined && query.post_id !== query.id) || (id !== undefined && (!Number.isSafeInteger(id) || id <= 0)) || (activityId !== undefined && (!Number.isSafeInteger(activityId) || activityId <= 0))) { error.value = 'Invalid editor link.'; return; }
    void editor.load(id, id ? undefined : activityId);
});
onShow(() => { active = true; guard.activate(); void editor.refreshAvailability(); schedule(); });
onHide(() => { active = false; stopTimer(); guard.deactivate(); preview.value = false; });
onUnload(() => { stopTimer(); guard.dispose(); editor.dispose(); });
onBackPress(event => event.from === 'navigateBack' ? false : guard.back());
function turnNamed() {
    const generation = writingStateGeneration();
    uni.showModal({ title: 'Publish with your name?', content: 'Activity reflections must show your public student name.', success: result => { if (result.confirm && editable.value && isWritingStateCurrent(generation)) form.is_anonymous = false; } });
}
</script>
<template>
    <view class="page">
        <text class="heading">{{ published ? 'Edit published writing' : 'Private writing editor' }}</text>
        <text v-if="loading">Loading private post and server limits…</text>
        <text v-if="error" role="alert" class="error">{{ error }}</text><text v-if="notice" role="status">{{ notice }}</text>
        <button v-if="!loading && blocked" @click="editor.reload()">Retry loading</button>
        <view v-if="limits">
            <text>One post per UTC day. Local availability: {{ resetAt }}. The server makes the final decision.</text>
            <button :disabled="busy || loading || blocked" @click="editor.refreshAvailability()">Refresh availability</button>
            <text v-if="post?.hidden_at" class="error">Hidden by an administrator: {{ post.hidden_reason }}. Editing and publishing are unavailable.</text>
            <text>{{ dirty ? 'Unsaved changes — memory only' : 'No unsaved changes' }}{{ busy ? ' · Request in progress…' : '' }}</text>
            <label for="writing-title">Title ({{ counts.title }}/{{ limits.title_max_chars }}; publication minimum {{ limits.title_min_chars }})</label>
            <up-input id="writing-title" v-model="form.title" type="text" inputType="text" :disabled="!editable || preview" :maxlength="-1" aria-label="Writing title" placeholder="Title" clearable border="surround" />
            <label for="writing-body">Body ({{ counts.body }}/{{ limits.body_max_chars }}; publication minimum {{ limits.body_min_chars }})</label>
            <textarea id="writing-body" v-model="form.body" :disabled="!editable || preview" :maxlength="-1" aria-label="Plain text body" placeholder="Write in plain text…" />
            <template v-if="!published">
                <AnonymousDisclosure v-model="form.is_anonymous" :linked="form.activity_ids.length > 0" :disabled="!editable || preview" />
                <ActivityPicker v-model="form.activity_ids" :anonymous="form.is_anonymous" :disabled="!editable || preview" :max="limits.max_activity_links" @turn-named="turnNamed" />
            </template>
            <text v-else>Publication identity and activity links are locked. {{ post?.is_anonymous ? 'Anonymous' : 'Named' }}</text>
            <button :disabled="!editable || preview" @click="editor.save()">{{ published ? 'Save changes' : 'Save draft privately' }}</button>
            <button v-if="!published" :disabled="!editable || preview" @click="editor.showPreview()">Preview publication</button>
            <button v-if="stale" :disabled="busy" @click="editor.reload()">Discard local edits and reload server copy</button>
            <button v-if="uncertain" :disabled="busy" @click="editor.recoverPublication()">Check publication of this same post</button>
            <PublicationPreview v-if="preview" :title="form.title" :body="form.body" :anonymous="form.is_anonymous" :activity-ids="form.activity_ids" :activities="post?.activities ?? []" :reset-at="resetAt" :can-publish="canPublish" :busy="busy" @publish="editor.publish()" @cancel="preview = false" />
        </view>
        <button @click="openMyWriting">My Writing</button>
    </view>
</template>
<style scoped>.page { max-width: 760px; margin: auto; padding: 20px; color: #172337; } text, label { display: block; margin: 10px 0; line-height: 1.6; } .heading { font-size: 24px; font-weight: 700; } input, textarea { box-sizing: border-box; width: 100%; padding: 12px; background: #f1f5f9; border: 1px solid #cad5e2; border-radius: 8px; } textarea { height: 330px; white-space: pre-wrap; overflow-wrap: anywhere; } button { margin-top: 12px; } .error { color: #a12b21; }</style>
