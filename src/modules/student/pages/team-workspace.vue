<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import {
  createTeam,
  getActivityDetailForStudent,
  getMyTeam,
  joinTeam,
  listRegistrationTracks,
  submitTeam,
  updateLeaderTeamAnswers,
  updateMyTeamMemberAnswers,
} from '@/app/data/api/activities.api';
import { clearStoredTeamWorkspace, getStoredTeamWorkspace, saveStoredTeamWorkspace } from '@/app/core/services/team-workspace.service';
import {
  describeQuestionnaireIssues,
  normalizeQuestionnaireAnswers,
  questionnaireHasQuestions,
  validateQuestionnaireAnswers,
} from '@/app/core/utils/questionnaires';
import { formatDateTime } from '@/app/core/utils/formatters';
import type { ActivityDetailWithStatus, RegistrationTrack, Team } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { expandSceneQuery } from '@/app/core/utils/query-string';
import { useAuthStore } from '@/app/store/auth.store';

const authStore = useAuthStore();

const activityId = ref<number | null>(null);
const selectedTrackId = ref<number | null>(null);
const directTeamId = ref<number | null>(null);
const detail = ref<ActivityDetailWithStatus | null>(null);
const tracks = ref<RegistrationTrack[]>([]);
const team = ref<Team | null>(null);
const createTeamName = ref('');
const joinTokenInput = ref('');
const teamAnswerDraft = ref<Record<string, unknown>>({});
const memberAnswerDraft = ref<Record<string, unknown>>({});
const isLoading = ref(false);
const isWorking = ref(false);
const errorMessage = ref('');
const successMessage = ref('');

const teamModeTracks = computed(() =>
  tracks.value
    .filter((track) => track.is_active && track.team_mode_enabled)
    .sort((left, right) => left.display_order - right.display_order),
);
const selectedTrack = computed(() =>
  teamModeTracks.value.find((track) => track.id === selectedTrackId.value) ?? null,
);
const currentUniversityId = computed(() => authStore.user.value?.student_profile?.student_id ?? '');
const isLeader = computed(() => Boolean(team.value && team.value.leader_university_id === currentUniversityId.value));
const currentMember = computed(() =>
  team.value?.members.find((member) => member.student_university_id === currentUniversityId.value) ?? null,
);
const canCreateTeam = computed(() => Boolean(
  activityId.value
  && selectedTrack.value
  && createTeamName.value.trim().length >= 2
  && !isWorking.value,
));
const canJoinTeam = computed(() => Boolean(
  activityId.value
  && selectedTrack.value
  && joinTokenInput.value.trim().length >= 8
  && !isWorking.value,
));
const teamStatusTone = computed<'info' | 'success' | 'warning' | 'danger'>(() => {
  if (!team.value) return 'info';
  if (team.value.status === 'APPROVED') return 'success';
  if (team.value.status === 'FORMING' || team.value.status === 'WAITLISTED' || team.value.status === 'PENDING_APPROVAL') {
    return 'warning';
  }
  if (team.value.status === 'REJECTED' || team.value.status === 'CANCELLED') return 'danger';
  return 'info';
});
const teamStatusTitle = computed(() => {
  if (!team.value) return '';
  return team.value.status.replaceAll('_', ' ').toLowerCase();
});
const teamStatusMessage = computed(() => {
  if (!team.value) return '';
  if (team.value.status === 'FORMING') {
    return 'Invite teammates, complete the required answers, then submit the team.';
  }

  if (team.value.status === 'PENDING_APPROVAL') {
    return team.value.review_note || 'Your team has been submitted and is waiting for organizer review.';
  }

  if (team.value.status === 'WAITLISTED') {
    return 'The team is on the waitlist. Keep this workspace available for updates from the organizer.';
  }

  if (team.value.status === 'APPROVED') {
    return team.value.review_note || 'The team has been approved.';
  }

  if (team.value.status === 'REJECTED') {
    return team.value.review_note || 'The organizer rejected this team submission.';
  }

  return team.value.review_note || 'This team is no longer active.';
});
const teamSizeLabel = computed(() => {
  if (!selectedTrack.value) return 'Flexible size';

  const min = selectedTrack.value.team_size_min;
  const max = selectedTrack.value.team_size_max;

  if (min != null && max != null) {
    return `${min} to ${max} members`;
  }

  if (min != null) {
    return `${min}+ members`;
  }

  if (max != null) {
    return `Up to ${max} members`;
  }

  return 'Flexible size';
});

function setSuccess(message: string) {
  successMessage.value = message;
  setTimeout(() => {
    if (successMessage.value === message) {
      successMessage.value = '';
    }
  }, 3000);
}

function seedDraftsFromTeam(nextTeam: Team) {
  team.value = nextTeam;
  selectedTrackId.value = nextTeam.track_id;
  teamAnswerDraft.value = nextTeam.team_answers ?? {};
  memberAnswerDraft.value = currentMember.value?.answers ?? {};
}

async function loadTeam(teamId: number) {
  if (!activityId.value) return;

  const fetched = await getMyTeam(activityId.value, teamId);
  seedDraftsFromTeam(fetched);
  saveStoredTeamWorkspace(activityId.value, fetched.id, fetched.track_id);
}

async function loadWorkspace(stopRefresh = false) {
  if (!activityId.value || isLoading.value) {
    if (stopRefresh) uni.stopPullDownRefresh();
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [detailResponse, trackResponse] = await Promise.all([
      getActivityDetailForStudent(activityId.value),
      listRegistrationTracks(activityId.value),
    ]);

    detail.value = detailResponse;
    tracks.value = trackResponse;

    const storedWorkspace = getStoredTeamWorkspace(activityId.value);
    const initialTrackId = selectedTrackId.value
      ?? storedWorkspace?.trackId
      ?? teamModeTracks.value[0]?.id
      ?? null;

    selectedTrackId.value = initialTrackId;

    const candidateTeamId = directTeamId.value ?? storedWorkspace?.teamId ?? null;
    if (candidateTeamId) {
      try {
        await loadTeam(candidateTeamId);
      } catch {
        clearStoredTeamWorkspace(activityId.value);
        team.value = null;
      }
    } else {
      team.value = null;
    }

    if (!createTeamName.value && detailResponse.title) {
      createTeamName.value = `${detailResponse.title} Team`;
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load the team workspace.';
  } finally {
    isLoading.value = false;
    if (stopRefresh) uni.stopPullDownRefresh();
  }
}

function validateSchemaDraft(
  schemaSource: RegistrationTrack['team_questions_schema'] | RegistrationTrack['member_questions_schema'],
  answers: Record<string, unknown>,
) {
  const issues = validateQuestionnaireAnswers(schemaSource, answers);
  if (!issues.length) {
    return '';
  }

  return describeQuestionnaireIssues(issues);
}

async function handleCreateTeam() {
  if (!activityId.value || !selectedTrack.value || !canCreateTeam.value) {
    return;
  }

  const validationError = validateSchemaDraft(selectedTrack.value.team_questions_schema, teamAnswerDraft.value);
  if (validationError) {
    errorMessage.value = validationError;
    return;
  }

  isWorking.value = true;
  errorMessage.value = '';

  try {
    const created = await createTeam(activityId.value, {
      track_id: selectedTrack.value.id,
      team_name: createTeamName.value.trim(),
      team_answers: questionnaireHasQuestions(selectedTrack.value.team_questions_schema)
        ? normalizeQuestionnaireAnswers(selectedTrack.value.team_questions_schema, teamAnswerDraft.value)
        : undefined,
    });

    saveStoredTeamWorkspace(activityId.value, created.id, created.track_id);
    await loadTeam(created.id);
    setSuccess('Team created.');
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to create the team.';
  } finally {
    isWorking.value = false;
  }
}

async function handleJoinTeam() {
  if (!activityId.value || !selectedTrack.value || !canJoinTeam.value) {
    return;
  }

  const validationError = validateSchemaDraft(selectedTrack.value.member_questions_schema, memberAnswerDraft.value);
  if (validationError) {
    errorMessage.value = validationError;
    return;
  }

  isWorking.value = true;
  errorMessage.value = '';

  try {
    const response = await joinTeam(activityId.value, {
      join_token: joinTokenInput.value.trim(),
      answers: questionnaireHasQuestions(selectedTrack.value.member_questions_schema)
        ? normalizeQuestionnaireAnswers(selectedTrack.value.member_questions_schema, memberAnswerDraft.value)
        : undefined,
    });

    saveStoredTeamWorkspace(activityId.value, response.team_id, selectedTrack.value.id);
    await loadTeam(response.team_id);
    setSuccess('Joined the team.');
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to join the team.';
  } finally {
    isWorking.value = false;
  }
}

async function handleSaveLeaderAnswers() {
  if (!activityId.value || !team.value || !selectedTrack.value || !isLeader.value || isWorking.value) {
    return;
  }

  const validationError = validateSchemaDraft(selectedTrack.value.team_questions_schema, teamAnswerDraft.value);
  if (validationError) {
    errorMessage.value = validationError;
    return;
  }

  isWorking.value = true;
  errorMessage.value = '';

  try {
    const updated = await updateLeaderTeamAnswers(activityId.value, team.value.id, {
      answers: normalizeQuestionnaireAnswers(selectedTrack.value.team_questions_schema, teamAnswerDraft.value),
    });
    seedDraftsFromTeam(updated);
    setSuccess('Team answers saved.');
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to save the team answers.';
  } finally {
    isWorking.value = false;
  }
}

async function handleSaveMemberAnswers() {
  if (!activityId.value || !team.value || !selectedTrack.value || isWorking.value) {
    return;
  }

  const validationError = validateSchemaDraft(selectedTrack.value.member_questions_schema, memberAnswerDraft.value);
  if (validationError) {
    errorMessage.value = validationError;
    return;
  }

  isWorking.value = true;
  errorMessage.value = '';

  try {
    await updateMyTeamMemberAnswers(activityId.value, team.value.id, {
      answers: normalizeQuestionnaireAnswers(selectedTrack.value.member_questions_schema, memberAnswerDraft.value),
    });
    await loadTeam(team.value.id);
    setSuccess('Your answers were updated.');
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to save your answers.';
  } finally {
    isWorking.value = false;
  }
}

async function handleSubmitTeam() {
  if (!activityId.value || !team.value || !isLeader.value || isWorking.value) {
    return;
  }

  isWorking.value = true;
  errorMessage.value = '';

  try {
    const submitted = await submitTeam(activityId.value, team.value.id);
    seedDraftsFromTeam(submitted);
    setSuccess('Team submitted.');
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to submit the team.';
  } finally {
    isWorking.value = false;
  }
}

function copyJoinToken() {
  if (!team.value?.join_token) return;

  uni.setClipboardData({
    data: team.value.join_token,
    success: () => {
      setSuccess('Join token copied.');
    },
  });
}

function openActivityDetail() {
  if (!activityId.value) return;

  uni.redirectTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${activityId.value}`,
  });
}

onLoad((query = {}) => {
  const safeQuery = expandSceneQuery(query as Record<string, unknown>);
  const parsedActivityId = Number(safeQuery.activityId ?? safeQuery.id ?? '');
  const parsedTrackId = Number(safeQuery.trackId ?? '');
  const parsedTeamId = Number(safeQuery.teamId ?? '');

  activityId.value = Number.isFinite(parsedActivityId) && parsedActivityId > 0 ? parsedActivityId : null;
  selectedTrackId.value = Number.isFinite(parsedTrackId) && parsedTrackId > 0 ? parsedTrackId : null;
  directTeamId.value = Number.isFinite(parsedTeamId) && parsedTeamId > 0 ? parsedTeamId : null;
  joinTokenInput.value = typeof safeQuery.joinToken === 'string' ? safeQuery.joinToken : '';
  void loadWorkspace();
});

onPullDownRefresh(() => {
  void loadWorkspace(true);
});
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <app-topbar
        :title="detail?.title || 'Team registration'"
        roleLabel="Student"
        navRole="student"
        :backFallback="APP_ROUTES.STUDENT_ACTIVITY_DETAIL"
      />

      <section-label pulse>Team Registration</section-label>
      <text class="ds-title">{{ detail?.title || 'Team workspace' }}</text>
      <text class="ds-subtitle">
        {{ selectedTrack ? `${selectedTrack.name} · ${teamSizeLabel}` : 'Create a team, join with a token, and keep submission details in one place.' }}
      </text>

      <state-banner
        v-if="errorMessage"
        tone="danger"
        title="Team workspace unavailable"
        :message="errorMessage"
      />

      <state-banner
        v-if="successMessage"
        tone="success"
        title="Saved"
        :message="successMessage"
      />

      <up-skeleton v-if="isLoading && !detail" rows="6" title :loading="true" />

      <template v-else-if="detail">
        <state-banner
          v-if="!teamModeTracks.length"
          tone="warning"
          title="No team-enabled tracks"
          message="This activity does not currently expose a team registration track."
        >
          <template #action>
            <app-button variant="secondary" size="md" :block="true" @click="openActivityDetail">
              Back to activity
            </app-button>
          </template>
        </state-banner>

        <template v-else>
          <app-card variant="elevated" padding="md">
            <view class="team-workspace__track-head">
              <view class="team-workspace__track-copy">
                <text class="team-workspace__section-title">Track</text>
                <text class="team-workspace__track-hint">Choose the team lane you want to manage.</text>
              </view>

              <view class="team-workspace__track-stats">
                <text class="team-workspace__track-stat">Approval {{ selectedTrack?.requires_approval ? 'required' : 'automatic' }}</text>
              </view>
            </view>

            <view class="team-workspace__track-list">
              <view
                v-for="track in teamModeTracks"
                :key="track.id"
                :class="['team-workspace__track-chip', selectedTrackId === track.id && 'team-workspace__track-chip--active', team && team.track_id !== track.id && 'team-workspace__track-chip--locked']"
                @click="!team ? (selectedTrackId = track.id) : undefined"
              >
                <text class="team-workspace__track-chip-title">{{ track.name }}</text>
                <text class="team-workspace__track-chip-meta">{{ track.team_size_min ?? 2 }}{{ track.team_size_max ? `-${track.team_size_max}` : '+' }}</text>
              </view>
            </view>
          </app-card>

          <state-banner
            v-if="team"
            :tone="teamStatusTone"
            :title="`Team ${teamStatusTitle}`"
            :message="teamStatusMessage"
          />

          <app-card v-if="team" variant="featured" padding="md">
            <view class="team-workspace__hero">
              <view class="team-workspace__hero-copy">
                <text class="team-workspace__section-title">{{ team.team_name }}</text>
                <text class="team-workspace__hero-meta">
                  {{ team.track_name || selectedTrack?.name || 'Track' }} · {{ team.total_members_including_leader }} members
                </text>
                <text class="team-workspace__hero-meta">
                  Updated {{ formatDateTime(team.updated_at) }}
                </text>
              </view>

              <view v-if="team.join_token" class="team-workspace__token-card">
                <text class="team-workspace__token-label">Join token</text>
                <text class="team-workspace__token-value">{{ team.join_token }}</text>
                <app-button variant="secondary" size="sm" :block="true" @click="copyJoinToken">
                  Copy token
                </app-button>
              </view>
            </view>
          </app-card>

          <template v-if="!team">
            <app-card variant="default" padding="md">
              <view class="team-workspace__panel">
                <view class="team-workspace__panel-head">
                  <text class="team-workspace__section-title">Create a team</text>
                  <text class="team-workspace__panel-note">Start the team as leader.</text>
                </view>

                <view class="team-workspace__field">
                  <text class="team-workspace__field-label">Team name</text>
                  <app-input
                    :modelValue="createTeamName"
                    :disabled="isWorking"
                    placeholder="e.g. Red Maple"
                    @update:modelValue="createTeamName = $event"
                  />
                </view>

                <questionnaire-form
                  v-if="selectedTrack && questionnaireHasQuestions(selectedTrack.team_questions_schema)"
                  :schema="selectedTrack.team_questions_schema"
                  :modelValue="teamAnswerDraft"
                  :disabled="isWorking"
                  @update:modelValue="teamAnswerDraft = $event"
                />

                <app-button
                  variant="primary"
                  size="md"
                  :block="true"
                  :loading="isWorking"
                  :disabled="!canCreateTeam"
                  @click="handleCreateTeam"
                >
                  Create team
                </app-button>
              </view>
            </app-card>

            <app-card variant="default" padding="md">
              <view class="team-workspace__panel">
                <view class="team-workspace__panel-head">
                  <text class="team-workspace__section-title">Join with a token</text>
                  <text class="team-workspace__panel-note">Use the code from your team leader.</text>
                </view>

                <view class="team-workspace__field">
                  <text class="team-workspace__field-label">Join token</text>
                  <app-input
                    :modelValue="joinTokenInput"
                    :disabled="isWorking"
                    placeholder="Paste the token"
                    @update:modelValue="joinTokenInput = $event"
                  />
                </view>

                <questionnaire-form
                  v-if="selectedTrack && questionnaireHasQuestions(selectedTrack.member_questions_schema)"
                  :schema="selectedTrack.member_questions_schema"
                  :modelValue="memberAnswerDraft"
                  :disabled="isWorking"
                  @update:modelValue="memberAnswerDraft = $event"
                />

                <app-button
                  variant="secondary"
                  size="md"
                  :block="true"
                  :loading="isWorking"
                  :disabled="!canJoinTeam"
                  @click="handleJoinTeam"
                >
                  Join team
                </app-button>
              </view>
            </app-card>
          </template>

          <template v-else>
            <app-card
              v-if="selectedTrack && isLeader && questionnaireHasQuestions(selectedTrack.team_questions_schema)"
              variant="default"
              padding="md"
            >
              <view class="team-workspace__panel">
                <view class="team-workspace__panel-head">
                  <text class="team-workspace__section-title">Team answers</text>
                  <text class="team-workspace__panel-note">Leader-owned answers for this submission.</text>
                </view>

                <questionnaire-form
                  :schema="selectedTrack.team_questions_schema"
                  :modelValue="teamAnswerDraft"
                  :disabled="isWorking || team.status !== 'FORMING'"
                  @update:modelValue="teamAnswerDraft = $event"
                />

                <app-button
                  variant="secondary"
                  size="md"
                  :block="true"
                  :loading="isWorking"
                  :disabled="team.status !== 'FORMING'"
                  @click="handleSaveLeaderAnswers"
                >
                  Save team answers
                </app-button>
              </view>
            </app-card>

            <app-card
              v-if="selectedTrack && questionnaireHasQuestions(selectedTrack.member_questions_schema)"
              variant="default"
              padding="md"
            >
              <view class="team-workspace__panel">
                <view class="team-workspace__panel-head">
                  <text class="team-workspace__section-title">My answers</text>
                  <text class="team-workspace__panel-note">Your personal member answers for this team.</text>
                </view>

                <questionnaire-form
                  :schema="selectedTrack.member_questions_schema"
                  :modelValue="memberAnswerDraft"
                  :disabled="isWorking || team.status !== 'FORMING'"
                  @update:modelValue="memberAnswerDraft = $event"
                />

                <app-button
                  variant="secondary"
                  size="md"
                  :block="true"
                  :loading="isWorking"
                  :disabled="team.status !== 'FORMING'"
                  @click="handleSaveMemberAnswers"
                >
                  Save my answers
                </app-button>
              </view>
            </app-card>

            <app-card variant="default" padding="md">
              <view class="team-workspace__panel">
                <view class="team-workspace__panel-head">
                  <text class="team-workspace__section-title">Members</text>
                  <text class="team-workspace__panel-note">Keep the roster aligned before submission.</text>
                </view>

                <view class="team-workspace__members">
                  <view v-for="member in team.members" :key="member.id" class="team-workspace__member-card">
                    <view class="team-workspace__member-top">
                      <view class="team-workspace__member-copy">
                        <text class="team-workspace__member-name">{{ member.student_name || 'Member' }}</text>
                        <text class="team-workspace__member-meta">
                          {{ member.student_university_id || 'University ID pending' }} · {{ member.student_department || 'Department pending' }}
                        </text>
                      </view>
                      <text class="team-workspace__member-status">{{ member.status }}</text>
                    </view>
                  </view>
                </view>

                <app-button
                  v-if="isLeader"
                  variant="primary"
                  size="md"
                  :block="true"
                  :loading="isWorking"
                  :disabled="team.status !== 'FORMING'"
                  @click="handleSubmitTeam"
                >
                  Submit team
                </app-button>
              </view>
            </app-card>
          </template>
        </template>
      </template>
    </view>

    <app-bottom-nav roleLabel="Student" navRole="student" />
  </view>
</template>

<style scoped>
.team-workspace__section-title {
  font-size: 32rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.team-workspace__track-head,
.team-workspace__panel-head,
.team-workspace__member-top,
.team-workspace__hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 18rpx;
}

.team-workspace__track-copy,
.team-workspace__panel,
.team-workspace__hero-copy,
.team-workspace__member-copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.team-workspace__track-hint,
.team-workspace__panel-note,
.team-workspace__hero-meta,
.team-workspace__member-meta {
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.team-workspace__track-stats,
.team-workspace__member-status {
  padding: 8rpx 14rpx;
  border-radius: 999rpx;
  background: rgba(220, 38, 38, 0.08);
  color: var(--ds-accent);
  font-size: 20rpx;
  font-family: var(--ds-font-mono);
}

.team-workspace__track-list,
.team-workspace__members {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.team-workspace__track-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
  padding: 22rpx 24rpx;
  border-radius: 22rpx;
  border: 2rpx solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.76);
}

.team-workspace__track-chip--active {
  border-color: rgba(220, 38, 38, 0.22);
  background: rgba(220, 38, 38, 0.06);
}

.team-workspace__track-chip--locked {
  opacity: 0.55;
}

.team-workspace__track-chip-title {
  font-size: 27rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.team-workspace__track-chip-meta {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
}

.team-workspace__field {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.team-workspace__field-label {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
  font-family: var(--ds-font-mono);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.team-workspace__token-card {
  min-width: 220rpx;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 18rpx;
  border-radius: 22rpx;
  border: 2rpx solid rgba(220, 38, 38, 0.18);
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
  box-shadow: var(--ds-shadow-accent);
}

.team-workspace__token-label {
  font-size: 20rpx;
  color: rgba(255, 255, 255, 0.78);
  font-family: var(--ds-font-mono);
  text-transform: uppercase;
}

.team-workspace__token-value {
  font-size: 28rpx;
  font-weight: 700;
  color: #ffffff;
}

.team-workspace__member-card {
  padding: 20rpx 22rpx;
  border-radius: 20rpx;
  border: 2rpx solid rgba(15, 23, 42, 0.06);
  background: rgba(248, 250, 252, 0.76);
}

.team-workspace__member-name {
  font-size: 27rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

@media (max-width: 720px) {
  .team-workspace__track-head,
  .team-workspace__panel-head,
  .team-workspace__hero,
  .team-workspace__member-top {
    flex-direction: column;
  }

  .team-workspace__token-card {
    width: 100%;
  }
}
</style>
