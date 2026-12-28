<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import type { ActivityRegistrationsResponse } from '@/app/data/models/activity.models';
import {
  TEAM_STATUSES,
  TEAM_STATUS_LABELS,
  formatTeamEventType,
  readTeamActorLabel,
  type Team,
  type TeamAdminAction,
  type TeamAdminActionKind,
  type TeamCandidate,
  type TeamEvent,
  type TeamMember,
  type TeamScheduleOperation,
} from '@/app/data/models/team.models';
import {
  buildTeamScheduleCorrection,
  parseTeamError,
  validateTeamScheduleCorrection,
  type TeamScheduleCorrectionInput,
} from '@/app/data/models/team-client';
import {
  ambiguousTeamFailure,
  getActivityTeamEvents,
  getTeam,
  getTeamEvents,
  getTeams,
  prepareCancelActivityMutation,
  prepareScheduleCorrectionMutation,
  prepareTeamAdminMutation,
  searchTeamCandidates,
  submitTeamActivityMutation,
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
  kind: 'team' | 'activity';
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
const scheduleOperations: TeamScheduleOperation[] = ['create', 'update', 'delete'];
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

const controlsOpen = ref(false);
const controlTab = ref<'cancel' | 'schedule'>('cancel');
const cancelReason = ref('');
const scheduleForm = reactive({
  reason: '',
  operation: 'update' as TeamScheduleOperation,
  sessionId: '',
  sessionDate: '',
  startTime: '',
  endTime: '',
  location: '',
  registrationOpen: '',
  registrationClose: '',
});
const showScheduleStartPicker = ref(false);
const showScheduleEndPicker = ref(false);
const showRegistrationOpenPicker = ref(false);
const showRegistrationClosePicker = ref(false);
const scheduleStartPickerValue = ref(Date.now());
const scheduleEndPickerValue = ref(Date.now());
const registrationOpenPickerValue = ref(Date.now());
const registrationClosePickerValue = ref(Date.now());

let searchSequence = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;

function formatDateTime(value?: string | null): string {
  if (!value) return 'TBD';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'TBD' : date.toLocaleString();
}

function formatPickerDate(value?: string | null): string {
  if (!value) return 'Choose date & time';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Choose date & time' : date.toLocaleString();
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
const waitingCount = computed(() => {
  const summaryCount = props.summary?.waitlisted_team_count ?? 0;
  if (summaryCount > 0) return summaryCount;
  return teams.value.filter((team) => team.status === 'WAITLISTED').length;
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
const scheduleSessions = computed<ManagerSession[]>(() =>
  Array.isArray(props.sessions) ? props.sessions : [],
);
function statusLabelFor(value: string): string {
  if (!value) return 'All teams';
  return statusLabels[value as keyof typeof statusLabels] ?? value;
}

const emptyTeamsText = computed(() => {
  if (!status.value) return 'No teams yet';
  const label = statusLabels[status.value as keyof typeof statusLabels];
  return label ? `No ${label.toLowerCase()} teams` : 'No teams yet';
});
const scheduleOperationLabel = computed(() => {
  switch (scheduleForm.operation) {
    case 'create': return 'Create session';
    case 'delete': return 'Delete session';
    default: return 'Update session';
  }
});

function resetScheduleForm(): void {
  scheduleForm.reason = '';
  scheduleForm.operation = 'update';
  scheduleForm.sessionId = '';
  scheduleForm.sessionDate = '';
  scheduleForm.startTime = '';
  scheduleForm.endTime = '';
  scheduleForm.location = '';
  scheduleForm.registrationOpen = '';
  scheduleForm.registrationClose = '';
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
    kind: 'team',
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
    if (current.kind === 'team') {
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
    } else {
      await submitTeamActivityMutation(current.mutation);
      pending.value = null;
      if (current.mutation.url.includes('/cancel')) {
        success.value = 'Activity cancelled. All active teams were ended and recorded.';
        cancelReason.value = '';
      } else {
        success.value = 'Schedule corrected and team grace deadlines were reconciled.';
        resetScheduleForm();
      }
      emit('changed');
    }
  } catch (caught) {
    const info = parseTeamError(caught, 'Action failed');
    error.value = info.message;
    if (!ambiguousTeamFailure(caught)) pending.value = null;
  } finally {
    if (current.kind === 'team' && selectedTeam.value) {
      try {
        selectedTeam.value = await getTeam(props.activityId, selectedTeam.value.team_id);
      } catch {
        // Keep the last known roster so a failed action remains reviewable.
      }
    }
    busy.value = false;
    if (current.kind === 'team') await load(false, true);
  }
}

async function cancelActivity(): Promise<void> {
  if (!allowAdminister.value || formDisabled.value || !cancelReason.value.trim()) return;
  const confirmed = await new Promise<boolean>((resolve) => {
    uni.showModal({
      title: 'Cancel activity',
      content: 'Cancel this activity and end all active team registrations? This cannot be undone.',
      confirmColor: '#E63946',
      success: (result) => resolve(Boolean(result.confirm)),
      fail: () => resolve(false),
    });
  });
  if (!confirmed) return;
  pending.value = {
    kind: 'activity',
    mutation: prepareCancelActivityMutation(props.activityId, cancelReason.value),
  };
  await sendPending();
}

function setScheduleOperation(next: TeamScheduleOperation): void {
  if (formDisabled.value) return;
  scheduleForm.operation = next;
  if (next === 'create') scheduleForm.sessionId = '';
  if (next === 'delete') {
    scheduleForm.startTime = '';
    scheduleForm.endTime = '';
    scheduleForm.location = '';
    scheduleForm.sessionDate = '';
  }
}

function chooseScheduleSession(session: ManagerSession): void {
  if (formDisabled.value) return;
  scheduleForm.sessionId = String(session.id);
  scheduleForm.sessionDate = session.session_date || session.start_time.slice(0, 10);
  scheduleForm.startTime = session.start_time;
  scheduleForm.endTime = session.end_time;
  scheduleForm.location = session.location ?? '';
}

function openSchedulePicker(target: 'start' | 'end' | 'open' | 'close'): void {
  if (formDisabled.value) return;
  const current = target === 'start' ? scheduleForm.startTime
    : target === 'end' ? scheduleForm.endTime
      : target === 'open' ? scheduleForm.registrationOpen
        : scheduleForm.registrationClose;
  const parsed = current ? Date.parse(current) : Date.now();
  const value = Number.isFinite(parsed) ? parsed : Date.now();
  if (target === 'start') {
    scheduleStartPickerValue.value = value;
    showScheduleStartPicker.value = true;
  } else if (target === 'end') {
    scheduleEndPickerValue.value = value;
    showScheduleEndPicker.value = true;
  } else if (target === 'open') {
    registrationOpenPickerValue.value = value;
    showRegistrationOpenPicker.value = true;
  } else {
    registrationClosePickerValue.value = value;
    showRegistrationClosePicker.value = true;
  }
}

function confirmSchedulePicker(target: 'start' | 'end' | 'open' | 'close'): void {
  const value = target === 'start' ? scheduleStartPickerValue.value
    : target === 'end' ? scheduleEndPickerValue.value
      : target === 'open' ? registrationOpenPickerValue.value
        : registrationClosePickerValue.value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return;
  const iso = date.toISOString();
  if (target === 'start') {
    scheduleForm.startTime = iso;
    scheduleForm.sessionDate = iso.slice(0, 10);
    showScheduleStartPicker.value = false;
  } else if (target === 'end') {
    scheduleForm.endTime = iso;
    showScheduleEndPicker.value = false;
  } else if (target === 'open') {
    scheduleForm.registrationOpen = iso;
    showRegistrationOpenPicker.value = false;
  } else {
    scheduleForm.registrationClose = iso;
    showRegistrationClosePicker.value = false;
  }
}

async function submitScheduleCorrection(): Promise<void> {
  if (!allowAdminister.value || isChildTeamActivity.value || formDisabled.value) return;
  const startTime = scheduleForm.startTime.trim();
  const input: TeamScheduleCorrectionInput = {
    reason: scheduleForm.reason,
    operation: scheduleForm.operation,
    session_id: scheduleForm.sessionId || null,
    session_date: scheduleForm.sessionDate.trim() || startTime.slice(0, 10),
    start_time: startTime,
    end_time: scheduleForm.endTime.trim(),
    location: scheduleForm.location,
    registration_open: scheduleForm.registrationOpen.trim() || null,
    registration_close: scheduleForm.registrationClose.trim() || null,
  };
  const validation = validateTeamScheduleCorrection(input);
  if (validation) {
    error.value = validation;
    return;
  }
  const correction = buildTeamScheduleCorrection(input);
  const confirmed = await new Promise<boolean>((resolve) => {
    uni.showModal({
      title: 'Apply schedule correction',
      content: 'This audited correction will reconcile all active teams on the activity. Continue?',
      confirmColor: '#E63946',
      success: (result) => resolve(Boolean(result.confirm)),
      fail: () => resolve(false),
    });
  });
  if (!confirmed) return;
  error.value = '';
  pending.value = {
    kind: 'activity',
    mutation: prepareScheduleCorrectionMutation(props.activityId, correction),
  };
  await sendPending();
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
      <up-button
        v-if="allowAdminister"
        size="small"
        type="primary"
        plain
        class="inline-button"
        :disabled="busy || Boolean(pending)"
        @click="openHistory('activity')"
      >
        History
      </up-button>
    </view>

    <view class="summary-card">
      <text class="summary-title">{{ activityTitle }}</text>
      <view class="summary-stats">
        <view class="stat-item">
          <text class="stat-value">{{ confirmedCount }}<text class="stat-limit"> / {{ teamLimit ?? '∞' }}</text></text>
          <text class="hint">Confirmed teams</text>
        </view>
        <view class="stat-item">
          <text class="stat-value">{{ waitingCount }}</text>
          <text class="hint">Waiting teams</text>
        </view>
        <view class="stat-item">
          <text class="stat-value">{{ memberCount }}</text>
          <text class="hint">Members</text>
        </view>
      </view>
      <text class="hint">{{ teamSizeSummary }}</text>
      <text v-if="teamGraceSeconds" class="hint">
        Grace period {{ Math.max(1, Math.round(teamGraceSeconds / 60)) }} minutes
      </text>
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

      <view class="controls-card">
        <view class="controls-head">
          <view class="heading-copy">
            <text class="section-label">Team controls</text>
            <text class="hint">Audited activity cancellation and schedule corrections</text>
          </view>
          <up-button
            size="small"
            plain
            class="inline-button"
            :disabled="formDisabled"
            @click="controlsOpen = !controlsOpen"
          >
            {{ controlsOpen ? 'Hide' : 'Open' }}
          </up-button>
        </view>

        <view v-if="controlsOpen" class="controls-body">
          <view class="control-tabs" role="tablist">
            <view
              class="control-tab"
              :class="{ active: controlTab === 'cancel' }"
              role="button"
              aria-label="Cancel activity"
              @click="controlTab = 'cancel'"
            >
              Cancel activity
            </view>
            <view
              class="control-tab"
              :class="{ active: controlTab === 'schedule' }"
              role="button"
              aria-label="Schedule correction"
              @click="controlTab = 'schedule'"
            >
              Schedule correction
            </view>
          </view>

          <view v-if="controlTab === 'cancel'" class="control-panel">
            <text class="notice error">
              Cancelling ends the registration of every active team and cascades to linked roles on the Host.
            </text>
            <view class="field-group">
              <text class="section-label">Reason for cancelling activity</text>
              <up-textarea
                v-model="cancelReason"
                :maxlength="1000"
                :disabled="formDisabled"
                placeholder="Explain why this activity is being cancelled"
              />
              <text class="hint">Required. Saved in the activity team history.</text>
            </view>
            <up-button
              type="primary"
              :loading="busy"
              :disabled="formDisabled || !cancelReason.trim()"
              @click="cancelActivity"
            >
              Cancel activity
            </up-button>
          </view>

          <view v-else class="control-panel">
            <view v-if="isChildTeamActivity" class="notice" role="status">
              <text>Sessions and schedule corrections are managed on the Host activity.</text>
              <up-button size="small" plain @click="openHost">Open Host activity</up-button>
            </view>
            <template v-else>
              <view class="field-group">
                <text class="section-label">Operation</text>
                <view class="chip-row">
                  <view
                    v-for="option in scheduleOperations"
                    :key="option"
                    class="choice-chip"
                    :class="{ selected: scheduleForm.operation === option }"
                    role="button"
                    :aria-label="`${option} session`"
                    @click="setScheduleOperation(option)"
                  >
                    <text>{{ option === 'create' ? 'Create session' : option === 'update' ? 'Update session' : 'Delete session' }}</text>
                  </view>
                </view>
              </view>

              <view v-if="scheduleSessions.length" class="field-group">
                <text class="section-label">Existing sessions</text>
                <view class="chip-row">
                  <view
                    v-for="session in scheduleSessions"
                    :key="session.id"
                    class="choice-chip"
                    :class="{ selected: String(scheduleForm.sessionId) === String(session.id) }"
                    role="button"
                    @click="chooseScheduleSession(session)"
                  >
                    <text>Session {{ session.session_number ?? session.id }} · {{ formatDateTime(session.start_time) }}</text>
                  </view>
                </view>
              </view>

              <view v-if="scheduleForm.operation !== 'create'" class="field-group">
                <text class="section-label">Session ID</text>
                <up-input
                  v-model="scheduleForm.sessionId"
                  type="number"
                  :disabled="formDisabled"
                  placeholder="Select a session or enter its ID"
                  border="surround"
                />
              </view>

              <template v-if="scheduleForm.operation !== 'delete'">
                <view class="picker-field" @click="openSchedulePicker('start')">
                  <view class="picker-copy">
                    <text class="picker-label">Start time</text>
                    <text class="picker-value" :class="{ placeholder: !scheduleForm.startTime }">{{ formatPickerDate(scheduleForm.startTime) }}</text>
                  </view>
                  <up-icon name="clock" color="#667085" size="18" />
                </view>
                <view class="picker-field" @click="openSchedulePicker('end')">
                  <view class="picker-copy">
                    <text class="picker-label">End time</text>
                    <text class="picker-value" :class="{ placeholder: !scheduleForm.endTime }">{{ formatPickerDate(scheduleForm.endTime) }}</text>
                  </view>
                  <up-icon name="clock" color="#667085" size="18" />
                </view>
                <text class="hint">Session date is derived from the start time ({{ scheduleForm.sessionDate || 'set start time first' }}).</text>
                <view class="field-group">
                  <text class="section-label">Location (optional)</text>
                  <up-input v-model="scheduleForm.location" :disabled="formDisabled" placeholder="e.g. Hall A" border="surround" />
                </view>
                <view class="picker-field" @click="openSchedulePicker('open')">
                  <view class="picker-copy">
                    <text class="picker-label">Registration opens (optional)</text>
                    <text class="picker-value" :class="{ placeholder: !scheduleForm.registrationOpen }">{{ formatPickerDate(scheduleForm.registrationOpen) }}</text>
                  </view>
                  <up-icon name="calendar" color="#667085" size="18" />
                </view>
                <view class="picker-field" @click="openSchedulePicker('close')">
                  <view class="picker-copy">
                    <text class="picker-label">Registration closes (optional)</text>
                    <text class="picker-value" :class="{ placeholder: !scheduleForm.registrationClose }">{{ formatPickerDate(scheduleForm.registrationClose) }}</text>
                  </view>
                  <up-icon name="calendar" color="#667085" size="18" />
                </view>
              </template>

              <view class="field-group">
                <text class="section-label">Reason for this correction</text>
                <up-textarea
                  v-model="scheduleForm.reason"
                  :maxlength="1000"
                  :disabled="formDisabled"
                  placeholder="Explain why the schedule is being corrected"
                />
                <text class="hint">Required. Saved in the activity team history.</text>
              </view>

              <text v-if="error" class="error hint" role="alert">{{ error }}</text>

              <up-button
                type="primary"
                :loading="busy"
                :disabled="formDisabled"
                @click="submitScheduleCorrection"
              >
                {{ scheduleOperationLabel }}
              </up-button>
            </template>
          </view>
        </view>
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
        <text class="hint">{{ teams.length }} {{ teams.length === 1 ? 'team' : 'teams' }} shown{{ cursor ? ' · More available' : '' }}</text>
        <up-button size="mini" plain class="inline-button" :loading="busy && !showSheet" :disabled="busy" @click="refresh">Refresh</up-button>
      </view>

      <view v-if="busy && !teams.length" class="empty-state" role="status">
        <up-loading-icon mode="circle" />
        <text class="hint">Loading teams…</text>
      </view>

      <view
        v-for="team in teams"
        :key="team.team_id"
        class="team-card"
        role="button"
        :aria-label="`View ${team.name}`"
        @click="openTeam(team)"
      >
        <view class="avatar">{{ team.name.slice(0, 1).toUpperCase() }}</view>
        <view class="team-copy">
          <view class="name-row">
            <text class="team-name">{{ team.name }}</text>
            <text class="badge" :class="`badge-${team.status.toLowerCase()}`">{{ statusLabels[team.status] }}</text>
          </view>
          <text class="hint">
            {{ team.members.find((member) => member.student_id === team.leader_student_id)?.name || 'No leader assigned' }}
            · {{ team.member_count }} {{ team.member_count === 1 ? 'member' : 'members' }}
          </text>
          <text v-if="team.status === 'GRACE' && team.grace_expires_at" class="warning-copy">
            Add members by {{ formatDateTime(team.grace_expires_at) }}
          </text>
          <text v-else-if="team.status === 'WAITLISTED'" class="hint">
            Queue #{{ team.queue_position ?? '—' }} · {{ team.promotion_eligible ? 'Eligible for a place' : 'Needs members' }}
          </text>
        </view>
        <up-icon name="arrow-right" color="#999999" size="16" />
      </view>

      <view v-if="!busy && !error && !teams.length" class="empty-state">
        <up-empty mode="list" :text="emptyTeamsText" />
      </view>

      <up-button v-if="cursor !== null" type="primary" plain :loading="busy" :disabled="busy" @click="load(true)">
        Load more teams
      </up-button>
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
          <up-button
            :disabled="busy"
            class="close-button"
            aria-label="Close team details"
            @click="closeSheet"
          >
            <up-icon name="close" size="20" />
          </up-button>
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
              <view v-for="event in events" :key="event.id" class="history-entry">
                <view class="history-head">
                  <text class="section-label">{{ formatTeamEventType(event.event_type) }}</text>
                  <text v-if="event.is_administrative_override" class="badge badge-override">Override</text>
                </view>
                <text class="hint">
                  {{ event.team_id === null ? 'Activity' : `Team #${event.team_id}` }} · {{ readTeamActorLabel(event) }}
                </text>
                <text class="hint">Effective {{ formatDateTime(event.effective_at) }}</text>
                <text class="hint">Recorded {{ formatDateTime(event.recorded_at) }}</text>
                <text v-if="event.affected_student_ids.length" class="hint">
                  Students: {{ event.affected_student_ids.join(', ') }}
                </text>
                <text v-if="event.reason" class="history-reason">{{ event.reason }}</text>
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

    <up-datetime-picker
      v-model:show="showScheduleStartPicker"
      v-model="scheduleStartPickerValue"
      mode="datetime"
      title="Session start time"
      @confirm="confirmSchedulePicker('start')"
    />
    <up-datetime-picker
      v-model:show="showScheduleEndPicker"
      v-model="scheduleEndPickerValue"
      mode="datetime"
      title="Session end time"
      @confirm="confirmSchedulePicker('end')"
    />
    <up-datetime-picker
      v-model:show="showRegistrationOpenPicker"
      v-model="registrationOpenPickerValue"
      mode="datetime"
      title="Registration opens"
      @confirm="confirmSchedulePicker('open')"
    />
    <up-datetime-picker
      v-model:show="showRegistrationClosePicker"
      v-model="registrationClosePickerValue"
      mode="datetime"
      title="Registration closes"
      @confirm="confirmSchedulePicker('close')"
    />
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.manager {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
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
.picker-field,
.controls-head,
.controls-head .heading-copy {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-sm;
  min-width: 0;
}

.page-heading,
.sheet-heading,
.controls-head,
.name-row,
.list-toolbar {
  flex-wrap: wrap;
}

.heading-copy,
.team-copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  min-width: 0;
}

.controls-head .heading-copy {
  align-items: flex-start;
  flex: 1 1 220rpx;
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
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
  letter-spacing: 1.5rpx;
  color: $text-secondary;
}

.page-title {
  font-size: $h2-size;
  font-weight: $h3-weight;
  line-height: $h2-line;
}

.summary-card,
.team-card,
.controls-card {
  background: $surface;
  border-radius: $radius-lg;
  box-shadow: $shadow-ambient;
  padding: $spacing-md;
  min-width: 0;
}

.summary-title {
  display: block;
  font-size: $body-lg-size;
  font-weight: $h3-weight;
  overflow-wrap: anywhere;
}

.summary-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: $spacing-xs;
  margin: $spacing-md 0;
}

.stat-item {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.stat-value {
  display: block;
  font-size: $h2-size;
  font-weight: $h3-weight;
  overflow-wrap: anywhere;
}

.stat-limit {
  font-size: $body-md-size;
  font-weight: $body-md-weight;
  color: $text-secondary;
}

.hint {
  display: block;
  font-size: $label-bold-size;
  line-height: 1.6;
  color: $text-secondary;
  overflow-wrap: anywhere;
}

.section-label {
  display: block;
  font-size: $body-md-size;
  font-weight: $label-bold-weight;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.status-tabs {
  width: 100%;
  max-width: 100%;
  white-space: nowrap;
}

.tabs-row {
  display: inline-flex;
  gap: $spacing-xs;
  padding: $spacing-xs;
  background: $surface;
  border-radius: $radius-lg;
}

.status-tab {
  flex-shrink: 0;
  padding: $spacing-xs $spacing-sm;
  border: 1px solid $border;
  border-radius: $radius-md;
  font-size: $label-bold-size;
  color: $text-secondary;
}

.status-tab.selected {
  background: $sunset-gradient;
  color: $text-on-primary;
  border-color: transparent;
}

.team-card {
  display: flex;
  gap: $spacing-sm;
  align-items: center;
  border: 1px solid $border;
}

.avatar {
  width: 72rpx;
  height: 72rpx;
  flex-shrink: 0;
  border-radius: $radius-full;
  background: rgba($primary, 0.1);
  border: 1px solid rgba($primary, 0.3);
  color: $primary;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: $body-lg-size;
  font-weight: $h3-weight;
}

.team-name {
  font-size: $body-lg-size;
  font-weight: $h3-weight;
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
}

.name-row {
  justify-content: flex-start;
}

.badge {
  flex-shrink: 0;
  padding: 4rpx 12rpx;
  border-radius: $radius-full;
  background: $surface-container-low;
  color: $text-secondary;
  font-size: $label-sm-size;
  font-weight: $label-bold-weight;
  max-width: 100%;
}

.badge-confirmed {
  background: rgba($success, 0.1);
  color: #166534;
}

.badge-grace,
.badge-waitlisted {
  background: rgba($warning, 0.1);
  color: #92400e;
}

.badge-override {
  background: rgba($info, 0.1);
  color: #1e3a8a;
}

.warning-copy {
  font-size: $label-bold-size;
  color: #92400e;
  line-height: 1.5;
}

.empty-state {
  padding: $spacing-xl 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: $spacing-sm;
}

.controls-head {
  justify-content: space-between;
}

.controls-body,
.control-panel {
  display: flex;
  flex-direction: column;
  gap: $spacing-sm;
  margin-top: $spacing-sm;
  min-width: 0;
}

.control-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
  padding: 8rpx;
  border-radius: $radius-md;
  background: $surface-container-low;
}

.control-tab {
  flex: 1 1 180rpx;
  text-align: center;
  padding: 16rpx 8rpx;
  font-size: $body-md-size;
  color: $text-secondary;
  border-radius: $radius;
}

.control-tab.active {
  background: $surface;
  color: $primary;
  font-weight: 700;
  box-shadow: $shadow-ambient;
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
}

.choice-chip {
  padding: 12rpx 20rpx;
  border-radius: $radius-full;
  background: $surface-container-low;
  color: $text-secondary;
  font-size: $label-bold-size;
  border: 1px solid $border;
  min-width: 0;
  overflow-wrap: anywhere;
}

.choice-chip.selected {
  background: $sunset-gradient;
  color: $text-on-primary;
  border-color: transparent;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  min-width: 0;
}

.picker-field {
  border: 1px solid $border;
  border-radius: $radius;
  padding: $spacing-sm;
  font-size: $body-md-size;
  min-width: 0;
  overflow-wrap: anywhere;
}

.picker-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
  flex: 1;
}

.picker-label {
  font-size: $label-sm-size;
  color: $text-secondary;
}

.picker-value {
  font-size: $body-md-size;
  color: $text-primary;
  overflow-wrap: anywhere;
}

.picker-value.placeholder {
  color: $text-hint;
}

.notice {
  display: flex;
  flex-direction: column;
  gap: $spacing-xs;
  background: rgba($warning, 0.1);
  border-radius: $radius;
  padding: $spacing-sm;
  font-size: $label-bold-size;
  line-height: 1.6;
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

.history-entry {
  border-left: 2px solid $border;
  padding: 0 0 $spacing-sm $spacing-sm;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  min-width: 0;
}

.history-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: $spacing-xs;
}

.history-entry .section-label {
  text-transform: capitalize;
}

.history-reason {
  font-size: $body-md-size;
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.team-sheet {
  background: $surface;
  border-radius: 24rpx 24rpx 0 0;
  padding: 28rpx 0 calc(24rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  max-width: 100%;
  box-sizing: border-box;
}

.sheet-handle {
  width: 70rpx;
  height: 8rpx;
  border-radius: $radius-full;
  background: $border;
  margin: 0 auto 22rpx;
}

.sheet-heading {
  padding: 0 32rpx 24rpx;
}

.sheet-title {
  font-size: 34rpx;
  font-weight: 800;
  overflow-wrap: anywhere;
}

.close-button {
  flex-shrink: 0;
  width: 64rpx;
  height: 64rpx;
  margin: 0;
  border: 0;
}

.sheet-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: $spacing-xs;
  margin: 0 32rpx 24rpx;
  padding: 8rpx;
  border-radius: $radius-md;
  background: $surface-container-low;
}

.sheet-tab {
  flex: 1 1 120rpx;
  text-align: center;
  padding: 16rpx 8rpx;
  font-size: $body-md-size;
  color: $text-secondary;
  border-radius: $radius;
}

.sheet-tab.active {
  background: $surface;
  color: $primary;
  font-weight: 700;
  box-shadow: $shadow-ambient;
}

.sheet-scroll {
  height: 52vh;
  max-width: 100%;
}

.sheet-content {
  display: flex;
  flex-direction: column;
  gap: $spacing-md;
  padding: 0 32rpx 24rpx;
  min-width: 0;
}

.roster-summary {
  padding: $spacing-md;
  border-radius: $radius-md;
  background: $surface-container-low;
  min-width: 0;
}

.student-row {
  padding: $spacing-sm 0;
  border-bottom: 1px solid $divider;
  justify-content: flex-start;
  flex-wrap: wrap;
}

.unavailable {
  opacity: 0.55;
}

.sheet-footer {
  padding: 24rpx 32rpx 0;
  border-top: 1px solid $divider;
}

@media screen and (max-width: 360px) {
  .summary-card,
  .team-card,
  .controls-card {
    padding: $spacing-sm;
  }

  .manager {
    gap: $spacing-xs;
  }

  .sheet-content {
    padding: 0 24rpx 20rpx;
  }
}
</style>
