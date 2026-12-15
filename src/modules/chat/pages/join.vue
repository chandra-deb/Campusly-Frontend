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
      <view class="back-btn" @click="goInbox">
        <up-icon name="arrow-left" color="#18181b" size="20" />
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
        <ChatAvatar :name="preview.groupName" :seed="preview.conversationId" :size="128" group ring />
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
          <view class="assistant-mark">✦</view>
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
          <up-icon name="share" color="#ffffff" size="28" />
        </view>
        <text class="entry-title">Join with an invite link</text>
        <text class="entry-text">
          Paste the link a group leader shared with you. We’ll show you the group before you join.
        </text>
        <textarea
          v-model="input"
          class="invite-input"
          placeholder="Paste invite link or code"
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
@import '@/styles/design-tokens.scss';

.join-page {
  font-family: $font-family;
  -webkit-font-smoothing: antialiased;
  min-height: 100vh;
  padding: calc(20rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 32rpx
    calc(36rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background:
    radial-gradient(circle at 15% 8%, #fff1f1 0%, transparent 45%),
    radial-gradient(circle at 90% 0%, #f5f1ff 0%, transparent 40%),
    #f7f7f9;
  box-sizing: border-box;
}

.join-top {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 22rpx;
}

.back-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68rpx;
  height: 68rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #ffffff;
  border: 1rpx solid #efeff1;
}

.top-title {
  flex: 1;
  text-align: center;
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
}

.header-spacer {
  width: 68rpx;
}

.join-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20rpx;
}

.join-card {
  width: 100%;
  max-width: 620rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14rpx;
  padding: 34rpx 28rpx 30rpx;
  border-radius: 32rpx;
  background: #ffffff;
  border: 1rpx solid #efeff1;
  box-shadow: 0 24rpx 60rpx rgba(24, 24, 27, 0.09);
  box-sizing: border-box;
}

.join-card--loading {
  gap: 18rpx;
}

.skeleton-avatar {
  width: 128rpx;
  height: 128rpx;
  border-radius: 40rpx;
  background: #f0f0f2;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-line {
  width: 72%;
  height: 20rpx;
  border-radius: 8rpx;
  background: #f0f0f2;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-line--title {
  width: 48%;
  height: 30rpx;
}

.skeleton-line--short {
  width: 40%;
}

.skeleton-button {
  width: 100%;
  height: 92rpx;
  margin-top: 18rpx;
  border-radius: 22rpx;
  background: #f0f0f2;
  animation: shimmer 1.2s ease-in-out infinite;
}

.join-badge {
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 6rpx 12rpx;
  border-radius: 999rpx;
  background: #f5f3ff;
  color: #6d5bd0;
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.8rpx;
  text-transform: uppercase;
}

.join-badge-spark {
  font-size: 15rpx;
}

.join-name {
  text-align: center;
  font-size: 40rpx;
  line-height: 1.2;
  font-weight: 800;
  color: #18181b;
}

.join-description {
  text-align: center;
  font-size: 22rpx;
  line-height: 1.5;
  color: #71717a;
}

.join-stats {
  display: flex;
  align-items: center;
  gap: 18rpx;
  margin-top: 4rpx;
  padding: 12rpx 22rpx;
  border-radius: 18rpx;
  background: #fafafa;
}

.join-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2rpx;
}

.join-stat-value {
  font-size: 26rpx;
  font-weight: 800;
  color: #18181b;
}

.join-stat-label {
  font-size: 17rpx;
  color: #71717a;
}

.join-divider {
  width: 1rpx;
  height: 32rpx;
  background: #ececef;
}

.join-activities {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.join-activity {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 12rpx 14rpx;
  border-radius: 14rpx;
  background: #fafafa;
}

.join-activity-icon {
  font-size: 18rpx;
  color: #71717a;
}

.join-activity-title {
  font-size: 21rpx;
  font-weight: 600;
  color: #52525b;
}

.join-leaders {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2rpx;
}

.join-leaders-label {
  font-size: 17rpx;
  letter-spacing: 0.7rpx;
  text-transform: uppercase;
  color: #71717a;
}

.join-leaders-value {
  font-size: 21rpx;
  color: #52525b;
}

.join-assistant-note {
  display: flex;
  align-items: flex-start;
  gap: 10rpx;
  width: 100%;
  padding: 14rpx 16rpx;
  border-radius: 16rpx;
  background: #fbfaff;
  border: 1rpx solid #ece7ff;
}

.assistant-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34rpx;
  height: 34rpx;
  flex-shrink: 0;
  border-radius: 10rpx;
  background: #ede9fe;
  color: #6d5bd0;
  font-size: 16rpx;
}

.assistant-note-text {
  flex: 1;
  font-size: 19rpx;
  line-height: 1.4;
  color: #6d5bd0;
}

.join-error {
  width: 100%;
  padding: 14rpx 16rpx;
  border-radius: 14rpx;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 21rpx;
  line-height: 1.4;
}

.join-page :deep(button::after) {
  border: none;
}

.join-btn,
.join-ghost {
  width: 100%;
  margin: 0;
  height: 92rpx;
  line-height: 92rpx;
  border: none;
  border-radius: 22rpx;
  font-size: 26rpx;
  font-weight: 800;
}

.join-btn {
  margin-top: 4rpx;
  background: linear-gradient(135deg, #e63946 0%, #ff6b5e 100%);
  color: #ffffff;
  box-shadow: 0 12rpx 28rpx rgba(230, 57, 70, 0.24);
}

.join-btn[disabled] {
  opacity: 0.5;
  box-shadow: none;
}

.join-ghost {
  height: 80rpx;
  line-height: 80rpx;
  background: transparent;
  color: #71717a;
  font-size: 23rpx;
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
  width: 104rpx;
  height: 104rpx;
  border-radius: 32rpx;
  background: linear-gradient(145deg, #e63946 0%, #ff8c42 100%);
  box-shadow: 0 14rpx 28rpx rgba(230, 57, 70, 0.24);
}

.entry-title {
  text-align: center;
  font-size: 34rpx;
  font-weight: 800;
  color: #18181b;
}

.entry-text {
  text-align: center;
  font-size: 22rpx;
  line-height: 1.5;
  color: #71717a;
}

.invite-input {
  width: 100%;
  min-height: 120rpx;
  padding: 18rpx;
  border-radius: 16rpx;
  background: #fafafa;
  border: 1rpx solid #efeff1;
  font-size: 23rpx;
  line-height: 1.4;
  color: #18181b;
  box-sizing: border-box;
}

.demo-note {
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding: 8rpx 12rpx;
  font-size: 18rpx;
  color: #71717a;
  text-align: center;
}

.demo-dot {
  width: 8rpx;
  height: 8rpx;
  border-radius: 50%;
  background: #d4d4d8;
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
