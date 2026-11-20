<template>
  <view class="room-page">
    <!-- Mock-only controls to review every state without a backend. -->
    <view class="demo-bar">
      <text class="demo-title">MOCK · Discussion screen</text>
      <view class="demo-options">
        <view class="demo-chip" :class="{ 'demo-chip--active': role === 'student' }" @click="switchView('student')">Student</view>
        <view class="demo-chip" :class="{ 'demo-chip--active': role === 'president' }" @click="switchView('president')">President</view>
      </view>
      <view class="demo-options">
        <view
          v-for="option in scenarios"
          :key="option.value"
          class="demo-chip demo-chip--small"
          :class="{ 'demo-chip--active': scenario === option.value }"
          @click="switchView(role, option.value)"
        >{{ option.label }}</view>
      </view>
    </view>

    <view v-if="scenario === 'non-member'" class="state-card">
      <text class="state-title">Discussion unavailable</text>
      <text class="state-copy">You are not a member of this group. Ask the president for the announcement link to join.</text>
    </view>

    <view v-else-if="deleted" class="state-card">
      <text class="state-title">Group deleted</text>
      <text class="state-copy">The group, its membership and all message history were permanently removed. The activity and its records are unchanged. The link no longer works.</text>
      <view class="ghost-btn" @click="reset"><text>Reset mock</text></view>
    </view>

    <template v-else>
      <view class="room-head">
        <view>
          <text class="room-title">Activity discussion</text>
          <text class="room-activity">{{ activity.title }}</text>
        </view>
        <text class="role-pill">{{ role === 'president' ? 'President view' : 'Member view' }}</text>
      </view>

      <view v-if="scenario === 'unavailable'" class="unavailable-banner">
        <view>
          <text class="unavailable-title">Discussion temporarily unavailable</text>
          <text class="unavailable-copy">The activity is fine. The discussion could not be prepared.</text>
        </view>
        <view class="banner-btn" @click="dismissUnavailable"><text>Retry</text></view>
        <view v-if="role === 'president'" class="banner-btn banner-btn--ghost" @click="dismissUnavailable"><text>Recover</text></view>
      </view>

      <view v-if="pinnedSequence && pinnedMessage" class="pin-strip" @click="scrollToPinned">
        <text class="pin-label">Pinned notice</text>
        <text class="pin-body">{{ pinnedMessage.body }}</text>
        <text class="pin-action">View</text>
      </view>

      <view class="message-list">
        <view v-if="!messages.length" class="empty-state">
          <text class="empty-title">No messages yet</text>
          <text class="empty-copy">Start the conversation.</text>
        </view>
        <discussion-message
          v-for="message in messages"
          :key="message.clientMessageId"
          :message="message"
          @retry="retrySend"
        />
      </view>

      <view class="mock-tools">
        <text class="tools-label">MOCK CONTROLS</text>
        <view class="tool-row">
          <view class="tool-btn" @click="simulateIncoming"><text>Simulate missed message</text></view>
          <view class="tool-btn" :class="{ 'tool-btn--on': polling }" @click="togglePolling">
            <text>{{ polling ? 'Stop polling' : 'Start polling' }}</text>
          </view>
        </view>
        <text class="tools-note">Read cursor: {{ lastSeenSequence }} · Messages are deduplicated by sequence and idempotency key.</text>
      </view>

      <view v-if="role === 'president'" class="manager-tools">
        <view class="tool-btn" @click="publishNotice"><text>Publish official notice</text></view>
        <view class="tool-btn" @click="togglePin"><text>{{ pinnedSequence ? 'Unpin notice' : 'Pin latest notice' }}</text></view>
        <view class="tool-btn tool-btn--danger" @click="confirmOpen = true"><text>Delete group</text></view>
      </view>

      <view class="composer">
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
            <text>{{ sending ? 'Sending…' : 'Send' }}</text>
          </view>
        </view>
      </view>
    </template>

    <!-- Hard-delete confirmation uses the exact approved wording. -->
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
import { onLoad, onUnload } from '@dcloudio/uni-app';
import DiscussionMessage from '@/modules/discussion/components/discussion-message.vue';
import type { MockMessage, MockRole } from '@/modules/discussion/mocks/mock-discussion';
import {
  createIncomingMessage,
  createSeedMessages,
  DELETE_CONFIRMATION,
  MOCK_ACTIVITY,
  MOCK_ME,
  PINNED_SEQUENCE,
} from '@/modules/discussion/mocks/mock-discussion';

const activity = MOCK_ACTIVITY;
const activityId = ref<number>(MOCK_ACTIVITY.id);
const role = ref<MockRole>('student');
const scenario = ref('normal');
const messages = ref<MockMessage[]>([]);
const pinnedSequence = ref<number | null>(PINNED_SEQUENCE);
const draft = ref('');
const sending = ref(false);
const deleted = ref(false);
const confirmOpen = ref(false);
const failNextSend = ref(false);
const polling = ref(false);
const lastSeenSequence = ref(0);
let pollTimer: ReturnType<typeof setInterval> | null = null;
let pendingKey = '';

const scenarios = [
  { value: 'normal', label: 'Normal' },
  { value: 'unavailable', label: '503' },
  { value: 'non-member', label: 'Non-member' },
  { value: 'empty', label: 'Empty' },
];

const deleteText = DELETE_CONFIRMATION;
const canSend = computed(() => draft.value.trim().length > 0 && !sending.value);
const pinnedMessage = computed(() => messages.value.find((m) => m.sequence === pinnedSequence.value) ?? null);

onLoad((options) => {
  activityId.value = Number(options?.activityId ?? MOCK_ACTIVITY.id);
  role.value = options?.role === 'president' ? 'president' : 'student';
  scenario.value = String(options?.scenario ?? 'normal');
  reset();
});

onUnload(() => stopPolling());

function reset() {
  messages.value = scenario.value === 'empty' ? [] : createSeedMessages();
  pinnedSequence.value = scenario.value === 'empty' ? null : PINNED_SEQUENCE;
  lastSeenSequence.value = maxSequence();
  deleted.value = false;
  draft.value = '';
  failNextSend.value = false;
}

function switchView(nextRole: MockRole = role.value, nextScenario = 'normal') {
  stopPolling();
  uni.redirectTo({
    url: `/pages/discussion/room?activityId=${activityId.value}&role=${nextRole}&scenario=${nextScenario}`,
  });
}

function maxSequence(): number {
  return messages.value.reduce((max, m) => Math.max(max, m.sequence), 0);
}

function nextSequence(): number {
  return maxSequence() + 1;
}

function dismissUnavailable() {
  scenario.value = 'normal';
  uni.showToast({ title: 'Mock: recovered / retried', icon: 'none' });
}

function ensureKey(): string {
  if (!pendingKey) pendingKey = crypto.randomUUID();
  return pendingKey;
}

function makeMessage(body: string, kind: 'text' | 'notice', delivery?: 'pending' | 'failed'): MockMessage {
  return {
    id: `local-${nextSequence()}`,
    sequence: nextSequence(),
    senderId: MOCK_ME.studentId,
    authorName: MOCK_ME.name,
    presidentPost: role.value === 'president',
    kind,
    body,
    createdAt: new Date().toISOString(),
    clientMessageId: ensureKey(),
    delivery,
  };
}

function send() {
  if (!canSend.value) return;
  const key = ensureKey();
  const duplicate = messages.value.find((m) => m.clientMessageId === key && !m.delivery);
  if (duplicate) {
    uni.showToast({ title: 'Already sent · returning canonical message', icon: 'none' });
    draft.value = '';
    return;
  }

  const body = draft.value.trim();
  const optimistic = makeMessage(body, 'text', 'pending');
  // Release the key for the next intent; retry explicitly restores this one.
  pendingKey = '';
  messages.value.push(optimistic);
  draft.value = '';
  sending.value = true;

  const shouldFail = failNextSend.value;
  if (shouldFail) failNextSend.value = false;

  setTimeout(() => {
    sending.value = false;
    if (shouldFail) {
      optimistic.delivery = 'failed';
      uni.showToast({ title: 'Mock: send failed, tap the bubble to retry', icon: 'none' });
    } else {
      optimistic.delivery = undefined;
      lastSeenSequence.value = Math.max(lastSeenSequence.value, optimistic.sequence);
    }
  }, 600);
}

function retrySend(message: MockMessage) {
  if (sending.value) return;
  message.delivery = 'pending';
  sending.value = true;
  // A retry replays the SAME client_message_id — that is the whole point.
  pendingKey = message.clientMessageId;
  setTimeout(() => {
    sending.value = false;
    message.delivery = undefined;
    lastSeenSequence.value = Math.max(lastSeenSequence.value, message.sequence);
    uni.showToast({ title: 'Mock: retried with same idempotency key', icon: 'none' });
  }, 600);
}

function publishNotice() {
  const notice = makeMessage('Official notice: the kickoff briefing starts at 9:00 in the main hall.', 'notice');
  messages.value.push(notice);
  pinnedSequence.value = notice.sequence;
  lastSeenSequence.value = Math.max(lastSeenSequence.value, notice.sequence);
}

function togglePin() {
  pinnedSequence.value = pinnedSequence.value ? null : maxSequence();
}

function simulateIncoming() {
  const incoming = createIncomingMessage(nextSequence());
  if (messages.value.some((m) => m.sequence === incoming.sequence || m.clientMessageId === incoming.clientMessageId)) return;
  messages.value.push(incoming);
  uni.showToast({ title: 'Mock: 1 new message received', icon: 'none' });
}

function togglePolling() {
  if (polling.value) return stopPolling();
  polling.value = true;
  pollTimer = setInterval(() => {
    // Mock catch-up: one new message per tick, never duplicating an existing one.
    simulateIncoming();
  }, 5000);
}

function stopPolling() {
  if (pollTimer !== null) clearInterval(pollTimer);
  pollTimer = null;
  polling.value = false;
}

function scrollToPinned() {
  uni.showToast({ title: 'Mock: scrolling to pinned notice', icon: 'none' });
}

function confirmDelete() {
  confirmOpen.value = false;
  deleted.value = true;
  stopPolling();
}
</script>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.room-page {
  min-height: 100vh;
  background: $background;
  padding: 24rpx;
  padding-bottom: 320rpx;
  box-sizing: border-box;
}

.demo-bar {
  background: rgba(24, 24, 24, 0.86);
  border-radius: 20rpx;
  padding: 18rpx;
  margin-bottom: 24rpx;
}

.demo-title {
  color: #ffd700;
  font-size: 20rpx;
  font-weight: 700;
}

.demo-options {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 12rpx;
}

.demo-chip {
  padding: 10rpx 20rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
  font-size: 22rpx;

  &--small { padding: 8rpx 14rpx; font-size: 20rpx; }
  &--active { background: $primary; }
}

.room-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20rpx;
}

.room-title { font-size: 34rpx; font-weight: 800; color: $text-primary; display: block; }
.room-activity { font-size: 24rpx; color: $text-secondary; margin-top: 4rpx; display: block; }

.role-pill {
  font-size: 20rpx;
  color: $primary-dark;
  background: #fdecee;
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
}

.unavailable-banner {
  background: #fff7e6;
  border: 1rpx solid #ffd591;
  border-radius: 18rpx;
  padding: 20rpx;
  margin-bottom: 20rpx;
  display: flex;
  align-items: center;
  gap: 16rpx;
  flex-wrap: wrap;
}

.unavailable-title { font-size: 26rpx; font-weight: 700; color: #ad4e00; display: block; }
.unavailable-copy { font-size: 22rpx; color: #ad4e00; display: block; margin-top: 4rpx; }
.banner-btn {
  margin-left: auto;
  background: $warning;
  padding: 12rpx 22rpx;
  border-radius: 999rpx;
  text { color: #fff; font-size: 22rpx; font-weight: 700; }
  &--ghost { background: #fff; border: 1rpx solid $warning; text { color: #ad4e00; } }
}

.pin-strip {
  background: #fffaf3;
  border-left: 8rpx solid $secondary;
  border-radius: 12rpx;
  padding: 18rpx 20rpx;
  margin-bottom: 20rpx;
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.pin-label { font-size: 20rpx; color: #c26000; font-weight: 700; flex: none; }
.pin-body {
  font-size: 24rpx;
  color: $text-primary;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pin-action { font-size: 22rpx; color: $primary; }

.message-list {
  background: $surface;
  border-radius: 24rpx;
  padding: 16rpx 24rpx;
  min-height: 320rpx;
}

.empty-state { padding: 80rpx 0; text-align: center; }
.empty-title { font-size: 28rpx; color: $text-secondary; display: block; }
.empty-copy { font-size: 22rpx; color: $text-hint; margin-top: 8rpx; display: block; }

.mock-tools, .manager-tools {
  margin-top: 20rpx;
  background: $surface;
  border-radius: 20rpx;
  padding: 20rpx;
}

.tools-label { font-size: 18rpx; color: $text-hint; font-weight: 700; letter-spacing: 1rpx; }
.tool-row { display: flex; gap: 14rpx; margin-top: 14rpx; flex-wrap: wrap; }
.tools-note { font-size: 20rpx; color: $text-hint; display: block; margin-top: 14rpx; }

.tool-btn {
  background: #f2f3f5;
  border-radius: 12rpx;
  padding: 14rpx 18rpx;
  text { font-size: 22rpx; color: $text-secondary; }
  &--on { background: #e8f6ea; text { color: $success; } }
  &--danger { background: #fdecee; text { color: $primary-dark; } }
}

.manager-tools { display: flex; gap: 14rpx; flex-wrap: wrap; }

.composer {
  position: fixed;
  left: 24rpx;
  right: 24rpx;
  bottom: 24rpx;
  background: $surface;
  border-radius: 24rpx;
  padding: 20rpx;
  box-shadow: 0 -8rpx 30rpx rgba(0, 0, 0, 0.08);
  box-sizing: border-box;
}

.composer-input {
  width: 100%;
  min-height: 120rpx;
  font-size: 28rpx;
  color: $text-primary;
}

.composer-foot { display: flex; align-items: center; justify-content: space-between; margin-top: 12rpx; }
.char-count { font-size: 20rpx; color: $text-hint; }

.send-btn {
  background: $primary-gradient;
  border-radius: 999rpx;
  padding: 16rpx 44rpx;
  text { color: #fff; font-size: 26rpx; font-weight: 700; }
  &--disabled { opacity: 0.5; }
}

.state-card {
  background: $surface;
  border-radius: 24rpx;
  padding: 60rpx 40rpx;
  text-align: center;
}
.state-title { font-size: 36rpx; font-weight: 800; color: $text-primary; display: block; }
.state-copy { font-size: 26rpx; color: $text-secondary; line-height: 1.6; display: block; margin: 20rpx 0 32rpx; }

.ghost-btn {
  padding: 18rpx 40rpx;
  border: 2rpx solid $primary;
  border-radius: 999rpx;
  display: inline-block;
  text { color: $primary; font-size: 26rpx; }
}

.modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40rpx;
  z-index: 99;
}
.modal-card {
  background: $surface;
  border-radius: 28rpx;
  padding: 36rpx;
  width: 100%;
}
.modal-title { font-size: 32rpx; font-weight: 800; display: block; margin-bottom: 16rpx; }
.modal-copy { font-size: 26rpx; color: $text-secondary; line-height: 1.6; display: block; }
.modal-actions { display: flex; gap: 16rpx; margin-top: 32rpx; }
.modal-btn {
  flex: 1;
  background: #f2f3f5;
  border-radius: 999rpx;
  padding: 20rpx 0;
  text-align: center;
  text { font-size: 26rpx; color: $text-secondary; }
  &--danger { background: $primary; text { color: #fff; font-weight: 700; } }
}
</style>
