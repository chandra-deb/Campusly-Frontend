<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { onHide, onPullDownRefresh, onShow, onUnload } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import type {
  ChatConversation,
  ChatUser,
  ChatViewerRole,
  LeaderNotification,
  PersonalAssistantDmInfo,
} from '../models/chat.types';
import { getChatRepository } from '../data/chat.repository';
import { CHAT_DATA_SOURCE } from '../data/chat.config';
import { useChatSession } from '../data/chat.session';
import { formatConversationTime } from '../utils/chat-time';
import ChatAvatar from '../components/chat-avatar.vue';
import ChatSheet from '../components/chat-sheet.vue';
import RoleSwitchSheet from '../components/role-switch-sheet.vue';

const repo = getChatRepository();
const session = useChatSession();
const isMock = CHAT_DATA_SOURCE === 'mock';

const conversations = ref<ChatConversation[]>([]);
const notifications = ref<LeaderNotification[]>([]);
const loading = ref(true);
const refreshing = ref(false);
const errorMessage = ref('');
const search = ref('');
const filter = ref<'all' | 'group' | 'direct'>('all');
const showRoles = ref(false);
const switching = ref(false);
const resetting = ref(false);
const showNewMessage = ref(false);
const userQuery = ref('');
const userResults = ref<ChatUser[]>([]);
const userSearching = ref(false);
const userSearchError = ref('');
const openingUserId = ref('');
const personalDm = ref<PersonalAssistantDmInfo | null>(null);

const INBOX_POLL_INTERVAL_MS = 3000;

let unsubscribe: (() => void) | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let inboxPollTimer: ReturnType<typeof setInterval> | null = null;
let searchTimer: ReturnType<typeof setTimeout> | null = null;
let userSearchSeq = 0;
let listRefreshInFlight = false;
let listRefreshQueued = false;
let pageVisible = false;
let personalDmLoaded = false;
let personalDmLoading = false;

const roleLabel = computed(() => session.meta.value?.label ?? 'Student');
const viewer = computed(() => (isMock ? session.viewer.value : repo.getViewer()));
const latestNotification = computed(() => notifications.value[0] ?? null);
const showPersonalAssistant = computed(() => personalDm.value?.eligible === true);

const visibleConversations = computed(() =>
  conversations.value.filter((conversation) => conversation.isPersonalAssistant !== true),
);

const filtered = computed(() => {
  const query = search.value.trim().toLowerCase();
  return visibleConversations.value.filter((conversation) => {
    if (filter.value !== 'all' && conversation.kind !== filter.value) return false;
    if (!query) return true;
    return (
      conversation.title.toLowerCase().includes(query) ||
      conversation.lastMessage.toLowerCase().includes(query) ||
      conversation.activityTitles.some((title) => title.toLowerCase().includes(query))
    );
  });
});

const groups = computed(() => filtered.value.filter((item) => item.kind === 'group'));
const directs = computed(() =>
  filtered.value.filter((item) => item.kind === 'direct'),
);
const totalUnread = computed(() =>
  conversations.value.reduce((sum, conversation) => sum + conversation.unreadCount, 0),
);
const hasFilter = computed(() => Boolean(search.value.trim()) || filter.value !== 'all');
const isEmpty = computed(
  () =>
    !loading.value &&
    !errorMessage.value &&
    visibleConversations.value.length === 0,
);
const noResults = computed(
  () =>
    !loading.value &&
    visibleConversations.value.length > 0 &&
    filtered.value.length === 0,
);

async function load(stopRefresh = false) {
  if (refreshing.value) {
    if (stopRefresh) uni.stopPullDownRefresh();
    return;
  }
  if (conversations.value.length === 0) loading.value = true;
  refreshing.value = true;
  errorMessage.value = '';
  try {
    const [items, alerts] = await Promise.all([
      repo.listConversations(),
      isMock ? repo.listLeaderNotifications() : Promise.resolve<LeaderNotification[]>([]),
    ]);
    conversations.value = items;
    notifications.value = alerts;
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not load your messages.';
  } finally {
    loading.value = false;
    refreshing.value = false;
    if (stopRefresh) uni.stopPullDownRefresh();
  }
}

function scheduleListRefresh() {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    void refreshList();
  }, 120);
}

async function refreshList() {
  if (refreshing.value || listRefreshInFlight) {
    listRefreshQueued = true;
    return;
  }
  listRefreshInFlight = true;
  try {
    const [items, alerts] = await Promise.all([
      repo.listConversations(),
      isMock ? repo.listLeaderNotifications() : Promise.resolve<LeaderNotification[]>([]),
    ]);
    conversations.value = items;
    notifications.value = alerts;
    errorMessage.value = '';
  } catch {
    // Background refresh is best-effort; keep the current list visible.
  } finally {
    listRefreshInFlight = false;
    if (listRefreshQueued) {
      listRefreshQueued = false;
      scheduleListRefresh();
    }
  }
}

function subscribe() {
  if (unsubscribe) return;
  unsubscribe = repo.subscribe((event) => {
    if (
      event.type === 'message' ||
      event.type === 'message-recalled' ||
      event.type === 'conversation-changed' ||
      event.type === 'notification'
    ) {
      scheduleListRefresh();
    }
  });
}

function startInboxPolling() {
  if (isMock || inboxPollTimer) return;
  inboxPollTimer = setInterval(() => {
    if (!pageVisible || refreshing.value || listRefreshInFlight) return;
    void refreshList();
  }, INBOX_POLL_INTERVAL_MS);
}

function stopInboxPolling() {
  if (!inboxPollTimer) return;
  clearInterval(inboxPollTimer);
  inboxPollTimer = null;
}

function clearSearchTimer() {
  if (searchTimer) {
    clearTimeout(searchTimer);
    searchTimer = null;
  }
}

async function refreshPersonalAssistantDm(force = false) {
  if (personalDmLoading) return;
  if (!force && personalDmLoaded) return;
  personalDmLoading = true;
  try {
    personalDm.value = await repo.openPersonalAssistantDm();
    personalDmLoaded = true;
  } catch {
    // 503 degradation: hide the entry point without disturbing normal chats,
    // and keep it retryable on the next inbox show or pull-to-refresh.
    personalDm.value = null;
    personalDmLoaded = false;
  } finally {
    personalDmLoading = false;
  }
}

async function openPersonalAssistant() {
  const info = personalDm.value;
  const existing = conversations.value.find(
    (conversation) =>
      conversation.isPersonalAssistant === true ||
      (info?.conversationId !== null &&
        info?.conversationId !== undefined &&
        conversation.id === info.conversationId),
  );
  if (existing) {
    openRoom(existing);
    return;
  }
  let conversationId = info?.conversationId ?? '';
  if (!conversationId) {
    await refreshPersonalAssistantDm(true);
    conversationId = personalDm.value?.conversationId ?? '';
  }
  if (!conversationId) {
    uni.showToast({ title: 'Personal Assistant is unavailable', icon: 'none' });
    return;
  }
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_ROOM)}?conversationId=${encodeURIComponent(
      conversationId,
    )}`,
  });
}

function openScheduled() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.CHAT_SCHEDULED),
  });
}

function openNewMessage() {
  userQuery.value = '';
  userResults.value = [];
  userSearching.value = false;
  userSearchError.value = '';
  openingUserId.value = '';
  clearSearchTimer();
  showNewMessage.value = true;
}

function closeNewMessage() {
  clearSearchTimer();
  userSearchSeq += 1;
  userSearching.value = false;
  showNewMessage.value = false;
}

function onNewMessageQueryInput(event: unknown) {
  const detail = (event as { detail?: { value?: string } }).detail;
  userQuery.value = detail?.value ?? '';
  scheduleUserSearch();
}

function scheduleUserSearch() {
  clearSearchTimer();
  const query = userQuery.value.trim();
  if (!query) {
    userSearchSeq += 1;
    userResults.value = [];
    userSearching.value = false;
    userSearchError.value = '';
    return;
  }
  userSearching.value = true;
  userSearchError.value = '';
  userResults.value = [];
  const seq = ++userSearchSeq;
  searchTimer = setTimeout(() => {
    searchTimer = null;
    void runUserSearch(query, seq);
  }, 300);
}

async function runUserSearch(query: string, seq: number) {
  try {
    const results = await repo.searchUsers(query);
    if (seq !== userSearchSeq) return;
    userResults.value = results;
    userSearchError.value = '';
  } catch (error) {
    if (seq !== userSearchSeq) return;
    userResults.value = [];
    userSearchError.value =
      error instanceof Error ? error.message : 'Could not search people.';
  } finally {
    if (seq === userSearchSeq) userSearching.value = false;
  }
}

async function startDirectMessage(user: ChatUser) {
  if (openingUserId.value) return;
  openingUserId.value = user.id;
  try {
    const conversation = await repo.openDirectConversation(user.id);
    closeNewMessage();
    openRoom(conversation);
  } catch (error) {
    uni.showToast({
      title:
        error instanceof Error ? error.message : 'Could not start that conversation',
      icon: 'none',
    });
  } finally {
    openingUserId.value = '';
  }
}

function preview(conversation: ChatConversation): string {
  if (!conversation.lastMessage) return 'No messages yet';
  if (conversation.lastMessageSenderId === viewer.value.id) {
    return `You: ${conversation.lastMessage}`;
  }
  return conversation.lastMessage;
}

function groupMeta(conversation: ChatConversation): string {
  const activities = conversation.activityTitles.length
    ? ` · ${conversation.activityTitles.join(' · ')}`
    : '';
  // Live inbox rows load before a room is opened; the Engine inbox does not
  // include a member count, so avoid rendering a misleading "0 members".
  if (conversation.memberCount <= 0) {
    return `Group chat${activities}`;
  }
  const memberLabel = `${conversation.memberCount} ${
    conversation.memberCount === 1 ? 'member' : 'members'
  }`;
  if (
    conversation.activityTitles.length === 1 &&
    conversation.activityTitles[0] === conversation.title
  ) {
    return memberLabel;
  }
  return `${memberLabel}${activities}`;
}

function openRoom(conversation: ChatConversation, highlight = '') {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_ROOM)}?conversationId=${encodeURIComponent(
      conversation.id,
    )}${highlight ? `&highlight=${encodeURIComponent(highlight)}` : ''}`,
  });
}

function openNotification(notification: LeaderNotification) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_ROOM)}?conversationId=${encodeURIComponent(
      notification.conversationId,
    )}&highlight=${encodeURIComponent(notification.questionMessageId)}`,
  });
}

async function dismissNotification(notification: LeaderNotification) {
  try {
    await repo.dismissLeaderNotification(notification.id);
    notifications.value = notifications.value.filter((item) => item.id !== notification.id);
  } catch {
    // The banner is only a shortcut; failing to hide it is harmless.
  }
}

function newGroup() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.CHAT_CREATE_GROUP) });
}

function joinWithLink() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.CHAT_JOIN) });
}

function clearFilter() {
  search.value = '';
  filter.value = 'all';
}

async function pickRole(role: ChatViewerRole) {
  if (switching.value || role === session.role.value) {
    showRoles.value = false;
    return;
  }
  switching.value = true;
  try {
    await repo.setViewerRole(role);
    showRoles.value = false;
    if (isMock) await refreshPersonalAssistantDm(true);
    await load();
    const label = session.meta.value?.label ?? 'Student';
    uni.showToast({ title: `Viewing as ${label}`, icon: 'none' });
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : 'Could not switch role',
      icon: 'none',
    });
  } finally {
    switching.value = false;
  }
}

function resetDemo() {
  uni.showModal({
    title: 'Reset demo data?',
    content: 'This restores the seeded groups, messages and assistant knowledge.',
    confirmText: 'Reset',
    confirmColor: '#E63946',
    success: async (result) => {
      if (!result.confirm) return;
      resetting.value = true;
      try {
        await repo.resetDemoData();
        showRoles.value = false;
        await load();
        uni.showToast({ title: 'Demo data reset', icon: 'success' });
      } catch (error) {
        uni.showToast({
          title: error instanceof Error ? error.message : 'Could not reset the demo',
          icon: 'none',
        });
      } finally {
        resetting.value = false;
      }
    },
  });
}

function cleanup() {
  pageVisible = false;
  stopInboxPolling();
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  clearSearchTimer();
  unsubscribe?.();
  unsubscribe = null;
}

onShow(() => {
  pageVisible = true;
  subscribe();
  startInboxPolling();
  if (!personalDmLoaded && !personalDmLoading) void refreshPersonalAssistantDm();
  void load();
});

onHide(() => {
  pageVisible = false;
  stopInboxPolling();
});

onPullDownRefresh(() => {
  void refreshPersonalAssistantDm(true);
  void load(true);
});

onUnload(() => {
  cleanup();
});

onUnmounted(() => {
  cleanup();
});
</script>

<template>
  <view class="inbox-page">
    <view class="inbox-head">
      <view class="inbox-top-row">
        <view class="inbox-title-block">
          <view class="title-row">
            <text class="page-title">Messages</text>
            <text v-if="totalUnread" class="title-badge">{{ totalUnread > 99 ? '99+' : totalUnread }}</text>
          </view>
          <view class="feed-underline" />
        </view>
        <view class="head-actions">
          <view
            v-if="isMock"
            class="role-chip"
            role="button"
            tabindex="0"
            :aria-label="`Switch preview role, currently ${roleLabel}`"
            @click="showRoles = true"
            @keydown.enter.prevent="showRoles = true"
            @keydown.space.prevent="showRoles = true"
          >
            <ChatAvatar :name="viewer.name" :seed="viewer.id" :size="30" />
            <up-icon name="arrow-down" color="#6E6862" size="12" />
          </view>
          <view
            class="new-message-btn"
            role="button"
            tabindex="0"
            aria-label="New chat"
            @click="openNewMessage"
            @keydown.enter.prevent="openNewMessage"
            @keydown.space.prevent="openNewMessage"
          >
            <up-icon name="chat" color="#57534E" size="16" />
            <text class="new-message-btn-label">New chat</text>
          </view>
          <view
            class="new-group-btn"
            role="button"
            tabindex="0"
            aria-label="Create group"
            @click="newGroup"
            @keydown.enter.prevent="newGroup"
            @keydown.space.prevent="newGroup"
          >
            <up-icon name="plus" color="#FFFFFF" size="20" />
          </view>
        </view>
      </view>

      <view class="search-box">
        <up-icon name="search" color="#6E6862" size="18" />
        <input
          v-model="search"
          class="search-input"
          placeholder="Search rooms, events and people"
          placeholder-class="search-placeholder"
          confirm-type="search"
        />
        <view
          v-if="search"
          class="search-clear"
          role="button"
          tabindex="0"
          aria-label="Clear search"
          @click="search = ''"
          @keydown.enter.prevent="search = ''"
          @keydown.space.prevent="search = ''"
        >
          <up-icon name="close-circle-fill" color="#6E6862" size="17" />
        </view>
      </view>

      <view class="filter-row">
        <view
          :class="['filter-chip', { 'filter-chip--active': filter === 'all' }]"
          role="button"
          tabindex="0"
          aria-label="Filter all conversations"
          @click="filter = 'all'"
          @keydown.enter.prevent="filter = 'all'"
          @keydown.space.prevent="filter = 'all'"
        >All</view>
        <view
          :class="['filter-chip', { 'filter-chip--active': filter === 'group' }]"
          role="button"
          tabindex="0"
          aria-label="Filter group conversations"
          @click="filter = 'group'"
          @keydown.enter.prevent="filter = 'group'"
          @keydown.space.prevent="filter = 'group'"
        >Groups</view>
        <view
          :class="['filter-chip', { 'filter-chip--active': filter === 'direct' }]"
          role="button"
          tabindex="0"
          aria-label="Filter direct messages"
          @click="filter = 'direct'"
          @keydown.enter.prevent="filter = 'direct'"
          @keydown.space.prevent="filter = 'direct'"
        >Direct</view>
      </view>
    </view>

    <view class="inbox-body">
    <view
      v-if="showPersonalAssistant"
      class="personal-assistant-card"
      role="button"
      tabindex="0"
      aria-label="Open Personal Assistant"
      @click="openPersonalAssistant"
      @keydown.enter.prevent="openPersonalAssistant"
      @keydown.space.prevent="openPersonalAssistant"
    >
      <ChatAvatar name="Campusly Assistant" :size="44" agent />
      <view class="personal-assistant-copy">
        <view class="personal-assistant-title-row">
          <text class="personal-assistant-title">Personal Assistant</text>
          <view class="personal-assistant-badge"><text>AI</text></view>
        </view>
        <text class="personal-assistant-subtitle">Manage events &amp; notices</text>
      </view>
      <view
        class="personal-assistant-scheduled"
        data-action="open-scheduled"
        role="button"
        tabindex="0"
        aria-label="Scheduled actions"
        @click.stop="openScheduled"
        @keydown.enter.stop.prevent="openScheduled"
        @keydown.space.stop.prevent="openScheduled"
      >
        <up-icon name="clock" color="#B82925" size="13" />
        <text>Scheduled</text>
      </view>
    </view>

    <!-- TODO(F8): wire AI assistant & leader alerts when engine consumer ships -->
    <view v-if="isMock && latestNotification" class="alert-card">
      <view class="alert-main">
        <view class="alert-mark">!</view>
        <view class="alert-copy">
          <view class="alert-kicker-row">
            <text class="alert-kicker">
              {{ notifications.length > 1 ? `${notifications.length} waiting` : 'Needs your answer' }}
            </text>
            <text class="alert-group">{{ latestNotification.conversationTitle }}</text>
          </view>
          <text class="alert-question">“{{ latestNotification.text }}”</text>
        </view>
      </view>
      <view class="alert-actions">
        <view
          class="alert-open"
          role="button"
          tabindex="0"
          aria-label="Open waiting question"
          @click="openNotification(latestNotification)"
          @keydown.enter.prevent="openNotification(latestNotification)"
          @keydown.space.prevent="openNotification(latestNotification)"
        >
          <text>Open</text>
          <up-icon name="arrow-right" color="#B82925" size="13" />
        </view>
        <view
          class="alert-close"
          role="button"
          tabindex="0"
          aria-label="Dismiss alert"
          @click="dismissNotification(latestNotification)"
          @keydown.enter.prevent="dismissNotification(latestNotification)"
          @keydown.space.prevent="dismissNotification(latestNotification)"
        >
          <up-icon name="close" color="#9A4D08" size="15" />
        </view>
      </view>
    </view>

    <view v-if="loading && conversations.length === 0" class="skeleton-list">
      <view v-for="index in 5" :key="index" class="skeleton-row">
        <view class="skeleton-avatar" />
        <view class="skeleton-copy">
          <view class="skeleton-line skeleton-line--title" />
          <view class="skeleton-line" />
        </view>
        <view class="skeleton-time" />
      </view>
    </view>

    <view v-else-if="errorMessage" class="state-card">
      <view class="state-icon state-icon--error">!</view>
      <text class="state-title">Could not load messages</text>
      <text class="state-message">{{ errorMessage }}</text>
      <button class="state-btn" @click="load()">Try again</button>
    </view>

    <view v-else-if="isEmpty" class="empty-state">
      <view class="empty-art">
        <view class="empty-ring empty-ring--outer" />
        <view class="empty-ring empty-ring--inner" />
        <text class="empty-spark">✦</text>
      </view>
      <text class="empty-title">No messages yet</text>
      <text class="empty-text">
        Start a group for your team, or join one with an invite link.
      </text>
      <view class="empty-actions">
        <button class="empty-primary" @click="newGroup">New group</button>
        <button class="empty-secondary" @click="joinWithLink">Join with link</button>
      </view>
    </view>

    <view v-else-if="noResults" class="state-card state-card--quiet">
      <view class="state-icon">⌕</view>
      <text class="state-title">Nothing matches</text>
      <text class="state-message">Try a different name or clear the filters.</text>
      <button class="state-btn" @click="clearFilter">Clear filters</button>
    </view>

    <template v-else>
      <view v-if="groups.length" class="section">
        <view class="section-head">
          <text class="section-label">Event rooms · {{ groups.length }}</text>
        </view>
        <view class="room-cards">
          <view
            v-for="(conversation, index) in groups"
            :key="conversation.id"
            class="room-card"
            role="button"
            tabindex="0"
            :aria-label="`Open ${conversation.title}`"
            @click="openRoom(conversation)"
            @keydown.enter.prevent="openRoom(conversation)"
            @keydown.space.prevent="openRoom(conversation)"
          >
            <ChatAvatar
              :name="conversation.title"
              :seed="conversation.id"
              :size="44"
              group
              :gradient="index === 0 && conversation.isLeader"
            />
            <view class="room-info">
              <view class="room-row1">
                <text class="room-name">{{ conversation.title }}</text>
                <text class="room-time">{{ formatConversationTime(conversation.lastMessageAt) }}</text>
              </view>
              <view class="room-tags">
                <text v-if="conversation.isLeader" class="rtag rtag--warm">Organizer</text>
                <text v-if="isMock && conversation.openQuestionCount" class="rtag">
                  {{ conversation.openQuestionCount }} waiting
                </text>
                <text
                  v-if="isMock && conversation.assistantMode !== 'off'"
                  :class="[
                    'rtag',
                    {
                      'rtag--sky':
                        !conversation.assistantPaused &&
                        conversation.assistantMode !== 'mention_only',
                    },
                  ]"
                >
                  {{
                    conversation.assistantPaused
                      ? 'AI paused'
                      : conversation.assistantMode === 'mention_only'
                        ? 'AI mention'
                        : 'AI on'
                  }}
                </text>
                <text
                  v-if="conversation.activityTitles.length &&
                    conversation.activityTitles[0] !== conversation.title"
                  class="rtag rtag--sky"
                >{{ conversation.activityTitles[0] }}</text>
              </view>
              <view class="room-row2">
                <text
                  :class="['room-preview', { 'conversation-preview--unread': conversation.unreadCount > 0 }]"
                >{{ preview(conversation) }}</text>
                <view v-if="conversation.unreadCount" class="unread-badge">
                  {{ conversation.unreadCount > 99 ? '99+' : conversation.unreadCount }}
                </view>
              </view>
            </view>
          </view>
        </view>
      </view>

      <view v-if="directs.length" class="section">
        <view class="section-head">
          <text class="section-label">Direct · {{ directs.length }}</text>
        </view>
        <view class="conversation-card">
          <view
            v-for="conversation in directs"
            :key="conversation.id"
            class="conversation-row conversation-row--direct"
            role="button"
            tabindex="0"
            :aria-label="`Open conversation with ${conversation.title}`"
            @click="openRoom(conversation)"
            @keydown.enter.prevent="openRoom(conversation)"
            @keydown.space.prevent="openRoom(conversation)"
          >
            <ChatAvatar
              :name="conversation.title"
              :seed="conversation.peerId ?? conversation.id"
              :size="44"
            />
            <view class="conversation-copy">
              <view class="conversation-title-row">
                <text class="conversation-title">{{ conversation.title }}</text>
                <text v-if="conversation.isLeader" class="leader-pill">Leader</text>
                <view v-if="conversation.unreadCount" class="unread-badge unread-badge--inline">
                  {{ conversation.unreadCount > 99 ? '99+' : conversation.unreadCount }}
                </view>
              </view>
              <view class="conversation-preview-row">
                <text
                  :class="['conversation-preview', { 'conversation-preview--unread': conversation.unreadCount > 0 }]"
                >{{ preview(conversation) }}</text>
                <text class="conversation-time">{{ formatConversationTime(conversation.lastMessageAt) }}</text>
              </view>
            </view>
          </view>
        </view>
      </view>

      <view class="inbox-footer">
        <view
          class="footer-link"
          role="button"
          tabindex="0"
          @click="joinWithLink"
          @keydown.enter.prevent="joinWithLink"
          @keydown.space.prevent="joinWithLink"
        >
          <up-icon name="share" color="#6E6862" size="16" />
          <text>Have an invite link? Join a group</text>
        </view>
        <text v-if="isMock" class="footer-note">
          Previewing with demo data. Assistant replies are scripted.
        </text>
      </view>
    </template>
    </view>

    <RoleSwitchSheet
      v-if="isMock"
      :show="showRoles"
      :current="session.role.value"
      :resetting="resetting"
      @select="pickRole"
      @reset="resetDemo"
      @close="showRoles = false"
    />

    <ChatSheet
      :show="showNewMessage"
      title="New message"
      subtitle="Search people to start a direct message."
      @close="closeNewMessage"
    >
      <view class="dm-search-box">
        <up-icon name="search" color="#6E6862" size="18" />
        <input
          :value="userQuery"
          class="dm-search-input"
          placeholder="Search people by name"
          placeholder-class="search-placeholder"
          confirm-type="search"
          @input="onNewMessageQueryInput"
        />
      </view>
      <scroll-view scroll-y class="dm-results">
        <view v-if="userSearching && !userResults.length" class="dm-state">Searching…</view>
        <view v-else-if="userSearchError" class="dm-state dm-state--error">
          {{ userSearchError }}
        </view>
        <view v-else-if="!userQuery.trim()" class="dm-state">
          Type a name to find someone.
        </view>
        <view v-else-if="!userResults.length" class="dm-state">
          No people match “{{ userQuery.trim() }}”.
        </view>
        <template v-else>
          <view
            v-for="user in userResults"
            :key="user.id"
            class="dm-result-row"
            role="button"
            tabindex="0"
            :aria-label="`Message ${user.name}`"
            @click="startDirectMessage(user)"
            @keydown.enter.prevent="startDirectMessage(user)"
            @keydown.space.prevent="startDirectMessage(user)"
          >
            <ChatAvatar :name="user.name" :seed="user.id" :size="44" />
            <view class="dm-result-copy">
              <text class="dm-result-name">{{ user.name }}</text>
              <text v-if="user.headline" class="dm-result-meta">{{ user.headline }}</text>
            </view>
            <text class="dm-result-action">
              {{ openingUserId === user.id ? 'Opening…' : 'Message' }}
            </text>
          </view>
        </template>
      </scroll-view>
    </ChatSheet>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.inbox-page {
  @include chat-theme;
  min-height: 100vh;
  padding: 0;
  background: $chat-page;
  box-sizing: border-box;
}

.inbox-page :deep(button::after) {
  border: none;
}

.inbox-head {
  display: flex;
  flex-direction: column;
  padding: calc(14px + var(--app-safe-top, env(safe-area-inset-top, 0px))) 14px 12px;
  background: $chat-header-apricot;
  border-bottom: 1px solid $chat-apricot-border;
  box-sizing: border-box;
}

.inbox-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.inbox-title-block {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex-shrink: 0;
}

.page-title {
  font-size: $chat-text-title;
  line-height: $chat-text-title-line;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: $chat-ink;
}

.feed-underline {
  width: 28px;
  height: 3px;
  margin-top: 4px;
  border-radius: 4px;
  background: $chat-gradient-horizontal;
}

.title-badge {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: $chat-radius-pill;
  background: $chat-unread-pill-bg;
  color: $chat-unread-pill-fg;
  font-size: $chat-text-meta;
  line-height: 20px;
  font-weight: 800;
  text-align: center;
  box-sizing: border-box;
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  margin-left: auto;
}

.role-chip {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 44px;
  height: 44px;
  padding: 0 4px;
  border-radius: $chat-radius-md;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid $chat-peach-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.new-message-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 44px;
  padding: 0 10px;
  border-radius: $chat-radius-control;
  background: $chat-composer-bg;
  border: 1px solid $chat-card-border;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-ink;
  white-space: nowrap;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.new-message-btn:active {
  background: $chat-soft;
}

.new-message-btn-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
}

@media (max-width: 380px) {
  .new-message-btn {
    width: 44px;
    padding: 0;
  }

  .new-message-btn-label {
    display: none;
  }
}

.new-group-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: $chat-radius-md;
  background: $chat-gradient-signature;
  box-shadow: $chat-elev-cta;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.new-group-btn:active {
  transform: scale(0.96);
}

.inbox-body {
  padding: 12px 14px calc(24px + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  box-sizing: border-box;
}

.search-box {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 44px;
  margin-top: 10px;
  padding: 0 11px;
  border-radius: $chat-radius-md;
  background: $chat-search-bg;
  border: 1px solid $chat-search-border;
  box-sizing: border-box;
}

.search-input {
  flex: 1;
  min-width: 0;
  height: 44px;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  font-weight: 400;
  color: $chat-ink;
  background: transparent;
}

.search-input :deep(.uni-input-wrapper),
.dm-search-input :deep(.uni-input-wrapper) {
  height: 100%;
}

.search-placeholder {
  color: $chat-muted;
  font-size: $chat-text-subhead;
}

.search-clear {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin-right: -10px;
  flex-shrink: 0;
  border-radius: 50%;
  @include chat-focus-ring;
}

.filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0 5px;
  margin: 9px 0 0;
}

.filter-chip {
  @include chat-chip-hit(34px);
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-ink-secondary;

  &::before {
    background: $chat-search-bg;
    border-color: transparent;
  }
}

.filter-chip--active {
  color: #FFFFFF;

  &::before {
    background: $chat-gradient-signature;
    border-color: transparent;
    box-shadow: 0 3px 8px rgba(230, 57, 70, 0.2);
  }
}

.personal-assistant-card {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 64px;
  margin-bottom: 12px;
  padding: 10px 11px;
  border-radius: $chat-radius-card;
  background: $chat-peach-wash;
  border: 1px solid $chat-peach-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.personal-assistant-card :deep(.chat-avatar--agent) {
  background: $chat-surface;
  border-color: $chat-peach-border;
  border-radius: 12px;
}

.personal-assistant-card:active {
  transform: scale(0.995);
}

.personal-assistant-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.personal-assistant-title-row {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.personal-assistant-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: $chat-ink;
}

.personal-assistant-badge {
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  background: $chat-neu-bg;
  border: 1px solid $chat-neu-border;
  color: $chat-neu-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
}

.personal-assistant-subtitle {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.personal-assistant-scheduled {
  @include chat-chip-hit(34px);
  flex-shrink: 0;
  gap: 4px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-queue-btn-fg;

  &::before {
    background: $chat-surface;
    border-color: $chat-peach-border;
  }
}

.alert-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 56px;
  margin-bottom: 12px;
  padding: 9px 10px;
  border-radius: 13px;
  background: $chat-queue-bg;
  border: 1px solid $chat-queue-border;
  box-sizing: border-box;
}

.alert-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 9px;
}

.alert-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border-radius: 9px;
  background: $chat-gradient-signature;
  color: #FFFFFF;
  font-size: $chat-text-label;
  font-weight: 800;
}

.alert-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.alert-kicker-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.alert-kicker {
  flex-shrink: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 800;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: $chat-queue-kicker-fg;
}

.alert-group {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-queue-kicker-fg;
}

.alert-question {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-ink;
}

.alert-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.alert-open {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 44px;
  padding: 0 10px;
  border-radius: $chat-radius-control;
  background: $chat-queue-btn-bg;
  color: $chat-queue-btn-fg;
  font-size: $chat-text-label;
  line-height: 1;
  font-weight: 700;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.alert-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.section {
  margin-bottom: 16px;
}

.section-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 2px 8px;
}

.section-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.room-cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.room-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 11px;
  border-radius: $chat-radius-card;
  background: $chat-surface;
  border: 1px solid $chat-card-border;
  box-shadow: $chat-elev-card;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.room-card:active {
  background: $chat-soft;
}

.room-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.room-row1 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.room-name {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: $chat-ink;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.room-time {
  flex-shrink: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  white-space: nowrap;
}

.room-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 5px;
  margin-top: 2px;
}

.rtag {
  max-width: 100%;
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  color: $chat-ink-secondary;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-sizing: border-box;
}

.rtag--warm {
  background: $chat-role-pill-bg;
  color: $chat-role-pill-fg;
}

.rtag--sky {
  background: $chat-avatar-sky-bg;
  color: $chat-avatar-sky-fg;
}

.room-row2 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 3px;
  min-width: 0;
}

.room-preview {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conversation-card {
  overflow: hidden;
  border-radius: $chat-radius-card;
  background: $chat-surface;
  border: 1px solid $chat-card-border;
  box-shadow: $chat-elev-card;
}

.conversation-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 60px;
  padding: 9px 11px;
  border-bottom: 1px solid $chat-divider;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.conversation-row:last-child {
  border-bottom: none;
}

.conversation-row:active {
  background: $chat-soft;
}

.conversation-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.conversation-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.conversation-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: $chat-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-pill {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  @include chat-pill-neutral;
}

.assistant-pill--paused {
  @include chat-pill-warning;
}

.assistant-pill--mention {
  @include chat-pill-neutral;
}

.assistant-spark {
  font-size: $chat-text-meta;
  color: $chat-brand-red;
}

.open-question-badge {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  @include chat-pill-warning;
}

.leader-pill {
  flex-shrink: 0;
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  background: $chat-role-pill-bg;
  color: $chat-role-pill-fg;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
}

.conversation-preview-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.conversation-preview {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conversation-preview--unread {
  color: $chat-ink-secondary;
  font-weight: 600;
}

.conversation-time {
  flex-shrink: 0;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.conversation-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.conversation-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.unread-badge {
  flex-shrink: 0;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: $chat-radius-pill;
  background: $chat-gradient-signature;
  color: #FFFFFF;
  font-size: $chat-text-meta;
  line-height: 20px;
  font-weight: 800;
  text-align: center;
  box-sizing: border-box;
}

.unread-badge--inline {
  margin-left: auto;
}

.conversation-row--direct .conversation-copy {
  gap: 4px;
}

.skeleton-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.skeleton-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
}

.skeleton-avatar {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: 13px;
  background: $chat-soft;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.skeleton-line {
  width: 72%;
  height: 12px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-line--title {
  width: 42%;
  height: 14px;
}

.skeleton-time {
  width: 32px;
  height: 10px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  animation: shimmer 1.2s ease-in-out infinite;
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin-top: 20px;
  padding: 28px 20px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: $chat-elev-flat;
  text-align: center;
}

.state-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: $chat-soft;
  color: $chat-muted;
  font-size: $chat-text-heading;
  font-weight: 700;
}

.state-icon--error {
  background: $chat-err-bg;
  color: $chat-err-fg;
}

.state-title {
  margin-top: 2px;
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  color: $chat-ink;
}

.state-message {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-muted;
}

.state-btn {
  margin: 6px 0 0;
  padding: 0 20px;
  min-height: 48px;
  border: none;
  border-radius: $chat-radius-md;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
  @include chat-focus-ring;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 40px 16px 16px;
  text-align: center;
}

.empty-art {
  position: relative;
  width: 96px;
  height: 96px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 12px;
}

.empty-ring {
  position: absolute;
  border-radius: 50%;
  border: 1px solid $chat-blush-border;
}

.empty-ring--outer {
  width: 96px;
  height: 96px;
  background: $chat-blush-subtle;
}

.empty-ring--inner {
  width: 60px;
  height: 60px;
  background: $chat-surface;
  border-color: $chat-blush-border;
}

.empty-spark {
  position: relative;
  z-index: 1;
  font-size: 24px;
  color: $chat-brand-red;
}

.empty-title {
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  color: $chat-ink;
}

.empty-text {
  max-width: 280px;
  margin-top: 4px;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-muted;
}

.empty-actions {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}

.empty-primary,
.empty-secondary {
  margin: 0;
  min-height: 48px;
  padding: 0 18px;
  border-radius: $chat-radius-md;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  @include chat-focus-ring;
}

.empty-primary {
  border: none;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.empty-secondary {
  background: $chat-surface;
  color: $chat-ink;
  border: 1px solid $chat-border;
  font-weight: 600;
}

.inbox-footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 0 4px;
}

.footer-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 8px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.footer-note {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.dm-search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
  box-sizing: border-box;
}

.dm-search-input {
  flex: 1;
  min-width: 0;
  height: 44px;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  font-weight: 400;
  color: $chat-ink;
}

.dm-results {
  max-height: 56vh;
}

.dm-state {
  padding: 16px 8px;
  text-align: center;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.dm-state--error {
  color: $chat-err-fg;
}

.dm-result-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 6px 2px;
  border-bottom: 1px solid $chat-divider;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.dm-result-row:last-child {
  border-bottom: none;
}

.dm-result-row:active {
  background: $chat-soft;
}

.dm-result-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.dm-result-name {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dm-result-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dm-result-action {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-ink;
  font-size: $chat-text-label;
  font-weight: 600;
  box-sizing: border-box;
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
