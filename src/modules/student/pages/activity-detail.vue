<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import {
  getActivityDetailForStudent,
  leaveWaitlist,
  listRegistrationTracks,
  registerForActivity,
  updateMyPendingAnswers,
  withdrawFromActivity,
} from '@/app/data/api/activities.api';
import {
  clearStoredActivityRegistrationDraft,
  getStoredActivityRegistrationDraft,
  saveStoredActivityRegistrationDraft,
  type StoredActivityRegistrationDraft,
} from '@/app/core/services/activity-registration-draft.service';
import {
  getStoredTeamWorkspace,
  type StoredTeamWorkspaceEntry,
} from '@/app/core/services/team-workspace.service';
import {
  describeQuestionnaireIssues,
  normalizeQuestionnaireAnswers,
  questionnaireHasQuestions,
  validateQuestionnaireAnswers,
} from '@/app/core/utils/questionnaires';
import type { ActivityDetailWithStatus, RegistrationTrack } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { expandSceneQuery } from '@/app/core/utils/query-string';
import { formatDateTime } from '@/app/core/utils/formatters';

const activityId = ref<number | null>(null);
const inviteToken = ref('');
const detail = ref<ActivityDetailWithStatus | null>(null);
const tracks = ref<RegistrationTrack[]>([]);
const selectedTrackId = ref<number | null>(null);
const registrationAnswers = ref<Record<string, unknown>>({});
const storedTeamWorkspace = ref<StoredTeamWorkspaceEntry | null>(null);
const storedRegistrationDraft = ref<StoredActivityRegistrationDraft | null>(null);
const isLoading = ref(false);
const isActionLoading = ref(false);
const errorMessage = ref('');
const successMessage = ref('');

const activeTracks = computed(() =>
  tracks.value
    .filter((track) => track.is_active)
    .sort((left, right) => left.display_order - right.display_order),
);
const selectedTrack = computed(() =>
  activeTracks.value.find((track) => track.id === selectedTrackId.value) ?? null,
);
const status = computed(() => detail.value?.registration_status ?? null);
const requiresTrackSelection = computed(() =>
  Boolean(
    activeTracks.value.length
    && status.value
    && (
      status.value.actions.can_register
      || status.value.actions.can_join_waitlist
      || status.value.user_state === 'PENDING_APPROVAL'
    ),
  ),
);
const canEditPendingAnswers = computed(() =>
  Boolean(
    activityId.value
    && selectedTrack.value
    && !selectedTrack.value.team_mode_enabled
    && status.value?.user_state === 'PENDING_APPROVAL'
    && !isActionLoading.value,
  ),
);
const hasPrimaryAction = computed(() => {
  if (!status.value) {
    return false;
  }

  if (status.value.actions.can_register || status.value.actions.can_join_waitlist) {
    if (requiresTrackSelection.value && !selectedTrack.value) {
      return false;
    }

    return true;
  }

  return status.value.actions.can_withdraw || status.value.actions.can_leave_waitlist;
});
const statusTone = computed(() => {
  if (!status.value) {
    return 'info';
  }

  if (status.value.user_state === 'REJECTED') {
    return 'danger';
  }

  if (status.value.user_state === 'PENDING_APPROVAL' || status.value.is_pending || status.value.user_state === 'WAITLISTED') {
    return 'warning';
  }

  if (
    status.value.actions.can_register
    || status.value.actions.can_join_waitlist
    || status.value.actions.can_withdraw
    || status.value.user_state === 'REGISTERED'
  ) {
    return 'success';
  }

  if (
    status.value.activity_state === 'REGISTRATION_CLOSED'
    || status.value.activity_state === 'WAITLIST_FULL'
    || status.value.activity_state === 'ACTIVITY_ENDED'
    || status.value.activity_state === 'NOT_AVAILABLE'
    || status.value.user_state === 'PREVIOUSLY_WITHDRAWN'
    || status.value.user_state === 'PREVIOUSLY_LEFT_WAITLIST'
  ) {
    return 'danger';
  }

  return 'info';
});
const registrationCapsuleClass = computed(() => `activity-detail__status-pill--${statusTone.value}`);
const registrationCapsuleLabel = computed(() => {
  if (!status.value) {
    return 'Registration unavailable';
  }

  if (status.value.user_state === 'PENDING_APPROVAL') {
    return 'Awaiting review';
  }

  if (status.value.user_state === 'REJECTED') {
    return 'Rejected';
  }

  if (status.value.is_pending) {
    return 'Priority pending';
  }

  if (status.value.actions.can_register) {
    return 'Registration open';
  }

  if (status.value.actions.can_join_waitlist) {
    return 'Waitlist open';
  }

  if (status.value.actions.can_withdraw) {
    return 'Registered';
  }

  if (status.value.actions.can_leave_waitlist || status.value.user_state === 'WAITLISTED') {
    return `Waitlisted${status.value.waitlist_position ? ` #${status.value.waitlist_position}` : ''}`;
  }

  if (status.value.user_state === 'PREVIOUSLY_WITHDRAWN') {
    return 'Registration withdrawn';
  }

  if (status.value.user_state === 'PREVIOUSLY_LEFT_WAITLIST') {
    return 'Waitlist left';
  }

  return status.value.activity_state.replaceAll('_', ' ').toLowerCase();
});
const ctaLabel = computed(() => {
  if (!status.value) {
    return 'Unavailable';
  }

  if (status.value.actions.can_register || status.value.actions.can_join_waitlist) {
    if (selectedTrack.value?.team_mode_enabled) {
      return storedTeamWorkspace.value ? 'Open team workspace' : 'Start team registration';
    }

    if (selectedTrack.value?.requires_approval) {
      return 'Submit application';
    }

    return inviteToken.value ? 'Register with invite' : 'Register';
  }

  if (status.value.actions.can_withdraw) {
    return 'Withdraw';
  }

  if (status.value.actions.can_leave_waitlist) {
    return 'Leave waitlist';
  }

  if (status.value.user_state === 'WAITLISTED') {
    return `Waitlisted #${status.value.waitlist_position ?? '-'}`;
  }

  if (status.value.user_state === 'REGISTERED') {
    return 'Registered';
  }

  if (status.value.user_state === 'PENDING_APPROVAL') {
    return 'Awaiting review';
  }

  if (status.value.user_state === 'REJECTED') {
    return 'Rejected';
  }

  if (status.value.user_state === 'PREVIOUSLY_WITHDRAWN') {
    return 'Withdrawn';
  }

  if (status.value.user_state === 'PREVIOUSLY_LEFT_WAITLIST') {
    return 'Waitlist left';
  }

  return status.value.activity_state.replaceAll('_', ' ');
});
const bannerMessage = computed(() => {
  if (!status.value) {
    return 'Registration details are unavailable for this activity.';
  }

  if (status.value.user_state === 'PENDING_APPROVAL') {
    return 'Your application is pending organizer review. You can still revise the questionnaire answers below.';
  }

  if (status.value.user_state === 'REJECTED') {
    return 'Your previous application was rejected. Review the track requirements before applying again.';
  }

  if (status.value.is_pending) {
    return 'Your registration is pending priority finalization.';
  }

  if (status.value.user_state === 'WAITLISTED') {
    return `You are currently on the waitlist at position #${status.value.waitlist_position ?? '-'}.`;
  }

  if (status.value.user_state === 'REGISTERED') {
    return 'You are currently confirmed for this activity.';
  }

  if (status.value.user_state === 'PREVIOUSLY_WITHDRAWN') {
    return 'You already withdrew from this activity. Registration is closed for you, so you cannot apply again.';
  }

  if (status.value.user_state === 'PREVIOUSLY_LEFT_WAITLIST') {
    return 'You already left the waitlist for this activity.';
  }

  return `Current registration state: ${status.value.activity_state.replaceAll('_', ' ')}.`;
});

function setSuccess(message: string) {
  successMessage.value = message;
  setTimeout(() => {
    if (successMessage.value === message) {
      successMessage.value = '';
    }
  }, 3000);
}

function syncSelectionFromStorage() {
  if (selectedTrackId.value) {
    return;
  }

  if (storedRegistrationDraft.value && activeTracks.value.some((track) => track.id === storedRegistrationDraft.value?.trackId)) {
    selectedTrackId.value = storedRegistrationDraft.value.trackId;
    registrationAnswers.value = { ...storedRegistrationDraft.value.answers };
    return;
  }

  if (storedTeamWorkspace.value?.trackId && activeTracks.value.some((track) => track.id === storedTeamWorkspace.value?.trackId)) {
    selectedTrackId.value = storedTeamWorkspace.value.trackId;
    return;
  }

  if (activeTracks.value.length === 1) {
    selectedTrackId.value = activeTracks.value[0].id;
  }
}

function selectTrack(trackId: number) {
  selectedTrackId.value = trackId;

  if (storedRegistrationDraft.value?.trackId === trackId) {
    registrationAnswers.value = { ...storedRegistrationDraft.value.answers };
    return;
  }

  registrationAnswers.value = {};
}

async function loadDetail(stopRefresh = false) {
  if (!activityId.value || isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    storedTeamWorkspace.value = getStoredTeamWorkspace(activityId.value);
    storedRegistrationDraft.value = getStoredActivityRegistrationDraft(activityId.value);

    const [detailResponse, trackResponse] = await Promise.all([
      getActivityDetailForStudent(activityId.value),
      listRegistrationTracks(activityId.value),
    ]);

    detail.value = detailResponse;
    tracks.value = trackResponse;
    syncSelectionFromStorage();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load activity detail.';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

function buildRegistrationPayload() {
  if (!selectedTrack.value) {
    return undefined;
  }

  const normalizedAnswers = questionnaireHasQuestions(selectedTrack.value.questionnaire_schema)
    ? normalizeQuestionnaireAnswers(selectedTrack.value.questionnaire_schema, registrationAnswers.value)
    : {};

  return {
    track_id: selectedTrack.value.id,
    answers: Object.keys(normalizedAnswers).length ? normalizedAnswers : undefined,
  };
}

function validateTrackQuestionnaire(): string {
  if (!selectedTrack.value || selectedTrack.value.team_mode_enabled) {
    return '';
  }

  const issues = validateQuestionnaireAnswers(selectedTrack.value.questionnaire_schema, registrationAnswers.value);
  return describeQuestionnaireIssues(issues);
}

function openTeamWorkspace() {
  if (!activityId.value || !selectedTrack.value) {
    return;
  }

  const params = [
    `activityId=${activityId.value}`,
    `trackId=${selectedTrack.value.id}`,
    storedTeamWorkspace.value?.teamId ? `teamId=${storedTeamWorkspace.value.teamId}` : '',
  ].filter(Boolean).join('&');

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_TEAM_WORKSPACE)}?${params}`,
  });
}

async function handlePrimaryAction() {
  if (!activityId.value || !status.value || isActionLoading.value) {
    return;
  }

  isActionLoading.value = true;
  errorMessage.value = '';

  try {
    if (status.value.actions.can_register || status.value.actions.can_join_waitlist) {
      if (requiresTrackSelection.value && !selectedTrack.value) {
        throw new Error('Select a registration track before continuing.');
      }

      if (selectedTrack.value?.team_mode_enabled) {
        openTeamWorkspace();
        return;
      }

      const questionnaireError = validateTrackQuestionnaire();
      if (questionnaireError) {
        throw new Error(questionnaireError);
      }

      const registration = buildRegistrationPayload();

      await registerForActivity(activityId.value, {
        inviteToken: inviteToken.value || undefined,
        registration,
      });

      if (registration?.track_id) {
        saveStoredActivityRegistrationDraft(activityId.value, registration.track_id, registration.answers ?? {});
      } else {
        clearStoredActivityRegistrationDraft(activityId.value);
      }

      setSuccess(selectedTrack.value?.requires_approval ? 'Application submitted.' : 'Registration updated.');
    } else if (status.value.actions.can_withdraw) {
      const response = await withdrawFromActivity(activityId.value);
      clearStoredActivityRegistrationDraft(activityId.value);
      setSuccess(response.message);
    } else if (status.value.actions.can_leave_waitlist) {
      const response = await leaveWaitlist(activityId.value);
      clearStoredActivityRegistrationDraft(activityId.value);
      setSuccess(response.message);
    }

    await loadDetail();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'The action could not be completed.';
  } finally {
    isActionLoading.value = false;
  }
}

async function handlePendingAnswerUpdate() {
  if (!activityId.value || !selectedTrack.value || isActionLoading.value) {
    return;
  }

  const questionnaireError = validateTrackQuestionnaire();
  if (questionnaireError) {
    errorMessage.value = questionnaireError;
    return;
  }

  isActionLoading.value = true;
  errorMessage.value = '';

  try {
    const answers = normalizeQuestionnaireAnswers(selectedTrack.value.questionnaire_schema, registrationAnswers.value);
    await updateMyPendingAnswers(activityId.value, { answers });
    saveStoredActivityRegistrationDraft(activityId.value, selectedTrack.value.id, answers);
    setSuccess('Pending answers updated.');
    await loadDetail();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to update the pending answers.';
  } finally {
    isActionLoading.value = false;
  }
}

onLoad((query = {}) => {
  const safeQuery = expandSceneQuery(query as Record<string, unknown>);
  const parsedId = Number(safeQuery.id ?? safeQuery.activityId ?? '');
  const parsedTrackId = Number(safeQuery.trackId ?? '');
  activityId.value = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
  selectedTrackId.value = Number.isFinite(parsedTrackId) && parsedTrackId > 0 ? parsedTrackId : null;
  inviteToken.value = safeQuery.invite ?? '';
  void loadDetail();
});

onShow(() => {
  if (activityId.value) {
    void loadDetail();
  }
});

onPullDownRefresh(() => {
  void loadDetail(true);
});
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <app-topbar
        :title="detail?.title || 'Activity detail'"
        roleLabel="Student"
        navRole="student"
        :backFallback="APP_ROUTES.STUDENT_ACTIVITY_LIST"
      />

      <view class="activity-detail__hero-head">
        <view class="activity-detail__hero-copy">
          <section-label pulse :class="['activity-detail__status-pill', registrationCapsuleClass]">{{ registrationCapsuleLabel }}</section-label>
          <text class="ds-title">{{ detail?.title || 'Activity detail' }}</text>
        </view>

        <view v-if="detail" class="activity-detail__hero-action">
          <app-button
            variant="primary"
            size="md"
            :block="true"
            :loading="isActionLoading"
            :disabled="!hasPrimaryAction"
            @click="handlePrimaryAction"
          >
            {{ ctaLabel }}
          </app-button>
        </view>
      </view>

      <text class="ds-subtitle">{{ detail?.description || 'Review the schedule, choose a track, and submit the right registration flow.' }}</text>

      <state-banner
        v-if="inviteToken"
        tone="info"
        title="Member invite detected"
        message="This link includes an organization invite token and will be used for registration priority if you are eligible."
      />

      <state-banner
        v-if="successMessage"
        tone="success"
        title="Updated"
        :message="successMessage"
      />

      <state-banner
        v-if="errorMessage"
        tone="danger"
        title="Activity unavailable"
        :message="errorMessage"
      />

      <up-skeleton v-if="isLoading && !detail" rows="6" title :loading="true" />

      <template v-else-if="detail">
        <app-card variant="elevated" padding="md">
          <view class="ds-page-stack">
            <view class="ds-grid ds-grid--two">
              <view class="ds-kv">
                <text class="ds-kv__label">Starts</text>
                <text class="ds-kv__value">{{ formatDateTime(detail.start_date) }}</text>
              </view>
              <view class="ds-kv">
                <text class="ds-kv__label">Registration closes</text>
                <text class="ds-kv__value">{{ formatDateTime(detail.registration_close) }}</text>
              </view>
            </view>

            <view class="ds-chip-row">
              <text class="ds-chip">{{ detail.type }}</text>
              <text class="ds-chip">{{ detail.status }}</text>
              <text v-if="detail.is_priority_activity" class="ds-chip">Priority activity</text>
            </view>
          </view>
        </app-card>

        <app-card v-if="activeTracks.length" variant="default" padding="md">
          <view class="activity-detail__tracks">
            <view class="activity-detail__section-head">
              <text class="activity-detail__section-title">Registration tracks</text>
              <text class="activity-detail__section-note">
                {{ selectedTrack ? selectedTrack.name : 'Choose a lane before applying.' }}
              </text>
            </view>

            <view class="activity-detail__track-list">
              <view
                v-for="track in activeTracks"
                :key="track.id"
                :class="['activity-detail__track-chip', selectedTrackId === track.id && 'activity-detail__track-chip--active']"
                @click="selectTrack(track.id)"
              >
                <view class="activity-detail__track-chip-copy">
                  <text class="activity-detail__track-chip-title">{{ track.name }}</text>
                  <text class="activity-detail__track-chip-meta">
                    {{ track.team_mode_enabled ? 'Team' : (track.requires_approval ? 'Approval' : 'Direct') }}
                  </text>
                </view>
                <text class="activity-detail__track-chip-meta">
                  {{ track.max_participants ?? 'Open' }}
                </text>
              </view>
            </view>

            <view v-if="selectedTrack" class="activity-detail__track-summary">
              <text v-if="selectedTrack.description" class="activity-detail__track-summary-copy">{{ selectedTrack.description }}</text>
              <view class="ds-chip-row">
                <text class="ds-chip">{{ selectedTrack.requires_approval ? 'Needs review' : 'Auto confirm' }}</text>
                <text class="ds-chip">{{ selectedTrack.team_mode_enabled ? 'Team mode' : 'Solo mode' }}</text>
                <text class="ds-chip">
                  Waitlist {{ selectedTrack.has_waitlist ? (selectedTrack.waitlist_max ?? 'Open') : 'Off' }}
                </text>
              </view>
            </view>
          </view>
        </app-card>

        <state-banner
          v-if="selectedTrack?.team_mode_enabled"
          tone="info"
          title="Team-enabled track"
          :message="storedTeamWorkspace ? 'A saved team workspace is available for this activity.' : 'Use the team workspace to create a team, join with a token, and submit the final application.'"
        >
          <template #action>
            <app-button
              variant="secondary"
              size="md"
              :block="true"
              @click="openTeamWorkspace"
            >
              {{ storedTeamWorkspace ? 'Open team workspace' : 'Go to team workspace' }}
            </app-button>
          </template>
        </state-banner>

        <app-card
          v-if="selectedTrack && !selectedTrack.team_mode_enabled && questionnaireHasQuestions(selectedTrack.questionnaire_schema)"
          variant="default"
          padding="md"
        >
          <view class="activity-detail__form-panel">
            <view class="activity-detail__section-head">
              <text class="activity-detail__section-title">
                {{ canEditPendingAnswers ? 'Pending answers' : 'Application form' }}
              </text>
              <text class="activity-detail__section-note">
                {{ canEditPendingAnswers ? 'Update the questionnaire before review finishes.' : 'Complete the form, then use the main action above.' }}
              </text>
            </view>

            <questionnaire-form
              :schema="selectedTrack.questionnaire_schema"
              :modelValue="registrationAnswers"
              :disabled="isActionLoading"
              @update:modelValue="registrationAnswers = $event"
            />

            <app-button
              v-if="canEditPendingAnswers"
              variant="secondary"
              size="md"
              :block="true"
              :loading="isActionLoading"
              @click="handlePendingAnswerUpdate"
            >
              Update pending answers
            </app-button>
          </view>
        </app-card>

        <state-banner
          v-if="status"
          :tone="statusTone === 'success' ? 'success' : statusTone === 'warning' ? 'warning' : statusTone === 'danger' ? 'danger' : 'info'"
          title="Registration state"
          :message="bannerMessage"
        />

        <app-card variant="default" padding="md">
          <view class="activity-detail__sessions">
            <text class="activity-detail__section-title">Sessions</text>

            <view class="activity-detail__session-list">
              <view v-for="session in detail.sessions" :key="session.id" class="activity-detail__session-card">
                <view class="activity-detail__session-top">
                  <view class="activity-detail__session-badge">
                    <text class="activity-detail__session-badge-text">{{ session.session_number }}</text>
                  </view>

                  <view class="activity-detail__session-copy">
                    <text class="activity-detail__session-title">Session {{ session.session_number }}</text>
                    <text class="activity-detail__session-time">
                      {{ formatDateTime(session.start_time) }} to {{ formatDateTime(session.end_time) }}
                    </text>
                  </view>
                </view>

                <view class="activity-detail__session-meta">
                  <up-icon name="map" size="16" color="var(--ds-muted-foreground)" />
                  <text class="activity-detail__session-location">{{ session.location || 'Location will be announced.' }}</text>
                </view>
              </view>
            </view>
          </view>
        </app-card>
      </template>
    </view>

    <app-bottom-nav roleLabel="Student" navRole="student" />
  </view>
</template>

<style scoped>
.activity-detail__hero-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24rpx;
}

.activity-detail__hero-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.activity-detail__hero-action {
  width: 220rpx;
  flex-shrink: 0;
  align-self: center;
}

.activity-detail__hero-action :deep(.app-btn) {
  min-height: 112rpx;
  border-radius: 28rpx;
  box-shadow: var(--ds-shadow-accent);
}

.activity-detail__hero-action :deep(.app-btn__content) {
  justify-content: center;
  text-align: center;
  line-height: 1.2;
}

.activity-detail__hero-action :deep(.app-btn--disabled) {
  opacity: 1;
  background: rgba(148, 163, 184, 0.14);
  color: var(--ds-muted-foreground);
  box-shadow: none;
}

.activity-detail__section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.activity-detail__section-title {
  font-size: 40rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.activity-detail__section-note,
.activity-detail__track-summary-copy {
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.activity-detail__tracks,
.activity-detail__form-panel,
.activity-detail__sessions {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.activity-detail__track-list,
.activity-detail__session-list {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.activity-detail__track-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
  padding: 24rpx;
  border-radius: 24rpx;
  border: 2rpx solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.72);
}

.activity-detail__track-chip--active {
  border-color: rgba(220, 38, 38, 0.2);
  background: rgba(220, 38, 38, 0.06);
}

.activity-detail__track-chip-copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.activity-detail__track-chip-title,
.activity-detail__session-title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.activity-detail__track-chip-meta {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
}

.activity-detail__track-summary {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.activity-detail__session-card {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  padding: 28rpx;
  border: 2rpx solid rgba(15, 23, 42, 0.06);
  border-radius: 24rpx;
  background: linear-gradient(180deg, rgba(248, 250, 252, 0.86), rgba(255, 255, 255, 0.96));
}

.activity-detail__session-top {
  display: flex;
  align-items: flex-start;
  gap: 18rpx;
}

.activity-detail__session-badge {
  width: 68rpx;
  height: 68rpx;
  flex-shrink: 0;
  border-radius: 20rpx;
  background: rgba(220, 38, 38, 0.08);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.activity-detail__session-badge-text {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-accent);
}

.activity-detail__session-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.activity-detail__session-time,
.activity-detail__session-location {
  font-size: 27rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.activity-detail__session-meta {
  display: inline-flex;
  align-items: center;
  gap: 12rpx;
}

.activity-detail__status-pill {
  border-color: rgba(100, 116, 139, 0.28);
  background: rgba(148, 163, 184, 0.08);
}

.activity-detail__status-pill :deep(.section-label__dot),
.activity-detail__status-pill :deep(.section-label__text) {
  color: #64748b;
}

.activity-detail__status-pill :deep(.section-label__dot) {
  background: #64748b;
}

.activity-detail__status-pill--success {
  border-color: rgba(34, 197, 94, 0.28);
  background: rgba(34, 197, 94, 0.08);
}

.activity-detail__status-pill--success :deep(.section-label__dot),
.activity-detail__status-pill--success :deep(.section-label__text) {
  color: #16a34a;
}

.activity-detail__status-pill--success :deep(.section-label__dot) {
  background: #16a34a;
}

.activity-detail__status-pill--warning {
  border-color: rgba(245, 158, 11, 0.28);
  background: rgba(245, 158, 11, 0.08);
}

.activity-detail__status-pill--warning :deep(.section-label__dot),
.activity-detail__status-pill--warning :deep(.section-label__text) {
  color: #d97706;
}

.activity-detail__status-pill--warning :deep(.section-label__dot) {
  background: #d97706;
}

.activity-detail__status-pill--danger {
  border-color: rgba(239, 68, 68, 0.3);
  background: rgba(239, 68, 68, 0.08);
}

.activity-detail__status-pill--danger :deep(.section-label__dot),
.activity-detail__status-pill--danger :deep(.section-label__text) {
  color: #dc2626;
}

.activity-detail__status-pill--danger :deep(.section-label__dot) {
  background: #dc2626;
}

@media (max-width: 720px) {
  .activity-detail__hero-head,
  .activity-detail__section-head {
    flex-direction: column;
  }

  .activity-detail__hero-action {
    width: 100%;
  }
}
</style>
