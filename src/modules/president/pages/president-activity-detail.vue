<script setup lang="ts">
import { onLoad, onUnload } from '@dcloudio/uni-app';
import { computed, reactive, ref } from 'vue';
import {
  activateAttendanceWindow,
  createAttendanceWindow,
  createSession,
  deactivateAttendanceWindow,
  deleteSession,
  extendAttendanceWindow,
  getActivityDetailForPresident,
  getSessionAttendanceStats,
  getSessionWindows,
  publishActivity,
  updateSession,
} from '@/app/data/api/president.api';
import type {
  ActivityDetailWithSessions,
  AttendanceWindow,
  CreateSessionPayload,
  PresidentActivitySession,
  SessionAttendanceStats,
} from '@/app/data/models/president.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { bounceOutOfPresidentArea, handlePresidentApiError, usePresidentOrg } from '../composables/use-president-org';
import PresidentVolunteerManager from '../components/president-volunteer-manager.vue';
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

const { load, org, hasPower } = usePresidentOrg();
const canPublish = computed(() => hasPower('activity.publish'));
const canEditSessions = computed(() => hasPower('activity.edit'));
const canReadRegistrations = computed(() => hasPower('registration.read'));
const canAttendanceStats = computed(() => hasPower('attendance.read_stats'));
const canManageAttendance = computed(() => hasPower('attendance.manage'));
const canReadAttendance = computed(() => canAttendanceStats.value || canManageAttendance.value);
const canRoster = computed(() => canAttendanceStats.value && hasPower('registration.read'));
const canManageVolunteers = computed(() => hasPower('volunteer.manage'));
const canViewSpecialChecks = computed(() => org.value?.role === 'PRESIDENT');
const canViewBlocks = computed(() => org.value?.role === 'PRESIDENT');
const activity = ref<ActivityDetailWithSessions | null>(null);
const isInitialLoading = ref(true);
const clockNow = ref(Date.now());
const sessionStates = reactive<Record<number, SessionState>>({});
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

async function refresh() {
  if (!activity.value) return;
  try {
    activity.value = await getActivityDetailForPresident(id);
    if (canReadAttendance.value) {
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
    if (!await handlePresidentApiError(error)) uni.showToast({ title: 'Could not save session', icon: 'none' });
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
    catch (error) { if (!await handlePresidentApiError(error)) uni.showToast({ title: 'Could not delete session', icon: 'none' }); }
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

async function publish() {
  if (!canPublish.value) return;
  if (!activity.value || !activity.value.sessions.length) {
    uni.showToast({ title: 'Add at least one session before publishing', icon: 'none' });
    return;
  }
  try { await publishActivity(id); await refresh(); }
  catch (error) { if (!await handlePresidentApiError(error)) uni.showToast({ title: 'Could not publish', icon: 'none' }); }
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
    if (!await handlePresidentApiError(error)) uni.showToast({ title: 'Attendance action failed', icon: 'none' });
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
  if (!canReadAttendance.value) return;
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
    await Promise.all(activity.value.sessions.map(loadSessionData));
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
        <view class="heading-copy"><text class="title">{{ activity?.title || 'Manage activity' }}</text><text class="tag">{{ activity?.status }}</text><text v-if="activity?.entry_mode === 'WALK_IN'" class="walk-in-badge">Walk-in</text></view>
        <up-button v-if="activity?.status === 'DRAFT' && canPublish" type="primary" size="small" @click="publish">Publish</up-button>
      </view>

      <view class="links">
        <up-button v-if="canReadRegistrations" :plain="true" @click="go(APP_ROUTES.PRESIDENT_REGISTRATIONS, `activityId=${id}`)">Registrations</up-button>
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

      <ActivityGroupCard v-if="id" :activity-id="id" @open="openGroupChat" />

      <view class="section-head"><view><text class="section">Sessions</text><text class="section-hint">Attendance and stats stay with each session</text></view><up-button v-if="canEditSessions" size="small" type="primary" @click="edit()">+ Add</up-button></view>
      <up-empty v-if="activity && !sessions.length" mode="list" text="No sessions yet" />

      <view v-for="session in sessions" :key="session.id" class="session-card" :class="`session-${sessionPhase(session)}`">
        <view class="session-head">
          <view class="session-copy">
            <view class="session-title-row"><text class="session-title">Session {{ session.session_number }}</text><text class="phase" :class="`phase-${sessionPhase(session)}`">{{ phaseLabel(session) }}</text></view>
            <text class="muted">{{ formatSession(session) }}</text>
            <text v-if="session.location" class="muted">{{ session.location }}</text>
          </view>
          <view class="edit-actions">
            <up-button v-if="sessionPhase(session) === 'upcoming' && canEditSessions" size="mini" :plain="true" @click="edit(session)">Edit</up-button>
            <up-button v-if="sessionPhase(session) !== 'past' && canEditSessions" size="mini" type="error" :plain="true" @click="remove(session)">Delete</up-button>
            <PresidentVolunteerManager v-if="canManageVolunteers" :session-id="session.id" :org-id="org?.orgId" trigger="button" />
          </view>
        </view>

        <view v-if="sessionPhase(session) === 'past'" class="past-summary">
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
  padding-bottom: calc(24rpx + env(safe-area-inset-bottom));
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
</style>
