<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import {
  addActivitySession,
  createActivity,
  createRegistrationTrack,
  deleteActivitySession,
  getActivityDetail,
  listRegistrationTracks,
  publishActivity,
  updateActivitySession,
  updateRegistrationTrack,
} from '@/app/data/api/activities.api';
import type {
  ActivityCreateRequest,
  ActivityDetail,
  ActivitySession,
  ActivityType,
  QuestionnaireQuestion,
  RegistrationTrack,
  RegistrationTrackCreateRequest,
  TrackQuestionnaireSchema,
} from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDate, formatDateTime } from '@/app/core/utils/formatters';

type WizardStepId = 'basics' | 'registration' | 'sessions' | 'review';
type TrackEditorId = number | 'new' | null;

interface TrackEditorDraft {
  id: number | null;
  name: string;
  description: string;
  displayOrder: string;
  isActive: boolean;
  requiresApproval: boolean;
  maxParticipants: string;
  hasWaitlist: boolean;
  waitlistMax: string;
  teamModeEnabled: boolean;
  teamSizeMin: string;
  teamSizeMax: string;
  questionnaireSchema: TrackQuestionnaireSchema;
  teamQuestionsSchema: TrackQuestionnaireSchema;
  memberQuestionsSchema: TrackQuestionnaireSchema;
}

const WIZARD_STEPS: Array<{ id: WizardStepId; label: string }> = [
  { id: 'basics', label: 'Basics' },
  { id: 'registration', label: 'Registration' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'review', label: 'Review' },
];

const activityTypes: ActivityType[] = ['GENERAL', 'WORKSHOP', 'COMPETITION', 'SEMINAR', 'VOLUNTEER'];
const basePriorityDepartmentOptions: Array<{ label: string; value: string }> = [
  { label: 'Computer Science & Technology', value: 'CST' },
  { label: 'International Economics and Trade', value: 'IET' },
  { label: 'Artificial Intelligence', value: 'AI' },
  { label: 'Electronic Information Engineering', value: 'EIE' },
  { label: 'Others', value: 'OTHERS' },
];

function emptySchema(): TrackQuestionnaireSchema {
  return {
    title: null,
    description: null,
    questions: [],
  };
}

function cloneSchema(schema?: TrackQuestionnaireSchema | null): TrackQuestionnaireSchema {
  return {
    title: schema?.title ?? null,
    description: schema?.description ?? null,
    questions: (schema?.questions ?? []).map((question) => ({
      ...question,
      options: question.options ? [...question.options] : null,
    })),
  };
}

function emptyTrackDraft(): TrackEditorDraft {
  return {
    id: null,
    name: '',
    description: '',
    displayOrder: '',
    isActive: true,
    requiresApproval: false,
    maxParticipants: '',
    hasWaitlist: false,
    waitlistMax: '',
    teamModeEnabled: false,
    teamSizeMin: '',
    teamSizeMax: '',
    questionnaireSchema: emptySchema(),
    teamQuestionsSchema: emptySchema(),
    memberQuestionsSchema: emptySchema(),
  };
}

function buildTrackDraft(track?: RegistrationTrack | null): TrackEditorDraft {
  if (!track) {
    return emptyTrackDraft();
  }

  return {
    id: track.id,
    name: track.name,
    description: track.description ?? '',
    displayOrder: String(track.display_order),
    isActive: track.is_active,
    requiresApproval: track.requires_approval,
    maxParticipants: track.max_participants == null ? '' : String(track.max_participants),
    hasWaitlist: track.has_waitlist,
    waitlistMax: track.waitlist_max == null ? '' : String(track.waitlist_max),
    teamModeEnabled: track.team_mode_enabled,
    teamSizeMin: track.team_size_min == null ? '' : String(track.team_size_min),
    teamSizeMax: track.team_size_max == null ? '' : String(track.team_size_max),
    questionnaireSchema: cloneSchema(track.questionnaire_schema),
    teamQuestionsSchema: cloneSchema(track.team_questions_schema),
    memberQuestionsSchema: cloneSchema(track.member_questions_schema),
  };
}

const orgId = ref<number | null>(null);
const activityId = ref<number | null>(null);
const detail = ref<ActivityDetail | null>(null);
const tracks = ref<RegistrationTrack[]>([]);
const trackEditorId = ref<TrackEditorId>(null);
const trackDraft = ref<TrackEditorDraft>(emptyTrackDraft());
const isLoading = ref(false);
const message = ref('');
const errorMessage = ref('');
const currentStep = ref<WizardStepId>('basics');
const completedSteps = ref<WizardStepId[]>([]);
const feedbackOffsetX = ref(0);
const feedbackTouchStartX = ref(0);
const feedbackTouchStartY = ref(0);
const feedbackSwipeActive = ref(false);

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

const sessionForm = ref({
  editingSessionId: null as number | null,
  session_date: '',
  start_time: '',
  end_time: '',
  location: '',
});

const hasDraft = computed(() => Boolean(activityId.value));
const isDraftLocked = computed(() => hasDraft.value);
const currentStepIndex = computed(() => WIZARD_STEPS.findIndex((step) => step.id === currentStep.value));
const sortedTracks = computed(() =>
  [...tracks.value].sort((left, right) => left.display_order - right.display_order),
);
const selectedTrackSummary = computed(() =>
  typeof trackEditorId.value === 'number'
    ? sortedTracks.value.find((track) => track.id === trackEditorId.value) ?? null
    : null,
);
const priorityDepartmentOptions = computed(() => {
  const options = [...basePriorityDepartmentOptions];
  const seen = new Set(options.map((option) => option.value));

  for (const value of form.value.priority_departments ?? []) {
    if (!seen.has(value)) {
      options.push({ label: value, value });
      seen.add(value);
    }
  }

  return options;
});
const sessionSubmitLabel = computed(() => sessionForm.value.editingSessionId ? 'Save session' : 'Add session');
const canSubmitSession = computed(() =>
  Boolean(
    activityId.value
    && sessionForm.value.session_date
    && sessionForm.value.start_time
    && sessionForm.value.end_time,
  ) && !isLoading.value,
);
const canSaveTrack = computed(() =>
  Boolean(
    activityId.value
    && trackDraft.value.name.trim().length >= 2
    && !isLoading.value,
  ),
);
const canPublish = computed(() => Boolean(activityId.value && detail.value?.sessions.length) && !isLoading.value);
const canAdvance = computed(() => {
  if (isLoading.value) {
    return false;
  }

  if (currentStep.value === 'basics') {
    return Boolean(orgId.value && form.value.title.trim());
  }

  if (currentStep.value === 'registration') {
    return true;
  }

  if (currentStep.value === 'sessions') {
    return Boolean(detail.value?.sessions.length);
  }

  return canPublish.value;
});
const primaryActionLabel = computed(() => {
  if (currentStep.value === 'basics') {
    return 'Next';
  }

  if (currentStep.value === 'sessions') {
    return 'Review';
  }

  if (currentStep.value === 'review') {
    return 'Publish';
  }

  return 'Next';
});
const trackModeLabel = computed(() =>
  trackDraft.value.teamModeEnabled ? 'Team registration' : 'Individual registration',
);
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

function setMessage(value: string) {
  errorMessage.value = '';
  message.value = value;
}

function setError(value: string) {
  message.value = '';
  errorMessage.value = value;
}

function toNullablePositiveInteger(value: string, min = 1): number | null {
  const trimmed = value.trim();
  if (!trimmed.length) return null;

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < min) {
    return null;
  }

  return Math.floor(parsed);
}

function trimOrNull(value: string) {
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

function toLocalTimeInput(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value.slice(11, 16);
  }

  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

function buildSessionDateTime(date: string, time: string): string {
  const next = new Date(`${date}T${time}:00`);
  if (Number.isNaN(next.getTime())) {
    return `${date}T${time}:00`;
  }

  return next.toISOString();
}

function resetSessionForm() {
  sessionForm.value = {
    editingSessionId: null,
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

function setMaxParticipants(value: string) {
  form.value.max_participants = toNullablePositiveInteger(value);
}

function setWaitlistMax(value: string) {
  form.value.waitlist_max = toNullablePositiveInteger(value);
}

function setHasWaitlist(enabled: boolean) {
  form.value.has_waitlist = enabled;
  if (!enabled) {
    form.value.waitlist_max = null;
  }
}

function togglePriorityDepartment(value: string) {
  const current = new Set(form.value.priority_departments ?? []);

  if (current.has(value)) {
    current.delete(value);
  } else {
    current.add(value);
  }

  form.value.priority_departments = priorityDepartmentOptions.value
    .filter((option) => current.has(option.value))
    .map((option) => option.value);
}

function isPriorityDepartmentSelected(value: string) {
  return (form.value.priority_departments ?? []).includes(value);
}

function priorityDepartmentLabel(value: string) {
  return priorityDepartmentOptions.value.find((option) => option.value === value)?.label ?? value;
}

function syncFormFromDetail(source: ActivityDetail) {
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
}

function syncCompletedSteps() {
  if (activityId.value) {
    markStepComplete('basics');
    markStepComplete('registration');
  }

  if (detail.value?.sessions.length) {
    markStepComplete('sessions');
  }
}

function selectTrackEditor(target: TrackEditorId, nextDraft?: TrackEditorDraft) {
  trackEditorId.value = target;
  trackDraft.value = nextDraft ?? emptyTrackDraft();
}

function startNewTrack() {
  const next = emptyTrackDraft();
  next.displayOrder = String(sortedTracks.value.length + 1);
  selectTrackEditor('new', next);
}

function startEditingTrack(track: RegistrationTrack) {
  selectTrackEditor(track.id, buildTrackDraft(track));
}

function normalizeQuestion(question: QuestionnaireQuestion, index: number): QuestionnaireQuestion {
  const type = question.type;
  const supportsLength = type === 'text' || type === 'long_text';
  const supportsValue = type === 'number';
  const supportsOptions = type === 'single_choice' || type === 'multi_choice';

  return {
    id: question.id.trim() || `question_${index + 1}`,
    label: question.label.trim(),
    type,
    required: Boolean(question.required),
    help_text: trimOrNull(question.help_text ?? ''),
    options: supportsOptions
      ? (question.options ?? []).map((option) => option.trim()).filter(Boolean)
      : null,
    min_length: supportsLength && typeof question.min_length === 'number' ? question.min_length : null,
    max_length: supportsLength && typeof question.max_length === 'number' ? question.max_length : null,
    min_value: supportsValue && typeof question.min_value === 'number' ? question.min_value : null,
    max_value: supportsValue && typeof question.max_value === 'number' ? question.max_value : null,
  };
}

function normalizeSchema(schema: TrackQuestionnaireSchema): TrackQuestionnaireSchema {
  return {
    title: trimOrNull(schema.title ?? ''),
    description: trimOrNull(schema.description ?? ''),
    questions: schema.questions.map(normalizeQuestion),
  };
}

function validateSchema(schema: TrackQuestionnaireSchema, label: string): string {
  const normalized = normalizeSchema(schema);
  const seen = new Set<string>();

  for (let index = 0; index < normalized.questions.length; index += 1) {
    const question = normalized.questions[index]!;
    const humanIndex = index + 1;

    if (!question.id.trim()) {
      return `${label}: question ${humanIndex} needs a stable ID.`;
    }

    if (seen.has(question.id)) {
      return `${label}: question IDs must be unique.`;
    }
    seen.add(question.id);

    if (!question.label.trim()) {
      return `${label}: question ${humanIndex} needs a label.`;
    }

    if (
      (question.type === 'single_choice' || question.type === 'multi_choice')
      && (!question.options || !question.options.length)
    ) {
      return `${label}: ${question.label} needs at least one option.`;
    }

    if (
      typeof question.min_length === 'number'
      && typeof question.max_length === 'number'
      && question.max_length < question.min_length
    ) {
      return `${label}: ${question.label} has an invalid text length range.`;
    }

    if (
      typeof question.min_value === 'number'
      && typeof question.max_value === 'number'
      && question.max_value < question.min_value
    ) {
      return `${label}: ${question.label} has an invalid numeric range.`;
    }
  }

  return '';
}

function buildTrackPayload(): RegistrationTrackCreateRequest {
  const requiresTeam = trackDraft.value.teamModeEnabled;

  return {
    name: trackDraft.value.name.trim(),
    description: trimOrNull(trackDraft.value.description),
    display_order: toNullablePositiveInteger(trackDraft.value.displayOrder) ?? (sortedTracks.value.length + 1),
    is_active: trackDraft.value.isActive,
    requires_approval: trackDraft.value.requiresApproval,
    max_participants: toNullablePositiveInteger(trackDraft.value.maxParticipants),
    has_waitlist: trackDraft.value.hasWaitlist,
    waitlist_max: trackDraft.value.hasWaitlist ? toNullablePositiveInteger(trackDraft.value.waitlistMax) : null,
    questionnaire_schema: requiresTeam ? emptySchema() : normalizeSchema(trackDraft.value.questionnaireSchema),
    team_mode_enabled: requiresTeam,
    team_size_min: requiresTeam ? toNullablePositiveInteger(trackDraft.value.teamSizeMin, 2) : null,
    team_size_max: requiresTeam ? toNullablePositiveInteger(trackDraft.value.teamSizeMax, 2) : null,
    team_questions_schema: requiresTeam ? normalizeSchema(trackDraft.value.teamQuestionsSchema) : emptySchema(),
    member_questions_schema: requiresTeam ? normalizeSchema(trackDraft.value.memberQuestionsSchema) : emptySchema(),
  };
}

function questionCount(schema: TrackQuestionnaireSchema | null | undefined) {
  return schema?.questions.length ?? 0;
}

function trackMetaPills(track: RegistrationTrack) {
  const pills = [
    track.team_mode_enabled ? 'Team' : 'Individual',
    track.requires_approval ? 'Approval' : 'Instant',
  ];

  if (track.has_waitlist) {
    pills.push(`Waitlist ${track.waitlist_max ?? 'Unlimited'}`);
  }

  if (track.max_participants != null) {
    pills.push(`Cap ${track.max_participants}`);
  }

  return pills;
}

function updateTrackSchema(
  field: 'questionnaireSchema' | 'teamQuestionsSchema' | 'memberQuestionsSchema',
  value: TrackQuestionnaireSchema,
) {
  trackDraft.value = {
    ...trackDraft.value,
    [field]: cloneSchema(value),
  };
}

function setTrackWaitlist(enabled: boolean) {
  trackDraft.value.hasWaitlist = enabled;
  if (!enabled) {
    trackDraft.value.waitlistMax = '';
  }
}

function setTrackTeamMode(enabled: boolean) {
  trackDraft.value.teamModeEnabled = enabled;
  if (!enabled) {
    trackDraft.value.teamSizeMin = '';
    trackDraft.value.teamSizeMax = '';
    trackDraft.value.teamQuestionsSchema = emptySchema();
    trackDraft.value.memberQuestionsSchema = emptySchema();
  }
}

async function confirmAction(title: string, content: string): Promise<boolean> {
  return new Promise((resolve) => {
    uni.showModal({
      title,
      content,
      confirmColor: '#DC2626',
      success: (result) => resolve(Boolean(result.confirm)),
      fail: () => resolve(false),
    });
  });
}

function syncTrackEditorAfterRefresh() {
  if (trackEditorId.value === 'new') {
    return;
  }

  if (typeof trackEditorId.value === 'number') {
    const nextTrack = sortedTracks.value.find((track) => track.id === trackEditorId.value) ?? null;
    if (!nextTrack) {
      selectTrackEditor(null);
      return;
    }

    trackDraft.value = buildTrackDraft(nextTrack);
  }
}

async function refreshDetail() {
  if (!activityId.value) {
    return;
  }

  const [fetchedDetail, fetchedTracks] = await Promise.all([
    getActivityDetail(activityId.value),
    listRegistrationTracks(activityId.value, true),
  ]);

  detail.value = fetchedDetail;
  tracks.value = fetchedTracks;
  syncFormFromDetail(fetchedDetail);
  syncCompletedSteps();
  syncTrackEditorAfterRefresh();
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
    setError(error instanceof Error ? error.message : 'Unable to load the draft.');
  } finally {
    isLoading.value = false;
  }
}

function buildActivityPayload(): ActivityCreateRequest {
  return {
    ...form.value,
    org_id: orgId.value ?? 0,
    title: form.value.title.trim(),
    description: trimOrNull(form.value.description ?? ''),
    category: trimOrNull(form.value.category ?? ''),
    max_participants: form.value.max_participants ?? null,
    waitlist_max: form.value.has_waitlist ? (form.value.waitlist_max ?? null) : null,
    priority_departments: form.value.priority_departments ?? [],
  };
}

async function createDraftStep(): Promise<boolean> {
  if (activityId.value) {
    markStepComplete('basics');
    markStepComplete('registration');
    return true;
  }

  if (!orgId.value || !form.value.title.trim()) {
    setError('Organization and title are required.');
    return false;
  }

  if (form.value.max_participants != null && form.value.max_participants <= 0) {
    setError('Max participants must be greater than zero.');
    return false;
  }

  if (form.value.has_waitlist && form.value.waitlist_max != null && form.value.waitlist_max <= 0) {
    setError('Waitlist size must be greater than zero.');
    return false;
  }

  isLoading.value = true;
  clearFeedback();

  try {
    const created = await createActivity(buildActivityPayload());
    activityId.value = created.id;
    await refreshDetail();
    markStepComplete('basics');
    markStepComplete('registration');
    setMessage('Draft created.');
    return true;
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Unable to create the draft.');
    return false;
  } finally {
    isLoading.value = false;
  }
}

function beginEditSession(session: ActivitySession) {
  sessionForm.value = {
    editingSessionId: session.id,
    session_date: session.session_date,
    start_time: toLocalTimeInput(session.start_time),
    end_time: toLocalTimeInput(session.end_time),
    location: session.location ?? '',
  };
}

async function handleSaveSession() {
  if (!activityId.value) {
    setError('Create the draft first.');
    return;
  }

  if (!sessionForm.value.session_date || !sessionForm.value.start_time || !sessionForm.value.end_time) {
    setError('Date, start time, and end time are required.');
    return;
  }

  const startDateTime = buildSessionDateTime(sessionForm.value.session_date, sessionForm.value.start_time);
  const endDateTime = buildSessionDateTime(sessionForm.value.session_date, sessionForm.value.end_time);

  if (Date.parse(startDateTime) >= Date.parse(endDateTime)) {
    setError('End time must be after start time.');
    return;
  }

  isLoading.value = true;
  clearFeedback();

  try {
    const payload = {
      session_date: sessionForm.value.session_date,
      start_time: startDateTime,
      end_time: endDateTime,
      location: trimOrNull(sessionForm.value.location),
    };

    if (sessionForm.value.editingSessionId) {
      await updateActivitySession(activityId.value, sessionForm.value.editingSessionId, payload);
      setMessage('Session updated.');
    } else {
      await addActivitySession(activityId.value, payload);
      setMessage('Session added.');
    }

    await refreshDetail();
    resetSessionForm();
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Unable to save the session.');
  } finally {
    isLoading.value = false;
  }
}

async function handleDeleteSession(session: ActivitySession) {
  if (!activityId.value) return;

  const confirmed = await confirmAction(
    'Delete session',
    `Remove Session ${session.session_number}? This cannot be undone.`,
  );

  if (!confirmed) {
    return;
  }

  isLoading.value = true;
  clearFeedback();

  try {
    await deleteActivitySession(activityId.value, session.id);
    await refreshDetail();
    if (sessionForm.value.editingSessionId === session.id) {
      resetSessionForm();
    }
    setMessage('Session deleted.');
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Unable to delete the session.');
  } finally {
    isLoading.value = false;
  }
}

async function handleSaveTrack() {
  if (!activityId.value) {
    setError('Create the draft before configuring tracks.');
    return;
  }

  const payload = buildTrackPayload();

  if (!payload.name.trim()) {
    setError('Track name is required.');
    return;
  }

  if (payload.has_waitlist && trackDraft.value.waitlistMax.trim().length && payload.waitlist_max == null) {
    setError('Waitlist size must be greater than zero.');
    return;
  }

  if (payload.team_mode_enabled) {
    if (trackDraft.value.teamSizeMin.trim().length && payload.team_size_min == null) {
      setError('Minimum team size must be at least 2.');
      return;
    }

    if (trackDraft.value.teamSizeMax.trim().length && payload.team_size_max == null) {
      setError('Maximum team size must be at least 2.');
      return;
    }

    if (
      payload.team_size_min != null
      && payload.team_size_max != null
      && payload.team_size_max < payload.team_size_min
    ) {
      setError('Maximum team size must be greater than or equal to minimum team size.');
      return;
    }

    const teamSchemaIssue = validateSchema(payload.team_questions_schema ?? emptySchema(), 'Team questionnaire');
    if (teamSchemaIssue) {
      setError(teamSchemaIssue);
      return;
    }

    const memberSchemaIssue = validateSchema(payload.member_questions_schema ?? emptySchema(), 'Member questionnaire');
    if (memberSchemaIssue) {
      setError(memberSchemaIssue);
      return;
    }
  } else {
    const registrationSchemaIssue = validateSchema(payload.questionnaire_schema ?? emptySchema(), 'Registration questionnaire');
    if (registrationSchemaIssue) {
      setError(registrationSchemaIssue);
      return;
    }
  }

  isLoading.value = true;
  clearFeedback();

  try {
    if (trackDraft.value.id) {
      const updated = await updateRegistrationTrack(activityId.value, trackDraft.value.id, payload);
      selectTrackEditor(updated.id, buildTrackDraft(updated));
      setMessage('Track updated.');
    } else {
      const created = await createRegistrationTrack(activityId.value, payload);
      selectTrackEditor(created.id, buildTrackDraft(created));
      setMessage('Track created.');
    }

    await refreshDetail();
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Unable to save the track.');
  } finally {
    isLoading.value = false;
  }
}

async function toggleTrackStatus(track: RegistrationTrack) {
  if (!activityId.value) return;

  isLoading.value = true;
  clearFeedback();

  try {
    const updated = await updateRegistrationTrack(activityId.value, track.id, {
      is_active: !track.is_active,
    });
    if (trackEditorId.value === track.id) {
      selectTrackEditor(updated.id, buildTrackDraft(updated));
    }
    await refreshDetail();
    setMessage(updated.is_active ? 'Track activated.' : 'Track archived.');
  } catch (error) {
    setError(error instanceof Error ? error.message : 'Unable to update the track state.');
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
    setError(error instanceof Error ? error.message : 'Unable to publish the activity.');
  } finally {
    isLoading.value = false;
  }
}

function buildActivityListUrl(tab: 'all' | 'drafts' = 'drafts') {
  const targetOrgId = detail.value?.org_id ?? orgId.value;
  return targetOrgId
    ? `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST)}?orgId=${targetOrgId}&tab=${tab}`
    : toPageUrl(APP_ROUTES.PRESIDENT_HOME);
}

async function saveDraftAndExit() {
  if (currentStep.value === 'registration' && !activityId.value) {
    const ok = await createDraftStep();
    if (!ok) {
      return;
    }
  }

  if (!activityId.value) {
    setError('Complete the registration step before saving a draft.');
    return;
  }

  uni.redirectTo({ url: buildActivityListUrl('drafts') });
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
    clearFeedback();
    markStepComplete('basics');
    currentStep.value = 'registration';
    return;
  }

  if (currentStep.value === 'registration') {
    const ok = await createDraftStep();
    if (ok) {
      currentStep.value = 'sessions';
    }
    return;
  }

  if (currentStep.value === 'sessions') {
    if (!detail.value?.sessions.length) {
      setError('Add at least one session.');
      return;
    }

    clearFeedback();
    markStepComplete('sessions');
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
            <text v-if="isDraftLocked" class="president-badge president-badge--muted">Saved</text>
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Title</text>
            <app-input
              :modelValue="form.title"
              :disabled="isDraftLocked"
              @update:modelValue="form.title = $event"
              placeholder="Activity title"
            />
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Description</text>
            <app-input
              :modelValue="form.description || ''"
              :disabled="isDraftLocked"
              @update:modelValue="form.description = $event"
              placeholder="Description"
            />
          </view>

          <view class="president-form-section">
            <text class="president-form-section__label">Category</text>
            <app-input
              :modelValue="form.category || ''"
              :disabled="isDraftLocked"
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
                    isDraftLocked && 'builder-select-chip--disabled',
                  ]"
                  @click="!isDraftLocked ? (form.type = type) : undefined"
                >
                  <text>{{ type }}</text>
                </view>
              </view>
            </scroll-view>
          </view>

          <view class="builder-step-actions">
            <app-button variant="primary" size="md" :block="true" :disabled="!canAdvance" :loading="isLoading" @click="handlePrimaryAction">
              <up-icon name="arrow-right" size="16" color="currentColor" />
              {{ primaryActionLabel }}
            </app-button>
          </view>
        </view>

        <view v-else-if="currentStep === 'registration'" class="president-panel">
          <view class="builder-section-head">
            <text class="president-panel__title">Registration</text>
            <text v-if="isDraftLocked" class="president-badge president-badge--muted">Draft ready</text>
          </view>

          <view class="builder-meta-panel">
            <view class="builder-meta-panel__head">
              <text class="president-form-section__label">Base registration settings</text>
              <text class="builder-meta-panel__note">Saved when the draft is created</text>
            </view>

            <view class="builder-toggle-row">
              <view class="builder-toggle-row__copy">
                <text class="builder-toggle-row__title">Waitlist</text>
                <text class="builder-toggle-row__meta">{{ form.has_waitlist ? 'Enabled' : 'Disabled' }}</text>
              </view>
              <view class="builder-binary">
                <view
                  :class="['builder-binary__chip', !form.has_waitlist && 'builder-binary__chip--active', isDraftLocked && 'builder-binary__chip--disabled']"
                  @click="!isDraftLocked ? setHasWaitlist(false) : undefined"
                >
                  <text>No</text>
                </view>
                <view
                  :class="['builder-binary__chip', form.has_waitlist && 'builder-binary__chip--active', isDraftLocked && 'builder-binary__chip--disabled']"
                  @click="!isDraftLocked ? setHasWaitlist(true) : undefined"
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
                  :disabled="isDraftLocked"
                  @update:modelValue="setMaxParticipants($event)"
                  placeholder="Unlimited"
                />
              </view>

              <view v-if="form.has_waitlist" class="president-form-section">
                <text class="president-form-section__label">Waitlist size</text>
                <app-input
                  :modelValue="form.waitlist_max == null ? '' : String(form.waitlist_max)"
                  type="digit"
                  :disabled="isDraftLocked"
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
              <view class="builder-chip-row">
                <view
                  v-for="department in priorityDepartmentOptions"
                  :key="department.value"
                  :class="['builder-track-choice', isPriorityDepartmentSelected(department.value) && 'builder-track-choice--active', isDraftLocked && 'builder-track-choice--disabled']"
                  @click="!isDraftLocked ? togglePriorityDepartment(department.value) : undefined"
                >
                  <text>{{ department.label }}</text>
                </view>
              </view>
              <view v-if="form.priority_departments?.length" class="builder-chip-row">
                <text
                  v-for="department in form.priority_departments"
                  :key="department"
                  class="builder-chip-row__item"
                >
                  {{ priorityDepartmentLabel(department) }}
                </text>
              </view>
            </view>
          </view>

          <view class="builder-divider" />

          <view class="builder-subsection">
            <view class="builder-subsection__head">
              <view class="builder-subsection__copy">
                <text class="builder-subsection__title">Tracks</text>
                <text class="builder-subsection__hint">Each track can control approval, capacity, questionnaires, and team mode without crowding the student flow.</text>
              </view>

              <app-button variant="secondary" size="sm" :disabled="!activityId || isLoading" @click="startNewTrack">
                <up-icon name="plus" size="14" color="currentColor" />
                New track
              </app-button>
            </view>

            <empty-state
              v-if="!sortedTracks.length && trackEditorId !== 'new'"
              title="No tracks yet"
              message="Students can still use the default registration flow, or you can create focused tracks now."
            />

            <view v-else-if="sortedTracks.length" class="builder-track-list">
              <view
                v-for="track in sortedTracks"
                :key="track.id"
                :class="['builder-track-card', trackEditorId === track.id && 'builder-track-card--active', !track.is_active && 'builder-track-card--inactive']"
              >
                <view class="builder-track-card__head">
                  <view>
                    <text class="builder-track-card__title">{{ track.name }}</text>
                    <text class="builder-track-card__meta">
                      Order {{ track.display_order }} · {{ questionCount(track.questionnaire_schema) + questionCount(track.team_questions_schema) + questionCount(track.member_questions_schema) }} questions
                    </text>
                  </view>
                  <text :class="['president-badge', track.is_active ? 'president-badge--success' : 'president-badge--muted']">
                    {{ track.is_active ? 'Active' : 'Inactive' }}
                  </text>
                </view>

                <view class="builder-chip-row">
                  <text v-for="pill in trackMetaPills(track)" :key="pill" class="builder-chip-row__item">{{ pill }}</text>
                </view>

                <view class="builder-track-card__actions">
                  <app-button variant="secondary" size="sm" @click="startEditingTrack(track)">
                    Edit
                  </app-button>
                  <app-button variant="ghost" size="sm" :loading="isLoading" @click="toggleTrackStatus(track)">
                    {{ track.is_active ? 'Archive' : 'Activate' }}
                  </app-button>
                </view>
              </view>
            </view>

            <view v-if="trackEditorId" class="builder-editor-shell">
              <view class="builder-subsection__head">
                <view class="builder-subsection__copy">
                  <text class="builder-subsection__title">
                    {{ trackEditorId === 'new' ? 'New track' : selectedTrackSummary?.name || 'Track editor' }}
                  </text>
                  <text class="builder-subsection__hint">{{ trackModeLabel }}</text>
                </view>

                <app-button variant="ghost" size="sm" :disabled="isLoading" @click="selectTrackEditor(null)">
                  Close
                </app-button>
              </view>

              <view class="builder-form-grid">
                <view class="president-form-section">
                  <text class="president-form-section__label">Track name</text>
                  <app-input
                    :modelValue="trackDraft.name"
                    :disabled="isLoading"
                    @update:modelValue="trackDraft.name = $event"
                    placeholder="Open category, finalists, volunteers"
                  />
                </view>

                <view class="president-form-section">
                  <text class="president-form-section__label">Display order</text>
                  <app-input
                    :modelValue="trackDraft.displayOrder"
                    type="digit"
                    :disabled="isLoading"
                    @update:modelValue="trackDraft.displayOrder = $event"
                    placeholder="1"
                  />
                </view>
              </view>

              <view class="president-form-section">
                <text class="president-form-section__label">Description</text>
                <app-textarea
                  :modelValue="trackDraft.description"
                  :disabled="isLoading"
                  :maxlength="1000"
                  placeholder="Short explanation shown on the registration screen"
                  @update:modelValue="trackDraft.description = $event"
                />
              </view>

              <view class="builder-form-grid">
                <view class="builder-meta-panel">
                  <view class="builder-toggle-row">
                    <view class="builder-toggle-row__copy">
                      <text class="builder-toggle-row__title">Approval required</text>
                      <text class="builder-toggle-row__meta">{{ trackDraft.requiresApproval ? 'Organizer review before seat confirmation' : 'Seats confirm immediately when available' }}</text>
                    </view>
                    <view class="builder-binary">
                      <view
                        :class="['builder-binary__chip', !trackDraft.requiresApproval && 'builder-binary__chip--active']"
                        @click="trackDraft.requiresApproval = false"
                      >
                        <text>No</text>
                      </view>
                      <view
                        :class="['builder-binary__chip', trackDraft.requiresApproval && 'builder-binary__chip--active']"
                        @click="trackDraft.requiresApproval = true"
                      >
                        <text>Yes</text>
                      </view>
                    </view>
                  </view>
                </view>

                <view class="builder-meta-panel">
                  <view class="builder-toggle-row">
                    <view class="builder-toggle-row__copy">
                      <text class="builder-toggle-row__title">Track status</text>
                      <text class="builder-toggle-row__meta">{{ trackDraft.isActive ? 'Visible to students' : 'Hidden from new registrations' }}</text>
                    </view>
                    <view class="builder-binary">
                      <view
                        :class="['builder-binary__chip', trackDraft.isActive && 'builder-binary__chip--active']"
                        @click="trackDraft.isActive = true"
                      >
                        <text>Active</text>
                      </view>
                      <view
                        :class="['builder-binary__chip', !trackDraft.isActive && 'builder-binary__chip--active']"
                        @click="trackDraft.isActive = false"
                      >
                        <text>Hidden</text>
                      </view>
                    </view>
                  </view>
                </view>
              </view>

              <view class="builder-form-grid">
                <view class="president-form-section">
                  <text class="president-form-section__label">Track capacity</text>
                  <app-input
                    :modelValue="trackDraft.maxParticipants"
                    type="digit"
                    :disabled="isLoading"
                    @update:modelValue="trackDraft.maxParticipants = $event"
                    placeholder="Unlimited"
                  />
                </view>

                <view class="builder-meta-panel">
                  <view class="builder-toggle-row">
                    <view class="builder-toggle-row__copy">
                      <text class="builder-toggle-row__title">Track waitlist</text>
                      <text class="builder-toggle-row__meta">{{ trackDraft.hasWaitlist ? 'Fallback queue enabled' : 'No waitlist for this track' }}</text>
                    </view>
                    <view class="builder-binary">
                      <view
                        :class="['builder-binary__chip', !trackDraft.hasWaitlist && 'builder-binary__chip--active']"
                        @click="setTrackWaitlist(false)"
                      >
                        <text>No</text>
                      </view>
                      <view
                        :class="['builder-binary__chip', trackDraft.hasWaitlist && 'builder-binary__chip--active']"
                        @click="setTrackWaitlist(true)"
                      >
                        <text>Yes</text>
                      </view>
                    </view>
                  </view>
                </view>
              </view>

              <view v-if="trackDraft.hasWaitlist" class="president-form-section">
                <text class="president-form-section__label">Waitlist size</text>
                <app-input
                  :modelValue="trackDraft.waitlistMax"
                  type="digit"
                  :disabled="isLoading"
                  @update:modelValue="trackDraft.waitlistMax = $event"
                  placeholder="Unlimited"
                />
              </view>

              <view class="builder-meta-panel">
                <view class="builder-toggle-row">
                  <view class="builder-toggle-row__copy">
                    <text class="builder-toggle-row__title">Team mode</text>
                    <text class="builder-toggle-row__meta">{{ trackDraft.teamModeEnabled ? 'Students create teams and submit member answers' : 'Students register individually' }}</text>
                  </view>
                  <view class="builder-binary">
                    <view
                      :class="['builder-binary__chip', !trackDraft.teamModeEnabled && 'builder-binary__chip--active']"
                      @click="setTrackTeamMode(false)"
                    >
                      <text>Individual</text>
                    </view>
                    <view
                      :class="['builder-binary__chip', trackDraft.teamModeEnabled && 'builder-binary__chip--active']"
                      @click="setTrackTeamMode(true)"
                    >
                      <text>Team</text>
                    </view>
                  </view>
                </view>
              </view>

              <view v-if="trackDraft.teamModeEnabled" class="builder-form-grid">
                <view class="president-form-section">
                  <text class="president-form-section__label">Minimum team size</text>
                  <app-input
                    :modelValue="trackDraft.teamSizeMin"
                    type="digit"
                    :disabled="isLoading"
                    @update:modelValue="trackDraft.teamSizeMin = $event"
                    placeholder="2"
                  />
                </view>

                <view class="president-form-section">
                  <text class="president-form-section__label">Maximum team size</text>
                  <app-input
                    :modelValue="trackDraft.teamSizeMax"
                    type="digit"
                    :disabled="isLoading"
                    @update:modelValue="trackDraft.teamSizeMax = $event"
                    placeholder="Optional"
                  />
                </view>
              </view>

              <questionnaire-schema-editor
                v-if="!trackDraft.teamModeEnabled"
                :modelValue="trackDraft.questionnaireSchema"
                :disabled="isLoading"
                title="Registration questionnaire"
                hint="Ask only what the organizer needs to review or record."
                @update:modelValue="updateTrackSchema('questionnaireSchema', $event)"
              />

              <questionnaire-schema-editor
                v-else
                :modelValue="trackDraft.teamQuestionsSchema"
                :disabled="isLoading"
                title="Team questionnaire"
                hint="These answers belong to the team leader and apply to the group."
                @update:modelValue="updateTrackSchema('teamQuestionsSchema', $event)"
              />

              <questionnaire-schema-editor
                v-if="trackDraft.teamModeEnabled"
                :modelValue="trackDraft.memberQuestionsSchema"
                :disabled="isLoading"
                title="Member questionnaire"
                hint="Each teammate fills this after joining with the share token."
                @update:modelValue="updateTrackSchema('memberQuestionsSchema', $event)"
              />

              <view class="builder-step-actions">
                <app-button variant="secondary" size="md" :disabled="isLoading" @click="selectTrackEditor(null)">
                  Cancel
                </app-button>
                <app-button variant="primary" size="md" :disabled="!canSaveTrack" :loading="isLoading" @click="handleSaveTrack">
                  <up-icon name="checkmark" size="16" color="currentColor" />
                  {{ trackDraft.id ? 'Save track' : 'Create track' }}
                </app-button>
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
          <app-button variant="ghost" size="md" :block="true" :disabled="isLoading" @click="saveDraftAndExit">
            <up-icon name="bookmark" size="16" color="currentColor" />
            Save draft
          </app-button>
        </view>

        <view v-else-if="currentStep === 'sessions'" class="president-panel">
          <view class="builder-section-head">
            <text class="president-panel__title">Sessions</text>
            <text class="president-badge president-badge--muted">{{ detail?.sessions.length ?? 0 }}</text>
          </view>

          <empty-state v-if="!detail?.sessions.length" title="No sessions" message="Publish requires at least one session." />

          <view v-else class="builder-list">
            <view v-for="session in detail.sessions" :key="session.id" class="builder-list__item builder-list__item--interactive">
              <view class="builder-list__row">
                <text class="builder-list__title">Session {{ session.session_number }}</text>
                <text class="president-badge president-badge--muted">{{ formatDate(session.session_date) }}</text>
              </view>
              <text class="builder-list__meta">{{ formatDateTime(session.start_time) }} to {{ formatDateTime(session.end_time) }}</text>
              <text v-if="session.location" class="builder-list__meta">{{ session.location }}</text>

              <view class="builder-list__actions">
                <app-button variant="secondary" size="sm" :disabled="isLoading" @click="beginEditSession(session)">
                  Edit
                </app-button>
                <app-button variant="ghost" size="sm" :disabled="isLoading" @click="handleDeleteSession(session)">
                  Delete
                </app-button>
              </view>
            </view>
          </view>

          <view class="builder-divider" />

          <view class="builder-subsection">
            <view class="builder-subsection__head">
              <view class="builder-subsection__copy">
                <text class="builder-subsection__title">{{ sessionForm.editingSessionId ? 'Edit session' : 'Add session' }}</text>
                <text class="builder-subsection__hint">Times are converted to the backend’s date-time format before submission.</text>
              </view>

              <app-button
                v-if="sessionForm.editingSessionId"
                variant="ghost"
                size="sm"
                :disabled="isLoading"
                @click="resetSessionForm"
              >
                Cancel edit
              </app-button>
            </view>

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

            <view class="builder-form-grid">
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
            </view>

            <view class="president-form-section">
              <text class="president-form-section__label">Location</text>
              <app-input :modelValue="sessionForm.location" @update:modelValue="sessionForm.location = $event" placeholder="Location" />
            </view>

            <app-button variant="secondary" size="md" :block="true" :disabled="!canSubmitSession" :loading="isLoading" @click="handleSaveSession">
              <up-icon :name="sessionForm.editingSessionId ? 'checkmark' : 'plus'" size="16" color="currentColor" />
              {{ sessionSubmitLabel }}
            </app-button>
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
          <app-button variant="ghost" size="md" :block="true" :disabled="isLoading || !activityId" @click="saveDraftAndExit">
            <up-icon name="bookmark" size="16" color="currentColor" />
            Save draft
          </app-button>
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
              <text class="ds-kv__label">Tracks</text>
              <text class="ds-kv__value">{{ sortedTracks.length }}</text>
            </view>
            <view class="president-kv-tile">
              <text class="ds-kv__label">Waitlist</text>
              <text class="ds-kv__value">
                {{ (detail?.has_waitlist ?? form.has_waitlist) ? (detail?.waitlist_max ?? form.waitlist_max ?? 'Unlimited') : 'Off' }}
              </text>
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
                Tracks {{ sortedTracks.length || 'Default only' }}
              </text>
            </view>
            <view v-if="(detail?.priority_departments?.length ?? form.priority_departments?.length ?? 0)" class="builder-chip-row">
              <text
                v-for="department in (detail?.priority_departments?.length ? detail.priority_departments : form.priority_departments)"
                :key="department"
                class="builder-chip-row__item"
              >
                {{ priorityDepartmentLabel(department) }}
              </text>
            </view>
          </view>

          <view class="builder-review-block">
            <view class="builder-subsection__head">
              <view class="builder-subsection__copy">
                <text class="builder-subsection__title">Track summary</text>
                <text class="builder-subsection__hint">Use tracks to keep the student entry point simple while still supporting approvals and teams.</text>
              </view>
            </view>

            <empty-state v-if="!sortedTracks.length" title="Using default registration" message="No separate tracks have been created for this activity." />

            <view v-else class="builder-track-list">
              <view v-for="track in sortedTracks" :key="track.id" class="builder-track-card">
                <view class="builder-track-card__head">
                  <view>
                    <text class="builder-track-card__title">{{ track.name }}</text>
                    <text class="builder-track-card__meta">
                      {{ track.description || 'No description provided.' }}
                    </text>
                  </view>
                  <text :class="['president-badge', track.is_active ? 'president-badge--success' : 'president-badge--muted']">
                    {{ track.is_active ? 'Active' : 'Inactive' }}
                  </text>
                </view>
                <view class="builder-chip-row">
                  <text v-for="pill in trackMetaPills(track)" :key="pill" class="builder-chip-row__item">{{ pill }}</text>
                  <text class="builder-chip-row__item">Questions {{ questionCount(track.questionnaire_schema) + questionCount(track.team_questions_schema) + questionCount(track.member_questions_schema) }}</text>
                </view>
              </view>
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
          <app-button variant="ghost" size="md" :block="true" :disabled="isLoading || !activityId" @click="saveDraftAndExit">
            <up-icon name="bookmark" size="16" color="currentColor" />
            Save draft
          </app-button>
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

.builder-subsection {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.builder-subsection__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.builder-subsection__copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.builder-subsection__title {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.builder-subsection__hint {
  font-size: 23rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.builder-editor-shell {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  padding: 24rpx;
  border-radius: var(--ds-radius-xl);
  border: 2rpx solid rgba(15, 23, 42, 0.08);
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 18rpx 36rpx rgba(15, 23, 42, 0.06);
}

.builder-track-list {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16rpx;
}

.builder-track-card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 22rpx;
  border-radius: var(--ds-radius-xl);
  border: 2rpx solid rgba(15, 23, 42, 0.08);
  background: rgba(255, 255, 255, 0.92);
}

.builder-track-card--active {
  border-color: rgba(220, 38, 38, 0.18);
  box-shadow: 0 12rpx 28rpx rgba(220, 38, 38, 0.08);
}

.builder-track-card--inactive {
  opacity: 0.7;
}

.builder-track-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.builder-track-card__title {
  display: block;
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.builder-track-card__meta {
  display: block;
  margin-top: 6rpx;
  font-size: 23rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.builder-track-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.builder-track-choice {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 56rpx;
  padding: 0 18rpx;
  border-radius: var(--ds-radius-pill);
  border: 2rpx solid rgba(15, 23, 42, 0.08);
  background: rgba(255, 255, 255, 0.92);
  color: var(--ds-muted-foreground);
  font-size: 22rpx;
  font-weight: 600;
}

.builder-track-choice--active {
  border-color: rgba(220, 38, 38, 0.16);
  background: rgba(220, 38, 38, 0.08);
  color: var(--ds-accent);
}

.builder-track-choice--disabled {
  opacity: 0.55;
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

.builder-list__item--interactive {
  background: rgba(255, 255, 255, 0.94);
  border-color: rgba(15, 23, 42, 0.08);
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

.builder-list__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 16rpx;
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

  .builder-track-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 719px) {
  .builder-toggle-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .builder-subsection__head {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
