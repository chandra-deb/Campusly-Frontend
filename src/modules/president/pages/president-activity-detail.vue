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

interface SessionState {
  loading: boolean;
  statsError: boolean;
  windows: AttendanceWindow[];
  stats: SessionAttendanceStats | null;
  expanded: boolean;
  busy: boolean;
}

const { load } = usePresidentOrg();
const activity = ref<ActivityDetailWithSessions | null>(null);
const clockNow = ref(Date.now());
const sessionStates = reactive<Record<number, SessionState>>({});
const start = ref('');
const end = ref('');
const location = ref('');
const editing = ref<PresidentActivitySession | null>(null);
const showForm = ref(false);
const showStartPicker = ref(false);
const showEndPicker = ref(false);
const startPickerValue = ref(Date.now());
const endPickerValue = ref(Date.now());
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
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not load session attendance', icon: 'none' });
  } finally {
    state.loading = false;
  }
}

async function refresh() {
  if (!activity.value) return;
  try {
    activity.value = await getActivityDetailForPresident(id);
    await Promise.all(activity.value.sessions.map(loadSessionData));
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Failed to load activity', icon: 'none' });
  }
}

function edit(session?: PresidentActivitySession) {
  editing.value = session ?? null;
  start.value = session?.start_time ?? '';
  end.value = session?.end_time ?? '';
  location.value = session?.location ?? '';
  startPickerValue.value = start.value ? new Date(start.value).getTime() : Date.now();
  endPickerValue.value = end.value ? new Date(end.value).getTime() : Date.now();
  showForm.value = true;
}

function formatPickerDate(value: string, fallback: string) {
  return value ? new Date(value).toLocaleString([], { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : fallback;
}

function confirmPicker(type: 'start' | 'end') {
  if (type === 'start') {
    start.value = new Date(startPickerValue.value).toISOString();
    showStartPicker.value = false;
  } else {
    end.value = new Date(endPickerValue.value).toISOString();
    showEndPicker.value = false;
  }
}

function localDate(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
}

async function save() {
  try {
    if (!start.value || !end.value) return uni.showToast({ title: 'Set both session times', icon: 'none' });
    const startDate = new Date(start.value);
    const endDate = new Date(end.value);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      return uni.showToast({ title: 'End time must be after start time', icon: 'none' });
    }
    const payload: CreateSessionPayload = {
      session_date: localDate(start.value), start_time: startDate.toISOString(),
      end_time: endDate.toISOString(), location: location.value || undefined,
    };
    if (editing.value) await updateSession(id, editing.value.id, payload);
    else await createSession(id, payload);
    showForm.value = false;
    await refresh();
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not save session', icon: 'none' });
  }
}

function remove(session: PresidentActivitySession) {
  uni.showModal({ title: 'Delete session?', content: 'This cannot be undone.', success: async (result) => {
    if (!result.confirm) return;
    try { await deleteSession(id, session.id); await refresh(); }
    catch (error) { if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not delete session', icon: 'none' }); }
  } });
}

function go(route: string, query: string) { uni.navigateTo({ url: `${toPageUrl(route)}?${query}` }); }

async function publish() {
  if (!activity.value || !activity.value.sessions.length) {
    uni.showToast({ title: 'Add at least one session before publishing', icon: 'none' });
    return;
  }
  try { await publishActivity(id); await refresh(); }
  catch (error) { if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not publish', icon: 'none' }); }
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
  const state = stateFor(session);
  state.busy = true;
  void action().then(() => loadSessionData(session)).catch((error) => {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Attendance action failed', icon: 'none' });
  }).finally(() => { state.busy = false; });
}

function startAttendance(session: PresidentActivitySession) {
  if (sessionPhase(session) !== 'live') {
    uni.showToast({ title: 'Attendance windows can be opened during the session', icon: 'none' });
    return;
  }
  runWindowAction(session, () => createAttendanceWindow(session.id, {
    is_live: true, duration_minutes: 30, attendance_mode: 'VOLUNTEER',
  }));
}

function extendWindow(session: PresidentActivitySession, windowItem: AttendanceWindow) {
  runWindowAction(session, () => extendAttendanceWindow(windowItem.id, 10));
}

function toggleWindow(session: PresidentActivitySession, windowItem: AttendanceWindow) {
  runWindowAction(session, () => windowItem.is_active
    ? deactivateAttendanceWindow(windowItem.id)
    : activateAttendanceWindow(windowItem.id));
}

function showQr(session: PresidentActivitySession) {
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${session.id}` });
}

function toggleDetails(session: PresidentActivitySession) {
  const state = stateFor(session);
  state.expanded = !state.expanded;
  if (state.expanded && !state.windows.length && !state.stats) void loadSessionData(session);
}

onLoad(async (query) => {
  id = Number(query?.activityId);
  clockTimer = setInterval(() => { clockNow.value = Date.now(); }, 30_000);
  if (!await load()) return bounceOutOfPresidentArea();
  try {
    activity.value = await getActivityDetailForPresident(id);
    await Promise.all(activity.value.sessions.map(loadSessionData));
  } catch (error) { handlePresidentApiError(error); }
});

onUnload(() => {
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = null;
});
</script>

<template>
  <view class="page">
    <view class="head">
      <view class="heading-copy"><text class="title">{{ activity?.title || 'Manage activity' }}</text><text class="tag">{{ activity?.status }}</text></view>
      <up-button v-if="activity?.status === 'DRAFT'" type="primary" size="small" @click="publish">Publish</up-button>
    </view>

    <view class="links">
      <up-button :plain="true" @click="go(APP_ROUTES.PRESIDENT_REGISTRATIONS, `activityId=${id}`)">Registrations</up-button>
      <up-button :plain="true" @click="go(APP_ROUTES.PRESIDENT_ROSTER, `activityId=${id}`)">Attendance roster</up-button>
    </view>

    <view class="section-head"><view><text class="section">Sessions</text><text class="section-hint">Attendance and stats stay with each session</text></view><up-button size="small" type="primary" @click="edit()">+ Add</up-button></view>
    <up-empty v-if="activity && !sessions.length" mode="list" text="No sessions yet" />

    <view v-for="session in sessions" :key="session.id" class="session-card" :class="`session-${sessionPhase(session)}`">
      <view class="session-head">
        <view class="session-copy">
          <view class="session-title-row"><text class="session-title">Session {{ session.session_number }}</text><text class="phase" :class="`phase-${sessionPhase(session)}`">{{ phaseLabel(session) }}</text></view>
          <text class="muted">{{ formatSession(session) }}</text>
          <text v-if="session.location" class="muted">{{ session.location }}</text>
        </view>
        <view class="edit-actions">
          <up-button size="mini" :plain="true" @click="edit(session)">Edit</up-button>
          <up-button v-if="activity?.status === 'DRAFT'" size="mini" type="error" :plain="true" @click="remove(session)">Delete</up-button>
        </view>
      </view>

      <view v-if="sessionPhase(session) === 'past'" class="past-summary">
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
      </view>

      <view v-else class="attendance-panel">
        <view class="attendance-line">
          <text class="attendance-label">{{ liveWindow(session) ? 'Attendance window active' : 'Attendance' }}</text>
          <text class="attendance-value" v-if="liveWindow(session) && liveWindowScanned(session) !== null">{{ liveWindowScanned(session) }} scanned in this window</text>
          <text class="attendance-value" v-else-if="stateFor(session).stats">{{ stateFor(session).stats!.completion_stats.completed_all }} / {{ stateFor(session).stats!.total_registered }} completed all windows</text>
          <text class="attendance-value" v-else>{{ liveWindow(session) ? 'Live' : 'Not started' }}</text>
        </view>

        <view v-if="stateFor(session).loading" class="inline-loading">Loading session…</view>
        <template v-else-if="liveWindow(session)">
          <view class="window-live"><view class="live-dot" /><text>Window {{ liveWindow(session)!.window_number }} · Closes {{ liveWindow(session)!.closes_at ? new Date(liveWindow(session)!.closes_at!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'manually' }}</text></view>
          <view class="attendance-actions">
            <up-button size="small" type="primary" :disabled="stateFor(session).busy" @click="showQr(session)">Show QR</up-button>
            <up-button size="small" :plain="true" :disabled="stateFor(session).busy" @click="extendWindow(session, liveWindow(session)!)">+10 min</up-button>
            <up-button size="small" type="error" :plain="true" :disabled="stateFor(session).busy" @click="toggleWindow(session, liveWindow(session)!)">End</up-button>
            <up-button size="small" :plain="true" @click="toggleDetails(session)">{{ stateFor(session).expanded ? 'Hide windows' : 'Windows' }}</up-button>
          </view>
        </template>
        <template v-else>
          <text class="window-hint">{{ sessionPhase(session) === 'live' ? 'Start a 30-minute check-in window.' : 'Window controls will be available when the session starts.' }}</text>
          <view class="attendance-actions">
            <up-button size="small" type="primary" :disabled="sessionPhase(session) !== 'live' || stateFor(session).busy" @click="startAttendance(session)">Start attendance</up-button>
            <up-button size="small" :plain="true" @click="toggleDetails(session)">{{ stateFor(session).expanded ? 'Hide windows' : 'Windows' }}</up-button>
          </view>
        </template>

        <view v-if="stateFor(session).expanded" class="window-list">
          <view v-for="windowItem in stateFor(session).windows" :key="windowItem.id" class="window-row">
            <view><text class="window-name">Window {{ windowItem.window_number }}</text><text class="window-time">{{ windowPhase(windowItem) === 'live' ? 'Active' : windowPhase(windowItem) === 'scheduled' ? 'Scheduled' : 'Closed' }} · {{ new Date(windowItem.opens_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }}</text></view>
            <up-button v-if="windowPhase(windowItem) === 'live'" size="mini" :plain="true" @click="showQr(session)">QR</up-button>
            <up-button v-else-if="windowPhase(windowItem) === 'stopped'" size="mini" :plain="true" :disabled="stateFor(session).busy" @click="toggleWindow(session, windowItem)">Reactivate</up-button>
          </view>
          <text v-if="!stateFor(session).windows.length" class="window-hint">No attendance windows yet.</text>
        </view>
      </view>
    </view>

    <up-popup v-model:show="showForm" mode="bottom" round="16">
      <view class="sheet"><text class="section">{{ editing ? 'Edit' : 'Add' }} session</text>
        <view class="picker-field" @click="showStartPicker = true"><text class="picker-label">Start date and time</text><text class="picker-value">{{ formatPickerDate(start, 'Select start date and time') }}</text><up-icon name="arrow-down" color="#909193" /></view>
        <view class="picker-field" @click="showEndPicker = true"><text class="picker-label">End date and time</text><text class="picker-value">{{ formatPickerDate(end, 'Select end date and time') }}</text><up-icon name="arrow-down" color="#909193" /></view>
        <up-input v-model="location" placeholder="Optional — location" border="surround" /><up-button type="primary" @click="save">Save session</up-button>
      </view>
    </up-popup>
    <up-datetime-picker v-model:show="showStartPicker" v-model="startPickerValue" mode="datetime" title="Start date and time" @confirm="confirmPicker('start')" />
    <up-datetime-picker v-model:show="showEndPicker" v-model="endPickerValue" mode="datetime" title="End date and time" @confirm="confirmPicker('end')" />
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.page{min-height:100vh;background:$background;padding:32rpx;display:flex;flex-direction:column;gap:20rpx;padding-bottom:56rpx}.head,.section-head,.session-head,.session-title-row,.attendance-line,.attendance-actions,.window-row,.window-live{display:flex;align-items:center;gap:14rpx}.head,.section-head,.session-head,.attendance-line,.window-row{justify-content:space-between}.heading-copy,.session-copy{display:flex;flex-direction:column;gap:6rpx;min-width:0}.title{font-size:36rpx;font-weight:800}.tag{font-size:20rpx;color:$primary}.links{display:flex;gap:12rpx}.section{font-weight:750;font-size:30rpx}.section-hint,.muted,.window-hint,.inline-loading{display:block;color:$text-secondary;font-size:22rpx;margin-top:4rpx}.session-card,.sheet{background:#fff;border-radius:$radius-xl;padding:24rpx;display:flex;flex-direction:column;gap:16rpx;box-shadow:$shadow-ambient}.session-title{font-weight:750;font-size:28rpx}.phase{font-size:19rpx;padding:6rpx 12rpx;border-radius:20rpx;background:#f1f5f9;color:#64748b}.phase-live{background:#e7f7ee;color:#16834a}.phase-past{background:#f2f2f2;color:#737373}.edit-actions{display:flex;gap:8rpx;flex-shrink:0}.attendance-panel,.past-summary{border-top:1rpx solid #edf0f3;padding-top:16rpx;display:flex;flex-direction:column;gap:12rpx}.attendance-label{font-size:23rpx;color:$text-secondary}.attendance-value{font-size:24rpx;font-weight:700}.window-live{justify-content:flex-start;color:#18834d;font-size:22rpx}.live-dot{width:12rpx;height:12rpx;background:#20a45d;border-radius:50%}.attendance-actions{flex-wrap:wrap}.attendance-actions :deep(.u-button){margin:0}.window-list{border-top:1rpx solid #edf0f3;padding-top:8rpx;display:flex;flex-direction:column;gap:10rpx}.window-row{padding:8rpx 0}.window-name,.window-time{display:block}.window-name{font-size:23rpx;font-weight:650}.window-time{font-size:20rpx;color:$text-secondary;margin-top:4rpx}.stats-strip{display:flex;justify-content:space-between;gap:8rpx;color:$text-secondary;font-size:20rpx}.window-summary{font-size:20rpx;color:$text-secondary}.sheet{border-radius:24rpx 24rpx 0 0}.picker-field{display:flex;align-items:center;gap:14rpx;border:2rpx solid #e5e7eb;border-radius:16rpx;padding:18rpx 20rpx}.picker-label{font-size:24rpx;font-weight:700}.picker-value{flex:1;color:$text-secondary;font-size:24rpx}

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
</style>
