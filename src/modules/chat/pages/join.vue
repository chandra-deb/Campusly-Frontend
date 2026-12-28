<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import type { ChatInvitePreview } from '../models/chat.types';
import { getChatRepository } from '../data/chat.repository';
import { CHAT_DATA_SOURCE } from '../data/chat.config';
import ChatAvatar from '../components/chat-avatar.vue';

const repo = getChatRepository();
const isMock = CHAT_DATA_SOURCE === 'mock';

const token = ref('');
const input = ref('');
const preview = ref<ChatInvitePreview | null>(null);
const loading = ref(false);
const joining = ref(false);
const errorMessage = ref('');

const canJoin = computed(() => Boolean(preview.value) && !joining.value);
const joinLabel = computed(() => {
  if (joining.value) return preview.value?.alreadyMember ? 'Opening…' : 'Joining…';
  return preview.value?.alreadyMember ? 'Open group' : 'Join group';
});

function extractToken(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  const match = /(?:token|invite|code)=([^&#\s]+)/i.exec(raw);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]).trim();
    } catch {
      return match[1].trim();
    }
  }
  if (raw.includes('://') || raw.includes('/') || raw.includes('?') || raw.includes('#')) {
    const trimmed = raw.replace(/[?#].*$/, '').replace(/\/+$/, '');
    const segment = trimmed.slice(trimmed.lastIndexOf('/') + 1);
    if (segment) return segment;
  }
  return raw;
}

async function loadPreview(value: string) {
  const resolved = extractToken(value);
  token.value = resolved;
  errorMessage.value = '';
  preview.value = null;
  if (!resolved) {
    errorMessage.value = 'Paste an invite link or code to see the group.';
    return;
  }
  loading.value = true;
  try {
    const result = await repo.getInvitePreview(resolved);
    if (!result) {
      errorMessage.value = 'This invite link is no longer valid.';
      return;
    }
    preview.value = result;
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not load this invitation.';
  } finally {
    loading.value = false;
  }
}

async function join() {
  if (!preview.value || joining.value) return;
  joining.value = true;
  errorMessage.value = '';
  try {
    const conversation = await repo.joinGroup(preview.value.token);
    uni.showToast({
      title: preview.value.alreadyMember ? 'Opening group' : 'Joined',
      icon: 'success',
    });
    setTimeout(() => {
      uni.redirectTo({
        url: `${toPageUrl(APP_ROUTES.CHAT_ROOM)}?conversationId=${encodeURIComponent(
          conversation.id,
        )}`,
      });
    }, 350);
  } catch (error) {
    errorMessage.value =
      error instanceof Error ? error.message : 'Could not join this group.';
  } finally {
    joining.value = false;
  }
}

function submitCode() {
  void loadPreview(input.value);
}

function goInbox() {
  uni.reLaunch({ url: toPageUrl(APP_ROUTES.CHAT_INBOX) });
}

onLoad((query) => {
  const initial = String(query?.token ?? query?.inviteId ?? '');
  if (initial) {
    input.value = initial;
    void loadPreview(initial);
  }
});
</script>

<template>
  <view class="join-page">
    <view class="join-top">
      <view
        class="back-btn"
        role="button"
        tabindex="0"
        aria-label="Back to messages"
        @click="goInbox"
        @keydown.enter.prevent="goInbox"
        @keydown.space.prevent="goInbox"
      >
        <up-icon name="arrow-left" color="#1C1917" size="20" />
      </view>
      <text class="top-title">Join a group</text>
      <view class="header-spacer" />
    </view>

    <view class="join-content">
      <view v-if="loading" class="join-card join-card--loading">
        <view class="skeleton-avatar" />
        <view class="skeleton-line skeleton-line--title" />
        <view class="skeleton-line" />
        <view class="skeleton-line skeleton-line--short" />
        <view class="skeleton-button" />
      </view>

      <view v-else-if="preview" class="join-card">
        <view class="join-badge">
          <text class="join-badge-spark">✦</text>
          <text>Invitation</text>
        </view>
        <ChatAvatar :name="preview.groupName" :seed="preview.conversationId" :size="44" group />
        <text class="join-name">{{ preview.groupName }}</text>
        <text v-if="preview.description" class="join-description">{{ preview.description }}</text>

        <view class="join-stats">
          <view class="join-stat">
            <text class="join-stat-value">{{ preview.memberCount }}</text>
            <text class="join-stat-label">{{ preview.memberCount === 1 ? 'member' : 'members' }}</text>
          </view>
          <!-- TODO(F8): re-enable activity capacity stat when activity-linked groups return -->
          <template v-if="isMock">
            <view class="join-divider" />
            <view class="join-stat">
              <text class="join-stat-value">{{ preview.activityTitles.length }}</text>
              <text class="join-stat-label">{{ preview.activityTitles.length === 1 ? 'activity' : 'activities' }}</text>
            </view>
          </template>
          <!-- TODO(F8): re-enable assistant capacity stat when AI consumer ships -->
          <template v-if="isMock">
            <view class="join-divider" />
            <view class="join-stat">
              <text class="join-stat-value">✦</text>
              <text class="join-stat-label">assistant</text>
            </view>
          </template>
        </view>

        <view v-if="preview.activityTitles.length" class="join-activities">
          <view v-for="title in preview.activityTitles" :key="title" class="join-activity">
            <text class="join-activity-icon">◎</text>
            <text class="join-activity-title">{{ title }}</text>
          </view>
        </view>

        <view v-if="preview.leaderNames.length" class="join-leaders">
          <text class="join-leaders-label">Led by</text>
          <text class="join-leaders-value">{{ preview.leaderNames.join(' · ') }}</text>
        </view>

        <!-- TODO(F8): re-enable assistant explainer when AI consumer ships -->
        <view v-if="isMock" class="join-assistant-note">
          <ChatAvatar name="Campusly Assistant" :size="30" agent />
          <text class="assistant-note-text">
            The group assistant answers activity questions and passes anything else to its leaders.
          </text>
        </view>

        <view v-if="errorMessage" class="join-error">{{ errorMessage }}</view>

        <button class="join-btn" :disabled="!canJoin" @click="join">
          {{ joinLabel }}
        </button>
        <button class="join-ghost" @click="goInbox">Not now</button>
      </view>

      <view v-else class="join-card join-card--entry">
        <view class="entry-mark">
          <up-icon name="share" color="#FFFFFF" size="28" />
        </view>
        <text class="entry-title">Join with an invite link</text>
        <text class="entry-text">
          Paste the link a group leader shared with you. We’ll show you the group before you join.
        </text>
        <textarea
          v-model="input"
          class="invite-input"
          placeholder="Paste invite link or code"
          placeholder-class="invite-placeholder"
          :maxlength="300"
          auto-height
          :show-confirm-bar="false"
        />
        <view v-if="errorMessage" class="join-error">{{ errorMessage }}</view>
        <button class="join-btn" :disabled="!input.trim()" @click="submitCode">Preview group</button>
        <button class="join-ghost" @click="goInbox">Back to messages</button>
      </view>

      <!-- TODO(F8): remove demo invite hints once live engine invites are the default -->
      <view v-if="isMock" class="demo-note">
        <text class="demo-dot" />
        <text>Demo invite links: code-sprint-26 · cess-members · tech-team</text>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.join-page {
  @include chat-theme;
  min-height: 100vh;
  padding: 0 0 var(--app-safe-bottom, env(safe-area-inset-bottom, 0px));
  background: $chat-page;
  box-sizing: border-box;
}

.join-page :deep(button::after) {
  border: none;
}

.join-top {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: calc(12px + var(--app-safe-top, env(safe-area-inset-top, 0px))) 16px 12px;
  margin-bottom: 12px;
  background: $chat-header-apricot;
  border-bottom: 1px solid $chat-apricot-border;
  box-sizing: border-box;
}

.back-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid $chat-peach-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.top-title {
  flex: 1;
  text-align: center;
  font-size: $chat-text-title;
  line-height: $chat-text-title-line;
  font-weight: 800;
  letter-spacing: -0.025em;
  color: $chat-ink;
}

.header-spacer {
  width: 44px;
}

.join-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 0 16px 24px;
  box-sizing: border-box;
}

.join-card {
  width: 100%;
  max-width: 520px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 20px 16px 16px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: $chat-elev-flat;
  box-sizing: border-box;
}

.join-card--loading {
  gap: 12px;
}

.skeleton-avatar {
  width: 44px;
  height: 44px;
  border-radius: 13px;
  background: $chat-soft;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-line {
  width: 72%;
  height: 12px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-line--title {
  width: 48%;
  height: 18px;
}

.skeleton-line--short {
  width: 40%;
}

.skeleton-button {
  width: 100%;
  height: 48px;
  margin-top: 8px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  animation: shimmer 1.2s ease-in-out infinite;
}

.join-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: $chat-radius-pill;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  color: $chat-brand-ink;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.join-badge-spark {
  font-size: $chat-text-meta;
}

.join-name {
  text-align: center;
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: $chat-ink;
}

.join-description {
  text-align: center;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-muted;
}

.join-stats {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-top: 2px;
  padding: 8px 14px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-divider;
}

.join-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}

.join-stat-value {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
}

.join-stat-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.join-divider {
  width: 1px;
  height: 24px;
  background: $chat-border;
}

.join-activities {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.join-activity {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
}

.join-activity-icon {
  font-size: $chat-text-meta;
  color: $chat-muted;
}

.join-activity-title {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
}

.join-leaders {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
}

.join-leaders-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.join-leaders-value {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.join-assistant-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  box-sizing: border-box;
}

.assistant-note-text {
  flex: 1;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.join-error {
  width: 100%;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-err-bg;
  border: 1px solid $chat-err-border;
  color: $chat-err-fg;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  box-sizing: border-box;
}

.join-btn,
.join-ghost {
  width: 100%;
  margin: 0;
  min-height: 48px;
  padding: 0 16px;
  border-radius: $chat-radius-md;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.join-btn {
  margin-top: 2px;
  border: none;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.join-btn[disabled] {
  border: 1px solid $chat-border;
  background: $chat-soft;
  color: $chat-muted;
  text-shadow: none;
  opacity: 1;
  box-shadow: none;
}

.join-ghost {
  min-height: 44px;
  background: $chat-surface;
  border: 1px solid $chat-border;
  color: $chat-ink-secondary;
  font-size: $chat-text-body;
  font-weight: 600;
}

.join-card--entry {
  align-items: stretch;
}

.entry-mark {
  align-self: center;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48px;
  height: 48px;
  border-radius: $chat-radius-md;
  background: $chat-gradient-signature;
  box-shadow: $chat-elev-cta;
}

.entry-title {
  text-align: center;
  font-size: $chat-text-heading;
  line-height: $chat-text-heading-line;
  font-weight: 700;
  letter-spacing: -0.015em;
  color: $chat-ink;
}

.entry-text {
  text-align: center;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-muted;
}

.invite-input {
  width: 100%;
  min-height: 88px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: 1px solid $chat-border;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  color: $chat-ink;
  box-sizing: border-box;
}

.invite-placeholder {
  color: $chat-muted;
}

.demo-note {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
  text-align: center;
}

.demo-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: $chat-border;
  flex-shrink: 0;
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
