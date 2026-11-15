<script setup lang="ts">
import { computed, watch, ref } from 'vue';
import { onLoad, onShow, onHide, onUnload, onBackPress } from '@dcloudio/uni-app';
import { usePostEditor } from '../composables/use-post-editor';
import { useWritingLeaveGuard } from '../composables/use-writing-leave-guard';
import { formatWritingDate, publicationWaitMilliseconds } from '../utils/time';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { writingStateGeneration, isWritingStateCurrent, invalidateWritingLists } from '../utils/memory';
import { useAuthStore } from '@/app/store/auth.store';
import AnonymousDisclosure from '../components/anonymous-disclosure.vue';
import ActivityPicker from '../components/activity-picker.vue';
import ComposerLeaveSheet from '../components/composer-leave-sheet.vue';
import { vSocialControls } from '../utils/controls';
const editor = usePostEditor();
const { post, form, availability, limits, counts, dirty, published, editable, busy, loading, error, notice, stale, uncertain, blocked } = editor;
const guard = useWritingLeaveGuard(dirty, busy, { published, save: editor.save });
const auth = useAuthStore();
const identity = computed(() => form.is_anonymous ? 'Anonymous' : auth.user.value?.name || 'Your name');
const identityOpen = ref(false), activityOpen = ref(false);
const leaveOpen = guard.open;
const resetAt = computed(() => formatWritingDate(availability.value?.next_post_available_at ?? post.value?.next_post_available_at ?? ''));
const canPublish = computed(() => !!availability.value?.can_publish && editable.value && !published.value);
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
onLoad(async query => {
    const postParam = query?.post_id ?? query?.id;
    const id = postParam !== undefined ? Number(postParam) : undefined;
    const activityId = query?.activity_id ? Number(query.activity_id) : undefined;
    if ((query?.post_id !== undefined && query?.id !== undefined && query.post_id !== query.id) || (id !== undefined && (!Number.isSafeInteger(id) || id <= 0)) || (activityId !== undefined && (!Number.isSafeInteger(activityId) || activityId <= 0))) { error.value = 'Invalid editor link.'; return; }
    const generation = writingStateGeneration();
    if (!auth.user.value) await auth.hydrateSessionFromServer();
    if (!isWritingStateCurrent(generation)) return;
    if (auth.user.value?.user_type !== 'STUDENT') { blocked.value = true; error.value = 'Posting is available to student accounts.'; return; }
    await editor.load(id, id ? undefined : activityId);
});
onShow(() => { active = true; guard.activate(); if (editor.config.value) void editor.refreshAvailability(); schedule(); });
onHide(() => { active = false; stopTimer(); guard.deactivate(); identityOpen.value = activityOpen.value = false; });
onUnload(() => { stopTimer(); guard.dispose(); editor.dispose(); });
onBackPress(event => event.from === 'navigateBack' ? false : guard.back());
function turnNamed(activityId: number) {
    const generation = writingStateGeneration();
    uni.showModal({ title: 'Link with your name?', content: 'Activity-linked posts show your name to readers. Switch to your name and link this activity?', success: result => { if (result.confirm && active && editable.value && isWritingStateCurrent(generation) && limits.value && form.activity_ids.length < limits.value.max_activity_links) { form.is_anonymous = false; if (!form.activity_ids.includes(activityId)) form.activity_ids = [...form.activity_ids, activityId]; } } });
}
function close() { if (getCurrentPages().length > 1) uni.navigateBack(); else uni.redirectTo({ url: toPageUrl(APP_ROUTES.MY_WRITING) }); }
async function submit() {
    const generation = writingStateGeneration();
    const success = published.value ? await editor.save() : await editor.publish();
    if (success && active && isWritingStateCurrent(generation) && post.value?.status === 'PUBLISHED') { invalidateWritingLists(); uni.showToast({ title: 'Post saved', icon: 'success' }); uni.redirectTo({ url: `${toPageUrl(APP_ROUTES.WRITING_POST_DETAIL)}?id=${post.value.id}` }); }
}
function confirmReload() { const generation = writingStateGeneration(); uni.showModal({ title: 'Reload server copy?', content: 'This discards your unsaved local edits.', success: result => { if (result.confirm && active && isWritingStateCurrent(generation)) void editor.reload(); } }); }
</script>
<template>
    <view v-social-controls class="composer-page" :inert="leaveOpen ? true : undefined">
        <view class="composer-bar"><button class="close" aria-label="Close composer" @click="close">Close</button><text>{{ published ? 'Edit post' : 'Create post' }}</text><button class="post-button" :disabled="published ? !editable : !canPublish" @click="submit">{{ busy ? 'Posting…' : published ? 'Save changes' : 'Post' }}</button></view>
        <text v-if="loading" role="status">Loading writing settings…</text>
        <text v-if="error" role="alert" class="error">{{ error }}</text><text v-if="notice" role="status">{{ notice }}</text>
        <button v-if="!loading && blocked" @click="editor.reload()">Retry loading</button>
        <view v-if="limits" class="composer-content">
            <view class="author-settings"><view class="author-row"><text class="avatar" aria-hidden="true">{{ form.is_anonymous ? '?' : identity.charAt(0).toUpperCase() }}</text><view><text class="identity-name">{{ identity }}</text><text class="save-status" role="status">{{ busy ? 'Saving…' : dirty ? 'Unsaved changes' : post ? 'Saved' : 'Not saved yet' }}</text></view></view><view class="settings-chips"><button :disabled="!editable || published" :aria-expanded="identityOpen" @click="identityOpen = !identityOpen">{{ published ? '🔒 ' : '' }}{{ form.is_anonymous ? 'Anonymous' : 'Your name' }}</button><button :disabled="!editable || published" :aria-expanded="activityOpen" @click="activityOpen = !activityOpen">{{ published ? '🔒 ' : '+ ' }}Activity</button></view><text class="fixed-note">Identity and activity links are fixed after posting.</text>
            <AnonymousDisclosure v-if="identityOpen && !published" v-model="form.is_anonymous" :linked="form.activity_ids.length > 0" :disabled="!editable" />
            <ActivityPicker v-if="activityOpen && !published" v-model="form.activity_ids" :anonymous="form.is_anonymous" :disabled="!editable" :max="limits.max_activity_links" @request-named="turnNamed" />
            <view v-if="!activityOpen || published" class="selected-links"><view v-for="id in form.activity_ids" :key="id" class="selected-link"><text>{{ post?.activities.find(a => a.activity_id === id)?.title ?? `Activity ${id}` }}</text><button v-if="!published" :disabled="!editable" :aria-label="`Remove activity ${id}`" @click="form.activity_ids = form.activity_ids.filter(value => value !== id)">×</button></view></view>
            </view>
            <view v-if="!availability?.can_publish && !published" class="availability"><text>You can post again {{ resetAt }}. Keep writing, or save a private draft when you close.</text><button :disabled="busy || loading || blocked" @click="editor.refreshAvailability()">Check availability</button></view>
            <text v-if="post?.hidden_at" class="error">Hidden by an administrator: {{ post.hidden_reason }}. Editing and publishing are unavailable.</text>
            <textarea id="writing-body" v-model="form.body" class="body-area" :disabled="!editable" :maxlength="-1" aria-label="Post text" placeholder="Any thoughts?" :adjust-position="true" :cursor-spacing="24" auto-height />
            <text class="character-count">{{ counts.body }} / {{ limits.body_max_chars }} · At least {{ limits.body_min_chars }} characters to post</text>
            <button v-if="stale" :disabled="busy" @click="confirmReload">Reload server copy</button>
            <button v-if="uncertain" :disabled="busy" @click="editor.recoverPublication()">Check publication of this same post</button>
        </view>
        <button v-if="editor.creationUncertain.value" @click="openMyWriting">Check My Writing</button>
    </view>
    <ComposerLeaveSheet :open="leaveOpen" :published="published" :busy="busy || guard.saving.value" :error="error" @choose="guard.choose" />
</template>
<style scoped lang="scss">@import '../styles/social-writing.scss';.composer-page{max-width:760px;min-height:100dvh;margin:auto;background:white;color:#262626;padding-bottom:calc(24px + env(safe-area-inset-bottom));box-sizing:border-box}.composer-bar{position:sticky;top:0;z-index:10;padding:calc(6px + env(safe-area-inset-top)) 10px 6px;display:flex;align-items:center;justify-content:space-between;gap:8px;background:#fff;border-bottom:1px solid #f0f0f0;font-size:15px;font-weight:600}.composer-bar button{margin:0;font-size:13px;min-height:44px;padding:0 12px;line-height:44px;white-space:nowrap}.close{background:transparent;color:#666}.close::after{border:0}.post-button{background:linear-gradient(135deg,#E63946,#FF8C42);color:white;border-radius:22px}.post-button[disabled]{opacity:.5}.composer-content{padding:14px}.author-row{display:flex;align-items:center;gap:10px}.avatar{width:38px;height:38px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:#f5eded;color:#8b4646}.identity-name{display:block;font-size:14px;font-weight:600}.save-status{display:block;font-size:11px;color:#888;margin-top:2px}.settings-chips{display:flex;gap:7px;margin:8px 0}.settings-chips button{margin:0;background:#f5f5f5;border-radius:22px;font-size:12px;line-height:44px;min-height:44px;padding:0 12px}.fixed-note{font-size:11px;color:#888;display:block}.body-area{box-sizing:border-box;display:block;width:100%;min-height:45dvh;margin-top:16px;border:0;font-size:16px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere;padding:0;background:white}.character-count{display:block;font-size:11px;color:#888;margin-top:12px}.availability{font-size:12px;line-height:1.6;color:#666;background:#fff5ed;padding:10px;border-radius:10px;margin-top:12px}.availability button{font-size:12px;background:white;margin:6px 0 0}.selected-links{display:flex;flex-wrap:wrap;gap:6px}.selected-link{display:flex;align-items:center;font-size:12px;color:#a84736;background:#fff1ee;padding:0 10px;border-radius:20px;min-height:44px;margin-top:8px}.selected-link button{margin:0;background:transparent;padding:0;min-width:44px;font-size:20px}.selected-link button::after{border:0}.error{padding:0 14px}</style>
