<script setup lang="ts">
import { onLoad, onUnload } from '@dcloudio/uni-app';
import { computed, reactive, ref, watch } from 'vue';
import {
  activateAttendanceWindow,
  createActivityRole,
  createAttendanceWindow,
  createSession,
  deactivateAttendanceWindow,
  deleteSession,
  extendAttendanceWindow,
  getActivityDetailForPresident,
  getSessionAttendanceStats,
  getSessionWindows,
  linkActivityRole,
  publishActivity,
  setSessionRoles,
  unlinkActivityRole,
  updateSession,
} from '@/app/data/api/president.api';
import { getActivities, getActivityRoles } from '@/app/data/api/activities.api';
import type {
  ActivityDetailWithSessions,
  AttendanceWindow,
  CreateSessionPayload,
  PresidentActivitySession,
  SessionAttendanceStats,
} from '@/app/data/models/president.models';
import type {
  ActivityEntryMode,
  ActivityRegistrationMode,
  ActivitySummary,
  RelatedRoleSummary,
} from '@/app/data/models/activity.models';
import {
  organizerHostRoles,
  roleEligibleSessionsLabel,
  roleModeLabel,
  roleSeatsLabel,
} from '@/app/data/models/activity-roles';
import { extractActivityErrorMessage } from '@/app/data/models/activity.models';
import {
  buildCreateActivityRolePayload,
  buildLinkActivityRolePayload,
  buildSetSessionRolesPayload,
  filterLinkableActivities,
  parseRoleActionError,
  validateCreateRoleForm,
  validateHostSessionSelection,
  validateLinkRoleForm,
} from '../utils/activity-roles';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { bounceOutOfPresidentArea, handlePresidentApiError, usePresidentOrg } from '../composables/use-president-org';
import PresidentVolunteerManager from '../components/president-volunteer-manager.vue';
import ActivityRegistrationSettings from '../components/activity-registration-settings.vue';
import { getPublicWebOrigin } from '@/app/core/services/public-web-origin.service';
import type { ChatConversation } from '@/modules/chat/models/chat.types';

interface SessionState {
  loading: boolean;
  statsError: boolean;
  windows: AttendanceWindow[];
  stats: SessionAttendanceStats | null;
  expanded: boolean;
  busy: boolean;
}

interface SessionRoleState {
  appliesToAll: boolean;
  selectedActivityIds: number[];
  saving: boolean;
  error: string;
}

const { load, org, hasPower } = usePresidentOrg();
const canPublish = computed(() => hasPower('activity.publish'));
const canEditActivity = computed(() => hasPower('activity.edit'));
const canEditSessions = computed(() => hasPower('activity.edit'));
const canManageRoles = computed(() => hasPower('activity.edit'));
const canReadRegistrations = computed(() => hasPower('registration.read'));
const canAttendanceStats = computed(() => hasPower('attendance.read_stats'));
const canManageAttendance = computed(() => hasPower('attendance.manage'));
const canReadAttendance = computed(() => canAttendanceStats.value || canManageAttendance.value);
const canRoster = computed(() => canAttendanceStats.value && hasPower('registration.read'));
const canManageVolunteers = computed(() => hasPower('volunteer.manage'));
const canViewSpecialChecks = computed(() => org.value?.role === 'PRESIDENT');
const canViewBlocks = computed(() => org.value?.role === 'PRESIDENT');
const activity = ref<ActivityDetailWithSessions | null>(null);
const teamSizeMeta = computed(() => {
  const current = activity.value;
  if (!current || current.registration_mode !== 'TEAM') return '';
  if (!current.team_size_min || !current.team_size_max) return '';
  return `${current.team_size_min}–${current.team_size_max} members each`;
});
const mainRegistrationActionLabel = computed(() =>
  activity.value?.registration_mode === 'TEAM' ? 'Manage Teams' : 'Registrations',
);
const hasMoreActions = computed(() => {
  if (!activity.value) return false;
  return Boolean(
    canViewSpecialChecks.value ||
    canViewBlocks.value ||
    activity.value.status === 'PUBLISHED',
  );
});
const hostRolesEditable = computed(() =>
  activity.value?.parent_activity_id == null &&
  ['DRAFT', 'PUBLISHED', 'ACTIVE'].includes(activity.value?.status ?? ''),
);
const canCreateRoles = computed(() =>
  canManageRoles.value && hostRolesEditable.value && hasPower('activity.create'),
);
const canLinkRoles = computed(() => canManageRoles.value && hostRolesEditable.value);
const canOpenManageRoles = computed(() =>
  Boolean(canCreateRoles.value || canLinkRoles.value || (canPublish.value && hostRolesEditable.value)),
);
const rolesHeaderActionLabel = computed(() => {
  if (!canOpenManageRoles.value) return '';
  if (clusterRoles.value.length > 1) return 'Manage roles';
  if (canCreateRoles.value) return '+ Add role';
  return canLinkRoles.value ? 'Manage roles' : '';
});
const showMoreActions = ref(false);
const showManageRoles = ref(false);
const showSessionActions = ref(false);
const sessionActionId = ref<number | null>(null);
const sessionAction = computed(() =>
  sessions.value.find((session) => session.id === sessionActionId.value) ?? null,
);
const isInitialLoading = ref(true);
const clockNow = ref(Date.now());
const sessionStates = reactive<Record<number, SessionState>>({});
const sessionRoleStates = reactive<Record<number, SessionRoleState>>({});
const rolesOverride = ref<RelatedRoleSummary[] | null>(null);
const roleActionError = ref('');
const roleActionErrorCode = ref('');
const showAddRole = ref(false);
const savingRole = ref(false);
const roleFormError = ref('');
const roleFormErrorCode = ref('');
const addRoleForm = reactive({
  roleLabel: '',
  hostRoleLabel: 'Participant',
  title: '',
  description: '',
  entryMode: 'REGISTERED' as ActivityEntryMode,
  registrationMode: 'INDIVIDUAL' as ActivityRegistrationMode,
  teamSizeMin: '',
  teamSizeMax: '',
  maxTeams: '',
  maxWaitlistedTeams: '',
  maxParticipants: '',
  hasWaitlist: false,
  waitlistMax: '',
  requiresApproval: false,
  approvalQuestionLabel: '',
  eligibleSessionIds: [] as number[],
  registrationOpen: '',
  registrationClose: '',
});
const showAddRoleOpenPicker = ref(false);
const showAddRoleClosePicker = ref(false);
const addRoleOpenPickerValue = ref(Date.now());
const addRoleClosePickerValue = ref(Date.now());
const addRoleMinDate = ref(Date.now());
const showPublishSheet = ref(false);
const publishing = ref(false);
const showLinkRole = ref(false);
const savingLinkRole = ref(false);
const linkRoleLoading = ref(false);
const linkCandidates = ref<ActivitySummary[]>([]);
const linkCandidatesError = ref('');
const linkFormError = ref('');
const linkFormErrorCode = ref('');
const selectedLinkChildId = ref<number | null>(null);
const linkRoleForm = reactive({
  roleLabel: '',
  hostRoleLabel: 'Participant',
  eligibleSessionIds: [] as number[],
});
const sessionDate = ref('');
const startTime = ref('');
const endTime = ref('');
const location = ref('');
const editing = ref<PresidentActivitySession | null>(null);
const showForm = ref(false);
const showDatePicker = ref(false);
const showStartTimePicker = ref(false);
const showEndTimePicker = ref(false);
const datePickerValue = ref(Date.now());
const startTimePickerValue = ref('09:00');
const endTimePickerValue = ref('10:00');
const savingSession = ref(false);
let id = 0;
let clockTimer: ReturnType<typeof setInterval> | null = null;

const sessions = computed(() => [...(activity.value?.sessions ?? [])].sort((a, b) =>
  new Date(a.start_time).getTime() - new Date(b.start_time).getTime()));

const isChildActivity = computed(() =>
  activity.value?.parent_activity_id != null || Boolean(activity.value?.parent_summary),
);
const hostActivityId = computed(() =>
  activity.value?.parent_activity_id ?? activity.value?.parent_summary?.id ?? activity.value?.id ?? id,
);
const hasHostRoleLabel = computed(() => Boolean(activity.value?.role_label?.trim()));
const clusterRoles = computed<RelatedRoleSummary[]>(() => {
  if (!activity.value || isChildActivity.value) return [];
  if (rolesOverride.value && rolesOverride.value.length) return rolesOverride.value;
  return organizerHostRoles(activity.value);
});
const clusterHasWalkIn = computed(() =>
  clusterRoles.value.some((role) => role.entry_mode === 'WALK_IN'),
);
const showSessionRoleControls = computed(() =>
  !isChildActivity.value && clusterRoles.value.length > 1,
);
const draftChildRoles = computed(() =>
  clusterRoles.value.filter((role) => role.id !== activity.value?.id && role.status === 'DRAFT'),
);
const hostSupportsChildPublishing = computed(() =>
  activity.value?.status === 'PUBLISHED' || activity.value?.status === 'ACTIVE',
);
function canPublishChildRole(role: RelatedRoleSummary): boolean {
  return canPublish.value &&
    hostRolesEditable.value &&
    hostSupportsChildPublishing.value &&
    role.id !== activity.value?.id &&
    role.status === 'DRAFT';
}

function stateFor(session: PresidentActivitySession): SessionState {
  const existing = sessionStates[session.id];
  if (existing) return existing;

  sessionStates[session.id] = {
    loading: false, statsError: false, windows: [], stats: null, expanded: false, busy: false,
  };
  // Read it back through the reactive record so callers always mutate Vue's proxy.
  return sessionStates[session.id];
}

function sessionPhase(session: PresidentActivitySession): 'upcoming' | 'live' | 'past' {
  const now = clockNow.value;
  const startAt = new Date(session.start_time).getTime();
  const endAt = new Date(session.end_time).getTime();
  if (!Number.isNaN(endAt) && now >= endAt) return 'past';
  if (!Number.isNaN(startAt) && !Number.isNaN(endAt) && now >= startAt) return 'live';
  return 'upcoming';
}

function formatSession(session: PresidentActivitySession): string {
  const startAt = new Date(session.start_time);
  const endAt = new Date(session.end_time);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) return session.session_date;
  const day = startAt.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const from = startAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const to = endAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${day} · ${from}–${to}`;
}

function formatSessionTimeRange(session: PresidentActivitySession): string {
  const startAt = new Date(session.start_time);
  const endAt = new Date(session.end_time);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) return session.session_date;
  const from = startAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const to = endAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${from} – ${to}`;
}

function sessionDateParts(session: PresidentActivitySession): { dow: string; day: string; mon: string } {
  let date = new Date(session.start_time);
  if (Number.isNaN(date.getTime()) && session.session_date) {
    const [year, month, day] = session.session_date.split('-').map(Number);
    if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(day)) {
      date = new Date(year, month - 1, day);
    }
  }
  if (Number.isNaN(date.getTime())) return { dow: '', day: '--', mon: '' };
  return {
    dow: date.toLocaleDateString([], { weekday: 'short' }).slice(0, 3).toUpperCase(),
    day: String(date.getDate()),
    mon: date.toLocaleDateString([], { month: 'short' }).slice(0, 3).toUpperCase(),
  };
}

function phaseRelative(session: PresidentActivitySession): string {
  const phase = sessionPhase(session);
  if (phase === 'live') return 'Live now';
  if (phase === 'past') return 'Completed';
  const startAt = new Date(session.start_time).getTime();
  if (!Number.isFinite(startAt)) return 'Upcoming';
  const diff = startAt - clockNow.value;
  if (diff <= 0) return 'Upcoming';
  const minutes = Math.ceil(diff / 60_000);
  if (minutes < 60) return `Upcoming · in ${minutes} min`;
  const hours = Math.round(diff / 3_600_000);
  if (hours < 24) return `Upcoming · in ${hours} hr${hours === 1 ? '' : 's'}`;
  const days = Math.ceil(diff / 86_400_000);
  if (days <= 14) return `Upcoming · in ${days} day${days === 1 ? '' : 's'}`;
  return 'Upcoming';
}

function roleChipMeta(role: RelatedRoleSummary): string {
  const mode = roleModeLabel(role);
  if (role.registration_mode === 'TEAM') return `${mode} · ${roleSeatsLabel(role)}`;
  const current = role.current_participants ?? 0;
  const max = role.max_participants;
  return `${mode} · ${max ? `${current}/${max}` : current}`;
}

function statusPillClass(status?: string): string {
  return `status-${String(status ?? '').toLowerCase()}`;
}

function roleInitial(role: RelatedRoleSummary): string {
  return (role.role_label || '?').trim().charAt(0).toUpperCase() || '?';
}

function sessionRoleTags(session: PresidentActivitySession): Array<{ key: string; label: string; all: boolean }> {
  if (!showSessionRoleControls.value) return [];
  const state = roleStateFor(session);
  if (state.appliesToAll) return [{ key: 'all', label: 'All roles', all: true }];
  const tags = clusterRoles.value
    .filter((role) => state.selectedActivityIds.includes(role.id))
    .map((role) => ({ key: `role-${role.id}`, label: role.role_label, all: false }));
  return tags.length ? tags : [{ key: 'all', label: 'All roles', all: true }];
}

function hasSessionActions(session: PresidentActivitySession): boolean {
  if (isChildActivity.value) return false;
  const phase = sessionPhase(session);
  const canEditSession = canEditSessions.value && phase !== 'past';
  const canViewWindows = canReadAttendance.value && phase !== 'live';
  return Boolean(canEditSession || canManageVolunteers.value || canViewWindows);
}

function openSessionActions(session: PresidentActivitySession) {
  if (!hasSessionActions(session)) return;
  sessionActionId.value = session.id;
  showSessionActions.value = true;
}

function closeSessionActions() {
  showSessionActions.value = false;
}

function editSessionFromAction(session: PresidentActivitySession) {
  showSessionActions.value = false;
  edit(session);
}

function deleteSessionFromAction(session: PresidentActivitySession) {
  showSessionActions.value = false;
  remove(session);
}

function showWindowsFromAction(session: PresidentActivitySession) {
  showSessionActions.value = false;
  const state = stateFor(session);
  state.expanded = true;
  if (!state.windows.length && !state.stats) void loadSessionData(session);
}

function openManageRoles() {
  if (isChildActivity.value || !activity.value) return;
  showManageRoles.value = true;
}

function handleSingleRoleTap() {
  if (canOpenManageRoles.value) openManageRoles();
}

function handleRolesHeaderAction() {
  if (clusterRoles.value.length > 1 || !canCreateRoles.value) openManageRoles();
  else openAddRole();
}

function openAddRoleFromManage() {
  showManageRoles.value = false;
  openAddRole();
}

function openLinkRoleFromManage() {
  showManageRoles.value = false;
  void openLinkRole();
}

function handleRoleChipTap(role: RelatedRoleSummary) {
  if (!activity.value) return;
  if (role.id === activity.value.id) {
    if (canOpenManageRoles.value) openManageRoles();
    return;
  }
  go(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL, `activityId=${role.id}`);
}

function shareFromMoreActions() {
  showMoreActions.value = false;
  copyActivityLink();
}

function specialChecksFromMoreActions() {
  showMoreActions.value = false;
  if (!id) return;
  go(APP_ROUTES.PRESIDENT_SPECIAL_CHECKS, `activityId=${id}`);
}

function blockStudentsFromMoreActions() {
  showMoreActions.value = false;
  if (!activity.value || activity.value.status === 'DRAFT') return;
  go(APP_ROUTES.PRESIDENT_BLOCK_CREATE, `activityId=${id}`);
}

async function loadSessionData(session: PresidentActivitySession) {
  const state = stateFor(session);
  if (isChildActivity.value) {
    state.loading = false;
    state.statsError = false;
    state.windows = [];
    state.stats = null;
    return;
  }
  if (!canReadAttendance.value) {
    state.loading = false;
    state.statsError = false;
    return;
  }
  if (state.loading) return;
  state.loading = true;
  state.statsError = false;
  try {
    if (sessionPhase(session) === 'past') {
      state.stats = await getSessionAttendanceStats(id, session.id);
      state.windows = [];
    } else {
      const [windows, stats] = await Promise.all([
        getSessionWindows(session.id),
        getSessionAttendanceStats(id, session.id).catch(() => {
          state.statsError = true;
          return null;
        }),
      ]);
      state.windows = windows;
      state.stats = stats;
    }
  } catch (error) {
    state.statsError = true;
    if (!await handlePresidentApiError(error)) uni.showToast({ title: 'Could not load session attendance', icon: 'none' });
  } finally {
    state.loading = false;
  }
}

function syncSessionRoleStates() {
  const list = activity.value?.sessions ?? [];
  const roleIds = clusterRoles.value.map((role) => role.id);
  for (const session of list) {
    const existing = sessionRoleStates[session.id];
    if (existing?.saving) continue;
    const eligibleIds = Array.isArray(session.eligible_activity_ids) && session.eligible_activity_ids.length
      ? session.eligible_activity_ids.filter((activityId) => roleIds.includes(activityId))
      : roleIds;
    sessionRoleStates[session.id] = {
      appliesToAll: session.applies_to_all_roles !== false,
      selectedActivityIds: eligibleIds.length ? eligibleIds : roleIds,
      saving: false,
      error: existing?.error ?? '',
    };
  }
}

function roleStateFor(session: PresidentActivitySession): SessionRoleState {
  const existing = sessionRoleStates[session.id];
  if (existing) return existing;
  const roleIds = clusterRoles.value.map((role) => role.id);
  const eligibleIds = Array.isArray(session.eligible_activity_ids) && session.eligible_activity_ids.length
    ? session.eligible_activity_ids.filter((activityId) => roleIds.includes(activityId))
    : roleIds;
  sessionRoleStates[session.id] = {
    appliesToAll: session.applies_to_all_roles !== false,
    selectedActivityIds: eligibleIds.length ? eligibleIds : roleIds,
    saving: false,
    error: '',
  };
  return sessionRoleStates[session.id];
}

function sessionRoleChecked(session: PresidentActivitySession, roleId: number): boolean {
  const state = roleStateFor(session);
  return state.appliesToAll || state.selectedActivityIds.includes(roleId);
}

async function saveSessionRoles(
  session: PresidentActivitySession,
  next: { appliesToAll: boolean; selectedActivityIds: number[] },
) {
  if (!canEditSessions.value || !activity.value) return;
  if (sessionPhase(session) === 'past') return;
  const state = roleStateFor(session);
  if (state.saving) return;
  const previous = {
    appliesToAll: state.appliesToAll,
    selectedActivityIds: [...state.selectedActivityIds],
  };
  state.appliesToAll = next.appliesToAll;
  state.selectedActivityIds = next.appliesToAll ? [...state.selectedActivityIds] : [...next.selectedActivityIds];
  if (next.appliesToAll) {
    state.selectedActivityIds = clusterRoles.value.map((role) => role.id);
  }
  state.saving = true;
  state.error = '';
  try {
    const updated = await setSessionRoles(
      activity.value.id,
      session.id,
      buildSetSessionRolesPayload(next.appliesToAll, next.selectedActivityIds),
    );
    const index = activity.value.sessions.findIndex((item) => item.id === session.id);
    if (index >= 0) {
      activity.value.sessions[index] = { ...activity.value.sessions[index], ...updated };
    }
    state.appliesToAll = updated.applies_to_all_roles;
    state.selectedActivityIds = updated.applies_to_all_roles
      ? clusterRoles.value.map((role) => role.id)
      : updated.eligible_activity_ids;
  } catch (error) {
    state.appliesToAll = previous.appliesToAll;
    state.selectedActivityIds = previous.selectedActivityIds;
    if (!await handlePresidentApiError(error)) {
      const info = parseRoleActionError(error, 'Could not update session roles');
      state.error = info.message;
      uni.showToast({ title: info.message, icon: 'none' });
    }
  } finally {
    state.saving = false;
  }
}

function toggleSessionAllRoles(session: PresidentActivitySession) {
  if (!canEditSessions.value) return;
  if (sessionPhase(session) === 'past') return;
  const state = roleStateFor(session);
  if (state.saving) return;
  const roleIds = clusterRoles.value.map((role) => role.id);
  if (state.appliesToAll) {
    void saveSessionRoles(session, { appliesToAll: false, selectedActivityIds: roleIds });
  } else {
    void saveSessionRoles(session, { appliesToAll: true, selectedActivityIds: [] });
  }
}

function toggleSessionRole(session: PresidentActivitySession, roleId: number) {
  if (!canEditSessions.value) return;
  if (sessionPhase(session) === 'past') return;
  const state = roleStateFor(session);
  if (state.saving || state.appliesToAll) return;
  const selected = new Set(state.selectedActivityIds);
  if (selected.has(roleId)) selected.delete(roleId);
  else selected.add(roleId);
  if (!selected.size) {
    state.error = 'Select at least one role for this session.';
    uni.showToast({ title: 'Select at least one role', icon: 'none' });
    return;
  }
  void saveSessionRoles(session, { appliesToAll: false, selectedActivityIds: [...selected] });
}

async function refreshRolesFromApi() {
  if (isChildActivity.value || !activity.value) return;
  if (typeof getActivityRoles !== 'function') return;
  try {
    const response = await getActivityRoles(activity.value.id);
    if (Array.isArray(response.roles) && response.roles.length) {
      rolesOverride.value = response.roles;
      syncSessionRoleStates();
    }
  } catch {
    // Keep the roles embedded on the activity detail response.
  }
}

function parseDateMs(value?: string | null): number | null {
  if (!value) return null;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function earliestUpcomingSessionStartIso(): string {
  const now = Date.now();
  const starts = sessions.value
    .map((session) => parseDateMs(session.start_time))
    .filter((value): value is number => value !== null && value > now)
    .sort((a, b) => a - b);
  return starts.length ? new Date(starts[0]).toISOString() : '';
}

function defaultRoleRegistrationWindow(): { open: string; close: string } {
  const host = activity.value;
  const now = Date.now();
  const hostOpen = host?.registration_open ?? null;
  const hostClose = host?.registration_close ?? null;
  const openMs = parseDateMs(hostOpen);
  const closeMs = parseDateMs(hostClose);
  if (
    host?.status === 'DRAFT' &&
    host?.entry_mode !== 'WALK_IN' &&
    openMs !== null &&
    closeMs !== null &&
    openMs < closeMs &&
    closeMs > now
  ) {
    return { open: hostOpen as string, close: hostClose as string };
  }
  return {
    open: new Date(now).toISOString(),
    close: earliestUpcomingSessionStartIso(),
  };
}

function clearAddRoleTeamFields() {
  addRoleForm.teamSizeMin = '';
  addRoleForm.teamSizeMax = '';
  addRoleForm.maxTeams = '';
  addRoleForm.maxWaitlistedTeams = '';
}

function clearAddRoleWaitlistFields() {
  addRoleForm.waitlistMax = '';
  addRoleForm.maxWaitlistedTeams = '';
}

function clearAddRoleIndividualFields() {
  addRoleForm.maxParticipants = '';
  addRoleForm.waitlistMax = '';
}

function clearAddRoleApprovalFields() {
  addRoleForm.requiresApproval = false;
  addRoleForm.approvalQuestionLabel = '';
}

function clearAddRoleRegistrationFields() {
  clearAddRoleTeamFields();
  clearAddRoleIndividualFields();
  addRoleForm.hasWaitlist = false;
  clearAddRoleApprovalFields();
  addRoleForm.registrationOpen = '';
  addRoleForm.registrationClose = '';
}

function openAddRole() {
  if (!canCreateRoles.value) return;
  roleFormError.value = '';
  roleFormErrorCode.value = '';
  const registrationWindow = defaultRoleRegistrationWindow();
  addRoleMinDate.value = Date.now();
  Object.assign(addRoleForm, {
    roleLabel: '',
    hostRoleLabel: activity.value?.role_label?.trim() || 'Participant',
    title: '',
    description: '',
    entryMode: 'REGISTERED',
    registrationMode: 'INDIVIDUAL',
    teamSizeMin: '',
    teamSizeMax: '',
    maxTeams: '',
    maxWaitlistedTeams: '',
    maxParticipants: '',
    hasWaitlist: false,
    waitlistMax: '',
    requiresApproval: false,
    approvalQuestionLabel: '',
    eligibleSessionIds: sessions.value.map((session) => session.id),
    registrationOpen: registrationWindow.open,
    registrationClose: registrationWindow.close,
  });
  showAddRole.value = true;
}

function setAddRoleEntryMode(mode: ActivityEntryMode) {
  if (mode === 'WALK_IN' && clusterHasWalkIn.value) {
    uni.showToast({ title: 'This event already has a walk-in role', icon: 'none' });
    return;
  }
  addRoleForm.entryMode = mode;
  if (mode === 'WALK_IN') {
    addRoleForm.registrationMode = 'INDIVIDUAL';
    clearAddRoleRegistrationFields();
  }
  roleFormError.value = '';
  roleFormErrorCode.value = '';
}

function setAddRoleRegistrationMode(mode: ActivityRegistrationMode) {
  if (addRoleForm.entryMode === 'WALK_IN') return;
  addRoleForm.registrationMode = mode;
  if (mode === 'TEAM') {
    clearAddRoleIndividualFields();
    clearAddRoleApprovalFields();
  } else {
    clearAddRoleTeamFields();
  }
  roleFormError.value = '';
  roleFormErrorCode.value = '';
}

function openAddRoleDatePicker(target: 'open' | 'close') {
  const current = target === 'open' ? addRoleForm.registrationOpen : addRoleForm.registrationClose;
  const value = parseDateMs(current) ?? Date.now();
  if (target === 'open') {
    addRoleOpenPickerValue.value = value;
    showAddRoleOpenPicker.value = true;
  } else {
    addRoleClosePickerValue.value = value;
    showAddRoleClosePicker.value = true;
  }
}

function confirmAddRoleDatePicker(target: 'open' | 'close') {
  const value = target === 'open' ? addRoleOpenPickerValue.value : addRoleClosePickerValue.value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return;
  const iso = parsed.toISOString();
  if (target === 'open') {
    addRoleForm.registrationOpen = iso;
    showAddRoleOpenPicker.value = false;
  } else {
    addRoleForm.registrationClose = iso;
    showAddRoleClosePicker.value = false;
  }
  roleFormError.value = '';
  roleFormErrorCode.value = '';
}

function toggleAddRoleSession(sessionId: number) {
  const index = addRoleForm.eligibleSessionIds.indexOf(sessionId);
  if (index >= 0) addRoleForm.eligibleSessionIds.splice(index, 1);
  else addRoleForm.eligibleSessionIds.push(sessionId);
}

watch(() => addRoleForm.entryMode, (mode) => {
  if (mode === 'WALK_IN') {
    addRoleForm.registrationMode = 'INDIVIDUAL';
    clearAddRoleRegistrationFields();
  }
});

watch(() => addRoleForm.registrationMode, (mode) => {
  if (addRoleForm.entryMode === 'WALK_IN') return;
  if (mode === 'TEAM') {
    clearAddRoleIndividualFields();
    clearAddRoleApprovalFields();
  } else {
    clearAddRoleTeamFields();
  }
});

watch(() => addRoleForm.hasWaitlist, (enabled) => {
  if (!enabled) clearAddRoleWaitlistFields();
});

watch(() => addRoleForm.requiresApproval, (enabled) => {
  if (!enabled) addRoleForm.approvalQuestionLabel = '';
});

async function submitCreateRole() {
  if (savingRole.value || !canCreateRoles.value || !activity.value) return;
  roleFormError.value = '';
  roleFormErrorCode.value = '';
  const validation = validateCreateRoleForm({ ...addRoleForm, hostHasRoleLabel: false });
  if (validation) {
    roleFormError.value = validation;
    return;
  }
  const sessionValidation = validateHostSessionSelection(
    addRoleForm.eligibleSessionIds,
    sessions.value.map((session) => session.id),
  );
  if (sessionValidation) {
    roleFormError.value = sessionValidation;
    return;
  }
  savingRole.value = true;
  try {
    const payload = buildCreateActivityRolePayload({
      ...addRoleForm,
      hostHasRoleLabel: false,
      hostRoleLabel: activity.value.role_label?.trim() || addRoleForm.hostRoleLabel,
    });
    await createActivityRole(activity.value.id, payload);
    showAddRole.value = false;
    roleActionError.value = '';
    roleActionErrorCode.value = '';
    uni.showToast({ title: 'Role added', icon: 'success' });
    await refresh();
    await refreshRolesFromApi();
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      const info = parseRoleActionError(error, 'Could not add role');
      roleFormError.value = info.message;
      roleFormErrorCode.value = info.code;
    }
  } finally {
    savingRole.value = false;
  }
}

async function loadLinkCandidates() {
  linkRoleLoading.value = true;
  linkCandidatesError.value = '';
  try {
    if (typeof getActivities !== 'function') {
      linkCandidates.value = [];
      return;
    }
    const orgId = activity.value?.org_id || org.value?.orgId;
    const [publishedActivities, draftActivities] = await Promise.all([
      getActivities({
        org_id: orgId,
        status: 'PUBLISHED',
        limit: 100,
        include_children: false,
      }),
      getActivities({
        org_id: orgId,
        status: 'DRAFT',
        limit: 100,
        include_children: false,
      }),
    ]);
    const merged = [
      ...(Array.isArray(publishedActivities) ? publishedActivities : []),
      ...(Array.isArray(draftActivities) ? draftActivities : []),
    ];
    const seenIds = new Set<number>();
    const deduped = merged.filter((item) => {
      if (seenIds.has(item.id)) return false;
      seenIds.add(item.id);
      return true;
    });
    linkCandidates.value = filterLinkableActivities(
      deduped,
      activity.value?.id ?? id,
      orgId,
      activity.value?.status ?? null,
    );
  } catch (error) {
    const info = parseRoleActionError(error, 'Could not load activities');
    linkCandidatesError.value = info.message;
    linkCandidates.value = [];
  } finally {
    linkRoleLoading.value = false;
  }
}

async function openLinkRole() {
  if (!canLinkRoles.value) return;
  linkFormError.value = '';
  linkFormErrorCode.value = '';
  linkCandidatesError.value = '';
  linkCandidates.value = [];
  selectedLinkChildId.value = null;
  linkRoleForm.roleLabel = '';
  linkRoleForm.hostRoleLabel = activity.value?.role_label?.trim() || 'Participant';
  linkRoleForm.eligibleSessionIds = sessions.value.map((session) => session.id);
  showLinkRole.value = true;
  await loadLinkCandidates();
}

function selectLinkCandidate(candidate: ActivitySummary) {
  selectedLinkChildId.value = candidate.id;
  linkFormError.value = '';
  linkFormErrorCode.value = '';
}

function toggleLinkRoleSession(sessionId: number) {
  const index = linkRoleForm.eligibleSessionIds.indexOf(sessionId);
  if (index >= 0) linkRoleForm.eligibleSessionIds.splice(index, 1);
  else linkRoleForm.eligibleSessionIds.push(sessionId);
}

async function submitLinkRole() {
  if (savingLinkRole.value || !canLinkRoles.value || !activity.value) return;
  linkFormError.value = '';
  linkFormErrorCode.value = '';
  const roleLabel = linkRoleForm.roleLabel.trim();
  const hostRoleLabel = activity.value.role_label?.trim() || linkRoleForm.hostRoleLabel;
  const linkValidation = validateLinkRoleForm({
    childActivityId: selectedLinkChildId.value,
    roleLabel,
    hostRoleLabel,
    hostHasRoleLabel: false,
    eligibleSessionIds: linkRoleForm.eligibleSessionIds,
  });
  if (linkValidation) {
    linkFormError.value = linkValidation;
    return;
  }
  const sessionValidation = validateHostSessionSelection(
    linkRoleForm.eligibleSessionIds,
    sessions.value.map((session) => session.id),
  );
  if (sessionValidation) {
    linkFormError.value = sessionValidation;
    return;
  }
  savingLinkRole.value = true;
  try {
    const payload = buildLinkActivityRolePayload({
      childActivityId: selectedLinkChildId.value as number,
      roleLabel,
      hostRoleLabel,
      hostHasRoleLabel: false,
      eligibleSessionIds: linkRoleForm.eligibleSessionIds,
    });
    await linkActivityRole(activity.value.id, payload);
    showLinkRole.value = false;
    roleActionError.value = '';
    roleActionErrorCode.value = '';
    uni.showToast({ title: 'Activity linked', icon: 'success' });
    await refresh();
    await refreshRolesFromApi();
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      const info = parseRoleActionError(error, 'Could not link activity');
      linkFormError.value = info.message;
      linkFormErrorCode.value = info.code;
    }
  } finally {
    savingLinkRole.value = false;
  }
}

function confirmUnlinkRole(role: RelatedRoleSummary) {
  if (!canManageRoles.value || !hostRolesEditable.value || isChildActivity.value || !activity.value) return;
  if (role.id === activity.value.id || role.status !== 'DRAFT') return;
  uni.showModal({
    title: 'Unlink role?',
    content: `Remove ${role.role_label} from this event? It will become a standalone draft activity.`,
    confirmText: 'Unlink',
    success: (result) => {
      if (result?.confirm) void performUnlinkRole(role);
    },
  });
}

async function performUnlinkRole(role: RelatedRoleSummary) {
  if (!activity.value) return;
  roleActionError.value = '';
  roleActionErrorCode.value = '';
  try {
    await unlinkActivityRole(activity.value.id, role.id);
    roleActionError.value = '';
    roleActionErrorCode.value = '';
    uni.showToast({ title: 'Role unlinked', icon: 'success' });
    await refresh();
    await refreshRolesFromApi();
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      const info = parseRoleActionError(error, 'Could not unlink role');
      roleActionError.value = info.message;
      roleActionErrorCode.value = info.code;
      uni.showToast({ title: info.message, icon: 'none' });
    }
  }
}

function openHostActivity() {
  const targetHostId = hostActivityId.value;
  if (!targetHostId) return;
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL)}?activityId=${targetHostId}`,
  });
}

async function refresh() {
  if (!activity.value) return;
  try {
    activity.value = await getActivityDetailForPresident(id);
    roleActionError.value = '';
    roleActionErrorCode.value = '';
    rolesOverride.value = null;
    syncSessionRoleStates();
    if (canReadAttendance.value && !isChildActivity.value) {
      await Promise.all(activity.value.sessions.map(loadSessionData));
    }
  } catch (error) {
    if (!await handlePresidentApiError(error)) uni.showToast({ title: 'Failed to load activity', icon: 'none' });
  }
}

function localDateValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function localTimeValue(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function localDateTime(dateValue: string, timeValue: string): Date | null {
  const dateParts = dateValue.split('-').map(Number);
  const timeParts = timeValue.split(':').map(Number);
  if (dateParts.length !== 3 || timeParts.length !== 2 || [...dateParts, ...timeParts].some((part) => !Number.isFinite(part))) return null;
  const [year, month, day] = dateParts;
  const [hour, minute] = timeParts;
  const result = new Date(year, month - 1, day, hour, minute);
  return Number.isNaN(result.getTime()) ? null : result;
}

function formatRegistrationDateTime(value?: string | null) {
  if (!value) return 'Not set';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Invalid date';
  return parsed.toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

const registrationCloseTimestamp = computed(() => {
  const value = activity.value?.registration_close;
  if (!value) return null;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
});

const registrationScheduleError = computed(() => {
  if (activity.value?.entry_mode === 'WALK_IN') return '';
  const closeValue = activity.value?.registration_close;
  if (!closeValue) return 'Registration close time is missing. Update the activity schedule before adding sessions.';
  if (registrationCloseTimestamp.value === null) return 'Registration close time is invalid. Update the activity schedule before adding sessions.';

  const openValue = activity.value?.registration_open;
  if (openValue) {
    const openTimestamp = new Date(openValue).getTime();
    if (!Number.isFinite(openTimestamp)) return 'Registration open time is invalid. Update the activity schedule before adding sessions.';
    if (openTimestamp > registrationCloseTimestamp.value) return 'Registration opens after it closes. Update the activity schedule before adding sessions.';
  }
  return '';
});

const sessionStart = computed(() => localDateTime(sessionDate.value, startTime.value));
const sessionEnd = computed(() => {
  const result = localDateTime(sessionDate.value, endTime.value);
  if (result && startTime.value && endTime.value && endTime.value < startTime.value) result.setDate(result.getDate() + 1);
  return result;
});

const overlappingSession = computed(() => {
  const candidateStart = sessionStart.value?.getTime();
  const candidateEnd = sessionEnd.value?.getTime();
  if (candidateStart === undefined || candidateEnd === undefined || candidateEnd <= candidateStart) return null;

  return sessions.value.find((session) => {
    if (session.id === editing.value?.id || session.status === 'CANCELLED') return false;
    const existingStart = new Date(session.start_time).getTime();
    const existingEnd = new Date(session.end_time).getTime();
    if (!Number.isFinite(existingStart) || !Number.isFinite(existingEnd)) return false;
    return candidateStart < existingEnd && candidateEnd > existingStart;
  }) ?? null;
});

const sessionFormError = computed(() => {
  if (registrationScheduleError.value || !sessionDate.value || !startTime.value) return '';

  const startAt = sessionStart.value;
  if (!startAt) return 'Choose a valid start date and time.';
  if (registrationCloseTimestamp.value !== null && startAt.getTime() <= registrationCloseTimestamp.value) {
    return `Start time must be after registration closes (${formatRegistrationDateTime(activity.value?.registration_close)}).`;
  }

  if (!endTime.value) return '';
  const endAt = sessionEnd.value;
  if (!endAt) return 'Choose a valid end time.';
  if (endAt <= startAt) return 'End time must be later than start time.';
  if (overlappingSession.value) {
    return `Overlaps Session ${overlappingSession.value.session_number} (${formatSession(overlappingSession.value)}).`;
  }
  return '';
});

const canSaveSession = computed(() => Boolean(
  sessionDate.value && startTime.value && endTime.value && !registrationScheduleError.value && !sessionFormError.value,
));

function pickerDateTimestamp(value?: string) {
  if (!value) return Date.now();
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).getTime();
}

function edit(session?: PresidentActivitySession) {
  if (!canEditSessions.value) return;
  if (session && sessionPhase(session) !== 'upcoming') {
    uni.showToast({ title: 'Only upcoming sessions can be edited', icon: 'none' });
    return;
  }
  editing.value = session ?? null;
  const sessionStartAt = session ? new Date(session.start_time) : null;
  const sessionEndAt = session ? new Date(session.end_time) : null;
  sessionDate.value = sessionStartAt && !Number.isNaN(sessionStartAt.getTime())
    ? localDateValue(sessionStartAt)
    : registrationCloseTimestamp.value !== null
      ? localDateValue(new Date(registrationCloseTimestamp.value))
      : '';
  startTime.value = sessionStartAt && !Number.isNaN(sessionStartAt.getTime()) ? localTimeValue(sessionStartAt) : '';
  endTime.value = sessionEndAt && !Number.isNaN(sessionEndAt.getTime()) ? localTimeValue(sessionEndAt) : '';
  location.value = session?.location ?? '';
  datePickerValue.value = pickerDateTimestamp(sessionDate.value);
  startTimePickerValue.value = startTime.value || '09:00';
  endTimePickerValue.value = endTime.value || '10:00';
  showForm.value = true;
}

function formatSessionDate(value: string) {
  const parsed = new Date(`${value}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function openDatePicker() {
  datePickerValue.value = pickerDateTimestamp(sessionDate.value || (registrationCloseTimestamp.value !== null
    ? localDateValue(new Date(registrationCloseTimestamp.value))
    : ''));
  showDatePicker.value = true;
}

function confirmDatePicker() {
  sessionDate.value = localDateValue(new Date(datePickerValue.value));
  showDatePicker.value = false;
}

function openTimePicker(type: 'start' | 'end') {
  if (type === 'start') {
    startTimePickerValue.value = startTime.value || '09:00';
    showStartTimePicker.value = true;
  } else {
    endTimePickerValue.value = endTime.value || '10:00';
    showEndTimePicker.value = true;
  }
}

function confirmTimePicker(type: 'start' | 'end') {
  if (type === 'start') {
    startTime.value = startTimePickerValue.value;
    showStartTimePicker.value = false;
  } else {
    endTime.value = endTimePickerValue.value;
    showEndTimePicker.value = false;
  }
}

async function save() {
  if (!canEditSessions.value || !canSaveSession.value) return;
  savingSession.value = true;
  try {
    const startDate = sessionStart.value;
    const endDate = sessionEnd.value;
    if (!startDate || !endDate) return;
    const payload: CreateSessionPayload = {
      session_date: sessionDate.value, start_time: startDate.toISOString(),
      end_time: endDate.toISOString(), location: location.value || undefined,
    };
    if (editing.value) await updateSession(id, editing.value.id, payload);
    else await createSession(id, payload);
    showForm.value = false;
    await refresh();
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      uni.showToast({ title: extractActivityErrorMessage(error, 'Could not save session'), icon: 'none' });
    }
  } finally {
    savingSession.value = false;
  }
}

function remove(session: PresidentActivitySession) {
  if (!canEditSessions.value) return;
  if (sessionPhase(session) === 'past') {
    uni.showToast({ title: 'Past sessions cannot be deleted', icon: 'none' });
    return;
  }
  uni.showModal({ title: 'Delete session?', content: 'This cannot be undone.', success: async (result) => {
    if (!result.confirm) return;
    try { await deleteSession(id, session.id); await refresh(); }
    catch (error) {
      if (!await handlePresidentApiError(error)) {
        uni.showToast({ title: extractActivityErrorMessage(error, 'Could not delete session'), icon: 'none' });
      }
    }
  } });
}

function go(route: string, query: string) { uni.navigateTo({ url: `${toPageUrl(route)}?${query}` }); }

function openGroupChat(conversation: ChatConversation) {
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.CHAT_ROOM)}?conversationId=${encodeURIComponent(conversation.id)}`,
  });
}

function copyActivityLink() {
  if (!activity.value || activity.value.status !== 'PUBLISHED') return;

  const origin = getPublicWebOrigin();
  const url = `${origin.replace(/\/+$/, '')}/activity?id=${activity.value.id}`;

  uni.setClipboardData({
    data: url,
    success: () => uni.showToast({ title: 'Activity link copied', icon: 'none' }),
    fail: () => uni.showToast({ title: 'Could not copy activity link', icon: 'none' }),
  });
}

function openAttendanceRoster() {
  if (!canRoster.value) return;
  const activityId = activity.value?.id;
  if (!activityId || !Number.isInteger(activityId)) return;
  go(APP_ROUTES.PRESIDENT_ROSTER, `activityId=${activityId}`);
}

function openRegistrations() {
  if (!canReadRegistrations.value || !activity.value) return;
  const parentQuery = activity.value.parent_activity_id
    ? `&parentActivityId=${activity.value.parent_activity_id}`
    : '';
  go(APP_ROUTES.PRESIDENT_REGISTRATIONS, `activityId=${activity.value.id}${parentQuery}`);
}

function publish() {
  if (!canPublish.value) return;
  if (!activity.value || !activity.value.sessions.length) {
    uni.showToast({ title: 'Add at least one session before publishing', icon: 'none' });
    return;
  }
  if (draftChildRoles.value.length) {
    showPublishSheet.value = true;
    return;
  }
  void performPublish(false);
}

async function performPublish(publishChildren: boolean) {
  if (!canPublish.value || !activity.value || publishing.value) return;
  publishing.value = true;
  try {
    await publishActivity(activity.value.id, { publishChildren });
    showPublishSheet.value = false;
    uni.showToast({
      title: publishChildren ? 'Host and draft roles published' : 'Activity published',
      icon: 'success',
    });
    await refresh();
    await refreshRolesFromApi();
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      const info = parseRoleActionError(error, 'Could not publish');
      uni.showToast({ title: info.message, icon: 'none' });
    }
  } finally {
    publishing.value = false;
  }
}

async function publishChildRole(role: RelatedRoleSummary) {
  if (!canPublish.value || publishing.value || !activity.value) return;
  if (!canPublishChildRole(role)) return;
  publishing.value = true;
  try {
    await publishActivity(role.id);
    uni.showToast({ title: `${role.role_label} published`, icon: 'success' });
    await refresh();
    await refreshRolesFromApi();
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      const info = parseRoleActionError(error, 'Could not publish role');
      roleActionError.value = info.message;
      roleActionErrorCode.value = info.code;
      uni.showToast({ title: info.message, icon: 'none' });
    }
  } finally {
    publishing.value = false;
  }
}

function windowPhase(windowItem: AttendanceWindow): 'live' | 'scheduled' | 'stopped' | 'closed' {
  const now = clockNow.value;
  const opens = new Date(windowItem.opens_at).getTime();
  const closes = windowItem.closes_at ? new Date(windowItem.closes_at).getTime() : NaN;
  if (!Number.isNaN(closes) && now >= closes) return 'closed';
  if (!windowItem.is_active) return 'stopped';
  return now < opens ? 'scheduled' : 'live';
}

function liveWindow(session: PresidentActivitySession) {
  return stateFor(session).windows.find((windowItem) => windowPhase(windowItem) === 'live');
}

function liveWindowScanned(session: PresidentActivitySession): number | null {
  const window = liveWindow(session);
  if (!window) return null;
  return stateFor(session).stats?.windows.find((item) => item.window_id === window.id)?.total_scanned ?? null;
}

function liveWindowProgress(session: PresidentActivitySession): number {
  const scanned = liveWindowScanned(session);
  const total = stateFor(session).stats?.total_registered ?? 0;
  if (scanned === null || total <= 0) return 0;
  return Math.min(100, Math.round((scanned / total) * 100));
}

function runWindowAction(session: PresidentActivitySession, action: () => Promise<unknown>) {
  if (!canManageAttendance.value) return;
  const state = stateFor(session);
  state.busy = true;
  void action().then(() => loadSessionData(session)).catch(async (error) => {
    if (!await handlePresidentApiError(error)) {
      uni.showToast({ title: extractActivityErrorMessage(error, 'Attendance action failed'), icon: 'none' });
    }
  }).finally(() => { state.busy = false; });
}

function startAttendance(session: PresidentActivitySession) {
  if (!canManageAttendance.value) return;
  if (sessionPhase(session) !== 'live') {
    uni.showToast({ title: 'Attendance windows can be opened during the session', icon: 'none' });
    return;
  }
  runWindowAction(session, () => createAttendanceWindow(session.id, {
    is_live: true, duration_minutes: 30, attendance_mode: 'VOLUNTEER',
  }));
}

function extendWindow(session: PresidentActivitySession, windowItem: AttendanceWindow) {
  if (!canManageAttendance.value) return;
  runWindowAction(session, () => extendAttendanceWindow(windowItem.id, 10));
}

function toggleWindow(session: PresidentActivitySession, windowItem: AttendanceWindow) {
  if (!canManageAttendance.value) return;
  runWindowAction(session, () => windowItem.is_active
    ? deactivateAttendanceWindow(windowItem.id)
    : activateAttendanceWindow(windowItem.id));
}

function showQr(session: PresidentActivitySession) {
  const activityId = activity.value?.id;
  if (!activityId) return;
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${session.id}&activityId=${activityId}` });
}

function toggleDetails(session: PresidentActivitySession) {
  if (!canReadAttendance.value || isChildActivity.value) return;
  const state = stateFor(session);
  state.expanded = !state.expanded;
  if (state.expanded && !state.windows.length && !state.stats) void loadSessionData(session);
}

onLoad(async (query) => {
  id = Number(query?.activityId);
  clockTimer = setInterval(() => { clockNow.value = Date.now(); }, 30_000);
  try {
    if (!await load()) return bounceOutOfPresidentArea();
    activity.value = await getActivityDetailForPresident(id);
    syncSessionRoleStates();
    if (canReadAttendance.value && !isChildActivity.value) {
      await Promise.all(activity.value.sessions.map(loadSessionData));
    }
  } catch (error) { await handlePresidentApiError(error); }
  finally { isInitialLoading.value = false; }
});

onUnload(() => {
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = null;
});
</script>

<template>
  <view class="page">
    <template v-if="isInitialLoading">
      <view class="skeleton-head">
        <view class="skeleton-copy">
          <view class="skeleton-block skeleton-title" />
          <view class="skeleton-block skeleton-tag" />
        </view>
        <view class="skeleton-block skeleton-top-action" />
      </view>

      <view class="skeleton-links">
        <view class="skeleton-block skeleton-link" />
        <view class="skeleton-block skeleton-link" />
      </view>

      <view class="skeleton-section-head">
        <view class="skeleton-section-copy">
          <view class="skeleton-block skeleton-section-title" />
          <view class="skeleton-block skeleton-section-hint" />
        </view>
        <view class="skeleton-block skeleton-add-action" />
      </view>

      <view v-for="index in 2" :key="index" class="skeleton-session-card">
        <view class="skeleton-session-head">
          <view class="skeleton-session-copy">
            <view class="skeleton-session-title-row">
              <view class="skeleton-block skeleton-session-title" />
              <view class="skeleton-block skeleton-phase" />
            </view>
            <view class="skeleton-block skeleton-session-meta" />
            <view class="skeleton-block skeleton-session-location" />
          </view>
          <view class="skeleton-edit-actions">
            <view class="skeleton-block skeleton-small-action" />
            <view class="skeleton-block skeleton-small-action" />
          </view>
        </view>
        <view class="skeleton-divider" />
        <view class="skeleton-attendance-row">
          <view class="skeleton-block skeleton-attendance-label" />
          <view class="skeleton-block skeleton-attendance-value" />
        </view>
        <view class="skeleton-block skeleton-window-hint" />
        <view class="skeleton-attendance-actions">
          <view class="skeleton-block skeleton-action" />
          <view class="skeleton-block skeleton-action skeleton-action-secondary" />
        </view>
      </view>
    </template>

    <template v-else>
      <view class="head">
        <view class="heading-copy">
          <view class="title-line">
            <text class="title">{{ activity?.title || 'Manage activity' }}</text>
            <text class="tag" :class="statusPillClass(activity?.status)">{{ activity?.status }}</text>
            <text v-if="isChildActivity && activity?.role_label" class="child-role-badge">{{ activity.role_label }}</text>
            <text v-if="activity?.entry_mode === 'WALK_IN'" class="walk-in-badge">Walk-in</text>
          </view>
          <view v-if="activity?.registration_mode === 'TEAM'" class="meta-row">
            <text class="meta-chip meta-chip-accent">{{ activity.confirmed_team_count ?? 0 }} / {{ activity.max_teams ?? 'Unlimited' }} teams</text>
            <text class="meta-chip">{{ activity.registered_member_count ?? 0 }} members</text>
            <text v-if="teamSizeMeta" class="meta-chip">{{ teamSizeMeta }}</text>
          </view>
        </view>
        <up-button v-if="activity?.status === 'DRAFT' && canPublish" type="primary" size="small" :disabled="publishing" :loading="publishing" @click="publish">Publish</up-button>
      </view>

      <view v-if="canReadRegistrations || canRoster || hasMoreActions" class="actions-row">
        <button v-if="canReadRegistrations" class="action-btn action-primary" :disabled="!activity" @click="openRegistrations">{{ mainRegistrationActionLabel }}</button>
        <button v-if="canRoster" class="action-btn action-secondary" :disabled="!activity" @click="openAttendanceRoster">Attendance roster</button>
        <button v-if="hasMoreActions" class="more-actions-btn" aria-label="More actions" @click="showMoreActions = true">
          <view class="more-dot" /><view class="more-dot" /><view class="more-dot" />
        </button>
      </view>

      <view v-if="isChildActivity && activity" class="child-host-banner">
        <view class="child-host-copy">
          <text class="child-host-title">Linked role: {{ activity.role_label || 'Role' }}</text>
          <text class="child-host-text">Sessions are managed on the Host activity: {{ activity.parent_summary?.title || 'Host activity' }}.</text>
        </view>
        <up-button size="small" type="primary" @click="openHostActivity">Open Host</up-button>
      </view>

      <ActivityGroupCard v-if="id" :activity-id="id" @open="openGroupChat" />

      <ActivityRegistrationSettings
        v-if="activity && activity.status === 'DRAFT' && canEditActivity"
        :activity="activity"
        :can-edit="canEditActivity"
        @changed="refresh"
      />

      <view v-if="activity && !isChildActivity" class="roles-section">
        <view class="section-head roles-section-head">
          <view class="section-title-wrap">
            <text class="section">Roles</text>
            <text v-if="clusterRoles.length > 1" class="count-pill">{{ clusterRoles.length }}</text>
          </view>
          <button v-if="rolesHeaderActionLabel" class="text-link-btn" @click="handleRolesHeaderAction">{{ rolesHeaderActionLabel }}</button>
        </view>
        <view
          v-if="clusterRoles.length === 1"
          class="role-single"
          :class="{ 'role-single-clickable': canOpenManageRoles }"
          role="button"
          :aria-label="`${clusterRoles[0].role_label} role`"
          @click="handleSingleRoleTap"
        >
          <view class="role-icon">{{ roleInitial(clusterRoles[0]) }}</view>
          <view class="role-copy">
            <view class="role-name-line">
              <text class="role-name">{{ clusterRoles[0].role_label }}</text>
              <text class="mini-badge host">HOST</text>
            </view>
            <text class="role-sub">Host role · {{ roleModeLabel(clusterRoles[0]) }} registration</text>
          </view>
          <up-icon v-if="canOpenManageRoles" name="arrow-right" size="16" color="#98A2B3" />
        </view>
        <view v-else class="role-chips">
          <view
            v-for="role in clusterRoles"
            :key="role.id"
            class="role-chip"
            :class="{ active: activity && role.id === activity.id, draft: role.status === 'DRAFT' }"
            role="button"
            :aria-label="`Open ${role.role_label}`"
            @click="handleRoleChipTap(role)"
          >
            <view class="role-chip-top">
              <view class="role-dot" :class="`dot-${String(role.status).toLowerCase()}`" />
              <text class="role-chip-title">{{ role.role_label }}</text>
            </view>
            <text class="role-chip-sub">{{ roleChipMeta(role) }}</text>
            <view class="role-chip-badges">
              <text v-if="activity && role.id === activity.id" class="mini-badge host">HOST</text>
              <text v-else-if="role.status === 'DRAFT'" class="mini-badge draft">DRAFT</text>
              <text v-else class="mini-badge published">{{ role.status }}</text>
            </view>
          </view>
        </view>
        <view v-if="roleActionError" class="role-form-error-box">
          <text class="role-form-error">{{ roleActionError }}</text>
          <text v-if="roleActionErrorCode" class="role-form-error-code">{{ roleActionErrorCode }}</text>
        </view>
      </view>

      <view class="section-head">
        <view class="section-title-wrap">
          <text class="section">Sessions</text>
          <text v-if="sessions.length" class="count-pill">{{ sessions.length }}</text>
        </view>
        <up-button v-if="isChildActivity" size="small" type="primary" @click="openHostActivity">Manage sessions &amp; attendance on Host</up-button>
        <button v-else-if="canEditSessions" class="soft-action-btn" @click="edit()">+ Add session</button>
      </view>
      <up-empty v-if="activity && !sessions.length" mode="list" text="No sessions yet" />

      <view v-for="session in sessions" :key="session.id" class="session-card" :class="`session-${sessionPhase(session)}`">
        <view class="session-head">
          <view class="session-date" :class="`date-${sessionPhase(session)}`">
            <text class="date-dow">{{ sessionDateParts(session).dow }}</text>
            <text class="date-day">{{ sessionDateParts(session).day }}</text>
            <text class="date-mon">{{ sessionDateParts(session).mon }}</text>
          </view>
          <view class="session-copy">
            <view class="session-title-row">
              <text class="session-time">{{ formatSessionTimeRange(session) }}</text>
              <view class="phase" :class="`phase-${sessionPhase(session)}`">
                <view v-if="sessionPhase(session) === 'live'" class="live-dot" />
                <text>{{ phaseRelative(session) }}</text>
              </view>
            </view>
            <view class="session-meta-row">
              <view v-if="session.location" class="session-location">
                <up-icon name="map" size="12" color="#667085" />
                <text>{{ session.location }}</text>
              </view>
              <text v-for="tag in sessionRoleTags(session)" :key="tag.key" class="role-tag" :class="{ 'role-tag-all': tag.all }">{{ tag.label }}</text>
            </view>
          </view>
          <button
            v-if="hasSessionActions(session)"
            class="session-actions-btn"
            aria-label="Session actions"
            @click="openSessionActions(session)"
          >
            <up-icon name="more-dot-fill" size="18" color="#667085" />
          </button>
        </view>

        <view v-if="isChildActivity" class="child-session-summary">
          <text class="window-hint">Read-only eligible session · attendance and check-in are managed on the Host.</text>
        </view>

        <view v-else-if="sessionPhase(session) === 'past'" class="past-summary">
          <template v-if="canAttendanceStats">
            <view v-if="stateFor(session).loading" class="inline-loading">Loading attendance summary…</view>
            <view v-else-if="stateFor(session).statsError" class="inline-loading">Could not load attendance summary.</view>
            <template v-else-if="stateFor(session).stats">
              <view class="attendance-line"><text class="attendance-label">Attendance completion</text><text class="attendance-value">{{ stateFor(session).stats!.completion_stats.completed_all }} / {{ stateFor(session).stats!.total_registered }}</text></view>
              <view class="stats-strip">
                <text class="completion-chip chip-complete">{{ stateFor(session).stats!.completion_stats.completed_all }} complete</text>
                <text class="completion-chip chip-partial">{{ stateFor(session).stats!.completion_stats.completed_partial }} partial</text>
                <text class="completion-chip chip-missed">{{ stateFor(session).stats!.completion_stats.completed_none }} missed</text>
              </view>
              <text class="window-summary">{{ stateFor(session).stats!.total_windows }} windows · {{ stateFor(session).stats!.windows.reduce((sum, window) => sum + window.total_scanned, 0) }} total scans</text>
            </template>
            <up-button v-if="stateFor(session).stats" size="mini" :plain="true" @click="go(APP_ROUTES.PRESIDENT_SESSION_STATS, `activityId=${id}&sessionId=${session.id}`)">Detailed stats</up-button>
            <up-button v-else-if="!stateFor(session).loading" size="mini" :plain="true" @click="loadSessionData(session)">{{ stateFor(session).statsError ? 'Retry stats' : 'Load stats' }}</up-button>
          </template>
          <text v-else class="window-hint">Attendance stats aren’t available for your role.</text>
        </view>

        <view v-else-if="sessionPhase(session) === 'live'" class="attendance-panel">
          <template v-if="canReadAttendance">
            <view v-if="stateFor(session).loading" class="inline-loading">Loading session…</view>
            <template v-else>
              <template v-if="liveWindow(session)">
                <view v-if="liveWindowScanned(session) !== null && stateFor(session).stats && stateFor(session).stats!.total_registered > 0" class="live-progress">
                  <view class="att-row">
                    <text class="att-label">{{ showSessionRoleControls ? 'Checked in across roles' : 'Checked in' }}</text>
                    <text class="att-value">{{ liveWindowScanned(session) }} / {{ stateFor(session).stats!.total_registered }} checked in</text>
                  </view>
                  <view class="progress-track"><view class="progress-fill" :style="{ width: `${liveWindowProgress(session)}%` }" /></view>
                </view>
                <view class="window-live">
                  <view class="live-dot" />
                  <text>Window {{ liveWindow(session)!.window_number }} · Closes {{ liveWindow(session)!.closes_at ? new Date(liveWindow(session)!.closes_at!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'manually' }}</text>
                  <view v-if="canManageAttendance" class="window-inline-actions">
                    <up-button size="mini" :plain="true" :disabled="stateFor(session).busy" @click="extendWindow(session, liveWindow(session)!)">+10 min</up-button>
                    <up-button size="mini" type="error" :plain="true" :disabled="stateFor(session).busy" @click="toggleWindow(session, liveWindow(session)!)">End</up-button>
                  </view>
                </view>
                <view class="attendance-actions">
                  <view v-if="canManageAttendance" class="live-cta-primary">
                    <up-button size="small" type="primary" :disabled="stateFor(session).busy" @click="showQr(session)">Open attendance</up-button>
                  </view>
                  <view class="live-cta-secondary">
                    <up-button size="small" :plain="true" @click="toggleDetails(session)">{{ stateFor(session).expanded ? 'Hide windows' : 'Windows' }}</up-button>
                  </view>
                </view>
              </template>
              <template v-else>
                <text class="window-hint">{{ canManageAttendance ? 'Start a 30-minute check-in window.' : 'Attendance windows are read-only for your role.' }}</text>
                <view class="attendance-actions">
                  <view v-if="canManageAttendance" class="live-cta-primary">
                    <up-button size="small" type="primary" :disabled="stateFor(session).busy" @click="startAttendance(session)">Start attendance</up-button>
                  </view>
                  <view class="live-cta-secondary">
                    <up-button size="small" :plain="true" @click="toggleDetails(session)">{{ stateFor(session).expanded ? 'Hide windows' : 'Windows' }}</up-button>
                  </view>
                </view>
              </template>
            </template>
          </template>
          <text v-else class="window-hint">Attendance isn’t available for your role.</text>
        </view>

        <view v-if="!isChildActivity && sessionPhase(session) !== 'past' && stateFor(session).expanded" class="window-list">
          <view v-for="windowItem in stateFor(session).windows" :key="windowItem.id" class="window-row">
            <view><text class="window-name">Window {{ windowItem.window_number }}</text><text class="window-time">{{ windowPhase(windowItem) === 'live' ? 'Active' : windowPhase(windowItem) === 'scheduled' ? 'Scheduled' : 'Closed' }} · {{ new Date(windowItem.opens_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }}</text></view>
            <up-button v-if="canManageAttendance && windowPhase(windowItem) === 'live'" size="mini" :plain="true" @click="showQr(session)">QR</up-button>
            <up-button v-else-if="canManageAttendance && windowPhase(windowItem) === 'stopped'" size="mini" :plain="true" :disabled="stateFor(session).busy" @click="toggleWindow(session, windowItem)">Reactivate</up-button>
          </view>
          <text v-if="!stateFor(session).windows.length" class="window-hint">No attendance windows yet.</text>
        </view>
      </view>

      <up-popup v-model:show="showForm" mode="bottom" round="16">
        <view class="sheet">
          <view class="sheet-head">
            <view><text class="section">{{ editing ? 'Edit session' : 'New session' }}</text><text class="section-hint">Choose one date, then set the start and end times.</text></view>
            <up-icon name="close" color="#909193" size="20" @click="showForm = false" />
          </view>

          <view v-if="activity?.entry_mode === 'WALK_IN'" class="walk-in-note">
            <text class="registration-title">Walk-in check-in</text>
            <text class="registration-note">Attendance is recorded at check-in. Sessions do not need a registration window.</text>
          </view>
          <view v-else class="registration-card" :class="{ 'registration-card-error': registrationScheduleError }">
            <text class="registration-title">Registration window</text>
            <text class="registration-line">Opens {{ formatRegistrationDateTime(activity?.registration_open) }}</text>
            <text class="registration-line">Closes {{ formatRegistrationDateTime(activity?.registration_close) }}</text>
            <text v-if="registrationScheduleError" class="registration-note error-note">{{ registrationScheduleError }}</text>
            <text v-else class="registration-note">Sessions must start after registration closes.</text>
          </view>

          <view class="field-group">
            <text class="field-caption">Session date</text>
            <view class="picker-field" @click="openDatePicker">
              <text class="picker-value" :class="{ placeholder: !sessionDate }">{{ sessionDate ? formatSessionDate(sessionDate) : 'Choose a date' }}</text>
              <up-icon name="calendar" color="#667085" />
            </view>
          </view>

          <view class="time-row">
            <view class="field-group">
              <text class="field-caption">Starts</text>
              <view class="picker-field" @click="openTimePicker('start')">
                <text class="picker-value" :class="{ placeholder: !startTime }">{{ startTime || 'Choose time' }}</text>
                <up-icon name="clock" color="#667085" />
              </view>
            </view>
            <view class="time-separator">to</view>
            <view class="field-group">
              <text class="field-caption">Ends</text>
              <view class="picker-field" @click="openTimePicker('end')">
                <text class="picker-value" :class="{ placeholder: !endTime }">{{ endTime || 'Choose time' }}</text>
                <up-icon name="clock" color="#667085" />
              </view>
            </view>
          </view>

          <view v-if="startTime && endTime && endTime < startTime" class="validation-note">Ends the following day.</view>
          <view v-if="sessionFormError" class="validation-note error-note">{{ sessionFormError }}</view>
          <view v-else-if="!canSaveSession && !registrationScheduleError" class="validation-note">Choose the date, start time, and end time to continue.</view>
          <up-input v-model="location" placeholder="Optional location" border="surround" />
          <view class="form-actions">
            <up-button :plain="true" :disabled="savingSession" @click="showForm = false">Cancel</up-button>
            <up-button type="primary" :disabled="!canSaveSession || savingSession" :loading="savingSession" @click="save">Save session</up-button>
          </view>
        </view>
      </up-popup>
      <up-datetime-picker
        v-model:show="showDatePicker"
        v-model="datePickerValue"
        mode="date"
        title="Choose session date"
        :min-date="registrationCloseTimestamp || undefined"
        @confirm="confirmDatePicker"
      />
      <up-datetime-picker v-model:show="showStartTimePicker" v-model="startTimePickerValue" mode="time" title="Session start time" @confirm="confirmTimePicker('start')" />
      <up-datetime-picker v-model:show="showEndTimePicker" v-model="endTimePickerValue" mode="time" title="Session end time" @confirm="confirmTimePicker('end')" />

      <up-popup v-model:show="showAddRole" mode="bottom" round="16">
        <view class="sheet role-form-sheet">
          <view class="sheet-head">
            <view>
              <text class="section">Add Role</text>
              <text class="section-hint">Create a linked child role under this Host activity.</text>
            </view>
            <up-icon name="close" color="#909193" size="20" @click="showAddRole = false" />
          </view>

          <view class="field-group">
            <text class="field-caption">Role label</text>
            <up-input v-model="addRoleForm.roleLabel" placeholder="e.g. Participant, Audience, Volunteer" border="surround" />
          </view>

          <view v-if="!hasHostRoleLabel" class="field-group">
            <text class="field-caption">Host role label</text>
            <up-input v-model="addRoleForm.hostRoleLabel" placeholder="Participant" border="surround" />
          </view>
          <view v-else class="field-group">
            <text class="field-caption">Host role</text>
            <text class="role-form-hint">{{ activity?.role_label }}</text>
          </view>

          <view class="field-group">
            <text class="field-caption">Title (optional)</text>
            <up-input v-model="addRoleForm.title" :placeholder="activity?.title || 'Defaults to Host title'" border="surround" />
          </view>
          <view class="field-group">
            <text class="field-caption">Description (optional)</text>
            <up-input v-model="addRoleForm.description" placeholder="Optional role description" border="surround" />
          </view>

          <view class="field-group">
            <text class="field-caption">Entry mode</text>
            <view class="mode-toggle">
              <view class="mode-option" :class="{ active: addRoleForm.entryMode === 'REGISTERED' }" @click="setAddRoleEntryMode('REGISTERED')">
                <text class="mode-title">Registration</text>
                <text class="mode-hint">Students register for this role</text>
              </view>
              <view class="mode-option" :class="{ active: addRoleForm.entryMode === 'WALK_IN', disabled: clusterHasWalkIn }" @click="setAddRoleEntryMode('WALK_IN')">
                <text class="mode-title">Walk-in</text>
                <text class="mode-hint">{{ clusterHasWalkIn ? 'Walk-in role already exists' : 'Check in on the Host window' }}</text>
              </view>
            </view>
          </view>

          <view v-if="addRoleForm.entryMode === 'REGISTERED'" class="field-group">
            <text class="field-caption">Registration mode</text>
            <view class="mode-toggle">
              <view class="mode-option" :class="{ active: addRoleForm.registrationMode === 'INDIVIDUAL' }" @click="setAddRoleRegistrationMode('INDIVIDUAL')">
                <text class="mode-title">Individual</text>
                <text class="mode-hint">One student per spot</text>
              </view>
              <view class="mode-option" :class="{ active: addRoleForm.registrationMode === 'TEAM' }" @click="setAddRoleRegistrationMode('TEAM')">
                <text class="mode-title">Team</text>
                <text class="mode-hint">Students register as teams</text>
              </view>
            </view>
          </view>

          <view v-if="addRoleForm.entryMode === 'REGISTERED'" class="field-group">
            <text class="field-caption">Registration window</text>
            <view class="picker-field" @click="openAddRoleDatePicker('open')">
              <view class="picker-copy">
                <text class="picker-label">Registration Opens</text>
                <text class="picker-value" :class="{ placeholder: !addRoleForm.registrationOpen }">{{ formatRegistrationDateTime(addRoleForm.registrationOpen) }}</text>
              </view>
              <up-icon name="calendar" color="#667085" />
            </view>
            <view class="picker-field" @click="openAddRoleDatePicker('close')">
              <view class="picker-copy">
                <text class="picker-label">Registration Closes</text>
                <text class="picker-value" :class="{ placeholder: !addRoleForm.registrationClose }">{{ formatRegistrationDateTime(addRoleForm.registrationClose) }}</text>
              </view>
              <up-icon name="calendar" color="#667085" />
            </view>
            <text class="role-form-hint">Set a valid registration window for this role before students can apply.</text>
          </view>

          <template v-if="addRoleForm.entryMode === 'REGISTERED' && addRoleForm.registrationMode === 'INDIVIDUAL'">
            <view class="field-group">
              <text class="field-caption">Maximum participants (optional)</text>
              <up-input v-model="addRoleForm.maxParticipants" type="number" placeholder="Leave empty for unlimited" border="surround" />
            </view>
          </template>

          <template v-if="addRoleForm.entryMode === 'REGISTERED' && addRoleForm.registrationMode === 'TEAM'">
            <view class="field-row">
              <view class="field-group">
                <text class="field-caption">Minimum team size</text>
                <up-input v-model="addRoleForm.teamSizeMin" type="number" placeholder="e.g. 2" border="surround" />
              </view>
              <view class="field-group">
                <text class="field-caption">Maximum team size</text>
                <up-input v-model="addRoleForm.teamSizeMax" type="number" placeholder="e.g. 4" border="surround" />
              </view>
            </view>
            <view class="field-group">
              <text class="field-caption">Maximum teams (optional)</text>
              <up-input v-model="addRoleForm.maxTeams" type="number" placeholder="e.g. 12" border="surround" />
            </view>
          </template>

          <template v-if="addRoleForm.entryMode === 'REGISTERED'">
            <view class="toggle-line">
              <view>
                <text class="field-caption">Enable waitlist</text>
                <text class="role-form-hint">{{ addRoleForm.registrationMode === 'TEAM' ? 'Allow waitlisted teams when full' : 'Allow a waitlist when this role is full' }}</text>
              </view>
              <up-switch v-model="addRoleForm.hasWaitlist" activeColor="#E63946" />
            </view>
            <view v-if="addRoleForm.registrationMode === 'INDIVIDUAL' && addRoleForm.hasWaitlist" class="field-group">
              <text class="field-caption">Waitlist size (optional)</text>
              <up-input v-model="addRoleForm.waitlistMax" type="number" placeholder="Optional" border="surround" />
            </view>
            <view v-if="addRoleForm.registrationMode === 'TEAM' && addRoleForm.hasWaitlist" class="field-group">
              <text class="field-caption">Max waitlisted teams (optional)</text>
              <up-input v-model="addRoleForm.maxWaitlistedTeams" type="number" placeholder="Optional" border="surround" />
            </view>
          </template>

          <view v-if="addRoleForm.entryMode === 'REGISTERED' && addRoleForm.registrationMode === 'INDIVIDUAL'" class="toggle-line">
            <view>
              <text class="field-caption">Requires approval</text>
              <text class="role-form-hint">Organizers review applications before confirming</text>
            </view>
            <up-switch v-model="addRoleForm.requiresApproval" activeColor="#E63946" />
          </view>
          <view v-if="addRoleForm.requiresApproval && addRoleForm.entryMode === 'REGISTERED' && addRoleForm.registrationMode === 'INDIVIDUAL'" class="role-approval-note">
            <text class="role-form-hint">Approval requires at least one application question. Students will answer it before you review their application.</text>
            <view class="field-group">
              <text class="field-caption">Application question</text>
              <up-input v-model="addRoleForm.approvalQuestionLabel" placeholder="e.g. Why do you want to join this role?" border="surround" />
            </view>
          </view>
          <view v-if="addRoleForm.entryMode === 'REGISTERED' && addRoleForm.registrationMode === 'TEAM'" class="field-group">
            <text class="role-form-hint">Team roles use team capacity settings; approval and questionnaires are not available.</text>
          </view>
          <view v-if="addRoleForm.entryMode === 'WALK_IN'" class="registration-card">
            <text class="registration-title">Walk-in check-in</text>
            <text class="registration-note">Students check in on the Host attendance window. No registration window or capacity is needed.</text>
          </view>

          <view class="field-group">
            <text class="field-caption">Eligible Host sessions</text>
            <text class="role-form-hint">All Host sessions are selected by default.</text>
            <view class="role-check-list">
              <view
                v-for="session in sessions"
                :key="session.id"
                class="role-check-row add-role-session-checkbox"
                role="checkbox"
                :aria-checked="addRoleForm.eligibleSessionIds.includes(session.id) ? 'true' : 'false'"
                :class="{ checked: addRoleForm.eligibleSessionIds.includes(session.id) }"
                @click="toggleAddRoleSession(session.id)"
              >
                <view class="role-check-box">{{ addRoleForm.eligibleSessionIds.includes(session.id) ? '✓' : '' }}</view>
                <view class="role-check-copy">
                  <text class="role-check-label">Session {{ session.session_number }}</text>
                  <text class="role-check-meta">{{ formatSession(session) }}</text>
                </view>
              </view>
            </view>
            <text v-if="!sessions.length" class="role-form-hint">No Host sessions yet. The role will use all eligible sessions once added.</text>
          </view>

          <view v-if="roleFormError" class="role-form-error-box">
            <text class="role-form-error">{{ roleFormError }}</text>
            <text v-if="roleFormErrorCode" class="role-form-error-code">{{ roleFormErrorCode }}</text>
          </view>

          <view class="form-actions">
            <up-button :plain="true" :disabled="savingRole" @click="showAddRole = false">Cancel</up-button>
            <up-button type="primary" :disabled="savingRole" :loading="savingRole" @click="submitCreateRole">Create Role</up-button>
          </view>
        </view>
      </up-popup>

      <up-datetime-picker
        v-model:show="showAddRoleOpenPicker"
        v-model="addRoleOpenPickerValue"
        mode="datetime"
        title="Registration opens"
        :min-date="addRoleMinDate"
        @confirm="confirmAddRoleDatePicker('open')"
      />
      <up-datetime-picker
        v-model:show="showAddRoleClosePicker"
        v-model="addRoleClosePickerValue"
        mode="datetime"
        title="Registration closes"
        :min-date="addRoleMinDate"
        @confirm="confirmAddRoleDatePicker('close')"
      />

      <up-popup v-model:show="showPublishSheet" mode="bottom" round="16">
        <view class="sheet publish-sheet">
          <view class="sheet-head">
            <view>
              <text class="section">Publish activity</text>
              <text class="section-hint">This Host has {{ draftChildRoles.length }} draft {{ draftChildRoles.length === 1 ? 'role' : 'roles' }}. Choose what to publish now.</text>
            </view>
            <up-icon name="close" color="#909193" size="20" @click="showPublishSheet = false" />
          </view>
          <view class="publish-sheet-actions">
            <up-button type="primary" :disabled="publishing" :loading="publishing" @click="performPublish(true)">Publish Host + all draft roles</up-button>
            <up-button :plain="true" :disabled="publishing" @click="performPublish(false)">Publish Host only</up-button>
            <up-button :plain="true" :disabled="publishing" @click="showPublishSheet = false">Cancel</up-button>
          </view>
        </view>
      </up-popup>

      <up-popup v-model:show="showLinkRole" mode="bottom" round="16">
        <view class="sheet role-form-sheet">
          <view class="sheet-head">
            <view>
              <text class="section">Link Existing Activity</text>
              <text class="section-hint">Choose a standalone DRAFT or PUBLISHED activity from this organization.</text>
            </view>
            <up-icon name="close" color="#909193" size="20" @click="showLinkRole = false" />
          </view>

          <view v-if="linkRoleLoading" class="role-form-hint">Loading activities…</view>
          <view v-else-if="linkCandidatesError" class="role-form-error-box">
            <text class="role-form-error">{{ linkCandidatesError }}</text>
          </view>
          <view v-else-if="!linkCandidates.length" class="role-form-hint">No standalone draft or published activities found in this organization.</view>
          <view v-else class="link-candidate-list">
            <button
              v-for="candidate in linkCandidates"
              :key="candidate.id"
              class="link-candidate"
              :class="{ selected: selectedLinkChildId === candidate.id }"
              :aria-pressed="selectedLinkChildId === candidate.id"
              @click="selectLinkCandidate(candidate)"
            >
              <view class="link-candidate-copy">
                <text class="link-candidate-title">{{ candidate.title }}</text>
                <text class="link-candidate-meta">{{ candidate.status }} · {{ roleModeLabel(candidate) }} · {{ candidate.current_participants }} joined</text>
              </view>
            </button>
          </view>

          <view class="field-group">
            <text class="field-caption">Role label</text>
            <up-input v-model="linkRoleForm.roleLabel" placeholder="e.g. Audience, Volunteer" border="surround" />
          </view>
          <view v-if="!hasHostRoleLabel" class="field-group">
            <text class="field-caption">Host role label</text>
            <up-input v-model="linkRoleForm.hostRoleLabel" placeholder="Participant" border="surround" />
          </view>

          <view class="field-group">
            <text class="field-caption">Eligible Host sessions</text>
            <text class="role-form-hint">All Host sessions are selected by default.</text>
            <view class="role-check-list">
              <view
                v-for="session in sessions"
                :key="`link-${session.id}`"
                class="role-check-row link-role-session-checkbox"
                role="checkbox"
                :aria-checked="linkRoleForm.eligibleSessionIds.includes(session.id) ? 'true' : 'false'"
                :class="{ checked: linkRoleForm.eligibleSessionIds.includes(session.id) }"
                @click="toggleLinkRoleSession(session.id)"
              >
                <view class="role-check-box">{{ linkRoleForm.eligibleSessionIds.includes(session.id) ? '✓' : '' }}</view>
                <view class="role-check-copy">
                  <text class="role-check-label">Session {{ session.session_number }}</text>
                  <text class="role-check-meta">{{ formatSession(session) }}</text>
                </view>
              </view>
            </view>
          </view>

          <view v-if="linkFormError" class="role-form-error-box">
            <text class="role-form-error">{{ linkFormError }}</text>
            <text v-if="linkFormErrorCode" class="role-form-error-code">{{ linkFormErrorCode }}</text>
          </view>

          <view class="form-actions">
            <up-button :plain="true" :disabled="savingLinkRole" @click="showLinkRole = false">Cancel</up-button>
            <up-button type="primary" :disabled="savingLinkRole || !selectedLinkChildId" :loading="savingLinkRole" @click="submitLinkRole">Link Activity</up-button>
          </view>
        </view>
      </up-popup>
      <up-popup v-model:show="showMoreActions" mode="bottom" round="16">
        <view class="sheet action-sheet">
          <view class="sheet-head">
            <view>
              <text class="section">More actions</text>
              <text class="section-hint">Tools for {{ activity?.title || 'this activity' }}</text>
            </view>
            <up-icon name="close" color="#909193" size="20" @click="showMoreActions = false" />
          </view>
          <view class="sheet-action-list">
            <button v-if="activity?.status === 'PUBLISHED'" class="sheet-action-row" @click="shareFromMoreActions">
              <view class="sheet-action-copy">
                <text class="sheet-action-title">Share activity</text>
                <text class="sheet-action-hint">Copy the public activity link</text>
              </view>
              <up-icon name="share" size="18" color="#667085" />
            </button>
            <button v-if="canViewSpecialChecks" class="sheet-action-row" :disabled="!id" @click="specialChecksFromMoreActions">
              <view class="sheet-action-copy">
                <text class="sheet-action-title">Special Checks</text>
                <text class="sheet-action-hint">Organizer-only flag and check windows for this activity</text>
              </view>
              <up-icon name="arrow-right" size="16" color="#98A2B3" />
            </button>
            <button v-if="canViewBlocks" class="sheet-action-row" :disabled="!activity || activity.status === 'DRAFT'" @click="blockStudentsFromMoreActions">
              <view class="sheet-action-copy">
                <text class="sheet-action-title">Block students</text>
                <text class="sheet-action-hint">{{ activity?.status === 'DRAFT' ? 'Available after publishing' : 'Restrict selected students from registering' }}</text>
              </view>
              <up-icon name="lock" size="16" color="#98A2B3" />
            </button>
          </view>
        </view>
      </up-popup>

      <up-popup v-model:show="showManageRoles" mode="bottom" round="16">
        <view class="sheet role-form-sheet manage-roles-sheet">
          <view class="sheet-head">
            <view>
              <text class="section">Roles</text>
              <text class="section-hint">Each role registers independently · Sessions and attendance stay on the Host</text>
            </view>
            <up-icon name="close" color="#909193" size="20" @click="showManageRoles = false" />
          </view>
          <view v-if="canCreateRoles || canLinkRoles" class="manage-role-actions">
            <up-button v-if="canCreateRoles" size="small" type="primary" @click="openAddRoleFromManage">+ Add role</up-button>
            <up-button v-if="canLinkRoles" size="small" :plain="true" @click="openLinkRoleFromManage">Link Existing Activity</up-button>
          </view>
          <view class="roles-list">
            <view v-for="role in clusterRoles" :key="`manage-${role.id}`" class="role-row">
              <view class="role-row-copy">
                <view class="role-row-head">
                  <text class="role-row-label">{{ role.role_label }}</text>
                  <text v-if="activity && role.id === activity.id" class="role-host-badge">Host</text>
                  <text v-else class="role-child-badge">Linked role</text>
                  <text class="role-status-badge" :class="`role-status-${String(role.status).toLowerCase()}`">{{ role.status }}</text>
                </view>
                <text class="role-row-meta">
                  {{ roleModeLabel(role) }} · {{ roleSeatsLabel(role) }}<text v-if="activity && role.id !== activity.id"> · {{ roleEligibleSessionsLabel(role, activity.sessions.length) }}</text>
                </text>
              </view>
              <view class="role-row-actions">
                <up-button v-if="activity && role.id !== activity.id" size="mini" :plain="true" @click="go(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL, `activityId=${role.id}`)">Open</up-button>
                <up-button v-if="canPublishChildRole(role)" size="mini" type="primary" :disabled="publishing" @click="publishChildRole(role)">Publish</up-button>
                <up-button v-if="canManageRoles && hostRolesEditable && activity && role.id !== activity.id && role.status === 'DRAFT'" size="mini" type="error" :plain="true" @click="confirmUnlinkRole(role)">Unlink</up-button>
              </view>
            </view>
          </view>
          <view v-if="roleActionError" class="role-form-error-box">
            <text class="role-form-error">{{ roleActionError }}</text>
            <text v-if="roleActionErrorCode" class="role-form-error-code">{{ roleActionErrorCode }}</text>
          </view>
        </view>
      </up-popup>

      <up-popup v-model:show="showSessionActions" mode="bottom" round="16">
        <view v-if="sessionAction" class="sheet session-actions-sheet">
          <view class="sheet-head">
            <view>
              <text class="section">Session {{ sessionAction.session_number }}</text>
              <text class="section-hint">{{ formatSession(sessionAction) }}<text v-if="sessionAction.location"> · {{ sessionAction.location }}</text></text>
            </view>
            <up-icon name="close" color="#909193" size="20" @click="closeSessionActions" />
          </view>
          <view class="session-sheet-actions">
            <up-button v-if="canEditSessions && sessionPhase(sessionAction) === 'upcoming'" :plain="true" @click="editSessionFromAction(sessionAction)">Edit session</up-button>
            <PresidentVolunteerManager v-if="!isChildActivity && canManageVolunteers" :session-id="sessionAction.id" :org-id="org?.orgId" trigger="button" />
            <up-button v-if="!isChildActivity && canReadAttendance && sessionPhase(sessionAction) !== 'live'" :plain="true" @click="showWindowsFromAction(sessionAction)">Attendance windows</up-button>
            <up-button v-if="canEditSessions && sessionPhase(sessionAction) !== 'past'" type="error" :plain="true" @click="deleteSessionFromAction(sessionAction)">Delete session</up-button>
          </view>
          <view v-if="showSessionRoleControls && sessionPhase(sessionAction) !== 'past'" class="session-role-panel">
            <text class="session-role-title">Session roles</text>
            <view class="role-check-list">
              <view
                class="role-check-row"
                role="checkbox"
                :aria-checked="roleStateFor(sessionAction).appliesToAll ? 'true' : 'false'"
                :class="{ checked: roleStateFor(sessionAction).appliesToAll, disabled: !canEditSessions || roleStateFor(sessionAction).saving }"
                @click="toggleSessionAllRoles(sessionAction)"
              >
                <view class="role-check-box">{{ roleStateFor(sessionAction).appliesToAll ? '✓' : '' }}</view>
                <text class="role-check-label">All roles</text>
              </view>
              <view
                v-for="role in clusterRoles"
                :key="`action-${sessionAction.id}-${role.id}`"
                class="role-check-row"
                role="checkbox"
                :aria-checked="sessionRoleChecked(sessionAction, role.id) ? 'true' : 'false'"
                :class="{ checked: sessionRoleChecked(sessionAction, role.id), disabled: !canEditSessions || roleStateFor(sessionAction).saving || roleStateFor(sessionAction).appliesToAll }"
                @click="toggleSessionRole(sessionAction, role.id)"
              >
                <view class="role-check-box">{{ sessionRoleChecked(sessionAction, role.id) ? '✓' : '' }}</view>
                <text class="role-check-label">{{ role.role_label }}</text>
              </view>
            </view>
            <text v-if="roleStateFor(sessionAction).error" class="role-form-error">{{ roleStateFor(sessionAction).error }}</text>
          </view>
        </view>
      </up-popup>
    </template>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.page{min-height:100vh;background:$background;padding:calc(32rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 32rpx calc(56rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));display:flex;flex-direction:column;gap:20rpx;box-sizing:border-box}.head,.section-head,.session-head,.session-title-row,.attendance-line,.attendance-actions,.window-row,.window-live{display:flex;align-items:center;gap:14rpx}.head,.section-head,.session-head,.attendance-line,.window-row{justify-content:space-between}.heading-copy,.session-copy{display:flex;flex-direction:column;gap:6rpx;min-width:0}.title{font-size:36rpx;font-weight:800}.tag{font-size:20rpx;color:$primary}.walk-in-badge{font-size:19rpx;padding:6rpx 12rpx;border-radius:20rpx;background:#e8f1ff;color:#1558a8;font-weight:700}.walk-in-note{background:#f3f8ff;border-radius:$radius-md;padding:20rpx;display:flex;flex-direction:column;gap:8rpx}.links{display:flex;gap:12rpx}.section{font-weight:750;font-size:30rpx}.section-hint,.muted,.window-hint,.inline-loading{display:block;color:$text-secondary;font-size:22rpx;margin-top:4rpx}.session-card,.sheet{background:#fff;border-radius:$radius-md;padding:24rpx;display:flex;flex-direction:column;gap:16rpx;box-shadow:$shadow-ambient}.session-title{font-weight:750;font-size:28rpx}.phase{font-size:19rpx;padding:6rpx 12rpx;border-radius:20rpx;background:#f1f5f9;color:#64748b}.phase-live{background:#e7f7ee;color:#16834a}.phase-past{background:#f2f2f2;color:#737373}.edit-actions{display:flex;gap:8rpx;flex-shrink:0}.attendance-panel,.past-summary{border-top:1rpx solid #edf0f3;padding-top:16rpx;display:flex;flex-direction:column;gap:12rpx}.attendance-label{font-size:23rpx;color:$text-secondary}.attendance-value{font-size:24rpx;font-weight:700}.window-live{justify-content:flex-start;color:#18834d;font-size:22rpx}.live-dot{width:12rpx;height:12rpx;background:#20a45d;border-radius:50%}.attendance-actions{flex-wrap:wrap}.attendance-actions :deep(.u-button){margin:0}.window-list{border-top:1rpx solid #edf0f3;padding-top:8rpx;display:flex;flex-direction:column;gap:10rpx}.window-row{padding:8rpx 0}.window-name,.window-time{display:block}.window-name{font-size:23rpx;font-weight:650}.window-time{font-size:20rpx;color:$text-secondary;margin-top:4rpx}.stats-strip{display:flex;justify-content:space-between;gap:8rpx;color:$text-secondary;font-size:20rpx}.window-summary{font-size:20rpx;color:$text-secondary}.sheet{border-radius:24rpx 24rpx 0 0}.picker-field{display:flex;align-items:center;gap:14rpx;border:2rpx solid #e5e7eb;border-radius:16rpx;padding:18rpx 20rpx}.picker-label{font-size:24rpx;font-weight:700}.picker-value{flex:1;color:$text-secondary;font-size:24rpx}

.links {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12rpx;
}
.links :deep(.u-button) {
  width: 100%;
  min-width: 0;
  margin: 0;
}
.link-button-content { display: flex; align-items: center; justify-content: center; gap: 8rpx; }

.skeleton-head,
.skeleton-section-head,
.skeleton-session-head,
.skeleton-session-title-row,
.skeleton-attendance-row,
.skeleton-attendance-actions,
.skeleton-links,
.skeleton-edit-actions {
  display: flex;
  align-items: center;
  gap: 14rpx;
}

.skeleton-head,
.skeleton-section-head,
.skeleton-session-head,
.skeleton-attendance-row {
  justify-content: space-between;
}

.skeleton-copy,
.skeleton-section-copy,
.skeleton-session-copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.skeleton-session-copy { flex: 1; min-width: 0; }
.skeleton-session-title-row { gap: 10rpx; }
.skeleton-section-copy { gap: 6rpx; }
.skeleton-block { flex-shrink: 0; border-radius: 999rpx; background: linear-gradient(90deg, #e8ebef 20%, #f5f6f8 50%, #e8ebef 80%); background-size: 200% 100%; animation: activity-detail-shimmer 1.35s ease-in-out infinite; }
.skeleton-title { width: 300rpx; height: 38rpx; }
.skeleton-tag { width: 96rpx; height: 20rpx; }
.skeleton-top-action { width: 116rpx; height: 58rpx; border-radius: 12rpx; }
.skeleton-link { width: 220rpx; height: 66rpx; border-radius: 12rpx; }
.skeleton-section-title { width: 154rpx; height: 30rpx; }
.skeleton-section-hint { width: 340rpx; height: 18rpx; }
.skeleton-add-action { width: 112rpx; height: 56rpx; border-radius: 12rpx; }
.skeleton-session-card { display: flex; flex-direction: column; gap: 16rpx; padding: 24rpx; border-radius: $radius-md; background: #fff; box-shadow: $shadow-ambient; }
.skeleton-session-head { align-items: flex-start; }
.skeleton-session-title { width: 144rpx; height: 26rpx; }
.skeleton-phase { width: 98rpx; height: 24rpx; }
.skeleton-session-meta { width: 230rpx; height: 19rpx; }
.skeleton-session-location { width: 168rpx; height: 19rpx; }
.skeleton-small-action { width: 70rpx; height: 42rpx; }
.skeleton-divider { height: 1rpx; background: #edf0f3; }
.skeleton-attendance-row { gap: 12rpx; }
.skeleton-attendance-label { width: 132rpx; height: 20rpx; }
.skeleton-attendance-value { width: 190rpx; height: 23rpx; }
.skeleton-window-hint { width: 310rpx; height: 18rpx; }
.skeleton-attendance-actions { gap: 10rpx; }
.skeleton-action { width: 180rpx; height: 60rpx; border-radius: 12rpx; }
.skeleton-action-secondary { width: 120rpx; }

@keyframes activity-detail-shimmer {
  from { background-position: 100% 0; }
  to { background-position: -100% 0; }
}

.stats-strip {
  justify-content: flex-start;
  flex-wrap: wrap;
  gap: 10rpx;
}

.completion-chip {
  display: inline-flex;
  align-items: center;
  border-radius: 999rpx;
  padding: 6rpx 14rpx;
  font-size: 20rpx;
  font-weight: 650;
}

.chip-complete { background: rgba($success, 0.12); color: #16834a; }
.chip-partial { background: rgba($warning, 0.14); color: #a45309; }
.chip-missed { background: rgba($error, 0.1); color: #b42318; }

.sheet {
  max-height: 88vh;
  overflow-y: auto;
  padding-bottom: calc(24rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
}

.sheet-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20rpx;
}

.sheet-head > view {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.registration-card {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  padding: 18rpx 20rpx;
  border-radius: 16rpx;
  background: #f4f7fb;
}

.registration-card-error {
  background: #fff4f2;
}

.registration-title,
.field-caption {
  color: #344054;
  font-size: 22rpx;
  font-weight: 700;
}

.registration-line,
.registration-note,
.validation-note {
  color: $text-secondary;
  font-size: 21rpx;
  line-height: 1.45;
}

.field-group {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8rpx;
  min-width: 0;
}

.picker-field {
  min-height: 78rpx;
  box-sizing: border-box;
}

.picker-value {
  color: #344054;
  font-weight: 600;
}

.picker-value.placeholder {
  color: #98a2b3;
  font-weight: 400;
}

.time-row {
  display: flex;
  align-items: flex-end;
  gap: 12rpx;
}

.time-separator {
  padding-bottom: 26rpx;
  color: $text-secondary;
  font-size: 22rpx;
}

.error-note {
  color: #b42318;
}

.form-actions {
  display: flex;
  gap: 12rpx;
}

.form-actions :deep(.u-button) {
  flex: 1;
  margin: 0;
}

.child-role-badge,
.team-capacity-badge {
  font-size: 19rpx;
  padding: 6rpx 12rpx;
  border-radius: 20rpx;
  background: #fff1e9;
  color: #a34418;
  font-weight: 700;
  max-width: 100%;
  overflow-wrap: anywhere;
}

.team-capacity-badge {
  background: rgba($primary, 0.1);
  color: $primary-dark;
}

.child-host-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 20rpx;
  border-radius: $radius-md;
  border: 1px solid rgba($info, 0.25);
  background: linear-gradient(144deg, rgba($info, 0.08) 0%, #fff 100%);
  box-shadow: $shadow-ambient;
}

.child-host-copy {
  flex: 1;
  min-width: 220rpx;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.child-host-title {
  font-size: 26rpx;
  font-weight: 750;
  color: $text-primary;
}

.child-host-text {
  font-size: 22rpx;
  line-height: 1.5;
  color: $text-secondary;
}

.roles-section {
  background: #fff;
  border-radius: $radius-md;
  padding: 24rpx;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  box-shadow: $shadow-ambient;
}

.roles-section-head {
  align-items: flex-start;
  flex-wrap: wrap;
}

.roles-head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
}

.roles-list {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.role-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 16rpx;
  border: 1rpx solid #edf0f3;
  border-radius: 16rpx;
  background: #fafbfc;
}

.role-row-copy {
  flex: 1;
  min-width: 220rpx;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.role-row-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx;
}

.role-row-label {
  font-size: 26rpx;
  font-weight: 750;
  color: $text-primary;
  overflow-wrap: anywhere;
}

.role-host-badge,
.role-child-badge,
.role-status-badge {
  font-size: 19rpx;
  font-weight: 700;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  line-height: 1.4;
}

.role-host-badge {
  background: rgba($primary, 0.1);
  color: $primary;
}

.role-child-badge {
  background: #eef4ff;
  color: #1d4ed8;
}

.role-status-badge {
  background: #f1f5f9;
  color: #475569;
}

.role-status-draft {
  background: #fff7ed;
  color: #a45309;
}

.role-status-published,
.role-status-active {
  background: #ecfdf3;
  color: #166534;
}

.role-row-meta {
  font-size: 21rpx;
  color: $text-secondary;
  line-height: 1.4;
}

.role-row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  flex-shrink: 0;
}

.role-row-actions :deep(.u-button),
.roles-head-actions :deep(.u-button) {
  min-height: 64rpx;
  margin: 0;
}

.section-head {
  flex-wrap: wrap;
}

.section-head :deep(.u-button) {
  max-width: 100%;
}

.session-role-panel {
  border-top: 1rpx solid #edf0f3;
  padding-top: 14rpx;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.session-role-title {
  font-size: 22rpx;
  font-weight: 700;
  color: $text-primary;
}

.role-check-list {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.role-check-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 12rpx 14rpx;
  border: 1rpx solid #e5e7eb;
  border-radius: 14rpx;
  background: #fff;
  min-height: 72rpx;
  box-sizing: border-box;
}

.role-check-row.checked {
  border-color: rgba($primary, 0.45);
  background: rgba($primary, 0.05);
}

.role-check-row.disabled {
  opacity: 0.55;
}

.role-check-box {
  width: 34rpx;
  height: 34rpx;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8rpx;
  border: 2rpx solid #cbd5e1;
  background: #fff;
  color: #fff;
  font-size: 20rpx;
  font-weight: 800;
}

.role-check-row.checked .role-check-box {
  border-color: $primary;
  background: $primary;
}

.role-check-copy {
  display: flex;
  flex-direction: column;
  gap: 2rpx;
  min-width: 0;
}

.role-check-label {
  font-size: 23rpx;
  font-weight: 650;
  color: $text-primary;
}

.role-check-meta {
  font-size: 20rpx;
  color: $text-secondary;
}

.role-form-sheet {
  max-height: 90vh;
  overflow-y: auto;
  padding-bottom: calc(24rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.role-form-hint {
  font-size: 21rpx;
  line-height: 1.45;
  color: $text-secondary;
}

.field-row {
  display: flex;
  gap: 12rpx;
}

.field-row .field-group {
  flex: 1;
  min-width: 0;
}

.toggle-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 16rpx 18rpx;
  border-radius: 16rpx;
  background: #f4f7fb;
}

.toggle-line > view:first-child {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.role-form-error-box {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 14rpx 18rpx;
  border-radius: 14rpx;
  background: #fff4f2;
  border: 1rpx solid rgba($error, 0.25);
}

.role-form-error-code {
  font-size: 18rpx;
  font-weight: 600;
  letter-spacing: 0;
  color: #8a4b45;
  overflow-wrap: anywhere;
}

.role-form-error {
  display: block;
  font-size: 21rpx;
  line-height: 1.45;
  color: #b42318;
}

.mode-toggle {
  display: flex;
  gap: 12rpx;
}

.mode-option {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  padding: 18rpx 20rpx;
  border: 2rpx solid #e5e7eb;
  border-radius: 16rpx;
  background: #fff;
}

.mode-option.active {
  border-color: $primary;
  background: rgba($primary, 0.06);
}

.mode-option.disabled {
  opacity: 0.5;
}

.mode-title {
  font-size: 24rpx;
  font-weight: 700;
  color: #344054;
}

.mode-hint {
  font-size: 20rpx;
  color: $text-secondary;
}

.link-candidate-list {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.link-candidate {
  width: 100%;
  margin: 0;
  padding: 16rpx 18rpx;
  text-align: left;
  line-height: 1.45;
  border: 2rpx solid #e5e7eb;
  border-radius: 16rpx;
  background: #fff;
}

.link-candidate::after {
  border: 0;
}

.link-candidate.selected {
  border-color: $primary;
  background: rgba($primary, 0.06);
}

.link-candidate-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.link-candidate-title {
  font-size: 24rpx;
  font-weight: 700;
  color: $text-primary;
  overflow-wrap: anywhere;
}

.link-candidate-meta {
  font-size: 20rpx;
  color: $text-secondary;
}

.picker-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.child-session-summary {
  border-top: 1rpx solid #edf0f3;
  padding-top: 12rpx;
}

.role-approval-note {
  padding: 14rpx 18rpx;
  border-radius: 14rpx;
  background: #fff8e8;
  border: 1rpx solid #f2d49b;
}

.publish-sheet-actions {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.publish-sheet-actions :deep(.u-button) {
  width: 100%;
  margin: 0;
}

/* Activity overview redesign */
.actions-row {
  display: flex;
  align-items: stretch;
  gap: 12rpx;
}
.action-btn {
  height: 78rpx;
  margin: 0;
  padding: 0 16rpx;
  border-radius: 22rpx;
  border: 1rpx solid #e4e7ec;
  background: #fff;
  color: #344054;
  font-family: inherit;
  font-size: 24rpx;
  font-weight: 750;
  line-height: 1.2;
  display: flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  box-shadow: 0 2rpx 8rpx rgba(16, 24, 40, 0.04);
}
.action-btn::after,
.more-actions-btn::after,
.session-actions-btn::after,
.soft-action-btn::after,
.text-link-btn::after,
.sheet-action-row::after {
  border: 0;
}
.action-primary {
  flex: 1.12;
  min-width: 0;
  border: none;
  background: linear-gradient(135deg, #e63946 0%, #ff8c42 100%);
  color: #fff;
  box-shadow: 0 8rpx 20rpx rgba(230, 57, 70, 0.24);
}
.action-secondary {
  flex: 1;
  min-width: 0;
  background: #fff;
  color: #344054;
  border-color: #e4e7ec;
}
.action-btn[disabled] {
  opacity: 0.5;
}
.more-actions-btn {
  flex: 0 0 78rpx;
  width: 78rpx;
  height: 78rpx;
  margin: 0;
  padding: 0;
  border-radius: 22rpx;
  border: 1rpx solid #e4e7ec;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  box-shadow: 0 2rpx 8rpx rgba(16, 24, 40, 0.04);
}
.more-dot {
  width: 7rpx;
  height: 7rpx;
  border-radius: 50%;
  background: #344054;
}

.head {
  align-items: flex-start;
  gap: 16rpx;
}
.heading-copy {
  flex: 1;
  gap: 8rpx;
}
.title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10rpx;
}
.title {
  font-size: 38rpx;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.22;
  overflow-wrap: anywhere;
}
.tag {
  display: inline-flex;
  align-items: center;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  background: #f2f4f7;
  color: #475467;
  font-size: 18rpx;
  font-weight: 800;
  letter-spacing: 0.05em;
  line-height: 1.5;
  text-transform: uppercase;
}
.tag.status-published,
.tag.status-active {
  background: #e7f7ee;
  color: #127a43;
}
.tag.status-draft {
  background: #fff4e5;
  color: #b54708;
}
.tag.status-cancelled {
  background: #fef3f2;
  color: #b42318;
}
.tag.status-completed,
.tag.status-archived {
  background: #f2f4f7;
  color: #475467;
}
.child-role-badge,
.walk-in-badge {
  font-size: 18rpx;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  font-weight: 750;
  line-height: 1.4;
}
.child-role-badge {
  background: #eef4ff;
  color: #1d4ed8;
}
.walk-in-badge {
  background: #e8f1ff;
  color: #1558a8;
}
.meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
  margin-top: 10rpx;
}
.meta-chip {
  display: inline-flex;
  align-items: center;
  padding: 4rpx 10rpx;
  border-radius: 10rpx;
  border: 1rpx solid #eaecf0;
  background: #fff;
  color: #475467;
  font-size: 20rpx;
  font-weight: 700;
  line-height: 1.45;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.meta-chip-accent {
  background: #fff4f1;
  border-color: #ffe1d9;
  color: #b42318;
}

.section-head {
  align-items: center;
  gap: 16rpx;
  padding: 0 2rpx;
}
.section-title-wrap {
  display: flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
}
.section {
  font-size: 30rpx;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: #1a1a1a;
}
.count-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 32rpx;
  height: 30rpx;
  padding: 0 10rpx;
  border-radius: 999rpx;
  background: #eaecf0;
  color: #475467;
  font-size: 19rpx;
  font-weight: 800;
  line-height: 1;
}
.text-link-btn {
  border: none;
  background: transparent;
  padding: 8rpx 4rpx;
  margin: 0;
  color: $primary;
  font-family: inherit;
  font-size: 22rpx;
  font-weight: 750;
  line-height: 1.3;
  display: inline-flex;
  align-items: center;
  min-height: 52rpx;
}
.soft-action-btn {
  height: 60rpx;
  margin: 0;
  padding: 0 20rpx;
  border-radius: 20rpx;
  border: 1rpx solid #e4e7ec;
  background: #fff;
  color: #344054;
  font-family: inherit;
  font-size: 21rpx;
  font-weight: 750;
  line-height: 1.2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  white-space: nowrap;
  box-shadow: 0 2rpx 8rpx rgba(16, 24, 40, 0.03);
}

.roles-section {
  background: transparent;
  border-radius: 0;
  padding: 0;
  gap: 12rpx;
  box-shadow: none;
}
.roles-section-head {
  align-items: center;
  flex-wrap: nowrap;
}
.role-single {
  display: flex;
  align-items: center;
  gap: 14rpx;
  padding: 16rpx 18rpx;
  border: 1rpx solid #eaecf0;
  border-radius: 20rpx;
  background: #fff;
  box-shadow: 0 4rpx 14rpx rgba(16, 24, 40, 0.04);
}
.role-icon {
  width: 64rpx;
  height: 64rpx;
  border-radius: 20rpx;
  background: #fff1ed;
  color: #c1121f;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 24rpx;
  font-weight: 800;
}
.role-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}
.role-name-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8rpx;
}
.role-name {
  font-size: 25rpx;
  font-weight: 750;
  color: #1a1a1a;
  overflow-wrap: anywhere;
}
.role-sub {
  font-size: 20rpx;
  font-weight: 600;
  color: #667085;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.mini-badge {
  display: inline-flex;
  align-items: center;
  padding: 2rpx 10rpx;
  border-radius: 999rpx;
  font-size: 17rpx;
  font-weight: 800;
  line-height: 1.45;
  letter-spacing: 0.02em;
}
.mini-badge.host {
  background: #fff1ed;
  color: #c1121f;
}
.mini-badge.draft {
  background: #fff4e5;
  color: #b54708;
}
.mini-badge.published {
  background: #e7f7ee;
  color: #127a43;
}
.role-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}
.role-chip {
  flex: 1 1 190rpx;
  min-width: 0;
  min-height: 128rpx;
  padding: 16rpx 16rpx 14rpx;
  border: 2rpx solid #eaecf0;
  border-radius: 22rpx;
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  box-sizing: border-box;
  box-shadow: 0 4rpx 14rpx rgba(16, 24, 40, 0.035);
}
.role-chip.active {
  border-color: rgba($primary, 0.6);
  background: #fff8f6;
  box-shadow: 0 6rpx 16rpx rgba(230, 57, 70, 0.11);
}
.role-chip.draft {
  background: #fffdf8;
}
.role-chip-top {
  display: flex;
  align-items: center;
  gap: 8rpx;
  min-width: 0;
}
.role-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  background: #12b76a;
  flex-shrink: 0;
}
.role-dot.dot-draft {
  background: #f79009;
}
.role-dot.dot-cancelled,
.role-dot.dot-completed,
.role-dot.dot-archived {
  background: #98a2b3;
}
.role-chip-title {
  font-size: 23rpx;
  font-weight: 750;
  color: #1a1a1a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}
.role-chip-sub {
  font-size: 19rpx;
  font-weight: 600;
  color: #667085;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.role-chip-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6rpx;
  margin-top: 2rpx;
}

.session-card {
  padding: 20rpx 20rpx 18rpx;
  border: 1rpx solid #eaecf0;
  border-radius: 24rpx;
  background: #fff;
  display: flex;
  flex-direction: column;
  gap: 0;
  box-shadow: 0 4rpx 14rpx rgba(16, 24, 40, 0.045);
}
.session-card.session-live {
  border-color: #bfead1;
  box-shadow: 0 6rpx 18rpx rgba(18, 122, 67, 0.08);
}
.session-head {
  align-items: flex-start;
  justify-content: flex-start;
  gap: 16rpx;
}
.session-date {
  width: 96rpx;
  height: 104rpx;
  border-radius: 22rpx;
  background: #f4f5f7;
  color: #344054;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  line-height: 1;
}
.session-date.date-live {
  background: #e7f7ee;
  color: #127a43;
}
.date-dow,
.date-mon {
  font-size: 16rpx;
  font-weight: 800;
  letter-spacing: 0.08em;
  color: #7b8392;
}
.session-date.date-live .date-dow,
.session-date.date-live .date-mon {
  color: #3a9a68;
}
.date-day {
  font-size: 36rpx;
  font-weight: 800;
  margin: 5rpx 0 3rpx;
  letter-spacing: -0.03em;
}
.session-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  padding-top: 2rpx;
}
.session-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx;
}
.session-time {
  font-size: 26rpx;
  font-weight: 750;
  color: #1a1a1a;
  letter-spacing: -0.01em;
  line-height: 1.3;
}
.phase {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 4rpx 10rpx;
  border-radius: 999rpx;
  background: #eef4ff;
  color: #175cd3;
  font-size: 18rpx;
  font-weight: 800;
  line-height: 1.4;
  white-space: nowrap;
}
.phase-live {
  background: #e7f7ee;
  color: #127a43;
}
.phase-past {
  background: #f2f4f7;
  color: #475467;
}
.phase .live-dot {
  width: 10rpx;
  height: 10rpx;
  margin: 0;
}
.session-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx;
}
.session-location {
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  font-size: 21rpx;
  font-weight: 600;
  color: #667085;
  line-height: 1.4;
}
.role-tag {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 2rpx 10rpx;
  border-radius: 10rpx;
  background: #f2f4f7;
  color: #475467;
  font-size: 18rpx;
  font-weight: 750;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.role-tag-all {
  background: #f4f5f7;
  color: #5d6472;
}
.session-actions-btn {
  flex-shrink: 0;
  width: 60rpx;
  height: 60rpx;
  margin: -4rpx -4rpx 0 0;
  padding: 0;
  border: none;
  border-radius: 16rpx;
  background: transparent;
  display: flex;
  align-items: center;
  justify-content: center;
}

.attendance-panel,
.past-summary {
  margin-top: 16rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid #edf0f3;
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}
.attendance-label {
  font-size: 21rpx;
  color: #667085;
}
.attendance-value {
  font-size: 21rpx;
  font-weight: 750;
  color: #1a1a1a;
}
.live-progress {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}
.att-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12rpx;
}
.att-label {
  font-size: 21rpx;
  font-weight: 600;
  color: #667085;
}
.att-value {
  font-size: 21rpx;
  font-weight: 800;
  color: #127a43;
}
.progress-track {
  height: 10rpx;
  border-radius: 999rpx;
  background: #eef2f4;
  overflow: hidden;
}
.progress-fill {
  height: 100%;
  border-radius: 999rpx;
  background: linear-gradient(90deg, #12b76a, #3ddc97);
}
.window-live {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 10rpx;
  color: #18834d;
  font-size: 20rpx;
}
.window-inline-actions {
  display: flex;
  align-items: center;
  gap: 6rpx;
  margin-left: auto;
}
.window-inline-actions :deep(.u-button) {
  margin: 0;
  min-height: 44rpx;
  padding: 0 9rpx;
  font-size: 19rpx;
}
.attendance-actions {
  display: flex;
  align-items: stretch;
  flex-wrap: nowrap;
  gap: 10rpx;
}
.live-cta-primary {
  flex: 1.25;
  min-width: 0;
}
.live-cta-secondary {
  flex: 0.75;
  min-width: 0;
}
.attendance-actions :deep(.u-button) {
  width: 100%;
  margin: 0;
  height: 68rpx;
  padding: 0 10rpx;
  border-radius: 20rpx;
  font-size: 21rpx;
}
.window-list {
  margin-top: 14rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid #edf0f3;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}
.window-row {
  padding: 8rpx 0;
}
.window-name {
  font-size: 22rpx;
  font-weight: 650;
}
.window-time {
  font-size: 19rpx;
  color: $text-secondary;
  margin-top: 4rpx;
}
.child-session-summary {
  margin-top: 14rpx;
  padding-top: 14rpx;
  border-top: 1rpx solid #edf0f3;
}
.child-session-summary .window-hint {
  margin-top: 0;
}

.action-sheet {
  gap: 18rpx;
}
.sheet-action-list {
  display: flex;
  flex-direction: column;
}
.sheet-action-row {
  width: 100%;
  margin: 0;
  padding: 20rpx 4rpx;
  border: none;
  border-bottom: 1rpx solid #f0f2f4;
  border-radius: 0;
  background: transparent;
  color: #1a1a1a;
  font-family: inherit;
  line-height: 1.4;
  text-align: left;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}
.sheet-action-row:last-child {
  border-bottom: none;
}
.sheet-action-row[disabled] {
  opacity: 0.45;
}
.sheet-action-copy {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}
.sheet-action-title {
  font-size: 25rpx;
  font-weight: 750;
  color: #1a1a1a;
}
.sheet-action-hint {
  font-size: 20rpx;
  font-weight: 500;
  color: $text-secondary;
  line-height: 1.45;
}
.manage-role-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
}
.manage-role-actions :deep(.u-button) {
  margin: 0;
}
.manage-roles-sheet .role-row {
  background: #fafbfc;
}
.session-actions-sheet {
  gap: 18rpx;
}
.session-sheet-actions {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}
.session-sheet-actions :deep(.u-button) {
  width: 100%;
  margin: 0;
}
.session-role-panel {
  border-top: 1rpx solid #edf0f3;
  padding-top: 16rpx;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}
</style>
