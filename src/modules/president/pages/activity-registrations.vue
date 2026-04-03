<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import {
  approvePendingRegistration,
  approveTeam,
  cancelActivityRegistration,
  getActivityRegistrations,
  listPendingRegistrations,
  listPendingTeams,
  listRegistrationTracks,
  rejectPendingRegistration,
  rejectTeam,
} from '@/app/data/api/activities.api';
import { formatDateTime } from '@/app/core/utils/formatters';
import type {
  ActivityRegistrationsResponse,
  PendingRegistrationsResponse,
  RegistrationTrack,
  TeamListResponse,
} from '@/app/data/models/activity.models';

type TabKey = 'confirmed' | 'waitlist' | 'pending' | 'teams';
type ReviewMode = 'approve-registration' | 'reject-registration' | 'approve-team' | 'reject-team' | null;

const activityId = ref<number | null>(null);
const registrations = ref<ActivityRegistrationsResponse | null>(null);
const pendingRegistrations = ref<PendingRegistrationsResponse | null>(null);
const pendingTeams = ref<TeamListResponse | null>(null);
const tracks = ref<RegistrationTrack[]>([]);
const activeTab = ref<TabKey>('confirmed');
const selectedTrackId = ref<number | null>(null);
const isLoading = ref(false);
const isSubmitting = ref(false);
const errorMessage = ref('');
const successMessage = ref('');
const cancellationReason = ref('Removed by organizer');
const reviewMode = ref<ReviewMode>(null);
const reviewTargetId = ref<number | null>(null);
const reviewText = ref('');

const trackFilters = computed(() => [
  { id: null as number | null, label: 'All tracks' },
  ...tracks.value.map((track) => ({ id: track.id, label: track.name })),
]);
const reviewTitle = computed(() => {
  if (reviewMode.value === 'approve-registration') return 'Approve registration';
  if (reviewMode.value === 'reject-registration') return 'Reject registration';
  if (reviewMode.value === 'approve-team') return 'Approve team';
  if (reviewMode.value === 'reject-team') return 'Reject team';
  return 'Review';
});
const reviewButtonLabel = computed(() => {
  if (reviewMode.value?.startsWith('approve')) return 'Approve';
  return 'Reject';
});
const needsReviewReason = computed(() => reviewMode.value?.startsWith('reject') ?? false);
const canSubmitReview = computed(() =>
  reviewTargetId.value !== null
  && !isSubmitting.value
  && (!needsReviewReason.value || reviewText.value.trim().length >= 3),
);

function setSuccess(message: string) {
  successMessage.value = message;
  setTimeout(() => {
    if (successMessage.value === message) {
      successMessage.value = '';
    }
  }, 3000);
}

function formatAnswerPreview(answers: Record<string, unknown>) {
  const entries = Object.entries(answers);
  if (!entries.length) return 'No answers submitted.';

  return entries.slice(0, 2).map(([key, value]) => {
    if (Array.isArray(value)) {
      return `${key}: ${value.join(', ')}`;
    }

    return `${key}: ${String(value)}`;
  }).join(' · ');
}

async function loadRegistrations(stopRefresh = false) {
  if (!activityId.value || isLoading.value) {
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    const [registrationsResponse, pendingResponse, pendingTeamsResponse, trackResponse] = await Promise.all([
      getActivityRegistrations(activityId.value),
      listPendingRegistrations(activityId.value, selectedTrackId.value),
      listPendingTeams(activityId.value, selectedTrackId.value),
      listRegistrationTracks(activityId.value, true),
    ]);

    registrations.value = registrationsResponse;
    pendingRegistrations.value = pendingResponse;
    pendingTeams.value = pendingTeamsResponse;
    tracks.value = trackResponse;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load registrations.';
  } finally {
    isLoading.value = false;
    if (stopRefresh) {
      uni.stopPullDownRefresh();
    }
  }
}

async function cancelRegistration(studentId: number) {
  if (!activityId.value) return;

  try {
    await cancelActivityRegistration(activityId.value, studentId, {
      reason: cancellationReason.value || 'Removed by organizer',
    });
    setSuccess('Registration cancelled.');
    await loadRegistrations();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Cancellation failed.';
  }
}

function openReview(mode: Exclude<ReviewMode, null>, targetId: number) {
  reviewMode.value = mode;
  reviewTargetId.value = targetId;
  reviewText.value = '';
}

function closeReview() {
  reviewMode.value = null;
  reviewTargetId.value = null;
  reviewText.value = '';
}

async function submitReview() {
  if (!activityId.value || reviewTargetId.value === null || !reviewMode.value || !canSubmitReview.value) {
    return;
  }

  isSubmitting.value = true;
  errorMessage.value = '';

  try {
    if (reviewMode.value === 'approve-registration') {
      await approvePendingRegistration(activityId.value, reviewTargetId.value, {
        note: reviewText.value.trim() || null,
      });
      setSuccess('Registration approved.');
    } else if (reviewMode.value === 'reject-registration') {
      await rejectPendingRegistration(activityId.value, reviewTargetId.value, {
        reason: reviewText.value.trim(),
      });
      setSuccess('Registration rejected.');
    } else if (reviewMode.value === 'approve-team') {
      await approveTeam(activityId.value, reviewTargetId.value, {
        note: reviewText.value.trim() || null,
      });
      setSuccess('Team approved.');
    } else if (reviewMode.value === 'reject-team') {
      await rejectTeam(activityId.value, reviewTargetId.value, {
        reason: reviewText.value.trim(),
      });
      setSuccess('Team rejected.');
    }

    closeReview();
    await loadRegistrations();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to complete the review action.';
  } finally {
    isSubmitting.value = false;
  }
}

watch(selectedTrackId, () => {
  if (activityId.value) {
    void loadRegistrations();
  }
});

onLoad((query) => {
  const parsedId = Number(query?.activityId ?? '');
  activityId.value = Number.isFinite(parsedId) && parsedId > 0 ? parsedId : null;
  void loadRegistrations();
});

onPullDownRefresh(() => {
  void loadRegistrations(true);
});
</script>

<template>
  <role-shell title="Registrations" subtitle="Review confirmed seats, pending applications, and team submissions in one place." roleLabel="President">
    <state-banner v-if="errorMessage" tone="danger" title="Roster unavailable" :message="errorMessage" />
    <state-banner v-if="successMessage" tone="success" title="Updated" :message="successMessage" />

    <app-card v-if="registrations" variant="featured" padding="md" class="president-hero">
      <view class="president-hero__content">
        <view class="president-hero__eyebrow">
          <view class="president-hero__eyebrow-dot" />
          <text>{{ registrations.activity_title }}</text>
        </view>
        <view class="ds-page-stack">
          <text class="president-hero__title">Keep the roster clear before attendance begins.</text>
          <text class="president-hero__subtitle">Track direct registrations, waitlist movement, individual approvals, and team reviews without switching contexts.</text>
        </view>
        <view class="president-hero__stats">
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Registered</text>
            <text class="president-hero__stat-value">{{ registrations.registered_count }}</text>
          </view>
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Pending</text>
            <text class="president-hero__stat-value">{{ pendingRegistrations?.total_pending ?? 0 }}</text>
          </view>
          <view class="president-hero__stat">
            <text class="president-hero__stat-label">Teams</text>
            <text class="president-hero__stat-value">{{ pendingTeams?.total ?? 0 }}</text>
          </view>
        </view>
      </view>
    </app-card>

    <app-card variant="elevated" padding="md">
      <view class="registrations__toolbar">
        <view class="ds-chip-row">
          <view
            v-for="tab in ['confirmed', 'waitlist', 'pending', 'teams']"
            :key="tab"
            class="ds-chip"
            :style="activeTab === tab ? 'background:#DC2626;color:#fff;border-color:#DC2626;' : ''"
            @click="activeTab = tab as TabKey"
          >
            <text>{{ tab }}</text>
          </view>
        </view>

        <view class="ds-chip-row">
          <view
            v-for="track in trackFilters"
            :key="track.id ?? 'all'"
            class="ds-chip"
            :style="selectedTrackId === track.id ? 'background:rgba(220,38,38,0.12);border-color:rgba(220,38,38,0.22);color:#b91c1c;' : ''"
            @click="selectedTrackId = track.id"
          >
            <text>{{ track.label }}</text>
          </view>
        </view>
      </view>
    </app-card>

    <app-card variant="default" padding="md">
      <view class="president-panel">
        <view class="president-panel__title-wrap">
          <view class="president-panel__icon">
            <up-icon name="close" size="22" color="currentColor" />
          </view>
          <view>
            <text class="president-panel__title">Cancellation reason</text>
            <text class="president-panel__text">Used when removing a confirmed registration.</text>
          </view>
        </view>
        <app-input :modelValue="cancellationReason" @update:modelValue="cancellationReason = $event" placeholder="Reason shown in organizer records" />
      </view>
    </app-card>

    <up-skeleton v-if="isLoading && !registrations" rows="6" title :loading="true" />

    <template v-else-if="registrations">
      <app-card v-if="activeTab === 'confirmed'" variant="default" padding="md">
        <view class="president-panel">
          <view class="president-panel__title-wrap">
            <view class="president-panel__icon">
              <up-icon name="checkbox-mark" size="22" color="currentColor" />
            </view>
            <view>
              <text class="president-panel__title">Confirmed registrations</text>
              <text class="president-panel__text">Cancel only when the seat should be reopened.</text>
            </view>
          </view>

          <empty-state v-if="!registrations.registrations.length" title="No confirmed registrations" />
          <view v-else class="president-list">
            <app-card v-for="registration in registrations.registrations" :key="registration.id" variant="default" padding="md">
              <view class="president-list-card">
                <view class="president-list-card__title-row">
                  <text class="president-list-card__title">{{ registration.student_name }}</text>
                  <text class="president-badge president-badge--success">{{ registration.status }}</text>
                </view>
                <text class="president-list-card__caption">
                  {{ registration.student_university_id }} · {{ registration.student_department }} · {{ registration.track_name || 'Default track' }}
                </text>
                <text class="president-list-card__caption">Joined {{ formatDateTime(registration.registered_at) }}</text>
                <app-button
                  variant="secondary"
                  size="sm"
                  :block="true"
                  @click="cancelRegistration(registration.student_id)"
                >
                  Cancel registration
                </app-button>
              </view>
            </app-card>
          </view>
        </view>
      </app-card>

      <app-card v-else-if="activeTab === 'waitlist'" variant="default" padding="md">
        <view class="president-panel">
          <view class="president-panel__title-wrap">
            <view class="president-panel__icon">
              <up-icon name="clock" size="22" color="currentColor" />
            </view>
            <view>
              <text class="president-panel__title">Waitlist</text>
              <text class="president-panel__text">Track queue order before increasing capacity.</text>
            </view>
          </view>

          <empty-state v-if="!registrations.waitlist_entries.length" title="No waitlist entries" />
          <view v-else class="president-list">
            <app-card v-for="entry in registrations.waitlist_entries" :key="entry.id" variant="default" padding="md">
              <view class="president-list-card">
                <view class="president-list-card__title-row">
                  <text class="president-list-card__title">#{{ entry.position }} · {{ entry.student_name }}</text>
                  <text class="president-badge president-badge--warning">{{ entry.status }}</text>
                </view>
                <text class="president-list-card__caption">
                  {{ entry.student_university_id }} · {{ entry.student_department }} · Joined {{ formatDateTime(entry.joined_at) }}
                </text>
              </view>
            </app-card>
          </view>
        </view>
      </app-card>

      <app-card v-else-if="activeTab === 'pending'" variant="default" padding="md">
        <view class="president-panel">
          <view class="president-panel__title-wrap">
            <view class="president-panel__icon">
              <up-icon name="edit-pen" size="22" color="currentColor" />
            </view>
            <view>
              <text class="president-panel__title">Pending applications</text>
              <text class="president-panel__text">Review questionnaire answers before approving seats.</text>
            </view>
          </view>

          <empty-state v-if="!(pendingRegistrations?.items.length)" title="No pending registrations" />
          <view v-else class="president-list">
            <app-card v-for="entry in pendingRegistrations?.items" :key="entry.registration_id" variant="default" padding="md">
              <view class="president-list-card">
                <view class="president-list-card__title-row">
                  <text class="president-list-card__title">{{ entry.student_name }}</text>
                  <text class="president-badge president-badge--warning">{{ entry.track_name }}</text>
                </view>
                <text class="president-list-card__caption">
                  {{ entry.student_university_id || 'Student ID pending' }} · {{ entry.student_department }} · Submitted {{ formatDateTime(entry.submitted_at) }}
                </text>
                <text class="registrations__answer-preview">{{ formatAnswerPreview(entry.answers) }}</text>
                <view class="registrations__action-row">
                  <app-button variant="secondary" size="sm" @click="openReview('approve-registration', entry.registration_id)">
                    Approve
                  </app-button>
                  <app-button variant="ghost" size="sm" @click="openReview('reject-registration', entry.registration_id)">
                    Reject
                  </app-button>
                </view>
              </view>
            </app-card>
          </view>
        </view>
      </app-card>

      <app-card v-else variant="default" padding="md">
        <view class="president-panel">
          <view class="president-panel__title-wrap">
            <view class="president-panel__icon">
              <up-icon name="account" size="22" color="currentColor" />
            </view>
            <view>
              <text class="president-panel__title">Pending teams</text>
              <text class="president-panel__text">Approve or reject the submitted team package as one decision.</text>
            </view>
          </view>

          <empty-state v-if="!(pendingTeams?.items.length)" title="No pending teams" />
          <view v-else class="president-list">
            <app-card v-for="team in pendingTeams?.items" :key="team.id" variant="default" padding="md">
              <view class="president-list-card">
                <view class="president-list-card__title-row">
                  <text class="president-list-card__title">{{ team.team_name }}</text>
                  <text class="president-badge president-badge--warning">{{ team.track_name || 'Track' }}</text>
                </view>
                <text class="president-list-card__caption">
                  Leader {{ team.leader_name || 'Unknown' }} · {{ team.total_members_including_leader }} members · Submitted {{ formatDateTime(team.submitted_at) }}
                </text>
                <text class="registrations__answer-preview">
                  {{ formatAnswerPreview(team.team_answers || {}) }}
                </text>
                <view class="registrations__action-row">
                  <app-button variant="secondary" size="sm" @click="openReview('approve-team', team.id)">
                    Approve
                  </app-button>
                  <app-button variant="ghost" size="sm" @click="openReview('reject-team', team.id)">
                    Reject
                  </app-button>
                </view>
              </view>
            </app-card>
          </view>
        </view>
      </app-card>
    </template>

    <view v-if="reviewMode" class="registrations__modal-backdrop" @click="closeReview">
      <view class="registrations__modal" @click.stop>
        <view class="registrations__modal-head">
          <text class="registrations__modal-title">{{ reviewTitle }}</text>
          <view class="registrations__modal-close" @click="closeReview">
            <up-icon name="close" size="16" color="var(--ds-muted-foreground)" />
          </view>
        </view>

        <view class="registrations__modal-body">
          <text class="registrations__modal-copy">
            {{ needsReviewReason ? 'Add a clear reason so the student can understand the decision.' : 'Optional note for your internal record or context to the student.' }}
          </text>

          <app-textarea
            :modelValue="reviewText"
            :disabled="isSubmitting"
            :placeholder="needsReviewReason ? 'Reason for rejection' : 'Optional approval note'"
            :maxlength="500"
            @update:modelValue="reviewText = $event"
          />

          <app-button
            variant="primary"
            size="md"
            :block="true"
            :loading="isSubmitting"
            :disabled="!canSubmitReview"
            @click="submitReview"
          >
            {{ reviewButtonLabel }}
          </app-button>
        </view>
      </view>
    </view>
  </role-shell>
</template>

<style scoped>
.registrations__toolbar {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.registrations__answer-preview {
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.registrations__action-row {
  display: flex;
  gap: 12rpx;
  flex-wrap: wrap;
}

.registrations__modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.42);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 40;
  padding: 24rpx;
}

.registrations__modal {
  width: 100%;
  max-width: 760rpx;
  border-radius: 32rpx;
  background: #ffffff;
  padding: 28rpx;
  box-shadow: 0 20rpx 44rpx rgba(15, 23, 42, 0.16);
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.registrations__modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.registrations__modal-title {
  font-size: 34rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.registrations__modal-close {
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  background: rgba(241, 245, 249, 0.95);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.registrations__modal-body {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.registrations__modal-copy {
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}
</style>
