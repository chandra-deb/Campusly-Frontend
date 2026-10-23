<script setup lang="ts">
import { onLoad, onPullDownRefresh, onReachBottom, onUnload } from '@dcloudio/uni-app';
import { computed, ref, watch } from 'vue';
import { getActivities } from '@/app/data/api/activities.api';
import { activateAttendanceWindow, createAttendanceWindow, extendAttendanceWindow, getActivityDetailForPresident, getSessionWindows, searchStudents } from '@/app/data/api/president.api';
import { assignVolunteers, getSessionVolunteers } from '@/app/data/api/volunteer.api';
import type { ActivitySummary, ActivityType } from '@/app/data/models/activity.models';
import type { ActivityDetailWithSessions, AttendanceWindow, PresidentActivitySession, StudentSearchResult } from '@/app/data/models/president.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { bounceOutOfPresidentArea, handlePresidentApiError, usePresidentOrg } from '../composables/use-president-org';

type ActivityTab = 'ALL' | 'DRAFT' | 'PUBLISHED' | 'COMPLETED';
type WindowPhase = 'live' | 'scheduled' | 'stopped' | 'past';
type WindowAction = 'create' | 'activate' | 'extend-5' | 'extend-10';

const activityTabs: Array<{ value: ActivityTab; label: string }> = [
  { value: 'ALL', label: 'All' },
  { value: 'DRAFT', label: 'Draft' },
  { value: 'PUBLISHED', label: 'Published' },
  { value: 'COMPLETED', label: 'Past' },
];
const durationPresets = [15, 30, 60];
const ACTIVITY_TYPE_META: Record<ActivityType, { icon: string; tint: string; color: string }> = {
  GENERAL: { icon: 'list-dot', tint: '#e3f2fd', color: '#1565c0' },
  WORKSHOP: { icon: 'setting', tint: '#fce4cc', color: '#672c00' },
  COMPETITION: { icon: 'star-fill', tint: '#fff3d6', color: '#5b4300' },
};

const { org, load } = usePresidentOrg();
const activities = ref<ActivitySummary[]>([]);
const tab = ref<ActivityTab>('ALL');
const loading = ref(false);
const activitiesLoaded = ref(false);
const activitiesError = ref(false);
const detailLoading = ref(false);
const detailError = ref(false);
const priorityDetail = ref<ActivityDetailWithSessions | null>(null);
const priorityWindows = ref<AttendanceWindow[]>([]);
const attendanceDuration = ref('30');
const windowAction = ref<WindowAction | null>(null);
const createFormOpen = ref(false);
const more = ref(true);
const now = ref(Date.now());
let skip = 0;
let countdownTimer: ReturnType<typeof setInterval> | null = null;

const showVolunteerSheet = ref(false);
const volunteerQuery = ref('');
const volunteerResults = ref<StudentSearchResult[]>([]);
const volunteerSearching = ref(false);
const volunteerSearchError = ref('');
const volunteerFeedback = ref('');
const volunteerStudentIds = ref(new Set<number>());
const addingVolunteerId = ref<number | null>(null);
let volunteerSessionId = 0;
let volunteerSearchTimer: ReturnType<typeof setTimeout> | null = null;

const today = computed(() => startOfDay(new Date()));
const todayLabel = computed(() => new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }));
const activeTabLabel = computed(() => activityTabs.find((item) => item.value === tab.value)?.label ?? '');
const priorityActivity = computed(() => choosePriorityActivity(activities.value));
const prioritySession = computed(() => choosePrioritySession(priorityDetail.value?.sessions ?? []));
const prioritySessionIsToday = computed(() => Boolean(prioritySession.value && isSameDay(new Date(prioritySession.value.start_time), new Date())));
const prioritySessionDisplayStatus = computed(() => (prioritySession.value ? sessionDisplayStatus(prioritySession.value) : ''));
const prioritySessionIsLive = computed(() => prioritySessionDisplayStatus.value === 'IN_PROGRESS');
const livePriorityWindow = computed(() => priorityWindows.value.find((item) => windowPhase(item) === 'live') ?? null);
const stoppedPriorityWindow = computed(() => priorityWindows.value.find((item) => windowPhase(item) === 'stopped') ?? null);
const scheduledPriorityWindow = computed(() => priorityWindows.value
  .filter((item) => windowPhase(item) === 'scheduled')
  .sort((first, second) => new Date(first.opens_at).getTime() - new Date(second.opens_at).getTime())[0] ?? null);
const queuedPriorityWindow = computed(() => stoppedPriorityWindow.value ?? scheduledPriorityWindow.value);
const queuedWindowPhase = computed(() => (queuedPriorityWindow.value ? windowPhase(queuedPriorityWindow.value) : null));
const queuedWindowLabel = computed(() => (queuedWindowPhase.value === 'stopped' ? 'Deactivated' : 'Scheduled'));
const hasRunningWindows = computed(() => priorityWindows.value.some((item) => windowPhase(item) !== 'past'));
const shouldTickClock = computed(() => hasRunningWindows.value || prioritySessionIsLive.value);
const attendanceSubLabel = computed(() => {
  if (!queuedPriorityWindow.value) return 'Set up a window so students can attend';
  return queuedWindowPhase.value === 'stopped' ? 'Attendance is stopped' : 'Will open automatically';
});
const priorityAction = computed(() => {
  if (!prioritySession.value) return priorityActivity.value?.status === 'DRAFT' ? 'Continue setup' : 'Open management';
  if (prioritySessionDisplayStatus.value === 'COMPLETED') return 'View attendance';
  return 'Session details';
});
const windowCountdownLabel = computed(() => {
  const windowItem = livePriorityWindow.value;
  if (!windowItem) return '';
  if (!windowItem.closes_at) return 'Open ended';
  const closesAt = new Date(windowItem.closes_at).getTime();
  if (Number.isNaN(closesAt)) return 'Open ended';
  const remaining = closesAt - now.value;
  if (remaining <= 0) return 'Closing now';
  const minutes = Math.ceil(remaining / 60000);
  return minutes <= 1 ? 'Closes in under a minute' : `Closes in ${minutes} min`;
});

function startOfDay(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

function isSameDay(first: Date, second: Date): boolean {
  return startOfDay(first) === startOfDay(second);
}

function windowPhase(windowItem: AttendanceWindow): WindowPhase {
  const opensAt = new Date(windowItem.opens_at).getTime();
  const closesRaw = windowItem.closes_at ? new Date(windowItem.closes_at).getTime() : null;
  const closesAt = closesRaw !== null && !Number.isNaN(closesRaw) ? closesRaw : null;
  if (closesAt !== null && now.value >= closesAt) return 'past';
  if (!windowItem.is_active) return 'stopped';
  return !Number.isNaN(opensAt) && now.value < opensAt ? 'scheduled' : 'live';
}

// The backend stores a static session status (created as SCHEDULED and never updated),
// so live/completed state has to be derived from the clock instead.
function sessionDisplayStatus(session: PresidentActivitySession): string {
  const start = new Date(session.start_time).getTime();
  const end = new Date(session.end_time).getTime();
  if (!Number.isNaN(end) && now.value >= end) return 'COMPLETED';
  if (!Number.isNaN(start) && !Number.isNaN(end) && now.value >= start) return 'IN_PROGRESS';
  return session.status;
}

function choosePriorityActivity(items: ActivitySummary[]): ActivitySummary | null {
  const todayItems = items.filter((item) => item.status !== 'COMPLETED' && item.status !== 'CANCELLED'
    && item.start_date && item.end_date
    && startOfDay(new Date(item.start_date)) <= today.value
    && startOfDay(new Date(item.end_date)) >= today.value);
  if (todayItems.length) return todayItems[0];

  const upcoming = items
    .filter((item) => item.status !== 'COMPLETED' && item.status !== 'CANCELLED' && item.start_date)
    .filter((item) => startOfDay(new Date(item.start_date as string)) >= today.value)
    .sort((first, second) => startOfDay(new Date(first.start_date as string)) - startOfDay(new Date(second.start_date as string)));
  if (upcoming.length) return upcoming[0];
  return items.find((item) => item.status === 'DRAFT') ?? items[0] ?? null;
}

function choosePrioritySession(sessions: PresidentActivitySession[]): PresidentActivitySession | null {
  const active = sessions.find((session) => sessionDisplayStatus(session) === 'IN_PROGRESS');
  if (active) return active;
  const upcoming = sessions
    .filter((session) => {
      const display = sessionDisplayStatus(session);
      return display !== 'COMPLETED' && display !== 'CANCELLED';
    })
    .sort((first, second) => new Date(first.start_time).getTime() - new Date(second.start_time).getTime());
  return upcoming[0] ?? sessions[sessions.length - 1] ?? null;
}

function formatDate(value?: string | null): string {
  if (!value) return 'Date to be announced';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date to be announced' : date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatSessionTime(session: PresidentActivitySession): string {
  const start = new Date(session.start_time);
  const end = new Date(session.end_time);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 'Time to be announced';
  return `${start.toLocaleDateString([], { month: 'short', day: 'numeric' })} · ${start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - ${end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function statusLabel(status: string): string {
  return status === 'COMPLETED' ? 'Past' : status.charAt(0) + status.slice(1).toLowerCase();
}

function sessionStateLabel(status: string): string {
  if (status === 'IN_PROGRESS') return 'In progress';
  if (status === 'COMPLETED') return 'Completed';
  if (status === 'CANCELLED') return 'Cancelled';
  return 'Scheduled';
}

function sessionStateClass(status: string): string {
  if (status === 'IN_PROGRESS') return 'live';
  if (status === 'COMPLETED') return 'done';
  if (status === 'CANCELLED') return 'cancelled';
  return 'scheduled';
}

function participantsLabel(activity: ActivitySummary): string {
  return activity.max_participants
    ? `${activity.current_participants} / ${activity.max_participants} participants`
    : `${activity.current_participants} participants`;
}

function formatTimeOfDay(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatWindowRange(windowItem: AttendanceWindow): string {
  const opens = new Date(windowItem.opens_at);
  if (Number.isNaN(opens.getTime())) return 'Times to be announced';
  const dayPrefix = isSameDay(opens, new Date()) ? '' : `${opens.toLocaleDateString([], { month: 'short', day: 'numeric' })}, `;
  return `${dayPrefix}${formatTimeOfDay(windowItem.opens_at)} → ${formatTimeOfDay(windowItem.closes_at) || 'Open ended'}`;
}

function activityTypeMeta(type: ActivityType): { icon: string; tint: string; color: string } {
  return ACTIVITY_TYPE_META[type] ?? ACTIVITY_TYPE_META.GENERAL;
}

function pickDuration(minutes: number) {
  attendanceDuration.value = String(minutes);
}

function syncCountdownTimer() {
  const shouldRun = shouldTickClock.value;
  if (shouldRun && !countdownTimer) {
    countdownTimer = setInterval(() => { now.value = Date.now(); }, 30000);
  } else if (!shouldRun && countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

watch(shouldTickClock, syncCountdownTimer, { immediate: true });

function windowActionLoading(action: WindowAction): boolean {
  return windowAction.value === action;
}

function windowActionBlocked(action: WindowAction): boolean {
  return windowAction.value !== null && windowAction.value !== action;
}

async function fetchPriorityDetail() {
  if (!priorityActivity.value) return;
  detailLoading.value = true;
  detailError.value = false;
  priorityDetail.value = null;
  priorityWindows.value = [];
  createFormOpen.value = false;
  try {
    priorityDetail.value = await getActivityDetailForPresident(priorityActivity.value.id);
    if (prioritySession.value) priorityWindows.value = await getSessionWindows(prioritySession.value.id);
    now.value = Date.now();
  } catch (error) {
    detailError.value = true;
    handlePresidentApiError(error);
  } finally {
    detailLoading.value = false;
  }
}

async function refreshPriorityWindows() {
  if (!prioritySession.value) return;
  priorityWindows.value = await getSessionWindows(prioritySession.value.id);
  now.value = Date.now();
}

async function createPriorityWindow() {
  if (!prioritySession.value) return;
  const duration = Number(attendanceDuration.value);
  if (!Number.isInteger(duration) || duration < 1 || duration > 60) {
    uni.showToast({ title: 'Enter a duration from 1 to 60 minutes', icon: 'none' });
    return;
  }
  const sessionStart = new Date(prioritySession.value.start_time);
  const sessionEnd = new Date(prioritySession.value.end_time);
  if (Number.isNaN(sessionStart.getTime()) || Number.isNaN(sessionEnd.getTime()) || sessionEnd <= sessionStart) {
    uni.showToast({ title: 'This session has invalid times', icon: 'none' });
    return;
  }
  const nowMs = Date.now();
  const sessionIsInProgress = nowMs >= sessionStart.getTime() && nowMs < sessionEnd.getTime();
  const opensAt = sessionIsInProgress ? new Date(nowMs) : sessionStart;
  const closesAt = new Date(Math.min(opensAt.getTime() + duration * 60 * 1000, sessionEnd.getTime()));
  if (closesAt <= opensAt) {
    uni.showToast({ title: 'This session has already ended', icon: 'none' });
    return;
  }
  windowAction.value = 'create';
  try {
    // Backend enforces exclusive modes: live sends duration only, scheduled sends times only.
    await createAttendanceWindow(prioritySession.value.id, sessionIsInProgress
      ? { is_live: true, duration_minutes: duration, attendance_mode: 'VOLUNTEER' }
      : { is_live: false, opens_at: opensAt.toISOString(), closes_at: closesAt.toISOString(), attendance_mode: 'VOLUNTEER' });
    await refreshPriorityWindows();
    createFormOpen.value = false;
    uni.showToast({ title: 'Attendance window created', icon: 'success' });
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not create window', icon: 'none' });
  } finally {
    windowAction.value = null;
  }
}

async function activatePriorityWindow(windowItem: AttendanceWindow) {
  windowAction.value = 'activate';
  try {
    await activateAttendanceWindow(windowItem.id);
    await refreshPriorityWindows();
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not update window', icon: 'none' });
  } finally {
    windowAction.value = null;
  }
}

async function extendPriorityWindow(windowItem: AttendanceWindow, minutes: 5 | 10) {
  windowAction.value = `extend-${minutes}`;
  try {
    await extendAttendanceWindow(windowItem.id, minutes);
    await refreshPriorityWindows();
    uni.showToast({ title: `Added ${minutes} minutes`, icon: 'success' });
  } catch (error) {
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Could not extend window', icon: 'none' });
  } finally {
    windowAction.value = null;
  }
}

async function fetchActivities(reset = false) {
  if (!org.value || loading.value || (!more.value && !reset)) return;
  if (reset) { skip = 0; more.value = true; activities.value = []; priorityDetail.value = null; }
  activitiesError.value = false;
  loading.value = true;
  try {
    const items = await getActivities({ org_id: org.value.orgId, status: tab.value === 'ALL' ? undefined : tab.value, skip, limit: 20 });
    activities.value.push(...items);
    skip += items.length;
    more.value = items.length === 20;
    activitiesLoaded.value = true;
    await fetchPriorityDetail();
  } catch (error) {
    if (!activities.value.length) activitiesError.value = true;
    if (!handlePresidentApiError(error)) uni.showToast({ title: 'Failed to load activities', icon: 'none' });
  } finally {
    activitiesLoaded.value = true;
    loading.value = false;
    uni.stopPullDownRefresh();
  }
}

function openActivity(id: number) { uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL)}?activityId=${id}` }); }
function openPrioritySession() {
  if (!priorityActivity.value) return;
  if (!prioritySession.value || priorityActivity.value.status === 'DRAFT') { openActivity(priorityActivity.value.id); return; }
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.PRESIDENT_SESSION_DETAIL)}?activityId=${priorityActivity.value.id}&sessionId=${prioritySession.value.id}` });
}
function createActivity() { uni.navigateTo({ url: toPageUrl(APP_ROUTES.PRESIDENT_CREATE_ACTIVITY) }); }
function findStudent() { uni.navigateTo({ url: toPageUrl(APP_ROUTES.PRESIDENT_STUDENT_LOOKUP) }); }
function showShiftQr() {
  if (!prioritySession.value) return;
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${prioritySession.value.id}` });
}

function isStudentVolunteer(studentId: number): boolean {
  return volunteerStudentIds.value.has(studentId);
}

async function loadVolunteerIds() {
  try {
    const volunteers = await getSessionVolunteers(volunteerSessionId);
    volunteerStudentIds.value = new Set(volunteers.map((volunteer) => volunteer.studentId));
  } catch (error) {
    if (!handlePresidentApiError(error)) {
      uni.showToast({ title: 'Could not load current volunteers', icon: 'none' });
    }
  }
}

function openVolunteerSheet() {
  if (!prioritySession.value) return;
  volunteerSessionId = prioritySession.value.id;
  volunteerQuery.value = '';
  volunteerResults.value = [];
  volunteerSearchError.value = '';
  volunteerFeedback.value = '';
  addingVolunteerId.value = null;
  volunteerStudentIds.value = new Set();
  showVolunteerSheet.value = true;
  void loadVolunteerIds();
}

async function searchVolunteers(query: string) {
  volunteerSearchError.value = '';
  volunteerResults.value = [];
  if (volunteerSearchTimer) clearTimeout(volunteerSearchTimer);
  if (query.trim().length < 2) return;
  volunteerSearchTimer = setTimeout(async () => {
    volunteerSearching.value = true;
    try {
      volunteerResults.value = await searchStudents(query.trim());
    } catch (error) {
      if (!handlePresidentApiError(error)) volunteerSearchError.value = 'Search failed. Try again.';
    } finally {
      volunteerSearching.value = false;
    }
  }, 350);
}

watch(volunteerQuery, (query) => {
  void searchVolunteers(query);
});

async function addVolunteer(student: StudentSearchResult) {
  if (addingVolunteerId.value !== null || isStudentVolunteer(student.student_id)) return;
  addingVolunteerId.value = student.student_id;
  try {
    await assignVolunteers(volunteerSessionId, [student.student_id]);
    volunteerStudentIds.value.add(student.student_id);
    volunteerFeedback.value = `${student.name} added as volunteer`;
  } catch (error) {
    if ((error as { statusCode?: number })?.statusCode === 409) {
      // Server says they were already assigned — a stale local list. Reflect it.
      volunteerStudentIds.value.add(student.student_id);
      volunteerFeedback.value = `${student.name} is already a volunteer`;
    } else if (!handlePresidentApiError(error)) {
      uni.showToast({ title: 'Could not add volunteer', icon: 'none' });
    }
  } finally {
    addingVolunteerId.value = null;
  }
}

async function init() { if (!await load()) return bounceOutOfPresidentArea(); await fetchActivities(true); }
function selectTab(nextTab: ActivityTab) { tab.value = nextTab; void fetchActivities(true); }
function handleAppTabChange(tabIndex: number | string) {
  const routes: Record<string, string> = {
    '0': APP_ROUTES.STUDENT_ACTIVITY_LIST,
    '1': APP_ROUTES.STUDENT_PROGRESS_LIST,
    '2': APP_ROUTES.STUDENT_HOME,
  };
  const route = routes[String(tabIndex)];
  if (route) uni.redirectTo({ url: toPageUrl(route) });
}

onLoad(init);
onPullDownRefresh(() => fetchActivities(true));
onReachBottom(() => fetchActivities());
onUnload(() => {
  if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; }
  if (volunteerSearchTimer) { clearTimeout(volunteerSearchTimer); volunteerSearchTimer = null; }
});
</script>

<template>
  <view class="page">
    <view class="head">
      <view class="head-copy">
        <text class="eyebrow">{{ org?.orgName || 'Organization' }}</text>
        <text class="title">President dashboard</text>
        <text class="head-date">{{ todayLabel }}</text>
      </view>
      <view class="head-actions">
        <up-button size="small" :plain="true" icon="search" @click="findStudent">Find student</up-button>
        <up-button type="primary" size="small" icon="plus" @click="createActivity">Create</up-button>
      </view>
    </view>

    <template v-if="!activitiesLoaded || (loading && !activities.length)">
      <view class="skeleton hero-skeleton"><view class="skeleton-shine" /></view>
      <view class="activity-section">
        <view v-for="n in 3" :key="n" class="skeleton row-skeleton"><view class="skeleton-shine" /></view>
      </view>
    </template>

    <template v-else>
      <view v-if="priorityActivity" class="priority-section">
        <view class="section-heading">
          <view>
            <text class="section-kicker">Today’s management</text>
            <text class="section-title">{{ prioritySessionIsToday ? 'Happening today' : 'Next up' }}</text>
          </view>
        </view>

        <view class="hero">
          <view class="hero-top">
            <view class="hero-copy">
              <text class="hero-title">{{ priorityActivity.title }}</text>
              <text class="hero-meta">{{ priorityActivity.category || priorityActivity.type }} · {{ participantsLabel(priorityActivity) }}</text>
            </view>
            <text class="hero-status">{{ statusLabel(priorityActivity.status) }}</text>
          </view>

          <view v-if="detailLoading" class="hero-loading">
            <up-loading-icon mode="circle" color="#ffffff" />
            <text>Loading session controls…</text>
          </view>
          <view v-else-if="detailError" class="hero-error">
            <text>Session controls are unavailable right now.</text>
            <view class="hero-retry" hover-class="hero-btn-hover" @click="fetchPriorityDetail">Retry</view>
          </view>

          <template v-else-if="prioritySession">
            <view class="session-tile">
              <view class="session-icon"><up-icon name="calendar" color="#fff" size="24" /></view>
              <view class="session-copy">
                <view class="session-top">
                  <text class="session-label">Session {{ prioritySession.session_number }}</text>
                  <text class="session-state" :class="sessionStateClass(prioritySessionDisplayStatus)">{{ sessionStateLabel(prioritySessionDisplayStatus) }}</text>
                </view>
                <text class="session-time">{{ formatSessionTime(prioritySession) }}</text>
                <text class="session-location">{{ prioritySession.location || 'Location to be announced' }}</text>
              </view>
              <view class="tile-volunteer-button" hover-class="tile-volunteer-hover" @click="openVolunteerSheet">
                <up-icon name="plus-people-fill" color="#E63946" size="24" />
              </view>
            </view>

            <view v-if="livePriorityWindow" class="live-window-card">
              <view class="live-window-head">
                <view class="live-note">
                  <view class="live-dot" />
                  <text>Attendance is live</text>
                </view>
                <text class="live-countdown">{{ windowCountdownLabel }}</text>
              </view>
              <view class="window-details">
                <text class="window-number">Window {{ livePriorityWindow.window_number }}</text>
                <text class="window-time">{{ formatWindowRange(livePriorityWindow) }}</text>
              </view>
              <view class="window-actions">
                <up-button size="small" type="primary" @click="showShiftQr">Show QR</up-button>
                <up-button size="small" :plain="true" :loading="windowActionLoading('extend-5')" :disabled="windowActionBlocked('extend-5')" @click="extendPriorityWindow(livePriorityWindow, 5)">＋5 min</up-button>
                <up-button size="small" :plain="true" :loading="windowActionLoading('extend-10')" :disabled="windowActionBlocked('extend-10')" @click="extendPriorityWindow(livePriorityWindow, 10)">＋10 min</up-button>
              </view>
            </view>

            <view v-else-if="prioritySessionDisplayStatus !== 'COMPLETED'" class="attendance-card">
              <view class="attendance-head">
                <view class="attendance-copy">
                  <text class="attendance-title">Attendance window</text>
                  <text class="attendance-sub">{{ attendanceSubLabel }}</text>
                </view>
                <text v-if="queuedPriorityWindow" class="window-status" :class="queuedWindowPhase">{{ queuedWindowLabel }}</text>
              </view>

              <template v-if="queuedPriorityWindow">
                <view class="window-details">
                  <text class="window-number">Window {{ queuedPriorityWindow.window_number }}</text>
                  <text class="window-time">{{ formatWindowRange(queuedPriorityWindow) }}</text>
                </view>
                <view v-if="queuedWindowPhase === 'stopped'" class="window-actions">
                  <up-button type="primary" size="small" :loading="windowActionLoading('activate')" :disabled="windowActionBlocked('activate')" @click="activatePriorityWindow(queuedPriorityWindow)">Activate to resume</up-button>
                </view>
                <view class="create-toggle" hover-class="create-toggle-hover" @click="createFormOpen = !createFormOpen">{{ createFormOpen ? 'Cancel new window' : '＋ Create another window' }}</view>
              </template>

              <template v-if="!queuedPriorityWindow || createFormOpen">
                <text class="field-label">{{ queuedPriorityWindow ? 'New window duration' : 'Window duration' }}</text>
                <view class="duration-chips">
                  <view v-for="preset in durationPresets" :key="preset" class="duration-chip" :class="{ selected: Number(attendanceDuration) === preset }" @click="pickDuration(preset)">{{ preset }} min</view>
                </view>
                <up-input v-model="attendanceDuration" type="number" border="surround" placeholder="Custom minutes (1–60)" />
                <up-button type="primary" :loading="windowActionLoading('create')" :disabled="windowActionBlocked('create')" @click="createPriorityWindow">Create attendance window</up-button>
              </template>
            </view>
          </template>

          <view v-else class="no-session">
            <text>No sessions scheduled yet.</text>
            <text class="muted">Add a session before publishing this activity.</text>
          </view>

          <view class="hero-actions">
            <view class="hero-btn hero-btn-solid" hover-class="hero-btn-hover" @click="openPrioritySession">{{ priorityAction }}</view>
            <view class="hero-btn hero-btn-ghost" hover-class="hero-btn-hover" @click="openActivity(priorityActivity.id)">Manage activity</view>
          </view>
        </view>
      </view>

      <view class="activity-section">
        <view class="section-heading">
          <view>
            <text class="section-kicker">Your activities</text>
            <text class="section-title">All activities</text>
          </view>
          <text class="section-count">{{ activities.length }}</text>
        </view>

        <scroll-view scroll-x class="tabs">
          <view v-for="item in activityTabs" :key="item.value" class="tab" :class="{ active: tab === item.value }" @click="selectTab(item.value)">{{ item.label }}</view>
        </scroll-view>

        <view v-if="!activities.length && !loading" class="empty-state">
          <template v-if="activitiesError">
            <text class="empty-emoji">⚠️</text>
            <text class="empty-title">Couldn’t load activities</text>
            <text class="empty-hint">Something went wrong. Please try again.</text>
            <up-button type="primary" size="small" @click="fetchActivities(true)">Retry</up-button>
          </template>
          <template v-else-if="tab === 'ALL'">
            <text class="empty-emoji">📋</text>
            <text class="empty-title">No activities yet</text>
            <text class="empty-hint">Create your first activity and manage its attendance from here.</text>
            <up-button type="primary" size="small" icon="plus" @click="createActivity">Create activity</up-button>
          </template>
          <template v-else>
            <text class="empty-emoji">🔍</text>
            <text class="empty-title">No {{ activeTabLabel.toLowerCase() }} activities</text>
            <text class="empty-hint">Try another filter or create a new activity.</text>
          </template>
        </view>

        <template v-else>
          <view v-for="item in activities" :key="item.id" class="activity-card" hover-class="activity-card-hover" @click="openActivity(item.id)">
            <view class="type-tile" :style="{ background: activityTypeMeta(item.type).tint }">
              <up-icon :name="activityTypeMeta(item.type).icon" :color="activityTypeMeta(item.type).color" size="24" />
            </view>
            <view class="activity-main">
              <view class="row-top">
                <text class="row-title">{{ item.title }}</text>
                <text class="status-badge small" :class="item.status.toLowerCase()">{{ statusLabel(item.status) }}</text>
              </view>
              <view class="meta-row">
                <up-icon name="calendar" size="14" color="#999999" />
                <text>{{ formatDate(item.start_date || item.registration_open) }}</text>
                <text class="meta-dot">·</text>
                <text>{{ item.category || item.type }}</text>
              </view>
              <view class="meta-row">
                <up-icon name="account" size="14" color="#999999" />
                <text>{{ participantsLabel(item) }}</text>
                <template v-if="item.location">
                  <text class="meta-dot">·</text>
                  <up-icon name="map" size="14" color="#999999" />
                  <text class="ellipsis">{{ item.location }}</text>
                </template>
              </view>
            </view>
            <up-icon name="arrow-right" color="#c8c9cc" />
          </view>

          <up-loading-icon v-if="loading" class="list-footer" mode="circle" />
          <view v-else-if="!more && activities.length" class="list-end">
            <text>That’s all {{ activities.length }} activit{{ activities.length === 1 ? 'y' : 'ies' }}</text>
          </view>
        </template>
      </view>
    </template>

    <up-popup v-model:show="showVolunteerSheet" mode="bottom" round="24">
      <view class="volunteer-sheet">
        <view class="sheet-handle" />
        <view class="sheet-title-row">
          <text class="sheet-title">Find a volunteer</text>
          <up-icon name="close" @click="showVolunteerSheet = false" />
        </view>
        <view v-if="volunteerFeedback" class="volunteer-feedback">
          <up-icon name="checkmark-circle" color="#2e7d32" size="18" />
          <text>{{ volunteerFeedback }}</text>
        </view>
        <up-input
          v-model="volunteerQuery"
          placeholder="Search by name or student ID..."
          prefixIcon="search"
          border="surround"
          clearable
        />
        <view v-if="volunteerSearching" class="search-state">
          <up-loading-icon mode="circle" />
          <text>Searching...</text>
        </view>
        <view v-else-if="volunteerSearchError" class="search-state">
          <text>{{ volunteerSearchError }}</text>
        </view>
        <view v-else-if="volunteerQuery.length < 2" class="search-state">
          <text class="search-emoji">🔎</text>
          <text>Enter at least 2 characters to search students.</text>
        </view>
        <view v-else-if="!volunteerResults.length" class="search-state">
          <text class="search-emoji">😕</text>
          <text>No students found.</text>
        </view>
        <scroll-view v-else scroll-y class="volunteer-results">
          <view
            v-for="student in volunteerResults"
            :key="student.student_id"
            class="volunteer-result"
            :class="{ added: isStudentVolunteer(student.student_id) }"
            @click="addVolunteer(student)"
          >
            <view class="student-avatar">{{ student.name.slice(0, 1).toUpperCase() }}</view>
            <view class="student-copy">
              <text class="student-name">{{ student.name }}</text>
              <text class="field-hint">
                {{ student.university_id }} · {{ student.department || 'Department not set' }}
                <text v-if="student.year"> · Year {{ student.year }}</text>
              </text>
            </view>
            <up-loading-icon v-if="addingVolunteerId === student.student_id" mode="circle" />
            <view v-else-if="isStudentVolunteer(student.student_id)" class="added-badge">Already Added</view>
            <up-icon v-else name="plus-circle" color="#E63946" />
          </view>
        </scroll-view>
      </view>
    </up-popup>

    <up-tabbar
      :value="3"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      activeColor="#E63946"
      @change="handleAppTabChange"
    >
      <up-tabbar-item text="Activity" icon="list-dot" :name="0" />
      <up-tabbar-item text="Progress" icon="clock" :name="1" />
      <up-tabbar-item text="Manage" icon="setting" :name="3" />
      <up-tabbar-item text="Profile" icon="account" :name="2" />
    </up-tabbar>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page { min-height: 100vh; background: $background; padding: 24rpx 20rpx calc(48rpx + env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 28rpx; }

/* Header */
.head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; }
.head-actions { display: flex; align-items: center; gap: 10rpx; }
.head-copy { display: flex; flex-direction: column; gap: 6rpx; }
.eyebrow { color: $text-secondary; font-size: 22rpx; font-weight: 700; letter-spacing: 1rpx; text-transform: uppercase; }
.title { color: $text-primary; font-size: 40rpx; font-weight: 800; }
.head-date { color: $text-hint; font-size: 22rpx; }
.muted { color: $text-secondary; font-size: 22rpx; }

/* Skeletons */
.skeleton { position: relative; overflow: hidden; background: $surface-container; border-radius: 26rpx; }
.hero-skeleton { height: 360rpx; }
.row-skeleton { height: 150rpx; }
.skeleton-shine { position: absolute; top: 0; bottom: 0; left: -60%; width: 50%; background: linear-gradient(90deg, rgba(255, 255, 255, 0), rgba(255, 255, 255, .6), rgba(255, 255, 255, 0)); animation: skeleton-shimmer 1.3s ease-in-out infinite; }
@keyframes skeleton-shimmer { from { transform: translateX(0); } to { transform: translateX(340%); } }

/* Section headings */
.section-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; }
.section-kicker { display: block; color: $primary; font-size: 22rpx; font-weight: 700; letter-spacing: 1rpx; text-transform: uppercase; }
.section-title { display: block; margin-top: 4rpx; color: $text-primary; font-size: 30rpx; font-weight: 800; }
.section-count { color: $text-secondary; font-size: 22rpx; }

/* Priority hero card */
.hero { display: flex; flex-direction: column; margin-top: 18rpx; padding: 28rpx; border-radius: 28rpx; background: $primary-gradient; box-shadow: 0 16rpx 36rpx rgba($primary, .22); }
.hero-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; }
.hero-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.hero-title { color: $text-on-primary; font-size: 34rpx; font-weight: 800; }
.hero-meta { color: rgba(255, 255, 255, .85); font-size: 22rpx; }
.hero-status { flex-shrink: 0; padding: 8rpx 16rpx; border-radius: 999rpx; background: rgba(255, 255, 255, .22); border: 1rpx solid rgba(255, 255, 255, .4); color: $text-on-primary; font-size: 20rpx; font-weight: 700; }
.hero-loading, .hero-error { display: flex; align-items: center; gap: 12rpx; margin-top: 22rpx; padding: 20rpx; border-radius: 18rpx; background: rgba(255, 255, 255, .14); color: rgba(255, 255, 255, .92); font-size: 22rpx; }
.hero-error { justify-content: space-between; }
.hero-retry { flex-shrink: 0; padding: 10rpx 24rpx; border-radius: 999rpx; background: rgba(255, 255, 255, .92); color: $primary; font-size: 21rpx; font-weight: 700; }

/* Session tile */
.session-tile { display: flex; align-items: center; gap: 18rpx; margin-top: 24rpx; padding: 20rpx; border-radius: 20rpx; background: $surface; }
.session-icon { width: 64rpx; height: 64rpx; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 18rpx; background: $primary-gradient; box-shadow: 0 8rpx 16rpx rgba($primary, .25); }
.session-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.session-top { display: flex; align-items: center; gap: 12rpx; }
.session-label { color: $text-primary; font-size: 23rpx; font-weight: 700; }
.session-state { padding: 4rpx 12rpx; border-radius: 999rpx; font-size: 19rpx; font-weight: 700; }
.session-state.live { background: #e9f7ec; color: #2e7d32; }
.session-state.scheduled { background: #e8f1fd; color: #1565c0; }
.session-state.done { background: $surface-dim; color: $text-secondary; }
.session-state.cancelled { background: #fdecea; color: #c62828; }
.session-time { color: $text-primary; font-size: 28rpx; font-weight: 800; }
.session-location { color: $text-secondary; font-size: 22rpx; }

/* Attendance window */
.attendance-card { display: flex; flex-direction: column; gap: 16rpx; margin-top: 18rpx; padding: 22rpx; border-radius: 20rpx; background: $surface; }
.attendance-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12rpx; }
.attendance-copy { display: flex; flex-direction: column; gap: 4rpx; }
.attendance-title { color: $text-primary; font-size: 27rpx; font-weight: 800; }
.attendance-sub { color: $text-secondary; font-size: 21rpx; }
.window-status { flex-shrink: 0; padding: 6rpx 14rpx; border-radius: 999rpx; background: $surface-dim; color: $text-secondary; font-size: 19rpx; font-weight: 700; }
.window-status.scheduled { background: #e8f1fd; color: #1565c0; }
.window-status.stopped { background: #fff1db; color: #a45d00; }
.window-details { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.window-number { flex-shrink: 0; padding: 6rpx 12rpx; border-radius: 10rpx; background: #fff0ef; color: $primary; font-size: 20rpx; font-weight: 700; }
.window-time { color: $text-primary; font-size: 23rpx; font-weight: 700; }
.live-note { display: flex; align-items: center; gap: 10rpx; color: $success; font-size: 22rpx; font-weight: 700; }
.live-dot { width: 14rpx; height: 14rpx; border-radius: 50%; background: $success; animation: live-pulse 1.6s ease-in-out infinite; }
@keyframes live-pulse { 0%, 100% { box-shadow: 0 0 0 6rpx rgba($success, .14); } 50% { box-shadow: 0 0 0 12rpx rgba($success, .06); } }

/* Live window card */
.live-window-card { display: flex; flex-direction: column; gap: 16rpx; margin-top: 24rpx; padding: 22rpx; border-radius: 20rpx; background: #fff; border: 2rpx solid rgba($success, .4); box-shadow: 0 10rpx 24rpx rgba($success, .14); }
.live-window-head { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.live-countdown { flex-shrink: 0; color: $success; font-size: 22rpx; font-weight: 700; }
.window-actions { display: flex; gap: 12rpx; }
.window-actions > * { flex: 1; }
.field-label { color: $text-primary; font-size: 22rpx; font-weight: 700; }
.duration-chips { display: flex; flex-wrap: wrap; gap: 12rpx; }
.duration-chip { flex-shrink: 0; padding: 12rpx 24rpx; border-radius: 999rpx; background: $surface-container; color: $text-secondary; font-size: 22rpx; font-weight: 700; }
.duration-chip.selected { background: $primary-gradient; color: $text-on-primary; box-shadow: 0 6rpx 12rpx rgba($primary, .18); }
.create-toggle { align-self: flex-start; color: $primary; font-size: 22rpx; font-weight: 700; }
.create-toggle-hover { opacity: .7; }

/* Hero states and actions */
.no-session { display: flex; flex-direction: column; gap: 6rpx; margin: 24rpx 0 6rpx; color: #fff; font-size: 26rpx; font-weight: 700; }
.no-session .muted { color: rgba(255, 255, 255, .85); font-weight: 400; }
.hero-actions { display: flex; gap: 14rpx; margin-top: 24rpx; }
.hero-btn { flex: 1; height: 84rpx; display: flex; align-items: center; justify-content: center; border-radius: 18rpx; font-size: 27rpx; font-weight: 800; }
.hero-btn-solid { background: #fff; color: $primary; box-shadow: 0 8rpx 18rpx rgba(0, 0, 0, .12); }
.hero-btn-ghost { background: rgba(255, 255, 255, .16); border: 1rpx solid rgba(255, 255, 255, .55); color: #fff; }
.hero-btn-hover { opacity: .85; }

/* Activity list */
.activity-section { display: flex; flex-direction: column; gap: 18rpx; }
.tabs { width: 100%; white-space: nowrap; }
.tab { display: inline-flex; margin-right: 12rpx; padding: 14rpx 28rpx; border-radius: 999rpx; background: $surface-container; color: $text-secondary; font-size: 23rpx; font-weight: 600; }
.tab.active { background: $primary-gradient; color: $text-on-primary; font-weight: 800; box-shadow: 0 8rpx 16rpx rgba($primary, .25); }
.activity-card { display: flex; align-items: center; gap: 20rpx; padding: 24rpx; border-radius: 24rpx; background: $surface; border: 1rpx solid $surface-dim; box-shadow: $shadow-ambient; }
.activity-card-hover { background: #fafafa; }
.type-tile { width: 84rpx; height: 84rpx; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 20rpx; }
.activity-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8rpx; }
.row-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12rpx; }
.row-title { flex: 1; min-width: 0; overflow: hidden; color: $text-primary; font-size: 28rpx; font-weight: 800; text-overflow: ellipsis; white-space: nowrap; }
.meta-row { display: flex; align-items: center; gap: 8rpx; min-width: 0; color: $text-secondary; font-size: 22rpx; }
.meta-row .ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta-dot { color: $text-hint; }
.status-badge { flex-shrink: 0; padding: 8rpx 14rpx; border-radius: 999rpx; background: #fff1db; color: #a45d00; font-size: 20rpx; font-weight: 700; }
.status-badge.published { background: #e9f7ec; color: #2e7d32; }
.status-badge.completed { background: #f0f0f0; color: $text-secondary; }
.status-badge.draft { background: #fff1db; color: #a45d00; }
.status-badge.cancelled { background: #fdecea; color: #c62828; }
.status-badge.small { padding: 5rpx 12rpx; font-size: 18rpx; }
.list-footer { align-self: center; }
.list-end { padding: 8rpx 0 4rpx; color: $text-hint; font-size: 21rpx; text-align: center; }

/* Empty states */
.empty-state { display: flex; flex-direction: column; align-items: center; gap: 12rpx; padding: 56rpx 32rpx; border-radius: 24rpx; background: #fff; border: 1rpx dashed $border; text-align: center; }
.empty-emoji { font-size: 56rpx; }
.empty-title { color: $text-primary; font-size: 28rpx; font-weight: 800; }
.empty-hint { color: $text-secondary; font-size: 22rpx; line-height: 1.5; }

/* Volunteer sheet (mirrors the reviewer sheet in create-activity) */
.tile-volunteer-button { flex-shrink: 0; width: 64rpx; height: 64rpx; display: flex; align-items: center; justify-content: center; border-radius: 18rpx; background: #fff0ef; }
.tile-volunteer-hover { opacity: .65; }
.volunteer-sheet { min-height: 60vh; max-height: 78vh; background: #fff; padding: 28rpx 32rpx calc(34rpx + env(safe-area-inset-bottom)); }
.sheet-handle { width: 70rpx; height: 8rpx; border-radius: 99rpx; background: #ddd; margin: 0 auto 22rpx; }
.sheet-title-row { display: flex; align-items: center; justify-content: space-between; }
.sheet-title { display: block; font-size: 34rpx; font-weight: 800; margin-bottom: 18rpx; }
.volunteer-feedback { display: flex; align-items: center; gap: 8rpx; margin: 12rpx 0; padding: 12rpx 16rpx; border-radius: 14rpx; background: #edf7ee; color: #2e7d32; font-size: 22rpx; }
.search-state { min-height: 360rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16rpx; color: $text-secondary; text-align: center; }
.search-emoji { font-size: 56rpx; }
.volunteer-results { height: 520rpx; margin-top: 18rpx; }
.volunteer-result { display: flex; align-items: center; gap: 16rpx; padding: 20rpx 4rpx; border-bottom: 1rpx solid #eee; }
.volunteer-result.added .student-avatar { background: #e0e0e0; color: #9e9e9e; }
.volunteer-result.added .student-name { color: #9e9e9e; }
.student-avatar { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: $primary-gradient; color: #fff; font-size: 30rpx; font-weight: 800; }
.student-copy { flex: 1; min-width: 0; }
.student-name { display: block; font-weight: 800; font-size: 26rpx; }
.field-hint { display: block; margin: 8rpx 0 4rpx 12rpx; color: $text-secondary; font-size: 22rpx; }
.added-badge { flex-shrink: 0; padding: 8rpx 14rpx; border-radius: 8rpx; background: #e0e0e0; color: #757575; font-size: 19rpx; }
</style>
