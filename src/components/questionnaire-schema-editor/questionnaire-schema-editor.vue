<script setup lang="ts">
import { computed } from 'vue';
import type {
  QuestionnaireQuestion,
  QuestionnaireQuestionType,
  TrackQuestionnaireSchema,
} from '@/app/data/models/activity.models';

const QUESTION_TYPES: Array<{ value: QuestionnaireQuestionType; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'long_text', label: 'Long text' },
  { value: 'single_choice', label: 'Single choice' },
  { value: 'multi_choice', label: 'Multi choice' },
  { value: 'number', label: 'Number' },
  { value: 'boolean', label: 'Yes/No' },
];

const props = withDefaults(
  defineProps<{
    modelValue?: TrackQuestionnaireSchema | null
    title?: string
    hint?: string
    disabled?: boolean
  }>(),
  {
    modelValue: null,
    title: 'Questionnaire',
    hint: '',
    disabled: false,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: TrackQuestionnaireSchema]
}>();

const schema = computed<TrackQuestionnaireSchema>(() => ({
  title: props.modelValue?.title ?? null,
  description: props.modelValue?.description ?? null,
  questions: props.modelValue?.questions ?? [],
}));

function nextSchema(): TrackQuestionnaireSchema {
  return {
    title: schema.value.title,
    description: schema.value.description,
    questions: schema.value.questions.map((question) => ({
      ...question,
      options: question.options ? [...question.options] : null,
    })),
  };
}

function emitSchema(next: TrackQuestionnaireSchema) {
  emit('update:modelValue', next);
}

function updateSchemaField(field: 'title' | 'description', value: string) {
  const next = nextSchema();
  const trimmed = value.trim();
  next[field] = trimmed.length ? trimmed : null;
  emitSchema(next);
}

function makeQuestionId(index: number) {
  return `question_${index + 1}`;
}

function addQuestion() {
  if (props.disabled) return;

  const next = nextSchema();
  next.questions.push({
    id: makeQuestionId(next.questions.length),
    label: '',
    type: 'text',
    required: false,
    help_text: null,
    options: null,
    min_length: null,
    max_length: null,
    min_value: null,
    max_value: null,
  });
  emitSchema(next);
}

function updateQuestion(index: number, patch: Partial<QuestionnaireQuestion>) {
  const next = nextSchema();
  const existing = next.questions[index];

  if (!existing) return;

  next.questions[index] = {
    ...existing,
    ...patch,
  };
  emitSchema(next);
}

function removeQuestion(index: number) {
  if (props.disabled) return;

  const next = nextSchema();
  next.questions.splice(index, 1);
  emitSchema(next);
}

function updateQuestionText(
  index: number,
  field: 'id' | 'label' | 'help_text',
  value: string,
) {
  const trimmed = value.trim();
  updateQuestion(index, {
    [field]: field === 'help_text' ? (trimmed || null) : trimmed,
  });
}

function updateQuestionType(index: number, value: QuestionnaireQuestionType) {
  const current = schema.value.questions[index];
  if (!current) return;

  const needsOptions = value === 'single_choice' || value === 'multi_choice';
  const supportsLength = value === 'text' || value === 'long_text';
  const supportsValueRange = value === 'number';

  updateQuestion(index, {
    type: value,
    options: needsOptions ? (current.options ?? []) : null,
    min_length: supportsLength ? current.min_length : null,
    max_length: supportsLength ? current.max_length : null,
    min_value: supportsValueRange ? current.min_value : null,
    max_value: supportsValueRange ? current.max_value : null,
  });
}

function updateQuestionOptions(index: number, value: string) {
  const options = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  updateQuestion(index, {
    options,
  });
}

function updateQuestionNumber(
  index: number,
  field: 'min_length' | 'max_length' | 'min_value' | 'max_value',
  value: string,
) {
  const trimmed = value.trim();
  updateQuestion(index, {
    [field]: trimmed.length ? Number(trimmed) : null,
  });
}

function optionsInput(question: QuestionnaireQuestion) {
  return question.options?.join(', ') ?? '';
}

function numberInput(value: number | null) {
  return value == null || !Number.isFinite(value) ? '' : String(value);
}
</script>

<template>
  <view class="schema-editor">
    <view class="schema-editor__head">
      <view class="schema-editor__copy">
        <text class="schema-editor__title">{{ title }}</text>
        <text v-if="hint" class="schema-editor__hint">{{ hint }}</text>
      </view>

      <app-button variant="secondary" size="sm" :disabled="disabled" @click="addQuestion">
        <up-icon name="plus" size="14" color="currentColor" />
        Add question
      </app-button>
    </view>

    <view class="schema-editor__meta">
      <view class="schema-editor__field">
        <text class="schema-editor__label">Form title</text>
        <app-input
          :modelValue="schema.title ?? ''"
          :disabled="disabled"
          placeholder="Optional"
          :maxlength="255"
          @update:modelValue="updateSchemaField('title', $event)"
        />
      </view>

      <view class="schema-editor__field">
        <text class="schema-editor__label">Description</text>
        <app-textarea
          :modelValue="schema.description ?? ''"
          :disabled="disabled"
          placeholder="Optional guidance for students"
          :maxlength="1000"
          @update:modelValue="updateSchemaField('description', $event)"
        />
      </view>
    </view>

    <empty-state
      v-if="!schema.questions.length"
      title="No questions yet"
      message="Leave this empty if the track does not need extra answers."
    />

    <view v-else class="schema-editor__list">
      <view v-for="(question, index) in schema.questions" :key="`${question.id}-${index}`" class="schema-editor__item">
        <view class="schema-editor__item-head">
          <view class="schema-editor__item-badge">
            <text>Q{{ index + 1 }}</text>
          </view>

          <app-button variant="ghost" size="sm" :disabled="disabled" @click="removeQuestion(index)">
            <up-icon name="trash" size="14" color="currentColor" />
            Remove
          </app-button>
        </view>

        <view class="schema-editor__grid">
          <view class="schema-editor__field">
            <text class="schema-editor__label">Question label</text>
            <app-input
              :modelValue="question.label"
              :disabled="disabled"
              placeholder="What should students answer?"
              :maxlength="255"
              @update:modelValue="updateQuestionText(index, 'label', $event)"
            />
          </view>

          <view class="schema-editor__field">
            <text class="schema-editor__label">Question ID</text>
            <app-input
              :modelValue="question.id"
              :disabled="disabled"
              placeholder="question_id"
              :maxlength="64"
              @update:modelValue="updateQuestionText(index, 'id', $event)"
            />
          </view>
        </view>

        <view class="schema-editor__field">
          <text class="schema-editor__label">Help text</text>
          <app-textarea
            :modelValue="question.help_text ?? ''"
            :disabled="disabled"
            placeholder="Optional helper copy"
            :maxlength="500"
            @update:modelValue="updateQuestionText(index, 'help_text', $event)"
          />
        </view>

        <view class="schema-editor__field">
          <text class="schema-editor__label">Answer type</text>
          <view class="schema-editor__chips">
            <view
              v-for="typeOption in QUESTION_TYPES"
              :key="typeOption.value"
              :class="['schema-editor__chip', question.type === typeOption.value && 'schema-editor__chip--active', disabled && 'schema-editor__chip--disabled']"
              @click="!disabled ? updateQuestionType(index, typeOption.value) : undefined"
            >
              <text>{{ typeOption.label }}</text>
            </view>
          </view>
        </view>

        <view class="schema-editor__field">
          <text class="schema-editor__label">Required</text>
          <view class="schema-editor__chips">
            <view
              :class="['schema-editor__chip', question.required && 'schema-editor__chip--active', disabled && 'schema-editor__chip--disabled']"
              @click="!disabled ? updateQuestion(index, { required: true }) : undefined"
            >
              <text>Yes</text>
            </view>
            <view
              :class="['schema-editor__chip', !question.required && 'schema-editor__chip--active', disabled && 'schema-editor__chip--disabled']"
              @click="!disabled ? updateQuestion(index, { required: false }) : undefined"
            >
              <text>No</text>
            </view>
          </view>
        </view>

        <view v-if="question.type === 'single_choice' || question.type === 'multi_choice'" class="schema-editor__field">
          <text class="schema-editor__label">Options</text>
          <app-input
            :modelValue="optionsInput(question)"
            :disabled="disabled"
            placeholder="Option A, Option B, Option C"
            :maxlength="500"
            @update:modelValue="updateQuestionOptions(index, $event)"
          />
        </view>

        <view
          v-if="question.type === 'text' || question.type === 'long_text' || question.type === 'number'"
          class="schema-editor__grid"
        >
          <view v-if="question.type === 'text' || question.type === 'long_text'" class="schema-editor__field">
            <text class="schema-editor__label">Min length</text>
            <app-input
              :modelValue="numberInput(question.min_length)"
              type="digit"
              :disabled="disabled"
              placeholder="Optional"
              @update:modelValue="updateQuestionNumber(index, 'min_length', $event)"
            />
          </view>

          <view v-if="question.type === 'text' || question.type === 'long_text'" class="schema-editor__field">
            <text class="schema-editor__label">Max length</text>
            <app-input
              :modelValue="numberInput(question.max_length)"
              type="digit"
              :disabled="disabled"
              placeholder="Optional"
              @update:modelValue="updateQuestionNumber(index, 'max_length', $event)"
            />
          </view>

          <view v-if="question.type === 'number'" class="schema-editor__field">
            <text class="schema-editor__label">Min value</text>
            <app-input
              :modelValue="numberInput(question.min_value)"
              type="digit"
              :disabled="disabled"
              placeholder="Optional"
              @update:modelValue="updateQuestionNumber(index, 'min_value', $event)"
            />
          </view>

          <view v-if="question.type === 'number'" class="schema-editor__field">
            <text class="schema-editor__label">Max value</text>
            <app-input
              :modelValue="numberInput(question.max_value)"
              type="digit"
              :disabled="disabled"
              placeholder="Optional"
              @update:modelValue="updateQuestionNumber(index, 'max_value', $event)"
            />
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.schema-editor {
  display: flex;
  flex-direction: column;
  gap: 22rpx;
}

.schema-editor__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.schema-editor__copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.schema-editor__title {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.schema-editor__hint {
  font-size: 23rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.schema-editor__meta,
.schema-editor__list {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.schema-editor__item {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  padding: 24rpx;
  border-radius: var(--ds-radius-xl);
  background: rgba(248, 250, 252, 0.82);
  border: 2rpx solid rgba(15, 23, 42, 0.06);
}

.schema-editor__item-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.schema-editor__item-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 52rpx;
  padding: 0 18rpx;
  border-radius: var(--ds-radius-pill);
  background: rgba(220, 38, 38, 0.08);
  color: var(--ds-accent);
  font-size: 21rpx;
  font-family: var(--ds-font-mono);
}

.schema-editor__field {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.schema-editor__label {
  font-size: 22rpx;
  font-family: var(--ds-font-mono);
  color: var(--ds-muted-foreground);
}

.schema-editor__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16rpx;
}

.schema-editor__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.schema-editor__chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 54rpx;
  padding: 0 18rpx;
  border-radius: var(--ds-radius-pill);
  border: 2rpx solid rgba(15, 23, 42, 0.08);
  background: rgba(255, 255, 255, 0.94);
  color: var(--ds-muted-foreground);
  font-size: 22rpx;
  font-weight: 600;
}

.schema-editor__chip--active {
  border-color: rgba(220, 38, 38, 0.16);
  background: rgba(220, 38, 38, 0.08);
  color: var(--ds-accent);
}

.schema-editor__chip--disabled {
  opacity: 0.58;
}

@media (min-width: 960px) {
  .schema-editor__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
