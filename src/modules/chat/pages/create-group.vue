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
      <view
        class="back-btn"
        role="button"
        tabindex="0"
        aria-label="Back"
        @click="goBack"
        @keydown.enter.prevent="goBack"
        @keydown.space.prevent="goBack"
      >
        <up-icon name="arrow-left" color="#1C1917" size="20" />
      </view>
      <text class="header-title">Create group</text>
      <view class="header-spacer" />
    </view>

    <scroll-view scroll-y class="create-scroll" :show-scrollbar="false">
      <view class="create-content">
        <view class="preview-card">
          <ChatAvatar :name="name || 'New group'" :seed="name || 'new-group'" :size="44" group gradient />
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
            placeholder-class="text-placeholder"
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
              role="button"
              tabindex="0"
              :aria-label="`${selectedIds.includes(activity.id) ? 'Unselect' : 'Select'} ${activity.title}`"
              @click="toggleActivity(activity.id)"
              @keydown.enter.prevent="toggleActivity(activity.id)"
              @keydown.space.prevent="toggleActivity(activity.id)"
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
                  color="#FFFFFF"
                />
              </view>
            </view>

            <view
              class="assistant-toggle-row"
              :class="{ 'assistant-toggle-row--disabled': !hasSelectedActivities }"
              role="switch"
              tabindex="0"
              :aria-checked="enableAssistant && hasSelectedActivities"
              aria-label="Enable Group Assistant"
              @click="toggleAssistantEnabled"
              @keydown.enter.prevent="toggleAssistantEnabled"
              @keydown.space.prevent="toggleAssistantEnabled"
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
                  role="button"
                  tabindex="0"
                  aria-label="Auto-answer"
                  @click.stop="assistantMode = 'auto'"
                  @keydown.enter.stop.prevent="assistantMode = 'auto'"
                  @keydown.space.stop.prevent="assistantMode = 'auto'"
                >Auto-answer</view>
                <view
                  :class="['mode-chip', { 'mode-chip--active': assistantMode === 'mention_only' }]"
                  role="button"
                  tabindex="0"
                  aria-label="Mention only"
                  @click.stop="assistantMode = 'mention_only'"
                  @keydown.enter.stop.prevent="assistantMode = 'mention_only'"
                  @keydown.space.stop.prevent="assistantMode = 'mention_only'"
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
          <ChatAvatar name="Campusly Assistant" :size="30" agent />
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
@import '@/modules/chat/styles/chat-tokens.scss';

.create-page {
  @include chat-theme;
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background: $chat-page;
  box-sizing: border-box;
}

.create-page :deep(button::after) {
  border: none;
}

.create-header {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  min-height: 60px;
  padding: calc(8px + var(--app-safe-top, env(safe-area-inset-top, 0px))) 16px 8px;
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

.header-title {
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
  flex-shrink: 0;
}

.create-scroll {
  flex: 1;
  min-height: 0;
}

.create-content {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 16px 24px;
  box-sizing: border-box;
}

.preview-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: $chat-elev-flat;
  box-sizing: border-box;
}

.preview-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.preview-name {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: $chat-ink;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.form-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border-radius: $chat-radius-lg;
  background: $chat-surface;
  border: 1px solid $chat-border;
  box-shadow: $chat-elev-flat;
  box-sizing: border-box;
}

.field-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.field-label--spaced {
  margin-top: 8px;
}

.optional {
  font-weight: 500;
  color: $chat-muted;
}

.text-input {
  width: 100%;
  min-height: 44px;
  height: 44px;
  padding: 0 12px;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  border: none;
  box-shadow: inset 0 0 0 1px $chat-border;
  font-family: var(--chat-font);
  font-size: $chat-text-subhead;
  color: $chat-ink;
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

.text-placeholder {
  color: $chat-muted;
}

.text-area {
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

.input-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.field-hint {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.character-count {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.character-count--right {
  align-self: flex-end;
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 2px;
}

.card-title {
  display: block;
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
  margin-bottom: 2px;
}

.selected-count {
  min-width: 22px;
  height: 22px;
  line-height: 22px;
  text-align: center;
  padding: 0 6px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  font-weight: 600;
  box-sizing: border-box;
  @include chat-pill-neutral;
}

.card-head-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.org-guard-hint {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-warn-fg;
}

.activity-option {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 56px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  border: 1px solid $chat-divider;
  background: $chat-surface;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.activity-option--disabled {
  opacity: 0.42;
}

.activity-option--selected {
  background: $chat-blush-subtle;
  border-color: $chat-blush-border;
}

.activity-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  color: $chat-ink-secondary;
  font-size: $chat-text-label;
  border: 1px solid $chat-divider;
}

.activity-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.activity-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.activity-meta {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.activity-check {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1px solid $chat-border;
  background: $chat-surface;
  box-sizing: border-box;
}

.activity-check--on {
  border-color: $chat-brand-red;
  background: $chat-brand-red;
}

.assistant-toggle-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 60px;
  margin-top: 2px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-blush-subtle;
  border: 1px solid $chat-blush-border;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.assistant-toggle-row--disabled {
  opacity: 0.6;
}

.assistant-toggle-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.assistant-toggle-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.assistant-toggle-hint {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.toggle-pill {
  width: 44px;
  height: 26px;
  padding: 2px;
  border-radius: $chat-radius-pill;
  background: $chat-border;
  box-sizing: border-box;
  flex-shrink: 0;
}

.toggle-pill--on {
  background: $chat-gradient-signature;
}

.toggle-knob {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: $chat-surface;
  box-shadow: 0 1px 2px rgba(28, 25, 23, 0.18);
}

.toggle-pill--on .toggle-knob {
  transform: translateX(18px);
}

.assistant-mode-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 2px;
}

.assistant-mode-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-muted;
}

.mode-chips {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.mode-chip {
  @include chat-chip-hit(34px);
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink-secondary;
}

.mode-chip--active {
  color: #FFFFFF;

  &::before {
    background: $chat-gradient-signature;
    border-color: transparent;
  }
}

.activity-loading {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 0;
}

.skeleton-line {
  width: 100%;
  height: 12px;
  border-radius: $chat-radius-sm;
  background: $chat-soft;
  animation: shimmer 1.2s ease-in-out infinite;
}

.skeleton-line--short {
  width: 50%;
}

.activity-empty {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 0;
}

.activity-empty-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.activity-empty-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.assistant-note {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border-radius: $chat-radius-md;
  background: $chat-peach-wash;
  border: 1px solid $chat-blush-border;
  box-sizing: border-box;
}

.assistant-note-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.assistant-note-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.assistant-note-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.summary-note {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-border;
}

.summary-note-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: $chat-muted;
}

.summary-note-value {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-ink-secondary;
}

.creator-note {
  text-align: center;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.create-footer {
  flex-shrink: 0;
  padding: 12px 16px calc(12px + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: $chat-surface;
  border-top: 1px solid $chat-divider;
}

.create-btn {
  width: 100%;
  margin: 0;
  min-height: 48px;
  border: 1px solid $chat-border;
  border-radius: $chat-radius-md;
  background: $chat-soft;
  color: $chat-muted;
  font-family: var(--chat-font);
  font-size: $chat-text-body;
  font-weight: 700;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.create-btn--ready {
  border-color: transparent;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

@keyframes shimmer {
  0%, 100% { opacity: 0.55; }
  50% { opacity: 1; }
}
</style>
