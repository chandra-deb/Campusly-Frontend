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
      <view class="head-copy">
        <view class="title-row">
          <text class="page-title">Messages</text>
          <text v-if="totalUnread" class="title-badge">{{ totalUnread > 99 ? '99+' : totalUnread }}</text>
        </view>
        <text class="page-subtitle">Groups and direct messages</text>
      </view>
      <view class="head-actions">
        <view v-if="isMock" class="role-chip" @click="showRoles = true">
          <ChatAvatar :name="viewer.name" :seed="viewer.id" :size="46" />
          <text class="role-chip-label">{{ roleLabel }}</text>
          <up-icon name="arrow-down" color="#71717a" size="12" />
        </view>
        <view class="new-message-btn" @click="openNewMessage">
          <up-icon name="chat" color="#3f3f46" size="16" />
          <text>New message</text>
        </view>
        <view class="new-group-btn" @click="newGroup">
          <up-icon name="plus" color="#ffffff" size="20" />
        </view>
      </view>
    </view>

    <view class="search-box">
      <up-icon name="search" color="#a1a1aa" size="18" />
      <input
        v-model="search"
        class="search-input"
        placeholder="Search groups and people"
        placeholder-class="search-placeholder"
        confirm-type="search"
      />
      <view v-if="search" class="search-clear" @click="search = ''">
        <up-icon name="close-circle-fill" color="#d4d4d8" size="17" />
      </view>
    </view>

    <view class="filter-row">
      <view
        :class="['filter-chip', { 'filter-chip--active': filter === 'all' }]"
        @click="filter = 'all'"
      >All</view>
      <view
        :class="['filter-chip', { 'filter-chip--active': filter === 'group' }]"
        @click="filter = 'group'"
      >Groups</view>
      <view
        :class="['filter-chip', { 'filter-chip--active': filter === 'direct' }]"
        @click="filter = 'direct'"
      >Direct</view>
    </view>

    <view
      v-if="showPersonalAssistant"
      class="personal-assistant-card"
      @click="openPersonalAssistant"
    >
      <view class="personal-assistant-avatar">
        <ChatAvatar name="Campusly Assistant" :size="88" agent />
        <view class="personal-assistant-spark"><text>✦</text></view>
      </view>
      <view class="personal-assistant-copy">
        <view class="personal-assistant-title-row">
          <text class="personal-assistant-title">Personal Assistant</text>
          <view class="personal-assistant-badge"><text>AI</text></view>
          <view class="personal-assistant-pinned"><text>Pinned</text></view>
        </view>
        <view class="personal-assistant-meta-row">
          <text class="personal-assistant-subtitle">Create, edit &amp; manage activities</text>
          <view
            class="personal-assistant-scheduled"
            data-action="open-scheduled"
            role="button"
            aria-label="Scheduled actions"
            @click.stop="openScheduled"
          >
            <up-icon name="clock" color="#ede9fe" size="11" />
            <text>Scheduled</text>
          </view>
        </view>
      </view>
      <view class="personal-assistant-open">
        <up-icon name="arrow-right" color="#ffffff" size="16" />
      </view>
    </view>

    <!-- TODO(F8): wire AI assistant & leader alerts when engine consumer ships -->
    <view v-if="isMock && latestNotification" class="alert-card">
      <view class="alert-top">
        <view class="alert-kicker-row">
          <view class="alert-dot" />
          <text class="alert-kicker">Needs your answer</text>
          <text v-if="notifications.length > 1" class="alert-more">
            +{{ notifications.length - 1 }} more
          </text>
        </view>
        <view class="alert-close" @click="dismissNotification(latestNotification)">
          <up-icon name="close" color="#a8a29e" size="15" />
        </view>
      </view>
      <text class="alert-group">{{ latestNotification.conversationTitle }}</text>
      <text class="alert-question">“{{ latestNotification.text }}”</text>
      <view class="alert-bottom">
        <text class="alert-asker">{{ latestNotification.askerName }} is waiting</text>
        <view class="alert-open" @click="openNotification(latestNotification)">
          <text>Open</text>
          <up-icon name="arrow-right" color="#ffffff" size="14" />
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
          <text class="section-label">Groups</text>
          <text class="section-count">{{ groups.length }}</text>
        </view>
        <view class="conversation-card">
          <view
            v-for="conversation in groups"
            :key="conversation.id"
            class="conversation-row"
            @click="openRoom(conversation)"
          >
            <ChatAvatar
              :name="conversation.title"
              :seed="conversation.id"
              :size="88"
              group
            />
            <view class="conversation-copy">
              <view class="conversation-title-row">
                <text class="conversation-title">{{ conversation.title }}</text>
                <view
                  v-if="isMock && conversation.assistantMode !== 'off'"
                  :class="[
                    'assistant-pill',
                    { 'assistant-pill--paused': conversation.assistantPaused },
                    { 'assistant-pill--mention': conversation.assistantMode === 'mention_only' && !conversation.assistantPaused },
                  ]"
                >
                  <text class="assistant-spark">✦</text>
                  <text>
                    {{
                      conversation.assistantPaused
                        ? 'Paused'
                        : conversation.assistantMode === 'mention_only'
                          ? 'Mention'
                          : 'Assistant'
                    }}
                  </text>
                </view>
                <view
                  v-if="isMock && conversation.openQuestionCount"
                  class="open-question-badge"
                >
                  <text>? {{ conversation.openQuestionCount }}</text>
                </view>
              </view>
              <view class="conversation-preview-row">
                <text
                  :class="['conversation-preview', { 'conversation-preview--unread': conversation.unreadCount > 0 }]"
                >{{ preview(conversation) }}</text>
                <text class="conversation-dot">·</text>
                <text class="conversation-time">{{ formatConversationTime(conversation.lastMessageAt) }}</text>
              </view>
              <view class="conversation-meta-row">
                <text class="conversation-meta">{{ groupMeta(conversation) }}</text>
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
          <text class="section-label">Direct messages</text>
          <text class="section-count">{{ directs.length }}</text>
        </view>
        <view class="conversation-card">
          <view
            v-for="conversation in directs"
            :key="conversation.id"
            class="conversation-row"
            @click="openRoom(conversation)"
          >
            <ChatAvatar
              :name="conversation.title"
              :seed="conversation.peerId ?? conversation.id"
              :size="88"
            />
            <view class="conversation-copy">
              <view class="conversation-title-row">
                <text class="conversation-title">{{ conversation.title }}</text>
                <text v-if="conversation.isLeader" class="leader-pill">Leader tools</text>
              </view>
              <view class="conversation-preview-row">
                <text
                  :class="['conversation-preview', { 'conversation-preview--unread': conversation.unreadCount > 0 }]"
                >{{ preview(conversation) }}</text>
                <text class="conversation-dot">·</text>
                <text class="conversation-time">{{ formatConversationTime(conversation.lastMessageAt) }}</text>
              </view>
              <view class="conversation-meta-row">
                <text class="conversation-meta">Direct message</text>
                <view v-if="conversation.unreadCount" class="unread-badge">
                  {{ conversation.unreadCount > 99 ? '99+' : conversation.unreadCount }}
                </view>
              </view>
            </view>
          </view>
        </view>
      </view>

      <view class="inbox-footer">
        <view class="footer-link" @click="joinWithLink">
          <up-icon name="share" color="#71717a" size="16" />
          <text>Have an invite link? Join a group</text>
        </view>
        <text v-if="isMock" class="footer-note">
          Previewing with demo data. Assistant replies are scripted.
        </text>
      </view>
    </template>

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
        <up-icon name="search" color="#a1a1aa" size="18" />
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
            @click="startDirectMessage(user)"
          >
            <ChatAvatar :name="user.name" :seed="user.id" :size="68" />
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
@import '@/styles/design-tokens.scss';

.inbox-page {
  font-family: $font-family;
  -webkit-font-smoothing: antialiased;
  min-height: 100vh;
  padding: calc(28rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 32rpx
    calc(40rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: #f7f7f9;
  box-sizing: border-box;
}

.inbox-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
  row-gap: 12rpx;
  margin-bottom: 26rpx;
}

.head-copy {
  min-width: 0;
  flex-shrink: 0;
}

.title-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.page-title {
  font-size: 48rpx;
  line-height: 1.15;
  font-weight: 800;
  letter-spacing: -0.6rpx;
  color: #18181b;
}

.title-badge {
  min-width: 34rpx;
  height: 34rpx;
  line-height: 34rpx;
  padding: 0 8rpx;
  border-radius: 999rpx;
  background: #e63946;
  color: #ffffff;
  font-size: 19rpx;
  font-weight: 800;
  text-align: center;
  box-sizing: border-box;
}

.page-subtitle {
  display: block;
  margin-top: 6rpx;
  font-size: 23rpx;
  color: #71717a;
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
  margin-left: auto;
}

.role-chip {
  display: flex;
  align-items: center;
  gap: 8rpx;
  padding: 6rpx 12rpx 6rpx 6rpx;
  border-radius: 999rpx;
  background: #ffffff;
  border: 1rpx solid #ececef;
  box-shadow: 0 4rpx 12rpx rgba(24, 24, 27, 0.04);
}

.role-chip-label {
  font-size: 20rpx;
  font-weight: 700;
  color: #3f3f46;
}

.new-message-btn {
  display: flex;
  align-items: center;
  gap: 6rpx;
  height: 68rpx;
  padding: 0 18rpx;
  border-radius: 22rpx;
  background: #ffffff;
  border: 1rpx solid #ececef;
  box-shadow: 0 4rpx 12rpx rgba(24, 24, 27, 0.04);
  font-size: 20rpx;
  font-weight: 800;
  color: #3f3f46;
  white-space: nowrap;
}

.new-message-btn:active {
  background: #fafafa;
}

.new-group-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68rpx;
  height: 68rpx;
  border-radius: 22rpx;
  background: linear-gradient(135deg, #e63946 0%, #ff6b5e 100%);
  box-shadow: 0 10rpx 22rpx rgba(230, 57, 70, 0.25);
}

.new-group-btn:active {
  transform: scale(0.95);
}

.search-box {
  display: flex;
  align-items: center;
  gap: 14rpx;
  height: 84rpx;
  padding: 0 24rpx;
  border-radius: 22rpx;
  background: #ffffff;
  border: 1rpx solid #efeff1;
  box-shadow: 0 6rpx 18rpx rgba(24, 24, 27, 0.03);
  box-sizing: border-box;
}

.search-input {
  flex: 1;
  min-width: 0;
  font-size: 25rpx;
  color: #18181b;
}

.search-clear {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40rpx;
  height: 40rpx;
}

.filter-row {
  display: flex;
  gap: 10rpx;
  margin: 20rpx 0 24rpx;
}

.filter-chip {
  padding: 10rpx 22rpx;
  border-radius: 999rpx;
  background: #ffffff;
  border: 1rpx solid #ececef;
  font-size: 22rpx;
  font-weight: 600;
  color: #71717a;
}

.filter-chip--active {
  background: #18181b;
  border-color: #18181b;
  color: #ffffff;
  font-weight: 700;
}

.personal-assistant-card {
  display: flex;
  align-items: center;
  gap: 18rpx;
  margin-bottom: 24rpx;
  padding: 22rpx;
  border-radius: 26rpx;
  background: linear-gradient(135deg, #2e1065 0%, #4c1d95 48%, #5b4bd6 100%);
  box-shadow: 0 16rpx 34rpx rgba(76, 29, 149, 0.24);
  box-sizing: border-box;
}

.personal-assistant-card:active {
  transform: scale(0.992);
}

.personal-assistant-avatar {
  position: relative;
  flex-shrink: 0;
}

.personal-assistant-spark {
  position: absolute;
  right: -4rpx;
  bottom: -4rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34rpx;
  height: 34rpx;
  border-radius: 50%;
  background: #ffffff;
  color: #5b4bd6;
  font-size: 18rpx;
  box-shadow: 0 4rpx 10rpx rgba(24, 24, 27, 0.18);
}

.personal-assistant-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.personal-assistant-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8rpx;
  min-width: 0;
}

.personal-assistant-title {
  font-size: 29rpx;
  line-height: 1.25;
  font-weight: 800;
  color: #ffffff;
}

.personal-assistant-badge {
  padding: 2rpx 9rpx;
  border-radius: 6rpx;
  background: rgba(255, 255, 255, 0.18);
  color: #ede9fe;
  font-size: 15rpx;
  font-weight: 800;
  letter-spacing: 0.4rpx;
}

.personal-assistant-pinned {
  padding: 2rpx 9rpx;
  border-radius: 6rpx;
  background: #ffffff;
  color: #4c1d95;
  font-size: 15rpx;
  font-weight: 800;
}

.personal-assistant-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
}

.personal-assistant-subtitle {
  font-size: 21rpx;
  line-height: 1.4;
  color: #ddd6fe;
  word-break: break-word;
}

.personal-assistant-scheduled {
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  flex-shrink: 0;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.16);
  border: 1rpx solid rgba(255, 255, 255, 0.28);
  font-size: 17rpx;
  font-weight: 800;
  color: #ede9fe;
}

.personal-assistant-scheduled:active {
  background: rgba(255, 255, 255, 0.26);
}

.personal-assistant-open {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 60rpx;
  height: 60rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.16);
}

.alert-card {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  margin-bottom: 26rpx;
  padding: 22rpx 22rpx 20rpx;
  border-radius: 24rpx;
  background: linear-gradient(135deg, #1c1917 0%, #292524 60%, #3f3f46 100%);
  box-shadow: 0 18rpx 36rpx rgba(28, 25, 23, 0.2);
}

.alert-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.alert-kicker-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
}

.alert-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: #fbbf24;
  box-shadow: 0 0 0 5rpx rgba(251, 191, 36, 0.14);
}

.alert-kicker {
  font-size: 19rpx;
  font-weight: 800;
  letter-spacing: 1.1rpx;
  text-transform: uppercase;
  color: #fbbf24;
}

.alert-more {
  font-size: 18rpx;
  color: #a8a29e;
}

.alert-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.07);
}

.alert-group {
  font-size: 21rpx;
  font-weight: 700;
  color: #d6d3d1;
}

.alert-question {
  font-size: 27rpx;
  line-height: 1.4;
  font-weight: 600;
  color: #ffffff;
}

.alert-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  margin-top: 2rpx;
}

.alert-asker {
  font-size: 20rpx;
  color: #a8a29e;
}

.alert-open {
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  background: #e63946;
  color: #ffffff;
  font-size: 21rpx;
  font-weight: 800;
}

.section {
  margin-bottom: 26rpx;
}

.section-head {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin: 0 4rpx 12rpx;
}

.section-label {
  font-size: 20rpx;
  font-weight: 800;
  letter-spacing: 1.4rpx;
  text-transform: uppercase;
  color: #71717a;
}

.section-count {
  min-width: 28rpx;
  height: 28rpx;
  line-height: 28rpx;
  padding: 0 6rpx;
  border-radius: 999rpx;
  background: #ececef;
  color: #71717a;
  font-size: 17rpx;
  font-weight: 700;
  text-align: center;
  box-sizing: border-box;
}

.conversation-card {
  overflow: hidden;
  border-radius: 26rpx;
  background: #ffffff;
  border: 1rpx solid #efeff1;
  box-shadow: 0 10rpx 26rpx rgba(24, 24, 27, 0.04);
}

.conversation-row {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 22rpx;
  border-bottom: 1rpx solid #f6f6f7;
}

.conversation-row:last-child {
  border-bottom: none;
}

.conversation-row:active {
  background: #fcfcfd;
}

.conversation-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 5rpx;
  min-width: 0;
}

.conversation-title-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
}

.conversation-title {
  font-size: 28rpx;
  line-height: 1.25;
  font-weight: 800;
  color: #18181b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-pill {
  display: flex;
  align-items: center;
  gap: 4rpx;
  flex-shrink: 0;
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #f5f3ff;
  color: #6d5bd0;
  font-size: 16rpx;
  font-weight: 800;
}

.assistant-pill--paused {
  background: #fffbeb;
  color: #b45309;
}

.assistant-pill--mention {
  background: #f4f4f5;
  color: #52525b;
}

.open-question-badge {
  flex-shrink: 0;
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #fffbeb;
  border: 1rpx solid #fde68a;
  color: #92400e;
  font-size: 15rpx;
  font-weight: 800;
}

.assistant-spark {
  font-size: 15rpx;
}

.leader-pill {
  flex-shrink: 0;
  padding: 2rpx 8rpx;
  border-radius: 6rpx;
  background: #fef3c7;
  color: #92400e;
  font-size: 15rpx;
  font-weight: 800;
}

.conversation-preview-row {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
}

.conversation-preview {
  flex: 1;
  min-width: 0;
  font-size: 22rpx;
  color: #71717a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conversation-preview--unread {
  color: #52525b;
  font-weight: 600;
}

.conversation-dot {
  font-size: 18rpx;
  color: #d4d4d8;
}

.conversation-time {
  flex-shrink: 0;
  font-size: 19rpx;
  color: #71717a;
}

.conversation-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10rpx;
}

.conversation-meta {
  font-size: 18rpx;
  color: #71717a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.unread-badge {
  min-width: 34rpx;
  height: 34rpx;
  line-height: 34rpx;
  padding: 0 9rpx;
  border-radius: 999rpx;
  background: #e63946;
  color: #ffffff;
  font-size: 18rpx;
  font-weight: 800;
  text-align: center;
  box-sizing: border-box;
  box-shadow: 0 4rpx 10rpx rgba(230, 57, 70, 0.24);
}

.skeleton-list {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.skeleton-row {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 22rpx;
  border-radius: 26rpx;
  background: #ffffff;
  border: 1rpx solid #f4f4f5;
}

.skeleton-avatar {
  width: 88rpx;
  height: 88rpx;
  flex-shrink: 0;
  border-radius: 28rpx;
  background: #f0f0f2;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.skeleton-line {
  width: 72%;
  height: 18rpx;
  border-radius: 8rpx;
  background: #f0f0f2;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-line--title {
  width: 42%;
  height: 22rpx;
}

.skeleton-time {
  width: 54rpx;
  height: 16rpx;
  border-radius: 8rpx;
  background: #f0f0f2;
  animation: shimmer 1.2s ease-in-out infinite;
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10rpx;
  margin-top: 30rpx;
  padding: 48rpx 36rpx;
  border-radius: 28rpx;
  background: #ffffff;
  border: 1rpx solid #efeff1;
  text-align: center;
}

.state-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 80rpx;
  height: 80rpx;
  border-radius: 50%;
  background: #f4f4f5;
  color: #71717a;
  font-size: 34rpx;
  font-weight: 800;
}

.state-icon--error {
  background: #fef2f2;
  color: #b91c1c;
}

.state-title {
  margin-top: 6rpx;
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
}

.state-message {
  font-size: 22rpx;
  line-height: 1.5;
  color: #71717a;
}

.state-btn {
  margin: 12rpx 0 0;
  padding: 0 34rpx;
  height: 76rpx;
  line-height: 76rpx;
  border: none;
  border-radius: 999rpx;
  background: #18181b;
  color: #ffffff;
  font-size: 24rpx;
  font-weight: 700;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 70rpx 30rpx 30rpx;
  text-align: center;
}

.empty-art {
  position: relative;
  width: 180rpx;
  height: 180rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 24rpx;
}

.empty-ring {
  position: absolute;
  border-radius: 50%;
  border: 2rpx solid #ece9ff;
}

.empty-ring--outer {
  width: 180rpx;
  height: 180rpx;
  background: radial-gradient(circle at 50% 45%, #ffffff 0%, #f7f5ff 70%);
}

.empty-ring--inner {
  width: 112rpx;
  height: 112rpx;
  background: #ffffff;
  border-color: #e7e2ff;
}

.empty-spark {
  position: relative;
  z-index: 1;
  font-size: 48rpx;
  color: #6d5bd0;
}

.empty-title {
  font-size: 34rpx;
  font-weight: 800;
  color: #18181b;
}

.empty-text {
  max-width: 520rpx;
  margin-top: 8rpx;
  font-size: 23rpx;
  line-height: 1.55;
  color: #71717a;
}

.empty-actions {
  display: flex;
  gap: 12rpx;
  margin-top: 26rpx;
}

.empty-primary,
.empty-secondary {
  margin: 0;
  height: 84rpx;
  line-height: 84rpx;
  padding: 0 28rpx;
  border: none;
  border-radius: 22rpx;
  font-size: 24rpx;
  font-weight: 800;
}

.empty-primary {
  background: linear-gradient(135deg, #e63946 0%, #ff6b5e 100%);
  color: #ffffff;
  box-shadow: 0 10rpx 22rpx rgba(230, 57, 70, 0.22);
}

.empty-secondary {
  background: #ffffff;
  color: #3f3f46;
  border: 1rpx solid #ececef;
}

.inbox-footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8rpx;
  padding: 12rpx 0 8rpx;
}

.footer-link {
  display: flex;
  align-items: center;
  gap: 6rpx;
  font-size: 21rpx;
  font-weight: 600;
  color: #71717a;
}

.footer-note {
  font-size: 18rpx;
  color: #71717a;
}

.dm-search-box {
  display: flex;
  align-items: center;
  gap: 12rpx;
  height: 80rpx;
  padding: 0 20rpx;
  border-radius: 20rpx;
  background: #f7f7f9;
  border: 1rpx solid #efeff1;
  box-sizing: border-box;
}

.dm-search-input {
  flex: 1;
  min-width: 0;
  font-size: 24rpx;
  color: #18181b;
}

.dm-results {
  max-height: 56vh;
}

.dm-state {
  padding: 32rpx 12rpx;
  text-align: center;
  font-size: 22rpx;
  line-height: 1.45;
  color: #71717a;
}

.dm-state--error {
  color: #b91c1c;
}

.dm-result-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 14rpx 4rpx;
  border-bottom: 1rpx solid #f6f6f7;
}

.dm-result-row:last-child {
  border-bottom: none;
}

.dm-result-row:active {
  background: #fafafa;
}

.dm-result-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.dm-result-name {
  font-size: 25rpx;
  font-weight: 700;
  color: #27272a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dm-result-meta {
  font-size: 19rpx;
  color: #71717a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dm-result-action {
  flex-shrink: 0;
  padding: 8rpx 16rpx;
  border-radius: 999rpx;
  background: #f5f3ff;
  color: #5b4bd6;
  font-size: 19rpx;
  font-weight: 800;
}

.inbox-page :deep(button::after) {
  border: none;
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
