<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import type { AssistantMode, ChatActivity } from '../models/chat.types';
import { getChatRepository } from '../data/chat.repository';
import { CHAT_DATA_SOURCE } from '../data/chat.config';
import { useChatSession } from '../data/chat.session';
import ChatAvatar from '../components/chat-avatar.vue';

const repo = getChatRepository();
const session = useChatSession();
const isMock = CHAT_DATA_SOURCE === 'mock';

const name = ref('');
const description = ref('');
const activities = ref<ChatActivity[]>([]);
const selectedIds = ref<number[]>([]);
const enableAssistant = ref(false);
const assistantMode = ref<AssistantMode>('auto');
const loading = ref(true);
const creating = ref(false);

const canCreate = computed(() => name.value.trim().length >= 2 && !creating.value);
const selectedActivities = computed(() =>
  activities.value.filter((activity) => selectedIds.value.includes(activity.id)),
);
const hasSelectedActivities = computed(() => selectedActivities.value.length > 0);
const selectedOrgKey = computed(() => selectedActivities.value[0]?.orgId ?? '');
const hasOtherOrgActivities = computed(
  () =>
    Boolean(selectedOrgKey.value) &&
    activities.value.some((activity) => activity.orgId !== selectedOrgKey.value),
);
const previewMeta = computed(() => {
  if (enableAssistant.value && hasSelectedActivities.value) {
    return '1 member · Assistant on';
  }
  return '1 member · Group chat';
});

function isOtherOrg(activity: ChatActivity): boolean {
  return Boolean(selectedOrgKey.value) && activity.orgId !== selectedOrgKey.value;
}

function toggleActivity(id: number) {
  if (selectedIds.value.includes(id)) {
    selectedIds.value = selectedIds.value.filter((item) => item !== id);
    if (selectedIds.value.length === 0) {
      enableAssistant.value = false;
      assistantMode.value = 'auto';
    }
    return;
  }
  const activity = activities.value.find((item) => item.id === id);
  if (activity && isOtherOrg(activity)) {
    uni.showToast({ title: 'Same organization only', icon: 'none' });
    return;
  }
  selectedIds.value = [...selectedIds.value, id];
  if (selectedIds.value.length === 1) {
    enableAssistant.value = true;
  }
}

function toggleAssistantEnabled() {
  if (!hasSelectedActivities.value) {
    uni.showToast({ title: 'Pick an activity first', icon: 'none' });
    return;
  }
  enableAssistant.value = !enableAssistant.value;
}

async function load() {
  loading.value = true;
  try {
    activities.value = await repo.listEditableActivities();
  } catch {
    activities.value = [];
  } finally {
    loading.value = false;
  }
}

const pendingClientKey = ref('');
const pendingKeyFingerprint = ref('');

function generateGroupClientKey(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `grp-${ts}-${rand}`;
}

async function create() {
  if (!canCreate.value) return;
  creating.value = true;
  const trimmedName = name.value.trim();
  const trimmedDescription = description.value.trim();
  const activityIds = selectedIds.value.slice();
  const wantsAssistant = activityIds.length > 0 && enableAssistant.value;
  const fingerprint = `${trimmedName}\0${trimmedDescription}\0${activityIds.join(
    ',',
  )}\0${wantsAssistant ? '1' : '0'}\0${assistantMode.value}`;
  if (!pendingClientKey.value || pendingKeyFingerprint.value !== fingerprint) {
    pendingClientKey.value = generateGroupClientKey();
    pendingKeyFingerprint.value = fingerprint;
  }
  try {
    const conversation = await repo.createGroup({
      name: trimmedName,
      description: trimmedDescription,
      activityIds,
      enableAssistant: wantsAssistant,
      assistantMode: assistantMode.value,
      clientKey: pendingClientKey.value,
    });
    pendingClientKey.value = '';
    pendingKeyFingerprint.value = '';
    uni.showToast({ title: 'Group created', icon: 'success' });
    setTimeout(() => {
      uni.redirectTo({
        url: `${toPageUrl(APP_ROUTES.CHAT_ROOM)}?conversationId=${encodeURIComponent(
          conversation.id,
        )}`,
      });
    }, 350);
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : 'Could not create the group',
      icon: 'none',
    });
  } finally {
    creating.value = false;
  }
}

function goBack() {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: toPageUrl(APP_ROUTES.CHAT_INBOX) }),
  });
}

onMounted(load);
</script>

<template>
  <view class="create-page">
    <view class="create-header">
      <view class="back-btn" @click="goBack">
        <up-icon name="arrow-left" color="#18181b" size="20" />
      </view>
      <text class="header-title">New group</text>
      <view class="header-spacer" />
    </view>

    <scroll-view scroll-y class="create-scroll" :show-scrollbar="false">
      <view class="create-content">
        <view class="preview-card">
          <ChatAvatar :name="name || 'New group'" :seed="name || 'new-group'" :size="108" group ring />
          <view class="preview-copy">
            <text class="preview-name">{{ name.trim() || 'Your group name' }}</text>
            <text class="preview-meta">{{ previewMeta }}</text>
          </view>
        </view>

        <view class="form-card">
          <text class="field-label">Group name</text>
          <input
            v-model="name"
            class="text-input"
            placeholder="e.g. Code Sprint 2026"
            :maxlength="60"
            confirm-type="next"
          />
          <view class="input-meta-row">
            <text class="field-hint">This is what members see in Messages.</text>
            <text class="character-count">{{ name.length }}/60</text>
          </view>

          <text class="field-label field-label--spaced">Description <text class="optional">(optional)</text></text>
          <textarea
            v-model="description"
            class="text-area"
            placeholder="What is this group for?"
            :maxlength="240"
            auto-height
            :show-confirm-bar="false"
          />
          <text class="character-count character-count--right">{{ description.length }}/240</text>
        </view>

        <view v-if="isMock || loading || activities.length > 0" class="form-card">
          <view class="card-head">
            <view class="card-head-copy">
              <text class="card-title">Link activities</text>
              <text class="field-hint">Optional. The assistant can answer from their details.</text>
            </view>
            <text v-if="selectedIds.length" class="selected-count">{{ selectedIds.length }}</text>
          </view>
          <text v-if="hasOtherOrgActivities" class="org-guard-hint">Same organization only</text>

          <view v-if="loading" class="activity-loading">
            <view class="skeleton-line" />
            <view class="skeleton-line skeleton-line--short" />
          </view>
          <template v-else-if="activities.length">
            <view
              v-for="activity in activities"
              :key="activity.id"
              class="activity-option"
              :class="{
                'activity-option--selected': selectedIds.includes(activity.id),
                'activity-option--disabled': isOtherOrg(activity),
              }"
              @click="toggleActivity(activity.id)"
            >
              <view class="activity-icon">◎</view>
              <view class="activity-copy">
                <text class="activity-title">{{ activity.title }}</text>
                <text class="activity-meta">{{ activity.dateLabel }} · {{ activity.venue }}</text>
              </view>
              <view :class="['activity-check', { 'activity-check--on': selectedIds.includes(activity.id) }]">
                <up-icon
                  v-if="selectedIds.includes(activity.id)"
                  name="checkmark"
                  size="13"
                  color="#ffffff"
                />
              </view>
            </view>

            <view
              class="assistant-toggle-row"
              :class="{ 'assistant-toggle-row--disabled': !hasSelectedActivities }"
              @click="toggleAssistantEnabled"
            >
              <view class="assistant-toggle-copy">
                <text class="assistant-toggle-title">Enable Group Assistant</text>
                <text class="assistant-toggle-hint">
                  {{
                    hasSelectedActivities
                      ? 'Answers from the linked activity details and what leaders say.'
                      : 'Pick at least one activity to enable the assistant.'
                  }}
                </text>
              </view>
              <view
                :class="[
                  'toggle-pill',
                  { 'toggle-pill--on': enableAssistant && hasSelectedActivities },
                ]"
              >
                <view class="toggle-knob" />
              </view>
            </view>

            <view v-if="enableAssistant && hasSelectedActivities" class="assistant-mode-row">
              <text class="assistant-mode-label">Mode</text>
              <view class="mode-chips">
                <view
                  :class="['mode-chip', { 'mode-chip--active': assistantMode === 'auto' }]"
                  @click.stop="assistantMode = 'auto'"
                >Auto-answer</view>
                <view
                  :class="['mode-chip', { 'mode-chip--active': assistantMode === 'mention_only' }]"
                  @click.stop="assistantMode = 'mention_only'"
                >Mention only</view>
              </view>
            </view>
          </template>
          <view v-else class="activity-empty">
            <text class="activity-empty-title">No activities you can edit</text>
            <text class="activity-empty-text">
              You can still create the group. An organizer can link activities later.
            </text>
          </view>
        </view>

        <view v-if="enableAssistant && hasSelectedActivities" class="assistant-note">
          <view class="assistant-note-mark">✦</view>
          <view class="assistant-note-copy">
            <text class="assistant-note-title">The assistant joins automatically</text>
            <text class="assistant-note-text">
              It answers activity questions from the details you link and from what leaders say in the group.
            </text>
          </view>
        </view>

        <view v-if="selectedActivities.length" class="summary-note">
          <text class="summary-note-label">Linked to</text>
          <text class="summary-note-value">
            {{ selectedActivities.map((activity) => activity.title).join(' · ') }}
          </text>
        </view>

        <text class="creator-note">
          You’ll be the first leader. You can add more leaders from group info.
        </text>
      </view>
    </scroll-view>

    <view class="create-footer">
      <button
        :class="['create-btn', { 'create-btn--ready': canCreate }]"
        :disabled="!canCreate"
        @click="create"
      >
        {{ creating ? 'Creating…' : 'Create group' }}
      </button>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.create-page {
  font-family: $font-family;
  -webkit-font-smoothing: antialiased;
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  padding-top: var(--app-safe-top, env(safe-area-inset-top, 0px));
  background: #f7f7f9;
  box-sizing: border-box;
}

.create-header {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
  padding: 18rpx 24rpx;
  background: #ffffff;
  border-bottom: 1rpx solid #efeff1;
}

.back-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 64rpx;
  height: 64rpx;
  flex-shrink: 0;
  border-radius: 50%;
  background: #f4f4f5;
}

.header-title {
  flex: 1;
  text-align: center;
  font-size: 30rpx;
  font-weight: 800;
  color: #18181b;
}

.header-spacer {
  width: 64rpx;
  flex-shrink: 0;
}

.create-scroll {
  flex: 1;
  min-height: 0;
}

.create-content {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  padding: 24rpx 28rpx 36rpx;
}

.preview-card {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 24rpx;
  border-radius: 26rpx;
  background: linear-gradient(145deg, #ffffff 0%, #fffafa 100%);
  border: 1rpx solid #f3e7e7;
  box-shadow: 0 12rpx 28rpx rgba(24, 24, 27, 0.05);
}

.preview-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.preview-name {
  font-size: 30rpx;
  font-weight: 800;
  color: #18181b;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-meta {
  font-size: 20rpx;
  color: #71717a;
}

.form-card {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 24rpx;
  border-radius: 24rpx;
  background: #ffffff;
  border: 1rpx solid #efeff1;
  box-shadow: 0 10rpx 24rpx rgba(24, 24, 27, 0.04);
}

.field-label {
  font-size: 23rpx;
  font-weight: 800;
  color: #3f3f46;
}

.field-label--spaced {
  margin-top: 18rpx;
}

.optional {
  font-size: 19rpx;
  font-weight: 500;
  color: #71717a;
}

.text-input {
  width: 100%;
  height: 80rpx;
  padding: 0 20rpx;
  border-radius: 16rpx;
  background: #fafafa;
  border: 1rpx solid #efeff1;
  font-size: 26rpx;
  color: #18181b;
  box-sizing: border-box;
}

.text-input :deep(.uni-input-wrapper) {
  display: flex;
  align-items: center;
  width: 100%;
  height: 100%;
}

.text-input :deep(.uni-input-input) {
  width: 100%;
  height: 100%;
  line-height: 1.4;
}

.text-area {
  width: 100%;
  min-height: 140rpx;
  padding: 18rpx 20rpx;
  border-radius: 16rpx;
  background: #fafafa;
  border: 1rpx solid #efeff1;
  font-size: 26rpx;
  line-height: 1.5;
  color: #18181b;
  box-sizing: border-box;
}

.text-area {
  min-height: 140rpx;
}

.input-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.field-hint {
  font-size: 19rpx;
  line-height: 1.4;
  color: #71717a;
}

.character-count {
  font-size: 18rpx;
  color: #71717a;
}

.character-count--right {
  align-self: flex-end;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14rpx;
  margin-bottom: 4rpx;
}

.card-title {
  display: block;
  font-size: 25rpx;
  font-weight: 800;
  color: #27272a;
  margin-bottom: 2rpx;
}

.selected-count {
  min-width: 34rpx;
  height: 34rpx;
  line-height: 34rpx;
  text-align: center;
  padding: 0 8rpx;
  border-radius: 999rpx;
  background: #ede9fe;
  color: #5b4bd6;
  font-size: 18rpx;
  font-weight: 800;
  box-sizing: border-box;
}

.card-head-copy {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.org-guard-hint {
  font-size: 19rpx;
  font-weight: 700;
  color: #b45309;
}

.activity-option--disabled {
  opacity: 0.42;
}

.assistant-toggle-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-top: 6rpx;
  padding: 18rpx;
  border-radius: 18rpx;
  background: #fbfaff;
  border: 1rpx solid #ece7ff;
}

.assistant-toggle-row--disabled {
  opacity: 0.6;
}

.assistant-toggle-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3rpx;
  min-width: 0;
}

.assistant-toggle-title {
  font-size: 23rpx;
  font-weight: 800;
  color: #3b2f86;
}

.assistant-toggle-hint {
  font-size: 19rpx;
  line-height: 1.4;
  color: #71717a;
}

.toggle-pill {
  width: 76rpx;
  height: 44rpx;
  padding: 4rpx;
  border-radius: 999rpx;
  background: #d4d4d8;
  box-sizing: border-box;
  flex-shrink: 0;
}

.toggle-pill--on {
  background: #6d5bd0;
}

.toggle-knob {
  width: 36rpx;
  height: 36rpx;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 2rpx 6rpx rgba(24, 24, 27, 0.18);
}

.toggle-pill--on .toggle-knob {
  transform: translateX(32rpx);
}

.assistant-mode-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding-top: 4rpx;
}

.assistant-mode-label {
  font-size: 19rpx;
  font-weight: 700;
  color: #71717a;
}

.mode-chips {
  display: flex;
  gap: 8rpx;
  flex-wrap: wrap;
}

.mode-chip {
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  background: #f4f4f5;
  color: #52525b;
  font-size: 19rpx;
  font-weight: 700;
}

.mode-chip--active {
  background: #ede9fe;
  color: #5b4bd6;
}

.activity-option {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 16rpx;
  border-radius: 18rpx;
  border: 2rpx solid transparent;
  background: #fafafa;
}

.activity-option--selected {
  background: #fbfaff;
  border-color: #e2d9ff;
}

.activity-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 48rpx;
  height: 48rpx;
  flex-shrink: 0;
  border-radius: 14rpx;
  background: #ffffff;
  color: #52525b;
  font-size: 22rpx;
  border: 1rpx solid #efeff1;
}

.activity-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.activity-title {
  font-size: 23rpx;
  font-weight: 700;
  color: #27272a;
}

.activity-meta {
  font-size: 19rpx;
  color: #71717a;
}

.activity-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 38rpx;
  height: 38rpx;
  flex-shrink: 0;
  border-radius: 50%;
  border: 2rpx solid #d4d4d8;
  background: #ffffff;
}

.activity-check--on {
  border-color: #6d5bd0;
  background: #6d5bd0;
}

.activity-loading {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 10rpx 0;
}

.skeleton-line {
  width: 100%;
  height: 18rpx;
  border-radius: 8rpx;
  background: #f0f0f2;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-line--short {
  width: 50%;
}

.activity-empty {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 8rpx 0;
}

.activity-empty-title {
  font-size: 23rpx;
  font-weight: 700;
  color: #3f3f46;
}

.activity-empty-text {
  font-size: 20rpx;
  line-height: 1.4;
  color: #71717a;
}

.assistant-note {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  padding: 20rpx;
  border-radius: 22rpx;
  background: #fbfaff;
  border: 1rpx solid #ece7ff;
}

.assistant-note-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44rpx;
  height: 44rpx;
  flex-shrink: 0;
  border-radius: 14rpx;
  background: #ede9fe;
  color: #6d5bd0;
  font-size: 20rpx;
}

.assistant-note-copy {
  display: flex;
  flex-direction: column;
  gap: 3rpx;
}

.assistant-note-title {
  font-size: 23rpx;
  font-weight: 800;
  color: #3b2f86;
}

.assistant-note-text {
  font-size: 20rpx;
  line-height: 1.4;
  color: #8b7cf6;
}

.summary-note {
  display: flex;
  flex-direction: column;
  gap: 3rpx;
  padding: 16rpx 18rpx;
  border-radius: 16rpx;
  background: #ffffff;
  border: 1rpx solid #efeff1;
}

.summary-note-label {
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.8rpx;
  text-transform: uppercase;
  color: #71717a;
}

.summary-note-value {
  font-size: 21rpx;
  line-height: 1.4;
  color: #52525b;
}

.creator-note {
  text-align: center;
  font-size: 19rpx;
  line-height: 1.4;
  color: #71717a;
}

.create-footer {
  flex-shrink: 0;
  padding: 16rpx 28rpx calc(16rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: #ffffff;
  border-top: 1rpx solid #efeff1;
}

.create-btn {
  margin: 0;
  height: 92rpx;
  line-height: 92rpx;
  border: none;
  border-radius: 24rpx;
  background: #ececef;
  color: #71717a;
  font-size: 27rpx;
  font-weight: 800;
}

.create-btn--ready {
  background: linear-gradient(135deg, #e63946 0%, #ff6b5e 100%);
  color: #ffffff;
  box-shadow: 0 12rpx 26rpx rgba(230, 57, 70, 0.24);
}

.create-page :deep(button::after) {
  border: none;
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
