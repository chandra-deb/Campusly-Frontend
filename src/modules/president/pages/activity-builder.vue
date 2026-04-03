<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import {
  addActivitySession,
  createActivity,
  createStampRule,
  getActivityDetailForStudent,
  publishActivity,
} from '@/app/data/api/activities.api';
import type {
  ActivityCreateRequest,
  ActivityDetailWithStatus,
  ActivityType,
  StampRuleType,
} from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDate, formatDateTime } from '@/app/core/utils/formatters';

type WizardStepId = 'basics' | 'sessions' | 'rules' | 'review';

const WIZARD_STEPS: Array<{ id: WizardStepId; label: string }> = [
  { id: 'basics', label: 'Basics' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'rules', label: 'Stamp Rules' },
  { id: 'review', label: 'Review' },
];

const orgId = ref<number | null>(null);
const activityId = ref<number | null>(null);
const detail = ref<ActivityDetailWithStatus | null>(null);
const isLoading = ref(false);
const message = ref('');
const errorMessage = ref('');
const currentStep = ref<WizardStepId>('basics');
const completedSteps = ref<WizardStepId[]>([]);
const feedbackOffsetX = ref(0);
const feedbackTouchStartX = ref(0);
const feedbackTouchStartY = ref(0);
const feedbackSwipeActive = ref(false);

const activityTypes: ActivityType[] = ['GENERAL', 'WORKSHOP', 'COMPETITION', 'SEMINAR', 'VOLUNTEER'];
const ruleTypes: StampRuleType[] = ['SESSION_RANGE', 'ALL_SESSIONS', 'PER_SESSION', 'MANUAL'];

const form = ref<ActivityCreateRequest>({
  org_id: 0,
  title: '',
  description: '',
  category: '',
  type: 'GENERAL',
  has_waitlist: false,
  waitlist_max: null,
  max_participants: null,
  priority_departments: [],
});
const priorityDepartmentsInput = ref('');

const sessionForm = ref({
  session_date: '',
  start_time: '',
  end_time: '',
  location: '',
});

const ruleForm = ref({
  rule_type: 'PER_SESSION' as StampRuleType,
  name: '',
  description: '',
  required_sessions: '',
  from_session_number: '',
  to_session_number: '',
});

const hasDraft = computed(() => Boolean(activityId.value));
const isBasicsLocked = computed(() => hasDraft.value);
const currentStepIndex = computed(() => WIZARD_STEPS.findIndex((step) => step.id === currentStep.value));
const canAddSession = computed(() =>
  Boolean(
    activityId.value
    && sessionForm.value.session_date
    && sessionForm.value.start_time
    && sessionForm.value.end_time,
  ) && !isLoading.value,
);
const canAddRule = computed(() =>
  Boolean(activityId.value && ruleForm.value.name.trim()) && !isLoading.value,
);
const canPublish = computed(() => Boolean(activityId.value && detail.value?.sessions.length) && !isLoading.value);
const canAdvance = computed(() => {
  if (isLoading.value) {
    return false;
  }

  if (currentStep.value === 'basics') {
    return Boolean(orgId.value && form.value.title.trim());
  }

  if (currentStep.value === 'sessions') {
    return Boolean(detail.value?.sessions.length);
  }

  if (currentStep.value === 'rules') {
    return hasDraft.value;
  }

  return canPublish.value;
});

const primaryActionLabel = computed(() => {
  if (currentStep.value === 'basics') {
    return 'Next';
  }

  if (currentStep.value === 'rules') {
    return 'Review';
  }

  if (currentStep.value === 'review') {
    return 'Publish';
  }

  return 'Next';
});
const hasFeedback = computed(() => Boolean(errorMessage.value || message.value));
const feedbackTone = computed<'success' | 'danger'>(() => (errorMessage.value ? 'danger' : 'success'));
const feedbackTitle = computed(() => (errorMessage.value ? 'Builder blocked' : 'Saved'));
const feedbackBody = computed(() => errorMessage.value || message.value);
const feedbackStyle = computed(() => ({
  transform: `translateX(${feedbackOffsetX.value}rpx)`,
  opacity: String(Math.max(0.2, 1 - Math.min(Math.abs(feedbackOffsetX.value) / 320, 0.8))),
}));

function clearFeedback() {
  errorMessage.value = '';
  message.value = '';
  feedbackOffsetX.value = 0;
  feedbackSwipeActive.value = false;
}

function markStepComplete(stepId: WizardStepId) {
  if (!completedSteps.value.includes(stepId)) {
    completedSteps.value = [...completedSteps.value, stepId];
  }
}

function isStepComplete(stepId: WizardStepId): boolean {
  return completedSteps.value.includes(stepId);
}

function isCurrentStep(stepId: WizardStepId): boolean {
  return currentStep.value === stepId;
}

function canSelectStep(stepId: WizardStepId): boolean {
  if (isLoading.value) {
    return false;
  }

  return stepId === currentStep.value || isStepComplete(stepId);
}

function dismissFeedback() {
  clearFeedback();
}

function onFeedbackTouchStart(event: any) {
  if (!hasFeedback.value) {
    return;
  }

  const touch = event.touches?.[0];
  feedbackTouchStartX.value = touch?.clientX ?? 0;
  feedbackTouchStartY.value = touch?.clientY ?? 0;
  feedbackSwipeActive.value = true;
}

function onFeedbackTouchMove(event: any) {
  if (!feedbackSwipeActive.value) {
    return;
  }

  const touch = event.touches?.[0];
  const nextX = touch?.clientX ?? feedbackTouchStartX.value;
  const nextY = touch?.clientY ?? feedbackTouchStartY.value;
  const deltaX = nextX - feedbackTouchStartX.value;
  const deltaY = nextY - feedbackTouchStartY.value;

  if (Math.abs(deltaY) > Math.abs(deltaX) && Math.abs(deltaY) > 8) {
    feedbackSwipeActive.value = false;
    feedbackOffsetX.value = 0;
    return;
  }

  feedbackOffsetX.value = deltaX;
}

function onFeedbackTouchEnd() {
  if (Math.abs(feedbackOffsetX.value) > 120) {
    dismissFeedback();
    return;
  }

  feedbackSwipeActive.value = false;
  feedbackOffsetX.value = 0;
}

function resetSessionForm() {
  sessionForm.value = {
    session_date: '',
    start_time: '',
    end_time: '',
    location: '',
  };
}

function onSessionDateChange(event: any) {
  sessionForm.value.session_date = event.detail?.value ?? '';
}

function onSessionStartTimeChange(event: any) {
  sessionForm.value.start_time = event.detail?.value ?? '';
}

function onSessionEndTimeChange(event: any) {
  sessionForm.value.end_time = event.detail?.value ?? '';
}

function buildSessionDateTime(date: string, time: string): string {
  return `${date}T${time}:00`;
}

function resetRuleForm() {
  ruleForm.value = {
    rule_type: 'PER_SESSION',
    name: '',
    description: '',
    required_sessions: '',
    from_session_number: '',
    to_session_number: '',
  };
}

function setMaxParticipants(value: string) {
  const nextValue = value.trim();
  form.value.max_participants = nextValue ? Number(nextValue) : null;
}

function setWaitlistMax(value: string) {
  const nextValue = value.trim();
  form.value.waitlist_max = nextValue ? Number(nextValue) : null;
}

function setHasWaitlist(enabled: boolean) {
  form.value.has_waitlist = enabled;
  if (!enabled) {
    form.value.waitlist_max = null;
  }
}

function setPriorityDepartments(value: string) {
  priorityDepartmentsInput.value = value;
  form.value.priority_departments = value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function syncFormFromDetail(source: ActivityDetailWithStatus) {
  form.value = {
    ...form.value,
    org_id: source.org_id,
    title: source.title,
    description: source.description ?? '',
    category: source.category ?? '',
    type: source.type,
    has_waitlist: source.has_waitlist,
    waitlist_max: source.waitlist_max ?? null,
    max_participants: source.max_participants ?? null,
    priority_departments: source.priority_departments ?? [],
  };
  priorityDepartmentsInput.value = (source.priority_departments ?? []).join(', ');
}

function syncCompletedSteps() {
  if (activityId.value) {
    markStepComplete('basics');
  }

  if (detail.value?.sessions.length) {
    markStepComplete('sessions');
  }

  if (detail.value?.stamp_rules.length) {
    markStepComplete('rules');
  }
}

async function refreshDetail() {
  if (!activityId.value) {
    return;
  }

  const fetched = await getActivityDetailForStudent(activityId.value);
  detail.value = fetched;
  syncFormFromDetail(fetched);
  syncCompletedSteps();
}

async function loadDetail() {
  if (!activityId.value) {
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    await refreshDetail();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load the draft.';
  } finally {
    isLoading.value = false;
  }
}

function buildActivityPayload(): ActivityCreateRequest {
  return {
    ...form.value,
    org_id: orgId.value ?? 0,
    title: form.value.title.trim(),
    description: form.value.description?.trim() ? form.value.description.trim() : null,
    category: form.value.category?.trim() ? form.value.category.trim() : null,
    max_participants: form.value.max_participants ?? null,
    waitlist_max: form.value.has_waitlist ? (form.value.waitlist_max ?? null) : null,
    priority_departments: form.value.priority_departments ?? [],
  };
}

async function createDraftStep(): Promise<boolean> {
  if (activityId.value) {
    markStepComplete('basics');
    return true;
  }

  if (!orgId.value || !form.value.title.trim()) {
    errorMessage.value = 'Organization and title are required.';
    return false;
  }

  isLoading.value = true;
  clearFeedback();

  try {
    const created = await createActivity(buildActivityPayload());
    activityId.value = created.id;
    await refreshDetail();
    markStepComplete('basics');
    message.value = 'Draft created.';
    return true;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to create the draft.';
    return false;
  } finally {
    isLoading.value = false;
  }
}

async function handleAddSession() {
  if (!activityId.value) {
    errorMessage.value = 'Create the draft first.';
    return;
  }

  if (!sessionForm.value.session_date || !sessionForm.value.start_time || !sessionForm.value.end_time) {
    errorMessage.value = 'Date, start time, and end time are required.';
    return;
  }

  const startDateTime = buildSessionDateTime(sessionForm.value.session_date, sessionForm.value.start_time);
  const endDateTime = buildSessionDateTime(sessionForm.value.session_date, sessionForm.value.end_time);

  if (Date.parse(startDateTime) >= Date.parse(endDateTime)) {
    errorMessage.value = 'End time must be after start time.';
    return;
  }

  isLoading.value = true;
  clearFeedback();

  try {
    await addActivitySession(activityId.value, {
      session_date: sessionForm.value.session_date,
      start_time: startDateTime,
      end_time: endDateTime,
      location: sessionForm.value.location || null,
    });
    await refreshDetail();
    resetSessionForm();
    message.value = 'Session added.';
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to add the session.';
  } finally {
    isLoading.value = false;
  }
}

async function handleAddRule() {
  if (!activityId.value) {
    errorMessage.value = 'Create the draft first.';
    return;
  }

  if (!ruleForm.value.name.trim()) {
    errorMessage.value = 'Rule name is required.';
    return;
  }

  isLoading.value = true;
  clearFeedback();

  try {
    await createStampRule(activityId.value, {
      rule_type: ruleForm.value.rule_type,
      name: ruleForm.value.name.trim(),
      description: ruleForm.value.description?.trim() ? ruleForm.value.description.trim() : null,
      required_sessions: ruleForm.value.required_sessions ? Number(ruleForm.value.required_sessions) : null,
      from_session_number: ruleForm.value.from_session_number ? Number(ruleForm.value.from_session_number) : null,
      to_session_number: ruleForm.value.to_session_number ? Number(ruleForm.value.to_session_number) : null,
    });
    await refreshDetail();
    resetRuleForm();
    message.value = 'Stamp rule added.';
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to add the rule.';
  } finally {
    isLoading.value = false;
  }
}

async function handlePublish() {
  if (!activityId.value) {
    return;
  }

  isLoading.value = true;
  clearFeedback();

  try {
    await publishActivity(activityId.value);
    await refreshDetail();
    const targetOrgId = detail.value?.org_id ?? orgId.value;
    const targetUrl = targetOrgId
      ? `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST)}?orgId=${targetOrgId}`
      : toPageUrl(APP_ROUTES.PRESIDENT_HOME);

    uni.redirectTo({ url: targetUrl });
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to publish the activity.';
  } finally {
    isLoading.value = false;
  }
}

function moveToStep(stepId: WizardStepId) {
  if (canSelectStep(stepId)) {
    currentStep.value = stepId;
  }
}

function goBack() {
  if (currentStepIndex.value <= 0) {
    return;
  }

  currentStep.value = WIZARD_STEPS[currentStepIndex.value - 1].id;
}

async function goNext() {
  if (currentStep.value === 'basics') {
    const ok = await createDraftStep();
    if (ok) {
      currentStep.value = 'sessions';
    }
    return;
  }

  if (currentStep.value === 'sessions') {
    if (!detail.value?.sessions.length) {
      errorMessage.value = 'Add at least one session.';
      return;
    }

    clearFeedback();
    markStepComplete('sessions');
    currentStep.value = 'rules';
    return;
  }

  if (currentStep.value === 'rules') {
    clearFeedback();
    markStepComplete('rules');
    currentStep.value = 'review';
  }
}

async function handlePrimaryAction() {
  if (currentStep.value === 'review') {
    await handlePublish();
    return;
  }

  await goNext();
}

onLoad((query) => {
  const parsedOrgId = Number(query?.orgId ?? '');
  const parsedActivityId = Number(query?.activityId ?? '');
  orgId.value = Number.isFinite(parsedOrgId) && parsedOrgId > 0 ? parsedOrgId : null;
  activityId.value = Number.isFinite(parsedActivityId) && parsedActivityId > 0 ? parsedActivityId : null;
  form.value.org_id = orgId.value ?? 0;

  if (activityId.value) {
    void loadDetail();
  }
});
</script>

<template>
  <role-shell class="builder-page" title="Activity Builder" roleLabel="President">
    <view
      v-if="hasFeedback"
      class="builder-feedback-overlay"
      @touchstart="onFeedbackTouchStart"
      @touchmove.stop.prevent="onFeedbackTouchMove"
      @touchend="onFeedbackTouchEnd"
      @touchcancel="onFeedbackTouchEnd"
    >
      <view :class="['builder-feedback', `builder-feedback--${feedbackTone}`]" :style="feedbackStyle">
        <view :class="['builder-feedback__dot', `builder-feedback__dot--${feedbackTone}`]" />
        <view class="builder-feedback__copy">
          <text class="builder-feedback__title">{{ feedbackTitle }}</text>
          <text class="builder-feedback__message">{{ feedbackBody }}</text>
        </view>
      </view>
    </view>

    <view class="builder-page__content">
      <view class="builder-stepper-shell">
        <scroll-view scroll-x class="builder-stepper-scroll">
          <view class="builder-stepper">
            <view
              v-for="(step, index) in WIZARD_STEPS"
              :key="step.id"
              :class="[
                'builder-stepper__step',
                isCurrentStep(step.id) && 'builder-stepper__step--current',
                isStepComplete(step.id) && 'builder-stepper__step--complete',
                !canSelectStep(step.id) && 'builder-stepper__step--locked',
              ]"
              @click="moveToStep(step.id)"
            >
              <view
                v-if="index > 0"
                :class="['builder-stepper__line', 'builder-stepper__line--left', index <= currentStepIndex && 'builder-stepper__line--active']"
              />
              <view
                v-if="index < WIZARD_STEPS.length - 1"
                :class="['builder-stepper__line', 'builder-stepper__line--right', index < currentStepIndex && 'builder-stepper__line--active']"
              />
              <view class="builder-stepper__marker">
                <text>{{ isStepComplete(step.id) ? '✓' : index + 1 }}</text>
              </view>
              <text class="builder-stepper__label">{{ step.label }}</text>
            </view>
          </view>
        </scroll-view>
      </view>

      <app-card variant="featured" padding="md">
        <view v-if="currentStep === 'basics'" class="president-panel">
          <view class="builder-section-head">
            <text class="president-panel__title">Basics</text>
            <text v-if="isBasicsLocked" class="president-badge president-badge--muted">Saved</text>
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Title</text>
            <app-input
              :modelValue="form.title"
              :disabled="isBasicsLocked"
              @update:modelValue="form.title = $event"
              placeholder="Activity title"
            />
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Description</text>
            <app-input
              :modelValue="form.description || ''"
              :disabled="isBasicsLocked"
              @update:modelValue="form.description = $event"
              placeholder="Description"
            />
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Category</text>
            <app-input
              :modelValue="form.category || ''"
              :disabled="isBasicsLocked"
              @update:modelValue="form.category = $event"
              placeholder="Category"
            />
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Type</text>
            <scroll-view scroll-x class="president-scroll-row">
              <view class="president-scroll-row__content">
                <view
                  v-for="type in activityTypes"
                  :key="type"
                  :class="[
                    'president-select-chip',
                    form.type === type && 'president-select-chip--active',
                    isBasicsLocked && 'builder-select-chip--disabled',
                  ]"
                  @click="!isBasicsLocked ? (form.type = type) : undefined"
                >
                  <text>{{ type }}</text>
                </view>
              </view>
            </scroll-view>
          </view>

          <view class="builder-meta-panel">
            <view class="builder-meta-panel__head">
              <text class="president-form-section__label">Registration</text>
              <text class="builder-meta-panel__note">Optional</text>
            </view>

            <view class="builder-toggle-row">
              <view class="builder-toggle-row__copy">
                <text class="builder-toggle-row__title">Waitlist</text>
                <text class="builder-toggle-row__meta">{{ form.has_waitlist ? 'Enabled' : 'Disabled' }}</text>
              </view>
              <view class="builder-binary">
                <view
                  :class="['builder-binary__chip', !form.has_waitlist && 'builder-binary__chip--active', isBasicsLocked && 'builder-binary__chip--disabled']"
                  @click="!isBasicsLocked ? setHasWaitlist(false) : undefined"
                >
                  <text>No</text>
                </view>
                <view
                  :class="['builder-binary__chip', form.has_waitlist && 'builder-binary__chip--active', isBasicsLocked && 'builder-binary__chip--disabled']"
                  @click="!isBasicsLocked ? setHasWaitlist(true) : undefined"
                >
                  <text>Yes</text>
                </view>
              </view>
            </view>

            <view class="builder-form-grid">
              <view class="president-form-section">
                <text class="president-form-section__label">Max participants</text>
                <app-input
                  :modelValue="form.max_participants == null ? '' : String(form.max_participants)"
                  type="digit"
                  :disabled="isBasicsLocked"
                  @update:modelValue="setMaxParticipants($event)"
                  placeholder="Unlimited"
                />
              </view>

              <view v-if="form.has_waitlist" class="president-form-section">
                <text class="president-form-section__label">Waitlist size</text>
                <app-input
                  :modelValue="form.waitlist_max == null ? '' : String(form.waitlist_max)"
                  type="digit"
                  :disabled="isBasicsLocked"
                  @update:modelValue="setWaitlistMax($event)"
                  placeholder="Unlimited"
                />
              </view>
            </view>

            <view class="president-form-section">
              <view class="builder-section-head builder-section-head--stack">
                <text class="president-form-section__label">Priority departments</text>
                <text class="builder-meta-panel__note">{{ form.priority_departments?.length ?? 0 }}</text>
              </view>
              <app-input
                :modelValue="priorityDepartmentsInput"
                :disabled="isBasicsLocked"
                @update:modelValue="setPriorityDepartments($event)"
                placeholder="AI, CST, Software"
              />
              <view v-if="form.priority_departments?.length" class="builder-chip-row">
                <text
                  v-for="department in form.priority_departments"
                  :key="department"
                  class="builder-chip-row__item"
                >
                  {{ department }}
                </text>
              </view>
            </view>
          </view>

          <view class="builder-step-actions">
            <app-button variant="primary" size="md" :block="true" :disabled="!canAdvance" :loading="isLoading" @click="handlePrimaryAction">
              <up-icon name="arrow-right" size="16" color="currentColor" />
              {{ primaryActionLabel }}
            </app-button>
          </view>
        </view>

        <view v-else-if="currentStep === 'sessions'" class="president-panel">
          <view class="builder-section-head">
            <text class="president-panel__title">Sessions</text>
            <text class="president-badge president-badge--muted">{{ detail?.sessions.length ?? 0 }}</text>
          </view>

          <empty-state v-if="!detail?.sessions.length" title="No sessions" />

          <view v-else class="builder-list">
            <view v-for="session in detail.sessions" :key="session.id" class="builder-list__item">
              <view class="builder-list__row">
                <text class="builder-list__title">Session {{ session.session_number }}</text>
                <text class="president-badge president-badge--muted">{{ formatDate(session.session_date) }}</text>
              </view>
              <text class="builder-list__meta">{{ formatDateTime(session.start_time) }} to {{ formatDateTime(session.end_time) }}</text>
              <text v-if="session.location" class="builder-list__meta">{{ session.location }}</text>
            </view>
          </view>

          <view class="builder-divider" />

          <view class="president-form-section">
            <text class="president-form-section__label">Session date</text>
            <picker mode="date" :value="sessionForm.session_date" @change="onSessionDateChange">
              <view :class="['builder-picker-field', sessionForm.session_date && 'builder-picker-field--filled']">
                <view class="builder-picker-field__content">
                  <up-icon name="calendar" size="18" color="currentColor" />
                  <text class="builder-picker-field__text">{{ sessionForm.session_date || 'Select date' }}</text>
                </view>
                <up-icon name="arrow-right" size="16" color="currentColor" />
              </view>
            </picker>
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Start time</text>
            <picker mode="time" :value="sessionForm.start_time" @change="onSessionStartTimeChange">
              <view :class="['builder-picker-field', sessionForm.start_time && 'builder-picker-field--filled']">
                <view class="builder-picker-field__content">
                  <up-icon name="clock" size="18" color="currentColor" />
                  <text class="builder-picker-field__text">{{ sessionForm.start_time || 'Select start time' }}</text>
                </view>
                <up-icon name="arrow-right" size="16" color="currentColor" />
              </view>
            </picker>
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">End time</text>
            <picker mode="time" :value="sessionForm.end_time" @change="onSessionEndTimeChange">
              <view :class="['builder-picker-field', sessionForm.end_time && 'builder-picker-field--filled']">
                <view class="builder-picker-field__content">
                  <up-icon name="clock" size="18" color="currentColor" />
                  <text class="builder-picker-field__text">{{ sessionForm.end_time || 'Select end time' }}</text>
                </view>
                <up-icon name="arrow-right" size="16" color="currentColor" />
              </view>
            </picker>
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Location</text>
            <app-input :modelValue="sessionForm.location" @update:modelValue="sessionForm.location = $event" placeholder="Location" />
          </view>

          <app-button variant="secondary" size="md" :block="true" :disabled="!canAddSession" :loading="isLoading" @click="handleAddSession">
            <up-icon name="plus" size="16" color="currentColor" />
            Add session
          </app-button>

          <view class="builder-step-actions">
            <app-button variant="secondary" size="md" :disabled="isLoading" @click="goBack">
              <up-icon name="arrow-left" size="16" color="currentColor" />
              Back
            </app-button>
            <app-button variant="primary" size="md" :disabled="!canAdvance" :loading="isLoading" @click="handlePrimaryAction">
              <up-icon name="arrow-right" size="16" color="currentColor" />
              {{ primaryActionLabel }}
            </app-button>
          </view>
        </view>

        <view v-else-if="currentStep === 'rules'" class="president-panel">
          <view class="builder-section-head">
            <text class="president-panel__title">Stamp Rules</text>
            <text class="president-badge president-badge--muted">{{ detail?.stamp_rules.length ?? 0 }}</text>
          </view>

          <empty-state v-if="!detail?.stamp_rules.length" title="No rules" />

          <view v-else class="builder-list">
            <view v-for="rule in detail.stamp_rules" :key="rule.id" class="builder-list__item">
              <view class="builder-list__row">
                <text class="builder-list__title">{{ rule.name }}</text>
                <text class="president-badge president-badge--muted">{{ rule.rule_type }}</text>
              </view>
              <text v-if="rule.description" class="builder-list__meta">{{ rule.description }}</text>
            </view>
          </view>

          <view class="builder-divider" />

          <view class="president-form-section">
            <text class="president-form-section__label">Rule type</text>
            <scroll-view scroll-x class="president-scroll-row">
              <view class="president-scroll-row__content">
                <view
                  v-for="type in ruleTypes"
                  :key="type"
                  :class="['president-select-chip', ruleForm.rule_type === type && 'president-select-chip--active']"
                  @click="ruleForm.rule_type = type"
                >
                  <text>{{ type }}</text>
                </view>
              </view>
            </scroll-view>
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Rule name</text>
            <app-input :modelValue="ruleForm.name" @update:modelValue="ruleForm.name = $event" placeholder="Rule name" />
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Description</text>
            <app-input :modelValue="ruleForm.description" @update:modelValue="ruleForm.description = $event" placeholder="Rule description" />
          </view>

          <app-button variant="secondary" size="md" :block="true" :disabled="!canAddRule" :loading="isLoading" @click="handleAddRule">
            <up-icon name="plus" size="16" color="currentColor" />
            Add rule
          </app-button>

          <view class="builder-step-actions">
            <app-button variant="secondary" size="md" :disabled="isLoading" @click="goBack">
              <up-icon name="arrow-left" size="16" color="currentColor" />
              Back
            </app-button>
            <app-button variant="primary" size="md" :disabled="!canAdvance" :loading="isLoading" @click="handlePrimaryAction">
              <up-icon name="arrow-right" size="16" color="currentColor" />
              {{ primaryActionLabel }}
            </app-button>
          </view>
        </view>

        <view v-else class="president-panel">
          <view class="builder-section-head">
            <text class="president-panel__title">Review</text>
            <text class="president-badge president-badge--solid">{{ detail?.status ?? 'DRAFT' }}</text>
          </view>

          <view class="builder-summary-grid">
            <view class="president-kv-tile">
              <text class="ds-kv__label">Title</text>
              <text class="ds-kv__value">{{ detail?.title || form.title || 'Untitled' }}</text>
            </view>
            <view class="president-kv-tile">
              <text class="ds-kv__label">Type</text>
              <text class="ds-kv__value">{{ detail?.type || form.type }}</text>
            </view>
            <view class="president-kv-tile">
              <text class="ds-kv__label">Sessions</text>
              <text class="ds-kv__value">{{ detail?.sessions.length ?? 0 }}</text>
            </view>
            <view class="president-kv-tile">
              <text class="ds-kv__label">Stamp rules</text>
              <text class="ds-kv__value">{{ detail?.stamp_rules.length ?? 0 }}</text>
            </view>
            <view class="president-kv-tile">
              <text class="ds-kv__label">Capacity</text>
              <text class="ds-kv__value">{{ detail?.max_participants ?? form.max_participants ?? 'Unlimited' }}</text>
            </view>
            <view class="president-kv-tile">
              <text class="ds-kv__label">Waitlist</text>
              <text class="ds-kv__value">
                {{ (detail?.has_waitlist ?? form.has_waitlist) ? (detail?.waitlist_max ?? form.waitlist_max ?? 'Unlimited') : 'Off' }}
              </text>
            </view>
            <view class="president-kv-tile">
              <text class="ds-kv__label">Priority depts</text>
              <text class="ds-kv__value">{{ detail?.priority_departments?.length ?? form.priority_departments?.length ?? 0 }}</text>
            </view>
          </view>

          <view class="builder-review-block">
            <text class="president-form-section__label">Registration</text>
            <view class="builder-chip-row">
              <text class="builder-chip-row__item">
                Capacity {{ detail?.max_participants ?? form.max_participants ?? 'Unlimited' }}
              </text>
              <text class="builder-chip-row__item">
                Waitlist {{
                  (detail?.has_waitlist ?? form.has_waitlist)
                    ? (detail?.waitlist_max ?? form.waitlist_max ?? 'Unlimited')
                    : 'Off'
                }}
              </text>
              <text class="builder-chip-row__item">
                Priority {{ detail?.priority_departments?.length ?? form.priority_departments?.length ?? 0 }}
              </text>
            </view>
            <view v-if="(detail?.priority_departments?.length ?? form.priority_departments?.length ?? 0)" class="builder-chip-row">
              <text
                v-for="department in (detail?.priority_departments?.length ? detail.priority_departments : form.priority_departments)"
                :key="department"
                class="builder-chip-row__item"
              >
                {{ department }}
              </text>
            </view>
          </view>

          <view class="builder-review-block">
            <text class="president-form-section__label">Sessions</text>
            <empty-state v-if="!detail?.sessions.length" title="No sessions" />
            <view v-else class="builder-list">
              <view v-for="session in detail.sessions" :key="session.id" class="builder-list__item">
                <text class="builder-list__title">Session {{ session.session_number }}</text>
                <text class="builder-list__meta">{{ formatDate(session.session_date) }} · {{ formatDateTime(session.start_time) }}</text>
              </view>
            </view>
          </view>

          <view class="builder-review-block">
            <text class="president-form-section__label">Stamp rules</text>
            <empty-state v-if="!detail?.stamp_rules.length" title="No rules" />
            <view v-else class="builder-list">
              <view v-for="rule in detail.stamp_rules" :key="rule.id" class="builder-list__item">
                <text class="builder-list__title">{{ rule.name }}</text>
                <text class="builder-list__meta">{{ rule.rule_type }}</text>
              </view>
            </view>
          </view>

          <view class="builder-step-actions">
            <app-button variant="secondary" size="md" :disabled="isLoading" @click="goBack">
              <up-icon name="arrow-left" size="16" color="currentColor" />
              Back
            </app-button>
            <app-button variant="primary" size="md" :disabled="!canAdvance" :loading="isLoading" @click="handlePrimaryAction">
              <up-icon name="arrow-right" size="16" color="currentColor" />
              {{ primaryActionLabel }}
            </app-button>
          </view>
        </view>
      </app-card>
    </view>
  </role-shell>
</template>

<style scoped>
.builder-page {
  width: 100%;
}

.builder-page :deep(.role-shell__hero),
.builder-page :deep(.role-shell__content) {
  width: 100%;
  max-width: 1520px;
  margin-left: auto;
  margin-right: auto;
  min-width: 0;
  box-sizing: border-box;
}

.builder-page :deep(.role-shell__content) {
  display: block;
}

.builder-page__content {
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 24rpx;
  padding-top: 18rpx;
  min-width: 0;
  box-sizing: border-box;
}

.builder-page__content > * {
  width: 100%;
  min-width: 0;
}

.builder-page__content :deep(.app-card__border-wrap),
.builder-page__content :deep(.app-card) {
  width: 100%;
  max-width: none;
  min-width: 0;
}

.builder-stepper-shell {
  padding: 8rpx 8rpx 4rpx;
}

.builder-feedback-overlay {
  position: fixed;
  top: 110px;
  left: 24rpx;
  right: 24rpx;
  z-index: 30;
  pointer-events: auto;
}

.builder-feedback {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
  padding: 24rpx 26rpx;
  border-radius: var(--ds-radius-xl);
  background: rgba(255, 255, 255, 0.94);
  border: 2rpx solid rgba(15, 23, 42, 0.08);
  box-shadow: 0 18rpx 42rpx rgba(15, 23, 42, 0.1);
  backdrop-filter: blur(14px);
  transition: transform 0.22s ease-out, opacity 0.22s ease-out;
}

.builder-feedback--success {
  border-color: rgba(34, 197, 94, 0.18);
}

.builder-feedback--danger {
  border-color: rgba(220, 38, 38, 0.2);
}

.builder-feedback__dot {
  width: 18rpx;
  height: 18rpx;
  border-radius: 999rpx;
  margin-top: 10rpx;
  flex-shrink: 0;
}

.builder-feedback__dot--success {
  background: linear-gradient(135deg, #22c55e, #16a34a);
  box-shadow: 0 0 0 8rpx rgba(34, 197, 94, 0.14);
}

.builder-feedback__dot--danger {
  background: linear-gradient(135deg, #ef4444, #dc2626);
  box-shadow: 0 0 0 8rpx rgba(220, 38, 38, 0.12);
}

.builder-feedback__copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  min-width: 0;
}

.builder-feedback__title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.builder-feedback__message {
  font-size: 25rpx;
  line-height: 1.45;
  color: var(--ds-muted-foreground);
}

.builder-stepper-scroll {
  white-space: nowrap;
}

.builder-stepper {
  display: inline-flex;
  min-width: 100%;
  width: 100%;
}

.builder-stepper__step {
  position: relative;
  flex: 1 0 220rpx;
  min-width: 220rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16rpx;
  padding: 10rpx 16rpx 0;
  box-sizing: border-box;
}

.builder-stepper__step--locked {
  opacity: 0.55;
}

.builder-stepper__line {
  position: absolute;
  top: 29rpx;
  height: 2rpx;
  background: rgba(15, 23, 42, 0.12);
}

.builder-stepper__line--left {
  left: 0;
  right: calc(50% + 24rpx);
}

.builder-stepper__line--right {
  left: calc(50% + 24rpx);
  right: 0;
}

.builder-stepper__line--active {
  background: linear-gradient(90deg, var(--ds-accent), var(--ds-accent-secondary));
}

.builder-stepper__marker {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 52rpx;
  height: 52rpx;
  border-radius: 999rpx;
  background: rgba(255, 255, 255, 0.92);
  color: var(--ds-muted-foreground);
  font-size: 22rpx;
  font-weight: 600;
  flex-shrink: 0;
  border: 2rpx solid rgba(15, 23, 42, 0.12);
  position: relative;
  z-index: 1;
  box-shadow: 0 6rpx 18rpx rgba(15, 23, 42, 0.06);
}

.builder-stepper__step--current .builder-stepper__marker,
.builder-stepper__step--complete .builder-stepper__marker {
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
  color: var(--ds-accent-foreground);
  border-color: transparent;
  box-shadow: var(--ds-shadow-accent);
}

.builder-stepper__label {
  font-size: 23rpx;
  line-height: 1.3;
  font-weight: 500;
  color: var(--ds-muted-foreground);
  text-align: center;
}

.builder-stepper__step--current .builder-stepper__label,
.builder-stepper__step--complete .builder-stepper__label {
  color: var(--ds-foreground);
}

.builder-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.builder-section-head--stack {
  align-items: baseline;
}

.builder-select-chip--disabled {
  opacity: 0.6;
}

.builder-meta-panel {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  padding: 22rpx;
  border-radius: var(--ds-radius-lg);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.92), rgba(246, 248, 252, 0.92));
  border: 2rpx solid rgba(15, 23, 42, 0.06);
}

.builder-meta-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.builder-meta-panel__note {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
}

.builder-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.builder-toggle-row__copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.builder-toggle-row__title {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.builder-toggle-row__meta {
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
}

.builder-binary {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  padding: 8rpx;
  border-radius: var(--ds-radius-pill);
  background: rgba(15, 23, 42, 0.04);
}

.builder-binary__chip {
  min-width: 86rpx;
  padding: 16rpx 20rpx;
  border-radius: var(--ds-radius-pill);
  text-align: center;
  font-size: 22rpx;
  font-weight: 700;
  color: var(--ds-muted-foreground);
}

.builder-binary__chip--active {
  background: #ffffff;
  color: var(--ds-foreground);
  box-shadow: 0 8rpx 18rpx rgba(15, 23, 42, 0.08);
}

.builder-binary__chip--disabled {
  opacity: 0.55;
}

.builder-form-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16rpx;
}

.builder-chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.builder-chip-row__item {
  display: inline-flex;
  align-items: center;
  min-height: 52rpx;
  padding: 0 18rpx;
  border-radius: var(--ds-radius-pill);
  background: rgba(220, 38, 38, 0.06);
  color: var(--ds-accent);
  font-size: 22rpx;
  font-weight: 600;
}

.builder-divider {
  height: 2rpx;
  background: var(--ds-border);
}

.builder-picker-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  min-height: 104rpx;
  padding: 0 28rpx;
  border-radius: var(--ds-radius-md);
  border: 2rpx solid var(--ds-border);
  background: var(--ds-card);
  color: var(--ds-muted-foreground);
  box-sizing: border-box;
}

.builder-picker-field--filled {
  color: var(--ds-foreground);
}

.builder-picker-field__content {
  display: flex;
  align-items: center;
  gap: 16rpx;
  min-width: 0;
  flex: 1;
}

.builder-picker-field__text {
  font-size: 28rpx;
  line-height: 1.3;
}

.builder-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.builder-list__item {
  padding: 20rpx;
  border-radius: var(--ds-radius-md);
  background: rgba(220, 38, 38, 0.04);
  border: 2rpx solid rgba(220, 38, 38, 0.08);
}

.builder-list__row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14rpx;
}

.builder-list__title {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.builder-list__meta {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  line-height: 1.55;
  color: var(--ds-muted-foreground);
}

.builder-summary-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16rpx;
}

.builder-review-block {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.builder-step-actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 12rpx;
  margin-top: 8rpx;
}

@media (min-width: 720px) {
  .builder-feedback-overlay {
    left: 50%;
    right: auto;
    width: min(860px, calc(100vw - 64rpx));
    transform: translateX(-50%);
  }

  .builder-summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .builder-form-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 719px) {
  .builder-toggle-row {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
