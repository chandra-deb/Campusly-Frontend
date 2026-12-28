<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import {
  getActivityDetailForStudent,
  leaveWaitlist,
  registerForActivity,
  withdrawFromActivity,
  getRegistrationQuestionnaire,
} from '@/app/data/api/activities.api';
import { ApiError } from '@/app/data/api/http.client';
import { extractBlockReason } from '@/app/data/models/student-blocks.models';
import type {
  ActivityDetailWithStatus,
  ActivitySession,
  ActivityRegistrationState,
  OtherActiveRoleInfo,
  RelatedRoleSummary,
  StudentRegistrationStatus,
  RegistrationStatusActions,
  UserRegistrationState,
} from '@/app/data/models/activity.models';
import {
  extractActivityErrorCode,
  extractActivityErrorDetails,
  extractActivityErrorMessage,
} from '@/app/data/models/activity.models';
import {
  effectiveRoleLabel,
  resolveClusterRoles,
  roleEligibleSessionsLabel,
  roleModeLabel,
} from '@/app/data/models/activity-roles';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import { getStoredUserEmail } from '@/app/core/services/token.service';
import { ACADEMIC_LEVEL_LABELS, priorityAllocationPhase, registrationResultState } from '@/app/core/utils/priority-registration';
import ApplicationFormModal from '../components/application-form-modal.vue';
import TeamRegistrationPanel from '../components/team-registration-panel.vue';
import type { MyTeam } from '@/app/data/models/team.models';
import { getPublicWebOrigin } from '@/app/core/services/public-web-origin.service';
import type { ChatConversation } from '@/modules/chat/models/chat.types';

const authStore = useAuthStore();

const activityId = ref<number | null>(null);
const inviteToken = ref('');
const inviteActivityId = ref<number | null>(null);
const isLoading = ref(true);
const isActionLoading = ref(false);
const errorMessage = ref('');
const detail = ref<ActivityDetailWithStatus | null>(null);
const showApplicationModal = ref(false);
const teamState = ref<MyTeam | null>(null);
const isReadOnlyModal = ref(false);
const selectedRoleId = ref<number | null>(null);
const isRoleSwitching = ref(false);
const roleSwitchError = ref('');
const errorOtherActiveRole = ref<OtherActiveRoleInfo | null>(null);
const cancelledFromEvent = ref(false);
const showRolePicker = ref(false);
const rolePickerSelectedId = ref<number | null>(null);

const clockNow = ref(Date.now());
const isPriorityApplication = computed(() => registrationStatus.value?.user_state === 'PENDING_PRIORITY');

function inviteTokenFor(targetId: number): string {
  return inviteToken.value && inviteActivityId.value === targetId ? inviteToken.value : '';
}

const registrationStatus = computed(() => detail.value?.registration_status ?? null);

const clusterRoles = computed<RelatedRoleSummary[]>(() =>
  detail.value ? resolveClusterRoles(detail.value) : [],
);
const isMultiRoleEvent = computed(() => clusterRoles.value.length > 1);
const hasActiveRole = computed(() => !isMultiRoleEvent.value || selectedRoleId.value !== null);
const roleSpecificDescription = computed(() => {
  const current = detail.value;
  if (!current || !hasActiveRole.value) return '';
  if (current.parent_activity_id == null && !current.parent_summary) return '';
  const description = current.description?.trim() ?? '';
  if (!description) return '';
  const shared = sharedEventHeader.value.description?.trim() ?? '';
  return description === shared ? '' : description;
});
const activeRoleId = computed<number | null>(() => {
  if (isMultiRoleEvent.value) return selectedRoleId.value;
  return detail.value?.id ?? selectedRoleId.value ?? null;
});
const activeRole = computed(() =>
  clusterRoles.value.find((role) => role.id === activeRoleId.value) ?? null,
);
const activeRoleLabel = computed(() => {
  if (!hasActiveRole.value) return '';
  const current = detail.value;
  if (!current) return '';
  const explicit = current.role_label?.trim();
  if (explicit) return explicit;
  if (current.parent_activity_id != null || isMultiRoleEvent.value) {
    return activeRole.value?.role_label || effectiveRoleLabel(null);
  }
  return '';
});
const activeRoleMode = computed(() => {
  if (!hasActiveRole.value) return '';
  const role = activeRole.value;
  if (role) return roleModeLabel(role);
  if (detail.value?.entry_mode === 'WALK_IN') return 'Walk-in';
  if (detail.value?.registration_mode === 'TEAM') return 'Team';
  return 'Individual';
});
const roleChoiceSubtext = computed(() => {
  if (hasActiveRole.value) return '';
  const total = clusterRoles.value.length;
  const hasWalkIn = clusterRoles.value.some((role) => role.entry_mode === 'WALK_IN');
  return `${total} role${total === 1 ? '' : 's'} available${hasWalkIn ? ' · Walk-in available' : ''}`;
});
const hasInviteToken = computed(() =>
  hasActiveRole.value &&
  Boolean(inviteToken.value) &&
  inviteActivityId.value === detail.value?.id,
);
const sharedEventHeader = computed(() => {
  const current = detail.value;
  if (!current) return { title: '', description: null as string | null };
  const parent = current.parent_summary;
  return {
    title: parent?.title?.trim() || current.title,
    description: parent?.description ?? current.description ?? null,
  };
});
const isTeamRole = computed(() =>
  hasActiveRole.value && (
    activeRole.value?.registration_mode === 'TEAM' || detail.value?.registration_mode === 'TEAM'
  ),
);
const isTeamActivity = isTeamRole;
const isWalkInRole = computed(() =>
  hasActiveRole.value && (
    activeRole.value?.entry_mode === 'WALK_IN' || detail.value?.entry_mode === 'WALK_IN'
  ),
);
const isWalkInCheckInState = computed(() =>
  isWalkInRole.value && registrationStatus.value?.user_state === 'NOT_REGISTERED',
);
const showStickyCta = computed(() =>
  Boolean(detail.value) && !isWalkInCheckInState.value && !isTeamRole.value,
);
const teamCapacityLimit = computed(() =>
  detail.value?.max_teams ?? activeRole.value?.max_teams ?? null,
);
const teamConfirmedCount = computed(() =>
  detail.value?.confirmed_team_count ?? activeRole.value?.confirmed_team_count ?? 0,
);
const teamSizeText = computed(() => {
  const min = detail.value?.team_size_min;
  const max = detail.value?.team_size_max;
  const size = min && max ? `${min}–${max} members` : 'Team roster';
  const graceSeconds = detail.value?.team_grace_seconds;
  const grace = graceSeconds && graceSeconds > 0
    ? `${Math.max(1, Math.round(graceSeconds / 60))} min grace`
    : '';
  return [size, grace].filter(Boolean).join(' · ');
});
const isRegistrationClosed = computed(() =>
  registrationStatus.value?.activity_state === 'REGISTRATION_CLOSED' ||
  registrationStatus.value?.activity_state === 'ACTIVITY_ENDED' ||
  Boolean(detail.value?.registration_close && clockNow.value >= Date.parse(detail.value.registration_close)),
);
const teamStatusCard = computed(() => {
  const team = teamState.value?.team;
  if (team) {
    const statuses = {
      CONFIRMED: { title: 'Team confirmed', message: 'Your team has a confirmed place.', tone: 'success' },
      GRACE: { title: 'Your team needs members', message: 'Add members before the grace period ends to keep your place.', tone: 'warning' },
      WAITLISTED: {
        title: 'Team waitlisted',
        message: `Waiting team #${team.queue_position ?? '—'}. ${team.promotion_eligible ? 'Eligible for the next available place.' : 'Add members to become eligible.'}`,
        tone: 'warning',
      },
      WITHDRAWN: { title: 'Team withdrawn', message: 'Your team registration has ended.', tone: 'neutral' },
      CANCELLED: { title: 'Team cancelled', message: 'Your team registration has ended.', tone: 'neutral' },
      EXPIRED: { title: 'Team expired', message: 'Your team registration has ended.', tone: 'neutral' },
    };
    const status = statuses[team.status];
    return { ...status, message: `${team.name} · ${team.member_count} members. ${status.message}` };
  }
  if (isRegistrationClosed.value) {
    return { title: 'Registration closed', message: 'The registration period has ended.', tone: 'neutral' };
  }
  if (!teamState.value) {
    return { title: 'Team registration', message: 'Open team registration to view your status.', tone: 'info' };
  }
  return {
    title: teamState.value.can_create_team ? 'Register as a team' : 'Team registration unavailable',
    message: teamState.value.can_create_team
      ? 'Create a team and choose your members to register together.'
      : 'Team registration is not currently available.',
    tone: 'info',
  };
});
watchEffect((onCleanup) => {
  if (!isTeamRole.value || !detail.value?.registration_close) return;
  const remaining = Date.parse(detail.value.registration_close) - clockNow.value;
  if (!Number.isFinite(remaining) || remaining <= 0) return;
  const timer = setTimeout(() => {
    clockNow.value = Date.now();
  }, Math.min(remaining, 2_147_483_647));
  onCleanup(() => clearTimeout(timer));
});
const ACTIVE_ROLE_USER_STATES = new Set<UserRegistrationState>([
  'REGISTERED',
  'WAITLISTED',
  'PENDING_APPROVAL',
  'PENDING_PRIORITY',
]);
const inferredActiveRoleId = computed<number | null>(() => {
  const status = registrationStatus.value;
  if (!status) return null;
  if (status.other_active_role?.activity_id) return status.other_active_role.activity_id;
  if (ACTIVE_ROLE_USER_STATES.has(status.user_state)) return detail.value?.id ?? null;
  return null;
});
const otherActiveRole = computed<OtherActiveRoleInfo | null>(() => {
  const role = errorOtherActiveRole.value ?? registrationStatus.value?.other_active_role ?? null;
  if (!role) return null;
  if (detail.value && role.activity_id === detail.value.id) return null;
  return role;
});
const showCancelledFromEventNotice = computed(() => cancelledFromEvent.value);

const isRegistrationOpen = computed(() =>
  registrationStatus.value?.activity_state === 'REGISTRATION_OPEN',
);

const isRegistered = computed(() => registrationStatus.value?.user_state === 'REGISTERED');

const isReviewer = computed(() => {
  const email = getStoredUserEmail();
  if (!email || !detail.value?.reviewer_emails) return false;
  return detail.value.reviewer_emails.includes(email);
});

const isWaitlisted = computed(() => registrationStatus.value?.user_state === 'WAITLISTED');

const isPending = computed(() => Boolean(registrationStatus.value?.is_pending));

const canRegister = computed(() => Boolean(registrationStatus.value?.actions.can_register));

const canWithdraw = computed(() => Boolean(registrationStatus.value?.actions.can_withdraw));

const canJoinWaitlist = computed(() => Boolean(registrationStatus.value?.actions.can_join_waitlist));

const canLeaveWaitlist = computed(() => Boolean(registrationStatus.value?.actions.can_leave_waitlist));

const requiresApproval = computed(() => Boolean(detail.value?.requires_approval));
const questionnaireSchema = computed(() => detail.value?.questionnaire_schema ?? null);
const existingAnswers = ref<Record<string, unknown> | null>(null);
const isApplicationRejected = computed(() => registrationStatus.value?.user_state === 'REJECTED');
const isApplicationPending = computed(() => registrationStatus.value?.user_state === 'PENDING_APPROVAL');
const canApply = computed(() => Boolean(registrationStatus.value?.actions.can_apply));

// Blocks only affect NEW registrations; students who already hold a state never see the banner.
const blockReason = computed(() => {
  const status = registrationStatus.value;
  if (!status || status.user_state !== 'NOT_REGISTERED') return null;
  return status.block_reason || null;
});
const canViewApplication = computed(() =>
    requiresApproval.value && isApplicationPending.value,
);

const hasSubmittedQuestionnaire = computed(() =>
  registrationStatus.value &&
  registrationStatus.value.user_state !== 'NOT_REGISTERED' &&
  (questionnaireSchema.value?.questions?.length ?? 0) > 0
);

const waitlistPosition = computed(() => registrationStatus.value?.waitlist_position ?? null);

const withdrawalDeadline = computed(() => registrationStatus.value?.deadlines.withdrawal_deadline ?? null);

const priorityFinalizationText = computed(() => {
  const status = registrationStatus.value;
  if (!status) return '';
  const phase = priorityAllocationPhase(status, clockNow.value);
  if (phase === 'finalized') {
    return status.priority_finalized_at
      ? `Allocation completed ${formatDateTime(status.priority_finalized_at)}`
      : 'Allocation completed';
  }
  if (phase === 'scheduled') return `Allocation scheduled for ${formatDateTime(status.final_position_at)}`;
  return isPriorityApplication.value
    ? 'Awaiting allocation. Results will appear after allocation completes.'
    : '';
});

const isBeforeRegistrationOpen = computed(() => {
  const openAt = detail.value?.registration_open;

  if (!openAt) {
    return false;
  }

  const opensAt = Date.parse(openAt);
  if (Number.isNaN(opensAt)) {
    return false;
  }

  return clockNow.value < opensAt;
});

const registrationOpenTime = computed(() => {
  const openAt = detail.value?.registration_open;
  if (!openAt) return null;
  return formatDateTimeMedium(openAt);
});

const registrationCloseTime = computed(() => {
  const closeAt = detail.value?.registration_close;
  if (!closeAt) return null;
  return formatDateTimeMedium(closeAt);
});

const activityHasEnded = computed(() => {
  const now = Date.now();
  const endAt = detail.value?.end_date;
  if (endAt) {
    const endTime = Date.parse(endAt);
    if (!Number.isNaN(endTime) && now > endTime) {
      return true;
    }
  }

  const sessions = detail.value?.sessions ?? [];
  return sessions.length > 0 && sessions.every((session) => {
    const endTime = Date.parse(session.end_time);
    return !Number.isNaN(endTime) && now > endTime;
  });
});

const isCompleted = computed(() =>
  registrationStatus.value?.user_state === 'REGISTERED' &&
  registrationStatus.value?.activity_state === 'ACTIVITY_ENDED',
);

const isActivityActive = computed(() => !activityHasEnded.value && !isCompleted.value);

const nextSession = computed(() => {
  const sessions = detail.value?.sessions ?? [];
  const now = Date.now();

  const future = sessions
    .filter((session) => Date.parse(session.end_time) > now)
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));

  return future[0] ?? null;
});

const hasOngoingSession = computed(() => {
  const sessions = detail.value?.sessions ?? [];
  const now = Date.now();

  return sessions.some((session) => {
    const start = Date.parse(session.start_time);
    const end = Date.parse(session.end_time);

    if (Number.isNaN(start) || Number.isNaN(end)) {
      return false;
    }

    return now >= start && now <= end;
  });
});

const nextUpcomingSession = computed(() => {
  const sessions = detail.value?.sessions ?? [];
  const now = Date.now();

  const future = sessions
    .filter((session) => Date.parse(session.start_time) > now)
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));

  return future[0] ?? null;
});

const scheduleSessions = computed<ActivitySession[]>(() => {
  const current = detail.value;
  if (!current) return [];
  if (!hasActiveRole.value && current.cluster_sessions?.length) {
    return current.cluster_sessions;
  }
  return current.sessions ?? [];
});

const sortedSessions = computed(() => {
  const sessions = scheduleSessions.value;
  return [...sessions].sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time));
});

type CtaActionKind = 'team' | 'none' | 'choose_role' | 'register' | 'withdraw' | 'join_waitlist' | 'leave_waitlist' | 'apply' | 'view_application' | 'review_applications';

type CtaTone = 'green' | 'grey' | 'blueGrey' | 'red' | 'orange' | 'amber' | 'blue' | 'primary';

interface CtaInfo {
  tone: 'blue' | 'red' | 'orange';
  icon: string;
  line1: string;
  line2?: string;
}

interface CtaConfig {
  text: string;
  icon: string;
  tone: CtaTone;
  action: CtaActionKind;
  disabled: boolean;
  info: CtaInfo | null;
}

const ctaConfig = computed<CtaConfig>(() => {
  const status = registrationStatus.value;

  if (!hasActiveRole.value) {
    return {
      text: 'Choose Role',
      icon: 'list-dot',
      tone: 'primary',
      action: 'choose_role',
      disabled: false,
      info: null,
    };
  }

  if (isTeamRole.value) {
    // The inline TeamRegistrationPanel owns all team actions. Keep this
    // configuration truthful for any consumer instead of showing "Unavailable".
    return {
      text: 'Team Registration',
      icon: 'account-fill',
      tone: 'primary',
      action: 'team',
      disabled: false,
      info: null,
    };
  }

  if (!status) {
    return {
      text: 'Unavailable',
      icon: 'info-circle',
      tone: 'grey',
      action: 'none',
      disabled: true,
      info: null,
    };
  }

  if (isReviewer.value) {
    return {
      text: 'Review Applications',
      icon: 'list',
      tone: 'primary',
      action: 'review_applications',
      disabled: false,
      info: null,
    };
  }

  if (isCompleted.value) {
    return {
      text: 'Completed',
      icon: 'checkmark',
      tone: 'green',
      action: 'none',
      disabled: true,
      info: null,
    };
  }

  if (activityHasEnded.value) {
    return {
      text: 'Activity Ended',
      icon: 'calendar',
      tone: 'grey',
      action: 'none',
      disabled: true,
      info: null,
    };
  }

  if (blockReason.value) {
    return {
      text: 'Registration Blocked',
      icon: 'lock',
      tone: 'grey',
      action: 'none',
      disabled: true,
      info: null,
    };
  }

  if (cancelledFromEvent.value) {
    return {
      text: 'Registration Unavailable',
      icon: 'close-circle',
      tone: 'grey',
      action: 'none',
      disabled: true,
      info: null,
    };
  }

  if (isWalkInCheckInState.value) {
    return {
      text: 'Walk-in Check-In',
      icon: 'info-circle',
      tone: 'blue',
      action: 'none',
      disabled: true,
      info: {
        tone: 'blue',
        icon: 'info-circle',
        line1: 'No advance registration needed',
        line2: 'Check in at the attendance window during the session.',
      },
    };
  }

  if (isBeforeRegistrationOpen.value && !canApply.value) {
    return {
      text: 'Registration Opens Soon',
      icon: 'clock',
      tone: 'blueGrey',
      action: 'none',
      disabled: true,
      info: buildOpeningInfo(),
    };
  }

  if (canWithdraw.value) {
    return {
      text: 'Withdraw',
      icon: 'minus-circle',
      tone: 'red',
      action: 'withdraw',
      disabled: false,
      info: buildWithdrawalInfo(),
    };
  }

  if (isPriorityApplication.value) {
    return {
      text: 'Application pending allocation',
      icon: 'clock',
      tone: 'orange',
      action: 'none',
      disabled: true,
      info: null,
    };
  }

  if (status.user_state === 'NOT_SELECTED') {
    return { text: 'Not selected', icon: 'close-circle', tone: 'grey', action: 'none', disabled: true, info: null };
  }

  if (isRegistered.value && isPending.value) {
    return {
      text: 'Withdraw',
      icon: 'minus-circle',
      tone: 'red',
      action: 'none',
      disabled: true,
      info: buildWithdrawalInfo(),
    };
  }

  if (isRegistered.value && !canWithdraw.value) {
    if (hasOngoingSession.value) {
      return {
        text: 'Happening Now',
        icon: 'play-right-fill',
        tone: 'green',
        action: 'none',
        disabled: true,
        info: null,
      };
    }

    if (nextUpcomingSession.value) {
      return {
        text: 'Upcoming Session',
        icon: 'clock',
        tone: 'blue',
        action: 'none',
        disabled: true,
        info: buildUpcomingSessionInfo(nextUpcomingSession.value),
      };
    }

    return {
      text: 'Withdrawal Closed',
      icon: 'lock',
      tone: 'grey',
      action: 'none',
      disabled: true,
      info: null,
    };
  }

  if (canLeaveWaitlist.value) {
    return {
      text: 'Leave Waitlist',
      icon: 'minus-circle',
      tone: 'orange',
      action: 'leave_waitlist',
      disabled: false,
      info: buildWaitlistInfo(),
    };
  }

  if (isWaitlisted.value && isPending.value) {
    return {
      text: 'Leave Waitlist',
      icon: 'minus-circle',
      tone: 'orange',
      action: 'none',
      disabled: true,
      info: buildWaitlistInfo(),
    };
  }

  if (isWaitlisted.value && !canLeaveWaitlist.value) {
    if (hasOngoingSession.value) {
      return {
        text: 'Happening Now',
        icon: 'play-right-fill',
        tone: 'green',
        action: 'none',
        disabled: true,
        info: buildWaitlistInfo(),
      };
    }

    if (nextUpcomingSession.value) {
      return {
        text: 'Upcoming Session',
        icon: 'clock',
        tone: 'blue',
        action: 'none',
        disabled: true,
        info: buildSessionAndWaitlistInfo(nextUpcomingSession.value),
      };
    }

    return {
      text: 'Waitlist Locked',
      icon: 'lock',
      tone: 'grey',
      action: 'none',
      disabled: true,
      info: buildWaitlistInfo(),
    };
  }

  if (canApply.value) {
    return {
      text: 'Apply Now',
      icon: 'edit-pen',
      tone: 'primary',
      action: 'apply',
      disabled: false,
      info: null,
    };
  }

  if (requiresApproval.value && canViewApplication.value) {
    return {
      text: 'View Application',
      icon: 'file-text',
      tone: 'orange',
      action: 'view_application',
      disabled: false,
      info: null,
    };
  }

  if (requiresApproval.value && isApplicationRejected.value) {
    return {
      text: 'Not Selected',
      icon: 'close-circle',
      tone: 'grey',
      action: 'none',
      disabled: true,
      info: null,
    };
  }

  if (canJoinWaitlist.value) {
    return {
      text: hasInviteToken.value ? 'Join Waitlist with Priority' : 'Join Waitlist',
      icon: hasInviteToken.value ? 'star-fill' : 'plus-circle',
      tone: hasInviteToken.value ? 'amber' : 'orange',
      action: 'join_waitlist',
      disabled: false,
      info: null,
    };
  }

  if (canRegister.value) {
    return {
      text: detail.value?.is_priority_activity ? 'Apply for allocation' : hasInviteToken.value ? 'Register with Priority' : 'Register Now',
      icon: hasInviteToken.value ? 'star-fill' : 'checkmark',
      tone: hasInviteToken.value ? 'amber' : 'primary',
      action: 'register',
      disabled: false,
      info: null,
    };
  }

  return {
    text: getDisabledButtonLabel(status),
    icon: getDisabledIcon(getDisabledButtonLabel(status)),
    tone: 'grey',
    action: 'none',
    disabled: true,
    info: null,
  };
});

const isCtaDisabled = computed(() => ctaConfig.value.disabled || isActionLoading.value);

const ctaButtonStyle = computed(() => ({
  height: '96rpx',
  borderRadius: '24rpx',
  border: '0',
  fontSize: '30rpx',
  fontWeight: '700',
  color: '#ffffff',
  background: ctaToneColor(ctaConfig.value.tone),
  opacity: isCtaDisabled.value ? '0.68' : '1',
}));

const statusCard = computed(() => {
  const status = registrationStatus.value;

  if (isTeamRole.value) return teamStatusCard.value;

  if (!status) {
    return {
      title: 'Status unavailable',
      message: 'Please refresh to retry.',
      tone: 'neutral',
    };
  }

  const userState: UserRegistrationState = status.user_state;
  const activityState: ActivityRegistrationState = status.activity_state;

  if (isWalkInCheckInState.value) {
    return {
      title: 'Walk-in Check-In',
      message: 'No advance registration needed. Check in at the attendance window during the session.',
      tone: 'info',
    };
  }

  if (userState === 'REGISTERED' && activityState === 'ACTIVITY_ENDED') {
    return {
      title: 'Completed',
      message: 'You participated in this activity.',
      tone: 'success',
    };
  }

  if (userState === 'REGISTERED') {
    return {
      title: 'Registered',
      message: 'You have a confirmed registration.',
      tone: 'success',
    };
  }

  if (userState === 'PENDING_PRIORITY') {
    return {
      title: 'Application pending allocation',
      message: 'Your application has been received. A seat or waitlist position is not guaranteed.' +
        (status.allocation_finalized ? ' Your application is still pending; contact the organizers.' : ''),
      tone: 'warning',
    };
  }

  if (userState === 'NOT_SELECTED') {
    return {
      title: 'Not selected in allocation',
      message: 'Allocation completed without a seat or waitlist place for your application.',
      tone: 'neutral',
    };
  }

  if (userState === 'WAITLISTED') {
    return {
      title: 'Waitlisted',
      message: status.waitlist_position
        ? `You are #${status.waitlist_position} on the waitlist.`
        : 'You are on the waitlist.',
      tone: 'warning',
    };
  }

  if (userState === 'PREVIOUSLY_WITHDRAWN') {
    return {
      title: 'Previously Withdrawn',
      message: 'You withdrew from this activity and cannot re-register.',
      tone: 'neutral',
    };
  }

  if (userState === 'PREVIOUSLY_LEFT_WAITLIST') {
    return {
      title: 'Previously Left Waitlist',
      message: 'You left the waitlist for this activity and cannot re-register.',
      tone: 'neutral',
    };
  }

  if (userState === 'PENDING_APPROVAL') {
    return {
      title: 'Application Submitted',
      message: 'Your application is under review by the organizers.',
      tone: 'warning',
    };
  }

  if (userState === 'REJECTED') {
    return {
      title: 'Application rejected',
      message: 'The organizers did not approve your application.',
      tone: 'neutral',
    };
  }

  switch (activityState) {
    case 'REGISTRATION_NOT_STARTED':
      return { title: 'Registration opens soon', message: 'Applications are not open yet.', tone: 'info' };
    case 'REGISTRATION_OPEN':
      return {
        title: 'Registration Open',
        message: detail.value?.is_priority_activity ? 'Apply before closing. Places are allocated afterward; capacity does not limit applications.' : 'Review details below before registration.',
        tone: 'info',
      };
    case 'PENDING_APPROVAL':
      return {
        title: 'Application Required',
        message: 'Submit an application to request a place in this activity.',
        tone: 'info',
      };
    case 'CAPACITY_FULL':
      return {
        title: 'Capacity Full',
        message: 'Activity is full. Waitlist may still be available.',
        tone: 'warning',
      };
    case 'WAITLIST_FULL':
      return {
        title: 'Activity & Waitlist Full',
        message: 'No more spots are currently available.',
        tone: 'danger',
      };
    case 'REGISTRATION_CLOSED':
      return {
        title: 'Registration Closed',
        message: 'The registration period has ended.',
        tone: 'neutral',
      };
    case 'ACTIVITY_ENDED':
      return {
        title: 'Activity Ended',
        message: 'This activity has already taken place.',
        tone: 'neutral',
      };
    default:
      return {
        title: 'Not Available',
        message: 'This activity is not currently available.',
        tone: 'neutral',
      };
  }
});

const showStatusCard = computed(
  () =>
    hasActiveRole.value &&
    isActivityActive.value &&
    !isWalkInCheckInState.value &&
    !blockReason.value &&
    statusCard.value.title !== 'Not Available',
);

const statusHelp = computed(() => {
  if (isTeamRole.value) return null;
  if (isPriorityApplication.value) {
    return { label: 'Learn what pending allocation means', open: showPendingHelp };
  }
  if (isApplicationPending.value) {
    return { label: 'Learn what pending approval means', open: showPendingHelp };
  }
  if (isWaitlisted.value) {
    return { label: 'Learn what waitlisted means', open: showWaitlistHelp };
  }
  if (isRegistered.value && !isCompleted.value) {
    return { label: 'Learn about withdrawal', open: showWithdrawalHelp };
  }
  return null;
});

function parseActivityId(query: Record<string, unknown>): number | null {
  const raw = typeof query.id === 'string'
    ? query.id
    : typeof query.activityId === 'string'
      ? query.activityId
      : '';

  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

async function loadActivityDetail(targetId: number, options?: { silent?: boolean; initial?: boolean }) {
  const silent = Boolean(options?.silent);
  const initial = Boolean(options?.initial);

  if (!silent) {
    isLoading.value = true;
    errorMessage.value = '';
  }

  try {
    let nextDetail = await getActivityDetailForStudent(targetId);
    let nextSelectedRoleId: number | null;
    const roles = resolveClusterRoles(nextDetail);
    if (initial) {
      if (nextDetail.parent_activity_id != null) {
        nextSelectedRoleId = nextDetail.id;
      } else if (roles.length > 1) {
        const status = nextDetail.registration_status;
        const activeSiblingId = status?.other_active_role?.activity_id;
        if (activeSiblingId && activeSiblingId !== nextDetail.id) {
          try {
            const siblingDetail = await getActivityDetailForStudent(activeSiblingId);
            if (resolveClusterRoles(siblingDetail).length > 1) {
              nextDetail = siblingDetail;
              nextSelectedRoleId = siblingDetail.id;
              activityId.value = siblingDetail.id;
            } else {
              nextSelectedRoleId = null;
            }
          } catch {
            nextSelectedRoleId = null;
          }
        } else if (status && ACTIVE_ROLE_USER_STATES.has(status.user_state)) {
          nextSelectedRoleId = nextDetail.id;
        } else {
          nextSelectedRoleId = null;
        }
      } else {
        nextSelectedRoleId = nextDetail.id;
      }
    } else if (selectedRoleId.value !== null) {
      nextSelectedRoleId = nextDetail.id;
    } else {
      nextSelectedRoleId = null;
    }
    detail.value = nextDetail;
    selectedRoleId.value = nextSelectedRoleId;
    activityId.value = nextDetail.id;
    teamState.value = nextDetail.registration_status?.team_registration ?? null;
    errorOtherActiveRole.value = null;
    cancelledFromEvent.value = nextDetail.registration_status?.cancelled_from_event === true;
    roleSwitchError.value = '';
    clockNow.value = Date.now();
  } catch (error) {
    if (!silent) {
      detail.value = null;
      errorMessage.value = error instanceof Error ? error.message : 'Failed to load activity detail';
    }
  } finally {
    if (!silent) {
      isLoading.value = false;
    }
  }
}

function refreshPage() {
  if (!activityId.value) {
    return;
  }

  void loadActivityDetail(activityId.value, { initial: detail.value === null });
}

function openRolePicker() {
  if (!isMultiRoleEvent.value || isActionLoading.value) return;
  roleSwitchError.value = '';
  rolePickerSelectedId.value = null;
  showRolePicker.value = true;
}

async function chooseRole(role: RelatedRoleSummary) {
  if (role.status === 'DRAFT' || isRoleSwitching.value || isActionLoading.value) return;
  rolePickerSelectedId.value = role.id;
  roleSwitchError.value = '';
  const selected = await selectRole(role.id);
  rolePickerSelectedId.value = null;
  if (selected) {
    showRolePicker.value = false;
  }
}

async function selectRole(target: number | RelatedRoleSummary): Promise<boolean> {
  const targetId = typeof target === 'number' ? target : target.id;
  if (!targetId || isRoleSwitching.value || isActionLoading.value) {
    return false;
  }
  if (targetId === detail.value?.id && selectedRoleId.value === targetId) {
    return true;
  }
  const role = clusterRoles.value.find((item) => item.id === targetId);
  if (role?.status === 'DRAFT') {
    return false;
  }

  isRoleSwitching.value = true;
  roleSwitchError.value = '';
  try {
    const nextDetail = await getActivityDetailForStudent(targetId);
    detail.value = nextDetail;
    selectedRoleId.value = nextDetail.id;
    activityId.value = nextDetail.id;
    teamState.value = nextDetail.registration_status?.team_registration ?? null;
    errorOtherActiveRole.value = null;
    cancelledFromEvent.value = nextDetail.registration_status?.cancelled_from_event === true;
    clockNow.value = Date.now();
    return true;
  } catch (error) {
    roleSwitchError.value = getApiErrorMessage(error);
    uni.showToast({
      title: roleSwitchError.value || 'Could not load role',
      icon: 'none',
    });
    return false;
  } finally {
    isRoleSwitching.value = false;
  }
}

async function goToActiveRole() {
  const targetRole = otherActiveRole.value;
  if (!targetRole || targetRole.activity_id === detail.value?.id) {
    return;
  }
  await selectRole(targetRole.activity_id);
}

function switchToTeamRole(roleActivityId: number) {
  void selectRole(roleActivityId);
}

function handleTeamRoleConflict(role: OtherActiveRoleInfo) {
  errorOtherActiveRole.value = role;
}

function handleTeamCancelled() {
  cancelledFromEvent.value = true;
}

function onTeamChanged() {
  if (!detail.value) return;
  void loadActivityDetail(detail.value.id, { silent: true });
}

function openProgress() {
  if (!detail.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_PROGRESS_DETAIL)}?activityId=${detail.value.id}&title=${encodeURIComponent(detail.value.title)}`,
  });
}

function openSpecialCheck() {
  if (!activityId.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_SPECIAL_CHECK_QR)}?activityId=${activityId.value}`,
  });
}

function openParticipants() {
  if (!detail.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_PARTICIPANTS)}?activityId=${detail.value.id}`,
  });
}

function openRankings() {
  if (!detail.value) {
    return;
  }

  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_RANKINGS)}?activityId=${detail.value.id}&title=${encodeURIComponent(detail.value.title)}`,
  });
}

function buildShareLink(activityIdToShare: number): string {
  const origin = getPublicWebOrigin();
  const baseQuery = new URLSearchParams({ id: String(activityIdToShare) });
  const shareInvite = inviteTokenFor(activityIdToShare);
  if (shareInvite) {
    baseQuery.set('invite', shareInvite);
  }

  return `${origin.replace(/\/+$/, '')}/activity?${baseQuery.toString()}`;
}

function goHome() {
  uni.navigateTo({
    url: toPageUrl(APP_ROUTES.STUDENT_HOME),
  });
}

function openActivityGroup(conversation: ChatConversation) {
  uni.navigateTo({
    url: `/modules/chat/pages/room?conversationId=${encodeURIComponent(conversation.id)}`,
  });
}

function copyShareLink() {
  if (!detail.value) {
    return;
  }

  const shareLink = buildShareLink(detail.value.id);

  uni.setClipboardData({
    data: shareLink,
    success: () => {
      uni.showToast({
        title: 'Link copied',
        icon: 'none',
      });
    },
  });
}

async function handleCtaPress() {
  const activity = detail.value;

  if (!activity || isCtaDisabled.value) {
    return;
  }

  switch (ctaConfig.value.action) {
    case 'team':
      // Team actions live in the inline TeamRegistrationPanel.
      break;
    case 'choose_role':
      openRolePicker();
      break;
    case 'register':
      await registerAction(activity.id);
      break;
    case 'join_waitlist':
      await registerAction(activity.id);
      break;
    case 'withdraw':
      await withdrawAction(activity.id);
      break;
    case 'leave_waitlist':
      await leaveWaitlistAction(activity.id);
      break;
    case 'apply':
      await openApplicationModal(false);
      break;
    case 'view_application':
      await openApplicationModal(true);
      break;
    case 'review_applications':
      uni.navigateTo({
        url: toPageUrl(APP_ROUTES.ACTIVITY_REGISTRATIONS) +
          `?activityId=${activityId.value}`,
      });
      break;
    default:
      break;
  }
}

async function registerAction(targetId: number) {
  if (isActionLoading.value || isPending.value) {
    return;
  }

  try {
    isActionLoading.value = true;
    const result = await registerForActivity(targetId, inviteTokenFor(targetId) || undefined);
    if (detail.value?.id !== targetId) {
      return;
    }

    const nextState = registrationResultState(result);
    updateRegistrationStatus(nextState, {
      waitlistPosition: result.waitlist_position,
      isPriorityActivity: result.is_priority_activity,
      isStudentPriority: result.is_student_priority,
      finalPositionAt: result.final_position_at,
      usedMemberInvite: result.used_member_invite,
      isPending: false,
      allocationFinalized: result.allocation_finalized,
      priorityFinalizedAt: result.priority_finalized_at,
      isStudentLevelPriority: result.is_student_level_priority,
    });

    if (result.used_member_invite) {
      uni.showToast({
        title: 'Member priority applied',
        icon: 'none',
      });
      inviteToken.value = '';
      inviteActivityId.value = null;
    }
  } catch (error) {
    const blockedReason = extractBlockReason(error);
    if (blockedReason) {
      handleBlockedRegistration(blockedReason);
      return;
    }

    const errorData = error instanceof ApiError
      ? error.data
      : (typeof error === 'object' && error !== null && 'data' in error
        ? (error as { data?: unknown }).data
        : undefined);
    const errorCode = extractActivityErrorCode(errorData);
    if (detail.value?.id === targetId) {
      if (errorCode === 'CANCELLED_FROM_EVENT') {
        cancelledFromEvent.value = true;
        return;
      }
      if (errorCode === 'ALREADY_IN_OTHER_ROLE') {
        const details = extractActivityErrorDetails(errorData);
        const activeActivityId = Number(details.active_activity_id);
        const activeRoleLabel = typeof details.active_role_label === 'string'
          ? details.active_role_label.trim()
          : '';
        if (activeActivityId > 0 && activeRoleLabel) {
          errorOtherActiveRole.value = {
            activity_id: activeActivityId,
            role_label: activeRoleLabel,
            user_state: 'REGISTERED',
          };
        }
      }
    }

    const message = parseInviteError(getApiErrorMessage(error)) ?? getApiErrorMessage(error);
    uni.showToast({
      title: message,
      icon: 'none',
      duration: 3000,
    });
  } finally {
    isActionLoading.value = false;
  }
}

// The block may have been created after this screen loaded (stale screen, deep link).
// Reflect it immediately, then re-fetch so the server stays the source of truth.
function handleBlockedRegistration(reason: string) {
  const currentDetail = detail.value;
  if (currentDetail) {
    detail.value = {
      ...currentDetail,
      registration_status: {
        ...currentDetail.registration_status,
        actions: disableAllActions(currentDetail.registration_status.actions),
        block_reason: reason,
      },
    };
  }

  showApplicationModal.value = false;
  uni.showToast({
    title: "You're blocked from this organization's activities",
    icon: 'none',
    duration: 3000,
  });

  if (activityId.value) {
    void loadActivityDetail(activityId.value, { silent: true });
  }
}

async function withdrawAction(targetId: number) {
  if (isActionLoading.value) {
    return;
  }

  const confirmed = await confirmAction({
    title: 'Confirm Withdrawal',
    content: isPriorityApplication.value ? 'Your application will be withdrawn. You cannot apply again for this activity.' : 'You will lose your spot and cannot re-register for this activity.',
    confirmText: 'Yes, Withdraw',
    confirmColor: '#E63946',
  });

  if (!confirmed) {
    return;
  }

  try {
    isActionLoading.value = true;
    await withdrawFromActivity(targetId);
    if (detail.value?.id !== targetId) {
      return;
    }

    updateRegistrationStatus('PREVIOUSLY_WITHDRAWN');
    await loadActivityDetail(targetId, { silent: true });

    uni.showToast({
      title: 'Withdrawn',
      icon: 'none',
    });
  } catch (error) {
    uni.showToast({
      title: getApiErrorMessage(error),
      icon: 'none',
      duration: 3000,
    });
  } finally {
    isActionLoading.value = false;
  }
}

async function leaveWaitlistAction(targetId: number) {
  if (isActionLoading.value) {
    return;
  }

  const confirmed = await confirmAction({
    title: 'Leave Waitlist',
    content: `You will lose your position #${waitlistPosition.value ?? '?'} on the waitlist.`,
    confirmText: 'Yes, Leave',
    confirmColor: '#FF9800',
  });

  if (!confirmed) {
    return;
  }

  try {
    isActionLoading.value = true;
    await leaveWaitlist(targetId);
    if (detail.value?.id !== targetId) {
      return;
    }

    updateRegistrationStatus('NOT_REGISTERED');
    await loadActivityDetail(targetId, { silent: true });

    uni.showToast({
      title: 'Left waitlist',
      icon: 'none',
    });
  } catch (error) {
    uni.showToast({
      title: getApiErrorMessage(error),
      icon: 'none',
      duration: 3000,
    });
  } finally {
    isActionLoading.value = false;
  }
}

async function openApplicationModal(readOnly: boolean) {
  isReadOnlyModal.value = readOnly;

  // Let ApplicationFormModal always show existing answers if available
  // fetch dynamically here for both edit/view if possible, unless applying for the first time
  if (detail.value && (readOnly || registrationStatus.value?.user_state !== 'NOT_REGISTERED')) {
    try {
      uni.showLoading({ title: 'Loading...' });
      const answers = await getRegistrationQuestionnaire(detail.value.id);
      existingAnswers.value = answers;
    } catch (error) {
      console.warn('Failed to load existing questionnaire answers:', error);
      existingAnswers.value = null;
    } finally {
      uni.hideLoading();
    }
  } else {
    existingAnswers.value = null;
  }

  showApplicationModal.value = true;
}

function onApplicationSubmitted() {
  void loadActivityDetail(activityId.value!, { silent: true });
  // Also refetch the answers so the modal reflects the edits immediately if it stays open
  if (detail.value && isReadOnlyModal.value) {
    getRegistrationQuestionnaire(detail.value.id).then((answers) => {
      existingAnswers.value = answers;
    }).catch(console.warn);
  }
}

function updateRegistrationStatus(
  nextUserState: UserRegistrationState,
  options?: {
    waitlistPosition?: number | null;
    isPending?: boolean;
    isPriorityActivity?: boolean;
    isStudentPriority?: boolean;
    finalPositionAt?: string | null;
    usedMemberInvite?: boolean;
    allocationFinalized?: boolean;
    priorityFinalizedAt?: string | null;
    isStudentLevelPriority?: boolean;
  },
) {
  const currentDetail = detail.value;
  const currentStatus = currentDetail?.registration_status;

  if (!currentDetail || !currentStatus) {
    return;
  }

  const updatedStatus: StudentRegistrationStatus = {
    ...currentStatus,
    user_state: nextUserState,
    waitlist_position: options?.waitlistPosition ?? null,
    actions: disableAllActions(currentStatus.actions),
    is_pending: options?.isPending ?? false,
    is_priority_activity: options?.isPriorityActivity ?? currentStatus.is_priority_activity,
    is_student_priority: options?.isStudentPriority ?? currentStatus.is_student_priority,
    final_position_at: options?.finalPositionAt ?? currentStatus.final_position_at,
    used_member_invite: options?.usedMemberInvite ?? currentStatus.used_member_invite,
    allocation_finalized: options?.allocationFinalized ?? currentStatus.allocation_finalized,
    priority_finalized_at: options?.priorityFinalizedAt ?? currentStatus.priority_finalized_at,
    is_student_level_priority: options?.isStudentLevelPriority ?? currentStatus.is_student_level_priority,
  };

  detail.value = {
    ...currentDetail,
    registration_status: updatedStatus,
  };
}

function disableAllActions(actions: RegistrationStatusActions): RegistrationStatusActions {
  return {
    ...actions,
    can_register: false,
    can_apply: false,
    can_withdraw: false,
    can_join_waitlist: false,
    can_leave_waitlist: false,
  };
}

function getDisabledButtonLabel(status: StudentRegistrationStatus): string {
  if (status.is_pending) {
    return 'Processing...';
  }

  if (status.user_state === 'REGISTERED' && status.activity_state === 'ACTIVITY_ENDED') {
    return 'Completed';
  }

  if (status.user_state === 'REGISTERED') {
    return 'Withdrawal Closed';
  }

  if (status.user_state === 'WAITLISTED') {
    return 'Waitlist Locked';
  }

  if (status.user_state === 'PREVIOUSLY_WITHDRAWN') {
    if (status.activity_state === 'REGISTRATION_CLOSED') {
      return 'Registration Closed';
    }
    if (status.activity_state === 'ACTIVITY_ENDED') {
      return 'Activity Ended';
    }
    return 'Previously Withdrawn';
  }

  if (status.user_state === 'PREVIOUSLY_LEFT_WAITLIST') {
    if (status.activity_state === 'REGISTRATION_CLOSED') {
      return 'Registration Closed';
    }
    if (status.activity_state === 'ACTIVITY_ENDED') {
      return 'Activity Ended';
    }
    return 'Previously Left Waitlist';
  }

  switch (status.activity_state) {
    case 'REGISTRATION_NOT_STARTED':
      return 'Registration Opens Soon';
    case 'WAITLIST_FULL':
      return 'Full';
    case 'REGISTRATION_CLOSED':
      return 'Registration Closed';
    case 'ACTIVITY_ENDED':
      return 'Activity Ended';
    case 'NOT_AVAILABLE':
      return 'Not Available';
    default:
      return 'Unavailable';
  }
}

function getDisabledIcon(label: string): string {
  if (label.includes('Completed')) return 'checkmark';
  if (label.includes('Closed')) return 'lock';
  if (label.includes('Locked')) return 'lock';
  if (label.includes('Ended')) return 'calendar';
  if (label.includes('Full')) return 'account';
  if (label.includes('Withdrawn')) return 'close';
  return 'info-circle';
}

function ctaToneColor(tone: CtaTone): string {
  switch (tone) {
    case 'green':
      return '#4CAF50';
    case 'grey':
      return '#666666';
    case 'blueGrey':
      return '#999999';
    case 'red':
      return '#F44336';
    case 'orange':
      return '#FF9800';
    case 'amber':
      return '#d97706';
    case 'blue':
      return '#2196F3';
    default:
      return '#E63946';
  }
}

function buildOpeningInfo(): CtaInfo | null {
  if (!detail.value?.registration_open) {
    return null;
  }

  return {
    tone: 'blue',
    icon: 'calendar',
    line1: `Opens: ${formatDateTimeLong(detail.value.registration_open)}`,
  };
}

function buildWaitlistInfo(): CtaInfo | null {
  if (!waitlistPosition.value) {
    return null;
  }

  return {
    tone: 'orange',
    icon: 'list-dot',
    line1: `You are #${waitlistPosition.value} on the waitlist`,
  };
}

function buildWithdrawalInfo(): CtaInfo | null {
  if (!withdrawalDeadline.value) {
    return null;
  }

  return {
    tone: 'red',
    icon: 'clock',
    line1: `Withdraw by ${formatDateTimeMedium(withdrawalDeadline.value)}`,
  };
}

function buildUpcomingSessionInfo(session: ActivitySession | null): CtaInfo | null {
  if (!session) {
    return null;
  }

  return {
    tone: 'blue',
    icon: 'calendar',
    line1: formatSessionRange(session),
  };
}

function buildSessionAndWaitlistInfo(session: ActivitySession | null): CtaInfo | null {
  if (!session) {
    return buildWaitlistInfo();
  }

  return {
    tone: 'blue',
    icon: 'calendar',
    line1: formatSessionRange(session),
    line2: waitlistPosition.value ? `Waitlist position #${waitlistPosition.value}` : undefined,
  };
}

function formatSessionRange(session: ActivitySession): string {
  const start = new Date(session.start_time);
  const end = new Date(session.end_time);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return 'Upcoming session';
  }

  return `${start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} @ ${start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} - ${end.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

function formatDateTimeLong(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'TBD';
  }

  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDateTimeMedium(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'TBD';
  }

  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getApiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return extractActivityErrorMessage(error, error.message || 'Request failed') || 'Request failed';
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Request failed';
}

function parseInviteError(message: string): string | null {
  const lower = message.toLowerCase();

  if (lower.includes('invalid invite') || lower.includes('invite not found')) {
    return 'This invite link is invalid or has been revoked.';
  }

  if (lower.includes('expired')) {
    return 'This invite link has expired.';
  }

  if (lower.includes('not a member') || lower.includes('not member')) {
    return 'Only organization members can use this invite link.';
  }

  if (lower.includes('deactivated') || lower.includes('revoked')) {
    return 'This invite link has been deactivated by the organizer.';
  }

  return null;
}

function confirmAction(options: {
  title: string;
  content: string;
  confirmText: string;
  confirmColor: string;
}): Promise<boolean> {
  return new Promise((resolve) => {
    uni.showModal({
      title: options.title,
      content: options.content,
      confirmText: options.confirmText,
      confirmColor: options.confirmColor,
      cancelText: 'Cancel',
      success: (result) => {
        resolve(Boolean(result.confirm));
      },
      fail: () => {
        resolve(false);
      },
    });
  });
}

function showPendingHelp() {
  if (isPriorityApplication.value) {
    const nextStep = registrationStatus.value?.allocation_finalized
      ? 'Your application is still pending even though allocation has completed. Contact the organizers for help.'
      : 'Check your registration status again after allocation completes.';

    uni.showModal({
      title: 'What does pending allocation mean?',
      content: `Your application has been received, but you do not yet have a confirmed seat or waitlist position. After registration closes, places are allocated based on priority.\n\n${priorityFinalizationText.value}\n\n${nextStep}`,
      showCancel: false,
      confirmText: 'Got it',
    });
    return;
  }

  uni.showModal({
    title: 'What does pending approval mean?',
    content: 'Your application has been submitted and is waiting for the organizers to review it. Submitting an application does not confirm your place in the activity. No further submission is needed while it is under review. Check your registration status again for the result, or contact the organizers if you need an update.',
    showCancel: false,
    confirmText: 'Got it',
  });
}

function showWaitlistHelp() {
  const position = waitlistPosition.value;
  const positionText = position
    ? ` Your current position is #${position}.`
    : '';
  const chanceText = position && position <= 5
    ? ' You are near the front of the list, so you may have a good chance of getting a spot if enough students withdraw.'
    : ' Students move toward the front as registered students withdraw.';

  uni.showModal({
    title: 'What does waitlisted mean?',
    content: `All registration spots are currently filled, so you have a place in line instead of a confirmed spot. Being on the waitlist does not mean you are registered or guaranteed a place in the activity. The waitlist is managed automatically in first-in, first-out order. Your place moves forward only when a registered student withdraws.${positionText}${chanceText} You may also remind anyone in the activity's WeChat group who already knows they cannot attend to withdraw through the app. This can help the waitlist move forward. Check your registration status once more one hour before the activity starts. After that, withdrawals are blocked and the waitlist expires. Leaving the waitlist removes your place in line.`,
    showCancel: false,
    confirmText: 'Got it',
  });
}

function showWithdrawalHelp() {
  const deadlineText = withdrawalDeadline.value
    ? ` You can withdraw until ${formatDateTimeMedium(withdrawalDeadline.value)}.`
    : '';

  uni.showModal({
    title: 'About withdrawal',
    content: `Withdrawing cancels your registration and releases your spot. If you know you cannot attend, you must withdraw through the app. Keeping a registration you will not use may block you from registering for upcoming activities. You may not be able to register again if the activity is full or registration has closed.${deadlineText}`,
    showCancel: false,
    confirmText: 'Got it',
  });
}

function formatDateTime(value?: string | null): string {
  if (!value) {
    return 'TBD';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'TBD';
  }

  return date.toLocaleString();
}

function formatSessionStatus(session: ActivitySession): string {
  const now = Date.now();
  const start = Date.parse(session.start_time);
  const end = Date.parse(session.end_time);

  if (!Number.isNaN(end) && now > end) {
    return 'COMPLETED';
  }

  if (!Number.isNaN(start) && !Number.isNaN(end) && now >= start && now <= end) {
    return 'IN_PROGRESS';
  }

  return session.status;
}

function statusType(status: string): 'primary' | 'success' | 'warning' | 'error' | 'info' {
  switch (status) {
    case 'COMPLETED':
      return 'success';
    case 'IN_PROGRESS':
      return 'warning';
    case 'CANCELLED':
      return 'error';
    case 'SCHEDULED':
      return 'primary';
    default:
      return 'info';
  }
}

function formatTypeLabel(type: string): string {
  return type.replace(/_/g, ' ').toUpperCase();
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ').toUpperCase();
}

function formatDateShort(value?: string | null): string {
  if (!value) {
    return 'Completed';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'Completed';
  }

  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTimeOnly(value?: string | null): string {
  if (!value) {
    return 'TBD';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return 'TBD';
  }

  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function statusIcon(tone: string): string {
  switch (tone) {
    case 'success': return 'checkmark';
    case 'warning': return 'info';
    case 'danger': return 'close';
    case 'info': return 'info-circle';
    default: return 'more-circle';
  }
}

function statusColor(tone: string): string {
  switch (tone) {
    case 'success': return '#4CAF50';
    case 'warning': return '#FF9800';
    case 'danger': return '#F44336';
    case 'info': return '#2196F3';
    default: return '#666666';
  }
}

onLoad((query = {}) => {
  const safeQuery = (query ?? {}) as Record<string, unknown>;

  const parsedId = parseActivityId(safeQuery);
  const parsedInvite = typeof safeQuery.invite === 'string' ? safeQuery.invite : '';

  inviteToken.value = parsedInvite;
  inviteActivityId.value = parsedInvite && parsedId ? parsedId : null;
  activityId.value = parsedId;

  if (!parsedId) {
    isLoading.value = false;
    errorMessage.value = 'Missing activity id';
    return;
  }

  void loadActivityDetail(parsedId, { initial: true });
});
</script>

<template>
  <view class="detail-page">
    <up-loading-page :loading="isLoading" loading-text="Loading activity" />

    <view v-if="!isLoading && detail" class="content-wrap" :class="{ 'content-wrap--no-cta': !showStickyCta }">
      <view class="hero-card">
        <view class="hero-row">
          <view class="hero-badges">
            <view class="hero-badge">{{ formatTypeLabel(detail.type) }}</view>
            <view v-if="detail.status !== 'PUBLISHED'" class="hero-badge hero-badge-status">{{ formatStatusLabel(detail.status) }}</view>
          </view>
          <view class="hero-actions">
            <view class="share-btn" @click="goHome">
              <up-icon name="home" color="#ffffff" size="18"></up-icon>
              <text>Home</text>
            </view>
            <view class="share-btn" @click="copyShareLink">
              <up-icon name="share" color="#ffffff" size="18"></up-icon>
              <text>Share</text>
            </view>
          </view>
        </view>
        <text class="hero-title">{{ sharedEventHeader.title }}</text>
      </view>

      <view v-if="isMultiRoleEvent && hasActiveRole" class="role-chip-row">
        <text class="role-chip-caption">Role:</text>
        <text class="role-chip-name">{{ activeRoleLabel }} · {{ activeRoleMode }}</text>
        <button
          class="role-chip-change"
          aria-label="Change role"
          :disabled="isActionLoading"
          :aria-disabled="isActionLoading ? 'true' : 'false'"
          @click="openRolePicker"
        >Change</button>
      </view>

      <view v-if="roleSpecificDescription" class="section-card role-description-card">
        <view class="section-head">
          <text class="section-title">{{ activeRoleLabel ? `${activeRoleLabel} details` : 'Role details' }}</text>
        </view>
        <text class="body-text">{{ roleSpecificDescription }}</text>
      </view>

      <view v-if="otherActiveRole" class="section-card role-notice role-notice-info" role="status">
        <view class="role-notice-copy">
          <text class="role-notice-title">You have an active role: {{ otherActiveRole.role_label }}</text>
          <text v-if="hasActiveRole" class="role-notice-text">Only one active role per event is allowed. Withdraw from {{ otherActiveRole.role_label }} before joining {{ activeRoleLabel || 'this role' }}.</text>
          <text v-else class="role-notice-text">Only one active role per event is allowed. Open your active role or use Choose Role to pick another.</text>
        </view>
        <button
          v-if="otherActiveRole.activity_id !== detail.id"
          class="role-notice-action"
          @click="goToActiveRole"
        >
          Go to {{ otherActiveRole.role_label }}
        </button>
      </view>

      <view v-if="showCancelledFromEventNotice" class="section-card role-notice role-notice-error" role="alert">
        <text class="role-notice-title">Registration unavailable</text>
        <text class="role-notice-text">You were removed from this event by an organizer and can't register for another role.</text>
      </view>

      <ActivityGroupCard
        v-if="detail"
        :activity-id="detail.id"
        @open="openActivityGroup"
      />

      <view v-if="hasInviteToken" class="invite-banner">
        <view class="invite-icon">
          <up-icon name="star-fill" size="20" color="#ffffff"></up-icon>
        </view>
        <view class="invite-copy">
          <text class="invite-title">Member Invite</text>
          <text class="invite-text">You are entering with priority placement context.</text>
        </view>
      </view>

      <view v-if="hasActiveRole && isActivityActive" class="section-card">
        <view class="section-head">
          <text class="section-title">Quick Facts</text>
        </view>

        <view class="facts-grid">
          <view class="fact-item">
            <view class="fact-head">
              <view class="fact-icon">
                <up-icon name="calendar" size="16" color="#E63946"></up-icon>
              </view>
              <text class="fact-label">{{ nextSession ? 'Next Session' : 'Status' }}</text>
            </view>
            <view class="fact-copy">
              <text class="fact-value">{{ nextSession ? formatDateShort(nextSession.start_time) : 'Ended' }}</text>
              <text v-if="nextSession" class="fact-sub">{{ formatTimeOnly(nextSession.start_time) }} - {{ formatTimeOnly(nextSession.end_time) }}</text>
            </view>
          </view>

          <view class="fact-item">
            <view class="fact-head">
              <view class="fact-icon">
                <up-icon name="account" size="16" color="#E63946"></up-icon>
              </view>
              <text class="fact-label">Capacity</text>
            </view>
            <view class="fact-copy">
              <text v-if="isTeamRole" class="fact-value">{{ teamConfirmedCount }} / {{ teamCapacityLimit ?? '∞' }} teams</text>
              <text v-else class="fact-value">{{ detail.max_participants ? `Max ${detail.max_participants}` : 'Unlimited' }}</text>
              <text v-if="isTeamRole" class="fact-sub">{{ teamSizeText }}</text>
              <text v-else class="fact-sub">{{ detail.has_waitlist ? `Waitlist ${detail.waitlist_max ?? 'Open'}` : 'No waitlist' }}</text>
            </view>
          </view>

          <view v-if="registrationOpenTime && isActivityActive" class="fact-item">
            <view class="fact-head">
              <view class="fact-icon">
                <up-icon name="clock" size="16" color="#E63946"></up-icon>
              </view>
              <text class="fact-label">Registration Opens</text>
            </view>
            <view class="fact-copy">
              <text class="fact-value">{{ registrationOpenTime }}</text>
            </view>
          </view>

          <view v-if="registrationCloseTime && isActivityActive" class="fact-item">
            <view class="fact-head">
              <view class="fact-icon">
                <up-icon name="clock" size="16" color="#E63946"></up-icon>
              </view>
              <text class="fact-label">Registration Closes</text>
            </view>
            <view class="fact-copy">
              <text class="fact-value">{{ registrationCloseTime }}</text>
            </view>
          </view>
        </view>
      </view>

      <view v-if="hasActiveRole && detail.is_priority_activity" class="section-card priority-card">
        <view class="section-head">
          <text class="section-title">Priority Registration</text>
        </view>
        <view class="priority-wrap">
          <view class="tag-row">
            <up-tag
              v-for="dept in detail.priority_departments || []"
              :key="dept"
              :text="dept"
              type="warning"
              plain
              size="mini"
            />
          </view>
          <view v-if="detail.priority_academic_levels?.length" class="tag-row">
            <up-tag v-for="level in detail.priority_academic_levels" :key="level" :text="ACADEMIC_LEVEL_LABELS[level]" type="warning" plain size="mini" />
          </view>
          <text class="muted-text">All eligible students may apply. Priority order: member invite, academic-level match, major match, then application order. Selected levels are equally preferred.</text>
          <text v-if="detail.registration_status.is_student_priority" class="muted-text">Your application matches a preferred major.</text>
          <text v-if="detail.registration_status.is_student_level_priority" class="muted-text">Your application matches a preferred academic level.</text>
          <text class="muted-text">An unknown academic level does not prevent applying or receiving major preference.</text>
          <text v-if="priorityFinalizationText" class="muted-text">
            {{ priorityFinalizationText }}
          </text>
        </view>
      </view>

      <view v-if="blockReason" class="section-card blocked-card">
        <view class="blocked-head">
          <view class="blocked-icon">
            <up-icon name="lock-fill" size="22" color="#F44336"></up-icon>
          </view>
          <text class="blocked-title">You can't register for this organization's activities right now.</text>
        </view>
        <view class="blocked-reason">
          <text class="blocked-reason-label">Reason</text>
          <text class="blocked-reason-text" user-select>{{ blockReason }}</text>
        </view>
        <text class="blocked-help">Contact the organization's president if you think this is a mistake.</text>
      </view>

      <view v-if="hasActiveRole && isWalkInCheckInState && isActivityActive" class="section-card walk-in-card">
        <view class="section-head">
          <text class="section-title">Walk-in Check-In</text>
        </view>
        <view class="walk-in-info">
          <view class="walk-in-info-icon">
            <up-icon name="info-circle" size="20" color="#2196F3"></up-icon>
          </view>
          <view class="walk-in-info-copy">
            <text class="walk-in-info-title">No advance registration needed</text>
            <text class="walk-in-info-text">At an eligible session, scan the volunteer's QR code to check in.</text>
          </view>
        </view>
        <view v-if="nextSession" class="walk-in-session-box">
          <text class="walk-in-session-label">Next eligible session</text>
          <text class="walk-in-session-date">{{ formatDateShort(nextSession.start_time) }} · {{ formatTimeOnly(nextSession.start_time) }} - {{ formatTimeOnly(nextSession.end_time) }}</text>
          <text class="walk-in-session-location">{{ nextSession.location || 'Location TBD' }}</text>
        </view>
        <text v-else class="walk-in-info-text">Check the session schedule for check-in times.</text>
      </view>

      <view v-if="showStatusCard" class="section-card">
        <view class="section-head">
          <text class="section-title">Registration Status</text>
        </view>
        <view class="status-row" :class="`tone-${statusCard.tone}`">
          <view class="status-icon">
            <up-icon :name="statusIcon(statusCard.tone)" size="22" :color="statusColor(statusCard.tone)"></up-icon>
          </view>
          <view class="status-copy">
            <text class="status-title">{{ statusCard.title }}</text>
            <text class="status-message">{{ statusCard.message }}</text>
          </view>
          <view
            v-if="statusHelp"
            class="status-help"
            role="button"
            :aria-label="statusHelp.label"
            @click.stop="statusHelp.open()"
          >
            <up-icon name="question-circle" size="22" color="#E63946" />
          </view>
        </view>
      </view>

      <TeamRegistrationPanel
        v-if="detail && isTeamActivity"
        :key="detail.id"
        :activity="detail"
        :initial-state="registrationStatus?.team_registration ?? null"
        :other-active-role="otherActiveRole"
        :cancelled-from-event="showCancelledFromEventNotice"
        :block-reason="blockReason"
        @loaded="teamState = $event"
        @changed="onTeamChanged"
        @switch-role="switchToTeamRole"
        @role-conflict="handleTeamRoleConflict"
        @cancelled="handleTeamCancelled"
      />

      <view v-if="hasActiveRole && detail.stamp_rules.length" class="section-card rewards-card">
        <view class="section-head">
          <text class="section-title">Rewards & Stamps</text>
        </view>
        <view class="stamp-list">
          <view v-for="rule in detail.stamp_rules" :key="rule.id" class="stamp-item">
            <view class="stamp-bullet">
              <up-icon name="checkmark" size="14" color="#FF9800"></up-icon>
            </view>
            <view class="stamp-copy">
              <text class="stamp-name">{{ rule.name }}</text>
              <text v-if="rule.description" class="stamp-desc">{{ rule.description }}</text>
            </view>
          </view>
        </view>
      </view>

      <view v-if="sharedEventHeader.description" class="section-card">
        <view class="section-head">
          <text class="section-title">About this Activity</text>
        </view>
        <text class="body-text">{{ sharedEventHeader.description }}</text>
      </view>

      <!-- <view v-if="!isRegistrationOpen" class="section-card action-card" @click="openParticipants"> -->
      <view v-if="hasActiveRole" class="section-card action-card" @click="openParticipants">
        <view class="action-copy">
          <text class="action-title">{{ isActivityActive ? 'Who’s Joining' : 'Who Joined' }}</text>
          <text class="action-sub">View participant list</text>
        </view>
        <up-icon name="arrow-right" size="20" color="#94a3b8"></up-icon>
      </view>

      <view v-if="hasActiveRole && detail.required_platform_for_competition" class="section-card action-card trophy-card" @click="openRankings">
        <view class="action-copy">
          <text class="action-title">Leaderboard</text>
          <text class="action-sub">View competition rankings & scores</text>
        </view>
        <!-- <up-icon name="" size="24" color="#d97706"></up-icon> -->
      </view>

      <view v-if="hasActiveRole && !isRegistrationOpen && (isRegistered || isCompleted)" class="section-card progress-card" @click="openProgress">
        <view class="action-copy">
          <text class="action-title">My Progress</text>
          <text class="action-sub">View attendance and stamp status</text>
        </view>
        <up-icon name="arrow-right" size="20" color="#94a3b8"></up-icon>
      </view>

      <view v-if="hasActiveRole && isRegistered" class="section-card action-card" @click="openSpecialCheck">
        <view class="action-copy">
          <text class="action-title">Special Check</text>
          <text class="action-sub">An organizer-only flag for this activity</text>
        </view>
        <up-icon name="arrow-right" size="20" color="#94a3b8"></up-icon>
      </view>

      <view v-if="sortedSessions.length" class="section-card">
        <view class="section-head section-head-sessions">
          <text class="section-title">{{ hasActiveRole ? 'Sessions' : 'Event Schedule' }}</text>
          <text class="session-count">{{ sortedSessions.length }} {{ sortedSessions.length === 1 ? 'Session' : 'Sessions' }}</text>
        </view>
        <text v-if="!hasActiveRole" class="session-eligibility-hint">Choose a role to see its eligible sessions.</text>
        <view class="timeline-list">
          <view v-for="(session, index) in sortedSessions" :key="session.id" class="timeline-item">
            <view class="timeline-rail">
              <view class="timeline-dot">{{ index + 1 }}</view>
              <view v-if="index < sortedSessions.length - 1" class="timeline-line" />
            </view>

            <view class="timeline-content">
              <view class="session-head">
                <text class="session-time">{{ formatDateShort(session.start_time) }}</text>
                <up-tag :text="formatSessionStatus(session)" :type="statusType(formatSessionStatus(session))" size="mini" plain />
              </view>
              <text class="session-sub">{{ formatTimeOnly(session.start_time) }} - {{ formatTimeOnly(session.end_time) }}</text>
              <text class="session-location">{{ session.location || 'Venue TBD' }}</text>
            </view>
          </view>
        </view>
      </view>

    </view>

    <ApplicationFormModal
      v-if="detail"
      :visible="showApplicationModal"
      :activity-id="detail.id"
      :schema="questionnaireSchema"
      :existing-answers="existingAnswers"
      :read-only="isReadOnlyModal"
      @close="showApplicationModal = false"
      @submitted="onApplicationSubmitted"
      @blocked="handleBlockedRegistration"
    />

    <up-popup v-model:show="showRolePicker" mode="bottom" round="16">
      <view class="role-picker-sheet">
        <view class="role-picker-head">
          <view class="role-picker-heading">
            <text class="role-picker-title">Choose Your Role</text>
            <text class="role-picker-subtitle">Choose a role to view details — selecting does not register you yet.</text>
          </view>
          <button class="role-picker-close" aria-label="Close role picker" @click="showRolePicker = false">
            <up-icon name="close" size="20" color="#909193" />
          </button>
        </view>
        <view class="role-picker-list" role="group" aria-label="Event roles">
            <button
              v-for="role in clusterRoles"
              :key="role.id"
              class="role-picker-card"
              :class="{ selected: rolePickerSelectedId === role.id, disabled: role.status === 'DRAFT' || isRoleSwitching }"
              :aria-label="`View ${role.role_label} role details`"
              :disabled="role.status === 'DRAFT' || isRoleSwitching"
              @click="chooseRole(role)"
            >
              <view class="role-picker-card-head">
                <view class="role-picker-card-title-wrap">
                  <text class="role-picker-role-label">{{ role.role_label }}</text>
                  <text v-if="role.id === inferredActiveRoleId" class="role-picker-badge active-badge">Your active role</text>
                  <text v-if="role.id === selectedRoleId" class="role-picker-badge current-badge">Current</text>
                </view>
                <up-icon name="arrow-right" size="16" color="#94a3b8" />
              </view>
              <view class="role-picker-meta-row">
                <text class="role-picker-mode">{{ roleModeLabel(role) }}</text>
                <text class="role-picker-sessions">{{ roleEligibleSessionsLabel(role, detail?.sessions.length) }}</text>
              </view>
              <text v-if="role.id === inferredActiveRoleId" class="role-picker-note role-picker-active-note">Your active role · open to view or manage it.</text>
              <text v-else-if="role.entry_mode === 'WALK_IN'" class="role-picker-note">Walk-in · No registration needed · Check in with volunteer QR</text>
              <text v-else-if="role.requires_approval" class="role-picker-note">Requires application approval.</text>
              <text v-else-if="role.has_waitlist" class="role-picker-note">Waitlist available when full.</text>
            </button>
        </view>
        <view v-if="roleSwitchError" class="role-switch-error role-picker-error">{{ roleSwitchError }}</view>
      </view>
    </up-popup>

    <view v-if="!isLoading && detail && showStickyCta" class="cta-sticky-wrap">
      <view class="cta-panel">
        <text v-if="!hasActiveRole && roleChoiceSubtext" class="cta-choice-subtext">{{ roleChoiceSubtext }}</text>
        <view v-if="ctaConfig.info" class="cta-info" :class="`cta-info-${ctaConfig.info.tone}`">
          <up-icon :name="ctaConfig.info.icon" size="18" color="#ffffff" />
          <view class="cta-info-copy">
            <text class="cta-info-line">{{ ctaConfig.info.line1 }}</text>
            <text v-if="ctaConfig.info.line2" class="cta-info-line cta-info-line-sub">{{ ctaConfig.info.line2 }}</text>
          </view>
        </view>

        <view v-if="hasSubmittedQuestionnaire && ctaConfig.action !== 'view_application'" class="secondary-cta-wrap">
          <up-button
            plain
            type="primary"
            :custom-style="{ height: '88rpx', borderRadius: '20rpx', marginBottom: '16rpx', borderColor: 'rgba(0, 0, 0, 0.1)' }"
            @click="openApplicationModal(true)"
          >
            <view class="cta-btn-inner">
              <up-icon name="file-text" size="18" />
              <text>View Application</text>
            </view>
          </up-button>
        </view>

        <up-button
          :disabled="isCtaDisabled"
          :loading="isActionLoading"
          :loading-text="ctaConfig.text"
          :custom-style="ctaButtonStyle"
          @click="handleCtaPress"
        >
          <view class="cta-btn-inner">
            <up-icon v-if="!isActionLoading" :name="ctaConfig.icon" size="18" color="#ffffff" />
            <text>{{ ctaConfig.text }}</text>
          </view>
        </up-button>
      </view>
    </view>

    <view v-if="!isLoading && !detail" class="state-wrap">
      <up-empty mode="data" :text="errorMessage || 'Activity not found'" />
      <up-button type="primary" @click="refreshPage">Retry</up-button>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.detail-page {
  min-height: 100vh;
  background: $background;
}

.content-wrap {
  padding: calc(#{$spacing-md} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $spacing-md calc(300rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  box-sizing: border-box;
}

.content-wrap--no-cta {
  padding-bottom: calc(#{$spacing-md} + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
}

.hero-card {
  position: relative;
  overflow: hidden;
  border-radius: $radius-md;
  padding: $spacing-lg;
  background: $primary-gradient;
  color: $text-on-primary;
  box-shadow: $shadow-interactive;
}

.hero-badge {
  padding: 6rpx 12rpx;
  border-radius: 8rpx;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.15);
  color: $text-on-primary;
  font-family: $font-family;
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
  line-height: $label-bold-line;
  letter-spacing: $label-bold-letter;
}

.share-btn {
  display: flex;
  align-items: center;
  gap: 8rpx;
  background: rgba(255, 255, 255, 0.15);
  border: 1px solid rgba(255, 255, 255, 0.3);
  padding: 8rpx 16rpx;
  border-radius: 30rpx;
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  color: $text-on-primary;
}

.hero-title {
  position: relative;
  z-index: 2;
  font-family: $font-family;
  font-size: $h1-size;
  font-weight: $h1-weight;
  line-height: $h1-line;
  text-shadow: 0 3rpx 10rpx rgba(0, 0, 0, 0.32);
}

.hero-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12rpx;
  margin-bottom: 14rpx;
  position: relative;
  z-index: 2;
}

.hero-actions {
  display: flex;
  align-items: center;
  gap: 10rpx;
  flex-shrink: 0;
}

.hero-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
}

.hero-badge-status {
  background: rgba(249, 115, 22, 0.92);
  border-color: rgba(255, 196, 150, 0.6);
}

.role-chip-row {
  align-self: flex-start;
  max-width: 100%;
  box-sizing: border-box;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx;
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  background: $surface;
  box-shadow: $shadow-ambient;
}

.role-chip-caption {
  font-family: $font-family;
  font-size: 20rpx;
  font-weight: 700;
  letter-spacing: 0.4rpx;
  text-transform: uppercase;
  color: $text-hint;
}

.role-chip-name {
  font-family: $font-family;
  font-size: 24rpx;
  font-weight: 700;
  color: $text-primary;
  overflow-wrap: anywhere;
}

.role-chip-change {
  margin: 0 0 0 4rpx;
  padding: 0 8rpx;
  min-height: 0;
  background: transparent;
  color: $primary;
  font-family: $font-family;
  font-size: 22rpx;
  font-weight: 700;
  line-height: 1.4;
}

.role-chip-change::after {
  border: 0;
}

.role-chip-change:disabled {
  opacity: 0.45;
}

.role-picker-sheet {
  background: $surface;
  border-radius: 24rpx 24rpx 0 0;
  padding: 24rpx;
  padding-bottom: calc(24rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  max-height: 88vh;
  overflow-y: auto;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.role-picker-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16rpx;
}

.role-picker-heading {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.role-picker-title {
  font-family: $font-family;
  font-size: 30rpx;
  font-weight: 750;
  color: $text-primary;
}

.role-picker-subtitle {
  font-family: $font-family;
  font-size: 21rpx;
  line-height: 1.35;
  color: $text-secondary;
}

.role-picker-close {
  flex-shrink: 0;
  width: 56rpx;
  height: 56rpx;
  margin: 0;
  padding: 0;
  min-height: 0;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
}

.role-picker-close::after {
  border: 0;
}

.role-picker-list {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.role-picker-card {
  width: 100%;
  box-sizing: border-box;
  margin: 0;
  padding: 18rpx;
  text-align: left;
  white-space: normal;
  line-height: 1.4;
  border: 2rpx solid #e5e7eb;
  border-radius: 18rpx;
  background: $surface-container-lowest;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.role-picker-card::after {
  border: 0;
}

.role-picker-card.selected {
  border-color: $primary;
  background: rgba($primary, 0.06);
  box-shadow: 0 8rpx 20rpx rgba(230, 57, 70, 0.12);
}

.role-picker-card.disabled {
  opacity: 0.55;
}

.role-picker-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12rpx;
}

.role-picker-card-title-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx;
}

.role-picker-role-label {
  font-family: $font-family;
  font-size: 28rpx;
  font-weight: 700;
  color: $text-primary;
  overflow-wrap: anywhere;
}

.role-picker-badge {
  flex-shrink: 0;
  padding: 3rpx 12rpx;
  border-radius: 999rpx;
  font-family: $font-family;
  font-size: 18rpx;
  font-weight: 700;
  line-height: 1.4;
}

.role-picker-badge.active-badge {
  background: #e8f5e9;
  color: #1b5e20;
}

.role-picker-badge.current-badge {
  background: rgba($primary, 0.1);
  color: $primary;
}

.role-picker-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx;
}

.role-picker-mode,
.role-picker-sessions {
  padding: 3rpx 12rpx;
  border-radius: 999rpx;
  font-family: $font-family;
  font-size: 20rpx;
  font-weight: 600;
  line-height: 1.4;
}

.role-picker-mode {
  background: #f1f5f9;
  color: #334155;
}

.role-picker-sessions {
  background: #eef4ff;
  color: #1d4ed8;
}

.role-picker-note {
  font-family: $font-family;
  font-size: 21rpx;
  line-height: 1.45;
  color: $text-secondary;
}

.role-picker-active-note {
  color: #1b5e20;
  font-weight: 600;
}

.role-switch-error {
  font-family: $font-family;
  font-size: 22rpx;
  color: $error;
}

.role-picker-error {
  line-height: 1.45;
}

.walk-in-card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.walk-in-info {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  padding: 18rpx 20rpx;
  border-radius: 16rpx;
  background: #eff6ff;
  border: 1px solid rgba($info, 0.22);
}

.walk-in-info-icon {
  width: 44rpx;
  height: 44rpx;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.walk-in-info-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.walk-in-info-title {
  font-family: $font-family;
  font-size: 26rpx;
  font-weight: 700;
  color: #1558a8;
}

.walk-in-info-text {
  font-family: $font-family;
  font-size: 22rpx;
  line-height: 1.5;
  color: $text-secondary;
}

.walk-in-session-box {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 16rpx 18rpx;
  border-radius: 16rpx;
  background: $surface-container-low;
}

.walk-in-session-label {
  font-family: $font-family;
  font-size: 19rpx;
  font-weight: 700;
  letter-spacing: 0.4rpx;
  text-transform: uppercase;
  color: $text-hint;
}

.walk-in-session-date {
  font-family: $font-family;
  font-size: 24rpx;
  font-weight: 700;
  color: $text-primary;
}

.walk-in-session-location {
  font-family: $font-family;
  font-size: 22rpx;
  color: $text-secondary;
}

.session-eligibility-hint {
  display: block;
  margin-bottom: 12rpx;
  font-family: $font-family;
  font-size: 21rpx;
  line-height: 1.45;
  color: $text-secondary;
}

.role-notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  border: 1px solid rgba($info, 0.25);
  background: linear-gradient(144deg, rgba($info, 0.08) 0%, $surface 100%);
}

.role-notice-error {
  flex-direction: column;
  align-items: flex-start;
  border-color: rgba($error, 0.3);
  background: linear-gradient(144deg, rgba($error, 0.07) 0%, $surface 100%);
}

.role-notice-copy {
  flex: 1;
  min-width: 220rpx;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.role-notice-title {
  font-family: $font-family;
  font-size: 26rpx;
  font-weight: 700;
  color: $text-primary;
}

.role-notice-text {
  font-family: $font-family;
  font-size: 22rpx;
  line-height: 1.5;
  color: $text-secondary;
}

.role-notice-action {
  flex-shrink: 0;
  margin: 0;
  min-height: 64rpx;
  padding: 0 24rpx;
  border-radius: 999rpx;
  background: $primary;
  color: $text-on-primary;
  font-family: $font-family;
  font-size: 22rpx;
  font-weight: 700;
  line-height: 64rpx;
}

.role-notice-action::after {
  border: 0;
}

.invite-banner {
  display: flex;
  align-items: center;
  gap: 16rpx;
  border-radius: 18rpx;
  padding: 18rpx;
  background: linear-gradient(124deg, #ffd454 0%, #f59e0b 50%, #ea580c 100%);
  color: #ffffff;
  box-shadow: 0 12rpx 24rpx rgba(234, 88, 12, 0.2);
}

.invite-icon {
  width: 58rpx;
  height: 58rpx;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.24);
}

.invite-copy {
  display: flex;
  flex-direction: column;
}

.invite-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-on-primary;
}

.invite-text {
  margin-top: $spacing-base;
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  opacity: 0.94;
}

.section-card {
  background: $surface;
  border-radius: $radius-md;
  padding: $spacing-md;
  box-shadow: $shadow-ambient;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14rpx;
}

.section-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  color: $text-primary;
  line-height: $h3-line;
}

.facts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}

.fact-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4rpx;
  min-width: 0;
  padding: 16rpx;
  border-radius: $radius;
  background: $surface-container-low;
}

.fact-item:last-child:nth-child(odd) {
  grid-column: 1 / -1;
}

.fact-head {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
  width: 100%;
}

.fact-icon {
  width: 36rpx;
  height: 36rpx;
  border-radius: $radius-sm;
  background: rgba($primary, 0.1);
  color: $primary;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.fact-copy {
  width: 100%;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.fact-label {
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $h3-weight;
  line-height: $label-sm-line;
  color: $text-secondary;
  min-width: 0;
}

.fact-value {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $h3-weight;
  line-height: $body-md-line;
  color: #333333;
}

.fact-sub {
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-sm-weight;
  line-height: $label-sm-line;
  color: $text-secondary;
}

.priority-card {
  background: linear-gradient(160deg, rgba($primary, 0.05) 0%, $surface 100%);
  border: 1px solid rgba($primary, 0.2);
}

.priority-wrap,
.stamp-list,
.session-list {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
}

.muted-text {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  line-height: $body-md-line;
  color: $text-secondary;
}

.body-text {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  line-height: $body-md-line;
  color: $text-secondary;
}

.session-sub {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $text-secondary;
}

.stamp-desc {
  font-family: $font-family;
  font-size: $label-sm-size;
  color: $text-secondary;
}

.status-row {
  border-radius: $radius;
  padding: $spacing-sm;
  display: flex;
  align-items: flex-start;
  gap: $spacing-sm;
}

.status-icon {
  width: 50rpx;
  height: 50rpx;
  border-radius: $radius-full;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.4);
}

.status-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.status-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  line-height: $h3-line;
  color: inherit;
}

.status-message {
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  line-height: $body-md-line;
  color: inherit;
  opacity: 0.85;
}

.status-help {
  width: 64rpx;
  height: 64rpx;
  flex-shrink: 0;
  border-radius: $radius-full;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #ffffff;
  border: 2rpx solid #E63946;
  box-shadow: 0 4rpx 10rpx rgba(230, 57, 70, 0.24);
}

.blocked-card {
  border: 1px solid rgba($error, 0.25);
  background: linear-gradient(144deg, rgba($error, 0.06) 0%, $surface 100%);
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
}

.blocked-head {
  display: flex;
  align-items: flex-start;
  gap: $spacing-sm;
}

.blocked-icon {
  width: 72rpx;
  height: 72rpx;
  flex-shrink: 0;
  border-radius: $radius-md;
  background: rgba($error, 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
}

.blocked-title {
  flex: 1;
  font-family: $font-family;
  font-size: $body-lg-size;
  font-weight: $h3-weight;
  line-height: $body-lg-line;
  color: $text-primary;
}

.blocked-reason {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  padding: $spacing-sm;
  border-radius: $radius-md;
  background: $surface;
  border-left: 6rpx solid $error;
}

.blocked-reason-label {
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
  letter-spacing: 1rpx;
  text-transform: uppercase;
  color: $text-hint;
}

.blocked-reason-text {
  font-family: $font-family;
  font-size: $body-md-size;
  line-height: $body-md-line;
  color: $text-primary;
  font-style: italic;
  word-break: break-word;
  white-space: pre-wrap;
}

.blocked-help {
  font-family: $font-family;
  font-size: $label-sm-size;
  line-height: $label-sm-line;
  color: $text-secondary;
}

.tone-info {
  background: rgba($info, 0.1);
  color: $info;
}

.tone-success {
  background: rgba($success, 0.1);
  color: $success;
}

.tone-warning {
  background: rgba($warning, 0.1);
  color: $warning;
}

.tone-danger {
  background: rgba($error, 0.1);
  color: $error;
}

.tone-neutral {
  background: $surface-container-low;
  color: $text-secondary;
}

.rewards-card {
  background: linear-gradient(144deg, rgba($warning, 0.05) 0%, $surface 100%);
  border: 1px solid rgba($warning, 0.2);
}

.stamp-item {
  border-radius: 12rpx;
  padding: 12rpx;
  background: rgba(255, 255, 255, 0.8);
  display: flex;
  align-items: flex-start;
  gap: 10rpx;
}

.stamp-bullet {
  width: 30rpx;
  height: 30rpx;
  border-radius: $radius-full;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba($warning, 0.18);
}

.stamp-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.stamp-name {
  font-family: $font-family;
  font-size: $body-lg-size;
  font-weight: $body-lg-weight;
  color: $text-primary;
}

.session-time {
  font-family: $font-family;
  font-size: $body-lg-size;
  font-weight: $body-lg-weight;
  color: $text-primary;
}

.section-head-sessions {
  margin-bottom: 6rpx;
}

.session-count {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $text-secondary;
}

.timeline-list {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.timeline-item {
  display: flex;
  align-items: stretch;
  gap: 12rpx;
}

.timeline-rail {
  width: 42rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.timeline-dot {
  width: 36rpx;
  height: 36rpx;
  border-radius: $radius-full;
  background: rgba($primary, 0.1);
  border: 1px solid rgba($primary, 0.3);
  color: $primary;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
}

.timeline-line {
  width: 2rpx;
  flex: 1;
  background: $divider;
  margin: 6rpx 0;
}

.timeline-content {
  flex: 1;
  min-width: 0;
  padding: 0 0 14rpx;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.session-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10rpx;
}

.session-location {
  font-family: $font-family;
  font-size: $body-md-size;
  color: $primary;
  text-decoration: underline;
}

.action-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.action-copy {
  display: flex;
  flex-direction: column;
}

.progress-card {
  background: linear-gradient(145deg, rgba($primary, 0.12) 0%, $surface 64%);
  border: 1px solid rgba($primary, 0.18);
}

.trophy-card {
  background: linear-gradient(145deg, rgba($accent, 0.12) 0%, $surface 64%);
  border: 1px solid rgba($accent, 0.2);
}

.action-title {
  font-family: $font-family;
  font-size: $h3-size;
  font-weight: $h3-weight;
  line-height: $h3-line;
  color: $text-primary;
}

.action-sub {
  margin-top: $spacing-base;
  font-family: $font-family;
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  color: $text-secondary;
}

.cta-sticky-wrap {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 50;
  padding: $spacing-sm $container-margin calc($spacing-sm + env(safe-area-inset-bottom));
  background: linear-gradient(180deg, rgba($background, 0) 0%, rgba($background, 0.95) 28%, $background 100%);
}

.cta-panel {
  background: $surface;
  border-radius: $radius-md;
  padding: $spacing-sm;
  box-shadow: $shadow-elevated;
}

.cta-choice-subtext {
  display: block;
  margin: 0 0 12rpx;
  text-align: center;
  font-family: $font-family;
  font-size: 21rpx;
  line-height: 1.4;
  color: $text-secondary;
}

.cta-info {
  display: flex;
  align-items: flex-start;
  gap: $spacing-xs;
  border-radius: $radius;
  padding: $spacing-xs $spacing-sm;
  margin-bottom: $spacing-sm;
}

.cta-info-blue {
  background: $info;
}

.cta-info-red {
  background: $error;
}

.cta-info-orange {
  background: $warning;
}

.cta-info-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.cta-info-line {
  font-family: $font-family;
  font-size: $label-sm-size;
  font-weight: $label-sm-weight;
  color: $text-on-primary;
  line-height: $label-sm-line;
}

.cta-info-line-sub {
  margin-top: 2rpx;
  opacity: 0.9;
}

.cta-btn-inner {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10rpx;
}

.state-wrap {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: $spacing-md;
  padding: calc(#{$spacing-lg} + var(--app-safe-top, env(safe-area-inset-top, 0px))) $spacing-lg calc(#{$spacing-lg} + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  box-sizing: border-box;
}
</style>
