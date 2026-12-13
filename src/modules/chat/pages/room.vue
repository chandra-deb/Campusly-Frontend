<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import type {
  ChatMessage,
  ChatRoom,
  LeaderNotification,
} from '../models/chat.types';
import { getChatRepository } from '../data/chat.repository';
import { useChatSession } from '../data/chat.session';
import { CHAT_DATA_SOURCE, CHAT_HINTS_DISMISSED_KEY } from '../data/chat.config';
import { dayKey, formatDayLabel, formatPauseUntil } from '../utils/chat-time';
import ChatAvatar from '../components/chat-avatar.vue';
import MessageBubble from '../components/message-bubble.vue';
import AssistantReply from '../components/assistant-reply.vue';
import Composer from '../components/composer.vue';
import ChatActionSheet from '../components/chat-action-sheet.vue';

interface RoomItem {
  message: ChatMessage;
  replyTo: ChatMessage | null;
  senderRole: 'leader' | 'member' | null;
}

interface DaySection {
  key: string;
  label: string;
  items: RoomItem[];
}

const repo = getChatRepository();
const session = useChatSession();
const isMock = CHAT_DATA_SOURCE === 'mock';

const conversationId = ref('');
const room = ref<ChatRoom | null>(null);
const messages = ref<ChatMessage[]>([]);
const loading = ref(true);
const errorMessage = ref('');
const draft = ref('');
const sending = ref(false);
const replyTo = ref<ChatMessage | null>(null);
const actionMessage = ref<ChatMessage | null>(null);
const showActions = ref(false);
const draftState = ref<'idle' | 'drafting' | 'ready'>('idle');
const assistantTyping = ref(false);
const scrollTarget = ref('');
const highlightId = ref('');
const scrolledUp = ref(false);
const pendingNew = ref(0);
const notifications = ref<LeaderNotification[]>([]);
const hintsVisible = ref(readHintsVisible());

let unsubscribe: (() => void) | null = null;
let highlightTimer: ReturnType<typeof setTimeout> | null = null;
let pressedMessage: ChatMessage | null = null;
let pressStartedAt = 0;
let pressOpenTimer: ReturnType<typeof setTimeout> | null = null;
let lastTouchAt = 0;
let lastScrollTop = 0;
let highlightQuery = '';
let loadGeneration = 0;

const viewer = computed(() => room.value?.viewer ?? session.viewer.value);
const conversation = computed(() => room.value?.conversation ?? null);
const group = computed(() => room.value?.group ?? null);
const isDirect = computed(() => conversation.value?.kind === 'direct');
const isLeader = computed(() => conversation.value?.isLeader === true);
const canDraftReply = computed(() => isDirect.value && isLeader.value);
const members = computed(() => group.value?.members ?? []);
const assistantPaused = computed(() => conversation.value?.assistantPaused === true);
const assistantEnabled = computed(() => conversation.value?.assistantEnabled === true);
const pausedLabel = computed(() => formatPauseUntil(group.value?.assistant.pausedUntil ?? null));
const roomNotifications = computed(() =>
  notifications.value.filter((item) => item.conversationId === conversationId.value),
);
const latestNotification = computed(() => roomNotifications.value[0] ?? null);
const showJump = computed(() => scrolledUp.value || pendingNew.value > 0);

const headerTitle = computed(() => {
  if (conversation.value) return conversation.value.title;
  return loading.value ? 'Opening chat' : 'Messages';
});

const headerSubtitle = computed(() => {
  if (!conversation.value) return '';
  if (isDirect.value) return isLeader.value ? 'Direct message · Leader tools' : 'Direct message';
  const memberLabel = `${conversation.value.memberCount} ${
    conversation.value.memberCount === 1 ? 'member' : 'members'
  }`;
  if (!assistantEnabled.value) return `${memberLabel} · Assistant off`;
  if (assistantPaused.value) {
    return `${memberLabel} · Paused${
      pausedLabel.value ? ` until ${pausedLabel.value}` : ''
    }`;
  }
  return `${memberLabel} · Assistant on`;
});

const assistantNotice = computed(() => {
  if (!group.value) return '';
  if (!assistantEnabled.value) {
    return 'The assistant is off in this group.';
  }
  if (assistantPaused.value) {
    return pausedLabel.value
      ? `Assistant paused until ${pausedLabel.value}. Questions will wait.`
      : 'Assistant is paused. Questions will wait.';
  }
  if (!group.value.activityIds.length) {
    return 'An assistant is on here, but no activities are linked yet.';
  }
  return 'An assistant answers questions about activities here.';
});

const assistantStateLabel = computed(() => {
  if (!assistantEnabled.value) return 'Off';
  if (assistantPaused.value) return 'Paused';
  return 'On';
});

const messageActions = computed(() => {
  const message = actionMessage.value;
  if (!message) return [];
  const actions: Array<{
    key: string;
    label: string;
    description?: string;
    icon?: string;
    danger?: boolean;
  }> = [
    {
      key: 'reply',
      label: 'Reply',
      description: 'Quote this message in your next message.',
      icon: 'chat',
    },
    {
      key: 'copy',
      label: 'Copy text',
      description: 'Copy the message to the clipboard.',
      icon: 'file-text',
    },
  ];
  if (
    canDraftReply.value &&
    message.senderKind === 'human' &&
    message.senderId !== viewer.value.id
  ) {
    actions.push({
      key: 'draft',
      label: 'Draft reply',
      description: 'The assistant writes a reply; you edit and send it as yourself.',
      icon: 'edit-pen',
    });
  }
  return actions;
});

const actionTitle = computed(() =>
  actionMessage.value?.senderKind === 'agent'
    ? 'Assistant message'
    : actionMessage.value?.senderName ?? '',
);

const actionSubtitle = computed(() => actionMessage.value?.text ?? '');

const replyMap = computed(() => {
  const map = new Map<string, ChatMessage>();
  for (const message of messages.value) map.set(message.id, message);
  return map;
});

const sections = computed<DaySection[]>(() => {
  const roleMap = new Map(members.value.map((member) => [member.id, member.role]));
  const result: DaySection[] = [];
  for (const message of messages.value) {
    const key = dayKey(message.createdAt);
    let section = result[result.length - 1];
    if (!section || section.key !== key) {
      section = {
        key,
        label: formatDayLabel(message.createdAt),
        items: [],
      };
      result.push(section);
    }
    section.items.push({
      message,
      replyTo: message.replyToId ? replyMap.value.get(message.replyToId) ?? null : null,
      senderRole: roleMap.get(message.senderId) ?? null,
    });
  }
  return result;
});

const demoHints = computed(() => {
  if (!isMock || session.role.value !== 'student' || isDirect.value) return [];
  const byGroup: Record<string, string[]> = {
    'g-code-sprint': [
      'Do we need a laptop?',
      'When do we get certificates?',
      'Can we submit in Java?',
      'Is the deadline Thursday or Friday?',
      'When does Debate Cup registration close?',
      'What is Rahim’s registration status?',
    ],
    'g-cess': [
      'What’s the venue?',
      'When do we get certificates?',
      'Is there a dress code for the finals?',
    ],
  };
  return byGroup[conversationId.value] ?? [];
});

function readHintsVisible(): boolean {
  if (typeof uni === 'undefined') return true;
  try {
    return uni.getStorageSync(CHAT_HINTS_DISMISSED_KEY) !== '1';
  } catch {
    return true;
  }
}

function dismissHints() {
  hintsVisible.value = false;
  if (typeof uni !== 'undefined') {
    try {
      uni.setStorageSync(CHAT_HINTS_DISMISSED_KEY, '1');
    } catch {
      // Hints are cosmetic; storage failure should not block chat.
    }
  }
}

function upsert(message: ChatMessage) {
  if (!messages.value.some((item) => item.id === message.id)) {
    messages.value.push(message);
  }
  messages.value.sort((a, b) => {
    const delta = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return delta !== 0 ? delta : a.id.localeCompare(b.id);
  });
}

function scrollToId(id: string, highlight = false) {
  if (!id) return;
  scrollTarget.value = '';
  void nextTick(() => {
    scrollTarget.value = id;
    if (highlight) {
      highlightId.value = id.replace(/^msg-/, '');
      if (highlightTimer) clearTimeout(highlightTimer);
      highlightTimer = setTimeout(() => {
        highlightId.value = '';
        highlightTimer = null;
      }, 3200);
    }
  });
}

function scrollToLatest() {
  const last = messages.value[messages.value.length - 1];
  scrolledUp.value = false;
  pendingNew.value = 0;
  if (last) scrollToId(`msg-${last.id}`);
}

function jumpToMessage(id: string) {
  if (!id) return;
  if (!messages.value.some((message) => message.id === id)) {
    uni.showToast({ title: 'That message is not in this chat', icon: 'none' });
    return;
  }
  scrolledUp.value = false;
  pendingNew.value = 0;
  scrollToId(`msg-${id}`, true);
}

function onScroll(event: unknown) {
  const detail = (event as { detail?: { scrollTop?: number } }).detail;
  const top = detail?.scrollTop ?? 0;
  if (top < lastScrollTop - 8) {
    scrolledUp.value = true;
  }
  lastScrollTop = top;
}

function onBottom() {
  scrolledUp.value = false;
  pendingNew.value = 0;
}

async function load(silent = false) {
  if (!conversationId.value) return;
  const generation = ++loadGeneration;
  if (!silent) loading.value = true;
  errorMessage.value = '';
  try {
    const data = await repo.getRoom(conversationId.value);
    if (generation !== loadGeneration) return;
    room.value = data;
    messages.value = [...data.messages];
    assistantTyping.value = data.assistantTyping;
    try {
      await repo.markRead(conversationId.value);
    } catch {
      // Read markers are a nicety; never block the conversation.
    }
    notifications.value = await repo.listLeaderNotifications();
    if (!silent) {
      if (highlightQuery) {
        const target = highlightQuery;
        highlightQuery = '';
        void nextTick(() => {
          setTimeout(() => jumpToMessage(target), 120);
        });
      } else {
        scrollToLatest();
      }
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Could not open this conversation.';
    if (room.value) {
      uni.showToast({ title: message, icon: 'none' });
    } else {
      errorMessage.value = message;
    }
  } finally {
    if (generation === loadGeneration) loading.value = false;
  }
}

async function dispatchMessage(text: string, replyToId?: string) {
  const trimmed = text.trim();
  if (!trimmed || sending.value) return;
  sending.value = true;
  errorMessage.value = '';
  try {
    const message = await repo.sendMessage({
      conversationId: conversationId.value,
      text: trimmed,
      replyToId,
    });
    upsert(message);
    draft.value = '';
    replyTo.value = null;
    draftState.value = 'idle';
    await nextTick();
    scrollToLatest();
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : 'Message was not sent',
      icon: 'none',
    });
  } finally {
    sending.value = false;
  }
}

function send() {
  void dispatchMessage(draft.value, replyTo.value?.id);
}

function useHint(question: string) {
  draft.value = question;
  replyTo.value = null;
  draftState.value = 'idle';
  void nextTick(() => scrollToLatest());
}

function onVoiceTranscript(value: string) {
  draft.value = value;
  draftState.value = 'idle';
}

function onSuggestion(message: string) {
  void dispatchMessage(message, replyTo.value?.id);
}

function handleLongPress(message: ChatMessage) {
  actionMessage.value = message;
  showActions.value = true;
}

/**
 * H5's native `longpress` event is dispatched on the deepest text node and does
 * not bubble to the bubble wrapper. Resolve the gesture on release instead, so
 * the sheet never appears under the finger that is still holding the message.
 */
function startMessagePress(message: ChatMessage) {
  endMessagePress();
  pressedMessage = message;
  pressStartedAt = Date.now();
}

function startTouchPress(message: ChatMessage) {
  lastTouchAt = Date.now();
  startMessagePress(message);
}

function endTouchPress() {
  lastTouchAt = Date.now();
  endMessagePress();
}

function startMousePress(message: ChatMessage) {
  // Touchend is followed by synthesized mouse events; the touch gesture already
  // handled the press, so ignore the duplicates.
  if (Date.now() - lastTouchAt < 800) return;
  startMessagePress(message);
}

function endMousePress() {
  if (Date.now() - lastTouchAt < 800) return;
  endMessagePress();
}

function endMessagePress() {
  const message = pressedMessage;
  const heldFor = Date.now() - pressStartedAt;
  pressedMessage = null;
  pressStartedAt = 0;
  if (pressOpenTimer) {
    clearTimeout(pressOpenTimer);
    pressOpenTimer = null;
  }
  if (!message || heldFor < 460) return;
  pressOpenTimer = setTimeout(() => {
    pressOpenTimer = null;
    handleLongPress(message);
  }, 50);
}

async function createDraftReply(message: ChatMessage) {
  draftState.value = 'drafting';
  replyTo.value = message;
  try {
    const text = await repo.draftReply(conversationId.value, message.id);
    await new Promise((resolve) => setTimeout(resolve, 900));
    draft.value = text;
    draftState.value = 'ready';
    void nextTick(() => scrollToLatest());
  } catch (error) {
    draftState.value = 'idle';
    replyTo.value = null;
    uni.showToast({
      title: error instanceof Error ? error.message : 'Could not draft a reply',
      icon: 'none',
    });
  }
}

function selectAction(key: string) {
  const message = actionMessage.value;
  showActions.value = false;
  if (!message) return;
  if (key === 'reply') {
    replyTo.value = message;
    draftState.value = 'idle';
    return;
  }
  if (key === 'copy') {
    uni.setClipboardData({
      data: message.text,
      success: () => uni.showToast({ title: 'Copied', icon: 'none' }),
    });
    return;
  }
  if (key === 'draft') {
    void createDraftReply(message);
  }
}

function openInfo() {
  if (!conversation.value || isDirect.value) return;
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_GROUP_INFO)}?conversationId=${encodeURIComponent(
      conversation.value.id,
    )}`,
  });
}

function openLeaderPanel() {
  if (!conversation.value) return;
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_GROUP_INFO)}?conversationId=${encodeURIComponent(
      conversation.value.id,
    )}&panel=leader`,
  });
}

function openNotification(notification: LeaderNotification) {
  jumpToMessage(notification.questionMessageId);
}

function goBack() {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: toPageUrl(APP_ROUTES.CHAT_INBOX) }),
  });
}

function subscribe() {
  unsubscribe = repo.subscribe((event) => {
    if (event.type === 'notification') return;
    if (event.conversationId !== conversationId.value) return;
    if (event.type === 'typing') {
      assistantTyping.value = event.typing;
      if (event.typing && !scrolledUp.value) {
        scrollToId('typing-anchor');
      }
      return;
    }
    if (event.type === 'message') {
      upsert(event.message);
      if (event.message.senderId !== viewer.value.id) {
        if (scrolledUp.value) {
          pendingNew.value += 1;
        } else {
          void nextTick(() => scrollToId(`msg-${event.message.id}`));
        }
      }
    }
  });
}

onLoad((query) => {
  conversationId.value = String(query?.conversationId ?? '');
  highlightQuery = query?.highlight ? String(query.highlight) : '';
  if (!conversationId.value) {
    errorMessage.value = 'Missing conversation id.';
    loading.value = false;
    return;
  }
  subscribe();
  void load();
});

onShow(() => {
  if (room.value) {
    void load(true);
  }
});

onUnload(() => {
  loadGeneration += 1;
  unsubscribe?.();
  unsubscribe = null;
  if (highlightTimer) clearTimeout(highlightTimer);
  if (pressOpenTimer) clearTimeout(pressOpenTimer);
});
</script>

<template>
  <view class="room-page">
    <view class="room-header">
      <view class="back-btn" @click="goBack">
        <up-icon name="arrow-left" color="#18181b" size="20" />
      </view>
      <view class="room-identity" @click="openInfo">
        <ChatAvatar
          v-if="conversation"
          :name="conversation.title"
          :seed="conversation.id"
          :size="72"
          :group="!isDirect"
        />
        <view v-else class="identity-placeholder" />
        <view class="identity-copy">
          <view class="identity-title-row">
            <text class="room-title">{{ headerTitle }}</text>
          </view>
          <text class="room-subtitle">{{ headerSubtitle }}</text>
        </view>
      </view>
      <view v-if="!isDirect && conversation" class="more-btn" @click="openInfo">
        <up-icon name="more-dot-fill" color="#3f3f46" size="20" />
      </view>
      <view v-else class="header-spacer" />
    </view>

    <view
      v-if="group"
      :class="['assistant-notice', { 'assistant-notice--paused': assistantPaused || !assistantEnabled }]"
      @click="openInfo"
    >
      <view class="notice-spark">✦</view>
      <text class="notice-text">{{ assistantNotice }}</text>
      <text :class="['notice-state', { 'notice-state--off': !assistantEnabled || assistantPaused }]">
        {{ assistantStateLabel }}
      </text>
    </view>

    <view
      v-if="isLeader && latestNotification"
      class="leader-alert"
      @click="openNotification(latestNotification)"
    >
      <view class="leader-alert-mark">!</view>
      <view class="leader-alert-copy">
        <view class="leader-alert-top">
          <text class="leader-alert-kicker">Needs your answer</text>
          <text v-if="roomNotifications.length > 1" class="leader-alert-count">
            +{{ roomNotifications.length - 1 }}
          </text>
        </view>
        <text class="leader-alert-question">{{ latestNotification.text }}</text>
      </view>
      <view class="leader-alert-action" @click.stop="openLeaderPanel">
        <text>Panel</text>
        <up-icon name="arrow-right" size="12" color="#92400e" />
      </view>
    </view>

    <scroll-view
      v-if="!loading && !errorMessage"
      class="message-scroll"
      scroll-y
      :scroll-into-view="scrollTarget"
      :scroll-with-animation="true"
      :show-scrollbar="false"
      @scroll="onScroll"
      @scrolltolower="onBottom"
    >
      <view class="message-inner">
        <view v-if="canDraftReply" class="draft-hint">
          <view class="draft-hint-icon">
            <up-icon name="edit-pen" size="16" color="#6d5bd0" />
          </view>
          <text class="draft-hint-text">
            Long-press a message to draft a reply with the assistant. You edit it before sending.
          </text>
        </view>

        <view v-if="!sections.length" class="empty-room">
          <view class="empty-room-art">
            <ChatAvatar name="Assistant" :size="86" agent />
          </view>
          <text class="empty-room-title">No messages yet</text>
          <text class="empty-room-text">
            Say hello, or ask the assistant about this group’s activities.
          </text>
        </view>

        <view v-for="section in sections" :key="section.key" class="day-section">
          <view class="day-separator">
            <view class="day-line" />
            <text class="day-label">{{ section.label }}</text>
            <view class="day-line" />
          </view>

          <view
            v-for="item in section.items"
            :id="`msg-${item.message.id}`"
            :key="item.message.id"
            class="message-anchor"
            @touchstart="startTouchPress(item.message)"
            @touchend="endTouchPress"
            @touchcancel="endTouchPress"
            @touchmove="endTouchPress"
            @mousedown="startMousePress(item.message)"
            @mouseup="endMousePress"
            @mouseleave="endMousePress"
          >
            <AssistantReply
              v-if="item.message.senderKind === 'agent'"
              :message="item.message"
              :reply-to="item.replyTo"
              :highlight="highlightId === item.message.id"
              @jump="jumpToMessage"
              @suggestion="onSuggestion"
            />
            <MessageBubble
              v-else
              :message="item.message"
              :mine="item.message.senderId === viewer.id"
              :reply-to="item.replyTo"
              :highlight="highlightId === item.message.id"
              :show-sender="!isDirect"
              :sender-role="item.senderRole"
              @jump="jumpToMessage"
            />
          </view>
        </view>

        <view v-if="assistantTyping" id="typing-anchor" class="typing-row">
          <ChatAvatar name="Assistant" :size="58" agent />
          <view class="typing-bubble">
            <view class="typing-dots">
              <view class="typing-dot" />
              <view class="typing-dot" />
              <view class="typing-dot" />
            </view>
            <text class="typing-text">Assistant is answering…</text>
          </view>
        </view>

        <view class="scroll-spacer" />
      </view>
    </scroll-view>

    <view v-else-if="errorMessage" class="room-state">
      <view class="room-state-icon">!</view>
      <text class="room-state-title">Could not open this chat</text>
      <text class="room-state-text">{{ errorMessage }}</text>
      <button class="room-state-btn" @click="load()">Try again</button>
      <button class="room-state-ghost" @click="goBack">Back to messages</button>
    </view>

    <view v-else class="room-skeleton">
      <view v-for="index in 5" :key="index" :class="['skeleton-message', { 'skeleton-message--mine': index % 3 === 0 }]">
        <view class="skeleton-bubble">
          <view class="skeleton-line skeleton-line--short" />
          <view class="skeleton-line" />
        </view>
      </view>
    </view>

    <view
      v-if="showJump"
      :class="[
        'jump-latest',
        { 'jump-latest--with-dock': hintsVisible && demoHints.length },
      ]"
      @click="scrollToLatest"
    >
      <up-icon name="arrow-down" size="15" color="#ffffff" />
      <text>{{ pendingNew ? `${pendingNew} new` : 'Latest' }}</text>
    </view>

    <view v-if="room && hintsVisible && demoHints.length" class="try-dock">
      <view class="try-dock-head">
        <view class="try-dock-title-row">
          <text class="try-dock-spark">✦</text>
          <text class="try-dock-title">Try a question</text>
          <text class="try-dock-hint">tap, then send</text>
        </view>
        <view class="try-dock-close" @click="dismissHints">
          <up-icon name="close" size="13" color="#8b7cf6" />
        </view>
      </view>
      <scroll-view scroll-x class="try-dock-scroll" :show-scrollbar="false">
        <view class="try-dock-row">
          <view
            v-for="hint in demoHints"
            :key="hint"
            class="try-dock-chip"
            @click="useHint(hint)"
          >
            <text>{{ hint }}</text>
          </view>
        </view>
      </scroll-view>
    </view>

    <Composer
      v-if="room && !errorMessage"
      v-model="draft"
      :placeholder="isDirect ? 'Message this person…' : 'Message the group…'"
      :sending="sending"
      :reply-to="replyTo"
      :draft-state="draftState"
      :members="members"
      :assistant-enabled="assistantEnabled && !assistantPaused"
      :is-direct="isDirect"
      :allow-mentions="!isDirect"
      @send="send"
      @cancel-reply="replyTo = null"
      @dismiss-draft="draftState = 'idle'"
      @voice-transcript="onVoiceTranscript"
    />

    <ChatActionSheet
      :show="showActions"
      :title="actionTitle"
      :subtitle="actionSubtitle"
      :actions="messageActions"
      @select="selectAction"
      @close="showActions = false"
    />
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.room-page {
  font-family: $font-family;
  -webkit-font-smoothing: antialiased;
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  padding-top: var(--app-safe-top, env(safe-area-inset-top, 0px));
  background: #f7f7f9;
  box-sizing: border-box;
}

.room-header {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
  padding: 16rpx 20rpx;
  background: rgba(255, 255, 255, 0.98);
  border-bottom: 1rpx solid #efeff1;
  z-index: 5;
}

.back-btn,
.more-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64rpx;
  height: 64rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #f4f4f5;
}

.header-spacer {
  width: 64rpx;
  flex-shrink: 0;
}

.room-identity {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 14rpx;
  min-width: 0;
}

.identity-placeholder {
  width: 72rpx;
  height: 72rpx;
  flex-shrink: 0;
  border-radius: 24rpx;
  background: #f0f0f2;
  animation: shimmer 1.2s ease-in-out infinite;
}

.identity-copy {
  display: flex;
  flex-direction: column;
  gap: 3rpx;
  min-width: 0;
}

.identity-title-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
}

.room-title {
  font-size: 29rpx;
  font-weight: 800;
  color: #18181b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.leader-tag {
  flex-shrink: 0;
  padding: 2rpx 7rpx;
  border-radius: 5rpx;
  background: #fef3c7;
  color: #92400e;
  font-size: 15rpx;
  font-weight: 800;
}

.room-subtitle {
  font-size: 19rpx;
  color: #71717a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-notice {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex-shrink: 0;
  padding: 10rpx 22rpx;
  background: #faf8ff;
  border-bottom: 1rpx solid #f0ecff;
}

.assistant-notice--paused {
  background: #fffbf3;
  border-bottom-color: #f8ecd2;
}

.notice-spark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30rpx;
  height: 30rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #ede9fe;
  color: #6d5bd0;
  font-size: 15rpx;
}

.assistant-notice--paused .notice-spark {
  background: #fef3c7;
  color: #b45309;
}

.notice-text {
  flex: 1;
  font-size: 19rpx;
  line-height: 1.35;
  color: #6d5bd0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-notice--paused .notice-text {
  color: #92400e;
}

.notice-state {
  flex-shrink: 0;
  padding: 2rpx 8rpx;
  border-radius: 5rpx;
  background: #ede9fe;
  color: #6d5bd0;
  font-size: 15rpx;
  font-weight: 800;
  text-transform: uppercase;
}

.notice-state--off {
  background: #fef3c7;
  color: #92400e;
}

.leader-alert {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
  margin: 12rpx 20rpx 0;
  padding: 14rpx 16rpx;
  border-radius: 18rpx;
  background: #fffbeb;
  border: 1rpx solid #fde68a;
}

.leader-alert-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40rpx;
  height: 40rpx;
  flex-shrink: 0;
  border-radius: 12rpx;
  background: #f59e0b;
  color: #ffffff;
  font-size: 22rpx;
  font-weight: 800;
}

.leader-alert-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.leader-alert-top {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.leader-alert-kicker {
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.6rpx;
  text-transform: uppercase;
  color: #b45309;
}

.leader-alert-count {
  font-size: 17rpx;
  color: #a16207;
}

.leader-alert-question {
  font-size: 21rpx;
  color: #78350f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.leader-alert-action {
  display: flex;
  align-items: center;
  gap: 2rpx;
  flex-shrink: 0;
  padding: 8rpx 12rpx;
  border-radius: 999rpx;
  background: #fef3c7;
  color: #92400e;
  font-size: 18rpx;
  font-weight: 800;
}

.message-scroll {
  flex: 1;
  min-height: 0;
  box-sizing: border-box;
}

.message-inner {
  padding: 18rpx 0 8rpx;
}

.try-dock {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 12rpx 20rpx 10rpx;
  background: #fbfaff;
  border-top: 1rpx solid #efecff;
}

.try-dock-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.try-dock-title-row {
  display: flex;
  align-items: center;
  gap: 7rpx;
}

.try-dock-spark {
  font-size: 19rpx;
  color: #6d5bd0;
}

.try-dock-title {
  font-size: 20rpx;
  font-weight: 800;
  color: #3b2f86;
}

.try-dock-hint {
  font-size: 17rpx;
  color: #a99ef0;
}

.try-dock-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36rpx;
  height: 36rpx;
  border-radius: 50%;
  background: #ffffff;
}

.try-dock-scroll {
  width: 100%;
  white-space: nowrap;
  -webkit-mask-image: linear-gradient(
    90deg,
    transparent 0,
    #000 10rpx,
    #000 calc(100% - 22rpx),
    transparent 100%
  );
  mask-image: linear-gradient(
    90deg,
    transparent 0,
    #000 10rpx,
    #000 calc(100% - 22rpx),
    transparent 100%
  );
}

.try-dock-row {
  display: block;
  padding-right: 20rpx;
  white-space: nowrap;
}

.try-dock-chip {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  margin-right: 10rpx;
  padding: 9rpx 16rpx;
  border-radius: 999rpx;
  background: #ffffff;
  border: 1rpx solid #e2d9ff;
  color: #5b4bd6;
  font-size: 19rpx;
  font-weight: 600;
  white-space: nowrap;
  vertical-align: middle;
}

.try-dock-chip:active {
  background: #ede9fe;
}

.draft-hint {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin: 4rpx 24rpx 22rpx;
  padding: 16rpx 18rpx;
  border-radius: 20rpx;
  background: #fbfaff;
  border: 1rpx solid #ece7ff;
}

.draft-hint-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40rpx;
  height: 40rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #ede9fe;
}

.draft-hint-text {
  flex: 1;
  font-size: 20rpx;
  line-height: 1.4;
  color: #6d5bd0;
}

.day-section {
  display: flex;
  flex-direction: column;
}

.day-separator {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 14rpx 40rpx 20rpx;
}

.day-line {
  flex: 1;
  height: 1rpx;
  background: #e8e8ec;
}

.day-label {
  flex-shrink: 0;
  font-size: 18rpx;
  font-weight: 700;
  letter-spacing: 0.5rpx;
  color: #a1a1aa;
}

.message-anchor {
  scroll-margin-top: 24rpx;
}

.typing-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 0 24rpx 24rpx;
}

.typing-bubble {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 14rpx 18rpx;
  border-radius: 8rpx 20rpx 20rpx 20rpx;
  background: #fbfaff;
  border: 1rpx solid #e9e2ff;
}

.typing-dots {
  display: flex;
  align-items: center;
  gap: 5rpx;
}

.typing-dot {
  width: 8rpx;
  height: 8rpx;
  border-radius: 50%;
  background: #8b7cf6;
  animation: typing 1.1s ease-in-out infinite;
}

.typing-dot:nth-child(2) {
  animation-delay: 140ms;
}

.typing-dot:nth-child(3) {
  animation-delay: 280ms;
}

.typing-text {
  font-size: 19rpx;
  font-weight: 600;
  color: #6d5bd0;
}

.scroll-spacer {
  height: 18rpx;
}

.empty-room {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 70rpx 40rpx;
  text-align: center;
}

.empty-room-art {
  margin-bottom: 18rpx;
}

.empty-room-title {
  font-size: 28rpx;
  font-weight: 800;
  color: #3f3f46;
}

.empty-room-text {
  max-width: 480rpx;
  margin-top: 6rpx;
  font-size: 21rpx;
  line-height: 1.5;
  color: #a1a1aa;
}

.room-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
  padding: 40rpx;
  text-align: center;
}

.room-state-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84rpx;
  height: 84rpx;
  border-radius: 50%;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 36rpx;
  font-weight: 800;
}

.room-state-title {
  margin-top: 4rpx;
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
}

.room-state-text {
  font-size: 22rpx;
  line-height: 1.5;
  color: #71717a;
}

.room-state-btn,
.room-state-ghost {
  width: 320rpx;
  margin: 8rpx 0 0;
  height: 80rpx;
  line-height: 80rpx;
  border: none;
  border-radius: 20rpx;
  font-size: 24rpx;
  font-weight: 700;
}

.room-state-btn {
  background: #18181b;
  color: #ffffff;
}

.room-state-ghost {
  background: #ffffff;
  color: #52525b;
  border: 1rpx solid #ececef;
}

.room-skeleton {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  padding: 24rpx;
}

.skeleton-message {
  display: flex;
}

.skeleton-message--mine {
  justify-content: flex-end;
}

.skeleton-bubble {
  width: 62%;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 18rpx;
  border-radius: 20rpx;
  background: #ffffff;
  border: 1rpx solid #f2f2f4;
}

.skeleton-line {
  width: 100%;
  height: 16rpx;
  border-radius: 8rpx;
  background: #f0f0f2;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-line--short {
  width: 46%;
}

.jump-latest {
  position: absolute;
  right: 24rpx;
  bottom: calc(150rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  z-index: 12;
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 12rpx 18rpx;
  border-radius: 999rpx;
  background: #18181b;
  box-shadow: 0 10rpx 24rpx rgba(24, 24, 27, 0.22);
  color: #ffffff;
  font-size: 20rpx;
  font-weight: 700;
}

.jump-latest--with-dock {
  bottom: calc(288rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
}



.room-page :deep(.u-popup) {
  flex: 0 0 auto;
}

.room-page :deep(button::after) {
  border: none;
}

@keyframes typing {
  0%, 60%, 100% { transform: translateY(0); opacity: 0.5; }
  30% { transform: translateY(-4rpx); opacity: 1; }
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
