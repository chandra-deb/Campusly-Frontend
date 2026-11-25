<template>
  <view class="room-page">
    <up-loading-page v-if="room.loading.value" :loading="true" loading-text="Loading discussion" />

    <view v-else-if="room.access.value !== 'open'" class="state-card">
      <text class="state-title">{{ room.access.value === 'deleted' ? 'Group deleted' : room.setupUnavailable.value ? 'Discussion temporarily unavailable' : 'Discussion unavailable' }}</text>
      <text class="state-copy">{{ room.error.value || (room.access.value === 'deleted'
        ? 'The invitation link has expired.'
        : 'Use the invitation in the activity announcement to join.') }}</text>
      <button v-if="room.setupUnavailable.value" size="mini" :disabled="room.managing.value" @click="room.manage('recover')">Retry setup</button>
      <button v-else-if="room.access.value !== 'deleted'" size="mini" @click="room.reload">Try again</button>
      <button size="mini" @click="leave">Back</button>
    </view>

    <template v-else>
      <view class="room-head">
        <text class="room-title">Activity discussion</text>
        <text class="role-pill" :class="{ 'role-pill--live': room.liveState.value === 'live' }" role="status">
          {{ liveLabel }}
        </text>
      </view>
      <view v-if="room.error.value" class="error-banner" role="alert">
        <text>{{ room.error.value }}</text>
        <button size="mini" @click="room.reload">Refresh</button>
      </view>
      <view v-if="room.isManager.value" class="manager-tools">
        <button size="mini" @click="copyShare">Copy announcement link</button>
        <button size="mini" @click="noticeOpen = true">Write notice</button>
        <button v-if="pinnedMessage" size="mini" :disabled="room.managing.value" @click="room.manage('pin')">Unpin notice</button>
        <button size="mini" class="tool-btn--danger" @click="confirmOpen = true">Delete group</button>
      </view>
      <view v-if="noticeBanner" class="pin-strip">
        <text class="pin-label">{{ pinnedMessage ? 'Pinned notice' : 'Latest notice' }}</text>
        <text class="pin-body">{{ noticeBanner.body }}</text>
        <button size="mini" @click="scrollToMessage(noticeBanner.id)">View</button>
      </view>
      <view id="discussion-timeline" class="message-list" @scroll="trackScroll">
        <view v-if="!room.allMessages.value.length" class="empty-state">
          <text class="empty-title">No messages yet</text>
        </view>
        <view v-for="message in room.allMessages.value" :id="'msg-' + message.id" :key="message.id"
          :data-sequence="message.delivery ? undefined : message.sequence"
          :class="{ 'receipt-message': message.id === receivedMessageId }">
          <discussion-message
            :message="message"
            :mine="!message.senderId || message.senderId === studentId"
            :parent="message.replyToMessageId ? messagesById.get(message.replyToMessageId) : undefined"
            :can-pin="room.isManager.value && message.kind === 'notice' && !message.delivery && message.sequence !== room.pin.value?.sequence"
            :pin-disabled="room.managing.value"
            @pin="room.manage('pin', message.sequence)"
            @reply="selectReply(message.id)"
            @retry="room.retry"
          />
        </view>
      </view>
      <view class="composer">
        <view v-if="replyTarget" class="reply-target">
          <text>{{ replyTarget.visibility === 'private' ? '🔒 Private reply' : 'Public reply' }}</text>
          <button size="mini" @click="selectReply(null)">Cancel reply</button>
        </view>
        <button v-else class="audience-btn" size="mini" :aria-pressed="privateMode" @click="toggleAudience">Private inquiry</button>
        <text class="audience-copy">{{ messageDraft.visibility === 'private' ? '🔒 Visible only to the student and authorized activity organizers' : 'Visible to joined members' }}</text>
        <text v-if="replyTarget && !messageDraft.valid && draft.trim()" class="audience-copy">Use the reply’s existing audience and enter message text.</text>
        <textarea v-model="draft" class="composer-input" :maxlength="maxBody" placeholder="Write a message…" />
        <view class="composer-foot">
          <text class="char-count">{{ draft.length }}/{{ maxBody }}</text>
          <button class="send-btn" size="mini" :disabled="!canSend" @click="send">{{ room.sending.value ? 'Sending…' : 'Send' }}</button>
        </view>
      </view>
    </template>

    <view v-if="noticeOpen && room.isManager.value" class="modal-mask">
      <view class="modal-card" role="dialog" aria-label="Write notice">
        <text class="modal-title">Write notice</text>
        <text class="modal-copy">This notice will be visible to all joined members.</text>
        <textarea v-model="noticeDraft" class="composer-input" :maxlength="maxBody" placeholder="Write an official notice…" />
        <view class="modal-actions">
          <button size="mini" @click="noticeOpen = false">Cancel</button>
          <button size="mini" :disabled="!notice.valid || room.sending.value" @click="publishNotice">Publish notice</button>
        </view>
      </view>
    </view>

    <view v-if="confirmOpen && room.isManager.value" class="modal-mask">
      <view class="modal-card" role="dialog" aria-label="Delete group">
        <text class="modal-title">Delete group</text>
        <text class="modal-copy">{{ deleteText }}</text>
        <view class="modal-actions">
          <button size="mini" @click="confirmOpen = false">Cancel</button>
          <button size="mini" class="tool-btn--danger" :disabled="room.managing.value" @click="confirmDelete">Delete permanently</button>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, nextTick, onScopeDispose, ref, watch } from 'vue';
import { onLoad, onShow, onHide, onPullDownRefresh } from '@dcloudio/uni-app';
import { studentRecordIdFromToken } from '@/app/core/services/token.service';
import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { DISCUSSION_DELETE_CONFIRMATION, DISCUSSION_MAX_BODY } from '@/app/core/constants/discussion.constants';
import { discussionDraft } from '@/app/data/models/discussion.models';
import DiscussionMessage from '@/modules/discussion/components/discussion-message.vue';
import { useDiscussionRoom } from '@/modules/discussion/composables/use-discussion-room';

const activityId = ref(0);
const manage = ref(false);
const receivedMessageId = ref('');
const draft = ref('');
const noticeDraft = ref('');
const noticeOpen = ref(false);
const confirmOpen = ref(false);
const privateMode = ref(false);
const replyToId = ref<string | null>(null);
const deleteText = DISCUSSION_DELETE_CONFIRMATION;
const maxBody = DISCUSSION_MAX_BODY;
const auth = useAuthStore();

const studentId = computed(() => studentRecordIdFromToken(auth.tokens.value?.accessToken));
const room = useDiscussionRoom(() => activityId.value, () => manage.value, () => studentId.value);
const messagesById = computed(() => new Map(room.messages.value.map(message => [message.id, message])));
const replyTarget = computed(() => replyToId.value ? messagesById.value.get(replyToId.value) : undefined);
const messageDraft = computed(() => discussionDraft(draft.value, privateMode.value, 'text', replyTarget.value));
const notice = computed(() => discussionDraft(noticeDraft.value, false, 'notice'));
const canSend = computed(() => messageDraft.value.valid && (!replyToId.value || !!replyTarget.value) && !room.sending.value);
const pinnedMessage = computed(() =>
    room.messages.value.find(message => message.sequence === room.pin.value?.sequence));
const noticeBanner = computed(() => pinnedMessage.value ?? room.messages.value.findLast(message => message.kind === 'notice'));
const liveLabel = computed(() => ({
    off: 'Refreshing',
    connecting: 'Connecting…',
    live: 'Live',
    reconnecting: 'Reconnecting…',
}[room.liveState.value]));

let visible = false;
let following = true;
let observer: IntersectionObserver | undefined;
const timeline = () => typeof document === 'undefined' ? null : document.getElementById('discussion-timeline');

function trackScroll() {
    const pane = timeline();
    if (pane) following = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 45;
}

function observeTimeline() {
    observer?.disconnect();
    const pane = timeline();
    if (!visible || !pane || typeof IntersectionObserver === 'undefined') return;
    const receiptMessage = receivedMessageId.value && document.getElementById('msg-' + receivedMessageId.value);
    if (receiptMessage && following) {
        following = false;
        receiptMessage.scrollIntoView({ block: 'nearest' });
    } else if (following) {
        pane.scrollTop = pane.scrollHeight;
    }
    observer = new IntersectionObserver(entries => {
        if (!visible || document.hidden) return;
        for (const entry of entries) {
            if (entry.isIntersecting) room.queueRead(Number((entry.target as HTMLElement).dataset.sequence));
        }
    }, { root: pane });
    pane.querySelectorAll('[data-sequence]').forEach(element => observer?.observe(element));
}

function syncVisibility() {
    if (visible && (typeof document === 'undefined' || !document.hidden)) {
        void room.start().then(() => nextTick(observeTimeline));
    } else {
        observer?.disconnect();
        room.stop();
        resetComposer();
    }
}

onLoad(options => {
    activityId.value = Number(options?.activityId ?? 0);
    manage.value = options?.manage === '1';
    const messageId = options?.messageId ?? '';
    if (/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(messageId)) receivedMessageId.value = messageId;
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', syncVisibility);
});
onShow(() => {
    visible = true;
    syncVisibility();
});
onHide(() => {
    visible = false;
    syncVisibility();
});
onScopeDispose(() => {
    observer?.disconnect();
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', syncVisibility);
});

watch([room.messages, room.loading], observeTimeline, { flush: 'post' });
watch(replyTarget, (target, previous) => {
    if (!target && previous && replyToId.value) resetComposer();
});
watch(room.access, access => {
    if (access !== 'open') resetComposer();
});
watch([auth.isAuthenticated, () => auth.user.value?.id], ([authenticated, id], [, previousId]) => {
    if (!authenticated || (previousId && id !== previousId)) {
        room.clear();
        resetComposer();
    }
});

onPullDownRefresh(async () => {
    try { await room.reload(); }
    finally { uni.stopPullDownRefresh(); }
});

function resetComposer() {
    draft.value = '';
    replyToId.value = null;
    privateMode.value = false;
    noticeOpen.value = false;
    noticeDraft.value = '';
    confirmOpen.value = false;
}

function selectReply(id: string | null) {
    if (replyToId.value === id) return;
    if (messageDraft.value.visibility === 'private') draft.value = '';
    replyToId.value = id;
    privateMode.value = false;
}

function toggleAudience() {
    if (privateMode.value && messageDraft.value.visibility === 'private') draft.value = '';
    privateMode.value = !privateMode.value;
}

function send() {
    if (!canSend.value) return;
    const { body, visibility, replyToMessageId } = messageDraft.value;
    following = true;
    void room.send(body, 'text', visibility, replyToMessageId);
    resetComposer();
}

function publishNotice() {
    if (!notice.value.valid || room.sending.value) return;
    following = true;
    void room.send(notice.value.body, 'notice', 'public', null);
    noticeDraft.value = '';
    noticeOpen.value = false;
}

function confirmDelete() {
    confirmOpen.value = false;
    void room.manage('delete');
}

function copyShare() {
    uni.setClipboardData({ data: room.shareLine.value, success: () => uni.showToast({ title: 'Announcement link copied', icon: 'success' }) });
}

function scrollToMessage(id: string) {
    if (typeof document !== 'undefined') {
        document.getElementById('msg-' + id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
}

function leave() {
    uni.navigateBack({ delta: 1, fail: () => uni.reLaunch({ url: toPageUrl(APP_ROUTES.STUDENT_HOME) }) });
}
</script>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.room-page { width: 100%; max-width: 740px; margin: 0 auto; height: calc(100dvh - 44px); display: flex; flex-direction: column; gap: 8px; background: $background; padding: 12px 12px max(10px, env(safe-area-inset-bottom)); box-sizing: border-box; }
.room-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.room-title { font-size: 19px; font-weight: 800; color: $text-primary; }
.role-pill { font-size: 12px; color: $text-secondary; background: #eef0f2; padding: 4px 8px; border-radius: 999px; }
.role-pill--live { background: #e8f6ea; color: $success; }
.error-banner, .pin-strip { display: flex; align-items: center; gap: 8px; padding: 8px; border-radius: 8px; font-size: 13px; }
.error-banner { background: #fdecee; color: $primary-dark; }
.pin-strip { background: #fffaf3; border-left: 4px solid $secondary; }
.pin-label { font-size: 12px; color: #924600; font-weight: 700; flex: none; }
.pin-body { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button { margin: 0; min-height: 36px; }
.manager-tools, .reply-target, .modal-actions, .composer-foot { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.tool-btn--danger { color: $primary-dark; background: #fdecee; }
.message-list { flex: 1; min-height: 0; overflow-y: auto; background: $surface; border-radius: 12px; padding: 8px 12px; overscroll-behavior: contain; }
.receipt-message { outline: 2px solid #b42332; outline-offset: -2px; border-radius: 8px; }
.empty-state, .state-card { padding: 20px; color: $text-secondary; background: $surface; border-radius: 12px; }
.state-title, .state-copy, .modal-copy, .audience-copy { display: block; margin-bottom: 8px; }
.state-title, .modal-title { font-weight: 800; }
.state-card button { margin-right: 6px; }
.composer { background: $surface; border-radius: 12px; padding: 8px; }
.audience-btn[aria-pressed="true"] { background: #efebf9; color: #513581; }
.audience-copy { color: $text-secondary; font-size: 12px; margin: 4px 0; }
.composer-input { width: 100%; height: 58px; box-sizing: border-box; padding: 6px; font-size: 16px; color: $text-primary; background: $background; border-radius: 6px; }
.composer-foot { justify-content: space-between; margin-top: 4px; }
.char-count { font-size: 12px; color: $text-secondary; }
.send-btn { color: #fff; background: $primary; }
.modal-mask { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: grid; place-items: center; padding: 16px; z-index: 99; }
.modal-card { background: $surface; border-radius: 16px; padding: 18px; width: 100%; max-width: 440px; box-sizing: border-box; }
.modal-copy { font-size: 14px; color: $text-secondary; margin: 8px 0; }
.modal-actions { margin-top: 12px; justify-content: flex-end; }
</style>
