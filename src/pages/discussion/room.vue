<template>
  <view class="room-page">
    <up-loading-page v-if="room.loading.value" :loading="true" loading-text="Loading discussion" />

    <template v-else>
      <view v-if="room.deleted.value" class="state-card">
        <text class="state-title">Group deleted</text>
        <text class="state-copy">The group, its membership and all message history were permanently removed. The activity and its records are unchanged. The invitation link no longer works.</text>
        <view class="ghost-btn" @click="leave"><text>Back to activity</text></view>
      </view>

      <template v-else>
        <view class="room-head">
          <view>
            <text class="room-title">Activity discussion</text>
            <text class="room-activity">Activity #{{ activityId }}</text>
          </view>
          <text class="role-pill" :class="{ 'role-pill--live': room.liveState.value === 'live' }">
            {{ liveLabel }}
          </text>
        </view>

        <view v-if="room.error.value" class="error-banner" role="alert">
          <text>{{ room.error.value }}</text>
        </view>

        <view v-if="room.unavailable.value" class="unavailable-banner">
          <view>
            <text class="unavailable-title">Discussion temporarily unavailable</text>
            <text class="unavailable-copy">The activity is fine. Setup did not finish.</text>
          </view>
          <view v-if="room.isManager.value" class="banner-btn" @click="room.recover"><text>Recover</text></view>
        </view>

        <view v-if="room.isManager.value && room.shareUrl.value" class="share-card">
          <text class="share-title">Announcement link</text>
          <text class="share-url">{{ room.shareUrl.value }}</text>
          <view class="share-btn" @click="copyShare"><text>Copy</text></view>
        </view>

        <view v-if="pinnedMessage" class="pin-strip" @click="scrollToPinned">
          <text class="pin-label">Pinned notice</text>
          <text class="pin-body">{{ pinnedMessage.body }}</text>
          <text class="pin-action">View</text>
        </view>

        <view class="message-list">
          <view v-if="!room.allMessages.value.length" class="empty-state">
            <text class="empty-title">No messages yet</text>
            <text class="empty-copy">Start the conversation.</text>
          </view>
          <discussion-message
            v-for="message in room.allMessages.value"
            :key="message.id"
            :message="message"
            :mine="!message.senderId"
            :parent="message.replyToMessageId ? messagesById.get(message.replyToMessageId) : undefined"
            @reply="replyToId = $event.id"
            @retry="room.retry"
          />
        </view>

        <view v-if="room.isManager.value" class="manager-tools">
          <view class="tool-btn" @click="publishNotice"><text>Publish notice</text></view>
          <view class="tool-btn" @click="togglePin"><text>{{ room.pin.value?.sequence ? 'Unpin' : 'Pin latest notice' }}</text></view>
          <view class="tool-btn tool-btn--danger" @click="confirmOpen = true"><text>Delete group</text></view>
        </view>

        <view class="composer">
          <view v-if="replyTarget" class="reply-target">
            <text>{{ replyTarget.visibility === 'private' ? '🔒 Private reply' : 'Public reply' }}</text>
            <button size="mini" @click="replyToId = null">Cancel reply</button>
          </view>
          <button v-else class="audience-btn" size="mini" :aria-pressed="privateMode" @click="privateMode = !privateMode">Private inquiry</button>
          <text class="audience-copy">{{ messageDraft.visibility === 'private' ? '🔒 Visible only to the student and authorized activity organizers' : 'Visible to joined members' }}</text>
          <text v-if="replyTarget && !messageDraft.valid && draft.trim()" class="audience-copy">Use the reply’s existing audience and enter message text.</text>
          <textarea
            v-model="draft"
            class="composer-input"
            :maxlength="4000"
            placeholder="Write a message…"
            auto-height
          />
          <view class="composer-foot">
            <text class="char-count">{{ draft.length }}/4000</text>
            <view class="send-btn" :class="{ 'send-btn--disabled': !canSend }" @click="send">
              <text>{{ room.sending.value ? 'Sending…' : 'Send' }}</text>
            </view>
          </view>
        </view>
      </template>
    </template>

    <view v-if="confirmOpen" class="modal-mask" @click.self="confirmOpen = false">
      <view class="modal-card">
        <text class="modal-title">Delete group</text>
        <text class="modal-copy">{{ deleteText }}</text>
        <view class="modal-actions">
          <view class="modal-btn" @click="confirmOpen = false"><text>Cancel</text></view>
          <view class="modal-btn modal-btn--danger" @click="confirmDelete"><text>Delete permanently</text></view>
        </view>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { discussionDraft } from '@/app/data/models/discussion.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { DISCUSSION_DELETE_CONFIRMATION } from '@/app/core/constants/discussion.constants';
import DiscussionMessage from '@/modules/discussion/components/discussion-message.vue';
import { useDiscussionRoom } from '@/modules/discussion/composables/use-discussion-room';

const activityId = ref(0);
const manage = ref(false);
const draft = ref('');
const confirmOpen = ref(false);
const deleteText = DISCUSSION_DELETE_CONFIRMATION;
const privateMode = ref(false);
const replyToId = ref<string | null>(null);

const room = useDiscussionRoom({ activityId: () => activityId.value, manage: () => manage.value });

const messagesById = computed(() => new Map(room.messages.value.map(message => [message.id, message])));
const replyTarget = computed(() => replyToId.value ? messagesById.value.get(replyToId.value) : undefined);
const messageDraft = computed(() => discussionDraft(draft.value, privateMode.value, 'text', replyTarget.value));
const canSend = computed(() => messageDraft.value.valid && (!replyToId.value || !!replyTarget.value) && !room.sending.value);
const pinnedMessage = computed(() =>
    room.messages.value.find((message) => message.sequence === room.pin.value?.sequence) ?? null);
const liveLabel = computed(() => ({
    off: 'Offline',
    connecting: 'Connecting…',
    live: 'Live',
    reconnecting: 'Reconnecting…',
}[room.liveState.value]));

onLoad((options) => {
    activityId.value = Number(options?.activityId ?? 0);
    manage.value = options?.manage === '1';
    void room.initialize();
});

onPullDownRefresh(async () => {
    await room.syncNew();
    uni.stopPullDownRefresh();
});

function send(): void {
    if (!canSend.value) return;
    const { body, visibility, replyToMessageId } = messageDraft.value;
    draft.value = '';
    privateMode.value = false;
    replyToId.value = null;
    void room.send(body, 'text', visibility, replyToMessageId);
}

function publishNotice(): void {
    void room.send('Official notice: important update for this activity.', 'notice');
}

function togglePin(): void {
    void room.setPin(room.pin.value?.sequence ? null : room.highestSequence.value || null);
}

async function confirmDelete(): Promise<void> {
    confirmOpen.value = false;
    const { deleteGroup } = await import('@/app/data/api/discussion.api');
    try {
        await deleteGroup(activityId.value, DISCUSSION_DELETE_CONFIRMATION);
        room.deleted.value = true;
    } catch (failure) {
        room.error.value = failure instanceof Error ? failure.message : 'Could not delete the group.';
    }
}

function copyShare(): void {
    uni.setClipboardData({ data: room.shareUrl.value, success: () => uni.showToast({ title: 'Link copied', icon: 'success' }) });
}

function scrollToPinned(): void {
    uni.showToast({ title: 'Pinned notice is highlighted in the list', icon: 'none' });
}

function leave(): void {
    uni.navigateBack({ delta: 1, fail: () => uni.reLaunch({ url: toPageUrl(APP_ROUTES.STUDENT_HOME) }) });
}
</script>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.room-page { min-height: 100vh; background: $background; padding: 24rpx; padding-bottom: 320rpx; box-sizing: border-box; }

.room-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20rpx; }
.room-title { font-size: 34rpx; font-weight: 800; color: $text-primary; display: block; }
.room-activity { font-size: 24rpx; color: $text-secondary; margin-top: 4rpx; display: block; }
.role-pill { font-size: 20rpx; color: $text-hint; background: #eef0f2; padding: 8rpx 16rpx; border-radius: 999rpx; }
.role-pill--live { background: #e8f6ea; color: $success; }

.error-banner { background: #fdecee; color: $primary-dark; border-radius: 14rpx; padding: 16rpx 20rpx; font-size: 24rpx; margin-bottom: 16rpx; }

.unavailable-banner {
  background: #fff7e6; border: 1rpx solid #ffd591; border-radius: 18rpx;
  padding: 20rpx; margin-bottom: 20rpx; display: flex; align-items: center; gap: 16rpx; flex-wrap: wrap;
}
.unavailable-title { font-size: 26rpx; font-weight: 700; color: #ad4e00; display: block; }
.unavailable-copy { font-size: 22rpx; color: #ad4e00; display: block; margin-top: 4rpx; }
.banner-btn { margin-left: auto; background: $warning; border-radius: 999rpx; padding: 12rpx 22rpx; text { color: #fff; font-size: 22rpx; font-weight: 700; } }

.share-card { background: $surface; border-radius: 18rpx; padding: 20rpx; margin-bottom: 20rpx; }
.share-title { font-size: 22rpx; font-weight: 700; color: $text-secondary; display: block; }
.share-url { font-size: 20rpx; color: $text-hint; word-break: break-all; display: block; margin: 10rpx 0; }
.share-btn { background: #f2f3f5; border-radius: 999rpx; padding: 10rpx 24rpx; display: inline-block; text { font-size: 22rpx; color: $primary; } }

.pin-strip { background: #fffaf3; border-left: 8rpx solid $secondary; border-radius: 12rpx; padding: 18rpx 20rpx; margin-bottom: 20rpx; display: flex; align-items: center; gap: 14rpx; }
.pin-label { font-size: 20rpx; color: #c26000; font-weight: 700; flex: none; }
.pin-body { font-size: 24rpx; color: $text-primary; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pin-action { font-size: 22rpx; color: $primary; }

.reply-target { display: flex; gap: 12rpx; align-items: center; }
.reply-target button, .audience-btn { margin: 0; min-height: 38px; }
.audience-btn[aria-pressed="true"] { background: #efebf9; color: #513581; }
.audience-copy { display: block; font-size: 24rpx; margin: 8rpx 0; color: $text-secondary; }
.message-list { background: $surface; border-radius: 24rpx; padding: 16rpx 24rpx; min-height: 320rpx; }
.empty-state { padding: 80rpx 0; text-align: center; }
.empty-title { font-size: 28rpx; color: $text-secondary; display: block; }
.empty-copy { font-size: 22rpx; color: $text-hint; margin-top: 8rpx; display: block; }

.manager-tools { margin-top: 20rpx; background: $surface; border-radius: 20rpx; padding: 20rpx; display: flex; gap: 14rpx; flex-wrap: wrap; }
.tool-btn { background: #f2f3f5; border-radius: 12rpx; padding: 14rpx 18rpx; text { font-size: 22rpx; color: $text-secondary; } }
.tool-btn--danger { background: #fdecee; text { color: $primary-dark; } }

.composer { position: fixed; left: 24rpx; right: 24rpx; bottom: 24rpx; background: $surface; border-radius: 24rpx; padding: 20rpx; box-shadow: 0 -8rpx 30rpx rgba(0,0,0,0.08); box-sizing: border-box; }
.composer-input { width: 100%; min-height: 120rpx; font-size: 28rpx; color: $text-primary; }
.composer-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 12rpx; }
.char-count { font-size: 20rpx; color: $text-hint; }
.send-btn { background: $primary-gradient; border-radius: 999rpx; padding: 16rpx 44rpx; text { color: #fff; font-size: 26rpx; font-weight: 700; } }
.send-btn--disabled { opacity: 0.5; }

.state-card { background: $surface; border-radius: 24rpx; padding: 60rpx 40rpx; text-align: center; }
.state-title { font-size: 36rpx; font-weight: 800; color: $text-primary; display: block; }
.state-copy { font-size: 26rpx; color: $text-secondary; line-height: 1.6; display: block; margin: 20rpx 0 32rpx; }
.ghost-btn { padding: 18rpx 40rpx; border: 2rpx solid $primary; border-radius: 999rpx; display: inline-block; text { color: $primary; font-size: 26rpx; } }

.modal-mask { position: fixed; inset: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; padding: 40rpx; z-index: 99; }
.modal-card { background: $surface; border-radius: 28rpx; padding: 36rpx; width: 100%; }
.modal-title { font-size: 32rpx; font-weight: 800; display: block; margin-bottom: 16rpx; }
.modal-copy { font-size: 26rpx; color: $text-secondary; line-height: 1.6; display: block; }
.modal-actions { display: flex; gap: 16rpx; margin-top: 32rpx; }
.modal-btn { flex: 1; background: #f2f3f5; border-radius: 999rpx; padding: 20rpx 0; text-align: center; text { font-size: 26rpx; color: $text-secondary; } }
.modal-btn--danger { background: $primary; text { color: #fff; font-weight: 700; } }
</style>
