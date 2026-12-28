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
const teamCapacityBadge = computed(() => {
  const current = activity.value;
  if (!current || current.registration_mode !== 'TEAM') return '';
  const confirmed = current.confirmed_team_count ?? 0;
  const limit = current.max_teams;
  const members = current.registered_member_count ?? 0;
  const size = current.team_size_min && current.team_size_max
    ? ` · ${current.team_size_min}–${current.team_size_max} members each`
    : '';
  return `${confirmed} / ${limit ?? 'Unlimited'} teams · ${members} members${size}`;
});
const hostRolesEditable = computed(() =>
  activity.value?.parent_activity_id == null &&
  ['DRAFT', 'PUBLISHED', 'ACTIVE'].includes(activity.value?.status ?? ''),
);
const canCreateRoles = computed(() =>
  canManageRoles.value && hostRolesEditable.value && hasPower('activity.create'),
);
const canLinkRoles = computed(() => canManageRoles.value && hostRolesEditable.value);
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

function phaseLabel(session: PresidentActivitySession): string {
  const phase = sessionPhase(session);
  return phase === 'live' ? 'In progress' : phase === 'past' ? 'Past session' : 'Upcoming';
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
          <text class="title">{{ activity?.title || 'Manage activity' }}</text>
          <text class="tag">{{ activity?.status }}</text>
          <text v-if="isChildActivity && activity?.role_label" class="child-role-badge">{{ activity.role_label }}</text>
          <text v-if="activity?.entry_mode === 'WALK_IN'" class="walk-in-badge">Walk-in</text>
          <text v-if="activity?.registration_mode === 'TEAM'" class="team-capacity-badge">{{ teamCapacityBadge }}</text>
        </view>
        <up-button v-if="activity?.status === 'DRAFT' && canPublish" type="primary" size="small" :disabled="publishing" :loading="publishing" @click="publish">Publish</up-button>
      </view>

      <view class="links">
        <up-button v-if="canReadRegistrations" :plain="true" @click="openRegistrations">{{ activity?.registration_mode === 'TEAM' ? 'Manage Teams' : 'Registrations' }}</up-button>
        <up-button v-if="canRoster" :plain="true" :disabled="!activity" @click="openAttendanceRoster">Attendance roster</up-button>
        <up-button v-if="canViewSpecialChecks" :plain="true" :disabled="!id" @click="go(APP_ROUTES.PRESIDENT_SPECIAL_CHECKS, `activityId=${id}`)">Special Checks</up-button>
        <up-button :plain="true" :disabled="activity?.status !== 'PUBLISHED'" @click="copyActivityLink">
          <view class="link-button-content"><up-icon name="share" size="16" /><text>Share activity</text></view>
        </up-button>
        <up-button v-if="canViewBlocks" :plain="true" :disabled="!activity || activity.status === 'DRAFT'" @click="go(APP_ROUTES.PRESIDENT_BLOCK_CREATE, `activityId=${id}`)">
          <view class="link-button-content"><up-icon name="lock" size="16" /><text>Block students</text></view>
        </up-button>
      </view>
      <text v-if="canViewSpecialChecks" class="muted">Special Checks: an organizer-only flag for this activity</text>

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
          <view>
            <text class="section">Roles</text>
            <text class="section-hint">Each role registers independently · Sessions and attendance stay on the Host</text>
          </view>
          <view v-if="canCreateRoles || canLinkRoles" class="roles-head-actions">
            <up-button v-if="canCreateRoles" size="mini" type="primary" @click="openAddRole">+ Add Role</up-button>
            <up-button v-if="canLinkRoles" size="mini" :plain="true" @click="openLinkRole">Link Existing Activity</up-button>
          </view>
        </view>
        <view class="roles-list">
          <view v-for="role in clusterRoles" :key="role.id" class="role-row">
            <view class="role-row-copy">
              <view class="role-row-head">
                <text class="role-row-label">{{ role.role_label }}</text>
                <text v-if="role.id === activity.id" class="role-host-badge">Host</text>
                <text v-else class="role-child-badge">Linked role</text>
                <text class="role-status-badge" :class="`role-status-${String(role.status).toLowerCase()}`">{{ role.status }}</text>
              </view>
              <text class="role-row-meta">
                {{ roleModeLabel(role) }} · {{ roleSeatsLabel(role) }}<text v-if="role.id !== activity.id"> · {{ roleEligibleSessionsLabel(role, activity.sessions.length) }}</text>
              </text>
            </view>
            <view class="role-row-actions">
              <up-button v-if="role.id !== activity.id" size="mini" :plain="true" @click="go(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL, `activityId=${role.id}`)">Open</up-button>
              <up-button v-if="canPublishChildRole(role)" size="mini" type="primary" :disabled="publishing" @click="publishChildRole(role)">Publish</up-button>
              <up-button v-if="canManageRoles && hostRolesEditable && role.id !== activity.id && role.status === 'DRAFT'" size="mini" type="error" :plain="true" @click="confirmUnlinkRole(role)">Unlink</up-button>
            </view>
          </view>
        </view>
        <view v-if="roleActionError" class="role-form-error-box">
          <text class="role-form-error">{{ roleActionError }}</text>
          <text v-if="roleActionErrorCode" class="role-form-error-code">{{ roleActionErrorCode }}</text>
        </view>
      </view>

      <view class="section-head">
        <view>
          <text class="section">Sessions</text>
          <text class="section-hint">{{ isChildActivity ? 'Read-only eligible sessions · attendance stays on the Host' : 'Attendance and stats stay with each session' }}</text>
        </view>
        <up-button v-if="isChildActivity" size="small" type="primary" @click="openHostActivity">Manage sessions &amp; attendance on Host</up-button>
        <up-button v-else-if="canEditSessions" size="small" type="primary" @click="edit()">+ Add</up-button>
      </view>
      <up-empty v-if="activity && !sessions.length" mode="list" text="No sessions yet" />

      <view v-for="session in sessions" :key="session.id" class="session-card" :class="`session-${sessionPhase(session)}`">
        <view class="session-head">
          <view class="session-copy">
            <view class="session-title-row"><text class="session-title">Session {{ session.session_number }}</text><text class="phase" :class="`phase-${sessionPhase(session)}`">{{ phaseLabel(session) }}</text></view>
            <text class="muted">{{ formatSession(session) }}</text>
            <text v-if="session.location" class="muted">{{ session.location }}</text>
          </view>
          <view class="edit-actions">
            <up-button v-if="!isChildActivity && sessionPhase(session) === 'upcoming' && canEditSessions" size="mini" :plain="true" @click="edit(session)">Edit</up-button>
            <up-button v-if="!isChildActivity && sessionPhase(session) !== 'past' && canEditSessions" size="mini" type="error" :plain="true" @click="remove(session)">Delete</up-button>
            <PresidentVolunteerManager v-if="!isChildActivity && canManageVolunteers" :session-id="session.id" :org-id="org?.orgId" trigger="button" />
          </view>
        </view>

        <view v-if="showSessionRoleControls && sessionPhase(session) !== 'past'" class="session-role-panel">
          <text class="session-role-title">Session roles</text>
          <view class="role-check-list">
            <view
              class="role-check-row"
              role="checkbox"
              :aria-checked="roleStateFor(session).appliesToAll ? 'true' : 'false'"
              :class="{ checked: roleStateFor(session).appliesToAll, disabled: !canEditSessions || roleStateFor(session).saving }"
              @click="toggleSessionAllRoles(session)"
            >
              <view class="role-check-box">{{ roleStateFor(session).appliesToAll ? '✓' : '' }}</view>
              <text class="role-check-label">All roles</text>
            </view>
            <view
              v-for="role in clusterRoles"
              :key="`${session.id}-${role.id}`"
              class="role-check-row"
              role="checkbox"
              :aria-checked="sessionRoleChecked(session, role.id) ? 'true' : 'false'"
              :class="{ checked: sessionRoleChecked(session, role.id), disabled: !canEditSessions || roleStateFor(session).saving || roleStateFor(session).appliesToAll }"
              @click="toggleSessionRole(session, role.id)"
            >
              <view class="role-check-box">{{ sessionRoleChecked(session, role.id) ? '✓' : '' }}</view>
              <text class="role-check-label">{{ role.role_label }}</text>
            </view>
          </view>
          <text v-if="roleStateFor(session).error" class="role-form-error">{{ roleStateFor(session).error }}</text>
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

        <view v-else class="attendance-panel">
          <view class="attendance-line">
            <text class="attendance-label">{{ liveWindow(session) ? 'Attendance window active' : 'Attendance' }}</text>
            <text class="attendance-value" v-if="liveWindow(session) && liveWindowScanned(session) !== null">{{ liveWindowScanned(session) }} scanned in this window</text>
            <text class="attendance-value" v-else-if="stateFor(session).stats">{{ stateFor(session).stats!.completion_stats.completed_all }} / {{ stateFor(session).stats!.total_registered }} completed all windows</text>
            <text class="attendance-value" v-else>{{ liveWindow(session) ? 'Live' : 'Not started' }}</text>
          </view>

          <view v-if="stateFor(session).loading" class="inline-loading">Loading session…</view>
          <template v-else-if="canReadAttendance">
            <template v-if="liveWindow(session)">
              <view class="window-live"><view class="live-dot" /><text>Window {{ liveWindow(session)!.window_number }} · Closes {{ liveWindow(session)!.closes_at ? new Date(liveWindow(session)!.closes_at!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'manually' }}</text></view>
              <view class="attendance-actions">
                <up-button v-if="canManageAttendance" size="small" type="primary" :disabled="stateFor(session).busy" @click="showQr(session)">Show QR</up-button>
                <up-button v-if="canManageAttendance" size="small" :plain="true" :disabled="stateFor(session).busy" @click="extendWindow(session, liveWindow(session)!)">+10 min</up-button>
                <up-button v-if="canManageAttendance" size="small" type="error" :plain="true" :disabled="stateFor(session).busy" @click="toggleWindow(session, liveWindow(session)!)">End</up-button>
                <up-button size="small" :plain="true" @click="toggleDetails(session)">{{ stateFor(session).expanded ? 'Hide windows' : 'Windows' }}</up-button>
              </view>
            </template>
            <template v-else>
              <text class="window-hint">{{ canManageAttendance ? (sessionPhase(session) === 'live' ? 'Start a 30-minute check-in window.' : 'Window controls will be available when the session starts.') : 'Attendance windows are read-only for your role.' }}</text>
              <view class="attendance-actions">
                <up-button v-if="canManageAttendance" size="small" type="primary" :disabled="sessionPhase(session) !== 'live' || stateFor(session).busy" @click="startAttendance(session)">Start attendance</up-button>
                <up-button size="small" :plain="true" @click="toggleDetails(session)">{{ stateFor(session).expanded ? 'Hide windows' : 'Windows' }}</up-button>
              </view>
            </template>

            <view v-if="stateFor(session).expanded" class="window-list">
              <view v-for="windowItem in stateFor(session).windows" :key="windowItem.id" class="window-row">
                <view><text class="window-name">Window {{ windowItem.window_number }}</text><text class="window-time">{{ windowPhase(windowItem) === 'live' ? 'Active' : windowPhase(windowItem) === 'scheduled' ? 'Scheduled' : 'Closed' }} · {{ new Date(windowItem.opens_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }}</text></view>
                <up-button v-if="canManageAttendance && windowPhase(windowItem) === 'live'" size="mini" :plain="true" @click="showQr(session)">QR</up-button>
                <up-button v-else-if="canManageAttendance && windowPhase(windowItem) === 'stopped'" size="mini" :plain="true" :disabled="stateFor(session).busy" @click="toggleWindow(session, windowItem)">Reactivate</up-button>
              </view>
              <text v-if="!stateFor(session).windows.length" class="window-hint">No attendance windows yet.</text>
            </view>
          </template>
          <text v-else class="window-hint">Attendance isn’t available for your role.</text>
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
</style>
