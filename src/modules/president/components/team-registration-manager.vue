<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import type { ActivityRegistrationsResponse } from '@/app/data/models/activity.models';
import {
  TEAM_STATUSES,
  TEAM_STATUS_LABELS,
  readTeamActorLabel,
  type Team,
  type TeamAdminAction,
  type TeamAdminActionKind,
  type TeamCandidate,
  type TeamEvent,
} from '@/app/data/models/team.models';
import { parseTeamError } from '@/app/data/models/team-client';
import {
  ambiguousTeamFailure,
  getActivityTeamEvents,
  getTeam,
  getTeamEvents,
  getTeams,
  prepareTeamAdminMutation,
  searchTeamCandidates,
  submitTeamMutation,
  type TeamMutation,
} from '@/app/data/api/teams.api';

interface ManagerSession {
  id: number;
  session_number?: number;
  session_date?: string;
  start_time: string;
  end_time: string;
  location?: string | null;
}

interface PendingAction {
  mutation: TeamMutation;
}

const props = defineProps<{
  activityId: number;
  summary?: ActivityRegistrationsResponse | null;
  parentActivityId?: number | null;
  activityStatus?: string | null;
  sessions?: ManagerSession[];
  canAdminister?: boolean;
  maxTeams?: number | null;
  teamSizeMin?: number | null;
  teamSizeMax?: number | null;
  teamGraceSeconds?: number | null;
}>();

const emit = defineEmits<{
  changed: [];
  'open-host': [activityId: number];
}>();

const allowAdminister = computed(() => props.canAdminister !== false);
const managerSummary = computed(() => props.summary ?? null);
const isChildTeamActivity = computed(() => {
  const parentId = Number(props.parentActivityId);
  return Number.isFinite(parentId) && parentId > 0;
});

const showSheet = ref(false);
const sheetTab = ref<'roster' | 'manage' | 'history'>('roster');
const activityHistory = ref(false);
const operation = ref<TeamAdminActionKind>('add_member');
const searching = ref(false);
const searchError = ref('');
const statusLabels = TEAM_STATUS_LABELS;
const statuses = ['', ...TEAM_STATUSES] as string[];
const teams = ref<Team[]>([]);
const cursor = ref<number | null>(null);
const status = ref('');
const busy = ref(false);
const error = ref('');
const success = ref('');
const selectedTeam = ref<Team | null>(null);
const reason = ref('');
const memberId = ref<number | null>(null);
const selected = ref<TeamCandidate[]>([]);
const query = ref('');
const candidates = ref<TeamCandidate[]>([]);
const removeOldLeader = ref(false);
const underMinimum = ref(0);
const events = ref<TeamEvent[]>([]);
const eventCursor = ref<number | null>(null);
const auditScope = ref<'team' | 'activity'>('team');
const auditLoaded = ref(false);
const pending = ref<PendingAction | null>(null);

let searchSequence = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;

function formatDateTime(value?: string | null): string {
  if (!value) return 'TBD';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'TBD' : date.toLocaleString();
}

function formatHistoryTime(value?: string | null): string {
  if (!value) return 'TBD';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'TBD';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function sameInstant(left?: string | null, right?: string | null): boolean {
  if (!left || !right) return left === right;
  const leftTime = Date.parse(left);
  const rightTime = Date.parse(right);
  if (Number.isNaN(leftTime) || Number.isNaN(rightTime)) return left === right;
  return leftTime === rightTime;
}

function historyTimeLabel(event: TeamEvent): string {
  const effective = formatHistoryTime(event.effective_at);
  if (sameInstant(event.effective_at, event.recorded_at)) {
    return `Effective & recorded ${effective}`;
  }
  return `Effective ${effective} · Recorded ${formatHistoryTime(event.recorded_at)}`;
}

const HISTORY_EVENT_LABELS: Record<string, string> = {
  ADMIN_ADD_MEMBER: 'Member added',
  ADMIN_REMOVE_MEMBER: 'Member removed',
  ADMIN_REPLACE_LEADER: 'Team leader replaced',
  ADMIN_CONFIRM_TEAM: 'Team confirmed',
  ADMIN_CANCEL_TEAM: 'Team cancelled',
  ADMIN_REINSTATE_TEAM: 'Team reinstated',
  SCHEDULE_CORRECTED: 'Schedule corrected',
  CORRECT_TEAM_SCHEDULE: 'Schedule corrected',
  ACTIVITY_CANCELLED: 'Activity cancelled',
  TEAM_ACTIVITY_CANCELLED: 'Activity cancelled',
};

function historyEventLabel(eventType: string): string {
  const key = String(eventType || '').toUpperCase();
  if (HISTORY_EVENT_LABELS[key]) return HISTORY_EVENT_LABELS[key];
  return key
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (character) => character.toUpperCase());
}

function historyEventIcon(eventType: string): string {
  const key = String(eventType || '').toUpperCase();
  if (key.includes('SCHEDULE')) return 'calendar';
  if (key.includes('MEMBER') || key.includes('LEADER') || key.includes('TEAM')) return 'account';
  return 'clock';
}

function initialsFor(name: string): string {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
}

function teamAvatarTone(team: Team): 'red' | 'amber' | 'blue' | 'green' {
  const tones = ['red', 'amber', 'blue', 'green'] as const;
  return tones[Math.abs(Number(team.team_id) || 0) % tones.length];
}

function teamLeaderName(team: Team): string {
  return team.members.find((member) => member.student_id === team.leader_student_id)?.name
    || 'No leader assigned';
}

const active = (team: Team): boolean => ['CONFIRMED', 'GRACE', 'WAITLISTED'].includes(team.status);
const formDisabled = computed(() => busy.value || Boolean(pending.value));
const canManageSelectedTeam = computed(() =>
  allowAdminister.value && selectedTeam.value?.actions.can_administer === true,
);

const operations = computed<Array<{ value: TeamAdminActionKind; label: string }>>(() => {
  const team = selectedTeam.value;
  if (!team) return [];
  if (!active(team)) return [{ value: 'reinstate_team', label: 'Reinstate team' }];
  return [
    { value: 'add_member', label: 'Add members' },
    { value: 'remove_member', label: 'Remove member' },
    { value: 'replace_leader', label: 'Replace leader' },
    ...(team.status === 'WAITLISTED' && !team.membership_locked
      ? [{ value: 'confirm_team' as const, label: 'Confirm waiting team' }]
      : []),
    { value: 'cancel_team', label: 'Cancel team' },
  ];
});
const needsCandidates = computed(() =>
  ['add_member', 'replace_leader', 'reinstate_team'].includes(operation.value),
);
const memberOptions = computed<Array<{ student_id: number; name: string; university_id: string }>>(() => {
  if (!selectedTeam.value) return [];
  if (operation.value === 'reinstate_team') return selected.value;
  if (operation.value === 'replace_leader') {
    return [...selectedTeam.value.members, ...selected.value];
  }
  return selectedTeam.value.members;
});
const needsMember = computed(() =>
  ['remove_member', 'replace_leader', 'reinstate_team'].includes(operation.value),
);
const needsMinimumPolicy = computed(() =>
  ['remove_member', 'replace_leader'].includes(operation.value),
);
const minimumOptions = computed(() => [
  {
    value: 0,
    label: selectedTeam.value?.membership_locked
      ? 'Reject if below minimum'
      : 'Use grace if below minimum',
  },
  ...(selectedTeam.value?.membership_locked
    ? [{ value: 1, label: 'Retain place with an audited waiver' }]
    : []),
  { value: 2, label: 'Cancel the team if below minimum' },
]);
const actionLabel = computed(() =>
  operations.value.find((item) => item.value === operation.value)?.label ?? 'Save changes',
);
const canSubmitTeamAction = computed(() => {
  const team = selectedTeam.value;
  if (!team || !canManageSelectedTeam.value || formDisabled.value || !reason.value.trim()) {
    return false;
  }
  if (!operations.value.some((item) => item.value === operation.value)) return false;
  if (needsMember.value && !memberOptions.value.some((member) => member.student_id === memberId.value)) {
    return false;
  }
  if (operation.value === 'add_member') {
    return selected.value.length > 0
      && team.member_count + selected.value.length <= team.team_size_max;
  }
  if (operation.value === 'reinstate_team') {
    return selected.value.length >= team.team_size_min
      && selected.value.length <= team.team_size_max;
  }
  if (operation.value === 'confirm_team') return team.complete;
  return true;
});

const confirmedCount = computed(() => {
  const summaryCount = props.summary?.confirmed_team_count ?? 0;
  if (summaryCount > 0) return summaryCount;
  return teams.value.filter((team) => team.status === 'CONFIRMED' || team.status === 'GRACE').length;
});
const memberCount = computed(() => {
  const summaryCount = props.summary?.registered_member_count ?? 0;
  if (summaryCount > 0) return summaryCount;
  return teams.value
    .filter((team) => team.status === 'CONFIRMED' || team.status === 'GRACE')
    .reduce((total, team) => total + team.member_count, 0);
});
const activityTitle = computed(() =>
  props.summary?.activity_title || teams.value[0]?.activity_title || 'Activity teams',
);
const teamLimit = computed(() =>
  props.summary?.max_teams ?? props.maxTeams ?? null,
);
const teamGraceSeconds = computed(() =>
  props.summary?.team_grace_seconds ?? props.teamGraceSeconds ?? null,
);
const teamSizeSummary = computed(() => {
  const min = props.summary?.team_size_min ?? props.teamSizeMin ?? teams.value[0]?.team_size_min;
  const max = props.summary?.team_size_max ?? props.teamSizeMax ?? teams.value[0]?.team_size_max;
  return min && max ? `${min}–${max} members per team` : 'Manage registrations by team';
});
const teamLimitNumber = computed<number | null>(() => {
  const raw = teamLimit.value;
  if (raw === null || raw === undefined) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
});
const teamCapacityPercent = computed(() => {
  if (teamLimitNumber.value === null) return 0;
  return Math.min(100, Math.max(0, Math.round((confirmedCount.value / teamLimitNumber.value) * 100)));
});
const teamCapacityText = computed(() => (
  teamLimitNumber.value === null
    ? `${confirmedCount.value === 1 ? 'team place' : 'team places'} filled`
    : `of ${teamLimitNumber.value} team places filled`
));
const teamCapacitySide = computed(() => {
  if (teamLimitNumber.value === null) return 'No team limit';
  const remaining = Math.max(0, teamLimitNumber.value - confirmedCount.value);
  return `${remaining} left`;
});
const teamNamesById = computed(() => {
  const map = new Map<number, string>();
  for (const team of teams.value) map.set(team.team_id, team.name);
  if (selectedTeam.value) map.set(selectedTeam.value.team_id, selectedTeam.value.name);
  return map;
});
const studentNamesById = computed(() => {
  const map = new Map<number, string>();
  for (const team of teams.value) {
    for (const member of team.members) map.set(member.student_id, member.name);
  }
  if (selectedTeam.value) {
    for (const member of selectedTeam.value.members) map.set(member.student_id, member.name);
  }
  return map;
});

function statusLabelFor(value: string): string {
  if (!value) return 'All teams';
  return statusLabels[value as keyof typeof statusLabels] ?? value;
}

const emptyTeamsText = computed(() => {
  if (!status.value) return 'No teams yet';
  const label = statusLabels[status.value as keyof typeof statusLabels];
  return label ? `No ${label.toLowerCase()} teams` : 'No teams yet';
});

function historyScopeLabel(event: TeamEvent): string {
  if (event.team_id === null) return 'All teams';
  return teamNamesById.value.get(event.team_id) || 'Team';
}

interface HistoryPerson {
  id: number;
  name: string;
  initials: string;
}

function affectedPeople(event: TeamEvent): HistoryPerson[] {
  const ids = event.affected_student_ids ?? [];
  if (ids.length > 2) return [];
  const people: HistoryPerson[] = [];
  for (const id of ids) {
    const name = studentNamesById.value.get(id);
    if (!name) return [];
    people.push({ id, name, initials: initialsFor(name) });
  }
  return people;
}

function affectedCountLabel(event: TeamEvent): string {
  const count = event.affected_student_ids?.length ?? 0;
  return `${count} ${count === 1 ? 'student' : 'students'} affected`;
}

function resetActionForm(): void {
  selected.value = [];
  query.value = '';
  candidates.value = [];
  memberId.value = null;
  removeOldLeader.value = false;
  underMinimum.value = 0;
  reason.value = '';
}

async function load(append = false, preserveError = false): Promise<void> {
  if (busy.value || !allowAdminister.value) return;
  busy.value = true;
  if (!preserveError) error.value = '';
  try {
    const page = await getTeams(props.activityId, {
      cursor: append ? cursor.value ?? 0 : 0,
      status: status.value,
    });
    teams.value = append ? [...teams.value, ...page.teams] : page.teams;
    cursor.value = page.next_cursor;
  } catch (caught) {
    error.value = parseTeamError(caught, 'Could not load teams').message;
  } finally {
    busy.value = false;
  }
}

async function refresh(): Promise<void> {
  if (busy.value) return;
  await load();
  emit('changed');
}

function filterTeams(value: string): void {
  if (formDisabled.value) return;
  status.value = value;
  void load();
}

function closeSheet(): void {
  if (!busy.value) showSheet.value = false;
}

function openTeam(team: Team): void {
  if (busy.value) return;
  if (pending.value) {
    showSheet.value = true;
    return;
  }
  showSheet.value = true;
  sheetTab.value = 'roster';
  activityHistory.value = false;
  success.value = '';
  error.value = '';
  selectedTeam.value = team;
  operation.value = active(team) ? 'add_member' : 'reinstate_team';
  resetActionForm();
  auditScope.value = 'team';
  auditLoaded.value = false;
  events.value = [];
  eventCursor.value = null;
}

function chooseOperation(index: number): void {
  if (formDisabled.value) return;
  const next = operations.value[index];
  if (!next) return;
  operation.value = next.value;
  resetActionForm();
}

async function openHistory(scope: 'team' | 'activity'): Promise<void> {
  if (busy.value || !allowAdminister.value) return;
  if (scope === 'team' && !selectedTeam.value) return;
  activityHistory.value = scope === 'activity';
  showSheet.value = true;
  sheetTab.value = 'history';
  auditLoaded.value = false;
  events.value = [];
  eventCursor.value = null;
  await history(false, scope);
}

async function history(
  append = false,
  scope: 'team' | 'activity' = auditScope.value,
): Promise<void> {
  if (!allowAdminister.value || busy.value) return;
  if (scope === 'team' && !selectedTeam.value) return;
  busy.value = true;
  error.value = '';
  try {
    const nextCursor = append ? eventCursor.value ?? undefined : undefined;
    const page = scope === 'activity'
      ? await getActivityTeamEvents(props.activityId, nextCursor)
      : await getTeamEvents(props.activityId, selectedTeam.value!.team_id, nextCursor);
    auditScope.value = scope;
    auditLoaded.value = true;
    events.value = append ? [...events.value, ...page.events] : page.events;
    eventCursor.value = page.next_cursor;
  } catch (caught) {
    error.value = parseTeamError(caught, 'Could not load audit history').message;
  } finally {
    busy.value = false;
  }
}

function selectCandidate(candidate: TeamCandidate): void {
  const team = selectedTeam.value;
  if (!team || !candidate.selectable || formDisabled.value || !needsCandidates.value) return;
  if (operation.value !== 'reinstate_team'
    && team.members.some((member) => member.student_id === candidate.student_id)) {
    return;
  }
  if (selected.value.some((item) => item.student_id === candidate.student_id)) return;
  const reserved = operation.value === 'add_member' ? team.member_count : 0;
  const maxExtra = Math.max(0, team.team_size_max - reserved);
  if (selected.value.length >= maxExtra) return;
  selected.value.push(candidate);
}

function removeSelected(candidate: TeamCandidate): void {
  if (formDisabled.value) return;
  selected.value = selected.value.filter((item) => item.student_id !== candidate.student_id);
}

function minimumPolicy(): { retain_confirmed_under_minimum: boolean; cancel_if_under_minimum: boolean } {
  return {
    retain_confirmed_under_minimum: underMinimum.value === 1,
    cancel_if_under_minimum: underMinimum.value === 2,
  };
}

async function applyTeamAction(): Promise<void> {
  const team = selectedTeam.value;
  if (!canSubmitTeamAction.value || !team) return;
  let action: TeamAdminAction;
  switch (operation.value) {
    case 'add_member':
      action = { action: 'add_member', student_ids: selected.value.map((item) => item.student_id) };
      break;
    case 'remove_member':
      action = { action: 'remove_member', student_id: memberId.value!, ...minimumPolicy() };
      break;
    case 'replace_leader':
      action = {
        action: 'replace_leader',
        leader_student_id: memberId.value!,
        remove_old_leader: removeOldLeader.value,
        ...minimumPolicy(),
      };
      break;
    case 'reinstate_team':
      action = {
        action: 'reinstate_team',
        member_student_ids: selected.value.map((item) => item.student_id),
        leader_student_id: memberId.value!,
      };
      break;
    default:
      action = { action: operation.value } as TeamAdminAction;
      break;
  }
  const confirmed = await new Promise<boolean>((resolve) => {
    uni.showModal({
      title: actionLabel.value,
      content: `${actionLabel.value} for ${team.name}? Your reason will be saved in the team history.`,
      confirmColor: '#E63946',
      success: (result) => resolve(Boolean(result.confirm)),
      fail: () => resolve(false),
    });
  });
  if (!confirmed) return;
  pending.value = {
    mutation: prepareTeamAdminMutation(props.activityId, team, reason.value, action),
  };
  await sendPending();
}

async function sendPending(): Promise<void> {
  if (!pending.value || busy.value) return;
  const current = pending.value;
  busy.value = true;
  error.value = '';
  success.value = '';
  try {
    const updated = await submitTeamMutation(current.mutation);
    pending.value = null;
    selectedTeam.value = updated;
    success.value = 'Team updated. Your reason was saved in its audit history.';
    selected.value = [];
    query.value = '';
    memberId.value = null;
    if (selectedTeam.value) {
      sheetTab.value = 'roster';
      operation.value = active(selectedTeam.value) ? 'add_member' : 'reinstate_team';
    }
    auditLoaded.value = false;
    events.value = [];
    emit('changed');
  } catch (caught) {
    const info = parseTeamError(caught, 'Action failed');
    error.value = info.message;
    if (!ambiguousTeamFailure(caught)) pending.value = null;
  } finally {
    if (selectedTeam.value) {
      try {
        selectedTeam.value = await getTeam(props.activityId, selectedTeam.value.team_id);
      } catch {
        // Keep the last known roster so a failed action remains reviewable.
      }
    }
    busy.value = false;
    await load(false, true);
  }
}

function openHost(): void {
  if (isChildTeamActivity.value) emit('open-host', Number(props.parentActivityId));
}

watch(query, (value) => {
  const sequence = ++searchSequence;
  clearTimeout(searchTimer);
  candidates.value = [];
  searchError.value = '';
  searching.value = false;
  if (value.trim().length < 2 || !needsCandidates.value || formDisabled.value) return;
  searching.value = true;
  searchTimer = setTimeout(async () => {
    try {
      const results = await searchTeamCandidates(props.activityId, value.trim());
      if (searchSequence === sequence) candidates.value = results;
    } catch (caught) {
      if (searchSequence === sequence) {
        searchError.value = parseTeamError(caught, 'Search failed').message;
      }
    } finally {
      if (searchSequence === sequence) searching.value = false;
    }
  }, 300);
});

onMounted(() => {
  if (allowAdminister.value) void load();
});

onShow(() => {
  if (allowAdminister.value && !busy.value && teams.value.length) void load();
});

onUnmounted(() => {
  clearTimeout(searchTimer);
  searchSequence++;
});

defineExpose({ reload: () => load(false) });
</script>

<template>
  <view class="manager">
    <view class="page-heading">
      <view class="heading-copy">
        <text class="eyebrow">ACTIVITY ROSTER</text>
        <text class="page-title">Team registrations</text>
      </view>
      <button
        v-if="allowAdminister"
        class="history-pill"
        aria-label="Activity history"
        :disabled="busy || Boolean(pending)"
        @click="openHistory('activity')"
      >
        <up-icon name="clock" size="14" color="#344054" />
        <text>History</text>
      </button>
    </view>

    <view class="summary-card">
      <view class="summary-top">
        <view class="summary-title-wrap">
          <text class="summary-title">{{ activityTitle }}</text>
          <text
            v-if="activityStatus"
            class="tiny-pill"
            :class="activityStatus === 'PUBLISHED' ? 'published' : 'draft'"
          >{{ activityStatus }}</text>
        </view>
      </view>
      <view class="summary-meta">
        <text class="mini-meta">{{ memberCount }} {{ memberCount === 1 ? 'member' : 'members' }}</text>
        <text class="mini-meta">{{ teamSizeSummary }}</text>
        <text v-if="teamGraceSeconds" class="mini-meta">
          Grace period {{ Math.max(1, Math.round(teamGraceSeconds / 60)) }} minutes
        </text>
      </view>
      <view class="capacity-block">
        <view class="capacity-row">
          <view class="capacity-left">
            <text class="capacity-value">{{ confirmedCount }}</text>
            <text class="capacity-main">{{ teamCapacityText }}</text>
          </view>
          <text class="capacity-side">{{ teamCapacitySide }}</text>
        </view>
        <view v-if="teamLimitNumber !== null" class="capacity-track">
          <view class="capacity-fill" :style="{ width: `${teamCapacityPercent}%` }" />
        </view>
      </view>
    </view>

    <view v-if="!allowAdminister" class="notice" role="status">
      <text>Team management requires the organization president.</text>
    </view>

    <template v-else>
      <view v-if="error && !showSheet" class="notice error" role="alert">
        <text>{{ error }}</text>
        <up-button size="small" plain @click="load()">Try again</up-button>
      </view>
      <view v-if="success && !showSheet" class="notice success" role="status">{{ success }}</view>
      <view v-if="pending && !showSheet" class="notice" role="status">
        <text>An update needs confirmation. Retry the same action safely.</text>
        <up-button size="small" :loading="busy" :disabled="busy" @click="sendPending">Retry same action</up-button>
      </view>

      <scroll-view scroll-x class="status-tabs">
        <view class="tabs-row">
          <view
            v-for="value in statuses"
            :key="value"
            class="status-tab"
            :class="{ selected: status === value }"
            role="button"
            :aria-label="statusLabelFor(value)"
            @click="filterTeams(value)"
          >
            {{ statusLabelFor(value) }}
          </view>
        </view>
      </scroll-view>

      <view class="list-toolbar">
        <text class="teams-count">{{ teams.length }} {{ teams.length === 1 ? 'team' : 'teams' }} shown{{ cursor ? ' · More available' : '' }}</text>
        <button class="refresh-btn" :disabled="busy" aria-label="Refresh teams" @click="refresh">
          <up-icon name="reload" size="12" color="#5D6472" />
          <text>{{ busy && !showSheet ? 'Refreshing…' : 'Refresh' }}</text>
        </button>
      </view>

      <view v-if="busy && !teams.length" class="empty-state" role="status">
        <up-loading-icon mode="circle" />
        <text class="hint">Loading teams…</text>
      </view>

      <view v-else class="team-list">
        <view
          v-for="team in teams"
          :key="team.team_id"
          class="team-card"
          role="button"
          :aria-label="`View ${team.name}`"
          @click="openTeam(team)"
        >
          <view class="avatar" :class="`avatar-${teamAvatarTone(team)}`">{{ initialsFor(team.name) }}</view>
          <view class="team-copy">
            <view class="name-row">
              <text class="team-name">{{ team.name }}</text>
              <text class="badge" :class="`badge-${team.status.toLowerCase()}`">{{ statusLabels[team.status] }}</text>
            </view>
            <view class="team-sub">
              <up-icon name="account" size="12" color="#667085" />
              <text>{{ teamLeaderName(team) }} · {{ team.member_count }} {{ team.member_count === 1 ? 'member' : 'members' }}</text>
            </view>
            <view v-if="team.status === 'GRACE' && team.grace_expires_at" class="team-alert amber">
              <up-icon name="clock" size="12" color="#B54708" />
              <text>Add members by {{ formatDateTime(team.grace_expires_at) }}</text>
            </view>
            <view v-else-if="team.status === 'WAITLISTED'" class="team-alert blue">
              <up-icon name="list" size="12" color="#175CD3" />
              <text>Queue #{{ team.queue_position ?? '—' }} · {{ team.promotion_eligible ? 'Eligible for a place' : 'Needs members' }}</text>
            </view>
          </view>
          <up-icon name="arrow-right" color="#98A2B3" size="16" />
        </view>
      </view>

      <view v-if="!busy && !error && !teams.length" class="empty-state">
        <up-empty mode="list" :text="emptyTeamsText" />
      </view>

      <up-button v-if="cursor !== null" type="primary" plain :loading="busy" :disabled="busy" @click="load(true)">
        Load more teams
      </up-button>

      <view class="roster-footnote">
        <text>Sessions are managed on the Host activity</text>
        <button v-if="isChildTeamActivity" class="host-link-btn" @click="openHost">
          <text>Open Host activity</text>
          <up-icon name="arrow-right" size="11" color="#B42318" />
        </button>
      </view>
    </template>

    <!-- Native uni confirmations and toasts use z-index 999 on H5. -->
    <up-popup
      v-model:show="showSheet"
      mode="bottom"
      round="24"
      :z-index="990"
      :close-on-click-overlay="!busy"
      :safe-area-inset-bottom="false"
    >
      <view class="team-sheet">
        <view class="sheet-handle" />
        <view class="sheet-heading">
          <view class="heading-copy">
            <text class="sheet-title">{{ activityHistory ? 'Activity history' : selectedTeam?.name }}</text>
            <text v-if="selectedTeam && !activityHistory" class="hint">
              {{ statusLabels[selectedTeam.status] }} · {{ selectedTeam.member_count }} members
            </text>
          </view>
          <button
            :disabled="busy"
            class="close-button"
            aria-label="Close team details"
            @click="closeSheet"
          >
            <up-icon name="close" size="16" color="#475467" />
          </button>
        </view>

        <view v-if="!activityHistory && selectedTeam" class="sheet-tabs">
          <view class="sheet-tab" :class="{ active: sheetTab === 'roster' }" @click="sheetTab = 'roster'">Members</view>
          <view
            v-if="canManageSelectedTeam"
            class="sheet-tab"
            :class="{ active: sheetTab === 'manage' }"
            @click="sheetTab = 'manage'"
          >
            Manage
          </view>
          <view class="sheet-tab" :class="{ active: sheetTab === 'history' }" @click="openHistory('team')">History</view>
        </view>

        <scroll-view scroll-y class="sheet-scroll">
          <view class="sheet-content">
            <view v-if="error" class="notice error" role="alert">{{ error }}</view>
            <view v-if="success" class="notice success" role="status">{{ success }}</view>
            <view v-if="pending" class="notice" role="status">
              <text>The result is uncertain. Retry the same action to retrieve its result safely.</text>
              <up-button type="primary" :loading="busy" :disabled="busy" @click="sendPending">Retry same action</up-button>
            </view>

            <template v-if="activityHistory || sheetTab === 'history'">
              <view v-if="busy" class="empty-state" role="status">
                <up-loading-icon mode="circle" />
                <text class="hint">Loading history…</text>
              </view>
              <view v-else-if="!auditLoaded" class="empty-state">
                <up-button plain @click="history(false, activityHistory ? 'activity' : 'team')">Retry history</up-button>
              </view>
              <text v-else-if="!events.length" class="hint">No history yet.</text>
              <view
                v-for="event in events"
                :key="event.id"
                class="history-entry"
                :class="{ 'history-entry-override': event.is_administrative_override }"
              >
                <view class="history-head">
                  <view class="history-title-wrap">
                    <view class="history-icon">
                      <up-icon
                        :name="historyEventIcon(event.event_type)"
                        size="15"
                        :color="event.is_administrative_override ? '#B54708' : '#475467'"
                      />
                    </view>
                    <view class="history-title-copy">
                      <text class="history-title">{{ historyEventLabel(event.event_type) }}</text>
                      <text class="history-scope">{{ historyScopeLabel(event) }} · by {{ readTeamActorLabel(event) }}</text>
                    </view>
                  </view>
                  <text v-if="event.is_administrative_override" class="badge badge-override">Override</text>
                </view>
                <text v-if="event.reason" class="history-reason">
                  <text class="history-reason-label">Reason:</text> {{ event.reason }}
                </text>
                <view class="history-meta">
                  <up-icon name="clock" size="12" color="#98A2B3" />
                  <text>{{ historyTimeLabel(event) }}</text>
                </view>
                <view v-if="event.affected_student_ids.length" class="history-affected">
                  <template v-if="affectedPeople(event).length">
                    <text class="history-affected-label">{{ affectedPeople(event).length === 1 ? 'Student' : 'Students' }}</text>
                    <view v-for="person in affectedPeople(event)" :key="person.id" class="person-chip">
                      <view class="person-avatar"><text>{{ person.initials }}</text></view>
                      <text>{{ person.name }}</text>
                    </view>
                  </template>
                  <template v-else>
                    <text class="history-affected-label">Affected</text>
                    <view class="person-chip person-chip-count">
                      <text>{{ affectedCountLabel(event) }}</text>
                    </view>
                  </template>
                </view>
              </view>
              <up-button v-if="eventCursor !== null" plain :disabled="busy" @click="history(true)">
                Load more history
              </up-button>
            </template>

            <template v-else-if="selectedTeam && sheetTab === 'roster'">
              <view class="roster-summary">
                <text class="section-label">{{ selectedTeam.member_count }} / {{ selectedTeam.team_size_max }} members</text>
                <text class="hint">Minimum {{ selectedTeam.team_size_min }} · {{ selectedTeam.complete ? 'Complete roster' : 'Incomplete roster' }}</text>
                <text class="hint">Membership {{ selectedTeam.membership_locked ? 'locked' : `deadline: ${formatDateTime(selectedTeam.withdrawal_deadline)}` }}</text>
              </view>
              <text v-if="selectedTeam.status === 'GRACE' && selectedTeam.grace_expires_at" class="notice">
                Add members by {{ formatDateTime(selectedTeam.grace_expires_at) }} to keep the confirmed place.
              </text>
              <text v-if="selectedTeam.minimum_size_waiver_event_id" class="notice">
                An organizer approved this team below the usual minimum size.
              </text>
              <view v-for="member in selectedTeam.members" :key="member.membership_id" class="student-row">
                <view class="avatar">{{ member.name.slice(0, 1).toUpperCase() }}</view>
                <view class="team-copy">
                  <text class="section-label">{{ member.name }}</text>
                  <text class="hint">{{ member.university_id }} · {{ member.department }}</text>
                </view>
                <text v-if="member.student_id === selectedTeam.leader_student_id" class="badge badge-confirmed">Leader</text>
              </view>
              <text v-if="!selectedTeam.members.length" class="hint">No current members.</text>
            </template>

            <template v-else-if="selectedTeam && canManageSelectedTeam && sheetTab === 'manage'">
              <text v-if="selectedTeam.membership_locked" class="notice">
                Membership is locked. Organizer changes are recorded as overrides.
              </text>
              <view class="field-group">
                <text class="section-label">Action</text>
                <picker
                  :disabled="formDisabled"
                  :value="operations.findIndex((item) => item.value === operation)"
                  :range="operations.map((item) => item.label)"
                  @change="chooseOperation(Number($event.detail.value))"
                >
                  <view class="picker-field">
                    <text>{{ actionLabel }}</text>
                    <up-icon name="arrow-down" size="14" />
                  </view>
                </picker>
              </view>
              <text v-if="operation === 'cancel_team'" class="notice error">
                Cancelling ends the registration of every member in this team.
              </text>
              <text v-if="operation === 'confirm_team'" class="notice">
                A complete roster and a free confirmed team place are required.
              </text>
              <text v-if="operation === 'reinstate_team'" class="notice">
                Select a complete new roster and its leader. A free confirmed team place is required.
              </text>

              <view v-if="needsCandidates" class="field-group">
                <text class="section-label">{{ operation === 'replace_leader' ? 'Find a new leader (optional)' : 'Choose members' }}</text>
                <up-input
                  v-model="query"
                  :disabled="formDisabled"
                  placeholder="Search name or student ID"
                  prefixIcon="search"
                  border="surround"
                  clearable
                />
                <text v-if="searching" class="hint">Searching…</text>
                <text v-else-if="searchError" class="error hint">{{ searchError }}</text>
                <text v-else-if="query.trim().length < 2" class="hint">Enter at least 2 characters to search.</text>
                <text v-else-if="!candidates.length" class="hint">No students found.</text>
                <view
                  v-for="candidate in candidates"
                  :key="candidate.student_id"
                  class="student-row"
                  :class="{ unavailable: !candidate.selectable }"
                  role="button"
                  :aria-label="`Select ${candidate.name}`"
                  @click="selectCandidate(candidate)"
                >
                  <view class="team-copy">
                    <text class="section-label">{{ candidate.name }}</text>
                    <text class="hint">{{ candidate.university_id }} · {{ candidate.department }}</text>
                  </view>
                  <text v-if="!candidate.selectable" class="hint">Unavailable</text>
                  <up-icon
                    v-else
                    :name="selected.some((item) => item.student_id === candidate.student_id) ? 'checkmark-circle-fill' : 'plus-circle'"
                    color="#E63946"
                    size="22"
                  />
                </view>
                <text v-if="selected.length" class="section-label">Selected · {{ selected.length }}</text>
                <view v-for="candidate in selected" :key="candidate.student_id" class="student-row">
                  <view class="team-copy">
                    <text class="section-label">{{ candidate.name }}</text>
                    <text class="hint">{{ candidate.university_id }}</text>
                  </view>
                  <up-button size="mini" type="primary" plain class="inline-button" :disabled="formDisabled" @click="removeSelected(candidate)">
                    Remove
                  </up-button>
                </view>
              </view>

              <view v-if="needsMember" class="field-group">
                <text class="section-label">{{ operation === 'remove_member' ? 'Member to remove' : 'Team leader' }}</text>
                <picker
                  :disabled="formDisabled || !memberOptions.length"
                  :range="memberOptions.map((member) => `${member.name} · ${member.university_id}`)"
                  @change="memberId = memberOptions[Number($event.detail.value)]?.student_id ?? null"
                >
                  <view class="picker-field">
                    <text>{{ memberOptions.find((member) => member.student_id === memberId)?.name || 'Choose a student' }}</text>
                    <up-icon name="arrow-down" size="14" />
                  </view>
                </picker>
              </view>

              <view v-if="operation === 'replace_leader'" class="switch-row">
                <text class="hint">Remove the previous leader from the team</text>
                <up-switch v-model="removeOldLeader" :disabled="formDisabled" activeColor="#E63946" />
              </view>

              <view v-if="needsMinimumPolicy" class="field-group">
                <text class="section-label">If the roster falls below minimum</text>
                <picker
                  :disabled="formDisabled"
                  :range="minimumOptions.map((option) => option.label)"
                  @change="underMinimum = minimumOptions[Number($event.detail.value)]?.value ?? 0"
                >
                  <view class="picker-field">
                    <text>{{ minimumOptions.find((option) => option.value === underMinimum)?.label }}</text>
                    <up-icon name="arrow-down" size="14" />
                  </view>
                </picker>
              </view>

              <view class="field-group">
                <text class="section-label">Reason for this change</text>
                <up-textarea
                  v-model="reason"
                  :maxlength="1000"
                  :disabled="formDisabled"
                  placeholder="Explain why this change is needed"
                />
                <text class="hint">Required. Saved in the team history.</text>
              </view>
            </template>
          </view>
        </scroll-view>

        <view v-if="!activityHistory && selectedTeam && canManageSelectedTeam && sheetTab !== 'history'" class="sheet-footer">
          <up-button v-if="sheetTab === 'roster'" type="primary" :disabled="formDisabled" @click="sheetTab = 'manage'">
            Manage team
          </up-button>
          <up-button v-else type="primary" :disabled="!canSubmitTeamAction" :loading="busy" @click="applyTeamAction">
            {{ actionLabel }}
          </up-button>
        </view>
      </view>
    </up-popup>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.manager {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  font-family: $font-family;
  color: $text-primary;
  overflow-wrap: anywhere;
}

.manager * {
  box-sizing: border-box;
  max-width: 100%;
}

.manager :deep(.u-button) {
  font-family: $font-family;
}

.page-heading,
.sheet-heading,
.name-row,
.list-toolbar,
.student-row,
.switch-row,
.picker-field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-sm;
  min-width: 0;
}

.page-heading,
.sheet-heading,
.name-row,
.list-toolbar {
  flex-wrap: wrap;
}

.page-heading {
  align-items: flex-start;
  gap: 16rpx;
  padding: 0 2rpx;
}

.heading-copy,
.team-copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  min-width: 0;
}

.heading-copy {
  flex: 1;
  gap: 4rpx;
}

.team-copy {
  flex: 1 1 180rpx;
  overflow-wrap: anywhere;
}

.inline-button {
  flex-shrink: 0;
  width: auto;
  margin: 0;
}

.eyebrow {
  display: block;
  font-size: 20rpx;
  font-weight: 800;
  letter-spacing: 0.09em;
  line-height: 1.4;
  color: #7b8392;
}

.page-title {
  display: block;
  font-size: 40rpx;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.22;
  color: #1a1a1a;
  overflow-wrap: anywhere;
}

.history-pill {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  height: 60rpx;
  margin: 4rpx 0 0;
  padding: 0 20rpx;
  border: 1rpx solid #e4e7ec;
  border-radius: 18rpx;
  background: #fff;
  color: #344054;
  font-family: $font-family;
  font-size: 22rpx;
  font-weight: 750;
  line-height: 1;
  box-shadow: 0 2rpx 8rpx rgba(16, 24, 40, 0.04);
}

.history-pill::after,
.refresh-btn::after,
.host-link-btn::after {
  border: 0;
}

.history-pill[disabled] {
  opacity: 0.5;
}

.summary-card {
  display: flex;
  flex-direction: column;
  padding: 26rpx 28rpx 24rpx;
  border: 1rpx solid #eaecf0;
  border-radius: 32rpx;
  background: $surface;
  box-shadow: 0 4rpx 14rpx rgba(16, 24, 40, 0.045);
  min-width: 0;
}

.summary-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  min-width: 0;
}

.summary-title-wrap {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-width: 0;
}

.summary-title {
  font-size: 30rpx;
  font-weight: 800;
  letter-spacing: -0.01em;
  line-height: 1.3;
  color: #1a1a1a;
  overflow-wrap: anywhere;
}

.tiny-pill {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.05em;
  line-height: 1.4;
}

.tiny-pill.published {
  background: #e7f7ee;
  color: #127a43;
}

.tiny-pill.draft {
  background: #fff4e5;
  color: #b54708;
}

.summary-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-top: 14rpx;
}

.mini-meta {
  display: inline-flex;
  align-items: center;
  padding: 6rpx 12rpx;
  border-radius: 12rpx;
  background: #f4f5f7;
  color: #5d6472;
  font-size: 19rpx;
  font-weight: 700;
  line-height: 1.35;
}

.capacity-block {
  margin-top: 20rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid #f0f2f4;
}

.capacity-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16rpx;
}

.capacity-left {
  display: flex;
  align-items: baseline;
  gap: 8rpx;
  min-width: 0;
}

.capacity-value {
  flex-shrink: 0;
  font-size: 36rpx;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: #1a1a1a;
}

.capacity-main {
  font-size: 22rpx;
  font-weight: 650;
  line-height: 1.35;
  color: #667085;
  overflow-wrap: anywhere;
}

.capacity-side {
  flex-shrink: 0;
  font-size: 21rpx;
  font-weight: 750;
  line-height: 1.35;
  color: #475467;
  white-space: nowrap;
}

.capacity-track {
  height: 12rpx;
  border-radius: 999rpx;
  background: #eef2f4;
  overflow: hidden;
  margin-top: 14rpx;
}

.capacity-fill {
  height: 100%;
  border-radius: 999rpx;
  background: linear-gradient(90deg, #e63946, #ff8c42);
}

.hint {
  display: block;
  font-size: 20rpx;
  font-weight: 600;
  line-height: 1.55;
  color: $text-secondary;
  overflow-wrap: anywhere;
}

.section-label {
  display: block;
  font-size: 22rpx;
  font-weight: 700;
  line-height: 1.5;
  color: #344054;
  overflow-wrap: anywhere;
}

.notice {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  background: rgba($warning, 0.1);
  border-radius: 20rpx;
  padding: 18rpx 20rpx;
  font-size: 21rpx;
  line-height: 1.55;
  color: #92400e;
  overflow-wrap: anywhere;
}

.error {
  color: #991b1b;
  background: rgba($error, 0.08);
}

.success {
  color: #166534;
  background: rgba($success, 0.1);
}

.status-tabs {
  width: 100%;
  max-width: 100%;
  white-space: nowrap;
  margin-top: -4rpx;
}

.tabs-row {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 2rpx 2rpx 4rpx;
}

.status-tab {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 56rpx;
  padding: 0 16rpx;
  border: 1rpx solid #eaecf0;
  border-radius: 999rpx;
  background: #fff;
  color: #475467;
  font-size: 20rpx;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
}

.status-tab.selected {
  background: #fff1ed;
  border-color: #f8b4a8;
  color: #b42318;
  box-shadow: 0 2rpx 6rpx rgba(230, 57, 70, 0.08);
}

.list-toolbar {
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 0 2rpx;
}

.teams-count {
  font-size: 20rpx;
  font-weight: 650;
  line-height: 1.4;
  color: #7b8392;
}

.refresh-btn {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  flex-shrink: 0;
  margin: 0;
  padding: 4rpx 0;
  border: none;
  background: transparent;
  color: #5d6472;
  font-family: $font-family;
  font-size: 20rpx;
  font-weight: 750;
  line-height: 1.3;
}

.refresh-btn[disabled] {
  opacity: 0.5;
}

.empty-state {
  padding: $spacing-xl 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-sm;
}

.team-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.team-card {
  display: flex;
  align-items: center;
  gap: 18rpx;
  padding: 18rpx 18rpx 18rpx 20rpx;
  border: 1rpx solid #eaecf0;
  border-radius: 28rpx;
  background: $surface;
  box-shadow: 0 4rpx 14rpx rgba(16, 24, 40, 0.04);
  min-width: 0;
}

.avatar {
  width: 68rpx;
  height: 68rpx;
  flex-shrink: 0;
  border-radius: 20rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22rpx;
  font-weight: 800;
  letter-spacing: 0.01em;
  line-height: 1;
}

.avatar-red {
  background: #fff1ed;
  color: #c1121f;
}

.avatar-amber {
  background: #fff4e5;
  color: #b54708;
}

.avatar-blue {
  background: #eef4ff;
  color: #175cd3;
}

.avatar-green {
  background: #e7f7ee;
  color: #127a43;
}

.name-row {
  justify-content: flex-start;
  align-items: center;
  gap: 8rpx;
  flex-wrap: wrap;
}

.team-name {
  font-size: 26rpx;
  font-weight: 800;
  letter-spacing: -0.005em;
  line-height: 1.3;
  color: #1a1a1a;
  flex: 0 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

.badge {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  background: #f2f4f7;
  color: #475467;
  font-size: 17rpx;
  font-weight: 800;
  letter-spacing: 0.02em;
  line-height: 1.4;
  max-width: 100%;
  white-space: nowrap;
}

.badge-confirmed {
  background: #e7f7ee;
  color: #127a43;
}

.badge-grace {
  background: #fff4e5;
  color: #b54708;
}

.badge-waitlisted {
  background: #eef4ff;
  color: #175cd3;
}

.badge-cancelled,
.badge-withdrawn,
.badge-expired {
  background: #f2f4f7;
  color: #475467;
}

.badge-override {
  background: #fff4e5;
  color: #b54708;
  font-size: 16rpx;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.team-sub {
  display: flex;
  align-items: flex-start;
  gap: 6rpx;
  font-size: 20rpx;
  font-weight: 600;
  line-height: 1.45;
  color: #667085;
  min-width: 0;
}

.team-sub text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.team-sub :deep(.u-icon),
.team-alert :deep(.u-icon) {
  flex-shrink: 0;
  margin-top: 4rpx;
}

.team-alert {
  display: flex;
  align-items: flex-start;
  gap: 6rpx;
  font-size: 19rpx;
  font-weight: 700;
  line-height: 1.45;
}

.team-alert.amber {
  color: #b54708;
}

.team-alert.blue {
  color: #175cd3;
}

.team-alert text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.roster-footnote {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8rpx 12rpx;
  padding: 8rpx 4rpx 4rpx;
  font-size: 19rpx;
  font-weight: 650;
  line-height: 1.45;
  color: #7b8392;
  text-align: center;
}

.host-link-btn {
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  margin: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: #b42318;
  font-family: $font-family;
  font-size: 19rpx;
  font-weight: 750;
  line-height: 1.4;
}

.history-entry {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 18rpx 20rpx;
  border: 1rpx solid #eaecf0;
  border-radius: 24rpx;
  background: #fff;
  box-shadow: 0 4rpx 12rpx rgba(16, 24, 40, 0.035);
  min-width: 0;
}

.history-entry-override {
  border-color: #fde3c3;
  background: #fffdf9;
}

.history-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10rpx;
}

.history-title-wrap {
  display: flex;
  align-items: center;
  gap: 14rpx;
  flex: 1 1 300rpx;
  min-width: 0;
}

.history-icon {
  width: 54rpx;
  height: 54rpx;
  border-radius: 16rpx;
  background: #f4f5f7;
  color: #475467;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.history-entry-override .history-icon {
  background: #fff1d6;
  color: #b54708;
}

.history-title-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.history-title {
  display: block;
  font-size: 24rpx;
  font-weight: 800;
  line-height: 1.3;
  color: #1a1a1a;
  overflow-wrap: anywhere;
}

.history-scope {
  display: block;
  font-size: 19rpx;
  font-weight: 650;
  line-height: 1.4;
  color: #667085;
  overflow-wrap: anywhere;
}

.history-reason {
  display: block;
  background: #f8f9fb;
  border-left: 6rpx solid #fdb022;
  border-radius: 12rpx;
  padding: 10rpx 14rpx;
  font-size: 20rpx;
  font-weight: 550;
  line-height: 1.5;
  color: #344054;
  overflow-wrap: anywhere;
}

.history-entry:not(.history-entry-override) .history-reason {
  border-left-color: #d5d9e0;
  background: #fafbfc;
}

.history-reason-label {
  font-weight: 800;
  color: #475467;
}

.history-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6rpx;
  font-size: 19rpx;
  font-weight: 650;
  line-height: 1.4;
  color: #667085;
}

.history-meta :deep(.u-icon) {
  flex-shrink: 0;
}

.history-affected {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6rpx;
}

.history-affected-label {
  font-size: 19rpx;
  font-weight: 700;
  line-height: 1.4;
  color: #7b8392;
}

.person-chip {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  max-width: 100%;
  padding: 3rpx 12rpx 3rpx 6rpx;
  border-radius: 999rpx;
  background: #f2f4f7;
  color: #344054;
  font-size: 18rpx;
  font-weight: 700;
  line-height: 1.4;
}

.person-chip text {
  min-width: 0;
  overflow-wrap: anywhere;
}

.person-chip-count {
  padding: 3rpx 12rpx;
  color: #475467;
}

.person-avatar {
  width: 28rpx;
  height: 28rpx;
  border-radius: 50%;
  background: #e4e7ec;
  color: #475467;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 13rpx;
  font-weight: 800;
  line-height: 1;
}

.team-sheet {
  background: $surface;
  border-radius: 32rpx 32rpx 0 0;
  padding: 24rpx 0 calc(24rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  max-width: 100%;
  box-sizing: border-box;
}

.sheet-handle {
  width: 70rpx;
  height: 8rpx;
  border-radius: $radius-full;
  background: #d5d9e0;
  margin: 0 auto 22rpx;
}

.sheet-heading {
  padding: 0 32rpx 20rpx;
}

.sheet-title {
  font-size: 36rpx;
  font-weight: 800;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.close-button {
  flex-shrink: 0;
  width: 60rpx;
  height: 60rpx;
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: #f4f5f7;
  display: flex;
  align-items: center;
  justify-content: center;
}

.close-button::after {
  border: 0;
}

.close-button[disabled] {
  opacity: 0.5;
}

.sheet-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
  margin: 0 32rpx 22rpx;
  padding: 8rpx;
  border-radius: 20rpx;
  background: #f4f5f7;
}

.sheet-tab {
  flex: 1 1 120rpx;
  text-align: center;
  padding: 14rpx 8rpx;
  border-radius: 14rpx;
  font-size: 23rpx;
  color: #667085;
}

.sheet-tab.active {
  background: $surface;
  color: $primary;
  font-weight: 700;
  box-shadow: 0 2rpx 8rpx rgba(16, 24, 40, 0.06);
}

.sheet-scroll {
  height: 58vh;
  max-width: 100%;
}

.sheet-content {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  padding: 0 32rpx 24rpx;
  min-width: 0;
}

.roster-summary {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 18rpx 20rpx;
  border: 1rpx solid #eef0f3;
  border-radius: 20rpx;
  background: #f8f9fb;
  min-width: 0;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  min-width: 0;
}

.picker-field {
  border: 1rpx solid #e4e7ec;
  border-radius: 18rpx;
  padding: 16rpx 18rpx;
  font-size: 24rpx;
  min-width: 0;
  overflow-wrap: anywhere;
}

.student-row {
  justify-content: flex-start;
  flex-wrap: wrap;
  padding: 14rpx 0;
  border-bottom: 1rpx solid #f0f2f4;
}

.student-row .avatar {
  width: 60rpx;
  height: 60rpx;
  border-radius: 18rpx;
  background: #fff1ed;
  color: #c1121f;
  font-size: 21rpx;
}

.unavailable {
  opacity: 0.55;
}

.switch-row {
  gap: 12rpx;
}

.sheet-footer {
  padding: 20rpx 32rpx 0;
  border-top: 1rpx solid #f0f2f4;
}

@media screen and (max-width: 360px) {
  .manager {
    gap: 20rpx;
  }

  .summary-card {
    padding: 22rpx 22rpx 20rpx;
  }

  .capacity-block {
    margin-top: 16rpx;
    padding-top: 14rpx;
  }

  .capacity-value {
    font-size: 32rpx;
  }

  .capacity-main,
  .capacity-side {
    font-size: 20rpx;
  }

  .team-card {
    padding: 16rpx;
    gap: 14rpx;
  }

  .history-entry {
    padding: 16rpx;
  }

  .sheet-content {
    padding: 0 24rpx 20rpx;
  }
}
</style>
