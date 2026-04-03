<script setup lang="ts">
import { computed } from 'vue';
import type { TrackQuestionnaireSchema } from '@/app/data/models/activity.models';

const props = withDefaults(
  defineProps<{
    schema?: TrackQuestionnaireSchema | null
    modelValue?: Record<string, unknown>
    disabled?: boolean
    readonly?: boolean
  }>(),
  {
    schema: null,
    modelValue: () => ({}),
    disabled: false,
    readonly: false,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, unknown>]
}>();

const questions = computed(() => props.schema?.questions ?? []);

function nextAnswers() {
  return { ...(props.modelValue ?? {}) };
}

function emitValue(questionId: string, value: unknown) {
  const next = nextAnswers();

  if (
    value === undefined
    || value === null
    || value === ''
    || (Array.isArray(value) && value.length === 0)
  ) {
    delete next[questionId];
  } else {
    next[questionId] = value;
  }

  emit('update:modelValue', next);
}

function answerString(questionId: string): string {
  const value = props.modelValue?.[questionId];
  return typeof value === 'string' ? value : '';
}

function answerNumber(questionId: string): string {
  const value = props.modelValue?.[questionId];
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
}

function answerBoolean(questionId: string): boolean | null {
  const value = props.modelValue?.[questionId];
  return typeof value === 'boolean' ? value : null;
}

function answerList(questionId: string): string[] {
  const value = props.modelValue?.[questionId];
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function onNumberInput(questionId: string, value: string) {
  const trimmed = value.trim();
  emitValue(questionId, trimmed.length ? Number(trimmed) : undefined);
}

function toggleSingleChoice(questionId: string, option: string) {
  if (props.disabled || props.readonly) return;
  emitValue(questionId, props.modelValue?.[questionId] === option ? undefined : option);
}

function toggleMultiChoice(questionId: string, option: string) {
  if (props.disabled || props.readonly) return;

  const current = answerList(questionId);
  const next = current.includes(option)
    ? current.filter((item) => item !== option)
    : [...current, option];

  emitValue(questionId, next);
}

function setBoolean(questionId: string, value: boolean) {
  if (props.disabled || props.readonly) return;
  emitValue(questionId, value);
}
</script>

<template>
  <view v-if="questions.length" class="questionnaire">
    <view v-if="schema?.title || schema?.description" class="questionnaire__head">
      <text v-if="schema?.title" class="questionnaire__title">{{ schema.title }}</text>
      <text v-if="schema?.description" class="questionnaire__description">{{ schema.description }}</text>
    </view>

    <view class="questionnaire__list">
      <view v-for="question in questions" :key="question.id" class="questionnaire__item">
        <view class="questionnaire__copy">
          <view class="questionnaire__label-row">
            <text class="questionnaire__label">{{ question.label }}</text>
            <text v-if="question.required" class="questionnaire__required">Required</text>
          </view>
          <text v-if="question.help_text" class="questionnaire__help">{{ question.help_text }}</text>
        </view>

        <app-input
          v-if="question.type === 'text'"
          :modelValue="answerString(question.id)"
          :disabled="disabled || readonly"
          :maxlength="question.max_length ?? -1"
          placeholder="Your answer"
          @update:modelValue="emitValue(question.id, $event)"
        />

        <app-textarea
          v-else-if="question.type === 'long_text'"
          :modelValue="answerString(question.id)"
          :disabled="disabled || readonly"
          :maxlength="question.max_length ?? -1"
          placeholder="Write your answer"
          @update:modelValue="emitValue(question.id, $event)"
        />

        <app-input
          v-else-if="question.type === 'number'"
          :modelValue="answerNumber(question.id)"
          type="digit"
          :disabled="disabled || readonly"
          placeholder="Enter a number"
          @update:modelValue="onNumberInput(question.id, $event)"
        />

        <view v-else-if="question.type === 'boolean'" class="questionnaire__choices">
          <view
            :class="['questionnaire__choice', answerBoolean(question.id) === true && 'questionnaire__choice--active', (disabled || readonly) && 'questionnaire__choice--disabled']"
            @click="setBoolean(question.id, true)"
          >
            <text>Yes</text>
          </view>
          <view
            :class="['questionnaire__choice', answerBoolean(question.id) === false && 'questionnaire__choice--active', (disabled || readonly) && 'questionnaire__choice--disabled']"
            @click="setBoolean(question.id, false)"
          >
            <text>No</text>
          </view>
        </view>

        <view
          v-else-if="question.type === 'single_choice' && question.options?.length"
          class="questionnaire__choices"
        >
          <view
            v-for="option in question.options"
            :key="option"
            :class="['questionnaire__choice', answerString(question.id) === option && 'questionnaire__choice--active', (disabled || readonly) && 'questionnaire__choice--disabled']"
            @click="toggleSingleChoice(question.id, option)"
          >
            <text>{{ option }}</text>
          </view>
        </view>

        <view
          v-else-if="question.type === 'multi_choice' && question.options?.length"
          class="questionnaire__choices"
        >
          <view
            v-for="option in question.options"
            :key="option"
            :class="['questionnaire__choice', answerList(question.id).includes(option) && 'questionnaire__choice--active', (disabled || readonly) && 'questionnaire__choice--disabled']"
            @click="toggleMultiChoice(question.id, option)"
          >
            <text>{{ option }}</text>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.questionnaire {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.questionnaire__head {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.questionnaire__title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.questionnaire__description {
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.questionnaire__list {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.questionnaire__item {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 24rpx;
  border-radius: var(--ds-radius-lg);
  border: 2rpx solid rgba(15, 23, 42, 0.06);
  background: rgba(248, 250, 252, 0.76);
}

.questionnaire__copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.questionnaire__label-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-wrap: wrap;
}

.questionnaire__label {
  font-size: 27rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.questionnaire__required {
  font-size: 20rpx;
  color: var(--ds-accent);
  background: rgba(220, 38, 38, 0.08);
  border-radius: 999rpx;
  padding: 4rpx 12rpx;
  font-family: var(--ds-font-mono);
}

.questionnaire__help {
  font-size: 22rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.questionnaire__choices {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.questionnaire__choice {
  padding: 14rpx 18rpx;
  border-radius: 999rpx;
  border: 2rpx solid rgba(15, 23, 42, 0.08);
  background: var(--ds-card);
  color: var(--ds-foreground);
  font-size: 24rpx;
  transition: background 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}

.questionnaire__choice--active {
  background: rgba(220, 38, 38, 0.1);
  border-color: rgba(220, 38, 38, 0.2);
  color: var(--ds-accent);
}

.questionnaire__choice--disabled {
  opacity: 0.55;
}
</style>
