<script setup lang="ts">
/**
 * Post composer modal.
 *
 * Opens over any page without navigating away.
 * Wraps usePostEditor and covers all three use cases:
 *   - New post (no props)
 *   - New post pre-linked to an activity (initialActivityId)
 *   - Edit existing draft or published post (initialPostId)
 *
 * Props:
 *   open              — controls visibility; parent binds this
 *   initialPostId     — load an existing post for editing (optional)
 *   initialActivityId — pre-select an activity on new posts (optional)
 *
 * Emits:
 *   close     — user dismissed the modal
 *   published — a new post was successfully published
 *   saved     — an existing post was saved (draft or edit)
 */
import { computed, ref, watch, nextTick, onBeforeUnmount } from 'vue';
import { usePostEditor } from '../composables/use-post-editor';
import { useAuthStore } from '@/app/store/auth.store';
import { formatWritingDate, publicationWaitMilliseconds } from '../utils/time';
import { writingStateGeneration, isWritingStateCurrent, invalidateWritingLists } from '../utils/memory';
import { h5Element } from '../utils/h5';
import { vSocialControls } from '../utils/controls';
import ActivityPicker from './activity-picker.vue';
import ComposerLeaveSheet from './composer-leave-sheet.vue';

const props = defineProps<{
    open: boolean;
    initialPostId?: number;
    initialActivityId?: number;
}>();
const emit = defineEmits<{
    close: [];
    published: [];
    saved: [];
}>();

const editor = usePostEditor();
const { form, availability, limits, counts, dirty, published, editable, busy, loading, error, notice, stale, uncertain, blocked } = editor;
const auth = useAuthStore();

// ─── identity ─────────────────────────────────────────────────────────────────
const identity = computed(() => form.is_anonymous ? 'Anonymous' : (auth.user.value?.name ?? 'You'));
const avatarChar = computed(() => form.is_anonymous ? '?' : (auth.user.value?.name?.charAt(0).toUpperCase() ?? '?'));

// ─── responsive layout ────────────────────────────────────────────────────────
// On mobile the composer is full screen and the editor fills the space above
// the bottom toolbar, so the textarea must scroll internally instead of growing.
const compactLayout = ref(false);
let media: MediaQueryList | undefined;
function onMediaChange(event: MediaQueryListEvent) { compactLayout.value = event.matches; }
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    media = window.matchMedia('(max-width: 640px)');
    compactLayout.value = media.matches;
    media.addEventListener('change', onMediaChange);
}
onBeforeUnmount(() => media?.removeEventListener('change', onMediaChange));

// ─── publication availability timer ───────────────────────────────────────────
let timer: ReturnType<typeof setTimeout> | undefined;
function stopTimer() { if (timer) clearTimeout(timer); timer = undefined; }
function schedule() {
    stopTimer();
    const state = availability.value;
    if (!state || state.can_publish) return;
    const delay = publicationWaitMilliseconds(state.next_post_available_at, state.server_now);
    timer = setTimeout(() => { timer = undefined; void editor.refreshAvailability(); }, Math.min(2147483647, Math.max(1000, delay)));
}
watch(availability, schedule);
onBeforeUnmount(stopTimer);

const resetAt = computed(() => formatWritingDate(availability.value?.next_post_available_at ?? ''));
const canPublish = computed(() => !!availability.value?.can_publish && editable.value && !published.value);
// In edit mode (initialPostId set) the submit button saves changes to a
// published post or saves a draft; in create mode it publishes.
const editMode = computed(() => !!props.initialPostId);
const modalTitle = computed(() => {
    if (!editMode.value) return 'Create post';
    return published.value ? 'Edit post' : 'Edit draft';
});
const submitLabel = computed(() => {
    if (busy.value) return editMode.value ? 'Saving…' : 'Posting…';
    if (editMode.value) return published.value ? 'Save changes' : 'Save draft';
    return 'Post';
});
const canSubmit = computed(() => editMode.value ? (editable.value && dirty.value) : canPublish.value);
// The body paints immediately, so a new post accepts typing while config and
// state are still in flight. Edits wait for the server copy so a late response
// cannot overwrite what the student typed.
const canType = computed(() => editable.value || (loading.value && !editMode.value));

// ─── activity popup ────────────────────────────────────────────────────────────
const activityPopupOpen = ref(false);

// ─── modal lifecycle ───────────────────────────────────────────────────────────
let active = false;

watch(() => props.open, async (isOpen) => {
    if (isOpen) {
        active = true;
        activityPopupOpen.value = false;
        // Load editor state fresh each time the modal opens
        const generation = writingStateGeneration();
        if (!auth.user.value) await auth.hydrateSessionFromServer();
        if (!isWritingStateCurrent(generation)) return;
        if (auth.user.value?.user_type !== 'STUDENT') {
            // Shouldn't happen — the feed only shows the button to students —
            // but guard defensively.
            editor.blocked.value = true;
            editor.error.value = 'Posting is available to student accounts.';
            return;
        }
        await editor.load(props.initialPostId, props.initialPostId ? undefined : props.initialActivityId);
        if (!isWritingStateCurrent(generation)) return;
        schedule();
        // Focus the textarea once the modal is painted
        await nextTick();
        await nextTick();
        const ta = h5Element(textarea.value) ?? h5Element(backdropEl.value)?.querySelector<HTMLElement>('textarea');
        ta?.focus();
    } else {
        active = false;
        stopTimer();
        activityPopupOpen.value = false;
        editor.dispose();
    }
});

// ─── leave / dismiss guard ─────────────────────────────────────────────────────
const leaveSheetOpen = ref(false);

function attemptClose() {
    if (busy.value) return;
    if (dirty.value && !published.value) { leaveSheetOpen.value = true; return; }
    doClose();
}

function doClose() {
    leaveSheetOpen.value = false;
    emit('close');
}

async function handleLeave(choice: 'save' | 'discard' | 'keep') {
    if (choice === 'keep') { leaveSheetOpen.value = false; return; }
    if (choice === 'save' && !published.value) {
        const generation = writingStateGeneration();
        // Typing can start before the initial load settles; let it finish
        // before saving so the draft is not written against empty state.
        await waitForLoad();
        if (!active || !isWritingStateCurrent(generation)) return;
        const saved = await editor.save();
        if (!saved || !isWritingStateCurrent(generation)) return;
    }
    leaveSheetOpen.value = false;
    emit('close');
}

/** Resolve once an in-flight load settles (immediately when nothing is loading). */
function waitForLoad() {
    if (!loading.value) return Promise.resolve();
    return new Promise<void>(resolve => {
        const stop = watch(loading, value => { if (!value) { stop(); resolve(); } });
    });
}

// ─── activity interaction ──────────────────────────────────────────────────────
function turnNamed(activityId: number) {
    const generation = writingStateGeneration();
    uni.showModal({
        title: 'Link with your name?',
        content: 'Activity-linked posts show your name to readers. Switch to your name and link this activity?',
        success: result => {
            if (result.confirm && active && editable.value && isWritingStateCurrent(generation) && limits.value && form.activity_ids.length < limits.value.max_activity_links) {
                form.is_anonymous = false;
                if (!form.activity_ids.includes(activityId)) form.activity_ids = [...form.activity_ids, activityId];
            }
        }
    });
}

// ─── submit ────────────────────────────────────────────────────────────────────
const textarea = ref<unknown>(null);
const backdropEl = ref<unknown>(null);

async function submit() {
    const generation = writingStateGeneration();
    if (editMode.value) {
        // Edit mode: save the draft or save changes to a published post
        const success = await editor.save();
        if (success && active && isWritingStateCurrent(generation)) {
            invalidateWritingLists();
            uni.showToast({ title: 'Saved', icon: 'success' });
            emit('saved');
            emit('close');
        }
    } else {
        // Create mode: publish
        const success = await editor.publish();
        if (success && active && isWritingStateCurrent(generation) && editor.post.value?.status === 'PUBLISHED') {
            invalidateWritingLists();
            uni.showToast({ title: 'Posted!', icon: 'success' });
            emit('published');
            emit('close');
        }
    }
}

function confirmReload() {
    const generation = writingStateGeneration();
    uni.showModal({
        title: 'Reload server copy?',
        content: 'This discards your unsaved local edits.',
        success: result => { if (result.confirm && active && isWritingStateCurrent(generation)) void editor.reload(); }
    });
}
// Close on backdrop click. The content stops propagation, so only taps on the
// backdrop itself reach this handler — uni-h5 hands us a synthetic event whose
// `target` is not a DOM node, so we must not call contains() on it.
function onBackdropClick() {
    attemptClose();
}

// Keyboard: Escape closes
function onKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || leaveSheetOpen.value) return;
    event.preventDefault();
    // The activity picker is a layer on mobile; close it before the composer.
    if (activityPopupOpen.value) { activityPopupOpen.value = false; return; }
    attemptClose();
}
</script>

<template>
    <view v-if="open" v-social-controls ref="backdropEl" class="composer-modal__backdrop" role="dialog" aria-modal="true" :aria-label="modalTitle" @click="onBackdropClick" @keydown="onKeydown">
        <view class="composer-modal__content" :inert="leaveSheetOpen ? true : undefined" @click.stop>
            <!-- ── header bar ── -->
            <view class="composer-modal__bar">
                <button class="cmb-close" aria-label="Close" data-dialog-close @click="attemptClose">✕</button>
                <text class="cmb-title">{{ modalTitle }}</text>
                <button class="cmb-post" :disabled="!canSubmit" @click="submit">
                    {{ submitLabel }}
                </button>
            </view>

            <!-- ── errors ── -->
            <text v-if="error" role="alert" class="cmc-error">{{ error }}</text>
            <text v-if="notice" role="status" class="cmc-notice">{{ notice }}</text>
            <button v-if="!loading && blocked" class="cmc-retry" @click="editor.reload()">Retry</button>

            <view class="composer-modal__body">
                <!-- ── author row ── -->
                <view class="cmc-author">
                    <view class="cmc-avatar" :class="{ 'cmc-avatar--anon': form.is_anonymous }" aria-hidden="true">
                        {{ avatarChar }}
                    </view>
                    <view class="cmc-author-info">
                        <text class="cmc-name">{{ identity }}</text>
                        <text v-if="form.is_anonymous" class="cmc-anon-badge">Anonymous post</text>
                    </view>
                </view>

                <!-- ── textarea ── -->
                <textarea
                    id="composer-body"
                    ref="textarea"
                    v-model="form.body"
                    class="cmc-textarea"
                    :disabled="!canType"
                    :maxlength="-1"
                    aria-label="Post text"
                    placeholder="Share something from campus life…"
                    :adjust-position="true"
                    :cursor-spacing="24"
                    :auto-height="!compactLayout"
                />

                <!-- ── character count — always present so the centered sheet
                     keeps its height while limits load ── -->
                <text v-if="limits" class="cmc-count">
                    {{ counts.body }} / {{ limits.body_max_chars }}
                    <text v-if="typeof counts.body === 'number' && limits.body_min_chars > 0"> · {{ limits.body_min_chars }} min to post</text>
                </text>
                <text v-else class="cmc-count" aria-hidden="true">{{ counts.body }} / —</text>

                <template v-if="limits">
                    <!-- ── activity chips (selected) ── -->
                    <view v-if="form.activity_ids.length" class="cmc-chips">
                        <view v-for="id in form.activity_ids" :key="id" class="cmc-chip">
                            <text>{{ editor.post.value?.activities.find(a => a.activity_id === id)?.title ?? `Activity ${id}` }}</text>
                            <button v-if="!published" :disabled="!editable" :aria-label="`Remove activity ${id}`" class="cmc-chip-remove" @click="form.activity_ids = form.activity_ids.filter(v => v !== id)">×</button>
                        </view>
                    </view>

                    <!-- ── publication availability notice ── -->
                    <view v-if="availability && !availability.can_publish && !published" class="cmc-availability">
                        <text>You can post again {{ resetAt }}.</text>
                        <button :disabled="busy || loading || blocked" class="cmc-avail-refresh" @click="editor.refreshAvailability()">Check now</button>
                    </view>

                    <!-- ── stale / uncertain recovery ── -->
                    <button v-if="stale" :disabled="busy" class="cmc-action-btn" @click="confirmReload">Reload server copy</button>
                    <button v-if="uncertain" :disabled="busy" class="cmc-action-btn" @click="editor.recoverPublication()">Check publication status</button>

                    <!-- ── hidden notice ── -->
                    <text v-if="editor.post.value?.hidden_at" class="cmc-error">Hidden by an administrator: {{ editor.post.value.hidden_reason }}</text>

                    <!-- ── identity locked note (published edits only) ── -->
                    <text v-if="published && editMode" class="cmc-locked-note">Identity and activity links are fixed after publishing.</text>
                </template>

                <!-- ── action toolbar — shown immediately on new posts; hidden when
                     editing a published post (identity locked) ── -->
                <view v-if="!published && !(editMode && loading)" class="cmc-toolbar">
                    <!-- anonymous toggle -->
                    <button
                        :disabled="!editable || form.activity_ids.length > 0"
                        :aria-pressed="form.is_anonymous"
                        :class="['cmc-tool-btn', { 'cmc-tool-btn--active': form.is_anonymous }]"
                        @click="form.is_anonymous = !form.is_anonymous"
                    >
                        <text class="cmc-tool-icon">{{ form.is_anonymous ? '🕵️' : '👤' }}</text>
                        <text class="cmc-tool-label">{{ form.is_anonymous ? 'Anonymous' : 'Post anonymously' }}</text>
                    </button>

                    <!-- activity picker trigger -->
                    <button
                        :disabled="!editable || form.is_anonymous"
                        :aria-expanded="activityPopupOpen"
                        :class="['cmc-tool-btn', { 'cmc-tool-btn--active': form.activity_ids.length > 0 }]"
                        @click="activityPopupOpen = !activityPopupOpen"
                    >
                        <text class="cmc-tool-icon">🎯</text>
                        <text class="cmc-tool-label">{{ form.activity_ids.length ? `${form.activity_ids.length} activity` : 'Mention activity' }}</text>
                    </button>
                </view>

                <!-- ── anonymous disclosure ── -->
                <view v-if="form.is_anonymous && !published" class="cmc-disclosure">
                    <text>Other students won't see who you are. Activity links aren't available on anonymous posts.</text>
                </view>

                <!-- ── activity picker popup ── -->
                <view v-if="limits && activityPopupOpen && !form.is_anonymous && !published" class="cmc-activity-popup">
                    <view class="cap-header">
                        <text class="cap-title">Select an activity</text>
                        <button class="cap-close" aria-label="Close activity picker" @click="activityPopupOpen = false">Done</button>
                    </view>
                    <text class="cap-hint">Link up to {{ Math.min(3, limits.max_activity_links) }} activities. Requires a valid attendance check.</text>
                    <ActivityPicker
                        v-model="form.activity_ids"
                        :anonymous="form.is_anonymous"
                        :disabled="!editable"
                        :max="limits.max_activity_links"
                        @request-named="turnNamed"
                    />
                </view>
            </view>
        </view>

        <!-- ── leave sheet ── -->
        <ComposerLeaveSheet
            :open="leaveSheetOpen"
            :published="published"
            :busy="busy"
            :error="error"
            @choose="handleLeave"
        />
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

/* ── backdrop ───────────────────────────────────────────────────────────── */
.composer-modal__backdrop {
    position: fixed;
    inset: 0;
    z-index: 200;
    background: rgba(0, 0, 0, 0.55);
    display: flex;
    align-items: flex-end;
    justify-content: center;
    /* Allow clicks on the backdrop itself to close */
    cursor: pointer;
}

/* ── content sheet ──────────────────────────────────────────────────────── */
.composer-modal__content {
    cursor: default;
    box-sizing: border-box;
    width: 100%;
    max-width: 640px;
    max-height: 92dvh;
    background: #fff;
    border-radius: 20px 20px 0 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    /* Slide up from bottom */
    animation: slideUp 0.22s cubic-bezier(0.32, 0.72, 0, 1);
    box-shadow: 0 -4px 32px rgba(0, 0, 0, 0.15);
}

@media (min-height: 700px) and (min-width: 641px) {
    .composer-modal__backdrop {
        align-items: center;
    }
    .composer-modal__content {
        border-radius: 20px;
        max-height: 88dvh;
    }
}

/* ── mobile: the composer owns the whole screen ─────────────────────────── */
@media (max-width: 640px) {
    .composer-modal__backdrop {
        align-items: stretch;
    }
    .composer-modal__content {
        width: 100%;
        max-width: none;
        height: 100%;
        max-height: none;
        border-radius: 0;
    }
}

@keyframes slideUp {
    from { transform: translateY(100%); opacity: 0.6; }
    to   { transform: translateY(0);    opacity: 1; }
}

/* ── header bar ─────────────────────────────────────────────────────────── */
.composer-modal__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: calc(10px + var(--app-safe-top, env(safe-area-inset-top, 0px))) 12px 10px;
    border-bottom: 1px solid #f0f0f0;
    background: #fff;
    flex-shrink: 0;
}

.cmb-title {
    font-size: 16px;
    font-weight: 600;
    color: #1a1a1a;
}

.cmb-close {
    margin: 0;
    background: transparent;
    color: #888;
    font-size: 16px;
    min-height: 36px;
    min-width: 36px;
    padding: 0;
    line-height: 36px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
}
.cmb-close::after { border: 0; }
.cmb-close:focus-visible { outline: 2px solid $primary; outline-offset: 2px; }

.cmb-post {
    margin: 0;
    background: $primary-gradient;
    color: #fff;
    font-size: 14px;
    font-weight: 600;
    min-height: 36px;
    padding: 0 18px;
    border-radius: 20px;
    line-height: 36px;
    white-space: nowrap;
}
.cmb-post[disabled] { opacity: 0.45; }
.cmb-post::after { border: 0; }
.cmb-post:focus-visible { outline: 2px solid $primary; outline-offset: 2px; }

/* ── scrollable body ────────────────────────────────────────────────────── */
.composer-modal__body {
    flex: 1;
    overflow-y: auto;
    padding: 16px;
    -webkit-overflow-scrolling: touch;
}

/* ── status / error text ─────────────────────────────────────────────────── */
.cmc-error  { display: block; font-size: 13px; color: #b52d37; padding: 4px 16px; }
.cmc-notice { display: block; font-size: 13px; color: #3c8f3c; padding: 4px 16px; }
.cmc-retry  { margin: 8px 16px; font-size: 13px; }

/* ── author row ─────────────────────────────────────────────────────────── */
.cmc-author {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 12px;
}
.cmc-avatar {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    background: #f5eded;
    color: #8b4646;
    font-size: 18px;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}
.cmc-avatar--anon {
    background: #eef2ff;
    color: #4b56b5;
}
.cmc-name {
    display: block;
    font-size: 15px;
    font-weight: 600;
    color: #1a1a1a;
}
.cmc-anon-badge {
    display: inline-block;
    font-size: 11px;
    color: #4b56b5;
    background: #eef2ff;
    border-radius: 20px;
    padding: 1px 8px;
    margin-top: 3px;
}
.cmc-author-info { display: flex; flex-direction: column; }

/* ── textarea ───────────────────────────────────────────────────────────── */
.cmc-textarea {
    display: block;
    box-sizing: border-box;
    width: 100%;
    min-height: 120px;
    max-height: 42dvh;
    border: 0;
    font-size: 16px;
    line-height: 1.7;
    color: #1a1a1a;
    background: transparent;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    padding: 0;
    resize: none;
}
.cmc-textarea:focus { outline: none; }

/* ── count ──────────────────────────────────────────────────────────────── */
.cmc-count {
    display: block;
    font-size: 11px;
    color: #aaa;
    margin-top: 6px;
    margin-bottom: 10px;
}

/* ── selected activity chips ─────────────────────────────────────────────── */
.cmc-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
    margin-bottom: 10px;
}
.cmc-chip {
    display: flex;
    align-items: center;
    gap: 4px;
    background: #fff1ee;
    color: #a84736;
    border-radius: 20px;
    padding: 0 10px 0 14px;
    font-size: 12px;
    min-height: 32px;
}
.cmc-chip text { line-height: 32px; }
.cmc-chip-remove {
    margin: 0;
    background: transparent;
    color: #a84736;
    font-size: 18px;
    min-height: 32px;
    min-width: 28px;
    padding: 0;
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
}
.cmc-chip-remove::after { border: 0; }

/* ── availability notice ─────────────────────────────────────────────────── */
.cmc-availability {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: #fff5ed;
    border-radius: 10px;
    padding: 10px 12px;
    margin-bottom: 10px;
}
.cmc-availability text { font-size: 12px; color: #666; flex: 1; }
.cmc-avail-refresh { margin: 0; font-size: 12px; background: #fff; min-height: 32px; padding: 0 10px; }
.cmc-avail-refresh::after { border: 0; }

.cmc-action-btn { display: block; margin: 6px 0; font-size: 13px; }

.cmc-locked-note { display: block; font-size: 11px; color: #999; margin-top: 10px; }

/* ── toolbar ─────────────────────────────────────────────────────────────── */
.cmc-toolbar {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    padding-top: 10px;
    border-top: 1px solid #f3f3f3;
    margin-top: 10px;
}
.cmc-tool-btn {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 5px;
    background: #f5f5f5;
    border-radius: 20px;
    padding: 0 12px;
    min-height: 36px;
    font-size: 13px;
    color: #555;
    transition: background 0.15s;
}
.cmc-tool-btn::after { border: 0; }
.cmc-tool-btn--active {
    background: #fff1ee;
    color: #a84736;
}
.cmc-tool-btn[disabled] { opacity: 0.45; }
.cmc-tool-btn:focus-visible { outline: 2px solid $primary; outline-offset: 2px; }

.cmc-tool-icon { font-size: 15px; line-height: 1; }
.cmc-tool-label { font-size: 13px; font-weight: 500; }

/* ── anonymous disclosure ───────────────────────────────────────────────── */
.cmc-disclosure {
    margin-top: 10px;
    padding: 10px 12px;
    background: #eef2ff;
    border-radius: 10px;
    font-size: 12px;
    color: #4b56b5;
    line-height: 1.6;
}
.cmc-disclosure text { display: block; }

/* ── activity picker popup ──────────────────────────────────────────────── */
.cmc-activity-popup {
    margin-top: 12px;
    background: #fafafa;
    border: 1px solid #ebebeb;
    border-radius: 14px;
    overflow: hidden;
    padding-bottom: 8px;
}
.cap-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px 6px;
}
.cap-title {
    font-size: 14px;
    font-weight: 600;
    color: #1a1a1a;
}
.cap-close {
    margin: 0;
    background: transparent;
    color: $primary;
    font-size: 14px;
    font-weight: 600;
    min-height: 32px;
    padding: 0 10px;
    border-radius: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
}
.cap-close::after { border: 0; }
.cap-close:focus-visible { outline: 2px solid $primary; outline-offset: 2px; }
.cap-hint {
    display: block;
    font-size: 11px;
    color: #888;
    padding: 0 14px 8px;
    line-height: 1.5;
}

/* Mobile: the picker becomes a full-height layer over the composer, so the
   activity list scrolls once instead of nested inside the modal body. */
@media (max-width: 640px) {
    .cmc-activity-popup {
        position: fixed;
        inset: 0;
        z-index: 300;
        margin: 0;
        border: 0;
        border-radius: 0;
        background: #fff;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        padding-bottom: env(safe-area-inset-bottom, 0px);
    }
    .cap-header {
        flex-shrink: 0;
        padding: 10px 16px;
        padding-top: calc(10px + var(--app-safe-top, env(safe-area-inset-top, 0px)));
        border-bottom: 1px solid #f0f0f0;
    }
    .cap-title { font-size: 16px; }
    .cap-hint {
        flex-shrink: 0;
        padding: 10px 16px;
        font-size: 12px;
    }
    .cmc-activity-popup :deep(.ap-root) {
        flex: 1;
        min-height: 0;
        display: flex;
        flex-direction: column;
        padding: 0;
    }
    .cmc-activity-popup :deep(.ap-list) {
        flex: 1;
        min-height: 0;
        max-height: none;
        padding: 0 16px;
        gap: 8px;
        overscroll-behavior: contain;
    }
    .cmc-activity-popup :deep(.ap-item) { font-size: 15px; }
    .cmc-activity-popup :deep(.ap-footer) {
        flex-shrink: 0;
        padding: 10px 16px;
        border-top: 1px solid #f3f3f3;
    }
    .cmc-activity-popup :deep(.ap-error),
    .cmc-activity-popup :deep(.ap-loading),
    .cmc-activity-popup :deep(.ap-empty) { padding: 12px 16px; }
}

/* ── mobile layout: the editor fills the space above the bottom toolbar ──── */
@media (max-width: 640px) {
    .composer-modal__body {
        display: flex;
        flex-direction: column;
    }
    /* Auto-height is off on mobile, so the textarea keeps this height and
       scrolls its own text instead of pushing the toolbar down. */
    .cmc-textarea {
        flex: 1;
        min-height: 120px;
        max-height: none;
    }
    /* Notes and chips stay under the editor; count and tool buttons sit last. */
    .cmc-count { order: 1; }
    .cmc-disclosure { order: 2; }
    .cmc-toolbar { order: 3; }
}

/* ── safe area ──────────────────────────────────────────────────────────── */
.composer-modal__content { padding-bottom: env(safe-area-inset-bottom, 0px); }
</style>
