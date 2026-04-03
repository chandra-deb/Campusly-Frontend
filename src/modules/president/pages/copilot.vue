<script setup lang="ts">
import { computed, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import {
  PRESIDENT_COPILOT_QUICK_PROMPTS,
  cancelPresidentCopilotAction,
  confirmPresidentCopilotAction,
  createPresidentCopilotSession,
  listPresidentCopilotSessions,
  sendPresidentCopilotMessage,
} from '@/app/data/api/president-copilot.api';
import type {
  PresidentCopilotPendingAction,
  PresidentCopilotScope,
  PresidentCopilotSession,
  PresidentCopilotTimelineItem,
} from '@/app/data/models/president-copilot.models';
import { formatDateTime } from '@/app/core/utils/formatters';
import { useAuthStore } from '@/app/store/auth.store';

const authStore = useAuthStore();

const isLoading = ref(false);
const isSending = ref(false);
const errorMessage = ref('');
const composer = ref('');
const sessions = ref<PresidentCopilotSession[]>([]);
const activeSessionId = ref('');

const presidentOrg = computed(() =>
  authStore.user.value?.organization_roles.find((role) => role.role === 'PRESIDENT' && role.is_active) ?? null,
);

const copilotScope = computed<PresidentCopilotScope | null>(() => {
  if (!authStore.user.value || !presidentOrg.value) {
    return null;
  }

  return {
    userId: authStore.user.value.id,
    orgId: presidentOrg.value.org_id,
    orgName: presidentOrg.value.org_name,
    userName: authStore.user.value.name || 'President',
  };
});

const activeSession = computed(() =>
  sessions.value.find((session) => session.id === activeSessionId.value) ?? sessions.value[0] ?? null,
);

const timeline = computed<PresidentCopilotTimelineItem[]>(() => activeSession.value?.timeline ?? []);
const quickPrompts = PRESIDENT_COPILOT_QUICK_PROMPTS;

const pendingActions = computed(() =>
  timeline.value.filter((item): item is PresidentCopilotPendingAction => item.kind === 'action' && item.status === 'pending'),
);

const sessionStats = computed(() => ({
  totalSessions: sessions.value.length,
  totalPendingActions: pendingActions.value.length,
  lastUpdated: activeSession.value?.updatedAt ?? null,
}));

function syncSession(session: PresidentCopilotSession) {
  sessions.value = [
    session,
    ...sessions.value.filter((entry) => entry.id !== session.id),
  ].sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
  activeSessionId.value = session.id;
}

async function ensurePresidentContext() {
  if (!authStore.user.value && authStore.isAuthenticated.value) {
    await authStore.hydrateSessionFromServer();
  }
}

async function loadSessions(createIfMissing = true) {
  const scope = copilotScope.value;

  if (!scope || isLoading.value) {
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    const sessionList = await listPresidentCopilotSessions(scope);

    if (!sessionList.length && createIfMissing) {
      const created = await createPresidentCopilotSession(scope);
      sessions.value = [created];
      activeSessionId.value = created.id;
      return;
    }

    sessions.value = sessionList;
    if (!activeSessionId.value || !sessionList.some((session) => session.id === activeSessionId.value)) {
      activeSessionId.value = sessionList[0]?.id ?? '';
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load President Copilot.';
  } finally {
    isLoading.value = false;
  }
}

async function initialize() {
  await ensurePresidentContext();
  await loadSessions();
}

async function startNewChat() {
  const scope = copilotScope.value;
  if (!scope || isSending.value) {
    return;
  }

  isSending.value = true;
  errorMessage.value = '';

  try {
    const session = await createPresidentCopilotSession(scope);
    syncSession(session);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to start a new Copilot chat.';
  } finally {
    isSending.value = false;
  }
}

function selectSession(sessionId: string) {
  activeSessionId.value = sessionId;
}

async function submitPrompt(promptText = composer.value) {
  const scope = copilotScope.value;
  const text = promptText.trim();

  if (!scope || !text || isSending.value) {
    return;
  }

  isSending.value = true;
  errorMessage.value = '';

  try {
    let sessionId = activeSession.value?.id ?? '';

    if (!sessionId) {
      const created = await createPresidentCopilotSession(scope);
      syncSession(created);
      sessionId = created.id;
    }

    const session = await sendPresidentCopilotMessage(scope, {
      sessionId,
      text,
    });

    syncSession(session);
    composer.value = '';
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Copilot could not process that request.';
  } finally {
    isSending.value = false;
  }
}

async function confirmAction(actionId: string) {
  const scope = copilotScope.value;
  const sessionId = activeSession.value?.id;

  if (!scope || !sessionId || isSending.value) {
    return;
  }

  isSending.value = true;
  errorMessage.value = '';

  try {
    const session = await confirmPresidentCopilotAction(scope, {
      sessionId,
      actionId,
    });
    syncSession(session);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Copilot could not confirm that action.';
  } finally {
    isSending.value = false;
  }
}

async function cancelAction(actionId: string) {
  const scope = copilotScope.value;
  const sessionId = activeSession.value?.id;

  if (!scope || !sessionId || isSending.value) {
    return;
  }

  isSending.value = true;
  errorMessage.value = '';

  try {
    const session = await cancelPresidentCopilotAction(scope, {
      sessionId,
      actionId,
    });
    syncSession(session);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Copilot could not cancel that action.';
  } finally {
    isSending.value = false;
  }
}

function handleQuickPrompt(prompt: string) {
  composer.value = prompt;
  void submitPrompt(prompt);
}

function updateComposer(event: any) {
  composer.value = event.detail?.value ?? '';
}

function sessionPreview(session: PresidentCopilotSession): string {
  const recentMessage = [...session.timeline].reverse().find((item) => item.kind === 'message');
  return recentMessage?.kind === 'message' ? recentMessage.text : 'No messages yet.';
}

function toolToneClass(status: string) {
  if (status === 'failed') {
    return 'copilot-pill copilot-pill--danger';
  }

  if (status === 'planned') {
    return 'copilot-pill copilot-pill--warning';
  }

  return 'copilot-pill copilot-pill--success';
}

function actionToneClass(status: string) {
  if (status === 'cancelled') {
    return 'copilot-pill copilot-pill--muted';
  }

  if (status === 'confirmed') {
    return 'copilot-pill copilot-pill--success';
  }

  return 'copilot-pill copilot-pill--warning';
}

onShow(() => {
  void initialize();
});
</script>

<template>
  <role-shell
    class="president-copilot-page"
    title="Copilot"
    :subtitle="presidentOrg ? `Live reads and mock actions for ${presidentOrg.org_name}` : ''"
    roleLabel="President"
    navRole="president"
    :showBack="false"
  >
    <state-banner v-if="errorMessage" tone="danger" title="Copilot unavailable" :message="errorMessage" />

    <up-skeleton v-if="isLoading && !sessions.length" rows="8" title :loading="true" />

    <empty-state
      v-else-if="!presidentOrg"
      title="Copilot unavailable"
      message="No active president role found."
    />

    <view v-else class="president-copilot">
      <app-card variant="featured" padding="md" class="copilot-hero">
        <view class="copilot-hero__shell">
          <view class="copilot-hero__eyebrow">
            <view class="copilot-hero__eyebrow-dot" />
            <text class="copilot-hero__eyebrow-text">President workspace</text>
          </view>

          <view class="copilot-hero__headline">
            <text class="copilot-hero__title">Ask for analytics, rosters, sessions, or a mock write plan.</text>
            <text class="copilot-hero__subtitle">
              Copilot reads live president data where possible, then stages mock actions behind explicit confirmation.
            </text>
          </view>

          <view class="copilot-hero__badges">
            <text class="copilot-pill copilot-pill--accent">Live reads</text>
            <text class="copilot-pill copilot-pill--warning">Mock actions</text>
            <text class="copilot-pill copilot-pill--muted">{{ presidentOrg.org_name }}</text>
          </view>

          <view class="copilot-hero__stats">
            <view class="copilot-hero__stat">
              <text class="copilot-hero__stat-label">Sessions</text>
              <text class="copilot-hero__stat-value">{{ sessionStats.totalSessions }}</text>
            </view>
            <view class="copilot-hero__stat">
              <text class="copilot-hero__stat-label">Pending</text>
              <text class="copilot-hero__stat-value">{{ sessionStats.totalPendingActions }}</text>
            </view>
            <view class="copilot-hero__stat">
              <text class="copilot-hero__stat-label">Last update</text>
              <text class="copilot-hero__stat-value copilot-hero__stat-value--small">
                {{ sessionStats.lastUpdated ? formatDateTime(sessionStats.lastUpdated) : 'Fresh' }}
              </text>
            </view>
          </view>
        </view>
      </app-card>

      <app-card variant="default" padding="md">
        <view class="copilot-panel">
          <view class="copilot-panel__head">
            <view>
              <text class="copilot-panel__title">Recent chats</text>
              <text class="copilot-panel__text">Switch between earlier conversations or start a new one.</text>
            </view>
            <app-button variant="secondary" size="sm" :loading="isSending" @click="startNewChat">
              <up-icon name="plus" size="16" color="currentColor" />
              <text>New chat</text>
            </app-button>
          </view>

          <scroll-view scroll-x class="copilot-scroll">
            <view class="copilot-scroll__row">
              <view
                v-for="session in sessions"
                :key="session.id"
                :class="['copilot-session-chip', activeSession?.id === session.id && 'copilot-session-chip--active']"
                @click="selectSession(session.id)"
              >
                <text class="copilot-session-chip__title">{{ session.title }}</text>
                <text class="copilot-session-chip__text">{{ sessionPreview(session) }}</text>
              </view>
            </view>
          </scroll-view>
        </view>
      </app-card>

      <app-card variant="default" padding="md">
        <view class="copilot-panel">
          <view class="copilot-panel__head">
            <view>
              <text class="copilot-panel__title">Quick prompts</text>
              <text class="copilot-panel__text">Use a seeded task or write a custom request below.</text>
            </view>
          </view>

          <scroll-view scroll-x class="copilot-scroll">
            <view class="copilot-scroll__row">
              <view
                v-for="prompt in quickPrompts"
                :key="prompt"
                class="copilot-prompt-chip"
                @click="handleQuickPrompt(prompt)"
              >
                <text class="copilot-prompt-chip__text">{{ prompt }}</text>
              </view>
            </view>
          </scroll-view>
        </view>
      </app-card>

      <app-card variant="elevated" padding="md">
        <view class="copilot-panel">
          <view class="copilot-panel__head copilot-panel__head--tight">
            <view>
              <text class="copilot-panel__title">Conversation</text>
              <text class="copilot-panel__text">{{ activeSession?.title || 'Waiting for a prompt' }}</text>
            </view>
          </view>

          <empty-state
            v-if="!timeline.length"
            title="No conversation yet"
            message="Send a prompt to start the President Copilot workflow."
          />

          <view v-else class="copilot-thread">
            <view
              v-for="item in timeline"
              :key="item.id"
              :class="[
                'copilot-thread__item',
                item.kind === 'message' && item.role === 'user' && 'copilot-thread__item--user',
              ]"
            >
              <view
                v-if="item.kind === 'message'"
                :class="[
                  'copilot-bubble',
                  item.role === 'user' ? 'copilot-bubble--user' : 'copilot-bubble--assistant',
                ]"
              >
                <text class="copilot-bubble__meta">{{ item.role === 'user' ? 'You' : 'Copilot' }}</text>
                <text class="copilot-bubble__text">{{ item.text }}</text>
              </view>

              <app-card v-else-if="item.kind === 'tool'" variant="default" padding="md" class="copilot-tool">
                <view class="copilot-tool__head">
                  <view>
                    <text class="copilot-tool__title">{{ item.title }}</text>
                    <text class="copilot-tool__meta">{{ item.toolName }}</text>
                  </view>
                  <view class="copilot-tool__badges">
                    <text :class="toolToneClass(item.status)">{{ item.status }}</text>
                    <text class="copilot-pill copilot-pill--muted">{{ item.source }}</text>
                  </view>
                </view>
                <text class="copilot-tool__label">Input</text>
                <text class="copilot-tool__text">{{ item.inputSummary }}</text>
                <text class="copilot-tool__label">Output</text>
                <text class="copilot-tool__text">{{ item.outputSummary }}</text>
              </app-card>

              <app-card v-else variant="featured" padding="md" class="copilot-action">
                <view class="copilot-action__head">
                  <view>
                    <text class="copilot-action__title">{{ item.title }}</text>
                    <text class="copilot-action__text">{{ item.summary }}</text>
                  </view>
                  <text :class="actionToneClass(item.status)">{{ item.status }}</text>
                </view>

                <view class="copilot-action__preview">
                  <text
                    v-for="line in item.previewLines"
                    :key="line"
                    class="copilot-action__preview-line"
                  >
                    {{ line }}
                  </text>
                </view>

                <view v-if="item.status === 'pending'" class="copilot-action__actions">
                  <app-button variant="primary" size="sm" :loading="isSending" @click="confirmAction(item.id)">
                    <text>{{ item.confirmLabel }}</text>
                  </app-button>
                  <app-button variant="ghost" size="sm" :disabled="isSending" @click="cancelAction(item.id)">
                    <text>Cancel</text>
                  </app-button>
                </view>
              </app-card>
            </view>

            <app-card v-if="isSending" variant="default" padding="md" class="copilot-tool copilot-tool--loading">
              <text class="copilot-tool__title">Copilot is working through the request…</text>
              <text class="copilot-tool__text">Resolving live data and mock tools.</text>
            </app-card>
          </view>
        </view>
      </app-card>

      <app-card variant="featured" padding="md" class="copilot-composer">
        <view class="copilot-panel">
          <view class="copilot-panel__head copilot-panel__head--tight">
            <view>
              <text class="copilot-panel__title">Ask Copilot</text>
              <text class="copilot-panel__text">Try activity analytics, member operations, windows, invites, or draft actions.</text>
            </view>
          </view>

          <view class="copilot-composer__field">
            <textarea
              class="copilot-composer__textarea"
              :value="composer"
              auto-height
              :maxlength="-1"
              confirm-type="send"
              :show-confirm-bar="false"
              placeholder="Ask for analytics, assign volunteers, create a draft, or inspect a roster…"
              placeholder-class="copilot-composer__placeholder"
              @input="updateComposer"
              @confirm="submitPrompt()"
            />
          </view>

          <view class="copilot-composer__actions">
            <text class="copilot-composer__hint">Write actions stay in mock mode until you confirm them.</text>
            <app-button variant="primary" size="md" :loading="isSending" :disabled="!composer.trim()" @click="submitPrompt()">
              <up-icon name="play-right" size="16" color="currentColor" />
              <text>Send</text>
            </app-button>
          </view>
        </view>
      </app-card>
    </view>
  </role-shell>
</template>

<style scoped>
.president-copilot-page {
  :deep(.role-shell__content) {
    padding-bottom: 36rpx;
  }
}

.president-copilot {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.copilot-hero {
  overflow: hidden;
}

.copilot-hero__shell {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 28rpx;
  min-height: 360rpx;
}

.copilot-hero__shell::before {
  content: '';
  position: absolute;
  top: -100rpx;
  right: -60rpx;
  width: 240rpx;
  height: 240rpx;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(220, 38, 38, 0.18), transparent 70%);
  pointer-events: none;
}

.copilot-hero__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 14rpx;
  position: relative;
  z-index: 1;
}

.copilot-hero__eyebrow-dot {
  width: 18rpx;
  height: 18rpx;
  border-radius: 999rpx;
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
  box-shadow: var(--ds-shadow-accent);
}

.copilot-hero__eyebrow-text {
  font-family: var(--ds-font-mono);
  font-size: 22rpx;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ds-muted-foreground);
}

.copilot-hero__headline {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  position: relative;
  z-index: 1;
}

.copilot-hero__title {
  font-family: var(--ds-font-display);
  font-size: 56rpx;
  line-height: 1.05;
  color: var(--ds-foreground);
}

.copilot-hero__subtitle {
  max-width: 92%;
  font-size: 26rpx;
  color: var(--ds-muted-foreground);
}

.copilot-hero__badges {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  position: relative;
  z-index: 1;
}

.copilot-hero__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16rpx;
  position: relative;
  z-index: 1;
}

.copilot-hero__stat {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding: 20rpx;
  border-radius: var(--ds-radius-lg);
  background: rgba(255, 255, 255, 0.82);
  border: 2rpx solid rgba(220, 38, 38, 0.08);
}

.copilot-hero__stat-label {
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ds-muted-foreground);
}

.copilot-hero__stat-value {
  font-size: 34rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.copilot-hero__stat-value--small {
  font-size: 24rpx;
  line-height: 1.35;
}

.copilot-panel {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.copilot-panel__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.copilot-panel__head--tight {
  align-items: flex-end;
}

.copilot-panel__title {
  display: block;
  font-size: 32rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.copilot-panel__text {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
}

.copilot-scroll {
  width: 100%;
}

.copilot-scroll__row {
  display: inline-flex;
  gap: 16rpx;
  padding-bottom: 6rpx;
}

.copilot-session-chip,
.copilot-prompt-chip {
  width: 320rpx;
  min-height: 142rpx;
  padding: 22rpx 24rpx;
  border-radius: var(--ds-radius-lg);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.98), rgba(241, 245, 249, 0.92));
  border: 2rpx solid rgba(15, 23, 42, 0.06);
  box-shadow: var(--ds-shadow-sm);
  box-sizing: border-box;
}

.copilot-session-chip--active {
  border-color: rgba(220, 38, 38, 0.22);
  box-shadow: var(--ds-shadow-accent);
  transform: translateY(-2rpx);
}

.copilot-session-chip__title {
  display: block;
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.copilot-session-chip__text,
.copilot-prompt-chip__text {
  display: block;
  margin-top: 10rpx;
  font-size: 23rpx;
  line-height: 1.45;
  color: var(--ds-muted-foreground);
}

.copilot-thread {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.copilot-thread__item {
  display: flex;
  justify-content: flex-start;
}

.copilot-thread__item--user {
  justify-content: flex-end;
}

.copilot-bubble {
  max-width: 92%;
  padding: 24rpx 26rpx;
  border-radius: 28rpx;
  box-sizing: border-box;
}

.copilot-bubble--assistant {
  background: rgba(255, 255, 255, 0.94);
  border: 2rpx solid rgba(15, 23, 42, 0.06);
  box-shadow: var(--ds-shadow-sm);
}

.copilot-bubble--user {
  background: linear-gradient(135deg, rgba(220, 38, 38, 0.96), rgba(248, 113, 113, 0.92));
  box-shadow: var(--ds-shadow-accent);
}

.copilot-bubble__meta {
  display: block;
  margin-bottom: 8rpx;
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(100, 116, 139, 0.92);
}

.copilot-bubble--user .copilot-bubble__meta,
.copilot-bubble--user .copilot-bubble__text {
  color: var(--ds-accent-foreground);
}

.copilot-bubble__text {
  font-size: 28rpx;
  line-height: 1.55;
  color: var(--ds-foreground);
  white-space: pre-wrap;
}

.copilot-tool,
.copilot-action {
  width: 100%;
}

.copilot-tool__head,
.copilot-action__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.copilot-tool__badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10rpx;
}

.copilot-tool__title,
.copilot-action__title {
  display: block;
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.copilot-tool__meta {
  display: block;
  margin-top: 8rpx;
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  color: var(--ds-muted-foreground);
  letter-spacing: 0.05em;
}

.copilot-tool__label {
  display: block;
  margin-top: 18rpx;
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--ds-muted-foreground);
}

.copilot-tool__text,
.copilot-action__text,
.copilot-action__preview-line {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--ds-foreground);
}

.copilot-tool--loading {
  opacity: 0.86;
}

.copilot-action__preview {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  margin-top: 18rpx;
  padding: 18rpx 20rpx;
  border-radius: var(--ds-radius-lg);
  background: rgba(255, 255, 255, 0.82);
  border: 2rpx solid rgba(220, 38, 38, 0.08);
}

.copilot-action__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 20rpx;
}

.copilot-composer__field {
  padding: 18rpx 20rpx;
  border-radius: var(--ds-radius-lg);
  background: rgba(255, 255, 255, 0.96);
  border: 2rpx solid rgba(15, 23, 42, 0.08);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6);
}

.copilot-composer__textarea {
  width: 100%;
  min-height: 120rpx;
  font-size: 28rpx;
  line-height: 1.55;
  color: var(--ds-foreground);
}

.copilot-composer__placeholder {
  color: var(--ds-muted-foreground);
}

.copilot-composer__actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.copilot-composer__hint {
  flex: 1;
  font-size: 22rpx;
  line-height: 1.45;
  color: var(--ds-muted-foreground);
}

.copilot-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 48rpx;
  padding: 0 18rpx;
  border-radius: 999rpx;
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  border: 2rpx solid transparent;
  box-sizing: border-box;
}

.copilot-pill--accent {
  background: rgba(220, 38, 38, 0.08);
  color: var(--ds-accent);
  border-color: rgba(220, 38, 38, 0.18);
}

.copilot-pill--success {
  background: rgba(34, 197, 94, 0.1);
  color: #15803d;
  border-color: rgba(34, 197, 94, 0.18);
}

.copilot-pill--warning {
  background: rgba(245, 158, 11, 0.1);
  color: #b45309;
  border-color: rgba(245, 158, 11, 0.18);
}

.copilot-pill--danger {
  background: rgba(220, 38, 38, 0.1);
  color: var(--ds-accent);
  border-color: rgba(220, 38, 38, 0.22);
}

.copilot-pill--muted {
  background: rgba(241, 245, 249, 0.96);
  color: var(--ds-muted-foreground);
  border-color: rgba(15, 23, 42, 0.08);
}

@media (max-width: 720px) {
  .copilot-hero__stats {
    grid-template-columns: 1fr;
  }

  .copilot-session-chip,
  .copilot-prompt-chip {
    width: 300rpx;
  }

  .copilot-panel__head,
  .copilot-composer__actions,
  .copilot-tool__head,
  .copilot-action__head {
    flex-direction: column;
    align-items: stretch;
  }

  .copilot-bubble {
    max-width: 100%;
  }
}
</style>
