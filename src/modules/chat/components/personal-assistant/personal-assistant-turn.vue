<script setup lang="ts">
import { computed } from 'vue';
import type { ProposalDetailResponse, ProposalVariant } from '../../models/chat.models';
import type {
  AssistantSuggestion,
  ChatMessage,
  PersonalAssistantMessage,
} from '../../models/chat.types';
import {
  buildProposalProse,
  filterDisambiguationSuggestions,
  type ProposalActionButton,
} from '../../utils/personal-proposal-prose';
import {
  resolveAssistantEntranceLinks,
  type AssistantEntranceLink,
} from '../../utils/assistant-entrance-links';
import MarkdownBody from '../markdown-body.vue';

const props = withDefaults(
  defineProps<{
    message: ChatMessage;
    proposal?: ProposalDetailResponse | null;
    loading?: boolean;
    error?: string;
    submitting?: boolean;
    decisionError?: string;
    forbidden?: boolean;
    hideExecutedFollowUps?: boolean;
    isLatestAssistantTurn?: boolean;
    currentConversationId?: string;
    ledGroups?: Array<{
      id?: string;
      title?: string;
      conversationId?: string;
      name?: string;
    }>;
    activities?: Array<{ id: number; title?: string }>;
    canManageMembers?: boolean;
    isPresident?: boolean;
  }>(),
  {
    proposal: null,
    loading: false,
    error: '',
    submitting: false,
    decisionError: '',
    forbidden: false,
    hideExecutedFollowUps: false,
    isLatestAssistantTurn: true,
    currentConversationId: '',
    ledGroups: () => [],
    activities: () => [],
    canManageMembers: false,
    isPresident: false,
  },
);

const emit = defineEmits<{
  (
    event: 'decision',
    payload: {
      revision: number;
      decision: 'approve' | 'cancel';
      variant?: ProposalVariant;
    },
  ): void;
  (event: 'save-draft-edit'): void;
  (event: 'retry'): void;
  (event: 'entrance-link', link: AssistantEntranceLink): void;
  (event: 'suggestion', message: string): void;
}>();

const pointer = computed<PersonalAssistantMessage | undefined>(
  () => props.message.personalAssistant,
);
const kind = computed(() => pointer.value?.kind ?? 'reply');
const isProposal = computed(() => kind.value === 'proposal');

const proposalView = computed(() =>
  isProposal.value
    ? buildProposalProse({
        message: props.message,
        proposal: props.proposal,
        loading: props.loading,
        error: props.error,
        submitting: props.submitting,
        decisionError: props.decisionError,
        forbidden: props.forbidden,
        hideExecutedFollowUps: props.hideExecutedFollowUps,
      })
    : null,
);

const headline = computed(() => {
  const current = pointer.value;
  if (isProposal.value) return proposalView.value?.headline ?? '';
  if (!current) return '';
  return 'headline' in current && typeof current.headline === 'string'
    ? current.headline
    : '';
});

const introText = computed(() => {
  if (isProposal.value) return proposalView.value?.introText ?? '';
  const current = pointer.value;
  const body =
    current && 'body' in current && typeof current.body === 'string'
      ? current.body
      : '';
  return body || props.message.text || '';
});

const memberRequestNote = computed(() => proposalView.value?.memberRequestNote ?? '');
const summaryLines = computed(() => proposalView.value?.summaryLines ?? []);
const noticePreview = computed(() => proposalView.value?.noticePreview ?? '');
const receiptLines = computed(() => proposalView.value?.receiptLines ?? []);
const blockerLines = computed(() => proposalView.value?.blockerLines ?? []);
const actions = computed<ProposalActionButton[]>(() => proposalView.value?.actions ?? []);
const followUpSuggestions = computed(() => proposalView.value?.followUpSuggestions ?? []);
function normalizeMetricText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

function metricCoreValue(value: string): string {
  return (
    value
      .split(/[·(]/)[0]
      ?.replace(/[\s,.;:]+$/g, '')
      .trim() ?? ''
  );
}

const reportMetrics = computed(() => {
  const current = pointer.value;
  if (!current || current.kind !== 'report') return [];
  const raw = Array.isArray(current.metrics) ? current.metrics : [];
  const body = normalizeMetricText(introText.value);
  if (!body) return raw;
  return raw.filter((metric) => {
    const value = normalizeMetricText(metric.value);
    const label = normalizeMetricText(metric.label);
    if (!value) return false;
    const candidates = [
      value,
      `${label} ${value}`,
      `${label}: ${value}`,
      metricCoreValue(metric.value),
    ];
    return !candidates.some((candidate) => {
      const normalized = normalizeMetricText(candidate);
      return normalized.length >= 2 && body.includes(normalized);
    });
  });
});

const metricsLine = computed(() =>
  reportMetrics.value.map((metric) => `${metric.label} ${metric.value}`).join(' · '),
);
const disambiguationChoices = computed<AssistantSuggestion[]>(() =>
  filterDisambiguationSuggestions(pointer.value),
);
const showChoices = computed(
  () => props.isLatestAssistantTurn && disambiguationChoices.value.length > 0,
);
const entranceLinks = computed<AssistantEntranceLink[]>(() =>
  resolveAssistantEntranceLinks({
    pointer: pointer.value ?? null,
    messageText: props.message.text,
    proposal: props.proposal ?? null,
    currentConversationId: props.currentConversationId,
    activities: props.activities ?? [],
    ledGroups: props.ledGroups ?? [],
    canManageMembers: props.canManageMembers === true,
    isPresident: props.isPresident === true,
  }),
);
const proposalRevision = computed(() =>
  pointer.value?.kind === 'proposal' ? pointer.value.revision : 1,
);

function isWarningLine(line: string): boolean {
  return /^Warning:/i.test(line);
}

function onActionClick(button: ProposalActionButton | null | undefined): void {
  if (!button || button.locked) return;
  if (button.action === 'save-draft-edit') {
    emit('save-draft-edit');
    return;
  }
  if (!button.decision) return;
  const payload: {
    revision: number;
    decision: 'approve' | 'cancel';
    variant?: ProposalVariant;
  } = {
    revision: proposalRevision.value,
    decision: button.decision,
  };
  if (button.decision === 'approve' && button.variant) {
    payload.variant = button.variant;
  }
  emit('decision', payload);
}

function onSuggestionClick(message: string): void {
  const trimmed = typeof message === 'string' ? message.trim() : '';
  if (!trimmed) return;
  emit('suggestion', trimmed);
}

function onEntranceClick(link: AssistantEntranceLink): void {
  if (!link) return;
  emit('entrance-link', link);
}

function retry(): void {
  emit('retry');
}
</script>

<template>
  <view class="assistant-turn">
    <view class="assistant-prose">
      <text v-if="headline" class="assistant-heading">{{ headline }}</text>
      <view v-if="introText" class="assistant-body">
        <MarkdownBody :content="introText" />
      </view>
      <text v-if="memberRequestNote" class="assistant-note">{{ memberRequestNote }}</text>

      <text v-if="metricsLine" class="assistant-metrics">{{ metricsLine }}</text>

      <view v-if="summaryLines.length" class="assistant-bullets">
        <view
          v-for="(line, index) in summaryLines"
          :key="`summary-${index}`"
          :class="['assistant-bullet', { 'assistant-bullet--warning': isWarningLine(line) }]"
        >
          <view class="assistant-bullet-dot" />
          <text class="assistant-bullet-text">{{ line }}</text>
        </view>
      </view>

      <view v-if="noticePreview" class="assistant-notice">
        <MarkdownBody :content="noticePreview" />
      </view>

      <view v-if="receiptLines.length" class="assistant-receipt" data-role="receipt">
        <view
          v-for="(line, index) in receiptLines"
          :key="`receipt-${index}`"
          class="assistant-receipt-line"
        >
          <text>{{ line }}</text>
        </view>
      </view>
    </view>

    <view v-if="isProposal && proposalView" class="assistant-confirm">
      <view v-if="proposalView.fetchError" class="assistant-error-row" role="alert">
        <text class="assistant-error-text">{{ proposalView.fetchError }}</text>
        <view
          v-if="proposalView.showRetry"
          class="assistant-retry"
          role="button"
          tabindex="0"
          aria-label="Retry loading proposal"
          @click.stop="retry"
          @keydown.enter.stop.prevent="retry"
          @keydown.space.stop.prevent="retry"
        >
          <text>Retry</text>
        </view>
      </view>

      <view
        v-if="proposalView.statusLabel"
        :class="['assistant-status', `assistant-status--${proposalView.statusTone}`]"
      >
        <view class="assistant-status-dot" />
        <text class="assistant-status-label">{{ proposalView.statusLabel }}</text>
      </view>

      <text
        v-if="proposalView.stateNote"
        :class="[
          'assistant-state-note',
          { 'assistant-state-note--danger': proposalView.statusTone === 'danger' },
        ]"
      >{{ proposalView.stateNote }}</text>

      <text v-if="proposalView.permissionNote" class="assistant-permission-note">
        {{ proposalView.permissionNote }}
      </text>

      <view v-if="blockerLines.length" class="assistant-blockers">
        <text class="assistant-blockers-title">Before publishing</text>
        <text
          v-for="line in blockerLines"
          :key="line"
          class="assistant-blocker-line"
        >{{ line }}</text>
      </view>

      <text v-if="proposalView.decisionError" class="assistant-decision-error">
        {{ proposalView.decisionError }}
      </text>

      <text v-if="proposalView.submitting" class="assistant-lock-note">
        Submitting your decision…
      </text>
      <text v-else-if="proposalView.forbidden" class="assistant-lock-note">
        Buttons are disabled for this proposal.
      </text>

      <view v-if="actions.length" class="assistant-actions">
        <view
          v-for="button in actions"
          :key="button.key"
          :class="[
            'assistant-action',
            `assistant-action--${button.style}`,
            { 'pa-btn--locked': button.locked },
          ]"
          role="button"
          tabindex="0"
          :aria-label="button.label"
          :aria-disabled="button.locked ? 'true' : undefined"
          @click.stop="onActionClick(button)"
          @keydown.enter.stop.prevent="onActionClick(button)"
          @keydown.space.stop.prevent="onActionClick(button)"
        >
          <text>{{ button.label }}</text>
        </view>
      </view>
    </view>

    <view
      v-if="followUpSuggestions.length"
      class="assistant-followups"
      data-role="follow-up-chips"
    >
      <view
        v-for="(suggestion, index) in followUpSuggestions"
        :key="`follow-${index}`"
        class="assistant-followup"
        role="button"
        tabindex="0"
        :aria-label="suggestion"
        @click.stop="onSuggestionClick(suggestion)"
        @keydown.enter.stop.prevent="onSuggestionClick(suggestion)"
        @keydown.space.stop.prevent="onSuggestionClick(suggestion)"
      >
        <text>{{ suggestion }}</text>
      </view>
    </view>

    <view v-if="showChoices" class="assistant-choices">
      <view
        v-for="choice in disambiguationChoices"
        :key="choice.label"
        class="assistant-choice"
        role="button"
        tabindex="0"
        :aria-label="choice.label"
        @click.stop="onSuggestionClick(choice.message)"
        @keydown.enter.stop.prevent="onSuggestionClick(choice.message)"
        @keydown.space.stop.prevent="onSuggestionClick(choice.message)"
      >
        <text>{{ choice.label }}</text>
        <text class="assistant-choice-arrow">›</text>
      </view>
    </view>

    <view v-if="entranceLinks.length" class="assistant-links">
      <template v-for="(link, index) in entranceLinks" :key="link.key">
        <text v-if="index > 0" class="assistant-link-sep">·</text>
        <view
          class="assistant-link"
          role="button"
          tabindex="0"
          :aria-label="link.label"
          :data-kind="link.kind"
          @click.stop="onEntranceClick(link)"
          @keydown.enter.stop.prevent="onEntranceClick(link)"
          @keydown.space.stop.prevent="onEntranceClick(link)"
        >
          <text class="assistant-link-label">{{ link.label }}</text>
          <text class="assistant-link-arrow">↗</text>
        </view>
      </template>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.assistant-turn {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 0 16px;
  margin-bottom: 10px;
  box-sizing: border-box;
}

.assistant-prose {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.assistant-heading {
  display: block;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 700;
  color: $chat-ink;
  word-break: break-word;
}

.assistant-body {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  word-break: break-word;
}

.assistant-note {
  display: block;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.assistant-metrics {
  display: block;
  margin-top: 2px;
  font-size: 12px;
  line-height: $chat-text-meta-line;
  color: $chat-muted;
  word-break: break-word;
}

.assistant-bullets {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-top: 2px;
}

.assistant-bullet {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.assistant-bullet-dot {
  width: 5px;
  height: 5px;
  margin-top: 8px;
  border-radius: 50%;
  background: $chat-brand-red;
  opacity: 0.72;
  flex-shrink: 0;
}

.assistant-bullet-text {
  flex: 1;
  min-width: 0;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  word-break: break-word;
}

.assistant-bullet--warning {
  .assistant-bullet-dot {
    background: $chat-warn-fg;
    opacity: 1;
  }

  .assistant-bullet-text {
    color: $chat-warn-fg;
  }
}

.assistant-notice {
  margin-top: 6px;
  padding: 10px 12px;
  border-radius: $chat-radius-md;
  background: $chat-quote-bg;
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
  box-sizing: border-box;
  word-break: break-word;
}

.assistant-receipt {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 6px;
}

.assistant-receipt-line {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-ink-secondary;
  word-break: break-word;
}

.assistant-followups {
  display: flex;
  flex-wrap: wrap;
  gap: 0 10px;
  margin-top: 4px;
}

.assistant-followup {
  display: inline-flex;
  align-items: center;
  min-height: $chat-tap-min;
  padding: 0 2px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  @include chat-focus-ring;
}

.assistant-confirm {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  margin-top: 4px;
}

.assistant-error-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.assistant-error-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-err-fg;
}

.assistant-retry {
  display: inline-flex;
  align-items: center;
  min-height: $chat-tap-min;
  padding: 0 8px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  color: $chat-brand-ink;
  @include chat-focus-ring;
}

.assistant-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-muted;
}

.assistant-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.assistant-status--pending {
  color: $chat-warn-fg;
}

.assistant-status--success {
  color: $chat-ok-fg;
}

.assistant-status--danger {
  color: $chat-err-fg;
}

.assistant-status--muted {
  color: $chat-muted;
  font-weight: 500;
}

.assistant-status-label {
  color: inherit;
  font-weight: inherit;
}

.assistant-state-note {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-muted;
}

.assistant-state-note--danger {
  color: $chat-err-fg;
}

.assistant-permission-note {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-err-fg;
}

.assistant-blockers {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.assistant-blockers-title {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 700;
  color: $chat-warn-fg;
}

.assistant-blocker-line {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-warn-fg;
}

.assistant-decision-error {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  color: $chat-err-fg;
}

.assistant-lock-note {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  color: $chat-muted;
}

.assistant-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.assistant-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: $chat-tap-min;
  padding: 0 14px;
  border: none;
  border-radius: $chat-radius-control;
  background: transparent;
  font-family: $chat-font;
  font-size: $chat-text-label;
  line-height: 1;
  font-weight: 700;
  color: $chat-ink;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.assistant-action--primary {
  background: $chat-gradient-cta;
  color: $chat-surface;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
}

.assistant-action--secondary {
  border: 1px solid $chat-border;
  background: $chat-surface;
  color: $chat-ink;
}

.assistant-action--tertiary {
  padding: 0 10px;
  color: $chat-muted;
  font-weight: 600;
}

.assistant-action.pa-btn--locked {
  opacity: 0.45;
}

.assistant-choices {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 10px;
  margin-top: 4px;
}

.assistant-choice {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: $chat-tap-min;
  padding: 0 2px;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  @include chat-focus-ring;
}

.assistant-choice-arrow {
  font-size: $chat-text-label;
  line-height: 1;
  color: $chat-muted;
}

.assistant-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 6px;
  width: 100%;
  margin-top: 4px;
  padding-top: 4px;
  border-top: 1px solid $chat-divider;
  box-sizing: border-box;
}

.assistant-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 24px;
  padding: 2px 0;
  line-height: 18px;
  color: $chat-brand-ink;
  @include chat-focus-ring;
}

.assistant-link-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: inherit;
}

.assistant-link-arrow {
  font-size: $chat-text-meta;
  line-height: 1;
  font-weight: 500;
  color: inherit;
  opacity: 0.6;
}

.assistant-link-sep {
  font-size: $chat-text-label;
  line-height: 1;
  color: $chat-muted;
}
</style>
