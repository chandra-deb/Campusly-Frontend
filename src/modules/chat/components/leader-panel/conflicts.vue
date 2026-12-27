<script setup lang="ts">
import { ref } from 'vue';
import type {
  ConflictOption,
  OpenQuestion,
  ResolveConflictInput,
} from '../../models/chat.types';
import { formatShortDate } from '../../utils/chat-time';

const props = defineProps<{
  conflicts: OpenQuestion[];
  busy?: boolean;
}>();

const emit = defineEmits<{
  (event: 'resolve', question: OpenQuestion, input: ResolveConflictInput): void;
  (event: 'update-activity', question: OpenQuestion): void;
  (event: 'jump', question: OpenQuestion): void;
}>();

interface PendingResolution {
  key: string;
  kind: 'core' | 'option';
  question: OpenQuestion;
  option?: ConflictOption;
}

const pending = ref<PendingResolution | null>(null);

function kindLabel(question: OpenQuestion): string {
  return question.conflictDetails?.kind === 'leader-vs-core'
    ? 'Activity page differs'
    : 'Leaders disagree';
}

function topicLabel(question: OpenQuestion): string {
  const topic = question.conflictDetails?.topic ?? 'topic';
  return topic.charAt(0).toUpperCase() + topic.slice(1);
}

function optionTitle(option: ConflictOption): string {
  return option.label;
}

function coreButtonLabel(question: OpenQuestion): string {
  const value = question.conflictDetails?.coreValue?.trim();
  return value ? `Keep activity page (${value})` : 'Keep activity page';
}

function isInactive(option: ConflictOption): boolean {
  return option.isActive === false;
}

function requestCore(question: OpenQuestion) {
  if (props.busy) return;
  pending.value = {
    key: `${question.id}:core`,
    kind: 'core',
    question,
  };
}

function request(question: OpenQuestion, option: ConflictOption) {
  if (props.busy || isInactive(option)) return;
  pending.value = {
    key: `${question.id}:option:${option.id}`,
    kind: 'option',
    question,
    option,
  };
}

function cancelPending() {
  pending.value = null;
}

function confirmPending() {
  const current = pending.value;
  if (!current || props.busy) return;
  pending.value = null;
  if (current.kind === 'core') {
    emit('resolve', current.question, { action: 'confirm_core' });
  } else if (current.option) {
    emit('resolve', current.question, {
      action: 'choose_item',
      winningItemId: current.option.id,
    });
  }
}

function updateActivity(question: OpenQuestion) {
  if (props.busy) return;
  pending.value = null;
  emit('update-activity', question);
}
</script>

<template>
  <view class="panel-card">
    <view class="panel-head">
      <view class="panel-title-row">
        <text class="panel-title">Conflicts</text>
        <text v-if="conflicts.length" class="panel-count">{{ conflicts.length }}</text>
      </view>
      <text class="panel-subtitle">Pick the right answer once — students stop guessing</text>
    </view>

    <view v-if="!conflicts.length" class="panel-empty">
      <text class="panel-empty-icon">✓</text>
      <view class="panel-empty-copy">
        <text class="panel-empty-title">No conflicts</text>
        <text class="panel-empty-text">Leaders and the activity page agree.</text>
      </view>
    </view>

    <view v-for="question in conflicts" :key="question.id" class="conflict-card">
      <view class="conflict-top">
        <text class="conflict-kind">{{ kindLabel(question) }}</text>
        <text class="conflict-topic">{{ topicLabel(question) }}</text>
        <text class="conflict-time">{{ formatShortDate(question.createdAt) }}</text>
      </view>
      <text class="conflict-summary">
        {{ question.conflictDetails?.summary ?? question.note ?? question.questionText }}
      </text>

      <template v-if="question.conflictDetails?.kind === 'leader-vs-core'">
        <view class="conflict-actions">
          <button

            :class="[
              'conflict-btn',
              'conflict-btn--primary',
              { 'conflict-btn--disabled': busy },
            ]"
            :disabled="busy"
            @click="requestCore(question)"
          >
            {{ coreButtonLabel(question) }}
          </button>
          <button

            :class="['conflict-btn', 'conflict-btn--ghost', { 'conflict-btn--disabled': busy }]"
            :disabled="busy"
            @click="updateActivity(question)"
          >
            Update activity
          </button>
        </view>
        <view v-if="pending?.key === `${question.id}:core`" class="conflict-confirm">
          <text class="conflict-confirm-text">Confirm keeping the activity page answer?</text>
          <view class="conflict-confirm-actions">
            <button class="conflict-confirm-btn" :disabled="busy" @click="confirmPending">
              Confirm
            </button>
            <button class="conflict-confirm-btn conflict-confirm-btn--undo" @click="cancelPending">
              Undo
            </button>
          </view>
        </view>
      </template>

      <template v-else>
        <view class="conflict-options">
          <button
            v-for="option in question.conflictDetails?.options ?? []"
            :key="option.id"

            :class="[
              'conflict-option',
              {
                'conflict-option--inactive': isInactive(option),
                'conflict-option--disabled': busy,
                'conflict-option--pending': pending?.key === `${question.id}:option:${option.id}`,
              },
            ]"
            :disabled="busy || isInactive(option)"
            @click="request(question, option)"
          >
            <view class="conflict-option-head">
              <view class="conflict-option-label-row">
                <text class="conflict-option-label">{{ optionTitle(option) }}</text>
                <text v-if="option.isLocal === false" class="conflict-option-foreign">
                  From another org group
                </text>
              </view>
              <text v-if="isInactive(option)" class="conflict-option-inactive-label">
                Inactive
              </text>
              <text v-else class="conflict-option-pick">Keep this</text>
            </view>
            <text class="conflict-option-value">{{ option.value }}</text>
          </button>
        </view>
        <view
          v-if="pending?.question.id === question.id && pending?.kind === 'option' && pending.option"
          class="conflict-confirm"
        >
          <text class="conflict-confirm-text">
            Confirm keeping “{{ optionTitle(pending.option) }}”?
          </text>
          <view class="conflict-confirm-actions">
            <button class="conflict-confirm-btn" :disabled="busy" @click="confirmPending">
              Confirm
            </button>
            <button class="conflict-confirm-btn conflict-confirm-btn--undo" @click="cancelPending">
              Undo
            </button>
          </view>
        </view>
      </template>

      <button class="conflict-link" @click="emit('jump', question)">
        Go to question
      </button>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/modules/chat/styles/chat-tokens.scss';

.panel-card {
  display: flex;
  flex-direction: column;
  background: $chat-surface;
  border-radius: $chat-radius-lg;
  border: 1px solid $chat-border;
  padding: 16px;
  box-shadow: $chat-elev-flat;
  box-sizing: border-box;
}

.panel-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  margin-bottom: 10px;
}

.panel-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.panel-title {
  font-size: $chat-text-subhead;
  line-height: $chat-text-subhead-line;
  font-weight: 700;
  color: $chat-ink;
}

.panel-count {
  min-width: 22px;
  height: 22px;
  line-height: 22px;
  text-align: center;
  padding: 0 6px;
  border-radius: $chat-radius-pill;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  box-sizing: border-box;
  @include chat-pill-warning;
}

.panel-subtitle {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.panel-empty {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0 4px;
}

.panel-empty-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: $chat-radius-md;
  font-size: $chat-text-body;
  font-weight: 700;
  @include chat-pill-success;
}

.panel-empty-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.panel-empty-title {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  font-weight: 600;
  color: $chat-ink;
}

.panel-empty-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 500;
  color: $chat-muted;
}

.conflict-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-border;
  border-left: 3px solid $chat-warn-fg;
  box-sizing: border-box;
}

.conflict-card + .conflict-card {
  margin-top: 10px;
}

.conflict-top {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.conflict-kind {
  padding: 2px 8px;
  border-radius: $chat-radius-sm;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  @include chat-pill-warning;
}

.conflict-topic {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
}

.conflict-time {
  margin-left: auto;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  color: $chat-muted;
}

.conflict-summary {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
}

.conflict-options {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.conflict-option {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  min-height: 56px;
  margin: 0;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-surface;
  border: 1px solid $chat-border;
  font-family: $chat-font;
  text-align: left;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.conflict-option:active {
  background: $chat-soft;
}

.conflict-option--pending {
  border-color: $chat-brand-red;
  background: $chat-blush-subtle;
}

.conflict-option--inactive,
.conflict-option--disabled {
  opacity: 0.55;
}

.conflict-option-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.conflict-option-label-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}

.conflict-option-label {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-ink;
}

.conflict-option-foreign {
  padding: 1px 6px;
  border-radius: $chat-radius-sm;
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 500;
  @include chat-pill-neutral;
}

.conflict-option-inactive-label {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-muted;
}

.conflict-option-pick {
  font-size: $chat-text-meta;
  line-height: $chat-text-meta-line;
  font-weight: 600;
  color: $chat-brand-ink;
}

.conflict-option-value {
  font-size: $chat-text-body;
  line-height: $chat-text-body-line;
  color: $chat-ink;
}

.conflict-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.conflict-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 48px;
  margin: 0;
  padding: 0 14px;
  border-radius: $chat-radius-md;
  border: 1px solid transparent;
  font-family: $chat-font;
  font-size: $chat-text-body;
  line-height: 1.2;
  font-weight: 700;
  text-align: center;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.conflict-btn--primary {
  background: $chat-gradient-cta;
  color: #FFFFFF;
  text-shadow: 0 1px 2px rgba(130, 18, 18, 0.22);
  box-shadow: $chat-elev-cta;
}

.conflict-btn--ghost {
  background: $chat-surface;
  border-color: $chat-border;
  color: $chat-ink;
  font-weight: 600;
}

.conflict-btn--disabled {
  opacity: 0.55;
}

.conflict-confirm {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border-radius: $chat-radius-md;
  background: $chat-warn-bg;
  border: 1px solid $chat-warn-border;
  box-sizing: border-box;
}

.conflict-confirm-text {
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-warn-fg;
}

.conflict-confirm-actions {
  display: flex;
  gap: 8px;
}

.conflict-confirm-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  margin: 0;
  padding: 0 14px;
  border-radius: $chat-radius-md;
  border: 1px solid transparent;
  background: $chat-gradient-cta;
  color: #FFFFFF;
  font-family: $chat-font;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 700;
  box-shadow: $chat-elev-cta;
  box-sizing: border-box;
  @include chat-focus-ring;
}

.conflict-confirm-btn--undo {
  background: $chat-surface;
  border-color: $chat-border;
  color: $chat-ink;
  font-weight: 600;
  box-shadow: none;
}

.conflict-link {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  margin: 0;
  padding: 0 4px;
  border: none;
  background: transparent;
  font-family: $chat-font;
  font-size: $chat-text-label;
  line-height: $chat-text-label-line;
  font-weight: 600;
  color: $chat-brand-ink;
  box-sizing: border-box;
  @include chat-focus-ring;
}
</style>
