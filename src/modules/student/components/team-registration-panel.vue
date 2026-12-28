<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import type { ActivitySummary, OtherActiveRoleInfo } from '@/app/data/models/activity.models';
import {
  TEAM_STATUS_LABELS,
  TEAM_UNAVAILABILITY_LABELS,
  type MyTeam,
  type TeamCandidate,
  type TeamMember,
} from '@/app/data/models/team.models';
import {
  formatTeamCountdown,
  parseTeamError,
  readTeamConflictRole,
  teamClockOffset,
  teamOutcomeText,
  teamRemainingSeconds,
} from '@/app/data/models/team-client';
import {
  ambiguousTeamFailure,
  getMyTeam,
  prepareAddTeamMembersMutation,
  prepareCreateTeamMutation,
  prepareLeaveTeamMutation,
  prepareRemoveTeamMemberMutation,
  prepareWithdrawTeamMutation,
  searchTeamCandidates,
  submitTeamMutation,
  type TeamMutation,
} from '@/app/data/api/teams.api';

const props = defineProps<{
  activity: ActivitySummary;
  initialState?: MyTeam | null;
  otherActiveRole?: OtherActiveRoleInfo | null;
  cancelledFromEvent?: boolean;
  blockReason?: string | null;
}>();

const emit = defineEmits<{
  changed: [];
  loaded: [value: MyTeam];
  'switch-role': [activityId: number];
  'role-conflict': [info: OtherActiveRoleInfo];
  cancelled: [];
}>();

const state = ref<MyTeam | null>(props.initialState ?? null);
const loading = ref(!props.initialState);
const refreshing = ref(false);
const busy = ref(false);
const error = ref('');
const name = ref('');
const query = ref('');
const candidates = ref<TeamCandidate[]>([]);
const selected = ref<TeamCandidate[]>([]);
const searching = ref(false);
const searchError = ref('');
const pending = ref<TeamMutation | null>(null);
const serverOtherRole = ref<OtherActiveRoleInfo | null>(null);
const serverCancelled = ref(false);
const now = ref(Date.now());
let clockOffset = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let searchSequence = 0;
let lastBoundaryRefresh = '';
let tick: ReturnType<typeof setInterval> | undefined;

const team = computed(() => state.value?.team ?? null);
const effectiveOtherRole = computed<OtherActiveRoleInfo | null>(
  () => props.otherActiveRole ?? serverOtherRole.value,
);
const isCancelledFromEvent = computed(() => props.cancelledFromEvent === true || serverCancelled.value);
const blockedReason = computed(() => {
  const reason = typeof props.blockReason === 'string' ? props.blockReason.trim() : '';
  return reason || '';
});
const blockedFromCreating = computed(() =>
  Boolean(effectiveOtherRole.value || isCancelledFromEvent.value || blockedReason.value),
);
const statusLabel = computed(() =>
  team.value ? TEAM_STATUS_LABELS[team.value.status] : '',
);
const minimum = computed(() => {
  const configured = props.activity.team_size_min ?? team.value?.team_size_min ?? 1;
  return configured > 0 ? configured : 1;
});
const maximum = computed(() => {
  const configured = props.activity.team_size_max ?? team.value?.team_size_max ?? minimum.value;
  return configured >= minimum.value ? configured : minimum.value;
});
const selectedCount = computed(() => selected.value.length + (team.value ? team.value.member_count : 1));
const isLocked = computed(() => {
  if (state.value?.membership_locked) return true;
  const deadline = state.value?.withdrawal_deadline;
  if (!deadline) return false;
  const parsed = Date.parse(deadline);
  return Number.isFinite(parsed) && now.value >= parsed;
});
const editable = computed(() => !busy.value && !pending.value && !isLocked.value);
const canCreateTeam = computed(() =>
  Boolean(state.value?.can_create_team) && !blockedFromCreating.value,
);
const canSelect = computed(() =>
  editable.value && (canCreateTeam.value || Boolean(team.value?.actions.can_add_members)),
);
const graceCountdown = computed(() => {
  const expiry = team.value?.grace_expires_at;
  if (!expiry) return '';
  return formatTeamCountdown(teamRemainingSeconds(expiry, now.value));
});
const capacitySummary = computed(() => {
  const activity = props.activity;
  const confirmed = activity.confirmed_team_count ?? 0;
  const maxTeams = activity.max_teams;
  const waiting = activity.waitlisted_team_count ?? 0;
  const maxWaiting = activity.max_waitlisted_teams;
  return {
    confirmedText: `${confirmed} / ${maxTeams ?? 'Unlimited'} confirmed teams`,
    waitingText: `${waiting} / ${maxWaiting ?? 'Unlimited'} waiting teams`,
    membersText: `${activity.registered_member_count ?? 0} members registered`,
  };
});

function formatDateTime(value?: string | null): string {
  if (!value) return 'TBD';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'TBD' : date.toLocaleString();
}

function candidateUnavailableLabel(candidate: TeamCandidate): string {
  return candidate.unavailability_code
    ? TEAM_UNAVAILABILITY_LABELS[candidate.unavailability_code]
    : 'Unavailable';
}

async function refresh(clearError = false): Promise<void> {
  if (busy.value || refreshing.value) return;
  if (clearError) error.value = '';
  refreshing.value = true;
  try {
    const result = await getMyTeam(props.activity.id);
    state.value = result;
    emit('loaded', result);
    clockOffset = teamClockOffset(result.server_time);
    now.value = Date.now() + clockOffset;
  } catch (caught) {
    error.value = parseTeamError(caught, 'Could not refresh team registration').message;
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

watch(query, (value) => {
  clearTimeout(searchTimer);
  const request = ++searchSequence;
  candidates.value = [];
  searchError.value = '';
  searching.value = false;
  const trimmed = value.trim();
  if (trimmed.length < 2 || !canSelect.value) return;
  searching.value = true;
  searchTimer = setTimeout(async () => {
    try {
      const results = await searchTeamCandidates(props.activity.id, trimmed);
      if (request !== searchSequence) return;
      const selfId = state.value?.student_id;
      const memberIds = new Set((team.value?.members ?? []).map((member) => member.student_id));
      candidates.value = results.filter(
        (candidate) => candidate.student_id !== selfId && !memberIds.has(candidate.student_id),
      );
    } catch (caught) {
      if (request === searchSequence) {
        searchError.value = parseTeamError(caught, 'Search failed').message;
      }
    } finally {
      if (request === searchSequence) searching.value = false;
    }
  }, 300);
});

function selectCandidate(candidate: TeamCandidate): void {
  if (!editable.value || !canSelect.value || !candidate.selectable) return;
  if (selectedCount.value >= maximum.value) return;
  if (selected.value.some((item) => item.student_id === candidate.student_id)) return;
  selected.value.push(candidate);
}

function removeSelected(candidate: TeamCandidate): void {
  if (!editable.value) return;
  selected.value = selected.value.filter((item) => item.student_id !== candidate.student_id);
}

function confirmAction(message: string): Promise<boolean> {
  return new Promise((resolve) => {
    uni.showModal({
      title: 'Team registration',
      content: message,
      success: (result) => resolve(Boolean(result.confirm)),
      fail: () => resolve(false),
    });
  });
}

function handleError(errorCode: string, details: Record<string, unknown>): void {
  if (errorCode === 'ALREADY_IN_OTHER_ROLE') {
    const conflict = readTeamConflictRole(details);
    if (conflict) {
      const info: OtherActiveRoleInfo = {
        activity_id: conflict.activity_id,
        role_label: conflict.role_label,
        user_state: 'REGISTERED',
      };
      serverOtherRole.value = info;
      emit('role-conflict', info);
    }
  }
  if (errorCode === 'CANCELLED_FROM_EVENT') {
    serverCancelled.value = true;
    emit('cancelled');
  }
}

async function send(): Promise<void> {
  if (!pending.value || busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    await submitTeamMutation(pending.value);
    pending.value = null;
    selected.value = [];
    query.value = '';
    uni.showToast({ title: 'Team updated', icon: 'success' });
    emit('changed');
  } catch (caught) {
    const info = parseTeamError(caught, 'Team update failed');
    error.value = info.message;
    handleError(info.code, info.details);
    if (!ambiguousTeamFailure(caught)) pending.value = null;
  } finally {
    busy.value = false;
    await refresh();
  }
}

async function createTeam(): Promise<void> {
  if (!editable.value || !canCreateTeam.value || !state.value) return;
  const teamName = name.value.trim();
  if (!teamName) {
    error.value = 'Enter a team name.';
    return;
  }
  if (selectedCount.value < minimum.value) {
    error.value = `Select at least ${minimum.value - 1} member${minimum.value - 1 === 1 ? '' : 's'} to reach the minimum team size.`;
    return;
  }
  if (selectedCount.value > maximum.value) {
    error.value = `A team can have at most ${maximum.value} members.`;
    return;
  }
  const confirmed = await confirmAction(
    'The selected students will become team members immediately when you submit. There are no invitations or acceptance steps.',
  );
  if (!confirmed) return;
  pending.value = prepareCreateTeamMutation(
    props.activity.id,
    teamName,
    [state.value.student_id, ...selected.value.map((item) => item.student_id)],
  );
  await send();
}

async function addSelected(): Promise<void> {
  const current = team.value;
  if (!editable.value || !current || !current.actions.can_add_members || !selected.value.length) return;
  if (selectedCount.value > maximum.value) {
    error.value = `A team can have at most ${maximum.value} members.`;
    return;
  }
  const confirmed = await confirmAction('Add the selected students as members immediately?');
  if (!confirmed) return;
  pending.value = prepareAddTeamMembersMutation(
    props.activity.id,
    current.team_id,
    current.version,
    selected.value.map((item) => item.student_id),
  );
  await send();
}

async function removeMember(member: TeamMember): Promise<void> {
  const current = team.value;
  if (!editable.value || !current || !current.actions.can_remove_members) return;
  if (member.student_id === current.leader_student_id) return;
  const confirmed = await confirmAction(`Remove ${member.name} from this team?`);
  if (!confirmed) return;
  pending.value = prepareRemoveTeamMemberMutation(
    props.activity.id,
    current.team_id,
    current.version,
    member.student_id,
  );
  await send();
}

async function leaveTeam(): Promise<void> {
  const current = team.value;
  if (!editable.value || !current || !current.actions.can_leave) return;
  const confirmed = await confirmAction(
    'Leave this team? It may become incomplete and enter a limited grace period.',
  );
  if (!confirmed) return;
  pending.value = prepareLeaveTeamMutation(props.activity.id, current.team_id, current.version);
  await send();
}

async function withdrawTeam(): Promise<void> {
  const current = team.value;
  if (!editable.value || !current || !current.actions.can_withdraw_team) return;
  const confirmed = await confirmAction('Withdraw the whole team and end every member’s registration?');
  if (!confirmed) return;
  pending.value = prepareWithdrawTeamMutation(props.activity.id, current.team_id, current.version);
  await send();
}

function switchToOtherRole(): void {
  const other = effectiveOtherRole.value;
  if (!other) return;
  emit('switch-role', other.activity_id);
}

function syncClock(): void {
  now.value = Date.now() + clockOffset;
  const deadline = team.value?.grace_expires_at ?? state.value?.withdrawal_deadline;
  if (!deadline) return;
  const parsed = Date.parse(deadline);
  if (!Number.isFinite(parsed) || now.value < parsed) return;
  const marker = `${team.value?.version ?? 0}:${deadline}`;
  if (lastBoundaryRefresh === marker) return;
  lastBoundaryRefresh = marker;
  void refresh().then(() => emit('changed'));
}

onMounted(() => {
  if (props.initialState?.server_time) {
    clockOffset = teamClockOffset(props.initialState.server_time);
    now.value = Date.now() + clockOffset;
  }
  void refresh();
  tick = setInterval(syncClock, 1000);
});

onShow(() => {
  if (state.value) void refresh();
});

onUnmounted(() => {
  if (tick) clearInterval(tick);
  clearTimeout(searchTimer);
  searchSequence++;
});
</script>

<template>
  <view class="team-panel" role="region" aria-label="Team registration">
    <view class="team-panel-head">
      <view class="team-panel-copy">
        <text class="panel-eyebrow">TEAM REGISTRATION</text>
        <text class="panel-title">{{ team ? 'My team' : 'Register as a team' }}</text>
        <text class="field-hint">{{ minimum }}–{{ maximum }} members, including the leader</text>
      </view>
      <view class="capacity-stack">
        <text class="capacity-pill">{{ capacitySummary.confirmedText }}</text>
        <text class="capacity-pill">{{ capacitySummary.waitingText }}</text>
        <text class="field-hint">{{ capacitySummary.membersText }}</text>
      </view>
    </view>

    <view v-if="effectiveOtherRole" class="notice notice-info" role="status">
      <text class="notice-title">Active role: {{ effectiveOtherRole.role_label }}</text>
      <text class="notice-copy">
        You are already in the {{ effectiveOtherRole.role_label }} role for this event. Withdraw from that role to register a team here.
      </text>
      <button class="notice-action" @click="switchToOtherRole">Go to {{ effectiveOtherRole.role_label }}</button>
    </view>

    <view v-if="isCancelledFromEvent" class="notice notice-error" role="alert">
      <text class="notice-title">Team registration unavailable</text>
      <text class="notice-copy">You were removed from this event by an organizer and can't register for a team here.</text>
    </view>

    <view v-if="blockedReason" class="notice notice-error" role="alert">
      <text class="notice-title">You can't register for this organization's activities right now.</text>
      <text class="notice-copy">{{ blockedReason }}</text>
    </view>

    <view v-if="error" class="notice notice-error" role="alert">
      <text class="notice-title">{{ error }}</text>
    </view>

    <view v-if="pending" class="notice notice-warning" role="status">
      <text class="notice-copy">The result is uncertain. Retry the same action to safely retrieve its result.</text>
      <up-button size="small" :loading="busy" :disabled="busy" @click="send">Retry same action</up-button>
    </view>

    <view v-if="loading" class="panel-loading" role="status">
      <up-loading-icon mode="circle" />
      <text class="field-hint">Loading your team…</text>
    </view>

    <template v-if="state">
      <view class="overview-card">
        <view v-if="team" class="team-heading">
          <text class="team-name">{{ team.name }}</text>
          <text class="status-badge" :class="`status-${team.status.toLowerCase()}`">{{ statusLabel }}</text>
        </view>
        <text class="field-hint">
          Membership deadline: {{ formatDateTime(state.withdrawal_deadline) }}{{ isLocked ? ' · Locked' : '' }}
        </text>
        <text v-if="team?.status === 'GRACE' && team.grace_expires_at" class="notice notice-warning">
          Add members to keep your confirmed spot. Held until {{ formatDateTime(team.grace_expires_at) }} · {{ graceCountdown }} remaining
        </text>
        <text v-if="team?.status === 'WAITLISTED'" class="notice notice-warning">
          Waiting team #{{ team.queue_position ?? '—' }} · {{ team.promotion_eligible ? 'Complete and eligible for a free team place' : 'Incomplete — add members to become eligible' }}
        </text>
        <text v-if="team?.minimum_size_waiver_event_id" class="notice notice-info">
          An organizer approved this roster below the usual minimum size.
        </text>
        <text v-if="team?.historical_view && !team.actions.can_leave && !team.actions.can_withdraw_team" class="notice notice-info">
          {{ teamOutcomeText(team.end_reason) }} {{ team.ended_at ? formatDateTime(team.ended_at) : '' }}
        </text>
      </view>

      <view v-if="team" class="members-section">
        <text class="section-label">Members · {{ team.member_count }}/{{ maximum }}</text>
        <view v-for="member in team.members" :key="member.membership_id" class="student-row">
          <view class="student-avatar">{{ member.name.slice(0, 1).toUpperCase() }}</view>
          <view class="student-copy">
            <text class="student-name">
              {{ member.name }}{{ member.student_id === team.leader_student_id ? ' · Leader' : '' }}
            </text>
            <text class="field-hint">{{ member.university_id }} · {{ member.department }}</text>
          </view>
          <up-button
            v-if="team.actions.can_remove_members && member.student_id !== team.leader_student_id"
            size="mini"
            type="primary"
            plain
            class="row-action"
            :disabled="!editable"
            @click="removeMember(member)"
          >
            Remove
          </up-button>
        </view>
        <text v-if="!team.members.length" class="field-hint">No current members.</text>
      </view>

      <template v-if="!team">
        <text v-if="state.latest_ended" class="notice notice-info">
          Previous membership: {{ teamOutcomeText(state.latest_ended.end_reason) }} {{ state.latest_ended.ended_at ? formatDateTime(state.latest_ended.ended_at) : '' }}
        </text>
        <text v-if="!state.can_create_team && !blockedFromCreating" class="field-hint">
          Team creation is currently unavailable.
        </text>
        <view v-else-if="canCreateTeam" class="form-field">
          <text class="section-label">Team name</text>
          <up-input v-model="name" :disabled="!editable" :maxlength="100" placeholder="Give your team a name" border="surround" clearable />
        </view>
      </template>

      <view v-if="canSelect" class="selection-section">
        <text class="section-label">{{ team ? 'Add members' : 'Choose members' }}</text>
        <text class="field-hint">
          {{ team ? 'Current and selected members' : 'You are included as the team leader' }} · {{ selectedCount }}/{{ maximum }}
        </text>
        <up-input v-model="query" :disabled="!editable" placeholder="Search name or student ID" prefixIcon="search" border="surround" clearable />
        <view v-if="searching" class="search-state" role="status">
          <up-loading-icon mode="circle" />
          <text class="field-hint">Searching…</text>
        </view>
        <text v-else-if="searchError" class="notice notice-error" role="alert">{{ searchError }}</text>
        <text v-else-if="query.trim().length < 2" class="field-hint">Enter at least 2 characters to search students.</text>
        <text v-else-if="!candidates.length" class="field-hint">No students found.</text>
        <view
          v-for="candidate in candidates"
          :key="candidate.student_id"
          class="student-row"
          :class="{ unavailable: !candidate.selectable || selectedCount >= maximum }"
          role="button"
          :aria-label="`Select ${candidate.name}`"
          @click="selectCandidate(candidate)"
        >
          <view class="student-avatar">{{ candidate.name.slice(0, 1).toUpperCase() }}</view>
          <view class="student-copy">
            <text class="student-name">{{ candidate.name }}</text>
            <text class="field-hint">{{ candidate.university_id }} · {{ candidate.department }}</text>
          </view>
          <text v-if="!candidate.selectable" class="field-hint">{{ candidateUnavailableLabel(candidate) }}</text>
          <up-icon v-else-if="selected.some((item) => item.student_id === candidate.student_id)" name="checkmark-circle-fill" color="#E63946" size="22" />
          <up-icon v-else-if="editable && selectedCount < maximum" name="plus-circle" color="#E63946" size="22" />
        </view>

        <view v-if="selected.length" class="selected-members">
          <text class="section-label">Selected · {{ selected.length }}</text>
          <view v-for="candidate in selected" :key="candidate.student_id" class="student-row">
            <view class="student-copy">
              <text class="student-name">{{ candidate.name }}</text>
              <text class="field-hint">{{ candidate.university_id }}</text>
            </view>
            <up-button
              size="mini"
              plain
              type="primary"
              class="row-action"
              :disabled="!editable"
              @click="removeSelected(candidate)"
            >
              Remove
            </up-button>
          </view>
        </view>
        <text class="notice notice-info">Selected students are registered immediately when you submit. No invitation or acceptance is needed.</text>
      </view>

      <view v-if="team && (team.actions.can_leave || team.actions.can_withdraw_team)" class="team-actions">
        <up-button
          v-if="team.actions.can_leave"
          type="primary"
          plain
          :disabled="!editable"
          @click="leaveTeam"
        >
          Leave team
        </up-button>
        <up-button
          v-if="team.actions.can_withdraw_team"
          type="primary"
          plain
          :disabled="!editable"
          @click="withdrawTeam"
        >
          Withdraw whole team
        </up-button>
      </view>

      <view v-if="team?.actions.can_add_members" class="primary-action">
        <up-button
          type="primary"
          :loading="busy"
          :disabled="!editable || !selected.length"
          @click="addSelected"
        >
          Add selected members
        </up-button>
      </view>
      <view v-else-if="!team && canCreateTeam" class="primary-action">
        <up-button
          type="primary"
          :loading="busy"
          :disabled="!editable || !name.trim() || selectedCount < minimum"
          @click="createTeam"
        >
          Create team
        </up-button>
      </view>

      <up-button
        size="small"
        :loading="refreshing"
        :disabled="busy || refreshing"
        :custom-style="{ border: '0', color: '#666666', background: 'transparent' }"
        @click="refresh(true)"
      >
        Refresh team status
      </up-button>
    </template>

    <up-button v-if="!state && !loading" type="primary" plain :loading="refreshing" @click="refresh(true)">
      Retry loading team
    </up-button>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.team-panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: $spacing-md;
  border-radius: $radius-lg;
  border: 1px solid $border;
  background: $surface;
  box-shadow: $shadow-ambient;
  color: $text-primary;
  font-family: $font-family;
  overflow-wrap: anywhere;
}

.team-panel * {
  box-sizing: border-box;
  max-width: 100%;
}

.team-panel :deep(.u-button) {
  font-family: $font-family;
}

.team-panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: $spacing-sm;
}

.team-panel-copy,
.capacity-stack {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  min-width: 0;
  flex: 1 1 280rpx;
}

.capacity-stack {
  align-items: flex-start;
}

.panel-eyebrow {
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
  letter-spacing: 1.5rpx;
  color: $text-secondary;
}

.panel-title {
  font-size: $h3-size;
  font-weight: $h3-weight;
  line-height: $h3-line;
  overflow-wrap: anywhere;
}

.capacity-pill {
  display: inline-block;
  padding: 4rpx 12rpx;
  border-radius: $radius-full;
  background: $surface-container-low;
  color: $text-secondary;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
  line-height: 1.4;
}

.field-hint {
  display: block;
  color: $text-secondary;
  font-size: $label-bold-size;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.section-label {
  display: block;
  font-size: $body-md-size;
  font-weight: $label-bold-weight;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.overview-card {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  min-width: 0;
  padding: $spacing-md;
  border-radius: $radius-md;
  background: $surface-container-low;
}

.team-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: $spacing-xs;
  min-width: 0;
}

.team-name {
  flex: 1 1 auto;
  min-width: 0;
  font-size: $h3-size;
  font-weight: $h3-weight;
  overflow-wrap: anywhere;
}

.status-badge {
  flex-shrink: 0;
  padding: 6rpx 14rpx;
  border-radius: $radius;
  background: rgba($warning, 0.12);
  color: #92400e;
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
  max-width: 100%;
}

.status-badge.status-confirmed {
  background: rgba($success, 0.12);
  color: #166534;
}

.status-badge.status-cancelled,
.status-badge.status-withdrawn,
.status-badge.status-expired {
  background: $surface-container-low;
  color: $text-secondary;
}

.form-field,
.selection-section,
.members-section,
.selected-members,
.team-actions {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  min-width: 0;
}

.team-actions :deep(.u-button),
.primary-action :deep(.u-button) {
  width: 100%;
  margin: 0;
}

.student-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16rpx;
  min-width: 0;
  padding: 20rpx 0;
  border-bottom: 1rpx solid $divider;
}

.student-avatar {
  flex-shrink: 0;
  width: 68rpx;
  height: 68rpx;
  border-radius: $radius-full;
  display: flex;
  align-items: center;
  justify-content: center;
  background: $primary-gradient;
  color: $text-on-primary;
  font-size: $body-md-size;
  font-weight: 800;
}

.student-copy {
  flex: 1 1 180rpx;
  min-width: 0;
  overflow-wrap: anywhere;
}

.student-name {
  display: block;
  font-size: $body-md-size;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.row-action {
  flex-shrink: 0;
  width: auto;
  margin: 0;
}

.unavailable {
  opacity: 0.55;
}

.notice {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  min-width: 0;
  padding: $spacing-sm;
  border-radius: $radius;
  background: rgba($warning, 0.1);
  color: $text-primary;
  font-size: $label-bold-size;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.notice-error {
  background: rgba($error, 0.08);
  color: #991b1b;
}

.notice-info {
  background: rgba($info, 0.08);
  color: #1e3a8a;
}

.notice-warning {
  background: rgba($warning, 0.1);
  color: #92400e;
}

.notice-title {
  font-weight: $label-bold-weight;
}

.notice-copy {
  display: block;
  overflow-wrap: anywhere;
}

.notice-action {
  align-self: flex-start;
  min-height: 44px;
  margin: 0;
  padding: 0 20rpx;
  border: 1px solid rgba($info, 0.35);
  border-radius: $radius;
  background: $surface;
  color: #1e3a8a;
  font-family: $font-family;
  font-size: $label-bold-size;
  font-weight: $label-bold-weight;
  line-height: 44px;
}

.notice-action::after {
  border: 0;
}

.panel-loading,
.search-state {
  min-height: 120rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: $spacing-sm;
  color: $text-secondary;
  font-size: $body-md-size;
}

@media screen and (max-width: 360px) {
  .team-panel {
    padding: $spacing-sm;
  }

  .student-row {
    gap: 12rpx;
  }
}
</style>
